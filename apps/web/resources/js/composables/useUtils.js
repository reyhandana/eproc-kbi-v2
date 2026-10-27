/**
 * Utilitas format angka, tanggal, string, dan validasi ID — pola composable Vue 3.
 *
 * Formatter tanggal/mata uang terpusat di `@/utils/formatters.js` (token legacy eOffice:
 * HARI_DMY, DMY, JAM, …). Template `.vue` boleh memakai pipe: `{{ x | formatDate('DMY') }}`.
 *
 * @example
 * const { formatRupiah, formatDate, rootURL } = useUtils();
 * formatRupiah(1500000);
 */
import {
    NAMA_HARI,
    NAMA_BULAN,
    NAMA_BULAN_1,
    formatDate,
    formatDateSlash,
    formatDateTime,
    formatDateOnly,
    formatTime,
    formatTimeAgo,
    formatTanggalIndonesia,
    formatJamMenit,
    tanggalHariIni,
    namaBulanIni,
    namaBulanSebelum,
    reverseDate,
    reverseDateTime,
    formatRupiah,
    formatRupiahCompact,
    formatCurrency,
    formatMoney,
    formatBytes,
    formatNumber,
    formatNumberId,
    isDecimal,
    formatFileSize,
    formatSizeUnits,
    romanize,
    renderNip,
    truncate,
} from '@/utils/formatters.js';

import {
    escapeHtml,
    hasHighlightKeyword,
    highlightKeywordHtml,
    highlightKeywordParts,
} from '@/utils/highlight.js';

import {
    nvl,
    nvl2,
    generateUUID,
    generateRandomString,
    addRandomFilename,
    isJson,
    stringToSeconds,
    isAssoc,
    keyToLowercase,
    likeString,
    paramsDefault,
    lpad,
    rpad,
} from '@/utils/general.js';

import { formatUserFacingError } from '@/utils/userErrors.js';

export {
    NAMA_HARI,
    NAMA_BULAN,
    NAMA_BULAN_1,
    formatDate,
    formatDateSlash,
    formatDateTime,
    formatDateOnly,
    formatTime,
    formatTimeAgo,
    formatTanggalIndonesia,
    formatJamMenit,
    tanggalHariIni,
    namaBulanIni,
    namaBulanSebelum,
    reverseDate,
    reverseDateTime,
    formatRupiah,
    formatRupiahCompact,
    formatCurrency,
    formatMoney,
    formatBytes,
    formatNumber,
    formatNumberId,
    isDecimal,
    formatFileSize,
    formatSizeUnits,
    romanize,
    renderNip,
    truncate,
    nvl,
    nvl2,
    generateUUID,
    generateRandomString,
    addRandomFilename,
    isJson,
    stringToSeconds,
    isAssoc,
    keyToLowercase,
    likeString,
    paramsDefault,
    lpad,
    rpad,
};

function isInvalidDate(d) {
    return !(d instanceof Date) || Number.isNaN(d.getTime());
}

function stripRupiah(str) {
    return parseInt(String(str ?? '').replace(/[^0-9]/g, ''), 10) || 0;
}

function getIndonesianDayName(date) {
    const d = new Date(date);
    if (isInvalidDate(d)) return '-';
    return d.toLocaleDateString('id-ID', { weekday: 'long' });
}

function getIndonesianMonthName(date) {
    const d = new Date(date);
    if (isInvalidDate(d)) return '-';
    return d.toLocaleDateString('id-ID', { month: 'long' });
}

function toWIB(date) {
    return new Date(new Date(date).toLocaleString('en-US', { timeZone: 'Asia/Jakarta' }));
}

