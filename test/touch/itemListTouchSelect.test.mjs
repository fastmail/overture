import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import {
    activeViews,
    Class,
    errors,
    FakeElement,
    Obj,
    ViewEventsController,
} from './helpers.mjs';

const { itemListTouchSelect } =
    await import('../../source/touch/itemListTouchSelect.js');
const { CheckboxView } =
    await import('../../source/views/controls/CheckboxView.js');

const ROW_HEIGHT = 10;

// A selection over a list of store keys, in the shape of the
// O.SelectionController calls it makes.
const makeSelection = (keys, initiallySelected = []) => {
    const selected = new Set(initiallySelected);
    const query = {
        get: (key) => (key === 'length' ? keys.length : undefined),
        getStoreKeysForObjectsInRange: (start, end, callback) =>
            callback(keys.slice(start, end)),
    };
    return {
        selected,
        get: (key) =>
            key === 'visible' ? query : key === 'length' ? selected.size : null,
        selectIndex(index, isSelected) {
            this.selectStoreKeys([keys[index]], isSelected);
        },
        selectStoreKeys(storeKeys, isSelected) {
            for (const storeKey of storeKeys) {
                if (isSelected) {
                    selected.add(storeKey);
                } else {
                    selected.delete(storeKey);
                }
            }
        },
        isStoreKeySelected: (storeKey) => selected.has(storeKey),
    };
};

const ItemView = Class({
    Name: 'ItemView',
    Extends: Obj,
    isInDocument: true,
    isSelected: function () {
        return this.get('selection').isStoreKeySelected(this.get('storeKey'));
    }.property(),
    // Not in a scroll view, so the list never auto-scrolls.
    getParent() {
        return null;
    },
});

// Ten rows stacked ROW_HEIGHT apart, each an ItemView owning an element.
const makeList = (initiallySelected) => {
    const keys = Array.from({ length: 10 }, (_, i) => `k${i}`);
    const selection = makeSelection(keys, initiallySelected);
    const rows = keys.map((storeKey, index) => {
        const element = new FakeElement('div', { id: `row${index}` });
        const view = new ItemView({ selection, index, storeKey });
        activeViews.set(element.id, view);
        return view;
    });
    document.hitTest = (x, y) =>
        y >= 0 && y < keys.length * ROW_HEIGHT
            ? { id: `row${Math.floor(y / ROW_HEIGHT)}`, parentNode: null }
            : null;
    return { selection, rows };
};

const rowY = (index) => index * ROW_HEIGHT + 5;

const touches = (y, count = 2, fields = {}) =>
    Array.from({ length: count }, (_, i) => ({
        clientX: 10 + i * 10,
        clientY: y,
        ...fields,
    }));

const touchEvent = (touchList, fields) => ({
    touches: touchList,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
        this.defaultPrevented = true;
    },
    ...fields,
});

const send = (type, event) => {
    itemListTouchSelect.fire(type, event);
    return event;
};

const isListening = () =>
    ViewEventsController._eventTargets.some(
        ([, target]) => target === itemListTouchSelect,
    );

const selectedKeys = (selection) => [...selection.selected].toSorted();

// Two fingers down on a row and dragged to start selecting.
const startSelecting = (rows, index) => {
    itemListTouchSelect.go(touchEvent(touches(rowY(index))), rows[index]);
    send('touchmove', touchEvent(touches(rowY(index) + ROW_HEIGHT)));
};

afterEach(() => {
    itemListTouchSelect.touchcancel();
    document.hitTest = () => null;
    assert.deepEqual(errors.splice(0), [], 'no handler threw');
});

