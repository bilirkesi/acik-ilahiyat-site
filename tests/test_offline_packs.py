"""Çevrimdışı ders paketleri: boyut bütçesi, "sesler olmadan indir" ve -sm.webp düşüşü.

Mobil çevrimdışı kullanım önceliklidir: bir ders paketi sessizce büyürse telefonda yer biter.
Bütçe aşılırsa önce `python3 scripts/offline_sizes.py` ile neyin büyüdüğüne bakın.
"""
from __future__ import annotations

import importlib.util
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from app_template import app_source

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
spec = importlib.util.spec_from_file_location("build_mod_offline", ROOT / "generator" / "scripts" / "build.py")
build_mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_mod)
import offline_sizes  # noqa: E402
from test_site_artifact import SW_PRELUDE  # noqa: E402

MB = 1048576
# Ders başına üst sınır (2026-12-20 ölçümü: sessiz en çok 14,7 MB, hepsi en çok 42,3 MB).
# Sesli sınır 2026-12-26'da sahibin kararıyla 50'den 64 MB'a çıktı: tüm sesler 48 kbps standardındayken
# İslam Mezhepleri 51,5 MB'a ulaştı; 7-10. bölüm sesleri (~10 MB) de sığsın.
# 2026-12-28 sahip kararı: tam kapsama projeksiyonu (tüm üniteler çizgi roman + sesli + tüm bölüm
# sesleri) sessiz ≈ 30 MB, hepsi ≈ 70-84 MB tutuyor; tavanlar 32 / 88 MB'a çıktı ki içerik üretimi
# ortasında bir daha bütçe kararı gerekmesin (ünite başına panel ≈ 2,6-3,2 MB).
BUDGET_SESSIZ = 32 * MB
BUDGET_HEPSI = 88 * MB


class TestPackContents(unittest.TestCase):
    def test_pack_holds_only_the_full_webp_and_counts_comic_files(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            site = Path(tmp)
            d = site / "assets" / "x"
            (d / "cizgi").mkdir(parents=True)
            for name in ("a.webp", "a-sm.webp", "cizgi/u1-s1-p1.webp"):
                (d / name).write_bytes(b"RIFF" + b"0" * 10)
            course = {"slug": "x", "img": "assets/x/a.jpg", "p": "assets/x/cizgi/u1-s1-p1.webp"}
            packs = build_mod.offline_packs(site, [course], {"assets/x/a.jpg": [1200, 800, True]})["packs"]
            paths = [f[0] for f in packs["x"]["files"]]
            self.assertEqual(sorted(paths), ["assets/x/a.webp", "assets/x/cizgi/u1-s1-p1.webp"])
            self.assertEqual(packs["x"]["cizgi"], [1, 14])


class TestBuiltPackBudget(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        if not (ROOT / "site" / "data.js").exists():
            raise unittest.SkipTest("site/ yok: önce build.py çalıştırılmalı")
        cls.rows = offline_sizes.rows(offline_sizes.load_packs(ROOT / "site"))

    def test_every_course_has_a_quiet_and_an_audio_size(self) -> None:
        self.assertGreaterEqual(len(self.rows), 4)
        for r in self.rows:
            self.assertGreater(r["sessiz"], 0, r["ders"])
            self.assertGreater(r["hepsi"], r["sessiz"], f"{r['ders']}: ses paketi yok")

    def test_packs_stay_within_budget(self) -> None:
        for r in self.rows:
            self.assertLessEqual(r["sessiz"], BUDGET_SESSIZ, f"{r['ders']} sesler olmadan {r['sessiz'] / MB:.1f} MB")
            self.assertLessEqual(r["hepsi"], BUDGET_HEPSI, f"{r['ders']} hepsi {r['hepsi'] / MB:.1f} MB")

    def test_no_small_variant_is_downloaded(self) -> None:
        packs = offline_sizes.load_packs(ROOT / "site")
        small = [f[0] for p in packs.values() for f in p["files"] if f[0].endswith("-sm.webp")]
        self.assertEqual(small, [])


class TestOfflinePage(unittest.TestCase):
    APP = app_source()

    def test_quiet_download_button_and_download_all(self) -> None:
        self.assertIn('"Sesler olmadan indir"', self.APP)
        self.assertIn("data-pack-all", self.APP)
        self.assertIn("sesler olmadan ${mb(PACKS[c.slug].bytes)}", self.APP)

    def test_free_space_is_checked_before_a_download_starts(self) -> None:
        i = self.APP.index("async function startDownload")
        body = self.APP[i:self.APP.index("async function paintStorage", i)]
        self.assertLess(body.index("roomFor("), body.index("downloadPack("))


SW_SMALL_FALLBACK = """
(async () => {
  globalThis.NET_DOWN = true;
  NAMES.push("pu-shell-" + VERSION, "pu-pack-x");
  STORE.set("pu-pack-x|https://example.test/app/assets/x/a.webp", new Response("tam", { status: 200 }));
  const handler = H["fetch"];
  const ask = async (url) => {
    let answer;
    handler({ request: { method: "GET", url, mode: "no-cors", headers: new Headers() }, respondWith(p) { answer = p; } });
    return await answer;
  };
  const small = await ask("https://example.test/app/assets/x/a-sm.webp");
  const other = await ask("https://example.test/app/assets/x/b-sm.webp");
  console.log(JSON.stringify({ status: small.status, body: await small.text(), other: other.status }));
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
"""


@unittest.skipUnless(shutil.which("node"), "node yok: service worker davranışı koşulamıyor")
class TestSmallVariantFallback(unittest.TestCase):
    def test_small_webp_request_gets_the_packed_full_size(self) -> None:
        sw = ROOT / "site" / "sw.js"
        if not sw.exists():
            self.skipTest("site/ yok")
        done = subprocess.run(["node", "-e", SW_PRELUDE + sw.read_text(encoding="utf-8") + SW_SMALL_FALLBACK],
                              capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)
        result = json.loads(done.stdout)
        self.assertEqual((result["status"], result["body"]), (200, "tam"))
        self.assertEqual(result["other"], 503)


if __name__ == "__main__":
    unittest.main()
