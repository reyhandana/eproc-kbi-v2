/**
 * Ambil username/password dari body login setelah merge payload:
 * - Tanpa enkripsi: Vue mengirim `{ username, password }` di root (lihat `auth.js`).
 * - Beberapa klien / contoh cURL memakai `{ data: { username, password } }` seperti dispatcher.
 */
export function extractLoginCredentials(merged: Record<string, unknown>): { username: string; password: string } {
    const fromRoot = (m: Record<string, unknown>): { u: string; p: string } => {
        const u = m.username;
        const p = m.password;

        return {
            u: typeof u === 'string' ? u.trim() : '',
            p: typeof p === 'string' ? p : '',
        };
    };

    const a = fromRoot(merged);
    if (a.u !== '' && a.p !== '') {
        return { username: a.u, password: a.p };
    }

    const rawData = merged.data;
    if (rawData !== null && typeof rawData === 'object' && !Array.isArray(rawData)) {
        const b = fromRoot(rawData as Record<string, unknown>);
        if (b.u !== '' && b.p !== '') {
            return { username: b.u, password: b.p };
        }
    }

    if (typeof rawData === 'string' && rawData.trim() !== '') {
        try {
            const parsed = JSON.parse(rawData) as unknown;
            if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
                const b = fromRoot(parsed as Record<string, unknown>);
                if (b.u !== '' && b.p !== '') {
                    return { username: b.u, password: b.p };
                }
            }
        } catch {
            /* abaikan */
        }
    }

    return { username: '', password: '' };
}
