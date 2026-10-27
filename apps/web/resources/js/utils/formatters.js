/**
 * Formatter terpusat — selaras `docs/legacy/core3.js` (Vue.filter + `_.format*`)
 * dan `docs/legacy/lib/server/class.utility.php`.
 *
 * Dipakai: `useUtils()`, globalProperties, pipe `|` di template `.vue`.
 */
import { lpad, rpad } from './general.js';

/** Nama hari — `_.namaHari` / core3 (indeks = Date.getDay()). */
export const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

/** Nama bulan indeks 0 = Januari — `_.namaBulan` / core3. */
export const NAMA_BULAN = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
];

/** Nama bulan indeks 1–12 — `Utility::$namaBulan` (PHP). */
export const NAMA_BULAN_1 = ['', ...NAMA_BULAN];

const ID_DAYS = NAMA_HARI;

/** Nilai kosong untuk filter tampilan (bukan mode locale short/long). */
function isEmptyValue(value) {
    return value == null || value === '';
}

/** Parse tanggal/datetime; gagal jika bukan Date valid. */
function parseDate(value) {
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value;
    }
    if (typeof value !== 'string' && typeof value !== 'number') {
        return null;
    }
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
}

/** String datetime tanpa offset/Z dianggap UTC (nilai dari API/DB). */
function hasExplicitTimezone(s) {
    return /[zZ]$/.test(s) || /[+-]\d{2}(:\d{2})?$/.test(s);
}

/**
 * Parse datetime UTC dari backend → Date untuk ditampilkan di timezone lokal perangkat.
 * @param {Date|string|number|null|undefined} value
 * @returns {Date|null}
 */
