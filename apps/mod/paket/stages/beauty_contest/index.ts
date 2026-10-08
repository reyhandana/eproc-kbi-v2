import { createStubStage } from '../createStub.js';
import { withOps } from '../opStage.js';
import type { StageModule } from '../types.js';
import { berkasDelete, berkasUpload, presensiSet, presensiVerifikasi, sesiGet, sesiUpsert, skorSet } from './service.js';

/** StageModule beauty_contest — lifecycle ringan (tanpa syarat tutup) + op tulis/view baca di layanan tahap. */
export function createBeautyContestStage(): StageModule {
    return withOps(createStubStage({ code: 'beauty_contest', name: 'Beauty Contest', category: 'meeting' }), {
    ops: {
        upsert: { run: sesiUpsert },
        presensi_set: { run: presensiSet },
        presensi_verifikasi: { run: presensiVerifikasi },
        skor_set: { run: skorSet },
        berkas_upload: { run: berkasUpload },
        berkas_delete: { run: berkasDelete },
    },
    views: {
        get: sesiGet,
    },
});
}
