# scripts/

## Purpose
- Flat collection of Python scripts that move content between sources, `data/`, `site/`, `okf/`, and NotebookLM.
- Not a package (no `__init__.py`): run as files (`py -3 scripts/<name>.py`) or load by path in tests. Each script's docstring and `--help` hold its full behaviour; this file keeps the contracts.

## Ownership
Extraction (PDF → `data/`):
- `extract_turk_dili_exams.py`, `extract_ataturk_exams.py`, `extract_osmanlica_exams.py` — past-exam PDFs → `data/<slug>/past_exams.json`.
  - `extract_osmanlica_exams.py` is non-destructive: sessions whose PDF is absent stay (`merge_exams`), hand-written `unit`/`explanation`/`stem` survive (`carry_annotations`), `prune_images` deletes only unreferenced scans. Never "wipe and rewrite" the image folder; `tests/test_past_exams.py` fails on a missing scan.
  - `extract_ataturk_exams.py` and `extract_turk_dili_exams.py` are non-destructive like `extract_osmanlica_exams.py`: `merge_exams` keeps sessions the folder's PDFs do not produce (the five Atatürk booklet PDFs hold only 20 questions per vize; the 60-question sessions and finals came from `import_aof_exams.py`), `carry_annotations` keeps hand-written question fields (`unit`, `explanation`, `stem`), session fields (`forecast_exam`, `key_note`) and old questions the new parse does not read (hand inserts such as the two cancelled Atatürk vize questions 2025/26 n11, 2023/24 n56). `import_aof_exams.py` calls `carry_annotations` when it replaces an existing session, so re-importing a PDF keeps those pins too. Both import `pypdf` only while reading a PDF, because the tests load them where it is not installed (CI).
  - A key the PDF parse gets wrong is fixed in the extractor, not only in the JSON: `extract_ataturk_exams.py` `KEY_FIXES` (2021-2022 key shifted by one) sets the session's `key_note`.
- `import_aof_exams.py <slug> <pdf>... [--exam <id>]` — splits newer AÖF PDFs by their session headers (vize/final/yaz, groups A-E) and merges sessions without touching others; `strip_page_header` runs on every write and `<slug> --clean` cleans stored stems without PDFs; `MANUAL` adds questions the parse misses. Splitting needs `pymupdf`; `--clean` and tests do not. Read the PDF header, not the file name.
- `extract_aof_infographics.py` — AÖF infographic PDFs → high-DPI page PNGs.

