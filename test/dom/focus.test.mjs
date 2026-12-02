import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

const { isDrawn, isTabbable, isTextField } =
    await import('../../source/dom/focus.js');

// Just the properties the helpers read
const node = (props) => ({
    nodeName: 'DIV',
    tabIndex: -1,
    getClientRects: () => [{}],
    ...props,
});
const input = (type) => node({ nodeName: 'INPUT', type, tabIndex: 0 });

describe('isTextField', () => {
    test('is true for fields that are typed into', () => {
        for (const type of ['text', 'search', 'email', 'number', 'date']) {
            assert.equal(isTextField(input(type)), true, type);
        }
        assert.equal(isTextField(node({ nodeName: 'TEXTAREA' })), true);
        assert.equal(isTextField(node({ isContentEditable: true })), true);
    });

    test('is false for other inputs and elements', () => {
        for (const type of ['checkbox', 'radio', 'button', 'range', 'file']) {
            assert.equal(isTextField(input(type)), false, type);
        }
        assert.equal(isTextField(node({ nodeName: 'SELECT' })), false);
        assert.equal(isTextField(node()), false);
    });
});

describe('isTabbable', () => {
    test('needs a tab index, to be enabled, visible and drawn', () => {
        assert.equal(isTabbable(input('text')), true);
        assert.equal(isTabbable(node()), false);
        assert.equal(isTabbable({ ...input('text'), disabled: true }), false);
        assert.equal(isTabbable(input('hidden')), false);
        const hidden = { ...input('text'), getClientRects: () => [] };
        assert.equal(isDrawn(hidden), false);
        assert.equal(isTabbable(hidden), false);
    });
});
