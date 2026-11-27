import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { Easing, reducedMotionQuery } from './helpers.mjs';

const { Animation, prefersReducedMotion } =
    await import('../../source/animation/Animation.js');
const { Obj } = await import('../../source/foundation/Object.js');
const RunLoop = await import('../../source/foundation/RunLoop.js');

const { linear } = Easing;

// Animation frames run only when a test calls frame(time), so each frame's
// timestamp is exact.
let pendingFrames = [];
globalThis.requestAnimationFrame = (fn) => {
    pendingFrames.push(fn);
};
const frame = (time) => {
    const callbacks = pendingFrames;
    pendingFrames = [];
    callbacks.forEach((fn) => fn(time));
};

// An O.Object with a numeric `x`, recording the will/did callbacks.
const makeObject = (props) => {
    const events = [];
    const object = new Obj({
        x: 0,
        events,
        willAnimate(animation) {
            events.push(['will', animation]);
        },
        didAnimate(animation) {
            events.push(['did', animation]);
        },
        ...props,
    });
    return object;
};

// The clock starts on the frame after the one the animation began in, so
// frame(start) here is time 0 of the animation.
const begin = (start) => {
    frame(start - 16);
    frame(start);
};

afterEach(() => {
    reducedMotionQuery.set(false);
    // Let any animation a test left running finish.
    frame(1e9);
    frame(1e9 + 16);
});

