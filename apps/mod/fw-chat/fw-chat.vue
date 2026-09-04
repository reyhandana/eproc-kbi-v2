<script setup>
/**
 * Obrolan internal — DM antar pengguna & grup mandiri.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { EMOJI_CATEGORIES } from './fw-chat-emojis.js';
import './fw-chat.css';
import { formatTimeAgo, parseUtcDate } from '@/utils/formatters.js';
import { resolveStorageUrlForBrowser } from '@/utils/storagePublicPath.js';
import { useApi } from '@/composables/useApi';
import { useFwRealtime } from '@/composables/useFwRealtime';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useAuthStore } from '@/stores/auth';
import { useFwChatTypingStore } from '@/stores/fwChatTyping';
import { useModulesStore } from '@/stores/modules';
import Avatar from 'primevue/avatar';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Dialog from 'primevue/dialog';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import Popover from 'primevue/popover';
import ProgressSpinner from 'primevue/progressspinner';
import ScrollPanel from 'primevue/scrollpanel';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';

const props = defineProps({
    /** Payload dari openModule (mis. klik notifikasi header). */
    payload: { type: Object, default: null },
});

const MODULE_ID = 'fw-chat';
const PIN_STORAGE_KEY = 'fw-chat-pinned-conversations';
/** Polling cadangan bila realtime mati (ms) — bukan jalur utama. */
const FALLBACK_POLL_MS = 120_000;
/** Debounce kirim sinyal mengetik ke server (ms). */
const TYPING_SEND_DEBOUNCE_MS = 400;
/** Auto-stop kirim mengetik setelah idle di komposer (ms). */
const TYPING_IDLE_STOP_MS = 2800;
/** Interval heartbeat presence modul aktif (ms). */
const PRESENCE_HEARTBEAT_MS = 30_000;
/** Ukuran maksimum satu lampiran (25 MB) — selaras backend. */
const ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;
/** Maksimum lampiran per pesan. */
const ATTACHMENT_MAX_COUNT = 10;
/** Breakpoint layout sempit (sidebar / thread bergantian). */
const NARROW_LAYOUT_PX = 768;
/** Batas usia pesan (ms) sebelum tampil timeAgo, bukan jam lokal. */
const CHAT_TIME_AGO_THRESHOLD_MS = 30 * 60 * 1000;
/** Interval refresh label timeAgo (ms). */
const CHAT_TIME_TICK_MS = 60_000;

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { on: onRealtime } = useFwRealtime();
/** vue3-toastify via @/composables/useToast — bukan PrimeVue ToastService (`toast.add`). */
const toast = useToast();
const swal = useSwal();
const auth = useAuthStore();
const modulesStore = useModulesStore();
const chatTypingStore = useFwChatTypingStore();

const myUserId = computed(() => auth.user?.user_id ?? '');
/** Kunci localStorage pin percakapan per pengguna login. */
const pinStorageKey = computed(() => {
    const uid = myUserId.value;
    return uid ? `${PIN_STORAGE_KEY}-${uid}` : PIN_STORAGE_KEY;
});

/** Body request dispatcher modul chat. */
function chatPayload(extra = {}) {
    return { ...extra };
}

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

