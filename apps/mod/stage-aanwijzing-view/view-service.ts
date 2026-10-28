import type { Knex } from 'knex';
import {
    resolveActorTenantId,
} from '../_shared/eprocRequestWorkContext.js';
import { requireUuid } from '../_shared/eprocTahapContext.js';
import { type EprocCtx } from '../_shared/eprocTenant.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { METODE_LABEL, VIEW_MSG, butirView, durasiMenit, pesertaView, ringkasKehadiran } from './view-helpers.js';

/** Baris kolom → objek bersih bila ada, selain itu null. */
function ada<T>(v: T | undefined | null): T | null {
    return v ?? null;
}

/** Sesi E-Aanwijzing (buka → tutup, bisa berulang) dengan nama pelaku; cadangan dari kolom penunjuk di aanwijzing. */
async function muatSesi(knex: Knex, tenantId: string, m: Record<string, unknown>) {
    const aid = String(m.aanwijzing_id);
    let rows: Record<string, unknown>[] = [];
    if (await knex.schema.hasTable('aanwijzing_sesi')) {
        rows = (await knex('aanwijzing_sesi as s')
            .leftJoin('fw_users as uo', 'uo.user_id', 's.aanwijzing_sesi_dibuka_oleh')
            .leftJoin('fw_users as uc', 'uc.user_id', 's.aanwijzing_sesi_ditutup_oleh')
            .where({ 's.aanwijzing_id': aid, 's.tenant_id': tenantId })
            .orderBy('s.aanwijzing_sesi_dibuka_pada', 'asc')
            .select(
                's.aanwijzing_sesi_dibuka_pada as dibuka_pada',
                's.aanwijzing_sesi_ditutup_pada as ditutup_pada',
                knex.raw('COALESCE(uo.nama, uo.username, s.aanwijzing_sesi_dibuka_oleh) as dibuka_oleh'),
                knex.raw('COALESCE(uc.nama, uc.username, s.aanwijzing_sesi_ditutup_oleh) as ditutup_oleh'),
            )) as Record<string, unknown>[];
    }
    // Data lama sebelum riwayat sesi dicatat: pakai penunjuk sesi terakhir.
    if (!rows.length && m.aanwijzing_sesi_dibuka_pada) {
        rows = [{ dibuka_pada: m.aanwijzing_sesi_dibuka_pada, ditutup_pada: m.aanwijzing_sesi_ditutup_pada ?? null, dibuka_oleh: m.aanwijzing_sesi_dibuka_oleh ?? null, ditutup_oleh: m.aanwijzing_sesi_ditutup_oleh ?? null }];
    }
    return rows.map((r) => ({ ...r, durasi_menit: durasiMenit(r.dibuka_pada, r.ditutup_pada) }));
}

