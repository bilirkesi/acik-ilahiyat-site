"""CourseGraph indeksinden site için kompakt arama JS'i üretir.

Çıktı: site/coursegraph.js → window.CG
  items[]: { id, type, title, course, chapter?, href, hay, snippet, answer?, definition? }
  edges:   { [nodeId]: string[] }  // ilgili düğümler (related/impact)
"""
from __future__ import annotations

import json
from pathlib import Path
from urllib.parse import quote

from .graph import CourseGraph
from .indexer import fold, inputs_sha, tokenize
from .past_exams import COURSE_UNIT_CONFIGS, unit_to_chapters

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "site" / "coursegraph.js"

# site içi hash yolları
def _href(n: dict) -> str:
    t = n.get("type")
    c = n.get("course", "")
    if t == "course":
        return f"#/course/{c}"
    if t == "chapter":
        return f"#/course/{c}/chapter/{n.get('chapter', 1)}"
    if t == "quiz_question":
        return f"#/course/{c}/quiz"
    if t == "exam_question":
        return f"#/course/{c}/quiz"  # exam sayfası yok; quiz'e götür
    if t in ("concept", "event"):
        # en yakın chapter linki yoksa course
        return f"#/course/{c}"
    if t == "artifact":
        return f"#/course/{c}"
    if t == "quiz":
        return f"#/course/{c}/quiz"
    if t in ("unit_quiz", "unit_quiz_question"):
        return f"#/course/{c}/unit-quiz/{n.get('unit') or ''}".rstrip("/")
    if t in ("past_exam", "past_question"):
        eid = n.get("exam_id")
        return f"#/course/{c}/past/{quote(eid)}" if eid else f"#/course/{c}/exams"
    if t == "unit":
        chs = unit_to_chapters(c).get(n.get("unit") or 0, []) if c in COURSE_UNIT_CONFIGS else []
        return f"#/course/{c}/chapter/{chs[0]}" if chs else f"#/course/{c}"
    if t == "keyword":
        return f"#/ara?q={quote(n.get('title') or '')}"
    if t == "comic_strip":
        return f"#/course/{c}/cizgi/{n.get('unit')}?p=s{n.get('strip')}p1"
    return f"#/course/{c}"


KEEP = {
    "course",
    "chapter",
    "concept",
    "event",
    "quiz_question",
    "exam_question",
    "quiz",
    "exam",
    "artifact",
    "past_exam",
    "past_question",
    "unit",
    "keyword",
    "unit_quiz",
    "unit_quiz_question",
    "comic_strip",
}


