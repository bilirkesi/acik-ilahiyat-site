"""Altın Sınav (#/altin), rozetler (#/madalya), Eminlik Terazisi (#/terazi), Ters Sınav (#/ters),
Şık Otopsisi (#/otopsi) ve İkizler Ringi (#/ikizler) kuralları.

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


class TestRoutes(unittest.TestCase):
    def test_new_pages_are_wired_and_load_the_question_bundles(self) -> None:
        need = next(x for x in APP.splitlines() if '"karisik", "analiz"' in x and "includes(parts[0])" in x)
        nav = next(x for x in APP.splitlines() if 'href === "#/sinavlar" &&' in x)
        for key in ("altin", "madalya", "terazi", "ters", "otopsi", "ikizler"):
            self.assertIn(f'parts[0] === "{key}"', APP)
            self.assertIn(f'"{key}"', need)
            self.assertIn(f'"{key}"', nav)


if __name__ == "__main__":
    unittest.main()
