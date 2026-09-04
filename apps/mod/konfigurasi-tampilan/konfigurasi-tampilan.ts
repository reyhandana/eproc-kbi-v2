import type { Knex } from 'knex';
import { listAppearancePresets } from '../_shared/fwAppearancePresets.js';
import {
    ensureUiAppearanceMetaRows,
    FW_FONT_FAMILY_OPTIONS,
    listAppearanceConfigRows,
    saveAppearanceConfig,
} from '../_shared/fwMetaService.js';
import {
    buildBrandingBootPayload,
    loadAppearanceValuesByKey,
} from '../_shared/fwAppearanceConfig.js';
import {
    applyAppearanceImportDocument,
    buildAppearanceExportDocument,
    parseAppearanceImportPayload,
} from '../_shared/fwAppearanceExportImport.js';
import {
    decodeBrandAssetUpload,
    deleteBrandLogo,
    ensureBrandingMetaRows,
    loadBrandingPaths,
    normalizeBrandingSlot,
    uploadBrandLogo,
} from '../_shared/fwBrandingService.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Daftar field konfigurasi + nilai dari fw_meta + opsi font. */
async function dataList(knex: Knex, userId: string) {
    await ensureUiAppearanceMetaRows(knex, userId);
    await ensureBrandingMetaRows(knex, userId);
    const fields = await listAppearanceConfigRows(knex);
    const brandingPaths = await loadBrandingPaths(knex);
    return {
        fields,
        font_options: FW_FONT_FAMILY_OPTIONS,
        presets: listAppearancePresets(),
        branding: {
            logo_app: brandingPaths.app,
            logo_app_short: brandingPaths['app-short'],
            logo_login: brandingPaths.login,
            favicon: brandingPaths.favicon,
            login_bg: brandingPaths['login-bg'],
        },
        sections: [
            { id: 'tema', label: 'Tema', groups: ['semantic', 'surface'] },
            { id: 'branding', label: 'Branding', groups: ['branding'] },
            { id: 'layout', label: 'Layout', groups: ['sidebar', 'header', 'typography'] },
            { id: 'komponen', label: 'Komponen', groups: ['form', 'table'] },
            { id: 'environment', label: 'Environment', groups: ['env-secrets'] },
        ],
    };
}

/** Simpan batch nilai; kembalikan CSS variables terbaru untuk apply di browser. */
async function dataSave(knex: Knex, userId: string, params: Record<string, unknown>) {
    const raw = params.items;
    const items = Array.isArray(raw)
        ? raw.map((row) => ({
              meta_key: String((row as { meta_key?: string }).meta_key ?? ''),
              value: String((row as { value?: string }).value ?? ''),
          }))
        : [];

    const appearance = await saveAppearanceConfig(knex, userId, items);
    return {
        result: { ok: true, ...appearance },
        message: 'Konfigurasi tampilan berhasil disimpan',
    };
}

/** Pesan sukses unggah per slot branding. */
function brandUploadMessage(slot: string): string {
    if (slot === 'app') return 'Logo aplikasi berhasil diunggah';
    if (slot === 'app-short') return 'Logo pendek berhasil diunggah';
    if (slot === 'login') return 'Logo login berhasil diunggah';
    if (slot === 'favicon') return 'Favicon berhasil diunggah';
    if (slot === 'login-bg') return 'Latar login berhasil diunggah';
    return 'Berkas branding berhasil diunggah';
}

/** Pesan sukses hapus per slot branding. */
function brandDeleteMessage(slot: string): string {
    if (slot === 'app') return 'Logo aplikasi dihapus';
    if (slot === 'app-short') return 'Logo pendek dihapus';
    if (slot === 'login') return 'Logo login dihapus';
    if (slot === 'favicon') return 'Favicon dihapus';
    if (slot === 'login-bg') return 'Latar login dihapus';
    return 'Berkas branding dihapus';
}

/** Unggah aset branding (logo / favicon / latar login). */
async function brandUpload(knex: Knex, userId: string, params: Record<string, unknown>) {
    const slot = normalizeBrandingSlot(params.slot);
    if (!slot) {
        throw new Error(
            'ERR_VALIDATE_422: Slot branding tidak valid (app, app-short, login, favicon, atau login-bg).',
        );
    }
    const decoded = decodeBrandAssetUpload(slot, params);
    const saved = await uploadBrandLogo(knex, userId, slot, decoded);
    const values = await loadAppearanceValuesByKey(knex);
    return {
        result: {
            ok: true,
            slot: saved.slot,
            path: saved.path,
            ui_branding: buildBrandingBootPayload(values),
        },
        message: brandUploadMessage(slot),
    };
}

/** Export konfigurasi tampilan + path logo sebagai dokumen JSON. */
async function dataExport(knex: Knex, params: Record<string, unknown>) {
    const label = String(params.label ?? '').trim();
    return await buildAppearanceExportDocument(knex, label || undefined);
}

/** Import konfigurasi tampilan dari dokumen JSON (nilai + path logo). */
async function dataImport(knex: Knex, userId: string, params: Record<string, unknown>) {
    const raw = params.payload ?? params.data;
    const doc = parseAppearanceImportPayload(raw);
    const applied = await applyAppearanceImportDocument(knex, userId, doc);
    return {
        result: { ok: true, ...applied },
        message: 'Konfigurasi tampilan berhasil diimpor',
    };
}

/** Hapus aset branding yang sudah diunggah. */
async function brandDelete(knex: Knex, userId: string, params: Record<string, unknown>) {
    const slot = normalizeBrandingSlot(params.slot);
    if (!slot) {
        throw new Error(
            'ERR_VALIDATE_422: Slot branding tidak valid (app, app-short, login, favicon, atau login-bg).',
        );
    }
    await deleteBrandLogo(knex, userId, slot);
    const values = await loadAppearanceValuesByKey(knex);
    return {
        result: {
            ok: true,
            slot,
            ui_branding: buildBrandingBootPayload(values),
        },
        message: brandDeleteMessage(slot),
    };
}

const konfigurasiTampilanModule = {
    async handle(
        knex: Knex,
        ctx: Ctx,
        option: string,
        action: string,
        params: Record<string, unknown>,
    ) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        switch (`${option}.${action}`) {
            case 'data.list':
                return await dataList(knex, ctx.userId);
            case 'data.save':
                return await dataSave(knex, ctx.userId, params);
            case 'export.config':
            case 'data.export':
                return await dataExport(knex, params);
            case 'import.config':
            case 'data.import':
                return await dataImport(knex, ctx.userId, params);
            case 'brand.upload':
                return await brandUpload(knex, ctx.userId, params);
            case 'brand.delete':
                return await brandDelete(knex, ctx.userId, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default konfigurasiTampilanModule;
