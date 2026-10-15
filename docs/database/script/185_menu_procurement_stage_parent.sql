-- DB_PG_SCHEMA=eproc (sesuaikan apps/api/.env)
-- Kelompokkan modul tahap pengadaan di sidebar bawah folder "Procurement Stage"
-- (di dalam grup E-Procurement). Modul pra/paket/tender/penutupan tetap satu level.

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_menu text := '010;E-Procurement;ti ti-building/050;Procurement Stage;ti ti-route/';
BEGIN
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L, updated_at = NOW()
        WHERE module_id = ANY(%L::text[])
        $sql$,
        v_schema,
        v_menu,
        ARRAY[
            'aanwijzing',
            'beauty-contest',
            'pemasukan-penawaran',
            'prakualifikasi',
            'pascakualifikasi',
            'evaluasi-teknis',
            'negosiasi',
            'masa-sanggah',
            'reverse-auction',
            'bidding'
        ]
    );
END $$;
