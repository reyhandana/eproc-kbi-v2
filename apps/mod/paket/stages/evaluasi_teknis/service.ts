import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { audit, isVendorActor, tenantOf, type DispatchCtx as AanwijzingCtx } from '../common.js';
import { MD_TABLE } from '../../../_shared/eprocMdHelpers.js';
import { requireUuid } from '../../helpers.js';
import {
    PNL_MSG,
    angkaNilai,
    cekFinal,
    cekNilaiRange,
    cekStruktur,
    rankPenyedia,
    skorSub,
    totalSkor,
    type PnlHead,
    type PnlNilai,
} from './math.js';
import { errValidate } from '../../../_shared/fwUserFacingErrors.js';

/** Context dispatcher modul (sama dengan aanwijzing). */
export type PnlCtx = AanwijzingCtx;

/** Pesan pengguna penilaian teknis. */
const MSG = {
    NOT_AVAILABLE: 'Data penilaian teknis belum tersedia. Hubungi administrator.',
    TAHAP_NOT_FOUND: 'Tahap evaluasi teknis tidak ditemukan.',
    STAFF_ONLY: 'Fitur ini hanya untuk panitia pengadaan.',
    FINAL: 'Penilaian sudah final. Buka kembali penilaian untuk mengubahnya.',
    BUKAN_FINAL: 'Penilaian belum final.',
    SUDAH_DITETAPKAN: 'Pemenang sudah ditetapkan, penilaian tidak dapat dibuka kembali.',
    REQUIRED: 'Lengkapi isian yang wajib.',
} as const;

/** Pola UUID untuk membedakan id yang sudah tersimpan dari id sementara ("new-…"). */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['evaluasi_penilaian', 'evaluasi_penilaian_head', 'evaluasi_penilaian_sub', 'evaluasi_penilaian_nilai', 'evaluasi_hasil']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(MSG.NOT_AVAILABLE);
        }
    }
}

/** Hanya panitia (bukan penyedia) yang boleh memakai fitur ini. */
async function assertStaff(knex: Knex, ctx: PnlCtx): Promise<void> {
    if (await isVendorActor(knex, ctx.userId)) {
        throw errValidate(MSG.STAFF_ONLY);
    }
}