def build_site_cg(g: CourseGraph | None = None) -> dict:
    if g is None:
        g = CourseGraph()

    items = []
    for n in g.nodes.values():
        t = n.get("type")
        if t not in KEEP:
            continue
        title = n.get("title") or ""
        snippet = (
            n.get("summary")
            or n.get("definition")
            or n.get("question")
            or n.get("description")
            or n.get("note")
            or ""
        )
        if t == "chapter":
            snippet = n.get("summary") or ""
            # hedefleri de hay'e ekle
            objs = " ".join(n.get("objectives") or [])
            lec = " ".join(n.get("lectures") or [])
            hay_src = f"{title} {snippet} {objs} {lec}"
        elif t == "concept":
            hay_src = f"{title} {n.get('definition') or ''}"
            snippet = n.get("definition") or ""
        elif t in ("quiz_question", "exam_question", "unit_quiz_question"):
            hay_src = f"{title} {n.get('question') or ''} {n.get('answer') or ''}"
            snippet = n.get("question") or title
        elif t == "event":
            hay_src = f"{n.get('year','')} {title} {n.get('description') or ''}"
            snippet = n.get("description") or ""
        elif t == "course":
            hay_src = f"{title} {n.get('course_code') or ''} {n.get('course_name') or ''} {n.get('note') or ''}"
            snippet = n.get("note") or ""
        elif t == "past_question":
            kws = " ".join(n.get("keywords") or [])
            hay_src = f"{title} {n.get('question') or ''} {kws} ünite {n.get('unit') or ''} vize {n.get('year') or ''}"
            snippet = n.get("question") or title
        elif t == "past_exam":
            hay_src = f"{title} çıkmış vize {n.get('year') or ''} {n.get('exam_id') or ''}"
            snippet = f"{n.get('year', '')} Güz ara sınav · {n.get('question_count', 0)} soru"
        elif t == "unit_quiz":
            hay_src = f"{title} ünite {n.get('unit') or ''} quiz test"
            snippet = f"{n.get('question_count', 0)} soru"
        elif t == "unit":
            hay_src = f"{title} ünite {n.get('unit') or ''} {n.get('unit_title') or ''}"
            snippet = n.get("unit_title") or title
        elif t == "keyword":
            hay_src = f"{title} anahtar kelime"
            snippet = title
        elif t == "comic_strip":
            hooks = n.get("kancalar") or []
            hay_src = f"{title} {n.get('unit_title') or ''} çizgi roman ünite {n.get('unit') or ''} {' '.join(hooks)}"
            snippet = f"{n.get('unit_title') or ''} · Ünite {n.get('unit')}, Şerit {n.get('strip')}" + (f" · kitap s. {n['pages']}" if n.get("pages") else "")
        else:
            hay_src = f"{title} {snippet}"

        item = {
            "id": n["id"],
            "type": t,
            "title": title,
            "course": n.get("course") or n.get("slug") or "",
            "href": _href(n),
            "hay": " ".join(tokenize(hay_src)),
            "snippet": (snippet or "")[:280],
        }
        if n.get("chapter"):
            item["chapter"] = n["chapter"]
        if n.get("answer"):
            item["answer"] = n["answer"][:200]
        if n.get("definition"):
            item["definition"] = n["definition"][:280]
        if n.get("year"):
            item["year"] = n["year"]
        if n.get("exam_id"):
            item["examId"] = n["exam_id"]
        if n.get("category"):
            item["category"] = n["category"]
        if n.get("unit"):
            item["unit"] = n["unit"]
        if n.get("keywords"):
            item["keywords"] = n["keywords"][:8]
        items.append(item)

    # edges: sadece related çıkarımı için out-neighbors
    edges: dict[str, list[str]] = {}
    interesting = {
        "has_chapter",
        "defines_concept",
        "mentions_concept",
        "has_timeline_event",
        "mentions_event",
        "has_quiz",
        "has_exam",
        "has_question",
        "cites_source",
        "has_past_exam",
        "in_unit",
        "in_chapter",
        "has_keyword",
        "covers_unit",
        "covers_chapter",
        "has_unit",
        "unit_chapter",
        "has_unit_quiz",
        "cites_past_question",
        "has_comic_strip",
        "depicts_concept",
    }
    item_ids = {it["id"] for it in items}
    for e in g.edges:
        if e["rel"] not in interesting:
            continue
        src, dst = e["src"], e["dst"]
        if src not in item_ids or dst not in item_ids:
            continue
        edges.setdefault(src, [])
        if dst not in edges[src]:
            edges[src].append(dst)
        edges.setdefault(dst, [])
        if src not in edges[dst]:
            edges[dst].append(src)

    # phrase keys: client araması için
    return {
        "v": 1,
        # Saat değil girdi özeti: içerik aynıysa coursegraph.js baytı da aynı kalır, her yayında
        # telefonlar 6 MB'ı yeniden indirmez (sw.js dosyayı içerik özetiyle izler).
        "inputs": inputs_sha(),
        "items": items,
        "edges": edges,
    }


# ---- graphx.js: sitenin her sayfada kullandığı küçük graf katmanı ----------------------------
# coursegraph.js yalnızca arama/özet sayfasında yüklenir (2 MB). Soru, ses ve kavram sayfalarının
# ihtiyaç duyduğu graf bilgisi ayrı ve küçük bir pakette, sitenin kendi kimlikleriyle yazılır:
#   checks[i] = { s, c, d, m, p }  kitapla çelişen (d="duzeltme") / kitapta olmayan (d="kitapta_yok") madde
#   q[qid] = [i]                    işaretli soru (app.js _qid: f:/u:/p:)
#   ch[slug][n] = [i]               bölümün NotebookLM sesi/görseli için işaretler
#   k[j] = { s, c, t, q, f?, o?, z? } bölüm kavramı: soruları (qid), işaretleri, Osmanlıca bağlantıları,
#                                   çizgi roman panelleri (z = [[ünite, şerit, panel], …], panel 1 tabanlı)
OUT_X = ROOT / "site" / "graphx.js"


def _site_qid(n: dict) -> str | None:
    from .sitekeys import comic_qid, final_qid, past_qid, unit_quiz_qid

    t, slug = n.get("type"), n.get("course", "")
    if t == "quiz_question":
        return final_qid(slug, n.get("question", ""))
    if t == "unit_quiz_question" and n.get("unit"):
        return unit_quiz_qid(slug, n["unit"], n.get("question", ""))
    if t == "past_question" and n.get("exam_id"):
        return past_qid(slug, n["exam_id"], int(n.get("num") or 0))
    if t == "comic_question":
        return comic_qid(slug, n["unit"], n["strip"], int(n.get("num") or 0))
    return None


