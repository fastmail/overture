import assert from 'node:assert/strict';
import { test } from 'node:test';

import { byClass, find, flush, mount, unmount } from './helpers.mjs';

const { PasswordInputView } =
    await import('../../../source/views/controls/PasswordInputView.js');
const { ButtonView } =
    await import('../../../source/views/controls/ButtonView.js');

const toggleButton = (view) =>
    view.get('childViews').find((child) => child instanceof ButtonView);

test('starts hidden as a password input with password-manager hints', () => {
    const view = new PasswordInputView().render();
    const input = view._domControl;
    assert.equal(input.type, 'password');
    assert.equal(input.className, 'v-PasswordInput-input');
    assert.equal(input.getAttribute('autocomplete'), 'current-password');
    assert.ok(find(view.get('layer'), byClass('v-PasswordInput-wrapper')));
});

test('the toggle button shows and hides the password', () => {
    const view = mount(new PasswordInputView());
    const button = toggleButton(view);
    assert.equal(button.get('label'), 'ACTION_SHOW_PASSWORD');
    // Purely visual, so kept out of the tab order and accessibility tree
    assert.equal(button.get('tabIndex'), -1);
    assert.equal(button.get('layer').getAttribute('aria-hidden'), 'true');

    button.activate();
    flush();
    assert.equal(view.get('showPassword'), true);
    assert.equal(view._domControl.type, 'text');
    assert.equal(button.get('label'), 'ACTION_HIDE_PASSWORD');

    button.activate();
    flush();
    assert.equal(view._domControl.type, 'password');
    unmount(view);
});