export function parseUtcDate(value) {
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value;
    }
    if (typeof value === 'number') {
        const d = new Date(value);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    if (typeof value !== 'string') {
        return null;
    }
    const s = value.trim();
    if (!s) return null;
    if (hasExplicitTimezone(s)) {
        const d = new Date(s);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        const d = new Date(`${s}T00:00:00Z`);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    const normalized = s.includes('T') ? s : s.replace(' ', 'T');
    const d = new Date(`${normalized}Z`);
    if (!Number.isNaN(d.getTime())) return d;
    const fallback = new Date(s);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function pad2(n) {
    return String(n).padStart(2, '0');
}

/** Komponen tanggal/waktu numerik untuk token legacy. */
function dateParts(d) {
    return {
        day: ID_DAYS[d.getDay()],
        dd: pad2(d.getDate()),
        mm: pad2(d.getMonth() + 1),
        yyyy: d.getFullYear(),
        mon: d.getMonth() + 1,
        h: pad2(d.getHours()),
        m: pad2(d.getMinutes()),
    };
}

/** Nama bulan dari angka 1–12 — `Utility::namaBulanIni`. */
export function namaBulanIni(bulan) {
    const b = Number(bulan);
    return NAMA_BULAN_1[b] ?? '';
}

/** Nama bulan sebelumnya — `Utility::namaBulanSebelum`. */
export function namaBulanSebelum(bulan) {
    const b = Number(bulan);
    if (b === 1) return NAMA_BULAN_1[12];
    if (b > 1 && b < 13) return NAMA_BULAN_1[b - 1];
    return '';
}

/** Tanggal hari ini — `Utility::tanggalHariIni`. */
export function tanggalHariIni(incNamaHari = false) {
    const d = new Date();
    const tgl = `${d.getDate()} ${NAMA_BULAN[d.getMonth()]} ${d.getFullYear()}`;
    return incNamaHari ? `${NAMA_HARI[d.getDay()]}, ${tgl}` : tgl;
}

/**
 * Tanggal Indonesia panjang — `Utility::formatTanggalIndonesia`.
 * @param {boolean} [incNamaHari]
 */
export function formatTanggalIndonesia(dateString, incNamaHari = false) {
    if (isEmptyValue(dateString)) return '';
    const d = parseDate(dateString);
    if (!d) return '';
    const tgl = `${d.getDate()} ${NAMA_BULAN[d.getMonth()]} ${d.getFullYear()}`;
    return incNamaHari ? `${NAMA_HARI[d.getDay()]}, ${tgl}` : tgl;
}

/**
 * Jam:menit dari string waktu — `Utility::formatJamMenit`.
 * Input `10:30:45` atau `10:30` → `10:30`
 */
export function formatJamMenit(timeString) {
    if (isEmptyValue(timeString)) return '';
    const raw = String(timeString).trim();
    const d = parseDate(`1970-01-01T${raw}`);
    if (d) {
        const { h, m } = dateParts(d);
        return `${h}:${m}`;
    }
    const m = raw.match(/^(\d{1,2}):(\d{2})/);
    return m ? `${pad2(m[1])}:${m[2]}` : '';
}

/**
 * Tanggal `dd/mm/yyyy` — token eksplisit (bukan default core3).
 */
export function formatDateSlash(value) {
    if (isEmptyValue(value)) return '';
    const d = parseDate(value);
    if (!d) return '';
    const { dd, mm, yyyy } = dateParts(d);
    return `${dd}/${mm}/${yyyy}`;
}

/**
 * Format tanggal — `Vue.filter.formatDate` di `docs/legacy/core3.js`.
 *
 * Token utama:
 * - DMY → `10 Januari 2018` (default)
 * - DM3Y → `10 Jan 2018`
 * - HARI → nama hari saja
 * - HARI_DMY, HARI_DM3Y (+ varian _JAM / _JAM3)
 * - JAM, JAM3
 * - DMY_SLASH → `10/01/2018`
 * - short / long → locale id-ID
 */
export function formatDate(value, fmt) {
    const raw = String(fmt ?? '').trim();
    const f = (raw || 'DMY').toUpperCase();

    if (isEmptyValue(value)) {
        return f === 'SHORT' || f === 'LONG' ? '-' : '';
    }

    if (f === 'INDO') return formatTanggalIndonesia(value, false);
    if (f === 'HARI_INDO' || f === 'HARI INDO') return formatTanggalIndonesia(value, true);
    if (f === 'DMY_SLASH' || f === 'SLASH') return formatDateSlash(value);

    const dt = parseDate(value);
    if (!dt) {
        return f === 'SHORT' || f === 'LONG' ? '-' : 'invalid date';
    }

    const hariPrefix = f.includes('HARI') ? `${NAMA_HARI[dt.getDay()]}, ` : '';
    if (f === 'HARI') return NAMA_HARI[dt.getDay()];
    if (f === 'JAM') return dt.toTimeString().slice(0, 5);
    if (f === 'JAM3') return dt.toTimeString().slice(0, 8);

    if (f === 'SHORT') {
        return dt.toLocaleDateString('id-ID', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        });
    }

    if (f === 'LONG') {
        return dt.toLocaleDateString('id-ID', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
        });
    }

    const bulan = NAMA_BULAN[dt.getMonth()];
    let tanggal = `${dt.getDate()} `;
    tanggal += f.includes('DM3Y') ? bulan.slice(0, 3) : bulan;
    tanggal += ` ${dt.getFullYear()}`;

    let jam = '';
    if (f.includes('JAM')) {
        jam = f.includes('JAM3') ? dt.toTimeString().slice(0, 8) : dt.toTimeString().slice(0, 5);
        jam = ` ${jam}`;
    }

    return hariPrefix + tanggal + jam;
}

/** Alias locale: tanggal panjang tanpa jam. */
export function formatDateOnly(value) {
    if (isEmptyValue(value)) return '-';
    const d = parseDate(value);
    if (!d) return '-';
    return d.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
}

