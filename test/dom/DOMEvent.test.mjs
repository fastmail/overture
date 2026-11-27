import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { isClickModified, lookupKey } from '../../source/dom/DOMEvent.js';

const keydown = (key, props = {}) => ({ type: 'keydown', key, ...props });
const keypress = (key, props = {}) => ({ type: 'keypress', key, ...props });

describe('lookupKey', () => {
    test('returns lower-case letters, ignoring caps lock', () => {
        assert.equal(lookupKey(keydown('a')), 'a');
        assert.equal(lookupKey(keydown('A')), 'a');
    });

    test('upper-cases a letter when shift is held', () => {
        assert.equal(lookupKey(keydown('a', { shiftKey: true })), 'Shift-A');
    });

    test('prefixes modifiers in alphabetical order', () => {
        const event = keydown('x', {
            altKey: true,
            ctrlKey: true,
            metaKey: true,
            shiftKey: true,
        });
        assert.equal(lookupKey(event), 'Alt-Ctrl-Meta-Shift-X');
    });

    test('names the space bar', () => {
        assert.equal(lookupKey(keydown(' ')), 'Space');
        assert.equal(lookupKey(keydown(' ', { ctrlKey: true })), 'Ctrl-Space');
    });

    test('passes named keys through', () => {
        assert.equal(lookupKey(keydown('ArrowUp')), 'ArrowUp');
        assert.equal(
            lookupKey(keydown('Enter', { metaKey: true })),
            'Meta-Enter',
        );
    });

    test('uses the physical key when Alt produces a non-ASCII character', () => {
        // Alt-A on a Mac types å; Alt-3 on some layouts types £
        assert.equal(
            lookupKey(keydown('å', { altKey: true, code: 'KeyA' })),
            'Alt-a',
        );
        assert.equal(
            lookupKey(keydown('£', { altKey: true, code: 'Digit3' })),
            'Alt-3',
        );
    });

    test('keeps an ASCII character typed with Alt', () => {
        // e.g. Alt-3 for # on a UK Mac keyboard
        assert.equal(
            lookupKey(keydown('#', { altKey: true, code: 'Digit3' })),
            'Alt-#',
        );
    });

    test('leaves a non-ASCII Alt key alone if its code is not a letter or digit', () => {
        assert.equal(
            lookupKey(keydown('¬', { altKey: true, code: 'Backquote' })),
            'Alt-¬',
        );
    });

    test('drops Shift and Alt from a keypress of a symbol', () => {
        // The layout may need Shift/Alt to type the symbol at all
        assert.equal(lookupKey(keypress('?', { shiftKey: true })), '?');
        assert.equal(lookupKey(keypress('@', { altKey: true })), '@');
        assert.equal(
            lookupKey(keypress('?', { shiftKey: true, ctrlKey: true })),
            'Ctrl-?',
        );
    });

    test('keeps Shift on a keypress of a named key', () => {
        assert.equal(
            lookupKey(keypress('Enter', { shiftKey: true })),
            'Shift-Enter',
        );
    });

    test('omits modifiers when asked', () => {
        const event = keydown('k', { ctrlKey: true, shiftKey: true });
        assert.equal(lookupKey(event, true), 'K');
    });
});

describe('isClickModified', () => {
    const click = (props) => ({
        button: 0,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        ...props,
    });

    test('is false for a plain primary click', () => {
        assert.equal(isClickModified(click()), false);
    });

    test('is true for a secondary or middle button', () => {
        assert.equal(isClickModified(click({ button: 1 })), true);
        assert.equal(isClickModified(click({ button: 2 })), true);
    });

    test('is true when any modifier is held', () => {
        for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
            assert.equal(
                isClickModified(click({ [modifier]: true })),
                true,
                modifier,
            );
        }
    });
});
