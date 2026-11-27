import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import './helpers.mjs';

const { EventSourceProxy } =
    await import('../../source/offline/EventSourceProxy.js');

const decoder = new TextDecoder();

// The proxy's EventSource would fetch from the network; record its
// open/close calls instead. Events are delivered through its onevent.
const makeProxy = () => {
    const proxy = new EventSourceProxy('https://example.com/events');
    const log = [];
    proxy.eventSource.open = () => log.push('open');
    proxy.eventSource.close = () => log.push('close');
    const emit = (event) => proxy.eventSource.onevent(event);
    return { proxy, log, emit };
};

// A stand-in for a ReadableStream's controller, collecting chunks as text.
const makeSink = () => {
    const chunks = [];
    return {
        chunks,
        enqueue(chunk) {
            chunks.push(decoder.decode(chunk));
        },
    };
};

describe('EventSourceProxy', () => {
    test('passes the URL to its event source', () => {
        const { proxy } = makeProxy();
        assert.equal(proxy.eventSource.url, 'https://example.com/events');
    });

    test('connects for the first stream and disconnects after the last', () => {
        const { proxy, log } = makeProxy();
        const a = {};
        const b = {};
        proxy.register(a, makeSink());
        proxy.register(b, makeSink());
        assert.deepEqual(log, ['open']);
        proxy.deregister(a);
        assert.deepEqual(log, ['open']);
        proxy.deregister(b);
        assert.deepEqual(log, ['open', 'close']);
    });

    test('sends a comment at once so the response starts', () => {
        const { proxy } = makeProxy();
        const sink = makeSink();
        proxy.register({}, sink);
        assert.deepEqual(sink.chunks, [':\n']);
    });

    test('re-encodes each event in event stream format to every stream', () => {
        const { proxy, emit } = makeProxy();
        const a = makeSink();
        const b = makeSink();
        proxy.register({}, a);
        proxy.register({}, b);
        emit({ type: 'message', data: 'hello', lastEventId: '' });
        emit({ type: 'state', data: 'line 1\nline 2', lastEventId: '7' });
        emit({ type: 'ping', data: '', lastEventId: '' });
        const expected = [
            ':\n',
            'data:hello\n\n',
            'event:state\nid:7\ndata:line 1\ndata:line 2\n\n',
            'event:ping\n\n',
        ];
        assert.deepEqual(a.chunks, expected);
        assert.deepEqual(b.chunks, expected);
    });

    test('replays the last event with an id to a stream that missed it', () => {
        const { proxy, emit } = makeProxy();
        proxy.register({}, makeSink());
        emit({ type: 'state', data: 'v1', lastEventId: '1' });
        emit({ type: 'state', data: 'v2', lastEventId: '2' });
        emit({ type: 'message', data: 'no id', lastEventId: '' });

        const behind = makeSink();
        proxy.register({}, behind, '1');
        assert.deepEqual(behind.chunks, ['event:state\nid:2\ndata:v2\n\n']);

        const upToDate = makeSink();
        proxy.register({}, upToDate, '2');
        assert.deepEqual(upToDate.chunks, [':\n']);
    });

    test('stops sending to a deregistered stream', () => {
        const { proxy, emit } = makeProxy();
        const stream = {};
        const sink = makeSink();
        proxy.register(stream, sink);
        proxy.register({}, makeSink());
        proxy.deregister(stream);
        emit({ type: 'message', data: 'x', lastEventId: '' });
        assert.deepEqual(sink.chunks, [':\n']);
    });

    describe('getResponseStream', () => {
        const makeRequest = (headers = {}) => {
            const abortController = new AbortController();
            const request = new Request('https://example.com/events', {
                headers,
                signal: abortController.signal,
            });
            return { request, abortController };
        };

        test('responds with an event stream fed by the proxy', async () => {
            const { proxy, emit, log } = makeProxy();
            const { request } = makeRequest();
            const response = proxy.getResponseStream(request);
            assert.equal(response.status, 200);
            assert.equal(
                response.headers.get('Content-Type'),
                'text/event-stream',
            );
            assert.equal(
                response.headers.get('Cache-Control'),
                'max-age=0, no-store',
            );
            assert.deepEqual(log, ['open']);

            const reader = response.body.getReader();
            emit({ type: 'message', data: 'hi', lastEventId: '' });
            const first = await reader.read();
            const second = await reader.read();
            assert.equal(decoder.decode(first.value), ':\n');
            assert.equal(decoder.decode(second.value), 'data:hi\n\n');

            await reader.cancel();
            assert.deepEqual(log, ['open', 'close']);
        });

        test('replays from the request Last-Event-ID', async () => {
            const { proxy, emit } = makeProxy();
            proxy.register({}, makeSink());
            emit({ type: 'state', data: 'v5', lastEventId: '5' });
            const { request } = makeRequest({ 'Last-Event-ID': '4' });
            const reader = proxy.getResponseStream(request).body.getReader();
            const { value } = await reader.read();
            assert.equal(
                decoder.decode(value),
                'event:state\nid:5\ndata:v5\n\n',
            );
            await reader.cancel();
        });

        test('stops when the request is aborted', async () => {
            const { proxy, log } = makeProxy();
            const { request, abortController } = makeRequest();
            proxy.getResponseStream(request);
            abortController.abort();
            await new Promise((resolve) => {
                setImmediate(resolve);
            });
            assert.deepEqual(log, ['open', 'close']);
            assert.equal(proxy.streams.size, 0);
        });
    });
});
