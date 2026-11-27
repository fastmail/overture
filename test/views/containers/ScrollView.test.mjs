import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { document, flush, installKbShortcuts, makeEvent } from '../helpers.mjs';

const kbShortcuts = await installKbShortcuts();

const { View } = await import('../../../source/views/View.js');
const { RootView } = await import('../../../source/views/RootView.js');
const { ScrollView } =
    await import('../../../source/views/containers/ScrollView.js');

const makeRootView = () => {
    const node = document.createElement('div');
    document.body.appendChild(node);
    return new RootView(node);
};

const mount = (mixin) => {
    const root = makeRootView();
    const scrollView = new ScrollView(mixin);
    root.insertView(scrollView);
    const layer = scrollView.get('layer');
    return { root, scrollView, layer };
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const nextFrameAndLoop = async () => {
    await tick();
    await tick();
};

describe('ScrollView layer', () => {
    test('fills its parent and shows a vertical scrollbar by default', () => {
        const view = new ScrollView();
        assert.deepEqual(view.get('layerStyles'), {
            position: 'absolute',
            top: 0,
            left: 0,
            bottom: 0,
            right: 0,
            overflowX: 'hidden',
            overflowY: 'auto',
        });
        assert.equal(view.render().get('layer').tabIndex, -1);
        assert.equal(view.get('isFixedDimensions'), true);
    });

    test('scrollbars follow showScrollbarX/Y', () => {
        const view = new ScrollView({
            showScrollbarX: true,
            showScrollbarY: false,
        });
        const styles = view.get('layerStyles');
        assert.equal(styles.overflowX, 'auto');
        assert.equal(styles.overflowY, 'hidden');
    });

    test('relative positioning is not fixed dimensions', () => {
        const view = new ScrollView({ positioning: 'relative' });
        assert.equal(view.get('isFixedDimensions'), false);
    });
});

describe('ScrollView safe area', () => {
    test('pads the bottom for the safe area, keeping children above it', () => {
        const { root, scrollView, layer } = mount();
        const padding = layer.lastChild;
        assert.equal(padding.className, 'v-Scroll-safeAreaPadding');
        assert.equal(padding.style.height, '0px');

        const child = new View();
        scrollView.insertView(child);
        assert.equal(layer.lastChild, padding);
        assert.equal(padding.previousSibling, child.get('layer'));

        root.set('safeAreaInsetBottom', 34);
        assert.equal(padding.style.height, '34px');
        scrollView.set('scrollPaddingY', 50);
        assert.equal(padding.style.height, '50px');
    });

    test('removes the padding and stops observing on leaving the document', () => {
        const { root, scrollView, layer } = mount();
        root.removeView(scrollView);
        assert.equal(layer.childNodes.length, 0);
        assert.doesNotThrow(() => root.set('safeAreaInsetBottom', 10));
    });

    test('has no padding without a vertical scrollbar or fixed size', () => {
        assert.equal(
            mount({ showScrollbarY: false }).layer.childNodes.length,
            0,
        );
        assert.equal(
            mount({ positioning: 'relative' }).layer.childNodes.length,
            0,
        );
    });
});

describe('ScrollView scrolling', () => {
    test('scrollTo sets the position, rounded and non-negative, and fires scrollend', () => {
        const { scrollView, layer } = mount();
        let scrollends = 0;
        scrollView.on('scrollend', { fn: () => (scrollends += 1) }, 'fn');
        scrollView.scrollTo(-10, 40.6);
        assert.equal(scrollView.get('scrollLeft'), 0);
        assert.equal(scrollView.get('scrollTop'), 41);
        assert.equal(scrollends, 1);
        flush();
        assert.equal(layer.scrollTop, 41);
    });

    test('scrollBy is relative and reports whether it moved', () => {
        const { scrollView } = mount();
        scrollView.scrollTo(0, 100);
        assert.equal(scrollView.scrollBy(0, 50), true);
        assert.equal(scrollView.get('scrollTop'), 150);
        assert.equal(scrollView.scrollBy(0, 0), false);
        scrollView.scrollBy(0, -500);
        assert.equal(scrollView.get('scrollTop'), 0);
    });

    test('line scrolling moves 40px at a time', () => {
        const { scrollView } = mount();
        scrollView.scrollLine();
        scrollView.scrollLine();
        assert.equal(scrollView.get('scrollTop'), 80);
        scrollView.reverseScrollLine();
        assert.equal(scrollView.get('scrollTop'), 40);
    });

    test('page scrolling animates by the height less 50px', () => {
        const calls = [];
        const { scrollView, layer } = mount({
            scrollTo(x, y, withAnimation) {
                calls.push([x, y, withAnimation]);
            },
        });
        layer.offsetHeight = 300;
        scrollView.didResize();
        scrollView.scrollPage();
        scrollView.reverseScrollPage();
        assert.deepEqual(calls, [
            [0, 250, true],
            [0, -250, true],
        ]);
    });

    test('syncs back the position when the layer scrolls', () => {
        const { scrollView, layer } = mount();
        layer.scrollTop = 120;
        layer.scrollLeft = 5;
        const event = makeEvent('scroll', { target: layer });
        scrollView.handleEvent(event);
        assert.equal(scrollView.get('scrollTop'), 120);
        assert.equal(scrollView.get('scrollLeft'), 5);
        assert.equal(event.propagationStopped, true);
    });

    test('does not sync back over a pending redraw', () => {
        const { scrollView, layer } = mount();
        scrollView.scrollTo(0, 80);
        layer.scrollTop = 10;
        scrollView.syncBackScroll();
        assert.equal(scrollView.get('scrollTop'), 80);
    });

    test('restores the layer’s scroll position on re-entering the document', () => {
        const { root, scrollView, layer } = mount();
        scrollView.scrollTo(0, 200);
        flush();
        root.removeView(scrollView);
        layer.scrollTop = 0;
        root.insertView(scrollView);
        flush();
        assert.equal(layer.scrollTop, 200);
    });

    test('scrollToView only scrolls when asked if the view is hidden', () => {
        const { scrollView, layer } = mount();
        layer.offsetHeight = 100;
        scrollView.didResize();
        const child = new View();
        scrollView.insertView(child);
        const childLayer = child.get('layer');
        childLayer.offsetHeight = 20;
        child.didResize();

        childLayer.rect.top = 50;
        scrollView.scrollToView(child, null, false, true);
        assert.equal(scrollView.get('scrollTop'), 0, 'already visible');

        childLayer.rect.top = 150;
        scrollView.scrollToView(child, { y: 5 }, false, true);
        assert.equal(scrollView.get('scrollTop'), 75);

        // Now scrolled by 75, the child is drawn 75px further up.
        childLayer.rect.top = 75;
        scrollView.scrollToView(child, { x: 2, y: 3 });
        assert.deepEqual(
            [scrollView.get('scrollLeft'), scrollView.get('scrollTop')],
            [2, 153],
        );
    });

    test('animated scrolls are skipped out of the document', () => {
        const view = new ScrollView();
        view.render();
        view.scrollTo(0, 60, true);
        assert.equal(view.get('scrollTop'), 60);
        assert.equal(view.get('isAnimating'), false);
    });

    test('ignores native scrollend events while animating', () => {
        const { scrollView, layer } = mount();
        let scrollends = 0;
        scrollView.on('scrollend', { fn: () => (scrollends += 1) }, 'fn');
        scrollView.set('isAnimating', true);
        scrollView.handleEvent(makeEvent('scrollend', { target: layer }));
        assert.equal(scrollends, 0);
        scrollView.didAnimate();
        assert.equal(scrollView.get('isAnimating'), false);
        assert.equal(scrollends, 1);
    });
});

describe('ScrollView scroll snap', () => {
    test('suspends scroll snapping while scrolling programmatically', async () => {
        const { scrollView, layer } = mount();
        await nextFrameAndLoop();
        flush();
        layer.style.scrollSnapType = 'y mandatory';
        scrollView.pauseScrollSnap();
        scrollView.pauseScrollSnap();
        assert.equal(layer.style.scrollSnapType, 'none');
        scrollView.resumeScrollSnap();
        await nextFrameAndLoop();
        flush();
        assert.equal(layer.style.scrollSnapType, 'none', 'still paused once');
        scrollView.resumeScrollSnap();
        await nextFrameAndLoop();
        flush();
        assert.equal(layer.style.scrollSnapType, 'y mandatory');
    });
});

describe('ScrollView keyboard and focus', () => {
    test('registers its keys while in the document', () => {
        const keys = { PageDown: 'scrollPage', ArrowUp: 'reverseScrollLine' };
        const { root, scrollView } = mount({ keys });
        const mine = () =>
            [...kbShortcuts.registered]
                .filter(([, list]) => list.some(([o]) => o === scrollView))
                .map(([key, list]) => [
                    key,
                    list.find(([o]) => o === scrollView)[1],
                ])
                .sort();
        assert.deepEqual(mine(), [
            ['ArrowUp', 'reverseScrollLine'],
            ['PageDown', 'scrollPage'],
        ]);
        root.removeView(scrollView);
        assert.deepEqual(mine(), []);
    });

    test('listens for layer scroll events only while in the document', () => {
        const { root, scrollView, layer } = mount();
        const listening = () =>
            layer.listenersFor('scroll').some((l) => l.listener === scrollView);
        assert.equal(listening(), true);
        root.removeView(scrollView);
        assert.equal(listening(), false);
    });

    test('drops its tab index while focus is inside it', () => {
        const { scrollView, layer } = mount();
        const input = document.createElement('input');
        layer.appendChild(input);
        scrollView.fire('focus', makeEvent('focus', { target: input }));
        assert.equal(layer.hasAttribute('tabIndex'), false);
        scrollView.fire('blur', makeEvent('blur', { target: input }));
        assert.equal(layer.tabIndex, -1);
    });

    test('focus focuses the layer', () => {
        const { scrollView, layer } = mount();
        scrollView.focus();
        assert.equal(document.activeElement, layer);
    });
});
