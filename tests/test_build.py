"""generator/scripts/build.py'nin clean() fonksiyonu: NotebookLM atif isaretlerini temizler."""
from __future__ import annotations

import importlib.util
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "generator" / "scripts"))

spec = importlib.util.spec_from_file_location("build_mod", ROOT / "generator" / "scripts" / "build.py")
build_mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_mod)


class TestClean(unittest.TestCase):
    """clean(): sayisal ve adla atif isaretlerini siler, markdown linki ve referans listesini birakir."""

    def test_numbered_citation_is_dropped(self) -> None:
        self.assertEqual(build_mod.clean("The student learns X [1]."), "The student learns X.")

    def test_a_list_of_numbers_is_dropped(self) -> None:
        self.assertEqual(build_mod.clean("Cite [2, 3] here."), "Cite here.")

    def test_a_range_is_dropped(self) -> None:
        self.assertEqual(build_mod.clean("Range [2-4] here."), "Range here.")

    def test_a_title_citation_is_dropped(self) -> None:
        """NotebookLM bazen kaynak adini atif olarak yazar; o da temizlenmeli."""
        self.assertEqual(
            build_mod.clean("The student learns [Recovering Tables and Table Partitions] here."),
            "The student learns here.")

    def test_several_title_citations_are_dropped(self) -> None:
        self.assertEqual(build_mod.clean("Both [A & B, C] apply."), "Both apply.")

    def test_a_markdown_link_survives(self) -> None:
        self.assertEqual(build_mod.clean("See [the guide](https://example.com)."),
                         "See [the guide](https://example.com).")

    def test_a_single_word_in_brackets_survives(self) -> None:
        self.assertEqual(build_mod.clean("The [CDB] holds."), "The [CDB] holds.")

    def test_the_reference_list_survives(self) -> None:
        self.assertEqual(build_mod.clean("- [1] Oracle Database Concepts"), "- [1] Oracle Database Concepts")

    def test_the_lead_in_is_dropped(self) -> None:
        self.assertEqual(build_mod.clean("Here is what the student learns:\n\nBody."),
                         "Body.")

    def test_an_escaped_product_identifier_becomes_a_dollar(self) -> None:
        """NotebookLM bazen urun tanimlayicisindaki "$" yerine LaTeX kacisi yazar; KaTeX ayraci gibi
        gorunur ve tanimlayiciyi bozar."""
        self.assertEqual(
            build_mod.clean("views V\\\\(CLUSTER_INTERCONNECTS and V\\\\)CONFIGURED_INTERCONNECTS here."),
            "views V$CLUSTER_INTERCONNECTS and V$CONFIGURED_INTERCONNECTS here.")

    def test_an_escaped_container_identifier_becomes_a_dollar(self) -> None:
        self.assertEqual(build_mod.clean("root (CDB\\\\(ROOT) and PDB\\\\)SEED)"),
                         "root (CDB$ROOT) and PDB$SEED)")

    def test_real_latex_survives(self) -> None:
        self.assertEqual(build_mod.clean("the formula \\\\(x^2\\\\) here"),
                         "the formula \\(x^2\\) here")


class TestTheCorpusIsNotInTheShell(unittest.TestCase):
    """Soru-cevap korpusu kabukta degil: tek dosyalik kendi cevrimdisi paketinde."""

    def test_chat_js_is_not_a_shell_file(self) -> None:
        self.assertNotIn("chat.js", build_mod.SHELL_FILES)

    def test_the_built_page_offers_it_as_its_own_pack(self) -> None:
        data = (ROOT / "site" / "data.js").read_text(encoding="utf-8")
        self.assertRegex(data, r'"soru": \{"bytes": \d+, "files": \[\["chat\.js"')


class TestForecastSnapshots(unittest.TestCase):
    """forecast_snapshots(): donmuş tahminin site kartı; sonuç ve backtest dosyaları kart değildir."""

    def setUp(self) -> None:
        self.tmp = Path(tempfile.mkdtemp())
        d = self.tmp / "data" / "forecasts"
        d.mkdir(parents=True)
        snap = {"exam": {"id": "2026-guz-vize", "name": "Güz ara sınavı (vize)", "date": "2026-12-05", "scope": "vize"},
                "createdAt": "2026-12-02T06:47:42Z", "commit": "8f8e0ae", "method": "app.js pastFreq",
                "courses": {"kurs": {"scope": [1, 2], "topUnits": [2],
                                     "basedOn": {"sessions": 7, "questions": 83},
                                     "units": [{"unit": 1, "n": 13, "scopeShare": 0.4, "inScope": True},
                                               {"unit": 3, "n": 5, "scopeShare": 0.2, "inScope": False}]}}}
        (d / "2026-guz-vize.json").write_text(json.dumps(snap), encoding="utf-8")
        (d / "2026-guz-vize-sonuc.json").write_text("{}", encoding="utf-8")
        (d / "backtest.json").write_text("{}", encoding="utf-8")
        (d / "bozuk.json").write_text("{", encoding="utf-8")

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp)

    def test_a_snapshot_becomes_one_compact_card(self) -> None:
        cards = build_mod.forecast_snapshots(self.tmp)
        self.assertEqual(list(cards), ["2026-guz-vize"])
        card = cards["2026-guz-vize"]
        self.assertEqual(card["exam"]["date"], "2026-12-05")
        self.assertEqual(card["createdAt"], "2026-12-02T06:47:42Z")
        course = card["courses"]["kurs"]
        self.assertEqual(course["scope"], [1, 2])
        self.assertEqual(course["topUnits"], [2])
        self.assertEqual((course["sessions"], course["questions"]), (7, 83))

    def test_out_of_scope_units_stay_out(self) -> None:
        course = build_mod.forecast_snapshots(self.tmp)["2026-guz-vize"]["courses"]["kurs"]
        self.assertEqual([u["unit"] for u in course["units"]], [1])
        self.assertEqual(course["units"][0]["share"], 0.4)

    def test_a_missing_folder_is_empty(self) -> None:
        self.assertEqual(build_mod.forecast_snapshots(self.tmp / "yok"), {})

