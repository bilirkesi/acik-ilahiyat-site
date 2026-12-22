#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Çıkmış sınav ünite etiketlerinin dağılımını ve kaynak türünü raporlar.

Kullanım (depo kökü):
    py -3 scripts/unit_report.py                  # tüm dersler, özet
    py -3 scripts/unit_report.py turk-dili-1      # tek ders
    py -3 scripts/unit_report.py --sessions       # oturum bazlı döküm
    py -3 scripts/unit_report.py --json           # JSON çıktı
    py -3 scripts/unit_report.py --strict         # çakışma ya da ünitesiz soruda 1 döner (CI kapısı)

Aynı soru (katlanmış gövde) birden çok oturumda farklı ünite taşıyorsa bu bir çakışmadır;
etiket kaynağı `manual`, `keywords` ya da `order` olur. İptal edilmiş sorunun içeriği olmadığı için
ünitesi de olmaz: `cancelled` altında bilgi olarak yazılır, `--strict` sonucunu etkilemez.
"""
from __future__ import annotations

import argparse
import collections
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "generator" / "scripts"))

from coursegraph.indexer import fold  # noqa: E402
from coursegraph.past_exams import annotate_questions, unit_titles  # noqa: E402
from common import course_slugs  # noqa: E402

SLUGS = course_slugs(ROOT)


def _stem_key(stem: str) -> str:
    return re.sub(r"\s+", " ", fold(stem or "")).strip()


def is_cancelled(q: dict) -> bool:
    """AÖF'ün iptal ettiği soru: gövde yer tutucu, şık ve cevap yok."""
    return not q.get("options") and not q.get("correct") and _stem_key(q.get("stem") or "").startswith("bu soru iptal edil")


def report(slug: str, sessions: bool = False) -> dict:
    rows = annotate_questions(slug)
    titles = unit_titles(slug)
    units: collections.Counter = collections.Counter()
    sources: collections.Counter = collections.Counter()
    by_stem: dict[str, set] = collections.defaultdict(set)
    session_rows = []
    total = 0
    cancelled = []
    for exam in rows:
        qs = exam.get("questions") or []
        src = collections.Counter()
        use = collections.Counter()
        for q in qs:
            total += 1
            u = q.get("unit")
            if u:
                units[u] += 1
                use[u] += 1
            if not u and is_cancelled(q):
                cancelled.append(f"{exam.get('exam_id')}#{q.get('n')}")
                continue
            sources[q.get("unit_source") or "none"] += 1
            src[q.get("unit_source") or "none"] += 1
            key = _stem_key(q.get("stem") or "")
            # görsel sorularda gövde boş ya da "[Osmanlıca]" yer tutucusudur
            if len(key) >= 10 and key not in ("[osmanlica]", "osmanlica"):
                by_stem[key].add(u)
        if sessions:
            session_rows.append(
                {
                    "exam_id": exam.get("exam_id"),
                    "exam": exam.get("exam") or "vize",
                    "questions": len(qs),
                    "sources": dict(src),
                    "units": {str(k): v for k, v in sorted(use.items())},
                }
            )
    conflicts = [
        {"stem": stem, "units": sorted(u for u in us if u)}
        for stem, us in by_stem.items()
        if len({u for u in us if u}) > 1
    ]
    order = sorted(units) or list(sorted(titles))
    out = {
        "slug": slug,
        "total": total,
        "unitless": sources.get("none", 0),
        "cancelled": cancelled,
        "sources": dict(sources),
        "units": [
            {"unit": u, "title": titles.get(u, f"Ünite {u}"), "count": units.get(u, 0)}
            for u in order
        ],
        "conflicts": conflicts,
    }
    if sessions:
        out["sessions"] = session_rows
    return out


def print_report(rep: dict, sessions: bool = False) -> None:
    src = rep["sources"]
    parts = ", ".join(f"{k}={v}" for k, v in sorted(src.items()))
    print(f"== {rep['slug']}: {rep['total']} soru, ünitesiz {rep['unitless']}  ({parts})")
    print("  ünite: " + " ".join(f"U{u['unit']}={u['count']}" for u in rep["units"]))
    if rep["cancelled"]:
        print("  bilgi: iptal edilmiş soru (ünitesiz): " + ", ".join(rep["cancelled"]))
    for c in rep["conflicts"]:
        print(f"  ÇAKIŞMA U{c['units']}: {c['stem'][:90]}")
    if sessions:
        for s in rep.get("sessions") or []:
            us = ",".join(f"U{k}:{v}" for k, v in s["units"].items())
            print(f"  {s['exam_id']} [{s['exam']}] n={s['questions']} {us}")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slugs", nargs="*", help="ders slug'ları (varsayılan: tüm dersler)")
    ap.add_argument("--sessions", action="store_true", help="oturum bazlı dökümü de yaz")
    ap.add_argument("--json", action="store_true", help="JSON çıktı ver")
    ap.add_argument("--strict", action="store_true", help="çakışma ya da ünitesiz soruda 1 döner")
    args = ap.parse_args(argv)
    slugs = args.slugs or list(SLUGS)
    reps = [report(s, sessions=args.sessions) for s in slugs]
    bad = False
    if args.json:
        print(json.dumps(reps if len(reps) > 1 else reps[0], ensure_ascii=False, indent=1))
    else:
        for rep in reps:
            print_report(rep, sessions=args.sessions)
    for rep in reps:
        if rep["conflicts"] or rep["unitless"]:
            bad = True
    return 1 if args.strict and bad else 0


if __name__ == "__main__":
    sys.exit(main())
