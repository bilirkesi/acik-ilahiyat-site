"""generator/scripts/content_check.py: the content schema gate build.py runs before writing site/."""
from __future__ import annotations

import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "generator" / "scripts"))

import content_check as cc  # noqa: E402

V = cc.load_schema()


def errs(value, defn: str) -> list[str]:
    return V.errors(value, V.resolve(f"#/$defs/{defn}"))


def mc(stem="Soru?", correct=0, n=4) -> dict:
    return {"question": stem, "type": "multiple_choice", "hint": "",
            "answerOptions": [{"text": f"Şık {i}", "isCorrect": i == correct, "rationale": ""} for i in range(n)]}


class TestValidator(unittest.TestCase):
    def test_good_question_set_passes(self) -> None:
        self.assertEqual(errs({"title": "T", "questions": [mc()]}, "questionSet"), [])

    def test_blank_stem_and_typo_field_fail(self) -> None:
        q = mc(stem="   ")
        q["answerOptions"][0]["isCorect"] = True
        out = errs({"questions": [q]}, "questionSet")
        self.assertTrue(any("question" in e and "biçime" in e for e in out), out)
        self.assertTrue(any("beklenmeyen alan 'isCorect'" in e for e in out), out)

    def test_unknown_type_fails(self) -> None:
        q = mc()
        q["type"] = "essay"
        self.assertTrue(errs({"questions": [q]}, "questionSet"))

    def test_wrong_json_type_is_reported_once(self) -> None:
        out = errs({"questions": "yok"}, "questionSet")
        self.assertEqual(len(out), 1)
        self.assertIn("array", out[0])

    def test_flashcard_needs_front_and_chapter(self) -> None:
        out = errs({"cards": [{"chapter": 0, "back": "x"}]}, "flashcards")
        self.assertTrue(any("'front'" in e for e in out), out)
        self.assertTrue(any("< 1" in e for e in out), out)

    def test_sozluk_kaynak_format(self) -> None:
        ok = {"tr": "a", "ornek": "b", "okunus": "c", "anlam": "d", "kaynak": "Öztürk-Çorak s. 12"}
        self.assertEqual(errs({"x": ok}, "sozluk"), [])
        self.assertTrue(errs({"x": dict(ok, kaynak="s. 12?")}, "sozluk"))

    def test_panel_quiz_answer_out_of_range(self) -> None:
        panel = {"chapters": {"1": {"quiz": [{"q": "S?", "options": ["a", "b"], "answer": 2}]}}}
        self.assertEqual(errs(panel, "panelBody"), [])  # the schema cannot see the range
        out = cc.semantic_panel("x", panel, 1)
        self.assertTrue(any("answer=2" in e for e in out), out)

    def test_panel_chapter_missing_from_plan(self) -> None:
        out = cc.semantic_panel("x", {"chapters": {"9": {"quiz": []}}}, 8)
        self.assertTrue(any("'9'" in e for e in out), out)

    def test_chapter_numbers_beyond_plan(self) -> None:
        self.assertTrue(cc.semantic_chapters("f", [{"chapter": 9}], 8))
        self.assertFalse(cc.semantic_chapters("f", [{"chapter": 8}], 8))


