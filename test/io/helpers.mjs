/*
    Shared fixtures for the io tests.

    The io modules talk to XMLHttpRequest, fetch and a handful of browser
    globals (document, self, navigator). Minimal stand-ins are installed here
    before the modules are imported:

      FakeXMLHttpRequest - records what the code under test asked of it and
                           lets a test drive the response (readyState changes,
                           progress events) by hand.
      makeFetch()        - a scriptable fetch whose responses stream chunks
                           the test enqueues, for the EventSource tests.

    `document` and `self` are real EventTargets so tests can dispatch
    visibilitychange / online / offline at them.
*/

// --- Browser globals --------------------------------------------------------

const documentTarget = new EventTarget();
documentTarget.visibilityState = 'visible';
documentTarget.hidden = false;
globalThis.document = documentTarget;

const selfTarget = new EventTarget();
// EventSource checks `'ononline' in self` to decide which events to listen to.
selfTarget.ononline = null;
globalThis.self = selfTarget;

Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'node', onLine: true },
    configurable: true,
    writable: true,
});

globalThis.window = { console };

// --- XMLHttpRequest ---------------------------------------------------------

class FakeEventTarget {
    constructor() {
        this.listeners = [];
    }
    addEventListener(type, listener) {
        this.listeners.push({ type, listener });
    }
    removeEventListener(type, listener) {
        this.listeners = this.listeners.filter(
            (entry) => entry.type !== type || entry.listener !== listener,
        );
    }
    dispatch(event) {
        for (const { type, listener } of this.listeners) {
            if (type === event.type) {
                listener.handleEvent(event);
            }
        }
    }
}

export class FakeXMLHttpRequest extends FakeEventTarget {
    static instances = [];
    // Set to make the next send() throw, as some browsers do offline.
    static throwOnSend = false;

    static get last() {
        return FakeXMLHttpRequest.instances.at(-1);
    }

    constructor() {
        super();
        this.readyState = 0;
        this.status = 0;
        this.response = null;
        this.requestHeaders = {};
        this.responseHeaders = '';
        this.upload = new FakeEventTarget();
        this.aborted = false;
        this.sent = false;
        this.onreadystatechange = null;
        FakeXMLHttpRequest.instances.push(this);
    }

    open(method, url, isAsync) {
        Object.assign(this, { method, url, isAsync, readyState: 1 });
    }

    setRequestHeader(name, value) {
        this.requestHeaders[name] = value;
    }

    send(body) {
        if (FakeXMLHttpRequest.throwOnSend) {
            FakeXMLHttpRequest.throwOnSend = false;
            throw new Error('NetworkError');
        }
        this.body = body;
        this.sent = true;
    }

    abort() {
        this.aborted = true;
    }

    getResponseHeader(name) {
        const match = this.responseHeaders
            .split(/\r?\n/)
            .find((line) =>
                line.toLowerCase().startsWith(name.toLowerCase() + ':'),
            );
        return match ? match.slice(match.indexOf(':') + 1).trim() : null;
    }

    getAllResponseHeaders() {
        return this.responseHeaders;
    }

    // --- Test drivers ---

    setReadyState(readyState) {
        this.readyState = readyState;
        if (this.onreadystatechange) {
            this.onreadystatechange();
        }
    }

    startLoading() {
        this.setReadyState(3);
    }

    respond(status, response = '', responseHeaders = '') {
        this.status = status;
        this.response = response;
        this.responseHeaders = responseHeaders;
        this.setReadyState(4);
    }

    progress(loaded, total, isUpload = false) {
        const target = isUpload ? this.upload : this;
        target.dispatch({ type: 'progress', target, loaded, total });
    }
}

globalThis.XMLHttpRequest = FakeXMLHttpRequest;

export function resetXHR() {
    FakeXMLHttpRequest.instances.length = 0;
    FakeXMLHttpRequest.throwOnSend = false;
}

// --- fetch ------------------------------------------------------------------

/**
    Install a scriptable fetch on globalThis. Each call is recorded in
    `requests`; the test answers it with one of:

      request.respondWithStream({ status, headers, url })
          -> returns a controller with enqueue(text) and close()
      request.respond({ status, headers })   (no body)
      request.fail()                          (network error)

    Aborting the request's signal rejects a pending fetch and errors an open
    stream, as a real fetch does.
*/
export function makeFetch() {
    const requests = [];
    const encoder = new TextEncoder();

    globalThis.fetch = (url, options) =>
        new Promise((resolve, reject) => {
            const { signal } = options;
            const request = { url, options, signal };
            let streamController = null;

            signal.addEventListener('abort', () => {
                const error = new DOMException('Aborted', 'AbortError');
                if (streamController) {
                    try {
                        streamController.error(error);
                    } catch {
                        // Stream already closed.
                    }
                }
                reject(error);
            });

            request.respondWithStream = ({
                status = 200,
                headers = { 'Content-Type': 'text/event-stream' },
                url: responseUrl = 'https://events.example.com/stream?x=1',
            } = {}) => {
                const body = new ReadableStream({
                    start(controller) {
                        streamController = controller;
                    },
                });
                resolve({
                    status,
                    url: responseUrl,
                    headers: new Headers(headers),
                    body,
                });
                return {
                    enqueue(text) {
                        streamController.enqueue(encoder.encode(text));
                    },
                    enqueueBytes(bytes) {
                        streamController.enqueue(bytes);
                    },
                    close() {
                        streamController.close();
                    },
                };
            };
            request.respond = ({ status, headers = {} }) => {
                resolve({
                    status,
                    url: 'https://events.example.com/stream',
                    headers: new Headers(headers),
                    body: null,
                });
            };
            request.fail = () => reject(new TypeError('Failed to fetch'));

            requests.push(request);
        });

    return requests;
}

/**
    Let pending promise callbacks and stream reads run. setImmediate is left
    unmocked by the tests' mock timers, so this works with them enabled.
*/
export async function settle() {
    for (let i = 0; i < 10; i += 1) {
        await new Promise((resolve) => setImmediate(resolve));
    }
}

// --- Modules under test -----------------------------------------------------

const RunLoop = await import('../../source/foundation/RunLoop.js');
const { XHR } = await import('../../source/io/XHR.js');
const { HttpRequest } = await import('../../source/io/HttpRequest.js');
const { IOQueue, QUEUE, IGNORE, ABORT } =
    await import('../../source/io/IOQueue.js');
const EventSourceModule = await import('../../source/io/EventSource.js');

export {
    RunLoop,
    XHR,
    HttpRequest,
    IOQueue,
    QUEUE,
    IGNORE,
    ABORT,
    EventSourceModule,
};
