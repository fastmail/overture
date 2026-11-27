import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { describeNodes } from './helpers.mjs';

const { Change } = await import('../../source/autocomplete/Change.js');

describe('Change', () => {
    test('replaces the characters from start to end', () => {
        const change = new Change(4, 7, 'dog');
        assert.equal(change.apply('the cat sat'), 'the dog sat');
        assert.equal(change.delta, 0);
        assert.equal(change.shouldSubmit, true);
    });

    test('delta is the change in length', () => {
        assert.equal(new Change(2, 5, 'x').delta, -2);
        assert.equal(new Change(2, 2, 'abc').delta, 3);
    });

    test('static constructors', () => {
        assert.equal(Change.insert(3, 'XY').apply('abcdef'), 'abcXYdef');
        assert.equal(Change.delete(1, 2).apply('abcdef'), 'adef');
        assert.equal(Change.overwrite(0, 3, 'Z').apply('abcdef'), 'Zdef');
        assert.equal(
            Change.replace({ start: 4, end: 6 }, 'xx').apply('abcdef'),
            'abcdxx',
        );
        const noop = Change.noop();
        assert.equal(noop.apply('abc'), 'abc');
        assert.equal(noop.delta, 0);
    });

    test('can be marked as not submitting', () => {
        assert.equal(new Change(0, 0, '', false).shouldSubmit, false);
    });

    describe('map', () => {
        test('leaves positions before the change alone', () => {
            assert.equal(new Change(5, 8, 'x').map(3), 3);
        });

        test('shifts positions after the change by the delta', () => {
            const change = new Change(5, 8, 'xxxxx');
            assert.equal(change.map(8), 10);
            assert.equal(change.map(20), 22);
            assert.equal(Change.insert(5, 'ab').map(5), 7);
        });

        test('moves positions inside a deleted range to its start', () => {
            const change = Change.delete(5, 4);
            assert.equal(change.map(6), 5);
            assert.equal(change.map(9), 5);
            assert.equal(change.map(10), 6);
        });
    });

    test('updateSelection maps both ends in place', () => {
        const selection = { start: 2, end: 10 };
        const result = new Change(4, 6, 'abcd').updateSelection(selection);
        assert.equal(result, selection);
        assert.deepEqual(selection, { start: 2, end: 12 });
    });

    describe('draw', () => {
        test('highlights inserted text', () => {
            const drawn = Change.insert(4, 'big ').draw('the dog');
            assert.deepEqual(describeNodes(drawn), [
                'the ',
                'MARK:big ',
                'dog',
            ]);
        });

        test('highlights only the completion when the content extends what it replaces', () => {
            const drawn = new Change(5, 7, 'Robert ').draw('from:ro is:unread');
            assert.deepEqual(describeNodes(drawn), [
                'from:ro',
                'MARK:bert ',
                ' is:unread',
            ]);
        });

        test('shows a replacement that is not a completion after the text', () => {
            const drawn = new Change(0, 3, ' banana ').draw('app');
            assert.deepEqual(describeNodes(drawn), ['app', 'MARK: ⇥ banana']);
        });
    });
});
