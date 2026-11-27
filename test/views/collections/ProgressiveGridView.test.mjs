import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { flush, makeRoot } from '../helpers.mjs';

const { Obj } = await import('../../../source/foundation/Object.js');
const { ObservableArray } =
    await import('../../../source/foundation/ObservableArray.js');
const { View } = await import('../../../source/views/View.js');
const { ScrollView } =
    await import('../../../source/views/containers/ScrollView.js');
const { GridItemView } =
    await import('../../../source/views/collections/GridItemView.js');
const { ProgressiveGridView } =
    await import('../../../source/views/collections/ProgressiveGridView.js');

const makeContent = (n) =>
    new ObservableArray(
        Array.from({ length: n }, (_, i) => new Obj({ storeKey: 'k' + i })),
    );

// A grid of 100px x 10px cells, rendered 430px wide in a 100px tall root.
const setup = (width = 430) => {
    const root = makeRoot(View);
    Object.assign(root.get('layer'), { offsetWidth: width, offsetHeight: 100 });
    root.didResize();
    const grid = new ProgressiveGridView({
        ItemView: GridItemView,
        itemWidth: 100,
        itemHeight: 10,
        content: makeContent(200),
    });
    grid.render();
    Object.assign(grid.get('layer'), {
        offsetWidth: width,
        offsetHeight: 500,
    });
    root.insertView(grid);
    flush();
    return { root, grid };
};

describe('ProgressiveGridView geometry', () => {
    test('derives columns and pitch from its rendered width', () => {
        const { grid } = setup();
        assert.equal(grid.get('columns'), 4);
        assert.equal(grid.get('columnWidth'), 107.5);
        assert.equal(grid.get('batchSize'), 8);
        assert.equal(grid.get('numItemsPastVisible'), 80);
    });

    test('out of the document it has one column of itemWidth', () => {
        const grid = new ProgressiveGridView({ itemWidth: 100 });
        assert.equal(grid.get('columns'), 1);
        assert.equal(grid.get('columnWidth'), 100);
    });

    test('never has fewer than one column', () => {
        const { grid } = setup(60);
        assert.equal(grid.get('columns'), 1);
    });

    test('without an itemWidth it is a single column', () => {
        const grid = new ProgressiveGridView({ itemHeight: 10 });
        assert.equal(grid.get('columns'), 1);
        assert.equal(new ProgressiveGridView({}).get('numItemsPastVisible'), 0);
    });

    test('maps between indexes and cell offsets', () => {
        const { grid } = setup();
        assert.equal(grid.indexToOffset(0), 0);
        assert.equal(grid.indexToOffset(3), 0);
        assert.equal(grid.indexToOffset(4), 10);
        assert.equal(grid.indexToOffset(9), 20);
        assert.equal(grid.indexToLeftOffset(6), 215);

        assert.equal(grid.offsetToIndex(25), 8, 'first column by default');
        assert.equal(grid.offsetToIndex(25, 220), 10);
        assert.equal(grid.offsetToIndex(25, 9999), 11, 'clamped to last');
        assert.equal(grid.offsetToIndex(-5, -5), 0, 'clamped to first');
    });
});

describe('ProgressiveGridView rendering', () => {
    test('renders whole rows around the visible ones and lays cells out', () => {
        const { grid } = setup();
        // Visible rows 0-9 (40 items) plus 80 items of margin, in batches of 8.
        assert.equal(grid.get('lastVisible'), 40);
        const views = grid.get('childViews');
        assert.equal(views.length, 120);
        const cell = views[6];
        assert.equal(cell.get('layer').style.top, '10px');
        assert.equal(cell.get('layer').style.left, '215px');
    });

    test('relays out the cells when its width changes', () => {
        const { grid } = setup();
        Object.assign(grid.get('layer'), { offsetWidth: 220 });
        grid.didResize();
        flush();
        assert.equal(grid.get('columns'), 2);
        const cell = grid.get('childViews')[6];
        assert.equal(cell.get('layer').style.top, '30px');
        assert.equal(cell.get('layer').style.left, '0px');
    });

    test('does not compensate scrolling for inserts above', () => {
        let scrolled = false;
        const scrollView = new ScrollView({
            scrollBy() {
                scrolled = true;
            },
        });
        const grid = new ProgressiveGridView({
            itemHeight: 10,
            visibleRect: { x: 0, y: 500, width: 400, height: 100 },
        });
        scrollView.insertView(grid);
        grid.contentWasUpdated({
            added: [],
            removed: [],
            addedIndexes: [0],
            removedIndexes: [],
        });
        assert.equal(scrolled, false);
    });
});
