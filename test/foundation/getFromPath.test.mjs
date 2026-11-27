import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { getFromPath } from '../../source/foundation/getFromPath.js';

describe('getFromPath', () => {
    test('follows plain properties', () => {
        assert.equal(getFromPath({ a: { b: { c: 3 } } }, 'a.b.c'), 3);
        assert.equal(getFromPath({ a: 1 }, 'a'), 1);
    });

    test('uses get() where an object has one', () => {
        const inner = {
            get(key) {
                return key === 'x' ? 'via get' : undefined;
            },
            x: 'direct',
        };
        assert.equal(getFromPath({ inner }, 'inner.x'), 'via get');
    });

    test('uses getObjectAt() for numeric keys where available', () => {
        const list = {
            getObjectAt: (index) => ({ name: `item${index}` }),
            get: () => 'not this',
        };
        assert.equal(getFromPath({ list }, 'list.2.name'), 'item2');
        // Non-numeric keys still go through get().
        assert.equal(getFromPath({ list }, 'list.length'), 'not this');
    });

    test('returns undefined when the path breaks', () => {
        assert.equal(getFromPath({ a: null }, 'a.b'), undefined);
        assert.equal(getFromPath({}, 'a.b.c'), undefined);
        assert.equal(getFromPath(null, 'a'), undefined);
    });

    test('preserves falsy values at the end of the path', () => {
        assert.equal(getFromPath({ a: { b: 0 } }, 'a.b'), 0);
        assert.equal(getFromPath({ a: { b: '' } }, 'a.b'), '');
        assert.equal(getFromPath({ a: { b: null } }, 'a.b'), null);
    });

    test('an empty path returns the root', () => {
        const root = {};
        assert.equal(getFromPath(root, ''), root);
    });
});
