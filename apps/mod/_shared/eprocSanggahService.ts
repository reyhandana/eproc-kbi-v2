import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    auditSafe as audit,
    isVendorActor,
    notifyPaketPic,
    notifyVendorUser,
    ownVendorId,
    requireUuid,
    tenantOf,
    TAHAP_MSG,
    type TahapCtx as AanwijzingCtx,
} from './eprocTahapContext.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import {
    SGH_MSG,
    bisaDiubah,
    canAjukanSanggah,
    canCatatSanggah,
    foldMasaCounts,
    hitungStatus,
    parseAlasan,
    parseDokumen,
    parseKeputusan,
    parseMasaStatus,
    pilihJenis,
    resolveMasaSort,
} from './eprocSanggahHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import { saveVendorFile, validateVendorUpload } from './vendorFileStorage.js';

/** Context dispatcher modul (sama dengan modul tahap lain). */
export type SgCtx = AanwijzingCtx;

/** Notifikasi non-kritis ke penyedia; tautan membuka modul masa-sanggah. */
async function notifyVendor(knex: Knex, vendorId: string, judul: string, pesan: string, entityId: string): Promise<void> {
    await notifyVendorUser(knex, { vendorId, moduleId: 'stage-masa-sanggah', entityType: 'sanggah', entityId, judul, pesan });
}

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['sanggah', 'sanggah_dokumen', 'paket_tahap']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(SGH_MSG.NOT_AVAILABLE);
        }
    }
}

/** Hanya panitia (bukan penyedia) yang boleh memakai fitur ini. */
async function assertStaff(knex: Knex, ctx: SgCtx): Promise<void> {
    if (await isVendorActor(knex, ctx.userId)) {
        throw errValidate(SGH_MSG.STAFF_ONLY);
    }
}

