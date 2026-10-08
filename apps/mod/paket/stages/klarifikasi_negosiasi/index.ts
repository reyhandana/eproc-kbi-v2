import { createStubStage } from '../createStub.js';
import { withOps } from '../opStage.js';
import type { StageModule } from '../types.js';
import { negoBaAjukan, negoBaUpload, negoDetail, negoGet, negoSimpan } from './service.js';

/** StageModule klarifikasi_negosiasi — lifecycle ringan (tanpa syarat tutup) + op tulis/view baca di layanan tahap. */
export function createKlarifikasiNegosiasiStage(): StageModule {
    return withOps(createStubStage({ code: 'klarifikasi_negosiasi', name: 'Klarifikasi & Negosiasi', category: 'meeting' }), {
    ops: {
        simpan: { run: negoSimpan },
        ba_upload: { run: negoBaUpload },
        ba_ajukan: { run: negoBaAjukan },
    },
    views: {
        get: negoGet,
        detail: negoDetail,
    },
});
}
