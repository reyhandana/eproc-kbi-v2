<script setup>
/**
 * Kotak pesan internal — layout mengikuti referensi inbox + compose (modal).
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useApi } from '@/composables/useApi';
import { useFwRealtime } from '@/composables/useFwRealtime';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import Avatar from 'primevue/avatar';
import Button from 'primevue/button';
import Card from 'primevue/card';
import Chip from 'primevue/chip';
import Dialog from 'primevue/dialog';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Editor from 'primevue/editor';
import Menu from 'primevue/menu';
import Tag from 'primevue/tag';

import 'quill/dist/quill.snow.css';

const MODULE_ID = 'fw-inbox-message';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
/** Listener SSE/WS inbox — refresh list saat pesan baru masuk. */
const { on: onRealtime } = useFwRealtime();
const { confirmDelete } = useSwal();
const toast = useToast();
/** Formatter tanggal/jam SSOT proyek untuk kolom tabel. */
const { formatDate, formatTime: formatTimeHm } = useUtils();
/** Notifikasi toast — wrapper vue3-toastify (bukan PrimeVue toast.add). */
function notify(severity, summary, detail = '') {
    const msg = detail ? `${summary}: ${detail}` : summary;
    if (severity === 'success') toast.success(msg);
    else if (severity === 'warn' || severity === 'warning') toast.warning(msg);
    else if (severity === 'info') toast.info(msg);
    else toast.error(msg);
}
/** Body request dispatcher modul ini. */
function apiPayload(extra = {}) {
    return { ...extra };
}

const activeFolder = ref('inbox');
const listKeyword = ref('');
const rows = ref([]);
const loading = ref(false);
const page = ref(1);
const limit = ref(20);
const total = ref(0);

const summary = ref({
    inbox_unread: 0,
    inbox_total: 0,
    sent: 0,
    drafts: 0,
    archive: 0,
    spam: 0,
    trash: 0,
});

const composeOpen = ref(false);
/** Mode compose — menentukan judul/ikon dialog (new, reply, forward, draft). */
const composeMode = ref('new');
const composeSaving = ref(false);
/** Remount Editor Quill agar HTML dari server / draf sinkron saat dialog dibuka. */
const composeEditorMountKey = ref(0);
const composeForm = ref({
    id: null,
    subject: '',
    body: '',
});
/** Daftar penerima compose (multi-select). */
const composeRecipients = ref([]);
/** Lampiran compose untuk draf/surat yang sedang diedit. */
const composeAttachments = ref([]);
/** Status upload lampiran compose. */
const attachmentUploading = ref(false);
/** Referensi input file tersembunyi pada dialog compose. */
const attachmentInputRef = ref(null);

/** Referensi input pencarian penerima inline pada compose. */
const toInputRef = ref(null);
/** Dropdown saran penerima terbuka (inline, tanpa dialog). */
const recipientDropdownOpen = ref(false);
const toKeyword = ref('');
const toResults = ref([]);
const toLoading = ref(false);
let toTimer = null;
let listKeywordTimer = null;

const detailOpen = ref(false);
const detailLoading = ref(false);
const detailMessage = ref(null);
/** Daftar lampiran untuk panel detail pesan aktif. */
const detailAttachments = ref([]);
/** Kategori yang dipilih di sidebar untuk memfilter daftar. */
const activeCategory = ref('all');
/** Penampung id baris yang terpilih untuk bulk action. */
const selectedMessageIds = ref([]);
/** Status loading aksi massal daftar pesan. */
const bulkActionLoading = ref(false);
/** Referensi popup menu aksi baris (Forward / Arsip / Spam / Hapus). */
const rowMenuRef = ref(null);
/** Baris pesan yang sedang dibuka menu konteksnya. */
const rowMenuTarget = ref(null);

const navItems = computed(() => [
    { key: 'inbox', label: 'Kotak masuk', icon: 'pi pi-inbox', badge: summary.value.inbox_unread },
    { key: 'sent', label: 'Terkirim', icon: 'pi pi-send', badge: null },
    { key: 'drafts', label: 'Draf', icon: 'pi pi-file-edit', badge: summary.value.drafts || null },
    { key: 'archive', label: 'Arsip', icon: 'pi pi-bookmark', badge: null },
    { key: 'spam', label: 'Spam', icon: 'pi pi-ban', badge: null },
    { key: 'trash', label: 'Sampah', icon: 'pi pi-trash', badge: null },
]);

/** Daftar kategori dinamis berdasarkan isi list saat ini. */
const categoryItems = computed(() => {
    const counts = new Map();
    for (const row of rows.value) {
        const raw = String(row?.category ?? '').trim();
        if (!raw) continue;
        counts.set(raw, (counts.get(raw) ?? 0) + 1);
    }
    const dynamic = Array.from(counts.entries())
        .sort((a, b) => a[0].localeCompare(b[0], 'id'))
        .map(([label, count]) => ({ key: `cat:${label}`, value: label, label, count }));
    return [{ key: 'all', value: '', label: 'Semua', count: total.value }, ...dynamic];
});

/** Map nama kategori → kelas warna tag (case-insensitive). */
const CATEGORY_TAG_CLASS = {
    keuangan: 'fw-inbox-cat--keuangan',
    sdm: 'fw-inbox-cat--sdm',
    hr: 'fw-inbox-cat--sdm',
    operasional: 'fw-inbox-cat--operasional',
    ti: 'fw-inbox-cat--ti',
    umum: 'fw-inbox-cat--umum',
    update: 'fw-inbox-cat--update',
    security: 'fw-inbox-cat--security',
    keamanan: 'fw-inbox-cat--security',
};

/** Slot warna fallback untuk kategori dinamis yang belum terdaftar. */
const CATEGORY_FALLBACK_SLOTS = [
    'fw-inbox-cat--slot-a',
    'fw-inbox-cat--slot-b',
    'fw-inbox-cat--slot-c',
    'fw-inbox-cat--slot-d',
    'fw-inbox-cat--slot-e',
];

/** Kelas CSS tag kategori — palet lembut, konsisten per label. */
function categoryTagClass(category) {
    const label = String(category ?? '').trim();
    if (!label) return 'fw-inbox-cat--default';
    const mapped = CATEGORY_TAG_CLASS[label.toLowerCase()];
    if (mapped) return mapped;
    let hash = 0;
    for (let i = 0; i < label.length; i += 1) {
        hash = (hash + label.charCodeAt(i) * 31) % CATEGORY_FALLBACK_SLOTS.length;
    }
    return CATEGORY_FALLBACK_SLOTS[hash];
}

/** Offset baris pertama untuk AppPaginatorBar (0-based). */
const listFirst = computed(() => Math.max(0, (page.value - 1) * limit.value));

const activeFolderLabel = computed(
    () => navItems.value.find((x) => x.key === activeFolder.value)?.label ?? 'Folder',
);

/** Judul dan ikon header dialog compose selaras aksi pemanggil. */
const composeHeader = computed(() => {
    const map = {
        new: {
            title: 'Compose New',
            subtitle: 'Kirim ke pengguna aktif',
            icon: 'pi pi-plus',
        },
        reply: {
            title: 'Reply',
            subtitle: 'Balas pengirim pesan',
            icon: 'pi pi-reply',
        },
        forward: {
            title: 'Forward',
            subtitle: 'Teruskan pesan ke penerima lain',
            icon: 'pi pi-share-alt',
        },
        draft: {
            title: 'Edit draf',
            subtitle: 'Lanjutkan draf yang tersimpan',
            icon: 'pi pi-file-edit',
        },
    };
    return map[composeMode.value] ?? map.new;
});

/** Header kolom pengirim/penerima — selaras folder (mirip Ultima: From). */
const fromColumnHeader = computed(() => {
    const f = activeFolder.value;
    if (f === 'sent' || f === 'drafts') return 'Kepada';
    return 'Dari';
});

const folderSubtitle = computed(() => {
    const f = activeFolder.value;
    if (f === 'inbox' || f === 'archive') {
        const n = summary.value.inbox_unread ?? 0;
        return n > 0 ? `${n} belum dibaca di kotak masuk` : 'Semua pesan sudah dibaca';
    }
    if (total.value === 0) return 'Belum ada pesan di folder ini';
    return `${total.value.toLocaleString('id-ID')} pesan`;
});

function parseList(res) {
    const data = res.result ?? {};
    const rows = Array.isArray(data) ? data : data.result ?? data.data ?? [];
    return {
        rows,
        total: res.total ?? data.total ?? rows.length,
    };
}

/** Daftar lampiran per message_id dari endpoint attachment.list. */
async function fetchAttachments(messageId) {
    if (!messageId || !can('attachment_list')) return [];
    const res = await module(MODULE_ID, 'attachment', 'list', apiPayload({ message_id: messageId }));
    const data = res.result ?? {};
    return Array.isArray(data) ? data : data.result ?? data.data ?? [];
}

/** Muat lampiran untuk compose (jika draf sudah punya id). */
async function loadComposeAttachments() {
    if (!composeForm.value.id) {
        composeAttachments.value = [];
        return;
    }
    try {
        composeAttachments.value = await fetchAttachments(composeForm.value.id);
    } catch {
        composeAttachments.value = [];
    }
}

/** Muat lampiran untuk detail pesan yang sedang dibuka. */
async function loadDetailAttachments(messageId) {
    if (!messageId) {
        detailAttachments.value = [];
        return;
    }
    try {
        detailAttachments.value = await fetchAttachments(messageId);
    } catch {
        detailAttachments.value = [];
    }
}

async function loadSummary() {
    if (!can('data_summary')) return;
    try {
        const res = await module(MODULE_ID, 'data', 'summary', apiPayload({}));
        const wrap = res.result ?? res;
        const r = wrap.result ?? wrap;
        if (r && typeof r === 'object') {
            summary.value = { ...summary.value, ...r };
        }
    } catch {
        /* abaikan */
    }
}

