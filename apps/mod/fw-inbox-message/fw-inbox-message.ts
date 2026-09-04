import type { Knex } from 'knex';
import { sanitizeRichHtml } from '../_shared/fwHtmlSanitize.js';
import { escapeLikeFragment } from '../_shared/fwModuleHelpers.js';
import { publishFwRealtimeEvent } from '../_shared/fwRealtimePublish.js';

/** Angka aman dari parameter query/body. */
function numParam(v: unknown, def = 0): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : def;
}

/** Meta paginasi list handler. */
function listMeta(page: number, limit: number, total: number) {
    return {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit) || 1,
    };
}

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

function trim(s: unknown): string {
    return String(s ?? '').trim();
}

const FOLDERS = new Set(['inbox', 'sent', 'drafts', 'archive', 'spam', 'trash']);

function normalizeFolder(v: unknown): string {
    const s = trim(v).toLowerCase();
    if (s === '' || !FOLDERS.has(s)) {
        return 'inbox';
    }
    return s;
}

/** Push perubahan ringkasan folder inbox agar badge sinkron multi-perangkat. */
function publishInboxSummaryChanged(userId: string, folder = 'inbox'): void {
    publishFwRealtimeEvent(
        { userId, channel: 'inbox' },
        'inbox.summary.changed',
        { folder },
    );
}

/** Cuplikan daftar: teks polos dari HTML (Quill/WYSIWYG), bukan tag mentah. */
function stripHtmlForPreview(input: unknown): string {
    const s = String(input ?? '');
    return s
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function previewBody(body: unknown, max = 140): string {
    const t = stripHtmlForPreview(body);
    if (t.length <= max) return t;
    return `${t.slice(0, max)}…`;
}

async function assertMessageRow(knex: Knex, id: number, userId: string): Promise<Record<string, unknown>> {
    const row = await knex('fw_inbox_message').where({ id }).first();
    if (row === undefined) {
        throw new Error('ERR_VALIDATE_422: pesan tidak ditemukan');
    }
    const r = row as Record<string, unknown>;
    const sender = String(r.sender_user_id ?? '');
    const recipient = r.recipient_user_id !== null && r.recipient_user_id !== undefined ? String(r.recipient_user_id) : '';
    if (sender !== userId && recipient !== userId) {
        throw new Error('ERR_RBAC_403: Anda tidak dapat mengakses pesan ini');
    }
    return r;
}

async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const me = ctx.userId;
    const folder = normalizeFolder(params.folder);
    const keyword = trim(params.keyword);
    /** Filter kategori opsional dari UI sidebar. */
    const category = trim(params.category);
    const page = Math.max(numParam(params.page, 1), 1);
    const limit = Math.min(Math.max(numParam(params.limit, 20), 1), 100);

    let q = knex('fw_inbox_message as m')
        .leftJoin('fw_users as su', 'su.user_id', 'm.sender_user_id')
        .leftJoin('fw_users as ru', 'ru.user_id', 'm.recipient_user_id');

    if (folder === 'inbox') {
        q = q
            .where('m.recipient_user_id', me)
            .where('m.status', 'sent')
            .where('m.recipient_folder', 'inbox');
    } else if (folder === 'sent') {
        q = q.where('m.sender_user_id', me).where('m.status', 'sent').where('m.sender_folder', 'sent');
    } else if (folder === 'drafts') {
        q = q.where('m.sender_user_id', me).where('m.status', 'draft').where('m.draft_trash', 0);
    } else if (folder === 'archive') {
        q = q
            .where('m.recipient_user_id', me)
            .where('m.status', 'sent')
            .where('m.recipient_folder', 'archive');
    } else if (folder === 'spam') {
        q = q
            .where('m.recipient_user_id', me)
            .where('m.status', 'sent')
            .where('m.recipient_folder', 'spam');
    } else if (folder === 'trash') {
        q = q.where((b) => {
            void b
                .where((b2) => {
                    void b2
                        .where('m.recipient_user_id', me)
                        .where('m.status', 'sent')
                        .where('m.recipient_folder', 'trash');
                })
                .orWhere((b2) => {
                    void b2.where('m.sender_user_id', me).where('m.status', 'sent').where('m.sender_folder', 'trash');
                })
                .orWhere((b2) => {
                    void b2.where('m.sender_user_id', me).where('m.status', 'draft').where('m.draft_trash', 1);
                });
        });
    }

    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        q = q.andWhere((b) => {
            void b
                .where('m.subject', 'like', like)
                .orWhere('m.body', 'like', like)
                .orWhere('su.nama', 'like', like)
                .orWhere('su.username', 'like', like)
                .orWhere('ru.nama', 'like', like)
                .orWhere('ru.username', 'like', like);
        });
    }
    if (category !== '') {
        q = q.andWhere('m.category', category);
    }

    const countRow = await q.clone().clearSelect().clearOrder().countDistinct('m.id as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);

    const rawRows = await q
        .clone()
        .select(
            'm.id',
            'm.subject',
            'm.body',
            'm.status',
            'm.read_at',
            'm.recipient_folder',
            'm.sender_folder',
            'm.draft_trash',
            'm.starred_recipient',
            'm.starred_sender',
            'm.category',
            'm.created_at',
            'm.sender_user_id',
            'm.recipient_user_id',
            'su.nama as sender_nama',
            'su.username as sender_username',
            'ru.nama as recipient_nama',
            'ru.username as recipient_username',
        )
        .orderBy('m.created_at', 'desc')
        .limit(limit)
        .offset((page - 1) * limit);

    const result = (rawRows as Record<string, unknown>[]).map((r) => {
        const sender = String(r.sender_user_id ?? '');
        const recipient = r.recipient_user_id !== null && r.recipient_user_id !== undefined ? String(r.recipient_user_id) : '';
        const unread =
            folder === 'inbox' &&
            String(r.status) === 'sent' &&
            r.read_at === null &&
            recipient === me;

        let starred = false;
        if (sender === me && String(r.status) === 'sent') {
            starred = Number(r.starred_sender) === 1;
        } else if (recipient === me && String(r.status) === 'sent') {
            starred = Number(r.starred_recipient) === 1;
        } else if (String(r.status) === 'draft') {
            starred = Number(r.starred_sender) === 1;
        }

        return {
            id: r.id,
            subject: r.subject ?? '',
            preview: previewBody(r.body),
            status: r.status,
            read_at: r.read_at ?? null,
            category: r.category ?? null,
            created_at: r.created_at ?? null,
            sender_user_id: r.sender_user_id,
            recipient_user_id: r.recipient_user_id ?? null,
            sender_label: trim(r.sender_nama) || trim(r.sender_username) || String(r.sender_user_id ?? ''),
            recipient_label:
                trim(r.recipient_nama) || trim(r.recipient_username) || String(r.recipient_user_id ?? '') || '—',
            unread: Boolean(unread),
            starred,
        };
    });

    return { result, ...listMeta(page, limit, total) };
}

