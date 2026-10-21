import { Class } from '../../core/Core.js';
import { announce } from '../../dom/announce.js';
import { isClickModified, lookupKey } from '../../dom/DOMEvent.js';
import { bind, bindTwoWay } from '../../foundation/Binding.js';
import { Obj } from '../../foundation/Object.js';
import { queueFn } from '../../foundation/RunLoop.js';
import { ScrollView } from '../containers/ScrollView.js';
import { SearchInputView } from '../controls/SearchInputView.js';
import { View } from '../View.js';
import { ViewEventsController } from '../ViewEventsController.js';

/* { on } from */
import '../../foundation/Decorators.js';

const MenuFilterView = Class({
    Name: 'MenuFilterView',

    Extends: View,

    isFiltering: bind('controller*isFiltering'),

    // The accessible name of the input, if it has no placeholder to use.
    ariaLabel: null,
    // The id of the listbox this filters, which the input controls (or
    // several ids, space-separated, if its options are split across lists).
    listId: null,
    // The view of the highlighted option in that list.
    activeOption: null,

    // Some filters are moved off screen until the user starts typing.
    ariaAttributes: function () {
        return this.get('isFiltering') ? null : { hidden: 'true' };
    }.property('isFiltering'),

    className: function () {
        return (
            'v-MenuFilter' + (this.get('isFiltering') ? ' is-filtering' : '')
        );
    }.property('isFiltering'),

    draw(/* layer */) {
        const controller = this.get('controller');
        const searchTextView = (this._input = new SearchInputView({
            shortcut: this.get('shortcut'),
            placeholder: this.get('placeholder'),
            ariaLabel: this.get('ariaLabel') || this.get('placeholder'),
            tabIndex: -1,
            blurOnKeys: {},
            value: bindTwoWay(controller, 'search'),
            getShortcutTarget() {
                return null;
            },
        }));
        this.redrawInputAria();

        return searchTextView;
    },

    search: bind('controller*search'),

    // Screen readers don't announce a change of active descendant caused by
    // typing (only by the arrow keys), so announce the option that typing
    // has highlighted.
    announceMatch: function () {
        const option = this.get('activeOption');
        if (this.get('listId') && this.get('search') && option) {
            announce(option.get('layer').textContent.trim());
        }
    }
        .queue('after')
        .observes('search'),

    redrawInputAria: function () {
        const input = this._input;
        const listId = this.get('listId');
        if (!input || !listId) {
            return;
        }
        input.set('inputAttributes', {
            ...input.get('inputAttributes'),
            'role': 'combobox',
            'aria-autocomplete': 'list',
            'aria-expanded': 'true',
            'aria-controls': listId,
            'aria-activedescendant': this.get('activeOption')?.get('id'),
        });
    }.observes('listId', 'activeOption'),

    // ---

    focus() {
        this._input.focus();
        return this;
    },

    blur() {
        this._input.blur();
        return this;
    },

    setup: function () {
        const controller = this.get('controller');
        if (this.get('isInDocument')) {
            controller.on('done', this, 'blur');
        } else {
            controller.off('done', this, 'blur');
            controller.set('isFiltering', false);
        }
    }.observes('isInDocument'),

    willLeaveDocument() {
        this.blur();
        return MenuFilterView.parent.willLeaveDocument.call(this);
    },

    // ---

    didFocus: function () {
        this.get('controller').set('isFiltering', true);
        const scrollView = this.getParent(ScrollView);
        if (scrollView) {
            scrollView.scrollTo(0, 0, false);
        }
    }.on('focus'),

    handler: function () {
        return new Obj({
            view: this._input,
            controller: this.get('controller'),
            done: function (event) {
                if (!isClickModified(event)) {
                    queueFn('after', () => {
                        if (!this.view.get('isFocused')) {
                            this.controller.set('isFiltering', false);
                        }
                    });
                }
            }.on('click', 'keydown'),
        });
    }.property(),

    // A filter menu's controller starts out filtering, so this has to check
    // on entering the document as well as when isFiltering changes.
    captureEvents: function () {
        const shouldCapture =
            this.get('isFiltering') && this.get('isInDocument');
        if (shouldCapture === !!this._isCapturing) {
            return;
        }
        this._isCapturing = shouldCapture;
        const handler = this.get('handler');
        if (shouldCapture) {
            ViewEventsController.addEventTarget(handler, 15);
        } else {
            ViewEventsController.removeEventTarget(handler);
        }
    }.observes('isFiltering', 'isInDocument'),

    // ---

    keydown: function (event) {
        const controller = this.get('controller');
        let scrollView;
        ViewEventsController.kbShortcuts.set('inKBMode', true);
        switch (lookupKey(event)) {
            case 'Escape':
                if (controller.get('search')) {
                    controller.resetSearch();
                } else {
                    controller.done();
                }
                break;
            case 'Enter':
                controller.selectFocused();
                break;
            case 'Ctrl-k':
            case 'ArrowUp':
                controller.focusPrevious();
                break;
            case 'Ctrl-j':
            case 'ArrowDown':
                controller.focusNext();
                break;
            case 'ArrowLeft':
                if (!controller.collapseFocused()) {
                    return;
                }
                break;
            case 'ArrowRight':
                if (!controller.expandFocused()) {
                    return;
                }
                break;
            default:
                scrollView = this.getParent(ScrollView);
                if (scrollView) {
                    scrollView.scrollTo(0, 0, false);
                }
                return;
        }
        event.stopPropagation();
        event.preventDefault();
    }.on('keydown'),
});

export { MenuFilterView };
