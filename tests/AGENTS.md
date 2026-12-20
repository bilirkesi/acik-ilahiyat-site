# tests/

## Purpose
- Guards the graph, quiz data, and export contracts so content and bundle edits do not silently break the site.
- Uses only the Python standard library; no test framework dependency.
- **A test pins intended behaviour, not whatever the code prints today.** Before writing an expected value, check it is right by the domain (Turkish, the exam, the book). An expectation that looks odd (`"Mâbed" → "mibed"`) is a bug report, not a contract: fix the code, never pin the output.
- When the same rule lives in Python and in the browser (`app.js`), add a test that compares the two (a table comparison, and a node run where behaviour matters), not two separate fixed-value tests.

## Ownership
- `test_indexer.py` — `fold`/`tokenize` (Turkish casing, `â/î/û → a/i/u`, diacritics, Arabic script), `app.js` `CG_FOLD` equal to `TR_FOLD_MAP`, and `GraphBuilder` upsert/dedup.
- `app_template.py` — not a test module: `app_source()` returns the joined `generator/site-template/app/` source (what `build.py` writes to `site/app.js`); every test that inspects the app reads it from here.
- `test_backup_restore.py` — backup restore safety: `app.js` `cleanBackup` run in node on a crafted backup (HTML in the glossary's numeric `src`/`ch`/`box`/`seen`, a video note's `t`, progress strings) leaves no markup in any numeric field, drops unknown courses and `__proto__`, keeps an honest backup byte-for-byte, refuses a foreign `app`, broken JSON and anything over 8 MB; static checks that `restoreBackup` goes through `cleanBackup` and asks first, `viewGloss` prints those fields through `Number()`, and `boot.js` hides the site inside a foreign frame.
- `test_trap_cards.py` — comic "Tuzak defteri" cards: a node run of `trapBank()`/`reviewBank()`/`czSyncTrapCards()` (`zt:` ids, panel link, unknown course dropped, opened traps get a card due today, a rated card is kept, `questionBank()` stays trap-free), plus source checks that `#/tekrar`/`#/hatalar` use `reviewBank()`, new-card picks and `mixPool` use questions only, and opening/rating a trap records a card.
- `test_turkish_fold.py` — repo-wide guard for the one Turkish fold table (`coursegraph.indexer.TR_FOLD_MAP`): every fold dict/object in `coursegraph/`, `scripts/`, `generator/`, `extensions/`, `tests/` must agree with it letter by letter, a two-string `str.maketrans("…", "…")` with Turkish letters is refused (a shifted letter is invisible there), the site template has a single fold table, and a node run checks `app.js` `fold`, `norm` and `chatNorm` against Python `fold()` (skips without node).
- `test_past_exams.py` — unit configs, keyword extraction, unit classification (`TestFinalScopeUnits`: every final and summer-school question of the three text courses carries a unit; `TestTurkDiliVizeUnits`: every Türk Dili vize question carries one; `TestClassifyUnit` pins the sound-feature → 3, origin-theory → 1, Köktürk → 2 and real-root → 4 mappings so the short `kok` keyword cannot return; `TestManualUnitPins` keeps the two "Türkçenin zenginlik alanları" questions at unit 7; `TestOrderLabelsFollowBook` pins the 22 book-checked replacements of `order` labels in `20212022-yaz-a`, `20212022-guz-final-a`, `20212022-guz-final-b` and `20242025-yaz-a`, and asserts `turk-dili-1` keeps no `order` label); every scan image a past exam references must exist under `site/` (`TestScanImagesExist`), and the Osmanlı extractor must keep sessions and annotations a re-run cannot regenerate (`merge_exams`, `carry_annotations`, `prune_images`).
- `test_coursegraph_extras.py` — `sitekeys.hash_str` equal to `app.js` `hashStr` (fixed values, plus a node run that skips without node), term matching, `order_units` and the Mezhepler sessions in unit order within units 1-5, the book-check unit map, `vize_chapters` in `exam_forecast.scope_units`, the graph's new layers and flag rules, and `site/graphx.js` ids plus its place in `SHELL_FILES`.
- `test_exam_forecast.py` — `scripts/exam_forecast.py`: `norm`/vague-answer rules equal to `app.js`, unit shares, frequent answers and year half-life, the scorecard metrics, plain-text question input (refuses a question without an answer), `university.json` edits that touch only `forecast`, and the frozen `2026-guz-vize` snapshot (re-frozen on 2026-12-02, before the 2026-12-05 exam, so Mezhepler now carries its 1-6 scope; the test reads the scope from `scope_units()` and also pins it, so a live scope that moves after the freeze fails instead of drifting).
- `test_graph.py` — `CourseGraph` query layer on a temporary fixture graph (search ranking, explore, impact, overview, chapter detail, missing-index error).
- `test_quiz_data.py` — the quiz checker's own behavior on synthetic bad input, plus real-data integrity and `site/unit_quizzes.js` consistency.
- `test_text_encoding.py` — generator scripts never call `read_text()` without an encoding (BOM / non-UTF-8 locale safety), no `data/*.json` carries a BOM, and the exam extractors write plain UTF-8.
- `test_exports.py` — `chapter_meta`/`build_solution`, the unit-quiz export in a sandboxed `ROOT`, the `past_exams.js`/`unit_quizzes.js` bundle contracts, the OKF export's "a broken input leaves the bundle intact" guarantee, and the grounding helpers plus `audit_sources.audit`.
- `test_common.py` — `generator/scripts/common.py`: the pipeline `Lock` (second runner refused, stale lock cleared), `_pid_alive` (Windows needs `OpenProcess`, `os.kill(pid, 0)` is a `CTRL_C_EVENT` there), `source_tier` (type, title and URL matching, `exclude_titles`), `notebook_source_id` (`nlm_id`, else the source's own `id`) plus its two consumers (`pipeline.Runner.chapter_sources` and `generate_chapter_audio.generate`: a local key reaches the CLI as its `nlm_id`, a UUID `id` as itself, an id that resolves to neither is passed through by the pipeline and stops the audio script before any CLI call), `excluded_from_grounding` and `with_authority` (an excluded source never grounds a chapter, `max_add`), the per-course config (`courses.json` → `config`) and `generator/scripts/quiz_types.py` with its agreement with the site's `GRADED` set. Also checks that the technical course's unit titles equal its chapter titles.
- `test_site_copy.py` — the site template's copy contract: the Turkish noun table
  (`NOUN_FORMS`/`nounForm`: "0 kaynak", "kaynağı", "kaynakların"), the absence of glued suffixes
  (`noun(c, n) + "yı"`), the "puanlık soru" quiz header, and the both-paths copy
  (`HAS_NOTEBOOK`/`HAS_QUIZ` guard every NotebookLM credit, a course only promises the exam it has),
  and a missing lazy reading pack: `#/okuma` must explain itself instead of falling back to the 404 view.
  Two link contracts keep a card from offering a click that does nothing: the empty-corpus card may point only at
  pages that open (`#/cevrimdisi`, `#/`; never back at `#/soru`), and every chip that can render active must go through
  `chipLink()` (no hand-written `<a class="chip${… " active" …}">` anywhere), whose already-open chip is a
  `<span aria-current="page">` instead of a link to the same address; the same `sameRoute()` guard covers the
  prose “tahmin karnesi” link on `#/sikcikan`. A node-run check also pins that behaviour: the chip for the open
  address is a span even when it is not the active tab, and a sibling pointing elsewhere stays an anchor.
  The mock-exam flow is pinned as source too: `runMock` carries no `window.confirm` (a browser automation
  dismisses it and the exam would never finish), the exam scrolls itself to its own top on start, and the
  repetition weight reaches the result page (`freq: o.freq`, both the chosen and the “ağırlık devreye
  girmedi” wording). The frequent-answer labels follow the plan's scope (`scopeSet` = plan units,
  else `defaultUnits(c, "vize")`), so a final plan prints no `Vize kapsamı dışı` badge on a
  second-half unit, and each answer row carries an `.ans-line` whose first child takes the full
  row (CSS pinned too), so a wrapped answer never shares a line box with its `3 yıl · Ünite 4` meta.
  A pre-share gate test runs `generator/scripts/qa.py` on this repository and expects exit 0, so its
  disclaimer check must accept the footer wording the template renders (`üniversiteyle bağlantılı
  değildir`); a second test rewrites that sentence to a bare `birbirine bağlantılı değildir` and expects
  the gate to fail, so the phrase alone cannot pass for the disclaimer. That temp root reaches `site/`
  and `data/` through `mirror_entry` (symlink, else hardlink, else copy): Windows without the symlink
  privilege rejects `symlink_to` with `WinError 1314`, and the test must still run there.
  It also checks `site/app.js` is the built template. The behavioural test runs the extracted JS
  block with `node` and skips itself when `node` is not on PATH. It also locks the closed quiz path:
  a course with no questions hides `Final (oyun)`, the `Sınav` row and `Sınavı çöz`, and its quiz
  route renders `viewNoQuiz()`, the exam hub's final card has no link, and the mixed test page
  refuses an empty pool, the bilingual reading path is gone (no `pair` in the data, no view, route or CSS in
  the template), plus the glossary deck's route, pick action, Leitner schedule and its share of the streak. A second
  node-run check drives the word queue: with an exam plan the in-scope word comes first, without a plan the
  oldest review wins, and a word with no recorded chapter never counts as in scope.
  A third link contract keeps the replay button from resuming at the last question: a past vize writes
  `?soru=<n>` into the address while playing, and the result card replaces it with the bare exam address,
  so “Tekrar oyna” (a plain `route()`) starts at question 1.
