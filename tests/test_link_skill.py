"""generator/scripts/link_skill.py: kurulu skill klasörünü repodaki generator/'a bağlar."""
from __future__ import annotations

import datetime as dt
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "generator" / "scripts"))

import link_skill  # noqa: E402


def _write(p: Path, text: str):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(text.encode("utf-8"))


class LinkSkillTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.gen = self.tmp / "repo" / "generator"
        _write(self.gen / "SKILL.md", "---\nname: personal-university\ndescription: d\n---\n\n# Real\n")
        _write(self.gen / "scripts" / "build.py", "print('new')\n")
        self.skill = self.tmp / "NotebookProjects" / ".opencode" / "skills" / "personal-university"
        self.old = {"scripts/build.py": link_skill._blob_id(b"print('old')\n")}
        self.log = []

    def history(self, rel):
        return {self.old[rel]} if rel in self.old else set()

    def run_link(self, **kw):
        return link_skill.link(self.skill, self.gen, history=self.history,
                               now=dt.datetime(2026, 11, 28, 12, 0, 0), log=self.log.append, **kw)

    def test_stale_copy_moves_to_backup_and_pointer_is_written(self):
        _write(self.skill / "SKILL.md", "---\nname: personal-university\ndescription: d\n---\n\n# Real\n")
        _write(self.skill / "scripts" / "build.py", "print('old')\r\n")   # CRLF on Windows
        _write(self.skill / "Install" / "notes.txt", "mine")
        self.assertEqual(self.run_link(), 0)
        backup = self.skill.parent.parent / "skill-backups" / "personal-university-20261128-120000"
        self.assertTrue((backup / "scripts" / "build.py").is_file())
        self.assertFalse((self.skill / "scripts").exists())
        self.assertTrue((self.skill / "Install" / "notes.txt").is_file())   # owner's files stay
        md = (self.skill / "SKILL.md").read_text(encoding="utf-8")
        self.assertTrue(md.startswith("---\nname: personal-university\ndescription: d\n---\n"))
        self.assertIn(link_skill.MARKER, md)
        self.assertIn(self.gen.resolve().as_posix() + "/SKILL.md", md)
        # The backup sits outside skills/, so the agent never loads it as a second skill.
        self.assertNotIn("skills", backup.relative_to(self.tmp / "NotebookProjects" / ".opencode").parts)

    def test_skill_only_change_stops_without_touching_anything(self):
        _write(self.skill / "scripts" / "build.py", "print('edited only in the skill')\n")
        self.assertEqual(self.run_link(), 1)
        self.assertTrue((self.skill / "scripts" / "build.py").is_file())
        self.assertIn("  skill-only: scripts/build.py", self.log)
        self.assertEqual(self.run_link(force=True), 0)
        self.assertTrue(link_skill.is_pointer(self.skill))

    def test_dry_run_changes_nothing(self):
        _write(self.skill / "scripts" / "build.py", "print('new')\n")
        self.assertEqual(self.run_link(dry_run=True), 0)
        self.assertFalse(link_skill.is_pointer(self.skill))
        self.assertFalse((self.skill.parent.parent / "skill-backups").exists())

    def test_rerun_only_refreshes_the_pointer(self):
        self.assertEqual(self.run_link(), 0)
        self.assertEqual(self.run_link(), 0)
        self.assertEqual([p.name for p in self.skill.iterdir()], ["SKILL.md"])

    def test_real_pointer_uses_the_repo_frontmatter(self):
        md = link_skill.pointer_skill_md()
        self.assertTrue(md.startswith("---\nname: personal-university\n"))
        self.assertIn("generator/SKILL.md", md)


if __name__ == "__main__":
    unittest.main()
