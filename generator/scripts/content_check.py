#!/usr/bin/env python3
"""Check generated course content against generator/schemas/content.schema.json before it ships.

Usage: content_check.py PROJECT

Content made by NotebookLM (quiz JSON, flashcards, the question corpus, the interactive panels) is
validated as data before build.py bundles it into site/, so a broken or half-written item stops the
build instead of reaching a learner's phone. build.py runs the same check first.

Structure comes from the schema; rules a schema cannot express are below (`semantic_*`): a panel quiz
answer index inside its options, chapter numbers that exist in the study plan, and a strip question
that cites at least one book page its own strip's panels show (the site's panel lookup joins on the
same intersection).
Option-level quiz rules (one correct option, duplicate options) stay in scripts/check_quiz_answers.py.

The interactive panels live in site/interactive.js (JavaScript, not JSON); they are read with `node`
and skipped with a note when `node` is not on PATH. Exit 1 when any problem is found.
Stdlib only.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SCHEMA_PATH = Path(__file__).resolve().parent.parent / "schemas" / "content.schema.json"

TYPES = {
    "object": dict, "array": list, "string": str, "boolean": bool, "null": type(None),
}


def _is_type(value, name: str) -> bool:
    if name == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if name == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    return isinstance(value, TYPES[name])


class Validator:
    """The JSON Schema subset content.schema.json uses."""

    def __init__(self, schema: dict) -> None:
        self.root = schema

    def resolve(self, ref: str) -> dict:
        if not ref.startswith("#/"):
            raise ValueError(f"only local $ref is supported: {ref}")
        node = self.root
        for part in ref[2:].split("/"):
            node = node[part]
        return node

    def errors(self, value, schema: dict, path: str = "$") -> list[str]:
        out: list[str] = []
        if "$ref" in schema:
            out += self.errors(value, self.resolve(schema["$ref"]), path)
        for sub in schema.get("allOf", []):
            out += self.errors(value, sub, path)
        if "type" in schema:
            names = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
            if not any(_is_type(value, n) for n in names):
                return out + [f"{path}: {'/'.join(names)} bekleniyordu, {type(value).__name__} geldi"]
        if "enum" in schema and value not in schema["enum"]:
            out.append(f"{path}: {value!r} izinli değerlerden değil")
        if isinstance(value, str):
            if len(value) < schema.get("minLength", 0):
                out.append(f"{path}: boş metin")
            elif "pattern" in schema and not re.search(schema["pattern"], value):
                out.append(f"{path}: {value[:40]!r} biçime uymuyor")
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            if "minimum" in schema and value < schema["minimum"]:
                out.append(f"{path}: {value} < {schema['minimum']}")
        if isinstance(value, list):
            if len(value) < schema.get("minItems", 0):
                out.append(f"{path}: en az {schema['minItems']} öğe olmalı, {len(value)} var")
            if "items" in schema:
                for i, item in enumerate(value):
                    out += self.errors(item, schema["items"], f"{path}[{i}]")
        if isinstance(value, dict):
            for key in schema.get("required", []):
                if key not in value:
                    out.append(f"{path}: '{key}' alanı yok")
            props = schema.get("properties", {})
            extra = schema.get("additionalProperties", True)
            for key, item in value.items():
                if key in props:
                    out += self.errors(item, props[key], f"{path}.{key}")
                elif extra is False:
                    out.append(f"{path}: beklenmeyen alan '{key}'")
                elif isinstance(extra, dict):
                    out += self.errors(item, extra, f"{path}.{key}")
        return out


def load_schema() -> Validator:
    return Validator(json.loads(SCHEMA_PATH.read_text(encoding="utf-8")))


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def read_interactive(root: Path):
    """window.INTERACTIVE from site/interactive.js via node; None when node or the file is missing."""
    src = root / "site" / "interactive.js"
    node = shutil.which("node")
    if not src.exists() or not node:
        return None
    js = ("global.window = {};\nrequire(process.argv[2]);\n"
          "process.stdout.write(JSON.stringify(global.window.INTERACTIVE || {}));\n")
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
        f.write(js)
        tmp = f.name
    try:
        out = subprocess.check_output([node, tmp, str(src)], text=True, encoding="utf-8")
    finally:
        Path(tmp).unlink(missing_ok=True)
    return json.loads(out)


def semantic_panel(slug: str, panel: dict, n_chapters: int) -> list[str]:
    out: list[str] = []
    bodies = [("", panel)] + [(f".chapters.{k}", v) for k, v in (panel.get("chapters") or {}).items()]
    for where, body in bodies:
        if not isinstance(body, dict):
            continue
        for i, q in enumerate(body.get("quiz") or []):
            opts, ans = q.get("options"), q.get("answer")
            if isinstance(opts, list) and isinstance(ans, int) and not 0 <= ans < len(opts):
                out.append(f"interactive {slug}{where}.quiz[{i}]: answer={ans}, {len(opts)} şık var")
    for k in (panel.get("chapters") or {}):
        if not (str(k).isdigit() and 1 <= int(k) <= n_chapters):
            out.append(f"interactive {slug}: bölüm '{k}' planda yok ({n_chapters} bölüm)")
    return out


def semantic_chapters(label: str, items: list, n_chapters: int) -> list[str]:
    bad = sorted({it.get("chapter") for it in items if isinstance(it, dict)
                  and isinstance(it.get("chapter"), int) and it["chapter"] > n_chapters})
    return [f"{label}: bölüm {bad} planda yok ({n_chapters} bölüm)"] if bad else []


# Çizgi roman yazım kuralları (skills/cizgi-roman/SKILL.md adım 4): başlıklarda her sözcüğün ilk harfi
# büyük, bağlaç ve soru eki küçük; özet a/b sütunlarında kısa terim ve "/" yok (çipler ";" ve "," ile,
# vurgulayıcı ayrıca "/" ile bölüyor, "/" ikisini ayırır).
CZ_SMALL = re.compile(r"^(ve|ile|veya|ki|da|de|b\.|m[ıiuü](s[ıiuü]n|d[ıiuü]r|y[ıiuü]m|y[ıiuü]z|s[ıiuü]n[ıiuü]z|l[ae]r)?)$")
CZ_ARTICLE = re.compile(r"^(el|ed|er|es|en|et|ez|eş|eb|en|et)-", re.I)
CZ_STRIP = "()[]\"'“”‘’«»,.;:?!"
CZ_TERM_WORDS = 5


def cz_title_errors(title: str) -> list[str]:
    """Başlıkta yanlış harfle başlayan sözcükler. Küçük kalanlar: ve, ile, veya, ki, ya da, de/da,
    b., mı/mi/mu/mü (ve -dır, -sın... ekli hâlleri). Başlığın ve ':' / '·' sonrasının ilk sözcüğü,
    el-/ed- gibi Arapça harf-i tarifli adlar ve tek harfli işaretler ("(i)", "(a)") serbesttir."""
    toks = title.split()
    out, start = [], True
    for i, t in enumerate(toks):
        core = t.strip(CZ_STRIP)
        if not core or not core[0].isalpha():
            start = start or not core or t.endswith(":")
            continue
        w = "b." if core.lower() == "b" and t.rstrip(CZ_STRIP.replace(".", "")).endswith(".") else core.lower()
        nxt = toks[i + 1].strip(CZ_STRIP).lower() if i + 1 < len(toks) else ""
        small = bool(CZ_SMALL.match(w)) or (w == "ya" and nxt in ("da", "de"))
        if small:
            if core[0].isupper() and not start:
                out.append(t)
        elif core[0].islower() and not CZ_ARTICLE.match(core) and len(re.sub(r"\W", "", core)) > 1:
            out.append(t)
        start = t.endswith(":")
    return out


def cz_pages(s) -> set[int]:
    """"137-141, 154-190" → sayfa kümesi."""
    out: set[int] = set()
    for a, b in re.findall(r"(\d+)(?:\s*-\s*(\d+))?", str(s or "")):
        out.update(range(int(a), int(b or a) + 1))
    return out


def style_cizgi(rel: str, data: dict) -> list[str]:
    """Başlık yazımı, ünite sayfa aralığı, tuzağın çözen panelle aynı sayfası ve kısa özet terimleri."""
    out = []
    for u in data.get("uniteler") or []:
        where = f"{rel}: ünite {u.get('unite')}"
        titles = [("ünite başlığı", u.get("baslik"))] + [(f"şerit {s.get('id')} başlığı", s.get("baslik")) for s in u.get("seritler") or []]
        k, o = u.get("kural"), u.get("ozet")
        if isinstance(k, dict):
            titles += [(f"kural {x} etiketi", (k.get(x) or {}).get("etiket")) for x in ("a", "b")]
        if isinstance(o, dict):
            titles += [("özet başlığı", o.get("baslik"))] + [("özet sütunu", c) for c in o.get("sutunlar") or []]
            titles += [("özet satır başlığı", r[0]) for r in o.get("satirlar") or [] if r]
        for what, t in titles:
            bad = cz_title_errors(t) if isinstance(t, str) else []
            if bad:
                out.append(f"{where} {what} '{t}': sözcük başı harfi yanlış: {' '.join(bad)}")

        unit = cz_pages(u.get("sayfalar"))
        pages = [("kural", k.get("sayfa"))] if isinstance(k, dict) else []
        if isinstance(o, dict):
            pages.append(("özet", o.get("sayfa")))
        pages += [(f"tuzak {i + 1}", t.get("sayfa")) for i, t in enumerate(u.get("tuzaklar") or [])]
        panel_pages = {}
        for s in u.get("seritler") or []:
            pages.append((f"şerit {s.get('id')}", s.get("sayfalar")))
            for j, p in enumerate(s.get("paneller") or [], 1):
                pages.append((f"şerit {s.get('id')} panel {j}", p.get("sayfa")))
                panel_pages[(s.get("id"), j)] = cz_pages(p.get("sayfa"))
                # çıkmış konu başka ünitenin sayfasını da gösterebilir (Atatürk Ü5: Kuvayı Milliye s. 89); yalnız sayfa şart
                out += [f"{where} şerit {s.get('id')} panel {j} çıkmış: kitap sayfası yok" for c in p.get("cikmis") or [] if not cz_pages(c.get("sayfa"))]
            pages += [(f"şerit {s.get('id')} soru {j}", q.get("sayfa")) for j, q in enumerate(s.get("sorular") or [], 1)]
        for what, pg in pages:
            got = cz_pages(pg)
            if not got:
                out.append(f"{where} {what}: kitap sayfası yok")
            elif unit and not got <= unit:
                out.append(f"{where} {what}: s. {pg} ünite aralığının ({u.get('sayfalar')}) dışında")

        for i, t in enumerate(u.get("tuzaklar") or []):
            pp = panel_pages.get((t.get("serit"), t.get("panel")))
            if pp is not None and pp and not pp & cz_pages(t.get("sayfa")):
                out.append(f"{where} tuzak {i + 1} '{t.get('kelime')}': s. {t.get('sayfa')}, bağlı panelin sayfası ({sorted(pp)}) ile örtüşmüyor")

        if isinstance(o, dict):
            n = len(o.get("sutunlar") or [])
            for col in ("a", "b"):
                c = o.get(col)
                if not (isinstance(c, int) and 0 < c < n):
                    continue
                for r in o.get("satirlar") or []:
                    cell = r[c] if c < len(r) else ""
                    if "/" in cell:
                        out.append(f"{where} özet '{r[0]}' {col} hücresinde '/': {cell}")
                    for term in re.split(r"[;,]", cell):
                        words = [w for w in term.split() if re.search(r"[^\W\d_]", w) and w != "b."]
                        if len(words) > CZ_TERM_WORDS:
                            out.append(f"{where} özet '{r[0]}' {col} hücresinde uzun terim ({len(words)} sözcük): {term.strip()}")
    return out


def semantic_hareke(where: str, u: dict) -> list[str]:
    """Hareke oyunu: sondan ikinci harf (ikinci aslî harf) `su`nun harekesini taşır (a esre, b üstün), kelime var
    olan bir panele bağlıdır ve oyundaki her şeritte iki sudan da kelime vardır (tur her birinden birer tane alır)."""
    out, seen, waters = [], set(), {}
    words = u.get("hareke") or []
    if words and not isinstance(u.get("kural"), dict):
        out.append(f"{where} hareke: düğmeler `kural` etiketlerini kullanır, kural yok")
    pc = {s.get("id"): len(s.get("paneller") or []) for s in u.get("seritler") or []}
    for w in words:
        name = f"{where} hareke '{w.get('okunus')}'"
        letters = re.findall(r"[^\u064B-\u0652][\u064B-\u0652]*", w.get("ar") or "")  # harf + harekeleri
        marks = [m for m in (letters[-2][1:] if len(letters) > 3 else "") if m in "\u064E\u064F\u0650"]
        if marks != ["\u0650" if w.get("su") == "a" else "\u064E"]:
            out.append(f"{name}: ikinci aslî harfin harekesi su '{w.get('su')}' ile uyuşmuyor")
        if not 1 <= (w.get("panel") or 0) <= pc.get(w.get("serit"), 0):
            out.append(f"{name}: şerit {w.get('serit')} panel {w.get('panel')} yok")
        if w.get("okunus") in seen:
            out.append(f"{name}: iki kez yazılmış")
        seen.add(w.get("okunus"))
        waters.setdefault(w.get("serit"), set()).add(w.get("su"))
    out += [f"{where} hareke: şerit {s} iki sudan da kelime istiyor" for s, x in waters.items() if x != {"a", "b"}]
    return out


# Bozuk kodlama izleri: cp1252/latin-1 konsolundan geçen Türkçe harf "?" olur ("A?a??dakilerden"), UTF-8 iki kez
# çözülünce "Ã§/ÅŸ/Ä±" olur, çözülemeyen bayt U+FFFD olur. Harfler arasındaki "?" meşru metinde yoktur; adres
# (`watch?v=`) içeren dizeler atlanır.
GARBLED = re.compile(r"[^\W\d_]\?+[^\W\d_]|[ÃÄÅ][\x80-\xbf\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc"
                     r"\u2013\u2014\u2018-\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]|\ufffd")


def garbled_text(rel: str, data, path: str = "") -> list[str]:
    """Bozuk Türkçe karakter: her dize alanında GARBLED izi (Osmanlıca Ü7, 877ddec: "A?a??dakilerden")."""
    if isinstance(data, str):
        if "://" in data:
            return []
        m = GARBLED.search(data)
        return [f"{rel} {path or '/'}: bozuk karakter '{m.group(0)}' (kodlama bozulmuş): {data[:60]}"] if m else []
    items = data.items() if isinstance(data, dict) else enumerate(data) if isinstance(data, list) else ()
    return [e for k, v in items for e in garbled_text(rel, v, f"{path}/{k}")]


def semantic_cizgi(root: Path, rel: str, data: dict) -> list[str]:
    """Çizgi roman: cevap seçeneklerin içinde, panel/harita görseli ve şerit kaydı site/ altında var, harita durakları ve tuzaklar var olan şerit/panel, özet satırları sütun sayısında, sorunun kitap sayfalarından en az biri o şeridin panellerinde."""
    out = []
    for u in data.get("uniteler") or []:
        h = u.get("harita")
        if isinstance(h, dict):
            if isinstance(h.get("gorsel"), str) and not (root / "site" / h["gorsel"]).exists():
                out.append(f"{rel}: harita görseli yok: site/{h['gorsel']}")
            ids = {s.get("id") for s in u.get("seritler") or []}
            for d in h.get("duraklar") or []:
                if d.get("serit") not in ids:
                    out.append(f"{rel}: ünite {u.get('unite')} haritasında olmayan şerit: {d.get('serit')}")
        pc = {s.get("id"): len(s.get("paneller") or []) for s in u.get("seritler") or []}
        for i, t in enumerate(u.get("tuzaklar") or []):
            if not 1 <= (t.get("panel") or 0) <= pc.get(t.get("serit"), 0):
                out.append(f"{rel}: ünite {u.get('unite')} tuzak {i + 1}: şerit {t.get('serit')} panel {t.get('panel')} yok")
        out += semantic_hareke(f"{rel}: ünite {u.get('unite')}", u)
        o = u.get("ozet")
        if isinstance(o, dict):
            n = len(o.get("sutunlar") or [])
            if any(len(r) != n for r in o.get("satirlar") or []):
                out.append(f"{rel}: ünite {u.get('unite')} özet: satır uzunluğu sütun sayısına eşit değil")
            for k in ("a", "b"):
                if isinstance(o.get(k), int) and not 0 < o[k] < n:
                    out.append(f"{rel}: ünite {u.get('unite')} özet: '{k}' sütunu yok")
        for s in u.get("seritler") or []:
            panel_pages = set()
            for p in s.get("paneller") or []:
                panel_pages |= cz_pages(p.get("sayfa"))
                g = p.get("gorsel")
                if isinstance(g, str) and not (root / "site" / g).exists():
                    out.append(f"{rel}: görsel yok: site/{g}")
            for i, q in enumerate(s.get("sorular") or []):
                if isinstance(q.get("cevap"), int) and not 0 <= q["cevap"] < len(q.get("secenekler") or []):
                    out.append(f"{rel}: ünite {u.get('unite')} şerit {s.get('id')} soru {i + 1}: cevap seçeneklerin dışında")
                # Site de aynı kesişimi arar (app.js `cites`): hiçbir cite edilen sayfa şeritte
                # yoksa soruya giden derin bağlantı ile kancanın göstereceği panel anlamsızdır.
                if panel_pages.isdisjoint(cz_pages(q.get("sayfa"))):
                    out.append(f"{rel}: ünite {u.get('unite')} şerit {s.get('id')} soru {i + 1}: kitap s. "
                               f"{q.get('sayfa')} bu şeridin panelleriyle kesişmiyor")
            z = s.get("ses")
            if isinstance(z, dict):
                where = f"{rel}: ünite {u.get('unite')} şerit {s.get('id')} ses"
                if isinstance(z.get("dosya"), str) and not (root / "site" / z["dosya"]).exists():
                    out.append(f"{where}: dosya yok: site/{z['dosya']}")
                t = z.get("paneller") or []
                if len(t) != len(s.get("paneller") or []):
                    out.append(f"{where}: panel başlangıç sayısı panel sayısına eşit değil")
                if t != sorted(t) or (t and isinstance(z.get("sure"), (int, float)) and t[-1] >= z["sure"]):
                    out.append(f"{where}: panel başlangıçları artan ve süreden küçük olmalı")
    return out + style_cizgi(rel, data)


def semantic_kokler(rel: str, data: dict, n: int) -> list[str]:
    """Kelimenin yazımı, kök harfleri kalıptaki fe-ayın-lam yerine konunca çıkan yazım olmalı."""
    out = []
    kalip = {k.get("ad"): k for k in data.get("kaliplar") or [] if isinstance(k, dict)}
    for k in kalip.values():
        if n and isinstance(k.get("bolum"), int) and k["bolum"] > n:
            out.append(f"{rel}: {k.get('ad')} kalıbının bölümü yok: {k['bolum']}")
    for a in data.get("aileler") or []:
        harf = dict(zip("فعل", str(a.get("kok", "")).split()))
        gorulen = set()
        for u in a.get("uyeler") or []:
            where = f"{rel}: {a.get('okunus')} {u.get('tr')}"
            k = kalip.get(u.get("kalip"))
            if not k:
                out.append(f"{where}: kalıp listede yok: {u.get('kalip')}")
                continue
            if u["kalip"] in gorulen:
                out.append(f"{where}: {u['kalip']} kalıbı bu ailede iki kez")
            gorulen.add(u["kalip"])
            yazim = "".join(harf.get(ch, ch) for ch in str(k.get("ar", "")))
            if yazim != u.get("ar"):
                out.append(f"{where}: yazım {u.get('ar')}, kalıba göre {yazim}")
    return out


def check_project(root: Path, interactive="auto") -> tuple[list[str], list[str]]:
    """Return (problems, notes). `interactive` is the parsed window.INTERACTIVE, None to skip, or
    "auto" to read site/interactive.js with node."""
    v = load_schema()
    problems: list[str] = []
    notes: list[str] = []
    chapters: dict[str, int] = {}

    def check(path: Path, defn: str):
        rel = path.relative_to(root).as_posix()
        try:
            data = read_json(path)
        except (json.JSONDecodeError, UnicodeDecodeError) as e:
            problems.append(f"{rel}: JSON okunamadı ({e})")
            return None
        problems.extend(f"{rel} {e}" for e in v.errors(data, v.resolve(f"#/$defs/{defn}")))
        problems.extend(garbled_text(rel, data)[:20])
        return data

    for d in sorted(p for p in (root / "data").iterdir() if (p / "manifest.json").exists()):
        slug = d.name
        plan = check(d / "study_plan.json", "studyPlan") if (d / "study_plan.json").exists() else None
        n = len(plan.get("chapters") or []) if isinstance(plan, dict) else 0
        chapters[slug] = n
        sets = [d / "quiz.json"] + sorted((d / "exams").glob("*.json")) + sorted((d / "unit_quizzes").glob("*.json"))
        for f in sets:
            if f.exists():
                check(f, "questionSet")
        for name, defn, key in (("flashcards.json", "flashcards", "cards"), ("chat.json", "chat", "items")):
            if (d / name).exists():
                data = check(d / name, defn)
                if isinstance(data, dict) and isinstance(data.get(key), list) and n:
                    problems += semantic_chapters(f"data/{slug}/{name}", data[key], n)
        if (d / "sozluk.json").exists():
            check(d / "sozluk.json", "sozluk")
        if (d / "kokler.json").exists():
            before = len(problems)
            data = check(d / "kokler.json", "kokler")
            if isinstance(data, dict) and len(problems) == before:
                problems += semantic_kokler(f"data/{slug}/kokler.json", data, n)
        if (d / "cizgi.json").exists():
            data = check(d / "cizgi.json", "cizgi")
            if isinstance(data, dict):
                problems += semantic_cizgi(root, f"data/{slug}/cizgi.json", data)
        if (d / "interactive.json").exists():
            data = check(d / "interactive.json", "panelBody")
            if isinstance(data, dict):
                problems += semantic_panel(f"{slug} (interactive.json)", data, n)

    if interactive == "auto":
        try:
            interactive = read_interactive(root)
        except (subprocess.CalledProcessError, json.JSONDecodeError) as e:
            problems.append(f"site/interactive.js: okunamadı ({e})")
            interactive = None
        if interactive is None and (root / "site" / "interactive.js").exists():
            notes.append("site/interactive.js atlandı: node bulunamadı")
    if interactive is not None:
        problems.extend(f"site/interactive.js {e}" for e in v.errors(interactive, v.resolve("#/$defs/interactive")))
        for slug, panel in interactive.items():
            if isinstance(panel, dict):
                problems += semantic_panel(slug, panel, chapters.get(slug, 0) or 10 ** 6)
    return problems, notes


def report(problems: list[str], notes: list[str]) -> None:
    for n in notes:
        print("NOTE", n)
    for p in problems[:200]:
        print("FAIL", p)
    if len(problems) > 200:
        print(f"... ve {len(problems) - 200} sorun daha")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    probs, notes = check_project(Path(sys.argv[1]).resolve())
    report(probs, notes)
    print("İçerik şeması: sorun yok" if not probs else f"İçerik şeması: {len(probs)} sorun")
    sys.exit(1 if probs else 0)
