import type { StageContext, StageModule } from '../types.js';
import { withOps } from '../opStage.js';
import { spkDokumenDelete, spkDokumenUpload, spkGet, spkKontrakBuat, spkKontrakUbah, spkSimpan } from './service.js';

/**
 * StageModule po_spk — tutup tahap hanya bila baris po_spk ada untuk kontrak paket.
 * Query Knex ke tabel kontrak/po_spk; jangan impor kontrak handler.
 */
function createPoSpkStageBase(): StageModule {
    return {
        code: 'po_spk',
        name: 'PO / SPK',
        category: 'closure',
        inputSchema: {},
        documentRequirements: [],
        actorGroups: ['tim-pengadaan', 'developer'],
        producesApproval: false,
        uiComponent: 'StageStubPanel',

        /** Saat tahap dibuka — no-op jika tabel belum ada. */
        async onOpen(ctx: StageContext): Promise<void> {
            const has = await ctx.knex.schema.hasTable('po_spk');
            if (!has) {
                return;
            }
            /* Tabel siap; isi PO/SPK lewat modul kontrak. */
        },

        /** Submit tahap: echo payload. */
        async onSubmit(_ctx: StageContext, payload: unknown): Promise<unknown> {
            return { ok: true, code: 'po_spk', payload: payload ?? null };
        },

        /**
         * Hard close: wajib ada kontrak paket + baris po_spk.
         */
        async validateCanClose(ctx: StageContext): Promise<{ ok: boolean; reasons: string[] }> {
            const reasons: string[] = [];
            const hasKontrak = await ctx.knex.schema.hasTable('contract');
            const hasPo = await ctx.knex.schema.hasTable('po_spk');
            if (!hasKontrak || !hasPo) {
                reasons.push(
                    'Tabel kontrak/PO belum tersedia. Hubungi administrator sebelum menutup tahap.',
                );
                return { ok: false, reasons };
            }

            const kontrak = await ctx
                .knex('contract')
                .where({ paket_id: ctx.paketId, instansi_id: ctx.tenantId })
                .first();

            if (!kontrak) {
                reasons.push('Belum ada kontrak untuk paket ini. Buat kontrak di modul Kontrak.');
                return { ok: false, reasons };
            }

            const kontrakId = String((kontrak as { contract_id: string }).contract_id);
            const po = await ctx
                .knex('po_spk')
                .where({ contract_id: kontrakId, instansi_id: ctx.tenantId })
                .first();

            if (!po) {
                reasons.push('PO/SPK belum diisi untuk kontrak paket ini.');
                return { ok: false, reasons };
            }

            return { ok: true, reasons };
        },

        /** Setelah validasi lolos — no-op. */
        async onClose(_ctx: StageContext): Promise<void> {
            /* Status tahap ditutup oleh Stage Engine paket. */
        },

        /** Ringkasan status PO/SPK. */
        async getSummary(ctx: StageContext): Promise<unknown> {
            const hasKontrak = await ctx.knex.schema.hasTable('contract');
            const hasPo = await ctx.knex.schema.hasTable('po_spk');
            if (!hasKontrak || !hasPo) {
                return {
                    code: 'po_spk',
                    stub: false,
                    available: false,
                    po_spk_status: null,
                };
            }

            const kontrak = await ctx
                .knex('contract')
                .where({ paket_id: ctx.paketId, instansi_id: ctx.tenantId })
                .first();

            if (!kontrak) {
                return {
                    code: 'po_spk',
                    stub: false,
                    available: true,
                    name: 'PO / SPK',
                    contract_id: null,
                    po_spk_status: null,
                };
            }

            const kontrakId = String((kontrak as { contract_id: string }).contract_id);
            const po = await ctx
                .knex('po_spk')
                .where({ contract_id: kontrakId, instansi_id: ctx.tenantId })
                .first();

            return {
                code: 'po_spk',
                stub: false,
                available: true,
                name: 'PO / SPK',
                contract_id: kontrakId,
                po_spk_id: po ? String((po as { po_spk_id: string }).po_spk_id) : null,
                po_spk_status: po
                    ? String((po as { po_spk_status?: string }).po_spk_status ?? '')
                    : null,
            };
        },
    };
}

/** Grup yang boleh mengelola kontrak/SPK (legal ikut selain panitia). */
const SPK_GROUPS = ['tim-pengadaan', 'developer', 'legal'];

/** StageModule po_spk dengan op tulis + view baca (stage/submit · stage/summary). */
export function createPoSpkStage(): StageModule {
    return withOps(createPoSpkStageBase(), {
    ops: {
        kontrak_buat: { run: spkKontrakBuat, groups: SPK_GROUPS },
        kontrak_ubah: { run: spkKontrakUbah, groups: SPK_GROUPS },
        simpan: { run: spkSimpan, groups: SPK_GROUPS },
        dokumen_upload: { run: spkDokumenUpload, groups: SPK_GROUPS },
        dokumen_delete: { run: spkDokumenDelete, groups: SPK_GROUPS },
    },
    views: {
        get: spkGet,
    },
});
}