async function loadList() {
    if (!can('data_list')) return;
    loading.value = true;
    try {
        const res = await module(
            MODULE_ID,
            'data',
            'list',
            apiPayload({
                folder: activeFolder.value,
                keyword: listKeyword.value,
                category: activeCategory.value === 'all' ? '' : activeCategory.value,
                page: page.value,
                limit: limit.value,
            }),
        );
        const { rows: r, total: t } = parseList(res);
        rows.value = r;
        total.value = t;
        selectedMessageIds.value = [];
    } catch (e) {
        notify('error', 'Daftar pesan', e.message ?? String(e));
    } finally {
        loading.value = false;
    }
    await loadSummary();
}

function openCompose() {
    if (!can('data_insert')) return;
    composeMode.value = 'new';
    composeForm.value = {
        id: null,
        subject: '',
        body: '',
    };
    composeRecipients.value = [];
    composeEditorMountKey.value += 1;
    composeAttachments.value = [];
    composeOpen.value = true;
}

async function openComposeEditDraft(row) {
    if (!can('data_update')) return;
    composeMode.value = 'draft';
    composeForm.value = {
        id: row.id,
        subject: row.subject ?? '',
        body: '',
    };
    composeRecipients.value = [];
    composeOpen.value = true;
    await loadDraftBody(row.id);
    await loadComposeAttachments();
    composeEditorMountKey.value += 1;
}

async function loadDraftBody(id) {
    try {
        const res = await module(MODULE_ID, 'data', 'get', apiPayload({ id }));
        const wrap = res.result ?? res;
        const m = wrap.message ?? wrap;
        if (m?.body != null) composeForm.value.body = `${m.body}`;
        if (Array.isArray(m?.recipients) && m.recipients.length > 0) {
            composeRecipients.value = m.recipients.map((r) => ({
                user_id: r.user_id,
                nama: r.nama || r.username || r.user_id,
                username: r.username || '',
            }));
        } else if (m?.recipient_user_id) {
            composeRecipients.value = [
                {
                    user_id: `${m.recipient_user_id}`,
                    nama: m.recipient?.nama || m.recipient?.username || `${m.recipient_user_id}`,
                    username: m.recipient?.username || '',
                },
            ];
        } else {
            composeRecipients.value = [];
        }
    } catch {
        /* abaikan */
    }
}

/** Payload penerima untuk API compose (array user_id). */
function composeRecipientIds() {
    return composeRecipients.value.map((r) => String(r.user_id ?? '').trim()).filter(Boolean);
}

/** Label chip penerima — nama + username jika ada. */
function recipientChipLabel(r) {
    const nama = String(r?.nama ?? '').trim();
    const username = String(r?.username ?? '').trim();
    if (nama && username) return `${nama} (@${username})`;
    return nama || username || String(r?.user_id ?? '');
}

/** True jika user sudah ada di daftar penerima compose. */
function isRecipientSelected(userId) {
    return composeRecipients.value.some((r) => r.user_id === userId);
}

/** Hapus satu penerima dari daftar compose. */
function removeRecipient(userId) {
    composeRecipients.value = composeRecipients.value.filter((r) => r.user_id !== userId);
}

/** Tambah penerima dari saran pencarian; fokus tetap di field ketik. */
function addRecipient(u) {
    const uid = String(u.user_id ?? '').trim();
    if (!uid || isRecipientSelected(uid)) return;
    composeRecipients.value = [
        ...composeRecipients.value,
        {
            user_id: uid,
            nama: u.nama || u.username || uid,
            username: u.username || '',
        },
    ];
    toKeyword.value = '';
    toResults.value = [];
    nextTick(() => toInputRef.value?.focus?.());
}

/** Hapus semua penerima yang sudah dipilih. */
function clearAllRecipients() {
    composeRecipients.value = [];
    nextTick(() => toInputRef.value?.focus?.());
}

/** Buka dropdown saran penerima. */
function openRecipientDropdown() {
    recipientDropdownOpen.value = true;
}

/** Tutup dropdown saran penerima dan kosongkan kata kunci. */
function closeRecipientDropdown() {
    recipientDropdownOpen.value = false;
    toKeyword.value = '';
    toResults.value = [];
}

/** Fokus ke input penerima saat area chip diklik. */
function focusRecipientInput() {
    toInputRef.value?.focus?.();
    openRecipientDropdown();
}

/** Tutup dropdown setelah blur — delay agar klik saran sempat terdaftar. */
function onRecipientFieldBlur() {
    setTimeout(() => {
        recipientDropdownOpen.value = false;
    }, 180);
}

/** Pintasan keyboard pada field penerima (Enter, Backspace, Escape). */
function onRecipientInputKeydown(ev) {
    if (ev.key === 'Backspace' && !toKeyword.value && composeRecipients.value.length > 0) {
        composeRecipients.value = composeRecipients.value.slice(0, -1);
        return;
    }
    if (ev.key === 'Enter') {
        ev.preventDefault();
        const first = toResultsPickable.value[0];
        if (first) addRecipient(first);
        return;
    }
    if (ev.key === 'Escape') {
        ev.preventDefault();
        closeRecipientDropdown();
    }
}

/** Hasil pencarian yang belum dipilih sebagai penerima. */
const toResultsPickable = computed(() => toResults.value.filter((u) => !isRecipientSelected(u.user_id)));

/** Tampilkan panel saran penerima di bawah field Kepada. */
const showRecipientDropdown = computed(() => recipientDropdownOpen.value);

/** Baca File browser sebagai base64 tanpa prefix data URL. */
function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const s = String(reader.result ?? '');
            const i = s.indexOf(',');
            resolve(i >= 0 ? s.slice(i + 1) : s);
        };
        reader.onerror = () => reject(reader.error ?? new Error('Gagal membaca berkas'));
        reader.readAsDataURL(file);
    });
}

