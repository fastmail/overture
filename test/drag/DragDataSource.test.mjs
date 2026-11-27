import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { Class, DragDataSource, DragEffect } from './helpers.mjs';

// As the docs suggest, a standalone data source is the mixin used as a class.
const DataSource = Class({
    Name: 'DataSource',
    Extends: Object,
    Mixin: DragDataSource,
    init: DragDataSource.init,
});

describe('DragDataSource', () => {
    test('offers the types and data it was given', () => {
        const source = new DataSource({
            'text/plain': 'My *data*',
            'text/html': 'My <strong>data</strong>',
        });
        assert.equal(source.get('isDragDataSource'), true);
        assert.deepEqual(source.get('dragDataTypes'), [
            'text/plain',
            'text/html',
        ]);
        assert.equal(source.getDragDataOfType('text/plain'), 'My *data*');
        assert.equal(source.getDragDataOfType('image/png'), undefined);
        assert.equal(source.get('allowedDragEffects'), DragEffect.ALL);
    });

    test('is empty without data', () => {
        const source = new DataSource();
        assert.deepEqual(source.get('dragDataTypes'), []);
        assert.equal(source.getDragDataOfType('text/plain'), undefined);
    });
});
