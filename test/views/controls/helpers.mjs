/*
    Shared fixtures for the controls, menu and autocomplete view tests.

    The view modules reach for document, window, navigator and Element at
    import time (Element.js patches Element.prototype with get/set), so a
    minimal hand-written DOM is installed on globalThis before anything from
    source/ is loaded. It models just what the controls touch: a node tree
    (with fragments), case-insensitive attributes reflected as properties
    where a browser does (id, class, tabindex, for, ...), classList, style,
    form-control state (value/checked/disabled/...), a <select> whose value
    and selectedIndex follow its <option>s, focus tracking through
    document.activeElement (only connected nodes can take focus), event
    listeners, and a settable `rect` for getBoundingClientRect().

    The document reports itself hidden, so RunLoop flushes the render queue
    synchronously in flush() rather than waiting for an animation frame.
    RunLoop errors are rethrown instead of logged, so an exception inside an
    event handler fails the test rather than vanishing into didError. An
    empty English locale is active, so loc() returns the source strings.

    mount()/unmount() insert/remove a view as a child of a real RootView over
    the fake document, so the full enter/leave lifecycle runs and isInDocument
    observers (shortcut registration, listeners) fire.
*/

class FakeStyle {
    constructor() {
        this.length = 1;
        this._cssText = '';
    }
    get cssText() {
        return this._cssText;
    }
    set cssText(value) {
        this._cssText = value;
    }
}

