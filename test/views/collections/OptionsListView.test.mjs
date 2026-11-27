import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { document, flush } from '../helpers.mjs';

const { Class, isDestroyed } = await import('../../../source/core/Core.js');
const { Obj } = await import('../../../source/foundation/Object.js');
const { ObservableArray } =
    await import('../../../source/foundation/ObservableArray.js');
const { RootView } = await import('../../../source/views/RootView.js');
const { ScrollView } =
    await import('../../../source/views/containers/ScrollView.js');
const { ListItemView } =
    await import('../../../source/views/collections/ListItemView.js');
const { OptionsListView } =
    await import('../../../source/views/collections/OptionsListView.js');

const OptionView = Class({
    Name: 'OptionView',
    Extends: ListItemView,
    isFocused: false,
    layerTag: 'li',
});

const option = (name) => new Obj({ name });

const setup = ({
    focused = null,
    selected = null,
    autoScroll = false,
} = {}) => {
    const options = ['a', 'b', 'c'].map(option);
    const content = new ObservableArray(options.slice());
    const controller = new Obj({
        focused: focused === null ? null : options[focused],
        selected: selected === null ? null : options[selected],
    });
    const node = document.createElement('div');
    document.body.appendChild(node);
    const root = new RootView(node);
    const scrolls = [];
    const scrollView = new ScrollView({
        scrollTo(x, y, withAnimation) {
            scrolls.push([x, y, !!withAnimation]);
        },
    });
    root.insertView(scrollView);
    const list = new OptionsListView({
        content,
        controller,
        itemHeight: 10,
        autoScroll,
        getViewTypeForItem: () => OptionView,
    });
    scrollView.insertView(list);
    flush();
    return { list, options, content, controller, scrollView, scrolls };
};

const flags = (list, key) =>
    list.get('childViews').map((view) => view.get(key));

describe('OptionsListView', () => {
    test('renders a list element with an item per option', () => {
        const { list, options } = setup();
        assert.equal(list.get('layer').nodeName, 'UL');
        assert.deepEqual(
            list.get('childViews').map((view) => view.get('content')),
            options,
        );
        assert.equal(list.getView(options[1]), list.get('childViews')[1]);
        assert.equal(list.getView(option('z')), null);
    });

    test('marks the initially focused and selected options', () => {
        const { list } = setup({ focused: 1, selected: 2 });
        assert.deepEqual(flags(list, 'isFocused'), [false, true, false]);
        assert.deepEqual(flags(list, 'isSelected'), [false, false, true]);
    });

    test('moves focus and selection flags with the controller', () => {
        const { list, controller, options } = setup({ focused: 0 });
        controller.set('focused', options[2]);
        controller.set('selected', options[1]);
        flush();
        assert.deepEqual(flags(list, 'isFocused'), [false, false, true]);
        assert.deepEqual(flags(list, 'isSelected'), [false, true, false]);

        controller.set('focused', null);
        flush();
        assert.deepEqual(flags(list, 'isFocused'), [false, false, false]);
    });

    test('keeps option views when filtered out, to reuse them', () => {
        const { list, content, options } = setup();
        const viewB = list.getView(options[1]);
        content.replaceObjectsAt(1, 1, []);
        flush();
        assert.equal(list.get('childViews').length, 2);
        assert.equal(isDestroyed(viewB), false);

        content.replaceObjectsAt(0, 0, [options[1]]);
        flush();
        assert.equal(list.get('childViews')[0], viewB);
        assert.equal(viewB.get('index'), 0);
        assert.equal(viewB.get('isInDocument'), true);
    });

    test('destroys the view of an option that was destroyed', () => {
        const { list, content, options } = setup();
        const viewB = list.getView(options[1]);
        options[1].destroy();
        content.replaceObjectsAt(1, 1, []);
        flush();
        assert.equal(isDestroyed(viewB), true);
        assert.equal(list.getView(options[1]), null);
    });

    test('scrolls a newly focused option into view', async () => {
        const { list, controller, options, scrollView, scrolls } = setup({
            autoScroll: true,
        });
        scrollView.get('layer').offsetHeight = 100;
        scrollView.didResize();
        const viewC = list.getView(options[2]);
        viewC.get('layer').rect.top = 150;
        viewC.get('layer').offsetHeight = 20;
        controller.set('focused', options[2]);
        flush();
        // scrollIntoView waits for the item to finish moving.
        await new Promise((resolve) => setTimeout(resolve, 5));
        flush();
        // Bottom edge 170 below the 100px view: scroll so it is 10px clear.
        assert.deepEqual(scrolls, [[0, 80, true]]);
    });
});
