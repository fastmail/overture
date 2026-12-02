import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { flush, makeRoot, textOf } from '../helpers.mjs';

const { Class, isDestroyed, meta } =
    await import('../../../source/core/Core.js');
const { Obj } = await import('../../../source/foundation/Object.js');
const { ObservableArray } =
    await import('../../../source/foundation/ObservableArray.js');
const { View } = await import('../../../source/views/View.js');
const { ListView } =
    await import('../../../source/views/collections/ListView.js');
const { ListItemView } =
    await import('../../../source/views/collections/ListItemView.js');

const ItemView = Class({
    Name: 'TestItemView',
    Extends: ListItemView,
    draw() {
        const content = this.get('content');
        return [content && content.get ? content.get('name') : String(content)];
    },
});

const item = (name) => new Obj({ name, storeKey: 'sk-' + name });
const items = (...names) => names.map(item);

const setup = (mixin) => {
    const root = makeRoot(View);
    const content = new ObservableArray(items('a', 'b', 'c'));
    const list = new ListView(
        Object.assign({ ItemView, itemHeight: 10, content }, mixin),
    );
    root.insertView(list);
    return { root, list, content };
};

const renderedNames = (list) => list.get('layer').childNodes.map(textOf);
const viewNames = (list) =>
    list.get('childViews').map((view) => view.get('content').get('name'));

describe('ListView rendering', () => {
    test('renders an item view per item, in order', () => {
        const { list, content } = setup();
        assert.deepEqual(renderedNames(list), ['a', 'b', 'c']);
        const views = list.get('childViews');
        assert.equal(views.length, 3);
        views.forEach((view, i) => {
            assert.ok(view instanceof ItemView);
            assert.equal(view.get('index'), i);
            assert.equal(view.get('list'), content);
            assert.equal(view.get('parentView'), list);
            assert.equal(view.get('isInDocument'), true);
        });
    });

    test('positions item views by index and sizes itself to fit', () => {
        const { list } = setup();
        assert.deepEqual(list.get('layout'), { height: 30 });
        const tops = list
            .get('childViews')
            .map((view) => view.get('layer').style.top);
        assert.deepEqual(tops, ['0px', '10px', '20px']);
    });

    test('has no explicit height without an itemHeight', () => {
        const list = new ListView({
            ItemView,
            content: new ObservableArray(items('a')),
        });
        assert.deepEqual(list.get('layout'), {});
        assert.deepEqual(new ListView({ itemHeight: 10 }).get('layout'), {
            height: 0,
        });
    });

    test('renders nothing without content', () => {
        const root = makeRoot(View);
        const list = new ListView({ ItemView });
        root.insertView(list);
        assert.equal(list.get('layer').childNodes.length, 0);
    });

    test('draws unmanaged child views before the items', () => {
        const header = new View({ className: 'header' });
        const { list } = setup({ childViews: [header] });
        assert.equal(list.get('layer').firstChild, header.get('layer'));
        assert.equal(list.get('layer').childNodes.length, 4);
    });

    test('changing itemHeight relays out item views', () => {
        const { list } = setup();
        list.set('itemHeight', 20);
        flush();
        assert.deepEqual(list.get('layout'), { height: 60 });
        assert.equal(list.get('childViews')[2].get('layer').style.top, '40px');
    });
});

