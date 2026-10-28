import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    resolveActorInstansiId,
} from '../_shared/eprocRequestWorkContext.js';
import { AANWIJZING_MSG, isSesiSelesai, sesiStatusOf } from '../_shared/eprocAanwijzingHelpers.js';
import { aanwijzingGet } from '../_shared/eprocAanwijzingService.js';
import { auditSafe, requireUuid, type TahapCtx } from '../_shared/eprocTahapContext.js';
import { type EprocCtx } from '../_shared/eprocTenant.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { saveVendorFile } from '../_shared/vendorFileStorage.js';
import { buildBeritaAcaraDocx, type BaDokumen } from './ba-docx.js';
import { BA_MSG, defaultNomorBa, isEAanwijzing, normalizeBaInput, tanggalLabelId } from './ba-helpers.js';

/** Label metode aanwijzing untuk dokumen & dialog. */
const METODE_LABEL: Record<string, string> = { offline: 'Tatap muka', online: 'Daring', hybrid: 'E-Aanwijzing' };

/** Butir tersimpan di berita acara (cuplikan JSON). */
type ButirTersimpan = { forum_id?: string; penyedia: string; pertanyaan: string; jawaban: string };

/** Bahan satu aanwijzing yang dimuat bersama (detail domain + berita acara tersimpan). */
type BahanBa = {
    meeting: Record<string, unknown>;
    detail: { paket: { paket_id: string; paket_kode: string; paket_judul: string }; hadir: Record<string, unknown>[]; forum: Record<string, unknown>[] };
    ba: Record<string, unknown> | null;
    berkas: Record<string, unknown> | null;
    eAanwijzing: boolean;
};

/** Meeting milik tenant berdasarkan id (galat pengguna bila tidak ditemukan). */
async function loadMeeting(knex: Knex, tenantId: string, aanwijzingId: unknown): Promise<Record<string, unknown>> {
    const id = requireUuid(aanwijzingId, AANWIJZING_MSG.REQUIRED_FIELD);
    const m = (await knex('aanwijzing').where({ aanwijzing_id: id, instansi_id: tenantId }).first()) as Record<string, unknown> | undefined;
    if (!m) throw errValidate(AANWIJZING_MSG.NOT_FOUND);
    return m;
}

/** Pastikan tabel berita acara ada (skrip 251). */
async function assertBaTable(knex: Knex): Promise<void> {
    if (!(await knex.schema.hasTable('aanwijzing_ba'))) throw errValidate(BA_MSG.RIWAYAT_BELUM_SIAP);
}

/** Muat meeting aktif + daftar hadir/forum + berita acara tersimpan (galat bila meeting sudah dibatalkan). */
async function muatBahan(
    knex: Knex,
    ctx: EprocCtx,
    params: Record<string, unknown>,
    aanwijzingId: unknown,
): Promise<BahanBa> {
    const tenantId = await resolveActorInstansiId(knex, ctx.userId, params);
    const meeting = await loadMeeting(knex, tenantId, aanwijzingId);
    // aanwijzingGet hanya mengembalikan meeting aktif → dibatalkan/riwayat ditolak.
    const detail = (await aanwijzingGet(knex, ctx as TahapCtx, { paket_tahap_id: String(meeting.paket_tahap_id) })) as unknown as {
        aanwijzing?: Record<string, unknown> | null;
        paket: BahanBa['detail']['paket'];
        hadir?: Record<string, unknown>[];
        forum?: Record<string, unknown>[];
    };
    if (!detail.aanwijzing || String(detail.aanwijzing.aanwijzing_id) !== String(meeting.aanwijzing_id)) {
        throw errValidate(BA_MSG.MEETING_TIDAK_VALID);
    }
    const ba = ((await knex('aanwijzing_ba').where({ aanwijzing_id: meeting.aanwijzing_id, instansi_id: tenantId }).first()) as Record<string, unknown> | undefined) ?? null;
    const berkas = ba?.aanwijzing_berkas_id
        ? (((await knex('aanwijzing_berkas').where({ aanwijzing_berkas_id: ba.aanwijzing_berkas_id }).first('aanwijzing_berkas_id', 'aanwijzing_berkas_nama', 'aanwijzing_berkas_url', 'updated_at')) as Record<string, unknown> | undefined) ?? null)
        : null;
    return {
        meeting,
        detail: { paket: detail.paket, hadir: detail.hadir ?? [], forum: detail.forum ?? [] },
        ba,
        berkas,
        eAanwijzing: isEAanwijzing(meeting.aanwijzing_metode),
    };
}

