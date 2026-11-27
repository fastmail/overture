import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    captureErrors,
    flush,
    makeEvent,
    makeRoot,
    textOf,
} from './helpers.mjs';

const {
    View,
    peekId,
    POSITION_SAME,
    POSITION_DISCONNECTED,
    POSITION_PRECEDING,
    POSITION_FOLLOWING,
    POSITION_CONTAINS,
    POSITION_CONTAINED_BY,
} = await import('../../source/views/View.js');
const { activeViews } = await import('../../source/views/activeViews.js');
const { create: el } = await import('../../source/dom/Element.js');
const { Obj } = await import('../../source/foundation/Object.js');
const { bind } = await import('../../source/foundation/Binding.js');
const { Class, isDestroyed } = await import('../../source/core/Core.js');

// Records lifecycle callbacks in order, tagged with the view's name.
const makeLoggingView = (name, log, mixin) =>
    new View(
        Object.assign(
            {
                willEnterDocument() {
                    log.push(name + ':willEnter');
                    return View.prototype.willEnterDocument.call(this);
                },
                didEnterDocument() {
                    log.push(name + ':didEnter');
                    return View.prototype.didEnterDocument.call(this);
                },
                willLeaveDocument() {
                    log.push(name + ':willLeave');
                    return View.prototype.willLeaveDocument.call(this);
                },
                didLeaveDocument() {
                    log.push(name + ':didLeave');
                    return View.prototype.didLeaveDocument.call(this);
                },
            },
            mixin,
        ),
    );

const childIds = (view) => view.get('childViews').map((v) => v.get('id'));
const layerIds = (layer) => layer.childNodes.map((node) => node.id);

describe('View construction', () => {
    test('assigns sequential ids, which peekId predicts', () => {
        const expected = peekId();
        const a = new View();
        const b = new View();
        assert.equal(a.get('id'), expected);
        assert.notEqual(a.get('id'), b.get('id'));
        assert.match(b.get('id'), /^v\d+$/);
    });

    test('keeps an id given in the mixin', () => {
        assert.equal(new View({ id: 'custom' }).get('id'), 'custom');
    });

    test('adopts child views passed in the mixin', () => {
        const a = new View();
        const b = new View();
        const parent = new View({ childViews: [a, b] });
        assert.equal(a.get('parentView'), parent);
        assert.equal(b.get('parentView'), parent);
        assert.deepEqual(new View().get('childViews'), []);
    });

    test('starts unrendered and out of the document', () => {
        const view = new View();
        assert.equal(view.get('isRendered'), false);
        assert.equal(view.get('isInDocument'), false);
        assert.equal(view.get('parentView'), null);
    });
});