describe('ListView updates', () => {
    test('insertions reuse existing views and create only new ones', () => {
        const { list, content } = setup();
        const [viewA, viewB, viewC] = list.get('childViews');
        content.replaceObjectsAt(1, 0, items('x'));
        flush();
        assert.deepEqual(renderedNames(list), ['a', 'x', 'b', 'c']);
        const views = list.get('childViews');
        assert.equal(views[0], viewA);
        assert.equal(views[2], viewB);
        assert.equal(views[3], viewC);
        assert.deepEqual(
            views.map((view) => view.get('index')),
            [0, 1, 2, 3],
        );
        assert.equal(viewC.get('layer').style.top, '30px');
    });

    test('removed items have their views detached and destroyed', () => {
        const { list, content } = setup();
        const viewB = list.get('childViews')[1];
        content.replaceObjectsAt(1, 1, []);
        flush();
        assert.deepEqual(renderedNames(list), ['a', 'c']);
        assert.deepEqual(viewNames(list), ['a', 'c']);
        assert.equal(isDestroyed(viewB), true);
        assert.equal(viewB.get('parentView'), null);
    });

    test('reordering moves the existing views in the DOM', () => {
        const { list, content } = setup();
        const before = new Set(list.get('childViews'));
        content.reverse();
        flush();
        assert.deepEqual(renderedNames(list), ['c', 'b', 'a']);
        assert.deepEqual(viewNames(list), ['c', 'b', 'a']);
        for (const view of list.get('childViews')) {
            assert.ok(before.has(view), 'view reused');
            assert.equal(view.get('isInDocument'), true);
        }
    });

    test('replacing the content renders the new list and ignores the old', () => {
        const { list, content } = setup();
        const next = new ObservableArray(items('p', 'q'));
        list.set('content', next);
        flush();
        assert.deepEqual(renderedNames(list), ['p', 'q']);

        content.replaceObjectsAt(0, 0, items('z'));
        flush();
        assert.deepEqual(renderedNames(list), ['p', 'q']);
        next.replaceObjectsAt(2, 0, items('r'));
        flush();
        assert.deepEqual(renderedNames(list), ['p', 'q', 'r']);
    });

    test('recreates a view when isCorrectItemView rejects it', () => {
        const { list, content } = setup({
            isCorrectItemView: (view, item) =>
                view.get('drawnName') === item.get('name'),
            createItemView(...args) {
                const view = ListView.prototype.createItemView.apply(
                    this,
                    args,
                );
                view.drawnName = args[0].get('name');
                return view;
            },
        });
        const [viewA, viewB] = list.get('childViews');
        content.at(1).set('name', 'B');
        list.viewNeedsRedraw();
        flush();
        const views = list.get('childViews');
        assert.equal(views[0], viewA);
        assert.notEqual(views[1], viewB);
        assert.equal(isDestroyed(viewB), true);
        assert.deepEqual(renderedNames(list), ['a', 'B', 'c']);
    });

    test('skips items for which createItemView returns nothing', () => {
        const { list } = setup({
            createItemView(item, ...rest) {
                return item.get('name') === 'b'
                    ? null
                    : ListView.prototype.createItemView.call(
                          this,
                          item,
                          ...rest,
                      );
            },
        });
        assert.deepEqual(renderedNames(list), ['a', 'c']);
    });

    test('primitive, null and Date items each get their own view', () => {
        const root = makeRoot(View);
        const day = new Date(2020, 0, 1);
        const content = new ObservableArray(['x', null, null, day]);
        const list = new ListView({ ItemView, content, itemHeight: 1 });
        root.insertView(list);
        assert.equal(list.get('childViews').length, 4);
        const [, null1] = list.get('childViews');

        // An equal but distinct Date keeps its view.
        const dayView = list.get('childViews')[3];
        content.setObjectAt(3, new Date(+day));
        flush();
        assert.equal(list.get('childViews')[3], dayView);
        assert.equal(list.get('childViews')[1], null1);
    });
});

describe('ListView query:updated bookkeeping', () => {
    test('marks views for added items and tells removed ones', () => {
        const createdAdded = [];
        const detachedRemoved = [];
        const RecordingItemView = Class({
            Name: 'RecordingItemView',
            Extends: ItemView,
            detach(isRemoved) {
                detachedRemoved.push([
                    this.get('content').get('name'),
                    isRemoved,
                ]);
                return ItemView.prototype.detach.call(this);
            },
        });
        const { list, content } = setup({
            ItemView: RecordingItemView,
            createItemView(item, index, l, isAdded) {
                createdAdded.push([item.get('name'), isAdded]);
                return ListView.prototype.createItemView.call(
                    this,
                    item,
                    index,
                    l,
                    isAdded,
                );
            },
        });
        createdAdded.length = 0;

        content.replaceObjectsAt(0, 2, items('n', 'm'));
        content.fire('query:updated', {
            added: ['sk-n'],
            removed: ['sk-a'],
        });
        flush();
        assert.deepEqual(createdAdded, [
            ['n', true],
            ['m', false],
        ]);
        assert.deepEqual(detachedRemoved.sort(), [
            ['a', true],
            ['b', false],
        ]);
        assert.equal(list._added, null, 'bookkeeping reset after redraw');
    });

    test('ignores query updates while out of the document', () => {
        const content = new ObservableArray(items('a'));
        const list = new ListView({ ItemView, content, itemHeight: 1 });
        list.render();
        content.fire('query:updated', { added: ['sk-a'], removed: [] });
        assert.equal(list._added, null);
    });
});

