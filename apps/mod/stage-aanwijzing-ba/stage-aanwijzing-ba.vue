<script setup>
/**
 * Penyusunan Berita Acara Aanwijzing (dibuka sebagai dialog dari ruang E-Aanwijzing / kertas kerja).
 * E-Aanwijzing: panitia menyortir tanya-jawab forum, peserta tercatat otomatis.
 * Offline/online: panitia menulis isi, menandai kehadiran peserta, dan mengisi tanya-jawab sendiri.
 * Setelah disimpan, dokumen .docx dibuat otomatis dan tersedia untuk diunduh.
 */
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import './stage-aanwijzing-ba.css';

/** Payload openModule: aanwijzing_id (wajib), paket_id/paket_tahap_id/paket_kode/paket_judul (informasi). */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'stage-aanwijzing-ba';

// Dispatcher API, RBAC, toast, util tampilan, store modul
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatDate, formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();

/** Bahan dari ba_get. */
const info = ref(null);
/** Sedang memuat bahan. */
const loading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Galat halaman/simpan. */
const error = ref('');
/** Isian umum: nomor, tempat, pembahasan, kesimpulan. */
const form = ref({ nomor: '', tempat: '', pembahasan: '', kesimpulan: '' });
/** Id butir forum yang dimasukkan (E-Aanwijzing). */
const forumDipilih = ref([]);
/** Tanda hadir per penyedia: vendor_id → boolean (offline/online). */
const hadirMap = ref({});
/** Baris tanya-jawab tulisan sendiri (offline/online). */
const butir = ref([]);
/** Penghitung kunci baris butir. */
let seq = 0;

/** Gabungkan prop + payload modal/tab store. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const fromModal =
    modulesStore.modal?.module_id === MODULE_ID && modulesStore.modal.payload && typeof modulesStore.modal.payload === 'object'
      ? { ...modulesStore.modal.payload }
      : {};
  return Object.assign({}, fromModal, fromProps);
}

/** Id aanwijzing target. */
const aanwijzingId = computed(() => String(resolvePayload().aanwijzing_id ?? '').trim());
/** True bila modul dibuka lewat shell modal framework. */
const isModal = computed(() => modulesStore.modal?.visible === true && modulesStore.modal?.module_id === MODULE_ID);
const eAanwijzing = computed(() => !!info.value?.e_aanwijzing);
const bisaDibuat = computed(() => !!info.value?.bisa_dibuat);
const peserta = computed(() => info.value?.peserta ?? []);
const forum = computed(() => info.value?.forum ?? []);
const ba = computed(() => info.value?.ba ?? { ada: false });
const canSimpan = computed(() => can('ba_simpan'));
/** Jumlah peserta hadir untuk ringkasan. */
const jumlahHadir = computed(() =>
  eAanwijzing.value ? peserta.value.filter((p) => p.hadir).length : peserta.value.filter((p) => hadirMap.value[p.vendor_id]).length,
);
/** Form dapat disimpan: hak ada, syarat sesi terpenuhi, dan tempat terisi untuk offline/online. */
const bisaSimpan = computed(
  () => canSimpan.value && bisaDibuat.value && !saving.value && (eAanwijzing.value || form.value.tempat.trim() !== ''),
);

/** Baris butir baru. */
function barisBaru(b = {}) {
  seq += 1;
  return { key: seq, penyedia: b.penyedia ?? '', pertanyaan: b.pertanyaan ?? '', jawaban: b.jawaban ?? '' };
}

/** Terapkan hasil ba_get ke state form. */
function terapkan(r) {
  info.value = r;
  form.value = { ...r.form };
  forumDipilih.value = (r.forum ?? []).filter((f) => f.dipilih).map((f) => f.forum_id);
  hadirMap.value = Object.fromEntries((r.peserta ?? []).map((p) => [p.vendor_id, !!p.hadir]));
  butir.value = (r.butir ?? []).map((b) => barisBaru(b));
}

/** Muat bahan berita acara. */
async function muat() {
  if (!aanwijzingId.value) return;
  loading.value = true;
  error.value = '';
  try {
    const res = await module(MODULE_ID, 'ba', 'get', { aanwijzing_id: aanwijzingId.value });
    terapkan(res?.result?.result ?? res?.result ?? res);
  } catch (e) {
    error.value = formatUserFacingError(e);
    info.value = null;
  } finally {
    loading.value = false;
  }
}

