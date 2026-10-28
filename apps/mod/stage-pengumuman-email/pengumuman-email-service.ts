import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    resolveActorTenantId,
} from '../_shared/eprocRequestWorkContext.js';
import { isEprocMailConfigured, sendEprocMail } from '../_shared/eprocMailSend.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan pengguna modul email pengumuman. */
export const SPE_MAIL_MSG = {
    PAKET_REQUIRED: 'Pilih paket pengadaan terlebih dahulu.',
    PAKET_NOT_FOUND: 'Paket pengadaan tidak ditemukan.',
    VENDOR_REQUIRED: 'Pilih penyedia yang akan ditambahkan.',
    VENDOR_NOT_FOUND: 'Penyedia tidak ditemukan atau tidak aktif.',
    VENDOR_EXISTS: 'Penyedia sudah ada pada paket ini.',
    KIRIM_EMPTY: 'Pilih minimal satu penyedia untuk dikirimi email.',
    SUBJEK_REQUIRED: 'Subjek email wajib diisi.',
    ISI_REQUIRED: 'Isi email wajib diisi.',
    MAIL_OFF: 'Pengiriman email belum diaktifkan di server. Hubungi administrator.',
    NO_EMAIL: 'Penyedia tidak punya alamat email.',
} as const;

/** Format UUID. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Label status email. */
const EMAIL_LABEL: Record<string, string> = {
    belum: 'Belum dikirim',
    terkirim: 'Terkirim',
    gagal: 'Gagal',
};

/** Pintu masuk RBAC. */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/** Ambil paket + metode. */
async function fetchPaket(knex: Knex, tenantId: string, paketId: string) {
    const paket = (await knex('paket')
        .where({ paket_id: paketId, tenant_id: tenantId })
        .first('paket_id', 'paket_kode', 'paket_judul', 'paket_status', 'metode_id')) as
        | Record<string, unknown>
        | undefined;
    if (!paket) throw errValidate(SPE_MAIL_MSG.PAKET_NOT_FOUND);
    const metode = paket.metode_id
        ? ((await knex(MD_TABLE.metode)
              .where({ metode_id: paket.metode_id })
              .first('metode_nama', 'metode_kode')) as Record<string, unknown> | undefined)
        : undefined;
    return { paket, metode };
}

/** Apakah kolom status email sudah ada (skrip 242). */
async function hasEmailStatusCol(knex: Knex): Promise<boolean> {
    return knex.schema.hasColumn('tender_undangan', 'tender_undangan_email_status');
}

/** Pastikan baris tender_undangan ada untuk vendor paket. */
async function ensureUndangan(knex: Knex, tenantId: string, paketId: string, vendorId: string, userId: string) {
    const existing = (await knex('tender_undangan')
        .where({ paket_id: paketId, vendor_id: vendorId, tenant_id: tenantId })
        .first('tender_undangan_id')) as { tender_undangan_id?: string } | undefined;
    if (existing?.tender_undangan_id) return String(existing.tender_undangan_id);
    const id = randomUUID();
    const now = knex.fn.now();
    const row: Record<string, unknown> = {
        tender_undangan_id: id,
        tenant_id: tenantId,
        paket_id: paketId,
        vendor_id: vendorId,
        tender_undangan_sumber: 'undangan',
        tender_undangan_diundang_pada: null,
        created_by: userId,
        updated_by: userId,
        created_at: now,
        updated_at: now,
    };
    if (await hasEmailStatusCol(knex)) row.tender_undangan_email_status = 'belum';
    await knex('tender_undangan').insert(row);
    return id;
}

