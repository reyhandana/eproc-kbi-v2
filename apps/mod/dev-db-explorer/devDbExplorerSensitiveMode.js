/**
 * Tentukan mode transport action sensitif DB Explorer.
 * @returns {'encrypted'|'plain'|'error'}
 */
export function resolveDbExplorerSensitiveMode({ globalEncrypt, strictRequired, hasKey }) {
    if (globalEncrypt) {
        return 'encrypted';
    }
    if (strictRequired && !hasKey) {
        return 'error';
    }
    if (hasKey) {
        return 'encrypted';
    }

    return 'plain';
}
