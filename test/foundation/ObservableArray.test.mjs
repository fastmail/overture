import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { ObservableArray } from '../../source/foundation/ObservableArray.js';
import { Obj } from './helpers.mjs';

// Records 'length' and '[]' notifications and every range change.
const watch = (array) => {
    const log = { length: [], contents: 0, ranges: [] };
    const observer = {
        length: (o, k, oldValue, newValue) =>
            log.length.push([oldValue, newValue]),
        contents: () => (log.contents += 1),
        range: (o, start, end) => log.ranges.push([start, end]),
    };
    array.addObserverForKey('length', observer, 'length');
    array.addObserverForKey('[]', observer, 'contents');
    array.addObserverForRange({}, observer, 'range');
    return log;
};

describe('ObservableArray', () => {
    test('reads like an array', () => {
        const array = new ObservableArray(['a', 'b', 'c']);
        assert.equal(array.get('length'), 3);
        assert.equal(array.getObjectAt(1), 'b');
        assert.equal(array.join('-'), 'a-b-c');
        assert.deepEqual(array.slice(1), ['b', 'c']);
        assert.equal(array.indexOf('c'), 2);
        assert.equal(array.first(), 'a');
        assert.equal(array.last(), 'c');
        assert.equal(new ObservableArray().get('length'), 0);
    });

    test('get("[]") returns a copy of the contents', () => {
        const array = new ObservableArray([1, 2]);
        const copy = array.get('[]');
        copy.push(3);
        assert.equal(array.get('length'), 2);
    });

    test('setObjectAt within range notifies just that index', () => {
        const array = new ObservableArray(['a', 'b']);
        const log = watch(array);
        array.setObjectAt(1, 'B');
        assert.deepEqual(array.get('[]'), ['a', 'B']);
        assert.deepEqual(log, { length: [], contents: 1, ranges: [[1, 2]] });
    });

    test('setObjectAt beyond the end grows the array', () => {
        const array = new ObservableArray(['a']);
        const log = watch(array);
        array.setObjectAt(3, 'd');
        assert.equal(array.get('length'), 4);
        assert.deepEqual(log.length, [[1, 4]]);
        assert.deepEqual(log.ranges, [[3, 4]]);
    });

    test('push, pop, shift and unshift notify length and range', () => {
        const array = new ObservableArray(['b']);
        const log = watch(array);
        assert.equal(array.push('c', 'd'), 3);
        assert.equal(array.unshift('a'), 4);
        assert.deepEqual(array.get('[]'), ['a', 'b', 'c', 'd']);
        assert.equal(array.pop(), 'd');
        assert.equal(array.shift(), 'a');
        assert.deepEqual(array.get('[]'), ['b', 'c']);
        assert.deepEqual(log.length, [
            [1, 3],
            [3, 4],
            [4, 3],
            [3, 2],
        ]);
        assert.deepEqual(log.ranges, [
            [1, 3],
            [0, 4],
            [3, 4],
            [0, 3],
        ]);
        assert.equal(log.contents, 4);
    });

    test('splice with equal counts only notifies the replaced range', () => {
        const array = new ObservableArray(['a', 'b', 'c', 'd']);
        const log = watch(array);
        assert.deepEqual(array.splice(1, 2, 'x', 'y'), ['b', 'c']);
        assert.deepEqual(array.get('[]'), ['a', 'x', 'y', 'd']);
        assert.deepEqual(log.length, []);
        assert.deepEqual(log.ranges, [[1, 3]]);
    });

    test('replaceObjectsAt past the end appends at that index', () => {
        const array = new ObservableArray(['a']);
        assert.deepEqual(array.replaceObjectsAt(3, 0, ['d']), []);
        assert.equal(array.get('length'), 4);
        assert.equal(array.getObjectAt(3), 'd');
        assert.equal(array.getObjectAt(2), undefined);
    });

    test('setting "[]" notifies only the range that differs', () => {
        const array = new ObservableArray(['a', 'b', 'c', 'd']);
        const log = watch(array);
        array.set('[]', ['a', 'x', 'y', 'd']);
        assert.deepEqual(log.ranges, [[1, 3]]);
        assert.deepEqual(log.length, []);

        array.set('[]', ['a', 'x', 'y', 'd']);
        assert.deepEqual(log.ranges, [[1, 3]], 'identical contents: no range');

        array.set('[]', ['a', 'x']);
        assert.deepEqual(log.length, [[4, 2]]);
        assert.deepEqual(log.ranges.at(-1), [2, 4]);
        assert.deepEqual(array.get('[]'), ['a', 'x']);
    });

    test('setting length truncates and notifies the removed range', () => {
        const array = new ObservableArray([1, 2, 3, 4]);
        const log = watch(array);
        array.set('length', 2);
        assert.deepEqual(array.get('[]'), [1, 2]);
        assert.deepEqual(log.ranges, [[2, 4]]);
        // length is volatile, so set() has no old value to report.
        assert.deepEqual(log.length, [[undefined, 2]]);
        array.set('length', 2);
        assert.equal(log.ranges.length, 1);
    });

    test('sort and reverse notify the whole range', () => {
        const array = new ObservableArray([3, 1, 2]);
        const log = watch(array);
        assert.equal(
            array.sort((a, b) => a - b),
            array,
        );
        assert.deepEqual(array.get('[]'), [1, 2, 3]);
        array.reverse();
        assert.deepEqual(array.get('[]'), [3, 2, 1]);
        assert.deepEqual(log.ranges, [
            [0, 3],
            [0, 3],
        ]);
    });

    test('include adds only missing items; erase removes all matches', () => {
        const array = new ObservableArray(['a', 'b', 'a', 'c', 'a']);
        array.include('b').include('d');
        assert.deepEqual(array.get('[]'), ['a', 'b', 'a', 'c', 'a', 'd']);
        array.erase('a');
        assert.deepEqual(array.get('[]'), ['b', 'c', 'd']);
        array.erase('z');
        assert.equal(array.get('length'), 3);
    });

    test('concat unwraps other ObservableArrays', () => {
        const array = new ObservableArray([1]);
        const other = new ObservableArray([2, 3]);
        assert.deepEqual(array.concat(other, [4], 5), [1, 2, 3, 4, 5]);
        assert.deepEqual(array.get('[]'), [1], 'original unchanged');
    });

    test('observers of an index hear when it changes', () => {
        const array = new ObservableArray(['a', 'b', 'c']);
        const seen = [];
        array.addObserverForKey('1', { m: (o, key) => seen.push(key) }, 'm');
        array.setObjectAt(0, 'x');
        array.setObjectAt(1, 'y');
        array.splice(0, 1);
        assert.deepEqual(seen, ['1', '1']);
    });

    test('a path through an index follows replacement of the item', () => {
        const array = new ObservableArray([new Obj({ name: 'a' })]);
        const seen = [];
        array.addObserverForPath(
            '0.name',
            { m: (o, key, oldV, newV) => seen.push(newV) },
            'm',
        );
        const replacement = new Obj({ name: 'b' });
        array.setObjectAt(0, replacement);
        replacement.set('name', 'c');
        assert.deepEqual(seen, ['b', 'c']);
    });

    test(
        'a path through an index observes the item already there',
        {
            todo: 'ObservableProps#addObserverForPath resolves the first key with get(), so a numeric key on an ObservableArray never reaches getObjectAt and the existing item is not observed',
        },
        () => {
            const item = new Obj({ name: 'a' });
            const array = new ObservableArray([item]);
            const seen = [];
            array.addObserverForPath(
                '0.name',
                { m: (o, key, oldV, newV) => seen.push(newV) },
                'm',
            );
            item.set('name', 'b');
            assert.deepEqual(seen, ['b']);
        },
    );

    test(
        'a path through an index stops observing a replaced item',
        {
            todo: 'ObservableRange#rangeDidChange calls propertyDidChange(key) with no old value, so path observers on the replaced item are never removed',
        },
        () => {
            const array = new ObservableArray([null]);
            const seen = [];
            array.addObserverForPath(
                '0.name',
                { m: (o, key, oldV, newV) => seen.push(newV) },
                'm',
            );
            const first = new Obj({ name: 'first' });
            array.setObjectAt(0, first);
            array.setObjectAt(0, new Obj({ name: 'second' }));
            seen.length = 0;
            first.set('name', 'stale');
            assert.deepEqual(seen, []);
        },
    );
});
