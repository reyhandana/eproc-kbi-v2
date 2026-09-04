import type { Knex } from 'knex';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
  decodeProfileImageUpload,
  deleteProfileMediaFile,
  readProfileMediaDataUrl,
  resolvePublicMediaUrl,
  saveProfileMediaImage,
  type ProfileMediaKind,
} from './profileMediaStorage.js';
import { normalizeStoragePublicPath } from './storagePublicPath.js';
import {
  getMyUserAuthority,
  listMyActivityLog,
  listMyNotifikasi,
  markAllMyNotifikasiRead,
  markMyNotifikasiRead,
} from './fwMyProfileService.js';

type Ctx = {
  moduleId: string;
  userId: string;
  user: Record<string, unknown>;
  authorize: (moduleId: string, actionId: string) => Promise<void>;
  verifyPassword: (plain: string) => Promise<boolean>;
  hashPassword: (plain: string) => Promise<string>;
  publicBaseUrl?: string;
  requestPublicBaseUrl?: string;
};

const EMAIL_RE =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

function trim(v: unknown): string {
  return String(v ?? '').trim();
}

/** Parse kolom meta JSON fw_users ke objek. */
function parseUserMeta(raw: unknown): Record<string, unknown> {
  if (raw === null || raw === undefined) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return { ...(raw as Record<string, unknown>) };
  if (typeof raw === 'string') {
    try {
      const p = JSON.parse(raw) as unknown;
      if (p && typeof p === 'object' && !Array.isArray(p)) return { ...(p as Record<string, unknown>) };
    } catch {
      return {};
    }
  }
  return {};
}

/** Gabungkan patch meta tanpa menghapus kunci lain. */
function mergeMeta(
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  return { ...current, ...patch };
}

/** Normalisasi preferensi layout menu user (vertical | horizontal). */
function normalizeMenuLayout(value: unknown): 'vertical' | 'horizontal' {
  return String(value ?? 'vertical').trim().toLowerCase() === 'horizontal' ? 'horizontal' : 'vertical';
}

/** Preferensi aplikasi dari meta dengan nilai default. */
function readAppSettings(meta: Record<string, unknown>) {
  return {
    notif_email: meta.notif_email !== false && meta.notif_email !== 0 && meta.notif_email !== '0',
    notif_whatsapp: meta.notif_whatsapp !== false && meta.notif_whatsapp !== 0 && meta.notif_whatsapp !== '0',
    dashboard_view: String(meta.dashboard_view ?? 'ringkasan'),
    language: String(meta.language ?? 'id'),
    menu_layout: normalizeMenuLayout(meta.menu_layout),
    alamat: String(meta.alamat ?? ''),
  };
}

type SpesimenMetaEntry = {
  file_dst: string;
  mime_type?: string | null;
  file_size?: number | null;
};

/** Ringkasan spesimen TTD/paraf dari meta pengguna. */
function readSpesimenSummary(meta: Record<string, unknown>, publicBase: string | undefined) {
  const raw = meta.spesimen;
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const mapOne = (kind: 'ttd' | 'paraf') => {
    const entry = obj[kind];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const e = entry as SpesimenMetaEntry;
    const fileDst = trim(e.file_dst);
    if (!fileDst) return null;
    const fileUrl = resolvePublicMediaUrl(publicBase, `/storage/${fileDst.replace(/^\/+/, '')}`);
    return {
      jenis_spesimen: kind,
      file_dst: fileDst,
      file_url: fileUrl,
    };
  };
  return {
    ttd: mapOne('ttd'),
    paraf: mapOne('paraf'),
  };
}

/** Ringkasan stempel opsional dari meta pengguna. */
function readStempelSummary(meta: Record<string, unknown>, publicBase: string | undefined) {
  const raw = meta.stempel;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const e = raw as SpesimenMetaEntry;
  const fileDst = trim(e.file_dst);
  if (!fileDst) return null;
  return {
    file_dst: fileDst,
    file_url: resolvePublicMediaUrl(publicBase, `/storage/${fileDst.replace(/^\/+/, '')}`),
  };
}

