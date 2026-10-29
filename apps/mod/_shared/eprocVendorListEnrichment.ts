import type { Knex } from 'knex';
import { evaluateForm } from './eprocVendorFormRules.js';

/** Status paket yang dianggap pengadaan masih berjalan bagi penyedia yang ikut. */
export const PAKET_PENGADAAN_BERJALAN = ['published', 'disetujui', 'berjalan', 'evaluasi'] as const;

/** Hitungan dokumen per kategori untuk satu vendor. */
type DokumenCounts = { nib: number; izin: number; akta: number; pajak: number; keuangan: number };

/** Agregat baris anak untuk penilaian kelengkapan form. */
type VendorAgg = {
    pic_count: number;
    pengurus_count: number;
    bank_count: number;
    pengalaman_count: number;
    dokumen: DokumenCounts;
    alamat_kantor: string | null;
    vendor_bidang_usaha: unknown;
    vendor_kbli_len: number;
};

/** Map kosong agregat bila vendor belum punya baris anak. */
function emptyAgg(): VendorAgg {
    return {
        pic_count: 0,
        pengurus_count: 0,
        bank_count: 0,
        pengalaman_count: 0,
        dokumen: { nib: 0, izin: 0, akta: 0, pajak: 0, keuangan: 0 },
        alamat_kantor: null,
        vendor_bidang_usaha: null,
        vendor_kbli_len: 0,
    };
}

/** Persen kelengkapan profil (selaras `penyediaProfil` / `evaluateForm`). */
export function kelengkapanPercentForVendor(v: Record<string, unknown>, agg: VendorAgg): number {
    const perorangan = String(v.vendor_tipe ?? 'badan') === 'perorangan';
    return evaluateForm({
        vendor_nama: v.vendor_nama,
        vendor_npwp: v.vendor_npwp,
        vendor_kategori: v.vendor_kategori,
        vendor_email: v.vendor_email,
        vendor_telp: v.vendor_telp,
        vendor_bidang_usaha: agg.vendor_bidang_usaha,
        perorangan,
        alamat_kantor: agg.alamat_kantor,
        pic_count: agg.pic_count,
        nib_count: agg.dokumen.nib,
        kbli_count: agg.vendor_kbli_len,
        izin_count: agg.dokumen.izin,
        akta_count: agg.dokumen.akta,
        pengurus_count: agg.pengurus_count,
        pajak_count: agg.dokumen.pajak,
        keuangan_count: agg.dokumen.keuangan,
        bank_count: agg.bank_count,
        pengalaman_count: agg.pengalaman_count,
    }).percent;
}

/** Tambah kategori dokumen ke map agregat vendor. */
function bumpDokumen(agg: VendorAgg, kategori: string): void {
    const k = kategori === 'nib' || kategori === 'akta' || kategori === 'pajak' || kategori === 'keuangan' ? kategori : 'izin';
    agg.dokumen[k] += 1;
}

/** Muat agregat kelengkapan untuk banyak vendor (satu halaman daftar). */
async function loadKelengkapanAggregates(knex: Knex, vendorIds: string[]): Promise<Map<string, VendorAgg>> {
    const map = new Map<string, VendorAgg>();
    for (const id of vendorIds) {
        map.set(id, emptyAgg());
    }
    if (vendorIds.length === 0) {
        return map;
    }

    if (await knex.schema.hasTable('vendor_user')) {
        const picRows = (await knex('vendor_user').whereIn('vendor_id', vendorIds).groupBy('vendor_id').select('vendor_id').count({ c: '*' })) as Record<string, unknown>[];
        for (const r of picRows) {
            const a = map.get(String(r.vendor_id));
            if (a) a.pic_count = Number(r.c ?? 0);
        }
    }

    if (await knex.schema.hasTable('vendor_dokumen')) {
        const docRows = (await knex('vendor_dokumen')
            .whereIn('vendor_id', vendorIds)
            .select('vendor_id', 'vendor_dokumen_kategori')) as Record<string, unknown>[];
        for (const r of docRows) {
            const a = map.get(String(r.vendor_id));
            if (a) bumpDokumen(a, String(r.vendor_dokumen_kategori ?? 'izin').toLowerCase());
        }
    }

    if (await knex.schema.hasTable('vendor_alamat')) {
        const alamatRows = (await knex('vendor_alamat')
            .whereIn('vendor_id', vendorIds)
            .where({ vendor_alamat_tipe: 'kantor' })
            .select('vendor_id', 'jalan')) as Record<string, unknown>[];
        for (const r of alamatRows) {
            const a = map.get(String(r.vendor_id));
            if (a) a.alamat_kantor = String(r.jalan ?? '').trim() || null;
        }
    }

    if (await knex.schema.hasTable('vendor_detail')) {
        const detailRows = (await knex('vendor_detail').whereIn('vendor_id', vendorIds).select('vendor_id', 'vendor_bidang_usaha', 'vendor_kbli')) as Record<string, unknown>[];
        for (const r of detailRows) {
            const a = map.get(String(r.vendor_id));
            if (!a) continue;
            a.vendor_bidang_usaha = r.vendor_bidang_usaha;
            a.vendor_kbli_len = Array.isArray(r.vendor_kbli) ? r.vendor_kbli.length : 0;
        }
    }

    for (const [table, key] of [
        ['vendor_pengurus', 'pengurus_count'],
        ['vendor_bank', 'bank_count'],
        ['vendor_pengalaman', 'pengalaman_count'],
    ] as const) {
        if (!(await knex.schema.hasTable(table))) continue;
        const rows = (await knex(table).whereIn('vendor_id', vendorIds).groupBy('vendor_id').select('vendor_id').count({ c: '*' })) as Record<string, unknown>[];
        for (const r of rows) {
            const a = map.get(String(r.vendor_id));
            if (a) a[key] = Number(r.c ?? 0);
        }
    }

    return map;
}

