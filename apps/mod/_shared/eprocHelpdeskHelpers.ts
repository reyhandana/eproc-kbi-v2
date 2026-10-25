/** Status tiket. `draft` belum diajukan. Sisanya bisa berputar. */
export const HELPDESK_STATUSES = [
    'draft',
    'terbuka',
    'diproses',
    'menunggu_vendor',
    'menunggu_pengadaan',
    'selesai',
    'ditutup',
] as const;

/** Tingkat urgensi tiket. */
export const HELPDESK_PRIORITAS = ['rendah', 'normal', 'tinggi', 'mendesak'] as const;

/** Status yang masih berjalan (belum selesai atau ditutup). */
const STATUS_AKTIF = ['terbuka', 'diproses', 'menunggu_vendor', 'menunggu_pengadaan'] as const;

/** Pihak yang memegang giliran balasan. */
export type HelpdeskAktor = 'vendor' | 'pengadaan';

/** Aksi status eksplisit, di luar balasan. */
export type HelpdeskAksiStatus = 'proses' | 'selesai' | 'tutup' | 'buka_kembali';

/** Kode status tiket. */
export type HelpdeskStatus = (typeof HELPDESK_STATUSES)[number];

/** Label status untuk pengguna. */
const STATUS_LABEL: Record<string, string> = {
    draft: 'Draf',
    terbuka: 'Terbuka',
    diproses: 'Diproses',
    menunggu_vendor: 'Menunggu penyedia',
    menunggu_pengadaan: 'Menunggu pengadaan',
    selesai: 'Selesai',
    ditutup: 'Ditutup',
};

/** Label urgensi untuk pengguna. */
const PRIORITAS_LABEL: Record<string, string> = {
    rendah: 'Rendah',
    normal: 'Normal',
    tinggi: 'Tinggi',
    mendesak: 'Mendesak',
};

/** Label aksi status untuk menu proses lanjutan. */
const AKSI_LABEL: Record<HelpdeskAksiStatus, string> = {
    proses: 'Tandai diproses',
    selesai: 'Tandai selesai',
    tutup: 'Tutup tiket',
    buka_kembali: 'Buka kembali',
};

/** Label jejak audit. */
const AUDIT_LABEL: Record<string, string> = {
    draft: 'Menyimpan draf',
    ajukan: 'Mengajukan tiket',
    ubah: 'Mengubah tiket',
    balas: 'Mengirim balasan',
    proses: 'Menandai tiket diproses',
    selesai: 'Menandai tiket selesai',
    tutup: 'Menutup tiket',
    buka_kembali: 'Membuka kembali tiket',
};

/** Pesan untuk pengguna. */
export const HELPDESK_MSG = {
    SIAP: 'Layanan helpdesk belum tersedia. Hubungi pengelola sistem.',
    NOT_FOUND: 'Tiket tidak ditemukan.',
    AKSES: 'Anda tidak memiliki akses ke tiket ini.',
    PENYEDIA: 'Akun ini belum terhubung ke data penyedia.',
    HANYA_PENYEDIA: 'Tiket diajukan dari akun penyedia.',
    JUDUL: 'Judul wajib diisi.',
    JUDUL_PANJANG: 'Judul maksimal 255 karakter.',
    KATEGORI: 'Pilih kategori tiket.',
    ISI: 'Isi tiket wajib diisi sebelum diajukan.',
    ISI_PANJANG: 'Isi tiket terlalu panjang.',
    PRIORITAS: 'Pilih tingkat urgensi.',
    PAKET: 'Pengadaan tidak ditemukan atau tidak terkait dengan penyedia ini.',
    STATUS: 'Tiket tidak bisa diubah pada status ini.',
    DRAFT_KUNCI: 'Tiket yang sudah diajukan tidak bisa dikembalikan menjadi draf.',
    BALAS: 'Balasan belum bisa dikirim pada status ini.',
    ISI_BALAS: 'Tulis balasan terlebih dahulu.',
    AKSI: 'Perubahan status ini tidak tersedia.',
    LAMPIRAN: 'Lampiran tidak ditemukan.',
    LAMPIRAN_MAX: 'Jumlah lampiran maksimal 8 berkas.',
    LAMPIRAN_KUNCI: 'Lampiran tidak bisa diubah pada status ini.',
} as const;

