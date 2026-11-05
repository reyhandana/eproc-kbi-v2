import type { Knex } from 'knex';

/** Satu baris dokumen profil penyedia untuk Apply. */
export type ProfilDokumenRow = {
    vendor_dokumen_id: string;
    vendor_dokumen_jenis: string | null;
    vendor_dokumen_kategori: string | null;
    vendor_dokumen_nomor: string | null;
    vendor_dokumen_berlaku_sampai: string | null;
    vendor_dokumen_url: string | null;
    requirement_type_id: string | null;
    review_status: string | null;
    versi: number;
    kelengkapan_kode: string | null;
};

/** Opsi dropdown dokumen profil per persyaratan. */
export type ProfilOption = {
    vendor_dokumen_id: string;
    label: string;
    url: string | null;
};

/** Persyaratan paket + opsi profil yang boleh dipilih. */
export type PersyaratanProfil = {
    paket_persyaratan_id: string;
    nama: string;
    wajib: boolean;
    keterangan: string | null;
    requirement_type_id: string | null;
    profil_options: ProfilOption[];
};

/** Pecah nama persyaratan gabungan (mis. "NIB / Izin Usaha"). */
export function splitPersyaratanNama(nama: string): string[] {
    return String(nama ?? '')
        .split(/\s*[\/|,]\s*|\s+dan\s+/i)
        .map((s) => s.trim())
        .filter(Boolean);
}

/** Tebakan kode kelengkapan vendor dari teks nama persyaratan bila mapping master belum ada. */
export function inferVendorKelengkapanKodes(nama: string): Set<string> {
    const kodes = new Set<string>();
    const blob = String(nama ?? '').toLowerCase();
    if (/\bnib\b/.test(blob)) kodes.add('NIB');
    if (/izin\s*usaha|\bsiup\b/.test(blob)) kodes.add('IZIN');
    if (/\bnpwp\b/.test(blob)) kodes.add('NPWP');
    if (/\bakta\b/.test(blob)) {
        kodes.add('AKTA_PENDIRIAN');
        if (/perubahan|ahu/.test(blob)) kodes.add('AKTA_PERUBAHAN');
    }
    if (/laporan\s*keuangan|neraca|laba\s*rugi/.test(blob)) {
        kodes.add('LAP_KEUANGAN');
        kodes.add('LAP_KEUANGAN_AUDIT');
        kodes.add('LAP_KEUANGAN_NONAUDIT');
    }
    if (/pajak|spt/.test(blob)) kodes.add('LAP_PAJAK');
    return kodes;
}

