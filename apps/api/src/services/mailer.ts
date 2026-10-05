import nodemailer, { type Transporter } from 'nodemailer';

/** Konfigurasi SMTP dari environment (kosong = email tidak aktif). */
type MailConfig = {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    from: string;
};

/** Transport tersimpan (dibuat sekali, lazy). */
let cachedTransport: Transporter | null = null;
/** Transport pengganti untuk tes. */
let overrideTransport: Pick<Transporter, 'sendMail'> | null = null;

/** Baca konfigurasi SMTP; null bila belum aktif/lengkap. */
export function readMailConfig(env: NodeJS.ProcessEnv = process.env): MailConfig | null {
    if (String(env.FW_MAIL_ENABLED ?? '').trim().toLowerCase() !== 'true') {
        return null;
    }
    const host = String(env.FW_SMTP_HOST ?? '').trim();
    const from = String(env.FW_MAIL_FROM ?? '').trim();
    if (host === '' || from === '') {
        return null;
    }
    const port = Number.parseInt(String(env.FW_SMTP_PORT ?? '587'), 10);
    return {
        host,
        port: Number.isFinite(port) ? port : 587,
        secure: String(env.FW_SMTP_SECURE ?? '').trim().toLowerCase() === 'true',
        user: String(env.FW_SMTP_USER ?? '').trim(),
        pass: String(env.FW_SMTP_PASS ?? ''),
        from,
    };
}

/** Apakah pengiriman email dapat dilakukan. */
export function isMailConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
    return overrideTransport !== null || readMailConfig(env) !== null;
}

/** Suntik transport palsu (hanya tes). */
export function setMailTransportForTest(t: Pick<Transporter, 'sendMail'> | null): void {
    overrideTransport = t;
}

/** Kirim email; kembalikan true bila terkirim, false bila tidak aktif/gagal (isi pesan tidak dicatat di log). */
export async function sendMail(to: string, subject: string, text: string, html?: string): Promise<boolean> {
    const cfg = readMailConfig();
    if (overrideTransport === null && cfg === null) {
        return false;
    }
    try {
        let transport: Pick<Transporter, 'sendMail'>;
        if (overrideTransport !== null) {
            transport = overrideTransport;
        } else {
            if (cachedTransport === null && cfg !== null) {
                cachedTransport = nodemailer.createTransport({
                    host: cfg.host,
                    port: cfg.port,
                    secure: cfg.secure,
                    auth: cfg.user !== '' ? { user: cfg.user, pass: cfg.pass } : undefined,
                });
            }
            transport = cachedTransport as Transporter;
        }
        await transport.sendMail({ from: cfg?.from ?? 'no-reply@localhost', to, subject, text, html });
        return true;
    } catch (err) {
        // Hanya jenis galat — tanpa isi pesan/penerima agar kredensial tidak bocor ke log.
        console.error('[mailer] gagal mengirim email:', err instanceof Error ? err.name : 'error');
        return false;
    }
}
