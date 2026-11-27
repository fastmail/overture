import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

import {
    ACCOUNT_ID,
    attr,
    Class,
    makeStore,
    Record,
    RunLoop,
    seedRecords,
    Status,
    Todo,
} from '../helpers.mjs';
import { isDestroyed } from '../../../source/core/Core.js';
import { toOne } from '../../../source/datastore/record/toOne.js';
import { NestedStore } from '../../../source/datastore/store/NestedStore.js';

const { EMPTY, READY, NEW, DIRTY, DESTROYED, OBSOLETE, LOADING } = Status;
const UNSAVED = READY | NEW | DIRTY;

const Tag = Class({
    Name: 'Tag',
    Extends: Record,
    name: attr(String, { defaultValue: '' }),
    colours: attr(Array, { defaultValue: [] }),
    // Client-only state: never synced, so never cloned or committed.
    isExpanded: attr(Boolean, { noSync: true, defaultValue: false }),
});

const Note = Class({
    Name: 'Note',
    Extends: Record,
    text: attr(String, { defaultValue: '' }),
    tag: toOne({ Type: Tag, key: 'tagId', isNullable: true }),
});

// The primary key is called `uid` rather than `id`.
const Widget = Class({
    Name: 'Widget',
    Extends: Record,
    uid: attr(String, { isPrimaryKey: true }),
    label: attr(String, { key: 'lbl', defaultValue: '' }),
});

