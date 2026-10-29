import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { viteFwVirtualModule } from './resources/js/plugins/viteFwVirtualModule.js';
import { viteObfuscateModulePaths } from './resources/js/plugins/viteObfuscateModulePaths.js';
import { viteVueLegacyFilters } from './resources/js/plugins/viteVueLegacyFilters.js';

/** Akar monorepo (dua level di atas apps/web/). */
const repoRoot = path.resolve(__dirname, '..', '..');

/** SHA-256 hex 32 karakter — nama file tanpa petunjuk modul/font/chunk. */
function hash32Hex(seed) {
    return createHash('sha256').update(String(seed)).digest('hex').slice(0, 32);
}

/** Nama output chunk JS dari hash konten Rollup + id modul (unik, tanpa leak nama file). */
function hash32ChunkName(chunkInfo) {
    const moduleKey = chunkInfo.moduleIds?.join('\0') ?? chunkInfo.facadeModuleId ?? chunkInfo.name ?? '';
    return `assets/${hash32Hex(`${chunkInfo.hash ?? ''}\0${moduleKey}`)}.js`;
}

/** Nama output aset statis (CSS/font/gambar) dari konten atau nama internal Rollup. */
function hash32AssetFileName(assetInfo) {
    const nameHint = assetInfo.names?.[0] ?? assetInfo.name ?? 'asset';
    const ext = path.extname(nameHint) || '';
    let seed = nameHint;
    if (assetInfo.source !== undefined && assetInfo.source !== null) {
        seed =
            typeof assetInfo.source === 'string'
                ? assetInfo.source
                : Buffer.from(assetInfo.source).toString('binary');
    }
    return `assets/${hash32Hex(seed)}${ext}`;
}

/** HTML minimal untuk mengganti landingpage.html sensitif di artefak production. */
const LANDINGPAGE_PROD_STUB = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Dokumentasi teknis</title>
</head>
<body>
  <p>Konten dokumentasi teknis hanya tersedia di lingkungan development.</p>