/** Tahap masa_sanggah milik tenant beserta status tahap dan ringkas paket. */
async function loadTahap(knex: Knex, tenantId: string, paketTahapId: string) {
    const row = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId, 't.tahap_kode': 'masa_sanggah' })
        .first('pt.paket_tahap_id', 'pt.paket_id', 'pt.paket_tahap_status', 'p.paket_judul', 'p.paket_kode', 'p.paket_status')) as
        | { paket_tahap_id: string; paket_id: string; paket_tahap_status: string; paket_judul: string; paket_kode: string; paket_status: string }
        | undefined;
    if (!row) {
        throw errValidate(SGH_MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Ringkas paket untuk header detail. */
function paketOf(t: { paket_id: string; paket_judul: string; paket_kode: string; paket_status: string }) {
    return { paket_id: t.paket_id, paket_judul: t.paket_judul ?? '', paket_kode: t.paket_kode ?? '', paket_status: t.paket_status ?? '' };
}

/** Penyedia terdaftar pada paket (undangan/apply) — syarat membuka tahap. */
async function assertIkut(knex: Knex, tenantId: string, paketId: string, vendorId: string): Promise<void> {
    const ikut = await knex('tender_undangan').where({ paket_id: paketId, vendor_id: vendorId, tenant_id: tenantId }).first('vendor_id');
    if (!ikut) {
        throw errValidate(TAHAP_MSG.BUKAN_PESERTA);
    }
}

/** vendor_id penyedia pemanggil (galat bila akun belum terhubung ke penyedia). */
async function requireOwnVendor(knex: Knex, ctx: SgCtx): Promise<string> {
    const own = await ownVendorId(knex, ctx.userId);
    if (!own) {
        throw errValidate(SGH_MSG.OWN_ONLY);
    }
    return own;
}

/** Penyedia peserta pengadaan: punya hasil evaluasi atau negosiasi pada paket ini. */
async function adalahPeserta(knex: Knex, tenantId: string, paketId: string, vendorId: string): Promise<boolean> {
    if (await knex.schema.hasTable('evaluasi_hasil')) {
        if (await knex('evaluasi_hasil').where({ paket_id: paketId, tenant_id: tenantId, vendor_id: vendorId }).first('vendor_id')) return true;
    }
    if (await knex.schema.hasTable('negosiasi')) {
        if (await knex('negosiasi').where({ paket_id: paketId, tenant_id: tenantId, vendor_id: vendorId }).first('vendor_id')) return true;
    }
    return false;
}

/** Sanggah milik paket tahap ini (galat bila tidak ada). */
async function loadSanggah(knex: Knex, tenantId: string, paketId: string, sanggahId: string): Promise<Record<string, unknown>> {
    const s = (await knex('sanggah').where({ sanggah_id: sanggahId, paket_id: paketId, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!s) {
        throw errValidate(SGH_MSG.NOT_FOUND);
    }
    return s;
}

/** Peserta pengadaan: hasil evaluasi ∪ negosiasi ∪ yang pernah menyanggah. */
async function loadPeserta(knex: Knex, tenantId: string, paketId: string): Promise<{ vendor_id: string; vendor_nama: string }[]> {
    const ids = new Set<string>();
    if (await knex.schema.hasTable('evaluasi_hasil')) {
        for (const r of (await knex('evaluasi_hasil').where({ paket_id: paketId, tenant_id: tenantId }).pluck('vendor_id')) as string[]) ids.add(r);
    }
    if (await knex.schema.hasTable('negosiasi')) {
        for (const r of (await knex('negosiasi').where({ paket_id: paketId, tenant_id: tenantId }).pluck('vendor_id')) as string[]) ids.add(r);
    }
    for (const r of (await knex('sanggah').where({ paket_id: paketId, tenant_id: tenantId }).pluck('vendor_id')) as string[]) ids.add(r);
    if (ids.size === 0) {
        return [];
    }
    return (await knex('vendor').whereIn('vendor_id', [...ids]).where({ tenant_id: tenantId }).orderBy('vendor_nama', 'asc').select('vendor_id', 'vendor_nama')) as { vendor_id: string; vendor_nama: string }[];
}

/** Daftar tahap masa sanggah lintas paket + hitungan sanggah. Staf: semua paket diumumkan; penyedia: paket yang diikuti (hanya sanggah miliknya). */
export async function sanggahList(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params, 20);
    const keyword = String(params.keyword ?? '').trim();
    const status = parseMasaStatus(params.status);
    const tahun = Number(params.tahun) || 0;
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const ownId = vendorActor ? await requireOwnVendor(knex, ctx) : null;
    /** Kondisi tambahan hitungan sanggah: penyedia hanya miliknya. */
    const vc = vendorActor ? ' AND s.vendor_id = ?' : '';
    const vb = vendorActor ? [ownId] : [];

    /** Query dasar tanpa filter status (dipakai daftar + ringkasan). */
    const base = () => {
        let q = knex('paket_tahap as pt')
            .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
            .join('paket as p', 'p.paket_id', 'pt.paket_id')
            .where('pt.tenant_id', tenantId)
            .where('t.tahap_kode', 'masa_sanggah')
            .whereNotIn('p.paket_status', ['draft', 'dibatalkan']);
        if (tahun > 0) q = q.where('p.tahun_anggaran', tahun);
        if (vendorActor) {
            q = q.whereIn('p.paket_id', knex('tender_undangan').where({ vendor_id: ownId, tenant_id: tenantId }).select('paket_id')).whereNot('pt.paket_tahap_status', 'pending');
        }
        return applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode']);
    };
    const withStatus = <T extends Knex.QueryBuilder>(q: T): T => (status === '' ? q : (q.where('pt.paket_tahap_status', status) as T));

    const totalRow = (await withStatus(base()).count({ c: '*' }).first()) as { c?: string | number } | undefined;
    const total = Number(totalRow?.c ?? 0);
    const sort = resolveMasaSort(params.sort_field, params.sort_order);
    let q = withStatus(base()).select(
        'pt.paket_tahap_id',
        'pt.paket_tahap_status',
        'pt.paket_tahap_dibuka_pada',
        'pt.paket_tahap_ditutup_pada',
        'p.paket_id',
        'p.paket_kode',
        'p.paket_judul',
        'p.paket_status',
        'p.tahun_anggaran',
        knex.raw(`(SELECT COUNT(*)::int FROM sanggah s WHERE s.paket_id = p.paket_id AND s.tenant_id = pt.tenant_id${vc}) AS jumlah_sanggah`, vb),
        knex.raw(`(SELECT COUNT(*)::int FROM sanggah s WHERE s.paket_id = p.paket_id AND s.tenant_id = pt.tenant_id AND s.sanggah_status IN ('diajukan', 'diproses')${vc}) AS jumlah_terbuka`, vb),
    );
    q = sort ? q.orderBy(sort.column, sort.dir) : q.orderByRaw('p.created_at DESC');
    const rows = (await q.limit(limit).offset(offset)) as Record<string, unknown>[];

    const grouped = (await base().groupBy('pt.paket_tahap_status').select('pt.paket_tahap_status as status').count({ c: '*' })) as { status: string; c: string }[];
    let openQ = knex('sanggah as s').where('s.tenant_id', tenantId).whereIn('s.sanggah_status', ['diajukan', 'diproses']).whereIn('s.paket_id', base().select('p.paket_id'));
    if (vendorActor) openQ = openQ.where('s.vendor_id', ownId);
    const openRow = (await openQ.count({ c: '*' }).first()) as { c?: string | number } | undefined;
    const tahunRows = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where('pt.tenant_id', tenantId)
        .where('t.tahap_kode', 'masa_sanggah')
        .whereNotNull('p.tahun_anggaran')
        .distinct('p.tahun_anggaran')
        .orderBy('p.tahun_anggaran', 'desc')) as { tahun_anggaran: number }[];

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: foldMasaCounts(grouped.map((g) => ({ status: g.status, c: g.c }))),
            sanggah_terbuka: Number(openRow?.c ?? 0),
            tahun_options: tahunRows.map((r) => Number(r.tahun_anggaran)),
            peran: vendorActor ? 'penyedia' : 'panitia',
        },
    };
}

