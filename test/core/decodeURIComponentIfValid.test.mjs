import assert from 'node:assert/strict';
import { test } from 'node:test';

import { decodeURIComponentIfValid } from '../../source/core/decodeURIComponentIfValid.js';

test('decodes valid percent-encoding', () => {
    assert.equal(decodeURIComponentIfValid('a%20b%2Fc'), 'a b/c');
    assert.equal(decodeURIComponentIfValid('%E2%9C%93'), '✓');
});

test('returns the input unchanged when it is not valid encoding', () => {
    assert.equal(decodeURIComponentIfValid('100%'), '100%');
    assert.equal(decodeURIComponentIfValid('%E2%9C'), '%E2%9C');
    assert.equal(decodeURIComponentIfValid('%zz'), '%zz');
});
