import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { sniffContentType } from '../../source/io/sniffContentType.js';

describe('sniffContentType', () => {
    test('normalises common misspellings of image types', () => {
        assert.equal(sniffContentType('image/jpg', 'a.bin'), 'image/jpeg');
        assert.equal(sniffContentType('application/jpg', 'a'), 'image/jpeg');
        assert.equal(sniffContentType('application/png', 'a'), 'image/png');
    });

    test('a misspelt image type wins over the file extension', () => {
        assert.equal(sniffContentType('image/jpg', 'scan.pdf'), 'image/jpeg');
    });

    test('maps known garbage types to octet-stream', () => {
        for (const type of [
            'application/x-any',
            'application/word',
            'application/binary',
        ]) {
            assert.equal(
                sniffContentType(type, 'file'),
                'application/octet-stream',
            );
        }
    });

    test('garbage types are still corrected by a known extension', () => {
        assert.equal(
            sniffContentType('application/binary', 'invoice.PDF'),
            'application/pdf',
        );
    });

    test('trusts the extension for types that are commonly mislabelled', () => {
        const cases = [
            ['application/octet-stream', 'a.pdf', 'application/pdf'],
            ['text/plain', 'b.Pdf', 'application/pdf'],
            ['application/zip', 'c.pkpass', 'application/vnd.apple.pkpass'],
            ['application/octet-stream', 'cam.JPEG', 'image/jpeg'],
            ['application/octet-stream', 'cam.jpg', 'image/jpeg'],
            ['application/octet-stream', 'voice.MP3', 'audio/mpeg'],
            ['application/zip', 'sheet.xls', 'application/vnd.ms-excel'],
            [
                'application/zip',
                'sheet.xlsx',
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            ],
        ];
        for (const [type, name, expected] of cases) {
            assert.equal(sniffContentType(type, name), expected, name);
        }
    });

    test('treats .eml as a message only when labelled as application/*', () => {
        assert.equal(
            sniffContentType('application/octet-stream', 'fwd.EML'),
            'message/rfc822',
        );
        assert.equal(sniffContentType('text/plain', 'fwd.eml'), 'text/plain');
    });

    test('otherwise returns the given type unchanged', () => {
        assert.equal(sniffContentType('text/html', 'page.html'), 'text/html');
        assert.equal(sniffContentType('image/png', 'logo.png'), 'image/png');
    });

    test('falls back to octet-stream for an empty type', () => {
        assert.equal(
            sniffContentType('', 'notes.txt'),
            'application/octet-stream',
        );
        assert.equal(sniffContentType('', 'notes.pdf'), 'application/pdf');
    });

    test(
        'falls back to octet-stream for a missing type',
        {
            todo:
                'sniffContentType.js:37 calls type.startsWith() before the ' +
                '`type ||` fallback, so a null/undefined type throws for any ' +
                'name not matching an earlier extension',
        },
        () => {
            assert.equal(
                sniffContentType(null, 'notes.txt'),
                'application/octet-stream',
            );
            assert.equal(
                sniffContentType(undefined, 'notes'),
                'application/octet-stream',
            );
        },
    );
});