/** Detail baca-saja satu sesi aanwijzing: informasi, jadwal, aktual, undangan, peserta hadir, berita acara. */
export async function viewGet(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    const tenantId = await resolveActorTenantId(knex, ctx.userId, params);
    const aid = requireUuid(params.aanwijzing_id, VIEW_MSG.REQUIRED);

    const m = (await knex('aanwijzing').where({ aanwijzing_id: aid, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!m) throw errValidate(VIEW_MSG.NOT_FOUND);

    // Tahap + paket induk (waktu aktual buka/tutup tahap).
    const tahap = (await knex('paket_tahap as pt')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': m.paket_tahap_id, 'pt.tenant_id': tenantId })
        .first(
            'pt.paket_id',
            'pt.paket_tahap_status',
            'pt.paket_tahap_mulai',
            'pt.paket_tahap_selesai',
            'pt.paket_tahap_dibuka_pada',
            'pt.paket_tahap_ditutup_pada',
            'p.paket_kode',
            'p.paket_judul',
        )) as Record<string, unknown> | undefined;
    if (!tahap) throw errValidate(VIEW_MSG.NOT_FOUND);
    const paketId = String(tahap.paket_id);

    // Undangan = penyedia diundang ∪ peserta paket ∪ yang sudah presensi; status = kehadiran pada sesi ini.
    const undanganRes = await knex.raw(
        `SELECT v.vendor_id, v.vendor_nama, vd.vendor_nib,
                (SELECT MIN(tu.tender_undangan_diundang_pada) FROM tender_undangan tu
                  WHERE tu.vendor_id = v.vendor_id AND tu.paket_id = ? AND tu.tenant_id = ?) AS diundang_pada,
                p.aanwijzing_presensi_status AS status, p.aanwijzing_presensi_waktu AS waktu,
                p.aanwijzing_presensi_keterangan AS keterangan
           FROM vendor v
           LEFT JOIN vendor_detail vd ON vd.vendor_id = v.vendor_id
           LEFT JOIN aanwijzing_presensi p ON p.vendor_id = v.vendor_id AND p.aanwijzing_id = ?
          WHERE v.tenant_id = ? AND v.vendor_id IN (
                SELECT vendor_id FROM tender_undangan WHERE paket_id = ? AND tenant_id = ?
                UNION SELECT vendor_id FROM paket_vendor WHERE paket_id = ? AND tenant_id = ?
                UNION SELECT vendor_id FROM aanwijzing_presensi WHERE aanwijzing_id = ?)
          ORDER BY v.vendor_nama ASC`,
        [paketId, tenantId, aid, tenantId, paketId, tenantId, paketId, tenantId, aid],
    );
    const undangan = (undanganRes.rows ?? []) as Record<string, unknown>[];
    const hadir = undangan
        .filter((r) => String(r.status ?? '') === 'hadir')
        .map((r) => ({ vendor_id: r.vendor_id, nama: r.vendor_nama, waktu: r.waktu ?? null, otomatis: String(r.keterangan ?? '').startsWith('E-Aanwijzing'), keterangan: r.keterangan ?? null }));

    // Berita acara tersimpan + berkas .docx (tabel baru dari skrip 251 → tolerir bila belum ada).
    let ba: Record<string, unknown> = { ada: false };
    if (await knex.schema.hasTable('aanwijzing_ba')) {
        const b = (await knex('aanwijzing_ba').where({ aanwijzing_id: aid, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
        if (b) {
            const berkas = b.aanwijzing_berkas_id
                ? ((await knex('aanwijzing_berkas').where({ aanwijzing_berkas_id: b.aanwijzing_berkas_id }).first('aanwijzing_berkas_nama', 'aanwijzing_berkas_url')) as Record<string, unknown> | undefined)
                : undefined;
            // Tim pengadaan sebagai penandatangan (cadangan: PIC aanwijzing), sama seperti dokumen yang dibuat.
            const tim = (await knex('paket_tim as t')
                .leftJoin('fw_users as u', 'u.user_id', 't.user_id')
                .where({ 't.paket_id': paketId, 't.peran': 'pengadaan' })
                .orderBy('u.nama', 'asc')
                .select('t.user_id', 'u.nama', 'u.username')) as Record<string, unknown>[];
            const panitia = tim.map((r) => String(r.nama || r.username || r.user_id));
            if (!panitia.length && m.aanwijzing_pic) panitia.push(String(m.aanwijzing_pic));
            ba = {
                ada: true,
                nomor: b.aanwijzing_ba_nomor ?? null,
                tempat: b.aanwijzing_ba_tempat ?? null,
                pembahasan: b.aanwijzing_ba_pembahasan ?? '',
                kesimpulan: b.aanwijzing_ba_kesimpulan ?? '',
                butir: butirView(b.aanwijzing_ba_butir),
                peserta: pesertaView(b.aanwijzing_ba_peserta),
                panitia,
                tanggal: m.aanwijzing_mulai ?? m.aanwijzing_sesi_dibuka_pada ?? null,
                url: ada(berkas?.aanwijzing_berkas_url),
                nama: ada(berkas?.aanwijzing_berkas_nama),
                diperbarui_pada: b.updated_at ?? null,
            };
        }
    }

    const metode = String(m.aanwijzing_metode ?? 'offline');
    return {
        aanwijzing: {
            aanwijzing_id: aid,
            nomor: m.aanwijzing_nomor ?? null,
            keterangan: m.aanwijzing_keterangan ?? null,
            metode,
            metode_label: METODE_LABEL[metode] ?? metode,
            status: m.aanwijzing_status ?? null,
            lokasi: m.aanwijzing_lokasi ?? null,
            link: m.aanwijzing_link ?? null,
            map_url: m.aanwijzing_map_url ?? null,
            pic: m.aanwijzing_pic ?? null,
            pic_wa: m.aanwijzing_pic_wa ?? null,
            catatan: m.aanwijzing_catatan ?? null,
            dibatalkan_pada: m.dibatalkan_pada ?? null,
            dibatalkan_alasan: m.dibatalkan_alasan ?? null,
            dibuat_pada: m.created_at ?? null,
        },
        paket: { paket_id: paketId, kode: tahap.paket_kode ?? null, judul: tahap.paket_judul ?? null },
        tahap: { status: tahap.paket_tahap_status ?? null, mulai: tahap.paket_tahap_mulai ?? null, selesai: tahap.paket_tahap_selesai ?? null },
        jadwal: { mulai: m.aanwijzing_mulai ?? null, selesai: m.aanwijzing_selesai ?? null },
        aktual: {
            tahap_dibuka_pada: tahap.paket_tahap_dibuka_pada ?? null,
            tahap_ditutup_pada: tahap.paket_tahap_ditutup_pada ?? null,
            sesi: await muatSesi(knex, tenantId, m),
        },
        undangan: undangan.map((r) => ({ vendor_id: r.vendor_id, nama: r.vendor_nama, nib: r.vendor_nib ?? null, diundang_pada: r.diundang_pada ?? null, status: r.status ?? null })),
        peserta_hadir: hadir,
        kehadiran: ringkasKehadiran(undangan),
        ba,
    };
}