/** Daftar penerima = paket_vendor ∪ status undangan/email. */
async function loadPenerima(knex: Knex, tenantId: string, paketId: string) {
    const pv = (await knex('paket_vendor as pv')
        .join('vendor as v', 'v.vendor_id', 'pv.vendor_id')
        .where('pv.paket_id', paketId)
        .where('pv.tenant_id', tenantId)
        .select('pv.vendor_id', 'v.vendor_nama', 'v.vendor_email', 'v.vendor_kode')
        .orderBy('v.vendor_nama', 'asc')) as Record<string, unknown>[];

    const hasTu = await knex.schema.hasTable('tender_undangan');
    const hasEmailCol = hasTu && (await hasEmailStatusCol(knex));
    const tuCols = [
        'vendor_id',
        'tender_undangan_id',
        'tender_undangan_diundang_pada',
        ...(hasEmailCol
            ? (['tender_undangan_email_status', 'tender_undangan_email_pada', 'tender_undangan_email_error'] as const)
            : []),
    ];
    const tuRows = hasTu
        ? ((await knex('tender_undangan')
              .where({ paket_id: paketId, tenant_id: tenantId })
              .select(...tuCols)) as Record<string, unknown>[])
        : [];
    const byV = new Map(tuRows.map((r) => [String(r.vendor_id), r]));

    return pv.map((r) => {
        const vid = String(r.vendor_id);
        const tu = byV.get(vid);
        /** Fallback sebelum skrip 242: sudah diundang = terkirim. */
        let st = String(tu?.tender_undangan_email_status ?? '');
        if (!st) st = tu?.tender_undangan_diundang_pada ? 'terkirim' : 'belum';
        return {
            vendor_id: vid,
            vendor_nama: String(r.vendor_nama ?? '—'),
            vendor_kode: r.vendor_kode ? String(r.vendor_kode) : null,
            vendor_email: r.vendor_email ? String(r.vendor_email) : null,
            tender_undangan_id: tu?.tender_undangan_id ? String(tu.tender_undangan_id) : null,
            email_status: st,
            email_status_label: EMAIL_LABEL[st] || st,
            email_pada: tu?.tender_undangan_email_pada ?? null,
            email_error: tu?.tender_undangan_email_error ? String(tu.tender_undangan_email_error) : null,
            diundang_pada: tu?.tender_undangan_diundang_pada ?? null,
        };
    });
}

/** Muat konteks form kirim email. */
export async function emailGet(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    if (!paketId || !UUID_RE.test(paketId)) throw errValidate(SPE_MAIL_MSG.PAKET_REQUIRED);

    const { paket, metode } = await fetchPaket(knex, tenantId, paketId);
    const penerima = await loadPenerima(knex, tenantId, paketId);
    const mail_configured = await isEprocMailConfigured();

    const judul = String(paket.paket_judul ?? '').trim();
    const defaultSubjek = judul ? `Undangan Mengikuti ${judul}` : 'Undangan Pengadaan';
    const defaultIsi = judul
        ? `Yth. Bapak/Ibu Penyedia,\n\nKami mengundang perusahaan Anda untuk mengikuti proses pengadaan ${judul}. Mohon pelajari dokumen persyaratan serta konfirmasi kesediaan melalui kontak panitia.\n\nHormat kami,\nTim Pengadaan`
        : '';

    return {
        paket: {
            paket_id: String(paket.paket_id),
            paket_kode: paket.paket_kode ?? null,
            paket_judul: paket.paket_judul ?? null,
            paket_status: paket.paket_status ?? null,
            metode_nama: metode?.metode_nama ?? null,
            metode_kode: metode?.metode_kode ? String(metode.metode_kode) : null,
        },
        penerima,
        mail_configured,
        draft: { subjek: defaultSubjek, isi: defaultIsi },
        summary: {
            total: penerima.length,
            terkirim: penerima.filter((p) => p.email_status === 'terkirim').length,
            gagal: penerima.filter((p) => p.email_status === 'gagal').length,
            belum: penerima.filter((p) => p.email_status === 'belum').length,
        },
    };
}

