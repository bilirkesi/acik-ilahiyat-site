"""Çizgi roman: data/<slug>/cizgi.json (her ders), build.py'nin cizgi.js çıktısı ve app.js rotası."""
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
ALL = sorted((ROOT / "data").glob("*/cizgi.json"))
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


    def test_strip_audio_lines_up_with_panels(self) -> None:
        """Şerit kaydı (s.ses) varsa: dosya site/audio altında, panel başına bir başlangıç zamanı."""
        for u in self.d["uniteler"]:
            for s in u["seritler"]:
                z = s.get("ses")
                if not z:
                    continue
                self.assertEqual(z["dosya"], f"audio/ataturk-ilkeleri-1/cizgi-u{u['unite']}-s{s['id']}.mp3")
                self.assertTrue((ROOT / "site" / z["dosya"]).exists(), z["dosya"])
                self.assertEqual(len(z["paneller"]), len(s["paneller"]))
                self.assertEqual(z["paneller"][0], 0)

    def test_semantic_check_flags_bad_audio(self) -> None:
        d = json.loads(json.dumps(self.d))
        s = d["uniteler"][0]["seritler"][0]
        s["ses"] = {"dosya": "audio/ataturk-ilkeleri-1/cizgi-yok.mp3", "sure": 1, "paneller": [0, 2], "kaynak": "x"}
        v = content_check.load_schema()
        self.assertEqual(v.errors(d, v.resolve("#/$defs/cizgi")), [])
        errs = content_check.semantic_cizgi(ROOT, "cizgi.json", d)
        self.assertTrue(any("dosya yok" in e for e in errs), errs)
        self.assertTrue(any("panel başlangıç sayısı" in e for e in errs), errs)
        self.assertTrue(any("artan ve süreden küçük" in e for e in errs), errs)


class TestEveryCourseCizgi(unittest.TestCase):
    """Skill (skills/cizgi-roman) ile eklenen her dersin senaryosu aynı kurallara uyar."""

    def test_schema_pages_and_images(self) -> None:
        self.assertGreaterEqual(len(ALL), 2)
        v = content_check.load_schema()
        for f in ALL:
            slug = f.parent.name
            d = json.loads(f.read_text(encoding="utf-8"))
            with self.subTest(slug=slug):
                self.assertEqual(v.errors(d, v.resolve("#/$defs/cizgi")), [])
                self.assertEqual(content_check.semantic_cizgi(ROOT, "cizgi.json", d), [])
                for u in d["uniteler"]:
                    for s in u["seritler"]:
                        for i, p in enumerate(s["paneller"], 1):
                            self.assertEqual(p["gorsel"], f"assets/{slug}/cizgi/u{u['unite']}-s{s['id']}-p{i}.webp")
                            self.assertRegex(p["sayfa"], r"\d")
                            for b in p["balon"]:
                                self.assertIn(b["kim"], ("Defne", "Nuri"))
                        for q in s["sorular"]:
                            self.assertEqual(len(q["secenekler"]), 5)
                            self.assertRegex(q["sayfa"], r"\d")


class TestCizgiBundle(unittest.TestCase):
    def test_player_prefers_recording_then_device_voice(self) -> None:
        i = APP.index("function bindCizgi")
        body = APP[i:APP.index("data-cz-q", i)]
        self.assertLess(body.index("a.src = s.ses.dosya"), body.index("await voicesReady"))
        self.assertIn("czMark(s.id", body)

    def test_strip_end_moves_on_to_the_next_strip(self) -> None:
        i = APP.index("function bindCizgi")
        body = APP[i:APP.index("data-cz-q", i)]
        self.assertIn("czDone(b, tok)", body[body.index("a.onended"):])
        self.assertIn("if (i >= parts.length) { czDone(b, tok); return; }", body)
        self.assertRegex(body, r"setTimeout\(\(\) => \{[^}]*tok !== czTok[\s\S]*?nb\.click\(\);\s*\}, 2000\)")

    def test_strip_audio_goes_into_the_audio_pack(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            site = Path(tmp)
            (site / "audio" / "x").mkdir(parents=True)
            (site / "audio" / "x" / "cizgi-u1-s1.mp3").write_bytes(b"ID3abc")
            course = {"slug": "x", "cizgi": [{"unite": 1, "baslik": "b", "seritler": 1, "gorseller": [],
                                               "sesler": ["audio/x/cizgi-u1-s1.mp3"]}]}
            packs = build_mod.offline_packs(site, [course], {})["packs"]
            self.assertEqual([f[0] for f in packs["x-ses"]["files"]], ["audio/x/cizgi-u1-s1.mp3"])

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
