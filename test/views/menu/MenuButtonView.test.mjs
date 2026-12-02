import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    document,
    findViews,
    fire,
    flush,
    installShortcuts,
    mount,
    unmount,
} from '../controls/helpers.mjs';

const { MenuButtonView } =
    await import('../../../source/views/menu/MenuButtonView.js');
const { MenuView } = await import('../../../source/views/menu/MenuView.js');
const { MenuOptionView } =
    await import('../../../source/views/menu/MenuOptionView.js');
const { ButtonView } =
    await import('../../../source/views/controls/ButtonView.js');
const { FileButtonView } =
    await import('../../../source/views/controls/FileButtonView.js');
const { PopOverView } =
    await import('../../../source/views/panels/PopOverView.js');
const { View } = await import('../../../source/views/View.js');
const { OverflowMenuView } =
    await import('../../../source/views/collections/ToolbarView.js');
const { Event: OEvent } = await import('../../../source/foundation/Event.js');
const { isDestroyed } = await import('../../../source/core/Core.js');

await installShortcuts();

// The root view's width, which decides which side a submenu opens on
document.body.offsetWidth = 1000;

const optionViewsOf = (menu) => findViews(menu, MenuOptionView);

const wait = (ms) =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });

const activated = [];
const option = (label, extra) =>
    new ButtonView({
        label,
        click() {
            activated.push(label);
        },
        ...extra,
    });

const makeButton = (extra) => {
    activated.length = 0;
    const menuView = new MenuView({
        options: [option('One'), option('Two')],
    });
    const button = mount(
        new MenuButtonView({ label: 'Actions', menuView, ...extra }),
    );
    return { button, menuView, popOver: button.get('popOverView') };
};

