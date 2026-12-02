import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { document, flush, makeEvent } from '../helpers.mjs';

const { View } = await import('../../../source/views/View.js');
const { RootView } = await import('../../../source/views/RootView.js');
const { ViewEventsController } =
    await import('../../../source/views/ViewEventsController.js');
const { PopOverView } =
    await import('../../../source/views/panels/PopOverView.js');

const isRegistered = (target) =>
    ViewEventsController._eventTargets.some(([, t]) => t === target);

/*
    A 1000x800 root holding a button-like view at (100,50), 80x20, to align
    pop overs with.
*/
const setup = () => {
    const node = document.createElement('div');
    document.body.appendChild(node);
    Object.assign(node, { offsetWidth: 1000, offsetHeight: 800 });
    const root = new RootView(node);
    const anchor = new View();
    root.insertView(anchor);
    anchor.get('layer').rect = { top: 50, left: 100, width: 80, height: 20 };
    const popOver = new PopOverView();
    const content = new View({ className: 'content' });
    const show = (options) =>
        popOver.show(
            Object.assign({ view: content, alignWithView: anchor }, options),
        );
    // The pop over's own nodes: [aFlex, popOver [callout], bFlex].
    const parts = () => {
        const [aFlex, box, bFlex] = popOver.get('layer').childNodes;
        return { aFlex, box, bFlex, callout: box.firstChild };
    };
    return { root, anchor, popOver, content, show, parts };
};

describe('PopOverView show and hide', () => {
    test('shows its content in the root, modally', () => {
        const { root, popOver, content, show, parts } = setup();
        show();
        assert.equal(popOver.get('isVisible'), true);
        assert.equal(popOver.get('parentView'), root);
        assert.equal(popOver.get('isInDocument'), true);
        assert.equal(content.get('layer').parentNode, parts().box);
        assert.equal(isRegistered(popOver.get('eventHandler')), true);
        assert.equal(popOver.get('layer').getAttribute('aria-modal'), 'true');
        popOver.hide();
    });

    test('is a dialog, labelled if asked, unless events outside are allowed', () => {
        const { popOver, show } = setup();
        show({ ariaLabelledBy: 'menu-button' });
        flush();
        const layer = popOver.get('layer');
        assert.equal(layer.getAttribute('role'), 'dialog');
        assert.equal(layer.getAttribute('aria-labelledby'), 'menu-button');
        show({ allowEventsOutside: true });
        flush();
        assert.equal(layer.getAttribute('role'), null);
        assert.equal(layer.getAttribute('aria-modal'), null);
        popOver.hide();
    });

    test('a dialog is named after the view it is aligned with', () => {
        const { popOver, anchor, show } = setup();
        anchor.set('label', 'Create folder');
        show();
        flush();
        const layer = popOver.get('layer');
        assert.equal(layer.getAttribute('aria-labelledby'), anchor.get('id'));
        show({ ariaLabel: 'Pick a colour' });
        flush();
        assert.equal(layer.getAttribute('aria-label'), 'Pick a colour');
        popOver.hide();
    });

    test('a dialog takes focus, unless its content already has it', () => {
        const { popOver, content, show } = setup();
        show();
        flush();
        assert.ok(document.activeElement === content.get('layer'));
        popOver.hide();

        const input = document.createElement('input');
        show();
        content.get('layer').appendChild(input);
        input.focus();
        flush();
        assert.ok(document.activeElement === input);
        popOver.hide();
    });

    test('a dialog leaves focus in a text field, but not a checkbox', () => {
        const { root, popOver, content, show } = setup();
        const field = document.createElement('input');
        root.get('layer').appendChild(field);
        field.focus();
        show();
        flush();
        assert.ok(document.activeElement === field);
        popOver.hide();

        field.type = 'checkbox';
        field.focus();
        show();
        flush();
        assert.ok(document.activeElement === content.get('layer'));
        popOver.hide();
    });

    test('hide removes it and its content and calls onHide', () => {
        const { root, popOver, content, show } = setup();
        const hidden = [];
        show({ onHide: (options, view) => hidden.push([options.view, view]) });
        popOver.hide();
        assert.equal(popOver.get('isVisible'), false);
        assert.equal(popOver.get('parentView'), null);
        assert.equal(root.get('childViews').includes(popOver), false);
        assert.equal(content.get('parentView'), null);
        assert.equal(isRegistered(popOver.get('eventHandler')), false);
        assert.equal(popOver.get('options'), null);
        assert.deepEqual(hidden, [[content, popOver]]);
        // Hiding again is a no-op.
        popOver.hide();
        assert.equal(hidden.length, 1);
    });

    test('showing again replaces the previous pop over', () => {
        const { popOver, show } = setup();
        const hidden = [];
        show({ onHide: () => hidden.push('first') });
        const second = new View();
        show({ view: second, onHide: () => hidden.push('second') });
        assert.deepEqual(hidden, ['first']);
        assert.deepEqual(popOver.get('childViews'), [second]);
        popOver.hide();
    });

    test('will not show for a view outside the document', () => {
        const { popOver, show } = setup();
        const hidden = [];
        show({
            alignWithView: new View(),
            onHide: () => hidden.push(true),
        });
        assert.equal(popOver.get('isVisible'), false);
        assert.deepEqual(hidden, [true]);
    });

    test('hides when the view it is aligned with leaves the document', () => {
        const { root, anchor, popOver, show } = setup();
        show();
        root.removeView(anchor);
        flush();
        assert.equal(popOver.get('isVisible'), false);
    });

    test('allowEventsOutside skips the modal event handler', () => {
        const { popOver, show } = setup();
        show({ allowEventsOutside: true });
        assert.equal(isRegistered(popOver.get('eventHandler')), false);
        popOver.hide();
    });
});