describe('ListView focus and selection', () => {
    test('flags the focused record’s view as it changes', () => {
        const content = new ObservableArray(items('a', 'b'));
        const focused = new Obj({ record: content.at(0) });
        const { list } = setup({ content, focused });
        const [viewA, viewB] = list.get('childViews');
        assert.equal(viewA.get('isFocused'), true);
        assert.equal(viewB.get('isFocused'), false);

        focused.set('record', content.at(1));
        assert.equal(viewA.get('isFocused'), false);
        assert.equal(viewB.get('isFocused'), true);
    });

    test('reflects the selection in isSelected', () => {
        const selected = new Set(['sk-b']);
        const selection = new Obj({
            selectedStoreKeys: [],
            isStoreKeySelected: (storeKey) => selected.has(storeKey),
        });
        const { list } = setup({ selection });
        const states = () =>
            list.get('childViews').map((view) => view.get('isSelected'));
        assert.deepEqual(states(), [false, true, false]);

        selected.add('sk-c');
        selection.set('selectedStoreKeys', ['sk-b', 'sk-c']);
        assert.deepEqual(states(), [false, true, true]);
    });

    test('destroy stops observing content, focus and selection', () => {
        const content = new ObservableArray(items('a'));
        const focused = new Obj({ record: null });
        const selection = new Obj({
            selectedStoreKeys: [],
            isStoreKeySelected: () => false,
        });
        const list = new ListView({
            ItemView,
            content,
            focused,
            selection,
            itemHeight: 1,
        });
        list.render();
        const observers = (object, key) =>
            (meta(object).observers[key] || []).length;
        assert.equal(meta(content).rangeObservers.length, 1);
        assert.equal(observers(focused, 'record'), 1);
        assert.equal(observers(selection, 'selectedStoreKeys'), 1);
        list.destroy();
        assert.equal(meta(content).rangeObservers, null);
        assert.equal(observers(focused, 'record'), 0);
        assert.equal(observers(selection, 'selectedStoreKeys'), 0);
    });
});

describe('ListView item roles', () => {
    const attrs = (layer, names) =>
        Object.fromEntries(
            names.map((name) => [name, layer.getAttribute('aria-' + name)]),
        );
    const selection = new Obj({
        selectedStoreKeys: [],
        isStoreKeySelected: () => false,
    });

    test('option items make a listbox, with their selected state', () => {
        const { list } = setup({ itemRole: 'option', selection });
        assert.equal(list.get('layer').getAttribute('role'), 'listbox');
        assert.equal(
            list.get('layer').getAttribute('aria-multiselectable'),
            'true',
        );
        const layer = list.get('childViews')[1].get('layer');
        assert.equal(layer.getAttribute('role'), 'option');
        assert.deepEqual(attrs(layer, ['selected', 'posinset', 'setsize']), {
            selected: 'false',
            posinset: '2',
            setsize: '3',
        });
    });

    test('listitem items make a list, with no selected state', () => {
        const { list } = setup({ itemRole: 'listitem', selection });
        assert.equal(list.get('layer').getAttribute('role'), 'list');
        assert.equal(
            list.get('layer').getAttribute('aria-multiselectable'),
            null,
        );
        const layer = list.get('childViews')[2].get('layer');
        assert.equal(layer.getAttribute('role'), 'listitem');
        assert.deepEqual(attrs(layer, ['selected', 'posinset', 'setsize']), {
            selected: null,
            posinset: '3',
            setsize: '3',
        });
    });
});
