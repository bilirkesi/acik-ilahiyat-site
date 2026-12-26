"""`scripts/unit_report.py` ve `scripts/content_coverage.py`: rapor ve CI kapısı sözleşmesi."""
from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent


def _load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


unit_report = _load("unit_report")
content_coverage = _load("content_coverage")

OPTS = [{"key": "A", "text": "x"}]


def _q(n, stem, unit):
    return {"n": n, "stem": stem, "unit": unit, "unit_source": "manual" if unit else None, "options": OPTS, "correct": "A"}


CANCELLED = {"n": 9, "stem": "Bu soru iptal edilmiştir.", "unit": None, "unit_source": None, "options": [], "correct": None}


class TestUnitReport(unittest.TestCase):
    def _strict(self, *sessions):
        exams = [{"exam_id": f"s{i}", "questions": list(qs)} for i, qs in enumerate(sessions)]
        with mock.patch.object(unit_report, "annotate_questions", lambda slug: exams), \
                contextlib.redirect_stdout(io.StringIO()) as out:
            code = unit_report.main(["turk-dili-1", "--strict"])
        return code, out.getvalue()

    def test_a_cancelled_question_is_information_only(self) -> None:
        code, out = self._strict([_q(1, "Dil nedir sorusu?", 1), CANCELLED])
        self.assertEqual(code, 0, out)
        self.assertIn("s0#9", out)

    def test_a_real_unitless_question_fails(self) -> None:
        self.assertEqual(self._strict([_q(1, "Dil nedir sorusu?", None)])[0], 1)

    def test_a_conflict_fails(self) -> None:
        code, out = self._strict([_q(1, "Dil nedir sorusu?", 1)], [_q(1, "DİL nedir  sorusu?", 2)])
        self.assertEqual(code, 1)
        self.assertIn("ÇAKIŞMA", out)

    def test_the_repository_passes_the_gate(self) -> None:
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(unit_report.main(["--strict"]), 0, out.getvalue())


class TestContentCoverage(unittest.TestCase):
    def test_empty_chapters_and_units_are_gaps_and_comics_are_optional(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp) / "data" / "x"
            (d / "unit_quizzes").mkdir(parents=True)
            for name, obj in {
                "study_plan.json": {"chapters": [{"title": "Bir"}, {"title": "İki"}]},
                "chat.json": {"items": [{"chapter": 1}, {"chapter": 1}, {"chapter": 2}]},
                "flashcards.json": {"cards": [{"chapter": 1}]},
                "unit_quizzes/unit-1.json": {"questions": [{}, {}, {}]},
            }.items():
                (d / name).write_text(json.dumps(obj), encoding="utf-8")
            exams = [{"questions": [{"unit": 1}, {"unit": 2}]}]
            with mock.patch.multiple(content_coverage, ROOT=Path(tmp), unit_titles=lambda s: {1: "Bir", 2: "İki"},
                                     annotate_questions=lambda s: exams):
                rep = content_coverage.coverage("x")
        self.assertEqual([c["chat"] for c in rep["chapters"]], [2, 1])
        self.assertEqual([u["unit_quiz"] for u in rep["units"]], [3, 0])
        self.assertEqual({g["kind"]: g["missing"] for g in rep["gaps"]},
                         {"flashcards": [2], "audio": [1, 2], "unit_quiz": [2]})

    def test_every_course_can_be_reported(self) -> None:
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(content_coverage.main([]), 0)
        for slug in content_coverage.SLUGS:
            self.assertIn(slug, out.getvalue())


    def test_comic_queue_ranks_units_without_comics_by_share(self) -> None:
        reps = [
            {"slug": "a", "units": [
                {"unit": 1, "title": "", "cizgi": 0, "past": 90, "past_final": 1},
                {"unit": 2, "title": "", "cizgi": 4, "past": 5, "past_final": 9},
                {"unit": 3, "title": "", "cizgi": 0, "past": 5, "past_final": 10}]},
            {"slug": "b", "units": [{"unit": 1, "title": "", "cizgi": 0, "past": 2, "past_final": 2}]},
        ]
        final = content_coverage.comic_queue(reps)
        self.assertEqual([(r["slug"], r["unit"]) for r in final], [("b", 1), ("a", 3), ("a", 1)])  # çizgili Ü2 yok
        self.assertAlmostEqual(final[1]["share"], 0.5)
        self.assertEqual([(r["slug"], r["unit"]) for r in content_coverage.comic_queue(reps, "hepsi")][:1], [("b", 1)])
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(content_coverage.main(["--cizgi-sira"]), 0)
        self.assertIn(" Ü", out.getvalue())

if __name__ == "__main__":
    unittest.main()
