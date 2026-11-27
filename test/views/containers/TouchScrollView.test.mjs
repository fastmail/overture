import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { document, flush, makeEvent } from '../helpers.mjs';

const { View } = await import('../../../source/views/View.js');
const { RootView } = await import('../../../source/views/RootView.js');
const { ViewEventsController } =
    await import('../../../source/views/ViewEventsController.js');
const { TouchScrollAnimator, TouchScrollView } =
    await import('../../../source/views/containers/TouchScrollView.js');

const mounted = [];
afterEach(() => {
    // Stop any animation or drag left registered by a test.
    for (const view of mounted.splice(0)) {
        const animator = view.get('scrollAnimation');
        animator.stop();
        ViewEventsController.removeEventTarget(animator);
    }
});

// A 200px tall viewport on to 1000px of content.
const mount = (mixin) => {
    const node = document.createElement('div');
    document.body.appendChild(node);
    const root = new RootView(node);
    const view = new TouchScrollView(mixin);
    view.render();
    Object.assign(view.get('layer'), {
        offsetWidth: 300,
        offsetHeight: 200,
        scrollWidth: 300,
        scrollHeight: 1000,
    });
    root.insertView(view);
    mounted.push(view);
    return { root, view, contents: view.get('layer').firstChild };
};

let time = 0;
const touchEvent = (type, x, y, { id = 1, dt = 16 } = {}) => {
    time += dt;
    const touch = { clientX: x, clientY: y, identifier: id };
    return makeEvent(type, {
        touches: type === 'touchend' ? [] : [touch],
        changedTouches: [touch],
        timeStamp: time,
    });
};

describe('TouchScrollView layout', () => {
    test('clips its content and draws children inside a scroll container', () => {
        const child = new View();
        const view = new TouchScrollView({ childViews: [child] });
        assert.equal(view.get('layerStyles').overflow, 'hidden');
        view.render();
        const contents = view.get('layer').firstChild;
        assert.equal(contents.className, 'v-TouchScroll-contents');
        assert.equal(child.get('layer').parentNode, contents);

        const later = new View();
        view.insertView(later);
        assert.equal(later.get('layer').parentNode, contents);
    });

    test('scroll limits come from the content and viewport sizes', () => {
        const { view } = mount();
        assert.equal(view.get('maxScrollY'), 800);
        assert.equal(view.get('maxScrollX'), 0, 'no horizontal scrolling');
    });
});

describe('TouchScrollView scrollTo', () => {
    test('clamps to the scrollable range and translates the content', () => {
        const { view, contents } = mount();
        view.scrollTo(0, 5000);
        assert.equal(view.get('scrollTop'), 800);
        flush();
        assert.equal(contents.style.transform, 'translate3d(0px,-800px,0)');
        view.scrollTo(0, -50);
        assert.equal(view.get('scrollTop'), 0);
    });

    test('an infinite view is not clamped', () => {
        const { view } = mount();
        view.isInfinite = true;
        view.scrollTo(0, 5000);
        assert.equal(view.get('scrollTop'), 5000);
    });

    test('scrollBy and scrollLine work relative to the position', () => {
        const { view } = mount();
        view.scrollBy(0, 100);
        view.scrollLine();
        assert.equal(view.get('scrollTop'), 140);
    });
});

describe('TouchScrollView dragging', () => {
    test('a vertical drag scrolls the content with the finger', () => {
        const { view, contents } = mount();
        const start = touchEvent('touchstart', 100, 300);
        view.fire('touchstart', start);
        // Past the 5px dead zone: starts dragging, but doesn't move yet.
        const first = touchEvent('touchmove', 100, 290);
        view.fire('touchmove', first);
        assert.equal(view.get('scrollTop'), 0);
        assert.equal(first.defaultPrevented, true);

        view.fire('touchmove', touchEvent('touchmove', 102, 250));
        assert.equal(view.get('scrollTop'), 40);
        flush();
        assert.equal(contents.style.transform, 'translate3d(0px,-40px,0)');
    });

    test('drags stop at the edges without bounce', () => {
        const { view } = mount();
        view.fire('touchstart', touchEvent('touchstart', 100, 300));
        view.fire('touchmove', touchEvent('touchmove', 100, 310));
        view.fire('touchmove', touchEvent('touchmove', 100, 400));
        assert.equal(view.get('scrollTop'), 0, 'can’t pull past the top');
        view.fire('touchmove', touchEvent('touchmove', 100, -2000));
        assert.equal(view.get('scrollTop'), 800);
    });

    test('a mostly horizontal drag on a vertical view is left alone', () => {
        const { view } = mount();
        view.fire('touchstart', touchEvent('touchstart', 100, 300));
        view.fire('touchmove', touchEvent('touchmove', 130, 296));
        view.fire('touchmove', touchEvent('touchmove', 160, 200));
        assert.equal(view.get('scrollTop'), 0);
    });

    test('ignores touches other than the one being tracked', () => {
        const { view } = mount();
        view.fire('touchstart', touchEvent('touchstart', 100, 300));
        view.fire('touchmove', touchEvent('touchmove', 100, 280));
        view.fire('touchmove', touchEvent('touchmove', 100, 100, { id: 2 }));
        assert.equal(view.get('scrollTop'), 0);
    });

    test('a slow release ends the drag without momentum', () => {
        const { view } = mount();
        const animator = view.get('scrollAnimation');
        view.fire('touchstart', touchEvent('touchstart', 100, 300));
        view.fire('touchmove', touchEvent('touchmove', 100, 290));
        view.fire('touchmove', touchEvent('touchmove', 100, 289, { dt: 500 }));
        view.fire('touchend', touchEvent('touchend', 100, 289, { dt: 500 }));
        assert.equal(animator.isRunning, false);
        assert.equal(
            ViewEventsController._eventTargets.some(([, t]) => t === animator),
            false,
        );
    });

    test('a flick keeps scrolling after release', () => {
        const { view } = mount();
        const animator = view.get('scrollAnimation');
        view.fire('touchstart', touchEvent('touchstart', 100, 300));
        view.fire('touchmove', touchEvent('touchmove', 100, 290));
        view.fire('touchmove', touchEvent('touchmove', 100, 250));
        view.fire('touchmove', touchEvent('touchmove', 100, 200));
        view.fire('touchend', touchEvent('touchend', 100, 200));
        assert.equal(animator.isRunning, true);
        assert.ok(animator._velocityY > 1);
    });

    test('allowDefaultTouch leaves touchmove default behaviour alone', () => {
        const { view } = mount();
        view.allowDefaultTouch = true;
        view.fire('touchstart', touchEvent('touchstart', 100, 300));
        const move = touchEvent('touchmove', 100, 280);
        view.fire('touchmove', move);
        assert.equal(move.defaultPrevented, false);
    });
});

