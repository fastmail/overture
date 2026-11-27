import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { flush, makeEvent } from '../helpers.mjs';

const { Obj } = await import('../../../source/foundation/Object.js');
const { SplitViewController, VERTICAL, HORIZONTAL, TOP_LEFT, BOTTOM_RIGHT } =
    await import('../../../source/views/containers/SplitViewController.js');
const { SplitDividerView } =
    await import('../../../source/views/containers/SplitDividerView.js');

describe('SplitDividerView', () => {
    const drag = (dx, dy) =>
        new Obj({
            startPosition: { x: 100, y: 100 },
            cursorPosition: { x: 100 + dx, y: 100 + dy },
        });

    test('positions itself at the static pane edge', () => {
        const controller = new SplitViewController({ staticPaneLength: 200 });
        const divider = new SplitDividerView({ controller });
        flush();
        assert.equal(divider.get('anchor'), 'right');
        assert.deepEqual(divider.get('layout'), {
            top: 0,
            bottom: 0,
            width: 10,
            right: 195,
        });

        const horizontal = new SplitDividerView({
            controller: new SplitViewController({
                direction: HORIZONTAL,
                flex: BOTTOM_RIGHT,
                staticPaneLength: 80,
            }),
            thickness: 4,
        });
        flush();
        assert.equal(horizontal.get('anchor'), 'top');
        assert.deepEqual(horizontal.get('layout'), {
            left: 0,
            right: 0,
            height: 4,
            top: 78,
        });
    });

    test('anchors on the side of the static pane', () => {
        const anchor = (direction, flex) =>
            new SplitDividerView({
                controller: new SplitViewController({ direction, flex }),
            }).get('anchor');
        assert.equal(anchor(VERTICAL, TOP_LEFT), 'right');
        assert.equal(anchor(VERTICAL, BOTTOM_RIGHT), 'left');
        assert.equal(anchor(HORIZONTAL, TOP_LEFT), 'bottom');
        assert.equal(anchor(HORIZONTAL, BOTTOM_RIGHT), 'top');
    });

    test('dragging resizes the static pane within its limits', () => {
        const controller = new SplitViewController({
            staticPaneLength: 200,
            minStaticPaneLength: 100,
            maxStaticPaneLength: 300,
        });
        const divider = new SplitDividerView({ controller });
        flush();

        divider.dragStarted();
        assert.equal(controller.get('isResizing'), true);
        // Flexible left pane: dragging left grows the static right pane.
        divider.dragMoved(drag(-50, 7));
        assert.equal(controller.get('staticPaneLength'), 250);
        divider.dragMoved(drag(-500, 0));
        assert.equal(controller.get('staticPaneLength'), 300);
        divider.dragMoved(drag(500, 0));
        assert.equal(controller.get('staticPaneLength'), 100);
        divider.dragEnded();
        assert.equal(controller.get('isResizing'), false);
    });

    test('a horizontal split with a flexible bottom pane follows the y axis', () => {
        const controller = new SplitViewController({
            direction: HORIZONTAL,
            flex: BOTTOM_RIGHT,
            staticPaneLength: 100,
        });
        const divider = new SplitDividerView({ controller });
        flush();
        divider.dragStarted();
        divider.dragMoved(drag(999, 40));
        assert.equal(controller.get('staticPaneLength'), 140);
    });

    test('flags the click that ends a drag, then clears it', () => {
        const divider = new SplitDividerView({
            controller: new SplitViewController(),
        });
        divider.dragStarted();
        divider.dragEnded();
        assert.equal(divider.clickAfterDrag, true);
        divider.fire('click', makeEvent('click'));
        flush();
        assert.equal(divider.clickAfterDrag, false);
    });
});
