"""generator/scripts/build.py'nin clean() fonksiyonu: NotebookLM atif isaretlerini temizler."""
from __future__ import annotations

import importlib.util
import json
import re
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



class TestContentVersion(unittest.TestCase):
    """content_version(): the release stamp comes from content, not the clock, so a deploy that
    changes nothing does not make every phone re-download the shell and reload its open tab."""

    def setUp(self) -> None:
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp)
        for name in ("app.js", "data.js", "coursegraph.js", "chat.js"):
            (self.tmp / name).write_text(f"window.{name.split('.')[0]} = 1;\n", encoding="utf-8")
        (self.tmp / "index.html").write_text("<p>{{V}}</p>", encoding="utf-8")

    def version(self, page: str = "<p>{{V}}</p>") -> str:
        return build_mod.content_version(self.tmp, page)

    def test_same_content_gives_the_same_stamp(self) -> None:
        self.assertEqual(self.version(), self.version())

    def test_the_stamp_is_a_number(self) -> None:
        """verify_site.py requires pu-version to be digits."""
        self.assertTrue(self.version().isdigit())

    def test_a_shell_file_change_moves_the_stamp(self) -> None:
        before = self.version()
        (self.tmp / "coursegraph.js").write_text("window.coursegraph = 2;\n", encoding="utf-8")
        self.assertNotEqual(before, self.version())

    def test_a_lazy_bundle_outside_the_shell_moves_the_stamp(self) -> None:
        """chat.js is loaded with ?v=<stamp>; a new corpus must not hide behind the old stamp."""
        before = self.version()
        (self.tmp / "chat.js").write_text("window.chat = 2;\n", encoding="utf-8")
        self.assertNotEqual(before, self.version())

    def test_a_page_change_moves_the_stamp(self) -> None:
        self.assertNotEqual(self.version(), self.version("<p>{{V}} yeni</p>"))

    def test_the_written_index_html_does_not_feed_back(self) -> None:
        """index.html carries the stamp; only the unstamped template may enter the digest."""
        before = self.version()
        (self.tmp / "index.html").write_text("<p>12345</p>", encoding="utf-8")
        self.assertEqual(before, self.version())

    def test_the_build_no_longer_reads_the_clock_for_the_stamp(self) -> None:
        src = (ROOT / "generator" / "scripts" / "build.py").read_text(encoding="utf-8")
        self.assertNotIn("int(time.time())", src)


class TestCourseGraphBundleIsStable(unittest.TestCase):
    """coursegraph.js is 6 MB and in the shell: a timestamp inside it would change its bytes on
    every deploy even when the graph is the same."""

    def test_the_site_export_carries_no_wall_clock(self) -> None:
        src = (ROOT / "coursegraph" / "site_export.py").read_text(encoding="utf-8")
        self.assertNotIn("datetime.now", src)


class TestAppParts(unittest.TestCase):
    """site/app.js is written from generator/site-template/app/NN-*.js joined in name order."""

    def setUp(self) -> None:
        from common import app_parts, app_source
        self.parts = app_parts()
        self.source = app_source()

    def test_there_is_no_single_template_file_left(self) -> None:
        """Two sources would drift; the parts are the only app.js source."""
        self.assertFalse((ROOT / "generator" / "site-template" / "app.js").exists())

    def test_parts_are_numbered_without_gaps(self) -> None:
        nums = [int(p.name[:2]) for p in self.parts]
        self.assertGreater(len(nums), 1)
        self.assertEqual(nums, list(range(len(nums))))

    def test_the_first_part_opens_and_the_last_closes_the_iife(self) -> None:
        self.assertIn("(function () {", self.parts[0].read_text(encoding="utf-8"))
        self.assertTrue(self.parts[-1].read_text(encoding="utf-8").rstrip().endswith("})();"))

    def test_every_later_part_starts_at_a_section_marker(self) -> None:
        for p in self.parts[1:]:
            self.assertTrue(p.read_text(encoding="utf-8").startswith("  // ---- "), p.name)

    def test_the_joined_source_parses(self) -> None:
        node = shutil.which("node")
        self.assertIsNotNone(node, "node yok")
        import subprocess
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
            f.write(self.source)
        self.addCleanup(Path(f.name).unlink)
        r = subprocess.run([node, "--check", f.name], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)

    def test_the_built_app_js_is_the_joined_source(self) -> None:
        built = ROOT / "site" / "app.js"
        self.assertTrue(built.exists(), "site/app.js yok")
        self.assertEqual(built.read_text(encoding="utf-8"), self.source)


