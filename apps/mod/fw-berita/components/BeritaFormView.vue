<script setup>
/**
 * Form create/edit artikel berita — dipakai di modal list.
 */
import { computed, onMounted, ref, watch } from 'vue';
import Checkbox from 'primevue/checkbox';
import DatePicker from 'primevue/datepicker';
import Editor from 'primevue/editor';
import InputText from 'primevue/inputtext';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { unwrapRecord } from '../helpers.js';
import 'quill/dist/quill.snow.css';

const props = defineProps({
  /** ID artikel untuk mode edit (null = create). */
  articleId: { type: [Number, String, null], default: null },
  /** Mode form: create | edit. */
  mode: { type: String, default: 'create' },
});

const emit = defineEmits(['cancel', 'saved']);

/** ID modul dispatcher. */
const MODULE_ID = 'fw-berita';

const { module } = useApi();
const toast = useToast();
const { formatUserFacingError } = useUtils();

/** Spinner muat detail edit. */
const loading = ref(false);
/** Memaksa remount Editor saat isi dari server. */
const editorMountKey = ref(0);

/** Opsi jenis di form. */
const formJenisOptions = [
  { label: 'Berita', value: 'berita' },
  { label: 'Blog', value: 'blog' },
  { label: 'Pengumuman', value: 'pengumuman' },
];

/** Opsi status di form. */
const formStatusOptions = [
  { label: 'Draf', value: 'draft' },
  { label: 'Tayang', value: 'published' },
  { label: 'Diarsipkan', value: 'archived' },
];

/** State form artikel. */
const form = ref(emptyForm());

/** Mode edit aktif. */
const isEdit = computed(() => props.mode === 'edit' || Boolean(props.articleId));

/** State form kosong. */
function emptyForm() {
  return {
    judul: '',
    slug: '',
    ringkasan: '',
    isi: '',
    jenis: 'berita',
    status: 'draft',
    pinned: false,
    gambar_url: '',
    publish_start: null,
    publish_end: null,
  };
}

