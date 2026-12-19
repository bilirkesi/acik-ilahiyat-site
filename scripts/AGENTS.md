# scripts/

## Purpose
- Flat collection of Python scripts that move content between sources, `data/`, `site/`, `okf/`, and NotebookLM.
- `scripts/` is **not** a package (no `__init__.py`); run scripts as files (`py -3 scripts/<name>.py`) or load them by path in tests.

## Ownership
Extraction (PDF → `data/`):
- `extract_turk_dili_exams.py`, `extract_ataturk_exams.py`, `extract_osmanlica_exams.py` — past-exam PDFs → `data/<slug>/past_exams.json`. `extract_osmanlica_exams.py` is non-destructive: a session whose PDF is not in `assets/osmanlica-1/aof/` stays in the JSON (`merge_exams`), `unit`/`explanation`/`stem` written straight into the JSON survive a re-extraction (`carry_annotations`), and `prune_images` deletes only scans no longer referenced — a bare "wipe the image folder and rewrite the file" run once deleted 248 scans and blanked 453 image-only options across the 12 vize sessions (restored, and `tests/test_past_exams.py` now fails on a missing scan). A key that the PDF parse gets wrong is fixed in the extractor, not only in the JSON: `extract_ataturk_exams.py` `KEY_FIXES` (2021-2022 key shifted by one question; Q1 from the textbook) runs after extraction and sets the session's `key_note`. `tests/test_past_exams.py` fails when a question repeated in another year (same stem and options) has a different answer.
- `extract_aof_infographics.py` — AÖF infographic PDFs → high-DPI page PNGs.

Generation (`data/` → richer content):
- `generate_unit_quizzes.py` — past-exam + textbook (`Kitap`) sources → `data/<slug>/unit_quizzes/unit-N.json`. Shuffles options; holds per-course NotebookLM ids and unit titles. Only for the AÖF courses; a course that has no past exams uses `generate_assessments.py`.
- `generate_assessments.py` — for a course whose units are its chapters: one unit quiz per chapter, limited to that chapter's own sources, plus the three practice exams (`vize`, `final`, `yaz-kursu`) → `data/<slug>/unit_quizzes/unit-N.json` and `data/<slug>/exams/*.json`. Reads the plan, the sources and the course's own `grounding` from `courses.json`. Exam titles and the unit-quiz title prefix follow the course's language (`Turkish` → "Ara Sınav", "Bölüm N"). The questions' language is checked after the download: the CLI's output language is a global setting, so a quiz can come out in the wrong language; it is then regenerated.
- `render_unit_infographics.py` — book unit summaries → unit infographics.
- `update_notes_from_kitap.py` — refreshes study notes from `Kitap.pdf`, embedding citations.
- `generate_chat.py` — a course's chapters → a question-answer corpus in `data/<slug>/chat.json`. One
  `notebooklm ask` per chapter (scoped to that chapter's sources with `-s`) returns the questions a student
  would ask and the answers; the prompt asks for source citations, and the answer's `references` become the
  item's source list. The site is static, so the corpus is built here rather than asked live in the browser.
  `--only N` limits it to one chapter, `--force` regenerates, `--count` sets the questions per chapter,
  `--normalize` only repairs the citation numbers of an existing corpus. The chapter's sources come from the
  plan's `source_ids`; they are matched against `state.json` by the source's `id` field and sent to the CLI as
  `nlm_id`, or the source's own `id` when the state records none (`notebook_source_id()` in
  `generator/scripts/common.py`), and an id that matches nothing is resolved by keyword and number (e.g. `osm1-kitap-2`).
  `with_authority()` then adds the course's textbook when none of the chapter's sources is top tier, the
  same rule the note and quiz pipelines use: a chapter planned on captions alone is still answered from the
  book, and `--normalize` lists that book as the fallback source.
  `renumber_citations()` drops the citation markers that point outside the source list (NotebookLM sometimes
  numbers a source of the whole notebook), renumbers the rest from 1, and falls back to the chapter's sources
  when no marker fits. `ensure_authority()` then appends the chapter's top-tier source when the answer cited
  only lower tiers even though the book was in the ask's scope, so every item lists the textbook and
  `check_chat_corpus.py` has nothing to warn about on grounding; `--normalize` applies the same rule to an
  existing corpus without asking NotebookLM again.
