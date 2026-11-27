import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { fire } from './helpers.mjs';

const { RadioView } =
    await import('../../../source/views/controls/RadioView.js');

describe('RadioView', () => {
    test('draws a radio input', () => {
        const view = new RadioView({ name: 'choice' }).render();
        assert.equal(view._domControl.getAttribute('type'), 'radio');
        assert.ok(view._domControl.classList.contains('v-Radio-input'));
    });

    test('clicking selects but never deselects', () => {
        const view = new RadioView().render();
        fire(view, 'click', { target: view._domControl });
        assert.equal(view.get('value'), true);
        fire(view, 'click', { target: view._domControl });
        assert.equal(view.get('value'), true);
    });
});
