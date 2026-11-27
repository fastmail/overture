/*
    Fixtures for the selection tests: a real O.Store with Todo records (from
    the datastore test helpers) and a plain O.Query over them whose contents
    the tests set directly, as a source would, via sourceDidFetchQuery. That
    gives the controllers the genuine query API and query:updated events.
*/
// Binding#connect checks whether it is binding to a DOM Element.
globalThis.Element ??= class Element {};

const { ACCOUNT_ID, makeStore, RunLoop, seedRecords, Status, Todo } =
    await import('../datastore/helpers.mjs');
const { Query } = await import('../../source/datastore/query/Query.js');

export { RunLoop, Status, Todo };

export const flush = () => RunLoop.flushAllQueues();

/**
    Creates `count` Todo records, t0…t(count-1), and an empty query over them.
    Returns { store, keys, query, load, newQuery }; load(storeKeys) delivers
    the query's contents (or new contents, firing query:updated with the
    difference); newQuery(storeKeys) makes another query over the same
    records, loaded with storeKeys if given.
*/
export const makeQuery = (count = 6) => {
    const { store, source } = makeStore();
    const keys = seedRecords(
        store,
        Todo,
        Array.from({ length: count }, (_, i) => ({
            id: `t${i}`,
            title: `${i}`,
        })),
    );
    const createQuery = () =>
        new Query({ store, source, Type: Todo, accountId: ACCOUNT_ID });
    const query = createQuery();
    const newQuery = (storeKeys) => {
        const other = createQuery();
        if (storeKeys) {
            other.sourceDidFetchQuery(storeKeys.slice());
        }
        return other;
    };
    const load = (storeKeys = keys) => {
        query.sourceDidFetchQuery(storeKeys.slice());
        flush();
    };
    return { store, keys, query, load, newQuery };
};