/** Jalankan aksi massal pada banyak pesan milik user aktif. */
async function dataBulk(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    /** Daftar id pesan yang dipilih user pada daftar inbox. */
    const ids = Array.isArray(params.ids)
        ? params.ids.map((x) => Number(x)).filter((x) => Number.isFinite(x) && x > 0)
        : [];
    /** Jenis operasi massal yang diminta dari frontend. */
    const op = trim(params.op).toLowerCase();
    /** Target folder untuk operasi move massal. */
    const target = trim(params.target).toLowerCase();
    if (ids.length === 0) {
        throw new Error('ERR_VALIDATE_422: ids wajib');
    }
    const uniqueIds = Array.from(new Set(ids));
    let ok = 0;
    const failed: Array<{ id: number; reason: string }> = [];
    let summaryChanged = false;
    for (const id of uniqueIds) {
        try {
            if (op === 'mark_read') {
                await dataMarkRead(knex, ctx, { id }, { skipSummaryPublish: true });
                ok += 1;
                summaryChanged = true;
                continue;
            }
            if (op === 'star') {
                await dataStar(knex, ctx, { id, starred: true });
                ok += 1;
                continue;
            }
            if (op === 'unstar') {
                await dataStar(knex, ctx, { id, starred: false });
                ok += 1;
                continue;
            }
            if (op === 'move') {
                if (target === '') throw new Error('ERR_VALIDATE_422: target wajib untuk move');
                await dataMove(knex, ctx, { id, target }, { skipSummaryPublish: true });
                ok += 1;
                summaryChanged = true;
                continue;
            }
            throw new Error('ERR_VALIDATE_422: op bulk tidak valid');
        } catch (e) {
            failed.push({ id, reason: e instanceof Error ? e.message : String(e) });
        }
    }
    if (summaryChanged) {
        publishInboxSummaryChanged(ctx.userId, op === 'move' && target !== '' ? target : 'inbox');
    }
    return {
        ok,
        total: uniqueIds.length,
        failed_count: failed.length,
        failed,
    };
}

