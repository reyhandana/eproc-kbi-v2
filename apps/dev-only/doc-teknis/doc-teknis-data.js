/** Tab utama dokumentasi teknis. */
export const DOC_TABS = [
    { value: 'ringkasan', label: 'Ringkasan', icon: 'pi pi-info-circle' },
    { value: 'modul', label: 'Modul Aplikasi', icon: 'pi pi-th-large' },
    { value: 'teknis', label: 'Arsitektur Teknis', icon: 'pi pi-cog' },
    { value: 'versi', label: 'Version history', icon: 'pi pi-history' },
];

/** Statistik ringkas boilerplate. */
export const OVERVIEW_STATS = [
    { value: '22', label: 'Modul UI' },
    { value: '10', label: 'Framework core' },
    { value: '8', label: 'Developer tools' },
    { value: '4', label: 'Sample referensi' },
];

/** Prinsip arsitektur FW-Integra. */
export const OVERVIEW_PRINCIPLES = [
    {
        icon: 'pi pi-box',
        title: 'Isolated-modular',
        text: 'Setiap fitur self-contained di modules/{module_id}/ — {module_id}.vue, {module_id}.ts, aset opsional.',
    },
    {
        icon: 'pi pi-share-alt',
        title: 'Single API dispatcher',
        text: 'Semua request API melalui POST /api/m/{module_id}/{option}/{action}.',
    },
    {
        icon: 'pi pi-lock',
        title: 'RBAC terpusat',
        text: 'Otorisasi per action_id pada fw_actions, grup fw_groups, dan assignment fw_group_has_*.',
    },
    {
        icon: 'pi pi-database',
        title: 'PostgreSQL native',
        text: 'Knex/SQL di handler modul; baseline restore fw26-postgres-structure.sql + fw26-postgres-data.sql.',
    },
];

/** Stack teknologi proyek. */
export const TECH_STACK = [
    { komponen: 'Frontend SPA', teknologi: 'Vue 3, Vite 7, PrimeVue, Pinia, Tailwind v4', lokasi: 'frontend/, modules/**/*.vue' },
    { komponen: 'Backend API', teknologi: 'Node.js 20+, Fastify 5, TypeScript', lokasi: 'backend/, modules/{id}/{id}.ts' },
    { komponen: 'Auth', teknologi: 'JWT HS256 (Authorization: Bearer)', lokasi: 'backend/src/auth/jwt.ts' },
    { komponen: 'Keamanan HTTP', teknologi: '@fastify/helmet, @fastify/rate-limit (v1.1.0+)', lokasi: 'backend/src/plugins/registerSecurityPlugins.ts' },
    { komponen: 'Dokumentasi API', teknologi: 'OpenAPI 3 + Swagger UI /api/docs', lokasi: 'backend/src/openapi/fwIntegraOpenApi.ts' },
    { komponen: 'Dev', teknologi: 'Vite proxy /api → Fastify', lokasi: 'npm run dev:all' },
];

/** Langkah memulai proyek dari boilerplate. */
export const START_STEPS = [
    'Clone boilerplate (opsional git clone --depth 1) → init repo baru → npm install + npm install --prefix backend',
    'Salin .env.example → .env dan backend/.env; set JWT, PostgreSQL, DB_PG_SCHEMA',
    'Restore DB: ./script/init-pg-boilerplate.sh atau manual structure + data SQL',
    'Jalankan npm run dev:all — UI http://127.0.0.1:5173, API port FW_SERVER_PORT',
    'Tambah modul domain: folder modules/{module_id}/ + skrip SQL di docs/database/script/',
];

/** Kontrak API dispatcher. */
export const API_CONTRACT = [
    { bagian: 'Route', contoh: 'POST /api/m/{module_id}/{option}/{action}', keterangan: 'Satu pintu masuk backend modul' },
    { bagian: 'Body', contoh: '{ "_t", "_r", "_v", "data": {…} }', keterangan: 'Enkripsi opsional jika FW_ENCRYPT=true' },
    { bagian: 'Response list', contoh: 'result: [], total, page, limit', keterangan: 'Meta paginasi di root body, bukan di dalam result' },
    { bagian: 'Action RBAC', contoh: 'data_list, user_insert', keterangan: 'Format {option}_{action}' },
    { bagian: 'Loader', contoh: 'backend/src/services/moduleLoader.ts', keterangan: 'Output build: modules/.node-dist/' },
];

/** Model RBAC & auth. */
export const RBAC_MODEL = [
    { item: 'fw_users', peran: 'Identitas login; PK string user_id' },
    { item: 'fw_groups + fw_group_has_users', peran: 'Keanggotaan grup RBAC' },
    { item: 'fw_modules + fw_actions', peran: 'Registrasi modul dan action' },
    { item: 'fw_group_has_modules / _actions', peran: 'Hak akses per grup' },
    { item: 'fw_user_has_*', peran: 'Override otoritas per pengguna (dev-user-otoritas)' },
    { item: 'authorize(moduleId, actionId)', peran: 'Wajib di awal path handler modul' },
];

