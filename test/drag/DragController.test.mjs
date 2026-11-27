import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import {
    callNames,
    documentListeners,
    Drag,
    DragController,
    DragEffect,
    endAnyDrag,
    errors,
    FakeElement,
    makeDataTransfer,
    makeEvent,
    makeView,
    windowListeners,
} from './helpers.mjs';

const { COPY, DEFAULT, LINK, MOVE } = DragEffect;

const send = (type, fields) => {
    const event = makeEvent(type, fields);
    DragController.handleEvent(event);
    return event;
};

// A draggable view with a plain child view, as for a list item and its
// contents.
const draggableWithChild = (props) => {
    const source = makeView({ draggable: true, layer: true, ...props });
    const child = makeView({ parentView: source, layer: true });
    return { source, child };
};

const acceptingTarget = (props) => {
    const target = makeView({ dropTarget: true, ...props });
    target.willAcceptDrag = () => true;
    return target;
};

afterEach(() => {
    endAnyDrag();
    DragController.mouseHoldDelay = 0;
    DragController._nativeRefCount = 0;
    send('pointerup');
    send('pointerdown', { button: 1 });
    document.hitTarget = null;
    assert.deepEqual(errors.splice(0), [], 'no handler threw');
});

describe('DragController setup', () => {
    test('listens for native drag events and lost pointers', () => {
        const types = documentListeners
            .filter(({ listener }) => listener === DragController)
            .map(({ type }) => type);
        assert.deepEqual(types.toSorted(), [
            'dragend',
            'dragenter',
            'dragleave',
            'dragover',
            'drop',
            'pointercancel',
        ]);
        assert.ok(
            windowListeners.some(
                ({ type, listener }) =>
                    type === 'blur' && listener === DragController,
            ),
        );
    });

    test('a new drag cancels the one in progress', () => {
        const first = new Drag({ event: makeEvent('pointermove') });
        const second = new Drag({ event: makeEvent('pointermove') });
        assert.equal(first.isCanceled, true);
        assert.equal(second.isCanceled, false);
        assert.equal(DragController.drag, second);
    });

    test('finds the nearest draggable view', () => {
        const { source, child } = draggableWithChild();
        assert.equal(DragController.getNearestDragView(child), source);
        assert.equal(DragController.getNearestDragView(source), source);
        assert.equal(DragController.getNearestDragView(makeView()), null);
        assert.equal(DragController.getNearestDragView(null), null);
    });
});

describe('DragController mouse drags', () => {
    test('starts a drag once the mouse moves more than 5px', () => {
        const { source, child } = draggableWithChild();
        send('pointerdown', { clientX: 100, clientY: 100, targetView: child });
        send('pointermove', { clientX: 103, clientY: 104 });
        assert.equal(DragController.drag, null, 'exactly 5px is not enough');

        send('pointermove', { clientX: 104, clientY: 104 });
        const drag = DragController.drag;
        assert.ok(drag);
        assert.equal(drag.dragSource, source);
        assert.equal(drag.pointerType, 'mouse');
        assert.equal(drag.isNative, false);
        assert.deepEqual(drag.startPosition, { x: 100, y: 100 });
        assert.equal(source.isDragging, true);
    });

    test('passes moves to the drag, then drops and ends on mouse up', () => {
        const { source, child } = draggableWithChild();
        const target = acceptingTarget({ dropEffect: COPY });
        send('pointerdown', { clientX: 0, clientY: 0, targetView: child });
        send('pointermove', { clientX: 10, clientY: 0 });
        const drag = DragController.drag;

        const move = send('pointermove', {
            clientX: 20,
            clientY: 5,
            targetView: target,
        });
        assert.deepEqual(drag.cursorPosition, { x: 20, y: 5 });
        assert.equal(drag.dropTarget, target);
        assert.equal(move.propagationStopped, true, 'views do not see it');

        send('pointerup');
        assert.deepEqual(callNames(target).slice(-2), ['drop', 'dropExited']);
        assert.equal(DragController.drag, null);
        assert.equal(source.isDragging, false);
        assert.equal(drag.isCanceled, false);
    });

    test('swallows the click that ends a drag, until the next press', () => {
        const { child } = draggableWithChild();
        send('pointerdown', { clientX: 0, clientY: 0, targetView: child });
        send('pointermove', { clientX: 10, clientY: 0 });
        send('pointerup');
        const click = send('click');
        assert.equal(click.defaultPrevented, true);
        assert.equal(click.propagationStopped, true);

        send('pointerdown', { clientX: 0, clientY: 0, targetView: child });
        assert.equal(send('click').defaultPrevented, false);
    });

    test('ignores presses with other buttons, modifiers or on controls', () => {
        const { child } = draggableWithChild();
        for (const fields of [
            { button: 2 },
            { metaKey: true },
            { ctrlKey: true },
            { target: { nodeName: 'INPUT' } },
            { target: { nodeName: 'BUTTON' } },
        ]) {
            send('pointerdown', {
                clientX: 0,
                clientY: 0,
                targetView: child,
                ...fields,
            });
            send('pointermove', { clientX: 50, clientY: 50 });
            assert.equal(DragController.drag, null, JSON.stringify(fields));
            send('pointerup');
        }
    });

    test('does nothing when nothing under the press is draggable', () => {
        const plain = makeView();
        send('pointerdown', { clientX: 0, clientY: 0, targetView: plain });
        send('pointermove', { clientX: 50, clientY: 0 });
        assert.equal(DragController.drag, null);
    });

    test('waits for the mouse hold delay before starting', () => {
        const { source, child } = draggableWithChild();
        DragController.mouseHoldDelay = 300;
        send('pointerdown', {
            clientX: 0,
            clientY: 0,
            timeStamp: 1000,
            targetView: child,
        });
        send('pointermove', { clientX: 50, clientY: 0, timeStamp: 1299 });
        assert.equal(DragController.drag, null);
        send('pointermove', { clientX: 60, clientY: 0, timeStamp: 1300 });
        assert.equal(DragController.drag.dragSource, source);
    });

    test('Escape cancels the drag', () => {
        const drag = new Drag({ event: makeEvent('pointermove') });
        send('keydown', { key: 'a' });
        assert.equal(DragController.drag, drag);
        send('keydown', { key: 'Escape' });
        assert.equal(DragController.drag, null);
        assert.equal(drag.isCanceled, true);
    });

    test('losing the pointer cancels a mouse drag', () => {
        for (const fields of [
            { type: 'pointercancel' },
            { type: 'blur', target: window },
        ]) {
            const drag = new Drag({ event: makeEvent('pointermove') });
            send(fields.type, fields);
            assert.equal(drag.isCanceled, true, fields.type);
            assert.equal(DragController.drag, null);
        }
    });

    test('an element losing focus does not cancel the drag', () => {
        const drag = new Drag({ event: makeEvent('pointermove') });
        send('blur', { target: new FakeElement('input') });
        assert.equal(DragController.drag, drag);
        assert.equal(drag.isCanceled, false);
    });

    test('losing the pointer leaves native drags alone', () => {
        const drag = new Drag({
            event: makeEvent('dragstart', { dataTransfer: makeDataTransfer() }),
            isNative: true,
        });
        send('blur', { target: window });
        send('pointercancel');
        assert.equal(DragController.drag, drag);
    });
});

