import { Class, isEqual } from '../../core/Core.js';
import { getRawBoundingClientRect } from '../../dom/Element.js';
import { queueFn } from '../../foundation/RunLoop.js';
import { getViewFromNode } from '../activeViews.js';
import { ButtonView } from '../controls/ButtonView.js';
import { FileButtonView } from '../controls/FileButtonView.js';
import { PopOverView } from '../panels/PopOverView.js';
import { RootView } from '../RootView.js';
import { POINTER_DOWN, View } from '../View.js';
import { MenuFilterView } from './MenuFilterView.js';
import { MenuOptionView } from './MenuOptionView.js';

/* { observes, on, property, queue } from */
import '../../foundation/Decorators.js';

/*global document */

// The aria-haspopup value for what a menu button opens
const popupTypeOf = (menuView) =>
    menuView.isMenuView ? menuView.get('popupRole') : 'dialog';

function getClientCoords(touch) {
    const clientX =
        -Infinity < touch.clientX && touch.clientX < Infinity
            ? touch.clientX
            : null;
    const clientY =
        -Infinity < touch.clientY && touch.clientY < Infinity
            ? touch.clientY
            : null;
    return { x: clientX, y: clientY };
}

/**
    Class: O.MenuButtonView

    Extends: O.ButtonView

    A MenuButtonView reveals a menu when pressed. Example usage:

        new O.MenuButtonView({
            label: 'Select File',
            popOverView: new O.PopOverView(),
            menuView: new O.MenuView({
                showFilter: false,
                closeOnActivate: true,
                options: [
                    new O.FileButtonView({
                        label: 'Upload From Computer',
                        acceptMultiple: true,
                        target: controller,
                        method: 'uploadFiles'
                    }),
                    new O.ButtonView({
                        label: 'Select From Dropbox',
                        target: controller,
                        method: 'selectFromDropbox'
                    })
                ]
            })
        });
*/
const MenuButtonView = Class({
    Name: 'MenuButtonView',

    Extends: ButtonView,

    /**
        Property: O.MenuButtonView#type
        Type: String
        Default: 'v-MenuButton'

        Overrides default in <O.ButtonView#type>.
    */
    baseClassName: 'v-MenuButton',

    className: function () {
        return 'v-Button ' + ButtonView.prototype.className.call(this);
    }.property(...ButtonView.prototype.className.dependencies),

    /**
        Property: O.MenuButtonView#popOverView
        Type: O.PopOverView

        The <O.PopOverView> instance to use to show the menu view.
    */
    popOverView: function () {
        return new PopOverView();
    }.property(),

    /**
        Property: O.MenuButtonView#popOverViewOptions
        Type: Object

        Options to pass to <O.PopOverView#show>.
    */
    popOverOptions: {},

    /**
        Property: O.MenuButtonView#menuView
        Type: O.MenuView

        The <O.MenuView> instance to show when the button is pressed.
    */
    menuView: null,

    /**
        Property: O.MenuButtonView#ariaHasPopup
        Type: String
        Default: 'menu'

        What the button opens, for screen readers: the menuView's
        <O.MenuView#popupRole>, or 'dialog' if it's some other kind of view.
        It's taken from a menuView created with the button, and corrected
        when the button is activated, but set it if the menuView is created
        lazily, so it's right before then.
    */
    ariaHasPopup: 'menu',

    /**
        Property: O.MenuButtonView#destroyMenuViewOnClose
        Type: Boolean

        If the menu view is regenerated each time it is opened, set this to
        true to destroy the view when the pop over is closed.
    */
    destroyMenuViewOnClose: false,

    /**
        Property: O.MenuButtonView#alignMenu
        Type: String
        Default: 'left'

        Which of the menu and button edges should be aligned? Valid options are
        'left', 'right' or 'centre'.
    */
    alignMenu: 'left',

    /**
        Property: O.MenuButtonView#isInMenu
        Type: Boolean

        Is this a child view of an <O.MenuOptionView>?
    */
    isInMenu: function () {
        return this.get('parentView') instanceof MenuOptionView;
    }.property('parentView'),

    /**
        Property: O.MenuButtonView#activateOnMenuFocus
        Type: Boolean

        When nested within another menu, set to false to prevent menuView from
        being activated when focused.
    */
    activateOnMenuFocus: true,

    /**
        Property: O.MenuButtonView#activateOnTouchStart
        Type: Boolean

        For touch input, should this activate on touch start, or only on
        tap (after touch end).
    */
    activateOnTouchStart: false,

    // --- Accessibility ---

    // Cache in case menuView is nocache.
    menuViewId: '',

    didCreateLayer(layer) {
        MenuButtonView.parent.didCreateLayer.call(this, layer);
        // Not this.get('menuView'), which would create a lazy one.
        const menuView = this.menuView;
        if (menuView instanceof View && !this.hasOwnProperty('ariaHasPopup')) {
            this.set('ariaHasPopup', popupTypeOf(menuView));
        }
        layer.setAttribute('aria-haspopup', this.get('ariaHasPopup'));
        layer.setAttribute('aria-expanded', 'false');
    },

    ariaNeedsRedraw: function (self, property, oldValue) {
        return this.propertyNeedsRedraw(self, 'aria', oldValue);
    }.observes('isActive'),

    redrawAria(layer) {
        // Set ARIA attribute to link the menu DOM element to this
        // button, so screen readers know what has opened.
        layer.setAttribute('aria-controls', this.get('menuViewId'));
        // And set ARIA attribute to say that the menu is now open
        layer.setAttribute('aria-expanded', this.get('isActive') + '');
    },

    // --- Activate ---

    /**
        Method: O.MenuButtonView#activate

        Overridden to show menu associated with button, if not already visible.
        Ignores target/method/action properties.
    */
    activate(event) {
        if (!this.get('isActive') && !this.get('isDisabled')) {
            this.isKeyActivation =
                !!event && !!event.type && event.type.startsWith('key');
            this.set('isActive', true);
            const buttonView = this;
            const menuView = this.get('menuView');
            this.set('menuViewId', menuView.get('id'));
            this.set('ariaHasPopup', popupTypeOf(menuView));
            this.get('layer').setAttribute(
                'aria-haspopup',
                this.get('ariaHasPopup'),
            );
            let popOverView;
            let menuOptionView;
            const popOverOptions = Object.assign(
                {
                    view: menuView,
                    alignWithView: buttonView,
                    alignEdge: this.get('alignMenu'),
                    ariaLabelledBy: this.get('id'),
                    onHide() {
                        buttonView.set('isActive', false);
                        if (menuOptionView) {
                            menuOptionView
                                .get('controller')
                                .removeObserverForKey(
                                    'focused',
                                    popOverView,
                                    'hide',
                                );
                        }
                        if (buttonView.get('destroyMenuViewOnClose')) {
                            menuView.destroy();
                        }
                    },
                },
                this.get('popOverOptions'),
            );
            if (this.get('isInMenu')) {
                popOverView = this.getParent(PopOverView);
                const parentOptions = popOverView.get('options');
                popOverOptions.showCallout = false;
                if (this.get('activateOnMenuFocus')) {
                    const preferLeft = parentOptions.positionToThe === 'left';
                    const rootViewWidth =
                        this.getParent(RootView).get('pxWidth');
                    const position = getRawBoundingClientRect(
                        this.get('layer'),
                    );
                    menuOptionView = this.get('parentView');
                    popOverOptions.alignWithView = popOverView;
                    popOverOptions.atNode = this.get('layer');
                    popOverOptions.positionToThe =
                        preferLeft && position.left > position.width
                            ? 'left'
                            : !preferLeft &&
                                rootViewWidth - position.right > position.width
                              ? 'right'
                              : position.left < rootViewWidth - position.right
                                ? 'right'
                                : 'left';
                    popOverOptions.keepInHorizontalBounds = true;
                    popOverOptions.alignEdge = 'top';
                    popOverOptions.offsetTop = popOverOptions.view.get(
                        'showFilter',
                    )
                        ? -35
                        : -5;
                    popOverOptions.offsetLeft = 0;
                } else {
                    popOverOptions.alignWithView = parentOptions.alignWithView;
                    popOverOptions.atNode = parentOptions.atNode;
                }
            } else {
                popOverView = this.get('popOverView');
            }
            // If the isInMenu, the popOverView used will actually be a subview
            // of this popOverView, and is returned from the show method.
            popOverView = popOverView.show(popOverOptions);
            if (menuOptionView && popOverView.get('isVisible')) {
                menuOptionView
                    .get('controller')
                    .addObserverForKey('focused', popOverView, 'hide');
            }
            // Opened from the keyboard, a menu starts on its first item. This
            // runs after the menu has taken focus on entering the document.
            if (
                this.isKeyActivation &&
                menuView.isMenuView &&
                !menuView.get('showFilter') &&
                popOverView.get('isVisible')
            ) {
                queueFn('after', () => {
                    const controller = menuView.get('controller');
                    if (!controller.get('focused')) {
                        controller.focusNext();
                    }
                });
            }
        }
    },

    // --- Keep state in sync with render ---

    /**
        Method (private): O.MenuButtonView#_activateOnMousedown

        Activates the button on mousedown, not just on click. This allows the
        user to press the mouse down on the button to show the menu, drag down
        to the option they want, then release the button to select it.
    */
    _activateOnMousedown: function (event) {
        if (event.button || event.metaKey || event.ctrlKey) {
            return;
        }
        this.activate(event);
    }.on(POINTER_DOWN),

    _activateOnTouchstart: function (event) {
        if (!this.get('activateOnTouchStart') || this.get('isInMenu')) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        this._didMove = false;
        this._touchedView = null;
        this._initialCoords = getClientCoords(event.touches[0]);
        this.focus();
        this.activate(event);
    }.on('touchstart'),

    _handleTouchmove: function (event) {
        const initialCoords = this._initialCoords;
        const touch = event.changedTouches[0];
        if (!initialCoords || !touch) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();

        const coords = getClientCoords(touch);
        if (
            coords.x === null ||
            coords.y === null ||
            isEqual(coords, initialCoords)
        ) {
            return;
        }

        const node = document.elementFromPoint(coords.x, coords.y);
        if (!node) {
            return;
        }
        const view = getViewFromNode(node);
        if (!view) {
            return;
        }

        this._didMove = true;

        const menuOption =
            (view instanceof MenuOptionView && view) ||
            view.getParent(MenuOptionView);
        const lastView = this._touchedView;
        if (menuOption) {
            if (menuOption !== lastView) {
                this._initialCoords = coords;
                menuOption.takeFocus();
            }
        } else if (lastView instanceof MenuOptionView) {
            lastView.loseFocus();
        }

        this._touchedView =
            menuOption ||
            (!(view instanceof MenuFilterView) &&
                view.getParent(MenuFilterView)) ||
            view;
    }.on('touchmove'),

    _handleTouchend: function (event) {
        if (!this._initialCoords) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        const view = this._touchedView;
        const didMove = this._didMove;
        this._didMove = false;
        this._touchedView = null;
        this._initialCoords = null;
        if (
            !didMove ||
            !view ||
            view === this ||
            view === this.get('popOverView') ||
            view.getParent(MenuButtonView) === this
        ) {
            return;
        }
        if (view instanceof MenuOptionView) {
            const button = view.getFromPath('content.button');
            if (button instanceof FileButtonView) {
                button.fire('confirm', event);
                this.get('popOverView').hide();
            } else {
                view.get('controller').selectFocused();
            }
        } else if (view instanceof MenuFilterView) {
            view.focus();
        } else {
            this.get('popOverView').hide();
        }
    }.on('touchend'),
});

export { MenuButtonView };
