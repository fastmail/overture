import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { byClass, document, findAll, mount, unmount } from './helpers.mjs';

const { ShortcutView, ShortcutOverlayView } =
    await import('../../../source/views/controls/ShortcutOverlayView.js');
const { View } = await import('../../../source/views/View.js');

const keyTexts = (view) =>
    findAll(view.get('layer'), byClass('v-Shortcut-key')).map(
        (node) => node.textContent,
    );

// Computed position/z-index per element; everything else is static.
const computedStyles = new Map();
window.getComputedStyle = (element) => ({
    getPropertyValue: (name) =>
        (computedStyles.get(element) || {})[name] ??
        (name === 'position' ? 'static' : 'auto'),
});

const makeTarget = (rect, parent = document.body) => {
    const node = document.createElement('button');
    node.rect = rect;
    parent.appendChild(node);
    return node;
};

const viewTargeting = (targets) =>
    new View({ getShortcutTarget: () => targets });

describe('ShortcutView', () => {
    test('splits a key combination into one span per key', () => {
        const view = new ShortcutView({ key: 'Ctrl-k' }).render();
        assert.deepEqual(keyTexts(view), ['Ctrl-', 'K']);
    });

    test('draws a single character as plain text', () => {
        const view = new ShortcutView({ key: 'k' }).render();
        assert.deepEqual(keyTexts(view), []);
        assert.equal(view.get('layer').textContent, 'K');
    });

    test('formats named keys for display', () => {
        const view = new ShortcutView({ key: 'Escape' }).render();
        assert.deepEqual(keyTexts(view), ['Esc']);
    });
});

describe('ShortcutOverlayView', () => {
    test('draws a badge beside each target of the active handlers', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        computedStyles.set(container, {
            'position': 'absolute',
            'z-index': '10',
        });
        const save = makeTarget(
            { top: 10, bottom: 30, left: 0, right: 50, height: 20, width: 50 },
            container,
        );
        const shadowed = viewTargeting(makeTarget({}));
        const overlay = new ShortcutOverlayView({
            shortcuts: {
                _shortcuts: {
                    // The last handler registered for a key is the active one
                    'Ctrl-s': [
                        [shadowed, 'activate'],
                        [viewTargeting(save), 'activate'],
                    ],
                },
            },
        }).render();
        const [badge, ...rest] = overlay.get('childViews');
        assert.deepEqual(rest, []);
        assert.ok(badge instanceof ShortcutView);
        assert.equal(badge.get('key'), 'Ctrl-s');
        assert.equal(badge.get('target'), save);
        assert.deepEqual(badge.get('layout'), {
            left: 50,
            top: 20,
            zIndex: 11,
        });
        container.remove();
    });

    test('a badge on an unpositioned target sits at z-index 1', () => {
        const target = makeTarget({ bottom: 10, height: 10, right: 5 });
        const overlay = new ShortcutOverlayView({
            shortcuts: { _shortcuts: { k: [[viewTargeting(target), 'go']] } },
        }).render();
        assert.equal(overlay.get('childViews')[0].get('layout').zIndex, 1);
        target.remove();
    });

    test('skips non-view handlers and missing targets; expands arrays', () => {
        const a = makeTarget({});
        const b = makeTarget({});
        const overlay = new ShortcutOverlayView({
            shortcuts: {
                _shortcuts: {
                    a: [[{ getShortcutTarget: () => a }, 'go']],
                    b: [[viewTargeting(null), 'go']],
                    c: [[viewTargeting([a, null, b]), 'go']],
                },
            },
        }).render();
        assert.deepEqual(
            overlay
                .get('childViews')
                .map((view) => [view.get('key'), view.get('target')]),
            [
                ['c', a],
                ['c', b],
            ],
        );
        a.remove();
        b.remove();
    });

    test('redraws with the current shortcuts each time it is shown', () => {
        const target = makeTarget({});
        const shortcuts = { _shortcuts: {} };
        const overlay = mount(new ShortcutOverlayView({ shortcuts }));
        assert.equal(overlay.get('childViews').length, 0);
        unmount(overlay);
        shortcuts._shortcuts.q = [[viewTargeting(target), 'go']];
        mount(overlay);
        assert.deepEqual(
            overlay.get('childViews').map((view) => view.get('key')),
            ['q'],
        );
        unmount(overlay);
        target.remove();
    });
});
