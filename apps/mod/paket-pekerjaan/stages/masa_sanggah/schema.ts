/** JSON Schema isian `tahap/act` Masa Sanggah (penyedia). */
export const MASA_SANGGAH_VENDOR_SCHEMA = {
    type: 'object',
    properties: {
        op: { type: 'string', enum: ['ajukan', 'dokumen_upload', 'dokumen_hapus'] },
        alasan: { type: 'string', maxLength: 4000 },
        sanggah_id: { type: 'string', format: 'uuid' },
        sanggah_dokumen_id: { type: 'string', format: 'uuid' },
        jenis: { type: 'string' },
        nama: { type: 'string', maxLength: 255 },
        nomor: { type: 'string', maxLength: 128 },
        tanggal: { type: 'string', format: 'date' },
    },
    required: ['op'],
} as const;
