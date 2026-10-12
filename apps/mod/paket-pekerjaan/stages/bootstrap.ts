import { createAanwijzingVendorStage } from './aanwijzing/index.js';
import { createBeautyContestVendorStage } from './beauty_contest/index.js';
import { createMasaSanggahVendorStage } from './masa_sanggah/index.js';
import { createPenawaranHargaVendorStage } from './penawaran_harga/index.js';
import { vendorStageRegistry } from './registry.js';
import { createStatusVendorStage } from './status/index.js';

/** Flag agar bootstrap idempotent saat hot-reload. */
let bootstrapped = false;

/** Daftarkan semua tahap sisi penyedia: 4 interaktif + tahap lihat-saja. */
export function bootstrapVendorStages(): void {
    if (bootstrapped) {
        return;
    }
    bootstrapped = true;
    const modules = [
        createAanwijzingVendorStage(),
        createBeautyContestVendorStage(),
        createPenawaranHargaVendorStage(),
        createMasaSanggahVendorStage(),
        createStatusVendorStage('pengumuman', 'Pengumuman', 'approval-doc'),
        createStatusVendorStage('undangan', 'Undangan', 'meeting'),
        createStatusVendorStage('evaluasi_teknis', 'Evaluasi Teknis', 'scoring'),
        createStatusVendorStage('klarifikasi_negosiasi', 'Klarifikasi & Negosiasi', 'meeting'),
        createStatusVendorStage('penetapan_pemenang', 'Penetapan Pemenang', 'approval-doc'),
        createStatusVendorStage('po_spk', 'PO / SPK', 'closure'),
        createStatusVendorStage('kontrak', 'Kontrak', 'closure'),
        createStatusVendorStage('agreement', 'Agreement', 'closure'),
        createStatusVendorStage('bast', 'BAST', 'closure'),
        createStatusVendorStage('e_bidding', 'e-Bidding', 'submission'),
        createStatusVendorStage('reverse_auction', 'Reverse Auction', 'submission'),
    ];
    for (const m of modules) {
        if (!vendorStageRegistry.find(m.code)) {
            vendorStageRegistry.register(m);
        }
    }
}

/** Jalankan registrasi saat modul diimpor. */
bootstrapVendorStages();
