/*
    Shared fixtures for the touch gesture tests.

    The gestures pull in the view layer, which reads document, window,
    navigator and Element at import time, so minimal stand-ins are installed
    first. FakeElement has just what the gestures use: a nodeName, an id, a
    parent and a classList. `document.elementFromPoint` defers to
    `document.hitTest`, which a test sets to map coordinates to an element.

    `dispatched` collects every event the gestures hand to the
    O.ViewEventsController, via an event target registered ahead of all
    others.
*/

Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'node', platform: 'node', maxTouchPoints: 0 },
    configurable: true,
});

class FakeElement {
    constructor(nodeName, { id = '', className = '' } = {}) {
        this.nodeName = nodeName.toUpperCase();
        this.id = id;
        this.parentNode = null;
        this.ownerDocument = null;
        this.style = {};
        const classes = new Set(className.split(' ').filter(Boolean));
        this.classList = {
            add: (name) => classes.add(name),
            remove: (name) => classes.delete(name),
            contains: (name) => classes.has(name),
        };
    }
    appendChild(node) {
        node.parentNode = this;
        return node;
    }
    animate() {}
}

globalThis.Element = FakeElement;
globalThis.document = {
    hidden: true,
    documentElement: new FakeElement('html'),
    hitTest: () => null,
    createElement: (nodeName) => new FakeElement(nodeName),
    elementFromPoint(x, y) {
        return this.hitTest(x, y);
    },
    addEventListener() {},
};
globalThis.window = {
    matchMedia: () => ({ matches: false, addListener() {} }),
    addEventListener() {},
    console,
};
globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 16);

await import('../../source/Global.js');
const { Class } = await import('../../source/core/Core.js');
const { Obj } = await import('../../source/foundation/Object.js');
const RunLoop = await import('../../source/foundation/RunLoop.js');
const { ViewEventsController } =
    await import('../../source/views/ViewEventsController.js');
const { activeViews } = await import('../../source/views/activeViews.js');

export { activeViews, Class, FakeElement, Obj, RunLoop, ViewEventsController };

export const errors = [];
RunLoop.setDidError((error) => errors.push(error));

export const dispatched = [];
ViewEventsController.addEventTarget(
    {
        fire(type, event) {
            dispatched.push(event);
        },
    },
    1000,
);

// Registers a view (an O.Object with the given properties) as owning the
// element, so getViewFromNode finds it.
let nextId = 1;
export const ownView = (element, props = {}) => {
    if (!element.id) {
        element.id = `v${nextId++}`;
    }
    const view = new Obj(props);
    activeViews.set(element.id, view);
    return view;
};

export const wait = (ms) =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