describe('MenuButtonView showing the menu', () => {
    test('activating shows the menu in its pop over', () => {
        const { button, menuView, popOver } = makeButton();
        const layer = button.get('layer');
        assert.equal(layer.getAttribute('aria-expanded'), 'false');
        button.activate();
        flush();
        assert.equal(button.get('isActive'), true);
        assert.equal(popOver.get('isVisible'), true);
        assert.equal(menuView.get('isInDocument'), true);
        const options = popOver.get('options');
        assert.equal(options.view, menuView);
        assert.equal(options.alignWithView, button);
        assert.equal(options.alignEdge, 'left');
        assert.equal(layer.getAttribute('aria-expanded'), 'true');
        assert.equal(layer.getAttribute('aria-controls'), menuView.get('id'));

        popOver.hide();
        flush();
        assert.equal(button.get('isActive'), false);
        assert.equal(menuView.get('isInDocument'), false);
        assert.equal(layer.getAttribute('aria-expanded'), 'false');
        unmount(button);
    });

    test('alignMenu and popOverOptions are passed to the pop over', () => {
        const { button, popOver } = makeButton({
            alignMenu: 'right',
            popOverOptions: { showCallout: false, className: 'x' },
        });
        button.activate();
        const options = popOver.get('options');
        assert.equal(options.alignEdge, 'right');
        assert.equal(options.showCallout, false);
        assert.equal(options.className, 'x');
        popOver.hide();
        unmount(button);
    });

    test('does nothing while already active or disabled', () => {
        const shows = [];
        const popOverView = {
            show(options) {
                shows.push(options);
                return this;
            },
            get: () => false,
        };
        const { button } = makeButton({ popOverView });
        button.activate();
        button.activate();
        assert.equal(shows.length, 1);
        button.set('isActive', false).set('isDisabled', true);
        button.activate();
        assert.equal(shows.length, 1);
        unmount(button);
    });

    test('pressing the pointer down opens it, unless modified', () => {
        const { button, popOver } = makeButton();
        fire(button, 'pointerdown', { button: 0, ctrlKey: true });
        fire(button, 'pointerdown', { button: 2 });
        assert.equal(button.get('isActive'), false);
        fire(button, 'pointerdown', { button: 0 });
        assert.equal(button.get('isActive'), true);
        assert.equal(button.isKeyActivation, false);
        popOver.hide();
        unmount(button);
    });

    test('says it opens a dialog when its view is not a menu', () => {
        const form = new View({ className: 'form' });
        const button = mount(
            new MenuButtonView({ label: 'Create folder', menuView: form }),
        );
        const layer = button.get('layer');
        assert.equal(layer.getAttribute('aria-haspopup'), 'dialog');
        button.activate();
        flush();
        assert.equal(layer.getAttribute('aria-haspopup'), 'dialog');
        assert.equal(button.get('popOverView').get('isDialog'), true);
        button.get('popOverView').hide();
        unmount(button);

        const declared = mount(
            new MenuButtonView({ label: 'New', ariaHasPopup: 'dialog' }),
        );
        assert.equal(
            declared.get('layer').getAttribute('aria-haspopup'),
            'dialog',
        );
        unmount(declared);
    });

    test('says it opens a listbox when its menu has a filter', () => {
        const button = mount(
            new MenuButtonView({
                label: 'Move to',
                menuView: new MenuView({ showFilter: true, options: [] }),
            }),
        );
        const layer = button.get('layer');
        assert.equal(layer.getAttribute('aria-haspopup'), 'listbox');
        button.activate();
        flush();
        assert.equal(layer.getAttribute('aria-haspopup'), 'listbox');
        button.get('popOverView').hide();
        unmount(button);
    });

    test('does not create a lazy menu to say what it opens', () => {
        let created = 0;
        const button = mount(
            new MenuButtonView({
                label: 'Move to',
                ariaHasPopup: 'listbox',
                menuView: function () {
                    created += 1;
                    return new MenuView({ showFilter: true, options: [] });
                }.property(),
            }),
        );
        assert.equal(created, 0);
        assert.equal(
            button.get('layer').getAttribute('aria-haspopup'),
            'listbox',
        );
        unmount(button);
    });

    test('records keyboard activation', () => {
        const { button, popOver } = makeButton();
        fire(button, 'keydown', { key: 'Enter' });
        assert.equal(button.get('isActive'), true);
        assert.equal(button.isKeyActivation, true);
        popOver.hide();
        unmount(button);
    });

    test('opened from the keyboard, the menu starts on its first item', () => {
        const { button, menuView, popOver } = makeButton();
        button.focus();
        fire(button, 'keydown', { key: 'Enter' });
        flush();
        const [first] = optionViewsOf(menuView);
        assert.equal(first.get('isFocused'), true);
        assert.ok(
            document.activeElement === first.get('childViews')[0].get('layer'),
        );
        popOver.hide();
        unmount(button);
    });

    test('the pop over of a menu is not a dialog; the menu has the role', () => {
        const { button, popOver } = makeButton();
        button.activate();
        flush();
        assert.equal(popOver.get('isDialog'), false);
        assert.equal(popOver.get('layer').getAttribute('role'), null);
        assert.equal(popOver.get('layer').getAttribute('aria-modal'), null);
        popOver.hide();
        unmount(button);
    });

    test('opened by pointer, the menu itself takes focus, named by the button', () => {
        const { button, menuView, popOver } = makeButton();
        button.activate();
        flush();
        const list = optionViewsOf(menuView)[0].get('parentView');
        assert.ok(document.activeElement === list.get('layer'));
        assert.equal(list.get('layer').getAttribute('role'), 'menu');
        assert.equal(
            list.get('layer').getAttribute('aria-labelledby'),
            button.get('id'),
        );
        assert.equal(
            optionViewsOf(menuView).some((view) => view.get('isFocused')),
            false,
        );
        popOver.hide();
        unmount(button);
    });

    test('focus returns to where it was when the menu closes', () => {
        const input = document.createElement('input');
        document.body.appendChild(input);
        input.focus();
        const { button, popOver } = makeButton();
        button.activate();
        document.activeElement.blur();
        document.activeElement = document.body;
        popOver.hide();
        flush();
        assert.equal(document.activeElement, input);
        input.remove();
        unmount(button);
    });

    test('destroyMenuViewOnClose destroys the menu on hide', () => {
        const { button, menuView, popOver } = makeButton({
            destroyMenuViewOnClose: true,
        });
        button.activate();
        assert.equal(isDestroyed(menuView), false);
        popOver.hide();
        assert.equal(isDestroyed(menuView), true);
        unmount(button);
    });

    test('choosing an option closes the menu', async () => {
        const { button, menuView, popOver } = makeButton();
        button.activate();
        flush();
        optionViewsOf(menuView)[1].get('childViews')[0].activate();
        assert.deepEqual(activated, ['Two']);
        await wait(20);
        flush();
        assert.equal(popOver.get('isVisible'), false);
        assert.equal(button.get('isActive'), false);
        unmount(button);
    });
});

