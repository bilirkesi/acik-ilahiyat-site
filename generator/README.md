# Site generator (Personal University)

This folder is the `personal-university` skill that builds `site/`, and it is the **only** copy.
Edit it here and open a PR; never edit an installed skill folder.

An agent that loads the skill from its own folder (opencode on the owner's PC:
`NotebookProjects/.opencode/skills/personal-university`) gets a one-file pointer `SKILL.md`
that sends it here. Create or refresh that pointer from a checkout of this repo:

```bash
py -3 generator/scripts/link_skill.py            # default: ../.opencode/skills/personal-university
py -3 generator/scripts/link_skill.py --dry-run  # only report
```

It refuses to run while the skill folder holds a file the repo never had (bring it into
`generator/` first), moves the old copy to `.opencode/skill-backups/` instead of deleting it,
and leaves the owner's `Install/` folder alone. After that, `git pull` updates the skill too.

Rebuild the site from the repo root:

```bash
python3 generator/scripts/build.py .
```

`build.py` reads `university.json`, `courses.json` and `data/<slug>/`, copies `site-template/`
into `site/`, and writes `site/data.js`, `index.html`, `manifest.webmanifest` and `sw.js`.
Source PNGs in `assets/` are git-ignored; when they are missing, the build reuses the JPGs
already in `site/assets/<slug>/`. Python 3.8+ with the standard library is enough for that;
Pillow is only needed to compress new PNGs.

Audio pronunciation: if `data/<slug>/okunus.json` exists (Arabic-script run → Latin reading), the build
puts it in `data.js` and every matching `.ota` run becomes tappable; the site reads the Latin reading
with the device's Turkish text-to-speech voice (no audio files, works offline).

Offline (PWA): `build.py` also writes `sw.js` with a list of app-shell files and their content hashes,
and appends `window.OFFLINE` (per-course image packs with sizes) to `data.js`. The shell (HTML, CSS, all
JS data bundles, fonts in `fonts/`, icons in `icons/`) is cached on the first
visit; course images are downloaded per course from the `#/cevrimdisi` page. New versions wait until
the student taps "Yenile" on the update toast.

## Two ways to fill a course

| | NotebookLM | Hand-written |
|---|---|---|
| Add the course | `add_course.py ... --notebook ID` or `--playlist URL` | `add_course.py ... --offline` |
| Fill it | `pipeline.py all` (plan, notes, quiz, infographics, manifest) | write `data/<slug>/study_plan.json` and `quiz.json` |
| Needs | the `notebooklm` CLI and a Google account | nothing but Python |
| Site | notes, quiz and infographics generated from the sources | the same site, with your own text |

Both can live in one project. A course whose `manifest.json` has a `notebook_url` shows the NotebookLM
buttons and the "generated with NotebookLM" credits; a hand-written course shows neither, and the
catalog does not claim a notebook the project does not have.

## Start without NotebookLM

A course can go live before any notebook exists. `add_course.py --offline` registers the course and
writes the three files `build.py` needs, so it shows up on the site straight away:

```bash
python3 generator/scripts/new_project.py ~/my-university --name "Atlas University"
python3 generator/scripts/add_course.py ~/my-university linear-algebra --offline \r
    --subject "Linear Algebra" --course "MAT101 - Linear Algebra" --chapters 4
python3 generator/scripts/build.py ~/my-university
cd ~/my-university/site && python3 -m http.server 8000
```

Then write the chapters by hand in `data/linear-algebra/study_plan.json` (`title`, `summary`,
`objectives`, and `grounding.answer` for the notes) and rebuild. An optional `quiz.json` adds the final
exam. Re-running `--offline` never overwrites files that already exist, and a later NotebookLM run takes
the course over: the pipeline rewrites `manifest.json`.

---

# Personal University

Turn NotebookLM notebooks into your own university website.

Each course gets chapters, cited study notes, one infographic per chapter and a quiz.
The site keeps a transcript and gives a Certificate of Completion when every quiz is passed.
Bring your own notebooks, or let the skill find free lecture playlists for you.

