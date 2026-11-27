import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { SVG_NS } from './fakeDOM.mjs';
import { bind, document, Element, Obj, RunLoop } from './helpers.mjs';

const {
    appendChildren,
    contains,
    create: el,
    cssStringFromKeyValue,
    forView,
    getAncestors,
    getPosition,
    getRawBoundingClientRect,
    nearest,
    setAttributes,
    setStyle,
    setStyles,
} = Element;

const nextFrame = () =>
    new Promise((resolve) => {
        setTimeout(resolve, 5);
    });

const childText = (node) =>
    node.childNodes.map((child) =>
        child.nodeType === 3 ? child.data : child.nodeName,
    );

describe('Element.create', () => {
    test('creates an element of the given tag', () => {
        const node = el('div');
        assert.equal(node.nodeName, 'DIV');
        assert.equal(node.ownerDocument, document);
        assert.equal(node.childNodes.length, 0);
    });

    test('parses an id and class names out of the tag', () => {
        const node = el('span#main.one.two');
        assert.equal(node.nodeName, 'SPAN');
        assert.equal(node.id, 'main');
        assert.equal(node.className, 'one two');
    });

    test('appends classes from the tag to a className prop', () => {
        const node = el('p.extra', { className: 'base' });
        assert.equal(node.className, 'base extra');
    });

    test(
        "does not modify the caller's props object",
        {
            todo: 'create() writes the id/classes parsed from the tag into the props object passed in, so reusing it leaks them into later elements',
        },
        () => {
            const props = { title: 'x' };
            el('div#a.b', props);
            assert.deepEqual(props, { title: 'x' });
            const second = el('div.c', props);
            assert.equal(second.className, 'c');
        },
    );

    test('takes children as the second argument', () => {
        const node = el('ul', [el('li'), el('li')]);
        assert.deepEqual(childText(node), ['LI', 'LI']);
    });

    test('turns strings and numbers into text nodes, skipping empty values', () => {
        const node = el('p', ['Hello ', null, el('b'), undefined, 42, false]);
        assert.deepEqual(childText(node), ['Hello ', 'B', '42']);
    });

    test('flattens nested arrays of children', () => {
        const node = el('div', [['a', ['b', 'c']], 'd']);
        assert.equal(node.textContent, 'abcd');
    });

    test('creates SVG elements in the SVG namespace', () => {
        const svg = el('svg', { class: 'icon' }, [el('path', { d: 'M0 0' })]);
        assert.equal(svg.namespaceURI, SVG_NS);
        assert.equal(svg.firstChild.namespaceURI, SVG_NS);
        assert.equal(svg.firstChild.getAttribute('d'), 'M0 0');
        // SVG className is an SVGAnimatedString; the class goes in baseVal
        assert.equal(svg.className.baseVal, 'icon');
        assert.equal(svg.get('class'), 'icon');
    });
});

describe('Element#set and Element#get', () => {
    test('sets text and html content directly', () => {
        const node = el('div', { text: '<b>' });
        assert.equal(node.textContent, '<b>');
        assert.equal(node.get('text'), '<b>');
        node.set('html', '<i>x</i>');
        assert.equal(node.innerHTML, '<i>x</i>');
    });

    test('maps for to htmlFor and stringifies direct properties', () => {
        const label = el('label', { for: 'field' });
        assert.equal(label.htmlFor, 'field');
        const input = el('input', { value: 5 });
        assert.equal(input.value, '5');
        input.set('value', null);
        assert.equal(input.value, '');
    });

    test('coerces boolean properties', () => {
        const input = el('input', { disabled: 'yes', checked: 0 });
        assert.equal(input.disabled, true);
        assert.equal(input.checked, false);
        assert.equal(input.get('disabled'), true);
        assert.equal(input.get('readOnly'), false);
    });

    test('sets other keys as string attributes', () => {
        const node = el('div', { 'data-count': 3, 'role': 'button' });
        assert.equal(node.getAttribute('data-count'), '3');
        assert.equal(node.get('role'), 'button');
        assert.equal(node.get('aria-label'), null);
    });

    test('removes an attribute set to null', () => {
        const node = el('div', { title: 'tip' });
        node.set('title', null);
        assert.equal(node.hasAttribute('title'), false);
    });

    test('adds to the class with +class', () => {
        const node = el('div.a');
        node.set('+class', 'b');
        assert.equal(node.className, 'a b');
    });

    test('applies a styles object', () => {
        const node = el('div', { styles: { top: 10, opacity: 0.5 } });
        assert.equal(node.style.top, '10px');
        assert.equal(node.style.opacity, 0.5);
    });

    test('replaces all children with children', () => {
        const node = el('div', ['old', el('span')]);
        node.set('children', ['new', el('em')]);
        assert.deepEqual(childText(node), ['new', 'EM']);
    });

    test('skips props whose value is undefined', () => {
        const node = el('div', { title: undefined });
        assert.equal(node.hasAttribute('title'), false);
    });
});