/** Format tanggal + jam (locale id-ID). */
export function formatDateTime(value) {
    if (isEmptyValue(value)) return '-';
    const d = parseDate(value);
    if (!d) return '-';
    return d.toLocaleString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

/** Jam `HH:mm` dari datetime — selaras `formatTime` / token JAM. */
export function formatTime(value) {
    if (isEmptyValue(value)) return '-';
    const d = parseDate(value);
    if (!d) return '-';
    const { h, m } = dateParts(d);
    return `${h}:${m}`;
}

/**
 * Waktu relatif singkat (locale perangkat) — mis. "5 menit lalu", "2 jam lalu".
 * @param {Date|string|number} value
 * @param {Date} [nowDate=new Date()]
 */
export function formatTimeAgo(value, nowDate = new Date()) {
    const d = value instanceof Date ? (Number.isNaN(value.getTime()) ? null : value) : parseUtcDate(value);
    if (!d) return '';
    const now = nowDate instanceof Date ? nowDate : new Date(nowDate);
    let diffSec = Math.floor((now.getTime() - d.getTime()) / 1000);
    if (diffSec < 0) diffSec = 0;
    if (diffSec < 45) return 'baru saja';

    const units = [
        [365 * 24 * 3600, 'tahun'],
        [30 * 24 * 3600, 'bulan'],
        [7 * 24 * 3600, 'minggu'],
        [24 * 3600, 'hari'],
        [3600, 'jam'],
        [60, 'menit'],
    ];
    for (const [secs, label] of units) {
        if (diffSec >= secs) {
            const n = Math.floor(diffSec / secs);
            return `${n} ${label} lalu`;
        }
    }

    return 'baru saja';
}

/**
 * yyyy-mm-dd → dd-mm-yyyy — `Utility::reverseDate`.
 * @param {string} [outSep='-']
 */
export function reverseDate(tgl, outSep = '-') {
    if (isEmptyValue(tgl)) return '';
    const s = String(tgl).trim().slice(0, 10);
    let sep = '-';
    if (s.includes('-')) sep = '-';
    else if (s.includes('/')) sep = '/';
    else if (s.includes('_')) sep = '_';
    const a = s.split(sep);
    if (a.length !== 3) return '';
    return `${a[2]}${outSep}${a[1]}${outSep}${a[0]}`;
}

/**
 * Datetime → dd-mm-yyyy + jam — `Utility::reverseDateTime`.
 */
export function reverseDateTime(tgl, textBeforeJam = ' Jam ', seconds = false, outSep = '-') {
    if (isEmptyValue(tgl)) return '';
    const tmp = String(tgl).trim();
    const spaceIdx = tmp.indexOf(' ');
    if (spaceIdx < 0) return reverseDate(tmp, outSep);
    const datePart = tmp.slice(0, spaceIdx);
    const timePart = tmp.slice(spaceIdx + 1);
    const idx = seconds ? 8 : 5;
    return reverseDate(datePart, outSep) + textBeforeJam + timePart.slice(0, idx);
}

/**
 * Mata uang / angka — `_.formatMoney` (core3): ribuan `.`, desimal `,`.
 */
export function formatMoney(number, places = 0, symbol = 'Rp', thousand = '.', decimal = ',') {
    const n = Number(number) || 0;
    const absPlaces = Math.abs(Number(places) || 0);
    const sym = symbol ?? '';
    const neg = n < 0 ? '-' : '';
    const fixed = Math.abs(n).toFixed(absPlaces);
    const [intPart, fracPart] = fixed.split('.');
    const withThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, thousand);
    const frac = absPlaces ? decimal + (fracPart ?? '').padEnd(absPlaces, '0') : '';
    return sym + neg + withThousands + frac;
}

/** Angka tanpa simbol — `_.formatNumber` / `Vue.filter.formatNumber`. */
export function formatNumber(number, places = 0) {
    if (number === '') return '';
    return formatMoney(number, places, '');
}

/** Rupiah Indonesia. */
export function formatRupiah(amount, withSymbol = true) {
    return formatMoney(amount, 0, withSymbol ? 'Rp' : '');
}

/**
 * Rupiah ringkas dengan satuan Indonesia — kartu KPI / sumbu chart.
 * ≥ 1 Triliun → `Rp1,2 Triliun`; ≥ 1 Milyar → `Rp18,75 Milyar`; ≥ 1 Juta → `Rp850 Juta`;
 * di bawah itu → `formatRupiah` penuh.
 *
 * @param {number|string|null|undefined} amount
 * @param {{ withSymbol?: boolean, maxFractionDigits?: number }} [options]
 * @returns {string}
 */
export function formatRupiahCompact(amount, options = {}) {
    const withSymbol = options.withSymbol !== false;
    const maxFractionDigits = Number.isFinite(Number(options.maxFractionDigits))
        ? Math.max(0, Number(options.maxFractionDigits))
        : 2;
    const raw = Number(amount);
    const n = Number.isFinite(raw) ? raw : 0;
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    const prefix = withSymbol ? `Rp${sign}` : sign;

    /** Angka desimal locale id-ID tanpa trailing nol berlebih. */
    function fmt(value) {
        return value.toLocaleString('id-ID', {
            minimumFractionDigits: 0,
            maximumFractionDigits: maxFractionDigits,
        });
    }

    if (abs >= 1e12) return `${prefix}${fmt(abs / 1e12)} Triliun`;
    if (abs >= 1e9) return `${prefix}${fmt(abs / 1e9)} Milyar`;
    if (abs >= 1e6) return `${prefix}${fmt(abs / 1e6)} Juta`;
    return formatRupiah(n, withSymbol);
}

/** Alias `formatRupiah`. */
export function formatCurrency(amount, withSymbol = true) {
    return formatRupiah(amount, withSymbol);
}

