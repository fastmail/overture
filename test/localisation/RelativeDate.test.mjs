import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { i18n, makeEnglishLocale } from './helpers.mjs';

await import('../../source/localisation/RelativeDate.js');

i18n.addLocale(makeEnglishLocale());
i18n.setLocale('en');

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

describe('Date.formatDuration', () => {
    const format = (ms) => Date.formatDuration(ms);
    const approx = (ms) => Date.formatDuration(ms, true);

    test('gives seconds under a minute', () => {
        assert.equal(format(1 * SECOND), '1 second');
        assert.equal(format(59 * SECOND + 999), '59 seconds');
    });

    test('gives minutes under an hour', () => {
        assert.equal(format(MINUTE), '1 minute');
        assert.equal(format(59 * MINUTE + 59 * SECOND), '59 minutes');
    });

    test('gives hours and minutes under a day, omitting zero parts', () => {
        assert.equal(format(HOUR), '1 hour');
        assert.equal(format(HOUR + MINUTE), '1 hour 1 minute');
        assert.equal(format(23 * HOUR + 59 * MINUTE), '23 hours 59 minutes');
    });

    test('gives days and hours under a week', () => {
        assert.equal(format(DAY), '1 day');
        assert.equal(format(6 * DAY + 23 * HOUR), '6 days 23 hours');
    });

    test('gives weeks and days beyond that', () => {
        assert.equal(format(WEEK), '1 week');
        assert.equal(format(WEEK + DAY), '1 week 1 day');
        assert.equal(format(14 * WEEK + 2 * DAY + 5 * HOUR), '14 weeks 2 days');
    });

    test('ignores the sign', () => {
        assert.equal(format(-(HOUR + 30 * MINUTE)), '1 hour 30 minutes');
    });

    test('approx gives only the most significant unit, rounded', () => {
        assert.equal(approx(30 * SECOND), 'less than a minute');
        assert.equal(approx(HOUR + 29 * MINUTE), '1 hour');
        assert.equal(approx(2 * HOUR + 30 * MINUTE), '3 hours');
        assert.equal(approx(DAY + 11 * HOUR), '1 day');
    });

    test('approx keeps counting days until 3 weeks', () => {
        assert.equal(approx(WEEK + DAY), '8 days');
        assert.equal(approx(20 * DAY), '20 days');
        assert.equal(approx(21 * DAY), '3 weeks');
        assert.equal(approx(14 * WEEK + 3 * DAY), '14 weeks');
    });
});

describe('Date#relativeTo', () => {
    const now = new Date(Date.UTC(2026, 2, 15, 12, 0));
    const ago = (ms, ...args) => new Date(+now - ms).relativeTo(now, ...args);

    test('is "just now" for the same instant', () => {
        assert.equal(ago(0), 'just now');
    });

    test('describes the past and future', () => {
        assert.equal(ago(5 * MINUTE), '5 minutes ago');
        assert.equal(ago(3 * HOUR + 20 * MINUTE), '3 hours 20 minutes ago');
        assert.equal(ago(-3 * HOUR), 'in 3 hours');
        assert.equal(ago(10 * DAY), '1 week 3 days ago');
    });

    test('approx gives just the most significant unit', () => {
        assert.equal(ago(30 * SECOND, true), 'less than a minute ago');
        assert.equal(ago(3 * HOUR + 20 * MINUTE, true), '3 hours ago');
        assert.equal(ago(10 * DAY, true), '10 days ago');
    });

    test('approx counts calendar days once more than a day apart', () => {
        // 26 hours, but across two midnights.
        const date = new Date(Date.UTC(2026, 2, 13, 23, 0));
        const to = new Date(Date.UTC(2026, 2, 15, 1, 0));
        assert.equal(date.relativeTo(to, true), '2 days ago');
        assert.equal(date.relativeTo(to), '1 day 2 hours ago');
    });

    test('gives years and months beyond 6 weeks, by calendar month', () => {
        assert.equal(ago(50 * DAY), '2 months ago');
        assert.equal(ago(400 * DAY), '1 year 1 month ago');
        assert.equal(ago(-400 * DAY), 'in 1 year 1 month');
        assert.equal(
            new Date(Date.UTC(2025, 1, 20)).relativeTo(
                new Date(Date.UTC(2026, 0, 15)),
            ),
            '11 months ago',
        );
        assert.equal(
            new Date(Date.UTC(2024, 2, 1)).relativeTo(
                new Date(Date.UTC(2026, 2, 31)),
            ),
            '2 years ago',
        );
    });

    test('mustNotBeFuture treats future dates as clock skew', () => {
        assert.equal(ago(-3 * HOUR, false, true), 'just now');
        assert.equal(ago(3 * HOUR, false, true), '3 hours ago');
    });

    test('compares to now by default', () => {
        assert.equal(
            new Date(Date.now() - 5 * MINUTE - SECOND).relativeTo(),
            '5 minutes ago',
        );
    });
});

describe('Date#relativeToByDay', () => {
    const now = new Date(Date.UTC(2026, 2, 15, 12, 0));
    const ago = (ms) => new Date(+now - ms).relativeToByDay(now);

    test('is "today" earlier the same day', () => {
        assert.equal(ago(0), 'today');
        assert.equal(ago(11 * HOUR), 'today');
    });

    test(
        'counts a time on the previous calendar day as a day ago',
        {
            todo:
                'under 24 hours is always "today", so 13:00 yesterday is ' +
                '"today" while 11:00 yesterday is "1 day ago"',
        },
        () => {
            assert.equal(ago(25 * HOUR), '1 day ago');
            assert.equal(ago(23 * HOUR), '1 day ago');
        },
    );

    test('counts approximate days beyond that', () => {
        assert.equal(ago(2 * DAY), '2 days ago');
        assert.equal(ago(3 * WEEK), '3 weeks ago');
    });

    test('treats future dates as today', () => {
        assert.equal(ago(-2 * DAY), 'today');
    });
});
