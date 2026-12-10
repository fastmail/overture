/*
    Shared setup for the application tests: the fake DOM (with navigator
    reporting the platform given by APPLICATION_TEST_PLATFORM, default linux)
    plus a global location, both needed before the modules load, since UA
    reads the platform and Router reads location.origin at import time.

    Import this before any Overture module.
*/
import { installFakeDOM, keyEvent } from '../dom/fakeDOM.mjs';

const platform = globalThis.APPLICATION_TEST_PLATFORM || 'linux';

const { document, window } = installFakeDOM({ platform });
globalThis.location = {
    origin: 'https://example.com',
    href: 'https://example.com/',
    search: '',
};

await import('../../source/Global.js');
const RunLoop = await import('../../source/foundation/RunLoop.js');

export { document, window, RunLoop, keyEvent };

export const wait = (ms) =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });

/*
    An in-process BroadcastChannel: each message posted is delivered, as a
    structured clone and on a later task as in browsers, to every other open
    channel with the same name.
*/
const openChannels = new Set();
let undelivered = 0;
globalThis.BroadcastChannel = class BroadcastChannel extends EventTarget {
    constructor(name) {
        super();
        this.name = name;
        this.isClosed = false;
        openChannels.add(this);
    }
    postMessage(data) {
        if (this.isClosed) {
            throw new Error('InvalidStateError');
        }
        const clone = structuredClone(data);
        for (const channel of openChannels) {
            if (channel !== this && channel.name === this.name) {
                undelivered += 1;
                setTimeout(() => {
                    undelivered -= 1;
                    if (!channel.isClosed) {
                        const event = new Event('message');
                        event.data = clone;
                        channel.dispatchEvent(event);
                    }
                }, 0);
            }
        }
    }
    close() {
        this.isClosed = true;
        openChannels.delete(this);
    }
};

/*
    Resolves once every message posted, including any sent in reply, has been
    delivered. Tasks queued before the call (such as a WindowController's
    initial master check) run first, as timers with the same delay are FIFO.
*/
export const deliverMessages = async () => {
    do {
        await wait(0);
    } while (undelivered);
};
