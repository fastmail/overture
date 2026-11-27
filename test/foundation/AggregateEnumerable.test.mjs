import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import '../../source/core/Array.js';
import { AggregateEnumerable } from '../../source/foundation/AggregateEnumerable.js';
import { ObservableArray } from '../../source/foundation/ObservableArray.js';

describe('AggregateEnumerable', () => {
    test('presents several sources as one list', () => {
        const all = new AggregateEnumerable([
            ['a', 'b'],
            [],
            new ObservableArray(['c']),
            ['d', 'e'],
        ]);
        assert.equal(all.get('length'), 5);
        assert.deepEqual(
            [0, 1, 2, 3, 4].map((i) => all.at(i)),
            ['a', 'b', 'c', 'd', 'e'],
        );
        assert.equal(all.at(5), undefined);
    });

    test('counts a negative index back from the end of the last source', () => {
        const all = new AggregateEnumerable([['a', 'b'], [], ['c']]);
        assert.equal(all.at(-1), 'c');
        assert.equal(all.at(-3), 'a');
        assert.equal(all.at(-4), undefined);
    });

    test('supports the Enumerable methods', () => {
        const all = new AggregateEnumerable([
            [1, 2],
            [3, 4],
        ]);
        assert.deepEqual(
            all.map((n) => n * 2),
            [2, 4, 6, 8],
        );
        assert.equal(all.indexOf(3), 2);
        assert.equal(all.last(), 4);
        assert.deepEqual(all.slice(1, 3), [2, 3]);
    });

    test('an empty aggregate has no items', () => {
        const all = new AggregateEnumerable([]);
        assert.equal(all.get('length'), 0);
        assert.equal(all.at(0), undefined);
    });

    test('passes extra constructor arguments on as mixins', () => {
        const all = new AggregateEnumerable([[1]], { label: 'x' });
        assert.equal(all.get('label'), 'x');
    });
});
