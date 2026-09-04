# FW-Integra — Referensi Schema & RBAC

**Skema framework:** snapshot DDL **`docs/database/fw26-postgres-structure.sql`** — tabel `fw_*`, JWT denylist Node (`fw_jwt_revoked_jti`). Skill: **`fw-fwintegra26-schema`**, rule: `fw/07-fw-itg26-schema.mdc`. Runtime auth API: **`apps/api/src/auth/jwt.ts`**, **`FW_JWT_*`**.

**Skema domain / bisnis produk:** path DDL ditetapkan per proyek (lihat tabel konfigurasi skill **`domain-product-template`**). Skill: **`domain-product-template`**, rule: `fw/08-domain-product-template.mdc`.

Detail tambahan dari snapshot DDL **`docs/database/fw26-postgres-structure.sql`** (utamanya tabel `fw_*`). Ringkasan untuk lookup cepat.

---

## Tabel RBAC

### fw_users

| Kolom | Keterangan |
|-------|------------|
| user_id | PK, identifier (biasanya hash) |
| username | Unique, untuk login |
| password | bcrypt / SHA1 legacy |
| nama, email, no_hp | Profil |
| active | 1=aktif, 0=nonaktif |
| isadmin | Flag admin (bypass RBAC modul) |

### fw_groups

| Kolom | Keterangan |
|-------|------------|
| group_id | PK, identifier (developer, admin, public) |
| description | Deskripsi group |
| level | Urutan level (tinggi = prioritas) |
| active | 1=aktif |

### fw_modules

| Kolom | Keterangan |
|-------|------------|
| module_id | PK, kebab-case (dev-user-groups) |
| module | Nama class / registrasi PascalCase (DevUserGroups) — handler Node `.ts` di folder modul sama `module_id` |
| name | Nama tampil (bisa prefix urut: 010;Nama) |
| menu | Path menu (010;Developer/020;Admin/) |
| iconcls, icon | Icon |
| active, onmenu | 1=aktif, tampil di menu |
| onview | tabpanel / panel / link |

### fw_actions

| Kolom | Keterangan |
|-------|------------|
| module_id | FK fw_modules |
| action_id | PK bersama, format option_action |
| option, action | Bagian method |
| description | Deskripsi |
| log | 1=catat ke fw_log_activity |

**Action ID:** `{option}_{action}` → contoh: `user_list`, `group_insert` (handler Node)

---

## Tabel Relasi

| Tabel | Relasi |
|-------|--------|
| fw_group_has_users | group_id ↔ user_id |
| fw_group_has_modules | group_id → module_id |
| fw_group_has_actions | group_id → (module_id, action_id) |
| fw_user_has_modules | user_id → module_id (override) |
| fw_user_has_actions | user_id → (module_id, action_id) (override) |

---

## Query Berguna

### Cek otoritas action user

```sql
-- Via group
SELECT 1 FROM fw_group_has_users ghu
JOIN fw_group_has_actions gha ON ghu.group_id = gha.group_id
WHERE ghu.user_id = :user_id
  AND gha.module_id = :module_id
  AND gha.action_id = :action_id;

-- Via user override
SELECT 1 FROM fw_user_has_actions
WHERE user_id = :user_id
  AND module_id = :module_id
  AND action_id = :action_id;
```

### Modul user (untuk menu)

```sql
SELECT DISTINCT m.module_id, m.module, m.name, m.menu, m.icon
FROM fw_modules m
WHERE m.active = 1 AND m.onmenu = 1
  AND (
    EXISTS (
      SELECT 1 FROM fw_group_has_users ghu
      JOIN fw_group_has_actions gha ON ghu.group_id = gha.group_id
      WHERE ghu.user_id = :user_id AND gha.module_id = m.module_id
    )
    OR EXISTS (
      SELECT 1 FROM fw_user_has_actions uha
      WHERE uha.user_id = :user_id AND uha.module_id = m.module_id
    )
  )
ORDER BY m.menu, m.sort_order;
```

---

## Insert Modul Baru

**Minimal**: Wajib ada `action_id = 'data_list'`. **Otorisasi**: Wajib assign ke `group_id = 'developer'`.

```sql
INSERT INTO fw_modules (module_id, module, name, description, menu, iconcls, icon, active, onmenu, onview)
VALUES ('my-module', 'MyModule', '030;My Module', 'Deskripsi', '020;Menu/', 'pi pi-star', 'pi pi-star', 1, 1, 'tabpanel');

INSERT INTO fw_actions (module_id, action_id, `option`, `action`, description, log)
VALUES
  ('my-module', 'data_list', 'data', 'list', 'List data', 0),
  ('my-module', 'data_insert', 'data', 'insert', 'Tambah data', 1);

-- Wajib: otorisasi ke developer
INSERT INTO fw_group_has_modules (group_id, module_id) VALUES ('developer', 'my-module');
INSERT INTO fw_group_has_actions (group_id, module_id, action_id)
VALUES
  ('developer', 'my-module', 'data_list'),
  ('developer', 'my-module', 'data_insert');
```

---

## Implementasi di repo ini (Node)

- RBAC & query: **`apps/api/src/services/rbac.ts`**, handler modul **`apps/mod/{id}/{id}.ts`** (Knex).
- Auth API: **JWT** — **`apps/api/src/auth/jwt.ts`**, env **`FW_JWT_*`**.
