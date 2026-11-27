import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { Event } from '../../source/foundation/Event.js';

describe('Event', () => {
    test('carries type, target and extra properties', () => {
        const target = {};
        const event = new Event('foo', target, { detail: 42 });
        assert.equal(event.type, 'foo');
        assert.equal(event.target, target);
        assert.equal(event.detail, 42);
        assert.equal(event.defaultPrevented, false);
        assert.equal(event.propagationStopped, false);
    });

    test('preventDefault and stopPropagation set flags and chain', () => {
        const event = new Event('foo', null);
        assert.equal(event.preventDefault(), event);
        assert.equal(event.stopPropagation(), event);
        assert.equal(event.defaultPrevented, true);
        assert.equal(event.propagationStopped, true);
    });
});
