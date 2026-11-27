import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { Enumerable } from '../../source/foundation/Enumerable.js';

// The minimal surface Enumerable needs: get('length') and getObjectAt().
const makeEnumerable = (items) => ({
    ...Enumerable,
    _items: items,
    get(key) {
        return key === 'length' ? this._items.length : this[key];
    },
    getObjectAt(index) {
        return this._items[index];
    },
});

describe('Enumerable', () => {
    test('first and last', () => {
        const list = makeEnumerable(['a', 'b', 'c']);
        assert.equal(list.first(), 'a');
        assert.equal(list.last(), 'c');
        assert.equal(makeEnumerable([]).first(), undefined);
        assert.equal(makeEnumerable([]).last(), undefined);
    });

    test('indexOf searches forwards, with optional (negative) start', () => {
        const list = makeEnumerable(['a', 'b', 'a', 'c']);
        assert.equal(list.indexOf('a'), 0);
        assert.equal(list.indexOf('a', 1), 2);
        assert.equal(list.indexOf('a', -2), 2);
        assert.equal(list.indexOf('a', -100), 0);
        assert.equal(list.indexOf('z'), -1);
        assert.equal(list.includes('c'), true);
        assert.equal(list.includes('a', 3), false);
    });

    test('lastIndexOf searches backwards, with optional start', () => {
        const list = makeEnumerable(['a', 'b', 'a', 'c']);
        assert.equal(list.lastIndexOf('a'), 2);
        assert.equal(list.lastIndexOf('a', 1), 0);
        assert.equal(list.lastIndexOf('a', -3), 0);
        assert.equal(list.lastIndexOf('z'), -1);
    });

    test(
        'lastIndexOf with a start of 0 only checks the first item',
        {
            todo: 'Enumerable.js lastIndexOf treats from=0 as "not given" (`from || l - 1`) and searches the whole list',
        },
        () => {
            const list = makeEnumerable(['a', 'b', 'b']);
            assert.equal(list.lastIndexOf('b', 0), -1);
        },
    );

    test('binarySearch finds the insertion point in a sorted list', () => {
        const list = makeEnumerable([1, 3, 3, 5, 7]);
        assert.equal(list.binarySearch(0), 0);
        assert.equal(list.binarySearch(3), 1, 'first of equal items');
        assert.equal(list.binarySearch(4), 3);
        assert.equal(list.binarySearch(8), 5);
        assert.equal(makeEnumerable([]).binarySearch(1), 0);
    });

    test('binarySearch uses a custom comparator', () => {
        const list = makeEnumerable([{ n: 9 }, { n: 5 }, { n: 1 }]);
        const descending = (a, b) => b.n - a.n;
        assert.equal(list.binarySearch({ n: 6 }, descending), 1);
        assert.equal(list.binarySearch({ n: 0 }, descending), 3);
    });

    test('find and findLast return the matching item or null', () => {
        const list = makeEnumerable([1, 2, 3, 4]);
        assert.equal(
            list.find((n) => n % 2 === 0),
            2,
        );
        assert.equal(
            list.findLast((n) => n % 2 === 1),
            3,
        );
        assert.equal(
            list.find(() => false),
            null,
        );
        assert.equal(
            list.findLast(() => false),
            null,
        );
    });

    test('callbacks get (value, index, enumerable) and the bind', () => {
        const list = makeEnumerable(['x', 'y']);
        const bind = { prefix: '>' };
        const calls = [];
        list.forEach(function (value, index, enumerable) {
            calls.push([this.prefix + value, index, enumerable]);
        }, bind);
        assert.deepEqual(calls, [
            ['>x', 0, list],
            ['>y', 1, list],
        ]);
        assert.deepEqual(
            list.map(function (value) {
                return this.prefix + value;
            }, bind),
            ['>x', '>y'],
        );
    });

    test('filter, map, every and some', () => {
        const list = makeEnumerable([1, 2, 3, 4]);
        assert.deepEqual(
            list.filter((n) => n > 2),
            [3, 4],
        );
        assert.deepEqual(
            list.map((n, i) => n * i),
            [0, 2, 6, 12],
        );
        assert.equal(
            list.every((n) => n > 0),
            true,
        );
        assert.equal(
            list.every((n) => n < 4),
            false,
        );
        assert.equal(
            list.some((n) => n === 3),
            true,
        );
        assert.equal(
            list.some((n) => n === 5),
            false,
        );
        const empty = makeEnumerable([]);
        assert.equal(
            empty.every(() => false),
            true,
        );
        assert.equal(
            empty.some(() => true),
            false,
        );
    });

    test('every and some stop as soon as the answer is known', () => {
        const list = makeEnumerable([1, 2, 3, 4]);
        const seen = [];
        list.some((n) => {
            seen.push(n);
            return n === 2;
        });
        assert.deepEqual(seen, [1, 2]);
    });

    test('take stops once max items are accepted', () => {
        const list = makeEnumerable([1, 2, 3, 4, 5, 6]);
        const seen = [];
        const result = list.take(2, (n) => {
            seen.push(n);
            return n % 2 === 0;
        });
        assert.deepEqual(result, [2, 4]);
        assert.deepEqual(seen, [1, 2, 3, 4]);
        assert.deepEqual(list.take(3), [1, 2, 3], 'accepts all by default');
        assert.deepEqual(list.take(10), [1, 2, 3, 4, 5, 6]);
    });

    test('flatMap flattens array results', () => {
        const list = makeEnumerable([1, 2]);
        assert.deepEqual(
            list.flatMap((n) => [n, n * 10]),
            [1, 10, 2, 20],
        );
        assert.deepEqual(
            list.flatMap((n) => n),
            [1, 2],
        );
    });

    test(
        'flatMap only flattens one level',
        {
            todo: 'Enumerable.js flatMap pushes `...result.flat()`, flattening two levels where the docs (and Array#flatMap) say one',
        },
        () => {
            const list = makeEnumerable([1]);
            assert.deepEqual(
                list.flatMap((n) => [n, [n]]),
                [1, [1]],
            );
        },
    );

    test('reduce with and without an initial value', () => {
        const list = makeEnumerable([1, 2, 3]);
        assert.equal(
            list.reduce((acc, n) => acc + n),
            6,
        );
        assert.equal(
            list.reduce((acc, n) => acc + n, 10),
            16,
        );
        const indexes = [];
        list.reduce((acc, n, i, enumerable) => {
            indexes.push([i, enumerable === list]);
            return acc;
        });
        assert.deepEqual(indexes, [
            [1, true],
            [2, true],
        ]);
        assert.equal(
            makeEnumerable([]).reduce((acc) => acc, 'init'),
            'init',
        );
    });

    test('reduce of an empty enumerable with no initial value throws', () => {
        assert.throws(() => makeEnumerable([]).reduce((acc) => acc), TypeError);
    });

    test('slice copies a range', () => {
        const list = makeEnumerable(['a', 'b', 'c', 'd']);
        assert.deepEqual(list.slice(), ['a', 'b', 'c', 'd']);
        assert.deepEqual(list.slice(1), ['b', 'c', 'd']);
        assert.deepEqual(list.slice(1, 3), ['b', 'c']);
        assert.deepEqual(list.slice(1, -1), ['b', 'c']);
        assert.deepEqual(list.slice(0, -10), []);
    });

    test(
        'slice with an end of 0 is empty',
        {
            todo: 'Enumerable.js slice treats end=0 as "not given" (`!end`) and returns everything',
        },
        () => {
            assert.deepEqual(makeEnumerable(['a', 'b']).slice(0, 0), []);
        },
    );

    test(
        'slice with a negative start counts from the end',
        {
            todo: 'Enumerable.js slice does not normalise a negative start, producing holes/undefined',
        },
        () => {
            assert.deepEqual(makeEnumerable(['a', 'b', 'c']).slice(-2), [
                'b',
                'c',
            ]);
        },
    );
});