class TestCizgiQuestionPages(unittest.TestCase):
    """Bir şerit sorusu, cite ettiği kitap sayfalarından en az biri o şeridin panellerinde görünmeli.

    Site de aynı kesişimi arar (app.js `cites`): kesişim yoksa derin bağlantı ve kanca anlamsızdır.
    """

    @staticmethod
    def data(panel_sayfa, q_sayfa) -> dict:
        # style_cizgi de aynı çağrılıyor: ünite/şerit sayfa aralığı alanları dolu olmalı.
        return {"uniteler": [{"unite": 1, "sayfalar": "1-100", "seritler": [{
            "id": 1, "sayfalar": "1-100",
            "paneller": [{"sayfa": s} for s in panel_sayfa],
            "sorular": [{"soru": "?", "secenekler": ["a", "b"], "cevap": 0, "sayfa": q_sayfa}],
        }]}]}

    def test_covered_pages_pass(self) -> None:
        self.assertEqual(cc.semantic_cizgi(ROOT, "cizgi.json", self.data(["12-13"], "12-13")), [])
        self.assertEqual(cc.semantic_cizgi(ROOT, "cizgi.json", self.data(["7, 13"], "13")), [])

    def test_one_cited_page_on_the_strip_is_enough(self) -> None:
        # Gerçek veride görülen biçim: konu kitapta başka sayfada da geçer, şerit yalnız birini gösterir.
        self.assertEqual(cc.semantic_cizgi(ROOT, "cizgi.json", self.data(["7, 13"], "13, 14")), [])
        self.assertEqual(cc.semantic_cizgi(ROOT, "cizgi.json", self.data(["41", "42"], "37, 41")), [])

    def test_no_cited_page_on_the_strip_is_flagged(self) -> None:
        out = cc.semantic_cizgi(ROOT, "cizgi.json", self.data(["7"], "5"))
        self.assertEqual(len(out), 1, out)
        self.assertIn("kitap s. 5", out[0])
        self.assertIn("kesişmiyor", out[0])


class TestGarbledText(unittest.TestCase):
    """Bozuk kodlama izi olan dize kapıda durur (Osmanlıca Ü7 soruları "A?a??dakilerden" olarak yazılmıştı)."""

    def test_lost_letters_and_double_decoding_are_flagged(self) -> None:
        for bad in ("A?a??dakilerden hangisi", "Ã§ok", "Ä±şık", "ÅŸehir", "k\ufffdle"):
            self.assertEqual(len(cc.garbled_text("q.json", {"a": [{"soru": bad}]})), 1, bad)

    def test_questions_marks_and_links_pass(self) -> None:
        for ok in ("Aşağıdakilerden hangisi?", "Neden? Çünkü", "ÇAĞ mı?", "https://www.youtube.com/watch?v=abc"):
            self.assertEqual(cc.garbled_text("q.json", ok), [], ok)

    def test_the_path_names_the_field(self) -> None:
        out = cc.garbled_text("q.json", {"uniteler": [{"seritler": [{"baslik": "S?n?f"}]}]})
        self.assertIn("/uniteler/0/seritler/0/baslik", out[0])


class TestProject(unittest.TestCase):
    def test_real_data_passes(self) -> None:
        problems, _ = cc.check_project(ROOT)
        self.assertEqual(problems, [])

    def test_broken_course_is_caught(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp) / "data" / "ders"
            d.mkdir(parents=True)
            (d / "manifest.json").write_text("{}", encoding="utf-8")
            plan = {"chapters": [{"title": "B1", "summary": "Ö", "objectives": ["h"]}]}
            (d / "study_plan.json").write_text(json.dumps(plan), encoding="utf-8")
            (d / "quiz.json").write_text('{"questions": [', encoding="utf-8")
            cards = {"cards": [{"chapter": 2, "chapterTitle": "", "front": "a", "back": "b"}]}
            (d / "flashcards.json").write_text(json.dumps(cards), encoding="utf-8")
            panels = {"ders": {"chapters": {"1": {"quiz": [{"q": "S", "options": ["a", "b"], "answer": 5}]}}}}
            problems, _ = cc.check_project(Path(tmp), interactive=panels)
        text = "\n".join(problems)
        self.assertIn("quiz.json: JSON okunamadı", text)
        self.assertIn("flashcards.json: bölüm [2] planda yok", text)
        self.assertIn("answer=5", text)

    @unittest.skipUnless(shutil.which("node"), "node yok")
    def test_interactive_js_is_read_with_node(self) -> None:
        panels = cc.read_interactive(ROOT)
        self.assertIn("osmanlica-1", panels)


if __name__ == "__main__":
    unittest.main()
