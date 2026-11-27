import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, test } from 'node:test';

import { DateParser, en, enGB, hms, ymd } from './helpers.mjs';

const {
    date,
    dateTime,
    FUTURE,
    interpretDateTime,
    JUST_DATE,
    NOW,
    PAST,
    PREFER_LAST_DAY_OF_MONTH,
    time,
    tokeniseDateTime,
    DATE_AND_TIME,
} = DateParser;

// "Now" is Wednesday 11 March 2026, 10:30 (see helpers.mjs).

describe('time', () => {
    test('parses 24 hour times with optional minutes and seconds', () => {
        assert.deepEqual(hms(time('15:45:30')), [15, 45, 30]);
        assert.deepEqual(hms(time('3:45')), [3, 45, 0]);
        assert.deepEqual(hms(time('9.15')), [9, 15, 0]);
        assert.deepEqual(hms(time('7')), [7, 0, 0]);
    });

    test('parses times written without a delimiter', () => {
        assert.deepEqual(hms(time('930')), [9, 30, 0]);
        assert.deepEqual(hms(time('2359')), [23, 59, 0]);
    });

    test('applies am and pm', () => {
        assert.deepEqual(hms(time('3pm')), [15, 0, 0]);
        assert.deepEqual(hms(time('3 PM')), [15, 0, 0]);
        assert.deepEqual(hms(time('1230pm')), [12, 30, 0]);
        assert.deepEqual(hms(time('12pm')), [12, 0, 0]);
        assert.deepEqual(hms(time('12am')), [0, 0, 0]);
        assert.deepEqual(hms(time('12:30 a.m.')), [0, 30, 0]);
    });

    test('puts the time on today', () => {
        assert.deepEqual(ymd(time('3pm')), [2026, 3, 11]);
    });

    test('returns null when there is no time', () => {
        assert.equal(time(''), null);
        assert.equal(time('garbage'), null);
        assert.equal(time('25:00'), null);
    });
});

describe('date: absolute dates', () => {
    test('reads numeric dates in the locale order', () => {
        assert.deepEqual(ymd(date('3/4/2026')), [2026, 3, 4]);
        assert.deepEqual(ymd(date('3/4/2026', NOW, enGB)), [2026, 4, 3]);
    });

    test('falls back to other orders when the locale order does not fit', () => {
        assert.deepEqual(ymd(date('31/12/2026')), [2026, 12, 31]);
        assert.deepEqual(ymd(date('2026-05-06')), [2026, 5, 6]);
    });

    test('reads month names, abbreviations and ordinals', () => {
        assert.deepEqual(ymd(date('4 March 2026')), [2026, 3, 4]);
        assert.deepEqual(ymd(date('jun 2nd 2026')), [2026, 6, 2]);
        assert.deepEqual(ymd(date('4th of Sept 2026')), [2026, 9, 4]);
    });

    test('expands two digit years to within 30 years from now', () => {
        assert.deepEqual(ymd(date('12/25/26')), [2026, 12, 25]);
        assert.deepEqual(ymd(date('12/25/56')), [2056, 12, 25]);
        assert.deepEqual(ymd(date('12/25/70')), [1970, 12, 25]);
    });

    test('clamps the day to the end of the month', () => {
        assert.deepEqual(ymd(date('2/31/2026')), [2026, 2, 28]);
        assert.deepEqual(ymd(date('2/31/2028')), [2028, 2, 29]);
    });

    test('accepts full-width digits', () => {
        assert.deepEqual(ymd(date('１２/２５/２０２６')), [2026, 12, 25]);
    });

    test('returns the start of the day', () => {
        assert.deepEqual(hms(date('3/4/2026')), [0, 0, 0]);
    });

    test('returns null when nothing is recognised', () => {
        assert.equal(date('garbage'), null);
        assert.equal(date(''), null);
    });
});