/** Berita acara hanya setelah sesi selesai: E-Aanwijzing = sesi ditutup; tatap muka/daring = jadwal terlewat/selesai. */
function bolehDibuat(b: BahanBa): { ok: boolean; alasan: string | null } {
    if (!isSesiSelesai(b.meeting)) return { ok: false, alasan: b.eAanwijzing ? BA_MSG.SESI_BELUM_DITUTUP : BA_MSG.SESI_BELUM_SELESAI };
    return { ok: true, alasan: null };
}

/** Butir tersimpan dari kolom JSON (jaga bentuk). */
function butirTersimpan(ba: Record<string, unknown> | null): ButirTersimpan[] {
    const raw = ba?.aanwijzing_ba_butir;
    return Array.isArray(raw) ? (raw as ButirTersimpan[]) : [];
}

/** Bahan dialog berita acara: status boleh-dibuat, butir kandidat, peserta, isian tersimpan. */
export async function baGet(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    await assertBaTable(knex);
    const b = await muatBahan(knex, ctx, params, params.aanwijzing_id);
    const syarat = bolehDibuat(b);
    const tersimpan = butirTersimpan(b.ba);
    const dipilihSaved = new Set(tersimpan.map((x) => String(x.forum_id ?? '')).filter(Boolean));
    const metode = String(b.meeting.aanwijzing_metode ?? 'offline');

    // Kandidat E-Aanwijzing: hanya pertanyaan yang sudah dijawab; bawaan terpilih semua (atau sesuai simpanan terakhir).
    const forum = b.eAanwijzing
        ? b.detail.forum
              .filter((f) => String(f.aanwijzing_jawaban ?? '').trim() !== '')
              .map((f) => {
                  const id = String(f.aanwijzing_tanya_jawab_id);
                  return {
                      forum_id: id,
                      penyedia: String(f.vendor_nama ?? '-'),
                      pertanyaan: String(f.aanwijzing_final_pertanyaan || f.aanwijzing_pertanyaan || ''),
                      jawaban: String(f.aanwijzing_final_jawaban || f.aanwijzing_jawaban || ''),
                      dipilih: b.ba ? dipilihSaved.has(id) : true,
                  };
              })
        : [];

    const peserta = b.detail.hadir.map((h) => ({
        vendor_id: String(h.vendor_id),
        nama: String(h.vendor_nama ?? '-'),
        hadir: String(h.status ?? '') === 'hadir',
        otomatis: String(h.keterangan ?? '').startsWith('E-Aanwijzing'),
    }));

    return {
        aanwijzing_id: String(b.meeting.aanwijzing_id),
        nomor_aanwijzing: b.meeting.aanwijzing_nomor ?? null,
        metode,
        metode_label: METODE_LABEL[metode] ?? metode,
        e_aanwijzing: b.eAanwijzing,
        sesi: sesiStatusOf(b.meeting),
        bisa_dibuat: syarat.ok,
        alasan: syarat.alasan,
        paket: { kode: b.detail.paket.paket_kode, judul: b.detail.paket.paket_judul },
        form: {
            nomor: String(b.ba?.aanwijzing_ba_nomor ?? defaultNomorBa(b.meeting.aanwijzing_nomor, String(b.meeting.aanwijzing_id))),
            tempat: String(b.ba?.aanwijzing_ba_tempat ?? (b.eAanwijzing ? 'E-Aanwijzing (ruang daring)' : (b.meeting.aanwijzing_lokasi ?? b.meeting.aanwijzing_link ?? ''))),
            pembahasan: String(b.ba?.aanwijzing_ba_pembahasan ?? ''),
            kesimpulan: String(b.ba?.aanwijzing_ba_kesimpulan ?? ''),
        },
        butir: b.eAanwijzing ? [] : tersimpan.map((x) => ({ penyedia: x.penyedia, pertanyaan: x.pertanyaan, jawaban: x.jawaban })),
        forum,
        peserta,
        ba: b.berkas
            ? { ada: true, url: String(b.berkas.aanwijzing_berkas_url ?? ''), nama: String(b.berkas.aanwijzing_berkas_nama ?? ''), diperbarui_pada: b.ba?.updated_at ?? null }
            : { ada: false },
    };
}