/** Tahap evaluasi_teknis milik tenant beserta data paket. */
async function loadTahap(knex: Knex, tenantId: string, paketTahapId: string) {
    const row = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId, 't.tahap_kode': 'evaluasi_teknis' })
        .first('pt.paket_tahap_id', 'pt.paket_id', 'p.paket_judul', 'p.paket_kode', 'p.paket_hps')) as
        | { paket_tahap_id: string; paket_id: string; paket_judul: string; paket_kode: string | null; paket_hps: string | null }
        | undefined;
    if (!row) {
        throw errValidate(MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Peserta penilaian: penyedia yang mengirim penawaran dan tidak dinyatakan "tidak lengkap" pada pemeriksaan SPH (hanya nama). */
async function loadPeserta(knex: Knex, tenantId: string, paketId: string): Promise<{ vendor_id: string; vendor_nama: string }[]> {
    const hasPem = await knex.schema.hasTable('penawaran_pemeriksaan');
    const res = await knex.raw(
        `SELECT DISTINCT v.vendor_id, v.vendor_nama
           FROM bidding_submission s
           JOIN bidding_ronde r ON r.bidding_ronde_id = s.bidding_ronde_id
           JOIN paket_tahap pt ON pt.paket_tahap_id = r.paket_tahap_id
           JOIN vendor v ON v.vendor_id = s.vendor_id
          WHERE pt.paket_id = ? AND s.tenant_id = ?
            ${hasPem ? `AND NOT EXISTS (
                SELECT 1 FROM penawaran_pemeriksaan pp
                  JOIN paket_tahap pt2 ON pt2.paket_tahap_id = pp.paket_tahap_id
                  JOIN ${MD_TABLE.tahap} t2 ON t2.tahap_id = pt2.tahap_id AND t2.tahap_kode = 'penawaran_harga'
                 WHERE pt2.paket_id = pt.paket_id AND pp.vendor_id = s.vendor_id AND pp.pemeriksaan_status = 'tidak_lengkap')` : ''}
          ORDER BY v.vendor_nama ASC`,
        [paketId, tenantId],
    );
    return (res.rows ?? []) as { vendor_id: string; vendor_nama: string }[];
}

/** Matriks tersimpan: parameter + sub (terurut) dan peta nilai. */
async function loadMatriks(knex: Knex, tenantId: string, paketId: string): Promise<{ heads: PnlHead[]; nilai: PnlNilai }> {
    const heads = (await knex('evaluasi_penilaian_head').where({ paket_id: paketId, tenant_id: tenantId }).orderBy('urutan', 'asc').select('evaluasi_penilaian_head_id as id', 'penilaian_text', 'bobot_pct')) as { id: string; penilaian_text: string; bobot_pct: string }[];
    const ids = heads.map((h) => h.id);
    const subs = ids.length
        ? ((await knex('evaluasi_penilaian_sub').whereIn('evaluasi_penilaian_head_id', ids).orderBy('urutan', 'asc').select('evaluasi_penilaian_sub_id as id', 'evaluasi_penilaian_head_id as head_id', 'penilaian_text', 'nilai_ref')) as { id: string; head_id: string; penilaian_text: string; nilai_ref: string | null }[])
        : [];
    const subIds = subs.map((s) => s.id);
    const nilaiRows = subIds.length
        ? ((await knex('evaluasi_penilaian_nilai').whereIn('evaluasi_penilaian_sub_id', subIds).select('evaluasi_penilaian_sub_id as sub_id', 'vendor_id', 'nilai')) as { sub_id: string; vendor_id: string; nilai: string | null }[])
        : [];
    const nilai: PnlNilai = {};
    for (const n of nilaiRows) {
        nilai[`${n.sub_id}_${n.vendor_id}`] = n.nilai === null ? null : Number(n.nilai);
    }
    return {
        heads: heads.map((h) => ({
            id: h.id,
            penilaian_text: h.penilaian_text,
            bobot_pct: Number(h.bobot_pct),
            subs: subs.filter((s) => s.head_id === h.id).map((s) => ({ id: s.id, penilaian_text: s.penilaian_text, nilai_ref: s.nilai_ref === null ? null : Number(s.nilai_ref) })),
        })),
        nilai,
    };
}

/** Baris header penilaian paket (dibuat bila belum ada). */
async function ensureHeader(knex: Knex, ctx: PnlCtx, tenantId: string, paketId: string): Promise<Record<string, unknown>> {
    const found = (await knex('evaluasi_penilaian').where({ paket_id: paketId }).first()) as Record<string, unknown> | undefined;
    if (found) {
        return found;
    }
    await knex('evaluasi_penilaian').insert({ evaluasi_penilaian_id: randomUUID(), tenant_id: tenantId, paket_id: paketId, created_by: ctx.userId, updated_by: ctx.userId }).onConflict('paket_id').ignore();
    return (await knex('evaluasi_penilaian').where({ paket_id: paketId }).first()) as Record<string, unknown>;
}

/** Normalisasi payload matriks dari klien (id sementara dipertahankan untuk pemetaan nilai). */
function parseMatriks(rawHeads: unknown, rawNilai: unknown): { heads: PnlHead[]; nilai: PnlNilai } {
    const heads: PnlHead[] = (Array.isArray(rawHeads) ? rawHeads : []).map((h) => {
        const o = (h ?? {}) as Record<string, unknown>;
        return {
            id: String(o.id ?? ''),
            penilaian_text: String(o.penilaian_text ?? '').trim().slice(0, 255),
            bobot_pct: Number(o.bobot_pct ?? 0),
            subs: (Array.isArray(o.subs) ? o.subs : []).map((s) => {
                const so = (s ?? {}) as Record<string, unknown>;
                return { id: String(so.id ?? ''), penilaian_text: String(so.penilaian_text ?? '').trim().slice(0, 255), nilai_ref: angkaNilai(so.nilai_ref) };
            }),
        };
    });
    const nilai: PnlNilai = {};
    if (rawNilai && typeof rawNilai === 'object') {
        for (const [k, v] of Object.entries(rawNilai as Record<string, unknown>)) {
            nilai[k] = angkaNilai(v);
        }
    }
    return { heads, nilai };
}

/** Detail penilaian satu paket: matriks, peserta, status. */
export async function penilaianGet(knex: Knex, ctx: PnlCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, MSG.REQUIRED));
    const header = (await knex('evaluasi_penilaian').where({ paket_id: tahap.paket_id }).first()) as Record<string, unknown> | undefined;
    const { heads, nilai } = await loadMatriks(knex, tenantId, tahap.paket_id);
    const peserta = await loadPeserta(knex, tenantId, tahap.paket_id);
    const ditetapkan = (await knex.schema.hasTable('penetapan'))
        ? Boolean(await knex('penetapan').where({ paket_id: tahap.paket_id, penetapan_status: 'ditetapkan' }).first('penetapan_id'))
        : false;
    return {
        paket: { paket_judul: tahap.paket_judul, paket_kode: tahap.paket_kode, paket_hps: tahap.paket_hps },
        status: String(header?.penilaian_status ?? 'draf'),
        catatan: header?.penilaian_catatan ?? null,
        difinalkan_pada: header?.difinalkan_pada ?? null,
        heads,
        nilai,
        peserta,
        sudah_ditetapkan: ditetapkan,
    };
}

