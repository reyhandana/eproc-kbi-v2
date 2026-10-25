<script setup>
/**
 * Penjelasan sistem: alur, katalog modul, dan peran aktor.
 */
import { computed, onMounted, ref } from 'vue';
import InputText from 'primevue/inputtext';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useAuthStore } from '@/stores/auth';
import { useUtils } from '@/composables/useUtils';
import FlowBoard from './components/FlowBoard.vue';
import {
    ACTORS,
    DOMAIN_FLOWS,
    GROUP_ORDER,
    MAIN_FLOW,
    MODULES,
    SECTIONS,
    TONE_LEGEND,
    modulesForActor,
} from './content.js';
import './presentation.css';

/** ID modul = folder, dispatcher, dan RBAC. */
const MODULE_ID = 'presentation';

/** Label tempat modul tampil. */
const SURFACE_LABEL = {
    menu: 'Menu',
    panel: 'Tab',
    framework: 'Framework',
};

// Dispatcher, pesan galat, dan metadata menu.
const { module } = useApi();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();

/** Cari metadata modul di pohon boot. */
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

/** Metadata fw_modules untuk judul. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Penjelasan Sistem');
/** Subjudul halaman. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim()
    || 'Peta alur kerja, daftar modul, dan peran tiap aktor.');
/** Nama grup menu. */
const breadcrumbGroup = computed(() => {
    const head = String(fwModule.value?.menu ?? '').split('/')[0];
    const parts = head.split(';');
    return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim() || 'Penjelasan';
});

/** Galat saat izin baca gagal. */
const pageError = ref('');
/** Halaman siap setelah izin dikonfirmasi. */
const ready = ref(false);
/** Kata kunci saringan katalog. */
const keyword = ref('');
/** Kelompok katalog yang sedang dipilih. Kosong = semua. */
const groupFilter = ref('');
/** Aktor yang kartunya sedang dibuka. */
const actorId = ref('unit-pemohon');

/** Pilihan aktor pada daftar modul. */
const actorOptions = computed(() => ACTORS.map((actor) => ({
    id: actor.id,
    label: actor.name,
})));

/** Aktor yang sedang dipilih. */
const activeActor = computed(() => ACTORS.find((actor) => actor.id === actorId.value) ?? null);

/** Modul aktor terpilih, dikelompokkan. */
const actorGroups = computed(() => groupOf(modulesForActor(actorId.value)));

/** Katalog setelah saringan kata kunci dan kelompok. */
const catalogGroups = computed(() => {
    const q = keyword.value.trim().toLowerCase();
    const rows = MODULES.filter((item) => {
        if (groupFilter.value && item.group !== groupFilter.value) return false;
        if (!q) return true;
        return item.id.includes(q)
            || item.name.toLowerCase().includes(q)
            || item.summary.toLowerCase().includes(q);
    });
    return groupOf(rows);
});

/** Jumlah modul pada katalog yang sedang tersaring. */
const catalogCount = computed(() => catalogGroups.value.reduce((sum, group) => sum + group.items.length, 0));

/** Susun modul mengikuti urutan kelompok. */
function groupOf(rows) {
    const buckets = new Map();
    for (const item of rows) {
        if (!buckets.has(item.group)) buckets.set(item.group, []);
        buckets.get(item.group).push(item);
    }
    return GROUP_ORDER
        .filter((name) => buckets.has(name))
        .map((name) => ({ name, items: buckets.get(name) }));
}

/** Gulir ke bagian halaman. */
function scrollToSection(id) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** Buka daftar modul milik aktor lalu gulir ke bagian itu. */
function chooseActor(id) {
    actorId.value = id;
    scrollToSection('modul-aktor');
}

/** Label singkat tempat modul. */
function surfaceLabel(surface) {
    return SURFACE_LABEL[surface] || 'Menu';
}

/** Pastikan pengguna berhak membuka penjelasan. */
async function loadPage() {
    pageError.value = '';
    try {
        await module(MODULE_ID, 'data', 'list', {});
        ready.value = true;
    } catch (error) {
        pageError.value = formatUserFacingError(error);
    }
}

onMounted(loadPage);
</script>

