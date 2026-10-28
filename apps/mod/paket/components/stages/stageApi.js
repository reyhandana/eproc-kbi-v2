import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';

/** Modul pemilik semua tahap (dispatcher tunggal `paket`). */
const MODULE_ID = 'paket';

/** Kunci layar → kode tahap + peta aksi baca (action lama → nama view di `stage/summary`). */
const STAGES = {
  pengumuman: { kode: 'pengumuman', views: { get: 'get' } },
  aanwijzing: { kode: 'aanwijzing', views: { get: 'get' } },
  beauty_contest: { kode: 'beauty_contest', views: { get: 'get' } },
  penawaran: { kode: 'bidding', views: { get: 'get', periksa_get: 'periksa' } },
  penilaian: { kode: 'evaluasi', views: { get: 'get' } },
  nego: { kode: 'klarifikasi_negosiasi', views: { get: 'get', detail: 'detail' } },
  penetapan: { kode: 'penetapan_pemenang', views: { get: 'get' } },
  sanggah: { kode: 'masa_sanggah', views: { get: 'get', detail: 'detail' } },
  spk: { kode: 'po_spk', views: { get: 'get' } },
};

/**
 * Klien API satu tahap: baca → `stage/summary` (view), tulis → `stage/submit` (op).
 * `getTahapId` memberi `paket_tahap_id` bila payload tidak menyebutnya.
 */
export function useStageApi(key, getTahapId) {
  const { module, moduleWithFiles } = useApi();
  const { withWorkContext } = useActorWorkContext(MODULE_ID);
  const def = STAGES[key];
  const rbac = useRbac(MODULE_ID);

  /** Hak UI: aksi baca → stage_{kode}_summary, selain itu stage_{kode}_submit. */
  function can(name) {
    const n = String(name ?? '');
    const isView = n.endsWith('_get') || n.endsWith('_detail') || Object.keys(def.views).includes(n);
    return rbac.can(`stage_${def.kode}_${isView ? 'summary' : 'submit'}`);
  }

  /** Panggil view (baca) atau op (tulis) tahap. */
  function call(action, data = {}) {
    const body = { ...data, paket_tahap_id: data.paket_tahap_id ?? getTahapId() };
    const view = def.views[action];
    if (view !== undefined) {
      return module(MODULE_ID, 'stage', 'summary', withWorkContext({ ...body, view }));
    }
    return module(MODULE_ID, 'stage', 'submit', withWorkContext({ ...body, op: action }));
  }

  /** Tulis dengan berkas (multipart). */
  function upload(action, data = {}, files = {}) {
    return moduleWithFiles(MODULE_ID, 'stage', 'submit', withWorkContext({ ...data, paket_tahap_id: data.paket_tahap_id ?? getTahapId(), op: action }), files);
  }

  return { call, upload, can };
}
