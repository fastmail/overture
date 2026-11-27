import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { document } from './helpers.mjs';

const { create } = await import('../../source/dom/Stylesheet.js');

describe('Stylesheet.create', () => {
    test('appends a style element with the CSS to the head', () => {
        const style = create('theme', 'body { color: red }');
        assert.equal(style.nodeName, 'STYLE');
        assert.equal(style.id, 'theme');
        assert.equal(style.getAttribute('type'), 'text/css');
        assert.equal(style.textContent, 'body { color: red }');
        assert.equal(document.head.lastChild, style);
    });
});
