/** Label status versi dokumen untuk tampilan. */
export function reviewStatusLabel(status) {
    return (
        {
            draft: 'Draf',
            pending_review: 'Menunggu tinjauan',
            approved: 'Disetujui',
            revision_required: 'Diminta Revisi',
            rejected: 'Ditolak',
        }[String(status ?? '')] || '—'
    );
}

/** Nada warna status versi, selaras pil status modul. */
export function reviewStatusTone(status) {
    if (status === 'approved') return 'active';
    if (status === 'pending_review' || status === 'revision_required') return 'warn';
    if (status === 'rejected') return 'danger';
    return 'inactive';
}

/** Label keputusan pada riwayat tinjauan. */
export function keputusanLabel(keputusan) {
    return { approve: 'Setuju', revision: 'Revisi', reject: 'Tolak' }[String(keputusan ?? '')] || 'Keputusan';
}

/** Opsi jenis katalog untuk satu tab berkas. Jenis yang tidak berulang disembunyikan bila sudah ada. */
export function jenisOptionsFor(jenis, kategori, dokumen) {
    return (jenis ?? [])
        .filter((t) => t.kategori === kategori)
        .filter((t) => t.is_repeatable || !(dokumen ?? []).some((d) => d.requirement_type_id === t.vendor_requirement_type_id))
        .map((t) => ({ label: t.nama, value: t.vendor_requirement_type_id }));
}

/** Boleh tambah baris: katalog kosong tetap memakai isian lama; selain itu harus ada jenis yang masih bisa diisi. */
export function canAddCatalog(jenis, kategori, dokumen) {
    if (!jenis?.length) return true;
    return jenisOptionsFor(jenis, kategori, dokumen).length > 0;
}

/**
 * Tombol tambah tab berkas: katalog, isian jenis manual, atau slot NIB pertama.
 * @param {{ kategori?: string, fields?: { key: string }[] } | null | undefined} def
 * @param {number} [nibRowCount] jumlah baris NIB saat ini (hanya untuk kategori nib)
 */
export function canShowAddRowTab(def, jenis, dokumen, nibRowCount = 0) {
    if (!def) return false;
    if (!def.kategori) return true;
    if (canAddCatalog(jenis, def.kategori, dokumen)) return true;
    if (def.fields?.some((f) => f.key === 'vendor_dokumen_jenis')) return true;
    if (def.kategori === 'nib' && nibRowCount === 0) return true;
    return false;
}

/** Sisipkan pilihan jenis katalog di depan isian berkas. */
export function withJenisField(fields, options, editing) {
    if (editing || !options.length) return fields;
    return [
        { key: 'requirement_type_id', label: 'Jenis kelengkapan', type: 'select', req: true, options },
        ...fields.filter((f) => f.key !== 'vendor_dokumen_jenis'),
    ];
}