/** Format ukuran byte ke label human-readable untuk daftar lampiran. */
function formatBytes(bytes) {
    const n = Number(bytes ?? 0);
    if (!Number.isFinite(n) || n <= 0) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** Buka file picker lampiran compose. */
function openAttachmentPicker() {
    if (!composeForm.value.id) {
        notify('info', 'Lampiran', 'Simpan draf dulu sebelum menambah lampiran.');
        return;
    }
    attachmentInputRef.value?.click?.();
}

/** Unggah file terpilih ke endpoint attachment.insert. */
async function onAttachmentInputChange(ev) {
    const files = Array.from(ev?.target?.files ?? []);
    if (!files.length || !composeForm.value.id || !can('attachment_insert')) return;
    attachmentUploading.value = true;
    try {
        for (const file of files) {
            const b64 = await readFileAsBase64(file);
            await module(
                MODULE_ID,
                'attachment',
                'insert',
                apiPayload({
                    message_id: composeForm.value.id,
                    file_name: file.name,
                    file_content: b64,
                    mime_type: file.type || '',
                }),
            );
        }
        notify(
            'success',
            'Lampiran',
            files.length > 1 ? `${files.length} file diunggah` : 'Lampiran diunggah',
        );
        await loadComposeAttachments();
    } catch (e) {
        notify('error', 'Lampiran', e.message ?? String(e));
    } finally {
        attachmentUploading.value = false;
        if (ev?.target) ev.target.value = '';
    }
}

/** Hapus lampiran pada compose draft aktif. */
async function removeComposeAttachment(attId) {
    if (!can('attachment_delete')) return;
    try {
        await module(MODULE_ID, 'attachment', 'delete', apiPayload({ id: attId }));
        await loadComposeAttachments();
    } catch (e) {
        notify('error', 'Lampiran', e.message ?? String(e));
    }
}

/** Unduh lampiran ke browser dari data base64 backend. */
async function downloadAttachment(att) {
    if (!can('attachment_download')) return;
    try {
        const res = await module(MODULE_ID, 'attachment', 'download', apiPayload({ id: att.id }));
        const file = res.result ?? res;
        const b64 = String(file.file_content ?? '');
        const mime = String(file.mime_type ?? 'application/octet-stream');
        const name = String(file.file_name ?? 'attachment.bin');
        const bytes = atob(b64);
        const arr = new Uint8Array(bytes.length);
        for (let i = 0; i < bytes.length; i += 1) arr[i] = bytes.charCodeAt(i);
        const blob = new Blob([arr], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    } catch (e) {
        notify('error', 'Unduh lampiran', e.message ?? String(e));
    }
}

async function saveDraft() {
    if (!can('data_insert') && !can('data_update')) return;
    composeSaving.value = true;
    try {
        if (composeForm.value.id) {
            await module(
                MODULE_ID,
                'data',
                'update',
                apiPayload({
                    id: composeForm.value.id,
                    subject: composeForm.value.subject,
                    body: composeForm.value.body,
                    recipient_user_ids: composeRecipientIds(),
                    recipient_user_id: composeRecipientIds()[0] || '',
                }),
            );
        } else {
            const res = await module(
                MODULE_ID,
                'data',
                'insert',
                apiPayload({
                    mode: 'draft',
                    subject: composeForm.value.subject,
                    body: composeForm.value.body,
                    recipient_user_ids: composeRecipientIds(),
                    recipient_user_id: composeRecipientIds()[0] || '',
                }),
            );
            const wrap = res.result ?? res;
            if (wrap?.id != null) {
                composeForm.value.id = wrap.id;
            }
        }
        await loadComposeAttachments();
        notify('success', 'Draf', 'Disimpan');
        await loadList();
    } catch (e) {
        notify('error', 'Draf', e.message ?? String(e));
    } finally {
        composeSaving.value = false;
    }
}

async function sendCompose() {
    if (!can('data_insert') && !can('data_send')) return;
    const recipientIds = composeRecipientIds();
    if (recipientIds.length === 0) {
        notify('warn', 'Kirim', 'Pilih minimal satu penerima');
        return;
    }
    composeSaving.value = true;
    try {
        let sentCount = recipientIds.length;
        if (composeForm.value.id) {
            const res = await module(
                MODULE_ID,
                'data',
                'send',
                apiPayload({
                    id: composeForm.value.id,
                    subject: composeForm.value.subject,
                    body: composeForm.value.body,
                    recipient_user_ids: recipientIds,
                    recipient_user_id: recipientIds[0],
                }),
            );
            const wrap = res.result ?? res;
            sentCount = Number(wrap.sent_count ?? recipientIds.length);
        } else {
            const res = await module(
                MODULE_ID,
                'data',
                'insert',
                apiPayload({
                    mode: 'send',
                    subject: composeForm.value.subject,
                    body: composeForm.value.body,
                    recipient_user_ids: recipientIds,
                    recipient_user_id: recipientIds[0],
                }),
            );
            const wrap = res.result ?? res;
            sentCount = Number(wrap.sent_count ?? recipientIds.length);
        }
        notify(
            'success',
            'Terkirim',
            sentCount > 1 ? `Pesan dikirim ke ${sentCount} penerima` : 'Pesan dikirim',
        );
        composeOpen.value = false;
        composeRecipients.value = [];
        composeAttachments.value = [];
        await loadList();
    } catch (e) {
        notify('error', 'Kirim', e.message ?? String(e));
    } finally {
        composeSaving.value = false;
    }
}

async function searchTo() {
    if (!can('user_search') || toKeyword.value.trim().length < 2) {
        toResults.value = [];
        return;
    }
    toLoading.value = true;
    try {
        const res = await module(
            MODULE_ID,
            'user',
            'search',
            apiPayload({
                keyword: toKeyword.value.trim(),
                page: 1,
                limit: 20,
            }),
        );
        const { rows: r } = parseList(res);
        toResults.value = r;
    } catch (e) {
        notify('warn', 'Pencarian', e.message ?? String(e));
    } finally {
        toLoading.value = false;
    }
}

function scheduleToSearch() {
    if (toTimer) clearTimeout(toTimer);
    toTimer = setTimeout(() => void searchTo(), 350);
}

async function openDetail(row) {
    if (activeFolder.value === 'drafts' && can('data_update')) {
        await openComposeEditDraft(row);
        return;
    }
    detailLoading.value = true;
    detailOpen.value = true;
    detailMessage.value = null;
    detailAttachments.value = [];
    try {
        const res = await module(MODULE_ID, 'data', 'get', apiPayload({ id: row.id }));
        const wrap = res.result ?? res;
        detailMessage.value = wrap.message ?? wrap;
        await loadDetailAttachments(row.id);
        if (activeFolder.value === 'inbox' && can('data_mark_read')) {
            await module(MODULE_ID, 'data', 'mark_read', apiPayload({ id: row.id })).catch(() => {});
            await loadSummary();
        }
    } catch (e) {
        notify('error', 'Pesan', e.message ?? String(e));
    } finally {
        detailLoading.value = false;
    }
}

async function toggleStar(row, ev) {
    ev?.stopPropagation?.();
    if (!can('data_star')) return;
    try {
        await module(MODULE_ID, 'data', 'star', apiPayload({ id: row.id, starred: !row.starred }));
        await loadList();
    } catch (e) {
        notify('warn', 'Bintang', e.message ?? String(e));
    }
}

async function moveRecipient(row, target, options = {}) {
    const { skipReload = false } = options;
    if (!can('data_move')) return;
    try {
        await module(MODULE_ID, 'data', 'move', apiPayload({ id: row.id, target }));
        notify('success', 'Folder', 'Diperbarui');
        detailOpen.value = false;
        if (!skipReload) {
            await loadList();
        }
    } catch (e) {
        if (skipReload) throw e;
        notify('error', 'Folder', e.message ?? String(e));
    }
}

/** Tutup menu baris dan muat ulang daftar pesan. */
async function refreshMailTable() {
    rowMenuRef.value?.hide?.();
    rowMenuTarget.value = null;
    await loadList();
}

/** Jalankan aksi dari popup menu baris; refresh tabel setelah sukses. */
async function runRowMenuAction(action) {
    try {
        await action();
        await refreshMailTable();
    } catch (e) {
        notify('error', 'Aksi pesan', e?.message ?? String(e));
    }
}

/** Item menu konteks baris — disesuaikan folder aktif dan RBAC. */
const rowMenuItems = computed(() => {
    const row = rowMenuTarget.value;
    if (!row) return [];

    const items = [];

    if (can('data_insert') && (activeFolder.value === 'inbox' || activeFolder.value === 'archive')) {
        items.push({
            label: 'Forward',
            icon: 'pi pi-share-alt',
            command: () =>
                void runRowMenuAction(async () => {
                    await forwardFromRow(row, { skipReload: true });
                }),
        });
    }

    if (can('data_move')) {
        if (activeFolder.value === 'inbox') {
            items.push({
                label: 'Arsip',
                icon: 'pi pi-bookmark',
                command: () =>
                    void runRowMenuAction(async () => {
                        await moveRecipient(row, 'archive', { skipReload: true });
                    }),
            });
        } else if (activeFolder.value === 'archive' || activeFolder.value === 'spam') {
            items.push({
                label: 'Kembalikan ke inbox',
                icon: 'pi pi-inbox',
                command: () =>
                    void runRowMenuAction(async () => {
                        await moveRecipient(row, 'inbox', { skipReload: true });
                    }),
            });
        }

        if (activeFolder.value === 'inbox') {
            items.push({
                label: 'Spam',
                icon: 'pi pi-ban',
                command: () =>
                    void runRowMenuAction(async () => {
                        await moveRecipient(row, 'spam', { skipReload: true });
                    }),
            });
        }

        if (activeFolder.value === 'inbox') {
            items.push({
                label: 'Hapus',
                icon: 'pi pi-trash',
                class: 'fw-inbox-row-menu-danger',
                command: () => void confirmTrashRow(row, 'trash'),
            });
        } else if (activeFolder.value === 'sent') {
            items.push({
                label: 'Hapus',
                icon: 'pi pi-trash',
                class: 'fw-inbox-row-menu-danger',
                command: () => void confirmTrashRow(row, 'trash_sent'),
            });
        } else if (activeFolder.value === 'trash') {
            items.push(
                {
                    label: 'Pulihkan inbox',
                    icon: 'pi pi-inbox',
                    command: () =>
                        void runRowMenuAction(async () => {
                            await moveRecipient(row, 'inbox', { skipReload: true });
                        }),
                },
                {
                    label: 'Pulihkan terkirim',
                    icon: 'pi pi-send',
                    command: () =>
                        void runRowMenuAction(async () => {
                            await moveRecipient(row, 'restore_sent', { skipReload: true });
                        }),
                },
            );
        }
    }

    if (activeFolder.value === 'drafts' && can('data_delete')) {
        items.push({
            label: 'Hapus draf',
            icon: 'pi pi-trash',
            class: 'fw-inbox-row-menu-danger',
            command: () => void confirmDeleteDraftRow(row),
        });
    }

    return items;
});

/** Buka popup menu aksi pada baris daftar. */
function openRowMenu(ev, row) {
    ev?.stopPropagation?.();
    rowMenuTarget.value = row;
    rowMenuRef.value?.toggle(ev);
}

/** Arsip cepat lewat ikon bookmark pada baris. */
async function quickArchive(row, ev) {
    ev?.stopPropagation?.();
    if (!can('data_move')) return;
    if (activeFolder.value === 'inbox') {
        await moveRecipient(row, 'archive');
    } else if (activeFolder.value === 'archive') {
        await moveRecipient(row, 'inbox');
    }
}

/** Konfirmasi pindah pesan ke sampah dari menu baris. */
async function confirmTrashRow(row, target) {
    const ok = await confirmDelete('Pindahkan ke sampah?', 'Pesan akan dipindahkan ke folder Sampah.');
    if (!ok) return;
    await runRowMenuAction(async () => {
        if (target === 'trash_sent') {
            await trashSent(row, { skipReload: true });
        } else {
            await moveRecipient(row, target, { skipReload: true });
        }
    });
}

/** Konfirmasi hapus permanen draf dari menu baris. */
async function confirmDeleteDraftRow(row) {
    const ok = await confirmDelete('Hapus draf?', 'Draf akan dihapus permanen dan tidak dapat dikembalikan.');
    if (!ok) return;
    await runRowMenuAction(async () => {
        await deleteDraft(row.id, { skipReload: true });
    });
}

/** Muat detail pesan lalu buka compose untuk teruskan (forward). */
async function forwardFromRow(row, options = {}) {
    const { skipReload = false } = options;
    if (!can('data_insert')) return;
    try {
        const res = await module(MODULE_ID, 'data', 'get', apiPayload({ id: row.id }));
        const wrap = res.result ?? res;
        const m = wrap.message ?? wrap;
        openForwardCompose(m);
        if (!skipReload) {
            await loadList();
        }
    } catch (e) {
        if (skipReload) throw e;
        notify('error', 'Forward', e.message ?? String(e));
    }
}

/** Isi form compose untuk teruskan pesan (detail atau baris daftar). */
function openForwardCompose(message) {
    if (!message) return;
    composeMode.value = 'forward';
    const quoteBody = message.body ?? '';
    const originalTime = formatTime(message.created_at);
    const senderLabel = message.sender?.nama || message.sender_user_id || '-';
    composeForm.value = {
        id: null,
        subject: message.subject ? `Fwd: ${message.subject}` : 'Fwd: (Tanpa subjek)',
        body: `<p><br></p><p>---------- Forwarded message ----------</p><p><strong>From:</strong> ${senderLabel}<br><strong>Date:</strong> ${originalTime}</p><div>${quoteBody}</div>`,
    };
    composeRecipients.value = [];
    composeEditorMountKey.value += 1;
    composeOpen.value = true;
}

async function trashSent(row, options = {}) {
    const { skipReload = false } = options;
    try {
        await module(MODULE_ID, 'data', 'move', apiPayload({ id: row.id, target: 'trash_sent' }));
        notify('success', 'Sampah', 'Pesan dipindahkan ke sampah');
        detailOpen.value = false;
        if (!skipReload) {
            await loadList();
        }
    } catch (e) {
        if (skipReload) throw e;
        notify('error', 'Sampah', e.message ?? String(e));
    }
}

async function deleteDraft(id, options = {}) {
    const { skipReload = false } = options;
    if (!can('data_delete')) return;
    try {
        await module(MODULE_ID, 'data', 'delete', apiPayload({ id }));
        notify('success', 'Draf', 'Dihapus');
        composeOpen.value = false;
        composeAttachments.value = [];
        if (!skipReload) {
            await loadList();
        }
    } catch (e) {
        if (skipReload) throw e;
        notify('error', 'Hapus', e.message ?? String(e));
    }
}

function initials(label) {
    const s = String(label || '?').trim();
    if (!s) return '?';
    const parts = s.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return s.slice(0, 2).toUpperCase();
}

function formatTime(iso) {
    if (!iso) return '';
    try {
        const d = new Date(iso);
        return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
        return '';
    }
}

/** Format ringkas header detail mail: "Jun 02 2025 09:24". */
function formatDetailHeaderTime(iso) {
    if (!iso) return '';
    try {
        const d = new Date(iso);
        const mon = d.toLocaleDateString('en-US', { month: 'short' });
        const day = d.toLocaleDateString('en-US', { day: '2-digit' });
        const year = d.toLocaleDateString('en-US', { year: 'numeric' });
        const hhmm = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false });
        return `${mon} ${day} ${year} ${hhmm}`;
    } catch {
        return '';
    }
}

