-- DB_PG_SCHEMA=eproc (sesuaikan apps/api/.env)
-- Target selesai pengadaan pada paket RUP (rentang dengan plan_item_tgl_mulai_pengadaan).

DO $$
DECLARE
    v_schema text := 'eproc';
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = v_schema
          AND table_name = 'plan_item'
          AND column_name = 'plan_item_tgl_selesai_pengadaan'
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.plan_item ADD COLUMN plan_item_tgl_selesai_pengadaan date NULL',
            v_schema
        );
    END IF;
END $$;
