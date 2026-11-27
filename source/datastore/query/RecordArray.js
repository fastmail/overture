import { Class } from '../../core/Core.js';
import { Enumerable } from '../../foundation/Enumerable.js';
import { Obj } from '../../foundation/Object.js';

/* { property } from */
import '../../foundation/Decorators.js';

/**
    Class: O.RecordArray

    Extends: O.Object

    Includes: O.Enumerable

    An immutable enumerable object representing a list of records.
 */
const RecordArray = Class({
    Name: 'RecordArray',

    Extends: Obj,

    Mixin: Enumerable,

    init: function (store, Type, storeKeys) {
        this.store = store;
        this.Type = Type;
        this.storeKeys = storeKeys;

        RecordArray.parent.constructor.call(this);
    },

    /**
        Property: O.RecordArray#length
        Type: Number

        The number of records in the array.
    */
    length: function () {
        return this.get('storeKeys').length;
    }.property('storeKeys'),

    /**
        Method: O.RecordArray#at

        Returns the record at the index given in the array.

        Parameters:
            index - {Number} The index of the record to return; a negative
                    index counts back from the end.

        Returns:
            {O.Record} The record at index i in this array.
    */
    at(index) {
        const storeKey = this.get('storeKeys').at(index);
        if (storeKey) {
            return this.get('store').materialiseRecord(storeKey);
        }
        return undefined;
    },
});

export { RecordArray };