describe('View rendering', () => {
    test('creates a layer from layerTag, id, className and layerStyles', () => {
        const view = new View({
            id: 'main',
            layerTag: 'section',
            className: 'v-Thing is-on',
            layout: { top: 10, width: '50%' },
        });
        view.render();
        const layer = view.get('layer');
        assert.equal(view.get('isRendered'), true);
        assert.equal(layer.nodeName, 'SECTION');
        assert.equal(layer.id, 'main');
        assert.equal(layer.className, 'v-Thing is-on');
        assert.equal(layer.style.position, 'relative');
        assert.equal(layer.style.top, '10px');
        assert.equal(layer.style.width, '50%');
    });

    test('positioning and layout combine into layerStyles', () => {
        const view = new View({
            positioning: 'absolute',
            layout: { left: 0, zIndex: 2 },
        });
        assert.deepEqual(view.get('layerStyles'), {
            position: 'absolute',
            left: 0,
            zIndex: 2,
        });
    });

    test('sets ARIA attributes, with role unprefixed', () => {
        const view = new View({
            ariaAttributes: { role: 'menu', label: 'Actions' },
        });
        const layer = view.render().get('layer');
        assert.equal(layer.getAttribute('role'), 'menu');
        assert.equal(layer.getAttribute('aria-label'), 'Actions');
    });

    test('calls didCreateLayer with the new layer', () => {
        let seen = null;
        const view = new View({
            didCreateLayer(layer) {
                seen = layer;
            },
        });
        view.render();
        assert.equal(seen, view.get('layer'));
    });

    test('draws child views by default', () => {
        const a = new View({ className: 'a' });
        const b = new View({ className: 'b' });
        const parent = new View({ childViews: [a, b] }).render();
        const layer = parent.get('layer');
        assert.deepEqual(layerIds(layer), [a.get('id'), b.get('id')]);
        assert.equal(a.get('isRendered'), true);
    });

    test('appends what draw returns, registering any views in it', () => {
        const child = new View({ className: 'child' });
        const view = new View({
            draw() {
                return [el('h1', { text: 'Title' }), 'loose text', child];
            },
        }).render();
        const layer = view.get('layer');
        assert.equal(layer.childNodes.length, 3);
        assert.equal(layer.firstChild.textContent, 'Title');
        assert.equal(layer.childNodes[1].nodeType, 3);
        assert.equal(child.get('parentView'), view);
        assert.deepEqual(view.get('childViews'), [child]);
        assert.equal(layer.lastChild, child.get('layer'));
    });

    test('views nested inside elements in draw become child views', () => {
        const inner = new View();
        const view = new View({
            draw() {
                return [el('div.wrapper', [el('span'), inner])];
            },
        }).render();
        assert.deepEqual(view.get('childViews'), [inner]);
        const wrapper = view.get('layer').firstChild;
        assert.equal(wrapper.lastChild, inner.get('layer'));
    });

    test('render is a no-op once rendered', () => {
        let draws = 0;
        const view = new View({
            draw() {
                draws += 1;
                return [];
            },
        });
        view.render().render();
        assert.equal(draws, 1);
    });
});