async function dataGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const id = numParam(params.id ?? params.message_id, 0);
    if (id <= 0) {
        throw new Error('ERR_VALIDATE_422: id wajib');
    }
    await assertMessageRow(knex, id, ctx.userId);

    const row = await knex('fw_inbox_message as m')
        .leftJoin('fw_users as su', 'su.user_id', 'm.sender_user_id')
        .leftJoin('fw_users as ru', 'ru.user_id', 'm.recipient_user_id')
        .where('m.id', id)
        .select(
            'm.id',
            'm.sender_user_id',
            'm.recipient_user_id',
            'm.subject',
            'm.body',
            'm.status',
            'm.read_at',
            'm.recipient_folder',
            'm.sender_folder',
            'm.draft_trash',
            'm.starred_recipient',
            'm.starred_sender',
            'm.category',
            'm.meta',
            'm.created_at',
            'm.updated_at',
            'su.nama as sender_nama',
            'su.username as sender_username',
            'ru.nama as recipient_nama',
            'ru.username as recipient_username',
        )
        .first();

    const r = row as Record<string, unknown>;
    const recipients = await loadMessageRecipients(knex, r);
    const recipientUserIds = recipients.map((x) => x.user_id);
    return {
        message: {
            id: r.id,
            sender_user_id: r.sender_user_id,
            recipient_user_id: r.recipient_user_id ?? null,
            recipient_user_ids: recipientUserIds,
            recipients,
            subject: r.subject ?? '',
            body: sanitizeRichHtml(r.body ?? ''),
            status: r.status,
            read_at: r.read_at ?? null,
            recipient_folder: r.recipient_folder,
            sender_folder: r.sender_folder,
            draft_trash: r.draft_trash,
            starred_recipient: Number(r.starred_recipient) === 1,
            starred_sender: Number(r.starred_sender) === 1,
            category: r.category ?? null,
            created_at: r.created_at ?? null,
            updated_at: r.updated_at ?? null,
            sender: {
                nama: r.sender_nama ?? '',
                username: r.sender_username ?? '',
            },
            recipient: {
                nama: r.recipient_nama ?? '',
                username: r.recipient_username ?? '',
            },
        },
    };
}

async function dataSummary(knex: Knex, ctx: Ctx, _params: Record<string, unknown>) {
    const me = ctx.userId;

    const base = () => knex('fw_inbox_message');

    const inboxUnread = await base()
        .where({ recipient_user_id: me, status: 'sent', recipient_folder: 'inbox' })
        .whereNull('read_at')
        .count('* as c')
        .first()
        .then((x) => Number((x as Record<string, unknown> | undefined)?.c ?? 0));

    const inboxTotal = await base()
        .where({ recipient_user_id: me, status: 'sent', recipient_folder: 'inbox' })
        .count('* as c')
        .first()
        .then((x) => Number((x as Record<string, unknown> | undefined)?.c ?? 0));

    const sent = await base()
        .where({ sender_user_id: me, status: 'sent', sender_folder: 'sent' })
        .count('* as c')
        .first()
        .then((x) => Number((x as Record<string, unknown> | undefined)?.c ?? 0));

    const drafts = await base()
        .where({ sender_user_id: me, status: 'draft', draft_trash: 0 })
        .count('* as c')
        .first()
        .then((x) => Number((x as Record<string, unknown> | undefined)?.c ?? 0));

    const archive = await base()
        .where({ recipient_user_id: me, status: 'sent', recipient_folder: 'archive' })
        .count('* as c')
        .first()
        .then((x) => Number((x as Record<string, unknown> | undefined)?.c ?? 0));

    const spam = await base()
        .where({ recipient_user_id: me, status: 'sent', recipient_folder: 'spam' })
        .count('* as c')
        .first()
        .then((x) => Number((x as Record<string, unknown> | undefined)?.c ?? 0));

    const trash =
        (await base()
            .where('recipient_user_id', me)
            .where('status', 'sent')
            .where('recipient_folder', 'trash')
            .count('* as c')
            .first()
            .then((x) => Number((x as Record<string, unknown> | undefined)?.c ?? 0))) +
        (await base()
            .where('sender_user_id', me)
            .where('status', 'sent')
            .where('sender_folder', 'trash')
            .count('* as c')
            .first()
            .then((x) => Number((x as Record<string, unknown> | undefined)?.c ?? 0))) +
        (await base()
            .where({ sender_user_id: me, status: 'draft', draft_trash: 1 })
            .count('* as c')
            .first()
            .then((x) => Number((x as Record<string, unknown> | undefined)?.c ?? 0)));

    return {
        result: {
            inbox_unread: inboxUnread,
            inbox_total: inboxTotal,
            sent,
            drafts,
            archive,
            spam,
            trash,
        },
    };
}

async function assertRecipientActive(knex: Knex, peerId: string): Promise<void> {
    const peer = await knex('fw_users').where({ user_id: peerId, active: 1 }).first();
    if (peer === undefined) {
        throw new Error('ERR_VALIDATE_422: penerima tidak ditemukan');
    }
}

