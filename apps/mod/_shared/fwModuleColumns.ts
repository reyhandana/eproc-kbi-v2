/** Kolom fw_modules — SELECT eksplisit (hindari select('*')). */
export const FW_MODULE_COLUMNS = [
    'module_id',
    'slug',
    'module',
    'name',
    'description',
    'menu',
    'icon',
    'active',
    'onmenu',
    'onview',
    'sort_order',
    'meta',
    'created_at',
    'updated_at',
] as const;

/** Kolom fw_actions — SELECT eksplisit. */
export const FW_ACTION_COLUMNS = [
    'module_id',
    'action_id',
    'option',
    'action',
    'description',
    'log',
    'created_at',
    'updated_at',
] as const;

/** Kolom fw_groups untuk list admin — SELECT eksplisit. */
export const FW_GROUP_LIST_COLUMNS = ['group_id', 'name', 'description', 'level', 'active', 'meta'] as const;