/** True jika isi pesan kosong (HTML Quill kosong / hanya tag). */
function isDetailBodyEmpty(body) {
    if (body == null || body === '') return true;
    return (
        String(body)
            .replace(/<[^>]*>/g, '')
            .replace(/&nbsp;/gi, ' ')
            .trim() === ''
    );
}

function scheduleListKeywordReload() {
    if (listKeywordTimer) clearTimeout(listKeywordTimer);
    listKeywordTimer = setTimeout(() => {
        page.value = 1;
        void loadList();
    }, 400);
}

function onListPage(ev) {
    const rows = ev.rows ?? limit.value;
    const first = ev.first ?? 0;
    page.value = Math.floor(first / rows) + 1;
    limit.value = rows;
    void loadList();
}

/** Gaya baris belum dibaca (DataTable). */
function mailRowClass(data) {
    return data?.unread ? 'fw-inbox-dt-row--unread' : null;
}

/** Klik baris daftar — buka detail; abaikan jika klik dari tombol aksi atau menu. */
function onMailRowClick(ev) {
    const el = ev.originalEvent?.target;
    if (el && typeof el.closest === 'function' && el.closest('button,.p-button,.p-menu,.p-menuitem,.p-menuitem-content')) {
        return;
    }
    if (ev.data) void openDetail(ev.data);
}

/** Tandai atau hilangkan satu baris dari selection bulk action. */
function toggleRowSelection(id, checked) {
    const rowId = Number(id);
    if (!Number.isFinite(rowId) || rowId <= 0) return;
    const exists = selectedMessageIds.value.includes(rowId);
    if (checked && !exists) {
        selectedMessageIds.value = [...selectedMessageIds.value, rowId];
        return;
    }
    if (!checked && exists) {
        selectedMessageIds.value = selectedMessageIds.value.filter((x) => x !== rowId);
    }
}

/** True jika seluruh baris aktif di halaman sedang terpilih. */
const allRowsChecked = computed(() => {
    if (rows.value.length === 0) return false;
    return rows.value.every((row) => selectedMessageIds.value.includes(Number(row.id)));
});

/** Toggle select-all untuk baris yang terlihat pada halaman saat ini. */
function toggleSelectAll(checked) {
    if (!checked) {
        selectedMessageIds.value = [];
        return;
    }
    selectedMessageIds.value = rows.value
        .map((row) => Number(row.id))
        .filter((x) => Number.isFinite(x) && x > 0);
}

/** Jalankan perintah bulk action menggunakan endpoint data.bulk. */
async function runBulkAction(op, target = '') {
    if (!can('data_bulk') || selectedMessageIds.value.length === 0) return;
    bulkActionLoading.value = true;
    try {
        const res = await module(
            MODULE_ID,
            'data',
            'bulk',
            apiPayload({
                ids: selectedMessageIds.value,
                op,
                target,
            }),
        );
        const wrap = res.result ?? res;
        const ok = Number(wrap.ok ?? 0);
        const failedCount = Number(wrap.failed_count ?? 0);
        if (ok > 0) {
            notify(
                failedCount > 0 ? 'warn' : 'success',
                'Bulk action',
                failedCount > 0 ? `${ok} berhasil, ${failedCount} gagal` : `${ok} pesan diperbarui`,
            );
        }
        await loadList();
    } catch (e) {
        notify('error', 'Bulk action', e.message ?? String(e));
    } finally {
        bulkActionLoading.value = false;
    }
}

/** Aksi balas cepat dari panel detail ke pengirim pesan. */
function replyFromDetail() {
    if (!detailMessage.value || !can('data_insert')) return;
    const senderUserId = String(detailMessage.value.sender_user_id ?? '').trim();
    if (!senderUserId || senderUserId === String(detailMessage.value.recipient_user_id ?? '').trim()) return;
    composeMode.value = 'reply';
    composeForm.value = {
        id: null,
        subject: detailMessage.value.subject ? `Re: ${detailMessage.value.subject}` : 'Re: (Tanpa subjek)',
        body: '',
    };
    composeRecipients.value = [
        {
            user_id: senderUserId,
            nama: detailMessage.value.sender?.nama || detailMessage.value.sender?.username || senderUserId,
            username: detailMessage.value.sender?.username || '',
        },
    ];
    composeEditorMountKey.value += 1;
    composeOpen.value = true;
}

/** Aksi teruskan cepat dari panel detail ke compose editor. */
function forwardFromDetail() {
    if (!detailMessage.value || !can('data_insert')) return;
    openForwardCompose(detailMessage.value);
}

watch(activeFolder, () => {
    page.value = 1;
    activeCategory.value = 'all';
    selectedMessageIds.value = [];
    void loadList();
});

watch(listKeyword, () => {
    scheduleListKeywordReload();
});

watch(activeCategory, () => {
    page.value = 1;
    selectedMessageIds.value = [];
    void loadList();
});

watch(composeOpen, (open) => {
    if (!open) {
        composeAttachments.value = [];
        composeRecipients.value = [];
        composeMode.value = 'new';
        closeRecipientDropdown();
    } else {
        nextTick(() => toInputRef.value?.focus?.());
    }
});

/** Unsubscribe handler realtime inbox saat modul unmount. */
let offRealtimeInbox = null;
/** Unsubscribe handler ringkasan folder inbox (badge unread multi-perangkat). */
let offRealtimeSummary = null;

onMounted(() => {
    void loadList();
    offRealtimeInbox = onRealtime('inbox', 'inbox.message.new', () => {
        void loadSummary();
        void loadList();
    });
    offRealtimeSummary = onRealtime('inbox', 'inbox.summary.changed', () => {
        void loadSummary();
    });
});

onUnmounted(() => {
    if (offRealtimeInbox) {
        offRealtimeInbox();
        offRealtimeInbox = null;
    }
    if (offRealtimeSummary) {
        offRealtimeSummary();
        offRealtimeSummary = null;
    }
    if (listKeywordTimer) clearTimeout(listKeywordTimer);
    if (toTimer) clearTimeout(toTimer);
});
</script>

