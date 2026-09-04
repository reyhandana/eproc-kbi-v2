import type { FastifyRequest } from 'fastify';
import type { FwIntegraConfig } from '../config/env.js';
import { parseDispatcherRequestPayload } from './dispatcherPayload.js';

/** Satu berkas dari multipart dispatcher. */
type MultipartFilePart = {
    buffer: Buffer;
    filename: string;
    mimetype: string | null;
};

/** Parse body multipart dispatcher: field `data` (JSON) + berkas biner opsional. */
export async function parseDispatcherMultipartPayload(
    req: FastifyRequest,
    fw: FwIntegraConfig,
): Promise<Record<string, unknown>> {
    const fields: Record<string, string> = {};
    const files: Record<string, MultipartFilePart> = {};

    const parts = req.parts();
    for await (const part of parts) {
        if (part.type === 'file') {
            const buffer = await part.toBuffer();
            files[part.fieldname] = {
                buffer,
                filename: part.filename,
                mimetype: part.mimetype ?? null,
            };
            continue;
        }
        fields[part.fieldname] = String(part.value ?? '');
    }

    const body: Record<string, unknown> = { ...fields };
    if (fields.data !== undefined && fields.data !== '') {
        try {
            body.data = JSON.parse(fields.data) as unknown;
        } catch {
            body.data = {};
        }
    }

    const params = parseDispatcherRequestPayload(body, fw);

    for (const [key, file] of Object.entries(files)) {
        params[key] = file.buffer;
        params[`${key}_name`] = file.filename;
        if (file.mimetype) {
            params[`${key}_mime`] = file.mimetype;
        }
    }

    return params;
}

/** Params bisnis dari JSON body atau multipart (field data + file). */
export async function parseDispatcherRequestPayloadFromReq(
    req: FastifyRequest,
    fw: FwIntegraConfig,
): Promise<Record<string, unknown>> {
    if (typeof req.isMultipart === 'function' && req.isMultipart()) {
        return parseDispatcherMultipartPayload(req, fw);
    }

    return parseDispatcherRequestPayload(req.body, fw);
}