/** Parse nilai tanggal dari API ke Date untuk DatePicker. */
function parseFormDate(v) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Serialisasi Date form ke ISO untuk API. */
function toIsoOrNull(d) {
  if (!d || !(d instanceof Date) || Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

/** Payload jadwal tayang untuk insert/update. */
function publishPayload() {
  if (form.value.status !== 'published') return {};
  return {
    publish_start: toIsoOrNull(form.value.publish_start),
    publish_end: toIsoOrNull(form.value.publish_end),
  };
}

/** Muat detail artikel untuk edit. */
async function loadArticle() {
  const id = Number(props.articleId);
  if (!id) return;
  loading.value = true;
  try {
    const res = await module(MODULE_ID, 'data', 'get', { id });
    const d = unwrapRecord(res.result);
    form.value = {
      judul: d.judul ?? '',
      slug: d.slug ?? '',
      ringkasan: d.ringkasan ?? '',
      isi: d.isi ?? '',
      jenis: d.jenis ?? 'berita',
      status: d.status ?? 'draft',
      pinned: Boolean(d.pinned),
      gambar_url: d.gambar_url ?? '',
      publish_start: parseFormDate(d.publish_start ?? d.published_at),
      publish_end: parseFormDate(d.publish_end),
    };
    editorMountKey.value += 1;
  } catch (e) {
    toast.error(formatUserFacingError(e));
    emit('cancel');
  } finally {
    loading.value = false;
  }
}

/** Validasi + simpan insert/update. */
async function handleSave() {
  const judul = form.value.judul?.trim() ?? '';
  if (!judul) {
    toast.warning('Judul wajib diisi');
    return;
  }
  if (form.value.status === 'published' && !form.value.publish_start) {
    toast.warning('Mulai tayang wajib diisi saat status Tayang');
    return;
  }
  if (
    form.value.publish_start
    && form.value.publish_end
    && form.value.publish_end.getTime() < form.value.publish_start.getTime()
  ) {
    toast.warning('Akhir tayang tidak boleh lebih awal dari mulai tayang');
    return;
  }

  const payload = {
    judul,
    slug: form.value.slug?.trim() || undefined,
    ringkasan: form.value.ringkasan?.trim() || '',
    isi: form.value.isi ?? '',
    jenis: form.value.jenis,
    status: form.value.status,
    pinned: form.value.pinned ? 1 : 0,
    gambar_url: form.value.gambar_url?.trim() || '',
    ...publishPayload(),
  };

  try {
    if (isEdit.value) {
      await module(MODULE_ID, 'data', 'update', { id: Number(props.articleId), ...payload });
      toast.success('Artikel diperbarui');
      emit('saved', { id: Number(props.articleId), judul, mode: 'edit' });
    } else {
      const res = await module(MODULE_ID, 'data', 'insert', payload);
      const id = Number(res.result?.id ?? res.result?.result?.id ?? 0);
      toast.success('Artikel ditambahkan');
      emit('saved', { id, judul, mode: 'create' });
    }
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

watch(
  () => form.value.status,
  (st) => {
    if (st === 'published' && !form.value.publish_start) {
      form.value.publish_start = new Date();
    }
    if (st !== 'published') {
      form.value.publish_start = null;
      form.value.publish_end = null;
    }
  },
);

onMounted(() => {
  if (isEdit.value) void loadArticle();
});

defineExpose({ handleSave });
</script>

<template>
  <div class="fb-form-embedded">
    <div v-if="loading" class="flex justify-content-center py-6">
      <ProgressSpinner style="width: 2.5rem; height: 2.5rem" stroke-width="4" />
    </div>
    <div v-else class="fb-form-grid">
      <div class="fb-field fb-field--full">
        <label for="fb-judul">Judul</label>
        <InputText id="fb-judul" v-model="form.judul" class="w-full" size="small" fluid />
      </div>
      <div class="fb-field fb-field--full">
        <label for="fb-slug">Slug (opsional)</label>
        <InputText
          id="fb-slug"
          v-model="form.slug"
          class="w-full"
          size="small"
          fluid
          placeholder="Otomatis dari judul jika kosong"
        />
      </div>
      <div class="fb-field">
        <label for="fb-jenis">Jenis</label>
        <Select
          id="fb-jenis"
          v-model="form.jenis"
          :options="formJenisOptions"
          option-label="label"
          option-value="value"
          class="w-full"
          size="small"
          fluid
        />
      </div>
      <div class="fb-field">
        <label for="fb-status">Status</label>
        <Select
          id="fb-status"
          v-model="form.status"
          :options="formStatusOptions"
          option-label="label"
          option-value="value"
          class="w-full"
          size="small"
          fluid
        />
      </div>
      <template v-if="form.status === 'published'">
        <div class="fb-field">
          <label for="fb-publish-start">Mulai tayang</label>
          <DatePicker
            id="fb-publish-start"
            v-model="form.publish_start"
            class="w-full"
            size="small"
            fluid
            show-time
            hour-format="24"
            date-format="dd/mm/yy"
            placeholder="Tanggal & jam mulai"
          />
        </div>
        <div class="fb-field">
          <label for="fb-publish-end">Akhir tayang (opsional)</label>
          <DatePicker
            id="fb-publish-end"
            v-model="form.publish_end"
            class="w-full"
            size="small"
            fluid
            show-time
            hour-format="24"
            date-format="dd/mm/yy"
            show-clear
            placeholder="Tanpa batas jika kosong"
          />
        </div>
      </template>
      <div class="fb-field fb-field--full flex flex-row align-items-center gap-2">
        <Checkbox v-model="form.pinned" input-id="fb-pinned" binary />
        <label for="fb-pinned" class="cursor-pointer font-medium">Sematkan (pengumuman penting)</label>
      </div>
      <div class="fb-field fb-field--full">
        <label for="fb-ringkasan">Ringkasan</label>
        <Textarea
          id="fb-ringkasan"
          v-model="form.ringkasan"
          class="w-full"
          rows="2"
          auto-resize
          placeholder="Cuplikan singkat untuk daftar"
        />
      </div>
      <div class="fb-field fb-field--full">
        <span id="fb-isi-label" class="fb-field-label">Isi artikel</span>
        <div class="fb-editor w-full">
          <Editor
            :key="editorMountKey"
            v-model="form.isi"
            :editor-style="{ minHeight: '280px' }"
            placeholder="Tulis isi artikel…"
            aria-labelledby="fb-isi-label"
          />
        </div>
      </div>
      <div class="fb-field fb-field--full">
        <label for="fb-gambar">URL gambar utama (opsional)</label>
        <InputText
          id="fb-gambar"
          v-model="form.gambar_url"
          class="w-full"
          size="small"
          fluid
          placeholder="https://…"
        />
      </div>
    </div>
  </div>
</template>
