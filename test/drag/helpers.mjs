/*
    Shared fixtures for the drag tests.

    The drag modules pull in the view layer, which reads document, window,
    navigator and Element at import time, so minimal stand-ins are installed
    first. FakeElement is just enough of a DOM element for the drag image,
    the cursor stylesheet and hit testing: attributes, styles, children and
    a parent. `document.elementFromPoint` returns whatever the test puts in
    `hitTarget`. The document is reported hidden so the run loop flushes its
    render queue straight away rather than waiting for an animation frame.

    makeView() builds an O.Object standing in for a view, with a parentView
    chain and any mixins (Draggable, DropTarget, DragDataSource) applied, so
    the real Drag and DragController run against it unchanged.
*/

Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'node', platform: 'node', maxTouchPoints: 0 },
    configurable: true,
});

class FakeElement {
    constructor(nodeName) {
        this.nodeName = nodeName.toUpperCase();
        this.attributes = {};
        this.style = {};
        this.childNodes = [];
        this.parentNode = null;
        this.ownerDocument = null;
        this.id = '';
    }
    getAttribute(name) {
        return name in this.attributes ? this.attributes[name] : null;
    }
    setAttribute(name, value) {
        this.attributes[name] = String(value);
        if (name === 'id') {
            this.id = String(value);
        }
    }
    removeAttribute(name) {
        delete this.attributes[name];
    }
    appendChild(node) {
        if (node.parentNode) {
            node.parentNode.removeChild(node);
        }
        this.childNodes.push(node);
        node.parentNode = this;
        return node;
    }
    removeChild(node) {
        const index = this.childNodes.indexOf(node);
        if (index === -1) {
            throw new Error('NotFoundError');
        }
        this.childNodes.splice(index, 1);
        node.parentNode = null;
        return node;
    }
    remove() {
        if (this.parentNode) {
            this.parentNode.removeChild(this);
        }
    }
    get lastChild() {
        return this.childNodes[this.childNodes.length - 1] || null;
    }
    animate() {}
}

const documentListeners = [];
const windowListeners = [];

globalThis.Element = FakeElement;
globalThis.SVGAnimatedString = class SVGAnimatedString {};
globalThis.document = {
    hidden: true,
    documentElement: new FakeElement('html'),
    head: new FakeElement('head'),
    body: new FakeElement('body'),
    hitTarget: null,
    createElement: (nodeName) => new FakeElement(nodeName),
    createTextNode: (data) => ({ nodeName: '#text', data }),
    elementFromPoint() {
        return this.hitTarget;
    },
    addEventListener: (type, listener) => {
        documentListeners.push({ type, listener });
    },
};
globalThis.window = {
    matchMedia: () => ({ matches: false, addListener() {} }),
    addEventListener: (type, listener) => {
        windowListeners.push({ type, listener });
    },
    console,
};
globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 16);

await import('../../source/Global.js');
const { Class } = await import('../../source/core/Core.js');
const { Obj } = await import('../../source/foundation/Object.js');
const RunLoop = await import('../../source/foundation/RunLoop.js');
const { Drag } = await import('../../source/drag/Drag.js');
const { DragController } = await import('../../source/drag/DragController.js');
const { DragDataSource } = await import('../../source/drag/DragDataSource.js');
const DragEffect = await import('../../source/drag/DragEffect.js');
const { Draggable } = await import('../../source/drag/Draggable.js');
const { DropTarget } = await import('../../source/drag/DropTarget.js');
const { activeViews } = await import('../../source/views/activeViews.js');

export {
    activeViews,
    Class,
    documentListeners,
    Drag,
    DragController,
    DragDataSource,
    DragEffect,
    Draggable,
    DropTarget,
    FakeElement,
    Obj,
    RunLoop,
    windowListeners,
};

export const flush = () => RunLoop.flushAllQueues();

// The run loop and event targets catch and log errors thrown by handlers;
// collect them instead so a test can assert none were thrown.
export const errors = [];
RunLoop.setDidError((error) => errors.push(error));