/** Paket dihitung bila status masih aktif (diikuti & berjalan). */
function isPaketDiikutiBerjalan(status: string): boolean {
    return (PAKET_PENGADAAN_BERJALAN as readonly string[]).includes(String(status ?? '').trim());
}

/** Muat jumlah paket unik yang sedang diikuti penyedia (status aktif). */
async function loadPengadaanDiikutiCounts(knex: Knex, instansiId: string, vendorIds: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    for (const id of vendorIds) {
        out.set(id, 0);
    }
    if (vendorIds.length === 0 || !(await knex.schema.hasTable('paket'))) {
        return out;
    }
    const hasStatus = await knex.schema.hasColumn('paket', 'paket_status');
    if (!hasStatus) {
        return out;
    }

    /** Paket unik per vendor → status (gabung sumber undangan + paket_vendor). */
    const paketByVendor = new Map<string, Map<string, string>>();

    const addRow = (vendorId: string, paketId: string, paketStatus: string) => {
        let inner = paketByVendor.get(vendorId);
        if (!inner) {
            inner = new Map();
            paketByVendor.set(vendorId, inner);
        }
        if (!inner.has(paketId)) {
            inner.set(paketId, paketStatus);
        }
    };

    if (await knex.schema.hasTable('tender_undangan')) {
        let q = knex('tender_undangan as tu')
            .join('paket as p', 'p.paket_id', 'tu.paket_id')
            .whereIn('tu.vendor_id', vendorIds)
            .where('p.instansi_id', instansiId)
            .select('tu.vendor_id', 'p.paket_id', 'p.paket_status');
        if (await knex.schema.hasColumn('tender_undangan', 'instansi_id')) {
            q = q.andWhere('tu.instansi_id', instansiId);
        }
        const rows = (await q) as Record<string, unknown>[];
        for (const r of rows) {
            addRow(String(r.vendor_id), String(r.paket_id), String(r.paket_status ?? ''));
        }
    }

    if (await knex.schema.hasTable('paket_vendor')) {
        const rows = (await knex('paket_vendor as pv')
            .join('paket as p', 'p.paket_id', 'pv.paket_id')
            .whereIn('pv.vendor_id', vendorIds)
            .where('p.instansi_id', instansiId)
            .select('pv.vendor_id', 'p.paket_id', 'p.paket_status')) as Record<string, unknown>[];
        for (const r of rows) {
            addRow(String(r.vendor_id), String(r.paket_id), String(r.paket_status ?? ''));
        }
    }

    for (const [vendorId, pakets] of paketByVendor) {
        let n = 0;
        for (const st of pakets.values()) {
            if (isPaketDiikutiBerjalan(st)) n += 1;
        }
        out.set(vendorId, n);
    }

    return out;
}

/** Lengkapi baris `vendor_list` dengan kelengkapan (%) dan total pengadaan aktif yang diikuti. */
export async function enrichVendorListRows(
    knex: Knex,
    instansiId: string,
    rows: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> {
    const vendorIds = rows.map((r) => String(r.vendor_id ?? '')).filter(Boolean);
    const [aggMap, pengadaanMap] = await Promise.all([
        loadKelengkapanAggregates(knex, vendorIds),
        loadPengadaanDiikutiCounts(knex, instansiId, vendorIds),
    ]);

    return rows.map((row) => {
        const id = String(row.vendor_id ?? '');
        const agg = aggMap.get(id) ?? emptyAgg();
        return {
            ...row,
            kelengkapan_persen: kelengkapanPercentForVendor(row, agg),
            pengadaan_diikuti: pengadaanMap.get(id) ?? 0,
        };
    });
}
