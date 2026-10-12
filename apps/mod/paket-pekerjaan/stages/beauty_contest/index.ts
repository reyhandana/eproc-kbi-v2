import type { VendorStageModule } from '../types.js';
import { BEAUTY_CONTEST_VENDOR_SCHEMA } from './schema.js';
import { buktiUpload, presensi, sesiGet } from './service.js';

/** Tahap Beauty Contest sisi penyedia: jadwal sesi, kehadiran + bukti, berita acara. */
export function createBeautyContestVendorStage(): VendorStageModule {
    return {
        code: 'beauty_contest',
        name: 'Beauty Contest',
        category: 'meeting',
        interaktif: true,
        inputSchema: BEAUTY_CONTEST_VENDOR_SCHEMA,
        uiComponent: 'BeautyContestVendorPanel',
        get: sesiGet,
        ops: { presensi, bukti_upload: buktiUpload },
    };
}
