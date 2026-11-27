import assert from 'node:assert/strict';
import { afterEach, before, describe, mock, test } from 'node:test';

import {
    flush,
    pendingFrames,
    runFrame,
    RunLoop,
    takeErrors,
} from './helpers.mjs';

afterEach(() => {
    RunLoop.eraseAllQueues();
    runFrame();
    takeErrors();
});

describe('RunLoop queues', () => {
    test('flushAllQueues runs queues in order, binding `this`', () => {
        const log = [];
        const obj = { name: 'obj' };
        RunLoop.queueFn('middle', () => log.push('middle'));
        RunLoop.queueFn('bindings', () => log.push('bindings'));
        RunLoop.queueFn(
            'before',
            function () {
                log.push(`before:${this.name}`);
            },
            obj,
        );
        flush();
        assert.deepEqual(log, ['before:obj', 'bindings', 'middle']);
    });

    test('a fn/bind pair is only queued once unless dups allowed', () => {
        let count = 0;
        const fn = () => (count += 1);
        const a = {};
        const b = {};
        RunLoop.queueFn('before', fn, a);
        RunLoop.queueFn('before', fn, a);
        RunLoop.queueFn('before', fn, b);
        flush();
        assert.equal(count, 2, 'same bind merged, different bind kept');

        count = 0;
        RunLoop.queueFn('before', fn, a, true);
        RunLoop.queueFn('before', fn, a, true);
        flush();
        assert.equal(count, 2);
    });

    test('work queued to an earlier queue runs before later queues', () => {
        const log = [];
        RunLoop.queueFn('middle', () => {
            log.push('middle1');
            RunLoop.queueFn('middle', () => log.push('middle2'));
            RunLoop.queueFn('before', () => log.push('before'));
        });
        RunLoop.queueFn('bindings', () => log.push('bindings'));
        flush();
        assert.deepEqual(log, ['bindings', 'middle1', 'before', 'middle2']);
    });

    test('queues flush automatically in a microtask', async () => {
        let ran = false;
        RunLoop.queueFn('before', () => (ran = true));
        assert.equal(ran, false);
        await null;
        assert.equal(ran, true);
    });

    test('render and after wait for an animation frame', () => {
        const log = [];
        RunLoop.queueFn('after', () => log.push('after'));
        RunLoop.queueFn('render', () => log.push('render'));
        RunLoop.queueFn('before', () => log.push('before'));
        flush();
        assert.deepEqual(log, ['before']);
        assert.equal(pendingFrames(), 1);
        runFrame();
        assert.deepEqual(log, ['before', 'render', 'after']);
    });

    test('render flushes without a frame when the document is hidden', () => {
        const log = [];
        RunLoop.queueFn('render', () => log.push('render'));
        document.hidden = true;
        try {
            flush();
        } finally {
            document.hidden = false;
        }
        assert.deepEqual(log, ['render']);
    });

    test('mayRedraw and frameStartTime are set during a frame', () => {
        let seen;
        RunLoop.queueFn('render', () => {
            seen = [RunLoop.mayRedraw, RunLoop.frameStartTime];
        });
        flush();
        runFrame(1234);
        assert.deepEqual(seen, [true, 1234]);
        assert.equal(RunLoop.mayRedraw, false);
    });

    test('render queue redraws parent views before children', () => {
        const view = (name, parentView) => ({
            name,
            parentView,
            get(key) {
                return this[key];
            },
        });
        const root = view('root', null);
        const parent = view('parent', root);
        const child = view('child', parent);
        const grandchild = view('grandchild', child);
        const plain = { name: 'plain' };
        const log = [];
        function draw() {
            log.push(this.name);
        }
        for (const item of [plain, grandchild, child, parent]) {
            RunLoop.queueFn('render', draw, item);
        }
        flush();
        runFrame();
        // Objects that aren't views (no parentView) go after the views.
        assert.deepEqual(log, ['parent', 'child', 'grandchild', 'plain']);
    });

    test('an error in a queued fn is reported and the rest still run', () => {
        const log = [];
        const error = new Error('boom');
        RunLoop.queueFn('before', () => {
            throw error;
        });
        RunLoop.queueFn('before', () => log.push('after error'));
        flush();
        assert.deepEqual(log, ['after error']);
        assert.deepEqual(takeErrors(), [error]);
    });

    test('queueing a missing fn reports an error and queues nothing', () => {
        RunLoop.queueFn('before', undefined);
        const errors = takeErrors();
        assert.equal(errors.length, 1);
        assert.ok(errors[0] instanceof TypeError);
        assert.equal(RunLoop.flushQueue('before'), false);
    });

    test('flushQueue reports whether anything ran', () => {
        assert.equal(RunLoop.flushQueue('middle'), false);
        RunLoop.queueFn('middle', () => {});
        assert.equal(RunLoop.flushQueue('middle'), true);
        assert.equal(RunLoop.flushQueue('middle'), false);
    });

    test('eraseAllQueues drops queued work without running it', () => {
        let ran = false;
        RunLoop.queueFn('before', () => (ran = true));
        RunLoop.invokeInNextFrame(() => (ran = true));
        RunLoop.eraseAllQueues();
        flush();
        runFrame();
        assert.equal(ran, false);
    });
});

