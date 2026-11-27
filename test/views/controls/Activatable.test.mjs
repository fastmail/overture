import assert from 'node:assert/strict';
import { test } from 'node:test';

import { flush, installShortcuts, mount, unmount } from './helpers.mjs';

const { Class } = await import('../../../source/core/Core.js');
const { View } = await import('../../../source/views/View.js');
const { Activatable } =
    await import('../../../source/views/controls/Activatable.js');
const { ACTIVE_IN_INPUT, DEFAULT_IN_INPUT } =
    await import('../../../source/application/keyboardShortcuts.js');

const shortcuts = await installShortcuts();

const ActivatableView = Class({
    Name: 'ActivatableView',
    Extends: View,
    Mixin: [Activatable],
    activations: 0,
    activate() {
        this.activations += 1;
    },
});

test('registers each space-separated shortcut while in the document', () => {
    const view = new ActivatableView({
        shortcut: 'Ctrl-/ Ctrl-Shift-/',
        shortcutWhenInputFocused: ACTIVE_IN_INPUT,
    });
    assert.deepEqual(shortcuts._shortcuts, {});
    mount(view);
    assert.deepEqual(shortcuts.getHandlerForKey('Ctrl-/'), [
        view,
        'activate',
        ACTIVE_IN_INPUT,
    ]);
    assert.deepEqual(shortcuts.getHandlerForKey('Ctrl-Shift-/'), [
        view,
        'activate',
        ACTIVE_IN_INPUT,
    ]);
    unmount(view);
    assert.deepEqual(shortcuts._shortcuts, {});
});

test('defaults to the default in-input behaviour', () => {
    const view = mount(new ActivatableView({ shortcut: 'k' }));
    assert.equal(shortcuts.getHandlerForKey('k')[2], DEFAULT_IN_INPUT);
    unmount(view);
});

test('registers nothing without a shortcut', () => {
    const view = mount(new ActivatableView());
    assert.deepEqual(shortcuts._shortcuts, {});
    unmount(view);
});

test('getShortcutTarget returns the layer for its first shortcut only', () => {
    const view = new ActivatableView({ shortcut: 'Cmd-k Ctrl-j' }).render();
    // Cmd- is mapped to the platform's key (Ctrl- off Apple platforms)
    assert.equal(view.getShortcutTarget('Ctrl-k'), view.get('layer'));
    assert.equal(view.getShortcutTarget('Ctrl-j'), null);
    assert.equal(view.getShortcutTarget('x'), null);
    assert.equal(new ActivatableView().getShortcutTarget(''), null);
});

test('tooltip is drawn as the layer title and kept in sync', () => {
    const view = mount(new ActivatableView({ tooltip: 'Search' }));
    assert.equal(view.get('layer').title, 'Search');
    view.set('tooltip', 'Find');
    flush();
    assert.equal(view.get('layer').title, 'Find');
    unmount(view);
});
