import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import {
    callNames,
    Class,
    Drag,
    DragController,
    DragDataSource,
    DragEffect,
    endAnyDrag,
    errors,
    FakeElement,
    flush,
    makeDataTransfer,
    makeEvent,
    makeView,
} from './helpers.mjs';

const { ALL, COPY, DEFAULT, LINK, MOVE, NONE } = DragEffect;

const startDrag = (props = {}) =>
    new Drag({
        event: makeEvent('pointermove', { clientX: 10, clientY: 20 }),
        ...props,
    });

const cursorStyle = () => {
    const style = document.head.childNodes.find(
        (node) => node.id === 'o-drag-cursor',
    );
    return style
        ? /cursor:([\w-]+) !important;}$/.exec(style.textContent)[1]
        : null;
};

const moveTo = (drag, targetView, x = 50, y = 60) =>
    drag.move(makeEvent('pointermove', { clientX: x, clientY: y, targetView }));

afterEach(() => {
    endAnyDrag();
    assert.deepEqual(errors.splice(0), [], 'no handler threw');
});

describe('Drag lifecycle', () => {
    test('starting tells the drag source and becomes the current drag', () => {
        const source = makeView({ draggable: true, dragData: {} });
        source.allowedDragEffects = COPY | LINK;
        const drag = startDrag({ dragSource: source });

        assert.equal(DragController.drag, drag);
        assert.equal(source.isDragging, true);
        assert.deepEqual(source.calls, [['dragStarted', drag]]);
        assert.equal(drag.allowedEffects, COPY | LINK);
        assert.deepEqual(drag.startPosition, { x: 10, y: 20 });
        assert.equal(drag.cursorPosition, drag.startPosition);
    });

    test(
        'keeps all effects allowed when the source does not restrict them',
        {
            todo:
                'startDrag copies dragSource.allowedDragEffects, which is ' +
                'undefined on a Draggable without O.DragDataSource',
        },
        () => {
            const source = makeView({ draggable: true });
            const drag = startDrag({ dragSource: source });
            assert.equal(drag.allowedEffects, ALL);
        },
    );

    test('ending tells the drop target and source, and deregisters', () => {
        const source = makeView({ draggable: true });
        const target = makeView({
            dropTarget: true,
            dropAcceptedDataTypes: { any: true },
            dropEffect: COPY,
        });
        target.willAcceptDrag = () => true;
        const drag = startDrag({ dragSource: source });
        moveTo(drag, target);
        assert.equal(target.hasDragOver, true);

        drag.endDrag();
        assert.equal(DragController.drag, null);
        assert.equal(source.isDragging, false);
        assert.deepEqual(callNames(source), [
            'dragStarted',
            'dragMoved',
            'dragEnded',
        ]);
        assert.deepEqual(target.calls.at(-1), ['dropExited', drag, true]);
        assert.equal(target.hasDragOver, false);
        // The drop effect the target chose stands at the end of the drag.
        assert.equal(drag.dropEffect, COPY);
        assert.equal(cursorStyle(), null, 'cursor override removed');
    });

    test('fires dragStarted and dragEnded on itself', () => {
        const fired = [];
        const Watched = Class({
            Name: 'WatchedDrag',
            Extends: Drag,
            init: function (mixin) {
                this.on('dragStarted', () => fired.push('started'));
                this.on('dragEnded', () => fired.push('ended'));
                Watched.parent.constructor.call(this, mixin);
            },
        });
        const drag = new Watched({ event: makeEvent('pointermove') });
        drag.endDrag();
        assert.deepEqual(fired, ['started', 'ended']);
    });
});

