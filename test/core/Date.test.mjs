import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import '../../source/core/Date.js';

import {
    addLocale,
    date as localiseDate,
    setLocale,
} from '../../source/localisation/i18n.js';
import { Locale } from '../../source/localisation/Locale.js';

// Node re-reads TZ whenever it is assigned, so tests can pin the local zone.
process.env.TZ = 'UTC';
addLocale(new Locale({ code: 'en-test' }));
setLocale('en-test');

const inTimeZone = (tz) => {
    before(() => {
        process.env.TZ = tz;
    });
    after(() => {
        process.env.TZ = 'UTC';
    });
};

const utc = (...args) => new Date(Date.UTC(...args));

// Reference ISO 8601 week number, computed by moving to the Thursday of the
// date's week (which is always in the week-numbering year).
const referenceISOWeek = (date) => {
    const thursday = new Date(date);
    thursday.setUTCHours(0, 0, 0, 0);
    thursday.setUTCDate(
        thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7),
    );
    const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
    return Math.ceil(((thursday - yearStart) / 86400000 + 1) / 7);
};

describe('Date.fromJSON', () => {
    test('parses a full UTC timestamp', () => {
        assert.equal(
            +Date.fromJSON('2024-03-05T14:07:09.123Z'),
            Date.UTC(2024, 2, 5, 14, 7, 9, 123),
        );
    });

    test('treats a timestamp without a zone as UTC', () => {
        assert.equal(
            +Date.fromJSON('2024-03-05T14:07:09'),
            Date.UTC(2024, 2, 5, 14, 7, 9),
        );
        assert.equal(
            +Date.fromJSON('2024-03-05T14:07'),
            Date.UTC(2024, 2, 5, 14, 7),
        );
    });

    test('fills missing date parts with the start of the period', () => {
        assert.equal(+Date.fromJSON('2024-03-05'), Date.UTC(2024, 2, 5));
        assert.equal(+Date.fromJSON('2024-03'), Date.UTC(2024, 2, 1));
        assert.equal(+Date.fromJSON('2024'), Date.UTC(2024, 0, 1));
    });

    test('applies a numeric offset to get the UTC instant', () => {
        assert.equal(
            +Date.fromJSON('2024-03-05T14:00:00+05:30'),
            Date.UTC(2024, 2, 5, 8, 30),
        );
        assert.equal(
            +Date.fromJSON('2024-03-05T14:00:00-08'),
            Date.UTC(2024, 2, 5, 22),
        );
    });

    test('accepts extended six-digit years', () => {
        assert.equal(
            Date.fromJSON('+012024-01-01T00:00:00Z').getUTCFullYear(),
            12024,
        );
    });

    test('returns null for missing or malformed input', () => {
        assert.equal(Date.fromJSON(''), null);
        assert.equal(Date.fromJSON(null), null);
        assert.equal(Date.fromJSON('05/03/2024'), null);
        assert.equal(Date.fromJSON('2024-3-5'), null);
        assert.equal(Date.fromJSON('2024-03-05T14:07:09Zjunk'), null);
    });

    test(
        'keeps years below 100 as they are',
        { todo: 'Date.UTC maps years 0–99 to 1900–1999' },
        () => {
            assert.equal(
                Date.fromJSON('0050-06-01T00:00:00Z').getUTCFullYear(),
                50,
            );
        },
    );
});

describe('Date static helpers', () => {
    test('isLeapYear follows the Gregorian rules', () => {
        assert.ok(Date.isLeapYear(2024));
        assert.ok(Date.isLeapYear(2000));
        assert.ok(!Date.isLeapYear(1900));
        assert.ok(!Date.isLeapYear(2023));
    });

    test('getDaysInMonth accounts for leap years in February only', () => {
        assert.equal(Date.getDaysInMonth(0, 2023), 31);
        assert.equal(Date.getDaysInMonth(1, 2023), 28);
        assert.equal(Date.getDaysInMonth(1, 2024), 29);
        assert.equal(Date.getDaysInMonth(1, 1900), 28);
        assert.equal(Date.getDaysInMonth(3, 2024), 30);
        assert.equal(Date.getDaysInMonth(11, 2024), 31);
    });

    test('getDaysInYear', () => {
        assert.equal(Date.getDaysInYear(2024), 366);
        assert.equal(Date.getDaysInYear(2023), 365);
    });
});

