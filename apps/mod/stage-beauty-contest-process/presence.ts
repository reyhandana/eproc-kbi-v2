import { publishFwRealtimeEvent } from '../_shared/fwRealtimePublish.js';

/** Batas heartbeat (ms): tanpa ping lebih lama dari ini, peserta dianggap offline. */
export const ONLINE_TTL_MS = 45_000;
/** Interval sapu peserta kedaluwarsa (ms). */
const SWEEP_MS = 15_000;

/** Channel + event realtime ruang E-Beauty Contest (klien memuat ulang bundel saat menerimanya). */
export const RT_CHANNEL = 'beauty-contest';
export const RT_EVENT = 'beauty-contest.room.changed';

/** Peserta yang sedang membuka ruang E-Beauty Contest. */
export type PresenceEntry = {
    userId: string;
    nama: string;
    /** `vendor` = penyedia, `panitia` = staf. */
    tipe: 'vendor' | 'panitia';
    vendorId: string | null;
    /** Waktu ping terakhir (epoch ms). */
    at: number;
};

/** Penyimpanan presence in-memory per ruang (beauty_contest_sesi_id → user_id → entri). */
type PresenceStore = { rooms: Map<string, Map<string, PresenceEntry>>; timer: ReturnType<typeof setInterval> | null };

/** Kunci global agar store tunggal walau modul dimuat ulang (dev tsx). */
const STORE_KEY = Symbol.for('eproc.beautyContest.presence');

/** Ambil/buat store singleton proses. */
function store(): PresenceStore {
    const g = globalThis as typeof globalThis & { [STORE_KEY]?: PresenceStore };
    if (g[STORE_KEY] === undefined) {
        g[STORE_KEY] = { rooms: new Map(), timer: null };
    }
    return g[STORE_KEY];
}

/** Entri masih segar (ping dalam batas TTL). */
function isFresh(e: PresenceEntry, now: number): boolean {
    return now - e.at <= ONLINE_TTL_MS;
}

/** Daftar peserta online (entri kedaluwarsa dibuang). */
export function listOnline(roomId: string, now = Date.now()): PresenceEntry[] {
    const room = store().rooms.get(roomId);
    if (room === undefined) return [];
    const out: PresenceEntry[] = [];
    for (const [uid, e] of room) {
        if (isFresh(e, now)) out.push(e);
        else room.delete(uid);
    }
    return out;
}

/** Perbarui ping user yang sudah tercatat; false bila belum/sudah kedaluwarsa (perlu `joinPresence`). */
export function refreshPresence(roomId: string, userId: string, now = Date.now()): boolean {
    const e = store().rooms.get(roomId)?.get(userId);
    if (e === undefined || !isFresh(e, now)) return false;
    e.at = now;
    return true;
}

/** Catat peserta masuk ruang; true bila baru (sebelumnya tidak online). */
export function joinPresence(roomId: string, entry: Omit<PresenceEntry, 'at'>, now = Date.now()): boolean {
    const s = store();
    let room = s.rooms.get(roomId);
    if (room === undefined) {
        room = new Map();
        s.rooms.set(roomId, room);
    }
    const prev = room.get(entry.userId);
    const baru = prev === undefined || !isFresh(prev, now);
    room.set(entry.userId, { ...entry, at: now });
    ensureSweep();
    return baru;
}

/** Catat peserta keluar ruang; true bila sebelumnya tercatat. */
export function leavePresence(roomId: string, userId: string): boolean {
    const room = store().rooms.get(roomId);
    if (room === undefined) return false;
    const ada = room.delete(userId);
    if (room.size === 0) store().rooms.delete(roomId);
    return ada;
}

/**
 * Beri tahu peserta online di ruang bahwa ada perubahan (chat/sesi/presence) agar memuat ulang.
 * Event hanya berisi id sesi — isi data tetap diambil klien lewat `beauty_contest_get` (RBAC + filter penyedia).
 */
export function notifyRoom(roomId: string, reason: string, exceptUserId?: string, now = Date.now()): void {
    for (const e of listOnline(roomId, now)) {
        if (exceptUserId !== undefined && e.userId === exceptUserId) continue;
        publishFwRealtimeEvent({ userId: e.userId, channel: RT_CHANNEL }, RT_EVENT, {
            beauty_contest_sesi_id: roomId,
            reason,
        });
    }
}

/** Sapu entri kedaluwarsa dan siarkan "offline" ke peserta yang tersisa. */
export function sweepPresence(now = Date.now()): void {
    const s = store();
    for (const [roomId, room] of s.rooms) {
        let berubah = false;
        for (const [uid, e] of room) {
            if (!isFresh(e, now)) {
                room.delete(uid);
                berubah = true;
            }
        }
        if (room.size === 0) s.rooms.delete(roomId);
        else if (berubah) notifyRoom(roomId, 'presence', undefined, now);
    }
    if (s.rooms.size === 0 && s.timer !== null) {
        clearInterval(s.timer);
        s.timer = null;
    }
}

/** Mulai sapu berkala (lazy; tidak menahan proses Node untuk exit). */
function ensureSweep(): void {
    const s = store();
    if (s.timer !== null) return;
    s.timer = setInterval(() => sweepPresence(), SWEEP_MS);
    s.timer.unref?.();
}

/** Reset store — unit test. */
export function resetPresenceForTests(): void {
    const s = store();
    if (s.timer !== null) clearInterval(s.timer);
    s.timer = null;
    s.rooms.clear();
}
