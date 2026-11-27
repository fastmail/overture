import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { flush, makeQuery } from './helpers.mjs';

const { SingleSelectionController } =
    await import('../../source/selection/SingleSelectionController.js');
const { bind } = await import('../../source/foundation/Binding.js');
const { Obj } = await import('../../source/foundation/Object.js');

const setup = (mixin = {}, count = 6) => {
    const fixture = makeQuery(count);
    fixture.load();
    const controller = new SingleSelectionController({
        content: fixture.query,
        ...mixin,
    });
    flush();
    const recordKey = () => controller.get('record')?.get('storeKey') ?? null;
    return { ...fixture, controller, recordKey };
};

describe('SingleSelectionController', () => {
    test('starts with no selection by default', () => {
        const { controller } = setup();
        assert.equal(controller.get('index'), -1);
        assert.equal(controller.get('record'), null);
    });

    test('selects the first record if no selection is not allowed', () => {
        const { controller, recordKey, keys } = setup({
            allowNoSelection: false,
        });
        assert.equal(controller.get('index'), 0);
        assert.equal(recordKey(), keys[0]);
    });

    test('setting the index selects the record there', () => {
        const { controller, recordKey, keys } = setup();
        controller.set('index', 3);
        assert.equal(recordKey(), keys[3]);
        controller.set('index', -1);
        assert.equal(controller.get('record'), null);
    });

    test('clamps an index past the end to the last record', () => {
        const { controller, recordKey, keys } = setup();
        controller.set('index', 99);
        assert.equal(controller.get('index'), 5);
        assert.equal(recordKey(), keys[5]);
    });

    test('a negative index becomes 0 if no selection is not allowed', () => {
        const { controller } = setup({ allowNoSelection: false });
        controller.set('index', -1);
        assert.equal(controller.get('index'), 0);
    });

    test('setting the record finds its index', () => {
        const { controller, store, keys } = setup();
        controller.set('record', store.getRecordFromStoreKey(keys[4]));
        assert.equal(controller.get('index'), 4);
        assert.equal(controller.get('isFetchingIndex'), false);
    });

    test('setting a record not in the list sets index -1', () => {
        const { controller, store, keys, load } = setup();
        load(keys.slice(0, 3));
        controller.set('record', store.getRecordFromStoreKey(keys[5]));
        assert.equal(controller.get('index'), -1);
        assert.equal(controller.get('record').get('storeKey'), keys[5]);
    });

    test('clearing the record clears the index', () => {
        const { controller } = setup();
        controller.set('index', 2);
        controller.set('record', null);
        assert.equal(controller.get('index'), -1);
    });

    test('a record set before the content is located once it arrives', () => {
        const fixture = makeQuery();
        fixture.load();
        const record = fixture.store.getRecordFromStoreKey(fixture.keys[2]);
        const controller = new SingleSelectionController({
            record,
            content: fixture.query,
        });
        assert.equal(controller.get('index'), 2);
        assert.equal(controller.get('record'), record);
    });

    describe('when the content is replaced', () => {
        test('keeps the record, at its index in the new list', () => {
            const { controller, keys, newQuery, recordKey } = setup();
            controller.set('index', 1);
            controller.set('content', newQuery(keys.slice().reverse()));
            assert.equal(controller.get('index'), 4);
            assert.equal(recordKey(), keys[1]);
        });

        test('clears the selection if the record is not in the new list', () => {
            const { controller, keys, newQuery } = setup();
            controller.set('index', 1);
            controller.set('content', newQuery(keys.slice(2)));
            assert.equal(controller.get('index'), -1);
            assert.equal(controller.get('record'), null);
        });

        test('selects the first record instead if no selection is not allowed', () => {
            const { controller, keys, newQuery, recordKey } = setup({
                allowNoSelection: false,
            });
            controller.set('index', 1);
            controller.set('content', newQuery(keys.slice(2)));
            assert.equal(controller.get('index'), 0);
            assert.equal(recordKey(), keys[2]);
        });

        test('waits for new content that is still loading', () => {
            const { controller, keys, newQuery, recordKey } = setup();
            controller.set('index', 3);
            const loading = newQuery();
            controller.set('content', loading);
            assert.equal(recordKey(), keys[3], 'unchanged while loading');
            loading.sourceDidFetchQuery([keys[3], keys[0]]);
            flush();
            assert.equal(controller.get('index'), 0);
            assert.equal(recordKey(), keys[3]);
        });

        test('stops observing the old content', () => {
            const { controller, keys, load, newQuery } = setup();
            const old = controller.get('content');
            controller.set('index', 2);
            controller.set('content', newQuery(keys));
            load(keys.slice(3));
            assert.equal(controller.get('index'), 2);
            assert.notEqual(controller.get('content'), old);
        });
    });

    describe('when the content updates', () => {
        test('follows the record when records are inserted above it', () => {
            const { controller, keys, load, recordKey } = setup();
            load(keys.slice(2));
            controller.set('index', 1); // t3
            load(keys);
            assert.equal(controller.get('index'), 3);
            assert.equal(recordKey(), keys[3]);
        });

        test('follows the record when records are removed above it', () => {
            const { controller, keys, load, recordKey } = setup();
            controller.set('index', 4);
            load([keys[0], keys[3], keys[4], keys[5]]);
            assert.equal(controller.get('index'), 2);
            assert.equal(recordKey(), keys[4]);
        });

        test('follows the record when it moves', () => {
            const { controller, keys, load, recordKey } = setup();
            controller.set('index', 4);
            load([keys[4], keys[0], keys[1], keys[2], keys[3], keys[5]]);
            assert.equal(controller.get('index'), 0);
            assert.equal(recordKey(), keys[4]);
        });

        test('selects the next record when the selected one is removed', () => {
            const { controller, keys, load, recordKey } = setup();
            controller.set('index', 2);
            load([keys[0], keys[1], keys[3], keys[4], keys[5]]);
            assert.equal(controller.get('index'), 2);
            assert.equal(recordKey(), keys[3]);
        });

        test('selects the new last record when the last one is removed', () => {
            const { controller, keys, load, recordKey } = setup();
            controller.set('index', 5);
            load(keys.slice(0, 5));
            assert.equal(controller.get('index'), 4);
            assert.equal(recordKey(), keys[4]);
        });

        test('relocates the record when the content is reset', () => {
            const { controller, keys, query, store } = setup();
            let didFetch = null;
            query.set('source', {
                fetchQuery: (_, callback) => {
                    didFetch = callback;
                },
            });
            controller.set('index', 2);
            query.reset();
            // A reset query has no ids, so the record is looked up again
            // once the query is refetched.
            assert.equal(controller.get('isFetchingIndex'), true);
            query.sourceDidFetchQuery([keys[5], keys[2]]);
            didFetch();
            flush();
            assert.equal(controller.get('index'), 1);
            assert.equal(
                controller.get('record'),
                store.getRecordFromStoreKey(keys[2]),
            );
            assert.equal(controller.get('isFetchingIndex'), false);
        });
    });

    describe('moveSelection', () => {
        test('moves by the delta, clamped to the list', () => {
            const { controller } = setup();
            controller.moveSelection(1);
            assert.equal(controller.get('index'), 0);
            controller.moveSelection(1);
            controller.moveSelection(1);
            assert.equal(controller.get('index'), 2);
            controller.moveSelection(-5);
            assert.equal(controller.get('index'), 0);
            controller.moveSelection(10);
            assert.equal(controller.get('index'), 5);
        });

        test('moving down selects the record now at the index if the selected one has gone', () => {
            const { controller, keys, query, recordKey } = setup();
            controller.set('index', 2);
            // The list changes without a query:updated event
            query._storeKeys.splice(2, 1);
            query.set('length', 5).rangeDidChange(2, 6);
            flush();
            controller.moveSelection(1);
            assert.equal(controller.get('index'), 2);
            assert.equal(recordKey(), keys[3]);
        });
    });

    test('a bound record is synced after bound content', () => {
        const fixture = makeQuery();
        fixture.load();
        const { store, keys } = fixture;
        const owner = new Obj({
            list: fixture.query,
            selected: store.getRecordFromStoreKey(keys[3]),
        });
        const controller = new SingleSelectionController({
            content: bind(owner, 'list'),
            record: bind(owner, 'selected'),
        });
        flush();
        assert.equal(controller.get('index'), 3);

        owner.set('list', fixture.newQuery(keys.slice(3)));
        owner.set('selected', store.getRecordFromStoreKey(keys[4]));
        flush();
        assert.equal(controller.get('index'), 1);
    });

    test('stops observing the content once destroyed', () => {
        const { controller, keys, load } = setup();
        controller.set('index', 4);
        controller.destroy();
        load(keys.slice(2));
        assert.equal(controller.get('index'), 4);
    });
});
