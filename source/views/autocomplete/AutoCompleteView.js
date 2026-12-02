import { Class } from '../../core/Core.js';
import { create as el } from '../../dom/Element.js';
import { bind } from '../../foundation/Binding.js';
import { ObservableArray } from '../../foundation/ObservableArray.js';
import { loc } from '../../localisation/i18n.js';
import { ListView } from '../collections/ListView.js';
import { ProgressiveListView } from '../collections/ProgressiveListView.js';
import { TrueVisibleRect } from '../collections/TrueVisibleRect.js';
import { ScrollView } from '../containers/ScrollView.js';
import { ButtonView } from '../controls/ButtonView.js';
import { POINTER_DOWN, POINTER_MOVE, View } from '../View.js';
import {
    AutoCompleteOptionView,
    ProgressiveAutocompleteOptionView,
} from './AutoCompleteOptionView.js';

// ---

const AutocompleteSourceView = Class({
    Name: 'AutocompleteSourceView',

    Extends: View,
    Mixin: TrueVisibleRect,

    className: 'v-AutoComplete-source',

    draw() {
        const context = this.get('context');
        const focused = this.get('focused');
        const source = this.get('source');
        const suggestions = this.get('suggestions');
        const name = source.get('name');
        const isProgressive =
            suggestions.length > 25 && !!source.get('itemHeight');
        const SuggestionListView = isProgressive
            ? ProgressiveListView
            : ListView;
        const SuggestionOptionView = isProgressive
            ? ProgressiveAutocompleteOptionView
            : AutoCompleteOptionView;
        return [
            // A listbox may only contain options and groups, and the group
            // below is already named, so this row is hidden from screen
            // readers. Focus stays in the input, so its button is for the
            // mouse only anyway.
            name
                ? el(
                      'div.v-AutoComplete-sourceName.u-flex.u-items-center',
                      { 'aria-hidden': 'true' },
                      [
                          el('span.u-trim.u-color-unimportant', [name]),
                          source.isClearable(context)
                              ? [
                                    el('span.u-flex-1'),
                                    new ButtonView({
                                        type: 'v-Button--sizeS v-Button--subtle',
                                        label: loc('Clear all'),
                                        tabIndex: -1,
                                        target: source,
                                        method: 'clear',
                                    }),
                                ]
                              : null,
                      ],
                  )
                : null,
            new SuggestionListView({
                controller: context,
                className: 'v-AutoComplete-suggestions',
                ariaAttributes: name
                    ? { role: 'group', label: name }
                    : { role: 'presentation' },
                focused,
                itemHeight: source.get('itemHeight'),
                ItemView: SuggestionOptionView,
                content: new ObservableArray(suggestions),
            }),
        ];
    },
});

const AutoCompleteView = Class({
    Name: 'AutoCompleteView',

    Extends: View,

    className: 'v-AutoComplete',

    ariaAttributes: {
        role: 'listbox',
    },

    layout: bind(null, 'controller*inputView.pxWidth', (pxWidth) => {
        return {
            width: pxWidth,
        };
    }),

    drawHeader(/*context*/) {
        return null;
    },

    drawSources(sources, focused, context) {
        return sources.map(({ source, suggestions }) => {
            return new AutocompleteSourceView({
                source,
                suggestions,
                focused,
                context,
            });
        });
    },

    draw() {
        const controller = this.get('controller');
        const context = controller.get('context');
        const focused = controller.get('focused');

        const { top, middle, bottom } = controller.get('suggestions');
        let header = this.drawHeader(context);
        if (header && !Array.isArray(header)) {
            header = [header];
        }
        return [
            header ? el('div.v-AutoComplete-header', header) : null,
            top ? this.drawSources(top, focused, context) : null,
            middle
                ? new ScrollView({
                      positioning: 'relative',
                      className: 'v-Scroll',
                      childViews: this.drawSources(middle, focused, context),
                      _restoreScroll: null,
                  })
                : null,
            bottom ? this.drawSources(bottom, focused, context) : null,
        ];
    },

    suggestionsDidChange: function () {
        this.viewNeedsRedraw();
    }.observes('suggestions'),

    listen: function () {
        const layer = this.get('layer');
        if (this.get('isInDocument')) {
            layer.addEventListener(POINTER_MOVE, this, false);
            layer.addEventListener('mouseout', this, false);
            layer.addEventListener('mousedown', this, false);
        } else {
            layer.removeEventListener('mousedown', this, false);
            layer.removeEventListener('mouseout', this, false);
            layer.removeEventListener(POINTER_MOVE, this, false);
        }
    }.observes('isInDocument'),

    // Stop the input losing focus when interacting with the popover. Views
    // don't get pointer events for touch (see RootView), but the browser
    // moves focus on the compatibility mousedown that follows a tap, so we
    // listen for that on the layer directly too.
    mousedown: function (event) {
        event.preventDefault();
    }.on(POINTER_DOWN, 'mousedown'),
});

// ---

export { AutoCompleteView };
