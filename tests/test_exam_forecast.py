"""scripts/exam_forecast.py: app.js ile aynı normalleştirme, tahmin, ölçüm, metin girişi ve university.json yazımı."""
from __future__ import annotations

import importlib.util
import json
import shutil
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("exam_forecast", ROOT / "scripts" / "exam_forecast.py")
ef = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ef)


def q(stem, ans, unit, wrong="Başka bir şık"):
    return {"stem": stem, "unit": unit, "options": [{"key": "A", "text": ans, "isCorrect": True},
                                                    {"key": "B", "text": wrong, "isCorrect": False}]}


def session(year, qs):
    return {"exam_id": f"{year}{year + 1}-guz-vize", "year": f"{year}-{year + 1}", "questions": qs}


class TestNormalize(unittest.TestCase):
    def test_norm_matches_app_js(self) -> None:
        self.assertEqual(ef.norm("  İmâmet, Şîa!  "), "imamet sia")
        self.assertEqual(ef.norm("%35 $x$"), "%35 x")

    def test_vague_answers_skipped(self) -> None:
        for k in ("i ve ii", "yalniz iii", "ab", "hepsi"):
            self.assertTrue(ef.vague_answer(k))
        self.assertFalse(ef.vague_answer("imamet"))


def final(year, qs, group="a"):
    return {"exam_id": f"{year}{year + 1}-guz-final-{group}", "exam": "final", "year": f"{year}-{year + 1}", "questions": qs}


class TestGolden(unittest.TestCase):
    """Altın Sınav: tekrar + yakın yıl + ünite payı; yıl gizlenerek rastgele seçimle karşılaştırılır."""

    def test_repeated_and_recent_first_one_question_per_answer(self) -> None:
        sessions = [final(2023, [q("Tekrar eden", "Hulûl", 1), q("Bir kez eski", "Rec'at", 1)]),
                    final(2024, [q("Tekrar eden", "Hulûl", 1), q("Başka kök", "Hulûl", 1), q("Bir kez yeni", "Takiyye", 1)])]
        pick = ef.golden_pick(sessions, size=2)
        self.assertEqual([r["ans"] for r in pick], ["hulul", "takiyye"])
        self.assertEqual((sorted(pick[0]["years"]), pick[0]["asked"]), (["2023", "2024"], 2))
        self.assertEqual(pick[0]["ref"], ("20242025-guz-final-a", 1))  # en son sorulduğu kitapçık

    def test_units_keep_their_share(self) -> None:
        qs = [q(f"Soru {i}", f"cevap{i}", 1 if i < 6 else 2) for i in range(8)]
        units = [r["unit"] for r in ef.golden_pick([final(2024, qs)], size=4)]
        self.assertEqual(units, [1, 1, 1, 2])

    def test_backtest_uses_only_earlier_years(self) -> None:
        filler = [q(f"Dolgu {i}", f"dolgu{i}", 1) for i in range(8)]
        rep = q("Tekrar", "Hulûl", 1)
        b = ef.golden_backtest([final(2021, [rep]), final(2022, [rep] + filler), final(2023, [rep]), final(2024, [rep, q("Yeni", "Görülmemiş", 1)])], size=3)
        self.assertEqual([(t["year"], t["questions"], t["hit"]) for t in b["tests"]], [("2023", 1, 1), ("2024", 2, 1)])
        self.assertEqual(b["tests"][0]["random"], 0.3)  # 9 sorudan 3'ü: tam beklenen değer 1/3

    def test_medals_count_answers_not_questions(self) -> None:
        ses = [final(y, [q(f"Kök {y}", "Hulûl", 1), q(f"Tek {y}", f"cevap{y}", 1)]) for y in (2021, 2022, 2023, 2024)]
        # 2023: Hulûl iki yıldır gümüş ve döndü, iki bronz dönmedi; 2024: Hulûl altın ve döndü, üç bronz dönmedi.
        self.assertEqual(ef.medal_backtest(ses), {"altin": [1, 1], "gumus": [1, 1], "bronz": [0, 5]})

    def test_committed_list_is_current(self) -> None:
        stored = json.loads((ROOT / "data" / "forecasts" / "golden.json").read_text(encoding="utf-8"))
        self.assertEqual(stored, ef.golden(), "py -3 scripts/exam_forecast.py golden --write çalıştır")
        for slug, c in stored["courses"].items():
            self.assertEqual(len({x["id"] for x in c["questions"]}), 20, slug)


