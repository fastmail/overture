import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { Class, Source, Todo } from '../helpers.mjs';

describe('Source', () => {
    test('the base source handles nothing', () => {
        const source = new Source();
        assert.equal(source.fetchRecord('a', Todo, 'id'), false);
        assert.equal(source.fetchAllRecords('a', Todo, 'state'), false);
        assert.equal(source.refreshRecord('a', Todo, 'id'), false);
        assert.equal(source.fetchQuery({}), false);
        assert.equal(source.commitChanges({}), false);
    });

    test('refreshRecord defaults to fetchRecord with the same arguments', () => {
        const calls = [];
        const FetchingSource = Class({
            Name: 'FetchingSource',
            Extends: Source,
            fetchRecord(...args) {
                calls.push(args);
                return true;
            },
        });
        const callback = () => {};
        const source = new FetchingSource();
        assert.equal(source.refreshRecord('a', Todo, 'id', callback), true);
        assert.deepEqual(calls, [['a', Todo, 'id', callback]]);
    });
});