/** Parse meta JSON pesan (Knex pg bisa object atau string). */
function parseMetaJson(raw: unknown): Record<string, unknown> {
    if (raw == null) return {};
    if (typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
    if (typeof raw === 'string' && raw.trim() !== '') {
        try {
            const parsed = JSON.parse(raw) as unknown;
            return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
                ? (parsed as Record<string, unknown>)
                : {};
        } catch {
            return {};
        }
    }
    return {};
}

/** Gabungkan recipient_user_ids dari payload, meta draf, atau kolom tunggal. */
function parseRecipientUserIds(
    params: Record<string, unknown>,
    ctx: Ctx,
    fallbackSingle: unknown = '',
    fallbackMeta: Record<string, unknown> = {},
): string[] {
    const fromArray = Array.isArray(params.recipient_user_ids)
        ? params.recipient_user_ids.map((x) => trim(x)).filter(Boolean)
        : [];
    const metaIds = Array.isArray(fallbackMeta.recipient_user_ids)
        ? fallbackMeta.recipient_user_ids.map((x) => trim(x)).filter(Boolean)
        : [];
    const single = trim(params.recipient_user_id !== undefined ? params.recipient_user_id : fallbackSingle);
    const merged =
        fromArray.length > 0 ? fromArray : metaIds.length > 0 ? metaIds : single !== '' ? [single] : [];
    return Array.from(new Set(merged)).filter((id) => id !== ctx.userId);
}

/** Validasi semua penerima aktif dan bukan diri sendiri. */
async function validateRecipientIds(knex: Knex, ctx: Ctx, ids: string[]): Promise<void> {
    if (ids.length === 0) {
        throw new Error('ERR_VALIDATE_422: penerima wajib dan tidak boleh diri sendiri');
    }
    for (const id of ids) {
        if (id === ctx.userId) {
            throw new Error('ERR_VALIDATE_422: penerima tidak boleh diri sendiri');
        }
        await assertRecipientActive(knex, id);
    }
}

/** Simpan daftar penerima multi pada meta draf (single penerima tidak perlu array). */
function buildDraftMeta(existingMeta: unknown, recipientIds: string[]): Record<string, unknown> | null {
    const base = parseMetaJson(existingMeta);
    if (recipientIds.length <= 1) {
        const next = { ...base };
        delete next.recipient_user_ids;
        return Object.keys(next).length > 0 ? next : null;
    }
    return { ...base, recipient_user_ids: recipientIds };
}

/** Salin lampiran draf ke pesan terkirim baru (fan-out multi penerima). */
async function cloneAttachmentsToMessage(
    knex: Knex,
    fromMessageId: number,
    toMessageId: number,
    userId: string,
): Promise<void> {
    const rows = await knex('fw_inbox_message_attachment').where({ message_id: fromMessageId });
    if (rows.length === 0) return;
    const now = new Date();
    for (const att of rows as Record<string, unknown>[]) {
        await knex('fw_inbox_message_attachment').insert({
            message_id: toMessageId,
            file_name: att.file_name,
            mime_type: att.mime_type,
            file_size: att.file_size,
            file_data: att.file_data,
            created_by: userId,
            created_at: now,
            updated_at: now,
        });
    }
}

/** Muat profil singkat semua penerima (termasuk multi dari meta). */
async function loadMessageRecipients(
    knex: Knex,
    row: Record<string, unknown>,
): Promise<Array<{ user_id: string; nama: string; username: string }>> {
    const meta = parseMetaJson(row.meta);
    let ids: string[] = [];
    if (Array.isArray(meta.recipient_user_ids) && meta.recipient_user_ids.length > 0) {
        ids = meta.recipient_user_ids.map((x) => trim(x)).filter(Boolean);
    } else if (row.recipient_user_id != null && trim(row.recipient_user_id) !== '') {
        ids = [trim(row.recipient_user_id)];
    }
    const uniqueIds = Array.from(new Set(ids));
    if (uniqueIds.length === 0) return [];
    const users = (await knex('fw_users')
        .whereIn('user_id', uniqueIds)
        .select('user_id', 'nama', 'username')) as Record<string, unknown>[];
    const byId = new Map(users.map((u) => [String(u.user_id), u]));
    return uniqueIds.map((userId) => {
        const u = byId.get(userId);
        return {
            user_id: userId,
            nama: trim(u?.nama) || userId,
            username: trim(u?.username),
        };
    });
}

async function dataInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const mode = trim(params.mode).toLowerCase();
    const subject = trim(params.subject);
    const bodyRaw = trim(params.body);
    const body = bodyRaw === '' ? '' : sanitizeRichHtml(bodyRaw);
    const category = trim(params.category);
    const recipientIds = parseRecipientUserIds(params, ctx);
    const primaryRecipient = recipientIds[0] ?? null;

    if (subject !== '' && subject.length > 512) {
        throw new Error('ERR_VALIDATE_422: subjek terlalu panjang');
    }

    const now = new Date();

    if (mode === 'draft') {
        if (recipientIds.length > 0) {
            await validateRecipientIds(knex, ctx, recipientIds);
        }
        const [ins] = await knex('fw_inbox_message').insert({
            sender_user_id: ctx.userId,
            recipient_user_id: primaryRecipient,
            subject: subject === '' ? '(Tanpa subjek)' : subject,
            body: body === '' ? null : body,
            status: 'draft',
            read_at: null,
            recipient_folder: 'inbox',
            sender_folder: 'sent',
            draft_trash: 0,
            starred_recipient: 0,
            starred_sender: 0,
            category: category === '' ? null : category,
            meta: buildDraftMeta(null, recipientIds),
            created_at: now,
            updated_at: now,
        });
        const newId = typeof ins === 'number' ? ins : Number(ins);
        return { id: newId, status: 'draft', recipient_count: recipientIds.length };
    }

    if (mode === 'send') {
        await validateRecipientIds(knex, ctx, recipientIds);
        const sentIds: number[] = [];
        for (const recipientUserId of recipientIds) {
            const [ins] = await knex('fw_inbox_message').insert({
                sender_user_id: ctx.userId,
                recipient_user_id: recipientUserId,
                subject: subject === '' ? '(Tanpa subjek)' : subject,
                body: body === '' ? null : body,
                status: 'sent',
                read_at: null,
                recipient_folder: 'inbox',
                sender_folder: 'sent',
                draft_trash: 0,
                starred_recipient: 0,
                starred_sender: 0,
                category: category === '' ? null : category,
                created_at: now,
                updated_at: now,
            });
            const newId = typeof ins === 'number' ? ins : Number(ins);
            sentIds.push(newId);
            publishFwRealtimeEvent(
                { userId: recipientUserId, channel: 'inbox' },
                'inbox.message.new',
                { id: newId, subject: subject === '' ? '(Tanpa subjek)' : subject },
            );
        }
        return {
            id: sentIds[0] ?? null,
            ids: sentIds,
            sent_count: sentIds.length,
            status: 'sent',
        };
    }

    throw new Error('ERR_VALIDATE_422: mode harus draft atau send');
}

