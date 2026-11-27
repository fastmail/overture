/*
    Shared fixtures for the date parser tests.

    The parser reads the current date to fill in whatever the input leaves
    out, so the zone is pinned to UTC and the clock frozen at
    Wednesday 11 March 2026, 10:30:00.

    Real locale packs come from jmapui's translation compiler; the English
    `datePatterns` here are written to match what it produces from the
    English strings (prefixes of month and day names, and the same am/pm,
    ordinal suffix and time context regexps). Two locales are registered:
    'en' writes dates m/d/y and 'en-gb' d/m/y.
*/
import { mock } from 'node:test';

process.env.TZ = 'UTC';

export const NOW = new Date(2026, 2, 11, 10, 30);
mock.timers.enable({ apis: ['Date'], now: NOW });

await import('../../source/core/Array.js');
await import('../../source/core/Date.js');
const i18n = await import('../../source/localisation/i18n.js');
const { Locale } = await import('../../source/localisation/Locale.js');
const DateParser = await import('../../source/parse/DateParser.js');

export { DateParser };

// Matches any prefix of `word` at least `min` letters long, or an extra
// abbreviation, as a whole word.
const words = (...alternatives) =>
    new RegExp('^(?:' + alternatives.join('|') + ')\\b', 'i');
const prefixes = (word, min = 2) => {
    const output = [];
    for (let i = word.length; i >= min; i -= 1) {
        output.push(word.slice(0, i));
    }
    return output.join('|');
};

const datePatterns = {
    jan: words(prefixes('january')),
    feb: words(prefixes('february')),
    mar: words(prefixes('march')),
    apr: words(prefixes('april')),
    may: words(prefixes('may')),
    jun: words(prefixes('june')),
    jul: words(prefixes('july')),
    aug: words(prefixes('august')),
    sep: words(prefixes('september')),
    oct: words(prefixes('october')),
    nov: words(prefixes('november')),
    dec: words(prefixes('december')),

    sun: words(prefixes('sunday')),
    mon: words(prefixes('monday')),
    tue: words(prefixes('tuesday')),
    wed: words(prefixes('wednesday')),
    thu: words(prefixes('thursday')),
    fri: words(prefixes('friday')),
    sat: words(prefixes('saturday')),

    past: words('last', 'past', 'prev', 'previous'),
    future: words('first', 'future', 'next'),

    yesterday: words('yesterday'),
    today: words('today'),
    tomorrow: words('tomorrow'),
    now: words('now'),

    am: /^(?:a\.?m?\.?)(?=\s|$)/i,
    pm: /^(?:p\.?m?\.?)(?=\s|$)/i,
    ordinalSuffix: /^\s*(?:st|nd|rd|th)\b/i,
    timeContext: /^\s*(?:\:|am|pm)/i,
};

export const en = new Locale({
    code: 'en',
    dateElementOrder: 'mdy',
    dateFormats: { date: '%m/%d/%Y' },
    datePatterns,
});

export const enGB = new Locale({
    code: 'en-gb',
    dateElementOrder: 'dmy',
    dateFormats: { date: '%d/%m/%Y' },
    datePatterns,
});

i18n.addLocale(en);
i18n.addLocale(enGB);
i18n.setLocale('en');

// Local date/time as numbers, for readable assertions.
export const ymd = (date) =>
    date && [date.getFullYear(), date.getMonth() + 1, date.getDate()];
export const hms = (date) =>
    date && [date.getHours(), date.getMinutes(), date.getSeconds()];
