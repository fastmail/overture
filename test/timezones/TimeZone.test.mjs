import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { getTimeZoneById, TimeZone } from '../../source/timezones/TimeZone.js';
import tzdata from './tzdata.fixture.mjs';

TimeZone.load(tzdata);

// TimeZone represents a wall-clock time as a Date whose UTC fields hold that
// wall-clock time, so `utc(...)` builds both instants and wall times.
const utc = (...args) => new Date(Date.UTC(...args));
const iso = (date) => date.toISOString().slice(0, 16);
const zone = (id) => getTimeZoneById(id);

// [UTC instant, expected wall time] pairs either side of each transition.
const toWallCases = {
    'Europe/London': [
        [utc(2024, 0, 15, 12), '2024-01-15T12:00'],
        [utc(2024, 6, 15, 12), '2024-07-15T13:00'],
        // Spring forward at 01:00 UTC on the last Sunday in March.
        [utc(2024, 2, 31, 0, 59), '2024-03-31T00:59'],
        [utc(2024, 2, 31, 1, 0), '2024-03-31T02:00'],
        // Fall back at 01:00 UTC on the last Sunday in October.
        [utc(2024, 9, 27, 0, 59), '2024-10-27T01:59'],
        [utc(2024, 9, 27, 1, 0), '2024-10-27T01:00'],
    ],
    'America/New_York': [
        [utc(2024, 0, 15, 12), '2024-01-15T07:00'],
        [utc(2024, 6, 15, 12), '2024-07-15T08:00'],
        // 02:00 local wall time on the second Sunday in March.
        [utc(2024, 2, 10, 6, 59), '2024-03-10T01:59'],
        [utc(2024, 2, 10, 7, 0), '2024-03-10T03:00'],
        // 02:00 local wall time on the first Sunday in November.
        [utc(2024, 10, 3, 5, 59), '2024-11-03T01:59'],
        [utc(2024, 10, 3, 6, 0), '2024-11-03T01:00'],
    ],
    'Australia/Adelaide': [
        // Southern hemisphere: summer time in January, +10:30 / +9:30.
        [utc(2024, 0, 15), '2024-01-15T10:30'],
        [utc(2024, 6, 15), '2024-07-15T09:30'],
        // 02:00 standard time on the first Sunday in April / October.
        [utc(2024, 3, 6, 16, 29), '2024-04-07T02:59'],
        [utc(2024, 3, 6, 16, 30), '2024-04-07T02:00'],
        [utc(2024, 9, 5, 16, 29), '2024-10-06T01:59'],
        [utc(2024, 9, 5, 16, 30), '2024-10-06T03:00'],
    ],
    'America/Phoenix': [
        [utc(2024, 0, 15, 12), '2024-01-15T05:00'],
        [utc(2024, 6, 15, 12), '2024-07-15T05:00'],
    ],
    'Australia/Perth': [
        [utc(2024, 0, 15), '2024-01-15T08:00'],
        // Perth briefly observed DST until March 2009.
        [utc(2009, 0, 15), '2009-01-15T09:00'],
    ],
    'Asia/Kathmandu': [
        [utc(2024, 0, 15), '2024-01-15T05:45'],
        // +05:30 until 1986.
        [utc(1980, 0, 15), '1980-01-15T05:30'],
    ],
    'Europe/London (historic)': [
        // British Standard Time: +1 all year until late 1971.
        [utc(1970, 0, 1), '1970-01-01T01:00'],
        // 1981–1995 rules (GB-Eire).
        [utc(1990, 0, 1), '1990-01-01T00:00'],
        [utc(1990, 6, 1), '1990-07-01T01:00'],
    ],
};

describe('TimeZone#convertDateToTimeZone', () => {
    for (const [name, cases] of Object.entries(toWallCases)) {
        test(name, () => {
            const timeZone = zone(name.split(' ')[0]);
            for (const [instant, wall] of cases) {
                assert.equal(
                    iso(timeZone.convertDateToTimeZone(instant)),
                    wall,
                    instant.toISOString(),
                );
            }
        });
    }
});