/** Tambah vendor ke paket_vendor + pastikan baris undangan. */
export async function emailVendorAdd(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const vendorId = String(params.vendor_id ?? '').trim();
    if (!paketId || !UUID_RE.test(paketId)) throw errValidate(SPE_MAIL_MSG.PAKET_REQUIRED);
    if (!vendorId || !UUID_RE.test(vendorId)) throw errValidate(SPE_MAIL_MSG.VENDOR_REQUIRED);

    await fetchPaket(knex, tenantId, paketId);

    const vendor = (await knex('vendor')
        .where({ vendor_id: vendorId })
        .first('vendor_id', 'vendor_status', 'vendor_nama', 'vendor_email')) as Record<string, unknown> | undefined;
    if (!vendor) throw errValidate(SPE_MAIL_MSG.VENDOR_NOT_FOUND);
    const st = String(vendor.vendor_status ?? '').toLowerCase();
    if (st && st !== 'active' && st !== 'aktif' && st !== 'disetujui') {
        throw errValidate(SPE_MAIL_MSG.VENDOR_NOT_FOUND);
    }

    const exists = await knex('paket_vendor').where({ paket_id: paketId, vendor_id: vendorId, tenant_id: tenantId }).first('vendor_id');
    if (exists) throw errValidate(SPE_MAIL_MSG.VENDOR_EXISTS);

    const now = knex.fn.now();
    await knex('paket_vendor').insert({
        paket_vendor_id: randomUUID(),
        tenant_id: tenantId,
        paket_id: paketId,
        vendor_id: vendorId,
        created_by: ctx.userId,
        created_at: now,
    });
    const undanganId = await ensureUndangan(knex, tenantId, paketId, vendorId, ctx.userId);

    return {
        result: {
            ok: true,
            vendor_id: vendorId,
            tender_undangan_id: undanganId,
            vendor_nama: vendor.vendor_nama ?? null,
            vendor_email: vendor.vendor_email ?? null,
        },
        message: 'Penyedia ditambahkan ke paket.',
    };
}

