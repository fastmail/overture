/*
    Browser globals for the LocalStorage tests.

    FakeStorage models the Web Storage API closely enough for LocalStorage:
    values are coerced to strings as a real Storage does, and it can be told
    to throw, as browsers do when storage is disabled or over quota.
*/

export class FakeStorage {
    constructor() {
        this.data = new Map();
        this.throwOnGet = false;
        this.throwOnSet = false;
    }

    getItem(key) {
        if (this.throwOnGet) {
            throw new Error('SecurityError');
        }
        return this.data.has(key) ? this.data.get(key) : null;
    }

    setItem(key, value) {
        if (this.throwOnSet) {
            throw new Error('QuotaExceededError');
        }
        this.data.set(key, String(value));
    }

    removeItem(key) {
        this.data.delete(key);
    }
}

export const localStorage = new FakeStorage();
export const sessionStorage = new FakeStorage();
export const location = { protocol: 'https:' };

globalThis.localStorage = localStorage;
globalThis.sessionStorage = sessionStorage;
globalThis.location = location;

export const reset = () => {
    for (const storage of [localStorage, sessionStorage]) {
        storage.data.clear();
        storage.throwOnGet = false;
        storage.throwOnSet = false;
    }
    location.protocol = 'https:';
};

const { LocalStorage } = await import('../../source/storage/LocalStorage.js');

export { LocalStorage };
