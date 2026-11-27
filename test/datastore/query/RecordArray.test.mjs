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
        assert.equal(array.at(0).get('title'), 'two');
        assert.equal(array.at(1).get('title'), 'one');
        // Enumerable methods are built on at.
        assert.deepEqual(
            array.map((record) => record.get('id')),
            ['t2', 't1'],
        );
    });

    test('returns the same record instance the store holds', () => {
        const { store } = makeStore();
        const [sk] = seedRecords(store, Todo, [{ id: 't1' }]);
        const array = new RecordArray(store, Todo, [sk]);
        assert.equal(array.at(0), store.getRecordFromStoreKey(sk));
    });

    test('at past either end is undefined', () => {
        const { store } = makeStore();
        const [sk] = seedRecords(store, Todo, [{ id: 't1' }]);
        const array = new RecordArray(store, Todo, [sk]);
        assert.equal(array.at(1), undefined);
        assert.equal(array.at(-2), undefined);
    });

    test('at counts a negative index back from the end', () => {
        const { store } = makeStore();
        const [sk1, sk2] = seedRecords(store, Todo, [
            { id: 't1' },
            { id: 't2' },
        ]);
        const array = new RecordArray(store, Todo, [sk1, sk2]);
        assert.equal(array.at(-1).get('id'), 't2');
        assert.equal(array.at(-2).get('id'), 't1');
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
