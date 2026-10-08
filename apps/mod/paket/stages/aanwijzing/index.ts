import { createStubStage } from '../createStub.js';
import { withOps } from '../opStage.js';
import type { StageModule } from '../types.js';
import { aanwijzingGet, aanwijzingUpsert, berkasDelete, berkasUpload, finalisasiSet, jawab, presensiSet, presensiVerifikasi, tanyaInsert } from './service.js';

/** StageModule aanwijzing — lifecycle ringan (tanpa syarat tutup) + op tulis/view baca di layanan tahap. */
export function createAanwijzingStage(): StageModule {
    return withOps(createStubStage({ code: 'aanwijzing', name: 'Aanwijzing', category: 'meeting' }), {
    ops: {
        upsert: { run: aanwijzingUpsert },
        presensi_set: { run: presensiSet },
        presensi_verifikasi: { run: presensiVerifikasi },
        tanya_insert: { run: tanyaInsert },
        jawab: { run: jawab },
        finalisasi_set: { run: finalisasiSet },
        berkas_upload: { run: berkasUpload },
        berkas_delete: { run: berkasDelete },
    },
    views: {
        get: aanwijzingGet,
    },
});
}
