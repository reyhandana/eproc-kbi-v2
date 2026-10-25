<script setup>
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressBar from 'primevue/progressbar';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import { useHelpdeskView } from '@/composables/useHelpdeskView';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import HelpdeskEditor from './components/HelpdeskEditor.vue';
import RefStatusTag from './components/RefStatusTag.vue';
import { evaluateForm, validateForSave } from './form-rules.ts';
import './helpdesk-edit.css';

const props = defineProps({
    /** Payload tab: mode, identitas tiket, modul asal. */
    payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'helpdesk-edit';

/** Dispatcher, toast, dan penutup tab. */
const { module, moduleWithFiles } = useApi();
const toast = useToast();
const { formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();
const { openHelpdeskView } = useHelpdeskView(MODULE_ID);

/** Sedang memuat form. */
const loading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Gagal memuat halaman. */
const pageError = ref('');
/** Gagal validasi atau simpan. */
const formError = ref('');
/** Pilihan kategori, urgensi, dan pengadaan. */
const picklist = ref({ kategori: [], prioritas: [], paket: [] });
/** Lampiran yang sudah tersimpan. */
const savedFiles = ref([]);
/** Berkas yang belum diunggah. */
const pendingFiles = ref([]);
/** Bagian kelengkapan yang sedang dibuka. */
const openSection = ref('');
/** Isi form. */
const form = reactive({
    helpdesk_tiket_id: '',
    helpdesk_tiket_kode: '',
    helpdesk_tiket_judul: '',
    helpdesk_kategori_id: null,
    helpdesk_tiket_prioritas: 'normal',
    paket_id: null,
    helpdesk_tiket_isi: '',
    helpdesk_tiket_status: 'draft',
    boleh_ubah: true,
});

/** True bila editor masih berisi teks. */
function htmlHasText(html) {
    return String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').trim() !== '';
}

/** Nilai yang dinilai panel kelengkapan. */
const formValues = computed(() => ({
    helpdesk_tiket_judul: form.helpdesk_tiket_judul,
    helpdesk_kategori_id: form.helpdesk_kategori_id,
    helpdesk_tiket_prioritas: form.helpdesk_tiket_prioritas,
    isi_ada: htmlHasText(form.helpdesk_tiket_isi),
}));
/** Hasil kelengkapan. */
const completeness = computed(() => evaluateForm(formValues.value));
/** Tiket masih draf, termasuk yang baru. */
const isDraft = computed(() => !form.helpdesk_tiket_status || form.helpdesk_tiket_status === 'draft');
/** Form boleh diubah. */
const editable = computed(() => form.boleh_ubah !== false);
/** Judul header. */
const pageTitle = computed(() => (form.helpdesk_tiket_id ? 'Ubah tiket' : 'Ajukan tiket'));
/** Label pengadaan terpilih untuk ringkasan. */
const paketLabel = computed(() => picklist.value.paket.find((item) => item.paket_id === form.paket_id)?.label || 'Tidak terkait');
/** Label kategori terpilih. */
const kategoriLabel = computed(() => picklist.value.kategori.find((item) => item.helpdesk_kategori_id === form.helpdesk_kategori_id)?.helpdesk_kategori_nama || '—');

/** Muat pilihan form. */
async function loadPicklist() {
    const res = await module(MODULE_ID, 'picklist', 'form', {});
    const data = res.result ?? {};
    picklist.value = {
        kategori: data.kategori ?? [],
        prioritas: data.prioritas ?? [],
        paket: (data.paket ?? []).map((item) => ({
            ...item,
            label: [item.paket_kode, item.paket_judul].filter(Boolean).join(' · '),
        })),
    };
}

/** Isi form dari tiket yang sudah ada. */
function applyTicket(data) {
    const tiket = data?.tiket ?? {};
    form.helpdesk_tiket_id = tiket.helpdesk_tiket_id || form.helpdesk_tiket_id;
    form.helpdesk_tiket_kode = tiket.helpdesk_tiket_kode || '';
    form.helpdesk_tiket_judul = tiket.helpdesk_tiket_judul || '';
    form.helpdesk_kategori_id = tiket.helpdesk_kategori_id || null;
    form.helpdesk_tiket_prioritas = tiket.helpdesk_tiket_prioritas || 'normal';
    form.paket_id = tiket.paket_id || null;
    form.helpdesk_tiket_isi = tiket.helpdesk_tiket_isi || '';
    form.helpdesk_tiket_status = tiket.helpdesk_tiket_status || 'draft';
    form.boleh_ubah = data?.boleh_ubah !== false;
    savedFiles.value = data?.lampiran ?? [];
    pendingFiles.value = [];
}

/** Muat tiket bila tab dibuka untuk ubah. */
async function loadTicket(id) {
    const res = await module(MODULE_ID, 'tiket', 'get', { helpdesk_tiket_id: id });
    applyTicket(res.result);
}

/** Muat awal halaman. */
async function boot() {
    loading.value = true;
    pageError.value = '';
    try {
        await loadPicklist();
        const id = String(props.payload?.helpdesk_tiket_id ?? '').trim();
        if (id) await loadTicket(id);
    } catch (e) {
        pageError.value = formatUserFacingError(e);
    } finally {
        loading.value = false;
    }
}

/** Beri tahu daftar agar dimuat ulang. */
function notifySaved(id, openDetail) {
    window.dispatchEvent(new CustomEvent('fw:helpdesk-saved', {
        detail: { helpdesk_tiket_id: id, helpdesk_tiket_judul: form.helpdesk_tiket_judul, open_detail: openDetail },
    }));
}

/** Tutup tab form. */
function closeForm() {
    const tabId = modulesStore.activeTab;
    if (tabId) modulesStore.closeTab(tabId);
}

/** Unggah berkas yang masih antre. Berkas yang gagal tetap di antrean. */
async function uploadPending(id) {
    while (pendingFiles.value.length) {
        const item = pendingFiles.value[0];
        await moduleWithFiles(MODULE_ID, 'lampiran', 'upload', { helpdesk_tiket_id: id }, { file: item.file });
        pendingFiles.value.shift();
    }
}

/** Simpan draf atau ajukan, lalu buka detail bila diajukan. */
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
            helpdesk_tiket_id: form.helpdesk_tiket_id || undefined,
            mode,
            helpdesk_tiket_judul: form.helpdesk_tiket_judul,
            helpdesk_kategori_id: form.helpdesk_kategori_id,
            helpdesk_tiket_prioritas: form.helpdesk_tiket_prioritas,
            paket_id: form.paket_id,
            helpdesk_tiket_isi: form.helpdesk_tiket_isi,
        };
        const action = form.helpdesk_tiket_id ? 'update' : 'insert';
        const res = await module(MODULE_ID, 'tiket', action, payload);
        const id = res.result?.helpdesk_tiket_id || form.helpdesk_tiket_id;
        form.helpdesk_tiket_id = id;
        await uploadPending(id);
        toast.success(res.message || 'Tiket disimpan.');
        if (mode === 'lanjut') {
            notifySaved(id, true);
            openHelpdeskView({ helpdesk_tiket_id: id, helpdesk_tiket_judul: form.helpdesk_tiket_judul });
            closeForm();
            return;
        }
        notifySaved(id, false);
        await loadTicket(id);
    } catch (e) {
        formError.value = formatUserFacingError(e);
    } finally {
        saving.value = false;
    }
}

