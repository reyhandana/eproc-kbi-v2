import { item } from './checklist.js';
import { kpiCard, safe } from '../stage-common.js';
import type { ChecklistItem, StageContext, StageEvaluation, StageHandler } from './types.js';

/** Masukan murni aturan tahap PO/SPK dan Kontrak. */
export type KontrakInput = {
    /** Kontrak paket (null = belum dibuat). */
    kontrak: {
        status: string;
        pola: string;
        nomor: string | null;
        nilai: number | null;
        vendor_nama: string;
    } | null;
    /** PO/SPK kontrak (null = belum diisi). */
    poSpk: { status: string; nominal: number | null } | null;
    /** Jumlah versi dokumen kontrak. */
    versi: number;
    /** Dokumen kontrak sudah ditandatangani elektronik. */
    tteSigned: boolean;
};

/** Format rupiah ringkas. */
const rupiah = (n: number | null) =>
    n == null ? '—' : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);

/** PO/SPK dianggap terbit bila statusnya issued/aktif/selesai. */
export const poSpkTerbit = (i: KontrakInput) => !!i.poSpk && ['issued', 'aktif', 'selesai'].includes(i.poSpk.status);

/** Kontrak dianggap resmi: sudah ditandatangani, atau pola SPK sederhana yang sudah ditutup. */
export function kontrakResmi(i: KontrakInput): boolean {
    if (!i.kontrak) return false;
    return i.tteSigned || (i.kontrak.pola === 'simple_spk' && i.kontrak.status === 'completed');
}

/** Checklist tutup tahap PO/SPK. */
export function poSpkChecklist(i: KontrakInput): ChecklistItem[] {
    return [
        item('kontrak', 'Draf kontrak untuk pemenang sudah dibuat', !!i.kontrak, { hint: 'Buat draf kontrak untuk penyedia pemenang di modul kontrak.' }),
        item('poSpk', 'PO/SPK sudah diterbitkan', poSpkTerbit(i), {
            hint: i.poSpk ? 'PO/SPK masih berstatus draf — terbitkan terlebih dahulu.' : 'Isi dan terbitkan PO/SPK pada kontrak.',
        }),
        item('nominal', 'Nominal PO/SPK terisi', (i.poSpk?.nominal ?? 0) > 0, { required: false, hint: 'Isi nominal PO/SPK.' }),
    ];
}

/** Checklist tutup tahap Kontrak. */
export function kontrakChecklist(i: KontrakInput): ChecklistItem[] {
    return [
        item('kontrak', 'Kontrak sudah dibuat', !!i.kontrak, { hint: 'Buat kontrak untuk penyedia pemenang di modul kontrak.' }),
        item('resmi', 'Kontrak sudah ditandatangani atau ditutup (SPK sederhana)', kontrakResmi(i), {
            hint: i.kontrak?.pola === 'simple_spk' ? 'Tutup kontrak SPK sederhana setelah dokumen diunggah.' : 'Tandatangani kontrak secara elektronik.',
        }),
        item('nomor', 'Nomor dan nilai kontrak terisi', !!i.kontrak?.nomor && (i.kontrak?.nilai ?? 0) > 0, {
            required: false,
            hint: 'Lengkapi nomor dan nilai kontrak.',
        }),
        item('versi', 'Dokumen kontrak diunggah', i.versi > 0, { required: false, hint: 'Unggah dokumen kontrak sebagai versi.' }),
    ];
}

