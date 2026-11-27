import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

import { fakeIDB, settle } from './helpers.mjs';

const { CacheManager } = await import('../../source/offline/CacheManager.js');

const DB_NAME = 'CacheExpiration';
const T0 = Date.UTC(2026, 0, 1);

// --- The Cache API, in memory ---

const cacheStorage = new Map();
let failNextPutWith = null;
const openCache = (name) => {
    if (!cacheStorage.has(name)) {
        cacheStorage.set(name, new Map());
    }
    const entries = cacheStorage.get(name);
    return {
        async match(url) {
            return entries.get(url)?.clone();
        },
        async put(url, response) {
            if (failNextPutWith) {
                const error = failNextPutWith;
                failNextPutWith = null;
                throw error;
            }
            entries.set(url, response);
        },
        async delete(url) {
            return entries.delete(url);
        },
    };
};
globalThis.caches = {
    open: async (name) => openCache(name),
    delete: async (name) => cacheStorage.delete(name),
};
const cachedUrls = (name) => [...(cacheStorage.get(name)?.keys() ?? [])];

// --- The network ---

// A service worker resolves a relative Request referrer against its own URL;
// Node has no base URL so would throw instead.
const NodeRequest = globalThis.Request;
const SW_URL = 'https://example.com/sw.js';
globalThis.Request = class Request extends NodeRequest {
    constructor(input, init) {
        if (init?.referrer) {
            init = { ...init, referrer: new URL(init.referrer, SW_URL).href };
        }
        super(input, init);
    }
};

let fetched = [];
let respond = null;
globalThis.fetch = async (request) => {
    fetched.push(request);
    return respond(request);
};
const ok = (body = 'xxxx') =>
    new Response(body, {
        status: 200,
        headers: { 'Content-Length': String(body.length) },
    });

// --- Tracking data in IndexedDB ---

const tracked = (cacheName) => {
    const records = fakeIDB.dump(DB_NAME, cacheName);
    const meta = records.get('');
    records.delete('');
    return { meta, entries: Object.fromEntries(records) };
};

const request = (url, headers) =>
    new Request(url, headers ? { headers } : undefined);

// Runs the background update a cache use or insert schedules a second later.
const runScheduledUpdate = async () => {
    await settle();
    mock.timers.tick(1000);
    await settle();
    mock.timers.tick(1000);
    await settle();
};

