/*
    Shared fixtures for the view tests.

    The view modules touch document, window, navigator and the DOM
    constructors at import time (Element.js patches get/set on to
    Element.prototype and probes a style object), so a small hand-written DOM
    is installed here before anything from source/ is loaded. Import this
    module first, then import the module under test dynamically or with a
    later static import.

    The fake DOM models just what Overture's views rely on: a node tree with
    parent/child/sibling links (including moves and document fragments),
    attributes with id/class/style/title reflected as properties, a style
    object whose cssText round-trips, classList, textContent, and
    add/removeEventListener with a dispatchEvent that calls listeners
    registered for the type (no capture/bubble phases). Layout metrics are
    plain writable numbers defaulting to 0; set them on a node to simulate
    a laid-out element.
*/

const hyphenate = (name) =>
    name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
const camelCase = (name) =>
    name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

class CSSStyle {
    get cssText() {
        let text = '';
        for (const key of Object.keys(this)) {
            const value = this[key];
            if (value !== '' && value != null) {
                text += hyphenate(key) + ':' + value + ';';
            }
        }
        return text;
    }
    set cssText(text) {
        for (const key of Object.keys(this)) {
            delete this[key];
        }
        for (const decl of String(text).split(';')) {
            const index = decl.indexOf(':');
            if (index > 0) {
                this[camelCase(decl.slice(0, index).trim())] = decl
                    .slice(index + 1)
                    .trim();
            }
        }
    }
    get length() {
        return Object.keys(this).filter((key) => this[key] !== '').length;
    }
}

class ClassList {
    constructor(el) {
        this._el = el;
    }
    _get() {
        return this._el.className.split(/\s+/).filter(Boolean);
    }
    contains(name) {
        return this._get().includes(name);
    }
    add(...names) {
        const list = this._get();
        for (const name of names) {
            if (!list.includes(name)) {
                list.push(name);
            }
        }
        this._el.className = list.join(' ');
    }
    remove(...names) {
        this._el.className = this._get()
            .filter((name) => !names.includes(name))
            .join(' ');
    }
    toggle(name, force) {
        const has = this.contains(name);
        const want = force === undefined ? !has : !!force;
        if (want !== has) {
            if (want) {
                this.add(name);
            } else {
                this.remove(name);
            }
        }
        return want;
    }
}

class FakeEvent {
    constructor(type, props) {
        this.type = type;
        this.defaultPrevented = false;
        Object.assign(this, props);
    }
    get [Symbol.toStringTag]() {
        return 'Event';
    }
    preventDefault() {
        this.defaultPrevented = true;
    }
    stopPropagation() {
        this.propagationStopped = true;
    }
}

class Node {
    constructor(doc) {
        this.ownerDocument = doc;
        this.parentNode = null;
        this.childNodes = [];
        this.listeners = [];
    }
    get firstChild() {
        return this.childNodes[0] || null;
    }
    get lastChild() {
        return this.childNodes[this.childNodes.length - 1] || null;
    }
    get parentElement() {
        const parent = this.parentNode;
        return parent && parent.nodeType === 1 ? parent : null;
    }
    _sibling(delta) {
        const parent = this.parentNode;
        if (!parent) {
            return null;
        }
        return (
            parent.childNodes[parent.childNodes.indexOf(this) + delta] || null
        );
    }
    get nextSibling() {
        return this._sibling(1);
    }
    get previousSibling() {
        return this._sibling(-1);
    }
    get isConnected() {
        let node = this;
        while (node.parentNode) {
            node = node.parentNode;
        }
        return node === this.ownerDocument;
    }
    get textContent() {
        return this.childNodes.map((child) => child.textContent).join('');
    }
    set textContent(text) {
        while (this.lastChild) {
            this.removeChild(this.lastChild);
        }
        if (text !== '' && text != null) {
            this.appendChild(this.ownerDocument.createTextNode(String(text)));
        }
    }
    insertBefore(node, before) {
        if (before && before.parentNode !== this) {
            throw new Error('NotFoundError: reference is not a child');
        }
        const nodes = node.nodeType === 11 ? node.childNodes.slice() : [node];
        for (const child of nodes) {
            if (child.parentNode) {
                child.parentNode.removeChild(child);
            }
            const index = before
                ? this.childNodes.indexOf(before)
                : this.childNodes.length;
            this.childNodes.splice(index, 0, child);
            child.parentNode = this;
        }
        return node;
    }
    appendChild(node) {
        return this.insertBefore(node, null);
    }
    removeChild(node) {
        const index = this.childNodes.indexOf(node);
        if (index === -1) {
            throw new Error('NotFoundError: not a child');
        }
        this.childNodes.splice(index, 1);
        node.parentNode = null;
        return node;
    }
    replaceChild(node, old) {
        this.insertBefore(node, old);
        return this.removeChild(old);
    }
    remove() {
        if (this.parentNode) {
            this.parentNode.removeChild(this);
        }
    }
    contains(node) {
        while (node) {
            if (node === this) {
                return true;
            }
            node = node.parentNode;
        }
        return false;
    }
    addEventListener(type, listener, options) {
        this.listeners.push({ type, listener, options });
    }
    removeEventListener(type, listener) {
        const index = this.listeners.findIndex(
            (entry) => entry.type === type && entry.listener === listener,
        );
        if (index > -1) {
            this.listeners.splice(index, 1);
        }
    }
    listenersFor(type) {
        return this.listeners.filter((entry) => entry.type === type);
    }
    dispatchEvent(event) {
        if (!event.target) {
            event.target = this;
        }
        for (const { listener } of this.listenersFor(event.type)) {
            if (typeof listener === 'function') {
                listener.call(this, event);
            } else {
                listener.handleEvent(event);
            }
        }
        return !event.defaultPrevented;
    }
}