/** Antre berkas baru. Unggahan terjadi saat simpan. */
function onSelectFile(file) {
    if (savedFiles.value.length + pendingFiles.value.length >= 8) {
        formError.value = 'Jumlah lampiran maksimal 8 berkas.';
        return;
    }
    pendingFiles.value.push({ id: `${Date.now()}-${file.name}`, file, name: file.name, size: file.size });
}

/** Hapus berkas yang sudah tersimpan. */
async function removeSaved(file) {
    formError.value = '';
    try {
        await module(MODULE_ID, 'lampiran', 'delete', { helpdesk_lampiran_id: file.helpdesk_lampiran_id });
        savedFiles.value = savedFiles.value.filter((item) => item.helpdesk_lampiran_id !== file.helpdesk_lampiran_id);
    } catch (e) {
        formError.value = formatUserFacingError(e);
    }
}

/** Buka atau tutup daftar isian yang kosong. */
function toggleSection(key) {
    openSection.value = openSection.value === key ? '' : key;
}

watch(() => props.payload?.helpdesk_tiket_id, () => { void boot(); }, { immediate: true });
</script>

<template>
    <div class="module-helpdesk-edit">
        <header class="re-head">
            <span class="re-head-icon" aria-hidden="true"><i class="pi pi-ticket"></i></span>
            <div>
                <h1 class="re-title">{{ pageTitle }}</h1>
                <p class="re-subtitle">{{ form.helpdesk_tiket_kode || 'Tiket baru untuk tim pengadaan' }}</p>
            </div>
            <div class="re-head-status">
                <RefStatusTag :status="form.helpdesk_tiket_status || 'draft'" />
            </div>
        </header>

        <div v-if="loading" class="re-loading"><ProgressSpinner style="width: 2.5rem; height: 2.5rem" /></div>
        <AppPageAlert v-else-if="pageError">{{ pageError }}</AppPageAlert>

        <div v-else class="re-body">
            <Message v-if="formError" severity="error" :closable="false">{{ formError }}</Message>
            <Message v-if="!editable" severity="info" :closable="false">Tiket ini sudah ditindaklanjuti, jadi isinya tidak bisa diubah. Lanjutkan lewat balasan di halaman detail.</Message>
            <div class="pld-grid">
                <div class="pld-main">
                    <section class="pld-card">
                        <h2 class="pld-card-title"><i class="pi pi-info-circle" aria-hidden="true"></i> Informasi</h2>
                        <div class="pld-fields pld-fields--2">
                            <div class="pld-span-2">
                                <label class="pld-label" for="hd-judul">Judul <span class="pld-req">*</span></label>
                                <InputText id="hd-judul" v-model="form.helpdesk_tiket_judul" size="small" class="w-full" maxlength="255" :disabled="!editable" />
                            </div>
                            <div>
                                <label class="pld-label" for="hd-kategori">Kategori <span class="pld-req">*</span></label>
                                <Select id="hd-kategori" v-model="form.helpdesk_kategori_id" :options="picklist.kategori" option-label="helpdesk_kategori_nama" option-value="helpdesk_kategori_id" placeholder="Pilih kategori" size="small" class="w-full" :disabled="!editable" />
                            </div>
                            <div>
                                <label class="pld-label" for="hd-prioritas">Urgensi <span class="pld-req">*</span></label>
                                <Select id="hd-prioritas" v-model="form.helpdesk_tiket_prioritas" :options="picklist.prioritas" option-label="label" option-value="id" placeholder="Pilih urgensi" size="small" class="w-full" :disabled="!editable" />
                            </div>
                            <div class="pld-span-2">
                                <label class="pld-label" for="hd-paket">Pengadaan</label>
                                <Select id="hd-paket" v-model="form.paket_id" :options="picklist.paket" option-label="label" option-value="paket_id" placeholder="Tidak terkait pengadaan" show-clear filter size="small" class="w-full" :disabled="!editable" />
                            </div>
                        </div>
                    </section>
                    <section class="pld-card">
                        <h2 class="pld-card-title"><i class="pi pi-align-left" aria-hidden="true"></i> Uraian <span class="pld-req">*</span></h2>
                        <HelpdeskEditor v-model="form.helpdesk_tiket_isi" :disabled="!editable" />
                    </section>
                    <section class="pld-card">
                        <h2 class="pld-card-title"><i class="pi pi-paperclip" aria-hidden="true"></i> Lampiran</h2>
                        <div v-for="file in savedFiles" :key="file.helpdesk_lampiran_id" class="hd-file">
                            <span>{{ file.helpdesk_lampiran_nama }}</span>
                            <Button v-if="editable" icon="pi pi-times" text rounded severity="danger" size="small" aria-label="Hapus lampiran" @click="removeSaved(file)" />
                        </div>
                        <div v-for="file in pendingFiles" :key="file.id" class="hd-file">
                            <span>{{ file.name }}</span>
                            <Button icon="pi pi-times" text rounded size="small" aria-label="Batalkan berkas" @click="pendingFiles = pendingFiles.filter((item) => item.id !== file.id)" />
                        </div>
                        <AppFileDropzone
                            v-if="editable"
                            url=""
                            accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                            hint="PDF, gambar, Word, atau Excel · Maks. 10 MB · hingga 8 berkas"
                            @select="onSelectFile"
                            @invalid="(message) => (formError = message)"
                        />
                    </section>
                </div>
                <aside class="pld-side">
                    <section class="pld-card">
                        <h2 class="pld-card-title"><i class="pi pi-list" aria-hidden="true"></i> Ringkasan</h2>
                        <p class="pld-sum-row"><span>Kategori</span><strong>{{ kategoriLabel }}</strong></p>
                        <p class="pld-sum-row"><span>Urgensi</span><strong>{{ picklist.prioritas.find((item) => item.id === form.helpdesk_tiket_prioritas)?.label || '—' }}</strong></p>
                        <p class="pld-sum-row"><span>Pengadaan</span><strong>{{ paketLabel }}</strong></p>
                    </section>
                    <section class="pld-card">
                        <h2 class="pld-card-title"><i class="pi pi-check-square" aria-hidden="true"></i> Kelengkapan informasi</h2>
                        <strong>{{ completeness.percent }}%</strong>
                        <ProgressBar :value="completeness.percent" :show-value="false" style="height: 0.45rem" />
                        <button v-for="section in completeness.sections" :key="section.key" type="button" class="pld-check" @click="toggleSection(section.key)">
                            <i :class="section.complete ? 'pi pi-check-circle' : 'pi pi-circle'" aria-hidden="true"></i>
                            {{ section.title }} {{ section.filled }}/{{ section.total }}
                        </button>
                        <ul v-if="openSection" class="pld-miss">
                            <li v-for="item in completeness.sections.find((section) => section.key === openSection)?.missing ?? []" :key="item">{{ item }}</li>
                        </ul>
                    </section>
                    <section class="pld-card pld-note">Lampiran tidak wajib. Tautan pengadaan diisi hanya bila kendala terkait paket yang Anda ikuti.</section>
                </aside>
            </div>
        </div>

        <footer v-if="!loading && !pageError" class="re-footer">
            <Button label="Batal" severity="secondary" outlined size="small" @click="closeForm" />
            <Button v-if="editable && isDraft" label="Simpan Draft" icon="pi pi-file" outlined size="small" :loading="saving" @click="handleSave('draft')" />
            <Button v-if="editable && isDraft" label="Simpan & Lanjutkan" icon="pi pi-check" size="small" :loading="saving" @click="handleSave('lanjut')" />
            <Button v-if="editable && !isDraft" label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="handleSave('lanjut')" />
        </footer>
    </div>
</template>
