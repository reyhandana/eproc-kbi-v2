import type { Knex } from 'knex';
import type { Ctx } from '../common.js';

/** Konteks runtime satu tahap untuk penyedia (own-data, sudah tervalidasi sebagai peserta paket). */
export interface VendorStageContext {
    /** Koneksi Knex (dapat berupa transaksi). */
    knex: Knex;
    /** Context dispatcher modul. */
    ctx: Ctx;
    /** UUID tenant. */
    tenantId: string;
    /** Penyedia yang bertindak (dari akun; bukan dari klien). */
    vendorId: string;
    /** UUID paket + instance tahap. */
    paketId: string;
    paketTahapId: string;
    /** Status tahap (`pending|ongoing|closed|skipped`) dan jadwal rencana. */
    tahapStatus: string;
    /** Params mentah request (op, berkas multipart, …). */
    params: Record<string, unknown>;
}

/** Aksi tulis penyedia pada satu tahap. */
export type VendorOp = (c: VendorStageContext) => Promise<unknown>;

/** Kontrak tahap sisi penyedia (selaras `StageModule` di `paket`, dok 05 §2). */
export interface VendorStageModule {
    /** Kode unik = `md_tahap.tahap_kode`. */
    code: string;
    /** Nama tampilan. */
    name: string;
    /** Kategori UI / perilaku. */
    category: 'meeting' | 'submission' | 'scoring' | 'closure' | 'approval-doc';
    /** true → penyedia dapat mengirim data pada tahap ini (ada `ops`). */
    interaktif: boolean;
    /** Nama komponen Vue di `components/stages/`. */
    uiComponent: string;
    /** JSON Schema isian `tahap/act` (kontrak dok 05 §2). */
    inputSchema?: object;
    /** Tampilan milik penyedia (tanpa HPS dan data penyedia lain). */
    get(c: VendorStageContext): Promise<unknown>;
    /** Aksi tulis berkunci (nama → fungsi); kosong untuk tahap lihat-saja. */
    ops: Record<string, VendorOp>;
}
