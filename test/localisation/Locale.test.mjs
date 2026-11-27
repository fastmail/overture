import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { i18n, Locale } from './helpers.mjs';

const { regionNames } =
    await import('../../source/localisation/regionNames.js');

describe('Locale constructor', () => {
    test('takes its properties from the mixin, falling back to defaults', () => {
        const locale = new Locale({ code: 'fr', decimalPoint: ',' });
        assert.equal(locale.code, 'fr');
        assert.equal(locale.decimalPoint, ',');
        assert.equal(locale.thousandsSeparator, ',');
        assert.deepEqual(locale.fileSizeUnits, ['B', 'KB', 'MB', 'GB']);
    });

    test('overrides individual date formats without losing the rest', () => {
        const locale = new Locale({
            code: 'en',
            dateFormats: { date: '%m/%d/%Y' },
        });
        assert.equal(locale.dateFormats.date, '%m/%d/%Y');
        assert.equal(locale.dateFormats.time24, '%H:%M');
        assert.equal(
            new Locale({ code: 'xx' }).dateFormats.date,
            '%d/%m/%Y',
            'other locales are unaffected',
        );
    });
});

describe('Locale#getFormattedNumber', () => {
    const en = new Locale({ code: 'en' });
    const de = new Locale({
        code: 'de',
        decimalPoint: ',',
        thousandsSeparator: '.',
    });

    test('groups thousands and keeps the fraction', () => {
        assert.equal(en.getFormattedNumber(1234567.891), '1,234,567.891');
        assert.equal(en.getFormattedNumber(-1234), '-1,234');
        assert.equal(en.getFormattedNumber('12345'), '12,345');
    });

    test('leaves numbers under 1000 untouched', () => {
        assert.equal(en.getFormattedNumber(999), '999');
        assert.equal(en.getFormattedNumber(0.5), '0.5');
    });

    test("uses the locale's separators", () => {
        assert.equal(de.getFormattedNumber(1234567.5), '1.234.567,5');
    });

    test('groups digits per the locale but with its own separator', () => {
        // Indian grouping is 2 digits after the first 3.
        const hi = new Locale({ code: 'hi', thousandsSeparator: ' ' });
        assert.equal(hi.getFormattedNumber(12345678), '1 23 45 678');
    });
});

describe('Locale#getFormattedOrdinal', () => {
    test('defaults to a trailing full stop', () => {
        assert.equal(new Locale({ code: 'de' }).getFormattedOrdinal(3), '3.');
    });
});

describe('Locale#getFormattedFileSize', () => {
    const en = new Locale({ code: 'en' });

    test('picks the largest unit under 1000', () => {
        assert.equal(en.getFormattedFileSize(0), '0\u00a0B');
        assert.equal(en.getFormattedFileSize(999), '999\u00a0B');
        assert.equal(en.getFormattedFileSize(1000), '1\u00a0KB');
        assert.equal(en.getFormattedFileSize(1500), '2\u00a0KB');
        assert.equal(en.getFormattedFileSize(1234567), '1\u00a0MB');
        assert.equal(en.getFormattedFileSize(2.5e9), '3\u00a0GB');
    });

    test('applies decimal places to MB and GB only', () => {
        assert.equal(en.getFormattedFileSize(1234567, 2), '1.23\u00a0MB');
        assert.equal(en.getFormattedFileSize(1500, 2), '2\u00a0KB');
    });

    test('stays in GB for huge sizes', () => {
        assert.equal(en.getFormattedFileSize(5e12), '5,000\u00a0GB');
    });

    test('uses localised units and decimal point', () => {
        const fr = new Locale({
            code: 'fr',
            decimalPoint: ',',
            fileSizeUnits: ['o', 'Ko', 'Mo', 'Go'],
        });
        assert.equal(fr.getFormattedFileSize(1234567, 1), '1,2\u00a0Mo');
    });

    test(
        'moves up a unit when rounding reaches 1000',
        { todo: 'rounds after choosing the unit, giving "1,000 KB"' },
        () => {
            assert.equal(en.getFormattedFileSize(999999), '1\u00a0MB');
        },
    );
});

