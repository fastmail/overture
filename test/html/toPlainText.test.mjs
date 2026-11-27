import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import './helpers.mjs';

/*global Document, Element, Node */

// toPlainText walks the defanged fragment through a few more DOM features
// than the defanger itself needs; add them to the fake DOM for this file.
Object.defineProperties(Node.prototype, {
    childNodes: {
        get() {
            return this._children;
        },
    },
    textContent: {
        get() {
            if (this._nodeType === 3) {
                return this.data;
            }
            return this._children
                .map((child) =>
                    child._nodeType === 8 ? '' : child.textContent,
                )
                .join('');
        },
    },
});
for (const [property, attribute] of [
    ['className', 'class'],
    ['alt', 'alt'],
]) {
    Object.defineProperty(Element.prototype, property, {
        get() {
            return this.getAttribute(attribute) || '';
        },
    });
}
class DocumentFragment extends Node {
    constructor(doc) {
        super(doc);
        this._nodeType = 11;
        this._nodeName = '#document-fragment';
    }
}
Document.prototype.createDocumentFragment = function () {
    return new DocumentFragment(this);
};

// toPlainText uses Array#last without importing it.
await import('../../source/core/Array.js');
const { toPlainText } = await import('../../source/html/toPlainText.js');

describe('toPlainText', () => {
    test('puts block elements on their own lines', () => {
        assert.equal(toPlainText('<div>a</div><div>b</div>'), 'a\nb');
        assert.equal(toPlainText('one<br>two'), 'one\ntwo');
        assert.equal(toPlainText('<div>a</div><div></div>'), 'a');
    });

    test('leaves a blank line after headings and paragraphs', () => {
        assert.equal(
            toPlainText('<h2>H</h2><p>p1</p><p>p2</p>text'),
            'H\n\np1\n\np2\n\ntext',
        );
    });

    test('runs Outlook paragraphs together as it shows them', () => {
        // Outlook sets these paragraphs' margins to 0.
        assert.equal(
            toPlainText(
                '<p class="MsoNormal">x</p><p class="MsoNoSpacing">y</p>z',
            ),
            'x\ny\nz',
        );
    });

    test('collapses white space as HTML does', () => {
        assert.equal(
            toPlainText('<div><span>a</span>   <span>b</span>\n\tc</div>'),
            'a b c',
        );
        assert.equal(toPlainText('<img alt="a \n pic">'), 'a pic');
    });

    test('keeps white space in <pre>, or everywhere if asked', () => {
        assert.equal(toPlainText('<pre>  a\n   b</pre>'), '  a\n   b');
        assert.equal(toPlainText('a   b\n c', true, true), 'a   b\n c');
    });

    test('turns non-breaking spaces into spaces', () => {
        assert.equal(toPlainText('a  b'), 'a  b');
    });

    test('marks up inline formatting, unless asked not to', () => {
        const html = '<b>bold</b> <i>it</i> <u>u</u> <code>c</code>';
        assert.equal(toPlainText(html), '*bold* *it* _u_ `c`');
        assert.equal(toPlainText(html, false), 'bold it u c');
        assert.equal(toPlainText('<strong>a <em>b</em></strong>'), '*a *b**');
    });

    test('adds the URL after a link whose text does not show it', () => {
        assert.equal(
            toPlainText('<a href="https://x.com/page">click</a>'),
            'click <https://x.com/page>',
        );
        assert.equal(
            toPlainText('<a href="https://x.com/page">click</a>', false),
            'click',
        );
        for (const html of [
            '<a href="https://example.com/">example.com</a>',
            '<a href="mailto:joe@x.com">joe@x.com</a>',
            '<a href="https://x.com">https://x.com</a>',
            '<a>no href</a>',
        ]) {
            assert.ok(!toPlainText(html).includes('<'), html);
        }
    });

    test('bullets and numbers list items', () => {
        assert.equal(
            toPlainText('<ul><li>a</li><li><div>b</div></li></ul>'),
            ' • a\n • b',
        );
        assert.equal(
            toPlainText('<ol><li>one</li><li>two</li></ol>'),
            ' 1. one\n 2. two',
        );
        assert.equal(toPlainText('<li>orphan</li>'), ' * orphan');
    });

    test(
        'starts a nested list on a new line',
        {
            todo:
                'block elements only start a new line outside lists, so ' +
                'the first item of a nested list joins its parent item',
        },
        () => {
            assert.equal(
                toPlainText(
                    '<ul><li>a</li><li>b<ol><li>x</li><li>y</li></ol></li></ul>',
                ),
                ' • a\n • b\n   1. x\n   2. y',
            );
        },
    );

    test('prefixes quoted lines, one > per level', () => {
        assert.equal(
            toPlainText(
                '<div>intro</div><blockquote><div>quoted</div>' +
                    '<div>more<br>lines</div>' +
                    '<blockquote><div>deeper</div></blockquote>' +
                    '</blockquote><div>after</div>',
            ),
            'intro\n> quoted\n> more\n> lines\n>> deeper\nafter',
        );
    });

    test('separates table cells with tabs and rows with new lines', () => {
        assert.equal(
            toPlainText(
                '<table><tr><td>a</td><td>b</td></tr>' +
                    '<tr><th>c</th><td>d</td></tr></table>',
            ),
            'a\tb\nc\td',
        );
    });

    test('drops scripts, styles and comments', () => {
        assert.equal(
            toPlainText(
                '<script>bad()</script><style>x{}</style>ok<!-- note -->',
            ),
            'ok',
        );
    });
});
