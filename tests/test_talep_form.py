"""Talep formu (#/talep) sözleşmesi: mesaj yalnız Web3Forms'a gider, CSP buna izin verir,
anahtar university.json'dan gelir ve gönderilemeyen mesaj cihazda kuyrukta bekler."""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "generator" / "site-template"
sys.path.insert(0, str(ROOT / "generator" / "scripts"))


class TalepFormTest(unittest.TestCase):
    def test_csp_allows_only_web3forms_for_connect(self):
        html = (TEMPLATE / "index.html").read_text(encoding="utf-8")
        self.assertIn("connect-src 'self' https://api.web3forms.com;", html)
        self.assertIn('href="#/talep"', html)

    def test_route_and_offline_queue(self):
        js = (TEMPLATE / "app.js").read_text(encoding="utf-8")
        self.assertIn('parts[0] === "talep"', js)
        self.assertIn('"https://api.web3forms.com/submit"', js)
        self.assertIn('CONFIG.storageKey + ".talep"', js)
        self.assertIn('addEventListener("online", talepFlushQuiet)', js)

    def test_config_is_public_and_has_no_email(self):
        import build
        uni = json.loads((ROOT / "university.json").read_text(encoding="utf-8"))
        self.assertIn("talep", build.public_config(uni))
        self.assertNotIn("@", json.dumps(uni.get("talep", {})))


if __name__ == "__main__":
    unittest.main()
