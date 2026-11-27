import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    Color,
    cssColorNames,
    cssColorRegEx,
    HSL,
    LAB,
    RGB,
} from '../../source/color/Color.js';

const parse = (value) => Color.fromCSSColorValue(value);

const assertClose = (actual, expected, epsilon = 0.01, message) => {
    assert.ok(
        Math.abs(actual - expected) <= epsilon,
        `${message ? message + ': ' : ''}${actual} is not within ${epsilon} of ${expected}`,
    );
};

const assertRGB = (color, [r, g, b, opacity = 1], epsilon = 0.01) => {
    assert.ok(color instanceof RGB, `${color} is not an RGB`);
    assertClose(color.r, r, epsilon, 'r');
    assertClose(color.g, g, epsilon, 'g');
    assertClose(color.b, b, epsilon, 'b');
    assertClose(color.opacity, opacity, 1e-9, 'opacity');
};

describe('Color.fromCSSColorValue', () => {
    test('parses named colours case-insensitively', () => {
        assertRGB(parse('rebeccapurple'), [0x66, 0x33, 0x99]);
        assertRGB(parse('RED'), [255, 0, 0]);
        assertRGB(parse('CanvasText'), [0, 0, 0]);
    });

    test('parses 3 and 6 digit hex, with or without the #', () => {
        assertRGB(parse('#abc'), [0xaa, 0xbb, 0xcc]);
        assertRGB(parse('#A1B2C3'), [0xa1, 0xb2, 0xc3]);
        assertRGB(parse('abc'), [0xaa, 0xbb, 0xcc]);
        assertRGB(parse('a1b2c3'), [0xa1, 0xb2, 0xc3]);
    });

    test('reads the alpha channel from 4 and 8 digit hex', () => {
        assertRGB(parse('#abcd'), [0xaa, 0xbb, 0xcc, 0xdd / 255]);
        assertRGB(parse('#11223380'), [0x11, 0x22, 0x33, 0x80 / 255]);
    });

    test('parses legacy and modern rgb() syntax', () => {
        assertRGB(parse('rgb(10, 20, 30)'), [10, 20, 30]);
        assertRGB(parse('rgba(10,20,30,0.5)'), [10, 20, 30, 0.5]);
        assertRGB(parse('rgb(100% 50% 0% / 25%)'), [255, 127.5, 0, 0.25]);
    });

    test('clamps rgb() channels and treats junk as 0', () => {
        assertRGB(parse('rgb(300, -5, x)'), [255, 0, 0]);
        assertRGB(parse('rgba(0, 0, 0, 2)'), [0, 0, 0, 1]);
    });

    test('parses hsl() into an HSL colour', () => {
        const color = parse('hsla(120deg 50% 25% / 0.75)');
        assert.ok(color instanceof HSL);
        assert.equal(color.h, 120);
        assert.equal(color.s, 0.5);
        assert.equal(color.l, 0.25);
        assert.equal(color.opacity, 0.75);
    });

    test(
        'wraps a negative hsl() hue around the colour wheel',
        { todo: 'parseNumber clamps the hue to [0, 360] rather than wrapping' },
        () => {
            assert.equal(parse('hsl(-120, 100%, 50%)').h, 240);
            assert.equal(parse('hsl(480, 100%, 50%)').h, 120);
        },
    );

    test('returns null for values it does not understand', () => {
        assert.equal(parse('nonsense'), null);
        assert.equal(parse('transparent'), null);
        assert.equal(parse('rgb(1, 2)'), null, 'too few channels');
        assert.equal(parse('abcd'), null, '4 digits need a #');
    });
});

describe('Color.fromJSON', () => {
    test('round-trips through toJSON', () => {
        for (const value of [
            '#123456',
            'rgba(1, 2, 3, 0.5)',
            'hsl(10, 20%, 30%)',
        ]) {
            assert.equal(
                Color.fromJSON(parse(value).toJSON()).toString(),
                value,
            );
        }
    });

    test('returns null for an empty value', () => {
        assert.equal(Color.fromJSON(''), null);
        assert.equal(Color.fromJSON(null), null);
    });

    test(
        'can serialise and restore a LAB colour',
        { todo: 'LAB has no toString, so toJSON gives "[object Object]"' },
        () => {
            const lab = new RGB(255, 0, 0, 1).toLAB();
            const restored = Color.fromJSON(lab.toJSON());
            assert.ok(restored);
            assertRGB(restored.toRGB(), [255, 0, 0], 0.5);
        },
    );
});