/** Tutup modal (atau tab bila dibuka non-modal). */
function tutup() {
  if (isModal.value) {
    modulesStore.closeModal();
    return;
  }
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Pilih/lepas semua butir forum. */
function pilihSemua(semua) {
  forumDipilih.value = semua ? forum.value.map((f) => f.forum_id) : [];
}

/** Tambah baris tanya-jawab. */
function tambahButir() {
  butir.value.push(barisBaru());
}

/** Hapus baris tanya-jawab. */
function hapusButir(key) {
  butir.value = butir.value.filter((b) => b.key !== key);
}

/** Simpan berita acara → dokumen dibuat otomatis; ruang/kertas kerja diberi tahu lewat event window. */
async function simpan() {
  if (!bisaSimpan.value) return;
  saving.value = true;
  error.value = '';
  try {
    const payload = {
      aanwijzing_id: aanwijzingId.value,
      nomor: form.value.nomor,
      tempat: form.value.tempat,
      pembahasan: form.value.pembahasan,
      kesimpulan: form.value.kesimpulan,
    };
    if (eAanwijzing.value) {
      payload.forum_ids = forumDipilih.value;
    } else {
      payload.butir = butir.value.map(({ penyedia, pertanyaan, jawaban }) => ({ penyedia, pertanyaan, jawaban }));
      payload.peserta = peserta.value.map((p) => ({ vendor_id: p.vendor_id, hadir: !!hadirMap.value[p.vendor_id] }));
    }
    const res = await module(MODULE_ID, 'ba', 'simpan', payload);
    toast.success(res?.message || 'Berita acara dibuat.');
    window.dispatchEvent(new CustomEvent('fw:aanwijzing-ba-saved', { detail: { aanwijzing_id: aanwijzingId.value } }));
    await muat();
  } catch (e) {
    error.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

onMounted(muat);
watch(aanwijzingId, () => muat());
</script>

<template>
  <div class="module-stage-aanwijzing-ba">
    <div class="sab-page">
      <div v-if="loading && !info" class="sab-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-else-if="!aanwijzingId" class="sab-empty-page">
        <i class="pi pi-file-edit" aria-hidden="true"></i>
        <p>Buka berita acara dari ruang E-Aanwijzing atau kertas kerja tahap Aanwijzing.</p>
      </div>

      <AppPageAlert v-else-if="error && !info">{{ error }}</AppPageAlert>

      <template v-else-if="info">
        <p class="sab-sub">
          {{ info.paket?.kode || '—' }}
          <span aria-hidden="true"> · </span>
          {{ info.paket?.judul || '—' }}
          <span aria-hidden="true"> · </span>
          <Tag :value="info.metode_label" severity="info" />
        </p>

        <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
        <Message v-if="!bisaDibuat" severity="warn" :closable="false">{{ info.alasan }}</Message>

        <div v-if="ba.ada" class="sab-existing">
          <i class="pi pi-file-word" aria-hidden="true"></i>
          <div>
            <strong>Berita acara sudah dibuat</strong>
            <small v-if="ba.diperbarui_pada"> · diperbarui {{ formatDate(ba.diperbarui_pada, 'DM3Y_JAM') }}</small>
          </div>
          <a v-if="ba.url" class="p-button p-component p-button-sm p-button-outlined" :href="ba.url" target="_blank" rel="noopener" download>
            <i class="pi pi-download" aria-hidden="true"></i> Unduh (.docx)
          </a>
        </div>

        <!-- Informasi umum -->
        <section class="sab-card">
          <h4><i class="pi pi-info-circle" aria-hidden="true"></i> Informasi</h4>
          <div class="sab-grid">
            <label class="sab-field">
              <span>Nomor berita acara</span>
              <InputText v-model="form.nomor" size="small" maxlength="100" :disabled="!bisaDibuat" />
            </label>
            <label class="sab-field">
              <span>Tempat pelaksanaan <b v-if="!eAanwijzing" class="sab-req">*</b></span>
              <InputText v-model="form.tempat" size="small" maxlength="500" :disabled="!bisaDibuat" />
            </label>
          </div>
        </section>

        <!-- Peserta -->
        <section class="sab-card">
          <h4>
            <i class="pi pi-users" aria-hidden="true"></i> Peserta
            <small class="sab-count">{{ jumlahHadir }} dari {{ peserta.length }} hadir</small>
          </h4>
          <p v-if="eAanwijzing" class="sab-hint">
            Penyedia yang membuka ruang saat sesi dibuka atau mengajukan pertanyaan ditandai hadir otomatis.
          </p>
          <p v-else class="sab-hint">Tandai penyedia yang hadir pada aanwijzing.</p>
          <ul v-if="peserta.length" class="sab-peserta">
            <li v-for="p in peserta" :key="p.vendor_id">
              <template v-if="eAanwijzing">
                <span>{{ p.nama }}</span>
                <Tag :value="p.hadir ? (p.otomatis ? 'Hadir (otomatis)' : 'Hadir') : 'Tidak hadir'" :severity="p.hadir ? 'success' : 'secondary'" />
              </template>
              <label v-else class="sab-check">
                <Checkbox v-model="hadirMap[p.vendor_id]" binary :disabled="!bisaDibuat" :input-id="`hadir-${p.vendor_id}`" />
                <span>{{ p.nama }}</span>
              </label>
            </li>
          </ul>
          <p v-else class="sab-empty">Belum ada penyedia diundang.</p>
        </section>

        <!-- Pembahasan (offline/online) -->
        <section v-if="!eAanwijzing" class="sab-card">
          <h4><i class="pi pi-align-left" aria-hidden="true"></i> Pembahasan</h4>
          <Textarea v-model="form.pembahasan" rows="4" auto-resize maxlength="5000" fluid :disabled="!bisaDibuat" placeholder="Ringkasan jalannya penjelasan pekerjaan" />
        </section>

        <!-- Tanya-jawab -->
        <section class="sab-card">
          <h4>
            <i class="pi pi-comments" aria-hidden="true"></i> Pertanyaan dan Jawaban
            <small v-if="eAanwijzing" class="sab-count">{{ forumDipilih.length }} dari {{ forum.length }} dipilih</small>
          </h4>

          <template v-if="eAanwijzing">
            <p class="sab-hint">
              Pilih pertanyaan dan jawaban yang dimasukkan ke berita acara. Butir terpilih juga ditandai final dan dapat dilihat seluruh penyedia.
            </p>
            <div v-if="forum.length" class="sab-tools">
              <Button label="Pilih semua" size="small" text @click="pilihSemua(true)" />
              <Button label="Kosongkan" size="small" text severity="secondary" @click="pilihSemua(false)" />
            </div>
            <ul v-if="forum.length" class="sab-forum">
              <li v-for="f in forum" :key="f.forum_id">
                <label class="sab-check sab-check--top">
                  <Checkbox v-model="forumDipilih" :value="f.forum_id" :disabled="!bisaDibuat" />
                  <span>
                    <small class="sab-by">{{ f.penyedia }}</small>
                    <span class="sab-q">{{ f.pertanyaan }}</span>
                    <span class="sab-a">{{ f.jawaban }}</span>
                  </span>
                </label>
              </li>
            </ul>
            <p v-else class="sab-empty">Belum ada pertanyaan yang dijawab di forum.</p>
          </template>

          <template v-else>
            <div v-for="(b, i) in butir" :key="b.key" class="sab-row">
              <span class="sab-no">{{ i + 1 }}</span>
              <div class="sab-row-fields">
                <InputText v-model="b.penyedia" size="small" maxlength="255" placeholder="Penyedia penanya (opsional)" :disabled="!bisaDibuat" />
                <Textarea v-model="b.pertanyaan" rows="2" auto-resize maxlength="2000" placeholder="Pertanyaan" fluid :disabled="!bisaDibuat" />
                <Textarea v-model="b.jawaban" rows="2" auto-resize maxlength="4000" placeholder="Jawaban" fluid :disabled="!bisaDibuat" />
              </div>
              <Button icon="pi pi-trash" severity="danger" text rounded size="small" aria-label="Hapus baris" :disabled="!bisaDibuat" @click="hapusButir(b.key)" />
            </div>
            <p v-if="!butir.length" class="sab-empty">Belum ada pertanyaan. Tambahkan bila ada yang dibahas.</p>
            <Button label="Tambah pertanyaan" icon="pi pi-plus" size="small" outlined :disabled="!bisaDibuat" @click="tambahButir" />
          </template>
        </section>

        <!-- Kesimpulan -->
        <section class="sab-card">
          <h4><i class="pi pi-check-square" aria-hidden="true"></i> Kesimpulan</h4>
          <Textarea v-model="form.kesimpulan" rows="3" auto-resize maxlength="5000" fluid :disabled="!bisaDibuat" placeholder="Kesimpulan atau keputusan rapat (opsional)" />
        </section>

        <footer class="sab-foot">
          <Button label="Tutup" severity="secondary" outlined size="small" @click="tutup" />
          <Button
            v-if="canSimpan"
            :label="ba.ada ? 'Perbarui Berita Acara' : 'Buat Berita Acara'"
            icon="pi pi-file-export"
            size="small"
            :loading="saving"
            :disabled="!bisaSimpan"
            @click="simpan"
          />
        </footer>
      </template>
    </div>
  </div>
</template>
