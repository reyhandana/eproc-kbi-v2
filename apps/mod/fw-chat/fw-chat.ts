import type { Knex } from 'knex';
import { escapeLikeFragment } from '../_shared/fwModuleHelpers.js';
import { createFwNotifikasi } from '../_shared/fwNotifikasiHelper.js';
import { publishFwRealtimeEvent } from '../_shared/fwRealtimePublish.js';
import {
    copyChatAttachmentForForward,
    insertChatAttachment,
    loadAttachmentsByMessageIds,
    parseChatAttachmentInputs,
    readChatAttachmentFile,
    saveChatAttachmentFile,
    summarizeAttachmentsForPreview,
    type ChatAttachmentRow,
} from './fw-chat-attachment.js';
import {
    decodeGroupAvatarUpload,
    deleteGroupAvatarFile,
    saveGroupAvatarImage,
} from './fw-chat-group-avatar.js';
import { isChatModuleOpen, updateChatModulePresence } from './fw-chat-presence.js';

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

function numParam(v: unknown, def = 0): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : def;
}

/** Ambil id baris dari hasil insert Postgres (`.returning('id')`). */
function extractInsertId(inserted: unknown): number {
    const insRow = Array.isArray(inserted) ? inserted[0] : inserted;

    return typeof insRow === 'object' && insRow !== null && 'id' in insRow
        ? Number((insRow as Record<string, unknown>).id)
        : Number(insRow);
}

/** Normalisasi timestamp UTC dari DB/API ke ISO 8601 (suffix Z). */
function toIsoUtc(value: unknown): string | null {
    if (value == null || value === '') return null;
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value.toISOString();
    }
    const s = String(value).trim();
    if (!s) return null;
    if (/[zZ]$/.test(s) || /[+-]\d{2}(:\d{2})?$/.test(s)) {
        const d = new Date(s);
        return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        const d = new Date(`${s}T00:00:00.000Z`);
        return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }
    const normalized = s.includes('T') ? s : s.replace(' ', 'T');
    const d = new Date(`${normalized}Z`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function listMeta(page: number, limit: number, total: number) {
    return {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit) || 1,
    };
}

async function assertParticipant(knex: Knex, conversationId: number, userId: string): Promise<void> {
    const row = await knex('fw_chat_participant as p')
        .join('fw_chat_conversation as c', 'c.id', 'p.conversation_id')
        .where({
            'p.conversation_id': conversationId,
            'p.user_id': userId,
        })
        .whereNull('p.left_at')
        .first();
    if (row === undefined) {
        throw new Error('ERR_RBAC_403: Anda bukan peserta percakapan ini');
    }
}

/** Cek otoritas action modul fw-chat untuk user (tanpa melempar). */
async function userHasModuleAction(knex: Knex, userId: string, actionId: string): Promise<boolean> {
    const viaUser = await knex('fw_user_has_actions')
        .where({ user_id: userId, module_id: 'fw-chat', action_id: actionId })
        .first();
    if (viaUser !== undefined) {
        return true;
    }

    const viaGroup = await knex('fw_group_has_users as ghu')
        .join('fw_group_has_actions as gha', 'ghu.group_id', 'gha.group_id')
        .where('ghu.user_id', userId)
        .where('gha.module_id', 'fw-chat')
        .where('gha.action_id', actionId)
        .first();

    return viaGroup !== undefined;
}

/** Parse daftar user_id unik dari payload array. */
function parseUserIdList(params: Record<string, unknown>): string[] {
    const raw = params.member_user_ids ?? params.user_ids;
    if (!Array.isArray(raw)) {
        return [];
    }

    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of raw) {
        const uid = trim(item);
        if (uid !== '' && !seen.has(uid)) {
            seen.add(uid);
            out.push(uid);
        }
    }

    return out;
}

/** Pastikan percakapan ada dan bertipe grup. */
async function assertGroupConversation(knex: Knex, conversationId: number): Promise<Record<string, unknown>> {
    const conv = await knex('fw_chat_conversation').where({ id: conversationId }).first();
    if (conv === undefined) {
        throw new Error('ERR_VALIDATE_422: percakapan tidak ditemukan');
    }
    if (String((conv as Record<string, unknown>).kind ?? '') !== 'group') {
        throw new Error('ERR_VALIDATE_422: bukan percakapan grup');
    }

    return conv as Record<string, unknown>;
}

/** Baris profil fw_chat_group untuk satu conversation. */
async function getChatGroupRow(knex: Knex, conversationId: number): Promise<Record<string, unknown>> {
    const row = await knex('fw_chat_group').where({ conversation_id: conversationId }).first();
    if (row === undefined) {
        throw new Error('ERR_VALIDATE_422: profil grup tidak ditemukan');
    }

    return row as Record<string, unknown>;
}

/** Pastikan user adalah admin grup aktif. */
async function assertGroupAdmin(knex: Knex, conversationId: number, userId: string): Promise<void> {
    await assertParticipant(knex, conversationId, userId);
    const part = await knex('fw_chat_participant')
        .where({ conversation_id: conversationId, user_id: userId })
        .whereNull('left_at')
        .first();
    if (part === undefined || String((part as Record<string, unknown>).role ?? '') !== 'admin') {
        throw new Error('ERR_RBAC_403: Hanya admin grup yang boleh melakukan tindakan ini');
    }
}

/** Jumlah admin aktif dalam grup. */
async function countActiveAdmins(knex: Knex, conversationId: number): Promise<number> {
    const row = await knex('fw_chat_participant')
        .where({ conversation_id: conversationId, role: 'admin' })
        .whereNull('left_at')
        .count('* as c')
        .first();

    return Number((row as Record<string, unknown> | undefined)?.c ?? 0);
}

/** Tambah peserta baru atau aktifkan kembali yang pernah leave. */
async function addOrReactivateParticipant(
    knex: Knex,
    conversationId: number,
    userId: string,
    role: 'member' | 'admin',
    now: Date,
): Promise<'inserted' | 'reactivated' | 'exists'> {
    const existing = await knex('fw_chat_participant')
        .where({ conversation_id: conversationId, user_id: userId })
        .first();
    if (existing !== undefined) {
        const ex = existing as Record<string, unknown>;
        if (ex.left_at === null || ex.left_at === undefined) {
            return 'exists';
        }
        await knex('fw_chat_participant')
            .where({ conversation_id: conversationId, user_id: userId })
            .update({
                role,
                left_at: null,
                joined_at: now,
                updated_at: now,
            });

        return 'reactivated';
    }

    await knex('fw_chat_participant').insert({
        conversation_id: conversationId,
        user_id: userId,
        role,
        joined_at: now,
        created_at: now,
        updated_at: now,
    });

    return 'inserted';
}


/** Daftar user_id peserta aktif satu percakapan — untuk push realtime. */
async function listParticipantUserIds(knex: Knex, conversationId: number): Promise<string[]> {
    const rows = await knex('fw_chat_participant')
        .where({ conversation_id: conversationId })
        .whereNull('left_at')
        .select('user_id');

    return rows
        .map((row) => String((row as Record<string, unknown>).user_id ?? '').trim())
        .filter((uid) => uid !== '');
}

/** Pointer baca peserta lain (untuk read receipt pengirim). */
async function loadOtherParticipantsReadState(
    knex: Knex,
    conversationId: number,
    excludeUserId: string,
): Promise<{ user_id: string; last_read_message_id: number }[]> {
    const rows = await knex('fw_chat_participant')
        .where({ conversation_id: conversationId })
        .whereNull('left_at')
        .whereNot('user_id', excludeUserId)
        .select('user_id', 'last_read_message_id');

    return rows.map((row) => {
        const r = row as Record<string, unknown>;
        const readId =
            r.last_read_message_id !== null && r.last_read_message_id !== undefined
                ? Number(r.last_read_message_id)
                : 0;

        return {
            user_id: String(r.user_id ?? ''),
            last_read_message_id: Number.isFinite(readId) && readId > 0 ? readId : 0,
        };
    });
}

/** Apakah pesan saya sudah dibaca semua peserta lain. */
function isMessageReadByOthers(
    messageId: number,
    senderUserId: string,
    me: string,
    othersRead: { user_id: string; last_read_message_id: number }[],
): boolean {
    if (String(senderUserId) !== me || othersRead.length === 0) {
        return false;
    }

    return othersRead.every((p) => p.last_read_message_id >= messageId);
}

