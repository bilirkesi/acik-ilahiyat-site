# Açık İlahiyat Üniversitesi

**Açık İlahiyat** — AÖF (Anadolu Üniversitesi) ve İÜ İlahiyat dersleri için ücretsiz, internetsiz
çalışan bir ders sitesi. Statik bir PWA: sunucu tarafı yok, her şey `window.*` veri paketleriyle
tarayıcıda çalışıyor.

**Live site:** <https://bilirkesi.github.io/acik-ilahiyat-site/>

> Oracle/IFS eğitim programı ayrı bir projede yayımlanıyor:
> <https://github.com/bilirkesi/acik-akademi>. İki proje bağımsızdır.

---

## What is in it

| Course | Code | Chapters | Unit quizzes | Questions | Practice exams | Chapter audio |
|---|---|---|---|---|---|---|
| İslam Mezhepleri Tarihi | İLH207U | 10 | 6 | 90 | 3 | 6 |
| Türk Dili I | TÜR201U | 8 | 8 | 115 | 3 | 8 |
| Atatürk İlkeleri ve İnkılap Tarihi I | TAR201U | 8 | 8 | 108 | 3 | 8 |
| Osmanlı Türkçesi I | TAR111U | 8 | 8 | 123 | – | 8 |

34 AÖF chapters, 435 AÖF questions and the past midterm (çıkmış vize) of the last five academic years.

The Oracle and IFS Cloud DBA training programme (published in English and in Turkish) is published
from a separate project, `bilirkesi/acik-akademi`. The two are independent.

On the site a student can:

- read the chapter notes with the AÖF infographics and the book unit summaries side by side,
- ask a question and get an answer with the sources it was grounded in,
- drill the unit quizzes and the past exams, with an answer key and per-question solutions,
- review with an FSRS-4.5 spaced-repetition desk, wrong-answer list and daily streak,
- play the word games and the Ottoman Turkish letter workshop,
- highlight and annotate the notes, export them as a printed booklet,
- share a challenge with a friend (no server involved),
- install it as an app and download each course for offline use.

## How it is put together

```
courses.json + university.json + data/<slug>/
        │
        ├── generator/scripts/build.py ─────► site/          static SPA (the published site)
        │                                        ├── data.js           window.UNIVERSITY / COURSES / OFFLINE
        │                                        ├── app.js            the whole SPA
        │                                        └── past_exams.js, unit_quizzes.js, coursegraph.js, chat.js
        │
        ├── coursegraph/indexer.py ─────────► coursegraph/index/graph.json
        │       └── site_export.py ─────────► site/coursegraph.js   browser search index
        │       └── mindmap.py ─────────────► coursegraph/index/mindmaps/
        │
        ├── scripts/generate_chat.py ──────► data/<slug>/chat.json   question-answer corpus
        │       └── export_chat_site.py ───► site/chat.js           window.CHAT
        │
        └── scripts/export_okf.py ──────────► okf/          Open Knowledge Format v0.2 Markdown bundle
```

`data/<slug>/` is the single source of truth for course content. `site/` and `okf/` are **build
output** — change the data or the template and rebuild, never edit the generated copy by hand.

### Which data file feeds which site file

After editing a file under `data/<slug>/`, run the command in its row, then the closing steps below.

| `data/<slug>/…` | Site output | Command |
|---|---|---|
| `study_plan.json`, `manifest.json`, `state.json`, `quiz.json`, `exams/*.json` | `site/data.js`, `site/ders/<slug>/` | `build.py` |
| `book_checks.json`, `okunus.json`, `sozluk.json`, `audio.json`, `hap_bilgi.json`, `unit_infographics.json` | `site/data.js` | `build.py` |
| `past_exams.json`, `past_exams_notes.json` | `site/past_exams.js` (and `UNREVIEWABLE` in `site/data.js`) | `scripts/export_past_exams_site.py`, `build.py` |
| `unit_quizzes/unit-N.json` | `site/unit_quizzes.js` | `scripts/export_unit_quizzes_site.py` |
| `chat.json` | `site/chat.js` | `scripts/export_chat_site.py` |
| `cizgi.json` | `site/cizgi.js` | `build.py` |
| `okuma.json` | `site/okuma.js` | `build.py` |
| `flashcards.json` | `site/apps/<slug>.html` (the offline study app, which also embeds notes, quizzes and exams) | `scripts/build_study_app.py <slug>` |
| any of them | `site/coursegraph.js`, `site/graphx.js` | `py -3 -m coursegraph.watch --once` |
| any of them | `okf/` | `scripts/export_okf.py` |

