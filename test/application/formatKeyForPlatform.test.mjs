import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import './helpers.mjs';

const { formatKeyForPlatform } =
    await import('../../source/application/formatKeyForPlatform.js');

// See apple.test.mjs for the same on macOS/iOS.
describe('formatKeyForPlatform (not Apple)', () => {
    test('spells out modifiers and capitalises the key', () => {
        assert.equal(formatKeyForPlatform('Cmd-k'), 'Ctrl-K');
        assert.equal(formatKeyForPlatform('Alt-Shift-n'), 'Alt-Shift-N');
    });

    test('orders modifiers as is conventional off Apple platforms', () => {
        assert.equal(
            formatKeyForPlatform('Shift-Alt-Ctrl-Meta-x'),
            'Meta-Ctrl-Alt-Shift-X',
        );
    });

    test('uses symbols and short names for special keys', () => {
        assert.equal(formatKeyForPlatform('ArrowUp'), '↑');
        assert.equal(formatKeyForPlatform('Shift-ArrowLeft'), 'Shift-←');
        assert.equal(formatKeyForPlatform('Escape'), 'Esc');
        assert.equal(formatKeyForPlatform('Cmd-Enter'), 'Ctrl-Enter');
        assert.equal(formatKeyForPlatform('Delete'), 'Delete');
    });

    test('capitalises other named keys', () => {
        assert.equal(formatKeyForPlatform('Cmd-Shift-Tab'), 'Ctrl-Shift-Tab');
        assert.equal(formatKeyForPlatform('Space'), 'Space');
    });
});
