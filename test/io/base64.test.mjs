import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    b64tob64url,
    b64urltob64,
    b64UrlEncode,
    b64UrlDecode,
    bytesToBase64Url,
    base64UrlToBytes,
} from '../../source/io/base64.js';

const nodeBase64Url = (bytes) => Buffer.from(bytes).toString('base64url');

describe('base64 <-> base64url string conversion', () => {
    test('b64tob64url swaps the URL-unsafe characters and drops padding', () => {
        assert.equal(b64tob64url('a+b/c+/='), 'a-b_c-_');
        assert.equal(b64tob64url('YQ=='), 'YQ');
    });

    test('b64urltob64 restores the standard alphabet (without padding)', () => {
        assert.equal(b64urltob64('a-b_c-_'), 'a+b/c+/');
    });

    test('b64UrlEncode / b64UrlDecode round-trip binary strings', () => {
        // Chosen to produce + and / in standard base64.
        const binary = '\xfb\xff\xbf\x00\x01';
        const encoded = b64UrlEncode(binary);
        assert.equal(encoded, '-_-_AAE');
        assert.equal(b64UrlDecode(encoded), binary);
    });

    test('b64UrlDecode accepts unpadded input', () => {
        assert.equal(b64UrlDecode('YQ'), 'a');
        assert.equal(b64UrlDecode('YWI'), 'ab');
    });
});

describe('bytesToBase64Url', () => {
    test('matches a reference encoder for every length remainder', () => {
        const bytes = Uint8Array.from({ length: 64 }, (_, i) => (i * 37) & 255);
        for (let length = 0; length <= bytes.length; length += 1) {
            const slice = bytes.slice(0, length);
            assert.equal(
                bytesToBase64Url(slice),
                nodeBase64Url(slice),
                `length ${length}`,
            );
        }
    });

    test('covers every value in the alphabet', () => {
        const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
        assert.equal(bytesToBase64Url(bytes), nodeBase64Url(bytes));
    });

    test('accepts an ArrayBuffer', () => {
        const bytes = Uint8Array.from([0xfb, 0xff, 0xbf]);
        assert.equal(bytesToBase64Url(bytes.buffer), '-_-_');
    });

    test('encodes a sub-range when given start and end', () => {
        const bytes = Uint8Array.from([1, 2, 3, 4, 5, 6, 7]);
        assert.equal(
            bytesToBase64Url(bytes, 2, 6),
            nodeBase64Url(bytes.slice(2, 6)),
        );
    });
});

describe('base64UrlToBytes', () => {
    test('round-trips with bytesToBase64Url for every length remainder', () => {
        const bytes = Uint8Array.from({ length: 50 }, (_, i) => (i * 91) & 255);
        for (let length = 0; length <= bytes.length; length += 1) {
            const slice = bytes.slice(0, length);
            assert.deepEqual(
                base64UrlToBytes(bytesToBase64Url(slice)),
                slice,
                `length ${length}`,
            );
        }
    });

    test('decodes into a supplied buffer at an offset and stops when full', () => {
        const target = new Uint8Array(5);
        target[0] = 9;
        // "AQIDBA" is [1, 2, 3, 4]; only three bytes fit after offset 2.
        const result = base64UrlToBytes('AQIDBA', target, 2);
        assert.equal(result, target);
        assert.deepEqual([...target], [9, 0, 1, 2, 3]);
    });

    test('drops trailing bits that do not make up a whole byte', () => {
        // Three characters carry 18 bits: two whole bytes.
        assert.deepEqual([...base64UrlToBytes('AQI')], [1, 2]);
    });
});
