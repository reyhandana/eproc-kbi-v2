import { randomInt } from 'node:crypto';
import type { FwIntegraConfig } from '../config/env.js';
import { laravelDecryptString, laravelEncryptString } from './laravelCrypt.js';

export type LoginCaptchaGenerate = {
    enabled: true;
    question: string;
    token: string;
};

/**
 * @see App\Services\LoginCaptchaService::generate
 */
export function generateLoginCaptcha(fw: FwIntegraConfig, appKey: Buffer): LoginCaptchaGenerate {
    const maxSum = fw.loginCaptchaMaxSum;
    const sum = randomInt(2, maxSum);
    /** randomInt upper bound eksklusif — [1, sum) → a ∈ [1, sum-1], b = sum-a ≥ 1 */
    const a = randomInt(1, sum);
    const b = sum - a;

    const ttl = fw.loginCaptchaTtlSec;
    const expiresAt = Math.floor(Date.now() / 1000) + ttl;

    const payloadJson = JSON.stringify({ sum, expires: expiresAt });
    const token = laravelEncryptString(payloadJson, appKey);

    return {
        enabled: true,
        question: `${String(a)} + ${String(b)}`,
        token,
    };
}

type CaptchaPayload = {
    sum: number;
    expires: number;
};

/**
 * Validasi jawaban setelah payload terdekripsi (untuk unit test).
 */
export function validateLoginCaptchaPayload(data: CaptchaPayload, answer: unknown): string | null {
    const now = Math.floor(Date.now() / 1000);
    if (now > data.expires) {
        return 'Captcha kedaluwarsa. Muat ulang soal.';
    }

    if (typeof answer === 'number') {
        if (!Number.isFinite(answer) || !Number.isInteger(answer)) {
            return 'Jawaban captcha harus berupa angka.';
        }

        if (answer !== data.sum) {
            return 'Jawaban captcha salah.';
        }

        return null;
    }

    if (typeof answer === 'string') {
        if (answer.trim() === '') {
            return 'Jawaban captcha harus berupa angka.';
        }
        if (!/^-?\d+$/.test(answer.trim())) {
            return 'Jawaban captcha harus berupa angka.';
        }
        if (Number.parseInt(answer, 10) !== data.sum) {
            return 'Jawaban captcha salah.';
        }

        return null;
    }

    return 'Jawaban captcha harus berupa angka.';
}

/**
 * @returns null jika OK, atau pesan error (bahasa Indonesia, selaras PHP)
 * @see App\Services\LoginCaptchaService::validate
 */
export function validateLoginCaptchaWithKey(
    appKey: Buffer,
    token: string | undefined | null,
    answer: unknown,
): string | null {
    if (token === null || token === undefined || token === '') {
        return 'Captcha wajib diisi.';
    }

    let data: CaptchaPayload;
    try {
        const plain = laravelDecryptString(token, appKey);
        data = JSON.parse(plain) as CaptchaPayload;
    } catch {
        return 'Captcha tidak valid. Muat ulang halaman login.';
    }

    if (
        typeof data.sum !== 'number' ||
        typeof data.expires !== 'number' ||
        !Number.isInteger(data.sum) ||
        !Number.isInteger(data.expires)
    ) {
        return 'Captcha tidak valid. Muat ulang halaman login.';
    }

    return validateLoginCaptchaPayload(data, answer);
}