- `render_brand_icons.py` — the brand emblem (an open book with light behind it) from one geometry: writes
  `generator/site-template/favicon.svg` and `crest.svg` plus the PWA icons (`icons/*.png`, Pillow). The crest
  in `app.js` carries the same coordinates; `tests/test_brand.py` compares them.
- `export_app_shell.py` — writes `extensions/notebooklm-study-app/app-shell.js` (`globalThis.STUDY_SHELL`) from `build_study_app.py`'s `CSS`, `HTML` and `JS`, so the Chrome extension renders the same page instead of a copy. Re-run it after changing either constant; `tests/test_extension.py` fails when the file is stale.
- `export_chat_site.py` — `data/<slug>/chat.json` → `site/chat.js` (`window.CHAT`), the bundle the
  question-and-answer page retrieves from.
- `generate_chapter_audio.py` — per chapter, a NotebookLM audio overview limited to the chapter's `source_ids` plus the textbook when the chapter has none (the course's own language, `deep-dive`/`short` by default) → raw `assets/audio/<slug>/chapter-N.mp4` → ffmpeg mono 64 kbps `site/audio/<slug>/chapter-N.mp3` + `data/<slug>/audio.json`. Needs the `notebooklm` CLI (logged in) and ffmpeg with libmp3lame (ffprobe optional; on the owner PC ffmpeg is not on PATH, pass `--ffmpeg`); skips existing MP3s unless `--force`; `--transcode-only` re-encodes downloaded files; `--profile` picks a notebooklm-py profile (a second Google account with the notebook shared to it, for its own audio quota). The `-s` id comes from `notebook_source_id()` (`nlm_id`, else the source's own `id`); the script exits if it is not a UUID. A chapter that cannot be generated (quota, expired session) is skipped and the run continues; the script then exits non-zero and lists the chapters it could not produce.

Export (`data/` → site/bundle):
- `build_study_app.py` — one course's pipeline data (`study_plan.json`, `quiz.json`, `unit_quizzes/`, `chat.json`, `flashcards.json`, `state.json`) → `site/apps/<slug>.html`: a single self-contained study app (panel, cards, chapters, quiz, sources; search; progress in `localStorage[storageKey + ".app." + slug]`, one key per course) with inline CSS/JS and no external asset, so it opens from `file://`, works offline and publishes as one file. The deck falls back from `flashcards.json` to `chat.json`, then to the quiz's correct options. The quiz tab keeps all four NotebookLM types: an option question grades on the click (`multiple_select` on the whole set after "Kontrol et"), a `fill_in_the_blank` / `short_answer` reveals its answer and asks the reader whether they knew it
  ("Bildim" / "Kısmen bildim" / "Bilemedim"). Every answer gets one of three verdicts: doğru, kısmen doğru
  (no point, amber) and yanlış; a selection that is only part of a `multiple_select` answer, or a source
  option marked `isPartiallyCorrect`/`partial`/`status: "partial"`, reports as kısmen doğru.
  Every question carries `qid`, its normalized stem (whitespace collapsed, lowercased) hashed with
  djb2/32-bit into base36 (`_qid`), so a rebuilt or reordered quiz keeps each question's history;
  unit titles travel once in the payload's `units` map (`{"8": "..."}`), not on every question.
  Each answer is logged in the course's own `localStorage` key as `q[qid] = {n, ok, part, bad, box, due}`
  (`due` is a day number, days since the epoch) and each wrong pick as `pick["<qid>:<option index>"]`;
  entries whose question no longer exists are dropped on load. The schedule is
  `STEPS = [0, 1, 3, 7, 16]` days: a right answer moves up one box, a partly right one stays where it
  is and returns tomorrow, a wrong one drops to the first box and returns tomorrow; a question never
  repeats inside one run. Only an already answered question can be due: an unseen one belongs to the
  Test tab, so the queue never becomes a second copy of the whole quiz. The **Tekrar** tab lists what
  is due and starts a review run over those questions (a review run never updates the best score, its result screen carries no pass mark and leads back to Tekrar because the questions return tomorrow);
  the panel adds a "Soru analizi" card with accuracy, the most-missed questions, the most-chosen
  partly correct options and the most-chosen wrong options (kept apart: a partly correct option is
  not a trap). Shuffling a question's
  options resets that question's option counts and keeps its review history. The panel
  carries two progress bars (completed chapters, known cards) and each chapter card has a
  "Tamamlandı işaretle" toggle; both live in the same `localStorage` key as the rest of the app's
  progress. The Tekrar tab's label carries today's due count (`Tekrar (3)`, `title` explains it) and the
  view says how many questions are due today; `record()` repaints the count as soon as an answer is logged,
  and so does every view change. The panel's "Yedek" card downloads the app's `localStorage` key as JSON
  (`{v, app, saved, st}`, file name `<storageKey>.<slug>-yedek-<date>.json`; `st` alone is accepted too) and
  restores a chosen file after a confirm, then reloads the page so the load-time prune runs. The key is
  per course on purpose: the first build kept all four apps in one shared `<storageKey>.app` key, so an
  app's load-time prune deleted another course's answers. A log left under that shared key is moved into
  the running course's key once and the shared key is removed; the prune only ever sees one course's
  questions, so it can no longer reach another course's log.
  `--all` builds every course, `--out DIR` moves the folder, and a course with no `study_plan.json` is skipped.
- `export_unit_quizzes_site.py` — `unit_quizzes/*.json` → `site/unit_quizzes.js` (`window.UNIT_QUIZZES`).
- `export_past_exams_site.py` — `past_exams.json` → `site/past_exams.js` (`window.PAST_EXAMS`); adds unit/chapter tags, answer key, and auto-generated solutions.
- `exam_forecast.py` — measures the `#/sikcikan` forecast honestly. `snapshot <exam-id>` freezes the page's prediction (same counting as `app.js` `pastFreq()`: unit shares in the exam's scope, answers correct in ≥2 years, top concepts) into `data/forecasts/<exam-id>.{json,md}` before the exam and refuses to overwrite it without `--force`. `add <slug> <file> --exam <exam-id> [--group A]` appends the real exam's questions (past_exams JSON or plain text `1. kök / A) şık / Cevap: C / Ünite: 3`, or a trailing `Cevap anahtarı: 1-C 2-A`) to `data/<slug>/past_exams.json` as a new session tagged `forecast_exam`; every question needs a correct option. `compare <exam-id>` scores the frozen forecast against those questions (scope hit, unit-share error vs an equal-share baseline, top-2 units, frequent-answer and concept hits) into `data/forecasts/<exam-id>-sonuc.{json,md}` and writes the summary to `university.json` `forecast.results`, which `#/sikcikan` shows as a "Tahmin karnesi". `backtest [--write]` predicts each past year from the earlier ones and compares year half-lives; `--write` stores the pick as `forecast.halfLife` (kept unweighted unless it lowers the mean unit error by ≥0.5 points per course). It edits only the `forecast` key, keeping `university.json`'s hand formatting. Concepts need `node` (reads `site/interactive.js`). The site shows the frozen prediction itself: `generator/scripts/build.py` ships a compact card of each snapshot as `forecast.snapshots`, rendered on `#/sikcikan` and `#/puan`, while `compare` keeps filling `forecast.results` for the scorecard.
- `build_notebooklm_prompt.py` — the site generator as one NotebookLM brief: reads `university.json`, `courses.json`, `data/<slug>/` (chapter titles, per-course counts, sample questions, real past-exam questions from `past_exams.json` with their session labels, glossary) and the frozen forecast (`data/forecasts/2026-guz-vize.json` unit shares, frequent answers, concepts; `data/forecasts/backtest.json` for the equal-split baseline) and writes `generator/notebooklm-prompt.md` (a data summary to upload as a notebook source plus the `make me a site` chat prompt). The shares keep the model from assuming an equal unit split, and an empty `forecast.results` is stated as an empty scorecard instead of an invented result. The prompt states the prototype's output rules: scope and basis are separate lines with each label written once (never `Dayanak: Kapsam: ... · dayanak: ...`), past questions appear as a real, year-filtered question bank, not only as a count, and a frequent answer whose unit is outside the vize scope is labelled `kapsam dışı` instead of being offered as exam priority (the brief marks it in the frequent-answer line itself). Re-run it when the data changes; it is the experiment's only source of truth, not part of the build.
- `cizgi_ses_colab.py` + `cizgi_ses_ekle.py` — comic-strip recordings. The first runs in a Colab cell (Vertex AI, `gemini-3.1-flash-tts-preview`, Defne = Leda, Nuri = Charon, one single-voice request per balloon (Arabic-script runs in a balloon, such as Osmanlıca letter samples, are dropped before speaking because the Turkish letter name is beside them), 0.35 s between balloons and 0.6 s between panels, ffmpeg loudnorm → mono 48 kbps MP3) and uploads `u<unit>-s<strip>.mp3` + `ses.json` (panel start seconds) to the Drive folder `acik-ilahiyat-cizgi-ses`; set `CZ_PROJECT` to a project with billing and the Vertex AI API on, `CZ_SLUG` to the course (default `ataturk-ilkeleri-1`) and optionally `CZ_UNIT`. A re-run resumes: a strip already in Drive (listed in `ses.json` with its MP3 present) is skipped, so delete its MP3 there to record it again. It then transcribes each strip with `gemini-2.5-flash` and prints `UYARI` when the transcript length is more than 15% off the script or the style prompt was read aloud (`CZ_CHECK=0` skips it). The second copies them to `site/audio/<slug>/cizgi-*.mp3` and writes each strip's `ses` field in `data/<slug>/cizgi.json`.
- `cizgi_flow_prompts.py` + `cizgi_panel_ekle.py` — comic panels. The first prints one Google Flow (Nano Banana) prompt per panel of `data/<slug>/cizgi.json` (style, the two fictional narrators, the Turkish `sahne`, no text in the image); `--video` prints the matching Veo/Omni clip prompt instead, giving the finished panel still as both the first and the last frame (Veo 3.1 Lite makes 4/6/8 s clips, Omni Flash 1.2 3–10 s without a Google AI subscription and 3–15 s with Plus/Pro/Ultra; both only 16:9 or 9:16, and every clip carries its own audio, which the edit mutes). Flow itself has no public API, so the clips are made in the browser. The second turns downloaded `u<unit>-s<strip>-p<panel>.(png|jpg|webp)` files into 768 px WebP under `site/assets/<slug>/cizgi/` (needs Pillow). The whole workflow is `skills/cizgi-roman/SKILL.md`.
- `cizgi_video.py` — comic strips → video. For each strip of `data/<slug>/cizgi.json` it builds a 1080×1920 MP4: every panel becomes a frame from its textless WebP (blank balloon band trimmed if the panel has one, blurred still behind, title header, the HTML balloons drawn as speech bubbles below, Arabic-script runs shaped right-to-left), held for its window in `ses.paneller` with a slow Ken Burns push, and the strip's own `site/audio/<slug>/cizgi-u<unit>-s<strip>.mp3` is muxed at 48 kHz so the video matches the `#/cizgi` reading second for second. The source MP3 is 24 kHz (Gemini TTS) and some players mis-pitch a 24 kHz MP4, so the mux resamples: content, speed and sync are unchanged, only the sample rate moves. The last panel is stretched to the real MP3 duration so audio never runs past the picture. Output goes to `artifacts/cizgi-video/` (git-ignored), one file per strip; `--unit`/`--strip` narrow the run. The copies the site serves are re-encoded to 720p H.264 (CRF 31, 96k AAC, `-ar 48000`, `+faststart`) under `site/assets/<slug>/cizgi-video/u<unit>-s<strip>.mp4`, which is where `build.py` looks before adding `s.video`; a 720p copy made without `-ar 48000` keeps the source's 24 kHz and plays mis-pitched in some players. Needs Pillow and ffmpeg (an `imageio-ffmpeg` wheel is enough, or `CIZGI_FFMPEG=/path/to/ffmpeg`), and DejaVu: the font path is `CIZGI_FONT_DIR`, else the git-ignored `assets/fonts/dejavu/`, else `/usr/share/fonts/truetype/dejavu` (the Windows owner PC has no system DejaVu, so the three TTFs live under `assets/`). Arabic-script balloons additionally need Pillow built with libraqm, which the Windows wheel lacks; a course whose balloons carry Arabic must be rendered where raqm is present. Pillow is optional at import time: without it the module still loads and `main()` exits 2 with a pip hint, and `tests/test_cizgi.py` exercises `segs` and `trim_blank_top` through a Pillow-free image stub, so the stdlib-only CI suite stays green.
- `export_okf.py` — course data → the `okf/` Markdown bundle; wipes `okf/` except `okf/AGENTS.md`. Every input is read before the wipe, so a broken JSON file or a missing `node` leaves the previous bundle intact instead of a half-written one. It also writes each course's question-and-answer page (`courses/<slug>/chat.md`) from `data/<slug>/chat.json`.