describe('TimeZone#convertDateToUTC', () => {
    test('is the inverse of convertDateToTimeZone away from transitions', () => {
        const instants = [utc(2024, 0, 15, 12), utc(2024, 6, 15, 12)];
        for (const id of Object.keys(tzdata.zones)) {
            const timeZone = zone(id);
            for (const instant of instants) {
                const wall = timeZone.convertDateToTimeZone(instant);
                assert.equal(
                    +timeZone.convertDateToUTC(wall),
                    +instant,
                    `${id} ${instant.toISOString()}`,
                );
            }
        }
    });

    test('a non-existent wall time uses the offset from before the gap', () => {
        // RFC 5545: 02:30 does not exist on these days, so read it in
        // standard time.
        assert.equal(
            iso(
                zone('Europe/London').convertDateToUTC(utc(2024, 2, 31, 1, 30)),
            ),
            '2024-03-31T01:30',
        );
        assert.equal(
            iso(
                zone('America/New_York').convertDateToUTC(
                    utc(2024, 2, 10, 2, 30),
                ),
            ),
            '2024-03-10T07:30',
        );
        assert.equal(
            iso(
                zone('Australia/Adelaide').convertDateToUTC(
                    utc(2024, 9, 6, 2, 30),
                ),
            ),
            '2024-10-05T17:00',
        );
    });

    test('an ambiguous wall time resolves to the first occurrence', () => {
        assert.equal(
            iso(
                zone('Europe/London').convertDateToUTC(utc(2024, 9, 27, 1, 30)),
            ),
            '2024-10-27T00:30',
        );
        assert.equal(
            iso(
                zone('America/New_York').convertDateToUTC(
                    utc(2024, 10, 3, 1, 30),
                ),
            ),
            '2024-11-03T05:30',
        );
        assert.equal(
            iso(
                zone('Australia/Adelaide').convertDateToUTC(
                    utc(2024, 3, 7, 2, 30),
                ),
            ),
            '2024-04-06T16:00',
        );
    });

    test('wall times just after a fall-back are in standard time', () => {
        assert.equal(
            iso(zone('Europe/London').convertDateToUTC(utc(2024, 9, 27, 2))),
            '2024-10-27T02:00',
        );
        assert.equal(
            iso(
                zone('Australia/Adelaide').convertDateToUTC(utc(2024, 3, 7, 3)),
            ),
            '2024-04-06T17:30',
        );
        assert.equal(
            iso(zone('America/New_York').convertDateToUTC(utc(2024, 10, 3, 3))),
            '2024-11-03T08:00',
        );
    });

    test(
        'wall times in the hour after a wall-clock-rule fall-back are in standard time',
        {
            todo: 'getRule treats 02:00–02:59 local on the US fall-back day as still EDT, an hour early',
        },
        () => {
            assert.equal(
                iso(
                    zone('America/New_York').convertDateToUTC(
                        utc(2024, 10, 3, 2, 30),
                    ),
                ),
                '2024-11-03T07:30',
            );
        },
    );
});

describe('TimeZone#getTZAbbr', () => {
    // getTZAbbr and getSuffix take a wall-clock time in the zone.
    test('picks the half of a "STD/DST" suffix by whether DST applies', () => {
        const london = zone('Europe/London');
        assert.equal(london.getTZAbbr(utc(2024, 0, 15)), 'GMT');
        assert.equal(london.getTZAbbr(utc(2024, 6, 15)), 'BST');
    });

    test('substitutes the rule letter into a %s suffix', () => {
        const newYork = zone('America/New_York');
        assert.equal(newYork.getTZAbbr(utc(2024, 0, 15)), 'EST');
        assert.equal(newYork.getTZAbbr(utc(2024, 6, 15)), 'EDT');
        assert.equal(zone('Europe/London').getTZAbbr(utc(1990, 6, 1)), 'BST');
        assert.equal(zone('Europe/London').getTZAbbr(utc(1990, 0, 1)), 'GMT');
    });

    test('uses S for %s when no rule is in effect', () => {
        assert.equal(
            zone('Australia/Perth').getTZAbbr(utc(2024, 0, 15)),
            'AWST',
        );
        assert.equal(
            zone('Australia/Perth').getTZAbbr(utc(2009, 0, 15)),
            'AWDT',
        );
    });

    test('uses a fixed suffix as-is', () => {
        assert.equal(zone('America/Phoenix').getTZAbbr(utc(2024, 6, 1)), 'MST');
    });

    test('is empty for zones with no abbreviation', () => {
        assert.equal(zone('Etc/GMT+5').getTZAbbr(utc(2024, 0, 15)), '');
        assert.equal(zone('Asia/Kathmandu').getTZAbbr(utc(2024, 0, 15)), '');
    });
});

