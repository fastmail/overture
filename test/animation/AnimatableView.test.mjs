import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { Easing, makeElement } from './helpers.mjs';

const { AnimatableView } =
    await import('../../source/animation/AnimatableView.js');
const { Class } = await import('../../source/core/Core.js');
const { Obj } = await import('../../source/foundation/Object.js');

const { linear } = Easing;

// Stands in for an O.View with the mixin: just the layer, its styles and
// whether it is in the document, counting the resizes it reports.
const LayerView = Class({
    Name: 'LayerView',
    Extends: Obj,
    Mixin: AnimatableView,
    isInDocument: true,
    resizes: 0,
    parentViewDidResize() {
        this.resizes += 1;
    },
});

const makeView = (props) => {
    const view = new LayerView({ layer: makeElement(), ...props });
    view.changes = 0;
    view.addObserverForKey('animating', view, 'countChange');
    view.countChange = () => {
        view.changes += 1;
    };
    return view;
};

// As O.View#redrawLayer does: set the new styles, then redraw from the old.
const restyle = (view, layerStyles) => {
    const oldStyles = view.get('layerStyles') || null;
    view.set('layerStyles', layerStyles);
    view.redrawLayerStyles(view.get('layer'), oldStyles);
};

describe('AnimatableView', () => {
    test('animates a change in layer styles', () => {
        const view = makeView({
            layerStyles: { opacity: 0 },
            animateLayerDuration: 120,
            animateLayerEasing: linear,
        });
        restyle(view, { opacity: 1 });
        const layer = view.get('layer');
        assert.equal(view.get('animating'), 1);
        assert.equal(layer.animations.length, 1);
        assert.deepEqual(layer.animations[0].keyframes, [
            { opacity: '0' },
            { opacity: '1' },
        ]);
        assert.deepEqual(layer.animations[0].options, {
            duration: 120,
            easing: 'linear',
        });

        layer.animations[0].finish();
        assert.equal(view.get('animating'), 0);
        assert.equal(view.resizes, 0, 'opacity does not affect layout');
    });

    test('reports a resize once a layout change has animated', () => {
        const view = makeView({ layerStyles: { width: '100px' } });
        restyle(view, { width: '200px', opacity: 1 });
        assert.equal(view.resizes, 0, 'not until it finishes');
        view.get('layer').animations[0].finish();
        assert.equal(view.resizes, 1);
    });

    test('a transform does not report a resize', () => {
        const view = makeView({ layerStyles: { transform: 'none' } });
        restyle(view, { transform: 'translate3d(10px,0,0)' });
        view.get('layer').animations[0].finish();
        assert.equal(view.resizes, 0);
    });

    test('tells observers of animating even when nothing changed', () => {
        const view = makeView({ layerStyles: { opacity: 1 } });
        restyle(view, { opacity: 1 });
        assert.equal(view.get('layerAnimation').isRunning, false);
        assert.equal(view.get('animating'), 0);
        assert.equal(view.changes, 2, 'went up then down');
    });

    test('sets the styles straight away when not animating', () => {
        for (const props of [
            { animateLayer: false },
            { isInDocument: false },
        ]) {
            const view = makeView({
                layerStyles: { opacity: 0, left: '0px' },
                ...props,
            });
            const layer = view.get('layer');
            restyle(view, { opacity: 0.5, left: '0px' });
            assert.equal(layer.style.opacity, 0.5);
            assert.equal(layer.animations.length, 0);
            assert.equal(view.get('animating'), 0);
            assert.equal(view.resizes, 0, 'only opacity changed');

            restyle(view, { opacity: 0.5, left: '10px' });
            assert.equal(layer.style.left, '10px');
            assert.equal(view.resizes, 1, 'left affects layout');

            restyle(view, { opacity: 0.5 });
            assert.equal(view.resizes, 2, 'removing a layout style too');
        }
    });

    test('the first unanimated draw always reports a resize', () => {
        const view = makeView({ animateLayer: false });
        restyle(view, { opacity: 1 });
        assert.equal(view.resizes, 1);
    });

    test('resetting jumps to the end of the animation', () => {
        const view = makeView({ layerStyles: { opacity: 0 } });
        restyle(view, { opacity: 1 });
        const [webAnimation] = view.get('layer').animations;
        view.resetAnimation();
        assert.equal(webAnimation.isCancelled, true);
        assert.equal(view.get('layerAnimation').isRunning, false);
        assert.equal(view.get('animating'), 0);
        assert.equal(view.get('layer').style.opacity, 1);
    });
});
