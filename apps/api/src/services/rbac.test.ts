import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { filterSelectableGroupIds } from './fwUniversalGroups.js';
import { resolveDefaultSessionGroupId, SESSION_GROUP_ALL } from './rbac.js';

describe('filterSelectableGroupIds', () => {
    it('menghapus grp-staf dari daftar pemilih grup', () => {
        assert.deepEqual(filterSelectableGroupIds(['grp-staf', 'direksi']), ['direksi']);
    });
});

describe('resolveDefaultSessionGroupId', () => {
    it('mengembalikan string kosong bila tidak ada membership', () => {
        assert.equal(resolveDefaultSessionGroupId([]), '');
    });

    it('mengembalikan grup tunggal bila user hanya punya satu grup', () => {
        assert.equal(resolveDefaultSessionGroupId(['developer']), 'developer');
    });

    it('mengembalikan * bila user punya lebih dari satu grup', () => {
        assert.equal(resolveDefaultSessionGroupId(['eo-mgt', 'developer']), SESSION_GROUP_ALL);
    });

    it('mengabaikan grp-staf saat menentukan default sesi', () => {
        assert.equal(resolveDefaultSessionGroupId(['grp-staf', 'direksi']), 'direksi');
        assert.equal(resolveDefaultSessionGroupId(['grp-staf', 'direksi', 'sekretaris']), SESSION_GROUP_ALL);
    });
});
