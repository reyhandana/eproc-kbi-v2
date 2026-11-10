import type { RepoBerkas, RepoMasukan } from './eprocPaketRepoTree.js';

/** Kelompok folder tujuan satu berkas. */
export type RepoKelompok =
    | 'pr'
    | 'paket'
    | 'tahap'
    | 'pendaftaran'
    | 'penawaran'
    | 'kualifikasi'
    | 'aanwijzing'
    | 'sanggah';

/** Satu baris berkas yang sudah dinormalisasi dari query. */
export type BarisRepo = {
    kelompok: RepoKelompok;
    vendor_id?: string | null;
    vendor_nama?: string | null;
    nomor_pr?: string | null;
    tahap_nama?: string | null;
    berkas: RepoBerkas;
};

/** Kelompok yang hidup di bawah folder penyedia. */
const KELOMPOK_VENDOR = new Set<RepoKelompok>(['pendaftaran', 'penawaran', 'kualifikasi', 'aanwijzing', 'sanggah']);

/** Buang berkas tanpa URL. */
function bersih(berkas: RepoBerkas): RepoBerkas | null {
    const url = String(berkas.url ?? '').trim();
    if (!url) return null;
    const nama = String(berkas.nama ?? '').trim() || 'Berkas';
    return {
        id: berkas.id,
        nama,
        url,
        sumber: berkas.sumber,
        diunggah_pada: berkas.diunggah_pada ?? null,
    };
}

/** Tambah berkas bila id-nya belum ada di ember yang sama. */
function tambah(list: RepoBerkas[], berkas: RepoBerkas): void {
    if (list.some((row) => row.id === berkas.id)) return;
    list.push(berkas);
}

/** Kelompokkan baris query menjadi masukan pohon. URL kosong dibuang. */
export function barisKeMasukan(rows: BarisRepo[]): RepoMasukan {
    const pr = new Map<string, RepoBerkas[]>();
    const urutanPr: string[] = [];
    const paket: RepoBerkas[] = [];
    const tahap = new Map<string, RepoBerkas[]>();
    const urutanTahap: string[] = [];
    const vendor = new Map<string, RepoMasukan['vendor'][number]>();

    for (const row of rows) {
        const berkas = bersih(row.berkas);
        if (!berkas) continue;
        if (row.kelompok === 'pr') {
            const nomor = String(row.nomor_pr ?? '').trim() || 'Tanpa nomor';
            if (!pr.has(nomor)) {
                pr.set(nomor, []);
                urutanPr.push(nomor);
            }
            tambah(pr.get(nomor)!, berkas);
            continue;
        }
        if (row.kelompok === 'paket') {
            tambah(paket, berkas);
            continue;
        }
        if (row.kelompok === 'tahap') {
            const nama = String(row.tahap_nama ?? '').trim() || 'Tahap';
            if (!tahap.has(nama)) {
                tahap.set(nama, []);
                urutanTahap.push(nama);
            }
            tambah(tahap.get(nama)!, berkas);
            continue;
        }
        if (!KELOMPOK_VENDOR.has(row.kelompok)) continue;
        const id = String(row.vendor_id ?? '').trim();
        if (!id) continue;
        let kantong = vendor.get(id);
        if (!kantong) {
            kantong = {
                id,
                nama: String(row.vendor_nama ?? '').trim() || 'Penyedia',
                pendaftaran: [],
                penawaran: [],
                kualifikasi: [],
                aanwijzing: [],
                sanggah: [],
            };
            vendor.set(id, kantong);
        } else if (kantong.nama === 'Penyedia') {
            const nama = String(row.vendor_nama ?? '').trim();
            if (nama) kantong.nama = nama;
        }
        tambah(kantong[row.kelompok], berkas);
    }

    return {
        unit: {
            pr: urutanPr.map((nomor) => ({ nomor, berkas: pr.get(nomor) ?? [] })),
            paket,
            tahap: urutanTahap.map((nama) => ({ nama, berkas: tahap.get(nama) ?? [] })),
        },
        vendor: [...vendor.values()],
    };
}
