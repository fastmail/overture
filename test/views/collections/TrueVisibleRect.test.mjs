import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { makeRoot } from '../helpers.mjs';

const { Class } = await import('../../../source/core/Core.js');
const { View } = await import('../../../source/views/View.js');
const { TrueVisibleRect } =
    await import('../../../source/views/collections/TrueVisibleRect.js');

const ClippedView = Class({
    Name: 'ClippedView',
    Extends: View,
    Mixin: TrueVisibleRect,
});

// The parent shows the region (0,100)-(300,300) of its own content.
const setup = (pxLayout, mixin) => {
    const root = makeRoot(View);
    const parent = new View({
        visibleRect: { x: 0, y: 100, width: 300, height: 200 },
    });
    root.insertView(parent);
    const view = new ClippedView(Object.assign({ pxLayout }, mixin));
    parent.insertView(view);
    return view;
};

describe('TrueVisibleRect', () => {
    test('clips to the part of the parent’s visible rect it overlaps', () => {
        const view = setup({ top: 50, left: -20, width: 400, height: 500 });
        assert.deepEqual(view.get('visibleRect'), {
            x: 20,
            y: 50,
            width: 300,
            height: 200,
        });
    });

    test('offsets by its own scroll position', () => {
        const view = setup(
            { top: 150, left: 0, width: 100, height: 100 },
            { scrollTop: 30, scrollLeft: 5 },
        );
        assert.deepEqual(view.get('visibleRect'), {
            x: 5,
            y: 30,
            width: 100,
            height: 100,
        });
    });

    test('is empty when scrolled out of view', () => {
        const view = setup({ top: 400, left: 0, width: 100, height: 100 });
        const rect = view.get('visibleRect');
        assert.equal(rect.width, 100);
        assert.equal(rect.height, 0);
    });

    test('is empty out of the document', () => {
        const view = new ClippedView({
            pxLayout: { top: 0, left: 0, width: 10, height: 10 },
        });
        assert.deepEqual(view.get('visibleRect'), {
            x: 0,
            y: 0,
            width: 0,
            height: 0,
        });
    });
});
