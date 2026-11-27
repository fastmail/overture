import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    camelCase,
    capitalise,
    escapeHTML,
    escapeRegExp,
    formatString,
    hash,
    hyphenate,
    md5,
    runeAt,
} from '../../source/core/String.js';

describe('runeAt', () => {
    const smile = '\u{1F600}';
    const string = `a${smile}b`;

    test('returns ordinary characters as charAt does', () => {
        assert.equal(runeAt(string, 0), 'a');
        assert.equal(runeAt(string, 3), 'b');
    });

    test('returns the whole surrogate pair from either half', () => {
        assert.equal(runeAt(string, 1), smile);
        assert.equal(runeAt(string, 2), smile);
    });

    test('returns an empty string out of bounds', () => {
        assert.equal(runeAt(string, 4), '');
        assert.equal(runeAt(string, -1), '');
        assert.equal(runeAt('', 0), '');
    });

    test('returns an empty string for an unpaired surrogate', () => {
        assert.equal(runeAt('\uD83D', 0), '');
        assert.equal(runeAt('\uDE00x', 0), '');
        assert.equal(runeAt('\uD83Dx', 0), '');
    });

    test(
        'returns an empty string for a low surrogate after a non-surrogate',
        {
            todo: 'runeAt never checks the char before a low surrogate is a high surrogate, so it returns "x\\uDE00"',
        },
        () => {
            assert.equal(runeAt('x\uDE00', 1), '');
        },
    );
});

describe('formatString', () => {
    test('substitutes placeholders in order', () => {
        assert.equal(
            formatString('%s has %n items', 'Basket', 3),
            'Basket has 3 items',
        );
    });

    test('positional $n arguments can repeat and reorder', () => {
        assert.equal(formatString('%$2s %$1s %$2s', 'a', 'b'), 'b a b');
    });

    test('%% is a literal percent and does not consume an argument', () => {
        assert.equal(formatString('%n%% of %s', 50, 'total'), '50% of total');
    });

    test('%@ uses toString on the argument', () => {
        const object = { toString: () => 'custom' };
        assert.equal(formatString('[%@]', object), '[custom]');
    });

    test('%n supports a forced sign and a fixed precision', () => {
        assert.equal(formatString('%+n', 5), '+5');
        assert.equal(formatString('%+n', 0), '+0');
        assert.equal(formatString('%+n', -5), '-5');
        assert.equal(formatString('%.2n', 3.14159), '3.14');
        assert.equal(formatString('%.0n', 2.5), '3');
    });

    test('pads to a minimum width, right-aligned by default', () => {
        assert.equal(formatString('[%5s]', 'ab'), '[   ab]');
        assert.equal(formatString('[%-5s]', 'ab'), '[ab   ]');
        assert.equal(formatString("[%'05n]", 42), '[00042]');
        assert.equal(formatString('[%2s]', 'abcd'), '[abcd]');
    });

    test('combines every option as documented', () => {
        assert.equal(
            formatString("%+'*-16.3$2n", 'unused', 123.456789),
            '+123.457********',
        );
    });

    test('leaves text without placeholders untouched', () => {
        assert.equal(formatString('no placeholders'), 'no placeholders');
        assert.equal(formatString('%q is not a type', 1), '%q is not a type');
    });

    test('can be called repeatedly (the shared regexp is reset)', () => {
        assert.equal(formatString('%s-%s', 'a', 'b'), 'a-b');
        assert.equal(formatString('%s', 'c'), 'c');
    });
});

describe('escapeHTML', () => {
    test('escapes &, < and >', () => {
        assert.equal(
            escapeHTML('<a href="x">Tom & Jerry</a>'),
            '&lt;a href="x"&gt;Tom &amp; Jerry&lt;/a&gt;',
        );
    });

    test('escapes & first so entities are not double-escaped', () => {
        assert.equal(escapeHTML('&lt;'), '&amp;lt;');
    });
});

describe('escapeRegExp', () => {
    test('produces a pattern that matches the literal input', () => {
        const literal = 'a.b*c+d?e^f$g{h}i(j)k|l[m]n/o\\p-q';
        const regExp = new RegExp('^' + escapeRegExp(literal) + '$');
        assert.ok(regExp.test(literal));
        assert.ok(!regExp.test(literal.replace('.', 'x')));
    });

    test('leaves ordinary characters alone', () => {
        assert.equal(escapeRegExp('abc 123'), 'abc 123');
    });
});

describe('case conversion', () => {
    test('capitalise upper-cases only the first character', () => {
        assert.equal(capitalise('hello world'), 'Hello world');
        assert.equal(capitalise('éa'), 'Éa');
        assert.equal(capitalise(''), '');
    });

    test('camelCase converts hyphen + lower-case letter', () => {
        assert.equal(camelCase('border-top-width'), 'borderTopWidth');
        assert.equal(camelCase('a-1-B'), 'a-1-B');
    });

    test('hyphenate is the inverse of camelCase', () => {
        assert.equal(hyphenate('borderTopWidth'), 'border-top-width');
        assert.equal(camelCase(hyphenate('fooBarBaz')), 'fooBarBaz');
    });
});

describe('hash', () => {
    test('is deterministic and a signed 32-bit integer', () => {
        for (const string of [
            '',
            'a',
            'ab',
            'abc',
            'hello world',
            '\u{1F600}',
        ]) {
            const value = hash(string);
            assert.equal(value, hash(string));
            assert.equal(value, value | 0);
        }
    });

    test('distinguishes similar inputs', () => {
        const values = new Set(
            ['a', 'b', 'ab', 'ba', 'abc', 'abd', 'aaaa'].map(hash),
        );
        assert.equal(values.size, 7);
    });
});

describe('md5', () => {
    test('matches the RFC 1321 test vectors', () => {
        assert.equal(md5(''), 'd41d8cd98f00b204e9800998ecf8427e');
        assert.equal(md5('abc'), '900150983cd24fb0d6963f7d28e17f72');
        assert.equal(md5('message digest'), 'f96b697d7cb7938d525a2f31aaf161d0');
        assert.equal(
            md5('The quick brown fox jumps over the lazy dog'),
            '9e107d9d372bb6826bd81d3542a419d6',
        );
    });

    test('hashes the UTF-8 encoding of non-ASCII input', () => {
        assert.equal(md5('é'), '66ddcd97cfdeabb2f6fb8a999b4bc76f');
        assert.equal(md5('\u{1F600}'), '2a02eac39d716a70ecf37579185927b6');
    });

    test('pads correctly around block boundaries', () => {
        assert.equal(md5('a'.repeat(55)), 'ef1772b6dff9a122358552954ad0df65');
        assert.equal(md5('a'.repeat(56)), '3b0c8ac703f828b04c6c197006d17218');
        assert.equal(md5('a'.repeat(64)), '014842d480b571495a4a0363793f7367');
        assert.equal(md5('a'.repeat(1000)), 'cabe45dcc9ae5b66ba86600cca6b8ba8');
    });
});
