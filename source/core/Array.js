import { Enumerable } from '../foundation/Enumerable.js';
import { defineMethods } from './Core.js';

defineMethods(Array.prototype, {
    /**
        Method: Array#get

        Returns the property of the object with the name given as the only
        parameter.

        Parameters:
            key - {String} The name of the property to return.

        Returns:
            {*} The requested property of this array.
    */
    get(key) {
        return this[key];
    },

    /**
        Method: Array#set

        Sets the value of a given property on the Array.

        Parameters:
            key   - {String} The name of the property to set.
            value - {*} The value to set the property to.

        Returns:
            {Array} Returns self.
    */
    set(key, value) {
        this[key] = value;
        return this;
    },

    /**
        Method: Array#getObjectAt

        Returns the value at a given index in the array.

        Parameters:
            index - {Number} The index of the value to return.

        Returns:
            {*} The value at the given index in this array.
    */
    getObjectAt(index) {
        return this[index];
    },

    /**
        Method: Array#setObjectAt

        Sets the value at a given index in the array.

        Parameters:
            index - {Number} The index at which to set the value.
            value - {*} The value to set at the given index.

        Returns:
            {Array} Returns self.
    */
    setObjectAt(index, value) {
        this[index] = value;
        return this;
    },

    /**
        Method: Array#include

        Adds an item to the end of the array if it is not already present (as
        determined by strict '===' equality).

        Parameters:
            item - {*} The item to add to the array.

        Returns:
            {Array} Returns self.
    */
    include(item) {
        let i = 0;
        const l = this.length;
        while (i < l && this[i] !== item) {
            i += 1;
        }
        this[i] = item;
        return this;
    },

    /**
        Method: Array#erase

        Removes all occurrences (as determined by strict '===' equality) of the
        item from the array.

        Parameters:
            item - {*} The item to be removed from the array.

        Returns:
            {Array} Returns self.
    */
    erase(item) {
        for (let i = this.length - 1; i >= 0; i -= 1) {
            if (this[i] === item) {
                this.splice(i, 1);
            }
        }
        return this;
    },

    first: Enumerable.first,
    last: Enumerable.last,
    binarySearch: Enumerable.binarySearch,
    take: Enumerable.take,
});

// TODO(cmorgan/modulify): do something about these exports:
// Array#get, Array#set, Array#getObjectAt, Array#setObjectAt, Array#include,
// Array#erase, Array#first, Array#last, Array#binarySearch
