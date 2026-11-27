import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import {
    isDestroyed,
    OBJECT_DESTROYED,
    OBJECT_INITIALISED,
} from '../../source/core/Core.js';
import { bind, Class, flush, meta, Obj, RunLoop } from './helpers.mjs';

afterEach(() => RunLoop.eraseAllQueues());

describe('Obj', () => {
    test('applies each constructor mixin in order', () => {
        const obj = new Obj({ a: 1, b: 1 }, { b: 2 });
        assert.equal(obj.get('a'), 1);
        assert.equal(obj.get('b'), 2);
        assert.equal(meta(obj).lifestage, OBJECT_INITIALISED);
    });

    test('destroy marks the object destroyed', () => {
        const obj = new Obj();
        assert.equal(isDestroyed(obj), false);
        obj.destroy();
        assert.equal(isDestroyed(obj), true);
        assert.equal(meta(obj).lifestage, OBJECT_DESTROYED);
    });

    test('observers are not called while bound values sync during init', () => {
        const calls = [];
        const Thing = Class({
            Name: 'Thing',
            Extends: Obj,
            value: bind('source.value'),
            onValue: function (obj, key, oldValue, newValue) {
                calls.push([oldValue, newValue]);
            }.observes('value'),
        });
        const source = new Obj({ value: 1 });
        const thing = new Thing({ source });
        assert.deepEqual(calls, []);
        source.set('value', 2);
        flush();
        assert.deepEqual(calls, [[1, 2]]);
        assert.equal(thing.get('value'), 2);
    });

    test('path observers are attached on init and removed on destroy', () => {
        const calls = [];
        const Thing = Class({
            Name: 'Thing',
            Extends: Obj,
            onName: function (obj, key, oldValue, newValue) {
                calls.push([key, oldValue, newValue]);
            }.observes('child.name'),
        });
        const child = new Obj({ name: 'a' });
        const thing = new Thing({ child });
        assert.equal(child.hasObservers(), true);
        child.set('name', 'b');
        assert.deepEqual(calls, [['name', 'a', 'b']]);

        thing.destroy();
        assert.equal(child.hasObservers(), false);
        child.set('name', 'c');
        assert.equal(calls.length, 1);
    });

    test('a computed property on a path is invalidated through the path', () => {
        const Thing = Class({
            Name: 'Thing',
            Extends: Obj,
            label: function () {
                return 'Name: ' + this.get('child').get('name');
            }.property('child.name'),
        });
        const child = new Obj({ name: 'a' });
        const thing = new Thing({ child });
        const seen = [];
        thing.addObserverForKey('label', { m: () => seen.push('label') }, 'm');
        assert.equal(thing.get('label'), 'Name: a');
        child.set('name', 'b');
        assert.equal(thing.get('label'), 'Name: b');
        assert.deepEqual(seen, ['label']);

        thing.set('child', new Obj({ name: 'c' }));
        assert.equal(thing.get('label'), 'Name: c');

        thing.destroy();
        assert.equal(child.hasObservers(), false);
    });

    test('destroy tears down instance bindings and observers together', () => {
        const source = new Obj({ value: 1, other: new Obj({ n: 1 }) });
        const obj = new Obj({
            source,
            value: bind('source.value'),
            onN: function () {}.observes('source.other.n'),
        });
        assert.equal(source.hasObservers(), true);
        obj.destroy();
        assert.equal(source.hasObservers(), false);
        assert.equal(source.get('other').hasObservers(), false);
    });
});
