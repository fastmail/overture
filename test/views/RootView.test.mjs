import assert from 'node:assert/strict';
import { describe, mock, test } from 'node:test';

import { document, makeEvent, window } from './helpers.mjs';

const { RootView } = await import('../../source/views/RootView.js');
const { View } = await import('../../source/views/View.js');
const { AbstractControlView } =
    await import('../../source/views/controls/AbstractControlView.js');

const makeNodeRoot = (mixin) => {
    const node = document.createElement('div');
    document.body.appendChild(node);
    return { node, root: new RootView(node, mixin) };
};

describe('RootView setup', () => {
    test('on a document, uses the body as its layer', () => {
        const root = new RootView(document, { className: 'app' });
        assert.equal(root.get('layer'), document.body);
        assert.equal(document.body.className, 'app');
        assert.equal(root.get('isRendered'), true);
        assert.equal(root.get('isInDocument'), true);
    });

    test('on an element, uses that element and listens for events', () => {
        const { node, root } = makeNodeRoot();
        assert.equal(root.get('layer'), node);
        const types = (target) => target.listeners.map((l) => l.type);
        for (const type of ['click', 'pointerdown', 'keydown', 'wheel']) {
            assert.ok(types(node).includes(type), type);
        }
        // Non-bubbling events are captured.
        const focus = node.listenersFor('focus')[0];
        assert.equal(focus.options, true);
        assert.equal(focus.listener, root);
        // Window-level events.
        assert.ok(
            window.listenersFor('resize').some((l) => l.listener === root),
        );
        assert.ok(
            window.listenersFor('scroll').some((l) => l.listener === root),
        );
    });

    test('pxLayout is the full size at the origin', () => {
        const { node, root } = makeNodeRoot();
        node.offsetWidth = 800;
        node.offsetHeight = 600;
        root.computedPropertyDidChange('pxLayout');
        assert.deepEqual(root.get('pxLayout'), {
            top: 0,
            left: 0,
            width: 800,
            height: 600,
        });
    });
});

describe('RootView events', () => {
    test('dispatches DOM events into the view tree', () => {
        const { root } = makeNodeRoot();
        const seen = [];
        const child = new View({
            onClick: function (event) {
                seen.push(event.targetView);
            }.on('click'),
        });
        root.insertView(child);
        root.handleEvent(makeEvent('click', { target: child.get('layer') }));
        assert.deepEqual(seen, [child]);
    });

    test('events on nodes outside any child view go to the root', () => {
        const { node, root } = makeNodeRoot();
        let target = null;
        root.on(
            'keydown',
            { fn: (event) => (target = event.targetView) },
            'fn',
        );
        root.handleEvent(makeEvent('keydown', { target: node }));
        assert.equal(target, root);
    });

    test('tracks pointermove only while a mouse button is down', () => {
        const { root } = makeNodeRoot();
        const moveListeners = () =>
            document
                .listenersFor('pointermove')
                .filter((l) => l.listener === root);
        root.handleEvent(
            makeEvent('pointerdown', {
                pointerType: 'mouse',
                target: document.body,
            }),
        );
        assert.equal(moveListeners().length, 1);
        root.handleEvent(
            makeEvent('pointerup', {
                pointerType: 'mouse',
                target: document.body,
            }),
        );
        assert.equal(moveListeners().length, 0);
    });

    test('ignores non-mouse pointerdown/up entirely', () => {
        const { root } = makeNodeRoot();
        let fired = 0;
        root.on('pointerdown', { fn: () => (fired += 1) }, 'fn');
        root.handleEvent(
            makeEvent('pointerdown', {
                pointerType: 'touch',
                target: document.body,
            }),
        );
        assert.equal(fired, 0);
        assert.equal(
            document
                .listenersFor('pointermove')
                .some((l) => l.listener === root),
            false,
        );
    });

    test('scroll events update scroll position and stop there', () => {
        const { node, root } = makeNodeRoot();
        node.scrollLeft = 4;
        node.scrollTop = 40;
        let fired = 0;
        root.on('scroll', { fn: () => (fired += 1) }, 'fn');
        const event = makeEvent('scroll', { target: node });
        root.handleEvent(event);
        assert.equal(root.get('scrollLeft'), 4);
        assert.equal(root.get('scrollTop'), 40);
        assert.equal(event.propagationStopped, true);
        assert.equal(fired, 0);
    });

    test('a body root reads the window scroll offsets', () => {
        const root = new RootView(document);
        window.pageXOffset = 3;
        window.pageYOffset = 30;
        root.handleEvent(makeEvent('scroll', { target: document }));
        assert.equal(root.get('scrollTop'), 30);
        assert.equal(root.get('scrollLeft'), 3);
        window.pageXOffset = window.pageYOffset = 0;
    });

    test('resize is throttled and only reported when the size changed', (t) => {
        t.mock.timers.enable({ apis: ['setTimeout'] });
        const { root } = makeNodeRoot();
        let resizes = 0;
        root.didResize = () => (resizes += 1);
        const resize = () =>
            root.handleEvent(makeEvent('resize', { target: window }));

        resize();
        resize();
        t.mock.timers.tick(100);
        assert.equal(resizes, 0, 'size unchanged');

        window.innerWidth = 500;
        resize();
        resize();
        t.mock.timers.tick(99);
        assert.equal(resizes, 0, 'still throttled');
        t.mock.timers.tick(1);
        assert.equal(resizes, 1);

        resize();
        t.mock.timers.tick(100);
        assert.equal(resizes, 1, 'same size again');
        window.innerWidth = 1024;
    });
});

describe('RootView focus', () => {
    test('blurs the active element', () => {
        const { node, root } = makeNodeRoot();
        const input = document.createElement('input');
        node.appendChild(input);
        input.focus();
        root.focus();
        assert.equal(document.activeElement, document.body);
    });

    test('blurs a focused control through its view', () => {
        const { root } = makeNodeRoot();
        const blurred = mock.fn();
        const control = new AbstractControlView({ blur: blurred });
        root.insertView(control);
        document.activeElement = control.get('layer');
        root.focus();
        assert.equal(blurred.mock.callCount(), 1);
    });
});
