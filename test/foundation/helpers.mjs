import * as RunLoop from '../../source/foundation/RunLoop.js';

import '../../source/foundation/Decorators.js';

/*
    Shared fixtures for the foundation tests.

    The run loop reaches for document, window and requestAnimationFrame, and
    Binding checks `toObject instanceof Element`; none of these are touched at
    import time, so minimal stand-ins are installed here, before any test runs.

    requestAnimationFrame callbacks are held until a test calls runFrame(), so
    the "render" and "after" queues (which wait for a frame) can be driven by
    hand. Errors caught by the run loop or by EventTarget#fire are collected
    rather than logged; takeErrors() returns and clears them.
*/

globalThis.Element = class Element {};
globalThis.document = { hidden: false };
globalThis.window = { console };

const frameCallbacks = [];
globalThis.requestAnimationFrame = (fn) => {
    frameCallbacks.push(fn);
    return frameCallbacks.length;
};

export const pendingFrames = () => frameCallbacks.length;

export const runFrame = (time = 16) => {
    const callbacks = frameCallbacks.splice(0);
    for (const fn of callbacks) {
        fn(time);
    }
};

const errors = [];
RunLoop.setDidError((error) => errors.push(error));

export const takeErrors = () => errors.splice(0);

/** Drains the queues that don't wait for an animation frame. */
export const flush = () => RunLoop.flushAllQueues();

/** Drains every queue, including "render" and "after". */
export const flushAll = () => {
    document.hidden = true;
    try {
        RunLoop.flushAllQueues();
    } finally {
        document.hidden = false;
    }
};

export { meta, Class } from '../../source/core/Core.js';
export { Obj } from '../../source/foundation/Object.js';
export { Binding, bind, bindTwoWay } from '../../source/foundation/Binding.js';
export { RunLoop };
