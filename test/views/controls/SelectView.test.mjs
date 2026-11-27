import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    childElements,
    document,
    fire,
    flush,
    mount,
    unmount,
} from './helpers.mjs';

const { SelectView } =
    await import('../../../source/views/controls/SelectView.js');

const OPTIONS = [
    { label: 'Red', value: 'r' },
    { label: 'Green', value: 'g', isLastOfSection: true },
    { label: 'Blue', value: { hex: '#00f' } },
    { label: 'Ultraviolet', value: 'uv', isDisabled: true },
];

const optionNodes = (view) =>
    childElements(view._domControl).filter(
        (node) => node.nodeName === 'OPTION',
    );

describe('SelectView rendering', () => {
    test('draws an option per item, indexed, with section breaks', () => {
        const view = new SelectView({ options: OPTIONS, value: 'g' }).render();
        const select = view._domControl;
        assert.equal(select.nodeName, 'SELECT');
        assert.deepEqual(
            childElements(select).map((node) => node.nodeName),
            ['OPTION', 'OPTION', 'HR', 'OPTION', 'OPTION'],
        );
        assert.deepEqual(
            optionNodes(view).map((option) => [
                option.textContent,
                option.value,
                option.disabled,
            ]),
            [
                ['Red', '0', false],
                ['Green', '1', false],
                ['Blue', '2', false],
                ['Ultraviolet', '3', true],
            ],
        );
        assert.equal(select.selectedIndex, 1);
    });

    test('no section break is drawn after the last option', () => {
        const view = new SelectView({
            options: [{ label: 'Only', value: 1, isLastOfSection: true }],
        }).render();
        assert.deepEqual(
            childElements(view._domControl).map((node) => node.nodeName),
            ['OPTION'],
        );
    });

    test('selects an option whose value is deeply equal', () => {
        const view = new SelectView({
            options: OPTIONS,
            value: { hex: '#00f' },
        }).render();
        assert.equal(view._domControl.selectedIndex, 2);
    });
});

describe('SelectView syncing', () => {
    test('a change event sets value from the chosen option', () => {
        const view = mount(new SelectView({ options: OPTIONS, value: 'r' }));
        view._domControl.selectedIndex = 2;
        fire(view, 'change', { target: view._domControl });
        assert.deepEqual(view.get('value'), { hex: '#00f' });
        unmount(view);
    });

    test('a change with nothing selected keeps the current value', () => {
        const view = mount(new SelectView({ options: OPTIONS, value: 'g' }));
        // A browser reports -1 after code sets selectedIndex = -1; the fake
        // shows the first option instead, like a select the user hasn't set.
        Object.defineProperty(view._domControl, 'selectedIndex', {
            get: () => -1,
        });
        fire(view, 'change', { target: view._domControl });
        assert.equal(view.get('value'), 'g');
        unmount(view);
    });

    test('choosing a disabled option snaps back to the current value', () => {
        const view = mount(new SelectView({ options: OPTIONS, value: 'g' }));
        view._domControl.selectedIndex = 3;
        fire(view, 'change', { target: view._domControl });
        assert.equal(view.get('value'), 'g');
        assert.equal(view._domControl.selectedIndex, 1);
        unmount(view);
    });

    test('setting value selects the matching option', () => {
        const view = mount(new SelectView({ options: OPTIONS, value: 'r' }));
        view.set('value', 'g');
        flush();
        assert.equal(view._domControl.value, '1');
        unmount(view);
    });

    test('changing options replaces the select, keeping focus', () => {
        const view = mount(new SelectView({ options: OPTIONS, value: 'r' }));
        const oldSelect = view._domControl;
        view.focus();
        view.set('options', [
            { label: 'Cyan', value: 'c' },
            { label: 'Red', value: 'r' },
        ]);
        flush();
        const select = view._domControl;
        assert.notEqual(select, oldSelect);
        assert.equal(oldSelect.parentNode, null);
        assert.equal(select.parentNode, view.get('layer'));
        assert.deepEqual(
            optionNodes(view).map((option) => option.textContent),
            ['Cyan', 'Red'],
        );
        assert.equal(select.selectedIndex, 1);
        assert.equal(document.activeElement, select);
        assert.equal(view.get('isFocused'), true);
        unmount(view);
    });

    test('setting equal options does not redraw', () => {
        const view = mount(new SelectView({ options: OPTIONS }));
        const select = view._domControl;
        view.set(
            'options',
            OPTIONS.map((option) => ({ ...option })),
        );
        flush();
        assert.equal(view._domControl, select);
        unmount(view);
    });
});
