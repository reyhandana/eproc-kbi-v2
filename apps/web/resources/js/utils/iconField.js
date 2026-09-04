/**
 * Format ikon di DB/UI:
 * - Kelas: `pi pi-home` · `ti ti-home` (legacy `fas fa-*` dikonversi ke Tabler saat render)
 * - Warna hex: `pi pi-home|#RRGGBB`
 * - Severity: `pi pi-home|sv:primary`
 * - Bentuk container: `pi pi-home|shape:circle` atau `shape:rounded` (polos = default)
 * - Gabungan: `pi pi-home|#3b82f6|shape:rounded`
 */

/** Kunci severity (selaras Tag/Button PrimeVue). */
export const ICON_SEVERITY_KEYS = [
    'primary',
    'secondary',
    'success',
    'info',
    'warn',
    'danger',
    'help',
    'contrast',
];

/** Label untuk UI pemilih severity. */
export const ICON_SEVERITY_OPTIONS = [
    { value: 'primary', label: 'Primary' },
    { value: 'secondary', label: 'Secondary' },
    { value: 'success', label: 'Success' },
    { value: 'info', label: 'Info' },
    { value: 'warn', label: 'Warn' },
    { value: 'danger', label: 'Danger' },
    { value: 'help', label: 'Help' },
    { value: 'contrast', label: 'Contrast' },
];

/** Bentuk tampilan ikon menu (sidebar, tab, dll.). */
export const ICON_SHAPE_KEYS = ['plain', 'circle', 'rounded'];

/** Opsi UI pemilih bentuk ikon. */
export const ICON_SHAPE_OPTIONS = [
    { value: 'plain', label: 'Polos' },
    { value: 'circle', label: 'Lingkaran' },
    { value: 'rounded', label: 'Kotak lembut' },
];

/**
 * Map severity PrimeVue → utility teks PrimeFlex (token `--p-*`, tema gelap/terang).
 *
 * @param {string} severity
 * @returns {string|null}
 */
export function iconSeverityToPrimeflexClass(severity) {
    const s = String(severity || '').toLowerCase();
    const map = {
        primary: 'text-primary',
        secondary: 'text-color-secondary',
        success: 'text-green-600',
        info: 'text-cyan-600',
        warn: 'text-orange-500',
        danger: 'text-red-500',
        help: 'text-purple-600',
        contrast: 'text-color',
    };
    return map[s] ?? null;
}

/**
 * Normalisasi nilai shape.
 *
 * @param {unknown} shape
 * @returns {'plain'|'circle'|'rounded'}
 */
export function normalizeIconShape(shape) {
    const s = String(shape || 'plain').toLowerCase();
    if (ICON_SHAPE_KEYS.includes(s)) {
        return s;
    }
    return 'plain';
}

/**
 * Kelas wrapper container ikon menu.
 *
 * @param {unknown} shape
 * @returns {string}
 */
export function menuIconContainerClass(shape) {
    const s = normalizeIconShape(shape);
    if (s === 'plain') {
        return 'fw-menu-icon fw-menu-icon--plain';
    }
    return `fw-menu-icon fw-menu-icon--${s}`;
}

/**
 * @param {unknown} segment
 * @returns {string|null}
 */
function parseHexColorSegment(segment) {
    let hex = String(segment || '').trim();
    if (!hex) {
        return null;
    }
    if (hex.startsWith('#')) {
        hex = hex.slice(1);
    }
    if (!/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$|^[0-9a-fA-F]{8}$/.test(hex)) {
        return null;
    }
    if (hex.length === 3) {
        hex = hex
            .split('')
            .map((ch) => ch + ch)
            .join('');
    } else if (hex.length === 8) {
        hex = hex.slice(0, 6);
    }
    return `#${hex.toLowerCase()}`;
}

/**
 * @param {unknown} raw
 * @returns {{ classNames: string, color: string|null, severity: string|null, shape: 'plain'|'circle'|'rounded' }}
 */
export function parseIconField(raw) {
    const empty = { classNames: '', color: null, severity: null, shape: 'plain' };
    if (raw == null || typeof raw !== 'string') {
        return empty;
    }
    const s = raw.trim();
    if (!s) {
        return empty;
    }

    if (!s.includes('|')) {
        return { classNames: s, color: null, severity: null, shape: 'plain' };
    }

    const segments = s.split('|').map((part) => part.trim()).filter(Boolean);
    if (segments.length === 0) {
        return empty;
    }

    const classNames = segments[0];
    let color = null;
    let severity = null;
    let shape = 'plain';

    for (let i = 1; i < segments.length; i += 1) {
        const seg = segments[i];
        const svMatch = /^sv:([a-z]+)$/i.exec(seg);
        if (svMatch) {
            const key = svMatch[1].toLowerCase();
            if (ICON_SEVERITY_KEYS.includes(key)) {
                severity = key;
            }
            continue;
        }

        const shapeMatch = /^shape:([a-z]+)$/i.exec(seg);
        if (shapeMatch) {
            shape = normalizeIconShape(shapeMatch[1]);
            continue;
        }

        const hex = parseHexColorSegment(seg);
        if (hex) {
            color = hex;
        }
    }

    return { classNames, color, severity, shape };
}

/**
 * @param {string} classNames
 * @param {string|null|{ severity?: string }} [tint] — string = hex; object = { severity }
 * @param {unknown} [shape]
 */
/**
 * Format ikon modul (warna/severity saja) — tanpa `|shape:` (bentuk sidebar dari fw_meta).
 */
export function formatModuleIconField(classNames, tint) {
    return formatIconField(classNames, tint, 'plain');
}

/**
 * Hapus segment `|shape:…` dari nilai ikon tersimpan (legacy).
 */
export function stripIconFieldShape(raw) {
    const p = parseIconField(raw == null ? '' : String(raw));
    if (p.color) {
        return formatModuleIconField(p.classNames, p.color);
    }
    if (p.severity) {
        return formatModuleIconField(p.classNames, { severity: p.severity });
    }
    return formatModuleIconField(p.classNames, null);
}

export function formatIconField(classNames, tint, shape = 'plain') {
    const parts = [(classNames || '').trim()].filter(Boolean);

    if (tint != null && tint !== '') {
        if (typeof tint === 'object' && tint !== null && !Array.isArray(tint)) {
            const sk = String(tint.severity || '').toLowerCase();
            if (sk && ICON_SEVERITY_KEYS.includes(sk)) {
                parts.push(`sv:${sk}`);
            }
        } else {
            let hex = String(tint).trim();
            if (hex.startsWith('#')) {
                hex = hex.slice(1);
            }
            if (/^[0-9a-fA-F]{6}$/i.test(hex)) {
                parts.push(`#${hex.toLowerCase()}`);
            }
        }
    }

    const normalizedShape = normalizeIconShape(shape);
    if (normalizedShape !== 'plain') {
        parts.push(`shape:${normalizedShape}`);
    }

    return parts.join('|');
}
