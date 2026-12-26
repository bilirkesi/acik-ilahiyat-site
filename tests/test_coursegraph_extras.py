"""CourseGraph katmanları: site kimlikleri, sınav sırası, kitap kontrolü işaretleri, site paketi."""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from coursegraph import extras  # noqa: E402
from coursegraph.past_exams import _apply_order, annotate_questions, order_units, unit_to_chapters  # noqa: E402
from coursegraph.sitekeys import concept_card_id, final_qid, hash_str, past_qid, unit_quiz_qid  # noqa: E402

sys.path.insert(0, str(ROOT / "scripts"))
import exam_forecast  # noqa: E402
from app_template import app_source


class TestSiteKeys(unittest.TestCase):
    # app.js hashStr() ile hesaplanmış değerler (node -e ile doğrulandı).
    KNOWN = {"": "ztntfp", "Mezhep": "841izs", "İsti’raz ﷺ 😀": "1u0y8mi", "Aşağıdakilerden hangisi": "1h8dmhm"}

    def test_hash_matches_app_js(self) -> None:
        for s, h in self.KNOWN.items():
            self.assertEqual(hash_str(s), h, s)

    def test_hash_against_node(self) -> None:
        if not shutil.which("node"):
            self.skipTest("node yok")
        app = app_source()
        start = app.index("function hashStr(s)")
        fn = app[start : app.index("\n  }\n", start) + 4]
        samples = ["Şîa’yı ayıran", "Kur’ân", "çğıöşü ÇĞİÖŞÜ", "a" * 300]
        out = subprocess.check_output(["node", "-e", fn + f"\nconsole.log(JSON.stringify({json.dumps(samples)}.map(hashStr)))"], text=True)
        self.assertEqual(json.loads(out), [hash_str(s) for s in samples])

    def test_id_shapes(self) -> None:
        self.assertEqual(final_qid("x", "Soru"), f"f:x:{hash_str('Soru')}")
        self.assertEqual(unit_quiz_qid("x", 3, "Soru"), f"u:x:3:{hash_str('Soru')}")
        self.assertEqual(past_qid("x", "2024-vize", 7), "p:x:2024-vize:7")
        self.assertEqual(concept_card_id("x", 2, " Fırka "), f"x:2:{hash_str('Fırka')}")


class TestTermMatching(unittest.TestCase):
    def test_apostrophes_and_parentheses(self) -> None:
        self.assertEqual(extras.term_tokens("Rec'at (dönüş)"), ["recat"])
        self.assertTrue(extras.contains_term(extras.norm_tokens("Recat inancı nedir?"), ["recat"]))

    def test_suffix_on_last_token_only(self) -> None:
        toks = extras.norm_tokens("Mezheplerin ortaya çıkışı")
        self.assertTrue(extras.contains_term(toks, ["mezhep"]))
        self.assertFalse(extras.contains_term(extras.norm_tokens("ön mezhep"), ["onu", "mezhep"]))

    def test_short_single_token_never_matches(self) -> None:
        self.assertFalse(extras.contains_term(["dil", "ve", "kultur"], ["dil"]))


class TestExamOrder(unittest.TestCase):
    def test_order_fills_unknown_and_fixes_outlier(self) -> None:
        rows = [{"unit": u, "unit_scores": ({u: 6} if u else {})} for u in (1, None, 2, 2, 1, 3, 3, None, 4, 5)]
        self.assertEqual(order_units(rows, 5), [1, 1, 2, 2, 2, 3, 3, 3, 4, 5])

    @staticmethod
    def _rows(units, pins=()):
        return [{"unit": u, "unit_scores": ({u: 6} if u else {}), "unit_source": "manual" if i in pins else ("keywords" if u else None)}
                for i, u in enumerate(units)]

    def test_a_pin_is_an_anchor_not_a_stop(self) -> None:
        """Elle verilen ünite değişmez; komşu soruların sıra düzeltmesi sürer."""
        rows = self._rows((1, 1, 2, None, 2, 1, 3, 3, 4, 4), pins={4})
        _apply_order(rows, "islam-mezhepleri-tarihi")
        self.assertEqual([r["unit"] for r in rows], [1, 1, 2, 2, 2, 2, 3, 3, 4, 4])
        self.assertEqual(rows[4]["unit_source"], "manual")
        self.assertEqual(rows[5]["unit_source"], "order")

    def test_pins_out_of_order_stop_the_correction(self) -> None:
        units = (1, 1, 3, 2, 3, None, 3, 4, 4, 5)
        rows = self._rows(units, pins={2, 3})
        _apply_order(rows, "islam-mezhepleri-tarihi")
        self.assertEqual([r["unit"] for r in rows], list(units))

    def test_only_vize_booklets_are_reordered(self) -> None:
        """Final ve yaz okulu kitapçıkları ünite sırasını tutmaz (ölçüm: 111 taşımanın 84'ü yanlış)."""
        units = (1, None, 2, 2, 1, 3, 3, None, 4, 5)
        for exam in ("final", "yaz"):
            rows = self._rows(units)
            _apply_order(rows, "islam-mezhepleri-tarihi", exam)
            self.assertEqual([r["unit"] for r in rows], list(units), exam)

    def test_mezhepler_sessions_are_in_unit_order(self) -> None:
        # AÖF tek oturumluk vize kitapçığı (20 soru) soruları ünite sırasıyla dizer; ancak
        # kitaba göre etiketlenmiş sorular (manual) kitapçık sırasını tutmayabilir
        # (20252026-guz-vize #13-15: Ehl-i Sünnet sorularından sonra 3. ünite sorusu).
        # Dönem sonu (final) ve yaz okulu kitapçıkları tüm üniteleri kapsar; sıra karışık olabilir.
        for exam in annotate_questions("islam-mezhepleri-tarihi"):
            if exam.get("exam") in ("final", "yaz"):
                continue
            if any(q.get("unit_source") == "manual" for q in exam["questions"]):
                continue
            units = [q["unit"] for q in exam["questions"]]
            self.assertNotIn(None, units, exam["exam_id"])
            self.assertEqual(units, sorted(units), exam["exam_id"])
            self.assertLessEqual(max(units), 5, exam["exam_id"])  # vize = ünite 1-5

    def test_book_checks_drive_unit_chapters(self) -> None:
        u2c = unit_to_chapters("islam-mezhepleri-tarihi")
        self.assertEqual(u2c[5], [5, 6])  # Şiîlik I (s. 79-101): Zeydiyye ve İsmâiliyye 6. bölümde
        self.assertEqual(u2c[3], [3, 4])

    def test_vize_chapters_override(self) -> None:
        self.assertEqual(exam_forecast.scope_units("islam-mezhepleri-tarihi", "vize"), [1, 2, 3, 4, 5, 6])
        self.assertEqual(exam_forecast.scope_units("turk-dili-1", "vize"), [1, 2, 3, 4])


