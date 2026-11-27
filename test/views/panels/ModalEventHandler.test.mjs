import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { document, makeEvent } from '../helpers.mjs';

const { View } = await import('../../../source/views/View.js');
const { ScrollView } =
    await import('../../../source/views/containers/ScrollView.js');
const { ModalEventHandler } =
    await import('../../../source/views/panels/ModalEventHandler.js');

/*
    A modal view with a child, next to an unrelated view, under a common
    parent. The modal records clickedOutside/keyOutside calls.
*/
const setup = () => {
    const calls = [];
    const parent = new View();
    const modal = new View({
        clickedOutside: (event) => calls.push(['clickedOutside', event.type]),
        keyOutside: (event) => calls.push(['keyOutside', event.type]),
    });
    const inside = new View();
    const outside = new View();
    parent.insertView(modal).insertView(outside);
    modal.insertView(inside);
    const handler = new ModalEventHandler({ view: modal });
    const send = (type, targetView, props) => {
        const event = makeEvent(type, Object.assign({ targetView }, props));
        handler.fire(type, event);
        return event;
    };
    return { calls, modal, inside, outside, handler, send };
};

describe('ModalEventHandler', () => {
    test('may cancel wheel events while registered', () => {
        assert.equal(new ModalEventHandler().mayCancelWheel, true);
    });

    test('inView is true for the view and its descendants only', () => {
        const { handler, modal, inside, outside } = setup();
        assert.equal(handler.inView(modal, { targetView: inside }), true);
        assert.equal(handler.inView(modal, { targetView: modal }), true);
        assert.equal(handler.inView(modal, { targetView: outside }), false);
        assert.equal(handler.inView(modal, { targetView: null }), false);
    });

    test('lets events inside the modal through untouched', () => {
        const { send, inside, calls } = setup();
        for (const type of ['pointerdown', 'click', 'keydown', 'touchstart']) {
            const event = send(type, inside);
            assert.equal(event.propagationStopped, false, type);
            assert.equal(event.defaultPrevented, false, type);
            assert.equal(event.seenByModal, true);
        }
        assert.deepEqual(calls, []);
    });

    test('swallows a click outside without a pointerdown first', () => {
        // E.g. the click that opened the modal.
        const { send, outside, calls } = setup();
        const event = send('click', outside);
        assert.equal(event.propagationStopped, true);
        assert.equal(event.defaultPrevented, true);
        assert.deepEqual(calls, []);
    });

    test('reports a click outside after a pointerdown outside', () => {
        const { send, outside, calls } = setup();
        const down = send('pointerdown', outside, { target: document.body });
        assert.equal(down.propagationStopped, true);
        assert.equal(down.defaultPrevented, false);
        send('pointerup', outside);
        send('click', outside);
        assert.deepEqual(calls, [['clickedOutside', 'click']]);
    });

    test('a tap outside after touching outside counts as a click', () => {
        const { send, outside, calls } = setup();
        const touch = send('touchstart', outside);
        assert.equal(touch.defaultPrevented, true);
        assert.equal(touch.propagationStopped, true);
        send('tap', outside);
        assert.deepEqual(calls, [['clickedOutside', 'tap']]);
    });

    test('pointerdown on an input outside is prevented so it keeps no focus', () => {
        const { send, outside } = setup();
        const input = document.createElement('input');
        const event = send('pointerdown', outside, { target: input });
        assert.equal(event.defaultPrevented, true);
    });

    test('a context menu outside is reported but still propagates', () => {
        const { send, outside, calls } = setup();
        send('pointerdown', outside, { target: document.body });
        const event = send('contextmenu', outside);
        assert.equal(event.propagationStopped, false);
        assert.equal(event.defaultPrevented, true);
        assert.deepEqual(calls, [['clickedOutside', 'contextmenu']]);
    });

    test('scrolling cancels a pending pointerdown', () => {
        const { send, outside, calls, handler } = setup();
        send('pointerdown', outside, { target: document.body });
        handler.fire('scroll', makeEvent('scroll'));
        send('click', outside);
        assert.deepEqual(calls, []);
    });

    test('passes key events outside to keyOutside and stops them', () => {
        const { send, outside, calls } = setup();
        const event = send('keydown', outside);
        assert.equal(event.propagationStopped, true);
        assert.deepEqual(calls, [['keyOutside', 'keydown']]);
    });

    test('ignores events an outer modal handler already saw', () => {
        const { send, outside, calls } = setup();
        const event = send('keydown', outside, { seenByModal: true });
        assert.equal(event.propagationStopped, false);
        assert.deepEqual(calls, []);
    });

    test('cancels wheel outside unless it is within the modal’s scroll view', () => {
        const scrollView = new ScrollView();
        const modal = new View();
        const sibling = new View();
        scrollView.insertView(modal).insertView(sibling);
        const handler = new ModalEventHandler({ view: modal });
        const wheel = (targetView) => {
            const event = makeEvent('wheel', { targetView });
            handler.fire('wheel', event);
            return event;
        };
        assert.equal(wheel(sibling).defaultPrevented, false);
        assert.equal(wheel(new View()).defaultPrevented, true);

        const { send, outside } = setup();
        assert.equal(send('wheel', outside).defaultPrevented, true);
    });
});