describe('DragController touch drags', () => {
    const touch = (identifier, target, x = 0, y = 0) => ({
        identifier,
        target,
        clientX: x,
        clientY: y,
    });

    const holdOn = (view, identifier = 0) => {
        document.hitTarget = view.layer;
        send('hold', { touch: touch(identifier, view.layer) });
        return DragController.drag;
    };

    test('a hold on a touch-draggable view starts a drag', () => {
        const { source, child } = draggableWithChild();
        // Android Chrome may number the first touch 0.
        const drag = holdOn(child, 0);
        assert.ok(drag);
        assert.equal(drag.pointerType, 'touch');
        assert.equal(drag.dragSource, source);
        assert.equal(drag.event.targetView, child);
    });

    test('a hold does not start a drag on a control or a view that opts out', () => {
        const { child } = draggableWithChild({ isTouchDraggable: false });
        assert.equal(holdOn(child), null);

        const { source } = draggableWithChild();
        const input = new FakeElement('input');
        source.layer.appendChild(input);
        document.hitTarget = input;
        send('hold', { touch: touch(1, input) });
        assert.equal(DragController.drag, null);
    });

    test('follows its own touch, then drops where it ends', () => {
        const { source } = draggableWithChild();
        const target = acceptingTarget({ dropEffect: MOVE, layer: true });
        const drag = holdOn(source, 7);

        document.hitTarget = target.layer;
        const other = send('touchmove', {
            changedTouches: [touch(3, target.layer, 90, 90)],
        });
        assert.equal(drag.dropTarget, null, 'another finger is ignored');
        assert.equal(other.defaultPrevented, false);

        const move = send('touchmove', {
            changedTouches: [touch(7, target.layer, 40, 50)],
        });
        assert.equal(drag.dropTarget, target);
        assert.deepEqual(drag.cursorPosition, { x: 40, y: 50 });
        assert.equal(move.defaultPrevented, true, 'no scrolling');
        assert.equal(move.propagationStopped, true);

        // Mouse events while touch dragging are not for this drag.
        send('pointerup');
        assert.equal(DragController.drag, drag);

        send('touchend', { changedTouches: [touch(7, target.layer, 40, 50)] });
        assert.deepEqual(callNames(target).slice(-2), ['drop', 'dropExited']);
        assert.equal(DragController.drag, null);
        assert.equal(DragController._touchId, null);
    });

    test('a cancelled touch cancels the drag', () => {
        const { source } = draggableWithChild();
        const drag = holdOn(source, 2);
        send('touchcancel', { changedTouches: [touch(5, null)] });
        assert.equal(DragController.drag, drag, 'not our touch');
        send('touchcancel', { changedTouches: [touch(2, null)] });
        assert.equal(drag.isCanceled, true);
        assert.equal(DragController.drag, null);
    });

    test('cancels a drag whose touch has gone missing', () => {
        const { source } = draggableWithChild();
        const drag = holdOn(source, 4);
        send('touchstart', { touches: [touch(4, null), touch(5, null)] });
        assert.equal(DragController.drag, drag);
        send('touchstart', { touches: [touch(5, null)] });
        assert.equal(drag.isCanceled, true);
    });

    test('touch events cancel a mouse drag', () => {
        for (const type of ['touchmove', 'touchend', 'touchcancel']) {
            const drag = new Drag({
                pointerType: 'mouse',
                event: makeEvent('pointermove'),
            });
            send(type, { changedTouches: [] });
            assert.equal(drag.isCanceled, true, type);
        }
    });
});

