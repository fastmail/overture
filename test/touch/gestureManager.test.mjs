import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { ViewEventsController } from './helpers.mjs';

const { gestureManager } = await import('../../source/touch/gestureManager.js');
const { Gesture } = await import('../../source/touch/Gesture.js');

// A gesture recording each callback it receives, in a shared log.
const recordingGesture = (name, log) =>
    new Gesture({
        start: (event) => log.push([name, 'start', event]),
        move: (event) => log.push([name, 'move', event]),
        end: (event) => log.push([name, 'end', event]),
        cancel: (event) => log.push([name, 'cancel', event]),
        scroll: (event) => log.push([name, 'scroll', event]),
    });

const event = (fields) => ({ propagationStopped: false, ...fields });

describe('Gesture', () => {
    test('takes its callbacks from the mixin, ignoring the rest', () => {
        const start = () => {};
        const gesture = new Gesture({ start, name: 'swipe' });
        assert.equal(gesture.start, start);
        assert.equal(gesture.name, 'swipe');
        for (const method of ['cancel', 'move', 'scroll', 'end']) {
            assert.doesNotThrow(() => gesture[method]({}));
        }
    });
});

describe('gestureManager', () => {
    test('receives view events after the drag controller', () => {
        const entry = ViewEventsController._eventTargets.find(
            ([, target]) => target === gestureManager,
        );
        assert.equal(entry[0], 30);
    });

    test('passes touch events and scrolls to every gesture', () => {
        const log = [];
        const first = recordingGesture('first', log);
        const second = recordingGesture('second', log);
        gestureManager.register(first).register(second);
        try {
            const start = event();
            gestureManager.fire('touchstart', start);
            assert.deepEqual(log, [
                ['second', 'start', start],
                ['first', 'start', start],
            ]);
            log.length = 0;
            for (const type of ['touchmove', 'touchend', 'touchcancel']) {
                gestureManager.fire(type, event());
            }
            gestureManager.fire('scroll', event());
            assert.deepEqual(
                log
                    .filter(([name]) => name === 'first')
                    .map(([, method]) => method),
                ['move', 'end', 'cancel', 'scroll'],
            );
        } finally {
            gestureManager.deregister(first).deregister(second);
        }
    });

    test('does not pass on other events, or to removed gestures', () => {
        const log = [];
        const gesture = recordingGesture('only', log);
        gestureManager.register(gesture);
        gestureManager.fire('click', event());
        gestureManager.fire('pointermove', event());
        gestureManager.deregister(gesture);
        gestureManager.fire('touchstart', event());
        assert.deepEqual(log, []);
    });

    test('tracks whether the main mouse button is down', () => {
        gestureManager.fire('pointerdown', event({ button: 0 }));
        assert.equal(gestureManager.get('isMouseDown'), true);
        gestureManager.fire('pointerup', event({ button: 2 }));
        assert.equal(gestureManager.get('isMouseDown'), true, 'other button');
        gestureManager.fire('pointerup', event({ button: 0 }));
        assert.equal(gestureManager.get('isMouseDown'), false);
        gestureManager.fire('pointerdown', event({ button: 1 }));
        assert.equal(gestureManager.get('isMouseDown'), false);
    });

    test('never stops the event reaching later targets', () => {
        const gesture = new Gesture({
            start: (touchEvent) => {
                touchEvent.propagationStopped = true;
            },
        });
        gestureManager.register(gesture);
        const start = event();
        gestureManager.fire('touchstart', start);
        gestureManager.deregister(gesture);
        assert.equal(start.propagationStopped, false);
    });
});
