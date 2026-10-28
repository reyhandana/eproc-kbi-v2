import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    KUAL_MSG,
    MAX_DOKUMEN_PER_VENDOR,
    awalanNomor,
    canKeputusanKualifikasi,
    canNilaiKualifikasi,
    canSetupKualifikasi,
    canUnggahDokumenKual,
    cekSyaratTutup,
    foldKualCounts,
    formatKualifikasiNomor,
    hitungKeputusan,
    hitungSkor,
    parseKeputusanKual,
    parseKualFilter,
    parseNilai,
    parsePassingGrade,
    parseSkorOpsional,
    parseStatusKual,
    parseWaktuKual,
    passingGradeFromConfig,
    resolveKualSort,
    validateRentang,
    type KualifikasiKode,
} from './eprocKualifikasiHelpers.js';
import { optText } from './eprocAanwijzingHelpers.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import {
    auditSafe as audit,
    isVendorActor,
    notifyPaketPic,
    notifyVendorUser,
    ownVendorId,
    requireUuid,
    tenantOf,
    urlInVendorFolder,
    TAHAP_MSG,
    type TahapCtx,
} from './eprocTahapContext.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import { saveVendorFile, validateVendorUpload } from './vendorFileStorage.js';

/** Context dispatcher modul kualifikasi (subset FwDispatchCtx). */
export type KualCtx = TahapCtx;

/** Pintu masuk modul: tidak ada data selain izin akses. */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['kualifikasi', 'kualifikasi_peserta', 'kualifikasi_nilai', 'kualifikasi_dokumen', 'paket_tahap']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(KUAL_MSG.NOT_AVAILABLE);
        }
    }
}

/** Hanya panitia (bukan penyedia) yang boleh memakai fitur ini. */
async function assertStaff(knex: Knex, ctx: KualCtx): Promise<void> {
    if (await isVendorActor(knex, ctx.userId)) {
        throw errValidate(KUAL_MSG.STAFF_ONLY);
    }
}

/** module_id UI daftar kualifikasi (satu modul untuk semua kode/legacy). */
function kualifikasiModuleId(_kode?: KualifikasiKode): string {
    return 'stage-kualifikasi';
}
/** Notifikasi non-kritis ke penyedia; tautan membuka modul sesuai kode tahap. */
async function notifyVendor(knex: Knex, kode: KualifikasiKode, vendorId: string, judul: string, pesan: string, entityId: string): Promise<void> {
    await notifyVendorUser(knex, { vendorId, moduleId: kualifikasiModuleId(kode), entityType: 'kualifikasi', entityId, judul, pesan });
}

