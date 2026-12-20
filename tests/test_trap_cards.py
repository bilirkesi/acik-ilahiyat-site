"""Tuzak defteri kartları: çizgi roman tuzakları FSRS tekrarına ve Hatalarım'a girer.

`trapBank()` her tuzağı `zt:slug:ünite:sıra` kimlikli bir kendini sınama kartı yapar; açılmış
tuzaklar (`study.cizgi["t:slug:ünite:sıra"]`) desteye kart olarak eklenir. Tuzaklar çoktan seçmeli
olmadığı için `questionBank()`'a girmez: karışık test, deneme ve istatistikler yalnız soruları görür.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import unittest

from app_template import app_source

APP = app_source()


def block(start: str, end: str) -> str:
    i = APP.index(start)
    return APP[i:APP.index(end, i)]


CIZGI = {"osmanlica-1": {"uniteler": [{"unite": 8, "tuzaklar": [
    {"kelime": "mürekkeb", "soru": "If'âl ism-i mef'ûlü mü?", "cevap": "Hayır.", "serit": 3, "panel": 5, "sayfa": "146", "sinav": "2023 yaz"},
    {"kelime": "tahammül", "soru": "İsteşlik var mı?", "cevap": "Hayır.", "serit": 4, "panel": 2, "sayfa": "150"},
]}]}, "yok-ders": {"uniteler": [{"unite": 1, "tuzaklar": [{"kelime": "x", "soru": "y", "cevap": "z", "serit": 1, "panel": 1, "sayfa": "1"}]}]}}


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestTrapBank(unittest.TestCase):
    def run_js(self) -> dict:
        js = "\n".join([
            f"const window = {{ CIZGI: {json.dumps(CIZGI, ensure_ascii=False)} }};",
            'const bySlug = { "osmanlica-1": {} };',
            "const DAY = 86400000; const dayStart = (t) => Math.floor(t / DAY) * DAY; const addDays = (t, n) => t + n * DAY;",
            'let saved = 0; const saveStudy = () => { saved++; };',
            'const study = { cards: { "zt:osmanlica-1:8:1": { due: 5, last: 1, reps: 2, s: 3, ok: true } }, cizgi: { "t:osmanlica-1:8:0": 1, "t:osmanlica-1:8:1": 1, "osmanlica-1:8:1:0": 1 } };',
            'const QB = new Map([["f:osmanlica-1:abc", { slug: "osmanlica-1" }]]); const questionBank = () => QB;',
            block("  // Tuzak defteri kartları:", "  // -- cevap kaydı:"),
            "const tb = trapBank(); const rb = reviewBank();",
            "const fresh = czTrapCard('t:osmanlica-1:8:0', false);",
            "process.stdout.write(JSON.stringify({ ids: [...tb.keys()], first: tb.get('zt:osmanlica-1:8:0'), review: [...rb.keys()],",
            "  qb: [...questionBank().keys()], cards: study.cards, saved, fresh, same: reviewBank() === rb, today: dayStart(Date.now()) }));",
        ])
        out = subprocess.run(["node", "-e", js], capture_output=True, text=True, encoding="utf-8", check=True).stdout
        return json.loads(out)

    def test_bank_and_sync(self) -> None:
        r = self.run_js()
        self.assertEqual(r["ids"], ["zt:osmanlica-1:8:0", "zt:osmanlica-1:8:1"])  # bilinmeyen ders düşer
        first = r["first"]
        self.assertEqual(first["q"]["type"], "trap")
        self.assertEqual(first["unit"], 8)
        self.assertEqual(first["href"], "#/course/osmanlica-1/cizgi/8?p=s3p5")
        self.assertEqual(first["q"]["cevap"], "Hayır.")
        # Tekrar ve Hatalarım ikisini birden görür; soru bankası tuzaksız kalır.
        self.assertEqual(r["review"], ["f:osmanlica-1:abc", "zt:osmanlica-1:8:0", "zt:osmanlica-1:8:1"])
        self.assertEqual(r["qb"], ["f:osmanlica-1:abc"])
        self.assertTrue(r["same"])
        # Daha önce açılmış tuzak bugün tekrara gelir, değerlendirilmiş kart olduğu gibi kalır.
        new = r["cards"]["zt:osmanlica-1:8:0"]
        self.assertEqual((new["reps"], new["due"]), (0, r["today"]))
        self.assertNotIn("ok", new)
        self.assertEqual(r["cards"]["zt:osmanlica-1:8:1"]["reps"], 2)
        self.assertEqual(r["saved"], 1)
        self.assertFalse(r["fresh"])  # aynı tuzak ikinci kez kart açmaz


class TestTrapWiring(unittest.TestCase):
    def test_review_paths_use_review_bank(self) -> None:
        session = block("  function runSession(root) {", "  function bindReview()")
        self.assertIn("const bank = reviewBank();", session)
        self.assertIn('if (q.type === "trap") return trapCard(', session)
        # Yeni kart hakkı yalnız sorulardan: tuzak defterde açılınca girer.
        self.assertIn("freshCandidates(freshLeftToday(), slug ? new Map([...qb]", session)
        self.assertIn("const bank = reviewBank();", block("  function viewMistakes(query) {", "  function bindMistakes()"))

    def test_mixed_tests_never_see_traps(self) -> None:
        self.assertNotIn("reviewBank", block("  function mixPool(o) {", "  function stratifiedPick("))

    def test_open_trap_adds_card_and_rating_records(self) -> None:
        bind = block("  function czBindStudy(app) {", "  function viewCizgi(")
        self.assertIn("czTrapCard(dt.dataset.czT, false);", bind)
        self.assertIn('recordAnswer(id, ok, ok ? 3 : 1, "review");', bind)
        self.assertEqual(APP.count("czTrapRateHtml(czTrapId("), 2)  # defter + Son Tur


if __name__ == "__main__":
    unittest.main()
