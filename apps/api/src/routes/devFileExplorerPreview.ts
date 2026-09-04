import { createReadStream, existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { resolveRepoRoot } from '../services/moduleLoader.js';
import { sharedModuleCandidates } from '../config/paths.js';

type ExplorerFsModule = {
    getSignedUrlSecret: () => Buffer;
    verifyPreviewQuery: (root: string, p: string, expires: string, signature: string, secret: Buffer) => boolean;
    decodeSubpathFromQuery: (p: string) => string;
    resolveFilePathForSignedPreview: (rootIndex: number, subpath: string) => string;
    isStreamableMediaPath: (absolutePath: string) => boolean;
    streamableMediaMeta: (ext: string) => { mime: string; media: string } | null;
};

async function loadExplorerFs(): Promise<ExplorerFsModule> {
    const root = resolveRepoRoot();
    const candidates = sharedModuleCandidates(root, 'devFileExplorerFs');
    const filePath = candidates.find((p) => existsSync(p));
    if (filePath === undefined) {
        throw new Error('devFileExplorerFs modul tidak ditemukan — jalankan npm run server:build');
    }

    return (await import(pathToFileURL(filePath).href)) as ExplorerFsModule;
}

/**
 * Pratinjau media File Explorer — GET + URL bertanda tangan (tanpa Bearer).
 */
export async function registerDevFileExplorerPreviewRoutes(app: FastifyInstance): Promise<void> {
    app.get('/dev-file-explorer/preview', async (req, reply) => {
        const q = req.query as Record<string, string | undefined>;
        const root = String(q.root ?? '');
        const p = String(q.p ?? '');
        const expires = String(q.expires ?? '');
        const signature = String(q.signature ?? '');

        if (signature === '' || expires === '') {
            await reply.code(403).send('Forbidden');

            return;
        }

        const fs = await loadExplorerFs();
        const secret = fs.getSignedUrlSecret();
        if (!fs.verifyPreviewQuery(root, p, expires, signature, secret)) {
            await reply.code(403).send('Forbidden');

            return;
        }

        const expSec = Number.parseInt(expires, 10);
        if (!Number.isFinite(expSec) || Math.floor(Date.now() / 1000) > expSec) {
            await reply.code(403).send('Forbidden');

            return;
        }

        const rootIndex = Number.parseInt(root, 10);
        if (!Number.isFinite(rootIndex)) {
            await reply.code(404).send('Not Found');

            return;
        }

        let subpath: string;
        try {
            subpath = fs.decodeSubpathFromQuery(p);
        } catch {
            await reply.code(404).send('Not Found');

            return;
        }

        let absolutePath: string;
        try {
            absolutePath = fs.resolveFilePathForSignedPreview(rootIndex, subpath);
        } catch {
            await reply.code(404).send('Not Found');

            return;
        }

        if (!fs.isStreamableMediaPath(absolutePath)) {
            await reply.code(404).send('Not Found');

            return;
        }

        const ext = extname(absolutePath).slice(1).toLowerCase();
        const meta = fs.streamableMediaMeta(ext);
        if (meta === null) {
            await reply.code(404).send('Not Found');

            return;
        }

        void reply.header('Content-Type', meta.mime);
        return reply.send(createReadStream(absolutePath));
    });
}
