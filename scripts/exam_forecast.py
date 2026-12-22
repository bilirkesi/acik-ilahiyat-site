#!/usr/bin/env python3
"""Sınav tahmini: #/sikcikan'ın öngörüsünü sınavdan önce dondur, sınavdan sonra gerçek sorularla ölç.

Alt komutlar (hepsi repo kökünden çalışır):

  snapshot <sınav-id>        university.json "exams" içindeki sınav için tahmini dondurur:
                             data/forecasts/<sınav-id>.json. Sınavdan ÖNCE çalıştırılır; dosya varsa
                             --force olmadan ezilmez (sonradan düzeltilmiş tahmin dürüst ölçüm değildir).
  add <slug> <dosya> --exam <sınav-id> [--group A]
                             gerçek sınav sorularını data/<slug>/past_exams.json'a yeni oturum olarak ekler.
                             Dosya past_exams soru listesi (JSON) ya da düz metin olabilir (bkz. parse_text).
  compare <sınav-id>         donmuş tahmini aynı sınavın gerçek sorularıyla karşılaştırır:
                             data/forecasts/<sınav-id>-sonuc.{json,md}; özet university.json "forecast.results".
  backtest [--write]         geçmiş yılları tek tek saklayıp önceki yıllardan tahmin eder; yıl ağırlığı
                             (yarı ömür) seçeneklerini karşılaştırır. --write en iyisini university.json
                             "forecast.halfLife" olarak yazar (#/sikcikan ünite payları buna göre ağırlıklanır).
  golden [--write]           Altın Sınav (#/altin): ders başına, geçmiş finallerde en çok tekrar eden 20 soru.
                             Seçim kuralı her final yılı gizlenerek sınanır ve rastgele 20 soruyla karşılaştırılır;
                             --write data/forecasts/golden.json'a yazar. Rastgeleyi geçemeyen ders sitede çıkmaz.

Sayım kuralları site/app.js'teki pastFreq() ile aynıdır: soru kökünün ilk 90 karakteri + doğru cevap ile
tekilleştirme, yıl = akademik yılın ilk yılı, "sık çıkan cevap" = en az iki farklı yılda doğru cevap olan,
konu söylemeyen cevaplar (I ve II, tek harf...) hariç. Üniteler export_past_exams_site.py'nin kullandığı
coursegraph.past_exams.annotate_questions() ile atanır.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "generator" / "scripts"))

from common import course_slugs  # noqa: E402

FORECASTS = "data/forecasts"
HALF_LIVES = [None, 4, 3, 2, 1]

# ---- app.js ile aynı normalleştirme -------------------------------------------------------------
from coursegraph.indexer import TR_FOLD  # noqa: E402  (tek katlama tablosu)


def norm(s) -> str:
    s = str(s or "").translate(TR_FOLD).lower().replace("$", "")
    return re.sub(r"[^a-z0-9.%-]+", " ", s).strip()


def vague_answer(k: str) -> bool:
    return len(k) < 4 or not re.search(r"[a-z]{3}", k) or bool(
        re.match(r"^(yalniz |i ve |ii ve |i ii|hepsi|hicbiri|ikisi )", k))


def year_of(exam: dict) -> str:
    return re.sub(r"\D", "", str(exam.get("year") or exam.get("exam_id") or ""))[:4]


def correct_text(q: dict) -> str:
    for o in q.get("options") or q.get("answerOptions") or []:
        if o.get("isCorrect") or (q.get("correct") and o.get("key") == q.get("correct")):
            return str(o.get("text") or "")
    return ""


def stem_key(q: dict) -> str:
    return norm(q.get("stem") or q.get("question"))[:90]


# ---- veri yükleme -------------------------------------------------------------------------------
def read_json(path: Path, default=None):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(json.dumps(data, ensure_ascii=False, indent=2) + "\n")


def university(root: Path = ROOT) -> dict:
    return read_json(root / "university.json", {}) or {}


def exam_meta(exam_id: str, root: Path = ROOT) -> dict:
    for e in university(root).get("exams") or []:
        if e.get("id") == exam_id:
            return e
    known = ", ".join(e.get("id", "?") for e in university(root).get("exams") or [])
    raise SystemExit(f"university.json exams içinde '{exam_id}' yok. Bilinenler: {known}")


def chapter_count(slug: str, root: Path = ROOT) -> int:
    return len((read_json(root / "data" / slug / "study_plan.json", {}) or {}).get("chapters") or [])


def scope_units(slug: str, scope: str, root: Path = ROOT) -> list[int]:
    """app.js defaultUnits(): vize = courses.json `vize_chapters` ya da ünitelerin ilk yarısı
    (yukarı yuvarlanır), final = hepsi."""
    n = chapter_count(slug, root)
    fixed = ((read_json(root / "courses.json", {}) or {}).get(slug) or {}).get("vize_chapters")
    if scope == "vize" and fixed:
        return [int(u) for u in fixed if 1 <= int(u) <= n]
    k = math.ceil(n / 2) if scope == "vize" else n
    return list(range(1, k + 1))


def annotated_sessions(slug: str) -> list[dict]:
    from coursegraph.past_exams import annotate_questions
    return annotate_questions(slug)


def load_concepts(root: Path = ROOT) -> dict[str, list[dict]]:
    """site/interactive.js (JS nesnesi, JSON değil) → {slug: [{term, n}]}; node yoksa boş döner."""
    path = root / "site" / "interactive.js"
    node = shutil.which("node")
    if not path.exists() or not node:
        print("uyarı: node ya da site/interactive.js yok; kavram tahmini atlandı", file=sys.stderr)
        return {}
    js = ("global.window={};require(process.argv[1]);const o={};"
          "for(const [s,v] of Object.entries(window.INTERACTIVE||{})){o[s]=[];"
          "for(const [n,ch] of Object.entries(v.chapters||{}))for(const k of ch.concepts||[])"
          "o[s].push({term:String(k.term||''),n:+n});}"
          "process.stdout.write(JSON.stringify(o));")
    out = subprocess.run([node, "-e", js, str(path)], capture_output=True, text=True, encoding="utf-8")
    if out.returncode:
        print("uyarı: interactive.js okunamadı: " + out.stderr.strip()[:200], file=sys.stderr)
        return {}
    return json.loads(out.stdout)


# ---- tahmin (app.js pastFreq ile aynı) ----------------------------------------------------------
def dedupe(sessions: list[dict]) -> list[dict]:
    seen: dict[str, dict] = {}
    for exam in sessions:
        y = year_of(exam)
        for q in exam.get("questions") or []:
            ans = correct_text(q)
            k = stem_key(q) + "|" + norm(ans)
            if k not in seen:
                seen[k] = {"unit": int(q.get("unit") or 0), "years": set(), "ans": norm(ans), "ansText": ans.strip(),
                           "stem": stem_key(q), "text": " " + norm((q.get("stem") or q.get("question") or "") + " " + ans) + " "}
            seen[k]["years"].add(y)
    return list(seen.values())


def year_weight(y: str, latest: int, half_life) -> float:
    if not half_life or not y:
        return 1.0
    return 0.5 ** ((latest - int(y)) / half_life)


def predict(sessions: list[dict], scope: list[int], concepts: list[dict] | None = None, half_life=None) -> dict:
    qs = dedupe(sessions)
    years = sorted({y for q in qs for y in q["years"] if y})
    latest = int(years[-1]) if years else 0
    units: dict[int, dict] = {}
    for q in qs:
        u = units.setdefault(q["unit"], {"unit": q["unit"], "n": 0, "w": 0.0, "years": set()})
        u["n"] += 1
        u["w"] += max(year_weight(y, latest, half_life) for y in q["years"]) if q["years"] else 1.0
        u["years"] |= q["years"]
    in_scope_w = sum(units[u]["w"] for u in scope if u in units) or 1.0
    total_w = sum(u["w"] for u in units.values()) or 1.0
    answers: dict[str, dict] = {}
    for q in qs:
        if not q["ans"] or vague_answer(q["ans"]):
            continue
        a = answers.setdefault(q["ans"], {"key": q["ans"], "text": q["ansText"], "unit": q["unit"], "years": set(), "n": 0})
        a["n"] += 1
        a["years"] |= q["years"]
    frequent = sorted((a for a in answers.values() if len(a["years"]) >= 2),
                      key=lambda a: (-len(a["years"]), -a["n"], a["text"]))
    cons = []
    for k in concepts or []:
        t = norm(re.sub(r"\(.*?\)", "", k["term"]))
        if len(t) < 4:
            continue
        hits = [q for q in qs if (" " + t) in q["text"]]
        if hits:
            cons.append({"term": k["term"], "key": t, "chapter": k["n"], "q": len(hits),
                         "years": len({y for q in hits for y in q["years"]})})
    cons.sort(key=lambda k: (-k["years"], -k["q"], k["term"]))
    unit_rows = []
    for u in sorted(units.values(), key=lambda u: (u["unit"] or 99)):
        unit_rows.append({"unit": u["unit"], "n": u["n"], "share": round(u["w"] / total_w, 4),
                          "scopeShare": round(u["w"] / in_scope_w, 4) if u["unit"] in scope else None,
                          "years": len(u["years"]), "inScope": u["unit"] in scope})
    for u in scope:  # geçmişte hiç sorulmamış kapsam ünitesi de tahminde görünsün (pay 0)
        if u not in units:
            unit_rows.append({"unit": u, "n": 0, "share": 0.0, "scopeShare": 0.0, "years": 0, "inScope": True})
    unit_rows.sort(key=lambda r: r["unit"] or 99)
    ranked = sorted((r for r in unit_rows if r["inScope"]), key=lambda r: -r["scopeShare"])
    return {
        "basedOn": {"sessions": len(sessions), "years": years, "questions": len(qs)},
        "scope": scope,
        "halfLife": half_life,
        "units": unit_rows,
        "topUnits": [r["unit"] for r in ranked[:2]],
        "frequent": [{"text": a["text"], "key": a["key"], "unit": a["unit"], "years": len(a["years"]), "n": a["n"]} for a in frequent],
        "allAnswers": sorted(answers),
        "stems": sorted({q["stem"] for q in qs}),
        "concepts": cons[:15],
    }


# ---- ölçüm --------------------------------------------------------------------------------------
def evaluate(pred: dict, real_sessions: list[dict]) -> dict:
    """Donmuş tahmin ile gerçek sınav sorularını karşılaştırır. Tüm oranlar 0-1."""
    real = dedupe(real_sessions)
    n = len(real)
    if not n:
        return {"questions": 0}
    scope = set(pred["scope"])
    in_scope = [q for q in real if q["unit"] in scope]
    unknown = [q for q in real if not q["unit"]]
    known = [q for q in real if q["unit"]]
    actual = {u: sum(1 for q in in_scope if q["unit"] == u) / (len(in_scope) or 1) for u in scope}
    predicted = {r["unit"]: r["scopeShare"] or 0.0 for r in pred["units"] if r["inScope"]}
    mae = sum(abs(predicted.get(u, 0.0) - actual[u]) for u in scope) / len(scope)
    base = sum(abs(1 / len(scope) - actual[u]) for u in scope) / len(scope)
    actual_top = sorted(scope, key=lambda u: -actual[u])[:2]
    freq_keys = {a["key"]: a for a in pred["frequent"]}
    freq_hits = [q for q in real if q["ans"] in freq_keys]
    seen_ans = set(pred.get("allAnswers") or [])
    ans_repeat = [q for q in real if q["ans"] and not vague_answer(q["ans"]) and q["ans"] in seen_ans]
    stems = set(pred.get("stems") or [])
    stem_repeat = [q for q in real if q["stem"] in stems]
    con_hits = [k for k in pred["concepts"] if any((" " + k["key"]) in q["text"] for q in real)]
    q_with_con = [q for q in real if any((" " + k["key"]) in q["text"] for k in pred["concepts"])]
    return {
        "questions": n,
        "scopeHit": round(len(in_scope) / (len(known) or 1), 4),
        "unassigned": len(unknown),
        "units": [{"unit": u, "predicted": round(predicted.get(u, 0.0), 4), "actual": round(actual[u], 4),
                   "actualN": sum(1 for q in in_scope if q["unit"] == u)} for u in sorted(scope)],
        "outOfScope": sorted({q["unit"] for q in known if q["unit"] not in scope}),
        "unitMAE": round(mae, 4),
        "uniformMAE": round(base, 4),
        "beatUniform": mae < base,
        "topUnits": {"predicted": pred["topUnits"], "actual": actual_top,
                     "overlap": len(set(pred["topUnits"]) & set(actual_top))},
        "frequentHit": {"questions": len(freq_hits), "rate": round(len(freq_hits) / n, 4),
                        "listed": len(freq_keys), "appeared": len({q["ans"] for q in freq_hits}),
                        "answers": sorted({freq_keys[q["ans"]]["text"] for q in freq_hits})},
        "answerRepeat": {"questions": len(ans_repeat), "rate": round(len(ans_repeat) / n, 4)},
        "stemRepeat": {"questions": len(stem_repeat), "rate": round(len(stem_repeat) / n, 4)},
        "conceptHit": {"listed": len(pred["concepts"]), "appeared": len(con_hits),
                       "terms": [k["term"] for k in con_hits], "questionRate": round(len(q_with_con) / n, 4)},
    }


def short_result(ev: dict) -> dict:
    """university.json'a ve siteye giden kısa özet."""
    if not ev.get("questions"):
        return {"n": 0}
    return {"n": ev["questions"], "scopeHit": ev["scopeHit"], "unitMAE": ev["unitMAE"], "uniformMAE": ev["uniformMAE"],
            "top": ev["topUnits"]["overlap"], "freq": ev["frequentHit"]["questions"],
            "ansRepeat": ev["answerRepeat"]["questions"], "con": ev["conceptHit"]["appeared"],
            "conListed": ev["conceptHit"]["listed"],
            "units": [[u["unit"], u["predicted"], u["actual"]] for u in ev["units"]]}


