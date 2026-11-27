import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { document, flush, makeEvent } from '../helpers.mjs';

const { RootView } = await import('../../../source/views/RootView.js');
const { ScrollView } =
    await import('../../../source/views/containers/ScrollView.js');
const { PanZoomView } =
    await import('../../../source/views/containers/PanZoomView.js');

const mounted = [];
afterEach(() => {
    for (const view of mounted.splice(0)) {
        view.scaleAnimation.stop();
        view.get('scrollAnimation').stop();
    }
});

/*
    A 400px wide viewport showing 800x600 content, so it starts zoomed out
    to half size. Pass a parent to mount it inside something other than the
    root.
*/
const mount = ({ parent, mixin } = {}) => {
    const node = document.createElement('div');
    document.body.appendChild(node);
    const root = new RootView(node);
    const view = new PanZoomView(Object.assign({ contents: [] }, mixin));
    view.render();
    const layer = view.get('layer');
    Object.assign(layer, { offsetWidth: 400, offsetHeight: 300 });
    Object.assign(layer.firstChild, { scrollWidth: 800, scrollHeight: 600 });
    if (parent) {
        root.insertView(parent);
        parent.insertView(view);
    } else {
        root.insertView(view);
    }
    flush();
    mounted.push(view);
    return { root, view, contents: layer.firstChild };
};

const touches = (...points) =>
    points.map(([screenX, screenY], identifier) => ({
        screenX,
        screenY,
        clientX: screenX,
        clientY: screenY,
        identifier,
    }));

const pinch = (view, from, to) => {
    view.fire(
        'touchstart',
        makeEvent('touchstart', {
            touches: touches(...from),
            changedTouches: [],
        }),
    );
    const move = makeEvent('touchmove', {
        touches: touches(...to),
        changedTouches: [],
    });
    view.fire('touchmove', move);
    return move;
};

describe('PanZoomView scale', () => {
    test('starts zoomed to fit the content’s width', () => {
        const { view } = mount();
        assert.equal(view.get('minScale'), 0.5);
        assert.equal(view.get('scale'), 0.5);
        assert.deepEqual(view.get('layout'), { height: 300 });
    });

    test('never zooms out below a quarter, or above full size, to fit', () => {
        const narrow = mount();
        narrow.contents.scrollWidth = 4000;
        narrow.view.computedPropertyDidChange('scrollWidth');
        assert.equal(narrow.view.get('minScale'), 0.25);

        const small = mount();
        small.contents.scrollWidth = 100;
        small.view.computedPropertyDidChange('scrollWidth');
        assert.equal(small.view.get('minScale'), 1);
    });

    test('out of the document it is full size with an automatic height', () => {
        const view = new PanZoomView({ contents: [] });
        assert.equal(view.get('minScale'), 1);
        assert.deepEqual(view.get('layout'), { height: 'auto' });
    });

    test('the scrollable width grows with the scale', () => {
        const { view } = mount();
        assert.equal(view.get('maxScrollX'), 0);
        view.set('scale', 2);
        assert.equal(view.get('maxScrollX'), 1200);
        assert.equal(view.get('maxScrollY'), 0, 'pans horizontally only');
    });

    test('draws the scale and scroll as a transform', () => {
        const { view, contents } = mount();
        view.set('scale', 2);
        view.scrollTo(100, 0);
        flush();
        assert.equal(
            contents.style.transform,
            'translate3d(-100px,0px,0)scale(2) ',
        );
        assert.equal(contents.style.transformOrigin, '0 0');
    });
});

describe('PanZoomView pinch zoom', () => {
    test('scales with the distance between two touches, keeping the centre still', () => {
        const { view } = mount();
        const move = pinch(
            view,
            [
                [100, 100],
                [200, 100],
            ],
            [
                [50, 100],
                [250, 100],
            ],
        );
        assert.equal(view.get('scale'), 1);
        // The point under the fingers (150,100 at half size) was content
        // point (300,200); at full size it is scrolled back under them.
        assert.equal(view.get('scrollLeft'), 150);
        assert.equal(view.get('scrollTop'), 100);
        assert.equal(move.defaultPrevented, true);
        assert.equal(move.propagationStopped, true);
    });

    test('limits the scale while pinching', () => {
        const { view } = mount();
        pinch(
            view,
            [
                [100, 100],
                [110, 100],
            ],
            [
                [0, 100],
                [1000, 100],
            ],
        );
        assert.equal(view.get('scale'), 3, 'maxScale');

        const other = mount().view;
        pinch(
            other,
            [
                [0, 100],
                [1000, 100],
            ],
            [
                [100, 100],
                [101, 100],
            ],
        );
        assert.equal(other.get('scale'), 0.25, 'half of minScale');
    });

    test('a single touch move is not a pinch', () => {
        const { view } = mount();
        const move = makeEvent('touchmove', {
            touches: touches([10, 10]),
            changedTouches: [],
        });
        view.fire('touchmove', move);
        assert.equal(view.get('scale'), 0.5);
        assert.equal(move.defaultPrevented, false);
    });

    test('inside a scroll view, scrolls the parent vertically', () => {
        const scrollView = new ScrollView({ positioning: 'relative' });
        const { view } = mount({
            parent: scrollView,
            mixin: { positioning: 'relative' },
        });
        scrollView.get('layer').offsetHeight = 500;
        scrollView.didResize();
        pinch(
            view,
            [
                [100, 100],
                [200, 100],
            ],
            [
                [50, 100],
                [250, 100],
            ],
        );
        assert.equal(scrollView.get('scrollPaddingY'), 500, 'room to zoom');
        assert.equal(scrollView.get('scrollTop'), 100);
        assert.equal(view.get('scrollTop'), 0);
        assert.equal(view.get('scrollLeft'), 150);
    });
});
