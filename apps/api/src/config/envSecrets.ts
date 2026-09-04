/** Pola nilai secret contoh/placeholder yang tidak boleh dipakai di production (A13g). */
const PLACEHOLDER_SECRET_PATTERNS: RegExp[] = [
    /^change-me/i,
    /ganti-dengan-secret/i,
    /your[-_]?secret/i,
    /placeholder/i,
    /^example[-_]/i,
    /^fw-integra-dev-/i,
    /^test[-_]?secret/i,
];

/** True bila string mirip secret contoh dari .env.example. */
export function isPlaceholderSecret(value: string): boolean {
    const v = value.trim();
    if (v === '') {
        return true;
    }

    return PLACEHOLDER_SECRET_PATTERNS.some((re) => re.test(v));
}

/**
 * Tolak FW_JWT_SECRET placeholder di production; peringatkan di development (A13g).
 */
export function assertJwtSecretNotPlaceholder(secret: string, nodeEnv: string): void {
    if (nodeEnv === 'production') {
        if (isPlaceholderSecret(secret)) {
            throw new Error(
                'FW_JWT_SECRET masih nilai contoh/placeholder. Set secret acak minimal 32 karakter sebelum production.',
            );
        }

        return;
    }

    if (isPlaceholderSecret(secret)) {
        console.warn(
            '[fw] FW_JWT_SECRET masih placeholder — ganti secret acak sebelum deploy production.',
        );
    }
}
