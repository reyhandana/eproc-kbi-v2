import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { auditSafe, requireUuid, tenantOf, type TahapCtx } from '../_shared/eprocTahapContext.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { saveVendorFile } from '../_shared/vendorFileStorage.js';
import { buildBeritaAcaraDocx, type BaDokumen } from './ba-docx.js';
import { BA_MSG, bolehDibuat, defaultNomorBa, kehadiranLabel, normalizeBaInput, tanggalLabelId, waktuLabelId } from './ba-helpers.js';

/** Label metode pelaksanaan untuk dokumen & dialog. */
const METODE_LABEL: Record<string, string> = { offline: 'Onsite', online: 'Online', hybrid: 'E-Beauty Contest' };

/** Bahan satu sesi yang dimuat bersama (sesi, paket, penyedia, kehadiran/skor, berita acara tersimpan). */
type BahanBa = {
    sesi: Record<string, unknown>;
    paket: { paket_id: string; paket_kode: string; paket_judul: string };
    vendorNama: string;
    nilai: Record<string, unknown> | null;
    ba: Record<string, unknown> | null;
    berkas: Record<string, unknown> | null;
};

/** Pastikan tabel berita acara ada (skrip 256). */
async function assertBaTable(knex: Knex): Promise<void> {
    if (!(await knex.schema.hasTable('beauty_contest_ba'))) throw errValidate(BA_MSG.RIWAYAT_BELUM_SIAP);
}