Release (`site/` → host):
- `verify_site.py` — the artifact contract `.github/workflows/static.yml` runs before publishing and again after it: required shell and `vendor/katex/` files exist, the CSP's `script-src` is exactly `'self'`, there is no inline `<script>`, `pu-version` equals `sw.js`'s `VERSION` and every `SHELL` path is on disk (with no `vendor/` path in the shell), the artifact stays under 1 GiB with no file over 100 MiB, and committed WebP copies are actually listed in `data.js` (a Pillow-less build drops them). `--deploy` fails on a leaked `AGENTS.md`; `--url` polls the live `index.html?build=<v>` until it serves the local `pu-version`, retrying for CDN lag.
- `vendor_katex.py` — downloads KaTeX 0.16.9 into `generator/site-template/vendor/katex/` and verifies all 24 pinned SHA-256 digests (its MIT `LICENSE` included); `--check` verifies offline without the network. Bump `VERSION`, `BASE` and `FILES` together when upgrading.

Infographic QA/repair:
- `compare_nlm_infographics.py`, `fix_infographic_text.py`, `generate_nlm_infographics.py`.
- `recreate_structure.py`, `recreate_build_manifest.py`, `recreate_render_html.py`, `recreate_chrome_shot.py` — rebuild infographic HTML/PNG from a structure manifest.

