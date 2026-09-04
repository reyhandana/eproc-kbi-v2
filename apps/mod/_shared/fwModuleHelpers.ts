import type { Knex } from 'knex';

/** Helper paginasi & respons list API modul FW-Integra. */
export function parsePageLimit(params: Record<string, unknown>, defaultLimit = 20): { page: number; limit: number; offset: number } {
  const page = Math.max(Number(params.page ?? 1) || 1, 1);
  const limit = Math.min(Math.max(Number(params.limit ?? params.rows ?? defaultLimit) || defaultLimit, 1), 200);
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

/** Bungkus hasil query ke format list FW-Integra. */
export function listResponse<T>(rows: T[], total: number, page: number, limit: number) {
  const pages = limit > 0 ? Math.ceil(total / limit) : 0;
  return {
    result: rows,
    total,
    page,
    limit,
    pages,
  };
}

/** Escape fragmen LIKE untuk parameter binding. */
export function escapeLikeFragment(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

/**
 * Filter keyword aman (parameter binding + escape LIKE) — hindari concatenation SQL dinamis.
 */
export function applyKeywordIlike<T extends Knex.QueryBuilder>(
  query: T,
  keyword: string,
  columns: readonly string[],
): T {
  const trimmed = String(keyword ?? '').trim();
  if (trimmed === '' || columns.length === 0) {
    return query;
  }
  const kw = `%${escapeLikeFragment(trimmed)}%`;
  return query.where((b) => {
    for (let i = 0; i < columns.length; i++) {
      const col = columns[i]!;
      if (i === 0) {
        void b.where(col, 'ilike', kw);
      } else {
        void b.orWhere(col, 'ilike', kw);
      }
    }
  }) as T;
}
