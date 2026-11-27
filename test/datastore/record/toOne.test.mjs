import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    ACCOUNT_ID,
    attr,
    Class,
    makeStore,
    Record,
    seedRecords,
} from '../helpers.mjs';
import { toOne } from '../../../source/datastore/record/toOne.js';

const Person = Class({
    Name: 'Person',
    Extends: Record,
    name: attr(String, { defaultValue: '' }),
});

const Task = Class({
    Name: 'Task',
    Extends: Record,
    owner: toOne({ Type: Person, key: 'ownerId' }),
});

describe('toOne', () => {
    test('is null when there is no reference', () => {
        const { store } = makeStore();
        seedRecords(store, Task, [{ id: 'k1' }]);
        assert.equal(
            store.getRecord(ACCOUNT_ID, Task, 'k1').get('owner'),
            null,
        );
    });

    test('refuses a record that is not in the store when the owner is', () => {
        const { store } = makeStore();
        seedRecords(store, Task, [{ id: 'k1' }]);
        const task = store.getRecord(ACCOUNT_ID, Task, 'k1');
        assert.throws(
            () => task.set('owner', new Person(store)),
            /not saved to store/,
        );
        assert.equal(task.get('owner'), null);
    });

    test('an unsaved owner may reference an unsaved record', () => {
        const { store } = makeStore();
        const person = new Person(store).set('name', 'Ada');
        const task = new Task(store).set('owner', person);
        assert.equal(task.get('owner'), person);
    });

    test('resolves the reference through the store each time it is read', () => {
        const { store } = makeStore();
        seedRecords(store, Person, [
            { id: 'p1', name: 'Ada' },
            { id: 'p2', name: 'Grace' },
        ]);
        const [taskSk] = seedRecords(store, Task, [
            { id: 'k1', ownerId: 'p1' },
        ]);
        const task = store.getRecordFromStoreKey(taskSk);
        assert.equal(task.get('owner').get('name'), 'Ada');
        store.updateData(
            taskSk,
            { ownerId: store.getStoreKey(ACCOUNT_ID, Person, 'p2') },
            false,
        );
        assert.equal(task.get('owner').get('name'), 'Grace');
    });
});
