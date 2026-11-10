/** Satu berkas yang sudah punya URL. */
export type RepoBerkas = {
    id: string;
    nama: string;
    url: string;
    sumber: string;
    diunggah_pada?: string | null;
};

/** Masukan folder Unit kerja dan Vendor sebelum disusun jadi pohon. */
export type RepoMasukan = {
    unit: {
        pr: { nomor: string; berkas: RepoBerkas[] }[];
        paket: RepoBerkas[];
        tahap: { nama: string; berkas: RepoBerkas[] }[];
    };
    vendor: {
        id: string;
        nama: string;
        pendaftaran: RepoBerkas[];
        penawaran: RepoBerkas[];
        kualifikasi: RepoBerkas[];
        aanwijzing: RepoBerkas[];
        sanggah: RepoBerkas[];
    }[];
};

/** Simpul folder atau berkas untuk penjelajah. */
export type RepoNode = {
    id: string;
    jenis: 'folder' | 'berkas';
    nama: string;
    anak?: RepoNode[];
    url?: string;
    sumber?: string;
    diunggah_pada?: string | null;
};

/** Urutkan berkas menurut nama tampilan. */
function urutBerkas(list: RepoBerkas[]): RepoNode[] {
    return [...list]
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
        .map((b) => ({
            id: b.id,
            jenis: 'berkas' as const,
            nama: b.nama,
            url: b.url,
            sumber: b.sumber,
            diunggah_pada: b.diunggah_pada ?? null,
        }));
}

/** Folder hanya bila ada isi. */
function folder(id: string, nama: string, anak: RepoNode[]): RepoNode | null {
    if (!anak.length) return null;
    return { id, jenis: 'folder', nama, anak };
}

/** Susun dua akar (Unit kerja, Vendor). Folder kosong tidak ikut. */
export function susunRepoTree(masukan: RepoMasukan): RepoNode[] {
    const unitAnak: RepoNode[] = [];
    for (const pr of masukan.unit.pr) {
        const node = folder(`folder:unit/pr/${pr.nomor}`, `Purchase Request / ${pr.nomor}`, urutBerkas(pr.berkas));
        if (node) unitAnak.push(node);
    }
    const dokumen = folder('folder:unit/paket', 'Dokumen paket', urutBerkas(masukan.unit.paket));
    if (dokumen) unitAnak.push(dokumen);
    for (const tahap of masukan.unit.tahap) {
        const node = folder(`folder:unit/tahap/${tahap.nama}`, tahap.nama, urutBerkas(tahap.berkas));
        if (node) unitAnak.push(node);
    }

    const vendorAnak: RepoNode[] = [];
    const urutVendor = [...masukan.vendor].sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    for (const v of urutVendor) {
        const anak = [
            folder(`folder:vendor/${v.id}/pendaftaran`, 'Pendaftaran', urutBerkas(v.pendaftaran)),
            folder(`folder:vendor/${v.id}/penawaran`, 'Penawaran', urutBerkas(v.penawaran)),
            folder(`folder:vendor/${v.id}/kualifikasi`, 'Kualifikasi', urutBerkas(v.kualifikasi)),
            folder(`folder:vendor/${v.id}/aanwijzing`, 'Aanwijzing', urutBerkas(v.aanwijzing)),
            folder(`folder:vendor/${v.id}/sanggah`, 'Sanggah', urutBerkas(v.sanggah)),
        ].filter((n): n is RepoNode => n != null);
        const node = folder(`folder:vendor/${v.id}`, v.nama, anak);
        if (node) vendorAnak.push(node);
    }

    return [
        folder('folder:unit', 'Unit kerja', unitAnak),
        folder('folder:vendor', 'Vendor', vendorAnak),
    ].filter((n): n is RepoNode => n != null);
}