/** Muat profil lengkap pengguna login. */
async function dataList(knex: Knex, ctx: Ctx) {
  const row = await knex('fw_users').where({ user_id: ctx.userId }).first();
  if (!row) {
    throw errValidate('Akun tidak ditemukan.');
  }
  const r = row as Record<string, unknown>;
  const meta = parseUserMeta(r.meta);
  const settings = readAppSettings(meta);

  const lastSession = await knex('fw_sessions')
    .where({ user_id: ctx.userId })
    .orderBy('time_login', 'desc')
    .first('time_login');
  const lastLogin =
    (lastSession as Record<string, unknown> | undefined)?.time_login ?? r.last_login ?? null;

  return {
    user: {
      user_id: r.user_id,
      username: r.username,
      nama: r.nama,
      email: r.email,
      no_hp: r.no_hp,
      nik: r.nik,
      avatar: normalizeStoragePublicPath(String(r.avatar ?? '')) || r.avatar,
      active: Number(r.active) === 1,
      meta,
      created_at: r.created_at ?? r.tgl_input ?? null,
    },
    last_login: lastLogin,
    settings,
  };
}

/** Perbarui informasi pribadi pengguna login. */
async function dataUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
  const row = await knex('fw_users').where({ user_id: ctx.userId }).first();
  if (!row) throw errValidate('Akun tidak ditemukan.');
  const currentMeta = parseUserMeta((row as Record<string, unknown>).meta);
  const patch: Record<string, unknown> = { updated_at: knex.fn.now() };

  if (params.nama !== undefined) {
    const nama = String(params.nama ?? '').trim();
    if (nama.length < 2) throw errValidate('Nama lengkap minimal 2 karakter.');
    if (nama.length > 100) throw errValidate('Nama lengkap terlalu panjang.');
    patch.nama = nama;
  }

  if (params.email !== undefined) {
    const emailRaw = params.email;
    if (emailRaw === null || emailRaw === '') {
      patch.email = null;
    } else {
      const email = String(emailRaw).trim();
      if (!EMAIL_RE.test(email)) throw errValidate('Format email tidak valid.');
      patch.email = email;
    }
  }

  if (params.no_hp !== undefined) {
    const hp = params.no_hp === null ? null : String(params.no_hp).trim();
    if (hp !== null && hp.length > 50) throw errValidate('Nomor handphone terlalu panjang.');
    patch.no_hp = hp;
  }

  const metaPatch: Record<string, unknown> = {};
  if (params.alamat !== undefined) {
    metaPatch.alamat = String(params.alamat ?? '').trim();
  }
  if (Object.keys(metaPatch).length > 0) {
    patch.meta = JSON.stringify(mergeMeta(currentMeta, metaPatch));
  }

  if (Object.keys(patch).length <= 1) {
    throw errValidate('Tidak ada perubahan untuk disimpan.');
  }

  await knex('fw_users').where({ user_id: ctx.userId }).update(patch);
  return { result: { ok: true }, message: 'Informasi pribadi berhasil disimpan' };
}

/** Perbarui preferensi aplikasi di meta pengguna. */
async function dataUpdateSettings(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
  const row = await knex('fw_users').where({ user_id: ctx.userId }).first();
  if (!row) throw errValidate('Akun tidak ditemukan.');
  const currentMeta = parseUserMeta((row as Record<string, unknown>).meta);
  const metaPatch: Record<string, unknown> = {};

  if (params.notif_email !== undefined) {
    metaPatch.notif_email = params.notif_email === true || params.notif_email === 1 || params.notif_email === '1';
  }
  if (params.notif_whatsapp !== undefined) {
    metaPatch.notif_whatsapp =
      params.notif_whatsapp === true || params.notif_whatsapp === 1 || params.notif_whatsapp === '1';
  }
  if (params.dashboard_view !== undefined) {
    metaPatch.dashboard_view = String(params.dashboard_view ?? 'ringkasan').trim() || 'ringkasan';
  }
  if (params.language !== undefined) {
    metaPatch.language = String(params.language ?? 'id').trim() || 'id';
  }
  if (params.menu_layout !== undefined) {
    metaPatch.menu_layout = normalizeMenuLayout(params.menu_layout);
  }

  if (Object.keys(metaPatch).length === 0) {
    throw errValidate('Tidak ada pengaturan untuk disimpan.');
  }

  await knex('fw_users')
    .where({ user_id: ctx.userId })
    .update({
      meta: JSON.stringify(mergeMeta(currentMeta, metaPatch)),
      updated_at: knex.fn.now(),
    });

  return { result: { ok: true }, message: 'Pengaturan aplikasi berhasil disimpan' };
}