/** Kirim email ke vendor terpilih (SMTP); update status per baris. */
export async function emailKirim(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    if (!paketId || !UUID_RE.test(paketId)) throw errValidate(SPE_MAIL_MSG.PAKET_REQUIRED);

    const subjek = String(params.subjek ?? '').trim();
    const isi = String(params.isi ?? '').trim();
    if (!subjek) throw errValidate(SPE_MAIL_MSG.SUBJEK_REQUIRED);
    if (!isi) throw errValidate(SPE_MAIL_MSG.ISI_REQUIRED);

    const rawIds = params.vendor_ids;
    const vendorIds: string[] = [];
    if (Array.isArray(rawIds)) {
        for (const x of rawIds) {
            const id = String(x ?? '').trim();
            if (UUID_RE.test(id)) vendorIds.push(id);
        }
    }
    if (!vendorIds.length) throw errValidate(SPE_MAIL_MSG.KIRIM_EMPTY);

    if (!(await isEprocMailConfigured())) throw errValidate(SPE_MAIL_MSG.MAIL_OFF);

    const { paket } = await fetchPaket(knex, tenantId, paketId);
    void paket;

    /** Hanya vendor yang memang di paket. */
    const allowed = (await knex('paket_vendor')
        .where({ paket_id: paketId, tenant_id: tenantId })
        .whereIn('vendor_id', vendorIds)
        .pluck('vendor_id')) as string[];
    const allowedSet = new Set(allowed.map(String));

    let okCount = 0;
    let failCount = 0;
    const results: { vendor_id: string; ok: boolean; message?: string }[] = [];

    for (const vendorId of vendorIds) {
        if (!allowedSet.has(vendorId)) {
            failCount += 1;
            results.push({ vendor_id: vendorId, ok: false, message: 'Bukan vendor paket.' });
            continue;
        }
        const undanganId = await ensureUndangan(knex, tenantId, paketId, vendorId, ctx.userId);
        const vendor = (await knex('vendor').where({ vendor_id: vendorId }).first('vendor_email', 'vendor_nama')) as
            | Record<string, unknown>
            | undefined;
        const email = String(vendor?.vendor_email ?? '').trim();
        const hasCol = await hasEmailStatusCol(knex);
        if (!email || !email.includes('@')) {
            failCount += 1;
            const patch: Record<string, unknown> = {
                updated_by: ctx.userId,
                updated_at: knex.fn.now(),
            };
            if (hasCol) {
                patch.tender_undangan_email_status = 'gagal';
                patch.tender_undangan_email_error = SPE_MAIL_MSG.NO_EMAIL;
            }
            await knex('tender_undangan').where({ tender_undangan_id: undanganId }).update(patch);
            results.push({ vendor_id: vendorId, ok: false, message: SPE_MAIL_MSG.NO_EMAIL });
            continue;
        }

        const sent = await sendEprocMail(email, subjek, isi);
        if (sent) {
            okCount += 1;
            const patch: Record<string, unknown> = {
                tender_undangan_diundang_pada: knex.fn.now(),
                updated_by: ctx.userId,
                updated_at: knex.fn.now(),
            };
            if (hasCol) {
                patch.tender_undangan_email_status = 'terkirim';
                patch.tender_undangan_email_pada = knex.fn.now();
                patch.tender_undangan_email_error = null;
            }
            await knex('tender_undangan').where({ tender_undangan_id: undanganId }).update(patch);
            results.push({ vendor_id: vendorId, ok: true });
        } else {
            failCount += 1;
            const patch: Record<string, unknown> = {
                updated_by: ctx.userId,
                updated_at: knex.fn.now(),
            };
            if (hasCol) {
                patch.tender_undangan_email_status = 'gagal';
                patch.tender_undangan_email_error = 'Pengiriman email gagal.';
            }
            await knex('tender_undangan').where({ tender_undangan_id: undanganId }).update(patch);
            results.push({ vendor_id: vendorId, ok: false, message: 'Pengiriman email gagal.' });
        }
    }

    const message =
        failCount === 0
            ? `Email terkirim ke ${okCount} penyedia.`
            : `Terkirim ${okCount}, gagal ${failCount}. Periksa status pada daftar penerima.`;

    return {
        result: { ok: true, terkirim: okCount, gagal: failCount, results },
        message,
    };
}

/** Picklist master vendor (belum di paket). */
export async function picklistVendor(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const keyword = String(params.keyword ?? '').trim();
    const limit = Math.min(Math.max(Number(params.limit) || 20, 1), 50);

    let q = knex('vendor as v').where(function () {
        this.whereNull('v.tenant_id').orWhere('v.tenant_id', tenantId);
    });
    // Hindari yang sudah di paket
    if (paketId && UUID_RE.test(paketId)) {
        q = q.whereNotIn('v.vendor_id', knex('paket_vendor').where({ paket_id: paketId, tenant_id: tenantId }).select('vendor_id'));
    }
    q = applyKeywordIlike(q, keyword, ['v.vendor_nama', 'v.vendor_kode', 'v.vendor_email', 'v.vendor_npwp']);
    const rows = (await q
        .select('v.vendor_id', 'v.vendor_nama', 'v.vendor_kode', 'v.vendor_email')
        .orderBy('v.vendor_nama', 'asc')
        .limit(limit)) as Record<string, unknown>[];

    return rows.map((r) => ({
        vendor_id: String(r.vendor_id),
        vendor_nama: String(r.vendor_nama ?? ''),
        vendor_kode: r.vendor_kode ? String(r.vendor_kode) : null,
        vendor_email: r.vendor_email ? String(r.vendor_email) : null,
        label: `${r.vendor_nama ?? ''}${r.vendor_kode ? ` (${r.vendor_kode})` : ''}${r.vendor_email ? ` · ${r.vendor_email}` : ''}`,
    }));
}