/** Potong teks untuk pratinjau notifikasi header. */
function previewText(s: unknown, maxLen = 120): string {
    const t = trim(s);
    if (t.length <= maxLen) {
        return t;
    }

    return `${t.slice(0, maxLen - 1)}…`;
}

/** Konteks percakapan untuk judul/pesan notifikasi chat. */
async function loadConversationNotifyContext(
    knex: Knex,
    conversationId: number,
): Promise<{ kind: string; convLabel: string }> {
    const conv = await knex('fw_chat_conversation').where({ id: conversationId }).first();
    if (conv === undefined) {
        return { kind: '', convLabel: '' };
    }

    const c = conv as Record<string, unknown>;
    const kind = String(c.kind ?? '');
    let convLabel = trim(c.title);
    if (kind === 'group' && convLabel === '') {
        const g = await knex('fw_chat_group').where({ conversation_id: conversationId }).select('name').first();
        convLabel = trim((g as Record<string, unknown> | undefined)?.name);
    }

    return { kind, convLabel };
}

/** Judul + isi notifikasi chat — format sama untuk pesan baru, mention, forward, dll. */
function buildChatNotificationFields(
    kind: string,
    convLabel: string,
    senderName: string,
    bodyPreview: string,
): { judul: string; pesan: string } {
    const pesan =
        kind === 'group' && convLabel !== '' ? `${senderName}: ${bodyPreview}` : bodyPreview;
    const judul =
        kind === 'group' && convLabel !== '' ? `Pesan baru di ${convLabel}` : `Pesan dari ${senderName}`;

    return { judul, pesan };
}

/** Meta notifikasi chat — selalu sertakan conversation_id (+ flag opsional). */
function buildChatNotificationMeta(
    conversationId: number,
    extra: Record<string, unknown> = {},
): Record<string, unknown> {
    return {
        conversation_id: conversationId,
        ...extra,
    };
}

/** Buat baris fw_notifikasi + push lonceng header untuk peserta selain pengirim. */
async function notifyChatMessageRecipients(
    knex: Knex,
    conversationId: number,
    senderUserId: string,
    message: ReturnType<typeof mapMessageRow>,
    recipientUserIds: string[],
): Promise<void> {
    const { kind, convLabel } = await loadConversationNotifyContext(knex, conversationId);
    const senderName = String(message.sender?.nama ?? message.sender?.username ?? 'Seseorang');
    const bodyPreview = previewText(
        summarizeAttachmentsForPreview(String(message.body ?? ''), message.attachments ?? []),
    );
    const { judul, pesan } = buildChatNotificationFields(kind, convLabel, senderName, bodyPreview);
    const mentionedUserIds = collectMentionedUserIds(
        message.meta?.mentions ?? [],
        recipientUserIds,
        senderUserId,
    );
    const messageId = Number((message as Record<string, unknown>).id ?? 0);

    const targets = recipientUserIds.filter(
        (uid) => uid !== '' && uid !== senderUserId && !isChatModuleOpen(uid),
    );
    await Promise.all(
        targets.map((userId) => {
            const isMentioned = mentionedUserIds.has(userId);

            return createFwNotifikasi(knex, {
                user_id: userId,
                jenis: 'chat',
                judul,
                pesan,
                module_id: 'fw-chat',
                entity_type: 'conversation',
                entity_id: String(conversationId),
                meta: buildChatNotificationMeta(conversationId, {
                    message_id: messageId > 0 ? messageId : undefined,
                    mentioned: isMentioned || undefined,
                    forwarded: message.meta?.forwarded_from ? true : undefined,
                }),
            }).catch(() => undefined);
        }),
    );
}

/** Push event chat ke semua peserta percakapan (channel `chat`). */
function publishChatToParticipants(
    participantUserIds: string[],
    event: string,
    data: unknown,
): void {
    for (const userId of participantUserIds) {
        publishFwRealtimeEvent({ userId, channel: 'chat' }, event, data);
    }
}

type ChatMentionMeta = {
    type: 'user' | 'all';
    user_id?: string;
    username?: string;
};

type ChatReplyPreview = {
    id: number;
    sender_user_id: string;
    body: string;
    sender: { nama: string; username: string };
    deleted?: boolean;
};

type ChatForwardMeta = {
    message_id: number;
    conversation_id: number;
    sender_name: string;
};

/** Parse kolom meta JSON pesan chat ke objek aman. */
function parseMessageMeta(raw: unknown): { mentions: ChatMentionMeta[]; forwarded_from: ChatForwardMeta | null } {
    if (raw == null || raw === '') {
        return { mentions: [], forwarded_from: null };
    }
    let obj: Record<string, unknown>;
    if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
        obj = raw as Record<string, unknown>;
    } else {
        try {
            const parsed = JSON.parse(String(raw)) as unknown;
            obj = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
                ? (parsed as Record<string, unknown>)
                : {};
        } catch {
            return { mentions: [], forwarded_from: null };
        }
    }

    let forwardedFrom: ChatForwardMeta | null = null;
    const fwdRaw = obj.forwarded_from;
    if (fwdRaw !== null && typeof fwdRaw === 'object' && !Array.isArray(fwdRaw)) {
        const f = fwdRaw as Record<string, unknown>;
        const fwdMsgId = numParam(f.message_id, 0);
        const fwdConvId = numParam(f.conversation_id, 0);
        if (fwdMsgId > 0 && fwdConvId > 0) {
            forwardedFrom = {
                message_id: fwdMsgId,
                conversation_id: fwdConvId,
                sender_name: trim(f.sender_name) || 'Pengguna',
            };
        }
    }

    const mentionsRaw = Array.isArray(obj.mentions) ? obj.mentions : [];
    const mentions: ChatMentionMeta[] = [];
    for (const item of mentionsRaw) {
        if (item == null || typeof item !== 'object') {
            continue;
        }
        const m = item as Record<string, unknown>;
        const type = String(m.type ?? '');
        if (type === 'all') {
            mentions.push({ type: 'all' });
            continue;
        }
        if (type === 'user') {
            const userId = trim(m.user_id);
            if (userId !== '') {
                mentions.push({
                    type: 'user',
                    user_id: userId,
                    username: trim(m.username),
                });
            }
        }
    }

    return { mentions, forwarded_from: forwardedFrom };
}

/** Ringkas teks pratinjau balasan (body atau lampiran). */
function replyPreviewBody(r: Record<string, unknown>): string {
    const body = trim(r.body);
    if (body !== '') {
        return body.length > 200 ? `${body.slice(0, 199)}…` : body;
    }

    return '📎 Lampiran';
}

/** Bangun objek pratinjau pesan yang dibalas. */
function buildReplyPreview(r: Record<string, unknown>): ChatReplyPreview {
    return {
        id: Number(r.id),
        sender_user_id: String(r.sender_user_id ?? ''),
        body: replyPreviewBody(r),
        sender: {
            nama: String(r.sender_nama ?? ''),
            username: String(r.sender_username ?? ''),
        },
        deleted: r.deleted_at != null && r.deleted_at !== '',
    };
}

/** Bangun objek pesan untuk response API + payload realtime. */
function mapMessageRow(r: Record<string, unknown>, attachments: ChatAttachmentRow[] = []) {
    const senderObj =
        r.sender !== null && typeof r.sender === 'object' ? (r.sender as Record<string, unknown>) : null;
    const meta = parseMessageMeta(r.meta);

    return {
        id: r.id,
        conversation_id: r.conversation_id,
        sender_user_id: r.sender_user_id,
        body: r.body ?? '',
        reply_to_message_id: r.reply_to_message_id ?? null,
        reply_to: null as ChatReplyPreview | null,
        meta,
        starred: Boolean(r.starred),
        created_at: toIsoUtc(r.created_at),
        edited_at: toIsoUtc(r.edited_at),
        attachments,
        sender: {
            nama: String(r.sender_nama ?? senderObj?.nama ?? ''),
            username: String(r.sender_username ?? senderObj?.username ?? ''),
            avatar: r.sender_avatar ?? senderObj?.avatar ?? null,
        },
    };
}