NotebookLM maintenance (needs the `notebooklm-py` CLI):
- `add_aof_sources_to_notebooks.py`, `dedupe_notebook_sources.py`.

OCR (Windows-only, for image-based PDFs that NotebookLM indexes as page images only):
- `ocr_pdf_win.ps1` — rasterizes PDF pages with `Windows.Data.Pdf` and recognizes them with `Windows.Media.Ocr`, so no poppler/ghostscript/tesseract is needed. `-Path` (one or many), `-Dpi` (200), `-MaxWidth` (3000), `-Pages "1-10"`, `-Lang` (defaults to the first installed recognizer), `-OutDir`/`-OutFile`; stdout carries `=== <file> | sayfa N/M ===` page markers.
- `ocr_win.ps1` — the same WinRT bridge for a single image file.
- Both are PowerShell 5.1 scripts (the WinRT `IAsyncOperation`→`Task` bridging is why they are not Python) and need a Windows OCR language pack; the owner PC has only `tr`, which reads Latin text but turns `I` into `İ`.
- To make an already-uploaded image-only source searchable, pipe the text back into it: `powershell -File scripts/ocr_pdf_win.ps1 -Path belge.pdf | notebooklm source append <source-id> -` (no extra source slot is used).
- These two scripts are currently listed in `.git/info/exclude`, so they exist only on this machine.

