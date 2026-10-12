import { createStubStage } from '../createStub.js';
import { withOps } from '../opStage.js';
import type { StageContext, StageModule } from '../types.js';
import { ensureRondeStandar, tutupRonde } from './ronde.js';
import { dokumenVerifikasi, hargaKoreksi, periksaGet, periksaSet, rincianSet, submissionBuka, tahapGet } from './service.js';

/** Dasar SPH: stub lifecycle + ronde standar otomatis saat dibuka dan ditutup bersama tahap. */
function createPenawaranHargaBase(): StageModule {
    const base = createStubStage({ code: 'penawaran_harga', name: 'Pemasukan Surat Penawaran Harga (SPH)', category: 'submission' });
    return {
        ...base,
        /** Buka tahap: siapkan ronde standar agar penyedia dapat mengirim penawaran. */
        async onOpen(ctx: StageContext): Promise<void> {
            await ensureRondeStandar(ctx);
        },
        /** Tutup tahap: tutup ronde yang masih berjalan. */
        async onClose(ctx: StageContext): Promise<void> {
            await tutupRonde(ctx);
        },
    };
}

/** StageModule penawaran_harga + op tulis/view baca di layanan tahap. */
export function createPenawaranHargaStage(): StageModule {
    return withOps(createPenawaranHargaBase(), {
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
