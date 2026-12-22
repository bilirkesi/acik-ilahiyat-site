"""Altın Sınav (#/altin), rozetler (#/madalya), Eminlik Terazisi (#/terazi), Ters Sınav (#/ters),
Şık Otopsisi (#/otopsi), İkizler Ringi (#/ikizler), kendi kancan, Tarih Kancası (#/tarih),
Hafıza Evi Turu (#/tur), Silinen Sayfa (#/silinen), Kök Ailesi (#/kok), Önce Yanıl (#/once),
Nuri Hoca'ya Anlat (#/anlat), Ezan Arası (#/ezan) ve Yürüyüş Sınavı (#/yuruyus) kuralları.

Altın Sınav'ın seçim kuralı test_exam_forecast.py'dedir; burada yayımlanan liste ve tarayıcı tarafı sınanır.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from app_template import app_source

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "generator" / "scripts"))
import build  # noqa: E402
import content_check  # noqa: E402

APP = app_source()
GOLDEN = ROOT / "data" / "forecasts" / "golden.json"


def block(start: str, end: str) -> str:
    i = APP.index(start)
    return APP[i:APP.index(end, i)]


def run_node(js: str):
    out = subprocess.run(["node", "-"], input=js, capture_output=True, text=True, encoding="utf-8")
    if out.returncode:
        raise AssertionError(out.stderr)
    return json.loads(out.stdout)


class TestGoldenExport(unittest.TestCase):
    def test_only_courses_that_beat_random_are_published(self) -> None:
        row = {"id": "p:a:x:1", "unit": 1, "years": ["2024", "2025"], "asked": 3}
        course = lambda hit, rnd: {"years": ["2024", "2025"], "sessions": 4, "questions": [row],  # noqa: E731
                                   "backtest": {"hit": hit, "random": rnd, "tests": [{"year": "2025"}]}}
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "data" / "forecasts"
            folder.mkdir(parents=True)
            (folder / "golden.json").write_text(json.dumps(
                {"courses": {"iyi": course(9, 5.5), "esit": course(5, 5), "kotu": course(3, 5.5)}}), encoding="utf-8")
            out = build.golden_exam(tmp)
            self.assertEqual(list(out), ["iyi"])
            self.assertEqual(out["iyi"]["q"], [["p:a:x:1", 2, 3]])
            self.assertEqual(build.forecast_snapshots(tmp), {})  # donmuş tahmin kartı sanılmaz
        self.assertEqual(build.golden_exam("yok-klasor"), {})

    def test_medals_ship_only_when_gold_returns_more_often_than_bronze(self) -> None:
        def course(gold: list) -> dict:
            return {"years": ["2025"], "sessions": 1, "questions": [], "medals": {"altin": gold, "gumus": [1, 5], "bronz": [2, 10]},
                    "backtest": {"hit": 9, "random": 5, "tests": [{"year": "2025"}]}}
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "data" / "forecasts"
            folder.mkdir(parents=True)
            (folder / "golden.json").write_text(json.dumps(
                {"courses": {"iyi": course([3, 6]), "esit": course([1, 5]), "bos": course([0, 0])}}), encoding="utf-8")
            out = build.golden_exam(tmp)
        self.assertEqual([s for s, c in out.items() if "medals" in c], ["iyi"])

    def test_medal_thresholds_match_the_backtest(self) -> None:
        view = block("  const MEDALS = [", "  const MEDAL_N")
        self.assertEqual(re.findall(r'k: "(\w+)".*?min: (\d)', view), [("altin", "3"), ("gumus", "2"), ("bronz", "1")])
        self.assertIn("sınavda çıkacakların listesi değildir", block("  function viewMedals(", "  function bindMedals("))

    def test_copy_does_not_promise_exam_questions(self) -> None:
        view = block("  function viewGolden(", "  function goldenResultHtml(")
        self.assertIn("sınavda çıkacak sorular değildir", view)
        self.assertIn("rastgele 20 soru", view)


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestConfidence(unittest.TestCase):
    """recordAnswer: üç düzeyli güven ve emin olunan yanlışın ertesi gün başa gelmesi."""

    def run_steps(self, steps: list) -> dict:
        js = "\n".join([
            "const DAY_MS = 86400000; let clock = 0; Date.now = () => clock;",
            "const study = { cards: {}, days: {}, log: [], calib: { s: [0, 0], g: [0, 0] } };",  # u'suz eski kayıt
            "const saveStudy = () => {}, afterActivity = () => {}, isActive = () => true;",
            "const questionBank = () => new Map([['a', {}], ['b', {}]]); const UNREVIEWABLE = new Set();",
            block("  const CONF_LEVELS = [", "  const signed ="),
            block("  const dayKey = (t)", "  const todayKey"),
            block("  function dayRec(key)", "  const isActive"),
            block("  const FSRS_W = [", "  const fmtInterval"),
            block("  let pendingConf = null;", "  function recordRead("),
            block("  const dueOrder =", "  const courseOfId"),
            "const at = (d, h) => new Date(2026, 11, d, h).getTime(); const seen = [];",
            f"for (const [d, h, id, ok, v] of {json.dumps(steps)}) {{ clock = at(d, h);",
            "  pendingConf = v === null ? null : { id, v }; recordAnswer(id, ok, null, 'exam');",
            "  const c = study.cards[id]; seen.push({ sd: !!c.sd, due: dayKey(c.due), cf: c.cf }); }",
            "const order = Object.entries(study.cards).sort(dueOrder).map(([id]) => id);",
            "process.stdout.write(JSON.stringify({ seen, order, calib: study.calib }));",
        ])
        return run_node(js)

    def test_sure_mistake_returns_next_day_even_if_fixed_today(self) -> None:
        r = self.run_steps([[1, 9, "b", False, 0], [2, 10, "a", False, 1], [2, 11, "a", True, 1], [3, 9, "a", True, None]])
        self.assertTrue(r["seen"][1]["sd"])
        self.assertEqual((r["seen"][2]["sd"], r["seen"][2]["due"]), (True, "2026-12-03"))
        self.assertFalse(r["seen"][3]["sd"])  # sonraki gün doğru cevap işareti siler

    def test_sure_mistakes_come_before_older_cards(self) -> None:
        r = self.run_steps([[1, 9, "b", False, 0], [2, 10, "a", False, 1]])
        self.assertEqual(r["order"], ["a", "b"])

    def test_three_levels_are_counted_separately(self) -> None:
        r = self.run_steps([[1, 9, "a", True, 1], [1, 9, "b", False, 0.5], [2, 9, "a", True, 0]])
        self.assertEqual(r["calib"], {"s": [1, 1], "g": [1, 1], "u": [1, 0]})

    def test_honest_choice_pays_best(self) -> None:
        levels = run_node(block("  const CONF_LEVELS = [", "  const confLevel")
                          + "\nprocess.stdout.write(JSON.stringify(CONF_LEVELS));")

        def best(p: float) -> str:
            return max(levels, key=lambda x: p * x["ok"] + (1 - p) * x["no"])["k"]
        self.assertEqual([best(p) for p in (0.2, 0.5, 0.6, 0.72, 0.78, 0.85, 1)], ["g", "g", "g", "u", "u", "s", "s"])


@unittest.skipUnless(shutil.which("node"), "node yok")
class PoolCase(unittest.TestCase):
    def run_pool(self, questions: list) -> dict:
        bank = [[f"p:x:s:{i}", {"slug": "x", "unit": u, "href": "#", "q": {
            "type": "multiple_choice", "question": stem,
            "answerOptions": [{"text": right, "isCorrect": True}] + [{"text": w} for w in wrong]}}]
            for i, (u, stem, right, wrong) in enumerate(questions)]
        fold = re.search(r"^  const CG_FOLD = .*?;$", APP, re.M | re.S).group(0)
        js = "\n".join([
            fold, "const TR_FOLD = CG_FOLD; const stemHtml = (q) => q.question; const shuffle = (a) => a;",
            re.search(r"^  const norm = \(s\) => String.*$", APP, re.M).group(0),
            block("  const correctText =", "  // Tek başına"), re.search(r"^  const vagueAnswer = .*$", APP, re.M).group(0),
            f"const bank = new Map({json.dumps(bank)}); const questionBank = () => bank;",
            block("  const REV_N = 10", "  function countGame("), "const recordAnswer = () => {};",
            block("  const AUT_N = 5", "  function gamePage("), block("  function autopsySteps(", "  const viewAutopsy"),
            block("  const TWIN_PAIRS = 5", "  const viewTwins"),
            "const l = revPool('x'); process.stdout.write(JSON.stringify({ ids: l.map((q) => +q.id.split(':')[3]),"
            " opts: l.map((t) => { const o = revOptions(l, t); return o && o.filter((x) => x !== t).map((x) => +x.id.split(':')[3]); }),"
            " aut: autopsySteps('x').map((s) => [s.stem, s.opts[s.right], !!s.done]), twins: twinPairs('x').map((p) => p.names),"
            " duel: twinSteps('x').map((s) => [s.stem, s.opts[s.right]]).sort() }));",
        ])
        return run_node(js)


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestReverseExam(PoolCase):
    def test_ambiguous_questions_are_left_out(self) -> None:
        r = self.run_pool([
            (1, "Mu'tezile mezhebinin kurucusu aşağıdakilerden hangisidir?", "Vâsıl b. Atâ", []),
            (1, "Aşağıdakilerden hangisi Mu'tezile'nin beş esasından biri değildir?", "İmâmet", []),
            (1, "Mezheplerle ilgili aşağıdaki ifadelerden hangisi yanlıştır?", "Tefrika birliktir", []),
            (1, "Kelâm ilminin doğuşunda aşağıdakilerden hangileri etkilidir?", "I ve II", []),
            (1, "I. Hulûl II. Takiyye öncüllerinden hangisi Şîa ile ilgilidir?", "Takiyye", []),
        ])
        self.assertEqual(r["ids"], [0])

    def test_loose_stem_is_a_distractor_only_when_its_options_rule_the_answer_out(self) -> None:
        base = [(1, f"{x} kavramının ders kitabındaki tam karşılığı nedir, belirtiniz?", a, []) for x, a in
                (("Birinci", "Hulûl"), ("İkinci", "Takiyye"), ("Üçüncü", "Tefrika"), ("Dördüncü", "Rec'at"))]
        loose = "Aşağıdakilerden hangisi Şîa'nın temel inançlarından biridir?"
        r = self.run_pool(base + [(1, loose, "İmâmet", ["Kıyas"])])
        self.assertNotIn(4, r["opts"][0])
        r = self.run_pool(base + [(1, loose, "İmâmet", ["Hulûl"])])
        self.assertEqual(r["opts"][0][0], 4)  # cevabı kendi yanlış şıkkı: en güçlü çeldirici


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestAutopsyAndTwins(PoolCase):
    A = "Osmanlı Devleti'nin ilk anayasası olan 1876 tarihli belge hangisidir?"
    B = "1839 yılında Gülhane'de okunan ve ıslahat programı sayılan belge hangisidir?"
    C = "1808 yılında ayanlarla merkez arasında imzalanan belge hangisidir?"
    OPTS = ["Kanun-i Esasi", "Tanzimat Fermanı", "Sened-i İttifak"]

    def rows(self, loose_c: bool = False) -> list:
        k, t, s = self.OPTS
        c = "Aşağıdakilerden hangisi ayanlarla ilgili belgelerden biridir?" if loose_c else self.C
        return [(1, self.A, k, [t, s, "Lozan"]), (1, self.B, t, ["Mudanya"]), (1, c, s, ["Mudanya"])]

    def test_autopsy_asks_the_question_each_wrong_option_answers(self) -> None:
        steps = self.run_pool(self.rows())["aut"]
        self.assertEqual(steps[0], [self.A, "Kanun-i Esasi", True])  # yalnız gerçek soru karta işlenir
        self.assertEqual(sorted(steps[1:]), sorted([[self.B, "Tanzimat Fermanı", False], [self.C, "Sened-i İttifak", False]]))

    def test_autopsy_drops_a_link_that_could_have_two_right_options(self) -> None:
        self.assertEqual(self.run_pool(self.rows(loose_c=True))["aut"], [])  # tek bağ kalır, AUT_MIN altında

    def test_twins_must_be_wrong_options_of_each_other(self) -> None:
        self.assertEqual(self.run_pool(self.rows())["twins"], [])  # tek yönlü çeldirici ikiz değildir
        k, t, _ = self.OPTS
        r = self.run_pool([(1, self.A, k, [t]), (1, self.B, t, [k])])
        self.assertEqual(r["twins"], [[k, t]])
        self.assertEqual(r["duel"], sorted([[self.A, k], [self.B, t]]))


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestOwnHooks(unittest.TestCase):
    def run_hooks(self, body: str):
        fold = re.search(r"^  const CG_FOLD = .*?;$", APP, re.M | re.S).group(0)
        return run_node("\n".join([
            fold, "const TR_FOLD = CG_FOLD; const study = {}; const saveStudy = () => {};",
            "const esc = (s) => String(s).replace(/</g, '&lt;');",
            re.search(r"^  const norm = \(s\) => String.*$", APP, re.M).group(0),
            block("  const HOOK_MAX = 200;", "  const hookInner ="),
            f"process.stdout.write(JSON.stringify((() => {{ {body} }})()));"]))

    def test_a_hook_that_contains_the_answer_waits_for_the_answer(self) -> None:
        r = self.run_hooks("""saveHook("a", "Maske takan TAKİYYE'ci"); saveHook("b", "Kırmızı <b>fener"); saveHook("c", "كتاب gibi");
            return [hookHint("a", ["Takiyye"]), hookHint("b", ["Takiyye"]), hookHint("c", ["كتاب"]), hookHint("yok", ["x"])];""")
        self.assertIn("cevaptan sonra", r[0])
        self.assertNotIn("Maske", r[0])
        self.assertIn("Kırmızı &lt;b>fener", r[1])
        self.assertIn("cevaptan sonra", r[2])  # Arap harfli cevapta norm() boş kalır
        self.assertEqual(r[3], "")

    def test_delete_leaves_a_tombstone_and_text_is_capped(self) -> None:
        r = self.run_hooks("""saveHook("a", "x".repeat(500)); const n = study.hooks.a.t.length; saveHook("a", "  "); saveHook("hiç", "");
            return [n, study.hooks.a.t, Object.keys(study.hooks)];""")
        self.assertEqual(r, [200, "", ["a"]])

    def test_merge_keeps_the_newer_version(self) -> None:
        merge = block("    const hooks = study.hooks || (study.hooks = {});", "    // Kelime destesi: aynı kelime iki")
        r = run_node("const study = { hooks: { a: { t: '', u: 5 }, b: { t: 'eski', u: 1 } } };"
                     "const b = { hooks: { a: { t: 'silinen', u: 4 }, b: { t: 'yeni', u: 2 }, c: { t: 'c', u: 1 } } };"
                     + merge + "process.stdout.write(JSON.stringify(study.hooks));")
        self.assertEqual({k: v["t"] for k, v in r.items()}, {"a": "", "b": "yeni", "c": "c"})

    def test_typing_a_hook_does_not_rate_the_card(self) -> None:
        self.assertIn('if (e.target.closest(".hook-box")) e.stopPropagation();', APP)


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestTimeline(unittest.TestCase):
    def run_tl(self, expr: str):
        src = (ROOT / "site" / "interactive.js").read_text(encoding="utf-8")
        return run_node("\n".join([
            "globalThis.window = {};", src, "const INTERACTIVE = () => window.INTERACTIVE; const hashStr = (s) => s;",
            "const shuffle = (a) => a.sort(() => Math.random() - 0.5);",
            "const bySlug = { 'ataturk-ilkeleri-1': { chapters: Array.from({ length: 8 }, (_, i) => ({ title: 'B' + (i + 1) })) } };",
            block('  const TL_SLUG = "ataturk-ilkeleri-1"', "  // Olay → çizgi roman paneli"), block("  const TL_SCENES = {", "  function tlScene("),
            f"process.stdout.write(JSON.stringify({expr}));"]))

    def test_every_event_is_dated_and_units_are_in_order(self) -> None:
        rows = self.run_tl("[tlEvents().map((x) => [x.n, tlYear(x.year), x.id]), INTERACTIVE()[TL_SLUG].chapters]")
        events, chapters = rows
        self.assertEqual(len(events), sum(len(c.get("timeline") or []) for c in chapters.values()))
        self.assertEqual(len({e[2] for e in events}), len(events))
        for n in range(1, 9):
            years = [y for u, y, _ in events if u == n]
            self.assertEqual(years, sorted(years), n)

    def test_mixed_round_never_asks_two_events_of_one_year(self) -> None:
        for years in self.run_tl("Array.from({ length: 40 }, () => tlRound(0).map((x) => tlYear(x.year)))"):
            self.assertEqual(years, sorted(set(years)))
            self.assertEqual(len(years), 6)

    def test_scenes_point_to_existing_events_and_panels(self) -> None:
        scenes, unit = self.run_tl("[TL_SCENES, Object.fromEntries(tlEvents().map((x) => [x.name, x.n]))]")
        comic = json.loads((ROOT / "data" / "ataturk-ilkeleri-1" / "cizgi.json").read_text(encoding="utf-8-sig"))
        panels = {(u["unite"], f"s{s['id']}p{i}") for u in comic["uniteler"] for s in u["seritler"]
                  for i in range(1, len(s["paneller"]) + 1)}
        for name, p in scenes.items():
            self.assertIn((unit.get(name), p), panels, name)


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestMemoryTour(unittest.TestCase):
    def test_every_room_of_every_comic_is_walked_in_panel_order(self) -> None:
        for path in sorted((ROOT / "data").glob("*/cizgi.json")):
            for u in json.loads(path.read_text(encoding="utf-8-sig"))["uniteler"]:
                want = [f"s{s['id']}p{i}" for s in u["seritler"] for i in range(1, len(s["paneller"]) + 1)]
                got = run_node(block("  function tourStops(", "  const roomName") + f"const u = {json.dumps(u)};"
                               "process.stdout.write(JSON.stringify([tourStops(u, 0).map((x) => x.at),"
                               " u.seritler.flatMap((s) => tourStops(u, +s.id).map((x) => x.at))]));")
                self.assertEqual(got, [want, want], (path.parent.name, u["unite"]))

    def test_hook_and_balloons_stay_closed_until_the_learner_answers(self) -> None:
        stop = block("      const stop = () => {", "      const finish = () => {")
        before, after = stop.split('root.querySelector("#tur-show").onclick')
        for closed in ("kanca", "czBalsHtml"):
            self.assertNotIn(closed, before)
            self.assertIn(closed, after)


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestErasedPage(unittest.TestCase):
    def run_erase(self, body: str):
        fold = re.search(r"^  const CG_FOLD = .*?;$", APP, re.M | re.S).group(0)
        return run_node("\n".join([
            "globalThis.window = {};", (ROOT / "site" / "interactive.js").read_text(encoding="utf-8"),
            fold, "const TR_FOLD = CG_FOLD; const INTERACTIVE = () => window.INTERACTIVE;",
            "const shuffle = (a) => a.sort(() => Math.random() - 0.5);",
            re.search(r"^  const norm = \(s\) => String.*$", APP, re.M).group(0),
            block("  const ERASE_SHARE = [", "  function erasePick("),
            f"process.stdout.write(JSON.stringify((() => {{ {body} }})()));"]))

    def test_every_chapter_has_a_text_and_splitting_loses_nothing(self) -> None:
        slugs = {s: len(json.loads((ROOT / "data" / s / "study_plan.json").read_text(encoding="utf-8-sig"))["chapters"])
                 for s in ("ataturk-ilkeleri-1", "islam-mezhepleri-tarihi", "turk-dili-1", "osmanlica-1")}
        rows = self.run_erase(f"""const out = []; for (const [s, k] of Object.entries({json.dumps(slugs)})) for (let n = 1; n <= k; n++)
            out.push([s, n, eraseText(s, n).map((x) => [x.d, eraseWords(x.d).map((w) => w.join("")).join(" "), eraseOrder(eraseWords(x.d)).length, eraseWords(x.d).filter((w) => w[1]).length])]);
            return out;""")
        for slug, n, items in rows:
            self.assertGreaterEqual(len(items), 4, (slug, n))
            for text, joined, erased, words in items:
                self.assertEqual(joined, " ".join(text.split()))
                self.assertEqual(erased, words)  # son turda her kelime silinir

    def test_long_words_go_first_and_the_last_round_erases_all(self) -> None:
        share, words = self.run_erase("""const w = eraseWords("Tımar ve iltizam ile vergi: %40'ına el konuldu."); return [ERASE_SHARE, eraseOrder(w).map((i) => w[i][1])];""")
        self.assertEqual(share, sorted(share))
        self.assertEqual((len(share), share[0], share[-1]), (5, 0, 1))
        self.assertEqual(set(words[-3:]), {"ve", "ile", "el"})

    def test_check_ignores_suffixes_and_reads_arabic_script(self) -> None:
        r = self.run_erase("""const hit = (d, m) => eraseCheck(d, m).filter((w) => w.key && w.hit).map((w) => w.w);
            return [hit("1839'da Gülhane'de okundu.", "gülhane 1839 okundu"), hit("Sağır kef (كاف) ile", "كاف"), hit("Meclis açıldı", ""), hit("Meclis ve ordu", "ve")];""")
        self.assertEqual(r, [["1839'da", "Gülhane'de", "okundu"], ["كاف"], [], []])


class TestRootFamilies(unittest.TestCase):
    D = json.loads((ROOT / "data" / "osmanlica-1" / "kokler.json").read_text(encoding="utf-8"))

    def test_spelling_follows_root_and_pattern(self) -> None:
        self.assertEqual(content_check.semantic_kokler("x", self.D, 8), [])
        bad = json.loads(json.dumps(self.D))
        bad["aileler"][0]["uyeler"][1]["ar"] = "كتاب"
        bad["aileler"][1]["uyeler"][0]["kalip"] = "yok"
        self.assertEqual(len(content_check.semantic_kokler("x", bad, 8)), 2)

    def test_words_and_patterns_come_from_the_course(self) -> None:
        """Kelime uydurulmaz: her kelime ders notunda ya da 8. ünite çizgi romanında geçer."""
        fold = lambda s: re.sub(r"[^a-zçğıöşü]", "", s.lower().replace("â", "a").replace("î", "i").replace("û", "u"))  # noqa: E731
        d = ROOT / "data" / "osmanlica-1"
        # data.js'in tamamına bakılmaz: kök listesi de oradadır, test kendini doğrulardı.
        course = run_node("globalThis.window = {};" + (ROOT / "site" / "data.js").read_text(encoding="utf-8")
                          + ";process.stdout.write(JSON.stringify(window.COURSES.find((c) => c.slug === 'osmanlica-1').chapters));")
        text = json.dumps(course, ensure_ascii=False) + (d / "cizgi.json").read_text(encoding="utf-8-sig")
        words = {fold(w) for w in re.split(r"[\s\"\\(),.;:/→·*“”]+", text)}
        for a in self.D["aileler"]:
            for u in a["uyeler"]:
                self.assertIn(fold(u["tr"]), words, u["tr"])

    def test_shared_spellings_are_not_spoken(self) -> None:
        """Dokununca seslendirme yazıma tek okunuş bağlar; mükrim ve mükrem aynı yazılır."""
        code = block("  const ROOT_FAMS = ", "  const PRE_N = 3")
        self.assertIn("plain: true", code)
        self.assertIsNone(re.search(r"\btxt\(", code))
        self.assertIn("const say = o.plain ? txtPlain : txt;", block("  function runSteps(", "  function autopsySteps("))

    def test_every_step_has_one_right_answer(self) -> None:
        rounds = run_node("\n".join([
            "const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };",
            f"const COURSES = [{{ slug: 'osmanlica-1', kokler: {json.dumps(self.D)} }}]; const esc = String, txtPlain = String;",
            block("  const ROOT_FAMS = ", "  function viewRoots("),
            "process.stdout.write(JSON.stringify(Array.from({ length: 200 }, () => rootSteps(COURSES[0].kokler))));"]))
        by = {f"{u['tr']} {u['ar']}": u["kalip"] for a in self.D["aileler"] for u in a["uyeler"]}
        for steps in rounds:
            self.assertEqual(len(steps), 12)
            for s in steps:
                self.assertEqual(len(set(s["opts"])), len(s["opts"]))
                self.assertGreaterEqual(len(s["opts"]), 3)
                answer = s["opts"][s["right"]]
                if s["kicker"].startswith("Kelimeyi"):
                    self.assertIn(f" {by[answer]} ", s["stem"])
                else:
                    self.assertEqual(by[s["stem"].split(": ")[0]], answer.split(" ")[0])


class TestPreGuess(unittest.TestCase):
    CODE = block("  const PRE_N = 3", "  function preEndHtml(")

    def test_guesses_do_not_touch_cards_or_reveal_answers(self) -> None:
        self.assertNotIn("recordAnswer", self.CODE)
        self.assertNotIn("saveStudy", self.CODE)
        self.assertNotIn(".answer", block("  function viewPre(", "  function preEndHtml("))

    def test_answers_open_after_the_chapter_text(self) -> None:
        view = block("  function viewChapter(", 'class="pager"')
        order = [view.index(x) for x in ("preTopHtml(c, n)", "chapterReportHtml(c, n)", "preEndHtml(c, n)", "chapterReadHtml(c, n)")]
        self.assertEqual(order, sorted(order))

    def test_chapters_with_three_questions_are_offered(self) -> None:
        n = run_node("\n".join([
            "globalThis.window = {};", (ROOT / "site" / "interactive.js").read_text(encoding="utf-8"),
            "const INTERACTIVE = () => window.INTERACTIVE;", block("  const PRE_N = 3", "  function prePick("),
            """process.stdout.write(JSON.stringify(Object.entries(window.INTERACTIVE).map(([slug, x]) =>
                [slug, preChapters({ slug, chapters: Array(Object.keys(x.chapters).length).fill(0) }).length])));"""]))
        self.assertEqual(dict(n), {"turk-dili-1": 8, "ataturk-ilkeleri-1": 8, "osmanlica-1": 8, "islam-mezhepleri-tarihi": 6})


class TestTellTheTeacher(unittest.TestCase):
    def tell(self, body: str):
        return run_node("\n".join([
            "globalThis.window = {};", (ROOT / "site" / "interactive.js").read_text(encoding="utf-8"),
            "const INTERACTIVE = () => window.INTERACTIVE;",
            re.search(r"^  const CG_FOLD = .*?;$", APP, re.M).group(0),
            re.search(r"^  const fold = .*$", APP, re.M).group(0), re.search(r"^  const tokenize = .*$", APP, re.M).group(0),
            block("  const TELL_MIN = ", "  const tellChapters = "),
            f"process.stdout.write(JSON.stringify((() => {{ {body} }})()));"]))

    def test_every_concept_is_found_by_its_own_name_and_not_in_an_empty_text(self) -> None:
        rows = self.tell("""const out = []; for (const [s, c] of Object.entries(window.INTERACTIVE)) for (const n of Object.keys(c.chapters)) {
            const t = tellTerms(s, n); out.push([s, n, t.length, t.filter((x) => !tellCheck([x], x.t)[0].hit).map((x) => x.t), tellCheck(t, "Bu bölümde nasıl bir konu onlar için anlatıldı").filter((x) => x.hit).map((x) => x.t)]); }
            return out;""")
        self.assertEqual(len(rows), 34)
        for slug, n, size, lost, false in rows:
            self.assertGreaterEqual(size, 4, (slug, n))
            self.assertEqual((lost, false), ([], []), (slug, n))

    def test_suffixes_apostrophes_and_second_names_count(self) -> None:
        hits = self.tell("""const hit = (s, n, text) => tellCheck(tellTerms(s, n), text).filter((x) => x.hit).map((x) => x.t);
            return [hit("islam-mezhepleri-tarihi", 1, "Bunun nasıl olduğu belli."), hit("islam-mezhepleri-tarihi", 1, "Açık nassa dayanır, içtihadın yeri yok."),
                hit("turk-dili-1", 1, "Dil bir araçtır."), hit("turk-dili-1", 1, "Ergin'e göre dil canlıdır."),
                hit("osmanlica-1", 1, "fetha ve şeddeyi yazdım"), hit("osmanlica-1", 8, "tefil babı geçişli yapar"), hit("ataturk-ilkeleri-1", 5, "Kuvayı Milliye dağıldı.")];""")
        self.assertEqual(hits[0], [])
        self.assertIn("Nas", hits[1])
        self.assertEqual(hits[2:4], [[], ["Dil (Ergin)"]])
        self.assertEqual(hits[4], ["Üstün (Fetha)", "Şedde"])
        self.assertEqual(hits[5], ["Tef'îl Bâbı"])
        self.assertEqual(hits[6], ["Kuva-yı Milliye"])

    def test_text_is_neither_saved_nor_graded(self) -> None:
        code = block("  const TELL_MIN = ", "  const EZAN = ")
        for word in ("saveStudy", "recordAnswer", "localStorage", "fetch("):
            self.assertNotIn(word, code)
        self.assertIn("doğru anlatıp anlatmadığını ölçemez", code)


class TestPrayerBreak(unittest.TestCase):
    def test_pick_order_and_course_filter(self) -> None:
        js = "\n".join([
            "const dayStart = () => 100; const study = { log: LOG }; const shuffle = (a) => a, dueOrder = (a, b) => a[1].due - b[1].due, activePlan = () => null, inPlanScope = () => true;",
            "const bank = new Map(['a1','a2','a3','a4','a5','a6','a7','b1'].map((id) => [id, { slug: id[0], unit: 1 }])); const questionBank = () => bank, studyCourses = () => ['a'];",
            "let due = [['a3', { due: 2 }], ['b1', { due: 0 }], ['a2', { due: 1 }], ['silinmis', { due: 0 }]]; const dueCards = () => due, openMistakes = () => [['a2', {}], ['a5', {}]];",
            "const freshCandidates = (n, m) => [...m.keys()].filter((id) => id === 'a1' || id === 'a4' || id === 'a6').slice(0, n);",
            block("  const EZAN = ", "  const ezanDay = "), block("  function ezanPick(", "  function ezanRowHtml("),
            "process.stdout.write(JSON.stringify(ezanPick()));"])
        self.assertEqual(run_node(js.replace("LOG", "[[50, 'a2', 0]]")), ["a2", "a3", "a5", "a1", "a4"])
        # Bugün yanlış yapılan soru bir sonraki vakitte aynı beşli olarak dönmez.
        self.assertEqual(run_node(js.replace("LOG", "[[150, 'a2', 0], [160, 'a3', 0]]")), ["a5", "a1", "a4", "a6", "a7"])

    def test_done_prayers_from_two_devices_add_up(self) -> None:
        js = block("  function mergeRecord(", "  // Tekrar geçmişi:") + "process.stdout.write(JSON.stringify(mergeRecord({ n: 5, ez0: 1 }, { n: 10, ez0: 1, ez3: 1 })));"
        self.assertEqual(run_node(js), {"n": 10, "ez0": 1, "ez3": 1})

    def test_a_break_counts_only_when_the_session_ends(self) -> None:
        self.assertIn('root.dispatchEvent(new Event("session-done"))', block("    function finish() {\n      setKeys(null);", "const mins"))
        self.assertIn('s.addEventListener("session-done"', block("  function bindEzan(", "  // ---- yönlendirici"))
        self.assertNotIn("geolocation", APP)


class TestWalkingExam(unittest.TestCase):
    HEAD = "\n".join([
        re.search(r"^  const CG_FOLD = .*?;$", APP, re.M).group(0), re.search(r"^  const TR_FOLD = .*$", APP, re.M).group(0),
        re.search(r"^  const norm = \(s\) => String.*$", APP, re.M).group(0), re.search(r"^  const OTA_RUN = .*$", APP, re.M).group(0),
        block("  const PLAIN = {", "  let saying = "), block("  function listenChunks(", "  function lisPaint("),
        block("  const WALK_COUNTS = ", "  const walkPool = ")])

    def test_only_questions_answerable_without_seeing_the_options(self) -> None:
        rows = [("Mu‘tezile mezhebinin kurucusu aşağıdakilerden hangisidir?", "Vâsıl b. Atâ", False, True),
                ("Arapçada tek bir varlığı bildiren isme ne ad verilir?", "Müfred", False, True),
                ("Aşağıdaki kelimelerden hangisi cem-i müennes-i sâlimdir?", "muallimât", False, False),
                ("Aşağıdakilerden hangisi kutsal dil olarak kabul edilir?", "İbranice", False, False),
                ("Bu dörtlükte altı çizili sözler neyi anlatır?", "Sabır", False, False),
                ("كتاب kelimesinin çoğulu nedir?", "kütüb", False, False), ("Kitabın çoğulu nedir?", "كتب", False, False),
                ("Dilin özelliklerinden biri nedir?", "Canlılık", True, False), ("Uzun cevaplı soru nedir?", "a" * 121, False, False)]
        got = run_node(self.HEAD + f"process.stdout.write(JSON.stringify({json.dumps(rows)}.map(([stem, ansText, loose]) => walkOk({{ stem, ansText, loose }}))));")
        self.assertEqual(got, [r[3] for r in rows])

    def test_text_is_made_speakable(self) -> None:
        cases = {"Kurucusu aşağıdakilerden hangisidir?": "Kurucusu hangisidir?", "Vâsıl b. Atâ": "Vasıl bin Ata", "Hz. Ali’nin oğlu": "Hazreti Alinin oğlu",
                 "1914-1918 arası": "1914 1918 arası", "1930'da kurulan": "1930 da kurulan", "büt-> bit- örneği": "büt, bit örneği", "Med (~) işareti": "Med işareti", "Dört kapı - kırk makamı": "Dört kapı, kırk makamı"}
        got = run_node(self.HEAD + f"process.stdout.write(JSON.stringify({json.dumps(list(cases))}.map(walkSay)));")
        self.assertEqual(got, list(cases.values()))

    def walk(self, body: str):
        """Sahte ses ve sayaçla oturum: speak() hemen biter, setTimeout süreyi kaydeder."""
        return run_node("\n".join([self.HEAD, """const log = []; let timers = [], games = 0, locks = 0;
            globalThis.setTimeout = (f, ms) => { log.push(ms); timers.push(f); return timers.length; }; globalThis.clearTimeout = (i) => { if (i) timers[i - 1] = null; };
            const flush = () => { const t = timers; timers = []; t.forEach((f) => f && f()); };
            globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.t = t; } };
            const speechSynthesis = { cancel() {}, speak(u) { log.push(u.t); if (u.onend) u.onend(); }, paused: false };
            const document = { getElementById: () => null, addEventListener() {} }; const study = { cards: {}, lrate: 1 };
            const speechTag = (x) => x, courseLang = () => "tr", countGame = () => games++, sessionEnd = () => {}, sessionBegin = () => {}, showToast = () => {};""",
            block("  let walk = null;", "  async function walkStart("), "function walkPaint() {} function walkDone() { log.push('bitti'); walkHush(); }",
            "const list = [1, 2, 3, 4, 5].map((n) => ({ id: 'q' + n, stem: `Soru ${n} nedir?`, ansText: `Yanıt ${n}` }));",
            "walk = { slug: 'x', list, i: 0, heard: 0, step: '', on: false, tok: 0, timer: 0, lock: null, voice: null, us: [] };", body]))

    def test_question_then_five_seconds_of_silence_then_the_answer(self) -> None:
        got = self.walk("walkAsk(); for (let k = 0; k < 10; k++) flush(); process.stdout.write(JSON.stringify({ log, games, heard: walk.heard, on: walk.on }));")
        self.assertEqual(got["log"][:5], ["1. soru. Soru 1 nedir?", 5000, "Cevap: Yanıt 1", 1500, "2. soru. Soru 2 nedir?"])
        self.assertEqual((got["log"][-1], got["games"], got["heard"], got["on"]), ("bitti", 1, 5, False))

    def test_pause_or_leaving_the_page_silences_everything(self) -> None:
        got = self.walk("walkAsk(); walkHush(); const n = log.length; flush(); const a = log.length - n; walkAsk(); walkStop(); const m = log.length; flush(); process.stdout.write(JSON.stringify([a, log.length - m, walk]));")
        self.assertEqual(got, [0, 0, None])

    def test_unheard_answers_are_never_marked_right(self) -> None:
        code = block("  const WALK_COUNTS = ", "  // ---- yönlendirici")
        self.assertEqual(re.findall(r"recordAnswer\(.*?\);", code), ['recordAnswer(list[+b.dataset.walkMiss].id, false, 1, "exam");'])


class TestRoutes(unittest.TestCase):
    def test_tell_and_prayer_break_pages_are_wired(self) -> None:
        nav = next(x for x in APP.splitlines() if 'href === "#/sinavlar" &&' in x)
        self.assertIn('"harfler", "ezan"]', nav)
        self.assertIn('"kok", "anlat", "yuruyus"]', nav)
        self.assertIn('"ikizler", "ezan", "yuruyus"].includes(parts[0])', APP)
        self.assertIn('parts[0] === "anlat") need.add("interactive");', APP)
        self.assertIn('parts[0] === "anlat") { html = viewTell(query); bind = () => bindTell(query); }', APP)
        self.assertIn('parts[0] === "ezan") { html = viewEzan(); bind = bindEzan; }', APP)
        self.assertIn('parts[0] === "yuruyus") { html = viewWalk(query); bind = () => bindWalk(query); }', APP)
        self.assertIn("lisStop();\n    walkStop();", APP)  # sayfadan çıkınca ses susar

    def test_root_and_pre_guess_pages_are_wired(self) -> None:
        nav = next(x for x in APP.splitlines() if 'href === "#/sinavlar" &&' in x)
        self.assertIn('"once", "kok"', nav)
        self.assertIn('parts[0] === "once") need.add("interactive");', APP)
        self.assertIn('parts[0] === "once") { html = viewPre(query); bind = () => bindPre(query); }', APP)
        self.assertIn('parts[0] === "kok") { html = viewRoots(); bind = bindRoots; }', APP)

    def test_tour_and_erased_page_are_wired(self) -> None:
        nav = next(x for x in APP.splitlines() if 'href === "#/sinavlar" &&' in x)
        for key, bundle, fn in (("tur", "cizgi", "Tour"), ("silinen", "interactive", "Erase")):
            self.assertIn(f'"{key}"', nav)
            self.assertIn(f'parts[0] === "{key}") need.add("{bundle}");', APP)
            self.assertIn(f'parts[0] === "{key}") {{ html = view{fn}(query); bind = () => bind{fn}(query); }}', APP)

    def test_timeline_page_is_wired(self) -> None:
        nav = next(x for x in APP.splitlines() if 'href === "#/sinavlar" &&' in x)
        self.assertIn('"tarih"', nav)
        self.assertIn('parts[0] === "tarih") { need.add("interactive"); need.add("cizgi"); }', APP)
        self.assertIn('parts[0] === "tarih") { html = viewTimeline(query); bind = bindTimeline; }', APP)

    def test_new_pages_are_wired_and_load_the_question_bundles(self) -> None:
        need = next(x for x in APP.splitlines() if '"karisik", "analiz"' in x and "includes(parts[0])" in x)
        nav = next(x for x in APP.splitlines() if 'href === "#/sinavlar" &&' in x)
        for key in ("altin", "madalya", "terazi", "ters", "otopsi", "ikizler"):
            self.assertIn(f'parts[0] === "{key}"', APP)
            self.assertIn(f'"{key}"', need)
            self.assertIn(f'"{key}"', nav)


if __name__ == "__main__":
    unittest.main()
