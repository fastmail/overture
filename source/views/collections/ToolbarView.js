import { toPlatformKey } from '../../application/toPlatformKey.js';
import { Class, isEqual } from '../../core/Core.js';
import { lookupKey } from '../../dom/DOMEvent.js';
import { create as el, getRawBoundingClientRect } from '../../dom/Element.js';
import { CONTROL_SELECTOR, isDrawn, isTextField } from '../../dom/focus.js';
import { loc } from '../../localisation/i18n.js';
import { getViewFromNode } from '../activeViews.js';
import { MenuButtonView } from '../menu/MenuButtonView.js';
import { MenuView } from '../menu/MenuView.js';
import { PopOverView } from '../panels/PopOverView.js';
import { RootView } from '../RootView.js';
import { View } from '../View.js';
import { ViewEventsController } from '../ViewEventsController.js';

/* { property, observes } from */
import '../../foundation/Decorators.js';

// ---

/*global MutationObserver, window */

const toView = function (name) {
    return name === '-'
        ? el('span.v-Toolbar-divider')
        : name === '*'
          ? null
          : this._views[name];
};

const OverflowMenuView = Class({
    Name: 'OverflowMenuView',

    Extends: MenuButtonView,

    didEnterDocument() {
        OverflowMenuView.parent.didEnterDocument.call(this);
        this.setShortcuts(null, '', {}, this.get('shortcuts'));
        return this;
    },

    willLeaveDocument() {
        this.setShortcuts(null, '', this.get('shortcuts'), {});
        return OverflowMenuView.parent.willLeaveDocument.call(this);
    },

    shortcuts: function () {
        const views = this.getFromPath('menuView.options');
        return views
            ? views.reduce((acc, view) => {
                  const shortcut = view.get('shortcut');
                  if (shortcut) {
                      shortcut.split(' ').forEach((key) => {
                          acc[toPlatformKey(key)] = view;
                      });
                  }
                  return acc;
              }, {})
            : {};
    }.property('menuView'),

    setShortcuts: function (_, __, oldShortcuts, shortcuts) {
        if (this.get('isInDocument')) {
            const kbShortcuts = ViewEventsController.kbShortcuts;
            if (!shortcuts) {
                shortcuts = this.get('shortcuts');
            }
            for (const key in oldShortcuts) {
                kbShortcuts.deregister(key, this, 'activateButton');
            }
            for (const key in shortcuts) {
                kbShortcuts.register(key, this, 'activateButton');
            }
        }
    }.observes('shortcuts'),

    activateButton(event) {
        const key = lookupKey(event);
        const button = this.get('shortcuts')[key];
        if (button instanceof MenuButtonView) {
            this.activate(event);
            // Opened from the keyboard, the overflow menu focuses its first
            // item unless one is focused already, and a change of focus would
            // close the submenu.
            const controller = this.get('menuView').get('controller');
            const option = controller
                .get('content')
                .find((item) => item.get('button') === button);
            if (option) {
                controller.focus(option);
            }
        }
        button.activate(event);
    },
});

const viewIsBeforeFlex = function (view, flex) {
    const layer = view.get('layer');
    const childNodes = flex.parentNode.childNodes;
    for (let i = childNodes.length - 1; i >= 0; i -= 1) {
        const node = childNodes[i];
        if (node === layer) {
            return false;
        }
        if (node === flex) {
            return true;
        }
    }
    return true;
};

// Controls that use the arrow keys, Home or End themselves
const usesArrowKeys = (node) =>
    isTextField(node) || node.nodeName === 'SELECT' || node.type === 'range';

