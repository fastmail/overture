import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { mixin } from '../../source/core/Core.js';
import { ComputedProps } from '../../source/foundation/ComputedProps.js';
import { Class, Obj } from './helpers.mjs';

// A bare ComputedProps object (no observers), built with Core's mixin so
// computed property dependencies are registered as on a real class.
const make = (props) => mixin(mixin({}, ComputedProps), props);

describe('ComputedProps get/set', () => {
    test('plain properties are read and written directly', () => {
        const obj = make({ a: 1 });
        assert.equal(obj.get('a'), 1);
        assert.equal(obj.set('a', 2), obj);
        assert.equal(obj.a, 2);
        assert.equal(obj.get('missing'), undefined);
    });

    test('a computed getter is called with (undefined, key) and cached', () => {
        const calls = [];
        const obj = make({
            x: 3,
            double: function (value, key) {
                calls.push([value, key]);
                return this.get('x') * 2;
            }.property(),
        });
        assert.equal(obj.get('double'), 6);
        assert.equal(obj.get('double'), 6);
        assert.deepEqual(calls, [[undefined, 'double']]);
    });

    test('a cached value of undefined is still a cache hit', () => {
        let calls = 0;
        const obj = make({
            nothing: function () {
                calls += 1;
                return undefined;
            }.property(),
        });
        obj.get('nothing');
        obj.get('nothing');
        assert.equal(calls, 1);
    });

    test('nocache properties are computed on every get', () => {
        let calls = 0;
        const obj = make({
            now: function () {
                calls += 1;
                return calls;
            }
                .property()
                .nocache(),
        });
        assert.equal(obj.get('now'), 1);
        assert.equal(obj.get('now'), 2);
    });

    test('setting a computed property passes (value, key) and caches the result', () => {
        let stored = 0;
        const calls = [];
        const obj = make({
            value: function (value, key) {
                calls.push([value, key]);
                if (value !== undefined) {
                    stored = Math.round(value);
                }
                return stored;
            }.property(),
        });
        obj.set('value', 4.6);
        assert.equal(obj.get('value'), 5);
        assert.deepEqual(calls, [[4.6, 'value']], 'get used the cache');
    });

    test('set notifies only when the value really changes', () => {
        const obj = make({ a: 1 });
        const changes = [];
        obj.propertyDidChange = (key, oldValue, newValue) => {
            changes.push([key, oldValue, newValue]);
            return obj;
        };
        obj.set('a', 1);
        obj.set('a', 2);
        assert.deepEqual(changes, [['a', 1, 2]]);
    });

    test('computed set notifies with the old and new cached value', () => {
        let stored = 'a';
        const obj = make({
            prop: function (value) {
                if (value !== undefined) {
                    stored = value;
                }
                return stored;
            }.property(),
        });
        const changes = [];
        obj.propertyDidChange = (...args) => changes.push(args);
        obj.get('prop');
        obj.set('prop', 'a');
        obj.set('prop', 'b');
        assert.deepEqual(changes, [['prop', 'a', 'b']]);
    });

    test('doNotNotify computed properties never notify on set', () => {
        const obj = make({
            prop: function (value) {
                return value;
            }
                .property()
                .doNotNotify(),
        });
        const changes = [];
        obj.propertyDidChange = (...args) => changes.push(args);
        obj.set('prop', 1);
        obj.set('prop', 2);
        assert.deepEqual(changes, []);
        assert.equal(obj.get('prop'), 2, 'still cached');
    });

    test('volatile computed set always notifies, without an old value', () => {
        const obj = make({
            prop: function (value) {
                return value;
            }
                .property()
                .nocache(),
        });
        const changes = [];
        obj.propertyDidChange = (...args) => changes.push(args);
        obj.set('prop', 1);
        obj.set('prop', 1);
        assert.deepEqual(changes, [
            ['prop', undefined, 1],
            ['prop', undefined, 1],
        ]);
    });

    test('increment and toggle', () => {
        const obj = make({ count: 1, flag: false });
        obj.increment('count', 5).increment('count', -2);
        assert.equal(obj.get('count'), 4);
        obj.toggle('flag');
        assert.equal(obj.get('flag'), true);
        obj.toggle('flag');
        assert.equal(obj.get('flag'), false);
    });

    test('getFromPath resolves relative to the object', () => {
        const obj = make({
            child: make({
                name: function () {
                    return 'computed';
                }.property(),
            }),
        });
        assert.equal(obj.getFromPath('child.name'), 'computed');
        assert.equal(obj.getFromPath('child.missing.x'), undefined);
    });
});

