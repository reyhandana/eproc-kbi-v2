/**
 * Katalog penjelasan sistem: alur, modul, dan aktor.
 * Satu sumber untuk halaman Vue dan pemeriksaan isi.
 */

/** Kode grup yang dipakai katalog. Bintang = semua pengguna yang login. */
const G = {
    dev: 'developer',
    sys: 'admin-sistem',
    md: 'admin-master-data',
    unit: 'unit-pemohon',
    appr: 'approver',
    apprProc: 'approver-pengadaan',
    tim: 'tim-pengadaan',
    periksa: 'tim-pemeriksa',
    legal: 'legal',
    bast: 'pemeriksa-bast',
    vendor: 'vendor',
    ex: 'executive',
    pic: 'contract-owner',
    was: 'pengawas-teknis',
    all: '*',
} as const;

/** Jarak kolom diagram. */
const COL = 248;
/** Jarak baris diagram. */
const ROW = 132;

/** Warna peran kotak pada diagram. */
export type FlowTone =
    | 'master'
    | 'plan'
    | 'request'
    | 'procure'
    | 'stage'
    | 'vendor'
    | 'contract'
    | 'decide'
    | 'done';

/** Satu kotak diagram. */
export type FlowNodeSpec = {
    id: string;
    label: string;
    moduleId?: string;
    tone: FlowTone;
    x: number;
    y: number;
};

/** Garis antar kotak. from/to = id node pada diagram yang sama. */
export type FlowEdgeSpec = {
    from: string;
    to: string;
    label?: string;
    fromSide?: 'top' | 'right' | 'bottom' | 'left';
    toSide?: 'top' | 'right' | 'bottom' | 'left';
};

/** Satu diagram alur. */
export type FlowGraph = {
    id: string;
    title: string;
    lead: string;
    nodes: FlowNodeSpec[];
    edges: FlowEdgeSpec[];
};

/** Tempat modul di menu. */
export type ModuleSurface = 'menu' | 'panel' | 'framework';

/** Satu modul pada katalog. */
export type CatalogModule = {
    id: string;
    name: string;
    group: string;
    summary: string;
    actors: string[];
    surface: ModuleSurface;
};

/** Satu aktor bisnis. */
export type CatalogActor = {
    id: string;
    name: string;
    summary: string;
    does: string[];
};

/** Legenda warna diagram. */
export const TONE_LEGEND: Array<{ tone: FlowTone; label: string }> = [
    { tone: 'master', label: 'Master & konfigurasi' },
    { tone: 'plan', label: 'Perencanaan' },
    { tone: 'request', label: 'Permintaan' },
    { tone: 'procure', label: 'Pengadaan' },
    { tone: 'stage', label: 'Tahap' },
    { tone: 'vendor', label: 'Penyedia' },
    { tone: 'contract', label: 'Kontrak' },
    { tone: 'decide', label: 'Keputusan' },
    { tone: 'done', label: 'Selesai' },
];

/** Urutan bagian halaman. */
export const SECTIONS: Array<{ id: string; label: string }> = [
    { id: 'ringkasan', label: 'Ringkasan' },
    { id: 'alur-utama', label: 'Alur utama' },
    { id: 'alur-domain', label: 'Alur per bidang' },
    { id: 'modul', label: 'Semua modul' },
    { id: 'aktor', label: 'Aktor' },
    { id: 'modul-aktor', label: 'Modul per aktor' },
];

/** Urutan kelompok pada katalog. */
export const GROUP_ORDER = [
    'Beranda',
    'Penjelasan',
    'Master & konfigurasi',
    'Perencanaan',
    'Permintaan',
    'Pengadaan',
    'Tahap pengadaan',
    'Evaluasi & penetapan',
    'Kontrak',
    'Penyedia',
    'Dasbor & laporan',
    'Pendukung',
    'Komunikasi',
    'Framework',
] as const;

/** Kotak pada grid diagram. */
function box(
    id: string,
    label: string,
    col: number,
    row: number,
    tone: FlowTone,
    moduleId?: string,
): FlowNodeSpec {
    return { id, label, moduleId, tone, x: col * COL, y: row * ROW };
}

/** Garis antar kotak. */
function link(
    from: string,
    to: string,
    label?: string,
    fromSide?: 'top' | 'right' | 'bottom' | 'left',
    toSide?: 'top' | 'right' | 'bottom' | 'left',
): FlowEdgeSpec {
    return { from, to, label, fromSide, toSide };
}

/** Entri katalog. Tab form/detail dikenali dari akhir nama. */
function mod(
    id: string,
    name: string,
    group: string,
    summary: string,
    actors: string[],
    surface?: ModuleSurface,
): CatalogModule {
    const inferred: ModuleSurface = surface
        ?? (group === 'Framework'
            ? 'framework'
            : /-(edit|view|process|ba|email)$/.test(id)
                ? 'panel'
                : 'menu');
    return { id, name, group, summary, actors, surface: inferred };
}

