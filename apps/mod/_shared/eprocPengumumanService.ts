import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { GATE_MSG, pakaiPublikasiEfektif } from './eprocPengumumanGate.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import { eprocNotify } from './eprocNotify.js';
import {
    PENGUMUMAN_MSG,
    bisaDitarik,
    bisaDiterbitkan,
    bisaDiubah,
    cekKelengkapan,
    formatPengumumanNomor,
    parsePengumuman,
    persenKelengkapan,
    textOpt,
} from './eprocPengumumanHelpers.js';
import {
    instansiOf,
    auditSafe as audit,
    isVendorActor,
    requireUuid,
    type TahapCtx,
} from './eprocTahapContext.js';
import { errValidate } from './fwUserFacingErrors.js';
import { saveVendorFile, validateVendorUpload } from './vendorFileStorage.js';

/** Context dispatcher modul (sama dengan tahap lain). */
export type PgCtx = TahapCtx;

/** Tahap pengumuman milik tenant beserta status tahap dan data paket. */
type TahapRow = { paket_tahap_id: string; paket_id: string; paket_tahap_status: string; paket_tahap_selesai: Date | null };

/** Naikkan penghitung tayang satu pengumuman yang sudah terbit. Kolom belum ada → diam. */
async function naikkanDilihat(knex: Knex, paketPengumumanId: string): Promise<void> {
    if (!(await knex.schema.hasColumn('paket_pengumuman', 'pengumuman_dilihat'))) return;
    await knex('paket_pengumuman')
        .where({ paket_pengumuman_id: paketPengumumanId, pengumuman_status: 'diterbitkan' })
        .whereNull('pengumuman_ditarik_pada')
        .increment('pengumuman_dilihat', 1);
}

/**
 * Catat satu kali detail publikasi dibuka.
 * `paketId` untuk penyedia yang masuk; `kode` untuk portal publik (nomor pengumuman atau kode paket).
 */
export async function catatPengumumanDilihat(
    knex: Knex,
    where: { paketId: string } | { tenantId: string; kode: string },
): Promise<void> {
    if (!(await knex.schema.hasTable('paket_pengumuman'))) return;
    if ('paketId' in where) {
        const row = (await knex('paket_pengumuman').where({ paket_id: where.paketId }).first('paket_pengumuman_id')) as
            | { paket_pengumuman_id?: string }
            | undefined;
        if (row?.paket_pengumuman_id) await naikkanDilihat(knex, String(row.paket_pengumuman_id));
        return;
    }
    const hasKode = await knex.schema.hasColumn('paket', 'paket_kode');
    const byNomor = (await knex('paket_pengumuman as pg')
        .join('paket as p', 'p.paket_id', 'pg.paket_id')
        .where('p.instansi_id', where.tenantId)
        .where('pg.pengumuman_nomor', where.kode)
        .first('pg.paket_pengumuman_id')) as { paket_pengumuman_id?: string } | undefined;
    if (byNomor?.paket_pengumuman_id) {
        await naikkanDilihat(knex, String(byNomor.paket_pengumuman_id));
        return;
    }
    if (!hasKode) return;
    const byKode = (await knex('paket_pengumuman as pg')
        .join('paket as p', 'p.paket_id', 'pg.paket_id')
        .where('p.instansi_id', where.tenantId)
        .where('p.paket_kode', where.kode)
        .first('pg.paket_pengumuman_id')) as { paket_pengumuman_id?: string } | undefined;
    if (byKode?.paket_pengumuman_id) await naikkanDilihat(knex, String(byKode.paket_pengumuman_id));
}

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['paket_pengumuman', 'paket_dokumen', 'paket_tahap']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(PENGUMUMAN_MSG.NOT_AVAILABLE);
        }
    }
}

/** Hanya panitia (bukan penyedia) yang boleh memakai fitur ini. */
async function assertStaff(knex: Knex, ctx: PgCtx): Promise<void> {
    if (await isVendorActor(knex, ctx.userId)) {
        throw errValidate(PENGUMUMAN_MSG.STAFF_ONLY);
    }
}

