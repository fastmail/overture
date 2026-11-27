import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    byClass,
    byTag,
    childElements,
    document,
    find,
    findAll,
    fire,
    flush,
    mount,
    unmount,
} from './helpers.mjs';

const { RadioGroupView } =
    await import('../../../source/views/controls/RadioGroupView.js');

const OPTIONS = [
    { label: 'Small', value: 's' },
    { label: 'Medium', value: 'm', description: 'Most popular' },
    { label: 'Large', value: 'l' },
];

const inputs = (view) => findAll(view.get('layer'), byTag('input'));
const optionLabels = (view) =>
    childElements(find(view.get('layer'), byClass('v-RadioGroup-options')));
const checkedLabels = (view) =>
    optionLabels(view)
        .filter((label) => label.classList.contains('is-checked'))
        .map((label) => label.textContent);

describe('RadioGroupView rendering', () => {
    test('draws a legend, description and a radio per option', () => {
        const view = new RadioGroupView({
            label: 'Size',
            description: 'Pick one',
            options: OPTIONS,
            value: 'm',
        }).render();
        const layer = view.get('layer');
        assert.equal(layer.nodeName, 'FIELDSET');
        const [legend, description] = childElements(layer);
        assert.equal(legend.nodeName, 'LEGEND');
        assert.equal(legend.textContent, 'Size');
        assert.equal(description.textContent, 'Pick one');
        assert.deepEqual(
            optionLabels(view).map((label) => label.textContent),
            ['Small', 'MediumMost popular', 'Large'],
        );
        assert.deepEqual(
            inputs(view).map((input) => input.checked),
            [false, true, false],
        );
        assert.deepEqual(checkedLabels(view), ['MediumMost popular']);
    });

    test('all radios share a name, defaulting to one derived from the id', () => {
        const view = new RadioGroupView({ options: OPTIONS }).render();
        const names = inputs(view).map((input) => input.getAttribute('name'));
        assert.deepEqual(names, Array(3).fill(view.get('id') + '-value'));
    });

    test('only the checked radio is in the tab order', () => {
        const view = new RadioGroupView({
            options: OPTIONS,
            value: 'l',
            tabIndex: 0,
        }).render();
        assert.deepEqual(
            inputs(view).map((input) => input.tabIndex),
            [-1, -1, 0],
        );
    });

    test('with nothing selected the first radio takes the tab stop', () => {
        const view = new RadioGroupView({ options: OPTIONS }).render();
        assert.equal(view.get('selectedIndex'), -1);
        assert.equal(inputs(view)[0].tabIndex, 0);
    });

    test('a disabled option is drawn disabled', () => {
        const view = new RadioGroupView({
            options: [OPTIONS[0], { ...OPTIONS[1], isDisabled: true }],
        }).render();
        assert.deepEqual(
            inputs(view).map((input) => input.disabled),
            [false, true],
        );
        assert.ok(optionLabels(view)[1].classList.contains('is-disabled'));
    });
});

