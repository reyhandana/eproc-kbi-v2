import { computed, ref } from 'vue';
import { useInstansiToolbar } from '@/composables/useInstansiToolbar';
import { parseInstansiId, useUserInstansi } from '@/composables/useUserInstansi';
import { useUtils } from '@/composables/useUtils';

/**
 * Konteks kerja dashboard — instansi aktif (`instansi_id`), tanpa picker jabatan.
 *
 * @param {string} moduleId Modul yang boleh expose `picklist_user_instansi` bila boot kosong.
 * @param {{ storageKey?: string, picklistOption?: string, picklistAction?: string }} [opts]
 */
export function useActorInstansiContext(moduleId, opts = {}) {
  const { formatUserFacingError } = useUtils();
  const { instansiId } = useUserInstansi();
  const toolbar = useInstansiToolbar(moduleId, {
    picklistOption: opts.picklistOption ?? 'picklist',
    picklistAction: opts.picklistAction ?? 'user_instansi',
  });

  /** Siap memanggil API agregat dashboard. */
  const workContextReady = ref(false);
  /** Pesan bila instansi tidak bisa ditentukan. */
  const workContextError = ref('');

  /** Tampilkan Select instansi bila user punya lebih dari satu baris `user_instansi`. */
  const needsInstansiPicker = computed(() => toolbar.showInstansiSelect.value);

  /** ID instansi efektif untuk payload API. */
  const activeInstansiId = computed(() => {
    const fromToolbar = toolbar.effectiveInstansiId();
    return fromToolbar ?? instansiId.value ?? '';
  });

  /** Gabungkan `instansi_id` ke payload dispatcher. */
  function withWorkContext(payload = {}) {
    const id = String(activeInstansiId.value ?? '').trim();
    if (!id) {
      return { ...payload };
    }
    return { ...payload, instansi_id: id };
  }

  /** Muat opsi instansi (boot `user_context` atau picklist modul). */
  async function loadInstansiOptions() {
    workContextError.value = '';
    workContextReady.value = false;
    try {
      await toolbar.loadInstansi();
      const eff = parseInstansiId(toolbar.effectiveInstansiId()) ?? parseInstansiId(instansiId.value);
      if (eff == null) {
        workContextError.value =
          'Instansi belum terpasang pada akun Anda. Hubungi administrator master organisasi.';
        return false;
      }
      workContextReady.value = true;
      return true;
    } catch (e) {
      workContextError.value = formatUserFacingError(e);
      return false;
    }
  }

  /** Ganti instansi aktif (multi-instansi). */
  function setActiveInstansiId(id) {
    const parsed = parseInstansiId(id);
    const rows = toolbar.instansiOptions.value;
    if (parsed != null && rows.length > 1) {
      const row = rows.find((o) => parseInstansiId(o.instansi_id) === parsed);
      toolbar.curInstansi.value = row ?? null;
    }
    workContextReady.value = Boolean(
      parseInstansiId(toolbar.effectiveInstansiId()) ?? parseInstansiId(instansiId.value),
    );
  }

  return {
    instansiOptions: toolbar.instansiOptions,
    curInstansi: toolbar.curInstansi,
    activeInstansiId,
    needsInstansiPicker,
    workContextReady,
    workContextError,
    withWorkContext,
    loadInstansiOptions,
    setActiveInstansiId,
  };
}
