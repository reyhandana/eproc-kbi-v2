/**
 * Tes subquery tahap live dashboard-procurement (bukan Knex/DB).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tahapNamaSql, tahapSelesaiSql } from './dashboardServiceLive.js';

/** Flag tabel seolah instalasi lengkap. */
const TABLES = { paket_tahap: true, md_tahap: true };

describe('tahapNamaSql / tahapSelesaiSql', () => {
    it('tidak menghasilkan WHERE AND setelah predikat tenant dihapus', () => {
        const nama = tahapNamaSql(TABLES);
        const selesai = tahapSelesaiSql(TABLES);
        assert.doesNotMatch(nama, /WHERE\s+AND/i);
        assert.doesNotMatch(selesai, /WHERE\s+AND/i);
        assert.match(nama, /WHERE\s+pt\.paket_id = p\.paket_id/i);
        assert.match(selesai, /WHERE\s+pt\.paket_id = p\.paket_id/i);
        assert.match(nama, /pt\.paket_tahap_status = 'ongoing'/);
        assert.match(selesai, /pt\.paket_tahap_status = 'ongoing'/);
    });

    it('NULL bila tabel tahap tidak ada', () => {
        assert.equal(tahapNamaSql({ paket_tahap: false, md_tahap: true }), 'NULL');
        assert.equal(tahapNamaSql({ paket_tahap: true, md_tahap: false }), 'NULL');
        assert.equal(tahapSelesaiSql({ paket_tahap: false }), 'NULL');
    });
});
