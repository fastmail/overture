/*
    An in-memory IndexedDB, just big enough for O.Database and O.CacheManager:
    versioned databases with upgrade transactions, object stores with an
    inline keyPath, simple indexes with getAll over an IDBKeyRange, and
    transactions that commit or abort (rolling back their writes).

    Requests complete asynchronously, one per setImmediate turn, so code
    awaiting them interleaves as it would in a browser, and node:test's mock
    timers (which tests may use for setTimeout/Date) don't affect them. A
    failed request aborts its transaction after its error event, failing the
    requests still pending with an AbortError, as the spec describes.

    Test hooks, for things a browser does on its own:
        fakeIDB.failNextOpen(error)  - the next open() fails with error
        fakeIDB.wipe(name)           - the browser deletes a database
        connection.closeByBrowser()  - force-close, firing close event
        connection.closeSilently()   - force-close, event not yet fired
        transaction.abortByBrowser() - abort with no error (as WebKit does)
*/

const later = (fn) => setImmediate(fn);

const domError = (name, message = name) => new DOMException(message, name);

// --- Key ranges ---

class FakeIDBKeyRange {
    constructor(lower, upper, lowerOpen, upperOpen) {
        this.lower = lower;
        this.upper = upper;
        this.lowerOpen = lowerOpen;
        this.upperOpen = upperOpen;
    }
    static upperBound(upper, open = false) {
        return new FakeIDBKeyRange(undefined, upper, false, open);
    }
    static lowerBound(lower, open = false) {
        return new FakeIDBKeyRange(lower, undefined, open, false);
    }
    static bound(lower, upper, lowerOpen = false, upperOpen = false) {
        return new FakeIDBKeyRange(lower, upper, lowerOpen, upperOpen);
    }
    includes(key) {
        const { lower, upper, lowerOpen, upperOpen } = this;
        if (lower !== undefined && (lowerOpen ? key <= lower : key < lower)) {
            return false;
        }
        if (upper !== undefined && (upperOpen ? key >= upper : key > upper)) {
            return false;
        }
        return true;
    }
}

// --- Stored data ---

const databases = new Map();

class StringList {
    constructor(names) {
        this._names = names;
    }
    contains(name) {
        return this._names.includes(name);
    }
    get length() {
        return this._names.length;
    }
    [Symbol.iterator]() {
        return this._names[Symbol.iterator]();
    }
}

// --- Requests ---

class FakeRequest {
    constructor(transaction) {
        this.transaction = transaction;
        this.readyState = 'pending';
        this.result = undefined;
        this.error = null;
        this.onsuccess = null;
        this.onerror = null;
    }
    _succeed(result) {
        this.readyState = 'done';
        this.result = result;
        this.onsuccess?.({ target: this, type: 'success' });
    }
    _fail(error) {
        this.readyState = 'done';
        this.error = error;
        this.onerror?.({ target: this, type: 'error' });
    }
}

// --- Transactions ---

