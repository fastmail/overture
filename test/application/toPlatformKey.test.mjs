import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import './helpers.mjs';

const { toPlatformKey } =
    await import('../../source/application/toPlatformKey.js');
const { DELETE_ITEM } =
    await import('../../source/application/keyboardShortcuts.js');

// See apple.test.mjs for the same on macOS/iOS.
describe('toPlatformKey (not Apple)', () => {
    test('maps Cmd to Ctrl', () => {
        assert.equal(toPlatformKey('Cmd-k'), 'Ctrl-k');
        assert.equal(toPlatformKey('Alt-Cmd-Enter'), 'Alt-Ctrl-Enter');
    });

    test('upper-cases a letter shifted with Cmd, as Ctrl reports it', () => {
        assert.equal(toPlatformKey('Cmd-Shift-z'), 'Ctrl-Shift-Z');
        assert.equal(toPlatformKey('Cmd-Shift-Enter'), 'Ctrl-Shift-Enter');
    });

    test('leaves keys without Cmd alone', () => {
        assert.equal(toPlatformKey('Shift-z'), 'Shift-z');
        assert.equal(toPlatformKey('Meta-k'), 'Meta-k');
        assert.equal(toPlatformKey('j'), 'j');
    });
});

describe('DELETE_ITEM (not Apple)', () => {
    test('is the Delete key', () => {
        assert.equal(DELETE_ITEM, 'Delete');
    });
});
