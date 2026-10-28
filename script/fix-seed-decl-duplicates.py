#!/usr/bin/env python3
"""Hapus deklarasi v_instansi duplikat / tidak perlu di skrip seed."""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIR = ROOT / "docs" / "database" / "script"
GTN = "a19e0300-0000-4000-8000-000000000001"
GTN_LINE = f"    v_instansi uuid := '{GTN}';"
CONFIG = "a19e0000-0000-4000-8000-000000000001"

REMOVE_INSTANSI_FROM = {
    "009_seed_ex_customers_geom.sql",
    "229_strip_tag_s216_dari_judul_seed.sql",
    "230_strip_tag_seed_dari_judul.sql",
    "343_seed_fw_demo_user_and_module.sql",
    "350_seed_users_per_group_except_dev_admin.sql",
    "446_seed_instansi_cyratech_user_said.sql",
    "096_seed_struktur_organisasi_contoh.sql",
}


def fix_file(text: str, name: str) -> str:
    if name in REMOVE_INSTANSI_FROM:
        text = text.replace(GTN_LINE + "\n", "")

    text = re.sub(
        rf"    v_instansi uuid := '{GTN}';\n    v_instansi uuid;\n",
        "    v_instansi uuid;\n",
        text,
    )

    while text.count(GTN_LINE + "\n") > 1:
        text = text.replace(GTN_LINE + "\n", "", 1)

    if name == "353_seed_vendor_data_pair_users.sql":
        text = text.replace(
            f"    v_instansi uuid := '{CONFIG}';\n",
            f"    v_config_tenant uuid := '{CONFIG}';\n",
        )

    return text


def main() -> None:
    for path in sorted(DIR.glob("*.sql")):
        orig = path.read_text(encoding="utf-8")
        updated = fix_file(orig, path.name)
        if updated != orig:
            path.write_text(updated, encoding="utf-8")
            print(path.name)


if __name__ == "__main__":
    main()
