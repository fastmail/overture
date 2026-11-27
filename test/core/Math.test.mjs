import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { limit, mod } from '../../source/core/Math.js';

describe('limit', () => {
    test('returns the number unchanged when within range', () => {
        assert.equal(limit(5, 0, 10), 5);
        assert.equal(limit(0, 0, 10), 0);
        assert.equal(limit(10, 0, 10), 10);
    });

    test('clamps to the nearest bound when out of range', () => {
        assert.equal(limit(-3, 0, 10), 0);
        assert.equal(limit(42, 0, 10), 10);
        assert.equal(limit(-Infinity, -1, 1), -1);
    });
});

describe('mod', () => {
    test('matches % for non-negative numbers', () => {
        assert.equal(mod(7, 3), 1);
        assert.equal(mod(6, 3), 0);
    });

    test('always returns a non-negative result for a positive modulus', () => {
        assert.equal(mod(-1, 7), 6);
        // Exact multiples give -0, which is == 0.
        assert.ok(mod(-7, 7) === 0);
        assert.equal(mod(-15, 7), 6);
        assert.equal(mod(-0.5, 1), 0.5);
    });
});
