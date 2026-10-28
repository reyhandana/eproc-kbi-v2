/**
 * Pesan validasi isian wajib untuk form (tab `{id}-edit` / dialog).
 * Selalu sebutkan label field yang belum diisi bila daftar tersedia.
 */

/** Susun pesan "Lengkapi isian yang wajib" + daftar label field kosong. */
export function formatRequiredFieldsMessage(missingLabels: Iterable<string>): string {
    const labels = [...missingLabels]
        .map((l) => String(l ?? '').trim())
        .filter((l) => l !== '');
    // Dedup jaga urutan pertama.
    const seen = new Set<string>();
    const unique: string[] = [];
    for (const l of labels) {
        if (seen.has(l)) continue;
        seen.add(l);
        unique.push(l);
    }
    if (unique.length === 0) {
        return 'Lengkapi isian yang wajib.';
    }
    return `Lengkapi isian yang wajib: ${unique.join(', ')}.`;
}
