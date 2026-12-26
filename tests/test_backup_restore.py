"""Yedek geri yükleme güvenliği (app.js cleanBackup / restoreBackup / viewGloss) ve çerçeve koruması.

2026-12-07 güvenlik incelemesi: geri yüklenen yedek alan tiplerini doğrulamıyordu. Sözlük
destesinde sayı beklenen src/ch/box/seen alanlarına konan HTML, #/kelime sayfasında gerçek DOM
öğesi olarak oluşuyordu (CSP betiği durdurdu ama işaretleme/bağlantı enjeksiyonu kaldı). Bu dosya
o PoC'u kilitler: temizlenmiş yedekte hiçbir sayı alanında metin kalmaz, yabancı/büyük yedek
reddedilir, viewGloss sayı alanlarını yine de Number() ile basar.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path
from app_template import app_source

ROOT = Path(__file__).resolve().parent.parent
APP = app_source()
BOOT = (ROOT / "generator" / "site-template" / "boot.js").read_text(encoding="utf-8")
KEY = "pu.test.v1"

POC = {
    "app": KEY, "progress": {"turk-dili-1": {"best": 80, "read": [1, 2, '<b data-bh="read">'],
                                             "lastAt": '<b data-bh="lastat">', "passed": True},
                             "yok-ders": {"best": 1}},
    "name": "Ali",
    "study": {
        "gloss": {
            "turk-dili-1": [{"w": "ünlü", "m": "sesli", "src": '<b data-bh="srcmark">x</b>',
                             "ch": '1"><b data-bh="chmark">x</b>', "box": '<b data-bh="boxmark">',
                             "seen": '<b data-bh="seenmark">', "due": "gecersiz", "t": {}}],
            "yok-ders": [{"w": "x"}],
        },
        "cards": {"f:turk-dili-1:abc": {"due": "<b>", "last": 5, "ok": True, "s": 1.5}},
        "days": {"2026-12-01": {"n": "<b>", "ok": 3}},
        "videos": {"v1": {"at": 1, "done": True, "notes": [{"t": '1"><b data-bh="seek">', "s": "not"}, {"t": 12, "s": "iyi"}]}},
        "hooks": {"f:turk-dili-1:abc": {"t": "h" * 500, "u": 3, "x": 1}, "a": {"t": 5, "u": 1}, "b": {"t": "b", "u": "<b>"}},
        "defs": {"turk-dili-1:1:x": {"t": "d" * 900, "u": 4, "x": 1}, "c": {"t": ["<b>"], "u": 1}},
        "goal": "<b>", "kdir": "tanim", "nick": "N",
        "__proto__": {"polluted": 1},
    },
}


def block(start: str, end: str) -> str:
    i = APP.index(start)
    return APP[i:APP.index(end, i)]


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestCleanBackup(unittest.TestCase):
    def run_clean(self, text: str) -> dict:
        js = "\n".join([
            f'const CONFIG = {{ storageKey: "{KEY}" }};',
            'const bySlug = { "turk-dili-1": {} };',
            "const GOAL_OPTIONS = [10, 20, 30, 50]; const NEW_OPTIONS = [0, 5, 10, 20, 30];",
            "const GLOSS_STEPS = [0, 1, 3, 7, 16, 35]; const HOOK_MAX = 200; const DEF_MAX = 400;",
            block("  // ---- yedek geri yükleme: şema zorlaması ----", "  function restoreBackup("),
            "process.stdout.write(JSON.stringify(cleanBackup(require('fs').readFileSync(0, 'utf8'))));",
        ])
        out = subprocess.run(["node", "-e", js], input=text, capture_output=True, text=True,
                             encoding="utf-8", check=True).stdout
        return json.loads(out)

    def test_poc_payload_is_neutralised(self) -> None:
        res = self.run_clean(json.dumps(POC))
        self.assertNotIn("error", res)
        data = res["data"]
        dump = json.dumps(data)
        for mark in ("srcmark", "chmark", "boxmark", "seenmark", "seek", "lastat", 'data-bh="read"'):
            self.assertNotIn(mark, dump, mark)
        self.assertEqual(list(data["progress"]), ["turk-dili-1"])  # bilinmeyen ders düşer
        item = data["study"]["gloss"]["turk-dili-1"][0]
        for k in ("src", "ch", "box", "seen", "due", "t"):
            self.assertIsInstance(item[k], (int, float), k)
        self.assertEqual((item["w"], item["m"]), ("ünlü", "sesli"))
        self.assertNotIn("yok-ders", data["study"]["gloss"])
        self.assertEqual(data["study"]["cards"]["f:turk-dili-1:abc"], {"last": 5, "ok": True, "s": 1.5})
        self.assertEqual(data["study"]["days"]["2026-12-01"], {"ok": 3})
        self.assertEqual(data["study"]["videos"]["v1"]["notes"], [{"t": 12, "s": "iyi"}])
        self.assertEqual(data["study"]["hooks"], {"f:turk-dili-1:abc": {"t": "h" * 200, "u": 3}})
        self.assertEqual(data["study"]["defs"], {"turk-dili-1:1:x": {"t": "d" * 400, "u": 4}})
        self.assertNotIn("goal", data["study"])          # izinli değer değil
        self.assertEqual(data["study"]["kdir"], "tanim")  # izinli değer kalır
        self.assertNotIn("polluted", dump)

    def test_honest_backup_survives_unchanged(self) -> None:
        study = {
            "v": 1, "cards": {"f:turk-dili-1:abc": {"s": 2.5, "d": 5, "due": 1, "last": 2, "reps": 3, "lapses": 0,
                                                    "ok": True, "right": 2, "wrong": 1, "cf": 1}},
            "days": {"2026-12-01": {"n": 4, "ok": 3, "rev": 1, "fresh": 2, "read": 1, "gl": 2}},
            "frozen": ["2026-11-30"], "goal": 30, "newPerDay": 5, "courses": ["turk-dili-1"], "goalDone": "2026-12-01",
            "log": [[1700000000000, "f:turk-dili-1:abc", 1]], "mocks": [{"t": 1, "score": 70}],
            "videos": {"v1": {"t": 3, "d": 600, "done": False, "at": 9, "notes": [{"t": 12, "s": "iyi"}]}},
            "kcards": {"turk-dili-1:1:x": {"s": 1, "d": 2, "due": 3, "last": 4, "reps": 1, "lapses": 0, "ivl": 2}},
            "kdir": "tanim", "games": {"turk-dili-1": {"stars": 3}}, "marks": {"m1": {"id": "m1", "u": 5, "c": "sari"}},
            "hooks": {"f:turk-dili-1:abc": {"t": "kırmızı fener", "u": 7}},
            "defs": {"turk-dili-1:1:x": {"t": "kendi cümlemle tanım", "u": 8}},
            "gloss": {"turk-dili-1": [{"w": "ünlü", "m": "sesli", "ctx": "…", "src": 3, "ch": 3, "box": 2,
                                       "due": 5, "t": 4, "seen": 6}]},
            "calib": {"s": [4, 3], "g": [2, 1]}, "grades": {"turk-dili-1": {"vize": 60}}, "nick": "N",
            "okuma": {"p1": [0, 2]}, "karne": {"2026-guz-vize": {"turk-dili-1": {"g": "A", "a": "AB-", "k": "", "t": 1}}},
            "harf": {"L": {"ب": [3, 2]}, "W": [5, 4]}, "confOff": True, "vrate": 1.25, "remind": "21:15",
        }
        backup = {"app": KEY, "savedAt": "2026-12-07T09:00:00.000Z", "name": "Ali",
                  "progress": {"turk-dili-1": {"best": 80, "attempts": 2, "passed": True,
                                               "lastAt": "2026-12-07T08:00:00.000Z", "read": [1, 2],
                                               "game": {"bestXp": 10, "bestStreak": 2, "bestTimeMs": 900, "runs": 1}}},
                  "study": study}
        data = self.run_clean(json.dumps(backup, ensure_ascii=False))["data"]
        self.assertEqual(data["progress"], backup["progress"])
        self.assertEqual(data["name"], "Ali")
        self.assertEqual(data["study"], study)

    def test_reminder_time_must_be_a_clock_time(self) -> None:
        for value, kept in (("00:00", True), ("23:59", True), (None, True), ("24:00", False), ("12:60", False),
                            ("9:30", False), ("20:30\n", False), ('20:30"><b>', False), ({"t": "20:30"}, False), (2030, False)):
            data = self.run_clean(json.dumps({"app": KEY, "progress": {}, "study": {"remind": value}}))["data"]
            self.assertEqual("remind" in data["study"], kept, value)

    def test_foreign_or_broken_backup_is_refused(self) -> None:
        self.assertIn("bu siteye ait değil", self.run_clean(json.dumps({**POC, "app": "baska.v1"}))["error"])
        self.assertIn("bu siteye ait değil", self.run_clean(json.dumps({k: v for k, v in POC.items() if k != "app"}))["error"])
        self.assertIn("yedek kodu değil", self.run_clean("{bozuk")["error"])
        self.assertIn("ilerleme", self.run_clean(json.dumps({"app": KEY}))["error"])

    def test_size_limit(self) -> None:
        big = json.dumps({**POC, "pad": "x" * (8 * 1024 * 1024 + 10)})
        self.assertIn("8 MB", self.run_clean(big)["error"])


class TestStaticGuards(unittest.TestCase):
    def test_restore_goes_through_clean_backup_and_asks(self) -> None:
        body = block("  function restoreBackup(", "  function bindOffline(")
        self.assertIn("cleanBackup(text)", body)
        self.assertNotIn("JSON.parse", body)
        self.assertIn("restoreBackup(document.getElementById(\"backup-text\").value, (q) => window.confirm(q))", APP)
        self.assertIn("f.size > BACKUP_MAX_CHARS", APP)

    def test_view_gloss_prints_numbers_only(self) -> None:
        view = block("  function viewGloss(", "\n  }\n")
        for raw in ("${cur.src}", "${cur.ch}", "${x.src}", "${x.seen}", "x.box || 0) + 1"):
            self.assertNotIn(raw, view, raw)
        self.assertIn('data-seek="${Number(n.t) || 0}"', APP)

    def test_boot_hides_the_site_in_a_foreign_frame(self) -> None:
        self.assertIn("window.top !== window.self", BOOT)
        self.assertIn('setAttribute("data-framed", "1")', BOOT)
        self.assertIn("body > :not(#framed-note){display:none !important}", BOOT)


if __name__ == "__main__":
    unittest.main()