/** Ringkasan umum (dipakai kedua tahap) dari masukan murni. */
function ringkasData(i: KontrakInput, mode: 'po_spk' | 'kontrak'): Record<string, unknown> {
    const k = i.kontrak;
    const base = [kpiCard('Penyedia', k?.vendor_nama ?? '—', k ? `Kontrak ${k.status}` : 'Kontrak belum dibuat')];
    if (mode === 'po_spk') {
        return {
            kpi: [
                ...base,
                kpiCard('PO/SPK', i.poSpk ? i.poSpk.status : 'Belum diisi', '', poSpkTerbit(i) ? 'success' : 'warn'),
                kpiCard('Nominal', rupiah(i.poSpk?.nominal ?? null)),
                kpiCard('Nilai kontrak', rupiah(k?.nilai ?? null)),
            ],
        };
    }
    return {
        kpi: [
            ...base,
            kpiCard('Nomor kontrak', k?.nomor || '—'),
            kpiCard('Nilai kontrak', rupiah(k?.nilai ?? null)),
            kpiCard('Penandatanganan', kontrakResmi(i) ? 'Selesai' : 'Belum', i.versi ? `${i.versi} versi dokumen` : 'Belum ada dokumen', kontrakResmi(i) ? 'success' : 'warn'),
        ],
    };
}

/** Evaluasi PO/SPK dari masukan murni. */
export const evaluatePoSpk = (i: KontrakInput): StageEvaluation => ({ data: ringkasData(i, 'po_spk'), checklist: poSpkChecklist(i) });
/** Evaluasi Kontrak dari masukan murni. */
export const evaluateKontrak = (i: KontrakInput): StageEvaluation => ({ data: ringkasData(i, 'kontrak'), checklist: kontrakChecklist(i) });

/** Muat masukan kontrak dari database (kontrak terbaru paket). */
export async function loadKontrakInput(c: StageContext): Promise<KontrakInput> {
    const { knex, tenantId, paketId } = c;
    const k = await safe(
        async () =>
            (
                await knex.raw(
                    `SELECT k.contract_id, k.contract_status, k.contract_pola_penutupan, k.contract_nomor, k.contract_nilai, v.vendor_nama
                       FROM contract k JOIN vendor v ON v.vendor_id = k.vendor_id
                      WHERE k.paket_id = ? AND k.instansi_id = ? ORDER BY k.created_at DESC LIMIT 1`,
                    [paketId, tenantId],
                )
            ).rows[0] as Record<string, unknown> | undefined,
        undefined,
    );
    if (!k) return { kontrak: null, poSpk: null, versi: 0, tteSigned: false };
    const kid = String(k.contract_id);
    const po = await safe(
        () => knex('po_spk').where({ contract_id: kid }).orderBy('created_at', 'desc').first('po_spk_status', 'po_spk_nominal') as Promise<Record<string, unknown> | undefined>,
        undefined,
    );
    const versi = await safe(
        async () => Number(((await knex('contract_version').where({ contract_id: kid }).count({ c: '*' }).first()) as { c?: string | number } | undefined)?.c ?? 0),
        0,
    );
    const tte = await safe(
        async () => !!(await knex('tte_dokumen').where({ tte_entitas: 'kontrak', tte_entitas_id: kid, tte_status: 'signed' }).first('tte_dokumen_id')),
        false,
    );
    return {
        kontrak: {
            status: String(k.contract_status ?? 'draft'),
            pola: String(k.contract_pola_penutupan ?? ''),
            nomor: k.contract_nomor ? String(k.contract_nomor) : null,
            nilai: k.contract_nilai == null ? null : Number(k.contract_nilai),
            vendor_nama: String(k.vendor_nama ?? ''),
        },
        poSpk: po ? { status: String(po.po_spk_status ?? 'draft'), nominal: po.po_spk_nominal == null ? null : Number(po.po_spk_nominal) } : null,
        versi,
        tteSigned: tte,
    };
}

/** Handler tahap PO/SPK pada registry kertas kerja. */
export const poSpkStage: StageHandler = { kode: 'po_spk', evaluate: async (c) => evaluatePoSpk(await loadKontrakInput(c)) };
/** Handler tahap Kontrak pada registry kertas kerja. */
export const kontrakStage: StageHandler = { kode: 'kontrak', evaluate: async (c) => evaluateKontrak(await loadKontrakInput(c)) };
