import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    ALL,
    COPY,
    DEFAULT,
    effectToString,
    LINK,
    MOVE,
    NONE,
} from '../../source/drag/DragEffect.js';

describe('DragEffect', () => {
    test('effects are distinct bits, with ALL the three actions', () => {
        assert.equal(NONE, 0);
        assert.deepEqual([COPY, MOVE, LINK, DEFAULT], [1, 2, 4, 8]);
        assert.equal(ALL, COPY | MOVE | LINK);
    });

    // These are the strings DataTransfer#effectAllowed and #dropEffect use.
    test('names each combination as a DataTransfer does', () => {
        assert.equal(effectToString[NONE], 'none');
        assert.equal(effectToString[COPY], 'copy');
        assert.equal(effectToString[MOVE], 'move');
        assert.equal(effectToString[LINK], 'link');
        assert.equal(effectToString[COPY | MOVE], 'copyMove');
        assert.equal(effectToString[COPY | LINK], 'copyLink');
        assert.equal(effectToString[LINK | MOVE], 'linkMove');
        assert.equal(effectToString[ALL], 'all');
        assert.equal(effectToString[DEFAULT], '');
        assert.equal(effectToString.indexOf('copyLink'), COPY | LINK);
    });
});
