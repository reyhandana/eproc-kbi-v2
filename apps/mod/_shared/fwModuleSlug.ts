import { randomUUID } from 'node:crypto';

/** Generate slug opaque sekali pakai untuk baris fw_modules baru (32 hex). */
export function generateModuleSlug(): string {
    return randomUUID().replace(/-/g, '');
}
