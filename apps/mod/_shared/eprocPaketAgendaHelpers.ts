/**
 * Map baris tahap / kegiatan manual → event FullCalendar; range & validasi field agenda.
 */

/** Pesan validasi untuk pengguna. */
export const AGENDA_MSG = {
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    JUDUL: 'Judul kegiatan wajib diisi.',
    RENTANG: 'Tanggal selesai harus sama atau setelah tanggal mulai.',
    PAKET: 'Paket wajib dipilih.',
    RANGE: 'Rentang tanggal kalender tidak valid.',
} as const;

/** Warna accent default kegiatan manual tanpa hex kustom. */
export const AGENDA_DEFAULT_MANUAL_COLOR = '#2563eb';

/** Hex per kode tahap (selaras spirit paket-kalender). */
const WARNA_HEX: Record<string, string> = {
    pengumuman: '#3b82f6',
    aanwijzing: '#06b6d4',
    kualifikasi: '#4f46e5',
    prakualifikasi: '#4f46e5',
    pascakualifikasi: '#4f46e5',
    bidding: '#d97706',
    penawaran_harga: '#d97706',
    beauty_contest: '#db2777',
    klarifikasi_negosiasi: '#ea580c',
    negosiasi: '#ea580c',
    evaluasi: '#7c3aed',
    penetapan_pemenang: '#16a34a',
    masa_sanggah: '#e11d48',
    kontrak: '#0f766e',
    reverse_auction: '#b91c1c',
};

/** Fallback tahap tidak dikenal. */
const WARNA_FALLBACK = '#64748b';

/** Baris tahap paket dari query handler. */
export type AgendaTahapRow = {
    paket_tahap_id: string;
    paket_id: string;
    paket_judul: string;
    paket_kode: string | null;
    tahap_kode: string;
    tahap_nama: string;
    paket_tahap_mulai: unknown;
    paket_tahap_selesai: unknown;
    paket_tahap_dibuka_pada: unknown;
    paket_tahap_ditutup_pada: unknown;
    paket_tahap_status: string;
};

/** Baris kegiatan manual dari tabel paket_agenda. */
export type AgendaManualRow = {
    paket_agenda_id: string;
    paket_id: string;
    paket_judul: string;
    paket_kode: string | null;
    paket_tahap_id: string | null;
    tahap_kode: string | null;
    paket_agenda_judul: string;
    paket_agenda_uraian: string | null;
    paket_agenda_mulai: unknown;
    paket_agenda_selesai: unknown;
    paket_agenda_all_day: boolean;
    paket_agenda_warna: string | null;
};

/** Bentuk event FullCalendar untuk response data_list. */
export type FcEvent = {
    id: string;
    title: string;
    start: string;
    end: string;
    allDay: boolean;
    backgroundColor: string;
    borderColor: string;
    editable: boolean;
    extendedProps: {
        source: 'tahap' | 'manual';
        paket_id: string;
        paket_judul: string;
        paket_tahap_id: string | null;
        tahap_kode: string | null;
        paket_kode?: string | null;
        uraian?: string | null;
    };
};

/** Input validasi form kegiatan manual. */
export type AgendaFieldInput = {
    judul?: unknown;
    mulai?: unknown;
    selesai?: unknown;
    paket_id?: unknown;
    uraian?: unknown;
    all_day?: unknown;
    warna?: unknown;
    paket_tahap_id?: unknown;
};

/** Nilai field agenda setelah validasi sukses. */
export type AgendaFieldValues = {
    judul: string;
    mulai: string;
    selesai: string;
    paket_id: string;
    uraian: string | null;
    all_day: boolean;
    warna: string | null;
    paket_tahap_id: string | null;
};

/** Offset menit Jakarta terhadap UTC (tanpa DST). */
const JAKARTA_OFFSET_MIN = 7 * 60;

/** Hex warna tahap untuk FullCalendar. */
export function warnaTahapHex(kode: unknown): string {
    const k = String(kode ?? '').trim().toLowerCase();
    return WARNA_HEX[k] ?? WARNA_FALLBACK;
}

/** Parse nilai tanggal/waktu menjadi Date; tidak valid → null. */
export function toDate(v: unknown): Date | null {
    if (v == null || v === '') return null;
    if (v instanceof Date) {
        return Number.isNaN(v.getTime()) ? null : v;
    }
    const s = String(v).trim();
    const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (plain) {
        const y = Number(plain[1]);
        const m = Number(plain[2]);
        const d = Number(plain[3]);
        return new Date(Date.UTC(y, m - 1, d) - JAKARTA_OFFSET_MIN * 60_000);
    }
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
}

/** Akhir hari kalender Jakarta untuk tanggal YYYY-MM-DD. */
function endOfJakartaDay(v: unknown): Date | null {
    const start = toDate(v);
    if (!start) return null;
    return new Date(start.getTime() + 86_400_000 - 1);
}

/** ISO string dari Date untuk response API. */
function toIso(d: Date): string {
    return d.toISOString();
}