describe('MenuButtonView in a menu', () => {
    const makeNested = (extra) => {
        activated.length = 0;
        const subMenu = new MenuView({ options: [option('Sub')] });
        const subButton = new MenuButtonView({
            label: 'More',
            menuView: subMenu,
            ...extra,
        });
        const outer = new MenuButtonView({
            label: 'Actions',
            menuView: new MenuView({
                options: [option('One'), subButton],
            }),
        });
        mount(outer);
        outer.activate();
        flush();
        return { outer, subButton, subMenu };
    };

    test('knows it is in a menu', () => {
        const { outer, subButton } = makeNested();
        assert.equal(subButton.get('isInMenu'), true);
        assert.equal(outer.get('isInMenu'), false);
        for (const button of [outer, subButton]) {
            assert.equal(
                button.get('layer').getAttribute('aria-haspopup'),
                'menu',
            );
        }
        outer.get('popOverView').hide();
        unmount(outer);
    });

    test('opens its menu as a sub pop over beside the option', () => {
        const { outer, subButton, subMenu } = makeNested();
        subButton.get('layer').rect = {
            left: 100,
            right: 200,
            width: 100,
            top: 0,
            bottom: 20,
            height: 20,
        };
        subButton.activate();
        flush();
        const parentPopOver = outer.get('popOverView');
        assert.equal(parentPopOver.hasSubView(), true);
        const subPopOver = parentPopOver.get('subPopOverView');
        assert.equal(subPopOver.get('options').view, subMenu);
        assert.equal(subPopOver.get('options').positionToThe, 'right');
        assert.equal(subPopOver.get('options').atNode, subButton.get('layer'));
        assert.equal(subPopOver.get('options').showCallout, false);
        parentPopOver.hide();
        assert.equal(subPopOver.get('isVisible'), false);
        unmount(outer);
    });

    test('opens to the left when there is no room on the right', () => {
        const { outer, subButton } = makeNested();
        subButton.get('layer').rect = {
            left: 850,
            right: 950,
            width: 100,
            top: 0,
            bottom: 20,
            height: 20,
        };
        subButton.activate();
        const subPopOver = outer.get('popOverView').get('subPopOverView');
        assert.equal(subPopOver.get('options').positionToThe, 'left');
        outer.get('popOverView').hide();
        unmount(outer);
    });

    test('focusing another option in the parent closes the submenu', () => {
        const { outer, subButton } = makeNested();
        subButton.activate();
        const parentPopOver = outer.get('popOverView');
        const controller = outer.get('menuView').get('controller');
        assert.equal(parentPopOver.hasSubView(), true);
        controller.focus(controller.get('options')[0]);
        assert.equal(parentPopOver.hasSubView(), false);
        assert.equal(subButton.get('isActive'), false);
        parentPopOver.hide();
        unmount(outer);
    });

    test("a toolbar overflow item's shortcut opens its submenu", () => {
        const subMenu = new MenuView({ options: [option('Sub')] });
        const subButton = new MenuButtonView({
            label: 'Move',
            shortcut: 'm',
            menuView: subMenu,
        });
        const overflow = mount(
            new OverflowMenuView({
                label: 'More',
                menuView: new MenuView({
                    options: [option('One'), subButton],
                }),
            }),
        );
        overflow.activateButton(
            new OEvent('keydown', overflow, { key: 'm', targetView: overflow }),
        );
        flush();
        const parentPopOver = overflow.get('popOverView');
        assert.equal(parentPopOver.get('isVisible'), true);
        assert.equal(subButton.get('isActive'), true);
        assert.equal(parentPopOver.hasSubView(), true);
        const [sub] = optionViewsOf(subMenu);
        assert.equal(sub.get('isFocused'), true);
        parentPopOver.hide();
        unmount(overflow);
    });
});