describe('date: partial dates', () => {
    test('a month and year is the 1st, or the last day if preferred', () => {
        assert.deepEqual(ymd(date('mar 2027')), [2027, 3, 1]);
        assert.deepEqual(
            ymd(date('feb 2028', PREFER_LAST_DAY_OF_MONTH)),
            [2028, 2, 29],
        );
    });

    test('a year alone is 1 January', () => {
        assert.deepEqual(ymd(date('2027')), [2027, 1, 1]);
    });

    test('a day and month picks the year by tense', () => {
        assert.deepEqual(ymd(date('March 4')), [2026, 3, 4]);
        assert.deepEqual(ymd(date('March 4', FUTURE)), [2027, 3, 4]);
        assert.deepEqual(ymd(date('dec 25', PAST)), [2025, 12, 25]);
        assert.deepEqual(ymd(date('dec 25', FUTURE)), [2026, 12, 25]);
    });

    test('a month alone picks the year by tense', () => {
        assert.deepEqual(ymd(date('june')), [2026, 6, 1]);
        assert.deepEqual(ymd(date('june', PAST)), [2025, 6, 1]);
        assert.deepEqual(ymd(date('march', FUTURE)), [2027, 3, 1]);
        assert.deepEqual(ymd(date('march', PAST)), [2026, 3, 1]);
    });

    test('a day alone picks the month by tense', () => {
        assert.deepEqual(ymd(date('15')), [2026, 3, 15]);
        assert.deepEqual(ymd(date('15', PAST)), [2026, 2, 15]);
        assert.deepEqual(ymd(date('5', FUTURE)), [2026, 4, 5]);
    });

    test('"next" and "last" override the expected tense', () => {
        assert.deepEqual(ymd(date('next dec 25', PAST)), [2026, 12, 25]);
        assert.deepEqual(ymd(date('last dec 25', FUTURE)), [2025, 12, 25]);
        assert.deepEqual(ymd(date('last 15')), [2026, 2, 15]);
    });
});

describe('date: weekdays', () => {
    test('a weekday alone is the next or previous one, never today', () => {
        assert.deepEqual(ymd(date('tuesday')), [2026, 3, 17]);
        assert.deepEqual(ymd(date('tuesday', PAST)), [2026, 3, 10]);
        assert.deepEqual(ymd(date('wed')), [2026, 3, 18]);
        assert.deepEqual(ymd(date('last wed')), [2026, 3, 4]);
    });

    test('a weekday and day finds a month where they coincide', () => {
        assert.deepEqual(ymd(date('friday 13')), [2026, 3, 13]);
        assert.deepEqual(ymd(date('saturday 13')), [2026, 6, 13]);
        assert.deepEqual(ymd(date('last saturday 13')), [2025, 12, 13]);
    });

    test(
        'a weekday and day in the past is not later this month',
        {
            todo:
                'only searches other months if this month does not match, ' +
                'so "last friday 13" on Wed 11 March gives Fri 13 March',
        },
        () => {
            assert.deepEqual(ymd(date('last friday 13')), [2026, 2, 13]);
        },
    );

    test('a weekday, day and month finds a year where they coincide', () => {
        assert.deepEqual(ymd(date('tuesday 4 march')), [2031, 3, 4]);
    });

    test(
        'searches years in the right direction for a weekday, day and month',
        {
            todo:
                'steps the year by searchMethod (PAST = +1, FUTURE = +2), ' +
                'so the past searches forwards and the future skips years',
        },
        () => {
            assert.deepEqual(ymd(date('tuesday 4 march', PAST)), [2025, 3, 4]);
            assert.deepEqual(ymd(date('monday 4 march', FUTURE)), [2030, 3, 4]);
        },
    );

    test('a weekday with a month and year is the first or last in it', () => {
        assert.deepEqual(ymd(date('sat dec 2026')), [2026, 12, 5]);
        assert.deepEqual(ymd(date('last sat dec 2026')), [2026, 12, 26]);
    });

    test('a weekday with a year is the first or last in it', () => {
        assert.deepEqual(ymd(date('sat 2027')), [2027, 1, 2]);
        assert.deepEqual(ymd(date('last sat 2027')), [2027, 12, 25]);
    });
});

describe('date: relative dates', () => {
    test('understands yesterday, today, tomorrow and now', () => {
        assert.deepEqual(ymd(date('yesterday')), [2026, 3, 10]);
        assert.deepEqual(ymd(date('today')), [2026, 3, 11]);
        assert.deepEqual(ymd(date('tomorrow')), [2026, 3, 12]);
        assert.deepEqual(ymd(date('now')), [2026, 3, 11]);
    });

    test('adds a signed offset in days, weeks, months or years', () => {
        assert.deepEqual(ymd(date('+3d')), [2026, 3, 14]);
        assert.deepEqual(ymd(date('-2w')), [2026, 2, 25]);
        assert.deepEqual(ymd(date('+1 week')), [2026, 3, 18]);
        assert.deepEqual(ymd(date('-1m')), [2026, 2, 11]);
    });

    test('an unsigned offset goes in the expected direction', () => {
        assert.deepEqual(ymd(date('2 weeks')), [2026, 2, 25]);
        assert.deepEqual(ymd(date('2 weeks', FUTURE)), [2026, 3, 25]);
        assert.deepEqual(ymd(date('5y', FUTURE)), [2031, 3, 11]);
    });
});