<template>
    <div
        class="module-fw-inbox-message"
        :class="{ 'module-fw-inbox-message--mobile-nav': can('data_list') }"
        :style="{ fontSize: 'var(--fw-font-size-md)' }"
    >
        <Card class="module-fw-inbox-card flex-1 flex flex-column min-h-0">
            <template #title>
                <span class="flex align-items-center gap-2">
                    <i class="pi pi-inbox" aria-hidden="true"></i>
                    Kotak pesan internal
                </span>
            </template>
            <template #content>
        <div v-if="!can('data_list')">
            <Message severity="warn" :closable="false"> Anda tidak memiliki akses ke modul ini. </Message>
        </div>
        <div v-else class="fw-inbox-shell flex flex-column md:flex-row min-h-0 flex-1 overflow-hidden">
            <aside
                class="fw-inbox-sidebar hidden md:flex flex-column flex-shrink-0 border-end-1 surface-border surface-section"
            >
                <div class="px-3 pt-3 pb-2 border-bottom-1 surface-border">
                    <h3 class="m-0 text-base font-semibold text-color">Mails</h3>
                </div>
                <div class="px-3 pb-2">
                    <p class="m-0 mb-2 mt-4 text-xs font-semibold text-color-secondary fw-inbox-section-label">MENU</p>
                    <nav class="flex flex-column gap-1 overflow-y-auto fw-inbox-nav" aria-label="Folder pesan">
                        <button
                            v-for="item in navItems"
                            :key="item.key"
                            type="button"
                            class="fw-inbox-nav-btn flex align-items-center gap-2 cursor-pointer border-none text-left p-2 px-3 border-round-lg transition-colors"
                            :class="{ 'fw-inbox-nav-btn--active': activeFolder === item.key }"
                            :aria-current="activeFolder === item.key ? 'page' : undefined"
                            @click="activeFolder = item.key"
                        >
                            <span class="fw-inbox-nav-icon flex align-items-center justify-content-center flex-shrink-0">
                                <i :class="item.icon" aria-hidden="true" />
                            </span>
                            <span class="flex-1 font-medium text-sm">{{ item.label }}</span>
                            <Tag
                                v-if="item.badge != null && item.badge > 0"
                                :value="String(item.badge)"
                                class="text-xs"
                                severity="info"
                            />
                        </button>
                    </nav>
                </div>
                <div class="px-3 pt-2 border-top-1 surface-border">
                    <p class="m-0 mb-2 text-xs font-semibold text-color-secondary fw-inbox-section-label">CATEGORIES</p>
                    <div class="flex flex-column gap-1 pb-3">
                        <button
                            v-for="item in categoryItems"
                            :key="item.key"
                            type="button"
                            class="fw-inbox-cat-btn flex align-items-center justify-content-between text-left border-none border-round-lg px-3 py-2 cursor-pointer"
                            :class="{ 'fw-inbox-cat-btn--active': activeCategory === item.value }"
                            @click="activeCategory = item.value || 'all'"
                        >
                            <span class="text-sm text-color">{{ item.label }}</span>
                            <Tag :value="String(item.count)" severity="secondary" class="text-xs" />
                        </button>
                    </div>
                </div>
            </aside>

            <main class="flex-1 flex flex-column min-w-0 min-h-0 surface-ground">
                <header
                    class="fw-inbox-topbar sticky top-0 z-5 flex flex-column md:flex-row md:align-items-center gap-2 px-3 py-3 border-bottom-1 surface-border surface-ground"
                >
                    <IconField class="w-full md:flex-1">
                        <InputIcon class="pi pi-search" />
                        <InputText
                            v-model="listKeyword"
                            class="w-full"
                            placeholder="Search mail"
                            size="small"
                            aria-label="Cari pesan"
                        />
                    </IconField>
                    <div class="flex align-items-center justify-content-end gap-2">
                        <Button
                            size="small"
                            label="Refresh"
                            icon="pi pi-refresh"
                            outlined
                            aria-label="Muat ulang daftar"
                            @click="loadList"
                        />
                        <Button
                            v-if="can('data_insert')"
                            icon="pi pi-plus"
                            label="Compose New"
                            size="small"
                            aria-label="Tulis pesan"
                            @click="openCompose"
                        />
                    </div>
                </header>

                <div class="flex-1 flex flex-column min-h-0 overflow-hidden px-3 sm:px-4 py-3 md:py-4 fw-inbox-list-scroll">
                    <div class="flex flex-column sm:flex-row sm:align-items-end justify-content-between gap-2 mb-3 flex-shrink-0">
                        <div class="min-w-0">
                            <h2 class="m-0 text-xl font-semibold text-color">{{ activeFolderLabel }}</h2>
                            <p class="text-color-secondary mt-1 mb-0 text-sm line-height-2">{{ folderSubtitle }}</p>
                        </div>
                        <div v-if="selectedMessageIds.length > 0 && can('data_bulk')" class="flex align-items-center gap-2 flex-wrap">
                            <Tag :value="`${selectedMessageIds.length} dipilih`" class="text-xs" severity="contrast" />
                            <Button
                                label="Mark read"
                                icon="pi pi-check"
                                size="small"
                                outlined
                                :loading="bulkActionLoading"
                                @click="runBulkAction('mark_read')"
                            />
                            <Button
                                label="Arsip"
                                icon="pi pi-bookmark"
                                size="small"
                                outlined
                                :loading="bulkActionLoading"
                                @click="runBulkAction('move', 'archive')"
                            />
                            <Button
                                label="Sampah"
                                icon="pi pi-trash"
                                size="small"
                                severity="danger"
                                outlined
                                :loading="bulkActionLoading"
                                @click="runBulkAction('move', 'trash')"
                            />
                        </div>
                    </div>

                    <div class="flex-1 min-h-0 flex flex-column border-1 surface-border border-round-xl overflow-hidden surface-card">
                        <AppTable
                            :items="rows"
                            data-key="id"
                            :loading="loading"
                            :row-class="mailRowClass"
                            row-hover
                            class="p-datatable-sm fw-inbox-mail-table flex-1 min-h-0"
                            striped-rows
                            scrollable
                            scroll-height="flex"
                            @row-click="onMailRowClick"
                        >
                            <Column style="width: 2.5rem">
                                <template #header>
                                    <input
                                        type="checkbox"
                                        class="fw-inbox-check"
                                        :checked="allRowsChecked"
                                        aria-label="Pilih semua (tampilan)"
                                        @change="toggleSelectAll($event.target.checked)"
                                    />
                                </template>
                                <template #body="{ data }">
                                    <input
                                        type="checkbox"
                                        class="fw-inbox-check"
                                        :checked="selectedMessageIds.includes(Number(data.id))"
                                        aria-label="Pilih pesan (tampilan)"
                                        @click.stop
                                        @change="toggleRowSelection(data.id, $event.target.checked)"
                                    />
                                </template>
                            </Column>
                            <Column :header="fromColumnHeader" style="min-width: 14rem" class="fw-inbox-col-from">
                                <template #body="{ data }">
                                    <div class="flex align-items-center gap-2 min-w-0">
                                        <Avatar
                                            :label="initials(activeFolder === 'sent' ? data.recipient_label : data.sender_label)"
                                            shape="circle"
                                            size="normal"
                                            class="flex-shrink-0 fw-inbox-avatar"
                                        />
                                        <div
                                            class="text-overflow-ellipsis overflow-hidden white-space-nowrap text-sm"
                                            :class="data.unread ? 'font-semibold text-color' : 'text-color'"
                                        >
                                            {{
                                                activeFolder === 'sent' || activeFolder === 'drafts'
                                                    ? data.recipient_label || '—'
                                                    : data.sender_label
                                            }}
                                        </div>
                                    </div>
                                </template>
                            </Column>
                            <Column
                                field="created_at"
                                header="Tanggal"
                                style="min-width: 5.5rem; width: 5.5rem"
                                body-class="fw-inbox-col-date"
                            >
                                <template #body="{ data }">
                                    <div class="fw-inbox-date-cell">
                                        <time class="fw-inbox-date-cell__date" :datetime="data.created_at">
                                            {{ formatDate(data.created_at, 'DM3Y') || '—' }}
                                        </time>
                                        <time class="fw-inbox-date-cell__time" :datetime="data.created_at">
                                            {{ formatTimeHm(data.created_at) }}
                                        </time>
                                    </div>
                                </template>
                            </Column>
                            <Column header="Message" class="min-w-0 fw-inbox-col-msg">
                                <template #body="{ data }">
                                    <div class="flex align-items-center gap-2 min-w-0">
                                        <div class="flex-1 min-w-0">
                                            <div class="text-sm min-w-0">
                                                <span
                                                    class="text-overflow-ellipsis overflow-hidden white-space-nowrap"
                                                    :class="data.unread ? 'font-semibold text-color' : 'text-color'"
                                                >
                                                    {{ data.subject || '(Tanpa subjek)' }}
                                                </span>
                                                <span class="text-color-secondary text-overflow-ellipsis overflow-hidden white-space-nowrap ml-1">
                                                    {{ data.preview || '—' }}
                                                </span>
                                            </div>
                                        </div>
                                        <Tag
                                            v-if="data.category"
                                            :value="data.category"
                                            :class="['text-xs fw-inbox-message-tag', categoryTagClass(data.category)]"
                                        />
                                    </div>
                                </template>
                            </Column>
                            <Column :style="{ width: '7rem' }" class="fw-inbox-col-actions">
                                <template #header>
                                    <span class="sr-only">Aksi</span>
                                </template>
                                <template #body="{ data }">
                                    <div class="flex align-items-center justify-content-end gap-1">
                                        <Button
                                            v-if="can('data_star')"
                                            :icon="data.starred ? 'pi pi-star-fill' : 'pi pi-star'"
                                            :class="{ 'text-primary': data.starred }"
                                            text
                                            rounded
                                            size="small"
                                            :aria-label="data.starred ? 'Hapus bintang' : 'Tandai bintang'"
                                            @click.stop="toggleStar(data, $event)"
                                        />
                                        <Button
                                            v-if="can('data_move') && (activeFolder === 'inbox' || activeFolder === 'archive')"
                                            :icon="activeFolder === 'archive' ? 'pi pi-bookmark-fill' : 'pi pi-bookmark'"
                                            :class="{ 'text-primary': activeFolder === 'archive' }"
                                            text
                                            rounded
                                            size="small"
                                            :aria-label="activeFolder === 'archive' ? 'Kembalikan ke inbox' : 'Arsipkan pesan'"
                                            @click.stop="quickArchive(data, $event)"
                                        />
                                        <Button
                                            icon="pi pi-ellipsis-v"
                                            text
                                            rounded
                                            size="small"
                                            aria-label="Menu aksi pesan"
                                            aria-haspopup="true"
                                            @click.stop="openRowMenu($event, data)"
                                        />
                                    </div>
                                </template>
                            </Column>
                            <template #empty>
                                <div class="fw-inbox-empty flex flex-column align-items-center justify-content-center gap-3 py-8 px-4 border-round-xl">
                                    <div
                                        class="flex align-items-center justify-content-center border-circle surface-100 text-color-secondary fw-inbox-empty-icon"
                                    >
                                        <i class="pi pi-inbox text-2xl" aria-hidden="true" />
                                    </div>
                                    <div class="text-center">
                                        <p class="m-0 font-medium text-color">Belum ada pesan</p>
                                        <p class="m-0 mt-1 text-sm text-color-secondary line-height-2">
                                            {{
                                                listKeyword.trim()
                                                    ? 'Coba kata kunci lain atau kosongkan pencarian.'
                                                    : 'Pesan di folder ini akan tampil di sini.'
                                            }}
                                        </p>
                                    </div>
                                    <Button
                                        v-if="can('data_insert')"
                                        label="Tulis pesan baru"
                                        icon="pi pi-pencil"
                                        size="small"
                                        @click="openCompose"
                                    />
                                </div>
                            </template>
                            <template #footer>
                                <AppPaginatorBar
                                    v-if="total > 0"
                                    :first="listFirst"
                                    :rows="limit"
                                    :total-records="total"
                                    record-label="pesan"
                                    :rows-per-page-options="[10, 20, 50, 100]"
                                    rows-dropdown-input-id="fw-inbox-rows-per-page"
                                    @page="onListPage"
                                />
                            </template>
                        </AppTable>
                    </div>
                </div>
            </main>
        </div>
            </template>
        </Card>

        <!-- Mobile: semua folder (scroll horizontal), aman-area bawah -->
        <nav
            class="fw-inbox-mobile-nav md:hidden fixed bottom-0 left-0 right-0 surface-card border-top-1 surface-border z-5"
            aria-label="Folder pesan"
        >
            <div class="flex align-items-stretch gap-1 overflow-x-auto px-2 py-2 fw-inbox-mobile-nav-scroll">
                <button
                    v-for="item in navItems"
                    :key="'m-' + item.key"
                    type="button"
                    class="fw-inbox-mobile-nav-item flex flex-column align-items-center justify-content-center gap-1 flex-shrink-0 border-none border-round-lg bg-transparent px-2 py-2 cursor-pointer min-w-4rem"
                    :class="activeFolder === item.key ? 'text-primary surface-100' : 'text-color-secondary'"
                    :aria-current="activeFolder === item.key ? 'page' : undefined"
                    @click="activeFolder = item.key"
                >
                    <span class="relative inline-flex">
                        <i :class="item.icon" class="text-lg" aria-hidden="true" />
                        <span
                            v-if="item.badge != null && item.badge > 0"
                            class="fw-inbox-mobile-dot border-circle bg-primary"
                            :title="String(item.badge) + ' belum dibaca'"
                        />
                    </span>
                    <span class="text-xs text-center line-height-2 white-space-nowrap">{{ item.label }}</span>
                </button>
            </div>
        </nav>

        <!-- Compose dialog -->
        <Dialog
            v-model:visible="composeOpen"
            :modal="true"
            :dismissable-mask="true"
            class="w-full fw-inbox-dialog max-w-[60rem]"
            :content-style="{ padding: 0 }"
            :pt="{
                root: { class: 'fw-inbox-compose-dialog' },
                header: { class: 'border-bottom-1 surface-border' },
            }"
        >
            <template #header>
                <div class="flex align-items-center justify-content-between gap-2 w-full py-1">
                    <div class="flex align-items-center gap-3 min-w-0">
                        <div
                            class="fw-inbox-brand-icon flex align-items-center justify-content-center border-round-xl bg-primary text-primary-contrast flex-shrink-0"
                        >
                            <i :class="composeHeader.icon" aria-hidden="true"></i>
                        </div>
                        <div class="min-w-0">
                            <span class="text-lg font-semibold text-color block">{{ composeHeader.title }}</span>
                            <span class="text-xs text-color-secondary">{{ composeHeader.subtitle }}</span>
                        </div>
                    </div>
                </div>
            </template>
            <div class="flex flex-column gap-0 px-4 pb-4">
                <div class="flex flex-column sm:flex-row sm:align-items-start gap-2 py-3">
                    <label for="fw-inbox-to-input" class="font-medium text-color sm:w-6rem flex-shrink-0 pt-1">Kepada</label>
                    <div class="flex-1 min-w-0 flex flex-column gap-2">
                        <div class="fw-inbox-recipient-field relative">
                            <div
                                class="fw-inbox-recipient-input flex align-items-center gap-2 border-1 surface-border border-round-lg px-2 py-1 min-h-[2.35rem]"
                                :class="{ 'fw-inbox-recipient-input--focus': recipientDropdownOpen }"
                            >
                                <div
                                    class="flex flex-wrap align-items-center gap-1 flex-1 min-w-0"
                                    @click="focusRecipientInput"
                                >
                                    <Chip
                                        v-for="r in composeRecipients"
                                        :key="r.user_id"
                                        :label="recipientChipLabel(r)"
                                        removable
                                        class="text-xs fw-inbox-recipient-chip"
                                        @remove="removeRecipient(r.user_id)"
                                        @click.stop
                                    />
                                    <input
                                        id="fw-inbox-to-input"
                                        ref="toInputRef"
                                        v-model="toKeyword"
                                        type="text"
                                        class="fw-inbox-recipient-native-input flex-1 min-w-[8rem] border-none outline-none bg-transparent text-sm text-color py-1 px-1"
                                        :placeholder="composeRecipients.length === 0 ? 'Ketik nama' : 'Tambah penerima…'"
                                        autocomplete="off"
                                        aria-label="Cari dan tambah penerima"
                                        @input="scheduleToSearch"
                                        @focus="openRecipientDropdown"
                                        @blur="onRecipientFieldBlur"
                                        @keydown="onRecipientInputKeydown"
                                    />
                                </div>
                                <Button
                                    v-if="composeRecipients.length > 0"
                                    label="Hapus semua"
                                    icon="pi pi-times"
                                    size="small"
                                    text
                                    severity="secondary"
                                    class="flex-shrink-0 fw-inbox-recipient-clear"
                                    aria-label="Hapus semua penerima"
                                    @click.stop="clearAllRecipients"
                                />
                            </div>
                            <div
                                v-if="showRecipientDropdown"
                                class="fw-inbox-recipient-dropdown surface-overlay border-1 surface-border border-round-lg shadow-2 mt-1 overflow-hidden"
                                role="listbox"
                                aria-label="Saran penerima"
                            >
                                <div v-if="toLoading" class="flex justify-content-center py-4">
                                    <ProgressSpinner stroke-width="4" style="width: 1.75rem; height: 1.75rem" />
                                </div>
                                <p
                                    v-else-if="toKeyword.trim().length < 2"
                                    class="text-xs text-color-secondary m-0 px-3 py-3 line-height-3"
                                >
                                    Ketik minimal 2 huruf. Enter memilih baris pertama · Backspace menghapus chip terakhir.
                                </p>
                                <p
                                    v-else-if="toResultsPickable.length === 0"
                                    class="text-sm text-color-secondary m-0 px-3 py-3 text-center"
                                >
                                    {{
                                        toResults.length > 0
                                            ? 'Semua hasil sudah dipilih.'
                                            : 'Tidak ada pengguna yang cocok.'
                                    }}
                                </p>
                                <ul v-else class="list-none m-0 p-0 max-h-12rem overflow-y-auto">
                                    <li
                                        v-for="u in toResultsPickable"
                                        :key="u.user_id"
                                        role="option"
                                        class="fw-inbox-recipient-option flex align-items-center gap-2 px-3 py-2 cursor-pointer transition-colors hover:surface-hover"
                                        @mousedown.prevent="addRecipient(u)"
                                    >
                                        <Avatar
                                            :label="initials(u.nama || u.username)"
                                            shape="circle"
                                            size="normal"
                                            class="flex-shrink-0 fw-inbox-avatar"
                                        />
                                        <div class="min-w-0 flex-1">
                                            <div class="text-sm font-medium text-color text-overflow-ellipsis overflow-hidden white-space-nowrap">
                                                {{ u.nama }}
                                            </div>
                                            <div class="text-xs text-color-secondary mt-0">@{{ u.username }}</div>
                                        </div>
                                        <i class="pi pi-plus text-xs text-color-secondary flex-shrink-0" aria-hidden="true" />
                                    </li>
                                </ul>
                            </div>
                        </div>
                    </div>
                </div>
                <Divider class="my-0" />
                <div class="flex flex-column sm:flex-row sm:align-items-center gap-2 py-3">
                    <label for="fw-inbox-subj" class="font-medium text-color sm:w-6rem flex-shrink-0">Subjek</label>
                    <InputText
                        id="fw-inbox-subj"
                        v-model="composeForm.subject"
                        class="flex-1 w-full"
                        placeholder="Judul pesan (opsional)"
                        size="small"
                    />
                </div>
                <Divider class="my-0" />
                <div class="pt-3 flex flex-column gap-2">
                    <span id="fw-inbox-body-label" class="font-medium text-color">Isi pesan</span>
                    <div class="fw-inbox-compose-editor w-full">
                        <Editor
                            :key="composeEditorMountKey"
                            v-model="composeForm.body"
                            :editor-style="{ minHeight: '220px' }"
                            placeholder="Tulis pesan Anda di sini…"
                            aria-labelledby="fw-inbox-body-label"
                        />
                    </div>
                </div>
                <Divider class="my-3" />
                <div class="flex flex-column gap-2">
                    <div class="flex align-items-center justify-content-between gap-2">
                        <span class="font-medium text-color">Lampiran</span>
                        <span class="text-xs text-color-secondary">
                            {{ composeForm.id ? `${composeAttachments.length} file` : 'Simpan draf untuk menambah lampiran' }}
                        </span>
                    </div>
                    <input
                        ref="attachmentInputRef"
                        type="file"
                        multiple
                        class="hidden"
                        aria-label="Pilih lampiran"
                        @change="onAttachmentInputChange"
                    />
                    <div v-if="composeAttachments.length > 0" class="fw-inbox-attachment-list border-1 surface-border border-round-lg">
                        <div
                            v-for="att in composeAttachments"
                            :key="att.id"
                            class="flex align-items-center justify-content-between gap-2 px-3 py-2 border-bottom-1 surface-border last:border-bottom-none"
                        >
                            <div class="min-w-0">
                                <div class="text-sm text-color text-overflow-ellipsis overflow-hidden white-space-nowrap">
                                    {{ att.file_name }}
                                </div>
                                <div class="text-xs text-color-secondary mt-1">
                                    {{ formatBytes(att.file_size) }}
                                </div>
                            </div>
                            <div class="flex align-items-center gap-1">
                                <Button
                                    icon="pi pi-download"
                                    text
                                    rounded
                                    size="small"
                                    aria-label="Unduh lampiran"
                                    @click="downloadAttachment(att)"
                                />
                                <Button
                                    v-if="can('attachment_delete')"
                                    icon="pi pi-trash"
                                    text
                                    rounded
                                    size="small"
                                    severity="danger"
                                    aria-label="Hapus lampiran"
                                    @click="removeComposeAttachment(att.id)"
                                />
                            </div>
                        </div>
                    </div>
                    <div v-else class="text-xs text-color-secondary border-1 surface-border border-round-lg px-3 py-2">
                        Belum ada lampiran.
                    </div>
                </div>
                <Divider class="my-3" />
                <div class="flex justify-content-between align-items-center flex-wrap gap-2">
                    <div class="flex gap-1">
                        <Button
                            icon="pi pi-paperclip"
                            label="Tambah lampiran"
                            text
                            rounded
                            size="small"
                            :loading="attachmentUploading"
                            aria-label="Tambah lampiran"
                            @click="openAttachmentPicker"
                        />
                    </div>
                    <div class="flex flex-wrap gap-2 justify-content-end">
                        <Button
                            v-if="composeForm.id && can('data_delete')"
                            label="Hapus draf"
                            severity="danger"
                            text
                            size="small"
                            @click="deleteDraft(composeForm.id)"
                        />
                        <Button
                            v-if="can('data_insert') || can('data_update')"
                            label="Simpan draf"
                            severity="secondary"
                            outlined
                            size="small"
                            :loading="composeSaving"
                            @click="saveDraft"
                        />
                        <Button
                            v-if="can('data_insert') || can('data_send')"
                            label="Kirim"
                            icon="pi pi-send"
                            size="small"
                            :loading="composeSaving"
                            @click="sendCompose"
                        />
                    </div>
                </div>
            </div>
        </Dialog>

        <!-- Detail -->
        <Dialog
            v-model:visible="detailOpen"
            modal
            class="w-full fw-inbox-dialog fw-inbox-detail-dialog max-w-[60rem] pt-4"
            :dismissable-mask="true"
            :show-header="false"
        >
            <div v-if="detailLoading" class="py-8 flex justify-content-center">
                <ProgressSpinner stroke-width="4" />
            </div>
            <div v-else-if="detailMessage" class="flex flex-column gap-0 fw-inbox-detail-view">
                <div class="fw-inbox-detail-head px-4 py-3 border-bottom-1 surface-border">
                    <div class="flex align-items-start justify-content-between gap-3">
                        <div class="min-w-0">
                            <h3 class="m-0 text-lg font-semibold text-color text-overflow-ellipsis overflow-hidden white-space-nowrap">
                                {{ detailMessage.subject || '(Tanpa subjek)' }}
                            </h3>
                        </div>
                        <div class="flex align-items-center gap-1 flex-shrink-0">
                            <Button v-if="0" icon="pi pi-reply" text rounded size="small" aria-label="Reply" @click="replyFromDetail" />
                            <Button v-if="0" icon="pi pi-share-alt" text rounded size="small" aria-label="Forward" @click="forwardFromDetail" />
                            <Button icon="pi pi-times" text rounded size="small" aria-label="Tutup detail pesan" @click="detailOpen = false" />
                        </div>
                    </div>
                    <div class="flex flex-column sm:flex-row sm:align-items-center justify-content-between gap-3 mt-3">
                        <div class="flex align-items-start gap-2 min-w-0">
                            <Avatar
                                :label="initials(detailMessage.sender?.nama || detailMessage.sender_user_id)"
                                shape="circle"
                                size="normal"
                                class="flex-shrink-0 fw-inbox-avatar"
                            />
                            <div class="min-w-0">
                                <div class="font-semibold text-color text-sm">
                                    {{ detailMessage.sender?.nama || detailMessage.sender_user_id }}
                                </div>
                                <div class="text-xs text-color-secondary text-overflow-ellipsis overflow-hidden white-space-nowrap">
                                    {{
                                        detailMessage.sender?.username
                                            ? `${detailMessage.sender?.username}`
                                            : detailMessage.sender_user_id
                                    }}
                                </div>
                                <div class="text-xs text-color-secondary mt-1">
                                    To: {{ detailMessage.recipient?.nama || detailMessage.recipient_user_id || 'Unknown recipient' }}
                                </div>
                            </div>
                        </div>
                        <div class="flex align-items-center gap-2 flex-wrap justify-content-start sm:justify-content-end">
                            <Tag
                                v-if="detailMessage.category"
                                :value="detailMessage.category"
                                :class="['text-xs fw-inbox-message-tag', categoryTagClass(detailMessage.category)]"
                            />
                            <time v-if="detailMessage.created_at" class="text-xs text-color-secondary white-space-nowrap" :datetime="detailMessage.created_at">
                                {{ formatDetailHeaderTime(detailMessage.created_at) }}
                            </time>
                        </div>
                    </div>
                </div>
                <div
                    v-if="isDetailBodyEmpty(detailMessage.body)"
                    class="text-color-secondary px-4 py-5 text-sm text-center"
                >
                    Pesan tidak memiliki konten.
                </div>
                <div
                    v-else
                    class="fw-inbox-detail-html text-color leading-relaxed px-4 py-4"
                    v-html="detailMessage.body"
                />
                <div v-if="detailAttachments.length > 0" class="px-4 pb-3">
                    <div class="fw-inbox-attachment-list border-1 surface-border border-round-lg">
                        <div
                            v-for="att in detailAttachments"
                            :key="'d-' + att.id"
                            class="flex align-items-center justify-content-between gap-2 px-3 py-2 border-bottom-1 surface-border last:border-bottom-none"
                        >
                            <div class="min-w-0">
                                <div class="text-sm text-color text-overflow-ellipsis overflow-hidden white-space-nowrap">
                                    {{ att.file_name }}
                                </div>
                                <div class="text-xs text-color-secondary mt-1">
                                    {{ formatBytes(att.file_size) }}
                                </div>
                            </div>
                            <Button
                                icon="pi pi-download"
                                text
                                rounded
                                size="small"
                                aria-label="Unduh lampiran"
                                @click="downloadAttachment(att)"
                            />
                        </div>
                    </div>
                </div>
                <div class="fw-inbox-detail-footer flex flex-column sm:flex-row sm:align-items-center justify-content-between gap-2 px-4 py-3 border-top-1 surface-border">
                    <div class="flex align-items-center gap-2 flex-wrap">
                        <Button label="Reply" icon="pi pi-reply" size="small" @click="replyFromDetail" />
                        <Button label="Forward" icon="pi pi-share-alt" size="small" outlined @click="forwardFromDetail" />
                    </div>
                    <div class="flex align-items-center gap-1 flex-wrap justify-content-start sm:justify-content-end">
                        <Button
                            v-if="(activeFolder === 'archive' || activeFolder === 'spam') && can('data_move')"
                            label="Kembalikan ke inbox"
                            icon="pi pi-replay"
                            size="small"
                            text
                            @click="moveRecipient({ id: detailMessage.id }, 'inbox')"
                        />
                        <template v-if="activeFolder === 'trash' && can('data_move')">
                            <Button
                                label="Pulihkan inbox"
                                icon="pi pi-inbox"
                                size="small"
                                text
                                @click="moveRecipient({ id: detailMessage.id }, 'inbox')"
                            />
                            <Button
                                label="Pulihkan terkirim"
                                icon="pi pi-send"
                                size="small"
                                text
                                @click="moveRecipient({ id: detailMessage.id }, 'restore_sent')"
                            />
                        </template>
                        <Button
                            v-if="activeFolder === 'inbox' && can('data_move')"
                            label="Arsip"
                            icon="pi pi-bookmark"
                            size="small"
                            text
                            @click="moveRecipient({ id: detailMessage.id }, 'archive')"
                        />
                        <Button
                            v-if="activeFolder === 'inbox' && can('data_move')"
                            label="Spam"
                            icon="pi pi-ban"
                            size="small"
                            text
                            severity="warn"
                            @click="moveRecipient({ id: detailMessage.id }, 'spam')"
                        />
                        <Button
                            v-if="(activeFolder === 'inbox' || activeFolder === 'sent') && can('data_move')"
                            label="Sampah"
                            icon="pi pi-trash"
                            size="small"
                            text
                            severity="danger"
                            @click="
                                activeFolder === 'inbox'
                                    ? moveRecipient({ id: detailMessage.id }, 'trash')
                                    : trashSent({ id: detailMessage.id })
                            "
                        />
                    </div>
                </div>
            </div>
        </Dialog>

        <Menu ref="rowMenuRef" :model="rowMenuItems" popup />
    </div>
