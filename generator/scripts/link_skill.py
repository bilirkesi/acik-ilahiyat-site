"""Point an installed `personal-university` skill at this repo's generator/.

The repo's generator/ is the single source of truth. An agent's skill folder
(opencode: NotebookProjects/.opencode/skills/personal-university) used to hold a
full copy, which drifted. This script replaces that copy with a one-file pointer
SKILL.md that tells the agent to use generator/ in this checkout, so there is
nothing left to keep in sync: `git pull` updates the skill too.

    py -3 generator/scripts/link_skill.py                 # default opencode skill folder
    py -3 generator/scripts/link_skill.py --skill-dir D:/x/personal-university
    py -3 generator/scripts/link_skill.py --dry-run       # only report

Safety: before touching anything it checks every file in the skill folder. A
file that equals generator/ now, or equals any version generator/ ever had in
git history, is a stale copy and safe to move away. Any other file is a change
that only lives in the skill; the script stops and lists it, so it can be
brought into the repo first (or pass --force after doing so). Nothing is
deleted: the old copy moves to .opencode/skill-backups/<name>-<time>/, outside
the skills folder so the agent does not load it as a second skill. Folders in
KEEP (the owner's own notes, e.g. Install/) stay where they are.
"""
from __future__ import annotations

import argparse
import datetime as _dt
import hashlib
import re
import shutil
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
GENERATOR = REPO / "generator"
MARKER = "<!-- personal-university:pointer -->"
KEEP = {"Install"}           # owner's own files, not part of the generator
IGNORE = {"__pycache__"}
# The skill copy as it was on the owner's PC before PR #2 imported it. These two files
# never reached git; on 2026-11-28 they were diffed against PR #2 and every line of them
# is in the repo (PR #2 only added the bookUnits code and the README header).
PRE_IMPORT_BLOBS = {
    "README.md": {"358cae9524ab0f30908c8ba81f542cd49e5baae9"},
    "scripts/build.py": {"63f6c33de4f760c07831d7c60673d20fbf371826"},
}


def default_skill_dir(repo: Path = REPO) -> Path:
    """NotebookProjects/.opencode/skills/personal-university next to the checkout."""
    return repo.parent / ".opencode" / "skills" / "personal-university"


def _norm(data: bytes) -> bytes:
    return data.replace(b"\r\n", b"\n")


def _blob_id(data: bytes) -> str:
    """git's blob id for these bytes (after CRLF -> LF)."""
    data = _norm(data)
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def history_blobs(rel: str, repo: Path = REPO) -> set:
    """Every blob id generator/<rel> ever had in git history (empty without git)."""
    path = f"generator/{rel}"
    try:
        out = subprocess.run(
            ["git", "-C", str(repo), "log", "--all", "--format=%H", "--", path],
            capture_output=True, text=True, check=True).stdout.split()
    except (OSError, subprocess.CalledProcessError):
        return set()
    blobs = set()
    for commit in out:
        r = subprocess.run(["git", "-C", str(repo), "rev-parse", "-q", "--verify", f"{commit}:{path}"],
                           capture_output=True, text=True)
        if r.returncode == 0:
            blobs.add(r.stdout.strip())
    return blobs


def skill_files(skill_dir: Path):
    """Relative posix paths of the generator files in the skill folder."""
    for p in sorted(skill_dir.rglob("*")):
        rel = p.relative_to(skill_dir)
        if not p.is_file() or rel.parts[0] in KEEP or IGNORE & set(rel.parts):
            continue
        yield rel.as_posix()


def classify(skill_dir: Path, generator: Path = GENERATOR, history=history_blobs):
    """Split skill files into (same, stale, own).

    same  = identical to generator/ now
    stale = identical to an older generator/ version (safe to drop)
    own   = exists only in the skill: must be brought into the repo first
    """
    same, stale, own = [], [], []
    for rel in skill_files(skill_dir):
        data = (skill_dir / rel).read_bytes()
        cur = generator / rel
        if cur.is_file() and _norm(cur.read_bytes()) == _norm(data):
            same.append(rel)
        elif _blob_id(data) in PRE_IMPORT_BLOBS.get(rel, set()) | history(rel):
            stale.append(rel)
        else:
            own.append(rel)
    return same, stale, own


