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
- Never commit or push without an explicit request.
## Project
- Name: Açık İlahiyat Üniversitesi — a free, static study site for the AÖF (Anadolu Üniversitesi) and İÜ İlahiyat associate-degree courses.
- **Scope**: this repository publishes the İlahiyat courses (Türk Dili I, Atatürk İlkeleri ve İnkılap Tarihi I, İslam Mezhepleri Tarihi, Osmanlı Türkçesi I) and is self-contained: it carries its own `generator/`, `scripts/`, `coursegraph/`, `extensions/` and `tests/`. The Oracle/IFS training programme is published from a separate repository (`bilirkesi/acik-akademi`). The two repositories are independent from 2026-11-16: nothing is synchronised between them, and a change here is not expected in the other one.
- Runtime: **no backend**. `site/` is a static SPA (hash router) served from any static host. All data ships as JS bundles that assign to `window.*`.
- Source of truth for configuration: `university.json` (branding, pass mark, colors, exam dates, AÖF grading weights and pass threshold, `forecast` (`#/sikcikan` year half-life and forecast scorecards, written by `scripts/exam_forecast.py`; `build.py` adds each frozen `data/forecasts/<exam-id>.json` as a compact `forecast.snapshots` card, which `#/sikcikan` and `#/puan` show), `grounding` source ranking and prompt rules for NotebookLM generation), `courses.json` (the four İlahiyat courses), `universities.json`.
- The emblem (an open book with light behind it) is written by `scripts/render_brand_icons.py` into `favicon.svg`, `crest.svg` and the PWA icons; `app.js`'s `crest()` carries the same coordinates and `tests/test_brand.py` compares them. `storageKey` stays as it is: it is the learners' local-progress key and must not change with the name.
- `courses.json[course].vize_chapters` (optional) is the default vize scope in chapter numbers; without it the site, `#/deneme` and `scripts/exam_forecast.py` take the first half of the chapters. `islam-mezhepleri-tarihi` sets all six: its past vizes cover AÖF units 1-5, and unit 5 spans chapters 5-6 (`book_checks.json`).
- A course overrides the university-wide settings it needs in `courses.json[course].config`: the `language` and `audience` of its material, how many `chapters` it has, and its own `grounding` (source ranking and prompt rules). `load_university(root, course)` applies the override; `pipeline.py`, `audit_sources.py` and `generate_chapter_audio.py` use it, so a course can be built in another language or on another source hierarchy.
- The technical course's material is in English; the Turkish version of the same program is `teknik-gelistirim-tr` in `courses.json` (same notebook, own `config` with `config.language: "Turkish"` and Turkish grounding rules). A course entry may point at the same NotebookLM notebook: each course keeps its own `state.json`, plan and notes. The notebook itself is read, never edited or emptied; official Oracle documents are added to it when a topic has no official coverage (three so far: MAA on Database@Azure, RMAN table-level point-in-time recovery, cross-platform tablespace transport).
- No course is paired: the two-language Oracle/IFS programme (and with it the bilingual reading route) moved to
  `bilirkesi/acik-akademi`, so `courses.json` carries no `pair` and the site has no `#/course/<slug>/cift` view.