/** Alur ujung ke ujung, dari anggaran sampai serah terima. */
export const MAIN_FLOW: FlowGraph = {
    id: 'utama',
    title: 'Siklus pengadaan',
    lead: 'Dokumen mengalir dari anggaran dan rencana, menjadi permintaan, paket, tahap pemilihan penyedia, lalu kontrak sampai serah terima. Kotak dapat digeser. Perbesar lewat tombol di pojok diagram.',
    nodes: [
        box('master', 'Master & konfigurasi', 1, 0, 'master', 'config-engine'),
        box('rkap', 'RKAP', 1, 1, 'plan', 'plan-rkap'),
        box('rup', 'Rencana paket (RUP)', 1, 2, 'plan', 'plan'),
        box('acc-plan', 'Persetujuan rencana', 1, 3, 'decide', 'plan-approval'),
        box('pr', 'Purchase Request', 1, 4, 'request', 'request'),
        box('acc-pr', 'Persetujuan permintaan', 1, 5, 'decide', 'request-approval'),
        box('procreq', 'Procurement Request', 1, 6, 'procure', 'procurement-request'),
        box('paket', 'Paket pengadaan', 1, 7, 'procure', 'paket'),
        box('umum', 'Pengumuman', 1, 8, 'stage', 'stage-pengumuman'),
        box('aanwijzing', 'Aanwijzing', 1, 9, 'stage', 'stage-aanwijzing'),
        box('tawar', 'Penawaran', 1, 10, 'stage', 'stage-bidding'),
        box('portal', 'Portal penyedia', 2.35, 10, 'vendor', 'paket-saya'),
        box('evaluasi', 'Evaluasi', 1, 11, 'stage', 'evaluasi'),
        box('menang', 'Penetapan pemenang', 1, 12, 'decide', 'penetapan'),
        box('tutup', 'Penutupan pengadaan', 1, 13, 'contract', 'contract-closure'),
        box('kontrak', 'Kontrak berjalan', 1, 14, 'contract', 'contract'),
        box('progres', 'Progres', 0, 15, 'contract', 'contract-progress'),
        box('bayar', 'Pembayaran', 1, 15, 'contract', 'contract-payment'),
        box('bast', 'BAST', 2, 15, 'contract', 'contract-bast'),
        box('kinerja', 'Evaluasi kinerja', 1, 16, 'contract', 'contract-vendor-eval'),
        box('selesai', 'Selesai', 1, 17, 'done'),
    ],
    edges: [
        link('master', 'rkap'),
        link('rkap', 'rup'),
        link('rup', 'acc-plan', 'ajukan'),
        link('acc-plan', 'pr', 'disetujui'),
        link('pr', 'acc-pr', 'ajukan'),
        link('acc-pr', 'procreq', 'disetujui'),
        link('procreq', 'paket', 'disusun'),
        link('paket', 'umum', 'umumkan'),
        link('umum', 'aanwijzing'),
        link('aanwijzing', 'tawar'),
        link('tawar', 'portal', 'penyedia', 'right', 'left'),
        link('tawar', 'evaluasi'),
        link('evaluasi', 'menang'),
        link('menang', 'tutup'),
        link('tutup', 'kontrak'),
        link('kontrak', 'progres'),
        link('kontrak', 'bayar'),
        link('kontrak', 'bast'),
        link('progres', 'kinerja'),
        link('bayar', 'kinerja'),
        link('bast', 'kinerja'),
        link('kinerja', 'selesai'),
    ],
};

