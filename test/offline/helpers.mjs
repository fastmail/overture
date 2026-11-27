/*
    Shared setup for the offline tests, which run as in a service worker: no
    DOM, but navigator (read by UA at import time), the in-memory IndexedDB
    from fakeIndexedDB.mjs, and Node's own fetch API classes.
*/
import { fakeIDB, installFakeIndexedDB } from './fakeIndexedDB.mjs';

Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'node', platform: 'linux', maxTouchPoints: 0 },
    configurable: true,
    writable: true,
});
installFakeIndexedDB();

export { fakeIDB };

// Lets any chain of fake IndexedDB requests (one per setImmediate) finish.
export const settle = async (turns = 100) => {
    for (let i = 0; i < turns; i += 1) {
        await new Promise((resolve) => {
            setImmediate(resolve);
        });
    }
};

let uniqueId = 0;
export const uniqueName = (prefix) => `${prefix}-${(uniqueId += 1)}`;
