import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    ACCOUNT_ID,
    attr,
    Class,
    makeStore,
    Record,
    seedRecords,
    Status,
} from '../helpers.mjs';
import { RecordAttribute } from '../../../source/datastore/record/attr.js';

const { DIRTY } = Status;

// A value type with a JSON form, like Date or a custom value class.
class Point {
    constructor(x, y) {
        this.x = x;
        this.y = y;
    }
    toJSON() {
        return [this.x, this.y];
    }
    static fromJSON([x, y]) {
        return new Point(x, y);
    }
}

const Shape = Class({
    Name: 'Shape',
    Extends: Record,
    origin: attr(Point, { defaultValue: null }),
    name: attr(String, { isNullable: false, defaultValue: 'shape' }),
    // An attribute-level serialiser takes precedence over the value's own.
    tags: attr(Array, {
        defaultValue: [],
        toJSON(value) {
            return value.map((tag) => tag.toLowerCase());
        },
    }),
    meta: attr(Object),
});

function loadShape(data = {}) {
    const { store } = makeStore();
    const [sk] = seedRecords(store, Shape, [{ id: 's1', ...data }]);
    return { store, sk, shape: store.getRecord(ACCOUNT_ID, Shape, 's1') };
}

describe('attr', () => {
    test('creates a RecordAttribute with the given Type and options', () => {
        const attribute = attr(Number, { defaultValue: 3 });
        assert.ok(attribute instanceof RecordAttribute);
        assert.equal(attribute.Type, Number);
        assert.equal(attribute.defaultValue, 3);
        assert.equal(attr(Number, { Type: String }).Type, String);
        assert.equal(attr().Type, null);
    });

    test('converts stored JSON with Type.fromJSON on read', () => {
        const { shape } = loadShape({ origin: [1, 2] });
        const origin = shape.get('origin');
        assert.ok(origin instanceof Point);
        assert.deepEqual([origin.x, origin.y], [1, 2]);
    });

    test('does not call fromJSON for a null or missing value', () => {
        assert.equal(loadShape({ origin: null }).shape.get('origin'), null);
        assert.equal(loadShape().shape.get('meta'), undefined);
    });

    test("serialises a set value with the value's toJSON", () => {
        const { store, sk, shape } = loadShape();
        shape.set('origin', new Point(5, 6));
        assert.deepEqual(store.getData(sk).origin, [5, 6]);
    });

    test("prefers the attribute's own toJSON", () => {
        const { store, sk, shape } = loadShape();
        shape.set('tags', ['Red', 'BLUE']);
        assert.deepEqual(store.getData(sk).tags, ['red', 'blue']);
    });

    test('ignores null for a non-nullable attribute', () => {
        const { shape } = loadShape({ name: 'square' });
        shape.set('name', null);
        assert.equal(shape.get('name'), 'square');
        assert.ok(!shape.is(DIRTY));
    });

    test('accepts null for a nullable typed attribute', () => {
        const { store, sk, shape } = loadShape({ origin: [1, 1] });
        shape.set('origin', null);
        assert.equal(store.getData(sk).origin, null);
        assert.equal(shape.get('origin'), null);
    });

    test('rejects a value of the wrong type with a descriptive error', () => {
        const { shape } = loadShape();
        assert.throws(
            () => shape.set('origin', { x: 1, y: 2 }),
            /Incorrect value type[\s\S]*key: origin/,
        );
        assert.throws(() => shape.set('name', 42), /Incorrect value type/);
    });

    test('setting an equal value changes nothing', () => {
        const { store, shape } = loadShape({ tags: ['a'] });
        let updates = 0;
        store.on('record:user:update', () => {
            updates += 1;
        });
        shape.set('tags', ['a']);
        assert.ok(!shape.is(DIRTY));
        assert.equal(updates, 0);
    });

    test('a real change marks the record DIRTY and fires record:user:update', () => {
        const { store, shape } = loadShape();
        let updates = 0;
        store.on('record:user:update', () => {
            updates += 1;
        });
        shape.set('name', 'circle');
        assert.ok(shape.is(DIRTY));
        assert.equal(updates, 1);
    });

    test(
        'record:user:update from an attribute names the record',
        {
            todo:
                'attr.js fires { record: this } from RecordAttribute#call, ' +
                'so event.record is the attribute, not the record',
        },
        () => {
            const { store, shape } = loadShape();
            let event;
            store.on('record:user:update', (e) => {
                event = e;
            });
            shape.set('name', 'circle');
            assert.equal(event.record, shape);
        },
    );

    test('changes made after stopSync are not marked DIRTY', () => {
        const { store, sk, shape } = loadShape();
        shape.stopSync();
        shape.set('name', 'local only');
        assert.equal(store.getData(sk).name, 'local only');
        assert.ok(!shape.is(DIRTY));

        shape.startSync();
        shape.set('name', 'synced');
        assert.ok(shape.is(DIRTY));
    });

    test('a primary key attribute drives the record id', () => {
        const Keyed = Class({
            Name: 'Keyed',
            Extends: Record,
            code: attr(String, { isPrimaryKey: true }),
        });
        assert.equal(Keyed.primaryKey, 'code');
        const record = new Keyed(null);
        assert.equal(record.get('id'), undefined);
        let notified = 0;
        record.addObserverForKey(
            'id',
            {
                idDidChange() {
                    notified += 1;
                },
            },
            'idDidChange',
        );
        record.set('code', 'abc');
        assert.equal(notified, 1, 'id observers are told it changed');
        assert.equal(record.get('id'), 'abc');
    });

    test('works on a record with no store', () => {
        const shape = new Shape(null);
        assert.equal(shape.get('name'), 'shape');
        shape.set('name', 'loose');
        assert.equal(shape.get('name'), 'loose');
    });
});
