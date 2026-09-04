-- =============================================================================
-- 025 — fw-chat: action RBAC grup mandiri + hapus action fw_groups lama
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default dev: fw26v2)
-- Prasyarat: 023 + 024 sudah dijalankan
-- Idempoten: ON CONFLICT DO NOTHING / DO UPDATE
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- ── Perbarui deskripsi modul ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET
            description = 'Obrolan langsung antar pengguna dan grup mandiri — realtime via SSE.',
            updated_at = NOW()
        WHERE module_id = 'fw-chat'
        $sql$,
        v_schema
    );

    -- ── Action baru grup mandiri ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('fw-chat', 'conversation_create_group', 'conversation', 'create_group', 'Buat grup chat + anggota awal', 1, NOW(), NOW()),
            ('fw-chat', 'group_update', 'group', 'update', 'Ubah nama/avatar/deskripsi grup (admin grup)', 1, NOW(), NOW()),
            ('fw-chat', 'data_participants', 'data', 'participants', 'Daftar anggota aktif grup', 0, NOW(), NOW()),
            ('fw-chat', 'participant_invite', 'participant', 'invite', 'Kirim undangan pending ke grup (admin grup)', 1, NOW(), NOW()),
            ('fw-chat', 'participant_add_direct', 'participant', 'add_direct', 'Tambah anggota langsung tanpa undangan (RBAC)', 1, NOW(), NOW()),
            ('fw-chat', 'participant_remove', 'participant', 'remove', 'Keluarkan anggota dari grup (admin grup)', 1, NOW(), NOW()),
            ('fw-chat', 'participant_leave', 'participant', 'leave', 'Keluar dari grup (diri sendiri)', 0, NOW(), NOW()),
            ('fw-chat', 'participant_promote', 'participant', 'promote', 'Naikkan anggota ke admin grup', 1, NOW(), NOW()),
            ('fw-chat', 'invite_list', 'invite', 'list', 'Daftar undangan grup pending untuk user login', 0, NOW(), NOW()),
            ('fw-chat', 'invite_respond', 'invite', 'respond', 'Terima atau tolak undangan grup', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── Hapus action lama (saluran fw_groups) ──
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE module_id = 'fw-chat'
          AND action_id IN ('data_my_groups', 'conversation_ensure_group')
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_user_has_actions
        WHERE module_id = 'fw-chat'
          AND action_id IN ('data_my_groups', 'conversation_ensure_group')
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_actions
        WHERE module_id = 'fw-chat'
          AND action_id IN ('data_my_groups', 'conversation_ensure_group')
        $sql$,
        v_schema
    );

    -- ── fw_group_has_actions — developer (semua action modul) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'fw-chat'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- Propagasi ke grup yang sudah punya data_insert (selaras skrip 019–022)
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT DISTINCT gha.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_group_has_actions gha
        CROSS JOIN %I.fw_actions a
        WHERE gha.module_id = 'fw-chat'
          AND gha.action_id = 'data_insert'
          AND a.module_id = 'fw-chat'
          AND a.action_id IN (
              'conversation_create_group',
              'group_update',
              'data_participants',
              'participant_invite',
              'participant_remove',
              'participant_leave',
              'participant_promote',
              'invite_list',
              'invite_respond'
          )
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Action grup mandiri fw-chat terdaftar di schema %.', v_schema;
END $$;
