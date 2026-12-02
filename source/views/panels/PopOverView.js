import { Class, meta } from '../../core/Core.js';
import { lookupKey } from '../../dom/DOMEvent.js';
import {
    create as el,
    getRawBoundingClientRect,
    setStyle,
} from '../../dom/Element.js';
import { CONTROL_SELECTOR, isTabbable, isTextField } from '../../dom/focus.js';
import { queueFn } from '../../foundation/RunLoop.js';
import { RootView } from '../RootView.js';
import { POINTER_DOWN, POINTER_UP, View } from '../View.js';
import { ViewEventsController } from '../ViewEventsController.js';
import { ModalEventHandler } from './ModalEventHandler.js';

/* { property, on } from */
import '../../foundation/Decorators.js';

/*global document */

// atNode may be a Range (e.g. the editor selection), which has no isConnected.
const isAlignTargetInDocument = ({ alignWithView, atNode }) =>
    alignWithView.get('isInDocument') &&
    (!atNode || (atNode.startContainer || atNode).isConnected);

const PopOverView = Class({
    Name: 'PopOverView',

    Extends: View,

    init: function () {
        this.parentPopOverView = null;
        this.isVisible = false;
        this.options = {};
        this._alignWithView = null;
        this._returnFocusTo = null;
        this._restoreFocusWith = null;
        this._isReplacing = false;
        this._inResize = false;
        PopOverView.parent.init.apply(this, arguments);
    },

    className: function () {
        const options = this.get('options');
        const positionToThe = (options && options.positionToThe) || 'bottom';
        const alignEdge = (options && options.alignEdge) || 'left';
        const extra = options.className || '';
        return (
            'v-PopOverContainer' +
            ' v-PopOverContainer--p' +
            positionToThe.charAt(0) +
            ' v-PopOverContainer--a' +
            alignEdge.charAt(0) +
            (extra ? ' ' + extra : '')
        );
    }.property('options'),

    positioning: 'absolute',

    /**
        Property: O.PopOverView#isDialog
        Type: Boolean

        Is the pop over a modal dialog to screen readers? True if it captures
        events outside it, unless it's a menu, which has a role of its own.
        Others, such as autocomplete suggestions, leave focus in the field
        that opened them, and aria-modal would hide that field from screen
        readers.
    */
    isDialog: function () {
        const options = this.get('options');
        return (
            !!options?.view &&
            !options.allowEventsOutside &&
            !options.view.isMenuView
        );
    }.property('options'),

    ariaAttributes: function () {
        if (!this.get('isDialog')) {
            return null;
        }
        const options = this.get('options');
        const alignWithView = options.alignWithView;
        const ariaAttributes = { role: 'dialog', modal: 'true' };
        // Unless given a name, it's named after the button that opened it.
        if (options.ariaLabel) {
            ariaAttributes.label = options.ariaLabel;
        } else if (options.ariaLabelledBy) {
            ariaAttributes.labelledby = options.ariaLabelledBy;
        } else if (typeof alignWithView.get('label') === 'string') {
            ariaAttributes.labelledby = alignWithView.get('id');
        }
        return ariaAttributes;
    }.property('options'),

    draw(/* layer */) {
        const children = [
            (this._aFlex = el('div')),
            (this._popOver = el('div.v-PopOver', [
                (this._callout = el('b.v-PopOver-callout', [
                    el('b.v-PopOver-triangle'),
                ])),
            ])),
            (this._bFlex = el('div')),
        ];
        this.redrawLayer();
        return children;
    },

    redrawLayer() {
        const options = this.get('options');
        if (!options) {
            return;
        }
        const alignWithView = options.alignWithView;
        if (!isAlignTargetInDocument(options)) {
            this.hide();
            return;
        }
        const atNode =
            options.atNode ||
            (alignWithView === this.get('parentPopOverView')
                ? alignWithView._popOver
                : alignWithView.get('layer'));
        const positionToThe = options.positionToThe || 'bottom';
        const positionToTheLeftOrRight =
            positionToThe === 'left' || positionToThe === 'right';
        const alignEdge = options.alignEdge || 'left';
        const offsetTop = options.offsetTop || 0;
        const offsetLeft = options.offsetLeft || 0;
        const rootView = alignWithView.getParent(RootView);
        const position = getRawBoundingClientRect(atNode);
        const posTop = position.top;
        const posLeft = position.left;
        const posWidth = position.width;
        const posHeight = position.height;
        const aFlexEl = this._aFlex;
        const bFlexEl = this._bFlex;
        const popOverEl = this._popOver;
        const calloutEl = this._callout;
        const safeAreaInsetBottom = rootView.get('safeAreaInsetBottom');
        const layout = {};
        let calloutStyle = '';

        this.insertView(options.view, this._popOver);

        if (safeAreaInsetBottom) {
            layout.marginBottom = safeAreaInsetBottom;
        }
        switch (positionToThe) {
            case 'top':
                layout.marginBottom = Math.max(
                    safeAreaInsetBottom,
                    rootView.get('pxHeight') - posTop - offsetTop,
                );
                break;
            case 'right':
                layout.marginLeft = posLeft + posWidth + offsetLeft;
                break;
            case 'bottom':
                layout.marginTop = posTop + posHeight + offsetTop;
                break;
            case 'left':
                layout.marginRight =
                    rootView.get('pxWidth') - posLeft - offsetLeft;
                break;
        }

        let aFlex;
        let bFlex;
        let startDistance;
        let endDistance;
        switch (alignEdge) {
            case 'top':
                aFlex = '0 1 ' + (posTop + offsetTop) + 'px';
                bFlex = '1 0 0';
                break;
            case 'middle':
                startDistance = Math.round(posTop + offsetTop + posHeight / 2);
                endDistance =
                    rootView.get('pxHeight') -
                    safeAreaInsetBottom -
                    startDistance;
                aFlex = startDistance + ' 0 0';
                bFlex = endDistance + ' 0 0';
                calloutStyle =
                    'top:' +
                    (100 * startDistance) / (startDistance + endDistance) +
                    '%';
                break;
            case 'bottom':
                aFlex = '1 0 0';
                bFlex =
                    '0 1 ' +
                    (rootView.get('pxHeight') -
                        (posTop + posHeight + offsetTop)) +
                    'px';
                break;
            case 'left':
                aFlex = '0 1 ' + (posLeft + offsetLeft) + 'px';
                bFlex = '1 0 0';
                break;
            case 'centre':
                startDistance = Math.round(posLeft + offsetLeft + posWidth / 2);
                endDistance = rootView.get('pxWidth') - startDistance;
                aFlex = startDistance + ' 0 0';
                bFlex = endDistance + ' 0 0';
                calloutStyle =
                    'left:' +
                    (100 * startDistance) / (startDistance + endDistance) +
                    '%';
                break;
            case 'right':
                aFlex = '1 0 0';
                bFlex =
                    '0 1 ' +
                    (rootView.get('pxWidth') -
                        (posLeft + posWidth + offsetLeft)) +
                    'px';
                break;
        }

        if (!options.showCallout) {
            calloutStyle = 'display:none';
        }

        aFlexEl.className = positionToTheLeftOrRight
            ? 'v-PopOverContainer-top'
            : 'v-PopOverContainer-left';
        aFlexEl.style.cssText = 'flex:' + aFlex;
        bFlexEl.className = positionToTheLeftOrRight
            ? 'v-PopOverContainer-bottom'
            : 'v-PopOverContainer-right';
        bFlexEl.style.cssText = 'flex:' + bFlex;
        if (!this.get('isVisible')) {
            popOverEl.classList.remove('is-positioned');
        }
        calloutEl.style.cssText = calloutStyle;

        this.set('layout', layout).redraw().keepInBounds();
    },

    /**
        Property: O.PopOverView#parentMargin
        Type: {top: number, left: number, right: number, bottom: number}

        The popover will ensure that it is at least N pixels away from each edge
        of the parent view.
    */
    parentMargin: {
        top: 12,
        left: 12,
        right: 12,
        bottom: 12,
    },

    keepInBounds: function () {
        if (!this.get('isInDocument')) {
            return;
        }
        const rootView = this.get('parentView');
        const popOverEl = this._popOver;
        const options = this.get('options');
        const positionToThe = options.positionToThe;
        const positionToTheLeftOrRight =
            positionToThe === 'left' || positionToThe === 'right';
        const parentMargin = options.parentMargin || this.get('parentMargin');
        let keepInVerticalBounds = options.keepInVerticalBounds;
        let keepInHorizontalBounds = options.keepInHorizontalBounds;
        const calloutOffsetLeft = options.calloutOffsetLeft || 0;
        const calloutOffsetTop = options.calloutOffsetTop || 0;
        let deltaLeft = 0;
        let deltaTop = 0;

        if (keepInHorizontalBounds === undefined) {
            keepInHorizontalBounds = !positionToTheLeftOrRight;
        }
        if (keepInVerticalBounds === undefined) {
            keepInVerticalBounds = positionToTheLeftOrRight;
        }

        // Check not run off screen. We only move it on the axis the pop over
        // has been positioned along. It is up to the contents to ensure the
        // pop over is not too long in the other direction.
        const position = getRawBoundingClientRect(popOverEl);
        let gap;

        if (keepInHorizontalBounds) {
            // Check right edge
            gap = rootView.get('pxWidth') - position.right;
            // If gap is negative, move the view.
            if (gap < 0) {
                deltaLeft += gap;
                deltaLeft -= parentMargin.right;
            }

            // Check left edge
            gap = position.left + deltaLeft;
            if (gap < 0) {
                deltaLeft -= gap;
                deltaLeft += parentMargin.left;
            }
        }
        if (keepInVerticalBounds) {
            // Check bottom edge
            gap =
                rootView.get('pxHeight') -
                rootView.get('safeAreaInsetBottom') -
                position.bottom;
            if (gap < 0) {
                deltaTop += gap;
                deltaTop -= parentMargin.bottom;
            }

            // Check top edge
            gap = position.top + deltaTop;
            if (gap < 0) {
                deltaTop -= gap;
                deltaTop += parentMargin.top;
            }
        }

        if (deltaLeft || deltaTop) {
            setStyle(
                this.get('layer'),
                'transform',
                'translate(' + deltaLeft + 'px,' + deltaTop + 'px)',
            );
        }
        if (options.showCallout) {
            setStyle(
                this._callout,
                'transform',
                'translate(' +
                    (calloutOffsetLeft +
                        (positionToTheLeftOrRight ? 0 : -deltaLeft)) +
                    'px,' +
                    (calloutOffsetTop +
                        (positionToTheLeftOrRight ? -deltaTop : 0)) +
                    'px)',
            );
        }
        popOverEl.classList.add('is-positioned');
    }.queue('after'),

    viewNeedsRedraw: function () {
        this.propertyNeedsRedraw(this, 'layer');
    }.observes('options'),

    didResize() {
        if (!this._inResize) {
            // We redraw layer styles as part of redrawing layer; don't get
            // stuck in infinite call stack!
            this._inResize = true;
            this.redrawLayer();
            this._inResize = false;
        }
    },

    /*
        Options
        - view -> The view to append to the pop over
        - alignWithView -> the view to align to
        - atNode -> the node within the view to align to
        - positionToThe -> 'bottom'/'top'/'left'/'right'
        - alignEdge -> 'left'/'centre'/'right'/'top'/'middle'/'bottom'
        - showCallout -> true/false
        - offsetLeft
        - offsetTop
        - resistHiding -> true to stop clicking outside or pressing Esc closing
          the popover, false for normal behaviour; may also be a function
          returning true or false
          (incidental note: this would be nicer if options was an O.Object)
        - onHide: fn
        - restoreFocus: fn(returnFocusTo, hadFocus) -> returns focus on hide,
          in place of <O.PopOverView#restoreFocus>'s default, e.g. to find
          the element again if it's been redrawn. Like the element focus
          returns to, it's the one given when the first of a run of
          replacing pop overs was shown.
    */
    show(options) {
        const alignWithView = options.alignWithView;
        if (alignWithView === this) {
            return this.get('subPopOverView').show(options);
        }

        // Replacing another pop over, focus should return to wherever it was
        // before that one opened, not move there in between. One that allowed
        // events outside never took focus, so has nowhere to return it.
        const isVisible = this.get('isVisible');
        const inheritsFocus =
            isVisible && !this.get('options').allowEventsOutside;
        const hadFocus =
            isVisible && this.get('layer').contains(document.activeElement);
        const returnFocusTo = inheritsFocus
            ? this._returnFocusTo
            : document.activeElement;
        const restoreFocusWith = inheritsFocus
            ? this._restoreFocusWith
            : options.restoreFocus || null;
        this._isReplacing = true;
        this.hide();
        this._isReplacing = false;
        // Check before inserting: on first render, redrawLayer runs before
        // we're visible, so its hide() can't undo the rest of show(). Callers
        // may have set up state that they expect onHide to undo.
        if (!isAlignTargetInDocument(options)) {
            if (options.onHide) {
                options.onHide(options, this);
            }
            if (inheritsFocus) {
                this._returnFocusTo = returnFocusTo;
                this._restoreFocusWith = restoreFocusWith;
                this.restoreFocus(hadFocus);
            }
            return this;
        }
        if (!options.allowEventsOutside) {
            this._returnFocusTo = returnFocusTo;
            this._restoreFocusWith = restoreFocusWith;
        }
        this.set('options', options);
        alignWithView.getParent(RootView).insertView(this);
        this._alignWithView = alignWithView;
        alignWithView.addObserverForKey(
            'isInDocument',
            this,
            'alignWithViewDidChangeInDocument',
        );

        if (!options.allowEventsOutside) {
            const eventHandler = this.get('eventHandler');
            ViewEventsController.addEventTarget(eventHandler, 10);
        }
        this.set('isVisible', true);
        if (this.get('isDialog')) {
            queueFn('after', this.takeFocus, this);
        }

        return this;
    },

    // The view may just be moving, so wait for the run loop to settle before
    // repositioning (or hiding, if it's really gone).
    alignWithViewDidChangeInDocument: function () {
        this.didResize();
    }.queue('after'),

    didEnterDocument() {
        PopOverView.parent.didEnterDocument.call(this);
        this.getParent(RootView).addObserverForKey(
            'safeAreaInsetBottom',
            this,
            'viewNeedsRedraw',
        );
        return this;
    },

    willLeaveDocument() {
        this.getParent(RootView).removeObserverForKey(
            'safeAreaInsetBottom',
            this,
            'viewNeedsRedraw',
        );
        return PopOverView.parent.willLeaveDocument.call(this);
    },

    didLeaveDocument() {
        PopOverView.parent.didLeaveDocument.call(this);
        this.hide();
        return this;
    },

    hide() {
        if (this.get('isVisible')) {
            const subPopOverView = this.hasSubView()
                ? this.get('subPopOverView')
                : null;
            const eventHandler = this.get('eventHandler');
            const options = this.get('options');
            let onHide;
            if (subPopOverView) {
                subPopOverView.hide();
            }
            this._alignWithView.removeObserverForKey(
                'isInDocument',
                this,
                'alignWithViewDidChangeInDocument',
            );
            this._alignWithView = null;
            const hadFocus = this.get('layer').contains(document.activeElement);
            this.set('isVisible', false)
                .detach()
                .removeView(this.get('childViews')[0]);
            ViewEventsController.removeEventTarget(eventHandler);
            eventHandler._seenMouseDown = false;
            this.set('options', null);
            if ((onHide = options.onHide)) {
                onHide(options, this);
            }
            if (this._isReplacing) {
                this._returnFocusTo = null;
                this._restoreFocusWith = null;
            } else {
                this.restoreFocus(hadFocus);
            }
        }
        return this;
    },

    hasSubView() {
        return (
            !!meta(this).cache.subPopOverView &&
            this.get('subPopOverView').get('isVisible')
        );
    },

    subPopOverView: function () {
        return new PopOverView({ parentPopOverView: this });
    }.property(),

    // ---

    eventHandler: function () {
        return new ModalEventHandler({ view: this });
    }.property(),

    softHide(isEscape) {
        const options = this.get('options');
        if (
            this.get('isVisible') &&
            (!options.resistHiding ||
                (typeof options.resistHiding === 'function' &&
                    !options.resistHiding(isEscape)))
        ) {
            this.hide();
        }
    },

    clickedOutside(event) {
        let view = this;
        let parent;
        // if we're clicking part of the parent popOver, close its children and
        // keep it open.
        while (
            (parent = view.get('parentPopOverView')) &&
            !parent.get('layer').contains(event.target)
        ) {
            view = parent;
        }
        view.softHide(false);
    },

    keyOutside(event) {
        this.get('childViews')[0].fire(event.type, event);
    },

    closeOnEsc: function (event) {
        if (lookupKey(event) === 'Escape') {
            this.softHide(true);
        }
    }.on('keydown'),

    stopEvents: function (event) {
        event.stopPropagation();
    }.on(
        'click',
        POINTER_DOWN,
        POINTER_UP,
        'keypress',
        'keydown',
        'keyup',
        'tap',
        'contextmenu',
    ),

    // ---

    // Move focus into the pop over's content, if not there already.
    takeFocus() {
        const activeElement = document.activeElement;
        const content = this.get('childViews')[0];
        if (
            this.get('isVisible') &&
            content &&
            !this.get('layer').contains(activeElement) &&
            !(activeElement && isTextField(activeElement))
        ) {
            // The content's layer rather than our own, so the content still
            // receives key events.
            const layer = content.get('layer');
            if (!layer.hasAttribute('tabindex')) {
                layer.tabIndex = -1;
            }
            layer.focus({ preventScroll: true });
        }
    },

    // Returns focus when the modal pop over closes to wherever it was when it
    // opened, unless focus has since moved elsewhere on purpose.
    restoreFocus(hadFocus) {
        const returnFocusTo = this._returnFocusTo;
        const restoreFocusWith = this._restoreFocusWith;
        this._returnFocusTo = null;
        this._restoreFocusWith = null;
        if (restoreFocusWith) {
            restoreFocusWith(returnFocusTo, hadFocus);
        } else if (
            returnFocusTo?.isConnected &&
            (hadFocus || document.activeElement === document.body)
        ) {
            returnFocusTo.focus({ preventScroll: true });
        }
    },

    // Keep Tab within a modal pop over (a dialog or menu): clicking outside
    // would close it, so focus shouldn't leave either.
    containFocus: function (event) {
        const key = lookupKey(event);
        if (
            (key !== 'Tab' && key !== 'Shift-Tab') ||
            this.get('options')?.allowEventsOutside
        ) {
            return;
        }
        const focusable = Array.from(
            this.get('layer').querySelectorAll(
                CONTROL_SELECTOR + ', [tabindex]',
            ),
        ).filter(isTabbable);
        const index = focusable.indexOf(document.activeElement);
        const last = focusable.length - 1;
        const next =
            key === 'Shift-Tab'
                ? index <= 0
                    ? focusable[last]
                    : null
                : index === -1 || index === last
                  ? focusable[0]
                  : null;
        if (next || !focusable.length) {
            event.preventDefault();
            next?.focus();
        }
    }.on('keydown'),
});

export { PopOverView };
