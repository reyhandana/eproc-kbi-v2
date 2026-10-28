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
  /** Hasil inbox_review_get. */
  data: { type: Object, default: null },
  /** Sedang memuat konteks review. */
  loading: { type: Boolean, default: false },
  /** Sedang mengirim aksi. */
  busy: { type: Boolean, default: false },
  /** Galat muat / aksi. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['decide']);

// ============================================================
// COMPOSABLES
// ============================================================
/** Dialog konfirmasi sebelum kirim. */
const { confirm } = useSwal();

// ============================================================
// STATE
// ============================================================
/** Catatan review pengadaan. */
const catatan = ref('');
/** Aksi yang sedang dikonfirmasi. */
const pendingAksi = ref('');
/** Pesan validasi lokal. */
const localError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Boleh menekan Tolak / Tandai siap. */
const bolehMemutuskan = computed(() => Boolean(props.data?.boleh_memutuskan));

// ============================================================
// HANDLERS
// ============================================================
/** Reset form saat konteks berubah. */
function resetForm() {
  catatan.value = '';
  localError.value = '';
  pendingAksi.value = '';
}

/** Validasi, konfirmasi, lalu kirim aksi review. */
async function submitAksi(aksi) {
  localError.value = '';
  if (aksi === 'reject' && catatan.value.trim().length < 3) {
    localError.value = 'Catatan wajib diisi (minimal 3 karakter) untuk menolak Purchase Request.';
    return;
  }
  const meta =
    aksi === 'reject'
      ? {
          title: 'Tolak Purchase Request?',
          text: 'PR akan dikembalikan ke pemohon untuk revisi. Pastikan alasan sudah tercantum di catatan.',
          confirmText: 'Ya, tolak',
        }
      : {
          title: 'Tandai siap dikonsolidasi?',
          text: 'PR akan siap dipilih untuk pembentukan paket pengadaan.',
          confirmText: 'Ya, tandai siap',
        };
  const ok = await confirm(meta.title, meta.text, meta.confirmText);
  if (!ok) return;

  pendingAksi.value = aksi;
  emit('decide', { aksi, catatan: catatan.value.trim() });
}

watch(
  () => props.data?.request_id,
  () => resetForm(),
  { immediate: true },
);

watch(
  () => props.busy,
  (v) => {
    if (!v) pendingAksi.value = '';
  },
);
</script>

<template>
  <section class="pl-d-card rv-peninjauan">
    <h2 class="pl-d-card-title"><i class="pi pi-clipboard" aria-hidden="true"></i>Peninjauan pengadaan</h2>

    <div v-if="loading" class="rv-peninjauan-loading">Memuat konteks peninjauan…</div>

    <template v-else-if="data">
      <Message v-if="!bolehMemutuskan" severity="info" :closable="false" class="mb-3">
        <template v-if="data.inbox_status === 'siap_dikonsolidasi'">
          Purchase Request ini sudah ditandai siap dikonsolidasi.
        </template>
        <template v-else-if="data.inbox_status === 'diproses'">
          Purchase Request ini sudah masuk proses pengadaan; peninjauan tidak dapat diubah.
        </template>
        <template v-else>
          Anda tidak sedang diminta meninjau Purchase Request ini.
        </template>
      </Message>

      <Message v-if="localError || error" severity="error" class="mb-3" :closable="false">
        {{ localError || error }}
      </Message>

      <template v-if="bolehMemutuskan">
        <div class="rv-peninjauan-field mb-3">
          <label for="rv-inbox-catatan" class="rv-peninjauan-label">
            Catatan
            <span class="rv-peninjauan-hint"> (wajib untuk tolak)</span>
          </label>
          <Textarea
            id="rv-inbox-catatan"
            v-model="catatan"
            rows="5"
            auto-resize
            class="w-full"
            placeholder="Tuliskan catatan peninjauan…"
          />
        </div>

        <div class="rv-peninjauan-actions">
          <Button
            label="Tolak"
            icon="pi pi-times"
            severity="danger"
            outlined
            size="small"
            :loading="busy && pendingAksi === 'reject'"
            :disabled="busy"
            @click="submitAksi('reject')"
          />
          <Button
            label="Tandai siap konsolidasi"
            icon="pi pi-check"
            severity="success"
            size="small"
            :loading="busy && pendingAksi === 'mark_ready'"
            :disabled="busy"
            @click="submitAksi('mark_ready')"
          />
        </div>
      </template>
    </template>

    <template v-else-if="!loading">
      <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
      <Message v-else severity="warn" :closable="false">
        Konteks peninjauan tidak tersedia. Pastikan dibuka dari Request Masuk.
      </Message>
    </template>
  </section>
</template>