describe('Drag cursor', () => {
    test('overrides the cursor to show the drop effect', () => {
        const drag = startDrag({ defaultCursor: 'grabbing' });
        assert.equal(cursorStyle(), 'grabbing', 'default with no effect');
        for (const [effect, cursor] of [
            [NONE, 'no-drop'],
            [COPY, 'copy'],
            [LINK, 'alias'],
            [MOVE, 'grabbing'],
            [DEFAULT, 'grabbing'],
        ]) {
            drag.set('dropEffect', effect);
            assert.equal(cursorStyle(), cursor, `effect ${effect}`);
        }
        assert.equal(
            document.head.childNodes.filter(
                (node) => node.id === 'o-drag-cursor',
            ).length,
            1,
            'one stylesheet at a time',
        );
    });
});

describe('Drag drop targets', () => {
    // root > middle (drop target accepting 'text') > leaf
    const tree = () => {
        const root = makeView({
            dropTarget: true,
            dropAcceptedDataTypes: { text: true },
        });
        const middle = makeView({
            dropTarget: true,
            dropAcceptedDataTypes: { files: true },
            parentView: root,
        });
        const leaf = makeView({ parentView: middle });
        return { root, middle, leaf };
    };

    test('finds the nearest ancestor that accepts the drag', () => {
        const { root, middle, leaf } = tree();
        const source = makeView({ draggable: true, dragData: { text: 'x' } });
        const drag = startDrag({ dragSource: source });

        moveTo(drag, leaf, 50, 60);
        assert.equal(drag.dropTarget, root, 'middle does not accept text');
        assert.deepEqual(callNames(root), ['dropEntered', 'dropMoved']);
        assert.deepEqual(middle.calls, []);
        assert.equal(drag.dropEffect, MOVE, 'set by the target');
        assert.deepEqual(drag.cursorPosition, { x: 50, y: 60 });
        assert.deepEqual(callNames(source), ['dragStarted', 'dragMoved']);
    });

    test('moving within the target only reports movement', () => {
        const { root, leaf } = tree();
        const drag = startDrag({
            dataSource: new (Class({
                Name: 'TextData',
                Extends: Object,
                Mixin: DragDataSource,
                init: DragDataSource.init,
            }))({ text: 'x' }),
        });
        moveTo(drag, leaf);
        moveTo(drag, root);
        assert.deepEqual(callNames(root), [
            'dropEntered',
            'dropMoved',
            'dropMoved',
        ]);
    });

    test('leaving a target resets the drop effect', () => {
        const { root, leaf } = tree();
        const elsewhere = makeView();
        const source = makeView({ draggable: true, dragData: { text: 'x' } });
        const drag = startDrag({ dragSource: source });
        moveTo(drag, leaf);
        moveTo(drag, elsewhere);
        assert.equal(drag.dropTarget, null);
        assert.deepEqual(root.calls.at(-1), ['dropExited', drag, false]);
        assert.equal(drag.dropEffect, DEFAULT);
        assert.equal(root.hasDragOver, false);
    });

    test('stays over the current target when nothing is under the cursor', () => {
        // E.g. the cursor is over the drag image itself.
        const { root, leaf } = tree();
        const source = makeView({ draggable: true, dragData: { text: 'x' } });
        const drag = startDrag({ dragSource: source });
        moveTo(drag, leaf);
        moveTo(drag, null, 70, 80);
        assert.equal(drag.dropTarget, root);
        assert.deepEqual(drag.cursorPosition, { x: 70, y: 80 });
        assert.deepEqual(callNames(root), [
            'dropEntered',
            'dropMoved',
            'dropMoved',
        ]);
    });

    test('drops only when the target chose an effect', () => {
        const target = makeView({ dropTarget: true });
        target.willAcceptDrag = () => true;
        const drag = startDrag();
        moveTo(drag, target);

        for (const effect of [NONE, DEFAULT]) {
            drag.set('dropEffect', effect);
            drag.drop(makeEvent('pointerup'));
            assert.ok(!callNames(target).includes('drop'), `not ${effect}`);
        }
        drag.set('dropEffect', COPY);
        const event = makeEvent('pointerup');
        assert.equal(drag.drop(event), drag);
        assert.deepEqual(target.calls.at(-1), ['drop', drag]);
        assert.equal(drag.event, event);
    });

    test('a drop with no target does nothing', () => {
        const drag = startDrag({ dropEffect: COPY });
        assert.doesNotThrow(() => drag.drop(makeEvent('pointerup')));
    });
});

