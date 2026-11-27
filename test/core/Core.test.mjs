import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    Class,
    classes,
    clone,
    defineMethods,
    guid,
    isDestroyed,
    isEqual,
    merge,
    meta,
    mixin,
    OBJECT_DESTROYED,
    OBJECT_INITIALISED,
} from '../../source/core/Core.js';

describe('meta', () => {
    test('creates metadata once and stores it on the object', () => {
        const object = {};
        const metadata = meta(object);
        assert.equal(metadata.object, object);
        assert.equal(object.__meta__, metadata);
        assert.equal(meta(object), metadata);
        assert.equal(metadata.depth, 0);
        assert.equal(metadata.changed, null);
    });

    test('an object inheriting metadata gets its own copy-on-write view', () => {
        const parent = {};
        const parentMeta = meta(parent);
        const observer = { object: null, method: 'onX' };
        parentMeta.addObserver('x', observer);
        parentMeta.cache.y = 10;
        parentMeta.depth = 3;

        const child = Object.create(parent);
        const childMeta = meta(child);
        assert.notEqual(childMeta, parentMeta);
        assert.equal(childMeta.object, child);
        assert.equal(meta(child), childMeta);
        // Cache and change-tracking state are never shared.
        assert.deepEqual(childMeta.cache, {});
        assert.equal(childMeta.depth, 0);
        // Observers are inherited...
        assert.ok(childMeta.hasObserver('x', observer));

        // ...but adding one on the child does not affect the parent.
        const other = { object: null, method: 'onOther' };
        childMeta.addObserver('x', other);
        assert.ok(childMeta.hasObserver('x', other));
        assert.ok(!parentMeta.hasObserver('x', other));
        assert.equal(parentMeta.observers.x.length, 1);
    });
});

describe('Metadata observers', () => {
    test('object observers are matched by object, method and path', () => {
        const metadata = meta({});
        const target = {};
        metadata.addObserver('x', { object: target, method: 'm' });
        assert.ok(metadata.hasObserver('x', { object: target, method: 'm' }));
        assert.ok(!metadata.hasObserver('x', { object: {}, method: 'm' }));
        assert.ok(!metadata.hasObserver('x', { object: target, method: 'n' }));
        assert.ok(
            !metadata.hasObserver('x', {
                object: target,
                method: 'm',
                path: 'a.b',
            }),
        );
        assert.ok(!metadata.hasObserver('y', { object: target, method: 'm' }));
    });

    test('function observers are matched by identity', () => {
        const metadata = meta({});
        const fn = () => {};
        metadata.addObserver('x', fn);
        assert.ok(metadata.hasObserver('x', fn));
        assert.ok(!metadata.hasObserver('x', () => {}));
    });

    test('removeObserver removes matching observers and nulls an empty list', () => {
        const metadata = meta({});
        const a = { object: null, method: 'a' };
        const b = { object: null, method: 'b' };
        metadata.addObserver('x', a).addObserver('x', b);
        metadata.removeObserver('x', { object: null, method: 'a' });
        assert.ok(!metadata.hasObserver('x', a));
        assert.ok(metadata.hasObserver('x', b));
        metadata.removeObserver('x', b);
        assert.equal(metadata.observers.x, null);
        // Removing from an unobserved key is harmless.
        metadata.removeObserver('nothing', a);
    });

    test('removing an inherited observer on a child leaves the parent alone', () => {
        const parent = {};
        const observer = { object: null, method: 'a' };
        meta(parent).addObserver('x', observer);
        const child = Object.create(parent);
        meta(child).removeObserver('x', observer);
        assert.ok(!meta(child).hasObserver('x', observer));
        assert.ok(meta(parent).hasObserver('x', observer));
    });
});

describe('isDestroyed', () => {
    test('reflects the lifestage in the metadata', () => {
        const object = {};
        assert.equal(isDestroyed(object), false);
        meta(object).lifestage = OBJECT_INITIALISED;
        assert.equal(isDestroyed(object), false);
        meta(object).lifestage = OBJECT_DESTROYED;
        assert.equal(isDestroyed(object), true);
    });
});

describe('guid', () => {
    test('encodes primitives by value', () => {
        assert.equal(guid(null), 'null');
        assert.equal(guid(undefined), 'undefined');
        assert.equal(guid(true), 'true');
        assert.equal(guid(false), 'false');
        assert.equal(guid(35), 'num:z');
        assert.equal(guid('abc'), 'str:abc');
        assert.notEqual(guid(1), guid('1'));
    });

    test('encodes dates by timestamp', () => {
        assert.equal(guid(new Date(1000)), 'date:1000');
        assert.equal(guid(new Date(1000)), guid(new Date(1000)));
    });

    test('gives each object a stable, unique id', () => {
        const a = {};
        const b = {};
        const fn = () => {};
        assert.equal(guid(a), guid(a));
        assert.notEqual(guid(a), guid(b));
        assert.notEqual(guid(a), guid(fn));
        assert.match(guid(a), /^id:/);
    });

    test('honours an explicit __guid__', () => {
        assert.equal(guid({ __guid__: 'custom' }), 'custom');
    });
});

