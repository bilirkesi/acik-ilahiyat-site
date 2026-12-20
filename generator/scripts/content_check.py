#!/usr/bin/env python3
"""Check generated course content against generator/schemas/content.schema.json before it ships.

Usage: content_check.py PROJECT

Content made by NotebookLM (quiz JSON, flashcards, the question corpus, the interactive panels) is
validated as data before build.py bundles it into site/, so a broken or half-written item stops the
build instead of reaching a learner's phone. build.py runs the same check first.

Structure comes from the schema; rules a schema cannot express are below (`semantic_*`): a panel quiz
answer index inside its options and chapter numbers that exist in the study plan.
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


def semantic_cizgi(root: Path, rel: str, data: dict) -> list[str]:
    """Çizgi roman: cevap seçeneklerin içinde, panel/harita görseli ve şerit kaydı site/ altında var, harita durakları ve tuzaklar var olan şerit/panel, özet satırları sütun sayısında."""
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
        o = u.get("ozet")
        if isinstance(o, dict):
            n = len(o.get("sutunlar") or [])
            if any(len(r) != n for r in o.get("satirlar") or []):
                out.append(f"{rel}: ünite {u.get('unite')} özet: satır uzunluğu sütun sayısına eşit değil")
            for k in ("a", "b"):
                if isinstance(o.get(k), int) and not 0 < o[k] < n:
                    out.append(f"{rel}: ünite {u.get('unite')} özet: '{k}' sütunu yok")
        for s in u.get("seritler") or []:
            for i, q in enumerate(s.get("sorular") or []):
                if isinstance(q.get("cevap"), int) and not 0 <= q["cevap"] < len(q.get("secenekler") or []):
                    out.append(f"{rel}: ünite {u.get('unite')} şerit {s.get('id')} soru {i + 1}: cevap seçeneklerin dışında")
            for p in s.get("paneller") or []:
                g = p.get("gorsel")
                if isinstance(g, str) and not (root / "site" / g).exists():
                    out.append(f"{rel}: görsel yok: site/{g}")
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