/** Muat sesi milik tenant + paket + penyedia + kehadiran/skor + berita acara tersimpan. */
async function muatBahan(knex: Knex, ctx: TahapCtx, sesiId: unknown, params: Record<string, unknown> = {}): Promise<BahanBa> {
    const tenantId = await tenantOf(knex, ctx, params);
    const id = requireUuid(sesiId, BA_MSG.SESI_REQUIRED);
    const sesi = (await knex('beauty_contest_sesi').where({ beauty_contest_sesi_id: id, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!sesi) throw errValidate(BA_MSG.SESI_NOT_FOUND);
    const paket = (await knex('paket_tahap as pt')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': sesi.paket_tahap_id, 'pt.tenant_id': tenantId })
        .first('p.paket_id', 'p.paket_kode', 'p.paket_judul')) as Record<string, unknown> | undefined;
    if (!paket) throw errValidate(BA_MSG.SESI_NOT_FOUND);
    const vendor = (await knex('vendor').where({ vendor_id: sesi.vendor_id as string }).first('vendor_nama')) as Record<string, unknown> | undefined;
    const nilai = ((await knex('beauty_contest').where({ beauty_contest_sesi_id: id, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined) ?? null;
    const ba = ((await knex('beauty_contest_ba').where({ beauty_contest_sesi_id: id, tenant_id: tenantId }).first()) as Record<string, unknown> | undefined) ?? null;
    const berkas = ba?.beauty_contest_berkas_id
        ? (((await knex('beauty_contest_berkas').where({ beauty_contest_berkas_id: ba.beauty_contest_berkas_id }).first('beauty_contest_berkas_id', 'berkas_nama', 'berkas_url', 'updated_at')) as Record<string, unknown> | undefined) ?? null)
        : null;
    return {
        sesi,
        paket: { paket_id: String(paket.paket_id), paket_kode: String(paket.paket_kode ?? ''), paket_judul: String(paket.paket_judul ?? '') },
        vendorNama: String(vendor?.vendor_nama ?? '-'),
        nilai,
        ba,
        berkas,
    };
}

/** Skor numerik atau null (kolom numeric dari driver bisa string). */
function skorOf(nilai: Record<string, unknown> | null): number | null {
    const v = nilai?.beauty_contest_skor;
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

/** Bahan dialog berita acara: status boleh-dibuat, ringkasan penilaian, isian tersimpan. */
export async function baGet(knex: Knex, ctx: TahapCtx, params: Record<string, unknown>) {
    await assertBaTable(knex);
    const b = await muatBahan(knex, ctx, params.beauty_contest_sesi_id, params);
    const syarat = bolehDibuat(b.sesi.sesi_status);
    const metode = String(b.sesi.sesi_metode ?? 'offline');
    const sid = String(b.sesi.beauty_contest_sesi_id);
    return {
        beauty_contest_sesi_id: sid,
        nomor_sesi: b.sesi.sesi_nomor ?? null,
        metode,
        metode_label: METODE_LABEL[metode] ?? metode,
        status: String(b.sesi.sesi_status ?? ''),
        bisa_dibuat: syarat.ok,
        alasan: syarat.alasan,
        paket: { kode: b.paket.paket_kode, judul: b.paket.paket_judul },
        penyedia: b.vendorNama,
        ringkasan: {
            kehadiran: kehadiranLabel(b.nilai?.beauty_contest_presensi_status),
            waktu: waktuLabelId(b.sesi.sesi_dimulai_pada),
            skor: skorOf(b.nilai),
            catatan: String(b.nilai?.beauty_contest_catatan ?? ''),
        },
        form: {
            nomor: String(b.ba?.ba_nomor ?? defaultNomorBa(b.sesi.sesi_nomor, sid)),
            tempat: String(b.ba?.ba_tempat ?? (b.sesi.sesi_lokasi ?? b.sesi.sesi_link ?? '')),
            pembahasan: String(b.ba?.ba_pembahasan ?? ''),
            kesimpulan: String(b.ba?.ba_kesimpulan ?? ''),
        },
        ba: b.berkas
            ? { ada: true, url: String(b.berkas.berkas_url ?? ''), nama: String(b.berkas.berkas_nama ?? ''), diperbarui_pada: b.ba?.updated_at ?? null }
            : { ada: false },
    };
}

/** Simpan berita acara: hasilkan .docx, simpan sebagai berkas sesi (jenis berita_acara) + baris berita acara. */
export async function baSimpan(knex: Knex, ctx: TahapCtx, params: Record<string, unknown>) {
    await assertBaTable(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const b = await muatBahan(knex, ctx, params.beauty_contest_sesi_id, params);
    const syarat = bolehDibuat(b.sesi.sesi_status);
    if (!syarat.ok) throw errValidate(syarat.alasan ?? BA_MSG.SESI_BELUM_SELESAI);

    const input = normalizeBaInput(params);
    const sid = String(b.sesi.beauty_contest_sesi_id);
    const nomor = input.nomor || String(b.ba?.ba_nomor ?? '') || defaultNomorBa(b.sesi.sesi_nomor, sid);

    // Tim pengadaan sebagai penandatangan (cadangan: PIC sesi).
    const tim = (await knex('paket_tim as t')
        .leftJoin('fw_users as u', 'u.user_id', 't.user_id')
        .where({ 't.paket_id': b.paket.paket_id, 't.peran': 'pengadaan' })
        .orderBy('u.nama', 'asc')
        .select('t.user_id', 'u.nama', 'u.username')) as Record<string, unknown>[];
    const panitia = tim.map((r) => String(r.nama || r.username || r.user_id));
    if (!panitia.length && b.sesi.sesi_pic) panitia.push(String(b.sesi.sesi_pic));

    const skor = skorOf(b.nilai);
    const catatanNilai = String(b.nilai?.beauty_contest_catatan ?? '');
    const jadwalPresentasi = b.nilai?.beauty_contest_jadwal ? waktuLabelId(b.nilai.beauty_contest_jadwal) : null;
    const kehadiran = kehadiranLabel(b.nilai?.beauty_contest_presensi_status);
    const waktuAktual = b.sesi.sesi_dimulai_pada
        ? `${waktuLabelId(b.sesi.sesi_dimulai_pada)}${b.sesi.sesi_diselesaikan_pada ? ` s.d. ${waktuLabelId(b.sesi.sesi_diselesaikan_pada)}` : ''}`
        : '-';

    const dokumen: BaDokumen = {
        nomor,
        paketKode: b.paket.paket_kode,
        paketJudul: b.paket.paket_judul,
        metodeLabel: METODE_LABEL[String(b.sesi.sesi_metode ?? 'offline')] ?? 'Beauty Contest',
        tanggalLabel: tanggalLabelId(b.sesi.sesi_mulai ?? b.sesi.sesi_dimulai_pada),
        tempat: input.tempat,
        penyedia: b.vendorNama,
        kehadiranLabel: kehadiran,
        waktuLabel: waktuAktual,
        penilaian: { skor, catatan: catatanNilai, jadwal: jadwalPresentasi },
        pembahasan: input.pembahasan,
        kesimpulan: input.kesimpulan,
        panitia,
    };
    const url = await saveVendorFile(`beautycontest_${sid}`, 'dokumen', 'docx', buildBeritaAcaraDocx(dokumen));
    const namaBerkas = `Berita Acara Beauty Contest - ${nomor.replace(/[\\/:*?"<>|]+/g, '-')}.docx`;

    // Berkas: perbarui baris lama bila ada (satu berita acara per sesi), selain itu buat baru.
    let berkasId = b.ba?.beauty_contest_berkas_id ? String(b.ba.beauty_contest_berkas_id) : '';
    const berkasAda = berkasId ? await knex('beauty_contest_berkas').where({ beauty_contest_berkas_id: berkasId }).first('beauty_contest_berkas_id') : undefined;
    if (berkasAda) {
        await knex('beauty_contest_berkas')
            .where({ beauty_contest_berkas_id: berkasId })
            .update({ berkas_nama: namaBerkas, berkas_url: url, updated_by: ctx.userId, updated_at: knex.fn.now() });
    } else {
        berkasId = randomUUID();
        await knex('beauty_contest_berkas').insert({
            beauty_contest_berkas_id: berkasId,
            tenant_id: tenantId,
            beauty_contest_sesi_id: sid,
            berkas_jenis: 'berita_acara',
            berkas_nama: namaBerkas,
            berkas_url: url,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: knex.fn.now(),
            updated_at: knex.fn.now(),
        });
    }

    // Cuplikan penilaian yang dibekukan di berita acara (dibaca modul detail).
    const ringkasan = { penyedia: b.vendorNama, kehadiran, waktu_hadir: b.nilai?.beauty_contest_presensi_waktu ?? null, skor, catatan: catatanNilai };
    const nilai = {
        ba_nomor: nomor,
        ba_tempat: input.tempat,
        ba_pembahasan: input.pembahasan || null,
        ba_kesimpulan: input.kesimpulan || null,
        ba_ringkasan: JSON.stringify(ringkasan),
        beauty_contest_berkas_id: berkasId,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    await knex('beauty_contest_ba')
        .insert({ beauty_contest_ba_id: randomUUID(), tenant_id: tenantId, beauty_contest_sesi_id: sid, ...nilai, created_by: ctx.userId, created_at: knex.fn.now() })
        .onConflict('beauty_contest_sesi_id')
        .merge(nilai);
    await auditSafe(knex, ctx, tenantId, 'beauty_contest_ba', sid, b.ba ? 'ba_ubah' : 'ba_buat', b.ba ?? null, { nomor, skor });

    return {
        result: { ok: true, beauty_contest_sesi_id: sid, nomor, url, nama: namaBerkas },
        message: b.ba ? 'Berita acara diperbarui dan dokumen dibuat ulang.' : 'Berita acara dibuat.',
    };
}
