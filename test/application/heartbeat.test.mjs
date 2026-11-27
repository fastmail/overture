import assert from 'node:assert/strict';
import { afterEach, describe, mock, test } from 'node:test';

import { document } from './helpers.mjs';

const { heartbeat, RedrawOnMinute } =
    await import('../../source/application/heartbeat.js');
const { Class } = await import('../../source/core/Core.js');
const { Obj } = await import('../../source/foundation/Object.js');

// The clock is mocked for the whole file rather than per test: the run loop
// keeps track of the one timer it has set, so must never see it vanish.
mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2026, 0, 1) });

// Move the clock to 20s past the minute, so the next beat (on the minute,
// plus 500ms) is 40.5s away. Call before registering any view.
const startTwentySecondsPastTheMinute = () => {
    mock.timers.tick(60_000 - (Date.now() % 60_000) + 20_000);
};

const makeView = () => {
    const view = { redraws: 0 };
    view.nowNeedsRedraw = () => {
        view.redraws += 1;
    };
    return view;
};

const setVisibility = (state) => {
    document.visibilityState = state;
    document.dispatchEvent(new Event('visibilitychange'));
};

describe('heartbeat', () => {
    afterEach(() => {
        for (const view of [...heartbeat._views]) {
            heartbeat.deregister(view);
        }
        document.visibilityState = 'visible';
    });

    test('redraws registered views just after each minute', () => {
        startTwentySecondsPastTheMinute();
        const view = makeView();
        heartbeat.register(view);

        mock.timers.tick(40_000);
        assert.equal(view.redraws, 0);
        mock.timers.tick(1_000);
        assert.equal(view.redraws, 1);
        mock.timers.tick(60_000);
        assert.equal(view.redraws, 2);
    });

    test('redraws every registered view', () => {
        startTwentySecondsPastTheMinute();
        const a = makeView();
        const b = makeView();
        heartbeat.register(a);
        heartbeat.register(b);
        mock.timers.tick(41_000);
        assert.deepEqual([a.redraws, b.redraws], [1, 1]);
    });

    test('stops redrawing a deregistered view', () => {
        startTwentySecondsPastTheMinute();
        const a = makeView();
        const b = makeView();
        heartbeat.register(a);
        heartbeat.register(b);
        heartbeat.deregister(a);
        mock.timers.tick(41_000);
        assert.deepEqual([a.redraws, b.redraws], [0, 1]);
    });

    test('stops the timer when the last view is deregistered', () => {
        startTwentySecondsPastTheMinute();
        const view = makeView();
        heartbeat.register(view);
        heartbeat.deregister(view);
        assert.equal(heartbeat._timer, null);
        mock.timers.tick(120_000);
        assert.equal(view.redraws, 0);
    });

    test('pauses while the document is hidden', () => {
        startTwentySecondsPastTheMinute();
        const view = makeView();
        heartbeat.register(view);
        setVisibility('hidden');
        mock.timers.tick(180_000);
        assert.equal(view.redraws, 0);
    });

    test('does not start while the document is hidden', () => {
        startTwentySecondsPastTheMinute();
        document.visibilityState = 'hidden';
        const view = makeView();
        heartbeat.register(view);
        mock.timers.tick(120_000);
        assert.equal(view.redraws, 0);
    });

    test('redraws at once on becoming visible if a minute was missed', () => {
        startTwentySecondsPastTheMinute();
        const view = makeView();
        heartbeat.register(view);
        setVisibility('hidden');
        mock.timers.tick(90_000);
        setVisibility('visible');
        assert.equal(view.redraws, 1);
        // and then carries on, on the minute
        mock.timers.tick(60_000);
        assert.equal(view.redraws, 2);
    });

    test('does not redraw on becoming visible within the same minute', () => {
        startTwentySecondsPastTheMinute();
        const view = makeView();
        heartbeat.register(view);
        setVisibility('hidden');
        mock.timers.tick(5_000);
        setVisibility('visible');
        assert.equal(view.redraws, 0);
        mock.timers.tick(36_000);
        assert.equal(view.redraws, 1);
    });
});

describe('RedrawOnMinute', () => {
    const MinuteView = Class({
        Name: 'MinuteView',
        Extends: Obj,
        Mixin: [RedrawOnMinute],
        isInDocument: false,
        redraws: 0,
        nowNeedsRedraw() {
            this.redraws += 1;
        },
    });

    test('registers while in the document and redraws on leaving it', () => {
        startTwentySecondsPastTheMinute();
        const view = new MinuteView();
        view.set('isInDocument', true);
        assert.ok(heartbeat._views.includes(view));
        mock.timers.tick(41_000);
        assert.equal(view.redraws, 1);

        view.set('isInDocument', false);
        assert.ok(!heartbeat._views.includes(view));
        // Redrawn so it is up to date when it next enters the document
        assert.equal(view.redraws, 2);
        mock.timers.tick(60_000);
        assert.equal(view.redraws, 2);
    });
});
