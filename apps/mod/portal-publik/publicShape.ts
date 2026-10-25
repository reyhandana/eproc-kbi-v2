/**
 * Bentuk data yang boleh keluar ke pengunjung.
 * Hanya kolom tampilan. Bukan baris mentah tabel.
 */

/** Satu paket yang sudah diumumkan. */
export type PublicProcurement = {
    id: string;
    title: string;
    number: string;
    method: string;
    category: string;
    status: string;
    deadline: string;
    description: string;
};

/** Satu berita tayang. `id` angka untuk data lama, slug untuk modul berita. */
export type PublicAnnouncement = {
    id: number | string;
    date: string;
    category: string;
    title: string;
    summary: string;
    body: string;
    cover: string;
};

/** Satu baris daftar hitam yang masih berlaku. */
export type PublicBlacklistRow = {
    name: string;
    ref: string;
    reason: string;
    period: string;
};

/** Batas baris satu respons, agar klien tidak menarik tabel besar. */
export const MAX_LIST = 50;

/** Panjang maksimal kata kunci pencarian. */
const MAX_QUERY = 80;

/** Nama bulan singkat untuk tampilan tanggal. */
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** UUID tenant. Huruf kecil, format standar. */
const TENANT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Terima hanya UUID. Nilai lain tidak dipakai sebagai filter tenant. */
export function parsePublicTenantId(raw: string): string | null {
    const value = raw.trim().toLowerCase();
    return TENANT_UUID.test(value) ? value : null;
}

/** Nomor publik paket. Menolak kosong, terlalu panjang, dan karakter kendali. */
export function publicKode(params: Record<string, unknown>): string | null {
    const raw = params.kode;
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (value.length < 1 || value.length > MAX_QUERY) {
        return null;
    }
    if (/[\u0000-\u001f]/.test(value)) {
        return null;
    }
    return value;
}

/** Id berita publik: bilangan bulat positif, bukan identifier lain. */
export function publicBeritaId(params: Record<string, unknown>): number | null {
    const raw = params.id;
    const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
    if (!/^[1-9]\d{0,9}$/.test(text)) {
        return null;
    }
    const id = Number(text);
    return id <= 2_000_000_000 ? id : null;
}

/** Kunci baca publik: id angka lama, atau slug modul berita. */
export function publicBeritaKey(params: Record<string, unknown>): { id: number } | { slug: string } | null {
    const numeric = publicBeritaId(params);
    if (numeric !== null) {
        return { id: numeric };
    }
    const raw = params.id;
    const slug = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 4 && slug.length <= 200) {
        return { slug };
    }
    return null;
}

/** Status saringan yang dikenali halaman. Selain ini diabaikan sebagai kosong hasil. */
export function publicStatus(params: Record<string, unknown>): '' | 'Dibuka' | 'Akan Datang' | 'Ditutup' | null {
    const raw = params.status;
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (value === '' || value === 'Dibuka' || value === 'Akan Datang' || value === 'Ditutup') {
        return value;
    }
    return null;
}

/** Teks saringan pendek. `null` bila berisi karakter kendali atau terlalu panjang. */
export function publicText(params: Record<string, unknown>, key: string): string | null {
    const raw = params[key];
    if (raw === undefined || raw === null || raw === '') {
        return '';
    }
    if (typeof raw !== 'string') {
        return null;
    }
    const value = raw.trim();
    if (value.length > MAX_QUERY || /[\u0000-\u001f]/.test(value)) {
        return null;
    }
    return value;
}

/** Buang tag dan rapikan spasi. Hasil dipotong agar respons tidak membesar. */
export function stripPublicText(value: unknown, max = 4000): string {
    const plain = String(value ?? '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/\s+/g, ' ')
        .trim();
    return plain.slice(0, max);
}

/** Bagian tanggal di zona Jakarta. */
function jakartaParts(value: unknown): { day: string; month: string; year: string; hour: string; minute: string } | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const date = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(date.getTime())) {
        return null;
    }
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(date);
    const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
    return { day: pick('day'), month: pick('month'), year: pick('year'), hour: pick('hour'), minute: pick('minute') };
}

/** Tanggal dan jam penawaran, zona Jakarta. */
export function formatWib(value: unknown): string {
    const parts = jakartaParts(value);
    if (parts === null || parts.month === '') {
        return '—';
    }
    const bulan = BULAN[Number(parts.month) - 1] ?? parts.month;
    return `${Number(parts.day)} ${bulan} ${parts.year}, ${parts.hour}:${parts.minute} WIB`;
}