describe('Element.setAttributes', () => {
    test('routes on* handlers through the ViewEventsController', () => {
        const view = { fire() {} };
        const previous = forView(view);
        const events = [];
        const node = el('button', {
            onclick: (event) => events.push(event),
        });
        forView(previous);

        let bubbled = false;
        const parent = el('div', [node]);
        parent.addEventListener('click', () => {
            bubbled = true;
        });
        const event = new Event('click', { bubbles: true });
        node.dispatchEvent(event);

        assert.deepEqual(events, [event]);
        // The view current when the element was created is the target view.
        assert.equal(event.targetView, view);
        assert.equal(bubbled, false, 'propagation is stopped');
    });

    test('connects a binding to the attribute and registers it with the view', async () => {
        const source = new Obj({ label: 'first' });
        const registered = [];
        const previous = forView({
            registerBinding: (binding) => registered.push(binding),
        });
        const node = el('div', { title: bind(source, 'label') });
        forView(previous);
        RunLoop.flushAllQueues();

        assert.equal(node.getAttribute('title'), 'first');
        assert.equal(registered.length, 1);

        // Bindings to elements sync in the render queue, on the next frame
        source.set('label', 'second');
        RunLoop.flushAllQueues();
        await nextFrame();
        assert.equal(node.getAttribute('title'), 'second');
    });

    test('returns the element', () => {
        const node = el('div');
        assert.equal(setAttributes(node, { id: 'x' }), node);
    });
});

describe('Element.forView', () => {
    test('returns the previously set view', () => {
        const a = {};
        const b = {};
        const original = forView(a);
        assert.equal(forView(b), a);
        assert.equal(forView(original), b);
    });
});

describe('Element.appendChildren', () => {
    test('accepts a single child as well as an array', () => {
        const node = el('div');
        appendChildren(node, 'text');
        appendChildren(node, el('hr'));
        assert.deepEqual(childText(node), ['text', 'HR']);
    });
});

describe('Element.setStyle / setStyles', () => {
    test('adds px to numeric values except unitless properties', () => {
        const node = el('div');
        setStyles(node, { width: 20, zIndex: 3, opacity: 1, height: '50%' });
        assert.equal(node.style.width, '20px');
        assert.equal(node.style.zIndex, 3);
        assert.equal(node.style.opacity, 1);
        assert.equal(node.style.height, '50%');
    });

    test('camel-cases hyphenated names and maps float', () => {
        const node = el('div');
        setStyle(node, 'margin-top', 4);
        setStyle(node, 'float', 'left');
        assert.equal(node.style.marginTop, '4px');
        assert.equal(node.style.cssFloat, 'left');
    });

    test('ignores an undefined value', () => {
        const node = el('div');
        setStyle(node, 'color', 'red');
        setStyle(node, 'color', undefined);
        assert.equal(node.style.color, 'red');
    });
});

describe('Element.cssStringFromKeyValue', () => {
    test('serialises styles, hyphenating names and adding px', () => {
        assert.equal(
            cssStringFromKeyValue({
                marginLeft: 5,
                opacity: 0,
                zIndex: 2,
                color: 'red',
                display: undefined,
                userSelect: 'none',
            }),
            'margin-left:5px;opacity:0;z-index:2;color:red;user-select:none;',
        );
    });

    test('returns an empty string for no styles', () => {
        assert.equal(cssStringFromKeyValue({}), '');
    });
});

