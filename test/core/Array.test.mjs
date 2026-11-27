import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import '../../source/core/Array.js';
import '../../source/core/Date.js';
import '../../source/foundation/Decorators.js';

describe('Built-in extensions', () => {
    test('do not show up in for...in', () => {
        for (const value of [[1, 2], new Date(0), function () {}]) {
            const keys = [];
            for (const key in value) {
                keys.push(key);
            }
            assert.deepEqual(keys, Array.isArray(value) ? ['0', '1'] : []);
        }
    });
});

describe('Array KVO-style accessors', () => {
    test('get/set read and write properties, set returning the array', () => {
        const array = [1, 2, 3];
        assert.equal(array.get('length'), 3);
        assert.equal(array.get(1), 2);
        assert.equal(array.set('foo', 'bar'), array);
        assert.equal(array.foo, 'bar');
    });

    test('getObjectAt/setObjectAt read and write by index', () => {
        const array = ['a'];
        assert.equal(array.getObjectAt(0), 'a');
        assert.equal(array.getObjectAt(5), undefined);
        assert.equal(array.setObjectAt(2, 'c'), array);
        assert.equal(array.length, 3);
        assert.equal(array[2], 'c');
    });
});

describe('Array#include', () => {
    test('appends an item that is not present', () => {
        const array = [1, 2];
        assert.equal(array.include(3), array);
        assert.deepEqual(array, [1, 2, 3]);
    });

    test('does nothing if the item is already present (by ===)', () => {
        const object = {};
        const array = [1, object];
        array.include(1).include(object);
        assert.deepEqual(array, [1, object]);
        array.include('1');
        assert.deepEqual(array, [1, object, '1']);
    });
});

describe('Array#erase', () => {
    test('removes every occurrence of the item', () => {
        const array = [1, 2, 1, 3, 1];
        assert.equal(array.erase(1), array);
        assert.deepEqual(array, [2, 3]);
    });

    test('is a no-op when the item is absent', () => {
        const array = [1, 2];
        array.erase(3).erase('1');
        assert.deepEqual(array, [1, 2]);
    });
});

describe('Enumerable methods on Array', () => {
    test('first and last', () => {
        assert.equal([4, 5, 6].first(), 4);
        assert.equal([4, 5, 6].last(), 6);
        assert.equal([].first(), undefined);
        assert.equal([].last(), undefined);
    });

    test('binarySearch finds the index or insertion point', () => {
        const array = [1, 3, 5, 7];
        assert.equal(array.binarySearch(5), 2);
        assert.equal(array.binarySearch(0), 0);
        assert.equal(array.binarySearch(4), 2);
        assert.equal(array.binarySearch(8), 4);
        assert.equal([].binarySearch(1), 0);
    });

    test('binarySearch uses a supplied comparator', () => {
        const array = [7, 5, 3, 1];
        assert.equal(
            array.binarySearch(4, (a, b) => b - a),
            2,
        );
    });

    test('take stops after max accepted items', () => {
        const visited = [];
        const result = [1, 2, 3, 4, 5, 6].take(2, (value) => {
            visited.push(value);
            return value % 2 === 0;
        });
        assert.deepEqual(result, [2, 4]);
        assert.deepEqual(visited, [1, 2, 3, 4]);
        assert.deepEqual([1, 2, 3].take(2), [1, 2]);
    });
});
