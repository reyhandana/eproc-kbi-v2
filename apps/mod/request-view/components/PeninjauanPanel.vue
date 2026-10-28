<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useSwal } from '@/composables/useSwal';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** Hasil approval_get (tugas, available_actions, next_routing, …). */
  data: { type: Object, default: null },
  /** Sedang memuat konteks approval. */
  loading: { type: Boolean, default: false },
  /** Sedang mengirim keputusan. */
  busy: { type: Boolean, default: false },
  /** Galat muat / putuskan. */
  error: { type: String, default: '' },
  /** `form` = kartu aksi di tab Approval; `standalone` = tab lama. */
  variant: { type: String, default: 'standalone' },
  /** Payload membawa approval_tugas_id (inbox approval). */
  hasApprovalTask: { type: Boolean, default: false },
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
/** Catatan approver di form peninjauan. */
const catatan = ref('');
/** Keputusan yang sedang dikonfirmasi (untuk meta tombol). */
const pendingKeputusan = ref('');
/** Opsi routing HYBRID terpilih. */
const selectedRoute = ref('');
/** Pesan validasi lokal. */
const localError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Boleh menekan tombol keputusan. */
const bolehMemutuskan = computed(() => Boolean(props.data?.boleh_memutuskan));
/** Kartu form di tab Approval. */
const isFormVariant = computed(() => props.variant === 'form');
/** Tampilan ikon + keterangan bila tidak ada form keputusan (variant form). */
const approvalIdle = computed(() => {
  if (!isFormVariant.value || props.loading || bolehMemutuskan.value) {
    return null;
  }
  if (!props.hasApprovalTask) {
    return {
      icon: 'pi pi-inbox',
      title: 'Tidak ada aksi approval',
      hint: 'Keputusan hanya tersedia bila Purchase Request dibuka dari daftar Approval dengan tugas yang ditugaskan kepada Anda.',
    };
  }
  if (props.error && !props.data) {
    return {
      icon: 'pi pi-exclamation-circle',
      title: 'Konteks approval belum dimuat',
      hint: props.error,
    };
  }
  if (props.data) {
    return {
      icon: 'pi pi-eye',
      title: 'Tidak ada aksi untuk Anda',
      hint: 'Anda tidak sedang diminta memutuskan Purchase Request ini. Lihat riwayat persetujuan di kartu sebelah kiri.',
    };
  }
  return {
    icon: 'pi pi-clock',
    title: 'Menunggu konteks approval',
    hint: 'Muat ulang halaman atau buka kembali dari daftar Approval bila Anda seharusnya memutuskan.',
  };
});
/** Aksi primer dari WME (APPROVE atau VERIFY). */
const primaryAction = computed(() => {
  const actions = Array.isArray(props.data?.available_actions) ? props.data.available_actions : [];
  const verify = actions.find((a) => String(a.action).toUpperCase() === 'VERIFY');
  if (verify) return { keputusan: 'verify', label: verify.label || 'Verifikasi' };
  const approve = actions.find((a) => String(a.action).toUpperCase() === 'APPROVE');
  return { keputusan: 'approve', label: approve?.label || 'Setujui' };
});
/** Routing HYBRID: tampilkan pilihan tujuan saat setuju/verifikasi. */
const showRoutePicker = computed(() => {
  const nr = props.data?.next_routing;
  const mode = String(nr?.mode ?? 'AUTO').toUpperCase();
  const opts = Array.isArray(nr?.options) ? nr.options : [];
  return mode === 'HYBRID' && opts.length > 0;
});
/** Opsi Select routing. */
const routeOptions = computed(() => {
  const opts = Array.isArray(props.data?.next_routing?.options) ? props.data.next_routing.options : [];
  return opts.map((o) => ({
    value: String(o.option_id ?? ''),
    label: String(o.label || o.option_id || ''),
  }));
});