/** Simpan berita acara: sinkronkan kehadiran/final, hasilkan .docx, simpan sebagai berkas aanwijzing. */
export async function baSimpan(knex: Knex, ctx: EprocCtx, params: Record<string, unknown>) {
    await assertBaTable(knex);
    const tenantId = await resolveActorInstansiId(knex, ctx.userId, params);
    const b = await muatBahan(knex, ctx, params, params.aanwijzing_id);
    const syarat = bolehDibuat(b);
    if (!syarat.ok) throw errValidate(syarat.alasan ?? BA_MSG.SESI_BELUM_DITUTUP);

    const input = normalizeBaInput(params, b.eAanwijzing);
    const aid = String(b.meeting.aanwijzing_id);
    const nomor = input.nomor || String(b.ba?.aanwijzing_ba_nomor ?? '') || defaultNomorBa(b.meeting.aanwijzing_nomor, aid);
    const tempat = input.tempat || (b.eAanwijzing ? 'E-Aanwijzing (ruang daring)' : '');

    // ── Butir ──
    let butir: ButirTersimpan[];
    let forumDipilih: Set<string> | null = null;
    if (b.eAanwijzing) {
        const kandidat = new Map(
            b.detail.forum
                .filter((f) => String(f.aanwijzing_jawaban ?? '').trim() !== '')
                .map((f) => [String(f.aanwijzing_tanya_jawab_id), f] as const),
        );
        // Urutan mengikuti alur waktu forum; id yang tidak dikenal diabaikan.
        const pilih = new Set(input.forumIds.filter((id) => kandidat.has(id)));
        forumDipilih = pilih;
        butir = [...kandidat.entries()]
            .filter(([id]) => pilih.has(id))
            .map(([id, f]) => ({
                forum_id: id,
                penyedia: String(f.vendor_nama ?? '-'),
                pertanyaan: String(f.aanwijzing_final_pertanyaan || f.aanwijzing_pertanyaan || ''),
                jawaban: String(f.aanwijzing_final_jawaban || f.aanwijzing_jawaban || ''),
            }));
    } else {
        butir = input.butirManual;
    }

    // ── Kehadiran (offline/online ditandai admin; vendor di luar daftar undangan diabaikan) ──
    const vendorIds = new Set(b.detail.hadir.map((h) => String(h.vendor_id)));
    const tandaAdmin = new Map(input.peserta.filter((p) => vendorIds.has(p.vendor_id)).map((p) => [p.vendor_id, p.hadir] as const));

    await knex.transaction(async (trx) => {
        for (const [vendorId, hadir] of tandaAdmin) {
            await trx('aanwijzing_presensi')
                .insert({
                    aanwijzing_presensi_id: randomUUID(),
                    instansi_id: tenantId,
                    aanwijzing_id: aid,
                    vendor_id: vendorId,
                    aanwijzing_presensi_hadir: hadir,
                    aanwijzing_presensi_status: hadir ? 'hadir' : 'tidak_hadir',
                    aanwijzing_presensi_waktu: trx.fn.now(),
                    aanwijzing_presensi_keterangan: 'Ditandai panitia pada berita acara',
                    aanwijzing_presensi_diverifikasi_oleh: ctx.userId,
                    aanwijzing_presensi_diverifikasi_pada: trx.fn.now(),
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                    created_at: trx.fn.now(),
                    updated_at: trx.fn.now(),
                })
                .onConflict(['aanwijzing_id', 'vendor_id'])
                .merge({
                    aanwijzing_presensi_hadir: hadir,
                    aanwijzing_presensi_status: hadir ? 'hadir' : 'tidak_hadir',
                    aanwijzing_presensi_keterangan: 'Ditandai panitia pada berita acara',
                    aanwijzing_presensi_diverifikasi_oleh: ctx.userId,
                    aanwijzing_presensi_diverifikasi_pada: trx.fn.now(),
                    updated_by: ctx.userId,
                    updated_at: trx.fn.now(),
                });
        }
        if (forumDipilih) {
            // Butir terpilih jadi final (teks final = teks yang masuk BA); sisanya dicabut.
            for (const f of b.detail.forum) {
                const id = String(f.aanwijzing_tanya_jawab_id);
                const pilih = forumDipilih.has(id);
                if (!pilih && f.aanwijzing_final !== true) continue;
                const item = butir.find((x) => x.forum_id === id);
                await trx('aanwijzing_tanya_jawab')
                    .where({ aanwijzing_tanya_jawab_id: id, instansi_id: tenantId })
                    .update({
                        aanwijzing_final: pilih,
                        aanwijzing_final_pertanyaan: pilih ? (item?.pertanyaan ?? null) : null,
                        aanwijzing_final_jawaban: pilih ? (item?.jawaban ?? null) : null,
                        updated_by: ctx.userId,
                        updated_at: trx.fn.now(),
                    });
            }
        }
    });

    // Peserta untuk dokumen: status kehadiran terbaru (tanda admin menimpa nilai awal).
    const peserta = b.detail.hadir.map((h) => {
        const id = String(h.vendor_id);
        const hadir = tandaAdmin.has(id) ? tandaAdmin.get(id)! : String(h.status ?? '') === 'hadir';
        return { vendor_id: id, nama: String(h.vendor_nama ?? '-'), hadir };
    });

    // Tim pengadaan sebagai penandatangan (cadangan: PIC aanwijzing).
    const tim = (await knex('paket_tim as t')
        .leftJoin('fw_users as u', 'u.user_id', 't.user_id')
        .where({ 't.paket_id': b.detail.paket.paket_id, 't.peran': 'pengadaan' })
        .orderBy('u.nama', 'asc')
        .select('t.user_id', 'u.nama', 'u.username')) as Record<string, unknown>[];
    const panitia = tim.map((r) => String(r.nama || r.username || r.user_id));
    if (!panitia.length && b.meeting.aanwijzing_pic) panitia.push(String(b.meeting.aanwijzing_pic));

    // Tanggal dokumen: waktu mulai jadwal (cadangan: sesi dibuka, lalu hari ini).
    const dokumen: BaDokumen = {
        nomor,
        paketKode: b.detail.paket.paket_kode,
        paketJudul: b.detail.paket.paket_judul,
        metodeLabel: METODE_LABEL[String(b.meeting.aanwijzing_metode ?? 'offline')] ?? 'Aanwijzing',
        tanggalLabel: tanggalLabelId(b.meeting.aanwijzing_mulai ?? b.meeting.aanwijzing_sesi_dibuka_pada),
        tempat,
        pembahasan: input.pembahasan,
        kesimpulan: input.kesimpulan,
        peserta: peserta.map((p) => ({ nama: p.nama, hadir: p.hadir })),
        butir: butir.map((x) => ({ penyedia: x.penyedia, pertanyaan: x.pertanyaan, jawaban: x.jawaban })),
        panitia,
    };
    const url = await saveVendorFile(`aanwijzing_${aid}`, 'dokumen', 'docx', buildBeritaAcaraDocx(dokumen));
    const namaBerkas = `Berita Acara Aanwijzing - ${nomor.replace(/[\\/:*?"<>|]+/g, '-')}.docx`;

    // Berkas: perbarui baris lama bila ada (satu berita acara per aanwijzing), selain itu buat baru.
    let berkasId = b.ba?.aanwijzing_berkas_id ? String(b.ba.aanwijzing_berkas_id) : '';
    const berkasAda = berkasId ? await knex('aanwijzing_berkas').where({ aanwijzing_berkas_id: berkasId }).first('aanwijzing_berkas_id') : undefined;
    if (berkasAda) {
        await knex('aanwijzing_berkas')
            .where({ aanwijzing_berkas_id: berkasId })
            .update({ aanwijzing_berkas_nama: namaBerkas, aanwijzing_berkas_url: url, updated_by: ctx.userId, updated_at: knex.fn.now() });
    } else {
        berkasId = randomUUID();
        await knex('aanwijzing_berkas').insert({
            aanwijzing_berkas_id: berkasId,
            instansi_id: tenantId,
            aanwijzing_id: aid,
            aanwijzing_berkas_jenis: 'berita_acara',
            aanwijzing_berkas_nama: namaBerkas,
            aanwijzing_berkas_url: url,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: knex.fn.now(),
            updated_at: knex.fn.now(),
        });
    }

    const nilai = {
        aanwijzing_ba_nomor: nomor,
        aanwijzing_ba_tempat: tempat || null,
        aanwijzing_ba_pembahasan: input.pembahasan || null,
        aanwijzing_ba_kesimpulan: input.kesimpulan || null,
        aanwijzing_ba_butir: JSON.stringify(butir),
        aanwijzing_ba_peserta: JSON.stringify(peserta),
        aanwijzing_berkas_id: berkasId,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    await knex('aanwijzing_ba')
        .insert({ aanwijzing_ba_id: randomUUID(), instansi_id: tenantId, aanwijzing_id: aid, ...nilai, created_by: ctx.userId, created_at: knex.fn.now() })
        .onConflict('aanwijzing_id')
        .merge(nilai);
    await auditSafe(knex, ctx as TahapCtx, tenantId, 'aanwijzing_ba', aid, b.ba ? 'ba_ubah' : 'ba_buat', b.ba ?? null, { nomor, butir: butir.length, peserta: peserta.length });

    return {
        result: { ok: true, aanwijzing_id: aid, nomor, url, nama: namaBerkas },
        message: b.ba ? 'Berita acara diperbarui dan dokumen dibuat ulang.' : 'Berita acara dibuat.',
    };
}