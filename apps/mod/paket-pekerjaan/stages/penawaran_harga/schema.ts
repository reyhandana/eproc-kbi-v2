/** JSON Schema isian `tahap/act` Pemasukan SPH (penyedia). */
export const PENAWARAN_HARGA_VENDOR_SCHEMA = {
    type: 'object',
    properties: {
        op: { type: 'string', enum: ['dokumen_upload', 'submit'] },
        bidding_ronde_id: { type: 'string', format: 'uuid' },
        harga: { type: 'number', minimum: 0 },
        tkdn: { type: 'number', minimum: 0, maximum: 100 },
        dokumen: { type: 'array', items: { type: 'object', properties: { jenis: { type: 'string' }, url: { type: 'string' }, nama: { type: 'string' } } } },
    },
    required: ['op'],
} as const;
