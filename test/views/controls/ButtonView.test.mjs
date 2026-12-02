import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    byClass,
    classes,
    document,
    find,
    fire,
    flush,
    mount,
} from './helpers.mjs';

const { ButtonView } =
    await import('../../../source/views/controls/ButtonView.js');
const { Obj } = await import('../../../source/foundation/Object.js');
const { View } = await import('../../../source/views/View.js');

const wait = (ms) =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });

const labelText = (button) =>
    find(button.get('layer'), byClass('label'))?.textContent ?? null;

describe('ButtonView rendering', () => {
    test('draws a type="button" with the label in a span.label', () => {
        const button = new ButtonView({ label: 'Save' }).render();
        const layer = button.get('layer');
        assert.equal(layer.nodeName, 'BUTTON');
        assert.equal(layer.type, 'button');
        assert.equal(labelText(button), 'Save');
        // No icon: a placeholder comment keeps the label in second place
        assert.equal(layer.firstChild.nodeType, 8);
    });

    test('draws an icon before the label when given', () => {
        const icon = document.createElement('i');
        const button = new ButtonView({ icon, label: 'Go' }).render();
        assert.equal(button.get('layer').firstChild, icon);
    });

    test('className reflects type and state', () => {
        const button = new ButtonView({ type: 'v-Button--cta' });
        assert.deepEqual(classes(button.get('className')), [
            'v-Button',
            'v-Button--cta',
        ]);
        button.set('isActive', true).set('isWaiting', true);
        button.set('icon', document.createElement('i'));
        button.set('isDisabled', true);
        assert.deepEqual(classes(button.get('className')), [
            'has-icon',
            'is-active',
            'is-disabled',
            'is-waiting',
            'v-Button',
            'v-Button--cta',
        ]);
    });

    test('changing the label redraws it and fires button:resize', () => {
        const button = mount(new ButtonView({ label: 'Save' }));
        let resized = 0;
        button.on('button:resize', () => {
            resized += 1;
        });
        button.set('label', 'Saved');
        flush();
        assert.equal(labelText(button), 'Saved');
        assert.equal(resized, 1);
    });

    test('a label added later replaces the placeholder', () => {
        const button = mount(new ButtonView());
        assert.equal(labelText(button), null);
        button.set('label', 'Now labelled');
        flush();
        assert.equal(labelText(button), 'Now labelled');
        assert.equal(button.get('layer').childNodes.length, 2);
    });

    test('clearing the label removes it from the DOM', () => {
        const button = mount(new ButtonView({ label: 'Save' }));
        button.set('label', '');
        flush();
        assert.equal(labelText(button), null);
    });

    test('changing the icon swaps the first child', () => {
        const button = mount(new ButtonView({ label: 'x' }));
        const icon = document.createElement('i');
        button.set('icon', icon);
        flush();
        assert.equal(button.get('layer').firstChild, icon);
        button.set('icon', null);
        flush();
        assert.equal(button.get('layer').firstChild.nodeType, 8);
        assert.equal(button.get('layer').childNodes.length, 2);
    });

    test('isWaiting disables the DOM button as well as isDisabled', () => {
        const button = mount(new ButtonView({ label: 'x' }));
        const layer = button.get('layer');
        assert.equal(layer.disabled, false);
        button.set('isWaiting', true);
        flush();
        assert.equal(layer.disabled, true);
        button.set('isWaiting', false);
        flush();
        assert.equal(layer.disabled, false);
        button.set('isDisabled', true);
        flush();
        assert.equal(layer.disabled, true);
    });

    test('a toggle exposes isActive as aria-pressed', () => {
        const button = mount(new ButtonView({ label: 'Bold', isToggle: true }));
        const layer = button.get('layer');
        assert.equal(layer.getAttribute('aria-pressed'), 'false');
        button.set('isActive', true);
        flush();
        assert.equal(layer.getAttribute('aria-pressed'), 'true');
    });

    test('other buttons have no aria-pressed', () => {
        const button = mount(new ButtonView({ label: 'Menu' }));
        button.set('isActive', true);
        flush();
        assert.equal(button.get('layer').getAttribute('aria-pressed'), null);
    });

    test('tooltip is drawn as the title', () => {
        const button = mount(new ButtonView({ tooltip: 'Do it' }));
        assert.equal(button.get('layer').title, 'Do it');
        button.set('tooltip', 'Do it now');
        flush();
        assert.equal(button.get('layer').title, 'Do it now');
    });
});