describe('CacheManager', () => {
    beforeEach(() => {
        mock.timers.enable({ apis: ['setTimeout', 'Date'], now: T0 });
        fakeIDB.wipe(DB_NAME);
        cacheStorage.clear();
        fetched = [];
        respond = () => ok();
        failNextPutWith = null;
        delete globalThis.navigator.storage;
    });
    // Caching runs on after getIn returns; let it finish before the next test
    // clears the stores.
    afterEach(async () => {
        await settle();
        mock.timers.reset();
    });

    describe('without rules for the cache', () => {
        test('serves hits from the cache and passes misses to the network', async () => {
            const manager = new CacheManager({});
            await openCache('static').put(
                'https://example.com/app.js',
                new Response('cached'),
            );

            const hit = await manager.getIn(
                'static',
                request('https://example.com/app.js'),
            );
            assert.equal(await hit.text(), 'cached');
            assert.equal(fetched.length, 0);

            respond = () => new Response('fresh');
            const miss = await manager.getIn(
                'static',
                request('https://example.com/other.js'),
            );
            assert.equal(await miss.text(), 'fresh');
            assert.equal(fetched.length, 1);
            await settle();
            assert.deepEqual(cachedUrls('static'), [
                'https://example.com/app.js',
            ]);
        });
    });

    describe('with rules', () => {
        const rules = () => ({ images: { maxNumber: 100 } });

        test('fetches and caches a miss, tracking its size', async () => {
            const manager = new CacheManager(rules());
            respond = () => ok('123456');
            const response = await manager.getIn(
                'images',
                request('https://example.com/a.png?access_token=secret'),
            );
            assert.equal(await response.text(), '123456');
            await settle();

            assert.deepEqual(cachedUrls('images'), [
                'https://example.com/a.png',
            ]);
            const { meta, entries } = tracked('images');
            assert.deepEqual(meta, {
                url: '',
                created: 1,
                lastAccess: Infinity,
                size: 6,
                noExpire: true,
            });
            assert.deepEqual(entries, {
                'https://example.com/a.png': {
                    url: 'https://example.com/a.png',
                    created: T0,
                    lastAccess: T0,
                    size: 6,
                    noExpire: false,
                },
            });
        });

        test('serves later requests from the cache whatever their access token', async () => {
            const manager = new CacheManager(rules());
            await manager.getIn(
                'images',
                request('https://example.com/a.png?access_token=one'),
            );
            await settle();
            const response = await manager.getIn(
                'images',
                request('https://example.com/a.png?access_token=two'),
            );
            assert.equal(await response.text(), 'xxxx');
            assert.equal(fetched.length, 1);
        });

        test('makes a CORS request with only safelisted headers', async () => {
            const manager = new CacheManager(rules());
            await manager.getIn(
                'images',
                request('https://example.com/v.mp4', {
                    'Accept': 'video/*',
                    'Range': 'bytes=0-',
                    'Prefer': 'safe',
                    'Accept-Language': 'x'.repeat(200),
                }),
            );
            const [sent] = fetched;
            assert.equal(sent.mode, 'cors');
            assert.deepEqual(Object.fromEntries(sent.headers), {
                accept: 'video/*',
                range: 'bytes=0-',
            });
        });

        test(
            'sends no referrer',
            {
                todo: "the rebuilt Request passes 'no-referrer' as the referrer URL rather than the referrerPolicy, so a browser sends <sw origin>/no-referrer as the Referer",
            },
            async () => {
                const manager = new CacheManager(rules());
                await manager.getIn(
                    'images',
                    request('https://example.com/a.png'),
                );
                const [sent] = fetched;
                assert.ok(
                    sent.referrer === '' ||
                        sent.referrerPolicy === 'no-referrer',
                    `referrer ${sent.referrer}, policy ${sent.referrerPolicy}`,
                );
            },
        );

        test('drops a Range header that is not a single open range', async () => {
            const manager = new CacheManager(rules());
            await manager.getIn(
                'images',
                request('https://example.com/v.mp4', {
                    Range: 'bytes=0-1,4-5',
                }),
            );
            assert.equal(fetched[0].headers.has('Range'), false);
        });

        test('caches a download without the flag, serving hits as attachments', async () => {
            const manager = new CacheManager(rules());
            const url = 'https://example.com/a.pdf?download=1';
            await manager.getIn('images', request(url));
            assert.equal(fetched[0].url, 'https://example.com/a.pdf');
            await settle();
            assert.deepEqual(cachedUrls('images'), [
                'https://example.com/a.pdf',
            ]);

            const hit = await manager.getIn('images', request(url));
            assert.equal(hit.headers.get('Content-Disposition'), 'attachment');
            assert.equal(fetched.length, 1);
        });

        test(
            'serves a download fetched from the network as an attachment',
            {
                todo: 'fetchAndCacheIn passes the rebuilt request, whose URL has had download=1 stripped, to processResponse, so only cache hits get Content-Disposition',
            },
            async () => {
                const manager = new CacheManager(rules());
                const response = await manager.getIn(
                    'images',
                    request('https://example.com/a.pdf?download=1'),
                );
                assert.equal(
                    response.headers.get('Content-Disposition'),
                    'attachment',
                );
            },
        );

        test('caches by path alone with ignoreSearch', async () => {
            const manager = new CacheManager({
                fonts: { ignoreSearch: true },
            });
            await manager.getIn(
                'fonts',
                request('https://example.com/f.woff2?v=1'),
            );
            assert.equal(fetched[0].url, 'https://example.com/f.woff2');
            await settle();
            await manager.getIn(
                'fonts',
                request('https://example.com/f.woff2?v=2'),
            );
            assert.equal(fetched.length, 1);
        });

        test('does not cache an unsuccessful response', async () => {
            const manager = new CacheManager(rules());
            respond = () => new Response('nope', { status: 404 });
            const response = await manager.getIn(
                'images',
                request('https://example.com/gone.png'),
            );
            assert.equal(response.status, 404);
            await settle();
            assert.deepEqual(cachedUrls('images'), []);
        });

        test('recaching a URL replaces its size without counting it twice', async () => {
            const manager = new CacheManager(rules());
            const url = 'https://example.com/a.png';
            await manager.setIn('images', url, ok('1234'), true);
            await manager.setIn('images', url, ok('12345678'));
            const { meta, entries } = tracked('images');
            assert.equal(meta.created, 1);
            assert.equal(meta.size, 8);
            assert.equal(entries[url].noExpire, true, 'kept from before');
        });
    });

    describe('access tracking', () => {
        test('a cache hit updates the last access time a second later', async () => {
            const manager = new CacheManager({ images: {} });
            const url = 'https://example.com/a.png';
            await manager.setIn('images', url, ok());
            mock.timers.tick(5000);
            await manager.getIn('images', request(url));
            await runScheduledUpdate();
            assert.equal(tracked('images').entries[url].lastAccess, T0 + 6000);
        });

        test('a hit on an entry older than refetchIfOlderThan refetches it', async () => {
            const manager = new CacheManager({
                images: { refetchIfOlderThan: 10 },
            });
            const url = 'https://example.com/a.png';
            await manager.setIn('images', url, ok('old'));
            mock.timers.tick(20_000);
            respond = () => ok('new!');
            const response = await manager.getIn('images', request(url));
            assert.equal(await response.text(), 'old');
            await runScheduledUpdate();
            assert.deepEqual(
                fetched.map((sent) => sent.url),
                [url],
            );
            assert.equal(
                await (await openCache('images').match(url)).text(),
                'new!',
            );
            assert.equal(tracked('images').entries[url].size, 4);
        });

        test('a refetch that finds the resource gone removes it', async () => {
            const manager = new CacheManager({
                images: { refetchIfOlderThan: 10 },
            });
            const url = 'https://example.com/a.png';
            await manager.setIn('images', url, ok());
            mock.timers.tick(20_000);
            respond = () => new Response('', { status: 404 });
            await manager.getIn('images', request(url));
            await runScheduledUpdate();
            assert.deepEqual(cachedUrls('images'), []);
            const { meta, entries } = tracked('images');
            assert.deepEqual(entries, {});
            assert.equal(meta.created, 0);
            assert.equal(meta.size, 0);
        });
    });

    describe('expiry', () => {
        // Caches each URL a second apart, so they have distinct access times.
        const cacheEach = async (manager, cacheName, urls, body) => {
            for (const url of urls) {
                await manager.setIn(cacheName, url, ok(body));
                mock.timers.tick(1000);
            }
        };

        test('removes the least recently used beyond maxNumber', async () => {
            const manager = new CacheManager({ images: { maxNumber: 2 } });
            await cacheEach(manager, 'images', ['a', 'b', 'c']);
            await runScheduledUpdate();
            assert.deepEqual(cachedUrls('images').sort(), ['b', 'c']);
            const { meta, entries } = tracked('images');
            assert.deepEqual(Object.keys(entries).sort(), ['b', 'c']);
            assert.equal(meta.created, 2);
            assert.equal(meta.size, 8);
        });

        test('removes entries not used within maxLastAccess', async () => {
            const manager = new CacheManager({ images: { maxLastAccess: 60 } });
            await cacheEach(manager, 'images', ['a', 'b']);
            // The update runs at T0+61s, so only a is over a minute old
            mock.timers.tick(58_000);
            await manager.setIn('images', 'c', ok());
            await runScheduledUpdate();
            assert.deepEqual(cachedUrls('images').sort(), ['b', 'c']);
        });

        test('removes the least recently used until within maxSize', async () => {
            const manager = new CacheManager({ images: { maxSize: 10 } });
            await cacheEach(manager, 'images', ['a', 'b', 'c'], '12345');
            await runScheduledUpdate();
            assert.deepEqual(cachedUrls('images').sort(), ['b', 'c']);
            assert.equal(tracked('images').meta.size, 10);
        });

        test('keeps entries marked noExpire', async () => {
            const manager = new CacheManager({ images: { maxLastAccess: 60 } });
            await cacheEach(manager, 'images', ['a', 'b']);
            await manager.setNoExpire('images', ['a', 'missing'], true);
            mock.timers.tick(120_000);
            await manager.setIn('images', 'c', ok());
            await runScheduledUpdate();
            assert.deepEqual(cachedUrls('images').sort(), ['a', 'c']);
        });

        test('expires an entry marked unwanted first', async () => {
            const manager = new CacheManager({ images: { maxNumber: 2 } });
            await cacheEach(manager, 'images', ['a', 'b']);
            await manager.setNoExpire('images', ['b'], false, true);
            assert.equal(tracked('images').entries.b.lastAccess, 0);
            await manager.setIn('images', 'c', ok());
            await runScheduledUpdate();
            assert.deepEqual(cachedUrls('images').sort(), ['a', 'c']);
        });

        test('does not remove an entry recached while expiring', async () => {
            const manager = new CacheManager({ images: { maxNumber: 1 } });
            await cacheEach(manager, 'images', ['a', 'b']);
            // a is due to go, but is used again before the removal commits
            const removal = manager.removeExpiredIn('images');
            await manager.setIn('images', 'a', ok());
            await removal;
            await settle();
            const { meta, entries } = tracked('images');
            assert.ok(entries.a, 'still tracked');
            assert.equal(meta.created, 2);
        });
    });

    describe('running out of storage', () => {
        const estimate = (quota, usage) => {
            globalThis.navigator.storage = {
                estimate: async () => ({ quota, usage }),
            };
        };

        test('a quota error on caching shrinks maxSize to the space available', async () => {
            const rules = { images: { maxSize: 1_000_000_000 } };
            const manager = new CacheManager(rules);
            estimate(1_000_000_000, 900_000_000);
            failNextPutWith = new DOMException('Full', 'QuotaExceededError');
            await manager.setIn('images', 'a', ok());
            // 100MB free plus the 4 bytes tracked, less 10MB headroom
            assert.equal(rules.images.maxSize, 90_000_004);
        });

        test('adjustMaxSize leaves headroom in proportion to the space', async () => {
            const cases = [
                // [available, maxSize before, maxSize after]
                [700_000_000, 2_000_000_000, 600_000_000],
                [100_000_000, 1_000_000_000, 90_000_000],
                [20_000_000, 1_000_000_000, 10_000_000],
                // Enough space already: unchanged
                [950_000_000, 1_000_000_000, 1_000_000_000],
            ];
            for (const [available, before, after] of cases) {
                const rules = { images: { maxSize: before } };
                const manager = new CacheManager(rules);
                estimate(5_000_000_000, 5_000_000_000 - available);
                await manager.adjustMaxSize('images', 0);
                assert.equal(rules.images.maxSize, after, `${available}`);
            }
        });

        test('adjustMaxSize does nothing without a storage estimate', async () => {
            const rules = { images: { maxSize: 1000 } };
            await new CacheManager(rules).adjustMaxSize('images', 0);
            assert.equal(rules.images.maxSize, 1000);
        });
    });

    test('upgrading from an older database version starts each cache afresh', async () => {
        await new Promise((resolve) => {
            const open = fakeIDB.open(DB_NAME, 2);
            open.onupgradeneeded = () => {
                open.result.createObjectStore('images', { keyPath: 'url' });
            };
            open.onsuccess = () => {
                open.result.close();
                resolve();
            };
        });
        await openCache('images').put('old', new Response('stale'));

        const manager = new CacheManager({ images: {} });
        await manager.setIn('images', 'new', ok());
        assert.deepEqual(cachedUrls('images'), ['new']);
        assert.deepEqual(Object.keys(tracked('images').entries), ['new']);
    });
});
