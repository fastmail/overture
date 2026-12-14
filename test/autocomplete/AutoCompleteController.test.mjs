import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { flush, keyEvent } from './helpers.mjs';

const { AutoCompleteController, OptionsFocusedController } =
    await import('../../source/autocomplete/AutoCompleteController.js');
const { AutoCompleteSource } =
    await import('../../source/autocomplete/AutoCompleteSource.js');
const { AutoCompleteSuggestion } =
    await import('../../source/autocomplete/AutoCompleteSuggestion.js');
const { Change } = await import('../../source/autocomplete/Change.js');
const { Class } = await import('../../source/core/Core.js');
const { Obj } = await import('../../source/foundation/Object.js');
const { ViewEventsController } =
    await import('../../source/views/ViewEventsController.js');

// Completes the whole input to its name.
const Word = Class({
    Name: 'Word',
    Extends: AutoCompleteSuggestion,
    getChange(context) {
        return new Change(0, context.text.length, this.name, this.submits);
    },
});

// Suggests the words starting with the input text.
const WordSource = Class({
    Name: 'WordSource',
    Extends: AutoCompleteSource,
    getSuggestions(context) {
        const text = context.text.toLowerCase();
        if (!text) {
            return null;
        }
        return this.words
            .filter((word) => word.startsWith(text))
            .map((name) => new Word({ name, submits: this.submits ?? true }));
    },
});

// Stands in for a TextInputView: the properties and methods the controller
// observes and calls.
const makeInput = (value = '') =>
    new Obj({
        value,
        selection: { start: value.length, end: value.length },
        isFocused: true,
        isInDocument: true,
        ghost: null,
        focusCount: 0,
        autocompleted: 0,
        getParent: () => null,
        focus() {
            this.focusCount += 1;
            return this;
        },
        autocompleteDidHappen: function () {
            this.autocompleted += 1;
        }.on('autocomplete'),
    });

const type = (input, value) => {
    input
        .set('value', value)
        .set('selection', { start: value.length, end: value.length });
    flush();
};

// Attached controllers are ViewEventsController targets, so each is detached
// after its test to keep it from seeing the next test's key presses.
const attached = [];
afterEach(() => {
    attached.splice(0).forEach((controller) => controller.detach());
});

// autoDetach runs in the run loop's "after" queue, which waits for a frame.
// Flushing now requests that frame, so ours, requested after it, runs after
// the run loop's.
const nextFrame = () => {
    flush();
    return new Promise((resolve) => {
        requestAnimationFrame(resolve);
    });
};

const setup = (mixin = {}) => {
    const shown = [];
    const popOver = {
        isVisible: false,
        show(options) {
            this.isVisible = true;
            shown.push(options);
        },
        hide() {
            this.isVisible = false;
        },
    };
    const submitted = [];
    const controller = new AutoCompleteController({
        popOver,
        view: new Obj({ id: 'suggestions', isAutoCompleteView: true }),
        sources: [new WordSource({ words: ['apple', 'apricot', 'avocado'] })],
        submit() {
            submitted.push(this.get('inputView').get('value'));
        },
        ...mixin,
    });
    const input = makeInput();
    controller.attach(input);
    attached.push(controller);
    flush();
    const focusedName = () =>
        controller.get('focused').get('record')?.name ?? null;
    const press = (key, props, eventType = 'keydown') => {
        const event = keyEvent(eventType, key, props);
        ViewEventsController.handleEvent(event);
        flush();
        return event;
    };
    return {
        controller,
        input,
        popOver,
        shown,
        submitted,
        focusedName,
        press,
    };
};

const listNames = (controller) =>
    controller
        .get('focused')
        .get('list')
        .map((suggestion) => suggestion.name);

