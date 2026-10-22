/**
 * Muat ringkasan generik satu tahap (`tahap_ringkas`) untuk panel kertas kerja, dan jaga tetap segar:
 * muat ulang saat tahap berganti, saat modul tahap lain mengirim event `fw:*-saved`/`fw:tahap-saved`,
 * dan saat pengguna kembali ke tab kertas kerja setelah bekerja di tab modul tahap.
 */
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';

/** Event window dari modul tahap yang membuat ringkasan perlu dimuat ulang (pola `fw:{x}-saved`). */
export const STAGE_SAVED_EVENTS = [
  'fw:tahap-saved',
  'fw:pengumuman-saved',
  'fw:aanwijzing-saved',
  'fw:beauty-contest-saved',
  'fw:penawaran-saved',
  'fw:evaluasi-teknis-saved',
  'fw:negosiasi-saved',
  'fw:lelang-saved',
  'fw:kualifikasi-saved',
  'fw:penetapan-saved',
  'fw:sanggah-saved',
  'fw:kontrak-saved',
];

/**
 * @param {object} opts
 * @param {string} opts.moduleId Modul kertas kerja (`procurement-process`).
 * @param {() => Record<string, any>|null} opts.getPaket Header paket.
 * @param {() => Record<string, any>|null} opts.getTahap Tahap aktif.
 */
export function useTahapRingkas(opts) {
  // Dispatcher API, formatter galat, store tab.
  const { module } = useApi();
  const { formatUserFacingError } = useUtils();
  const modulesStore = useModulesStore();

  /** Ringkasan terakhir dari server (null sebelum termuat). */
  const ringkas = ref(null);
  /** Sedang memuat pertama kali (tanpa menutup konten saat muat ulang senyap). */
  const loading = ref(false);
  /** Galat muat ringkasan. */
  const loadError = ref('');
  /** Nomor permintaan untuk mengabaikan respons usang. */
  let seq = 0;

  /** Muat ringkasan; `silent` = tanpa spinner (muat ulang latar). */
  async function load(silent = false) {
    const paketId = opts.getPaket()?.paket_id;
    const tahapId = opts.getTahap()?.paket_tahap_id;
    if (!paketId || !tahapId) return;
    const my = ++seq;
    if (!silent) loading.value = true;
    try {
      const res = await module(opts.moduleId, 'tahap', 'ringkas', { paket_id: paketId, paket_tahap_id: tahapId });
      if (my !== seq) return;
      ringkas.value = res?.result?.result ?? res?.result ?? null;
      loadError.value = '';
    } catch (e) {
      if (my !== seq) return;
      loadError.value = formatUserFacingError(e);
    } finally {
      if (my === seq) loading.value = false;
    }
  }

  /** Event dari modul tahap → muat ulang senyap. */
  function onSaved() {
    void load(true);
  }

  /** Kembali ke tab kertas kerja → muat ulang senyap. */
  watch(
    () => modulesStore.activeTab,
    (id) => {
      const tab = modulesStore.tabs.find((t) => t.id === id);
      if (tab?.module_id === opts.moduleId) void load(true);
    },
  );

  /** Tahap berganti → muat ulang penuh. */
  watch(
    () => opts.getTahap()?.paket_tahap_id,
    () => {
      ringkas.value = null;
      void load();
    },
  );

  onMounted(() => {
    void load();
    for (const ev of STAGE_SAVED_EVENTS) window.addEventListener(ev, onSaved);
  });
  onUnmounted(() => {
    for (const ev of STAGE_SAVED_EVENTS) window.removeEventListener(ev, onSaved);
  });

  return { ringkas, loading, loadError, load };
}
