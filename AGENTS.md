# DOX framework
- DOX is highly performant AGENTS.md hierarchy installed here
- Agent must follow DOX instructions across any edits
## Core Contract
- AGENTS.md files are binding work contracts for their subtrees
- Work products, source materials, instructions, records, assets, and durable docs must stay understandable from the nearest applicable AGENTS.md plus every parent AGENTS.md above it
## Read Before Editing
1. Read the root AGENTS.md
2. Identify every file or folder you expect to touch
3. Walk from the repository root to each target path
4. Read every AGENTS.md found along each route
5. If a parent AGENTS.md lists a child AGENTS.md whose scope contains the path, read that child and continue from there
6. Use the nearest AGENTS.md as the local contract and parent docs for repo-wide rules
7. If docs conflict, the closer doc controls local work details, but no child doc may weaken DOX

Do not rely on memory. Re-read the applicable DOX chain in the current session before editing.
## Update After Editing
Every meaningful change requires a DOX pass before the task is done.

Update the closest owning AGENTS.md when a change affects:
- purpose, scope, ownership, or responsibilities
- durable structure, contracts, workflows, or operating rules
- required inputs, outputs, permissions, constraints, side effects, or artifacts
- user preferences about behavior, communication, process, organization, or quality
- AGENTS.md creation, deletion, move, rename, or index contents

Update parent docs when parent-level structure, ownership, workflow, or child index changes. Update child docs when parent changes alter local rules. Remove stale or contradictory text immediately. Small edits that not change behavior or contracts may leave docs unchanged, but the DOX pass still must happen.
## Hierarchy
- Root AGENTS.md is the DOX rail: project-wide instructions, global preferences, durable workflow rules, and the top-level Child DOX Index
- Child AGENTS.md files own domain-specific instructions and their own Child DOX Index
- Each parent explains what its direct children cover and what stays owned by the parent
- The closer a doc is to the work, the more specific and practical it must be
## Child Doc Shape
- Create a child AGENTS.md when a folder becomes a durable boundary with its own purpose, rules, responsibilities, workflow, materials, or quality standards
- Work Guidance must reflect the current standards of the project or user instructions; if there are no specific standards or instructions yet, leave it empty
- Verification must reflect an existing check; if no verification framework exists yet, leave it empty and update it when one exists

Default section order:
- Purpose
- Ownership
- Local Contracts
- Work Guidance
- Verification
- Child DOX Index
## Style
- Keep docs concise, current, and operational
- Document stable contracts, not diary entries
- Put broad rules in parent docs and concrete details in child docs
- Prefer direct bullets with explicit names
- Do not duplicate rules across many files unless each scope needs a local version
- Delete stale notes instead of explaining history
- Trim obvious statements, repeated rules, misplaced detail, and warnings for risks that no longer exist
## OKF Pass
Every change to course content requires an OKF pass before the task is done, the same way every meaningful change requires a DOX pass.

Run it when a change touches `courses.json`, `universities.json`, `data/<slug>/`, `site/interactive.js`, `site/assets/<slug>/`, `site/audio/<slug>/`, or `scripts/export_okf.py`:
1. Re-export: `py -3 scripts/export_okf.py`
2. Drop files whose only change is the `generated:` timestamp (`git diff -I 'generated: '` shows none), and drop the `log.md` entry when nothing else changed
3. If new course data has no OKF page yet, extend `scripts/export_okf.py` rather than hand-writing pages under `okf/`
4. Commit the remaining `okf/` changes with the content change