/** Alur per bidang, masing-masing satu diagram. */
export const DOMAIN_FLOWS: FlowGraph[] = [
    {
        id: 'perencanaan',
        title: 'Perencanaan',
        lead: 'RKAP menyimpan pagu. RUP memecahnya menjadi paket rencana. Hanya paket yang disetujui yang boleh dipakai permintaan dan pengadaan. Yang dikembalikan diperbaiki lalu diajukan ulang.',
        nodes: [
            box('rkap', 'RKAP', 0, 0, 'plan', 'plan-rkap'),
            box('rup', 'Daftar RUP', 0, 1, 'plan', 'plan'),
            box('form', 'Form paket rencana', 1.4, 1, 'plan', 'plan-edit'),
            box('aju', 'Ajukan', 0, 2, 'decide'),
            box('acc', 'Persetujuan', 0, 3, 'decide', 'plan-approval'),
            box('ok', 'Disetujui', 0, 4, 'done'),
            box('back', 'Dikembalikan', 1.4, 3, 'decide'),
            box('no', 'Ditolak', 2.6, 3, 'decide'),
        ],
        edges: [
            link('rkap', 'rup', 'acuan pagu'),
            link('rup', 'form', 'buat / ubah', 'right', 'left'),
            link('form', 'aju', 'simpan', 'bottom', 'top'),
            link('rup', 'aju'),
            link('aju', 'acc'),
            link('acc', 'ok', 'setuju'),
            link('acc', 'back', 'kembalikan', 'right', 'left'),
            link('acc', 'no', 'tolak', 'right', 'left'),
            link('back', 'form', 'perbaiki', 'top', 'bottom'),
        ],
    },
    {
        id: 'permintaan',
        title: 'Permintaan pembelian',
        lead: 'Unit pemohon menyusun Purchase Request, mengajukan dari halaman detail, lalu approver memutuskan. Tim pengadaan memantau permintaan yang sedang berjalan tanpa harus menjadi pemohon.',
        nodes: [
            box('form', 'Susun permintaan', 0, 0, 'request', 'request-edit'),
            box('list', 'Daftar permintaan', 0, 1, 'request', 'request'),
            box('detail', 'Detail & ajukan', 0, 2, 'request', 'request-view'),
            box('inbox', 'Kotak tugas', 1.5, 2, 'decide', 'request-inbox'),
            box('acc', 'Persetujuan', 0, 3, 'decide', 'request-approval'),
            box('back', 'Dikembalikan', 1.5, 3, 'decide'),
            box('ok', 'Disetujui', 0, 4, 'done'),
            box('watch', 'Monitoring lintas unit', 1.5, 4, 'procure', 'request-monitoring'),
            box('sum', 'Ringkasan', 2.9, 4, 'procure', 'request-summary'),
        ],
        edges: [
            link('form', 'list', 'simpan'),
            link('list', 'detail'),
            link('detail', 'inbox', 'masuk antrian', 'right', 'left'),
            link('detail', 'acc', 'ajukan'),
            link('acc', 'ok', 'setuju'),
            link('acc', 'back', 'kembalikan', 'right', 'left'),
            link('back', 'form', 'perbaiki', 'top', 'bottom'),
            link('ok', 'watch', 'pantau', 'right', 'left'),
            link('watch', 'sum', 'rekap', 'right', 'left'),
        ],
    },
    {
        id: 'pengadaan',
        title: 'Pengadaan dan tahap',
        lead: 'Tim pengadaan menyusun Procurement Request dari rencana atau permintaan yang sudah disetujui, lalu membentuk paket. Tender melewati pengumuman sampai sanggah. Penunjukan dan pengadaan langsung memakai jalur yang lebih pendek. Penyedia masuk lewat portal dan penawaran.',
        nodes: [
            box('pr', 'Procurement Request', 1, 0, 'procure', 'procurement-request'),
            box('acc', 'Persetujuan', 1, 1, 'decide', 'procurement-request-approval'),
            box('bentuk', 'Bentuk paket', 1, 2, 'procure', 'paket-edit'),
            box('paket', 'Daftar paket', 1, 3, 'procure', 'paket'),
            box('proses', 'Ruang proses', 2.45, 3, 'procure', 'procurement-process'),
            box('tender', 'Tender terbuka', 0, 4, 'stage', 'paket-tender'),
            box('terbatas', 'Tender terbatas', 1, 4, 'stage', 'paket-tender-terbatas'),
            box('tunjuk', 'Penunjukan', 2, 4, 'stage', 'paket-penunjukan'),
            box('langsung', 'Pengadaan langsung', 3, 4, 'stage', 'paket-pengadaan-langsung'),
            box('umum', 'Pengumuman', 0.5, 5, 'stage', 'stage-pengumuman'),
            box('saya', 'Paket saya', 2.45, 5, 'vendor', 'paket-saya'),
            box('aanwijzing', 'Aanwijzing', 0.5, 6, 'stage', 'stage-aanwijzing'),
            box('kual', 'Kualifikasi', 0.5, 7, 'stage', 'stage-kualifikasi'),
            box('bid', 'e-Bidding', 0, 8, 'stage', 'stage-bidding'),
            box('beauty', 'Beauty contest', 1, 8, 'stage', 'stage-beauty-contest'),
            box('lelang', 'Reverse auction', 2, 8, 'stage', 'stage-reverse-auction'),
            box('bidven', 'Form penawaran', 3, 8, 'vendor', 'vendor-bidding-edit'),
            box('eval', 'Evaluasi', 1, 9, 'stage', 'stage-evaluasi'),
            box('nego', 'Negosiasi', 1, 10, 'stage', 'stage-negosiasi'),
            box('sanggah', 'Masa sanggah', 1, 11, 'stage', 'stage-masa-sanggah'),
            box('menang', 'Penetapan', 1, 12, 'decide', 'penetapan'),
        ],
        edges: [
            link('pr', 'acc', 'ajukan'),
            link('acc', 'bentuk', 'disetujui'),
            link('bentuk', 'paket'),
            link('paket', 'proses', 'buka tahap', 'right', 'left'),
            link('paket', 'tender'),
            link('paket', 'terbatas'),
            link('paket', 'tunjuk'),
            link('paket', 'langsung'),
            link('tender', 'umum'),
            link('terbatas', 'umum'),
            link('umum', 'saya', 'undangan', 'right', 'left'),
            link('umum', 'aanwijzing'),
            link('aanwijzing', 'kual'),
            link('kual', 'bid'),
            link('kual', 'beauty'),
            link('kual', 'lelang'),
            link('bid', 'bidven', 'isi penawaran', 'right', 'left'),
            link('bid', 'eval'),
            link('beauty', 'eval'),
            link('lelang', 'eval'),
            link('tunjuk', 'nego', 'undangan'),
            link('eval', 'nego'),
            link('nego', 'sanggah'),
            link('sanggah', 'menang'),
            link('langsung', 'menang', 'tanpa lelang'),
        ],
    },
    {
        id: 'kontrak',
        title: 'Kontrak',
        lead: 'Penutupan pengadaan menerbitkan kontrak. Pelaksanaan dipantau dari daftar dan profil. Progres, pembayaran, dan BAST berjalan berdampingan, lalu kinerja penyedia dinilai sebelum kontrak ditutup.',
        nodes: [
            box('tutup', 'Penutupan', 1, 0, 'contract', 'contract-closure'),
            box('form', 'Data kontrak', 0, 1, 'contract', 'contract-edit'),
            box('list', 'Daftar kontrak', 1, 1, 'contract', 'contract'),
            box('profil', 'Profil kontrak', 2, 1, 'contract', 'contract-view'),
            box('progres', 'Progres', 0, 2, 'contract', 'contract-progress'),
            box('bayar', 'Pembayaran', 1, 2, 'contract', 'contract-payment'),
            box('bast', 'Pemeriksaan & BAST', 2, 2, 'contract', 'contract-bast'),
            box('bastv', 'Detail BAST', 3, 2, 'contract', 'contract-bast-view'),
            box('garansi', 'Garansi', 0, 3, 'contract', 'contract-warranty'),
            box('nilai', 'Kinerja penyedia', 1, 3, 'contract', 'contract-vendor-eval'),
            box('dasbor', 'Dasbor kontrak', 2, 3, 'contract', 'contract-dashboard'),
            box('ok', 'Ditutup', 1, 4, 'done'),
        ],
        edges: [
            link('tutup', 'list', 'terbit'),
            link('form', 'list', 'simpan', 'right', 'left'),
            link('list', 'profil', 'buka', 'right', 'left'),
            link('list', 'progres'),
            link('list', 'bayar'),
            link('list', 'bast'),
            link('bast', 'bastv', 'detail', 'right', 'left'),
            link('progres', 'nilai'),
            link('bayar', 'nilai'),
            link('bast', 'garansi'),
            link('bast', 'nilai'),
            link('nilai', 'ok'),
            link('list', 'dasbor', 'pantau'),
        ],
    },
    {
        id: 'penyedia',
        title: 'Penyedia',
        lead: 'Calon penyedia mengusulkan diri, diverifikasi, lalu mengisi profil. Setelah aktif, akun penyedia melihat undangan, mengikuti aanwijzing, dan mengirim penawaran hanya untuk paket miliknya.',
        nodes: [
            box('usul', 'Usulan penyedia', 0, 0, 'vendor', 'vendor-usulan'),
            box('form', 'Form usulan', 1.4, 0, 'vendor', 'vendor-usulan-edit'),
            box('acc', 'Verifikasi', 0, 1, 'decide', 'vendor-approval'),
            box('aktif', 'Data penyedia', 0, 2, 'vendor', 'vendor'),
            box('admin', 'Data untuk internal', 1.4, 2, 'procure', 'penyedia-data'),
            box('profil', 'Profil & NIB', 0, 3, 'vendor', 'vendor-profile'),
            box('akun', 'Akun penyedia', 1.4, 3, 'vendor', 'vendor-user'),
            box('home', 'Beranda penyedia', 0, 4, 'vendor', 'vendor-dashboard'),
            box('saya', 'Paket saya', 0, 5, 'vendor', 'paket-saya'),
            box('tender', 'Undangan & aanwijzing', 1.4, 5, 'vendor', 'tender'),
            box('bid', 'Penawaran', 0, 6, 'vendor', 'vendor-bidding-edit'),
        ],
        edges: [
            link('usul', 'form', 'isi', 'right', 'left'),
            link('usul', 'acc', 'ajukan'),
            link('acc', 'aktif', 'diterima'),
            link('aktif', 'admin', 'dibaca internal', 'right', 'left'),
            link('aktif', 'profil'),
            link('profil', 'akun', 'pengguna', 'right', 'left'),
            link('aktif', 'home'),
            link('home', 'saya'),
            link('saya', 'tender', 'lihat', 'right', 'left'),
            link('saya', 'bid', 'kirim harga'),
        ],
    },
    {
        id: 'master',
        title: 'Master dan persetujuan',
        lead: 'Admin menyiapkan metode, tahap, dan pemetaannya. Alur persetujuan memilih siapa yang menandatangani menurut jenis dokumen dan nilai. Layar transaksi hanya memakai hasil itu.',
        nodes: [
            box('cfg', 'Konfigurasi mesin', 1.5, 0, 'master', 'config-engine'),
            box('metode', 'Metode', 0, 1, 'master', 'master-metode'),
            box('tahap', 'Tahap', 1, 1, 'master', 'master-tahap'),
            box('peta', 'Pemetaan metode', 2, 1, 'master', 'master-pemetaan'),
            box('jenis', 'Jenis pengadaan', 3, 1, 'master', 'master-jenis-pengadaan'),
            box('org', 'Struktur organisasi', 0.5, 2, 'master', 'master-organisasi'),
            box('alur', 'Alur persetujuan', 2, 2, 'master', 'workflow'),
            box('dok', 'Jenis dokumen', 3.2, 2, 'master', 'master-jenis-dokumen'),
            box('plan', 'Persetujuan rencana', 0.5, 3, 'decide', 'plan-approval'),
            box('pr', 'Persetujuan permintaan', 1.7, 3, 'decide', 'request-approval'),
            box('proc', 'Persetujuan pengadaan', 2.9, 3, 'decide', 'procurement-request-approval'),
        ],
        edges: [
            link('cfg', 'metode'),
            link('cfg', 'tahap'),
            link('cfg', 'peta'),
            link('cfg', 'jenis'),
            link('metode', 'peta'),
            link('tahap', 'peta'),
            link('cfg', 'org'),
            link('cfg', 'alur'),
            link('dok', 'alur', 'flag dokumen', 'left', 'right'),
            link('org', 'alur', 'penerima langkah', 'right', 'left'),
            link('alur', 'plan'),
            link('alur', 'pr'),
            link('alur', 'proc'),
        ],
    },
];

