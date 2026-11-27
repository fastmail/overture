import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    byTag,
    find,
    findViews,
    fire,
    flush,
    installShortcuts,
    mount,
    unmount,
} from '../controls/helpers.mjs';

const { MenuView } = await import('../../../source/views/menu/MenuView.js');
const { MenuOptionView } =
    await import('../../../source/views/menu/MenuOptionView.js');
const { MenuButtonView } =
    await import('../../../source/views/menu/MenuButtonView.js');
const { ButtonView } =
    await import('../../../source/views/controls/ButtonView.js');

await installShortcuts();

const optionViewsOf = (menu) => findViews(menu, MenuOptionView);

const wait = (ms) =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });

const move = (view, x, y, pointerType = 'mouse') =>
    fire(view, 'pointermove', { pointerType, clientX: x, clientY: y });

const focusedLabel = (menu) =>
    menu.get('controller').get('focused')?.get('name') ?? null;

describe('MenuOptionView rendering', () => {
    test('marks the last option of a section, unless it ends the menu', () => {
        const menu = mount(
            new MenuView({
                options: [
                    new ButtonView({ label: 'A', isLastOfSection: true }),
                    new ButtonView({ label: 'B', isLastOfSection: true }),
                ],
            }),
        );
        const [a, b] = optionViewsOf(menu);
        assert.ok(a.get('className').includes('v-MenuOption--lastOfSection'));
        assert.equal(b.get('className'), 'v-MenuOption');
        unmount(menu);
    });

    test('draws a section title above the button', () => {
        const button = new ButtonView({ label: 'A', sectionTitle: 'Recent' });
        const menu = mount(new MenuView({ options: [button] }));
        const [option] = optionViewsOf(menu);
        const layer = option.get('layer');
        assert.equal(layer.nodeName, 'LI');
        assert.equal(find(layer, byTag('h2')).textContent, 'Recent');
        assert.equal(button.get('parentView'), option);
        unmount(menu);
    });
});

describe('MenuOptionView pointer focus', () => {
    const makeMenu = () =>
        mount(
            new MenuView({
                options: [
                    new ButtonView({ label: 'One' }),
                    new ButtonView({ label: 'Two' }),
                ],
            }),
        );

    test('hovering with a mouse focuses the option', () => {
        const menu = makeMenu();
        const [, two] = optionViewsOf(menu);
        move(two, 10, 30);
        assert.equal(focusedLabel(menu), 'Two');
        flush();
        assert.equal(two.get('isFocused'), true);
        unmount(menu);
    });

    test('touch pointers do not focus on move', () => {
        const menu = makeMenu();
        move(optionViewsOf(menu)[0], 10, 10, 'touch');
        assert.equal(focusedLabel(menu), null);
        unmount(menu);
    });

    test('leaving the option drops focus', () => {
        const menu = makeMenu();
        const [one] = optionViewsOf(menu);
        move(one, 10, 10);
        flush();
        fire(one, 'pointerout');
        assert.equal(focusedLabel(menu), null);
        unmount(menu);
    });
});

describe('MenuOptionView with an open submenu', () => {
    // An outer menu with "One" above "More", whose submenu is open to the
    // right of the menu.
    const setUp = () => {
        const subMenu = new MenuView({
            options: [new ButtonView({ label: 'Sub' })],
        });
        const more = new MenuButtonView({ label: 'More', menuView: subMenu });
        const outer = mount(
            new MenuButtonView({
                label: 'Actions',
                menuView: new MenuView({
                    options: [new ButtonView({ label: 'One' }), more],
                }),
            }),
        );
        outer.activate();
        flush();
        const menu = outer.get('menuView');
        const [one, moreOption] = optionViewsOf(menu);
        // Opening a submenu is what focusing its option does
        move(moreOption, 150, 30);
        flush();
        assert.equal(more.get('isActive'), true);
        one.get('layer').rect = { left: 100, right: 300, top: 0, bottom: 20 };
        subMenu.get('layer').rect = {
            left: 300,
            right: 500,
            top: 0,
            bottom: 200,
        };
        return { outer, menu, one, moreOption, more };
    };

    test('leaving the submenu option keeps it focused', () => {
        const { outer, menu, moreOption } = setUp();
        fire(moreOption, 'pointerout');
        assert.equal(focusedLabel(menu), 'More');
        outer.get('popOverView').hide();
        unmount(outer);
    });

    test('crossing another option towards the submenu does not close it', async () => {
        const { outer, menu, one, more } = setUp();
        move(one, 200, 25);
        assert.equal(focusedLabel(menu), 'More');
        assert.equal(more.get('isActive'), true);
        // Once the pointer rests, the option it is over takes focus
        await wait(150);
        flush();
        assert.equal(focusedLabel(menu), 'One');
        assert.equal(more.get('isActive'), false);
        outer.get('popOverView').hide();
        unmount(outer);
    });

    test('moving away from the submenu focuses the option at once', () => {
        const { outer, menu, one } = setUp();
        // Heading left, away from the submenu on the right
        move(one, 110, 10);
        assert.equal(focusedLabel(menu), 'One');
        outer.get('popOverView').hide();
        unmount(outer);
    });

    test('leaving the option while aiming cancels the pending focus', async () => {
        const { outer, menu, one } = setUp();
        move(one, 200, 25);
        fire(one, 'pointerout');
        await wait(150);
        flush();
        assert.equal(focusedLabel(menu), 'More');
        outer.get('popOverView').hide();
        unmount(outer);
    });
});
