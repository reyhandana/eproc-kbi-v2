import type { VendorStageModule } from '../types.js';
import { AANWIJZING_VENDOR_SCHEMA } from './schema.js';
import { aanwijzingGet, buktiUpload, presensi, tanya } from './service.js';

/** Tahap Aanwijzing sisi penyedia: jadwal & berita acara, kehadiran + bukti, tanya jawab. */
export function createAanwijzingVendorStage(): VendorStageModule {
    return {
        code: 'aanwijzing',
        name: 'Aanwijzing',
        category: 'meeting',
        interaktif: true,
        inputSchema: AANWIJZING_VENDOR_SCHEMA,
        uiComponent: 'AanwijzingVendorPanel',
        get: aanwijzingGet,
        ops: { presensi, bukti_upload: buktiUpload, tanya },
    };
}