describe('mixin', () => {
    test('copies properties onto the object and returns it', () => {
        const object = { a: 1 };
        assert.equal(mixin(object, { a: 2, b: 3 }), object);
        assert.deepEqual(object, { a: 2, b: 3 });
        assert.equal(mixin(object, null), object);
    });

    test('doNotOverwrite keeps existing own properties only', () => {
        const proto = { inherited: 'proto' };
        const object = Object.create(proto);
        object.own = 'own';
        mixin(object, { own: 'new', inherited: 'new', fresh: 'new' }, true);
        assert.equal(object.own, 'own');
        assert.equal(object.inherited, 'new');
        assert.equal(object.fresh, 'new');
    });

    test('never copies __meta__', () => {
        const source = {};
        meta(source);
        const object = {};
        mixin(object, source);
        assert.equal(object.__meta__, undefined);
    });

    test('calls setup on new special properties and teardown on replaced ones', () => {
        const calls = [];
        const special = (name) => ({
            __setupProperty__(metadata, key, object) {
                calls.push(['setup', name, key, metadata.object === object]);
            },
            __teardownProperty__(metadata, key, object) {
                calls.push(['teardown', name, key, metadata.object === object]);
            },
        });
        const object = {};
        mixin(object, { x: special('first'), y: 1 });
        mixin(object, { x: special('second') });
        mixin(object, { x: 'plain' });
        assert.deepEqual(calls, [
            ['setup', 'first', 'x', true],
            ['teardown', 'first', 'x', true],
            ['setup', 'second', 'x', true],
            ['teardown', 'second', 'x', true],
        ]);
        assert.equal(object.x, 'plain');
    });
});

describe('defineMethods', () => {
    test('adds callable, overridable methods that for...in skips', () => {
        const proto = {};
        assert.equal(defineMethods(proto, { double: (x) => x * 2 }), proto);
        const object = Object.create(proto);
        assert.equal(object.double(2), 4);
        assert.deepEqual(Object.keys(proto), []);
        const keys = [];
        for (const key in object) {
            keys.push(key);
        }
        assert.deepEqual(keys, []);
        object.double = () => 'own';
        assert.equal(object.double(), 'own');
    });
});

describe('merge', () => {
    test('recursively merges nested objects', () => {
        const base = { a: { b: 1, c: 2 }, d: 3 };
        const result = merge(base, { a: { c: 20, e: 5 }, f: 6 });
        assert.equal(result, base);
        assert.deepEqual(base, { a: { b: 1, c: 20, e: 5 }, d: 3, f: 6 });
    });

    test('replaces rather than merges when either side is not an object', () => {
        const nested = { x: 1 };
        const base = { a: 1, b: { y: 2 }, c: null };
        merge(base, { a: { x: 1 }, b: 'str', c: nested });
        assert.deepEqual(base, { a: { x: 1 }, b: 'str', c: { x: 1 } });
        assert.equal(base.c, nested);
    });

    test('ignores inherited properties of extras', () => {
        const extras = Object.create({ inherited: 1 });
        extras.own = 2;
        assert.deepEqual(merge({}, extras), { own: 2 });
    });

    test('does not merge into an object only inherited by base', () => {
        const shared = { x: 1 };
        const base = Object.create({ shared });
        merge(base, { shared: { y: 2 } });
        assert.deepEqual(shared, { x: 1 });
        assert.deepEqual(base.shared, { y: 2 });
    });
});

const testClone = (cloneFn) => {
    test('deep-copies arrays, objects and dates', () => {
        const date = new Date(12345);
        const value = { a: [1, { b: 2 }], c: date, d: null, e: 'str' };
        const copy = cloneFn(value);
        assert.deepEqual(copy, value);
        assert.notEqual(copy, value);
        assert.notEqual(copy.a, value.a);
        assert.notEqual(copy.a[1], value.a[1]);
        assert.notEqual(copy.c, date);
        assert.equal(+copy.c, 12345);
        assert.ok(copy.c instanceof Date);
    });

    test('returns primitives as they are', () => {
        assert.equal(cloneFn(5), 5);
        assert.equal(cloneFn('x'), 'x');
        assert.equal(cloneFn(null), null);
        assert.equal(cloneFn(undefined), undefined);
    });
};

describe('clone', () => {
    testClone(clone);
});

describe('clone without structuredClone', async () => {
    const native = globalThis.structuredClone;
    delete globalThis.structuredClone;
    const { clone: fallbackClone } =
        await import('../../source/core/Core.js?no-structured-clone');
    globalThis.structuredClone = native;

    test('uses its own implementation', () => {
        assert.notEqual(fallbackClone, native);
    });
    testClone(fallbackClone);
});

