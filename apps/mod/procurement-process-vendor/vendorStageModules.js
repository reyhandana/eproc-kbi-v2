/**
 * Peta kode tahap → modul kerja vendor (pintasan dari panel ringkas).
 * Kode mengikuti md_tahap.tahap_kode.
 */
export const VENDOR_STAGE_MODULES = {
  aanwijzing: {
    module_id: 'stage-aanwijzing-process',
    name: 'E-Aanwijzing',
    icon: 'pi pi-desktop',
    kind: 'aanwijzing_process',
  },
  beauty_contest: {
    module_id: 'stage-beauty-contest-process',
    name: 'Beauty Contest',
    icon: 'pi pi-star',
    kind: 'beauty_contest',
  },
};

/**
 * Entri peta untuk kode tahap (undefined bila tidak ada).
 * @param {string|null|undefined} kode
 */
export function vendorStageModuleFor(kode) {
  return VENDOR_STAGE_MODULES[String(kode ?? '').toLowerCase()];
}