- Source of truth for course content: `data/<slug>/` (see `data/AGENTS.md`).
- The site is static, so nothing is asked of NotebookLM at request time: the question-and-answer corpus in
  `data/<slug>/chat.json` (built by `scripts/generate_chat.py` from the notebook's own sources) ships as
  `site/chat.js` and the `#/soru` page retrieves from it locally.
- Study materials are generated from NotebookLM notebooks fed with AÖF PDFs and YouTube lecture captions. Generation goes through the external `notebooklm` CLI from `notebooklm-py` (`py -3 -m pip install "notebooklm-py[browser]"`, then `notebooklm login` once); no Python module in this repo imports it, so the stdlib-only rule still holds.
- Python entry points are run as modules from the repo root (`py -3 -m coursegraph.…`) or as scripts (`py -3 scripts/….py`). On Windows the working launcher is `py -3`; `python` is not on PATH.
- Node.js is required to rebuild the graph and the OKF bundle: `dump_interactive()` shells out to `node` to read `site/interactive.js`. Python alone is not enough.
- `Prototip/Açık_İlahiyat_site_prototipi.html` is the single-file site NotebookLM produced from `generator/notebooklm-prompt.md` (2026-12-02). It is an experiment record opened by hand in a browser, not part of the build, not deployed, and regenerated by NotebookLM rather than edited here.
- `Prototip/Açık_İlahiyat_Çalışma_Sitesi.html` is the second-round NotebookLM output from the same brief once it carried the real unit shares and the backtest table. It is still an experiment record, not part of the build and not deployed, but unlike the first prototype it was hand-revised once (2026-12-02): the duplicated `Dayanak: Kapsam: … · dayanak: …` label became separate `scopeLabel`/`basisLabel` lines, the past-exam counts grew a `PAST_BANK` of 48 real questions from `data/<slug>/past_exams.json` behind a "Çıkmış Sorular" view, and frequent answers from units outside the vize scope carry a `kapsam dışı` label (`isOutOfVizeScope()`). Further changes go through the brief (`generator/notebooklm-prompt.md`) first. Compare the two only through the frozen `data/forecasts/` data they both read.
- License: GPL-3.0 (`LICENSE` at the repo root). The vendored `extensions/notebook-nest/` keeps its own GPL-3.0 notice.
- `README.md` is the entry point for newcomers: what the project is, how to run it, how the pieces fit together.
- Large local-only material lives in `artifacts/`, `assets/`, and `logs/`; all three are git-ignored. Never reference them as if they ship to the site. `data/artifacts/` holds only the tracked `catalog.json` the graph reads; larger local copies belong under the ignored `artifacts/` (e.g. `artifacts/poc/`).
- The Pages workflow builds `site/` from sources in CI (a stale committed copy can never ship), runs the unit suite and `scripts/verify_site.py` as a release gate, deletes `site/AGENTS.md` from the artifact, retries a failed deploy once, and then polls the live `pu-version` marker. The committed `site/` is for local browsing only.
- The site loads no third-party script: KaTeX 0.16.9 is vendored under `generator/site-template/vendor/katex/` (pinned SHA-256 in `scripts/vendor_katex.py`) and copied to `site/vendor/`, so the CSP meta tag keeps `script-src 'self'`. The vendor folder is deliberately outside the service-worker shell.
- **Two question-id hashes, on purpose.** The site (`app.js` `hashStr`, mirrored by `coursegraph/sitekeys.py`) ids a question as FNV-1a 32-bit over UTF-16 code units, base36 (`f:<slug>:<h>`, `u:<slug>:<unit>:<h>`). The single-file study app (`scripts/build_study_app.py` `_qid`, mirrored by `extensions/notebooklm-study-app/core.js` `questionId`) uses djb2 32-bit over the UTF-8 bytes of the lowercased, whitespace-collapsed stem, base36. Learners' saved progress is keyed by these ids (site: `study.cards`; study app: its own `localStorage` key), and the two stores never share ids, so neither side may change its algorithm without a migration that maps old ids to new ones on load. Each pair is pinned by tests (`tests/test_coursegraph_extras.py`, `tests/test_study_app.py`). Aligning them is not planned: it would only change the study app (old djb2 id → new id map on load plus the extension copy), for no learner-visible gain.
- **Backups are untrusted input.** A backup code arrives by WhatsApp, e-mail or file, so `restoreBackup` must go through `cleanBackup` (envelope `app === CONFIG.storageKey`, 8 MB limit, known course slugs only, numeric fields must be finite numbers, strings capped) and ask before merging. A new field in `study` that a view prints without `esc()` needs its type enforced there too (`tests/test_backup_restore.py`). The site also hides itself inside a cross-origin `<iframe>` (`boot.js`), because GitHub Pages cannot send `frame-ancestors`/`X-Frame-Options`.
- **One Turkish fold table.** `coursegraph/indexer.py` `TR_FOLD_MAP` (`ç ğ ı İ I ö ş ü → c g i i i o s u`, `â î û → a i u`) is the single Python table; `scripts/exam_forecast.py` and `scripts/update_notes_from_kitap.py` import it. In the site, `app.js` `CG_FOLD` is the single table: `TR_FOLD` (exam matching) is an alias of it and `chatNorm` (`#/soru`) uses it, folding *before* `toLowerCase()` because `"İ".toLowerCase()` is `"i̇"` (i + combining dot) and split `İslam` into `i` + `slam`. Never write a new fold table: import `TR_FOLD_MAP` / use `CG_FOLD`. `tests/test_turkish_fold.py` enforces this repo-wide. Until 2026-12-07 `fold()` sent `â` to `i` (`İslâm` → `islim`) through a two-string `maketrans` with one letter shifted, and a test plus `coursegraph/AGENTS.md` had pinned that output.
## Known Gaps
- Source quality (`py -3 scripts/audit_sources.py`): no chapter is grounded on lecture captions alone. The 22 weak chapters of `turk-dili-1`, `ataturk-ilkeleri-1` and `islam-mezhepleri-tarihi` were closed on 2026-11-27 by adding the course's `Kitap` source id to their `source_ids`: their notes were already rebuilt from `Kitap.pdf`, and the plan had simply never recorded that source. Study notes, quizzes, infographics and audio made before the grounding rules stay as they are; the rules apply to new generation only. The three corpora in `data/<slug>/chat.json` were regenerated with `py -3 scripts/generate_chat.py <slug> --force` on 2026-11-30 and every item now lists the course's `Kitap`, so `py -3 scripts/check_chat_corpus.py` reports no grounding warning (`--strict` included); it still warns about answers over five sentences in `ataturk-ilkeleri-1` and `islam-mezhepleri-tarihi`. `turk-dili-1/state.json` records only the Kitap among the notebook's 14 AÖF PDFs.
- `data/ataturk-ilkeleri-1/past_exams.json`: the 2025/2026 güz vize lacks question 11 and the 2023/2024 güz vize lacks question 56 (59 of 60 each); the extractor lost them and the PDFs are local-only (`assets/`). Re-run `scripts/extract_ataturk_exams.py` on the PC to recover them; existing `n` values must not shift.
- `data/osmanlica-1`: most question stems and options are Ottoman-script images, so a unit is normally written by hand into `past_exams_notes.json` (`unit`), which also reaches `past_exams.json`. `OSM_UNIT_KEYWORDS` in `coursegraph/past_exams.py` is the fallback and now covers all eight units (6 = Arapça kelimenin yapısı, 7 = aksâm-ı seb'a / mücerred masdar / ism-i fâil-mef'ûl, 8 = mezîdünfih bablar). Every final and summer-school question carries a unit except the cancelled 2020-21 summer question (`20202021-yaz-a` #4, "Bu soru iptal edilmiştir."); `tests/test_site_copy.py` (`TestOsmanlicaFinalUnits`) fails if a new unlabelled one appears.
- Final-scope units in the three text courses: on 2026-12-10 the last 63 (`islam-mezhepleri-tarihi`), 15 (`turk-dili-1`) and 3 (`ataturk-ilkeleri-1`) unlabelled final questions got a unit from the extended `COURSE_UNIT_CONFIGS` keywords, plus four hand-written pins in `data/islam-mezhepleri-tarihi/past_exams.json` (20222023-guz-final-a #3, #4, #9, #17) where the booklet order pulled the classifier the wrong way. Every final and summer-school question of the three courses now carries a unit; `tests/test_past_exams.py` (`TestFinalScopeUnits`) fails if a new one arrives without it. The 6 unlabelled questions in the merged 2021-22 vize dumps (Ural/Avrupa dilleri, siyasal-etnik dil türleri; both booklets #21, #45, #67) got unit 1 on 2026-12-11 from three added `turk-dili-1` unit 1 keywords (`ural dilleri`, `avrupa dilleri`, `siyasal ve etnik`, book pages 11-15); shorter forms (`ural`, `avrupa`) were rejected because they match inside other words. Vize scope does not need them; the classifier changed no other unit. On 2026-12-11 the last 3 unlabelled vize questions got a unit the same way: `bir sistemdir` (unit 1) tags the "Dil, bir sistemdir." answer in `20232024-guz-vize-a` #15 and `20242025-guz-vize-a` #5 (the comma in the option defeated the older `dil bir sistemdir` keyword), and `sözcüklerden hangisi türkçedir` (unit 3, the sound-features question) tags `20252026-guz-vize-a` #19. Each phrase changed only its target questions; `ses özellikleri` alone was rejected because it also moved the four 2026-27 twins out of unit 4. Every `turk-dili-1` past question now carries a unit, and `tests/test_past_exams.py` (`TestTurkDiliVizeUnits`) fails if a new vize question arrives without one. On 2026-12-11 the 297 unit-4 questions were compared with the book chapters: the short keyword `kok` matched inside `kökenli`, `Köktürkçeden` and `kökü`, so sound-feature, language-origin and historical-period questions sat in unit 4. `kok` was replaced by six full phrases for genuine root questions (`kok degismeden`, `kok, daha kucuk`, `koku asagidakilerden`, `koku digerlerinden`, `fiil kok`, `sozcugunun koku`), and each target unit got its own long phrases (`ses ozellikleri`, `ses dizimi`; `dilin dogusu`, `unlem kurami`, `tek koken kurami`, `ding-dong kurami`, `ding dong kurami`, `yansima kurami`, `etkilesim kurami`, `gunes dil kurami`, `safir-whorf`, `ana dilinin izin`; `kokturk`, `tarihi gelisimi`, `terim turetme`; `yabanci kokenli sozcuklere` in unit 8). 46 questions left unit 4 (28 to unit 1, 12 to unit 3, 5 to unit 2, 1 to unit 8) and two 2021-22 questions moved from unit 1 to unit 2. The 1367 questions then split 210/249/269/249/92/142/105/51, so unit 4 fell from 297 to 249; the 697 final and summer questions moved to 81/99/109/106/84/116/59/43 (17 of them left unit 4), and `TestClassifyUnit` pins the five corrected mappings (sound features, origin theory, Köktürk history, real root, and the vize labels stay). The two remaining "Türkçenin zenginlik alanları" questions (`20232024-guz-final-a` #46, `20232024-yaz-a` #13) are unit 7 by the book's "Türkçenin Gücü ve İç Zenginliği" section; their unit is written into `data/turk-dili-1/past_exams.json` (`unit: 7`, `unit_source: manual`) instead of a keyword, because a keyword change makes `order_units()` re-label five other questions of the 20-question 2023-24 summer session. That pin stops order correction for that session; the other 19 questions stay on their keyword labels, and `TestManualUnitPins` checks the result. On 2026-12-11 the `order` labels were compared with the book as well. `_apply_order()` assumes the unit number never falls inside one 20-question booklet; that assumption fails in `20212022-yaz-a`, `20212022-guz-final-a`, `20212022-guz-final-b` and `20242025-yaz-a`, where the TDK questions (unit 2) come last and the yazım questions (unit 8) sit in the middle, so the order labels were wrong. The 22 affected questions got a unit from the book: Altay dilleri, bükünlü diller and the Oğuz yazı dil grubu → 1; the Osmanlı Türkçesi period and TDK's foundation → 2; a word's taban and birleştirme words → 4; the measure of language richness → 6; yabancı sözcük karşılığı, söyleyiş/yazım questions, the yazım definition, TDK's spelling-guide duty and Atatürk's Geometri terms → 8. The pins stop order correction for those four sessions, so `turk-dili-1` has no `order` label left; the 1367 questions split 214/248/268/250/91/141/100/55 and `TestOrderLabelsFollowBook` keeps the mappings. On 2026-12-10 the keyword lists were reviewed because 227 of the 697 final questions sat in unit 5 (Cümle Bilgisi): `mi`, `değil`, `soru`, `zarf`, `emir`, `ünlem`, `olumsuz` and `anlamca` matched unrelated text (`mimari`, `değildir`, `sorunları`, `zarflar`) and were removed; the word-class and word-formation terms (zarf, ünlem, eylemsi, örnekseme, kırpma, genelleşme, ters türetme, birleşik fiil) moved to unit 4, and missing unit 1/3/6/7/8 terms were added from the book and `chat.json` (dil ailesi, maddi/manevi kültür, ses olayları, ilişki sözü, anlamca yakın, dilimize giriş, söyleyiş bozukluğu). `ek` (`ekonomi`, `ekmek`) is no longer a keyword by itself; `yapım eki`, `ekler` and `eylemden ad yapma` cover the unit. Final-scope spread fell from 43/86/80/161/227/39/41/20 to 69/98/108/123/84/116/57/42 for units 1-8 (81/99/109/106/84/116/59/43 after the 2026-12-11 unit-4 audit), and 0 questions are unlabelled. Every other course keeps its labels (the matcher itself did not change).
- The Oracle/IFS training programme (`teknik-gelistirim`, `teknik-gelistirim-tr`) moved to `bilirkesi/acik-akademi` on 2026-11-12. This repository keeps working on its own: the İlahiyat material is regenerated here, with the infrastructure that lives in this repository.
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
- [skills/](skills/AGENTS.md) — agent skills for repeatable content workflows (`cizgi-roman`: a book unit → comic strips on the site).