async function dataUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const id = numParam(params.id, 0);
    if (id <= 0) {
        throw new Error('ERR_VALIDATE_422: id wajib');
    }
    const row = await assertMessageRow(knex, id, ctx.userId);
    if (String(row.status) !== 'draft' || String(row.sender_user_id) !== ctx.userId) {
        throw new Error('ERR_VALIDATE_422: hanya draf milik Anda yang dapat diubah');
    }

    const subject = trim(params.subject);
    const bodyRaw = trim(params.body);
    const body = bodyRaw === '' ? '' : sanitizeRichHtml(bodyRaw);
    const category = trim(params.category);
    const recipientIds = parseRecipientUserIds(params, ctx, row.recipient_user_id, parseMetaJson(row.meta));
    const primaryRecipient = recipientIds[0] ?? null;

    if (recipientIds.length > 0) {
        await validateRecipientIds(knex, ctx, recipientIds);
    }

    await knex('fw_inbox_message')
        .where({ id })
        .update({
            subject: subject === '' ? '(Tanpa subjek)' : subject,
            body: body === '' ? null : body,
            recipient_user_id: primaryRecipient,
            category: category === '' ? null : category,
            meta: buildDraftMeta(row.meta, recipientIds),
            updated_at: new Date(),
        });

    return { ok: true, recipient_count: recipientIds.length };
}

async function dataSend(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const id = numParam(params.id, 0);
    if (id <= 0) {
        throw new Error('ERR_VALIDATE_422: id wajib');
    }
    const row = await assertMessageRow(knex, id, ctx.userId);
    if (String(row.status) !== 'draft' || String(row.sender_user_id) !== ctx.userId) {
        throw new Error('ERR_VALIDATE_422: hanya draf milik Anda yang dapat dikirim');
    }

    const recipientIds = parseRecipientUserIds(params, ctx, row.recipient_user_id, parseMetaJson(row.meta));
    await validateRecipientIds(knex, ctx, recipientIds);

    const subject = trim(params.subject !== undefined ? params.subject : row.subject);
    const bodyRaw = trim(params.body !== undefined ? params.body : row.body);
    const body = bodyRaw === '' ? '' : sanitizeRichHtml(bodyRaw);
    const category = row.category ?? null;
    const now = new Date();

    if (recipientIds.length === 1) {
        await knex('fw_inbox_message')
            .where({ id })
            .update({
                recipient_user_id: recipientIds[0],
                subject: subject === '' ? '(Tanpa subjek)' : subject,
                body: body === '' ? null : body,
                status: 'sent',
                read_at: null,
                recipient_folder: 'inbox',
                sender_folder: 'sent',
                draft_trash: 0,
                meta: buildDraftMeta(row.meta, recipientIds),
                updated_at: now,
            });
        return { ok: true, sent_count: 1, ids: [id] };
    }

    const sentIds: number[] = [];
    for (let i = 0; i < recipientIds.length; i += 1) {
        const recipientUserId = recipientIds[i];
        if (i === 0) {
            await knex('fw_inbox_message')
                .where({ id })
                .update({
                    recipient_user_id: recipientUserId,
                    subject: subject === '' ? '(Tanpa subjek)' : subject,
                    body: body === '' ? null : body,
                    status: 'sent',
                    read_at: null,
                    recipient_folder: 'inbox',
                    sender_folder: 'sent',
                    draft_trash: 0,
                    meta: null,
                    updated_at: now,
                });
            sentIds.push(id);
            continue;
        }
        const [ins] = await knex('fw_inbox_message').insert({
            sender_user_id: ctx.userId,
            recipient_user_id: recipientUserId,
            subject: subject === '' ? '(Tanpa subjek)' : subject,
            body: body === '' ? null : body,
            status: 'sent',
            read_at: null,
            recipient_folder: 'inbox',
            sender_folder: 'sent',
            draft_trash: 0,
            starred_recipient: 0,
            starred_sender: 0,
            category,
            created_at: now,
            updated_at: now,
        });
        const newId = typeof ins === 'number' ? ins : Number(ins);
        await cloneAttachmentsToMessage(knex, id, newId, ctx.userId);
        sentIds.push(newId);
    }

    return { ok: true, sent_count: sentIds.length, ids: sentIds };
}

