import { resolveActorInstansiId } from './eprocRequestWorkContext.js';
import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import {
    allowedHelpdeskActions,
    applyHelpdeskStatusAction,
    canEditHelpdeskTicket,
    canReplyHelpdesk,
    describeHelpdeskAktivitas,
    formatHelpdeskKode,
    helpdeskAksiLabel,
    helpdeskHtmlHasText,
    helpdeskPlainText,
    helpdeskPlainToHtml,
    helpdeskPrioritasLabel,
    helpdeskStatusLabel,
    helpdeskUuid,
    HELPDESK_MSG,
    HELPDESK_PRIORITAS,
    HELPDESK_STATUSES,
    normalizePrioritas,
    resolveHelpdeskSort,
    statusAfterHelpdeskReply,
    type HelpdeskAksiStatus,
    type HelpdeskAktor,
} from './eprocHelpdeskHelpers.js';
import { type EprocCtx } from './eprocTenant.js';
import { resolveVendorActor, resolveVendorId, userHasGroup } from './eprocVendorHelpers.js';
import { applyKeywordIlike, listResponse } from './fwModuleHelpers.js';
import { sanitizeRichHtml } from './fwHtmlSanitize.js';
import { errRbac, errValidate } from './fwUserFacingErrors.js';
import { removeHelpdeskFile, saveHelpdeskFile, validateHelpdeskUpload } from './helpdeskFileStorage.js';

/** Konteks dispatcher helpdesk. */
export type HelpdeskCtx = EprocCtx & {
    user: EprocCtx['user'] & { isadmin?: number | null; nama?: string | null };
};

/** Grup yang menindaklanjuti tiket. */
const STAFF_GROUPS = ['developer', 'admin-sistem', 'tim-pengadaan', 'admin-master-data'];

/** Kategori bawaan bila tenant belum punya baris. */
const DEFAULT_KATEGORI: ReadonlyArray<readonly [string, string, number]> = [
    ['AKUN', 'Akun dan akses', 1],
    ['DOKUMEN', 'Dokumen kualifikasi', 2],
    ['PENGADAAN', 'Pengadaan', 3],
    ['PENAWARAN', 'Penawaran', 4],
    ['KONTRAK', 'Kontrak', 5],
    ['SISTEM', 'Teknis sistem', 6],
    ['LAINNYA', 'Lainnya', 7],
];

/** Pihak yang sedang membuka tiket. */
type AktorSesi = { kind: HelpdeskAktor; vendorId: string | null; staff: boolean };

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: { userId: string }, params: Record<string, unknown> = {}): Promise<string> {
    if (!(await isStaff(knex, ctx as HelpdeskCtx))) {
        const vendorLink = await resolveVendorActor(knex, ctx.userId);
        if (vendorLink?.instansi_id) {
            return vendorLink.instansi_id;
        }
    }
    return resolveActorInstansiId(knex, ctx.userId, params);
}

/** Tabel helpdesk sudah ada. */
async function assertReady(knex: Knex): Promise<void> {
    if (!(await knex.schema.hasTable('helpdesk_tiket'))) {
        throw errValidate(HELPDESK_MSG.SIAP);
    }
}

/** True bila pengguna tim internal, termasuk pengembang. */
async function isStaff(knex: Knex, ctx: HelpdeskCtx): Promise<boolean> {
    if (Number(ctx.user?.isadmin ?? 0) === 1) return true;
    for (const groupId of STAFF_GROUPS) {
        if (await userHasGroup(knex, ctx.userId, groupId)) return true;
    }
    return false;
}

/** Sisi pengguna: staf mengalahkan akun yang juga punya tautan penyedia. */
async function resolveActor(knex: Knex, ctx: HelpdeskCtx): Promise<AktorSesi> {
    const staff = await isStaff(knex, ctx);
    const vendorId = await resolveVendorId(knex, ctx.userId);
    if (staff) return { kind: 'pengadaan', vendorId, staff: true };
    if (vendorId) return { kind: 'vendor', vendorId, staff: false };
    throw errRbac(HELPDESK_MSG.AKSES);
}

/** Penyedia yang boleh mengajukan. Pengembang tetap butuh tautan penyedia. */
async function requirePengaju(knex: Knex, ctx: HelpdeskCtx): Promise<string> {
    const vendorId = await resolveVendorId(knex, ctx.userId);
    if (!vendorId) throw errRbac(HELPDESK_MSG.PENYEDIA);
    const vendorGroup = await userHasGroup(knex, ctx.userId, 'vendor');
    const developer = await userHasGroup(knex, ctx.userId, 'developer');
    if (!vendorGroup && !developer) throw errRbac(HELPDESK_MSG.HANYA_PENYEDIA);
    return vendorId;
}

