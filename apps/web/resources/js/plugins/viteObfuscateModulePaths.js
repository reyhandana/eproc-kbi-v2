import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Path relatif modul Vue yang tersisa di chunk (sub-komponen, import statis). */
const VUE_PATH_RE = /(?:\.\.\/)+mod\/[^"'\\]+?\.vue/g;

/** Normalisasi depth `../../` → `../` agar token konsisten antar-chunk. */
function normalizeVuePath(match) {
    return match.replace(/^(?:\.\.\/)+/, '../');
}

/** Token opaque untuk mengganti path `.vue` di artefak production. */
function hashToken(normalized) {
    return `#${createHash('sha256').update(normalized).digest('hex').slice(0, 16)}`;
}

/**
 * Plugin Vite (production): ganti string path `../mod/.../*.vue` di JS + manifest server-only.
 * @param {string} mode — mode Vite (`production` / `development`).
 * @param {string} repoRoot — akar monorepo (folder `artifact/web/`).
 */
export function viteObfuscateModulePaths(mode, repoRoot) {
    /** Peta path normal → token (shared antar chunk & manifest). */
    const tokenByPath = new Map();

    /** Resolve atau buat token untuk satu path `.vue`. */
    function replacePath(match) {
        const normalized = normalizeVuePath(match);
        if (!tokenByPath.has(normalized)) {
            tokenByPath.set(normalized, hashToken(normalized));
        }
        return tokenByPath.get(normalized);
    }

    /** Ganti semua path `.vue` modul dalam string sumber. */
    function scrubString(source) {
        return source.replace(VUE_PATH_RE, replacePath);
    }

    return {
        name: 'fw-obfuscate-module-paths',
        apply: 'build',
        generateBundle(_options, bundle) {
            if (mode !== 'production') {
                return;
            }

            for (const artifact of Object.values(bundle)) {
                if (typeof artifact.source !== 'string') {
                    continue;
                }
                if (
                    artifact.type !== 'chunk' &&
                    !(artifact.type === 'asset' && artifact.fileName.endsWith('.json'))
                ) {
                    continue;
                }

                const next = scrubString(artifact.source);
                if (next !== artifact.source) {
                    artifact.source = next;
                }
            }
        },
        closeBundle() {
            if (mode !== 'production') {
                return;
            }

            const manifestPath = path.resolve(repoRoot, 'artifact', 'web', '.vite', 'manifest.json');
            if (!fs.existsSync(manifestPath)) {
                return;
            }

            const raw = fs.readFileSync(manifestPath, 'utf8');
            const next = scrubString(raw);
            if (next !== raw) {
                fs.writeFileSync(manifestPath, next, 'utf8');
            }
        },
    };
}
