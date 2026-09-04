import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Entry Vite 7+ (index.html di root proyek). */
export const SPA_MANIFEST_ENTRY = 'index.html';

type ManifestChunk = {
    file?: string;
    src?: string;
    isEntry?: boolean;
    css?: string[];
    imports?: string[];
};

export type ManifestJson = Record<string, ManifestChunk>;

/**
 * Kumpulkan semua file CSS dari entry manifest + rantai `imports` (vendor-vue, toastify, colorpicker, …).
 */
export function collectEntryStylesheets(manifest: ManifestJson, entryKey = SPA_MANIFEST_ENTRY): string[] {
    const entry = manifest[entryKey];
    if (entry?.file === undefined || entry.file === '') {
        throw new Error(`Manifest tidak memiliki entry "${entryKey}" atau field file kosong.`);
    }

    const hrefs: string[] = [];
    const seenChunks = new Set<string>();

    const visit = (key: string | undefined): void => {
        if (key === undefined || key === '' || seenChunks.has(key)) {
            return;
        }
        seenChunks.add(key);

        const chunk = manifest[key];
        if (chunk === undefined) {
            return;
        }

        for (const cssFile of chunk.css ?? []) {
            if (cssFile !== '' && !hrefs.includes(cssFile)) {
                hrefs.push(cssFile);
            }
        }

        for (const imported of chunk.imports ?? []) {
            visit(imported);
        }
    };

    visit(entryKey);

    return hrefs;
}

/**
 * Baca `manifest.json` — Vite 7: `.vite/manifest.json`; fallback: `manifest.json` di folder `build/`.
 */
export function readManifest(spaBuildRoot: string): ManifestJson {
    const vite7Path = path.join(spaBuildRoot, '.vite', 'manifest.json');
    const legacyPath = path.join(spaBuildRoot, 'manifest.json');
    const manifestPath = existsSync(vite7Path) ? vite7Path : legacyPath;
    const raw = readFileSync(manifestPath, 'utf8');

    return JSON.parse(raw) as ManifestJson;
}

/**
 * Bangun dokumen HTML untuk SPA: entry `index.html` dari manifest Vite + CSS dari chunk entry.
 * @param spaBase - Prefix base URL subdirectory (mis. '/itgfw-nodejs'). Kosong = root ('/').
 */
export function buildSpaIndexHtml(manifest: ManifestJson, appName: string, spaBase = ''): string {
    const entry = manifest[SPA_MANIFEST_ENTRY];
    if (entry?.file === undefined || entry.file === '') {
        throw new Error(`Manifest tidak memiliki entry "${SPA_MANIFEST_ENTRY}" atau field file kosong.`);
    }

    /** Normalkan base: hapus trailing slash, pastikan diawali '/' atau kosong. */
    const base = spaBase.replace(/\/+$/, '');

    const stylesheetFiles = collectEntryStylesheets(manifest);
    const hrefs: string[] = [];
    const pushHref = (rel: string): void => {
        const h = base === '' ? `/${rel.replace(/^\//, '')}` : `${base}/${rel.replace(/^\//, '')}`;
        if (!hrefs.includes(h)) {
            hrefs.push(h);
        }
    };

    for (const cssFile of stylesheetFiles) {
        pushHref(cssFile);
    }

    const scriptRel = entry.file.replace(/^\//, '');
    const scriptSrc = base === '' ? `/${scriptRel}` : `${base}/${scriptRel}`;

    const linkTags = hrefs.map((h) => `        <link rel="stylesheet" href="${escapeHtml(h)}" />`).join('\n');

    return `<!DOCTYPE html>
<html lang="id">
    <head>
        <script>
            (function(){
                try {
                    var s = localStorage.getItem('theme');
                    if (s) {
                        var d = JSON.parse(s);
                        if (d && d.mode) {
                            document.documentElement.setAttribute('data-theme', d.mode);
                            document.documentElement.setAttribute('data-bs-theme', d.mode);
                            if (d.mode === 'dark') {
                                document.documentElement.classList.add('p-dark');
                            } else {
                                document.documentElement.classList.remove('p-dark');
                            }
                        }
                    }
                } catch (_) {}
            })();
        </script>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${escapeHtml(appName)}</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link id="fw-google-font-stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap" rel="stylesheet" crossorigin="anonymous" referrerpolicy="no-referrer">
${linkTags}
        <script type="module" src="${escapeHtml(scriptSrc)}"></script>
    </head>
    <body>
        <div id="app"></div>
    </body>
</html>
`;
}

function escapeHtml(s: string): string {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
