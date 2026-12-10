import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    byClass,
    classes,
    document,
    find,
    fire,
    flush,
    mount,
    press,
    unmount,
} from './helpers.mjs';

const { TextInputView } =
    await import('../../../source/views/controls/TextInputView.js');

const className = (view) => classes(view.get('className'));

const typeInto = (view, text) => {
    view._domControl.value = text;
    fire(view, 'input', { target: view._domControl });
};

describe('TextInputView rendering', () => {
    test('draws an input with id, type, placeholder and value', () => {
        const view = new TextInputView({
            value: 'hello',
            placeholder: 'Say something',
            inputType: 'email',
            name: 'greeting',
        }).render();
        const input = view._domControl;
        assert.equal(input.nodeName, 'INPUT');
        assert.equal(input.parentNode.className, 'v-TextInput-control');
        assert.equal(input.id, view.get('id') + '-input');
        assert.equal(input.value, 'hello');
        assert.equal(input.placeholder, 'Say something');
        assert.equal(input.type, 'email');
        assert.equal(input.name, 'greeting');
    });

    test('draws a single-row textarea when multiline', () => {
        const view = new TextInputView({ isMultiline: true }).render();
        assert.equal(view._domControl.nodeName, 'TEXTAREA');
        assert.equal(view._domControl.getAttribute('rows'), '1');
    });

    test('className reflects its state', () => {
        const view = new TextInputView();
        assert.deepEqual(className(view), ['v-TextInput']);
        view.set('isMultiline', true)
            .set('isExpanding', true)
            .set('isHighlighted', true)
            .set('isDisabled', true)
            .set('ghost', { draw: () => 'x' })
            .set('type', 'v-TextInput--big');
        assert.deepEqual(className(view), [
            'has-ghost',
            'is-disabled',
            'is-highlighted',
            'v-TextInput',
            'v-TextInput--big',
            'v-TextInput--expanding',
            'v-TextInput--multiline',
        ]);
    });

    test('placeholder and inputType changes are drawn', () => {
        const view = mount(new TextInputView({ placeholder: 'a' }));
        view.set('placeholder', 'b').set('inputType', 'password');
        flush();
        assert.equal(view._domControl.placeholder, 'b');
        assert.equal(view._domControl.type, 'password');
        unmount(view);
    });

    test('draws the ghost change as text after the input', () => {
        const ghost = { draw: (value) => [`${value}… suggested`] };
        const view = mount(new TextInputView({ value: 'abc' }));
        const control = view._domControl.parentNode;
        assert.equal(control.lastChild.nodeType, 8);
        view.set('ghost', ghost);
        flush();
        const ghostNode = find(control, byClass('v-TextInput-ghost'));
        assert.equal(ghostNode.textContent, 'abc… suggested');
        view.set('ghost', null);
        flush();
        assert.equal(find(control, byClass('v-TextInput-ghost')), null);
        unmount(view);
    });
});

describe('TextInputView value syncing', () => {
    test('typing updates value, stripping control characters', () => {
        const view = mount(new TextInputView());
        typeInto(view, 'a\x00b\x07c\td\ne\x7F');
        assert.equal(view.get('value'), 'abc\td\ne');
        unmount(view);
    });

    test('typing does not write the value back over the input', () => {
        const view = mount(new TextInputView());
        typeInto(view, 'a\x01b');
        flush();
        // Redrawing would move the cursor while the user is typing
        assert.equal(view._domControl.value, 'a\x01b');
        unmount(view);
    });

    test('setting value programmatically updates the input', () => {
        const view = mount(new TextInputView({ value: 'old' }));
        view.set('value', 'new');
        flush();
        assert.equal(view._domControl.value, 'new');
        unmount(view);
    });
});

describe('TextInputView selection', () => {
    test('reads the selection from the control', () => {
        const view = mount(new TextInputView({ value: 'hello' }));
        view._domControl.setSelectionRange(1, 3);
        assert.deepEqual(view.get('selection'), { start: 1, end: 3 });
        unmount(view);
    });

    test('a number sets the cursor; an object sets a range', () => {
        const view = mount(new TextInputView({ value: 'hello' }));
        view.set('selection', 2);
        assert.deepEqual(view.get('selection'), { start: 2, end: 2 });
        view.set('selection', { start: 1, end: 4 });
        assert.deepEqual(view.get('selection'), { start: 1, end: 4 });
        // A range without an end is a cursor at its start
        view.set('selection', { start: 3 });
        assert.deepEqual(view.get('selection'), { start: 3, end: 3 });
        unmount(view);
    });

    test('setting the selection draws a pending value first', () => {
        const view = mount(new TextInputView({ value: '' }));
        view.set('value', 'abcdef');
        view.selectAll();
        assert.equal(view._domControl.value, 'abcdef');
        assert.deepEqual(view.get('selection'), { start: 0, end: 6 });
        unmount(view);
    });

    test('a click on the layer focuses with the cursor at the end', () => {
        const view = mount(new TextInputView({ value: 'abc' }));
        fire(view, 'click', { target: view.get('layer') });
        assert.equal(view.get('isFocused'), true);
        assert.deepEqual(view.get('selection'), { start: 3, end: 3 });
        unmount(view);
    });

    test('a focused input saves and restores its selection across removal', () => {
        const view = mount(new TextInputView({ value: 'hello' }));
        view.focus();
        view.set('selection', { start: 1, end: 2 });
        unmount(view);
        assert.equal(view.get('isFocused'), false);
        assert.deepEqual(view.get('savedSelection'), { start: 1, end: 2 });
        view._domControl.setSelectionRange(0, 0);
        mount(view);
        assert.equal(view.get('isFocused'), true);
        assert.deepEqual(view.get('selection'), { start: 1, end: 2 });
        assert.equal(view.get('savedSelection'), null);
        unmount(view);
    });
});

