import type { Knex } from 'knex';
import { escapeLikeFragment, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Normalisasi string dari payload. */
function trim(v: unknown): string {
    return String(v ?? '').trim();
}

/** Pastikan tabel persona ada (setelah skrip 342). */
async function assertPersonaTable(knex: Knex): Promise<void> {
    const has = await knex.schema.hasTable('fw_demo_persona');
    if (!has) {
        throw errValidate('Tabel persona demo belum siap. Jalankan skrip database terlebih dahulu.');
    }
}

/** Daftar persona untuk tabel modul. */
async function personaList(knex: Knex, params: Record<string, unknown>) {
    await assertPersonaTable(knex);
    const { page, limit, offset } = parsePageLimit(params);
    const q = trim(params.q ?? params.keyword);

    let base = knex('fw_demo_persona as p')
        .join('fw_users as u', 'u.user_id', 'p.user_id')
        .select(
            'p.persona_id',
            'p.user_id',
            'p.label',
            'p.sort_order',
            'p.active',
            'p.updated_at',
            'u.username',
            'u.nama',
            'u.email',
            'u.avatar',
        );

    if (q !== '') {
        const like = `%${escapeLikeFragment(q)}%`;
        base = base.where((b) => {
            void b
                .whereILike('u.username', like)
                .orWhereILike('u.nama', like)
                .orWhereILike('p.label', like);
        });
    }

    const countRow = (await base
        .clone()
        .clearSelect()
        .clearOrder()
        .count({ c: '*' })
        .first()) as { c?: string | number } | undefined;
    const total = Number(countRow?.c ?? 0);

    const rows = await base
        .clone()
        .orderBy([
            { column: 'p.sort_order', order: 'asc' },
            { column: 'p.persona_id', order: 'asc' },
        ])
        .offset(offset)
        .limit(limit);

    return listResponse(rows, total, page, limit);
}

/** Tambah persona dari user_id. */
async function personaInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertPersonaTable(knex);
    const userId = trim(params.user_id);
    if (userId === '') {
        throw errValidate('User wajib dipilih.');
    }

    const user = await knex('fw_users').where({ user_id: userId, active: 1 }).first('user_id', 'username', 'nama');
    if (user === undefined) {
        throw errValidate('User tidak ditemukan atau tidak aktif.');
    }
    if (String((user as { username?: string }).username ?? '').toLowerCase() === 'demo') {
        throw errValidate('Akun demo tidak boleh dijadikan persona.');
    }

    const existing = await knex('fw_demo_persona').where({ user_id: userId }).first('persona_id');
    if (existing !== undefined) {
        throw errValidate('User sudah ada di daftar persona.');
    }

    const label = trim(params.label);
    const sortRaw = params.sort_order;
    const sortOrder =
        sortRaw === null || sortRaw === undefined || String(sortRaw).trim() === ''
            ? Number(
                  (
                      (await knex('fw_demo_persona').max<{ m: string | number | null }>({ m: 'sort_order' }).first()) as
                          | { m?: string | number | null }
                          | undefined
                  )?.m ?? 0,
              ) + 10
            : Math.max(0, Number(sortRaw) || 0);

    const active = params.active === 0 || params.active === '0' || params.active === false ? 0 : 1;

    const [row] = await knex('fw_demo_persona')
        .insert({
            user_id: userId,
            label: label === '' ? null : label,
            sort_order: sortOrder,
            active,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: knex.fn.now(),
            updated_at: knex.fn.now(),
        })
        .returning(['persona_id', 'user_id', 'label', 'sort_order', 'active']);

    return { result: row, message: 'Persona ditambahkan' };
}

/** Ubah label / urutan / aktif. */
async function personaUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertPersonaTable(knex);
    const personaId = Number(params.persona_id);
    if (!Number.isFinite(personaId) || personaId <= 0) {
        throw errValidate('Persona tidak valid.');
    }

    const existing = await knex('fw_demo_persona').where({ persona_id: personaId }).first();
    if (existing === undefined) {
        throw errValidate('Persona tidak ditemukan.');
    }

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };

    if (params.label !== undefined) {
        const label = trim(params.label);
        patch.label = label === '' ? null : label;
    }
    if (params.sort_order !== undefined) {
        patch.sort_order = Math.max(0, Number(params.sort_order) || 0);
    }
    if (params.active !== undefined) {
        patch.active = params.active === 0 || params.active === '0' || params.active === false ? 0 : 1;
    }

    await knex('fw_demo_persona').where({ persona_id: personaId }).update(patch);

    return { result: { ok: true, persona_id: personaId }, message: 'Persona diperbarui' };
}

/** Hapus persona dari daftar. */
async function personaDelete(knex: Knex, params: Record<string, unknown>) {
    await assertPersonaTable(knex);
    const personaId = Number(params.persona_id);
    if (!Number.isFinite(personaId) || personaId <= 0) {
        throw errValidate('Persona tidak valid.');
    }

    const deleted = await knex('fw_demo_persona').where({ persona_id: personaId }).delete();
    if (deleted === 0) {
        throw errValidate('Persona tidak ditemukan.');
    }

    return { result: { ok: true }, message: 'Persona dihapus' };
}

/** Picklist user aktif (exclude demo + yang sudah di persona). */
async function userPicklist(knex: Knex, params: Record<string, unknown>) {
    await assertPersonaTable(knex);
    const q = trim(params.q ?? params.keyword);
    const { limit } = parsePageLimit({ ...params, limit: params.limit ?? 30 });

    let query = knex('fw_users as u')
        .where('u.active', 1)
        .whereNot('u.username', 'demo')
        .whereNotExists(function notInPersona() {
            void this.select(knex.raw('1'))
                .from('fw_demo_persona as p')
                .whereRaw('p.user_id = u.user_id');
        })
        .select('u.user_id', 'u.username', 'u.nama', 'u.email')
        .orderBy('u.nama', 'asc')
        .limit(Math.min(100, limit));

    if (q !== '') {
        const like = `%${escapeLikeFragment(q)}%`;
        query = query.where((b) => {
            void b.whereILike('u.username', like).orWhereILike('u.nama', like).orWhereILike('u.email', like);
        });
    }

    return await query;
}

/** Alias akses modul. */
async function dataList(knex: Knex, params: Record<string, unknown>) {
    return personaList(knex, params);
}

/** Ekspor default selaras FwNodeModule. */
export default {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        if (option === 'data' && action === 'list') {
            return dataList(knex, params);
        }
        if (option === 'persona' && action === 'list') {
            return personaList(knex, params);
        }
        if (option === 'persona' && action === 'insert') {
            return personaInsert(knex, ctx, params);
        }
        if (option === 'persona' && action === 'update') {
            return personaUpdate(knex, ctx, params);
        }
        if (option === 'persona' && action === 'delete') {
            return personaDelete(knex, params);
        }
        if (option === 'user' && action === 'picklist') {
            return userPicklist(knex, params);
        }

        throw new Error('ERR_ACTION_404: Action tidak dikenal');
    },
};