class Text extends Node {
    constructor(doc, data) {
        super(doc);
        this.data = data;
    }
    get nodeType() {
        return 3;
    }
    get nodeName() {
        return '#text';
    }
    get textContent() {
        return this.data;
    }
    set textContent(text) {
        this.data = String(text);
    }
}

class Comment extends Text {
    get nodeType() {
        return 8;
    }
    get nodeName() {
        return '#comment';
    }
    get textContent() {
        return this.data;
    }
}

class DocumentFragment extends Node {
    get nodeType() {
        return 11;
    }
    get nodeName() {
        return '#document-fragment';
    }
}

class Element extends Node {
    constructor(doc, tagName) {
        super(doc);
        this.tagName = tagName.toUpperCase();
        this.attributes = new Map();
        this.style = new CSSStyle();
        this.classList = new ClassList(this);
        this.offsetTop = 0;
        this.offsetLeft = 0;
        this.offsetWidth = 0;
        this.offsetHeight = 0;
        this.offsetParent = null;
        this.scrollTop = 0;
        this.scrollLeft = 0;
        this.rect = { top: 0, left: 0, width: 0, height: 0 };
    }
    get nodeType() {
        return 1;
    }
    get nodeName() {
        return this.tagName;
    }
    getAttribute(name) {
        name = name.toLowerCase();
        if (name === 'style') {
            return this.style.cssText || null;
        }
        return this.attributes.has(name) ? this.attributes.get(name) : null;
    }
    setAttribute(name, value) {
        name = name.toLowerCase();
        if (name === 'style') {
            this.style.cssText = value;
            return;
        }
        this.attributes.set(name, String(value));
    }
    removeAttribute(name) {
        name = name.toLowerCase();
        if (name === 'style') {
            this.style.cssText = '';
            return;
        }
        this.attributes.delete(name);
    }
    hasAttribute(name) {
        return this.getAttribute(name) !== null;
    }
    get id() {
        return this.getAttribute('id') || '';
    }
    set id(value) {
        this.setAttribute('id', value);
    }
    get className() {
        return this.getAttribute('class') || '';
    }
    set className(value) {
        this.setAttribute('class', value);
    }
    get tabIndex() {
        const value = this.getAttribute('tabindex');
        return value === null ? -1 : parseInt(value, 10);
    }
    set tabIndex(value) {
        this.setAttribute('tabindex', value);
    }
    get title() {
        return this.getAttribute('title') || '';
    }
    set title(value) {
        this.setAttribute('title', value);
    }
    get children() {
        return this.childNodes.filter((node) => node.nodeType === 1);
    }
    getBoundingClientRect() {
        const { top, left, width, height } = this.rect;
        return {
            top,
            left,
            width,
            height,
            right: left + width,
            bottom: top + height,
        };
    }
    compareDocumentPosition(other) {
        if (other === this) {
            return 0;
        }
        return this.contains(other) ? 16 + 4 : 1;
    }
    // Only comma-separated "tag", "[attr]" and "tag[attr]" selectors.
    querySelectorAll(selectors) {
        const matchers = selectors.split(',').map((selector) => {
            const [, tag, attr] = /^\s*(\w*)(?:\[([\w-]+)\])?\s*$/.exec(
                selector,
            );
            return (node) =>
                (!tag || node.nodeName === tag.toUpperCase()) &&
                (!attr || node.hasAttribute(attr));
        });
        const found = [];
        const visit = (node) => {
            for (const child of node.children) {
                if (matchers.some((matches) => matches(child))) {
                    found.push(child);
                }
                visit(child);
            }
        };
        visit(this);
        return found;
    }
    getClientRects() {
        return this.isConnected ? [this.getBoundingClientRect()] : [];
    }
    focus() {
        this.ownerDocument.activeElement = this;
    }
    blur() {
        if (this.ownerDocument.activeElement === this) {
            this.ownerDocument.activeElement = this.ownerDocument.body;
        }
    }
}