/** Detail masa sanggah satu paket. Staf: seluruh sanggah + calon penyedia; penyedia: sanggah miliknya + dokumen + izin ajukan. */
export async function sanggahGet(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SGH_MSG.REQUIRED));
    const paket = paketOf(tahap);
    const masaBerjalan = canCatatSanggah(tahap.paket_tahap_status);

    if (await isVendorActor(knex, ctx.userId)) {
        const own = await requireOwnVendor(knex, ctx);
        await assertIkut(knex, tenantId, tahap.paket_id, own);
        const rows = (await knex('sanggah')
            .where({ paket_id: tahap.paket_id, tenant_id: tenantId, vendor_id: own })
            .orderBy('created_at', 'desc')
            .select('sanggah_id', 'sanggah_alasan', 'sanggah_status', 'sanggah_tindak_lanjut', 'created_at')) as Record<string, unknown>[];
        const sanggah = [];
        for (const r of rows) {
            const dokumen = await knex('sanggah_dokumen')
                .where({ sanggah_id: r.sanggah_id })
                .orderBy('created_at', 'asc')
                .select('sanggah_dokumen_id', 'dokumen_jenis as jenis', 'dokumen_nama as nama', 'dokumen_nomor as nomor', 'dokumen_tanggal as tanggal', 'dokumen_url as url');
            sanggah.push({ id: r.sanggah_id, alasan: r.sanggah_alasan, status: r.sanggah_status, keputusan: r.sanggah_tindak_lanjut, diajukan_pada: r.created_at, bisa_diubah: masaBerjalan && bisaDiubah(r.sanggah_status), dokumen });
        }
        const peserta = await adalahPeserta(knex, tenantId, tahap.paket_id, own);
        const adaAktif = sanggah.some((x) => bisaDiubah(x.status));
        return { peran: 'penyedia', paket, tahap_status: tahap.paket_tahap_status, masa_berjalan: masaBerjalan, adalah_peserta: peserta, sanggah, bisa_ajukan: canAjukanSanggah({ masaBerjalan, peserta, adaAktif }) };
    }

    const rows = (await knex('sanggah as s')
        .join('vendor as v', 'v.vendor_id', 's.vendor_id')
        .leftJoin('vendor_detail as vd', 'vd.vendor_id', 's.vendor_id')
        .where({ 's.paket_id': tahap.paket_id, 's.tenant_id': tenantId })
        .orderBy('s.created_at', 'desc')
        .select(
            's.sanggah_id',
            's.vendor_id',
            'v.vendor_nama',
            'vd.vendor_nib',
            's.sanggah_alasan',
            's.sanggah_status',
            's.sanggah_tindak_lanjut',
            's.created_at',
            knex.raw('(SELECT COUNT(*)::int FROM sanggah_dokumen d WHERE d.sanggah_id = s.sanggah_id) AS jumlah_dokumen'),
        )) as Record<string, unknown>[];
    return {
        peran: 'panitia',
        paket,
        tahap_status: tahap.paket_tahap_status,
        masa_berjalan: masaBerjalan,
        sanggah: rows,
        status_counts: hitungStatus(rows.map((r) => ({ status: String(r.sanggah_status), c: 1 }))),
        peserta: await loadPeserta(knex, tenantId, tahap.paket_id),
    };
}