/** Aktor dan apa yang mereka kerjakan. */
export const ACTORS: CatalogActor[] = [
    {
        id: 'developer',
        name: 'Pengembang',
        summary: 'Tim pembangun sistem. Memegang akses penuh di lingkungan pengembangan, termasuk alat framework.',
        does: ['Membuka setiap modul', 'Memeriksa izin dan data', 'Memakai alat pengembang'],
    },
    {
        id: G.sys,
        name: 'Admin Sistem',
        summary: 'Mengatur mesin pengadaan, pengguna, dan tampilan. Bukan pelaksana paket harian.',
        does: ['Mengatur konfigurasi metode dan flag', 'Mengelola pengguna dan grup', 'Melihat dasbor lintas unit'],
    },
    {
        id: G.md,
        name: 'Admin Master Data',
        summary: 'Merawat referensi yang dipakai semua transaksi: metode, tahap, jenis, KBLI, organisasi, dan alur.',
        does: ['Mengisi master referensi', 'Menyusun alur persetujuan', 'Memetakan tahap ke metode'],
    },
    {
        id: G.unit,
        name: 'Unit Pemohon',
        summary: 'Unit yang membutuhkan barang atau jasa. Menyusun rencana dan permintaan, lalu menunggu keputusan.',
        does: ['Mencatat RKAP dan RUP', 'Membuat Purchase Request', 'Memperbaiki dokumen yang dikembalikan'],
    },
    {
        id: G.appr,
        name: 'Approver',
        summary: 'Pejabat yang memutuskan rencana, permintaan, dan procurement request sesuai alur dan nilai.',
        does: ['Menyetujui, mengembalikan, atau menolak', 'Melihat riwayat keputusan', 'Bekerja dari kotak tugas'],
    },
    {
        id: G.apprProc,
        name: 'Approver Pengadaan',
        summary: 'Kepala divisi pengadaan. Meninjau paket dan permintaan masuk tanpa membentuk paket.',
        does: ['Meninjau paket', 'Membaca permintaan masuk', 'Membuka beranda review'],
    },
    {
        id: G.tim,
        name: 'Tim Pengadaan',
        summary: 'Menyusun paket, menjalankan tahap, mengevaluasi penawaran, dan menuntun kontrak sampai penetapan.',
        does: ['Membentuk procurement request dan paket', 'Mengelola tahap pemilihan', 'Memantau permintaan dan kontrak'],
    },
    {
        id: G.periksa,
        name: 'Tim Pemeriksa',
        summary: 'Memeriksa berita acara evaluasi sebelum hasil dikunci.',
        does: ['Meninjau hasil evaluasi', 'Menyetujui berita acara'],
    },
    {
        id: G.legal,
        name: 'Legal',
        summary: 'Menangani perjanjian pada pola penutupan yang menyerahkan draf ke legal.',
        does: ['Meninjau draf perjanjian', 'Membaca profil kontrak'],
    },
    {
        id: G.bast,
        name: 'Pemeriksa BAST',
        summary: 'Memeriksa barang atau pekerjaan dan menandatangani berita acara serah terima.',
        does: ['Membuka antrean BAST', 'Mencatat hasil pemeriksaan'],
    },
    {
        id: G.vendor,
        name: 'Penyedia',
        summary: 'Perusahaan peserta. Hanya melihat profil sendiri, undangan, dan paket yang memang ditujukan kepadanya.',
        does: ['Mengisi profil dan dokumen', 'Mengikuti aanwijzing', 'Mengirim penawaran dan melihat kontraknya'],
    },
    {
        id: G.ex,
        name: 'Eksekutif',
        summary: 'Pimpinan yang membaca gambaran keseluruhan tanpa mengubah transaksi.',
        does: ['Membuka dasbor', 'Membaca laporan dan monitoring', 'Melihat status kontrak'],
    },
    {
        id: G.pic,
        name: 'Pemilik Kontrak',
        summary: 'PIC pelaksanaan. Mengawasi kontrak yang menjadi tanggung jawabnya.',
        does: ['Membuka profil kontrak', 'Mengajukan perubahan data', 'Memantau progres dan tagihan'],
    },
    {
        id: G.was,
        name: 'Pengawas Teknis',
        summary: 'Memeriksa kemajuan pekerjaan di lapangan dan hasil inspeksi.',
        does: ['Mencatat progres', 'Meninjau kesiapan serah terima'],
    },
];

