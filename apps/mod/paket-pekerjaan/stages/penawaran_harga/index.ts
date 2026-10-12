import type { VendorStageModule } from '../types.js';
import { PENAWARAN_HARGA_VENDOR_SCHEMA } from './schema.js';
import { dokumenUpload, sphGet, submit } from './service.js';

/** Tahap Pemasukan SPH sisi penyedia: harga tersegel + dokumen, status pemeriksaan panitia. */
export function createPenawaranHargaVendorStage(): VendorStageModule {
    return {
        code: 'penawaran_harga',
        name: 'Pemasukan Surat Penawaran Harga (SPH)',
        category: 'submission',
        interaktif: true,
        inputSchema: PENAWARAN_HARGA_VENDOR_SCHEMA,
        uiComponent: 'SphVendorPanel',
        get: sphGet,
        ops: { dokumen_upload: dokumenUpload, submit },
    };
}
