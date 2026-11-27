import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BYTE_TO_HEX, HEX_TO_4_BITS } from '../../source/core/hex.js';

test('BYTE_TO_HEX maps every byte to its two-digit lower-case hex', () => {
    assert.equal(BYTE_TO_HEX.length, 256);
    for (let i = 0; i < 256; i += 1) {
        assert.equal(BYTE_TO_HEX[i], i.toString(16).padStart(2, '0'));
    }
});

test('HEX_TO_4_BITS inverts BYTE_TO_HEX for each nibble', () => {
    for (let i = 0; i < 256; i += 1) {
        const [high, low] = BYTE_TO_HEX[i];
        assert.equal((HEX_TO_4_BITS[high] << 4) | HEX_TO_4_BITS[low], i);
    }
    assert.equal(Object.keys(HEX_TO_4_BITS).length, 16);
    assert.equal(HEX_TO_4_BITS.A, undefined);
});
