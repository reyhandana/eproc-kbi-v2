/**
 * Hitung jenis pengadaan unik dari daftar id (abaikan kosong).
 * Multi ruang lingkup hanya relevan bila ≥ 2 jenis.
 */
export function countDistinctJenisPengadaan(jenisIds: Array<string | null | undefined>): number {
    const set = new Set(
        (jenisIds ?? [])
            .map((id) => String(id ?? '').trim())
            .filter(Boolean),
    );
    return set.size;
}

/** True bila paket boleh memilih multi ruang lingkup (≥ 2 jenis item). */
export function mayUseMultiLingkup(jenisIds: Array<string | null | undefined>): boolean {
    return countDistinctJenisPengadaan(jenisIds) >= 2;
}

/** Satu ruang lingkup di form Buat Paket. */
export type LingkupFormRow = {
    _key: string;
    paket_lingkup_id?: string | null;
    nama: string;
    jenis_pengadaan_id: string | null;
    jenis_kontrak: string | null;
    skema_pengikatan: 'po' | 'spk';
    /** Kunci item (_key) dari tab konsolidasi yang di-assign ke lingkup ini. */
    item_keys: string[];
};

/** Payload lingkup ke API. */
export type LingkupPayload = {
    paket_lingkup_id?: string | null;
    nama: string;
    jenis_pengadaan_id: string | null;
    jenis_kontrak: string | null;
    skema_pengikatan: 'po' | 'spk';
    item_keys: string[];
};

/** Buat baris lingkup kosong. */
export function emptyLingkup(key: string, seed?: Partial<LingkupFormRow>): LingkupFormRow {
    return {
        _key: key,
        paket_lingkup_id: seed?.paket_lingkup_id ?? null,
        nama: seed?.nama ?? '',
        jenis_pengadaan_id: seed?.jenis_pengadaan_id ?? null,
        jenis_kontrak: seed?.jenis_kontrak ?? null,
        skema_pengikatan: seed?.skema_pengikatan === 'spk' ? 'spk' : 'po',
        item_keys: Array.isArray(seed?.item_keys) ? [...seed!.item_keys!] : [],
    };
}

/**
 * Set item_keys untuk satu lingkup; pastikan eksklusif (hapus dari lingkup lain).
 */
export function assignItemKeysExclusive(
    rows: LingkupFormRow[],
    lingkupKey: string,
    itemKeys: string[],
): LingkupFormRow[] {
    const wanted = [...new Set((itemKeys ?? []).map(String).filter(Boolean))];
    return rows.map((r) => {
        if (r._key === lingkupKey) {
            return { ...r, item_keys: wanted };
        }
        return {
            ...r,
            item_keys: (r.item_keys ?? []).filter((k) => !wanted.includes(String(k))),
        };
    });
}

/** Item keys yang sudah dipakai lingkup lain (kecuali lingkup aktif). */
export function usedItemKeysExcept(rows: LingkupFormRow[], exceptKey: string): Set<string> {
    const used = new Set<string>();
    for (const r of rows) {
        if (r._key === exceptKey) continue;
        for (const k of r.item_keys ?? []) used.add(String(k));
    }
    return used;
}

/** Validasi multi-lingkup sebelum lanjut/simpan. null = OK. */
export function validateMultiLingkup(
    rows: LingkupFormRow[],
    allItemKeys: string[],
): string | null {
    if (!rows.length) {
        return 'Minimal satu ruang lingkup wajib ada.';
    }
    for (let i = 0; i < rows.length; i += 1) {
        const r = rows[i];
        const n = i + 1;
        if (String(r.nama ?? '').trim() === '') {
            return `Nama ruang lingkup #${n} wajib diisi.`;
        }
        if (!r.jenis_pengadaan_id) {
            return `Jenis pengadaan pada ruang lingkup #${n} wajib dipilih.`;
        }
        if (r.skema_pengikatan !== 'po' && r.skema_pengikatan !== 'spk') {
            return `Skema pengikatan pada ruang lingkup #${n} wajib dipilih (PO atau SPK).`;
        }
    }
    const assigned = new Set<string>();
    for (const r of rows) {
        for (const k of r.item_keys ?? []) {
            const key = String(k);
            if (assigned.has(key)) {
                return 'Satu item kebutuhan hanya boleh masuk ke satu ruang lingkup.';
            }
            assigned.add(key);
        }
    }
    if (allItemKeys.length > 0 && assigned.size === 0) {
        return 'Assign minimal satu item kebutuhan ke ruang lingkup.';
    }
    const orphans = allItemKeys.filter((k) => !assigned.has(String(k)));
    if (orphans.length > 0) {
        return `Masih ada ${orphans.length} item kebutuhan yang belum masuk ruang lingkup.`;
    }
    return null;
}

/** Map ke payload API. */
export function toLingkupPayload(rows: LingkupFormRow[]): LingkupPayload[] {
    return rows.map((r) => ({
        paket_lingkup_id: r.paket_lingkup_id || null,
        nama: String(r.nama ?? '').trim(),
        jenis_pengadaan_id: r.jenis_pengadaan_id || null,
        jenis_kontrak: r.jenis_kontrak || null,
        skema_pengikatan: r.skema_pengikatan === 'spk' ? 'spk' : 'po',
        item_keys: [...(r.item_keys ?? [])].map(String),
    }));
}