/** Sisipkan pratinjau pesan induk untuk field reply_to_message_id. */
async function enrichMessagesWithReplyTo(
    knex: Knex,
    messages: ReturnType<typeof mapMessageRow>[],
): Promise<ReturnType<typeof mapMessageRow>[]> {
    const replyIds = [
        ...new Set(
            messages
                .map((m) => Number((m as Record<string, unknown>).reply_to_message_id ?? 0))
                .filter((id) => Number.isFinite(id) && id > 0),
        ),
    ];
    if (replyIds.length === 0) {
        return messages;
    }

    const rows = await knex('fw_chat_message as m')
        .leftJoin('fw_users as u', 'u.user_id', 'm.sender_user_id')
        .whereIn('m.id', replyIds)
        .select(
            'm.id',
            'm.sender_user_id',
            'm.body',
            'm.deleted_at',
            'u.nama as sender_nama',
            'u.username as sender_username',
        );

    const byId = new Map<number, ChatReplyPreview>();
    for (const row of rows) {
        const r = row as Record<string, unknown>;
        const id = Number(r.id);
        if (Number.isFinite(id) && id > 0) {
            byId.set(id, buildReplyPreview(r));
        }
    }

    return messages.map((m) => {
        const replyId = Number((m as Record<string, unknown>).reply_to_message_id ?? 0);
        if (!Number.isFinite(replyId) || replyId <= 0) {
            return m;
        }

        return {
            ...m,
            reply_to: byId.get(replyId) ?? null,
        };
    });
}

/** Validasi mention dari payload insert — hanya peserta aktif; @all hanya grup. */
async function resolveMessageMentions(
    knex: Knex,
    conversationId: number,
    senderUserId: string,
    params: Record<string, unknown>,
): Promise<ChatMentionMeta[]> {
    const conv = await knex('fw_chat_conversation').where({ id: conversationId }).first();
    if (conv === undefined) {
        return [];
    }

    const isGroup = String((conv as Record<string, unknown>).kind ?? '') === 'group';
    const participantIds = new Set(await listParticipantUserIds(knex, conversationId));
    const mentions: ChatMentionMeta[] = [];
    const seenUsers = new Set<string>();

    if (isGroup && (params.mention_all === true || params.mention_all === 1 || params.mention_all === '1')) {
        mentions.push({ type: 'all' });
    }

    const rawIds = params.mention_user_ids ?? params.mentions;
    if (Array.isArray(rawIds)) {
        for (const item of rawIds) {
            const uid = trim(item);
            if (uid === '' || uid === senderUserId || !participantIds.has(uid) || seenUsers.has(uid)) {
                continue;
            }
            seenUsers.add(uid);
            const userRow = await knex('fw_users').where({ user_id: uid }).select('username').first();
            mentions.push({
                type: 'user',
                user_id: uid,
                username: trim((userRow as Record<string, unknown> | undefined)?.username),
            });
        }
    }

    return mentions;
}

/** Kumpulkan user_id penerima mention (termasuk @all). */
function collectMentionedUserIds(
    mentions: ChatMentionMeta[],
    participantUserIds: string[],
    senderUserId: string,
): Set<string> {
    const out = new Set<string>();
    for (const m of mentions) {
        if (m.type === 'all') {
            for (const uid of participantUserIds) {
                if (uid !== '' && uid !== senderUserId) {
                    out.add(uid);
                }
            }
            continue;
        }
        if (m.user_id && m.user_id !== senderUserId) {
            out.add(m.user_id);
        }
    }

    return out;
}

/** Tandai pesan yang di-star oleh user login. */
async function enrichMessagesWithStarred(
    knex: Knex,
    userId: string,
    messages: ReturnType<typeof mapMessageRow>[],
): Promise<ReturnType<typeof mapMessageRow>[]> {
    const messageIds = messages
        .map((m) => Number((m as Record<string, unknown>).id))
        .filter((id) => Number.isFinite(id) && id > 0);
    if (messageIds.length === 0) {
        return messages;
    }

    const rows = await knex('fw_chat_message_star')
        .where('user_id', userId)
        .whereIn('message_id', messageIds)
        .select('message_id');
    const starredIds = new Set(rows.map((row) => Number((row as Record<string, unknown>).message_id)));

    return messages.map((m) => ({
        ...m,
        starred: starredIds.has(Number((m as Record<string, unknown>).id)),
    }));
}

/** Sisipkan lampiran ke daftar pesan dari map message_id. */
async function enrichMessagesWithAttachments(
    knex: Knex,
    messages: ReturnType<typeof mapMessageRow>[],
): Promise<ReturnType<typeof mapMessageRow>[]> {
    const messageIds = messages
        .map((m) => Number((m as Record<string, unknown>).id))
        .filter((id) => Number.isFinite(id) && id > 0);
    const byMessage = await loadAttachmentsByMessageIds(knex, messageIds);

    return messages.map((m) => {
        const id = Number((m as Record<string, unknown>).id);

        return {
            ...m,
            attachments: byMessage.get(id) ?? [],
        };
    });
}

/** Daftar percakapan untuk pengguna login + pratinjau pesan terakhir */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const me = ctx.userId;
    const keyword = trim(params.keyword);
    const page = Math.max(numParam(params.page, 1), 1);
    const limit = Math.min(Math.max(numParam(params.limit, 30), 1), 100);

    const lastMsgAgg = knex('fw_chat_message')
        .whereNull('deleted_at')
        .groupBy('conversation_id')
        .select('conversation_id')
        .max('id as last_message_id');

    let q = knex('fw_chat_participant as p')
        .join('fw_chat_conversation as c', 'c.id', 'p.conversation_id')
        .leftJoin('fw_chat_group as cg', 'cg.conversation_id', 'c.id')
        .leftJoin(lastMsgAgg.as('lma'), 'lma.conversation_id', 'c.id')
        .leftJoin('fw_chat_message as m', 'm.id', 'lma.last_message_id')
        .where('p.user_id', me)
        .whereNull('p.left_at')
        .select(
            'c.id as conversation_id',
            'c.kind',
            'c.title',
            'c.last_message_at',
            'p.last_read_message_id',
            'm.id as last_message_id',
            'm.body as last_body',
            'm.sender_user_id as last_sender_user_id',
            'cg.id as chat_group_id',
            'cg.name as group_name',
            'cg.avatar as group_avatar',
            'cg.description as group_description',
            knex.raw(
                `(SELECT COUNT(*)::int FROM fw_chat_participant pp WHERE pp.conversation_id = c.id AND pp.left_at IS NULL) as member_count`,
            ),
        );

    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        q = q.andWhere((b) => {
            void b
                .where('c.title', 'like', like)
                .orWhere('cg.name', 'like', like)
                .orWhere('cg.description', 'like', like)
                .orWhereExists(function peerMatch() {
                    void this.select(knex.raw('1'))
                        .from('fw_chat_participant as p2')
                        .join('fw_users as u', 'u.user_id', 'p2.user_id')
                        .whereRaw('p2.conversation_id = c.id')
                        .whereNull('p2.left_at')
                        .whereNot('p2.user_id', me)
                        .where((bb: Knex.QueryBuilder) => {
                            void bb.where('u.nama', 'like', like).orWhere('u.username', 'like', like);
                        });
                });
        });
    }

    // Tanpa clearSelect(), MySQL ONLY_FULL_GROUP_BY mengeluh: SELECT + COUNT DISTINCT bercampur
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct('c.id as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);

    const rawRows = await q
        .clone()
        .orderByRaw('COALESCE(c.last_message_at, c.updated_at, c.created_at) DESC')
        .limit(limit)
        .offset((page - 1) * limit);

    const result: Record<string, unknown>[] = [];
    for (const row of rawRows) {
        const r = row as Record<string, unknown>;
        const convId = Number(r.conversation_id);
        const kind = String(r.kind);
        let displayTitle = trim(r.title);
        let subtitle: string | null = null;
        let peer: Record<string, unknown> | null = null;

        if (kind === 'group') {
            const groupName = trim(r.group_name);
            if (displayTitle === '' && groupName !== '') {
                displayTitle = groupName;
            }
            if (displayTitle === '') {
                displayTitle = 'Grup';
            }
            const memberCount = Number(r.member_count ?? 0);
            subtitle = memberCount > 0 ? `${memberCount} anggota` : 'Grup';
        } else if (kind === 'direct') {
            const other = await knex('fw_chat_participant as p')
                .join('fw_users as u', 'u.user_id', 'p.user_id')
                .where('p.conversation_id', convId)
                .whereNull('p.left_at')
                .whereNot('p.user_id', me)
                .select('u.user_id', 'u.nama', 'u.username', 'u.avatar')
                .first();
            if (other !== undefined) {
                const o = other as Record<string, unknown>;
                peer = {
                    user_id: o.user_id,
                    nama: o.nama,
                    username: o.username,
                    avatar: o.avatar,
                };
                displayTitle = String(o.nama ?? o.username ?? 'Pengguna');
                subtitle = `@${String(o.username ?? '')}`;
            }
        }

        const lastId = r.last_message_id !== null && r.last_message_id !== undefined ? Number(r.last_message_id) : null;
        const readId =
            r.last_read_message_id !== null && r.last_read_message_id !== undefined
                ? Number(r.last_read_message_id)
                : null;
        const unread = lastId !== null && (readId === null || lastId > readId);

        result.push({
            conversation_id: convId,
            kind,
            title: displayTitle,
            chat_group_id: r.chat_group_id ?? null,
            avatar: r.group_avatar ?? null,
            description: kind === 'group' ? (r.group_description ?? null) : null,
            member_count: kind === 'group' ? Number(r.member_count ?? 0) : null,
            peer,
            subtitle,
            last_message_at: toIsoUtc(r.last_message_at),
            last_body: r.last_body ?? null,
            last_sender_user_id: r.last_sender_user_id ?? null,
            last_message_id: lastId,
            unread,
        });
    }

    return { result, ...listMeta(page, limit, total) };
}

