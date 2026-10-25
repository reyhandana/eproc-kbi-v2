import {
    assertBuktiPath,
    BL_MSG,
    labelJenis,
    requireAlasan,
    requireJenis,
    resolvePeriode,
} from './helpers.js';

/** Isian form catat daftar hitam. */
export type BlacklistFormInput = {
    vendor_id?: unknown;
    vendor_nama?: unknown;
    jenis?: unknown;
    alasan?: unknown;
    mulai?: unknown;
    selesai?: unknown;
    bukti_path?: unknown;
    bukti_nama?: unknown;
};

/** Satu baris kelengkapan. */
export type FormCheck = { id: string; label: string; filled: number; total: number };

/** Hasil kelengkapan live untuk panel kanan. */
export type FormEvaluation = {
    percent: number;
    valid: boolean;
    checks: FormCheck[];
};

/** Hitung kelengkapan tanpa melempar — dipakai panel Ringkasan. */
export function evaluateForm(values: BlacklistFormInput): FormEvaluation {
    const vendorOk = String(values.vendor_id ?? '').trim() !== '';
    let jenisOk = false;
    try {
        requireJenis(values.jenis);
        jenisOk = true;
    } catch {
        jenisOk = false;
    }
    const alasanOk = String(values.alasan ?? '').trim() !== '';
    const mulaiOk = String(values.mulai ?? '').trim() !== '';
    const permanen = String(values.jenis ?? '') === 'permanen';
    const selesaiOk = permanen || String(values.selesai ?? '').trim() !== '';
    let periodeOk = false;
    if (jenisOk && mulaiOk && selesaiOk) {
        try {
            resolvePeriode(requireJenis(values.jenis), values.mulai, permanen ? '' : values.selesai);
            periodeOk = true;
        } catch {
            periodeOk = false;
        }
    }
    const buktiOk = String(values.bukti_path ?? '').trim() !== '';
    const checks: FormCheck[] = [
        { id: 'vendor', label: 'Penyedia', filled: vendorOk ? 1 : 0, total: 1 },
        { id: 'jenis', label: 'Jenis', filled: jenisOk ? 1 : 0, total: 1 },
        { id: 'alasan', label: 'Alasan', filled: alasanOk ? 1 : 0, total: 1 },
        { id: 'periode', label: 'Periode', filled: periodeOk ? 1 : 0, total: 1 },
        { id: 'bukti', label: 'Bukti', filled: buktiOk ? 1 : 0, total: 1 },
    ];
    const filled = checks.reduce((n, c) => n + c.filled, 0);
    const total = checks.reduce((n, c) => n + c.total, 0);
    const percent = total === 0 ? 0 : Math.round((filled / total) * 100);
    return { percent, valid: filled === total, checks };
}

/** Pesan galat simpan, atau null bila isian cukup. */
export function validateForSave(values: BlacklistFormInput): string | null {
    const vendorId = String(values.vendor_id ?? '').trim();
    if (!vendorId) return BL_MSG.VENDOR_REQUIRED;
    try {
        const jenis = requireJenis(values.jenis);
        resolvePeriode(jenis, values.mulai, values.selesai);
        requireAlasan(values.alasan);
        if (String(values.bukti_path ?? '').trim() === '') return BL_MSG.BUKTI_REQUIRED;
        assertBuktiPath(vendorId, values.bukti_path);
        return null;
    } catch (err) {
        const msg = err instanceof Error ? err.message : BL_MSG.PERIODE_INVALID;
        return msg.replace(/^ERR_VALIDATE_422:\s*/, '');
    }
}

/** Baris ringkasan kanan dialog. */
export function summaryRows(values: BlacklistFormInput): { icon: string; label: string; value: string }[] {
    const nama = String(values.vendor_nama ?? '').trim() || '—';
    let jenisLabel = '—';
    try {
        jenisLabel = labelJenis(requireJenis(values.jenis));
    } catch {
        jenisLabel = '—';
    }
    const mulai = String(values.mulai ?? '').trim() || '—';
    const permanen = String(values.jenis ?? '') === 'permanen';
    const periode = permanen ? `${mulai} – tanpa batas` : `${mulai} – ${String(values.selesai ?? '').trim() || '—'}`;
    const bukti = String(values.bukti_nama ?? '').trim() || (String(values.bukti_path ?? '').trim() ? '1 berkas' : '—');
    return [
        { icon: 'pi pi-building', label: 'Penyedia', value: nama },
        { icon: 'pi pi-ban', label: 'Jenis', value: jenisLabel },
        { icon: 'pi pi-calendar', label: 'Periode', value: periode },
        { icon: 'pi pi-paperclip', label: 'Bukti', value: bukti },
    ];
}