// Records every callback a Draggable or DropTarget receives, in order.
// Also gives each fake view O.View#getParent.
const Recording = {
    calls: null,
    getParent(Type) {
        let view = this.get('parentView');
        while (view && !(view instanceof Type)) {
            view = view.get('parentView');
        }
        return view || null;
    },
    record(name, ...args) {
        (this.calls || (this.calls = [])).push([name, ...args]);
    },
};

const RecordingDraggable = {
    dragStarted(drag) {
        this.record('dragStarted', drag);
    },
    dragMoved(drag) {
        this.record('dragMoved', drag);
    },
    dragEnded(drag) {
        this.record('dragEnded', drag);
    },
};

const RecordingDropTarget = {
    dropEntered(drag) {
        DropTarget.dropEntered.call(this, drag);
        this.record('dropEntered', drag);
    },
    dropMoved(drag) {
        this.record('dropMoved', drag);
    },
    dropExited(drag, isDragEnd) {
        DropTarget.dropExited.call(this, drag, isDragEnd);
        this.record('dropExited', drag, isDragEnd);
    },
    drop(drag) {
        this.record('drop', drag);
    },
};

let nextViewId = 1;

/*
    Options:
        parentView - {O.Object} (optional)
        draggable  - {Boolean} Mix in O.Draggable (recording its callbacks).
        dropTarget - {Boolean} Mix in O.DropTarget (recording its callbacks).
        dragData   - {Object} Mix in O.DragDataSource with this data.
        layer      - {Boolean} Give the view a FakeElement layer registered
                     in activeViews, so getViewFromNode finds it.
        ...rest    - Any other properties to set on the view.
*/
export const makeView = ({
    draggable,
    dropTarget,
    dragData,
    layer,
    ...props
} = {}) => {
    const mixins = [Recording];
    if (draggable) {
        mixins.push(Draggable, RecordingDraggable);
    }
    if (dropTarget) {
        mixins.push(DropTarget, RecordingDropTarget);
    }
    if (dragData) {
        mixins.push(DragDataSource);
    }
    const View = Class({
        Name: 'FakeView',
        Extends: Obj,
        Mixin: mixins,
    });
    const view = new View(props);
    view.calls = [];
    if (dragData) {
        view._dragData = dragData;
        view.dragDataTypes = Object.keys(dragData);
    }
    if (layer) {
        const element = new FakeElement('div');
        element.setAttribute('id', `view${nextViewId++}`);
        view.layer = element;
        activeViews.set(element.id, view);
    }
    return view;
};

export const callNames = (view) => view.calls.map(([name]) => name);

// A mouse or drag event carrying the given fields; records whether it was
// cancelled or stopped. Its toString marks it as a native event, so event
// targets handle it as is rather than wrapping it in an O.Event.
export const makeEvent = (type, fields = {}) => ({
    type,
    toString: () => '[object MouseEvent]',
    clientX: 0,
    clientY: 0,
    button: 0,
    timeStamp: 0,
    target: { nodeName: 'DIV' },
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
        this.defaultPrevented = true;
    },
    stopPropagation() {
        this.propagationStopped = true;
    },
    ...fields,
});

// A DataTransfer whose items list can be filled with { kind, type, ... }
// entries; items.add records what a native drag sets on it.
export const makeDataTransfer = ({ items = [], types = [], ...rest } = {}) => {
    const list = [...items];
    list.add = (data, type) => {
        list.push({ kind: 'string', type, data });
    };
    return {
        items: list,
        types,
        effectAllowed: 'uninitialized',
        dropEffect: 'none',
        data: {},
        setData(type, value) {
            this.data[type] = value;
        },
        dragImage: null,
        setDragImage(image, x, y) {
            this.dragImage = { image, x, y };
        },
        ...rest,
    };
};

// Ends any drag a test left running, so the next starts clean.
export const endAnyDrag = () => {
    const drag = DragController.drag;
    if (drag) {
        drag.endDrag();
    }
    flush();
};
