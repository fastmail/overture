import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, mock, test } from 'node:test';

import { FakeXMLHttpRequest, HttpRequest, resetXHR } from './helpers.mjs';

// Records the io:* events fired on a request, in order.
function recordEvents(request) {
    const events = [];
    for (const type of [
        'io:begin',
        'io:loading',
        'io:progress',
        'io:success',
        'io:failure',
        'io:abort',
        'io:timeout',
        'io:end',
    ]) {
        request.on(type, (event) => events.push({ type, event }));
    }
    return { events, types: () => events.map((e) => e.type) };
}

describe('HttpRequest', () => {
    // Timeouts go through the RunLoop's timer heap, which is driven by
    // setTimeout and Date.now; mock both for the whole file so time only
    // moves forward.
    before(() =>
        mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e6 }),
    );
    after(() => mock.timers.reset());
    beforeEach(resetXHR);

    describe('send', () => {
        test('defaults to a GET asking for JSON', () => {
            new HttpRequest({ url: '/api' }).send();
            const native = FakeXMLHttpRequest.last;
            assert.equal(native.method, 'GET');
            assert.equal(native.url, '/api');
            assert.equal(native.body, null);
            assert.equal(native.requestHeaders.Accept, 'application/json, */*');
        });

        test('upper-cases the method and passes through the options', () => {
            new HttpRequest({
                method: 'put',
                url: '/x',
                data: 'payload',
                withCredentials: true,
                responseType: 'arraybuffer',
            }).send();
            const native = FakeXMLHttpRequest.last;
            assert.equal(native.method, 'PUT');
            assert.equal(native.body, 'payload');
            assert.equal(native.withCredentials, true);
            assert.equal(native.responseType, 'arraybuffer');
        });

        test('appends GET data to the query string', () => {
            new HttpRequest({ url: '/search', data: 'q=a' }).send();
            assert.equal(FakeXMLHttpRequest.last.url, '/search?q=a');
            assert.equal(FakeXMLHttpRequest.last.body, null);

            new HttpRequest({ url: '/search?x=1', data: 'q=a' }).send();
            assert.equal(FakeXMLHttpRequest.last.url, '/search?x=1&q=a');
        });

        test('marks string POST bodies as UTF-8', () => {
            new HttpRequest({
                method: 'POST',
                data: '{}',
                headers: { 'Content-type': 'application/json' },
            }).send();
            assert.equal(
                FakeXMLHttpRequest.last.requestHeaders['Content-type'],
                'application/json;charset=utf-8',
            );
        });

        test('leaves an explicit charset, and non-string bodies, alone', () => {
            new HttpRequest({
                method: 'POST',
                data: 'a=b',
                headers: { 'Content-type': 'text/plain; charset=latin1' },
            }).send();
            assert.equal(
                FakeXMLHttpRequest.last.requestHeaders['Content-type'],
                'text/plain; charset=latin1',
            );

            new HttpRequest({
                method: 'POST',
                data: new Blob(['x']),
                headers: { 'Content-type': 'application/octet-stream' },
            }).send();
            assert.equal(
                FakeXMLHttpRequest.last.requestHeaders['Content-type'],
                'application/octet-stream',
            );
        });

        test('waits for promised data before sending', async () => {
            let resolveData;
            const request = new HttpRequest({
                method: 'POST',
                data: new Promise((resolve) => {
                    resolveData = resolve;
                }),
            });
            request.send();
            assert.equal(FakeXMLHttpRequest.instances.length, 0);
            resolveData('late body');
            await Promise.resolve();
            await Promise.resolve();
            assert.equal(FakeXMLHttpRequest.last.body, 'late body');
            assert.equal(request.get('data'), 'late body');
        });
    });

    describe('responses', () => {
        test('a 2xx fires io:success and records the response on the request', () => {
            const request = new HttpRequest({ url: '/' });
            const { events, types } = recordEvents(request);
            request.send();
            FakeXMLHttpRequest.last.respond(200, '{"ok":true}', 'ETag: "1"');

            assert.deepEqual(types(), ['io:begin', 'io:success', 'io:end']);
            assert.equal(events[1].event.data, '{"ok":true}');
            assert.equal(events[1].event.target, request);
            assert.equal(request.get('status'), 200);
            assert.equal(request.get('response'), '{"ok":true}');
            assert.deepEqual(request.get('responseHeaders'), { etag: '"1"' });
        });

        test('a non-2xx fires io:failure', () => {
            const request = new HttpRequest({ url: '/' });
            const { types } = recordEvents(request);
            request.send();
            FakeXMLHttpRequest.last.respond(404, 'nope');
            assert.deepEqual(types(), ['io:begin', 'io:failure', 'io:end']);
            assert.equal(request.get('status'), 404);
        });

        test('events bubble to the nextEventTarget', () => {
            const parent = new HttpRequest();
            const { types } = recordEvents(parent);
            const request = new HttpRequest({
                url: '/',
                nextEventTarget: parent,
            });
            request.send();
            FakeXMLHttpRequest.last.respond(200);
            assert.deepEqual(types(), ['io:begin', 'io:success', 'io:end']);
        });

        test('abort cancels an in-flight request', () => {
            const request = new HttpRequest({ url: '/' });
            const { types } = recordEvents(request);
            request.send();
            request.abort();
            assert.equal(FakeXMLHttpRequest.last.aborted, true);
            assert.deepEqual(types(), ['io:begin', 'io:abort', 'io:end']);
        });

        test('abort after completion does nothing', () => {
            const request = new HttpRequest({ url: '/' });
            const { types } = recordEvents(request);
            request.send();
            FakeXMLHttpRequest.last.respond(200);
            request.abort();
            assert.equal(FakeXMLHttpRequest.last.aborted, false);
            assert.deepEqual(types(), ['io:begin', 'io:success', 'io:end']);
        });
    });

    describe('timeout', () => {
        test('times out and aborts when there is no activity', () => {
            const request = new HttpRequest({ url: '/', timeout: 1000 });
            const { types } = recordEvents(request);
            request.send();

            mock.timers.tick(999);
            assert.deepEqual(types(), ['io:begin']);
            mock.timers.tick(1);
            assert.deepEqual(types(), [
                'io:begin',
                'io:timeout',
                'io:abort',
                'io:end',
            ]);
            assert.equal(FakeXMLHttpRequest.last.aborted, true);
        });

        test('activity pushes the timeout back', () => {
            const request = new HttpRequest({ url: '/', timeout: 1000 });
            const { types } = recordEvents(request);
            request.send();

            mock.timers.tick(800);
            FakeXMLHttpRequest.last.progress(10, 100);
            mock.timers.tick(800);
            assert.ok(!types().includes('io:timeout'), 'not yet timed out');
            mock.timers.tick(200);
            assert.ok(types().includes('io:timeout'));
        });

        test('a completed request does not time out', () => {
            const request = new HttpRequest({ url: '/', timeout: 1000 });
            const { types } = recordEvents(request);
            request.send();
            mock.timers.tick(500);
            FakeXMLHttpRequest.last.respond(200);
            mock.timers.tick(5000);
            assert.deepEqual(types(), ['io:begin', 'io:success', 'io:end']);
        });

        test('a zero timeout never times out', () => {
            const request = new HttpRequest({ url: '/' });
            const { types } = recordEvents(request);
            request.send();
            mock.timers.tick(10 * 60 * 1000);
            assert.deepEqual(types(), ['io:begin']);
            request.abort();
        });
    });
});
