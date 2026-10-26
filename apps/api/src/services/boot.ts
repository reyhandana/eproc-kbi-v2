import { createHash, randomBytes } from 'node:crypto';
import type { Knex } from 'knex';
import type { AppEnv } from '../config/env.js';
import type { FwUserPublicRow } from '../auth/fwUserColumns.js';
import { serializeUserForApi } from '../auth/sanctum.js';
import { encryptPermissionsValue } from './payload.js';
import {
    getUserModules,
    getUserPermissions,
    listUserGroups,
    resolveDefaultSessionGroupId,
    SESSION_GROUP_ALL,
    syncSessionActiveGroupId,
} from './rbac.js';
import { menuRowsToTreePayload } from './menuTree.js';
import { buildRealtimeBootPayload } from '../config/realtimeConfig.js';
import { resolveRepoRoot } from './moduleLoader.js';
import { sharedModuleCandidates } from '../config/paths.js';
import { buildDemoBootSection, resolveDemoImpersonation } from './fwDemoMode.js';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function createSessionId(): string {
    return createHash('md5').update(randomBytes(32)).digest('hex');
}

type UiAppearanceBoot = {
    css_vars: Record<string, string>;
    ui_tw_theme: Record<string, string>;
    ui_sidebar_icon_shape: string;
    ui_header_prefs: Record<string, unknown>;
    ui_table_style: Record<string, unknown>;
    ui_form_style?: Record<string, unknown>;
    ui_soft?: Record<string, string>;
    ui_accent_catalog?: unknown[];
    ui_branding: Record<string, string>;
    ui_defaults?: { theme_mode?: string; menu_layout?: string };
    /** Kosong = tidak mengatur; first-load grup dan param10 tetap lebih dulu. */
    ui_startup_module_id?: string;
};

/** Muat konfigurasi tampilan dari fw_meta (modul _shared; aman jika tabel belum ada). */
async function loadUiAppearanceForBoot(knex: Knex): Promise<UiAppearanceBoot> {
    const root = resolveRepoRoot();
    const candidates = sharedModuleCandidates(root, 'fwAppearanceConfig');

    for (const filePath of candidates) {
        if (!existsSync(filePath)) {
            continue;
        }
        try {
            const mod = (await import(pathToFileURL(filePath).href)) as {
                loadAppearanceBootPayload?: (k: Knex) => Promise<UiAppearanceBoot>;
                loadAppearanceCssVars?: (k: Knex) => Promise<Record<string, string>>;
            };
            if (typeof mod.loadAppearanceBootPayload === 'function') {
                return await mod.loadAppearanceBootPayload(knex);
            }
            if (typeof mod.loadAppearanceCssVars === 'function') {
                const css_vars = await mod.loadAppearanceCssVars(knex);
                return {
                    css_vars,
                    ui_tw_theme: {},
                    ui_sidebar_icon_shape: 'plain',
                    ui_header_prefs: { tabsVisible: true, newTabPosition: 'right' },
                    ui_table_style: {},
                    ui_form_style: {},
                    ui_soft: {},
                    ui_accent_catalog: [],
                    ui_branding: {
                        logo_app: '',
                        logo_app_short: '',
                        logo_login: '',
                        logo_app_width: '40px',
                        logo_app_height: '40px',
                        logo_app_short_width: '36px',
                        logo_app_short_height: '36px',
                        logo_login_width: '40px',
                        logo_login_height: '40px',
                        logo_app_display: 'logo-text',
                        logo_login_display: 'logo-text',
                    },
                    ui_defaults: { theme_mode: 'light', menu_layout: 'vertical' },
                };
            }
        } catch {
            /* coba path berikutnya */
        }
    }

    return {
        css_vars: {},
        ui_tw_theme: {},
        ui_sidebar_icon_shape: 'plain',
        ui_header_prefs: { tabsVisible: true, newTabPosition: 'right' },
        ui_table_style: {},
        ui_form_style: {},
        ui_soft: {},
        ui_accent_catalog: [],
        ui_branding: {
            logo_app: '',
            logo_app_short: '',
            logo_login: '',
            logo_app_width: '40px',
            logo_app_height: '40px',
            logo_app_short_width: '36px',
            logo_app_short_height: '36px',
            logo_login_width: '40px',
            logo_login_height: '40px',
            logo_app_display: 'logo-text',
            logo_login_display: 'logo-text',
        },
        ui_defaults: { theme_mode: 'light', menu_layout: 'vertical' },
    };
}

/** Konteks domain user dari `eprocStruktur` (aman jika tabel/modul belum ada). */
async function loadUserDomainContextForBoot(
    knex: Knex,
    user: FwUserPublicRow,
): Promise<Record<string, unknown>> {
    const empty = {
        instansi: null,
        jabatan: null,
        organisasi: null,
        instansi_list: [] as unknown[],
    };
    const root = resolveRepoRoot();
    const candidates = sharedModuleCandidates(root, 'eprocStruktur');

    for (const filePath of candidates) {
        if (!existsSync(filePath)) {
            continue;
        }
        try {
            const mod = (await import(pathToFileURL(filePath).href)) as {
                buildUserDomainContextForBoot?: (
                    k: Knex,
                    userId: string,
                    apiUser?: Record<string, unknown>,
                ) => Promise<Record<string, unknown>>;
            };
            if (typeof mod.buildUserDomainContextForBoot === 'function') {
                return await mod.buildUserDomainContextForBoot(
                    knex,
                    user.user_id,
                    user as unknown as Record<string, unknown>,
                );
            }
        } catch {
            /* coba path berikutnya */
        }
    }

    return empty;
}

