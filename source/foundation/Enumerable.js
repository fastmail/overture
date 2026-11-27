const defaultComparator = function (a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
};
const createCallback = function (callback, bind) {
    if (!bind) {
        return callback;
    }
    return function (value, index, enumerable) {
        return callback.call(bind, value, index, enumerable);
    };
};

/**
    Mixin: O.Enumerable

    The Enumerable mixin adds a number of iteration and accessor methods to any
    class with an 'at' method that supports numerical values (counting back from
    the end for a negative index) and a 'get' method that supports 'length'.

    The native Array type also implements O.Enumerable.
*/
const Enumerable = {
    // :: Accessor methods =====================================================

    // Deprecated: the old name for at.
    getObjectAt(index, ...args) {
        return this.at(index, ...args);
    },

    /**
        Method: O.Enumerable#first

        Returns:
            {*} The first item in the enumerable.
    */
    first() {
        return this.at(0);
    },

    /**
        Method: O.Enumerable#last

        Returns:
            {*} The last item in the enumerable.
    */
    last() {
        return this.at(this.get('length') - 1);
    },

    /**
        Method: O.Enumerable#indexOf

        Returns the index in the enumerable of the first occurrence of an item.

        Parameters:
            item - {*} The item to search for.
            from - {Number} (optional) The index to start searching from.

        Returns:
            {Number} The (first) index in the array of the item or -1 if not
            found.
    */
    indexOf(item, from) {
        const l = this.get('length');
        for (
            from = from < 0 ? Math.max(0, l + from) : from || 0;
            from < l;
            from += 1
        ) {
            if (this.at(from) === item) {
                return from;
            }
        }
        return -1;
    },

    /**
        Method: O.Enumerable#lastIndexOf

        Returns the index in the enumerable of the last occurrence of an item.

        Parameters:
            item - {*} The item to search for.
            from - {Number} (optional) The index to start searching from.

        Returns:
            {Number} The (last) index in the array of the item or -1 if not
            found.
    */
    lastIndexOf(item, from) {
        const l = this.get('length');
        if (from === undefined) {
            from = l - 1;
        } else if (from < 0) {
            from = l + from;
        } else {
            from = Math.min(from, l - 1);
        }
        for (; from >= 0; from -= 1) {
            if (this.at(from) === item) {
                return from;
            }
        }
        return -1;
    },

    /**
        Method: O.Enumerable#binarySearch

        *Presumes the enumerable is sorted.*

        Does a binary search on the enumerable to find the index for the given
        value, or if not in the enumerable, then the index at which it should
        be inserted to maintain the ordering.

        Parameters:
            value      - {*} The value to search for in the enumerable.
            comparator - {Function} (optional). A comparator function. If not
                         supplied, the comparison will be made simply by the `<`
                         infix comparator.

        Returns:
            {Number} The index to place the value in the sorted enumerable.
    */
    binarySearch(value, comparator) {
        let lower = 0;
        let upper = this.get('length');
        if (!comparator) {
            comparator = defaultComparator;
        }
        while (lower < upper) {
            const middle = (lower + upper) >> 1;
            const candidate = this.at(middle);
            if (comparator(candidate, value) < 0) {
                lower = middle + 1;
            } else {
                upper = middle;
            }
        }
        return lower;
    },

    /**
        Method: O.Enumerable#includes

        Tests whether the item is in the enumerable.

        Parameters:
            item - {*} The item to check.
            from - {Number} (optional) The index to start searching from.

        Returns:
            {Boolean} True if the item is present.
    */
    includes(item, from) {
        return this.indexOf(item, from) > -1;
    },

    /**
        Method: O.Enumerable#find

        Tests each item in the enumerable with a given function and returns the
        first item for which the function returned a truthy value. The function
        will be supplied with 3 parameters when called:

        1. The value.
        2. The index of the value in the enumerable.
        3. The enumerable itself.

        Parameters:
            fn   - {Function} The function to test each value with.
            bind - {Object} (optional) The object to bind the 'this' parameter
                   to on each call of the function.

        Returns:
            {*} The object found, or null if none found.
    */
    find(fn, bind) {
        const callback = createCallback(fn, bind);
        for (let i = 0, l = this.get('length'); i < l; i += 1) {
            const value = this.at(i);
            if (callback(value, i, this)) {
                return value;
            }
        }
        return null;
    },

    /**
        Method: O.Enumerable#findLast

        Tests each item in the enumerable with a given function and returns the
        last item for which the function returned a truthy value. The function
        will be supplied with 3 parameters when called:

        1. The value.
        2. The index of the value in the enumerable.
        3. The enumerable itself.

        Parameters:
            fn   - {Function} The function to test each value with.
            bind - {Object} (optional) The object to bind the 'this' parameter
                   to on each call of the function.

        Returns:
            {*} The object found, or null if none found.
    */
    findLast(fn, bind) {
        const callback = createCallback(fn, bind);
        for (let i = this.get('length') - 1; i >= 0; i -= 1) {
            const value = this.at(i);
            if (callback(value, i, this)) {
                return value;
            }
        }
        return null;
    },

    // :: Iteration methods ====================================================

    /**
        Method: O.Enumerable#forEach

        Applies the given function to each item in the enumerable. The function
        will be supplied with 3 parameters when called:

        1. The value.
        2. The index of the value in the enumerable.
        3. The enumerable itself.

        Parameters:
            fn   - {Function} The function to apply to each value.
            bind - {Object} (optional) The object to bind the 'this' parameter
                   to on each call of the function.

        Returns:
            {O.Enumerable} Returns self.
    */
    forEach(fn, bind) {
        const callback = createCallback(fn, bind);
        for (let i = 0, l = this.get('length'); i < l; i += 1) {
            callback(this.at(i), i, this);
        }
        return this;
    },

    /**
        Method: O.Enumerable#filter

        Tests each item in the enumerable with a given function and returns an
        array of all items for which the function returned a truthy value. The
        function will be supplied with 3 parameters when called:

        1. The value.
        2. The index of the value in the enumerable.
        3. The enumerable itself.

        Parameters:
            fn   - {Function} The function to test each value with.
            bind - {Object} (optional) The object to bind the 'this' parameter
                   to on each call of the function.

        Returns:
            {Array} The items which were accepted by the function.
    */
    filter(fn, bind) {
        const callback = createCallback(fn, bind);
        const results = [];
        for (let i = 0, l = this.get('length'); i < l; i += 1) {
            const value = this.at(i);
            if (callback(value, i, this)) {
                results.push(value);
            }
        }
        return results;
    },

    /**
        Method: O.Enumerable#take

        Filters the array with an acceptance function, stopping when the max
        desired number of elements have been found, thereby preventing iteration
        of the entire list.

        The acceptance function will be supplied with 3 parameters when called:

        1. The value.
        2. The index of the value in the enumerable.
        3. The enumerable itself.

        Parameters:
            max  - {Number} The max number of elements in the returned array.
            fn   - {Function} The function to test each value with.
            bind - {Object} (optional) The object to bind the 'this' parameter
                   to on each call of the function.

        Returns:
            {Array} The items which were accepted by the function, limited by
            the `max` number allowed.
    */
    take(max, fn, bind) {
        if (!fn) {
            fn = () => true;
        }
        const accept = createCallback(fn, bind);
        let count = 0;
        const results = [];
        for (let i = 0, l = this.get('length'); i < l && count < max; i += 1) {
            const value = this.at(i);
            if (accept(value, i, this)) {
                results.push(value);
                count += 1;
            }
        }
        return results;
    },

    /**
        Method: O.Enumerable#map

        Applies the given function to each item in the enumerable and returns an
        array of all the results. The function will be supplied with 3
        parameters when called:

        1. The value.
        2. The index of the value in the enumerable.
        3. The enumerable itself.

        Parameters:
            fn   - {Function} The function to apply to each value.
            bind - {Object} (optional) The object to bind the 'this' parameter
                   to on each call of the function.

        Returns:
            {Array} The result of each function call.
    */
    map(fn, bind) {
        const callback = createCallback(fn, bind);
        const results = [];
        for (let i = 0, l = this.get('length'); i < l; i += 1) {
            results[i] = callback(this.at(i), i, this);
        }
        return results;
    },

    /**
        Method: O.Enumerable#flatMap

        Applies the given function to each item in the enumerable and returns an
        array of all the results, and then flattening the result by one level.

        The function will be supplied with 3 parameters when called:

        1. The value.
        2. The index of the value in the enumerable.
        3. The enumerable itself.

        Parameters:
            fn   - {Function} The function to apply to each value.
            bind - {Object} (optional) The object to bind the 'this' parameter
                   to on each call of the function.

        Returns:
            {Array} The result of each function call.
    */

    flatMap(fn, bind) {
        const callback = createCallback(fn, bind);
        const results = [];
        for (let i = 0, l = this.get('length'); i < l; i += 1) {
            const result = callback(this.at(i), i, this);
            if (Array.isArray(result)) {
                results.push(...result);
            } else {
                results.push(result);
            }
        }
        return results;
    },

    /**
        Method: O.Enumerable#reduce

        ECMAScript 5 reduce method.

        Parameters:
            fn      - {Function} The function to apply to the accumulator and
                      each item in the array.
            initial - {*} (optional) The initial value of the accumulator. Taken
                      to be the first value in the array if not supplied.

        Returns:
            {*} The reduced value.
    */
    reduce(fn, initial) {
        let i = 0;
        const l = this.get('length');
        let acc;

        if (!l && arguments.length === 1) {
            throw new TypeError(
                'reduce of empty enumerable with no initial value',
            );
        }

        if (arguments.length >= 2) {
            acc = initial;
        } else {
            acc = this.at(0);
            i = 1;
        }
        for (; i < l; i += 1) {
            acc = fn(acc, this.at(i), i, this);
        }
        return acc;
    },

    /**
        Method: O.Enumerable#every

        Applies the given function to each item in the enumerable until it finds
        one for which the function returns a falsy value. The function will be
        supplied with 3 parameters when called:

        1. The value.
        2. The index of the value in the enumerable.
        3. The enumerable itself.

        Parameters:
            fn   - {Function} The function to apply to test the values with.
            bind - {Object} (optional) The object to bind the 'this' parameter
                   to on each call of the function.

        Returns:
            {Boolean} Were all items accepted by the function?
    */
    every(fn, bind) {
        const callback = createCallback(fn, bind);
        for (let i = 0, l = this.get('length'); i < l; i += 1) {
            if (!callback(this.at(i), i, this)) {
                return false;
            }
        }
        return true;
    },

    /**
        Method: O.Enumerable#some

        Applies the given function to each item in the enumerable until it finds
        one for which the function returns a truthy value. The function will be
        supplied with 3 parameters when called:

        1. The value.
        2. The index of the value in the enumerable.
        3. The enumerable itself.

        Parameters:
            fn   - {Function} The function to apply to test the values with.
            bind - {Object} (optional) The object to bind the 'this' parameter
                   to on each call of the function.

        Returns:
            {Boolean} Did the function accept at least one item?
    */
    some(fn, bind) {
        const callback = createCallback(fn, bind);
        for (let i = 0, l = this.get('length'); i < l; i += 1) {
            if (callback(this.at(i), i, this)) {
                return true;
            }
        }
        return false;
    },

    /**
        Method: O.Enumerable#slice

        Returns a new array consisting of the elements from the 'start' index to
        the 'end' index (not inclusive) of the array upon which this method is
        called. The original array will not be modified.

        Parameters:
            start - {Number} (optional) The index at which to begin copying
                    elements from the original array.
            end   - {Number} (optional) The index at which to stop copying
                    elements from the original array. The item at this index is
                    not copied.

        Returns:
            {Array} The new array containing the extracted elements.
    */
    slice(start = 0, end) {
        const length = this.get('length');
        start =
            start < 0 ? Math.max(0, length + start) : Math.min(start, length);
        if (end === undefined) {
            end = length;
        } else if (end < 0) {
            end = Math.max(0, length + end);
        } else {
            end = Math.min(end, length);
        }
        const array = new Array(Math.max(0, end - start));
        for (let i = start, l = end; i < l; i += 1) {
            array[i - start] = this.at(i);
        }
        return array;
    },
};

export { Enumerable };
