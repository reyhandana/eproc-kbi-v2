import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    buildRbacRowKey,
    diffRbacDataSnapshots,
    diffRowFields,
    generateRbacSyncSql,
    runRbacSyncSqlFromParams,
    sqlLiteral,
    type RbacDataSnapshot,
} from './rbacDataCompareService.js';

/** Snapshot kosong untuk pengujian. */
function emptySnap(schema = 'fw26node'): RbacDataSnapshot {
    return {
        host: 'localhost',
        database: 'db',
        schema_name: schema,
        tables: {
            fw_modules: {},
            fw_actions: {},
            fw_groups: {},
        },
    };
}

describe('rbacDataCompareService', () => {
    it('buildRbacRowKey memakai kunci bisnis', () => {
        assert.equal(buildRbacRowKey('fw_modules', { module_id: 'dashboard' }), 'dashboard');
        assert.equal(
            buildRbacRowKey('fw_actions', { module_id: 'dashboard', action_id: 'data_list' }),
            'dashboard|data_list',
        );
        assert.equal(buildRbacRowKey('fw_groups', { group_id: 'developer' }), 'developer');
    });

    it('diff mendeteksi only_local / only_remote / changed', () => {
        const local = emptySnap();
        local.tables.fw_modules.a = {
            module_id: 'a',
            module: 'A',
            name: 'Lokal',
            description: null,
            menu: null,
            icon: null,
            active: 1,
            onmenu: 1,
            onview: 'tabpanel',
            sort_order: 1,
            meta: null,
        };
        local.tables.fw_modules.shared = {
            module_id: 'shared',
            module: 'Shared',
            name: 'Lokal Nama',
            description: null,
            menu: null,
            icon: null,
            active: 1,
            onmenu: 1,
            onview: 'tabpanel',
            sort_order: 2,
            meta: null,
        };

        const remote = emptySnap();
        remote.tables.fw_modules.b = {
            module_id: 'b',
            module: 'B',
            name: 'Remote',
            description: null,
            menu: null,
            icon: null,
            active: 1,
            onmenu: 1,
            onview: 'panel',
            sort_order: 1,
            meta: null,
        };
        remote.tables.fw_modules.shared = {
            module_id: 'shared',
            module: 'Shared',
            name: 'Remote Nama',
            description: null,
            menu: null,
            icon: null,
            active: 1,
            onmenu: 1,
            onview: 'tabpanel',
            sort_order: 2,
            meta: null,
        };

        const result = diffRbacDataSnapshots(local, remote);
        assert.equal(result.summary.diff_count, 3);
        assert.equal(result.summary.only_local_count, 1);
        assert.equal(result.summary.only_remote_count, 1);
        assert.equal(result.summary.changed_count, 1);
        const changed = result.rows.find((r) => r.status === 'changed');
        assert.ok(changed);
        assert.deepEqual(changed.changed_fields, ['name']);
    });

    it('diffRowFields mengabaikan created_at', () => {
        const fields = diffRowFields(
            'fw_groups',
            { group_id: 'x', name: 'A', description: null, level: 1, active: 1, created_at: 'a' },
            { group_id: 'x', name: 'A', description: null, level: 1, active: 1, created_at: 'b' },
        );
        assert.deepEqual(fields, []);
    });

    it('sqlLiteral meng-escape string dan cast onview', () => {
        assert.equal(sqlLiteral(null, 'name', 'fw26node'), 'NULL');
        assert.equal(sqlLiteral("O'Brien", 'name', 'fw26node'), "'O''Brien'");
        assert.equal(
            sqlLiteral('tabpanel', 'onview', 'fw26node'),
            `'tabpanel'::"fw26node".fw_modules_onview`,
        );
    });

    it('generateRbacSyncSql membuat upsert dan delete', () => {
        const local = emptySnap();
        local.tables.fw_groups.dev = {
            group_id: 'dev',
            name: 'Dev Lokal',
            description: null,
            level: 1,
            active: 1,
        };
        local.tables.fw_groups.only_local = {
            group_id: 'only_local',
            name: 'Hanya lokal',
            description: null,
            level: 1,
            active: 1,
        };

        const remote = emptySnap();
        remote.tables.fw_groups.dev = {
            group_id: 'dev',
            name: 'Dev Remote',
            description: null,
            level: 1,
            active: 1,
        };
        remote.tables.fw_groups.only_remote = {
            group_id: 'only_remote',
            name: 'Hanya remote',
            description: null,
            level: 1,
            active: 1,
        };

        const compare = diffRbacDataSnapshots(local, remote);
        const sqlToLocal = generateRbacSyncSql(compare, 'to_local');
        assert.ok(sqlToLocal.sql.includes('INSERT INTO'));
        assert.ok(sqlToLocal.sql.includes('only_remote'));
        assert.ok(sqlToLocal.sql.includes('DELETE FROM'));
        assert.ok(sqlToLocal.sql.includes('only_local'));
        assert.ok(sqlToLocal.upsert_count >= 1);
        assert.ok(sqlToLocal.delete_count >= 1);

        const sqlNoDelete = generateRbacSyncSql(compare, 'to_remote', { include_deletes: false });
        assert.equal(sqlNoDelete.delete_count, 0);
        assert.ok(sqlNoDelete.sql.includes('only_local'));
    });

    it('runRbacSyncSqlFromParams menerima rows dangkal (local_json)', () => {
        const result = runRbacSyncSqlFromParams({
            direction: 'to_local',
            schema_name: 'fw26node',
            include_deletes: true,
            local_schema_name: 'fw26node',
            remote_schema_name: 'fw26node',
            rows: [
                {
                    table: 'fw_groups',
                    key: 'only_remote',
                    status: 'only_remote',
                    local_json: null,
                    remote_json: JSON.stringify({
                        group_id: 'only_remote',
                        name: 'Remote',
                        description: null,
                        level: 1,
                        active: 1,
                    }),
                },
            ],
        });
        assert.ok(result.sql.includes('INSERT INTO'));
        assert.ok(result.sql.includes('only_remote'));
        assert.equal(result.upsert_count, 1);
    });
});
