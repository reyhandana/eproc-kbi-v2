import type { Knex } from 'knex';
import type { FwUserPublicRow } from '../auth/fwUserColumns.js';

export type FwModuleDispatchContext = {
    moduleId: string;
    userId: string;
    user: FwUserPublicRow;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    /** Verifikasi password akun login saat ini (mis. query DML di Dev DB Explorer). */
    verifyPassword: (plain: string) => Promise<boolean>;
    /** Hash password (bcrypt) — untuk modul manajemen user. */
    hashPassword: (plain: string) => Promise<string>;
    /** `FW_PUBLIC_BASE_URL` / env server — fallback bila origin request tidak tersedia. */
    publicBaseUrl?: string;
    /** Origin dari request (X-Forwarded-Host) — prioritas untuk URL pratinjau di prod. */
    requestPublicBaseUrl?: string;
    /** Bearer JWT request saat ini — diteruskan ke API peer (mis. schema compare). */
    bearerToken?: string;
    /** `X-Session-Id` efektif (klaim `sid`) untuk peer request. */
    sessionId?: string;
};

/** Konteks dispatcher publik. Tidak membawa user, JWT, atau authorize. */
export type FwPublicDispatchContext = {
    moduleId: string;
    /** Origin permintaan, bila klien lain perlu menyusun tautan. */
    requestPublicBaseUrl?: string;
    clientIp?: string;
};

export type FwNodeModule = {
    handle: (
        knex: Knex,
        ctx: FwModuleDispatchContext,
        option: string,
        action: string,
        params: Record<string, unknown>,
    ) => Promise<unknown> | unknown;
    /**
     * Action yang boleh dipanggil tanpa login lewat `GET|POST /api/p/{module}/{option}/{action}`.
     * Kosong berarti modul tidak membuka jalur publik. Jangan meneruskan ke `handle`.
     */
    public?: (
        knex: Knex,
        ctx: FwPublicDispatchContext,
        option: string,
        action: string,
        params: Record<string, unknown>,
    ) => Promise<unknown> | unknown;
};