describe('TimeZone#getGMTAbbr and getSuffix', () => {
    test('formats whole-hour offsets either side of GMT', () => {
        assert.equal(zone('Europe/London').getGMTAbbr(utc(2024, 0, 15)), 'GMT');
        assert.equal(
            zone('Europe/London').getGMTAbbr(utc(2024, 6, 15)),
            'GMT+1',
        );
        assert.equal(zone('Etc/GMT+5').getGMTAbbr(utc(2024, 0, 15)), 'GMT−5');
    });

    test('formats fractional positive offsets as hours:minutes', () => {
        assert.equal(
            zone('Asia/Kathmandu').getGMTAbbr(utc(2024, 0, 15)),
            'GMT+5:45',
        );
        assert.equal(
            zone('Australia/Adelaide').getGMTAbbr(utc(2024, 0, 15)),
            'GMT+10:30',
        );
    });

    test(
        'formats fractional negative offsets as hours:minutes',
        {
            todo: 'Math.floor rounds −9.5h down to −10, giving "GMT−10:30" for a −09:30 zone',
        },
        () => {
            assert.equal(
                zone('Pacific/Marquesas').getGMTAbbr(utc(2024, 0, 15)),
                'GMT−9:30',
            );
        },
    );

    test('getSuffix prefers the abbreviation, else the GMT offset', () => {
        assert.equal(
            zone('America/New_York').getSuffix(utc(2024, 6, 15)),
            'EDT',
        );
        assert.equal(zone('Etc/GMT+5').getSuffix(utc(2024, 0, 15)), 'GMT−5');
        assert.equal(
            zone('Asia/Kathmandu').getSuffix(utc(2024, 0, 15)),
            'GMT+5:45',
        );
    });
});

describe('TimeZone registry', () => {
    test('getTimeZoneById returns loaded zones and null otherwise', () => {
        const london = getTimeZoneById('Europe/London');
        assert.ok(london instanceof TimeZone);
        assert.equal(london.id, 'Europe/London');
        assert.equal(getTimeZoneById('Mars/Olympus_Mons'), null);
    });

    test('a link is a separate zone with the same periods', () => {
        const belfast = zone('Europe/Belfast');
        assert.equal(belfast.id, 'Europe/Belfast');
        assert.notEqual(belfast, zone('Europe/London'));
        assert.equal(
            iso(belfast.convertDateToTimeZone(utc(2024, 6, 1))),
            '2024-07-01T01:00',
        );
    });

    test('an alias resolves to the very same zone object', () => {
        assert.equal(zone('US/Eastern'), zone('America/New_York'));
    });

    test('a link may point at a zone loaded by an earlier call', () => {
        TimeZone.load({
            zones: {},
            link: { 'America/Fake_Link': 'America/Phoenix' },
            rules: {},
        });
        assert.equal(
            iso(
                zone('America/Fake_Link').convertDateToTimeZone(
                    utc(2024, 0, 1, 12),
                ),
            ),
            '2024-01-01T05:00',
        );
    });

    test('serialises to its id and back', () => {
        const newYork = zone('America/New_York');
        assert.equal(
            JSON.stringify({ tz: newYork }),
            '{"tz":"America/New_York"}',
        );
        assert.equal(TimeZone.fromJSON('America/New_York'), newYork);
        assert.equal(TimeZone.fromJSON('Nowhere'), null);
    });

    test('isEqual compares ids', () => {
        assert.ok(
            TimeZone.isEqual(zone('America/New_York'), zone('US/Eastern')),
        );
        assert.ok(
            !TimeZone.isEqual(zone('Europe/London'), zone('Europe/Belfast')),
        );
        assert.ok(
            TimeZone.isEqual(
                zone('Europe/London'),
                new TimeZone('Europe/London', []),
            ),
        );
    });
});
