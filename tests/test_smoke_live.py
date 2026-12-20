"""scripts/smoke_live.py: canlı smoke işaretleri kaynakla senkron kalmalı.

Betik deploy sonrası canlı içeriği işaretlerle doğrular; işaretler kendi başlarına
kaynaktan sarkarsa smoke test bayat işaretlerle yeşil döner. Bu test ikisini birbirine bağlar.
"""
from __future__ import annotations

import importlib.util
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "generator" / "scripts"))

spec = importlib.util.spec_from_file_location("smoke_live_mod", ROOT / "scripts" / "smoke_live.py")
smoke = importlib.util.module_from_spec(spec)
spec.loader.exec_module(smoke)

from app_template import app_source  # noqa: E402


class TestSmokeMarkersTrackTheSource(unittest.TestCase):
    def test_app_markers_exist_in_the_template(self) -> None:
        src = app_source()
        for needle in smoke.MARKERS["app.js"]:
            with self.subTest(marker=needle):
                self.assertIn(needle, src,
                             "smoke_live.MARKERS['app.js'] kaynakla senkron değil: işareti güncelle")

    def test_data_marker_is_written_by_build(self) -> None:
        build = (ROOT / "generator" / "scripts" / "build.py").read_text(encoding="utf-8")
        for needle in smoke.MARKERS["data.js"]:
            with self.subTest(marker=needle):
                self.assertIn(needle, build, "data.js işareti build.py tarafından üretilmiyor")

    def test_cizgi_marker_matches_the_data(self) -> None:
        d = json.loads((ROOT / "data" / "osmanlica-1" / "cizgi.json").read_text(encoding="utf-8-sig"))
        found = None
        for u in d.get("uniteler") or []:
            for s in u.get("seritler") or []:
                for q in s.get("sorular") or []:
                    if smoke.CIZGI_STEM in (q.get("soru") or ""):
                        found = q.get("sayfa")
        self.assertIsNotNone(found, "CIZGI_STEM veride bulunamadı")
        self.assertEqual(found, smoke.CIZGI_SAYFA,
                         "cizgi.js smoke işareti veriyle senkron değil: CIZGI_SAYFA'yı güncelle")


if __name__ == "__main__":
    unittest.main()