describe('Locale#getFormattedDate', () => {
    // Thursday 5 March 2026, 14:07 UTC
    const date = new Date(Date.UTC(2026, 2, 5, 14, 7));

    // Date#format looks up day/month names in the active locale.
    i18n.addLocale(new Locale({ code: 'en' }));
    i18n.setLocale('en');

    test('formats with the named pattern', () => {
        const en = new Locale({ code: 'en' });
        assert.equal(en.getFormattedDate(date, 'date'), '05/03/2026');
        assert.equal(
            en.getFormattedDate(date, 'fullDateAndTime'),
            'Thursday, 5 March 2026 14:07',
        );
        assert.equal(en.getFormattedDate(date, 'shortDayMonth'), '5 Mar');
    });

    test('falls back to the date pattern for an unknown type', () => {
        const en = new Locale({ code: 'en' });
        assert.equal(en.getFormattedDate(date, 'nope'), '05/03/2026');
    });

    test('formats time on the 12 or 24 hour clock as the locale prefers', () => {
        assert.equal(
            new Locale({ code: 'en' }).getFormattedDate(date, 'time'),
            '14:07',
        );
        assert.equal(
            new Locale({ code: 'en', use24hClock: false }).getFormattedDate(
                date,
                'time',
            ),
            '2:07 PM',
        );
    });

    test('calls a format function with the date, locale and utc flag', () => {
        const locale = new Locale({
            code: 'en',
            dateFormats: {
                custom: (d, l, utc) => `${d.getUTCDate()} ${l.code} ${utc}`,
            },
        });
        assert.equal(
            locale.getFormattedDate(date, 'custom', true),
            '5 en true',
        );
    });

    test(
        'uses its own day and month names when not the active locale',
        { todo: 'Date#format always reads names from the active locale' },
        () => {
            const de = new Locale({
                code: 'de',
                dayNames: ['So', 'Mo', 'Di', 'Mi', 'Donnerstag', 'Fr', 'Sa'],
                monthNames: ['Jan', 'Feb', 'März'],
                dateFormats: { fullDate: '%A, %-d. %B %Y' },
            });
            assert.equal(
                de.getFormattedDate(date, 'fullDate'),
                'Donnerstag, 5. März 2026',
            );
        },
    );

    test(
        'falls back to a date format function for an unknown type',
        { todo: 'calls dateFormats[type], which is undefined, not format' },
        () => {
            const locale = new Locale({
                code: 'en',
                dateFormats: { date: (d) => `day ${d.getUTCDate()}` },
            });
            assert.equal(locale.getFormattedDate(date, 'nope'), 'day 5');
        },
    );
});

describe('Locale#getRegionName', () => {
    test('names the region in the locale language', () => {
        assert.equal(new Locale({ code: 'en' }).getRegionName('DE'), 'Germany');
        assert.equal(
            new Locale({ code: 'de' }).getRegionName('DE'),
            'Deutschland',
        );
    });

    test('returns the empty string for no or an unknown code', () => {
        const en = new Locale({ code: 'en' });
        assert.equal(en.getRegionName(''), '');
        assert.equal(en.getRegionName(undefined), '');
        assert.equal(en.getRegionName('XX'), '');
    });

    test('uses the built-in English names without Intl.DisplayNames', () => {
        const DisplayNames = Intl.DisplayNames;
        Intl.DisplayNames = undefined;
        try {
            const de = new Locale({ code: 'de' });
            assert.equal(de.getRegionName('DE'), 'Germany');
            assert.equal(de.getRegionName('GB'), regionNames.GB);
            assert.equal(de.getRegionName('XX'), '');
            assert.equal(de.getRegionName(''), '');
        } finally {
            Intl.DisplayNames = DisplayNames;
        }
    });
});

describe('Locale#_lr', () => {
    const locale = new Locale({ code: 'en' });

    test('joins string and number parts', () => {
        assert.equal(
            locale._lr(['You have ', 3, ' messages']),
            'You have 3 messages',
        );
    });

    test('keeps the parts as an array if any is an object', () => {
        const element = { nodeType: 1 };
        assert.deepEqual(locale._lr(['Click ', element]), ['Click ', element]);
    });
});

describe('regionNames', () => {
    test('maps upper-case ISO 3166 codes to English names', () => {
        assert.equal(regionNames.US, 'United States');
        assert.equal(regionNames.NZ, 'New Zealand');
        for (const code of Object.keys(regionNames)) {
            assert.match(code, /^[A-Z]{2}$/);
            assert.ok(regionNames[code], `${code} has a name`);
        }
    });
});