export async function getOrCreateSessionId(
    knex: Knex,
    user: FwUserPublicRow,
    headerSessionId: string | undefined,
    ip: string,
    userAgent: string,
    kodeClient: string,
): Promise<string> {
    const sid = (headerSessionId ?? '').trim();
    if (sid !== '' && sid !== '0') {
        const exists = await knex('fw_sessions').where({ session_id: sid }).first();
        if (exists !== undefined) {
            return sid;
        }
    }

    const active = await knex('fw_sessions')
        .where({ user_id: user.user_id })
        .whereNull('time_logout')
        .orderBy('time_login', 'desc')
        .first();

    if (active !== undefined) {
        return String((active as { session_id: string }).session_id);
    }

    const membership = await knex('fw_group_has_users')
        .where('user_id', user.user_id)
        .orderBy('group_id')
        .select('group_id');
    const groupIds = membership.map((r) => String((r as { group_id: string }).group_id));
    const groupId = resolveDefaultSessionGroupId(groupIds);

    const newSessionId = createSessionId();
    await knex('fw_sessions').insert({
        session_id: newSessionId,
        user_id: user.user_id,
        group_id: groupId,
        ip_address: ip,
        user_agent: userAgent,
        time_login: knex.fn.now(),
        kode_client: kodeClient,
    });

    return newSessionId;
}

export async function buildBootPayload(
    knex: Knex,
    env: AppEnv,
    user: FwUserPublicRow,
    headers: { sessionId?: string; forwardedFor?: string; userAgent?: string; clientIp?: string },
): Promise<Record<string, unknown>> {
    const ip =
        (headers.clientIp && headers.clientIp.trim() !== '' ? headers.clientIp : undefined) ??
        headers.forwardedFor?.split(',')[0]?.trim() ??
        '127.0.0.1';
    const ua = headers.userAgent ?? '';

    const sessionId = await getOrCreateSessionId(
        knex,
        user,
        headers.sessionId,
        ip,
        ua,
        env.fw.kodeClient,
    );

    /** Actor = JWT; efektif = persona bila mode demo impersonating. */
    const demoResolved = await resolveDemoImpersonation(knex, env, user, sessionId);
    const effectiveUser = demoResolved.effectiveUser;
    const sessionOwnerUserId = demoResolved.actorUser.user_id;

    const activeGroupId = await syncSessionActiveGroupId(knex, effectiveUser.user_id, sessionId, {
        sessionOwnerUserId,
    });
    const groups = await listUserGroups(knex, effectiveUser.user_id);

    const rbacScopeGroup =
        activeGroupId === SESSION_GROUP_ALL || activeGroupId === null ? null : activeGroupId;

    const modulesRows = await getUserModules(knex, effectiveUser.user_id, {
        activeGroupId: rbacScopeGroup,
    });
    const tree = menuRowsToTreePayload(modulesRows);

    const permissionsList = await getUserPermissions(knex, effectiveUser.user_id, {
        activeGroupId: rbacScopeGroup,
    });
    const permissions = encryptPermissionsValue(permissionsList, env.fw);

    const uiAppearance = await loadUiAppearanceForBoot(knex);
    const userContext = await loadUserDomainContextForBoot(knex, effectiveUser);

    const userPayload = serializeUserForApi(effectiveUser);
    if (demoResolved.impersonating) {
        const baseNama = String(userPayload.nama ?? userPayload.username ?? '').trim() || 'User';
        userPayload.nama = `${baseNama} (Demo)`;
    }

    const demoSection = await buildDemoBootSection(knex, env, demoResolved);

    return {
        user: userPayload,
        user_context: userContext,
        modules: tree,
        groups,
        active_group_id: activeGroupId,
        demo: demoSection,
        config: {
            app_name: env.fw.appName,
            app_sub_name: env.fw.appSubName,
            app_description: env.fw.appDescription,
            version: env.fw.version,
            theme_mode: env.fw.themeMode,
            theme_style: env.fw.themeStyle,
            sidebar_right: env.fw.sidebarRight,
            tab_max: env.fw.tabMax,
            encrypt: env.fw.encrypt,
            pendataan_rilis_active: [],
            ui_css_vars: uiAppearance.css_vars,
            ui_tw_theme: uiAppearance.ui_tw_theme,
            ui_sidebar_icon_shape: uiAppearance.ui_sidebar_icon_shape,
            ui_header_prefs: uiAppearance.ui_header_prefs ?? {
                tabsVisible: true,
                newTabPosition: 'right',
            },
            ui_table_style: uiAppearance.ui_table_style ?? {},
            ui_form_style: uiAppearance.ui_form_style ?? {},
            ui_soft: uiAppearance.ui_soft ?? {},
            ui_accent_catalog: uiAppearance.ui_accent_catalog ?? [],
            ui_branding: uiAppearance.ui_branding ?? {
                logo_app: '',
                logo_app_short: '',
                logo_login: '',
                logo_app_width: '40px',
                logo_app_height: '40px',
                logo_app_short_width: '36px',
                logo_app_short_height: '36px',
                logo_login_width: '40px',
                logo_login_height: '40px',
                logo_app_display: 'logo-text',
                logo_login_display: 'logo-text',
            },
            ui_defaults: uiAppearance.ui_defaults ?? {
                theme_mode: 'light',
                menu_layout: 'vertical',
            },
            ui_startup_module_id: uiAppearance.ui_startup_module_id ?? '',
        },
        session_id: sessionId,
        permissions,
        realtime: buildRealtimeBootPayload(env.realtime),
    };
}
