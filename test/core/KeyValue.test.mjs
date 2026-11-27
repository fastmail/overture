import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    filter,
    fromQueryString,
    keyOf,
    zip,
} from '../../source/core/KeyValue.js';

describe('keyOf', () => {
    test('returns the first key mapping to a strictly equal value', () => {
        const value = {};
        assert.equal(keyOf({ a: 1, b: value, c: value }, value), 'b');
        assert.equal(keyOf({ a: 1, b: '1' }, '1'), 'b');
    });

    test('returns null when no key has the value', () => {
        assert.equal(keyOf({ a: 1 }, 2), null);
        assert.equal(keyOf({ a: {} }, {}), null);
        assert.equal(keyOf({}, undefined), null);
    });
});

describe('filter', () => {
    test('keeps only the entries the predicate accepts', () => {
        const seen = [];
        const result = filter({ a: 1, b: 2, c: 3 }, (key, value) => {
            seen.push([key, value]);
            return value !== 2;
        });
        assert.deepEqual(result, { a: 1, c: 3 });
        assert.deepEqual(seen, [
            ['a', 1],
            ['b', 2],
            ['c', 3],
        ]);
    });

    test('returns a new object, leaving the input untouched', () => {
        const input = { a: 1 };
        const result = filter(input, () => true);
        assert.notEqual(result, input);
        assert.deepEqual(input, { a: 1 });
    });
});

describe('zip', () => {
    test('pairs keys with the values at the same index', () => {
        assert.deepEqual(zip(['a', 'b'], [1, 2]), { a: 1, b: 2 });
    });

    test('stops at the shorter of the two arrays', () => {
        assert.deepEqual(zip(['a', 'b', 'c'], [1]), { a: 1 });
        assert.deepEqual(zip(['a'], [1, 2, 3]), { a: 1 });
        assert.deepEqual(zip([], [1]), {});
    });
});

describe('fromQueryString', () => {
    test('parses key/value pairs and percent-decodes both', () => {
        assert.deepEqual(fromQueryString('a=1&b%20c=d%26e'), {
            'a': '1',
            'b c': 'd&e',
        });
    });

    test('decodes + as a space', () => {
        assert.deepEqual(fromQueryString('q=hello+world&a+b=c'), {
            'q': 'hello world',
            'a b': 'c',
        });
        assert.deepEqual(fromQueryString('q=1%2B1'), { q: '1+1' });
    });

    test('keeps everything after the first = in the value', () => {
        assert.deepEqual(fromQueryString('expr=a=b&t=x=='), {
            expr: 'a=b',
            t: 'x==',
        });
    });

    test('ignores empty pairs', () => {
        assert.deepEqual(fromQueryString(''), {});
        assert.deepEqual(fromQueryString('a=1&&b=2&'), { a: '1', b: '2' });
    });

    test('a key without a value maps to undefined', () => {
        assert.deepEqual(fromQueryString('flag&x='), {
            flag: undefined,
            x: '',
        });
    });

    test('later duplicates win', () => {
        assert.deepEqual(fromQueryString('a=1&a=2'), { a: '2' });
    });

    test('leaves invalid percent-encoding undecoded rather than throwing', () => {
        assert.deepEqual(fromQueryString('q=100%'), { q: '100%' });
    });
});
