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


class DataJsonEncodingTest(unittest.TestCase):
    def test_data_json_has_no_bom(self):
        for path in sorted((ROOT / "data").rglob("*.json")):
            with self.subTest(path=str(path.relative_to(ROOT))):
                self.assertNotEqual(path.read_bytes()[:3], b"\xef\xbb\xbf", f"{path.name}: leading BOM")

    def test_exam_extractors_write_plain_utf8(self):
        # Reading an existing file with a BOM (read_text(encoding="utf-8-sig"))
        # is fine; only writing one back with a BOM is a bug.
        for name in ("extract_ataturk_exams.py", "extract_turk_dili_exams.py"):
            src = (ROOT / "scripts" / name).read_text(encoding="utf-8")
            for i, line in enumerate(src.splitlines(), 1):
                if 'encoding="utf-8-sig"' in line and "read_text" not in line:
                    self.fail(f"{name}:{i}: writes past_exams.json with a BOM")


if __name__ == "__main__":
    unittest.main()
