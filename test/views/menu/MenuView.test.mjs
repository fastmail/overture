import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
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
const { MenuFilterView } =
    await import('../../../source/views/menu/MenuFilterView.js');
const { ButtonView } =
    await import('../../../source/views/controls/ButtonView.js');
const { View } = await import('../../../source/views/View.js');

const shortcuts = await installShortcuts();

const optionViews = (menu) => findViews(menu, MenuOptionView);

const wait = (ms) =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });

const activated = [];
const button = (label, extra) =>
    new ButtonView({
        label,
        click() {
            activated.push(label);
        },
        ...extra,
    });

const names = (controller) =>
    controller.get('options').map((option) => option.get('name'));
const focusedName = (controller) =>
    controller.get('focused')?.get('name') ?? null;

describe('MenuView options', () => {
    test('skips empty entries and names options by label or filterName', () => {
        const menu = new MenuView({
            options: [
                button('Archive'),
                null,
                false,
                button('Move to…', { filterName: 'Move to folder' }),
            ],
        });
        assert.deepEqual(names(menu.get('controller')), [
            'Archive',
            'Move to folder',
        ]);
    });

    test('draws an option view per option, plus the filter if asked', () => {
        const menu = mount(
            new MenuView({
                options: [button('One'), button('Two')],
                showFilter: true,
            }),
        );
        assert.equal(optionViews(menu).length, 2);
        assert.ok(menu.filterView instanceof MenuFilterView);
        unmount(menu);
        const noFilter = mount(new MenuView({ options: [button('One')] }));
        assert.equal(noFilter.filterView, null);
        unmount(noFilter);
    });

    test('search keeps options matching every word at a word start', () => {
        const menu = new MenuView({
            options: [
                button('Move to Archive'),
                button('Move to Trash'),
                button('Remove'),
            ],
            showFilter: true,
        });
        const controller = menu.get('controller');
        controller.set('search', 'mo');
        flush();
        assert.deepEqual(names(controller), [
            'Move to Archive',
            'Move to Trash',
        ]);
        controller.set('search', 'mo ar');
        flush();
        assert.deepEqual(names(controller), ['Move to Archive']);
        controller.set('search', '');
        flush();
        assert.equal(names(controller).length, 3);
    });

    test('the show-all button stays at the end whatever the search', () => {
        const menu = new MenuView({
            options: [button('Inbox'), button('Sent')],
            showAllButton: button('Show all folders'),
            showFilter: true,
        });
        const controller = menu.get('controller');
        assert.deepEqual(names(controller), [
            'Inbox',
            'Sent',
            'Show all folders',
        ]);
        controller.set('search', 'zzz');
        flush();
        assert.deepEqual(names(controller), ['Show all folders']);
    });

    test('filtering focuses the first match', () => {
        const menu = new MenuView({
            options: [button('Alpha'), button('Beta'), button('Bravo')],
            showFilter: true,
        });
        const controller = menu.get('controller');
        controller.set('isFiltering', true);
        controller.set('search', 'b');
        flush();
        assert.equal(focusedName(controller), 'Beta');
    });
});

