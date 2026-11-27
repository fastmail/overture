import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import '../helpers.mjs';

const { SplitViewController, HORIZONTAL, BOTTOM_RIGHT } =
    await import('../../../source/views/containers/SplitViewController.js');

describe('SplitViewController pane layouts', () => {
    test('vertical split with a flexible left pane', () => {
        const controller = new SplitViewController({ staticPaneLength: 250 });
        assert.deepEqual(controller.get('topLeftLayout'), {
            top: 0,
            left: 0,
            right: 250,
            width: 'auto',
            bottom: 'auto',
            height: '100%',
        });
        assert.deepEqual(controller.get('bottomRightLayout'), {
            bottom: 0,
            right: 0,
            left: 'auto',
            width: 250,
            top: 'auto',
            height: '100%',
        });
    });

    test('vertical split with a flexible right pane', () => {
        const controller = new SplitViewController({
            flex: BOTTOM_RIGHT,
            staticPaneLength: 250,
        });
        assert.equal(controller.get('topLeftLayout').width, 250);
        assert.equal(controller.get('topLeftLayout').right, 'auto');
        assert.equal(controller.get('bottomRightLayout').left, 250);
        assert.equal(controller.get('bottomRightLayout').width, 'auto');
    });

    test('horizontal split with a flexible top pane', () => {
        const controller = new SplitViewController({
            direction: HORIZONTAL,
            staticPaneLength: 100,
        });
        assert.deepEqual(controller.get('topLeftLayout'), {
            top: 0,
            left: 0,
            right: 'auto',
            width: '100%',
            bottom: 100,
            height: 'auto',
        });
        assert.deepEqual(controller.get('bottomRightLayout'), {
            bottom: 0,
            right: 0,
            left: 'auto',
            width: '100%',
            top: 'auto',
            height: 100,
        });
    });

    test('horizontal split with a flexible bottom pane', () => {
        const controller = new SplitViewController({
            direction: HORIZONTAL,
            flex: BOTTOM_RIGHT,
            staticPaneLength: 100,
        });
        assert.equal(controller.get('topLeftLayout').height, 100);
        assert.equal(controller.get('bottomRightLayout').top, 100);
        assert.equal(controller.get('bottomRightLayout').height, 'auto');
    });

    test('layouts follow the static pane length and can be overridden', () => {
        const controller = new SplitViewController();
        controller.userDidResize(320);
        assert.equal(controller.get('staticPaneLength'), 320);
        assert.equal(controller.get('topLeftLayout').right, 320);

        const custom = { top: 10 };
        controller.set('topLeftLayout', custom);
        assert.equal(controller.get('topLeftLayout'), custom);
        assert.equal(controller.get('isResizing'), false);
    });
});
