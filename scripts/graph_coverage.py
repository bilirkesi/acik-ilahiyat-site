"""Graph coverage/quality report (read-only).

Reports per-course graph signals that are easy to miss in content_coverage.py:
concepts with no question/comic link, past questions with no unit, and orphaned
graph links. Uses coursegraph/index/graph.json.

Usage:
    py -3 scripts/graph_coverage.py [--json] [--strict]
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load_graph():
    p = ROOT / "coursegraph" / "index" / "graph.json"
    if not p.exists():
        sys.exit("coursegraph/index/graph.json yok; önce: py -3 -m coursegraph.watch --once")
    return json.loads(p.read_text(encoding="utf-8"))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--strict", action="store_true", help="exit 1 on hard gaps")
    args = ap.parse_args()
    g = load_graph()
    out_by = defaultdict(list)
    inc_by = defaultdict(list)
    for e in g["edges"]:
        out_by[e["src"]].append(e)
        inc_by[e["dst"]].append(e)

    report = {}
    hard = 0
    courses = sorted({n.get("course") for n in g["nodes"] if n.get("type") == "course"})
    for slug in courses:
        ns = [n for n in g["nodes"] if n.get("course") == slug]
        by_type = Counter(n["type"] for n in ns)
        concepts = [n for n in ns if n["type"] == "concept"]
        concept_no_q = []
        concept_no_link = []
        for c in concepts:
            rels = {e["rel"] for e in out_by.get(c["id"], [])} | {e["rel"] for e in inc_by.get(c["id"], [])}
            has_q = "tests_concept" in rels
            has_comic = "depicts_concept" in rels
            has_any = has_q or has_comic or "mentions_concept" in rels
            if not has_q:
                concept_no_q.append(c.get("title"))
            if not has_any:
                concept_no_link.append(c.get("title"))
        past = [n for n in ns if n["type"] == "past_question"]
        def _is_cancelled(q):
            opts = []
            for o in (q.get("options") or []):
                if isinstance(o, str):
                    opts.append(o)
                elif isinstance(o, dict):
                    opts.append(str(o.get("text") or o.get("label") or ""))
            t = ((q.get("question") or q.get("title") or "") + " " + " ".join(opts)).lower()
            return "iptal" in t
        past_active = [n for n in past if not _is_cancelled(n)]
        past_no_unit = [n["id"] for n in past_active if not n.get("unit")]
        past_cancelled_no_unit = [n["id"] for n in past if _is_cancelled(n) and not n.get("unit")]
        past_unit_source = Counter((n.get("unit_source") or "unknown") for n in past_active)
        pq_with_concept = 0
        for q in past_active:
            rels = {e["rel"] for e in inc_by.get(q["id"], [])}
            if "tests_concept" in rels or "mentions_concept" in rels:
                pq_with_concept += 1
        comic = [n for n in ns if n["type"] == "comic_strip"]
        comic_no_depict = [n["id"] for n in comic if not any(e["rel"] == "depicts_concept" for e in out_by.get(n["id"], []))]
        unit_quizzes = [n for n in ns if n["type"] == "unit_quiz_question"]
        uq_no_concept = 0
        for q in unit_quizzes:
            rels = {e["rel"] for e in inc_by.get(q["id"], [])}
            if "tests_concept" not in rels and "mentions_concept" not in rels:
                uq_no_concept += 1
        r = {
            "nodes": by_type.total(),
            "types": dict(by_type),
            "concepts": len(concepts),
            "concepts_without_question_link": len(concept_no_q),
            "concepts_without_any_link": len(concept_no_link),
            "past_questions": len(past),
            "past_questions_active": len(past_active),
            "past_questions_without_unit": len(past_no_unit),
            "past_questions_cancelled_without_unit": len(past_cancelled_no_unit),
            "past_questions_unit_source": dict(past_unit_source),
            "past_questions_with_concept_link": pq_with_concept,
            "unit_quiz_questions": len(unit_quizzes),
            "unit_quiz_questions_without_concept_link": uq_no_concept,
            "comic_strips": len(comic),
            "comic_strips_without_depicts_concept": len(comic_no_depict),
        }
        report[slug] = r
        if past_no_unit:
            hard += len(past_no_unit)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        for slug, r in report.items():
            print(f"== {slug}")
            print(f"  nodes={r['nodes']} concepts={r['concepts']} past_q={r['past_questions']} unit_q={r['unit_quiz_questions']} comics={r['comic_strips']}")
            print(f"  concepts without question link: {r['concepts_without_question_link']}/{r['concepts']}")
            print(f"  concepts without any link: {r['concepts_without_any_link']}/{r['concepts']}")
            print(f"  past questions without unit (active): {r['past_questions_without_unit']} (cancelled without unit: {r['past_questions_cancelled_without_unit']})")
            print(f"  past questions unit source: {r['past_questions_unit_source']}")
            print(f"  past questions with concept link: {r['past_questions_with_concept_link']}/{r['past_questions_active']}")
            print(f"  unit quiz questions without concept link: {r['unit_quiz_questions_without_concept_link']}/{r['unit_quiz_questions']}")
            print(f"  comic strips without depicts_concept: {r['comic_strips_without_depicts_concept']}/{r['comic_strips']}")
    return 1 if (args.strict and hard) else 0


if __name__ == "__main__":
    raise SystemExit(main())
