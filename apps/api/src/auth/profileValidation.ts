/**
 * Validasi body `PUT /api/auth/profile`.
 */

const EMAIL_RE =
    /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

export type ProfilePatch = {
    nama?: string;
    email?: string | null;
    no_hp?: string | null;
    nik?: string | null;
    avatar?: string | null;
    param01?: string | null;
    param02?: string | null;
    param03?: string | null;
    param04?: string | null;
    param05?: string | null;
    param06?: string | null;
    param07?: string | null;
    param08?: string | null;
    param09?: string | null;
    param10?: string | null;
    meta?: string | Record<string, unknown> | null;
    password?: string;
    current_password?: string;
};

function maxString(
    v: unknown,
    max: number,
    label: string,
): { ok: true; value: string } | { ok: false; message: string } {
    if (v === undefined) {
        return { ok: true, value: '' };
    }
    if (v === null) {
        return { ok: true, value: '' };
    }
    if (typeof v !== 'string') {
        return { ok: false, message: `${label} harus berupa teks.` };
    }
    if (v.length > max) {
        return { ok: false, message: `${label} maksimal ${max} karakter.` };
    }

    return { ok: true, value: v };
}

function optionalNullableString(
    v: unknown,
    max: number,
    label: string,
): { ok: true; value: string | null | undefined } | { ok: false; message: string } {
    if (v === undefined) {
        return { ok: true, value: undefined };
    }
    if (v === null) {
        return { ok: true, value: null };
    }
    if (typeof v !== 'string') {
        return { ok: false, message: `${label} harus berupa teks.` };
    }
    if (v.length > max) {
        return { ok: false, message: `${label} maksimal ${max} karakter.` };
    }

    return { ok: true, value: v };
}

/**
 * @returns patch untuk kolom DB + flag password (password baru di-hash di handler)
 */
export function validateProfileBody(
    raw: unknown,
): { ok: true; patch: ProfilePatch } | { ok: false; message: string } {
    if (raw === null || typeof raw !== 'object') {
        return { ok: false, message: 'Body tidak valid.' };
    }
    const b = raw as Record<string, unknown>;
    const patch: ProfilePatch = {};

    if ('nama' in b) {
        const r = maxString(b.nama, 255, 'Nama');
        if (!r.ok) {
            return r;
        }
        patch.nama = r.value;
    }

    if ('email' in b) {
        const r = optionalNullableString(b.email, 255, 'Email');
        if (!r.ok) {
            return r;
        }
        if (r.value === undefined) {
            /* tidak mengubah */
        } else if (r.value === null) {
            patch.email = null;
        } else {
            const t = r.value.trim();
            if (t === '') {
                patch.email = null;
            } else if (!EMAIL_RE.test(t)) {
                return { ok: false, message: 'Format email tidak valid.' };
            } else {
                patch.email = t;
            }
        }
    }

    for (const [key, max, label] of [
        ['no_hp', 50, 'No. HP'],
        ['nik', 50, 'NIK'],
        ['avatar', 500, 'Avatar'],
    ] as const) {
        if (key in b) {
            const r = optionalNullableString(b[key], max, label);
            if (!r.ok) {
                return r;
            }
            (patch as Record<string, unknown>)[key] = r.value;
        }
    }

    for (let i = 1; i <= 10; i++) {
        const key = `param${String(i).padStart(2, '0')}` as keyof ProfilePatch;
        if (key in b) {
            const r = optionalNullableString(b[key as string], 255, `Param ${String(i)}`);
            if (!r.ok) {
                return r;
            }
            (patch as Record<string, unknown>)[key] = r.value;
        }
    }

    if ('meta' in b) {
        const m = b.meta;
        if (m === undefined) {
            /* skip */
        } else if (m === null) {
            patch.meta = null;
        } else if (typeof m === 'object' && !Array.isArray(m)) {
            patch.meta = m as Record<string, unknown>;
        } else {
            return { ok: false, message: 'Meta harus berupa objek atau null.' };
        }
    }

    const hasNew = 'new_password' in b && b.new_password !== undefined && b.new_password !== null && b.new_password !== '';
    const newPw = hasNew ? String(b.new_password) : '';

    if (hasNew) {
        if (newPw.length < 6) {
            return { ok: false, message: 'Password baru minimal 6 karakter.' };
        }
        const conf = b.new_password_confirmation;
        if (conf === undefined || String(conf) !== newPw) {
            return { ok: false, message: 'Konfirmasi password tidak cocok.' };
        }
        const cur = b.current_password;
        if (cur === undefined || cur === null || String(cur) === '') {
            return { ok: false, message: 'Password saat ini wajib diisi untuk mengganti password.' };
        }
        patch.current_password = String(cur);
        patch.password = newPw;
    }

    return { ok: true, patch };
}
