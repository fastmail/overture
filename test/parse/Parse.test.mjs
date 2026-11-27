import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    define,
    firstMatch,
    longestMatch,
    not,
    optional,
    ParseResult,
    repeat,
    sequence,
} from '../../source/parse/Parse.js';

const word = define('word', /^[a-z]+/);
const number = define('number', /^\d+/);
const space = define('space', /^\s+/);

const run = (pattern, string) => {
    const parse = new ParseResult(string);
    const matched = pattern(parse);
    return { matched, rest: parse.string, tokens: parse.tokens };
};

describe('define', () => {
    test('consumes a match and records a token with its context', () => {
        const pattern = define('greeting', /^hello/i, 'hi');
        assert.deepEqual(run(pattern, 'Hello world'), {
            matched: true,
            rest: ' world',
            tokens: [['greeting', 'Hello', 'hi']],
        });
    });

    test('records a null context when none is given', () => {
        assert.deepEqual(run(word, 'abc').tokens, [['word', 'abc', null]]);
    });

    test('leaves the parse untouched on no match', () => {
        assert.deepEqual(run(number, 'abc'), {
            matched: false,
            rest: 'abc',
            tokens: [],
        });
    });
});

describe('optional', () => {
    test('always succeeds, consuming only if the pattern matches', () => {
        assert.deepEqual(run(optional(number), '12a'), {
            matched: true,
            rest: 'a',
            tokens: [['number', '12', null]],
        });
        assert.deepEqual(run(optional(number), 'a'), {
            matched: true,
            rest: 'a',
            tokens: [],
        });
    });
});

describe('not', () => {
    test('succeeds only if the pattern does not match, consuming nothing', () => {
        assert.deepEqual(run(not(number), 'abc'), {
            matched: true,
            rest: 'abc',
            tokens: [],
        });
        assert.deepEqual(run(not(number), '123'), {
            matched: false,
            rest: '123',
            tokens: [],
        });
    });
});

describe('sequence', () => {
    test('matches every pattern in order', () => {
        assert.deepEqual(run(sequence([word, space, number]), 'abc 12!'), {
            matched: true,
            rest: '!',
            tokens: [
                ['word', 'abc', null],
                ['space', ' ', null],
                ['number', '12', null],
            ],
        });
    });

    test('is all or nothing', () => {
        assert.deepEqual(run(sequence([word, space, number]), 'abc def'), {
            matched: false,
            rest: 'abc def',
            tokens: [],
        });
    });

    test('can look ahead with not', () => {
        const wordNotBeforeNumber = sequence([word, not(number)]);
        assert.equal(run(wordNotBeforeNumber, 'abc!').matched, true);
        assert.equal(run(wordNotBeforeNumber, 'abc1').matched, false);
    });
});

describe('repeat', () => {
    const wordThenSpace = sequence([word, optional(space)]);

    test('matches as many times as possible', () => {
        const { matched, rest, tokens } = run(
            repeat(wordThenSpace, 1),
            'a b c 1',
        );
        assert.equal(matched, true);
        assert.equal(rest, '1');
        assert.deepEqual(
            tokens
                .filter(([type]) => type === 'word')
                .map(([, value]) => value),
            ['a', 'b', 'c'],
        );
    });

    test('stops at the maximum', () => {
        assert.equal(run(repeat(wordThenSpace, 1, 2), 'a b c').rest, 'c');
    });

    test('fails without consuming if under the minimum', () => {
        assert.deepEqual(run(repeat(wordThenSpace, 3), 'a b 1'), {
            matched: false,
            rest: 'a b 1',
            tokens: [],
        });
    });

    test('succeeds with no matches when the minimum is 0', () => {
        assert.deepEqual(run(repeat(number, 0), 'abc'), {
            matched: true,
            rest: 'abc',
            tokens: [],
        });
    });
});

describe('firstMatch', () => {
    test('uses the first pattern that matches', () => {
        const shortWord = define('short', /^[a-z]/);
        assert.deepEqual(
            run(firstMatch([number, shortWord, word]), 'abc').tokens,
            [['short', 'a', null]],
        );
    });

    test('fails if nothing matches', () => {
        assert.equal(run(firstMatch([number, space]), 'abc').matched, false);
    });
});

describe('longestMatch', () => {
    const one = define('one', /^a/);
    const two = define('two', /^ab/);
    const three = define('three', /^abc/);
    const otherThree = define('otherThree', /^abc/);

    test('uses the pattern consuming the most input', () => {
        assert.deepEqual(run(longestMatch([one, three, two]), 'abcd'), {
            matched: true,
            rest: 'd',
            tokens: [['three', 'abc', null]],
        });
    });

    test('prefers the earlier pattern on a tie', () => {
        assert.deepEqual(
            run(longestMatch([otherThree, one, three]), 'abcd').tokens,
            [['otherThree', 'abc', null]],
        );
    });

    test('stops at the first pattern consuming everything', () => {
        let triedLater = false;
        const spy = () => {
            triedLater = true;
            return false;
        };
        assert.equal(run(longestMatch([one, three, spy]), 'abc').rest, '');
        assert.equal(triedLater, false);
    });

    test('fails without consuming if nothing matches', () => {
        assert.deepEqual(run(longestMatch([number]), 'abc'), {
            matched: false,
            rest: 'abc',
            tokens: [],
        });
    });
});

describe('ParseResult', () => {
    test('clone copies the token list so the original is unaffected', () => {
        const parse = new ParseResult('abc 1');
        word(parse);
        const clone = parse.clone();
        space(clone);
        assert.equal(parse.string, ' 1');
        assert.equal(parse.tokens.length, 1);
        assert.equal(clone.string, '1');
        assert.equal(clone.tokens.length, 2);
    });

    test('assimilate takes over the state of another parse', () => {
        const parse = new ParseResult('abc');
        const other = parse.clone();
        word(other);
        parse.assimilate(other);
        assert.equal(parse.string, '');
        assert.deepEqual(parse.tokens, [['word', 'abc', null]]);
    });
});