/** Tahap kualifikasi (menurut kode) milik tenant beserta ringkas paket. */
async function loadTahap(knex: Knex, tenantId: string, paketTahapId: string, kode: KualifikasiKode) {
    const row = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId, 't.tahap_kode': kode })
        .first('pt.paket_tahap_id', 'pt.paket_id', 'pt.paket_tahap_status', 't.tahap_id', 'p.paket_judul', 'p.paket_kode', 'p.paket_status', 'p.tahun_anggaran')) as
        | { paket_tahap_id: string; paket_id: string; paket_tahap_status: string; tahap_id: string; paket_judul: string; paket_kode: string; paket_status: string; tahun_anggaran: number | null }
        | undefined;
    if (!row) {
        throw errValidate(KUAL_MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Ringkas paket untuk header detail. */
function paketOf(t: { paket_id: string; paket_judul: string; paket_kode: string; paket_status: string }) {
    return { paket_id: t.paket_id, paket_judul: t.paket_judul ?? '', paket_kode: t.paket_kode ?? '', paket_status: t.paket_status ?? '' };
}

/** Pengaturan kualifikasi satu paket-tahap (null bila belum dibuat). */
async function loadKual(knex: Knex, tenantId: string, paketTahapId: string): Promise<Record<string, unknown> | null> {
    return ((await knex('kualifikasi').where({ paket_tahap_id: paketTahapId, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined) ?? null;
}

/** Pengaturan harus ada dan belum selesai (galat ramah bila tidak). */
function assertBisaDinilai(kual: Record<string, unknown> | null): Record<string, unknown> {
    if (!kual) {
        throw errValidate(KUAL_MSG.NOT_SETUP);
    }
    if (!canNilaiKualifikasi(kual.kualifikasi_status)) {
        throw errValidate(KUAL_MSG.SELESAI);
    }
    return kual;
}

/** Ambang lulus bawaan dari konfigurasi tenant. */
async function defaultGrade(knex: Knex, tenantId: string, kode: KualifikasiKode): Promise<number> {
    if (!(await knex.schema.hasTable('tenant_config'))) {
        return passingGradeFromConfig(null, kode);
    }
    const row = (await knex('tenant_config').where({ tenant_id: tenantId }).first('tenant_config_json')) as { tenant_config_json?: unknown } | undefined;
    const raw = row?.tenant_config_json;
    let cfg: Record<string, unknown> | null = null;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        cfg = raw as Record<string, unknown>;
    } else if (typeof raw === 'string' && raw.trim() !== '') {
        try {
            cfg = JSON.parse(raw) as Record<string, unknown>;
        } catch {
            cfg = null;
        }
    }
    return passingGradeFromConfig(cfg, kode);
}

/** Kriteria penilaian tahap ini (dikelola di master tahap). */
async function loadKriteria(knex: Knex, tenantId: string, tahapId: string) {
    return (await knex(MD_TABLE.kriteriaEvaluasi)
        .where({ tenant_id: tenantId, tahap_id: tahapId })
        .orderBy('created_at', 'asc')
        .select('kriteria_evaluasi_id', 'kriteria_nama', 'kriteria_bobot', 'kriteria_kategori')) as { kriteria_evaluasi_id: string; kriteria_nama: string; kriteria_bobot: string | number | null; kriteria_kategori: string | null }[];
}

/** Id penyedia peserta paket: undangan/apply (`tender_undangan`, sama dengan gerbang penyedia) ∪ yang sudah punya baris penilaian. */
async function loadPesertaIds(knex: Knex, tenantId: string, paketId: string, kualifikasiId: string | null): Promise<Set<string>> {
    const ids = new Set<string>();
    for (const r of (await knex('tender_undangan').where({ paket_id: paketId, tenant_id: tenantId }).pluck('vendor_id')) as string[]) ids.add(String(r));
    if (kualifikasiId) {
        for (const r of (await knex('kualifikasi_peserta').where({ kualifikasi_id: kualifikasiId }).pluck('vendor_id')) as string[]) ids.add(String(r));
    }
    return ids;
}

/** Penyedia wajib terdaftar pada paket (undangan/apply) untuk membuka tahap. */
async function assertIkut(knex: Knex, tenantId: string, paketId: string, vendorId: string): Promise<void> {
    const ikut = await knex('tender_undangan').where({ paket_id: paketId, vendor_id: vendorId, tenant_id: tenantId }).first('vendor_id');
    if (!ikut) {
        throw errValidate(TAHAP_MSG.BUKAN_PESERTA);
    }
}

/** vendor_id penyedia pemanggil (galat bila akun belum terhubung ke penyedia). */
async function requireOwnVendor(knex: Knex, ctx: KualCtx): Promise<string> {
    const own = await ownVendorId(knex, ctx.userId);
    if (!own) {
        throw errValidate(KUAL_MSG.OWN_ONLY);
    }
    return own;
}

/** Baris peserta (dibuat bila belum ada) untuk satu penyedia pada pengaturan ini. */
async function ensurePeserta(knex: Knex, ctx: KualCtx, tenantId: string, kualifikasiId: string, vendorId: string): Promise<Record<string, unknown>> {
    const found = (await knex('kualifikasi_peserta').where({ kualifikasi_id: kualifikasiId, vendor_id: vendorId }).first()) as Record<string, unknown> | undefined;
    if (found) {
        return found;
    }
    const id = randomUUID();
    await knex('kualifikasi_peserta').insert({ kualifikasi_peserta_id: id, tenant_id: tenantId, kualifikasi_id: kualifikasiId, vendor_id: vendorId, created_by: ctx.userId, updated_by: ctx.userId });
    return (await knex('kualifikasi_peserta').where({ kualifikasi_peserta_id: id }).first()) as Record<string, unknown>;
}

/**
 * Daftar kualifikasi per paket (baris = satu tahap menurut kode).
 * Staf melihat semua paket diumumkan; penyedia hanya paket yang diikuti dan sudah diatur (tanpa hitungan pesaing).
 */
export async function kualifikasiList(knex: Knex, ctx: KualCtx, params: Record<string, unknown>, kode: KualifikasiKode) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params, 20);
    const keyword = String(params.keyword ?? '').trim();
    const status = parseKualFilter(params.status);
    const tahun = Number(params.tahun) || 0;
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const ownId = vendorActor ? await requireOwnVendor(knex, ctx) : null;

    /** Query dasar tanpa filter status (dipakai daftar + ringkasan). */
    const base = () => {
        let q = knex('paket_tahap as pt')
            .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
            .join('paket as p', 'p.paket_id', 'pt.paket_id')
            .leftJoin('kualifikasi as k', 'k.paket_tahap_id', 'pt.paket_tahap_id')
            .where('pt.tenant_id', tenantId)
            .where('t.tahap_kode', kode)
            .whereNotIn('p.paket_status', ['draft', 'dibatalkan']);
        if (tahun > 0) q = q.where('p.tahun_anggaran', tahun);
        if (vendorActor) {
            // Pengaturan 'draft' belum dibuka ke penyedia (ambang lulus dan catatan internal masih tertutup).
            q = q.whereNotNull('k.kualifikasi_id').whereNot('k.kualifikasi_status', 'draft').whereIn('p.paket_id', knex('tender_undangan').where({ vendor_id: ownId, tenant_id: tenantId }).select('paket_id'));
        }
        return applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode', 'k.kualifikasi_nomor']);
    };
    const withStatus = <T extends Knex.QueryBuilder>(q: T): T => (status === '' ? q : status === 'belum' ? (q.whereNull('k.kualifikasi_id') as T) : (q.where('k.kualifikasi_status', status) as T));

    const totalRow = (await withStatus(base()).count({ c: '*' }).first()) as { c?: string | number } | undefined;
    const total = Number(totalRow?.c ?? 0);
    const sort = resolveKualSort(params.sort_field, params.sort_order);
    let q = withStatus(base()).select(
        'pt.paket_tahap_id',
        'pt.paket_tahap_status',
        'p.paket_id',
        'p.paket_kode',
        'p.paket_judul',
        'p.paket_status',
        'p.tahun_anggaran',
        'k.kualifikasi_id',
        'k.kualifikasi_nomor',
        'k.kualifikasi_passing_grade',
        'k.kualifikasi_mulai',
        'k.kualifikasi_selesai',
        'k.kualifikasi_status',
        knex.raw('(SELECT COUNT(*)::int FROM tender_undangan tu WHERE tu.paket_id = p.paket_id AND tu.tenant_id = pt.tenant_id) AS jumlah_peserta'),
        knex.raw("(SELECT COUNT(*)::int FROM kualifikasi_peserta kp WHERE kp.kualifikasi_id = k.kualifikasi_id AND kp.kualifikasi_peserta_hasil = 'lolos') AS jumlah_lolos"),
        knex.raw("(SELECT COUNT(*)::int FROM kualifikasi_peserta kp WHERE kp.kualifikasi_id = k.kualifikasi_id AND kp.kualifikasi_peserta_hasil = 'gugur') AS jumlah_gugur"),
        knex.raw("(SELECT COUNT(*)::int FROM kualifikasi_peserta kp WHERE kp.kualifikasi_id = k.kualifikasi_id AND kp.kualifikasi_peserta_hasil = 'menunggu') AS jumlah_menunggu"),
        knex.raw('(SELECT kp.kualifikasi_peserta_hasil FROM kualifikasi_peserta kp WHERE kp.kualifikasi_id = k.kualifikasi_id AND kp.vendor_id = ?::uuid) AS saya_hasil', [ownId]),
    );
    q = sort ? q.orderBy(sort.column, sort.dir) : q.orderByRaw('k.kualifikasi_mulai DESC NULLS LAST, p.created_at DESC');
    const rawRows = (await q.limit(limit).offset(offset)) as Record<string, unknown>[];
    // Penyedia: hitungan penyedia lain tidak dikirim; hasil hanya miliknya dan hanya bila sudah diputuskan.
    const rows = vendorActor
        ? rawRows.map((r) => ({ ...r, jumlah_peserta: 0, jumlah_lolos: 0, jumlah_gugur: 0, jumlah_menunggu: 0, saya_hasil: r.saya_hasil === 'menunggu' ? null : (r.saya_hasil ?? null) }))
        : rawRows.map((r) => ({ ...r, jumlah_menunggu: r.kualifikasi_id ? Math.max(0, Number(r.jumlah_peserta) - Number(r.jumlah_lolos) - Number(r.jumlah_gugur)) : 0 }));

    const grouped = (await base().select(knex.raw("COALESCE(k.kualifikasi_status, 'belum') AS st"), knex.raw('COUNT(*)::int AS c')).groupByRaw("COALESCE(k.kualifikasi_status, 'belum')")) as { st: string; c: number }[];
    const sums = vendorActor
        ? null
        : ((await knex('kualifikasi_peserta as kp')
              .whereIn('kp.kualifikasi_id', base().select('k.kualifikasi_id'))
              .select(knex.raw("COUNT(*) FILTER (WHERE kp.kualifikasi_peserta_hasil = 'lolos')::int AS lolos"), knex.raw("COUNT(*) FILTER (WHERE kp.kualifikasi_peserta_hasil = 'gugur')::int AS gugur"))
              .first()) as { lolos?: number; gugur?: number } | undefined);
    const tahunRows = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where('pt.tenant_id', tenantId)
        .where('t.tahap_kode', kode)
        .whereNotNull('p.tahun_anggaran')
        .distinct('p.tahun_anggaran')
        .orderBy('p.tahun_anggaran', 'desc')) as { tahun_anggaran: number }[];

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: foldKualCounts(grouped.map((g) => ({ status: g.st === 'belum' ? null : g.st, c: g.c }))),
            total_lolos: Number(sums?.lolos ?? 0),
            total_gugur: Number(sums?.gugur ?? 0),
            tahun_options: tahunRows.map((r) => Number(r.tahun_anggaran)),
            peran: vendorActor ? 'penyedia' : 'panitia',
        },
    };
}

