import type { Knex } from 'knex';
import { sanitizeRichHtml } from '../_shared/fwHtmlSanitize.js';
import { createFwNotifikasi } from '../_shared/fwNotifikasiHelper.js';
import { publishFwRealtimeEvent } from '../_shared/fwRealtimePublish.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Username pengirim demo inbox yang diizinkan. */
const DEMO_INBOX_SENDER_USERNAMES = ['akun.demo', 'akun2.demo', 'akun3.demo', 'akun4.demo'] as const;

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Normalisasi string input dari body request. */
function trim(v: unknown): string {
    return String(v ?? '').trim();
}

/** Metadata daftar demo yang ditampilkan di sidebar UI. */
const DEMO_CATALOG = [
    {
        id: 'notifikasi',
        title: 'Kirim Notifikasi',
        subtitle: 'Push notifikasi ke user yang sedang login',
        icon: 'pi pi-bell',
    },
    {
        id: 'inbox',
        title: 'Kirim Pesan Inbox',
        subtitle: 'Simulasi pesan masuk dari akun demo',
        icon: 'pi pi-inbox',
    },
] as const;

/** Daftar demo untuk sidebar (action data_list). */
async function dataList(): Promise<typeof DEMO_CATALOG> {
    return [...DEMO_CATALOG];
}

/** Picklist pengirim inbox demo (username akun.demo … akun4.demo). */
async function demoSenderList(knex: Knex): Promise<Record<string, unknown>[]> {
    const rows = await knex('fw_users')
        .whereIn('username', [...DEMO_INBOX_SENDER_USERNAMES])
        .where('active', 1)
        .select('user_id', 'username', 'nama')
        .orderBy('username', 'asc');

    return rows as Record<string, unknown>[];
}

/** Kirim notifikasi fw_notifikasi ke user yang sedang login. */
async function demoSendNotifikasi(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const judul = trim(params.judul);
    const pesan = trim(params.pesan);
    const jenisRaw = trim(params.jenis);
    const jenis = jenisRaw === '' ? 'info' : jenisRaw;

    if (judul === '') {
        throw errValidate('Judul notifikasi wajib diisi');
    }
    if (judul.length > 255) {
        throw errValidate('Judul notifikasi terlalu panjang');
    }

    const row = await createFwNotifikasi(knex, {
        user_id: ctx.userId,
        judul,
        pesan: pesan === '' ? null : pesan,
        jenis,
        module_id: ctx.moduleId,
        meta: { source: 'cbt-demo-modul' },
    });

    return {
        ok: true,
        id: Number(row.id ?? 0),
        message: 'Notifikasi berhasil dikirim ke akun Anda. Cek ikon lonceng di header.',
    };
}

/** Resolve user_id pengirim demo dari username yang diizinkan. */
async function resolveDemoSender(knex: Knex, senderUsername: string): Promise<Record<string, unknown>> {
    if (!DEMO_INBOX_SENDER_USERNAMES.includes(senderUsername as (typeof DEMO_INBOX_SENDER_USERNAMES)[number])) {
        throw errValidate('Pengirim tidak valid untuk demo ini');
    }

    const sender = await knex('fw_users')
        .where({ username: senderUsername, active: 1 })
        .select('user_id', 'username', 'nama')
        .first();

    if (sender === undefined) {
        throw errValidate('Akun pengirim tidak ditemukan atau tidak aktif');
    }

    return sender as Record<string, unknown>;
}

/** Kirim pesan inbox ke user login; pengirim dipilih dari akun demo. */
async function demoSendInbox(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const senderUsername = trim(params.sender_username);
    const subject = trim(params.subject);
    const bodyRaw = trim(params.body);
    const body = bodyRaw === '' ? '' : sanitizeRichHtml(bodyRaw);

    if (senderUsername === '') {
        throw errValidate('Pengirim wajib dipilih');
    }
    if (subject === '') {
        throw errValidate('Subjek pesan wajib diisi');
    }
    if (subject.length > 512) {
        throw errValidate('Subjek pesan terlalu panjang');
    }
    if (body === '') {
        throw errValidate('Isi pesan wajib diisi');
    }

    const sender = await resolveDemoSender(knex, senderUsername);
    const senderUserId = String(sender.user_id ?? '');
    const now = new Date();

    const inserted = await knex('fw_inbox_message')
        .insert({
            sender_user_id: senderUserId,
            recipient_user_id: ctx.userId,
            subject,
            body,
            status: 'sent',
            read_at: null,
            recipient_folder: 'inbox',
            sender_folder: 'sent',
            draft_trash: 0,
            starred_recipient: 0,
            starred_sender: 0,
            category: 'Demo',
            created_at: now,
            updated_at: now,
        })
        .returning('id');

    const insRow = Array.isArray(inserted) ? inserted[0] : inserted;
    const newId = typeof insRow === 'object' && insRow !== null && 'id' in insRow
        ? Number((insRow as Record<string, unknown>).id)
        : Number(insRow);

    publishFwRealtimeEvent(
        { userId: ctx.userId, channel: 'inbox' },
        'inbox.message.new',
        { id: newId, subject },
    );
    publishFwRealtimeEvent(
        { userId: ctx.userId, channel: 'inbox' },
        'inbox.summary.changed',
        { folder: 'inbox' },
    );

    return {
        ok: true,
        id: newId,
        sender_username: senderUsername,
        sender_nama: sender.nama ?? senderUsername,
        message: `Pesan inbox dari ${senderUsername} berhasil dikirim ke akun Anda.`,
    };
}

/** Handler utama modul demo CBT. */
const cbtDemoModulModule = {
    async handle(
        knex: Knex,
        ctx: Ctx,
        option: string,
        action: string,
        params: Record<string, unknown>,
    ): Promise<unknown> {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        switch (`${option}.${action}`) {
            case 'data.list':
                return dataList();
            case 'demo.sender_list':
                return demoSenderList(knex);
            case 'demo.send_notifikasi':
                return demoSendNotifikasi(knex, ctx, params);
            case 'demo.send_inbox':
                return demoSendInbox(knex, ctx, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default cbtDemoModulModule;
