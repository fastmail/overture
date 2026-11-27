import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { flush, makeRoot } from '../helpers.mjs';

const { View } = await import('../../../source/views/View.js');
const { TextView } = await import('../../../source/views/content/TextView.js');

describe('TextView', () => {
    test('draws its value in a span, with an optional tooltip', () => {
        const plain = new TextView({ value: 'Hello' }).render();
        const layer = plain.get('layer');
        assert.equal(layer.nodeName, 'SPAN');
        assert.equal(layer.textContent, 'Hello');
        assert.equal(layer.hasAttribute('title'), false);

        const tipped = new TextView({ value: 'Hi', tooltip: 'Greeting' });
        assert.equal(tipped.render().get('layer').title, 'Greeting');
    });

    test('honours a custom layer tag', () => {
        const view = new TextView({ layerTag: 'h1', value: 'T' }).render();
        assert.equal(view.get('layer').nodeName, 'H1');
    });

    test('updates the text and tooltip in place', () => {
        const root = makeRoot(View);
        const view = new TextView({ value: 'one', tooltip: 'tip' });
        root.insertView(view);
        const layer = view.get('layer');

        view.set('value', 'two');
        flush();
        assert.equal(layer.textContent, 'two');
        assert.equal(layer.childNodes.length, 1);

        view.set('tooltip', 'new tip');
        flush();
        assert.equal(layer.title, 'new tip');

        view.set('tooltip', '');
        flush();
        assert.equal(layer.hasAttribute('title'), false);
        assert.equal(view.get('layer'), layer, 'same layer throughout');
    });
});
