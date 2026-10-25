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
        createPenawaranHargaVendorStage(), // kode = bidding
        createMasaSanggahVendorStage(),
        createStatusVendorStage('pengumuman', 'Pengumuman', 'approval-doc'),
        createStatusVendorStage('kualifikasi', 'Kualifikasi', 'scoring'),
        createStatusVendorStage('evaluasi', 'Evaluasi', 'scoring'),
        createStatusVendorStage('klarifikasi_negosiasi', 'Klarifikasi & Negosiasi', 'meeting'),
        createStatusVendorStage('penetapan_pemenang', 'Penetapan Pemenang', 'approval-doc'),
        createStatusVendorStage('kontrak', 'Kontrak', 'closure'),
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
