import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    document,
    findView,
    flush,
    installShortcuts,
    mount,
    unmount,
} from './helpers.mjs';

const { SearchInputView } =
    await import('../../../source/views/controls/SearchInputView.js');
const { ClearSearchButtonView } =
    await import('../../../source/views/controls/ClearSearchButtonView.js');

const shortcuts = await installShortcuts();

const clearButton = (view) => findView(view, ClearSearchButtonView);

test('the clear button is shown only while there is a value', () => {
    const view = mount(new SearchInputView());
    assert.equal(clearButton(view), null);
    view.set('value', 'cats');
    flush();
    assert.ok(clearButton(view) instanceof ClearSearchButtonView);
    view.set('value', '');
    flush();
    assert.equal(clearButton(view), null);
    unmount(view);
});

test('the clear button resets value and ghost and keeps focus', () => {
    const view = mount(
        new SearchInputView({ value: 'cats', ghost: { draw: () => [] } }),
    );
    clearButton(view).activate();
    assert.equal(view.get('value'), '');
    assert.equal(view.get('ghost'), null);
    assert.equal(view.get('isFocused'), true);
    assert.equal(document.activeElement, view._domControl);
    unmount(view);
});

test('activating (e.g. by shortcut) focuses the input', () => {
    const view = mount(new SearchInputView({ shortcut: '/' }));
    assert.deepEqual(shortcuts.getHandlerForKey('/').slice(0, 2), [
        view,
        'activate',
    ]);
    view.activate();
    assert.equal(view.get('isFocused'), true);
    unmount(view);
    assert.equal(shortcuts.getHandlerForKey('/'), null);
});

test('the tooltip goes on the input rather than the layer', () => {
    const view = mount(new SearchInputView({ tooltip: 'Search mail' }));
    assert.equal(view._domControl.title, 'Search mail');
    assert.equal(view.get('layer').title, '');
    view.set('tooltip', 'Search everything');
    flush();
    assert.equal(view._domControl.title, 'Search everything');
    unmount(view);
});

test('is named "search" and turns off autocorrection', () => {
    const view = new SearchInputView().render();
    const input = view._domControl;
    assert.equal(input.name, 'search');
    assert.equal(input.getAttribute('autocorrect'), 'off');
    assert.equal(input.getAttribute('autocapitalize'), 'off');
    assert.equal(input.getAttribute('spellcheck'), 'false');
});
