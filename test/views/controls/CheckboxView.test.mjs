import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { flush, mount, unmount } from './helpers.mjs';

const { CheckboxView } =
    await import('../../../source/views/controls/CheckboxView.js');

describe('CheckboxView', () => {
    test('isIndeterminate is drawn and kept in sync', () => {
        const view = mount(new CheckboxView({ isIndeterminate: true }));
        const input = view._domControl;
        assert.equal(input.indeterminate, true);
        assert.ok(input.classList.contains('v-Checkbox-input'));
        view.set('isIndeterminate', false);
        flush();
        assert.equal(input.indeterminate, false);
        unmount(view);
    });

    test('value changes check the box', () => {
        const view = mount(new CheckboxView());
        view.set('value', true);
        flush();
        assert.equal(view._domControl.checked, true);
        unmount(view);
    });
});
