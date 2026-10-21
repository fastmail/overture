/*
    A minimal hand-written DOM, shared by the dom, application, selection and
    autocomplete tests. Call installFakeDOM() before importing any Overture
    module, since several read document, window, navigator and the DOM
    constructors at import time (UA sniffs the platform; Element patches
    Element.prototype and probes for user-select support).

    Only what the code under test touches is modelled: a node tree with
    attributes, a style object, text content, real EventTarget dispatch (from
    Node's own EventTarget), compareDocumentPosition and a settable bounding
    rect. SVG elements carry an SVGAnimatedString className as in browsers.
*/

/*global EventTarget */

const SVG_NS = 'http://www.w3.org/2000/svg';
const HTML_NS = 'http://www.w3.org/1999/xhtml';

// The DOCUMENT_POSITION_* bits compareDocumentPosition reports
const DISCONNECTED = 1;
const PRECEDING = 2;
const FOLLOWING = 4;
const CONTAINS = 8;
const CONTAINED_BY = 16;

class SVGAnimatedString {
    constructor() {
        this.baseVal = '';
    }
    get animVal() {
        return this.baseVal;
    }
}

class CSSStyleDeclaration {
    constructor(supportsUserSelect) {
        this._supportsUserSelect = supportsUserSelect;
        this.length = 0;
    }
    // Only used by Element.js's feature probe for unprefixed user-select.
    set cssText(text) {
        this.length =
            this._supportsUserSelect || !/^user-select/.test(text) ? 1 : 0;
    }
}

const ancestorsOf = (node) => {
    const ancestors = [];
    for (let parent = node.parentNode; parent; parent = parent.parentNode) {
        ancestors.push(parent);
    }
    return ancestors;
};

class Node extends EventTarget {
    constructor(doc) {
        super();
        this.ownerDocument = doc;
        this.parentNode = null;
        this.childNodes = [];
    }
    get parentElement() {
        const parent = this.parentNode;
        return parent && parent.nodeType === 1 ? parent : null;
    }
    get firstChild() {
        return this.childNodes[0] || null;
    }
    get lastChild() {
        return this.childNodes[this.childNodes.length - 1] || null;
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
        this.parentNode?.removeChild(this);
    }
    get textContent() {
        return this.childNodes.map((child) => child.textContent).join('');
    }
    set textContent(text) {
        this.childNodes.forEach((child) => {
            child.parentNode = null;
        });
        this.childNodes = [];
        if (text) {
            this.appendChild(this.ownerDocument.createTextNode(text));
        }
    }
    get isConnected() {
        return ancestorsOf(this).includes(this.ownerDocument);
    }
    compareDocumentPosition(other) {
        if (other === this) {
            return 0;
        }
        if (ancestorsOf(other).includes(this)) {
            return CONTAINED_BY | FOLLOWING;
        }
        if (ancestorsOf(this).includes(other)) {
            return CONTAINS | PRECEDING;
        }
        return DISCONNECTED;
    }
}

class Text extends Node {
    constructor(doc, data) {
        super(doc);
        this.nodeType = 3;
        this.nodeName = '#text';
        this.data = String(data);
    }
    get textContent() {
        return this.data;
    }
}

class Element extends Node {
    constructor(doc, tagName, namespaceURI = HTML_NS) {
        super(doc);
        this.nodeType = 1;
        this.namespaceURI = namespaceURI;
        this.localName = tagName;
        this.nodeName =
            namespaceURI === HTML_NS ? tagName.toUpperCase() : tagName;
        this.tagName = this.nodeName;
        this.style = new CSSStyleDeclaration(doc._supportsUserSelect);
        this._attributes = new Map();
        this.className = namespaceURI === SVG_NS ? new SVGAnimatedString() : '';
        this.scrollTop = 0;
        this.scrollLeft = 0;
        this._rect = { top: 0, left: 0, width: 0, height: 0 };
    }
    getAttribute(name) {
        return this._attributes.has(name) ? this._attributes.get(name) : null;
    }
    setAttribute(name, value) {
        this._attributes.set(name, String(value));
    }
    removeAttribute(name) {
        this._attributes.delete(name);
    }
    hasAttribute(name) {
        return this._attributes.has(name);
    }
    get id() {
        return this.getAttribute('id') || '';
    }
    set id(value) {
        this.setAttribute('id', value);
    }
    // Reflects the attribute, as for <input> and <button>
    get type() {
        return (
            this.getAttribute('type') ||
            (this.nodeName === 'INPUT' ? 'text' : '')
        );
    }
    set type(value) {
        this.setAttribute('type', value);
    }
    get innerHTML() {
        return this._innerHTML ?? this.textContent;
    }
    set innerHTML(html) {
        this.textContent = '';
        this._innerHTML = html;
    }
    getBoundingClientRect() {
        const rect = { ...this._rect };
        rect.toJSON = () => ({ ...this._rect });
        return rect;
    }
    // Test hook: where the element appears to be on screen.
    setRect(rect) {
        Object.assign(this._rect, rect);
        return this;
    }
    // Only '[attr="value"]' selectors.
    closest(selector) {
        const [, name, value] = /^\[([\w-]+)="([^"]*)"\]$/.exec(selector);
        for (let node = this; node && node.nodeType === 1; ) {
            if (node.getAttribute(name) === value) {
                return node;
            }
            node = node.parentNode;
        }
        return null;
    }
    focus() {
        this.ownerDocument.activeElement = this;
    }
}