describe('Drag data', () => {
    test('a data source supplies the data types and data', () => {
        const source = makeView({
            draggable: true,
            dragData: { 'text/plain': 'hello', 'x-id': 42 },
        });
        const drag = startDrag({ dragSource: source });
        assert.deepEqual(drag.get('dataTypes'), ['text/plain', 'x-id']);
        assert.equal(drag.hasDataType('x-id'), true);
        assert.equal(drag.hasDataType('Files'), false);

        const received = [];
        drag.getDataOfType('x-id', (data) => received.push(data));
        drag.getDataOfType('text/html', (data) => received.push(data));
        assert.deepEqual(received, [42, undefined]);
    });

    test('a separate data source takes precedence over the drag source', () => {
        const source = makeView({ draggable: true, dragData: { a: 1 } });
        const dataSource = makeView({ dragData: { b: 2 } });
        const drag = startDrag({ dragSource: source, dataSource });
        assert.deepEqual(drag.get('dataTypes'), ['b']);
    });

    test('a drag with no data source has no data', () => {
        const drag = startDrag({ dragSource: makeView({ draggable: true }) });
        assert.deepEqual(drag.get('dataTypes'), []);
        const received = [];
        drag.getDataOfType('text/plain', (data) => received.push(data));
        assert.deepEqual(received, [null]);
        assert.deepEqual(drag.getFiles(), []);
        assert.equal(drag.getFileSystemEntries(), null);
    });
});

