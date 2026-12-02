/*
    Fixtures for the autocomplete view tests, on top of the controls' fake
    DOM: stand-ins for the autocomplete controller, its context, suggestion
    sources and suggestions, implementing just the interface the views call.
*/
import { document } from '../controls/helpers.mjs';

const { Obj } = await import('../../../source/foundation/Object.js');

export * from '../controls/helpers.mjs';

export const makeSuggestion = (label, extra = {}) => ({
    label,
    removed: 0,
    drawIcon: () => document.createElement('i'),
    drawLabel: () => label,
    drawDescription: () => extra.description || null,
    drawHelpText: () => extra.helpText || null,
    isRemovable: () => !!extra.isRemovable,
    remove() {
        this.removed += 1;
    },
});

export const makeSource = (name, extra = {}) =>
    new Obj({
        name,
        itemHeight: extra.itemHeight || 0,
        cleared: 0,
        isClearable: () => !!extra.isClearable,
        clear() {
            this.cleared += 1;
        },
    });

// The context is what the suggestion list views get as their controller;
// its own controller is the AutoCompleteController that selections go to.
export const makeController = (suggestions = {}) => {
    const selected = [];
    const context = {
        controller: new Obj({
            activeOptionId: null,
            select: (suggestion, isClick) =>
                selected.push([suggestion, isClick]),
        }),
    };
    const controller = new Obj({
        context,
        focused: new Obj({ record: null }),
        suggestions,
        inputView: new Obj({ pxWidth: 320 }),
    });
    return { controller, context, selected };
};
