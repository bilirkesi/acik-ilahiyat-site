"""data/<slug>/book_checks.json: kitap kontrol notlarının biçimi ve data.js'e gömülmesi."""
from __future__ import annotations

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATUSES = {"dogru", "duzeltme", "kitapta_yok", "eksik"}


class TestBookChecks(unittest.TestCase):
    def files(self):
        return sorted((ROOT / "data").glob("*/book_checks.json"))

    def test_schema(self) -> None:
        self.assertTrue(self.files())
        for f in self.files():
            bc = json.loads(f.read_text(encoding="utf-8"))
            plan = json.loads((f.parent / "study_plan.json").read_text(encoding="utf-8"))
            for key, ch in bc["chapters"].items():
                self.assertTrue(1 <= int(key) <= len(plan["chapters"]), f"{f}: bölüm {key}")
                self.assertTrue(ch["maddeler"], f"{f}: bölüm {key} boş")
                for m in ch["maddeler"]:
                    self.assertIn(m["durum"], STATUSES)
                    self.assertTrue(m["metin"].strip())
                    if m["durum"] != "dogru" and m["durum"] != "kitapta_yok":
                        self.assertTrue(m.get("sayfa"), f"{f}: sayfasız madde: {m['metin'][:40]}")
                    for r in m.get("ilgili", []):
                        self.assertIn(r["tur"], {"kart", "soru"})

    def test_embedded_in_data_js(self) -> None:
        data = (ROOT / "site" / "data.js").read_text(encoding="utf-8")
        self.assertIn('"bookCheck"', data)
        self.assertIn("function bookCheckHtml", (ROOT / "site" / "app.js").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
