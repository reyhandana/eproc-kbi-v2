import axios from 'axios';
import { v4 as uuidv4 } from 'uuid';
import { encryptPayload, decryptResponse } from '@/utils/crypto';
import { useAuthStore } from '@/stores/auth';
import { useModuleIdInPublicPath } from '@/utils/fwModulePathMode';

const ENCRYPT = import.meta.env.VITE_ENCRYPT === 'true';

/**
 * Path dispatcher: slug dari boot bila ada, else module_id.
 * VITE_FW_MODULE_PATH_BY_ID=true → selalu module_id (development).
 * @param {string} moduleId
 */
function dispatcherPathModule(moduleId) {
    const id = moduleId != null ? String(moduleId) : '';
    if (!id) {
        return id;
    }
    if (useModuleIdInPublicPath()) {
        return id;
    }
    try {
        const auth = useAuthStore();
        const slug = auth.moduleSlugById?.[id];
        if (typeof slug === 'string' && slug.trim() !== '') {
            return slug.trim();
        }
    } catch {
        /* Pinia belum siap — fallback module_id */
    }
    return id;
}

class ApiError extends Error {
    constructor(resp) {
        const msg =
            (typeof resp === 'object' &&
                resp !== null &&
                (resp.message ||
                    resp.error?.detail ||
                    resp.error?.code)) ||
            (typeof resp === 'string' && resp) ||
            'API Error';
        super(msg);
        this.code = typeof resp === 'object' && resp !== null ? resp.error?.code : undefined;
        this.detail = typeof resp === 'object' && resp !== null ? resp.error?.detail : undefined;
        this.response = resp;
    }
}

/**
 * @param {import('axios').AxiosError} e
 */
function messageFromAxiosError(e) {
    const d = e.response?.data;
    if (d && typeof d === 'object' && (d.message || d.error?.detail)) {
        return String(d.message || d.error?.detail);
    }
    if (typeof d === 'string') {
        const t = d.trim();
        if (t.startsWith('{') || t.startsWith('[')) {
            try {
                const p = JSON.parse(t);
                if (p?.message) {
                    return String(p.message);
                }
                if (p?.error?.detail) {
                    return String(p.error.detail);
                }
            } catch {
                /* abaikan */
            }
        }
    }
    return null;
}

function explainInvalidJsonResponse(res) {
    const status = res?.status;
    const ct = res?.headers?.['content-type'] ?? res?.headers?.['Content-Type'] ?? '';
    const hint =
        status === 413 || String(ct).includes('text/html')
            ? ' Umumnya: body terlalu besar (naikkan client_max_body_size / post_max_size) atau error PHP/nginx (lihat log).'
            : '';
    return `Respons server bukan JSON (${status ?? '?'}, ${ct || 'tanpa Content-Type'}).${hint}`;
}

/** Buka body respons: dekripsi bila `_e`, termasuk saat VITE_ENCRYPT=false (payload sensitif). */
async function unwrapModuleResponse(data) {
    if (data && typeof data === 'object' && data._e) {
        return decryptResponse(data, { allowWhenEncryptOff: true });
    }
    return data;
}

/**
 * POST multipart: field `data` = JSON string (tanpa file); file sebagai field terpisah (mis. import_xlsx).
 * Dipakai impor besar agar tidak memakai base64 di dalam JSON.
 */
async function moduleWithFiles(moduleId, option, action, data, files) {
    const reqId = uuidv4();
    const ts = Date.now();
    const fd = new FormData();
    fd.append('_r', reqId);
    fd.append('_t', String(ts));

    if (ENCRYPT) {
        const payload = await encryptPayload({ data, _v: '1.0' });
        fd.append('_e', '1');
        fd.append('payload', typeof payload === 'string' ? payload : JSON.stringify(payload));
    } else {
        fd.append('_v', '1.0');
        fd.append('data', JSON.stringify(data));
    }

    for (const [key, file] of Object.entries(files ?? {})) {
        if (file instanceof Blob) {
            fd.append(key, file);
        }
    }

    try {
        const res = await axios.post(`/api/m/${dispatcherPathModule(moduleId)}/${option}/${action}`, fd);

        const resp = await unwrapModuleResponse(res.data);

        if (typeof resp !== 'object' || resp === null || Array.isArray(resp)) {
            throw new Error(explainInvalidJsonResponse(res));
        }

        if (!resp.success) {
            throw new ApiError(resp);
        }

        return resp;
    } catch (e) {
        if (e instanceof ApiError) {
            throw e;
        }
        const errData = e.response?.data;
        if (errData && typeof errData === 'object' && (errData.success === false || errData._e)) {
            const resp = await unwrapModuleResponse(errData);
            if (typeof resp === 'object' && resp !== null && resp.success === false) {
                throw new ApiError(resp);
            }
        }
        const st = e.response?.status;
        if (st === 413) {
            throw new Error(
                'Berkas atau payload terlalu besar (413). Naikkan client_max_body_size (nginx) serta post_max_size dan upload_max_filesize (PHP).'
            );
        }
        const fromApi = messageFromAxiosError(e);
        if (fromApi) {
            throw new Error(fromApi);
        }
        throw e;
    }
}

