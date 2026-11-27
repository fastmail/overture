import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { dispatched, errors, FakeElement, ownView, wait } from './helpers.mjs';

const { tap, MINIMUM_HOLD_DELAY } = await import('../../source/touch/tap.js');

// body > list > button > label, and body > other
const page = () => {
    const body = new FakeElement('body');
    const list = body.appendChild(new FakeElement('div'));
    const button = list.appendChild(new FakeElement('button'));
    const label = button.appendChild(
        new FakeElement('span', { className: 'tap-target' }),
    );
    const other = body.appendChild(new FakeElement('div'));
    return { body, list, button, label, other };
};

const touch = (identifier, target, clientX = 10, clientY = 10) => ({
    identifier,
    target,
    clientX,
    clientY,
});

const touchEvent = (...changedTouches) => ({
    changedTouches,
    defaultPrevented: false,
    preventDefault() {
        this.defaultPrevented = true;
    },
});

const releaseOver = (element, ...touches) => {
    document.hitTest = () => element;
    const event = touchEvent(...touches);
    tap.end(event);
    return event;
};

const taps = () => dispatched.filter((event) => event.type === 'tap');

afterEach(() => {
    tap.cancel();
    dispatched.length = 0;
    document.hitTest = () => null;
    assert.deepEqual(errors.splice(0), [], 'no handler threw');
});

describe('tap', () => {
    test('a touch that ends where it started is a tap', () => {
        const { label } = page();
        const start = touch(1, label);
        tap.start(touchEvent(start));
        const end = touch(1, label);
        const event = releaseOver(label, end);

        const [tapEvent] = taps();
        assert.equal(tapEvent.target, label);
        assert.equal(tapEvent.touch, end);
        assert.equal(tapEvent.event, event);
        assert.ok(tapEvent.duration >= 0);

        // Cancelling the tap cancels the touch, so no click follows.
        tapEvent.preventDefault();
        assert.equal(event.defaultPrevented, true);
        assert.equal(tapEvent.defaultPrevented, true);
    });

    test('highlights tappable elements while touched', () => {
        const { list, button, label } = page();
        tap.start(touchEvent(touch(1, label)));
        assert.equal(label.classList.contains('tap-active'), true);
        assert.equal(button.classList.contains('tap-active'), true);
        assert.equal(list.classList.contains('tap-active'), false);

        releaseOver(label, touch(1, label));
        assert.equal(label.classList.contains('tap-active'), false);
        assert.equal(button.classList.contains('tap-active'), false);
    });

    test('ending elsewhere taps the nearest common ancestor', () => {
        const { body, label, button, other } = page();
        tap.start(touchEvent(touch(1, label)));
        releaseOver(button, touch(1, label));
        assert.equal(taps()[0].target, button);

        tap.start(touchEvent(touch(2, label)));
        releaseOver(other, touch(2, label));
        assert.equal(taps()[1].target, body);
    });

    test('no tap when the touch ends outside the page', () => {
        const { label } = page();
        const detached = new FakeElement('div');
        tap.start(touchEvent(touch(1, label)));
        releaseOver(detached, touch(1, label));
        tap.start(touchEvent(touch(2, label)));
        releaseOver(null, touch(2, label));
        assert.deepEqual(taps(), []);
    });

    test('ignores impossible end coordinates', () => {
        // Android Chrome sometimes reports them.
        const { label } = page();
        let hitTested = false;
        tap.start(touchEvent(touch(1, label)));
        document.hitTest = () => {
            hitTested = true;
            return label;
        };
        tap.end(touchEvent(touch(1, label, Infinity, 10)));
        tap.start(touchEvent(touch(2, label)));
        tap.end(touchEvent(touch(2, label, 10, -1)));
        assert.equal(hitTested, false);
        assert.deepEqual(taps(), []);
        assert.equal(label.classList.contains('tap-active'), false);
    });

    test('tracks simultaneous touches separately', () => {
        const { label, other } = page();
        tap.start(touchEvent(touch(1, label), touch(2, other)));
        releaseOver(other, touch(2, other));
        assert.deepEqual(
            taps().map((event) => event.target),
            [other],
        );
        releaseOver(label, touch(1, label));
        assert.equal(taps()[1].target, label);
        // An end for a touch it never saw start is ignored.
        releaseOver(label, touch(9, label));
        assert.equal(taps().length, 2);
    });

    test('moving more than 5px in a scroll view cancels the tap', () => {
        const scroller = new FakeElement('div');
        const scrollView = ownView(scroller, { showScrollbarY: true });
        const item = scroller.appendChild(new FakeElement('div'));
        ownView(item, { parentView: scrollView });

        tap.start(touchEvent(touch(1, item, 100, 100)));
        tap.move(touchEvent(touch(1, item, 103, 104)));
        releaseOver(item, touch(1, item, 103, 104));
        assert.equal(taps().length, 1, 'exactly 5px still taps');

        tap.start(touchEvent(touch(2, item, 100, 100)));
        tap.move(touchEvent(touch(2, item, 104, 104)));
        releaseOver(item, touch(2, item, 104, 104));
        assert.equal(taps().length, 1, 'cancelled');
    });

    test('moving outside a scroll view does not cancel the tap', () => {
        const { label } = page();
        tap.start(touchEvent(touch(1, label, 0, 0)));
        tap.move(touchEvent(touch(1, label, 300, 300)));
        releaseOver(label, touch(1, label, 300, 300));
        assert.equal(taps().length, 1);
    });

    test('scrolling cancels every tap', () => {
        const { label, button } = page();
        tap.start(touchEvent(touch(1, label), touch(2, button)));
        tap.scroll();
        releaseOver(label, touch(1, label));
        releaseOver(button, touch(2, button));
        assert.deepEqual(taps(), []);
        assert.equal(button.classList.contains('tap-active'), false);
    });

    test('a touch held still fires a hold event', async () => {
        const { label, other } = page();
        const held = touch(1, label);
        tap.start(touchEvent(held, touch(2, other)));
        releaseOver(other, touch(2, other));
        await wait(MINIMUM_HOLD_DELAY + 30);
        const holds = dispatched.filter((event) => event.type === 'hold');
        assert.deepEqual(
            holds.map((event) => event.touch),
            [held],
            'only for the touch still down',
        );
        assert.equal(holds[0].target, label);
    });

    test('refuses a hold delay that brings back the click delay', () => {
        assert.equal(MINIMUM_HOLD_DELAY, 450);
        assert.throws(() => tap.setHoldDelay(400), /Invalid hold delay/);
        tap.setHoldDelay(600);
        assert.equal(tap._holdDelay, 600);
        tap.setHoldDelay(MINIMUM_HOLD_DELAY);
    });
});
