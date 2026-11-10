<script setup>
import axios from 'axios';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { unwrapApiBody } from '@/utils/crypto';
import { formatUserFacingError } from '@/utils/userErrors';
/** Ilustrasi hero, jaringan pengadaan terintegrasi. */
import heroArt from '../../img/Futuristic Procurement Network Hub (2).png';
/** Logo wordmark untuk header portal (latar terang). */
import brandLogo from '../../img/ChatGPT Image Oct 26, 2026, 10_29_06 PM-1.png';

/** Modul pemilik katalog publik. */
const MODULE_ID = 'portal-publik';

/** Kontak resmi Integra Indonesia (topbar + footer `/front`). */
const portalContact = {
    email: 'info@integraindonesia.co.id',
    telp: '0274-5304851',
    telHref: '+622745304851',
    alamat: 'Cokro Square Kav. K, Jl. HOS Cokroaminoto No. 124, Tegalrejo, Yogyakarta',
};

/** Slug URL ke id halaman pada template. */
const PAGE_BY_SLUG = {
    pengadaan: 'procurements',
    pengumuman: 'announcements',
    kebijakan: 'policy',
    blacklist: 'blacklist',
    syarat: 'terms',
    daftar: 'register',
    masuk: 'login',
};

/** Id halaman ke slug. Beranda tidak memakai segmen. */
const SLUG_BY_PAGE = {
    home: '',
    procurements: 'pengadaan',
    announcements: 'pengumuman',
    policy: 'kebijakan',
    blacklist: 'blacklist',
    terms: 'syarat',
    register: 'daftar',
    login: 'masuk',
};

/** Menu atas, sama dengan mockup. */
const navItems = [
    { id: 'home', name: 'Beranda' },
    { id: 'procurements', name: 'Daftar Pengadaan' },
    { id: 'announcements', name: 'Pengumuman' },
    { id: 'policy', name: 'Kebijakan Vendor' },
    { id: 'blacklist', name: 'Blacklist' },
];

/** Judul tiap segmen. */
const titles = {
    home: 'Beranda',
    procurements: 'Daftar Pengadaan',
    announcements: 'Pengumuman',
    policy: 'Kebijakan Vendor',
    blacklist: 'Daftar Hitam (Blacklist)',
    terms: 'Syarat & Ketentuan',
    register: 'Registrasi Vendor',
    login: 'Masuk Vendor',
};

/** Kalimat pengantar di bawah judul. */
const descriptions = {
    procurements: 'Jelajahi pengadaan yang dipublikasikan dan temukan peluang sesuai klasifikasi usaha Anda.',
    announcements: 'Informasi resmi, pembaruan kegiatan, dan pemberitahuan seputar proses pengadaan.',
    policy: 'Pedoman kerja sama, tata kelola, serta ketentuan umum yang berlaku bagi vendor.',
    blacklist: 'Informasi pembatasan partisipasi vendor sesuai kebijakan pengadaan.',
    terms: 'Ketentuan umum penggunaan sistem dan kewajiban bagi seluruh pengguna portal.',
    register: 'Buat akun vendor untuk memulai proses registrasi dan partisipasi pengadaan.',
    login: 'Akses akun Anda untuk mengelola profil dan kegiatan pengadaan.',
};

const route = useRoute();
const router = useRouter();

/** Pembungkus halaman. Scroll ada di sini karena html/body aplikasi dikunci. */
const portalRoot = ref(null);

/** Id halaman yang sedang dibuka. */
const page = ref('home');
/** Menu layar sempit terbuka. */
const menuOpen = ref(false);
/** Kata kunci daftar pengadaan. */
const procSearch = ref('');
/** Filter status paket. */
const procStatus = ref('');
/** Tab kategori pengumuman. */
const announcementFilter = ref('Semua');
/** Kata kunci daftar hitam. */
const blacklistSearch = ref('');
/** Paket yang sedang dilihat di dialog. */
const selectedProc = ref(null);
/** Pengumuman yang sedang dibaca di dialog. */
const selectedAnnouncement = ref(null);
/** Pesan singkat di pojok bawah. */
const toast = ref('');
/** Isian registrasi. Belum dikirim ke server. `tipe`: badan atau perorangan. */
const form = ref({ tipe: 'badan', company: '', entity: '', npwp: '', name: '', phone: '', email: '', password: '', confirm: '', agree: false });
/** Badan usaha menampilkan isian perusahaan. Perorangan hanya data pribadi. */
const isBadan = computed(() => form.value.tipe === 'badan');
/** Angka beranda. */
const stats = ref({ total: 0, aktif: 0, vendor_terdaftar: '—', pengumuman_tayang: '—' });
/** Paket untuk kartu atau tabel halaman ini. */
const procurements = ref([]);
/** Pengumuman untuk kartu halaman ini. */
const announcements = ref([]);
/** Baris daftar hitam. */
const blacklist = ref([]);
/** Pilihan kategori pengumuman. */
const announcementCategories = ref([]);
/** Artikel kebijakan dari API. */
const policy = ref(null);
/** Artikel syarat dari API. */
const terms = ref(null);

/** Judul header halaman dalam. */
const pageTitle = computed(() => titles[page.value] || 'Beranda');
/** Pengantar header halaman dalam. */
const pageDescription = computed(() => descriptions[page.value] || '');
/** Paket setelah saringan di halaman daftar. */
const filteredProcurements = computed(() => procurements.value.filter((row) => {
    if (procStatus.value && row.status !== procStatus.value) return false;
    if (!procSearch.value) return true;
    return `${row.title} ${row.number} ${row.category}`.toLowerCase().includes(procSearch.value.toLowerCase());
}));
/** Pengumuman pada tab yang dipilih. */
const filteredAnnouncements = computed(() => announcements.value.filter((row) => announcementFilter.value === 'Semua' || row.category === announcementFilter.value));
/** Baris daftar hitam yang cocok dengan kata kunci. */
const filteredBlacklist = computed(() => blacklist.value.filter((row) => `${row.name} ${row.ref}`.toLowerCase().includes(blacklistSearch.value.toLowerCase())));

/** Path /front untuk satu id halaman. */
function pathFor(id) {
    const slug = SLUG_BY_PAGE[id];
    return slug ? `/front/${slug}` : '/front';
}

/** Pindah segmen tanpa memuat ulang aplikasi. Masuk membuka halaman login aplikasi. */
function navigate(next) {
    menuOpen.value = false;
    selectedProc.value = null;
    selectedAnnouncement.value = null;
    if (next === 'login') {
        void router.push({ name: 'login' });
        return;
    }
    const target = pathFor(next);
    if (route.path !== target) {
        void router.push(target);
    }
    scrollPortalTop();
}

/** Gulir portal ke atas. Dokumen utama tidak bisa digulir. */
function scrollPortalTop() {
    portalRoot.value?.scrollTo({ top: 0, behavior: 'smooth' });
}

