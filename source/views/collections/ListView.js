import { Class } from '../../core/Core.js';
import { appendChildren } from '../../dom/Element.js';
import { bind } from '../../foundation/Binding.js';
import { didError } from '../../foundation/RunLoop.js';
import { browser } from '../../ua/UA.js';
import { View } from '../View.js';

/* { property, observes } from */
import '../../foundation/Decorators.js';

const isFirefox = browser === 'firefox';

const MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;
const byIndex = (a, b) =>
    (a.get('index') ?? MAX_SAFE_INTEGER) - (b.get('index') ?? MAX_SAFE_INTEGER);

const addToSet = function (array, set) {
    for (let i = 0, l = array.length; i < l; i += 1) {
        set.add(array[i]);
    }
    return set;
};

const getRenderKey = (item, i) => {
    if (typeof item === 'object') {
        if (item === null) {
            return 'null:' + i;
        }
        if (item.constructor === Date) {
            return +item;
        }
    }
    return item;
};

const getNextViewIndex = function (childViews, newRendered, fromIndex) {
    const length = childViews.length;
    while (fromIndex < length) {
        const view = childViews[fromIndex];
        const item = view.get('content');
        // Match by identity, not just by id. An animating-out view
        // (kept in childViews until its slide-out completes) shares its
        // content's id with any freshly-created replacement; treating it
        // as the kept view here would desync currentViewIndex.
        if (item && newRendered.get(getRenderKey(item)) === view) {
            break;
        }
        fromIndex += 1;
    }
    return fromIndex;
};