describe('Date#isToday and Date#isOnSameDayAs', () => {
    test('isToday is true for now and false for yesterday', () => {
        assert.ok(new Date().isToday());
        assert.ok(!new Date().subtract(1).isToday());
        assert.ok(!new Date().add(1, 'year').isToday());
    });

    test('isOnSameDayAs compares calendar days, ignoring time', () => {
        const morning = utc(2024, 2, 5, 0, 1);
        const night = utc(2024, 2, 5, 23, 59);
        assert.ok(morning.isOnSameDayAs(night));
        assert.ok(!morning.isOnSameDayAs(utc(2024, 2, 4, 23, 59)));
        assert.ok(!morning.isOnSameDayAs(utc(2023, 2, 5)));
        assert.ok(!morning.isOnSameDayAs(utc(2024, 3, 5)));
    });

    describe('in a non-UTC time zone', () => {
        inTimeZone('America/New_York');

        test('the utc flag compares UTC days rather than local days', () => {
            // Local (New York) days: a and c on 4 March, b on 5 March.
            // UTC days: a and b on 5 March, c on 4 March.
            const a = utc(2024, 2, 5, 3);
            const b = utc(2024, 2, 5, 6);
            const c = utc(2024, 2, 4, 23);
            assert.ok(a.isOnSameDayAs(c));
            assert.ok(!a.isOnSameDayAs(c, true));
            assert.ok(!a.isOnSameDayAs(b));
            assert.ok(a.isOnSameDayAs(b, true));
        });
    });
});

describe('Date#getDayName and Date#getMonthName', () => {
    test('return localised full or abbreviated names', () => {
        const date = utc(2024, 2, 5); // Tuesday
        assert.equal(date.getDayName(), 'Tuesday');
        assert.equal(date.getDayName(true), 'Tue');
        assert.equal(date.getMonthName(), 'March');
        assert.equal(date.getMonthName(true), 'Mar');
    });

    describe('in a non-UTC time zone', () => {
        inTimeZone('Pacific/Auckland');

        test('the utc flag uses the UTC day/month', () => {
            // 1 March 00:30 in Auckland is still 29 February in UTC.
            const date = utc(2024, 1, 29, 11, 30);
            assert.equal(date.getDayName(), 'Friday');
            assert.equal(date.getDayName(false, true), 'Thursday');
            assert.equal(date.getMonthName(), 'March');
            assert.equal(date.getMonthName(false, true), 'February');
        });
    });
});

describe('Date#getDayOfYear', () => {
    test('counts from 1 on 1 January', () => {
        assert.equal(utc(2024, 0, 1).getDayOfYear(), 1);
        assert.equal(utc(2024, 0, 1, 23, 59).getDayOfYear(), 1);
        assert.equal(utc(2024, 1, 29).getDayOfYear(), 60);
        assert.equal(utc(2023, 2, 1).getDayOfYear(), 60);
        assert.equal(utc(2024, 11, 31).getDayOfYear(), 366);
        assert.equal(utc(2023, 11, 31, 12).getDayOfYear(true), 365);
    });

    describe('across a DST change', () => {
        inTimeZone('America/New_York');

        test(
            'is correct shortly after local midnight in summer time',
            {
                todo: 'divides elapsed ms by 24h, so loses a day after the spring-forward hour is skipped',
            },
            () => {
                assert.equal(new Date(2023, 2, 31, 0, 30).getDayOfYear(), 90);
            },
        );

        test('is correct later in the day in summer time', () => {
            assert.equal(new Date(2023, 2, 31, 12).getDayOfYear(), 90);
        });
    });
});

describe('Date#getWeekNumber', () => {
    test('1 January is always in week 1', () => {
        for (let year = 2020; year < 2030; year += 1) {
            for (let firstDay = 0; firstDay < 7; firstDay += 1) {
                assert.equal(utc(year, 0, 1).getWeekNumber(firstDay, true), 1);
            }
        }
    });

    test('a new week starts on the given first day of the week', () => {
        // 1 January 2024 was a Monday.
        assert.equal(utc(2024, 0, 6).getWeekNumber(0, true), 1); // Sat
        assert.equal(utc(2024, 0, 7).getWeekNumber(0, true), 2); // Sun
        assert.equal(utc(2024, 0, 7).getWeekNumber(1, true), 1); // Sun
        assert.equal(utc(2024, 0, 8).getWeekNumber(1, true), 2); // Mon
        assert.equal(utc(2024, 11, 31).getWeekNumber(1, true), 53);
    });
});

