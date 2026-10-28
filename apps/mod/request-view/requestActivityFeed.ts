/** Item aktivitas dari request_get (subset yang dipakai feed). */
export type ActivityFeedItem = {
    judul?: unknown;
    aksi?: unknown;
    aktor_nama?: unknown;
    waktu?: unknown;
};

/** Satu baris di bawah nama aktor. */
export type ActivityFeedLine = {
    text: string;
    dateLabel: string;
};

/** Kelompok aktivitas berurutan milik satu orang. */
export type ActivityFeedGroup = {
    aktor: string;
    lines: ActivityFeedLine[];
};

/** Frasa aktif (sudut pandang aktor) untuk judul audit/approval. */
export function phraseActivityLine(item: ActivityFeedItem): string {
    const aksi = String(item.aksi ?? '').trim();
    const judul = String(item.judul ?? '').trim();
    if (aksi === 'approval_approve' || /disetujui$/i.test(judul)) return 'Menyetujui request';
    if (aksi === 'approval_reject' || /ditolak$/i.test(judul)) return 'Menolak request';
    if (aksi === 'approval_kembali' || /dikembalikan/i.test(judul)) return 'Mengembalikan request';
    if (judul === 'Lampiran ditambahkan') return 'Menambahkan lampiran';
    if (judul === 'Lampiran dihapus') return 'Menghapus lampiran';
    if (judul === 'Data request diperbarui') return 'Memperbarui data request';
    if (judul === 'Request dibuat') return 'Membuat request';
    if (judul === 'Diajukan untuk persetujuan') return 'Mengajukan persetujuan';
    return judul || 'Aktivitas';
}

/** Nama aktor tampilan. */
function actorName(item: ActivityFeedItem): string {
    const s = String(item.aktor_nama ?? '').trim();
    return s || 'Sistem';
}

/** Timestamp untuk urutan lama → baru. */
function waktuMs(item: ActivityFeedItem): number {
    const t = Date.parse(String(item.waktu ?? ''));
    return Number.isFinite(t) ? t : 0;
}

/**
 * Kelompokkan aktivitas berurutan per aktor (lama → baru).
 * Setiap baris membawa timestamp bila ada.
 */
export function groupActivityFeed(items: ActivityFeedItem[]): ActivityFeedGroup[] {
    const sorted = [...(Array.isArray(items) ? items : [])].sort((a, b) => waktuMs(a) - waktuMs(b));
    const groups: { aktor: string; items: ActivityFeedItem[] }[] = [];
    for (const item of sorted) {
        const aktor = actorName(item);
        const last = groups[groups.length - 1];
        if (!last || last.aktor !== aktor) {
            groups.push({ aktor, items: [item] });
        } else {
            last.items.push(item);
        }
    }
    return groups.map((g) => ({
        aktor: g.aktor,
        lines: g.items.map((item) => ({
            text: phraseActivityLine(item),
            dateLabel: item.waktu ? String(item.waktu) : '',
        })),
    }));
}