describe('TextInputView keys and focus', () => {
    test('Escape blurs by default', () => {
        const view = mount(new TextInputView());
        view.focus();
        press(view, { key: 'Escape' });
        assert.equal(view.get('isFocused'), false);
        unmount(view);
    });

    test('keys during IME composition are ignored', () => {
        const view = mount(new TextInputView());
        view.focus();
        press(view, { key: 'Escape', isComposing: true });
        assert.equal(view.get('isFocused'), true);
        unmount(view);
    });

    test('a key that went down elsewhere does not blur', () => {
        const view = mount(new TextInputView());
        view.focus();
        // e.g. Escape closed a pop over on keydown, returning focus here
        fire(view, 'keyup', { key: 'Escape' });
        assert.equal(view.get('isFocused'), true);
        // Nor does a different key that went down here
        fire(view, 'keydown', { key: 'a' });
        fire(view, 'keyup', { key: 'Escape' });
        assert.equal(view.get('isFocused'), true);
        unmount(view);
    });

    test('blurOnKeys chooses which keys blur', () => {
        const view = mount(new TextInputView({ blurOnKeys: { Enter: true } }));
        view.focus();
        press(view, { key: 'Escape' });
        assert.equal(view.get('isFocused'), true);
        // Modifiers are ignored when matching
        press(view, { key: 'Enter', shiftKey: true });
        assert.equal(view.get('isFocused'), false);
        unmount(view);
    });

    test('focus attaches the autocomplete controller', () => {
        const attached = [];
        const view = mount(
            new TextInputView({
                autocomplete: { attach: (input) => attached.push(input) },
            }),
        );
        view.focus();
        assert.deepEqual(attached, [view]);
        unmount(view);
    });

    test('copySelectionToClipboard returns focus where it was', () => {
        const other = document.createElement('input');
        document.body.appendChild(other);
        other.focus();
        const view = mount(new TextInputView({ value: 'x' }));
        assert.equal(view.copySelectionToClipboard(), true);
        assert.equal(document.commands.at(-1), 'copy');
        assert.equal(document.activeElement, other);
        document.execCommandResult = false;
        assert.equal(view.copySelectionToClipboard(), false);
        document.execCommandResult = true;
        other.remove();
        unmount(view);
    });
});

describe('TextInputView scrolling', () => {
    test('listens for scrolls only while in the document', () => {
        const view = mount(new TextInputView());
        const input = view._domControl;
        assert.equal(input.hasEventListener('scroll', view), true);
        unmount(view);
        assert.equal(input.hasEventListener('scroll', view), false);
    });

    test('scrolling the control syncs scrollLeft/scrollTop', () => {
        const view = mount(new TextInputView({ isMultiline: true }));
        view._domControl.scrollLeft = 5;
        view._domControl.scrollTop = 40;
        const event = fire(view, 'scroll', { target: view._domControl });
        assert.equal(view.get('scrollLeft'), 5);
        assert.equal(view.get('scrollTop'), 40);
        assert.equal(event.propagationStopped, true);
        unmount(view);
    });

    test('a multiline input restores its scroll on re-entering', () => {
        const view = mount(new TextInputView({ isMultiline: true }));
        view.set('scrollTop', 30).set('scrollLeft', 2);
        unmount(view);
        view._domControl.scrollTop = 0;
        view._domControl.scrollLeft = 0;
        mount(view);
        assert.equal(view._domControl.scrollTop, 30);
        assert.equal(view._domControl.scrollLeft, 2);
        unmount(view);
    });
});

describe('TextInputView expanding', () => {
    test('grows to fit its content, including the border', () => {
        const savedGetComputedStyle = globalThis.getComputedStyle;
        globalThis.getComputedStyle = () => ({
            boxSizing: 'border-box',
            borderTopWidth: '1px',
            borderBottomWidth: '2px',
        });
        try {
            const view = new TextInputView({
                isMultiline: true,
                isExpanding: true,
            }).render();
            view._domControl.scrollHeight = 40;
            mount(view);
            assert.equal(view._domControl.style.height, '43px');
            view._domControl.scrollHeight = 60;
            view.set('value', 'more\ntext');
            flush();
            assert.equal(view._domControl.style.height, '63px');
            unmount(view);
        } finally {
            globalThis.getComputedStyle = savedGetComputedStyle;
        }
    });

    test('turning expanding off resets the height', () => {
        const view = new TextInputView({
            isMultiline: true,
            isExpanding: true,
        }).render();
        view._domControl.scrollHeight = 40;
        mount(view);
        assert.equal(view._domControl.style.height, '40px');
        view.set('isExpanding', false);
        flush();
        assert.equal(view._domControl.style.height, 'auto');
        unmount(view);
    });
});
