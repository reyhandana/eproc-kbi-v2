/** JSON Schema isian `tahap/act` beauty contest (penyedia). */
export const BEAUTY_CONTEST_VENDOR_SCHEMA = {
    type: 'object',
    properties: {
        op: { type: 'string', enum: ['presensi', 'bukti_upload'] },
        keterangan: { type: 'string', maxLength: 4000 },
        bukti_url: { type: 'string', maxLength: 1000 },
    },
    required: ['op'],
} as const;
