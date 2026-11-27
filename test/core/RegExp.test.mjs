import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    controlChars,
    domain,
    email,
    emailAndQueryParamsPattern,
    url,
    urlPattern,
} from '../../source/core/RegExp.js';

const findAll = (pattern, string) =>
    string.match(new RegExp(pattern, 'gi')) || [];

describe('domain', () => {
    test('accepts well-formed domains, case-insensitively', () => {
        assert.ok(domain.test('example.com'));
        assert.ok(domain.test('EXAMPLE.COM'));
        assert.ok(domain.test('sub.example.co.uk'));
        assert.ok(domain.test('my-site.museum'));
        assert.ok(domain.test('xn--bcher-kva.xn--p1ai'));
    });

    test('rejects malformed labels and unknown short TLDs', () => {
        assert.ok(!domain.test('example'));
        assert.ok(!domain.test('-bad.com'));
        assert.ok(!domain.test('bad-.com'));
        assert.ok(!domain.test('example.c'));
        assert.ok(!domain.test('example.zz'));
        assert.ok(!domain.test('example.com.'));
    });

    test('limits labels to 63 characters', () => {
        assert.ok(domain.test('a'.repeat(63) + '.com'));
        assert.ok(!domain.test('a'.repeat(64) + '.com'));
    });
});

describe('email', () => {
    test('captures an address embedded in text', () => {
        const match = email.exec('Contact: Joe <joe.bloggs+x@example.org>');
        assert.equal(match[1], 'joe.bloggs+x@example.org');
    });

    test('requires a recognised domain', () => {
        assert.equal(email.exec('a@b.c'), null);
        assert.equal(email.exec('not an email'), null);
    });
});

describe('emailAndQueryParamsPattern', () => {
    test('finds addresses in text', () => {
        assert.deepEqual(
            findAll(
                emailAndQueryParamsPattern,
                'mail john.smith+tag@example.com or jane@example.org now',
            ),
            ['john.smith+tag@example.com', 'jane@example.org'],
        );
    });

    test('includes mailto-style query parameters but not trailing punctuation', () => {
        assert.deepEqual(
            findAll(
                emailAndQueryParamsPattern,
                'Write to joe@example.com?subject=Hi&body=There.',
            ),
            ['joe@example.com?subject=Hi&body=There'],
        );
    });

    test('runs in linear time on a long run with no @', () => {
        const start = Date.now();
        findAll(emailAndQueryParamsPattern, 'a.'.repeat(50000));
        assert.ok(Date.now() - start < 1000);
    });
});

describe('url', () => {
    test('matches URLs with a protocol', () => {
        assert.equal(
            url.exec('see https://sub.example.co.uk/a?b=c&d=e#f now')[0],
            'https://sub.example.co.uk/a?b=c&d=e#f',
        );
    });

    test('matches bare domains with an optional port and path', () => {
        assert.deepEqual(
            findAll(urlPattern, 'visit example.com or example.org:8080/x?y=1'),
            ['example.com', 'example.org:8080/x?y=1'],
        );
    });

    test('does not match email addresses or file paths', () => {
        assert.deepEqual(findAll(urlPattern, 'john.smith@example.com'), []);
        assert.deepEqual(findAll(urlPattern, '/foo/bar.txt'), []);
    });

    test('excludes trailing sentence punctuation', () => {
        assert.equal(
            url.exec('Go to https://example.com/page.')[0],
            'https://example.com/page',
        );
        assert.equal(
            url.exec('Really? https://example.com/a?b=c!')[0],
            'https://example.com/a?b=c',
        );
    });

    test('keeps balanced parentheses in the path but not an enclosing one', () => {
        assert.equal(
            url.exec('(see https://en.wikipedia.org/wiki/Foo_(bar))')[0],
            'https://en.wikipedia.org/wiki/Foo_(bar)',
        );
    });

    test('matches a bare domain directly inside brackets', () => {
        assert.deepEqual(findAll(urlPattern, 'x <example.org>'), [
            'example.org',
        ]);
    });
});

describe('controlChars', () => {
    test('matches C0 controls and DEL, globally', () => {
        assert.equal(
            'a\u0000b\u001fc\u007fd\u0080'.replace(controlChars, ''),
            'abcd\u0080',
        );
        assert.ok(controlChars.global);
    });
});
