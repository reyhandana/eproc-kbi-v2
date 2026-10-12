/** JSON Schema isian `tahap/act` aanwijzing (penyedia). */
export const AANWIJZING_VENDOR_SCHEMA = {
    type: 'object',
    properties: {
        op: { type: 'string', enum: ['presensi', 'bukti_upload', 'tanya'] },
        keterangan: { type: 'string', maxLength: 4000 },
        bukti_url: { type: 'string', maxLength: 1000 },
        pertanyaan: { type: 'string', maxLength: 2000 },
    },
    required: ['op'],
} as const;
