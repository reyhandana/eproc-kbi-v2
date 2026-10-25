import { errValidate } from './fwUserFacingErrors.js';

/** Jenis tulisan yang dikelola modul berita. */
export const BERITA_JENIS = ['berita', 'pengumuman'] as const;

/** Status tayang tulisan. */
export const BERITA_STATUS = ['draf', 'terbit', 'arsip'] as const;

/** Sasaran pembaca yang boleh disimpan. */
export const AUDIENS_JENIS = [
    'publik',
    'unit_semua',
    'unit',
    'vendor_semua',
    'vendor_kategori',
    'vendor_pengadaan_aktif',
    'vendor_pengadaan',
] as const;

/** Jenis audiens yang menunjuk satu unit atau satu paket. */
const AUDIENS_BUTUH_REF = new Set(['unit', 'vendor_pengadaan']);

/** Kode kategori: segmen huruf/angka dipisah titik, tanpa spasi. */
const KODE_RE = /^[A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*$/;

/** UUID yang diterima sebagai rujukan audiens. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pesan untuk pengguna modul berita. */
export const BERITA_MSG = {
    JUDUL: 'Judul wajib diisi.',
    ISI: 'Isi berita wajib diisi sebelum diterbitkan.',
    AUDIENS: 'Pilih minimal satu tujuan pembaca sebelum diterbitkan.',
    JENIS: 'Jenis tulisan tidak dikenali.',
    STATUS: 'Status tulisan tidak dikenali.',
    NOT_FOUND: 'Berita tidak ditemukan.',
    KODE: 'Kode kategori hanya boleh huruf, angka, dan titik sebagai pemisah tingkat.',
    KODE_AKAR: 'Kode tingkat pertama tidak memakai titik. Contoh: 01.',
    KODE_ANAK: 'Kode anak harus meneruskan kode induk lalu satu tingkat. Contoh: 01.02.',
    KAT_NOT_FOUND: 'Kategori tidak ditemukan.',
    KAT_PAKAI: 'Kategori masih punya subkategori atau masih dipakai tulisan.',
    KAT_NAMA: 'Nama kategori wajib diisi.',
    TANGGAL: 'Rentang tayang tidak valid. Akhir tayang tidak boleh lebih awal dari awal tayang.',
    AKSES: 'Anda tidak dapat mengubah berita ini.',
    SAMPUL: 'Ukuran sampul maksimal 5 MB.',
    AUDIENS_BENTUK: 'Tujuan pembaca tidak lengkap.',
} as const;

/** Satu aturan sasaran pembaca yang sudah dinormalisasi. */
export type AudiensRule = {
    jenis: (typeof AUDIENS_JENIS)[number];
    ref_id: string | null;
    teks: string | null;
};

/** Konteks pembaca yang sudah dihitung (unit naik ke induk, paket yang diikuti). */
export type ReaderLens = {
    ancestorOrgIds: string[];
    hasUnit: boolean;
    vendorId: string | null;
    vendorKategori: string[];
    hasPaketAktif: boolean;
    paketIkutIds: string[];
};

/** Kolom urut yang diizinkan pada daftar. */
const SORT_COLUMNS: Record<string, string> = {
    judul: 'b.berita_judul',
    jenis: 'b.berita_jenis',
    status: 'b.berita_status',
    terbit: 'b.berita_terbit_pada',
    dibuat: 'b.created_at',
};

/** Rapikan teks parameter. */
export function beritaTrim(value: unknown): string {
    return String(value ?? '').trim();
}

/** UUID atau null. Nilai lain ditolak saat field wajib. */
export function beritaUuid(value: unknown): string | null {
    const text = beritaTrim(value).toLowerCase();
    return UUID_RE.test(text) ? text : null;
}

/** Jenis tulisan, atau lempar bila diisi tetapi tidak dikenal. Kosong menjadi berita. */
export function normalizeBeritaJenis(value: unknown): (typeof BERITA_JENIS)[number] {
    const text = beritaTrim(value).toLowerCase();
    if (text === '') {
        return 'berita';
    }
    if ((BERITA_JENIS as readonly string[]).includes(text)) {
        return text as (typeof BERITA_JENIS)[number];
    }
    throw errValidate(BERITA_MSG.JENIS);
}

/** Status tulisan. Kosong menjadi draf. */
export function normalizeBeritaStatus(value: unknown): (typeof BERITA_STATUS)[number] {
    const text = beritaTrim(value).toLowerCase();
    if (text === '') {
        return 'draf';
    }
    if ((BERITA_STATUS as readonly string[]).includes(text)) {
        return text as (typeof BERITA_STATUS)[number];
    }
    throw errValidate(BERITA_MSG.STATUS);
}

/** Kode kategori sesuai induk. Induk kosong berarti tingkat pertama. */
export function validateKategoriKode(kodeRaw: unknown, parentKode: string | null): string {
    const kode = beritaTrim(kodeRaw);
    if (!KODE_RE.test(kode) || kode.length > 64) {
        throw errValidate(BERITA_MSG.KODE);
    }
    const parent = beritaTrim(parentKode);
    if (parent === '') {
        if (kode.includes('.')) {
            throw errValidate(BERITA_MSG.KODE_AKAR);
        }
        return kode;
    }
    const prefix = `${parent}.`;
    const rest = kode.startsWith(prefix) ? kode.slice(prefix.length) : '';
    if (rest === '' || rest.includes('.')) {
        throw errValidate(BERITA_MSG.KODE_ANAK);
    }
    return kode;
}

/** Kode berikutnya pada tingkat yang sama: 01, 02, atau 01.03. */
export function nextKategoriKode(parentKode: string | null, existing: string[]): string {
    const parent = beritaTrim(parentKode);
    const prefix = parent === '' ? '' : `${parent}.`;
    let max = 0;
    for (const raw of existing) {
        const kode = beritaTrim(raw);
        const rest = prefix === '' ? kode : kode.startsWith(prefix) ? kode.slice(prefix.length) : '';
        if (!/^\d+$/.test(rest) || rest.includes('.')) {
            continue;
        }
        max = Math.max(max, Number(rest));
    }
    return `${prefix}${String(max + 1).padStart(2, '0')}`;
}

/** Slug URL dari judul. */
export function slugifyBerita(raw: unknown): string {
    const slug = beritaTrim(raw)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 180);
    const base = slug || 'berita';
    return base.length >= 4 ? base : `${base}-info`;
}