/** Simpan matriks (draf): sinkronkan parameter/sub (id tersimpan dipertahankan, yang dibuang dihapus) lalu nilai; skor dihitung server. */
export async function penilaianSimpan(knex: Knex, ctx: PnlCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, MSG.REQUIRED));
    const header = await ensureHeader(knex, ctx, tenantId, tahap.paket_id);
    if (header.penilaian_status === 'final') {
        throw errValidate(MSG.FINAL);
    }
    const { heads, nilai } = parseMatriks(params.heads, params.nilai);
    const galat = cekStruktur(heads) ?? cekNilaiRange(nilai);
    if (galat) {
        throw errValidate(galat);
    }
    const peserta = await loadPeserta(knex, tenantId, tahap.paket_id);
    const pesertaIds = new Set(peserta.map((p) => p.vendor_id));
    const subIdMap = new Map<string, string>();

    await knex.transaction(async (trx) => {
        const existingHeads = (await trx('evaluasi_penilaian_head').where({ paket_id: tahap.paket_id }).pluck('evaluasi_penilaian_head_id')) as string[];
        // Sub yang sah dipakai ulang hanya milik paket ini (id asing dari klien dianggap baru).
        const ownSubIds = new Set((await trx('evaluasi_penilaian_sub').whereIn('evaluasi_penilaian_head_id', existingHeads).pluck('evaluasi_penilaian_sub_id')) as string[]);
        const keepHeads = new Set<string>();
        const keepSubs = new Set<string>();
        for (let hi = 0; hi < heads.length; hi++) {
            const h = heads[hi]!;
            const headId = UUID_RE.test(h.id) && existingHeads.includes(h.id) ? h.id : randomUUID();
            keepHeads.add(headId);
            const vals = { penilaian_text: h.penilaian_text, bobot_pct: h.bobot_pct, urutan: hi + 1 };
            if (existingHeads.includes(headId)) {
                await trx('evaluasi_penilaian_head').where({ evaluasi_penilaian_head_id: headId }).update(vals);
            } else {
                await trx('evaluasi_penilaian_head').insert({ evaluasi_penilaian_head_id: headId, tenant_id: tenantId, paket_id: tahap.paket_id, created_by: ctx.userId, ...vals });
            }
            for (let si = 0; si < h.subs.length; si++) {
                const s = h.subs[si]!;
                const known = UUID_RE.test(s.id) && ownSubIds.has(s.id);
                const subId = known ? s.id : randomUUID();
                subIdMap.set(s.id, subId);
                keepSubs.add(subId);
                const sv = { evaluasi_penilaian_head_id: headId, penilaian_text: s.penilaian_text, nilai_ref: s.nilai_ref, urutan: si + 1 };
                if (known) {
                    await trx('evaluasi_penilaian_sub').where({ evaluasi_penilaian_sub_id: subId }).update(sv);
                } else {
                    await trx('evaluasi_penilaian_sub').insert({ evaluasi_penilaian_sub_id: subId, tenant_id: tenantId, created_by: ctx.userId, ...sv });
                }
            }
        }
        // Buang sub lalu parameter yang tidak ada lagi (nilai ikut terhapus lewat FK cascade).
        const allSubs = (await trx('evaluasi_penilaian_sub').whereIn('evaluasi_penilaian_head_id', existingHeads).pluck('evaluasi_penilaian_sub_id')) as string[];
        const dropSubs = allSubs.filter((id) => !keepSubs.has(id));
        if (dropSubs.length) await trx('evaluasi_penilaian_sub').whereIn('evaluasi_penilaian_sub_id', dropSubs).del();
        const dropHeads = existingHeads.filter((id) => !keepHeads.has(id));
        if (dropHeads.length) await trx('evaluasi_penilaian_head').whereIn('evaluasi_penilaian_head_id', dropHeads).del();

        // Nilai: hanya untuk peserta; kosong → hapus; skor per sub dihitung server.
        const headBySub = new Map<string, PnlHead>();
        for (const h of heads) for (const s of h.subs) headBySub.set(subIdMap.get(s.id) ?? s.id, h);
        for (const [key, raw] of Object.entries(nilai)) {
            const cut = key.indexOf('_');
            if (cut < 0) continue;
            const subId = subIdMap.get(key.slice(0, cut));
            const vendorId = key.slice(cut + 1);
            if (!subId || !pesertaIds.has(vendorId)) continue;
            const n = angkaNilai(raw);
            if (n === null) {
                await trx('evaluasi_penilaian_nilai').where({ evaluasi_penilaian_sub_id: subId, vendor_id: vendorId }).del();
                continue;
            }
            const score = skorSub(headBySub.get(subId)!, n);
            await trx('evaluasi_penilaian_nilai')
                .insert({ evaluasi_penilaian_nilai_id: randomUUID(), tenant_id: tenantId, evaluasi_penilaian_sub_id: subId, vendor_id: vendorId, nilai: n, score, created_by: ctx.userId, updated_by: ctx.userId })
                .onConflict(['evaluasi_penilaian_sub_id', 'vendor_id'])
                .merge({ nilai: n, score, updated_by: ctx.userId, updated_at: knex.fn.now() });
        }
        await trx('evaluasi_penilaian').where({ paket_id: tahap.paket_id }).update({ penilaian_catatan: params.catatan === undefined ? header.penilaian_catatan : String(params.catatan ?? '').trim() || null, updated_by: ctx.userId, updated_at: knex.fn.now() });
    });
    await audit(knex, ctx, tenantId, 'evaluasi_penilaian', tahap.paket_id, 'simpan', null, { parameter: heads.length });
    return { result: { ok: true }, message: 'Penilaian disimpan sebagai draf.' };
}

