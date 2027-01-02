# tests/

## Purpose
- Guards the graph, quiz data, export and site contracts so content and bundle edits do not silently break the site.
- Standard library only (`unittest`); no test framework dependency.
- **A test pins intended behaviour, not whatever the code prints today.** Check an expected value by the domain (Turkish, the exam, the book) before writing it. An odd expectation (`"Mâbed" → "mibed"`) is a bug report: fix the code, never pin the output.
- When the same rule lives in Python and in the browser (`app.js`), compare the two (a table comparison, plus a node run where behaviour matters) instead of writing two fixed-value tests.

## Ownership
One module per contract; the test names and docstrings carry the details.
- `app_template.py` — not a test: `app_source()` returns the joined `generator/site-template/app/` source; every test that inspects the app reads it here.
- `test_indexer.py` — `fold`/`tokenize` (Turkish casing, `â/î/û`, Arabic script), `CG_FOLD` = `TR_FOLD_MAP`, `GraphBuilder` upsert/dedup, and the committed `coursegraph/index` freshness gate (`inputs_sha()` = `meta.json`, so a `data/*/` edit without `watch --once` fails locally, not just in CI).
- `test_turkish_fold.py` — repo-wide: every fold table agrees with `TR_FOLD_MAP`, no two-string `str.maketrans` with Turkish letters, one table in the site template, node run of `fold`/`norm`/`chatNorm`.
- `test_backup_restore.py` — `cleanBackup` in node on crafted backups (markup in numeric fields, unknown courses, `__proto__`, foreign `app`, broken JSON, >8 MB); `restoreBackup` asks first; `boot.js` frame guard.
- `test_golden_units.py` — 30 book-verified question-unit pairs (unique stems, three text courses); measures `classify_unit()` keyword accuracy against the book answer, not the manual pin, and fails when the count drops below `MIN_CORRECT` (13/30 on 2026-12-22).
- `test_past_exams.py` — `TestNoMissingQuestionNumbers` (every session numbers 1…last with no gap; an AÖF-cancelled question is a `Bu soru iptal edilmiştir.` entry with no options, answer or key entry; the 2020-21 yaz Mezhepler #7 key correction), unit configs and classification (`TestFinalScopeUnits` skips cancelled questions, `TestTurkDiliVizeUnits`, `TestClassifyUnit`, `TestManualUnitPins`, `TestOrderLabelsFollowBook`, `TestBookUnitPinsAcrossCourses`: no duplicate stem carries two units, book pins stay `manual`), `TestScanImagesExist`, repeated questions keep one answer, Osmanlı extractor keeps sessions/annotations (`merge_exams`, `carry_annotations`, `prune_images`), `TestTextExtractorsKeepHandWrittenData` (Atatürk/Türk Dili extractors keep unparsed sessions, hand-written fields, session fields and hand-inserted questions).
- `test_exam_page_header.py` — `strip_page_header` and no stored stem starting with a PDF page header.
- `test_coursegraph_extras.py` — `sitekeys.hash_str` = `app.js` `hashStr`, term matching, `order_units` and `_apply_order` (pins are anchors, vize only), the book-check unit map, `vize_chapters` scope, graph layers/flags, `site/graphx.js` in `SHELL_FILES`.
- `test_exam_forecast.py` — `scripts/exam_forecast.py`: rules equal to `app.js`, shares, half-life, scorecard metrics, plain-text input, `university.json` edits limited to `forecast`, the frozen `2026-guz-vize` snapshot and its pinned scope, the Altın Sınav selection, its backtest, the medal backtest and a current `golden.json`.
- `test_memory_modes.py` — Altın Sınav export (only courses that beat random), three-level confidence and the next-day rule for sure mistakes (`recordAnswer` in node), stake points reward honesty, Ters Sınav pool and distractor rules, medal gate and thresholds, Şık Otopsisi links and İkizler Ringi pairs, own hooks (answer leak, tombstone, merge), Tarih Kancası order and comic panels, Hafıza Evi Turu stops and closed hooks, Silinen Sayfa splitting, erase order and word check, Kök Ailesi spelling, sources and single right answer, Önce Yanıl leaving cards alone and answers after the text, Nuri Hoca'ya Anlat finding every concept by name without false hits, Ezan Arası pick order and backup merge, Yürüyüş Sınavı question filter, spoken text and speak/silence/answer order, route wiring.
- `test_graph.py` — `CourseGraph` query layer on a fixture graph.
- `test_mcp_server.py` — MCP JSON-RPC over stdio (`initialize`, `tools/list`, `tools/call`, `-32602`, `-32700`).
- `test_quiz_data.py` — the quiz checker on bad input, real-data integrity, `site/unit_quizzes.js` consistency.
- `test_content_check.py` — `generator/scripts/content_check.py` schema subset and semantic rules (incl. the strip-question page-intersection rule and `TestGarbledText`: lost-encoding marks are flagged, question marks and links pass), real data passes.
- `test_text_encoding.py` — `read_text()` always has an encoding, no BOM in `data/*.json`, extractors write UTF-8.
- `test_exports.py` — `chapter_meta`/`build_solution`, bundle contracts, OKF export leaves the bundle intact on broken input, grounding helpers and `audit_sources.audit`.
- `test_common.py` — `generator/scripts/common.py`: `Lock`/`_pid_alive` (Windows-safe), `source_tier`, `notebook_source_id` and its consumers, `with_authority`/`excluded_from_grounding`, per-course config, `quiz_types.py` vs the site's `GRADED`.
- `test_build.py` — `build.py`: `clean()`, `chat.js` outside the shell as the `soru` pack, `forecast_snapshots()`, `TestContentVersion` (content-derived stamp), `TestCourseGraphBundleIsStable`, `TestAppParts` (gapless parts, one IIFE, `node --check`, `site/app.js` equals the join), `TestContentCounts` (`content_counts()` → `course.sayilar`, booklets of one exam counted once), `TestUnreviewableExport` (`window.UNREVIEWABLE` matches the pastToQuiz rule over the real `past_exams.json`, predicate fixtures for the three answer-key shapes).
- `test_site_copy.py` — template copy and UI contracts: Turkish noun forms, `HAS_NOTEBOOK`/`HAS_QUIZ` gates and the no-quiz path, `chipLink()`/`sameRoute()` (no self-links), `#/okuma`/`#/soru` empty states, `runMock` without `window.confirm`, scope badges on `#/sikcikan`, `?soru=` reset on replay, glossary queue, `qa.py` disclaimer gate (temp root via `mirror_entry`), unique top-level names, and the Hatalarım filter counts in node (header, chips, button and rows count the same bank-filtered list; an out-of-range `?unite` is ignored; the unit empty state names the unit; `openMistakes`/`dueCards` skip `window.UNREVIEWABLE` ids), and the Osmanlıca course vitrin (`TestOsmanlicaVitrin`: only the `okunus` course, counts and booklet links equal the data files, every link is a site route or a site asset, every image exists, no NotebookLM, no price/cart/payment words, one `h1`). Node checks skip without node.
- `test_site_artifact.py` — release contract: CSP `script-src 'self' 'wasm-unsafe-eval'` (`'unsafe-eval'` rejected), vendored KaTeX and its digests, `verify_site.py` on good and bad trees, the built `site/` passes; `sw.js` run under node on fakes (install/activate, cache cleanup, busy window left alone, offline fallback and readable `503`).
- `test_search_indexing.py` — no fixed noindex, sitemap lists root plus `ders/` pages, static course/chapter pages.
- `test_smoke_live.py` — `scripts/smoke_live.py`: every app.js marker exists in the template source, the data.js marker is written by `build.py`, and the cizgi marker matches the question's `sayfa` in `data/osmanlica-1/cizgi.json`; tests never hit the network.
- `test_talep_form.py` — `#/talep` posts only to Web3Forms, CSP `connect-src` is exactly that host plus the model download hosts, key from `university.json`, offline queue.
- `test_trap_cards.py` — comic trap cards: node run of `trapBank()`/`reviewBank()`/`czSyncTrapCards()` (`zt:` ids, opened traps get a card, `questionBank()` stays trap-free), `#/tekrar`/`#/hatalar` use `reviewBank()`, `mixPool` questions only.
- `test_brand.py` — brand name, stable `storageKey`, shared emblem geometry, notes don't address the reader as a student.
- `test_book_checks.py` — `data/<slug>/book_checks.json` shape and its embedding in `data.js`.
- `test_okuma.py` — `data/osmanlica-1/okuma.json` shape and the `okuma.js` bundle.
- `test_cizgi.py` — `cizgi.json` schema, book pages, textless WebP panels, audio windows, the question→panel page-intersection lookup (app.js `pageSet` compared with `content_check.cz_pages` in node; a stale `?p=` link falls back to the strip's first panel), `cizgi.js` bundle, panel clips (added only when the MP4 exists, muted, on tap), the hareke game (`TestHarekeGame`: vowel gate, words in the comic, round and same-spelling pairs in node), `scripts/cizgi_video.py` helpers (Pillow-free stub); `TestCizgiCompleteness` (every unit has `kural`, ≥ 5 `tuzaklar` and `ozet`; known gaps in `EKSIK_OZET`, comic courses carry `courses.json` `kitap_on_sayfa` except `ON_SAYFA_YOK`; both lists must shrink, a fixed gap fails until removed), `TestCizgiSesYerel` (TTS spelling, long-balloon split, `ses_sorunlari()` noise floor and murmur tail on synthetic frames), `TestCizgiBudget` (panel ≤ 250 KB, unit average ≤ 150 KB and total ≤ 6 MB, alt text ≥ 40 chars), `TestCizgiReport` ("Hata bildir" link round-trips through `parseLoc()`), `TestCizgiEffect` (`czEffect()` in node), `TestCizgiConceptPanel` (`czPanelHit()` in node, script on stdin because the data outgrows argv: a panel's own text finds it with its picture, an unrelated concept finds none), `TestCizgiMapPins` (map stop state and hook/trap split in node; every stop names an existing strip inside the image), `TestCizgiPrintSummary` (`printCizgiHtml()` in node: every stop with its pages, traps only in the trap box, density class).
- `test_chat.py` — chat corpus generation/parse, export, OKF page, the `#/soru` retrieval thresholds read from `app.js`, and the on-device answer (`TestOnDeviceAnswer`: WebLLM digests, model ids exist in the vendored library, `ai.courses` are real and whitelisted, no model call without sources, node run of `aiMessages`/`aiClean`/`aiAnswerHtml`).
- `test_reports.py` — `scripts/unit_report.py --strict` (cancelled questions are information, conflicts and unitless questions fail, the repo passes), `scripts/content_coverage.py` gaps and the `--cizgi-sira` order (`comic_queue()`).
- `test_check_chat_corpus.py` — `scripts/check_chat_corpus.py` errors and warnings, abbreviation-safe sentence count; repo corpora stay error-free.
- `test_study_app.py` — `scripts/build_study_app.py`: one self-contained HTML, embedded data, deck fallback, `</script>` safety, four question types, `qid` stability, review schedule, backup, per-course progress key migration; `pipeline.parse_cards`.
- `test_extension.py` — `extensions/notebooklm-study-app/`: minimal MV3 manifest, no remote code, `app-shell.js` up to date, `core.js` in node matches the builder (`questionId` = `_qid`).
- `test_link_skill.py` — `generator/scripts/link_skill.py`.
- `__init__.py` — package marker for discovery.

## Local Contracts
- Load `scripts/` modules by file path (`importlib.util.spec_from_file_location`); `scripts/` and `generator/scripts/` are not packages (put the latter on `sys.path`).
- Filesystem tests monkeypatch module-level `ROOT`/`SLUGS` to a temp directory; never write into the real `data/` or `site/`.
- Fix a wrong expectation instead of weakening the assertion. Node-based checks skip when `node` is missing.

## Work Guidance
- Add a test when introducing a new export contract, graph relation, quiz invariant or site rule.

## Verification
- `py -3 -m unittest discover -s tests` must exit 0; CI runs it on every push to `main` and every pull request (`.github/workflows/tests.yml`).

## Child DOX Index
- None. Flat set of test modules.