describe('ComputedProps dependencies', () => {
    const makeChain = () => {
        const counts = { b: 0, c: 0, d: 0 };
        const obj = make({
            a: 1,
            b: function () {
                counts.b += 1;
                return this.get('a') + 1;
            }.property('a'),
            c: function () {
                counts.c += 1;
                return this.get('b') * 10;
            }.property('b'),
            // Depends on a both directly and via c.
            d: function () {
                counts.d += 1;
                return [this.get('a'), this.get('c')];
            }.property('a', 'c'),
            unrelated: function () {
                return {};
            }.property('x'),
        });
        return { obj, counts };
    };

    test('changing a key invalidates direct and transitive dependents', () => {
        const { obj, counts } = makeChain();
        assert.deepEqual(obj.get('d'), [1, 20]);
        const unrelated = obj.get('unrelated');
        obj.set('a', 2);
        assert.deepEqual(obj.get('d'), [2, 30]);
        assert.equal(obj.get('c'), 30);
        assert.deepEqual(counts, { b: 2, c: 2, d: 2 });
        assert.equal(obj.get('unrelated'), unrelated, 'not invalidated');
    });

    test('propertiesDependentOnKey lists every dependent once', () => {
        const { obj } = makeChain();
        assert.deepEqual(obj.propertiesDependentOnKey('a').sort(), [
            'b',
            'c',
            'd',
        ]);
        assert.deepEqual(obj.propertiesDependentOnKey('c'), ['d']);
        assert.deepEqual(obj.propertiesDependentOnKey('d'), []);
        assert.equal(
            obj.propertiesDependentOnKey('a'),
            obj.propertiesDependentOnKey('a'),
            'memoised',
        );
    });

    test('direct writes leave a stale cache until propertyDidChange', () => {
        const { obj } = makeChain();
        assert.equal(obj.get('b'), 2);
        obj.a = 5;
        assert.equal(obj.get('b'), 2);
        obj.propertyDidChange('a');
        assert.equal(obj.get('b'), 6);
    });

    test('computedPropertyDidChange clears or replaces the cache', () => {
        const { obj, counts } = makeChain();
        obj.get('c');
        obj.computedPropertyDidChange('b');
        obj.get('c');
        assert.equal(counts.b, 2, 'b recomputed');
        assert.equal(counts.c, 2, 'and its dependent c');

        obj.computedPropertyDidChange('b', 100);
        assert.equal(obj.get('b'), 100, 'new value cached without computing');
        assert.equal(obj.get('c'), 1000);
        assert.equal(counts.b, 2);
    });
});

describe('ComputedProps on classes', () => {
    const Base = Class({
        Name: 'Base',
        Extends: Obj,
        a: 1,
        b: 1,
        value: function () {
            return { a: this.get('a') };
        }.property('a'),
    });
    const Sub = Class({
        Name: 'Sub',
        Extends: Base,
        value: function () {
            return { b: this.get('b') };
        }.property('b'),
    });

    test('each instance has its own cache', () => {
        const one = new Base();
        const two = new Base({ a: 2 });
        assert.deepEqual(one.get('value'), { a: 1 });
        assert.deepEqual(two.get('value'), { a: 2 });
        one.set('a', 3);
        assert.deepEqual(one.get('value'), { a: 3 });
        assert.deepEqual(two.get('value'), { a: 2 });
    });

    test('overriding a computed property replaces its dependencies', () => {
        const sub = new Sub();
        const subValue = sub.get('value');
        sub.set('a', 2);
        assert.equal(sub.get('value'), subValue, 'no longer depends on a');
        sub.set('b', 2);
        assert.deepEqual(sub.get('value'), { b: 2 });

        // The parent class is unaffected.
        const base = new Base();
        const baseValue = base.get('value');
        base.set('b', 2);
        assert.equal(base.get('value'), baseValue);
        base.set('a', 2);
        assert.deepEqual(base.get('value'), { a: 2 });
    });

    test('dependencies declared in an instance mixin are honoured', () => {
        const obj = new Obj({
            x: 1,
            y: function () {
                return this.get('x') + 1;
            }.property('x'),
        });
        assert.equal(obj.get('y'), 2);
        obj.set('x', 5);
        assert.equal(obj.get('y'), 6);
    });
});
