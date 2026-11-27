import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { FakeRequest } from './fakeIndexedDB.mjs';
import { fakeIDB, uniqueName } from './helpers.mjs';

const { Database, isDatabaseClosed, iterate, promisify } =
    await import('../../source/offline/Database.js');

const _ = promisify;

// A database with one "items" store keyed by id, recording each setup call.
const makeDatabase = (mixin = {}) => {
    const setups = [];
    const db = new Database({
        name: uniqueName('test'),
        version: 1,
        setup(idb, newVersion, oldVersion) {
            setups.push([newVersion, oldVersion]);
            if (!idb.objectStoreNames.contains('items')) {
                idb.createObjectStore('items', { keyPath: 'id' });
            }
            if (!idb.objectStoreNames.contains('other')) {
                idb.createObjectStore('other', { keyPath: 'id' });
            }
        },
        ...mixin,
    });
    db.setups = setups;
    return db;
};

const putItem = (db, item) =>
    db.transaction('items', 'readwrite', async (transaction) => {
        await _(transaction.objectStore('items').put(item));
    });

const getItem = async (db, id) => {
    let item;
    await db.transaction('items', 'readonly', async (transaction) => {
        item = await _(transaction.objectStore('items').get(id));
    });
    return item;
};

const rejectsAsClosed = (promise) =>
    assert.rejects(promise, (error) => {
        assert.equal(isDatabaseClosed(error), true);
        return true;
    });

describe('Database', () => {
    test('opens the database, running setup when it is created', async () => {
        const db = makeDatabase();
        const idb = await db.open();
        assert.deepEqual(db.setups, [[1, 0]]);
        assert.deepEqual(db.objectStoreNames, ['items', 'other']);
        assert.equal(await db.open(), idb, 'reuses the connection');
    });

    test('runs setup with the old version on upgrade', async () => {
        const name = uniqueName('upgrade');
        const v1 = makeDatabase({ name });
        await v1.open();
        await v1.close();
        const v2 = makeDatabase({ name, version: 2 });
        await v2.open();
        assert.deepEqual(v2.setups, [[2, 1]]);
    });

    test('calls needsUpdate when another connection upgrades', async () => {
        const name = uniqueName('versionchange');
        let needsUpdate = 0;
        const v1 = makeDatabase({
            name,
            needsUpdate: () => {
                needsUpdate += 1;
            },
        });
        await v1.open();
        await makeDatabase({ name, version: 2 }).open();
        assert.equal(needsUpdate, 1);
    });

    test('rejects if opening fails, and tries again next time', async () => {
        const db = makeDatabase();
        const error = new DOMException('Disk full', 'UnknownError');
        fakeIDB.failNextOpen(error);
        await assert.rejects(db.open(), error);
        await db.open();
        assert.deepEqual(db.setups, [[1, 0]]);
    });

    describe('transaction', () => {
        test('commits the writes made in the callback', async () => {
            const db = makeDatabase();
            await putItem(db, { id: 'a', n: 1 });
            assert.deepEqual(await getItem(db, 'a'), { id: 'a', n: 1 });
        });

        test('covers every store when given none', async () => {
            const db = makeDatabase();
            let names;
            await db.transaction(null, 'readonly', async (transaction) => {
                names = [...transaction.objectStoreNames];
            });
            assert.deepEqual(names, ['items', 'other']);
        });

        test('accepts a list of stores', async () => {
            const db = makeDatabase();
            await db.transaction(
                ['items', 'other'],
                'readwrite',
                async (transaction) => {
                    await Promise.all([
                        _(transaction.objectStore('items').put({ id: 1 })),
                        _(transaction.objectStore('other').put({ id: 2 })),
                    ]);
                },
            );
            assert.deepEqual(await getItem(db, 1), { id: 1 });
        });

        test('rejects with the error the callback throws, discarding its writes', async () => {
            const db = makeDatabase();
            const error = new Error('oops');
            await assert.rejects(
                db.transaction('items', 'readwrite', async (transaction) => {
                    await _(transaction.objectStore('items').put({ id: 'x' }));
                    throw error;
                }),
                error,
            );
            assert.equal(await getItem(db, 'x'), undefined);
        });

        test('rejects with the root cause when a failed request aborts it', async () => {
            const db = makeDatabase();
            await putItem(db, { id: 'dup' });
            await assert.rejects(
                db.transaction('items', 'readwrite', async (transaction) => {
                    const store = transaction.objectStore('items');
                    // Not awaited: its failure aborts the transaction, so the
                    // request that is awaited fails with an AbortError.
                    store.add({ id: 'dup' }).onerror = () => {};
                    store.put({ id: 'new' });
                    await _(store.get('dup'));
                }),
                { name: 'ConstraintError' },
            );
            assert.equal(await getItem(db, 'new'), undefined);
        });

        test('rejects with an AbortError if the browser aborts it without saying why', async () => {
            const db = makeDatabase();
            await assert.rejects(
                db.transaction('items', 'readwrite', async (transaction) => {
                    const request = transaction.objectStore('items').get('a');
                    transaction.abortByBrowser();
                    await _(request);
                }),
                { name: 'AbortError' },
            );
        });

        test(
            'copes with the browser aborting it while the callback awaits something else',
            {
                todo: 'commit() then throws InvalidStateError, and the unguarded transaction.abort() in the catch throws again inside the async Promise executor, an unhandled rejection',
            },
            async () => {
                const db = makeDatabase();
                // Take over unhandled rejections from the test runner for
                // the duration, to see whether there are any.
                const runnerListeners = process.listeners('unhandledRejection');
                process.removeAllListeners('unhandledRejection');
                const unhandled = [];
                process.on('unhandledRejection', (error) => {
                    unhandled.push(error);
                });
                try {
                    await assert.rejects(
                        db.transaction(
                            'items',
                            'readwrite',
                            async (transaction) => {
                                transaction.abortByBrowser();
                                await new Promise((resolve) => {
                                    setTimeout(resolve, 5);
                                });
                            },
                        ),
                    );
                    await new Promise((resolve) => {
                        setTimeout(resolve, 10);
                    });
                } finally {
                    process.removeAllListeners('unhandledRejection');
                    runnerListeners.forEach((listener) =>
                        process.on('unhandledRejection', listener),
                    );
                }
                assert.deepEqual(unhandled, []);
            },
        );

        test('reopens the database after the browser closes it', async () => {
            const db = makeDatabase();
            await putItem(db, { id: 'kept' });
            (await db.open()).closeByBrowser();
            assert.deepEqual(await getItem(db, 'kept'), { id: 'kept' });
        });

        test('reopens the database next time if the connection was closed without notice', async () => {
            const db = makeDatabase();
            (await db.open()).closeSilently();
            await assert.rejects(getItem(db, 'a'), {
                name: 'InvalidStateError',
            });
            assert.equal(await getItem(db, 'a'), undefined);
        });
    });

    describe('close', () => {
        test('makes open and transaction reject until reopened', async () => {
            const db = makeDatabase();
            await db.open();
            await db.close();
            assert.equal(db.isClosed, true);
            await rejectsAsClosed(db.open());
            await rejectsAsClosed(getItem(db, 'a'));

            db.reopen();
            await putItem(db, { id: 'a' });
            assert.deepEqual(await getItem(db, 'a'), { id: 'a' });
        });

        test('aborts transactions in progress', async () => {
            const db = makeDatabase();
            let started;
            const isStarted = new Promise((resolve) => {
                started = resolve;
            });
            const transaction = db.transaction(
                'items',
                'readwrite',
                async (txn) => {
                    started();
                    await _(txn.objectStore('items').put({ id: 'lost' }));
                    await new Promise((resolve) => {
                        setTimeout(resolve, 20);
                    });
                },
            );
            await isStarted;
            await db.close();
            await rejectsAsClosed(transaction);
            db.reopen();
            assert.equal(await getItem(db, 'lost'), undefined);
        });

        test('rejects a transaction still waiting for the database to open', async () => {
            const db = makeDatabase();
            const transaction = getItem(db, 'a');
            db.close();
            await rejectsAsClosed(transaction);
        });

        test('closes the connection', async () => {
            const db = makeDatabase();
            const idb = await db.open();
            await db.close();
            assert.throws(() => idb.transaction('items'), {
                name: 'InvalidStateError',
            });
        });
    });

    test('closes for good, and says so, if the browser deletes the database', async () => {
        let resets = 0;
        const db = makeDatabase({
            didReset: () => {
                resets += 1;
            },
        });
        await putItem(db, { id: 'a' });
        fakeIDB.wipe(db.name);
        (await db.open()).closeByBrowser();

        await rejectsAsClosed(getItem(db, 'a'));
        assert.equal(db.isReset, true);
        assert.equal(db.isClosed, true);
        assert.equal(resets, 1);
        await rejectsAsClosed(db.open());
    });

    test('isDatabaseClosed recognises only the closed error', () => {
        assert.equal(
            isDatabaseClosed(new DOMException('x', 'DatabaseClosedError')),
            true,
        );
        assert.equal(
            isDatabaseClosed(new DOMException('x', 'AbortError')),
            false,
        );
        assert.equal(isDatabaseClosed(null), false);
    });
});