describe('Animation', () => {
    test('interpolates the property over the duration', () => {
        const object = makeObject();
        const animation = new Animation({ object, property: 'x' });
        animation.animate(100, 200, linear);
        assert.equal(animation.isRunning, true);
        assert.equal(object.get('x'), 0, 'nothing until the next frame');

        begin(1000);
        assert.equal(object.get('x'), 0);
        frame(1050);
        assert.equal(object.get('x'), 25);
        frame(1150);
        assert.equal(object.get('x'), 75);
        frame(1200);
        assert.equal(object.get('x'), 100);
        assert.equal(animation.isRunning, false);
        assert.deepEqual(object.events, [
            ['will', animation],
            ['did', animation],
        ]);
    });

    test('lands exactly on the end value', () => {
        const object = makeObject({ x: 0.1 });
        const animation = new Animation({ object, property: 'x' });
        animation.animate(0.3, 100, linear);
        begin(1000);
        // Overshoots the duration; the last frame is the end value, not
        // start + delta.
        frame(5000);
        assert.equal(object.get('x'), 0.3);
    });

    test('applies the easing to the position', () => {
        const object = makeObject();
        const animation = new Animation({ object, property: 'x' });
        animation.animate(100, 100, (n) => n * n);
        begin(1000);
        frame(1050);
        assert.equal(object.get('x'), 25);
    });

    test('defaults to 300ms with the ease curve', () => {
        const object = makeObject();
        const animation = new Animation({ object, property: 'x' });
        assert.equal(animation.duration, 300);
        assert.equal(animation.ease, Easing.ease);
        animation.animate(100);
        begin(1000);
        frame(1150);
        assert.equal(object.get('x'), 100 * Easing.ease(0.5));
    });

    test('does nothing when already at the value', () => {
        const object = makeObject({ x: 5 });
        const animation = new Animation({ object, property: 'x' });
        assert.equal(animation.animate(5), animation);
        assert.equal(animation.isRunning, false);
        assert.deepEqual(object.events, []);
    });

    test('can animate between explicit start and end values', () => {
        const object = makeObject({ x: 999 });
        const animation = new Animation({ object, property: 'x' });
        animation.animate({ startValue: 10, endValue: 20 }, 100, linear);
        begin(1000);
        assert.equal(object.get('x'), 10);
        frame(1050);
        assert.equal(object.get('x'), 15);
    });

    test('a new target restarts from the current value', () => {
        const object = makeObject();
        const animation = new Animation({ object, property: 'x' });
        animation.animate(100, 100, linear);
        begin(1000);
        frame(1050);
        animation.animate(0, 100);
        assert.deepEqual(
            object.events.map(([name]) => name),
            ['will', 'did', 'will'],
        );
        begin(2000);
        assert.equal(object.get('x'), 50);
        frame(2050);
        assert.equal(object.get('x'), 25);
    });

    test('stopping leaves the value where it is', () => {
        const object = makeObject();
        const animation = new Animation({ object, property: 'x' });
        animation.animate(100, 100, linear);
        begin(1000);
        frame(1040);
        assert.equal(animation.stop(), animation);
        assert.equal(animation.isRunning, false);
        frame(1080);
        assert.equal(object.get('x'), 40);
        assert.equal(object.events.at(-1)[0], 'did');
        animation.stop();
        assert.equal(object.events.length, 2, 'stopping twice is harmless');
    });

    test('resetting puts the value back to the start', () => {
        const object = makeObject({ x: 10 });
        const animation = new Animation({ object, property: 'x' });
        animation.animate(20, 100, linear);
        begin(1000);
        frame(1050);
        animation.reset();
        assert.equal(animation.isRunning, false);
        assert.equal(object.get('x'), 10);
    });

    test('runs animations on several objects side by side', () => {
        const objects = [makeObject(), makeObject(), makeObject()];
        const animations = objects.map((object, i) =>
            new Animation({ object, property: 'x' }).animate(
                (i + 1) * 100,
                100,
                linear,
            ),
        );
        begin(1000);
        frame(1050);
        assert.deepEqual(
            objects.map((object) => object.get('x')),
            [50, 100, 150],
        );
        animations[1].stop();
        frame(1100);
        assert.deepEqual(
            objects.map((object) => object.get('x')),
            [100, 100, 300],
        );
    });

    test('batches the property changes when one object animates two properties', () => {
        const object = makeObject({ y: 0 });
        const seen = [];
        object.addObserverForKey(
            'y',
            {
                yDidChange: () => seen.push(object.get('x')),
            },
            'yDidChange',
        );
        new Animation({ object, property: 'x' }).animate(100, 100, linear);
        new Animation({ object, property: 'y' }).animate(100, 100, linear);
        begin(1000);
        frame(1050);
        // Observers of y see x already updated for the same frame.
        assert.equal(seen.at(-1), 50);
    });

    test('ends the batch if an animation throws', () => {
        const object = makeObject({ y: 0 });
        let hasThrown = false;
        new Animation({ object, property: 'x' }).animate(100, 100, linear);
        new Animation({
            object,
            prepare: () => true,
            drawFrame() {
                if (!hasThrown) {
                    hasThrown = true;
                    throw new Error('drawFrame failed');
                }
            },
        }).animate('anything', 100, linear);
        const errors = [];
        const didError = RunLoop.didError;
        RunLoop.setDidError((error) => errors.push(error.message));
        try {
            frame(984);
            frame(1000);
        } finally {
            RunLoop.setDidError(didError);
        }
        assert.deepEqual(errors, ['drawFrame failed']);
        const seen = [];
        object.addObserverForKey(
            'y',
            { yDidChange: () => seen.push(object.get('y')) },
            'yDidChange',
        );
        object.set('y', 1);
        assert.deepEqual(seen, [1]);
    });

    test('jumps to the end when the user prefers reduced motion', () => {
        assert.equal(prefersReducedMotion(), false);
        reducedMotionQuery.set(true);
        assert.equal(prefersReducedMotion(), true);

        const object = makeObject();
        const animation = new Animation({ object, property: 'x' });
        animation.animate(100, 1000, linear);
        begin(1000);
        assert.equal(object.get('x'), 100);
        assert.equal(animation.isRunning, false);
    });

    test('custom animations override prepare and drawFrame', () => {
        const drawn = [];
        const object = makeObject();
        const animation = new Animation({
            object,
            prepare(value) {
                this.target = value;
                return true;
            },
            drawFrame(position, time, isLastFrame) {
                drawn.push([position, time, isLastFrame]);
            },
        });
        animation.animate('anything', 100, linear);
        begin(1000);
        frame(1025);
        frame(1100);
        assert.equal(animation.target, 'anything');
        assert.deepEqual(drawn, [
            [0, 0, false],
            [0.25, 25, false],
            [1, 100, true],
        ]);
    });
});