/** Muat tahap pengumuman milik tenant (galat bila bukan tahap pengumuman). */
async function loadTahap(knex: Knex, tenantId: string, paketTahapId: string): Promise<TahapRow> {
    const row = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 't.tahap_kode': 'pengumuman' })
        .first('pt.paket_tahap_id', 'pt.paket_id', 'pt.paket_tahap_status', 'pt.paket_tahap_selesai')) as TahapRow | undefined;
    if (!row) {
        throw errValidate(PENGUMUMAN_MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Operasi tulis hanya saat tahap berjalan. */
function assertBerjalan(tahap: TahapRow): void {
    if (tahap.paket_tahap_status !== 'ongoing') {
        throw errValidate(PENGUMUMAN_MSG.BUKAN_BERJALAN);
    }
}

/** Pengumuman milik tahap ini (null bila belum dibuat). */
async function findPengumuman(knex: Knex, tenantId: string, paketTahapId: string): Promise<Record<string, unknown> | null> {
    const row = (await knex('paket_pengumuman').where({ paket_tahap_id: paketTahapId }).first()) as Record<string, unknown> | undefined;
    return row ?? null;
}

/** Pengumuman wajib ada (galat ramah bila belum disimpan). */
async function requirePengumuman(knex: Knex, tenantId: string, paketTahapId: string): Promise<Record<string, unknown>> {
    const row = await findPengumuman(knex, tenantId, paketTahapId);
    if (!row) {
        throw errValidate(PENGUMUMAN_MSG.BELUM_ADA);
    }
    return row;
}

/** Persyaratan terpilih paket (untuk pratinjau penyedia). */
async function loadPersyaratan(knex: Knex, paketId: string): Promise<{ nama: string; wajib: boolean; keterangan: string | null }[]> {
    if (!(await knex.schema.hasTable('paket_persyaratan'))) {
        return [];
    }
    return (await knex('paket_persyaratan').where({ paket_id: paketId, dipilih: true }).orderBy('urutan', 'asc').select('nama', 'wajib', 'keterangan')) as { nama: string; wajib: boolean; keterangan: string | null }[];
}

/** Dokumen paket dari form (bukan lampiran pengumuman) yang boleh dilihat penyedia. */
async function loadDokumenPaket(knex: Knex, paketId: string): Promise<Record<string, unknown>[]> {
    return (await knex('paket_dokumen')
        .where({ paket_id: paketId })
        .whereNull('paket_pengumuman_id')
        .where((b) => {
            void b.where('paket_dokumen_publik', true).orWhere('paket_dokumen_rahasia', false);
        })
        .whereNot('paket_dokumen_jenis', 'hps')
        .orderBy('created_at', 'asc')
        .select('paket_dokumen_id', 'paket_dokumen_jenis', 'paket_dokumen_label', 'paket_dokumen_nama', 'paket_dokumen_url', 'paket_dokumen_publik')) as Record<string, unknown>[];
}

/** Lampiran milik satu pengumuman. */
async function loadLampiran(knex: Knex, pengumumanId: string): Promise<Record<string, unknown>[]> {
    return (await knex('paket_dokumen')
        .where({ paket_pengumuman_id: pengumumanId })
        .orderBy('created_at', 'asc')
        .select('paket_dokumen_id', 'paket_dokumen_nama', 'paket_dokumen_url', 'created_at')) as Record<string, unknown>[];
}

/** Bentuk ringkas pengumuman untuk UI (kunci tanpa prefiks tabel). */
function toView(p: Record<string, unknown>): Record<string, unknown> {
    return {
        paket_pengumuman_id: p.paket_pengumuman_id,
        nomor: p.pengumuman_nomor,
        judul: p.pengumuman_judul,
        uraian: p.pengumuman_uraian,
        mulai: p.pengumuman_mulai,
        batas_akhir: p.pengumuman_batas_akhir,
        kontak_nama: p.pengumuman_kontak_nama,
        kontak_email: p.pengumuman_kontak_email,
        kontak_telp: p.pengumuman_kontak_telp,
        status: p.pengumuman_status,
        revisi: p.pengumuman_revisi,
        diterbitkan_pada: p.pengumuman_diterbitkan_pada,
        ditarik_pada: p.pengumuman_ditarik_pada,
        ditarik_alasan: p.pengumuman_ditarik_alasan,
        pendaftaran_mulai: p.pendaftaran_mulai ?? null,
        pendaftaran_batas_akhir: p.pendaftaran_batas_akhir ?? null,
    };
}

/** Saklar publikasi dan kode metode paket. Kolom baru opsional sampai skrip 488 jalan. */
async function loadPublikasiPaket(knex: Knex, paketId: string): Promise<{ metodeKode: string; pakai: boolean }> {
    const has = await knex.schema.hasColumn('paket', 'pakai_publikasi');
    const row = (await knex('paket as p')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .where('p.paket_id', paketId)
        .first('m.metode_kode', ...(has ? (['p.pakai_publikasi'] as const) : []))) as
        | { metode_kode?: string; pakai_publikasi?: boolean }
        | undefined;
    const metodeKode = String(row?.metode_kode ?? '');
    return { metodeKode, pakai: has ? row?.pakai_publikasi === true : metodeKode === 'tender' };
}

/** Tampilan pengumuman: data, isian awal, kelengkapan, persyaratan, dokumen, lampiran, hak aksi, pratinjau penyedia. */
export async function pengumumanGet(knex: Knex, ctx: PgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PENGUMUMAN_MSG.REQUIRED));
    const paket = (await knex('paket as p')
        .leftJoin('paket_detail as pd', 'pd.paket_id', 'p.paket_id')
        .where({ 'p.paket_id': tahap.paket_id })
        .first('p.paket_judul', 'p.paket_deskripsi', 'p.paket_status', 'pd.paket_tanggal_mulai')) as Record<string, unknown>;
    const p = await findPengumuman(knex, tenantId, tahap.paket_tahap_id);
    const persyaratan = await loadPersyaratan(knex, tahap.paket_id);
    const dokumen = await loadDokumenPaket(knex, tahap.paket_id);
    const lampiran = p ? await loadLampiran(knex, String(p.paket_pengumuman_id)) : [];
    const status = p ? String(p.pengumuman_status) : 'draf';
    const kel = cekKelengkapan({
        judul: p?.pengumuman_judul,
        uraian: p?.pengumuman_uraian,
        mulai: p?.pengumuman_mulai,
        batas_akhir: p?.pengumuman_batas_akhir,
        jumlah_persyaratan: persyaratan.length,
        jumlah_dokumen_publik: dokumen.length + lampiran.length,
    });
    const persen = persenKelengkapan({
        judul: p?.pengumuman_judul,
        uraian: p?.pengumuman_uraian,
        mulai: p?.pengumuman_mulai,
        batas_akhir: p?.pengumuman_batas_akhir,
        jumlah_persyaratan: persyaratan.length,
        jumlah_dokumen_publik: dokumen.length + lampiran.length,
        kontak: p?.pengumuman_kontak_nama ?? p?.pengumuman_kontak_email ?? p?.pengumuman_kontak_telp,
    });
    const berjalan = tahap.paket_tahap_status === 'ongoing';
    const publikasi = await loadPublikasiPaket(knex, tahap.paket_id);
    const bolehTerbit = pakaiPublikasiEfektif(publikasi.metodeKode, publikasi.pakai);
    return {
        tahap_status: tahap.paket_tahap_status,
        paket: { judul: paket.paket_judul, status: paket.paket_status },
        pengumuman: p ? toView(p) : null,
        isian_awal: {
            judul: paket.paket_judul ?? null,
            uraian: paket.paket_deskripsi ?? null,
            mulai: paket.paket_tanggal_mulai ?? null,
            batas_akhir: tahap.paket_tahap_selesai ?? null,
        },
        kelengkapan: { ...kel, persen },
        persyaratan,
        dokumen,
        lampiran,
        bisa: {
            ubah: berjalan && bisaDiubah(status),
            terbitkan: berjalan && bolehTerbit && p !== null && bisaDiterbitkan(status) && kel.wajib.length === 0,
            tarik: berjalan && bisaDitarik(status),
        },
        pratinjau: p
            ? {
                  judul: p.pengumuman_judul,
                  uraian: p.pengumuman_uraian,
                  mulai: p.pengumuman_mulai,
                  batas_akhir: p.pengumuman_batas_akhir,
                  kontak_nama: p.pengumuman_kontak_nama,
                  kontak_email: p.pengumuman_kontak_email,
                  kontak_telp: p.pengumuman_kontak_telp,
                  persyaratan,
                  dokumen: [...dokumen.map((d) => ({ nama: d.paket_dokumen_label || d.paket_dokumen_nama || d.paket_dokumen_jenis, url: d.paket_dokumen_url })), ...lampiran.map((l) => ({ nama: l.paket_dokumen_nama, url: l.paket_dokumen_url }))],
              }
            : null,
    };
}

