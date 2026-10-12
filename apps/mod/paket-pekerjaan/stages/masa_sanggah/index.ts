import type { VendorStageModule } from '../types.js';
import { MASA_SANGGAH_VENDOR_SCHEMA } from './schema.js';
import { ajukan, dokumenHapus, dokumenUpload, sanggahGet } from './service.js';

/** Tahap Masa Sanggah sisi penyedia: ajukan sanggah, dokumen pendukung, lihat keputusan. */
export function createMasaSanggahVendorStage(): VendorStageModule {
    return {
        code: 'masa_sanggah',
        name: 'Masa Sanggah',
        category: 'approval-doc',
        interaktif: true,
        inputSchema: MASA_SANGGAH_VENDOR_SCHEMA,
        uiComponent: 'SanggahVendorPanel',
        get: sanggahGet,
        ops: { ajukan, dokumen_upload: dokumenUpload, dokumen_hapus: dokumenHapus },
    };
}