/** Teks konfirmasi per jenis keputusan. */
const CONFIRM_META = {
  kembali: {
    title: 'Kembalikan Purchase Request?',
    text: 'Purchase Request akan dikembalikan ke pemohon untuk revisi.',
    confirmText: 'Ya, kembalikan',
  },
  reject: {
    title: 'Tolak Purchase Request?',
    text: 'Pastikan alasan penolakan sudah tercantum di catatan. Keputusan tolak menghentikan alur persetujuan.',
    confirmText: 'Ya, tolak',
  },
  approve: {
    title: 'Setujui Purchase Request?',
    text: 'Keputusan setuju akan melanjutkan alur persetujuan.',
    confirmText: 'Ya, setujui',
  },
  verify: {
    title: 'Verifikasi Purchase Request?',
    text: 'Keputusan verifikasi akan melanjutkan alur persetujuan.',
    confirmText: 'Ya, verifikasi',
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
  const def = props.data?.next_routing?.default_option_id;
  selectedRoute.value = def ? String(def) : (routeOptions.value[0]?.value ?? '');
}

/** Validasi catatan, konfirmasi, lalu kirim keputusan. */
async function submitDecision(keputusan) {
  localError.value = '';
  const wajibCatatan = keputusan !== 'approve' && keputusan !== 'verify';
  if (wajibCatatan && catatan.value.trim().length < 3) {
    localError.value =
      'Catatan wajib diisi (minimal 3 karakter) untuk menolak atau mengembalikan Purchase Request.';
    return;
  }
  const meta = CONFIRM_META[keputusan] ?? CONFIRM_META.approve;
  const ok = await confirm(meta.title, meta.text, meta.confirmText);
  if (!ok) return;

  pendingKeputusan.value = keputusan;
  const payload = { keputusan, catatan: catatan.value.trim() };
  const def = String(props.data?.next_routing?.default_option_id ?? '');
  if (
    showRoutePicker.value &&
    (keputusan === 'approve' || keputusan === 'verify') &&
    selectedRoute.value &&
    selectedRoute.value !== def
  ) {
    payload.next_routing = { selected_option_id: selectedRoute.value };
  }
  emit('decide', payload);
}

watch(
  () => props.data?.tugas?.approval_tugas_id,
  () => resetForm(),
  { immediate: true },
);

/** Lepas indikator loading tombol setelah API selesai (sukses atau galat). */
watch(
  () => props.busy,
  (v) => {
    if (!v) pendingKeputusan.value = '';
  },
);
</script>

<template>
  <section class="pl-d-card rv-peninjauan">
    <h2 class="pl-d-card-title">
      <i :class="isFormVariant ? 'pi pi-check-square' : 'pi pi-clipboard'" aria-hidden="true"></i>
      {{ isFormVariant ? 'Keputusan' : 'Peninjauan' }}
    </h2>

    <div v-if="loading" class="rv-peninjauan-loading">Memuat konteks persetujuan…</div>

    <div v-else-if="approvalIdle" class="rv-approval-idle">
      <span class="rv-approval-idle-icon" aria-hidden="true"><i :class="approvalIdle.icon" /></span>
      <p class="rv-approval-idle-title">{{ approvalIdle.title }}</p>
      <p class="rv-approval-idle-hint">{{ approvalIdle.hint }}</p>
    </div>

    <template v-else-if="data">
      <Message v-if="!isFormVariant && !bolehMemutuskan" severity="info" :closable="false" class="mb-3">
        Anda tidak sedang diminta memutuskan Purchase Request ini. Tab ini hanya untuk dilihat.
      </Message>

      <Message v-if="localError || (!isFormVariant && error)" severity="error" class="mb-3" :closable="false">
        {{ localError || error }}
      </Message>

      <template v-if="bolehMemutuskan">
        <div v-if="showRoutePicker" class="rv-peninjauan-field mb-3">
          <label for="rv-peninjauan-route" class="rv-peninjauan-label">Langkah berikutnya</label>
          <Select
            id="rv-peninjauan-route"
            v-model="selectedRoute"
            :options="routeOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih tujuan"
            class="w-full"
            size="small"
          />
        </div>

        <div class="rv-peninjauan-field mb-3">
          <label for="rv-peninjauan-catatan" class="rv-peninjauan-label">
            Catatan
            <span class="rv-peninjauan-hint"> (wajib untuk tolak / kembalikan)</span>
          </label>
          <Textarea
            id="rv-peninjauan-catatan"
            v-model="catatan"
            rows="5"
            auto-resize
            class="w-full"
            placeholder="Tuliskan catatan peninjauan…"
          />
        </div>

        <div class="rv-peninjauan-actions">
          <Button
            label="Kembalikan"
            icon="pi pi-replay"
            severity="secondary"
            outlined
            size="small"
            :loading="busy && pendingKeputusan === 'kembali'"
            :disabled="busy"
            @click="submitDecision('kembali')"
          />
          <Button
            label="Tolak"
            icon="pi pi-times"
            severity="danger"
            outlined
            size="small"
            :loading="busy && pendingKeputusan === 'reject'"
            :disabled="busy"
            @click="submitDecision('reject')"
          />
          <Button
            :label="primaryAction.label"
            :icon="primaryAction.keputusan === 'verify' ? 'pi pi-verified' : 'pi pi-check'"
            severity="success"
            size="small"
            :loading="busy && (pendingKeputusan === 'approve' || pendingKeputusan === 'verify')"
            :disabled="busy"
            @click="submitDecision(primaryAction.keputusan)"
          />
        </div>
      </template>
    </template>

    <template v-else-if="!loading && !isFormVariant">
      <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
      <Message v-else severity="warn" :closable="false">
        Konteks persetujuan tidak tersedia untuk Purchase Request ini. Pastikan dibuka dari inbox Approval dengan tugas yang valid.
      </Message>
    </template>
  </section>
</template>
