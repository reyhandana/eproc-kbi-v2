import { useApi } from '@/composables/useApi';

/**
 * Klien API satu tahap sisi penyedia: baca → `tahap/get`, tulis → `tahap/act` (op), berkas → multipart.
 * `getTahapId` memberi `paket_tahap_id` tahap aktif.
 */
export function useTahapApi(moduleId, getTahapId) {
  const { module, moduleWithFiles } = useApi();

  /** Payload result dari respons dispatcher. */
  function unwrap(res) {
    return res?.result?.result ?? res?.result;
  }

  /** Muat tampilan tahap: { tahap, data }. */
  async function get() {
    return unwrap(await module(moduleId, 'tahap', 'get', { paket_tahap_id: getTahapId() }));
  }

  /** Aksi tulis tanpa berkas; mengembalikan respons mentah (untuk pesan sukses). */
  function act(op, data = {}) {
    return module(moduleId, 'tahap', 'act', { ...data, paket_tahap_id: getTahapId(), op });
  }

  /** Aksi tulis dengan berkas (multipart). */
  function upload(op, data = {}, files = {}) {
    return moduleWithFiles(moduleId, 'tahap', 'act', { ...data, paket_tahap_id: getTahapId(), op }, files);
  }

  return { get, act, upload, unwrap };
}
