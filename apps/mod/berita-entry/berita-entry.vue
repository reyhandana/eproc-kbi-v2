<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import MultiSelect from 'primevue/multiselect';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Textarea from 'primevue/textarea';
import { useApi } from '@/composables/useApi';
import { useBeritaView } from '@/composables/useBeritaView';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import BeritaEditor from './components/BeritaEditor.vue';
import RefStatusTag from './components/RefStatusTag.vue';
import { evaluateForm, validateForSave } from './form-rules.ts';
import './berita-entry.css';

/** Payload tab: create tanpa id, edit dengan berita_id. */
const props = defineProps({
    payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'berita-entry';

/** Dispatcher, izin, toast, dan penutup tab. */
const { module, moduleWithFiles } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();
const { openBeritaView } = useBeritaView(MODULE_ID);

/** Pilihan jenis. */
const jenisOptions = [
    { label: 'Berita', value: 'berita' },
    { label: 'Pengumuman', value: 'pengumuman' },
];
/** Sasaran unit. */
const unitModes = [
    { label: 'Tidak', value: 'none' },
    { label: 'Semua unit', value: 'semua' },
    { label: 'Unit tertentu', value: 'spesifik' },
];
/** Sasaran vendor. */
const vendorModes = [
    { label: 'Tidak', value: 'none' },
    { label: 'Semua vendor', value: 'semua' },
    { label: 'Kategori', value: 'kategori' },
    { label: 'Ikut pengadaan', value: 'pengadaan' },
];

/** Sedang memuat form. */
const loading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Galat simpan, ditampilkan di halaman. */
const formError = ref('');
/** Galat muat halaman. */
const pageError = ref('');
/** Kategori aktif. */
const kategoriOptions = ref([]);
/** Unit kerja. */
const unitOptions = ref([]);
/** Kategori usaha vendor. */
const vendorKategoriOptions = ref([]);
/** Pengadaan yang bisa dipilih. */
const paketOptions = ref([]);
/** Berkas sampul yang belum diunggah. */
const pendingFile = ref(null);
/** Pratinjau berkas lokal. */
const previewUrl = ref('');

/** Isian form. */
const form = reactive({
    berita_id: '',
    berita_jenis: 'pengumuman',
    berita_judul: '',
    berita_kategori_id: '',
    berita_ringkasan: '',
    berita_isi: '',
    berita_sampul: '',
    berita_sematkan: false,
    berita_tayang_mulai: null,
    berita_tayang_selesai: null,
    berita_status: 'draf',
    publik: true,
    unitMode: 'none',
    unitIds: [],
    vendorMode: 'none',
    vendorKategori: [],
    pengadaanAktif: false,
    paketIds: [],
});

/** Boleh menyimpan. */
const editable = computed(() => (form.berita_id ? can('berita_update') : can('berita_insert')));
/** Judul header. */
const formTitle = computed(() => (form.berita_id ? 'Ubah berita' : 'Tulis berita'));
/** URL sampul: berkas baru atau yang sudah tersimpan. */
const coverUrl = computed(() => previewUrl.value || form.berita_sampul || '');
/** Nama berkas sampul. */
const coverName = computed(() => pendingFile.value?.name || String(form.berita_sampul || '').split('/').pop() || '');

/** Teks polos dari HTML editor. */
function plainHtml(html) {
    return String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
}

/** Tujuan pembaca yang akan dikirim. */
function buildAudiens() {
    const rules = [];
    if (form.publik) rules.push({ jenis: 'publik' });
    if (form.unitMode === 'semua') rules.push({ jenis: 'unit_semua' });
    if (form.unitMode === 'spesifik') {
        for (const id of form.unitIds) rules.push({ jenis: 'unit', ref_id: id });
    }
    if (form.vendorMode === 'semua') rules.push({ jenis: 'vendor_semua' });
    if (form.vendorMode === 'kategori') {
        for (const teks of form.vendorKategori) rules.push({ jenis: 'vendor_kategori', teks });
    }
    if (form.vendorMode === 'pengadaan') {
        if (form.pengadaanAktif) rules.push({ jenis: 'vendor_pengadaan_aktif' });
        for (const id of form.paketIds) rules.push({ jenis: 'vendor_pengadaan', ref_id: id });
    }
    return rules;
}

/** Nilai yang dinilai panel kelengkapan. */
const formValues = computed(() => ({
    berita_judul: form.berita_judul,
    berita_jenis: form.berita_jenis,
    berita_kategori_id: form.berita_kategori_id,
    berita_ringkasan: form.berita_ringkasan,
    isi_ada: plainHtml(form.berita_isi) !== '',
    sampul_ada: Boolean(coverUrl.value),
    audiens_ada: buildAudiens().length > 0,
}));
/** Kelengkapan live. */
const completeness = computed(() => evaluateForm(formValues.value));
/** Label kategori terpilih. */
const kategoriLabel = computed(() => kategoriOptions.value.find((row) => row.id === form.berita_kategori_id)?.label || '—');
/** Ringkasan sasaran untuk panel kanan. */
const audiensLabel = computed(() => {
    const n = buildAudiens().length;
    return n ? `${n} sasaran` : 'Belum dipilih';
});

/** Tanggal dari respons menjadi Date, atau null. */
function asDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

/** Date menjadi ISO, atau null. */
function asIso(value) {
    if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;
    return value.toISOString();
}

/** Isi ulang sasaran dari detail. */
function applyAudiens(rules) {
    const list = Array.isArray(rules) ? rules : [];
    form.publik = list.some((row) => row.jenis === 'publik');
    if (list.some((row) => row.jenis === 'unit_semua')) form.unitMode = 'semua';
    else if (list.some((row) => row.jenis === 'unit')) {
        form.unitMode = 'spesifik';
        form.unitIds = list.filter((row) => row.jenis === 'unit').map((row) => row.ref_id);
    } else form.unitMode = 'none';
    if (list.some((row) => row.jenis === 'vendor_semua')) form.vendorMode = 'semua';
    else if (list.some((row) => row.jenis === 'vendor_kategori')) {
        form.vendorMode = 'kategori';
        form.vendorKategori = list.filter((row) => row.jenis === 'vendor_kategori').map((row) => row.teks);
    } else if (list.some((row) => row.jenis === 'vendor_pengadaan' || row.jenis === 'vendor_pengadaan_aktif')) {
        form.vendorMode = 'pengadaan';
        form.pengadaanAktif = list.some((row) => row.jenis === 'vendor_pengadaan_aktif');
        form.paketIds = list.filter((row) => row.jenis === 'vendor_pengadaan').map((row) => row.ref_id);
    } else form.vendorMode = 'none';
}

/** Muat pilihan form. */
async function loadPicklist() {
    const res = await module(MODULE_ID, 'picklist', 'form', {});
    const data = res.result ?? {};
    kategoriOptions.value = (data.kategori ?? []).map((row) => ({
        id: row.id,
        label: `${row.kode} — ${row.nama}`,
    }));
    unitOptions.value = (data.unit ?? []).map((row) => ({
        id: row.organisasi_id,
        label: `${row.organisasi_kode} — ${row.organisasi_nama}`,
    }));
    vendorKategoriOptions.value = data.vendor_kategori ?? [];
    paketOptions.value = (data.paket ?? []).map((row) => ({
        id: row.paket_id,
        label: `${row.paket_kode || 'Tanpa kode'} — ${row.paket_judul}`,
    }));
}

/** Muat tulisan yang diubah. */
async function loadBerita(id) {
    const res = await module(MODULE_ID, 'berita', 'get', { berita_id: id });
    const row = res.result ?? {};
    form.berita_id = String(row.berita_id ?? id);
    form.berita_jenis = row.berita_jenis || 'berita';
    form.berita_judul = row.berita_judul || '';
    form.berita_kategori_id = row.berita_kategori_id || '';
    form.berita_ringkasan = row.berita_ringkasan || '';
    form.berita_isi = row.berita_isi || '';
    form.berita_sampul = row.berita_sampul || '';
    form.berita_sematkan = Boolean(row.berita_sematkan);
    form.berita_tayang_mulai = asDate(row.berita_tayang_mulai);
    form.berita_tayang_selesai = asDate(row.berita_tayang_selesai);
    form.berita_status = row.berita_status || 'draf';
    applyAudiens(row.audiens);
    pendingFile.value = null;
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
    previewUrl.value = '';
}

/** Muat awal halaman. */
async function boot() {
    loading.value = true;
    pageError.value = '';
    try {
        await loadPicklist();
        const id = String(props.payload?.berita_id ?? '').trim();
        if (id) await loadBerita(id);
    } catch (e) {
        pageError.value = formatUserFacingError(e);
    } finally {
        loading.value = false;
    }
}

/** Simpan berkas sampul bila ada yang baru. */
async function uploadCover(id) {
    if (!pendingFile.value) return;
    const res = await moduleWithFiles(MODULE_ID, 'berita', 'sampul_upload', { berita_id: id }, { file: pendingFile.value });
    form.berita_sampul = res.result?.berita_sampul || form.berita_sampul;
    pendingFile.value = null;
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
    previewUrl.value = '';
}

/** Beri tahu daftar agar dimuat ulang. */
function notifySaved(id, openDetail) {
    window.dispatchEvent(new CustomEvent('fw:berita-saved', { detail: { berita_id: id, open_detail: openDetail } }));
}

/** Tutup tab form. */
function closeForm() {
    const tabId = modulesStore.activeTab;
    if (tabId) modulesStore.closeTab(tabId);
}

/** Simpan draf atau terbitkan lalu buka halaman baca. */
async function handleSave(mode) {
    formError.value = '';
    const message = validateForSave(formValues.value, mode);
    if (message) {
        formError.value = message;
        return;
    }
    saving.value = true;
    try {
        const payload = {
            berita_id: form.berita_id || undefined,
            mode: mode === 'lanjut' ? 'terbit' : 'draf',
            berita_jenis: form.berita_jenis,
            berita_judul: form.berita_judul,
            berita_kategori_id: form.berita_kategori_id || null,
            berita_ringkasan: form.berita_ringkasan,
            berita_isi: form.berita_isi,
            berita_sematkan: form.berita_sematkan,
            berita_tayang_mulai: asIso(form.berita_tayang_mulai),
            berita_tayang_selesai: asIso(form.berita_tayang_selesai),
            berita_sampul: form.berita_sampul,
            audiens: buildAudiens(),
        };
        const action = form.berita_id ? 'update' : 'insert';
        const res = await module(MODULE_ID, 'berita', action, payload);
        const id = res.result?.berita_id || form.berita_id;
        form.berita_id = id;
        await uploadCover(id);
        toast.success(res.message || 'Berita disimpan.');
        if (mode === 'lanjut') {
            notifySaved(id, true);
            openBeritaView({ berita_id: id, berita_judul: form.berita_judul });
            closeForm();
            return;
        }
        form.berita_status = 'draf';
        notifySaved(id, false);
        await loadBerita(id);
    } catch (e) {
        formError.value = formatUserFacingError(e);
    } finally {
        saving.value = false;
    }
}

/** Terima sampul dari zona unggah. */
function onCover(file) {
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
    pendingFile.value = file;
    previewUrl.value = URL.createObjectURL(file);
}

/** Hapus sampul dari form. Disimpan saat tombol simpan. */
function clearCover() {
    pendingFile.value = null;
    form.berita_sampul = '';
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
    previewUrl.value = '';
}

watch(() => props.payload?.berita_id, () => { void boot(); });
onMounted(() => { void boot(); });
</script>

<template>
    <div class="module-berita-entry">
        <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
        <header class="re-head">
            <span class="re-head-icon"><i class="pi pi-megaphone" aria-hidden="true"></i></span>
            <div>
                <h1 class="re-title">{{ formTitle }}</h1>
                <p class="re-subtitle">Tulisan untuk halaman publik, unit, atau vendor. Yang publik dan terbit tampil di halaman depan.</p>
            </div>
            <RefStatusTag :status="form.berita_status" class="re-head-status" />
        </header>

        <div v-if="loading" class="be-loading"><ProgressSpinner style="width: 2.5rem; height: 2.5rem" /></div>

        <div v-else class="re-body">
            <Message v-if="formError" severity="error" :closable="false">{{ formError }}</Message>
            <div class="pld-grid">
                <div class="pld-main">
                    <section class="pld-card">
                        <h2 class="pld-card-title"><i class="pi pi-file" aria-hidden="true"></i> Informasi</h2>
                        <div class="pld-fields pld-fields--2">
                            <div class="pld-field pld-span-2">
                                <label>Judul <span class="pld-req">*</span></label>
                                <InputText v-model="form.berita_judul" size="small" class="w-full" maxlength="512" :disabled="!editable" />
                            </div>
                            <div class="pld-field">
                                <label>Jenis <span class="pld-req">*</span></label>
                                <Select v-model="form.berita_jenis" :options="jenisOptions" option-label="label" option-value="value" size="small" class="w-full" :disabled="!editable" />
                            </div>
                            <div class="pld-field">
                                <label>Kategori <span class="pld-req">*</span></label>
                                <Select v-model="form.berita_kategori_id" :options="kategoriOptions" option-label="label" option-value="id" placeholder="Pilih kategori" filter show-clear size="small" class="w-full" :disabled="!editable" />
                            </div>
                            <div class="pld-field pld-span-2">
                                <label>Ringkasan</label>
                                <Textarea v-model="form.berita_ringkasan" rows="3" maxlength="1024" class="w-full" :disabled="!editable" />
                                <small class="pld-hint">{{ form.berita_ringkasan.length }}/1024</small>
                            </div>
                            <div class="pld-field">
                                <label>Mulai tayang</label>
                                <DatePicker v-model="form.berita_tayang_mulai" date-format="dd MM yy" show-icon show-time hour-format="24" size="small" class="w-full" :disabled="!editable" />
                            </div>
                            <div class="pld-field">
                                <label>Selesai tayang</label>
                                <DatePicker v-model="form.berita_tayang_selesai" date-format="dd MM yy" show-icon show-time hour-format="24" size="small" class="w-full" :disabled="!editable" />
                            </div>
                            <div class="pld-field pld-check">
                                <Checkbox v-model="form.berita_sematkan" binary input-id="be-semat" :disabled="!editable" />
                                <label for="be-semat">Sematkan di atas daftar</label>
                            </div>
                        </div>
                    </section>

                    <section class="pld-card">
                        <h2 class="pld-card-title"><i class="pi pi-align-left" aria-hidden="true"></i> Isi</h2>
                        <BeritaEditor v-model="form.berita_isi" :disabled="!editable" />
                    </section>

                    <section class="pld-card">
                        <h2 class="pld-card-title"><i class="pi pi-image" aria-hidden="true"></i> Sampul</h2>
                        <AppFileDropzone
                            :url="coverUrl"
                            :file-name="coverName"
                            :size="pendingFile?.size || 0"
                            accept=".png,.jpg,.jpeg,.webp"
                            :max-mb="5"
                            hint="PNG, JPG, atau WEBP · Maks. 5 MB"
                            :disabled="!editable"
                            @select="onCover"
                            @clear="clearCover"
                            @invalid="(message) => (formError = message)"
                        />
                        <img v-if="coverUrl" :src="coverUrl" alt="Pratinjau sampul" class="be-cover" />
                    </section>

                    <section class="pld-card">
                        <h2 class="pld-card-title"><i class="pi pi-users" aria-hidden="true"></i> Tujuan pembaca</h2>
                        <div class="be-audience">
                            <div class="pld-check">
                                <Checkbox v-model="form.publik" binary input-id="be-publik" :disabled="!editable" />
                                <label for="be-publik">Halaman publik — yang terbit tampil di halaman depan</label>
                            </div>
                            <div>
                                <label>Unit kerja</label>
                                <SelectButton v-model="form.unitMode" :options="unitModes" option-label="label" option-value="value" :disabled="!editable" />
                                <small class="pld-hint">Unit tertentu mencakup unit di bawahnya.</small>
                                <MultiSelect v-if="form.unitMode === 'spesifik'" v-model="form.unitIds" :options="unitOptions" option-label="label" option-value="id" placeholder="Pilih unit" filter display="chip" size="small" class="w-full mt-2" :disabled="!editable" />
                            </div>
                            <div>
                                <label>Vendor</label>
                                <SelectButton v-model="form.vendorMode" :options="vendorModes" option-label="label" option-value="value" :disabled="!editable" />
                                <MultiSelect v-if="form.vendorMode === 'kategori'" v-model="form.vendorKategori" :options="vendorKategoriOptions" placeholder="Pilih kategori vendor" filter display="chip" size="small" class="w-full mt-2" :disabled="!editable" />
                                <div v-if="form.vendorMode === 'pengadaan'" class="mt-2">
                                    <div class="pld-check">
                                        <Checkbox v-model="form.pengadaanAktif" binary input-id="be-aktif" :disabled="!editable" />
                                        <label for="be-aktif">Vendor pada pengadaan yang sedang berjalan</label>
                                    </div>
                                    <MultiSelect v-model="form.paketIds" :options="paketOptions" option-label="label" option-value="id" placeholder="Pengadaan tertentu, bisa lebih dari satu" filter display="chip" size="small" class="w-full mt-2" :disabled="!editable" />
                                </div>
                            </div>
                        </div>
                    </section>
                </div>

                <aside class="pld-side">
                    <section class="pld-card">
                        <h2 class="pld-card-title"><i class="pi pi-list" aria-hidden="true"></i> Ringkasan</h2>
                        <dl class="be-sum">
                            <div><dt>Jenis</dt><dd>{{ form.berita_jenis === 'pengumuman' ? 'Pengumuman' : 'Berita' }}</dd></div>
                            <div><dt>Kategori</dt><dd>{{ kategoriLabel }}</dd></div>
                            <div><dt>Pembaca</dt><dd>{{ audiensLabel }}</dd></div>
                            <div><dt>Halaman depan</dt><dd>{{ form.publik ? 'Ya, bila terbit' : 'Tidak' }}</dd></div>
                        </dl>
                    </section>
                    <section class="pld-card">
                        <h2 class="pld-card-title"><i class="pi pi-check-square" aria-hidden="true"></i> Kelengkapan</h2>
                        <div class="be-bar"><span :style="{ width: completeness.percent + '%' }"></span></div>
                        <strong>{{ completeness.percent }}%</strong>
                        <ul class="be-check">
                            <li v-for="section in completeness.sections" :key="section.key" :class="{ 'is-ok': section.complete }">
                                <i :class="section.complete ? 'pi pi-check' : 'pi pi-circle'" aria-hidden="true"></i>
                                {{ section.title }} {{ section.filled }}/{{ section.total }}
                            </li>
                        </ul>
                    </section>
                </aside>
            </div>
        </div>

        <footer class="re-footer">
            <Button label="Batal" severity="secondary" outlined size="small" @click="closeForm" />
            <Button v-if="editable" label="Simpan Draft" icon="pi pi-file" outlined size="small" :loading="saving" :disabled="loading" @click="handleSave('draft')" />
            <Button v-if="editable" label="Simpan & Lanjutkan" icon="pi pi-arrow-right" size="small" :loading="saving" :disabled="loading" @click="handleSave('lanjut')" />
        </footer>
    </div>
</template>