Generation (`data/` → richer content; all NotebookLM generators follow the Local Contracts below):
- `generate_unit_quizzes.py` — past exams + `Kitap` → `data/<slug>/unit_quizzes/unit-N.json` (AÖF courses).
- `generate_assessments.py` — course whose units are its chapters: one unit quiz per chapter plus `vize`/`final`/`yaz-kursu` exams; checks the output language and regenerates a quiz that came back in the wrong one.
- `generate_chat.py` — chapters → `data/<slug>/chat.json` (one `notebooklm ask` per chapter scoped with `-s`). `--only N`, `--force`, `--count`, `--normalize` (repair citations of an existing corpus). `renumber_citations()` drops markers outside the source list; `with_authority()`/`ensure_authority()` make every item list the textbook.
- `generate_chapter_audio.py` — per-chapter NotebookLM audio overview → `site/audio/<slug>/chapter-N.mp3` (ffmpeg mono 64 kbps) + `data/<slug>/audio.json`. Needs ffmpeg with libmp3lame (`--ffmpeg` on the owner PC), `--profile` for a second account's quota, `--force`, `--transcode-only`; exits non-zero listing chapters it could not produce.
- `update_notes_from_kitap.py` — refreshes study notes from `Kitap.pdf` with citations.
- `render_unit_infographics.py` — book unit summaries → unit infographics (Playwright).
- `render_brand_icons.py` — the emblem → `generator/site-template/favicon.svg`, `crest.svg`, `icons/*.png` (Pillow); `tests/test_brand.py` compares with `app.js` `crest()`.
- `build_notebooklm_prompt.py` — writes `generator/notebooklm-prompt.md` (the generator as one NotebookLM brief, with real past questions and frozen forecast shares). Experiment input, not part of the build; regenerate instead of hand-editing.
- Comics (`skills/cizgi-roman/SKILL.md` is the workflow):
  - `cizgi_flow_prompts.py` — Google Flow panel prompts from `cizgi.json` (`--video` for clip prompts). `cizgi_panel_ekle.py` — downloaded panels → 768 px WebP under `site/assets/<slug>/cizgi/` (Pillow).
  - `cizgi_ses_colab.py` — runs in Colab (Gemini TTS: the Gemini API free tier when the Colab secret `GEMINI_API_KEY` is set, otherwise Vertex AI with `CZ_PROJECT`; waits a minute on HTTP 429; one single-voice request per balloon, Arabic-script runs dropped, loudnorm mono 48 kbps MP3) → Drive folder `acik-ilahiyat-cizgi-ses`; env `GEMINI_API_KEY`, `CZ_PROJECT`, `CZ_SLUG`, `CZ_UNIT`, `CZ_CHECK`; resumes by skipping strips already in Drive. `cizgi_ses_ekle.py` copies them to `site/audio/<slug>/cizgi-*.mp3` and writes each strip's `ses`; an optional `kaynak` string in `ses.json` overrides the Gemini label (used when the recordings come from another engine, e.g. Edge TTS).
  - `cizgi_ses_yerel.py <slug> <units> <out> --ref Defne=a.wav --ref Nuri=b.wav [--kontrol]` — the no-API path (owner rule 2026-12-25: no API key, no Vertex): Chatterbox Multilingual (MIT) runs locally, each voice imitated from a 10-15 s clip cut from an older recording; `okunus()` spells out digits, years, Roman numerals, `Hz.`/`b.`, brackets and hyphens (the model garbles digits); balloons over 120 characters are split at sentence ends. Same output folder shape as the Colab script (`ses.json` carries `kaynak`), resumes by skipping strips in `ses.json`; `--kontrol` transcribes with faster-whisper (`medium`, int8) and flags similarity < 0.8. Needs `torch`, `chatterbox-tts`, `faster-whisper` in a separate venv (imported lazily, so tests load it stdlib-only); ~4x real time on 4 CPU cores. `TELAFFUZ` holds TTS-only respellings for words the model misreads (`İshak` → `İs hak`, `özlü` → `öz lü`, `fiil` → `fîil`, ayn apostrophes in `fâ'il`/`mef'ûl`); the balloon text stays as written. Add a row only after checking it with Chatterbox + faster-whisper.
  - `cizgi_ses_duzelt.py <slug> <unit> <strip> <panel> <balloon> --ref ... [--sart WORD] [--yaz]` — re-voices one balloon in an existing strip MP3 (pronunciation fixes) instead of the whole strip: finds the balloon by the digital-silence gaps `cizgi_ses_yerel.py` inserts (0.35 s between balloons, 0.6 s between panels), makes `--deneme` takes, keeps the one faster-whisper hears closest to the text (`--sart` word required), matches its loudness, splices it in and shifts later `ses.paneller` and `ses.sure`. Same venv as `cizgi_ses_yerel.py`.
  - `cizgi_panel_colab.py` — open-weights panel path when Flow quota runs out (owner choice 2026-12-26, first used for `turk-dili-1` unit 6): runs in Colab (T4) with FLUX.2 [klein] 4B (Apache 2.0, diffusers git main, 4 steps, guidance 1.0), no API key. `CZ_SLUG`, `CZ_UNIT`, `CZ_STRIP` (`1`, `1,3` or `hepsi`: the model loads once for all strips), `CZ_PANELS` (`u6-s2-p2,u6-s3-p4`: redraw only the panels the eye check rejected), `CZ_HARITA=1` (map, no reference), `CZ_GIT_REF` (branch or commit the raw files come from), `CZ_SAHNE_EN` (repo path of the English scenes, `scripts/cizgi_sahne_en/<slug>-u<N>.json`: `{"<strip>": {"<panel>": …}, "harita": …}`; the Qwen3 text encoder ignores Turkish scenes), the English scene file's `karakterler` holds the narrators' exact English descriptions (the Turkish `tanim` let klein vary Nuri's beard); `CZ_REFS` (`u3-s3-p1@x0,y0,x1,y1`: a cropped panel of any unit showing both narrators; a full scene reference gets its composition copied). Writes 768×1029 WebP q75 (map 768×1024) plus `karsilastirma.jpg` (one row per strip, the old Flow panel inset when the site has one) and `cz-panel.zip`. klein miscounts objects, draws a narrator twice or lends Nuri another elder's beard when a scene has extra people (give such panels only the two narrators), and may top a dome or minaret with a cross: check every panel by eye, finials included (a small cross can be painted over with the sky colour) (text leak, narrators, setting, counts) and redraw with another `CZ_SEED`; panels reach the site only through `cizgi_panel_ekle.py`.
  - `cizgi_video.py` — strips → 1080×1920 MP4 in git-ignored `artifacts/cizgi-video/`, synced to `ses.paneller`, last panel stretched to the MP3 length. Site copies: 720p H.264 under `site/assets/<slug>/cizgi-video/`, always re-encoded with `-ar 48000` (24 kHz TTS audio plays mis-pitched otherwise). Needs Pillow (optional at import), ffmpeg (`CIZGI_FFMPEG`), DejaVu (`CIZGI_FONT_DIR`, else `assets/fonts/dejavu/`); Arabic balloons need Pillow with libraqm (not in the Windows wheel).

Export (`data/` → site/bundle):
- `export_past_exams_site.py` → `site/past_exams.js`; `export_unit_quizzes_site.py` → `site/unit_quizzes.js`; `export_chat_site.py` → `site/chat.js`.
- `build_study_app.py` — one course → `site/apps/<slug>.html`, a self-contained offline study app (no external asset). Progress in `localStorage[storageKey + ".app." + slug]`, one key per course (an old shared `.app` key is migrated once); question ids are `_qid` (see root "Two question-id hashes"). `--all`, `--out DIR`. Contracts pinned by `tests/test_study_app.py`.
- `export_app_shell.py` — writes `extensions/notebooklm-study-app/app-shell.js` from `build_study_app.py`; re-run after changing it (`tests/test_extension.py` catches a stale file).
- `exam_forecast.py` — `snapshot <exam-id>` freezes the `#/sikcikan` prediction into `data/forecasts/` (refuses to overwrite without `--force`), `add` appends a real exam as a session tagged `forecast_exam`, `compare` scores it and writes `university.json` `forecast.results` (edits only that key), `backtest [--write]` picks `forecast.halfLife`, `golden [--write]` writes the Altın Sınav list (`data/forecasts/golden.json`: most repeated 20 questions of past finals per course, balanced by unit share, 2-year half-life) with its leave-one-year-out test against random 20, plus `medals`: how often answers that were correct in 3+, 2 or 1 earlier years were correct again; rerun it after any `past_exams.json` or unit change (`tests/test_exam_forecast.py` fails while it is stale). Concepts need `node`.
- `export_okf.py` — course data → `okf/`; reads every input before wiping, so a broken input leaves the old bundle.

Release (`site/` → host):
- `verify_site.py` — artifact contract run by `.github/workflows/static.yml` before and after publishing (shell files, CSP, `pu-version` = `sw.js` `VERSION`, size limits, WebP listed in `data.js`); `--deploy` fails on a leaked `AGENTS.md`, `--url` polls the live version.
- `smoke_live.py [BASE_URL] [--sitemap] [--wait SN]` — post-publish content check: the live `app.js` carries the shipped fix markers (page-intersection panel lookup, bank-filtered counts, unit-filter empty state, stale `?p=` fallback, `UNREVIEWABLE`), `cizgi.js` the book-page fix, `data.js` `window.UNREVIEWABLE`, `index.html` CSP + `pu-version`, and (with `--sitemap`) every sitemap URL answers 200. `--wait` retries while markers are missing — GitHub Pages propagates files per edge, so a single-shot check races the CDN (deploy #246); `static.yml`'s last step runs it with `--wait 240`. `tests/test_smoke_live.py` keeps its markers in sync with the source, so tests never hit the network.
- `vendor_katex.py` — downloads KaTeX 0.16.9 into `generator/site-template/vendor/katex/` against pinned SHA-256s; `--check` verifies offline. Bump `VERSION`, `BASE`, `FILES` together.

Infographic QA/repair: `compare_nlm_infographics.py`, `fix_infographic_text.py`, `generate_nlm_infographics.py`, `ocr_infographics.ps1`, `recreate_*.py` (rebuild infographic HTML/PNG from a structure manifest).

NotebookLM maintenance: `add_aof_sources_to_notebooks.py`, `dedupe_notebook_sources.py`.

Windows OCR: `ocr_infographics.ps1` (above) is tracked; on the owner PC: `ocr_pdf_win.ps1` / `ocr_win.ps1` (listed in that PC's `.git/info/exclude`, so not in the repo) use WinRT `Windows.Media.Ocr` (PowerShell 5.1, needs an OCR language pack; the `tr` pack turns `I` into `İ`). Make an image-only source searchable with `... | notebooklm source append <source-id> -`.

Validation:
- `check_quiz_answers.py` — all quiz JSON plus `site/unit_quizzes.js`; types from `generator/scripts/quiz_types.py`.
- `check_chat_corpus.py` — every `chat.json`: errors exit 1 (missing fields, bad `[n]`, repeats, placeholders); answers outside 2-5 sentences (abbreviations such as `Hz.`, `b.`, `II.` do not end a sentence) and caption-only sources warn (`--strict` makes the latter an error); `--slug`, `--quiet`.
- `audit_sources.py` — per chapter, the `grounding.tiers` rank of its sources; flags chapters without the textbook (`--strict`).
- `unit_report.py [slug…] [--sessions] [--json] [--strict]` — past-exam unit distribution by unit and label source (`manual`/`keywords`/`order`), plus same-stem different-unit conflicts; `--strict` exits 1 on a conflict or a unitless question and is a CI gate (`tests.yml`). Empty/`[Osmanlıca]` image placeholders are skipped in the conflict check; cancelled questions ("Bu soru iptal edilmiştir.", no options, no key) are listed as information and never fail it.
- `content_coverage.py [slug…] [--gaps] [--json] [--strict]` — items per chapter (chat, flashcards, audio) and per unit (unit quiz, past questions, comic strips) with a list of empty cells; comics are optional and never a gap. `--cizgi-sira [final|hepsi]` lists units without a comic by their share of the course's final (or all) past questions: the order for the next comic units. Not a CI gate while known gaps exist (root Known Gaps).
- `graph_coverage.py [--json] [--strict]` — read-only CourseGraph quality report from `coursegraph/index/graph.json`: per course concept/question/comic link coverage, past questions without unit, and comic strips without `depicts_concept`.

## Local Contracts
- Export scripts keep module-level, reassignable `ROOT` and `SLUGS` (tests monkeypatch them); `SLUGS` comes from `courses.json` via `course_slugs()`.
- Read with `encoding="utf-8-sig"`; write `encoding="utf-8"`, `ensure_ascii=False`, `newline="\n"` (no BOM, same bytes on every platform).
- Scripts that use `coursegraph.past_exams` import it after `sys.path.insert(0, ROOT)`; keep that order.
- NotebookLM prompts end with `grounding_rules(university)` and pick sources through `with_authority` (`generator/scripts/common.py`). Source ids go through `notebook_source_id()` (`nlm_id`, else the source's `id`).
- The CLI's output language is account-wide: always set it with `cli_language()`/`cli_language_set()` and check results with `text_language()`.
- Locate the CLI with `find_cli()`/`require_cli()`, never a machine path (`generate_chapter_audio.py` uses PATH or `--notebooklm`).

## Work Guidance
- After editing `data/`, re-run the relevant extract/generate/export script, then regenerate the graph (`coursegraph/AGENTS.md`).
- Stdlib only; Pillow only where noted for image work.

## Verification
- `py -3 scripts/check_quiz_answers.py`, `py -3 scripts/verify_site.py site`, `py -3 scripts/vendor_katex.py --check` exit 0.
- `py -3 scripts/audit_sources.py` before regenerating a course's content.
- `py -3 -m unittest discover -s tests`.

## Child DOX Index
- None. Scripts are a flat list.
