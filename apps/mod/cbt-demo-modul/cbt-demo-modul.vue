<script setup>
/**
 * CBT Demo Modul — playground fitur framework (notifikasi, inbox, dll.).
 * Layout: sidebar daftar demo + panel form & cuplikan script API.
 */
import { computed, onMounted, ref, watch } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import FwModuleAccessGate from '@/components/ui/FwModuleAccessGate.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';

import './cbt-demo-modul.css';

const MODULE_ID = 'cbt-demo-modul';

// Dispatcher API + RBAC + notifikasi + formatter error
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();

/** User ID akun yang sedang login. */
const myUserId = computed(() => auth.user?.user_id ?? '');
/** Username akun yang sedang login. */
const myUsername = computed(() => auth.user?.username ?? '');

/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Loading daftar demo dari API. */
const loadingDemos = ref(false);
/** Error muat halaman modul. */
const pageError = ref('');
/** Baris katalog demo untuk sidebar. */
const demos = ref([]);
/** ID demo yang sedang dipilih. */
const selectedDemoId = ref(null);

/** Loading kirim notifikasi. */
const sendingNotif = ref(false);
/** Form judul notifikasi demo. */
const notifJudul = ref('Demo Notifikasi CBT');
/** Form isi notifikasi demo. */
const notifPesan = ref('Ini pesan notifikasi uji coba dari modul CBT Demo.');
/** Form jenis notifikasi demo. */
const notifJenis = ref('info');

/** Loading kirim inbox demo. */
const sendingInbox = ref(false);
/** Loading daftar pengirim inbox demo. */
const loadingSenders = ref(false);
/** Opsi pengirim inbox dari API. */
const senderOptions = ref([]);
/** Pengirim terpilih (objek option Select). */
const inboxSender = ref(null);
/** Subjek pesan inbox demo. */
const inboxSubject = ref('Demo pesan inbox CBT');
/** Isi pesan inbox demo. */
const inboxBody = ref('<p>Halo, ini simulasi pesan masuk dari akun demo.</p>');

/** Demo yang sedang aktif di panel kanan. */
const activeDemo = computed(() => demos.value.find((d) => d.id === selectedDemoId.value) ?? null);

/** Opsi jenis notifikasi untuk Select. */
const jenisOptions = [
    { label: 'Info', value: 'info' },
    { label: 'Sukses', value: 'success' },
    { label: 'Peringatan', value: 'warning' },
    { label: 'Bahaya', value: 'danger' },
];

/** Cuplikan script API untuk demo notifikasi. */
const notifScript = computed(() => {
    const payload = {
        judul: notifJudul.value,
        pesan: notifPesan.value,
        jenis: notifJenis.value,
    };
    return `// Kirim notifikasi ke user yang sedang login
const res = await module('${MODULE_ID}', 'demo', 'send_notifikasi', ${JSON.stringify(payload, null, 2)});

// Response sukses: res.result.ok === true
// Cek ikon lonceng di header aplikasi`;
});

/** Cuplikan script API untuk demo inbox. */
const inboxScript = computed(() => {
    const payload = {
        sender_username: inboxSender.value?.username ?? 'akun.demo',
        subject: inboxSubject.value,
        body: inboxBody.value,
    };
    return `// Kirim pesan inbox ke user yang sedang login
// Pengirim: salah satu akun demo (akun.demo … akun4.demo)
const res = await module('${MODULE_ID}', 'demo', 'send_inbox', ${JSON.stringify(payload, null, 2)});

// Response sukses: res.result.ok === true
// Buka modul Pesan / Inbox untuk melihat pesan masuk`;
});

/** Muat katalog demo dari handler. */
async function loadDemos() {
    loadingDemos.value = true;
    pageError.value = '';
    try {
        const res = await module(MODULE_ID, 'data', 'list', {});
        demos.value = unwrapList(res.result);
        if (!selectedDemoId.value && demos.value.length > 0) {
            selectedDemoId.value = demos.value[0].id;
        }
    } catch (e) {
        pageError.value = formatUserFacingError(e);
    } finally {
        loadingDemos.value = false;
    }
}