/** Pesan: chunk terbaru dulu; `before_id` = muat yang lebih lama dari id tersebut */
async function dataMessages(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const conversationId = numParam(params.conversation_id, 0);
    if (conversationId <= 0) {
        throw new Error('ERR_VALIDATE_422: conversation_id wajib');
    }
    await assertParticipant(knex, conversationId, ctx.userId);

    const limit = Math.min(Math.max(numParam(params.limit, 50), 1), 200);
    const beforeId = params.before_id !== undefined && params.before_id !== null ? numParam(params.before_id, 0) : null;

    let q = knex('fw_chat_message as m')
        .leftJoin('fw_users as u', 'u.user_id', 'm.sender_user_id')
        .where('m.conversation_id', conversationId)
        .whereNull('m.deleted_at')
        .select(
            'm.id',
            'm.conversation_id',
            'm.sender_user_id',
            'm.body',
            'm.reply_to_message_id',
            'm.meta',
            'm.created_at',
            'm.edited_at',
            'u.nama as sender_nama',
            'u.username as sender_username',
            'u.avatar as sender_avatar',
        )
        .orderBy('m.id', 'desc')
        .limit(limit);

    if (beforeId !== null && beforeId > 0) {
        q = q.andWhere('m.id', '<', beforeId);
    }

    const rows = await q;
    const baseMessages = rows.reverse().map((row) => mapMessageRow(row as Record<string, unknown>));
    const withReply = await enrichMessagesWithReplyTo(knex, baseMessages);
    const withAttachments = await enrichMessagesWithAttachments(knex, withReply);
    const messages = await enrichMessagesWithStarred(knex, ctx.userId, withAttachments);
    const othersRead = await loadOtherParticipantsReadState(knex, conversationId, ctx.userId);
    const messagesWithRead = messages.map((m) => {
        const msgId = Number((m as Record<string, unknown>).id);
        const readByOthers = isMessageReadByOthers(
            msgId,
            String((m as Record<string, unknown>).sender_user_id ?? ''),
            ctx.userId,
            othersRead,
        );

        return { ...m, read_by_others: readByOthers };
    });

    const oldest = messagesWithRead.length > 0 ? Number((messagesWithRead[0] as Record<string, unknown>).id) : null;
    const hasMore =
        oldest !== null
            ? (await knex('fw_chat_message')
                  .where({ conversation_id: conversationId })
                  .whereNull('deleted_at')
                  .where('id', '<', oldest)
                  .count('* as c')
                  .first()
                  .then((x) => Number((x as Record<string, unknown> | undefined)?.c ?? 0) > 0))
            : false;

    return {
        messages: messagesWithRead,
        next_before_id: hasMore && oldest !== null ? oldest : null,
        participants_read: othersRead,
    };
}

async function dataInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const conversationId = numParam(params.conversation_id, 0);
    if (conversationId <= 0) {
        throw new Error('ERR_VALIDATE_422: conversation_id wajib');
    }
    const body = trim(params.body);
    const attachmentInputs = parseChatAttachmentInputs(params);
    if (body === '' && attachmentInputs.length === 0) {
        throw new Error('ERR_VALIDATE_422: isi pesan atau lampiran wajib');
    }
    if (body.length > 32000) {
        throw new Error('ERR_VALIDATE_422: pesan terlalu panjang');
    }

    await assertParticipant(knex, conversationId, ctx.userId);

    const replyTo = params.reply_to_message_id !== undefined && params.reply_to_message_id !== null
        ? numParam(params.reply_to_message_id, 0)
        : null;
    if (replyTo !== null && replyTo > 0) {
        const exists = await knex('fw_chat_message')
            .where({ id: replyTo, conversation_id: conversationId })
            .whereNull('deleted_at')
            .first();
        if (exists === undefined) {
            throw new Error('ERR_VALIDATE_422: reply_to_message_id tidak valid');
        }
    }

    const mentions = await resolveMessageMentions(knex, conversationId, ctx.userId, params);
    const metaPayload = mentions.length > 0 ? JSON.stringify({ mentions }) : null;

    const now = new Date();
    const inserted = await knex('fw_chat_message')
        .insert({
            conversation_id: conversationId,
            sender_user_id: ctx.userId,
            body,
            reply_to_message_id: replyTo !== null && replyTo > 0 ? replyTo : null,
            meta: metaPayload,
            created_at: now,
        })
        .returning('id');

    const newId = extractInsertId(inserted);

    await knex('fw_chat_conversation').where({ id: conversationId }).update({
        last_message_at: now,
        updated_at: now,
    });

    await knex('fw_chat_participant')
        .where({ conversation_id: conversationId, user_id: ctx.userId })
        .update({ last_read_message_id: newId, updated_at: now });

    const row = await knex('fw_chat_message as m')
        .leftJoin('fw_users as u', 'u.user_id', 'm.sender_user_id')
        .where('m.id', newId)
        .select(
            'm.id',
            'm.conversation_id',
            'm.sender_user_id',
            'm.body',
            'm.reply_to_message_id',
            'm.meta',
            'm.created_at',
            'm.edited_at',
            'u.nama as sender_nama',
            'u.username as sender_username',
            'u.avatar as sender_avatar',
        )
        .first();

    const savedAttachments: ChatAttachmentRow[] = [];
    for (const input of attachmentInputs) {
        const meta = await saveChatAttachmentFile(conversationId, newId, input);
        const att = await insertChatAttachment(knex, newId, meta);
        savedAttachments.push(att);
    }

    let message = mapMessageRow(row as Record<string, unknown>, savedAttachments);
    const enrichedReply = await enrichMessagesWithReplyTo(knex, [message]);
    message = enrichedReply[0] ?? message;
    const previewBody = summarizeAttachmentsForPreview(String(message.body ?? ''), savedAttachments);
    const participantIds = await listParticipantUserIds(knex, conversationId);
    const pushPayload = {
        conversation_id: conversationId,
        message,
        last_message_at: now.toISOString(),
    };
    publishChatToParticipants(participantIds, 'chat.message.new', pushPayload);
    publishChatToParticipants(participantIds, 'chat.conversation.updated', {
        conversation_id: conversationId,
        last_message_at: now.toISOString(),
        last_message_id: newId,
        last_body: previewBody,
        last_sender_user_id: message.sender_user_id,
    });

    await notifyChatMessageRecipients(knex, conversationId, ctx.userId, message, participantIds);

    return { message };
}