/** Detail satu sanggah: penyedia (identitas + klasifikasi usaha), alasan, status, dokumen. */
export async function sanggahDetail(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SGH_MSG.REQUIRED));
    const s = await loadSanggah(knex, tenantId, tahap.paket_id, requireUuid(params.sanggah_id, SGH_MSG.REQUIRED));
    const vendor = (await knex('vendor as v')
        .leftJoin('vendor_detail as vd', 'vd.vendor_id', 'v.vendor_id')
        .where({ 'v.vendor_id': s.vendor_id, 'v.tenant_id': tenantId })
        .first('v.vendor_nama', 'v.vendor_alamat', 'v.vendor_npwp', 'v.vendor_email', 'v.vendor_telp', 'v.vendor_kategori', 'v.vendor_klasifikasi_usaha', 'vd.vendor_nib', 'vd.vendor_kbli', 'vd.vendor_bidang_usaha', 'vd.vendor_wilayah_layanan')) as Record<string, unknown> | undefined;
    const dokumen = await knex('sanggah_dokumen')
        .where({ sanggah_id: s.sanggah_id })
        .orderBy('created_at', 'asc')
        .select('sanggah_dokumen_id', 'dokumen_jenis', 'dokumen_nama', 'dokumen_nomor', 'dokumen_tanggal', 'dokumen_url', 'created_at');
    return {
        sanggah: {
            sanggah_id: s.sanggah_id,
            vendor_id: s.vendor_id,
            status: s.sanggah_status,
            alasan: s.sanggah_alasan,
            tindak_lanjut: s.sanggah_tindak_lanjut,
            dibuat_pada: s.created_at,
            diputuskan_pada: s.sanggah_diputuskan_pada,
            terkunci: !bisaDiubah(s.sanggah_status),
        },
        vendor: vendor ?? null,
        dokumen,
        tahap_status: tahap.paket_tahap_status,
    };
}

/** Catat sanggah atas nama penyedia: hanya saat masa sanggah berjalan dan penyedia adalah peserta pengadaan. */
export async function sanggahCatat(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SGH_MSG.REQUIRED));
    if (tahap.paket_tahap_status !== 'ongoing') {
        throw errValidate(SGH_MSG.BUKAN_MASA);
    }
    const vendorId = requireUuid(params.vendor_id, SGH_MSG.REQUIRED);
    const alasan = parseAlasan(params.alasan);
    const peserta = await loadPeserta(knex, tenantId, tahap.paket_id);
    if (!peserta.some((p) => p.vendor_id === vendorId)) {
        throw errValidate(SGH_MSG.VENDOR_BUKAN_PESERTA);
    }
    const id = randomUUID();
    await knex('sanggah').insert({ sanggah_id: id, tenant_id: tenantId, paket_id: tahap.paket_id, vendor_id: vendorId, sanggah_alasan: alasan, sanggah_status: 'diajukan', created_by: ctx.userId, updated_by: ctx.userId });
    await audit(knex, ctx, tenantId, 'sanggah', id, 'catat', null, { vendor_id: vendorId });
    return { result: { ok: true, sanggah_id: id }, message: 'Sanggah dicatat.' };
}

