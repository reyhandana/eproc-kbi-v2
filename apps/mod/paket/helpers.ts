import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Status header paket. */
export type PaketStatus =
    | 'draft'
    | 'published'
    | 'berjalan'
    | 'evaluasi'
    | 'selesai'
    | 'dibatalkan'
    | 'tender_ulang';

/** Status instance paket_tahap. */
export type PaketTahapStatus = 'pending' | 'ongoing' | 'closed' | 'skipped';

/** Action lifecycle stage di dispatcher. */
export type StageLifecycleAction = 'open' | 'submit' | 'close' | 'summary';

/** Baris metode_tahap untuk materialisasi. */
export type MetodeTahapRow = {
    tahap_id: string;
    metode_tahap_urutan: number;
    metode_tahap_wajib?: boolean | number | string | null;
    metode_tahap_default?: boolean | number | string | null;
    metode_tahap_tampil_vendor?: boolean | number | string | null;
};

/** Baris hasil materialisasi siap insert ke paket_tahap. */
export type MaterializedPaketTahap = {
    tahap_id: string;
    paket_tahap_urutan: number;
    metode_tahap_wajib: boolean;
    metode_tahap_tampil_vendor: boolean;
};

/** Input resolusi evaluasi_metode_id. */
export type ResolveEvaluasiMetodeInput = {
    /** Dari metode.evaluasi_metode_id. */
    metodeEvaluasiMetodeId?: string | null;
    /** Dari jenis_pengadaan.evaluasi_metode_id (opsional payload). */
    jenisEvaluasiMetodeId?: string | null;
    /** Override eksplisit di params insert/ubah. */
    payloadEvaluasiMetodeId?: string | null;
};

/** Tahap + flag wajib untuk keputusan selesai / skip. */
export type TahapWajibStatus = {
    paket_tahap_id?: string;
    paket_tahap_status: string;
    paket_tahap_urutan?: number;
    metode_tahap_wajib: boolean;
    tahap_kode?: string;
};

/** Pesan validasi domain paket untuk pengguna. */
export const PAKET_MSG = {
    NOT_FOUND: 'Data paket tidak ditemukan.',
    TAHAP_NOT_FOUND: 'Data tahap paket tidak ditemukan.',
    NOT_AVAILABLE: 'Data paket belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    SOURCE_REQUIRED: 'Pilih minimal satu request dan/atau item rencana (plan).',
    REQUEST_REQUIRED: 'Request wajib dipilih bila tidak memakai item rencana.',
    REQUEST_NOT_FOUND: 'Request tidak ditemukan.',
    REQUEST_STATUS: 'Paket hanya dapat dibentuk dari request yang sudah disetujui.',
    PLAN_ITEM_NOT_FOUND: 'Item rencana tidak ditemukan.',
    PLAN_ITEM_STATUS: 'Paket dari rencana hanya dari RUP berstatus draf atau disetujui.',
    METODE_REQUIRED: 'Metode pengadaan wajib dipilih untuk membentuk paket.',
    METODE_TAHAP_EMPTY:
        'Tidak ada tahap default pada metode ini. Tandai tahap sebagai default di Pemetaan Metode–Tahap.',
    EVALUASI_METODE_REQUIRED: 'Profil metode evaluasi wajib dipilih.',
    EVALUASI_METODE_LOCKED: 'Profil evaluasi tidak dapat diubah setelah evaluasi berjalan.',
    PUBLISH_STATUS: 'Hanya paket berstatus draf yang dapat diterbitkan.',
    STAGE_STATUS_OPEN: 'Hanya tahap berstatus menunggu yang dapat dibuka.',
    STAGE_STATUS_CLOSE: 'Tahap tidak dapat ditutup dari status saat ini.',
    STAGE_SKIP_NOT_OPTIONAL: 'Hanya tahap opsional yang dapat dilewati.',
    STAGE_SKIP_STATUS: 'Lewati tahap hanya untuk tahap yang masih menunggu.',
    STAGE_VALIDATE: 'Tahap belum siap ditutup.',
    STAGE_MODULE_MISSING: 'Modul tahap belum terdaftar. Hubungi administrator.',
    DOKUMEN_REQUIRED: 'Jenis dan tautan dokumen wajib diisi.',
    DOKUMEN_HPS_RAHASIA: 'Dokumen HPS wajib bersifat rahasia.',
    DOKUMEN_NOT_FOUND: 'Dokumen paket tidak ditemukan.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
} as const;

/** Kode tahap katalog kanonik (remap 268) yang punya mesin/stub di paket. */
export const MVP_STAGE_CODES = [
    'pengumuman',
    'kualifikasi',
    'aanwijzing',
    'beauty_contest',
    'bidding',
    'evaluasi',
    'klarifikasi_negosiasi',
    'reverse_auction',
    'penetapan_pemenang',
    'masa_sanggah',
    'kontrak',
] as const;

/** UUID string wajib. */
export function requireUuid(value: unknown, message: string = PAKET_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    const uuidRe =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRe.test(text)) {
        throw errValidate(message);
    }
    return text;
}

/** Teks wajib, trim. */
export function requireText(value: unknown, message: string = PAKET_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID opsional — kosong → null. */
export function parseOptionalUuid(value: unknown): string | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    return requireUuid(value);
}