export function useApi() {
    /**
     * Dispatcher modul standar.
     * Enkripsi mengikuti VITE_ENCRYPT (true → selalu `_e`+payload).
     */
    async function module(moduleId, option, action, data = {}) {
        const reqId = uuidv4();
        const ts = Date.now();

        let body;

        if (ENCRYPT) {
            const payload = await encryptPayload({ data, _v: '1.0' });
            body = {
                _e: 1,
                _t: ts,
                _r: reqId,
                payload,
            };
        } else {
            body = {
                _t: ts,
                _r: reqId,
                _v: '1.0',
                data,
            };
        }

        try {
            const res = await axios.post(`/api/m/${dispatcherPathModule(moduleId)}/${option}/${action}`, body);

            const resp = await unwrapModuleResponse(res.data);

            if (typeof resp !== 'object' || resp === null || Array.isArray(resp)) {
                throw new Error(explainInvalidJsonResponse(res));
            }

            if (!resp.success) {
                throw new ApiError(resp);
            }

            return resp;
        } catch (e) {
            if (e instanceof ApiError) {
                throw e;
            }
            const dataErr = e.response?.data;
            if (dataErr && typeof dataErr === 'object' && (dataErr.success === false || dataErr._e)) {
                const resp = await unwrapModuleResponse(dataErr);
                if (typeof resp === 'object' && resp !== null && resp.success === false) {
                    throw new ApiError(resp);
                }
            }
            const st = e.response?.status;
            if (st === 413) {
                throw new Error(
                    'Berkas atau payload terlalu besar (413). Naikkan client_max_body_size (nginx) serta post_max_size dan upload_max_filesize (PHP).'
                );
            }
            const fromApi = messageFromAxiosError(e);
            if (fromApi) {
                throw new Error(fromApi);
            }
            throw e;
        }
    }

    /**
     * Dispatcher untuk payload sensitif (password explorer, kredensial remote, impor).
     * Selalu mengenkripsi body (`_e`+payload) — termasuk saat VITE_ENCRYPT=false
     * (membutuhkan VITE_ENCRYPT_KEY = FW_ENCRYPT_KEY).
     * Signature `module()` tidak diubah.
     */
    async function moduleSensitive(moduleId, option, action, data = {}) {
        const reqId = uuidv4();
        const ts = Date.now();
        const payload = await encryptPayload({ data, _v: '1.0' }, { force: true });
        const body = {
            _e: 1,
            _t: ts,
            _r: reqId,
            payload,
        };

        try {
            const res = await axios.post(`/api/m/${dispatcherPathModule(moduleId)}/${option}/${action}`, body);
            const resp = await unwrapModuleResponse(res.data);

            if (typeof resp !== 'object' || resp === null || Array.isArray(resp)) {
                throw new Error(explainInvalidJsonResponse(res));
            }

            if (!resp.success) {
                throw new ApiError(resp);
            }

            return resp;
        } catch (e) {
            if (e instanceof ApiError) {
                throw e;
            }
            const dataErr = e.response?.data;
            if (dataErr && typeof dataErr === 'object' && (dataErr.success === false || dataErr._e)) {
                const resp = await unwrapModuleResponse(dataErr);
                if (typeof resp === 'object' && resp !== null && resp.success === false) {
                    throw new ApiError(resp);
                }
            }
            const st = e.response?.status;
            if (st === 413) {
                throw new Error(
                    'Berkas atau payload terlalu besar (413). Naikkan client_max_body_size (nginx) serta post_max_size dan upload_max_filesize (PHP).'
                );
            }
            const fromApi = messageFromAxiosError(e);
            if (fromApi) {
                throw new Error(fromApi);
            }
            throw e;
        }
    }

    return { module, moduleWithFiles, moduleSensitive };
}