class TestUnreviewableExport(unittest.TestCase):
    """data.js `window.UNREVIEWABLE`: cevap anahtarı olmayan çıkmış sorular (pastToQuiz kuralıyla).

    Bu kimlikler incelemeye alınamaz; app.js openMistakes/dueCards süzgeçleri onları hiçbir sayaçta
    göstermez (davranış tests/test_site_copy.py'de pinlenir).
    """

    @staticmethod
    def expected() -> list[str]:
        out = []
        for f in sorted((ROOT / "data").glob("*/past_exams.json")):
            slug = f.parent.name
            for sess in json.loads(f.read_text(encoding="utf-8-sig")):
                for i, q in enumerate(sess.get("questions") or []):
                    correct = q.get("correct")
                    if not any(o.get("isCorrect") or (correct and o.get("key") == correct)
                               for o in q.get("options") or []):
                        out.append(f"p:{slug}:{sess.get('exam_id')}:{q.get('n') or i + 1}")
        return out

    def test_predicate_matches_the_apps_rule(self) -> None:
        # pastToQuiz: isCorrect || (correct && key === correct); üç durum da aynı kararı vermeli:
        # yalnız key eşleşmesi, yalnız isCorrect bayrağı → incelemeye alınır; hiçbiri → listede.
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp) / "data" / "ders"
            d.mkdir(parents=True)
            (d / "past_exams.json").write_text(json.dumps([
                {"exam_id": "2026-guz-vize", "questions": [
                    {"n": 1, "correct": "B", "options": [{"key": "A"}, {"key": "B"}]},
                    {"n": 2, "correct": None, "options": [{"key": "A", "isCorrect": True}]},
                    {"n": 3, "correct": None, "options": []},
                ]},
            ]), encoding="utf-8")
            self.assertEqual(build_mod.unreviewable_ids(Path(tmp), ["ders"]),
                             ["p:ders:2026-guz-vize:3"])

    def test_built_data_js_ships_the_same_list(self) -> None:
        built = ROOT / "site" / "data.js"
        self.assertTrue(built.exists(), "site/data.js yok")
        m = re.search(r"window\.UNREVIEWABLE = (\[.*?\]);", built.read_text(encoding="utf-8"))
        self.assertIsNotNone(m, "data.js window.UNREVIEWABLE taşımıyor")
        # build.py ders sırasıyla (courses.json), bu test dosya adıyla dolaşır; site listeyi küme gibi okur.
        self.assertEqual(sorted(json.loads(m.group(1))), sorted(self.expected()))


class TestContentCounts(unittest.TestCase):
    """content_counts(): ders vitrini için çıkmış oturum/soru ve ünite sorusu sayıları; eksik ya da bozuk dosya atlanır."""

    def test_counts_and_broken_files(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            self.assertEqual(build_mod.content_counts(d), {})
            (d / "past_exams.json").write_text(json.dumps([
                {"exam_id": "a", "questions": [{}, {}]}, {"exam_id": "b", "questions": [{}]}, {"exam_id": "bos", "questions": []},
                {"exam_id": "x-vize-a", "group": "A", "questions": [{}, {}]},
                {"exam_id": "x-vize-b", "group": "B", "questions": [{}, {}]},
            ]), encoding="utf-8")
            (d / "unit_quizzes").mkdir()
            (d / "unit_quizzes" / "unit-1.json").write_text(json.dumps({"questions": [{}, {}, {}]}), encoding="utf-8")
            (d / "unit_quizzes" / "unit-2.json").write_text("{bozuk", encoding="utf-8")
            self.assertEqual(build_mod.content_counts(d), {
                # A ve B kitapçığı aynı sınav: 4 kitapçık, 3 sınav, 2 + 1 + 2 farklı soru.
                "cikmis": 4, "cikmisSinav": 3, "cikmisSoru": 5, "uniteSoru": 3,
                "kitapciklar": [{"id": "a", "year": "", "term": "", "group": "", "soru": 2},
                                {"id": "b", "year": "", "term": "", "group": "", "soru": 1},
                                {"id": "x-vize-a", "year": "", "term": "", "group": "A", "soru": 2},
                                {"id": "x-vize-b", "year": "", "term": "", "group": "B", "soru": 2}]})

    def test_data_js_carries_the_osmanlica_counts(self) -> None:
        data = (ROOT / "site" / "data.js").read_text(encoding="utf-8")
        self.assertIn('"sayilar"', data)
