import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import { guid } from '../../../source/core/Core.js';
import {
    Query,
    AUTO_REFRESH_ALWAYS,
    AUTO_REFRESH_IF_OBSERVED,
} from '../../../source/datastore/query/Query.js';
import {
    ACCOUNT_ID,
    makeStore,
    seedRecords,
    Status,
    Todo,
} from '../helpers.mjs';

const { EMPTY, READY, LOADING, OBSOLETE, DESTROYED, NON_EXISTENT } = Status;

// The base Query delegates fetching to its own `source` property; this one
// just records each request (and its callback) so tests can answer it.
function makeQuerySource() {
    return {
        calls: [],
        fetchQuery(query, callback) {
            this.calls.push({ query, callback });
            return true;
        },
    };
}

describe('Query', () => {
    let store;
    let flush;
    let source;
    let sks;

    beforeEach(() => {
        ({ store, flush } = makeStore());
        source = makeQuerySource();
        sks = seedRecords(store, Todo, [
            { id: 't1', title: 'one' },
            { id: 't2', title: 'two' },
            { id: 't3', title: 'three' },
            { id: 't4', title: 'four' },
        ]);
    });

    function makeQuery(mixin) {
        return new Query({
            store,
            source,
            accountId: ACCOUNT_ID,
            Type: Todo,
            ...mixin,
        });
    }

    // Collects query:updated events fired on the query.
    function recordUpdates(query) {
        const updates = [];
        query.on('query:updated', (event) => {
            updates.push({
                removed: event.removed,
                removedIndexes: event.removedIndexes,
                added: event.added,
                addedIndexes: event.addedIndexes,
            });
        });
        return updates;
    }

    describe('initial state and loading', () => {
        test('asks its source to fetch on construction and starts EMPTY', () => {
            const query = makeQuery();
            assert.equal(source.calls.length, 1);
            assert.equal(source.calls[0].query, query);
            assert.equal(query.get('status'), EMPTY);
            assert.equal(query.get('length'), null);
            assert.equal(query.at(0), undefined);
        });

        test('sourceWillFetchQuery sets LOADING and reports whether this is a refresh', () => {
            const query = makeQuery();
            assert.equal(query.sourceWillFetchQuery(), false);
            assert.ok(query.is(LOADING));

            query.sourceDidFetchQuery([sks[0]], 'qs1');
            query.setObsolete();
            assert.equal(query.sourceWillFetchQuery(), true);
            assert.ok(query.is(LOADING));
            assert.ok(!query.is(OBSOLETE));
        });

        test('sourceDidFetchQuery makes it READY with the given ids and state', () => {
            const query = makeQuery();
            query.sourceWillFetchQuery();
            query.sourceDidFetchQuery([sks[1], sks[0]], 'qs1');

            assert.equal(query.get('status'), READY);
            assert.equal(query.get('length'), 2);
            assert.equal(query.get('queryState'), 'qs1');
            assert.deepEqual(query.getStoreKeys(), [sks[1], sks[0]]);
            assert.deepEqual(
                query.get('[]').map((record) => record.get('title')),
                ['two', 'one'],
            );
            assert.equal(query.at(1).get('title'), 'one');
        });

        test('at is undefined outside the bounds of the list', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0]], 'qs1');
            assert.equal(query.at(-2), undefined);
            assert.equal(query.at(1), undefined);
        });

        test('at counts a negative index back from the end', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0], sks[1]], 'qs1');
            assert.equal(query.at(-1), query.at(1));
            assert.equal(query.at(-2), query.at(0));
            assert.notEqual(query.at(-1), undefined);
        });

        test('at is undefined before the length is known', () => {
            assert.equal(makeQuery().at(-1), undefined);
        });

        test('at is null for an index whose store key is not loaded', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0], undefined], 'qs1');
            assert.equal(query.at(1), null);
        });

        test('a change arriving while loading keeps the result OBSOLETE', () => {
            const query = makeQuery();
            query.sourceWillFetchQuery();
            query.setObsolete();
            query.sourceDidFetchQuery([sks[0]], 'qs1');
            assert.ok(query.is(READY));
            assert.ok(query.is(OBSOLETE));
            assert.ok(!query.is(LOADING));
        });
    });

    describe('fetch', () => {
        test('does not refetch a READY query unless forced', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0]], 'qs1');
            source.calls.length = 0;

            let called = 0;
            query.fetch(false, () => {
                called += 1;
            });
            assert.equal(source.calls.length, 0);
            assert.equal(called, 1, 'callback is made immediately');

            query.fetch(true);
            assert.equal(source.calls.length, 1);
        });

        test('refetches when OBSOLETE', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0]], 'qs1');
            source.calls.length = 0;
            query.set('status', READY | OBSOLETE);
            query.fetch();
            assert.equal(source.calls.length, 1);
        });
    });

    describe('diffing in sourceDidFetchQuery', () => {
        test('the initial load fires no query:updated', () => {
            const query = makeQuery();
            const updates = recordUpdates(query);
            query.sourceDidFetchQuery([sks[0], sks[1]], 'qs1');
            assert.deepEqual(updates, []);
        });

        test('an identical refetch fires no query:updated', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0], sks[1]], 'qs1');
            const updates = recordUpdates(query);
            query.sourceDidFetchQuery([sks[0], sks[1]], 'qs2');
            assert.deepEqual(updates, []);
            assert.equal(query.get('queryState'), 'qs2');
        });

        test('reports an insertion in the middle', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0], sks[2]], 'qs1');
            const updates = recordUpdates(query);
            query.sourceDidFetchQuery([sks[0], sks[1], sks[2]], 'qs2');
            assert.deepEqual(updates, [
                {
                    removed: [],
                    removedIndexes: [],
                    added: [sks[1]],
                    addedIndexes: [1],
                },
            ]);
        });

        test('reports a removal from the end', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0], sks[1], sks[2]], 'qs1');
            const updates = recordUpdates(query);
            query.sourceDidFetchQuery([sks[0], sks[1]], 'qs2');
            assert.deepEqual(updates, [
                {
                    removed: [sks[2]],
                    removedIndexes: [2],
                    added: [],
                    addedIndexes: [],
                },
            ]);
            assert.equal(query.get('length'), 2);
        });

        test('reports a move as a removal plus an addition', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0], sks[1], sks[2]], 'qs1');
            const updates = recordUpdates(query);
            query.sourceDidFetchQuery([sks[2], sks[0], sks[1]], 'qs2');
            assert.equal(updates.length, 1);
            const [update] = updates;
            // Each store key is either kept in place or appears as both
            // removed and added; together they describe the new order.
            assert.deepEqual(update.added, [sks[2], sks[0], sks[1]]);
            assert.deepEqual(update.addedIndexes, [0, 1, 2]);
            assert.deepEqual(update.removed, [sks[0], sks[1], sks[2]]);
            assert.deepEqual(update.removedIndexes, [0, 1, 2]);
        });

        test('notifies range observers of the changed span only', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0], sks[1], sks[3]], 'qs1');
            const ranges = [];
            query.addObserverForRange(
                { start: 0, end: 10 },
                {
                    rangeDidChange(_, start, end) {
                        ranges.push([start, end]);
                    },
                },
                'rangeDidChange',
            );
            query.sourceDidFetchQuery([sks[0], sks[2], sks[3]], 'qs2');
            assert.deepEqual(ranges, [[1, 2]]);
        });
    });

    describe('getStoreKeysForObjectsInRange', () => {
        test('answers synchronously once loaded, clamping to the list', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0], sks[1], sks[2]], 'qs1');
            let result;
            const isLoading = query.getStoreKeysForObjectsInRange(
                -5,
                99,
                (storeKeys, start, end) => {
                    result = { storeKeys, start, end };
                },
            );
            assert.equal(isLoading, false);
            assert.deepEqual(result, {
                storeKeys: [sks[0], sks[1], sks[2]],
                start: 0,
                end: 3,
            });
        });

        test('defers until the ids have been fetched', () => {
            const query = makeQuery();
            let result = null;
            const isLoading = query.getStoreKeysForAllObjects((storeKeys) => {
                result = storeKeys;
            });
            assert.equal(isLoading, true);
            assert.equal(result, null);

            query.sourceDidFetchQuery([sks[0], sks[1]], 'qs1');
            // Waiting callbacks run in the run loop's "before" queue.
            assert.equal(result, null);
            flush();
            assert.deepEqual(result, [sks[0], sks[1]]);
        });

        test('shifts a waiting range when records are added or removed before it', () => {
            const query = makeQuery();
            let result = null;
            query.getStoreKeysForObjectsInRange(
                1,
                3,
                (storeKeys, start, end) => {
                    result = { storeKeys, start, end };
                },
            );
            // A new record is inserted at the top before the ids arrive:
            // the requested range should move with the records it covered.
            query.fire('query:updated', {
                addedIndexes: [0],
                removedIndexes: [],
            });
            query.sourceDidFetchQuery([sks[3], sks[0], sks[1], sks[2]], 'qs1');
            flush();
            assert.deepEqual(result, {
                storeKeys: [sks[1], sks[2]],
                start: 2,
                end: 4,
            });
        });

        test('shrinks a waiting range when a record inside it is removed', () => {
            const query = makeQuery();
            let result = null;
            query.getStoreKeysForObjectsInRange(
                0,
                3,
                (storeKeys, start, end) => {
                    result = { start, end };
                },
            );
            query.fire('query:updated', {
                addedIndexes: [],
                removedIndexes: [1],
            });
            query.sourceDidFetchQuery([sks[0], sks[2], sks[3]], 'qs1');
            flush();
            assert.deepEqual(result, { start: 0, end: 2 });
        });
    });

    describe('indexOfStoreKey', () => {
        test('finds the index, honouring the from argument', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0], sks[1], sks[0]], 'qs1');
            assert.equal(query.indexOfStoreKey(sks[0], 0), 0);
            assert.equal(query.indexOfStoreKey(sks[0], 1), 2);
            assert.equal(query.indexOfStoreKey(sks[3], 0), -1);
        });

        test('with a callback before loading, answers once the fetch completes', () => {
            const query = makeQuery();
            source.calls.length = 0;
            let found = null;
            query.indexOfStoreKey(sks[1], 0, (index) => {
                found = index;
            });
            assert.equal(found, null);
            assert.equal(source.calls.length, 1);
            query.sourceDidFetchQuery([sks[0], sks[1]], 'qs1');
            source.calls[0].callback();
            assert.equal(found, 1);
        });
    });

    describe('server changes and autoRefresh', () => {
        const serverChange = () =>
            store.fire(guid(Todo) + ':server:' + ACCOUNT_ID);

        test('a server change for its type marks it OBSOLETE without refetching by default', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0]], 'qs1');
            source.calls.length = 0;
            serverChange();
            assert.ok(query.is(OBSOLETE));
            assert.equal(source.calls.length, 0);
        });

        test('AUTO_REFRESH_ALWAYS refetches on a server change', () => {
            const query = makeQuery({ autoRefresh: AUTO_REFRESH_ALWAYS });
            query.sourceDidFetchQuery([sks[0]], 'qs1');
            source.calls.length = 0;
            serverChange();
            assert.equal(source.calls.length, 1);
        });

        test('AUTO_REFRESH_IF_OBSERVED refetches only while observed', () => {
            const query = makeQuery({ autoRefresh: AUTO_REFRESH_IF_OBSERVED });
            query.sourceDidFetchQuery([sks[0]], 'qs1');
            source.calls.length = 0;

            serverChange();
            assert.equal(source.calls.length, 0);

            const observer = { lengthDidChange() {} };
            query.addObserverForKey('length', observer, 'lengthDidChange');
            serverChange();
            assert.equal(source.calls.length, 1);
        });

        test('AUTO_REFRESH_IF_OBSERVED counts a range observer as observing', () => {
            const query = makeQuery({ autoRefresh: AUTO_REFRESH_IF_OBSERVED });
            query.sourceDidFetchQuery([sks[0]], 'qs1');
            source.calls.length = 0;
            query.addObserverForRange(
                { start: 0, end: 1 },
                { rangeDidChange() {} },
                'rangeDidChange',
            );
            serverChange();
            assert.equal(source.calls.length, 1);
        });
    });

    describe('reset and destroy', () => {
        test('reset throws away the list and fires query:reset', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0], sks[1]], 'qs1');
            let resets = 0;
            query.on('query:reset', () => {
                resets += 1;
            });
            query.reset();
            assert.equal(query.get('status'), EMPTY);
            assert.equal(query.get('length'), null);
            assert.equal(query.get('queryState'), '');
            assert.deepEqual(query.getStoreKeys(), []);
            assert.equal(resets, 1);
        });

        test('destroying a never-loaded query marks it NON_EXISTENT', () => {
            const query = makeQuery();
            query.destroy();
            assert.equal(query.get('status'), NON_EXISTENT);
        });

        test('destroying a loaded query marks it DESTROYED and stops monitoring', () => {
            const query = makeQuery();
            query.sourceDidFetchQuery([sks[0]], 'qs1');
            query.destroy();
            assert.equal(query.get('status'), DESTROYED);
            store.fire(guid(Todo) + ':server:' + ACCOUNT_ID);
            assert.equal(query.get('status'), DESTROYED);
        });
    });
});
