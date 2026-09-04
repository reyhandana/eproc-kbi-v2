/**
 * Generate Tabler Icons CSS subset (woff2-only) + subset font glyph for FW-Integra.
 * Run: npm run assets:tabler
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import { tablerIcons } from '../apps/web/resources/js/data/icon-list.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

/** Ikon Tabler di DB / fallback di luar daftar picker. */
const EXTRA_ICONS = [
    'activity',
    'packages',
    'user-cog',
    'circle',
    'brand-chrome',
    'brand-edge',
    'brand-firefox',
    'brand-safari',
];

const tablerPkgCandidates = [
    join(root, 'apps/web/node_modules/@tabler/icons-webfont/dist'),
    join(root, 'node_modules/@tabler/icons-webfont/dist'),
];

const tablerDist = tablerPkgCandidates.find((p) => existsSync(join(p, 'tabler-icons.min.css')));
if (tablerDist === undefined) {
    console.error('[tabler-fw] @tabler/icons-webfont tidak ditemukan.');
    console.error('[tabler-fw] Pasang sementara lalu regenerate:');
    console.error('  npm install -D @tabler/icons-webfont@^3.44.0');
    console.error('  npm run assets:tabler');
    console.error('[tabler-fw] Runtime memakai subset commit: apps/web/resources/css/tabler-icons-fw.css');
    process.exit(1);
}

const srcCssPath = join(tablerDist, 'tabler-icons.min.css');
const srcWoff2Path = join(tablerDist, 'fonts/tabler-icons.woff2');
const outCssPath = join(root, 'apps/web/resources/css/tabler-icons-fw.css');
const outFontDir = join(root, 'apps/web/resources/fonts');
const outWoff2Path = join(outFontDir, 'tabler-icons.woff2');

/** Escape nama ikon untuk regex kelas CSS. */
function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Ambil aturan .ti-{name}:before dari CSS sumber Tabler. */
function extractIconRule(css, name) {
    const re = new RegExp(`\\.ti-${escapeRegExp(name)}:before\\{content:"\\\\([0-9a-f]+)"\\}`, 'i');
    const match = css.match(re);
    if (!match) return null;
    return { name, hex: match[1], rule: `.ti-${name}:before{content:"\\${match[1]}"}` };
}

const css = readFileSync(srcCssPath, 'utf8');
const iconNames = [...new Set([...tablerIcons, ...EXTRA_ICONS])].sort();

const extracted = [];
const missing = [];

for (const name of iconNames) {
    const item = extractIconRule(css, name);
    if (item) extracted.push(item);
    else missing.push(name);
}

if (missing.length) {
    console.warn('[tabler-fw] Ikon tidak ditemukan di paket Tabler:', missing.join(', '));
}

/** Karakter PUA untuk subset font — semua glyph ikon terkurasi. */
const subsetText = extracted.map(({ hex }) => String.fromCodePoint(parseInt(hex, 16))).join('');

const fullFont = readFileSync(srcWoff2Path);
const subsetBuffer = await subsetFont(fullFont, subsetText, { targetFormat: 'woff2' });

mkdirSync(outFontDir, { recursive: true });
writeFileSync(outWoff2Path, subsetBuffer);

const outCss = `/**
 * Tabler Icons — subset FW-Integra (woff2-only, ${extracted.length} ikon).
 * Regenerate: npm run assets:tabler
 */
@font-face {
  font-family: "tabler-icons";
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url("../fonts/tabler-icons.woff2") format("woff2");
}

.ti {
  font-family: "tabler-icons" !important;
  speak: none;
  font-style: normal;
  font-weight: normal;
  font-variant: normal;
  text-transform: none;
  line-height: 1;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

${extracted.map(({ rule }) => rule).join('\n')}
`;

writeFileSync(outCssPath, outCss, 'utf8');

const cssKb = (Buffer.byteLength(outCss, 'utf8') / 1024).toFixed(1);
const fontKb = (subsetBuffer.length / 1024).toFixed(1);
console.log(`[tabler-fw] ${extracted.length} ikon → ${outCssPath} (${cssKb} KB)`);
console.log(`[tabler-fw] font subset → ${outWoff2Path} (${fontKb} KB, was ${(fullFont.length / 1024).toFixed(1)} KB)`);
