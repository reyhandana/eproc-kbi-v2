import {
    PAYMENT_MSG,
    PAYMENT_STATUSES,
    resolveRequirementType,
    resolveTermType,
} from '../_shared/eprocContractPaymentHelpers.js';

/** Isian jadwal termin. */
export type TermFormValues = {
    urutan?: unknown;
    tipe?: unknown;
    nilai?: unknown;
    persen?: unknown;
};

/** Isian syarat pencairan. */
export type RequirementFormValues = {
    tipe?: unknown;
    status?: unknown;
    catatan?: unknown;
};

/** Isian pengajuan tagihan. */
export type InvoiceFormValues = {
    nomor?: unknown;
    tanggal?: unknown;
    klaim?: unknown;
};

/** Isian keputusan keuangan. */
export type DecideFormValues = {
    decision?: unknown;
    approved_amount?: unknown;
    klaim?: unknown;
    override?: unknown;
    catatan?: unknown;
};

/** Isian sinkron pembayaran. */
export type SyncFormValues = {
    external_transaction_id?: unknown;
    paid_amount?: unknown;
    status?: unknown;
};

/** Pesan dari galat validasi, tanpa kode teknis. */
function messageOf(err: unknown, fallback: string): string {
    const text = err instanceof Error ? err.message : '';
    const idx = text.indexOf(': ');
    return idx >= 0 ? text.slice(idx + 2) : fallback;
}

/** Angka tidak negatif atau kosong. */
function optionalNumber(value: unknown): number | null {
    if (value == null || String(value).trim() === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
}

/** Validasi simpan satu termin. Null bila lolos. */
export function validateTermForSave(values: TermFormValues): string | null {
    const urutan = Number(values.urutan);
    if (!Number.isInteger(urutan) || urutan < 1) return 'Urutan termin wajib diisi.';
    try {
        resolveTermType(values.tipe);
    } catch (err) {
        return messageOf(err, PAYMENT_MSG.TERM_TYPE);
    }
    const nilai = optionalNumber(values.nilai);
    const persen = optionalNumber(values.persen);
    if (nilai == null && persen == null) return PAYMENT_MSG.TERM_AMOUNT;
    if (nilai != null && (!Number.isFinite(nilai) || nilai < 0)) return PAYMENT_MSG.TERM_AMOUNT;
    if (persen != null && (!Number.isFinite(persen) || persen < 0 || persen > 100)) return PAYMENT_MSG.TERM_AMOUNT;
    return null;
}

/** Validasi syarat. Jenis asing ditolak; pemenuhan dikunci di server saat persetujuan. */
export function validateRequirementForSave(values: RequirementFormValues): string | null {
    try {
        resolveRequirementType(values.tipe);
    } catch (err) {
        return messageOf(err, PAYMENT_MSG.REQUIREMENT_TYPE);
    }
    const catatan = String(values.catatan ?? '').trim();
    if (catatan.length > 2000) return PAYMENT_MSG.NOTE_LONG;
    return null;
}

/** Validasi pengajuan tagihan. */
export function validateInvoiceForSave(values: InvoiceFormValues): string | null {
    const nomor = String(values.nomor ?? '').trim();
    if (!nomor) return PAYMENT_MSG.INVOICE_NO;
    if (nomor.length > 100) return 'Nomor tagihan terlalu panjang.';
    const tanggal = String(values.tanggal ?? '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return PAYMENT_MSG.INVOICE_DATE;
    const klaim = Number(values.klaim);
    if (!Number.isFinite(klaim) || klaim <= 0) return PAYMENT_MSG.CLAIM_REQUIRED;
    return null;
}

/** Validasi keputusan. Menyetujui mewajibkan nilai yang tidak melebihi tagihan. */
export function validateDecideForSave(values: DecideFormValues): string | null {
    const decision = String(values.decision ?? '').trim();
    if (!['approve', 'revision', 'revision_required', 'reject', 'cancel'].includes(decision)) {
        return PAYMENT_MSG.DECISION_UNKNOWN;
    }
    if (decision !== 'approve') return null;
    const approved = Number(values.approved_amount);
    if (!Number.isFinite(approved) || approved <= 0) return 'Nilai yang disetujui wajib diisi.';
    if (values.klaim != null && values.klaim !== '' && approved - Number(values.klaim) > 0.01) {
        return PAYMENT_MSG.APPROVED_AMOUNT;
    }
    if (values.override === true && !String(values.catatan ?? '').trim()) return PAYMENT_MSG.OVERRIDE_NOTE;
    return null;
}

/** Validasi panel sinkron pembayaran. */
export function validateSyncForSave(values: SyncFormValues): string | null {
    const externalId = String(values.external_transaction_id ?? '').trim();
    if (!externalId) return PAYMENT_MSG.EXTERNAL_REQUIRED;
    if (externalId.length > 128) return 'ID transaksi eksternal terlalu panjang.';
    const amount = Number(values.paid_amount);
    if (!Number.isFinite(amount) || amount < 0) return PAYMENT_MSG.PAID_AMOUNT;
    const status = String(values.status ?? '').trim();
    if (!(PAYMENT_STATUSES as readonly string[]).includes(status)) return PAYMENT_MSG.PAYMENT_STATUS;
    return null;
}