class Node {
    constructor(doc) {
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
    get nextSibling() {
        const parent = this.parentNode;
        if (!parent) {
            return null;
        }
        const siblings = parent.childNodes;
        return siblings[siblings.indexOf(this) + 1] || null;
    }
    get previousSibling() {
        const parent = this.parentNode;
        if (!parent) {
            return null;
        }
        const siblings = parent.childNodes;
        return siblings[siblings.indexOf(this) - 1] || null;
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
    set textContent(value) {
        while (this.childNodes.length) {
            this.removeChild(this.lastChild);
        }
        if (value !== '') {
            this.appendChild(this.ownerDocument.createTextNode(value));
        }
    }
    insertBefore(node, ref) {
        // Inserting a fragment inserts its children instead
        if (node.nodeType === 11) {
            for (const child of node.childNodes.slice()) {
                this.insertBefore(child, ref);
            }
            return node;
        }
        if (node.parentNode) {
            node.parentNode.removeChild(node);
        }
        const index = ref
            ? this.childNodes.indexOf(ref)
            : this.childNodes.length;
        if (index === -1) {
            throw new Error('NotFoundError');
        }
        this.childNodes.splice(index, 0, node);
        node.parentNode = this;
        return node;
    }
    appendChild(node) {
        return this.insertBefore(node, null);
    }
    removeChild(node) {
        const index = this.childNodes.indexOf(node);
        if (index === -1) {
            throw new Error('NotFoundError');
        }
        this.childNodes.splice(index, 1);
        node.parentNode = null;
        const doc = this.ownerDocument;
        if (doc && node.contains(doc.activeElement)) {
            doc.activeElement = doc.body;
        }
        return node;
    }
    replaceChild(node, child) {
        this.insertBefore(node, child);
        return this.removeChild(child);
    }
    remove() {
        if (this.parentNode) {
            this.parentNode.removeChild(this);
        }
    }
    contains(node) {
        for (; node; node = node.parentNode) {
            if (node === this) {
                return true;
            }
        }
        return false;
    }
    // Keeps assertion failure messages short: the default inspection walks
    // the whole (circular) tree.
    [Symbol.for('nodejs.util.inspect.custom')]() {
        const id = this.id ? '#' + this.id : '';
        const className = this.className
            ? '.' + this.className.trim().split(/\s+/).join('.')
            : '';
        return `<${this.nodeName.toLowerCase()}${id}${className}>`;
    }
    compareDocumentPosition(other) {
        if (other === this) {
            return 0;
        }
        return this.contains(other) ? 16 | 4 : other.contains(this) ? 8 : 1;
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

class Comment extends Node {
    constructor(doc, data) {
        super(doc);
        this.nodeType = 8;
        this.nodeName = '#comment';
        this.data = data;
    }
    get textContent() {
        return '';
    }
}

const REFLECTED = {
    id: 'id',
    className: 'class',
    title: 'title',
    name: 'name',
    type: 'type',
    placeholder: 'placeholder',
};

class Element extends Node {
    constructor(doc, tagName) {
        super(doc);
        this.nodeType = 1;
        this.nodeName = this.tagName = tagName.toUpperCase();
        this._attributes = new Map();
        this._listeners = [];
        this.style = new FakeStyle();
        this.value = '';
        this.scrollLeft = 0;
        this.scrollTop = 0;
        this.scrollHeight = 0;
        this.clickCount = 0;
        this.rect = {
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: 0,
            height: 0,
        };
    }
    // As for HTML elements, attribute names are case-insensitive.
    getAttribute(name) {
        name = name.toLowerCase();
        return this._attributes.has(name) ? this._attributes.get(name) : null;
    }
    setAttribute(name, value) {
        this._attributes.set(name.toLowerCase(), String(value));
    }
    removeAttribute(name) {
        this._attributes.delete(name.toLowerCase());
    }
    hasAttribute(name) {
        return this._attributes.has(name.toLowerCase());
    }
    get tabIndex() {
        return parseInt(this.getAttribute('tabindex') || '0', 10);
    }
    set tabIndex(value) {
        this.setAttribute('tabindex', value);
    }
    get htmlFor() {
        return this.getAttribute('for') || '';
    }
    set htmlFor(value) {
        this.setAttribute('for', value);
    }
    get classList() {
        const element = this;
        const read = () => element.className.split(/\s+/).filter(Boolean);
        const write = (names) => {
            element.className = names.join(' ');
        };
        return {
            contains: (name) => read().includes(name),
            add: (...names) => {
                const current = read();
                write(
                    current.concat(names.filter((n) => !current.includes(n))),
                );
            },
            remove: (...names) => {
                write(read().filter((n) => !names.includes(n)));
            },
        };
    }
    addEventListener(type, listener) {
        this._listeners.push([type, listener]);
    }
    removeEventListener(type, listener) {
        this._listeners = this._listeners.filter(
            ([t, l]) => t !== type || l !== listener,
        );
    }
    hasEventListener(type, listener) {
        return this._listeners.some(([t, l]) => t === type && l === listener);
    }
    dispatchEvent(event) {
        event.target ??= this;
        for (const [type, listener] of this._listeners.slice()) {
            if (type === event.type) {
                if (typeof listener === 'function') {
                    listener.call(this, event);
                } else {
                    listener.handleEvent(event);
                }
            }
        }
        return !event.defaultPrevented;
    }
    // As in a browser, a node not in the document cannot take focus.
    focus() {
        if (this.isConnected) {
            this.ownerDocument.activeElement = this;
        }
    }
    blur() {
        const doc = this.ownerDocument;
        if (doc.activeElement === this) {
            doc.activeElement = doc.body;
        }
    }
    click() {
        this.clickCount += 1;
    }
    setSelectionRange(start, end) {
        this.selectionStart = start;
        this.selectionEnd = end;
    }
    getBoundingClientRect() {
        return { ...this.rect, toJSON: () => this.rect };
    }
}
for (const [property, attribute] of Object.entries(REFLECTED)) {
    Object.defineProperty(Element.prototype, property, {
        get() {
            return this.getAttribute(attribute) || '';
        },
        set(value) {
            this.setAttribute(attribute, value);
        },
    });
}

// Boolean IDL attributes coerce whatever they are given, as in a browser.
for (const property of [
    'checked',
    'disabled',
    'indeterminate',
    'multiple',
    'selected',
]) {
    const key = '_' + property;
    Object.defineProperty(Element.prototype, property, {
        get() {
            return !!this[key];
        },
        set(value) {
            this[key] = !!value;
        },
    });
}

const optionsOf = (select) =>
    select.childNodes.filter((node) => node.nodeName === 'OPTION');

// As in a browser, a single-select with no selected option shows the first.
class HTMLSelectElement extends Element {
    get options() {
        return optionsOf(this);
    }
    get selectedIndex() {
        const options = optionsOf(this);
        const index = options.findIndex((option) => option.selected);
        return index === -1 && options.length ? 0 : index;
    }
    set selectedIndex(index) {
        optionsOf(this).forEach((option, i) => {
            option.selected = i === index;
        });
    }
    get value() {
        const option = optionsOf(this)[this.selectedIndex];
        return option ? option.value : '';
    }
    set value(value) {
        optionsOf(this).forEach((option) => {
            option.selected = option.value === String(value);
        });
    }
}

class Document extends Node {
    constructor() {
        super(null);
        this.ownerDocument = this;
        this.nodeType = 9;
        this.nodeName = '#document';
        this.documentElement = this.createElement('html');
        this.body = this.createElement('body');
        this.appendChild(this.documentElement);
        this.documentElement.appendChild(this.body);
        this.activeElement = this.body;
        this.hidden = true;
        this.execCommandResult = true;
        this.commands = [];
        this._listeners = [];
    }
    createElement(tagName) {
        if (tagName.toLowerCase() === 'select') {
            return new HTMLSelectElement(this, tagName);
        }
        return new Element(this, tagName);
    }
    createElementNS(_ns, tagName) {
        return new Element(this, tagName);
    }
    createTextNode(data) {
        return new Text(this, data);
    }
    createComment(data) {
        return new Comment(this, data);
    }
    createDocumentFragment() {
        const fragment = new Node(this);
        fragment.nodeType = 11;
        fragment.nodeName = '#document-fragment';
        return fragment;
    }
    createRange() {
        return {
            setStart(node, offset) {
                this.startContainer = node;
                this.startOffset = offset;
            },
            setEnd(node, offset) {
                this.endContainer = node;
                this.endOffset = offset;
            },
        };
    }
    execCommand(command) {
        this.commands.push(command);
        return this.execCommandResult;
    }
    addEventListener(type, listener) {
        this._listeners.push([type, listener]);
    }
    removeEventListener(type, listener) {
        this._listeners = this._listeners.filter(
            ([t, l]) => t !== type || l !== listener,
        );
    }
    get defaultView() {
        return globalThis.window;
    }
    elementFromPoint() {
        return this.pointElement || null;
    }
}

class SVGAnimatedString {}
class Range {}

Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'node', platform: 'linux', maxTouchPoints: 0 },
    configurable: true,
});

const document = new Document();

globalThis.document = document;
globalThis.Element = Element;
globalThis.SVGAnimatedString = SVGAnimatedString;
globalThis.Range = Range;
globalThis.MOBILE = false;
globalThis.getComputedStyle = () => ({
    boxSizing: 'content-box',
    getPropertyValue: () => '',
});
globalThis.window = {
    console,
    devicePixelRatio: 1,
    innerWidth: 1024,
    innerHeight: 768,
    getComputedStyle: globalThis.getComputedStyle,
    matchMedia: () => ({
        matches: false,
        addListener() {},
        addEventListener() {},
    }),
    addEventListener() {},
    removeEventListener() {},
};
globalThis.requestAnimationFrame ??= (fn) =>
    setTimeout(() => fn(Date.now()), 0);

await import('../../../source/Global.js');
const RunLoop = await import('../../../source/foundation/RunLoop.js');

RunLoop.setDidError((error) => {
    throw error;
});

const i18n = await import('../../../source/localisation/i18n.js');
const { Locale } = await import('../../../source/localisation/Locale.js');
i18n.addLocale(new Locale({ code: 'en', translations: {} }));
i18n.setLocale('en');

export { document, Element, RunLoop };

// --- Helpers ---------------------------------------------------------------

// Runs every queued RunLoop function (bindings, redraws, observers queued with
// .queue(), ...).
export const flush = () => RunLoop.flushAllQueues();

const { RootView } = await import('../../../source/views/RootView.js');

// The real RootView over the fake document, created on first use; views that
// need a RootView ancestor (ScrollView, PopOverView, ...) find it.
let rootView = null;
export const getRootView = () => (rootView ||= new RootView(document));

export const mount = (view) => {
    getRootView().insertView(view);
    flush();
    return view;
};

export const unmount = (view) => {
    view.detach();
    flush();
    return view;
};

// Depth-first search of the fake DOM below (and including) node.
export const findAll = (node, test) => {
    const results = [];
    const visit = (current) => {
        if (current.nodeType === 1 && test(current)) {
            results.push(current);
        }
        current.childNodes.forEach(visit);
    };
    visit(node);
    return results;
};

export const find = (node, test) => findAll(node, test)[0] || null;

export const byTag = (tagName) => (element) =>
    element.nodeName === tagName.toUpperCase();

export const byClass = (className) => (element) =>
    element.classList.contains(className);

export const childElements = (node) =>
    node.childNodes.filter((child) => child.nodeType === 1);

// The class names of an element or className string, as a sorted array, so
// assertions do not depend on the order the string is built in.
export const classes = (elementOrClassName) =>
    (typeof elementOrClassName === 'string'
        ? elementOrClassName
        : elementOrClassName.className
    )
        .split(/\s+/)
        .filter(Boolean)
        .sort();

// Stands in for GlobalKeyboardShortcuts (which pulls in the Squire-backed
// RichTextView) as ViewEventsController.kbShortcuts, recording what is
// registered and letting tests look handlers up or trigger them by key.
export const installShortcuts = async () => {
    const { ViewEventsController } =
        await import('../../../source/views/ViewEventsController.js');
    const shortcuts = {
        _shortcuts: {},
        inKBMode: false,
        triggered: [],
        register(key, object, method, ifInput) {
            (this._shortcuts[key] ||= []).push([object, method, ifInput]);
        },
        deregister(key, object, method) {
            const list = this._shortcuts[key] || [];
            const index = list.findIndex(
                ([o, m]) => o === object && m === method,
            );
            if (index > -1) {
                list.splice(index, 1);
            }
            if (!list.length) {
                delete this._shortcuts[key];
            }
        },
        getHandlerForKey(key) {
            const list = this._shortcuts[key];
            return list ? list[list.length - 1] : null;
        },
        set(key, value) {
            this[key] = value;
            return this;
        },
        trigger(event, accept) {
            const handler = this.getHandlerForKey(event.key);
            this.triggered.push(event.key);
            if (handler && (!accept || accept(handler))) {
                handler[0][handler[1]](event);
            }
        },
    };
    ViewEventsController.kbShortcuts = shortcuts;
    return shortcuts;
};

const { Event: OEvent } = await import('../../../source/foundation/Event.js');

// Fires an event at a view (as ViewEventsController would after looking up
// the target view) and returns it, so tests can check defaultPrevented and
// propagationStopped.
export const fire = (view, type, props) => {
    const event = new OEvent(type, view, { targetView: view, ...props });
    view.fire(type, event);
    return event;
};

// A key pressed in the view: keydown, then keyup.
export const press = (view, props) => {
    fire(view, 'keydown', props);
    return fire(view, 'keyup', props);
};

// Every instance of Type in the view tree below view, depth first.
export const findViews = (view, Type) =>
    view
        .get('childViews')
        .flatMap((child) => [
            ...(child instanceof Type ? [child] : []),
            ...findViews(child, Type),
        ]);

export const findView = (view, Type) => findViews(view, Type)[0] || null;
