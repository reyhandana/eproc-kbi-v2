import type { Knex } from 'knex';

/** Satu butir checklist tutup tahap: `required` = keras (memblokir), selain itu saran. */
export type ChecklistItem = {
    id: string;
    label: string;
    hint?: string;
    done: boolean;
    required: boolean;
};

/** Konteks yang dimuat sekali per permintaan untuk handler tahap. */
export type StageContext = {
    knex: Knex;
    tenantId: string;
    paketId: string;
    tahapId: string;
    tahapKode: string;
    /** Baris paket (kode, judul, status, metode). */
    paket: Record<string, unknown>;
    /** Baris tahap (status, jadwal, urutan). */
    tahap: Record<string, unknown>;
    /** Kode metode pengadaan paket ('' bila belum diatur). */
    metodeKode: string;
    userId: string;
};

/** Hasil evaluasi tahap: data ringkas untuk panel + checklist tutup. */
export type StageEvaluation = {
    /** Data domain ringkas (kpi, rows, dst.) — digabung ke respons `tahap_ringkas`. */
    data: Record<string, unknown>;
    checklist: ChecklistItem[];
};

/** Kontrak per-tahap pada kertas kerja. */
export type StageHandler = {
    /** `md_tahap.tahap_kode`. */
    kode: string;
    /** Ringkasan + checklist (sumber tunggal untuk panel dan aturan tutup keras). */
    evaluate?: (c: StageContext) => Promise<StageEvaluation>;
    /** Aturan tutup khusus (dipakai tahap lama tanpa `evaluate`); lempar `errValidate` bila belum boleh. */
    validateClose?: (knex: Knex, tenantId: string, paketId: string, tahapId: string) => Promise<void>;
    /** Hook setelah tahap dibuka (efek samping domain, mis. status paket). */
    afterOpen?: (c: StageContext) => Promise<void>;
    /** Hook setelah tahap ditutup. */
    afterClose?: (c: StageContext) => Promise<void>;
};