/** Katalog modul domain dan framework. */
export const MODULES: CatalogModule[] = [
    mod('presentation', 'Penjelasan sistem', 'Penjelasan', 'Halaman ini: peta alur, katalog modul, dan peran aktor.', [G.dev]),

    mod('config-engine', 'Konfigurasi mesin', 'Master & konfigurasi', 'Mengatur jenis rencana, bentuk permintaan, dan perilaku mesin per instansi.', [G.sys]),
    mod('master-metode', 'Metode pengadaan', 'Master & konfigurasi', 'Daftar metode: tender, penunjukan, pengadaan langsung, dan lainnya.', [G.md, G.sys]),
    mod('master-tahap', 'Tahap', 'Master & konfigurasi', 'Katalog tahap yang bisa dipasang pada sebuah metode.', [G.md, G.sys]),
    mod('master-pemetaan', 'Pemetaan metode', 'Master & konfigurasi', 'Menentukan tahap mana yang dipakai, urutannya, dan mana yang wajib.', [G.md, G.sys]),
    mod('master-jenis-pengadaan', 'Jenis pengadaan', 'Master & konfigurasi', 'Jenis barang, jasa, atau pekerjaan yang melekat pada paket.', [G.md, G.sys]),
    mod('master-jenis-dokumen', 'Jenis dokumen', 'Master & konfigurasi', 'Jenis dokumen dan tanda yang mengikat alur persetujuan.', [G.md, G.sys]),
    mod('master-jenis-kontrak', 'Jenis kontrak', 'Master & konfigurasi', 'Bentuk perjanjian yang boleh dipilih saat penutupan.', [G.md, G.sys]),
    mod('master-kbli', 'KBLI', 'Master & konfigurasi', 'Kode klasifikasi usaha untuk mencocokkan penyedia dan paket.', [G.md, G.sys]),
    mod('master-profil-evaluasi', 'Profil evaluasi', 'Master & konfigurasi', 'Bobot penilaian harga, teknis, dan komponen lain.', [G.md, G.sys]),
    mod('master-item', 'Barang dan jasa', 'Master & konfigurasi', 'Referensi item yang bisa dipakai pada permintaan dan paket.', [G.md, G.sys]),
    mod('workflow', 'Workflow', 'Master & konfigurasi', 'Katalog alur kerja berversi: langkah, penerima, routing, dan publikasi.', [G.md, G.sys]),
    mod('master-instansi', 'Instansi', 'Master & konfigurasi', 'Akar struktur organisasi tiap instansi.', [G.md, G.sys]),
    mod('master-level-instansi', 'Level instansi', 'Master & konfigurasi', 'Tingkatan instansi, misalnya pusat, regional, atau cabang.', [G.md, G.sys]),
    mod('master-level', 'Jenjang unit', 'Master & konfigurasi', 'Jenjang unit kerja di dalam satu level instansi.', [G.md, G.sys]),
    mod('master-organisasi', 'Organisasi', 'Master & konfigurasi', 'Pohon unit kerja, jabatan, dan pejabat yang menjabat.', [G.md, G.sys]),
    mod('master-user-instansi', 'Pengguna instansi', 'Master & konfigurasi', 'Membatasi pengguna pada instansi yang menjadi cakupannya.', [G.md, G.sys]),

    mod('plan-rkap', 'RKAP', 'Perencanaan', 'Pagu anggaran tahunan yang menjadi acuan rencana paket.', [G.unit, G.appr, G.ex, G.tim]),
    mod('plan', 'RUP', 'Perencanaan', 'Daftar paket rencana berikut status persetujuannya.', [G.unit, G.appr, G.tim, G.ex]),
    mod('plan-edit', 'Form RUP', 'Perencanaan', 'Form lengkap untuk menambah atau memperbaiki satu paket rencana.', [G.unit]),
    mod('plan-approval', 'Persetujuan RUP', 'Perencanaan', 'Antrian keputusan atas paket rencana.', [G.appr]),

    mod('request', 'Purchase Request', 'Permintaan', 'Daftar permintaan dari unit pemohon.', [G.unit, G.appr, G.tim, G.ex]),
    mod('request-edit', 'Form permintaan', 'Permintaan', 'Form penyusun Purchase Request.', [G.unit]),
    mod('request-view', 'Detail permintaan', 'Permintaan', 'Profil permintaan, riwayat, dan tombol ajukan.', [G.unit, G.appr, G.tim, G.ex]),
    mod('request-approval', 'Persetujuan permintaan', 'Permintaan', 'Keputusan approver atas Purchase Request.', [G.appr]),
    mod('request-inbox', 'Kotak tugas', 'Permintaan', 'Tugas persetujuan yang menunggu pengguna yang sedang login.', [G.appr, G.unit]),
    mod('request-monitoring', 'Monitoring permintaan', 'Permintaan', 'Pantauan permintaan berjalan dari seluruh unit. Hanya baca.', [G.tim, G.ex, G.sys]),
    mod('request-summary', 'Ringkasan permintaan', 'Permintaan', 'Ikhtisar permintaan untuk tim pengadaan.', [G.tim, G.ex]),
    mod('procurement-request', 'Procurement Request', 'Permintaan', 'Dokumen tim pengadaan yang menyiapkan pembentukan paket.', [G.tim, G.appr]),
    mod('procurement-request-approval', 'Persetujuan Procurement Request', 'Permintaan', 'Keputusan atas Procurement Request sebelum menjadi paket.', [G.appr, G.tim]),
    mod('prakondisi', 'Prakondisi', 'Permintaan', 'Izin prinsip atau persetujuan anggaran bila fitur ini diaktifkan.', [G.unit, G.appr]),

    mod('paket', 'Paket', 'Pengadaan', 'Daftar paket dan pintu masuk ke proses pemilihan.', [G.tim, G.ex]),
    mod('paket-edit', 'Form paket', 'Pengadaan', 'Menyusun paket dari procurement request yang sudah disetujui.', [G.tim]),
    mod('procurement-paket-view', 'Detail paket', 'Pengadaan', 'Profil paket untuk dibaca dari daftar.', [G.tim, G.ex]),
    mod('procurement-paket-edit', 'Ubah paket', 'Pengadaan', 'Perbaikan data paket selama status masih mengizinkan.', [G.tim]),
    mod('procurement-process', 'Proses pengadaan', 'Pengadaan', 'Ruang kerja tahap bagi tim pengadaan.', [G.tim], 'panel'),
    mod('procurement-process-vendor', 'Proses untuk penyedia', 'Pengadaan', 'Tahap yang sama, dilihat dari sisi penyedia yang diundang.', [G.vendor], 'panel'),
    mod('paket-tender', 'Tender terbuka', 'Pengadaan', 'Jalur paket dengan pengumuman terbuka.', [G.tim]),
    mod('paket-tender-terbatas', 'Tender terbatas', 'Pengadaan', 'Jalur paket yang mengundang penyedia tertentu.', [G.tim]),
    mod('paket-penunjukan', 'Penunjukan langsung', 'Pengadaan', 'Jalur penunjukan tanpa pelelangan terbuka.', [G.tim]),
    mod('paket-pengadaan-langsung', 'Pengadaan langsung', 'Pengadaan', 'Jalur pembelian langsung sesuai ambang metode.', [G.tim]),
    mod('paket-pekerjaan', 'Pekerjaan paket', 'Pengadaan', 'Rincian pekerjaan atau item di dalam paket.', [G.tim]),
    mod('paket-pekerjaan-edit', 'Form pekerjaan', 'Pengadaan', 'Mengubah rincian pekerjaan paket.', [G.tim]),
    mod('paket-pekerjaan-view', 'Detail pekerjaan', 'Pengadaan', 'Membaca rincian pekerjaan paket.', [G.tim, G.ex]),
    mod('paket-kalender', 'Kalender pengadaan', 'Pengadaan', 'Jadwal tahap lintas paket.', [G.tim, G.ex]),
    mod('paket-saya', 'Paket saya', 'Pengadaan', 'Daftar paket yang diundang ke penyedia yang sedang login.', [G.vendor]),
    mod('paket-saya-view', 'Detail paket saya', 'Pengadaan', 'Profil satu paket dari sisi penyedia.', [G.vendor]),
    mod('tender', 'Tender penyedia', 'Pengadaan', 'Undangan, aanwijzing, dan informasi non-harga untuk penyedia.', [G.vendor, G.tim]),

    mod('stage-pengumuman', 'Pengumuman', 'Tahap pengadaan', 'Mengumumkan paket kepada penyedia.', [G.tim]),
    mod('stage-pengumuman-edit', 'Form pengumuman', 'Tahap pengadaan', 'Menyusun isi pengumuman.', [G.tim]),
    mod('stage-pengumuman-email', 'Surel pengumuman', 'Tahap pengadaan', 'Mengirim pengumuman ke penyedia yang diundang.', [G.tim]),
    mod('stage-aanwijzing', 'Aanwijzing', 'Tahap pengadaan', 'Jadwal dan materi penjelasan paket.', [G.tim, G.vendor]),
    mod('stage-aanwijzing-edit', 'Form aanwijzing', 'Tahap pengadaan', 'Menyusun jadwal aanwijzing.', [G.tim]),
    mod('stage-aanwijzing-view', 'Detail aanwijzing', 'Tahap pengadaan', 'Membaca materi aanwijzing.', [G.tim, G.vendor]),
    mod('stage-aanwijzing-process', 'Proses aanwijzing', 'Tahap pengadaan', 'Menjalankan sesi aanwijzing.', [G.tim]),
    mod('stage-aanwijzing-ba', 'Berita acara aanwijzing', 'Tahap pengadaan', 'Mencatat hasil aanwijzing.', [G.tim]),
    mod('stage-kualifikasi', 'Kualifikasi', 'Tahap pengadaan', 'Memeriksa syarat peserta sebelum penawaran dinilai.', [G.tim]),
    mod('stage-bidding', 'e-Bidding', 'Tahap pengadaan', 'Ronde penawaran harga dan dokumen.', [G.tim]),
    mod('stage-bidding-edit', 'Form ronde bidding', 'Tahap pengadaan', 'Mengatur ronde penawaran.', [G.tim]),
    mod('stage-beauty-contest', 'Beauty contest', 'Tahap pengadaan', 'Presentasi proposal tanpa fokus pada harga semata.', [G.tim]),
    mod('stage-beauty-contest-edit', 'Form beauty contest', 'Tahap pengadaan', 'Menyusun jadwal presentasi.', [G.tim]),
    mod('stage-beauty-contest-view', 'Detail beauty contest', 'Tahap pengadaan', 'Membaca undangan presentasi.', [G.tim, G.vendor]),
    mod('stage-beauty-contest-process', 'Proses beauty contest', 'Tahap pengadaan', 'Menjalankan sesi presentasi.', [G.tim]),
    mod('stage-beauty-contest-ba', 'Berita acara beauty contest', 'Tahap pengadaan', 'Mencatat hasil presentasi.', [G.tim]),
    mod('stage-reverse-auction', 'Reverse auction', 'Tahap pengadaan', 'Lelang dengan penawaran yang turun.', [G.tim, G.vendor]),
    mod('stage-evaluasi', 'Tahap evaluasi', 'Tahap pengadaan', 'Penilaian administrasi, teknis, dan harga pada paket.', [G.tim, G.periksa]),
    mod('stage-negosiasi', 'Negosiasi', 'Tahap pengadaan', 'Klarifikasi dan negosiasi dengan calon pemenang.', [G.tim]),
    mod('stage-masa-sanggah', 'Masa sanggah', 'Tahap pengadaan', 'Jendela sanggahan setelah pengumuman hasil.', [G.tim, G.vendor]),

    mod('evaluasi', 'Evaluasi', 'Evaluasi & penetapan', 'Mesin nilai: harga terendah atau skor berbobot, berikut sanggahan.', [G.tim, G.periksa]),
    mod('penetapan', 'Penetapan', 'Evaluasi & penetapan', 'Menetapkan pemenang dan menunjuk pelaksana.', [G.tim, G.appr]),

    mod('contract-closure', 'Penutupan pengadaan', 'Kontrak', 'Menerbitkan PO, SPK, atau perjanjian dari paket yang sudah ditetapkan.', [G.tim, G.legal]),
    mod('contract', 'Kontrak', 'Kontrak', 'Daftar kontrak yang sedang atau selesai dilaksanakan.', [G.tim, G.pic, G.vendor, G.ex]),
    mod('contract-view', 'Profil kontrak', 'Kontrak', 'Hero, dokumen, addendum, dan riwayat satu kontrak.', [G.tim, G.pic, G.vendor, G.ex, G.legal]),
    mod('contract-edit', 'Form kontrak', 'Kontrak', 'Mengubah data induk kontrak yang masih boleh diubah.', [G.tim, G.pic]),
    mod('contract-progress', 'Progres', 'Kontrak', 'Laporan kemajuan pekerjaan yang diverifikasi pengawas.', [G.tim, G.pic, G.was, G.vendor]),
    mod('contract-payment', 'Pembayaran', 'Kontrak', 'Termin, tagihan, dan pencatatan bayar.', [G.tim, G.pic, G.vendor]),
    mod('contract-bast', 'BAST', 'Kontrak', 'Antrean pemeriksaan dan berita acara serah terima.', [G.tim, G.bast, G.was]),
    mod('contract-bast-view', 'Detail BAST', 'Kontrak', 'Profil satu berita acara serah terima.', [G.tim, G.bast, G.was, G.vendor]),
    mod('contract-warranty', 'Garansi', 'Kontrak', 'Masa garansi dan klaim setelah serah terima.', [G.tim, G.pic, G.vendor]),
    mod('contract-vendor-eval', 'Kinerja penyedia', 'Kontrak', 'Daftar penilaian kinerja setelah pelaksanaan.', [G.tim, G.ex]),
    mod('contract-vendor-eval-edit', 'Form kinerja', 'Kontrak', 'Mengisi skor kinerja berbobot.', [G.tim]),
    mod('contract-dashboard', 'Dasbor kontrak', 'Kontrak', 'Potret portofolio kontrak.', [G.tim, G.ex, G.pic]),

    mod('vendor-usulan', 'Usulan penyedia', 'Penyedia', 'Daftar calon penyedia yang mendaftar.', [G.vendor, G.tim, G.md]),
    mod('vendor-usulan-edit', 'Form usulan', 'Penyedia', 'Form pendaftaran calon penyedia.', [G.vendor]),
    mod('vendor-approval', 'Verifikasi penyedia', 'Penyedia', 'Menerima atau menolak usulan penyedia.', [G.tim, G.md, G.sys]),
    mod('vendor', 'Penyedia', 'Penyedia', 'Data penyedia yang sudah terdaftar.', [G.tim, G.md, G.vendor, G.ex]),
    mod('vendor-edit', 'Form penyedia', 'Penyedia', 'Mengubah data induk penyedia.', [G.tim, G.vendor]),
    mod('vendor-profile', 'Profil penyedia', 'Penyedia', 'Profil usaha, NIB, dan dokumen penyedia.', [G.vendor, G.tim]),
    mod('vendor-profile-edit', 'Form profil', 'Penyedia', 'Melengkapi profil dan dokumen.', [G.vendor]),
    mod('vendor-user', 'Akun penyedia', 'Penyedia', 'Menghubungkan pengguna login dengan perusahaan penyedia.', [G.sys, G.tim, G.vendor]),
    mod('vendor-dashboard', 'Beranda penyedia', 'Penyedia', 'Halaman awal akun penyedia.', [G.vendor]),
    mod('portal-publik', 'Portal publik', 'Penyedia', 'Halaman pengunjung di /front: pengadaan, pengumuman, dan kebijakan, tanpa login.', [G.all], 'panel'),
    mod('berita', 'Berita', 'Komunikasi', 'Daftar berita dan pengumuman beserta kategori.', [G.dev, G.sys, G.tim]),
    mod('berita-entry', 'Tulis berita', 'Komunikasi', 'Form berita: editor, sampul, dan tujuan pembaca.', [G.sys, G.tim], 'panel'),
    mod('berita-view', 'Baca berita', 'Komunikasi', 'Halaman baca satu berita atau pengumuman.', [G.sys, G.tim, G.unit, G.vendor, G.ex], 'panel'),
    mod('dashboard-vendor', 'Dasbor populasi penyedia', 'Penyedia', 'Gambaran populasi penyedia untuk pengguna internal.', [G.tim, G.ex, G.md]),
    mod('penyedia-data', 'Data penyedia internal', 'Penyedia', 'Bacaan data penyedia untuk keperluan internal.', [G.tim, G.md, G.ex]),
    mod('vendor-bidding-edit', 'Form penawaran', 'Penyedia', 'Penyedia mengirim penawaran pada ronde yang dibuka.', [G.vendor]),

    mod('dashboard-eksekutif', 'Dasbor eksekutif', 'Dasbor & laporan', 'Ringkasan pimpinan lintas pengadaan.', [G.ex, G.sys, G.tim]),
    mod('dashboard-procurement', 'Dasbor pengadaan', 'Dasbor & laporan', 'Ringkasan operasional paket dan tahap.', [G.tim, G.ex]),
    mod('dashboard-permintaan', 'Dasbor permintaan', 'Dasbor & laporan', 'Ringkasan Purchase Request.', [G.tim, G.ex, G.unit]),
    mod('dashboard-harga', 'Dasbor harga', 'Dasbor & laporan', 'Gambaran harga dan perbandingan.', [G.tim, G.ex]),
    mod('dashboard-kinerja-vendor', 'Dasbor kinerja penyedia', 'Dasbor & laporan', 'Peringkat kinerja penyedia setelah pelaksanaan.', [G.tim, G.ex]),
    mod('laporan', 'Laporan', 'Dasbor & laporan', 'Rekap operasional untuk dibaca dan diunduh.', [G.ex, G.tim]),

    mod('inventory', 'Persediaan', 'Pendukung', 'Permintaan barang internal. Dapat disembunyikan dari menu bila belum dipakai.', [G.unit, G.sys]),
    mod('customer', 'Mitra', 'Pendukung', 'Data mitra yang bukan penyedia.', [G.sys, G.md]),

    mod('dashboard', 'Beranda aplikasi', 'Framework', 'Halaman selamat datang setelah login.', [G.all], 'framework'),
    mod('home-developer', 'Beranda pengembang', 'Beranda', 'Beranda setelah login untuk pengembang.', [G.dev]),
    mod('home-admin', 'Beranda admin', 'Beranda', 'Beranda setelah login untuk admin sistem.', [G.dev, G.sys]),
    mod('home-unit-pemohon', 'Beranda pemohon', 'Beranda', 'Beranda pekerjaan unit pemohon.', [G.unit]),
    mod('home-approver', 'Beranda approver', 'Beranda', 'Beranda tugas persetujuan.', [G.appr]),
    mod('home-approver-pengadaan', 'Beranda approver pengadaan', 'Beranda', 'Beranda review paket dan PR masuk.', [G.apprProc]),
    mod('home-legal', 'Beranda legal', 'Beranda', 'Beranda handoff kontrak.', [G.legal]),
    mod('home-executive', 'Beranda eksekutif', 'Beranda', 'Beranda pimpinan; analitik tetap di dasbor eksekutif.', [G.ex]),
    mod('fw-my-profile', 'Profil saya', 'Framework', 'Pengguna mengubah profil akunnya.', [G.all], 'framework'),
    mod('fw-notifikasi', 'Notifikasi', 'Framework', 'Pemberitahuan tugas dan kejadian.', [G.all], 'framework'),
    mod('fw-inbox-message', 'Pesan masuk', 'Framework', 'Pesan internal antar pengguna.', [G.all], 'framework'),
    mod('fw-chat', 'Percakapan', 'Framework', 'Percakapan singkat di dalam aplikasi.', [G.all], 'framework'),
    mod('fw-berita', 'Berita framework', 'Framework', 'Modul lama. Digantikan modul Berita dan disembunyikan dari menu.', [G.sys], 'framework'),
    mod('konfigurasi-tampilan', 'Tampilan', 'Framework', 'Tema, warna, dan ikon menu.', [G.sys], 'framework'),
    mod('log-user-activity', 'Jejak aktivitas', 'Framework', 'Riwayat pemakaian untuk audit.', [G.sys], 'framework'),
    mod('user-group-management', 'Grup pengguna', 'Framework', 'Mengatur keanggotaan grup.', [G.sys], 'framework'),
    mod('user-otoritas', 'Otoritas pengguna', 'Framework', 'Melihat dan menyesuaikan izin pengguna.', [G.sys], 'framework'),
    mod('dev-user-groups', 'Grup (pengembang)', 'Framework', 'Alat pengembang untuk data grup.', [G.sys], 'framework'),
    mod('dev-user-group-management', 'Keanggotaan (pengembang)', 'Framework', 'Alat pengembang untuk keanggotaan grup.', [G.sys], 'framework'),
    mod('dev-user-otoritas', 'Otoritas (pengembang)', 'Framework', 'Alat pengembang untuk matriks izin.', [G.sys], 'framework'),
    mod('dev-module-user', 'Pengguna modul', 'Framework', 'Alat pengembang untuk akun pengguna.', [G.sys], 'framework'),
    mod('dev-modules', 'Registri modul', 'Framework', 'Daftar modul yang terpasang di framework.', [G.sys], 'framework'),
    mod('code-module', 'Modul kode', 'Framework', 'Alat pengembang untuk berkas modul.', [G.sys], 'framework'),
    mod('dev-db-explorer', 'Penjelajah data', 'Framework', 'Alat pengembang untuk melihat data.', [G.sys], 'framework'),
    mod('dev-file-explorer', 'Penjelajah berkas', 'Framework', 'Alat pengembang untuk berkas server.', [G.sys], 'framework'),
    mod('dev-backup-db', 'Cadangan data', 'Framework', 'Alat pengembang untuk cadangan basis data.', [G.sys], 'framework'),
    mod('dev-map-explorer', 'Peta contoh', 'Framework', 'Contoh peta di framework.', [G.sys], 'framework'),
    mod('doc-teknis', 'Catatan teknis', 'Framework', 'Catatan teknis bawaan framework.', [G.sys], 'framework'),
    mod('dev-ref-customer', 'Contoh daftar', 'Framework', 'Acuan tampilan daftar, detail, dan form.', [G.sys], 'framework'),
    mod('dev-ref-dashboard-customer', 'Contoh dasbor', 'Framework', 'Acuan tampilan dasbor.', [G.sys], 'framework'),
    mod('dev-ref-sebaran-customer', 'Contoh sebaran', 'Framework', 'Acuan peta sebaran.', [G.sys], 'framework'),
    mod('dev-sample-customer', 'Contoh pelanggan', 'Framework', 'Data contoh framework.', [G.sys], 'framework'),
    mod('dev-sample-cutord', 'Contoh pesanan', 'Framework', 'Data contoh framework.', [G.sys], 'framework'),
    mod('dev-sample-cutord-local', 'Contoh pesanan lokal', 'Framework', 'Data contoh framework.', [G.sys], 'framework'),
    mod('dev-sample-main', 'Contoh utama', 'Framework', 'Data contoh framework.', [G.sys], 'framework'),
    mod('cbt-demo-modul', 'Contoh CBT', 'Framework', 'Modul contoh bawaan framework.', [G.sys], 'framework'),
];

