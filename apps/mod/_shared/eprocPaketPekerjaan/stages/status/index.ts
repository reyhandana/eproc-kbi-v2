import type { VendorStageModule } from '../types.js';
import { KETERANGAN, hasilPenetapan, ikutNegosiasi, kontrakSaya, sumberKeikutsertaan } from './service.js';

/** Tahap lihat-saja: status tahap + keterangan + data milik penyedia yang relevan (tanpa aksi tulis). */
export function createStatusVendorStage(code: string, name: string, category: VendorStageModule['category']): VendorStageModule {
    return {
        code,
        name,
        category,
        interaktif: false,
        uiComponent: 'StatusVendorPanel',
        async get(c) {
            const dasar = { keterangan: KETERANGAN[code] ?? null, tahap_status: c.tahapStatus };
            if (code === 'penetapan_pemenang') return { ...dasar, hasil: await hasilPenetapan(c) };
            if (code === 'po_spk' || code === 'kontrak' || code === 'agreement' || code === 'bast') return { ...dasar, kontrak: await kontrakSaya(c) };
            if (code === 'undangan' || code === 'pengumuman') return { ...dasar, keikutsertaan: await sumberKeikutsertaan(c) };
            if (code === 'klarifikasi_negosiasi') return { ...dasar, ikut: await ikutNegosiasi(c) };
            return dasar;
        },
        ops: {},
    };
}