def build_site_extras(g: CourseGraph | None = None) -> dict:
    if g is None:
        g = CourseGraph()
    nodes = g.nodes
    out_by: dict[str, list[dict]] = {}
    for e in g.edges:
        out_by.setdefault(e["src"], []).append(e)

    checks: list[dict] = []
    check_idx: dict[str, int] = {}
    for nid, n in nodes.items():
        if n.get("type") == "book_check" and n.get("flag"):
            check_idx[nid] = len(checks)
            checks.append({"s": n["course"], "c": n["chapter"], "d": n["state"], "m": n.get("claim", ""), "p": n.get("page", "")})

    q: dict[str, list[int]] = {}
    ch: dict[str, dict[str, list[int]]] = {}
    concept_flags: dict[str, list[int]] = {}
    for cid_, i in check_idx.items():
        for e in out_by.get(cid_, []):
            dst = nodes.get(e["dst"]) or {}
            if e["rel"] == "flags_question":
                qid = _site_qid(dst)
                if qid and i not in q.setdefault(qid, []):
                    q[qid].append(i)
            elif e["rel"] in ("flags_audio", "flags_infographic"):
                for n_ in dst.get("chapters") or [dst.get("chapter")]:
                    if n_:
                        lst = ch.setdefault(dst["course"], {}).setdefault(str(n_), [])
                        if i not in lst:
                            lst.append(i)
            elif e["rel"] == "flags_concept":
                lst = concept_flags.setdefault(e["dst"], [])
                if i not in lst:
                    lst.append(i)

    tests: dict[str, list[str]] = {}
    for e in g.edges:
        if e["rel"] == "tests_concept":
            qid = _site_qid(nodes.get(e["src"]) or {})
            if qid:
                tests.setdefault(e["dst"], []).append(qid)

    # Kavramı en çok panelinde anlatan şerit önce gelir: zayıf kavram haritası ilk paneli açar.
    comics: dict[str, list[list[int]]] = {}
    depicts = sorted((e for e in g.edges if e["rel"] == "depicts_concept"), key=lambda e: -len(e.get("panels") or []))
    for e in depicts:
        src = nodes.get(e["src"]) or {}
        for pn in e.get("panels") or []:
            comics.setdefault(e["dst"], []).append([src["unit"], src["strip"], pn])

    k = []
    for nid, n in nodes.items():
        if n.get("type") != "concept" or not n.get("chapters"):
            continue
        row = {"s": n["course"], "c": n["chapters"][0], "t": n["title"]}
        if tests.get(nid):
            row["q"] = sorted(set(tests[nid]))
        if concept_flags.get(nid):
            row["f"] = concept_flags[nid]
        if comics.get(nid):
            row["z"] = comics[nid]
        osm = []
        for e in out_by.get(nid, []):
            dst = nodes.get(e["dst"]) or {}
            if e["rel"] == "ottoman_text":
                osm.append({"r": dst["id"].split(":", 2)[2], "k": e.get("part"), "p": e.get("page", ""), "b": dst.get("title", "")})
            elif e["rel"] == "ottoman_word":
                osm.append({"w": dst.get("ota", ""), "tr": dst.get("title", "")})
        if osm:
            row["o"] = osm
        if n.get("generic"):
            row["g"] = 1
        k.append(row)
    k.sort(key=lambda r: (r["s"], r["c"], r["t"]))
    return {"v": 1, "checks": checks, "q": q, "ch": ch, "k": k}


def write_site_extras(data: dict | None = None) -> Path:
    if data is None:
        data = build_site_extras()
    js = (
        "/* CourseGraph site katmanı (kitap işaretleri, kavram-soru bağları, Osmanlıca). "
        "python -m coursegraph.site_export ile üretilir. */\n"
        "window.CGX = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
    )
    OUT_X.write_text(js, encoding="utf-8")
    return OUT_X


def write_site_cg(data: dict | None = None) -> Path:
    if data is None:
        data = build_site_cg()
    js = (
        "/* CourseGraph site arama indeksi. python -m coursegraph.site_export ile üretilir. */\n"
        "window.CG = "
        + json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(js, encoding="utf-8")
    return OUT


if __name__ == "__main__":
    write_site_extras()
    p = write_site_cg()
    data = json.loads(p.read_text(encoding="utf-8").split("window.CG = ", 1)[1].rsplit(";", 1)[0])
    print(f"wrote {p} items={len(data['items'])} edge_keys={len(data['edges'])}")
