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

const { MenuView } = await import('../../../source/views/menu/MenuView.js');
const { MenuOptionView } =
    await import('../../../source/views/menu/MenuOptionView.js');
const { ButtonView } =
    await import('../../../source/views/controls/ButtonView.js');
const { SearchInputView } =
    await import('../../../source/views/controls/SearchInputView.js');
const { View } = await import('../../../source/views/View.js');
const { ViewEventsController } =
    await import('../../../source/views/ViewEventsController.js');

await installShortcuts();

const wait = (ms) =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });

// The menu sits in a stand-in for its pop over, which counts hides.
const activated = [];
const makeMenu = () => {
    activated.length = 0;
    const popOver = new View({
        hidden: 0,
        hide() {
            this.hidden += 1;
        },
    });
    const menu = new MenuView({
        showFilter: true,
        filterPlaceholder: 'Filter folders',
        options: ['Inbox', 'Drafts', 'Sent'].map(
            (label) =>
                new ButtonView({
                    label,
                    click() {
                        activated.push(label);
                    },
                }),
        ),
    });
    popOver.insertView(menu);
    mount(popOver);
    const filter = menu.filterView;
    return {
        popOver,
        menu,
        filter,
        controller: menu.get('controller'),
        input: filter.get('childViews')[0],
    };
};

const names = (controller) =>
    controller.get('options').map((option) => option.get('name'));
const press = (view, key, extra) => fire(view, 'keydown', { key, ...extra });

describe('MenuFilterView', () => {
    test('draws a search input with the placeholder', () => {
        const { menu, input } = makeMenu();
        assert.ok(input instanceof SearchInputView);
        assert.equal(input._domControl.placeholder, 'Filter folders');
        unmount(menu.get('parentView'));
    });

    test('is hidden from AT only while not filtering', () => {
        const { menu, filter, controller } = makeMenu();
        flush();
        assert.equal(filter.get('layer').getAttribute('aria-hidden'), null);
        controller.set('isFiltering', false);
        flush();
        assert.equal(filter.get('layer').getAttribute('aria-hidden'), 'true');
        unmount(menu.get('parentView'));
    });

    test('is a combobox pointing at the highlighted option', () => {
        const { menu, filter, input } = makeMenu();
        const control = input._domControl;
        flush();
        const [first] = findViews(menu, MenuOptionView);
        const list = first.get('parentView');
        assert.equal(control.getAttribute('role'), 'combobox');
        assert.equal(control.getAttribute('aria-controls'), list.get('id'));
        assert.equal(list.get('layer').getAttribute('role'), 'listbox');
        assert.equal(control.getAttribute('aria-activedescendant'), null);
        press(filter, 'ArrowDown');
        flush();
        const button = findViews(menu, MenuOptionView)
            .find((option) => option.get('isFocused'))
            .get('childViews')[0];
        assert.equal(button.get('layer').getAttribute('role'), 'option');
        assert.equal(
            control.getAttribute('aria-activedescendant'),
            button.get('id'),
        );
        unmount(menu.get('parentView'));
    });

    test('typing announces the option it highlights', async () => {
        const { menu, filter, input } = makeMenu();
        filter.focus();
        flush();
        input._domControl.value = 'dr';
        fire(input, 'input', { target: input._domControl });
        flush();
        // announce() writes to its status region after a short delay
        await wait(150);
        flush();
        const status = document.body.childNodes.find(
            (node) => node.getAttribute?.('role') === 'status',
        );
        assert.equal(status.textContent, 'Drafts');
        unmount(menu.get('parentView'));
    });

    test('typing filters the menu options', () => {
        const { menu, controller, input } = makeMenu();
        input._domControl.value = 'dr';
        fire(input, 'input', { target: input._domControl });
        flush();
        assert.equal(controller.get('search'), 'dr');
        assert.deepEqual(names(controller), ['Drafts']);
        unmount(menu.get('parentView'));
    });

    test('focusing the input starts filtering', () => {
        const { menu, filter, controller } = makeMenu();
        filter.focus();
        flush();
        assert.equal(controller.get('isFiltering'), true);
        assert.ok(filter.get('layer').className.includes('is-filtering'));
        // Filtering focuses the first option, ready for Enter
        assert.equal(controller.get('focused').get('name'), 'Inbox');
        unmount(menu.get('parentView'));
    });

    test('arrows move focus and Enter chooses', () => {
        const { menu, filter } = makeMenu();
        filter.focus();
        flush();
        const event = press(filter, 'ArrowDown');
        assert.equal(event.defaultPrevented, true);
        press(filter, 'ArrowDown');
        press(filter, 'ArrowUp');
        press(filter, 'j', { ctrlKey: true });
        press(filter, 'Enter');
        assert.deepEqual(activated, ['Sent']);
        unmount(menu.get('parentView'));
    });

    test('Escape clears the search, then closes the menu', async () => {
        const { popOver, filter, controller } = makeMenu();
        filter.focus();
        controller.set('search', 'in');
        press(filter, 'Escape');
        assert.equal(controller.get('search'), '');
        await wait(20);
        assert.equal(popOver.hidden, 0);
        press(filter, 'Escape');
        await wait(20);
        assert.equal(popOver.hidden, 1);
        unmount(popOver);
    });

    test('other keys are left for the input', () => {
        const { menu, filter } = makeMenu();
        const event = press(filter, 'a');
        assert.equal(event.defaultPrevented, false);
        assert.equal(event.propagationStopped, false);
        unmount(menu.get('parentView'));
    });

    const isCapturing = (filter) =>
        ViewEventsController._eventTargets.some(
            ([priority, target]) =>
                target === filter.get('handler') && priority === 15,
        );

    test('while filtering it intercepts events before the views', () => {
        const { popOver, filter, controller } = makeMenu();
        controller.set('isFiltering', false);
        flush();
        assert.equal(isCapturing(filter), false);
        filter.focus();
        flush();
        assert.equal(isCapturing(filter), true);
        controller.set('isFiltering', false);
        flush();
        assert.equal(isCapturing(filter), false);
        unmount(popOver);
    });

    test('intercepts events when the menu opens already filtering', () => {
        const { popOver, filter, controller } = makeMenu();
        assert.equal(controller.get('isFiltering'), true);
        assert.equal(isCapturing(filter), true);
        unmount(popOver);
    });

    test('a click elsewhere stops filtering once the input loses focus', () => {
        const { menu, filter, controller } = makeMenu();
        filter.focus();
        flush();
        filter.get('handler').fire('click', { button: 0 });
        flush();
        // Still focused, so still filtering
        assert.equal(controller.get('isFiltering'), true);
        filter.blur();
        filter.get('handler').fire('click', { button: 0 });
        flush();
        assert.equal(controller.get('isFiltering'), false);
        unmount(menu.get('parentView'));
    });

    test('leaving the document stops filtering', () => {
        const { menu, filter, controller } = makeMenu();
        filter.focus();
        flush();
        unmount(menu.get('parentView'));
        assert.equal(controller.get('isFiltering'), false);
    });
});
