import { aanwijzingStage } from './aanwijzing.js';
import { beautyContestStage } from './beauty_contest.js';
import { evaluasiStage } from './evaluasi.js';
import { penawaranStage } from './penawaran_harga.js';
import { negosiasiStage } from './klarifikasi_negosiasi.js';
import { reverseAuctionStage } from './reverse_auction.js';
import { kualifikasiStage, pascakualifikasiStage, prakualifikasiStage } from './kualifikasi.js';
import { penetapanStage } from './penetapan_pemenang.js';
import { masaSanggahStage } from './masa_sanggah.js';
import { kontrakStage, poSpkStage } from './po_spk_kontrak.js';
import { pengumumanStage } from './pengumuman.js';
import type { StageHandler } from './types.js';

/** Daftar handler tahap; tahap tanpa entri hanya memakai aturan lifecycle umum. */
const STAGE_HANDLERS: Record<string, StageHandler> = {
    [pengumumanStage.kode]: pengumumanStage,
    [aanwijzingStage.kode]: aanwijzingStage,
    [beautyContestStage.kode]: beautyContestStage,
    [penawaranStage.kode]: penawaranStage,
    bidding: penawaranStage,
    [evaluasiStage.kode]: evaluasiStage,
    [negosiasiStage.kode]: negosiasiStage,
    [reverseAuctionStage.kode]: reverseAuctionStage,
    [penetapanStage.kode]: penetapanStage,
    [masaSanggahStage.kode]: masaSanggahStage,
    [poSpkStage.kode]: poSpkStage,
    [kontrakStage.kode]: kontrakStage,
    [kualifikasiStage.kode]: kualifikasiStage,
    [prakualifikasiStage.kode]: prakualifikasiStage,
    [pascakualifikasiStage.kode]: pascakualifikasiStage,
};

/** Handler tahap menurut kode (undefined bila belum ada aturan khusus). */
export function getStageHandler(kode: string | null | undefined): StageHandler | undefined {
    return STAGE_HANDLERS[String(kode ?? '').toLowerCase()];
}