/** Tandai / hapus bintang pesan untuk user login (per peserta). */
async function dataStar(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const messageId = numParam(params.message_id, 0);
    const starred = params.starred === true || params.starred === 1 || params.starred === '1';
    if (messageId <= 0) {
        throw new Error('ERR_VALIDATE_422: message_id wajib');
    }

    const source = await knex('fw_chat_message')
        .where({ id: messageId })
        .whereNull('deleted_at')
        .first();
    if (source === undefined) {
        throw new Error('ERR_VALIDATE_422: pesan tidak ditemukan');
    }
    const sourceConvId = Number((source as Record<string, unknown>).conversation_id);
    await assertParticipant(knex, sourceConvId, ctx.userId);

    const now = new Date();
    if (starred) {
        await knex('fw_chat_message_star')
            .insert({
                message_id: messageId,
                user_id: ctx.userId,
                starred_at: now,
            })
            .onConflict(['message_id', 'user_id'])
            .merge({ starred_at: now });
    } else {
        await knex('fw_chat_message_star').where({ message_id: messageId, user_id: ctx.userId }).del();
    }

    return { ok: true, starred };
}

/** Teruskan pesan (teks + salinan lampiran) ke percakapan lain. */
async function dataForward(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const messageId = numParam(params.message_id, 0);
    const targetConversationId = numParam(params.conversation_id, 0);
    if (messageId <= 0 || targetConversationId <= 0) {
        throw new Error('ERR_VALIDATE_422: message_id dan conversation_id wajib');
    }

    const source = await knex('fw_chat_message as m')
        .leftJoin('fw_users as u', 'u.user_id', 'm.sender_user_id')
        .where('m.id', messageId)
        .whereNull('m.deleted_at')
        .select(
            'm.id',
            'm.conversation_id',
            'm.body',
            'u.nama as sender_nama',
            'u.username as sender_username',
        )
        .first();
    if (source === undefined) {
        throw new Error('ERR_VALIDATE_422: pesan tidak ditemukan');
    }

    const sourceRow = source as Record<string, unknown>;
    const sourceConversationId = Number(sourceRow.conversation_id);
    await assertParticipant(knex, sourceConversationId, ctx.userId);
    await assertParticipant(knex, targetConversationId, ctx.userId);

    const sourceAttMap = await loadAttachmentsByMessageIds(knex, [messageId]);
    const sourceAtts = sourceAttMap.get(messageId) ?? [];
    const body = trim(sourceRow.body);
    if (body === '' && sourceAtts.length === 0) {
        throw new Error('ERR_VALIDATE_422: pesan kosong tidak dapat diteruskan');
    }

    const senderName =
        trim(sourceRow.sender_nama) || trim(sourceRow.sender_username) || 'Pengguna';
    const metaPayload = JSON.stringify({
        forwarded_from: {
            message_id: messageId,
            conversation_id: sourceConversationId,
            sender_name: senderName,
        },
    });

    const now = new Date();
    const inserted = await knex('fw_chat_message')
        .insert({
            conversation_id: targetConversationId,
            sender_user_id: ctx.userId,
            body,
            reply_to_message_id: null,
            meta: metaPayload,
            created_at: now,
        })
        .returning('id');

    const newId = extractInsertId(inserted);

    await knex('fw_chat_conversation').where({ id: targetConversationId }).update({
        last_message_at: now,
        updated_at: now,
    });

    await knex('fw_chat_participant')
        .where({ conversation_id: targetConversationId, user_id: ctx.userId })
        .update({ last_read_message_id: newId, updated_at: now });

    const savedAttachments: ChatAttachmentRow[] = [];
    for (const att of sourceAtts) {
        const fileMeta = await copyChatAttachmentForForward(att, targetConversationId, newId);
        savedAttachments.push(await insertChatAttachment(knex, newId, fileMeta));
    }

    const row = await knex('fw_chat_message as m')
        .leftJoin('fw_users as u', 'u.user_id', 'm.sender_user_id')
        .where('m.id', newId)
        .select(
            'm.id',
            'm.conversation_id',
            'm.sender_user_id',
            'm.body',
            'm.reply_to_message_id',
            'm.meta',
            'm.created_at',
            'm.edited_at',
            'u.nama as sender_nama',
            'u.username as sender_username',
            'u.avatar as sender_avatar',
        )
        .first();

    let message = mapMessageRow(row as Record<string, unknown>, savedAttachments);
    message = { ...message, starred: false };
    const enrichedReply = await enrichMessagesWithReplyTo(knex, [message]);
    message = enrichedReply[0] ?? message;

    const previewBody = summarizeAttachmentsForPreview(String(message.body ?? ''), savedAttachments);
    const participantIds = await listParticipantUserIds(knex, targetConversationId);
    publishChatToParticipants(participantIds, 'chat.message.new', {
        conversation_id: targetConversationId,
        message,
        last_message_at: now.toISOString(),
    });
    publishChatToParticipants(participantIds, 'chat.conversation.updated', {
        conversation_id: targetConversationId,
        last_message_at: now.toISOString(),
        last_message_id: newId,
        last_body: previewBody,
        last_sender_user_id: message.sender_user_id,
    });

    await notifyChatMessageRecipients(knex, targetConversationId, ctx.userId, message, participantIds);

    return { message, conversation_id: targetConversationId };
}

async function dataRead(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const conversationId = numParam(params.conversation_id, 0);
    const messageId = numParam(params.message_id, 0);
    if (conversationId <= 0 || messageId <= 0) {
        throw new Error('ERR_VALIDATE_422: conversation_id dan message_id wajib');
    }
    await assertParticipant(knex, conversationId, ctx.userId);

    const msg = await knex('fw_chat_message')
        .where({ id: messageId, conversation_id: conversationId })
        .whereNull('deleted_at')
        .first();
    if (msg === undefined) {
        throw new Error('ERR_VALIDATE_422: pesan tidak ditemukan');
    }

    await knex('fw_chat_participant')
        .where({ conversation_id: conversationId, user_id: ctx.userId })
        .update({ last_read_message_id: messageId, updated_at: new Date() });

    const participantIds = await listParticipantUserIds(knex, conversationId);
    publishChatToParticipants(participantIds, 'chat.message.read', {
        conversation_id: conversationId,
        user_id: ctx.userId,
        message_id: messageId,
    });

    return { ok: true };
}

/** Konfirmasi pesan diterima perangkat penerima — relay ke pengirim (tanpa persist DB). */
async function dataAck(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const conversationId = numParam(params.conversation_id, 0);
    const messageId = numParam(params.message_id, 0);
    if (conversationId <= 0 || messageId <= 0) {
        throw new Error('ERR_VALIDATE_422: conversation_id dan message_id wajib');
    }
    await assertParticipant(knex, conversationId, ctx.userId);

    const msg = await knex('fw_chat_message')
        .where({ id: messageId, conversation_id: conversationId })
        .whereNull('deleted_at')
        .first();
    if (msg === undefined) {
        throw new Error('ERR_VALIDATE_422: pesan tidak ditemukan');
    }
    if (String((msg as Record<string, unknown>).sender_user_id ?? '') === ctx.userId) {
        return { ok: true };
    }

    const participantIds = await listParticipantUserIds(knex, conversationId);
    for (const userId of participantIds) {
        if (userId !== ctx.userId) {
            publishFwRealtimeEvent({ userId, channel: 'chat' }, 'chat.message.ack', {
                conversation_id: conversationId,
                user_id: ctx.userId,
                message_id: messageId,
            });
        }
    }

    return { ok: true };
}

/** Sinyal sedang mengetik — relay realtime ke peserta lain (ephemeral, tidak ke DB). */
async function dataTyping(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const conversationId = numParam(params.conversation_id, 0);
    if (conversationId <= 0) {
        throw new Error('ERR_VALIDATE_422: conversation_id wajib');
    }
    await assertParticipant(knex, conversationId, ctx.userId);

    const typing =
        params.typing === false ||
        params.typing === 0 ||
        params.typing === '0' ||
        String(params.typing ?? '').toLowerCase() === 'false'
            ? false
            : true;

    const u = ctx.user;
    const payload = {
        conversation_id: conversationId,
        user_id: ctx.userId,
        nama: u.nama ?? '',
        username: u.username ?? '',
        typing,
    };

    const participantIds = await listParticipantUserIds(knex, conversationId);
    for (const userId of participantIds) {
        if (userId !== ctx.userId) {
            publishFwRealtimeEvent({ userId, channel: 'chat' }, 'chat.typing', payload);
        }
    }

    return { ok: true };
}

