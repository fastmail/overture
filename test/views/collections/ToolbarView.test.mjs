import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { flush, installKbShortcuts, makeRoot } from '../helpers.mjs';

const kbShortcuts = await installKbShortcuts();

const i18n = await import('../../../source/localisation/i18n.js');
const { Locale } = await import('../../../source/localisation/Locale.js');
i18n.addLocale(new Locale({ code: 'en' }));
i18n.setLocale('en');

const { isDestroyed } = await import('../../../source/core/Core.js');
const { View } = await import('../../../source/views/View.js');
const { ToolbarView, OverflowMenuView } =
    await import('../../../source/views/collections/ToolbarView.js');

const button = (name, mixin) =>
    new View(
        Object.assign(
            {
                layerTag: 'button',
                name,
                draw() {
                    return [name];
                },
            },
            mixin,
        ),
    );

// Names of the toolbar's top-level nodes: buttons by name, the divider as
// '-', the flex spacer as '|' and the overflow button as 'overflow'.
const layout = (toolbar) =>
    toolbar.get('layer').childNodes.map((node) => {
        if (node.className === 'v-Toolbar-divider') {
            return '-';
        }
        if (node.className === 'v-Toolbar-flex') {
            return '|';
        }
        const view = toolbar
            .get('childViews')
            .find((child) => child.get('layer') === node);
        return view instanceof OverflowMenuView ? 'overflow' : view.get('name');
    });

const overflowNames = (toolbar) =>
    toolbar
        .getView('overflow')
        .get('menuView')
        .get('options')
        .map((view) => view.get('name'));

const makeToolbar = (mixin) => {
    const toolbar = new ToolbarView(mixin);
    toolbar.registerViews({
        a: button('a'),
        b: button('b'),
        c: button('c'),
        d: button('d'),
    });
    return toolbar;
};

describe('ToolbarView configs', () => {
    test('draws the left and right config either side of a flex spacer', () => {
        const toolbar = makeToolbar();
        toolbar.registerConfig('standard', {
            left: ['a', '-', 'b'],
            right: ['c'],
        });
        makeRoot(View).insertView(toolbar);
        assert.equal(toolbar.get('layer').className, 'v-Toolbar');
        assert.deepEqual(layout(toolbar), ['a', '-', 'b', '|', 'c']);
        assert.equal(toolbar.getView('a').get('parentView'), toolbar);
    });

    test('moves the items after a * into an overflow menu', () => {
        const toolbar = makeToolbar();
        toolbar.registerConfig('standard', {
            left: ['a', '*', 'b', 'c'],
            right: [],
        });
        makeRoot(View).insertView(toolbar);
        assert.deepEqual(layout(toolbar), ['a', 'overflow', '|']);
        assert.deepEqual(overflowNames(toolbar), ['b', 'c']);
        assert.equal(toolbar.getView('b').get('parentView'), null);
    });

    test('switching config redraws only what changed', () => {
        const toolbar = makeToolbar();
        toolbar.registerConfigs({
            standard: { left: ['a', 'b'], right: ['c'] },
            other: { left: ['a', 'd'], right: ['b'] },
        });
        makeRoot(View).insertView(toolbar);
        const aLayer = toolbar.getView('a').get('layer');

        toolbar.set('config', 'other');
        flush();
        assert.deepEqual(layout(toolbar), ['a', 'd', '|', 'b']);
        assert.equal(toolbar.get('layer').firstChild, aLayer);
        assert.equal(toolbar.getView('c').get('parentView'), null);
        assert.equal(toolbar.getView('b').get('isInDocument'), true);

        toolbar.set('config', 'standard');
        flush();
        assert.deepEqual(layout(toolbar), ['a', 'b', '|', 'c']);
    });

    test('an unknown config falls back to standard', () => {
        const toolbar = makeToolbar();
        toolbar.registerConfig('standard', { left: ['a'], right: ['b'] });
        toolbar.set('config', 'missing');
        assert.deepEqual(toolbar.get('leftConfig'), ['a']);
        assert.deepEqual(toolbar.get('rightConfig'), ['b']);
        assert.equal(toolbar.getConfig('missing'), null);
    });

    test('registering the current config recomputes the sides', () => {
        const toolbar = makeToolbar();
        toolbar.registerConfig('standard', { left: ['a'], right: [] });
        makeRoot(View).insertView(toolbar);
        toolbar.registerConfig('standard', { left: ['b', 'a'], right: [] });
        flush();
        assert.deepEqual(layout(toolbar), ['b', 'a', '|']);
    });

    test('destroy only destroys views not shown elsewhere', () => {
        const toolbar = makeToolbar();
        toolbar.registerConfig('standard', { left: ['a'], right: [] });
        toolbar.render();
        const elsewhere = new View();
        elsewhere.insertView(toolbar.getView('b'));
        toolbar.destroy();
        assert.equal(isDestroyed(toolbar.getView('c')), true);
        assert.equal(isDestroyed(toolbar.getView('b')), false);
    });
});

