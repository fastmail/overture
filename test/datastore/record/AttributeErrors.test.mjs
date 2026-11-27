import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    ACCOUNT_ID,
    attr,
    Class,
    makeStore,
    Record,
    seedRecords,
} from '../helpers.mjs';
import {
    REQUIRED,
    TOO_SHORT,
    ValidationError,
} from '../../../source/datastore/record/ValidationError.js';

const required = (value) =>
    value ? null : new ValidationError(REQUIRED, 'required');

const Account = Class({
    Name: 'Account',
    Extends: Record,
    name: attr(String, { defaultValue: '', validate: required }),
    password: attr(String, {
        defaultValue: '',
        validate(value) {
            return value.length >= 4
                ? null
                : new ValidationError(TOO_SHORT, 'too short');
        },
    }),
    confirm: attr(String, {
        defaultValue: '',
        validityDependencies: ['password'],
        validate(value, propKey, record) {
            return value === record.get('password')
                ? null
                : new ValidationError(REQUIRED, 'must match');
        },
    }),
    // No validator: never reported as an error.
    notes: attr(String, { defaultValue: '' }),
});

function loadAccount(data) {
    const { store } = makeStore();
    seedRecords(store, Account, [{ id: 'a1', ...data }]);
    return store.getRecord(ACCOUNT_ID, Account, 'a1');
}

describe('AttributeErrors', () => {
    test('validates every attribute up front and counts the errors', () => {
        const account = loadAccount({ name: '', password: 'ab', confirm: 'x' });
        const errors = account.get('errorForAttribute');
        assert.equal(errors.get('name').type, REQUIRED);
        assert.equal(errors.get('password').type, TOO_SHORT);
        assert.equal(errors.get('confirm').explanation, 'must match');
        assert.equal(errors.get('notes'), null);
        assert.equal(errors.get('errorCount'), 3);
        assert.equal(account.get('isValid'), false);
    });

    test('a valid record has no errors', () => {
        const account = loadAccount({
            name: 'n',
            password: 'abcd',
            confirm: 'abcd',
        });
        assert.equal(account.get('errorForAttribute').get('errorCount'), 0);
        assert.equal(account.get('isValid'), true);
    });

    test('revalidates an attribute when it changes and updates isValid', () => {
        const account = loadAccount({
            name: 'n',
            password: 'abcd',
            confirm: 'abcd',
        });
        const errors = account.get('errorForAttribute');

        account.set('name', '');
        assert.equal(errors.get('name').type, REQUIRED);
        assert.equal(errors.get('errorCount'), 1);
        assert.equal(account.get('isValid'), false);

        account.set('name', 'back');
        assert.equal(errors.get('name'), null);
        assert.equal(errors.get('errorCount'), 0);
        assert.equal(account.get('isValid'), true);
    });

    test('revalidates attributes that declare a dependency on the changed one', () => {
        const account = loadAccount({
            name: 'n',
            password: 'abcd',
            confirm: 'abcd',
        });
        const errors = account.get('errorForAttribute');

        // Changing only the password invalidates confirm, too.
        account.set('password', 'efgh');
        assert.equal(errors.get('password'), null);
        assert.equal(errors.get('confirm').explanation, 'must match');
        assert.equal(errors.get('errorCount'), 1);

        account.set('confirm', 'efgh');
        assert.equal(errors.get('confirm'), null);
        assert.equal(account.get('isValid'), true);
    });

    test('fixing one attribute while breaking another keeps the count right', () => {
        const account = loadAccount({ name: 'n', password: 'a', confirm: 'a' });
        const errors = account.get('errorForAttribute');
        assert.equal(errors.get('errorCount'), 1);

        // password goes from too short to fine while confirm breaks.
        account.set('password', 'abcdef');
        assert.equal(errors.get('errorCount'), 1);
        account.set('password', 'b');
        assert.equal(errors.get('errorCount'), 2);
    });

    test('errorToSet checks a proposed value without setting it', () => {
        const account = loadAccount({
            name: 'n',
            password: 'abcd',
            confirm: 'abcd',
        });
        assert.equal(account.errorToSet('name', '').type, REQUIRED);
        assert.equal(account.errorToSet('name', 'ok'), null);
        assert.equal(account.errorToSet('notes', ''), null);
        assert.equal(account.get('name'), 'n');
    });

    test('ignores attributes removed in a subclass', () => {
        const LaxAccount = Class({
            Name: 'LaxAccount',
            Extends: Account,
            name: null,
        });
        const { store } = makeStore();
        seedRecords(store, LaxAccount, [
            { id: 'l1', name: '', password: 'abcd', confirm: 'abcd' },
        ]);
        const account = store.getRecord(ACCOUNT_ID, LaxAccount, 'l1');
        assert.equal(account.get('errorForAttribute').get('errorCount'), 0);
        assert.equal(account.get('isValid'), true);
    });

    test('validity dependencies do not leak into unrelated record types', () => {
        // Account added a dependency of confirm on password; a type without
        // that declaration must not revalidate confirm when password changes.
        const Plain = Class({
            Name: 'Plain',
            Extends: Record,
            password: attr(String, { defaultValue: '' }),
            confirm: attr(String, {
                defaultValue: '',
                validate: required,
            }),
        });
        const { store } = makeStore();
        seedRecords(store, Plain, [{ id: 'p1', password: 'x', confirm: 'y' }]);
        const plain = store.getRecord(ACCOUNT_ID, Plain, 'p1');
        const errors = plain.get('errorForAttribute');
        assert.notEqual(
            Plain.prototype.AttributeErrorsType,
            Account.prototype.AttributeErrorsType,
        );
        plain.set('password', 'z');
        assert.equal(errors.get('errorCount'), 0);
    });
});
