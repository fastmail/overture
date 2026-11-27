import assert from 'node:assert/strict';
import { afterEach, describe, mock, test } from 'node:test';

import {
    Class,
    flush,
    Obj,
    runFrame,
    RunLoop,
    takeErrors,
} from './helpers.mjs';

afterEach(() => {
    RunLoop.eraseAllQueues();
    takeErrors();
});

describe('Function#property and friends', () => {
    test('mark the function and return it', () => {
        const fn = function () {};
        assert.equal(fn.property('a', 'b'), fn);
        assert.equal(fn.isProperty, true);
        assert.deepEqual(fn.dependencies, ['a', 'b']);
        assert.equal(fn.nocache(), fn);
        assert.equal(fn.isVolatile, true);
        assert.equal(fn.doNotNotify(), fn);
        assert.equal(fn.isSilent, true);
    });

    test('a property with no dependencies has no setup hook', () => {
        const fn = function () {}.property();
        assert.equal(fn.dependencies, undefined);
        assert.equal(fn.__setupProperty__, undefined);
    });

    test('overriding a path-dependent property drops the path observer', () => {
        const Base = Class({
            Name: 'Base',
            Extends: Obj,
            label: function () {
                return { name: this.get('child').get('name') };
            }.property('child.name'),
        });
        const Sub = Class({
            Name: 'Sub',
            Extends: Base,
            label: function () {
                return { x: this.get('x') };
            }.property('x'),
        });
        const child = new Obj({ name: 'a' });
        const sub = new Sub({ child, x: 1 });
        assert.equal(child.hasObservers(), false);
        const label = sub.get('label');
        child.set('name', 'b');
        assert.equal(sub.get('label'), label);
        sub.set('x', 2);
        assert.deepEqual(sub.get('label'), { x: 2 });

        const base = new Base({ child });
        assert.equal(child.hasObservers(), true);
        assert.deepEqual(base.get('label'), { name: 'b' });
        child.set('name', 'c');
        assert.deepEqual(base.get('label'), { name: 'c' });
    });
});

describe('Function#observes', () => {
    test('calls the method on the instance with change details', () => {
        const calls = [];
        const Thing = Class({
            Name: 'Thing',
            Extends: Obj,
            a: 1,
            b: 1,
            onChange: function (obj, key, oldValue, newValue) {
                calls.push([this === obj, key, oldValue, newValue]);
            }.observes('a', 'b'),
        });
        const thing = new Thing();
        thing.set('a', 2);
        thing.set('b', 3);
        assert.deepEqual(calls, [
            [true, 'a', 1, 2],
            [true, 'b', 1, 3],
        ]);
    });

    test('repeated observes calls accumulate keys', () => {
        const fn = function () {}.observes('a').observes('b', 'c');
        assert.deepEqual(fn.observedProperties.sort(), ['a', 'b', 'c']);
    });

    test('overriding an observer replaces what it observes', () => {
        const log = [];
        const Base = Class({
            Name: 'Base',
            Extends: Obj,
            onThing: function () {
                log.push('base');
            }.observes('a', 'child.name'),
        });
        const Sub = Class({
            Name: 'Sub',
            Extends: Base,
            onThing: function () {
                log.push('sub');
            }.observes('b'),
        });
        const Plain = Class({
            Name: 'Plain',
            Extends: Base,
            onThing() {
                log.push('plain');
            },
        });
        const child = new Obj({ name: 'x' });
        const sub = new Sub({ child });
        sub.set('a', 1);
        child.set('name', 'y');
        assert.deepEqual(log, []);
        sub.set('b', 1);
        assert.deepEqual(log, ['sub']);
        assert.equal(child.hasObservers(), false);

        const plain = new Plain({ child });
        plain.set('a', 1);
        assert.deepEqual(log, ['sub']);

        const base = new Base({ child });
        base.set('a', 1);
        child.set('name', 'z');
        assert.deepEqual(log, ['sub', 'base', 'base']);
    });
});

describe('Function#on', () => {
    test('calls the method when the instance fires the event', () => {
        const seen = [];
        const Thing = Class({
            Name: 'Thing',
            Extends: Obj,
            onPing: function (event) {
                seen.push([this, event.type]);
            }.on('ping', 'pong'),
        });
        const thing = new Thing();
        thing.fire('ping').fire('pong').fire('other');
        assert.deepEqual(seen, [
            [thing, 'ping'],
            [thing, 'pong'],
        ]);
    });
});

describe('Function#queue, #nextLoop, #nextFrame', () => {
    const makeCounter = (wrap) =>
        new Obj({
            count: 0,
            bump: wrap(function () {
                this.count += 1;
            }),
        });

    test('queue defers to the run loop, merging calls per object', () => {
        const a = makeCounter((fn) => fn.queue('middle'));
        const b = makeCounter((fn) => fn.queue('middle'));
        assert.equal(a.bump(), a);
        a.bump();
        b.bump();
        assert.equal(a.count, 0);
        flush();
        assert.deepEqual([a.count, b.count], [1, 1]);
    });

    test('queue with allowDups runs every call', () => {
        const a = makeCounter((fn) => fn.queue('middle', true));
        a.bump();
        a.bump();
        flush();
        assert.equal(a.count, 2);
    });

    test('nextFrame waits for an animation frame', () => {
        const a = makeCounter((fn) => fn.nextFrame());
        assert.equal(a.bump(), a);
        a.bump();
        flush();
        assert.equal(a.count, 0);
        runFrame();
        assert.equal(a.count, 1);
    });

    test('nextLoop waits for the next task', () => {
        mock.timers.enable({ apis: ['setTimeout'] });
        try {
            const a = makeCounter((fn) => fn.nextLoop());
            assert.equal(a.bump(), a);
            a.bump();
            assert.equal(a.count, 0);
            mock.timers.tick(1);
            assert.equal(a.count, 1);
        } finally {
            mock.timers.reset();
        }
    });
});

describe('Function#invokeInRunLoop', () => {
    test('passes this and arguments through and returns the result', () => {
        const obj = {
            base: 1,
            add: function (a, b) {
                return this.base + a + b;
            }.invokeInRunLoop(),
        };
        assert.equal(obj.add(2, 3), 6);
    });

    test('catches and reports errors', () => {
        const error = new Error('in loop');
        const fn = function () {
            throw error;
        }.invokeInRunLoop();
        assert.equal(fn(), undefined);
        assert.deepEqual(takeErrors(), [error]);
    });
});
