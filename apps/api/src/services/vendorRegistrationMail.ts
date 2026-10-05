import { sendMail } from './mailer.js';

/** Escape HTML dasar untuk isi email. */
function esc(v: string): string {
    return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Susun subjek + isi email kredensial registrasi vendor (Bahasa Indonesia). */
export function buildVendorCredentialMail(params: {
    appName: string;
    vendorNama: string;
    email: string;
    password: string;
    loginUrl: string;
}): { subject: string; text: string; html: string } {
    const { appName, vendorNama, email, password, loginUrl } = params;
    const subject = `Akun penyedia ${appName} Anda sudah aktif`;
    const text = [
        `Halo,`,
        ``,
        `Registrasi penyedia "${vendorNama}" di ${appName} berhasil. Gunakan data berikut untuk masuk:`,
        ``,
        `Alamat masuk : ${loginUrl}`,
        `Email        : ${email}`,
        `Password     : ${password}`,
        ``,
        `Setelah masuk, lengkapi data penyedia (identitas, NIB, izin, dan dokumen) lalu ajukan verifikasi.`,
        `Demi keamanan, segera ganti password Anda dan jangan bagikan email ini.`,
    ].join('\n');
    const html = `<p>Halo,</p><p>Registrasi penyedia <strong>${esc(vendorNama)}</strong> di ${esc(appName)} berhasil. Gunakan data berikut untuk masuk:</p>
<table cellpadding="4"><tr><td>Alamat masuk</td><td><a href="${esc(loginUrl)}">${esc(loginUrl)}</a></td></tr>
<tr><td>Email</td><td><strong>${esc(email)}</strong></td></tr>
<tr><td>Password</td><td><strong>${esc(password)}</strong></td></tr></table>
<p>Setelah masuk, lengkapi data penyedia (identitas, NIB, izin, dan dokumen) lalu ajukan verifikasi.<br>Demi keamanan, segera ganti password Anda dan jangan bagikan email ini.</p>`;
    return { subject, text, html };
}

/** Kirim email kredensial; true bila terkirim. */
export async function sendVendorCredentialMail(params: Parameters<typeof buildVendorCredentialMail>[0]): Promise<boolean> {
    const m = buildVendorCredentialMail(params);
    return sendMail(params.email, m.subject, m.text, m.html);
}