async function dataMarkRead(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
    options?: { skipSummaryPublish?: boolean },
) {
    const id = numParam(params.id, 0);
    if (id <= 0) {
        throw new Error('ERR_VALIDATE_422: id wajib');
    }
    const row = await assertMessageRow(knex, id, ctx.userId);
    if (String(row.status) !== 'sent' || String(row.recipient_user_id) !== ctx.userId) {
        throw new Error('ERR_VALIDATE_422: hanya penerima yang dapat menandai dibaca');
    }
    const now = new Date();
    await knex('fw_inbox_message')
        .where({ id })
        .update({ read_at: now, updated_at: now });

    if (!options?.skipSummaryPublish) {
        publishInboxSummaryChanged(ctx.userId, 'inbox');
    }
    return { ok: true };
}

async function dataStar(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const id = numParam(params.id, 0);
    const starred = params.starred === true || params.starred === 1 || params.starred === '1';
    if (id <= 0) {
        throw new Error('ERR_VALIDATE_422: id wajib');
    }
    const row = await assertMessageRow(knex, id, ctx.userId);

    const patch: Record<string, unknown> = { updated_at: new Date() };
    if (String(row.recipient_user_id) === ctx.userId && String(row.status) === 'sent') {
        patch.starred_recipient = starred ? 1 : 0;
    } else if (String(row.sender_user_id) === ctx.userId) {
        patch.starred_sender = starred ? 1 : 0;
    } else {
        throw new Error('ERR_RBAC_403: tidak diizinkan');
    }

    await knex('fw_inbox_message').where({ id }).update(patch);
    return { ok: true };
}

async function dataMove(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
    options?: { skipSummaryPublish?: boolean },
) {
    const id = numParam(params.id, 0);
    const target = trim(params.target).toLowerCase();
    if (id <= 0 || target === '') {
        throw new Error('ERR_VALIDATE_422: id dan target wajib');
    }

    const row = await assertMessageRow(knex, id, ctx.userId);
    const now = new Date();
    /** Folder hint untuk event summary — client tetap reload penuh via HTTP. */
    let summaryFolder = 'inbox';

    if (String(row.status) === 'draft') {
        if (String(row.sender_user_id) !== ctx.userId) {
            throw new Error('ERR_RBAC_403: tidak diizinkan');
        }
        if (target === 'trash') {
            await knex('fw_inbox_message').where({ id }).update({ draft_trash: 1, updated_at: now });
            summaryFolder = 'trash';
            if (!options?.skipSummaryPublish) {
                publishInboxSummaryChanged(ctx.userId, summaryFolder);
            }
            return { ok: true };
        }
        if (target === 'restore' || target === 'inbox') {
            await knex('fw_inbox_message').where({ id }).update({ draft_trash: 0, updated_at: now });
            summaryFolder = 'drafts';
            if (!options?.skipSummaryPublish) {
                publishInboxSummaryChanged(ctx.userId, summaryFolder);
            }
            return { ok: true };
        }
        throw new Error('ERR_VALIDATE_422: target tidak valid untuk draf');
    }

    if (String(row.sender_user_id) === ctx.userId && String(row.status) === 'sent') {
        if (target === 'trash_sent') {
            await knex('fw_inbox_message')
                .where({ id })
                .update({ sender_folder: 'trash', updated_at: now });
            summaryFolder = 'sent';
            if (!options?.skipSummaryPublish) {
                publishInboxSummaryChanged(ctx.userId, summaryFolder);
            }
            return { ok: true };
        }
        if (target === 'restore_sent') {
            await knex('fw_inbox_message')
                .where({ id })
                .update({ sender_folder: 'sent', updated_at: now });
            summaryFolder = 'sent';
            if (!options?.skipSummaryPublish) {
                publishInboxSummaryChanged(ctx.userId, summaryFolder);
            }
            return { ok: true };
        }
    }

    if (String(row.recipient_user_id) === ctx.userId && String(row.status) === 'sent') {
        const allowed = new Set(['inbox', 'archive', 'spam', 'trash']);
        if (!allowed.has(target)) {
            throw new Error('ERR_VALIDATE_422: target folder tidak valid');
        }
        await knex('fw_inbox_message')
            .where({ id })
            .update({ recipient_folder: target, updated_at: now });
        summaryFolder = target;
        if (!options?.skipSummaryPublish) {
            publishInboxSummaryChanged(ctx.userId, summaryFolder);
        }
        return { ok: true };
    }

    throw new Error('ERR_VALIDATE_422: tidak dapat memindahkan pesan ini');
}

