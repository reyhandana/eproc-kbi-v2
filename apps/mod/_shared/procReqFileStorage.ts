import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { resolvePublicDiskRoot } from './appDataPaths.js';
import { validateRequestUpload } from './requestFileStorage.js';

/** Validasi berkas dokumen ProcReq (selaras PR). */
export function validateProcReqUpload(fileName: unknown, buffer: unknown) {
    return validateRequestUpload(fileName, buffer);
}

/** Simpan berkas ke `proc-req/{procReqId}/…`; URL `/storage/…`. */
export async function saveProcReqFile(procReqId: string, ext: string, buffer: Buffer): Promise<string> {
    const relDir = `proc-req/${procReqId}`;
    const absDir = join(resolvePublicDiskRoot(), relDir);
    await mkdir(absDir, { recursive: true });
    const stored = `dokumen_${String(Date.now())}_${randomBytes(8).toString('hex')}.${ext}`;
    await writeFile(join(absDir, stored), buffer);
    return `/storage/${relDir}/${stored}`;
}
