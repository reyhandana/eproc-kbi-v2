import type { Knex } from 'knex';
import {
    resolveActorTenantId,
} from '../../_shared/eprocRequestWorkContext.js';
import { MD_TABLE } from '../../_shared/eprocMdHelpers.js';
import { type EprocCtx } from '../../_shared/eprocTenant.js';
import { errValidate } from '../../_shared/fwUserFacingErrors.js';
import { PAKET_AKTIF, PROCESS_MSG, UUID_RE, collectOpenBlockers, safe } from '../stage-common.js';
import type { StageHandler } from './types.js';

/** Label status pengumuman untuk pengguna. */
const PENGUMUMAN_STATUS_LABEL: Record<string, string> = {
    draf: 'Draf',
    diterbitkan: 'Sedang tayang',
    ditarik: 'Ditarik',
};

/**
 * Ringkasan operasional tahap Pengumuman: status tayang, undangan vendor, dan kemampuan buka/tutup.
 */
export async function pengumumanRingkas(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const paketId = String(params.paket_id ?? '').trim();
    const tahapId = String(params.paket_tahap_id ?? '').trim();
    if (!paketId || !UUID_RE.test(paketId)) throw errValidate(PROCESS_MSG.PAKET_REQUIRED);
    if (!tahapId || !UUID_RE.test(tahapId)) throw errValidate(PROCESS_MSG.TAHAP_REQUIRED);

    const paket = (await knex('paket')
        .where({ paket_id: paketId, tenant_id: tenantId })
        .first('paket_id', 'paket_status', 'metode_id', 'paket_kode', 'paket_judul')) as
        | Record<string, unknown>
        | undefined;
    if (!paket) throw errValidate(PROCESS_MSG.PAKET_NOT_FOUND);

    const tahap = (await knex('paket_tahap as t')
        .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
        .where('t.paket_tahap_id', tahapId)
        .where('t.paket_id', paketId)
        .first(
            't.paket_tahap_id',
            't.paket_tahap_status',
            't.paket_tahap_urutan',
            't.paket_tahap_mulai',
            't.paket_tahap_selesai',
            't.paket_tahap_dibuka_pada',
            't.paket_tahap_ditutup_pada',
            'mt.tahap_kode',
            'mt.tahap_nama',
        )) as Record<string, unknown> | undefined;
    if (!tahap) throw errValidate(PROCESS_MSG.TAHAP_NOT_FOUND);
    if (String(tahap.tahap_kode ?? '').toLowerCase() !== 'pengumuman') {
        throw errValidate(PROCESS_MSG.TAHAP_KODE_SALAH);
    }

    const metode = paket.metode_id
        ? await safe(
              () =>
                  knex(MD_TABLE.metode).where({ metode_id: paket.metode_id }).first('metode_kode', 'metode_nama') as Promise<
                      Record<string, unknown> | undefined
                  >,
              undefined,
          )
        : undefined;
    const metodeKode = metode?.metode_kode ? String(metode.metode_kode) : null;

    // Pengumuman resmi (boleh belum ada).
    const peng = await safe(
        () =>
            knex('paket_pengumuman')
                .where({ paket_tahap_id: tahapId, tenant_id: tenantId })
                .first(
                    'paket_pengumuman_id',
                    'pengumuman_nomor',
                    'pengumuman_judul',
                    'pengumuman_status',
                    'pengumuman_mulai',
                    'pengumuman_batas_akhir',
                    'pengumuman_diterbitkan_pada',
                    'pengumuman_ditarik_pada',
                    'pengumuman_revisi',
                ) as Promise<Record<string, unknown> | undefined>,
        undefined,
    );

    // Undangan: tender_undangan ∪ paket_vendor (+ nama vendor).
    const undangan = await loadUndanganRingkas(knex, paketId);

    const tahapStatus = String(tahap.paket_tahap_status ?? 'pending');
    const paketStatus = String(paket.paket_status ?? '');
    const paketAktif = PAKET_AKTIF.has(paketStatus);
    const pengStatus = peng ? String(peng.pengumuman_status) : null;

    /** Pengumuman dianggap tayang bila diterbitkan dan masih dalam / tanpa batas akhir terlewati. */
    let tayang = false;
    if (pengStatus === 'diterbitkan') {
        const batas = peng?.pengumuman_batas_akhir ? new Date(String(peng.pengumuman_batas_akhir)) : null;
        tayang = !batas || Number.isNaN(batas.getTime()) || batas.getTime() >= Date.now();
    }

    const closeBlockers: string[] = [];
    /** Tender umum: wajib pengumuman diterbitkan. Terbatas/langsung: wajib vendor + email undangan. */
    const undanganMode = metodeKode === 'tender-terbatas' || metodeKode === 'penunjukan-langsung';
    if (undanganMode) {
        if (undangan.total === 0) closeBlockers.push('Belum ada vendor pada paket. Tambahkan lewat Kirim Undangan.');
        else if (undangan.terkirim === 0) closeBlockers.push('Belum ada undangan email yang terkirim. Kirim lewat Kirim Undangan.');
    } else {
        if (!peng) closeBlockers.push('Belum ada data pengumuman. Lengkapi lewat Ubah Pengumuman.');
        else if (pengStatus !== 'diterbitkan') {
            closeBlockers.push(
                'Pengumuman belum diterbitkan (status: ' + (PENGUMUMAN_STATUS_LABEL[pengStatus || ''] || pengStatus) + ').',
            );
        }
    }

    const openBlockers =
        tahapStatus === 'pending'
            ? await collectOpenBlockers(
                  knex,
                  String(paket.paket_id),
                  String(tahap.paket_tahap_id),
                  Number(tahap.paket_tahap_urutan ?? 0),
              )
            : [];

    return {
        tahap: {
            paket_tahap_id: String(tahap.paket_tahap_id),
            tahap_kode: 'pengumuman',
            tahap_nama: String(tahap.tahap_nama ?? 'Pengumuman'),
            status: tahapStatus,
            mulai: tahap.paket_tahap_mulai ?? null,
            selesai: tahap.paket_tahap_selesai ?? null,
            dibuka_pada: tahap.paket_tahap_dibuka_pada ?? null,
            ditutup_pada: tahap.paket_tahap_ditutup_pada ?? null,
        },
        paket: {
            paket_id: String(paket.paket_id),
            paket_kode: paket.paket_kode ?? null,
            paket_judul: paket.paket_judul ?? null,
            paket_status: paketStatus,
            metode_kode: metodeKode,
            metode_nama: metode?.metode_nama ?? null,
        },
        pengumuman: peng
            ? {
                  ada: true,
                  nomor: peng.pengumuman_nomor ?? null,
                  judul: peng.pengumuman_judul ?? null,
                  status: pengStatus,
                  status_label: PENGUMUMAN_STATUS_LABEL[pengStatus || ''] || pengStatus,
                  mulai: peng.pengumuman_mulai ?? null,
                  batas_akhir: peng.pengumuman_batas_akhir ?? null,
                  diterbitkan_pada: peng.pengumuman_diterbitkan_pada ?? null,
                  ditarik_pada: peng.pengumuman_ditarik_pada ?? null,
                  revisi: Number(peng.pengumuman_revisi ?? 0),
                  sedang_tayang: tayang,
              }
            : { ada: false, status: null, status_label: 'Belum dibuat', sedang_tayang: false },
        undangan,
        aksi: {
            can_open: paketAktif && tahapStatus === 'pending' && openBlockers.length === 0,
            can_close: paketAktif && tahapStatus === 'ongoing',
            open_blockers: openBlockers,
            close_blockers: closeBlockers,
            paket_aktif: paketAktif,
        },
    };
}

