/** Tahap milestone perjalanan pengadaan (tampilan request-view). */
export const REQUEST_MILESTONE_STEPS = [
    { id: 'rencana', label: 'Rencana Pengadaan' },
    { id: 'pr', label: 'Purchase Request' },
    { id: 'pengadaan', label: 'Pengadaan' },
    { id: 'kontrak', label: 'Kontrak' },
    { id: 'pekerjaan', label: 'Pekerjaan' },
    { id: 'selesai', label: 'Selesai' },
] as const;

const PAKET_LEPAS = new Set(['ditolak', 'dibatalkan', 'tender_ulang', 'batal']);

/** Paket aktif terkait PR (bukan batal/tender ulang). */
function linkedPakets(detail: Record<string, unknown> | null | undefined): Record<string, unknown>[] {
    if (!detail || !Array.isArray(detail.proc_req)) return [];
    return (detail.proc_req as Record<string, unknown>[]).filter(
        (p) => p && !PAKET_LEPAS.has(String(p.proc_req_status ?? '').trim()),
    );
}

/**
 * Indeks tahap aktif (0–5). Tahap sebelumnya = selesai, sesudahnya = belum aktif.
 * Sumber: plan_item, status request, paket terkait; kontrak/pekerjaan dari hint opsional API.
 */
export function resolveRequestMilestoneActiveIndex(detail: Record<string, unknown> | null | undefined): number {
    if (!detail) return 1;

    const hint = String(detail.milestone_stage ?? detail.procurement_milestone ?? '').trim().toLowerCase();
    const hintMap: Record<string, number> = {
        rencana: 0,
        rencana_pengadaan: 0,
        pr: 1,
        purchase_request: 1,
        pengadaan: 2,
        kontrak: 3,
        pekerjaan: 4,
        selesai: 5,
    };
    if (hint && hint in hintMap) return hintMap[hint];

    const pakets = linkedPakets(detail);
    const statuses = pakets.map((p) => String(p.proc_req_status ?? '').trim());

    if (statuses.some((s) => s === 'selesai') && pakets.length > 0 && statuses.every((s) => s === 'selesai')) {
        return 5;
    }

    const contractStatus = String(detail.contract_status ?? '').trim().toLowerCase();
    if (contractStatus === 'active' || contractStatus === 'berjalan') return 4;
    if (contractStatus === 'draft' || contractStatus === 'signed' || contractStatus === 'aktif') return 3;
    if (detail.contract_id) return 3;

    const pengadaanActive = new Set(['draft', 'pending', 'published', 'berjalan', 'evaluasi', 'disetujui', 'review']);
    if (statuses.some((s) => pengadaanActive.has(s))) return 2;

    const reqStatus = String(detail.request_status ?? '').trim();
    const hasPlan = Boolean(detail.plan_item_id || detail.plan_item);
    if (hasPlan && (reqStatus === 'draft' || reqStatus === 'dikembalikan')) return 0;

    return 1;
}

type AktivitasRow = { waktu?: unknown; fase?: unknown };

/** Ambil tanggal paling awal dari daftar aktivitas. */
function earliestWaktu(rows: AktivitasRow[]): string | null {
    let best: string | null = null;
    let min = Infinity;
    for (const r of rows) {
        const ms = Date.parse(String(r.waktu ?? ''));
        if (!Number.isFinite(ms) || ms >= min) continue;
        min = ms;
        best = String(r.waktu);
    }
    return best;
}

/** Ambil tanggal paling akhir dari daftar aktivitas. */
function latestWaktu(rows: AktivitasRow[]): string | null {
    let best: string | null = null;
    let max = -Infinity;
    for (const r of rows) {
        const ms = Date.parse(String(r.waktu ?? ''));
        if (!Number.isFinite(ms) || ms <= max) continue;
        max = ms;
        best = String(r.waktu);
    }
    return best;
}

/** Tanggal tampilan per tahap (null = belum ada / tahap mendatang). */
export function resolveRequestMilestoneDates(
    detail: Record<string, unknown> | null | undefined,
    aktivitas: AktivitasRow[] = [],
): (string | null)[] {
    const pick = (v: unknown) => {
        const s = String(v ?? '').trim();
        return s || null;
    };
    const plan = detail?.plan_item as Record<string, unknown> | undefined;
    const prActs = aktivitas.filter((a) => String(a.fase ?? 'pr') === 'pr');
    const paketActs = aktivitas.filter((a) => String(a.fase ?? '') === 'paket');
    const pakets = linkedPakets(detail);

    return [
        pick(plan?.created_at ?? plan?.updated_at),
        pick(detail?.request_tanggal ?? detail?.created_at ?? earliestWaktu(prActs)),
        pakets.length ? pick(earliestWaktu(paketActs) ?? detail?.updated_at) : null,
        pick(detail?.contract_mulai ?? detail?.contract_tanggal),
        pick(detail?.contract_progress_at ?? detail?.contract_updated_at),
        pakets.every((p) => String(p.proc_req_status) === 'selesai')
            ? pick(latestWaktu(paketActs) ?? detail?.updated_at)
            : pick(detail?.request_selesai_pada),
    ];
}

/** Target tautan View pada tahap milestone. */
export type MilestoneViewTarget =
    | { type: 'plan'; plan_item_id: string }
    | { type: 'paket'; proc_req_id: string; proc_req_judul: string; proc_req_nomor: string }
    | { type: 'contract'; contract_id: string; contract_title: string };

type MilestoneStepId = (typeof REQUEST_MILESTONE_STEPS)[number]['id'];

/** Tautan View bila tahap sudah ada datanya (RUP / paket / kontrak). */
export function resolveRequestMilestoneView(
    detail: Record<string, unknown> | null | undefined,
    stepId: MilestoneStepId,
): MilestoneViewTarget | null {
    if (!detail) return null;
    switch (stepId) {
        case 'rencana': {
            const plan = detail.plan_item as Record<string, unknown> | undefined;
            const id = String(detail.plan_item_id ?? plan?.plan_item_id ?? '').trim();
            return id ? { type: 'plan', plan_item_id: id } : null;
        }
        case 'pr':
            return null;
        case 'pengadaan': {
            const p = linkedPakets(detail)[0];
            const id = String(p?.proc_req_id ?? '').trim();
            if (!id) return null;
            return {
                type: 'paket',
                proc_req_id: id,
                proc_req_judul: String(p?.proc_req_judul ?? ''),
                proc_req_nomor: String(p?.proc_req_nomor ?? ''),
            };
        }
        case 'kontrak':
        case 'pekerjaan': {
            const id = String(detail.contract_id ?? '').trim();
            if (!id) return null;
            return {
                type: 'contract',
                contract_id: id,
                contract_title: String(detail.contract_title ?? detail.contract_nomor ?? ''),
            };
        }
        case 'selesai':
            return null;
        default: {
            const _n: never = stepId;
            return _n;
        }
    }
}

/** Status visual tiap baris milestone. */
export function milestoneStepStates(activeIndex: number): ('done' | 'active' | 'upcoming')[] {
    const n = REQUEST_MILESTONE_STEPS.length;
    const idx = Math.min(Math.max(0, activeIndex), n - 1);
    return REQUEST_MILESTONE_STEPS.map((_, i) => {
        if (i < idx) return 'done';
        if (i === idx) return 'active';
        return 'upcoming';
    });
}