/** Muat picklist pengirim inbox demo. */
async function loadSenders() {
    loadingSenders.value = true;
    try {
        const res = await module(MODULE_ID, 'demo', 'sender_list', {});
        senderOptions.value = unwrapList(res.result).map((row) => ({
            ...row,
            label: `${row.username} — ${row.nama ?? row.username}`,
        }));
        if (!inboxSender.value && senderOptions.value.length > 0) {
            inboxSender.value = senderOptions.value[0];
        }
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        loadingSenders.value = false;
    }
}

/** Pilih demo di sidebar. */
function selectDemo(id) {
    selectedDemoId.value = id;
}

/** Eksekusi demo kirim notifikasi. */
async function runNotifikasiDemo() {
    if (!can('demo_send_notifikasi')) return;
    sendingNotif.value = true;
    try {
        const res = await module(MODULE_ID, 'demo', 'send_notifikasi', {
            judul: notifJudul.value,
            pesan: notifPesan.value,
            jenis: notifJenis.value,
        });
        toast.success(res.message || res.result?.message || 'Notifikasi terkirim');
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        sendingNotif.value = false;
    }
}

/** Eksekusi demo kirim inbox. */
async function runInboxDemo() {
    if (!can('demo_send_inbox')) return;
    if (!inboxSender.value?.username) {
        toast.error('Pilih pengirim terlebih dahulu');
        return;
    }
    sendingInbox.value = true;
    try {
        const res = await module(MODULE_ID, 'demo', 'send_inbox', {
            sender_username: inboxSender.value.username,
            subject: inboxSubject.value,
            body: inboxBody.value,
        });
        toast.success(res.message || res.result?.message || 'Pesan inbox terkirim');
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        sendingInbox.value = false;
    }
}

watch(selectedDemoId, (id) => {
    if (id === 'inbox' && senderOptions.value.length === 0) {
        loadSenders();
    }
});

onMounted(() => {
    loadDemos();
});
</script>