<template>
    <div class="module-presentation">
        <AppPageAlert v-if="pageError" class="pr-page-alert">{{ pageError }}</AppPageAlert>
        <div v-if="!ready && !pageError" class="pr-loading">
            <ProgressSpinner style="width: 2.5rem; height: 2.5rem" stroke-width="4" />
        </div>

        <div v-if="ready" class="pr-scroll">
            <header class="pr-hero">
                <nav class="pr-crumb" aria-label="Jejak halaman">
                    <i class="pi pi-home" aria-hidden="true" />
                    <span>{{ breadcrumbGroup }}</span>
                    <i class="pi pi-angle-right" aria-hidden="true" />
                    <span>{{ moduleTitle }}</span>
                </nav>
                <div class="pr-hero__row">
                    <span class="pr-hero__tile" aria-hidden="true"><i class="pi pi-sitemap" /></span>
                    <div>
                        <h1>{{ moduleTitle }}</h1>
                        <p>{{ moduleSubtitle }}</p>
                    </div>
                </div>
            </header>

            <nav class="pr-nav" aria-label="Bagian penjelasan">
                <button
                    v-for="section in SECTIONS"
                    :key="section.id"
                    type="button"
                    @click="scrollToSection(section.id)"
                >
                    {{ section.label }}
                </button>
            </nav>

            <section id="ringkasan" class="pr-section">
                <h2>Ringkasan sistem</h2>
                <p>
                    E-Procurement Integra mencatat kebutuhan sampai serah terima dalam satu rangkaian dokumen.
                    Unit menyusun rencana dan permintaan. Setelah disetujui, tim pengadaan membentuk paket,
                    menjalankan tahap pemilihan, menetapkan pemenang, lalu menyerahkan pelaksanaan ke kontrak.
                    Penyedia hanya melihat undangan dan pekerjaan yang ditujukan kepada mereka.
                </p>
                <p>
                    Setiap layar adalah modul tersendiri. Modul berbagi dokumen yang sama
                    (rencana, permintaan, paket, kontrak), sehingga satu perubahan status terbaca di layar berikutnya.
                </p>
                <div class="pr-stats">
                    <article>
                        <span>Modul</span>
                        <strong>{{ MODULES.length }}</strong>
                    </article>
                    <article>
                        <span>Aktor</span>
                        <strong>{{ ACTORS.length }}</strong>
                    </article>
                    <article>
                        <span>Diagram alur</span>
                        <strong>{{ 1 + DOMAIN_FLOWS.length }}</strong>
                    </article>
                    <article>
                        <span>Kelompok</span>
                        <strong>{{ GROUP_ORDER.length }}</strong>
                    </article>
                </div>
                <ol class="pr-steps">
                    <li>Admin menyiapkan master, metode, tahap, dan alur persetujuan.</li>
                    <li>Unit mencatat RKAP dan RUP, lalu mengajukan paket rencana.</li>
                    <li>Unit membuat Purchase Request dari kebutuhan yang disetujui.</li>
                    <li>Approver menyetujui, mengembalikan, atau menolak.</li>
                    <li>Tim pengadaan menyusun Procurement Request dan paket.</li>
                    <li>Tahap berjalan sesuai metode: tender, penunjukan, atau pengadaan langsung.</li>
                    <li>Evaluasi dan penetapan memilih pemenang.</li>
                    <li>Kontrak dilaksanakan, dibayar, diserahterimakan, lalu kinerjanya dinilai.</li>
                </ol>
            </section>

            <section id="alur-utama" class="pr-section">
                <h2>Alur utama</h2>
                <p>{{ MAIN_FLOW.lead }}</p>
                <ul class="pr-legend">
                    <li v-for="item in TONE_LEGEND" :key="item.tone">
                        <i :data-tone="item.tone" aria-hidden="true" />
                        {{ item.label }}
                    </li>
                </ul>
                <FlowBoard :graph="MAIN_FLOW" height="40rem" />
            </section>

            <section id="alur-domain" class="pr-section">
                <h2>Alur per bidang</h2>
                <p>
                    Setiap bidang di bawah memakai diagram yang sama. Nama di dalam kotak adalah modul yang membuka pekerjaan itu.
                    Cabang ke samping adalah jalur khusus, misalnya perbaikan atau portal penyedia.
                </p>
                <article v-for="flow in DOMAIN_FLOWS" :key="flow.id" class="pr-flow-block">
                    <h3>{{ flow.title }}</h3>
                    <p>{{ flow.lead }}</p>
                    <FlowBoard :graph="flow" height="32rem" />
                </article>
            </section>

            <section id="modul" class="pr-section">
                <h2>Semua modul</h2>
                <p>
                    Daftar berikut mengikuti folder modul yang ada di sistem.
                    <strong>Menu</strong> dibuka dari menu samping.
                    <strong>Tab</strong> terbuka dari daftar atau detail, misalnya form dan profil.
                    <strong>Framework</strong> adalah layar pendukung akun, izin, dan alat pengembang.
                </p>
                <div class="pr-filters">
                    <InputText
                        v-model="keyword"
                        size="small"
                        placeholder="Cari nama atau kode modul"
                        aria-label="Cari modul"
                    />
                    <div class="pr-chips" role="group" aria-label="Saring kelompok">
                        <button
                            type="button"
                            :class="{ 'is-on': groupFilter === '' }"
                            @click="groupFilter = ''"
                        >
                            Semua
                        </button>
                        <button
                            v-for="name in GROUP_ORDER"
                            :key="name"
                            type="button"
                            :class="{ 'is-on': groupFilter === name }"
                            @click="groupFilter = name"
                        >
                            {{ name }}
                        </button>
                    </div>
                </div>
                <p class="pr-count">{{ catalogCount }} modul</p>
                <p v-if="catalogCount === 0" class="pr-empty">Tidak ada modul yang cocok dengan saringan.</p>
                <article v-for="group in catalogGroups" :key="group.name" class="pr-group">
                    <h3>{{ group.name }}</h3>
                    <ul>
                        <li v-for="item in group.items" :key="item.id">
                            <div class="pr-mod__head">
                                <strong>{{ item.name }}</strong>
                                <span class="pr-pill">{{ surfaceLabel(item.surface) }}</span>
                            </div>
                            <code>{{ item.id }}</code>
                            <p>{{ item.summary }}</p>
                        </li>
                    </ul>
                </article>
            </section>

            <section id="aktor" class="pr-section">
                <h2>Aktor</h2>
                <p>
                    Aktor adalah grup pengguna. Satu orang dapat memiliki lebih dari satu grup.
                    Pilih kartu untuk melihat modul yang menjadi wilayah kerja aktor itu.
                    Izin yang benar-benar aktif tetap mengikuti grup pada akun, bukan daftar ini saja.
                </p>
                <div class="pr-actors">
                    <button
                        v-for="actor in ACTORS"
                        :key="actor.id"
                        type="button"
                        class="pr-actor"
                        :class="{ 'is-on': actor.id === actorId }"
                        @click="chooseActor(actor.id)"
                    >
                        <span class="pr-actor__name">{{ actor.name }}</span>
                        <code>{{ actor.id }}</code>
                        <p>{{ actor.summary }}</p>
                        <ul>
                            <li v-for="task in actor.does" :key="task">{{ task }}</li>
                        </ul>
                    </button>
                </div>
            </section>

            <section id="modul-aktor" class="pr-section">
                <h2>Modul per aktor</h2>
                <p>
                    Pengembang melihat seluruh modul. Aktor lain melihat modul perannya
                    ditambah layar akun yang dipakai semua pengguna, seperti profil dan notifikasi.
                </p>
                <Select
                    v-model="actorId"
                    :options="actorOptions"
                    option-label="label"
                    option-value="id"
                    filter
                    size="small"
                    placeholder="Pilih aktor"
                    class="pr-actor-select"
                    aria-label="Pilih aktor"
                />
                <template v-if="activeActor">
                    <h3 class="pr-actor-title">{{ activeActor.name }}</h3>
                    <p>{{ activeActor.summary }}</p>
                    <article v-for="group in actorGroups" :key="group.name" class="pr-group">
                        <h3>{{ group.name }}</h3>
                        <ul>
                            <li v-for="item in group.items" :key="item.id">
                                <div class="pr-mod__head">
                                    <strong>{{ item.name }}</strong>
                                    <span class="pr-pill">{{ surfaceLabel(item.surface) }}</span>
                                </div>
                                <code>{{ item.id }}</code>
                                <p>{{ item.summary }}</p>
                            </li>
                        </ul>
                    </article>
                </template>
            </section>
        </div>
    </div>
</template>