/** Simpan pengumuman (buat bila belum ada; nomor otomatis per tenant+tahun). Hanya saat draf/ditarik. */
export async function pengumumanSimpan(knex: Knex, ctx: PgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PENGUMUMAN_MSG.REQUIRED));
    assertBerjalan(tahap);
    const values = parsePengumuman(params);
    if (!(await knex.schema.hasColumn('paket_pengumuman', 'pendaftaran_mulai'))) {
        delete values.pendaftaran_mulai;
        delete values.pendaftaran_batas_akhir;
    }
    const before = await findPengumuman(knex, tenantId, tahap.paket_tahap_id);
    if (before && !bisaDiubah(before.pengumuman_status)) {
        throw errValidate(PENGUMUMAN_MSG.TERKUNCI);
    }
    let id = before ? String(before.paket_pengumuman_id) : randomUUID();
    await knex.transaction(async (trx) => {
        const now = trx.fn.now();
        if (before) {
            await trx('paket_pengumuman').where({ paket_pengumuman_id: id }).update({ ...values, updated_by: ctx.userId, updated_at: now });
            return;
        }
        // Urut nomor per tenant+tahun, dikunci agar tidak bentrok saat dibuat bersamaan.
        const tahun = new Date().getFullYear();
        await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`pengumuman:${tenantId}:${String(tahun)}`]);
        const row = (await trx('paket_pengumuman as pg')
            .join('paket as p', 'p.paket_id', 'pg.paket_id')
            .where('p.instansi_id', tenantId)
            .whereRaw('pg.pengumuman_nomor LIKE ?', [`PENG-${String(tahun)}-%`])
            .count({ c: '*' })
            .first()) as { c?: string | number };
        await trx('paket_pengumuman').insert({
            paket_pengumuman_id: id,
            paket_id: tahap.paket_id,
            paket_tahap_id: tahap.paket_tahap_id,
            pengumuman_nomor: formatPengumumanNomor(tahun, Number(row?.c ?? 0) + 1),
            ...values,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    });
    id = String(id);
    await audit(knex, ctx, tenantId, 'paket_pengumuman', id, before ? 'update' : 'insert', before ?? null, values);
    return { result: { ok: true, paket_pengumuman_id: id }, message: 'Pengumuman disimpan.' };
}

