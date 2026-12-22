# site/

## Purpose
- The generated static SPA that ships to the host. Plain files, no backend.
- Hash-router app that reads `window.*` data bundles and lazily loads the heavy ones per route.

## Ownership
- **Generated output.** Produced by `py -3 generator/scripts/build.py .` from `generator/site-template/` plus `data/` and root config. Do not hand-edit; change the template or the data and rebuild. Build rules (shell, cache busting, CSP, `public_config`) live in `generator/AGENTS.md`.
- `app.js` — the whole SPA, joined from `generator/site-template/app/NN-*.js` (part map in `generator/AGENTS.md`).
- `data.js` — `window.UNIVERSITY`, `window.COURSES`, `window.CHAT_SUMMARY`, `window.OFFLINE`. The catalog shows every course with `data/<slug>/manifest.json`, in `courses.json` order; `CONFIG.totalCourses = max(courses, plannedCourses)`.
- `index.html`, `boot.js`, `styles.css`, `sw.js`, `manifest.webmanifest`, `favicon.svg`, `fonts/`, `icons/`, `vendor/` — template copies with `{{V}}` stamped in. `vendor/katex/` loads lazily (`ensureKatex()`) only on a page with a formula and is never in the shell.
- `ders/<slug>/[<n>/]index.html` — script-free, indexable course and chapter pages (`write_static_pages`), rewritten every build, listed in `sitemap.xml`, linked from the `index.html` footer, outside the shell.
- `coursegraph.js` (`window.CG`, search index) and `graphx.js` (`window.CGX`, every route) — from `py -3 -m coursegraph.site_export`. `graphx.js` gives `bookFlagHtml()`, `mediaFlagHtml()`, `osmanliLinksHtml()` and `#/zayif` (weakness = (errors + 1) / (attempts + 2) from `study.cards` and `study.kcards`, plan scope by default).
- `cizgi.js` — `window.CIZGI` from `data/<slug>/cizgi.json`, in the shell; `data.js` carries only `course.cizgi` (units, panel images, `sesler` for the `<slug>-ses` pack).
- `past_exams.js` — from `scripts/export_past_exams_site.py`; re-exported by the Pages workflow, and the Tests workflow fails when the committed copy is stale.
- `unit_quizzes.js` (`scripts/export_unit_quizzes_site.py`), `chat.js` (`scripts/export_chat_site.py`, not in the shell: offline `soru` pack).
- `interactive.js` — course panel data (concepts/timeline/tree); the builder does not overwrite it.
- `downloads/` — extension zips packed by `build.py` from `extensions/`, offered on `#/eklenti`.
- `apps/<slug>.html` — written by `scripts/build_study_app.py`, never by `build.py`; `build.py` only sets `course.app` when the file exists ("Çalışma uygulaması").
- `assets/<slug>/` — course images, packed for offline use; `assets/<slug>/cizgi-video/` holds 720p strip videos, never packed.
- `audio/<slug>/chapter-N.mp3` — committed chapter audio; the builder only lists it.

## Local Contracts
Data loading and offline:
- Lazy bundles load per route via `LAZY_BUNDLES` in `app.js` (`interactive`, `coursegraph`, `past_exams`, `unit_quizzes`, `chat`, `okuma`, `cizgi`, `graphx`). A new bundle goes into `LAZY_BUNDLES` **and** `SHELL_FILES` (`chat` is the one exception). Every bundle assigns a `window.*` global read through accessors with an empty fallback; a failed lazy load still renders the page with a readable notice (`#/soru` empty-corpus card, `#/okuma` "Okuma paketi bu cihaza inmedi", never a 404).
- `sw.js`: new version takes over at once; `activate` asks each window `PU_UPDATE` and a window answering `{busy}` (quiz, past exam, practice, mock: `sessionBegin`/`sessionEnd`) reloads only when the session ends. Offline navigation falls back to cached `index.html`; an uncached unreachable request gets a short readable `503`. `audio/` is answered from `pu-pack-<slug>-ses` with 206 Range responses (Safari).
- A strip `video` is never in an offline pack or the shell; it is kept offline only on demand in the `pu-video` IndexedDB store.

State:
- Progress: `localStorage[CONFIG.storageKey]`; study state: `localStorage[CONFIG.storageKey + ".study"]`, defaults in one place (`STUDY_DEFAULTS`). Backup merge: a setting still at its default takes the backup's value, a changed one is kept. Backups go through `cleanBackup` (root AGENTS.md).
- "İlerlememi sıfırla" clears results and counters (`cards`, `days`, `frozen`, `log`, `mocks`, `games`, `calib`, `grades`, `harf`, `aud`, comic answers) and keeps the learner's own content (highlights, notes, concept cards, glossary, video notes, plan).
- Backup reminder: after 20+ cards/words and a month without backup (`study.backupAt`), a study-desk card; snooze a week via `study.backupSnooze`.

