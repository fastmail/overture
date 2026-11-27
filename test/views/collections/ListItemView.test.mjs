import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { flush, makeRoot } from '../helpers.mjs';

const { Obj } = await import('../../../source/foundation/Object.js');
const { View } = await import('../../../source/views/View.js');
const { ListItemView } =
    await import('../../../source/views/collections/ListItemView.js');
const { GridItemView } =
    await import('../../../source/views/collections/GridItemView.js');

// Just the geometry an item view asks its parent list for.
const makeListParent = (mixin) =>
    new View(
        Object.assign(
            {
                itemHeight: 10,
                indexToOffset(index) {
                    return index * this.get('itemHeight');
                },
                indexToLeftOffset(index) {
                    return (index % 3) * 50;
                },
            },
            mixin,
        ),
    );

const insertItem = (Type, mixin, parentMixin) => {
    const root = makeRoot(View);
    const parent = makeListParent(parentMixin);
    root.insertView(parent);
    const view = new Type(Object.assign({ content: null, index: 0 }, mixin));
    parent.insertView(view);
    return { parent, view };
};

describe('ListItemView', () => {
    test('is absolutely positioned at its index offset', () => {
        const { view } = insertItem(ListItemView, { index: 3 });
        assert.deepEqual(view.get('layout'), { top: 30, opacity: undefined });
        const style = view.get('layer').style;
        assert.equal(style.position, 'absolute');
        assert.equal(style.top, '30px');
    });

    test('takes its initial selected state from the selection', () => {
        const selection = {
            isStoreKeySelected: (storeKey) => storeKey === 'k1',
        };
        const yes = new ListItemView({
            selection,
            content: new Obj({ storeKey: 'k1' }),
        });
        const no = new ListItemView({
            selection,
            content: new Obj({ storeKey: 'k2' }),
        });
        assert.equal(yes.get('isSelected'), true);
        assert.equal(no.get('isSelected'), false);
        assert.equal(new ListItemView({}).get('isSelected'), false);
    });

    test('moves when its index or the item layout changes', () => {
        const { view, parent } = insertItem(ListItemView, { index: 1 });
        view.set('index', 4);
        flush();
        assert.equal(view.get('layer').style.top, '40px');

        parent.set('itemHeight', 20);
        view.set('itemLayout', 1);
        flush();
        assert.equal(view.get('layer').style.top, '80px');
    });

    test('defers the move to the next event loop when animating', async () => {
        const { view } = insertItem(ListItemView, {
            index: 1,
            animateLayer: true,
        });
        view.set('index', 2);
        flush();
        assert.equal(view.get('layer').style.top, '10px');
        await new Promise((resolve) => setTimeout(resolve, 5));
        flush();
        assert.equal(view.get('layer').style.top, '20px');
    });

    test('animates in from one row above, transparent', () => {
        const parent = makeListParent();
        const view = new ListItemView({ index: 2, animateIn: true });
        parent.insertView(view);
        assert.deepEqual(view.get('layout'), { top: 10, opacity: 0 });

        const root = makeRoot(View);
        root.insertView(parent);
        view.invalidateLayout();
        assert.deepEqual(view.get('layout'), { top: 20, opacity: 1 });
    });
});

describe('GridItemView', () => {
    test('positions on both axes from the grid geometry', () => {
        const { view } = insertItem(GridItemView, { index: 4 });
        assert.deepEqual(view.get('layout'), {
            top: 40,
            left: 50,
            opacity: undefined,
        });
        assert.equal(view.get('layer').style.left, '50px');
    });

    test('animates in from one row above', () => {
        const parent = makeListParent();
        const view = new GridItemView({ index: 5, animateIn: true });
        parent.insertView(view);
        assert.deepEqual(view.get('layout'), {
            top: 40,
            left: 100,
            opacity: 0,
        });
    });
});
