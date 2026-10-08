/** JSON Schema isian `stage/submit` tahap Pengumuman (kontrak StageModule.inputSchema). */
export const PENGUMUMAN_INPUT_SCHEMA = {
    type: 'object',
    properties: {
        op: { type: 'string', enum: ['simpan', 'terbitkan', 'tarik', 'lampiran_upload', 'lampiran_delete'] },
        judul: { type: 'string', maxLength: 500 },
        uraian: { type: 'string', maxLength: 8000 },
        mulai: { type: 'string', format: 'date-time' },
        batas_akhir: { type: 'string', format: 'date-time' },
        kontak_nama: { type: 'string', maxLength: 150 },
        kontak_email: { type: 'string', maxLength: 150 },
        kontak_telp: { type: 'string', maxLength: 40 },
        alasan: { type: 'string', maxLength: 4000 },
        nama: { type: 'string', maxLength: 128 },
        paket_dokumen_id: { type: 'string', format: 'uuid' },
    },
    required: ['op'],
} as const;
