import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { i18n, Locale, makeEnglishLocale } from './helpers.mjs';

// Locale state is module-global, so these run in order: the first checks the
// initial state, the rest share an active English locale.

const en = makeEnglishLocale({
    getFormattedOrdinal: (n) => n + (n === 1 ? 'st' : 'th'),
    translations: {
        'Hello': () => 'Hello!',
        'Hello {value1}': (x, a) => x._lr(['Hi ', a[0]]),
        '{value1, plural, one {# file} other {# files}}': (x, a) =>
            x.p(a[0], '%n file', '%n files'),
        'Empty': () => '',
    },
});
const fr = new Locale({ code: 'fr', translations: {} });

describe('locale registry', () => {
    test('starts with no active locale', () => {
        assert.equal(i18n.getLocale(), null);
        assert.equal(i18n.activeLocaleCode, '');
    });

    test('setLocale ignores a locale that has not been added', () => {
        i18n.setLocale('fr');
        assert.equal(i18n.getLocale(), null);
        assert.equal(i18n.activeLocaleCode, '');
    });

    test('setLocale activates an added locale', () => {
        i18n.addLocale(en);
        i18n.addLocale(fr);
        i18n.setLocale('en');
        assert.equal(i18n.getLocale(), en);
        assert.equal(i18n.activeLocaleCode, 'en');
        assert.equal(i18n.get('code'), 'en');
    });

    test('getLocale looks up added locales by code', () => {
        assert.equal(i18n.getLocale('fr'), fr);
        assert.equal(i18n.getLocale('de'), null);
    });
});

describe('localise', () => {
    test('returns the translation, interpolating arguments', () => {
        assert.equal(i18n.localise('Hello'), 'Hello!');
        assert.equal(i18n.loc('Hello {value1}', 'Ann'), 'Hi Ann');
    });

    test('pluralises using the locale', () => {
        const key = '{value1, plural, one {# file} other {# files}}';
        assert.equal(i18n.loc(key, 1), '1 file');
        assert.equal(i18n.loc(key, 1234), '1,234 files');
    });

    test('returns the key itself when there is no translation', () => {
        assert.equal(
            i18n.loc('Untranslated {value1}', 'x'),
            'Untranslated {value1}',
        );
    });

    test('keeps an empty translation', () => {
        assert.equal(i18n.loc('Empty'), '');
    });
});

describe('formatting helpers', () => {
    test('delegate to the active locale', () => {
        assert.equal(i18n.number(1234.5), '1,234.5');
        assert.equal(i18n.ordinal(1), '1st');
        assert.equal(i18n.fileSize(1234567, 1), '1.2 MB');
        assert.equal(i18n.regionName('FR'), 'France');
        assert.equal(
            i18n.date(
                new Date(Date.UTC(2026, 0, 2, 3, 4)),
                'abbreviatedFullDate',
            ),
            'Fri, 2 Jan 2026',
        );
    });

    test('list joins items per the locale', () => {
        // CLDR's short English conjunction has been both "&" and "and".
        assert.match(i18n.list(['a', 'b', 'c']), /^a, b, (&|and) c$/);
        assert.equal(i18n.list(['a', 'b', 'c'], 'disjunction'), 'a, b, or c');
        assert.equal(i18n.list(['a']), 'a');
        assert.equal(i18n.list([]), '');
    });
});

describe('compare', () => {
    test('orders case-insensitively', () => {
        assert.ok(i18n.compare('apple', 'Banana') < 0);
        assert.ok(i18n.compare('Banana', 'apple') > 0);
        assert.equal(i18n.compare('ABC', 'abc'), 0);
    });

    test('ignores accents once a locale is set', () => {
        assert.equal(i18n.compare('résumé', 'Resume'), 0);
    });
});

describe('makeSearchRegExp', () => {
    const matches = (query, string) =>
        i18n.makeSearchRegExp(query).test(string);

    test('matches at the start of a word, ignoring case', () => {
        assert.ok(matches('foo', 'Foobar'));
        assert.ok(matches('foo', 'a foo'));
        assert.ok(matches('foo', 'a-foo'));
        assert.ok(matches('foo', 'a_foo'));
        assert.ok(!matches('foo', 'afoo'));
    });

    test('ignores diacritics and letter-like symbols', () => {
        assert.ok(matches('cafe', 'Café'));
        assert.ok(matches('uber', 'Über'));
        assert.ok(matches('ab', 'Ａｂ'), 'full-width letters');
    });

    test(
        'matches "Foøso" for "foo", as documented',
        { todo: 'ø (U+00F8) is missing from the O alternatives' },
        () => {
            assert.ok(matches('foo', 'Foøso'));
        },
    );

    test('puts the matched text in the second capture group', () => {
        assert.equal('xx-Föö'.match(i18n.makeSearchRegExp('foo'))[2], 'Föö');
        assert.equal('xfoo'.match(i18n.makeSearchRegExp('*oo'))[2], 'oo');
    });

    test('a leading * matches anywhere, not just at a word start', () => {
        assert.ok(matches('*oo', 'xfoo'));
        assert.ok(!matches('oo', 'xfoo'));
    });

    test('* matches up to the next character, ? any single character', () => {
        assert.ok(matches('f*o', 'fabco'));
        assert.ok(matches('f?o', 'fxo'));
        assert.ok(!matches('f?o', 'fo'));
        assert.ok(matches('foo*', 'foobar'), 'trailing * is ignored');
    });

    test('spaces separate alternative terms', () => {
        assert.ok(matches('foo bar', 'xx bar'));
        assert.ok(matches('foo bar', 'foo'));
        assert.ok(!matches('foo bar', 'baz'));
    });

    test('escapes regexp syntax', () => {
        assert.ok(matches('a.b', 'a.b'));
        assert.ok(!matches('a.b', 'axb'));
        assert.ok(matches('(x', '(x'));
        assert.ok(matches('a+b', 'a+b'));
    });

    test('trims the query', () => {
        assert.ok(!matches('  foo  ', 'xx bar'));
    });
});

describe('letterAlternatives', () => {
    test('maps each letter to a character class including both cases', () => {
        for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
            const pattern = new RegExp(
                '^' + i18n.letterAlternatives[letter] + '$',
            );
            assert.ok(pattern.test(letter), letter);
            assert.ok(pattern.test(letter.toLowerCase()), letter.toLowerCase());
        }
    });
});