class FakeTransaction {
    constructor(connection, storeNames, mode) {
        this.db = connection;
        this.mode = mode;
        this.objectStoreNames = new StringList(storeNames);
        this.error = null;
        this.onabort = null;
        this.oncomplete = null;
        this._state = 'active';
        this._pending = [];
        this._wantsCommit = false;
        // Writes replace a store's records map rather than changing it, so
        // holding on to the maps is enough to roll back.
        const stores = connection._data.stores;
        this._snapshot = new Map(
            storeNames.map((name) => [name, stores.get(name)?.records]),
        );
    }
    get _isFinished() {
        return this._state === 'committed' || this._state === 'aborted';
    }
    objectStore(name) {
        if (this._isFinished) {
            throw domError('InvalidStateError');
        }
        if (!this.objectStoreNames.contains(name)) {
            throw domError('NotFoundError', `No object store ${name}`);
        }
        return new FakeObjectStore(this, name);
    }
    commit() {
        if (this._isFinished) {
            throw domError('InvalidStateError');
        }
        this._wantsCommit = true;
        this._maybeComplete();
    }
    abort(error = null) {
        if (this._isFinished) {
            throw domError('InvalidStateError');
        }
        this._state = 'aborted';
        this.error = error;
        const stores = this.db._data.stores;
        for (const [name, records] of this._snapshot) {
            if (records && stores.has(name)) {
                stores.get(name).records = records;
            }
        }
        const pending = this._pending.splice(0);
        later(() => {
            pending.forEach((request) => request._fail(domError('AbortError')));
            this.db._transactions.delete(this);
            this.onabort?.({ target: this, type: 'abort' });
        });
    }
    abortByBrowser() {
        this.abort(null);
    }
    _request(operation, isWrite) {
        if (this._state !== 'active') {
            throw domError('TransactionInactiveError');
        }
        if (isWrite && this.mode === 'readonly') {
            throw domError('ReadOnlyError');
        }
        const request = new FakeRequest(this);
        this._pending.push(request);
        later(() => {
            if (this._state === 'aborted') {
                return;
            }
            this._pending.splice(this._pending.indexOf(request), 1);
            let result;
            try {
                result = operation(this.db._data.stores);
            } catch (error) {
                request._fail(error);
                // As if the error event was not cancelled
                if (!this._isFinished) {
                    this.abort(error);
                }
                return;
            }
            request._succeed(result);
            this._maybeComplete();
        });
        return request;
    }
    _maybeComplete() {
        if (this._wantsCommit && !this._pending.length && !this._isFinished) {
            this._state = 'committing';
            later(() => {
                if (this._state !== 'committing') {
                    return;
                }
                this._state = 'committed';
                this.db._transactions.delete(this);
                this.oncomplete?.({ target: this, type: 'complete' });
            });
        }
    }
}

class FakeIndex {
    constructor(transaction, storeName, name) {
        this._transaction = transaction;
        this._storeName = storeName;
        this._name = name;
    }
    getAll(range, count) {
        return this._transaction._request((stores) => {
            const store = stores.get(this._storeName);
            const keyPath = store.indexes.get(this._name);
            const matches = [...store.records.values()]
                .filter((value) => {
                    const key = value[keyPath];
                    return key !== undefined && (!range || range.includes(key));
                })
                .sort((a, b) => a[keyPath] - b[keyPath])
                .map((value) => structuredClone(value));
            return count ? matches.slice(0, count) : matches;
        }, false);
    }
}

class FakeObjectStore {
    constructor(transaction, name) {
        this.transaction = transaction;
        this.name = name;
    }
    _store(stores) {
        return stores.get(this.name);
    }
    get(key) {
        return this.transaction._request((stores) => {
            const value = this._store(stores).records.get(key);
            return value === undefined ? undefined : structuredClone(value);
        }, false);
    }
    getAll() {
        return this.transaction._request(
            (stores) =>
                [...this._store(stores).records.values()].map((value) =>
                    structuredClone(value),
                ),
            false,
        );
    }
    put(value) {
        return this.transaction._request((stores) => {
            const store = this._store(stores);
            const key = value[store.keyPath];
            if (key === undefined) {
                throw domError('DataError', 'No key');
            }
            // Copy-on-write, so an abort can restore the snapshot
            store.records = new Map(store.records);
            store.records.set(key, structuredClone(value));
            return key;
        }, true);
    }
    add(value) {
        return this.transaction._request((stores) => {
            const store = this._store(stores);
            const key = value[store.keyPath];
            if (store.records.has(key)) {
                throw domError('ConstraintError', 'Key already exists');
            }
            store.records = new Map(store.records);
            store.records.set(key, structuredClone(value));
            return key;
        }, true);
    }
    delete(key) {
        return this.transaction._request((stores) => {
            const store = this._store(stores);
            store.records = new Map(store.records);
            store.records.delete(key);
        }, true);
    }
    index(name) {
        return new FakeIndex(this.transaction, this.name, name);
    }
    // Only valid during an upgrade
    createIndex(name, keyPath) {
        this._store(this.transaction.db._data.stores).indexes.set(
            name,
            keyPath,
        );
        return new FakeIndex(this.transaction, this.name, name);
    }
}

