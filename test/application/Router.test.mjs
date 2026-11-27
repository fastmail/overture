import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { document, wait } from './helpers.mjs';

const { Router } = await import('../../source/application/Router.js');

const BASE = 'https://example.com/';

// The URL is updated in the run loop's "after" queue, which (like "render")
// waits for the next animation frame.
const nextFrame = () => wait(5);

/*
    A stand-in for the window a Router manages: its location, a history that
    records each push/replace (and updates the location as browsers do), and
    popstate dispatch for simulating back/forward.
*/
const makeWindow = (href = BASE) => {
    const url = new URL(href);
    const target = new EventTarget();
    const win = {
        location: { href, search: url.search },
        entries: [],
        history: {
            pushState(state, title, newHref) {
                win.entries.push(['push', newHref, title]);
                win.location.href = newHref;
            },
            replaceState(state, title, newHref) {
                win.entries.push(['replace', newHref, title]);
                win.location.href = newHref;
            },
        },
        addEventListener: target.addEventListener.bind(target),
        navigate(newHref) {
            win.location.href = newHref;
            target.dispatchEvent(new Event('popstate'));
        },
    };
    return win;
};

// Records each route handler call as [name, encodedState, query, ...groups].
const makeRoutes = (calls) => [
    {
        url: /^mail\/([^/]+)(?:\/(.*))?$/,
        handle(encodedState, query, folder, id) {
            calls.push([
                'mail',
                encodedState,
                query.toString(),
                folder,
                id,
                this,
            ]);
        },
    },
    {
        url: /^mail/,
        handle(encodedState) {
            calls.push(['mail-fallback', encodedState]);
        },
    },
    {
        url: /^$/,
        handle(encodedState, query) {
            calls.push(['home', encodedState, query.toString()]);
        },
    },
];

const makeRouter = (href, mixin = {}) => {
    const win = makeWindow(href);
    const calls = [];
    const router = new Router({ routes: makeRoutes(calls), ...mixin }, win);
    return { win, calls, router };
};

describe('Router routing', () => {
    test('routes the current URL on construction', () => {
        const { calls, router } = makeRouter(BASE + 'mail/inbox/m1');
        assert.deepEqual(calls, [
            ['mail', 'mail/inbox/m1', '', 'inbox', 'm1', router],
        ]);
        assert.equal(router.get('url'), BASE + 'mail/inbox/m1');
    });

    test('uses the first route that matches', () => {
        const { calls } = makeRouter(BASE + 'mail');
        assert.deepEqual(calls, [['mail-fallback', 'mail']]);
    });

    test('does nothing if no route matches', () => {
        const { calls } = makeRouter(BASE + 'settings');
        assert.deepEqual(calls, []);
    });

    test('passes the query string separately to the handler', () => {
        const { calls } = makeRouter(BASE + '?q=hello+world&x=1');
        assert.deepEqual(calls, [['home', '', 'q=hello+world&x=1']]);
    });

    test('throws if the URL is not under the base URL', () => {
        assert.throws(
            () => new Router({ routes: [] }, makeWindow('https://other.com/')),
            (error) => {
                assert.equal(error.message, 'Bad Router.baseUrl');
                assert.deepEqual(error.details, {
                    href: 'https://other.com/',
                    baseUrl: BASE,
                });
                return true;
            },
        );
    });

    test('routes relative to a custom base URL', () => {
        const calls = [];
        new Router(
            { baseUrl: BASE + 'app/', routes: makeRoutes(calls) },
            makeWindow(BASE + 'app/mail/sent'),
        );
        assert.equal(calls[0][3], 'sent');
    });

    test('reroutes when the user navigates back or forward', () => {
        const { win, calls, router } = makeRouter(BASE);
        win.navigate(BASE + 'mail/archive');
        assert.equal(router.get('url'), BASE + 'mail/archive');
        assert.deepEqual(calls.at(-1).slice(0, 4), [
            'mail',
            'mail/archive',
            '',
            'archive',
        ]);
    });

    test('reroutes when the routes change', () => {
        const { router } = makeRouter(BASE + 'settings');
        const seen = [];
        router.set('routes', [
            {
                url: /^settings$/,
                handle: (encodedState) => seen.push(encodedState),
            },
        ]);
        assert.deepEqual(seen, ['settings']);
    });

    test('restoreEncodedState accepts pre-parsed query params', () => {
        const { calls, router } = makeRouter(BASE);
        router.restoreEncodedState('mail/inbox', new URLSearchParams('page=2'));
        assert.deepEqual(calls.at(-1).slice(0, 4), [
            'mail',
            'mail/inbox',
            'page=2',
            'inbox',
        ]);
    });
});

