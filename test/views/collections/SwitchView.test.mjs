import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { flush, makeRoot, textOf } from '../helpers.mjs';

const { isDestroyed } = await import('../../../source/core/Core.js');
const { create: el } = await import('../../../source/dom/Element.js');
const { Obj } = await import('../../../source/foundation/Object.js');
const { View } = await import('../../../source/views/View.js');
const { SwitchView, when, unless, choose } =
    await import('../../../source/views/collections/SwitchView.js');

const textView = (text) =>
    new View({
        layerTag: 'span',
        draw() {
            return [text];
        },
    });

// Renders [header, <switch>, footer] into a view in the document.
const mount = (makeSwitch) => {
    let switchView;
    const view = new View({
        draw() {
            return [
                el('header', ['H']),
                (switchView = makeSwitch()),
                el('footer', ['F']),
            ];
        },
    });
    const root = makeRoot(View);
    root.insertView(view);
    return { root, view, switchView, text: () => textOf(view.get('layer')) };
};

describe('SwitchView with when/unless', () => {
    test('shows the matching branch in place of its marker', () => {
        const state = new Obj({ flag: true });
        const yes = textView('yes');
        const no = textView('no');
        const { view, switchView, text } = mount(() =>
            when(state, 'flag').show([yes]).otherwise([no]).end(),
        );
        assert.equal(text(), 'HyesF');
        assert.equal(yes.get('parentView'), view);
        assert.equal(yes.get('isInDocument'), true);
        assert.equal(no.get('parentView'), null);
        assert.ok(switchView instanceof SwitchView);
        // The marker is a comment immediately before the branch.
        const marker = switchView.get('layer');
        assert.equal(marker.nodeType, 8);
        assert.equal(marker.nextSibling, yes.get('layer'));
    });

    test('switches branches when the bound value changes', () => {
        const state = new Obj({ flag: true });
        const yes = textView('yes');
        const no = textView('no');
        const { view, text } = mount(() =>
            when(state, 'flag').show([yes]).otherwise([no]).end(),
        );
        state.set('flag', false);
        flush();
        assert.equal(text(), 'HnoF');
        assert.equal(yes.get('parentView'), null);
        assert.equal(yes.get('isInDocument'), false);
        assert.equal(no.get('parentView'), view);
        assert.equal(no.get('isInDocument'), true);

        state.set('flag', true);
        flush();
        assert.equal(text(), 'HyesF');
    });

    test('unless shows the first branch when the value is falsy', () => {
        const state = new Obj({ flag: false });
        const { text } = mount(() =>
            unless(state, 'flag').show(['off']).otherwise(['on']).end(),
        );
        assert.equal(text(), 'HoffF');
        state.set('flag', true);
        flush();
        assert.equal(text(), 'HonF');
    });

    test('a transform picks the branch', () => {
        const state = new Obj({ count: 3 });
        const { text } = mount(() =>
            when(state, 'count', (count) => count > 5)
                .show(['many'])
                .otherwise(['few'])
                .end(),
        );
        assert.equal(text(), 'HfewF');
        state.set('count', 10);
        flush();
        assert.equal(text(), 'HmanyF');
    });

    test('a missing branch shows nothing', () => {
        const state = new Obj({ flag: false });
        const { text } = mount(() => when(state, 'flag').show(['yes']).end());
        assert.equal(text(), 'HF');
        state.set('flag', true);
        flush();
        assert.equal(text(), 'HyesF');
    });

    test('branches may mix views, elements and strings, in order', () => {
        const state = new Obj({ flag: true });
        const a = textView('a');
        const { text } = mount(() =>
            when(state, 'flag')
                .show([a, el('i', ['b']), 'c', [textView('d'), null]])
                .otherwise(['x'])
                .end(),
        );
        assert.equal(text(), 'HabcdF');
        state.set('flag', false);
        flush();
        assert.equal(text(), 'HxF');
        state.set('flag', true);
        flush();
        assert.equal(text(), 'HabcdF');
    });

    test('views nested in branch elements join the parent while shown', () => {
        const state = new Obj({ flag: true });
        let nested;
        const { view, text } = mount(() =>
            when(state, 'flag')
                .show([el('div', [(nested = textView('n'))])])
                .otherwise(['x'])
                .end(),
        );
        assert.equal(text(), 'HnF');
        assert.equal(nested.get('parentView'), view);
        assert.ok(view.get('childViews').includes(nested));
        assert.equal(nested.get('isInDocument'), true);

        state.set('flag', false);
        flush();
        assert.equal(nested.get('parentView'), null);
        assert.equal(view.get('childViews').includes(nested), false);
        assert.equal(nested.get('isInDocument'), false);

        state.set('flag', true);
        flush();
        assert.equal(nested.get('parentView'), view);
        assert.equal(nested.get('isInDocument'), true);
        assert.equal(text(), 'HnF');
    });
});

describe('SwitchView with choose', () => {
    test('picks a case by index', () => {
        const state = new Obj({ tab: 'b' });
        const tabs = ['a', 'b', 'c'];
        const { text } = mount(() =>
            choose(state, 'tab', (tab) => tabs.indexOf(tab))
                .case(0, ['A'])
                .case(1, ['B'])
                .case(2, ['C'])
                .end(),
        );
        assert.equal(text(), 'HBF');
        state.set('tab', 'c');
        flush();
        assert.equal(text(), 'HCF');
    });
});

describe('SwitchView lifecycle', () => {
    test('defers a switch made out of the document until re-entry', () => {
        const state = new Obj({ flag: true });
        const { root, view, text } = mount(() =>
            when(state, 'flag').show(['yes']).otherwise(['no']).end(),
        );
        root.removeView(view);
        state.set('flag', false);
        flush();
        assert.equal(text(), 'HyesF');
        root.insertView(view);
        flush();
        assert.equal(text(), 'HnoF');
    });

    test('destroying it destroys the views in every branch', () => {
        const state = new Obj({ flag: true });
        const yes = textView('yes');
        const no = textView('no');
        let nested;
        const switchView = when(state, 'flag')
            .show([yes, el('p', [(nested = textView('n'))])])
            .otherwise([no])
            .end();
        switchView.destroy();
        assert.equal(isDestroyed(yes), true);
        assert.equal(isDestroyed(no), true);
        assert.equal(isDestroyed(nested), true);
    });

    test('inserting into a parent that already lists it adds the branch at once', () => {
        const parent = new View().render();
        const marker = new SwitchView({ index: 0 }).show(['now']).end();
        parent.get('layer').appendChild(marker.get('layer'));
        parent.childViews.push(marker);
        marker.set('parentView', parent);
        assert.equal(textOf(parent.get('layer')), 'now');
    });
});
