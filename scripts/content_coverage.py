#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Ders içeriğinin kapsamını sayar: hangi bölümde / ünitede hangi içerikten kaç tane var?

Bölüm başına Soru & Cevap (`chat.json`), kart (`flashcards.json`) ve sesli özet (`audio.json`);
ünite başına ünite testi (`unit_quizzes/`), çıkmış soru (`past_exams.json`) ve çizgi roman
şeridi (`cizgi.json`). Sıfır olan hücre bir boşluktur. Çizgi roman isteğe bağlıdır, boşluk sayılmaz.

Kullanım (depo kökü):
    py -3 scripts/content_coverage.py                  # tüm dersler
    py -3 scripts/content_coverage.py turk-dili-1      # tek ders
    py -3 scripts/content_coverage.py --gaps           # yalnız boşluklar
    py -3 scripts/content_coverage.py --json           # JSON çıktı
    py -3 scripts/content_coverage.py --strict         # boşluk varsa 1 döner
"""
from __future__ import annotations

import argparse
import collections
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "generator" / "scripts"))

from coursegraph.past_exams import annotate_questions, unit_titles  # noqa: E402
from common import course_slugs  # noqa: E402

SLUGS = course_slugs(ROOT)
CHAPTER_KINDS = (("chat", "soru-cevap"), ("flashcards", "kart"), ("audio", "ses"))
UNIT_KINDS = (("unit_quiz", "ünite testi"), ("past", "çıkmış soru"), ("cizgi", "çizgi şerit"))
OPTIONAL = {"cizgi"}


def _load(path: Path, default):
    return json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else default


def _by_chapter(rows) -> collections.Counter:
    return collections.Counter(r.get("chapter") for r in rows or [])


def coverage(slug: str) -> dict:
    d = ROOT / "data" / slug
    plan = _load(d / "study_plan.json", {}).get("chapters") or []
    per_chapter = {
        "chat": _by_chapter(_load(d / "chat.json", {}).get("items")),
        "flashcards": _by_chapter(_load(d / "flashcards.json", {}).get("cards")),
        "audio": _by_chapter(_load(d / "audio.json", {}).get("chapters")),
    }
    titles = unit_titles(slug)
    past = collections.Counter(q.get("unit") for e in annotate_questions(slug) for q in e["questions"])
    comics = {u.get("unite"): len(u.get("seritler") or []) for u in _load(d / "cizgi.json", {}).get("uniteler") or []}
    chapters = [
        {"chapter": n, "title": c.get("title", ""), **{k: per_chapter[k][n] for k, _ in CHAPTER_KINDS}}
        for n, c in enumerate(plan, 1)
    ]
    units = [
        {
            "unit": u,
            "title": titles[u],
            "unit_quiz": len(_load(d / "unit_quizzes" / f"unit-{u}.json", {}).get("questions") or []),
            "past": past[u],
            "cizgi": comics.get(u, 0),
        }
        for u in sorted(titles)
    ]
    gaps = []
    for rows, key, kinds in ((chapters, "chapter", CHAPTER_KINDS), (units, "unit", UNIT_KINDS)):
        for kind, label in kinds:
            empty = [r[key] for r in rows if not r[kind]]
            if empty and kind not in OPTIONAL:
                gaps.append({"kind": kind, "label": label, "by": key, "missing": empty})
    return {
        "slug": slug,
        "quiz": len(_load(d / "quiz.json", {}).get("questions") or []),
        "chapters": chapters,
        "units": units,
        "gaps": gaps,
    }


def print_report(rep: dict, gaps_only: bool = False) -> None:
    print(f"== {rep['slug']}: {len(rep['chapters'])} bölüm, {len(rep['units'])} ünite, final oyunu {rep['quiz']} soru")
    if not gaps_only:
        for rows, key, head, kinds in (
            (rep["chapters"], "chapter", "bölüm", CHAPTER_KINDS),
            (rep["units"], "unit", "ünite", UNIT_KINDS),
        ):
            print(f"  {head:>5}  " + "  ".join(label for _, label in kinds))
            for r in rows:
                print(f"  {r[key]:>5}  " + "  ".join(f"{r[k]:>{len(label)}}" for k, label in kinds) + f"  {r['title'][:50]}")
    for g in rep["gaps"]:
        where = "bölüm" if g["by"] == "chapter" else "ünite"
        print(f"  BOŞLUK {g['label']}: {where} " + ", ".join(map(str, g["missing"])))
    if not rep["gaps"]:
        print("  boşluk yok")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slugs", nargs="*", help="ders slug'ları (varsayılan: tüm dersler)")
    ap.add_argument("--gaps", action="store_true", help="yalnız boşlukları yaz")
    ap.add_argument("--json", action="store_true", help="JSON çıktı ver")
    ap.add_argument("--strict", action="store_true", help="boşluk varsa 1 döner")
    args = ap.parse_args(argv)
    reps = [coverage(s) for s in args.slugs or SLUGS]
    if args.json:
        print(json.dumps(reps, ensure_ascii=False, indent=1))
    else:
        for rep in reps:
            print_report(rep, args.gaps)
    return 1 if args.strict and any(r["gaps"] for r in reps) else 0


if __name__ == "__main__":
    sys.exit(main())
