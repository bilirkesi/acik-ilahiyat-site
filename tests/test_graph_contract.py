"""CourseGraph site export contract tests (no network, stdlib only)."""
from __future__ import annotations

import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _load_js_global(path: Path, name: str) -> dict:
    s = path.read_text(encoding="utf-8").strip()
    marker = f"window.{name} = "
    i = s.find(marker)
    assert i >= 0, path
    payload = s[i + len(marker):]
    if payload.endswith(";"):
        payload = payload[:-1]
    return json.loads(payload)


class TestGraphContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.cg = _load_js_global(ROOT / "site" / "coursegraph.js", "CG")
        cls.cgx = _load_js_global(ROOT / "site" / "graphx.js", "CGX")

    def test_cg_items_have_required_fields(self) -> None:
        required = {"id", "type", "title", "course", "href", "hay", "snippet"}
        seen = set()
        for it in self.cg["items"]:
            self.assertEqual(required - set(it.keys()), set(), it.get("id"))
            self.assertTrue(it["id"])
            self.assertNotIn(it["id"], seen, f"duplicate id: {it['id']}")
            seen.add(it["id"])

    def test_cg_edges_reference_known_items(self) -> None:
        ids = {it["id"] for it in self.cg["items"]}
        for src, dsts in self.cg["edges"].items():
            self.assertIn(src, ids, src)
            for dst in dsts:
                self.assertIn(dst, ids, f"{src} -> {dst}")

    def test_cgx_checks_and_refs_are_consistent(self) -> None:
        checks = self.cgx["checks"]
        self.assertIsInstance(checks, list)
        for c in checks:
            self.assertTrue(c.get("s"))
            self.assertTrue(c.get("d"))
        for qid, idxs in self.cgx.get("q", {}).items():
            self.assertTrue(qid)
            for i in idxs:
                self.assertGreaterEqual(i, 0)
                self.assertLess(i, len(checks), qid)
        for slug, chapters in self.cgx.get("ch", {}).items():
            for ch, idxs in chapters.items():
                int(ch)
                for i in idxs:
                    self.assertLess(i, len(checks))

    def test_cgx_concepts_have_valid_shape(self) -> None:
        seen = set()
        for row in self.cgx.get("k", []):
            self.assertTrue(row.get("s"))
            self.assertIsInstance(row.get("c"), int)
            self.assertTrue(row.get("t"))
            key = (row["s"], row["c"], row["t"])
            self.assertNotIn(key, seen, key)
            seen.add(key)
            for qid in row.get("q", []):
                self.assertIsInstance(qid, str)
                self.assertTrue(qid)
            for z in row.get("z", []):
                self.assertEqual(len(z), 3)
                self.assertTrue(all(isinstance(v, int) for v in z))

    def test_graph_coverage_script_runs(self) -> None:
        r = subprocess.run([sys.executable, str(ROOT / "scripts" / "graph_coverage.py")], cwd=ROOT,
                           capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("== islam-mezhepleri-tarihi", r.stdout)

    def test_graph_coverage_priority_and_match_audit(self) -> None:
        r = subprocess.run([sys.executable, str(ROOT / "scripts" / "graph_coverage.py"), "--priority", "--match-audit", "--strict"],
                           cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("priority (final-share", r.stdout)
        self.assertIn("match-audit:", r.stdout)


if __name__ == "__main__":
    unittest.main()
