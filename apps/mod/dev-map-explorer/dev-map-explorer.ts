import type { Knex } from 'knex';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

function polygonBatchSize(): number {
    const raw = process.env.FW_DEV_MAP_EXPLORER_POLYGON_BATCH;
    const n = raw !== undefined && raw !== '' ? Number.parseInt(raw, 10) : 5;
    const v = Number.isFinite(n) ? n : 5;

    return Math.max(1, Math.min(500, v));
}

function dataList(): Record<string, unknown> {
    return {
        hint: 'GeoJSON diproses di browser; berkas tidak diunggah ke server. Menyimpan polygon ke DB membutuhkan MySQL/MariaDB dan tabel dev_map_explorer_polygons.',
        polygon_batch_size: polygonBatchSize(),
    };
}

async function polygonSave(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const client = String(knex.client.config.client ?? '');
    if (client !== 'mysql' && client !== 'mysql2' && client !== 'mariadb') {
        throw new Error('ERR_VALIDATE_422: Simpan polygon hanya didukung pada database MySQL atau MariaDB');
    }

    const rows = params.rows;
    if (!Array.isArray(rows) || rows.length === 0) {
        throw new Error('ERR_VALIDATE_422: rows wajib berisi array tidak kosong');
    }

    const batchSize = polygonBatchSize();
    if (rows.length > batchSize) {
        throw new Error(
            `ERR_VALIDATE_422: Maksimal ${String(batchSize)} polygon per permintaan (sesuaikan FW_DEV_MAP_EXPLORER_POLYGON_BATCH / kirim per batch dari klien)`,
        );
    }

    const userId = ctx.userId;
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    let inserted = 0;

    await knex.transaction(async (trx) => {
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            if (row === null || typeof row !== 'object' || Array.isArray(row)) {
                throw new Error(`ERR_VALIDATE_422: Baris tidak valid pada indeks ${String(i)}`);
            }
            const r = row as Record<string, unknown>;
            const feature = r.feature;
            if (feature === null || typeof feature !== 'object' || Array.isArray(feature) || (feature as { type?: string }).type !== 'Feature') {
                throw new Error(`ERR_VALIDATE_422: Setiap baris harus berisi GeoJSON Feature pada indeks ${String(i)}`);
            }
            const geometry = (feature as { geometry?: unknown }).geometry;
            if (geometry === null || typeof geometry !== 'object' || Array.isArray(geometry)) {
                throw new Error(`ERR_VALIDATE_422: geometry tidak valid pada indeks ${String(i)}`);
            }
            const g = geometry as { type?: string };
            const gtype = g.type ?? '';
            if (gtype !== 'Polygon' && gtype !== 'MultiPolygon') {
                throw new Error(`ERR_VALIDATE_422: Hanya Polygon atau MultiPolygon yang didukung (indeks ${String(i)}): ${gtype}`);
            }

            let geoJson: string;
            let propsJson: string | null;
            try {
                geoJson = JSON.stringify(geometry);
                const props = (feature as { properties?: unknown }).properties;
                propsJson = props !== null && props !== undefined ? JSON.stringify(props) : null;
            } catch {
                throw new Error('ERR_VALIDATE_422: JSON tidak valid');
            }

            let sourceLayer: string | null = null;
            const sl = r.source_layer;
            if (typeof sl === 'string' && sl !== '') {
                sourceLayer = sl.length > 255 ? sl.slice(0, 255) : sl;
            }

            await trx.raw(
                'INSERT INTO dev_map_explorer_polygons (geom, properties, source_layer, created_by, created_at, updated_at) VALUES (ST_SRID(ST_GeomFromGeoJSON(?), 4326), ?, ?, ?, ?, ?)',
                [geoJson, propsJson, sourceLayer, userId, now, now],
            );
            inserted++;
        }
    });

    return { inserted, polygon_batch_size: batchSize };
}

const devMapExplorerModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        if (key === 'data.list') {
            return dataList();
        }
        if (key === 'polygon.save') {
            try {
                return await polygonSave(knex, ctx, params);
            } catch (e) {
                const msg = e instanceof Error ? e.message : String(e);
                if (msg.startsWith('ERR_VALIDATE_422:') || msg.startsWith('ERR_')) {
                    throw e instanceof Error ? e : new Error(msg);
                }
                throw new Error(`ERR_RUNTIME_500: ${msg}`);
            }
        }

        throw new Error(`ERR_ACTION_404: ${actionId}`);
    },
};

export default devMapExplorerModule;