/** Struktur file modul. */
export const MODULE_FILES = [
    { file: 'modules/{module_id}/{module_id}.vue', wajib: 'Ya', fungsi: 'UI utama (script setup)' },
    { file: 'modules/{module_id}/{module_id}.ts', wajib: 'Ya', fungsi: 'Handler semua action Node' },
    { file: '{module_id}Edit.vue', wajib: 'Opsional', fungsi: 'Form dialog tambah/edit' },
    { file: 'docs/database/script/*_{module_id}_module.sql', wajib: 'Modul baru', fungsi: 'Registrasi fw_modules + RBAC' },
];

/** Database artefak. */
export const DB_ARTEFACTS = [
    { artefak: 'docs/database/fw26-postgres-structure.sql', isi: 'DDL tabel fw_* + master org baseline' },
    { artefak: 'docs/database/fw26-postgres-data.sql', isi: 'Seed modul, grup, menu boilerplate' },
    { artefak: 'docs/fw-itg26-struktur-only.sql', isi: 'Referensi skema framework' },
    { artefak: 'DB_PG_SCHEMA (backend/.env)', isi: 'Schema PostgreSQL aktif' },
];

/** Kelompok modul + entri modul (fungsional & teknis). */
export const MODULE_CLUSTERS = [
    {
        id: 'framework',
        label: 'Framework Core',
        severity: 'info',
        modules: [
            {
                id: 'dashboard',
                name: 'Dashboard / Beranda',
                functional: ['Halaman utama setelah login', 'Ringkasan widget dan konten fw_berita', 'Layout responsif mengikuti tema global'],
                technical: ['modules/dashboard/dashboard.vue', 'modules/dashboard/dashboard.ts', 'Composable useFwDashboardSource (live vs dummy)'],
            },
            {
                id: 'code-module',
                name: 'Manajemen Modul & Menu RBAC',
                functional: ['Kelola registrasi modul di fw_modules', 'Assign action ke grup; preview menu', 'Tree menu hierarki untuk boot sidebar'],
                technical: ['modules/code-module/', 'Mutasi fw_modules / fw_actions', 'Untuk administrator framework'],
            },
            {
                id: 'konfigurasi-tampilan',
                name: 'Konfigurasi Tampilan UI',
                functional: ['Tema light/dark, gaya standard/modern/material', 'Warna accent, logo, parameter AppTable global', 'Preferensi disimpan ke meta/konfigurasi'],
                technical: ['modules/konfigurasi-tampilan/', 'Store Pinia theme', 'Token CSS --fw-*'],
            },
            {
                id: 'fw-berita',
                name: 'Pengumuman / Berita Internal',
                functional: ['CRUD berita, blog, pengumuman', 'Filter panel dan badge antrian status', 'Konten rich text; tampil di dashboard'],
                technical: ['Tabel fw_berita', 'AppTable + useFwFilterPanel', 'List paginasi server-side'],
            },
            {
                id: 'fw-chat',
                name: 'Chat Internal',
                functional: ['Percakapan antar pengguna', 'Daftar room/thread', 'Integrasi notifikasi pesan baru'],
                technical: ['Tabel fw_chat_*', 'Identitas fw_users.user_id'],
            },
            {
                id: 'fw-inbox-message',
                name: 'Kotak Pesan (Inbox)',
                functional: ['Inbox pesan antar user', 'Baca, arsip, filter', 'Badge unread di header'],
                technical: ['modules/fw-inbox-message/', 'Action list/read/mutasi per RBAC'],
            },
            {
                id: 'fw-notifikasi',
                name: 'Notifikasi Sistem',
                functional: ['Daftar notifikasi event aplikasi', 'Tandai dibaca, filter unread', 'Ikon bell di header shell'],
                technical: ['Tabel fw_notifikasi', 'Ringkasan unread di boot API'],
            },
            {
                id: 'fw-my-profile',
                name: 'Profil Pengguna',
                functional: ['Ubah profil, avatar, meta', 'Ganti kata sandi', 'Spesimen TTD/paraf & stempel'],
                technical: ['fw_users.meta JSON', 'profileMediaStorage.ts'],
            },
            {
                id: 'log-user-activity',
                name: 'Log Aktivitas Pengguna',
                functional: ['Audit trail aksi pengguna', 'Pencarian dan filter waktu', 'Read-only'],
                technical: ['Tabel log framework', 'Middleware logging backend'],
            },
            {
                id: 'doc-teknis',
                name: 'Dokumentasi Teknis (Dev)',
                functional: ['Dokumentasi modul boilerplate (halaman ini)', 'Hanya grup developer', 'PrimeVue Tabs native'],
                technical: ['modules/doc-teknis/doc-teknis.vue', 'Action minimal: data_list'],
            },
        ],
    },
    {
        id: 'developer',
        label: 'Developer Tools',
        severity: 'secondary',
        modules: [
            {
                id: 'dev-modules',
                name: 'CRUD fw_modules',
                functional: ['Tambah/edit/hapus definisi modul', 'Metadata menu, icon, urutan', 'module_id harus match folder modules/'],
                technical: ['modules/dev-modules/', 'Bedakan dengan code-module (RBAC tree)'],
            },
            {
                id: 'dev-module-user',
                name: 'Manajemen Pengguna',
                functional: ['CRUD fw_users', 'Reset password, status aktif', 'Meta JSON pengguna'],
                technical: ['Hash password via helper backend', 'FK domain → fw_users.user_id'],
            },
            {
                id: 'dev-user-groups',
                name: 'Grup & Assignment RBAC',
                functional: ['Kelola fw_groups', 'Assign modul & action ke grup', 'Grup developer wajib untuk modul baru'],
                technical: ['Referensi pola list/paginasi admin', 'Boot: permission matrix'],
            },
            {
                id: 'dev-user-otoritas',
                name: 'Override Otoritas per User',
                functional: ['Grant/revoke modul atau action ke satu user', 'Override inheritance grup'],
                technical: ['fw_user_has_modules', 'fw_user_has_actions', 'rbac.ts'],
            },
            {
                id: 'dev-backup-db',
                name: 'Backup & Restore Database',
                functional: ['Trigger backup PostgreSQL dari UI', 'Unduh / restore snapshot'],
                technical: ['Privileged — dev/staging', 'RBAC ketat di produksi'],
            },
            {
                id: 'dev-db-explorer',
                name: 'SQL Explorer & DDL Viewer',
                functional: ['Query SQL terbatas', 'Inspeksi schema', 'Replace schema name'],
                technical: ['modules/dev-db-explorer/', 'Helper replaceSqlSchemas'],
            },
            {
                id: 'dev-file-explorer',
                name: 'Penjelajah File Server',
                functional: ['Browse direktori diizinkan', 'Preview/unggah terbatas'],
                technical: ['Path dibatasi konfigurasi backend'],
            },
        ],
    },
    {
        id: 'sample',
        label: 'Sample / Referensi Pola',
        severity: 'warn',
        modules: [
            {
                id: 'dev-sample-main',
                name: 'Indeks Modul Contoh',
                functional: ['Landing internal menuju modul sample'],
                technical: ['Navigasi ke customer, cutord, dll.'],
            },
            {
                id: 'dev-sample-customer',
                name: 'CRUD + Paginasi Server-side',
                functional: ['Master data sederhana + form dialog', 'Search highlight, AppTable, AppPaginatorBar'],
                technical: ['Handler listResponse()', 'Vue: unwrapList(res.result) + res.total', 'Acuan modul domain baru'],
            },
            {
                id: 'dev-sample-cutord',
                name: 'Editor Dokumen CUTord (Server)',
                functional: ['Demo editor dokumen server-side rendering'],
                technical: ['modules/dev-sample-cutord/'],
            },
            {
                id: 'dev-sample-cutord-local',
                name: 'Editor Dokumen CUTord (Lokal)',
                functional: ['Varian editor mode lokal'],
                technical: ['modules/dev-sample-cutord-local/'],
            },
        ],
    },
];

/** Riwayat versi boilerplate (mirror docs/VERSION-HISTORY.md — entri utama). */
export const VERSION_HISTORY = [
    {
        versi: '1.1.0',
        tanggal: '2026-06-27',
        ringkasan:
            'Security headers (helmet), rate limiting API/login, OpenAPI/Swagger, validasi Zod login, health+version, CI dasar.',
        checklist: ['§0.3 Zod (login)', '§3.6 Rate limit', '§3.7 Security headers', '§9.3 OpenAPI', '§11.3 Health+version', '§12.4 CI dasar'],
        dokumen: 'docs/implementasi-checklist-fitur-v1.1.0.md',
    },
    {
        versi: '1.0.0',
        tanggal: '2026-06',
        ringkasan: 'Baseline boilerplate fw-clean — 24 modul, PostgreSQL, JWT, RBAC, dispatcher modul.',
        checklist: ['§1.7 RBAC', '§4 CRUD sample', '§5 UI PrimeVue', '§9.1–9.2 Kontrak API'],
        dokumen: 'docs/VERSION-HISTORY.md',
    },
];