Validation:
- `check_quiz_answers.py` — integrity check across all quiz JSON plus `site/unit_quizzes.js` consistency. Question types come from `generator/scripts/quiz_types.py`; a type outside that list is reported as unknown.
- `check_chat_corpus.py` — validates every `data/<slug>/chat.json`: each item needs a question, an answer, a chapter
  inside the plan and at least one source; the answer's `[n]` markers must index that source list; questions must not
  repeat within a course; placeholder answers ("bilmiyorum", "as an ai") fail. Answers outside 2–5 sentences, short
  answers and chapters without questions are warnings. Each item's source list is also checked for the course's top
  `grounding.tiers` source (the textbook): a chapter whose items list captions only warns, and `--strict` makes it an
  error (`generate_chat.py` writes the book into every item, so a regenerated corpus is clean on this check). Errors exit 1;
  `--slug` limits the run, `--quiet` hides warnings.
- `audit_sources.py` — per chapter, the `grounding.tiers` rank of assigned and cited sources; flags chapters with no textbook source. `--strict` exits 1 when a course notebook has no textbook at all.

## Local Contracts
- Most export scripts define `ROOT` and a `SLUGS` list at module level; tests monkeypatch these to run against a temp directory. Keep them module-level and reassignable. `SLUGS` comes from `courses.json` (`course_slugs()` in `generator/scripts/common.py`), so a new course needs no edit in the export scripts.
- Readers use `encoding="utf-8-sig"`; writers use `encoding="utf-8"` with `ensure_ascii=False`, so a data JSON stays strict-JSON valid (no BOM).
- Bundle writers use `newline="\n"`, so a published bundle is the same bytes on every platform.
- Several scripts depend on `coursegraph.past_exams` (imported after a `sys.path.insert(0, ROOT)`); keep that import order.
- NotebookLM generation prompts end with `grounding_rules(university)` and pick sources through `with_authority` (both in `generator/scripts/common.py`, imported after a `sys.path.insert` of `generator/scripts`). New generators must do the same.
- The NotebookLM CLI's output language is a global, account-wide setting: `cli_language()` in `common.py` always sets it (even when the old value cannot be read — skipping that produced artifacts in the wrong language) and restores it afterwards; `cli_language_set()` does the setting and confirms it took effect. `text_language()` in `common.py` guesses a text's language (`tr`/`en`) so a generator can check what came back.
- The NotebookLM CLI comes from `notebooklm-py` (`py -3 -m pip install "notebooklm-py[browser]"`, then `notebooklm login` once; the browser download happens on first login). Scripts never hardcode a machine-specific path: `add_aof_sources_to_notebooks.py`, `dedupe_notebook_sources.py`, `generate_unit_quizzes.py`, and `generate_nlm_infographics.py` resolve it with `find_cli()` from `generator/scripts/common.py` (PATH, then the running interpreter's `Scripts` folder, then `~/.local/bin` and `~/.cargo/bin`) and fall back to `require_cli()`, which prints the install instructions. `generate_chapter_audio.py` resolves `notebooklm` from PATH instead (override with `--notebooklm`).

## Work Guidance
- After editing `data/`, re-run the relevant extract/generate/export script, then regenerate the graph (see `coursegraph/AGENTS.md`) so `site/` and the index stay in sync.
- Do not add third-party dependencies; the scripts target Python 3 stdlib (Pillow only where noted for image work).

## Verification
- `py -3 scripts/check_quiz_answers.py` exits 0 when all quiz data and the site bundle agree.
- `py -3 scripts/verify_site.py site` exits 0 when the built artifact satisfies the release contract (`--deploy` and `--url` add the publish-time checks).
- `py -3 scripts/vendor_katex.py --check` exits 0 when the vendored KaTeX files match their pinned digests.
- `py -3 scripts/audit_sources.py` before regenerating a course's content, to see which chapters rest only on lecture captions.
- `py -3 -m unittest discover -s tests` covers `chapter_meta`/`build_solution`, the unit-quiz export, and the OKF export's "a broken input leaves the bundle intact" guarantee (`tests/test_exports.py`).

## Child DOX Index
- None. Scripts are a flat list, not nested boundaries.
