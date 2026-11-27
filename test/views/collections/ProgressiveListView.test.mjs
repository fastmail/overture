import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { flush, makeRoot } from '../helpers.mjs';

const { Class } = await import('../../../source/core/Core.js');
const { Obj } = await import('../../../source/foundation/Object.js');
const { ObservableArray } =
    await import('../../../source/foundation/ObservableArray.js');
const { View } = await import('../../../source/views/View.js');
const { ScrollView } =
    await import('../../../source/views/containers/ScrollView.js');
const { ListItemView } =
    await import('../../../source/views/collections/ListItemView.js');
const { ProgressiveListView } =
    await import('../../../source/views/collections/ProgressiveListView.js');

const ItemView = Class({
    Name: 'TestItemView',
    Extends: ListItemView,
});

const makeContent = (n) =>
    new ObservableArray(
        Array.from({ length: n }, (_, i) => new Obj({ storeKey: 'k' + i })),
    );

const renderedIndexes = (list) =>
    list.get('childViews').map((view) => view.get('index'));

const range = (start, end) =>
    Array.from({ length: end - start }, (_, i) => start + i);

/*
    A root whose layer is a 400x100 window on to a tall list: the list's
    TrueVisibleRect clips to the root's visible rect, which follows the
    root's scrollTop.
*/
const setup = (mixin) => {
    const root = makeRoot(View);
    Object.assign(root.get('layer'), { offsetWidth: 400, offsetHeight: 100 });
    root.didResize();
    const list = new ProgressiveListView(
        Object.assign(
            { ItemView, itemHeight: 10, content: makeContent(100) },
            mixin,
        ),
    );
    list.render();
    Object.assign(list.get('layer'), { offsetWidth: 400, offsetHeight: 1000 });
    root.insertView(list);
    flush();
    return { root, list };
};

describe('ProgressiveListView', () => {
    test('renders nothing until it knows what is visible', () => {
        const list = new ProgressiveListView({
            ItemView,
            itemHeight: 10,
            content: makeContent(100),
        });
        list.render();
        assert.equal(list.get('childViews').length, 0);
        assert.deepEqual(list.get('visibleRect'), {
            x: 0,
            y: 0,
            width: 0,
            height: 0,
        });
    });

    test('renders the visible items plus a margin, in whole batches', () => {
        const { list } = setup();
        // Visible 0-9; 200px margin = 20 items; rounded out to batches of 10.
        assert.equal(list.get('firstVisible'), 0);
        assert.equal(list.get('lastVisible'), 10);
        assert.deepEqual(renderedIndexes(list), range(0, 30));
    });

    test('moves the rendered window as the visible rect scrolls', () => {
        const { root, list } = setup();
        root.set('scrollTop', 500);
        flush();
        assert.deepEqual(list.get('visibleRect'), {
            x: 0,
            y: 500,
            width: 400,
            height: 100,
        });
        assert.equal(list.get('firstVisible'), 50);
        assert.equal(list.get('lastVisible'), 60);
        assert.deepEqual(renderedIndexes(list), range(30, 80));
    });

    test('small scrolls within the same batches do not redraw', () => {
        const { root, list } = setup();
        root.set('scrollTop', 510);
        flush();
        const views = list.get('childViews').slice();
        let redraws = 0;
        list.redrawLayer = function (...args) {
            redraws += 1;
            return ProgressiveListView.prototype.redrawLayer.apply(this, args);
        };
        root.set('scrollTop', 515);
        flush();
        assert.equal(list.get('firstVisible'), 51);
        assert.equal(redraws, 0);
        assert.deepEqual(list.get('childViews'), views);
    });

    test('a smaller itemHeight extends the margin in items', () => {
        const list = new ProgressiveListView({ itemHeight: 7 });
        assert.equal(list.get('numItemsPastVisible'), 29);
    });

    test('simulates a scroll event when the content shrinks', async () => {
        const { list } = setup();
        let scrolls = 0;
        list.on('scroll', { fn: () => (scrolls += 1) }, 'fn');
        list.get('content').replaceObjectsAt(50, 50, []);
        flush();
        assert.equal(scrolls, 0);
        await new Promise((resolve) => setTimeout(resolve, 5));
        assert.equal(scrolls, 1);
    });
});

describe('ProgressiveListView scroll compensation', () => {
    // Only the scroll maths is under test, so fix the visible rect and stub
    // the scroll view's scrolling.
    const setupScrolled = (y) => {
        const scrolledBy = [];
        const scrollView = new ScrollView({
            scrollBy(x, dy) {
                scrolledBy.push(dy);
            },
            redraw() {},
        });
        const list = new ProgressiveListView({
            ItemView,
            itemHeight: 10,
            content: makeContent(100),
            visibleRect: { x: 0, y, width: 400, height: 100 },
        });
        scrollView.insertView(list);
        list._rendered.set('a', new ItemView({ index: 40 }));
        return { list, scrolledBy };
    };

    test('keeps items in view still when items are inserted above', () => {
        const { list, scrolledBy } = setupScrolled(300);
        list.contentWasUpdated({
            added: [],
            removed: [],
            removedIndexes: [5],
            addedIndexes: [1, 2, 3, 50],
        });
        // -1 removed above, +3 added at or above the new top.
        assert.deepEqual(scrolledBy, [20]);
        assert.equal(list._rendered.get('a').get('index'), 42);
    });

    test('changes nothing when near the top of the list', () => {
        const { list, scrolledBy } = setupScrolled(20);
        list.contentWasUpdated({
            added: [],
            removed: [],
            removedIndexes: [],
            addedIndexes: [0, 1],
        });
        assert.deepEqual(scrolledBy, []);
        assert.equal(list._rendered.get('a').get('index'), 40);
    });

    test('changes nothing when all changes are below the visible top', () => {
        const { list, scrolledBy } = setupScrolled(300);
        list.contentWasUpdated({
            added: [],
            removed: [],
            removedIndexes: [40],
            addedIndexes: [60],
        });
        assert.deepEqual(scrolledBy, []);
    });
});