describe('PopOverView positioning', () => {
    test('below and left-aligned by default', () => {
        const { popOver, show, parts } = setup();
        show({ offsetTop: 4, offsetLeft: 2, showCallout: true });
        assert.equal(
            popOver.get('className'),
            'v-PopOverContainer v-PopOverContainer--pb v-PopOverContainer--al',
        );
        assert.equal(popOver.get('layer').style.marginTop, '74px');
        const { aFlex, bFlex, callout } = parts();
        assert.equal(aFlex.className, 'v-PopOverContainer-left');
        assert.equal(aFlex.style.flex, '0 1 102px');
        assert.equal(bFlex.style.flex, '1 0 0');
        assert.equal(callout.style.display, undefined);
        popOver.hide();
    });

    test('above, right-aligned, without a callout', () => {
        const { popOver, show, parts } = setup();
        show({ positionToThe: 'top', alignEdge: 'right', className: 'x' });
        assert.equal(
            popOver.get('className'),
            'v-PopOverContainer v-PopOverContainer--pt v-PopOverContainer--ar x',
        );
        assert.equal(popOver.get('layer').style.marginBottom, '750px');
        const { aFlex, bFlex, callout } = parts();
        assert.equal(aFlex.style.flex, '1 0 0');
        assert.equal(bFlex.style.flex, '0 1 820px');
        assert.equal(callout.style.display, 'none');
        popOver.hide();
    });

    test('centred places the callout proportionally', () => {
        const { popOver, show, parts } = setup();
        show({ alignEdge: 'centre', showCallout: true });
        const { aFlex, bFlex, callout } = parts();
        assert.equal(aFlex.style.flex, '140 0 0');
        assert.equal(bFlex.style.flex, '860 0 0');
        assert.equal(callout.style.left, '14%');
        popOver.hide();
    });

    test('to the side, aligned vertically', () => {
        const { popOver, show, parts } = setup();
        show({
            positionToThe: 'right',
            alignEdge: 'middle',
            showCallout: true,
        });
        assert.equal(popOver.get('layer').style.marginLeft, '180px');
        const { aFlex, bFlex, callout } = parts();
        assert.equal(aFlex.className, 'v-PopOverContainer-top');
        assert.equal(bFlex.className, 'v-PopOverContainer-bottom');
        assert.equal(aFlex.style.flex, '60 0 0');
        assert.equal(bFlex.style.flex, '740 0 0');
        assert.equal(callout.style.top, '7.5%');
        popOver.hide();

        show({ positionToThe: 'left', alignEdge: 'top' });
        assert.equal(popOver.get('layer').style.marginRight, '900px');
        assert.equal(parts().aFlex.style.flex, '0 1 50px');
        popOver.hide();

        show({ positionToThe: 'left', alignEdge: 'bottom' });
        assert.equal(parts().bFlex.style.flex, '0 1 730px');
        popOver.hide();
    });

    test('aligns with a given node rather than the whole view', () => {
        const { anchor, popOver, show } = setup();
        const node = document.createElement('span');
        anchor.get('layer').appendChild(node);
        node.rect = { top: 300, left: 0, width: 10, height: 10 };
        show({ atNode: node });
        assert.equal(popOver.get('layer').style.marginTop, '310px');
        popOver.hide();
    });

    test('moves back on screen if it would overflow the root', () => {
        const { popOver, show, parts } = setup();
        show({ showCallout: true });
        // Laid out 100px past the right edge of the 1000px root.
        parts().box.rect = { top: 70, left: 900, width: 200, height: 100 };
        flush();
        assert.equal(
            popOver.get('layer').style.transform,
            'translate(-112px,0px)',
        );
        assert.equal(parts().callout.style.transform, 'translate(112px,0px)');
        assert.ok(parts().box.classList.contains('is-positioned'));
        popOver.hide();
    });

    test('follows the safe area inset', () => {
        const { root, popOver, show } = setup();
        show({ positionToThe: 'top' });
        root.set('safeAreaInsetBottom', 900);
        flush();
        assert.equal(popOver.get('layer').style.marginBottom, '900px');
        popOver.hide();
    });
});

