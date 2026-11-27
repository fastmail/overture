import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { loadUA } from './helpers.mjs';

const UAS = {
    chromeMac:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.109 Safari/537.36',
    chromeWin:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    chromiumEdge:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.2210.91',
    legacyEdge:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/70.0.3538.102 Safari/537.36 Edge/18.19582',
    firefoxLinux:
        'Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0',
    safariMac:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15',
    safariIPhone:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1',
    chromeAndroid:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36',
};

const platformFlags = (UA) => ({
    isMac: UA.isMac,
    isWin: UA.isWin,
    isLinux: UA.isLinux,
    isIOS: UA.isIOS,
    isAndroid: UA.isAndroid,
    isApple: UA.isApple,
});

describe('platform', () => {
    test('macOS', async () => {
        const UA = await loadUA({
            userAgent: UAS.safariMac,
            platform: 'MacIntel',
        });
        assert.equal(UA.platform, 'mac');
        assert.deepEqual(platformFlags(UA), {
            isMac: true,
            isWin: false,
            isLinux: false,
            isIOS: false,
            isAndroid: false,
            isApple: true,
        });
    });

    test('Windows', async () => {
        const UA = await loadUA({
            userAgent: UAS.chromeWin,
            platform: 'Win32',
        });
        assert.equal(UA.platform, 'win');
        assert.ok(UA.isWin && !UA.isApple);
    });

    test('Linux', async () => {
        const UA = await loadUA({
            userAgent: UAS.firefoxLinux,
            platform: 'Linux x86_64',
        });
        assert.equal(UA.platform, 'linux');
        assert.ok(UA.isLinux);
    });

    test('Android wins over the Linux platform string', async () => {
        const UA = await loadUA({
            userAgent: UAS.chromeAndroid,
            platform: 'Linux armv81',
        });
        assert.equal(UA.platform, 'android');
        assert.ok(UA.isAndroid && !UA.isLinux);
    });

    test('iPhone is iOS', async () => {
        const UA = await loadUA({
            userAgent: UAS.safariIPhone,
            platform: 'iPhone',
            maxTouchPoints: 5,
        });
        assert.equal(UA.platform, 'ios');
        assert.ok(UA.isIOS && UA.isApple && !UA.isMac);
    });

    test('iPad presenting as a Mac is detected by its touch points', async () => {
        const UA = await loadUA({
            userAgent: UAS.safariMac,
            platform: 'MacIntel',
            maxTouchPoints: 5,
        });
        assert.equal(UA.platform, 'ios');
    });

    test('prefers userAgentData.platform over navigator.platform', async () => {
        const UA = await loadUA({
            userAgent: UAS.chromeWin,
            platform: 'MacIntel',
            userAgentData: { platform: 'Windows' },
        });
        assert.equal(UA.platform, 'win');
    });

    test('anything else is "other"', async () => {
        const UA = await loadUA({ userAgent: 'SomeBot/1.0', platform: '' });
        assert.equal(UA.platform, 'other');
        assert.deepEqual(Object.values(platformFlags(UA)), [
            false,
            false,
            false,
            false,
            false,
            false,
        ]);
    });
});

describe('browser and version', () => {
    const cases = [
        ['chromeMac', 'chrome', 120],
        ['chromeWin', 'chrome', 121],
        ['chromiumEdge', 'chrome', 120],
        ['legacyEdge', 'edge', 18.19582],
        ['firefoxLinux', 'firefox', 121],
        ['safariMac', 'safari', 17.2],
        ['safariIPhone', 'safari', 17.2],
        ['chromeAndroid', 'chrome', 120],
    ];
    for (const [name, browser, version] of cases) {
        test(name, async () => {
            const UA = await loadUA({ userAgent: UAS[name] });
            assert.equal(UA.browser, browser);
            assert.equal(UA.version, version);
        });
    }

    test('unknown browsers are "other", version 0', async () => {
        const UA = await loadUA({ userAgent: 'SomeBot/1.0' });
        assert.equal(UA.browser, 'other');
        assert.equal(UA.version, 0);
    });
});

describe('canTouch', () => {
    test('reflects ontouchstart support on the document element', async () => {
        const touch = await loadUA({
            userAgent: UAS.safariIPhone,
            documentElement: { ontouchstart: null },
        });
        assert.equal(touch.canTouch, true);
        const noTouch = await loadUA({ userAgent: UAS.chromeMac });
        assert.equal(noTouch.canTouch, false);
    });

    test('loads without a document, as in a worker', async () => {
        const UA = await loadUA({
            userAgent: UAS.chromeMac,
            hasDocument: false,
        });
        assert.equal(UA.canTouch, false);
        assert.equal(UA.browser, 'chrome');
    });
});
