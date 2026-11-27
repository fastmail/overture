import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { installFakeDOM } from './fakeDOM.mjs';

// A browser without unprefixed user-select; Element.js probes for it when
// first loaded, so the fake DOM must be set up this way before the import.
installFakeDOM({ supportsUserSelect: false, userAgent: 'Safari/605' });
const { create: el, cssStringFromKeyValue } =
    await import('../../source/dom/Element.js');

describe('Element without unprefixed user-select', () => {
    test('cssStringFromKeyValue writes the prefixed property', () => {
        assert.equal(
            cssStringFromKeyValue({ userSelect: 'none' }),
            '-webkit-user-select:none;',
        );
    });

    test('setting the userSelect style uses the prefixed name', () => {
        const node = el('div', { styles: { userSelect: 'none' } });
        assert.equal(node.style.WebkitUserSelect, 'none');
    });
});
