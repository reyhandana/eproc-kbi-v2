import { cekBisaTutup } from '../../../_shared/eprocKualifikasiService.js';
import { createStubStage } from '../createStub.js';
import type { StageContext, StageModule } from '../types.js';

/**
 * StageModule kualifikasi: lifecycle ringan; tahap hanya boleh ditutup
 * setelah pengaturan ada dan semua penyedia yang dinilai sudah diputuskan lolos/gugur.
 * Isi tahap dikelola modul `stage-kualifikasi` (katalog kode `kualifikasi`).
 */
export function createKualifikasiStage(code: 'kualifikasi' | 'prakualifikasi' | 'pascakualifikasi', name: string): StageModule {
    const base = createStubStage({ code, name, category: 'scoring' });
    return {
        ...base,
        /** Syarat tutup: lihat `cekBisaTutup`. */
        async validateCanClose(ctx: StageContext): Promise<{ ok: boolean; reasons: string[] }> {
            return cekBisaTutup(ctx.knex, ctx.tenantId, ctx.paketTahapId);
        },
    };
}
