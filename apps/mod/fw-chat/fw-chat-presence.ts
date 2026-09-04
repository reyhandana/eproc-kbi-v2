/** TTL presence modul chat terbuka (ms) — cadangan bila heartbeat/close tidak terkirim. */
const PRESENCE_TTL_MS = 75_000;

/** Timestamp terakhir user melaporkan modul fw-chat sedang aktif. */
const lastActiveAt = new Map<string, number>();

/** Perbarui status modul chat terbuka untuk satu user. */
export function updateChatModulePresence(userId: string, active: boolean): void {
    const uid = String(userId ?? '').trim();
    if (uid === '') {
        return;
    }
    if (active) {
        lastActiveAt.set(uid, Date.now());
        return;
    }
    lastActiveAt.delete(uid);
}

/** Apakah modul fw-chat sedang dibuka (tab aktif + heartbeat masih segar). */
export function isChatModuleOpen(userId: string): boolean {
    const uid = String(userId ?? '').trim();
    if (uid === '') {
        return false;
    }
    const ts = lastActiveAt.get(uid);
    if (ts === undefined) {
        return false;
    }
    if (Date.now() - ts > PRESENCE_TTL_MS) {
        lastActiveAt.delete(uid);
        return false;
    }

    return true;
}

/** Reset store — unit test. */
export function resetChatModulePresenceForTests(): void {
    lastActiveAt.clear();
}