describe('RunLoop.invoke', () => {
    test('passes bind and args, returning the result', () => {
        const obj = { base: 10 };
        assert.equal(
            RunLoop.invoke(
                function (a, b) {
                    return this.base + a + b;
                },
                obj,
                [1, 2],
            ),
            13,
        );
        assert.equal(
            RunLoop.invoke(function () {
                return this.base;
            }, obj),
            10,
        );
        assert.equal(
            RunLoop.invoke(() => 'plain'),
            'plain',
        );
    });

    test('catches errors, reports them and returns undefined', () => {
        const error = new Error('oops');
        assert.equal(
            RunLoop.invoke(() => {
                throw error;
            }),
            undefined,
        );
        assert.deepEqual(takeErrors(), [error]);
    });
});

describe('RunLoop.invokeInNextFrame', () => {
    test('runs before the frame queues, merging duplicates', () => {
        const log = [];
        const fn = () => log.push('nextFrame');
        RunLoop.invokeInNextFrame(fn);
        RunLoop.invokeInNextFrame(fn);
        RunLoop.queueFn('render', () => log.push('render'));
        assert.equal(pendingFrames(), 1, 'only one frame requested');
        flush();
        assert.deepEqual(log, []);
        runFrame();
        assert.deepEqual(log, ['nextFrame', 'render']);
    });

    test('allowDups invokes each call', () => {
        let count = 0;
        const fn = () => (count += 1);
        RunLoop.invokeInNextFrame(fn, null, true);
        RunLoop.invokeInNextFrame(fn, null, true);
        runFrame();
        assert.equal(count, 2);
    });
});

describe('RunLoop timers', () => {
    before(() => {
        mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
    });

    test('invokeInNextEventLoop runs in a later task, merging duplicates', () => {
        let count = 0;
        const obj = {};
        let seenThis;
        const fn = function () {
            count += 1;
            seenThis = this;
        };
        RunLoop.invokeInNextEventLoop(fn, obj);
        RunLoop.invokeInNextEventLoop(fn, obj);
        assert.equal(count, 0);
        mock.timers.tick(1);
        assert.equal(count, 1);
        assert.equal(seenThis, obj);
    });

    test('invokeInBackground runs each call in a later task', () => {
        let count = 0;
        const fn = () => (count += 1);
        RunLoop.invokeInBackground(fn);
        RunLoop.invokeInBackground(fn);
        RunLoop.invokeInBackground(() => {
            throw new Error('bg');
        });
        assert.equal(count, 0);
        mock.timers.tick(1);
        assert.equal(count, 2);
        assert.equal(takeErrors().length, 1);
    });

    test('invokeAfterDelay runs once after the delay, in time order', () => {
        const log = [];
        const obj = { name: 'obj' };
        RunLoop.invokeAfterDelay(() => log.push('200'), 200);
        RunLoop.invokeAfterDelay(
            function () {
                log.push(`100:${this.name}`);
            },
            100,
            obj,
        );
        mock.timers.tick(99);
        assert.deepEqual(log, []);
        mock.timers.tick(1);
        assert.deepEqual(log, ['100:obj']);
        mock.timers.tick(100);
        assert.deepEqual(log, ['100:obj', '200']);
        mock.timers.tick(1000);
        assert.deepEqual(log, ['100:obj', '200']);
    });

    test('cancel stops a pending delayed invocation', () => {
        let ran = false;
        const token = RunLoop.invokeAfterDelay(() => (ran = true), 50);
        RunLoop.cancel(token);
        mock.timers.tick(100);
        assert.equal(ran, false);
    });

    test('invokePeriodically repeats until cancelled', () => {
        let count = 0;
        const token = RunLoop.invokePeriodically(() => (count += 1), 30);
        mock.timers.tick(30);
        mock.timers.tick(30);
        mock.timers.tick(30);
        assert.equal(count, 3);
        RunLoop.cancel(token);
        mock.timers.tick(300);
        assert.equal(count, 3);
    });

    test('an error in a timeout is reported and others still fire', () => {
        let ran = false;
        RunLoop.invokeAfterDelay(() => {
            throw new Error('timer');
        }, 10);
        RunLoop.invokeAfterDelay(() => (ran = true), 10);
        mock.timers.tick(10);
        assert.equal(ran, true);
        assert.equal(takeErrors().length, 1);
    });

    test('doNotSchedule timeouts only fire alongside another timer', () => {
        const log = [];
        RunLoop.invokeAfterDelay(() => log.push('lazy'), 100, null, true);
        RunLoop.invokeAfterDelay(() => log.push('early'), 50);
        mock.timers.tick(50);
        assert.deepEqual(log, ['early']);
        mock.timers.tick(1000);
        assert.deepEqual(
            log,
            ['early'],
            'lazy timeout has no timer of its own',
        );
        RunLoop.invokeAfterDelay(() => log.push('wake'), 10);
        mock.timers.tick(10);
        assert.deepEqual(log, ['early', 'lazy', 'wake']);
    });

    test('processTimeouts can be called directly to run due timeouts', () => {
        let ran = false;
        RunLoop.invokeAfterDelay(() => (ran = true), 0, null, true);
        RunLoop.processTimeouts();
        assert.equal(ran, true);
    });
});
