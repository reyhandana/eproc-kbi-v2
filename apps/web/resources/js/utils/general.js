/**
 * Util umum port dari `docs/legacy/lib/server/class.utility.php` (bagian non-formatter).
 * SSOT helper murni — composable `useUtils()` hanya re-export.
 */

/** Null/empty coalesce — `Utility::nvl`. */
export function nvl(val, replace) {
    return val == null || val === '' ? replace : val;
}

/** Null/empty branch — `Utility::nvl2`. */
export function nvl2(val, notNullValue, nullValue) {
    return val == null || val === '' ? nullValue : notNullValue;
}

/** Random hex string — `Utility::generateUUID` (crypto di browser). */
export function generateUUID(length = 18) {
    const len = Math.max(2, Number(length) || 18);
    const bytes = new Uint8Array(Math.ceil(len / 2));
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < bytes.length; i += 1) {
            bytes[i] = Math.floor(Math.random() * 256);
        }
    }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, len);
}

/** Random alphanumeric — `Utility::generateRandomString`. */
export function generateRandomString(length = 10) {
    const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const n = Math.max(0, Number(length) || 10);
    let out = '';
    for (let i = 0; i < n; i += 1) {
        out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
}

/** Nama file + suffix random — `Utility::addRandomFilename`. */
export function addRandomFilename(filename, ext = '', rndLength = 12) {
    const name = String(filename ?? '');
    const lastSlash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
    const base = lastSlash >= 0 ? name.slice(lastSlash + 1) : name;
    const dot = base.lastIndexOf('.');
    const stem = dot > 0 ? base.slice(0, dot) : base;
    let extension = String(ext ?? '').trim();
    if (extension && !extension.startsWith('.')) {
        extension = `.${extension}`;
    }
    if (dot > 0 && !ext) {
        extension = base.slice(dot);
    }
    return `${stem}${generateRandomString(rndLength)}${extension}`;
}

/** Cek string JSON valid — `Utility::isJson`. */
export function isJson(string) {
    if (typeof string !== 'string') return false;
    try {
        JSON.parse(string);
        return true;
    } catch {
        return false;
    }
}

/** `HH:MM` atau `HH:MM:SS` → detik — `Utility::stringToSeconds`. */
export function stringToSeconds(timeString) {
    const parts = String(timeString ?? '').trim().split(':');
    const jam = parseInt(parts[0], 10) || 0;
    const menit = parseInt(parts[1], 10) || 0;
    const detik = parseInt(parts[2], 10) || 0;
    return jam * 3600 + menit * 60 + detik;
}

/** Associative array/object — `Utility::isAssoc`. */
export function isAssoc(arr) {
    if (arr == null || typeof arr !== 'object') return false;
    if (Array.isArray(arr)) {
        if (arr.length === 0) return false;
        return Object.keys(arr).length !== arr.length;
    }
    return Object.keys(arr).some((k) => k !== String(Number(k)));
}

/** Normalisasi: array of object → key lowercase — `Utility::keyToLowercase`. */
export function keyToLowercase(datas) {
    if (!Array.isArray(datas)) return datas;
    return datas.map((row) => {
        if (row == null || typeof row !== 'object') return row;
        return Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase(), v]));
    });
}

/** Wildcard `%` — `Utility::likeString`. */
export function likeString(pattern, subject) {
    const escaped = String(pattern ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`^${escaped.replace(/%/g, '.*')}$`, 'i');
    return re.test(String(subject ?? ''));
}

/** Default parameter object — `Utility::sanitizeParamsDefault`. */
export function paramsDefault(params, key, defVal = '') {
    if (params == null || typeof params !== 'object') return defVal;
    const v = params[key];
    return v != null && v !== '' ? v : defVal;
}

/** Padding kiri — `_.lpad` / `Vue.filter.lpad`. */
export function lpad(value, length, strPad = ' ') {
    if (value === '') return '';
    return String(value).padStart(Number(length) || 0, strPad ?? ' ');
}

/** Padding kanan — `_.rpad` / `Vue.filter.rpad`. */
export function rpad(value, length, strPad = ' ') {
    if (value === '') return '';
    return String(value).padEnd(Number(length) || 0, strPad ?? ' ');
}
