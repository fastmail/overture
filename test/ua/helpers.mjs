/*
    UA.js reads navigator and document once, at import time. loadUA()
    installs stand-ins for them and imports a fresh copy of the module (a
    unique query string defeats the module cache), so each test can describe
    a different browser.
*/

let count = 0;

export const loadUA = async ({
    userAgent,
    platform = '',
    userAgentData,
    maxTouchPoints = 0,
    documentElement = {},
    hasDocument = true,
}) => {
    Object.defineProperty(globalThis, 'navigator', {
        value: { userAgent, platform, userAgentData, maxTouchPoints },
        configurable: true,
    });
    if (hasDocument) {
        globalThis.document = { documentElement };
    } else {
        delete globalThis.document;
    }
    count += 1;
    return import(`../../source/ua/UA.js?instance=${count}`);
};
