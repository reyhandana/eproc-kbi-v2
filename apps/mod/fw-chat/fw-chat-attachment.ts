import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import type { Knex } from 'knex';
import { resolvePublicDiskRoot } from '../_shared/appDataPaths.js';

/** Ukuran maksimum satu lampiran chat (25 MB). */
export const CHAT_ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;

/** Maksimum jumlah lampiran per pesan. */
export const CHAT_ATTACHMENT_MAX_COUNT = 10;

const CHAT_REL_DIR = 'chat';

const BLOCKED_EXTENSIONS = new Set([
    '.exe',
    '.bat',
    '.cmd',
    '.com',
    '.msi',
    '.scr',
    '.ps1',
    '.vbs',
    '.js',
    '.mjs',
    '.cjs',
    '.sh',
    '.php',
    '.phtml',
    '.html',
    '.htm',
    '.svg',
]);

export type ChatAttachmentInput = {
    file_name: string;
    mime_type: string;
    buffer: Buffer;
};

export type ChatAttachmentRow = {
    id: number;
    message_id: number;
    original_name: string;
    mime: string;
    size_bytes: number;
    url: string;
    storage_path: string;
};

/** Sanitasi nama file untuk penyimpanan di disk. */
function sanitizeFileName(name: string): string {
    const base = String(name ?? '')
        .replace(/[/\\?%*:|"<>]/g, '_')
        .replace(/\s+/g, '_')
        .slice(0, 180);

    return base === '' ? 'file.bin' : base;
}

/** Ekstensi lowercase dari nama file. */
function fileExtension(name: string): string {
    const i = name.lastIndexOf('.');
    if (i < 0) {
        return '';
    }

    return name.slice(i).toLowerCase();
}

/** Decode unggahan base64 / data-URL. */
export function decodeChatAttachmentBase64(input: string): Buffer {
    const raw = String(input ?? '').trim();
    let b64 = raw;
    const m = raw.match(/^data:([^;]+);base64,(.+)$/i);
    if (m) {
        b64 = m[2] ?? '';
    }
    if (b64 === '') {
        throw new Error('ERR_VALIDATE_422: konten lampiran tidak valid');
    }

    return Buffer.from(b64, 'base64');
}

/** Validasi ukuran & ekstensi berkas. */
export function validateChatAttachmentBuffer(buffer: Buffer, fileName: string): void {
    if (buffer.length === 0) {
        throw new Error('ERR_VALIDATE_422: berkas lampiran kosong');
    }
    if (buffer.length > CHAT_ATTACHMENT_MAX_BYTES) {
        throw new Error('ERR_VALIDATE_422: ukuran lampiran melebihi 25 MB');
    }
    const ext = fileExtension(fileName);
    if (ext !== '' && BLOCKED_EXTENSIONS.has(ext)) {
        throw new Error('ERR_VALIDATE_422: jenis berkas tidak diizinkan');
    }
}

/** Parse array lampiran dari payload JSON insert pesan. */
export function parseChatAttachmentInputs(params: Record<string, unknown>): ChatAttachmentInput[] {
    const raw = params.attachments;
    if (!Array.isArray(raw)) {
        return [];
    }
    if (raw.length > CHAT_ATTACHMENT_MAX_COUNT) {
        throw new Error(`ERR_VALIDATE_422: maksimum ${CHAT_ATTACHMENT_MAX_COUNT} lampiran per pesan`);
    }

    const items: ChatAttachmentInput[] = [];
    for (const entry of raw) {
        if (entry === null || typeof entry !== 'object') {
            continue;
        }
        const e = entry as Record<string, unknown>;
        const fileName = String(e.file_name ?? '').trim();
        const content = String(e.file_content ?? e.file_base64 ?? '').trim();
        if (fileName === '' || content === '') {
            continue;
        }
        const buffer = decodeChatAttachmentBase64(content);
        validateChatAttachmentBuffer(buffer, fileName);
        const mime = String(e.mime_type ?? e.mime ?? '').trim() || 'application/octet-stream';
        items.push({ file_name: fileName, mime_type: mime, buffer });
    }

    return items;
}

/** Ringkasan teks untuk pratinjau daftar percakapan. */
export function summarizeAttachmentsForPreview(
    body: string,
    attachments: { original_name: string }[],
): string {
    const text = String(body ?? '').trim();
    if (attachments.length === 0) {
        return text;
    }
    if (text !== '') {
        return text;
    }
    if (attachments.length === 1) {
        return `📎 ${attachments[0].original_name}`;
    }

    return `📎 ${attachments.length} lampiran`;
}

/** Simpan berkas ke disk publik dan kembalikan metadata DB. */
export async function saveChatAttachmentFile(
    conversationId: number,
    messageId: number,
    input: ChatAttachmentInput,
): Promise<Omit<ChatAttachmentRow, 'id' | 'message_id'>> {
    const safeName = sanitizeFileName(input.file_name);
    const stored = `${messageId}_${randomBytes(8).toString('hex')}_${safeName}`;
    const relPath = `${CHAT_REL_DIR}/${conversationId}/${stored}`;
    const root = resolvePublicDiskRoot();
    const dir = join(root, CHAT_REL_DIR, String(conversationId));
    await mkdir(dir, { recursive: true });
    await writeFile(join(root, relPath), input.buffer);

    return {
        original_name: input.file_name.slice(0, 512),
        mime: input.mime_type.slice(0, 255),
        size_bytes: input.buffer.length,
        storage_path: relPath,
        url: `/storage/${relPath}`,
    };
}

/** Insert baris fw_chat_attachment untuk satu berkas. */
export async function insertChatAttachment(
    knex: Knex,
    messageId: number,
    meta: Omit<ChatAttachmentRow, 'id' | 'message_id'>,
): Promise<ChatAttachmentRow> {
    const now = new Date();
    const inserted = await knex('fw_chat_attachment')
        .insert({
            message_id: messageId,
            storage_path: meta.storage_path,
            original_name: meta.original_name,
            mime: meta.mime,
            size_bytes: meta.size_bytes,
            meta: null,
            created_at: now,
        })
        .returning(['id', 'message_id', 'storage_path', 'original_name', 'mime', 'size_bytes']);

    const row = (Array.isArray(inserted) ? inserted[0] : inserted) as Record<string, unknown>;

    return {
        id: Number(row.id),
        message_id: Number(row.message_id),
        storage_path: String(row.storage_path ?? meta.storage_path),
        original_name: String(row.original_name ?? meta.original_name),
        mime: String(row.mime ?? meta.mime),
        size_bytes: Number(row.size_bytes ?? meta.size_bytes),
        url: `/storage/${String(row.storage_path ?? meta.storage_path)}`,
    };
}

/** Muat lampiran untuk sekumpulan message_id. */
export async function loadAttachmentsByMessageIds(
    knex: Knex,
    messageIds: number[],
): Promise<Map<number, ChatAttachmentRow[]>> {
    const map = new Map<number, ChatAttachmentRow[]>();
    if (messageIds.length === 0) {
        return map;
    }

    const rows = await knex('fw_chat_attachment')
        .whereIn('message_id', messageIds)
        .select('id', 'message_id', 'storage_path', 'original_name', 'mime', 'size_bytes')
        .orderBy('id', 'asc');

    for (const row of rows) {
        const r = row as Record<string, unknown>;
        const messageId = Number(r.message_id);
        const item: ChatAttachmentRow = {
            id: Number(r.id),
            message_id: messageId,
            storage_path: String(r.storage_path ?? ''),
            original_name: String(r.original_name ?? 'file'),
            mime: String(r.mime ?? 'application/octet-stream'),
            size_bytes: Number(r.size_bytes ?? 0),
            url: `/storage/${String(r.storage_path ?? '')}`,
        };
        const list = map.get(messageId) ?? [];
        list.push(item);
        map.set(messageId, list);
    }

    return map;
}

/** Salin lampiran ke percakapan/pesan baru (forward). */
export async function copyChatAttachmentForForward(
    source: Pick<ChatAttachmentRow, 'original_name' | 'mime' | 'storage_path'>,
    conversationId: number,
    messageId: number,
): Promise<Omit<ChatAttachmentRow, 'id' | 'message_id'>> {
    const buffer = await readChatAttachmentFile(source.storage_path);
    validateChatAttachmentBuffer(buffer, source.original_name);

    return saveChatAttachmentFile(conversationId, messageId, {
        file_name: source.original_name,
        mime_type: source.mime,
        buffer,
    });
}

/** Baca berkas lampiran dari disk untuk unduhan aman. */
export async function readChatAttachmentFile(storagePath: string): Promise<Buffer> {
    const rel = String(storagePath ?? '').replace(/^\/+/, '').replace(/^storage\//, '');
    if (rel === '' || rel.includes('..')) {
        throw new Error('ERR_VALIDATE_422: path lampiran tidak valid');
    }

    return readFile(join(resolvePublicDiskRoot(), rel));
}
