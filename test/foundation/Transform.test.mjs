import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as Transform from '../../source/foundation/Transform.js';

describe('Transform', () => {
    test('toBoolean and invert', () => {
        assert.equal(Transform.toBoolean(0), false);
        assert.equal(Transform.toBoolean('x'), true);
        assert.equal(Transform.invert(0), true);
        assert.equal(Transform.invert({}), false);
    });

    test('toString maps null/undefined to the empty string', () => {
        assert.equal(Transform.toString(null), '');
        assert.equal(Transform.toString(undefined), '');
        assert.equal(Transform.toString(0), '0');
        assert.equal(Transform.toString(false), 'false');
    });

    test('toInt parses base 10 and falls back to 0', () => {
        assert.equal(Transform.toInt('08'), 8);
        assert.equal(Transform.toInt('12.9px'), 12);
        assert.equal(Transform.toInt('abc'), 0);
        assert.equal(Transform.toInt(undefined), 0);
    });

    test('toFloat parses, giving NaN for junk', () => {
        assert.equal(Transform.toFloat('1.5em'), 1.5);
        assert.ok(Number.isNaN(Transform.toFloat('abc')));
    });

    test('defaultValue only replaces undefined', () => {
        const withDefault = Transform.defaultValue('d');
        assert.equal(withDefault(undefined), 'd');
        assert.equal(withDefault(null), null);
        assert.equal(withDefault(0), 0);
    });

    test('undefinedToNull', () => {
        assert.equal(Transform.undefinedToNull(undefined), null);
        assert.equal(Transform.undefinedToNull(0), 0);
        assert.equal(Transform.undefinedToNull(false), false);
    });

    test('isEqualToValue compares forwards and maps back in reverse', () => {
        const isRed = Transform.isEqualToValue('red');
        assert.equal(isRed('red', true), true);
        assert.equal(isRed('blue', true), false);
        assert.equal(isRed(true, false), 'red');
        // Unchecking syncs nothing back (undefined is not set by a binding).
        assert.equal(isRed(false, false), undefined);
    });
});
