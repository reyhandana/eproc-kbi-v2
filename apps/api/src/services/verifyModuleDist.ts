import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveModulesDistRoot } from '../config/paths.js';
import { resolveRepoRoot } from './moduleLoader.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Modul wajib ada setelah build — acuan smoke test deploy. */
const REQUIRED_HANDLERS = ['dashboard'] as const;

/** Pastikan handler modul Node sudah di-compile sebelum API melayani request. */
export function verifyModuleDistAtStartup(): void {
    const norm = __dirname.replace(/\\/g, '/');
    const runningCompiledServer =
        norm.includes('/artifact/api/') ||
        norm.includes('/dist/server/');
    if (!runningCompiledServer) {
        return;
    }

    const repoRoot = resolveRepoRoot();
    const distRoot = resolveModulesDistRoot(repoRoot);

    if (!existsSync(distRoot)) {
        console.error(
            '[fw-integra-server] FATAL: artifact/mod tidak ditemukan.',
            'Jalankan dari akar repo: npm run server:build',
        );
        process.exit(1);
    }

    const built = readdirSync(distRoot, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name);

    if (built.length === 0) {
        console.error(
            '[fw-integra-server] FATAL: artifact/mod kosong.',
            'Jalankan dari akar repo: npm run server:build',
        );
        process.exit(1);
    }

    const missing = REQUIRED_HANDLERS.filter((id) => {
        const js = join(distRoot, id, `${id}.js`);
        return !existsSync(js);
    });

    if (missing.length > 0) {
        console.error(
            '[fw-integra-server] FATAL: handler modul belum ter-build:',
            missing.join(', '),
            '— npm run server:build',
        );
        process.exit(1);
    }

    console.error(
        `[fw-integra-server] module handlers OK (${built.length} modul di artifact/mod)`,
    );
}