/** Heartbeat: modul fw-chat sedang dibuka (tab aktif) — untuk menekan notifikasi header. */
/** Unduh lampiran chat (base64) — hanya peserta percakapan. */
async function attachmentDownload(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const id = numParam(params.id ?? params.attachment_id, 0);
    if (id <= 0) {
        throw new Error('ERR_VALIDATE_422: attachment id wajib');
    }

    const row = await knex('fw_chat_attachment as a')
        .join('fw_chat_message as m', 'm.id', 'a.message_id')
        .where('a.id', id)
        .whereNull('m.deleted_at')
        .select('a.id', 'a.message_id', 'a.storage_path', 'a.original_name', 'a.mime', 'a.size_bytes', 'm.conversation_id')
        .first();
    if (row === undefined) {
        throw new Error('ERR_VALIDATE_422: lampiran tidak ditemukan');
    }

    const r = row as Record<string, unknown>;
    await assertParticipant(knex, Number(r.conversation_id), ctx.userId);
    const buf = await readChatAttachmentFile(String(r.storage_path ?? ''));

    return {
        id: r.id,
        message_id: r.message_id,
        file_name: r.original_name,
        mime_type: r.mime ?? 'application/octet-stream',
        file_size: Number(r.size_bytes ?? buf.length),
        file_content: buf.toString('base64'),
    };
}

async function dataPresence(_knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const active =
        params.active === false ||
        params.active === 0 ||
        params.active === '0' ||
        String(params.active ?? '').toLowerCase() === 'false'
            ? false
            : true;

    updateChatModulePresence(ctx.userId, active);

    return { ok: true };
}

/** Notifikasi + realtime undangan grup ke user yang diundang. */
async function notifyGroupInvite(
    knex: Knex,
    inviteId: number,
    chatGroupId: number,
    conversationId: number,
    groupName: string,
    invitedUserId: string,
    invitedByUserId: string,
    inviterName: string,
): Promise<void> {
    const payload = {
        invite_id: inviteId,
        chat_group_id: chatGroupId,
        conversation_id: conversationId,
        group_name: groupName,
        invited_by: invitedByUserId,
        invited_by_name: inviterName,
    };
    publishFwRealtimeEvent({ userId: invitedUserId, channel: 'chat' }, 'chat.group.invite', payload);
    if (!isChatModuleOpen(invitedUserId)) {
        const { judul, pesan } = buildChatNotificationFields(
            'group',
            groupName,
            inviterName,
            'Mengundang Anda bergabung ke grup',
        );
        await createFwNotifikasi(knex, {
            user_id: invitedUserId,
            jenis: 'chat',
            judul,
            pesan,
            module_id: 'fw-chat',
            entity_type: 'conversation',
            entity_id: String(conversationId),
            meta: buildChatNotificationMeta(conversationId, {
                notification_kind: 'group_invite',
                invite_id: inviteId,
                chat_group_id: chatGroupId,
                invited_by: invitedByUserId,
            }),
        }).catch(() => undefined);
    }
}

/** Buat grup mandiri + anggota awal (direct-add atau undangan pending). */
async function conversationCreateGroup(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const name = trim(params.name);
    if (name === '') {
        throw new Error('ERR_VALIDATE_422: nama grup wajib');
    }
    if (name.length > 255) {
        throw new Error('ERR_VALIDATE_422: nama grup terlalu panjang');
    }

    const description = trim(params.description) || null;
    const members = parseUserIdList(params).filter((uid) => uid !== ctx.userId);
    if (members.length < 1) {
        throw new Error('ERR_VALIDATE_422: pilih minimal satu anggota selain Anda');
    }

    const validUsers = await knex('fw_users').whereIn('user_id', members).where({ active: 1 }).select('user_id');
    if (validUsers.length !== members.length) {
        throw new Error('ERR_VALIDATE_422: satu atau lebih pengguna tidak ditemukan');
    }

    const canDirectAdd = await userHasModuleAction(knex, ctx.userId, 'participant_add_direct');
    const now = new Date();
    const inviterName = String(ctx.user.nama ?? ctx.user.username ?? 'Seseorang');

    const result = await knex.transaction(async (trx) => {
        const insertedConv = await trx('fw_chat_conversation')
            .insert({
                kind: 'group',
                title: name,
                created_by: ctx.userId,
                last_message_at: null,
                created_at: now,
                updated_at: now,
            })
            .returning('id');
        const convId = extractInsertId(insertedConv);

        const insertedGroup = await trx('fw_chat_group')
            .insert({
                conversation_id: convId,
                name,
                description,
                created_by: ctx.userId,
                created_at: now,
                updated_at: now,
            })
            .returning('id');
        const chatGroupId = extractInsertId(insertedGroup);

        await trx('fw_chat_participant').insert({
            conversation_id: convId,
            user_id: ctx.userId,
            role: 'admin',
            joined_at: now,
            created_at: now,
            updated_at: now,
        });

        const joinedUserIds: string[] = [ctx.userId];
        const invitedUserIds: string[] = [];
        const inviteIds: number[] = [];

        for (const uid of members) {
            if (canDirectAdd) {
                const added = await addOrReactivateParticipant(trx, convId, uid, 'member', now);
                if (added !== 'exists') {
                    joinedUserIds.push(uid);
                }
            } else {
                const dup = await trx('fw_chat_group_invite')
                    .where({ chat_group_id: chatGroupId, invited_user_id: uid, status: 'pending' })
                    .first();
                if (dup === undefined) {
                    const ins = await trx('fw_chat_group_invite')
                        .insert({
                            chat_group_id: chatGroupId,
                            invited_user_id: uid,
                            invited_by: ctx.userId,
                            status: 'pending',
                            created_at: now,
                        })
                        .returning('id');
                    const inviteId = extractInsertId(ins);
                    inviteIds.push(inviteId);
                    invitedUserIds.push(uid);
                }
            }
        }

        return { convId, chatGroupId, joinedUserIds, invitedUserIds, inviteIds };
    });

    const payload = {
        conversation_id: result.convId,
        kind: 'group' as const,
        chat_group_id: result.chatGroupId,
        name,
    };
    publishChatToParticipants(result.joinedUserIds, 'chat.conversation.updated', {
        ...payload,
        avatar: null,
    });
    for (let i = 0; i < result.invitedUserIds.length; i += 1) {
        const uid = result.invitedUserIds[i];
        const inviteId = result.inviteIds[i];
        await notifyGroupInvite(knex, inviteId, result.chatGroupId, result.convId, name, uid, ctx.userId, inviterName);
    }

    return {
        conversation_id: result.convId,
        chat_group_id: result.chatGroupId,
        created: true,
        invited_user_ids: result.invitedUserIds,
    };
}

/** Admin grup: kirim undangan pending. */
async function participantInvite(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const conversationId = numParam(params.conversation_id, 0);
    const invitedUserId = trim(params.invited_user_id ?? params.user_id);
    if (conversationId <= 0 || invitedUserId === '') {
        throw new Error('ERR_VALIDATE_422: conversation_id dan invited_user_id wajib');
    }
    if (invitedUserId === ctx.userId) {
        throw new Error('ERR_VALIDATE_422: tidak dapat mengundang diri sendiri');
    }

    await assertGroupConversation(knex, conversationId);
    await assertGroupAdmin(knex, conversationId, ctx.userId);

    const user = await knex('fw_users').where({ user_id: invitedUserId, active: 1 }).first();
    if (user === undefined) {
        throw new Error('ERR_VALIDATE_422: pengguna tidak ditemukan');
    }

    const existing = await knex('fw_chat_participant')
        .where({ conversation_id: conversationId, user_id: invitedUserId })
        .whereNull('left_at')
        .first();
    if (existing !== undefined) {
        throw new Error('ERR_VALIDATE_422: pengguna sudah menjadi anggota grup');
    }

    const group = await getChatGroupRow(knex, conversationId);
    const chatGroupId = Number(group.id);
    const groupName = String(group.name ?? 'Grup');
    const now = new Date();

    const dup = await knex('fw_chat_group_invite')
        .where({ chat_group_id: chatGroupId, invited_user_id: invitedUserId, status: 'pending' })
        .first();
    if (dup !== undefined) {
        return { invite_id: Number((dup as Record<string, unknown>).id), already_pending: true };
    }

    const inserted = await knex('fw_chat_group_invite')
        .insert({
            chat_group_id: chatGroupId,
            invited_user_id: invitedUserId,
            invited_by: ctx.userId,
            status: 'pending',
            created_at: now,
        })
        .returning('id');
    const inviteId = extractInsertId(inserted);
    const inviterName = String(ctx.user.nama ?? ctx.user.username ?? 'Seseorang');
    await notifyGroupInvite(
        knex,
        inviteId,
        chatGroupId,
        conversationId,
        groupName,
        invitedUserId,
        ctx.userId,
        inviterName,
    );

    return { invite_id: inviteId, already_pending: false };
}

