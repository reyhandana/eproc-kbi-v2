-- =============================================================================
-- 389 — Backfill snapshot jabatan pada request (seed / data lama)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 388 (kolom user_jabatan_id, jabatan_id, jabatan_nama, organisasi_nama)
--
-- Mengisi jabatan_id + nama historis dari user_jabatan (via user_jabatan_id
-- atau created_by), agar list scope jabatan_id bisa dipakai.
--
--   ./script/run-pg-sql.sh docs/database/script/389_backfill_request_jabatan_snapshot.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.request', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel request belum ada.';
    END IF;
    IF to_regclass(format('%I.user_jabatan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel user_jabatan belum ada.';
    END IF;

    -- Dari penempatan yang sudah tersimpan di request.user_jabatan_id
    EXECUTE format($sql$
        UPDATE %1$I.request r
           SET user_id = COALESCE(r.user_id, uj.user_id),
               jabatan_id = COALESCE(r.jabatan_id, uj.jabatan_id),
               jabatan_nama = COALESCE(
                   NULLIF(trim(r.jabatan_nama), ''),
                   NULLIF(trim(uj.jabatan_nama), ''),
                   j.jabatan_nama
               ),
               organisasi_nama = COALESCE(
                   NULLIF(trim(r.organisasi_nama), ''),
                   NULLIF(trim(uj.organisasi_nama), ''),
                   o.organisasi_nama
               ),
               organisasi_id = COALESCE(r.organisasi_id, uj.organisasi_id)
          FROM %1$I.user_jabatan uj
          LEFT JOIN %1$I.jabatan j ON j.jabatan_id = uj.jabatan_id
          LEFT JOIN %1$I.organisasi o ON o.organisasi_id = uj.organisasi_id
         WHERE r.user_jabatan_id = uj.user_jabatan_id
           AND (
                r.jabatan_id IS NULL
                OR NULLIF(trim(r.jabatan_nama), '') IS NULL
                OR NULLIF(trim(r.organisasi_nama), '') IS NULL
           )
    $sql$, v_schema);
    GET DIAGNOSTICS v_n = ROW_COUNT;

    -- Sisa: cocokkan created_by + organisasi / primary
    EXECUTE format($sql$
        UPDATE %1$I.request r
           SET user_id = COALESCE(r.user_id, sub.user_id),
               user_jabatan_id = COALESCE(r.user_jabatan_id, sub.user_jabatan_id),
               jabatan_id = COALESCE(r.jabatan_id, sub.jabatan_id),
               jabatan_nama = COALESCE(NULLIF(trim(r.jabatan_nama), ''), sub.jabatan_nama),
               organisasi_nama = COALESCE(NULLIF(trim(r.organisasi_nama), ''), sub.organisasi_nama),
               organisasi_id = COALESCE(r.organisasi_id, sub.organisasi_id)
          FROM (
                SELECT DISTINCT ON (r2.request_id)
                       r2.request_id,
                       uj.user_id,
                       uj.user_jabatan_id,
                       uj.jabatan_id,
                       uj.organisasi_id,
                       COALESCE(NULLIF(trim(uj.jabatan_nama), ''), j.jabatan_nama) AS jabatan_nama,
                       COALESCE(NULLIF(trim(uj.organisasi_nama), ''), o.organisasi_nama) AS organisasi_nama
                  FROM %1$I.request r2
                  JOIN %1$I.user_jabatan uj
                    ON uj.user_id = COALESCE(r2.user_id, r2.created_by)
                   AND uj.active = 1
                  LEFT JOIN %1$I.jabatan j ON j.jabatan_id = uj.jabatan_id
                  LEFT JOIN %1$I.organisasi o ON o.organisasi_id = uj.organisasi_id
                 WHERE r2.jabatan_id IS NULL
                 ORDER BY r2.request_id,
                          CASE WHEN r2.organisasi_id IS NOT NULL AND uj.organisasi_id = r2.organisasi_id THEN 0 ELSE 1 END,
                          uj.is_primary DESC,
                          uj.user_jabatan_id
          ) sub
         WHERE r.request_id = sub.request_id
           AND r.jabatan_id IS NULL
    $sql$, v_schema);

    -- Demo rekan se-jabatan: dono → Backend Software Engineer sama seperti tono
    -- (agar 2 orang dengan jabatan_id sama bisa uji list request).
    IF EXISTS (SELECT 1 FROM fw_users WHERE lower(username) = 'dono' AND COALESCE(active, 1) <> 0)
       AND EXISTS (
           SELECT 1 FROM user_jabatan uj
            JOIN fw_users u ON u.user_id = uj.user_id
           WHERE lower(u.username) = 'tono' AND uj.active = 1 AND uj.is_primary = 1
       ) THEN
        INSERT INTO user_jabatan (
            user_jabatan_id, tenant_id, user_id, instansi_id, organisasi_id, jabatan_id,
            waktu_mulai, active, is_primary,
            jabatan_nama, jabatan_kode, organisasi_nama, organisasi_kode,
            created_by, updated_by, created_at, updated_at
        )
        SELECT gen_random_uuid(),
               t.tenant_id,
               d.user_id,
               t.instansi_id,
               t.organisasi_id,
               t.jabatan_id,
               CURRENT_DATE,
               1,
               1,
               t.jabatan_nama,
               t.jabatan_kode,
               t.organisasi_nama,
               t.organisasi_kode,
               t.user_id,
               t.user_id,
               NOW(),
               NOW()
          FROM fw_users d
          CROSS JOIN LATERAL (
                SELECT uj.*
                  FROM user_jabatan uj
                  JOIN fw_users u ON u.user_id = uj.user_id
                 WHERE lower(u.username) = 'tono' AND uj.active = 1 AND uj.is_primary = 1
                 LIMIT 1
          ) t
         WHERE lower(d.username) = 'dono'
           AND NOT EXISTS (
               SELECT 1 FROM user_jabatan x
                WHERE x.user_id = d.user_id AND x.jabatan_id = t.jabatan_id AND x.active = 1
           );

        INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at)
        SELECT 'unit-pemohon', d.user_id, NOW(), NOW()
          FROM fw_users d
         WHERE lower(d.username) = 'dono'
           AND EXISTS (SELECT 1 FROM fw_groups g WHERE g.group_id = 'unit-pemohon')
           AND NOT EXISTS (
               SELECT 1 FROM fw_group_has_users x
                WHERE x.group_id = 'unit-pemohon' AND x.user_id = d.user_id
           );
    END IF;

    RAISE NOTICE '389: backfill snapshot jabatan request; update via user_jabatan_id ≈ %.', v_n;
END $$;
