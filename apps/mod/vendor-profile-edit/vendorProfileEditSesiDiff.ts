/** Label ringkas field untuk ringkasan perubahan sesi edit profil. */
export const VENDOR_PROFILE_SESI_LABELS: Record<string, string> = {
    vendor_nama: 'Nama penyedia',
    vendor_npwp: 'NPWP',
    vendor_email: 'Email',
    vendor_telp: 'Telepon',
    vendor_tipe: 'Tipe penyedia',
    vendor_pkp: 'PKP',
    vendor_kategori: 'Kategori',
    alamat_kantor: 'Alamat kantor',
    alamat_gudang: 'Alamat gudang',
    kbli: 'KBLI',
    nib_nomor: 'Nomor NIB',
    ktp_nomor: 'Nomor KTP',
    pic_jumlah: 'PIC',
    izin_jumlah: 'Izin usaha',
    akta_jumlah: 'Akta',
    manajerial_jumlah: 'Pengurus',
    pajak_jumlah: 'Dokumen pajak',
    keuangan_jumlah: 'Dokumen keuangan',
    bank_jumlah: 'Rekening bank',
    pengalaman_jumlah: 'Pengalaman',
    dokumen_jumlah: 'Total berkas',
};

/** Field yang membuat Ajukan Verifikasi boleh aktif. Kontak dan alamat tidak termasuk. */
export const VENDOR_PROFILE_PENTING_KEYS = [
    'vendor_nama',
    'vendor_npwp',
    'vendor_tipe',
    'vendor_pkp',
    'kbli',
    'nib_nomor',
    'ktp_nomor',
    'izin_jumlah',
    'akta_jumlah',
    'manajerial_jumlah',
] as const;

/** Satu baris perubahan untuk konfirmasi ajukan. */
export type VendorProfileSesiChange = {
    key: string;
    label: string;
    before: string;
    after: string;
};

/** Escape teks agar aman ditampilkan di HTML konfirmasi. */
export function escapeHtmlText(value: unknown): string {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/** Format nilai snapshot untuk tampilan pengguna. */
function formatSnapshotDisplay(key: string, raw: unknown): string {
    if (raw === null || raw === undefined || raw === '') return '—';
    if (key.endsWith('_jumlah') || key === 'dokumen_jumlah') {
        const n = Number(raw);
        return Number.isFinite(n) ? `${n} entri` : String(raw);
    }
    if (key === 'vendor_pkp') return raw === true || raw === '1' || raw === 1 ? 'Ya' : 'Tidak';
    if (key === 'vendor_tipe') return raw === 'perorangan' ? 'Perorangan' : 'Badan usaha';
    return String(raw);
}

/** Bandingkan snapshot awal sesi dengan kondisi terakhir yang sudah disimpan. */
export function diffVendorProfileSesi(
    before: Record<string, unknown> | null | undefined,
    after: Record<string, unknown> | null | undefined,
): VendorProfileSesiChange[] {
    if (!before || !after) return [];
    const out: VendorProfileSesiChange[] = [];
    for (const key of Object.keys(VENDOR_PROFILE_SESI_LABELS)) {
        const a = before[key];
        const b = after[key];
        if (String(a ?? '') === String(b ?? '')) continue;
        out.push({
            key,
            label: VENDOR_PROFILE_SESI_LABELS[key] ?? key,
            before: formatSnapshotDisplay(key, a),
            after: formatSnapshotDisplay(key, b),
        });
    }
    return out;
}

/** Ada perubahan data penting (identitas, KBLI, NIB/KTP, izin, akta, atau pengurus) dibanding awal sesi. */
export function hasPerubahanPenting(
    before: Record<string, unknown> | null | undefined,
    after: Record<string, unknown> | null | undefined,
): boolean {
    const penting = new Set<string>(VENDOR_PROFILE_PENTING_KEYS);
    return diffVendorProfileSesi(before, after).some((row) => penting.has(row.key));
}

/** Status berkas yang belum dikirim lewat Ajukan Verifikasi. */
const DRAF_BELUM_DIAJUKAN = new Set(['draft', 'revision_required']);

/** Label status draf untuk dialog konfirmasi. */
function labelStatusDraf(status: string): string {
    return status === 'revision_required' ? 'Perlu revisi' : 'Draf';
}

/** Berkas draf atau revisi yang masih menunggu diajukan, meski form dibuka ulang. */
export function drafBelumDiajukanChanges(docs: Array<Record<string, unknown>> | null | undefined): VendorProfileSesiChange[] {
    const rows = Array.isArray(docs) ? docs : [];
    return rows.flatMap((doc) => {
        const status = String(doc.review_status ?? '').trim();
        if (!DRAF_BELUM_DIAJUKAN.has(status)) return [];
        const nama = String(doc.vendor_dokumen_jenis ?? doc.type_nama ?? doc.vendor_dokumen_kategori ?? 'Berkas').trim() || 'Berkas';
        const nomor = String(doc.vendor_dokumen_nomor ?? '').trim();
        const id = String(doc.vendor_dokumen_id ?? nama);
        return [{
            key: `draf:${id}`,
            label: nama,
            before: 'Belum diajukan',
            after: nomor ? `${nomor} · ${labelStatusDraf(status)}` : labelStatusDraf(status),
        }];
    });
}

/** HTML daftar perubahan untuk dialog konfirmasi ajukan verifikasi. */
export function buildAjukanVerifikasiConfirmHtml(changes: VendorProfileSesiChange[]): string {
    if (!changes.length) {
        return '<p class="ve-ajukan-empty">Tidak ada perubahan isian sejak formulir dibuka. Kelengkapan data sudah lengkap.</p>';
    }
    const items = changes
        .map(
            (c) =>
                `<li><strong>${escapeHtmlText(c.label)}</strong><span class="ve-ajukan-diff">${escapeHtmlText(c.before)} → ${escapeHtmlText(c.after)}</span></li>`,
        )
        .join('');
    return `<ul class="ve-ajukan-list">${items}</ul>`;
}

/** Penanda data baru pada sesi form yang belum dikunci lewat Simpan. */
export type TandaSesiBelumSimpan = {
    baru: { entity: string; pk: string; id: string }[];
};

/** Batal perlu konfirmasi bila isian, dialog, KBLI, atau baris baru sesi belum disimpan. */
export function perluKonfirmasiBatal(input: {
    formKotor: boolean;
    dialogTerbuka: boolean;
    kbliBerubah: boolean;
    tanda: TandaSesiBelumSimpan | null | undefined;
}): boolean {
    return Boolean(input.formKotor || input.dialogTerbuka || input.kbliBerubah || (input.tanda?.baru?.length ?? 0) > 0);
}