describe('View insertion into the document', () => {
    test('a view inserted into a live tree enters the document', () => {
        const root = makeRoot(View);
        const log = [];
        const child = makeLoggingView('child', log);
        root.insertView(child);
        assert.equal(child.get('isInDocument'), true);
        assert.equal(child.get('parentView'), root);
        assert.equal(activeViews.get(child.get('id')), child);
        assert.equal(root.get('layer').lastChild, child.get('layer'));
        assert.deepEqual(log, ['child:willEnter', 'child:didEnter']);
    });

    test('enter/leave callbacks visit the whole subtree in order', () => {
        const root = makeRoot(View);
        const log = [];
        const grandchild = makeLoggingView('grandchild', log);
        const child = makeLoggingView('child', log, {
            childViews: [grandchild],
        });
        root.insertView(child);
        assert.deepEqual(log, [
            'child:willEnter',
            'grandchild:willEnter',
            'child:didEnter',
            'grandchild:didEnter',
        ]);
        assert.equal(grandchild.get('isInDocument'), true);

        log.length = 0;
        root.removeView(child);
        assert.deepEqual(log, [
            'child:willLeave',
            'grandchild:willLeave',
            'child:didLeave',
            'grandchild:didLeave',
        ]);
        assert.equal(grandchild.get('isInDocument'), false);
        assert.equal(activeViews.has(grandchild.get('id')), false);
    });

    test('inserting into an unrendered parent only records the child', () => {
        const parent = new View();
        const child = new View();
        parent.insertView(child);
        assert.deepEqual(parent.get('childViews'), [child]);
        assert.equal(child.get('isRendered'), false);
        assert.equal(child.get('isInDocument'), false);
    });

    test('inserting into a rendered parent outside the document renders but does not enter', () => {
        const parent = new View().render();
        const child = new View();
        parent.insertView(child);
        assert.equal(child.get('isRendered'), true);
        assert.equal(child.get('isInDocument'), false);
        assert.equal(parent.get('layer').firstChild, child.get('layer'));
    });

    test('insertView positions relative to a sibling view', () => {
        const root = makeRoot(View);
        const a = new View({ id: 'a' });
        const b = new View({ id: 'b' });
        const c = new View({ id: 'c' });
        const d = new View({ id: 'd' });
        root.insertView(a).insertView(b);
        root.insertView(c, a, 'after');
        root.insertView(d, a, 'before');
        assert.deepEqual(childIds(root), ['d', 'a', 'c', 'b']);
        assert.deepEqual(layerIds(root.get('layer')), ['d', 'a', 'c', 'b']);
    });

    test("insertView 'top' prepends to both childViews and the layer", () => {
        const root = makeRoot(View);
        root.insertView(new View({ id: 'x' }));
        root.insertView(new View({ id: 'y' }), null, 'top');
        assert.deepEqual(childIds(root), ['y', 'x']);
        assert.deepEqual(layerIds(root.get('layer')), ['y', 'x']);
    });

    test('before/after with no reference anchor on existing child views', () => {
        // The children live inside a wrapper, so anchoring on the parent's
        // own layer would put the new view in the wrong place.
        let wrapper;
        const parent = new View({
            draw() {
                return [(wrapper = el('div.wrapper')), el('footer')];
            },
        });
        const root = makeRoot(View);
        root.insertView(parent);
        parent.insertView(new View({ id: 'm' }), wrapper);
        parent.insertView(new View({ id: 'first' }), null, 'before');
        parent.insertView(new View({ id: 'last' }), null, 'after');
        assert.deepEqual(childIds(parent), ['first', 'm', 'last']);
        assert.deepEqual(layerIds(wrapper), ['first', 'm', 'last']);
        assert.equal(parent.get('layer').lastChild.nodeName, 'FOOTER');
    });

    test('before/after with no reference and no children just appends', () => {
        const root = makeRoot(View);
        const child = new View();
        root.insertView(child, null, 'before');
        assert.deepEqual(root.get('childViews'), [child]);
        assert.equal(root.get('layer').lastChild, child.get('layer'));
    });

    test('insertView moves a view from its old parent', () => {
        const root = makeRoot(View);
        const p1 = new View();
        const p2 = new View();
        root.insertView(p1).insertView(p2);
        const child = new View();
        p1.insertView(child);
        p2.insertView(child);
        assert.deepEqual(p1.get('childViews'), []);
        assert.deepEqual(p2.get('childViews'), [child]);
        assert.equal(p1.get('layer').childNodes.length, 0);
        assert.equal(child.get('layer').parentNode, p2.get('layer'));
        assert.equal(child.get('isInDocument'), true);
    });

    test('inserting a view into its current parent is a no-op', () => {
        const root = makeRoot(View);
        const a = new View();
        const b = new View();
        root.insertView(a).insertView(b);
        root.insertView(a, b, 'after');
        assert.deepEqual(root.get('childViews'), [a, b]);
    });

    test('insertView notifies childViews observers', () => {
        const parent = new View();
        let changes = 0;
        parent.addObserverForKey(
            'childViews',
            {
                fn() {
                    changes += 1;
                },
            },
            'fn',
        );
        parent.insertView(new View());
        assert.equal(changes, 1);
    });
});