/** Ganti password akun login. */
async function dataChangePassword(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
  const cur = String(params.current_password ?? '');
  const newPw = String(params.new_password ?? '');
  const conf = String(params.new_password_confirmation ?? '');

  if (!cur) throw errValidate('Password saat ini wajib diisi.');
  if (newPw.length < 6) throw errValidate('Password baru minimal 6 karakter.');
  if (newPw !== conf) throw errValidate('Konfirmasi password tidak cocok.');

  const match = await ctx.verifyPassword(cur);
  if (!match) throw errValidate('Password saat ini salah.');

  const hash = await ctx.hashPassword(newPw);
  await knex('fw_users').where({ user_id: ctx.userId }).update({
    password: hash,
    updated_at: knex.fn.now(),
  });

  return { result: { ok: true }, message: 'Password berhasil diubah' };
}

/** Simpan atau perbarui spesimen TTD/paraf di meta pengguna. */
async function dataSaveSpesimen(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
  const jenis = trim(params.jenis_spesimen) as ProfileMediaKind;
  if (jenis !== 'ttd' && jenis !== 'paraf') {
    throw errValidate('Jenis spesimen tidak valid.');
  }
  if (!trim(params.file_base64) && !trim(params.file_dst)) {
    throw errValidate('Pilih gambar untuk diunggah.');
  }

  const row = await knex('fw_users').where({ user_id: ctx.userId }).first();
  if (!row) throw errValidate('Akun tidak ditemukan.');
  const currentMeta = parseUserMeta((row as Record<string, unknown>).meta);
  const spesimenRaw = currentMeta.spesimen;
  const spesimenObj =
    spesimenRaw && typeof spesimenRaw === 'object' && !Array.isArray(spesimenRaw)
      ? { ...(spesimenRaw as Record<string, unknown>) }
      : {};

  const prev = spesimenObj[jenis];
  if (prev && typeof prev === 'object' && !Array.isArray(prev)) {
    await deleteProfileMediaFile(String((prev as SpesimenMetaEntry).file_dst ?? ''));
  }

  let fileDst = trim(params.file_dst);
  let mimeType = trim(params.mime_type) || null;
  let fileSize: number | null = null;
  if (!fileDst) {
    const up = decodeProfileImageUpload(params);
    const saved = await saveProfileMediaImage(ctx.userId, jenis, up.buffer, up.mime_type, up.file_name);
    fileDst = saved.file_dst;
    mimeType = saved.mime_type;
    fileSize = saved.file_size;
  }

  spesimenObj[jenis] = { file_dst: fileDst, mime_type: mimeType, file_size: fileSize };
  await knex('fw_users')
    .where({ user_id: ctx.userId })
    .update({
      meta: JSON.stringify(mergeMeta(currentMeta, { spesimen: spesimenObj })),
      updated_at: knex.fn.now(),
    });

  return {
    result: { ok: true, file_dst: fileDst },
    message: jenis === 'ttd' ? 'Tanda tangan berhasil disimpan' : 'Paraf berhasil disimpan',
  };
}

/** Hapus spesimen TTD/paraf dari meta pengguna. */
async function dataDeleteSpesimen(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
  const jenis = trim(params.jenis_spesimen) as ProfileMediaKind;
  if (jenis !== 'ttd' && jenis !== 'paraf') {
    throw errValidate('Jenis spesimen tidak valid.');
  }

  const row = await knex('fw_users').where({ user_id: ctx.userId }).first();
  if (!row) throw errValidate('Akun tidak ditemukan.');
  const currentMeta = parseUserMeta((row as Record<string, unknown>).meta);
  const spesimenRaw = currentMeta.spesimen;
  const spesimenObj =
    spesimenRaw && typeof spesimenRaw === 'object' && !Array.isArray(spesimenRaw)
      ? { ...(spesimenRaw as Record<string, unknown>) }
      : {};

  const prev = spesimenObj[jenis];
  if (!prev) {
    return { result: { ok: true }, message: 'Spesimen sudah kosong' };
  }
  if (prev && typeof prev === 'object' && !Array.isArray(prev)) {
    await deleteProfileMediaFile(String((prev as SpesimenMetaEntry).file_dst ?? ''));
  }
  delete spesimenObj[jenis];

  await knex('fw_users')
    .where({ user_id: ctx.userId })
    .update({
      meta: JSON.stringify(mergeMeta(currentMeta, { spesimen: spesimenObj })),
      updated_at: knex.fn.now(),
    });

  return {
    result: { ok: true },
    message: jenis === 'ttd' ? 'Tanda tangan dihapus' : 'Paraf dihapus',
  };
}

