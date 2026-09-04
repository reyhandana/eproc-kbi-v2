import type { FastifyReply } from 'fastify';
import { httpStatusFromErrCode, parseErrPrefixMessage } from './errorCodes.js';

export type ApiSuccessBody<T = unknown> = {
    success: true;
    message: string;
    result: T;
    _req_id: string | null;
    _ts: number;
} & Record<string, unknown>;

export type ApiErrorPayload = {
    code: string;
    detail: string;
    file?: string;
    line?: number;
    message_full?: string;
    trace?: Array<{ file: string | null; line: number | null; function: string }>;
};

export type ApiErrorBody = {
    success: false;
    message: string;
    error: ApiErrorPayload;
    result: null;
    _req_id: string | null;
    _ts: number;
};

function serverTs(): number {
    return Math.floor(Date.now());
}

/** Mengizinkan `error.detail` di body respons hanya di development — mengurangi kebocoran informasi di produksi. */
function shouldExposeApiErrorDetail(): boolean {
    return (process.env.NODE_ENV ?? 'development') === 'development';
}

/**
 * Response sukses (body plain). Enkripsi `_e` / `payload` ditambahkan di fase berikutnya jika FW_ENCRYPT=true.
 */
export function ok<T>(result: T, reqId: string | null, extra: Record<string, unknown> = {}): ApiSuccessBody<T> {
    return {
        success: true,
        message: 'ok',
        result,
        _req_id: reqId,
        _ts: serverTs(),
        ...extra,
    };
}

/**
 * Normalisasi nilai balik handler modul → payload `result` HTTP + meta (paginasi/pesan).
 * Kontrak FW: body sukses `{ success, message, result, total?, page?, … }` — `result` tidak berlapis `{ result: … }`.
 */
export function normalizeModuleHandlerResult(raw: unknown): {
    payload: unknown;
    extra: Record<string, unknown>;
} {
    const extra: Record<string, unknown> = {};
    if (raw === null || raw === undefined) {
        return { payload: null, extra };
    }
    if (Array.isArray(raw) || typeof raw !== 'object') {
        return { payload: raw, extra };
    }

    const o = raw as Record<string, unknown>;

    if (Array.isArray(o.result) && o.total !== undefined && o.total !== null) {
        extra.total = Number(o.total);
        if (o.page !== undefined) extra.page = o.page;
        if (o.limit !== undefined) extra.limit = o.limit;
        if (o.pages !== undefined) extra.pages = o.pages;
        if (typeof o.message === 'string') extra.message = o.message;
        if (o.summary !== undefined && o.summary !== null && typeof o.summary === 'object') {
            extra.summary = o.summary;
        }
        return { payload: o.result, extra };
    }

    const keys = Object.keys(o);
    const onlyResultWrapper = keys.length > 0 && keys.every((k) => k === 'result' || k === 'message');
    if (onlyResultWrapper && 'result' in o) {
        if (typeof o.message === 'string') extra.message = o.message;
        return { payload: o.result, extra };
    }

    return { payload: raw, extra };
}

export function list<T>(
    result: T[],
    total: number,
    page: number,
    limit: number,
    reqId: string | null,
): ApiSuccessBody<T[]> {
    const safeLimit = Math.max(limit, 1);

    return ok(result, reqId, {
        total,
        page,
        limit,
        pages: Math.ceil(total / safeLimit),
    });
}

export function errorJson(
    code: string,
    message: string,
    detail: string,
    reqId: string | null,
): ApiErrorBody {
    const exposeDetail = shouldExposeApiErrorDetail();
    const resolvedDetail = detail !== '' ? detail : message;

    return {
        success: false,
        message,
        error: {
            code,
            detail: exposeDetail ? resolvedDetail : '',
        },
        result: null,
        _req_id: reqId,
        _ts: serverTs(),
    };
}

export function errorFromException(err: unknown, reqId: string | null, apiDebug: boolean): { body: ApiErrorBody; status: number } {
    const msg = err instanceof Error ? err.message : String(err);
    const { code, detail } = parseErrPrefixMessage(msg);
    const status = httpStatusFromErrCode(code);
    const exposeDetail = shouldExposeApiErrorDetail();

    const errorPayload: ApiErrorPayload = {
        code,
        detail: exposeDetail ? detail : '',
    };

    if (apiDebug && err instanceof Error) {
        errorPayload.message_full = msg;
        const lines = err.stack?.split('\n') ?? [];
        errorPayload.trace = lines.slice(1, 25).map((line) => ({
            file: line.trim(),
            line: null,
            function: line.trim(),
        }));
    }

    return {
        status,
        body: {
            success: false,
            message: detail,
            error: errorPayload,
            result: null,
            _req_id: reqId,
            _ts: serverTs(),
        },
    };
}

export function sendOk<T>(reply: FastifyReply, result: T, reqId: string | null, extra?: Record<string, unknown>): void {
    void reply.send(ok(result, reqId, extra ?? {}));
}

export function sendError(
    reply: FastifyReply,
    code: string,
    message: string,
    detail: string,
    reqId: string | null,
    status?: number,
): void {
    const httpStatus = status ?? httpStatusFromErrCode(code);
    void reply.status(httpStatus).send(errorJson(code, message, detail, reqId));
}

export function sendErrorFromException(reply: FastifyReply, err: unknown, reqId: string | null, apiDebug: boolean): void {
    const { body, status } = errorFromException(err, reqId, apiDebug);
    void reply.status(status).send(body);
}
