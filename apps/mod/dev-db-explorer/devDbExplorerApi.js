import { hasEncryptKeyConfigured } from '@/utils/crypto';
import { resolveDbExplorerSensitiveMode } from '~modules/dev-db-explorer/devDbExplorerSensitiveMode.js';

export { resolveDbExplorerSensitiveMode };

/**
 * Panggil action sensitif DB Explorer — enkripsi hanya bila kunci tersedia
 * atau enkripsi global aktif; fallback plain + HTTPS bila tidak.
 */
export async function callDbExplorerSensitive({
    module,
    moduleSensitive,
    moduleId,
    option,
    action,
    data,
    meta,
}) {
    const mode = resolveDbExplorerSensitiveMode({
        globalEncrypt: import.meta.env.VITE_ENCRYPT === 'true',
        strictRequired: meta?.sensitive_encrypt_required === true,
        hasKey: hasEncryptKeyConfigured(),
    });

    if (mode === 'error') {
        throw new Error('Fitur membutuhkan konfigurasi enkripsi payload. Hubungi administrator.');
    }
    if (mode === 'encrypted') {
        return moduleSensitive(moduleId, option, action, data);
    }

    return module(moduleId, option, action, data);
}