describe('Date#getISOWeekNumber', () => {
    test('matches ISO 8601 for every day over several years', () => {
        const date = utc(2019, 11, 1, 12);
        const end = utc(2028, 1, 1);
        while (date < end) {
            assert.equal(
                date.getISOWeekNumber(undefined, true),
                referenceISOWeek(date),
                date.toISOString(),
            );
            date.add(1, 'day', true);
        }
    });

    test('handles the known year-boundary cases', () => {
        assert.equal(utc(2021, 0, 1).getISOWeekNumber(), 53);
        assert.equal(utc(2020, 11, 31).getISOWeekNumber(), 53);
        assert.equal(utc(2024, 11, 30).getISOWeekNumber(), 1);
        assert.equal(utc(2023, 0, 1).getISOWeekNumber(), 52);
        assert.equal(utc(2026, 0, 1).getISOWeekNumber(), 1);
    });

    test('supports a different first day of the week', () => {
        // With Sunday-start weeks, Sunday 7 Jan 2024 begins week 2.
        assert.equal(utc(2024, 0, 6).getISOWeekNumber(0, true), 1);
        assert.equal(utc(2024, 0, 7).getISOWeekNumber(0, true), 2);
        assert.equal(utc(2024, 0, 7).getISOWeekNumber(1, true), 1);
    });

    describe('across a DST change', () => {
        inTimeZone('America/New_York');

        test(
            'counts a Monday just after midnight in the new week',
            {
                todo: 'divides elapsed ms by 7×24h, so an hour lost to DST pushes Monday 00:30 back a week',
            },
            () => {
                assert.equal(
                    new Date(2023, 2, 13, 0, 30).getISOWeekNumber(),
                    11,
                );
            },
        );

        test('is correct later on the same Monday', () => {
            assert.equal(new Date(2023, 2, 13, 12).getISOWeekNumber(), 11);
        });
    });
});

describe('Date#add and Date#subtract', () => {
    test('default to days and return the same date object', () => {
        const date = utc(2024, 0, 31);
        assert.equal(date.add(1), date);
        assert.equal(+date, Date.UTC(2024, 1, 1));
        assert.equal(date.subtract(2), date);
        assert.equal(+date, Date.UTC(2024, 0, 30));
    });

    test('support every documented unit', () => {
        const base = Date.UTC(2024, 0, 15, 12, 0, 0);
        const cases = [
            ['second', Date.UTC(2024, 0, 15, 12, 0, 3)],
            ['minute', Date.UTC(2024, 0, 15, 12, 3, 0)],
            ['hour', Date.UTC(2024, 0, 15, 15, 0, 0)],
            ['day', Date.UTC(2024, 0, 18, 12, 0, 0)],
            ['week', Date.UTC(2024, 1, 5, 12, 0, 0)],
            ['month', Date.UTC(2024, 3, 15, 12, 0, 0)],
            ['year', Date.UTC(2027, 0, 15, 12, 0, 0)],
        ];
        for (const [unit, expected] of cases) {
            assert.equal(+new Date(base).add(3, unit), expected, unit);
            assert.equal(+new Date(base).add(3, unit, true), expected, unit);
            assert.equal(+new Date(expected).subtract(3, unit), base, unit);
        }
    });

    test('ignores an unknown unit', () => {
        assert.equal(
            +utc(2024, 0, 1).add(5, 'fortnight'),
            Date.UTC(2024, 0, 1),
        );
    });

    describe('across a DST change', () => {
        inTimeZone('America/New_York');

        test('a local day keeps the wall-clock time; a UTC day is 24h', () => {
            const local = new Date(2024, 2, 9, 12).add(1, 'day');
            assert.equal(local.getHours(), 12);
            assert.equal(local.getDate(), 10);

            const exact = new Date(2024, 2, 9, 12).add(1, 'day', true);
            assert.equal(exact.getHours(), 13);
        });
    });
});