/** Format ukuran byte untuk label lampiran. */
function formatBytes(bytes) {
    const n = Number(bytes ?? 0);
    if (!Number.isFinite(n) || n <= 0) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;

    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** MIME gambar untuk pratinjau inline. */
function isImageMime(mime) {
    return String(mime ?? '').toLowerCase().startsWith('image/');
}

/**
 * Cache blob URL preview lampiran gambar chat — sengaja TIDAK memakai `att.url`
 * (`/storage/…`) karena path itu dilayani publik tanpa RBAC/kepesertaan. Preview
 * diambil lewat action `attachment.download` (sama dengan tombol unduh) yang
 * memvalidasi peserta percakapan di server.
 */
const attachmentPreviewUrls = reactive({});
/** ID lampiran yang sudah/​sedang diminta preview-nya — hindari fetch duplikat. */
const attachmentPreviewRequested = new Set();

/** URL blob preview dari cache (kosong bila belum siap/gagal). */
function attachmentPreviewUrl(att) {
    return attachmentPreviewUrls[att?.id] ?? '';
}

/** Muat konten lampiran gambar via action RBAC `attachment.download`, simpan sebagai blob URL lokal. */
async function loadAttachmentPreview(att) {
    const id = Number(att?.id ?? 0);
    if (!id || attachmentPreviewRequested.has(id) || !isImageMime(att?.mime) || !can('attachment_download')) return;
    attachmentPreviewRequested.add(id);
    try {
        const res = await module(MODULE_ID, 'attachment', 'download', chatPayload({ id }));
        const file = res.result ?? res;
        const b64 = String(file.file_content ?? '');
        const mime = String(file.mime_type ?? att.mime ?? 'application/octet-stream');
        const bytes = atob(b64);
        const arr = new Uint8Array(bytes.length);
        for (let i = 0; i < bytes.length; i += 1) arr[i] = bytes.charCodeAt(i);
        const blob = new Blob([arr], { type: mime });
        attachmentPreviewUrls[id] = URL.createObjectURL(blob);
    } catch {
        attachmentPreviewRequested.delete(id);
    }
}

/** Antre preview untuk semua lampiran gambar pada satu pesan. */
function queueAttachmentPreviews(msg) {
    const atts = Array.isArray(msg?.attachments) ? msg.attachments : [];
    for (const att of atts) {
        void loadAttachmentPreview(att);
    }
}

/** Lepas seluruh blob URL preview lampiran — cegah memory leak saat ganti percakapan/unmount. */
function revokeAttachmentPreviews() {
    for (const url of Object.values(attachmentPreviewUrls)) {
        try {
            URL.revokeObjectURL(url);
        } catch {
            /* abaikan */
        }
    }
    for (const key of Object.keys(attachmentPreviewUrls)) delete attachmentPreviewUrls[key];
    attachmentPreviewRequested.clear();
}

/** Ringkasan pratinjau pesan untuk sidebar. */
function messagePreviewText(msg) {
    const body = String(msg?.body ?? '').trim();
    const atts = Array.isArray(msg?.attachments) ? msg.attachments : [];
    if (body !== '') return body;
    if (atts.length === 1) return `📎 ${atts[0].original_name ?? 'lampiran'}`;
    if (atts.length > 1) return `📎 ${atts.length} lampiran`;

    return '—';
}

/** Tambah file ke antrean lampiran komposer. */
async function addPendingFiles(files) {
    if (!files.length || !selectedId.value || !can('data_insert')) return;

    for (const file of files) {
        if (pendingAttachments.value.length >= ATTACHMENT_MAX_COUNT) {
            toast.warning(`Maksimum ${ATTACHMENT_MAX_COUNT} lampiran per pesan.`);
            break;
        }
        if (file.size > ATTACHMENT_MAX_BYTES) {
            toast.warning(`"${file.name}" melebihi 25 MB.`);
            continue;
        }
        const b64 = await readFileAsBase64(file);
        const mimeType = file.type || 'application/octet-stream';
        pendingAttachments.value = [
            ...pendingAttachments.value,
            {
                key: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`,
                file_name: file.name,
                mime_type: mimeType,
                file_content: b64,
                size_bytes: file.size,
                preview_url: isImageMime(mimeType) ? URL.createObjectURL(file) : '',
            },
        ];
    }
}

/** Buka file picker lampiran komposer. */
function openAttachmentPicker() {
    if (!selectedId.value || !can('data_insert')) return;
    fileInputRef.value?.click?.();
}

/** Tambah file terpilih ke antrean lampiran sebelum kirim. */
async function onAttachmentInputChange(ev) {
    const files = Array.from(ev?.target?.files ?? []);
    if (!files.length) return;

    try {
        await addPendingFiles(files);
    } catch (e) {
        toast.error(e.message ?? String(e));
    } finally {
        if (ev?.target) ev.target.value = '';
    }
}

/** Lepas blob URL pratinjau lampiran komposer yang belum terkirim. */
function revokePendingAttachmentPreviews(list = pendingAttachments.value) {
    for (const att of list) {
        if (!att?.preview_url) continue;
        try {
            URL.revokeObjectURL(att.preview_url);
        } catch {
            /* abaikan */
        }
    }
}

/** Kosongkan antrean lampiran komposer beserta pratinjau lokal. */
function clearPendingAttachments() {
    revokePendingAttachmentPreviews();
    pendingAttachments.value = [];
}

/** Hapus lampiran dari antrean sebelum kirim. */
function removePendingAttachment(key) {
    const removed = pendingAttachments.value.filter((a) => a.key === key);
    revokePendingAttachmentPreviews(removed);
    pendingAttachments.value = pendingAttachments.value.filter((a) => a.key !== key);
}

/** Sisipkan emoji ke posisi kursor komposer. */
function insertEmoji(emoji) {
    draft.value = `${draft.value}${emoji}`;
    onComposerInput();
    focusComposer();
}

/** Toggle popover emoji di tombol hati. */
function toggleEmojiPopover(event) {
    emojiPopoverRef.value?.toggle?.(event);
}

/** Unduh lampiran via API (base64) ke browser. */
async function downloadAttachment(att) {
    if (!can('attachment_download')) return;
    try {
        const res = await module(
            MODULE_ID,
            'attachment',
            'download',
            chatPayload({ id: att.id }),
        );
        const file = res.result ?? res;
        const b64 = String(file.file_content ?? '');
        const mime = String(file.mime_type ?? 'application/octet-stream');
        const name = String(file.file_name ?? att.original_name ?? 'attachment.bin');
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
        toast.error(e.message ?? String(e));
    }
}

/** Ikon PrimeIcons untuk jenis lampiran non-gambar. */
function attachmentIcon(att) {
    const mime = String(att?.mime ?? att?.mime_type ?? '').toLowerCase();
    const name = String(att?.original_name ?? '').toLowerCase();
    if (mime.startsWith('image/')) return 'pi pi-image';
    if (mime.includes('pdf') || name.endsWith('.pdf')) return 'pi pi-file-pdf';
    if (mime.includes('spreadsheet') || name.endsWith('.xlsx') || name.endsWith('.xls')) return 'pi pi-file-excel';
    if (mime.includes('word') || name.endsWith('.docx') || name.endsWith('.doc')) return 'pi pi-file-word';
    if (mime.includes('zip') || name.endsWith('.zip') || name.endsWith('.rar')) return 'pi pi-file';

    return 'pi pi-paperclip';
}

/** URL avatar untuk PrimeVue Avatar (storage / URL absolut). */
function avatarDisplayUrl(raw) {
    return resolveStorageUrlForBrowser(raw) || '';
}

/** Inisial 1–2 huruf dari judul (kata pertama + kedua bila ada). */
function initialsFromTitle(title) {
    const parts = String(title ?? '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (parts.length >= 2) {
        return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
    }
    const t = String(title ?? '').trim();
    return (t.slice(0, 2) || 'GR').toUpperCase();
}

/** Props Avatar: image XOR label (selaras PrimeVue — hindari keduanya null). */
function buildAvatarProps(imageRaw, labelSource) {
    const image = avatarDisplayUrl(imageRaw) || undefined;
    const label = image
        ? undefined
        : initialsFromTitle(labelSource);

    return { image, label };
}

/** Avatar percakapan — grup: foto atau ikon/inisial berwarna. */
function convAvatarProps(c) {
    if (!c) {
        return { label: '?', class: 'fw-chat-conv-avatar' };
    }

    const title = c.title || c.peer?.nama || c.peer?.username || 'Percakapan';
    const isGroup = c.kind === 'group';
    const imageRaw = isGroup ? c.avatar ?? null : c.peer?.avatar ?? null;
    const image = avatarDisplayUrl(imageRaw) || undefined;
    const baseClass = `fw-chat-conv-avatar${isGroup ? ' fw-chat-conv-avatar--group' : ''}`;

    if (image) {
        return { image, class: baseClass };
    }

    if (isGroup) {
        return {
            icon: 'pi pi-users',
            class: baseClass,
            'aria-label': title,
        };
    }

    return { ...buildAvatarProps(null, title), class: baseClass };
}

function senderAvatarProps(sender) {
    const labelSource = sender?.nama || sender?.username || '?';

    return buildAvatarProps(sender?.avatar, labelSource);
}

/** Avatar pesan keluar: sender API atau profil login saat ini. */
function outgoingAvatarProps(msg) {
    if (msg?.sender?.avatar || msg?.sender?.nama || msg?.sender?.username) {
        return senderAvatarProps(msg.sender);
    }
    const u = auth.user;
    return buildAvatarProps(u?.avatar, u?.nama || u?.username || '?');
}

function userListAvatarProps(u) {
    return buildAvatarProps(u?.avatar, u?.nama || u?.username || '?');
}

const loadingList = ref(false);
const loadingMessages = ref(false);
const sending = ref(false);
const listError = ref('');

const conversations = ref([]);
const convPage = ref(1);
const convLimit = ref(30);
const convTotal = ref(0);
const listKeyword = ref('');
const listTab = ref('all');

const selectedId = ref(null);
/** Baris percakapan terpilih — cadangan bila belum ada di daftar (payload / realtime). */
const selectedConversation = ref(null);
const messages = ref([]);
const nextBeforeId = ref(null);
const draft = ref('');
/** Lampiran yang menunggu dikirim bersama pesan berikutnya. */
const pendingAttachments = ref([]);
/** Ref input file tersembunyi untuk picker lampiran. */
const fileInputRef = ref(null);
/** Ref textarea komposer pesan. */
const composerRef = ref(null);
/** Pesan yang sedang dibalas (seperti WhatsApp). */
const replyTarget = ref(null);
/** Daftar kandidat @mention untuk percakapan aktif. */
const mentionCandidates = ref([]);
/** Popover daftar @mention terbuka. */
const showMentionPicker = ref(false);
/** Filter teks setelah @ untuk mencari anggota. */
const mentionQuery = ref('');
/** Indeks baris @mention yang disorot keyboard. */
const mentionHighlightIndex = ref(0);
/** Ref popover picker emoji. */
const emojiPopoverRef = ref(null);
/** Ref menu popup aksi pesan (balas, teruskan, bintang, unduh). */
const msgMenuRef = ref(null);
/** Pesan yang sedang dibuka menu aksinya. */
const msgMenuTarget = ref(null);
/** Dialog pilih tujuan forward. */
const showForwardDialog = ref(false);
/** Pesan sumber yang akan diteruskan. */
const forwardSourceMessage = ref(null);
/** ID percakapan tujuan forward. */
const forwardTargetId = ref(null);
/** Flag submit forward ke API. */
const forwardSubmitting = ref(false);
/** Kategori emoji aktif di picker. */
const activeEmojiCategory = ref(EMOJI_CATEGORIES[0]?.id ?? 'smileys');

/** Emoji untuk kategori yang sedang dipilih. */
const activeEmojiList = computed(() => {
    const cat = EMOJI_CATEGORIES.find((c) => c.id === activeEmojiCategory.value);
    return cat?.emojis ?? EMOJI_CATEGORIES[0]?.emojis ?? [];
});

/** Boleh kirim jika ada teks atau lampiran. */
const canSendMessage = computed(
    () => Boolean(draft.value.trim() || pendingAttachments.value.length > 0),
);

/** Opsi @mention yang difilter dari draft (termasuk @all di grup). */
const filteredMentionOptions = computed(() => {
    const q = mentionQuery.value.trim().toLowerCase();
    const people = mentionCandidates.value.filter(
        (c) => String(c.user_id ?? '') !== String(myUserId.value),
    );
    let list = people;
    if (q !== '') {
        list = people.filter((c) => {
            const username = String(c.username ?? '').toLowerCase();
            const nama = String(c.nama ?? '').toLowerCase();
            return username.includes(q) || nama.includes(q);
        });
    }
    const out = [];
    if (isActiveGroupConv.value && (q === '' || 'all'.includes(q) || 'semua'.includes(q))) {
        out.push({ type: 'all', user_id: '', username: 'all', nama: 'Semua anggota' });
    }
    for (const p of list) {
        out.push({ type: 'user', ...p });
    }
    return out;
});

/** Ekstrak mention dari teks @username / @all sebelum kirim ke API. */
function extractMentionsFromDraft(body) {
    const mentionUserIds = [];
    let mentionAll = false;
    const usernameMap = new Map();
    for (const c of mentionCandidates.value) {
        const un = String(c.username ?? '').trim().toLowerCase();
        if (un !== '') {
            usernameMap.set(un, String(c.user_id ?? ''));
        }
    }
    const re = /@(\w+)/g;
    let match = re.exec(body);
    while (match !== null) {
        const token = String(match[1] ?? '').toLowerCase();
        if (token === 'all' && isActiveGroupConv.value) {
            mentionAll = true;
        } else {
            const uid = usernameMap.get(token);
            if (uid && uid !== String(myUserId.value) && !mentionUserIds.includes(uid)) {
                mentionUserIds.push(uid);
            }
        }
        match = re.exec(body);
    }
    return { mention_user_ids: mentionUserIds, mention_all: mentionAll };
}

/** Pecah body pesan jadi segmen teks biasa vs @mention untuk render. */
function formatMessageSegments(body) {
    const text = String(body ?? '');
    if (text === '') {
        return [];
    }
    const segments = [];
    const re = /(@\w+)/g;
    let last = 0;
    let match = re.exec(text);
    while (match !== null) {
        if (match.index > last) {
            segments.push({ type: 'text', text: text.slice(last, match.index) });
        }
        segments.push({ type: 'mention', text: match[1] });
        last = match.index + match[1].length;
        match = re.exec(text);
    }
    if (last < text.length) {
        segments.push({ type: 'text', text: text.slice(last) });
    }
    return segments.length > 0 ? segments : [{ type: 'text', text }];
}

/** Teks ringkas kutipan balasan di bubble / bar komposer. */
function replyQuoteText(reply) {
    if (!reply) {
        return '';
    }
    if (reply.deleted) {
        return 'Pesan dihapus';
    }
    const body = String(reply.body ?? '').trim();
    if (body !== '') {
        return body.length > 120 ? `${body.slice(0, 119)}…` : body;
    }
    return '📎 Lampiran';
}

/** Nama pengirim untuk kutipan balasan. */
function replyQuoteSenderName(reply) {
    if (!reply) {
        return '';
    }
    return reply.sender?.nama || reply.sender?.username || reply.sender_user_id || 'Pengguna';
}

/** Mulai balas pesan — tampilkan bar di komposer. */
function startReply(msg) {
    if (!msg?.id || !can('data_insert')) {
        return;
    }
    replyTarget.value = msg;
    focusComposer();
}

/** Batalkan mode balas. */
function cancelReply() {
    replyTarget.value = null;
}

/** Muat daftar anggota untuk picker @mention. */
async function refreshMentionCandidates() {
    if (!selectedId.value) {
        mentionCandidates.value = [];
        return;
    }
    if (isActiveGroupConv.value && can('data_participants')) {
        try {
            const res = await module(
                MODULE_ID,
                'data',
                'participants',
                chatPayload({ conversation_id: selectedId.value }),
            );
            mentionCandidates.value = unwrapList(res.result ?? res);
        } catch {
            mentionCandidates.value = [];
        }
        return;
    }
    if (activeConv.value?.kind === 'direct' && activeConv.value?.peer?.user_id) {
        mentionCandidates.value = [activeConv.value.peer];
        return;
    }
    mentionCandidates.value = [];
}

/** Deteksi @ di komposer untuk membuka picker mention. */
function detectMentionTrigger() {
    const text = draft.value;
    const ta = composerRef.value?.$el?.querySelector?.('textarea');
    const pos = typeof ta?.selectionStart === 'number' ? ta.selectionStart : text.length;
    const before = text.slice(0, pos);
    const atMatch = before.match(/@([\w]*)$/);
    if (atMatch) {
        mentionQuery.value = atMatch[1] ?? '';
        showMentionPicker.value = filteredMentionOptions.value.length > 0;
        mentionHighlightIndex.value = 0;
        return;
    }
    showMentionPicker.value = false;
    mentionQuery.value = '';
    mentionHighlightIndex.value = 0;
}

/** Sisipkan @username atau @all ke draft menggantikan token @ parsial. */
function insertMentionOption(option) {
    if (!option) {
        return;
    }
    const text = draft.value;
    const ta = composerRef.value?.$el?.querySelector?.('textarea');
    const pos = typeof ta?.selectionStart === 'number' ? ta.selectionStart : text.length;
    const before = text.slice(0, pos);
    const after = text.slice(pos);
    const atMatch = before.match(/@([\w]*)$/);
    if (!atMatch) {
        return;
    }
    const prefix = before.slice(0, before.length - atMatch[0].length);
    const token = option.type === 'all' ? '@all ' : `@${option.username} `;
    draft.value = `${prefix}${token}${after}`;
    showMentionPicker.value = false;
    mentionQuery.value = '';
    mentionHighlightIndex.value = 0;
    onComposerInput();
    focusComposer();
}

/** Pratinjau pesan induk untuk kutipan balasan (dari API atau cache lokal). */
function resolveMessageReply(item) {
    if (item?.reply_to) {
        return item.reply_to;
    }
    const rid = Number(item?.reply_to_message_id ?? 0);
    if (!rid) {
        return null;
    }
    const parent = messages.value.find((m) => Number(m.id) === rid);
    if (!parent) {
        return {
            id: rid,
            body: 'Pesan lama',
            sender: { nama: 'Pengguna', username: '' },
        };
    }
    return {
        id: parent.id,
        sender_user_id: parent.sender_user_id,
        body: String(parent.body ?? '').trim() || '📎 Lampiran',
        sender: parent.sender,
    };
}

/** Scroll thread ke pesan tertentu (klik kutipan balasan). */
function scrollToMessage(messageId) {
    const id = Number(messageId ?? 0);
    if (!id) {
        return;
    }
    void nextTick(() => {
        const root = getMessagesScrollEl();
        const el = root?.querySelector?.(`[data-message-id="${id}"]`);
        if (el && typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    });
}

/** Judul baris percakapan untuk dialog forward. */
function conversationRowTitle(c) {
    if (!c) {
        return 'Percakapan';
    }
    if (c.title) {
        return c.title;
    }
    if (c.kind === 'direct') {
        return c.peer?.nama || c.peer?.username || 'Obrolan langsung';
    }

    return c.subtitle || 'Grup chat';
}

/** Percakapan lain (selain aktif) sebagai tujuan forward. */
const forwardConversationChoices = computed(() =>
    conversations.value
        .filter((c) => Number(c.conversation_id) !== Number(selectedId.value))
        .map((c) => ({
            ...c,
            _label: conversationRowTitle(c),
        })),
);

/** Item menu caret pada bubble pesan. */
const msgActionMenuItems = computed(() => {
    const msg = msgMenuTarget.value;
    if (!msg) {
        return [];
    }
    const items = [];
    if (can('data_insert')) {
        items.push({
            label: 'Balas',
            icon: 'pi pi-reply',
            command: () => startReply(msg),
        });
    }
    if (can('data_forward')) {
        items.push({
            label: 'Teruskan',
            icon: 'pi pi-share-alt',
            command: () => openForwardDialog(msg),
        });
    }
    if (can('data_star')) {
        items.push({
            label: msg.starred ? 'Hapus bintang' : 'Bintang',
            icon: msg.starred ? 'pi pi-star-fill' : 'pi pi-star',
            command: () => toggleMessageStar(msg),
        });
    }
    const atts = Array.isArray(msg.attachments) ? msg.attachments : [];
    if (atts.length > 0 && can('attachment_download')) {
        if (atts.length === 1) {
            items.push({
                label: 'Unduh lampiran',
                icon: 'pi pi-download',
                command: () => downloadAttachment(atts[0]),
            });
        } else {
            items.push({
                label: 'Unduh lampiran',
                icon: 'pi pi-download',
                items: atts.map((att) => ({
                    label: att.original_name || 'file',
                    icon: 'pi pi-download',
                    command: () => downloadAttachment(att),
                })),
            });
        }
    }
    return items;
});

/** Buka menu caret aksi pesan di pojok kanan bubble. */
function openMessageActionMenu(event, msg) {
    msgMenuTarget.value = msg;
    msgMenuRef.value?.toggle?.(event);
}

/** Toggle bintang pesan untuk user login. */
async function toggleMessageStar(msg) {
    if (!msg?.id || !can('data_star')) {
        return;
    }
    const starred = !msg.starred;
    try {
        await module(
            MODULE_ID,
            'data',
            'star',
            chatPayload({ message_id: msg.id, starred }),
        );
        messages.value = messages.value.map((m) =>
            (Number(m.id) === Number(msg.id) ? { ...m, starred } : m),
        );
        toast.success(starred ? 'Pesan dibintangi' : 'Bintang dihapus');
    } catch (e) {
        toast.error(e.message ?? String(e));
    }
}

/** Buka dialog pilih percakapan tujuan forward. */
function openForwardDialog(msg) {
    if (!msg?.id || !can('data_forward')) {
        return;
    }
    forwardSourceMessage.value = msg;
    forwardTargetId.value = null;
    showForwardDialog.value = true;
}

/** Kirim forward ke percakapan yang dipilih. */
async function submitForwardMessage() {
    if (!forwardSourceMessage.value?.id || !forwardTargetId.value || !can('data_forward')) {
        return;
    }
    forwardSubmitting.value = true;
    try {
        const res = await module(
            MODULE_ID,
            'data',
            'forward',
            chatPayload({
                message_id: forwardSourceMessage.value.id,
                conversation_id: forwardTargetId.value,
            }),
        );
        const wrap = res.result ?? res;
        const targetId = Number(wrap.conversation_id ?? forwardTargetId.value);
        showForwardDialog.value = false;
        toast.success('Pesan diteruskan');
        if (Number(selectedId.value) === targetId && wrap.message) {
            appendMessageIfNew(wrap.message);
            await nextTick();
            scrollMessagesBottom();
        }
        await loadConversations();
    } catch (e) {
        toast.error(e.message ?? String(e));
    } finally {
        forwardSubmitting.value = false;
    }
}

const messagesScrollRef = ref(null);

const showDmDialog = ref(false);
const dmKeyword = ref('');
const dmLoading = ref(false);
const dmResults = ref([]);

const showCreateGroupDialog = ref(false);
const createGroupName = ref('');
const createGroupDescription = ref('');
const createGroupMemberKeyword = ref('');
const createGroupMemberLoading = ref(false);
const createGroupMemberResults = ref([]);
/** user_id anggota awal yang dipilih (selain pengguna login). */
const createGroupSelectedIds = ref([]);
const createGroupSubmitting = ref(false);

const pendingInvites = ref([]);
const invitesLoading = ref(false);
const showInvitesPanel = ref(false);

const showGroupInfoDialog = ref(false);
const groupParticipants = ref([]);
const groupParticipantsLoading = ref(false);
const groupInviteKeyword = ref('');
const groupInviteLoading = ref(false);
const groupInviteResults = ref([]);
/** Form edit profil grup (nama, deskripsi, avatar). */
const groupForm = reactive({ name: '', description: '' });
/** Pratinjau URL avatar (blob atau storage) di dialog grup. */
const groupAvatarPreviewUrl = ref('');
/** Unggahan avatar tertunda sampai tombol Simpan. */
const groupAvatarPending = ref(null);
/** Tandai hapus avatar saat simpan. */
const groupAvatarRemove = ref(false);
const groupInfoSaving = ref(false);
/** Blob URL sementara untuk pratinjau avatar — dibersihkan saat tutup dialog. */
let groupAvatarBlobUrl = null;

const pinnedIds = ref([]);
/** Layout sempit: tampilkan daftar percakapan (bukan thread). */
const showMobileList = ref(true);
/** Layar sempit (< 768px) — sidebar & thread bergantian. */
const isNarrowLayout = ref(false);
/** Tombol scroll ke bawah thread. */
const showScrollBottomBtn = ref(false);
/** Drag file di atas komposer aktif. */
const composerDragOver = ref(false);
/** Pointer baca peserta lain — user_id → last_read_message_id. */
const peerReadMap = ref({});
/** Pointer terkirim (ack) peserta lain — user_id → last_ack_message_id. */
const peerAckMap = ref({});
/** ID pesan saya yang menunggu ack terkirim dari semua penerima. */
const pendingDeliveryIds = ref(new Set());
/** Tick reaktif agar label timeAgo diperbarui tanpa reload. */
const nowTick = ref(Date.now());
/** Timer periodik refresh timeAgo. */
let chatTimeTickTimer = null;

/** Realtime FW aktif dari boot auth. */
const realtimeEnabled = computed(() => auth.realtime?.enabled === true);

/** Tab fw-chat sedang aktif di shell (termasuk mode keep-alive). */
const isChatModuleFocused = computed(() => {
    const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
    return tab?.module_id === MODULE_ID;
});

let pollTimer = null;
let dmSearchTimer = null;
/** Debounce pencarian daftar percakapan. */
let listSearchTimer = null;
/** Elemen scroll thread + handler detach. */
let messagesScrollEl = null;
let messagesScrollHandler = null;
/** Unsubscribe listener chat.message.new. */
let offRealtimeMessage = null;
/** Unsubscribe listener chat.conversation.updated. */
let offRealtimeConversation = null;
/** Unsubscribe listener chat.message.read. */
let offRealtimeRead = null;
/** Unsubscribe listener chat.message.ack. */
let offRealtimeAck = null;
/** Timer debounce emit mengetik. */
let typingSendTimer = null;
/** Timer auto-stop mengetik saat idle. */
let typingStopTimer = null;
/** Timer pulse typing berkala selama masih mengetik. */
let typingPulseTimer = null;
/** Tunda stop typing saat blur (agar klik Kirim tidak memotong sinyal). */
let typingBlurTimer = null;
/** Unsubscribe listener chat.group.invite. */
let offRealtimeGroupInvite = null;
/** Unsubscribe listener chat.participant.joined. */
let offRealtimeParticipantJoined = null;
/** Unsubscribe listener chat.participant.left. */
let offRealtimeParticipantLeft = null;
/** Unsubscribe listener chat.group.updated. */
let offRealtimeGroupUpdated = null;
/** Timer debounce pencarian anggota buat grup. */
let createGroupSearchTimer = null;
/** Timer debounce undang dari info grup. */
let groupInviteSearchTimer = null;
/** Timer heartbeat presence modul chat terbuka. */
let presenceTimer = null;

/** Pengguna lain yang sedang mengetik di percakapan yang sedang dibuka. */
const typingUsers = computed(() =>
    selectedId.value ? chatTypingStore.usersFor(selectedId.value) : [],
);

/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

function loadPinsFromStorage() {
    try {
        const raw = localStorage.getItem(pinStorageKey.value);
        if (!raw) {
            pinnedIds.value = [];
            return;
        }
        const parsed = JSON.parse(raw);
        pinnedIds.value = Array.isArray(parsed) ? parsed.map(Number).filter((n) => Number.isFinite(n)) : [];
    } catch {
        pinnedIds.value = [];
    }
}

function savePinsToStorage() {
    try {
        localStorage.setItem(pinStorageKey.value, JSON.stringify(pinnedIds.value));
    } catch {
        /* abaikan */
    }
}

function togglePin(convId, ev) {
    ev?.stopPropagation?.();
    const id = Number(convId);
    const i = pinnedIds.value.indexOf(id);
    if (i >= 0) {
        pinnedIds.value = pinnedIds.value.filter((x) => x !== id);
    } else {
        pinnedIds.value = [...pinnedIds.value, id];
    }
    savePinsToStorage();
}

function isPinned(convId) {
    return pinnedIds.value.includes(Number(convId));
}

function parseList(res) {
    const data = res.result ?? {};
    const rows = Array.isArray(data) ? data : data.result ?? data.data ?? [];
    return {
        rows,
        total: res.total ?? data.total ?? rows.length,
    };
}

const filteredConversations = computed(() => {
    let list = conversations.value ?? [];
    if (listTab.value === 'group') {
        list = list.filter((c) => c.kind === 'group');
    } else if (listTab.value === 'unread') {
        list = list.filter((c) => c.unread);
    }
    return list;
});

/** Jumlah percakapan belum dibaca untuk badge tab. */
const unreadTabCount = computed(() => conversations.value.filter((c) => c.unread).length);

/** Sidebar tersembunyi di layar sempit saat thread dibuka. */
const sidebarHiddenOnMobile = computed(
    () => isNarrowLayout.value && selectedId.value && !showMobileList.value,
);

const pinnedConversations = computed(() => {
    const order = pinnedIds.value;
    const map = new Map(filteredConversations.value.map((c) => [c.conversation_id, c]));
    const pinned = [];
    for (const id of order) {
        const row = map.get(id);
        if (row) {
            pinned.push(row);
        }
    }
    return pinned;
});

const unpinnedConversations = computed(() => {
    const set = new Set(pinnedIds.value);
    return filteredConversations.value.filter((c) => !set.has(c.conversation_id));
});

/** Strip avatar "Online" — lebih banyak saat "Lihat semua" aktif. */
const onlineExpanded = ref(false);
const previewStrip = computed(() => {
    const limit = onlineExpanded.value ? 16 : 8;
    return filteredConversations.value.slice(0, limit);
});
/** Anchor daftar percakapan untuk scroll dari "Lihat semua". */
const messageListAnchorRef = ref(null);

/** Nama singkat di bawah avatar strip Online. */
function truncateOnlineName(title) {
    const t = String(title ?? '').trim() || '—';
    return t.length > 10 ? `${t.slice(0, 9)}…` : t;
}

/** Buka daftar lengkap: tab Semua + scroll ke daftar pesan. */
function onSeeAllOnline() {
    onlineExpanded.value = !onlineExpanded.value;
    listTab.value = 'all';
    nextTick(() => {
        messageListAnchorRef.value?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    });
}

/** Ambil conversation_id dari payload modul (notifikasi / deep link). */
function resolvePayloadConversationId(payload) {
    if (!payload || typeof payload !== 'object') {
        return 0;
    }
    let meta = payload.meta;
    if (typeof meta === 'string' && meta.trim() !== '') {
        try {
            meta = JSON.parse(meta);
        } catch {
            meta = null;
        }
    }
    if (meta && typeof meta === 'object' && meta.conversation_id != null) {
        const fromMeta = Number(meta.conversation_id);
        if (Number.isFinite(fromMeta) && fromMeta > 0) {
            return fromMeta;
        }
    }
    if (String(payload.entity_type ?? '') === 'conversation') {
        const entityId = Number(payload.entity_id);
        if (Number.isFinite(entityId) && entityId > 0) {
            return entityId;
        }
    }
    const raw = Number(payload.conversation_id ?? payload.entity_id ?? 0);
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

/** Buka percakapan dari payload notifikasi / deep link. */
function tryOpenConversationFromPayload() {
    const convId = resolvePayloadConversationId(props.payload);
    if (convId <= 0) {
        return false;
    }

    let meta = props.payload?.meta;
    if (typeof meta === 'string' && meta.trim() !== '') {
        try {
            meta = JSON.parse(meta);
        } catch {
            meta = null;
        }
    }
    if (meta && typeof meta === 'object' && (meta.notification_kind === 'group_invite' || meta.invite_id)) {
        showInvitesPanel.value = true;
        void loadPendingInvites();
    }

    const row = conversations.value.find((c) => Number(c.conversation_id) === convId);
    if (row) {
        selectConversation(row);
        return true;
    }
    selectedId.value = convId;
    if (isNarrowLayout.value) {
        showMobileList.value = false;
    }
    return true;
}

async function loadConversations() {
    if (!can('data_list')) return;
    loadingList.value = true;
    listError.value = '';
    try {
        const res = await module(
            MODULE_ID,
            'data',
            'list',
            chatPayload({
                page: convPage.value,
                limit: convLimit.value,
                keyword: listKeyword.value,
            }),
        );
        const { rows, total } = parseList(res);
        conversations.value = rows;
        convTotal.value = total;
        if (selectedId.value) {
            const found = rows.find((c) => Number(c.conversation_id) === Number(selectedId.value));
            if (found) {
                selectedConversation.value = found;
            }
        }
        tryOpenConversationFromPayload();
    } catch (e) {
        listError.value = e.message ?? String(e);
        toast.error(`Daftar percakapan: ${listError.value}`);
    } finally {
        loadingList.value = false;
    }
}

async function loadMessages(loadOlder = false) {
    if (!selectedId.value || !can('data_messages')) return;
    loadingMessages.value = true;
    try {
        const payload = chatPayload({
            conversation_id: selectedId.value,
            limit: 80,
        });
        if (loadOlder && nextBeforeId.value) {
            payload.before_id = nextBeforeId.value;
        }
        const res = await module(MODULE_ID, 'data', 'messages', payload);
        const wrap = res.result ?? res;
        const chunk = Array.isArray(wrap.messages) ? wrap.messages : [];
        if (loadOlder) {
            messages.value = [...chunk, ...messages.value];
        } else {
            messages.value = chunk;
            applyParticipantsRead(wrap.participants_read);
        }
        for (const m of chunk) queueAttachmentPreviews(m);
        nextBeforeId.value = wrap.next_before_id ?? null;
        await nextTick();
        if (!loadOlder) {
            scrollMessagesBottom();
        }
        const last = messages.value[messages.value.length - 1];
        if (last?.id && can('data_read')) {
            await module(
                MODULE_ID,
                'data',
                'read',
                chatPayload({
                    conversation_id: selectedId.value,
                    message_id: last.id,
                }),
            ).catch(() => {});
        }
        if (!loadOlder) {
            const lastOther = [...messages.value].reverse().find((m) => !isMine(m));
            if (lastOther?.id) {
                void ackMessageDelivery(selectedId.value, lastOther.id);
            }
        }
    } catch (e) {
        toast.error(`Gagal memuat pesan: ${e.message ?? String(e)}`);
    } finally {
        loadingMessages.value = false;
    }
}

function scrollMessagesBottom() {
    const el = getMessagesScrollEl();
    if (el && typeof el.scrollTop === 'number') {
        el.scrollTop = el.scrollHeight;
        showScrollBottomBtn.value = false;
    }
}

/** Elemen scroll konten thread pesan. */
function getMessagesScrollEl() {
    return messagesScrollRef.value?.$el?.querySelector?.('.p-scrollpanel-content') ?? null;
}

/** Pasang listener scroll thread untuk tombol "ke bawah". */
function bindMessagesScroll() {
    unbindMessagesScroll();
    messagesScrollEl = getMessagesScrollEl();
    if (!messagesScrollEl) return;
    messagesScrollHandler = () => {
        const dist =
            messagesScrollEl.scrollHeight - messagesScrollEl.scrollTop - messagesScrollEl.clientHeight;
        showScrollBottomBtn.value = dist > 80;
    };
    messagesScrollEl.addEventListener('scroll', messagesScrollHandler, { passive: true });
    messagesScrollHandler();
}

/** Lepas listener scroll thread. */
function unbindMessagesScroll() {
    if (messagesScrollEl && messagesScrollHandler) {
        messagesScrollEl.removeEventListener('scroll', messagesScrollHandler);
    }
    messagesScrollEl = null;
    messagesScrollHandler = null;
    showScrollBottomBtn.value = false;
}

/** Fokus kursor ke komposer pesan. */
function focusComposer() {
    void nextTick(() => {
        const ta = composerRef.value?.$el?.querySelector?.('textarea');
        ta?.focus?.();
    });
}

/** Kembali ke daftar percakapan (layar sempit). */
function backToMobileList() {
    showMobileList.value = true;
}

/** Perbarui flag layout sempit dari lebar viewport. */
function updateLayoutMode() {
    isNarrowLayout.value = window.innerWidth < NARROW_LAYOUT_PX;
    if (!isNarrowLayout.value) {
        showMobileList.value = true;
    }
}

/** Debounce pencarian sidebar percakapan. */
function scheduleListSearch() {
    if (listSearchTimer) clearTimeout(listSearchTimer);
    listSearchTimer = setTimeout(() => {
        convPage.value = 1;
        void loadConversations();
    }, 350);
}

/** Enter kirim, Shift+Enter baris baru; navigasi picker @mention. */
function onComposerKeydown(ev) {
    if (showMentionPicker.value && filteredMentionOptions.value.length > 0) {
        if (ev.key === 'ArrowDown') {
            ev.preventDefault();
            mentionHighlightIndex.value =
                (mentionHighlightIndex.value + 1) % filteredMentionOptions.value.length;
            return;
        }
        if (ev.key === 'ArrowUp') {
            ev.preventDefault();
            mentionHighlightIndex.value =
                (mentionHighlightIndex.value - 1 + filteredMentionOptions.value.length)
                % filteredMentionOptions.value.length;
            return;
        }
        if (ev.key === 'Enter' || ev.key === 'Tab') {
            ev.preventDefault();
            insertMentionOption(filteredMentionOptions.value[mentionHighlightIndex.value]);
            return;
        }
        if (ev.key === 'Escape') {
            showMentionPicker.value = false;
            return;
        }
    }
    if (ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        void sendMessage();
    }
}

/** Tempel gambar dari clipboard ke lampiran. */
async function onComposerPaste(ev) {
    if (!selectedId.value || !can('data_insert')) return;
    const items = ev.clipboardData?.items;
    if (!items?.length) return;

    const files = [];
    for (const item of items) {
        if (item.kind === 'file') {
            const file = item.getAsFile();
            if (file) files.push(file);
        }
    }
    if (files.length === 0) return;

    ev.preventDefault();
    try {
        await addPendingFiles(files);
        toast.info(files.length > 1 ? `${files.length} file ditempel` : 'File ditempel');
    } catch (e) {
        toast.error(e.message ?? String(e));
    }
}

/** Drag-over komposer — indikasi drop zone. */
function onComposerDragOver(ev) {
    if (!can('data_insert') || !selectedId.value) return;
    ev.preventDefault();
    composerDragOver.value = true;
}

/** Drag leave komposer. */
function onComposerDragLeave() {
    composerDragOver.value = false;
}

/** Drop file ke komposer. */
async function onComposerDrop(ev) {
    ev.preventDefault();
    composerDragOver.value = false;
    if (!can('data_insert') || !selectedId.value) return;

    const files = Array.from(ev.dataTransfer?.files ?? []);
    if (!files.length) return;

    try {
        await addPendingFiles(files);
    } catch (e) {
        toast.error(e.message ?? String(e));
    }
}

/** Sisipkan pesan ke thread bila belum ada (hindari duplikat dari realtime + kirim sendiri). */
function appendMessageIfNew(msg) {
    if (!msg?.id) return;
    const exists = messages.value.some((m) => Number(m.id) === Number(msg.id));
    if (exists) return;
    const row = isMine(msg) ? { ...msg, read_by_others: computeReadByOthers(msg) } : msg;
    messages.value = [...messages.value, row];
    queueAttachmentPreviews(msg);
    void nextTick(() => scrollMessagesBottom());
}

/** Map pointer baca peserta lain dari respons API. */
function applyParticipantsRead(rows) {
    const map = {};
    for (const p of rows ?? []) {
        const uid = String(p?.user_id ?? '').trim();
        if (!uid) continue;
        map[uid] = Number(p.last_read_message_id ?? 0);
    }
    peerReadMap.value = map;
}

/** Map pointer ack terkirim peserta lain (opsional dari API). */
function applyParticipantsAck(rows) {
    const map = {};
    for (const p of rows ?? []) {
        const uid = String(p?.user_id ?? '').trim();
        if (!uid) continue;
        map[uid] = Number(p.last_ack_message_id ?? p.last_read_message_id ?? 0);
    }
    peerAckMap.value = map;
}

/** Tandai pesan saya menunggu ack terkirim dari penerima. */
function markPendingDelivery(messageId) {
    const id = Number(messageId ?? 0);
    if (!Number.isFinite(id) || id <= 0) return;
    const next = new Set(pendingDeliveryIds.value);
    next.add(id);
    pendingDeliveryIds.value = next;
}

/** Hapus flag menunggu ack bila semua penerima sudah meng-ack. */
function refreshPendingDelivery(messageId) {
    const id = Number(messageId ?? 0);
    if (!Number.isFinite(id) || id <= 0) return;
    if (!computeDeliveredToPeers({ id })) return;
    const next = new Set(pendingDeliveryIds.value);
    next.delete(id);
    pendingDeliveryIds.value = next;
}

/** Apakah pesan saya sudah dibaca semua peserta lain. */
function computeReadByOthers(msg) {
    if (!isMine(msg)) return false;
    const others = Object.values(peerReadMap.value);
    if (others.length === 0) {
        return Boolean(msg.read_by_others);
    }
    const msgId = Number(msg.id ?? 0);
    if (!Number.isFinite(msgId) || msgId <= 0) return false;

    return others.every((readId) => Number(readId) >= msgId);
}

/** Apakah pesan saya sudah diterima (ack) semua peserta lain. */
function computeDeliveredToPeers(msg) {
    if (!isMine(msg)) return false;
    const msgId = Number(msg.id ?? 0);
    if (!Number.isFinite(msgId) || msgId <= 0) return false;

    const acks = Object.values(peerAckMap.value);
    if (acks.length === 0) {
        return !pendingDeliveryIds.value.has(msgId);
    }

    return acks.every((ackId) => Number(ackId) >= msgId);
}

/** Status read receipt pesan keluar: sent | delivered | read. */
function messageReceiptState(msg) {
    if (!isMine(msg) || msg._sending) return 'sent';
    if (computeReadByOthers(msg)) return 'read';
    if (computeDeliveredToPeers(msg)) return 'delivered';
    return 'sent';
}

/** Kirim ack terkirim ke server (penerima menerima pesan). */
async function ackMessageDelivery(conversationId, messageId) {
    if (!conversationId || !messageId || (!can('data_ack') && !can('data_messages'))) return;
    if (String(messageId).startsWith('tmp-')) return;
    await module(
        MODULE_ID,
        'data',
        'ack',
        chatPayload({
            conversation_id: conversationId,
            message_id: messageId,
        }),
    ).catch(() => {});
}

/** Tandai pesan terakhir dibaca di server. */
async function markLastMessageRead(messageId) {
    if (!selectedId.value || !messageId || !can('data_read')) return;
    await module(
        MODULE_ID,
        'data',
        'read',
        chatPayload({
            conversation_id: selectedId.value,
            message_id: messageId,
        }),
    ).catch(() => {});
}

/** Perbarui pratinjau percakapan di sidebar tanpa reload penuh. */
function patchConversationPreview(convId, data) {
    const id = Number(convId);
    if (!Number.isFinite(id) || id <= 0) return;
    const msg = data?.message ?? null;
    const idx = conversations.value.findIndex((c) => Number(c.conversation_id) === id);
    const patch = {
        last_body: data?.last_body ?? messagePreviewText(msg) ?? null,
        last_sender_user_id: data?.last_sender_user_id ?? msg?.sender_user_id ?? null,
        last_message_id: data?.last_message_id ?? msg?.id ?? null,
        last_message_at: data?.last_message_at ?? msg?.created_at ?? null,
    };
    if (data?.name !== undefined) {
        patch.title = data.name;
    }
    if (data?.avatar !== undefined) {
        patch.avatar = data.avatar;
    }
    if (data?.kind !== undefined) {
        patch.kind = data.kind;
    }
    const fromOther =
        String(patch.last_sender_user_id ?? '') !== '' &&
        String(patch.last_sender_user_id) !== String(myUserId.value);
    if (idx >= 0) {
        const row = { ...conversations.value[idx], ...patch };
        row.unread = selectedId.value !== id && fromOther ? true : conversations.value[idx].unread;
        const next = [...conversations.value];
        next[idx] = row;
        next.sort((a, b) => {
            const ta = (parseUtcDate(a.last_message_at) ?? new Date(0)).getTime();
            const tb = (parseUtcDate(b.last_message_at) ?? new Date(0)).getTime();
            return tb - ta;
        });
        conversations.value = next;
        if (Number(selectedId.value) === id) {
            selectedConversation.value = { ...selectedConversation.value, ...row };
        }
        return;
    }
    void loadConversations();
}

/** Handler push read receipt — perbarui centang ganda pada pesan saya. */
function handleChatMessageRead(data) {
    const convId = Number(data?.conversation_id ?? 0);
    const userId = String(data?.user_id ?? '').trim();
    const messageId = Number(data?.message_id ?? 0);
    if (!Number.isFinite(convId) || convId <= 0 || !userId || messageId <= 0) return;
    if (userId === String(myUserId.value)) return;
    if (Number(selectedId.value) !== convId) return;

    const prev = Number(peerReadMap.value[userId] ?? 0);
    if (messageId <= prev) return;

    peerReadMap.value = { ...peerReadMap.value, [userId]: messageId };
    messages.value = messages.value.map((m) =>
        isMine(m) ? { ...m, read_by_others: computeReadByOthers(m) } : m,
    );
}

/** Handler push ack terkirim — perbarui centang abu-abu ganda. */
function handleChatMessageAck(data) {
    const convId = Number(data?.conversation_id ?? 0);
    const userId = String(data?.user_id ?? '').trim();
    const messageId = Number(data?.message_id ?? 0);
    if (!Number.isFinite(convId) || convId <= 0 || !userId || messageId <= 0) return;
    if (userId === String(myUserId.value)) return;
    if (Number(selectedId.value) !== convId) return;

    const prev = Number(peerAckMap.value[userId] ?? 0);
    if (messageId <= prev) return;

    peerAckMap.value = { ...peerAckMap.value, [userId]: messageId };
    refreshPendingDelivery(messageId);
}

/** Handler push pesan baru — thread aktif + sidebar. */
function handleChatMessageNew(data) {
    const convId = Number(data?.conversation_id ?? 0);
    if (!Number.isFinite(convId) || convId <= 0) return;
    const msg = data?.message;
    if (msg?.sender_user_id) {
        chatTypingStore.applyTypingEvent({
            conversation_id: convId,
            user_id: msg.sender_user_id,
            typing: false,
        });
    }
    patchConversationPreview(convId, data);
    if (Number(selectedId.value) !== convId) return;
    if (!msg) {
        void loadMessages(false);
        return;
    }
    appendMessageIfNew(msg);
    if (!isMine(msg)) {
        void ackMessageDelivery(convId, msg.id);
    }
    void markLastMessageRead(msg.id);
}

/** Handler push perubahan daftar percakapan (DM/grup baru, dll.). */
function handleChatConversationUpdated(data) {
    const convId = Number(data?.conversation_id ?? 0);
    if (convId > 0 && (data?.name || data?.avatar !== undefined)) {
        patchConversationPreview(convId, data);
    }
    void loadConversations();
}

/** Kirim sinyal mengetik ke server (no-op bila realtime mati). */
function emitTypingState(typing) {
    if (!selectedId.value || !realtimeEnabled.value || !can('data_typing')) {
        return;
    }
    void module(
        MODULE_ID,
        'data',
        'typing',
        chatPayload({
            conversation_id: selectedId.value,
            typing,
        }),
    ).catch(() => {});
}

/** Hentikan timer emit mengetik lokal. */
function clearTypingEmitTimers() {
    if (typingSendTimer !== null) {
        clearTimeout(typingSendTimer);
        typingSendTimer = null;
    }
    if (typingStopTimer !== null) {
        clearTimeout(typingStopTimer);
        typingStopTimer = null;
    }
    if (typingBlurTimer !== null) {
        clearTimeout(typingBlurTimer);
        typingBlurTimer = null;
    }
}

/** Pulse typing:true berkala agar indikator tetap hidup saat mengetik panjang. */
function startTypingPulse() {
    if (typingPulseTimer !== null) {
        return;
    }
    typingPulseTimer = setInterval(() => {
        if (!draft.value.trim() || !selectedId.value) {
            stopTypingPulse();
            emitTypingState(false);
            return;
        }
        emitTypingState(true);
    }, 2000);
}

/** Hentikan pulse typing berkala. */
function stopTypingPulse() {
    if (typingPulseTimer !== null) {
        clearInterval(typingPulseTimer);
        typingPulseTimer = null;
    }
}

/** Berhenti mengetik — hentikan timer + notify server. */
function stopTypingSignal() {
    clearTypingEmitTimers();
    stopTypingPulse();
    emitTypingState(false);
}

/** Dipanggil saat pengguna mengetik di komposer. */
function onComposerInput() {
    detectMentionTrigger();
    if (!selectedId.value || !can('data_typing')) {
        return;
    }
    clearTypingEmitTimers();
    if (!draft.value.trim()) {
        stopTypingPulse();
        emitTypingState(false);
        return;
    }
    typingSendTimer = setTimeout(() => {
        emitTypingState(true);
        startTypingPulse();
    }, TYPING_SEND_DEBOUNCE_MS);
    typingStopTimer = setTimeout(() => {
        stopTypingPulse();
        emitTypingState(false);
    }, TYPING_IDLE_STOP_MS);
}

/** Tunda stop typing saat blur field komposer. */
function onComposerBlur() {
    if (typingBlurTimer !== null) {
        clearTimeout(typingBlurTimer);
    }
    typingBlurTimer = setTimeout(() => {
        typingBlurTimer = null;
        stopTypingSignal();
    }, 250);
}

/** Laporkan ke server apakah modul chat sedang dibuka (tab aktif). */
async function syncChatPresence(active) {
    if (!can('data_presence')) {
        return;
    }
    try {
        await module(MODULE_ID, 'data', 'presence', chatPayload({ active }));
    } catch {
        /* presence opsional — jangan ganggu UX chat */
    }
}

/** Mulai heartbeat presence saat tab fw-chat aktif. */
function startPresenceHeartbeat() {
    if (presenceTimer !== null) {
        return;
    }
    void syncChatPresence(true);
    presenceTimer = setInterval(() => {
        void syncChatPresence(true);
    }, PRESENCE_HEARTBEAT_MS);
}

/** Hentikan heartbeat dan laporkan modul tidak aktif. */
function stopPresenceHeartbeat() {
    if (presenceTimer !== null) {
        clearInterval(presenceTimer);
        presenceTimer = null;
    }
    void syncChatPresence(false);
}

/** Daftar listener SSE channel chat. */
function startRealtimeListeners() {
    stopRealtimeListeners();
    if (!realtimeEnabled.value) {
        startPollFallback();
        return;
    }
    stopPollFallback();
    offRealtimeMessage = onRealtime('chat', 'chat.message.new', handleChatMessageNew);
    offRealtimeConversation = onRealtime('chat', 'chat.conversation.updated', handleChatConversationUpdated);
    offRealtimeRead = onRealtime('chat', 'chat.message.read', handleChatMessageRead);
    offRealtimeAck = onRealtime('chat', 'chat.message.ack', handleChatMessageAck);
    offRealtimeGroupInvite = onRealtime('chat', 'chat.group.invite', handleChatGroupInvite);
    offRealtimeParticipantJoined = onRealtime('chat', 'chat.participant.joined', handleChatParticipantJoined);
    offRealtimeParticipantLeft = onRealtime('chat', 'chat.participant.left', handleChatParticipantLeft);
    offRealtimeGroupUpdated = onRealtime('chat', 'chat.group.updated', handleChatGroupUpdated);
}

/** Hentikan listener realtime chat. */
function stopRealtimeListeners() {
    if (offRealtimeMessage) {
        offRealtimeMessage();
        offRealtimeMessage = null;
    }
    if (offRealtimeConversation) {
        offRealtimeConversation();
        offRealtimeConversation = null;
    }
    if (offRealtimeRead) {
        offRealtimeRead();
        offRealtimeRead = null;
    }
    if (offRealtimeAck) {
        offRealtimeAck();
        offRealtimeAck = null;
    }
    if (offRealtimeGroupInvite) {
        offRealtimeGroupInvite();
        offRealtimeGroupInvite = null;
    }
    if (offRealtimeParticipantJoined) {
        offRealtimeParticipantJoined();
        offRealtimeParticipantJoined = null;
    }
    if (offRealtimeParticipantLeft) {
        offRealtimeParticipantLeft();
        offRealtimeParticipantLeft = null;
    }
    if (offRealtimeGroupUpdated) {
        offRealtimeGroupUpdated();
        offRealtimeGroupUpdated = null;
    }
}

function selectConversation(row) {
    selectedId.value = row.conversation_id;
    selectedConversation.value = row;
    if (isNarrowLayout.value) {
        showMobileList.value = false;
    }
    const idx = conversations.value.findIndex((c) => c.conversation_id === row.conversation_id);
    if (idx >= 0 && conversations.value[idx].unread) {
        const next = [...conversations.value];
        next[idx] = { ...next[idx], unread: false };
        conversations.value = next;
    }
}

watch(selectedId, async (id) => {
    stopTypingSignal();
    messages.value = [];
    peerReadMap.value = {};
    peerAckMap.value = {};
    pendingDeliveryIds.value = new Set();
    revokeAttachmentPreviews();
    nextBeforeId.value = null;
    clearPendingAttachments();
    cancelReply();
    showMentionPicker.value = false;
    mentionQuery.value = '';
    unbindMessagesScroll();
    if (id) {
        await refreshMentionCandidates();
        await loadMessages(false);
        await nextTick();
        bindMessagesScroll();
        focusComposer();
    } else {
        mentionCandidates.value = [];
    }
});

/** Polling cadangan jika realtime tidak aktif. */
function startPollFallback() {
    stopPollFallback();
    pollTimer = setInterval(() => {
        if (selectedId.value && !loadingMessages.value) {
            void loadMessages(false);
        }
        void loadConversations();
    }, FALLBACK_POLL_MS);
}

function stopPollFallback() {
    if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
    }
}

onBeforeUnmount(() => {
    stopPollFallback();
    stopRealtimeListeners();
    stopTypingSignal();
    stopPresenceHeartbeat();
    unbindMessagesScroll();
    window.removeEventListener('resize', updateLayoutMode);
    if (dmSearchTimer) clearTimeout(dmSearchTimer);
    if (listSearchTimer) clearTimeout(listSearchTimer);
    if (createGroupSearchTimer) clearTimeout(createGroupSearchTimer);
    if (groupInviteSearchTimer) clearTimeout(groupInviteSearchTimer);
    if (chatTimeTickTimer !== null) {
        clearInterval(chatTimeTickTimer);
        chatTimeTickTimer = null;
    }
    revokeGroupAvatarBlob();
    clearPendingAttachments();
});

async function sendMessage() {
    const text = draft.value.trim();
    const attachments = pendingAttachments.value.map((a) => ({
        file_name: a.file_name,
        mime_type: a.mime_type,
        file_content: a.file_content,
    }));
    if ((!text && attachments.length === 0) || !selectedId.value || !can('data_insert')) return;
    stopTypingSignal();
    sending.value = true;
    try {
        const payload = chatPayload({
            conversation_id: selectedId.value,
            body: text,
        });
        if (replyTarget.value?.id) {
            payload.reply_to_message_id = replyTarget.value.id;
        }
        const mentions = extractMentionsFromDraft(text);
        if (mentions.mention_user_ids.length > 0) {
            payload.mention_user_ids = mentions.mention_user_ids;
        }
        if (mentions.mention_all) {
            payload.mention_all = true;
        }
        if (attachments.length > 0) {
            payload.attachments = attachments;
        }
        const res = await module(MODULE_ID, 'data', 'insert', payload);
        draft.value = '';
        clearPendingAttachments();
        cancelReply();
        showMentionPicker.value = false;
        const wrap = res.result ?? res;
        const msg = wrap.message ?? wrap;
        if (msg?.id) {
            markPendingDelivery(msg.id);
            appendMessageIfNew(msg);
            patchConversationPreview(selectedId.value, {
                conversation_id: selectedId.value,
                message: msg,
                last_message_at: msg.created_at,
            });
        } else {
            await loadMessages(false);
            await loadConversations();
        }
    } catch (e) {
        toast.error(e.message ?? String(e));
    } finally {
        sending.value = false;
    }
}

function onListSearch() {
    convPage.value = 1;
    void loadConversations();
}

async function openDmDialog() {
    showDmDialog.value = true;
    dmKeyword.value = '';
    dmResults.value = [];
}

async function searchUsersForDm() {
    if (!can('user_search') || dmKeyword.value.trim().length < 2) {
        dmResults.value = [];
        return;
    }
    dmLoading.value = true;
    try {
        const res = await module(
            MODULE_ID,
            'user',
            'search',
            chatPayload({
                keyword: dmKeyword.value.trim(),
                page: 1,
                limit: 20,
            }),
        );
        const { rows } = parseList(res);
        dmResults.value = rows;
    } catch (e) {
        toast.warning(e.message ?? String(e));
    } finally {
        dmLoading.value = false;
    }
}

function scheduleDmSearch() {
    if (dmSearchTimer) clearTimeout(dmSearchTimer);
    dmSearchTimer = setTimeout(() => void searchUsersForDm(), 350);
}

async function startDmWith(userRow) {
    if (!can('conversation_open_direct')) return;
    try {
        const res = await module(
            MODULE_ID,
            'conversation',
            'open_direct',
            chatPayload({
                peer_user_id: userRow.user_id,
            }),
        );
        const wrap = res.result ?? res;
        const cid = wrap.conversation_id;
        showDmDialog.value = false;
        await loadConversations();
        if (cid) {
            const row = conversations.value.find((c) => Number(c.conversation_id) === Number(cid));
            if (row) {
                selectConversation(row);
            } else {
                selectedId.value = cid;
            }
        }
    } catch (e) {
        toast.error(e.message ?? String(e));
    }
}

async function loadPendingInvites() {
    if (!can('invite_list')) {
        pendingInvites.value = [];
        return;
    }
    invitesLoading.value = true;
    try {
        const res = await module(MODULE_ID, 'invite', 'list', chatPayload());
        pendingInvites.value = unwrapList(res.result ?? res);
    } catch (e) {
        toast.warning(e.message ?? String(e));
        pendingInvites.value = [];
    } finally {
        invitesLoading.value = false;
    }
}

/** Terima atau tolak undangan grup. */
async function respondInvite(inviteId, accept) {
    if (!can('invite_respond')) return;
    try {
        const res = await module(
            MODULE_ID,
            'invite',
            'respond',
            chatPayload({
                invite_id: inviteId,
                accept,
                response: accept ? 'accept' : 'decline',
            }),
        );
        const wrap = res.result ?? res;
        await loadPendingInvites();
        await loadConversations();
        if (accept && wrap.conversation_id) {
            const row = conversations.value.find(
                (c) => Number(c.conversation_id) === Number(wrap.conversation_id),
            );
            if (row) {
                selectConversation(row);
            } else {
                selectedId.value = wrap.conversation_id;
            }
            toast.success('Anda bergabung ke grup');
        } else if (!accept) {
            toast.info('Undangan ditolak');
        }
    } catch (e) {
        toast.error(e.message ?? String(e));
    }
}

function openCreateGroupDialog() {
    showCreateGroupDialog.value = true;
    createGroupName.value = '';
    createGroupDescription.value = '';
    createGroupMemberKeyword.value = '';
    createGroupMemberResults.value = [];
    createGroupSelectedIds.value = [];
}

async function searchUsersForCreateGroup() {
    const kw = createGroupMemberKeyword.value.trim();
    if (!can('user_search') || kw.length < 2) {
        createGroupMemberResults.value = [];
        return;
    }
    createGroupMemberLoading.value = true;
    try {
        const res = await module(
            MODULE_ID,
            'user',
            'search',
            chatPayload({ keyword: kw, page: 1, limit: 20 }),
        );
        const { rows } = parseList(res);
        createGroupMemberResults.value = rows.filter((u) => String(u.user_id) !== String(myUserId.value));
    } catch (e) {
        toast.warning(e.message ?? String(e));
    } finally {
        createGroupMemberLoading.value = false;
    }
}

function scheduleCreateGroupSearch() {
    if (createGroupSearchTimer) clearTimeout(createGroupSearchTimer);
    createGroupSearchTimer = setTimeout(() => void searchUsersForCreateGroup(), 350);
}

function isCreateGroupMemberSelected(userId) {
    return createGroupSelectedIds.value.includes(String(userId));
}

function toggleCreateGroupMember(userOrId) {
    const uid = String(typeof userOrId === 'object' ? userOrId.user_id : userOrId);
    if (uid === String(myUserId.value)) return;
    if (createGroupSelectedIds.value.includes(uid)) {
        createGroupSelectedIds.value = createGroupSelectedIds.value.filter((id) => id !== uid);
    } else {
        createGroupSelectedIds.value = [...createGroupSelectedIds.value, uid];
    }
}

/** Label tampilan anggota terpilih di dialog buat grup. */
function selectedMemberLabel(uid) {
    const u = createGroupMemberResults.value.find((r) => String(r.user_id) === String(uid));
    return u?.nama || u?.username || uid;
}

async function submitCreateGroup() {
    if (!can('conversation_create_group')) return;
    const name = createGroupName.value.trim();
    if (!name) {
        toast.warning('Nama grup wajib diisi');
        return;
    }
    if (createGroupSelectedIds.value.length < 1) {
        toast.warning('Pilih minimal satu anggota');
        return;
    }
    createGroupSubmitting.value = true;
    try {
        const res = await module(
            MODULE_ID,
            'conversation',
            'create_group',
            chatPayload({
                name,
                description: createGroupDescription.value.trim() || undefined,
                member_user_ids: createGroupSelectedIds.value,
            }),
        );
        const wrap = res.result ?? res;
        showCreateGroupDialog.value = false;
        await loadConversations();
        const cid = wrap.conversation_id;
        if (cid) {
            const row = conversations.value.find((c) => Number(c.conversation_id) === Number(cid));
            if (row) {
                selectConversation(row);
            } else {
                selectedId.value = cid;
                selectedConversation.value = {
                    conversation_id: cid,
                    kind: 'group',
                    title: name,
                    avatar: null,
                    member_count: 1 + createGroupSelectedIds.value.length,
                };
            }
        }
        const invited = Array.isArray(wrap.invited_user_ids) ? wrap.invited_user_ids.length : 0;
        if (invited > 0 && !hasDirectAddPermission.value) {
            toast.info(`${invited} undangan dikirim — menunggu persetujuan`);
        } else {
            toast.success('Grup berhasil dibuat');
        }
    } catch (e) {
        toast.error(e.message ?? String(e));
    } finally {
        createGroupSubmitting.value = false;
    }
}

async function loadGroupParticipants() {
    if (!selectedId.value || !can('data_participants')) {
        groupParticipants.value = [];
        return;
    }
    groupParticipantsLoading.value = true;
    try {
        const res = await module(
            MODULE_ID,
            'data',
            'participants',
            chatPayload({ conversation_id: selectedId.value }),
        );
        groupParticipants.value = unwrapList(res.result ?? res);
    } catch (e) {
        groupParticipants.value = [];
        toast.warning(e.message ?? String(e));
    } finally {
        groupParticipantsLoading.value = false;
    }
}

/** Lepas blob URL pratinjau avatar grup. */
function revokeGroupAvatarBlob() {
    if (groupAvatarBlobUrl) {
        URL.revokeObjectURL(groupAvatarBlobUrl);
        groupAvatarBlobUrl = null;
    }
}

/** Reset state form profil grup. */
function resetGroupFormState() {
    revokeGroupAvatarBlob();
    groupForm.name = activeConv.value?.title ?? '';
    groupForm.description = activeConv.value?.description ?? '';
    groupAvatarPreviewUrl.value = avatarDisplayUrl(activeConv.value?.avatar) || '';
    groupAvatarPending.value = null;
    groupAvatarRemove.value = false;
}

/** Baca berkas gambar sebagai data URL untuk unggahan. */
function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error ?? new Error('read failed'));
        reader.readAsDataURL(file);
    });
}

/** Pilih gambar avatar grup (disimpan saat Simpan). */
async function onGroupAvatarSelect(event) {
    const file = event.target?.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
        toast.warning('Ukuran maksimal 2 MB');
        return;
    }
    if (!String(file.type ?? '').startsWith('image/')) {
        toast.warning('File harus berupa gambar');
        return;
    }
    try {
        revokeGroupAvatarBlob();
        const dataUrl = await readFileAsDataUrl(file);
        groupAvatarBlobUrl = URL.createObjectURL(file);
        groupAvatarPreviewUrl.value = groupAvatarBlobUrl;
        groupAvatarPending.value = {
            file_name: file.name,
            mime_type: file.type,
            file_base64: dataUrl,
        };
        groupAvatarRemove.value = false;
    } catch {
        toast.error('Gagal membaca gambar');
    } finally {
        event.target.value = '';
    }
}

/** Hapus foto grup (efektif setelah Simpan). */
function clearGroupAvatar() {
    revokeGroupAvatarBlob();
    groupAvatarPreviewUrl.value = '';
    groupAvatarPending.value = null;
    groupAvatarRemove.value = true;
}

async function openGroupInfoDialog() {
    if (!isActiveGroupConv.value) return;
    showGroupInfoDialog.value = true;
    resetGroupFormState();
    groupInviteKeyword.value = '';
    groupInviteResults.value = [];
    await loadGroupParticipants();
}

async function saveGroupProfile() {
    if (!canEditGroupProfile.value || !selectedId.value) return;
    const name = groupForm.name.trim();
    if (!name) {
        toast.warning('Nama grup tidak boleh kosong');
        return;
    }
    const prev = activeConv.value;
    const payload = { conversation_id: selectedId.value };
    if (name !== (prev?.title ?? '')) {
        payload.name = name;
    }
    const desc = groupForm.description.trim();
    if (desc !== String(prev?.description ?? '').trim()) {
        payload.description = desc || null;
    }
    if (groupAvatarPending.value) {
        payload.file_base64 = groupAvatarPending.value.file_base64;
        payload.file_name = groupAvatarPending.value.file_name;
        payload.mime_type = groupAvatarPending.value.mime_type;
    } else if (groupAvatarRemove.value && prev?.avatar) {
        payload.remove_avatar = true;
    }
    const changedKeys = Object.keys(payload).filter((k) => k !== 'conversation_id');
    if (changedKeys.length === 0) {
        toast.info('Tidak ada perubahan');
        return;
    }
    groupInfoSaving.value = true;
    try {
        const res = await module(
            MODULE_ID,
            'group',
            'update',
            chatPayload(payload),
        );
        const grp = res.result?.group ?? res.result;
        patchConversationPreview(selectedId.value, {
            title: grp?.name ?? name,
            avatar: grp?.avatar ?? null,
            description: grp?.description ?? (desc || null),
        });
        groupAvatarPending.value = null;
        groupAvatarRemove.value = false;
        revokeGroupAvatarBlob();
        groupAvatarPreviewUrl.value = avatarDisplayUrl(grp?.avatar) || '';
        await loadConversations();
        toast.success('Profil grup diperbarui');
    } catch (e) {
        toast.error(e.message ?? String(e));
    } finally {
        groupInfoSaving.value = false;
    }
}

async function searchUsersForGroupInvite() {
    const kw = groupInviteKeyword.value.trim();
    if (!can('user_search') || kw.length < 2) {
        groupInviteResults.value = [];
        return;
    }
    groupInviteLoading.value = true;
    try {
        const res = await module(
            MODULE_ID,
            'user',
            'search',
            chatPayload({ keyword: kw, page: 1, limit: 15 }),
        );
        const { rows } = parseList(res);
        const memberIds = new Set(groupParticipants.value.map((p) => String(p.user_id)));
        groupInviteResults.value = rows.filter(
            (u) => String(u.user_id) !== String(myUserId.value) && !memberIds.has(String(u.user_id)),
        );
    } catch (e) {
        toast.warning(e.message ?? String(e));
    } finally {
        groupInviteLoading.value = false;
    }
}

function scheduleGroupInviteSearch() {
    if (groupInviteSearchTimer) clearTimeout(groupInviteSearchTimer);
    groupInviteSearchTimer = setTimeout(() => void searchUsersForGroupInvite(), 350);
}

async function inviteUserToGroup(userRow) {
    if (!selectedId.value) return;
    try {
        if (hasDirectAddPermission.value && can('participant_add_direct')) {
            await module(
                MODULE_ID,
                'participant',
                'add_direct',
                chatPayload({ conversation_id: selectedId.value, user_id: userRow.user_id }),
            );
            toast.success(`${userRow.nama || userRow.username} ditambahkan ke grup`);
        } else if (can('participant_invite')) {
            await module(
                MODULE_ID,
                'participant',
                'invite',
                chatPayload({
                    conversation_id: selectedId.value,
                    invited_user_id: userRow.user_id,
                }),
            );
            toast.success(`Undangan dikirim ke ${userRow.nama || userRow.username}`);
        } else {
            toast.warning('Anda tidak punya izin mengundang anggota');
            return;
        }
        groupInviteKeyword.value = '';
        groupInviteResults.value = [];
        await loadGroupParticipants();
        await loadConversations();
    } catch (e) {
        toast.error(e.message ?? String(e));
    }
}

async function removeGroupMember(userRow) {
    if (!selectedId.value || !can('participant_remove')) return;
    const ok = await swal.confirm(
        'Keluarkan anggota',
        `Keluarkan ${userRow.nama || userRow.username} dari grup?`,
    );
    if (!ok) return;
    try {
        await module(
            MODULE_ID,
            'participant',
            'remove',
            chatPayload({ conversation_id: selectedId.value, user_id: userRow.user_id }),
        );
        await loadGroupParticipants();
        await loadConversations();
        toast.success('Anggota dikeluarkan');
    } catch (e) {
        toast.error(e.message ?? String(e));
    }
}

async function leaveCurrentGroup() {
    if (!selectedId.value || !can('participant_leave')) return;
    const ok = await swal.confirm('Keluar grup', 'Anda yakin ingin keluar dari grup ini?');
    if (!ok) return;
    try {
        await module(
            MODULE_ID,
            'participant',
            'leave',
            chatPayload({ conversation_id: selectedId.value }),
        );
        showGroupInfoDialog.value = false;
        selectedId.value = null;
        selectedConversation.value = null;
        await loadConversations();
        if (isNarrowLayout.value) {
            showMobileList.value = true;
        }
        toast.info('Anda telah keluar dari grup');
    } catch (e) {
        toast.error(e.message ?? String(e));
    }
}

/** Handler push undangan grup baru. */
function handleChatGroupInvite() {
    void loadPendingInvites();
}

/** Handler push anggota bergabung — refresh info grup bila thread aktif. */
function handleChatParticipantJoined(data) {
    const convId = Number(data?.conversation_id ?? 0);
    if (Number(selectedId.value) === convId && showGroupInfoDialog.value) {
        void loadGroupParticipants();
    }
    void loadConversations();
}

/** Handler push anggota keluar. */
function handleChatParticipantLeft(data) {
    const convId = Number(data?.conversation_id ?? 0);
    const uid = String(data?.user_id ?? '');
    if (uid === String(myUserId.value) && Number(selectedId.value) === convId) {
        selectedId.value = null;
        selectedConversation.value = null;
        showGroupInfoDialog.value = false;
        if (isNarrowLayout.value) {
            showMobileList.value = true;
        }
    } else if (Number(selectedId.value) === convId && showGroupInfoDialog.value) {
        void loadGroupParticipants();
    }
    void loadConversations();
}

/** Handler push profil grup diperbarui. */
function handleChatGroupUpdated(data) {
    const convId = Number(data?.conversation_id ?? 0);
    if (convId <= 0) return;
    patchConversationPreview(convId, {
        title: data.name ?? undefined,
        avatar: data.avatar ?? null,
        description: data.description ?? null,
    });
    if (showGroupInfoDialog.value && selectedId.value === convId) {
        if (data.name !== undefined) groupForm.name = String(data.name);
        if (data.description !== undefined) groupForm.description = String(data.description ?? '');
        if (data.avatar !== undefined) {
            revokeGroupAvatarBlob();
            groupAvatarPreviewUrl.value = avatarDisplayUrl(data.avatar) || '';
            groupAvatarPending.value = null;
            groupAvatarRemove.value = false;
        }
    }
}

/** Waktu pesan UTC dari backend → tampilan lokal perangkat (< 30 menit) atau timeAgo. */
function formatChatMessageTime(iso) {
    void nowTick.value;
    if (!iso) return '';
    const d = parseUtcDate(iso);
    if (!d) return '';

    const ageMs = Date.now() - d.getTime();
    if (ageMs > CHAT_TIME_AGO_THRESHOLD_MS) {
        return formatTimeAgo(d);
    }

    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function formatDateFull(iso) {
    if (!iso) return '';
    const d = parseUtcDate(iso);
    if (!d) return '';
    try {
        return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
    } catch {
        return '';
    }
}

/** Pemisah seperti referensi: HARI INI / KEMARIN / tanggal (UTC → lokal). */
function formatSeparatorLabel(iso) {
    if (!iso) return '';
    const d = parseUtcDate(iso);
    if (!d) return '';
    try {
        const t = new Date();
        const y = new Date(t);
        y.setDate(y.getDate() - 1);
        if (d.toDateString() === t.toDateString()) return 'HARI INI';
        if (d.toDateString() === y.toDateString()) return 'KEMARIN';
        return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
        return '';
    }
}

function dayKey(iso) {
    if (!iso) return '';
    const d = parseUtcDate(iso);
    if (!d) return '';
    try {
        return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    } catch {
        return '';
    }
}

/** Pesan + pemisah tanggal untuk template */
const renderMessages = computed(() => {
    const out = [];
    let lastDay = '';
    for (const m of messages.value) {
        const dk = dayKey(m.created_at);
        if (dk && dk !== lastDay) {
            lastDay = dk;
            out.push({ type: 'separator', label: formatSeparatorLabel(m.created_at) });
        }
        out.push({ type: 'msg', ...m });
    }
    return out;
});

function isMine(msg) {
    return String(msg.sender_user_id ?? '') === String(myUserId.value);
}

/** Pesan sebelumnya di feed render (lewati pemisah tanggal). */
function prevRenderMsg(idx) {
    for (let i = idx - 1; i >= 0; i -= 1) {
        const row = renderMessages.value[i];
        if (row?.type === 'msg') return row;
    }
    return null;
}

/** Pesan berikutnya di feed render (lewati pemisah tanggal). */
function nextRenderMsg(idx) {
    for (let i = idx + 1; i < renderMessages.value.length; i += 1) {
        const row = renderMessages.value[i];
        if (row?.type === 'msg') return row;
    }
    return null;
}

/** Pengirim sama untuk grouping bubble berturut. */
function isSameSender(a, b) {
    if (!a || !b) return false;
    return String(a.sender_user_id ?? '') === String(b.sender_user_id ?? '');
}

/** Avatar incoming: hanya bubble pertama dalam grup pengirim sama. */
function showIncomingAvatar(item, idx) {
    const prev = prevRenderMsg(idx);
    if (!prev || isMine(prev) || !isSameSender(item, prev)) return true;
    return false;
}

/** Nama pengirim incoming: tampil di awal grup (selaras mockup + permintaan user). */
function showIncomingSenderName(item, idx) {
    if (isMine(item)) return false;
    return showIncomingAvatar(item, idx);
}

/** Timestamp incoming: sekali di akhir grup bubble pengirim sama. */
function showIncomingTimestamp(item, idx) {
    const next = nextRenderMsg(idx);
    if (!next || isMine(next) || !isSameSender(item, next)) return true;
    return false;
}

/** Kelas spacing antar bubble dalam grup vs antar pengirim. */
function messageGroupClass(item, idx) {
    const prev = prevRenderMsg(idx);
    if (!prev) return '';
    const sameSide = isMine(item) === isMine(prev);
    const samePerson = isSameSender(item, prev);
    if (sameSide && samePerson) return 'fw-chat-msg--grouped';
    return 'fw-chat-msg--spaced';
}

const activeConv = computed(() => {
    if (
        selectedConversation.value &&
        Number(selectedConversation.value.conversation_id) === Number(selectedId.value)
    ) {
        return selectedConversation.value;
    }

    return conversations.value.find((c) => c.conversation_id === selectedId.value) ?? selectedConversation.value;
});

/** Jumlah undangan grup pending untuk badge sidebar. */
const pendingInviteCount = computed(() => pendingInvites.value.length);

/** Percakapan grup sedang aktif di thread. */
const isActiveGroupConv = computed(() => activeConv.value?.kind === 'group');

/** Pengguna login admin grup (butuh groupParticipants terisi). */
const isGroupAdmin = computed(() => {
    const me = String(myUserId.value ?? '');
    const row = groupParticipants.value.find((p) => String(p.user_id) === me);
    return row?.role === 'admin';
});

/** Admin grup boleh mengubah profil (nama, deskripsi, avatar). */
const canEditGroupProfile = computed(() => isGroupAdmin.value && can('group_update'));

/** Props Avatar di form edit grup — pratinjau unggahan atau foto tersimpan. */
const groupFormAvatarProps = computed(() => {
    const baseClass = 'fw-chat-conv-avatar fw-chat-conv-avatar--group fw-chat-group-form-avatar';
    const hasStoredAvatar = !groupAvatarRemove.value && (groupAvatarPreviewUrl.value || activeConv.value?.avatar);
    if (hasStoredAvatar) {
        const image = groupAvatarPreviewUrl.value || avatarDisplayUrl(activeConv.value?.avatar);
        if (image) {
            return { image, class: baseClass };
        }
    }
    return { icon: 'pi pi-users', class: baseClass };
});

/** Boleh direct-add anggota tanpa undangan. */
const hasDirectAddPermission = computed(() => can('participant_add_direct'));

const headerTitle = computed(() => {
    if (!activeConv.value) {
        return selectedId.value ? 'Percakapan' : 'Pilih percakapan';
    }
    if (activeConv.value.title) {
        return activeConv.value.title;
    }
    if (activeConv.value.kind === 'direct') {
        return activeConv.value.peer?.nama || activeConv.value.peer?.username || 'Percakapan';
    }

    return 'Percakapan';
});

const headerSubtitle = computed(() => {
    if (!activeConv.value) return '';
    if (activeConv.value.kind === 'group') {
        const n = Number(activeConv.value.member_count ?? 0);
        if (n > 0) {
            return `${n} anggota`;
        }
        return activeConv.value.subtitle || 'Grup chat';
    }
    return activeConv.value.peer?.username ? `@${activeConv.value.peer.username}` : 'Obrolan langsung';
});

/** Teks indikator typing — tetap singkat di header & sidebar. */
function formatTypingLabel(rows) {
    if (!rows?.length) {
        return '';
    }

    return 'is typing...';
}

/** Trigger reaktif untuk preview typing di sidebar. */
const typingByConversation = computed(() => chatTypingStore.byConversation);

/** Label typing untuk satu percakapan (header / daftar). */
function convTypingLabel(conversationId) {
    void typingByConversation.value;
    return formatTypingLabel(chatTypingStore.usersFor(conversationId));
}

/** Apakah ada pengguna lain yang sedang mengetik di percakapan ini. */
function convHasTyping(conversationId) {
    void typingByConversation.value;
    return chatTypingStore.usersFor(conversationId).length > 0;
}

/** Pratinjau baris sidebar: typing mengalahkan last_body. */
function convSidebarPreview(c) {
    const typing = convTypingLabel(c?.conversation_id);
    if (typing !== '') {
        return typing;
    }
    return c?.last_body || '—';
}

/** Baris kecil di bawah judul thread grup. */
const headerMeta = computed(() => {
    if (!activeConv.value || activeConv.value.kind !== 'group') return '';
    return 'Grup chat';
});

/** Teks indikator “sedang mengetik” di header thread aktif. */
const typingLabel = computed(() => formatTypingLabel(typingUsers.value));

/** UX dialog DM: hint vs hasil kosong vs daftar */
const dmSearchTrim = computed(() => dmKeyword.value.trim());
const dmShowTypeHint = computed(() => dmSearchTrim.value.length < 2 && !dmLoading.value);
const dmShowNoResults = computed(
    () => dmSearchTrim.value.length >= 2 && !dmLoading.value && dmResults.value.length === 0,
);

watch(pinStorageKey, () => {
    pinnedIds.value = [];
    loadPinsFromStorage();
    selectedId.value = null;
    selectedConversation.value = null;
    conversations.value = [];
    if (can('data_list')) {
        void loadConversations();
    }
});

watch(realtimeEnabled, (enabled) => {
    startRealtimeListeners();
    if (enabled) {
        chatTypingStore.ensureListening();
    }
});

watch(draft, () => {
    onComposerInput();
});

watch(
    isChatModuleFocused,
    (focused) => {
        if (focused) {
            startPresenceHeartbeat();
        } else {
            stopPresenceHeartbeat();
        }
    },
    { immediate: true },
);

watch(
    () => props.payload,
    () => {
        if (conversations.value.length > 0) {
            tryOpenConversationFromPayload();
        }
    },
    { deep: true },
);

onMounted(() => {
    loadPinsFromStorage();
    updateLayoutMode();
    window.addEventListener('resize', updateLayoutMode);
    chatTypingStore.ensureListening();
    chatTimeTickTimer = setInterval(() => {
        nowTick.value = Date.now();
    }, CHAT_TIME_TICK_MS);
    if (can('data_list')) {
        void loadConversations();
    }
    if (can('invite_list')) {
        void loadPendingInvites();
    }
    startRealtimeListeners();
});
</script>

<template>
    <div class="module-fw-chat" :style="{ fontSize: 'var(--fw-font-size-md)' }">
        <div v-if="!can('data_list')" class="fw-chat-access-denied">
            <Message severity="warn" :closable="false"> Anda tidak memiliki akses ke modul ini. </Message>
        </div>
        <div v-else class="fw-chat-page">
        <div
            class="fw-chat-shell fw-chat-shell--split overflow-hidden min-h-0 flex-1"
            :class="{ 'fw-chat-shell--mobile-thread': sidebarHiddenOnMobile }"
        >
            <Splitter
                class="fw-chat-splitter h-full w-full"
                layout="horizontal"
                :class="{
                    'fw-chat-splitter--mobile': isNarrowLayout,
                    'fw-chat-splitter--thread': sidebarHiddenOnMobile,
                }"
            >
                <SplitterPanel :size="30" :min-size="20" :max-size="45" class="fw-chat-sidebar-panel flex flex-column min-h-0">
            <aside
                class="fw-chat-sidebar flex flex-column flex-1 min-h-0 min-w-0"
            >
                <div class="fw-chat-side-header flex-shrink-0">
                    <div class="fw-chat-side-top flex align-items-center mb-3">
                        <IconField class="flex-1 fw-chat-search-field">
                            <InputIcon>
                                <i class="pi pi-search" aria-hidden="true"></i>
                            </InputIcon>
                            <InputText
                                v-model="listKeyword"
                                class="w-full"
                                placeholder="Cari percakapan…"
                                size="small"
                                @input="scheduleListSearch"
                                @keyup.enter="onListSearch"
                            />
                        </IconField>
                        <Button
                            v-if="can('conversation_open_direct')"
                            icon="pi pi-plus"
                            rounded
                            text
                            size="small"
                            severity="secondary"
                            class="fw-chat-icon-btn"
                            aria-label="Obrolan baru"
                            @click="openDmDialog"
                        />
                        <Button
                            v-if="can('conversation_create_group')"
                            icon="pi pi-users"
                            rounded
                            text
                            size="small"
                            severity="secondary"
                            class="fw-chat-icon-btn"
                            aria-label="Buat grup"
                            @click="openCreateGroupDialog"
                        />
                        <Button
                            v-if="can('invite_list')"
                            icon="pi pi-envelope"
                            rounded
                            text
                            size="small"
                            severity="secondary"
                            class="fw-chat-icon-btn relative"
                            aria-label="Undangan grup"
                            @click="showInvitesPanel = !showInvitesPanel"
                        >
                            <span
                                v-if="pendingInviteCount > 0"
                                class="fw-chat-invite-badge"
                                aria-hidden="true"
                            >{{ pendingInviteCount > 9 ? '9+' : pendingInviteCount }}</span>
                        </Button>
                    </div>

                    <div
                        v-if="showInvitesPanel && can('invite_list')"
                        class="fw-chat-invites-panel mx-2 mb-2 p-2 border-round-lg"
                    >
                        <div class="flex justify-content-between align-items-center mb-2 px-1">
                            <span class="text-sm font-semibold">Undangan grup</span>
                            <Button
                                icon="pi pi-times"
                                rounded
                                text
                                size="small"
                                severity="secondary"
                                aria-label="Tutup panel undangan"
                                @click="showInvitesPanel = false"
                            />
                        </div>
                        <ProgressSpinner v-if="invitesLoading" class="fw-chat-spinner-sm" stroke-width="4" />
                        <p v-else-if="pendingInvites.length === 0" class="m-0 text-xs text-color-secondary px-1">
                            Tidak ada undangan pending.
                        </p>
                        <ul v-else class="list-none m-0 p-0 flex flex-column gap-2">
                            <li
                                v-for="inv in pendingInvites"
                                :key="inv.invite_id"
                                class="fw-chat-invite-row p-2 border-round-lg"
                            >
                                <div class="text-sm font-medium mb-1">{{ inv.group_name || 'Grup' }}</div>
                                <div class="text-xs text-color-secondary mb-2">
                                    dari {{ inv.invited_by_nama || inv.invited_by_username || 'Admin' }}
                                </div>
                                <div class="flex gap-2">
                                    <Button
                                        label="Terima"
                                        size="small"
                                        class="flex-1"
                                        :disabled="!can('invite_respond')"
                                        @click="respondInvite(inv.invite_id, true)"
                                    />
                                    <Button
                                        label="Tolak"
                                        size="small"
                                        severity="secondary"
                                        outlined
                                        class="flex-1"
                                        :disabled="!can('invite_respond')"
                                        @click="respondInvite(inv.invite_id, false)"
                                    />
                                </div>
                            </li>
                        </ul>
                    </div>

                    <div class="flex justify-content-between align-items-center mb-2">
                        <h3 class="fw-chat-online-title m-0">Online</h3>
                        <button type="button" class="fw-chat-see-all" @click="onSeeAllOnline">
                            {{ onlineExpanded ? 'Ringkas' : 'Lihat semua' }}
                        </button>
                    </div>
                    <div class="fw-chat-avatar-strip flex gap-2 overflow-x-auto pb-2 mb-2">
                        <button
                            v-for="c in previewStrip"
                            :key="'strip-' + c.conversation_id"
                            type="button"
                            class="fw-chat-strip-btn fw-chat-online-item flex flex-column align-items-center gap-1 flex-shrink-0 border-none p-1 bg-transparent cursor-pointer"
                            :title="c.title"
                            @click="selectConversation(c)"
                        >
                            <Avatar
                                v-bind="convAvatarProps(c)"
                                shape="circle"
                                size="large"
                                class="fw-chat-strip-avatar"
                            />
                            <span class="fw-chat-online-name">{{ truncateOnlineName(c.title) }}</span>
                        </button>
                        <span v-if="previewStrip.length === 0" class="fw-chat-strip-empty text-xs text-color-secondary py-2">Belum ada</span>
                    </div>
                </div>

                <div class="fw-chat-side-body flex flex-column flex-1 min-h-0">
                <div class="fw-chat-tabbar mx-2 mb-2 flex flex-shrink-0">
                            <button
                                type="button"
                                class="fw-chat-tab flex-1"
                                :class="{ 'fw-chat-tab--active': listTab === 'all' }"
                                @click="listTab = 'all'"
                            >
                                Semua
                            </button>
                            <button
                                type="button"
                                class="fw-chat-tab flex-1"
                                :class="{ 'fw-chat-tab--active': listTab === 'group' }"
                                @click="listTab = 'group'"
                            >
                                Grup
                            </button>
                            <button
                                type="button"
                                class="fw-chat-tab flex-1"
                                :class="{ 'fw-chat-tab--active': listTab === 'unread' }"
                                @click="listTab = 'unread'"
                            >
                                Belum dibaca
                                <span v-if="unreadTabCount > 0" class="fw-chat-tab-badge">{{ unreadTabCount }}</span>
                            </button>
                        </div>

                        <div class="flex-1 min-h-0 relative">
                            <ProgressSpinner v-if="loadingList" class="fw-chat-spinner" stroke-width="4" />
                            <ScrollPanel class="fw-chat-side-scroll h-full">
                                <div v-if="pinnedConversations.length > 0" class="px-2 pt-1">
                                    <div class="fw-chat-section-label px-2 mb-2">Disematkan</div>
                                    <ul class="list-none m-0 p-0">
                                        <li
                                            v-for="c in pinnedConversations"
                                            :key="'p-' + c.conversation_id"
                                            class="fw-chat-list-row fw-chat-list-row--pinned p-3 flex align-items-center gap-3 cursor-pointer mb-1"
                                            :class="{ 'fw-chat-list-row--active': selectedId === c.conversation_id }"
                                            @click="selectConversation(c)"
                                        >
                                            <Avatar
                                                v-bind="convAvatarProps(c)"
                                                shape="circle"
                                                size="normal"
                                                class="flex-shrink-0"
                                            />
                                            <div class="flex-1 min-w-0">
                                                <div class="flex justify-content-between align-items-baseline gap-2 mb-1">
                                                    <span class="font-bold text-sm text-overflow-ellipsis overflow-hidden white-space-nowrap">{{
                                                        c.title || 'Tanpa judul'
                                                    }}</span>
                                                    <span class="fw-chat-time-tiny text-color-secondary flex-shrink-0">{{
                                                        formatChatMessageTime(c.last_message_at)
                                                    }}</span>
                                                </div>
                                                <div
                                                    class="text-xs text-overflow-ellipsis overflow-hidden white-space-nowrap font-medium"
                                                    :class="convHasTyping(c.conversation_id) ? 'fw-chat-typing-line' : 'text-color-secondary'"
                                                >
                                                    {{ convSidebarPreview(c) }}
                                                </div>
                                            </div>
                                            <Button
                                                icon="pi pi-thumbtack"
                                                size="small"
                                                text
                                                rounded
                                                :class="{ 'text-primary': isPinned(c.conversation_id) }"
                                                :aria-label="isPinned(c.conversation_id) ? 'Lepas sematan' : 'Sematkan'"
                                                @click="togglePin(c.conversation_id, $event)"
                                            />
                                        </li>
                                    </ul>
                                </div>

                                <div ref="messageListAnchorRef" class="px-2 pb-2">
                                    <div class="fw-chat-section-label px-2 mb-2 mt-2">
                                        Semua pesan
                                    </div>
                                    <ul class="list-none m-0 p-0">
                                        <li
                                            v-for="c in unpinnedConversations"
                                            :key="c.conversation_id"
                                            class="fw-chat-list-row p-3 flex align-items-center gap-3 cursor-pointer mb-1"
                                            :class="{ 'fw-chat-list-row--active': selectedId === c.conversation_id }"
                                            @click="selectConversation(c)"
                                        >
                                            <Avatar
                                                v-bind="convAvatarProps(c)"
                                                shape="circle"
                                                size="normal"
                                                class="flex-shrink-0"
                                            />
                                            <div class="flex-1 min-w-0">
                                                <div class="flex justify-content-between align-items-baseline gap-2 mb-1">
                                                    <span class="font-semibold text-sm text-overflow-ellipsis overflow-hidden white-space-nowrap">{{
                                                        c.title || 'Tanpa judul'
                                                    }}</span>
                                                    <span class="fw-chat-time-tiny text-color-secondary flex-shrink-0">{{
                                                        formatChatMessageTime(c.last_message_at)
                                                    }}</span>
                                                </div>
                                                <div class="flex justify-content-between align-items-center gap-2">
                                                    <span
                                                        class="text-xs text-overflow-ellipsis overflow-hidden white-space-nowrap"
                                                        :class="convHasTyping(c.conversation_id) ? 'fw-chat-typing-line font-medium' : 'text-color-secondary'"
                                                    >
                                                        {{ convSidebarPreview(c) }}
                                                    </span>
                                                    <span v-if="c.unread && !convHasTyping(c.conversation_id)" class="fw-chat-unread-dot flex-shrink-0" aria-label="Belum dibaca" />
                                                </div>
                                            </div>
                                        </li>
                                    </ul>
                                </div>

                                <div v-if="!loadingList && filteredConversations.length === 0" class="fw-chat-list-empty p-4 text-center flex flex-column gap-3">
                                    <p class="m-0 text-sm text-color-secondary">
                                        {{ listTab === 'unread' ? 'Semua pesan sudah dibaca.' : 'Belum ada percakapan di tab ini.' }}
                                    </p>
                                    <div v-if="listTab === 'all'" class="flex flex-column gap-2 align-items-center">
                                        <Button
                                            v-if="can('conversation_open_direct')"
                                            label="Obrolan baru"
                                            icon="pi pi-user-plus"
                                            size="small"
                                            outlined
                                            @click="openDmDialog"
                                        />
                                        <Button
                                            v-if="can('conversation_create_group')"
                                            label="Buat grup"
                                            icon="pi pi-users"
                                            size="small"
                                            text
                                            @click="openCreateGroupDialog"
                                        />
                                    </div>
                                </div>
                            </ScrollPanel>
                        </div>
                </div>
                    </aside>
                </SplitterPanel>

            <!-- Area thread -->
                <SplitterPanel :size="70" :min-size="45" class="fw-chat-pane-panel flex flex-column min-h-0 min-w-0">
            <main
                class="fw-chat-pane flex flex-column flex-1 min-w-0 min-h-0 relative h-full"
            >
                <div v-if="!selectedId" class="fw-chat-empty flex-1 flex flex-column align-items-center justify-content-center p-6 text-center gap-3">
                    <div class="fw-chat-empty-icon" aria-hidden="true">
                        <i class="pi pi-comments"></i>
                    </div>
                    <div>
                        <h3 class="fw-chat-empty-title m-0 mb-2">Mulai percakapan</h3>
                        <p class="fw-chat-empty-text m-0 text-sm text-color-secondary">
                            Pilih percakapan di daftar kiri, atau mulai obrolan baru.
                        </p>
                    </div>
                    <div class="flex flex-wrap gap-2 justify-content-center mt-1">
                        <Button
                            v-if="can('conversation_open_direct')"
                            label="Obrolan baru"
                            icon="pi pi-user-plus"
                            size="small"
                            @click="openDmDialog"
                        />
                        <Button
                            v-if="can('conversation_create_group')"
                            label="Buat grup"
                            icon="pi pi-users"
                            size="small"
                            outlined
                            @click="openCreateGroupDialog"
                        />
                    </div>
                </div>

                <template v-else>
                    <header class="fw-chat-appbar flex align-items-center justify-content-between gap-2">
                        <div class="flex align-items-center gap-2 min-w-0 flex-1">
                            <Button
                                v-if="sidebarHiddenOnMobile"
                                icon="pi pi-arrow-left"
                                rounded
                                text
                                size="small"
                                class="flex-shrink-0"
                                aria-label="Kembali ke daftar"
                                @click="backToMobileList"
                            />
                            <div class="relative flex-shrink-0">
                                <Avatar
                                    v-bind="convAvatarProps(activeConv)"
                                    shape="circle"
                                    size="large"
                                    class="fw-chat-header-avatar"
                                />
                            </div>
                            <div class="min-w-0 flex flex-column gap-0">
                                <h2 class="fw-chat-thread-title m-0 text-base font-semibold text-color text-overflow-ellipsis overflow-hidden white-space-nowrap">
                                    {{ headerTitle }}
                                </h2>
                                <span
                                    v-if="typingLabel"
                                    class="fw-chat-meta-line fw-chat-typing-line"
                                    aria-live="polite"
                                >{{ typingLabel }}</span>
                                <span v-else-if="headerMeta" class="fw-chat-meta-line">{{ headerMeta }}</span>
                                <span v-else-if="headerSubtitle" class="fw-chat-meta-line text-overflow-ellipsis overflow-hidden">{{ headerSubtitle }}</span>
                            </div>
                        </div>
                        <div class="fw-chat-appbar-actions flex align-items-center gap-0">
                            <Button icon="pi pi-phone" rounded text size="small" severity="secondary" aria-label="Panggilan suara" />
                            <Button icon="pi pi-video" rounded text size="small" severity="secondary" aria-label="Panggilan video" />
                            <Button
                                v-if="isActiveGroupConv && can('data_participants')"
                                icon="pi pi-ellipsis-v"
                                rounded
                                text
                                size="small"
                                severity="secondary"
                                aria-label="Info grup"
                                @click="openGroupInfoDialog"
                            />
                        </div>
                    </header>

                    <ScrollPanel ref="messagesScrollRef" class="fw-chat-messages flex-1 min-h-0 fw-chat-messages-panel">
                        <div class="fw-chat-feed flex flex-column">
                            <div v-if="nextBeforeId" class="flex justify-content-center mb-2">
                                <Button
                                    label="Muat pesan lebih lama"
                                    size="small"
                                    text
                                    :loading="loadingMessages"
                                    @click="loadMessages(true)"
                                />
                            </div>
                            <ProgressSpinner v-if="loadingMessages && messages.length === 0" stroke-width="4" class="align-self-center py-4" />

                            <div
                                v-else-if="!loadingMessages && messages.length === 0"
                                class="fw-chat-thread-empty flex flex-column align-items-center justify-content-center text-center gap-2 py-8 px-4"
                            >
                                <i class="pi pi-comment text-3xl text-color-secondary opacity-60" aria-hidden="true" />
                                <p class="m-0 font-medium text-color">Belum ada pesan</p>
                                <p class="m-0 text-sm text-color-secondary max-w-20rem">
                                    Kirim pesan pertama, lampirkan file, atau tempel gambar dari clipboard.
                                </p>
                            </div>

                            <template v-for="(item, idx) in renderMessages" :key="item.type === 'separator' ? 'sep-' + idx : 'm-' + item.id">
                                <div v-if="item.type === 'separator'" class="flex justify-content-center py-2">
                                    <span class="fw-chat-sep-pill">{{ item.label }}</span>
                                </div>

                                <!-- Masuk -->
                                <div
                                    v-else-if="!isMine(item)"
                                    class="fw-chat-msg-in fw-chat-msg-in--them flex flex-column align-self-start"
                                    :class="messageGroupClass(item, idx)"
                                >
                                    <span
                                        v-if="showIncomingSenderName(item, idx)"
                                        class="fw-chat-sender-name"
                                    >{{
                                        item.sender?.nama || item.sender?.username || item.sender_user_id
                                    }}</span>
                                    <div class="fw-chat-msg-row flex align-items-end gap-2">
                                        <Avatar
                                            v-if="showIncomingAvatar(item, idx)"
                                            v-bind="senderAvatarProps(item.sender)"
                                            shape="circle"
                                            size="normal"
                                            class="fw-chat-msg-avatar flex-shrink-0"
                                        />
                                        <span
                                            v-else
                                            class="fw-chat-msg-avatar-spacer flex-shrink-0"
                                            aria-hidden="true"
                                        />
                                        <div class="fw-chat-bubble-wrap min-w-0">
                                            <div
                                                class="fw-chat-bubble fw-chat-bubble--them min-w-0"
                                                :data-message-id="item.id"
                                            >
                                                <i
                                                    v-if="item.starred"
                                                    class="pi pi-star-fill fw-chat-star-badge"
                                                    aria-hidden="true"
                                                    title="Dibintangi"
                                                />
                                                <div
                                                    v-if="item.meta?.forwarded_from"
                                                    class="fw-chat-forward-label"
                                                >
                                                    <i class="pi pi-share-alt" aria-hidden="true" />
                                                    Diteruskan
                                                </div>
                                                <button
                                                    v-if="resolveMessageReply(item)"
                                                    type="button"
                                                    class="fw-chat-reply-quote"
                                                    @click="scrollToMessage(resolveMessageReply(item).id)"
                                                >
                                                    <span class="fw-chat-reply-quote-name">{{ replyQuoteSenderName(resolveMessageReply(item)) }}</span>
                                                    <span class="fw-chat-reply-quote-body">{{ replyQuoteText(resolveMessageReply(item)) }}</span>
                                                </button>
                                                <div
                                                    v-if="item.attachments?.length"
                                                    class="fw-chat-msg-attachments flex flex-column gap-2"
                                                    :class="{ 'mt-2': resolveMessageReply(item) || item.meta?.forwarded_from }"
                                                >
                                                    <div
                                                        v-for="att in item.attachments"
                                                        :key="att.id"
                                                        class="fw-chat-att-card"
                                                    >
                                                        <div class="fw-chat-att-preview">
                                                            <img
                                                                v-if="isImageMime(att.mime) && attachmentPreviewUrl(att)"
                                                                :src="attachmentPreviewUrl(att)"
                                                                :alt="att.original_name"
                                                                class="fw-chat-att-image border-round-lg"
                                                                loading="lazy"
                                                            />
                                                            <div
                                                                v-else
                                                                class="fw-chat-att-file-icon flex align-items-center justify-content-center"
                                                            >
                                                                <i :class="isImageMime(att.mime) ? 'pi pi-image' : attachmentIcon(att)" aria-hidden="true" />
                                                            </div>
                                                        </div>
                                                        <div class="fw-chat-att-meta flex flex-column min-w-0">
                                                            <span class="fw-chat-att-name">{{ att.original_name }}</span>
                                                            <span class="fw-chat-att-size">{{ formatBytes(att.size_bytes) }}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div
                                                    v-if="item.body"
                                                    class="white-space-pre-wrap break-word fw-chat-bubble-text"
                                                    :class="{ 'mt-2': item.attachments?.length }"
                                                >
                                                    <template v-for="(seg, si) in formatMessageSegments(item.body)" :key="'in-seg-' + item.id + '-' + si">
                                                        <span v-if="seg.type === 'mention'" class="fw-chat-mention">{{ seg.text }}</span>
                                                        <span v-else>{{ seg.text }}</span>
                                                    </template>
                                                </div>
                                            </div>
                                            <Button
                                                icon="pi pi-chevron-down"
                                                text
                                                :fluid="false"
                                                severity="secondary"
                                                class="fw-chat-bubble-menu-btn"
                                                aria-label="Aksi pesan"
                                                @click="openMessageActionMenu($event, item)"
                                            />
                                        </div>
                                    </div>
                                    <span
                                        v-if="showIncomingTimestamp(item, idx)"
                                        class="fw-chat-time-foot"
                                    >{{ formatChatMessageTime(item.created_at) }}</span>
                                </div>

                                <!-- Keluar (saya) -->
                                <div
                                    v-else
                                    class="fw-chat-msg-out fw-chat-msg-out--me flex flex-column align-self-end align-items-end"
                                    :class="messageGroupClass(item, idx)"
                                >
                                    <div class="fw-chat-msg-row flex align-items-end gap-2 flex-row-reverse">
                                        <Avatar
                                            v-bind="outgoingAvatarProps(item)"
                                            shape="circle"
                                            size="normal"
                                            class="fw-chat-msg-avatar flex-shrink-0"
                                        />
                                        <div class="fw-chat-bubble-wrap min-w-0">
                                            <div
                                                class="fw-chat-bubble fw-chat-bubble--me min-w-0"
                                                :data-message-id="item.id"
                                            >
                                                <i
                                                    v-if="item.starred"
                                                    class="pi pi-star-fill fw-chat-star-badge fw-chat-star-badge--me"
                                                    aria-hidden="true"
                                                    title="Dibintangi"
                                                />
                                                <div
                                                    v-if="item.meta?.forwarded_from"
                                                    class="fw-chat-forward-label fw-chat-forward-label--me"
                                                >
                                                    <i class="pi pi-share-alt" aria-hidden="true" />
                                                    Diteruskan
                                                </div>
                                                <button
                                                    v-if="resolveMessageReply(item)"
                                                    type="button"
                                                    class="fw-chat-reply-quote fw-chat-reply-quote--me"
                                                    @click="scrollToMessage(resolveMessageReply(item).id)"
                                                >
                                                    <span class="fw-chat-reply-quote-name">{{ replyQuoteSenderName(resolveMessageReply(item)) }}</span>
                                                    <span class="fw-chat-reply-quote-body">{{ replyQuoteText(resolveMessageReply(item)) }}</span>
                                                </button>
                                                <div
                                                    v-if="item.attachments?.length"
                                                    class="fw-chat-msg-attachments flex flex-column gap-2"
                                                    :class="{ 'mt-2': resolveMessageReply(item) || item.meta?.forwarded_from }"
                                                >
                                                    <div
                                                        v-for="att in item.attachments"
                                                        :key="att.id"
                                                        class="fw-chat-att-card fw-chat-att-card--me"
                                                    >
                                                        <div class="fw-chat-att-preview">
                                                            <img
                                                                v-if="isImageMime(att.mime) && attachmentPreviewUrl(att)"
                                                                :src="attachmentPreviewUrl(att)"
                                                                :alt="att.original_name"
                                                                class="fw-chat-att-image border-round-lg"
                                                                loading="lazy"
                                                            />
                                                            <div
                                                                v-else
                                                                class="fw-chat-att-file-icon fw-chat-att-file-icon--me flex align-items-center justify-content-center"
                                                            >
                                                                <i :class="isImageMime(att.mime) ? 'pi pi-image' : attachmentIcon(att)" aria-hidden="true" />
                                                            </div>
                                                        </div>
                                                        <div class="fw-chat-att-meta flex flex-column min-w-0">
                                                            <span class="fw-chat-att-name fw-chat-att-name--me">{{ att.original_name }}</span>
                                                            <span class="fw-chat-att-size fw-chat-att-size--me">{{ formatBytes(att.size_bytes) }}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div
                                                    v-if="item.body"
                                                    class="white-space-pre-wrap break-word fw-chat-bubble-text"
                                                    :class="{ 'mt-2': item.attachments?.length }"
                                                >
                                                    <template v-for="(seg, si) in formatMessageSegments(item.body)" :key="'out-seg-' + item.id + '-' + si">
                                                        <span v-if="seg.type === 'mention'" class="fw-chat-mention fw-chat-mention--me">{{ seg.text }}</span>
                                                        <span v-else>{{ seg.text }}</span>
                                                    </template>
                                                </div>
                                                <div
                                                    v-if="item.body || item.attachments?.length"
                                                    class="fw-chat-bubble-meta flex align-items-center justify-content-end gap-1"
                                                >
                                                    <i
                                                        v-if="messageReceiptState(item) === 'read'"
                                                        class="ti ti-checks fw-chat-read-ico fw-chat-read-ico--read"
                                                        aria-hidden="true"
                                                        title="Sudah dibaca"
                                                    />
                                                    <i
                                                        v-else-if="messageReceiptState(item) === 'delivered'"
                                                        class="ti ti-checks fw-chat-read-ico fw-chat-read-ico--delivered"
                                                        aria-hidden="true"
                                                        title="Sudah terkirim"
                                                    />
                                                    <i
                                                        v-else
                                                        class="ti ti-check fw-chat-read-ico fw-chat-read-ico--sent"
                                                        aria-hidden="true"
                                                        title="Terkirim ke server"
                                                    />
                                                    <span class="fw-chat-time-inline">{{ formatChatMessageTime(item.created_at) }}</span>
                                                </div>
                                            </div>
                                            <Button
                                                icon="pi pi-chevron-down"
                                                text
                                                :fluid="false"
                                                severity="secondary"
                                                class="fw-chat-bubble-menu-btn fw-chat-bubble-menu-btn--me"
                                                aria-label="Aksi pesan"
                                                @click="openMessageActionMenu($event, item)"
                                            />
                                        </div>
                                    </div>
                                </div>
                            </template>
                        </div>
                    </ScrollPanel>

                    <Menu ref="msgMenuRef" :model="msgActionMenuItems" popup class="fw-chat-msg-action-menu" />

                    <Button
                        v-if="showScrollBottomBtn"
                        icon="pi pi-arrow-down"
                        rounded
                        class="fw-chat-scroll-bottom"
                        aria-label="Ke pesan terbaru"
                        @click="scrollMessagesBottom"
                    />

                    <div class="fw-chat-composer-bar">
                        <div
                            v-if="pendingAttachments.length > 0"
                            class="fw-chat-pending-atts mb-2 flex flex-wrap gap-2"
                        >
                            <div
                                v-for="att in pendingAttachments"
                                :key="att.key"
                                class="fw-chat-pending-att"
                            >
                                <div
                                    class="fw-chat-pending-att-thumb"
                                    :class="{ 'fw-chat-pending-att-thumb--file': !att.preview_url }"
                                >
                                    <img
                                        v-if="att.preview_url"
                                        :src="att.preview_url"
                                        :alt="att.file_name"
                                        class="fw-chat-pending-att-image"
                                    />
                                    <i
                                        v-else
                                        :class="attachmentIcon(att)"
                                        class="fw-chat-pending-att-icon"
                                        aria-hidden="true"
                                    />
                                </div>
                                <div class="fw-chat-pending-att-meta min-w-0">
                                    <span class="fw-chat-pending-att-name">{{ att.file_name }}</span>
                                    <span class="fw-chat-pending-att-size">{{ formatBytes(att.size_bytes) }}</span>
                                </div>
                                <Button
                                    icon="pi pi-times"
                                    rounded
                                    text
                                    size="small"
                                    severity="secondary"
                                    class="fw-chat-pending-att-remove"
                                    aria-label="Hapus lampiran"
                                    @click="removePendingAttachment(att.key)"
                                />
                            </div>
                        </div>
                        <div
                            v-if="replyTarget"
                            class="fw-chat-reply-bar mb-2 flex align-items-center gap-2"
                        >
                            <div class="fw-chat-reply-bar-accent" aria-hidden="true" />
                            <div class="fw-chat-reply-bar-body min-w-0 flex-1">
                                <span class="fw-chat-reply-bar-label">Balas {{ replyQuoteSenderName(resolveMessageReply(replyTarget)) }}</span>
                                <span class="fw-chat-reply-bar-text">{{ replyQuoteText(resolveMessageReply(replyTarget)) }}</span>
                            </div>
                            <Button
                                icon="pi pi-times"
                                rounded
                                text
                                size="small"
                                severity="secondary"
                                aria-label="Batalkan balasan"
                                @click="cancelReply"
                            />
                        </div>
                        <div
                            v-if="showMentionPicker && filteredMentionOptions.length > 0"
                            class="fw-chat-mention-picker mb-2"
                            role="listbox"
                            aria-label="Pilih mention"
                        >
                            <button
                                v-for="(opt, mi) in filteredMentionOptions"
                                :key="opt.type === 'all' ? 'all' : opt.user_id"
                                type="button"
                                role="option"
                                class="fw-chat-mention-option"
                                :class="{ 'fw-chat-mention-option--active': mi === mentionHighlightIndex }"
                                @mousedown.prevent="insertMentionOption(opt)"
                            >
                                <span v-if="opt.type === 'all'" class="fw-chat-mention-option-badge">@all</span>
                                <span v-else class="fw-chat-mention-option-badge">@{{ opt.username }}</span>
                                <span class="fw-chat-mention-option-label">{{ opt.nama || opt.username }}</span>
                            </button>
                        </div>
                        <div
                            class="fw-chat-composer-box"
                            :class="{ 'fw-chat-composer-box--drag': composerDragOver }"
                            @dragover="onComposerDragOver"
                            @dragleave="onComposerDragLeave"
                            @drop="onComposerDrop"
                        >
                            <input
                                ref="fileInputRef"
                                type="file"
                                class="fw-chat-file-input"
                                multiple
                                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.rar,.7z,.txt,.csv,.ppt,.pptx"
                                @change="onAttachmentInputChange"
                            />
                            <div class="fw-chat-composer-inner flex align-items-end gap-2">
                                <div class="fw-chat-composer-field flex-1 min-w-0">
                                    <Textarea
                                        ref="composerRef"
                                        v-model="draft"
                                        class="fw-chat-composer-textarea"
                                        placeholder="Ketik pesan…"
                                        :disabled="!can('data_insert') || sending"
                                        auto-resize
                                        rows="2"
                                        :maxlength="32000"
                                        @input="onComposerInput"
                                        @blur="onComposerBlur"
                                        @keydown="onComposerKeydown"
                                        @paste="onComposerPaste"
                                    />
                                    <div class="fw-chat-composer-input-actions">
                                        <Button
                                            icon="pi pi-paperclip"
                                            rounded
                                            text
                                            size="small"
                                            :disabled="!can('data_insert') || sending"
                                            title="Lampirkan file"
                                            aria-label="Lampirkan file"
                                            @click="openAttachmentPicker"
                                        />
                                        <Button
                                            icon="pi pi-face-smile"
                                            rounded
                                            text
                                            size="small"
                                            :disabled="!can('data_insert') || sending"
                                            title="Emoji"
                                            aria-label="Emoji"
                                            @click="toggleEmojiPopover"
                                        />
                                    </div>
                                </div>
                                <Button
                                    label="Kirim"
                                    icon="pi pi-send"
                                    icon-pos="right"
                                    size="small"
                                    class="fw-chat-send-btn"
                                    :loading="sending"
                                    :disabled="!can('data_insert') || !canSendMessage"
                                    title="Kirim pesan"
                                    aria-label="Kirim"
                                    @click="sendMessage"
                                />
                            </div>
                        </div>
                        <Popover ref="emojiPopoverRef" class="fw-chat-emoji-popover">
                            <div class="fw-chat-emoji-panel">
                                <div class="fw-chat-emoji-tabs" role="tablist" aria-label="Kategori emoji">
                                    <button
                                        v-for="cat in EMOJI_CATEGORIES"
                                        :key="cat.id"
                                        type="button"
                                        role="tab"
                                        class="fw-chat-emoji-tab"
                                        :class="{ 'fw-chat-emoji-tab--active': activeEmojiCategory === cat.id }"
                                        :aria-selected="activeEmojiCategory === cat.id"
                                        :title="cat.label"
                                        @click="activeEmojiCategory = cat.id"
                                    >{{ cat.icon }}</button>
                                </div>
                                <div class="fw-chat-emoji-scroll">
                                    <div class="fw-chat-emoji-grid">
                                        <button
                                            v-for="(em, idx) in activeEmojiList"
                                            :key="`${activeEmojiCategory}-${idx}-${em}`"
                                            type="button"
                                            class="fw-chat-emoji-btn"
                                            :title="em"
                                            @click="insertEmoji(em)"
                                        >{{ em }}</button>
                                    </div>
                                </div>
                            </div>
                        </Popover>
                    </div>
                </template>
            </main>
                </SplitterPanel>
            </Splitter>
        </div>
        </div>

        <!-- Dialog teruskan pesan -->
        <Dialog
            v-model:visible="showForwardDialog"
            modal
            :dismissable-mask="true"
            :draggable="false"
            class="fw-chat-modal fw-chat-modal--forward"
            :style="{ width: 'min(24rem, calc(100vw - 2rem))' }"
            :breakpoints="{ '576px': '95vw' }"
        >
            <template #header>
                <div class="flex align-items-start gap-3 pr-2">
                    <span class="fw-chat-modal-ico" aria-hidden="true">
                        <i class="pi pi-share-alt" />
                    </span>
                    <div class="flex flex-column gap-1 min-w-0">
                        <span class="fw-chat-modal-title">Teruskan pesan</span>
                        <span class="fw-chat-modal-desc">Pilih percakapan tujuan</span>
                    </div>
                </div>
            </template>
            <div class="flex flex-column gap-3">
                <p v-if="forwardSourceMessage" class="m-0 text-sm text-color-secondary line-height-3">
                    {{ replyQuoteText(forwardSourceMessage) || 'Lampiran' }}
                </p>
                <div class="flex flex-column gap-2">
                    <label for="fw-chat-forward-target" class="block text-sm font-medium text-color">Percakapan</label>
                    <Select
                        id="fw-chat-forward-target"
                        v-model="forwardTargetId"
                        :options="forwardConversationChoices"
                        option-label="_label"
                        option-value="conversation_id"
                        placeholder="Pilih percakapan…"
                        class="w-full"
                        filter
                        filter-by="_label"
                    />
                </div>
                <Message v-if="forwardConversationChoices.length === 0" severity="info" variant="simple" size="small">
                    Tidak ada percakapan lain untuk diteruskan.
                </Message>
            </div>
            <template #footer>
                <Button label="Batal" severity="secondary" outlined @click="showForwardDialog = false" />
                <Button
                    label="Teruskan"
                    icon="pi pi-share-alt"
                    :loading="forwardSubmitting"
                    :disabled="!forwardTargetId || forwardConversationChoices.length === 0"
                    @click="submitForwardMessage"
                />
            </template>
        </Dialog>

        <!-- Dialog DM — lebar kompak, pencarian dengan ikon -->
        <Dialog
            v-model:visible="showDmDialog"
            modal
            :dismissable-mask="true"
            :draggable="false"
            class="fw-chat-modal fw-chat-modal--dm"
            :style="{ width: 'min(21rem, calc(100vw - 2rem))' }"
            :breakpoints="{ '576px': '95vw' }"
        >
            <template #header>
                <div class="flex align-items-start gap-3 pr-2">
                    <span class="fw-chat-modal-ico" aria-hidden="true">
                        <i class="pi pi-user-plus" />
                    </span>
                    <div class="flex flex-column gap-1 min-w-0">
                        <span class="fw-chat-modal-title">Obrolan langsung</span>
                        <span class="fw-chat-modal-desc">Cari pengguna aktif</span>
                    </div>
                </div>
            </template>
            <div class="flex flex-column gap-3">
                <div class="flex flex-column gap-2">
                    <label for="fw-chat-dm-search" class="block text-sm font-medium text-color">Cari</label>
                    <IconField class="w-full">
                        <InputIcon>
                            <i class="pi pi-search" aria-hidden="true" />
                        </InputIcon>
                        <InputText
                            id="fw-chat-dm-search"
                            v-model="dmKeyword"
                            class="w-full"
                            placeholder="Nama, email, atau username…"
                            size="small"
                            autocomplete="off"
                            @input="scheduleDmSearch"
                        />
                    </IconField>
                </div>

                <div class="fw-chat-modal-results surface-ground border-round-xl border-1 surface-border overflow-hidden">
                    <div v-if="dmLoading" class="flex align-items-center justify-content-center py-5">
                        <ProgressSpinner stroke-width="4" style="width: 2rem; height: 2rem" />
                    </div>
                    <div v-else-if="dmShowTypeHint" class="py-4 px-3 text-center">
                        <i class="pi pi-search text-2xl text-color-secondary mb-2 opacity-60" aria-hidden="true" />
                        <p class="m-0 text-sm text-color-secondary leading-normal">Ketik minimal 2 huruf untuk mencari.</p>
                    </div>
                    <div v-else-if="dmShowNoResults" class="py-4 px-3 text-center">
                        <i class="pi pi-inbox text-2xl text-color-secondary mb-2 opacity-60" aria-hidden="true" />
                        <p class="m-0 text-sm text-color-secondary leading-normal">Tidak ada pengguna yang cocok.</p>
                    </div>
                    <ul v-else class="list-none m-0 p-2 max-h-15rem overflow-y-auto fw-chat-modal-list">
                        <li
                            v-for="u in dmResults"
                            :key="u.user_id"
                            class="fw-chat-modal-row flex align-items-center gap-3 p-2 border-round-lg cursor-pointer"
                            role="button"
                            tabindex="0"
                            @click="startDmWith(u)"
                            @keydown.enter.prevent="startDmWith(u)"
                        >
                            <Avatar
                                v-bind="userListAvatarProps(u)"
                                shape="circle"
                                size="normal"
                                class="flex-shrink-0"
                            />
                            <div class="min-w-0 flex-1">
                                <div class="font-medium text-sm text-overflow-ellipsis">{{ u.nama }}</div>
                                <div class="text-xs text-color-secondary text-overflow-ellipsis">@{{ u.username }}</div>
                            </div>
                            <i class="pi pi-angle-right text-color-secondary opacity-60 flex-shrink-0" aria-hidden="true" />
                        </li>
                    </ul>
                </div>
            </div>
        </Dialog>

        <!-- Dialog buat grup mandiri -->
        <AppModalDialog
            v-model:visible="showCreateGroupDialog"
            variant="primary"
            icon="pi pi-users"
            title="Buat grup"
            subtitle="Undang anggota awal — tanpa izin direct-add mereka menerima undangan pending"
            size="form"
            maximizable
            dialog-class="fw-chat-dialog"
        >
            <div class="flex flex-column gap-3">
                <div class="flex flex-column gap-2">
                    <label for="fw-chat-create-group-name" class="text-sm font-medium">Nama grup</label>
                    <InputText
                        id="fw-chat-create-group-name"
                        v-model="createGroupName"
                        class="w-full"
                        placeholder="Nama grup…"
                        maxlength="255"
                    />
                </div>
                <div class="flex flex-column gap-2">
                    <label for="fw-chat-create-group-desc" class="text-sm font-medium">Deskripsi (opsional)</label>
                    <Textarea
                        id="fw-chat-create-group-desc"
                        v-model="createGroupDescription"
                        class="w-full"
                        rows="2"
                        auto-resize
                        placeholder="Deskripsi singkat…"
                    />
                </div>
                <Message v-if="!hasDirectAddPermission" severity="info" :closable="false" class="text-sm">
                    Anggota yang Anda pilih akan menerima undangan dan harus menyetujui sebelum bergabung.
                </Message>
                <div class="flex flex-column gap-2">
                    <label for="fw-chat-create-group-search" class="text-sm font-medium">Tambah anggota</label>
                    <IconField class="w-full">
                        <InputIcon><i class="pi pi-search" aria-hidden="true" /></InputIcon>
                        <InputText
                            id="fw-chat-create-group-search"
                            v-model="createGroupMemberKeyword"
                            class="w-full"
                            placeholder="Cari nama atau username…"
                            @input="scheduleCreateGroupSearch"
                        />
                    </IconField>
                </div>
                <div v-if="createGroupSelectedIds.length > 0" class="flex flex-wrap gap-2">
                    <span
                        v-for="uid in createGroupSelectedIds"
                        :key="'sel-' + uid"
                        class="fw-chat-member-chip text-xs"
                    >{{ selectedMemberLabel(uid) }}</span>
                </div>
                <div class="fw-chat-modal-results surface-ground border-round-xl border-1 surface-border overflow-hidden">
                    <div v-if="createGroupMemberLoading" class="flex justify-content-center py-4">
                        <ProgressSpinner stroke-width="4" style="width: 2rem; height: 2rem" />
                    </div>
                    <ul v-else class="list-none m-0 p-2 max-h-12rem overflow-y-auto">
                        <li
                            v-for="u in createGroupMemberResults"
                            :key="u.user_id"
                            class="fw-chat-modal-row flex align-items-center gap-2 p-2 border-round-lg cursor-pointer"
                            @click="toggleCreateGroupMember(u)"
                        >
                            <Checkbox
                                :model-value="isCreateGroupMemberSelected(u.user_id)"
                                :binary="true"
                                @click.stop
                                @update:model-value="() => toggleCreateGroupMember(u)"
                            />
                            <Avatar v-bind="userListAvatarProps(u)" shape="circle" size="normal" class="flex-shrink-0" />
                            <div class="min-w-0 flex-1">
                                <div class="font-medium text-sm">{{ u.nama }}</div>
                                <div class="text-xs text-color-secondary">@{{ u.username }}</div>
                            </div>
                        </li>
                    </ul>
                </div>
            </div>
            <template #footer>
                <Button label="Batal" severity="secondary" outlined @click="showCreateGroupDialog = false" />
                <Button
                    label="Buat grup"
                    icon="pi pi-check"
                    :loading="createGroupSubmitting"
                    :disabled="!createGroupName.trim() || createGroupSelectedIds.length < 1"
                    @click="submitCreateGroup"
                />
            </template>
        </AppModalDialog>

        <!-- Info grup + kelola anggota -->
        <AppModalDialog
            v-model:visible="showGroupInfoDialog"
            variant="info"
            icon="pi pi-users"
            :title="activeConv?.title || 'Info grup'"
            subtitle="Anggota dan pengaturan grup"
            size="form"
            maximizable
            dialog-class="fw-chat-dialog fw-chat-dialog--group"
            @hide="revokeGroupAvatarBlob"
        >
            <div class="fw-chat-group-form">
                <div class="fw-chat-group-form__hero">
                    <div class="fw-chat-group-avatar-ring">
                        <Avatar
                            v-bind="groupFormAvatarProps"
                            shape="circle"
                            size="xlarge"
                        />
                        <label
                            v-if="canEditGroupProfile"
                            class="fw-chat-group-avatar-upload"
                            aria-label="Ubah foto grup"
                        >
                            <i class="pi pi-camera" aria-hidden="true" />
                            <input
                                type="file"
                                accept="image/png,image/jpeg,image/gif,image/webp"
                                class="fw-chat-group-avatar-input"
                                @change="onGroupAvatarSelect"
                            />
                        </label>
                    </div>
                    <div class="fw-chat-group-form__hero-text min-w-0">
                        <div class="fw-chat-group-form__title">{{ groupForm.name || activeConv?.title || 'Grup' }}</div>
                        <div v-if="activeConv?.member_count" class="fw-chat-group-form__meta">
                            {{ activeConv.member_count }} anggota
                        </div>
                    </div>
                </div>

                <section v-if="canEditGroupProfile" class="fw-chat-group-form__section">
                    <h3 class="fw-chat-group-form__section-title">Profil grup</h3>
                    <div class="fw-chat-group-form__fields">
                        <div class="fw-chat-group-form__field">
                            <label for="fw-chat-group-name" class="fw-chat-group-form__label">Nama grup</label>
                            <InputText
                                id="fw-chat-group-name"
                                v-model="groupForm.name"
                                class="w-full"
                                maxlength="255"
                                placeholder="Nama grup…"
                            />
                        </div>
                        <div class="fw-chat-group-form__field">
                            <label for="fw-chat-group-desc" class="fw-chat-group-form__label">Deskripsi</label>
                            <Textarea
                                id="fw-chat-group-desc"
                                v-model="groupForm.description"
                                class="w-full"
                                rows="2"
                                auto-resize
                                placeholder="Deskripsi singkat (opsional)…"
                            />
                        </div>
                        <div
                            v-if="groupAvatarPreviewUrl && !groupAvatarRemove"
                            class="fw-chat-group-form__avatar-actions"
                        >
                            <Button
                                label="Hapus foto"
                                icon="pi pi-trash"
                                size="small"
                                severity="secondary"
                                text
                                @click="clearGroupAvatar"
                            />
                        </div>
                    </div>
                </section>
                <section v-else-if="groupForm.description" class="fw-chat-group-form__section">
                    <h3 class="fw-chat-group-form__section-title">Deskripsi</h3>
                    <p class="fw-chat-group-form__description">{{ groupForm.description }}</p>
                </section>

                <section class="fw-chat-group-form__section">
                    <h3 class="fw-chat-group-form__section-title">Anggota</h3>
                    <ProgressSpinner
                        v-if="groupParticipantsLoading"
                        stroke-width="4"
                        class="fw-chat-spinner-sm"
                    />
                    <ul v-else class="fw-chat-group-form__list">
                        <li
                            v-for="p in groupParticipants"
                            :key="p.user_id"
                            class="fw-chat-participant-row flex align-items-center gap-2"
                        >
                            <Avatar v-bind="userListAvatarProps(p)" shape="circle" size="normal" />
                            <div class="flex-1 min-w-0">
                                <div class="fw-chat-modal-title text-sm">{{ p.nama || p.username }}</div>
                                <div class="fw-chat-modal-desc">
                                    {{ p.role === 'admin' ? 'Admin' : 'Anggota' }}
                                </div>
                            </div>
                            <Button
                                v-if="isGroupAdmin && p.role !== 'admin' && can('participant_remove') && String(p.user_id) !== String(myUserId)"
                                icon="pi pi-user-minus"
                                rounded
                                text
                                size="small"
                                severity="danger"
                                aria-label="Keluarkan anggota"
                                @click="removeGroupMember(p)"
                            />
                        </li>
                    </ul>
                </section>

                <section
                    v-if="isGroupAdmin && (can('participant_invite') || hasDirectAddPermission)"
                    class="fw-chat-group-form__section"
                >
                    <h3 class="fw-chat-group-form__section-title">Undang anggota</h3>
                    <IconField class="w-full">
                        <InputIcon><i class="pi pi-search" aria-hidden="true" /></InputIcon>
                        <InputText
                            v-model="groupInviteKeyword"
                            class="w-full"
                            placeholder="Cari pengguna…"
                            @input="scheduleGroupInviteSearch"
                        />
                    </IconField>
                    <ul v-if="groupInviteResults.length" class="fw-chat-group-form__list fw-chat-group-form__list--compact">
                        <li
                            v-for="u in groupInviteResults"
                            :key="'inv-' + u.user_id"
                            class="fw-chat-modal-row flex align-items-center gap-2 cursor-pointer"
                            @click="inviteUserToGroup(u)"
                        >
                            <Avatar v-bind="userListAvatarProps(u)" shape="circle" size="normal" />
                            <div class="flex-1 min-w-0">
                                <div class="fw-chat-modal-title text-sm">{{ u.nama }}</div>
                                <div class="fw-chat-modal-desc">@{{ u.username }}</div>
                            </div>
                            <i class="pi pi-user-plus text-color-secondary" aria-hidden="true" />
                        </li>
                    </ul>
                </section>
            </div>
            <template #footer>
                <Button
                    v-if="can('participant_leave')"
                    label="Keluar grup"
                    severity="danger"
                    outlined
                    @click="leaveCurrentGroup"
                />
                <Button label="Tutup" severity="secondary" outlined @click="showGroupInfoDialog = false" />
                <Button
                    v-if="canEditGroupProfile"
                    label="Simpan"
                    icon="pi pi-check"
                    :loading="groupInfoSaving"
                    @click="saveGroupProfile"
                />
            </template>
        </AppModalDialog>
    </div>
</template>