Security and links:
- CSP `script-src 'self'`, no inline `<script>` (see `generator/AGENTS.md`). Untrusted text goes through `esc()`, links through `safeHref()` (only `http`/`https`, relative or `#`), route parts through `safeDecode()`.
- A link is drawn only when it leads elsewhere: `sameRoute()` and `chipLink()` render the already-open chip as `<span class="chip active" aria-current="page">`; never hand-write an active chip as `<a>`. Shell navigation keeps its own-page marker.
- Data bundles compare duplicates **exactly**, preserving Ottoman Turkish diacritics.

Pages (non-obvious rules only; details are in the template and `tests/test_site_copy.py`):
- Past exams `#/course/<slug>/past/<exam-id>`: `?soru=<n>` (position) tracks the open question; the result card drops it so "Tekrar oyna" starts at 1. `pastKind()` labels vize/final from the id. A question's label is its booklet number `q.n` (`pastNo()`). Unknown id → "Sınav bulunamadı"; no id → newest.
- Comics `#/course/<slug>/cizgi/<unit>`: textless panels with HTML balloons; "Şeridi dinle" plays `s.ses` (device voice fallback); strip questions are `z:slug:unit:strip:q` cards in `questionBank()` (first answer in `study.cizgi`); "Tuzak defteri" traps are `zt:slug:unit:i` self-rated cards in `trapBank()`, never in `questionBank()`; `#/tekrar`, `#/hatalar` and the Son Tur mistake count use `reviewBank()`; opening a trap adds its card, "Bildim/Bilemedim" goes through `recordAnswer`; `?p=s<strip>p<panel>` scrolls to a panel; `#/hatalar` links "Çizgi romanda gör" only for a confident `czPanelFor()` match (≥ 1.5 in unit, ≥ 2 unit unknown, 1.4× runner-up); `study.czHide` blurs balloons; the "Hareke Oyunu" (units with `hareke`, `bindCzHareke`) asks a bare word over the strip's first panel, because the water colour in the fâ'il/mef'ûl panels gives the answer away, and reads words by their own `okunus`, never `okunus.json`; a finished round counts as `day.game`, nothing else is saved; `harita` adds a pinned unit map; Media Session chains strips.
- `#/ses`: lists the device's voices, per-platform steps to add one, and a sample per course language; the "Notları dinle" toast links to it.
- Chapter audio: `c.audio["n"] = {src, dur, bytes}`, resume in `study.aud`, speed `study.arate`.
- Read-aloud and concept cards: `voiceFor()` picks a voice of `c.language` after `voicesReady()`; with no voice of that language the text is **not** read with another language's voice (the learner is pointed at `#/ses` and the chapter audio). Ottoman word reading stays Turkish.
- `#/soru`: local retrieval from `chat.js`; question words weigh 3× answer words, rarer words more; a hit needs ≥ 1/3 of the best possible score and ≥ 40% question-term coverage. The catalog reads `CHAT_SUMMARY` so it never loads `chat.js`.
- Glossary `#/course/<slug>/sozluk`: `study.gloss[<slug>]` = `{w, m, src, ch, ctx, box, due, t, seen, lapses}`, Leitner `GLOSS_STEPS = [0, 1, 3, 7, 16, 35]`; backup keeps the more-reviewed copy; reviews count as `day.gl`; plan-scope words first (`glossInPlan`/`glossPick`; a word without `ch` is never in scope). The header **Çalışma** `<details data-gloss-nav>` lists per-course decks (`paintStudyBadges`).
- Swipe to rate (`swipeRate()`): revealed `#/kavram`/glossary cards rate when under 40% stays visible (right = İyi, left = Bilemedim); buttons and 1-4 keys stay.
- "Emin misin?": optional Eminim/Kararsızım/Attım row (`CONF_LEVELS`; not in plain mocks, off with `study.confOff`); cards store `cf` (1 / 0.5 / 0), `sw` and `sd`; hits per level in `study.calib` (`s`/`u`/`g`); a guessed right answer is scheduled as "Zor". `sd` marks a sure-but-wrong answer: the card heads the `#/tekrar` queue (`dueOrder`), is due the next day even when fixed the same day, and loses `sd` on a correct answer on a later day.
- `#/terazi` (Eminlik Terazisi): 10-question `runPractice` with `o.stakes`; the level is required and scored +3/−6, +2/−2, +1/0 (certainty-based marking, so the honest choice has the best expected score). The points belong to the round, are not saved and never touch grades. Keep gambling words and imagery out of it.
- `#/altin` (Altın Sınav): fixed 20 questions per course from `UNIVERSITY.forecast.golden` (`scripts/exam_forecast.py golden`); the list is never recomputed in the browser. The page shows the backtest against random 20 and says these are past repeats, not predictions; a course that does not beat random is not published. Mock `kind: "altin"` compares only with the same course's earlier Altın Sınav.
- `#/ters` (Ters Sınav): the answer is shown, pick its question among four (`revPool`/`revOptions`). Negative, premise-based and image questions and vague answers are left out; a stem that may have several right answers (`REV_LOOSE`) is a distractor only when its own wrong options contain the shown answer. A round counts as `day.game` and does not change question cards.
- `#/madalya` (Altın, Gümüş, Bronz): the medal belongs to the **answer**, by the number of years it was the correct answer in past exams (3+, 2, 1; `MEDALS` = `medal_backtest()`). Do not switch it to how many years the question itself was asked: that does not separate what returns the next year. The page prints the course's own backtest rates; `medals` ships only when gold returns more often than bronze. `medalHtml()` tags gold and silver on practice, review and result rows. An answer is done when one of its questions is right and none is an open mistake. Image-only options have no medal.
- `#/otopsi` (Şık Otopsisi): solve a question, then the options stay and the stem changes to a question each wrong option answers (`autopsyPool`, at least `AUT_MIN` linked options). A linked stem is unique-answer or lists the other options as wrong. Only the first step is the real question and goes through `recordAnswer`.
- `#/ikizler` (İkizler Ringi): pairs come from the questions, never hand-written: each answer must be a wrong option in the other's question (`twinPairs`), so the key proves every duel. Both games share `runSteps`/`gamePage`; a round counts as `day.game`.
- Kendi kancan: `study.hooks[<card id>] = {t, u}` for questions, concept cards and timeline events (`<slug>:<n>:t-<hash>`); empty `t` is a tombstone, merge keeps newer `u`. `hookBox(id)` writes it (feedback, `#/kavram`, `#/tarih`, listed on `#/notlarim`), `hookHint()` shows it before the answer on `#/tekrar`, `#/hatalar` and `#/kavram`, unless the hook contains the answer. Keys typed in the box must not reach the session shortcuts.
- `#/tarih` (Tarih Kancası): orders the `timeline` events of `ataturk-ilkeleri-1` in `interactive.js`; a unit round uses the order in the data, a mixed round takes at most one event per year. `TL_SCENES` ties an event to its comic panel by hand; add a unit's events there when its comic ships. Do not match by text similarity, it picked wrong panels.
- `#/tur` (Hafıza Evi Turu, `?ders=&unite=&oda=`, `oda=0` = whole house): walks a comic's strips as rooms; the panel image comes first, balloons and hook (`czBalsHtml`) enter the DOM only after "Söyledim, aç". Self-rated; missed stops can be walked again; nothing is saved but `day.game`. A new comic unit appears by itself.
- `#/silinen` (Silinen Sayfa, `?ders=&unite=`): the text is the chapter panel's `takeaways` in `interactive.js`. Five rounds (`ERASE_SHARE`), a word once erased stays erased, long words go first; in the last round only headings remain and the learner writes. The shared-word count is a rough cue (first 5 letters), never a grade; the written text is not saved.
- Highlights: `study.marks[id] = {s, n, q, pre, suf, c, note, k, t, u}`, anchored by text + ~32 chars of context; deletes are tombstones, merge keeps newer `u`; a mark's card joins the deck as `kcards["slug:n:m<id>"]`.
- `#/kok` (Kök Ailesi): `course.kokler` in `data.js` (from `kokler.json`). A round is 4 families × 3 words (find the pattern, derive the word, find the pattern); distractors come from the same family first. Arabic script is not tappable here (`plain`): `okunus.json` holds one reading per spelling, but مكرم is both mükrim and mükrem. Nothing is saved but `day.game`. Linked from the chapters its patterns belong to.
- `#/once` (Önce Yanıl, `?ders=&unite=`): three guesses from the chapter panel's own `quiz` before reading; a chapter without three questions is not offered. A guess never reaches `recordAnswer`, statistics or the backup, and is not marked right or wrong: it lives in memory (`preGuess`), the chapter page lists the questions above the text (`preTopHtml`) and opens the answers below it (`preEndHtml`).
- `#/anlat` (Nuri Hoca'ya Anlat, `?ders=&unite=`): the learner explains a chapter in their own words; `tellCheck` looks for the names of the chapter panel's `concepts` (folded, apostrophes dropped, suffixes tolerated, a bracketed second name counts). It never judges correctness and says so. The text is neither saved nor sent.
- `#/ezan` (Ezan Arası 5 Soru): five buttons, one per daily prayer, 5 questions each through `runSession` (`data-mode="ezan"`), due cards → open mistakes → new questions, with anything answered today moved last (a wrong card is due again at once, so every break would repeat the same five). Answers count as normal answers; a finished break is `study.days[<day>].ez0`…`ez4` = 1 (set on `session-done`). Never compute prayer times or ask for a location: the learner picks the prayer.
- `#/yuruyus` (Yürüyüş Sınavı, `?ders=&n=`): device voice reads a question, 5 s of silence, then the answer. Pool = `revPool` minus loose stems, Arabic script and stems that need the option list (`walkOk`); `walkSay` turns text into speech. The site cannot hear the learner, so nothing is marked right; "Bilemedim" on the closing list records a mistake. `walkStop()` runs on every route change (voice, timer, wake lock).
- `#/harfler` (`?mod=` tablo/tani/oku/iz/sozluk): letter forms by browser shaping with ZWJ, no glyph images; results in `study.harf`, a 10-question round counts as `day.game`.
- `#/meydan`: share link carries ids (`s`), `m=a|d`, `p`, `n`, `pu`, `ad`; no server; ids missing on this site are dropped.
- "Bana açıkla": Turkish prompt (≤ 1800 chars) copied to the clipboard and opened at `gemini.google.com/guided-learning?query=…`; hidden offline.
- Reading settings **Aa** (`#read-panel`): `localStorage["pu.read"] = {fs, lh, ff}`, applied by `boot.js` before first paint. Daily reminder `.ics` (`study.remind`); app badge = due count via `navigator.setAppBadge`.
- `#/puan` reads `UNIVERSITY.grading` (`midterm`, `final`, `passMin`, `questions`, `source`); letter grades are relative, so none are computed. It and `#/sikcikan` show frozen `forecast.snapshots` and the `forecast.results` scorecard.
- `#/sikcikan`: out-of-scope units dimmed with `Kapsam dışı`; frequent answers get a `Vize/Final kapsamı dışı` badge from `scopeSet` (plan scope, else `defaultUnits(c, "vize")`); rows use `.ans-line` with a full-width first child.
- `#/deneme` (or "deneme finali"): reuses `runMock`; `GRADING.questions` per course from past vizes + unit quizzes in scope, split by `#/sikcikan` shares (`vizeAllocate`), weighted by `vizePick` (`FREQ_W` 2.2, `EXAM_W` 1.2, `NEW_W`); time = courses × questions × `MOCK_MIN_PER_Q`; never `window.confirm`. Writes `study.grades[slug].tahmin = {p, t}`, used by `#/puan` until the real vize. `?kapsam=final|vize` and `?ders=<slug>` override the plan and print a "Kapsam: … adresten elle seçildi" line; the exams page "Final provası" card links there.
- `#/karne`: key from the term's archived vize in `past_exams.js` or typed; a fully marked card writes `grades[slug].vize` with `kv: 1` and never overwrites a typed vize; state `study.karne[examId][slug]`.
- `#/talep`: JSON POST to Web3Forms with `talep.accessKey`; unsent messages wait in `localStorage[storageKey + ".talep"]` (max 20); no key → form disabled.
- Editor mode: `#/?duzenle=1` stores `localStorage[storageKey + ".editor"]` and shows "NotebookLM'de düzenle" + `#/eklenti`; `=0` clears it.

## Work Guidance
- Rebuild after any change to `data/`, `courses.json`, `university.json`, or `generator/site-template/`: `py -3 generator/scripts/build.py .`
- Regenerate graph/exam bundles separately when their source data changes (`scripts/AGENTS.md`, `coursegraph/AGENTS.md`).

## Verification
- Serve locally: `py -3 -m http.server 8000 --bind 127.0.0.1` from `site/`, open `http://127.0.0.1:8000/`.
- `py -3 -m unittest discover -s tests`.

## Child DOX Index
- None. `assets/` is generated course imagery, not a code boundary.
