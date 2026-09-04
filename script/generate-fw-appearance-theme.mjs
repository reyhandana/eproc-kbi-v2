/**
 * Hasilkan resources/css/fw-appearance-theme.css dari palet Tailwind (fwTwColorPalette.json).
 * Sidebar tidak lagi di-theme lewat token Tailwind — pakai hex/gradasi di Konfigurasi Tampilan.
 * Jalankan: node script/generate-fw-appearance-theme.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const palettePath = join(__dirname, '..', 'modules', '_node', 'fwTwColorPalette.json');
const palette = JSON.parse(readFileSync(palettePath, 'utf8'));

/** @type {string[]} */
const tokens = [...palette.extras];
for (const family of palette.families) {
    for (const shade of palette.shades) {
        tokens.push(`${family}-${shade}`);
    }
}

const lines = [
    '/* Auto-generated — jangan edit manual. Jalankan: node script/generate-fw-appearance-theme.mjs */',
    `/* ${tokens.length} token — area utama (bukan sidebar) */`,
    '',
];

for (const t of tokens) {
    lines.push(`html[data-fw-tw-surface-muted="${t}"] .fw-main.fw-main-themed { @apply bg-${t}; }`);
    lines.push(`html[data-fw-tw-text="${t}"] .fw-main.fw-main-themed { @apply text-${t}; }`);
}

lines.push('');
lines.push('/* Pratinjau swatch modul konfigurasi-tampilan */');
for (const t of tokens) {
    lines.push(`[data-fw-tw-swatch="${t}"] { @apply bg-${t}; }`);
}

const out = join(__dirname, '..', 'resources', 'css', 'fw-appearance-theme.css');
writeFileSync(out, `${lines.join('\n')}\n`, 'utf8');
console.log(`Wrote ${out} (${tokens.length} tokens)`);