/** Isi kategori bawaan sekali per tenant. */
async function ensureKategori(knex: Knex, tenantId: string, userId: string): Promise<void> {
    if (!(await knex.schema.hasTable('helpdesk_kategori'))) return;
    const existing = await knex('helpdesk_kategori').where({ instansi_id: tenantId }).first('helpdesk_kategori_id');
    if (existing) return;
    const rows = DEFAULT_KATEGORI.map(([kode, nama, urut]) => ({
        helpdesk_kategori_id: randomUUID(),
        instansi_id: tenantId,
        helpdesk_kategori_kode: kode,
        helpdesk_kategori_nama: nama,
        helpdesk_kategori_aktif: 1,
        helpdesk_kategori_urut: urut,
        created_by: userId,
        updated_by: userId,
    }));
    await knex('helpdesk_kategori').insert(rows).onConflict(['instansi_id', 'helpdesk_kategori_kode']).ignore();
}

/** Halaman dan batas baris. */
function pageLimit(params: Record<string, unknown>, cap = 100): { page: number; limit: number; offset: number } {
    const page = Math.max(1, Math.floor(Number(params.page) || 1));
    const limit = Math.min(cap, Math.max(1, Math.floor(Number(params.limit) || 10)));
    return { page, limit, offset: (page - 1) * limit };
}

/** Query dasar tiket beserta nama penyedia, kategori, dan pengadaan. */
function baseQuery(knex: Knex): Knex.QueryBuilder {
    return knex('helpdesk_tiket as t')
        .leftJoin('vendor as v', 'v.vendor_id', 't.vendor_id')
        .leftJoin('paket as p', 'p.paket_id', 't.paket_id')
        .leftJoin('helpdesk_kategori as k', 'k.helpdesk_kategori_id', 't.helpdesk_kategori_id')
        .leftJoin('fw_users as u', 'u.user_id', 't.created_by');
}

/** Saringan daftar. Status opsional agar kartu ringkasan tidak ikut terpotong. */
function applyFilters(
    query: Knex.QueryBuilder,
    params: Record<string, unknown>,
    withStatus: boolean,
    hideDraft: boolean,
): Knex.QueryBuilder {
    const kategoriId = helpdeskUuid(params.helpdesk_kategori_id);
    if (kategoriId) query.andWhere('t.helpdesk_kategori_id', kategoriId);
    const prioritas = normalizePrioritas(params.helpdesk_tiket_prioritas);
    if (prioritas && String(params.helpdesk_tiket_prioritas ?? '').trim() !== '') {
        query.andWhere('t.helpdesk_tiket_prioritas', prioritas);
    }
    if (hideDraft) query.whereNot('t.helpdesk_tiket_status', 'draft');
    if (withStatus) {
        const status = String(params.helpdesk_tiket_status ?? '').trim();
        if ((HELPDESK_STATUSES as readonly string[]).includes(status)) {
            if (hideDraft && status === 'draft') query.whereRaw('1 = 0');
            else query.andWhere('t.helpdesk_tiket_status', status);
        }
    }
    return applyKeywordIlike(query, String(params.keyword ?? ''), [
        't.helpdesk_tiket_kode',
        't.helpdesk_tiket_judul',
        'v.vendor_nama',
        'p.paket_kode',
        'p.paket_judul',
        'k.helpdesk_kategori_nama',
    ]);
}

/** Query tiket yang sudah disaring, tanpa kolom select. */
function scopedTickets(
    knex: Knex,
    tenantId: string,
    vendorId: string | null,
    params: Record<string, unknown>,
    withStatus: boolean,
    hideDraft: boolean,
): Knex.QueryBuilder {
    let query = baseQuery(knex).where('t.instansi_id', tenantId);
    if (vendorId) query = query.andWhere('t.vendor_id', vendorId);
    return applyFilters(query, params, withStatus, hideDraft);
}

/** Hitung kartu ringkasan tanpa saringan status. */
async function summaryOf(
    knex: Knex,
    tenantId: string,
    vendorId: string | null,
    hideDraft: boolean,
    params: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    const rows = (await scopedTickets(knex, tenantId, vendorId, params, false, hideDraft)
        .select('t.helpdesk_tiket_status as status')
        .count({ n: '*' })
        .groupBy('t.helpdesk_tiket_status')) as Array<{ status?: string; n?: string | number }>;
    let total = 0;
    let antrean = 0;
    let menungguVendor = 0;
    let selesai = 0;
    let draf = 0;
    for (const row of rows) {
        const n = Number(row.n ?? 0);
        const status = String(row.status ?? '');
        total += n;
        if (status === 'draft') draf += n;
        if (status === 'terbuka' || status === 'diproses' || status === 'menunggu_pengadaan') antrean += n;
        if (status === 'menunggu_vendor') menungguVendor += n;
        if (status === 'selesai' || status === 'ditutup') selesai += n;
    }
    const kategori = (await knex('helpdesk_kategori')
        .where({ instansi_id: tenantId, helpdesk_kategori_aktif: 1 })
        .orderBy('helpdesk_kategori_urut', 'asc')
        .select('helpdesk_kategori_id', 'helpdesk_kategori_nama')) as Array<Record<string, unknown>>;
    return {
        total,
        antrean_pengadaan: antrean,
        menunggu_vendor: menungguVendor,
        selesai,
        draf,
        terhubung: true,
        kategori: kategori.map((row) => ({
            helpdesk_kategori_id: row.helpdesk_kategori_id,
            helpdesk_kategori_nama: row.helpdesk_kategori_nama,
        })),
    };
}