/** Agregat undangan vendor untuk ringkasan PIC. */
async function loadUndanganRingkas(knex: Knex, paketId: string) {
    const byVendor = new Map<string, { vendor_id: string; diundang_pada: unknown; sumber: string; email_status?: string | null }>();
    const pv = await safe(
        () => knex('paket_vendor').where({ paket_id: paketId }).select('vendor_id', 'created_at') as Promise<Record<string, unknown>[]>,
        [],
    );
    for (const r of pv) {
        const id = String(r.vendor_id ?? '');
        if (!id) continue;
        byVendor.set(id, { vendor_id: id, diundang_pada: r.created_at ?? null, sumber: 'paket' });
    }
    const hasEmailCol = await safe(() => knex.schema.hasColumn('tender_undangan', 'tender_undangan_email_status'), false);
    const tu = await safe(async () => {
        if (!(await knex.schema.hasTable('tender_undangan'))) return [] as Record<string, unknown>[];
        const cols = [
            'vendor_id',
            'tender_undangan_diundang_pada',
            'tender_undangan_sumber',
            ...(hasEmailCol ? (['tender_undangan_email_status'] as const) : []),
        ];
        return (await knex('tender_undangan').where({ paket_id: paketId }).select(...cols)) as Record<string, unknown>[];
    }, [] as Record<string, unknown>[]);
    for (const r of tu) {
        const id = String(r.vendor_id ?? '');
        if (!id) continue;
        byVendor.set(id, {
            vendor_id: id,
            diundang_pada: r.tender_undangan_diundang_pada ?? byVendor.get(id)?.diundang_pada ?? null,
            sumber: String(r.tender_undangan_sumber ?? 'undangan'),
            email_status: r.tender_undangan_email_status ? String(r.tender_undangan_email_status) : null,
        });
    }
    const ids = [...byVendor.keys()];
    const profil = ids.length
        ? await safe(
              () => knex('vendor').whereIn('vendor_id', ids).select('vendor_id', 'vendor_nama', 'vendor_email') as Promise<Record<string, unknown>[]>,
              [],
          )
        : [];
    const nama = new Map(profil.map((p) => [String(p.vendor_id), p]));
    const items = [...byVendor.values()].map((v) => {
        const p = nama.get(v.vendor_id);
        /** Utamakan kolom status email (skrip 242); fallback diundang_pada. */
        let emailStatus = v.email_status || '';
        if (!emailStatus) emailStatus = v.diundang_pada ? 'terkirim' : 'belum';
        const label =
            emailStatus === 'terkirim' ? 'Terkirim' : emailStatus === 'gagal' ? 'Gagal' : 'Belum dikirim';
        return {
            vendor_id: v.vendor_id,
            vendor_nama: p?.vendor_nama ? String(p.vendor_nama) : '—',
            vendor_email: p?.vendor_email ? String(p.vendor_email) : null,
            diundang_pada: v.diundang_pada,
            email_status: emailStatus,
            email_status_label: label,
        };
    });
    items.sort((a, b) => a.vendor_nama.localeCompare(b.vendor_nama, 'id'));
    return {
        total: items.length,
        terkirim: items.filter((i) => i.email_status === 'terkirim').length,
        belum: items.filter((i) => i.email_status === 'belum').length,
        items: items.slice(0, 8),
    };
}

