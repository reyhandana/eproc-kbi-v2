/**
 * Origin publik untuk URL modul (pratinjau berkas, dll.).
 * Kosong → caller memakai path relatif `/api/...` (same-origin).
 */
export function resolveModulePublicBaseUrl(input?: {
    requestPublicBaseUrl?: string | null;
    configuredPublicBaseUrl?: string | null;
}): string {
    const fromRequest = String(input?.requestPublicBaseUrl ?? '').trim().replace(/\/+$/, '');
    if (fromRequest) {
        return fromRequest;
    }

    const fromConfig = String(
        input?.configuredPublicBaseUrl ?? process.env.FW_PUBLIC_BASE_URL ?? '',
    )
        .trim()
        .replace(/\/+$/, '');
    if (fromConfig) {
        return fromConfig;
    }

    return '';
}