class TestPredictEvaluate(unittest.TestCase):
    def setUp(self) -> None:
        self.hist = [session(2023, [q("Soru bir", "İmâmet", 1), q("Soru iki", "Tahkim", 2)]),
                     session(2024, [q("Soru üç", "İmâmet", 1), q("Soru dört", "Kader", 1)])]

    def test_unit_shares_and_frequent(self) -> None:
        p = ef.predict(self.hist, [1, 2], [{"term": "Tahkim", "n": 2}])
        shares = {u["unit"]: u["scopeShare"] for u in p["units"]}
        self.assertAlmostEqual(shares[1], 0.75)
        self.assertEqual([a["text"] for a in p["frequent"]], ["İmâmet"])
        self.assertEqual(p["topUnits"], [1, 2])
        self.assertEqual(p["concepts"][0]["term"], "Tahkim")

    def test_half_life_favors_recent_years(self) -> None:
        hist = [session(2020, [q("Eski", "Tahkim", 2)]), session(2024, [q("Yeni", "İmâmet", 1)])]
        p = ef.predict(hist, [1, 2], half_life=1)
        shares = {u["unit"]: u["scopeShare"] for u in p["units"]}
        self.assertGreater(shares[1], 0.9)

    def test_evaluate(self) -> None:
        p = ef.predict(self.hist, [1, 2])
        real = [session(2026, [q("Yeni soru", "İmâmet", 1), q("Başka", "Hiç görülmemiş cevap", 2), q("Dış", "Dürzîlik", 5)])]
        ev = ef.evaluate(p, real)
        self.assertEqual(ev["questions"], 3)
        self.assertAlmostEqual(ev["scopeHit"], 2 / 3, places=3)
        self.assertEqual(ev["outOfScope"], [5])
        self.assertEqual(ev["frequentHit"]["questions"], 1)
        self.assertEqual(ev["stemRepeat"]["questions"], 0)
        self.assertEqual(ef.short_result(ev)["n"], 3)


class TestTextInput(unittest.TestCase):
    def test_parse_text_with_answer_key(self) -> None:
        text = ("1. Aşağıdakilerden hangisi\nikinci satır?\nA) Bir\nB) İki\nC) Üç\nÜnite: 3\n"
                "2) Diğer soru?\nA) X\nB) Y\nCevap: A\n\nCevap anahtarı: 1-C 2-A")
        qs = ef.normalize_questions(ef.parse_text(text))
        self.assertEqual(len(qs), 2)
        self.assertEqual(qs[0]["stem"], "Aşağıdakilerden hangisi ikinci satır?")
        self.assertEqual((qs[0]["correct"], qs[0]["unit"]), ("C", 3))
        self.assertTrue(qs[1]["options"][0]["isCorrect"])

    def test_missing_answer_is_refused(self) -> None:
        with self.assertRaises(SystemExit):
            ef.normalize_questions(ef.parse_text("1. Soru?\nA) a\nB) b"))


class TestConfigWrite(unittest.TestCase):
    def test_only_forecast_key_changes(self) -> None:
        tmp = Path(tempfile.mkdtemp())
        try:
            original = '{\n  "name": "X", "repoUrl": "y",\n  "tiers": [{"a": [1]}]\n}\n'
            (tmp / "university.json").write_text(original, encoding="utf-8")
            ef.update_forecast_config(lambda fc: fc.__setitem__("halfLife", 2.0), tmp)
            ef.update_forecast_config(lambda fc: fc.__setitem__("results", {"e": {}}), tmp)
            text = (tmp / "university.json").read_text(encoding="utf-8")
            self.assertTrue(text.startswith('{\n  "name": "X", "repoUrl": "y",\n  "tiers": [{"a": [1]}],'))
            self.assertEqual(json.loads(text)["forecast"], {"halfLife": 2.0, "results": {"e": {}}})
        finally:
            shutil.rmtree(tmp)


class TestSnapshotOnDisk(unittest.TestCase):
    def test_vize_snapshot_is_frozen(self) -> None:
        snap = json.loads((ROOT / "data" / "forecasts" / "2026-guz-vize.json").read_text(encoding="utf-8"))
        self.assertLess(snap["createdAt"], "2026-12-05")
        self.assertEqual(snap["courses"]["islam-mezhepleri-tarihi"]["scope"],
                         ef.scope_units("islam-mezhepleri-tarihi", "vize"))
        self.assertEqual(snap["courses"]["islam-mezhepleri-tarihi"]["scope"], [1, 2, 3, 4, 5, 6])
        self.assertEqual(snap["courses"]["turk-dili-1"]["scope"], [1, 2, 3, 4])

    def test_pick_half_life_needs_real_gain(self) -> None:
        self.assertEqual(ef.pick_half_life({"None": 0.20, "1": 0.19}, 4), "None")
        self.assertEqual(ef.pick_half_life({"None": 0.20, "2": 0.10}, 4), "2")


if __name__ == "__main__":
    unittest.main()