const ToolbarView = Class({
    Name: 'ToolbarView',

    Extends: View,

    className: 'v-Toolbar',

    config: 'standard',
    minimumGap: 20,
    preventOverlap: false,
    popOverOptions: null,
    overflowMenuType: '',

    /**
        Property: O.ToolbarView#focusWithArrowKeys
        Type: Boolean
        Default: true

        If true, the toolbar is a single stop in the Tab order, and the arrow
        keys, Home and End move focus between its controls, as expected of an
        ARIA toolbar. Tab goes to whichever control was last moved to. This
        keeps the Tab order short while leaving every control, including the
        overflow menu, reachable from the keyboard. A control that uses those
        keys itself, such as a text field, keeps them: it stays a Tab stop of
        its own, and the arrow keys skip it.
    */
    focusWithArrowKeys: true,

    ariaAttributes: function () {
        return this.get('focusWithArrowKeys') ? { role: 'toolbar' } : null;
    }.property('focusWithArrowKeys'),

    init: function (/* ...mixins */) {
        ToolbarView.parent.constructor.apply(this, arguments);
        const config = {
            type: this.get('overflowMenuType'),
            label: loc('More'),
            shortcut: '.',
            popOverView: this.popOverView || new PopOverView(),
        };
        const popOverOptions = this.get('popOverOptions');
        if (popOverOptions) {
            config.popOverOptions = popOverOptions;
        }
        this._views = {
            overflow: new OverflowMenuView(config),
        };
        this._configs = {
            standard: {
                left: [],
                right: [],
            },
        };
        this._widths = {};
        this._flex = null;
        this._tabStop = null;
        this._controlsObserver = null;
    },

    destroy() {
        const views = this._views;
        for (const name in views) {
            const view = views[name];
            if (!view.get('parentView')) {
                view.destroy();
            }
        }
        ToolbarView.parent.destroy.call(this);
    },

    registerView(name, view, _dontMeasure) {
        this._views[name] = view;
        if (
            !_dontMeasure &&
            this.get('isInDocument') &&
            this.get('preventOverlap')
        ) {
            this.measureViews();
        }
        return this;
    },

    registerViews(views) {
        for (const name in views) {
            this.registerView(name, views[name], true);
        }
        if (this.get('isInDocument') && this.get('preventOverlap')) {
            this.measureViews();
        }
        return this;
    },

    registerConfig(name, config) {
        this._configs[name] = config;
        if (this.get('config') === name) {
            this.computedPropertyDidChange('config');
        }
        return this;
    },

    registerConfigs(configs) {
        for (const name in configs) {
            this.registerConfig(name, configs[name]);
        }
        return this;
    },

    getView(name) {
        return this._views[name];
    },

    // --- Arrow key focus

    getControls() {
        return Array.from(this.get('layer').querySelectorAll(CONTROL_SELECTOR));
    },

    getFocusableControls() {
        return this.getControls().filter(
            (control) =>
                !control.disabled &&
                !usesArrowKeys(control) &&
                isDrawn(control),
        );
    },

    // Hidden and disabled controls are taken out of the Tab order too, so
    // they don't become extra Tab stops when they're shown or enabled.
    setTabStop(target) {
        this._tabStop = target;
        for (const control of this.getControls()) {
            if (usesArrowKeys(control)) {
                continue;
            }
            const tabIndex = control === target ? 0 : -1;
            const view = getViewFromNode(control);
            // A control view would put back its own tabIndex on redraw. Its
            // control may be its layer, or inside it, as with a checkbox.
            if (
                view &&
                'tabIndex' in view &&
                (view.get('layer') === control || view._domControl === control)
            ) {
                view.set('tabIndex', tabIndex);
            } else {
                control.tabIndex = tabIndex;
            }
        }
    },

    tabStopNeedsUpdate: function () {
        if (this.get('focusWithArrowKeys') && this.get('isInDocument')) {
            const controls = this.getFocusableControls();
            if (controls.length) {
                this.setTabStop(
                    controls.includes(this._tabStop)
                        ? this._tabStop
                        : controls[0],
                );
            }
        }
    }
        .queue('after')
        .observes('isInDocument', 'left', 'right'),

    moveFocusWithArrowKeys: function (event) {
        if (!this.get('focusWithArrowKeys')) {
            return;
        }
        const key = lookupKey(event);
        if (
            key !== 'ArrowLeft' &&
            key !== 'ArrowRight' &&
            key !== 'Home' &&
            key !== 'End'
        ) {
            return;
        }
        if (usesArrowKeys(event.target)) {
            return;
        }
        const controls = this.getFocusableControls();
        const index = controls.findIndex((control) =>
            control.contains(event.target),
        );
        if (index === -1) {
            return;
        }
        const last = controls.length - 1;
        const target =
            controls[
                key === 'Home'
                    ? 0
                    : key === 'End'
                      ? last
                      : key === 'ArrowLeft'
                        ? index === 0
                            ? last
                            : index - 1
                        : index === last
                          ? 0
                          : index + 1
            ];
        event.preventDefault();
        event.stopPropagation();
        this.setTabStop(target);
        target.focus();
    }.on('keydown'),

    getConfig(config) {
        return this._configs[config] || null;
    },

    // ---

    leftConfig: function () {
        const configs = this._configs;
        const config = configs[this.get('config')];
        return (config && config.left) || configs.standard.left;
    }.property('config'),

    rightConfig: function () {
        const configs = this._configs;
        const config = configs[this.get('config')];
        return (config && config.right) || configs.standard.right;
    }.property('config'),

    left: function () {
        let leftConfig = this.get('leftConfig');
        let overflowConfig = null;
        if (this.get('preventOverlap')) {
            const rightConfig = this.get('rightConfig');
            const widths = this._widths;
            const computedWidth = window.getComputedStyle(
                this.get('layer'),
            ).width;
            // If not yet laid out by the browser, this will return either the
            // empty string (if not in the document), or sometimes a %
            // (e.g. "100%") if display:none; neither are usable, so treat both
            // as 0 and get fallback width instead.
            let pxWidth = computedWidth.endsWith('px')
                ? parseInt(computedWidth, 10)
                : 0;
            if (!pxWidth) {
                const rootView = this.getParent(RootView);
                pxWidth = rootView ? rootView.get('pxWidth') : 1024;
            }
            pxWidth -= this.get('minimumGap');
            let i;
            let l;
            for (i = 0, l = rightConfig.length; i < l; i += 1) {
                pxWidth -= widths[rightConfig[i]];
            }
            for (i = 0, l = leftConfig.length; i < l; i += 1) {
                const config = leftConfig[i];
                if (config === '*') {
                    break;
                } else {
                    pxWidth -= widths[config];
                }
            }
            if (pxWidth < 0 || i < l) {
                pxWidth -= widths.overflow;

                while (pxWidth < 0 && i > 0) {
                    i -= 1;
                    pxWidth += widths[leftConfig[i]];
                }

                // A button keeps the divider after it as its gap before the
                // next one; without room for both, it goes in the menu too.
                if (leftConfig[i] === '-') {
                    i -= 1;
                }
                // A spacer positions the buttons after it, so keep it in
                // the toolbar rather than leave an empty row in the menu.
                while (i < l && this._views[leftConfig[i]]?.get('isSpacer')) {
                    i += 1;
                }
                // If only spacers were left, there's nothing for a More
                // menu to hold.
                if (i === l) {
                    overflowConfig = null;
                } else if (i > 0) {
                    overflowConfig = leftConfig.slice(i);
                    leftConfig = leftConfig.slice(0, i);
                    leftConfig.push('overflow');
                } else {
                    overflowConfig = leftConfig;
                    leftConfig = ['overflow'];
                }
            }
        } else {
            const i = leftConfig.indexOf('*');
            if (i > -1) {
                overflowConfig = leftConfig.slice(i);
                leftConfig = leftConfig.slice(0, i);
                leftConfig.push('overflow');
            }
        }
        if (
            overflowConfig &&
            !isEqual(this._oldOverflowConfig, overflowConfig)
        ) {
            const overflowMenuButton = this._views.overflow;
            if (overflowMenuButton.get('isActive')) {
                overflowMenuButton.get('popOverView').hide();
            }
            overflowMenuButton.set(
                'menuView',
                new MenuView({
                    showFilter: false,
                    options: overflowConfig
                        .map(toView, this)
                        .filter(
                            (view) =>
                                view instanceof View && !view.get('isSpacer'),
                        ),
                }),
            );
        }
        this._oldOverflowConfig = overflowConfig;
        return leftConfig.map(toView, this);
    }.property('leftConfig', 'rightConfig', 'pxWidth'),

    right: function () {
        return this.get('rightConfig').map(toView, this);
    }.property('rightConfig'),

    measureViews() {
        const widths = this._widths;
        const views = this._views;
        const measureView = new View({
            className: 'v-Toolbar-measure',
            layerStyles: {},
            childViews: Object.values(views).filter(
                (view) => !view.get('parentView'),
            ),
            draw(layer) {
                return [
                    el('span.v-Toolbar-divider'),
                    View.prototype.draw.call(this, layer),
                ];
            },
        });
        this.insertView(measureView, null, 'top');

        const unused = measureView.get('childViews');
        const container = measureView.get('layer');
        const containerBoundingClientRect = getRawBoundingClientRect(container);
        const firstButton = unused.length ? unused[0].get('layer') : null;

        for (const name in views) {
            widths[name] = views[name].get('pxWidth') || widths[name];
        }

        // Want to include any left/right margin, so get difference between
        // edge of first button and start of container
        widths['-'] =
            (firstButton
                ? getRawBoundingClientRect(firstButton).left
                : containerBoundingClientRect.right) -
            containerBoundingClientRect.left;

        this.removeView(measureView);
        for (let i = unused.length - 1; i >= 0; i -= 1) {
            measureView.removeView(unused[i]);
        }
        measureView.destroy();

        return this;
    },

    didEnterDocument() {
        ToolbarView.parent.didEnterDocument.call(this);
        if (this.get('preventOverlap')) {
            this.measureViews();
        }
        // A control can be disabled, hidden or shown without the toolbar
        // being redrawn. If it's the Tab stop, the toolbar would have none.
        if (this.get('focusWithArrowKeys')) {
            if (!this._controlsObserver) {
                this._controlsObserver = new MutationObserver(() =>
                    this.tabStopNeedsUpdate(),
                );
            }
            this._controlsObserver.observe(this.get('layer'), {
                subtree: true,
                childList: true,
                attributes: true,
                attributeFilter: ['class', 'disabled', 'hidden', 'style'],
            });
        }
        return this;
    },

    willLeaveDocument() {
        this._controlsObserver?.disconnect();
        return ToolbarView.parent.willLeaveDocument.call(this);
    },

    draw(/* layer */) {
        return [
            this.get('left'),
            (this._flex = el('div.v-Toolbar-flex')),
            this.get('right'),
        ];
    },

    toolbarNeedsRedraw: function (self, property, oldValue) {
        if (oldValue) {
            this.propertyNeedsRedraw(self, property, oldValue);
        }
    }.observes('left', 'right'),

    redrawLeft(layer, oldViews) {
        this.redrawSide(layer, true, oldViews, this.get('left'));
    },
    redrawRight(layer, oldViews) {
        this.redrawSide(layer, false, oldViews, this.get('right'));
    },

    redrawSide(layer, isLeft, oldViews, newViews) {
        let start = 0;
        let isSideEqual = true;
        const flex = this._flex;

        for (let i = start, l = oldViews.length; i < l; i += 1) {
            const view = oldViews[i];
            const newView = newViews[i];
            if (view instanceof View) {
                if (isSideEqual && view === newView) {
                    start += 1;
                } else {
                    isSideEqual = false;
                    // Check it hasn't already swapped sides!
                    if (viewIsBeforeFlex(view, flex) === isLeft) {
                        this.removeView(view);
                    }
                }
            } else {
                if (isSideEqual && newView && !(newView instanceof View)) {
                    start += 1;
                    newViews[i] = view;
                } else {
                    layer.removeChild(view);
                }
            }
        }
        for (let i = start, l = newViews.length; i < l; i += 1) {
            const view = newViews[i];
            if (view instanceof View) {
                const parent = view.get('parentView');
                if (parent) {
                    parent.removeView(view);
                }
                this.insertView(
                    view,
                    isLeft ? flex : layer,
                    isLeft ? 'before' : 'bottom',
                );
            } else if (view) {
                layer.insertBefore(view, isLeft ? flex : null);
            }
        }
    },

    preventOverlapDidChange: function () {
        if (this.get('preventOverlap') && this.get('isInDocument')) {
            this.measureViews().computedPropertyDidChange('left');
        }
    }
        .queue('after')
        .observes('preventOverlap')
        .on('button:resize'),
});

ToolbarView.OverflowMenuView = OverflowMenuView;

export { ToolbarView, OverflowMenuView };
