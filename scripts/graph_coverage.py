"""Graph coverage/quality report (read-only).

Reports per-course graph signals that are easy to miss in content_coverage.py:
concepts with no question/comic link, past questions with no unit, orphaned
graph links, and graph-based content priority gaps.

Usage:
    py -3 scripts/graph_coverage.py [--json] [--strict] [--priority] [--match-audit]
"""
from __future__ import annotations

import argparse
import json
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load_graph():
    p = ROOT / "coursegraph" / "index" / "graph.json"
    if not p.exists():
        sys.exit("coursegraph/index/graph.json yok; önce: py -3 -m coursegraph.watch --once")
    return json.loads(p.read_text(encoding="utf-8"))


def _is_cancelled(q):
    opts = []
    for o in (q.get("options") or []):
        if isinstance(o, str):
            opts.append(o)
        elif isinstance(o, dict):
            opts.append(str(o.get("text") or o.get("label") or ""))
    t = ((q.get("question") or q.get("title") or "") + " " + " ".join(opts)).lower()
    return "iptal" in t


def _norm_title(s):
    s = (s or "").casefold().replace("ı", "i").replace("’", "'")
    s = "".join(ch for ch in unicodedata.normalize("NFKD", s) if not unicodedata.combining(ch))
    return " ".join(s.split())


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--strict", action="store_true", help="exit 1 on hard gaps (active past question without unit)")
    ap.add_argument("--priority", action="store_true", help="show graph-based next-content priority (final exam weight + missing comic/depicts)")
    ap.add_argument("--match-audit", action="store_true", help="show suspicious concept-name matches/duplicates")
    args = ap.parse_args()
    g = load_graph()
    out_by = defaultdict(list)
    inc_by = defaultdict(list)
    for e in g["edges"]:
        out_by[e["src"]].append(e)
        inc_by[e["dst"]].append(e)

    exam_kind = {}
    for n in g["nodes"]:
        if n.get("type") == "past_exam":
            eid = n.get("exam_id") or ""
            exam_kind[eid] = "final" if "final" in eid else ("vize" if "vize" in eid else ("yaz" if "yaz" in eid else "other"))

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

        unit_nodes = [n for n in ns if n["type"] == "unit"]
        unit_rows = []
        for un in sorted(unit_nodes, key=lambda x: x.get("unit") or 0):
            u = un.get("unit")
            qs = [q for q in past_active if q.get("unit") == u]
            final_qs = [q for q in qs if exam_kind.get(q.get("exam_id")) == "final"]
            total_final = len([q for q in past_active if exam_kind.get(q.get("exam_id")) == "final"])
            strips = [c for c in comic if c.get("unit") == u]
            depicts = sum(len([e for e in out_by.get(s["id"], []) if e["rel"] == "depicts_concept"]) for s in strips)
            unit_rows.append({
                "unit": u,
                "title": un.get("title") or un.get("unit_title") or "",
                "past_total": len(qs),
                "past_final": len(final_qs),
                "final_share": (len(final_qs) / total_final) if total_final else 0.0,
                "has_comic": bool(strips),
                "comic_strips": len(strips),
                "depicts_concept_edges": depicts,
            })
        unit_rows.sort(key=lambda r: (-r["final_share"], r["unit"] or 0))

        norm_map = defaultdict(list)
        for c in concepts:
            norm_map[_norm_title(c.get("title"))].append(c.get("title"))
        dup_norm = {k: v for k, v in norm_map.items() if k and len(v) > 1}
        short_concepts = [c.get("title") for c in concepts if len(_norm_title(c.get("title"))) < 4]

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
            "units_without_comic": [x["unit"] for x in unit_rows if not x["has_comic"]],
            "priority_units": [x for x in unit_rows if (not x["has_comic"] or x["depicts_concept_edges"] == 0)][:8],
            "match_audit": {
                "duplicate_normalized_titles": len(dup_norm),
                "duplicate_normalized_examples": list(dup_norm.values())[:10],
                "short_concept_titles": short_concepts[:15],
            },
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
            if args.priority:
                print("  priority (final-share, missing comic/depicts):")
                for u in r["priority_units"]:
                    flag = []
                    if not u["has_comic"]:
                        flag.append("no-comic")
                    if u["comic_strips"] and u["depicts_concept_edges"] == 0:
                        flag.append("no-depicts")
                    print(f"    unit {u['unit']}: final_share={u['final_share']:.1%} final_q={u['past_final']} comic={u['comic_strips']} depicts={u['depicts_concept_edges']} {' '.join(flag)}  {u['title'][:55]}")
            if args.match_audit:
                ma = r["match_audit"]
                print(f"  match-audit: duplicate_normalized_titles={ma['duplicate_normalized_titles']} short_titles={len(ma['short_concept_titles'])}")
                for ex in ma["duplicate_normalized_examples"][:5]:
                    print(f"    dup: {ex}")
                if ma["short_concept_titles"]:
                    print(f"    short: {ma['short_concept_titles'][:10]}")
    return 1 if (args.strict and hard) else 0


if __name__ == "__main__":
    raise SystemExit(main())