describe('itemListTouchSelect', () => {
    test('two fingers on an item start watching for a drag', () => {
        const { rows } = makeList();
        itemListTouchSelect.go(touchEvent(touches(rowY(2))), rows[2]);
        assert.equal(itemListTouchSelect.itemView, rows[2]);
        assert.equal(isListening(), true);

        send('touchend', touchEvent([]));
        assert.equal(itemListTouchSelect.itemView, null);
        assert.equal(isListening(), false);
    });

    test('one finger only starts on a checkbox while items are selected', () => {
        const checkbox = Object.create(CheckboxView.prototype);
        const { rows } = makeList();
        itemListTouchSelect.go(
            touchEvent(touches(rowY(2), 1), { targetView: checkbox }),
            rows[2],
        );
        assert.equal(isListening(), false, 'nothing selected yet');

        const { rows: selectedRows } = makeList(['k0']);
        itemListTouchSelect.go(
            touchEvent(touches(rowY(2), 1), { targetView: rows[2] }),
            selectedRows[2],
        );
        assert.equal(isListening(), false, 'not on a checkbox');

        itemListTouchSelect.go(
            touchEvent(touches(rowY(2), 1), { targetView: checkbox }),
            selectedRows[2],
        );
        assert.equal(isListening(), true);
    });

    test('a third finger or a cancelled touch gives up', () => {
        const { rows } = makeList();
        itemListTouchSelect.go(touchEvent(touches(rowY(1))), rows[1]);
        send('touchstart', touchEvent(touches(rowY(1), 3)));
        assert.equal(isListening(), false);

        itemListTouchSelect.go(touchEvent(touches(rowY(1))), rows[1]);
        send('touchcancel', touchEvent([]));
        assert.equal(isListening(), false);
    });

    test('a touch on another item starts over from that item', () => {
        const { rows } = makeList();
        itemListTouchSelect.go(touchEvent(touches(rowY(1))), rows[1]);
        itemListTouchSelect.go(touchEvent(touches(rowY(4))), rows[1]);
        assert.deepEqual(itemListTouchSelect.xy.y, rowY(1), 'same item');
        itemListTouchSelect.go(touchEvent(touches(rowY(4))), rows[4]);
        assert.equal(itemListTouchSelect.itemView, rows[4]);
        assert.equal(itemListTouchSelect.xy.y, rowY(4));
    });

    test('small movements do not start selecting, but block scrolling', () => {
        const { rows, selection } = makeList();
        itemListTouchSelect.go(touchEvent(touches(rowY(3))), rows[3]);
        const move = send('touchmove', touchEvent(touches(rowY(3) + 9)));
        assert.deepEqual(selectedKeys(selection), []);
        assert.equal(move.defaultPrevented, true);
    });

    test('lets a stylus tap through so the checkbox still gets a click', () => {
        const checkbox = Object.create(CheckboxView.prototype);
        const { rows } = makeList(['k0']);
        itemListTouchSelect.go(
            touchEvent(touches(rowY(3), 1), { targetView: checkbox }),
            rows[3],
        );
        const move = send(
            'touchmove',
            touchEvent(touches(rowY(3) + 2, 1, { touchType: 'stylus' })),
        );
        assert.equal(move.defaultPrevented, false);
    });

    test('dragging selects the range from the first item', () => {
        const { rows, selection } = makeList(['k2']);
        itemListTouchSelect.go(touchEvent(touches(rowY(3))), rows[3]);
        const move = send('touchmove', touchEvent(touches(rowY(5))));
        assert.deepEqual(selectedKeys(selection), ['k2', 'k3', 'k4', 'k5']);
        assert.equal(move.defaultPrevented, true);

        const selecting = send('touchmove', touchEvent(touches(rowY(5))));
        assert.equal(selecting.propagationStopped, true, 'owns the touch');
        assert.equal(selecting.defaultPrevented, true);
    });

    test('dragging back restores what was selected before', () => {
        const { rows, selection } = makeList(['k2']);
        itemListTouchSelect.go(touchEvent(touches(rowY(3))), rows[3]);
        send('touchmove', touchEvent(touches(rowY(5))));

        send('touchmove', touchEvent(touches(rowY(4))));
        assert.deepEqual(selectedKeys(selection), ['k2', 'k3', 'k4']);

        // Crossing over the first item flips the range to the other side.
        send('touchmove', touchEvent(touches(rowY(1))));
        assert.deepEqual(selectedKeys(selection), ['k1', 'k2', 'k3']);

        send('touchmove', touchEvent(touches(rowY(3))));
        assert.deepEqual(selectedKeys(selection), ['k2', 'k3']);

        send('touchmove', touchEvent(touches(rowY(6))));
        send('touchmove', touchEvent(touches(rowY(1))));
        assert.deepEqual(selectedKeys(selection), ['k1', 'k2', 'k3']);
    });

    test('dragging from a selected item deselects the range', () => {
        const { rows, selection } = makeList(['k3', 'k4', 'k5', 'k9']);
        startSelecting(rows, 3);
        send('touchmove', touchEvent(touches(rowY(5))));
        assert.deepEqual(selectedKeys(selection), ['k9']);
        send('touchmove', touchEvent(touches(rowY(4))));
        assert.deepEqual(selectedKeys(selection), ['k5', 'k9']);
    });

    test('moving off the list leaves the selection as it was', () => {
        const { rows, selection } = makeList();
        startSelecting(rows, 3);
        send('touchmove', touchEvent(touches(-100)));
        assert.deepEqual(selectedKeys(selection), ['k3', 'k4']);
    });

    test('ends when the last finger lifts', () => {
        const { rows, selection } = makeList();
        startSelecting(rows, 3);
        send('touchend', touchEvent(touches(rowY(4), 1)));
        assert.equal(isListening(), true, 'one finger still down');
        send('touchend', touchEvent([]));
        assert.equal(isListening(), false);
        // Late moves change nothing.
        send('touchmove', touchEvent(touches(rowY(8))));
        assert.deepEqual(selectedKeys(selection), ['k3', 'k4']);
    });

    test('does not start selecting once the item has left the document', () => {
        const { rows, selection } = makeList();
        itemListTouchSelect.go(touchEvent(touches(rowY(3))), rows[3]);
        rows[3].set('isInDocument', false);
        send('touchmove', touchEvent(touches(rowY(6))));
        assert.deepEqual(selectedKeys(selection), []);
    });
});