def pct(x) -> str:
    return f"%{round(x * 100)}"


def report_md(title: str, rows: dict[str, dict], names: dict[str, str]) -> str:
    out = [f"# {title}", ""]
    for slug, ev in rows.items():
        out.append(f"## {names.get(slug, slug)}")
        if not ev.get("questions"):
            out += ["", "Bu ders için gerçek soru yok.", ""]
            continue
        out += ["",
                f"- Soru sayısı: {ev['questions']} (ünitesi belirlenemeyen: {ev['unassigned']})",
                f"- Kapsam isabeti: {pct(ev['scopeHit'])} (kapsam dışı üniteler: {', '.join(map(str, ev['outOfScope'])) or 'yok'})",
                f"- Ünite dağılımı ortalama sapma: {round(ev['unitMAE'] * 100, 1)} puan; eşit dağılım tahmini {round(ev['uniformMAE'] * 100, 1)} puan"
                f" ({'site eşit dağılımdan iyi' if ev['beatUniform'] else 'site eşit dağılımı geçemedi'})",
                f"- En çok soru beklenen 2 ünite: tahmin {ev['topUnits']['predicted']}, gerçek {ev['topUnits']['actual']}, örtüşme {ev['topUnits']['overlap']}/2",
                f"- Sık çıkan listesinden gelen soru: {ev['frequentHit']['questions']} ({pct(ev['frequentHit']['rate'])}); listedeki {ev['frequentHit']['listed']} cevaptan {ev['frequentHit']['appeared']} tanesi çıktı",
                f"- Cevabı daha önce de doğru cevap olan soru: {ev['answerRepeat']['questions']} ({pct(ev['answerRepeat']['rate'])}); kökü aynen tekrar eden: {ev['stemRepeat']['questions']}",
                f"- İlk {ev['conceptHit']['listed']} kavramdan sorularda geçen: {ev['conceptHit']['appeared']} ({', '.join(ev['conceptHit']['terms']) or '-'})",
                "", "| Ünite | Tahmini pay | Gerçek pay | Gerçek soru |", "|---|---|---|---|"]
        out += [f"| {u['unit']} | {pct(u['predicted'])} | {pct(u['actual'])} | {u['actualN']} |" for u in ev["units"]]
        if ev["frequentHit"]["answers"]:
            out += ["", "Tutan sık çıkan cevaplar: " + "; ".join(ev["frequentHit"]["answers"])]
        out.append("")
    return "\n".join(out)


