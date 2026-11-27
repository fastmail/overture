import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { mixin } from '../../source/core/Core.js';
import { Event } from '../../source/foundation/Event.js';
import { EventTarget } from '../../source/foundation/EventTarget.js';
import { Obj, takeErrors } from './helpers.mjs';

afterEach(() => takeErrors());

describe('EventTarget', () => {
    test('fires handlers with an event, bound to the target', () => {
        const obj = new Obj();
        let seen;
        obj.on('ping', function (event) {
            seen = { self: this, event };
        });
        assert.equal(obj.fire('ping', { detail: 7 }), obj);
        assert.equal(seen.self, obj);
        assert.ok(seen.event instanceof Event);
        assert.equal(seen.event.type, 'ping');
        assert.equal(seen.event.target, obj);
        assert.equal(seen.event.detail, 7);
    });

    test('object/method handlers are called on the object', () => {
        const obj = new Obj();
        const listener = {
            events: [],
            handle(event) {
                this.events.push(event.type);
            },
        };
        obj.on('a', listener, 'handle');
        obj.fire('a');
        obj.off('a', listener, 'handle');
        obj.fire('a');
        assert.deepEqual(listener.events, ['a']);
    });

    test('off removes only the given function', () => {
        const obj = new Obj();
        const log = [];
        const one = () => log.push(1);
        const two = () => log.push(2);
        obj.on('x', one).on('x', two);
        obj.off('x', one);
        obj.fire('x');
        obj.off('x', () => {});
        obj.fire('x');
        assert.deepEqual(log, [2, 2]);
    });

    test('once handlers fire a single time, bound to the target', () => {
        const obj = new Obj();
        const seen = [];
        obj.once('x', function (event) {
            seen.push([this, event.n]);
        });
        obj.fire('x', { n: 1 });
        obj.fire('x', { n: 2 });
        assert.deepEqual(seen, [[obj, 1]]);
    });

    test('events bubble along nextEventTarget', () => {
        const root = new Obj();
        const parent = new Obj({ nextEventTarget: root });
        const child = new Obj({ nextEventTarget: parent });
        const log = [];
        const record = function (event) {
            log.push([this, event.target]);
        };
        child.on('x', record);
        parent.on('x', record);
        root.on('x', record);
        root.on('other', record);
        child.fire('x');
        assert.deepEqual(log, [
            [child, child],
            [parent, child],
            [root, child],
        ]);
    });

    test('nextEventTarget may be a computed property', () => {
        const root = new Obj();
        const child = new Obj({
            parent: root,
            nextEventTarget: function () {
                return this.get('parent');
            }.property('parent'),
        });
        let reached = false;
        root.on('x', () => (reached = true));
        child.fire('x');
        assert.equal(reached, true);
    });

    test('works as a mixin on plain objects', () => {
        const root = mixin({}, EventTarget);
        const child = mixin({}, EventTarget);
        child.nextEventTarget = root;
        const log = [];
        child.on('x', () => log.push('child'));
        root.on('x', () => log.push('root'));
        child.fire('x');
        assert.deepEqual(log, ['child', 'root']);
    });

    test('stopPropagation finishes the current target, then stops', () => {
        const parent = new Obj();
        const child = new Obj({ nextEventTarget: parent });
        const log = [];
        child.on('x', (event) => {
            log.push('first');
            event.stopPropagation();
        });
        child.on('x', () => log.push('second'));
        parent.on('x', () => log.push('parent'));
        child.fire('x');
        assert.deepEqual(log, ['first', 'second']);
    });

    test('an O.Event can be fired directly and is reused', () => {
        const parent = new Obj();
        const child = new Obj({ nextEventTarget: parent });
        const event = new Event('x', child, { n: 1 });
        event.stopPropagation();
        let seen = null;
        parent.on('x', (e) => (seen = e));
        child.fire(event);
        assert.equal(seen, event, 'propagation flag reset on fire');
        assert.equal(seen.n, 1);
    });

    test('native-style events get a working stopPropagation', () => {
        const parent = new Obj();
        const child = new Obj({ nextEventTarget: parent });
        const nativeEvent = {
            type: 'click',
            toString: () => '[object MouseEvent]',
        };
        let seen = null;
        let parentCalled = false;
        child.on('click', (event) => {
            seen = event;
            event.stopPropagation();
        });
        parent.on('click', () => (parentCalled = true));
        child.fire(nativeEvent);
        assert.equal(seen, nativeEvent);
        assert.equal(nativeEvent.propagationStopped, true);
        assert.equal(parentCalled, false);
    });

    test('a throwing handler is reported and the others still run', () => {
        const parent = new Obj();
        const child = new Obj({ nextEventTarget: parent });
        const error = new Error('handler');
        const log = [];
        child.on('x', () => {
            throw error;
        });
        child.on('x', () => log.push('child'));
        parent.on('x', () => log.push('parent'));
        child.fire('x');
        assert.deepEqual(log, ['child', 'parent']);
        assert.deepEqual(takeErrors(), [error]);
    });

    test('handlers added while firing wait for the next fire', () => {
        const obj = new Obj();
        const log = [];
        obj.on('x', () => {
            log.push('first');
            obj.on('x', () => log.push('late'));
        });
        obj.fire('x');
        assert.deepEqual(log, ['first']);
    });

    test('listeners on a prototype are inherited without being shared', () => {
        const proto = new Obj();
        const log = [];
        proto.on('x', () => log.push('proto'));
        const instance = Object.create(proto);
        instance.on('x', () => log.push('instance'));
        instance.fire('x');
        proto.fire('x');
        assert.deepEqual(log, ['proto', 'instance', 'proto']);
    });
});