describe('promisify', () => {
    test('resolves with the result of a request that succeeds later', async () => {
        const request = new FakeRequest(null);
        const promise = promisify(request);
        request._succeed(42);
        assert.equal(await promise, 42);
    });

    test('rejects with the error of a request that fails later', async () => {
        const request = new FakeRequest(null);
        const promise = promisify(request);
        const error = new DOMException('bad', 'DataError');
        request._fail(error);
        await assert.rejects(promise, error);
    });

    test('settles at once for a request that is already done', async () => {
        const done = new FakeRequest(null);
        done.readyState = 'done';
        done.result = 'ready';
        assert.equal(await promisify(done), 'ready');

        const failed = new FakeRequest(null);
        failed.readyState = 'done';
        failed.error = new DOMException('bad', 'DataError');
        await assert.rejects(promisify(failed), failed.error);
    });
});

describe('iterate', () => {
    // A cursor request over values: each continue() fires success again with
    // the cursor at the next value, then with null at the end.
    const cursorOver = (values) => {
        const request = new FakeRequest(null);
        let index = 0;
        const step = () => {
            setImmediate(() => {
                request.readyState = 'pending';
                request._succeed(
                    index < values.length
                        ? { value: values[index], continue: advance }
                        : null,
                );
            });
        };
        const advance = () => {
            index += 1;
            request.readyState = 'pending';
            step();
        };
        step();
        return request;
    };

    test('yields each cursor position until the end', async () => {
        const seen = [];
        for await (const cursor of iterate(cursorOver(['a', 'b', 'c']))) {
            seen.push(cursor.value);
        }
        assert.deepEqual(seen, ['a', 'b', 'c']);
    });

    test('yields nothing for an empty cursor', async () => {
        const seen = [];
        for await (const cursor of iterate(cursorOver([]))) {
            seen.push(cursor);
        }
        assert.deepEqual(seen, []);
    });
});
