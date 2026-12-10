import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { deliverMessages, window } from './helpers.mjs';

const { WindowController } =
    await import('../../source/application/WindowController.js');
const { isDestroyed } = await import('../../source/core/Core.js');

// Messages between windows, and the initial master check, each take a task.
const settle = deliverMessages;

// Every controller shares the one fake window, so each is given its id by
// presetting window.name, as a browser does for a reloaded tab.
const open = [];
const openWindow = (id, mixin) => {
    window.name = id;
    const controller = new WindowController(mixin);
    open.push(controller);
    return controller;
};

describe('WindowController', () => {
    afterEach(() => {
        for (const controller of open.splice(0)) {
            if (!isDestroyed(controller)) {
                controller.destroy();
            }
        }
        window.name = '';
    });

    test('takes its id from window.name', () => {
        const controller = openWindow('w-1');
        assert.equal(controller.id, 'w-1');
    });

    test('generates a unique id and stores it in window.name', () => {
        window.name = '';
        const a = new WindowController();
        open.push(a);
        assert.ok(a.id);
        assert.equal(window.name, a.id);
    });

    test('a window on its own becomes master', async () => {
        const controller = openWindow('w-1');
        assert.equal(controller.get('isMaster'), false);
        await settle();
        assert.equal(controller.get('isMaster'), true);
    });

    test('of several windows, the one with the lowest id is master', async () => {
        const b = openWindow('b');
        await settle();
        const a = openWindow('a');
        const c = openWindow('c');
        await settle();
        assert.deepEqual(
            [a, b, c].map((controller) => controller.get('isMaster')),
            [true, false, false],
        );
    });

    test('windows learn about each other and their URLs', async () => {
        const a = openWindow('a');
        const b = openWindow('b');
        await settle();
        assert.deepEqual([...a.otherWindows], [['b', location.href]]);
        assert.deepEqual([...b.otherWindows], [['a', location.href]]);
    });

    test('another window takes over when the master goes away', async () => {
        const a = openWindow('a');
        const b = openWindow('b');
        await settle();
        assert.equal(b.get('isMaster'), false);
        a.destroy();
        await settle();
        assert.equal(b.get('isMaster'), true);
        assert.equal(b.otherWindows.size, 0);
    });

    test('broadcasts events to other windows', async () => {
        const a = openWindow('a');
        const b = openWindow('b');
        const received = [];
        b.on('push:update', (event) => received.push([event.wcId, event.n]));
        a.on('push:update', () => received.push('self'));
        a.broadcast('push:update', { n: 7 });
        await settle();
        assert.deepEqual(received, [['a', 7]]);
    });

    test('does not broadcast once destroyed', async () => {
        const a = openWindow('a');
        const b = openWindow('b');
        const received = [];
        b.on('ping:test', () => received.push(true));
        a.destroy();
        a.broadcast('ping:test');
        await settle();
        assert.deepEqual(received, []);
    });

    test('changing the broadcast key moves to the new channel', async () => {
        const a = openWindow('a');
        const b = openWindow('b');
        const c = openWindow('c', { broadcastKey: 'other' });
        await settle();
        assert.deepEqual([...c.otherWindows.keys()], []);

        b.set('broadcastKey', 'other');
        await settle();
        // a hears b leave; c hears b arrive and replies
        assert.deepEqual([...a.otherWindows.keys()], []);
        assert.deepEqual([...b.otherWindows.keys()], ['a', 'c']);
        assert.deepEqual([...c.otherWindows.keys()], ['b']);
        assert.equal(b.get('isMaster'), false, 'still knows about a');
        assert.equal(c.get('isMaster'), false);
    });

    test('tracks window focus', () => {
        const controller = openWindow('w-1');
        assert.equal(controller.get('isFocused'), true);
        window.dispatchEvent(new Event('blur'));
        assert.equal(controller.get('isFocused'), false);
        const focus = new Event('focus');
        window.dispatchEvent(focus);
        assert.equal(controller.get('isFocused'), true);
        assert.equal(controller.get('lastFocusTime'), focus.timeStamp);
    });

    test('says goodbye and tears down when the page is hidden', async () => {
        const a = openWindow('a');
        const b = openWindow('b');
        await settle();
        // Only a's page goes away (all the controllers here share a window)
        a.handleEvent(new Event('pagehide'));
        assert.equal(isDestroyed(a), true);
        await settle();
        assert.equal(b.otherWindows.size, 0);
        assert.equal(b.get('isMaster'), true);
    });
});