describe('Drag native data', () => {
    const file = (type, name, extra = {}) => ({
        kind: 'file',
        type,
        getAsFile: () => ({ name }),
        ...extra,
    });

    const nativeDrag = (dataTransfer) =>
        startDrag({
            isNative: true,
            event: makeEvent('dragover', { dataTransfer }),
        });

    test('lists the item types, with Files if any are files', () => {
        const drag = nativeDrag(
            makeDataTransfer({
                items: [
                    { kind: 'string', type: 'text/plain' },
                    file('image/png', 'a.png'),
                    { kind: 'string', type: 'text/plain' },
                ],
                types: ['ignored'],
            }),
        );
        const types = drag.get('dataTypes');
        assert.deepEqual(types.toSorted(), [
            'Files',
            'image/png',
            'text/plain',
        ]);
    });

    test('falls back to the types list when items are hidden', () => {
        // Safari keeps items empty until the drop.
        const drag = nativeDrag(makeDataTransfer({ types: ['Files'] }));
        assert.deepEqual(drag.get('dataTypes'), ['Files']);
    });

    test('has no types without a dataTransfer', () => {
        const drag = nativeDrag(undefined);
        assert.deepEqual(drag.get('dataTypes'), []);
    });

    test('collects files, skipping folders and unreadable items', () => {
        const folder = file('', 'folder', {
            webkitGetAsEntry: () => ({ isFile: false }),
        });
        const typeless = file('', 'README', {
            getAsEntry: () => ({ isFile: true }),
        });
        const drag = nativeDrag(
            makeDataTransfer({
                items: [
                    file('image/png', 'a.png'),
                    folder,
                    { kind: 'string', type: 'text/plain' },
                    file('image/jpeg', 'gone', { getAsFile: () => null }),
                    typeless,
                    file('text/plain', 'b.txt'),
                ],
            }),
        );
        const names = (files) => files.map((each) => each.name);
        assert.deepEqual(names(drag.getFiles()), ['a.png', 'README', 'b.txt']);
        assert.deepEqual(names(drag.getFiles(/^image\//)), ['a.png']);
    });

    test('gets file system entries for the files', () => {
        const drag = nativeDrag(
            makeDataTransfer({
                items: [
                    file('a', 'a', { getAsEntry: () => 'entry-a' }),
                    { kind: 'string', type: 'text/plain' },
                    file('b', 'b', { webkitGetAsEntry: () => 'entry-b' }),
                    file('c', 'c'),
                ],
            }),
        );
        assert.deepEqual(drag.getFileSystemEntries(), ['entry-a', 'entry-b']);
    });

    test('reads string data from the matching item', () => {
        const drag = nativeDrag(
            makeDataTransfer({
                items: [
                    {
                        kind: 'string',
                        type: 'text/uri-list',
                        getAsString: (callback) => callback('https://x'),
                    },
                ],
            }),
        );
        const received = [];
        drag.getDataOfType('text/uri-list', (data) => received.push(data));
        drag.getDataOfType('text/plain', (data) => received.push(data));
        assert.deepEqual(received, ['https://x', null]);
    });

    test('puts the source data on the dataTransfer', () => {
        const source = makeView({
            draggable: true,
            dragData: { 'text/plain': 'hi', 'x-internal': 1 },
        });
        source.allowedDragEffects = COPY | MOVE;
        const dataTransfer = makeDataTransfer();
        startDrag({
            isNative: true,
            dragSource: source,
            event: makeEvent('dragstart', { dataTransfer }),
        });
        assert.equal(dataTransfer.effectAllowed, 'copyMove');
        // Only MIME types can go on a native dataTransfer.
        assert.deepEqual(
            dataTransfer.items.map(({ type, data }) => [type, data]),
            [['text/plain', 'hi']],
        );
        assert.deepEqual(dataTransfer.data, {});
    });

    test('keeps a native drag alive when there is no data to set', () => {
        const source = makeView({ draggable: true, dragData: { custom: 1 } });
        const dataTransfer = makeDataTransfer();
        startDrag({
            isNative: true,
            dragSource: source,
            event: makeEvent('dragstart', { dataTransfer }),
        });
        assert.deepEqual(dataTransfer.data, { 'x-private': '' });
    });
});

describe('Drag image', () => {
    test('follows the cursor at the offset', () => {
        const drag = startDrag();
        const image = new FakeElement('img');
        drag.set('dragImage', image);
        flush();
        const cursor = image.parentNode;
        assert.equal(cursor.parentNode, document.body);
        assert.equal(cursor.getAttribute('style').includes('fixed'), true);
        assert.deepEqual(cursor.style, { left: '15px', top: '25px' });

        drag.set('cursorPosition', { x: 100, y: 200 });
        flush();
        assert.deepEqual(cursor.style, { left: '105px', top: '205px' });

        // At least 5px clear of the cursor, so it is not under the pointer.
        drag.set('dragImageOffset', { x: 1, y: 30 });
        flush();
        assert.deepEqual(cursor.style, { left: '105px', top: '230px' });
    });

    test('swaps the image in place and is removed at the end', () => {
        const drag = startDrag();
        const first = new FakeElement('img');
        const second = new FakeElement('canvas');
        drag.set('dragImage', first);
        const cursor = first.parentNode;
        drag.set('dragImage', second);
        assert.deepEqual(cursor.childNodes, [second]);
        assert.equal(first.parentNode, null);

        drag.endDrag();
        assert.equal(cursor.parentNode, null);
        assert.ok(!document.body.childNodes.includes(cursor));
    });

    test('a native drag hands the image to the browser', () => {
        const dataTransfer = makeDataTransfer();
        const drag = startDrag({
            isNative: true,
            event: makeEvent('dragstart', { dataTransfer }),
            dragImageOffset: { x: 3, y: 4 },
        });
        const image = new FakeElement('img');
        drag.set('dragImage', image);
        assert.deepEqual(dataTransfer.dragImage, { image, x: 3, y: 4 });
        assert.equal(image.parentNode, null);
    });
});
