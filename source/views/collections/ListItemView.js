import { Class } from '../../core/Core.js';
import { invokeInNextEventLoop } from '../../foundation/RunLoop.js';
import { View } from '../View.js';

/* { property, nextFrame } from */
import '../../foundation/Decorators.js';

const ListItemView = Class({
    Name: 'ListItemView',

    Extends: View,

    content: null,

    index: 0,
    itemLayout: 0,

    selection: null,
    isSelected: false,

    animateIn: false,

    /**
        Property: O.ListItemView#itemAriaAttributes
        Type: Object|null

        The role, selected state and position of this item, if its list has
        an <O.ListView#itemRole>. By default these go on the layer; an item
        view that draws its row/option as an inner element can override
        <O.View#ariaAttributes> and apply these to that element instead.
    */
    itemAriaAttributes: function () {
        const listView = this.get('parentView');
        const role = listView && listView.get('itemRole');
        if (!role) {
            return null;
        }
        const ariaAttributes = { role };
        // A list item can't be selected; its own controls must say so. A row
        // only says when it is selected: screen readers otherwise add "not
        // selected" to every row as you move through the grid.
        if (this.get('selection') && role !== 'listitem') {
            const isSelected = this.get('isSelected');
            if (role !== 'row' || isSelected) {
                ariaAttributes.selected = isSelected + '';
            }
        }
        const position = this.get('index') + 1;
        if (role === 'row') {
            ariaAttributes.rowindex = listView.get('headerRowCount') + position;
        } else {
            ariaAttributes.posinset = position;
            ariaAttributes.setsize = listView.get('contentLength') || 0;
        }
        return ariaAttributes;
    }.property('parentView', 'isSelected', 'index'),

    ariaAttributes: function () {
        return this.get('itemAriaAttributes');
    }.property('itemAriaAttributes'),

    init: function (mixin) {
        const selection = mixin.selection;
        const content = mixin.content;
        if (selection && content) {
            this.isSelected = selection.isStoreKeySelected(
                content.get('storeKey'),
            );
        }
        ListItemView.parent.constructor.call(this, mixin);
    },

    positioning: 'absolute',

    layout: function () {
        const listView = this.get('parentView');
        let top = listView.indexToOffset(this.get('index'), this);
        const animateIn = this.get('animateIn');
        const isNew = animateIn && !this.get('isInDocument');
        if (isNew) {
            top -= listView.get('itemHeight');
        }

        return {
            top,
            opacity: animateIn ? (isNew ? 0 : 1) : undefined,
        };
    }.property(),

    invalidateLayout() {
        this.computedPropertyDidChange('layout');
    },

    layoutWillChange: function () {
        if (this.get('animateLayer')) {
            invokeInNextEventLoop(this.invalidateLayout, this);
        } else {
            this.invalidateLayout();
        }
    }.observes('index', 'itemLayout'),

    resetLayout: function () {
        if (this.get('animateIn')) {
            this.invalidateLayout();
        }
    }
        .nextLoop()
        .observes('isInDocument'),
});

export { ListItemView };