</body>
</html>
`;

/** Ganti aset statis sensitif & hapus source map di artefak production. */
function replaceDevOnlyStaticDocs(mode) {
    return {
        name: 'fw-replace-dev-only-static-docs',
        apply: 'build',
        closeBundle() {
            if (mode !== 'production') {
                return;
            }
            const outDir = path.resolve(repoRoot, 'artifact', 'web');
            const landingPath = path.join(outDir, 'landingpage.html');
            if (fs.existsSync(landingPath)) {
                fs.writeFileSync(landingPath, LANDINGPAGE_PROD_STUB, 'utf8');
            }
            /** Hapus *.map jika ada — cegah leak path/source via DevTools. */
            const stack = [outDir];
            while (stack.length > 0) {
                const dir = stack.pop();
                for (const name of fs.readdirSync(dir)) {
                    const abs = path.join(dir, name);
                    const stat = fs.statSync(abs);
                    if (stat.isDirectory()) {
                        stack.push(abs);
                        continue;
                    }
                    if (name.endsWith('.map')) {
                        fs.unlinkSync(abs);
                    }
                }
            }
        },
    };
}

/** Parse daftar env dipisah koma (trim, buang entri kosong). */
function parseCsvEnv(value) {
    if (!value || typeof value !== 'string') {
        return [];
    }
    return value.split(',').map((s) => s.trim()).filter(Boolean);
}

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, repoRoot, '');
    /** `USE_PUBLIC_PAGE` boleh di .env root atau apps/api/.env. Root menang bila keduanya terisi. */
    const apiEnv = loadEnv(mode, path.resolve(repoRoot, 'apps/api'), '');
    const usePublicPage = (env.USE_PUBLIC_PAGE ?? apiEnv.USE_PUBLIC_PAGE ?? 'false').trim();
    const fwApiProxyTarget =
        env.FW_API_PROXY_TARGET?.trim() ||
        `http://${env.FW_SERVER_HOST?.trim() || '127.0.0.1'}:${env.FW_SERVER_PORT?.trim() || '3010'}`;
    /** Bind dev server — override lewat VITE_DEV_HOST di .env root (mis. 0.0.0.0 untuk LAN). */
    const devHost = env.VITE_DEV_HOST?.trim() || '127.0.0.1';
    /** Hostname/IP diizinkan Vite — default localhost; tambahan lewat VITE_DEV_ALLOWED_HOSTS (CSV). */
    const allowedHosts = Array.from(new Set(['127.0.0.1', ...parseCsvEnv(env.VITE_DEV_ALLOWED_HOSTS)]));
    let hmrHost = 'localhost';
    try {
        hmrHost = new URL(env.APP_URL ?? 'http://localhost').hostname;
    } catch {
        // tetap localhost
    }

    return {
        /**
         * Base URL aplikasi — set VITE_BASE_URL=/itgfw-nodejs/ di .env untuk subdirectory deployment.
         * Default '/' untuk akses root (dev & root deployment).
         */
        base: env.VITE_BASE_URL || '/',
        /** Root proyek Vite = folder apps/web/ (index.html + resources/ di sini). */
        root: __dirname,
        /**
         * Muat `.env` dari akar monorepo (bukan apps/web/) agar VITE_* di root
         * terpapar ke import.meta.env — selaras loadEnv(..., repoRoot) di atas.
         */
        envDir: repoRoot,
        define: {
            'import.meta.env.USE_PUBLIC_PAGE': JSON.stringify(usePublicPage),
        },
        /** Aset statis dev — `publicDir` terpisah dari `outDir` artifact/web. */
        publicDir: path.resolve(__dirname, 'static'),
        plugins: [
            viteVueLegacyFilters(),
            viteFwVirtualModule(repoRoot, mode),
            vue(),
            tailwindcss(),
            viteObfuscateModulePaths(mode, repoRoot),
            replaceDevOnlyStaticDocs(mode),
        ],
        resolve: {
            alias: {
                /**
                 * Build Vue berisi compiler. Penampil berkas (`document-viewer`)
                 * memakai template string, yang tidak jalan pada runtime-only.
                 */
                vue: path.resolve(repoRoot, 'node_modules/vue/dist/vue.esm-bundler.js'),
                '@': path.resolve(__dirname, 'resources/js'),
                '~modules': path.resolve(repoRoot, 'apps', 'mod'),
                '@doc-teknis-content':
                    mode === 'production'
                        ? path.resolve(repoRoot, 'apps/mod/doc-teknis/doc-teknis-prod.vue')
                        : path.resolve(repoRoot, 'apps/dev-only/doc-teknis/doc-teknis-dev.vue'),
            },
        },
        /**
         * Modul domain (`modules/*.vue`) dimuat dynamic — tanpa ini Vite menemukan dep baru
         * (quill, primevue/autocomplete, …) saat modul pertama dibuka → full page reload (flicker).
         */
        optimizeDeps: {
            entries: [
                path.resolve(__dirname, 'index.html'),
                path.resolve(repoRoot, 'apps/mod/**/*.vue'),
            ],
            exclude: ['dual-vue-document-viewer'],
            include: [
                'quill',
                'ckeditor5',
                '@ckeditor/ckeditor5-vue',
                'vue-codemirror6',
                '@codemirror/lang-json',
                'primevue/autocomplete',
                'primevue/tree',
                'primevue/fileupload',
                'primevue/menu',
                'primevue/editor',
                'primevue/chip',
                'primevue/badge',
                'primevue/scrollpanel',
                'primevue/splitter',
                'primevue/splitterpanel',
                '@vue-flow/core',
                '@vue-flow/background',
                '@vue-flow/controls',
                // FullCalendar v5 — pastikan core/vdom ikut prebundle agar plugin tidak error di Vite.
                '@fullcalendar/core',
                '@fullcalendar/core/vdom',
                '@fullcalendar/daygrid',
                '@fullcalendar/timegrid',
                '@fullcalendar/list',
                '@fullcalendar/interaction',
            ],
        },
        build: {
            outDir: path.resolve(repoRoot, 'artifact', 'web'),
            emptyOutDir: true,
            /** Production artifact — jangan emit .map (path/source tidak boleh terpublish). */
            sourcemap: false,
            manifest: true,
            chunkSizeWarningLimit: 1200,
            rollupOptions: {
                input: path.resolve(__dirname, 'index.html'),
                output: {
                    sourcemap: false,
                    entryFileNames: (chunkInfo) => hash32ChunkName(chunkInfo),
                    chunkFileNames: (chunkInfo) => hash32ChunkName(chunkInfo),
                    assetFileNames: (assetInfo) => hash32AssetFileName(assetInfo),
                    manualChunks(id) {
                        if (
                            id.includes('node_modules/vue') ||
                            id.includes('node_modules/@vue') ||
                            id.includes('node_modules/vue-router') ||
                            id.includes('node_modules/pinia') ||
                            id.includes('node_modules/primevue') ||
                            id.includes('node_modules/@primeuix')
                        ) {
                            return 'vendor-vue';
                        }

                        if (
                            id.includes('node_modules/primeflex') ||
                            id.includes('node_modules/primeicons')
                        ) {
                            return 'vendor-prime-extras';
                        }

                        if (id.includes('node_modules/axios')) {
                            return 'vendor-axios';
                        }

                        if (id.includes('node_modules/quill')) {
                            return 'vendor-quill';
                        }

                        if (
                            id.includes('node_modules/codemirror') ||
                            id.includes('node_modules/@codemirror') ||
                            id.includes('node_modules/vue-codemirror6')
                        ) {
                            return 'vendor-codemirror';
                        }
                    },
                },
            },
        },
        server: {
            host: devHost,
            allowedHosts,
            hmr: {
                host: hmrHost,
            },
            proxy: {
                '/api': {
                    target: fwApiProxyTarget,
                    changeOrigin: true,
                    /** Wajib untuk FW_REALTIME_WS — upgrade WebSocket ke Fastify dev. */
                    ws: true,
                },
                /** Avatar & statis publik (GET /storage/* dari Fastify) — selaras field fw_users.avatar */
                '/storage': {
                    target: fwApiProxyTarget,
                    changeOrigin: true,
                },
            },
        },
    };
});
