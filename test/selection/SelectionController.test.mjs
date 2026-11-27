import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { flush, makeQuery } from './helpers.mjs';

const { SelectionController } =
    await import('../../source/selection/SelectionController.js');
const { SingleSelectionController } =
    await import('../../source/selection/SingleSelectionController.js');

const setup = (count) => {
    const fixture = makeQuery(count);
    fixture.load();
    const selection = new SelectionController({ content: fixture.query });
    // The indexes (in the query) of the selected records, in order
    const selected = () =>
        fixture.keys
            .map((storeKey, index) =>
                selection.isStoreKeySelected(storeKey) ? index : -1,
            )
            .filter((index) => index > -1);
    return { ...fixture, selection, selected };
};

describe('SelectionController', () => {
    test('starts with nothing selected', () => {
        const { selection } = setup();
        assert.equal(selection.get('length'), 0);
        assert.equal(selection.get('hasSelection'), false);
        assert.deepEqual(selection.get('selectedStoreKeys'), []);
        assert.equal(selection.getBounds(), null);
    });

    test('selects and deselects by index', () => {
        const { selection, keys, selected } = setup();
        selection.selectIndex(2, true);
        assert.deepEqual(selected(), [2]);
        assert.deepEqual(selection.get('selectedStoreKeys'), [keys[2]]);
        assert.equal(selection.get('length'), 1);
        assert.equal(selection.get('hasSelection'), true);

        selection.selectIndex(2, false);
        assert.deepEqual(selected(), []);
        assert.equal(selection.get('hasSelection'), false);
    });

    test('selecting an already selected record does not change the count', () => {
        const { selection } = setup();
        selection.selectIndex(1, true);
        selection.selectIndex(1, true);
        assert.equal(selection.get('length'), 1);
    });

    test('selects the range from the last selected index (shift-click)', () => {
        const { selection, selected } = setup();
        selection.selectIndex(1, true);
        selection.selectIndex(4, true, true);
        assert.deepEqual(selected(), [1, 2, 3, 4]);
        // and back the other way from the new cursor
        selection.selectIndex(0, false, true);
        assert.deepEqual(selected(), []);
    });

    test('selectRange is clamped to the query', () => {
        const { selection, selected } = setup(4);
        selection.selectRange(2, 100, true);
        assert.deepEqual(selected(), [2, 3]);
    });

    test('selectAll and selectNone', () => {
        const { selection, selected } = setup(5);
        selection.selectAll();
        assert.deepEqual(selected(), [0, 1, 2, 3, 4]);
        assert.equal(selection.get('length'), 5);
        selection.selectNone();
        assert.deepEqual(selected(), []);
        assert.equal(selection.get('length'), 0);
        assert.equal(selection.get('hasSelection'), false);
    });

    test('getSelectedRecords returns the records from the store', () => {
        const { selection, store, keys } = setup();
        selection.selectIndex(3, true);
        const [record] = selection.getSelectedRecords(store);
        assert.equal(record.get('storeKey'), keys[3]);
        assert.equal(record.get('title'), '3');
    });

    describe('getBounds', () => {
        test('reports first, last and whether contiguous', () => {
            const { selection } = setup();
            selection.selectRange(1, 4, true);
            assert.deepEqual(selection.getBounds(), [1, 3, true]);
            selection.selectIndex(2, false);
            assert.deepEqual(selection.getBounds(), [1, 3, false]);
        });

        test('works the same for large selections', () => {
            // At 16 or more it scans the query rather than looking up each key
            const { selection } = setup(20);
            selection.selectRange(2, 19, true);
            assert.deepEqual(selection.getBounds(), [2, 18, true]);
            selection.selectIndex(10, false);
            assert.equal(selection.get('length'), 16);
            assert.deepEqual(selection.getBounds(), [2, 18, false]);
        });

        test('is relative to the visible query if set', () => {
            const { selection, keys, query, newQuery } = setup();
            selection.selectIndex(4, true);
            // A view of the same records in reverse order
            selection.set('visible', newQuery(keys.slice().reverse()));
            assert.deepEqual(selection.getBounds(), [1, 1, true]);
            assert.equal(selection.get('content'), query);
        });
    });

    describe('selectUp / selectDown', () => {
        test('with nothing selected, start from the near end', () => {
            const { selection, selected } = setup();
            selection.selectDown();
            assert.deepEqual(selected(), [0]);
            selection.selectNone();
            selection.selectUp();
            assert.deepEqual(selected(), [5]);
        });

        test('select the single record beyond the selection', () => {
            const { selection, selected } = setup();
            selection.selectRange(1, 3, true);
            selection.selectDown();
            assert.deepEqual(selected(), [3]);
            selection.selectRange(3, 5, true);
            selection.selectUp();
            assert.deepEqual(selected(), [2]);
        });

        test('stop at the ends of the list', () => {
            const { selection, selected } = setup();
            selection.selectIndex(5, true);
            selection.selectDown();
            assert.deepEqual(selected(), [5]);
            selection.selectNone().selectIndex(0, true);
            selection.selectUp();
            assert.deepEqual(selected(), [0]);
        });

        test('do nothing in an empty list', () => {
            const fixture = makeQuery(0);
            fixture.load([]);
            const selection = new SelectionController({
                content: fixture.query,
            });
            selection.selectDown();
            assert.equal(selection.get('length'), 0);
        });
    });

    describe('extendSelectionUp / extendSelectionDown', () => {
        test('grow away from the anchor and shrink back towards it', () => {
            const { selection, selected } = setup();
            selection.selectIndex(2, true);
            selection.extendSelectionDown();
            selection.extendSelectionDown();
            assert.deepEqual(selected(), [2, 3, 4]);
            selection.extendSelectionUp();
            assert.deepEqual(selected(), [2, 3]);
            selection.extendSelectionUp();
            assert.deepEqual(selected(), [2]);
            selection.extendSelectionUp();
            assert.deepEqual(selected(), [1, 2]);
        });

        test('skip over records that are already selected', () => {
            const { selection, selected } = setup(8);
            selection.selectIndex(4, true);
            selection.selectIndex(1, true);
            selection.selectIndex(2, true);
            // anchor and cursor are at 2; 4 is already selected, 3 is not
            selection.extendSelectionDown();
            assert.deepEqual(selected(), [1, 2, 3, 4]);
            selection.extendSelectionDown();
            assert.deepEqual(selected(), [1, 2, 3, 4, 5]);
        });

        test('select one record when nothing is selected', () => {
            const { selection, selected } = setup();
            selection.extendSelectionDown();
            assert.deepEqual(selected(), [0]);
            selection.selectNone();
            selection.extendSelectionUp();
            assert.deepEqual(selected(), [5]);
        });
    });

    test('selectIndexWithFocusedItem ranges from the focused item if nothing is selected', () => {
        const { selection, selected } = setup();
        selection.selectIndexWithFocusedItem(4, true, true, 1);
        assert.deepEqual(selected(), [1, 2, 3, 4]);
        // With a selection, the range is from the last selected instead
        selection.selectIndexWithFocusedItem(5, true, true, 0);
        assert.deepEqual(selected(), [1, 2, 3, 4, 5]);
    });

    describe('when the query changes', () => {
        test('drops records removed from the query', () => {
            const { selection, keys, load, selected } = setup();
            selection.selectRange(1, 4, true);
            load([keys[0], keys[1], keys[3], keys[4], keys[5]]);
            assert.equal(selection.get('length'), 2);
            assert.equal(selection.isStoreKeySelected(keys[2]), false);
            assert.deepEqual(selected(), [1, 3]);
        });

        test('keeps records that only moved', () => {
            const { selection, keys, load } = setup();
            selection.selectIndex(1, true);
            load([keys[1], keys[0], keys[2], keys[3], keys[4], keys[5]]);
            assert.equal(selection.get('length'), 1);
            assert.equal(selection.isStoreKeySelected(keys[1]), true);
        });

        test('adjusts the range anchor for inserted records', () => {
            const { selection, keys, load, store } = setup(6);
            // Show only t1…t5 at first, then insert t0 at the top
            load(keys.slice(1));
            selection.selectIndex(1, true); // t2
            load(keys);
            selection.selectIndex(4, true, true);
            assert.deepEqual(
                selection
                    .get('selectedStoreKeys')
                    .map((storeKey) => store.getData(storeKey).title)
                    .sort(),
                ['2', '3', '4'],
            );
        });

        test('drops unknown records when the query state changes', () => {
            const { selection, query, keys } = setup();
            selection.selectIndex(0, true);
            selection.selectStoreKeys(['not-in-query'], true);
            assert.equal(selection.get('length'), 2);

            query.fire('query:idsLoaded', { isStateChange: false });
            assert.equal(selection.get('length'), 2);

            query.fire('query:idsLoaded', { isStateChange: true });
            assert.equal(selection.get('length'), 1);
            assert.deepEqual(selection.get('selectedStoreKeys'), [keys[0]]);
        });

        test('clears the selection when the content is replaced', () => {
            const { selection } = setup();
            selection.selectAll();
            const other = makeQuery(3);
            other.load();
            selection.set('content', other.query);
            assert.equal(selection.get('length'), 0);
            selection.selectAll();
            assert.equal(selection.get('length'), 3);
        });

        test('stops listening to the content once destroyed', () => {
            const { selection, keys, load } = setup();
            selection.selectIndex(2, true);
            selection.destroy();
            load(keys.slice(3));
            assert.equal(selection.get('length'), 1);
        });
    });

    describe('while the query ids are loading', () => {
        test('selectAll completes once they arrive', () => {
            const fixture = makeQuery(4);
            const selection = new SelectionController({
                content: fixture.query,
            });
            selection.selectAll();
            assert.equal(selection.get('isLoadingSelection'), true);
            assert.equal(selection.get('length'), 0);
            fixture.load();
            assert.equal(selection.get('isLoadingSelection'), false);
            assert.equal(selection.get('length'), 4);
        });

        test('a later selection supersedes one still loading', () => {
            const fixture = makeQuery(4);
            const selection = new SelectionController({
                content: fixture.query,
            });
            selection.selectAll();
            const visible = makeQuery(2);
            visible.load();
            selection.set('visible', visible.query);
            selection.selectIndex(0, true);
            fixture.load();
            flush();
            assert.deepEqual(selection.get('selectedStoreKeys'), [
                visible.keys[0],
            ]);
        });

        test(
            'selectNone cancels a selection still loading',
            {
                todo: 'selectNone does not bump _selectionId, so a pending selectAll still selects everything when its ids arrive',
            },
            () => {
                const fixture = makeQuery(4);
                const selection = new SelectionController({
                    content: fixture.query,
                });
                selection.selectAll();
                selection.selectNone();
                fixture.load();
                assert.equal(selection.get('length'), 0);
            },
        );
    });

    describe('with a focused SingleSelectionController', () => {
        const setupFocused = () => {
            const fixture = makeQuery();
            fixture.load();
            const focused = new SingleSelectionController({
                content: fixture.query,
            });
            flush();
            const selection = new SelectionController({
                content: fixture.query,
                focused,
            });
            return { ...fixture, focused, selection };
        };

        test('selecting an index moves the focus there', () => {
            const { selection, focused, keys } = setupFocused();
            selection.selectIndex(3, true);
            flush();
            assert.equal(focused.get('index'), 3);
            assert.equal(focused.get('record').get('storeKey'), keys[3]);
        });

        test('selectUp / selectDown move the focus, not the selection', () => {
            const { selection, focused } = setupFocused();
            selection.selectIndex(3, true);
            selection.selectDown();
            flush();
            assert.equal(focused.get('index'), 4);
            assert.equal(selection.get('length'), 1);
        });

        test('extending with nothing selected starts from the focus', () => {
            const { selection, focused, keys } = setupFocused();
            focused.set('index', 2);
            selection.extendSelectionDown();
            assert.deepEqual(
                selection.get('selectedStoreKeys').sort(),
                [keys[2], keys[3]].sort(),
            );
            assert.equal(focused.get('index'), 3);
        });
    });
});