describe('RadioGroupView state', () => {
    test('selectedIndex compares values deeply', () => {
        const view = new RadioGroupView({
            options: [
                { label: 'A', value: { id: 1 } },
                { label: 'B', value: { id: 2 } },
            ],
            value: { id: 2 },
        });
        assert.equal(view.get('selectedIndex'), 1);
    });

    test('a change on a radio sets the value from its option', () => {
        const view = mount(new RadioGroupView({ options: OPTIONS }));
        const radio = inputs(view)[2];
        radio.checked = true;
        radio.dispatchEvent({
            type: 'change',
            target: radio,
            stopPropagation() {},
        });
        assert.equal(view.get('value'), 'l');
        unmount(view);
    });

    test('setting value moves the check, class and tab stop', () => {
        const view = mount(
            new RadioGroupView({ options: OPTIONS, value: 's' }),
        );
        view.set('value', 'l');
        flush();
        assert.deepEqual(
            inputs(view).map((input) => input.checked),
            [false, false, true],
        );
        assert.deepEqual(
            inputs(view).map((input) => input.tabIndex),
            [-1, -1, 0],
        );
        assert.deepEqual(checkedLabels(view), ['Large']);
        unmount(view);
    });

    test(
        'a value matching no option leaves every option unchecked',
        {
            todo: 'redrawValue adds is-checked to the first option even when it is not checked',
        },
        () => {
            const view = mount(
                new RadioGroupView({ options: OPTIONS, value: 'm' }),
            );
            view.set('value', 'xl');
            flush();
            assert.deepEqual(
                inputs(view).map((input) => input.checked),
                [false, false, false],
            );
            assert.deepEqual(checkedLabels(view), []);
            unmount(view);
        },
    );

    test('isDisabled and name changes apply to every radio', () => {
        const view = mount(
            new RadioGroupView({
                options: [OPTIONS[0], { ...OPTIONS[1], isDisabled: true }],
            }),
        );
        view.set('isDisabled', true).set('name', 'size');
        flush();
        assert.deepEqual(
            inputs(view).map((input) => [input.disabled, input.name]),
            [
                [true, 'size'],
                [true, 'size'],
            ],
        );
        view.set('isDisabled', false);
        flush();
        // The option's own isDisabled still holds
        assert.deepEqual(
            inputs(view).map((input) => input.disabled),
            [false, true],
        );
        unmount(view);
    });

    test(
        'changing options redraws them, keeping the selection',
        {
            todo: 'selectedIndex depends only on value, so is stale after options change',
        },
        () => {
            const view = mount(
                new RadioGroupView({ options: OPTIONS, value: 'm' }),
            );
            view.set('options', [
                { label: 'Medium', value: 'm' },
                { label: 'Huge', value: 'h' },
            ]);
            flush();
            assert.deepEqual(
                optionLabels(view).map((label) => label.textContent),
                ['Medium', 'Huge'],
            );
            assert.deepEqual(
                inputs(view).map((input) => input.checked),
                [true, false],
            );
            unmount(view);
        },
    );
});

describe('RadioGroupView keyboard', () => {
    const press = (view, key) => fire(view, 'keydown', { key });

    test('arrow keys move the selection, wrapping at the ends', () => {
        const view = new RadioGroupView({ options: OPTIONS, value: 's' });
        press(view, 'ArrowDown');
        assert.equal(view.get('value'), 'm');
        press(view, 'ArrowRight');
        assert.equal(view.get('value'), 'l');
        press(view, 'ArrowDown');
        assert.equal(view.get('value'), 's');
        press(view, 'ArrowUp');
        assert.equal(view.get('value'), 'l');
        press(view, 'ArrowLeft');
        assert.equal(view.get('value'), 'm');
    });

    test('with nothing selected, down picks the first and up the last', () => {
        const view = new RadioGroupView({ options: OPTIONS });
        press(view, 'ArrowDown');
        assert.equal(view.get('value'), 's');
        view.set('value', null);
        press(view, 'ArrowUp');
        assert.equal(view.get('value'), 'l');
    });

    test('handled keys prevent the default, others are left alone', () => {
        const view = new RadioGroupView({ options: OPTIONS, value: 's' });
        assert.equal(press(view, 'ArrowDown').defaultPrevented, true);
        assert.equal(press(view, 'Tab').defaultPrevented, false);
        assert.equal(view.get('value'), 'm');
    });

    test(
        'arrow keys skip disabled options',
        { todo: 'keydown selects the adjacent option even if it is disabled' },
        () => {
            const view = new RadioGroupView({
                options: [
                    OPTIONS[0],
                    { ...OPTIONS[1], isDisabled: true },
                    OPTIONS[2],
                ],
                value: 's',
            });
            press(view, 'ArrowDown');
            assert.equal(view.get('value'), 'l');
        },
    );

    test('the checked radio is focused as the selection moves', () => {
        const view = mount(
            new RadioGroupView({ options: OPTIONS, value: 's' }),
        );
        fire(view, 'focus', { target: inputs(view)[0] });
        press(view, 'ArrowDown');
        flush();
        assert.equal(document.activeElement, inputs(view)[1]);
        unmount(view);
    });
});

describe('RadioGroupView focus', () => {
    test('stays focused while focus moves between its own radios', () => {
        const view = mount(new RadioGroupView({ options: OPTIONS }));
        const [first, second] = inputs(view);
        fire(view, 'focus', { target: first });
        assert.equal(view.get('isFocused'), true);
        fire(view, 'blur', { target: first, relatedTarget: second });
        assert.equal(view.get('isFocused'), true);
        fire(view, 'blur', { target: second, relatedTarget: null });
        assert.equal(view.get('isFocused'), false);
        unmount(view);
    });
});
