import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { dispatched, errors, FakeElement } from './helpers.mjs';

const { threeFingerSwipe } =
    await import('../../source/touch/threeFingerSwipe.js');

const fingers = (dx, dy, ids = [0, 1, 2]) =>
    ids.map((identifier, i) => ({
        identifier,
        screenX: 100 + i * 30 + dx,
        screenY: 200 + i * 10 + dy,
    }));

const target = new FakeElement('div');

// A swipe of all three fingers by (dx, dy), lifted together.
const swipe = (dx, dy) => {
    threeFingerSwipe.start({
        target,
        touches: fingers(0, 0),
        changedTouches: fingers(0, 0),
    });
    threeFingerSwipe.end({
        target,
        touches: [],
        changedTouches: fingers(dx, dy),
    });
};

const swipes = () =>
    dispatched.filter((event) => event.type === 'threeFingerSwipe');

afterEach(() => {
    dispatched.length = 0;
    assert.deepEqual(errors.splice(0), [], 'no handler threw');
});

describe('threeFingerSwipe', () => {
    test('a horizontal swipe gives its direction', () => {
        swipe(50, 0);
        swipe(-50, 5);
        assert.deepEqual(
            swipes().map((event) => [event.direction, event.target]),
            [
                ['right', target],
                ['left', target],
            ],
        );
    });

    test('must be within 15 degrees of horizontal', () => {
        // tan(15deg) is about 0.27
        swipe(100, 25);
        assert.equal(swipes().length, 1);
        swipe(100, 30);
        swipe(0, -100);
        assert.equal(swipes().length, 1);
    });

    test('must move more than 20px', () => {
        swipe(20, 0);
        assert.deepEqual(swipes(), []);
        swipe(21, 0);
        assert.equal(swipes().length, 1);
    });

    test('measures from the centre of the fingers, lifted or not', () => {
        // One finger lifts having moved; the two still down stay put, so
        // the centre moves a third as far.
        for (const distance of [45, 90]) {
            threeFingerSwipe.start({
                target,
                touches: fingers(0, 0),
                changedTouches: fingers(0, 0),
            });
            threeFingerSwipe.end({
                target,
                touches: fingers(0, 0).slice(1),
                changedTouches: fingers(distance, 0).slice(0, 1),
            });
        }
        assert.equal(swipes().length, 1, 'only the 30px move');
    });

    test('only counts a swipe that started with three fingers', () => {
        threeFingerSwipe.start({
            target,
            touches: fingers(0, 0, [0, 1]),
            changedTouches: [],
        });
        threeFingerSwipe.end({
            target,
            touches: [],
            changedTouches: fingers(50, 0, [0, 1]),
        });
        assert.deepEqual(swipes(), []);
    });

    test('does not count a swipe once a fourth finger is down', () => {
        threeFingerSwipe.start({
            target,
            touches: fingers(0, 0),
            changedTouches: fingers(0, 0),
        });
        threeFingerSwipe.start({
            target,
            touches: fingers(0, 0, [0, 1, 2, 3]),
            changedTouches: fingers(0, 0, [3]),
        });
        threeFingerSwipe.end({
            target,
            touches: fingers(50, 0, [1, 2, 3]),
            changedTouches: fingers(50, 0, [0]),
        });
        assert.deepEqual(swipes(), []);
    });

    test('each start is only good for one swipe', () => {
        swipe(50, 0);
        threeFingerSwipe.end({
            target,
            touches: [],
            changedTouches: fingers(100, 0),
        });
        assert.equal(swipes().length, 1);
    });
});