describe('View removal', () => {
    test('removeView takes the view out of the tree and DOM', () => {
        const root = makeRoot(View);
        const child = new View();
        root.insertView(child);
        root.removeView(child);
        assert.deepEqual(root.get('childViews'), []);
        assert.equal(child.get('parentView'), null);
        assert.equal(child.get('layer').parentNode, null);
        assert.equal(child.get('isInDocument'), false);
        assert.equal(child.get('isRendered'), true, 'layer kept for reuse');
    });

    test('removeView ignores views that are not children', () => {
        const root = makeRoot(View);
        const stranger = new View();
        const other = new View();
        root.insertView(other);
        root.removeView(stranger);
        assert.deepEqual(root.get('childViews'), [other]);
    });

    test('detach removes a view from its parent, and is safe without one', () => {
        const root = makeRoot(View);
        const child = new View();
        root.insertView(child);
        child.detach();
        assert.equal(child.get('parentView'), null);
        assert.deepEqual(root.get('childViews'), []);
        assert.doesNotThrow(() => child.detach());
    });

    test('removed views can be reinserted', () => {
        const root = makeRoot(View);
        const child = new View({ className: 'one' });
        root.insertView(child);
        root.removeView(child);
        child.set('className', 'two');
        flush();
        assert.equal(child.get('layer').className, 'one', 'not redrawn yet');
        root.insertView(child);
        assert.equal(child.get('layer').className, 'two');
        assert.equal(child.get('isInDocument'), true);
    });

    test('removing a view while it is entering the document is reported', () => {
        const errors = captureErrors();
        const root = makeRoot(View);
        const grandchild = new View({
            willEnterDocument() {
                root.removeView(child);
                return View.prototype.willEnterDocument.call(this);
            },
        });
        const child = new View({ childViews: [grandchild] });
        root.insertView(child);
        assert.equal(errors.length, 1);
        assert.match(errors[0].message, /View removed while entering document/);
    });
});

describe('View replaceView', () => {
    const setup = () => {
        const root = makeRoot(View);
        const a = new View({ id: 'ra' });
        const b = new View({ id: 'rb' });
        const c = new View({ id: 'rc' });
        root.insertView(a).insertView(b).insertView(c);
        return { root, a, b, c };
    };

    test('puts the new view in the old one’s place', () => {
        const { root, b } = setup();
        const n = new View({ id: 'rn' });
        root.replaceView(n, b);
        assert.deepEqual(childIds(root), ['ra', 'rn', 'rc']);
        assert.deepEqual(layerIds(root.get('layer')), ['ra', 'rn', 'rc']);
        assert.equal(b.get('parentView'), null);
        assert.equal(b.get('isInDocument'), false);
        assert.equal(n.get('isInDocument'), true);
    });

    test('with no new view, removes the old one', () => {
        const { root, b } = setup();
        root.replaceView(null, b);
        assert.deepEqual(childIds(root), ['ra', 'rc']);
    });

    test('with no old view, appends the new one', () => {
        const { root } = setup();
        root.replaceView(new View({ id: 'rn' }), null);
        assert.deepEqual(childIds(root), ['ra', 'rb', 'rc', 'rn']);
    });

    test('does nothing if the old view is not a child', () => {
        const { root } = setup();
        const n = new View();
        root.replaceView(n, new View());
        assert.deepEqual(childIds(root), ['ra', 'rb', 'rc']);
        assert.equal(n.get('parentView'), null);
    });

    test('replacing with a sibling moves it without leaving the old view behind', () => {
        const errors = captureErrors();
        const { root, a, c } = setup();
        root.replaceView(a, c);
        assert.deepEqual(childIds(root), ['rb', 'ra']);
        assert.deepEqual(layerIds(root.get('layer')), ['rb', 'ra']);
        assert.equal(c.get('parentView'), null);
        assert.deepEqual(errors, []);
    });
});

describe('View destroy', () => {
    test('refuses to destroy a view in the document', () => {
        const root = makeRoot(View);
        const child = new View();
        root.insertView(child);
        assert.throws(() => child.destroy(), /Cannot destroy a view/);
    });

    test('destroys child views and tears down the layer', () => {
        const destroyedLayers = [];
        const child = new View({
            willDestroyLayer(layer) {
                destroyedLayers.push(layer);
                return View.prototype.willDestroyLayer.call(this, layer);
            },
        });
        const parent = new View({ childViews: [child] }).render();
        const childLayer = child.get('layer');
        parent.destroy();
        assert.equal(isDestroyed(child), true);
        assert.equal(isDestroyed(parent), true);
        assert.deepEqual(destroyedLayers, [childLayer]);
        assert.equal(child.get('isRendered'), false);
    });
});

