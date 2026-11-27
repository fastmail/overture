/*
    The platform-dependent parts of the application package as they behave on
    macOS: UA decides isApple once, at import time, so these run in their own
    process with navigator.platform set to a Mac.
*/
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

globalThis.APPLICATION_TEST_PLATFORM = 'MacIntel';
const { keyEvent } = await import('./helpers.mjs');

const { isApple } = await import('../../source/ua/UA.js');
const { toPlatformKey } =
    await import('../../source/application/toPlatformKey.js');
const { formatKeyForPlatform } =
    await import('../../source/application/formatKeyForPlatform.js');
const { DELETE_ITEM } =
    await import('../../source/application/keyboardShortcuts.js');
const { GlobalKeyboardShortcuts } =
    await import('../../source/application/GlobalKeyboardShortcuts.js');
const { ViewEventsController } =
    await import('../../source/views/ViewEventsController.js');
const { create: el } = await import('../../source/dom/Element.js');

test('the fake navigator is detected as Apple', () => {
    assert.equal(isApple, true);
});

describe('toPlatformKey (Apple)', () => {
    test('maps Cmd to Meta, the command key', () => {
        assert.equal(toPlatformKey('Cmd-k'), 'Meta-k');
    });

    test('leaves the case of a shifted key alone', () => {
        assert.equal(toPlatformKey('Cmd-Shift-Z'), 'Meta-Shift-Z');
        assert.equal(toPlatformKey('Cmd-Shift-z'), 'Meta-Shift-z');
    });
});

describe('formatKeyForPlatform (Apple)', () => {
    test('uses the Mac modifier symbols in the Mac order', () => {
        assert.equal(formatKeyForPlatform('Cmd-Shift-z'), '⇧⌘Z');
        assert.equal(formatKeyForPlatform('Cmd-Alt-Ctrl-x'), '⌃⌥⌘X');
    });

    test('uses symbols for Enter, Backspace and Delete', () => {
        assert.equal(formatKeyForPlatform('Cmd-Enter'), '⌘↵');
        assert.equal(formatKeyForPlatform('Cmd-Backspace'), '⌘⌫');
        assert.equal(formatKeyForPlatform('Delete'), '⌦');
    });
});

describe('DELETE_ITEM (Apple)', () => {
    test('is Cmd-Backspace', () => {
        assert.equal(DELETE_ITEM, 'Cmd-Backspace');
    });
});

describe('GlobalKeyboardShortcuts (Apple)', () => {
    test('a Cmd shortcut fires on the command key, not Ctrl', () => {
        const shortcuts = new GlobalKeyboardShortcuts();
        const calls = [];
        shortcuts.register(
            'Cmd-Shift-Z',
            { redo: () => calls.push('redo') },
            'redo',
        );

        ViewEventsController.handleEvent(
            keyEvent('keydown', 'z', { ctrlKey: true, shiftKey: true }),
        );
        assert.deepEqual(calls, []);

        ViewEventsController.handleEvent(
            keyEvent('keydown', 'z', { metaKey: true, shiftKey: true }),
        );
        assert.deepEqual(calls, ['redo']);
        shortcuts.destroy();
    });

    test('a Cmd shortcut stays active in a text field', () => {
        const shortcuts = new GlobalKeyboardShortcuts();
        const calls = [];
        shortcuts.register('Cmd-k', { go: () => calls.push('go') }, 'go');
        const input = el('input', { type: 'text' });

        ViewEventsController.handleEvent(
            keyEvent('keydown', 'k', { metaKey: true, target: input }),
        );
        assert.deepEqual(calls, ['go']);
        shortcuts.destroy();
    });
});
