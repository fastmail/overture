import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

import { document, keyEvent } from './helpers.mjs';

const {
    ACTIVE_IN_INPUT,
    DISABLE_IN_INPUT,
    focusIsInInput,
    GlobalKeyboardShortcuts,
} = await import('../../source/application/GlobalKeyboardShortcuts.js');
const { ViewEventsController } =
    await import('../../source/views/ViewEventsController.js');
const { create: el } = await import('../../source/dom/Element.js');

// Events go through the ViewEventsController, as they do from the DOM.
const press = (key, props, type = 'keydown') => {
    const event = keyEvent(type, key, props);
    ViewEventsController.handleEvent(event);
    return event;
};

const recorder = () => {
    const calls = [];
    const handler = (name) => (event) => calls.push([name, event.type]);
    return {
        calls,
        object: {
            first: handler('first'),
            second: handler('second'),
            action: handler('action'),
        },
    };
};

describe('GlobalKeyboardShortcuts', () => {
    let shortcuts;
    let calls;
    let object;
    beforeEach(() => {
        shortcuts = new GlobalKeyboardShortcuts();
        ({ calls, object } = recorder());
    });
    afterEach(() => {
        shortcuts.destroy();
    });

    test('registers itself as the ViewEventsController kbShortcuts', () => {
        assert.equal(ViewEventsController.kbShortcuts, shortcuts);
    });

    test('calls the registered method and prevents the default action', () => {
        shortcuts.register('j', object, 'action');
        const event = press('j');
        assert.deepEqual(calls, [['action', 'keydown']]);
        assert.equal(event.defaultPrevented, true);
        assert.equal(shortcuts.get('inKBMode'), true);
    });

    test('lets the handler ask for the default action', () => {
        shortcuts.register(
            'o',
            {
                open(event) {
                    event.doDefault = true;
                },
            },
            'open',
        );
        assert.equal(press('o').defaultPrevented, false);
    });

    test('ignores keys with no shortcut', () => {
        shortcuts.register('j', object, 'action');
        const event = press('x');
        assert.deepEqual(calls, []);
        assert.equal(event.defaultPrevented, false);
    });

    test('matches modifiers exactly', () => {
        shortcuts.register('Shift-J', object, 'action');
        press('j');
        assert.deepEqual(calls, []);
        press('j', { shiftKey: true });
        assert.equal(calls.length, 1);
    });

    test('maps Cmd to Ctrl off Apple platforms', () => {
        shortcuts.register('Cmd-s', object, 'action');
        press('s', { metaKey: true });
        assert.deepEqual(calls, []);
        press('s', { ctrlKey: true });
        assert.equal(calls.length, 1);
        assert.deepEqual(shortcuts.getHandlerForKey('Ctrl-s').slice(0, 2), [
            object,
            'action',
        ]);
    });

    test('the latest registration wins and deregistering restores the previous', () => {
        shortcuts.register('k', object, 'first');
        shortcuts.register('k', object, 'second');
        press('k');
        shortcuts.deregister('k', object, 'second');
        press('k');
        shortcuts.deregister('k', object, 'first');
        press('k');
        assert.deepEqual(calls, [
            ['second', 'keydown'],
            ['first', 'keydown'],
        ]);
        assert.equal(shortcuts.getHandlerForKey('k'), null);
    });

    test('deregister needs the same object and method', () => {
        shortcuts.register('k', object, 'first');
        shortcuts.deregister('k', object, 'second');
        shortcuts.deregister('k', {}, 'first');
        shortcuts.deregister('Shift-K', object, 'first');
        press('k');
        assert.equal(calls.length, 1);
    });

    test('does nothing while disabled', () => {
        shortcuts.register('j', object, 'action');
        shortcuts.set('isEnabled', false);
        const event = press('j');
        assert.deepEqual(calls, []);
        assert.equal(event.defaultPrevented, false);
    });

    test('an accept function can veto the handler', () => {
        shortcuts.register('j', object, 'action');
        const seen = [];
        const event = keyEvent('keydown', 'j');
        shortcuts.trigger(event, (handler) => {
            seen.push(handler[1]);
            return false;
        });
        assert.deepEqual(seen, ['action']);
        assert.deepEqual(calls, []);
        assert.equal(event.defaultPrevented, false);
    });

    test('a key handled on keydown is not handled again on keypress', () => {
        shortcuts.register('?', object, 'action');
        press('?', {}, 'keydown');
        press('?', {}, 'keypress');
        assert.deepEqual(calls, [['action', 'keydown']]);
    });

    test('handles keypress for keys that never had a keydown', () => {
        // e.g. a character produced by an IME or dead key
        shortcuts.register('é', object, 'action');
        press('é', {}, 'keypress');
        assert.deepEqual(calls, [['action', 'keypress']]);
    });

    test('activateKey runs the handler without an event', () => {
        shortcuts.register('g', object, 'action');
        shortcuts.activateKey('g');
        shortcuts.activateKey('h');
        assert.deepEqual(calls, [['action', 'activateKey']]);
    });

    test('moving the pointer leaves keyboard mode', () => {
        shortcuts.register('j', object, 'action');
        press('j');
        assert.equal(shortcuts.get('inKBMode'), true);
        document.dispatchEvent(new Event('pointermove'));
        assert.equal(shortcuts.get('inKBMode'), false);
    });

    test('stops handling events once destroyed', () => {
        const other = new GlobalKeyboardShortcuts();
        other.register('j', object, 'action');
        other.destroy();
        press('j');
        assert.deepEqual(calls, []);
        assert.equal(ViewEventsController.kbShortcuts, undefined);
    });

    describe('when focus is in a text field', () => {
        const input = () => el('input', { type: 'text' });

        test('plain keys are ignored by default', () => {
            shortcuts.register('j', object, 'action');
            const event = press('j', { target: input() });
            assert.deepEqual(calls, []);
            assert.equal(event.defaultPrevented, false);
        });

        test('Ctrl shortcuts still work by default', () => {
            shortcuts.register('Ctrl-j', object, 'action');
            shortcuts.register('Ctrl-Enter', object, 'second');
            press('j', { ctrlKey: true, target: input() });
            press('Enter', { ctrlKey: true, target: input() });
            assert.deepEqual(calls, [
                ['action', 'keydown'],
                ['second', 'keydown'],
            ]);
        });

        test('Ctrl with a named key other than Enter is ignored by default', () => {
            // Ctrl-ArrowLeft etc. move the cursor in the field
            shortcuts.register('Ctrl-ArrowLeft', object, 'action');
            press('ArrowLeft', { ctrlKey: true, target: input() });
            assert.deepEqual(calls, []);
        });

        test('ACTIVE_IN_INPUT makes a plain key work', () => {
            shortcuts.register('Escape', object, 'action', ACTIVE_IN_INPUT);
            press('Escape', { target: input() });
            assert.equal(calls.length, 1);
        });

        test('DISABLE_IN_INPUT turns off a Ctrl shortcut', () => {
            shortcuts.register('Ctrl-j', object, 'action', DISABLE_IN_INPUT);
            press('j', { ctrlKey: true, target: input() });
            assert.deepEqual(calls, []);
            press('j', { ctrlKey: true });
            assert.equal(calls.length, 1);
        });
    });
});

describe('focusIsInInput', () => {
    const eventOn = (target) => ({ target });

    test('is true for text inputs, textareas and selects', () => {
        assert.equal(focusIsInInput(eventOn(el('input'))), true);
        assert.equal(
            focusIsInInput(eventOn(el('input', { type: 'search' }))),
            true,
        );
        assert.equal(focusIsInInput(eventOn(el('textarea'))), true);
        assert.equal(focusIsInInput(eventOn(el('select'))), true);
    });

    test('is false for buttons-like inputs and other elements', () => {
        for (const type of ['checkbox', 'radio', 'file', 'submit']) {
            assert.equal(
                focusIsInInput(eventOn(el('input', { type }))),
                false,
                type,
            );
        }
        assert.equal(focusIsInInput(eventOn(el('div'))), false);
        assert.equal(focusIsInInput(eventOn(document.body)), false);
    });
});
