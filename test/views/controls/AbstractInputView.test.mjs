import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    byTag,
    childElements,
    classes,
    find,
    flush,
    mount,
} from './helpers.mjs';

const { Class } = await import('../../../source/core/Core.js');
const { create: el } = await import('../../../source/dom/Element.js');
const { ValidationError, REQUIRED, TOO_LONG } =
    await import('../../../source/datastore/record/ValidationError.js');
const { AbstractInputView } =
    await import('../../../source/views/controls/AbstractInputView.js');

const Input = Class({
    Name: 'Input',
    Extends: AbstractInputView,
    baseClassName: 'v-Input',
    drawControl() {
        return (this._domControl = el('input', {
            id: this.get('id') + '-input',
            value: this.get('value'),
        }));
    },
});

describe('AbstractInputView rendering', () => {
    test('subclasses must provide drawControl', () => {
        const Bare = Class({ Name: 'Bare', Extends: AbstractInputView });
        assert.throws(() => new Bare().render(), /drawControl/);
    });

    test('draws label, control and description in order', () => {
        const view = new Input({
            label: 'Name',
            description: 'Your full name',
        }).render();
        const [label, input, description] = childElements(view.get('layer'));
        assert.equal(label.nodeName, 'LABEL');
        assert.equal(label.textContent, 'Name');
        // The label is tied to the control for accessibility
        assert.equal(label.htmlFor, input.id);
        assert.equal(input, view._domControl);
        assert.equal(description.nodeName, 'P');
        assert.equal(description.textContent, 'Your full name');
    });

    test('names the control with ariaLabel, keeping inputAttributes', () => {
        const view = mount(new Input({ ariaLabel: 'Search' }));
        const input = view._domControl;
        assert.equal(input.getAttribute('aria-label'), 'Search');
        assert.equal(input.getAttribute('autocomplete'), 'ignore');
        view.set('ariaLabel', 'Find');
        flush();
        assert.equal(input.getAttribute('aria-label'), 'Find');
        view.set('ariaLabel', null);
        flush();
        assert.equal(input.hasAttribute('aria-label'), false);
        view.detach();
    });

    test('omits label and description when not set', () => {
        const view = new Input().render();
        assert.deepEqual(childElements(view.get('layer')), [view._domControl]);
    });

    test('links the help without dropping other descriptions', () => {
        const Described = Class({
            Name: 'Described',
            Extends: Input,
            drawControl() {
                const input = Input.prototype.drawControl.call(this);
                input.setAttribute('aria-describedby', 'summary');
                return input;
            },
        });
        const plain = new Described().render();
        assert.equal(
            plain._domControl.getAttribute('aria-describedby'),
            'summary',
        );
        const view = new Described({ description: 'Help' }).render();
        const control = view._domControl;
        const helpId = control.nextSibling.id;
        assert.equal(
            control.getAttribute('aria-describedby'),
            `summary ${helpId}`,
        );
        view.linkHelp(null);
        assert.equal(control.getAttribute('aria-describedby'), 'summary');
    });

    test('applies inputAttributes to the control', () => {
        const view = new Input({
            inputAttributes: { maxLength: 10, autocomplete: 'off' },
        }).render();
        assert.equal(view._domControl.getAttribute('maxLength'), '10');
        assert.equal(view._domControl.getAttribute('autocomplete'), 'off');
    });

    test('turns autocomplete off by default with a value browsers ignore', () => {
        const view = new Input().render();
        assert.equal(view._domControl.getAttribute('autocomplete'), 'ignore');
    });
});

describe('AbstractInputView#isValid', () => {
    test('is valid with no error, or only a "required" error', () => {
        const view = new Input();
        assert.equal(view.get('isValid'), true);
        view.set('error', new ValidationError(REQUIRED, 'Required'));
        assert.equal(view.get('isValid'), true);
    });

    test('other errors make it invalid, except while focused', () => {
        const view = new Input({
            error: new ValidationError(TOO_LONG, 'Too long'),
        });
        assert.equal(view.get('isValid'), false);
        view.set('isFocused', true);
        assert.equal(view.get('isValid'), true);
    });

    test('can be set explicitly', () => {
        const view = new Input();
        view.set('isValid', false);
        assert.equal(view.get('isValid'), false);
    });
});

describe('AbstractInputView state', () => {
    test('className reflects disabled, focused, invalid and type', () => {
        const view = new Input({ type: 'v-Input--big' });
        assert.deepEqual(classes(view.get('className')), [
            'v-Input',
            'v-Input--big',
        ]);
        view.set('isDisabled', true)
            .set('isFocused', true)
            .set('isValid', false);
        assert.deepEqual(classes(view.get('className')), [
            'is-disabled',
            'is-focused',
            'is-invalid',
            'v-Input',
            'v-Input--big',
        ]);
    });

    test('value, name and inputAttributes changes are drawn', () => {
        const view = mount(new Input({ value: 'a' }));
        const input = view._domControl;
        assert.equal(input.value, 'a');
        view.set('value', 'b')
            .set('name', 'field')
            .set('inputAttributes', { pattern: '\\d+' });
        flush();
        assert.equal(input.value, 'b');
        assert.equal(input.name, 'field');
        assert.equal(input.getAttribute('pattern'), '\\d+');
        assert.equal(find(view.get('layer'), byTag('input')), input);
    });

    test('userDidInput sets the value', () => {
        const view = new Input();
        view.userDidInput('typed');
        assert.equal(view.get('value'), 'typed');
    });
});
