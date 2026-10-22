/**
 * Lifecycle buka/tutup satu tahap di kertas kerja — dipakai semua panel tahap (SSOT, tanpa salinan per tahap).
 * Tutup tahap otomatis membuka tahap menunggu berikutnya dengan waktu aktual yang sama.
 */
import { computed, ref } from 'vue';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';

/**
 * @param {object} opts
 * @param {string} opts.moduleId Modul kertas kerja (`procurement-process`).
 * @param {() => Record<string, any>|null} opts.getPaket Header paket.
 * @param {() => Record<string, any>|null} opts.getTahap Tahap aktif.
 * @param {() => Record<string, any>[]} opts.getTahapList Seluruh tahap paket.
 * @param {() => Promise<void>|void} [opts.reload] Muat ulang ringkasan panel setelah aksi.
 * @param {() => void} [opts.onChanged] Beri tahu induk (muat ulang timeline).
 * @param {boolean} [opts.sendKode] Kirim `tahap_kode` agar server memvalidasi jenis tahap.
 */
export function useTahapLifecycle(opts) {
  // Dispatcher API, toast, dan formatter galat.
  const { module } = useApi();
  const toast = useToast();
  const { formatUserFacingError } = useUtils();

  /** Sedang memanggil API buka/tutup. */
  const busy = ref(false);
  /** Dialog tanggal aktual pembukaan terbuka. */
  const showAktual = ref(false);
  /** Dialog penyelesaian tahap terbuka. */
  const showTutup = ref(false);

  /** Nama tahap aktif untuk pesan. */
  const tahapNama = computed(() => String(opts.getTahap()?.tahap_nama || 'Tahap'));

  /** Indeks tahap aktif pada daftar (-1 bila tidak ada). */
  const idx = computed(() => {
    const list = opts.getTahapList() || [];
    return list.findIndex((t) => t.paket_tahap_id === opts.getTahap()?.paket_tahap_id);
  });

  /** Tahap menunggu berikutnya yang otomatis dibuka saat tutup. */
  const nextPending = computed(() => {
    if (idx.value < 0) return null;
    return (opts.getTahapList() || []).slice(idx.value + 1).find((t) => t.status === 'pending') || null;
  });

  /** Nama tahap berikutnya (info di dialog tutup). */
  const bukaBerikutnyaNama = computed(() => nextPending.value?.tahap_nama || '');

  /** Nomor urut tahap ini (1-based). */
  const tahapNomor = computed(() =>
    idx.value >= 0 ? idx.value + 1 : Number(opts.getTahap()?.urutan) || 1,
  );

  /** Total tahap paket. */
  const tahapTotal = computed(() => Math.max(1, (opts.getTahapList() || []).length));

  /** Parameter dasar buka/tutup (paket + tahap, kode opsional). */
  function baseParams() {
    const p = {
      paket_id: opts.getPaket()?.paket_id,
      paket_tahap_id: opts.getTahap()?.paket_tahap_id,
    };
    if (opts.sendKode && opts.getTahap()?.tahap_kode) p.tahap_kode = opts.getTahap().tahap_kode;
    return p;
  }

  /** Muat ulang panel + timeline setelah aksi selesai. */
  async function refresh() {
    opts.onChanged?.();
    await opts.reload?.();
  }

  /** Buka dialog tanggal aktual pembukaan. */
  function onBuka() {
    showAktual.value = true;
  }

  /**
   * Buka dialog penyelesaian; hambatan keras (blocker server) menghentikan dengan peringatan.
   * @param {string[]} [blockers]
   */
  function onTutup(blockers = []) {
    if (blockers.length) {
      toast.warning(blockers[0]);
      return;
    }
    showTutup.value = true;
  }

  /** Konfirmasi buka tahap dengan waktu aktual (ISO). */
  async function onAktualConfirm(iso) {
    busy.value = true;
    try {
      const res = await module(opts.moduleId, 'tahap', 'buka', { ...baseParams(), dibuka_pada: iso });
      toast.success(res?.message || `Tahap ${tahapNama.value} dibuka.`);
      showAktual.value = false;
      await refresh();
    } catch (e) {
      toast.error(formatUserFacingError(e));
    } finally {
      busy.value = false;
    }
  }

  /**
   * Selesaikan tahap lalu buka tahap menunggu berikutnya (bila ada).
   * @param {{ ditutup_pada?: string, catatan?: string|null }} payload
   */
  async function onTutupConfirm(payload) {
    busy.value = true;
    try {
      const iso = payload?.ditutup_pada || new Date().toISOString();
      const res = await module(opts.moduleId, 'tahap', 'tutup', {
        ...baseParams(),
        ditutup_pada: iso,
        catatan: payload?.catatan || undefined,
      });
      let msg = res?.message || `Tahap ${tahapNama.value} ditutup.`;
      const next = nextPending.value;
      if (next?.paket_tahap_id) {
        try {
          const openRes = await module(opts.moduleId, 'tahap', 'buka', {
            paket_id: opts.getPaket()?.paket_id,
            paket_tahap_id: next.paket_tahap_id,
            dibuka_pada: iso,
          });
          msg = `${msg} ${openRes?.message || `Tahap ${next.tahap_nama} dibuka.`}`;
        } catch (eNext) {
          // Tahap ini sudah tertutup; hanya pembukaan berikutnya yang gagal — beri tahu tanpa membatalkan.
          toast.warning(`Tahap ditutup, tetapi «${next.tahap_nama}» belum bisa dibuka: ${formatUserFacingError(eNext)}`);
          showTutup.value = false;
          await refresh();
          return;
        }
      }
      toast.success(msg);
      showTutup.value = false;
      await refresh();
    } catch (e) {
      toast.error(formatUserFacingError(e));
    } finally {
      busy.value = false;
    }
  }

  return {
    busy,
    showAktual,
    showTutup,
    tahapNama,
    tahapNomor,
    tahapTotal,
    nextPending,
    bukaBerikutnyaNama,
    onBuka,
    onTutup,
    onAktualConfirm,
    onTutupConfirm,
  };
}
