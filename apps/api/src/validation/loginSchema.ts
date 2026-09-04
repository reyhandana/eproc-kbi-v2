import { z } from 'zod';

/** Schema Zod untuk kredensial login setelah merge payload (root atau `data`). */
const loginCredentialsSchema = z.object({
    username: z
        .string({ required_error: 'Username wajib diisi.' })
        .trim()
        .min(1, 'Username wajib diisi.')
        .max(128, 'Username maksimal 128 karakter.'),
    password: z
        .string({ required_error: 'Password wajib diisi.' })
        .min(1, 'Password wajib diisi.')
        .max(256, 'Password maksimal 256 karakter.'),
});

export type LoginCredentials = z.infer<typeof loginCredentialsSchema>;

/**
 * Validasi username/password login — selaras `extractLoginCredentials` + batas panjang.
 * @returns kredensial valid atau pesan ramah pengguna untuk ERR_VALIDATE_422.
 */
export function validateLoginCredentials(
    merged: Record<string, unknown>,
): { ok: true; data: LoginCredentials } | { ok: false; message: string } {
    const fromRoot = loginCredentialsSchema.safeParse({
        username: merged.username,
        password: merged.password,
    });
    if (fromRoot.success) {
        return { ok: true, data: fromRoot.data };
    }

    const rawData = merged.data;
    if (rawData !== null && typeof rawData === 'object' && !Array.isArray(rawData)) {
        const fromData = loginCredentialsSchema.safeParse({
            username: (rawData as Record<string, unknown>).username,
            password: (rawData as Record<string, unknown>).password,
        });
        if (fromData.success) {
            return { ok: true, data: fromData.data };
        }
    }

    if (typeof rawData === 'string' && rawData.trim() !== '') {
        try {
            const parsed = JSON.parse(rawData) as unknown;
            if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
                const fromJson = loginCredentialsSchema.safeParse({
                    username: (parsed as Record<string, unknown>).username,
                    password: (parsed as Record<string, unknown>).password,
                });
                if (fromJson.success) {
                    return { ok: true, data: fromJson.data };
                }
            }
        } catch {
            /* abaikan JSON invalid */
        }
    }

    const firstIssue = fromRoot.error.issues[0];
    return {
        ok: false,
        message: firstIssue?.message ?? 'Username dan password wajib diisi.',
    };
}
