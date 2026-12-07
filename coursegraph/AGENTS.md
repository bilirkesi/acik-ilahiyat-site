# coursegraph/

## Purpose
- Builds and serves a local knowledge graph over course content so the agent can query it precisely instead of scanning raw JSON.
- Provides the MCP server (`opencode.json` → `mcp.servers.coursegraph`) and the browser search index the site loads lazily.

## Ownership
- `indexer.py` — reads `courses.json`, `universities.json`, `data/*/`, `site/interactive.js`; writes `index/graph.json` + `index/meta.json` (with `inputs_sha`, the content digest of `input_files()` plus asset names). Exports `fold`, `tokenize`, `GraphBuilder`, `inputs_sha`.
- `extras.py` — the layers `indexer.build()` adds per course and globally: chapter concepts (`INTERACTIVE[slug].chapters[n].concepts`), flashcards, Soru & Cevap (`chat.json`), chapter audio, images under `site/assets/<slug>/` (`kind`: `notebooklm` | `aof` | `kitap`), book checks with their flags, concept ↔ question links, Osmanlıca readings/glossary and their links to other courses' concepts, frozen forecasts with the matching mock exam, and the artifact catalog (`data/artifacts/catalog.json`, merged with a local `artifacts/catalog.json` when present). One matching rule for all of them: `term_tokens` + `contains_term`.
- `sitekeys.py` — Python twin of `app.js` `hashStr` and the site question ids (`f:`, `u:`, `p:`) and concept-card ids; `graphx.js` is keyed with them.
- `graph.py` — `CourseGraph` query layer: `search`, `explore`, `impact`, `course_overview`, `chapter_detail`, `stats`, `related_nodes`. Loads `index/graph.json`, memoized via `load()`.
- `past_exams.py` — unit/keyword config per course (`COURSE_UNIT_CONFIGS`), `classify_unit`, `extract_keywords`, `annotate_questions`, `unit_coverage`. Consumed by `indexer.py` and the export scripts. The Oracle/IFS programme (`teknik-gelistirim`, `teknik-gelistirim-tr`) has no past exams; its units are its chapters, so its unit titles must stay equal to the chapter titles in its `study_plan.json` (a test checks this). That programme is published from a separate repository (`bilirkesi/acik-akademi`); its config stays here, but the two repositories are independent.
- `mindmap.py` — writes `index/mindmaps/<slug>.json|.html` and `index.json`/`index.html` (Cytoscape) from NotebookLM `mind-map__*.json` plus interactive trees.
- `site_export.py` — writes `site/coursegraph.js` (`window.CG`), the browser search index, and `site/graphx.js` (`window.CGX`): flagged book checks, flagged question ids, per-chapter media flags and chapter concepts with their question ids and Osmanlıca links. `graphx.js` is small and is loaded on every route.
- `server.py` — stdlib-only stdio MCP server exposing the graph to the agent: JSON-RPC 2.0, one message per line, no third-party dependency (`py -3 -m coursegraph.server`).
- `watch.py` — polling watcher that rebuilds on change (`--once` for a single pass, `--check` exits 1 when `meta.json`'s `inputs_sha` differs from the current inputs).
- `index/` — generated but **tracked**. Treat it as build output; regenerate rather than hand-edit.

## Local Contracts
- `fold(s)` lowercases Turkish correctly (`ı→i`, `İ→i`) and maps `â/î/û→a/i/u` via `TR_FOLD_MAP` (the single table; `scripts/exam_forecast.py` imports it and `site/app.js` `CG_FOLD`/`TR_FOLD` must match it, checked by `tests/test_indexer.py` and repo-wide by `tests/test_turkish_fold.py`; never add a second table), then strips other accents with NFD; `tokenize` splits on non-alphanumerics.
- Node ids are `type:course:qualifier`, zero-padded: `course:{slug}`, `chapter:{slug}:{NN}`, `unit:{slug}:{u}`, `uquiz:{slug}:{u}`, `uquizq:{slug}:{u}:{NNN}`, `quizq:{slug}:{NNN}`, `examq:{slug}:{exam}:{NNN}`, `pastexam:{slug}:{exam_id}`, `pastq:{slug}:{exam_id}:{NN}`, `concept:{slug}:{fold(term)[:40]}`, `kw:{slug}:{fold(kw)[:40]}`, `card:{slug}:{NN}:{NNN}`, `qa:{slug}:{NNN}`, `audio:{slug}:{NN}`, `image:{slug}:{stem}`, `bookcheck:{slug}:{NN}:{NN}`, `reading:osmanlica-1:{id}`, `word:osmanlica-1:{ota}`, `forecast:{exam}`, `mock:{exam}`, `artifact:{slug}:{filename}`.
- Relation names: `has_course`, `contains_course`, `has_chapter`, `cites_source`, `defines_concept`, `mentions_concept`, `has_timeline_event`, `mentions_event`, `has_quiz`, `has_exam`, `has_unit`, `has_unit_quiz`, `in_unit`, `in_chapter`, `unit_chapter`, `has_question`, `has_past_exam`, `covers_unit`, `covers_chapter`, `has_keyword`, `cites_past_question`, `has_artifact`, `has_card`, `has_qa`, `has_audio`, `has_infographic`, `has_book_check`, `checks_card`, `checks_qa`, `flags_question`, `flags_concept`, `flags_audio`, `flags_infographic`, `tests_concept`, `has_reading`, `has_word`, `ottoman_text`, `ottoman_word`, `has_forecast`, `forecasts_unit`, `has_mock_exam`, `based_on_forecast`.
- Flags come only from book checks with `durum` `duzeltme` (flag `conflict`) or `kitapta_yok` (`unverified`). A question is flagged when it contains the check's term (its related flashcard titles, else a word shared by its Soru & Cevap item and the correction that occurs in at most two of the course's questions) **and** another distinctive word of the correction, and a term may flag at most `FLAG_MAX_HITS` questions. Past AÖF questions and `kitap`/`aof` images are never flagged; NotebookLM audio and images of the chapter always are.
- `tests_concept` links a question (stem + correct answer) to a concept of the same course whose chapter is in the question's unit; a concept found in more than `GENERIC_SHARE` of the course's questions gets `generic: true` and no links.
- `unit_to_chapters()` takes the unit → chapter map from `data/<slug>/book_checks.json` (`chapters[n].uniteler`, checked against book pages) when the file exists, else the hardcoded config.
- `annotate_questions()` marks each question's `unit_source` (`manual`, `keywords`, `order`). A session of at most `ORDER_MAX_QUESTIONS` questions whose classified units are at least `ORDER_MIN_MONOTONE` non-decreasing is re-labelled by `order_units()` (minimum-cost non-decreasing sequence), because an AÖF single-booklet vize lists questions in unit order. Merged 40-60 question files are left alone.
- `search()` adds `+10` for an exact folded-title phrase key (`inverted["__phr__…"]`), `+3` for title substring, `+1` per inverted-index token hit.
- `build()` shells out to `node` via `dump_interactive()` to read `site/interactive.js`; `node` must be on PATH to rebuild.
- MCP tools in `server.py` are registered with the local `tool(name, description, inputSchema)` decorator; adding a tool means adding one decorated function. `initialize`, `ping`, `tools/list`, `tools/call` (and the `notifications/*` no-ops) are handled in `_handle`: bad arguments answer JSON-RPC `-32602`, a tool exception answers an `isError: true` text result, and stdout carries protocol messages only.
- `opencode.json` starts the server as `py -3 -m coursegraph.server` with `cwd: "."` (the repo root), so `coursegraph` is importable without an absolute `PYTHONPATH`. Never hardcode a machine-specific interpreter path or `PYTHONPATH` there; on POSIX use `python3` instead of `py -3`.
- Unknown course slug in `course_unit_cfg()` falls back to the islam-mezhepleri-tarihi config (backward compatibility).

## Work Guidance
- After changing `data/*/`, `courses.json`, or `site/interactive.js`, regenerate with `py -3 -m coursegraph.watch --once` (graph, mind maps, `coursegraph.js`, `graphx.js`), then `py -3 scripts/export_past_exams_site.py` when unit labels changed, then `build.py`. The Pages deploy runs `watch --once` before `build.py`, so the live site never ships a stale graph; the Tests workflow warns when the committed index is stale (`watch --check`).
- Keep `fold`/`tokenize` behavior stable — `graph.py`, `mindmap.py`, `past_exams.py`, and `site/app.js` all depend on it.
- When adding a course, add its unit titles/chapters/keywords to `COURSE_UNIT_CONFIGS` in `past_exams.py` before building.

## Verification
- `py -3 -m coursegraph.watch --check` — the committed index matches its inputs.
- `py -3 -m unittest discover -s tests` covers the new layers and the site ids (`test_coursegraph_extras.py`), `indexer` (`test_indexer.py`), `past_exams` (`test_past_exams.py`), the `CourseGraph` query layer (`test_graph.py`), and the MCP server's JSON-RPC contract (`test_mcp_server.py`).

## Child DOX Index
- None. `index/` is generated graph output (see Ownership), not a code boundary.
