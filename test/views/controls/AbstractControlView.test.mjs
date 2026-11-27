import assert from 'node:assert/strict';
import { test } from 'node:test';

import { document, fire, flush, mount, unmount } from './helpers.mjs';

const { Class } = await import('../../../source/core/Core.js');
const { create: el } = await import('../../../source/dom/Element.js');
const { AbstractControlView } =
    await import('../../../source/views/controls/AbstractControlView.js');

const Control = Class({
    Name: 'Control',
    Extends: AbstractControlView,
    draw() {
        this._domControl = el('input');
        this.redrawIsDisabled();
        this.redrawTabIndex();
        return [this._domControl];
    },
});

test('focus() and blur() do nothing until in the document', () => {
    const control = new Control().render();
    control.focus();
    assert.equal(control.get('isFocused'), false);
    assert.equal(document.activeElement, document.body);
    control.blur();
    assert.equal(control.get('isFocused'), false);
});

test('focus() focuses the DOM control and updates isFocused at once', () => {
    const control = mount(new Control());
    control.focus();
    assert.equal(document.activeElement, control._domControl);
    assert.equal(control.get('isFocused'), true);
    control.blur();
    assert.equal(document.activeElement, document.body);
    assert.equal(control.get('isFocused'), false);
    unmount(control);
});

test('focus() fires focus only once when already focused', () => {
    const control = mount(new Control());
    let focusEvents = 0;
    control.on('focus', () => {
        focusEvents += 1;
    });
    control.focus();
    control.focus();
    assert.equal(focusEvents, 1);
    unmount(control);
});

test('isFocused tracks focus events on its own DOM control only', () => {
    const control = mount(new Control());
    fire(control, 'focus', { target: control._domControl });
    assert.equal(control.get('isFocused'), true);
    // Focus moving to some other node inside the view is not the control
    fire(control, 'focus', { target: control.get('layer') });
    assert.equal(control.get('isFocused'), false);
    fire(control, 'focus', { target: control._domControl });
    fire(control, 'blur', { target: control._domControl });
    assert.equal(control.get('isFocused'), false);
    unmount(control);
});

test('isDisabled and tabIndex are kept in sync with the DOM control', () => {
    const control = mount(new Control({ tabIndex: 3 }));
    const input = control._domControl;
    assert.equal(input.disabled, false);
    assert.equal(input.tabIndex, 3);
    control.set('isDisabled', true).set('tabIndex', -1);
    flush();
    assert.equal(input.disabled, true);
    assert.equal(input.tabIndex, -1);
    unmount(control);
});