/** Tambah anggota langsung (RBAC participant_add_direct). */
async function participantAddDirect(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const conversationId = numParam(params.conversation_id, 0);
    const targetUserId = trim(params.user_id ?? params.invited_user_id);
    if (conversationId <= 0 || targetUserId === '') {
        throw new Error('ERR_VALIDATE_422: conversation_id dan user_id wajib');
    }

    await assertGroupConversation(knex, conversationId);
    const user = await knex('fw_users').where({ user_id: targetUserId, active: 1 }).first();
    if (user === undefined) {
        throw new Error('ERR_VALIDATE_422: pengguna tidak ditemukan');
    }

    const now = new Date();
    const added = await addOrReactivateParticipant(knex, conversationId, targetUserId, 'member', now);
    if (added === 'exists') {
        throw new Error('ERR_VALIDATE_422: pengguna sudah menjadi anggota grup');
    }

    const targetName = String((user as Record<string, unknown>).nama ?? (user as Record<string, unknown>).username ?? '');
    const participantIds = await listParticipantUserIds(knex, conversationId);
    publishChatToParticipants(participantIds, 'chat.participant.joined', {
        conversation_id: conversationId,
        user_id: targetUserId,
    });

    return { ok: true, user_id: targetUserId, reactivated: added === 'reactivated', display_name: targetName };
}

/** Terima atau tolak undangan grup. */
async function inviteRespond(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const inviteId = numParam(params.invite_id, 0);
    if (inviteId <= 0) {
        throw new Error('ERR_VALIDATE_422: invite_id wajib');
    }

    const accept =
        params.accept === true ||
        params.accept === 1 ||
        params.accept === '1' ||
        String(params.response ?? params.action ?? '').toLowerCase() === 'accept';

    const decline =
        params.accept === false ||
        params.accept === 0 ||
        params.accept === '0' ||
        String(params.response ?? params.action ?? '').toLowerCase() === 'decline';
    if (!accept && !decline) {
        throw new Error('ERR_VALIDATE_422: response accept atau decline wajib');
    }

    const invite = await knex('fw_chat_group_invite as i')
        .join('fw_chat_group as g', 'g.id', 'i.chat_group_id')
        .where('i.id', inviteId)
        .where('i.invited_user_id', ctx.userId)
        .where('i.status', 'pending')
        .select('i.id', 'i.chat_group_id', 'i.invited_by', 'g.conversation_id', 'g.name as group_name')
        .first();
    if (invite === undefined) {
        throw new Error('ERR_VALIDATE_422: undangan tidak ditemukan atau sudah diproses');
    }

    const inv = invite as Record<string, unknown>;
    const conversationId = Number(inv.conversation_id);
    const now = new Date();

    if (decline) {
        await knex('fw_chat_group_invite').where({ id: inviteId }).update({
            status: 'declined',
            responded_at: now,
        });
        const participantIds = await listParticipantUserIds(knex, conversationId);
        publishChatToParticipants(participantIds, 'chat.group.invite.updated', {
            invite_id: inviteId,
            status: 'declined',
            user_id: ctx.userId,
        });

        return { ok: true, status: 'declined' };
    }

    await knex.transaction(async (trx) => {
        await trx('fw_chat_group_invite').where({ id: inviteId }).update({
            status: 'accepted',
            responded_at: now,
        });
        await addOrReactivateParticipant(trx, conversationId, ctx.userId, 'member', now);
    });

    const participantIds = await listParticipantUserIds(knex, conversationId);
    publishChatToParticipants(participantIds, 'chat.participant.joined', {
        conversation_id: conversationId,
        user_id: ctx.userId,
    });
    publishFwRealtimeEvent({ userId: ctx.userId, channel: 'chat' }, 'chat.conversation.updated', {
        conversation_id: conversationId,
        kind: 'group',
        chat_group_id: inv.chat_group_id,
        name: inv.group_name,
    });

    return { ok: true, status: 'accepted', conversation_id: conversationId };
}

/** Keluar dari grup (soft leave). */
async function participantLeave(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const conversationId = numParam(params.conversation_id, 0);
    if (conversationId <= 0) {
        throw new Error('ERR_VALIDATE_422: conversation_id wajib');
    }

    await assertGroupConversation(knex, conversationId);
    await assertParticipant(knex, conversationId, ctx.userId);

    const part = await knex('fw_chat_participant')
        .where({ conversation_id: conversationId, user_id: ctx.userId })
        .whereNull('left_at')
        .first();
    if (part === undefined) {
        throw new Error('ERR_RBAC_403: Anda bukan peserta aktif grup ini');
    }

    if (String((part as Record<string, unknown>).role ?? '') === 'admin') {
        const admins = await countActiveAdmins(knex, conversationId);
        if (admins <= 1) {
            throw new Error('ERR_VALIDATE_422: tidak dapat keluar — Anda satu-satunya admin grup');
        }
    }

    const now = new Date();
    await knex('fw_chat_participant')
        .where({ conversation_id: conversationId, user_id: ctx.userId })
        .update({ left_at: now, updated_at: now });

    const participantIds = await listParticipantUserIds(knex, conversationId);
    publishChatToParticipants(participantIds, 'chat.participant.left', {
        conversation_id: conversationId,
        user_id: ctx.userId,
    });

    return { ok: true };
}

/** Admin grup: keluarkan anggota. */
async function participantRemove(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const conversationId = numParam(params.conversation_id, 0);
    const targetUserId = trim(params.user_id);
    if (conversationId <= 0 || targetUserId === '') {
        throw new Error('ERR_VALIDATE_422: conversation_id dan user_id wajib');
    }
    if (targetUserId === ctx.userId) {
        throw new Error('ERR_VALIDATE_422: gunakan participant.leave untuk keluar sendiri');
    }

    await assertGroupConversation(knex, conversationId);
    await assertGroupAdmin(knex, conversationId, ctx.userId);

    const target = await knex('fw_chat_participant')
        .where({ conversation_id: conversationId, user_id: targetUserId })
        .whereNull('left_at')
        .first();
    if (target === undefined) {
        throw new Error('ERR_VALIDATE_422: anggota tidak ditemukan atau sudah keluar');
    }

    if (String((target as Record<string, unknown>).role ?? '') === 'admin') {
        const admins = await countActiveAdmins(knex, conversationId);
        if (admins <= 1) {
            throw new Error('ERR_VALIDATE_422: tidak dapat mengeluarkan satu-satunya admin grup');
        }
    }

    const now = new Date();
    await knex('fw_chat_participant')
        .where({ conversation_id: conversationId, user_id: targetUserId })
        .update({ left_at: now, updated_at: now });

    const participantIds = await listParticipantUserIds(knex, conversationId);
    publishChatToParticipants(participantIds, 'chat.participant.left', {
        conversation_id: conversationId,
        user_id: targetUserId,
    });
    publishFwRealtimeEvent({ userId: targetUserId, channel: 'chat' }, 'chat.participant.left', {
        conversation_id: conversationId,
        user_id: targetUserId,
        removed: true,
    });

    return { ok: true };
}

/** Admin grup: naikkan anggota ke admin. */
async function participantPromote(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const conversationId = numParam(params.conversation_id, 0);
    const targetUserId = trim(params.user_id);
    if (conversationId <= 0 || targetUserId === '') {
        throw new Error('ERR_VALIDATE_422: conversation_id dan user_id wajib');
    }

    await assertGroupConversation(knex, conversationId);
    await assertGroupAdmin(knex, conversationId, ctx.userId);

    const target = await knex('fw_chat_participant')
        .where({ conversation_id: conversationId, user_id: targetUserId })
        .whereNull('left_at')
        .first();
    if (target === undefined) {
        throw new Error('ERR_VALIDATE_422: anggota tidak ditemukan');
    }
    if (String((target as Record<string, unknown>).role ?? '') === 'admin') {
        return { ok: true, already_admin: true };
    }

    await knex('fw_chat_participant')
        .where({ conversation_id: conversationId, user_id: targetUserId })
        .update({ role: 'admin', updated_at: new Date() });

    return { ok: true, already_admin: false };
}

