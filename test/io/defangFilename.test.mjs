import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { defangFilename } from '../../source/io/defangFilename.js';

describe('defangFilename', () => {
    test('leaves ordinary names, including non-ASCII, unchanged', () => {
        assert.equal(
            defangFilename('Report 2024 (final).pdf'),
            'Report 2024 (final).pdf',
        );
        assert.equal(
            defangFilename('résumé-日本語.docx'),
            'résumé-日本語.docx',
        );
    });

    test('replaces ASCII control characters and DEL', () => {
        assert.equal(defangFilename('a\x00b\nc\td\x1fe\x7f'), 'a_b_c_d_e_');
    });

    test('replaces bidi embedding, override and isolate controls', () => {
        // The classic "right-to-left override" trick: looks like ...cod.exe
        assert.equal(defangFilename('invoice‮xcod.exe'), 'invoice_xcod.exe');
        for (const char of ['‪', '‫', '‬', '‭', '⁦', '⁧', '⁨', '⁩']) {
            assert.equal(defangFilename(`x${char}y`), 'x_y');
        }
    });

    test('keeps the harmless directional marks LRM, RLM and ALM', () => {
        const name = 'a‎b‏c؜d';
        assert.equal(defangFilename(name), name);
    });
});