async function dataDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const id = numParam(params.id, 0);
    if (id <= 0) {
        throw new Error('ERR_VALIDATE_422: id wajib');
    }
    const row = await assertMessageRow(knex, id, ctx.userId);
    if (String(row.status) !== 'draft' || String(row.sender_user_id) !== ctx.userId) {
        throw new Error('ERR_VALIDATE_422: hanya draf yang dapat dihapus permanen');
    }
    await knex('fw_inbox_message').where({ id }).delete();
    publishInboxSummaryChanged(ctx.userId, 'drafts');
    return { ok: true };
}

/** Decode payload base64 ke Buffer bytea PostgreSQL. */
function decodeBase64(input: string): Buffer {
    const cleaned = input.includes(',') ? input.slice(input.indexOf(',') + 1) : input;
    const b64 = cleaned.replace(/\s+/g, '');
    if (b64 === '') throw new Error('ERR_VALIDATE_422: konten file kosong');
    try {
        return Buffer.from(b64, 'base64');
    } catch {
        throw new Error('ERR_VALIDATE_422: format base64 tidak valid');
    }
}

/** Akses pesan untuk lampiran: sender/recipient pada status sent, sender pada draft. */
async function assertAttachmentAccess(
    knex: Knex,
    userId: string,
    messageId: number,
): Promise<{ row: Record<string, unknown>; sender: string; recipient: string }> {
    const row = await assertMessageRow(knex, messageId, userId);
    const sender = String(row.sender_user_id ?? '');
    const recipient =
        row.recipient_user_id !== null && row.recipient_user_id !== undefined ? String(row.recipient_user_id) : '';
    if (String(row.status) === 'draft' && sender !== userId) {
        throw new Error('ERR_RBAC_403: hanya pemilik draf dapat mengakses lampiran');
    }
    return { row, sender, recipient };
}

/** Daftar lampiran pada pesan tertentu. */
async function attachmentList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const messageId = numParam(params.message_id ?? params.id, 0);
    if (messageId <= 0) throw new Error('ERR_VALIDATE_422: message_id wajib');
    await assertAttachmentAccess(knex, ctx.userId, messageId);
    const rows = await knex('fw_inbox_message_attachment as a')
        .leftJoin('fw_users as u', 'u.user_id', 'a.created_by')
        .where('a.message_id', messageId)
        .select(
            'a.id',
            'a.message_id',
            'a.file_name',
            'a.mime_type',
            'a.file_size',
            'a.created_by',
            'a.created_at',
            'u.nama as created_by_nama',
            'u.username as created_by_username',
        )
        .orderBy('a.id', 'asc');
    return {
        result: rows,
        ...listMeta(1, Math.max(rows.length, 1), rows.length),
    };
}

/** Tambah lampiran baru ke draf/surat milik user saat ini. */
async function attachmentInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const messageId = numParam(params.message_id ?? params.id, 0);
    const fileName = trim(params.file_name);
    const mimeType = trim(params.mime_type);
    const fileContent = trim(params.file_content ?? params.file_base64);
    if (messageId <= 0) throw new Error('ERR_VALIDATE_422: message_id wajib');
    if (fileName === '') throw new Error('ERR_VALIDATE_422: file_name wajib');
    if (fileContent === '') throw new Error('ERR_VALIDATE_422: file_content wajib');
    const { row, sender } = await assertAttachmentAccess(knex, ctx.userId, messageId);
    if (sender !== ctx.userId) {
        throw new Error('ERR_RBAC_403: hanya pengirim yang dapat menambah lampiran');
    }
    const bin = decodeBase64(fileContent);
    const maxBytes = 10 * 1024 * 1024;
    if (bin.length > maxBytes) {
        throw new Error('ERR_VALIDATE_422: ukuran lampiran melebihi 10MB');
    }
    const now = new Date();
    const inserted = await knex('fw_inbox_message_attachment')
        .insert({
            message_id: messageId,
            file_name: fileName.slice(0, 512),
            mime_type: mimeType === '' ? null : mimeType.slice(0, 255),
            file_size: bin.length,
            file_data: bin,
            created_by: ctx.userId,
            created_at: now,
            updated_at: now,
        })
        .returning(['id', 'message_id', 'file_name', 'mime_type', 'file_size', 'created_by', 'created_at']);
    if (String(row.status) === 'draft') {
        await knex('fw_inbox_message')
            .where({ id: messageId })
            .update({ updated_at: now });
    }
    const first = Array.isArray(inserted) ? inserted[0] : inserted;
    return first ?? { ok: true };
}

