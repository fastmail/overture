/*
    Shared fixtures for the localisation tests.

    Dates are formatted and compared in local time, so the zone is pinned to
    UTC for reproducible results wherever the tests run.

    Real locale packs are built by jmapui's translation compiler, which turns
    each ICU message into a function `(x, a) => ...` where `x` is the locale
    and `a` the interpolated arguments; plurals call `x.p()` and multi-part
    messages are joined with `x._lr()`. `englishTranslations` hand-writes that
    compiled output for the messages RelativeDate uses, so the real
    Locale/i18n code runs against it unchanged.
*/

process.env.TZ = 'UTC';

await import('../../source/core/Array.js');
await import('../../source/core/Date.js');
const i18n = await import('../../source/localisation/i18n.js');
const { Locale } = await import('../../source/localisation/Locale.js');

export { i18n, Locale };

const plural = (one, other) => (x, a) => x.p(a[0], one, other);

// "{value1, plural, one {...} other {...} =0 {}} {value2, plural, ...}"
const twoUnits = (one1, other1, one2, other2) => (x, a) =>
    x._lr([
        a[0] === 0 ? '' : x.p(a[0], one1, other1),
        ' ',
        a[1] === 0 ? '' : x.p(a[1], one2, other2),
    ]);

export const englishTranslations = {
    'just now': () => 'just now',
    'less than a minute': () => 'less than a minute',
    'Today': () => 'Today',
    'In {value1}': (x, a) => x._lr(['in ', a[0]]),
    '{value1} ago': (x, a) => x._lr([a[0], ' ago']),
    '{value1, plural, one {# second} other {# seconds}}': plural(
        '%n second',
        '%n seconds',
    ),
    '{value1, plural, one {# minute} other {# minutes}}': plural(
        '%n minute',
        '%n minutes',
    ),
    '{value1, plural, one {# hour} other {# hours} =0 {}} {value2, plural, one {# minute} other {# minutes} =0 {}}':
        twoUnits('%n hour', '%n hours', '%n minute', '%n minutes'),
    '{value1, plural, one {# day} other {# days} =0 {}} {value2, plural, one {# hour} other {# hours} =0 {}}':
        twoUnits('%n day', '%n days', '%n hour', '%n hours'),
    '{value1, plural, one {# week} other {# weeks} =0 {}} {value2, plural, one {# day} other {# days} =0 {}}':
        twoUnits('%n week', '%n weeks', '%n day', '%n days'),
    '{value1, plural, one {# year} other {# years} =0 {}} {value2, plural, one {# month} other {# months} =0 {}}':
        twoUnits('%n year', '%n years', '%n month', '%n months'),
};

// The English pluralisation function the compiler emits as `p`.
export function englishPlural(number, one, other) {
    return (number === 1 ? one : other).replace(
        '%n',
        this.getFormattedInt(number, this),
    );
}

export const makeEnglishLocale = (mixin) =>
    new Locale({
        code: 'en',
        p: englishPlural,
        translations: englishTranslations,
        ...mixin,
    });