describe('TouchScrollAnimator', () => {
    const makeAnimator = (props) => {
        const positions = [];
        const animator = new TouchScrollAnimator(
            Object.assign(
                {
                    object: {
                        isInfinite: false,
                        allowBounce: false,
                        setXY: (x, y) => positions.push([x, y]),
                    },
                    syncDimensions() {},
                },
                props,
            ),
        );
        return { animator, positions };
    };

    test('shouldStartScroll waits out the dead zone, then picks an axis', () => {
        const { animator } = makeAnimator({ mayScrollX: true });
        assert.equal(animator.shouldStartScroll(3, 4), 0, 'wait');
        assert.equal(animator.shouldStartScroll(10, 4), 1, 'scroll');
        assert.equal(animator._enableScrollX, true);
        assert.equal(animator._enableScrollY, false);
        assert.equal(animator.shouldStartScroll(4, -10), 1);
        assert.equal(animator._enableScrollX, false);
        assert.equal(animator._enableScrollY, true);
    });

    test('without direction locking, each axis that moved 3px scrolls', () => {
        const { animator } = makeAnimator({
            mayScrollX: true,
            lockScrollDirection: false,
        });
        assert.equal(animator.shouldStartScroll(4, 6), 1);
        assert.equal(animator._enableScrollX, true);
        assert.equal(animator._enableScrollY, true);
        assert.equal(animator.shouldStartScroll(1, 6), 1);
        assert.equal(animator._enableScrollX, false);
    });

    test('refuses to scroll an axis the view cannot scroll', () => {
        const { animator } = makeAnimator({ mayScrollY: false });
        assert.equal(animator.shouldStartScroll(0, 20), 2, 'no scroll');
    });

    test('deceleration moves by the velocity and stops at the bounds', () => {
        const { animator, positions } = makeAnimator({ maxY: 100 });
        animator.currentY = 50;
        animator._velocityY = 30;
        assert.equal(animator.drawDecelerationFrame(1000), true);
        assert.deepEqual(positions, [[0, 80]]);
        assert.equal(animator._velocityY, 30, 'no friction on first frame');

        assert.equal(animator.drawDecelerationFrame(1016), false);
        assert.deepEqual(positions[1], [0, 100], 'clamped at the end');
        assert.equal(animator._velocityY, 0);
    });

    test('friction scales with the time between frames', () => {
        const { animator } = makeAnimator({ maxY: 10000 });
        animator._velocityY = 30;
        animator.drawDecelerationFrame(1000);
        animator.drawDecelerationFrame(1000 + 1000 / 60);
        assert.ok(Math.abs(animator._velocityY - 30 * 0.965) < 1e-9);
        animator.drawDecelerationFrame(1000 + 3000 / 60);
        assert.ok(Math.abs(animator._velocityY - 30 * 0.965 ** 3) < 1e-9);
    });

    test('with bounce, decelerates back inside the bounds', () => {
        const { animator, positions } = makeAnimator({ maxY: 100 });
        animator.object.allowBounce = true;
        animator.currentY = 130;
        animator._velocityY = 0;
        let frames = 0;
        let t = 1000;
        while (animator.drawDecelerationFrame((t += 16)) && frames < 500) {
            frames += 1;
        }
        assert.ok(frames < 500, 'settles');
        assert.deepEqual(positions.at(-1), [0, 100]);
    });
});