/** Teks polos dari HTML editor, untuk cek isi kosong. */
export function richTextPlain(html: unknown): string {
    return String(html ?? '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/** Susun ulang tujuan pembaca dan buang duplikat. */
export function normalizeAudiens(input: unknown): AudiensRule[] {
    if (input === undefined || input === null || input === '') {
        return [];
    }
    if (!Array.isArray(input)) {
        throw errValidate(BERITA_MSG.AUDIENS_BENTUK);
    }
    if (input.length > 40) {
        throw errValidate('Tujuan pembaca terlalu banyak. Maksimal 40 sasaran.');
    }
    const seen = new Set<string>();
    const rules: AudiensRule[] = [];
    for (const raw of input) {
        if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
            throw errValidate(BERITA_MSG.AUDIENS_BENTUK);
        }
        const row = raw as Record<string, unknown>;
        const jenis = beritaTrim(row.jenis).toLowerCase();
        if (!(AUDIENS_JENIS as readonly string[]).includes(jenis)) {
            throw errValidate(BERITA_MSG.AUDIENS_BENTUK);
        }
        const typed = jenis as AudiensRule['jenis'];
        const ref = beritaUuid(row.ref_id);
        const teks = beritaTrim(row.teks).slice(0, 200);
        if (AUDIENS_BUTUH_REF.has(typed) && ref === null) {
            throw errValidate(BERITA_MSG.AUDIENS_BENTUK);
        }
        if (typed === 'vendor_kategori' && teks === '') {
            throw errValidate(BERITA_MSG.AUDIENS_BENTUK);
        }
        const rule: AudiensRule = {
            jenis: typed,
            ref_id: AUDIENS_BUTUH_REF.has(typed) ? ref : null,
            teks: typed === 'vendor_kategori' ? teks : null,
        };
        const key = `${rule.jenis}|${rule.ref_id ?? ''}|${rule.teks ?? ''}`;
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        rules.push(rule);
    }
    return rules;
}

/** Saringan kotak masuk: semua yang boleh dibaca, hanya publik, atau hanya yang menyasar pembaca. */
export const INBOX_CAKUPAN = ['semua', 'publik', 'untuk_anda'] as const;

/** Nilai saringan cakupan kotak masuk. */
export type InboxCakupan = (typeof INBOX_CAKUPAN)[number];

/** Asal satu tulisan di kotak masuk. */
export type InboxSumber = 'publik' | 'untuk_anda' | 'keduanya';

/** Saringan cakupan. Nilai lain kembali ke semua. */
export function normalizeInboxCakupan(value: unknown): InboxCakupan {
    const text = beritaTrim(value).toLowerCase();
    if (text === 'publik' || text === 'untuk_anda') {
        return text;
    }
    return 'semua';
}

/** Saringan sudah/belum dibaca. Kosong berarti keduanya. */
export function normalizeInboxBaca(value: unknown): '' | 'belum' | 'sudah' {
    const text = beritaTrim(value).toLowerCase();
    if (text === 'belum' || text === 'sudah') {
        return text;
    }
    return '';
}

/** Publik, menyasar pembaca, atau keduanya. Dipakai label kotak masuk. */
export function classifyInboxSumber(rules: AudiensRule[], reader: ReaderLens): InboxSumber {
    const publik = rules.some((rule) => rule.jenis === 'publik');
    const personal = beritaVisibleToReader(
        rules.filter((rule) => rule.jenis !== 'publik'),
        reader,
    );
    if (publik && personal) {
        return 'keduanya';
    }
    if (personal) {
        return 'untuk_anda';
    }
    return 'publik';
}

/** Label singkat asal tulisan di kotak masuk. */
export function inboxSumberLabel(sumber: InboxSumber): string {
    if (sumber === 'untuk_anda') {
        return 'Untuk Anda';
    }
    if (sumber === 'keduanya') {
        return 'Publik dan untuk Anda';
    }
    return 'Publik';
}

/** Apakah pembaca internal/vendor berhak melihat tulisan yang sudah terbit. */
export function beritaVisibleToReader(rules: AudiensRule[], reader: ReaderLens): boolean {
    for (const rule of rules) {
        if (rule.jenis === 'publik') {
            return true;
        }
        if (rule.jenis === 'unit_semua' && reader.hasUnit) {
            return true;
        }
        if (rule.jenis === 'unit' && rule.ref_id !== null && reader.ancestorOrgIds.includes(rule.ref_id)) {
            return true;
        }
        if (reader.vendorId === null) {
            continue;
        }
        if (rule.jenis === 'vendor_semua') {
            return true;
        }
        if (rule.jenis === 'vendor_kategori' && rule.teks !== null && reader.vendorKategori.includes(rule.teks)) {
            return true;
        }
        if (rule.jenis === 'vendor_pengadaan_aktif' && reader.hasPaketAktif) {
            return true;
        }
        if (rule.jenis === 'vendor_pengadaan' && rule.ref_id !== null && reader.paketIkutIds.includes(rule.ref_id)) {
            return true;
        }
    }
    return false;
}

/** Terbit, sasaran halaman publik, dan masih di dalam jadwal tayang. */
export function beritaTayangUntukPublik(
    input: {
        status: string;
        audiens: { jenis: string }[];
        mulai: Date | null;
        selesai: Date | null;
    },
    now = new Date(),
): boolean {
    if (input.status !== 'terbit') {
        return false;
    }
    if (!input.audiens.some((row) => row.jenis === 'publik')) {
        return false;
    }
    if (input.mulai !== null && input.mulai.getTime() > now.getTime()) {
        return false;
    }
    if (input.selesai !== null && input.selesai.getTime() < now.getTime()) {
        return false;
    }
    return true;
}

/** Ringkasan sasaran untuk kolom daftar. */
export function describeAudiens(rules: { jenis: string; teks?: string | null }[]): string {
    const parts = rules
        .map((rule) => {
            const teks = beritaTrim(rule.teks);
            if (rule.jenis === 'publik') return 'Halaman publik';
            if (rule.jenis === 'unit_semua') return 'Semua unit';
            if (rule.jenis === 'unit') return teks === '' ? 'Unit tertentu' : `Unit ${teks}`;
            if (rule.jenis === 'vendor_semua') return 'Semua vendor';
            if (rule.jenis === 'vendor_kategori') return teks === '' ? 'Vendor berkategori' : `Vendor ${teks}`;
            if (rule.jenis === 'vendor_pengadaan_aktif') return 'Vendor pengadaan aktif';
            if (rule.jenis === 'vendor_pengadaan') return teks === '' ? 'Peserta pengadaan' : `Peserta ${teks}`;
            return '';
        })
        .filter((part) => part !== '');
    return parts.join(', ');
}

/** Whitelist urutan daftar. Kolom asing kembali ke tanggal terbit. */
export function resolveBeritaSort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } {
    const column = SORT_COLUMNS[beritaTrim(field)] ?? 'b.berita_terbit_pada';
    const dir = beritaTrim(order).toLowerCase() === 'asc' ? 'asc' : 'desc';
    return { column, dir };
}

/** Parse tanggal. Kosong menjadi null. Format salah ditolak. */
export function parseBeritaDate(value: unknown): Date | null {
    if (value === undefined || value === null || value === '') {
        return null;
    }
    const date = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(date.getTime())) {
        throw errValidate(BERITA_MSG.TANGGAL);
    }
    return date;
}