describe('MenuButtonView touch', () => {
    const touch = (x, y) => [{ clientX: x, clientY: y }];

    const openByTouch = () => {
        const result = makeButton({ activateOnTouchStart: true });
        const { button } = result;
        const event = fire(button, 'touchstart', { touches: touch(0, 0) });
        assert.equal(event.defaultPrevented, true);
        assert.equal(button.get('isActive'), true);
        flush();
        return result;
    };

    test('only activates on touch start when asked to', () => {
        const { button } = makeButton();
        fire(button, 'touchstart', { touches: touch(0, 0) });
        assert.equal(button.get('isActive'), false);
        unmount(button);
    });

    test('dragging to an option and lifting chooses it', () => {
        const { button, menuView, popOver } = openByTouch();
        const [, two] = optionViewsOf(menuView);
        document.pointElement = two.get('layer');
        fire(button, 'touchmove', { changedTouches: touch(10, 40) });
        assert.equal(
            menuView.get('controller').get('focused'),
            two.get('content'),
        );
        fire(button, 'touchend', {});
        assert.deepEqual(activated, ['Two']);
        popOver.hide();
        unmount(button);
    });

    test('lifting without moving leaves the menu open', () => {
        const { button, popOver } = openByTouch();
        fire(button, 'touchend', {});
        assert.deepEqual(activated, []);
        assert.equal(popOver.get('isVisible'), true);
        popOver.hide();
        unmount(button);
    });

    test('lifting outside the menu closes it', () => {
        const { button, popOver } = openByTouch();
        const outside = mount(new ButtonView({ label: 'Elsewhere' }));
        document.pointElement = outside.get('layer');
        fire(button, 'touchmove', { changedTouches: touch(300, 300) });
        fire(button, 'touchend', {});
        assert.equal(popOver.get('isVisible'), false);
        assert.deepEqual(activated, []);
        unmount(outside);
        unmount(button);
    });

    test('lifting on a file option asks it to confirm', () => {
        activated.length = 0;
        const fileButton = new FileButtonView({ label: 'Upload' });
        const confirms = [];
        fileButton.on('confirm', () => confirms.push(true));
        const menuView = new MenuView({ options: [fileButton] });
        const button = mount(
            new MenuButtonView({ menuView, activateOnTouchStart: true }),
        );
        fire(button, 'touchstart', { touches: touch(0, 0) });
        flush();
        document.pointElement = optionViewsOf(menuView)[0].get('layer');
        fire(button, 'touchmove', { changedTouches: touch(5, 5) });
        fire(button, 'touchend', {});
        assert.equal(confirms.length, 1);
        assert.equal(button.get('popOverView').get('isVisible'), false);
        unmount(button);
    });
});

test('the default pop over is a fresh PopOverView', () => {
    const button = new MenuButtonView();
    assert.ok(button.get('popOverView') instanceof PopOverView);
    assert.ok(button.get('className').split(' ').includes('v-MenuButton'));
});
