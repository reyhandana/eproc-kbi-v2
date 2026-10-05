import { v4 as uuidv4 } from 'uuid';
import { encryptPayload } from '@/utils/crypto';

/**
 * Body permintaan publik (tanpa JWT) selaras login: `_t` + `_r`, dan payload terenkripsi bila VITE_ENCRYPT=true.
 * @param {Record<string, unknown>} inner Isian bisnis.
 * @returns {Promise<Record<string, unknown>>}
 */
export async function buildPublicBody(inner) {
    if (import.meta.env.VITE_ENCRYPT === 'true') {
        return { _e: 1, _t: Date.now(), _r: uuidv4(), payload: await encryptPayload(inner) };
    }
    return { _t: Date.now(), _r: uuidv4(), ...inner };
}
