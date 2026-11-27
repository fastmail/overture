import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import {
    LocalStorage,
    localStorage,
    location,
    reset,
    sessionStorage,
} from './helpers.mjs';

beforeEach(reset);

describe('LocalStorage', () => {
    test('set persists JSON under the name-prefixed key', () => {
        const storage = new LocalStorage('prefs');
        storage.set('theme', { dark: true, size: 3 });
        assert.equal(
            localStorage.data.get('prefs.theme'),
            '{"dark":true,"size":3}',
        );
        assert.deepEqual(storage.get('theme'), { dark: true, size: 3 });
    });

    test('a new instance with the same name reads the stored values', () => {
        new LocalStorage('prefs').set('count', 5).set('list', [1, 'a']);
        const reloaded = new LocalStorage('prefs');
        assert.equal(reloaded.get('count'), 5);
        assert.deepEqual(reloaded.get('list'), [1, 'a']);
    });

    test('falsy values round-trip', () => {
        const storage = new LocalStorage('prefs', false, {
            zero: 1,
            no: true,
            empty: 'x',
            nothing: 'x',
        });
        storage.set('zero', 0).set('no', false).set('empty', '');
        storage.set('nothing', null);
        const reloaded = new LocalStorage('prefs', false, {
            zero: 1,
            no: true,
            empty: 'x',
            nothing: 'x',
        });
        assert.equal(reloaded.get('zero'), 0);
        assert.equal(reloaded.get('no'), false);
        assert.equal(reloaded.get('empty'), '');
        assert.equal(reloaded.get('nothing'), null);
    });

    test('falls back to the defaults for keys never stored', () => {
        const storage = new LocalStorage('prefs', false, { theme: 'light' });
        assert.equal(storage.get('theme'), 'light');
        assert.equal(storage.get('unknown'), undefined);
        localStorage.data.set('prefs.theme', '"dark"');
        // The first read is cached on the object.
        assert.equal(storage.get('theme'), 'light');
        assert.equal(new LocalStorage('prefs').get('theme'), 'dark');
    });

    test('instances with different names do not share values', () => {
        new LocalStorage('a').set('key', 1);
        assert.equal(new LocalStorage('b').get('key'), undefined);
    });

    test('sessionOnly uses sessionStorage', () => {
        new LocalStorage('s', true).set('key', 'session');
        assert.equal(sessionStorage.data.get('s.key'), '"session"');
        assert.equal(localStorage.data.size, 0);
    });

    test('on file: URLs nothing is persisted but values still work', () => {
        location.protocol = 'file:';
        const storage = new LocalStorage('prefs', false, { a: 1 });
        storage.set('b', 2);
        assert.equal(localStorage.data.size, 0);
        assert.equal(storage.get('a'), 1);
        assert.equal(storage.get('b'), 2);
    });

    test('set notifies observers', () => {
        const storage = new LocalStorage('prefs');
        const changes = [];
        storage.addObserverForKey(
            'key',
            {
                changed: (object, key, oldValue, newValue) =>
                    changes.push([key, oldValue, newValue]),
            },
            'changed',
        );
        storage.set('key', 'a');
        storage.set('key', 'b');
        assert.deepEqual(changes, [
            ['key', undefined, 'a'],
            ['key', 'a', 'b'],
        ]);
    });

    test('survives storage throwing on read or write', () => {
        localStorage.data.set('prefs.key', '"stored"');
        localStorage.throwOnGet = true;
        localStorage.throwOnSet = true;
        const storage = new LocalStorage('prefs', false, { key: 'default' });
        assert.equal(storage.get('key'), 'default');
        storage.set('other', 1);
        assert.equal(storage.get('other'), 1);
    });

    test(
        'storing undefined does not break later reads',
        {
            todo: 'JSON.stringify(undefined) is stored as the string "undefined", which JSON.parse then throws on',
        },
        () => {
            new LocalStorage('prefs').set('key', undefined);
            const reloaded = new LocalStorage('prefs', false, { key: 'd' });
            assert.doesNotThrow(() => reloaded.get('key'));
        },
    );

    describe('setName', () => {
        test('switches namespace, reloading cached values and notifying changes', () => {
            localStorage.data.set('alice.theme', '"dark"');
            localStorage.data.set('alice.size', '2');
            localStorage.data.set('bob.theme', '"light"');
            localStorage.data.set('bob.size', '2');

            const storage = new LocalStorage('alice');
            assert.equal(storage.get('theme'), 'dark');
            assert.equal(storage.get('size'), 2);

            const changes = [];
            const observer = {
                changed: (object, key, oldValue, newValue) =>
                    changes.push([key, oldValue, newValue]),
            };
            storage.addObserverForKey('theme', observer, 'changed');
            storage.addObserverForKey('size', observer, 'changed');

            assert.equal(storage.setName('bob'), storage);
            assert.equal(storage.get('theme'), 'light');
            assert.equal(storage.get('size'), 2);
            // Only the value that actually differs is reported.
            assert.deepEqual(changes, [['theme', 'dark', 'light']]);

            storage.set('theme', 'blue');
            assert.equal(localStorage.data.get('bob.theme'), '"blue"');
            assert.equal(localStorage.data.get('alice.theme'), '"dark"');
        });
    });
});
