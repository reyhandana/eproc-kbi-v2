#!/usr/bin/env python3
"""Perbarui skrip seed: kolom instansi_id memakai UUID instansi GTN (bukan tenant konfigurasi)."""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT_DIR = ROOT / "docs" / "database" / "script"

GTN = "a19e0300-0000-4000-8000-000000000001"
CONFIG = "a19e0000-0000-4000-8000-000000000001"

# Skrip yang memang memakai tenant konfigurasi di baris a19e0000 — jangan ubah fallback COALESCE meta.
KEEP_CONFIG_FALLBACK = {
    "096_seed_struktur_organisasi_contoh.sql",
    "075_seed_plan19_happy_path_mvp.sql",
    "354_reset_instansi_grahatama.sql",
    "446_seed_instansi_cyratech_user_said.sql",
}

GLOB = ["*seed*.sql", "*create_md*.sql", "109_create_md_jenis_kontrak_tables.sql", "186_create_md_item_tables.sql", "321_md_metode_pengadaan_langsung_tahap.sql", "217_seed_md_dokumen_metode_persyaratan.sql", "202_md_jenis_pengadaan_kategori_standar.sql", "148_insert_vendor_approval_module_dan_alur.sql"]


def collect_files() -> list[Path]:
    seen: set[Path] = set()
    for pattern in GLOB:
        for p in SCRIPT_DIR.glob(pattern):
            if p.is_file():
                seen.add(p)
    return sorted(seen)