</template>

<style scoped>
.module-fw-inbox-message {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    width: 100%;
    padding-bottom: env(safe-area-inset-bottom);
}

.module-fw-inbox-message--mobile-nav {
    padding-bottom: calc(4.25rem + env(safe-area-inset-bottom));
}

.module-fw-inbox-card :deep(.p-card-body) {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
}

.module-fw-inbox-card :deep(.p-card-content) {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
}


@media (min-width: 768px) {
    .module-fw-inbox-message {
        padding-bottom: 0;
    }

    .module-fw-inbox-message--mobile-nav {
        padding-bottom: 0;
    }
}

.fw-inbox-shell {
    min-height: min(78vh, 42rem);
}

.fw-inbox-sidebar {
    width: 15rem;
    min-width: 15rem;
}

.fw-inbox-brand-icon {
    width: 2.5rem;
    height: 2.5rem;
}

.fw-inbox-cta :deep(.p-button-label) {
    font-weight: 600;
}

.fw-inbox-section-label {
    letter-spacing: 0.04em;
}

.fw-inbox-nav-icon {
    width: 1.75rem;
    height: 1.75rem;
    border-radius: var(--p-border-radius-sm);
    color: var(--p-text-muted-color);
    background: transparent;
}

.fw-inbox-nav-btn--active .fw-inbox-nav-icon {
    color: var(--p-primary-color);
}

