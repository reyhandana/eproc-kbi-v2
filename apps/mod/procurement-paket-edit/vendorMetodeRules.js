/**
 * Aturan undangan vendor menurut kode metode pengadaan.
 * - tender (terbuka): filter KBLI / syarat lain, multi
 * - tender-terbatas / pengadaan-langsung: multi
 * - penunjukan-langsung: satu vendor
 */

/** Mode undangan vendor. */
export const VENDOR_INVITE_MODE = {
  tender: 'tender',
  multi: 'multi',
  single: 'single',
};

/**
 * Petakan metode_kode → mode undangan.
 * @param {unknown} metodeKode
 * @returns {'tender'|'multi'|'single'}
 */
export function resolveVendorInviteMode(metodeKode) {
  const k = String(metodeKode ?? '')
    .trim()
    .toLowerCase();
  if (!k) return VENDOR_INVITE_MODE.multi;
  if (k.includes('penunjukan')) return VENDOR_INVITE_MODE.single;
  if (k.includes('terbatas')) return VENDOR_INVITE_MODE.multi;
  if (k.includes('pengadaan-langsung') || k === 'langsung' || k.includes('pembelian-langsung')) {
    return VENDOR_INVITE_MODE.multi;
  }
  // Tender terbuka (bukan terbatas)
  if (k === 'tender' || (k.includes('tender') && !k.includes('terbatas'))) {
    return VENDOR_INVITE_MODE.tender;
  }
  return VENDOR_INVITE_MODE.multi;
}

/** Apakah undangan hanya boleh satu penyedia. */
export function isVendorInviteSingle(mode) {
  return mode === VENDOR_INVITE_MODE.single;
}

/** Apakah mode tender terbuka (tampilkan opsi filter KBLI/syarat). */
export function isVendorInviteTender(mode) {
  return mode === VENDOR_INVITE_MODE.tender;
}

/** Label petunjuk UI per mode. */
export function vendorInviteHint(mode) {
  if (mode === VENDOR_INVITE_MODE.single) {
    return 'Metode penunjukan langsung: pilih tepat satu penyedia.';
  }
  if (mode === VENDOR_INVITE_MODE.tender) {
    return 'Metode tender: Anda dapat memfilter calon penyedia menurut KBLI atau syarat lain sebelum memilih.';
  }
  return 'Metode ini mendukung undangan beberapa penyedia.';
}

/**
 * Terapkan batas jumlah id vendor menurut mode.
 * @param {string[]} ids
 * @param {'tender'|'multi'|'single'} mode
 * @returns {string[]}
 */
export function clampVendorIds(ids, mode) {
  const list = (Array.isArray(ids) ? ids : []).map((x) => String(x)).filter(Boolean);
  if (mode === VENDOR_INVITE_MODE.single) return list.slice(0, 1);
  return list;
}