const ListView = Class({
    Name: 'ListView',

    Extends: View,

    content: null,
    contentLength: bind('content.length'),

    ItemView: null,
    itemHeight: 0,

    // --- Accessibility ---

    /**
        Property: O.ListView#itemRole
        Type: String|null
        Default: null

        The ARIA role of each item: 'option' to make the list a listbox,
        'row' for a read-only grid (the item view must then draw its own
        gridcells), or 'listitem' for a plain list, whose items have
        controls of their own (e.g. a checkbox to select it).
        Items then report their selected state and position, which screen
        readers can't work out themselves when only part of the list is
        rendered. If null, no roles are set.
    */
    itemRole: null,

    /**
        Property: O.ListView#ariaLabel
        Type: String|null
        Default: null

        The name screen readers give the list, if <#itemRole> is set.
    */
    ariaLabel: null,

    /**
        Property: O.ListView#headerRowCount
        Type: Number
        Default: 0

        For a grid, the number of header rows before the items, which the
        list view's owner draws itself. Item row indexes start after these.
    */
    headerRowCount: 0,

    /**
        Property: O.ListView#columnCount
        Type: Number
        Default: 0

        For a grid, the total number of columns, if some rows don't draw all
        of them (each cell must then set aria-colindex).
    */
    columnCount: 0,

    ariaAttributes: function () {
        const itemRole = this.get('itemRole');
        if (!itemRole) {
            return null;
        }
        const ariaAttributes = {
            role:
                itemRole === 'row'
                    ? 'grid'
                    : itemRole === 'listitem'
                      ? 'list'
                      : 'listbox',
        };
        const ariaLabel = this.get('ariaLabel');
        if (ariaLabel) {
            ariaAttributes.label = ariaLabel;
        }
        if (this.get('selection') && itemRole !== 'listitem') {
            ariaAttributes.multiselectable = 'true';
        }
        if (itemRole === 'row') {
            const columnCount = this.get('columnCount');
            ariaAttributes.readonly = 'true';
            ariaAttributes.rowcount =
                this.get('headerRowCount') + (this.get('contentLength') || 0);
            if (columnCount) {
                ariaAttributes.colcount = columnCount;
            }
        }
        return ariaAttributes;
    }.property(
        'itemRole',
        'ariaLabel',
        'contentLength',
        'headerRowCount',
        'columnCount',
    ),

    // Only an item's setsize depends on the length; rows don't have one.
    itemPositionsNeedRedraw: function () {
        const itemRole = this.get('itemRole');
        if (itemRole && itemRole !== 'row') {
            for (const view of this.get('childViews')) {
                view.computedPropertyDidChange('itemAriaAttributes');
            }
        }
    }.observes('contentLength'),

    init: function (/* ...mixins */) {
        this._added = null;
        this._removed = null;
        this._rendered = new Map();
        this._renderRange = {
            start: 0,
            end: 0x7fffffff, // Max positive signed 32bit int: 2^31 - 1
        };

        this.controller = null;
        this.focused = null;
        this.selection = null;

        this.itemLayout = 0;

        ListView.parent.constructor.apply(this, arguments);

        const focused = this.get('focused');
        if (focused) {
            focused.addObserverForKey('record', this, 'redrawFocused');
        }

        const selection = this.get('selection');
        if (selection) {
            selection.addObserverForKey(
                'selectedStoreKeys',
                this,
                'redrawSelection',
            );
        }
    },

    destroy() {
        const selection = this.get('selection');
        if (selection) {
            selection.removeObserverForKey(
                'selectedStoreKeys',
                this,
                'redrawSelection',
            );
        }

        const focused = this.get('focused');
        if (focused) {
            focused.removeObserverForKey('record', this, 'redrawFocused');
        }

        if (this.get('isRendered')) {
            const content = this.get('content');
            if (content) {
                content.removeObserverForRange(
                    this._renderRange,
                    this,
                    'viewNeedsRedraw',
                );
                content.off('query:updated', this, 'contentWasUpdated');
            }
        }

        ListView.parent.destroy.call(this);
    },

    contentDidChange: function (_, __, oldVal, newVal) {
        if (this.get('isRendered')) {
            const range = this._renderRange;
            if (oldVal) {
                oldVal.removeObserverForRange(range, this, 'viewNeedsRedraw');
                oldVal.off('query:updated', this, 'contentWasUpdated');
            }
            if (newVal) {
                newVal.addObserverForRange(range, this, 'viewNeedsRedraw');
                newVal.on('query:updated', this, 'contentWasUpdated');
            }
            this.viewNeedsRedraw();
        }
    }.observes('content'),

    contentWasUpdated(event) {
        if (this.get('isInDocument')) {
            this._added = addToSet(event.added, this._added || new Set());
            this._removed = addToSet(event.removed, this._removed || new Set());
        }
    },

    layout: function () {
        const length = this.get('contentLength') || 0;
        const itemHeight = this.get('itemHeight');
        let height = length ? this.indexToOffset(length - 1) + itemHeight : 0;
        // Firefox breaks in weird and wonderful ways when a scroll area is
        // over 17895697px tall. CSS lengths in Gecko are limited to at most
        // (1<<30)-1 app units, with 1<<30 treated as an infinite value. App
        // units are 1/60 of a CSS pixel. Lengths larger than that effectively
        // overflow the integer datatype used to store lengths.
        // ((1<<30)-1)/60 == 17895697
        // https://bugzilla.mozilla.org/show_bug.cgi?id=552412
        if (isFirefox && height > 17895697) {
            height = 17895697;
        }
        return itemHeight ? { height } : {};
    }.property('itemLayout', 'contentLength'),

    itemLayoutDidChange: function () {
        this.increment('itemLayout', 1);
    }.observes('itemHeight'),

    draw(layer) {
        // Render any unmanaged child views first.
        const children = ListView.parent.draw.call(this, layer);
        const content = this.get('content');
        if (children) {
            appendChildren(layer, children);
        }
        if (content) {
            content.addObserverForRange(
                this._renderRange,
                this,
                'viewNeedsRedraw',
            );
            content.on('query:updated', this, 'contentWasUpdated');
            this.redrawLayer(layer);
        }
    },

    viewNeedsRedraw: function () {
        this.propertyNeedsRedraw(this, 'layer');
    }.observes('itemLayout'),

    offsetToIndex(yOffsetInPx /* , xOffsetInPx */) {
        return Math.floor(yOffsetInPx / this.get('itemHeight'));
    },

    indexToOffset(index /* , itemView */) {
        return index * this.get('itemHeight');
    },

    // -----------------------------------------------------------------------

    isCorrectItemView(/* view, item */) {
        return true;
    },

    createItemView(content, index, list, isAdded) {
        const ItemView = this.get('ItemView');
        const focused = this.get('focused');
        const view = new ItemView({
            controller: this.get('controller'),
            selection: this.get('selection'),
            parentView: this,
            itemLayout: this.get('itemLayout'),
            content,
            index,
            list,
            isAdded,
            focused,
        });
        if (focused) {
            view.set('isFocused', content === focused.get('record'));
        }
        return view;
    },

    destroyItemView(view) {
        view.destroy();
    },

    getRangeIterator(list) {
        const renderRange = this._renderRange;
        let index = Math.max(0, renderRange.start);
        const end = Math.min(list.get('length'), renderRange.end);
        return {
            next() {
                const value = index;
                const done = index >= end;
                index += 1;
                return { value, done };
            },
            [Symbol.iterator]() {
                return this;
            },
        };
    },

    _reportModelBug(error, operation, state) {
        const { layer, view, index, rendered, newRendered, currentViewIndex } =
            state;
        const list = this.get('content') || [];
        const childViews = this.get('childViews');
        const added = this._added;
        const removed = this._removed;
        const viewLayer = view.get('layer');
        const parent = viewLayer && viewLayer.parentNode;
        let layerParent;
        if (!parent) {
            layerParent = 'none';
        } else if (parent === layer) {
            layerParent = 'self';
        } else if (parent.nodeType === 11) {
            layerParent = 'document-fragment';
        } else {
            layerParent = 'other:' + parent.nodeName;
        }
        const getStoreKey = (content) =>
            content && typeof content.get === 'function'
                ? content.get('storeKey')
                : content;
        const storeKeys =
            typeof list.getStoreKeys === 'function'
                ? list.getStoreKeys().slice()
                : null;
        const renderRange = this._renderRange;
        const renderedStoreKeys = [];
        for (const renderedView of rendered.values()) {
            renderedStoreKeys.push(getStoreKey(renderedView.get('content')));
        }
        const childViewsContent = childViews.map((v) => [
            getStoreKey(v.get('content')),
            v.get('index'),
        ]);
        didError({
            name: 'Model bug',
            details: {
                operation,
                log: list.get('log'),
                where: list.get('where'),
                sort: list.get('sort'),
                index,
                viewStoreKey: getStoreKey(view.get('content')),
                itemStoreKey: getStoreKey(list.at(index)),
                storeKeys,
                renderRangeStart: renderRange.start,
                renderRangeEnd: renderRange.end,
                listLength: list.get('length'),
                renderedStoreKeys,
                childViewsContent,
                addedStoreKeys: added ? [...added] : null,
                removedStoreKeys: removed ? [...removed] : null,
                errorName: error && error.name,
                errorMessage: error && error.message,
                layerParent,
                renderedSize: rendered.size,
                newRenderedSize: newRendered.size,
                childViewsLength: childViews.length,
                currentViewIndex,
                viewIsInChildViews: childViews.indexOf(view),
                viewIsRemoved: view.get('isRemoved'),
                viewIsDestroyed: !!view.isDestroyed,
            },
        });
    },

    redrawLayer(layer) {
        const list = this.get('content') || [];
        const childViews = this.get('childViews');
        const isInDocument = this.get('isInDocument');
        // Set of already rendered views.
        const rendered = this._rendered;
        const newRendered = (this._rendered = new Map());
        // Are they new or always been there?
        const added = this._added;
        const removed = this._removed;
        // Bookkeeping
        const viewsDidEnterDoc = [];
        const moved = new Set();
        let frag = null;
        let currentViewIndex;

        // Mark views we still need
        for (const i of this.getRangeIterator(list)) {
            const item = list.at(i);
            const id = getRenderKey(item, i);
            const view = rendered.get(id);
            if (view && this.isCorrectItemView(view, item, i)) {
                newRendered.set(id, view);
            }
        }

        this.beginPropertyChanges();

        // Remove ones which are no longer needed
        for (const [id, view] of rendered) {
            if (!newRendered.get(id)) {
                const item = removed ? view.get('content') : null;
                const isRemoved = item
                    ? removed.has(item.get('storeKey'))
                    : false;
                view.detach(isRemoved);
                this.destroyItemView(view);
            }
        }
        currentViewIndex = getNextViewIndex(childViews, newRendered, 0);

        // Create/update views in render range
        const itemLayout = this.get('itemLayout');
        for (const i of this.getRangeIterator(list)) {
            const item = list.at(i);
            const id = getRenderKey(item, i);
            let view = newRendered.get(id);
            // Was the view already in the list?
            if (view) {
                // Is it in the correct position?
                const viewIsInCorrectPosition =
                    childViews[currentViewIndex] === view;
                // If not, remove
                if (!viewIsInCorrectPosition) {
                    // Suspend property changes so we don't redraw layout
                    // until back in the document, so that animation works
                    if (isInDocument) {
                        moved.add(view);
                        view.beginPropertyChanges();
                        view.willLeaveDocument();
                    }
                    try {
                        layer.removeChild(view.get('layer'));
                    } catch (error) {
                        this._reportModelBug(error, 'removeChild', {
                            layer,
                            view,
                            index: i,
                            rendered,
                            newRendered,
                            currentViewIndex,
                        });
                    }
                    if (isInDocument) {
                        view.didLeaveDocument();
                    }
                }
                // Always update itemLayout/list/index
                view.set('itemLayout', itemLayout)
                    .set('index', i)
                    .set('list', list);
                // If in correct position, all done
                if (viewIsInCorrectPosition) {
                    if (frag) {
                        try {
                            layer.insertBefore(frag, view.get('layer'));
                        } catch (error) {
                            this._reportModelBug(error, 'insertBefore', {
                                layer,
                                view,
                                index: i,
                                rendered,
                                newRendered,
                                currentViewIndex,
                            });
                            throw error;
                        }
                        frag = null;
                    }
                    currentViewIndex = getNextViewIndex(
                        childViews,
                        newRendered,
                        currentViewIndex + 1,
                    );
                    continue;
                }
            } else {
                const isAdded =
                    added && item ? added.has(item.get('storeKey')) : false;
                view = this.createItemView(item, i, list, isAdded);
                if (!view) {
                    continue;
                }
                newRendered.set(id, view);
                childViews.push(view);
            }
            if (!frag) {
                frag = layer.ownerDocument.createDocumentFragment();
            }
            frag.appendChild(view.render().get('layer'));
            if (isInDocument) {
                view.willEnterDocument();
                viewsDidEnterDoc.push(view);
            }
        }
        if (frag) {
            layer.appendChild(frag);
        }
        if (isInDocument && viewsDidEnterDoc.length) {
            for (let i = 0, l = viewsDidEnterDoc.length; i < l; i += 1) {
                const view = viewsDidEnterDoc[i];
                view.didEnterDocument();
                if (moved.has(view)) {
                    view.endPropertyChanges();
                }
            }
        }

        childViews.sort(byIndex);

        this._added = null;
        this._removed = null;
        this.propertyDidChange('childViews');
        this.endPropertyChanges();
    },

    redrawFocused(_, __, oldRecord) {
        const rendered = this._rendered;
        const newRecord = this.get('focused').get('record');
        if (oldRecord) {
            const view = rendered.get(oldRecord);
            if (view) {
                view.set('isFocused', false);
            }
        }
        if (newRecord) {
            const view = rendered.get(newRecord);
            if (view) {
                view.set('isFocused', true);
            }
        }
    },

    redrawSelection() {
        const selection = this.get('selection');
        const itemViews = this.get('childViews');

        for (let i = itemViews.length - 1; i >= 0; i -= 1) {
            const view = itemViews[i];
            const storeKey = view.getFromPath('content.storeKey');
            if (storeKey) {
                view.set('isSelected', selection.isStoreKeySelected(storeKey));
            }
        }
    },
});

export { ListView };
