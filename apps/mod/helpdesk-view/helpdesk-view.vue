<script setup>
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useHelpdeskEdit } from '@/composables/useHelpdeskEdit';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import HelpdeskEditor from './components/HelpdeskEditor.vue';
import RefStatusTag from './components/RefStatusTag.vue';
import './helpdesk-view.css';

const props = defineProps({
    /** Payload tab: identitas tiket dan modul asal. */
    payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'helpdesk-view';

/** Dispatcher, toast, dan penutup tab. */
const { module, moduleWithFiles } = useApi();
const toast = useToast();
const { formatDate, formatUserFacingError } = useUtils();
const auth = useAuthStore();
const modulesStore = useModulesStore();
const { openHelpdeskEdit } = useHelpdeskEdit(MODULE_ID);

/** Sedang memuat detail. */
const loading = ref(false);
/** Sedang mengirim balasan atau status. */
const saving = ref(false);
/** Gagal memuat halaman. */
const pageError = ref('');
/** Gagal aksi di halaman. */
const formError = ref('');
/** Payload detail. */
const detail = ref(null);
/** HTML balasan yang belum dikirim. */
const replyHtml = ref('');
/** Berkas balasan yang belum diunggah. */
const pendingFiles = ref([]);
/** Lampiran yang sedang dipratinjau. */
const preview = ref(null);
/** Menu proses lanjutan. */
const menuRef = ref(null);
/** Dialog catatan status. */
const showStatus = ref(false);
/** Aksi status yang menunggu konfirmasi. */
const statusAction = ref(null);
/** Catatan singkat pada perubahan status. */
const statusNote = ref('');

/** Tiket yang sedang dibuka. */
const tiket = computed(() => detail.value?.tiket ?? {});
/** Semua berkas tiket dan balasan untuk panel pratinjau. */
const allFiles = computed(() => {
    const root = detail.value?.lampiran ?? [];
    const nested = (detail.value?.balasan ?? []).flatMap((item) => item.lampiran ?? []);
    return [...root, ...nested];
});
/** Item menu sesuai aksi yang diizinkan server. */
const menuItems = computed(() => (detail.value?.aksi_status ?? []).map((item) => ({
    label: item.label,
    command: () => openStatus(item),
})));

/** Cari nama modul untuk breadcrumb. */
function findAuthModuleById(nodes, moduleId) {
    const id = String(moduleId ?? '').trim();
    if (!id || !Array.isArray(nodes)) return null;
    for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        if (String(node.module_id ?? '') === id) return node;
        const found = findAuthModuleById(node.children, moduleId);
        if (found) return found;
    }
    return null;
}

/** Grup menu untuk breadcrumb. */
const breadcrumbGroup = computed(() => {
    const node = findAuthModuleById(auth.modules, props.payload?.from_module_id || MODULE_ID);
    const head = String(node?.menu ?? '').split('/')[0];
    const parts = head.split(';');
    return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

/** True bila editor balasan berisi teks. */
function htmlHasText(html) {
    return String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').trim() !== '';
}

/** Muat detail tiket. */
async function load() {
    const id = String(props.payload?.helpdesk_tiket_id ?? '').trim();
    if (!id) {
        pageError.value = 'Tiket tidak ditemukan.';
        return;
    }
    loading.value = true;
    pageError.value = '';
    try {
        const res = await module(MODULE_ID, 'tiket', 'get', { helpdesk_tiket_id: id });
        detail.value = res.result;
        const files = [...(res.result?.lampiran ?? []), ...(res.result?.balasan ?? []).flatMap((item) => item.lampiran ?? [])];
        const stillThere = files.some((file) => file.helpdesk_lampiran_id === preview.value?.helpdesk_lampiran_id);
        if (!stillThere) preview.value = files[0] ?? null;
    } catch (e) {
        pageError.value = formatUserFacingError(e);
    } finally {
        loading.value = false;
    }
}

/** Beri tahu daftar agar dimuat ulang. */
function notifySaved() {
    window.dispatchEvent(new CustomEvent('fw:helpdesk-saved', {
        detail: { helpdesk_tiket_id: tiket.value.helpdesk_tiket_id },
    }));
}

/** Tutup tab detail. */
function closeView() {
    const tabId = modulesStore.activeTab;
    if (tabId) modulesStore.closeTab(tabId);
}

/** Buka menu proses lanjutan. */
function toggleMenu(event) {
    menuRef.value?.toggle(event);
}

/** Siapkan dialog catatan untuk satu aksi status. */
function openStatus(item) {
    statusAction.value = item;
    statusNote.value = '';
    showStatus.value = true;
}

/** Kirim perubahan status. */
async function submitStatus() {
    if (!statusAction.value) return;
    saving.value = true;
    formError.value = '';
    try {
        const res = await module(MODULE_ID, 'status', 'update', {
            helpdesk_tiket_id: tiket.value.helpdesk_tiket_id,
            aksi: statusAction.value.id,
            catatan: statusNote.value,
        });
        toast.success(res.message || 'Status diperbarui.');
        showStatus.value = false;
        notifySaved();
        await load();
    } catch (e) {
        formError.value = formatUserFacingError(e);
    } finally {
        saving.value = false;
    }
}

/** Kirim balasan lalu unggah lampirannya. */
async function sendReply() {
    formError.value = '';
    if (!htmlHasText(replyHtml.value)) {
        formError.value = 'Tulis balasan terlebih dahulu.';
        return;
    }
    saving.value = true;
    /** Balasan sudah tersimpan, meski lampiran berikutnya gagal. */
    let terkirim = false;
    try {
        const res = await module(MODULE_ID, 'balasan', 'insert', {
            helpdesk_tiket_id: tiket.value.helpdesk_tiket_id,
            helpdesk_balasan_isi: replyHtml.value,
        });
        const balasanId = res.result?.helpdesk_balasan_id;
        replyHtml.value = '';
        terkirim = true;
        while (pendingFiles.value.length) {
            const item = pendingFiles.value[0];
            await moduleWithFiles(MODULE_ID, 'lampiran', 'upload', {
                helpdesk_tiket_id: tiket.value.helpdesk_tiket_id,
                helpdesk_balasan_id: balasanId,
            }, { file: item.file });
            pendingFiles.value.shift();
        }
        toast.success(res.message || 'Balasan terkirim.');
        notifySaved();
        await load();
    } catch (e) {
        formError.value = formatUserFacingError(e);
        if (terkirim) {
            notifySaved();
            await load();
        }
    } finally {
        saving.value = false;
    }
}

/** Antre lampiran balasan. */
function onSelectFile(file) {
    if (pendingFiles.value.length >= 8) {
        formError.value = 'Jumlah lampiran maksimal 8 berkas.';
        return;
    }
    pendingFiles.value.push({ id: `${Date.now()}-${file.name}`, file, name: file.name });
}

/** Waktu percakapan. */
function waktu(value) {
    return value ? formatDate(value, 'HARI_DMY_JAM') : '';
}

watch(() => props.payload?.helpdesk_tiket_id, () => { void load(); }, { immediate: true });
</script>

<template>
    <div class="module-helpdesk-view">
        <div v-if="loading" class="hv-loading"><ProgressSpinner style="width: 2.5rem; height: 2.5rem" /></div>
        <AppPageAlert v-else-if="pageError">{{ pageError }}</AppPageAlert>
        <div v-else class="hv-scroll">
            <nav class="pl-crumbs" aria-label="Jejak">
                <i class="pi pi-home" aria-hidden="true"></i>
                <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
                <span v-if="breadcrumbGroup">›</span>
                <strong>Detail tiket</strong>
            </nav>
            <Message v-if="formError" severity="error" :closable="false">{{ formError }}</Message>

            <header class="hv-hero">
                <div class="hv-hero-main">
                    <span class="hv-icon" aria-hidden="true"><i class="pi pi-ticket"></i></span>
                    <div>
                        <h1 class="hv-title">{{ tiket.helpdesk_tiket_judul }}</h1>
                        <p class="hv-meta">{{ tiket.helpdesk_tiket_kode }} · {{ tiket.vendor_nama || 'Penyedia' }}<template v-if="tiket.kategori_nama"> · {{ tiket.kategori_nama }}</template></p>
                    </div>
                </div>
                <div class="hv-actions">
                    <RefStatusTag :status="tiket.helpdesk_tiket_status" />
                    <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="closeView" />
                    <Button v-if="detail?.boleh_ubah" label="Ubah" icon="pi pi-pencil" severity="secondary" outlined size="small" @click="openHelpdeskEdit(tiket)" />
                    <Button v-if="menuItems.length" label="Proses lanjutan" icon="pi pi-angle-down" icon-pos="right" size="small" @click="toggleMenu" />
                    <Menu ref="menuRef" :model="menuItems" popup />
                </div>
            </header>

            <div class="hv-grid">
                <div class="hv-col">
                    <section class="hv-card">
                        <h2><i class="pi pi-comments" aria-hidden="true"></i> Percakapan</h2>
                        <article class="hv-bubble">
                            <div class="hv-bubble-head"><strong>Penyedia · {{ tiket.pembuat_nama || tiket.vendor_nama }}</strong><span>{{ waktu(tiket.created_at) }}</span></div>
                            <div class="hd-prose" v-html="tiket.helpdesk_tiket_isi"></div>
                        </article>
                        <article v-for="item in detail?.balasan ?? []" :key="item.helpdesk_balasan_id" class="hv-bubble" :class="{ 'hv-bubble--pengadaan': item.helpdesk_balasan_pihak === 'pengadaan' }">
                            <div class="hv-bubble-head">
                                <strong>{{ item.pihak_label }} · {{ item.pembuat_nama || '—' }}</strong>
                                <span>{{ waktu(item.created_at) }} · {{ item.status_ke_label }}</span>
                            </div>
                            <div class="hd-prose" v-html="item.helpdesk_balasan_isi"></div>
                        </article>
                    </section>

                    <section v-if="detail?.boleh_balas" class="hv-card">
                        <h2><i class="pi pi-reply" aria-hidden="true"></i> Balasan</h2>
                        <HelpdeskEditor v-model="replyHtml" />
                        <div v-for="file in pendingFiles" :key="file.id" class="hv-file">
                            <span>{{ file.name }}</span>
                            <Button icon="pi pi-times" text rounded size="small" aria-label="Batalkan berkas" @click="pendingFiles = pendingFiles.filter((item) => item.id !== file.id)" />
                        </div>
                        <AppFileDropzone url="" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" hint="PDF, gambar, Word, atau Excel · Maks. 10 MB" @select="onSelectFile" @invalid="(message) => (formError = message)" />
                        <div class="hv-actions" style="margin-top: 0.6rem">
                            <Button label="Kirim balasan" icon="pi pi-send" size="small" :loading="saving" @click="sendReply" />
                        </div>
                    </section>
                </div>

                <div class="hv-col">
                    <section class="hv-card">
                        <h2><i class="pi pi-info-circle" aria-hidden="true"></i> Informasi</h2>
                        <p class="hv-dl"><span>Urgensi</span><strong>{{ tiket.prioritas_label }}</strong></p>
                        <p class="hv-dl"><span>Pengadaan</span><strong>{{ tiket.paket_id ? [tiket.paket_kode, tiket.paket_judul].filter(Boolean).join(' · ') : 'Tidak terkait' }}</strong></p>
                        <p class="hv-dl"><span>Diajukan</span><strong>{{ waktu(tiket.helpdesk_tiket_diajukan_pada || tiket.created_at) }}</strong></p>
                    </section>
                    <section class="hv-card">
                        <h2><i class="pi pi-paperclip" aria-hidden="true"></i> Dokumen</h2>
                        <div class="hv-docs">
                            <div>
                                <button v-for="file in allFiles" :key="file.helpdesk_lampiran_id" type="button" class="hv-file" :class="{ 'hv-file--on': preview?.helpdesk_lampiran_id === file.helpdesk_lampiran_id }" @click="preview = file">
                                    {{ file.helpdesk_lampiran_nama }}
                                </button>
                                <p v-if="!allFiles.length" class="hv-meta">Belum ada lampiran.</p>
                            </div>
                            <AppDocumentPreview :url="preview?.helpdesk_lampiran_url || ''" :file-name="preview?.helpdesk_lampiran_nama || ''" :mime-or-ext="preview?.helpdesk_lampiran_mime || ''" />
                        </div>
                    </section>
                    <section class="hv-card">
                        <h2><i class="pi pi-history" aria-hidden="true"></i> Aktivitas terakhir</h2>
                        <div v-for="(item, index) in detail?.aktivitas ?? []" :key="index" class="hv-activity">
                            <div><strong>{{ item.aksi_label }}</strong><small class="hv-meta"> Oleh {{ item.aktor_nama || '—' }}</small></div>
                            <span>{{ waktu(item.waktu) }}</span>
                        </div>
                        <p v-if="!(detail?.aktivitas ?? []).length" class="hv-meta">Belum ada aktivitas.</p>
                    </section>
                </div>
            </div>
        </div>

        <AppModalDialog v-model:visible="showStatus" variant="primary" icon="pi pi-refresh" :title="statusAction?.label || 'Ubah status'" subtitle="Catatan opsional masuk ke percakapan tiket" size="md">
            <label class="hv-meta" for="hd-catatan">Catatan</label>
            <Textarea id="hd-catatan" v-model="statusNote" rows="4" class="w-full" maxlength="2000" />
            <template #footer>
                <Button label="Batal" severity="secondary" outlined size="small" @click="showStatus = false" />
                <Button :label="statusAction?.label || 'Simpan'" size="small" :loading="saving" @click="submitStatus" />
            </template>
        </AppModalDialog>
    </div>
</template>