/** Detail kualifikasi satu paket-tahap. Staf: pengaturan, kriteria, seluruh peserta + nilai + dokumen. Penyedia: hasil dan dokumen sendiri. */
export async function kualifikasiGet(knex: Knex, ctx: KualCtx, params: Record<string, unknown>, kode: KualifikasiKode) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, KUAL_MSG.REQUIRED_FIELD), kode);
    const paket = paketOf(tahap);
    const kualAsli = await loadKual(knex, tenantId, tahap.paket_tahap_id);
    const vendorView = await isVendorActor(knex, ctx.userId);
    // Penyedia tidak melihat pengaturan yang masih 'draft'.
    const kual = vendorView && kualAsli?.kualifikasi_status === 'draft' ? null : kualAsli;

    if (vendorView) {
        const own = await requireOwnVendor(knex, ctx);
        await assertIkut(knex, tenantId, tahap.paket_id, own);
        const saya = kual ? (((await knex('kualifikasi_peserta').where({ kualifikasi_id: kual.kualifikasi_id, vendor_id: own }).first()) as Record<string, unknown> | undefined) ?? null) : null;
        const diputuskan = saya !== null && saya.kualifikasi_peserta_hasil !== 'menunggu';
        const dokumen = kual
            ? await knex('kualifikasi_dokumen').where({ kualifikasi_id: kual.kualifikasi_id, vendor_id: own }).orderBy('created_at', 'asc').select('kualifikasi_dokumen_id', 'kualifikasi_dokumen_jenis as jenis', 'kualifikasi_dokumen_nama as nama', 'kualifikasi_dokumen_url as url', 'created_at')
            : [];
        return {
            peran: 'penyedia',
            paket,
            tahap_status: tahap.paket_tahap_status,
            kualifikasi: kual
                ? { kualifikasi_nomor: kual.kualifikasi_nomor, kualifikasi_passing_grade: kual.kualifikasi_passing_grade, kualifikasi_mulai: kual.kualifikasi_mulai, kualifikasi_selesai: kual.kualifikasi_selesai, kualifikasi_status: kual.kualifikasi_status, kualifikasi_catatan: kual.kualifikasi_catatan }
                : null,
            // Hasil hanya terlihat setelah panitia memutuskan; skor/alasan hanya milik sendiri.
            saya: diputuskan && saya ? { hasil: saya.kualifikasi_peserta_hasil, skor: saya.kualifikasi_peserta_skor, alasan: saya.kualifikasi_peserta_alasan, diputuskan_pada: saya.kualifikasi_peserta_diputuskan_pada } : null,
            dokumen,
            bisa_unggah: kual !== null && canUnggahDokumenKual(kual.kualifikasi_status) && !diputuskan,
        };
    }

    const kriteria = await loadKriteria(knex, tenantId, tahap.tahap_id);
    const ids = [...(await loadPesertaIds(knex, tenantId, tahap.paket_id, kual ? String(kual.kualifikasi_id) : null))];
    const vendors = ids.length
        ? ((await knex('vendor as v').leftJoin('vendor_detail as vd', 'vd.vendor_id', 'v.vendor_id').whereIn('v.vendor_id', ids).where('v.tenant_id', tenantId).orderBy('v.vendor_nama', 'asc').select('v.vendor_id', 'v.vendor_nama', 'v.vendor_alamat', 'vd.vendor_nib')) as Record<string, unknown>[])
        : [];
    const pesertaRows = kual ? ((await knex('kualifikasi_peserta').where({ kualifikasi_id: kual.kualifikasi_id })) as Record<string, unknown>[]) : [];
    const byVendor = new Map(pesertaRows.map((p) => [String(p.vendor_id), p]));
    const nilaiRows = pesertaRows.length ? ((await knex('kualifikasi_nilai').whereIn('kualifikasi_peserta_id', pesertaRows.map((p) => String(p.kualifikasi_peserta_id)))) as Record<string, unknown>[]) : [];
    const dokumenRows = kual ? ((await knex('kualifikasi_dokumen').where({ kualifikasi_id: kual.kualifikasi_id }).orderBy('created_at', 'asc').select('kualifikasi_dokumen_id', 'vendor_id', 'kualifikasi_dokumen_jenis as jenis', 'kualifikasi_dokumen_nama as nama', 'kualifikasi_dokumen_url as url', 'created_at')) as Record<string, unknown>[]) : [];
    const peserta = vendors.map((v) => {
        const p = byVendor.get(String(v.vendor_id));
        return {
            ...v,
            kualifikasi_peserta_id: p?.kualifikasi_peserta_id ?? null,
            skor: p?.kualifikasi_peserta_skor ?? null,
            hasil: p?.kualifikasi_peserta_hasil ?? 'menunggu',
            alasan: p?.kualifikasi_peserta_alasan ?? null,
            catatan: p?.kualifikasi_peserta_catatan ?? null,
            nilai: nilaiRows.filter((n) => p && n.kualifikasi_peserta_id === p.kualifikasi_peserta_id).map((n) => ({ kriteria_evaluasi_id: n.kriteria_evaluasi_id, nilai: n.kualifikasi_nilai_angka, catatan: n.kualifikasi_nilai_catatan })),
            dokumen: dokumenRows.filter((d) => String(d.vendor_id) === String(v.vendor_id)),
        };
    });
    return {
        peran: 'panitia',
        paket,
        tahap_status: tahap.paket_tahap_status,
        kualifikasi: kual,
        passing_grade_default: await defaultGrade(knex, tenantId, kode),
        kriteria,
        peserta,
        bisa_atur: canSetupKualifikasi(paket.paket_status, kual?.kualifikasi_status),
        bisa_nilai: kual !== null && canNilaiKualifikasi(kual.kualifikasi_status),
    };
}

