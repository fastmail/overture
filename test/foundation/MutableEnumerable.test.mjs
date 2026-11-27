import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { MutableEnumerable } from '../../source/foundation/MutableEnumerable.js';

// Backed by a plain array, recording every replaceObjectsAt call.
const makeList = (items) => ({
    ...MutableEnumerable,
    items,
    calls: [],
    get(key) {
        return key === 'length' ? this.items.length : this[key];
    },
    replaceObjectsAt(index, numberRemoved, newItems = []) {
        this.calls.push([index, numberRemoved, newItems]);
        return this.items.splice(index, numberRemoved, ...newItems);
    },
});

describe('MutableEnumerable', () => {
    test('push and unshift insert and return the new length', () => {
        const list = makeList([2]);
        assert.equal(list.push(3, 4), 3);
        assert.equal(list.unshift(0, 1), 5);
        assert.deepEqual(list.items, [0, 1, 2, 3, 4]);
        assert.deepEqual(list.calls, [
            [1, 0, [3, 4]],
            [0, 0, [0, 1]],
        ]);
    });

    test('pop and shift remove and return an end item', () => {
        const list = makeList(['a', 'b', 'c']);
        assert.equal(list.pop(), 'c');
        assert.equal(list.shift(), 'a');
        assert.deepEqual(list.items, ['b']);
    });

    test('pop and shift on an empty list return undefined untouched', () => {
        const list = makeList([]);
        assert.equal(list.pop(), undefined);
        assert.equal(list.shift(), undefined);
        assert.deepEqual(list.calls, []);
    });

    test('splice removes and inserts, returning the removed items', () => {
        const list = makeList(['a', 'b', 'c', 'd']);
        assert.deepEqual(list.splice(1, 2, 'x', 'y', 'z'), ['b', 'c']);
        assert.deepEqual(list.items, ['a', 'x', 'y', 'z', 'd']);
    });
});