def fix_content(name: str, text: str) -> str:
    if name in KEEP_CONFIG_FALLBACK and "md_" not in text and "vendor (" not in text:
        return text

    # Resolve tenant dari md_* / baris md_* → instansi_id
    text = re.sub(
        r"\(SELECT tenant_id FROM (%I\.)?md_",
        r"(SELECT instansi_id FROM \1md_",
        text,
    )
    text = re.sub(
        r"SELECT DISTINCT tenant_id\s+FROM md_",
        "SELECT DISTINCT instansi_id FROM md_",
        text,
    )
    text = re.sub(
        r"SELECT DISTINCT tenant_id\s+FROM organisasi",
        "SELECT DISTINCT instansi_id FROM instansi WHERE instansi_id IS NOT NULL",
        text,
    )

    # Fallback demo untuk scope instansi (bukan meta tenant)
    if name not in KEEP_CONFIG_FALLBACK:
        text = text.replace(
            f"'{CONFIG}'::uuid",
            f"'{GTN}'::uuid",
        )

    # Kolom tenant_id → instansi_id pada tabel yang sudah migrasi 444
    text = re.sub(
        r"\btenant_id,\s*(metode_kode|tahap_kode|kbli_tahun|item_kode|jenis_kontrak_kode|jenis_pengadaan)",
        r"instansi_id, \1",
        text,
    )
    text = re.sub(
        r"ON CONFLICT \(tenant_id,\s*(metode_kode|item_kode|kbli_tahun|jenis_kontrak_kode|jenis_pengadaan_kode)",
        r"ON CONFLICT (instansi_id, \1",
        text,
    )
    text = re.sub(
        r"INSERT INTO (%I\.)?md_metode_tahap \(\s*tenant_id,",
        r"INSERT INTO \1md_metode_tahap (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO md_metode \(tenant_id,",
        "INSERT INTO md_metode (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO md_metode_tahap \(tenant_id,",
        "INSERT INTO md_metode_tahap (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO md_kriteria_evaluasi \(tenant_id,",
        "INSERT INTO md_kriteria_evaluasi (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO md_jenis_kontrak \(\s*tenant_id,",
        "INSERT INTO md_jenis_kontrak (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO (%I\.)?md_item \(\s*tenant_id,",
        r"INSERT INTO \1md_item (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO (%I\.)?md_kbli \(\s*tenant_id,",
        r"INSERT INTO \1md_kbli (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO md_dokumen_metode \(\s*dokumen_metode_id,\s*tenant_id,",
        "INSERT INTO md_dokumen_metode (dokumen_metode_id, instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO md_dokumen_metode \(\s*tenant_id,",
        "INSERT INTO md_dokumen_metode (instansi_id,",
        text,
    )

    # Vendor & anak
    text = re.sub(
        r"INSERT INTO vendor \(\s*vendor_id,\s*tenant_id,",
        "INSERT INTO vendor (vendor_id, instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO vendor_detail \(\s*vendor_id,\s*tenant_id,",
        "INSERT INTO vendor_detail (vendor_id, instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO vendor_user \(tenant_id,",
        "INSERT INTO vendor_user (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO vendor_verifikasi \(tenant_id,",
        "INSERT INTO vendor_verifikasi (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO vendor_dokumen \(tenant_id,",
        "INSERT INTO vendor_dokumen (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO vendor_pengurus \(tenant_id,",
        "INSERT INTO vendor_pengurus (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO vendor_bank \(tenant_id,",
        "INSERT INTO vendor_bank (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO vendor_alamat \(tenant_id,",
        "INSERT INTO vendor_alamat (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO vendor_pengalaman \(tenant_id,",
        "INSERT INTO vendor_pengalaman (instansi_id,",
        text,
    )

    # Query scope md_ / vendor
    text = re.sub(r"\bmd_metode\.tenant_id\b", "md_metode.instansi_id", text)
    text = re.sub(r"\bmd_metode WHERE tenant_id\b", "md_metode WHERE instansi_id", text)
    text = re.sub(r"FROM md_metode WHERE tenant_id", "FROM md_metode WHERE instansi_id", text)
    text = re.sub(r"WHERE tenant_id = v_tenant AND metode_kode", "WHERE instansi_id = v_instansi AND metode_kode", text)
    text = re.sub(r"WHERE x\.tenant_id = v_tenant", "WHERE x.instansi_id = v_instansi", text)
    text = re.sub(r"WHERE tenant_id = v_tenant", "WHERE instansi_id = v_instansi", text)
    text = re.sub(r"vendor WHERE tenant_id", "vendor WHERE instansi_id", text)
    text = re.sub(r"md_jenis_pengadaan WHERE tenant_id", "md_jenis_pengadaan WHERE instansi_id", text)
    text = re.sub(r"ON j\.tenant_id = %L", "ON j.instansi_id = %L", text)
    text = re.sub(r"ON parent\.tenant_id = %L", "ON parent.instansi_id = %L", text)
    text = re.sub(r"WHERE child\.tenant_id = %L", "WHERE child.instansi_id = %L", text)

    # v_tenant untuk scope data → v_instansi (GTN)
    if "v_instansi" not in text and re.search(r"v_tenant uuid := ", text):
        text = re.sub(
            rf"v_tenant uuid := '{GTN}'",
            f"v_instansi uuid := '{GTN}'",
            text,
        )
        if "v_instansi uuid" in text and "v_tenant uuid" not in text:
            text = re.sub(r"\bv_tenant\b", "v_instansi", text)
            # Pulihkan meta tenant konfigurasi
            text = text.replace(
                f"'tenant_id', v_instansi::text",
                f"'tenant_id', '{CONFIG}'",
            )
            text = text.replace(
                f"json_build_object('tenant_id', v_instansi::text)",
                f"json_build_object('tenant_id', '{CONFIG}')",
            )

    # Deklarasi ganda: jika masih v_tenant := CONFIG untuk dummy meta
    if re.search(r"v_tenant uuid := ", text) and "md_metode" in text:
        text = re.sub(
            rf"v_tenant uuid := '{CONFIG}'",
            f"v_config_tenant uuid := '{CONFIG}';\n    v_instansi uuid := '{GTN}'",
            text,
            count=1,
        )
        if "v_config_tenant" in text:
            text = re.sub(
                r"json_build_object\('tenant_id', v_tenant::text\)",
                "json_build_object('tenant_id', v_config_tenant::text)",
                text,
            )
            # Scope baris md/vendor/proc
            for tbl in ("md_", "vendor", "proc_req", "paket", "request", "plan"):
                pass  # handled by where instansi_id = v_instansi below

    if f"v_instansi uuid := '{GTN}'" not in text and (
        "instansi_id" in text or "md_metode" in text or "INSERT INTO vendor" in text
    ):
        if "DECLARE" in text and "v_instansi" not in text:
            text = text.replace(
                "DECLARE\n",
                f"DECLARE\n    v_instansi uuid := '{GTN}';\n",
                1,
            )

    # md_alur: tenant_id kolom → instansi_id (instansi scope GTN), bukan config
    text = re.sub(
        r"INSERT INTO (%I\.)?md_alur \(tenant_id, instansi_id,",
        r"INSERT INTO \1md_alur (instansi_id,",
        text,
    )
    text = re.sub(
        r"INSERT INTO (%I\.)?md_alur_level\s+\(tenant_id,",
        r"INSERT INTO \1md_alur_level (instansi_id,",
        text,
    )
    text = re.sub(
        r"md_alur WHERE tenant_id = %2\$L",
        "md_alur WHERE instansi_id = %2$L",
        text,
    )
    text = re.sub(
        r"JOIN (%I\.)?jabatan j ON j\.tenant_id = %2\$L",
        r"JOIN \1jabatan j ON j.instansi_id = %2$L",
        text,
    )

    # ON CONFLICT md_metode after rename
    text = re.sub(
        r"ON CONFLICT \(tenant_id, metode_kode\)",
        "ON CONFLICT (instansi_id, metode_kode)",
        text,
    )
    text = re.sub(
        r"ON CONFLICT \(tenant_id, jenis_kontrak_kode\)",
        "ON CONFLICT (instansi_id, jenis_kontrak_kode)",
        text,
    )
    text = re.sub(
        r"ON CONFLICT \(tenant_id, item_kode\)",
        "ON CONFLICT (instansi_id, item_kode)",
        text,
    )

    # Header komentar
    text = text.replace(
        "fallback UUID demo Plan 19",
        f"fallback instansi GTN ({GTN})",
    )
    text = text.replace(
        "Tenant: tenant_id di md_",
        "Scope: instansi_id (UUID instansi GTN) di md_",
    )

    return text


def main() -> None:
    changed: list[str] = []
    for path in collect_files():
        original = path.read_text(encoding="utf-8")
        updated = fix_content(path.name, original)
        if updated != original:
            path.write_text(updated, encoding="utf-8")
            changed.append(path.name)
    print(f"Updated {len(changed)} files")
    for name in changed:
        print(f"  - {name}")


if __name__ == "__main__":
    main()