/** Buat/ubah pengaturan (1:1 per paket-tahap): ambang lulus, jadwal, catatan, status; nomor otomatis saat dibuat. */
export async function kualifikasiUpsert(knex: Knex, ctx: KualCtx, params: Record<string, unknown>, kode: KualifikasiKode) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, KUAL_MSG.REQUIRED_FIELD), kode);
    const existing = await loadKual(knex, tenantId, tahap.paket_tahap_id);
    if (!canSetupKualifikasi(tahap.paket_status, existing?.kualifikasi_status)) {
        throw errValidate(existing ? KUAL_MSG.SELESAI : KUAL_MSG.NOT_SETUP);
    }
    // Field yang tidak dikirim dipertahankan dari data lama (bukan dikosongkan / diturunkan ke draft).
    const dikirim = (k: string) => Object.prototype.hasOwnProperty.call(params, k);
    const mulai = dikirim('kualifikasi_mulai') ? parseWaktuKual(params.kualifikasi_mulai) : ((existing?.kualifikasi_mulai as Date | null | undefined) ?? null);
    const selesai = dikirim('kualifikasi_selesai') ? parseWaktuKual(params.kualifikasi_selesai) : ((existing?.kualifikasi_selesai as Date | null | undefined) ?? null);
    validateRentang(mulai ? new Date(mulai) : null, selesai ? new Date(selesai) : null);
    const status = dikirim('kualifikasi_status') ? parseStatusKual(params.kualifikasi_status) : parseStatusKual(existing?.kualifikasi_status);
    const values = {
        kualifikasi_passing_grade: parsePassingGrade(params.kualifikasi_passing_grade, existing ? Number(existing.kualifikasi_passing_grade) : await defaultGrade(knex, tenantId, kode)),
        kualifikasi_mulai: mulai,
        kualifikasi_selesai: selesai,
        kualifikasi_catatan: dikirim('kualifikasi_catatan') ? optText(params.kualifikasi_catatan) : ((existing?.kualifikasi_catatan as string | null | undefined) ?? null),
        kualifikasi_status: status,
    };
    // Menutup penilaian (selesai) hanya bila semua penyedia sudah diputuskan.
    if (status === 'selesai') {
        const id = existing ? String(existing.kualifikasi_id) : '';
        const hit = id ? await hitunganPeserta(knex, tenantId, tahap.paket_id, id) : { total: 0, menunggu: 0 };
        const cek = cekSyaratTutup(hit);
        if (!cek.ok) {
            throw errValidate(cek.reasons.join('; '));
        }
    }
    const now = knex.fn.now();
    if (existing) {
        const id = String(existing.kualifikasi_id);
        await knex('kualifikasi').where({ kualifikasi_id: id }).update({ ...values, updated_by: ctx.userId, updated_at: now });
        await audit(knex, ctx, tenantId, 'kualifikasi', id, 'update', existing, values);
        return { result: { ok: true, kualifikasi_id: id }, message: 'Pengaturan kualifikasi diperbarui.' };
    }
    const id = randomUUID();
    try {
        await knex.transaction(async (trx) => {
        // Urut nomor per tenant+tahun+kode, dikunci agar tidak bentrok saat dibuat bersamaan.
        const tahun = Number(tahap.tahun_anggaran) || new Date().getFullYear();
        await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`${kode}:${tenantId}:${String(tahun)}`]);
        // Urutan dari nomor tertinggi (bukan jumlah baris) agar tidak menerbitkan ulang nomor yang pernah dipakai.
        const row = (await trx('kualifikasi').where({ tenant_id: tenantId }).whereRaw('kualifikasi_nomor LIKE ?', [`${awalanNomor(kode, tahun)}%`]).select(trx.raw("COALESCE(MAX(CAST(substring(kualifikasi_nomor FROM '[0-9]+$') AS integer)), 0) AS maks")).first()) as { maks?: string | number };
        await trx('kualifikasi').insert({
            kualifikasi_id: id,
            tenant_id: tenantId,
            paket_tahap_id: tahap.paket_tahap_id,
            kualifikasi_nomor: formatKualifikasiNomor(kode, tahun, Number(row?.maks ?? 0) + 1),
            ...values,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
        });
    } catch (e) {
        // Dua permintaan bersamaan untuk tahap yang sama: yang kedua bentrok di kunci unik paket_tahap_id.
        if ((e as { code?: string }).code === '23505') {
            throw errValidate(KUAL_MSG.SUDAH_ADA);
        }
        throw e;
    }
    await audit(knex, ctx, tenantId, 'kualifikasi', id, 'insert', null, values);
    return { result: { ok: true, kualifikasi_id: id }, message: 'Pengaturan kualifikasi dibuat.' };
}

