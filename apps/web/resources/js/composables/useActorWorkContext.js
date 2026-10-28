import { computed, ref } from 'vue';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';

/**
 * Konteks kerja actor — penempatan jabatan aktif (`user_jabatan_id`).
 * Bila user punya >1 penempatan, UI wajib menampilkan Select jabatan di modul utama.
 *
 * @param {string} moduleId Modul yang punya action `user_jabatan_list`.
 * @param {{ storageKey?: string }} [opts] Override kunci sessionStorage.
 */
export function useActorWorkContext(moduleId, opts = {}) {
  const { module } = useApi();
  const { formatUserFacingError } = useUtils();

  /** Kunci session untuk jabatan aktif per modul. */
  const storageKey = String(opts.storageKey ?? `fw:${moduleId}:user_jabatan_id`);

  /** Opsi penempatan jabatan dari API. */
  const jabatanOptions = ref([]);
  /** UUID penempatan terpilih. */
  const activeUserJabatanId = ref('');
  /** Siap memanggil API bisnis (jabatan terpilih atau otomatis satu). */
  const workContextReady = ref(false);
  /** Pesan bila tidak ada jabatan / gagal muat. */
  const workContextError = ref('');

  /** Perlu dropdown jabatan di UI. */
  const needsJabatanPicker = computed(() => jabatanOptions.value.length > 1);

  /** Baca pilihan tersimpan di session. */
  function readStoredId() {
    return String(sessionStorage.getItem(storageKey) ?? '').trim();
  }

  /** Simpan pilihan jabatan ke session. */
  function persistId(id) {
    const v = String(id ?? '').trim();
    if (v) {
      sessionStorage.setItem(storageKey, v);
    } else {
      sessionStorage.removeItem(storageKey);
    }
  }

  /** Gabungkan `user_jabatan_id` ke payload dispatcher. */
  function withWorkContext(payload = {}) {
    const id = String(activeUserJabatanId.value ?? '').trim();
    if (!id) {
      return { ...payload };
    }
    return { ...payload, user_jabatan_id: id };
  }

  /**
   * Muat daftar jabatan dan tentukan pilihan awal.
   * @param {Record<string, unknown>} [extra] Mis. `{ flag: 'hierarchy' }` untuk Unit Pemohon.
   */
  async function loadJabatanOptions(extra = {}) {
    workContextError.value = '';
    workContextReady.value = false;
    try {
      const res = await module(moduleId, 'user_jabatan', 'list', { ...extra });
      const rows = Array.isArray(res.result) ? res.result : (res.result?.result ?? []);
      jabatanOptions.value = rows.map((r) => ({
        ...r,
        actor_user_jabatan_id: r.actor_user_jabatan_id != null ? String(r.actor_user_jabatan_id) : '',
        user_jabatan_id: String(r.user_jabatan_id ?? r.actor_user_jabatan_id ?? ''),
        user_id: r.user_id != null ? String(r.user_id) : '',
        jabatan_id: r.jabatan_id != null ? String(r.jabatan_id) : '',
        jabatan_nama: String(r.jabatan_nama ?? ''),
        organisasi_id: r.organisasi_id != null ? String(r.organisasi_id) : '',
        organisasi_nama: String(r.organisasi_nama ?? ''),
        organisasi_kode: r.organisasi_kode != null ? String(r.organisasi_kode) : '',
        instansi_id: r.instansi_id != null ? String(r.instansi_id) : '',
        label: String(r.label ?? `${r.jabatan_nama ?? 'Jabatan'} · ${r.organisasi_nama ?? 'Unit'}`),
      }));
      if (rows.length === 0) {
        workContextError.value =
          'Anda belum memiliki penempatan jabatan aktif. Hubungi administrator master organisasi.';
        return false;
      }
      const stored = readStoredId();
      const storedValid = stored && rows.some((r) => String(r.user_jabatan_id) === stored);
      if (storedValid) {
        activeUserJabatanId.value = stored;
      } else if (rows.length === 1) {
        activeUserJabatanId.value = String(rows[0].user_jabatan_id);
        persistId(activeUserJabatanId.value);
      } else {
        activeUserJabatanId.value = '';
      }
      workContextReady.value = rows.length === 1 || Boolean(activeUserJabatanId.value);
      return workContextReady.value;
    } catch (e) {
      workContextError.value = formatUserFacingError(e);
      return false;
    }
  }

  /** Ganti jabatan aktif (multi-jabatan). */
  function setActiveUserJabatanId(id) {
    activeUserJabatanId.value = String(id ?? '').trim();
    persistId(activeUserJabatanId.value);
    workContextReady.value = Boolean(activeUserJabatanId.value);
  }

  return {
    jabatanOptions,
    activeUserJabatanId,
    workContextReady,
    workContextError,
    needsJabatanPicker,
    withWorkContext,
    loadJabatanOptions,
    setActiveUserJabatanId,
  };
}
