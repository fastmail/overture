import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { ObservableArray } from '../../source/foundation/ObservableArray.js';
import { Obj } from './helpers.mjs';

const makeObserver = () => {
    const calls = [];
    return {
        calls,
        changed(object, start, end) {
            calls.push([start, end]);
        },
    };
};

describe('ObservableRange', () => {
    test('range observers fire only for intersecting changes', () => {
        const array = new ObservableArray([0, 1, 2, 3, 4, 5]);
        const observer = makeObserver();
        array.addObserverForRange({ start: 2, end: 4 }, observer, 'changed');
        array.rangeDidChange(0, 2);
        array.rangeDidChange(4, 6);
        array.rangeDidChange(1, 3);
        array.rangeDidChange(3);
        assert.deepEqual(observer.calls, [
            [1, 3],
            [3, 4],
        ]);
    });

    test('observers are given the changed object and range', () => {
        const array = new ObservableArray([0, 1]);
        let args;
        array.addObserverForRange({}, { m: (...a) => (args = a) }, 'm');
        array.rangeDidChange(0, 2);
        assert.deepEqual(args, [array, 0, 2]);
    });

    test('negative bounds count back from the length', () => {
        const array = new ObservableArray([0, 1, 2, 3, 4]);
        const observer = makeObserver();
        // The last two items.
        array.addObserverForRange({ start: -2 }, observer, 'changed');
        array.rangeDidChange(0, 3);
        array.rangeDidChange(3);
        const middle = makeObserver();
        array.addObserverForRange({ start: 1, end: -1 }, middle, 'changed');
        array.rangeDidChange(4);
        array.rangeDidChange(3);
        assert.deepEqual(observer.calls, [
            [3, 4],
            [4, 5],
            [3, 4],
        ]);
        assert.deepEqual(middle.calls, [[3, 4]]);
    });

    test('an open-ended range sees changes past the current length', () => {
        const array = new ObservableArray([0]);
        const observer = makeObserver();
        array.addObserverForRange({ start: 5 }, observer, 'changed');
        array.rangeDidChange(5, 8);
        assert.deepEqual(observer.calls, [[5, 8]]);
    });

    test('ranges are live', () => {
        const array = new ObservableArray([0, 1, 2, 3]);
        const observer = makeObserver();
        const range = { start: 0, end: 1 };
        array.addObserverForRange(range, observer, 'changed');
        array.rangeDidChange(2);
        range.end = 3;
        array.rangeDidChange(2);
        assert.deepEqual(observer.calls, [[2, 3]]);
    });

    test('removal needs the same range object, object and method', () => {
        const array = new ObservableArray([0, 1]);
        const observer = makeObserver();
        const range = { start: 0 };
        array.addObserverForRange(range, observer, 'changed');
        array.removeObserverForRange({ start: 0 }, observer, 'changed');
        array.removeObserverForRange(range, observer, 'other');
        array.rangeDidChange(0);
        assert.equal(observer.calls.length, 1);
        array.removeObserverForRange(range, observer, 'changed');
        array.rangeDidChange(0);
        assert.equal(observer.calls.length, 1);
        assert.equal(array.hasRangeObservers(), false);
    });

    test('removing one of several observers keeps the rest', () => {
        const array = new ObservableArray([0]);
        const a = makeObserver();
        const b = makeObserver();
        const range = {};
        array.addObserverForRange(range, a, 'changed');
        array.addObserverForRange(range, b, 'changed');
        array.removeObserverForRange(range, a, 'changed');
        array.rangeDidChange(0);
        assert.deepEqual([a.calls.length, b.calls.length], [0, 1]);
    });

    test('hasRangeObservers ignores the object observing itself', () => {
        const array = new ObservableArray([0]);
        assert.equal(array.hasRangeObservers(), false);
        array.addObserverForRange({}, array, 'toString');
        assert.equal(array.hasRangeObservers(), false);
        array.addObserverForRange({}, makeObserver(), 'changed');
        assert.equal(array.hasRangeObservers(), true);
    });

    test('rangeDidChange notifies index and "[]" observers', () => {
        const array = new ObservableArray([0, 1, 2]);
        const seen = [];
        const observer = { m: (o, key) => seen.push(key) };
        array.addObserverForKey('0', observer, 'm');
        array.addObserverForKey('2', observer, 'm');
        array.addObserverForKey('[]', observer, 'm');
        array.rangeDidChange(1, 3);
        assert.deepEqual(seen.sort(), ['2', '[]']);
    });

    test('works with a custom observable having a length', () => {
        const list = new Obj({ length: 3 });
        Object.assign(
            list,
            Object.fromEntries(
                ['rangeDidChange', 'addObserverForRange'].map((name) => [
                    name,
                    ObservableArray.prototype[name],
                ]),
            ),
        );
        const observer = makeObserver();
        list.addObserverForRange({ start: -1 }, observer, 'changed');
        list.rangeDidChange(0, 2);
        list.rangeDidChange(2);
        assert.deepEqual(observer.calls, [[2, 3]]);
    });
});
