<script setup>
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import ToggleSwitch from 'primevue/toggleswitch';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { nextKategoriKode } from '../../_shared/eprocBeritaHelpers.ts';

const props = defineProps({
    /** Dialog terbuka. */
    visible: { type: Boolean, default: false },
    /** Modul pemilik action kategori. */
    moduleId: { type: String, required: true },
});

const emit = defineEmits(['update:visible', 'saved']);

/** Dispatcher, toast, dan konfirmasi. */
const { module } = useApi();
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();

/** Daftar kategori yang sedang dimuat. */
const rows = ref([]);
/** Sedang memuat daftar. */
const loading = ref(false);
/** Pesan galat di dalam dialog. */
const error = ref('');
/** Baris yang sedang diubah. Kosong = kategori baru. */
const editingId = ref('');
/** Induk kategori. Kosong = tingkat pertama. */
const parentId = ref('');
/** Kode hierarki, misalnya 01.02. */
const kode = ref('');
/** Nama kategori. */
const nama = ref('');
/** Kategori masih bisa dipilih di form berita. */
const aktif = ref(true);
/** Sedang menyimpan. */
const saving = ref(false);

/** Pilihan induk dengan label kode. */
const parentOptions = computed(() => rows.value
    .filter((row) => row.berita_kategori_id !== editingId.value)
    .map((row) => ({
        value: row.berita_kategori_id,
        label: `${row.berita_kategori_kode} — ${row.berita_kategori_nama}`,
    })));

/** Kode semua kategori untuk usulan kode berikutnya. */
const semuaKode = computed(() => rows.value.map((row) => String(row.berita_kategori_kode ?? '')));

/** Payload daftar: array langsung atau bungkus lama. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Muat pohon kategori. */
async function loadRows() {
    loading.value = true;
    error.value = '';
    try {
        const res = await module(props.moduleId, 'kategori', 'list', {});
        rows.value = unwrapList(res.result);
    } catch (e) {
        error.value = formatUserFacingError(e);
    } finally {
        loading.value = false;
    }
}

/** Kosongkan form menjadi kategori baru di tingkat pertama. */
function resetForm() {
    editingId.value = '';
    parentId.value = '';
    nama.value = '';
    aktif.value = true;
    kode.value = nextKategoriKode(null, semuaKode.value);
}

/** Isi form dari satu baris. */
function editRow(row) {
    editingId.value = String(row.berita_kategori_id);
    parentId.value = row.parent_id ? String(row.parent_id) : '';
    kode.value = String(row.berita_kategori_kode ?? '');
    nama.value = String(row.berita_kategori_nama ?? '');
    aktif.value = row.berita_kategori_aktif !== false;
}

/** Siapkan anak dari baris induk. */
function addChild(row) {
    editingId.value = '';
    parentId.value = String(row.berita_kategori_id);
    nama.value = '';
    aktif.value = true;
    kode.value = String(row.saran_kode || nextKategoriKode(String(row.berita_kategori_kode), semuaKode.value));
}

/** Simpan kategori. */
async function save() {
    saving.value = true;
    error.value = '';
    try {
        const res = await module(props.moduleId, 'kategori', 'save', {
            berita_kategori_id: editingId.value || undefined,
            parent_id: parentId.value || null,
            berita_kategori_kode: kode.value,
            berita_kategori_nama: nama.value,
            berita_kategori_aktif: aktif.value ? 1 : 0,
        });
        toast.success(res.message || 'Kategori disimpan.');
        await loadRows();
        resetForm();
        emit('saved');
    } catch (e) {
        error.value = formatUserFacingError(e);
    } finally {
        saving.value = false;
    }
}

/** Hapus kategori yang tidak dipakai. */
async function remove(row) {
    const ok = await confirmDelete('Hapus kategori?', `Kategori "${row.berita_kategori_nama}" akan dihapus.`);
    if (!ok) return;
    error.value = '';
    try {
        const res = await module(props.moduleId, 'kategori', 'delete', { berita_kategori_id: row.berita_kategori_id });
        toast.success(res.message || 'Kategori dihapus.');
        await loadRows();
        emit('saved');
    } catch (e) {
        error.value = formatUserFacingError(e);
    }
}

/** Perbarui usulan kode saat induk berubah pada kategori baru. */
function onParentChange() {
    if (editingId.value) return;
    const parent = rows.value.find((row) => row.berita_kategori_id === parentId.value);
    kode.value = parent
        ? String(parent.saran_kode || nextKategoriKode(String(parent.berita_kategori_kode), semuaKode.value))
        : nextKategoriKode(null, semuaKode.value);
}

/** Tutup dialog. */
function close() {
    emit('update:visible', false);
}

watch(() => props.visible, (open) => {
    if (!open) return;
    resetForm();
    void loadRows().then(() => {
        if (!editingId.value) kode.value = nextKategoriKode(null, semuaKode.value);
    });
});
</script>

<template>
    <AppModalDialog
        :visible="visible"
        variant="primary"
        icon="pi pi-sitemap"
        title="Kategori berita"
        subtitle="Kode berjenjang, misalnya 01 lalu 01.01"
        size="form"
        @update:visible="emit('update:visible', $event)"
    >
        <Message v-if="error" severity="error" :closable="false" class="mb-3">{{ error }}</Message>
        <div class="bk-layout">
            <div class="bk-list">
                <p v-if="!loading && !rows.length" class="bk-empty">Belum ada kategori.</p>
                <button
                    v-for="row in rows"
                    :key="row.berita_kategori_id"
                    type="button"
                    class="bk-row"
                    :style="{ paddingLeft: `${0.6 + String(row.berita_kategori_kode).split('.').length * 0.75}rem` }"
                    @click="editRow(row)"
                >
                    <strong>{{ row.berita_kategori_kode }}</strong>
                    <span>{{ row.berita_kategori_nama }}</span>
                    <em v-if="!row.berita_kategori_aktif">Nonaktif</em>
                    <span class="bk-row-actions">
                        <button type="button" aria-label="Tambah subkategori" @click.stop="addChild(row)"><i class="pi pi-plus"></i></button>
                        <button type="button" aria-label="Hapus kategori" @click.stop="remove(row)"><i class="pi pi-trash"></i></button>
                    </span>
                </button>
            </div>
            <div class="bk-form">
                <label>Induk</label>
                <Select v-model="parentId" :options="parentOptions" option-label="label" option-value="value" placeholder="Tingkat pertama" show-clear filter size="small" class="w-full" @change="onParentChange" />
                <label class="mt-3">Kode <span class="bk-req">*</span></label>
                <InputText v-model="kode" size="small" class="w-full" />
                <small class="bk-hint">Anak meneruskan kode induk. Contoh: 01.02</small>
                <label class="mt-3">Nama <span class="bk-req">*</span></label>
                <InputText v-model="nama" size="small" class="w-full" />
                <div class="bk-aktif">
                    <ToggleSwitch v-model="aktif" input-id="bk-aktif" />
                    <label for="bk-aktif">Aktif</label>
                </div>
            </div>
        </div>
        <template #footer>
            <Button label="Tutup" severity="secondary" outlined size="small" @click="close" />
            <Button label="Kategori baru" severity="secondary" outlined size="small" @click="resetForm" />
            <Button label="Simpan kategori" icon="pi pi-check" size="small" :loading="saving" @click="save" />
        </template>
    </AppModalDialog>
</template>