describe('Router URL updates', () => {
    test('pushes a history entry when the encoded state changes', async () => {
        const { win, router } = makeRouter(BASE);
        router.set('title', 'Inbox');
        router.set('encodedState', 'mail/inbox');
        assert.deepEqual(win.entries, [], 'deferred to the next frame');
        await nextFrame();
        assert.deepEqual(win.entries, [['push', BASE + 'mail/inbox', 'Inbox']]);
        assert.equal(router.get('url'), BASE + 'mail/inbox');
    });

    test('replaces the history entry once when replaceState is set', async () => {
        const { win, router } = makeRouter(BASE);
        router.set('replaceState', true).set('encodedState', 'mail/inbox');
        await nextFrame();
        router.set('encodedState', 'mail/sent');
        await nextFrame();
        assert.deepEqual(
            win.entries.map(([kind, href]) => [kind, href]),
            [
                ['replace', BASE + 'mail/inbox'],
                ['push', BASE + 'mail/sent'],
            ],
        );
        assert.equal(router.get('replaceState'), false);
    });

    test('does not push if already at that URL, even with a hash', async () => {
        const { win, router } = makeRouter(BASE + 'mail/inbox#top');
        router.set('encodedState', 'mail/inbox');
        await nextFrame();
        assert.deepEqual(win.entries, []);
    });

    test('sets the document title from the title property', () => {
        const { router } = makeRouter(BASE);
        router.set('title', 'Compose');
        assert.equal(document.title, 'Compose');
    });
});

describe('Router global query parameters', () => {
    const knownGlobalQueryParams = { debug: 'debug', titleParam: 'title' };

    test('reads them from the query string into properties', () => {
        const { router } = makeRouter(BASE + '?debug=1&title=a+b%3Dc', {
            knownGlobalQueryParams,
        });
        assert.equal(router.get('debug'), '1');
        assert.equal(router.get('titleParam'), 'a b=c');
    });

    test('leaves absent parameters null and accepts empty values', () => {
        const { router } = makeRouter(BASE + '?title=', {
            knownGlobalQueryParams,
        });
        assert.equal(router.get('debug'), null);
        assert.equal(router.get('titleParam'), '');
    });

    test(
        'reads a value containing an unencoded "="',
        {
            todo: "init splits each query entry with split('=', 2), which drops everything after a second '='",
        },
        () => {
            const { router } = makeRouter(BASE + '?title=a=b', {
                knownGlobalQueryParams,
            });
            assert.equal(router.get('titleParam'), 'a=b');
        },
    );

    test('hides them from route handlers', () => {
        const { calls } = makeRouter(BASE + '?debug=1&q=x', {
            knownGlobalQueryParams,
        });
        assert.deepEqual(calls, [['home', '', 'q=x']]);
    });

    test('globalQueryStringPart encodes the non-null values', () => {
        const { router } = makeRouter(BASE + '?debug=1', {
            knownGlobalQueryParams,
        });
        assert.equal(router.get('globalQueryStringPart'), 'debug=1');
        router.set('titleParam', 'a&b');
        assert.equal(
            router.get('globalQueryStringPart'),
            'debug=1&title=a%26b',
        );
        router.set('debug', null);
        assert.equal(router.get('globalQueryStringPart'), 'title=a%26b');
    });

    test('changing one updates the URL', async () => {
        const { win, router } = makeRouter(BASE + 'mail', {
            knownGlobalQueryParams,
            encodedState: 'mail',
        });
        router.set('debug', '2');
        await nextFrame();
        assert.deepEqual(
            win.entries.map((entry) => entry[1]),
            [BASE + 'mail?debug=2'],
        );
    });

    test('getUrlForEncodedState appends them to the state', () => {
        const { router } = makeRouter(BASE + '?debug=1', {
            knownGlobalQueryParams,
        });
        assert.equal(
            router.getUrlForEncodedState('mail'),
            BASE + 'mail?debug=1',
        );
        assert.equal(
            router.getUrlForEncodedState('search?q=x'),
            BASE + 'search?q=x&debug=1',
        );
        assert.equal(
            router.getUrlForEncodedState('help#faq'),
            BASE + 'help?debug=1#faq',
        );
    });

    test(
        'getUrlForEncodedState ignores a "?" in the hash',
        {
            todo: "getUrlForEncodedState looks for '?' in the whole state, hash included, so joins the global params with '&' when the path has no query",
        },
        () => {
            const { router } = makeRouter(BASE + '?debug=1', {
                knownGlobalQueryParams,
            });
            assert.equal(
                router.getUrlForEncodedState('help#faq?x'),
                BASE + 'help?debug=1#faq?x',
            );
        },
    );

    test('getUrlForEncodedState adds nothing when there are none', () => {
        const { router } = makeRouter(BASE);
        assert.equal(router.getUrlForEncodedState('a?b=1#c'), BASE + 'a?b=1#c');
    });

    test('stripGlobalParams removes only the global parameters', () => {
        const { router } = makeRouter(BASE, { knownGlobalQueryParams });
        assert.equal(
            router.stripGlobalParams('mail?debug=1&q=x&title=t#h'),
            'mail?q=x#h',
        );
        assert.equal(router.stripGlobalParams('mail?debug=1'), 'mail');
        assert.equal(router.stripGlobalParams('mail?'), 'mail');
        assert.equal(
            router.stripGlobalParams('mail#a?debug=1'),
            'mail#a?debug=1',
        );
    });
});