/** Ajukan sanggah oleh penyedia (satu yang aktif per penyedia) selama masa sanggah berjalan. */
export async function sanggahAjukan(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    if (!(await isVendorActor(knex, ctx.userId))) {
        throw errValidate(SGH_MSG.VENDOR_ONLY);
    }
    const tenantId = await tenantOf(knex, ctx, params);
    const own = await requireOwnVendor(knex, ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SGH_MSG.REQUIRED));
    await assertIkut(knex, tenantId, tahap.paket_id, own);
    if (!canCatatSanggah(tahap.paket_tahap_status)) {
        throw errValidate(SGH_MSG.BUKAN_MASA);
    }
    if (!(await adalahPeserta(knex, tenantId, tahap.paket_id, own))) {
        throw errValidate(SGH_MSG.BUKAN_PESERTA);
    }
    const alasan = parseAlasan(params.alasan);
    const aktif = await knex('sanggah').where({ paket_id: tahap.paket_id, tenant_id: tenantId, vendor_id: own }).whereIn('sanggah_status', ['diajukan', 'diproses']).first('sanggah_id');
    if (aktif) {
        throw errValidate(SGH_MSG.SUDAH_ADA);
    }
    const id = randomUUID();
    await knex('sanggah').insert({ sanggah_id: id, tenant_id: tenantId, paket_id: tahap.paket_id, vendor_id: own, sanggah_alasan: alasan, sanggah_status: 'diajukan', created_by: ctx.userId, updated_by: ctx.userId });
    await audit(knex, ctx, tenantId, 'sanggah', id, 'ajukan_vendor', null, { vendor_id: own });
    await notifyPaketPic(knex, { paketId: tahap.paket_id, fallbackUserId: ctx.userId, moduleId: 'stage-masa-sanggah', entityType: 'sanggah', entityId: id, judul: 'Sanggah diajukan', pesan: 'Ada penyedia yang mengajukan sanggah.' });
    return { result: { ok: true, sanggah_id: id }, message: 'Sanggah diajukan.' };
}

/** Sanggah yang boleh disentuh pemanggil: staf = semua pada paket; penyedia = miliknya dan hanya saat masa berjalan. */
async function loadSanggahForActor(knex: Knex, ctx: SgCtx, tenantId: string, tahap: { paket_id: string; paket_tahap_status: string }, sanggahId: string): Promise<Record<string, unknown>> {
    const s = await loadSanggah(knex, tenantId, tahap.paket_id, sanggahId);
    if (await isVendorActor(knex, ctx.userId)) {
        const own = await requireOwnVendor(knex, ctx);
        if (String(s.vendor_id) !== own) {
            throw errValidate(SGH_MSG.NOT_FOUND);
        }
        if (!canCatatSanggah(tahap.paket_tahap_status)) {
            throw errValidate(SGH_MSG.BUKAN_MASA);
        }
    }
    return s;
}

/** Unggah dokumen sanggah (hanya selama belum diputuskan). Penyedia: sanggah miliknya, folder penyimpanan sendiri. */
export async function sanggahDokumenUpload(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SGH_MSG.REQUIRED));
    const s = await loadSanggahForActor(knex, ctx, tenantId, tahap, requireUuid(params.sanggah_id, SGH_MSG.REQUIRED));
    if (!bisaDiubah(s.sanggah_status)) {
        throw errValidate(SGH_MSG.TERKUNCI);
    }
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const data = parseDokumen(params);
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    const url = await saveVendorFile(vendorActor ? String(s.vendor_id) : `sanggah_${String(s.sanggah_id)}`, info.purpose, info.ext, params.file as Buffer);
    const id = randomUUID();
    await knex('sanggah_dokumen').insert({
        sanggah_dokumen_id: id,
        tenant_id: tenantId,
        sanggah_id: s.sanggah_id,
        dokumen_jenis: vendorActor ? pilihJenis(params.jenis) : data.jenis,
        dokumen_nama: data.nama ?? (String(params.file_name ?? '').trim() || null),
        dokumen_nomor: data.nomor,
        dokumen_tanggal: data.tanggal,
        dokumen_url: url,
        created_by: ctx.userId,
    });
    return { result: { ok: true, sanggah_dokumen_id: id, url }, message: 'Dokumen sanggah ditambahkan.' };
}

