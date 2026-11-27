import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import {
    bind,
    Binding,
    bindTwoWay,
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

const connect = (from, fromPath, to, toPath, mixin) =>
    new Binding(mixin).from(from, fromPath).to(to, toPath).connect();

describe('Binding one-way', () => {
    test('syncs the initial value immediately on connect', () => {
        const source = new Obj({ value: 'a' });
        const target = new Obj({ copy: null });
        const binding = connect(source, 'value', target, 'copy');
        assert.equal(target.get('copy'), 'a');
        assert.equal(binding.isConnected, true);
        assert.equal(binding.isNotInSync, false);
    });

    test('later changes sync when the bindings queue flushes', () => {
        const source = new Obj({ value: 'a' });
        const target = new Obj({ copy: null });
        connect(source, 'value', target, 'copy');
        source.set('value', 'b');
        assert.equal(target.get('copy'), 'a', 'not yet');
        flush();
        assert.equal(target.get('copy'), 'b');
    });

    test('several changes before a flush sync once with the latest', () => {
        const source = new Obj({ value: 1 });
        const target = new Obj({ copy: null });
        const sets = [];
        target.addObserverForKey(
            'copy',
            { m: (o, k, oldV, newV) => sets.push(newV) },
            'm',
        );
        connect(source, 'value', target, 'copy');
        source.set('value', 2).set('value', 3).set('value', 4);
        flush();
        assert.deepEqual(sets, [1, 4]);
    });

    test('changes to the target are not propagated back', () => {
        const source = new Obj({ value: 'a' });
        const target = new Obj({ copy: null });
        connect(source, 'value', target, 'copy');
        target.set('copy', 'changed');
        flush();
        assert.equal(source.get('value'), 'a');
    });

    test('accepts from(path, root) and to(path, root) argument order', () => {
        const source = new Obj({ value: 'a' });
        const target = new Obj({ copy: null });
        new Binding().from('value', source).to('copy', target).connect();
        assert.equal(target.get('copy'), 'a');
    });

    test('either root defaults to the other', () => {
        const obj = new Obj({ value: 'a', copy: null });
        new Binding().from('value').to(obj, 'copy').connect();
        assert.equal(obj.get('copy'), 'a');
        const other = new Obj({ value: 'b', copy: null });
        new Binding().from(other, 'value').to('copy').connect();
        assert.equal(other.get('copy'), 'b');
    });

    test('an undefined value is never set on the target', () => {
        const source = new Obj({ value: undefined });
        const target = new Obj({ copy: 'keep' });
        connect(source, 'value', target, 'copy');
        assert.equal(target.get('copy'), 'keep');
        source.set('value', null);
        flush();
        assert.equal(target.get('copy'), null, 'null is synced');
    });

    test('a null queue syncs synchronously on change', () => {
        const source = new Obj({ value: 1 });
        const target = new Obj({ copy: null });
        connect(source, 'value', target, 'copy', { queue: null });
        source.set('value', 2);
        assert.equal(target.get('copy'), 2);
    });

    test('a custom queue is used for syncing', () => {
        const source = new Obj({ value: 1 });
        const target = new Obj({ copy: null });
        connect(source, 'value', target, 'copy', { queue: 'after' });
        source.set('value', 2);
        flush();
        assert.equal(target.get('copy'), 1, 'after waits for a frame');
        runFrame();
        assert.equal(target.get('copy'), 2);
    });

    test('binding to a DOM Element syncs in the render queue', () => {
        class FakeElement extends Element {
            set(key, value) {
                this[key] = value;
            }
        }
        const source = new Obj({ value: 'a' });
        const el = new FakeElement();
        const binding = connect(source, 'value', el, 'textContent');
        assert.equal(binding.queue, 'render');
        assert.equal(el.textContent, 'a');
        source.set('value', 'b');
        flush();
        assert.equal(el.textContent, 'a');
        runFrame();
        assert.equal(el.textContent, 'b');
    });
});

describe('Binding paths', () => {
    test('a dynamic from path follows replaced intermediate objects', () => {
        const oldChild = new Obj({ name: 'old' });
        const root = new Obj({ child: oldChild });
        const target = new Obj({ name: null });
        connect(root, 'child.name', target, 'name');
        assert.equal(target.get('name'), 'old');
        root.set('child', new Obj({ name: 'new' }));
        flush();
        assert.equal(target.get('name'), 'new');
        oldChild.set('name', 'ignored');
        flush();
        assert.equal(target.get('name'), 'new');
    });

    test('a static (*) prefix is resolved only once, at connect', () => {
        const oldChild = new Obj({ name: 'old' });
        const root = new Obj({ child: oldChild });
        const target = new Obj({ name: null });
        const binding = connect(root, 'child*name', target, 'name');
        assert.equal(binding.fromObject, oldChild);
        assert.equal(binding.fromPath, 'name');
        root.set('child', new Obj({ name: 'new' }));
        flush();
        assert.equal(target.get('name'), 'old', 'replacement not seen');
        oldChild.set('name', 'renamed');
        flush();
        assert.equal(target.get('name'), 'renamed');
    });

    test('static and dynamic parts can be combined', () => {
        const leaf = new Obj({ value: 1 });
        const root = { app: new Obj({ settings: new Obj({ leaf }) }) };
        const target = new Obj({ value: null });
        const binding = connect(
            root,
            'app.settings*leaf.value',
            target,
            'value',
        );
        assert.equal(binding.fromPathBeforeKey, 'leaf');
        assert.equal(binding.fromKey, 'value');
        assert.equal(target.get('value'), 1);
        root.app.get('settings').set('leaf', new Obj({ value: 2 }));
        flush();
        assert.equal(target.get('value'), 2);
    });

    test('a to path sets on the object at the end of the path', () => {
        const source = new Obj({ value: 'a' });
        const inner = new Obj({ value: null });
        const target = new Obj({ inner });
        const binding = connect(source, 'value', target, 'inner.value');
        assert.equal(inner.get('value'), 'a');

        target.set('inner', null);
        source.set('value', 'b');
        assert.equal(binding.sync(true), false, 'nothing to sync to');
    });

    test('a numeric to key uses setObjectAt', () => {
        const source = new Obj({ value: 'x' });
        const array = ['a', 'b', 'c'];
        connect(source, 'value', array, '1');
        assert.deepEqual(array, ['a', 'x', 'c']);
    });

    test('connection is delayed until missing objects exist', () => {
        const root = {};
        const target = new Obj({ value: null });
        const binding = connect(root, 'later*value', target, 'value');
        assert.equal(binding.isConnected, false);
        root.later = new Obj({ value: 'arrived' });
        flush();
        assert.equal(binding.isConnected, true);
        assert.equal(target.get('value'), 'arrived');
    });

    test('a from object still missing after the delay is an error', () => {
        const target = new Obj({ value: null });
        const binding = connect({}, 'never*value', target, 'value');
        flush();
        assert.equal(binding.isConnected, false);
        const [error] = takeErrors();
        assert.ok(error instanceof TypeError);
        assert.match(error.message, /fromPath = value/);
    });
});

describe('Binding two-way', () => {
    test('changes flow in both directions', () => {
        const source = new Obj({ value: 1 });
        const target = new Obj({ value: null });
        connect(source, 'value', target, 'value', { isTwoWay: true });
        assert.equal(target.get('value'), 1);
        target.set('value', 2);
        flush();
        assert.equal(source.get('value'), 2);
        source.set('value', 3);
        flush();
        assert.equal(target.get('value'), 3);
    });

    test('the transform is told the direction', () => {
        const source = new Obj({ cents: 150 });
        const target = new Obj({ dollars: null });
        const directions = [];
        connect(source, 'cents', target, 'dollars', {
            isTwoWay: true,
            transform(value, syncForward) {
                directions.push(syncForward);
                return syncForward ? value / 100 : value * 100;
            },
        });
        assert.equal(target.get('dollars'), 1.5);
        target.set('dollars', 2);
        flush();
        assert.equal(source.get('cents'), 200);
        // Setting the source echoes one forward sync, which settles as the
        // transformed value is unchanged.
        flush();
        assert.deepEqual(directions, [true, false, true]);
        assert.equal(target.get('dollars'), 2);
    });

    test('the latest change wins if both sides change before a sync', () => {
        const source = new Obj({ value: 1 });
        const target = new Obj({ value: null });
        connect(source, 'value', target, 'value', { isTwoWay: true });
        source.set('value', 'from');
        target.set('value', 'to');
        flush();
        assert.equal(source.get('value'), 'to');
        assert.equal(target.get('value'), 'to');
    });
});

describe('Binding lifecycle', () => {
    test('suspend defers syncing; resume syncs the latest value', () => {
        const source = new Obj({ value: 1 });
        const target = new Obj({ value: null });
        const binding = connect(source, 'value', target, 'value');
        binding.suspend();
        source.set('value', 2).set('value', 3);
        flush();
        assert.equal(target.get('value'), 1);
        assert.equal(binding.isNotInSync, true);
        binding.resume();
        assert.equal(target.get('value'), 3);
        assert.equal(binding.isSuspended, false);
    });

    test('resume without pending changes does not touch the target', () => {
        const source = new Obj({ value: 1 });
        const target = new Obj({ value: null });
        const binding = connect(source, 'value', target, 'value');
        target.set('value', 'local');
        binding.suspend().resume();
        assert.equal(target.get('value'), 'local');
    });

    test('disconnect stops syncing and connect resyncs', () => {
        const source = new Obj({ value: 1 });
        const target = new Obj({ value: null });
        const binding = connect(source, 'value', target, 'value', {
            isTwoWay: true,
        });
        binding.disconnect();
        assert.equal(binding.isConnected, false);
        assert.equal(source.hasObservers(), false);
        assert.equal(target.hasObservers(), false);
        source.set('value', 2);
        flush();
        assert.equal(target.get('value'), 1);
        binding.connect();
        assert.equal(target.get('value'), 2);
    });

    test('resume does nothing while disconnected', () => {
        const source = new Obj({ value: 1 });
        const target = new Obj({ value: null });
        const binding = connect(source, 'value', target, 'value');
        binding.disconnect();
        source.set('value', 2);
        binding.resume();
        assert.equal(target.get('value'), 1);
        assert.equal(binding.isSuspended, true);
    });

    test('destroy disconnects and prevents a later connect', () => {
        const source = new Obj({ value: 1 });
        const target = new Obj({ value: null });
        const binding = connect(source, 'value', target, 'value');
        binding.destroy();
        assert.equal(source.hasObservers(), false);
        binding.connect();
        source.set('value', 2);
        flush();
        assert.equal(target.get('value'), 1);
        assert.equal(source.hasObservers(), false);
    });

    test('a pending delayed connect is ignored after destroy', () => {
        const root = {};
        const target = new Obj({ value: null });
        const binding = connect(root, 'later*value', target, 'value');
        binding.destroy();
        root.later = new Obj({ value: 'x' });
        flush();
        assert.equal(target.get('value'), null);
        assert.deepEqual(takeErrors(), []);
    });

    test('sync reports whether it did anything; force syncs anyway', () => {
        const source = new Obj({ value: 1 });
        const target = new Obj({ value: null });
        const binding = connect(source, 'value', target, 'value');
        assert.equal(binding.sync(), false, 'already in sync');
        target.set('value', 'local');
        assert.equal(binding.sync(true), true);
        assert.equal(target.get('value'), 1);
    });
});

describe('bind and bindTwoWay', () => {
    test('bind creates an unconnected one-way binding with a transform', () => {
        const source = new Obj({ value: 2 });
        const double = (v) => v * 2;
        const binding = bind(source, 'value', double);
        assert.ok(binding instanceof Binding);
        assert.equal(binding.isConnected, false);
        assert.equal(binding.isTwoWay, false);
        assert.equal(binding.transform, double);
        const target = new Obj({ value: null });
        binding.to(target, 'value').connect();
        assert.equal(target.get('value'), 4);
    });

    test('bind without a transform passes values through', () => {
        const binding = bind('value');
        assert.equal(binding.transform('x'), 'x');
    });

    test('bindTwoWay creates a two-way binding', () => {
        const source = new Obj({ value: 1 });
        const target = new Obj({ value: null });
        bindTwoWay(source, 'value').to(target, 'value').connect();
        target.set('value', 5);
        flush();
        assert.equal(source.get('value'), 5);
    });
});
