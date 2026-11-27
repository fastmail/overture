import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { sortByProperties } from '../../source/core/sortByProperties.js';

const names = (items) => items.map((item) => item.name);

describe('sortByProperties', () => {
    test('accepts a single property name', () => {
        const items = [{ n: 3 }, { n: 1 }, { n: 2 }];
        items.sort(sortByProperties('n'));
        assert.deepEqual(
            items.map((item) => item.n),
            [1, 2, 3],
        );
    });

    test('compares strings case-insensitively', () => {
        const items = [{ name: 'bob' }, { name: 'Alice' }, { name: 'carol' }];
        items.sort(sortByProperties(['name']));
        assert.deepEqual(names(items), ['Alice', 'bob', 'carol']);
    });

    test('falls through to later properties on ties', () => {
        const items = [
            { name: 'b', age: 30 },
            { name: 'a', age: 40 },
            { name: 'c', age: 30 },
        ];
        items.sort(sortByProperties(['age', 'name']));
        assert.deepEqual(names(items), ['b', 'c', 'a']);
    });

    test('returns 0 when all properties are equal', () => {
        const compare = sortByProperties(['a', 'b']);
        assert.equal(compare({ a: 1, b: 'x' }, { a: 1, b: 'x' }), 0);
    });

    test('a - prefix reverses the order for that property only', () => {
        const items = [
            { name: 'a', age: 30 },
            { name: 'b', age: 40 },
            { name: 'c', age: 30 },
        ];
        items.sort(sortByProperties(['-age', 'name']));
        assert.deepEqual(names(items), ['b', 'a', 'c']);
    });

    test('empty strings sort first by default', () => {
        const items = [{ name: 'b' }, { name: '' }, { name: 'a' }];
        items.sort(sortByProperties('name'));
        assert.deepEqual(names(items), ['', 'a', 'b']);
    });

    test('a ! prefix sorts empty values last', () => {
        const items = [
            { name: 'b' },
            { name: '' },
            { name: null },
            { name: 'a' },
        ];
        items.sort(sortByProperties('!name'));
        assert.deepEqual(names(items).slice(0, 2), ['a', 'b']);
        assert.ok(!items[2].name && !items[3].name);
    });

    test('values of differing types are compared as strings', () => {
        const compare = sortByProperties('v');
        assert.ok(compare({ v: 10 }, { v: '9' }) < 0);
        assert.ok(compare({ v: '9' }, { v: 10 }) > 0);
        // Mixed types where one is missing: the missing value is empty.
        assert.ok(compare({ v: undefined }, { v: 1 }) < 0);
    });

    test('zero is an ordinary number, not an empty value', () => {
        const compare = sortByProperties('!n');
        assert.ok(compare({ n: 0 }, { n: 1 }) < 0);
        assert.ok(compare({ n: 1 }, { n: 0 }) > 0);
    });

    test('uses get() when the objects provide it', () => {
        const make = (value) => ({
            get: (key) => (key === 'v' ? value : null),
        });
        const items = [make(2), make(1), make(3)];
        items.sort(sortByProperties('v'));
        assert.deepEqual(
            items.map((item) => item.get('v')),
            [1, 2, 3],
        );
    });
});
