import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import {
    bind,
    Binding,
    bindTwoWay,
    Class,
    flush,
    meta,
    Obj,
    RunLoop,
} from './helpers.mjs';

afterEach(() => RunLoop.eraseAllQueues());

const Mirror = Class({
    Name: 'Mirror',
    Extends: Obj,
    value: bind('source.value'),
});

describe('BoundProps', () => {
    test('a bound property has its value straight after construction', () => {
        const source = new Obj({ value: 'a' });
        const mirror = new Mirror({ source });
        assert.equal(mirror.get('value'), 'a');
        source.set('value', 'b');
        flush();
        assert.equal(mirror.get('value'), 'b');
    });

    test('each instance gets its own copy of an inherited binding', () => {
        const one = new Mirror({ source: new Obj({ value: 1 }) });
        const two = new Mirror({ source: new Obj({ value: 2 }) });
        const bindingOne = meta(one).bindings.value;
        const bindingTwo = meta(two).bindings.value;
        assert.notEqual(bindingOne, bindingTwo);
        assert.equal(bindingOne.toObject, one);
        assert.equal(bindingTwo.toObject, two);
        assert.equal(Mirror.prototype.value.isConnected, false);
        assert.deepEqual([one.get('value'), two.get('value')], [1, 2]);
    });

    test('an undefined initial value leaves the property undefined', () => {
        const mirror = new Mirror({ source: new Obj({}) });
        assert.equal(mirror.get('value'), undefined);
        assert.ok(!(mirror.value instanceof Binding));
    });

    test('overriding a bound property with a plain value drops the binding', () => {
        const Plain = Class({
            Name: 'Plain',
            Extends: Mirror,
            value: 'fixed',
        });
        const source = new Obj({ value: 'a' });
        const plain = new Plain({ source });
        assert.equal(plain.get('value'), 'fixed');
        assert.equal(source.hasObservers(), false);
    });

    test('bindings between properties of one object sync in any order', () => {
        const source = new Obj({ value: 'v' });
        // `b` connects before `a` has its value.
        const Chain = Class({
            Name: 'Chain',
            Extends: Obj,
            b: bind('a'),
            a: bind(source, 'value'),
        });
        const chain = new Chain();
        assert.equal(chain.get('a'), 'v');
        assert.equal(chain.get('b'), 'v');
    });

    test('destroy disconnects all bindings', () => {
        const source = new Obj({ value: 1 });
        const mirror = new Mirror({ source, other: bindTwoWay(source, 'x') });
        mirror.destroy();
        assert.equal(source.hasObservers(), false);
        source.set('value', 2);
        flush();
        assert.equal(mirror.get('value'), 1);
    });

    test('suspendBindings defers syncs until resumeBindings', () => {
        const source = new Obj({ value: 1 });
        const mirror = new Mirror({ source });
        mirror.suspendBindings();
        source.set('value', 2);
        flush();
        assert.equal(mirror.get('value'), 1);
        mirror.resumeBindings();
        assert.equal(mirror.get('value'), 2);
    });

    test('registered bindings are suspended and destroyed with the object', () => {
        const source = new Obj({ value: 1 });
        const owner = new Obj({ copy: null });
        const binding = bind(source, 'value').to(owner, 'copy').connect();
        owner.registerBinding(binding);

        owner.suspendBindings();
        assert.equal(binding.isSuspended, true);
        owner.resumeBindings();

        owner.destroy();
        assert.equal(binding.isConnected, true, 'destroyed bindings stay so');
        assert.equal(source.hasObservers(), false);
    });

    test('deregistered bindings are left alone', () => {
        const source = new Obj({ value: 1 });
        const owner = new Obj({ copy: null });
        const binding = bind(source, 'value').to(owner, 'copy').connect();
        owner.registerBinding(binding);
        owner.deregisterBinding(binding);
        assert.equal(meta(owner).inits.Bindings, 0);
        owner.suspendBindings();
        assert.equal(binding.isSuspended, false);
        owner.destroy();
        source.set('value', 2);
        flush();
        assert.equal(owner.get('copy'), 2);
        binding.destroy();
    });

    test('deregistering an unknown binding is harmless', () => {
        const owner = new Obj();
        owner.deregisterBinding(new Binding());
        assert.equal(meta(owner).inits.Bindings, undefined);
    });
});