/** Finalisasi: validasi lengkap, kunci data, dan salin peringkat + hasil akhir ke evaluasi_hasil. */
export async function penilaianFinal(knex: Knex, ctx: PnlCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, MSG.REQUIRED));
    const header = await ensureHeader(knex, ctx, tenantId, tahap.paket_id);
    if (header.penilaian_status === 'final') {
        throw errValidate(MSG.FINAL);
    }
    const { heads, nilai } = await loadMatriks(knex, tenantId, tahap.paket_id);
    const peserta = await loadPeserta(knex, tenantId, tahap.paket_id);
    const galat = cekFinal(heads, peserta.map((p) => p.vendor_id), nilai);
    if (galat) {
        throw errValidate(galat);
    }
    const totals = peserta.map((p) => ({ vendor_id: p.vendor_id, total: totalSkor(heads, p.vendor_id, nilai) }));
    const ranks = rankPenyedia(totals);
    await knex.transaction(async (trx) => {
        for (const t of totals) {
            await trx('evaluasi_hasil')
                .insert({
                    evaluasi_hasil_id: randomUUID(),
                    tenant_id: tenantId,
                    paket_id: tahap.paket_id,
                    vendor_id: t.vendor_id,
                    evaluasi_hasil_nilai_akhir: t.total,
                    evaluasi_hasil_rank: ranks[t.vendor_id],
                    evaluasi_hasil_detail: JSON.stringify({ sumber: 'penilaian_teknis', total: t.total, rank: ranks[t.vendor_id] }),
                    evaluasi_hasil_dihitung_pada: knex.fn.now(),
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                })
                .onConflict(['paket_id', 'vendor_id'])
                .merge({
                    evaluasi_hasil_nilai_akhir: t.total,
                    evaluasi_hasil_rank: ranks[t.vendor_id],
                    evaluasi_hasil_detail: JSON.stringify({ sumber: 'penilaian_teknis', total: t.total, rank: ranks[t.vendor_id] }),
                    evaluasi_hasil_dihitung_pada: knex.fn.now(),
                    updated_by: ctx.userId,
                    updated_at: knex.fn.now(),
                });
        }
        await trx('evaluasi_penilaian').where({ paket_id: tahap.paket_id }).update({ penilaian_status: 'final', difinalkan_oleh: ctx.userId, difinalkan_pada: knex.fn.now(), updated_by: ctx.userId, updated_at: knex.fn.now() });
    });
    await audit(knex, ctx, tenantId, 'evaluasi_penilaian', tahap.paket_id, 'final', null, { peserta: peserta.length });
    return { result: { ok: true, peringkat: ranks }, message: 'Penilaian difinalkan dan hasil evaluasi diperbarui.' };
}

