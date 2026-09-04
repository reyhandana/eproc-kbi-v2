import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import knexFactory from 'knex';

import { escapeKnexLiteralQuestionMarks } from './escapeKnexRawSql.js';

describe('escapeKnexLiteralQuestionMarks', () => {
    it('pg: ? di URL tidak menjadi $1 setelah positionBindings', () => {
        const sql = "INSERT INTO t(u) VALUES ('https://x.com/a?auto=format&q=80')";
        const escaped = escapeKnexLiteralQuestionMarks(sql, 'pg');
        const knex = knexFactory({ client: 'pg' });
        const native = knex.raw(escaped).toSQL().toNative();
        assert.equal(native.sql, sql);
        assert.deepEqual(native.bindings, []);
    });

    it('pg: REPLACE ke ?auto tidak menjadi no-op $1auto→$1auto', () => {
        const sql =
            "UPDATE fw_berita SET gambar_url = REPLACE(gambar_url, '$1auto', '?auto') WHERE gambar_url LIKE '%$1auto%'";
        const escaped = escapeKnexLiteralQuestionMarks(sql, 'pg');
        const knex = knexFactory({ client: 'pg' });
        const native = knex.raw(escaped).toSQL().toNative();
        assert.equal(native.sql, sql);
    });

    it('mysql: tidak mengubah SQL (tanpa rewrite ?)', () => {
        const sql = "SELECT '?auto' AS x";
        assert.equal(escapeKnexLiteralQuestionMarks(sql, 'mysql2'), sql);
    });
});
