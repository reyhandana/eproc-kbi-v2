import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { ACTORS, catalogIssues, MODULES, modulesForActor } from './content.js';

describe('katalog penjelasan', () => {
    it('diagram, kelompok, dan aktor tetap konsisten', () => {
        assert.deepEqual(catalogIssues(), []);
    });

    it('menyebut setiap folder modul', () => {
        const root = path.resolve(import.meta.dirname, '..');
        const folders = readdirSync(root, { withFileTypes: true })
            .filter((entry) => entry.isDirectory() && entry.name !== '_shared')
            .map((entry) => entry.name)
            .sort();
        const ids = MODULES.map((item) => item.id).sort();
        assert.deepEqual(ids, folders);
    });

    it('pengembang melihat semua modul, penyedia hanya bagiannya', () => {
        assert.equal(modulesForActor('developer').length, MODULES.length);
        const vendor = modulesForActor('vendor');
        assert.ok(vendor.some((item) => item.id === 'paket-saya'));
        assert.equal(vendor.some((item) => item.id === 'master-metode'), false);
        assert.ok(ACTORS.some((actor) => actor.id === 'vendor'));
    });
});
