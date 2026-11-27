import assert from 'node:assert/strict';
import { test } from 'node:test';

import { colorIsDark } from '../../source/color/colorIsDark.js';

test('dark colours are dark', () => {
    for (const color of [
        'black',
        '#333',
        'navy',
        'rgb(128, 0, 0)',
        'hsl(0, 0%, 40%)',
    ]) {
        assert.equal(colorIsDark(color), true, color);
    }
});

test('light colours are not dark', () => {
    for (const color of [
        'white',
        '#ffff00',
        'pink',
        'rgb(200, 200, 200)',
        'hsl(0, 0%, 70%)',
    ]) {
        assert.equal(colorIsDark(color), false, color);
    }
});

test('judges by perceived lightness, not channel values', () => {
    // Pure green and pure blue have the same channel sum, but green is
    // perceptually far lighter.
    assert.equal(colorIsDark('#00ff00'), false);
    assert.equal(colorIsDark('#0000ff'), true);
});

test('the threshold is at CIELAB lightness 59', () => {
    // #8d8d8d has L* ~ 58.6, #8e8e8e ~ 59.02.
    assert.equal(colorIsDark('#8d8d8d'), true);
    assert.equal(colorIsDark('#8e8e8e'), false);
});
