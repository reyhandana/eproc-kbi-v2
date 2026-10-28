import type { StageContext, StageModule } from '../types.js';

/**
 * StageModule reverse_auction — query Knex ke lelang.
 * Jangan impor apps/mod/bidding/* (isolasi Stage di folder paket).
 */
export function createLelangStage(): StageModule {
    return {
        code: 'reverse_auction',
        name: 'Reverse Auction (Lelang)',
        category: 'submission',
        inputSchema: {},
        documentRequirements: [],
        actorGroups: ['tim-pengadaan', 'developer', 'vendor'],
        producesApproval: false,
        uiComponent: 'StageStubPanel',

        /** Saat tahap dibuka — no-op jika tabel belum ada. */
        async onOpen(ctx: StageContext): Promise<void> {
            const has = await ctx.knex.schema.hasTable('lelang');
            if (!has) {
                return;
            }
            /* Konfigurasi lelang lewat modul bidding. */
        },

        /** Submit tahap: echo payload (bid dikelola di bidding). */
        async onSubmit(_ctx: StageContext, payload: unknown): Promise<unknown> {
            return { ok: true, code: 'reverse_auction', payload: payload ?? null };
        },

        /** Tutup tahap hanya jika lelang closed (atau belum dikonfigurasi). */
        async validateCanClose(ctx: StageContext): Promise<{ ok: boolean; reasons: string[] }> {
            const reasons: string[] = [];
            const has = await ctx.knex.schema.hasTable('lelang');
            if (!has) {
                reasons.push('Tabel lelang belum tersedia. Hubungi administrator.');
                return { ok: false, reasons };
            }

            const row = await ctx.knex('lelang')
                .where({
                    paket_tahap_id: ctx.paketTahapId,
                    instansi_id: ctx.tenantId,
                })
                .first();

            if (!row) {
                reasons.push('Belum ada konfigurasi lelang. Simpan konfigurasi lalu tutup lelang sebelum menutup tahap.');
                return { ok: false, reasons };
            }

            const status = String((row as { lelang_status?: string }).lelang_status ?? '');
            if (status !== 'closed') {
                reasons.push(`Lelang masih berstatus ${status || 'tidak diketahui'} (harus ditutup).`);
            }

            return { ok: reasons.length === 0, reasons };
        },

        /** Setelah validasi lolos — no-op. */
        async onClose(_ctx: StageContext): Promise<void> {
            /* Status tahap ditutup oleh Stage Engine paket. */
        },

        /** Ringkasan status lelang + jumlah bid. */
        async getSummary(ctx: StageContext): Promise<unknown> {
            const has = await ctx.knex.schema.hasTable('lelang');
            if (!has) {
                return { code: 'reverse_auction', available: false, lelang_status: null, bid_count: 0 };
            }
            const row = await ctx.knex('lelang')
                .where({ paket_tahap_id: ctx.paketTahapId, instansi_id: ctx.tenantId })
                .first();
            let bidCount = 0;
            if (row && (await ctx.knex.schema.hasTable('lelang_bid'))) {
                const c = await ctx.knex('lelang_bid')
                    .where({ lelang_id: (row as { lelang_id: string }).lelang_id })
                    .count({ c: '*' })
                    .first();
                bidCount = Number(c?.c ?? 0);
            }
            return {
                code: 'reverse_auction',
                available: true,
                name: 'Reverse Auction (Lelang)',
                lelang_status: row ? (row as { lelang_status?: string }).lelang_status : null,
                bid_count: bidCount,
            };
        },
    };
}