/** Kosongkan saringan daftar pengadaan. */
function resetFilter() {
    procSearch.value = '';
    procStatus.value = '';
}

/** Kelas warna pil status. */
function statusClass(status) {
    return status === 'Dibuka' ? 'open' : status === 'Ditutup' ? 'closed' : 'soon';
}

/** Buka dialog satu paket. Permintaan detail menambah penghitung tayang. */
async function openDetail(row) {
    selectedProc.value = row;
    const kode = String(row?.number || row?.id || '').trim();
    if (!kode) return;
    try {
        const data = await fetchPublic('pengadaan', 'get', { kode });
        if (selectedProc.value === row && data) selectedProc.value = data;
    } catch {
        /* Dialog tetap memakai baris daftar bila detail gagal dimuat. */
    }
}

/** Buka dialog satu pengumuman yang sudah dimuat. */
function openAnnouncement(row) {
    selectedAnnouncement.value = row;
}

/** Validasi formulir registrasi di halaman. Belum ada pengiriman akun. */
function submitRegister() {
    if (isBadan.value && (!form.value.company || !form.value.entity || !form.value.npwp)) {
        toast.value = 'Lengkapi data perusahaan.';
        return;
    }
    if (form.value.password !== form.value.confirm) {
        toast.value = 'Konfirmasi kata sandi tidak cocok.';
        return;
    }
    if (!form.value.agree) {
        toast.value = 'Silakan setujui syarat dan ketentuan.';
        return;
    }
    toast.value = 'Formulir tervalidasi. Pendaftaran akun belum dihubungkan ke server.';
    form.value = { tipe: 'badan', company: '', entity: '', npwp: '', name: '', phone: '', email: '', password: '', confirm: '', agree: false };
}

/** GET katalog publik. Respons dibaca sebagai result, tanpa JWT. */
async function fetchPublic(option, action, params) {
    const res = await axios.get(`/api/p/${MODULE_ID}/${option}/${action}`, { params });
    return unwrapApiBody(res.data);
}

/** Nomor muat terakhir, agar respons lama tidak menimpa halaman baru. */
let loadSeq = 0;

/** Ambil data sesuai segmen yang sedang dibuka. */
async function loadPage(id) {
    const seq = ++loadSeq;
    try {
        if (id === 'home') {
            const data = await fetchPublic('beranda', 'get');
            if (seq !== loadSeq) return;
            stats.value = data.stats ?? stats.value;
            procurements.value = data.procurements ?? [];
            announcements.value = data.announcements ?? [];
        } else if (id === 'procurements') {
            const data = await fetchPublic('pengadaan', 'list');
            if (seq !== loadSeq) return;
            procurements.value = data.items ?? [];
        } else if (id === 'announcements') {
            const data = await fetchPublic('pengumuman', 'list');
            if (seq !== loadSeq) return;
            announcements.value = data.items ?? [];
            announcementCategories.value = data.categories ?? [];
        } else if (id === 'blacklist') {
            const data = await fetchPublic('blacklist', 'list');
            if (seq !== loadSeq) return;
            blacklist.value = data.items ?? [];
        } else if (id === 'policy') {
            const data = await fetchPublic('kebijakan', 'get');
            if (seq !== loadSeq) return;
            policy.value = data;
        } else if (id === 'terms') {
            const data = await fetchPublic('syarat', 'get');
            if (seq !== loadSeq) return;
            terms.value = data;
        }
    } catch (err) {
        if (seq !== loadSeq) return;
        toast.value = formatUserFacingError(err);
    }
}

/** Selaraskan halaman dengan URL, lalu muat datanya. */
async function syncFromRoute() {
    const slug = typeof route.params.halaman === 'string' ? route.params.halaman : '';
    if (slug === 'masuk') {
        await router.replace({ name: 'login' });
        return;
    }
    if (slug === '') {
        page.value = 'home';
    } else if (PAGE_BY_SLUG[slug]) {
        page.value = PAGE_BY_SLUG[slug];
    } else {
        await router.replace('/front');
        return;
    }
    menuOpen.value = false;
    selectedProc.value = null;
    selectedAnnouncement.value = null;
    document.title = `${titles[page.value] || 'Beranda'} — i-Procurement`;
    scrollPortalTop();
    await loadPage(page.value);
}

watch(() => route.params.halaman, () => { void syncFromRoute(); }, { immediate: true });
watch(toast, () => {
    if (!toast.value) return;
    const current = toast.value;
    setTimeout(() => {
        if (toast.value === current) toast.value = '';
    }, 5000);
});
</script>