// --- Connections ---

class FakeConnection {
    constructor(name, data) {
        this.name = name;
        this._data = data;
        this._transactions = new Set();
        this._isClosed = false;
        this.onclose = null;
        this.onversionchange = null;
        data.connections.add(this);
    }
    get version() {
        return this._data.version;
    }
    get objectStoreNames() {
        return new StringList([...this._data.stores.keys()]);
    }
    createObjectStore(name, { keyPath } = {}) {
        this._data.stores.set(name, {
            keyPath,
            indexes: new Map(),
            records: new Map(),
        });
        return new FakeObjectStore(this._upgradeTransaction, name);
    }
    deleteObjectStore(name) {
        this._data.stores.delete(name);
    }
    transaction(storeNames, mode = 'readonly') {
        if (this._isClosed) {
            throw domError('InvalidStateError', 'The database is closed');
        }
        const names =
            typeof storeNames === 'string' ? [storeNames] : storeNames;
        for (const name of names) {
            if (!this._data.stores.has(name)) {
                throw domError('NotFoundError', `No object store ${name}`);
            }
        }
        const transaction = new FakeTransaction(this, names, mode);
        this._transactions.add(transaction);
        return transaction;
    }
    close() {
        this._isClosed = true;
        this._data.connections.delete(this);
    }
    closeSilently() {
        this.close();
    }
    closeByBrowser() {
        this.close();
        for (const transaction of this._transactions) {
            if (!transaction._isFinished) {
                transaction.abort(domError('AbortError'));
            }
        }
        this.onclose?.({ target: this, type: 'close' });
    }
}

// --- The factory ---

let nextOpenError = null;

export const fakeIDB = {
    open(name, version) {
        const request = new FakeRequest(null);
        later(() => {
            if (nextOpenError) {
                const error = nextOpenError;
                nextOpenError = null;
                request._fail(error);
                return;
            }
            let data = databases.get(name);
            if (!data) {
                data = {
                    version: 0,
                    stores: new Map(),
                    connections: new Set(),
                };
                databases.set(name, data);
            }
            const oldVersion = data.version;
            if (version === undefined) {
                version = oldVersion || 1;
            }
            if (version < oldVersion) {
                request._fail(domError('VersionError'));
                return;
            }
            if (version > oldVersion) {
                for (const other of data.connections) {
                    other.onversionchange?.({
                        oldVersion,
                        newVersion: version,
                    });
                }
            }
            const connection = new FakeConnection(name, data);
            request.result = connection;
            if (version > oldVersion) {
                data.version = version;
                const transaction = new FakeTransaction(
                    connection,
                    [...data.stores.keys()],
                    'versionchange',
                );
                connection._upgradeTransaction = transaction;
                request.transaction = transaction;
                request.onupgradeneeded?.({
                    target: request,
                    oldVersion,
                    newVersion: version,
                });
                transaction.objectStoreNames = connection.objectStoreNames;
                // Let the setup's requests (puts of initial data) run first
                transaction.commit();
                transaction.oncomplete = () => {
                    request.transaction = null;
                    connection._upgradeTransaction = null;
                    request._succeed(connection);
                };
                return;
            }
            request._succeed(connection);
        });
        return request;
    },
    failNextOpen(error) {
        nextOpenError = error;
    },
    wipe(name) {
        databases.delete(name);
    },
    // For assertions: the current records of a store, by key.
    dump(name, storeName) {
        const store = databases.get(name)?.stores.get(storeName);
        return store ? new Map(store.records) : null;
    },
};

export const installFakeIndexedDB = () => {
    globalThis.indexedDB = fakeIDB;
    globalThis.IDBKeyRange = FakeIDBKeyRange;
};

export { FakeRequest };
