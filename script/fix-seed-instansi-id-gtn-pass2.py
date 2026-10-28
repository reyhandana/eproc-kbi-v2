#!/usr/bin/env python3
"""Pass 2: selaraskan v_instansi GTN; pisah v_config_tenant untuk meta."""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT_DIR = ROOT / "docs" / "database" / "script"
GTN = "a19e0300-0000-4000-8000-000000000001"
CONFIG = "a19e0000-0000-4000-8000-000000000001"

SKIP_V_TENANT_REPLACE = {
    "354_reset_instansi_grahatama.sql",
    "446_seed_instansi_cyratech_user_said.sql",
    "096_seed_struktur_organisasi_contoh.sql",
}


def ensure_instansi_declare(text: str) -> str:
    if f"v_instansi uuid := '{GTN}'" in text:
        return text
    if "DECLARE" not in text:
        return text
    return text.replace(
        "DECLARE\n",
        f"DECLARE\n    v_instansi uuid := '{GTN}';\n",
        1,
    )


def fix_075(text: str) -> str:
    if "075_seed_plan19" not in text and "plan19" not in text[:200]:
        return text
    text = text.replace(
        "    v_tenant uuid;\n",
        f"    v_config_tenant uuid := '{CONFIG}';\n",
        1,
    )
    text = text.replace(
        ") INTO v_tenant;",
        ") INTO v_config_tenant;",
        1,
    )
    text = text.replace("v_schema, v_tenant::text, v_tenant::text", "v_schema, v_config_tenant::text, v_config_tenant::text")
    # Kolom scope → instansi_id + v_instansi
    subs = [
        ("tenant_config_id, tenant_id,", "tenant_config_id, instansi_id,"),
        ("ON CONFLICT (tenant_id)", "ON CONFLICT (instansi_id)"),
        ("evaluasi_metode_id, tenant_id,", "evaluasi_metode_id, instansi_id,"),
        ("ON CONFLICT (tenant_id, evaluasi_metode_nama)", "ON CONFLICT (instansi_id, evaluasi_metode_nama)"),
        ("WHERE tenant_id = %L AND evaluasi_metode_nama", "WHERE instansi_id = %L AND evaluasi_metode_nama"),
        ("evaluasi_metode_komponen_id, tenant_id,", "evaluasi_metode_komponen_id, instansi_id,"),
        ("vendor_id, tenant_id, vendor_nama", "vendor_id, instansi_id, vendor_nama"),
        ("vendor_detail (vendor_id, tenant_id,", "vendor_detail (vendor_id, instansi_id,"),
        ("vendor_verifikasi_id, tenant_id,", "vendor_verifikasi_id, instansi_id,"),
        ("usulan_id, tenant_id,", "usulan_id, instansi_id,"),
        ("usulan_detail (usulan_id, tenant_id,", "usulan_detail (usulan_id, instansi_id,"),
        ("paket_id, tenant_id,", "paket_id, instansi_id,"),
        ("paket_detail (paket_id, tenant_id,", "paket_detail (paket_id, instansi_id,"),
        ("paket_tahap_id, tenant_id,", "paket_tahap_id, instansi_id,"),
        ("penetapan_id, tenant_id,", "penetapan_id, instansi_id,"),
        ("kontrak_id, tenant_id,", "kontrak_id, instansi_id,"),
    ]
    for a, b in subs:
        text = text.replace(a, b)
    # Nilai scope: v_tenant → v_instansi (setelah v_config dipisah)
    text = re.sub(r"\bv_tenant\b", "v_instansi", text)
    return text


def replace_v_tenant_scope(text: str, name: str) -> str:
    if name in SKIP_V_TENANT_REPLACE:
        return text
    if f"v_instansi uuid := '{GTN}'" not in text:
        return text
    # v_config_tenant tetap untuk meta
    lines = []
    for line in text.splitlines():
        if "tenant_id" in line and ("meta" in line or "json_build_object" in line):
            lines.append(line)
            continue
        if "v_config_tenant" in line:
            lines.append(line)
            continue
        lines.append(re.sub(r"\bv_tenant\b", "v_instansi", line))
    return "\n".join(lines) + ("\n" if text.endswith("\n") else "")


def fix_config_tenant_decl(text: str) -> str:
    """v_config_tenant + v_instansi; hapus v_tenant := CONFIG orphan."""
    text = re.sub(
        rf"v_config_tenant uuid := '{CONFIG}';\n    v_instansi uuid := '{GTN}'",
        f"v_instansi uuid := '{GTN}';\n    v_config_tenant uuid := '{CONFIG}'",
        text,
    )
    text = re.sub(
        rf"v_tenant uuid := '{CONFIG}';\n",
        f"v_instansi uuid := '{GTN}';\n    v_config_tenant uuid := '{CONFIG}';\n",
        text,
    )
    return text


def main() -> None:
    for path in sorted(SCRIPT_DIR.glob("*.sql")):
        if "seed" not in path.name and path.name not in (
            "109_create_md_jenis_kontrak_tables.sql",
            "186_create_md_item_tables.sql",
            "321_md_metode_pengadaan_langsung_tahap.sql",
            "217_seed_md_dokumen_metode_persyaratan.sql",
            "202_md_jenis_pengadaan_kategori_standar.sql",
            "148_insert_vendor_approval_module_dan_alur.sql",
        ):
            continue
        original = path.read_text(encoding="utf-8")
        text = original
        text = ensure_instansi_declare(text)
        text = fix_config_tenant_decl(text)
        if path.name == "075_seed_plan19_happy_path_mvp.sql":
            text = fix_075(path.name + "\n" + text)
            text = text.split("\n", 1)[1]
        else:
            text = replace_v_tenant_scope(text, path.name)
        if text != original:
            path.write_text(text, encoding="utf-8")
            print(path.name)


if __name__ == "__main__":
    main()