<template>
<div ref="portalRoot" class="front-portal">
<div class="topbar"><div class="container"><span>◈ &nbsp; Portal Informasi Pengadaan Terbuka</span><span>✉ {{ portalContact.email }} &nbsp;&nbsp;&nbsp; | &nbsp;&nbsp;&nbsp; Tel: {{ portalContact.telp }}</span></div></div>
  <header class="nav"><div class="container nav-inner">
    <div class="brand" @click="navigate('home')"><img class="brand-logo" :src="brandLogo" alt="i-Procurement" /></div>
    <nav class="navlinks" :class="{'mobile-open':menuOpen}"><button v-for="n in navItems" :key="n.id" :class="{active:page===n.id||(n.id==='policy'&&['blacklist','terms'].includes(page))}" @click="navigate(n.id)">{{n.name}}</button></nav>
    <div class="nav-actions"><button class="btn btn-outline" @click="navigate('login')">Masuk</button><button class="btn btn-primary" @click="navigate('register')">Daftar Vendor →</button></div>
    <button type="button" class="mobile-menu" aria-label="Menu" @click="menuOpen=!menuOpen">☰</button>
  </div></header>

  <main v-if="page==='home'">
    <section class="hero"><div class="container hero-grid"><div><span class="eyebrow">PENGADAAN TRANSPARAN & TERINTEGRASI</span><h1>Membangun kemitraan melalui pengadaan yang lebih terbuka.</h1><p>Temukan peluang pengadaan, ikuti proses seleksi, dan bangun kerja sama bisnis yang berkelanjutan melalui satu portal e-Procurement.</p><div class="hero-btns"><button class="btn btn-primary" style="background:#e1faff;color:#06417b" @click="navigate('procurements')">Jelajahi Pengadaan <span>↗</span></button><button class="btn btn-ghost" @click="navigate('register')">Menjadi Vendor →</button></div><div class="hero-meta"><span>✓ &nbsp; Proses transparan</span><span>✓ &nbsp; Akses mudah</span><span>✓ &nbsp; Terintegrasi</span></div></div><img class="hero-art" :src="heroArt" alt="Jaringan pengadaan terintegrasi" width="1000" height="779" fetchpriority="high" /></div></section>
    <section class="section" style="padding-bottom:40px"><div class="container"><div class="stat-grid"><div class="stat"><span class="icon">▤</span><strong>{{stats.total}}</strong><small>Total Pengadaan Terpublikasi</small></div><div class="stat"><span class="icon">◷</span><strong>{{stats.aktif}}</strong><small>Pengadaan Aktif</small></div><div class="stat"><span class="icon">♧</span><strong>{{stats.vendor_terdaftar}}</strong><small>Vendor Aktif</small></div><div class="stat"><span class="icon">✓</span><strong>{{stats.pengumuman_tayang}}</strong><small>Pengumuman Tayang</small></div></div></div></section>
    <section class="section section-alt"><div class="container"><div class="section-heading"><div><span class="kicker">OPPORTUNITY</span><h2>Peluang pengadaan terbaru</h2><p class="section-sub">Temukan paket pengadaan yang sesuai dengan bidang usaha Anda.</p></div><button class="btn btn-outline" @click="navigate('procurements')">Lihat Semua Pengadaan →</button></div><div class="cards"><div class="proc-card" v-for="item in procurements.slice(0,3)" :key="item.id"><div class="card-tags"><span class="tag" :class="statusClass(item.status)">{{item.status}}</span><span class="tag">{{item.method}}</span></div><h3>{{item.title}}</h3><span class="code">{{item.number}}</span><div class="proc-bottom"><div><span>Batas Penawaran</span><b>{{item.deadline}}</b></div><button class="text-link" @click="openDetail(item)">Detail →</button></div></div></div></div></section>
    <section class="section"><div class="container"><div class="section-heading"><div><span class="kicker">MENGAPA BERGABUNG</span><h2>Satu portal, lebih banyak peluang</h2><p class="section-sub">Pengalaman procurement yang dirancang agar lebih sederhana dan akuntabel.</p></div></div><div class="features"><div class="feature"><div class="feature-icon">◎</div><h3>Informasi Terpusat</h3><p>Akses pengumuman, daftar pengadaan, dan jadwal proses dalam satu tempat.</p></div><div class="feature"><div class="feature-icon">◇</div><h3>Proses yang Transparan</h3><p>Pantau status setiap kesempatan pengadaan dengan informasi yang konsisten.</p></div><div class="feature"><div class="feature-icon">↗</div><h3>Peluang Kemitraan</h3><p>Daftarkan perusahaan Anda dan jelajahi kesempatan kerja sama yang relevan.</p></div></div></div></section>
    <section class="section section-alt"><div class="container"><div class="section-heading"><div><span class="kicker">INFORMASI TERKINI</span><h2>Pengumuman & informasi</h2><p class="section-sub">Pembaruan penting dari tim procurement.</p></div><button class="btn btn-outline" @click="navigate('announcements')">Semua Pengumuman →</button></div><div class="announcements"><div class="announcement" v-for="a in announcements.slice(0,2)" :key="a.id" @click="openAnnouncement(a)"><img v-if="a.cover" :src="a.cover" alt="" class="ann-cover"><span class="date">{{a.date}} · {{a.category}}</span><h3>{{a.title}}</h3><p>{{a.summary}}</p><button class="text-link">Baca selengkapnya →</button></div></div></div></section>
    <section class="section"><div class="container"><div class="cta"><div><h2>Siap menjadi mitra pengadaan kami?</h2><p>Registrasikan usaha Anda dan mulai jelajahi kesempatan yang tersedia.</p></div><button class="btn" style="background:white;color:var(--primary);white-space:nowrap" @click="navigate('register')">Registrasi Vendor Sekarang →</button></div></div></section>
  </main>

  <template v-else>
    <div class="page-header"><div class="container"><div class="breadcrumb"><a @click="navigate('home')" style="cursor:pointer">Beranda</a> &nbsp; / &nbsp; <b>{{pageTitle}}</b></div><h1>{{pageTitle}}</h1><p>{{pageDescription}}</p></div></div>
    <section class="page-section"><div class="container">
      <template v-if="page==='procurements'"><div class="filterbox filterbox-proc"><div class="field"><label>Cari Pengadaan</label><input class="input" v-model="procSearch" placeholder="Nama paket atau nomor pengadaan..." /></div><div class="field"><label>Status</label><select class="input" v-model="procStatus"><option value="">Semua Status</option><option>Dibuka</option><option>Akan Datang</option><option>Ditutup</option></select></div><div class="field field-action"><label aria-hidden="true">&nbsp;</label><button type="button" class="btn btn-outline" @click="resetFilter">Reset</button></div></div><div class="result-top"><span>Menampilkan <b>{{filteredProcurements.length}}</b> paket pengadaan</span><span>Hanya tender terbuka yang sudah diumumkan</span></div><div v-if="!filteredProcurements.length" class="empty">Tidak ada pengadaan yang cocok dengan pencarian.</div><div v-else class="table-wrap"><table class="list-table"><thead><tr><th>Paket Pengadaan</th><th>Metode</th><th>Batas Penawaran</th><th>Status</th><th></th></tr></thead><tbody><tr v-for="p in filteredProcurements" :key="p.id"><td><strong>{{p.title}}</strong><span class="muted">{{p.number}} · {{p.category}}</span></td><td>{{p.method}}</td><td>{{p.deadline}}</td><td><span class="tag" :class="statusClass(p.status)">{{p.status}}</span></td><td><button class="text-link" @click="openDetail(p)">Detail →</button></td></tr></tbody></table></div></template>
      <template v-else-if="page==='announcements'"><div class="page-tabs"><button :class="{active:announcementFilter==='Semua'}" @click="announcementFilter='Semua'">Semua</button><button v-for="c in announcementCategories" :key="c" :class="{active:announcementFilter===c}" @click="announcementFilter=c">{{c}}</button></div><div class="announcements"><div class="announcement" v-for="a in filteredAnnouncements" :key="a.id" @click="openAnnouncement(a)"><img v-if="a.cover" :src="a.cover" alt="" class="ann-cover"><span class="date">{{a.date}} · {{a.category}}</span><h3>{{a.title}}</h3><p>{{a.summary}}</p><button class="text-link">Baca selengkapnya →</button></div></div><div v-if="!filteredAnnouncements.length" class="empty">Belum ada pengumuman dalam kategori ini.</div></template>
      <template v-else-if="page==='policy'||page==='blacklist'||page==='terms'"><div class="sidebar-layout"><div class="side-nav"><button :class="{sel:page==='policy'}" @click="navigate('policy')">Kebijakan Vendor</button><button :class="{sel:page==='blacklist'}" @click="navigate('blacklist')">Daftar Hitam (Blacklist)</button><button :class="{sel:page==='terms'}" @click="navigate('terms')">Syarat & Ketentuan</button></div><article class="article" v-if="page==='policy' && policy"><h2>{{policy.title}}</h2><p>{{policy.intro}}</p><div class="notice">{{policy.notice}}</div><template v-for="section in policy.sections" :key="section.heading"><h3>{{section.heading}}</h3><ul v-if="section.items"><li v-for="item in section.items" :key="item">{{item}}</li></ul><p v-for="paragraph in section.paragraphs || []" :key="paragraph">{{paragraph}}</p></template></article><article class="article" v-else-if="page==='blacklist'"><h2>Daftar Hitam Vendor</h2><p>Informasi daftar hitam disediakan untuk mendukung integritas dan transparansi proses pengadaan. Data berikut hanyalah <b>contoh tampilan</b>, bukan daftar perusahaan sebenarnya.</p><div class="notice">Tidak ada nama vendor nyata yang ditampilkan dalam prototipe ini.</div><div class="field" style="max-width:330px;margin:22px 0"><label>Cari Vendor</label><input class="input" v-model="blacklistSearch" placeholder="Cari nama vendor atau NPWP..." /></div><div class="table-wrap"><table class="list-table"><thead><tr><th>Nama Vendor</th><th>Nomor Referensi</th><th>Alasan</th><th>Masa Berlaku</th></tr></thead><tbody><tr v-for="b in filteredBlacklist" :key="b.ref"><td><strong>{{b.name}}</strong></td><td>{{b.ref}}</td><td>{{b.reason}}</td><td>{{b.period}}</td></tr><tr v-if="!filteredBlacklist.length"><td colspan="4" style="text-align:center;color:var(--muted)">Tidak ditemukan data.</td></tr></tbody></table></div></article><article class="article" v-else-if="page==='terms' && terms"><h2>{{terms.title}}</h2><p>{{terms.intro}}</p><div class="notice">{{terms.notice}}</div><template v-for="section in terms.sections" :key="section.heading"><h3>{{section.heading}}</h3><p v-for="paragraph in section.paragraphs || []" :key="paragraph">{{paragraph}}</p></template><button class="btn btn-primary" @click="navigate('register')">Saya Mengerti — Daftar Vendor →</button></article></div></template>
      <template v-else-if="page==='register'"><div class="register-layout"><div class="form-panel"><h2>Registrasi Akun Vendor</h2><p>{{ isBadan ? "Isi data penanggung jawab dan perusahaan Anda." : "Isi data pribadi Anda sebagai penyedia perorangan." }} Proses ini merupakan simulasi UI dan belum terhubung ke server.</p><form @submit.prevent="submitRegister"><div class="type-choice" role="radiogroup" aria-label="Tipe vendor"><label :class="{on: form.tipe==='badan'}"><input type="radio" name="tipe-vendor" value="badan" v-model="form.tipe" /> Badan Usaha</label><label :class="{on: form.tipe==='perorangan'}"><input type="radio" name="tipe-vendor" value="perorangan" v-model="form.tipe" /> Perorangan</label></div><div class="form-grid"><div v-if="isBadan" class="type-badan"><div class="field full"><label>Nama Perusahaan <span style="color:#ce695e">*</span></label><input class="input" v-model.trim="form.company" required placeholder="PT Contoh Perusahaan Indonesia" /></div><div class="field"><label>Jenis Badan Usaha *</label><select class="input" v-model="form.entity" required><option value="" disabled>Pilih jenis usaha</option><option>PT</option><option>CV</option><option>Koperasi</option><option>Lainnya</option></select></div><div class="field"><label>NPWP Perusahaan *</label><input class="input" v-model.trim="form.npwp" required placeholder="Nomor NPWP" /></div></div><div class="field"><label>Nama Penanggung Jawab *</label><input class="input" v-model.trim="form.name" required placeholder="Nama lengkap" /></div><div class="field"><label>Nomor Telepon *</label><input class="input" v-model.trim="form.phone" required type="tel" placeholder="08xxxxxxxxxx" /></div><div class="field full"><label>Email Bisnis *</label><input class="input" v-model.trim="form.email" required type="email" placeholder="nama@perusahaan.co.id" /><small>Email ini akan digunakan sebagai identitas login vendor.</small></div><div class="field"><label>Kata Sandi *</label><input class="input" v-model="form.password" required minlength="8" type="password" placeholder="Minimal 8 karakter" /></div><div class="field"><label>Konfirmasi Kata Sandi *</label><input class="input" v-model="form.confirm" required type="password" placeholder="Ulangi kata sandi" /></div></div><label class="checks"><input type="checkbox" v-model="form.agree" required /><span>Saya menyatakan data yang disampaikan benar dan menyetujui <a href="#" @click.prevent="navigate('terms')" style="color:var(--primary);font-weight:800">Syarat & Ketentuan</a> serta kebijakan pengelolaan vendor.</span></label><button type="submit" class="btn btn-primary">Daftar Akun Vendor →</button></form></div><aside class="info-panel"><h3>Langkah Pendaftaran</h3><ol><li>Isi formulir registrasi akun vendor.</li><li>{{ isBadan ? 'Verifikasi alamat email perusahaan.' : 'Verifikasi alamat email.' }}</li><li>{{ isBadan ? 'Lengkapi profil perusahaan, legalitas, serta klasifikasi usaha.' : 'Lengkapi profil, legalitas, serta klasifikasi usaha.' }}</li><li>Tunggu proses verifikasi administratif bila diperlukan.</li><li>Mulai mengikuti kesempatan pengadaan yang sesuai.</li></ol><hr style="border:0;border-top:1px solid #cee4de;margin:22px 0" /><h3>Sudah terdaftar?</h3><p>Masuk untuk mengelola profil dan mengikuti proses pengadaan.</p><button class="btn btn-outline" @click="navigate('login')">Masuk ke Akun →</button></aside></div></template>
      
    </div></section>
  </template>
  <footer class="footer"><div class="container"><div class="footer-grid"><div><div class="brand" @click="navigate('home')"><div class="footer-logo-mark">i</div><div><strong style="color:#fff">i-<span style="color:#46dddc">Procurement</span></strong><small style="color:#a4bed6">VENDOR & PROCUREMENT PORTAL</small></div></div><p>Portal informasi dan layanan pengadaan untuk membangun kemitraan bisnis yang profesional, transparan, dan berkelanjutan.</p></div><div><h4>Portal Pengadaan</h4><button @click="navigate('home')">Beranda</button><button @click="navigate('procurements')">Daftar Pengadaan</button><button @click="navigate('announcements')">Pengumuman</button></div><div><h4>Informasi Vendor</h4><button @click="navigate('policy')">Kebijakan Vendor</button><button @click="navigate('blacklist')">Daftar Hitam</button><button @click="navigate('terms')">Syarat & Ketentuan</button><button @click="navigate('register')">Registrasi Vendor</button></div><div><h4>Hubungi Kami</h4><p>{{ portalContact.alamat }}<br /><br /><a :href="'mailto:' + portalContact.email">{{ portalContact.email }}</a><br /><a :href="'tel:' + portalContact.telHref">{{ portalContact.telp }}</a></p></div></div><div class="copyright"><span>© 2026 i-Procurement.</span><span>Privacy &nbsp; · &nbsp; Terms &nbsp; · &nbsp; Help Center</span></div></div></footer>
  <div v-if="selectedProc" class="modal-overlay" @click.self="selectedProc=null"><div class="modal"><div class="modal-head"><span class="tag" :class="statusClass(selectedProc.status)">{{selectedProc.status}}</span><button type="button" class="close" aria-label="Tutup" @click="selectedProc=null">×</button></div><h2>{{selectedProc.title}}</h2><p>{{selectedProc.description}}</p><div class="detail-grid"><div><small>Nomor Pengadaan</small><strong>{{selectedProc.number}}</strong></div><div><small>Metode Pengadaan</small><strong>{{selectedProc.method}}</strong></div><div><small>Kategori</small><strong>{{selectedProc.category}}</strong></div><div><small>Batas Penawaran</small><strong>{{selectedProc.deadline}}</strong></div></div><div class="notice">Untuk mengikuti pengadaan, vendor harus masuk dan memenuhi persyaratan pengadaan.</div><button class="btn btn-primary" @click="selectedProc=null;navigate('login')">Masuk untuk Berpartisipasi →</button></div></div>
  <div v-if="selectedAnnouncement" class="modal-overlay" @click.self="selectedAnnouncement=null"><div class="modal modal-announcement"><div class="modal-head"><span class="tag">{{selectedAnnouncement.category}}</span><button type="button" class="close" aria-label="Tutup" @click="selectedAnnouncement=null">×</button></div><img v-if="selectedAnnouncement.cover" :src="selectedAnnouncement.cover" alt="" class="modal-ann-cover"><h2>{{selectedAnnouncement.title}}</h2><div class="modal-ann-meta muted">{{selectedAnnouncement.date}}</div><p v-if="selectedAnnouncement.summary" class="modal-ann-summary">{{selectedAnnouncement.summary}}</p><div class="modal-ann-body"><p>{{selectedAnnouncement.body}}</p></div><button class="btn btn-outline" @click="selectedAnnouncement=null">Tutup</button></div></div>
  <div class="toast" v-if="toast" @click="toast=''">{{toast}} &nbsp; ×</div>
