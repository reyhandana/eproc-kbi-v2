import {
    parseClaimResolve,
    parseClaimSubmit,
    parseWarrantyUpsert,
    WARRANTY_MSG,
} from '../_shared/eprocContractWarrantyHelpers.js';

/** Isian masa garansi sebelum disimpan. */
export type WarrantyFormValues = {
    contract_id?: unknown;
    judul?: unknown;
    starts_at?: unknown;
    ends_at?: unknown;
    bast_final_at?: unknown;
    sla_response_days?: unknown;
    sla_resolve_days?: unknown;
    retention_status?: unknown;
    retention_amount?: unknown;
};

/** Isian klaim. */
export type ClaimFormValues = {
    judul?: unknown;
    uraian?: unknown;
};

/** Isian tindak lanjut klaim. */
export type ResolveFormValues = {
    decision?: unknown;
    catatan?: unknown;
};

/** Isian pelepasan retensi. */
export type RetentionFormValues = {
    retention_status?: unknown;
    catatan?: unknown;
};

/** Tanggal form (Date atau string) menjadi YYYY-MM-DD. */
function toIso(value: unknown): string {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        const month = String(value.getMonth() + 1).padStart(2, '0');
        const day = String(value.getDate()).padStart(2, '0');
        return `${value.getFullYear()}-${month}-${day}`;
    }
    return String(value ?? '').trim().slice(0, 10);
}

/** Pesan pengguna tanpa kode error. */
function messageOf(error: unknown): string {
    const text = error instanceof Error ? error.message : String(error);
    return text.replace(/^ERR_[A-Z0-9_]+:\s*/, '');
}

/** Validasi simpan masa garansi. Tanggal berita acara tidak menggantikan tanggal mulai. */
export function validateWarrantyForSave(values: WarrantyFormValues): string | null {
    if (!String(values.contract_id ?? '').trim()) return 'Buka masa garansi dari detail kontrak.';
    try {
        parseWarrantyUpsert({
            contract_id: values.contract_id,
            judul: values.judul,
            starts_at: toIso(values.starts_at),
            ends_at: toIso(values.ends_at),
            bast_final_at: values.bast_final_at,
            sla_response_days: values.sla_response_days,
            sla_resolve_days: values.sla_resolve_days,
            retention_status: values.retention_status ?? 'none',
            retention_amount: values.retention_amount,
        });
        return null;
    } catch (error) {
        return messageOf(error);
    }
}

/** Validasi ajuan klaim. */
export function validateClaimForSave(values: ClaimFormValues): string | null {
    try {
        parseClaimSubmit({ judul: values.judul, uraian: values.uraian });
        return null;
    } catch (error) {
        return messageOf(error);
    }
}

/** Validasi tindak lanjut klaim. */
export function validateResolveForSave(values: ResolveFormValues): string | null {
    try {
        parseClaimResolve({ decision: values.decision, catatan: values.catatan });
        return null;
    } catch (error) {
        return messageOf(error);
    }
}

/** Validasi pelepasan retensi. Catatan boleh kosong. */
export function validateRetentionForSave(values: RetentionFormValues): string | null {
    if (values.retention_status !== 'held') return 'Retensi ini tidak dapat dilepas.';
    if (String(values.catatan ?? '').trim().length > 2000) return WARRANTY_MSG.NOTE_LONG;
    return null;
}