- `test_study_app.py` — `scripts/build_study_app.py`: one self-contained HTML file (no `<link>`, no external `src`/`href`), the embedded data the page ships (chapters, cards, quiz, sources), the deck fallback (`flashcards.json` → `chat.json` → quiz), citation markers dropped from notes, a note containing `</script>` that cannot break out of the data block, and all four question types reaching the page with their answer (option, blank, select, short answer), and a source option marked `isPartiallyCorrect` reaching the app as a partly correct option. It also pins the review contract: every question gets a `qid` derived from its normalized stem (whitespace and case do not change it), unit titles travel once in `units`, and the page ships the Tekrar tab, the `STEPS = [0, 1, 3, 7, 16]` schedule, the `q`/`pick` log, a due queue that only takes already answered questions, and   the panel's question analysis with its two option lists (partly correct kept apart from traps), the JSON
  backup the panel downloads and restores (`app`/`st` envelope, `readAsText`, the reload after a restore) and
  today's due count on the Tekrar tab's label, and the per-course progress key with its one-time move
  from the old shared key (two courses of one `storageKey` get different keys, and the shared key is
  removed after the move). Also `pipeline.parse_cards` (card JSON, invalid escapes,
  empty/oversized cards, an unparsable answer).
- `test_extension.py` — `extensions/notebooklm-study-app/`: the MV3 manifest (popup exists, only `activeTab`/`scripting`, only the two NotebookLM hosts, no background worker or content script), no remote code or `eval` in the extension files, the generated `app-shell.js` equal to `scripts/export_app_shell.py`'s output, and a `node` run of `core.js` (payload from typed fields and from the pipeline's JSON, the question types it carries, the `qid` its `questionId()` computes against the builder's `_qid()` plus the empty `units` map, `</script>` escaping, `slugify` on Turkish letters, and a rendered page that matches `build_study_app.render_app`). The node checks skip when `node` is missing.
- `test_content_check.py` — `generator/scripts/content_check.py`: the schema subset (blank stem, misspelt option key, unknown question type, a wrong JSON type reported once, flashcard fields, the `kaynak` format), the panel quiz answer range and chapter checks, a broken temp project (unreadable quiz JSON, a card past the plan, a panel answer out of range), the real data passing, and reading `site/interactive.js` with node (skips without node).
- `test_build.py` — `generator/scripts/build.py`'s `clean()`: numbered and by-title citation markers are dropped, markdown links and the reference list survive, and an escaped product identifier (`V\\(CLUSTER_INTERCONNECTS`) is restored to `V$CLUSTER_INTERCONNECTS` while real LaTeX is kept. It also pins the offline split: `chat.js` is not in `SHELL_FILES`, and the built `data.js`
  offers it as its own `soru` pack. `forecast_snapshots()` turns a frozen `data/forecasts/<exam-id>.json`
  into one compact site card, keeps out-of-scope units out, skips `-sonuc`/`backtest`/broken files, and
  returns nothing for a project without the folder. `TestContentVersion` pins the content-derived release stamp (same content → same stamp; a shell file, `chat.js` or the page template moves it; the written `index.html` does not feed back) and `TestCourseGraphBundleIsStable` keeps wall-clock time out of `site_export.py`. `TestAppParts` checks the `site-template/app/` parts: gapless numbering, the IIFE opens in the first and closes in the last, each later part starts at a section marker, the joined source passes `node --check`, and `site/app.js` equals it.