/** Hapus dokumen sanggah (hanya selama belum diputuskan). Penyedia: dokumen pada sanggah miliknya. */
export async function sanggahDokumenDelete(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SGH_MSG.REQUIRED));
    const id = requireUuid(params.sanggah_dokumen_id, SGH_MSG.REQUIRED);
    const doc = (await knex('sanggah_dokumen').where({ sanggah_dokumen_id: id, tenant_id: tenantId }).first('sanggah_id')) as { sanggah_id: string } | undefined;
    if (!doc) {
        throw errValidate(SGH_MSG.DOKUMEN_NOT_FOUND);
    }
    const s = await loadSanggahForActor(knex, ctx, tenantId, tahap, doc.sanggah_id);
    if (!bisaDiubah(s.sanggah_status)) {
        throw errValidate(SGH_MSG.TERKUNCI);
    }
    await knex('sanggah_dokumen').where({ sanggah_dokumen_id: id }).del();
    return { result: { ok: true }, message: 'Dokumen sanggah dihapus.' };
}

/** Putuskan sanggah: mulai tinjau / diterima / ditolak; opsi batalkan penetapan pemenang saat diterima; penyedia diberi tahu. */
export async function sanggahPutuskan(knex: Knex, ctx: SgCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = await tenantOf(knex, ctx, params);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, SGH_MSG.REQUIRED));
    const s = await loadSanggah(knex, tenantId, tahap.paket_id, requireUuid(params.sanggah_id, SGH_MSG.REQUIRED));
    if (!bisaDiubah(s.sanggah_status)) {
        throw errValidate(SGH_MSG.TERKUNCI);
    }
    const k = parseKeputusan(params);
    const final = k.status !== 'diproses';
    let penetapanDibatalkan = false;
    await knex.transaction(async (trx) => {
        await trx('sanggah').where({ sanggah_id: s.sanggah_id }).update({
            sanggah_status: k.status,
            sanggah_tindak_lanjut: k.tindak_lanjut,
            ...(final ? { sanggah_diputuskan_oleh: ctx.userId, sanggah_diputuskan_pada: knex.fn.now() } : {}),
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
        if (k.batalkan_penetapan && (await trx.schema.hasTable('penetapan'))) {
            const pen = (await trx('penetapan').where({ paket_id: tahap.paket_id, tenant_id: tenantId, penetapan_status: 'ditetapkan' }).first('penetapan_id')) as { penetapan_id: string } | undefined;
            if (pen) {
                if ((await trx.schema.hasTable('contract')) && (await trx('contract').where({ paket_id: tahap.paket_id, tenant_id: tenantId }).whereNot({ contract_status: 'cancelled' }).first('contract_id'))) {
                    throw errValidate(SGH_MSG.SUDAH_ADA_KONTRAK);
                }
                await trx('penetapan').where({ penetapan_id: pen.penetapan_id }).update({
                    penetapan_status: 'dibatalkan',
                    penetapan_batal_alasan: `Sanggah diterima: ${k.tindak_lanjut ?? ''}`.slice(0, 2000),
                    penetapan_batal_oleh: ctx.userId,
                    penetapan_batal_pada: knex.fn.now(),
                    updated_by: ctx.userId,
                    updated_at: knex.fn.now(),
                });
                penetapanDibatalkan = true;
            }
        }
    });
    await audit(knex, ctx, tenantId, 'sanggah', String(s.sanggah_id), 'putuskan', { status: s.sanggah_status }, { status: k.status, penetapan_dibatalkan: penetapanDibatalkan });
    if (final) {
        await notifyVendor(knex, String(s.vendor_id), 'Keputusan sanggah', `Sanggah Anda ${k.status === 'diterima' ? 'diterima' : 'ditolak'}${k.tindak_lanjut ? ` — ${k.tindak_lanjut}` : ''}`, String(s.sanggah_id));
    }
    return { result: { ok: true, sanggah_id: s.sanggah_id, status: k.status, penetapan_dibatalkan: penetapanDibatalkan }, message: final ? 'Keputusan sanggah disimpan.' : 'Sanggah mulai ditinjau.' };
}

/** Pintu masuk modul: tidak ada data selain izin akses. */
export async function dataList(): Promise<unknown[]> {
    return [];
}
