-- DB_PG_SCHEMA=eproc (sesuaikan apps/api/.env)
-- Section sidebar sendiri "Procurement Stage" (brand sejajar E-Procurement / Pre Procurement).
-- Bukan subfolder di dalam E-Procurement — pola menu: satu segmen root + name modul.
-- Modul pra/paket/tender/penutupan tetap di 010;E-Procurement;…

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_menu text := '010;Procurement Stage;ti ti-route/';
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
            'stage-evaluasi',
            'evaluasi-teknis',
            'negosiasi',
            'masa-sanggah',
            'reverse-auction',
            'bidding'
        ]
    );
END $$;