describe('ToolbarView preventOverlap', () => {
    /*
        Sets widths the toolbar will measure: each named view's offsetWidth,
        and, via the overflow button's left edge (the first measured layer),
        the divider width.
    */
    const setup = (config, { width, widths, divider = 0, mixin }) => {
        const toolbar = makeToolbar(
            Object.assign({ preventOverlap: true }, mixin),
        );
        toolbar.registerView('spacer', button('spacer', { isSpacer: true }));
        toolbar.registerConfig('standard', config);
        for (const [name, px] of Object.entries(widths)) {
            const layer = toolbar.getView(name).render().get('layer');
            layer.offsetWidth = px;
        }
        toolbar.getView('overflow').render().get('layer').rect.left = divider;
        toolbar.render().get('layer').computedWidth = width + 'px';
        makeRoot(View).insertView(toolbar);
        flush();
        return toolbar;
    };

    const widths = { a: 100, b: 100, c: 100, d: 100, overflow: 50, spacer: 0 };

    test('shows everything that fits', () => {
        const toolbar = setup(
            { left: ['a', 'b'], right: ['c'] },
            { width: 400, widths },
        );
        assert.deepEqual(layout(toolbar), ['a', 'b', '|', 'c']);
    });

    test('moves what does not fit into the overflow menu', () => {
        // 300 - 20 gap - 300 of buttons < 0; with the 50px More button only
        // a and b fit.
        const toolbar = setup(
            { left: ['a', 'b', 'c'], right: [] },
            { width: 300, widths },
        );
        assert.deepEqual(layout(toolbar), ['a', 'b', 'overflow', '|']);
        assert.deepEqual(overflowNames(toolbar), ['c']);
    });

    test('reserves room for the right side first', () => {
        const toolbar = setup(
            { left: ['a', 'b', 'c'], right: ['d'] },
            { width: 400, widths },
        );
        assert.deepEqual(layout(toolbar), ['a', 'b', 'overflow', '|', 'd']);
    });

    test('counts dividers towards the width', () => {
        const toolbar = setup(
            { left: ['a', '-', 'b', 'c'], right: [] },
            { width: 250, widths, divider: 10 },
        );
        assert.deepEqual(layout(toolbar), ['a', '-', 'overflow', '|']);
        assert.deepEqual(overflowNames(toolbar), ['b', 'c']);
    });

    test('moves the button before a divider the cut falls on', () => {
        // 175 - 20 gap - 50 More leaves 105: room for a (100), but not the
        // divider after it, so a goes too rather than sit against More.
        const toolbar = setup(
            { left: ['a', '-', 'b', 'c'], right: [] },
            { width: 175, widths, divider: 10 },
        );
        assert.deepEqual(layout(toolbar), ['overflow', '|']);
        assert.deepEqual(overflowNames(toolbar), ['a', 'b', 'c']);
    });

    test('moves everything into the menu if nothing fits', () => {
        const toolbar = setup(
            { left: ['a', 'b'], right: [] },
            { width: 100, widths },
        );
        assert.deepEqual(layout(toolbar), ['overflow', '|']);
        assert.deepEqual(overflowNames(toolbar), ['a', 'b']);
    });

    test('keeps spacers in the toolbar, out of the menu', () => {
        // The cut falls on the 10px spacer.
        const toolbar = setup(
            { left: ['a', 'spacer', 'b', 'c'], right: [] },
            { width: 175, widths: { ...widths, spacer: 10 } },
        );
        assert.deepEqual(layout(toolbar), ['a', 'spacer', 'overflow', '|']);
        assert.deepEqual(overflowNames(toolbar), ['b', 'c']);
    });

    test('a * still forces the rest into the menu', () => {
        const toolbar = setup(
            { left: ['a', '*', 'b'], right: [] },
            { width: 1000, widths },
        );
        assert.deepEqual(layout(toolbar), ['a', 'overflow', '|']);
        assert.deepEqual(overflowNames(toolbar), ['b']);
    });

    test('widening the toolbar brings items back out of the menu', () => {
        const toolbar = setup(
            { left: ['a', 'b', 'c'], right: [] },
            { width: 300, widths },
        );
        toolbar.get('layer').computedWidth = '400px';
        toolbar.didResize();
        flush();
        assert.deepEqual(layout(toolbar), ['a', 'b', 'c', '|']);
    });
});

describe('ToolbarView overflow menu shortcuts', () => {
    test('registers the shortcuts of items in the menu while shown', () => {
        const toolbar = new ToolbarView();
        toolbar.registerViews({
            a: button('a'),
            b: button('b', { shortcut: 'Cmd-b x' }),
        });
        toolbar.registerConfig('standard', {
            left: ['a', '*', 'b'],
            right: [],
        });
        const root = makeRoot(View);
        root.insertView(toolbar);
        const overflow = toolbar.getView('overflow');
        const keys = [...kbShortcuts.registered.keys()].filter((key) =>
            kbShortcuts.registered
                .get(key)
                .some(
                    ([object, method]) =>
                        object === overflow && method === 'activateButton',
                ),
        );
        assert.equal(keys.length, 2);
        assert.ok(keys.includes('x'));

        root.removeView(toolbar);
        for (const list of kbShortcuts.registered.values()) {
            assert.ok(list.every(([object]) => object !== overflow));
        }
    });
});
