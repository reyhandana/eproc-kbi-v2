import { createBiddingStage } from './bidding/index.js';
import { createEvaluasiStage } from './evaluasi/index.js';
import { createPenetapanStage } from './penetapan/index.js';
import { createStubStage } from './createStub.js';
import { stageRegistry } from './registry.js';

/** Flag agar bootstrap idempotent saat hot-reload. */
let bootstrapped = false;

/**
 * Daftarkan StageModule MVP.
 * e_bidding + evaluasi_teknis + penetapan_pemenang memakai implementasi nyata (bukan stub).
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

    const stubs = [
        createStubStage({
            code: 'aanwijzing',
            name: 'Aanwijzing',
            category: 'meeting',
        }),
        createStubStage({
            code: 'klarifikasi_negosiasi',
            name: 'Klarifikasi & Negosiasi',
            category: 'meeting',
        }),
        createStubStage({
            code: 'po_spk',
            name: 'PO / SPK',
            category: 'closure',
        }),
        createStubStage({
            code: 'agreement',
            name: 'Agreement',
            category: 'closure',
        }),
        createStubStage({
            code: 'bast',
            name: 'BAST',
            category: 'closure',
            actorGroups: ['tim-pengadaan', 'pemeriksa-bast', 'developer'],
            producesApproval: true,
        }),
    ];

    for (const stub of stubs) {
        if (!stageRegistry.has(stub.code)) {
            stageRegistry.register(stub);
        }
    }
}

/** Jalankan registrasi saat modul diimpor. */
bootstrapStages();