## What you need

- A Mac or Linux computer with Python 3.8 or newer.
- Claude Code or Codex.
- A Google account with NotebookLM.
- The NotebookLM CLI (`notebooklm-py`). Install steps are below.
- `yt-dlp`, only if you want the skill to find lectures for you.
- Pillow, optional. It makes contact sheets for checking infographics. (`python3 -m pip install pillow`)

## Install

1. Download this folder (`personal-university`).
2. Put it where your agent reads skills:
   - Claude Code: `~/.claude/skills/personal-university`
   - Codex: `~/.codex/skills/personal-university` (or keep it anywhere and point Codex at `SKILL.md`)
3. Install the NotebookLM CLI and log in. You run the login yourself. It opens a browser.
   ```bash
   uv tool install "notebooklm-py[browser]"      # or: pipx install "notebooklm-py[browser]"
   notebooklm skill install                      # optional
   notebooklm login
   ```
4. Optional, for finding lectures: `brew install yt-dlp` (or `pipx install yt-dlp`).
5. Open Claude Code or Codex and paste the prompt from `INSTALL_PROMPT.md`.

## Use it

Start with "Use Personal University." Then say what you want. Examples:

- "Use Personal University. Here are my 4 NotebookLM links. Turn them into a university called Atlas with one quiz per course and a certificate at 80%."
- "Use Personal University. Build me a free first year of computer science from MIT and Stanford lectures on YouTube. 6 courses, 3 chapters each."
- "Use Personal University. My team joins next month. Turn these 3 NotebookLM notebooks of our internal docs into an onboarding university with a quiz per notebook."
- "Use Personal University. Build a summer school for my 12-year-old from Khan Academy and Crash Course playlists. Math, biology and world history. Keep the quizzes easy."
- "Use Personal University. I am preparing for the CFA Level 1. Find a free lecture series for each topic, build one notebook per topic, and give me a quiz for every topic."

The agent asks about 5 questions, checks every playlist, shows you a course table, and waits for your OK.
Then it builds the notebooks, the quizzes and the infographics. It checks every infographic and redoes the bad ones.
At the end it opens the site on your computer.

## How long and how much

NotebookLM has a rolling usage limit. Each course uses 1 quiz plus 1 infographic per chapter.
Five courses with 4 chapters each is 25 generations. The agent tells you the count before it starts.
If NotebookLM says stop, the run saves its place. Run it again later and it continues.

## Scripts (if you want to run them by hand)

| Script | What it does |
|---|---|
| `scripts/preflight.py` | Checks the CLI, your login, yt-dlp and Pillow |
| `scripts/new_project.py` | Creates the project folder and `university.json` |
| `scripts/add_course.py` | Adds a course from a notebook link or a playlist. `--check URL` verifies a playlist |
| `scripts/pipeline.py` | Builds one course or all: create, sources, plan, ground, quiz, infographics, manifest |
| `scripts/sheet.py` | Contact sheet of a course's infographics for a visual check |
| `scripts/redo.py` | Regenerates chosen chapter infographics. Old files move to `rejected/` |
| `scripts/build.py` | Builds the static site in `PROJECT/site/` |
| `scripts/qa.py` | Checks the built site before you share it |
| `scripts/okunus.py` | Lists Ottoman (Arabic-script) words missing from `data/<slug>/okunus.json`, with a guessed reading |

Preview the site: `cd my-university/site && python3 -m http.server 8000`, then open http://localhost:8000.

## Share it

The `site/` folder is plain HTML. Upload it to any static host (Netlify Drop, GitHub Pages, Cloudflare Pages)
or publish it as a Claude artifact. Your notebooks stay private unless you share them in NotebookLM.

## Good to know

- The skill never deletes a notebook and never makes one public without asking you.
- With your own notebooks, it only reads the source list. It adds and removes nothing.
- Progress and certificates live in each visitor's browser. There is no server and no login.
- The site says it is not affiliated with any university. Keep that line.
- Lectures belong to their schools and professors. The site links back to them.