/**
 * Ukuran berkas — `_.formatBytes` / `Vue.filter.formatBytes`.
 */
export function formatBytes(bytes, decimals = 2) {
    if (!bytes) return '0 Bytes';
    const n = Number(bytes);
    if (!Number.isFinite(n) || n <= 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals ?? 2;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
    const i = Math.floor(Math.log(n) / Math.log(k));
    return `${parseFloat((n / k ** i).toFixed(dm))} ${sizes[i]}`;
}

/** Desimal? — `Utility::is_decimal`. */
export function isDecimal(val) {
    const n = Number(val);
    return Number.isFinite(n) && Math.floor(n) !== n;
}

/**
 * Angka dengan format Indonesia (titik ribuan) — dipakai total agregat legacy.
 * @param {number} num
 * @param {number} [decimal] auto 2 jika desimal
 */
export function formatNumberId(num, decimal) {
    const n = Number(num) || 0;
    const dec = decimal ?? (isDecimal(n) ? 2 : 0);
    return n.toLocaleString('id-ID', {
        minimumFractionDigits: dec,
        maximumFractionDigits: dec,
    });
}

/** Alias `formatBytes` (UI tabel). */
export function formatFileSize(bytes, decimals = 2) {
    if (bytes == null || bytes === '' || Number(bytes) === 0) return '-';
    return formatBytes(bytes, decimals);
}

/** Ukuran berkas tanpa desimal, titik ribuan — `Utility::formatSizeUnits`. */
export function formatSizeUnits(intValue) {
    const n = Number(intValue);
    if (!Number.isFinite(n) || n <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
    const power = Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1);
    const val = Math.round(n / 1024 ** power);
    return `${val.toLocaleString('id-ID')} ${units[power]}`;
}

/** Potong teks — filter legacy `truncate`. */
export function truncate(str, length = 50, suffix = '...') {
    const s = String(str ?? '');
    const len = Number(length) || 50;
    return s.length > len ? s.substring(0, len) + suffix : s;
}

/**
 * Bilangan romawi — `Utility::romanize` / `_.romanize` legacy.
 * @param {boolean} [isUpper=true]
 */
export function romanize(num, isUpper = true) {
    const n = Math.max(0, Math.floor(Number(num) || 0));
    const map = [
        ['M', 1000],
        ['CM', 900],
        ['D', 500],
        ['CD', 400],
        ['C', 100],
        ['XC', 90],
        ['L', 50],
        ['XL', 40],
        ['X', 10],
        ['IX', 9],
        ['V', 5],
        ['IV', 4],
        ['I', 1],
    ];
    let rest = n;
    let res = '';
    for (const [roman, value] of map) {
        const count = Math.floor(rest / value);
        res += roman.repeat(count);
        rest %= value;
    }
    return isUpper ? res : res.toLowerCase();
}

/**
 * NIP 18 digit dengan spasi 8-6-1-3 — `Utility::renderNip`.
 */
export function renderNip(nip) {
    const digits = String(nip ?? '').replace(/\D/g, '');
    if (digits.length !== 18) return digits;
    return `${digits.slice(0, 8)} ${digits.slice(8, 14)} ${digits.slice(14, 15)} ${digits.slice(15, 18)}`;
}

/** Daftar filter pipe Vite + globalProperties. */
export const VUE_FILTER_NAMES = [
    'formatDate',
    'formatDateTime',
    'formatDateOnly',
    'formatTime',
    'formatTimeAgo',
    'formatTanggalIndonesia',
    'formatJamMenit',
    'reverseDate',
    'reverseDateTime',
    'formatRupiah',
    'formatRupiahCompact',
    'formatCurrency',
    'formatMoney',
    'formatNumber',
    'formatNumberId',
    'formatBytes',
    'formatFileSize',
    'formatSizeUnits',
    'romanize',
    'renderNip',
    'truncate',
    'lpad',
    'rpad',
];

/** Map filter template. */
export const vueFilters = {
    formatDate,
    formatDateTime,
    formatDateOnly,
    formatTime,
    formatTimeAgo,
    formatTanggalIndonesia,
    formatJamMenit,
    reverseDate,
    reverseDateTime,
    formatRupiah,
    formatRupiahCompact,
    formatCurrency,
    formatMoney,
    formatNumber,
    formatNumberId,
    formatBytes,
    formatFileSize,
    formatSizeUnits,
    romanize,
    renderNip,
    truncate,
    lpad,
    rpad,
    tanggalHariIni,
    namaBulanIni,
    namaBulanSebelum,
};
