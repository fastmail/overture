import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    document,
    findView,
    fire,
    flush,
    installShortcuts,
    mount,
    unmount,
} from './helpers.mjs';

const { SearchInputView } =
    await import('../../../source/views/controls/SearchInputView.js');
const { ClearSearchButtonView } =
    await import('../../../source/views/controls/ClearSearchButtonView.js');
const { View } = await import('../../../source/views/View.js');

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

// A results view that records being focused
const makeResults = () => {
    const results = new View({
        focused: 0,
        focus() {
            this.focused += 1;
        },
    });
    return mount(results);
};

test('a blur key moves focus to the results, if it is lost', () => {
    const results = makeResults();
    const view = mount(new SearchInputView({ resultsView: results }));
    view.focus();
    fire(view, 'keyup', { key: 'Escape' });
    flush();
    assert.equal(results.focused, 1);

    // Not if something else has taken focus
    const other = document.createElement('button');
    document.body.appendChild(other);
    view.focus();
    fire(view, 'keyup', { key: 'Escape' });
    other.focus();
    flush();
    assert.equal(results.focused, 1);
    other.remove();

    // Nor for other keys
    view.focus();
    fire(view, 'keyup', { key: 'Enter' });
    flush();
    assert.equal(results.focused, 1);
    unmount(view);
    unmount(results);
});

test('blurToResults blurs, then focuses the results', () => {
    const results = makeResults();
    const view = mount(new SearchInputView({ resultsView: results }));
    view.focus();
    view.blurToResults();
    assert.equal(view.get('isFocused'), false);
    assert.equal(results.focused, 0);
    flush();
    assert.equal(results.focused, 1);
    unmount(view);
    unmount(results);
});

test('focusResults can be overridden, and ignores unshown results', () => {
    const results = new View({ focused: 0, focus() {} });
    let overridden = 0;
    const view = mount(new SearchInputView({ resultsView: results }));
    view.focus();
    view.blurToResults();
    flush();
    assert.equal(results.focused, 0);

    const custom = mount(
        new SearchInputView({
            focusResults() {
                overridden += 1;
            },
        }),
    );
    custom.focus();
    fire(custom, 'keyup', { key: 'Escape' });
    flush();
    assert.equal(overridden, 1);
    unmount(view);
    unmount(custom);
});