.fw-inbox-nav-btn {
    background: transparent;
    color: var(--p-text-muted-color);
}

.fw-inbox-nav-btn:hover {
    background: color-mix(in srgb, var(--p-content-background) 88%, var(--p-primary-color) 12%);
    color: var(--p-text-color);
}

.fw-inbox-nav-btn--active {
    background: color-mix(in srgb, var(--p-content-background) 92%, var(--p-primary-color) 8%);
    color: var(--p-primary-color);
    font-weight: 600;
    box-shadow: none;
}

.fw-inbox-nav-btn:focus-visible {
    outline: 2px solid var(--p-primary-color);
    outline-offset: 2px;
}

.fw-inbox-cat-btn {
    background: transparent;
}

.fw-inbox-cat-btn:hover {
    background: color-mix(in srgb, var(--p-content-background) 92%, var(--p-primary-color) 8%);
}

.fw-inbox-cat-btn--active {
    background: color-mix(in srgb, var(--p-content-background) 90%, var(--p-primary-color) 10%);
}

.fw-inbox-check {
    width: 14px;
    height: 14px;
    border: 1px solid var(--p-content-border-color);
    border-radius: 4px;
    accent-color: var(--p-primary-color);
}

.fw-inbox-topbar {
    backdrop-filter: blur(10px);
}

