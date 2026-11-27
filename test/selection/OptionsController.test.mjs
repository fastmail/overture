import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { flush } from './helpers.mjs';

const { OptionsController } =
    await import('../../source/selection/OptionsController.js');
const { Obj } = await import('../../source/foundation/Object.js');
const { ObservableArray } =
    await import('../../source/foundation/ObservableArray.js');

const option = (name, isDisabled = false) => new Obj({ name, isDisabled });

const makeOptions = () => [
    option('Apple'),
    option('Banana split'),
    option('Cherry', true),
    option('Date'),
    option('Élan'),
];

const names = (list) =>
    (Array.isArray(list) ? list : list.get('[]')).map((item) =>
        item.get('name'),
    );

const setup = (mixin = {}) => {
    const content = makeOptions();
    const controller = new OptionsController({ content, ...mixin });
    const focusedName = () => controller.get('focused')?.get('name') ?? null;
    return { content, controller, focusedName };
};

describe('OptionsController', () => {
    test('offers all the content when there is no search', () => {
        const { controller, content } = setup();
        assert.equal(controller.get('options'), content);
    });

    test('accepts an observable array as content', () => {
        const content = new ObservableArray(makeOptions());
        const controller = new OptionsController({ content });
        assert.deepEqual(names(controller.get('options')), names(content));
    });

    test('filters by the start of words, ignoring case and accents', () => {
        const { controller } = setup();
        controller.set('search', 'spl');
        flush();
        assert.deepEqual(names(controller.get('options')), ['Banana split']);
        controller.set('search', 'ela');
        flush();
        assert.deepEqual(names(controller.get('options')), ['Élan']);
        controller.set('search', 'nana');
        flush();
        assert.deepEqual(names(controller.get('options')), []);
    });

    test('requires every search term to match', () => {
        const { controller } = setup();
        controller.set('search', 'ban sp');
        flush();
        assert.deepEqual(names(controller.get('options')), ['Banana split']);
        controller.set('search', 'ban ap');
        flush();
        assert.deepEqual(names(controller.get('options')), []);
    });

    test('resetSearch clears the filter', () => {
        const { controller, content } = setup();
        controller.set('search', 'apple');
        flush();
        controller.resetSearch();
        flush();
        assert.deepEqual(names(controller.get('options')), names(content));
    });

    test('updates an observable array of options in place', () => {
        const options = new ObservableArray();
        const { controller } = setup({ options });
        controller.set('search', 'd');
        flush();
        assert.equal(controller.get('options'), options);
        assert.deepEqual(names(options), ['Date']);
    });

    test('refilters when the content changes', () => {
        const { controller } = setup();
        controller.set('search', 'b');
        flush();
        controller.set('content', [option('Blueberry'), option('Fig')]);
        flush();
        assert.deepEqual(names(controller.get('options')), ['Blueberry']);
    });

    describe('focus', () => {
        test('nothing is focused unless filtering', () => {
            const { controller } = setup();
            assert.equal(controller.get('focused'), null);
            controller.set('isFiltering', true);
            controller.focusNext();
            controller.set('isFiltering', false);
            assert.equal(controller.get('focused'), null);
        });

        test('starting to filter focuses the first option', () => {
            const { controller, focusedName } = setup();
            controller.set('isFiltering', true);
            assert.equal(focusedName(), 'Apple');
        });

        test('focusNext and focusPrevious wrap and skip disabled options', () => {
            const { controller, focusedName } = setup({ isFiltering: true });
            controller.focusNext();
            assert.equal(focusedName(), 'Banana split');
            controller.focusNext();
            assert.equal(focusedName(), 'Date');
            controller.focusNext();
            controller.focusNext();
            assert.equal(focusedName(), 'Apple');
            controller.focusPrevious();
            assert.equal(focusedName(), 'Élan');
        });

        test('focusPrevious with nothing focused goes to the last option', () => {
            const { controller, focusedName } = setup();
            controller.focusPrevious();
            assert.equal(focusedName(), 'Élan');
        });

        test('stays put if no other option may be focused', () => {
            const content = [option('Only'), option('Off', true)];
            const controller = new OptionsController({
                content,
                isFiltering: true,
            });
            controller.focusNext();
            assert.equal(controller.get('focused'), content[0]);
        });

        test('getAdjacent returns undefined with no options', () => {
            const controller = new OptionsController({ content: [] });
            assert.equal(controller.getAdjacent(1), undefined);
        });

        test('a disabled option cannot be focused', () => {
            const { controller, content } = setup();
            controller.focus(content[2]);
            assert.equal(controller.get('focused'), null);
        });

        test('keeps focus on an option that survives filtering', () => {
            const { controller, content, focusedName } = setup({
                isFiltering: true,
            });
            controller.focus(content[3]);
            controller.set('search', 'd');
            flush();
            assert.equal(focusedName(), 'Date');
        });

        test('moves focus to the first match if the focused option is filtered out', () => {
            const { controller, focusedName } = setup({ isFiltering: true });
            controller.set('search', 'b');
            flush();
            assert.equal(focusedName(), 'Banana split');
            controller.set('search', 'zzz');
            flush();
            assert.equal(focusedName(), null);
        });
    });

    describe('selection', () => {
        test('selectFocused selects the focused option and clears the search', () => {
            const selected = [];
            const { controller } = setup({
                isFiltering: true,
                select(item) {
                    selected.push(item.get('name'));
                },
            });
            controller.set('search', 'dat');
            flush();
            controller.selectFocused();
            flush();
            assert.deepEqual(selected, ['Date']);
            assert.equal(controller.get('search'), '');
        });

        test('selectFocused does nothing with nothing focused', () => {
            const selected = [];
            const { controller } = setup({
                select: (item) => selected.push(item),
            });
            controller.selectFocused();
            assert.deepEqual(selected, []);
        });

        test('setting selected stops filtering and fires done', () => {
            const { controller, content } = setup({ isFiltering: true });
            let done = 0;
            controller.on('done', () => {
                done += 1;
            });
            controller.set('selected', content[0]);
            assert.equal(controller.get('isFiltering'), false);
            assert.equal(controller.get('focused'), null);
            assert.equal(done, 1);
        });
    });
});