/** Kolom urut yang diizinkan. Kunci lain diabaikan. */
const SORT_COLUMNS: Record<string, string> = {
    kode: 't.helpdesk_tiket_kode',
    judul: 't.helpdesk_tiket_judul',
    status: 't.helpdesk_tiket_status',
    prioritas: 't.helpdesk_tiket_prioritas',
    diperbarui: 't.updated_at',
    dibuat: 't.created_at',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** UUID atau null bila format tidak sah. */
export function helpdeskUuid(value: unknown): string | null {
    const text = String(value ?? '').trim();
    return UUID_RE.test(text) ? text : null;
}

/** Label status, atau kode bila tidak dikenal. */
export function helpdeskStatusLabel(status: unknown): string {
    const code = String(status ?? '').trim();
    return STATUS_LABEL[code] ?? (code || '—');
}

/** Label urgensi. */
export function helpdeskPrioritasLabel(prioritas: unknown): string {
    const code = String(prioritas ?? '').trim();
    return PRIORITAS_LABEL[code] ?? (code || '—');
}

/** Label aksi status. */
export function helpdeskAksiLabel(aksi: HelpdeskAksiStatus): string {
    return AKSI_LABEL[aksi];
}

/** Kalimat jejak aktivitas. */
export function describeHelpdeskAktivitas(action: unknown): string {
    const code = String(action ?? '').trim();
    return AUDIT_LABEL[code] ?? 'Memperbarui tiket';
}

/** Urgensi yang sah, atau null. */
export function normalizePrioritas(value: unknown): (typeof HELPDESK_PRIORITAS)[number] | null {
    const code = String(value ?? '').trim().toLowerCase();
    return (HELPDESK_PRIORITAS as readonly string[]).includes(code)
        ? (code as (typeof HELPDESK_PRIORITAS)[number])
        : null;
}

/** Teks polos dari HTML editor. */
export function helpdeskPlainText(html: unknown): string {
    return String(html ?? '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/** True bila editor punya isi yang terlihat. */
export function helpdeskHtmlHasText(html: unknown): boolean {
    return helpdeskPlainText(html) !== '';
}

/** Kode tiket HD-tahun-urut. */
export function formatHelpdeskKode(year: number, seq: number): string {
    return `HD-${year}-${String(seq).padStart(4, '0')}`;
}

/** Penyedia boleh mengubah isi hanya saat draf, atau terbuka sebelum ada balasan pengadaan. */
export function canEditHelpdeskTicket(status: unknown, pengadaanReplyCount: number): boolean {
    const code = String(status ?? '');
    if (code === 'draft') return true;
    return code === 'terbuka' && pengadaanReplyCount <= 0;
}

/** Giliran balasan. Balasan pengadaan mengembalikan bola ke penyedia, dan sebaliknya. */
export function canReplyHelpdesk(status: unknown, aktor: HelpdeskAktor): boolean {
    const code = String(status ?? '');
    if (aktor === 'vendor') return code === 'menunggu_vendor';
    return code === 'terbuka' || code === 'diproses' || code === 'menunggu_pengadaan' || code === 'menunggu_vendor';
}

/** Status setelah balasan. Null bila pihak itu belum boleh membalas. */
export function statusAfterHelpdeskReply(status: unknown, aktor: HelpdeskAktor): HelpdeskStatus | null {
    if (!canReplyHelpdesk(status, aktor)) return null;
    if (aktor === 'vendor') return 'menunggu_pengadaan';
    return 'menunggu_vendor';
}

/** Aksi status yang boleh dipakai pada giliran ini. */
export function allowedHelpdeskActions(status: unknown, aktor: HelpdeskAktor): HelpdeskAksiStatus[] {
    const code = String(status ?? '');
    const out: HelpdeskAksiStatus[] = [];
    if (aktor === 'pengadaan') {
        if (code === 'terbuka') out.push('proses');
        if ((STATUS_AKTIF as readonly string[]).includes(code)) out.push('selesai', 'tutup');
        if (code === 'selesai') out.push('tutup', 'buka_kembali');
        if (code === 'ditutup') out.push('buka_kembali');
        return out;
    }
    if (code === 'selesai' || code === 'ditutup') out.push('buka_kembali');
    return out;
}

/** Status tujuan sebuah aksi. Null bila tidak diizinkan. */
export function applyHelpdeskStatusAction(
    status: unknown,
    aksi: unknown,
    aktor: HelpdeskAktor,
): HelpdeskStatus | null {
    const action = String(aksi ?? '') as HelpdeskAksiStatus;
    if (!allowedHelpdeskActions(status, aktor).includes(action)) return null;
    if (action === 'proses') return 'diproses';
    if (action === 'selesai') return 'selesai';
    if (action === 'tutup') return 'ditutup';
    return 'terbuka';
}

/** Whitelist urutan daftar. Kolom asing kembali ke diperbarui menurun. */
export function resolveHelpdeskSort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } {
    const column = SORT_COLUMNS[String(field ?? '').trim()] ?? SORT_COLUMNS.diperbarui;
    const dir = String(order ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc';
    return { column: column ?? 't.updated_at', dir };
}

/** URL lampiran hanya dari folder tiket ini. */
export function helpdeskFileUrlSafe(url: unknown, tiketId: string): boolean {
    const value = String(url ?? '');
    const prefix = `/storage/helpdesk/${tiketId}/`;
    return value.startsWith(prefix) && !value.includes('..');
}

/** Catatan polos menjadi HTML aman sebelum disanitasi. */
export function helpdeskPlainToHtml(text: unknown): string {
    const escaped = String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const body = escaped.replace(/\r\n/g, '\n').replace(/\n/g, '<br>');
    return body.trim() === '' ? '' : `<p>${body}</p>`;
}
