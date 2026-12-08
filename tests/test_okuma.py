"""Osmanlıca okuma parçaları: data/osmanlica-1/okuma.json yapısı ve build.py'nin okuma.js çıktısı."""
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

spec = importlib.util.spec_from_file_location("build_mod_okuma", ROOT / "generator" / "scripts" / "build.py")
build_mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_mod)

DATA = ROOT / "data" / "osmanlica-1" / "okuma.json"
ARABIC = re.compile(r"[؀-ۿ]")


class TestOkumaData(unittest.TestCase):
    def setUp(self) -> None:
        self.d = json.loads(DATA.read_text(encoding="utf-8"))

    def test_every_paragraph_has_page_text_and_reading(self) -> None:
        for m in self.d["metinler"]:
            self.assertIn(m["ceviri"], ("kitap", "claude"), m["id"])
            # Kitap dışı ek metin (telif süresi dolmuş) kendi kaynağını taşır; sayfa numarası kitap içindir.
            if m.get("kaynak"):
                self.assertTrue(m.get("kaynakKisa"), m["id"])
            for p in m["parcalar"]:
                if m.get("kaynak"):
                    self.assertNotIn("s", p, m["id"])
                else:
                    self.assertRegex(p["s"], r"^\d+(-\d+)?$", m["id"])
                self.assertTrue(ARABIC.search(p["ota"]), (m["id"], p.get("s")))
                self.assertTrue(p["latin"].strip(), (m["id"], p.get("s")))
                self.assertFalse(ARABIC.search(p["latin"]), "çeviri yazıda Arap harfi kalmasın: " + p["latin"][:40])

    def test_glossary_links_point_to_real_entries_and_real_words(self) -> None:
        sozluk = json.loads((ROOT / "data" / "osmanlica-1" / "sozluk.json").read_text(encoding="utf-8"))
        text = " ".join(p["ota"] for m in self.d["metinler"] for p in m["parcalar"])
        for key, forms in self.d["sozlukBag"]["kelimeler"].items():
            self.assertIn(key, sozluk)
            for f in forms:
                self.assertIn(f, text, f"{key}: {f}")


class TestOkumaBundle(unittest.TestCase):
    def test_okuma_js_is_a_shell_file(self) -> None:
        self.assertIn("okuma.js", build_mod.SHELL_FILES)

    def test_write_okuma_bundles_each_course(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "data" / "x").mkdir(parents=True)
            (root / "data" / "x" / "okuma.json").write_text('{"metinler": []}', encoding="utf-8")
            (root / "site").mkdir()
            build_mod.write_okuma(root, root / "site", ["x", "y"])
            js = (root / "site" / "okuma.js").read_text(encoding="utf-8")
            self.assertEqual(js, 'window.OKUMA = {"x":{"metinler":[]}};\n')


if __name__ == "__main__":
    unittest.main()
