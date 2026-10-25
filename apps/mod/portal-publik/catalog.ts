/**
 * Teks kebijakan dan syarat portal.
 * Belum ada tabel isi resmi, jadi artikel ini tidak diambil dari database.
 */

/** Bagian artikel kebijakan atau syarat. */
export type PublicArticleSection = {
    heading: string;
    items?: string[];
    paragraphs?: string[];
};

/** Artikel kebijakan atau syarat. */
export type PublicArticle = {
    title: string;
    intro: string;
    notice: string;
    sections: PublicArticleSection[];
};

/** Teks kebijakan vendor untuk halaman /front/kebijakan. */
export const KEBIJAKAN: PublicArticle = {
    title: 'Kebijakan Pengelolaan Vendor',
    intro: 'Kebijakan ini menjadi pedoman umum bagi calon vendor dan vendor terdaftar dalam menjalankan hubungan bisnis melalui portal pengadaan perusahaan.',
    notice: 'Catatan: Materi halaman ini merupakan contoh untuk desain portal. Isi kebijakan final perlu disahkan oleh perusahaan.',
    sections: [
        {
            heading: '1. Prinsip Umum Pengadaan',
            items: [
                'Transparansi, akuntabilitas, persaingan yang sehat, dan perlakuan setara.',
                'Kepatuhan pada peraturan dan kebijakan internal yang berlaku.',
                'Pencegahan konflik kepentingan dan praktik penyuapan.',
            ],
        },
        {
            heading: '2. Persyaratan Vendor',
            items: [
                'Memiliki identitas badan usaha dan perizinan yang relevan serta masih berlaku.',
                'Memberikan informasi dan dokumen perusahaan yang benar.',
                'Memenuhi kompetensi, kapasitas, dan ketentuan pengadaan terkait.',
            ],
        },
        {
            heading: '3. Evaluasi Kinerja Vendor',
            paragraphs: [
                'Perusahaan dapat melakukan evaluasi berdasarkan ketepatan waktu, mutu, kepatuhan kontrak, komunikasi, dan aspek keselamatan kerja apabila relevan.',
            ],
        },
        {
            heading: '4. Sanksi dan Penanganan Pelanggaran',
            paragraphs: [
                'Pelanggaran dapat ditindaklanjuti melalui klarifikasi, peringatan, pembatasan partisipasi, hingga pencantuman dalam daftar hitam sesuai proses yang ditetapkan.',
            ],
        },
    ],
};

/** Teks syarat portal untuk halaman /front/syarat. */
export const SYARAT: PublicArticle = {
    title: 'Syarat dan Ketentuan Penggunaan Portal',
    intro: 'Dengan membuat akun dan menggunakan layanan portal pengadaan, pengguna menyatakan telah membaca dan memahami syarat dan ketentuan yang berlaku.',
    notice: 'Dokumen ini adalah contoh konten untuk prototipe, belum merupakan ketentuan hukum yang berlaku.',
    sections: [
        {
            heading: '1. Akun Pengguna',
            paragraphs: [
                'Pengguna bertanggung jawab menjaga keamanan akun, kata sandi, dan seluruh kegiatan yang berlangsung melalui akunnya.',
            ],
        },
        {
            heading: '2. Keakuratan Informasi',
            paragraphs: [
                'Pengguna harus menyampaikan data perusahaan, kontak, perizinan, dan dokumen pendukung yang benar serta terkini.',
            ],
        },
        {
            heading: '3. Penggunaan Sistem',
            paragraphs: [
                'Portal hanya boleh digunakan untuk kegiatan bisnis yang sah dan terkait proses pengadaan. Penyalahgunaan akun, manipulasi informasi, atau akses tanpa izin tidak diperbolehkan.',
            ],
        },
        {
            heading: '4. Kerahasiaan',
            paragraphs: [
                'Informasi pengadaan yang dikategorikan rahasia tidak boleh dibagikan tanpa persetujuan pihak yang berwenang.',
            ],
        },
        {
            heading: '5. Perubahan Ketentuan',
            paragraphs: [
                'Pengelola dapat memperbarui ketentuan dengan menerbitkan pemberitahuan melalui portal ini.',
            ],
        },
    ],
};