class Document extends Node {
    constructor() {
        super(null);
        this.ownerDocument = null;
        this.documentElement = new Element(this, 'html');
        this.body = new Element(this, 'body');
        this.appendChild(this.documentElement);
        this.documentElement.appendChild(this.body);
        this.activeElement = this.body;
        // RunLoop defers the render queue to the next animation frame unless
        // the document is hidden; hidden lets flush() run it synchronously.
        this.hidden = true;
        this.defaultView = null;
    }
    get nodeType() {
        return 9;
    }
    get nodeName() {
        return '#document';
    }
    get isConnected() {
        return true;
    }
    createElement(tag) {
        return new Element(this, tag);
    }
    createElementNS(_ns, tag) {
        return new Element(this, tag);
    }
    createTextNode(data) {
        return new Text(this, data);
    }
    createComment(data) {
        return new Comment(this, data);
    }
    createDocumentFragment() {
        return new DocumentFragment(this);
    }
    hasFocus() {
        return true;
    }
}

const doc = new Document();

class Window extends Node {
    constructor() {
        super(doc);
        this.document = doc;
        this.innerWidth = 1024;
        this.innerHeight = 768;
        this.pageXOffset = 0;
        this.pageYOffset = 0;
        this.console = console;
        this.devicePixelRatio = 1;
    }
    getComputedStyle(el) {
        return {
            width: el.computedWidth ?? '',
            getPropertyValue: (name) => el.style[camelCase(name)] ?? '',
        };
    }
    matchMedia() {
        return {
            matches: false,
            addListener() {},
            addEventListener() {},
        };
    }
    getSelection() {
        return { rangeCount: 0 };
    }
    requestAnimationFrame(fn) {
        return setTimeout(() => fn(Date.now()), 0);
    }
}

const win = new Window();
doc.defaultView = win;

Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'node', platform: 'node', maxTouchPoints: 0 },
    configurable: true,
});
globalThis.document = doc;
globalThis.window = win;
globalThis.Node = Node;
globalThis.Element = Element;
globalThis.Text = Text;
globalThis.DocumentFragment = DocumentFragment;
globalThis.SVGAnimatedString = class SVGAnimatedString {};
globalThis.Range = class Range {};
// A stub that never fires: no test relies on a view noticing DOM changes
// made behind its back.
globalThis.MutationObserver = class MutationObserver {
    observe() {}
    disconnect() {}
    takeRecords() {
        return [];
    }
};
globalThis.getComputedStyle = win.getComputedStyle.bind(win);
globalThis.requestAnimationFrame = win.requestAnimationFrame.bind(win);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

await import('../../source/Global.js');
const RunLoop = await import('../../source/foundation/RunLoop.js');

export { doc as document, win as window, FakeEvent, RunLoop };

// Runs every queued run-loop task (bindings, observers, render, ...).
export const flush = () => RunLoop.flushAllQueues();

// Collects errors reported through RunLoop.didError (observer and event
// handler exceptions are caught and routed there rather than thrown).
export const captureErrors = () => {
    const errors = [];
    RunLoop.setDidError((error) => errors.push(error));
    return errors;
};

export const makeEvent = (type, props) => new FakeEvent(type, props);

/*
    Returns a view that stands in for the root of a live view tree: it is
    rendered and in the document, with a layer appended to document.body.
    Inserting a view into it runs the real enter-document lifecycle. Any
    View subclass can be passed; it defaults to O.View.
*/
export const makeRoot = (View, mixin) => {
    const root = new View(Object.assign({ syncOnlyInDocument: false }, mixin));
    root.render();
    doc.body.appendChild(root.get('layer'));
    root.willEnterDocument();
    root.didEnterDocument();
    return root;
};

// Text of a node, ignoring comment nodes (SwitchView leaves a comment
// marker in the DOM).
export const textOf = (node) =>
    node.nodeType === 8
        ? ''
        : node.nodeType === 3
          ? node.data
          : node.childNodes.map(textOf).join('');

/*
    Installs a stand-in for O.GlobalKeyboardShortcuts as
    ViewEventsController.kbShortcuts (normally set by the app), recording
    the current registrations as a Map of key -> [object, method][].
*/
export const installKbShortcuts = async () => {
    const { ViewEventsController } =
        await import('../../source/views/ViewEventsController.js');
    const registered = new Map();
    const kbShortcuts = {
        registered,
        inKBMode: false,
        register(key, object, method) {
            if (!registered.has(key)) {
                registered.set(key, []);
            }
            registered.get(key).push([object, method]);
        },
        deregister(key, object, method) {
            const list = (registered.get(key) || []).filter(
                ([o, m]) => o !== object || m !== method,
            );
            if (list.length) {
                registered.set(key, list);
            } else {
                registered.delete(key);
            }
        },
        set(key, value) {
            this[key] = value;
            return this;
        },
        get(key) {
            return this[key];
        },
    };
    ViewEventsController.kbShortcuts = kbShortcuts;
    return kbShortcuts;
};