describe('View redrawing', () => {
    test('className changes redraw in the render queue when in the document', () => {
        const root = makeRoot(View);
        const view = new View({ className: 'a' });
        root.insertView(view);
        view.set('className', 'b');
        assert.equal(view.get('layer').className, 'a');
        flush();
        assert.equal(view.get('layer').className, 'b');
    });

    test('a computed className tracks its dependencies', () => {
        const root = makeRoot(View);
        const view = new View({
            isOn: false,
            className: function () {
                return 'v-T' + (this.get('isOn') ? ' is-on' : '');
            }.property('isOn'),
        });
        root.insertView(view);
        view.set('isOn', true);
        flush();
        assert.equal(view.get('layer').className, 'v-T is-on');
    });

    test('changes to an unrendered view need no redraw', () => {
        const view = new View({ className: 'a' });
        view.set('className', 'b');
        view.render();
        assert.equal(view.get('layer').className, 'b');
        assert.equal(view._needsRedraw, null);
    });

    test('changes out of the document are drawn on entering it', () => {
        const view = new View({ className: 'a' }).render();
        view.set('className', 'b');
        flush();
        assert.equal(view.get('layer').className, 'a');
        makeRoot(View).insertView(view);
        assert.equal(view.get('layer').className, 'b');
    });

    test('layout changes rewrite the style attribute and resize', () => {
        const root = makeRoot(View);
        let resized = 0;
        const view = new View({
            layout: { top: 0 },
            didResize() {
                resized += 1;
                return View.prototype.didResize.call(this);
            },
        });
        root.insertView(view);
        view.set('layout', { top: 5, height: 20 });
        flush();
        assert.equal(
            view.get('layer').style.cssText,
            'position:relative;top:5px;height:20px;',
        );
        assert.equal(resized, 1);
    });

    test('ariaAttributes changes add, replace and remove attributes', () => {
        const root = makeRoot(View);
        const view = new View({
            ariaAttributes: { role: 'menu', label: 'A', hidden: 'true' },
        });
        root.insertView(view);
        view.set('ariaAttributes', { label: 'B', expanded: 'false' });
        flush();
        const layer = view.get('layer');
        assert.equal(layer.getAttribute('role'), null);
        assert.equal(layer.getAttribute('aria-hidden'), null);
        assert.equal(layer.getAttribute('aria-label'), 'B');
        assert.equal(layer.getAttribute('aria-expanded'), 'false');

        view.set('ariaAttributes', null);
        flush();
        assert.equal(layer.getAttribute('aria-label'), null);
        assert.equal(layer.getAttribute('aria-expanded'), null);
    });

    test('redraw receives the first old value when a property changes twice', () => {
        const root = makeRoot(View);
        const seen = [];
        const view = new View({
            label: 'one',
            labelNeedsRedraw: function (self, property, oldValue) {
                this.propertyNeedsRedraw(self, property, oldValue);
            }.observes('label'),
            redrawLabel(layer, oldValue) {
                seen.push([oldValue, this.get('label')]);
            },
        });
        root.insertView(view);
        view.set('label', 'two').set('label', 'three');
        flush();
        assert.deepEqual(seen, [['one', 'three']]);
    });

    test('suspended views defer redraws until resumed', () => {
        const root = makeRoot(View);
        const view = new View({ className: 'a' });
        root.insertView(view);
        view.suspend();
        view.set('className', 'b');
        flush();
        assert.equal(view.get('layer').className, 'a');
        view.resume();
        flush();
        assert.equal(view.get('layer').className, 'b');
    });

    test('a destroyed view does not redraw', () => {
        const view = new View({ className: 'a' }).render();
        view.set('className', 'b');
        view.destroy();
        assert.doesNotThrow(() => view.redraw());
    });

    test('viewNeedsRedraw redraws the whole layer, replacing child views', () => {
        const root = makeRoot(View);
        let label = 'first';
        let drawnChild;
        const view = new View({
            draw() {
                drawnChild = new View({ className: label });
                return [el('p', { text: label }), drawnChild];
            },
        });
        root.insertView(view);
        const oldChild = drawnChild;
        label = 'second';
        view.viewNeedsRedraw();
        flush();
        assert.equal(textOf(view.get('layer')), 'second');
        assert.equal(isDestroyed(oldChild), true);
        assert.deepEqual(view.get('childViews'), [drawnChild]);
        assert.equal(drawnChild.get('isInDocument'), true);
    });
});