/** Admin grup: ubah nama/avatar/deskripsi. */
async function groupUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const conversationId = numParam(params.conversation_id, 0);
    if (conversationId <= 0) {
        throw new Error('ERR_VALIDATE_422: conversation_id wajib');
    }

    await assertGroupConversation(knex, conversationId);
    await assertGroupAdmin(knex, conversationId, ctx.userId);

    const group = await getChatGroupRow(knex, conversationId);

    const name = params.name !== undefined ? trim(params.name) : undefined;
    const avatar = params.avatar !== undefined ? trim(params.avatar) || null : undefined;
    const description = params.description !== undefined ? trim(params.description) || null : undefined;
    const removeAvatar = params.remove_avatar === true || params.avatar_clear === true;
    const hasAvatarUpload = trim(params.file_base64) !== '' || trim(params.avatar_file_base64) !== '';

    if (name !== undefined && name === '') {
        throw new Error('ERR_VALIDATE_422: nama grup tidak boleh kosong');
    }
    if (name !== undefined && name.length > 255) {
        throw new Error('ERR_VALIDATE_422: nama grup terlalu panjang');
    }

    const patch: Record<string, unknown> = { updated_at: new Date() };
    if (name !== undefined) {
        patch.name = name;
    }
    if (description !== undefined) {
        patch.description = description;
    }
    if (hasAvatarUpload) {
        const decoded = decodeGroupAvatarUpload(params);
        const saved = await saveGroupAvatarImage(
            Number(group.id),
            decoded.buffer,
            decoded.mime_type,
            decoded.file_name,
        );
        patch.avatar = saved.url;
        const oldAvatar = trim(group.avatar);
        if (oldAvatar !== '' && oldAvatar !== saved.url) {
            await deleteGroupAvatarFile(oldAvatar);
        }
    } else if (removeAvatar) {
        patch.avatar = null;
        await deleteGroupAvatarFile(trim(group.avatar) || null);
    } else if (avatar !== undefined) {
        patch.avatar = avatar;
    }
    if (Object.keys(patch).length <= 1) {
        throw new Error('ERR_VALIDATE_422: tidak ada field yang diubah');
    }
    await knex('fw_chat_group').where({ id: group.id }).update(patch);

    if (name !== undefined) {
        await knex('fw_chat_conversation').where({ id: conversationId }).update({
            title: name,
            updated_at: new Date(),
        });
    }

    const updated = await knex('fw_chat_group').where({ id: group.id }).first();
    const ur = updated as Record<string, unknown>;
    const participantIds = await listParticipantUserIds(knex, conversationId);
    const eventPayload = {
        chat_group_id: ur.id,
        conversation_id: conversationId,
        name: ur.name,
        avatar: ur.avatar ?? null,
        description: ur.description ?? null,
    };
    publishChatToParticipants(participantIds, 'chat.group.updated', eventPayload);

    return { ok: true, group: eventPayload };
}

/** Daftar anggota aktif grup. */
async function dataParticipants(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const conversationId = numParam(params.conversation_id, 0);
    if (conversationId <= 0) {
        throw new Error('ERR_VALIDATE_422: conversation_id wajib');
    }

    await assertParticipant(knex, conversationId, ctx.userId);

    const rows = await knex('fw_chat_participant as p')
        .join('fw_users as u', 'u.user_id', 'p.user_id')
        .where('p.conversation_id', conversationId)
        .whereNull('p.left_at')
        .select(
            'p.user_id',
            'p.role',
            'p.joined_at',
            'u.nama',
            'u.username',
            'u.avatar',
        )
        .orderByRaw(`CASE WHEN p.role = 'admin' THEN 0 ELSE 1 END`)
        .orderBy('u.nama');

    return rows;
}

/** Undangan pending untuk user login. */
async function inviteList(knex: Knex, ctx: Ctx) {
    const rows = await knex('fw_chat_group_invite as i')
        .join('fw_chat_group as g', 'g.id', 'i.chat_group_id')
        .join('fw_users as u', 'u.user_id', 'i.invited_by')
        .where('i.invited_user_id', ctx.userId)
        .where('i.status', 'pending')
        .select(
            'i.id as invite_id',
            'i.chat_group_id',
            'g.conversation_id',
            'g.name as group_name',
            'g.avatar',
            'g.description',
            'i.invited_by',
            'u.nama as invited_by_nama',
            'u.username as invited_by_username',
            'i.created_at',
        )
        .orderBy('i.created_at', 'desc');

    return rows.map((row) => {
        const r = row as Record<string, unknown>;

        return {
            ...r,
            created_at: toIsoUtc(r.created_at),
        };
    });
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

async function conversationOpenDirect(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const peerId = trim(params.peer_user_id);
    if (peerId === '' || peerId === ctx.userId) {
        throw new Error('ERR_VALIDATE_422: peer_user_id tidak valid');
    }

    const peer = await knex('fw_users').where({ user_id: peerId, active: 1 }).first();
    if (peer === undefined) {
        throw new Error('ERR_VALIDATE_422: pengguna tujuan tidak ditemukan');
    }

    const [a, b] = ctx.userId < peerId ? [ctx.userId, peerId] : [peerId, ctx.userId];

    const existing = await knex('fw_chat_direct_index').where({ user_low: a, user_high: b }).first();
    if (existing !== undefined) {
        const convId = Number((existing as Record<string, unknown>).conversation_id);

        return { conversation_id: convId, created: false };
    }

    const now = new Date();
    const insertedConv = await knex('fw_chat_conversation')
        .insert({
            kind: 'direct',
            title: null,
            created_by: ctx.userId,
            last_message_at: null,
            created_at: now,
            updated_at: now,
        })
        .returning('id');
    const convId = extractInsertId(insertedConv);

    await knex('fw_chat_direct_index').insert({
        conversation_id: convId,
        user_low: a,
        user_high: b,
        created_at: now,
    });

    await knex('fw_chat_participant').insert([
        { conversation_id: convId, user_id: ctx.userId, role: 'member', joined_at: now, created_at: now, updated_at: now },
        { conversation_id: convId, user_id: peerId, role: 'member', joined_at: now, created_at: now, updated_at: now },
    ]);

    const createdPayload = { conversation_id: convId, kind: 'direct' as const };
    publishFwRealtimeEvent({ userId: ctx.userId, channel: 'chat' }, 'chat.conversation.updated', createdPayload);
    publishFwRealtimeEvent({ userId: peerId, channel: 'chat' }, 'chat.conversation.updated', createdPayload);

    return { conversation_id: convId, created: true };
}

const fwChatModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'data.messages':
                return dataMessages(knex, ctx, params);
            case 'data.insert':
                return dataInsert(knex, ctx, params);
            case 'data.star':
                return dataStar(knex, ctx, params);
            case 'data.forward':
                return dataForward(knex, ctx, params);
            case 'data.read':
                return dataRead(knex, ctx, params);
            case 'data.ack':
                return dataAck(knex, ctx, params);
            case 'data.typing':
                return dataTyping(knex, ctx, params);
            case 'data.presence':
                return dataPresence(knex, ctx, params);
            case 'attachment.download':
                return attachmentDownload(knex, ctx, params);
            case 'data.participants':
                return dataParticipants(knex, ctx, params);
            case 'user.search':
                return userSearch(knex, ctx, params);
            case 'conversation.open_direct':
                return conversationOpenDirect(knex, ctx, params);
            case 'conversation.create_group':
                return conversationCreateGroup(knex, ctx, params);
            case 'group.update':
                return groupUpdate(knex, ctx, params);
            case 'participant.invite':
                return participantInvite(knex, ctx, params);
            case 'participant.add_direct':
                return participantAddDirect(knex, ctx, params);
            case 'participant.remove':
                return participantRemove(knex, ctx, params);
            case 'participant.leave':
                return participantLeave(knex, ctx, params);
            case 'participant.promote':
                return participantPromote(knex, ctx, params);
            case 'invite.list':
                return inviteList(knex, ctx);
            case 'invite.respond':
                return inviteRespond(knex, ctx, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default fwChatModule;
