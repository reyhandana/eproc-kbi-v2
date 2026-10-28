import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    REQUEST_TENANT_COLUMN,
    buildPermintaanInsight,
    kelompokStatusRequest,
    parsePermintaanFilter,
    persen,
    resolveMonitoringSort,
    resolveOrganisationScope,
} from './helpers.js';

describe('kelompokStatusRequest', () => {
    it('memetakan lima kartu status', () => {
        assert.equal(kelompokStatusRequest('draft'), 'draft');
        assert.equal(kelompokStatusRequest('pending'), 'perlu_review');
        assert.equal(kelompokStatusRequest('dikirim'), 'perlu_review');
        assert.equal(kelompokStatusRequest('dikembalikan'), 'koreksi');
        assert.equal(kelompokStatusRequest('ditolak'), 'ditolak');
        assert.equal(kelompokStatusRequest('disetujui'), 'disetujui');
        assert.equal(kelompokStatusRequest('asing'), 'lain');
    });
});

describe('persen', () => {
    it('mengembalikan null bila total nol', () => {
        assert.equal(persen(1, 0), null);
        assert.equal(persen(1, 3), 33.3);
    });
});

describe('parsePermintaanFilter', () => {
    it('membersihkan filter dan membatasi halaman', () => {
        const result = parsePermintaanFilter({
            tahun: '2026',
            organisasi_id: ' org-1 ',
            metode_id: '',
            status: ' DRAFT ',
            q: ' server ',
            tgl_from: '2026-01-01',
            tgl_to: 'bukan-tanggal',
            page: -2,
            limit: 500,
            sort_field: 'metode_nama',
            sort_order: 'ASC',
        }, 2025);
        assert.equal(result.tahun, 2026);
        assert.equal(result.organisasi_id, 'org-1');
        assert.equal(result.metode_id, null);
        assert.equal(result.status, 'draft');
        assert.equal(result.q, 'server');
        assert.equal(result.tgl_from, '2026-01-01');
        assert.equal(result.tgl_to, null);
        assert.equal(result.page, 1);
        assert.equal(result.limit, 100);
        assert.equal(result.sort_field, 'metode_nama');
        assert.equal(result.sort_order, 'asc');
    });

    it('memakai fallback aman untuk tahun dan sort asing', () => {
        const result = parsePermintaanFilter({ tahun: 1900, sort_field: 'drop table' }, 2026);
        assert.equal(result.tahun, 2026);
        assert.equal(result.sort_field, 'created_at');
    });
});

describe('resolveMonitoringSort', () => {
    it('hanya menerima empat kolom whitelist', () => {
        assert.deepEqual(resolveMonitoringSort('organisasi_nama', 'asc'), { column: 'o.organisasi_nama', dir: 'asc' });
        assert.deepEqual(resolveMonitoringSort('request_hps', 'desc'), { column: 'r.request_hps', dir: 'desc' });
        assert.deepEqual(resolveMonitoringSort('asing', 'asc'), { column: 'r.created_at', dir: 'asc' });
    });
});

describe('resolveOrganisationScope', () => {
    it('memberi tenant scope kepada grup luas', () => {
        assert.equal(resolveOrganisationScope(['unit-pemohon', 'tim-pengadaan'], []).kind, 'tenant');
        assert.equal(resolveOrganisationScope(['approver'], []).empty, false);
    });

    it('membatasi unit pemohon ke organisasi jabatannya', () => {
        assert.deepEqual(
            resolveOrganisationScope(['unit-pemohon'], ['org-1', 'org-1', 'org-2']).organisationIds,
            ['org-1', 'org-2'],
        );
    });

    it('menghasilkan keadaan kosong bila organisasi tidak tersedia', () => {
        const result = resolveOrganisationScope(['unit-pemohon'], []);
        assert.equal(result.empty, true);
        assert.match(result.message, /administrator/i);
    });
});

describe('REQUEST_TENANT_COLUMN', () => {
    it('tidak memakai request.tenant_id', () => {
        assert.equal(REQUEST_TENANT_COLUMN, 'o.tenant_id');
        assert.doesNotMatch(REQUEST_TENANT_COLUMN, /^r\.tenant_id$/);
    });
});

describe('buildPermintaanInsight', () => {
    it('menghasilkan maksimal tiga kalimat tanpa istilah internal', () => {
        const result = buildPermintaanInsight({
            metodeNama: 'Tender',
            metodeJumlah: 8,
            disetujui: 5,
            belumSelesai: 4,
            organisasiPerhatian: 'Unit Operasional',
            organisasiPerhatianJumlah: 3,
        });
        assert.equal(result.length, 3);
        assert.doesNotMatch(result.join(' '), /request_|tenant_id|tabel|kolom/i);
    });
});
