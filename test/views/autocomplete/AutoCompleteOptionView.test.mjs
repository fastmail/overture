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
const { Obj } = await import('../../../source/foundation/Object.js');
const { ButtonView } =
    await import('../../../source/views/controls/ButtonView.js');
const { ScrollView } =
    await import('../../../source/views/containers/ScrollView.js');

// Mounts an AutoCompleteView with one scrolling source of these suggestions
// and returns its option views.
const setUp = (suggestions, sourceExtra) => {
    const { controller, selected } = makeController({
        middle: [{ source: makeSource('', sourceExtra), suggestions }],
    });
    const view = mount(new AutoCompleteView({ controller }));
    return {
        view,
        controller,
        selected,
        focused: controller.get('focused'),
        options: findViews(view, AutoCompleteOptionView),
    };
};

describe('AutoCompleteOptionView rendering', () => {
    test('draws icon, label, description and help text', () => {
        const { view, options } = setUp([
            makeSuggestion('Ada Lovelace', {
                description: 'ada@example.com',
                helpText: 'Recent',
            }),
        ]);
        const layer = options[0].get('layer');
        assert.equal(layer.nodeName, 'LI');
        assert.ok(find(layer, (node) => node.nodeName === 'I'));
        const texts = [];
        const visit = (node) => {
            if (node.nodeType === 1 && node.className === 'u-truncate') {
                texts.push(node.textContent);
            }
            node.childNodes.forEach(visit);
        };
        visit(layer);
        assert.deepEqual(texts, ['Ada Lovelace', 'ada@example.com']);
        assert.ok(layer.textContent.endsWith('Recent'));
        assert.deepEqual(findViews(options[0], ButtonView), []);
        unmount(view);
    });

    test('a removable suggestion has a Remove button that removes it', () => {
        const suggestion = makeSuggestion('Old address', { isRemovable: true });
        const { view, options, selected } = setUp([suggestion]);
        const [remove] = findViews(options[0], ButtonView);
        assert.equal(remove.get('label'), 'Remove');
        remove.activate();
        assert.equal(suggestion.removed, 1);
        assert.deepEqual(selected, []);
        unmount(view);
    });

    test('is as tall as the list says items are', () => {
        const { view, options } = setUp([makeSuggestion('a')], {
            itemHeight: 44,
        });
        assert.deepEqual(options[0].get('layout'), { height: 44 });
        unmount(view);
    });
});

test('a progressive option is positioned by its index', () => {
    const listView = new Obj({
        itemHeight: 30,
        indexToOffset: (index) => index * 30 + 8,
    });
    const option = new ProgressiveAutocompleteOptionView({
        parentView: listView,
        index: 3,
    });
    assert.deepEqual(option.get('layout'), { top: 98, height: 30 });
    option.set('index', 4);
    assert.deepEqual(option.get('layout'), { top: 128, height: 30 });
    assert.equal(option.get('positioning'), 'absolute');
});