def course_names(root: Path = ROOT) -> dict[str, str]:
    data = read_json(root / "courses.json", {}) or {}
    return {s: (v.get("subject") or v.get("title") or s) if isinstance(v, dict) else s for s, v in data.items()}


def update_forecast_config(fn, root: Path = ROOT) -> None:
    """university.json "forecast" anahtarını değiştirir; diğer anahtarların sırası korunur."""
    path = root / "university.json"
    text = path.read_text(encoding="utf-8-sig")
    fc = dict(json.loads(text).get("forecast") or {})
    fn(fc)
    value = json.dumps(fc, ensure_ascii=False, indent=2).replace("\n", "\n  ")
    m = re.search(r'\n  "forecast"\s*:\s*', text)
    if m:  # yalnız bu anahtarın değeri değişir; dosyanın elle verilmiş biçimi korunur
        _, end = json.JSONDecoder().raw_decode(text, m.end())
        text = text[:m.end()] + value + text[end:]
    else:
        close = text.rstrip().rfind("}")
        text = text[:close].rstrip() + ',\n  "forecast": ' + value + "\n}\n"
    json.loads(text)
    path.write_text(text, encoding="utf-8", newline="\n")


# ---- alt komutlar -------------------------------------------------------------------------------
def git_head(root: Path) -> str:
    try:
        return subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=root, capture_output=True, text=True).stdout.strip()
    except OSError:
        return ""


