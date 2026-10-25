import type { VendorStageModule } from '../types.js';
import { PENAWARAN_HARGA_VENDOR_SCHEMA } from './schema.js';
import { dokumenUpload, sphGet, submit } from './service.js';

/** Tahap Bidding sisi penyedia: harga tersegel + dokumen, status pemeriksaan panitia. */
export function createPenawaranHargaVendorStage(): VendorStageModule {
    return {
        code: 'bidding',
        name: 'Bidding',
        category: 'submission',
        interaktif: true,
        inputSchema: PENAWARAN_HARGA_VENDOR_SCHEMA,
        uiComponent: 'SphVendorPanel',
        get: sphGet,
        ops: { dokumen_upload: dokumenUpload, submit },
    };
}