/** Batas waktu tahap: rencana dulu, fallback realisasi; ongoing tanpa tutup → end = now. */
export function resolveTahapBounds(
    row: Pick<
        AgendaTahapRow,
        | 'paket_tahap_mulai'
        | 'paket_tahap_selesai'
        | 'paket_tahap_dibuka_pada'
        | 'paket_tahap_ditutup_pada'
        | 'paket_tahap_status'
    >,
    now: Date = new Date(),
): { start: Date; end: Date } | null {
    let mulai = row.paket_tahap_mulai;
    let selesai = row.paket_tahap_selesai;
    if (!toDate(mulai) && !toDate(selesai)) {
        mulai = row.paket_tahap_dibuka_pada;
        selesai = row.paket_tahap_ditutup_pada;
    }
    const startRaw = toDate(mulai);
    const endRaw = toDate(selesai);
    if (!startRaw && !endRaw) return null;

    let start = startRaw ?? endRaw!;
    let end = endRaw ?? startRaw!;

    if (!startRaw || !endRaw) {
        start = startRaw ?? endRaw!;
        end = start;
    } else if (end.getTime() < start.getTime()) {
        end = start;
    }

    const status = String(row.paket_tahap_status ?? '').trim().toLowerCase();
    const hasTutup = toDate(row.paket_tahap_ditutup_pada) != null || toDate(row.paket_tahap_selesai) != null;
    if (status === 'ongoing' && !hasTutup) {
        end = now;
    }

    return { start, end };
}

/** Map baris tahap → event FC; tanpa tanggal → null. */
export function tahapToEvent(row: AgendaTahapRow, now: Date = new Date()): FcEvent | null {
    const bounds = resolveTahapBounds(row, now);
    if (!bounds) return null;

    const hex = warnaTahapHex(row.tahap_kode);
    const title = `${String(row.tahap_nama || row.tahap_kode).trim()} · ${String(row.paket_judul).trim()}`;

    return {
        id: `tahap:${row.paket_tahap_id}`,
        title,
        start: toIso(bounds.start),
        end: toIso(bounds.end),
        allDay: false,
        backgroundColor: hex,
        borderColor: hex,
        editable: false,
        extendedProps: {
            source: 'tahap',
            paket_id: row.paket_id,
            paket_judul: row.paket_judul,
            paket_tahap_id: row.paket_tahap_id,
            tahap_kode: row.tahap_kode,
            paket_kode: row.paket_kode,
            uraian: null,
        },
    };
}

/** Map baris kegiatan manual → event FC. */
export function manualToEvent(row: AgendaManualRow): FcEvent {
    const start = toDate(row.paket_agenda_mulai)!;
    const end = toDate(row.paket_agenda_selesai)!;
    const hex = String(row.paket_agenda_warna ?? '').trim() || AGENDA_DEFAULT_MANUAL_COLOR;

    return {
        id: `manual:${row.paket_agenda_id}`,
        title: String(row.paket_agenda_judul).trim(),
        start: toIso(start),
        end: toIso(end),
        allDay: Boolean(row.paket_agenda_all_day),
        backgroundColor: hex,
        borderColor: hex,
        editable: true,
        extendedProps: {
            source: 'manual',
            paket_id: row.paket_id,
            paket_judul: row.paket_judul,
            paket_tahap_id: row.paket_tahap_id,
            tahap_kode: row.tahap_kode,
            paket_kode: row.paket_kode,
            uraian: row.paket_agenda_uraian,
        },
    };
}

/** Parse rentang FullCalendar datesSet; lempar INVALID_RANGE bila tidak lengkap. */
export function parseRange(params: { range_start?: unknown; range_end?: unknown }): { start: Date; end: Date } {
    const start = toDate(params.range_start);
    const endInclusive = endOfJakartaDay(params.range_end);
    if (!start || !endInclusive) {
        throw new Error('INVALID_RANGE');
    }
    if (endInclusive.getTime() < start.getTime()) {
        throw new Error('INVALID_RANGE');
    }
    return { start, end: endInclusive };
}

/** Irisan interval event dengan rentang filter (inklusif). */
export function overlapsRange(
    start: Date,
    end: Date,
    rangeStart: Date,
    rangeEnd: Date,
): boolean {
    return start.getTime() <= rangeEnd.getTime() && end.getTime() >= rangeStart.getTime();
}

/** Validasi field kegiatan manual sebelum insert/update. */
export function validateAgendaFields(
    input: AgendaFieldInput,
): { ok: true; values: AgendaFieldValues } | { ok: false; message: string } {
    const judul = String(input.judul ?? '').trim();
    if (!judul) {
        return { ok: false, message: AGENDA_MSG.JUDUL };
    }

    const paket_id = String(input.paket_id ?? '').trim();
    if (!paket_id) {
        return { ok: false, message: AGENDA_MSG.PAKET };
    }

    const mulaiDate = toDate(input.mulai);
    const selesaiDate = toDate(input.selesai);
    if (!mulaiDate || !selesaiDate) {
        return { ok: false, message: AGENDA_MSG.RENTANG };
    }
    if (selesaiDate.getTime() < mulaiDate.getTime()) {
        return { ok: false, message: AGENDA_MSG.RENTANG };
    }

    const tahapRaw = input.paket_tahap_id;
    const paket_tahap_id =
        tahapRaw == null || String(tahapRaw).trim() === '' ? null : String(tahapRaw).trim();

    const warnaRaw = String(input.warna ?? '').trim();
    const warna = warnaRaw === '' ? null : warnaRaw;

    const uraianRaw = input.uraian;
    const uraian =
        uraianRaw == null || String(uraianRaw).trim() === '' ? null : String(uraianRaw).trim();

    return {
        ok: true,
        values: {
            judul,
            mulai: toIso(mulaiDate),
            selesai: toIso(selesaiDate),
            paket_id,
            uraian,
            all_day: Boolean(input.all_day),
            warna,
            paket_tahap_id,
        },
    };
}
