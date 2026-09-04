import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { replaceSqlSchemasWithAppSchema } from './sql-replace-schema.js';

describe('replaceSqlSchemasWithAppSchema (PostgreSQL)', () => {
    it('mengganti public.tabel ke schema aplikasi', () => {
        const sql = 'SELECT * FROM public.fw_users WHERE id = 1;';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'fw26core', 'pg');
        assert.equal(text, 'SELECT * FROM fw26core.fw_users WHERE id = 1;');
        assert.equal(replacementCount, 1);
    });

    it('mengganti "public".tabel (quoted schema)', () => {
        const sql = 'SELECT * FROM "public"."fw_users";';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'fw26core', 'pg');
        assert.equal(text, 'SELECT * FROM fw26core."fw_users";');
        assert.equal(replacementCount, 1);
    });

    it('mengganti schema di JOIN dan UPDATE', () => {
        const sql =
            'UPDATE other.t SET x = 1;\nSELECT * FROM other.t a JOIN other.u b ON a.id = b.id;';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'fw26core', 'pg');
        assert.match(text, /UPDATE fw26core\.t/);
        assert.match(text, /FROM fw26core\.t/);
        assert.match(text, /JOIN fw26core\.u/);
        assert.equal(replacementCount, 3);
    });

    it('mengganti SET search_path', () => {
        const sql = 'SET search_path TO public, extensions;';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'fw26core', 'pg');
        assert.equal(text, 'SET search_path TO fw26core, fw26core;');
        assert.equal(replacementCount, 2);
    });

    it('tidak mengganti alias kolom t.col', () => {
        const sql = 'SELECT t.id FROM public.fw_users t;';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'fw26core', 'pg');
        assert.equal(text, 'SELECT t.id FROM fw26core.fw_users t;');
        assert.equal(replacementCount, 1);
    });

    it('tidak mengganti alias.kolom di SELECT (koma antar-kolom)', () => {
        const sql = 'SELECT t.id, t.name FROM public.fw_users t;';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'fw26core', 'pg');
        assert.equal(text, 'SELECT t.id, t.name FROM fw26core.fw_users t;');
        assert.equal(replacementCount, 1);
    });

    it('tidak mengganti alias JOIN di SELECT (a.id, b.name)', () => {
        const sql =
            'SELECT a.id, b.name FROM public.t a JOIN public.u b ON a.id = b.id;';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'fw26core', 'pg');
        assert.equal(
            text,
            'SELECT a.id, b.name FROM fw26core.t a JOIN fw26core.u b ON a.id = b.id;',
        );
        assert.equal(replacementCount, 2);
    });

    it('mengganti schema di FROM dengan koma antar-tabel', () => {
        const sql = 'SELECT * FROM public.t1, public.t2;';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'fw26core', 'pg');
        assert.equal(text, 'SELECT * FROM fw26core.t1, fw26core.t2;');
        assert.equal(replacementCount, 2);
    });

    it('mengganti schema di FROM koma antar-tabel ber-alias', () => {
        const sql = 'SELECT * FROM public.t1 t, public.t2 u;';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'fw26core', 'pg');
        assert.equal(text, 'SELECT * FROM fw26core.t1 t, fw26core.t2 u;');
        assert.equal(replacementCount, 2);
    });

    it('tidak mengganti alias.kolom di klausa ON', () => {
        const sql =
            'SELECT * FROM public.t a JOIN public.u b ON a.fk = b.id WHERE a.active = true;';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'fw26core', 'pg');
        assert.equal(
            text,
            'SELECT * FROM fw26core.t a JOIN fw26core.u b ON a.fk = b.id WHERE a.active = true;',
        );
        assert.equal(replacementCount, 2);
    });

    it('tidak mengganti bila sudah schema target', () => {
        const sql = 'SELECT * FROM fw26core.fw_users;';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'fw26core', 'pg');
        assert.equal(text, sql);
        assert.equal(replacementCount, 0);
    });

    it('mengganti CREATE TABLE IF NOT EXISTS schema.tabel', () => {
        const sql = 'CREATE TABLE IF NOT EXISTS fw26core.fw_notifikasi (id bigserial);';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'eoffice_asei', 'pg');
        assert.equal(text, 'CREATE TABLE IF NOT EXISTS eoffice_asei.fw_notifikasi (id bigserial);');
        assert.equal(replacementCount, 1);
    });

    it('mengganti COMMENT ON COLUMN, REFERENCES, dan CREATE INDEX ON', () => {
        const sql =
            "COMMENT ON COLUMN fw26core.fw_notifikasi.user_id IS 'x';\n" +
            'ALTER TABLE fw26core.fw_notifikasi ADD CONSTRAINT fk FOREIGN KEY (user_id) REFERENCES fw26core.fw_users (user_id);\n' +
            'CREATE INDEX IF NOT EXISTS idx_x ON fw26core.fw_notifikasi (user_id);';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'eoffice_asei', 'pg');
        assert.match(text, /COMMENT ON COLUMN eoffice_asei\.fw_notifikasi/);
        assert.match(text, /REFERENCES eoffice_asei\.fw_users/);
        assert.match(text, /ON eoffice_asei\.fw_notifikasi/);
        assert.equal(replacementCount, 4);
    });
});

describe('replaceSqlSchemasWithAppSchema (MySQL)', () => {
    it('mengganti database.tabel', () => {
        const sql = 'SELECT * FROM olddb.fw_users;';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'eoffice', 'mysql2');
        assert.equal(text, 'SELECT * FROM eoffice.fw_users;');
        assert.equal(replacementCount, 1);
    });

    it('mengganti USE database', () => {
        const sql = 'USE olddb;\nSELECT 1;';
        const { text, replacementCount } = replaceSqlSchemasWithAppSchema(sql, 'eoffice', 'mysql2');
        assert.equal(text, 'USE eoffice;\nSELECT 1;');
        assert.equal(replacementCount, 1);
    });
});
