import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { find, fire } from './helpers.mjs';

const { RadioView } =
    await import('../../../source/views/controls/RadioView.js');

describe('RadioView', () => {
    test('draws a radio input', () => {
        const view = new RadioView({ name: 'choice' }).render();
        assert.equal(view._domControl.getAttribute('type'), 'radio');
        assert.ok(view._domControl.classList.contains('v-Radio-input'));
    });

    test('is named by its label alone, and described separately', () => {
        const view = new RadioView({
            label: 'Daily',
            description: 'Once a day',
        }).render();
        const input = view._domControl;
        const byId = (id) => find(view.get('layer'), (node) => node.id === id);
        const label = byId(input.getAttribute('aria-labelledby'));
        assert.equal(label.textContent, 'Daily');
        assert.equal(label.getAttribute('aria-hidden'), 'true');
        const description = byId(input.getAttribute('aria-describedby'));
        assert.equal(description.textContent, 'Once a day');
    });

    test('clicking selects but never deselects', () => {
        const view = new RadioView().render();
        fire(view, 'click', { target: view._domControl });
        assert.equal(view.get('value'), true);
        fire(view, 'click', { target: view._domControl });
        assert.equal(view.get('value'), true);
    });
});