`build.py` is `generator/scripts/build.py .`. Closing steps, in this order: `coursegraph.watch --once`,
the export script of the row, `build.py`, `export_okf.py`, then the checks under
[Common commands](#common-commands). `site/app.js`, `styles.css` and `sw.js` come from
`generator/site-template/`, not from `data/`.

Study material is generated with [NotebookLM](https://notebooklm.google.com) from the AÖF textbook
PDFs and YouTube lecture captions, through the `notebooklm` CLI of `notebooklm-py`. The ranking of
source kinds (textbook first, lecture captions last) lives in `university.json` → `grounding`.

## Requirements

- **Python 3.8+**, standard library only — no third-party packages are needed for the site, the
  graph, the exports or the tests.
- **Node.js** — only to rebuild the graph and the OKF bundle (`dump_interactive()` reads
  `site/interactive.js` through `node`).
- Optional, for content generation only: `notebooklm-py` (`notebooklm login` once), `ffmpeg` for
  the chapter audio, and Pillow for the image variants.

On Windows the working launcher is `py -3`; `python` is usually not on PATH.

## Common commands

Run from the repository root.

```sh
# serve the site locally
py -3 -m http.server 8000 --bind 127.0.0.1     # then open http://127.0.0.1:8000/ from site/

# rebuild site/ from data/ + generator/site-template/
py -3 generator/scripts/build.py .

# rebuild the knowledge graph, the mind maps and the browser search index
py -3 -m coursegraph.indexer
py -3 -m coursegraph.mindmap
py -3 -m coursegraph.site_export

# rebuild the exam bundles and the OKF bundle
py -3 scripts/export_past_exams_site.py
py -3 scripts/export_unit_quizzes_site.py
py -3 scripts/export_okf.py

# rebuild the question-answer corpus (needs the notebooklm CLI, logged in)
py -3 scripts/generate_chat.py <slug>       # data/<slug>/chat.json from the notebook's sources
py -3 scripts/export_chat_site.py            # site/chat.js from the corpus

# checks
py -3 -m unittest discover -s tests        # the test suite
py -3 scripts/check_quiz_answers.py         # quiz data integrity
py -3 scripts/unit_report.py --strict       # past-exam unit labels: conflicts, unitless questions
py -3 scripts/content_coverage.py           # what each chapter and unit has, and what is missing
py -3 scripts/audit_sources.py              # how authoritative each chapter's sources are
py -3 generator/scripts/qa.py .             # pre-publish QA of the built site
```

### The knowledge graph as an MCP server

`coursegraph/server.py` exposes the graph to an agent over MCP (stdio, JSON-RPC 2.0, standard
library only). It is already wired up in `opencode.json`:

```sh
py -3 -m coursegraph.server
```

Tools: `coursegraph_stats`, `course_explore`, `course_search`, `course_impact`,
`course_overview`, `chapter_detail`, `coursegraph_rebuild`, `course_mindmap`,
`course_mindmap_index`, `past_exam_coverage`.

## Repository layout

| Path | What it is |
|---|---|
| `data/<slug>/` | course content: study plan, quizzes, exams, past exams, learner state |
| `site/` | the generated static SPA (published to GitHub Pages) |
| `generator/` | the `personal-university` skill: build scripts and the SPA template |
| `coursegraph/` | knowledge-graph indexer, query layer, MCP server |
| `scripts/` | extraction, generation and export scripts |
| `okf/` | the Open Knowledge Format v0.2 Markdown bundle |
| `tests/` | the `unittest` suite |
| `extensions/notebook-nest/` | a patched Notebook-Nest Chrome extension, offered for download |

`artifacts/`, `assets/` and `logs/` hold large local-only material and are git-ignored.

## Contributing

`AGENTS.md` is the working contract for the whole repository, and each top-level folder has its
own. Read the root file and the one that owns the path you are about to change before editing
anything; keep them current when you change a contract.

The content pipeline is `data/` → `site/` + `okf/`. Any change to course content needs the graph,
the site and the OKF bundle regenerated, and the test suite green.

## License

GPL-3.0 — see [`LICENSE`](LICENSE). The vendored `extensions/notebook-nest/` keeps its own
GPL-3.0 notice. The course material is derived from the published AÖF textbooks and is used for
private study.
