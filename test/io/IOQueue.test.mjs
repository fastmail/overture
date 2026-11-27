import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import {
    ABORT,
    FakeXMLHttpRequest,
    HttpRequest,
    IGNORE,
    IOQueue,
    QUEUE,
    resetXHR,
} from './helpers.mjs';

// The native XHR created for each URL, so tests can answer by name.
const nativeFor = (url) =>
    FakeXMLHttpRequest.instances.find((xhr) => xhr.url === url);
const sentUrls = () => FakeXMLHttpRequest.instances.map((xhr) => xhr.url);

describe('IOQueue', () => {
    beforeEach(resetXHR);

    test('sends immediately while under maxConnections', () => {
        const queue = new IOQueue({ maxConnections: 2 });
        queue.send(new HttpRequest({ url: '/a' }));
        queue.send(new HttpRequest({ url: '/b' }));
        assert.deepEqual(sentUrls(), ['/a', '/b']);
        assert.equal(queue.get('activeConnections'), 2);
    });

    test('QUEUE (the default) holds requests until a connection frees up', () => {
        const queue = new IOQueue();
        assert.equal(queue.get('link'), QUEUE);
        queue.send(new HttpRequest({ url: '/a' }));
        queue.send(new HttpRequest({ url: '/b' }));
        queue.send(new HttpRequest({ url: '/c' }));
        assert.deepEqual(sentUrls(), ['/a']);

        nativeFor('/a').respond(200);
        assert.deepEqual(sentUrls(), ['/a', '/b']);
        assert.equal(queue.get('activeConnections'), 1);

        // A failure frees the connection too.
        nativeFor('/b').respond(500);
        assert.deepEqual(sentUrls(), ['/a', '/b', '/c']);

        nativeFor('/c').respond(200);
        assert.equal(queue.get('activeConnections'), 0);
    });

    test('IGNORE drops requests made while at capacity', () => {
        const queue = new IOQueue({ link: IGNORE });
        queue.send(new HttpRequest({ url: '/a' }));
        queue.send(new HttpRequest({ url: '/b' }));
        nativeFor('/a').respond(200);
        assert.deepEqual(sentUrls(), ['/a']);
        assert.equal(queue.get('activeConnections'), 0);
    });

    test('ABORT cancels the most recent request in favour of the new one', () => {
        const queue = new IOQueue({ link: ABORT });
        const first = new HttpRequest({ url: '/a' });
        let firstAborted = false;
        first.on('io:abort', () => {
            firstAborted = true;
        });
        queue.send(first);
        queue.send(new HttpRequest({ url: '/b' }));

        assert.equal(firstAborted, true);
        assert.equal(nativeFor('/a').aborted, true);
        assert.deepEqual(sentUrls(), ['/a', '/b']);
        assert.equal(queue.get('activeConnections'), 1);
    });

    test('rejects an unknown link type', () => {
        const queue = new IOQueue({ link: 99 });
        queue.send(new HttpRequest({ url: '/a' }));
        assert.throws(
            () => queue.send(new HttpRequest({ url: '/b' })),
            /Invalid O.IOQueue link type/,
        );
    });

    test('abort removes a waiting request so it is never sent', () => {
        const queue = new IOQueue();
        const waiting = new HttpRequest({ url: '/b' });
        queue.send(new HttpRequest({ url: '/a' }));
        queue.send(waiting);
        queue.abort(waiting);
        nativeFor('/a').respond(200);
        assert.deepEqual(sentUrls(), ['/a']);
    });

    test('abort of a running request frees its connection for the next one', () => {
        const queue = new IOQueue();
        const running = new HttpRequest({ url: '/a' });
        queue.send(running);
        queue.send(new HttpRequest({ url: '/b' }));
        queue.abort(running);
        assert.equal(nativeFor('/a').aborted, true);
        assert.deepEqual(sentUrls(), ['/a', '/b']);
    });

    test('becomes the event target of requests only for their lifetime', () => {
        const queue = new IOQueue();
        const request = new HttpRequest({ url: '/a' });
        queue.send(request);
        assert.equal(request.get('nextEventTarget'), queue);
        nativeFor('/a').respond(200);
        assert.equal(request.get('nextEventTarget'), null);
    });

    test('keeps an existing event target, which must bubble io:end to it', () => {
        const queue = new IOQueue();
        const parent = new HttpRequest({ nextEventTarget: queue });
        const request = new HttpRequest({ url: '/a', nextEventTarget: parent });
        queue.send(request);
        queue.send(new HttpRequest({ url: '/b' }));
        assert.equal(request.get('nextEventTarget'), parent);
        nativeFor('/a').respond(200);
        assert.equal(request.get('nextEventTarget'), parent);
        assert.deepEqual(sentUrls(), ['/a', '/b']);
    });
});
