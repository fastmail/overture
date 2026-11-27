import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { linkRegExp, toHTML } from '../../source/html/toHTML.js';

// Where a space is kept as &nbsp; next to a link doesn't matter to these
// tests.
const withSpaces = (html) => html.replaceAll('&nbsp;', ' ');

describe('toHTML', () => {
    test('puts each line in its own div, with <br> for a blank one', () => {
        assert.equal(toHTML('hello'), '<div>hello</div>');
        assert.equal(
            toHTML('one\n\nthree'),
            '<div>one</div><div><br></div><div>three</div>',
        );
        assert.equal(toHTML(''), '<div><br></div>');
    });

    test('escapes markup', () => {
        assert.equal(
            toHTML('<script>a && b</script>'),
            '<div>&lt;script&gt;a &amp;&amp; b&lt;/script&gt;</div>',
        );
    });

    test('keeps runs of spaces and trailing spaces visible', () => {
        assert.equal(toHTML('a  b'), '<div>a&nbsp; b</div>');
        assert.equal(toHTML('a b '), '<div>a b&nbsp;</div>');
        assert.equal(toHTML('   '), '<div>&nbsp;&nbsp;&nbsp;</div>');
    });

    test('styles each div, without breaking out of the attribute', () => {
        assert.equal(
            toHTML('a\nb', 'font-family: "Comic Sans"'),
            '<div style="font-family: \'Comic Sans\'">a</div>' +
                '<div style="font-family: \'Comic Sans\'">b</div>',
        );
    });

    test('links URLs, adding http:// when there is no protocol', () => {
        assert.equal(
            withSpaces(toHTML('see https://example.com/a?b=1&c=2 now')),
            '<div>see <a href="https://example.com/a?b=1&amp;c=2">' +
                'https://example.com/a?b=1&amp;c=2</a> now</div>',
        );
        assert.equal(
            toHTML('www.example.com'),
            '<div><a href="http://www.example.com">www.example.com</a></div>',
        );
    });

    test('links email addresses with mailto:', () => {
        assert.equal(
            withSpaces(toHTML('mail joe@example.com.')),
            '<div>mail <a href="mailto:joe@example.com">' +
                'joe@example.com</a>.</div>',
        );
        assert.equal(
            toHTML('jo+e@example.com'),
            '<div><a href="mailto:jo%2Be@example.com">jo+e@example.com</a>' +
                '</div>',
        );
    });

    test(
        'keeps the query of a mailto: link',
        {
            todo:
                'the whole match, query included, goes through ' +
                'encodeURIComponent, so ? and = become part of the address',
        },
        () => {
            const html = toHTML('joe@example.com?subject=Hello');
            assert.match(html, /href="mailto:joe@example\.com\?subject=Hello"/);
        },
    );

    test('links several things on one line', () => {
        const html = withSpaces(toHTML('a@example.com or example.org'));
        assert.equal(
            html,
            '<div><a href="mailto:a@example.com">a@example.com</a>' +
                ' or <a href="http://example.org">example.org</a></div>',
        );
    });

    test('does not link a path that merely looks like a domain', () => {
        assert.equal(toHTML('/files/x.txt'), '<div>/files/x.txt</div>');
    });

    test('exports the link pattern, with URL and email groups', () => {
        linkRegExp.lastIndex = 0;
        const url = linkRegExp.exec('go to example.com');
        assert.equal(url[1], 'example.com');
        linkRegExp.lastIndex = 0;
        const email = linkRegExp.exec('hi bob@example.com');
        assert.equal(email[1], undefined);
        assert.equal(email[2], 'bob@example.com');
        linkRegExp.lastIndex = 0;
    });
});