/** Hitungan keputusan atas SELURUH peserta paket: penyedia tanpa baris penilaian dihitung menunggu. */
async function hitunganPeserta(knex: Knex, tenantId: string, paketId: string, kualifikasiId: string): Promise<{ total: number; menunggu: number }> {
    const ids = [...(await loadPesertaIds(knex, tenantId, paketId, kualifikasiId))];
    const rows = (await knex('kualifikasi_peserta').where({ kualifikasi_id: kualifikasiId }).select('vendor_id', 'kualifikasi_peserta_hasil')) as { vendor_id: string; kualifikasi_peserta_hasil: string }[];
    return hitungKeputusan(ids, new Map(rows.map((r) => [String(r.vendor_id), r.kualifikasi_peserta_hasil])));
}

/** Syarat tutup tahap (dipakai StageModule di `paket`): pengaturan ada, ada yang dinilai, tidak ada yang menunggu. */
export async function cekBisaTutup(knex: Knex, tenantId: string, paketTahapId: string): Promise<{ ok: boolean; reasons: string[] }> {
    if (!(await knex.schema.hasTable('kualifikasi'))) {
        return { ok: true, reasons: [] };
    }
    const kual = await loadKual(knex, tenantId, paketTahapId);
    if (!kual) {
        return { ok: false, reasons: [KUAL_MSG.NOT_SETUP] };
    }
    const paketId = (await knex('paket_tahap').where({ paket_tahap_id: paketTahapId }).first('paket_id')) as { paket_id?: string } | undefined;
    return cekSyaratTutup(await hitunganPeserta(knex, tenantId, String(paketId?.paket_id ?? ''), String(kual.kualifikasi_id)));
}