def session_kind(exam: dict) -> str:
    """app.js pastKind(): dönem sonu ("exam": "final" / "-final-") ve yaz okulu ("exam": "yaz" / "-yaz-") oturumları
    tüm üniteleri kapsadığı için final sayılır, gerisi vize."""
    if exam.get("exam") in ("final", "yaz") or re.search(r"-(final|yaz)(-|$)", exam.get("exam_id") or ""):
        return "final"
    return "vize"


def kind_sessions(sessions: list[dict], kind: str) -> list[dict]:
    """app.js pastKindFor(): istenen türde oturum yoksa vizeler kullanılır."""
    own = [e for e in sessions if session_kind(e) == kind]
    return own or [e for e in sessions if session_kind(e) == "vize"]


def is_real_session(exam: dict, exam_id: str) -> bool:
    return exam.get("forecast_exam") == exam_id


def snapshot_md(snap: dict, names: dict[str, str]) -> str:
    e = snap["exam"]
    out = [f"# {e.get('name', e.get('id'))}: sınav öncesi tahmin", "",
           f"Kaydedildi: {snap['createdAt']} (commit {snap['commit'] or '-'}). Bu dosya sınavdan sonra değiştirilmez;"
           f" `py -3 scripts/exam_forecast.py compare {e.get('id')}` gerçek sorularla bunu ölçer.", ""]
    for slug, c in snap["courses"].items():
        b = c["basedOn"]
        out += [f"## {names.get(slug, slug)}", "",
                f"Kapsam: Ünite {', '.join(map(str, c['scope']))} · dayanak: {b['sessions']} oturum, {len(b['years'])} yıl, {b['questions']} farklı soru",
                f"En çok soru beklenen üniteler: {', '.join(map(str, c['topUnits']))}", "",
                "| Ünite | Kapsam içi tahmini pay | Geçmişte soru |", "|---|---|---|"]
        out += [f"| {u['unit']} | {pct(u['scopeShare'] or 0)} | {u['n']} |" for u in c["units"] if u["inScope"]]
        if c["frequent"]:
            out += ["", "Sık çıkan cevaplar (ilk 10): " + "; ".join(f"{a['text']} ({a['years']} yıl)" for a in c["frequent"][:10])]
        if c["concepts"]:
            out += ["", "Kavramlar (ilk 10): " + ", ".join(k["term"] for k in c["concepts"][:10])]
        out.append("")
    return "\n".join(out)


