import type { ChecklistItem } from './types.js';

/** Buat butir checklist; default keras (`required: true`). */
export function item(
    id: string,
    label: string,
    done: boolean,
    opts: { required?: boolean; hint?: string } = {},
): ChecklistItem {
    return { id, label, hint: opts.hint, done, required: opts.required !== false };
}

/** Pesan hambatan keras: butir wajib yang belum terpenuhi. */
export function blockersOf(list: ChecklistItem[]): string[] {
    return list.filter((c) => c.required && !c.done).map((c) => c.hint || `${c.label} belum terpenuhi.`);
}

/** Pesan saran: butir opsional yang belum terpenuhi. */
export function saranOf(list: ChecklistItem[]): string[] {
    return list.filter((c) => !c.required && !c.done).map((c) => c.hint || `${c.label} belum terpenuhi.`);
}

/** Hitung status per kunci dari baris `{ status, c }` hasil group-by. */
export function countBy(rows: { status: unknown; c: unknown }[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const r of rows) out[String(r.status ?? '')] = (out[String(r.status ?? '')] ?? 0) + Number(r.c ?? 0);
    return out;
}
