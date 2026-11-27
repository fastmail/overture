import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    bouncelessSpring,
    cubicBezier,
    ease,
    easeIn,
    easeInOut,
    easeOut,
    linear,
} from '../../source/animation/Easing.js';

const close = (actual, expected, tolerance, message) =>
    assert.ok(
        Math.abs(actual - expected) < tolerance,
        `${message || ''} ${actual} ≈ ${expected}`,
    );

const samples = (count) =>
    Array.from({ length: count + 1 }, (_, i) => i / count);

describe('cubicBezier', () => {
    test('the standard curves match the CSS keywords', () => {
        // Reference values for the CSS timing functions at x = 0.5.
        close(ease(0.5), 0.8024, 1e-3, 'ease');
        close(easeIn(0.5), 0.3154, 1e-3, 'ease-in');
        close(easeOut(0.5), 0.6846, 1e-3, 'ease-out');
        close(easeInOut(0.5), 0.5, 1e-6, 'ease-in-out');
        assert.equal(ease.cssName, 'cubic-bezier(0.25,0.1,0.25,1)');
        assert.equal(easeIn.cssName, 'cubic-bezier(0.42,0,1,1)');
        assert.equal(easeOut.cssName, 'cubic-bezier(0,0,0.58,1)');
        assert.equal(easeInOut.cssName, 'cubic-bezier(0.42,0,0.58,1)');
    });

    test('starts at 0, ends at 1 and never goes backwards', () => {
        for (const curve of [ease, easeIn, easeOut, easeInOut]) {
            assert.equal(curve(0), 0);
            assert.equal(curve(1), 1);
            let previous = 0;
            for (const x of samples(200)) {
                const y = curve(x);
                assert.ok(y >= previous - 1e-9, `${curve.cssName} at ${x}`);
                previous = y;
            }
        }
    });

    test('ease-in and ease-out mirror each other', () => {
        for (const x of samples(20)) {
            close(easeIn(x) + easeOut(1 - x), 1, 1e-4, `at ${x}`);
            close(easeInOut(x) + easeInOut(1 - x), 1, 1e-4, `at ${x}`);
        }
    });

    test('control points on the diagonal give a straight line', () => {
        const straight = cubicBezier(1 / 3, 1 / 3, 2 / 3, 2 / 3);
        for (const x of samples(20)) {
            close(straight(x), x, 1e-4, `at ${x}`);
        }
    });

    test('can overshoot when a control point is outside [0,1]', () => {
        const backOut = cubicBezier(0.3, 1.5, 0.6, 1);
        const peak = Math.max(...samples(100).map(backOut));
        assert.ok(peak > 1, `peaks above 1 (${peak})`);
        assert.equal(backOut(1), 1);
    });
});

describe('linear', () => {
    test('returns its input', () => {
        for (const x of [0, 0.3, 1, 1.5]) {
            assert.equal(linear(x), x);
        }
        assert.equal(linear.cssName, 'linear');
    });
});

describe('bouncelessSpring', () => {
    const slopeAtZero = (spring) => (spring(1e-6) - spring(0)) / 1e-6;

    test('rises from 0 towards 1 without overshooting', () => {
        const spring = bouncelessSpring();
        assert.equal(spring(0), 0);
        let previous = 0;
        for (const x of samples(200)) {
            const y = spring(x);
            assert.ok(y >= previous && y <= 1, `at ${x}: ${y}`);
            previous = y;
        }
        // Critically damped at 10 rad/s: 1 - 11e^-10 at x = 1.
        close(spring(1), 1 - 11 * Math.exp(-10), 1e-12);
    });

    test('a stiffer or lighter spring settles sooner', () => {
        const base = bouncelessSpring()(0.2);
        assert.ok(bouncelessSpring({ stiffness: 400 })(0.2) > base);
        assert.ok(bouncelessSpring({ mass: 0.25 })(0.2) > base);
        assert.ok(bouncelessSpring({ mass: 4 })(0.2) < base);
    });

    test('starts at the given velocity', () => {
        close(slopeAtZero(bouncelessSpring()), 0, 1e-3);
        close(slopeAtZero(bouncelessSpring({ velocity: 5 })), 5, 1e-3);
        // Enough velocity carries it past the target before it settles.
        const fast = bouncelessSpring({ velocity: 40 });
        assert.ok(Math.max(...samples(100).map(fast)) > 1);
    });

    test('an offset moves the starting point', () => {
        assert.equal(bouncelessSpring({ offset: -0.25 })(0), 0.25);
        close(bouncelessSpring({ offset: -0.25 })(1), 1, 1e-3);
    });

    test('has no CSS equivalent', () => {
        assert.equal(bouncelessSpring.cssName, null);
    });
});
