import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { describeNodes } from './helpers.mjs';

const { highlightSearchMatch } =
    await import('../../source/autocomplete/highlightSearchMatch.js');
const { makeSearchRegExp } = await import('../../source/localisation/i18n.js');

describe('highlightSearchMatch', () => {
    test('returns the text alone without a regexp', () => {
        assert.deepEqual(highlightSearchMatch('Hello', null), ['Hello']);
    });

    test('marks each match of a search regexp', () => {
        const nodes = highlightSearchMatch(
            'Apple and apricot',
            makeSearchRegExp('ap'),
        );
        assert.deepEqual(
            describeNodes(nodes).filter((part) => part),
            ['MARK:Ap', 'ple and', ' ', 'MARK:ap', 'ricot'],
        );
        assert.equal(
            nodes
                .map((node) =>
                    typeof node === 'string' ? node : node.textContent,
                )
                .join(''),
            'Apple and apricot',
        );
    });

    test('leaves the text unmarked when nothing matches', () => {
        assert.deepEqual(
            highlightSearchMatch('Banana', makeSearchRegExp('nan')),
            ['Banana'],
        );
    });
});
