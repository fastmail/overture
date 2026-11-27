import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    childElements,
    classes,
    document,
    fire,
    flush,
    mount,
    unmount,
} from './helpers.mjs';

const { ToggleView } =
    await import('../../../source/views/controls/ToggleView.js');

const className = (view) => classes(view.get('className'));

describe('ToggleView', () => {
    test('draws a checkbox input followed by the label and description', () => {
        const view = new ToggleView({
            label: 'Dark mode',
            description: 'Easier on the eyes',
            value: true,
            name: 'dark',
        }).render();
        const layer = view.get('layer');
        assert.equal(layer.nodeName, 'LABEL');
        const [input, text] = childElements(layer);
        assert.equal(input, view._domControl);
        assert.equal(input.getAttribute('type'), 'checkbox');
        assert.equal(input.checked, true);
        assert.equal(input.getAttribute('name'), 'dark');
        assert.equal(input.id, view.get('id') + '-input');
        assert.ok(text.classList.contains('v-Toggle-text'));
        assert.deepEqual(
            childElements(text).map((node) => node.textContent),
            ['Dark mode', 'Easier on the eyes'],
        );
    });

    test('className shows checked state', () => {
        const view = new ToggleView({ type: 'v-Toggle--small' });
        assert.deepEqual(className(view), [
            'is-unchecked',
            'v-Toggle',
            'v-Toggle--small',
        ]);
        view.set('value', true).set('isDisabled', true).set('isFocused', true);
        assert.deepEqual(className(view), [
            'is-checked',
            'is-disabled',
            'is-focused',
            'v-Toggle',
            'v-Toggle--small',
        ]);
    });

    test('a click toggles the value and the checkbox follows', () => {
        const view = mount(new ToggleView({ label: 'On?' }));
        const input = view._domControl;
        const event = fire(view, 'click', { target: input });
        assert.equal(event.defaultPrevented, true);
        assert.equal(view.get('value'), true);
        flush();
        assert.equal(input.checked, true);
        fire(view, 'click', { target: view.get('layer') });
        assert.equal(view.get('value'), false);
        flush();
        assert.equal(input.checked, false);
        unmount(view);
    });

    test('a click on a link in the label does not toggle', () => {
        const link = document.createElement('a');
        const view = mount(new ToggleView({ description: link }));
        const event = fire(view, 'click', { target: link });
        assert.equal(event.defaultPrevented, false);
        assert.equal(view.get('value'), false);
        unmount(view);
    });

    test('a click bubbling from a child view is ignored', () => {
        const view = new ToggleView().render();
        const event = fire(view, 'click', {
            target: view._domControl,
            targetView: null,
        });
        assert.equal(event.defaultPrevented, false);
        assert.equal(view.get('value'), false);
    });

    test('a click while disabled does not toggle', () => {
        const view = new ToggleView({ isDisabled: true }).render();
        assert.equal(view._domControl.disabled, true);
        const event = fire(view, 'click', { target: view._domControl });
        assert.equal(event.defaultPrevented, true);
        assert.equal(view.get('value'), false);
    });
});