/** Metode paket: pilihan Tim Pengadaan mengalahkan request unit. */
export function resolvePaketMetodeId(payloadMetodeId: unknown, requestMetodeId: unknown): string {
    const fromPayload = parseOptionalUuid(payloadMetodeId);
    if (fromPayload) {
        return fromPayload;
    }
    const fromRequest = parseOptionalUuid(requestMetodeId);
    if (fromRequest) {
        return fromRequest;
    }
    throw errValidate(PAKET_MSG.METODE_REQUIRED);
}

/** Boolean dari kolom PG / payload. */
export function toBool(value: unknown, defaultValue = false): boolean {
    if (value === null || value === undefined) {
        return defaultValue;
    }
    if (typeof value === 'boolean') {
        return value;
    }
    if (typeof value === 'number') {
        return value !== 0;
    }
    const s = String(value).trim().toLowerCase();
    if (s === 't' || s === 'true' || s === '1' || s === 'yes') {
        return true;
    }
    if (s === 'f' || s === 'false' || s === '0' || s === 'no') {
        return false;
    }
    return defaultValue;
}

/**
 * Resolusi evaluasi_metode_id: metode → jenis_pengadaan → payload.
 * Mengembalikan null bila belum terisi (insert boleh null; ubah/validasi lain memutuskan).
 */
export function resolveEvaluasiMetodeId(input: ResolveEvaluasiMetodeInput): string | null {
    const fromMetode = String(input.metodeEvaluasiMetodeId ?? '').trim();
    if (fromMetode !== '') {
        return fromMetode;
    }
    const fromJenis = String(input.jenisEvaluasiMetodeId ?? '').trim();
    if (fromJenis !== '') {
        return fromJenis;
    }
    const fromPayload = String(input.payloadEvaluasiMetodeId ?? '').trim();
    if (fromPayload !== '') {
        return fromPayload;
    }
    return null;
}

/** Materialisasi baris paket_tahap dari metode_tahap (hanya yang default; urut ascending). */
export function materializePaketTahapRows(rows: MetodeTahapRow[]): MaterializedPaketTahap[] {
    const sorted = [...rows]
        .filter((row) => toBool(row.metode_tahap_default, true))
        .sort((a, b) => Number(a.metode_tahap_urutan) - Number(b.metode_tahap_urutan));
    return sorted.map((row) => ({
        tahap_id: String(row.tahap_id),
        paket_tahap_urutan: Number(row.metode_tahap_urutan),
        metode_tahap_wajib: toBool(row.metode_tahap_wajib, true),
        metode_tahap_tampil_vendor: toBool(row.metode_tahap_tampil_vendor, true),
    }));
}

/** Bangun action_id RBAC granular `stage_{tahap_kode}_{action}`. */
export function buildStageActionId(tahapKode: string, action: StageLifecycleAction): string {
    const kode = String(tahapKode ?? '').trim();
    if (kode === '') {
        throw errValidate(PAKET_MSG.REQUIRED_FIELD);
    }
    return `stage_${kode}_${action}`;
}

/**
 * Apakah close dengan skip diizinkan: tahap opsional + masih pending + flag skip.
 * Tahap wajib tidak boleh di-skip.
 */
export function canSkipOptionalTahap(opts: {
    metodeTahapWajib: boolean;
    status: string;
    skip: boolean;
}): { ok: boolean; reason?: string } {
    if (!opts.skip) {
        return { ok: false, reason: 'skip_not_requested' };
    }
    if (opts.metodeTahapWajib) {
        return { ok: false, reason: PAKET_MSG.STAGE_SKIP_NOT_OPTIONAL };
    }
    if (String(opts.status) !== 'pending') {
        return { ok: false, reason: PAKET_MSG.STAGE_SKIP_STATUS };
    }
    return { ok: true };
}

/**
 * activateNextStage: tahap pending berikutnya menurut urutan (tanpa auto-open).
 * Optional yang masih pending tetap dianggap kandidat berikutnya (user boleh skip nanti).
 */
export function resolveNextPendingTahap(
    tahapan: TahapWajibStatus[],
): TahapWajibStatus | null {
    const pending = tahapan
        .filter((t) => String(t.paket_tahap_status) === 'pending')
        .sort((a, b) => Number(a.paket_tahap_urutan ?? 0) - Number(b.paket_tahap_urutan ?? 0));
    return pending[0] ?? null;
}

/**
 * Paket boleh `selesai` bila semua tahap wajib closed;
 * tahap opsional boleh skipped atau closed (bukan pending/ongoing).
 */
export function shouldMarkPaketSelesai(tahapan: TahapWajibStatus[]): boolean {
    if (tahapan.length === 0) {
        return false;
    }
    for (const t of tahapan) {
        const status = String(t.paket_tahap_status);
        if (t.metode_tahap_wajib) {
            if (status !== 'closed') {
                return false;
            }
        } else if (status === 'pending' || status === 'ongoing') {
            return false;
        }
    }
    return true;
}

/** True bila paket sudah di zona evaluasi (tolak ubah profil). */
export function isEvaluasiMetodeLocked(opts: {
    paketStatus: string;
    hasEvaluasiTahapOngoingOrClosed: boolean;
}): boolean {
    const status = String(opts.paketStatus);
    if (status === 'evaluasi' || status === 'selesai') {
        return true;
    }
    return opts.hasEvaluasiTahapOngoingOrClosed;
}

/** Heuristik error unik/CHECK Postgres. */
export function isPgUniqueViolation(err: unknown): boolean {
    const code = String((err as { code?: string })?.code ?? '');
    return code === '23505';
}

/** Heuristik error CHECK Postgres. */
export function isPgCheckViolation(err: unknown): boolean {
    const code = String((err as { code?: string })?.code ?? '');
    return code === '23514';
}
