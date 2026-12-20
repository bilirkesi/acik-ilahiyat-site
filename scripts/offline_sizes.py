"""Ders başına çevrimdışı paket boyutlarını yazdırır (site/data.js içindeki window.OFFLINE).

    python3 scripts/offline_sizes.py [site]

Her ders için görsel paketi (görseller + çizgi roman panelleri) ve ses paketi (sesli dersler +
çizgi roman sesleri) ayrı ayrı, ayrıca "sesler olmadan" ve "hepsi" toplamı gösterilir.
Bütçe sınırları tests/test_offline_packs.py içindedir.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

MB = 1048576


def load_packs(site: Path) -> dict:
    text = (site / "data.js").read_text(encoding="utf-8")
    marker = "window.OFFLINE = "
    i = text.index(marker) + len(marker)
    return json.JSONDecoder().raw_decode(text[i:])[0]["packs"]


def rows(packs: dict) -> list[dict]:
    out = []
    for key, pack in packs.items():
        if key == "soru" or key.endswith("-ses"):
            continue
        ses = packs.get(key + "-ses") or {"bytes": 0, "files": [], "cizgi": [0, 0]}
        cz = pack.get("cizgi") or [0, 0]
        scz = ses.get("cizgi") or [0, 0]
        out.append({
            "ders": key,
            "gorsel": pack["bytes"] - cz[1], "gorsel_n": len(pack["files"]) - cz[0],
            "panel": cz[1], "panel_n": cz[0],
            "ders_ses": ses["bytes"] - scz[1], "ders_ses_n": len(ses["files"]) - scz[0],
            "cizgi_ses": scz[1], "cizgi_ses_n": scz[0],
            "sessiz": pack["bytes"], "hepsi": pack["bytes"] + ses["bytes"],
        })
    return out


def main(argv: list[str]) -> int:
    site = Path(argv[1]) if len(argv) > 1 else Path("site")
    table = rows(load_packs(site))
    f = lambda b: f"{b / MB:6.1f}"
    print(f"{'ders':26} {'görsel':>8} {'panel':>8} {'ders sesi':>10} {'çizgi ses':>10} {'sessiz':>8} {'hepsi':>8}  (MB)")
    for r in table:
        print(f"{r['ders']:26} {f(r['gorsel']):>8} {f(r['panel']):>8} {f(r['ders_ses']):>10} {f(r['cizgi_ses']):>10}"
              f" {f(r['sessiz']):>8} {f(r['hepsi']):>8}")
    print(f"{'toplam':26} {'':>8} {'':>8} {'':>10} {'':>10} {f(sum(r['sessiz'] for r in table)):>8}"
          f" {f(sum(r['hepsi'] for r in table)):>8}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
