import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { bindTwoWay, Class, flush, Obj } from './helpers.mjs';

const recorder = () => {
    const calls = [];
    return {
        calls,
        changed(object, key, oldValue, newValue) {
            calls.push([key, oldValue, newValue]);
        },
        any(object, changed) {
            calls.push(Object.keys(changed).sort());
        },
    };
};

describe('ObservableProps key observers', () => {
    test('observers get (object, key, old, new) on a real change', () => {
        const obj = new Obj({ a: 1 });
        const seen = [];
        const observer = {
            changed(...args) {
                seen.push(args);
            },
        };
        obj.addObserverForKey('a', observer, 'changed');
        obj.set('a', 1);
        obj.set('a', 2);
        assert.deepEqual(seen, [[obj, 'a', 1, 2]]);
    });

    test('removeObserverForKey stops notifications', () => {
        const obj = new Obj({ a: 1 });
        const rec = recorder();
        obj.addObserverForKey('a', rec, 'changed');
        obj.removeObserverForKey('a', rec, 'changed');
        obj.set('a', 2);
        assert.deepEqual(rec.calls, []);
    });

    test('observers are called in the order they were added', () => {
        const obj = new Obj({ a: 1 });
        const order = [];
        obj.addObserverForKey('a', { m: () => order.push(1) }, 'm');
        obj.addObserverForKey('a', { m: () => order.push(2) }, 'm');
        obj.set('a', 2);
        assert.deepEqual(order, [1, 2]);
    });

    test('an observer removed during notification is still called this time', () => {
        const obj = new Obj({ a: 1 });
        const order = [];
        const second = { m: () => order.push('second') };
        const first = {
            m() {
                order.push('first');
                obj.removeObserverForKey('a', second, 'm');
            },
        };
        obj.addObserverForKey('a', first, 'm');
        obj.addObserverForKey('a', second, 'm');
        obj.set('a', 2);
        obj.set('a', 3);
        assert.deepEqual(order, ['first', 'second', 'first']);
    });

    test('observers of a computed property hear when a dependency changes', () => {
        const obj = new Obj({
            a: 1,
            b: function () {
                return this.get('a') * 2;
            }.property('a'),
            c: function () {
                return this.get('b') + 1;
            }.property('b'),
        });
        const rec = recorder();
        obj.addObserverForKey('b', rec, 'changed');
        obj.addObserverForKey('c', rec, 'changed');
        obj.get('b');
        obj.set('a', 5);
        // Old value is the cached one, if computed; new value isn't computed.
        assert.deepEqual(
            rec.calls.sort((x, y) => (x[0] < y[0] ? -1 : 1)),
            [
                ['b', 2, undefined],
                ['c', undefined, undefined],
            ],
        );
        assert.equal(obj.get('c'), 11);
    });
});

describe('ObservableProps batching', () => {
    test('changes between begin/end notify once per key at the end', () => {
        const obj = new Obj({ a: 1, b: 1 });
        const rec = recorder();
        obj.addObserverForKey('a', rec, 'changed');
        obj.addObserverForKey('b', rec, 'changed');
        obj.beginPropertyChanges();
        obj.set('a', 2).set('a', 3).set('b', 2);
        assert.deepEqual(rec.calls, []);
        obj.endPropertyChanges();
        assert.deepEqual(rec.calls, [
            ['a', 1, 3],
            ['b', 1, 2],
        ]);
    });

    test('nested batches only notify at the outermost end', () => {
        const obj = new Obj({ a: 1 });
        const rec = recorder();
        obj.addObserverForKey('a', rec, 'changed');
        obj.beginPropertyChanges();
        obj.beginPropertyChanges();
        obj.set('a', 2);
        obj.endPropertyChanges();
        assert.deepEqual(rec.calls, []);
        obj.endPropertyChanges();
        assert.deepEqual(rec.calls, [['a', 1, 2]]);
    });

    test('a computed property changing twice in a batch notifies once', () => {
        const obj = new Obj({
            a: 1,
            b: 1,
            sum: function () {
                return this.get('a') + this.get('b');
            }.property('a', 'b'),
        });
        const rec = recorder();
        obj.addObserverForKey('sum', rec, 'changed');
        obj.get('sum');
        obj.beginPropertyChanges().set('a', 2).set('b', 2).endPropertyChanges();
        assert.deepEqual(rec.calls, [['sum', 2, undefined]]);
    });

    test('changes made by observers during end are delivered too', () => {
        const obj = new Obj({ a: 1, b: 1 });
        const rec = recorder();
        obj.addObserverForKey('a', { m: () => obj.set('b', 99) }, 'm');
        obj.addObserverForKey('b', rec, 'changed');
        obj.beginPropertyChanges().set('a', 2).endPropertyChanges();
        assert.deepEqual(rec.calls, [['b', 1, 99]]);
    });
});

