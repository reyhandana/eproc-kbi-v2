import { errValidate } from './fwUserFacingErrors.js';

/** Pesan validasi pelaksanaan kontrak untuk pengguna. */
export const CONTRACT_MSG = {
    STATUS_UNKNOWN: 'Status kontrak tidak dikenal.',
    WEIGHT_SUM: 'Total bobot milestone yang aktif harus 100%.',
    WEIGHT_INVALID: 'Bobot milestone harus berupa angka.',
    WEIGHT_NEGATIVE: 'Bobot milestone tidak boleh negatif.',
} as const;

/** Status header yang dipakai modul pelaksanaan. */
const CONTRACT_STATUS_CANONICAL = [
    'draft',
    'pending_approval',
    'active',
    'completed',
    'closed',
    'suspended',
    'terminated',
    'expired',
    'cancelled',
] as const;

/** Status penutupan lama ke status pelaksanaan (desain §3). */
const CONTRACT_STATUS_LEGACY: Record<string, string> = {
    draft: 'draft',
    berjalan: 'active',
    selesai: 'completed',
    dibatalkan: 'cancelled',
};

/** Satu milestone yang dihitung ke total bobot. */
export type MilestoneWeightInput = {
    weight: number | string | null | undefined;
    active?: boolean;
};

/** Toleransi jumlah bobot agar pecahan desimal tetap dianggap 100. */
const WEIGHT_SUM_TOLERANCE = 0.0001;

/**
 * Menormalkan status header kontrak.
 * Nilai lama penutupan dipetakan; nilai kanonik diteruskan; selain itu ditolak.
 */
export function mapLegacyContractStatus(status: string | null | undefined): string {
    const raw = String(status ?? '').trim().toLowerCase();
    if (!raw) throw errValidate(CONTRACT_MSG.STATUS_UNKNOWN);
    if (Object.prototype.hasOwnProperty.call(CONTRACT_STATUS_LEGACY, raw)) {
        return CONTRACT_STATUS_LEGACY[raw];
    }
    if ((CONTRACT_STATUS_CANONICAL as readonly string[]).includes(raw)) return raw;
    throw errValidate(CONTRACT_MSG.STATUS_UNKNOWN);
}

/** Mengubah bobot angka atau teks menjadi angka. */
function parseMilestoneWeight(weight: number | string | null | undefined): number {
    if (typeof weight === 'number') {
        if (!Number.isFinite(weight)) throw errValidate(CONTRACT_MSG.WEIGHT_INVALID);
        return weight;
    }
    const text = String(weight ?? '').trim();
    if (!text) throw errValidate(CONTRACT_MSG.WEIGHT_INVALID);
    const parsed = Number(text);
    if (!Number.isFinite(parsed)) throw errValidate(CONTRACT_MSG.WEIGHT_INVALID);
    return parsed;
}

/**
 * Menolak setup milestone berbobot bila yang aktif tidak berjumlah 100%.
 * Baris `active: false` tidak dihitung. Tanpa baris aktif juga ditolak.
 */
export function assertMilestoneWeightsSum100(milestones: readonly MilestoneWeightInput[]): void {
    let sum = 0;
    let counted = 0;
    for (const row of milestones) {
        if (row.active === false) continue;
        const weight = parseMilestoneWeight(row.weight);
        if (weight < 0) throw errValidate(CONTRACT_MSG.WEIGHT_NEGATIVE);
        sum += weight;
        counted += 1;
    }
    if (counted === 0 || Math.abs(sum - 100) > WEIGHT_SUM_TOLERANCE) {
        throw errValidate(CONTRACT_MSG.WEIGHT_SUM);
    }
}

/**
 * Akses vendor ke satu kontrak, murni tanpa basis data.
 * Pemanggil sudah menyelesaikan user menjadi vendor_id dan vendor pemilik kontrak.
 */
export function canVendorAccessContract(
    vendorId: string | null | undefined,
    contractVendorId: string | null | undefined,
): boolean {
    const actorVendorId = String(vendorId ?? '').trim();
    const ownerVendorId = String(contractVendorId ?? '').trim();
    if (!actorVendorId || !ownerVendorId) return false;
    return actorVendorId === ownerVendorId;
}
