import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { DragEffect, DropTarget, makeView, Obj } from './helpers.mjs';

const { COPY, DEFAULT, MOVE } = DragEffect;

const makeDrag = (dataTypes = []) =>
    new Obj({ dataTypes, dropEffect: DEFAULT });

describe('DropTarget', () => {
    test('accepts a drag carrying any of its accepted data types', () => {
        const target = makeView({
            dropTarget: true,
            dropAcceptedDataTypes: { 'text/plain': true, 'Files': true },
        });
        assert.equal(target.willAcceptDrag(makeDrag(['x', 'Files'])), true);
        assert.equal(target.willAcceptDrag(makeDrag(['text/html'])), false);
        assert.equal(target.willAcceptDrag(makeDrag([])), false);
    });

    test('accepts nothing by default', () => {
        const target = makeView({ dropTarget: true });
        assert.equal(target.willAcceptDrag(makeDrag(['text/plain'])), false);
        assert.equal(DropTarget.dropEffect, MOVE);
    });

    test('entering sets its drop effect on the drag', () => {
        const target = makeView({ dropTarget: true, dropEffect: COPY });
        const drag = makeDrag();
        target.dropEntered(drag);
        assert.equal(drag.dropEffect, COPY);
        assert.equal(target.hasDragOver, true);
    });

    test('exiting resets the drag, unless the drag is ending', () => {
        const target = makeView({ dropTarget: true, dropEffect: COPY });
        const drag = makeDrag();
        target.dropEntered(drag);
        target.dropExited(drag, false);
        assert.equal(drag.dropEffect, DEFAULT);
        assert.equal(target.hasDragOver, false);

        target.dropEntered(drag);
        target.dropExited(drag, true);
        assert.equal(drag.dropEffect, COPY, 'kept for the drop');
        assert.equal(target.hasDragOver, false);
    });
});
