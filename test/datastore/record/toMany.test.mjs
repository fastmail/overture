import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import {
    ACCOUNT_ID,
    attr,
    Class,
    makeStore,
    Record,
    seedRecords,
    Status,
} from '../helpers.mjs';
import { toMany } from '../../../source/datastore/record/toMany.js';

const { DIRTY } = Status;

const Book = Class({
    Name: 'Book',
    Extends: Record,
    title: attr(String, { defaultValue: '' }),
});

const Shelf = Class({
    Name: 'Shelf',
    Extends: Record,
    // Stored as an array of ids; an empty list is stored as [].
    books: toMany({
        recordType: Book,
        key: 'bookIds',
        isNullable: false,
        defaultValue: [],
    }),
    // Stored as a set ({ id: true }); an empty set is stored as null.
    favourites: toMany({
        recordType: Book,
        Type: Object,
        key: 'favouriteIds',
        defaultValue: null,
    }),
});

describe('toMany', () => {
    let store;
    let source;
    let flush;
    let bookSks;
    let shelf;
    let shelfSk;

    const book = (i) => store.getRecordFromStoreKey(bookSks[i]);
    const titles = (array) => array.map((b) => b.get('title'));

    beforeEach(() => {
        ({ store, source, flush } = makeStore());
        bookSks = seedRecords(store, Book, [
            { id: 'b0', title: 'Zero' },
            { id: 'b1', title: 'One' },
            { id: 'b2', title: 'Two' },
        ]);
        [shelfSk] = seedRecords(store, Shelf, [
            { id: 's1', bookIds: ['b0', 'b1'], favouriteIds: { b2: true } },
        ]);
        shelf = store.getRecordFromStoreKey(shelfSk);
    });

    test('returns the same array object on every get', () => {
        assert.equal(shelf.get('books'), shelf.get('books'));
    });

    test('add appends a record once and stores its store key', () => {
        const books = shelf.get('books');
        books.add(book(2));
        books.add(book(2));
        assert.deepEqual(titles(books), ['Zero', 'One', 'Two']);
        assert.deepEqual(store.getData(shelfSk).bookIds, bookSks);
        assert.ok(shelf.is(DIRTY));
    });

    test('remove takes a record out; removing an absent one is a no-op', () => {
        const books = shelf.get('books');
        books.remove(book(0));
        books.remove(book(2));
        assert.deepEqual(titles(books), ['One']);
        assert.deepEqual(store.getData(shelfSk).bookIds, [bookSks[1]]);
    });

    test('replaceObjectsAt returns the removed records', () => {
        const books = shelf.get('books');
        const removed = books.replaceObjectsAt(0, 1, [book(2)]);
        assert.deepEqual(titles(removed), ['Zero']);
        assert.deepEqual(titles(books), ['Two', 'One']);
    });

    test('a path through an index stops observing a replaced record', () => {
        const books = shelf.get('books');
        const seen = [];
        books.addObserverForPath(
            '0.title',
            { m: () => seen.push(books.getObjectAt(0).get('title')) },
            'm',
        );
        books.setObjectAt(0, book(2));
        assert.deepEqual(seen, ['Two']);
        book(0).set('title', 'Stale');
        book(2).set('title', 'Deux');
        assert.deepEqual(seen, ['Two', 'Deux']);
    });

    test('setObjectAt replaces a single entry', () => {
        const books = shelf.get('books');
        books.setObjectAt(1, book(2));
        assert.deepEqual(titles(books), ['Zero', 'Two']);
    });

    test('setting the property replaces the whole list', () => {
        shelf.set('books', [book(2), book(0)]);
        assert.deepEqual(titles(shelf.get('books')), ['Two', 'Zero']);
        assert.deepEqual(store.getData(shelfSk).bookIds, [
            bookSks[2],
            bookSks[0],
        ]);
    });

    test('a non-nullable list is stored as [] when emptied', () => {
        shelf.set('books', []);
        assert.deepEqual(store.getData(shelfSk).bookIds, []);
    });

    test('an Object-typed toMany reads a set of ids, ordered by store key', () => {
        store.updateData(
            shelfSk,
            { favouriteIds: { [bookSks[2]]: true, [bookSks[0]]: true } },
            false,
        );
        const favourites = shelf.get('favourites');
        assert.deepEqual(
            favourites.toJSON(),
            [bookSks[0], bookSks[2]].sort((a, b) => a - b),
        );
        assert.deepEqual(titles(favourites).sort(), ['Two', 'Zero']);
    });

    test('an Object-typed toMany is stored as a set, and null when empty', () => {
        const favourites = shelf.get('favourites');
        favourites.add(book(1));
        assert.deepEqual(store.getData(shelfSk).favouriteIds, {
            [bookSks[1]]: true,
            [bookSks[2]]: true,
        });
        favourites.remove(book(1));
        favourites.remove(book(2));
        assert.equal(store.getData(shelfSk).favouriteIds, null);
        assert.equal(favourites.get('length'), 0);
    });

    test('follows server-driven changes to the underlying data', () => {
        const books = shelf.get('books');
        seedRecords(store, Shelf, [{ id: 's1', bookIds: ['b2'] }], 'state-1');
        flush();
        assert.deepEqual(titles(books), ['Two']);
    });

    test('toJSON is the list of store keys', () => {
        assert.deepEqual(shelf.get('books').toJSON(), [bookSks[0], bookSks[1]]);
    });

    test('commits changes to the source as ids, not store keys', () => {
        shelf.get('books').remove(book(0));
        shelf.get('favourites').add(book(0));
        store.commitChanges();
        flush();
        const [call] = source.callsTo('commitChanges');
        // Changes are keyed per type and account.
        const [{ update }] = Object.values(call.changes);
        assert.deepEqual(update.records[0].bookIds, ['b1']);
        assert.deepEqual(update.records[0].favouriteIds, {
            b0: true,
            b2: true,
        });
    });

    test('works on a record that is not yet saved', () => {
        const newShelf = new Shelf(store);
        newShelf.get('books').add(book(1));
        assert.deepEqual(titles(newShelf.get('books')), ['One']);
        newShelf.saveToStore();
        assert.deepEqual(store.getData(newShelf.get('storeKey')).bookIds, [
            bookSks[1],
        ]);
        assert.equal(
            store.getRecord(ACCOUNT_ID, Shelf, 's1').get('books').get('length'),
            2,
        );
    });
});
