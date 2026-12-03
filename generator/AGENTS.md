# generator/

## Purpose
- The `personal-university` opencode skill that rebuilds `site/` from a template plus course data.
- Keeps the site builder self-contained so it can be reused for a different project.
- The single source of truth for the skill. Installed skill folders hold only a pointer `SKILL.md` written by `scripts/link_skill.py`; never copy or edit generator files there.

## Ownership
- `scripts/build.py` — the entry point. Copies `site-template/` into `site/`, injects `university.json` branding, bundles every course that has a `data/<slug>/manifest.json` into `site/data.js`, writes `index.html`, `manifest.webmanifest`, and `sw.js`, compresses chapter infographics, and zips each `extensions/<name>/` into `site/downloads/<name>.zip`.
- `site-template/crest.svg`, `site-template/favicon.svg`, `site-template/icons/*.png` — the brand emblem (an open book with light behind it), written by `scripts/render_brand_icons.py` from one geometry; `app.js`'s `crest()` carries the same coordinates and `tests/test_brand.py` compares them.
- `scripts/common.py` — shared project/course helpers, incl. the grounding helpers `source_tier`, `excluded_from_grounding`, `with_authority`, `grounding_rules` that read `university.json` → `grounding`, the `notebook_source_id()` rule that maps a state source to the id NotebookLM knows (`nlm_id`, else the source's own `id`), the `Lock` that keeps a single pipeline runner per project, and `find_cli`/`require_cli` that locate the `notebooklm` CLI without hardcoded machine paths.
- `scripts/quiz_types.py` — the canonical list of quiz question types (`GRADED`, `KNOWN`); `qa.py` and `scripts/check_quiz_answers.py` both import it, and a test asserts it matches the site's `GRADED` set in `app.js`.
- `scripts/pipeline.py`, `preflight.py`, `qa.py`, `redo.py`, `sheet.py` — full generation, validation, and contact-sheet tooling. Its `flashcards` stage is a chat ask per chapter (no Studio credit) that writes `data/<slug>/flashcards.json`, the deck `scripts/build_study_app.py` turns into the standalone app.
- `scripts/add_course.py`, `new_project.py` — scaffold a course or a new project. `add_course.py --offline`
  writes `data/<slug>/{state,study_plan,manifest}.json` so `build.py` lists a hand-written course before
  any NotebookLM run.
- `build.py` sets `course.app` (`apps/<slug>.html`) only when `scripts/build_study_app.py` has already written that file; the course page shows its "Çalışma uygulaması" button from it. `build.py` never writes or deletes `site/apps/`.
- `build.py` copies `courses.json[slug].vize_chapters` to `course.vizeChapters`; `defaultUnits()` in `app.js` uses it as the default vize scope.
- `chapter_audio()` in `build.py` reads `data/<slug>/audio.json` and adds `course.audio` for MP3s that exist under `site/audio/<slug>/`; `offline_packs()` exposes them as the separate `<slug>-ses` pack.
- `scripts/link_skill.py` — replaces an installed skill folder's copy with a pointer `SKILL.md` to this folder. Stops if a file there matches neither `generator/` now nor any git-history version (or `PRE_IMPORT_BLOBS`, the pre-PR #2 copy); moves the old copy to `.opencode/skill-backups/`, keeps `Install/`. `tests/test_link_skill.py`.
- `scripts/okunus.py` — builds `data/<slug>/okunus.json` (Arabic-script → Latin reading) for tap-to-pronounce.
- `site-template/` — the SPA source that becomes `site/`: `app.js`, `boot.js`, `index.html`, `styles.css`, `interactive.js`, `sw.js`, `manifest.webmanifest`, `favicon.svg`, `fonts/`, `icons/`, `vendor/`.
- `site-template/vendor/katex/` — vendored KaTeX 0.16.9 (`katex.min.js`, `katex.min.css`, `contrib/auto-render.min.js`, 20 `fonts/*.woff2`, plus its MIT `LICENSE`). It is the only third-party code the site loads and it loads from our own origin, so the CSP keeps `script-src 'self'` and math still works offline. `scripts/vendor_katex.py` downloads and verifies it against pinned SHA-256 digests; `build.py` copies the folder to `site/vendor/` but keeps it out of the service-worker shell (`VENDOR_DIRS`, not `SHELL_DIRS`), because no content contains a formula and 550 KB of dead precache would be wasted.
- `README.md`, `INSTALL_PROMPT.md` — upstream skill docs.
- `notebooklm-prompt.md` — the generator reduced to one NotebookLM brief (`py -3 scripts/build_notebooklm_prompt.py` writes it): a data summary to upload as a notebook source plus the `make me a site` chat prompt. It is an experiment input, not part of the build, and it is regenerated rather than hand-edited.

## Local Contracts
- Run from the repo root: `py -3 generator/scripts/build.py .` (Python 3.8+ stdlib; Pillow only to compress new PNGs).
- The template supports both content paths: `HAS_NOTEBOOK` (any course with `notebook`) and `HAS_QUIZ` gate
  every NotebookLM credit and the "pass the exam" sentence, so a hand-written project never advertises a
  notebook it does not have. Keep new copy behind the same flags.
- A course without questions has no quiz path: the course page hides the "Final (oyun)" button and
  the "Sınav" row, the last chapter drops "Sınavı çöz", and `#/course/<slug>/quiz` renders
  `viewNoQuiz()` instead of an empty game. That is the normal state of a hand-written draft, not a
  bug; `tests/test_site_copy.py` locks the gates. The exam hub disables its final and summer cards
  the same way, and the mixed test page keeps its start button disabled while the pool is empty.
- `add_course.py --offline` writes the data files only when they are missing, so it can be re-run after the
  chapters are written. Such a course is `mode: "manual"` with `notebook_url: ""`; `build.py` treats it as a
  `sources` course and the site hides the NotebookLM buttons for it.
- `grounding` in `university.json` ranks source kinds (`tiers`: `label`, `note`, `types`, `titles`, `exclude_titles`; first = textbook) and adds prompt `rules`. The `pipeline.py` ground, quiz and infographic stages append `grounding_rules()` to their prompts and add the textbook to a chapter that has none. It is build-time only and stays out of `public_config`.
- A tier's `exclude_titles` marks sources that share its type without sharing its authority (third-party write-ups, personal screenshots, uploads of other people's slides). `excluded_from_grounding()` drops them from the source list: ranking them below every tier is not enough, because they would still be handed to NotebookLM with `-s` and end up cited in the notes. The `plan` stage does not offer them to the model either, so they never reach a chapter's source list.
- `public_config` in `build.py` whitelists the `university.json` keys that reach `window.UNIVERSITY` (incl. `exams`, `grading`, `forecast`); a new config key must be added there. `forecast.snapshots` is not whitelisted from the file: `forecast_snapshots()` reads `data/forecasts/<exam-id>.json`, keeps the in-scope units and the exam metadata as a small card, skips `-sonuc.json`/`backtest.json` and broken files, and merges the cards into `forecast` so `#/sikcikan` and `#/puan` show the frozen prediction.
- `university.json` holds the brand (`name`, `shortName`, `tagline`, `issuer`, `codePrefix`) and the build fills `{{NAME}}`, `{{SHORT}}`, `{{TAGLINE}}` into `index.html` and the PWA manifest from it. `storageKey` is the learners' local-progress key: it stays stable across a rename, so changing the brand never wipes a reader's progress.
- `build.py` reads `university.json`, `courses.json`, and `data/<slug>/`; it does **not** read `okf/` or `coursegraph/index/`.
- `SHELL_FILES` in `build.py` lists the PWA app shell hashed into `sw.js`: `index.html`, `boot.js`, `styles.css`, `app.js`, `data.js`, `interactive.js`, `coursegraph.js`, `graphx.js`, `past_exams.js`, `unit_quizzes.js`, `okuma.js`, `manifest.webmanifest`, `favicon.svg`. Adding a new lazy bundle means adding it here too. `chat.js` is the exception: it is a 0.3 MB corpus only the question page needs, so the shell leaves it out and the offline page offers it as its own `soru` pack (`OFFLINE.packs["soru"]`).
- Cache busting uses a single `{{V}}` token stamped into `index.html`, `styles.css?v=`, and `sw.js`. A changed `sw.js` installs a new `pu-shell-<V>` shell and calls `skipWaiting`, so the version takes over at once; `activate` then deletes the old shell and calls `clients.navigate` on every open window, so even a tab running an older `app.js` is reloaded instead of staying on stale code. A window that reports a running session (`PU_UPDATE` → `{busy:true}`) is skipped: `app.js` keeps the update queued and reloads when the session ends. `app.js` also keeps a one-second `controllerchange` reload as the fallback.
- `index.html` carries the Content-Security-Policy meta tag (GitHub Pages sends no custom headers): `script-src 'self'` and nothing else — the site has no third-party script source, KaTeX ships in `vendor/katex/`. Inline `<script>` is forbidden, so the theme/reading boot lives in the external `boot.js` loaded in `<head>`, the zoom popup binds its controls from `app.js` in the opener window, and `ensureKatex()` appends a `<script>`/`<link>` pair under `vendor/katex/` only when a page actually contains a formula. Keep new behavior in external files.
- `build.py` writes a **stub** for a shell bundle that does not exist yet, so a fresh build never 404s.
- `pipeline.py flashcards` sends one `ask` per chapter limited to that chapter's sources (`notebook_source_id()` picks the `-s` id: a local key such as `osm1-kitap-1` is sent as its `nlm_id`, a state that writes no `nlm_id` as its own `id`) and asks for `CARDS_PER_CHAPTER` term/definition cards as JSON; `parse_cards()` repairs the model's invalid escapes the same way the plan stage does, drops an empty, oversized or duplicate front, and the stage skips a chapter that already has cards unless `--force` (which replaces that chapter's cards).
- `pipeline.py` keeps the plan ask under `MAX_PLAN_PROMPT` characters: NotebookLM's chat rejects a prompt that is too long (around 6000 characters for a multi-line prompt), so the source listing is shortened when a course has many sources. The model answers with the source numbers, so the titles only have to stay recognisable.
- The plan answer is JSON the model writes by hand, and it sometimes escapes characters JSON does not allow (`"CDB\$ROOT"`). `fix_json_escapes()` in `pipeline.py` drops those escapes before parsing; the valid ones (`\\`, `\"`, `\n`, `\uXXXX`) are kept, and a leftover `\$` in the text is repaired by `clean()` in `build.py`.
- `pipeline.py ground --chapters 5,6 --force` re-asks the listed chapters even when they already have notes; `--chapters` alone limits the stage, `--force` overwrites.
- An infographic's header comes from `chapter_header()`: the course's language decides the word ("Chapter" / "Bölüm"), and a title that already carries it ("Bölüm 1: …") is used as it is so the number is not repeated.
- `build.py`'s `clean()` prepares NotebookLM text for the site: it drops citation markers (numbered `[1]`, `[2-4]`, `[1, 3]` and by-title `[Recovering Tables and Table Partitions]`), restores a product identifier whose `$` NotebookLM wrote as a LaTeX escape (`V\\(CLUSTER_INTERCONNECTS` → `V$CLUSTER_INTERCONNECTS`), and keeps markdown links, the reference list and real LaTeX. It runs on `notes`, `summary` and `objectives` — every field the site renders.
- `build.py` writes each course's `language` ("tr"/"en") into `data.js`, taken from `courses.json` → `config.language` (`language_code()` in `common.py`). The site reads it for the read-aloud voice (`voiceFor()` in `app.js` picks the voice of that language; the Ottoman Turkish word reading stays Turkish) and for the `lang` attribute on the notes, so a screen reader reads English notes in English.- `common.Lock` creates `.pipeline.lock` with `O_CREAT|O_EXCL` (atomic everywhere) and clears a leftover file only after checking the recorded pid with `_pid_alive`. `_pid_alive` uses `os.kill(pid, 0)` on POSIX and `OpenProcess`/`GetExitCodeProcess` on Windows, where `os.kill(pid, 0)` is a `CTRL_C_EVENT` and raises `WinError 87` for a dead pid.

## Work Guidance
- Change SPA behavior or styling in `site-template/`, then rebuild — do not hand-edit the generated `site/` copy (see `site/AGENTS.md`).
- `site-template/interactive.js` is course data the builder does not overwrite; the other template JS files are pure code.

## Verification
- Rebuild and confirm `site/` regenerates cleanly: `py -3 generator/scripts/build.py .`
- `py -3 -m unittest discover -s tests` guards the site bundle contracts the build depends on.
- `py -3 scripts/vendor_katex.py --check` confirms the vendored KaTeX files still match their pinned digests.

## Child DOX Index
- None. `site-template/` is the SPA source described under Ownership; its behavior/styling rules live in `site/AGENTS.md`.