/** Buka kembali penilaian final (selama pemenang belum ditetapkan); snapshot sumber penilaian teknis dihapus. */
export async function penilaianBuka(knex: Knex, ctx: PnlCtx, params: Record<string, unknown>) {
    await assertTables(knex);
    await assertStaff(knex, ctx);
    const tenantId = tenantOf(ctx);
    const tahap = await loadTahap(knex, tenantId, requireUuid(params.paket_tahap_id, MSG.REQUIRED));
    const header = (await knex('evaluasi_penilaian').where({ paket_id: tahap.paket_id }).first()) as Record<string, unknown> | undefined;
    if (!header || header.penilaian_status !== 'final') {
        throw errValidate(MSG.BUKAN_FINAL);
    }
    if ((await knex.schema.hasTable('penetapan')) && (await knex('penetapan').where({ paket_id: tahap.paket_id, penetapan_status: 'ditetapkan' }).first('penetapan_id'))) {
        throw errValidate(MSG.SUDAH_DITETAPKAN);
    }
    await knex.transaction(async (trx) => {
        await trx('evaluasi_hasil').where({ paket_id: tahap.paket_id }).whereRaw("evaluasi_hasil_detail->>'sumber' = 'penilaian_teknis'").del();
        await trx('evaluasi_penilaian').where({ paket_id: tahap.paket_id }).update({ penilaian_status: 'draf', difinalkan_oleh: null, difinalkan_pada: null, updated_by: ctx.userId, updated_at: knex.fn.now() });
    });
    await audit(knex, ctx, tenantId, 'evaluasi_penilaian', tahap.paket_id, 'buka', null, null);
    return { result: { ok: true }, message: 'Penilaian dibuka kembali.' };
}

// Konstanta pesan dipakai ulang oleh tes/skenario.
export { PNL_MSG };
