import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { isMailConfigured, readMailConfig, sendMail, setMailTransportForTest } from './mailer.js';
import { buildVendorCredentialMail, sendVendorCredentialMail } from './vendorRegistrationMail.js';

afterEach(() => setMailTransportForTest(null));

describe('buildVendorCredentialMail', () => {
    it('memuat email, password, tautan masuk; HTML di-escape', () => {
        const m = buildVendorCredentialMail({ appName: 'Eproc', vendorNama: 'PT <A&B>', email: 'a@b.co', password: 'Pa$$1', loginUrl: 'https://x.test' });
        assert.match(m.text, /a@b\.co/);
        assert.match(m.text, /Pa\$\$1/);
        assert.match(m.text, /https:\/\/x\.test/);
        assert.match(m.html, /PT &lt;A&amp;B&gt;/);
    });
});

describe('mailer', () => {
    it('tanpa konfigurasi SMTP: tidak aktif dan tidak mengirim', async () => {
        assert.equal(readMailConfig({}), null);
        assert.equal(isMailConfigured({}), false);
        assert.equal(await sendMail('a@b.co', 's', 't'), false);
    });
    it('dengan konfigurasi lengkap: terbaca', () => {
        const cfg = readMailConfig({ FW_MAIL_ENABLED: 'true', FW_SMTP_HOST: 'h', FW_MAIL_FROM: 'x@y.z', FW_SMTP_PORT: '2525', FW_SMTP_SECURE: 'true' });
        assert.deepEqual([cfg?.host, cfg?.port, cfg?.secure], ['h', 2525, true]);
    });
    it('transport palsu: terkirim bila sukses, false bila melempar', async () => {
        const sent: unknown[] = [];
        setMailTransportForTest({ sendMail: async (o: unknown) => { sent.push(o); return {} as never; } } as never);
        const ok = await sendVendorCredentialMail({ appName: 'E', vendorNama: 'V', email: 'a@b.co', password: 'p', loginUrl: 'u' });
        assert.equal(ok, true);
        assert.equal(sent.length, 1);
        setMailTransportForTest({ sendMail: async () => { throw new Error('smtp down'); } } as never);
        assert.equal(await sendMail('a@b.co', 's', 't'), false);
    });
});
