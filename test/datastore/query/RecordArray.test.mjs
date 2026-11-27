import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { RecordArray } from '../../../source/datastore/query/RecordArray.js';
import { makeStore, seedRecords, Todo } from '../helpers.mjs';

describe('RecordArray', () => {
    test('exposes the records for its store keys in order', () => {
        const { store } = makeStore();
        const sks = seedRecords(store, Todo, [
            { id: 't1', title: 'one' },
            { id: 't2', title: 'two' },
        ]);
        const array = new RecordArray(store, Todo, [sks[1], sks[0]]);
        assert.equal(array.get('length'), 2);
        assert.equal(array.getObjectAt(0).get('title'), 'two');
        assert.equal(array.getObjectAt(1).get('title'), 'one');
        // Enumerable methods are built on getObjectAt.
        assert.deepEqual(
            array.map((record) => record.get('id')),
            ['t2', 't1'],
        );
    });

    test('returns the same record instance the store holds', () => {
        const { store } = makeStore();
        const [sk] = seedRecords(store, Todo, [{ id: 't1' }]);
        const array = new RecordArray(store, Todo, [sk]);
        assert.equal(array.getObjectAt(0), store.getRecordFromStoreKey(sk));
    });

    test('getObjectAt past the end is undefined', () => {
        const { store } = makeStore();
        const [sk] = seedRecords(store, Todo, [{ id: 't1' }]);
        const array = new RecordArray(store, Todo, [sk]);
        assert.equal(array.getObjectAt(1), undefined);
        assert.equal(array.getObjectAt(-1), undefined);
    });

    test('length tracks a replaced storeKeys list', () => {
        const { store } = makeStore();
        const sks = seedRecords(store, Todo, [{ id: 't1' }, { id: 't2' }]);
        const array = new RecordArray(store, Todo, [sks[0]]);
        assert.equal(array.get('length'), 1);
        array.set('storeKeys', sks);
        assert.equal(array.get('length'), 2);
    });
});
