import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { Heap } from '../../source/foundation/Heap.js';

const ascending = (a, b) => a - b;

const drain = (heap) => {
    const out = [];
    while (heap.length) {
        out.push(heap.pop());
    }
    return out;
};

describe('Heap', () => {
    test('pops items in comparator order', () => {
        const heap = new Heap(ascending);
        const values = [5, 3, 9, 1, 7, 3, 8, 2, 6, 4, 0];
        values.forEach((value) => heap.push(value));
        assert.equal(heap.length, values.length);
        assert.equal(heap.peek(), 0);
        assert.deepEqual(
            drain(heap),
            values.slice().sort((a, b) => a - b),
        );
    });

    test('honours a custom comparator', () => {
        const heap = new Heap((a, b) => b.priority - a.priority);
        heap.push({ id: 'low', priority: 1 })
            .push({ id: 'high', priority: 10 })
            .push({ id: 'mid', priority: 5 });
        assert.deepEqual(
            drain(heap).map((item) => item.id),
            ['high', 'mid', 'low'],
        );
    });

    test('ignores null and undefined pushes', () => {
        const heap = new Heap(ascending);
        heap.push(null).push(undefined).push(0);
        assert.equal(heap.length, 1);
        assert.equal(heap.pop(), 0);
    });

    test('pop on an empty heap returns null', () => {
        const heap = new Heap(ascending);
        assert.equal(heap.pop(), null);
        assert.equal(heap.peek(), undefined);
        heap.push(1);
        heap.pop();
        assert.equal(heap.pop(), null);
        assert.equal(heap.length, 0);
    });

    test('remove takes out an arbitrary item and keeps heap order', () => {
        const items = [8, 4, 12, 2, 6, 10, 14, 1, 3, 5, 7].map((n) => ({ n }));
        for (let i = 0; i < items.length; i += 1) {
            const heap = new Heap((a, b) => a.n - b.n);
            items.forEach((item) => heap.push(item));
            heap.remove(items[i]);
            assert.equal(heap.length, items.length - 1);
            const expected = items
                .filter((_, j) => j !== i)
                .map((item) => item.n)
                .sort((a, b) => a - b);
            assert.deepEqual(
                drain(heap).map((item) => item.n),
                expected,
                `removing ${items[i].n}`,
            );
        }
    });

    test('remove of an absent item, null or from empty is a no-op', () => {
        const heap = new Heap(ascending);
        heap.remove(1);
        heap.push(2).push(1);
        heap.remove(3).remove(null);
        assert.equal(heap.length, 2);
        assert.deepEqual(drain(heap), [1, 2]);
    });

    test('remove matches by identity, not equality', () => {
        const a = { n: 1 };
        const b = { n: 1 };
        const heap = new Heap((x, y) => x.n - y.n);
        heap.push(a);
        heap.remove(b);
        assert.equal(heap.length, 1);
        heap.remove(a);
        assert.equal(heap.length, 0);
    });

    test('forEach visits only the current items', () => {
        const heap = new Heap(ascending);
        [3, 1, 2].forEach((n) => heap.push(n));
        heap.pop();
        const seen = [];
        heap.forEach((n) => seen.push(n));
        assert.deepEqual(seen.sort(), [2, 3]);
    });
});