describe('date: 29 February', () => {
    test(
        'without a year resolves to a real 29 February',
        { todo: 'sets 29 Feb in the current year, which rolls to 1 March' },
        () => {
            assert.deepEqual(ymd(date('29 feb', FUTURE)), [2028, 2, 29]);
            assert.deepEqual(ymd(date('29 feb', PAST)), [2024, 2, 29]);
        },
    );

    test(
        'with a weekday finds a leap year where it falls on that day',
        { todo: 'checks the weekday of 1 March after the 29th rolls over' },
        () => {
            // 29 February 2032 is a Sunday.
            assert.deepEqual(ymd(date('feb 29 sun')), [2032, 2, 29]);
        },
    );

    test(
        'with a weekday terminates when looking to the future',
        {
            todo:
                'from an odd year, the leap year search steps by FUTURE (2) ' +
                'and never reaches one, so this loops forever',
        },
        () => {
            // Run in a child process so the infinite loop can be killed.
            const helpers = new URL('./helpers.mjs', import.meta.url).href;
            const child = spawnSync(
                process.execPath,
                [
                    '--input-type=module',
                    '-e',
                    `const { DateParser } = await import(${JSON.stringify(helpers)});
                    const d = DateParser.date('feb 29 sun', DateParser.FUTURE);
                    console.log(d && d.toISOString());`,
                ],
                { timeout: 3000, encoding: 'utf8' },
            );
            assert.equal(child.signal, null, 'did not finish');
            assert.equal(child.stdout.trim(), '2032-02-29T00:00:00.000Z');
        },
    );
});

describe('dateTime', () => {
    test('combines a date and a time', () => {
        const result = dateTime('march 4 2026 15:30');
        assert.deepEqual(ymd(result), [2026, 3, 4]);
        assert.deepEqual(hms(result), [15, 30, 0]);
        const gb = dateTime('25/12/2026 14:00', NOW, enGB);
        assert.deepEqual([...ymd(gb), ...hms(gb)], [2026, 12, 25, 14, 0, 0]);
    });

    test('combines a weekday and a time', () => {
        const result = dateTime('tue 10:00');
        assert.deepEqual(
            [...ymd(result), ...hms(result)],
            [2026, 3, 17, 10, 0, 0],
        );
    });

    test('date ignores the time', () => {
        assert.deepEqual(hms(date('tue 10:00')), [0, 0, 0]);
    });

    test(
        'reads an hour with am/pm as a time, not an offset',
        {
            todo:
                'adjustUnit /^(?:day|...)|[dwmy](?!\\w)/ leaves the letter ' +
                'alternative unanchored, so "3pm" parses as 3 months ago',
        },
        () => {
            const result = dateTime('tomorrow 3pm');
            assert.deepEqual(
                [...ymd(result), ...hms(result)],
                [2026, 3, 12, 15, 0, 0],
            );
        },
    );
});

describe('tokeniseDateTime and interpretDateTime', () => {
    test('tokenises recognised parts, keeping unknown words', () => {
        const tokens = tokeniseDateTime('next fri foo', en, DATE_AND_TIME);
        assert.deepEqual(tokens, [
            ['searchMethod', 'next', 'future'],
            ['whitespace', ' ', null],
            ['weekday', 'fri', 'fri'],
            ['whitespace', ' ', null],
            ['unknown', 'foo', null],
        ]);
    });

    test('defaults to the active locale', () => {
        assert.deepEqual(
            tokeniseDateTime('3/4', undefined, JUST_DATE),
            tokeniseDateTime('3/4', en, JUST_DATE),
        );
    });

    test('interprets tokens with the given tense', () => {
        const tokens = tokeniseDateTime('feb 2026', en, JUST_DATE);
        assert.deepEqual(ymd(interpretDateTime(tokens)), [2026, 2, 1]);
        assert.deepEqual(
            ymd(interpretDateTime(tokens, PREFER_LAST_DAY_OF_MONTH)),
            [2026, 2, 28],
        );
    });

    test('interprets no tokens as no date', () => {
        assert.equal(interpretDateTime([]), null);
    });
});