/** Dokumen profil masih berlaku dan disetujui untuk dipakai Apply. */
export function isDokumenProfilAktif(doc: ProfilDokumenRow, today: string, hasReviewCol: boolean): boolean {
    const url = String(doc.vendor_dokumen_url ?? '').trim();
    if (!url) return false;
    if (hasReviewCol) {
        const status = String(doc.review_status ?? '').trim();
        if (status !== 'approved') return false;
    }
    const until = String(doc.vendor_dokumen_berlaku_sampai ?? '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(until) && until < today) return false;
    return true;
}

/** Cocokkan dokumen dengan kode kelengkapan yang diizinkan untuk persyaratan. */
export function dokumenRelevanPersyaratan(doc: ProfilDokumenRow, allowedKodes: Set<string>, persyaratanNama: string): boolean {
    const kode = String(doc.kelengkapan_kode ?? '').trim();
    if (kode) {
        if (allowedKodes.size > 0) return allowedKodes.has(kode);
        return inferVendorKelengkapanKodes(persyaratanNama).has(kode);
    }
    const jenis = String(doc.vendor_dokumen_jenis ?? '').toLowerCase();
    const kat = String(doc.vendor_dokumen_kategori ?? '').toLowerCase();
    for (const seg of splitPersyaratanNama(persyaratanNama)) {
        const needle = seg.toLowerCase();
        if (needle.length >= 3 && (jenis.includes(needle) || kat.includes(needle))) return true;
    }
    return false;
}

/** Satu versi terbaru per jenis + nomor agar dropdown tidak dobel. */
export function dedupeProfilDokumen(rows: ProfilDokumenRow[]): ProfilDokumenRow[] {
    const best = new Map<string, ProfilDokumenRow>();
    for (const row of rows) {
        const key = `${row.requirement_type_id ?? row.kelengkapan_kode ?? row.vendor_dokumen_jenis ?? ''}|${String(row.vendor_dokumen_nomor ?? '').trim()}`;
        const prev = best.get(key);
        if (!prev || Number(row.versi ?? 1) > Number(prev.versi ?? 1)) best.set(key, row);
    }
    return [...best.values()];
}

/** Label dropdown dokumen profil. */
export function labelProfilOption(doc: ProfilDokumenRow): string {
    const jenis = String(doc.vendor_dokumen_jenis || doc.kelengkapan_kode || doc.vendor_dokumen_kategori || 'Dokumen').trim();
    const nomor = String(doc.vendor_dokumen_nomor ?? '').trim();
    return nomor ? `${jenis} — ${nomor}` : jenis;
}

/** Susun opsi profil untuk satu persyaratan. */
export function profilOptionsForPersyaratan(
    pers: { nama: string },
    docs: ProfilDokumenRow[],
    allowedKodes: Set<string>,
    today: string,
    hasReviewCol: boolean,
): ProfilOption[] {
    const picked = dedupeProfilDokumen(
        docs.filter((d) => isDokumenProfilAktif(d, today, hasReviewCol) && dokumenRelevanPersyaratan(d, allowedKodes, pers.nama)),
    );
    return picked.map((d) => ({
        vendor_dokumen_id: d.vendor_dokumen_id,
        label: labelProfilOption(d),
        url: d.vendor_dokumen_url,
    }));
}

/** Muat kode kelengkapan vendor yang relevan untuk satu persyaratan paket. */
export async function loadKelengkapanKodesForPersyaratan(
    knex: Knex,
    instansiId: string,
    pers: { nama: string; requirement_type_id?: string | null },
): Promise<Set<string>> {
    const kodes = new Set<string>();
    const hasTender = await knex.schema.hasTable('tender_requirement_type');
    const hasMap = await knex.schema.hasTable('tender_requirement_vendor_map');
    if (!hasTender || !hasMap) {
        for (const k of inferVendorKelengkapanKodes(pers.nama)) kodes.add(k);
        return kodes;
    }

    const tenderIds = new Set<string>();
    const direct = String(pers.requirement_type_id ?? '').trim();
    if (direct) tenderIds.add(direct);

    const byFull = (await knex('tender_requirement_type')
        .where({ instansi_id: instansiId, is_active: true })
        .whereRaw('lower(trim(nama)) = lower(trim(?))', [pers.nama])
        .first('tender_requirement_type_id')) as { tender_requirement_type_id?: string } | undefined;
    if (byFull?.tender_requirement_type_id) tenderIds.add(String(byFull.tender_requirement_type_id));

    for (const seg of splitPersyaratanNama(pers.nama)) {
        const hit = (await knex('tender_requirement_type')
            .where({ instansi_id: instansiId, is_active: true })
            .whereRaw('lower(trim(nama)) = lower(trim(?))', [seg])
            .first('tender_requirement_type_id')) as { tender_requirement_type_id?: string } | undefined;
        if (hit?.tender_requirement_type_id) tenderIds.add(String(hit.tender_requirement_type_id));
    }

    if (tenderIds.size > 0) {
        const maps = (await knex('tender_requirement_vendor_map as m')
            .join('vendor_requirement_type as v', 'v.vendor_requirement_type_id', 'm.vendor_requirement_type_id')
            .whereIn('m.tender_requirement_type_id', [...tenderIds])
            .whereIn('m.match_operator', ['all', 'any'])
            .select('v.kode')) as Array<{ kode?: string }>;
        for (const row of maps) {
            const k = String(row.kode ?? '').trim();
            if (k) kodes.add(k);
        }
    }

    if (kodes.size === 0) {
        for (const k of inferVendorKelengkapanKodes(pers.nama)) kodes.add(k);
    }
    return kodes;
}

/** Id dokumen profil yang boleh dipilih untuk persyaratan (validasi submit). */
export async function allowedProfilIdsForPersyaratan(
    knex: Knex,
    instansiId: string,
    pers: { nama: string; requirement_type_id?: string | null },
    docs: ProfilDokumenRow[],
    today: string,
    hasReviewCol: boolean,
): Promise<Set<string>> {
    const kodes = await loadKelengkapanKodesForPersyaratan(knex, instansiId, pers);
    const opts = profilOptionsForPersyaratan(pers, docs, kodes, today, hasReviewCol);
    return new Set(opts.map((o) => o.vendor_dokumen_id));
}

/** Baris persyaratan sebelum dilengkapi opsi profil (profil_options diisi fungsi ini). */
export type PersyaratanProfilInput = Omit<PersyaratanProfil, 'profil_options' | 'keterangan' | 'requirement_type_id'> & {
    keterangan?: string | null;
    requirement_type_id?: string | null;
    profil_options?: ProfilOption[];
};

/** Lengkapi daftar persyaratan dengan opsi dokumen profil per baris. */
export async function enrichPersyaratanProfilOptions(
    knex: Knex,
    instansiId: string,
    persyaratan: PersyaratanProfilInput[],
    docs: ProfilDokumenRow[],
    today: string,
    hasReviewCol: boolean,
): Promise<PersyaratanProfil[]> {
    const out: PersyaratanProfil[] = [];
    for (const p of persyaratan) {
        const kodes = await loadKelengkapanKodesForPersyaratan(knex, instansiId, p);
        out.push({
            paket_persyaratan_id: p.paket_persyaratan_id,
            nama: p.nama,
            wajib: p.wajib,
            keterangan: p.keterangan ?? null,
            requirement_type_id: p.requirement_type_id ?? null,
            profil_options: profilOptionsForPersyaratan(p, docs, kodes, today, hasReviewCol),
        });
    }
    return out;
}