describe('View bindings and syncOnlyInDocument', () => {
    test('bindings stay suspended until the view is rendered', () => {
        const source = new Obj({ title: 'one' });
        const view = new View({ title: bind(source, 'title') });
        flush();
        assert.equal(view.get('title'), 'one', 'initial sync on connect');
        source.set('title', 'two');
        flush();
        assert.equal(view.get('title'), 'one');
        view.render();
        flush();
        assert.equal(view.get('title'), 'two');
    });

    test('bindings pause while out of the document and resync on entry', () => {
        const root = makeRoot(View);
        const source = new Obj({ title: 'one' });
        const view = new View({ title: bind(source, 'title') });
        root.insertView(view);
        flush();
        root.removeView(view);
        source.set('title', 'two');
        flush();
        assert.equal(view.get('title'), 'one');
        root.insertView(view);
        flush();
        assert.equal(view.get('title'), 'two');
    });

    test('with syncOnlyInDocument false, bindings sync immediately', () => {
        const source = new Obj({ title: 'one' });
        const view = new View({
            syncOnlyInDocument: false,
            title: bind(source, 'title'),
        });
        flush();
        assert.equal(view.get('title'), 'one');
    });
});

describe('View dimensions', () => {
    test('px values are zero out of the document', () => {
        const view = new View().render();
        view.get('layer').offsetWidth = 100;
        assert.deepEqual(view.get('pxLayout'), {
            top: 0,
            left: 0,
            width: 0,
            height: 0,
        });
        assert.equal(view.get('pxWidth'), 0);
    });

    test('pxLayout sums offsets up to the parent layer', () => {
        const root = makeRoot(View);
        const parent = new View();
        root.insertView(parent);
        const child = new View();
        parent.insertView(child);
        const layer = child.get('layer');
        Object.assign(layer, {
            offsetTop: 7,
            offsetLeft: 3,
            offsetWidth: 50,
            offsetHeight: 20,
            offsetParent: parent.get('layer'),
        });
        child.didResize();
        assert.deepEqual(child.get('pxLayout'), {
            top: 7,
            left: 3,
            width: 50,
            height: 20,
        });
        assert.equal(child.get('pxTop'), 7);
        assert.equal(child.get('pxLeft'), 3);
        assert.deepEqual(child.get('visibleRect'), {
            x: 0,
            y: 0,
            width: 50,
            height: 20,
        });
    });

    test('didResize propagates to children in the document only', () => {
        const resized = [];
        const make = (name) =>
            new View({
                didResize() {
                    resized.push(name);
                    return View.prototype.didResize.call(this);
                },
            });
        const inDoc = make('in');
        const outOfDoc = make('out');
        const root = makeRoot(View);
        root.insertView(inDoc);
        // A child recorded but never entered (parent not rendered).
        const detachedParent = new View({ childViews: [outOfDoc] });
        root.didResize();
        detachedParent.didResize();
        assert.deepEqual(resized, ['in']);
    });
});

