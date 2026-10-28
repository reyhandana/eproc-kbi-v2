<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Textarea from 'primevue/textarea';
import { useSwal } from '@/composables/useSwal';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** Hasil approval_get (tugas, boleh_memutuskan, …). */
  data: { type: Object, default: null },
  /** Sedang memuat konteks review. */
  loading: { type: Boolean, default: false },
  /** Sedang mengirim keputusan. */
  busy: { type: Boolean, default: false },
  /** Galat muat / putuskan. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['decide']);

// ============================================================
// COMPOSABLES
// ============================================================
/** Dialog konfirmasi sebelum kirim keputusan. */
const { confirm } = useSwal();

// ============================================================
// STATE
// ============================================================
/** Catatan reviewer. */
const catatan = ref('');
/** Keputusan yang sedang dikonfirmasi. */
const pendingKeputusan = ref('');
/** Pesan validasi lokal. */
const localError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Boleh menekan Publish / Koreksi kembali. */
const bolehMemutuskan = computed(() => Boolean(props.data?.boleh_memutuskan));

/** Teks konfirmasi per keputusan. */
const CONFIRM_META = {
  kembali: {
    title: 'Koreksi kembali paket?',
    text: 'Paket akan dikembalikan ke pemohon untuk diperbaiki. Pastikan catatan sudah jelas.',
    confirmText: 'Ya, koreksi kembali',
  },
  approve: {
    title: 'Publish paket?',
    text: 'Paket akan berstatus diumumkan dan siap masuk proses pengadaan.',
    confirmText: 'Ya, publish',
  },
};

// ============================================================
// HANDLERS
// ============================================================
/** Reset form saat konteks tugas berubah. */
function resetForm() {
  catatan.value = '';
  localError.value = '';
  pendingKeputusan.value = '';
}

/** Validasi catatan, konfirmasi, lalu kirim keputusan. */
async function submitDecision(keputusan) {
  localError.value = '';
  if (keputusan !== 'approve' && catatan.value.trim().length < 3) {
    localError.value = 'Catatan wajib diisi (minimal 3 karakter) untuk mengoreksi kembali paket.';
    return;
  }
  const meta = CONFIRM_META[keputusan] ?? CONFIRM_META.approve;
  const ok = await confirm(meta.title, meta.text, meta.confirmText);
  if (!ok) return;

  pendingKeputusan.value = keputusan;
  emit('decide', { keputusan, catatan: catatan.value.trim() });
}

watch(
  () => props.data?.tugas?.approval_tugas_id,
  () => resetForm(),
  { immediate: true },
);

watch(
  () => props.busy,
  (v) => {
    if (!v) pendingKeputusan.value = '';
  },
);
</script>

<template>
  <section class="ppv-card ppv-review-panel">
    <div class="ppv-card-head">
      <div>
        <h3 class="ppv-card-title"><i class="pi pi-clipboard" aria-hidden="true"></i> Review</h3>
        <p class="ppv-card-sub">Publish atau koreksi kembali paket ini.</p>
      </div>
    </div>

    <div v-if="loading" class="ppv-review-loading">Memuat konteks review…</div>

    <template v-else-if="data">
      <Message v-if="!bolehMemutuskan" severity="info" :closable="false" class="mb-3">
        Anda tidak sedang diminta mereview paket ini. Tab ini hanya untuk dilihat.
      </Message>

      <Message v-if="localError || error" severity="error" class="mb-3" :closable="false">
        {{ localError || error }}
      </Message>

      <template v-if="bolehMemutuskan">
        <div class="ppv-review-field mb-3">
          <label for="ppv-review-catatan" class="ppv-review-label">
            Catatan
            <span class="ppv-review-hint"> (wajib untuk koreksi kembali)</span>
          </label>
          <Textarea
            id="ppv-review-catatan"
            v-model="catatan"
            rows="5"
            auto-resize
            class="w-full"
            placeholder="Tuliskan catatan review…"
          />
        </div>

        <div class="ppv-review-actions">
          <Button
            label="Koreksi kembali"
            icon="pi pi-replay"
            severity="secondary"
            outlined
            size="small"
            :loading="busy && pendingKeputusan === 'kembali'"
            :disabled="busy"
            @click="submitDecision('kembali')"
          />
          <Button
            label="Publish"
            icon="pi pi-check"
            severity="success"
            size="small"
            :loading="busy && pendingKeputusan === 'approve'"
            :disabled="busy"
            @click="submitDecision('approve')"
          />
        </div>
      </template>
    </template>

    <template v-else-if="!loading">
      <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
      <Message v-else severity="warn" :closable="false">
        Konteks review tidak tersedia. Buka ulang dari daftar Review Paket.
      </Message>
    </template>
  </section>
</template>