describe('Date#format', () => {
    // Tuesday 5 March 2024, 14:07:09 UTC.
    const date = utc(2024, 2, 5, 14, 7, 9);

    test('names and textual parts', () => {
        assert.equal(
            date.format('%a %A %b %B %h'),
            'Tue Tuesday Mar March Mar',
        );
    });

    test('zero-padded numeric parts, with - to disable padding', () => {
        assert.equal(date.format('%d %m %H %M %S %C'), '05 03 14 07 09 20');
        assert.equal(date.format('%-d %-m %-H %-M %-S'), '5 3 14 7 9');
        assert.equal(date.format('%e|%-e'), ' 5|5');
    });

    test('day of year is padded to three digits', () => {
        assert.equal(utc(2024, 0, 5).format('%j'), '005');
        assert.equal(utc(2024, 1, 14).format('%j'), '045');
        assert.equal(utc(2024, 4, 2).format('%j'), '123');
        assert.equal(utc(2024, 0, 5).format('%-j'), '5');
    });

    test('12 and 24 hour clocks', () => {
        const at = (hour) => utc(2024, 0, 1, hour);
        assert.equal(at(0).format('%I %l %p %H %k'), '12 12 AM 00  0');
        assert.equal(at(9).format('%I %l %p'), '09  9 AM');
        assert.equal(at(12).format('%I %l %p'), '12 12 PM');
        assert.equal(at(13).format('%I %-l %p %k'), '01 1 PM 13');
        assert.equal(at(23).format('%I'), '11');
    });

    test('weekdays', () => {
        const sunday = utc(2024, 2, 3);
        assert.equal(sunday.format('%u %w'), '7 0');
        assert.equal(date.format('%u %w'), '2 2');
    });

    test('years', () => {
        assert.equal(date.format('%Y %y'), '2024 24');
        assert.equal(utc(2005, 0, 1).format('%y'), '05');
    });

    test('composite formats', () => {
        assert.equal(date.format('%D'), '03/05/24');
        assert.equal(date.format('%T'), '14:07:09');
        assert.equal(date.format('%R'), '14:07');
        assert.equal(date.format('%r'), '02:07:09 PM');
    });

    test('literal characters and unknown specifiers', () => {
        assert.equal(date.format('100%% %n%t'), '100% \n\t');
        assert.equal(date.format('%q %E'), '%q %E');
        assert.equal(date.format('plain'), 'plain');
    });

    test('locale representations use the active locale’s formats', () => {
        assert.equal(date.format('%x'), localiseDate(date, 'date'));
        assert.equal(date.format('%X'), localiseDate(date, 'time'));
        assert.equal(date.format('%c'), localiseDate(date, 'fullDateAndTime'));
        assert.equal(date.format('%x'), '05/03/2024');
    });

    test('with no format, returns toString()', () => {
        assert.equal(date.format(), date.toString());
        assert.equal(date.format(''), date.toString());
    });

    test('%z gives the UTC offset', () => {
        assert.equal(date.format('%z'), '+00:00');
    });

    test(
        'week numbers',
        {
            todo: '%U/%V/%W call this.getWeekNumber inside a non-arrow callback, where this is undefined, so they throw',
        },
        () => {
            assert.equal(date.format('%V'), '10');
            assert.equal(
                date.format('%W'),
                String(date.getWeekNumber(1)).padStart(2, '0'),
            );
            assert.equal(
                date.format('%U'),
                String(date.getWeekNumber(0)).padStart(2, '0'),
            );
        },
    );

    describe('in a non-UTC time zone', () => {
        inTimeZone('Asia/Kolkata');

        test('uses local time by default and UTC when asked', () => {
            // 19:37 in India (UTC+5:30).
            assert.equal(date.format('%H:%M'), '19:37');
            assert.equal(date.format('%H:%M', true), '14:07');
            const lateUTC = utc(2024, 2, 5, 20);
            assert.equal(lateUTC.format('%d %a'), '06 Wed');
            assert.equal(lateUTC.format('%d %a', true), '05 Tue');
        });

        test('%z gives a signed hours:minutes offset', () => {
            assert.equal(date.format('%z'), '+05:30');
        });

        test(
            '%z gives +00:00 when formatting in UTC',
            { todo: '%z always uses the local getTimezoneOffset()' },
            () => {
                assert.equal(date.format('%H:%M %z', true), '14:07 +00:00');
            },
        );

        test(
            'locale representations honour the utc flag',
            { todo: '%c/%x/%X do not pass utc through to i18n.date' },
            () => {
                assert.equal(
                    utc(2024, 2, 5, 20).format('%x', true),
                    '05/03/2024',
                );
            },
        );
    });

    describe('in a zone west of UTC', () => {
        inTimeZone('America/New_York');

        test('%z is negative and tracks DST', () => {
            assert.equal(utc(2024, 0, 15).format('%z'), '-05:00');
            assert.equal(utc(2024, 6, 15).format('%z'), '-04:00');
        });

        test('%Z gives the zone name', () => {
            assert.match(utc(2024, 0, 15).format('%Z'), /Eastern/);
        });
    });
});
