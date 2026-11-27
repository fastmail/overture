import { Class } from '../core/Core.js';
import { Enumerable } from './Enumerable.js';
import { MutableEnumerable } from './MutableEnumerable.js';
import { Obj } from './Object.js';
import { ObservableRange } from './ObservableRange.js';

/* { property, nocache } from */
import './Decorators.js';

const ARRAY_PROPERTY = '[]';

/**
    Class: O.ObservableArray

    Extends: O.Object

    Includes: O.ObservableRange, O.Enumerable, O.MutableEnumerable

    The ObservableArray class provides an object with the same interface as the
    standard array but with the difference that properties or even ranges can be
    observed. Note, all access must be via at/setObjectAt, not direct
    array[i].
*/
const ObservableArray = Class({
    Name: 'ObservableArray',

    Extends: Obj,

    Mixin: [ObservableRange, Enumerable, MutableEnumerable],

    /**
        Constructor: O.ObservableArray

        Parameters:
            array   - {Array} (optional) The initial contents of the array.
            ...mixins - {Object} (optional)
    */
    init: function (array, ...mixins) {
        this._array = array || [];
        this._length = this._array.length;

        ObservableArray.parent.constructor.apply(this, mixins);
    },

    /**
        Property: O.ObservableArray#[]
        Type: Array

        The standard array underlying the object. Observers of this property
        will be notified any time any content changes in the array. Setting this
        property changes the entire contents of the array at once. The contents
        of the new array is checked for equality with that of the old array to
        ensure accurate notification of the changed range.
    */
    [ARRAY_PROPERTY]: function (array) {
        if (array) {
            const oldArray = this._array;
            const oldLength = this._length;
            const newLength = array.length;
            let start = 0;
            let end = newLength;

            this._array = array;
            this._length = newLength;

            while (start < newLength && array[start] === oldArray[start]) {
                start += 1;
            }
            if (newLength === oldLength) {
                let last = end - 1;
                while (end > start && array[last] === oldArray[last]) {
                    end = last;
                    last -= 1;
                }
            } else {
                end = Math.max(oldLength, newLength);
                this.propertyDidChange('length', oldLength, newLength);
            }

            if (start !== end) {
                this.rangeDidChange(start, end, oldArray.slice(start, end));
            }
        }
        return this._array.slice();
    }.property(),

    /**
        Method: O.ObservableArray#at

        Returns the value at the index given in the array.

        Parameters:
            index - {Number} The index of the value to return; a negative index
                    counts back from the end.

        Returns:
            {*} The value at index i in this array.
    */
    at(index) {
        return this._array.at(index);
    },

    /**
        Property: O.ObservableArray#length
        Type: Number

        The length of the array.
    */
    length: function (value) {
        let length = this._length;
        if (typeof value === 'number' && value !== length) {
            const removed = this._array.splice(value);
            this._array.length = value;
            this._length = value;
            if (value < length) {
                this.rangeDidChange(value, length, removed);
            }
            length = value;
        }
        return length;
    }
        .property()
        .nocache(),

    /**
        Method: O.ObservableArray#setObjectAt

        Sets the value at a given index in the array.

        Parameters:
            index - {Number} The index at which to set the value.
            value - {*} The value to set it to.

        Returns:
            {O.ObservableArray} Returns self.
    */
    setObjectAt(index, value) {
        const oldValue = this._array[index];
        this._array[index] = value;
        const length = this._length;
        if (length <= index) {
            this._length = index + 1;
            this.propertyDidChange('length', length, index + 1);
        }
        this.rangeDidChange(index, index + 1, [oldValue]);
        return this;
    },

    /**
        Method: O.ObservableArray#replaceObjectsAt

        Removes a given number of objects from the array, starting at the index
        given, and inserts a number of objects in their place.

        Parameters:
            index         - {Number} The index at which to remove/add objects.
            numberRemoved - {Number} The number of objects to remove.
            newItems      - {Array} (optional) The objects to insert.

        Returns:
            {Array} Returns an array of the removed objects.
    */
    replaceObjectsAt(index, numberRemoved, newItems) {
        const oldLength = this._length;
        const array = this._array;
        const oldValues = array.slice(index, oldLength);
        let removed;

        newItems = newItems ? Array.from(newItems) : [];

        if (oldLength <= index) {
            const l = newItems.length;
            for (let i = 0; i < l; i += 1) {
                array[index + i] = newItems[i];
            }
        } else {
            removed = array.splice(index, numberRemoved, ...newItems);
        }
        const newLength = array.length;
        if (oldLength !== newLength) {
            this._length = newLength;
            this.propertyDidChange('length', oldLength, newLength);
            this.rangeDidChange(
                index,
                Math.max(oldLength, newLength),
                oldValues,
            );
        } else {
            this.rangeDidChange(index, index + numberRemoved, oldValues);
        }
        return removed || [];
    },

    // :: Mutation methods =====================================================

    /**
        Method: O.ObservableArray#sort

        ECMAScript Array#sort.

        Parameters:
            comparefn - {Function} (optional) The function to use to compare two
                        items in the array.

        Returns:
            {O.ObservableArray} Returns self.
    */
    sort(comparefn) {
        const oldValues = this._array.slice();
        this._array.sort(comparefn);
        this.rangeDidChange(0, this._length, oldValues);
        return this;
    },

    /**
        Method: O.ObservableArray#reverse

        ECMAScript Array#reverse.

        Returns:
            {O.ObservableArray} Returns self.
    */
    reverse() {
        const oldValues = this._array.slice();
        this._array.reverse();
        this.rangeDidChange(0, this._length, oldValues);
        return this;
    },

    /**
        Method: O.ObservableArray#include

        Adds an item to the end of the array if it is not already present (as
        determined by strict '===' equality).

        Parameters:
            item - {*} The item to add to the array.

        Returns:
            {O.ObservableArray} Returns self.
    */
    include(item) {
        if (!this.includes(item)) {
            this.push(item);
        }
        return this;
    },

    /**
        Method: O.ObservableArray#erase

        Removes all occurrences (as determined by strict '===' equality) of the
        item from the array.

        Parameters:
            item - {*} The item to be removed from the array.

        Returns:
            {O.ObservableArray} Returns self.
    */
    erase(item) {
        let index = 0;
        while ((index = this.indexOf(item, index)) > -1) {
            this.replaceObjectsAt(index, 1);
        }
        return this;
    },

    // :: Accessor methods =====================================================

    /**
        Method: O.ObservableArray#concat

        ECMAScript Array#concat.

        Parameters:
            var_args - {...Array} The arrays to concatenate with this array.

        Returns:
            {Array} Returns new concatenated array.
    */
    concat() {
        const args = [];
        const l = arguments.length;
        for (let i = 0; i < l; i += 1) {
            const item = arguments[i];
            args[i] = item instanceof ObservableArray ? item._array : item;
        }
        return Array.prototype.concat.apply(this._array, args);
    },

    /**
        Method: O.ObservableArray#join

        ECMAScript Array#join.

        Parameters:
            separator - {String} (optional) The string to insert between each
                        item (defaults to ',').

        Returns:
            {String} Concatenated string of all items joined by separator
            string.
    */
    join(separator) {
        return this._array.join(separator);
    },

    /**
        Method: O.ObservableArray#slice

        ECMAScript Array#slice.

        Parameters:
            start - {Number} (optional) The index of the first item to include.
            end   - {Number} (optional) One past the index of the last item to
                    include.

        Returns:
            {Array} Shallow copy of the underlying array between the given
            indexes.
    */
    slice(start, end) {
        return this._array.slice(start, end);
    },
});

export { ObservableArray };
