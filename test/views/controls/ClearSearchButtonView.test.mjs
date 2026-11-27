import assert from 'node:assert/strict';
import { test } from 'node:test';

import { installShortcuts, mount, unmount } from './helpers.mjs';

const { ClearSearchButtonView } =
    await import('../../../source/views/controls/ClearSearchButtonView.js');
const { ACTIVE_IN_INPUT } =
    await import('../../../source/application/keyboardShortcuts.js');

const { getLocale } = await import('../../../source/localisation/i18n.js');

const shortcuts = await installShortcuts();

test('registers Ctrl-/ and its AZERTY alternatives, active in inputs', () => {
    const button = mount(new ClearSearchButtonView());
    for (const key of ['Ctrl-/', 'Ctrl-Shift-/', 'Ctrl-Shift-:']) {
        assert.deepEqual(shortcuts.getHandlerForKey(key), [
            button,
            'activate',
            ACTIVE_IN_INPUT,
        ]);
    }
    unmount(button);
    assert.deepEqual(shortcuts._shortcuts, {});
});

test('the tooltip names the shortcut, formatted for the platform', () => {
    getLocale().translations['Shortcut: {value1}'] = (_, args) =>
        `Shortcut: ${args[0]}`;
    const button = new ClearSearchButtonView().render();
    assert.equal(button.get('layer').title, 'Shortcut: Ctrl-/');
});

test('the shortcut target is the button for the primary shortcut', () => {
    const button = new ClearSearchButtonView().render();
    assert.equal(button.getShortcutTarget('Ctrl-/'), button.get('layer'));
    assert.equal(button.getShortcutTarget('Ctrl-Shift-:'), null);
});
