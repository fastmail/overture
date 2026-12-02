import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    byClass,
    find,
    findViews,
    fire,
    flush,
    makeController,
    makeSource,
    makeSuggestion,
    mount,
    unmount,
} from './helpers.mjs';

const { AutoCompleteView } =
    await import('../../../source/views/autocomplete/AutoCompleteView.js');
const { AutoCompleteOptionView, ProgressiveAutocompleteOptionView } =
    await import('../../../source/views/autocomplete/AutoCompleteOptionView.js');
const { ScrollView } =
    await import('../../../source/views/containers/ScrollView.js');
const { ButtonView } =
    await import('../../../source/views/controls/ButtonView.js');
const { ListView } =
    await import('../../../source/views/collections/ListView.js');
const { ProgressiveListView } =
    await import('../../../source/views/collections/ProgressiveListView.js');
const { Class } = await import('../../../source/core/Core.js');

const optionLabels = (view) =>
    findViews(view, AutoCompleteOptionView).map(
        (option) => option.get('content').label,
    );

describe('AutoCompleteView', () => {
    test('draws each source with its name and suggestions', () => {
        const contacts = makeSource('Contacts');
        const { controller } = makeController({
            middle: [
                {
                    source: contacts,
                    suggestions: [makeSuggestion('Ada'), makeSuggestion('Bo')],
                },
            ],
        });
        const view = mount(new AutoCompleteView({ controller }));
        const layer = view.get('layer');
        const sourceName = find(layer, byClass('v-AutoComplete-sourceName'));
        assert.equal(sourceName.textContent, 'Contacts');
        // The listbox's group carries the name for screen readers
        assert.equal(sourceName.getAttribute('aria-hidden'), 'true');
        assert.deepEqual(optionLabels(view), ['Ada', 'Bo']);
        // The middle section scrolls; top and bottom stay put
        const [scrollView] = findViews(view, ScrollView);
        assert.ok(scrollView);
        assert.deepEqual(optionLabels(scrollView), ['Ada', 'Bo']);
        unmount(view);
    });

    test('top, middle and bottom sections are drawn in order', () => {
        const section = (label) => [
            { source: makeSource(''), suggestions: [makeSuggestion(label)] },
        ];
        const { controller } = makeController({
            top: section('top'),
            middle: section('middle'),
            bottom: section('bottom'),
        });
        const view = mount(new AutoCompleteView({ controller }));
        assert.deepEqual(optionLabels(view), ['top', 'middle', 'bottom']);
        // An unnamed source draws no heading
        assert.equal(
            find(view.get('layer'), byClass('v-AutoComplete-sourceName')),
            null,
        );
        unmount(view);
    });

    test('a clearable source has a Clear all button', () => {
        const recent = makeSource('Recent', { isClearable: true });
        const { controller } = makeController({
            top: [{ source: recent, suggestions: [makeSuggestion('x')] }],
        });
        const view = mount(new AutoCompleteView({ controller }));
        const [clear] = findViews(view, ButtonView);
        assert.equal(clear.get('label'), 'Clear all');
        // Hidden from screen readers with its row, so not focusable either
        assert.equal(clear.get('layer').tabIndex, -1);
        clear.activate();
        assert.equal(recent.get('cleared'), 1);
        unmount(view);
    });

    test('a subclass header is drawn above the sources', () => {
        const WithHeader = Class({
            Name: 'WithHeader',
            Extends: AutoCompleteView,
            drawHeader: () => 'Suggestions',
        });
        const { controller } = makeController({});
        const view = mount(new WithHeader({ controller }));
        const header = find(
            view.get('layer'),
            byClass('v-AutoComplete-header'),
        );
        assert.equal(header.textContent, 'Suggestions');
        unmount(view);
    });

    test('redraws when the suggestions change', () => {
        const source = makeSource('People');
        const { controller } = makeController({
            middle: [{ source, suggestions: [makeSuggestion('Old')] }],
        });
        const view = mount(new AutoCompleteView({ controller }));
        // The view draws the controller's suggestions; its own suggestions
        // property (bound to the controller's in use) triggers the redraw.
        const suggestions = {
            middle: [{ source, suggestions: [makeSuggestion('New')] }],
        };
        controller.set('suggestions', suggestions);
        view.set('suggestions', suggestions);
        flush();
        assert.deepEqual(optionLabels(view), ['New']);
        unmount(view);
    });

    test('matches the width of the input', () => {
        const { controller } = makeController({});
        const view = mount(new AutoCompleteView({ controller }));
        assert.deepEqual(view.get('layout'), { width: 320 });
        controller.get('inputView').set('pxWidth', 400);
        flush();
        assert.deepEqual(view.get('layout'), { width: 400 });
        unmount(view);
    });

    test('pressing on it does not take focus from the input', () => {
        const { controller } = makeController({});
        const view = mount(new AutoCompleteView({ controller }));
        assert.equal(fire(view, 'pointerdown').defaultPrevented, true);
        assert.equal(fire(view, 'mousedown').defaultPrevented, true);
        // Listened for on the layer directly too, for touch
        assert.equal(
            view.get('layer').hasEventListener('mousedown', view),
            true,
        );
        unmount(view);
        assert.equal(
            view.get('layer').hasEventListener('mousedown', view),
            false,
        );
    });

    test('long sources with a fixed item height render progressively', () => {
        const listFor = (count, itemHeight) => {
            const source = makeSource('Many', { itemHeight });
            const suggestions = Array.from({ length: count }, (_, i) =>
                makeSuggestion('s' + i),
            );
            const { controller } = makeController({
                middle: [{ source, suggestions }],
            });
            const view = new AutoCompleteView({ controller }).render();
            return findViews(view, ListView)[0];
        };
        const long = listFor(26, 30);
        assert.ok(long instanceof ProgressiveListView);
        assert.equal(long.get('ItemView'), ProgressiveAutocompleteOptionView);
        assert.equal(long.get('itemHeight'), 30);
        // Short lists, or ones without a known item height, render in full
        for (const list of [listFor(25, 30), listFor(100, 0)]) {
            assert.ok(!(list instanceof ProgressiveListView));
            assert.equal(list.get('ItemView'), AutoCompleteOptionView);
        }
    });
});