describe('View tree queries', () => {
    test('compareViewTreePosition', () => {
        const a = new View();
        const a1 = new View();
        const a2 = new View();
        const a1x = new View();
        a.insertView(a1).insertView(a2);
        a1.insertView(a1x);
        const loner = new View();

        assert.equal(a.compareViewTreePosition(a), POSITION_SAME);
        assert.equal(a.compareViewTreePosition(a1x), POSITION_CONTAINS);
        assert.equal(a1x.compareViewTreePosition(a), POSITION_CONTAINED_BY);
        assert.equal(a1.compareViewTreePosition(a2), POSITION_PRECEDING);
        assert.equal(a2.compareViewTreePosition(a1), POSITION_FOLLOWING);
        assert.equal(a1x.compareViewTreePosition(a2), POSITION_PRECEDING);
        assert.equal(a2.compareViewTreePosition(a1x), POSITION_FOLLOWING);
        assert.equal(a.compareViewTreePosition(loner), POSITION_DISCONNECTED);
        assert.equal(a1x.compareViewTreePosition(loner), POSITION_DISCONNECTED);
    });

    test('getParent finds the nearest ancestor of a type', () => {
        const Special = Class({ Name: 'Special', Extends: View });
        const outer = new Special();
        const middle = new View();
        const inner = new View();
        outer.insertView(middle);
        middle.insertView(inner);
        assert.equal(inner.getParent(Special), outer);
        assert.equal(inner.getParent(View), middle);
        assert.equal(outer.getParent(View), null);
    });

    test('getParentWhere finds the nearest matching ancestor', () => {
        const outer = new View({ marker: true });
        const middle = new View();
        const inner = new View();
        outer.insertView(middle);
        middle.insertView(inner);
        assert.equal(
            inner.getParentWhere((v) => v.get('marker')),
            outer,
        );
        assert.equal(
            inner.getParentWhere(() => false),
            null,
        );
    });
});

describe('View events', () => {
    test('events bubble from a view to its ancestors', () => {
        const seen = [];
        const parent = new View({
            onClick: function (event) {
                seen.push(['parent', event.type]);
            }.on('click'),
        });
        const child = new View({
            onClick: function () {
                seen.push(['child']);
            }.on('click'),
        });
        parent.insertView(child);
        assert.equal(child.get('nextEventTarget'), parent);
        child.fire('click', makeEvent('click'));
        assert.deepEqual(seen, [['child'], ['parent', 'click']]);
    });

    test('stopPropagation stops bubbling', () => {
        let parentSaw = false;
        const parent = new View({
            onClick: function () {
                parentSaw = true;
            }.on('click'),
        });
        const child = new View({
            onClick: function (event) {
                event.stopPropagation();
            }.on('click'),
        });
        parent.insertView(child);
        child.fire('click', makeEvent('click'));
        assert.equal(parentSaw, false);
    });

    test('handleEvent dispatches to the view owning the event target', () => {
        const root = makeRoot(View);
        const seen = [];
        const view = new View({
            draw() {
                return [el('button')];
            },
            onKey: function (event) {
                seen.push(event.targetView);
            }.on('keydown'),
        });
        root.insertView(view);
        const button = view.get('layer').firstChild;
        view.handleEvent(makeEvent('keydown', { target: button }));
        assert.deepEqual(seen, [view]);
    });

    test('on* attributes in draw route events through the view', () => {
        const root = makeRoot(View);
        const seen = [];
        const view = new View({
            draw() {
                return [
                    el('button', {
                        onclick: (event) => seen.push(['inline', event.type]),
                    }),
                ];
            },
            onClick: function () {
                seen.push(['view']);
            }.on('click'),
        });
        root.insertView(view);
        const button = view.get('layer').firstChild;
        const event = makeEvent('click', { target: button });
        button.dispatchEvent(event);
        assert.deepEqual(seen, [['inline', 'click'], ['view']]);
        assert.equal(event.propagationStopped, true);
    });

    test('getShortcutTarget defaults to null', () => {
        assert.equal(new View().getShortcutTarget('k'), null);
    });
});