describe('AutoCompleteOptionView focus and selection', () => {
    test('hovering focuses the suggestion; leaving releases it', () => {
        const { view, options, focused } = setUp([
            makeSuggestion('a'),
            makeSuggestion('b'),
        ]);
        const [a, b] = options;
        fire(b, 'pointermove');
        assert.equal(focused.get('record'), b.get('content'));
        assert.equal(b.get('isFocused'), true);
        flush();
        assert.ok(b.get('layer').className.includes('is-focused'));
        fire(a, 'pointerleave');
        // Leaving an option that is not focused changes nothing
        assert.equal(focused.get('record'), b.get('content'));
        fire(b, 'pointerleave');
        assert.equal(focused.get('record'), null);
        unmount(view);
    });

    test('touch focuses on touchstart and releases on touchend', () => {
        const { view, options, focused } = setUp([makeSuggestion('a')]);
        fire(options[0], 'touchstart');
        assert.equal(focused.get('record'), options[0].get('content'));
        fire(options[0], 'touchend');
        assert.equal(focused.get('record'), null);
        unmount(view);
    });

    test('options start focused if they are the focused record', () => {
        const suggestions = [makeSuggestion('a'), makeSuggestion('b')];
        const { controller } = makeController({
            middle: [{ source: makeSource(''), suggestions }],
        });
        controller.get('focused').set('record', suggestions[1]);
        const view = mount(new AutoCompleteView({ controller }));
        assert.deepEqual(
            findViews(view, AutoCompleteOptionView).map((option) =>
                option.get('isFocused'),
            ),
            [false, true],
        );
        unmount(view);
    });

    test('the focused option is selected and the active descendant', () => {
        const { view, options, controller } = setUp([
            makeSuggestion('a'),
            makeSuggestion('b'),
        ]);
        const [a, b] = options;
        const activeOptionId = () =>
            controller.get('context').controller.get('activeOptionId');
        flush();
        assert.equal(view.get('layer').getAttribute('role'), 'listbox');
        assert.equal(a.get('layer').getAttribute('role'), 'option');
        assert.equal(a.get('layer').getAttribute('aria-selected'), 'false');
        fire(b, 'pointermove');
        flush();
        assert.equal(b.get('layer').getAttribute('aria-selected'), 'true');
        assert.equal(activeOptionId(), b.get('id'));
        fire(b, 'pointerleave');
        assert.equal(activeOptionId(), null);
        b.set('isFocused', true);
        unmount(view);
        assert.equal(activeOptionId(), null);
    });

    test('a click selects the suggestion', () => {
        const { view, options, selected } = setUp([makeSuggestion('a')]);
        const event = fire(options[0], 'click');
        assert.deepEqual(selected, [[options[0].get('content'), true]]);
        assert.equal(event.defaultPrevented, true);
        assert.equal(event.propagationStopped, true);
        unmount(view);
    });

    test('a click bubbling up from a child view is ignored', () => {
        const { view, options, selected } = setUp([makeSuggestion('a')]);
        fire(options[0], 'click', { targetView: null });
        assert.deepEqual(selected, []);
        unmount(view);
    });

    test('listens for pointer moves only while in the document', () => {
        const { view, options } = setUp([makeSuggestion('a')]);
        const option = options[0];
        const layer = option.get('layer');
        assert.equal(layer.hasEventListener('pointermove', option), true);
        assert.equal(layer.hasEventListener('pointerleave', option), true);
        unmount(view);
        assert.equal(layer.hasEventListener('pointermove', option), false);
        assert.equal(layer.hasEventListener('pointerleave', option), false);
    });
});

describe('AutoCompleteOptionView scrolling', () => {
    const scrollCalls = (scrollView) => {
        const calls = [];
        scrollView.scrollTo = (...args) => calls.push(args);
        return calls;
    };

    // The scroll view shows 0-100px; the second option is at 300-330px.
    const setUpScroll = () => {
        const result = setUp([makeSuggestion('a'), makeSuggestion('b')]);
        const [scrollView] = findViews(result.view, ScrollView);
        scrollView.get('layer').offsetHeight = 100;
        scrollView.computedPropertyDidChange('pxLayout');
        const option = result.options[1];
        option.get('layer').rect = { top: 300, left: 0, height: 30 };
        option.get('layer').offsetHeight = 30;
        option.computedPropertyDidChange('pxLayout');
        return { ...result, scrollView, option };
    };

    test('focusing from the keyboard scrolls the option into view', () => {
        const { view, scrollView, option, focused } = setUpScroll();
        const calls = scrollCalls(scrollView);
        focused.set('record', option.get('content'));
        flush();
        assert.equal(option.get('isFocused'), true);
        // Scrolled so the option sits half its height above the bottom
        assert.deepEqual(calls, [[0, 300 + 30 - 100 + 15, true]]);
        unmount(view);
    });

    test('focusing by pointer does not scroll', () => {
        const { view, scrollView, option } = setUpScroll();
        const calls = scrollCalls(scrollView);
        fire(option, 'pointermove');
        flush();
        assert.deepEqual(calls, []);
        unmount(view);
    });

    test('an option already in view does not scroll', () => {
        const { view, scrollView, options, focused } = setUpScroll();
        const calls = scrollCalls(scrollView);
        options[0].get('layer').rect = { top: 10, left: 0, height: 30 };
        focused.set('record', options[0].get('content'));
        flush();
        assert.deepEqual(calls, []);
        assert.ok(find(view.get('layer'), byClass('is-focused')));
        unmount(view);
    });
});
