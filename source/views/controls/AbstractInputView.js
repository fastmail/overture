import { Class } from '../../core/Core.js';
import { REQUIRED } from '../../datastore/record/ValidationError.js';
import { create as el } from '../../dom/Element.js';
import { CONTROL_SELECTOR } from '../../dom/focus.js';
import { AbstractControlView } from './AbstractControlView.js';

/* { on, observes } from */
import '../../foundation/Decorators.js';

/**
    Class: O.AbstractInputView

    Extends: O.View

    The superclass for most DOM-control view classes. This is an abstract class
    and should not be instantiated directly; it is only intended to be
    subclassed.
*/
const AbstractInputView = Class({
    Name: 'AbstractInputView',

    Extends: AbstractControlView,

    /**
        Property: O.AbstractInputView#label
        Type: String|Element|null
        Default: null

        A label for the control, to be displayed next to it.
    */
    label: null,

    /**
        Property: O.AbstractInputView#ariaLabel
        Type: String|null
        Default: null

        The control's name for screen readers, when it has no visible
        <#label>.
    */
    ariaLabel: null,

    /**
        Property: O.AbstractInputView#description
        Type: String|Element|null
        Default: null

        A description for the control, to be displayed next to it.
    */
    description: null,

    /**
        Property: O.AbstractInputView#name
        Type: String|undefined
        Default: undefined

        If set, this will be the name attribute of the control.
    */
    name: undefined,

    /**
        Property: O.AbstractInputView#value
        Type: *
        Default: false

        The value represented by this control, for example true/false if a
        checkbox is checked/unchecked, or the text input into a textarea.
    */
    value: false,

    /**
        Property: O.AbstractInputView#error
        Type: ValidationError|null
        Default: null

        A validation error for this input.
    */
    error: null,

    /**
        Property: O.AbstractInputView#isValid
        Type: Boolean
        Default: true

        If false, an `is-invalid' class will be added to the view's class name.
    */
    isValid: function (isValid) {
        if (isValid !== undefined) {
            return isValid;
        }
        const error = this.get('error');
        if (error && error.type !== REQUIRED) {
            return this.get('isFocused');
        }
        return true;
    }.property('error', 'isFocused'),

    /**
        Property: O.AbstractInputView#inputAttributes
        Type: Object

        Extra attributes to add to the text view. Examples include:

        - maxLength: Number
        - autocomplete: 'on' or 'off'
        - autocapitalize: 'on' or 'off'
        - autocorrect: 'on' or 'off'
        - pattern: String (regexp)
    */
    inputAttributes: {
        // The real value to turn off autocomplete is "off". However, browsers
        // mostly ignore that these days, as they think they know better,
        // *sigh*. So instead we set this to "ignore" - as this is not a value
        // they understand, the browser doesn't know what autocomplete options
        // to give so in effect this turns off autocomplete!
        autocomplete: 'ignore',
    },

    /**
        Property: O.AbstractInputView#className
        Type: String
        Default: baseClassName

        Overrides default in <O.View#className>.
    */
    className: function () {
        const type = this.get('type');
        return (
            this.get('baseClassName') +
            (this.get('isDisabled') ? ' is-disabled' : '') +
            (this.get('isFocused') ? ' is-focused' : '') +
            (this.get('isValid') ? '' : ' is-invalid') +
            (type ? ' ' + type : '')
        );
    }.property('baseClassName', 'isDisabled', 'isFocused', 'isValid', 'type'),

    /**
        Method: O.AbstractInputView#drawControl

        Overridden by subclasses to create a DOM input control. Must set
        this._domControl for O.AbstractInputView#drawLabel.
    */
    drawControl() {
        throw new Error('drawControl() must be overridden in subclass');
    },

    /**
        Method: O.AbstractInputView#drawLabel

        Creates a label element for the DOM input control returned by
        O.AbstractInputView#drawControl.
    */
    drawLabel(label) {
        const control = this._domControl;
        return el('label', { for: control && control.id }, [label]);
    },

    /**
        Method: O.AbstractInputView#drawDescription

        Creates a label element for the DOM input control returned by
        O.AbstractInputView#drawControl.
    */
    drawDescription(description) {
        return el('p', [description]);
    },

    /**
        Method: O.AbstractInputView#drawHelp

        Indirection for O.AbstractInputView#drawDescription to allow
        conditionally drawing descriptions e.g. for input validity.
    */
    drawHelp() {
        const description = this.get('description');
        return description ? this.drawDescription(description) : null;
    },

    /**
        Method: O.AbstractInputView#linkHelp

        Makes screen readers read the help text (description or error) when
        the control is focused. Call again with the new node if the help is
        redrawn. Other ids in the control's aria-describedby are kept.

        Parameters:
            helpEl - {Node|Node[]|null} The help, as returned by
                     O.AbstractInputView#drawHelp. Only a single element is
                     linked; anything else unlinks.
    */
    linkHelp(helpEl) {
        const control = this._domControl;
        if (!control) {
            return;
        }
        const oldHelpId = this._helpId;
        const ids = (control.getAttribute('aria-describedby') || '')
            .split(' ')
            .filter((id) => id && id !== oldHelpId);
        this._helpId = null;
        if (helpEl && helpEl.nodeType === 1) {
            if (!helpEl.id) {
                helpEl.id = this.get('id') + '-help';
            }
            this._helpId = helpEl.id;
            ids.push(helpEl.id);
        }
        if (ids.length) {
            control.setAttribute('aria-describedby', ids.join(' '));
        } else {
            control.removeAttribute('aria-describedby');
        }
    },

    /**
        Method: O.AbstractInputView#linkLabel

        For a control in a `<label>` that holds its description too, as a
        checkbox or radio option is: names the control from the label text
        alone, and links the description, so the text is read only as the
        control's name and description, not again after them. A label with
        a link or other control in it is left visible to screen readers, so
        that stays reachable.

        Parameters:
            control     - {Element} The input.
            label       - {Node|Node[]|null} The drawn label. Only a single
                          element names the control.
            description - {Node|null} (optional) The drawn description, if
                          it isn't linked with <#linkHelp>.
    */
    linkLabel(control, label, description) {
        if (label && label.nodeType === 1) {
            if (!label.id) {
                label.id = control.id + '-label';
            }
            control.setAttribute('aria-labelledby', label.id);
            if (!label.querySelector?.(CONTROL_SELECTOR + ', [tabindex]')) {
                label.setAttribute('aria-hidden', 'true');
            }
        }
        if (description && description.nodeType === 1) {
            if (!description.id) {
                description.id = control.id + '-description';
            }
            control.setAttribute('aria-describedby', description.id);
        }
    },

    draw(layer) {
        const controlEl = this.drawControl();
        const label = this.get('label');
        const labelEl = label ? this.drawLabel(label) : null;
        const descriptionEl = this.drawHelp();

        this.linkHelp(descriptionEl);
        this.redrawIsValid();
        this.redrawInputAttributes(layer);
        this.redrawAriaLabel(layer);
        this.redrawTabIndex(layer);

        return [labelEl, controlEl, descriptionEl];
    },

    // --- Keep render in sync with state ---

    abstractInputNeedsRedraw: function (self, property, oldValue) {
        return this.propertyNeedsRedraw(self, property, oldValue);
    }.observes('inputAttributes', 'ariaLabel', 'name', 'value', 'isValid'),

    /**
        Method: O.AbstractInputView#redrawIsValid

        Sets aria-invalid on the DOM control to match the <#isValid> property.
    */
    redrawIsValid() {
        const control = this._domControl;
        if (!control) {
            return;
        }
        if (this.get('isValid')) {
            control.removeAttribute('aria-invalid');
        } else {
            control.setAttribute('aria-invalid', 'true');
        }
    },

    /**
        Method: O.AbstractInputView#redrawInputAttributes

        Updates any other properties of the `<input>` element.
    */
    redrawInputAttributes() {
        const inputAttributes = this.get('inputAttributes');
        const control = this._domControl;
        for (const property in inputAttributes) {
            control.set(property, inputAttributes[property]);
        }
    },

    /**
        Method: O.AbstractInputView#redrawAriaLabel

        Updates the aria-label attribute on the DOM control to match the
        <#ariaLabel> property.
    */
    redrawAriaLabel() {
        const control = this._domControl;
        const ariaLabel = this.get('ariaLabel');
        if (!control) {
            return;
        }
        if (ariaLabel) {
            control.setAttribute('aria-label', ariaLabel);
        } else {
            control.removeAttribute('aria-label');
        }
    },

    /**
        Method: O.AbstractInputView#redrawName

        Updates the name attribute on the DOM control to match the name
        property of the view.
    */
    redrawName() {
        this._domControl.name = this.get('name');
    },

    /**
        Method: O.AbstractInputView#redrawValue

        Updates the content of the input to match the <#value> property.
    */
    redrawValue() {
        this._domControl.value = this.get('value');
    },

    // --- Input ---

    userDidInput(value) {
        this.set('value', value);
    },
});

export { AbstractInputView };