describe('Element tree helpers', () => {
    const tree = () => {
        const leaf = el('span');
        const middle = el('p', [leaf]);
        const top = el('section', [middle]);
        document.body.appendChild(top);
        return { top, middle, leaf };
    };

    test('contains is true for the node itself and descendants only', () => {
        const { top, middle, leaf } = tree();
        assert.equal(contains(top, top), true);
        assert.equal(contains(top, leaf), true);
        assert.equal(contains(leaf, middle), false);
        assert.equal(contains(top, el('div')), false);
    });

    test('nearest finds the closest match by tag name, starting with the node', () => {
        const { top, middle, leaf } = tree();
        assert.equal(nearest(leaf, 'p'), middle);
        assert.equal(nearest(leaf, 'SECTION'), top);
        assert.equal(nearest(middle, 'p'), middle);
    });

    test('nearest accepts a test function', () => {
        const { top, leaf } = tree();
        top.setAttribute('data-x', '1');
        assert.equal(
            nearest(leaf, (node) => node.getAttribute('data-x')),
            top,
        );
    });

    test('nearest returns null if nothing matches below the limit', () => {
        const { middle, leaf } = tree();
        assert.equal(nearest(leaf, 'section', middle), null);
        assert.equal(nearest(leaf, 'table'), null);
    });

    test('getAncestors lists from the root down to the node', () => {
        const { top, middle, leaf } = tree();
        assert.deepEqual(getAncestors(leaf), [
            document.documentElement,
            document.body,
            top,
            middle,
            leaf,
        ]);
    });
});

describe('Element.getPosition', () => {
    test('returns the bounding box relative to the page', () => {
        const node = el('div').setRect({
            top: 30,
            left: 20,
            width: 100,
            height: 50,
        });
        assert.deepEqual(getPosition(node), {
            top: 30,
            left: 20,
            width: 100,
            height: 50,
        });
    });

    test('is relative to an ancestor, accounting for its scroll', () => {
        const node = el('div').setRect({ top: 130, left: 40 });
        const ancestor = el('div', [node]).setRect({ top: 100, left: 10 });
        ancestor.scrollTop = 200;
        ancestor.scrollLeft = 5;
        const position = getPosition(node, ancestor);
        assert.equal(position.top, 230);
        assert.equal(position.left, 35);
    });

    test('uses the root element scroll when relative to the body', () => {
        const node = el('div').setRect({ top: 50, left: 0 });
        document.body.appendChild(node);
        document.documentElement.scrollTop = 1000;
        try {
            assert.equal(getPosition(node, document.body).top, 1050);
        } finally {
            document.documentElement.scrollTop = 0;
        }
    });
});

describe('Element.getRawBoundingClientRect', () => {
    test('returns the rect unchanged without CSS zoom', () => {
        const node = el('div').setRect({ top: 10, width: 40 });
        const rect = getRawBoundingClientRect(node);
        assert.equal(rect.top, 10);
        assert.equal(rect.width, 40);
    });

    test('divides out the element CSS zoom', () => {
        const node = el('div').setRect({
            top: 10,
            left: 20,
            width: 40,
            height: 8,
        });
        node.currentCSSZoom = 2;
        assert.deepEqual(getRawBoundingClientRect(node), {
            top: 5,
            left: 10,
            width: 20,
            height: 4,
        });
    });

    test('uses the zoom of the parent of a range’s common ancestor', () => {
        const parent = el('div');
        parent.currentCSSZoom = 4;
        const text = document.createTextNode('x');
        parent.appendChild(text);
        const range = new globalThis.Range();
        range.commonAncestorContainer = text;
        range.getBoundingClientRect = () => ({
            top: 40,
            height: 8,
            toJSON: () => ({ top: 40, height: 8 }),
        });
        assert.deepEqual(getRawBoundingClientRect(range), {
            top: 10,
            height: 2,
        });
    });
});
