"""Generator scripts read and write text as UTF-8 explicitly.

A BOM in a data file, or a non-UTF-8 locale (cp1254 on Turkish Windows), used to
crash build.py at its bare ``read_text()`` calls.
"""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GEN = ROOT / "generator" / "scripts"


class GeneratorEncodingTest(unittest.TestCase):
    def test_no_bare_read_text(self):
        for path in sorted(GEN.glob("*.py")):
            src = path.read_text(encoding="utf-8")
            self.assertNotIn(".read_text()", src, f"{path.name}: read_text() without encoding")

    def test_build_reads_bom_json(self):
        import json
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "x.json"
            p.write_bytes(b"\xef\xbb\xbf" + json.dumps({"a": "ş"}, ensure_ascii=False).encode("utf-8"))
            self.assertEqual(json.loads(p.read_text(encoding="utf-8-sig")), {"a": "ş"})
            src = (GEN / "build.py").read_text(encoding="utf-8")
            self.assertTrue(re.search(r'"manifest\.json"\)\.read_text\(encoding="utf-8-sig"\)', src))


if __name__ == "__main__":
    unittest.main()