/** Modul yang terlihat untuk satu aktor. Pengembang melihat semuanya. */
export function modulesForActor(actorId: string): CatalogModule[] {
    if (actorId === 'developer') return MODULES;
    return MODULES.filter((item) => item.actors.includes('*') || item.actors.includes(actorId));
}

/** Masalah isi katalog. Kosong berarti diagram dan aktor konsisten. */
export function catalogIssues(): string[] {
    const issues: string[] = [];
    const ids = new Set<string>();
    for (const item of MODULES) {
        if (ids.has(item.id)) issues.push(`modul ganda ${item.id}`);
        ids.add(item.id);
        if (!GROUP_ORDER.includes(item.group as (typeof GROUP_ORDER)[number])) {
            issues.push(`${item.id} kelompok asing ${item.group}`);
        }
    }
    const actorIds = new Set(ACTORS.map((actor) => actor.id));
    for (const item of MODULES) {
        for (const actorId of item.actors) {
            if (actorId !== '*' && !actorIds.has(actorId)) issues.push(`${item.id} aktor asing ${actorId}`);
        }
    }
    for (const flow of [MAIN_FLOW, ...DOMAIN_FLOWS]) {
        const nodes = new Set<string>();
        for (const node of flow.nodes) {
            if (nodes.has(node.id)) issues.push(`${flow.id} kotak ganda ${node.id}`);
            nodes.add(node.id);
        }
        for (const edge of flow.edges) {
            if (!nodes.has(edge.from) || !nodes.has(edge.to)) {
                issues.push(`${flow.id} garis putus ${edge.from} → ${edge.to}`);
            }
        }
    }
    return issues;
}
