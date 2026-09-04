/**
 * Keluarga ikon FW-Integra (PrimeIcons, Tabler; legacy Font Awesome → Tabler).
 * SSOT normalisasi kelas untuk menu, tab, AppMenuIcon, AppIconPicker.
 */

/** @typedef {'prime'|'fontawesome'|'tabler'|'unknown'} FwIconFamily */

/** Map nama Font Awesome → Tabler (legacy `fw_modules.icon` / import lama). */
const FA_NAME_TO_TABLER = {
    home: 'home',
    user: 'user',
    users: 'users',
    cog: 'settings',
    gear: 'settings',
    gears: 'settings',
    calendar: 'calendar',
    folder: 'folder',
    'folder-open': 'folder-open',
    file: 'file',
    'file-o': 'file',
    'file-alt': 'file-text',
    'file-text-o': 'file-text',
    plus: 'plus',
    minus: 'minus',
    check: 'check',
    times: 'x',
    trash: 'trash',
    pencil: 'pencil',
    copy: 'copy',
    refresh: 'refresh',
    database: 'database',
    server: 'server',
    code: 'code',
    wrench: 'tool',
    envelope: 'mail',
    inbox: 'inbox',
    bell: 'bell',
    search: 'search',
    list: 'list',
    bars: 'menu-2',
    globe: 'world',
    map: 'map',
    'map-marker': 'map-pin',
    phone: 'phone',
    print: 'printer',
    download: 'download',
    upload: 'upload',
    save: 'device-floppy',
    clock: 'clock',
    'clock-o': 'clock',
    history: 'history',
    spinner: 'loader-2',
    eye: 'eye',
    'eye-slash': 'eye-off',
    lock: 'lock',
    unlock: 'lock-open',
    key: 'key',
    shield: 'shield',
    'info-circle': 'info-circle',
    'question-circle': 'help',
    'exclamation-triangle': 'alert-triangle',
    'check-circle': 'circle-check',
    'times-circle': 'circle-x',
    ban: 'ban',
    heart: 'heart',
    star: 'star',
    bookmark: 'bookmark',
    tag: 'tag',
    tags: 'tags',
    comment: 'message',
    comments: 'messages',
    cloud: 'cloud',
    image: 'photo',
    camera: 'camera',
    video: 'video',
    'video-camera': 'video',
    'bar-chart': 'chart-bar',
    'line-chart': 'chart-line',
    'pie-chart': 'chart-pie',
    'shopping-cart': 'shopping-cart',
    'credit-card': 'credit-card',
    building: 'building',
    briefcase: 'briefcase',
    car: 'car',
    truck: 'truck',
    cube: 'package',
    cubes: 'packages',
    gift: 'gift',
    desktop: 'device-desktop',
    mobile: 'device-mobile',
    tablet: 'device-tablet',
    wifi: 'wifi',
    bolt: 'bolt',
    sun: 'sun',
    'sun-o': 'sun',
    moon: 'moon',
    'moon-o': 'moon',
    book: 'book',
    flag: 'flag',
    play: 'player-play',
    pause: 'player-pause',
    stop: 'player-stop',
    forward: 'player-skip-forward',
    backward: 'player-skip-back',
    reply: 'arrow-back-up',
    send: 'send',
    clipboard: 'clipboard',
    dashboard: 'layout-dashboard',
    tachometer: 'gauge',
    sitemap: 'sitemap',
    'user-plus': 'user-plus',
    'user-minus': 'user-minus',
    'user-secret': 'user',
    'sign-in': 'login',
    'sign-out': 'logout',
    'power-off': 'power',
    qrcode: 'qrcode',
    barcode: 'barcode',
    hashtag: 'hash',
    circle: 'circle',
    'circle-o': 'circle',
    random: 'arrows-shuffle',
    group: 'users',
    magic: 'wand',
    'chart-line': 'chart-line',
    'object-group': 'layout-grid',
    university: 'school',
    'graduation-cap': 'school',
    trophy: 'trophy',
    'lightbulb-o': 'bulb',
    'lightbulb': 'bulb',
    chrome: 'brand-chrome',
    edge: 'brand-edge',
    firefox: 'brand-firefox',
    safari: 'brand-safari',
};

/**
 * Deteksi keluarga dari string kelas ikon (tanpa segment warna/shape).
 *
 * @param {string} classNames
 * @returns {FwIconFamily}
 */
export function detectIconFamily(classNames) {
    const s = String(classNames || '').trim();
    if (!s) {
        return 'unknown';
    }
    if (/^(fas|far|fab|fal|fad)\s/i.test(s) || /\bfa[srb]?\s+fa-|\bfa-\w+/i.test(s)) {
        return 'fontawesome';
    }
    if (/\bti[\s-]/i.test(s) || s.startsWith('ti-')) {
        return 'tabler';
    }
    if (/\bpi[\s-]/i.test(s) || s.startsWith('pi-')) {
        return 'prime';
    }
    return 'unknown';
}

/**
 * Normalisasi kelas ikon modul/menu (kelas saja, tanpa `|warna`).
 *
 * @param {string} raw
 * @returns {string}
 */
export function normalizeIconClasses(raw) {
    const s = String(raw || '').trim();
    if (!s) {
        return '';
    }
    if (s.startsWith('pi-') && !s.startsWith('pi ')) {
        return `pi ${s}`;
    }
    if (s.startsWith('ti-') && !s.startsWith('ti ')) {
        return `ti ${s}`;
    }
    return s;
}

/**
 * Kelas Tabler Icons webfont: `ti ti-{name}`.
 *
 * @param {string} name — nama ikon tanpa prefiks (mis. `home`, `mail`)
 * @returns {string}
 */
export function getTablerIconClass(name) {
    const n = String(name || '')
        .trim()
        .replace(/^ti-/, '')
        .replace(/^ti\s+/, '');
    return n ? `ti ti-${n}` : 'ti ti-circle';
}

/**
 * Konversi kelas Font Awesome legacy → Tabler (webfont subset).
 *
 * @param {string} classNames
 * @returns {string}
 */
export function mapLegacyFontAwesomeToTabler(classNames) {
    const s = String(classNames || '').trim();
    const match =
        s.match(/\bfa[srb]?\s+fa-([\w-]+)/i) ||
        s.match(/\bfa-([\w-]+)/i) ||
        s.match(/\bfa\s+fa-([\w-]+)/i);
    const faName = match?.[1]?.toLowerCase();
    if (!faName) {
        return getTablerIconClass('circle');
    }
    const tablerName = FA_NAME_TO_TABLER[faName] ?? faName;
    return getTablerIconClass(tablerName);
}

/**
 * Normalisasi ikon untuk sidebar/tab: PrimeIcons dapat `pi-fw`; FA legacy → Tabler.
 *
 * @param {string} icon — kelas penuh
 * @returns {string}
 */
export function normalizeMenuIcon(icon) {
    const normalized = normalizeIconClasses(icon);
    if (!normalized) {
        return 'pi pi-fw pi-folder';
    }
    const family = detectIconFamily(normalized);
    if (family === 'fontawesome') {
        return mapLegacyFontAwesomeToTabler(normalized);
    }
    if (family === 'tabler') {
        return normalized;
    }
    if (family === 'prime') {
        return normalized.includes('pi-fw') ? normalized : normalized.replace('pi ', 'pi pi-fw ');
    }
    return normalized;
}