describe('ObservableProps generic observers', () => {
    test('"*" observers get the map of changed keys', () => {
        const obj = new Obj({ a: 1, b: 1 });
        const rec = recorder();
        obj.addObserverForKey('*', rec, 'any');
        obj.set('a', 2);
        obj.beginPropertyChanges().set('a', 3).set('b', 2).endPropertyChanges();
        assert.deepEqual(rec.calls, [['a'], ['a', 'b']]);
    });

    test('the changed map includes dependent computed properties', () => {
        const obj = new Obj({
            a: 1,
            b: function () {
                return this.get('a');
            }.property('a'),
        });
        let changed;
        obj.addObserverForKey('*', { m: (o, c) => (changed = c) }, 'm');
        obj.get('b');
        obj.set('a', 2);
        assert.deepEqual(changed, {
            a: { oldValue: 1, newValue: 2 },
            b: { oldValue: 1 },
        });
    });
});

describe('ObservableProps path observers', () => {
    const makeTree = () => {
        const oldChild = new Obj({ name: 'old' });
        const newChild = new Obj({ name: 'new' });
        const root = new Obj({ child: oldChild });
        return { root, oldChild, newChild };
    };

    test('a change at the end of the path notifies with path values', () => {
        const { root, oldChild } = makeTree();
        const seen = [];
        const observer = { m: (...args) => seen.push(args) };
        root.addObserverForPath('child.name', observer, 'm');
        oldChild.set('name', 'renamed');
        assert.deepEqual(seen, [[oldChild, 'name', 'old', 'renamed']]);
    });

    test('replacing an intermediate object moves the observer across', () => {
        const { root, oldChild, newChild } = makeTree();
        const seen = [];
        const observer = { m: (...args) => seen.push(args) };
        root.addObserverForPath('child.name', observer, 'm');
        root.set('child', newChild);
        assert.deepEqual(seen, [[root, 'child', 'old', 'new']]);

        seen.length = 0;
        oldChild.set('name', 'ignored');
        assert.deepEqual(seen, [], 'old child no longer observed');
        newChild.set('name', 'newer');
        assert.deepEqual(seen, [[newChild, 'name', 'new', 'newer']]);
    });

    test('the path may pass through null', () => {
        const { root, newChild } = makeTree();
        const seen = [];
        const observer = { m: (...args) => seen.push(args.slice(1)) };
        root.addObserverForPath('child.name', observer, 'm');
        root.set('child', null);
        root.set('child', newChild);
        assert.deepEqual(seen, [
            ['child', 'old', null],
            ['child', null, 'new'],
        ]);
    });

    test('path observers work through a computed intermediate', () => {
        const child = new Obj({ name: 'x' });
        const root = new Obj({
            source: child,
            child: function () {
                return this.get('source');
            }.property('source'),
        });
        const seen = [];
        root.addObserverForPath(
            'child.name',
            { m: (o, key, oldV, newV) => seen.push([key, oldV, newV]) },
            'm',
        );
        root.set('source', new Obj({ name: 'y' }));
        child.set('name', 'ignored');
        assert.deepEqual(seen, [['child', 'x', 'y']]);
    });

    test('removeObserverForPath detaches at every level', () => {
        const { root, oldChild } = makeTree();
        const rec = recorder();
        root.addObserverForPath('child.name', rec, 'changed');
        root.removeObserverForPath('child.name', rec, 'changed');
        oldChild.set('name', 'x');
        root.set('child', new Obj({ name: 'y' }));
        assert.deepEqual(rec.calls, []);
        assert.equal(oldChild.hasObservers(), false);
    });

    test('three-level paths re-observe when the middle changes', () => {
        const leaf = new Obj({ value: 1 });
        const middle = new Obj({ leaf });
        const root = new Obj({ middle });
        const rec = recorder();
        root.addObserverForPath('middle.leaf.value', rec, 'changed');
        const newLeaf = new Obj({ value: 2 });
        middle.set('leaf', newLeaf);
        leaf.set('value', 100);
        newLeaf.set('value', 3);
        assert.deepEqual(rec.calls, [
            ['leaf', 1, 2],
            ['value', 2, 3],
        ]);
    });
});

describe('ObservableProps#hasObservers', () => {
    test('reflects observers from other objects', () => {
        const obj = new Obj({ a: 1 });
        assert.equal(obj.hasObservers(), false);
        const rec = recorder();
        obj.addObserverForKey('a', rec, 'changed');
        assert.equal(obj.hasObservers(), true);
        obj.removeObserverForKey('a', rec, 'changed');
        assert.equal(obj.hasObservers(), false);
    });

    test('ignores self-observers and the object’s own bindings', () => {
        const source = new Obj({ value: 1 });
        const Thing = Class({
            Name: 'Thing',
            Extends: Obj,
            a: 1,
            onA: function () {}.observes('a'),
        });
        const thing = new Thing({ mirrored: bindTwoWay(source, 'value') });
        flush();
        assert.equal(thing.get('mirrored'), 1);
        assert.equal(thing.hasObservers(), false);
        // But the source is observed by thing's binding.
        assert.equal(source.hasObservers(), true);
    });
});
