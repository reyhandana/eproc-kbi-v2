import bcrypt from 'bcryptjs';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Knex } from 'knex';
import { validateLoginCaptchaWithKey } from '../auth/loginCaptcha.js';
import type { AppEnv } from '../config/env.js';
import { sendError, sendErrorFromException } from '../framework/apiResponse.js';
import { sendFwSuccess } from '../framework/fwReply.js';
import { captchaRouteRateLimitConfig, vendorRegisterRouteRateLimitConfig } from '../plugins/registerSecurityPlugins.js';
import { bridgeVendorSelfRegister } from '../services/eprocVendorRegistrationBridge.js';
import { isMailConfigured } from '../services/mailer.js';
import { PayloadError } from '../services/payload.js';
import { sendVendorCredentialMail } from '../services/vendorRegistrationMail.js';
import { parseLoginPayload } from './fwAuth.js';

/** Registrasi mandiri aktif? (default aktif; matikan dengan FW_VENDOR_SELF_REGISTER=false). */
export function isVendorSelfRegisterEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    return String(env.FW_VENDOR_SELF_REGISTER ?? 'true').trim().toLowerCase() !== 'false';
}

/** Request id dari query/body untuk echo respons. */
function getReqId(req: FastifyRequest): string | null {
    const q = req.query as Record<string, string | undefined>;
    if (q._r) return String(q._r);
    const b = req.body;
    if (b && typeof b === 'object' && '_r' in b && typeof (b as { _r: unknown })._r === 'string') {
        return (b as { _r: string })._r;
    }
    return null;
}

/** Tenant tujuan registrasi: env eksplisit, atau satu-satunya tenant terkonfigurasi. */
async function resolveRegistrationTenant(knex: Knex): Promise<string | null> {
    const fromEnv = String(process.env.FW_PUBLIC_REGISTRATION_TENANT_ID ?? '').trim();
    if (fromEnv !== '') return fromEnv;
    const rows = (await knex('tenant_config').select('tenant_id').limit(2)) as { tenant_id: string }[];
    return rows.length === 1 ? String(rows[0]?.tenant_id) : null;
}

/** Daftarkan rute registrasi vendor mandiri (publik, tanpa JWT). */
export async function registerVendorRegistrationRoutes(app: FastifyInstance, knex: Knex, env: AppEnv): Promise<void> {
    app.get('/auth/vendor-register-config', { ...captchaRouteRateLimitConfig(env) }, async (req, reply) => {
        sendFwSuccess(
            reply,
            env.fw,
            { enabled: isVendorSelfRegisterEnabled(), captcha: env.fw.loginCaptchaEnabled, email_enabled: isMailConfigured() },
            getReqId(req),
        );
    });

    app.post('/auth/register-vendor', { ...vendorRegisterRouteRateLimitConfig(env) }, async (req, reply) => {
        const reqId = getReqId(req);
        try {
            if (!isVendorSelfRegisterEnabled()) {
                sendError(reply, 'ERR_VALIDATE_422', 'Registrasi vendor sedang tidak tersedia.', '', reqId, 422);
                return;
            }
            const merged = await parseLoginPayload(req, env);
            // Kolom perangkap bot: manusia tidak melihat/mengisinya.
            if (String(merged.website ?? '').trim() !== '') {
                sendError(reply, 'ERR_VALIDATE_422', 'Permintaan tidak dapat diproses.', '', reqId, 422);
                return;
            }
            if (env.fw.loginCaptchaEnabled) {
                const appKey = env.appKey;
                if (appKey === null) {
                    sendError(reply, 'ERR_RUNTIME_500', 'APP_KEY tidak disetel (wajib untuk captcha).', '', reqId, 500);
                    return;
                }
                const err = validateLoginCaptchaWithKey(appKey, typeof merged.captcha_token === 'string' ? merged.captcha_token : null, merged.captcha_answer);
                if (err !== null) {
                    sendError(reply, 'ERR_VALIDATE_422', err, '', reqId, 422);
                    return;
                }
            }
            const tenantId = await resolveRegistrationTenant(knex);
            if (tenantId === null) {
                sendError(reply, 'ERR_VALIDATE_422', 'Registrasi vendor sedang tidak tersedia.', '', reqId, 422);
                return;
            }

            const created = await bridgeVendorSelfRegister(knex, {
                tenantId,
                hashPassword: (plain) => bcrypt.hash(plain, 10),
                payload: merged,
                // Kirim-ulang hanya bila email aktif: password baru tidak boleh tampil di layar untuk akun yang sudah ada.
                allowResend: isMailConfigured(),
            });

            const appName = String(process.env.FW_APP_NAME ?? 'E-Procurement Integra').trim();
            const origin = typeof req.headers.origin === 'string' ? req.headers.origin : env.publicBaseUrl;
            const loginUrl = String(process.env.FW_APP_URL ?? '').trim() || origin;
            const emailSent = await sendVendorCredentialMail({
                appName,
                vendorNama: created.vendor_nama,
                email: created.email,
                password: created.password,
                loginUrl,
            });
            if (created.resent && !emailSent) {
                sendError(
                    reply,
                    'ERR_VALIDATE_422',
                    'Email ini sudah pernah mendaftar tetapi kredensial belum dapat dikirim ulang. Coba lagi nanti atau hubungi administrator.',
                    '',
                    reqId,
                    422,
                );
                return;
            }
            // Password hanya dikembalikan untuk registrasi BARU saat email tak terkirim (cadangan), sekali tampil.
            sendFwSuccess(
                reply,
                env.fw,
                emailSent
                    ? { ok: true, email_sent: true, email: created.email, resent: created.resent }
                    : { ok: true, email_sent: false, email: created.email, resent: false, password: created.password },
                reqId,
            );
        } catch (e) {
            if (e instanceof PayloadError) {
                const status = e.code === 'ERR_REPLAY_400' || e.code === 'ERR_DECRYPT_400' ? 400 : 500;
                sendError(reply, e.code, e.message === e.code ? '' : e.message, '', reqId, status);
                return;
            }
            if (e instanceof Error && e.message.startsWith('ERR_VALIDATE_422')) {
                sendError(reply, 'ERR_VALIDATE_422', e.message.replace(/^ERR_VALIDATE_422:\s*/i, ''), '', reqId, 422);
                return;
            }
            sendErrorFromException(reply, e, reqId, env.apiDebug);
        }
    });
}