/** Simpan gambar stempel opsional di meta pengguna. */
async function dataSaveStempel(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
  if (!trim(params.file_base64) && !trim(params.file_dst)) {
    throw errValidate('Pilih gambar stempel untuk diunggah.');
  }
  const row = await knex('fw_users').where({ user_id: ctx.userId }).first();
  if (!row) throw errValidate('Akun tidak ditemukan.');
  const currentMeta = parseUserMeta((row as Record<string, unknown>).meta);

  await deleteProfileMediaFile(
    currentMeta.stempel && typeof currentMeta.stempel === 'object' && !Array.isArray(currentMeta.stempel)
      ? String((currentMeta.stempel as SpesimenMetaEntry).file_dst ?? '')
      : '',
  );

  let fileDst = trim(params.file_dst);
  let mimeType = trim(params.mime_type) || null;
  let fileSize: number | null = null;
  if (!fileDst) {
    const up = decodeProfileImageUpload(params);
    const saved = await saveProfileMediaImage(ctx.userId, 'stempel', up.buffer, up.mime_type, up.file_name);
    fileDst = saved.file_dst;
    mimeType = saved.mime_type;
    fileSize = saved.file_size;
  }

  await knex('fw_users')
    .where({ user_id: ctx.userId })
    .update({
      meta: JSON.stringify(
        mergeMeta(currentMeta, {
          stempel: { file_dst: fileDst, mime_type: mimeType, file_size: fileSize },
        }),
      ),
      updated_at: knex.fn.now(),
    });

  return { result: { ok: true, file_dst: fileDst }, message: 'Stempel berhasil disimpan' };
}

/** Hapus stempel dari meta pengguna. */
async function dataDeleteStempel(knex: Knex, ctx: Ctx) {
  const row = await knex('fw_users').where({ user_id: ctx.userId }).first();
  if (!row) throw errValidate('Akun tidak ditemukan.');
  const currentMeta = parseUserMeta((row as Record<string, unknown>).meta);
  if (!currentMeta.stempel) {
    return { result: { ok: true }, message: 'Stempel sudah kosong' };
  }
  await deleteProfileMediaFile(
    currentMeta.stempel && typeof currentMeta.stempel === 'object' && !Array.isArray(currentMeta.stempel)
      ? String((currentMeta.stempel as SpesimenMetaEntry).file_dst ?? '')
      : '',
  );
  const next = { ...currentMeta };
  delete next.stempel;
  await knex('fw_users')
    .where({ user_id: ctx.userId })
    .update({
      meta: JSON.stringify(next),
      updated_at: knex.fn.now(),
    });
  return { result: { ok: true }, message: 'Stempel dihapus' };
}

/** Baca berkas gambar profil sebagai data URL untuk pratinjau. */
async function filePreview(_knex: Knex, _ctx: Ctx, params: Record<string, unknown>) {
  const kind = trim(params.kind);
  const fileDst = trim(params.file_dst);
  if (!fileDst) throw errValidate('Berkas tidak ditemukan.');
  const dataUrl = await readProfileMediaDataUrl(fileDst);
  return { data_url: dataUrl, kind };
}

/** Handler modul profil pengguna (Profil Saya). */
const fwMyProfileModule = {
  async handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown>,
  ) {
    const actionId = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, actionId);

    switch (`${option}.${action}`) {
      case 'data.list':
        return await dataList(knex, ctx);
      case 'data.update':
        return await dataUpdate(knex, ctx, params);
      case 'data.update_settings':
        return await dataUpdateSettings(knex, ctx, params);
      case 'data.change_password':
        return await dataChangePassword(knex, ctx, params);
      case 'data.save_spesimen':
        return await dataSaveSpesimen(knex, ctx, params);
      case 'data.delete_spesimen':
        return await dataDeleteSpesimen(knex, ctx, params);
      case 'data.save_stempel':
        return await dataSaveStempel(knex, ctx, params);
      case 'data.delete_stempel':
        return await dataDeleteStempel(knex, ctx);
      case 'file.preview':
        return await filePreview(knex, ctx, params);
      case 'data.activity_log':
        return await listMyActivityLog(knex, ctx.userId, params);
      case 'data.user_authority':
        return await getMyUserAuthority(knex, ctx.userId, Number(ctx.user.isadmin) === 1);
      case 'data.notifikasi_list':
        return await listMyNotifikasi(knex, ctx.userId, params);
      case 'data.notifikasi_mark_read':
        return await markMyNotifikasiRead(knex, ctx.userId, params);
      case 'data.notifikasi_mark_all_read':
        return await markAllMyNotifikasiRead(knex, ctx.userId);
      default:
        throw new Error(`ERR_ACTION_404: ${actionId}`);
    }
  },
};

export default fwMyProfileModule;
