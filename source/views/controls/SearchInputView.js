import { Class } from '../../core/Core.js';
import { lookupKey } from '../../dom/DOMEvent.js';
import { queueFn } from '../../foundation/RunLoop.js';
import { loc } from '../../localisation/i18n.js';
import { when } from '../collections/SwitchView.js';
import { Activatable } from './Activatable.js';
import { ClearSearchButtonView } from './ClearSearchButtonView.js';
import { TextInputView } from './TextInputView.js';

/* { on } from */
import '../../foundation/Decorators.js';

/*global document */

const SearchInputView = Class({
    Name: 'SearchInputView',

    Extends: TextInputView,

    Mixin: [Activatable],

    icon: null,

    inputAttributes: {
        autocapitalize: 'off',
        autocomplete: 'off',
        autocorrect: 'off',
        spellcheck: 'false',
    },

    // Helps password managers know this is not a username input!
    name: 'search',

    baseClassName: 'v-TextInput v-SearchInput',

    draw(layer) {
        const control = this.drawControl();

        this.redrawInputAttributes(layer);
        this.redrawAriaLabel(layer);
        this.redrawTabIndex(layer);
        this.redrawTooltip(layer);

        return [
            control,
            this.get('icon'),
            when(this, 'value')
                .show([
                    new ClearSearchButtonView({
                        label: loc('Clear search'),
                        target: this,
                        method: 'reset',
                    }),
                ])
                .end(),
        ];
    },

    // Only draw the tooltip on the _domControl
    redrawTooltip() {
        const domControl = this._domControl;
        if (domControl) {
            Activatable.redrawTooltip.call(this, domControl);
        }
    },

    /**
        Method: O.SearchInputView#activate

        Overridden to focus the text view. See <O.Activatable#activate>.
    */
    activate() {
        this.focus();
    },

    reset() {
        this.set('ghost', null).set('value', '').focus();
    },

    // --- Leaving the field ---

    /**
        Property: O.SearchInputView#resultsView
        Type: O.View|null

        The view showing what the search finds. When the field gives up
        focus with one of its <O.TextInputView#blurOnKeys>, focus would be
        left on nothing, and screen readers wouldn't know where they were,
        so <#focusResults> moves it here instead, with the view's focus
        method.
    */
    resultsView: null,

    /**
        Method: O.SearchInputView#focusResults

        Moves focus to the <#resultsView>. Override to put it somewhere
        else.
    */
    focusResults() {
        const resultsView = this.get('resultsView');
        if (resultsView?.get('isInDocument')) {
            resultsView.focus();
        }
    },

    /**
        Method: O.SearchInputView#blurToResults

        Blurs the field, then calls <#focusResults> once the run loop has
        settled, if focus has been left on nothing: so not if something
        else has taken it, such as a page the search opened.
    */
    blurToResults() {
        this.blur();
        queueFn('after', this._focusResultsIfLost, this);
    },

    _focusResultsIfLost() {
        const activeElement = document.activeElement;
        if (!activeElement || activeElement === document.body) {
            this.focusResults();
        }
    },

    _focusResultsOnBlurKey: function (event) {
        if (
            !event.isComposing &&
            this.get('blurOnKeys')[lookupKey(event, true)]
        ) {
            queueFn('after', this._focusResultsIfLost, this);
        }
    }.on('keyup'),
});

export { SearchInputView };