/** Hapus lampiran dari pesan (khusus pengirim). */
async function attachmentDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const id = numParam(params.id ?? params.attachment_id, 0);
    if (id <= 0) throw new Error('ERR_VALIDATE_422: attachment id wajib');
    const row = await knex('fw_inbox_message_attachment').where({ id }).first();
    if (row === undefined) throw new Error('ERR_VALIDATE_422: lampiran tidak ditemukan');
    const messageId = Number((row as Record<string, unknown>).message_id ?? 0);
    const access = await assertAttachmentAccess(knex, ctx.userId, messageId);
    if (access.sender !== ctx.userId) {
        throw new Error('ERR_RBAC_403: hanya pengirim yang dapat menghapus lampiran');
    }
    await knex('fw_inbox_message_attachment').where({ id }).delete();
    return { ok: true };
}

/** Ambil lampiran untuk unduhan frontend (base64 + metadata). */
async function attachmentDownload(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const id = numParam(params.id ?? params.attachment_id, 0);
    if (id <= 0) throw new Error('ERR_VALIDATE_422: attachment id wajib');
    const row = await knex('fw_inbox_message_attachment').where({ id }).first();
    if (row === undefined) throw new Error('ERR_VALIDATE_422: lampiran tidak ditemukan');
    const r = row as Record<string, unknown>;
    const messageId = Number(r.message_id ?? 0);
    await assertAttachmentAccess(knex, ctx.userId, messageId);
    const data = Buffer.isBuffer(r.file_data)
        ? r.file_data.toString('base64')
        : Buffer.from(String(r.file_data ?? ''), 'binary').toString('base64');
    return {
        id: r.id,
        message_id: r.message_id,
        file_name: r.file_name,
        mime_type: r.mime_type ?? 'application/octet-stream',
        file_size: Number(r.file_size ?? data.length),
        file_content: data,
    };
}

async function userSearch(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const keyword = trim(params.keyword);
    const page = Math.max(numParam(params.page, 1), 1);
    const limit = Math.min(Math.max(numParam(params.limit, 15), 1), 50);
    if (keyword.length < 2) {
        return { result: [], ...listMeta(page, limit, 0) };
    }

    const like = `%${escapeLikeFragment(keyword)}%`;
    const q = knex('fw_users')
        .where({ active: 1 })
        .whereNot('user_id', ctx.userId)
        .andWhere((b) => {
            void b.where('nama', 'like', like).orWhere('username', 'like', like).orWhere('email', 'like', like);
        });

    const countRow = await q.clone().count('* as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);
    const rows = await q
        .clone()
        .orderBy('nama')
        .limit(limit)
        .offset((page - 1) * limit)
        .select('user_id', 'username', 'nama', 'email', 'avatar');

    return { result: rows, ...listMeta(page, limit, total) };
}

const fwInboxMessageModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'data.get':
                return dataGet(knex, ctx, params);
            case 'data.summary':
                return dataSummary(knex, ctx, params);
            case 'data.insert':
                return dataInsert(knex, ctx, params);
            case 'data.update':
                return dataUpdate(knex, ctx, params);
            case 'data.send':
                return dataSend(knex, ctx, params);
            case 'data.mark_read':
                return dataMarkRead(knex, ctx, params);
            case 'data.star':
                return dataStar(knex, ctx, params);
            case 'data.move':
                return dataMove(knex, ctx, params);
            case 'data.delete':
                return dataDelete(knex, ctx, params);
            case 'data.bulk':
                return dataBulk(knex, ctx, params);
            case 'attachment.list':
                return attachmentList(knex, ctx, params);
            case 'attachment.insert':
                return attachmentInsert(knex, ctx, params);
            case 'attachment.delete':
                return attachmentDelete(knex, ctx, params);
            case 'attachment.download':
                return attachmentDownload(knex, ctx, params);
            case 'user.search':
                return userSearch(knex, ctx, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default fwInboxMessageModule;