- `test_cizgi.py` — the comic strips: `data/<slug>/cizgi.json` against the schema, every panel citing a book page and a real textless WebP, strip audio matching the panel starts, `build.py`'s `cizgi.js` bundle and the site route, and `scripts/cizgi_video.py` itself — panel windows that always end on the real MP3 length, Arabic runs split right-to-left, and `trim_blank_top` cutting only a reserved balloon band.
- `test_chat.py` — the question-and-answer corpus: the generator reads the model's JSON (including the invalid escapes it writes), the prompt asks for source citations, the export drops incomplete items, the OKF page groups the corpus by chapter, and the retrieval rule rejects a hit below a third of the best possible score or below 40% question-term coverage. The stop words and both thresholds are read from `app.js`, so the test cannot drift from the site.
- `test_check_chat_corpus.py` — `scripts/check_chat_corpus.py`: a clean corpus has no findings, a missing answer or
  source, a citation outside the source list, a repeated question (case and spacing ignored), a placeholder answer and a
  chapter past the plan are errors, an over-long answer and an uncovered chapter are warnings, a source list without the tier-0 textbook warns (an error under `strict`), and the corpora in the repository must stay error-free.
- `test_mcp_server.py` — the MCP server's JSON-RPC contract over stdio: `initialize`, `tools/list`, `tools/call`, unknown tool → `-32602`, malformed JSON → `-32700`.
- `test_brand.py` — the brand: the name in `university.json`/`universities.json`, the stable `storageKey`
  (a rename must not wipe a reader's progress), the emblem geometry shared by `crest.svg`, `favicon.svg`
  and `app.js`'s `crest()`, and the notes' wording (they do not address the reader as a student; historical
  uses such as "Ebû Hanife'nin öğrencileri" survive).
- `test_site_artifact.py` — the release contract: the template's CSP is `script-src 'self'`, has no inline
  `<script>`, and `app.js` loads KaTeX from `vendor/katex/` (no `cdnjs` left); `scripts/vendor_katex.py --check`
  matches every pinned digest; `build.py` copies `vendor/` but keeps it out of `SHELL_DIRS`; and
  `scripts/verify_site.py` accepts a good synthetic tree while rejecting an external `script-src`, an inline
  script, a missing `pu-version`, a stale `sw.js` `VERSION`, a shell entry that is not on disk, KaTeX inside
  the shell, an oversized file, WebP files that `data.js` does not list (a Pillow-less build), a leaked
  `AGENTS.md` under `--deploy`, and a live release that still serves the old `pu-version`. The real built
  `site/` must also pass the contract. It also gates the service-worker update flow in the built `site/`,
  without repeating the version check that `verify_site.py` already makes: it runs `site/sw.js` under node on
  fake `caches`, `clients`, `self` and `MessageChannel` objects, dispatches `install`/`activate` and reads the
  outcome from the fakes — the shell is cached and `skipWaiting` is called, `activate` deletes the old
  `pu-shell-*` plus `pu-runtime` and `pu-N` caches while keeping the current shell and the course packs, claims
  the clients, navigates the idle window and leaves the one that answers `{busy:true}` alone. Because it is
  behavioural, a named listener, a body moved into a helper or a renamed variable cannot break it. The offline
  path runs the same way with a broken network: a navigation falls back to the cached `index.html`, and a
  request that is neither cached nor reachable — an ordinary one or an `audio/` chapter — answers with the short
  readable `503` text instead of an empty body. The page side is not executed, so `app.js` is still read as source for the `PU_UPDATE` reply and the
  queued reload; every node test skips when `node` is missing.
- `__init__.py` — package marker for discovery.

## Local Contracts
- Tests load `scripts/` modules by file path (`importlib.util.spec_from_file_location`) because `scripts/` is not a package.
- Tests that touch the filesystem monkeypatch module-level `ROOT`/`SLUGS` to a temp directory; never write into the real `data/` or `site/`.
- Tests that need `generator/scripts/` put it on `sys.path` (it is not a package either).
- Assertions must reflect real behavior; fix a wrong expectation rather than weakening the assertion.

## Work Guidance
- Add a test when introducing a new export contract, graph relation, or quiz invariant.
- Keep the suite stdlib-only (`unittest`); do not add pytest.

## Verification
- `py -3 -m unittest discover -s tests` — the whole suite must exit 0. Run after any change to `data/`, `coursegraph/`, or the export scripts.
- CI runs the same command on every push to `main` and on every pull request (`.github/workflows/tests.yml`).

## Child DOX Index
- None. Flat set of test modules.
