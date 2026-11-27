import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { document, makeEvent, makeRoot } from './helpers.mjs';

const { ViewEventsController } =
    await import('../../source/views/ViewEventsController.js');
const { View } = await import('../../source/views/View.js');
const { activeViews, getViewFromNode } =
    await import('../../source/views/activeViews.js');
const { create: el } = await import('../../source/dom/Element.js');

const added = [];
const addTarget = (target, priority) => {
    added.push(target);
    ViewEventsController.addEventTarget(target, priority);
    return target;
};
afterEach(() => {
    while (added.length) {
        ViewEventsController.removeEventTarget(added.pop());
    }
});

// An event target that records each event it sees in a shared log.
const recorder = (name, log, onEvent) => ({
    fire(type, event) {
        log.push(name);
        if (onEvent) {
            onEvent(event);
        }
    },
});

const viewRecorder = (name, log) =>
    new View({
        draw() {
            return [el('span')];
        },
        onAny: function (event) {
            log.push(name + ':' + event.type);
        }.on('click', 'keydown'),
    });

describe('ViewEventsController dispatch order', () => {
    test('positive priorities run before the view, negative after, highest first', () => {
        const log = [];
        const root = makeRoot(View);
        const view = viewRecorder('view', log);
        root.insertView(view);
        addTarget(recorder('p10', log), 10);
        addTarget(recorder('p-10', log), -10);
        addTarget(recorder('p30', log), 30);
        addTarget(recorder('p-5', log), -5);

        ViewEventsController.handleEvent(
            makeEvent('click', { target: view.get('layer').firstChild }),
        );
        assert.deepEqual(log, ['p30', 'p10', 'view:click', 'p-5', 'p-10']);
    });

    test('a newer target fires before an older one of equal priority', () => {
        const log = [];
        addTarget(recorder('old', log), 5);
        addTarget(recorder('new', log), 5);
        ViewEventsController.handleEvent(
            makeEvent('click', { target: document.body }),
            null,
            null,
        );
        assert.deepEqual(log, ['new', 'old']);
    });

    test('stopPropagation ends dispatch', () => {
        const log = [];
        const root = makeRoot(View);
        const view = viewRecorder('view', log);
        root.insertView(view);
        addTarget(
            recorder('first', log, (event) => event.stopPropagation()),
            20,
        );
        addTarget(recorder('second', log), 10);
        ViewEventsController.handleEvent(
            makeEvent('click', { target: view.get('layer') }),
        );
        assert.deepEqual(log, ['first']);
    });

    test('removed targets no longer receive events', () => {
        const log = [];
        const target = addTarget(recorder('t', log), 5);
        ViewEventsController.removeEventTarget(target);
        ViewEventsController.handleEvent(
            makeEvent('click', { target: document.body }),
            null,
            null,
        );
        assert.deepEqual(log, []);
    });
});

describe('ViewEventsController view resolution', () => {
    test('finds the view from the event target and records it', () => {
        const log = [];
        const root = makeRoot(View);
        const view = viewRecorder('view', log);
        root.insertView(view);
        const event = makeEvent('keydown', {
            target: view.get('layer').firstChild,
        });
        ViewEventsController.handleEvent(event);
        assert.equal(event.targetView, view);
        assert.deepEqual(log, ['view:keydown']);
    });

    test('an explicit view wins over the event target', () => {
        const log = [];
        const root = makeRoot(View);
        const a = viewRecorder('a', log);
        const b = viewRecorder('b', log);
        root.insertView(a).insertView(b);
        ViewEventsController.handleEvent(
            makeEvent('click', { target: a.get('layer') }),
            b,
        );
        assert.deepEqual(log, ['b:click']);
    });

    test('falls back to the root view when no view owns the target', () => {
        const log = [];
        const rootView = viewRecorder('root', log);
        const stray = document.createElement('div');
        document.body.appendChild(stray);
        const event = makeEvent('click', { target: stray });
        ViewEventsController.handleEvent(event, null, rootView);
        assert.equal(event.targetView, rootView);
        assert.deepEqual(log, ['root:click']);
    });

    test('an element callback runs just before the view and can stop it', () => {
        const log = [];
        const root = makeRoot(View);
        const view = viewRecorder('view', log);
        root.insertView(view);
        addTarget(recorder('before', log), 1);
        addTarget(recorder('after', log), -1);

        ViewEventsController.handleEvent(
            makeEvent('click', {}),
            view,
            null,
            () => log.push('callback'),
        );
        assert.deepEqual(log, ['before', 'callback', 'view:click', 'after']);

        log.length = 0;
        ViewEventsController.handleEvent(
            makeEvent('click', {}),
            view,
            null,
            (event) => {
                log.push('callback');
                event.stopPropagation();
            },
        );
        assert.deepEqual(log, ['before', 'callback']);
    });
});

describe('ViewEventsController wheel listeners', () => {
    const wheelOptions = (node) =>
        node.listenersFor('wheel').map((l) => l.options);

    test('wheel listeners are passive unless a target may cancel wheel', () => {
        const node = document.createElement('div');
        const listener = { handleEvent() {} };
        ViewEventsController.addWheelListener(node, listener);
        assert.deepEqual(wheelOptions(node), [{ passive: true }]);

        const modal = addTarget({ mayCancelWheel: true, fire() {} }, 10);
        assert.deepEqual(wheelOptions(node), [{ passive: false }]);

        // A second cancelling target doesn't re-add the listener.
        const modal2 = addTarget({ mayCancelWheel: true, fire() {} }, 10);
        assert.deepEqual(wheelOptions(node), [{ passive: false }]);

        ViewEventsController.removeEventTarget(modal);
        assert.deepEqual(wheelOptions(node), [{ passive: false }]);
        ViewEventsController.removeEventTarget(modal2);
        assert.deepEqual(wheelOptions(node), [{ passive: true }]);
    });

    test('new wheel listeners are non-passive while a cancelling target is registered', () => {
        addTarget({ mayCancelWheel: true, fire() {} }, 10);
        const node = document.createElement('div');
        ViewEventsController.addWheelListener(node, () => {});
        assert.deepEqual(wheelOptions(node), [{ passive: false }]);
    });

    test('removing an unregistered cancelling target changes nothing', () => {
        const node = document.createElement('div');
        ViewEventsController.addWheelListener(node, () => {});
        ViewEventsController.removeEventTarget({ mayCancelWheel: true });
        assert.deepEqual(wheelOptions(node), [{ passive: true }]);
        addTarget({ mayCancelWheel: true, fire() {} }, 10);
        assert.deepEqual(wheelOptions(node), [{ passive: false }]);
    });
});

describe('getViewFromNode', () => {
    test('walks up from a node to the nearest active view', () => {
        const root = makeRoot(View);
        const outer = new View();
        const inner = new View({
            draw() {
                return [el('p', [el('b')])];
            },
        });
        root.insertView(outer);
        outer.insertView(inner);
        const bold = inner.get('layer').firstChild.firstChild;
        assert.equal(getViewFromNode(bold), inner);
        assert.equal(getViewFromNode(outer.get('layer')), outer);
    });

    test('ignores views no longer in the document', () => {
        const root = makeRoot(View);
        const view = new View();
        root.insertView(view);
        const layer = view.get('layer');
        root.removeView(view);
        assert.equal(activeViews.has(view.get('id')), false);
        assert.equal(getViewFromNode(layer), null);
    });

    test('returns null for a node outside any view', () => {
        const node = document.createElement('div');
        document.body.appendChild(node);
        assert.equal(getViewFromNode(node), null);
    });
});