/** Satu baris daftar. */
function mapListRow(row: Record<string, unknown>, kind: 'pengadaan' | 'vendor'): Record<string, unknown> {
    const status = String(row.helpdesk_tiket_status ?? '');
    const replies = Number(row.balasan_pengadaan ?? 0);
    return {
        helpdesk_tiket_id: row.helpdesk_tiket_id,
        helpdesk_tiket_kode: row.helpdesk_tiket_kode,
        helpdesk_tiket_judul: row.helpdesk_tiket_judul,
        helpdesk_tiket_status: status,
        status_label: helpdeskStatusLabel(status),
        helpdesk_tiket_prioritas: row.helpdesk_tiket_prioritas,
        prioritas_label: helpdeskPrioritasLabel(row.helpdesk_tiket_prioritas),
        kategori_nama: row.kategori_nama ?? '',
        vendor_nama: row.vendor_nama ?? '',
        paket_id: row.paket_id ?? null,
        paket_kode: row.paket_kode ?? '',
        paket_judul: row.paket_judul ?? '',
        updated_at: row.updated_at ?? null,
        created_at: row.created_at ?? null,
        can_edit: kind === 'vendor' && canEditHelpdeskTicket(status, replies),
    };
}

/** Daftar tiket. `kind` menentukan apakah hanya milik penyedia. */
async function listTickets(
    knex: Knex,
    ctx: HelpdeskCtx,
    params: Record<string, unknown>,
    kind: 'pengadaan' | 'vendor',
    cap: number,
): Promise<Record<string, unknown>> {
    await assertReady(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    await ensureKategori(knex, tenantId, ctx.userId);
    let vendorId: string | null = null;
    if (kind === 'pengadaan') {
        if (!(await isStaff(knex, ctx))) throw errRbac(HELPDESK_MSG.AKSES);
    } else {
        vendorId = await resolveVendorId(knex, ctx.userId);
        if (!vendorId) {
            const paging = pageLimit(params, cap);
            return {
                ...listResponse([], 0, paging.page, paging.limit),
                summary: {
                    total: 0,
                    antrean_pengadaan: 0,
                    menunggu_vendor: 0,
                    selesai: 0,
                    draf: 0,
                    terhubung: false,
                    kategori: [],
                },
            };
        }
    }
    const hideDraft = kind === 'pengadaan';
    const paging = pageLimit(params, cap);
    const sort = resolveHelpdeskSort(params.sort_field, params.sort_order);
    const countRow = (await scopedTickets(knex, tenantId, vendorId, params, true, hideDraft).count({ n: '*' }).first()) as { n?: string | number } | undefined;
    const total = Number(countRow?.n ?? 0);
    const rows = (await scopedTickets(knex, tenantId, vendorId, params, true, hideDraft)
        .select(
            't.helpdesk_tiket_id',
            't.helpdesk_tiket_kode',
            't.helpdesk_tiket_judul',
            't.helpdesk_tiket_status',
            't.helpdesk_tiket_prioritas',
            't.paket_id',
            't.updated_at',
            't.created_at',
            'k.helpdesk_kategori_nama as kategori_nama',
            'v.vendor_nama',
            'p.paket_kode',
            'p.paket_judul',
            knex.raw(
                `(SELECT COUNT(*) FROM helpdesk_balasan b
                  WHERE b.helpdesk_tiket_id = t.helpdesk_tiket_id
                    AND b.helpdesk_balasan_pihak = 'pengadaan') AS balasan_pengadaan`,
            ),
        )
        .orderBy(sort.column, sort.dir)
        .offset(paging.offset)
        .limit(paging.limit)) as Array<Record<string, unknown>>;
    const summary = cap > 100 ? undefined : await summaryOf(knex, tenantId, vendorId, hideDraft, params);
    return {
        ...listResponse(rows.map((row) => mapListRow(row, kind)), total, paging.page, paging.limit),
        ...(summary ? { summary } : {}),
    };
}

/** Daftar untuk tim pengadaan. Draf penyedia tidak ikut. */
export async function helpdeskListPengadaan(knex: Knex, ctx: HelpdeskCtx, params: Record<string, unknown>) {
    return listTickets(knex, ctx, params, 'pengadaan', 100);
}

/** Daftar milik penyedia yang sedang login. */
export async function helpdeskListVendor(knex: Knex, ctx: HelpdeskCtx, params: Record<string, unknown>) {
    return listTickets(knex, ctx, params, 'vendor', 100);
}

/** Ekspor sesuai saringan, dibatasi 2000 baris. */
export async function helpdeskExport(knex: Knex, ctx: HelpdeskCtx, params: Record<string, unknown>, kind: 'pengadaan' | 'vendor') {
    return listTickets(knex, ctx, { ...params, page: 1, limit: 2000 }, kind, 2000);
}

/** Jumlah balasan dari pengadaan, untuk kunci ubah isi. */
async function pengadaanReplyCount(knex: Knex, tiketId: string): Promise<number> {
    const row = (await knex('helpdesk_balasan')
        .where({ helpdesk_tiket_id: tiketId, helpdesk_balasan_pihak: 'pengadaan' })
        .count({ n: '*' })
        .first()) as { n?: string | number } | undefined;
    return Number(row?.n ?? 0);
}

/** Muat satu tiket atau lempar pesan tidak ditemukan. */
async function loadTicket(knex: Knex, tenantId: string, tiketId: string): Promise<Record<string, unknown>> {
    const row = (await baseQuery(knex)
        .where('t.instansi_id', tenantId)
        .andWhere('t.helpdesk_tiket_id', tiketId)
        .first(
            't.*',
            'k.helpdesk_kategori_nama as kategori_nama',
            'v.vendor_nama',
            'p.paket_kode',
            'p.paket_judul',
            'u.nama as pembuat_nama',
        )) as Record<string, unknown> | undefined;
    if (!row) throw errValidate(HELPDESK_MSG.NOT_FOUND);
    return row;
}

/** Pastikan penyedia hanya membuka tiketnya sendiri. */
function assertOwns(actor: AktorSesi, row: Record<string, unknown>): void {
    if (actor.kind === 'vendor' && String(row.vendor_id ?? '') !== actor.vendorId) {
        throw errRbac(HELPDESK_MSG.AKSES);
    }
}

/** Bentuk lampiran untuk layar. */
function mapLampiran(row: Record<string, unknown>): Record<string, unknown> {
    return {
        helpdesk_lampiran_id: row.helpdesk_lampiran_id,
        helpdesk_balasan_id: row.helpdesk_balasan_id ?? null,
        helpdesk_lampiran_nama: row.helpdesk_lampiran_nama,
        helpdesk_lampiran_url: row.helpdesk_lampiran_url,
        helpdesk_lampiran_mime: row.helpdesk_lampiran_mime,
        helpdesk_lampiran_ukuran: Number(row.helpdesk_lampiran_ukuran ?? 0),
    };
}

/** Detail tiket, percakapan, dan aksi yang tersedia. */
export async function helpdeskGet(knex: Knex, ctx: HelpdeskCtx, params: Record<string, unknown>, mode: 'view' | 'edit') {
    await assertReady(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const tiketId = helpdeskUuid(params.helpdesk_tiket_id);
    if (!tiketId) throw errValidate(HELPDESK_MSG.NOT_FOUND);
    const actor = mode === 'edit'
        ? { kind: 'vendor' as const, vendorId: await requirePengaju(knex, ctx), staff: false }
        : await resolveActor(knex, ctx);
    const row = await loadTicket(knex, tenantId, tiketId);
    assertOwns(actor, row);
    const replies = Number(await pengadaanReplyCount(knex, tiketId));
    const status = String(row.helpdesk_tiket_status ?? '');
    const bolehUbah = actor.kind === 'vendor' && canEditHelpdeskTicket(status, replies);
    const files = (await knex('helpdesk_lampiran')
        .where({ instansi_id: tenantId, helpdesk_tiket_id: tiketId })
        .orderBy('created_at', 'asc')) as Array<Record<string, unknown>>;
    const balasanRows = (await knex('helpdesk_balasan as b')
        .leftJoin('fw_users as u', 'u.user_id', 'b.created_by')
        .where('b.helpdesk_tiket_id', tiketId)
        .orderBy('b.created_at', 'asc')
        .select('b.*', 'u.nama as pembuat_nama')) as Array<Record<string, unknown>>;
    const lampiranBalasan = new Map<string, Array<Record<string, unknown>>>();
    const lampiranTiket: Array<Record<string, unknown>> = [];
    for (const file of files) {
        const mapped = mapLampiran(file);
        const replyId = String(file.helpdesk_balasan_id ?? '');
        if (!replyId) lampiranTiket.push(mapped);
        else {
            const bucket = lampiranBalasan.get(replyId) ?? [];
            bucket.push(mapped);
            lampiranBalasan.set(replyId, bucket);
        }
    }
    const aksi = mode === 'view' ? allowedHelpdeskActions(status, actor.kind) : [];
    const aktivitas = (await knex('audit_log as a')
        .leftJoin('fw_users as u', 'u.user_id', 'a.audit_log_aktor_user_id')
        .where({
            'a.instansi_id': tenantId,
            'a.audit_log_tipe_entitas': 'helpdesk_tiket',
            'a.audit_log_id_entitas': tiketId,
        })
        .orderBy('a.audit_log_waktu', 'desc')
        .limit(30)
        .select('a.audit_log_aksi', 'a.audit_log_waktu', 'u.nama as aktor_nama')) as Array<Record<string, unknown>>;
    return {
        aktor: actor.kind,
        boleh_ubah: bolehUbah,
        boleh_balas: mode === 'view' && canReplyHelpdesk(status, actor.kind),
        aksi_status: aksi.map((id) => ({ id, label: helpdeskAksiLabel(id) })),
        tiket: {
            helpdesk_tiket_id: row.helpdesk_tiket_id,
            helpdesk_tiket_kode: row.helpdesk_tiket_kode,
            helpdesk_tiket_judul: row.helpdesk_tiket_judul,
            helpdesk_tiket_isi: sanitizeRichHtml(row.helpdesk_tiket_isi ?? ''),
            helpdesk_tiket_status: status,
            status_label: helpdeskStatusLabel(status),
            helpdesk_tiket_prioritas: row.helpdesk_tiket_prioritas,
            prioritas_label: helpdeskPrioritasLabel(row.helpdesk_tiket_prioritas),
            helpdesk_kategori_id: row.helpdesk_kategori_id ?? null,
            kategori_nama: row.kategori_nama ?? '',
            vendor_id: row.vendor_id,
            vendor_nama: row.vendor_nama ?? '',
            paket_id: row.paket_id ?? null,
            paket_kode: row.paket_kode ?? '',
            paket_judul: row.paket_judul ?? '',
            pembuat_nama: row.pembuat_nama ?? '',
            created_at: row.created_at ?? null,
            updated_at: row.updated_at ?? null,
            helpdesk_tiket_diajukan_pada: row.helpdesk_tiket_diajukan_pada ?? null,
        },
        lampiran: lampiranTiket,
        balasan: balasanRows.map((item) => ({
            helpdesk_balasan_id: item.helpdesk_balasan_id,
            helpdesk_balasan_pihak: item.helpdesk_balasan_pihak,
            pihak_label: item.helpdesk_balasan_pihak === 'vendor' ? 'Penyedia' : 'Pengadaan',
            helpdesk_balasan_isi: sanitizeRichHtml(item.helpdesk_balasan_isi ?? ''),
            status_ke: item.helpdesk_balasan_status_ke,
            status_ke_label: helpdeskStatusLabel(item.helpdesk_balasan_status_ke),
            pembuat_nama: item.pembuat_nama ?? '',
            created_at: item.created_at ?? null,
            lampiran: lampiranBalasan.get(String(item.helpdesk_balasan_id)) ?? [],
        })),
        aktivitas: aktivitas.map((item) => ({
            aksi: item.audit_log_aksi,
            aksi_label: describeHelpdeskAktivitas(item.audit_log_aksi),
            aktor_nama: item.aktor_nama ?? '',
            waktu: item.audit_log_waktu ?? null,
        })),
    };
}

/** Pilihan form: kategori, urgensi, dan pengadaan yang diikuti penyedia. */
export async function helpdeskPicklist(knex: Knex, ctx: HelpdeskCtx) {
    await assertReady(knex);
    const tenantId = await instansiOf(knex, ctx, {});
    const vendorId = await requirePengaju(knex, ctx);
    await ensureKategori(knex, tenantId, ctx.userId);
    const kategori = (await knex('helpdesk_kategori')
        .where({ instansi_id: tenantId, helpdesk_kategori_aktif: 1 })
        .orderBy('helpdesk_kategori_urut', 'asc')
        .select('helpdesk_kategori_id', 'helpdesk_kategori_nama')) as Array<Record<string, unknown>>;
    let paket: Array<Record<string, unknown>> = [];
    if (await knex.schema.hasTable('paket_vendor')) {
        paket = (await knex('paket_vendor as pv')
            .join('paket as p', 'p.paket_id', 'pv.paket_id')
            .where('pv.vendor_id', vendorId)
            .orderBy('p.created_at', 'desc')
            .limit(200)
            .select('p.paket_id', 'p.paket_kode', 'p.paket_judul')) as Array<Record<string, unknown>>;
    }
    return {
        kategori,
        paket,
        prioritas: HELPDESK_PRIORITAS.map((id) => ({ id, label: helpdeskPrioritasLabel(id) })),
    };
}

/** Kategori milik tenant, atau null bila tidak diisi. */
async function assertKategori(knex: Knex, tenantId: string, kategoriId: string | null, required: boolean): Promise<string | null> {
    if (!kategoriId) {
        if (required) throw errValidate(HELPDESK_MSG.KATEGORI);
        return null;
    }
    const row = await knex('helpdesk_kategori')
        .where({ instansi_id: tenantId, helpdesk_kategori_id: kategoriId, helpdesk_kategori_aktif: 1 })
        .first('helpdesk_kategori_id');
    if (!row) throw errValidate(HELPDESK_MSG.KATEGORI);
    return kategoriId;
}

/** Pengadaan opsional harus benar-benar diikuti penyedia. */
async function assertPaket(knex: Knex, tenantId: string, vendorId: string, paketId: string | null): Promise<string | null> {
    if (!paketId) return null;
    if (!(await knex.schema.hasTable('paket_vendor'))) throw errValidate(HELPDESK_MSG.PAKET);
    const row = await knex('paket_vendor as pv')
        .join('paket as p', 'p.paket_id', 'pv.paket_id')
        .where({ 'pv.vendor_id': vendorId, 'pv.paket_id': paketId, 'p.instansi_id': tenantId })
        .first('pv.paket_vendor_id');
    if (!row) throw errValidate(HELPDESK_MSG.PAKET);
    return paketId;
}

/** Isian judul, kategori, urgensi, isi, dan pengadaan. */
async function readForm(
    knex: Knex,
    tenantId: string,
    vendorId: string,
    params: Record<string, unknown>,
    submit: boolean,
): Promise<Record<string, unknown>> {
    const judul = String(params.helpdesk_tiket_judul ?? '').trim();
    if (!judul) throw errValidate(HELPDESK_MSG.JUDUL);
    if (judul.length > 255) throw errValidate(HELPDESK_MSG.JUDUL_PANJANG);
    const isi = sanitizeRichHtml(params.helpdesk_tiket_isi ?? '');
    if (isi.length > 100000) throw errValidate(HELPDESK_MSG.ISI_PANJANG);
    if (submit && !helpdeskHtmlHasText(isi)) throw errValidate(HELPDESK_MSG.ISI);
    const prioritas = normalizePrioritas(params.helpdesk_tiket_prioritas) ?? (submit ? null : 'normal');
    if (!prioritas) throw errValidate(HELPDESK_MSG.PRIORITAS);
    const kategoriId = await assertKategori(knex, tenantId, helpdeskUuid(params.helpdesk_kategori_id), submit);
    const paketId = await assertPaket(knex, tenantId, vendorId, helpdeskUuid(params.paket_id));
    return {
        helpdesk_tiket_judul: judul,
        helpdesk_tiket_isi: isi,
        helpdesk_tiket_prioritas: prioritas,
        helpdesk_kategori_id: kategoriId,
        paket_id: paketId,
    };
}

/** Nomor berikutnya dalam transaksi. */
async function nextKode(trx: Knex, tenantId: string): Promise<string> {
    const year = new Date().getFullYear();
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`helpdesk:${tenantId}:${year}`]);
    const row = (await trx('helpdesk_tiket')
        .where({ instansi_id: tenantId })
        .where('helpdesk_tiket_kode', 'like', `HD-${year}-%`)
        .select(trx.raw("COALESCE(MAX(CAST(substring(helpdesk_tiket_kode FROM '([0-9]+)$') AS int)), 0) AS n"))
        .first()) as { n?: string | number } | undefined;
    return formatHelpdeskKode(year, Number(row?.n ?? 0) + 1);
}