/** Hambatan tutup tahap Pengumuman: tender umum wajib terbit; terbatas/langsung wajib vendor + email terkirim. */
async function validateClose(knex: Knex, tenantId: string, paketId: string, tahapId: string): Promise<void> {
    const metodeKode = await metodeKodePaket(knex, paketId);
    if (isUndanganMode(metodeKode)) {
        const und = await loadUndanganRingkas(knex, paketId);
        if (und.total === 0) throw errValidate('Belum ada vendor pada paket. Tambahkan lewat Kirim Undangan.');
        if (und.terkirim === 0) throw errValidate('Belum ada undangan email yang terkirim. Kirim lewat Kirim Undangan.');
        return;
    }
    const peng = await safe(
        () =>
            knex('paket_pengumuman')
                .where({ paket_tahap_id: tahapId, tenant_id: tenantId })
                .first('pengumuman_status') as Promise<Record<string, unknown> | undefined>,
        undefined,
    );
    if (!peng || String(peng.pengumuman_status) !== 'diterbitkan') {
        throw errValidate('Pengumuman harus sudah diterbitkan sebelum tahap ditutup. Kelola lewat Ubah Pengumuman.');
    }
}

/** Kode metode pengadaan paket ('' bila belum diatur). */
async function metodeKodePaket(knex: Knex, paketId: string): Promise<string> {
    const row = await safe(
        async () => {
            const p = (await knex('paket').where({ paket_id: paketId }).first('metode_id')) as { metode_id?: string } | undefined;
            if (!p?.metode_id) return undefined;
            return (await knex(MD_TABLE.metode).where({ metode_id: p.metode_id }).first('metode_kode')) as { metode_kode?: string } | undefined;
        },
        undefined,
    );
    return String(row?.metode_kode ?? '');
}

/** Metode berbasis undangan (bukan pengumuman terbuka). */
function isUndanganMode(metodeKode: string | null): boolean {
    return metodeKode === 'tender-terbatas' || metodeKode === 'penunjukan-langsung';
}

/** Handler tahap Pengumuman untuk registry kertas kerja. */
export const pengumumanStage: StageHandler = {
    kode: 'pengumuman',
    validateClose: (knex, tenantId, paketId, tahapId) => validateClose(knex, tenantId, paketId, tahapId),
};
