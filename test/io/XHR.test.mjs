import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import { FakeXMLHttpRequest, resetXHR, XHR } from './helpers.mjs';
import { Obj } from '../../source/foundation/Object.js';

// An io object that records every event fired on it, with its payload.
function makeIO() {
    const events = [];
    const io = new Obj({
        fire(type, event) {
            events.push({ type, event });
            return this;
        },
    });
    return { io, events, types: () => events.map((e) => e.type) };
}

describe('XHR', () => {
    beforeEach(resetXHR);

    test('opens an async request with the given method, URL and options', () => {
        const xhr = new XHR();
        xhr.send('POST', '/api', 'body', { 'X-Test': '1' }, true, 'json');
        const native = FakeXMLHttpRequest.last;
        assert.equal(native.method, 'POST');
        assert.equal(native.url, '/api');
        assert.equal(native.isAsync, true);
        assert.equal(native.withCredentials, true);
        assert.equal(native.responseType, 'json');
        assert.deepEqual(native.requestHeaders, { 'X-Test': '1' });
        assert.equal(native.body, 'body');
        assert.equal(xhr.isRunning(), true);
    });

    test('defaults withCredentials off and responseType to text', () => {
        new XHR().send('GET', '/');
        const native = FakeXMLHttpRequest.last;
        assert.equal(native.withCredentials, false);
        assert.equal(native.responseType, '');
    });

    test('lets the browser set Content-type for FormData bodies', () => {
        const headers = { 'Content-type': 'multipart/form-data', 'X-A': 'b' };
        new XHR().send('POST', '/', new FormData(), headers);
        assert.deepEqual(FakeXMLHttpRequest.last.requestHeaders, {
            'X-A': 'b',
        });

        new XHR().send('POST', '/', 'text', headers);
        assert.equal(
            FakeXMLHttpRequest.last.requestHeaders['Content-type'],
            'multipart/form-data',
        );
    });

    test('registers an upload progress listener only for non-GET requests', () => {
        new XHR().send('GET', '/');
        assert.equal(FakeXMLHttpRequest.last.upload.listeners.length, 0);
        assert.equal(FakeXMLHttpRequest.last.listeners.length, 1);

        new XHR().send('PUT', '/');
        assert.equal(FakeXMLHttpRequest.last.upload.listeners.length, 1);
    });

    test('fires io:begin, io:loading, then io:success and io:end on a 2xx', () => {
        const { io, events, types } = makeIO();
        const xhr = new XHR(io);
        xhr.send('GET', '/');
        const native = FakeXMLHttpRequest.last;

        native.setReadyState(2); // Headers received: ignored.
        native.startLoading();
        assert.equal(io.get('uploadProgress'), 100);
        native.respond(
            204,
            'ok',
            'Content-Type: text/plain\r\nX-Request-ID: abc\r\n',
        );

        assert.deepEqual(types(), [
            'io:begin',
            'io:loading',
            'io:success',
            'io:end',
        ]);
        const success = events[2].event;
        assert.equal(success.status, 204);
        assert.equal(success.data, 'ok');
        assert.deepEqual(success.headers, {
            'content-type': 'text/plain',
            'x-request-id': 'abc',
        });
        assert.equal(io.get('status'), 204);
        assert.equal(io.get('progress'), 100);
        assert.equal(io.get('response'), 'ok');
        assert.equal(xhr.isRunning(), false);
        assert.equal(xhr.getStatus(), 204);
        // Listeners are removed once complete.
        assert.equal(native.listeners.length, 0);
    });

    test('fires io:failure for a non-2xx status', () => {
        const { io, events, types } = makeIO();
        new XHR(io).send('GET', '/');
        FakeXMLHttpRequest.last.respond(503, 'busy');
        assert.deepEqual(types(), ['io:begin', 'io:failure', 'io:end']);
        assert.equal(events[1].event.status, 503);
        assert.equal(events[1].event.data, 'busy');
    });

    test('parses response headers robustly', () => {
        const { io, events } = makeIO();
        new XHR(io).send('GET', '/');
        FakeXMLHttpRequest.last.respond(
            200,
            '',
            // Mixed case, extra spaces, a colon in the value, an empty value
            // and no trailing newline.
            'Content-TYPE:   text/html  \r\n' +
                'Location: https://example.com:8080/x\r\n' +
                'X-Empty:\r\n' +
                'Etag: "v1"',
        );
        assert.deepEqual(events[1].event.headers, {
            'content-type': 'text/html',
            'location': 'https://example.com:8080/x',
            'x-empty': '',
            'etag': '"v1"',
        });
    });

    test('reports progress capped at 99% until complete', () => {
        const { io, events } = makeIO();
        new XHR(io).send('POST', '/');
        const native = FakeXMLHttpRequest.last;

        native.progress(50, 200, true);
        assert.equal(io.get('uploadProgress'), 25);
        native.progress(250, 200);
        assert.equal(io.get('progress'), 99);
        assert.deepEqual(
            events.slice(1).map((e) => e.type),
            ['io:uploadProgress', 'io:progress'],
        );
    });

    test('abort stops the request and fires io:abort then io:end', () => {
        const { io, types } = makeIO();
        const xhr = new XHR(io);
        xhr.send('GET', '/');
        const native = FakeXMLHttpRequest.last;
        xhr.abort();
        assert.equal(native.aborted, true);
        assert.equal(xhr.isRunning(), false);
        assert.deepEqual(types(), ['io:begin', 'io:abort', 'io:end']);

        // A late response from the aborted request is ignored.
        native.respond(200, 'late');
        assert.deepEqual(types(), ['io:begin', 'io:abort', 'io:end']);
        // Aborting again is a no-op.
        xhr.abort();
        assert.equal(types().length, 3);
    });

    test('sending again while running aborts the previous request', () => {
        const { io, types } = makeIO();
        const xhr = new XHR(io);
        xhr.send('GET', '/one');
        const first = FakeXMLHttpRequest.last;
        xhr.send('GET', '/two');
        assert.equal(first.aborted, true);
        assert.equal(FakeXMLHttpRequest.last.url, '/two');
        assert.deepEqual(types(), [
            'io:begin',
            'io:abort',
            'io:end',
            'io:begin',
        ]);
    });

    test('a send that throws is treated as an abort', () => {
        const { io, types } = makeIO();
        const xhr = new XHR(io);
        FakeXMLHttpRequest.throwOnSend = true;
        xhr.send('GET', '/');
        assert.equal(xhr.isRunning(), false);
        assert.deepEqual(types(), ['io:begin', 'io:abort', 'io:end']);
    });

    test('getHeader and getResponse read from the native request', () => {
        const xhr = new XHR();
        xhr.send('GET', '/');
        FakeXMLHttpRequest.last.respond(200, { a: 1 }, 'X-Thing: yes');
        assert.equal(xhr.getHeader('X-Thing'), 'yes');
        assert.equal(xhr.getHeader('Missing'), '');
        assert.deepEqual(xhr.getResponse(), { a: 1 });
    });

    test('getHeader and getResponse swallow errors from the native request', () => {
        const xhr = new XHR();
        xhr.xhr = {
            getResponseHeader() {
                throw new Error('InvalidStateError');
            },
            get response() {
                throw new Error('InvalidStateError');
            },
        };
        assert.equal(xhr.getHeader('X'), '');
        assert.equal(xhr.getResponse(), null);
    });

    test('works with no io object', () => {
        const xhr = new XHR();
        xhr.send('GET', '/');
        FakeXMLHttpRequest.last.startLoading();
        FakeXMLHttpRequest.last.respond(200, 'ok');
        assert.equal(xhr.getStatus(), 200);
        assert.equal(xhr.isRunning(), false);
    });
});