describe('RGB', () => {
    test('prints as hex when opaque, rounding channels', () => {
        assert.equal(new RGB(0, 15.4, 255, 1).toString(), '#000fff');
        assert.equal(new RGB(254.6, 16, 1, 1).toString(), '#ff1001');
    });

    test('prints as rgba() when translucent', () => {
        assert.equal(
            new RGB(10.4, 20.6, 30, 0.5).toString(),
            'rgba(10, 21, 30, 0.5)',
        );
    });

    test('converts to HSL', () => {
        const cases = [
            [
                [255, 0, 0],
                [0, 1, 0.5],
            ],
            [
                [0, 255, 0],
                [120, 1, 0.5],
            ],
            [
                [0, 0, 255],
                [240, 1, 0.5],
            ],
            [
                [255, 0, 128],
                [329.88, 1, 0.5],
            ],
            [
                [64, 128, 128],
                [180, 0.333, 0.376],
            ],
            [
                [128, 128, 128],
                [0, 0, 0.502],
            ],
        ];
        for (const [[r, g, b], [h, s, l]] of cases) {
            const hsl = new RGB(r, g, b, 0.5).toHSL();
            assert.ok(hsl instanceof HSL);
            assertClose(hsl.h, h, 0.01, `hue of ${r},${g},${b}`);
            assertClose(hsl.s, s, 0.001, `saturation of ${r},${g},${b}`);
            assertClose(hsl.l, l, 0.001, `lightness of ${r},${g},${b}`);
            assert.equal(hsl.opacity, 0.5);
        }
    });

    test('converts to CIELAB (D50)', () => {
        const red = new RGB(255, 0, 0, 0.3).toLAB();
        assert.ok(red instanceof LAB);
        assertClose(red.l, 54.29);
        assertClose(red.a, 80.81);
        assertClose(red.b, 69.89);
        assert.equal(red.opacity, 0.3);

        const white = new RGB(255, 255, 255, 1).toLAB();
        assertClose(white.l, 100);
        assertClose(white.a, 0);
        assertClose(white.b, 0);

        const black = new RGB(0, 0, 0, 1).toLAB();
        assertClose(black.l, 0);
    });

    test('toRGB returns itself', () => {
        const rgb = new RGB(1, 2, 3, 1);
        assert.equal(rgb.toRGB(), rgb);
    });
});

describe('HSL', () => {
    test('prints with percentages, as hsla() when translucent', () => {
        assert.equal(
            new HSL(120, 0.5, 0.25, 1).toString(),
            'hsl(120, 50%, 25%)',
        );
        assert.equal(
            new HSL(120, 0.5, 0.25, 0.4).toString(),
            'hsla(120, 50%, 25%, 0.4)',
        );
    });

    test('converts to RGB', () => {
        assertRGB(new HSL(0, 1, 0.5, 1).toRGB(), [255, 0, 0]);
        assertRGB(new HSL(120, 1, 0.5, 1).toRGB(), [0, 255, 0]);
        assertRGB(new HSL(240, 1, 0.25, 0.5).toRGB(), [0, 0, 127.5, 0.5]);
        assertRGB(new HSL(300, 0, 0.5, 1).toRGB(), [127.5, 127.5, 127.5]);
    });

    test('round-trips through RGB', () => {
        for (const [r, g, b] of [
            [12, 200, 99],
            [250, 250, 3],
            [77, 0, 140],
        ]) {
            assertRGB(new RGB(r, g, b, 1).toHSL().toRGB(), [r, g, b], 1e-6);
        }
    });

    test('converts to LAB via RGB', () => {
        const lab = new HSL(0, 1, 0.5, 1).toLAB();
        assert.ok(lab instanceof LAB);
        assertClose(lab.l, 54.29);
    });
});

describe('LAB', () => {
    test('round-trips through RGB', () => {
        for (const [r, g, b] of [
            [255, 0, 0],
            [12, 200, 99],
            [128, 128, 128],
            [255, 255, 255],
        ]) {
            assertRGB(new RGB(r, g, b, 1).toLAB().toRGB(), [r, g, b], 0.01);
        }
    });

    test('clamps out-of-gamut colours to the sRGB range', () => {
        const rgb = new LAB(50, 150, -150, 1).toRGB();
        for (const channel of [rgb.r, rgb.g, rgb.b]) {
            assert.ok(channel >= 0 && channel <= 255, `${channel} in range`);
        }
    });

    test('converts to HSL via RGB', () => {
        const hsl = new RGB(0, 0, 255, 1).toLAB().toHSL();
        assertClose(hsl.h, 240, 0.1);
        assertClose(hsl.s, 1, 0.001);
    });
});

describe('cssColorRegEx', () => {
    const findColors = (string) => string.match(cssColorRegEx);

    test('finds hex, functional and named colours in text', () => {
        assert.deepEqual(
            findColors(
                'color: #fff; shadow: rgba(0, 0, 0, 0.5); ' +
                    'border: 1px solid Navy; fill: hsl(1, 2%, 3%)',
            ),
            ['#fff', 'rgba(0, 0, 0, 0.5)', 'Navy', 'hsl(1, 2%, 3%)'],
        );
    });

    test('only matches whole colour names', () => {
        assert.equal(findColors('blueish redder goldenrods'), null);
    });

    test(
        'does not match a 7 digit hex value',
        { todo: 'the hex alternative allows 3+4 digits and has no boundary' },
        () => {
            assert.equal(findColors('#1234567'), null);
        },
    );

    test('every named colour is matched', () => {
        for (const name of Object.keys(cssColorNames)) {
            assert.deepEqual(findColors(` ${name} `), [name], name);
        }
    });
});
