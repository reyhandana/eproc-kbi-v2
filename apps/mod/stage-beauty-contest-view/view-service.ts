import type { Knex } from 'knex';
import { requireUuid, tenantOf, type TahapCtx } from '../_shared/eprocTahapContext.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { METODE_LABEL, VIEW_MSG, durasiMenit, ringkasanBaView } from './view-helpers.js';

/** Detail baca-saja satu sesi beauty contest: informasi, jadwal, aktual, penyedia, kehadiran, penilaian, berkas, berita acara. */
export async function viewGet(knex: Knex, ctx: TahapCtx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
    const sid = requireUuid(params.beauty_contest_sesi_id, VIEW_MSG.REQUIRED);

    const s = (await knex('beauty_contest_sesi').where({ beauty_contest_sesi_id: sid, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!s) throw errValidate(VIEW_MSG.NOT_FOUND);

    // Tahap + paket induk (waktu aktual buka/tutup tahap).
    const tahap = (await knex('paket_tahap as pt')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': s.paket_tahap_id, 'pt.tenant_id': tenantId })
        .first('pt.paket_id', 'pt.paket_tahap_status', 'pt.paket_tahap_dibuka_pada', 'pt.paket_tahap_ditutup_pada', 'p.paket_kode', 'p.paket_judul')) as Record<string, unknown> | undefined;
    if (!tahap) throw errValidate(VIEW_MSG.NOT_FOUND);

    // Penyedia pemilik sesi.
    const vendor = (await knex('vendor as v')
        .leftJoin('vendor_detail as vd', 'vd.vendor_id', 'v.vendor_id')
        .where('v.vendor_id', s.vendor_id as string)
        .first('v.vendor_id', 'v.vendor_nama', 'v.vendor_alamat', 'vd.vendor_nib')) as Record<string, unknown> | undefined;

    // Kehadiran + penilaian penyedia pada sesi ini (baris beauty_contest 1:1 sesi).
    const b = (await knex('beauty_contest').where({ beauty_contest_sesi_id: sid, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;

    const berkas = (await knex('beauty_contest_berkas')
        .where({ beauty_contest_sesi_id: sid, tenant_id: tenantId })
        .orderBy('created_at', 'asc')
        .select('beauty_contest_berkas_id', 'berkas_jenis', 'berkas_nama', 'berkas_url', 'created_at')) as Record<string, unknown>[];

    // Berita acara (tabel baru dari skrip 256 → tolerir bila belum ada).
    let ba: Record<string, unknown> = { ada: false };
    if (await knex.schema.hasTable('beauty_contest_ba')) {
        const r = (await knex('beauty_contest_ba').where({ beauty_contest_sesi_id: sid, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
        if (r) {
            const file = r.beauty_contest_berkas_id
                ? ((await knex('beauty_contest_berkas').where({ beauty_contest_berkas_id: r.beauty_contest_berkas_id }).first('berkas_nama', 'berkas_url')) as Record<string, unknown> | undefined)
                : undefined;
            // Tim pengadaan sebagai penandatangan (cadangan: PIC sesi), sama seperti dokumen yang dibuat.
            const tim = (await knex('paket_tim as t')
                .leftJoin('fw_users as u', 'u.user_id', 't.user_id')
                .where({ 't.paket_id': tahap.paket_id, 't.peran': 'pengadaan' })
                .orderBy('u.nama', 'asc')
                .select('t.user_id', 'u.nama', 'u.username')) as Record<string, unknown>[];
            const panitia = tim.map((x) => String(x.nama || x.username || x.user_id));
            if (!panitia.length && s.sesi_pic) panitia.push(String(s.sesi_pic));
            ba = {
                ada: true,
                nomor: r.ba_nomor ?? null,
                tempat: r.ba_tempat ?? null,
                pembahasan: r.ba_pembahasan ?? '',
                kesimpulan: r.ba_kesimpulan ?? '',
                ringkasan: ringkasanBaView(r.ba_ringkasan),
                panitia,
                tanggal: s.sesi_mulai ?? s.sesi_dimulai_pada ?? null,
                url: file?.berkas_url ?? null,
                nama: file?.berkas_nama ?? null,
                diperbarui_pada: r.updated_at ?? null,
            };
        }
    }

    const metode = String(s.sesi_metode ?? 'offline');
    return {
        sesi: {
            beauty_contest_sesi_id: sid,
            nomor: s.sesi_nomor ?? null,
            keterangan: s.sesi_keterangan ?? null,
            metode,
            metode_label: METODE_LABEL[metode] ?? metode,
            status: s.sesi_status ?? null,
            lokasi: s.sesi_lokasi ?? null,
            link: s.sesi_link ?? null,
            map_url: s.sesi_map_url ?? null,
            pic: s.sesi_pic ?? null,
            pic_wa: s.sesi_pic_wa ?? null,
            catatan: s.sesi_catatan ?? null,
            dibatalkan_pada: s.dibatalkan_pada ?? null,
            dibatalkan_alasan: s.dibatalkan_alasan ?? null,
            dibuat_pada: s.created_at ?? null,
        },
        paket: { paket_id: String(tahap.paket_id), kode: tahap.paket_kode ?? null, judul: tahap.paket_judul ?? null },
        tahap: { status: tahap.paket_tahap_status ?? null },
        vendor: { vendor_id: vendor?.vendor_id ?? null, nama: vendor?.vendor_nama ?? null, nib: vendor?.vendor_nib ?? null, alamat: vendor?.vendor_alamat ?? null },
        jadwal: { mulai: s.sesi_mulai ?? null, selesai: s.sesi_selesai ?? null },
        aktual: {
            dimulai_pada: s.sesi_dimulai_pada ?? null,
            diselesaikan_pada: s.sesi_diselesaikan_pada ?? null,
            durasi_menit: durasiMenit(s.sesi_dimulai_pada, s.sesi_diselesaikan_pada),
        },
        kehadiran: {
            status: b?.beauty_contest_presensi_status ?? null,
            waktu: b?.beauty_contest_presensi_waktu ?? null,
            keterangan: b?.beauty_contest_presensi_keterangan ?? null,
            bukti_url: b?.beauty_contest_presensi_bukti_url ?? null,
            alasan: b?.beauty_contest_presensi_alasan ?? null,
            diverifikasi_pada: b?.beauty_contest_diverifikasi_pada ?? null,
        },
        penilaian: { skor: b?.beauty_contest_skor ?? null, jadwal: b?.beauty_contest_jadwal ?? null, catatan: b?.beauty_contest_catatan ?? null },
        berkas: berkas.map((r) => ({ id: r.beauty_contest_berkas_id, jenis: r.berkas_jenis, nama: r.berkas_nama, url: r.berkas_url, dibuat_pada: r.created_at ?? null })),
        ba,
    };
}
