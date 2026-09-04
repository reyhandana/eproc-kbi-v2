/** Mirror `Str::slug($name, '-')` — sederhana untuk module_id. */
export function slugKebab(input: string): string {
    return input
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '');
}

/** Mirror `Str::studly` untuk `module_id` kebab — `dev-foo` → `DevFoo`. */
export function studlyFromKebab(moduleId: string): string {
    return moduleId
        .split('-')
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join('');
}
