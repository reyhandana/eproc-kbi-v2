/**
 * Pemetaan API ProcReq (nama field lama) ↔ kolom tabel `paket*` setelah merge entitas.
 * Response/payload UI tetap memakai `proc_req_*` agar modul lama tidak pecah sekaligus.
 */

/** Alias SELECT header paket → bentuk API proc_req. */
export const PAKET_HDR_SELECT = [
    'paket_id as proc_req_id',
    'instansi_id',
    'user_jabatan_id',
    'user_id',
    'jabatan_id',
    'jabatan_nama',
    'organisasi_nama',
    'paket_kode as proc_req_nomor',
    'paket_judul as proc_req_judul',
    'paket_deskripsi as proc_req_deskripsi',
    'paket_pola as proc_req_pola',
    'paket_status as proc_req_status',
    'paket_prioritas as proc_req_prioritas',
    'paket_struktur_lingkup as struktur_lingkup',
    'paket_catatan as proc_req_catatan',
    'organisasi_id',
    'unit_id',
    'tahun_anggaran',
    'kategori',
    'metode_id',
    'jenis_pengadaan_id',
    'jenis_kontrak',
    'lokasi',
    'sumber_anggaran',
    'kode_anggaran',
    'paket_pagu as pagu',
    'paket_hps as hps',
    'paket_hps_keterangan as hps_keterangan',
    'paket_tkdn as tkdn',
    'klasifikasi_usaha',
    'aanwijzing_batas',
    'created_by',
    'updated_by',
    'approved_by',
    'created_at',
    'updated_at',
] as const;

/** Ubah baris mentah `paket` (tanpa alias) menjadi bentuk API proc_req. */
export function paketRowToProcReqApi(row: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
    if (!row) return null;
    if (row.proc_req_id != null) return row;
    return {
        ...row,
        proc_req_id: row.paket_id,
        proc_req_nomor: row.paket_kode,
        proc_req_judul: row.paket_judul,
        proc_req_deskripsi: row.paket_deskripsi,
        proc_req_pola: row.paket_pola,
        proc_req_status: row.paket_status,
        proc_req_prioritas: row.paket_prioritas,
        struktur_lingkup: row.paket_struktur_lingkup ?? 'satu',
        proc_req_catatan: row.paket_catatan,
        pagu: row.paket_pagu,
        hps: row.paket_hps,
        hps_keterangan: row.paket_hps_keterangan,
        tkdn: row.paket_tkdn,
    };
}

/** Payload insert/update header → kolom `paket`. */
export function procReqPayloadToPaketHeader(input: {
    procReqId: string;
    instansiId: string;
    judul: string;
    pola: string;
    status: string;
    nomor?: string | null;
    deskripsi?: string | null;
    prioritas?: string | null;
    catatan?: string | null;
    organisasi_id?: string | null;
    unit_id?: string | null;
    tahun_anggaran?: number | null;
    kategori?: string | null;
    metode_id?: string | null;
    jenis_pengadaan_id?: string | null;
    jenis_kontrak?: string | null;
    lokasi?: string | null;
    sumber_anggaran?: string | null;
    kode_anggaran?: string | null;
    pagu?: number | null;
    hps?: number;
    hps_keterangan?: string | null;
    tkdn?: number | null;
    klasifikasi_usaha?: string[] | null;
    aanwijzing_batas?: Date | string | null;
    userId: string;
    isInsert: boolean;
}): Record<string, unknown> {
    const base: Record<string, unknown> = {
        instansi_id: input.instansiId,
        paket_judul: input.judul,
        paket_pola: input.pola,
        paket_status: input.status,
        paket_kode: input.nomor ?? null,
        paket_deskripsi: input.deskripsi ?? null,
        paket_prioritas: input.prioritas ?? null,
        paket_catatan: input.catatan ?? null,
        organisasi_id: input.organisasi_id ?? null,
        unit_id: input.unit_id ?? null,
        tahun_anggaran: input.tahun_anggaran ?? null,
        kategori: input.kategori ?? null,
        metode_id: input.metode_id ?? null,
        jenis_pengadaan_id: input.jenis_pengadaan_id ?? null,
        jenis_kontrak: input.jenis_kontrak ?? null,
        lokasi: input.lokasi ?? null,
        sumber_anggaran: input.sumber_anggaran ?? null,
        kode_anggaran: input.kode_anggaran ?? null,
        paket_pagu: input.pagu ?? null,
        paket_hps: input.hps ?? 0,
        paket_hps_keterangan: input.hps_keterangan ?? null,
        paket_tkdn: input.tkdn ?? null,
        klasifikasi_usaha: input.klasifikasi_usaha ?? null,
        aanwijzing_batas: input.aanwijzing_batas ?? null,
        updated_by: input.userId,
    };
    if (input.isInsert) {
        base.paket_id = input.procReqId;
        base.created_by = input.userId;
        base.paket_tender_ke = 1;
    }
    return base;
}