class TestGraphLayers(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.graph = json.loads((ROOT / "coursegraph" / "index" / "graph.json").read_text(encoding="utf-8"))
        cls.nodes = {n["id"]: n for n in cls.graph["nodes"]}

    def test_new_layers_present(self) -> None:
        types = {n["type"] for n in self.graph["nodes"]}
        for t in ("book_check", "flashcard", "qa_item", "audio", "infographic", "reading", "ottoman_word",
                  "forecast", "mock_exam", "artifact"):
            self.assertIn(t, types)

    def test_artifacts_come_from_repo_catalog(self) -> None:
        cat = json.loads((ROOT / "data" / "artifacts" / "catalog.json").read_text(encoding="utf-8"))
        arts = [n for n in self.graph["nodes"] if n["type"] == "artifact"]
        self.assertEqual(len(arts), len(cat))

    def test_flags_only_for_conflicting_checks(self) -> None:
        for e in self.graph["edges"]:
            if e["rel"].startswith("flags_"):
                src = self.nodes[e["src"]]
                self.assertIn(src["state"], extras.FLAG_STATES, e)
                self.assertNotEqual(self.nodes[e["dst"]]["type"], "past_question")  # AÖF sorusu kaynaktır

    def test_textbook_infographics_never_flagged(self) -> None:
        for e in self.graph["edges"]:
            if e["rel"] == "flags_infographic":
                self.assertEqual(self.nodes[e["dst"]]["kind"], "notebooklm")

    def test_every_comic_strip_is_a_node_under_its_book_unit(self) -> None:
        for f in sorted((ROOT / "data").glob("*/cizgi.json")):
            slug = f.parent.name
            for u in json.loads(f.read_text(encoding="utf-8"))["uniteler"]:
                for st in u["seritler"]:
                    nid = f"comic:{slug}:{u['unite']}:{st['id']}"
                    self.assertIn(nid, self.nodes)
                    self.assertIn({"src": f"unit:{slug}:{u['unite']}", "dst": nid, "rel": "has_comic_strip"}, self.graph["edges"])
                    for qi in range(len(st.get("sorular") or [])):
                        self.assertEqual(self.nodes[f"czq:{slug}:{u['unite']}:{st['id']}:{qi}"]["type"], "comic_question")

    def test_comic_concepts_stay_in_unit_chapters(self) -> None:
        seen = 0
        for e in self.graph["edges"]:
            if e["rel"] != "depicts_concept":
                continue
            seen += 1
            strip, con = self.nodes[e["src"]], self.nodes[e["dst"]]
            self.assertEqual(strip["course"], con["course"])
            self.assertFalse(con.get("generic"), e)
            if strip.get("chapters") and con.get("chapters"):
                self.assertTrue(set(strip["chapters"]) & set(con["chapters"]), e)
            self.assertTrue(1 <= len(e["panels"]) <= extras.COMIC_PANEL_MAX, e)
        self.assertGreater(seen, 50)


class TestSiteBundle(unittest.TestCase):
    def test_graphx_ids_exist_in_site_bank(self) -> None:
        text = (ROOT / "site" / "graphx.js").read_text(encoding="utf-8")
        cgx = json.loads(text.split("window.CGX = ", 1)[1].rsplit(";", 1)[0])
        self.assertTrue(cgx["checks"] and cgx["k"])
        for qid in cgx["q"]:
            self.assertRegex(qid, r"^[fup]:")
        for row in cgx["k"]:
            for qid in row.get("q") or []:
                self.assertRegex(qid, r"^([fup]:|z:[a-z0-9-]+:\d+:\d+:\d+$)")
            for z in row.get("z") or []:
                self.assertEqual(len(z), 3)
        self.assertTrue(any(row.get("z") for row in cgx["k"]))
        for i_list in cgx["q"].values():
            for i in i_list:
                self.assertIn(cgx["checks"][i]["d"], extras.FLAG_STATES)

    def test_graphx_is_in_shell(self) -> None:
        sys.path.insert(0, str(ROOT / "generator" / "scripts"))
        import build  # noqa: E402

        self.assertIn("graphx.js", build.SHELL_FILES)


if __name__ == "__main__":
    unittest.main()
