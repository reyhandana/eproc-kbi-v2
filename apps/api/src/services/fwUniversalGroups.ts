/** Grup baseline yang dimiliki semua akun — tidak ditampilkan di pemilih grup aktif. */
export const FW_UNIVERSAL_GROUP_IDS = new Set(['grp-staf', 'grp-staff']);

/** Apakah `group_id` grup universal (semua user). */
export function isUniversalUserGroupId(groupId: unknown): boolean {
    const g = String(groupId ?? '').trim();
    return g !== '' && FW_UNIVERSAL_GROUP_IDS.has(g);
}

/** Daftar grup yang boleh dipilih user untuk sesi aktif. */
export function filterSelectableGroupIds(groupIds: string[]): string[] {
    return groupIds.filter((id) => !isUniversalUserGroupId(id));
}
