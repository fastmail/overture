// _Binding, _DragController and _View share one pattern: a live-bound slot
// that starts empty and is filled in by the module that defines the class.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as BindingSlot from '../../source/_codependent/_Binding.js';
import * as DragControllerSlot from '../../source/_codependent/_DragController.js';
import * as ViewSlot from '../../source/_codependent/_View.js';

const slots = [
    ['Binding', BindingSlot, 'setBinding'],
    ['DragController', DragControllerSlot, 'setDragController'],
    ['View', ViewSlot, 'setView'],
];

for (const [name, slot, setterName] of slots) {
    test(`${name} starts null and the setter updates the live export`, () => {
        assert.equal(slot[name], null);
        const value = class {};
        assert.equal(slot[setterName](value), value);
        assert.equal(slot[name], value);
    });
}

test('the slots are independent of each other', () => {
    const view = class {};
    ViewSlot.setView(view);
    BindingSlot.setBinding(null);
    assert.equal(ViewSlot.View, view);
    assert.equal(BindingSlot.Binding, null);
});