describe('isEqual', () => {
    test('compares primitives by identity', () => {
        assert.ok(isEqual(1, 1));
        assert.ok(isEqual('a', 'a'));
        assert.ok(isEqual(null, null));
        assert.ok(!isEqual(1, '1'));
        assert.ok(!isEqual(null, undefined));
        assert.ok(!isEqual(0, null));
    });

    test('compares arrays element-wise, including length', () => {
        assert.ok(isEqual([1, [2, 3]], [1, [2, 3]]));
        assert.ok(!isEqual([1, 2], [1, 2, 3]));
        assert.ok(!isEqual([1, 2], [2, 1]));
        assert.ok(!isEqual([], {}));
        assert.ok(!isEqual({}, []));
    });

    test('compares plain objects by keys in both directions', () => {
        assert.ok(isEqual({ a: 1, b: { c: [1] } }, { b: { c: [1] }, a: 1 }));
        assert.ok(!isEqual({ a: 1 }, { a: 1, b: 2 }));
        assert.ok(!isEqual({ a: 1, b: 2 }, { a: 1 }));
        assert.ok(!isEqual({ a: 1 }, { a: 2 }));
    });

    test('compares dates by time', () => {
        assert.ok(isEqual(new Date(5), new Date(5)));
        assert.ok(!isEqual(new Date(5), new Date(6)));
    });

    test('defers to a static isEqual on the constructor', () => {
        class Point {
            constructor(x) {
                this.x = x;
            }
            static isEqual(a, b) {
                return a.x === b.x;
            }
        }
        assert.ok(isEqual(new Point(1), new Point(1)));
        assert.ok(!isEqual(new Point(1), new Point(2)));
    });

    test('other class instances are only equal if identical', () => {
        class Thing {}
        const thing = new Thing();
        assert.ok(isEqual(thing, thing));
        assert.ok(!isEqual(new Thing(), new Thing()));
        assert.ok(!isEqual(new Thing(), {}));
    });
});

describe('Class', () => {
    // Class parents must be callable (like O.Object), so not ES classes.
    const Base = function (value) {
        this.value = value;
    };
    Base.prototype.describe = function () {
        return `base:${this.value}`;
    };

    test('builds a named constructor whose prototype inherits from Extends', () => {
        const Child = Class({
            Name: 'TestChild',
            Extends: Base,
            init: function (value) {
                Child.parent.constructor.call(this, value * 2);
            },
            extra() {
                return 'extra';
            },
            constant: 42,
        });
        const instance = new Child(5);
        assert.equal(Child.name, 'TestChild');
        assert.equal(Child.parent, Base.prototype);
        assert.equal(classes.TestChild, Child);
        assert.ok(instance instanceof Child);
        assert.ok(instance instanceof Base);
        assert.equal(instance.constructor, Child);
        assert.equal(instance.value, 10);
        assert.equal(instance.describe(), 'base:10');
        assert.equal(instance.extra(), 'extra');
        assert.equal(Child.prototype.constant, 42);
        // Special keys are consumed rather than put on the prototype.
        assert.ok(!('Name' in Child.prototype));
        assert.ok(!('Extends' in Child.prototype));
    });

    test('without init, the constructor calls the parent with all arguments', () => {
        const Args = function (...args) {
            this.args = args;
        };
        const Child = Class({ Name: 'TestNoInit', Extends: Args });
        assert.deepEqual(new Child(1, 2, 3).args, [1, 2, 3]);
    });

    test('Mixin accepts an object or array; own params take precedence', () => {
        const A = { a: 'A', shared: 'A' };
        const B = { b: 'B', shared: 'B' };
        const Single = Class({ Name: 'TestSingle', Extends: Base, Mixin: A });
        assert.equal(Single.prototype.a, 'A');

        const Multi = Class({
            Name: 'TestMulti',
            Extends: Base,
            Mixin: [A, B],
            own: 'own',
        });
        assert.equal(Multi.prototype.a, 'A');
        assert.equal(Multi.prototype.b, 'B');
        assert.equal(Multi.prototype.shared, 'B');
        assert.ok(!('Mixin' in Multi.prototype));

        const Override = Class({
            Name: 'TestOverride',
            Extends: Base,
            Mixin: A,
            shared: 'own',
        });
        assert.equal(Override.prototype.shared, 'own');
    });

    test('classes can extend classes made with Class', () => {
        const Middle = Class({
            Name: 'TestMiddle',
            Extends: Base,
            describe() {
                return 'middle:' + Middle.parent.describe.call(this);
            },
        });
        const Leaf = Class({ Name: 'TestLeaf', Extends: Middle });
        const leaf = new Leaf(7);
        assert.ok(leaf instanceof Middle);
        assert.equal(leaf.describe(), 'middle:base:7');
    });
});