/** Simpan penilaian satu penyedia: nilai per kriteria (atau skor manual bila tahap belum punya kriteria) lalu hitung skor akhir. */
export async function nilaiSet(knex: Knex, ctx: KualCtx, params: Record<string, unknown>, kode: KualifikasiKode) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, KUAL_MSG.REQUIRED_FIELD), kode);
    const kual = assertBisaDinilai(await loadKual(knex, tenantId, tahap.paket_tahap_id));
    const vendorId = requireUuid(params.vendor_id, KUAL_MSG.REQUIRED_FIELD);
    const peserta = await loadPesertaIds(knex, tenantId, tahap.paket_id, String(kual.kualifikasi_id));
    if (!peserta.has(vendorId)) {
        throw errValidate(KUAL_MSG.PESERTA_NOT_FOUND);
    }
    const kriteria = await loadKriteria(knex, tenantId, tahap.tahap_id);
    const byId = new Map(kriteria.map((k) => [String(k.kriteria_evaluasi_id), k]));
    const input = Array.isArray(params.nilai) ? (params.nilai as Record<string, unknown>[]) : [];
    if (input.length > 200) {
        throw errValidate(KUAL_MSG.NILAI_BANYAK);
    }
    const nilaiBaru = input.map((n) => {
        const kid = String(n.kriteria_evaluasi_id ?? '').trim();
        const k = byId.get(kid);
        if (!k) {
            throw errValidate(KUAL_MSG.NILAI_KRITERIA);
        }
        return { kid, k, angka: parseNilai(n.nilai), catatan: optText(n.catatan) };
    });
    const skorManual = parseSkorOpsional(params.skor);
    if (kriteria.length > 0 && nilaiBaru.length === 0) {
        throw errValidate(KUAL_MSG.NILAI_KOSONG);
    }
    if (kriteria.length === 0 && skorManual === null) {
        throw errValidate(KUAL_MSG.NILAI_KOSONG);
    }

    const row = await ensurePeserta(knex, ctx, tenantId, String(kual.kualifikasi_id), vendorId);
    const pid = String(row.kualifikasi_peserta_id);
    let skor: number | null = null;
    await knex.transaction(async (trx) => {
        if (kriteria.length > 0) {
            for (const n of nilaiBaru) {
                await trx('kualifikasi_nilai')
                    .insert({
                        kualifikasi_nilai_id: randomUUID(),
                        tenant_id: tenantId,
                        kualifikasi_peserta_id: pid,
                        kriteria_evaluasi_id: n.kid,
                        kualifikasi_nilai_kriteria_nama: n.k.kriteria_nama,
                        kualifikasi_nilai_kriteria_bobot: n.k.kriteria_bobot,
                        kualifikasi_nilai_angka: n.angka,
                        kualifikasi_nilai_catatan: n.catatan,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                    })
                    .onConflict(['kualifikasi_peserta_id', 'kriteria_evaluasi_id'])
                    .merge({ kualifikasi_nilai_kriteria_nama: n.k.kriteria_nama, kualifikasi_nilai_kriteria_bobot: n.k.kriteria_bobot, kualifikasi_nilai_angka: n.angka, kualifikasi_nilai_catatan: n.catatan, updated_by: ctx.userId, updated_at: knex.fn.now() });
            }
            // Skor akhir hanya dihitung bila SEMUA kriteria sudah bernilai (hindari skor parsial yang menyesatkan).
            const semua = (await trx('kualifikasi_nilai').where({ kualifikasi_peserta_id: pid }).select('kriteria_evaluasi_id', 'kualifikasi_nilai_angka', 'kualifikasi_nilai_kriteria_bobot')) as { kriteria_evaluasi_id: string | null; kualifikasi_nilai_angka: string; kualifikasi_nilai_kriteria_bobot: string | null }[];
            const terisi = new Set(semua.filter((s) => s.kriteria_evaluasi_id !== null).map((s) => String(s.kriteria_evaluasi_id)));
            skor = kriteria.every((k) => terisi.has(String(k.kriteria_evaluasi_id)))
                ? hitungSkor(
                      semua
                          .filter((s) => s.kriteria_evaluasi_id !== null && byId.has(String(s.kriteria_evaluasi_id)))
                          // Bobot terbaru dari master (bukan snapshot lama) agar skor mengikuti kriteria yang berlaku.
                          .map((s) => ({ nilai: Number(s.kualifikasi_nilai_angka), bobot: byId.get(String(s.kriteria_evaluasi_id))!.kriteria_bobot === null ? null : Number(byId.get(String(s.kriteria_evaluasi_id))!.kriteria_bobot) })),
                  )
                : null;
        } else {
            skor = skorManual;
        }
        // Skor berubah → keputusan lama tidak berlaku lagi (wajib diputuskan ulang).
        const berubah = Number(row.kualifikasi_peserta_skor ?? -1) !== Number(skor ?? -1);
        await trx('kualifikasi_peserta').where({ kualifikasi_peserta_id: pid }).update({
            kualifikasi_peserta_skor: skor,
            kualifikasi_peserta_catatan: optText(params.catatan),
            kualifikasi_peserta_dinilai_oleh: ctx.userId,
            kualifikasi_peserta_dinilai_pada: knex.fn.now(),
            ...(berubah && row.kualifikasi_peserta_hasil !== 'menunggu'
                ? { kualifikasi_peserta_hasil: 'menunggu', kualifikasi_peserta_alasan: null, kualifikasi_peserta_diputuskan_oleh: null, kualifikasi_peserta_diputuskan_pada: null }
                : {}),
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
    });
    await audit(knex, ctx, tenantId, 'kualifikasi_peserta', pid, 'nilai', { skor: row.kualifikasi_peserta_skor }, { skor });
    return { result: { ok: true, kualifikasi_peserta_id: pid, skor }, message: 'Penilaian disimpan.' };
}

/** Putuskan satu penyedia: lolos / gugur / menunggu (batalkan); penyedia diberi tahu. */
export async function keputusanSet(knex: Knex, ctx: KualCtx, params: Record<string, unknown>, kode: KualifikasiKode) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, KUAL_MSG.REQUIRED_FIELD), kode);
    const kual = assertBisaDinilai(await loadKual(knex, tenantId, tahap.paket_tahap_id));
    if (!canKeputusanKualifikasi(kual.kualifikasi_status)) {
        throw errValidate(KUAL_MSG.BELUM_BERJALAN);
    }
    const vendorId = requireUuid(params.vendor_id, KUAL_MSG.REQUIRED_FIELD);
    const peserta = await loadPesertaIds(knex, tenantId, tahap.paket_id, String(kual.kualifikasi_id));
    if (!peserta.has(vendorId)) {
        throw errValidate(KUAL_MSG.PESERTA_NOT_FOUND);
    }
    const row = await ensurePeserta(knex, ctx, tenantId, String(kual.kualifikasi_id), vendorId);
    const skor = row.kualifikasi_peserta_skor === null || row.kualifikasi_peserta_skor === undefined ? null : Number(row.kualifikasi_peserta_skor);
    const k = parseKeputusanKual(params, skor, Number(kual.kualifikasi_passing_grade));
    const pid = String(row.kualifikasi_peserta_id);
    const menunggu = k.hasil === 'menunggu';
    await knex('kualifikasi_peserta').where({ kualifikasi_peserta_id: pid }).update({
        kualifikasi_peserta_hasil: k.hasil,
        kualifikasi_peserta_alasan: k.alasan,
        kualifikasi_peserta_diputuskan_oleh: menunggu ? null : ctx.userId,
        kualifikasi_peserta_diputuskan_pada: menunggu ? null : knex.fn.now(),
        approved_by: menunggu ? null : ctx.userId,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    await audit(knex, ctx, tenantId, 'kualifikasi_peserta', pid, 'keputusan', { hasil: row.kualifikasi_peserta_hasil }, { hasil: k.hasil, alasan: k.alasan, skor });
    if (!menunggu) {
        await notifyVendor(knex, kode, vendorId, 'Hasil kualifikasi', `Anda dinyatakan ${k.hasil === 'lolos' ? 'lolos' : 'tidak lolos'}${k.alasan ? ` — ${k.alasan}` : ''}`, pid);
    }
    return { result: { ok: true, kualifikasi_peserta_id: pid, hasil: k.hasil }, message: 'Keputusan disimpan.' };
}

/** Penyedia mengunggah dokumen kualifikasi ke folder sendiri (hanya saat penilaian berjalan dan belum diputuskan). */
export async function dokumenUpload(knex: Knex, ctx: KualCtx, params: Record<string, unknown>, kode: KualifikasiKode) {
    await assertTables(knex);
    if (!(await isVendorActor(knex, ctx.userId))) {
        throw errValidate(KUAL_MSG.VENDOR_ONLY);
    }
    const tenantId = await tenantOf(knex, ctx, params);
    const own = await requireOwnVendor(knex, ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, KUAL_MSG.REQUIRED_FIELD), kode);
    await assertIkut(knex, tenantId, tahap.paket_id, own);
    const kual = await loadKual(knex, tenantId, tahap.paket_tahap_id);
    if (!kual || !canUnggahDokumenKual(kual.kualifikasi_status)) {
        throw errValidate(KUAL_MSG.BUKAN_MASA);
    }
    const sudah = (await knex('kualifikasi_peserta').where({ kualifikasi_id: kual.kualifikasi_id, vendor_id: own }).first('kualifikasi_peserta_hasil')) as { kualifikasi_peserta_hasil?: string } | undefined;
    if (sudah && sudah.kualifikasi_peserta_hasil !== 'menunggu') {
        throw errValidate(KUAL_MSG.SELESAI);
    }
    const jumlah = (await knex('kualifikasi_dokumen').where({ kualifikasi_id: kual.kualifikasi_id, vendor_id: own }).count({ c: '*' }).first()) as { c?: string | number } | undefined;
    if (Number(jumlah?.c ?? 0) >= MAX_DOKUMEN_PER_VENDOR) {
        throw errValidate(KUAL_MSG.DOKUMEN_BANYAK);
    }
    // Validasi semua isian SEBELUM menulis berkas ke disk (cegah berkas yatim).
    const nama = optText(params.nama, 255) ?? (String(params.file_name ?? '').trim() || null);
    if (!nama) {
        throw errValidate(KUAL_MSG.DOKUMEN_NAMA);
    }
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    const url = await saveVendorFile(own, info.purpose, info.ext, params.file as Buffer);
    if (!urlInVendorFolder(url, own)) {
        throw errValidate(KUAL_MSG.OWN_ONLY);
    }
    const id = randomUUID();
    await knex('kualifikasi_dokumen').insert({
        kualifikasi_dokumen_id: id,
        tenant_id: tenantId,
        kualifikasi_id: kual.kualifikasi_id,
        vendor_id: own,
        kualifikasi_dokumen_jenis: optText(params.jenis, 100),
        kualifikasi_dokumen_nama: nama.slice(0, 255),
        kualifikasi_dokumen_url: url,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    });
    await audit(knex, ctx, tenantId, 'kualifikasi_dokumen', id, 'upload_vendor', null, { vendor_id: own });
    await notifyPaketPic(knex, { paketId: tahap.paket_id, fallbackUserId: ctx.userId, moduleId: kualifikasiModuleId(kode), entityType: 'kualifikasi', entityId: id, judul: 'Dokumen kualifikasi masuk', pesan: 'Ada penyedia yang mengunggah dokumen kualifikasi.' });
    return { result: { ok: true, kualifikasi_dokumen_id: id, url }, message: 'Dokumen kualifikasi ditambahkan.' };
}