describe('MenuView keyboard', () => {
    const makeMenu = (options, extra) => {
        activated.length = 0;
        const menu = mount(new MenuView({ options, ...extra }));
        return { menu, controller: menu.get('controller') };
    };

    test('arrows and Ctrl-j/k move focus, skipping disabled, wrapping', () => {
        const { menu, controller } = makeMenu([
            button('One'),
            button('Two', { isDisabled: true }),
            button('Three'),
        ]);
        const press = (key, extra) => fire(menu, 'keydown', { key, ...extra });
        const event = press('ArrowDown');
        assert.equal(event.defaultPrevented, true);
        assert.equal(event.propagationStopped, true);
        assert.equal(focusedName(controller), 'One');
        press('ArrowDown');
        assert.equal(focusedName(controller), 'Three');
        press('j', { ctrlKey: true });
        assert.equal(focusedName(controller), 'One');
        press('ArrowUp');
        assert.equal(focusedName(controller), 'Three');
        press('k', { ctrlKey: true });
        assert.equal(focusedName(controller), 'One');
        assert.equal(shortcuts.inKBMode, true);
        unmount(menu);
    });

    test('up with nothing focused goes to the last option', () => {
        const { menu, controller } = makeMenu([button('One'), button('Two')]);
        fire(menu, 'keydown', { key: 'ArrowUp' });
        assert.equal(focusedName(controller), 'Two');
        unmount(menu);
    });

    test('the focused option view is marked focused', () => {
        const { menu } = makeMenu([button('One'), button('Two')]);
        fire(menu, 'keydown', { key: 'ArrowDown' });
        flush();
        assert.deepEqual(
            optionViews(menu).map((view) => view.get('isFocused')),
            [true, false],
        );
        assert.ok(
            optionViews(menu)[0]
                .get('layer')
                .className.split(' ')
                .includes('is-focused'),
        );
        unmount(menu);
    });

    test('Enter activates the focused option', () => {
        const { menu } = makeMenu([button('One'), button('Two')]);
        fire(menu, 'keydown', { key: 'ArrowDown' });
        fire(menu, 'keydown', { key: 'ArrowDown' });
        fire(menu, 'keydown', { key: 'Enter' });
        assert.deepEqual(activated, ['Two']);
        unmount(menu);
    });

    test('Enter with nothing focused does nothing', () => {
        const { menu } = makeMenu([button('One')]);
        fire(menu, 'keydown', { key: 'Enter' });
        assert.deepEqual(activated, []);
        unmount(menu);
    });

    test('other keys trigger shortcuts of options in this menu only', () => {
        const outside = mount(button('Outside', { shortcut: 'o' }));
        const { menu } = makeMenu([button('Delete', { shortcut: 'd' })]);
        const event = fire(menu, 'keydown', { key: 'd' });
        assert.deepEqual(activated, ['Delete']);
        assert.equal(event.defaultPrevented, true);
        fire(menu, 'keydown', { key: 'o' });
        assert.deepEqual(activated, ['Delete']);
        unmount(menu);
        unmount(outside);
    });

    test('with a filter, other keys are left for the filter input', () => {
        const { menu } = makeMenu([button('Delete', { shortcut: 'd' })], {
            showFilter: true,
        });
        shortcuts.triggered.length = 0;
        fire(menu, 'keydown', { key: 'd' });
        assert.deepEqual(shortcuts.triggered, []);
        assert.deepEqual(activated, []);
        unmount(menu);
    });

    test(
        'ArrowRight on an option that opens a submenu stops the event',
        {
            todo: 'MenuController#expandFocused returns nothing, so keydown returns before preventDefault',
        },
        () => {
            const { menu } = makeMenu([
                button('More', { activateOnMenuFocus: true }),
            ]);
            fire(menu, 'keydown', { key: 'ArrowDown' });
            const event = fire(menu, 'keydown', { key: 'ArrowRight' });
            assert.deepEqual(activated, ['More']);
            assert.equal(event.defaultPrevented, true);
            unmount(menu);
        },
    );

    test('the context menu is suppressed', () => {
        const { menu } = makeMenu([button('One')]);
        assert.equal(fire(menu, 'contextmenu').defaultPrevented, true);
        unmount(menu);
    });
});

describe('MenuView closing', () => {
    const makeParent = () => {
        const parent = new View({
            hidden: 0,
            hide() {
                this.hidden += 1;
            },
        });
        return parent;
    };

    test('activating an option closes the menu in the next frame', async () => {
        const parent = makeParent();
        const option = button('One');
        const menu = new MenuView({ options: [option] });
        parent.insertView(menu);
        mount(parent);
        option.activate();
        assert.equal(parent.hidden, 0);
        await wait(20);
        flush();
        assert.equal(parent.hidden, 1);
        unmount(parent);
    });

    test('closeOnActivate: false keeps it open', async () => {
        const parent = makeParent();
        const option = button('One');
        parent.insertView(
            new MenuView({ options: [option], closeOnActivate: false }),
        );
        mount(parent);
        option.activate();
        await wait(20);
        flush();
        assert.equal(parent.hidden, 0);
        unmount(parent);
    });

    test('the controller is done when the menu hides', async () => {
        const parent = makeParent();
        const menu = new MenuView({ options: [button('One')] });
        parent.insertView(menu);
        mount(parent);
        menu.get('controller').done();
        await wait(20);
        assert.equal(parent.hidden, 1);
        unmount(parent);
    });

    test('leaving the document clears focus, or the search', () => {
        const menu = mount(new MenuView({ options: [button('One')] }));
        const controller = menu.get('controller');
        controller.focusNext();
        unmount(menu);
        assert.equal(controller.get('focused'), null);

        const filtered = mount(
            new MenuView({ options: [button('One')], showFilter: true }),
        );
        filtered.get('controller').set('search', 'on');
        unmount(filtered);
        assert.equal(filtered.get('controller').get('search'), '');
    });
});