/** Simpan tiket baru sebagai draf atau langsung diajukan. */
export async function helpdeskInsert(knex: Knex, ctx: HelpdeskCtx, params: Record<string, unknown>) {
    await assertReady(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const vendorId = await requirePengaju(knex, ctx);
    const submit = String(params.mode ?? '') === 'lanjut';
    const form = await readForm(knex, tenantId, vendorId, params, submit);
    const tiketId = randomUUID();
    const status = submit ? 'terbuka' : 'draft';
    await knex.transaction(async (trx) => {
        const kode = await nextKode(trx, tenantId);
        await trx('helpdesk_tiket').insert({
            helpdesk_tiket_id: tiketId,
            instansi_id: tenantId,
            vendor_id: vendorId,
            helpdesk_tiket_kode: kode,
            helpdesk_tiket_status: status,
            helpdesk_tiket_diajukan_pada: submit ? trx.fn.now() : null,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            ...form,
        });
        await writeAudit(trx, {
            tenantId,
            entity: 'helpdesk_tiket',
            id: tiketId,
            action: submit ? 'ajukan' : 'draft',
            after: { status, judul: form.helpdesk_tiket_judul },
            userId: ctx.userId,
        });
    });
    return {
        result: { helpdesk_tiket_id: tiketId },
        message: submit ? 'Tiket diajukan ke tim pengadaan.' : 'Draf tiket disimpan.',
    };
}

/** Ubah tiket yang masih boleh diedit penyedia. */
export async function helpdeskUpdate(knex: Knex, ctx: HelpdeskCtx, params: Record<string, unknown>) {
    await assertReady(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const vendorId = await requirePengaju(knex, ctx);
    const tiketId = helpdeskUuid(params.helpdesk_tiket_id);
    if (!tiketId) throw errValidate(HELPDESK_MSG.NOT_FOUND);
    const row = await loadTicket(knex, tenantId, tiketId);
    if (String(row.vendor_id ?? '') !== vendorId) throw errRbac(HELPDESK_MSG.AKSES);
    const replies = await pengadaanReplyCount(knex, tiketId);
    const current = String(row.helpdesk_tiket_status ?? '');
    if (!canEditHelpdeskTicket(current, replies)) throw errValidate(HELPDESK_MSG.STATUS);
    const submit = String(params.mode ?? '') === 'lanjut';
    if (!submit && current !== 'draft') throw errValidate(HELPDESK_MSG.DRAFT_KUNCI);
    const form = await readForm(knex, tenantId, vendorId, params, submit || current === 'terbuka');
    const nextStatus = current === 'draft' && submit ? 'terbuka' : current;
    await knex.transaction(async (trx) => {
        await trx('helpdesk_tiket').where({ instansi_id: tenantId, helpdesk_tiket_id: tiketId }).update({
            ...form,
            helpdesk_tiket_status: nextStatus,
            helpdesk_tiket_diajukan_pada: nextStatus === 'terbuka' && current === 'draft' ? trx.fn.now() : row.helpdesk_tiket_diajukan_pada,
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        });
        await writeAudit(trx, {
            tenantId,
            entity: 'helpdesk_tiket',
            id: tiketId,
            action: current === 'draft' && submit ? 'ajukan' : 'ubah',
            before: { status: current },
            after: { status: nextStatus },
            userId: ctx.userId,
        });
    });
    return {
        result: { helpdesk_tiket_id: tiketId },
        message: current === 'draft' && submit ? 'Tiket diajukan ke tim pengadaan.' : 'Tiket disimpan.',
    };
}

/** Tiket milik sesi, plus apakah isinya masih boleh diubah. */
async function ticketForLampiran(knex: Knex, ctx: HelpdeskCtx, params: Record<string, unknown>, allowReply: boolean) {
    const tenantId = await instansiOf(knex, ctx, params);
    const tiketId = helpdeskUuid(params.helpdesk_tiket_id);
    if (!tiketId) throw errValidate(HELPDESK_MSG.NOT_FOUND);
    const row = await loadTicket(knex, tenantId, tiketId);
    const actor = await resolveActor(knex, ctx);
    const vendorId = await resolveVendorId(knex, ctx.userId);
    const owns = vendorId !== null && String(row.vendor_id ?? '') === vendorId;
    if (!owns && actor.kind !== 'pengadaan') throw errRbac(HELPDESK_MSG.AKSES);
    if (actor.kind === 'vendor' && !owns) throw errRbac(HELPDESK_MSG.AKSES);
    const replies = await pengadaanReplyCount(knex, tiketId);
    const editable = owns && canEditHelpdeskTicket(row.helpdesk_tiket_status, replies);
    if (!editable && !allowReply) throw errValidate(HELPDESK_MSG.LAMPIRAN_KUNCI);
    return { tenantId, tiketId, row, actor, owns, editable };
}

/** Unggah satu berkas ke tiket atau ke balasan yang baru dikirim. */
export async function helpdeskLampiranUpload(knex: Knex, ctx: HelpdeskCtx, params: Record<string, unknown>) {
    await assertReady(knex);
    const replyId = helpdeskUuid(params.helpdesk_balasan_id);
    const loaded = await ticketForLampiran(knex, ctx, params, replyId !== null);
    if (replyId) {
        const reply = await knex('helpdesk_balasan')
            .where({ helpdesk_balasan_id: replyId, helpdesk_tiket_id: loaded.tiketId, created_by: ctx.userId })
            .first('helpdesk_balasan_id');
        if (!reply) throw errValidate(HELPDESK_MSG.LAMPIRAN);
    } else if (!loaded.editable) {
        throw errValidate(HELPDESK_MSG.LAMPIRAN_KUNCI);
    }
    const countRow = (await knex('helpdesk_lampiran').where({ helpdesk_tiket_id: loaded.tiketId }).count({ n: '*' }).first()) as { n?: string | number } | undefined;
    if (Number(countRow?.n ?? 0) >= 8) throw errValidate(HELPDESK_MSG.LAMPIRAN_MAX);
    const checked = validateHelpdeskUpload(params.file_name, params.file);
    const url = await saveHelpdeskFile(loaded.tiketId, checked.ext, params.file as Buffer);
    const lampiranId = randomUUID();
    await knex('helpdesk_lampiran').insert({
        helpdesk_lampiran_id: lampiranId,
        instansi_id: loaded.tenantId,
        helpdesk_tiket_id: loaded.tiketId,
        helpdesk_balasan_id: replyId,
        helpdesk_lampiran_nama: String(params.file_name ?? `lampiran.${checked.ext}`).slice(0, 255),
        helpdesk_lampiran_url: url,
        helpdesk_lampiran_mime: checked.mime,
        helpdesk_lampiran_ukuran: Buffer.isBuffer(params.file) ? params.file.length : 0,
        created_by: ctx.userId,
    });
    return { result: { helpdesk_lampiran_id: lampiranId, helpdesk_lampiran_url: url }, message: 'Lampiran diunggah.' };
}

/** Hapus lampiran hanya selagi isi tiket masih boleh diubah. */
export async function helpdeskLampiranDelete(knex: Knex, ctx: HelpdeskCtx, params: Record<string, unknown>) {
    await assertReady(knex);
    const lampiranId = helpdeskUuid(params.helpdesk_lampiran_id);
    if (!lampiranId) throw errValidate(HELPDESK_MSG.LAMPIRAN);
    const file = (await knex('helpdesk_lampiran').where({ helpdesk_lampiran_id: lampiranId }).first()) as Record<string, unknown> | undefined;
    if (!file) throw errValidate(HELPDESK_MSG.LAMPIRAN);
    const loaded = await ticketForLampiran(knex, ctx, { helpdesk_tiket_id: file.helpdesk_tiket_id }, false);
    if (!loaded.editable || file.helpdesk_balasan_id) throw errValidate(HELPDESK_MSG.LAMPIRAN_KUNCI);
    await knex('helpdesk_lampiran').where({ helpdesk_lampiran_id: lampiranId }).delete();
    await removeHelpdeskFile(loaded.tiketId, file.helpdesk_lampiran_url);
    return { result: { ok: true }, message: 'Lampiran dihapus.' };
}

/** Simpan satu balasan dan geser giliran status. */
async function insertBalasan(
    trx: Knex,
    tenantId: string,
    tiketId: string,
    pihak: HelpdeskAktor,
    isi: string,
    dari: string,
    ke: string,
    userId: string,
): Promise<string> {
    const balasanId = randomUUID();
    await trx('helpdesk_balasan').insert({
        helpdesk_balasan_id: balasanId,
        instansi_id: tenantId,
        helpdesk_tiket_id: tiketId,
        helpdesk_balasan_pihak: pihak,
        helpdesk_balasan_isi: isi,
        helpdesk_balasan_status_dari: dari,
        helpdesk_balasan_status_ke: ke,
        created_by: userId,
    });
    return balasanId;
}

/** Kirim balasan. Giliran berpindah ke pihak lawan. */
export async function helpdeskBalasanInsert(knex: Knex, ctx: HelpdeskCtx, params: Record<string, unknown>) {
    await assertReady(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const tiketId = helpdeskUuid(params.helpdesk_tiket_id);
    if (!tiketId) throw errValidate(HELPDESK_MSG.NOT_FOUND);
    const actor = await resolveActor(knex, ctx);
    const row = await loadTicket(knex, tenantId, tiketId);
    assertOwns(actor, row);
    const current = String(row.helpdesk_tiket_status ?? '');
    const next = statusAfterHelpdeskReply(current, actor.kind);
    if (!next) throw errValidate(HELPDESK_MSG.BALAS);
    const isi = sanitizeRichHtml(params.helpdesk_balasan_isi ?? '');
    if (!helpdeskHtmlHasText(isi)) throw errValidate(HELPDESK_MSG.ISI_BALAS);
    if (isi.length > 100000) throw errValidate(HELPDESK_MSG.ISI_PANJANG);
    let balasanId = '';
    await knex.transaction(async (trx) => {
        balasanId = await insertBalasan(trx, tenantId, tiketId, actor.kind, isi, current, next, ctx.userId);
        await trx('helpdesk_tiket').where({ instansi_id: tenantId, helpdesk_tiket_id: tiketId }).update({
            helpdesk_tiket_status: next,
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        });
        await writeAudit(trx, {
            tenantId,
            entity: 'helpdesk_tiket',
            id: tiketId,
            action: 'balas',
            before: { status: current },
            after: { status: next, pihak: actor.kind },
            userId: ctx.userId,
        });
    });
    return { result: { helpdesk_balasan_id: balasanId, helpdesk_tiket_status: next }, message: 'Balasan terkirim.' };
}

/** Ubah status tanpa wajib menulis balasan panjang. Catatan opsional ikut masuk percakapan. */
export async function helpdeskStatusUpdate(knex: Knex, ctx: HelpdeskCtx, params: Record<string, unknown>) {
    await assertReady(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const tiketId = helpdeskUuid(params.helpdesk_tiket_id);
    if (!tiketId) throw errValidate(HELPDESK_MSG.NOT_FOUND);
    const actor = await resolveActor(knex, ctx);
    const row = await loadTicket(knex, tenantId, tiketId);
    assertOwns(actor, row);
    const current = String(row.helpdesk_tiket_status ?? '');
    const aksi = String(params.aksi ?? '') as HelpdeskAksiStatus;
    const next = applyHelpdeskStatusAction(current, aksi, actor.kind);
    if (!next) throw errValidate(HELPDESK_MSG.AKSI);
    const catatanPlain = helpdeskPlainText(helpdeskPlainToHtml(params.catatan));
    const catatan = catatanPlain === '' ? '' : sanitizeRichHtml(helpdeskPlainToHtml(params.catatan));
    await knex.transaction(async (trx) => {
        if (catatan) {
            await insertBalasan(trx, tenantId, tiketId, actor.kind, catatan, current, next, ctx.userId);
        }
        await trx('helpdesk_tiket').where({ instansi_id: tenantId, helpdesk_tiket_id: tiketId }).update({
            helpdesk_tiket_status: next,
            helpdesk_tiket_selesai_pada: next === 'selesai' || next === 'ditutup' ? trx.fn.now() : null,
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        });
        await writeAudit(trx, {
            tenantId,
            entity: 'helpdesk_tiket',
            id: tiketId,
            action: aksi,
            before: { status: current },
            after: { status: next },
            userId: ctx.userId,
        });
    });
    const pesan: Record<string, string> = {
        proses: 'Tiket ditandai sedang diproses.',
        selesai: 'Tiket ditandai selesai.',
        tutup: 'Tiket ditutup.',
        buka_kembali: 'Tiket dibuka kembali.',
    };
    return { result: { helpdesk_tiket_status: next }, message: pesan[aksi] ?? 'Status tiket diperbarui.' };
}
