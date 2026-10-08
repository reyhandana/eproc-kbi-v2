import { createStubStage } from '../createStub.js';
import { withOps } from '../opStage.js';
import type { StageModule } from '../types.js';
import { dokumenVerifikasi, hargaKoreksi, periksaGet, periksaSet, rincianSet, submissionBuka, tahapGet } from './service.js';

/** StageModule penawaran_harga — lifecycle ringan (tanpa syarat tutup) + op tulis/view baca di layanan tahap. */
export function createPenawaranHargaStage(): StageModule {
    return withOps(createStubStage({ code: 'penawaran_harga', name: 'Pemasukan Surat Penawaran Harga (SPH)', category: 'submission' }), {
    ops: {
        submission_buka: { run: submissionBuka },
        dokumen_verifikasi: { run: dokumenVerifikasi },
        rincian_set: { run: rincianSet },
        harga_koreksi: { run: hargaKoreksi },
        periksa_set: { run: periksaSet },
    },
    views: {
        get: tahapGet,
        periksa: periksaGet,
    },
});
}