.fw-inbox-list-scroll {
    padding-bottom: 0.5rem;
}

.sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
}

/* DataTable mail — isi tinggi fleksibel + baris belum dibaca (Ultima-style) */
.fw-inbox-mail-table {
    flex: 1;
    min-height: 0;
}

.fw-inbox-mail-table :deep(.p-datatable-wrapper) {
    flex: 1;
    min-height: 0;
}

.fw-inbox-mail-table :deep(tr.fw-inbox-dt-row--unread > td) {
    background: color-mix(in srgb, var(--p-primary-color) 3%, var(--p-content-background));
}

.fw-inbox-avatar :deep(.p-avatar) {
    font-weight: 600;
    font-size: 0.78rem;
    width: 1.75rem;
    height: 1.75rem;
}

.fw-inbox-empty-icon {
    width: 3.5rem;
    height: 3.5rem;
}

/* Quill (PrimeVue Editor) — selaras tema & dark mode */
.fw-inbox-compose-editor :deep(.p-editor) {
    border-radius: var(--fw-radius, 0.5rem);
    overflow: hidden;
    border: 1px solid var(--p-content-border-color);
}

.fw-inbox-compose-editor :deep(.ql-toolbar.ql-snow) {
    border: none;
    border-bottom: 1px solid var(--p-content-border-color);
    background: var(--p-content-background);
}

.fw-inbox-compose-editor :deep(.ql-container.ql-snow) {
    border: none;
    font-family: inherit;
    font-size: var(--fw-font-size-md, 0.95rem);
}

.fw-inbox-compose-editor :deep(.ql-editor) {
    min-height: 220px;
    color: var(--p-text-color);
    background: var(--p-content-background);
}

.fw-inbox-compose-editor :deep(.ql-editor.ql-blank::before) {
    color: var(--p-text-muted-color);
    font-style: normal;
}

/* Isi pesan HTML (baca) — tipografi aman untuk keluaran Quill */
.fw-inbox-detail-html {
    min-height: 12rem;
    word-break: break-word;
}

.fw-inbox-detail-html :deep(p) {
    margin: 0 0 0.65em;
}

.fw-inbox-detail-html :deep(p:last-child) {
    margin-bottom: 0;
}

.fw-inbox-detail-html :deep(a) {
    color: var(--p-primary-color);
    text-decoration: underline;
}

.fw-inbox-detail-html :deep(ul),
.fw-inbox-detail-html :deep(ol) {
    margin: 0.5em 0;
    padding-left: 1.35em;
}

.fw-inbox-dialog {
    max-width: 52rem;
}

.fw-inbox-mobile-nav-scroll {
    scrollbar-width: thin;
    -webkit-overflow-scrolling: touch;
}

.fw-inbox-mobile-nav-item:focus-visible {
    outline: 2px solid var(--p-primary-color);
    outline-offset: 1px;
}

.fw-inbox-mobile-dot {
    position: absolute;
    top: -2px;
    right: -4px;
    width: 8px;
    height: 8px;
    min-width: 8px;
}

.max-w-30rem {
    max-width: 30rem;
}

.max-h-15rem {
    max-height: 15rem;
}

.fw-inbox-recipient-field {
    z-index: 2;
}

.fw-inbox-recipient-input {
    background: var(--p-content-background);
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
    cursor: text;
}

.fw-inbox-recipient-input--focus {
    border-color: color-mix(in srgb, var(--p-primary-color) 45%, var(--p-content-border-color));
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--p-primary-color) 18%, transparent);
}

.fw-inbox-recipient-native-input::placeholder {
    color: var(--p-text-muted-color);
}

.fw-inbox-recipient-dropdown {
    position: absolute;
    left: 0;
    right: 0;
    z-index: 6;
}

.fw-inbox-recipient-option:focus-visible {
    outline: 2px solid var(--p-primary-color);
    outline-offset: -2px;
}

.fw-inbox-recipient-chip :deep(.p-chip-label) {
    max-width: 14rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.fw-inbox-recipient-clear {
    align-self: center;
}

.fw-inbox-col-date {
    vertical-align: middle;
}

.fw-inbox-date-cell {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.1rem;
    line-height: 1.2;
    min-width: 0;
}

.fw-inbox-date-cell__date {
    font-size: var(--fw-font-size-xs);
    color: var(--p-text-muted-color);
    white-space: nowrap;
}

.fw-inbox-date-cell__time {
    font-size: calc(var(--fw-font-size-xs) - 1px);
    color: color-mix(in srgb, var(--p-text-muted-color) 88%, var(--p-text-color));
    white-space: nowrap;
    letter-spacing: 0.02em;
}

.fw-inbox-message-tag {
    border-radius: 999px;
    font-weight: 500;
    letter-spacing: 0.01em;
    border-width: 1px;
    border-style: solid;
}

.fw-inbox-message-tag :deep(.p-tag-label) {
    line-height: 1.35;
}

/* Tag kategori — latar pastel lembut, warna berbeda per kategori (dark/light aman) */
.fw-inbox-cat--keuangan {
    background: color-mix(in srgb, var(--p-emerald-500) 13%, var(--p-content-background));
    color: color-mix(in srgb, var(--p-emerald-600) 88%, var(--p-text-color));
    border-color: color-mix(in srgb, var(--p-emerald-500) 22%, transparent);
}

.fw-inbox-cat--sdm {
    background: color-mix(in srgb, var(--p-sky-500) 13%, var(--p-content-background));
    color: color-mix(in srgb, var(--p-sky-600) 88%, var(--p-text-color));
    border-color: color-mix(in srgb, var(--p-sky-500) 22%, transparent);
}

.fw-inbox-cat--operasional {
    background: color-mix(in srgb, var(--p-amber-500) 14%, var(--p-content-background));
    color: color-mix(in srgb, var(--p-amber-600) 90%, var(--p-text-color));
    border-color: color-mix(in srgb, var(--p-amber-500) 24%, transparent);
}

.fw-inbox-cat--ti {
    background: color-mix(in srgb, var(--p-violet-500) 13%, var(--p-content-background));
    color: color-mix(in srgb, var(--p-violet-600) 88%, var(--p-text-color));
    border-color: color-mix(in srgb, var(--p-violet-500) 22%, transparent);
}

.fw-inbox-cat--umum {
    background: color-mix(in srgb, var(--p-surface-500) 16%, var(--p-content-background));
    color: color-mix(in srgb, var(--p-text-muted-color) 92%, var(--p-text-color));
    border-color: color-mix(in srgb, var(--p-content-border-color) 70%, transparent);
}

.fw-inbox-cat--update {
    background: color-mix(in srgb, var(--p-blue-500) 13%, var(--p-content-background));
    color: color-mix(in srgb, var(--p-blue-600) 88%, var(--p-text-color));
    border-color: color-mix(in srgb, var(--p-blue-500) 22%, transparent);
}

.fw-inbox-cat--security {
    background: color-mix(in srgb, var(--p-rose-500) 12%, var(--p-content-background));
    color: color-mix(in srgb, var(--p-rose-600) 88%, var(--p-text-color));
    border-color: color-mix(in srgb, var(--p-rose-500) 20%, transparent);
}

.fw-inbox-cat--default,
.fw-inbox-cat--slot-a {
    background: color-mix(in srgb, var(--p-teal-500) 12%, var(--p-content-background));
    color: color-mix(in srgb, var(--p-teal-600) 88%, var(--p-text-color));
    border-color: color-mix(in srgb, var(--p-teal-500) 20%, transparent);
}

.fw-inbox-cat--slot-b {
    background: color-mix(in srgb, var(--p-indigo-500) 12%, var(--p-content-background));
    color: color-mix(in srgb, var(--p-indigo-600) 88%, var(--p-text-color));
    border-color: color-mix(in srgb, var(--p-indigo-500) 20%, transparent);
}

.fw-inbox-cat--slot-c {
    background: color-mix(in srgb, var(--p-orange-500) 13%, var(--p-content-background));
    color: color-mix(in srgb, var(--p-orange-600) 90%, var(--p-text-color));
    border-color: color-mix(in srgb, var(--p-orange-500) 22%, transparent);
}

.fw-inbox-cat--slot-d {
    background: color-mix(in srgb, var(--p-pink-500) 12%, var(--p-content-background));
    color: color-mix(in srgb, var(--p-pink-600) 88%, var(--p-text-color));
    border-color: color-mix(in srgb, var(--p-pink-500) 20%, transparent);
}

.fw-inbox-cat--slot-e {
    background: color-mix(in srgb, var(--p-lime-500) 13%, var(--p-content-background));
    color: color-mix(in srgb, var(--p-lime-600) 88%, var(--p-text-color));
    border-color: color-mix(in srgb, var(--p-lime-500) 20%, transparent);
}

.fw-inbox-detail-view {
    border: 1px solid var(--p-content-border-color);
    border-radius: var(--p-border-radius-xl);
    overflow: hidden;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.05);
}

.fw-inbox-detail-head {
    background: color-mix(in srgb, var(--p-content-background) 97%, var(--p-primary-color) 3%);
}

.fw-inbox-detail-footer {
    background: color-mix(in srgb, var(--p-content-background) 98%, var(--p-primary-color) 2%);
}

.fw-inbox-detail-dialog :deep(.p-dialog-content) {
    padding: 0.85rem;
}

@media (max-width: 640px) {
    .fw-inbox-detail-dialog :deep(.p-dialog-content) {
        padding: 0.5rem;
    }
}

/* Item hapus pada menu konteks baris */
:deep(.fw-inbox-row-menu-danger .p-menuitem-link) {
    color: var(--p-red-500, #ef4444);
}

:deep(.fw-inbox-row-menu-danger .p-menuitem-icon) {
    color: var(--p-red-500, #ef4444);
}
</style>
