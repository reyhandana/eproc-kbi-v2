import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Kontrak tipis mailer FW (`apps/api` services/mailer). */
type MailerMod = {
    sendMail: (to: string, subject: string, text: string, html?: string) => Promise<boolean>;
    isMailConfigured: (env?: NodeJS.ProcessEnv) => boolean;
};

/** Cache modul mailer. */
let cached: MailerMod | null = null;

/** Muat mailer dari sumber API atau artifact (dev vs build). */
async function loadMailer(): Promise<MailerMod> {
    if (cached) return cached;
    const here = dirname(fileURLToPath(import.meta.url));
    /** Kandidat path relatif dari `apps/mod/_shared` atau `artifact/mod/_shared`. */
    const candidates = [
        join(here, '../../api/src/services/mailer.ts'),
        join(here, '../../api/src/services/mailer.js'),
        join(here, '../../api/services/mailer.js'),
        join(here, '../../../artifact/api/services/mailer.js'),
    ];
    let lastError: unknown;
    for (const filePath of candidates) {
        if (!existsSync(filePath)) continue;
        try {
            const mod = (await import(pathToFileURL(filePath).href)) as MailerMod;
            if (typeof mod.sendMail === 'function' && typeof mod.isMailConfigured === 'function') {
                cached = mod;
                return mod;
            }
        } catch (err) {
            lastError = err;
        }
    }
    const detail = lastError instanceof Error ? lastError.message : String(lastError ?? 'not found');
    throw new Error(`Mailer FW tidak dapat dimuat (${detail}).`);
}

/** Apakah SMTP/mail FW aktif. */
export async function isEprocMailConfigured(): Promise<boolean> {
    try {
        const m = await loadMailer();
        return m.isMailConfigured();
    } catch {
        return false;
    }
}

/**
 * Kirim email lewat mailer FW.
 * @returns true bila terkirim; false bila tidak aktif atau gagal SMTP.
 */
export async function sendEprocMail(to: string, subject: string, text: string, html?: string): Promise<boolean> {
    const m = await loadMailer();
    return m.sendMail(to, subject, text, html);
}
