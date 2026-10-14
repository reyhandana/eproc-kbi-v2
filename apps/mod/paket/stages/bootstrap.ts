import { createAgreementStage } from './agreement/index.js';
import { createBastStage } from './bast/index.js';
import { createBiddingStage } from './bidding/index.js';
import { createEvaluasiStage } from './evaluasi_teknis/index.js';
import { createPenetapanStage } from './penetapan_pemenang/index.js';
import { createPoSpkStage } from './po_spk/index.js';
import { createLelangStage } from './lelang/index.js';
import { createSanggahStage } from './masa_sanggah/index.js';
import { createStubStage } from './createStub.js';
import { createAanwijzingStage } from './aanwijzing/index.js';
import { createBeautyContestStage } from './beauty_contest/index.js';
import { createKualifikasiStage } from './kualifikasi/index.js';
import { createKlarifikasiNegosiasiStage } from './klarifikasi_negosiasi/index.js';
import { createPengumumanStage } from './pengumuman/index.js';
import { createPenawaranHargaStage } from './penawaran_harga/index.js';
import { stageRegistry } from './registry.js';

/** Flag agar bootstrap idempotent saat hot-reload. */
let bootstrapped = false;

/**
 * Daftarkan StageModule MVP.
 * e_bidding + evaluasi_teknis + penetapan_pemenang + po_spk + agreement + bast
 * memakai implementasi nyata (bukan stub).
 */
export function bootstrapStages(): void {
    if (bootstrapped) {
        return;
    }
    bootstrapped = true;

    const bidding = createBiddingStage();
    if (!stageRegistry.has(bidding.code)) {
        stageRegistry.register(bidding);
    }

    const evaluasi = createEvaluasiStage();
    if (!stageRegistry.has(evaluasi.code)) {
        stageRegistry.register(evaluasi);
    }

    const penetapan = createPenetapanStage();
    if (!stageRegistry.has(penetapan.code)) {
        stageRegistry.register(penetapan);
    }

    const sanggah = createSanggahStage();
    if (!stageRegistry.has(sanggah.code)) {
        stageRegistry.register(sanggah);
    }

    const lelang = createLelangStage();
    if (!stageRegistry.has(lelang.code)) {
        stageRegistry.register(lelang);
    }

    const poSpk = createPoSpkStage();
    if (!stageRegistry.has(poSpk.code)) {
        stageRegistry.register(poSpk);
    }

    const agreement = createAgreementStage();
    if (!stageRegistry.has(agreement.code)) {
        stageRegistry.register(agreement);
    }

    const bast = createBastStage();
    if (!stageRegistry.has(bast.code)) {
        stageRegistry.register(bast);
    }

    const stages = [
        createAanwijzingStage(),
        createKlarifikasiNegosiasiStage(),
        // Tahap hasil seed 145 (pemetaan eproc-pid): belum punya mesin sendiri, memakai stub agar bisa dibuka/ditutup.
        createPengumumanStage(),
        createStubStage({ code: 'undangan', name: 'Undangan', category: 'meeting' }),
        createPenawaranHargaStage(),
        createBeautyContestStage(),
        createKualifikasiStage('prakualifikasi', 'Prakualifikasi'),
        createKualifikasiStage('pascakualifikasi', 'Pascakualifikasi'),
        createStubStage({ code: 'kontrak', name: 'Kontrak', category: 'closure' }),
    ];

    for (const stub of stages) {
        if (!stageRegistry.has(stub.code)) {
            stageRegistry.register(stub);
        }
    }
}

/** Jalankan registrasi saat modul diimpor. */
bootstrapStages();