describe('DragController native drags', () => {
    test('leaves a dragstart on a draggable view to the custom system', () => {
        const { child } = draggableWithChild();
        const event = send('dragstart', {
            targetView: child,
            dataTransfer: makeDataTransfer(),
        });
        assert.equal(event.defaultPrevented, true);
        assert.equal(DragController.drag, null);
    });

    test('a dragstart elsewhere starts a native drag', () => {
        const event = send('dragstart', {
            targetView: makeView(),
            dataTransfer: makeDataTransfer(),
        });
        assert.equal(event.defaultPrevented, false);
        const drag = DragController.drag;
        assert.equal(drag.isNative, true);
        assert.equal(drag.pointerType, 'unknown');
    });

    test('a dragover from outside the window starts a drag', () => {
        const target = acceptingTarget({ dropEffect: MOVE, layer: true });
        const dataTransfer = makeDataTransfer({ effectAllowed: 'copyLink' });
        // Looks up the view itself: document events skip the view system.
        const event = send('dragover', {
            target: target.layer,
            dataTransfer,
            clientX: 10,
            clientY: 10,
        });
        const drag = DragController.drag;
        assert.equal(drag.isNative, true);
        assert.equal(drag.allowedEffects, COPY | LINK);
        assert.equal(drag.dropTarget, target);
        // MOVE isn't allowed by the source.
        assert.equal(dataTransfer.dropEffect, 'none');
        assert.equal(event.defaultPrevented, true);
    });

    test('tells the browser the effect the target chose', () => {
        const target = acceptingTarget({ dropEffect: COPY });
        const dataTransfer = makeDataTransfer({ effectAllowed: 'all' });
        send('dragover', { targetView: target, dataTransfer, clientX: 1 });
        assert.equal(dataTransfer.dropEffect, 'copy');

        const elsewhere = send('dragover', {
            targetView: makeView(),
            dataTransfer,
            clientX: 2,
        });
        assert.equal(DragController.drag.dropEffect, DEFAULT);
        assert.equal(elsewhere.defaultPrevented, false, 'browser default');
    });

    test('only reports a dragover that moved', () => {
        const target = acceptingTarget({ dropEffect: COPY });
        const dataTransfer = makeDataTransfer();
        new Drag({
            event: makeEvent('dragstart', { dataTransfer }),
            isNative: true,
        });
        for (const x of [5, 5, 6]) {
            send('dragover', { targetView: target, dataTransfer, clientX: x });
        }
        assert.deepEqual(callNames(target), [
            'dropEntered',
            'dropMoved',
            'dropMoved',
        ]);
    });

    test('ignores a dragover without a dataTransfer', () => {
        send('dragover', { targetView: makeView() });
        assert.equal(DragController.drag, null);
    });

    test('ends the drag when it leaves the window', () => {
        const drag = new Drag({
            event: makeEvent('dragstart', { dataTransfer: makeDataTransfer() }),
            isNative: true,
        });
        // Entering a child fires before leaving its parent.
        send('dragenter');
        send('dragenter');
        send('dragleave');
        assert.equal(DragController.drag, drag);
        send('dragleave');
        assert.equal(DragController.drag, null);
        assert.equal(drag.isCanceled, true);
    });

    test('a drop on a target drops and ends the drag', () => {
        const target = acceptingTarget({ dropEffect: COPY });
        const dataTransfer = makeDataTransfer({ effectAllowed: 'all' });
        send('dragenter');
        send('dragover', { targetView: target, dataTransfer, clientX: 3 });
        const drag = DragController.drag;
        const drop = send('drop', { dataTransfer });
        assert.equal(drop.defaultPrevented, true);
        assert.deepEqual(callNames(target).slice(-2), ['drop', 'dropExited']);
        assert.equal(DragController.drag, null);
        assert.equal(drag.isCanceled, false);
        assert.equal(DragController._nativeRefCount, 0);
    });

    test('a drop with no target leaves the browser default', () => {
        const dataTransfer = makeDataTransfer();
        send('dragover', { targetView: makeView(), dataTransfer, clientX: 3 });
        const drop = send('drop', { dataTransfer });
        assert.equal(drop.defaultPrevented, false);
        assert.equal(DragController.drag, null);
    });

    test('dragend ends the drag', () => {
        const drag = new Drag({
            event: makeEvent('dragstart', { dataTransfer: makeDataTransfer() }),
            isNative: true,
        });
        send('dragend');
        assert.equal(DragController.drag, null);
        assert.equal(drag.isCanceled, false);
    });
});