/** Hapus dokumen kualifikasi. Penyedia: miliknya selama masih boleh diubah; panitia: dokumen mana pun selama belum selesai. */
export async function dokumenDelete(knex: Knex, ctx: KualCtx, params: Record<string, unknown>, kode: KualifikasiKode) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, KUAL_MSG.REQUIRED_FIELD), kode);
    const kual = assertBisaDinilai(await loadKual(knex, tenantId, tahap.paket_tahap_id));
    const id = requireUuid(params.kualifikasi_dokumen_id, KUAL_MSG.REQUIRED_FIELD);
    const doc = (await knex('kualifikasi_dokumen').where({ kualifikasi_dokumen_id: id, kualifikasi_id: kual.kualifikasi_id, tenant_id: tenantId }).first('vendor_id')) as { vendor_id: string } | undefined;
    if (!doc) {
        throw errValidate(KUAL_MSG.DOKUMEN_NOT_FOUND);
    }
    if (await isVendorActor(knex, ctx.userId)) {
        const own = await requireOwnVendor(knex, ctx);
        if (String(doc.vendor_id) !== own) {
            throw errValidate(KUAL_MSG.DOKUMEN_NOT_FOUND);
        }
        if (!canUnggahDokumenKual(kual.kualifikasi_status)) {
            throw errValidate(KUAL_MSG.BUKAN_MASA);
        }
        const p = (await knex('kualifikasi_peserta').where({ kualifikasi_id: kual.kualifikasi_id, vendor_id: own }).first('kualifikasi_peserta_hasil')) as { kualifikasi_peserta_hasil?: string } | undefined;
        if (p && p.kualifikasi_peserta_hasil !== 'menunggu') {
            throw errValidate(KUAL_MSG.SELESAI);
        }
    }
    await knex('kualifikasi_dokumen').where({ kualifikasi_dokumen_id: id }).del();
    await audit(knex, ctx, tenantId, 'kualifikasi_dokumen', id, 'delete', { vendor_id: doc.vendor_id }, null);
    return { result: { ok: true }, message: 'Dokumen kualifikasi dihapus.' };
}