<template>
    <div class="module-cbt-demo-modul">
        <FwModuleAccessGate :module-id="MODULE_ID" action-id="data_list">
            <AppPageAlert v-if="pageError" severity="danger" :message="pageError" class="m-3" />

            <div v-else class="cdm-root">
                <aside class="cdm-sidebar" aria-label="Daftar demo">
                    <div class="cdm-sidebar-head">
                        <h2 class="cdm-sidebar-title">Demo Fitur</h2>
                        <p class="cdm-sidebar-sub">
                            Pilih skenario demo di kiri, lalu uji form &amp; script di panel kanan.
                        </p>
                    </div>

                    <div v-if="loadingDemos" class="cdm-empty">
                        <ProgressSpinner style="width: 2rem; height: 2rem" stroke-width="4" />
                    </div>

                    <div v-else class="cdm-demo-list">
                        <button
                            v-for="item in demos"
                            :key="item.id"
                            type="button"
                            class="cdm-demo-item"
                            :class="{ 'cdm-demo-item--active': selectedDemoId === item.id }"
                            :aria-pressed="selectedDemoId === item.id"
                            @click="selectDemo(item.id)"
                        >
                            <span class="cdm-demo-item__icon" aria-hidden="true">
                                <i :class="item.icon || 'pi pi-play'" />
                            </span>
                            <span>
                                <div class="cdm-demo-item__title">{{ item.title }}</div>
                                <div class="cdm-demo-item__sub">{{ item.subtitle }}</div>
                            </span>
                        </button>
                    </div>
                </aside>

                <main class="cdm-main">
                    <div v-if="!activeDemo" class="cdm-empty">
                        <i class="pi pi-list" aria-hidden="true" />
                        <p>Pilih demo dari daftar di sebelah kiri.</p>
                    </div>

                    <div v-else class="cdm-panel">
                        <header class="cdm-panel-head">
                            <h1 class="cdm-panel-title">{{ activeDemo.title }}</h1>
                            <p class="cdm-panel-desc">{{ activeDemo.subtitle }}</p>
                            <Message severity="info" variant="simple" size="small" class="mt-2">
                                Target demo: akun Anda yang sedang login
                                <strong v-if="myUsername"> ({{ myUsername }})</strong>
                                <span v-if="myUserId" class="text-xs opacity-70"> — ID: {{ myUserId }}</span>
                            </Message>
                        </header>

                        <!-- Demo 1: Notifikasi -->
                        <template v-if="activeDemo.id === 'notifikasi'">
                            <section class="cdm-card" aria-labelledby="cdm-form-notif">
                                <h3 id="cdm-form-notif" class="cdm-card-title">Form Demo</h3>
                                <div class="cdm-form-grid">
                                    <div class="cdm-field">
                                        <label for="cdm-notif-judul">Judul</label>
                                        <InputText id="cdm-notif-judul" v-model="notifJudul" class="w-full" />
                                    </div>
                                    <div class="cdm-field">
                                        <label for="cdm-notif-jenis">Jenis</label>
                                        <Select
                                            id="cdm-notif-jenis"
                                            v-model="notifJenis"
                                            :options="jenisOptions"
                                            option-label="label"
                                            option-value="value"
                                            class="w-full"
                                        />
                                    </div>
                                    <div class="cdm-field">
                                        <label for="cdm-notif-pesan">Pesan</label>
                                        <Textarea id="cdm-notif-pesan" v-model="notifPesan" rows="4" class="w-full" auto-resize />
                                    </div>
                                    <div class="cdm-actions">
                                        <Button
                                            label="Kirim Notifikasi"
                                            icon="pi pi-bell"
                                            :loading="sendingNotif"
                                            :disabled="!can('demo_send_notifikasi')"
                                            @click="runNotifikasiDemo"
                                        />
                                    </div>
                                </div>
                            </section>

                            <section class="cdm-card" aria-labelledby="cdm-script-notif">
                                <h3 id="cdm-script-notif" class="cdm-card-title">Script API</h3>
                                <pre class="cdm-script">{{ notifScript }}</pre>
                            </section>
                        </template>

                        <!-- Demo 2: Inbox -->
                        <template v-else-if="activeDemo.id === 'inbox'">
                            <section class="cdm-card" aria-labelledby="cdm-form-inbox">
                                <h3 id="cdm-form-inbox" class="cdm-card-title">Form Demo</h3>
                                <div class="cdm-form-grid">
                                    <div class="cdm-field">
                                        <label for="cdm-inbox-sender">Pengirim (Select)</label>
                                        <Select
                                            id="cdm-inbox-sender"
                                            v-model="inboxSender"
                                            :options="senderOptions"
                                            option-label="label"
                                            placeholder="Memuat daftar pengirim…"
                                            :loading="loadingSenders"
                                            class="w-full"
                                        />
                                    </div>
                                    <div class="cdm-field">
                                        <label for="cdm-inbox-subject">Subjek</label>
                                        <InputText id="cdm-inbox-subject" v-model="inboxSubject" class="w-full" />
                                    </div>
                                    <div class="cdm-field">
                                        <label for="cdm-inbox-body">Isi pesan (HTML)</label>
                                        <Textarea id="cdm-inbox-body" v-model="inboxBody" rows="5" class="w-full" auto-resize />
                                    </div>
                                    <div class="cdm-actions">
                                        <Button
                                            label="Kirim Pesan Inbox"
                                            icon="pi pi-inbox"
                                            :loading="sendingInbox"
                                            :disabled="!can('demo_send_inbox')"
                                            @click="runInboxDemo"
                                        />
                                    </div>
                                </div>
                            </section>

                            <section class="cdm-card" aria-labelledby="cdm-script-inbox">
                                <h3 id="cdm-script-inbox" class="cdm-card-title">Script API</h3>
                                <pre class="cdm-script">{{ inboxScript }}</pre>
                            </section>
                        </template>
                    </div>
                </main>
            </div>
        </FwModuleAccessGate>
    </div>
</template>