/** Terbitkan pengumuman: isian wajib lengkap; terbit ulang setelah ditarik menaikkan revisi. */
export async function pengumumanTerbitkan(knex: Knex, ctx: PgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PENGUMUMAN_MSG.REQUIRED));
    assertBerjalan(tahap);
    const publikasi = await loadPublikasiPaket(knex, tahap.paket_id);
    if (!pakaiPublikasiEfektif(publikasi.metodeKode, publikasi.pakai)) {
        throw errValidate(GATE_MSG.TERBIT_DITOLAK);
    }
    const p = await requirePengumuman(knex, tenantId, tahap.paket_tahap_id);
    if (!bisaDiterbitkan(p.pengumuman_status)) {
        throw errValidate(PENGUMUMAN_MSG.SUDAH_TERBIT);
    }
    const kel = cekKelengkapan({
        judul: p.pengumuman_judul,
        uraian: p.pengumuman_uraian,
        mulai: p.pengumuman_mulai,
        batas_akhir: p.pengumuman_batas_akhir,
        jumlah_persyaratan: 0,
        jumlah_dokumen_publik: 0,
    });
    if (kel.wajib.length > 0) {
        throw errValidate(kel.wajib[0]);
    }
    const id = String(p.paket_pengumuman_id);
    const ulang = String(p.pengumuman_status) === 'ditarik';
    await knex('paket_pengumuman').where({ paket_pengumuman_id: id }).update({
        pengumuman_status: 'diterbitkan',
        pengumuman_revisi: Number(p.pengumuman_revisi ?? 0) + (ulang ? 1 : 0),
        pengumuman_diterbitkan_pada: knex.fn.now(),
        pengumuman_diterbitkan_oleh: ctx.userId,
        pengumuman_ditarik_pada: null,
        pengumuman_ditarik_alasan: null,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    await audit(knex, ctx, tenantId, 'paket_pengumuman', id, 'terbitkan', { pengumuman_status: p.pengumuman_status }, { pengumuman_status: 'diterbitkan' });
    try {
        const paket = (await knex('paket').where({ paket_id: tahap.paket_id }).first('paket_pic_user_id', 'paket_judul')) as { paket_pic_user_id?: string; paket_judul?: string } | undefined;
        await eprocNotify(knex, {
            user_id: String(paket?.paket_pic_user_id ?? ctx.userId),
            jenis: 'info',
            judul: 'Pengumuman diterbitkan',
            pesan: `Pengumuman ${String(p.pengumuman_nomor)} untuk paket "${String(paket?.paket_judul ?? '')}" telah diterbitkan.`.slice(0, 200),
            module_id: 'paket',
            entity_type: 'paket_pengumuman',
            entity_id: id,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
    return { result: { ok: true, paket_pengumuman_id: id }, message: 'Pengumuman diterbitkan.' };
}

/** Tarik pengumuman yang sedang diterbitkan (alasan wajib); setelah itu dapat diubah dan diterbitkan ulang. */
export async function pengumumanTarik(knex: Knex, ctx: PgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PENGUMUMAN_MSG.REQUIRED));
    assertBerjalan(tahap);
    const p = await requirePengumuman(knex, tenantId, tahap.paket_tahap_id);
    if (!bisaDitarik(p.pengumuman_status)) {
        throw errValidate(PENGUMUMAN_MSG.BELUM_TERBIT);
    }
    const alasan = textOpt(params.alasan, 4000);
    if (alasan === null) {
        throw errValidate(PENGUMUMAN_MSG.ALASAN_REQUIRED);
    }
    const id = String(p.paket_pengumuman_id);
    await knex('paket_pengumuman').where({ paket_pengumuman_id: id }).update({
        pengumuman_status: 'ditarik',
        pengumuman_ditarik_pada: knex.fn.now(),
        pengumuman_ditarik_alasan: alasan,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    await audit(knex, ctx, tenantId, 'paket_pengumuman', id, 'tarik', { pengumuman_status: 'diterbitkan' }, { pengumuman_status: 'ditarik', alasan });
    return { result: { ok: true, paket_pengumuman_id: id }, message: 'Pengumuman ditarik.' };
}

/** Unggah lampiran pengumuman (hanya saat draf/ditarik). */
export async function lampiranUpload(knex: Knex, ctx: PgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PENGUMUMAN_MSG.REQUIRED));
    assertBerjalan(tahap);
    const p = await requirePengumuman(knex, tenantId, tahap.paket_tahap_id);
    if (!bisaDiubah(p.pengumuman_status)) {
        throw errValidate(PENGUMUMAN_MSG.TERKUNCI);
    }
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    const nama = textOpt(params.nama, 255) ?? textOpt(params.file_name, 255);
    if (nama === null) {
        throw errValidate(PENGUMUMAN_MSG.LAMPIRAN_NAMA);
    }
    const pid = String(p.paket_pengumuman_id);
    const url = await saveVendorFile(`pengumuman_${pid}`, info.purpose, info.ext, params.file as Buffer);
    const maxVersi = (await knex('paket_dokumen').where({ paket_id: tahap.paket_id, paket_dokumen_jenis: 'lainnya' }).max('paket_dokumen_versi as v').first()) as { v?: number } | undefined;
    const id = randomUUID();
    await knex('paket_dokumen').insert({
        paket_dokumen_id: id,
        paket_id: tahap.paket_id,
        paket_dokumen_jenis: 'lainnya',
        paket_dokumen_versi: Number(maxVersi?.v ?? 0) + 1,
        paket_dokumen_url: url,
        paket_dokumen_nama: nama,
        paket_dokumen_label: 'Lampiran pengumuman',
        paket_dokumen_publik: true,
        paket_dokumen_rahasia: false,
        paket_pengumuman_id: pid,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    });
    await audit(knex, ctx, tenantId, 'paket_pengumuman', pid, 'lampiran_upload', null, { paket_dokumen_id: id, nama });
    return { result: { ok: true, paket_dokumen_id: id, url }, message: 'Lampiran ditambahkan.' };
}

/** Hapus lampiran milik pengumuman ini (dokumen form paket tidak bisa dihapus dari sini). */
export async function lampiranDelete(knex: Knex, ctx: PgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, PENGUMUMAN_MSG.REQUIRED));
    assertBerjalan(tahap);
    const p = await requirePengumuman(knex, tenantId, tahap.paket_tahap_id);
    if (!bisaDiubah(p.pengumuman_status)) {
        throw errValidate(PENGUMUMAN_MSG.TERKUNCI);
    }
    const docId = requireUuid(params.paket_dokumen_id, PENGUMUMAN_MSG.REQUIRED);
    const pid = String(p.paket_pengumuman_id);
    const n = await knex('paket_dokumen').where({ paket_dokumen_id: docId, paket_pengumuman_id: pid }).del();
    if (n === 0) {
        throw errValidate(PENGUMUMAN_MSG.LAMPIRAN_NOT_FOUND);
    }
    await audit(knex, ctx, tenantId, 'paket_pengumuman', pid, 'lampiran_delete', { paket_dokumen_id: docId }, null);
    return { result: { ok: true }, message: 'Lampiran dihapus.' };
}