describe('Record', () => {
    let store;
    let source;
    let flush;
    let errors;

    beforeEach(() => {
        ({ store, source, flush } = makeStore());
        errors = [];
        RunLoop.setDidError((error) => errors.push(error));
    });

    afterEach(() => {
        RunLoop.setDidError(() => {});
    });

    describe('an unsaved record', () => {
        test('is READY|NEW|DIRTY in the primary account with no store key', () => {
            const tag = new Tag(store);
            assert.equal(tag.get('status'), UNSAVED);
            assert.equal(tag.get('storeKey'), undefined);
            assert.equal(tag.get('accountId'), ACCOUNT_ID);
            assert.equal(tag.get('id'), undefined);
        });

        test('holds attribute values locally until saved', () => {
            const tag = new Tag(store);
            tag.set('name', 'work');
            assert.equal(tag.get('name'), 'work');
            assert.equal(tag.getData().name, 'work');
            assert.equal(store.get('hasChanges'), false);
        });

        test('can be given an id, written to the primary key', () => {
            const tag = new Tag(store);
            tag.set('id', 'tag-1');
            assert.equal(tag.get('id'), 'tag-1');

            const widget = new Widget(store);
            widget.set('id', 'w-1');
            assert.equal(widget.get('uid'), 'w-1');
            assert.equal(widget.get('id'), 'w-1');
        });

        test('toIdOrStoreKey falls back to the store key when there is no id', () => {
            const tag = new Tag(store).saveToStore();
            assert.equal(tag.toIdOrStoreKey(), '#' + tag.get('storeKey'));
            const [sk] = seedRecords(store, Todo, [{ id: 't1' }]);
            assert.equal(
                store.getRecordFromStoreKey(sk).toIdOrStoreKey(),
                't1',
            );
        });

        test('toJSON is the store key once saved', () => {
            const tag = new Tag(store);
            assert.equal(tag.toJSON(), tag);
            tag.saveToStore();
            assert.equal(tag.toJSON(), tag.get('storeKey'));
        });

        test('discardChanges on a never-saved record destroys it', () => {
            const tag = new Tag(store);
            tag.discardChanges();
            assert.equal(isDestroyed(tag), true);
        });
    });

    describe('saveToStore', () => {
        test('creates the record in the store and fires record:user:create', () => {
            const created = [];
            store.on('record:user:create', (event) => {
                created.push(event.record);
            });
            const tag = new Tag(store).set('name', 'home');
            tag.saveToStore();

            const storeKey = tag.get('storeKey');
            assert.ok(storeKey);
            assert.equal(store.getStatus(storeKey), UNSAVED);
            assert.equal(store.getData(storeKey).name, 'home');
            assert.equal(store.getRecordFromStoreKey(storeKey), tag);
            assert.deepEqual(created, [tag]);
        });

        test('fills in defaults, cloning them so records never share them', () => {
            const a = new Tag(store).saveToStore();
            const b = new Tag(store).saveToStore();
            const dataA = store.getData(a.get('storeKey'));
            assert.equal(dataA.name, '');
            assert.deepEqual(dataA.colours, []);
            assert.notEqual(dataA.colours, Tag.prototype.colours.defaultValue);
            assert.notEqual(
                dataA.colours,
                store.getData(b.get('storeKey')).colours,
            );
        });

        test('stores a toOne reference to a saved record as its store key', () => {
            const tag = new Tag(store).saveToStore();
            const note = new Note(store);
            note.set('tag', tag);
            note.saveToStore();
            assert.equal(
                store.getData(note.get('storeKey')).tagId,
                tag.get('storeKey'),
            );
            assert.equal(note.get('tag'), tag);
        });

        test('throws if the record is already in the store', () => {
            const tag = new Tag(store).saveToStore();
            assert.throws(() => tag.saveToStore(), /already created/);
        });

        test('uses a custom primary key and attribute key', () => {
            const widget = new Widget(store);
            widget.set('uid', 'w-9').set('label', 'knob');
            widget.saveToStore();
            assert.equal(
                store.getStoreKey(ACCOUNT_ID, Widget, 'w-9'),
                widget.get('storeKey'),
            );
            assert.equal(store.getData(widget.get('storeKey')).lbl, 'knob');
        });
    });

    describe('a stored record', () => {
        let sk;
        let todo;

        beforeEach(() => {
            [sk] = seedRecords(store, Todo, [{ id: 't1', title: 'orig' }]);
            todo = store.getRecordFromStoreKey(sk);
        });

        test('reads its status, id and account from the store', () => {
            assert.equal(todo.get('status'), READY);
            assert.equal(todo.get('id'), 't1');
            assert.equal(todo.get('accountId'), ACCOUNT_ID);
            assert.equal(todo.is(READY), true);
            assert.equal(todo.is(DIRTY | NEW), false);
        });

        test('refuses to change its id', () => {
            todo.set('id', 'other');
            assert.equal(todo.get('id'), 't1');
            assert.equal(errors.length, 1);
            assert.match(errors[0].message, /immutable/);
        });

        test('setObsolete adds OBSOLETE to the store status', () => {
            todo.setObsolete();
            assert.equal(store.getStatus(sk), READY | OBSOLETE);
        });

        test('discardChanges reverts edits', () => {
            todo.set('title', 'edited');
            assert.ok(todo.is(DIRTY));
            todo.discardChanges();
            assert.equal(todo.get('title'), 'orig');
            assert.ok(!todo.is(DIRTY));
        });

        test('destroy destroys it in the store and fires record:user:destroy', () => {
            const destroyed = [];
            store.on('record:user:destroy', (event) => {
                destroyed.push(event.record);
            });
            todo.destroy();
            assert.ok(store.getStatus(sk) & DESTROYED);
            assert.deepEqual(destroyed, [todo]);
        });

        test('a non-editable record can be neither destroyed nor edited', () => {
            todo.set('isEditable', false);
            todo.destroy();
            assert.equal(store.getStatus(sk), READY);
            todo.set('title', 'nope');
            assert.equal(todo.get('title'), 'orig');
        });

        test('discardChanges on a saved but uncommitted record destroys it', () => {
            const tag = new Tag(store).saveToStore();
            const tagSk = tag.get('storeKey');
            tag.discardChanges();
            flush();
            // Never reached the server, so it is simply dropped.
            assert.equal(store.getStatus(tagSk), EMPTY);
        });

        test('fetch asks the source to refresh it', () => {
            todo.fetch();
            assert.ok(store.getStatus(sk) & LOADING);
            assert.deepEqual(
                source.callsTo('fetchRecord').map((call) => call.id),
                ['t1'],
            );
        });

        test('ifLoaded resolves once a refresh has landed', async () => {
            todo.fetch();
            assert.ok(todo.is(LOADING));
            const loaded = todo.ifLoaded();
            store.sourceDidFetchRecords(
                ACCOUNT_ID,
                Todo,
                [{ id: 't1', title: 'fresh' }],
                'state-1',
                false,
            );
            flush();
            assert.equal(await loaded, todo);
            assert.equal(todo.get('title'), 'fresh');
        });

        test('ifSuccess rejects for a record the server says does not exist', async () => {
            const missing = store.getRecord(ACCOUNT_ID, Todo, 'nope');
            const result = missing.ifSuccess();
            store.sourceCouldNotFindRecords(ACCOUNT_ID, Todo, ['nope']);
            flush();
            await assert.rejects(result, (rejected) => {
                assert.equal(rejected.record, missing);
                return true;
            });
        });
    });

    describe('moving between accounts', () => {
        test('an unsaved record just changes its account', () => {
            store.addAccount('acc2', {});
            const updates = [];
            store.on('record:user:update', (event) => updates.push(event));
            const tag = new Tag(store);
            tag.set('accountId', 'acc2');
            assert.equal(tag.get('accountId'), 'acc2');
            assert.equal(updates.length, 1);
        });

        test('a committed record is copied to the new account under a new store key', () => {
            store.addAccount('acc2', {});
            const [sk] = seedRecords(store, Todo, [{ id: 't1', title: 'x' }]);
            const todo = store.getRecordFromStoreKey(sk);
            todo.set('accountId', 'acc2');
            const newSk = todo.get('storeKey');
            assert.notEqual(newSk, sk);
            assert.equal(todo.get('accountId'), 'acc2');
            assert.equal(store.getData(newSk).title, 'x');
            assert.ok(store.getStatus(sk) & DESTROYED);
        });
    });

    describe('clone and getDoppelganger', () => {
        test('clone copies synced attributes into a new unsaved record', () => {
            const tag = new Tag(store);
            tag.set('name', 'n')
                .set('colours', ['red'])
                .set('isExpanded', true);
            tag.saveToStore();

            const copy = tag.clone(store);
            assert.notEqual(copy, tag);
            assert.equal(copy.get('status'), UNSAVED);
            assert.equal(copy.get('name'), 'n');
            assert.deepEqual(copy.get('colours'), ['red']);
            assert.equal(copy.get('isExpanded'), false, 'noSync not copied');
        });

        test('clone into a nested store points references at that store', () => {
            const tag = new Tag(store).saveToStore();
            const note = new Note(store).set('tag', tag).saveToStore();
            const nested = new NestedStore(store);
            nested.getPrimaryAccountIdForType = () => ACCOUNT_ID;

            const copy = note.clone(nested);
            assert.equal(copy.get('store'), nested);
            assert.equal(copy.get('tag'), tag.getDoppelganger(nested));
            assert.notEqual(copy.get('tag'), tag);
        });

        test('getDoppelganger returns the instance for the same record in another store', () => {
            const [sk] = seedRecords(store, Todo, [{ id: 't1', title: 'x' }]);
            const todo = store.getRecordFromStoreKey(sk);
            assert.equal(todo.getDoppelganger(store), todo);

            const nested = new NestedStore(store);
            const twin = todo.getDoppelganger(nested);
            assert.notEqual(twin, todo);
            assert.equal(twin.get('store'), nested);
            assert.equal(twin.get('storeKey'), sk);
            assert.equal(twin.get('title'), 'x');
        });
    });

    describe('Record.getClientSettableAttributes', () => {
        test('lists synced attribute keys (by data key) and caches the set', () => {
            const settable = Record.getClientSettableAttributes(Tag);
            assert.deepEqual([...settable].sort(), ['colours', 'name']);
            assert.equal(Record.getClientSettableAttributes(Tag), settable);

            assert.deepEqual(
                [...Record.getClientSettableAttributes(Widget)].sort(),
                ['lbl', 'uid'],
            );
        });

        test('a subclass that removes an attribute leaves it out', () => {
            const SubTag = Class({
                Name: 'SubTag',
                Extends: Tag,
                colours: null,
                extra: attr(String),
            });
            assert.deepEqual(
                [...Record.getClientSettableAttributes(SubTag)].sort(),
                ['extra', 'name'],
            );
        });
    });
});
