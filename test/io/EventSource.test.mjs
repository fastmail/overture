import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

import { EventSourceModule, makeFetch, settle } from './helpers.mjs';

const { EventSource, CLOSED, WAITING, CONNECTING, OPEN } = EventSourceModule;

describe('EventSource', () => {
    let requests;
    let sources;

    beforeEach(() => {
        mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e6 });
        // Jitter is Math.random() * 15s; fix it so delays are predictable.
        mock.method(Math, 'random', () => 0.5);
        requests = makeFetch();
        sources = [];
        globalThis.navigator.onLine = true;
        globalThis.document.visibilityState = 'visible';
    });

    afterEach(() => {
        for (const source of sources) {
            source.close();
        }
        mock.timers.reset();
        mock.restoreAll();
    });

    function makeSource(options) {
        const states = [];
        const events = [];
        const errors = [];
        const source = new EventSource({
            url: 'https://events.example.com/stream',
            onreadystatechange(oldState, newState) {
                states.push([oldState, newState]);
            },
            onevent(event) {
                events.push(event);
            },
            onerror(status, response) {
                errors.push({ status, response });
            },
            ...options,
        });
        sources.push(source);
        return { source, states, events, errors };
    }

    // Open the source and accept the connection with a streaming response.
    async function openStream(source, responseOptions) {
        source.open();
        const stream = requests.at(-1).respondWithStream(responseOptions);
        await settle();
        return stream;
    }

    describe('connecting', () => {
        test('starts CLOSED and does nothing until opened', () => {
            const { source } = makeSource();
            assert.equal(source.readyState, CLOSED);
            assert.equal(requests.length, 0);
        });

        test('fetches the URL as an uncached event stream', () => {
            const { source } = makeSource({ headers: { Authorization: 'x' } });
            source.open();
            assert.equal(source.readyState, CONNECTING);
            assert.equal(requests.length, 1);
            const { url, options } = requests[0];
            assert.equal(url, 'https://events.example.com/stream');
            assert.equal(options.cache, 'no-store');
            assert.deepEqual(options.headers, {
                'Accept': 'text/event-stream',
                'Cache-Control': 'no-store',
                'Authorization': 'x',
            });
        });

        test('sends Last-Event-ID when it has one', () => {
            const { source } = makeSource({ lastEventId: '42' });
            source.open();
            assert.equal(requests[0].options.headers['Last-Event-ID'], '42');
        });

        test('opening twice does not start a second connection', () => {
            const { source } = makeSource();
            source.open();
            source.open();
            assert.equal(requests.length, 1);
        });

        test('becomes OPEN on a 200 event-stream response', async () => {
            const { source, states } = makeSource();
            await openStream(source, {
                headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
            });
            assert.equal(source.readyState, OPEN);
            assert.deepEqual(states, [
                [CLOSED, CONNECTING],
                [CONNECTING, OPEN],
            ]);
        });
    });

    describe('parsing the stream', () => {
        test('dispatches a message with its data, origin and id', async () => {
            const { source, events } = makeSource();
            const stream = await openStream(source);
            stream.enqueue('id: 7\ndata: hello\n\n');
            await settle();

            assert.equal(events.length, 1);
            const [event] = events;
            assert.equal(event.type, 'message');
            assert.equal(event.data, 'hello');
            assert.equal(event.origin, 'https://events.example.com');
            assert.equal(event.lastEventId, '7');
            assert.equal(event.target, source);
            assert.equal(source.lastEventId, '7');
        });

        test('handles lines and events split across chunks', async () => {
            const { source, events } = makeSource();
            const stream = await openStream(source);
            stream.enqueue('event: up');
            stream.enqueue('date\ndata: {"a"');
            await settle();
            assert.equal(events.length, 0);
            stream.enqueue(':1}\n');
            stream.enqueue('\n');
            await settle();
            assert.equal(events.length, 1);
            assert.equal(events[0].type, 'update');
            assert.equal(events[0].data, '{"a":1}');
        });

        test('handles a multi-byte character split across chunks', async () => {
            const { source, events } = makeSource();
            const stream = await openStream(source);
            const bytes = new TextEncoder().encode('data: café\n\n');
            stream.enqueueBytes(bytes.slice(0, 10));
            stream.enqueueBytes(bytes.slice(10));
            await settle();
            assert.equal(events[0].data, 'café');
        });

        test('accepts CRLF, CR and LF line endings', async () => {
            const { source, events } = makeSource();
            const stream = await openStream(source);
            stream.enqueue('data: a\r\n\r\ndata: b\r\rdata: c\n\n');
            await settle();
            assert.deepEqual(
                events.map((e) => e.data),
                ['a', 'b', 'c'],
            );
        });

        test('joins multiple data lines with newlines', async () => {
            const { source, events } = makeSource();
            const stream = await openStream(source);
            stream.enqueue('data: one\ndata:two\ndata\ndata:  three\n\n');
            await settle();
            // Only a single space after the colon is stripped.
            assert.equal(events[0].data, 'one\ntwo\n\n three');
        });

        test('ignores a leading byte order mark, comments and unknown fields', async () => {
            const { source, events } = makeSource();
            const stream = await openStream(source);
            stream.enqueue('﻿data: x\n: a comment\nfoo: bar\n\n');
            await settle();
            assert.equal(events.length, 1);
            assert.equal(events[0].data, 'x');
        });

        test('does not dispatch an event with no data', async () => {
            const { source, events } = makeSource();
            const stream = await openStream(source);
            stream.enqueue('event: ping\n\ndata: real\n\n');
            await settle();
            assert.equal(events.length, 1);
            // The event name was reset by the blank line.
            assert.equal(events[0].type, 'message');
        });

        test('the last event id carries over to later events without one', async () => {
            const { source, events } = makeSource();
            const stream = await openStream(source);
            stream.enqueue('id: 1\ndata: a\n\ndata: b\n\n');
            await settle();
            assert.deepEqual(
                events.map((e) => e.lastEventId),
                ['1', '1'],
            );
        });

        test('an id with no data still updates lastEventId', async () => {
            const { source } = makeSource();
            const stream = await openStream(source);
            stream.enqueue('id: 9\n\n');
            await settle();
            assert.equal(source.lastEventId, '9');
        });
    });

    describe('reconnecting', () => {
        test('reconnects when the server closes the stream, sending the last id', async () => {
            const { source } = makeSource();
            const stream = await openStream(source);
            stream.enqueue('id: 5\ndata: x\n\n');
            stream.close();
            await settle();

            assert.equal(source.readyState, WAITING);
            // First retry waits for jitter only: 0.5 * 15s.
            mock.timers.tick(7499);
            assert.equal(requests.length, 1);
            mock.timers.tick(1);
            assert.equal(requests.length, 2);
            assert.equal(source.readyState, CONNECTING);
            assert.equal(requests[1].options.headers['Last-Event-ID'], '5');
        });

        test('keeps the last id across a reconnect until a new one arrives', async () => {
            const { source, events } = makeSource();
            const stream = await openStream(source);
            stream.enqueue('id: 5\ndata: x\n\n');
            stream.close();
            await settle();
            mock.timers.tick(7500);
            const next = requests.at(-1).respondWithStream();
            await settle();
            next.enqueue(': ping\n\ndata: y\n\n');
            await settle();
            assert.equal(source.lastEventId, '5');
            assert.deepEqual(
                events.map((e) => e.lastEventId),
                ['5', '5'],
            );
        });

        test('backs off exponentially on repeated network errors', async () => {
            const { source } = makeSource();
            source.open();
            requests[0].fail();
            await settle();
            assert.equal(source.readyState, WAITING);

            mock.timers.tick(7500);
            assert.equal(requests.length, 2);
            requests[1].fail();
            await settle();

            mock.timers.tick(14999);
            assert.equal(requests.length, 2);
            mock.timers.tick(1);
            assert.equal(requests.length, 3);
        });

        test('caps the backoff at five minutes', async () => {
            const { source } = makeSource();
            source.open();
            const delays = [];
            for (let i = 0; i < 8; i += 1) {
                const before = Date.now();
                requests.at(-1).fail();
                await settle();
                const count = requests.length;
                while (requests.length === count) {
                    mock.timers.tick(500);
                }
                delays.push(Date.now() - before);
            }
            assert.deepEqual(
                delays,
                [7500, 15000, 30000, 60000, 120000, 240000, 300000, 300000],
            );
        });

        test('a successful connection resets the backoff', async () => {
            const { source } = makeSource();
            source.open();
            requests[0].fail();
            await settle();
            mock.timers.tick(7500);

            const stream = requests[1].respondWithStream();
            await settle();
            stream.close();
            await settle();
            mock.timers.tick(7499);
            assert.equal(requests.length, 2);
            mock.timers.tick(1);
            assert.equal(requests.length, 3);
        });

        test('retries after a 5xx, honouring Retry-After plus jitter', async () => {
            const { source, errors } = makeSource();
            source.open();
            requests[0].respond({
                status: 503,
                headers: { 'Retry-After': '20' },
            });
            await settle();
            assert.equal(source.readyState, WAITING);
            assert.deepEqual(errors, []);
            mock.timers.tick(27499);
            assert.equal(requests.length, 1);
            mock.timers.tick(1);
            assert.equal(requests.length, 2);
        });

        test('retries after a 429', async () => {
            const { source } = makeSource();
            source.open();
            requests[0].respond({ status: 429 });
            await settle();
            assert.equal(source.readyState, WAITING);
        });

        test('a server retry field sets the minimum reconnect delay', async () => {
            const { source } = makeSource();
            const stream = await openStream(source);
            stream.enqueue('retry: 20000\n\nretry: soon\n\n');
            stream.close();
            await settle();
            mock.timers.tick(19999);
            assert.equal(requests.length, 1);
            mock.timers.tick(1);
            assert.equal(requests.length, 2);
        });

        test('aborts and reconnects at once if no bytes arrive in time', async () => {
            const { source } = makeSource({ inactivityTimeout: 30000 });
            const stream = await openStream(source);
            mock.timers.tick(20000);
            stream.enqueue(': ping\n');
            await settle();
            mock.timers.tick(20000);
            assert.equal(requests.length, 1, 'ping reset the timer');

            mock.timers.tick(10000);
            await settle();
            assert.ok(requests[0].signal.aborted);
            // A deliberate restart skips the backoff delay.
            mock.timers.tick(0);
            assert.equal(requests.length, 2);
        });

        test('gives up connecting after 5 seconds', async () => {
            const { source } = makeSource();
            source.open();
            mock.timers.tick(5000);
            await settle();
            assert.ok(requests[0].signal.aborted);
            mock.timers.tick(0);
            assert.equal(requests.length, 2);
        });
    });

    describe('permanent failures', () => {
        test('closes and reports a 4xx without retrying', async () => {
            const { source, errors } = makeSource();
            source.open();
            requests[0].respond({ status: 401 });
            await settle();
            assert.equal(source.readyState, CLOSED);
            assert.equal(errors.length, 1);
            assert.equal(errors[0].status, 401);
            assert.equal(errors[0].response.status, 401);
            mock.timers.tick(600000);
            assert.equal(requests.length, 1);
        });

        test('treats a 200 that is not an event stream as permanent', async () => {
            const { source, errors } = makeSource();
            source.open();
            requests[0].respondWithStream({
                headers: { 'Content-Type': 'text/html' },
            });
            await settle();
            assert.equal(source.readyState, CLOSED);
            assert.equal(errors[0].status, 200);
        });
    });

    describe('close', () => {
        test('aborts an open connection and does not reconnect', async () => {
            const { source, states } = makeSource();
            await openStream(source);
            source.close();
            await settle();
            assert.equal(source.readyState, CLOSED);
            assert.ok(requests[0].signal.aborted);
            assert.deepEqual(states.at(-1), [OPEN, CLOSED]);
            mock.timers.tick(600000);
            assert.equal(requests.length, 1);
        });

        test('cancels a pending reconnect', async () => {
            const { source } = makeSource();
            source.open();
            requests[0].fail();
            await settle();
            source.close();
            mock.timers.tick(600000);
            assert.equal(requests.length, 1);
        });

        test('close then open starts a fresh connection unaffected by the old one', async () => {
            const { source, events } = makeSource();
            await openStream(source);
            source.close().open();
            const stream = requests[1].respondWithStream();
            await settle();
            assert.equal(source.readyState, OPEN);
            stream.enqueue('data: new\n\n');
            await settle();
            assert.deepEqual(
                events.map((e) => e.data),
                ['new'],
            );
        });
    });

    describe('network and visibility changes', () => {
        test('going offline restarts an open connection', async () => {
            const { source } = makeSource();
            await openStream(source);
            globalThis.navigator.onLine = false;
            globalThis.self.dispatchEvent(new Event('offline'));
            await settle();
            assert.ok(requests[0].signal.aborted);
        });

        test('coming online while waiting reconnects immediately', async () => {
            const { source } = makeSource();
            source.open();
            requests[0].fail();
            await settle();
            assert.equal(source.readyState, WAITING);
            globalThis.self.dispatchEvent(new Event('online'));
            assert.equal(requests.length, 2);
            assert.equal(source.readyState, CONNECTING);
            // The scheduled reconnect was cancelled.
            mock.timers.tick(600000);
            assert.equal(requests.length, 2);
        });

        test('becoming visible restarts a connection still CONNECTING', () => {
            const { source } = makeSource();
            source.open();
            globalThis.document.dispatchEvent(new Event('visibilitychange'));
            assert.ok(requests[0].signal.aborted);
        });

        test('becoming visible leaves an OPEN connection alone', async () => {
            const { source } = makeSource();
            await openStream(source);
            globalThis.document.dispatchEvent(new Event('visibilitychange'));
            assert.ok(!requests[0].signal.aborted);
        });

        test('a visibility change after the timeout should have fired calls onwake and restarts', async () => {
            let woke = 0;
            const { source } = makeSource({
                onwake() {
                    woke += 1;
                },
            });
            await openStream(source);
            // Simulate the host sleeping: the clock jumps without timers
            // having run.
            mock.timers.setTime(Date.now() + 120000);
            globalThis.document.visibilityState = 'hidden';
            globalThis.document.dispatchEvent(new Event('visibilitychange'));
            assert.equal(woke, 1);
            assert.ok(requests[0].signal.aborted);
        });

        test('connection change events are debounced and ignored while online', async () => {
            const { source } = makeSource();
            await openStream(source);
            source.handleEvent({ type: 'change' });
            source.handleEvent({ type: 'change' });
            mock.timers.tick(50);
            assert.ok(!requests[0].signal.aborted);

            globalThis.navigator.onLine = false;
            source.handleEvent({ type: 'change' });
            mock.timers.tick(49);
            assert.ok(!requests[0].signal.aborted);
            mock.timers.tick(1);
            assert.ok(requests[0].signal.aborted);
        });

        test('stops listening once closed', async () => {
            const { source } = makeSource();
            source.open();
            requests[0].fail();
            await settle();
            source.close();
            globalThis.self.dispatchEvent(new Event('online'));
            assert.equal(requests.length, 1);
        });
    });
});