Rules for the bundle itself live in `okf/AGENTS.md`.
## Closeout
1. Re-check changed paths against the DOX chain
2. Update nearest owning docs and any affected parents or children
3. Refresh every affected Child DOX Index
4. Remove stale or contradictory text
5. Run the OKF pass when course content changed
6. Run existing verification when relevant
7. Report any docs intentionally left unchanged and why
## User Preferences
- Language: reply to the user in Turkish; keep code identifiers, commit messages, and this doc hierarchy in English.
- Prefer stdlib-only Python. Do not add a dependency (pytest, Pillow, …) unless the task cannot be done with the standard library.
- Prefer editing existing files over creating new ones; make the fewest changes that address the request.
- OKF and DOX passes are the owner's top priority: never mark a task done without them (mechanics live in the OKF Pass / DOX Pass sections).
- Proceed with multi-step workflows without asking for approval at each step, and commit and push freely (standing approval granted 2026-12-21); still report what was done.
- **Never lose local work to a branch operation.** A `checkout`/`switch`/`pull` over a dirty tree discards uncommitted edits silently (the 2026-12-25 incident dropped local `data/*/cizgi.json` work; it survived only because a `yerel-yedek-<date>` branch had committed it first). Before switching or pulling: commit local changes to a backup branch (or `git stash`), and never run `git checkout -- <file>` on files whose content still matters. Audit a backup branch with a three-way compare against its merge-base (`main` unchanged = backup-only content) before treating it as redundant.
## Project
- Name: Açık İlahiyat Üniversitesi — a free, static study site for the AÖF (Anadolu Üniversitesi) and İÜ İlahiyat associate-degree courses.
- **Scope**: this repository publishes the İlahiyat courses (Türk Dili I, Atatürk İlkeleri ve İnkılap Tarihi I, İslam Mezhepleri Tarihi, Osmanlı Türkçesi I) and is self-contained: it carries its own `generator/`, `scripts/`, `coursegraph/`, `extensions/` and `tests/`. The Oracle/IFS training programme is published from a separate repository (`bilirkesi/acik-akademi`). The two repositories are independent: nothing is synchronised between them.
- Runtime: **no backend**. `site/` is a static SPA (hash router) served from any static host. All data ships as JS bundles that assign to `window.*`.
- Source of truth for configuration: `university.json` (branding, `storageKey`, colors, exam dates, AÖF grading, `forecast` written by `scripts/exam_forecast.py`, `grounding` for NotebookLM generation, `talep`, `noindex`, `googleSiteVerification`), `courses.json` (the four İlahiyat courses), `universities.json`.
- The emblem (an open book with light behind it) is written by `scripts/render_brand_icons.py` into `favicon.svg`, `crest.svg` and the PWA icons; `app.js`'s `crest()` carries the same coordinates and `tests/test_brand.py` compares them. `storageKey` stays as it is: it is the learners' local-progress key and must not change with the name.
- `courses.json[course].vize_chapters` (optional) is the default vize scope in chapter numbers; without it the site, `#/deneme` and `scripts/exam_forecast.py` take the first half of the chapters. `islam-mezhepleri-tarihi` sets all six: its past vizes cover AÖF units 1-5, and unit 5 spans chapters 5-6 (`book_checks.json`).
- `courses.json[course].kitap_on_sayfa` (optional) is the number of front-matter pages in the course's AÖF textbook PDF: printed page = PDF page − `kitap_on_sayfa`. Comic and book-check work cites printed pages; `tests/test_cizgi.py` `TestCizgiCompleteness` requires it for every course with comics (a course not yet measured goes into `ON_SAYFA_YOK`). Values: Türk Dili 12, Mezhepler 10, Osmanlıca 8, Atatürk 10 (Atatürk measured 2027-01-02 from a text export of the PDF: every one of its 221 pages that prints a page number gives PDF page − printed page = 10).
- A course overrides the university-wide settings it needs in `courses.json[course].config`: the `language` and `audience` of its material, how many `chapters` it has, and its own `grounding` (source ranking and prompt rules). `load_university(root, course)` applies the override; `pipeline.py`, `audit_sources.py` and `generate_chapter_audio.py` use it, so a course can be built in another language or on another source hierarchy.
- Source of truth for course content: `data/<slug>/` (see `data/AGENTS.md`).
- Nothing is asked of NotebookLM at request time: `#/soru` retrieves locally from `site/chat.js` (built from `data/<slug>/chat.json`). In the courses listed in `university.json` `ai.courses`, an optional "Yapay zekâyla cevapla" card runs a small model in the learner's browser (WebLLM + Qwen3.5, WebGPU) over those retrieved answers only; no server sees the question.
- Study materials are generated from NotebookLM notebooks fed with AÖF PDFs and YouTube lecture captions. Generation goes through the external `notebooklm` CLI from `notebooklm-py` (`py -3 -m pip install "notebooklm-py[browser]"`, then `notebooklm login` once); no Python module in this repo imports it, so the stdlib-only rule still holds. The `notebooklm` MCP server in `opencode.json` (`notebooklm-py[mcp]` extra, console script `notebooklm-mcp`) exposes the same account's notebooks to the agent — the source PDFs live there as notebook sources, which is how missing past-exam questions can be recovered without local PDFs.
- Python entry points are run as modules from the repo root (`py -3 -m coursegraph.…`) or as scripts (`py -3 scripts/….py`). On Windows the working launcher is `py -3`; `python` is not on PATH.
- Node.js is required to rebuild the graph and the OKF bundle: `dump_interactive()` shells out to `node` to read `site/interactive.js`. Python alone is not enough.
- `Prototip/` holds two single-file sites NotebookLM produced from `generator/notebooklm-prompt.md`: experiment records, not built or deployed. Change them through the brief first; compare them only through the frozen `data/forecasts/` data.
- License: GPL-3.0 (`LICENSE` at the repo root). The vendored `extensions/notebook-nest/` keeps its own GPL-3.0 notice.
- `README.md` is the entry point for newcomers: what the project is, how to run it, how the pieces fit together.
- Large local-only material lives in `artifacts/`, `assets/`, and `logs/`; all three are git-ignored. Never reference them as if they ship to the site. `data/artifacts/` holds only the tracked `catalog.json` the graph reads; larger local copies belong under the ignored `artifacts/` (e.g. `artifacts/poc/`).
- The Pages workflow builds `site/` from sources in CI (a stale committed copy can never ship), runs the unit suite and `scripts/verify_site.py` as a release gate, deletes `site/AGENTS.md` from the artifact, retries a failed deploy once, polls the live `pu-version` marker, and finally runs `scripts/smoke_live.py` to assert the live content carries the shipped fix markers and every sitemap URL answers 200. The committed `site/` is for local browsing only.
- The site loads no third-party script from another origin: KaTeX 0.16.9 and WebLLM 0.2.89 are vendored under `generator/site-template/vendor/` (pinned SHA-256 in `scripts/vendor_katex.py` / `scripts/vendor_webllm.py`) and copied to `site/vendor/`, so the CSP meta tag keeps `script-src 'self'` plus only `'wasm-unsafe-eval'` for the on-device model. The vendor folder is deliberately outside the service-worker shell.
- **Two question-id hashes, on purpose.** The site (`app.js` `hashStr`, mirrored by `coursegraph/sitekeys.py`) ids a question as FNV-1a 32-bit over UTF-16 code units, base36 (`f:<slug>:<h>`, `u:<slug>:<unit>:<h>`). The single-file study app (`scripts/build_study_app.py` `_qid`, mirrored by `extensions/notebooklm-study-app/core.js` `questionId`) uses djb2 32-bit over the UTF-8 bytes of the lowercased, whitespace-collapsed stem, base36. Learners' saved progress is keyed by these ids (site: `study.cards`; study app: its own `localStorage` key), and the two stores never share ids, so neither side may change its algorithm without a migration that maps old ids to new ones on load. Each pair is pinned by tests (`tests/test_coursegraph_extras.py`, `tests/test_study_app.py`). Aligning them is not planned (no learner-visible gain).
- **Backups are untrusted input.** A backup code arrives by WhatsApp, e-mail or file, so `restoreBackup` must go through `cleanBackup` (envelope `app === CONFIG.storageKey`, 8 MB limit, known course slugs only, numeric fields must be finite numbers, strings capped) and ask before merging. A new field in `study` that a view prints without `esc()` needs its type enforced there too (`tests/test_backup_restore.py`). The site also hides itself inside a cross-origin `<iframe>` (`boot.js`), because GitHub Pages cannot send `frame-ancestors`/`X-Frame-Options`.
- **One Turkish fold table.** `coursegraph/indexer.py` `TR_FOLD_MAP` (`ç ğ ı İ I ö ş ü → c g i i i o s u`, `â î û → a i u`) is the single Python table; `scripts/exam_forecast.py` and `scripts/update_notes_from_kitap.py` import it. In the site, `app.js` `CG_FOLD` is the single table: `TR_FOLD` (exam matching) is an alias of it and `chatNorm` (`#/soru`) uses it, folding *before* `toLowerCase()` because `"İ".toLowerCase()` is `"i̇"` (i + combining dot) and split `İslam` into `i` + `slam`. Never write a new fold table: import `TR_FOLD_MAP` / use `CG_FOLD`. `tests/test_turkish_fold.py` enforces this repo-wide.
## Known Gaps
- Source quality: no chapter is grounded on lecture captions alone (`py -3 scripts/audit_sources.py`). Material made before the grounding rules stays as it is; the rules apply to new generation only. `py -3 scripts/check_chat_corpus.py` is clean.
- `data/osmanlica-1`: most stems and options are Ottoman-script images, so units are written by hand: since 2026-12-21 every question in `past_exams.json` carries its `unit` (153 pinned at once — the four shuffled 2026-27 vize booklets via their stem/image map, the yaz sessions via the keyword labels with the `devâzdeh` Farsça-number question corrected to unit 5 from the book's Table 5.3). On 2026-12-22 all 600 labels were audited against the book's eight units and 38 questions were corrected (mec'ûl masdar and rubâî ism-i fâil to unit 7, cem'-i mükesser veznine unit 6, vav ile uzun û, gün adları and zel harfi to unit 5, edat eşleştirmeleri to unit 3, ism-i tafdîl and kök harfleri to unit 6, Mufâ'ale/İf'âl bâbı kök soruları to unit 8); `OSM_UNIT_KEYWORDS` in `coursegraph/past_exams.py` stays as the fallback for newly imported sessions. `past_exams_notes.json` keeps the per-question explanations. Only the cancelled `20202021-yaz-a` #4 has no unit (`TestOsmanlicaFinalUnits`).
- Past-exam unit labels in the three text courses come from `COURSE_UNIT_CONFIGS` keywords plus hand pins (`unit_source: manual` in `data/<slug>/past_exams.json`). Every final, summer-school and `turk-dili-1` vize question carries a unit; `TestFinalScopeUnits`, `TestTurkDiliVizeUnits`, `TestManualUnitPins`, `TestOrderLabelsFollowBook` and (for `osmanlica-1`) `TestOsmanlicaFinalUnits` fail if one is lost. Keyword rules:
  - Use long phrases, never short stems: short ones match inside other words (`kok` in `kökenli`, `ek` in `ekonomi`, `mi` in `mimari`, `ural` in other words).
  - After a keyword change, check that only the target questions moved (compare the unit split before and after).
  - `_apply_order()` reorders only vize booklets of at most 25 questions; manual pins are its anchors, and pins that decrease along the booklet switch it off. Final and summer questions the keywords miss stay unitless: pin them from the book.
  - `tests/test_golden_units.py` holds 30 book-verified question-unit pairs (unique stems, three text courses) and measures `classify_unit()` accuracy directly; it fails when the count drops below `MIN_CORRECT` (13/30 on 2026-12-22). Raise the floor only when a keyword change improves the rule.
  - Same-stem questions across sessions must share one unit: `py -3 scripts/unit_report.py --strict` lists conflicts and remaining `keywords`/`order` labels, and is a CI gate. On 2026-12-22 the conflicts in the three text courses were checked against the book and pinned (`turk-dili-1` 30 manual pins, `ataturk-ilkeleri-1` 67, `islam-mezhepleri-tarihi` 84); `TestBookUnitPinsAcrossCourses` guards the result. The same day every vize keyword label was audited against the book: the 2026-27 `turk-dili-1` vize booklets were pinned by their 15-question unit order, the vize labels outside the vize scope (units 5-8 in `turk-dili-1` and `ataturk-ilkeleri-1`) and other book-verified errors were pinned (`turk-dili-1` 400 manual / 967 keywords, `ataturk-ilkeleri-1` 525 / 788, `islam-mezhepleri-tarihi` 91 / 508 after the vize audit); the two out-of-scope final labels (`İngilizcenin etkisinin artmasına…`, unit 8) were pinned to unit 8. Every vize keyword label now falls inside the vize scope (TD/AIT units 1-4, islam 1-6).
  - `chat.json`: `islam-mezhepleri-tarihi` covers all 10 chapters (100 questions, generated 2026-12-22).
- Comic audio noise gate (`scripts/cizgi_ses_yerel.py --kontrol`, 2027-01-02): 82 of the 94 published strip recordings fail it (noise floor -70..-84 dB; only the gated `osmanlica-1` unit 7, `turk-dili-1` unit 4 and a few single strips pass). New recordings must pass; re-voicing the old ones is a separate decision for the owner.
- Content coverage (`py -3 scripts/content_coverage.py --gaps`): no gap for any course. Offline packs (`tests/test_offline_packs.py`): 32 MB quiet / 88 MB with audio (raised from 20/64 by the owner on 2026-12-28 to cover full comic + voice + chapter-audio coverage; earlier 50→64 on 2026-12-26). All audio is at the 48 kbps standard and the `islam-mezhepleri-tarihi` and `turk-dili-1` comic panels at WebP quality 75, so a pack over budget needs a budget decision, not more compression.
## Child DOX Index
- [coursegraph/](coursegraph/AGENTS.md) — knowledge-graph package: indexer, query layer, past-exam unit matching, MCP server, site search export.
- [data/](data/AGENTS.md) — per-course content: study plans, quizzes, exams, unit quizzes, past exams, learner state.
- [scripts/](scripts/AGENTS.md) — one-off and pipeline scripts that extract, generate, and export content.
- [generator/](generator/AGENTS.md) — the `personal-university` skill that rebuilds `site/` from a template plus course data.
- [site/](site/AGENTS.md) — generated static SPA output; understand which files are regenerated before touching them.
- [extensions/notebook-nest/](extensions/notebook-nest/AGENTS.md) — modified Notebook-Nest Chrome extension (GPL-3.0) that editors download from `#/eklenti` to folder NotebookLM sources.
- [extensions/notebooklm-study-app/](extensions/notebooklm-study-app/AGENTS.md) — Manifest V3 exporter that turns the open NotebookLM notebook into the same single-file study app `scripts/build_study_app.py` writes, entirely in the browser.
- [okf/](okf/AGENTS.md) — Open Knowledge Format v0.2 Markdown bundle exported from course data.
- [tests/](tests/AGENTS.md) — stdlib `unittest` suite over the graph, quiz data, and export scripts.
- [skills/](skills/AGENTS.md) — agent skills for repeatable content workflows (`cizgi-roman`: a book unit → comic strips on the site; `ders-olustur`: a new course end to end).
- [.claude/](.claude/) — Claude Code project skills (`dox`, `okf-generate`, `okf-consume`, `seo`, `accessibility`, `browser-qa`, `python-patterns`, `python-testing`) and agents (`seo-specialist`, `a11y-architect`, `python-reviewer`, `code-reviewer`, `silent-failure-hunter`) vendored unchanged from the owner's ECC fork (`bilirkesi/ECC`, MIT, 6fe795e); no hooks. Reinstall the skills with `node <ECC>/scripts/install-apply.js --target claude-project --skills <ids>`, then delete the `.claude/settings.json` it writes.
