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
    ensureDefaultFavicon,
    loadBrandingPaths,
    normalizeBrandingSlot,
    uploadBrandLogo,
} from '../_shared/fwBrandingService.js';
import {
    decodeLoginMediaUpload,
    deleteLoginMedia,
    listLoginMedia,
    uploadLoginMedia,
} from '../_shared/fwLoginMediaService.js';
import {
    deleteBerandaShortcut,
    insertBerandaShortcut,
    listAllBerandaShortcuts,
    updateBerandaShortcut,
} from '../_shared/berandaShortcutService.js';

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
    await ensureDefaultFavicon(knex, userId);
    const fields = await listAppearanceConfigRows(knex);
    const brandingPaths = await loadBrandingPaths(knex);
    const loginMedia = await listLoginMedia().catch(() => []);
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
        login_media: loginMedia,
        sections: [
            { id: 'tema', label: 'Tema', groups: ['semantic', 'surface'] },
            { id: 'branding', label: 'Branding', groups: ['branding'] },
            { id: 'login-media', label: 'Latar Login' },
            { id: 'beranda', label: 'Beranda' },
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

/** Daftar media latar halaman login. */
async function loginMediaList() {
    const items = await listLoginMedia();
    return { items };
}

/** Unggah gambar/video latar login. */
async function loginMediaUpload(params: Record<string, unknown>) {
    const { buffer, originalName } = decodeLoginMediaUpload(params);
    const saved = await uploadLoginMedia(buffer, originalName);
    return {
        result: { ok: true, item: saved, items: await listLoginMedia() },
        message: 'Media latar login berhasil diunggah',
    };
}

/** Hapus satu berkas media latar login. */
async function loginMediaDelete(params: Record<string, unknown>) {
    const fileName = String(params.file_name ?? params.name ?? '').trim();
    if (!fileName) {
        throw new Error('ERR_VALIDATE_422: Nama berkas wajib diisi.');
    }
    await deleteLoginMedia(fileName);
    return {
        result: { ok: true, items: await listLoginMedia() },
        message: 'Media latar login dihapus',
    };
}

/** Daftar shortcut beranda (admin). */
async function shortcutList(knex: Knex) {
    return await listAllBerandaShortcuts(knex);
}

/** Tambah shortcut beranda. */
async function shortcutInsert(knex: Knex, userId: string, params: Record<string, unknown>) {
    const row = await insertBerandaShortcut(knex, userId, params);
    return { result: { ok: true, row }, message: 'Shortcut berhasil ditambahkan' };
}

/** Ubah shortcut beranda. */
async function shortcutUpdate(knex: Knex, userId: string, params: Record<string, unknown>) {
    const row = await updateBerandaShortcut(knex, userId, params);
    return { result: { ok: true, row }, message: 'Shortcut berhasil diperbarui' };
}

/** Hapus shortcut beranda. */
async function shortcutDelete(knex: Knex, params: Record<string, unknown>) {
    await deleteBerandaShortcut(knex, params);
    return { result: { ok: true }, message: 'Shortcut dihapus' };
}

/** Picklist modul aktif untuk shortcut dan modul pembuka default. */
async function picklistModules(knex: Knex, params: Record<string, unknown>) {
    try {
        const keyword = String(params.keyword ?? '').trim();
        let q = knex('fw_modules').where({ active: 1 }).orderBy('name');
        if (keyword !== '') {
            q = q.where((b) => {
                b.whereILike('module_id', `%${keyword}%`)
                    .orWhereILike('name', `%${keyword}%`)
                    .orWhereILike('menu', `%${keyword}%`);
            });
        }
        const rows = await q.limit(500).select('module_id', 'name', 'icon');
        return (rows as Record<string, unknown>[]).map((r) => ({
            module_id: String(r.module_id),
            name: String(r.name ?? ''),
            icon: r.icon != null ? String(r.icon) : null,
            label: `${String(r.name ?? r.module_id)} (${String(r.module_id)})`,
        }));
    } catch {
        return [];
    }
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
            case 'login_media.list':
                return await loginMediaList();
            case 'login_media.upload':
                return await loginMediaUpload(params);
            case 'login_media.delete':
                return await loginMediaDelete(params);
            case 'shortcut.list':
                return await shortcutList(knex);
            case 'shortcut.insert':
                return await shortcutInsert(knex, ctx.userId, params);
            case 'shortcut.update':
                return await shortcutUpdate(knex, ctx.userId, params);
            case 'shortcut.delete':
                return await shortcutDelete(knex, params);
            case 'picklist.modules':
                return await picklistModules(knex, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default konfigurasiTampilanModule;
