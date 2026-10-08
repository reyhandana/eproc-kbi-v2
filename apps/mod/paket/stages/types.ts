import type { Knex } from 'knex';
import type { DispatchCtx } from './common.js';

/** Snapshot konfigurasi tenant yang diteruskan ke modul tahap (MVP: object bebas). */
export type TenantConfigSnapshot = Record<string, unknown>;

/** Konteks runtime untuk lifecycle StageModule. */
export interface StageContext {
    /** UUID tenant organisasi. */
    tenantId: string;
    /** UUID paket aktif. */
    paketId: string;
    /** UUID instance paket_tahap. */
    paketTahapId: string;
    /** Pengguna sesi + grup RBAC aktif. */
    currentUser: { userId: string; groups: string[] };
    /** Koneksi Knex (sudah di schema tenant). */
    knex: Knex;
    /** Snapshot tenant_config / ekstensi. */
    tenantConfig: TenantConfigSnapshot;
    /** Context dispatcher (userId, authorize, …) untuk layanan tahap. */
    dctx: DispatchCtx;
    /** Params mentah request (op, view, berkas multipart, …). */
    params: Record<string, unknown>;
}

/** Kontrak plug-and-play satu tahap di dalam paket (dok. 05 §2). */
export interface StageModule {
    /** Kode unik = `tahap.tahap_kode` (underscore seed). */
    code: string;
    /** Nama tampilan. */
    name: string;
    /** Kategori UI / perilaku. */
    category: 'meeting' | 'submission' | 'scoring' | 'closure' | 'approval-doc';
    /** JSON Schema field submit (MVP boleh kosong). */
    inputSchema: object;
    /** Jenis dokumen yang diharapkan. */
    documentRequirements: string[];
    /** `fw_groups.group_id` yang boleh beraksi di tahap ini. */
    actorGroups: string[];
    /** true → tutup tahap dapat memicu approval domain. */
    producesApproval: boolean;
    /** Nama komponen Vue di `components/stages/`. */
    uiComponent: string;
    /** Operasi tulis valid untuk `stage/submit` + grup yang boleh (kosong = ikut actorGroups). */
    ops?: Record<string, { groups?: string[] }>;
    /** Tampilan baca valid untuk `stage/summary`. */
    views?: string[];

    /** Dipanggil saat tahap dibuka (status → ongoing). */
    onOpen(ctx: StageContext): Promise<void>;
    /** Submit data tahap. */
    onSubmit(ctx: StageContext, payload: unknown): Promise<unknown>;
    /** Validasi sebelum close. */
    validateCanClose(ctx: StageContext): Promise<{ ok: boolean; reasons: string[] }>;
    /** Dipanggil setelah validasi lolos, sebelum status closed. */
    onClose(ctx: StageContext): Promise<void>;
    /** Ringkasan baca untuk panel UI. */
    getSummary(ctx: StageContext, query?: Record<string, unknown>): Promise<unknown>;
}