class Document extends Node {
    constructor({ supportsUserSelect = true } = {}) {
        super(null);
        this.ownerDocument = null;
        this.nodeType = 9;
        this.nodeName = '#document';
        this._supportsUserSelect = supportsUserSelect;
        this.title = '';
        this.visibilityState = 'visible';
        this.documentElement = this.createElement('html');
        this.head = this.createElement('head');
        this.body = this.createElement('body');
        this.appendChild(this.documentElement);
        this.documentElement.appendChild(this.head);
        this.documentElement.appendChild(this.body);
        this.activeElement = this.body;
    }
    createElement(tagName) {
        return new Element(this, tagName);
    }
    createElementNS(namespaceURI, tagName) {
        return new Element(this, tagName, namespaceURI);
    }
    createTextNode(data) {
        return new Text(this, data);
    }
    hasFocus() {
        return true;
    }
}

/**
    Installs document, window, navigator and the DOM constructors as globals.

    Options:
        platform           - 'linux' (default), 'mac', 'win', …; becomes
                             navigator.platform, so decides UA.isApple.
        userAgent          - navigator.userAgent.
        supportsUserSelect - false makes Element.js fall back to the
                             prefixed user-select property.
*/
export const installFakeDOM = ({
    platform = 'linux',
    userAgent = 'node',
    supportsUserSelect = true,
} = {}) => {
    const doc = new Document({ supportsUserSelect });
    const windowTarget = new EventTarget();
    const win = {
        name: '',
        location: { href: 'https://example.com/', search: '' },
        console,
        getComputedStyle: (el) => ({
            getPropertyValue: (name) => el.style[name] ?? '',
        }),
        addEventListener: windowTarget.addEventListener.bind(windowTarget),
        removeEventListener:
            windowTarget.removeEventListener.bind(windowTarget),
        dispatchEvent: windowTarget.dispatchEvent.bind(windowTarget),
        matchMedia: () => ({
            matches: false,
            addListener() {},
            addEventListener() {},
        }),
        requestAnimationFrame: (fn) => setTimeout(() => fn(Date.now()), 0),
    };
    Object.defineProperty(globalThis, 'navigator', {
        value: { userAgent, platform, maxTouchPoints: 0, language: 'en' },
        configurable: true,
    });
    Object.assign(globalThis, {
        document: doc,
        window: win,
        Node,
        Text,
        Element,
        HTMLElement: Element,
        SVGAnimatedString,
        Range: class Range {},
        requestAnimationFrame: win.requestAnimationFrame,
    });
    return { document: doc, window: win };
};

/*
    A keyboard event as ViewEventsController and its targets see it. The
    target defaults to the document body; preventDefault and stopPropagation
    are recorded. O.EventTarget#fire recognises a native event by its
    toString, and wraps anything else in a copy, so this reports itself as a
    KeyboardEvent.
*/
export const keyEvent = (type, key, props = {}) => ({
    type,
    key,
    code: '',
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    isComposing: false,
    target: globalThis.document.body,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
        this.defaultPrevented = true;
    },
    stopPropagation() {
        this.propagationStopped = true;
    },
    toString() {
        return '[object KeyboardEvent]';
    },
    ...props,
});

export { Element, Text, SVG_NS, HTML_NS };
