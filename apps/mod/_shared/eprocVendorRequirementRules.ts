/** Jenis kelengkapan yang masuk hitungan persen terverifikasi. */
export type CountedRequirement = {
    kode: string;
    weight: number;
    counted: boolean;
    critical: boolean;
    /** Berlaku untuk tipe penyedia ini (perorangan menyembunyikan sebagian). */
    applicable: boolean;
    /** Ada versi disetujui yang masih berlaku. */
    approvedUsable: boolean;
};

/** Hasil persen terverifikasi berbobot. */
export type VerifiedCompletion = {
    percent: number;
    criticalMissing: string[];
};

/** Pembilang/penyebut hanya jenis counted dan applicable. Pending tidak menaikkan pembilang. */
export function verifiedCompletion(items: CountedRequirement[]): VerifiedCompletion {
    let num = 0;
    let den = 0;
    const criticalMissing: string[] = [];
    for (const item of items) {
        if (!item.applicable) continue;
        if (item.critical && !item.approvedUsable) criticalMissing.push(item.kode);
        if (!item.counted) continue;
        const weight = Number(item.weight);
        const w = Number.isFinite(weight) && weight > 0 ? weight : 0;
        den += w;
        if (item.approvedUsable) num += w;
    }
    const percent = den === 0 ? 0 : Math.round((num / den) * 100);
    return { percent, criticalMissing };
}

/** Aktivasi pertama ditolak bila di bawah ambang atau item kritis belum disetujui. */
export function activationBlocked(percent: number, minimum: number, criticalMissing: string[]): string | null {
    const min = Number.isFinite(minimum) ? minimum : 90;
    if (criticalMissing.length > 0) {
        return 'Item kritis belum disetujui.';
    }
    if (percent < min) {
        return `Kelengkapan terverifikasi ${percent}% belum mencapai ambang ${min}%.`;
    }
    return null;
}

/** Satu sumber mapping untuk satu persyaratan. */
export type MapSource = {
    kode: string;
    operator: 'all' | 'any' | 'conditional';
    selected: boolean;
};

/**
 * Pemenuhan sumber profil.
 * `all` menuntut setiap sumber terpilih. `any` menuntut salah satu.
 * `conditional` disimpan dan pada irisan ini dianggap opsional.
 */
export function profileSourcesSatisfied(sources: MapSource[]): boolean {
    const all = sources.filter((s) => s.operator === 'all');
    const any = sources.filter((s) => s.operator === 'any');
    if (all.some((s) => !s.selected)) return false;
    if (any.length > 0 && !any.some((s) => s.selected)) return false;
    return true;
}

/** Keputusan review per versi. Revisi dan tolak wajib catatan. */
export function assertReviewDecision(decision: string, notes: string): 'approve' | 'revision' | 'reject' {
    const d = String(decision ?? '').trim();
    if (d !== 'approve' && d !== 'revision' && d !== 'reject') {
        throw new Error('Keputusan tidak dikenal.');
    }
    if ((d === 'revision' || d === 'reject') && notes.trim() === '') {
        throw new Error('Catatan wajib diisi.');
    }
    return d;
}

/** Status versi setelah keputusan. */
export function reviewStatusFor(decision: 'approve' | 'revision' | 'reject'): 'approved' | 'revision_required' | 'rejected' {
    if (decision === 'approve') return 'approved';
    if (decision === 'revision') return 'revision_required';
    return 'rejected';
}