/** Tanggal tanpa jam. */
export function formatTanggal(value: unknown): string {
    const parts = jakartaParts(value);
    if (parts === null || parts.month === '') {
        return '—';
    }
    const bulan = BULAN[Number(parts.month) - 1] ?? parts.month;
    return `${Number(parts.day)} ${bulan} ${parts.year}`;
}

/** Angka ribuan untuk kartu beranda. */
export function formatCount(value: number): string {
    return new Intl.NumberFormat('id-ID').format(value);
}

/** Status tampilan dari jendela waktu pengumuman. */
export function procurementStatus(mulai: unknown, batas: unknown, now = new Date()): 'Dibuka' | 'Akan Datang' | 'Ditutup' {
    const start = mulai ? new Date(String(mulai)) : null;
    const end = batas ? new Date(String(batas)) : null;
    const time = now.getTime();
    if (start && !Number.isNaN(start.getTime()) && start.getTime() > time) {
        return 'Akan Datang';
    }
    if (end && !Number.isNaN(end.getTime()) && end.getTime() < time) {
        return 'Ditutup';
    }
    return 'Dibuka';
}

/** Satu baris paket menjadi objek publik. `null` bila tidak punya nomor yang boleh ditampilkan. */
export function mapPengadaan(row: Record<string, unknown>, now = new Date()): PublicProcurement | null {
    const number = String(row.pengumuman_nomor ?? row.paket_kode ?? '').trim();
    if (number === '' || number.length > MAX_QUERY) {
        return null;
    }
    const title = stripPublicText(row.pengumuman_judul || row.paket_judul, 300);
    return {
        id: number,
        title: title || 'Pengadaan',
        number,
        method: stripPublicText(row.metode_nama, 80) || '—',
        category: stripPublicText(row.jenis_pengadaan_nama, 80) || '—',
        status: procurementStatus(row.pengumuman_mulai, row.pengumuman_batas_akhir, now),
        deadline: formatWib(row.pengumuman_batas_akhir),
        description: stripPublicText(row.pengumuman_uraian || row.paket_deskripsi, 2000),
    };
}

/** Satu berita tayang. Isi HTML dijadikan teks polos. Sampul hanya path modul berita. */
export function mapBerita(row: Record<string, unknown>): PublicAnnouncement | null {
    const slug = String(row.slug ?? row.berita_slug ?? '').trim().toLowerCase();
    const numeric = publicBeritaId({ id: row.id });
    const id = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 4 ? slug : numeric;
    if (id === null) {
        return null;
    }
    const jenis = String(row.berita_jenis ?? row.jenis ?? '');
    const coverRaw = String(row.berita_sampul ?? '');
    return {
        id,
        date: formatTanggal(row.berita_terbit_pada ?? row.published_at ?? row.berita_tayang_mulai ?? row.publish_start),
        category: stripPublicText(row.kategori_nama, 80) || (jenis === 'berita' ? 'Berita' : 'Pengumuman'),
        title: stripPublicText(row.berita_judul ?? row.judul, 300) || 'Pengumuman',
        summary: stripPublicText(row.berita_ringkasan ?? row.ringkasan, 500),
        body: stripPublicText(row.berita_isi ?? row.isi, 4000),
        cover: coverRaw.startsWith('/storage/berita/') ? coverRaw : '',
    };
}

/** Satu sanksi yang masih berlaku. Tanpa identitas internal vendor. */
export function mapBlacklist(row: Record<string, unknown>): PublicBlacklistRow {
    const selesai = row.vendor_blacklist_selesai;
    const sampai = selesai ? formatTanggal(selesai) : 'berlaku';
    const kode = stripPublicText(row.vendor_kode, 32);
    return {
        name: stripPublicText(row.vendor_nama, 200) || '—',
        ref: kode || '—',
        reason: stripPublicText(row.vendor_blacklist_alasan, 500),
        period: `${formatTanggal(row.vendor_blacklist_mulai)} – ${sampai}`,
    };
}

/** Halaman dan batas baris. Offset dibatasi lewat batas halaman. */
export function pageWindow(params: Record<string, unknown>): { page: number; limit: number; offset: number } {
    const pageRaw = Number(params.page ?? 1);
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.min(200, Math.floor(pageRaw)) : 1;
    const limitRaw = Number(params.limit ?? MAX_LIST);
    const limit = Number.isFinite(limitRaw) && limitRaw >= 1 ? Math.min(MAX_LIST, Math.floor(limitRaw)) : MAX_LIST;
    return { page, limit, offset: (page - 1) * limit };
}
