"""Çizgi roman: data/ataturk-ilkeleri-1/cizgi.json, build.py'nin cizgi.js çıktısı ve app.js rotası."""
from __future__ import annotations

import importlib.util
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "generator" / "scripts"))

spec = importlib.util.spec_from_file_location("build_mod_cizgi", ROOT / "generator" / "scripts" / "build.py")
build_mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_mod)
import content_check  # noqa: E402

DATA = ROOT / "data" / "ataturk-ilkeleri-1" / "cizgi.json"
APP = (ROOT / "generator" / "site-template" / "app.js").read_text(encoding="utf-8")


class TestCizgiData(unittest.TestCase):
    def setUp(self) -> None:
        self.d = json.loads(DATA.read_text(encoding="utf-8"))

    def test_schema_and_semantics(self) -> None:
        v = content_check.load_schema()
        self.assertEqual(v.errors(self.d, v.resolve("#/$defs/cizgi")), [])
        self.assertEqual(content_check.semantic_cizgi(ROOT, "cizgi.json", self.d), [])

    def test_every_panel_and_question_cites_a_book_page(self) -> None:
        for u in self.d["uniteler"]:
            for s in u["seritler"]:
                for p in s["paneller"]:
                    self.assertRegex(p["sayfa"], r"\d")
                    for b in p["balon"]:
                        self.assertIn(b["kim"], ("Defne", "Nuri"))
                for q in s["sorular"]:
                    self.assertEqual(len(q["secenekler"]), 5)

    def test_panels_are_numbered_images_that_exist(self) -> None:
        for u in self.d["uniteler"]:
            for s in u["seritler"]:
                for i, p in enumerate(s["paneller"], 1):
                    self.assertEqual(p["gorsel"], f"assets/ataturk-ilkeleri-1/cizgi/u{u['unite']}-s{s['id']}-p{i}.webp")
                    self.assertTrue((ROOT / "site" / p["gorsel"]).exists(), p["gorsel"])


class TestCizgiBundle(unittest.TestCase):
    def test_cizgi_js_is_a_shell_file_and_lazy_bundle(self) -> None:
        self.assertIn("cizgi.js", build_mod.SHELL_FILES)
        self.assertRegex(APP, r'cizgi: "cizgi\.js"')
        self.assertIn('parts[2] === "cizgi") need.add("cizgi")', APP)

    def test_write_cizgi_bundles_each_course(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "data" / "x").mkdir(parents=True)
            (root / "data" / "x" / "cizgi.json").write_text('{"uniteler": []}', encoding="utf-8")
            (root / "site").mkdir()
            build_mod.write_cizgi(root, root / "site", ["x", "y"])
            js = (root / "site" / "cizgi.js").read_text(encoding="utf-8")
            self.assertEqual(js, 'window.CIZGI = {"x":{"uniteler":[]}};\n')

    def test_progress_is_reset_with_results(self) -> None:
        self.assertTrue(re.search(r'"karne", "cizgi"\]\) study\[k\]', APP))


if __name__ == "__main__":
    unittest.main()