function slugify(text) {
    return String(text ?? '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

function titleCase(str) {
    const s = String(str ?? '');
    return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function isValidPhoneID(phone) {
    const cleaned = String(phone ?? '').replace(/\D/g, '');
    return /^(08|62)[0-9]{8,11}$/.test(cleaned);
}

function formatPhoneID(phone) {
    const cleaned = String(phone ?? '').replace(/\D/g, '');
    if (cleaned.startsWith('62')) {
        return `+62 ${cleaned.slice(2).replace(/(\d{3})(\d{4})(\d+)/, '$1-$2-$3')}`;
    }
    return cleaned.replace(/(\d{4})(\d{4})(\d+)/, '$1-$2-$3');
}

function isValidNIK(nik) {
    return /^\d{16}$/.test(String(nik ?? ''));
}

function unique(arr, key) {
    if (!Array.isArray(arr)) return [];
    if (!key) return [...new Set(arr)];
    const seen = new Set();
    return arr.filter((item) => {
        const val = item[key];
        if (seen.has(val)) return false;
        seen.add(val);
        return true;
    });
}

function groupBy(arr, key) {
    if (!Array.isArray(arr)) return {};
    return arr.reduce((acc, item) => {
        const k = item[key];
        if (!acc[k]) acc[k] = [];
        acc[k].push(item);
        return acc;
    }, {});
}

function sortBy(arr, key, order = 'asc') {
    if (!Array.isArray(arr)) return [];
    return [...arr].sort((a, b) => {
        if (a[key] < b[key]) return order === 'asc' ? -1 : 1;
        if (a[key] > b[key]) return order === 'asc' ? 1 : -1;
        return 0;
    });
}

function debounce(fn, delay = 300) {
    let timeout;
    return function debounced(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => fn.apply(this, args), delay);
    };
}

function copyToClipboard(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        return navigator.clipboard
            .writeText(String(text ?? ''))
            .then(() => true)
            .catch(() => false);
    }
    return Promise.resolve(false);
}

function generateOrderNumber(prefix = 'INV') {
    const date = new Date();
    const ymd = date.toISOString().slice(0, 10).replace(/-/g, '');
    const random = Math.floor(1000 + Math.random() * 9000);
    return `${prefix}-${ymd}-${random}`;
}

function getInitials(name) {
    const parts = String(name ?? '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (!parts.length) return '';
    return parts
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);
}

/**
 * Origin + path dasar aplikasi (selaras `base` di Vite).
 * @returns {string} URL absolut, biasanya diakhiri `/`
 */
function rootURL() {
    const base = import.meta.env.BASE_URL ?? '/';
    if (typeof window === 'undefined' || !window.location?.origin) {
        return base.startsWith('http') ? base : base.endsWith('/') ? base : `${base.replace(/\/?$/, '/')}`;
    }
    try {
        const url = new URL(base, window.location.origin);
        let href = url.href;
        if (!href.endsWith('/')) href += '/';
        return href;
    } catch {
        const origin = window.location.origin;
        const path = base.startsWith('/') ? base : `/${base}`;
        return `${origin}${path.endsWith('/') ? path : `${path}/`}`;
    }
}

function formatSlug(text) {
    return String(text ?? '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

export function useUtils() {
    return {
        NAMA_HARI,
        NAMA_BULAN,
        NAMA_BULAN_1,
        formatRupiah,
        formatRupiahCompact,
        formatCurrency,
        formatMoney,
        formatBytes,
        stripRupiah,
        formatNumber,
        formatNumberId,
        isDecimal,
        formatDate,
        formatDateSlash,
        formatDateTime,
        formatDateOnly,
        formatTime,
        formatTimeAgo,
        formatTanggalIndonesia,
        formatJamMenit,
        tanggalHariIni,
        namaBulanIni,
        namaBulanSebelum,
        reverseDate,
        reverseDateTime,
        formatFileSize,
        formatSizeUnits,
        romanize,
        renderNip,
        truncate,
        nvl,
        nvl2,
        generateUUID,
        generateRandomString,
        addRandomFilename,
        isJson,
        stringToSeconds,
        isAssoc,
        keyToLowercase,
        likeString,
        paramsDefault,
        lpad,
        rpad,
        getIndonesianDayName,
        getIndonesianMonthName,
        toWIB,
        slugify,
        titleCase,
        isValidPhoneID,
        formatPhoneID,
        isValidNIK,
        unique,
        groupBy,
        sortBy,
        debounce,
        copyToClipboard,
        generateOrderNumber,
        getInitials,
        rootURL,
        formatSlug,
        escapeHtml,
        highlightKeywordParts,
        highlightKeywordHtml,
        hasHighlightKeyword,
        formatUserFacingError,
    };
}