</div>
</template>

<style>
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');
.front-portal .ann-cover{display:block;width:100%;height:140px;object-fit:cover;border-radius:10px;margin:0 0 10px}.front-portal{--ink:#17253c;--muted:#6b788d;--primary:#116c6e;--primary-dark:#0b5054;--accent:#d2f0eb;--surface:#f5f8fa;--line:#e1e8ed;--white:#fff;--orange:#c7782c;--shadow:0 14px 48px rgba(24,46,63,.06)}.front-portal, .front-portal *{box-sizing:border-box}.front-portal{scroll-behavior:smooth}.front-portal{height:100%;min-height:0;overflow-x:clip;overflow-y:auto;margin:0;color:var(--ink);font:14px 'DM Sans',sans-serif;background:#fff}.front-portal button,.front-portal input,.front-portal select,.front-portal textarea{font:inherit}.front-portal button{cursor:pointer}.front-portal a{color:inherit;text-decoration:none}.front-portal .container{max-width:1180px;margin:auto;padding:0 24px}.front-portal .topbar{background:#102c3b;color:#c4d8df;font-size:12px}.front-portal .topbar .container{display:flex;justify-content:space-between;align-items:center;min-height:34px}.front-portal .topbar span{display:flex;align-items:center;gap:8px}.front-portal .nav{background:#fff;position:sticky;top:0;z-index:20;border-bottom:1px solid var(--line)}.front-portal .nav-inner{display:flex;align-items:center;justify-content:space-between;min-height:76px;gap:18px}.front-portal .brand{display:flex;align-items:center;gap:11px;cursor:pointer}.front-portal .brand-symbol{background:var(--primary);width:42px;height:42px;border-radius:12px;display:flex;align-items:center;justify-content:center;color:#fff;font-size:23px;font-weight:800;transform:rotate(-6deg)}.front-portal .brand strong{display:block;font:800 19px 'Plus Jakarta Sans',sans-serif;letter-spacing:-.8px}.front-portal .brand small{font-size:10px;color:var(--muted);letter-spacing:1.2px}.front-portal .navlinks{display:flex;align-items:center;gap:23px}.front-portal .navlinks button{border:0;background:transparent;color:#53637a;font-size:13px;font-weight:700;padding:28px 0;white-space:nowrap}.front-portal .navlinks button.active,.front-portal .navlinks button:hover{color:var(--primary)}.front-portal .nav-actions{display:flex;align-items:center;gap:10px}.front-portal .btn{border:1px solid transparent;border-radius:8px;font-size:13px;font-weight:700;padding:11px 17px;display:inline-flex;gap:9px;align-items:center;justify-content:center;transition:.2s}.front-portal .btn:hover{transform:translateY(-1px)}.front-portal .btn-primary{background:var(--primary);color:#fff}.front-portal .btn-primary:hover{background:var(--primary-dark)}.front-portal .btn-outline{background:#fff;border-color:#cfdcdd;color:var(--primary)}.front-portal .btn-light{background:#e8f5f1;color:var(--primary)}.front-portal .btn-ghost{background:transparent;color:#fff;border-color:#7ea9a4}.front-portal .btn-sm{padding:8px 13px;font-size:12px}.front-portal .mobile-menu{display:none}.front-portal .hero{background:linear-gradient(112deg,#0d3341 0%,#0d4c50 72%,#156463 100%);color:white;overflow:hidden;position:relative}.front-portal .hero::before{content:'';position:absolute;width:650px;height:650px;border:1px solid rgba(255,255,255,.10);border-radius:50%;right:-110px;top:-330px;box-shadow:0 0 0 95px rgba(255,255,255,.025),0 0 0 190px rgba(255,255,255,.025)}.front-portal .hero-grid{display:grid;grid-template-columns:1.1fr .9fr;min-height:470px;align-items:center;gap:60px;position:relative}.front-portal .eyebrow{font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:800;color:#84cfc5}.front-portal .hero h1{font:800 clamp(34px,4vw,50px)/1.2 'Plus Jakarta Sans',sans-serif;letter-spacing:-1.9px;margin:16px 0 18px}.front-portal .hero p{color:#c0d9d9;max-width:535px;line-height:1.85;font-size:15px}.front-portal .hero-btns{display:flex;gap:12px;margin:28px 0}.front-portal .hero-meta{display:flex;gap:26px;margin-top:35px;color:#c7dadd;font-size:12px}.front-portal .hero-meta b{font-size:15px;color:white}.front-portal .hero-card{background:#fff;color:var(--ink);border-radius:15px;padding:27px;box-shadow:0 22px 85px #001e2c60;max-width:420px;margin-left:auto}.front-portal .hero-card-header{display:flex;justify-content:space-between;align-items:center;gap:10px}.front-portal .tiny-label{font-size:11px;color:var(--muted);font-weight:800;text-transform:uppercase;letter-spacing:1px}.front-portal .dotlive{font-size:11px;background:#e6f7ee;color:#218357;padding:7px 10px;border-radius:20px;font-weight:800}.front-portal .hero-card h3{font:800 19px 'Plus Jakarta Sans';line-height:1.5;margin:20px 0}.front-portal .hero-card p{font-size:12px;color:var(--muted);line-height:1.7}.front-portal .hero-card .card-bottom{border-top:1px solid var(--line);margin-top:22px;padding-top:17px;display:flex;justify-content:space-between}.front-portal .hero-card small{display:block;color:var(--muted);margin-bottom:5px}.front-portal .hero-card strong{font-size:12px}.front-portal .section{padding:76px 0}.front-portal .section-alt{background:var(--surface)}.front-portal .section-heading{display:flex;justify-content:space-between;gap:24px;align-items:end;margin-bottom:28px}.front-portal .section h2,.front-portal .page-header h1{font:800 29px 'Plus Jakarta Sans',sans-serif;letter-spacing:-1px;margin:7px 0 8px}.front-portal .section-sub{color:var(--muted);line-height:1.7;margin:0}.front-portal .kicker{color:var(--primary);font-size:11px;text-transform:uppercase;letter-spacing:1.7px;font-weight:800}.front-portal .stat-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}.front-portal .stat{border:1px solid var(--line);padding:24px;border-radius:12px;background:white;box-shadow:var(--shadow)}.front-portal .stat .icon{display:inline-flex;background:#e7f5f2;border-radius:9px;width:35px;height:35px;align-items:center;justify-content:center;color:var(--primary);font-size:19px}.front-portal .stat strong{display:block;font:800 29px 'Plus Jakarta Sans';margin:16px 0 4px}.front-portal .stat small{color:var(--muted)}.front-portal .cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.front-portal .proc-card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:22px;display:flex;flex-direction:column;min-height:250px;transition:.2s}.front-portal .proc-card:hover,.front-portal .announcement:hover{border-color:#a2ceca;box-shadow:var(--shadow);transform:translateY(-2px)}.front-portal .card-tags{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:17px}.front-portal .tag{border-radius:5px;padding:6px 9px;font-weight:800;font-size:10px;background:#edf5f6;color:#367379}.front-portal .tag.open{background:#e9f7f0;color:#288051}.front-portal .tag.closed{background:#f0f1f3;color:#7b8592}.front-portal .tag.soon{background:#fff4e5;color:#b26d2d}.front-portal .proc-card h3{font:800 16px/1.55 'Plus Jakarta Sans';margin:0 0 12px}.front-portal .muted{color:var(--muted)}.front-portal .proc-card .code{font-size:12px;color:var(--muted)}.front-portal .proc-bottom{margin-top:auto;border-top:1px solid var(--line);padding-top:17px;display:flex;justify-content:space-between;align-items:end;gap:10px}.front-portal .proc-bottom span{font-size:11px;color:var(--muted)}.front-portal .proc-bottom b{display:block;margin-top:5px;font-size:12px}.front-portal .text-link{border:0;background:transparent;color:var(--primary);font-weight:800;font-size:12px;padding:5px 0}.front-portal .features{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}.front-portal .feature{padding:28px;background:#fff;border:1px solid var(--line);border-radius:12px}.front-portal .feature-icon{width:47px;height:47px;border-radius:12px;background:#e8f5f2;display:grid;place-items:center;font-size:22px}.front-portal .feature h3{font:800 16px 'Plus Jakarta Sans';margin:20px 0 10px}.front-portal .feature p{line-height:1.75;color:var(--muted);margin:0}.front-portal .announcements{display:grid;grid-template-columns:1fr 1fr;gap:17px}.front-portal .announcement{border:1px solid var(--line);background:#fff;padding:22px;border-radius:12px;transition:.2s;cursor:pointer}.front-portal .announcement .date{font-size:11px;color:var(--primary);font-weight:800}.front-portal .announcement h3{font:800 15px/1.6 'Plus Jakarta Sans';margin:11px 0}.front-portal .announcement p{font-size:12px;color:var(--muted);line-height:1.7}.front-portal .cta{background:#0e414a;border-radius:18px;padding:46px 55px;display:flex;justify-content:space-between;gap:30px;align-items:center;color:#fff}.front-portal .cta h2{margin:0 0 10px;font:800 25px 'Plus Jakarta Sans'}.front-portal .cta p{color:#c3d9da;margin:0;line-height:1.7}.front-portal .footer{background:#102c3b;color:#c5d1d9;padding:55px 0 20px}.front-portal .footer-grid{display:grid;grid-template-columns:2fr 1fr 1fr 1.5fr;gap:38px}.front-portal .footer h4{color:white;font-size:13px;margin:0 0 19px}.front-portal .footer p{line-height:1.9;font-size:12px}.front-portal .footer button{background:none;border:0;color:#c5d1d9;display:block;text-align:left;padding:0;margin:0 0 13px;font-size:12px}.front-portal .footer button:hover{color:white}.front-portal .footer a{color:#69e5ed;text-decoration:none}.front-portal .footer a:hover{color:#fff}.front-portal .copyright{border-top:1px solid #34505a;margin-top:32px;padding-top:22px;font-size:11px;display:flex;justify-content:space-between}.front-portal .page-header{background:#f4f8f9;border-bottom:1px solid var(--line);padding:48px 0}.front-portal .page-header h1{font-size:32px}.front-portal .page-header p{color:var(--muted);max-width:720px;line-height:1.7}.front-portal .breadcrumb{font-size:12px;color:#82909b;margin-bottom:13px}.front-portal .breadcrumb b{color:var(--primary)}.front-portal .page-section{min-height:420px;padding:45px 0 90px}.front-portal .filterbox{border:1px solid var(--line);background:#fff;padding:22px;border-radius:12px;margin-bottom:23px;display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:12px;align-items:end}.front-portal .filterbox-proc{grid-template-columns:2fr 1fr auto}.front-portal .field label{display:block;font-size:12px;font-weight:800;color:#47586a;margin-bottom:8px}.front-portal .filterbox .field-action{display:flex;flex-direction:column;justify-content:flex-end;min-width:5.5rem}.front-portal .filterbox .field-action .btn{width:100%;min-height:43px;padding-top:0;padding-bottom:0}.front-portal .input{border:1px solid #d6e0e5;padding:12px;border-radius:8px;background:#fff;width:100%;outline:none;min-height:43px;color:var(--ink)}.front-portal .input:focus{border-color:var(--primary);box-shadow:0 0 0 3px #116c6e19}.front-portal .result-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:17px;color:var(--muted);font-size:12px}.front-portal .empty{text-align:center;padding:65px 20px;border:1px dashed #cbdade;border-radius:12px;color:var(--muted)}.front-portal .list-table{width:100%;border-collapse:collapse;background:white;font-size:12px}.front-portal .list-table th{text-align:left;background:#f4f7f8;padding:15px;color:#667587;font-size:11px;text-transform:uppercase;letter-spacing:.4px}.front-portal .list-table td{border-bottom:1px solid var(--line);padding:17px 15px;vertical-align:middle}.front-portal .list-table tr:hover td{background:#fafffe}.front-portal .table-wrap{overflow:auto;border:1px solid var(--line);border-radius:12px}.front-portal .list-table td strong{display:block;color:var(--ink);font-size:13px;margin-bottom:5px;line-height:1.5}.front-portal .sidebar-layout{display:grid;grid-template-columns:240px 1fr;gap:28px}.front-portal .side-nav{border:1px solid var(--line);background:#fff;border-radius:12px;padding:12px;align-self:start}.front-portal .side-nav button{width:100%;text-align:left;border:0;background:white;color:#667587;border-radius:7px;padding:14px;font-weight:700;font-size:12px}.front-portal .side-nav button.sel{background:#e7f5f1;color:var(--primary)}.front-portal .article{background:white;border:1px solid var(--line);border-radius:12px;padding:35px;line-height:1.9}.front-portal .article h2{font:800 23px 'Plus Jakarta Sans';margin:0 0 18px}.front-portal .article h3{font:800 15px 'Plus Jakarta Sans';margin:23px 0 10px}.front-portal .article p,.front-portal .article li{color:#667587}.front-portal .article ul,.front-portal .article ol{padding-left:22px}.front-portal .article li{padding-bottom:8px}.front-portal .notice{background:#f0f9f7;border-left:3px solid var(--primary);padding:15px 19px;border-radius:5px;color:#39716f;margin:20px 0}.front-portal .register-layout{display:grid;grid-template-columns:1fr 310px;gap:26px;align-items:start}.front-portal .form-panel{border:1px solid var(--line);border-radius:12px;background:#fff;padding:30px}.front-portal .form-panel h2{font:800 20px 'Plus Jakarta Sans';margin:0 0 8px}.front-portal .form-panel>p{color:var(--muted);margin:0 0 25px;line-height:1.7}.front-portal .form-grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}.front-portal .form-grid .full{grid-column:span 2}.front-portal .form-panel .field small{font-size:11px;color:var(--muted);display:block;margin-top:6px}.front-portal .checks{display:flex;gap:10px;align-items:start;color:#647387;font-size:12px;margin:25px 0}.front-portal .checks input{accent-color:var(--primary);margin-top:2px}.front-portal .info-panel{padding:26px;border-radius:12px;background:#eaf5f2;border:1px solid #d4e9e3}.front-portal .info-panel h3{margin:0 0 17px;font:800 16px 'Plus Jakarta Sans'}.front-portal .info-panel p,.front-portal .info-panel li{font-size:12px;line-height:1.9;color:#536f71}.front-portal .info-panel ul{padding-left:18px}.front-portal .modal-overlay{position:fixed;inset:0;background:#09252fc2;z-index:60;display:flex;justify-content:center;align-items:center;padding:20px}.front-portal .modal{width:min(560px,100%);border-radius:16px;background:white;padding:30px;max-height:85vh;overflow:auto;box-shadow:0 20px 80px #0003}.front-portal .modal.modal-announcement{width:min(820px,100%);padding:36px 40px 32px;max-height:90vh}.front-portal .modal-ann-cover{display:block;width:100%;height:auto;max-height:280px;object-fit:cover;border-radius:12px;margin:8px 0 18px}.front-portal .modal-announcement h2{font:800 26px/1.4 'Plus Jakarta Sans',sans-serif;margin:10px 0 8px;letter-spacing:-.4px}.front-portal .modal-ann-meta{font-size:13px;margin-bottom:14px}.front-portal .modal-ann-summary{font-size:15px;font-weight:600;color:var(--ink);line-height:1.7;margin:0 0 16px}.front-portal .modal-ann-body{margin:0 0 24px;padding-top:4px;border-top:1px solid var(--line)}.front-portal .modal-ann-body p{font-size:15px;line-height:1.85;color:#4a5c72;margin:16px 0 0;white-space:pre-wrap}.front-portal .modal-head{display:flex;justify-content:space-between;gap:15px}.front-portal .modal h2{font:800 21px/1.5 'Plus Jakarta Sans';margin:12px 0}.front-portal .modal p{color:var(--muted);line-height:1.8}.front-portal .close{border:0;background:#eef3f4;width:32px;height:32px;border-radius:7px;font-size:20px;flex-shrink:0}.front-portal .detail-grid{display:grid;grid-template-columns:1fr 1fr;gap:17px;margin:26px 0;border-top:1px solid var(--line);padding-top:20px}.front-portal .detail-grid small{display:block;color:var(--muted);font-size:11px;margin-bottom:5px}.front-portal .detail-grid strong{font-size:12px}.front-portal .toast{position:fixed;bottom:24px;right:24px;z-index:100;background:#123d42;color:#fff;padding:14px 20px;border-radius:9px;box-shadow:var(--shadow);font-size:13px;max-width:350px}.front-portal .login-panel{max-width:470px;margin:0 auto}.front-portal .policy-list{display:grid;gap:14px}.front-portal .policy-list button{text-align:left;padding:22px;border:1px solid var(--line);border-radius:12px;background:white;display:flex;justify-content:space-between;align-items:center;gap:20px}.front-portal .policy-list button:hover{border-color:var(--primary)}.front-portal .policy-list strong{font:800 15px 'Plus Jakarta Sans';display:block}.front-portal .policy-list small{display:block;color:var(--muted);line-height:1.7;margin-top:8px}.front-portal .page-tabs{display:flex;gap:12px;margin-bottom:22px;flex-wrap:wrap}.front-portal .page-tabs button{padding:10px 14px;background:white;border:1px solid var(--line);border-radius:7px;color:var(--muted);font-weight:800;font-size:12px}.front-portal .page-tabs button.active{background:var(--primary);color:#fff;border-color:var(--primary)}@media(max-width:1050px){.front-portal .navlinks{gap:12px}.front-portal .navlinks button{font-size:11px}.front-portal .nav-actions .btn-outline{display:none}.front-portal .hero-grid{gap:24px}.front-portal .footer-grid{grid-template-columns:2fr 1fr 1fr}.front-portal .footer-grid>div:last-child{grid-column:1/-1}}@media(max-width:760px){.front-portal .container{padding:0 18px}.front-portal .topbar{display:none}.front-portal .nav-inner{min-height:68px}.front-portal .mobile-menu{display:block;border:1px solid var(--line);background:#fff;border-radius:7px;padding:9px}.front-portal .navlinks{position:absolute;top:68px;left:0;right:0;background:#fff;display:none;padding:15px 20px;box-shadow:var(--shadow);flex-direction:column;align-items:stretch;gap:0}.front-portal .navlinks.mobile-open{display:flex}.front-portal .navlinks button{padding:14px;text-align:left;font-size:13px}.front-portal .nav-actions .btn{display:none}.front-portal .hero-grid{grid-template-columns:1fr;padding-top:55px;padding-bottom:55px;gap:15px}.front-portal .hero-card{margin:0;max-width:none}.front-portal .hero-meta{flex-wrap:wrap;gap:15px}.front-portal .section{padding:48px 0}.front-portal .section-heading{align-items:start}.front-portal .section h2{font-size:24px}.front-portal .stat-grid{grid-template-columns:repeat(2,1fr)}.front-portal .cards,.front-portal .features,.front-portal .announcements{grid-template-columns:1fr}.front-portal .cta{padding:30px;display:block}.front-portal .cta button{margin-top:22px}.front-portal .filterbox{grid-template-columns:1fr 1fr}.front-portal .filterbox .field:first-child{grid-column:1/-1}.front-portal .sidebar-layout,.front-portal .register-layout{grid-template-columns:1fr}.front-portal .side-nav{display:flex;overflow:auto}.front-portal .side-nav button{white-space:nowrap}.front-portal .footer-grid{grid-template-columns:1fr 1fr;gap:20px}.front-portal .footer-grid>div:first-child,.front-portal .footer-grid>div:last-child{grid-column:1/-1}.front-portal .page-header{padding:33px 0}.front-portal .page-header h1{font-size:27px}.front-portal .article{padding:22px}.front-portal .form-panel{padding:22px}}@media(max-width:440px){.front-portal .form-grid{grid-template-columns:1fr}.front-portal .form-grid .full{grid-column:span 1}.front-portal .filterbox{grid-template-columns:1fr}.front-portal .section-heading{display:block}.front-portal .stat{padding:18px}.front-portal .hero h1{font-size:34px}.front-portal .hero-btns{flex-wrap:wrap}}.front-portal{--ink:#0a2650;--muted:#61758e;--primary:#086ed2;--primary-dark:#0755aa;--accent:#ddf8fc;--surface:#f4f9fd;--line:#dce8f3;--orange:#c7782c;--shadow:0 14px 45px rgba(4,53,111,.075)}.front-portal{background:#fff}.front-portal .topbar{background:#082c60;color:#d9eaff}.front-portal .nav{box-shadow:0 5px 20px rgba(5,57,108,.035)}.front-portal .brand-logo{display:block;width:227px;height:auto;max-height:66px;object-fit:contain}.front-portal .brand{min-width:216px}.front-portal .navlinks{gap:17px}.front-portal .navlinks button{color:#536984}.front-portal .btn-primary{background:linear-gradient(105deg,#0863c8,#068adc);box-shadow:0 5px 14px rgba(4,111,202,.13)}.front-portal .btn-primary:hover{background:linear-gradient(105deg,#074eac,#0677c9)}.front-portal .btn-outline{border-color:#bfd9ec;color:#0869c4}.front-portal .btn-light{background:#e6f5ff;color:#075fbc}.front-portal .btn-ghost{border-color:#6aace5}.front-portal .hero{background:linear-gradient(113deg,#052956 0%,#064b92 58%,#057cae 83%,#02a5b4 125%)}.front-portal .hero::before{box-shadow:0 0 0 95px rgba(15,189,231,.035),0 0 0 190px rgba(10,173,224,.03)}.front-portal .hero p,.front-portal .hero-meta{color:#cbe8fb}.front-portal .eyebrow{color:#62e9e4}.front-portal .hero-card{box-shadow:0 20px 65px rgba(1,22,63,.25);border:1px solid #b0e4ff}.front-portal .dotlive{background:#e2faf3;color:#007e72}.front-portal .kicker,.front-portal .breadcrumb b,.front-portal .text-link,.front-portal .announcement .date{color:#0874d7}.front-portal .stat .icon,.front-portal .feature-icon{background:linear-gradient(130deg,#e0f0ff,#dcfbf6);color:#0875c8}.front-portal .proc-card:hover,.front-portal .announcement:hover{border-color:#92cef1}.front-portal .tag{background:#e7f3ff;color:#1168b5}.front-portal .tag.open{background:#e4faf5;color:#07856f}.front-portal .cta{background:linear-gradient(110deg,#08316d,#0864b6 65%,#079aaf);box-shadow:0 22px 45px rgba(6,80,150,.12)}.front-portal .cta p{color:#d4ebfb}.front-portal .footer{background:#061f46;color:#bdcee4}.front-portal .footer button{color:#bfd2e7}.front-portal .footer button:hover{color:#69e5ed}.front-portal .copyright{border-top-color:#26446a}.front-portal .footer-logo-mark{width:42px;height:42px;display:grid;place-items:center;border-radius:12px;color:white;font:800 27px 'Plus Jakarta Sans',sans-serif;background:linear-gradient(145deg,#02d9cc,#0679e9)}.front-portal .page-header{background:linear-gradient(110deg,#f3f9ff,#edfaff)}.front-portal .list-table th{background:#f1f7fe}.front-portal .list-table tr:hover td{background:#f5faff}.front-portal .input:focus{border-color:#0887dc;box-shadow:0 0 0 3px rgba(0,143,224,.12)}@media(max-width:1000px){.front-portal .brand-logo{width:190px}.front-portal .brand{min-width:190px}.front-portal .navlinks{gap:10px}}@media(max-width:650px){.front-portal .brand-logo{width:165px}.front-portal .brand{min-width:0}.front-portal .nav-inner{min-height:67px}}
.front-portal .type-choice{display:flex;gap:12px;margin:0 0 22px}.front-portal .type-choice label{flex:1;display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:8px;padding:12px 14px;font-weight:800;font-size:13px;cursor:pointer;background:#fff}.front-portal .type-choice label.on{border-color:var(--primary);background:#e6f5ff;color:var(--primary)}.front-portal .type-choice input{accent-color:var(--primary)}.front-portal .type-badan{display:contents}
.front-portal .hero-art{display:block;width:min(100%,640px);max-height:560px;height:auto;margin-left:auto;object-fit:contain;filter:drop-shadow(0 18px 36px rgba(1,22,63,.28))}.front-portal .hero{padding-bottom:72px}.front-portal .hero + .section{margin-top:-108px;position:relative;z-index:1}@media(min-width:761px){.front-portal .hero-grid{grid-template-columns:1fr 1.15fr;gap:36px;min-height:520px}}@media(max-width:760px){.front-portal .hero{padding-bottom:36px}.front-portal .hero-art{margin:12px auto 0;max-height:380px}.front-portal .hero + .section{margin-top:-72px}}
</style>
