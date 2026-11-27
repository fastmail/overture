import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    createReleaseTransition,
    createSpringTransition,
} from '../../source/animation/SpringUtils.js';

// Speed in fractions of the distance per second at the start.
const startSpeed = ({ easing, duration }) =>
    (easing(1e-4) - easing(0)) / ((1e-4 * duration) / 1000);

describe('createSpringTransition', () => {
    test('plays the spring until it has settled', () => {
        const { easing, duration } = createSpringTransition();
        // The default spring, critically damped at 10 rad/s, is within 0.1%
        // of its target after about 0.92s.
        assert.ok(Math.abs(duration - 923) < 5, `about 923ms (${duration})`);
        assert.equal(easing(0), 0);
        assert.ok(1 - easing(1) <= 0.001, 'ends within 0.1%');
        assert.ok(1 - easing(0.98) > 0.001, 'not settled much sooner');
    });

    test('a stiffer spring is a shorter transition', () => {
        const soft = createSpringTransition({ stiffness: 100 });
        const stiff = createSpringTransition({ stiffness: 400 });
        assert.ok(stiff.duration < soft.duration);
        // Twice the frequency, so half the time to the same progress.
        assert.ok(Math.abs(stiff.duration * 2 - soft.duration) < 5);
    });

    test('is capped at two seconds', () => {
        const { duration } = createSpringTransition({ stiffness: 1 });
        assert.equal(duration, 2000);
    });
});

describe('createReleaseTransition', () => {
    test('measures velocity against the distance left to go', () => {
        const near = createReleaseTransition(400, 100);
        const far = createReleaseTransition(4000, 1000);
        assert.equal(near, far, 'same relative speed, same transition');
        assert.ok(Math.abs(startSpeed(near) - 4) < 0.05);
    });

    test('shares transitions within a quarter of the distance per second', () => {
        assert.equal(
            createReleaseTransition(2.1, 1),
            createReleaseTransition(1.9, 1),
        );
        assert.notEqual(
            createReleaseTransition(2, 1),
            createReleaseTransition(2.25, 1),
        );
    });

    test('limits the speed of a release next to the destination', () => {
        assert.equal(
            createReleaseTransition(10000, 1),
            createReleaseTransition(60, 1),
        );
        assert.equal(
            createReleaseTransition(-10000, 1),
            createReleaseTransition(-60, 1),
        );
    });

    test('starts from rest with nowhere left to go', () => {
        assert.equal(
            createReleaseTransition(500, 0),
            createReleaseTransition(0, 1),
        );
    });
});
