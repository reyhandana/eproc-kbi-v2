import { randomBytes } from 'node:crypto';

type TicketRow = {
    userId: string;
    sessionId: string;
    expiresAt: number;
};

const tickets = new Map<string, TicketRow>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleExpiry(ticket: string, expiresAt: number): void {
    const existing = timers.get(ticket);
    if (existing !== undefined) {
        clearTimeout(existing);
    }
    const delay = Math.max(0, expiresAt - Date.now());
    const t = setTimeout(() => {
        tickets.delete(ticket);
        timers.delete(ticket);
    }, delay);
    timers.set(ticket, t);
}

/** Terbitkan ticket sekali pakai untuk koneksi SSE/WS. */
export function issueRealtimeTicket(userId: string, sessionId: string, ttlSec: number): string {
    const ticket = randomBytes(32).toString('hex');
    const expiresAt = Date.now() + ttlSec * 1000;
    tickets.set(ticket, { userId, sessionId, expiresAt });
    scheduleExpiry(ticket, expiresAt);

    return ticket;
}

/** Validasi dan hapus ticket (one-time use). */
export function consumeRealtimeTicket(ticket: string): { userId: string; sessionId: string } | null {
    const row = tickets.get(ticket);
    if (row === undefined) {
        return null;
    }
    tickets.delete(ticket);
    const timer = timers.get(ticket);
    if (timer !== undefined) {
        clearTimeout(timer);
        timers.delete(ticket);
    }
    if (Date.now() > row.expiresAt) {
        return null;
    }

    return { userId: row.userId, sessionId: row.sessionId };
}

/** Kosongkan store ticket — hanya unit test. */
export function resetRealtimeTicketsForTests(): void {
    for (const t of timers.values()) {
        clearTimeout(t);
    }
    tickets.clear();
    timers.clear();
}
