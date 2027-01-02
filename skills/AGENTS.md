# skills/

## Purpose
Agent skills (Claude Code / opencode `SKILL.md` format) for content workflows that repeat across courses. Each skill is a folder with one `SKILL.md`; the steps it names run the repository's own scripts.

## Ownership
- `cizgi-roman/` — `SKILL.md` holds the flow, red lines and the book-comparison gate (step 5); `panel.md` (Flow, FLUX.2 klein, panel download and eye check), `ses.md` (local Chatterbox audio, the noise gate, the Colab/Gemini path) and `video.md` are read only at their step. Turns a textbook unit into comic strips (`data/<slug>/cizgi.json` with `kural`/`tuzaklar`/`ozet` + textless WebP panels, optional Gemini TTS audio) shown at `#/course/<slug>/cizgi/<unit>`. Data contract: `data/AGENTS.md`; scripts: `scripts/cizgi_flow_prompts.py` (image prompts, `--video` for Flow/Veo clips), `scripts/cizgi_panel_ekle.py`, `scripts/cizgi_ses_colab.py`, `scripts/cizgi_ses_yerel.py` (no-API local TTS), `scripts/cizgi_ses_duzelt.py` (re-voice one balloon), `scripts/cizgi_ses_ekle.py`, `scripts/cizgi_video.py` (strips → 9:16 MP4 with their MP3).
- `ders-olustur/` — end-to-end workflow for adding a new AÖF İlahiyat course (or scaffolding one): `courses.json` entry, `data/<slug>/` skeleton (`manifest/state/study_plan`), NotebookLM source/grounding setup, content generation (notes/chat/audio/quizzes/past exams), build/export/graph/OKF, and verification. Data contracts: `data/AGENTS.md`, `generator/AGENTS.md`; scaffolder: `generator/scripts/add_course.py`.

## Local Contracts
- Registered in `opencode.json` (`"skills": ["./skills"]`), so the agent loads each skill by its directory-name ID through the `skill` tool (`cizgi-roman`) instead of reading `SKILL.md` manually; config reloads live, no restart needed.
- A skill describes a workflow; it does not duplicate data contracts. When a script or data format a skill names changes, update the skill in the same change.
- Skills are written in Turkish (the owner's working language); file and script names stay as they are in the repo.
- `cizgi-roman/` (all four files) is also saved as the owner's claude.ai skill; when any of them changes, give the owner the same four files (and refresh any local copy kept outside the repo) to upload as a skill update.
- Commands in skills are written for Windows (`py -3`); cloud sessions run the same scripts with `python3`.

## Verification
- `py -3 -m unittest discover -s tests -p "test_cizgi.py"` checks every course's `cizgi.json` against the rules `cizgi-roman` relies on (single-module `tests.test_cizgi` import fails: `tests/` is not on `sys.path` outside discovery).