describe('ButtonView#activate', () => {
    test('calls method on target with the button and event', () => {
        const calls = [];
        const target = {
            save(...args) {
                calls.push(args);
            },
        };
        const button = new ButtonView({ target, method: 'save' });
        const event = { type: 'click' };
        button.activate(event);
        assert.deepEqual(calls, [[button, event]]);
    });

    test('calls its own method when no target is set', () => {
        let clicked = 0;
        const button = new ButtonView({
            click() {
                clicked += 1;
            },
        });
        button.activate();
        assert.equal(clicked, 1);
    });

    test('fires the action on the target, ignoring method', () => {
        const target = new Obj();
        const fired = [];
        let methodCalled = false;
        target.save = () => {
            methodCalled = true;
        };
        target.on('doSave', (event) => fired.push(event));
        const button = new ButtonView({
            target,
            action: 'doSave',
            method: 'save',
        });
        const originEvent = { type: 'click' };
        button.activate(originEvent);
        assert.equal(methodCalled, false);
        assert.equal(fired.length, 1);
        assert.equal(fired[0].originView, button);
        assert.equal(fired[0].originEvent, originEvent);
    });

    test('fires button:activate on itself', () => {
        const button = new ButtonView();
        let activated = 0;
        button.on('button:activate', () => {
            activated += 1;
        });
        button.activate();
        assert.equal(activated, 1);
    });

    test('does nothing while disabled or waiting', () => {
        let calls = 0;
        const target = {
            go() {
                calls += 1;
            },
        };
        const button = new ButtonView({
            target,
            method: 'go',
            isDisabled: true,
        });
        button.activate();
        button.set('isDisabled', false).set('isWaiting', true);
        button.activate();
        assert.equal(calls, 0);
        button.set('isWaiting', false);
        button.activate();
        assert.equal(calls, 1);
    });

    test('records whether it was activated from the keyboard', () => {
        const button = new ButtonView();
        button.activate({ type: 'keydown' });
        assert.equal(button.isKeyActivation, true);
        button.activate({ type: 'click' });
        assert.equal(button.isKeyActivation, false);
        button.activate();
        assert.equal(button.isKeyActivation, false);
    });
});

describe('ButtonView keyboard activation', () => {
    for (const key of ['Enter', ' ']) {
        test(`${JSON.stringify(key)} activates and stops the event`, () => {
            let activated = 0;
            const button = new ButtonView({
                click() {
                    activated += 1;
                },
            });
            const event = fire(button, 'keydown', { key });
            assert.equal(activated, 1);
            assert.equal(button.isKeyActivation, true);
            assert.equal(event.defaultPrevented, true);
            assert.equal(event.propagationStopped, true);
        });
    }

    test('other keys do not activate', () => {
        let activated = 0;
        const button = new ButtonView({
            click() {
                activated += 1;
            },
        });
        button.fire('keydown', { key: 'a' });
        button.fire('keydown', { key: 'Enter', ctrlKey: true });
        assert.equal(activated, 0);
    });

    test('Escape blurs the focused button', () => {
        const button = mount(new ButtonView());
        button.focus();
        assert.equal(button.get('isFocused'), true);
        button.fire('keydown', { key: 'Escape' });
        assert.equal(button.get('isFocused'), false);
        assert.equal(document.activeElement, document.body);
    });
});

describe('ButtonView mouse activation', () => {
    const makeButton = (extra) => {
        const activations = [];
        const button = mount(
            new ButtonView({
                click(_, event) {
                    activations.push(event.type);
                },
                ...extra,
            }),
        );
        return { button, activations };
    };

    test('a click activates and prevents the default action', () => {
        const { button, activations } = makeButton();
        const event = fire(button, 'click', { button: 0 });
        assert.deepEqual(activations, ['click']);
        assert.equal(event.defaultPrevented, true);
    });

    test('ignores secondary buttons and modified clicks', () => {
        const { button, activations } = makeButton();
        button.fire('click', { button: 2 });
        button.fire('click', { button: 0, metaKey: true });
        button.fire('click', { button: 0, ctrlKey: true });
        assert.deepEqual(activations, []);
    });

    test('pointerup activates only inside a menu', () => {
        const { button, activations } = makeButton();
        button.fire('pointerup', { button: 0 });
        assert.deepEqual(activations, []);

        const menu = new View({ isMenuView: true });
        const inMenu = new ButtonView({
            click(_, event) {
                activations.push(event.type);
            },
        });
        menu.insertView(inMenu);
        mount(menu);
        inMenu.fire('pointerup', { button: 0 });
        assert.deepEqual(activations, ['pointerup']);
    });

    test('a second click straight after the first is ignored', async () => {
        const { button, activations } = makeButton({ noRepeatWithin: 0 });
        button.fire('click', { button: 0 });
        button.fire('click', { button: 0 });
        assert.equal(activations.length, 1);
        // Once the next event loop has run, the guard expires after
        // noRepeatWithin ms (0 here).
        await wait(5);
        button.fire('click', { button: 0 });
        assert.equal(activations.length, 2);
    });

    test('noRepeatWithin extends the double-click guard', async () => {
        const { button, activations } = makeButton({ noRepeatWithin: 1000 });
        button.fire('click', { button: 0 });
        await wait(5);
        button.fire('click', { button: 0 });
        assert.equal(activations.length, 1);
    });

    test('restores focus to whatever was focused on pointerdown', () => {
        const input = document.createElement('input');
        document.body.appendChild(input);
        input.focus();
        const { button } = makeButton();
        button.fire('pointerdown', { button: 0 });
        button.fire('click', { button: 0 });
        assert.equal(document.activeElement, input);
        input.remove();
    });

    test('blurs itself if the previously focused node has gone', () => {
        const input = document.createElement('input');
        document.body.appendChild(input);
        input.focus();
        const { button } = makeButton();
        button.fire('pointerdown', { button: 0 });
        input.remove();
        button.fire('click', { button: 0 });
        assert.equal(document.activeElement, document.body);
        assert.equal(button.get('isFocused'), false);
    });
});
