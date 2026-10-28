import type { StageContext, StageModule } from '../types.js';
import { withOps } from '../opStage.js';
import { penetapanBatal, penetapanGet, penetapanRekomendasi, penetapanSppUpload, penetapanTetapkan } from './service.js';

/**
 * StageModule penetapan_pemenang — tutup tahap hanya bila penetapan status ditetapkan.
 * Query Knex ke tabel penetapan; jangan impor penetapan handler.
 */
function createPenetapanStageBase(): StageModule {
    return {
        code: 'penetapan_pemenang',
        name: 'Penetapan Pemenang',
        category: 'approval-doc',
        inputSchema: {},
        documentRequirements: [],
        actorGroups: ['tim-pengadaan', 'developer'],
        producesApproval: true,
        uiComponent: 'StageStubPanel',

        /** Saat tahap dibuka — no-op jika tabel belum ada. */
        async onOpen(ctx: StageContext): Promise<void> {
            const has = await ctx.knex.schema.hasTable('penetapan');
            if (!has) {
                return;
            }
            /* Tabel siap; rekomendasi/tetapkan lewat modul penetapan. */
        },

        /** Submit tahap: echo payload. */
        async onSubmit(_ctx: StageContext, payload: unknown): Promise<unknown> {
            return { ok: true, code: 'penetapan_pemenang', payload: payload ?? null };
        },

        /**
         * Hard close: wajib penetapan berstatus ditetapkan.
         */
        async validateCanClose(ctx: StageContext): Promise<{ ok: boolean; reasons: string[] }> {
            const reasons: string[] = [];
            const has = await ctx.knex.schema.hasTable('penetapan');
            if (!has) {
                reasons.push(
                    'Tabel penetapan belum tersedia. Hubungi administrator sebelum menutup tahap.',
                );
                return { ok: false, reasons };
            }

            const row = await ctx
                .knex('penetapan')
                .where({ paket_id: ctx.paketId, instansi_id: ctx.tenantId })
                .first();

            if (!row) {
                reasons.push('Belum ada penetapan pemenang untuk paket ini.');
                return { ok: false, reasons };
            }

            const status = String(
                (row as { penetapan_status?: string }).penetapan_status ?? '',
            ).trim();
            if (status !== 'ditetapkan') {
                reasons.push(
                    `Penetapan belum berstatus ditetapkan (saat ini: ${status || 'kosong'}).`,
                );
                return { ok: false, reasons };
            }

            return { ok: true, reasons };
        },

        /** Setelah validasi lolos — no-op. */
        async onClose(_ctx: StageContext): Promise<void> {
            /* Status tahap ditutup oleh Stage Engine paket. */
        },

        /** Ringkasan status penetapan + PIC aktif. */
        async getSummary(ctx: StageContext): Promise<unknown> {
            const hasPenetapan = await ctx.knex.schema.hasTable('penetapan');
            if (!hasPenetapan) {
                return {
                    code: 'penetapan_pemenang',
                    stub: false,
                    available: false,
                    penetapan_status: null,
                };
            }

            const row = await ctx
                .knex('penetapan')
                .where({ paket_id: ctx.paketId, instansi_id: ctx.tenantId })
                .first();

            let picAktif: string | null = null;
            if (await ctx.knex.schema.hasTable('pic')) {
                const pic = await ctx
                    .knex('pic')
                    .where({
                        paket_id: ctx.paketId,
                        instansi_id: ctx.tenantId,
                        pic_status: 'aktif',
                    })
                    .first();
                picAktif = pic ? String((pic as { user_id: string }).user_id) : null;
            }

            return {
                code: 'penetapan_pemenang',
                stub: false,
                available: true,
                name: 'Penetapan Pemenang',
                penetapan_status: row
                    ? String((row as { penetapan_status?: string }).penetapan_status ?? '')
                    : null,
                vendor_id_pemenang: row
                    ? String((row as { vendor_id_pemenang?: string }).vendor_id_pemenang ?? '')
                    : null,
                pic_aktif_user_id: picAktif,
            };
        },
    };
}

/** StageModule penetapan_pemenang dengan op tulis + view baca (stage/submit · stage/summary). */
export function createPenetapanStage(): StageModule {
    return withOps(createPenetapanStageBase(), {
    ops: {
        rekomendasi: { run: penetapanRekomendasi },
        tetapkan: { run: penetapanTetapkan },
        spp_upload: { run: penetapanSppUpload },
        batal: { run: penetapanBatal },
    },
    views: {
        get: penetapanGet,
    },
});
}
