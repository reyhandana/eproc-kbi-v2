import { z } from 'zod';

/** Timestamp anti-replay `_t` (ms) — number atau string numerik. */
const replayTimestampSchema = z
    .union([
        z.number().int().positive(),
        z
            .string()
            .trim()
            .min(1)
            .transform((s) => Number.parseInt(s, 10)),
    ])
    .refine((n) => Number.isFinite(n) && n > 0, { message: 'Timestamp permintaan (_t) tidak valid.' });

/** Envelope plain dispatcher / login boundary. */
export const dispatcherPlainEnvelopeSchema = z.object({
    _t: replayTimestampSchema,
    _r: z.string().uuid({ message: 'Request id (_r) harus UUID.' }),
    _v: z.string().max(16).optional(),
    data: z
        .union([z.record(z.unknown()), z.string(), z.undefined(), z.null()])
        .optional(),
});

export type DispatcherPlainEnvelope = z.infer<typeof dispatcherPlainEnvelopeSchema>;

/**
 * Validasi envelope JSON plain sebelum anti-replay & ekstrak `data`.
 */
export function validateDispatcherPlainEnvelope(
    body: Record<string, unknown>,
): { ok: true } | { ok: false; message: string } {
    const parsed = dispatcherPlainEnvelopeSchema.safeParse(body);
    if (!parsed.success) {
        const issue = parsed.error.issues[0];

        return { ok: false, message: issue?.message ?? 'Format permintaan tidak valid.' };
    }

    return { ok: true };
}

/** Envelope terenkripsi — validasi metadata sebelum dekripsi. */
export const dispatcherEncryptedEnvelopeSchema = z.object({
    _e: z.literal(1),
    _t: replayTimestampSchema,
    _r: z.string().uuid({ message: 'Request id (_r) harus UUID.' }).optional(),
    payload: z.string().min(1, 'Payload terenkripsi wajib diisi.'),
});

export function validateDispatcherEncryptedEnvelope(
    body: Record<string, unknown>,
): { ok: true } | { ok: false; message: string } {
    const parsed = dispatcherEncryptedEnvelopeSchema.safeParse(body);
    if (!parsed.success) {
        const issue = parsed.error.issues[0];

        return { ok: false, message: issue?.message ?? 'Format permintaan terenkripsi tidak valid.' };
    }

    return { ok: true };
}