def cmd_snapshot(args, root: Path = ROOT) -> int:
    meta = exam_meta(args.exam, root)
    out = root / FORECASTS / f"{args.exam}.json"
    if out.exists() and not args.force:
        print(f"{out.relative_to(root)} zaten var; donmuş tahmin ezilmez (gerekirse --force).")
        return 1
    concepts = load_concepts(root)
    half_life = (university(root).get("forecast") or {}).get("halfLife")
    courses = {}
    for slug in course_slugs(root):
        scope = meta.get("scope", "final")
        sessions = kind_sessions([e for e in annotated_sessions(slug) if not is_real_session(e, args.exam)],
                                 "final" if scope == "final" else "vize")
        if not sessions:
            continue
        courses[slug] = predict(sessions, scope_units(slug, meta.get("scope", "final"), root), concepts.get(slug), half_life)
    snap = {"exam": meta, "createdAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "commit": git_head(root), "method": "app.js pastFreq (sikcikan)", "courses": courses}
    write_json(out, snap)
    out.with_suffix(".md").write_text(snapshot_md(snap, course_names(root)), encoding="utf-8", newline="\n")
    print(f"{out.relative_to(root)}: {len(courses)} ders dondu")
    return 0


QUESTION_RE = re.compile(r"^\s*(\d{1,3})\s*[.)-]\s*(.*)")
OPTION_RE = re.compile(r"^\s*([A-Ea-e])\s*[).:-]\s*(.*)")
ANSWER_RE = re.compile(r"^\s*(?:cevap|doğru cevap|yanit|yanıt)\s*[:=]\s*([A-Ea-e])\b", re.I)
UNIT_RE = re.compile(r"^\s*(?:ünite|unite)\s*[:=]\s*(\d+)", re.I)
KEY_RE = re.compile(r"(\d{1,3})\s*[-.:)]?\s*([A-Ea-e])\b")


def parse_text(text: str) -> list[dict]:
    """Düz metin soru listesi:

        1. Soru kökü (birden çok satır olabilir)
        A) şık ... E) şık
        Cevap: C            (isteğe bağlı; yoksa dosya sonundaki "Cevap anahtarı: 1-C 2-A ..." kullanılır)
        Ünite: 3            (isteğe bağlı; yoksa ünite otomatik atanır)
    """
    qs: list[dict] = []
    key: dict[int, str] = {}
    cur = None
    in_key = False
    for line in text.splitlines():
        if not line.strip():
            continue
        if re.match(r"^\s*cevap anahtar", line, re.I):
            in_key = True
            line = line.split(":", 1)[-1]
        if in_key:
            key.update({int(n): k.upper() for n, k in KEY_RE.findall(line)})
            continue
        if m := ANSWER_RE.match(line):
            if cur:
                cur["correct"] = m.group(1).upper()
            continue
        if m := UNIT_RE.match(line):
            if cur:
                cur["unit"] = int(m.group(1))
            continue
        if (m := OPTION_RE.match(line)) and cur is not None:
            cur["options"].append({"key": m.group(1).upper(), "text": m.group(2).strip()})
            continue
        if (m := QUESTION_RE.match(line)) and (cur is None or cur["options"]):
            cur = {"n": int(m.group(1)), "stem": m.group(2).strip(), "options": []}
            qs.append(cur)
            continue
        if cur is not None:
            if cur["options"]:
                cur["options"][-1]["text"] += " " + line.strip()
            else:
                cur["stem"] = (cur["stem"] + " " + line.strip()).strip()
    for q in qs:
        q.setdefault("correct", key.get(q["n"]))
    return qs


def normalize_questions(qs: list[dict]) -> list[dict]:
    out, errors = [], []
    for i, q in enumerate(qs, 1):
        opts = q.get("options") or q.get("answerOptions") or []
        correct = q.get("correct") or next((o.get("key") for o in opts if o.get("isCorrect")), None)
        keys = [o.get("key") or "ABCDE"[j] for j, o in enumerate(opts)]
        if not (q.get("stem") or q.get("question") or q.get("stemParts")):
            errors.append(f"{i}. soru: kök boş")
        if len(opts) < 2:
            errors.append(f"{i}. soru: şık yok")
        if correct not in keys:
            errors.append(f"{i}. soru: doğru cevap yok ya da şıklarda değil ({correct!r})")
        row = {"n": q.get("n") or i, "stem": q.get("stem") or q.get("question") or "",
               "options": [{"key": k, "text": str(o.get("text") or "").strip(), "isCorrect": k == correct} for k, o in zip(keys, opts)],
               "correct": correct}
        for extra in ("unit", "stemParts", "explanation"):
            if q.get(extra):
                row[extra] = q[extra]
        out.append(row)
    if errors:
        raise SystemExit("Sorular eklenmedi:\n  " + "\n  ".join(errors))
    return out


def cmd_add(args, root: Path = ROOT) -> int:
    meta = exam_meta(args.exam, root)
    if args.slug not in course_slugs(root):
        raise SystemExit(f"bilinmeyen ders: {args.slug}")
    src = Path(args.file)
    raw = src.read_text(encoding="utf-8-sig")
    try:
        data = json.loads(raw)
        qs = data.get("questions", data) if isinstance(data, dict) else data
    except ValueError:
        qs = parse_text(raw)
    qs = normalize_questions(qs)
    y = int(meta["date"][:4])
    start = y if int(meta["date"][5:7]) >= 8 else y - 1  # Ağustos ve sonrası yeni akademik yıl
    term = "guz" if "guz" in args.exam else ("yaz" if "yaz" in args.exam else "bahar")
    kind = meta.get("scope", "vize")
    group = (args.group or "").upper()
    exam_id = f"{start}{start + 1}-{term}-{kind}" + (f"-{group.lower()}" if group else "")
    path = root / "data" / args.slug / "past_exams.json"
    sessions = read_json(path, []) or []
    if any(e.get("exam_id") == exam_id for e in sessions) and not args.force:
        raise SystemExit(f"{exam_id} zaten var (yeniden yazmak için --force)")
    sessions = [e for e in sessions if e.get("exam_id") != exam_id]
    sessions.insert(0, {"exam_id": exam_id, "year": f"{start}-{start + 1}", "term": term, "group": group or None,
                        "file": args.source or src.name, "forecast_exam": args.exam,
                        "answer_key": {str(q["n"]): q["correct"] for q in qs}, "questions": qs})
    write_json(path, sessions)
    print(f"{path.relative_to(root)}: {exam_id} eklendi ({len(qs)} soru). Sonra: py -3 scripts/export_past_exams_site.py"
          f" && py -3 scripts/exam_forecast.py compare {args.exam}")
    return 0


def cmd_compare(args, root: Path = ROOT) -> int:
    snap = read_json(root / FORECASTS / f"{args.exam}.json")
    if not snap:
        raise SystemExit(f"{FORECASTS}/{args.exam}.json yok: önce sınavdan önce 'snapshot' alınmalıydı")
    rows, short = {}, {}
    for slug, pred in snap["courses"].items():
        real = [e for e in annotated_sessions(slug) if is_real_session(e, args.exam)]
        if not real:
            continue
        rows[slug] = evaluate(pred, real)
        short[slug] = short_result(rows[slug])
    if not rows:
        print(f"{args.exam} için gerçek soru eklenmemiş (add komutu).")
        return 1
    base = root / FORECASTS / f"{args.exam}-sonuc"
    write_json(base.with_suffix(".json"), {"exam": snap["exam"], "snapshot": snap["createdAt"],
                                           "comparedAt": dt.date.today().isoformat(), "courses": rows})
    title = f"{snap['exam'].get('name', args.exam)}: tahmin karnesi"
    base.with_suffix(".md").write_text(report_md(title, rows, course_names(root)), encoding="utf-8", newline="\n")

    def put(fc):
        fc.setdefault("results", {})[args.exam] = {"name": snap["exam"].get("name", args.exam), "courses": short}
    update_forecast_config(put, root)
    print(base.with_suffix(".md").read_text(encoding="utf-8"))
    return 0


def backtest(root: Path = ROOT, half_lives=HALF_LIVES) -> dict:
    """Her yıl Y için yalnız Y'den önceki yıllarla tahmin et, Y'nin sorularıyla ölç (en az 2 önceki yıl)."""
    concepts = load_concepts(root)
    out = {}
    for slug in course_slugs(root):
        # eklenen gerçek sınavlar da yeni bir hedef yıl olur; finaller vize kapsamıyla ölçülmez
        sessions = [e for e in annotated_sessions(slug) if session_kind(e) == "vize"]
        scope = scope_units(slug, "vize", root)
        years = sorted({year_of(e) for e in sessions if year_of(e)})
        per = {}
        for hl in half_lives:
            evs = []
            for y in years[2:]:
                hist = [e for e in sessions if year_of(e) and year_of(e) < y]
                target = [e for e in sessions if year_of(e) == y]
                ev = evaluate(predict(hist, scope, concepts.get(slug), hl), target)
                evs.append({"year": y, **{k: ev[k] for k in ("questions", "scopeHit", "unitMAE", "uniformMAE")},
                            "frequent": ev["frequentHit"]["rate"], "answerRepeat": ev["answerRepeat"]["rate"],
                            "concepts": ev["conceptHit"]["appeared"]})
            avg = lambda k: round(sum(e[k] for e in evs) / (len(evs) or 1), 4)  # noqa: E731
            per[str(hl)] = {"years": evs, "unitMAE": avg("unitMAE"), "uniformMAE": avg("uniformMAE"),
                            "frequent": avg("frequent"), "answerRepeat": avg("answerRepeat"), "scopeHit": avg("scopeHit")}
        out[slug] = per
    return out


MIN_GAIN = 0.005  # ders başına ortalama ünite sapmasında en az 0,5 puan iyileşme


def pick_half_life(score: dict[str, float], courses: int) -> str:
    """Toplam sapması en düşük yarı ömür; ağırlıksıza göre kazanç MIN_GAIN'in altındaysa "None"."""
    best = min(score, key=lambda k: (round(score[k], 4), k != "None"))
    base = score.get("None", score[best])
    return best if (base - score[best]) / max(1, courses) >= MIN_GAIN else "None"


def cmd_backtest(args, root: Path = ROOT) -> int:
    res = backtest(root)
    names = course_names(root)
    score = {str(hl): 0.0 for hl in HALF_LIVES}
    lines = ["# Geriye dönük test (vize, önceki yıllardan tahmin)", ""]
    for slug, per in res.items():
        lines += [f"## {names.get(slug, slug)}", "", "| Yarı ömür | Ünite sapması | Eşit dağılım | Sık çıkandan soru | Cevap tekrarı | Kapsam isabeti |", "|---|---|---|---|---|---|"]
        for hl, r in per.items():
            score[hl] += r["unitMAE"]
            label = "yok (her yıl eşit)" if hl == "None" else f"{hl} yıl"
            lines.append(f"| {label} | {round(r['unitMAE'] * 100, 1)} | {round(r['uniformMAE'] * 100, 1)} | {pct(r['frequent'])} | {pct(r['answerRepeat'])} | {pct(r['scopeHit'])} |")
        lines.append("")
    best = pick_half_life(score, len(res))
    lines.append(f"Seçilen: {'ağırlıksız (her yıl eşit)' if best == 'None' else best + ' yıl yarı ömür'}. Yıl ağırlığı ancak"
                 f" ders başına ortalama sapmayı en az {MIN_GAIN * 100:g} puan düşürürse seçilir; daha küçük fark gürültüdür.")
    text = "\n".join(lines)
    write_json(root / FORECASTS / "backtest.json", {"date": dt.date.today().isoformat(), "best": best, "courses": res})
    (root / FORECASTS / "backtest.md").write_text(text + "\n", encoding="utf-8", newline="\n")
    print(text)
    if args.write:
        update_forecast_config(lambda fc: fc.__setitem__("halfLife", None if best == "None" else float(best)), root)
        print(f"university.json forecast.halfLife = {best}")
    return 0


# ---- altın sınav --------------------------------------------------------------------------------
GOLDEN_SIZE = 20
GOLDEN_HALF_LIFE = 2  # yıl; yalnız bu listenin sırasını etkiler (forecast.halfLife'tan bağımsız)


def golden_rows(sessions: list[dict]) -> list[dict]:
    """Tekilleştirilmiş soru satırları (kök + doğru cevap). Metin cevabı olmayan (görsel, iptal) soru girmez.
    `id` sorunun en son sorulduğu kitapçıktaki site kimliğidir (app.js pastToQuiz `p:<slug>:<sınav>:<n>`)."""
    rows: dict[str, dict] = {}
    for exam in sorted(sessions, key=lambda e: (year_of(e), e.get("exam_id") or "")):
        y = year_of(exam)
        for i, q in enumerate(exam.get("questions") or []):
            ans = norm(correct_text(q))
            if not y or not ans:
                continue
            key = stem_key(q) + "|" + ans
            r = rows.setdefault(key, {"key": key, "ans": "" if vague_answer(ans) else ans, "years": set(), "asked": 0})
            r["years"].add(y)
            r["asked"] += 1
            r["unit"] = int(q.get("unit") or 0)
            if r.get("at") != y:  # aynı yılın ilk kitapçığı (A grubu)
                r["at"], r["ref"] = y, (exam.get("exam_id"), q.get("n") or i + 1)
    return list(rows.values())


def golden_pick(sessions: list[dict], size: int = GOLDEN_SIZE, half_life=GOLDEN_HALF_LIFE) -> list[dict]:
    """Puan = sorunun sorulduğu yıllar + cevabının doğru cevap olduğu yıllar (yakın yıl ağır basar).
    Sorular ünitelere geçmişteki paylarıyla bölünür; aynı cevap listede bir kez geçer."""
    rows = golden_rows(sessions)
    if not rows:
        return []
    latest = max(int(y) for r in rows for y in r["years"])
    by_answer: dict[str, set] = {}
    for r in rows:
        if r["ans"]:
            by_answer.setdefault(r["ans"], set()).update(r["years"])
    total = lambda years: sum(year_weight(y, latest, half_life) for y in years)  # noqa: E731
    rows.sort(key=lambda r: (-(total(r["years"]) + total(by_answer.get(r["ans"], ()))), r["key"]))
    weight: dict[int, float] = {}
    for r in rows:
        weight[r["unit"]] = weight.get(r["unit"], 0.0) + max(year_weight(y, latest, half_life) for y in r["years"])
    seen, units = set(), {}
    for r in rows:
        if r["ans"] and r["ans"] in seen:
            continue
        seen.add(r["ans"])
        units.setdefault(r["unit"], []).append(r)
    take = {u: 0 for u in units}
    for _ in range(min(size, sum(map(len, units.values())))):  # Sainte-Laguë bölüştürme
        u = max((u for u in units if take[u] < len(units[u])), key=lambda u: (weight[u] / (take[u] + 0.5), -u))
        take[u] += 1
    return [r for u in sorted(units) for r in units[u][:take[u]]]


def golden_backtest(sessions: list[dict], size: int = GOLDEN_SIZE) -> dict:
    """Her final yılını gizle, yalnız önceki yıllardan seç: o yılın sorularının kaçı listede (aynı soru ya da
    aynı cevap) karşılanıyor? `random` aynı havuzdan rastgele seçimin tam beklenen değeridir."""
    tests = []
    for y in sorted({year_of(e) for e in sessions if year_of(e)}):
        past = [e for e in sessions if year_of(e) and year_of(e) < y]
        pool = golden_rows(past)
        if len(pool) <= size:  # seçim yapılacak kadar soru yok
            continue
        target = golden_rows([e for e in sessions if year_of(e) == y])
        same = lambda r, t: r["key"] == t["key"] or (r["ans"] and r["ans"] == t["ans"])  # noqa: E731
        pick = golden_pick(past, size)
        hit = sum(any(same(r, t) for r in pick) for t in target)
        miss = lambda m: math.comb(len(pool) - m, size) / math.comb(len(pool), size)  # noqa: E731
        rnd = sum(1 - miss(sum(1 for r in pool if same(r, t))) for t in target)
        tests.append({"year": y, "questions": len(target), "hit": hit, "random": round(rnd, 1)})
    return {"tests": tests, "hit": sum(t["hit"] for t in tests), "random": round(sum(t["random"] for t in tests), 1)}


def medal_backtest(sessions: list[dict]) -> dict:
    """Altın/gümüş/bronz cevap: doğru cevap olduğu yıl sayısı 3+, 2, 1 (app.js MEDALS ile aynı eşikler).
    Her yılı gizle: önceki yılların cevaplarından kaçı o yıl yine doğru cevaptı? {rozet: [tekrar, cevap]}."""
    out = {"altin": [0, 0], "gumus": [0, 0], "bronz": [0, 0]}
    years = sorted({year_of(e) for e in sessions if year_of(e)})
    for y in years[2:]:  # altın için önce en az iki yıl geçmiş gerekir
        now = {r["ans"] for r in golden_rows([e for e in sessions if year_of(e) == y]) if r["ans"]}
        seen: dict[str, set] = {}
        for r in golden_rows([e for e in sessions if year_of(e) and year_of(e) < y]):
            if r["ans"]:
                seen.setdefault(r["ans"], set()).update(r["years"])
        for ans, ys in seen.items():
            c = out["altin" if len(ys) >= 3 else "gumus" if len(ys) == 2 else "bronz"]
            c[0] += ans in now
            c[1] += 1
    return out


def golden(root: Path = ROOT) -> dict:
    courses = {}
    for slug in course_slugs(root):
        every = annotated_sessions(slug)
        sessions = [e for e in every if session_kind(e) == "final"]
        years = sorted({year_of(e) for e in sessions if year_of(e)})
        pick = golden_pick(sessions)
        if len(pick) < GOLDEN_SIZE:
            continue
        courses[slug] = {
            "years": years, "sessions": len(sessions),
            "questions": [{"id": f"p:{slug}:{r['ref'][0]}:{r['ref'][1]}", "unit": r["unit"],
                           "years": sorted(r["years"]), "asked": r["asked"]} for r in pick],
            "backtest": golden_backtest(sessions), "medals": medal_backtest(every)}
    return {"size": GOLDEN_SIZE, "halfLife": GOLDEN_HALF_LIFE, "courses": courses}


def cmd_golden(args, root: Path = ROOT) -> int:
    res = golden(root)
    names = course_names(root)
    for slug, c in res["courses"].items():
        b = c["backtest"]
        print(f"{names.get(slug, slug)}: altın {b['hit']}, rastgele {b['random']}"
              f" -> {'yayımlanır' if b['hit'] > b['random'] else 'YAYIMLANMAZ'}")
        for t in b["tests"]:
            print(f"  {t['year']}: {t['questions']} sorudan altın {t['hit']}, rastgele {t['random']}")
        print("  rozet, ertesi yıl yine doğru cevap: " + ", ".join(f"{k} {h}/{n}" for k, (h, n) in c["medals"].items()))
    if args.write:
        write_json(root / FORECASTS / "golden.json", res)
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("snapshot"); p.add_argument("exam"); p.add_argument("--force", action="store_true")
    p = sub.add_parser("add"); p.add_argument("slug"); p.add_argument("file"); p.add_argument("--exam", required=True)
    p.add_argument("--group"); p.add_argument("--source"); p.add_argument("--force", action="store_true")
    p = sub.add_parser("compare"); p.add_argument("exam")
    p = sub.add_parser("backtest"); p.add_argument("--write", action="store_true")
    p = sub.add_parser("golden"); p.add_argument("--write", action="store_true")
    args = ap.parse_args(argv)
    return {"snapshot": cmd_snapshot, "add": cmd_add, "compare": cmd_compare, "backtest": cmd_backtest,
            "golden": cmd_golden}[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