describe('PopOverView dismissal', () => {
    test('a click outside hides it, unless it resists', () => {
        const { popOver, show } = setup();
        show();
        popOver.clickedOutside(makeEvent('click', { target: document.body }));
        assert.equal(popOver.get('isVisible'), false);

        show({ resistHiding: true });
        popOver.clickedOutside(makeEvent('click', { target: document.body }));
        assert.equal(popOver.get('isVisible'), true);
        popOver.hide();
    });

    test('Escape hides it; resistHiding can tell Escape from clicks', () => {
        const { popOver, show } = setup();
        const seen = [];
        show({
            resistHiding: (isEscape) => {
                seen.push(isEscape);
                return !isEscape;
            },
        });
        popOver.clickedOutside(makeEvent('click', { target: document.body }));
        assert.equal(popOver.get('isVisible'), true);
        popOver.fire('keydown', makeEvent('keydown', { key: 'Escape' }));
        assert.equal(popOver.get('isVisible'), false);
        assert.deepEqual(seen, [false, true]);
    });

    test('stops events inside it reaching the views beneath', () => {
        const { root, popOver, show } = setup();
        let rootSaw = false;
        root.on('click', { fn: () => (rootSaw = true) }, 'fn');
        show();
        popOver.fire('click', makeEvent('click'));
        assert.equal(rootSaw, false);
        popOver.hide();
    });

    test('Tab and Shift-Tab cycle focus within it', () => {
        const { popOver, content, show } = setup();
        show();
        const [first, middle, last] = [0, 1, 2].map(() => {
            const button = document.createElement('button');
            button.tabIndex = 0;
            content.get('layer').appendChild(button);
            return button;
        });
        const press = (key, shiftKey = false) => {
            const event = makeEvent('keydown', { key, shiftKey });
            popOver.fire('keydown', event);
            return event;
        };
        last.focus();
        assert.equal(press('Tab').defaultPrevented, true);
        assert.ok(document.activeElement === first);
        assert.equal(press('Tab', true).defaultPrevented, true);
        assert.ok(document.activeElement === last);
        middle.focus();
        assert.equal(press('Tab').defaultPrevented, false);
        assert.equal(press('Tab', true).defaultPrevented, false);
        popOver.hide();
    });

    test('hiding returns focus to where it was when shown', () => {
        const { popOver, content, show, anchor } = setup();
        const opener = anchor.get('layer');
        opener.focus();
        show();
        const button = document.createElement('button');
        content.get('layer').appendChild(button);
        button.focus();
        popOver.hide();
        assert.ok(document.activeElement === opener);

        // Unless focus has moved elsewhere on purpose
        const elsewhere = document.createElement('input');
        document.body.appendChild(elsewhere);
        opener.focus();
        show();
        elsewhere.focus();
        popOver.hide();
        assert.ok(document.activeElement === elsewhere);
        elsewhere.remove();
    });

    test('replacing a pop over returns focus to the first opener', () => {
        const { popOver, anchor, show } = setup();
        const opener = anchor.get('layer');
        opener.focus();
        show();
        flush();
        show();
        flush();
        assert.ok(document.activeElement !== opener);
        popOver.hide();
        assert.ok(document.activeElement === opener);
    });

    test('restoreFocus returns focus instead, from the first opener', () => {
        const { popOver, anchor, show } = setup();
        const opener = anchor.get('layer');
        const calls = [];
        opener.focus();
        show({ restoreFocus: (...args) => calls.push(['first', ...args]) });
        flush();
        show({ restoreFocus: (...args) => calls.push(['second', ...args]) });
        flush();
        assert.deepEqual(calls, []);
        popOver.hide();
        assert.equal(calls.length, 1);
        assert.equal(calls[0][0], 'first');
        assert.ok(calls[0][1] === opener);
        assert.equal(calls[0][2], true);
        assert.ok(document.activeElement !== opener);
    });

    test('Tab is left alone when events outside are allowed', () => {
        const { popOver, content, show } = setup();
        show({ allowEventsOutside: true });
        const button = document.createElement('button');
        button.tabIndex = 0;
        content.get('layer').appendChild(button);
        button.focus();
        const event = makeEvent('keydown', { key: 'Tab' });
        popOver.fire('keydown', event);
        assert.equal(event.defaultPrevented, false);
        popOver.hide();
    });

    test('forwards keys pressed outside to its content', () => {
        const { popOver, content, show } = setup();
        const keys = [];
        content.on('keydown', { fn: (event) => keys.push(event.key) }, 'fn');
        show();
        popOver.keyOutside(makeEvent('keydown', { key: 'a' }));
        assert.deepEqual(keys, ['a']);
        popOver.hide();
    });
});

describe('PopOverView sub pop overs', () => {
    test('a pop over aligned with itself opens a child pop over', () => {
        const { root, popOver, show } = setup();
        show();
        const subContent = new View();
        popOver.show({ view: subContent, alignWithView: popOver });
        const sub = popOver.get('subPopOverView');
        assert.equal(sub.get('isVisible'), true);
        assert.equal(sub.get('parentPopOverView'), popOver);
        assert.equal(sub.get('parentView'), root);
        assert.equal(popOver.hasSubView(), true);

        popOver.hide();
        assert.equal(sub.get('isVisible'), false);
    });

    test('clicking in the parent closes only the child', () => {
        const { popOver, show } = setup();
        show();
        popOver.show({ view: new View(), alignWithView: popOver });
        const sub = popOver.get('subPopOverView');
        const insideParent = popOver.get('layer').firstChild;
        sub.clickedOutside(makeEvent('click', { target: insideParent }));
        assert.equal(sub.get('isVisible'), false);
        assert.equal(popOver.get('isVisible'), true);

        popOver.show({ view: new View(), alignWithView: popOver });
        sub.clickedOutside(makeEvent('click', { target: document.body }));
        assert.equal(popOver.get('isVisible'), false);
    });
});