def pointer_skill_md(generator: Path = GENERATOR) -> str:
    """The pointer SKILL.md: the real frontmatter plus a redirect to generator/."""
    real = (generator / "SKILL.md").read_text(encoding="utf-8")
    m = re.match(r"---\n.*?\n---\n", real.replace("\r\n", "\n"), re.S)
    front = m.group(0) if m else "---\nname: personal-university\n---\n"
    g = generator.resolve().as_posix()
    r = generator.resolve().parent.as_posix()
    return f"""{front}{MARKER}

# Personal University (pointer)

This skill's files live in the acik-ilahiyat-site repo, not in this folder:

    {g}

1. Update the checkout first if it is clean: `git -C "{r}" pull --ff-only`.
   If it has local changes or the pull fails, carry on with what is there and tell the user.
2. Read `{g}/SKILL.md` and follow it.
3. Wherever that file says `<skill>`, use `{g}`.

Never copy generator files back into this folder and never edit them here: change
`generator/` in the repo and open a PR. To re-create this pointer (for example after
moving the checkout), run `py -3 "{g}/scripts/link_skill.py"`.

Türkçe: Bu skill'in asıl dosyaları yukarıdaki repo klasöründedir. Değişiklikleri
yalnızca repodaki generator/ içinde yapın.
"""


def is_pointer(skill_dir: Path) -> bool:
    md = skill_dir / "SKILL.md"
    return md.is_file() and MARKER in md.read_text(encoding="utf-8", errors="replace")


def link(skill_dir: Path, generator: Path = GENERATOR, *, force=False, dry_run=False,
         history=history_blobs, now=None, log=print) -> int:
    skill_dir = Path(skill_dir)
    if is_pointer(skill_dir):
        if not dry_run:
            (skill_dir / "SKILL.md").write_text(pointer_skill_md(generator), encoding="utf-8")
        log(f"Already a pointer; refreshed {skill_dir / 'SKILL.md'}")
        return 0

    moved = []
    if skill_dir.exists():
        same, stale, own = classify(skill_dir, generator, history)
        log(f"{skill_dir}: {len(same)} same as repo, {len(stale)} older repo versions, {len(own)} skill-only")
        for rel in own:
            log(f"  skill-only: {rel}")
        if own and not force:
            log("Stopped: bring the skill-only files into generator/ first, then re-run (or pass --force).")
            return 1
        moved = [p for p in sorted(skill_dir.iterdir()) if p.name not in KEEP]

    stamp = (now or _dt.datetime.now()).strftime("%Y%m%d-%H%M%S")
    backup = skill_dir.parent.parent / "skill-backups" / f"{skill_dir.name}-{stamp}"
    if dry_run:
        log(f"Dry run: would move {len(moved)} entries to {backup} and write the pointer SKILL.md")
        return 0
    if moved:
        backup.mkdir(parents=True, exist_ok=True)
        for p in moved:
            shutil.move(str(p), str(backup / p.name))
        log(f"Moved the old copy to {backup}")
    skill_dir.mkdir(parents=True, exist_ok=True)
    (skill_dir / "SKILL.md").write_text(pointer_skill_md(generator), encoding="utf-8")
    log(f"Wrote pointer {skill_dir / 'SKILL.md'} -> {generator.resolve()}")
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--skill-dir", type=Path, default=default_skill_dir(),
                    help="installed skill folder (default: %(default)s)")
    ap.add_argument("--force", action="store_true", help="move skill-only files to the backup too")
    ap.add_argument("--dry-run", action="store_true", help="only report what would happen")
    a = ap.parse_args(argv)
    return link(a.skill_dir, force=a.force, dry_run=a.dry_run)


if __name__ == "__main__":
    sys.exit(main())