describe('AutoCompleteController', () => {
    test('shows nothing until there are suggestions', () => {
        const { controller, popOver } = setup();
        assert.equal(controller.get('isVisible'), false);
        assert.equal(popOver.isVisible, false);
    });

    test('suggests as the user types and shows the pop over', () => {
        const { controller, input, popOver, shown } = setup({
            popOverOptions: { positionToThe: 'bottom' },
        });
        type(input, 'ap');
        assert.equal(controller.get('isVisible'), true);
        assert.deepEqual(listNames(controller), ['apple', 'apricot']);
        assert.equal(popOver.isVisible, true);
        assert.equal(shown.length, 1);
        assert.equal(shown[0].alignWithView, input);
        assert.equal(shown[0].view, controller.get('view'));
        assert.equal(shown[0].positionToThe, 'bottom');
    });

    test('the context records the text and selection', () => {
        const { controller, input } = setup();
        type(input, 'av');
        assert.deepEqual(controller.get('context'), {
            controller,
            text: 'av',
            selection: { start: 2, end: 2 },
        });
    });

    test('hides when there are no more suggestions', () => {
        const { controller, input, popOver } = setup();
        type(input, 'ap');
        type(input, 'apz');
        assert.equal(controller.get('isVisible'), false);
        assert.equal(popOver.isVisible, false);
    });

    test('groups suggestions by where their source is pinned', () => {
        const top = new WordSource({ words: ['apex'], pinTo: 'top' });
        const middle = new WordSource({ words: ['apple'] });
        const bottom = new WordSource({ words: ['ape'], pinTo: 'bottom' });
        const none = new WordSource({ words: ['zebra'] });
        const { controller, input } = setup({
            sources: [bottom, middle, none, top],
        });
        type(input, 'ap');
        const suggestions = controller.get('suggestions');
        assert.deepEqual(
            Object.fromEntries(
                Object.entries(suggestions).map(([pin, groups]) => [
                    pin,
                    groups?.map(({ source }) => source),
                ]),
            ),
            { top: [top], middle: [middle], bottom: [bottom] },
        );
        // Keyboard navigation follows source order
        assert.deepEqual(listNames(controller), ['ape', 'apple', 'apex']);
    });

    test('a source with no suggestions leaves its group empty', () => {
        const { controller, input } = setup();
        type(input, 'av');
        assert.deepEqual(controller.get('suggestions').top, null);
        assert.deepEqual(controller.get('suggestions').bottom, null);
    });

    test('does not recompute suggestions for an unchanged input', () => {
        let calls = 0;
        const source = new WordSource({
            words: ['apple'],
            getSuggestions(context) {
                calls += 1;
                return WordSource.prototype.getSuggestions.call(this, context);
            },
        });
        const { input, controller } = setup({ sources: [source] });
        type(input, 'ap');
        const before = calls;
        controller.updateContext();
        assert.equal(calls, before);
    });

    test('reshows hidden suggestions when the input is touched again', () => {
        const { controller, input, press } = setup();
        type(input, 'ap');
        press('Escape', {}, 'keyup');
        assert.equal(controller.get('isVisible'), false);
        controller.updateContext();
        assert.equal(controller.get('isVisible'), true);
    });

    test('hides when the pop over is closed from outside', () => {
        const { controller, input, shown } = setup();
        type(input, 'ap');
        shown[0].onHide();
        assert.equal(controller.get('isVisible'), false);
    });

    describe('keyboard', () => {
        test('ArrowDown and ArrowUp move the focus, wrapping', () => {
            const { input, focusedName, press } = setup();
            type(input, 'a');
            assert.equal(focusedName(), null);
            const event = press('ArrowDown');
            assert.equal(focusedName(), 'apple');
            assert.equal(event.defaultPrevented, true);
            assert.equal(event.propagationStopped, true);
            press('ArrowUp');
            assert.equal(focusedName(), 'avocado');
            press('ArrowDown');
            assert.equal(focusedName(), 'apple');
        });

        test('Enter applies the focused suggestion and submits', () => {
            const { input, press, submitted } = setup();
            type(input, 'apr');
            press('ArrowDown');
            press('Enter');
            assert.equal(input.get('value'), 'apricot');
            assert.deepEqual(input.get('selection'), { start: 7, end: 7 });
            assert.equal(input.focusCount, 1);
            assert.equal(input.autocompleted, 1);
            assert.deepEqual(submitted, ['apricot']);
        });

        test('Enter does not submit if the change says not to', () => {
            const { input, press, submitted } = setup({
                sources: [new WordSource({ words: ['apple'], submits: false })],
            });
            type(input, 'ap');
            press('ArrowDown');
            press('Enter');
            assert.equal(input.get('value'), 'apple');
            assert.deepEqual(submitted, []);
        });

        test('Enter with nothing focused just submits', () => {
            const { input, press, submitted } = setup();
            type(input, 'ap');
            const event = press('Enter');
            assert.deepEqual(submitted, ['ap']);
            assert.equal(event.defaultPrevented, false);
        });

        test('Tab applies the focused suggestion without submitting', () => {
            const { input, press, submitted } = setup({ autoFocus: true });
            type(input, 'av');
            press('Tab');
            assert.equal(input.get('value'), 'avocado');
            assert.deepEqual(submitted, []);
        });

        test('Tab applies the first suggestion when previewed as ghost text', () => {
            const { input, press } = setup();
            type(input, 'av');
            input.set('ghost', { content: 'avocado' });
            press('Tab');
            assert.equal(input.get('value'), 'avocado');
        });

        test('Tab moves focus when nothing is focused or previewed', () => {
            const { input, press } = setup();
            type(input, 'av');
            const event = press('Tab');
            assert.equal(input.get('value'), 'av');
            assert.equal(event.defaultPrevented, false);
        });

        test('Escape hides the suggestions', () => {
            const { controller, input, press } = setup();
            type(input, 'ap');
            const event = press('Escape', {}, 'keyup');
            assert.equal(controller.get('isVisible'), false);
            assert.equal(event.defaultPrevented, true);
        });

        test('keys are left alone while hidden or composing', () => {
            const { input, focusedName, press } = setup();
            assert.equal(press('ArrowDown').defaultPrevented, false);
            type(input, 'ap');
            press('ArrowDown', { isComposing: true });
            assert.equal(focusedName(), null);
        });

        test('other keys are left alone', () => {
            const { input, press } = setup();
            type(input, 'ap');
            assert.equal(press('x').defaultPrevented, false);
        });
    });

    test('exposes the input as a combobox controlling the suggestions', () => {
        const { controller, input, press } = setup();
        const aria = () => input.get('inputAttributes');
        assert.equal(aria().role, 'combobox');
        assert.equal(aria()['aria-expanded'], 'false');
        assert.equal(aria()['aria-controls'], null);
        type(input, 'ap');
        assert.equal(aria()['aria-expanded'], 'true');
        assert.equal(aria()['aria-controls'], 'suggestions');
        controller.set('activeOptionId', 'option-1');
        assert.equal(aria()['aria-activedescendant'], 'option-1');
        press('Escape', {}, 'keyup');
        assert.equal(aria()['aria-expanded'], 'false');
        assert.equal(aria()['aria-activedescendant'], null);
    });

    test('a suggestion can refuse to be applied', () => {
        const { controller, input } = setup();
        type(input, 'ap');
        const suggestion = new Word({ name: 'nope', accept: () => false });
        controller.select(suggestion, true);
        assert.equal(input.get('value'), 'ap');
    });

    test('autoFocus focuses the first suggestion', () => {
        const { input, focusedName } = setup({ autoFocus: true });
        type(input, 'ap');
        assert.equal(focusedName(), 'apple');
    });

    describe('ghost text', () => {
        test('previews the focused suggestion in the input', () => {
            const { input, press } = setup();
            type(input, 'ap');
            assert.equal(input.get('ghost'), null);
            press('ArrowDown');
            assert.equal(input.get('ghost').content, 'apple');
            press('ArrowDown');
            assert.equal(input.get('ghost').content, 'apricot');
        });

        test('is cleared when hidden', () => {
            const { input, press } = setup({ autoFocus: true });
            type(input, 'ap');
            assert.equal(input.get('ghost').content, 'apple');
            press('Escape', {}, 'keyup');
            assert.equal(input.get('ghost'), null);
        });

        test('is not shown if showGhost is false', () => {
            const { input } = setup({ autoFocus: true, showGhost: false });
            type(input, 'ap');
            assert.equal(input.get('ghost'), null);
        });
    });

    describe('detaching', () => {
        test('stops following the input when it leaves the document', () => {
            const { controller, input } = setup();
            type(input, 'ap');
            input.set('isInDocument', false);
            assert.equal(controller.get('inputView'), null);
            assert.equal(controller.get('isVisible'), false);
            type(input, 'av');
            assert.equal(controller.get('isVisible'), false);
        });

        test('detaches after a blur once the input has lost focus', async () => {
            const { controller, input } = setup();
            input.set('isFocused', false);
            controller.fire('blur');
            await nextFrame();
            assert.equal(controller.get('inputView'), null);
        });

        test('stays attached after a blur if the input is still focused', async () => {
            const { controller, input } = setup();
            controller.fire('blur');
            await nextFrame();
            assert.equal(controller.get('inputView'), input);
        });

        test('attaching to another input detaches from the first', () => {
            const { controller, input } = setup();
            const other = makeInput();
            controller.attach(other);
            attached.push(controller);
            type(input, 'ap');
            assert.equal(controller.get('isVisible'), false);
            type(other, 'ap');
            assert.equal(controller.get('isVisible'), true);
        });
    });
});

describe('OptionsFocusedController', () => {
    const setupList = () => {
        const list = ['a', 'b', 'c'];
        const focused = new OptionsFocusedController({ list });
        return { list, focused };
    };

    test('focusNext and focusPrevious wrap around', () => {
        const { focused } = setupList();
        focused.focusNext();
        assert.equal(focused.get('record'), 'a');
        focused.focusPrevious();
        assert.equal(focused.get('record'), 'c');
        focused.focusNext();
        assert.equal(focused.get('record'), 'a');
    });

    test('focusPrevious with nothing focused goes to the last', () => {
        const { focused } = setupList();
        focused.focusPrevious();
        assert.equal(focused.get('record'), 'c');
    });

    test('getAdjacent is undefined for an empty list', () => {
        const focused = new OptionsFocusedController({ list: [] });
        assert.equal(focused.getAdjacent(1), undefined);
    });
});
