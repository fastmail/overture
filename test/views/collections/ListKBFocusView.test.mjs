import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { document, flush, installKbShortcuts, makeEvent } from '../helpers.mjs';

const kbShortcuts = await installKbShortcuts();

const { Obj } = await import('../../../source/foundation/Object.js');
const { ObservableArray } =
    await import('../../../source/foundation/ObservableArray.js');
const { RootView } = await import('../../../source/views/RootView.js');
const { ScrollView } =
    await import('../../../source/views/containers/ScrollView.js');
const { ListKBFocusView } =
    await import('../../../source/views/collections/ListKBFocusView.js');

const records = Array.from(
    { length: 50 },
    (_, i) => new Obj({ storeKey: 'k' + i }),
);

const setup = (index = 2) => {
    const list = new ObservableArray(records.slice());
    const moves = [];
    const singleSelection = new Obj({
        index,
        record: list.getObjectAt(index),
        content: list,
        moveSelection: (delta) => moves.push(delta),
    });
    const listView = new Obj({
        itemLayout: 0,
        itemHeight: 20,
        indexToOffset: (i) => i * 20,
    });
    const view = new ListKBFocusView({ singleSelection, listView });
    flush();
    return { view, list, singleSelection, listView, moves };
};

// Puts the view in a 200px tall scroll view, recording scrollTo calls.
const mountInScrollView = (view) => {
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
    scrollView.get('layer').offsetHeight = 200;
    scrollView.insertView(view);
    view.get('layer').offsetHeight = 20;
    scrollView.didResize();
    flush();
    return { scrollView, scrolls };
};

describe('ListKBFocusView layout', () => {
    test('sits over the selected row', () => {
        const { view } = setup(3);
        assert.equal(view.get('layoutIndex'), 3);
        assert.deepEqual(view.get('layout'), {
            visibility: 'visible',
            marginTop: 60,
            height: 20,
        });
    });

    test('hides when the record is no longer at the index', () => {
        const { view, list } = setup(3);
        list.replaceObjectsAt(0, 1, []);
        view.computedPropertyDidChange('layoutIndex');
        assert.equal(view.get('layoutIndex'), -1);
        assert.deepEqual(view.get('layout'), {
            visibility: 'hidden',
            marginTop: 0,
            height: 20,
        });
    });

    test('follows the selection', () => {
        const { view, singleSelection, list } = setup(3);
        mountInScrollView(view);
        singleSelection.set('index', 5).set('record', list.getObjectAt(5));
        flush();
        assert.equal(view.get('layout').marginTop, 100);
    });
});

describe('ListKBFocusView keyboard', () => {
    test('registers its keys only while in the document', () => {
        const { view } = setup();
        const ownKeys = () =>
            [...kbShortcuts.registered.entries()]
                .filter(([, list]) => list.some(([o]) => o === view))
                .map(([key]) => key)
                .sort();
        const { scrollView } = mountInScrollView(view);
        assert.deepEqual(ownKeys(), ['Enter', 'X', 'j', 'k', 'o', 's', 'x']);
        scrollView.removeView(view);
        assert.deepEqual(ownKeys(), []);
    });

    test('j/k move the single selection', () => {
        const { view, moves } = setup();
        view.goNext();
        view.goPrev();
        assert.deepEqual(moves, [1, -1]);
    });

    test('select toggles the focused record in the selection', () => {
        const { view } = setup(4);
        const calls = [];
        const selected = new Set(['k4']);
        view.set(
            'selection',
            new Obj({
                isStoreKeySelected: (storeKey) => selected.has(storeKey),
                selectIndex: (...args) => calls.push(args),
            }),
        );
        view.select({ shiftKey: true });
        selected.clear();
        view.select({ shiftKey: false });
        assert.deepEqual(calls, [
            [4, false, true],
            [4, true, false],
        ]);
    });

    test('select does nothing without a record', () => {
        const { view, singleSelection } = setup(4);
        mountInScrollView(view);
        const calls = [];
        view.set(
            'selection',
            new Obj({
                isStoreKeySelected: () => false,
                selectIndex: (...args) => calls.push(args),
            }),
        );
        singleSelection.set('record', null);
        flush();
        view.select({});
        assert.deepEqual(calls, []);
    });
});

describe('ListKBFocusView scrolling', () => {
    test('scrollIntoView centres the row, offset by a fraction of the slack', () => {
        const { view } = setup();
        const { scrolls } = mountInScrollView(view);
        view.get('layer').rect.top = 500;
        view.scrollIntoView(0, false);
        view.scrollIntoView(0.6, true);
        view.scrollIntoView(-1000, false);
        // Slack is 200 - 20 = 180; centred is 500 - 90.
        assert.deepEqual(scrolls, [
            [0, 410, false],
            [0, 464, true],
            [0, 0, false],
        ]);
    });

    test('a new record above the visible area is animated into view', () => {
        const { view, singleSelection, list } = setup();
        const { scrollView, scrolls } = mountInScrollView(view);
        scrollView.get('layer').scrollTop = 300;
        scrollView.handleEvent(
            makeEvent('scroll', { target: scrollView.get('layer') }),
        );
        view.get('layer').rect.top = -100;
        singleSelection.set('index', 1).set('record', list.getObjectAt(1));
        flush();
        // At 200 within the content, 100px above the scroll top of 300.
        assert.deepEqual(scrolls, [[0, 56, true]]);
    });

    test('a visible record needs no scroll', () => {
        const { view, singleSelection, list } = setup();
        const { scrolls } = mountInScrollView(view);
        view.get('layer').rect.top = 50;
        singleSelection.set('index', 1).set('record', list.getObjectAt(1));
        flush();
        assert.deepEqual(scrolls, []);
        assert.equal(view.get('distanceFromVisRect'), 0);
    });

    test('uses the scroll position even before a scroll event syncs it', () => {
        const { view } = setup();
        const { scrollView } = mountInScrollView(view);
        // The browser has scrolled, but no scroll event has arrived yet.
        scrollView.get('layer').scrollTop = 300;
        view.get('layer').rect.top = 50;
        assert.equal(view.get('distanceFromVisRect'), 0);
    });

    test('distance below the visible area is positive', () => {
        const { view } = setup();
        mountInScrollView(view);
        view.get('layer').rect.top = 250;
        assert.equal(view.get('distanceFromVisRect'), 70);
    });
});
