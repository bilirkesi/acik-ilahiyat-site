#!/usr/bin/env python3
"""Resumable NotebookLM course pipeline for a Personal University project.

Usage:
  pipeline.py PROJECT <slug|all> <stage> [--chapters 1,3] [--backoff 420] [--attempts 3]

Stages, in order:
  create        make the notebook (skipped for own notebooks)
  sources       lectures mode: add videos/urls and wait. own mode: read the source list, change nothing
  plan          3 to 5 chapters via ask (JSON, no citations)
  ground        one cited ask per chapter, limited with -s to that chapter's sources
  flashcards    one ask per chapter (its own sources) for the study app's term/definition cards
  quiz          one NotebookLM quiz per course (uses AI usage)
  infographics  one infographic per chapter (uses AI usage)
  manifest      marks the course as ready for the site
  all           every stage above in order

State lives in data/<slug>/state.json, so any stage can be re-run and resumes where it stopped.
Only one runner per project is allowed (lock file). Notebooks are never deleted or shared.
"""
import argparse, json, re, sys, time
from common import (Lock, Project, cli_language, excluded_from_grounding, grounding_rules, language_code,
                    normalize_quiz_questions, notebook_source_id, require_cli, run_cli, run_cli_json,
                    source_tier, with_authority)

LIMIT_HINTS = re.compile(r"rate.?limit|quota|429|resource.?exhausted|too many|usage limit|limit reached", re.I)


class LimitHit(Exception):
    pass


class State:
    def __init__(self, proj, slug):
        self.path = proj.data(slug) / "state.json"
        self.d = json.loads(self.path.read_text(encoding="utf-8-sig")) if self.path.exists() else {}

    def save(self):
        self.path.write_text(json.dumps(self.d, indent=2, ensure_ascii=False), encoding="utf-8")


class Runner:
    def __init__(self, proj, slug, args):
        self.p, self.slug, self.args = proj, slug, args
        self.c = proj.courses[slug]
        self.st = State(proj, slug)
        self.cli = require_cli()
        self.u = proj.uni_for(slug)
        self.lang = self.u.get("language") or "English"
        self.rules = grounding_rules(self.u)
        self.tiers = (self.u.get("grounding") or {}).get("tiers") or []
        if self.c.get("mode") == "own" and self.c.get("notebook_id"):
            self.st.d.setdefault("notebook_id", self.c["notebook_id"])
            self.st.save()

    # ---- helpers ------------------------------------------------------------
    def log(self, msg):
        self.p.log(self.slug, msg)

    @property
    def nb(self):
        nb = self.st.d.get("notebook_id")
        if not nb:
            sys.exit(f"{self.slug}: no notebook yet. Run the create stage first.")
        return nb

    @property
    def noun(self):
        return "lecture" if self.c.get("mode", "lectures") == "lectures" else "source"

    def ready_sources(self):
        return [s for s in self.st.d.get("sources", {}).values() if s.get("status") == "ready"]

    def chapter_sources(self, ch):
        """The chapter's own sources plus the top-tier ones (textbook) when it has none of its own.

        A state entry is sent under the id NotebookLM knows (`notebook_source_id()`: its `nlm_id`, else
        its own `id`); `with_authority` keeps working on the local ids for the tier ranking."""
        sources = self.ready_sources()
        by_id = {s.get("id"): s for s in sources}
        return [notebook_source_id(by_id.get(sid, {})) or sid
                for sid in with_authority(ch["source_ids"], sources, self.tiers)]

    def chapter_header(self, n, title):
        """The chapter's heading for an infographic. The course's language decides the word; a title that
        already carries it ("Bölüm 1: ...") is used as it is, so the number is not repeated."""
        word = "Bölüm" if language_code(self.u) == "tr" else "Chapter"
        if title.casefold().startswith(word.casefold()):
            return title
        return f"{word} {n}: {title}"

    def note_generation(self, key, ok, detail=""):
        with open(self.p.root / "logs" / "generations.jsonl", "a") as f:
            f.write(json.dumps({"at": time.strftime("%Y-%m-%d %H:%M:%S"), "course": self.slug, "key": key,
                                "ok": ok, "detail": detail[-200:]}) + "\n")

    # ---- stages -------------------------------------------------------------
    def create(self):
        if self.st.d.get("notebook_id"):
            self.log(f"notebook {self.st.d['notebook_id']} already set")
            return
        c = self.c
        title = f"{c['subject']}: {c['course']}" + (f" ({c['professor']})" if c.get("professor") else "")
        code, data, out, err = run_cli_json(self.cli, ["create", title])
        if code != 0 or not data:
            self.log(f"create failed: {(err or out)[-300:]}")
            sys.exit(1)
        self.st.d["notebook_id"] = data["notebook"]["id"]
        self.st.save()
        self.log(f"created notebook {self.st.d['notebook_id']} '{title}'")

    def sources(self):
        if self.c.get("mode") == "own":
            return self.sources_own()
        nb, src = self.nb, self.st.d.setdefault("sources", {})
        items = [(vid, f"https://www.youtube.com/watch?v={vid}", title) for vid, title in self.c.get("videos", [])]
        items += [(u, u, u) for u in self.c.get("urls", [])]
        if len(items) > 50:
            self.log(f"WARNING {len(items)} sources; free NotebookLM notebooks hold 50. Extra adds may fail.")
        for key, url, title in items:
            if src.get(key, {}).get("status") in ("ready", "added"):
                continue
            code, data, out, err = run_cli_json(self.cli, ["source", "add", url, "-n", nb])
            if code == 0 and data:
                s = data["source"]
                src[key] = {"id": s["id"], "title": s.get("title") or title, "url": url, "type": s.get("type", ""),
                            "status": "added"}
                self.log(f"added {key} -> {s['id']}")
            else:
                src[key] = {"status": "add_failed", "title": title, "url": url, "error": (err or out)[-500:]}
                self.log(f"ADD FAILED {key}: {(err or out)[-200:]}")
            self.st.save()
        for key, s in src.items():
            if s.get("status") != "added":
                continue
            code, out, err = run_cli(self.cli, ["source", "wait", s["id"], "-n", nb, "--timeout", "600", "--interval", "5"],
                                     timeout=700)
            s["status"] = "ready" if code == 0 else ("timeout" if code == 2 else "error")
            if code != 0:
                s["error"] = (err or out)[-500:]
            self.log(f"wait {key}: {s['status']}")
            self.st.save()
        self.st.d["order"] = [k for k, _, _ in items]
        self.st.save()
        self._report_failed(len(items))

    def sources_own(self):
        """Own notebooks: read what is there. Never add or remove a source."""
        code, data, out, err = run_cli_json(self.cli, ["source", "list", "-n", self.nb], timeout=180)
        if code != 0 or not data:
            self.log(f"source list failed: {(err or out)[-300:]}")
            sys.exit(1)
        listed = data.get("sources", [])
        listed.sort(key=lambda s: s.get("created_at") or "")  # oldest first = the order the owner built it
        self.st.d["sources"] = {s["id"]: {"id": s["id"], "title": s.get("title") or "Untitled source",
                                          "url": s.get("url") or "", "type": s.get("type", ""),
                                          "status": "ready" if s.get("status") == "ready" else s.get("status", "unknown")}
                                for s in listed}
        self.st.d["order"] = [s["id"] for s in listed]
        if data.get("notebook_title"):
            self.st.d["notebook_title"] = data["notebook_title"]
        self.st.save()
        types = sorted({s.get("type", "?") for s in listed})
        self.log(f"own notebook '{data.get('notebook_title')}': {len(listed)} sources, types {types}")
        self._report_failed(len(listed))

    def _report_failed(self, total):
        failed = [{"key": k, **s} for k, s in self.st.d["sources"].items() if s.get("status") != "ready"]
        (self.p.data(self.slug) / "failed_sources.json").write_text(json.dumps(failed, indent=2, ensure_ascii=False), encoding="utf-8")
        self.log(f"sources ready {total - len(failed)}/{total}, not ready {len(failed)}")
        if total - len(failed) == 0:
            self.log("No ready sources. Stop here and fix the sources before planning.")
            sys.exit(1)

    def plan(self):
        order = self.st.d.get("order") or list(self.st.d["sources"])
        srcs = [self.st.d["sources"][k] for k in order if self.st.d["sources"].get(k, {}).get("status") == "ready"]
        # Kaynaklarin tier siralamasi disinda kalan gürültü kaynaklari (ucuncu taraf yazilari, kisisel ekran
        # goruntuleri) modele sunulmaz: plan onlari bolumlere daagitir ve sonra notlarda atif alirlar.
        srcs = [s for s in srcs if not excluded_from_grounding(s, self.tiers)]
        lo, hi, n = self.u["chapters"]["min"], self.u["chapters"]["max"], len(srcs)
        count = f"exactly {lo}" if lo == hi else f"{lo} to {hi}"
        noun = self.noun
        coverage = (f"Every {noun} appears in exactly one chapter." if n >= lo else
                    f"There are fewer {noun}s than chapters, so split the material into topics. A {noun} may appear in several chapters.")
        # NotebookLM's chat rejects a prompt that is too long. The source listing is truncated to fit:
        # the model answers with the numbers, so the titles only have to stay recognisable.
        budget = max(30, (MAX_PLAN_PROMPT - 1200) // max(1, n) - 4)
        titles = [s["title"][:budget] for s in srcs]
        listing = "\n".join(f"{i}. {t}" for i, t in enumerate(titles, 1))
        prompt = (f"Group this course's {noun}s into {count} chapters that follow the order below.\n"
                  "Return ONLY a JSON object, no prose, no markdown fences, in this exact shape:\n"
                  '{"chapters": [{"title": "...", "summary": "2 to 3 sentences", "objectives": ["...", "...", "..."], '
                  '"lectures": [1, 2]}]}\n'
                  f'Rules: "lectures" holds the numbers of the {noun}s from the list below. {coverage} '
                  "Exactly 3 objectives per chapter. Base everything only on the sources. "
                  "The lectures field MUST be a JSON array of integers, e.g. [1, 2, 3], never a range like [1-3]. "
                  f"Write for {self.u['audience']}. Write every title, summary and objective in {self.lang}. Do not use em dashes.\n"
                  f"{noun.title()}s in order:\n{listing}")
        code, data, out, err = run_cli_json(self.cli, ["ask", prompt, "-n", self.nb], timeout=600)
        if code != 0 or not data:
            self.log(f"plan ask failed: {(err or out)[-300:]}")
            sys.exit(1)
        (self.p.data(self.slug) / "study_plan_raw.json").write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        text = data.get("answer", "")
        snippet = text[text.find("{"): text.rfind("}") + 1]
        # NotebookLM sometimes returns ranges like [1-3] instead of [1, 2, 3]
        snippet = re.sub(r"\[(\d+)\s*-\s*(\d+)\]", lambda m: "[" + ", ".join(str(i) for i in range(int(m.group(1)), int(m.group(2)) + 1)) + "]", snippet)
        try:
            plan = json.loads(snippet)
        except json.JSONDecodeError as e:
            # Model bazen JSON'da gecersiz kacis yazar ("CDB\\$ROOT"): "$" isareti Markdown'da
            # kacis bekler ama JSON'da "\" gecersiz bir kacis karakteridir. Gecersiz olan dusurulur,
            # gecerli olan ("\\\\(") korunur; o metin `clean()` ile "$ROOT" haline gelir.
            fixed = fix_json_escapes(snippet)
            try:
                plan = json.loads(fixed)
                self.log("plan JSON: gecersiz kacislar duzeltildi")
            except json.JSONDecodeError:
                self.log(f"plan JSON parse failed: {e}; snippet around error: {snippet[max(0, e.pos-80):e.pos+80]!r}")
                sys.exit(1)
        by_title = {t.strip().lower(): s for t, s in zip(titles, srcs)}
        missing = []
        for ch in plan["chapters"]:
            ch["source_ids"], ch["lectures_raw"] = [], ch.get("lectures", [])
            for ref in ch["lectures_raw"]:
                s = None
                m = re.match(r"^\s*(\d+)", str(ref))
                if isinstance(ref, int) or m:
                    i = int(ref if isinstance(ref, int) else m.group(1))
                    s = srcs[i - 1] if 1 <= i <= n else None
                if s is None:
                    s = by_title.get(str(ref).strip().lower())
                if s and s["id"] not in ch["source_ids"]:
                    ch["source_ids"].append(s["id"])
                elif not s:
                    missing.append(ref)
            ch["lectures"] = [self.st.d["sources"][k]["title"] for k in order
                              if self.st.d["sources"].get(k, {}).get("id") in ch["source_ids"]]
        assigned = [sid for ch in plan["chapters"] for sid in ch["source_ids"]]
        plan["references"] = data.get("references", [])
        plan["validation"] = {
            "unmatched": missing,
            "unassigned": [s["title"] for s in srcs if s["id"] not in assigned],
            "empty_chapters": [ch["title"] for ch in plan["chapters"] if not ch["source_ids"]],
            "duplicates": sorted({s["title"] for s in srcs if assigned.count(s["id"]) > 1}) if n >= lo else [],
        }
        (self.p.data(self.slug) / "study_plan.json").write_text(json.dumps(plan, indent=2, ensure_ascii=False), encoding="utf-8")
        self.log(f"plan: {len(plan['chapters'])} chapters, validation {plan['validation']}")

    def _plan(self):
        path = self.p.data(self.slug) / "study_plan.json"
        if not path.exists():
            sys.exit(f"{self.slug}: no study plan yet. Run the plan stage first.")
        return path, json.loads(path.read_text(encoding="utf-8-sig"))

    def ground(self):
        """Pure-JSON asks return 0 citations, so re-ask each chapter against only its own sources.
        `--chapters` limits the stage to those chapters; `--force` re-asks the ones already grounded."""
        path, plan = self._plan()
        only = {int(x) for x in self.args.chapters.split(",")} if self.args.chapters else None
        for i, ch in enumerate(plan["chapters"], 1):
            if only and i not in only:
                continue
            if ch.get("grounding") and not self.args.force:
                continue
            q = (f"Using only these {self.noun}s, explain in plain sentences what the student learns for each objective below. "
                 f"Cite the {self.noun}s. Write for {self.u['audience']}. Write the whole answer in {self.lang}. No em dashes. "
                 f"{self.rules}\n"
                 + "\n".join(f"- {o}" for o in ch["objectives"]))
            args = ["ask", q, "-n", self.nb]
            for sid in self.chapter_sources(ch):
                args += ["-s", sid]
            code, data, out, err = run_cli_json(self.cli, args, timeout=600)
            if code != 0 or not data:
                self.log(f"ground ch{i} failed: {(err or out)[-200:]}")
                continue
            refs = data.get("references", [])
            outside = {r.get("source_id") for r in refs} - set(self.chapter_sources(ch))
            by_id = {s.get("id"): s for s in self.ready_sources()}
            top = sum(1 for r in refs if self.tiers and source_tier(by_id.get(r.get("source_id"), {}), self.tiers) == 0)
            ch["grounding"] = {"answer": data["answer"], "references": refs}
            self.log(f"ground ch{i}: {len(refs)} citations, {top} from top-tier sources, {len(outside)} outside chapter")
            path.write_text(json.dumps(plan, indent=2, ensure_ascii=False), encoding="utf-8")

    def generate(self, key, args):
        """One generate call at a time. On failure back off, then retry. Stops the run if the usage limit is hit."""
        tries = self.st.d.setdefault("tries", {})
        limit_errors = 0
        # Denemeler bu calistirmaya aittir: state.json'deki sayac toplam denemeyi tutar, ama
        # bir sonraki calistirma kendi denemelerini yapabilmelidir (aksi halde gecici bir hata
        # sonrasi o anahtar bir daha denenmez).
        attempt = 0
        while attempt < self.args.attempts:
            attempt += 1
            tries[key] = tries.get(key, 0) + 1
            self.st.save()
            t0 = time.time()
            code, data, out, err = run_cli_json(self.cli, [*args, "--wait", "--timeout", "1200", "--retry", "3"], timeout=1500)
            aid = None
            if data:
                aid = data.get("artifact_id") or data.get("task_id") or (data.get("artifact") or {}).get("id")
            status = (data or {}).get("status", "")
            ok = code == 0 and aid and status not in ("failed", "error")
            self.note_generation(key, bool(ok), "" if ok else (err or out))
            self.log(f"{key} try {tries[key]}: code {code} status {status} id {aid} in {int(time.time() - t0)}s")
            if ok:
                return aid
            msg = (err or out)[-400:]
            self.log(f"{key} error: {msg}")
            self.st.d.setdefault("errors", []).append({"key": key, "at": time.strftime("%Y-%m-%d %H:%M:%S"), "msg": msg})
            self.st.save()
            if LIMIT_HINTS.search(msg):
                limit_errors += 1
                if limit_errors >= 2:
                    raise LimitHit(key)
            if tries[key] < self.args.attempts:
                self.log(f"{key}: backing off {self.args.backoff // 60} min before retry")
                time.sleep(self.args.backoff)
        return None

    def flashcards(self):
        """One ask per chapter, limited to that chapter's sources: the cards the study app shows.

        Cards are a chat ask, not a Studio generation, so the stage costs no artifact credit. The
        result is `data/<slug>/flashcards.json`; a chapter that already has cards is skipped unless
        `--force`, and a card whose front already exists in the course is dropped.
        """
        _, plan = self._plan()
        out_path = self.p.data(self.slug) / "flashcards.json"
        doc = json.loads(out_path.read_text(encoding="utf-8-sig")) if out_path.exists() else {}
        cards = [c for c in doc.get("cards") or [] if isinstance(c, dict) and c.get("front")]
        only = {int(x) for x in self.args.chapters.split(",")} if self.args.chapters else None
        for i, ch in enumerate(plan["chapters"], 1):
            if only and i not in only:
                continue
            have = any(c.get("chapter") == i for c in cards)
            if have and not self.args.force:
                continue
            if have:  # --force: this chapter is re-asked, its old cards go
                cards = [c for c in cards if c.get("chapter") != i]
            q = (f"Write {CARDS_PER_CHAPTER} study flashcards for a mobile study app, using only these {self.noun}s. "
                 "Each card holds one term, date, person or concept on the front and a self-contained answer of one "
                 "or two sentences on the back. Pick the chapter's key terms, not trivia, and keep every card "
                 f"understandable on its own. Return ONLY a JSON object, no prose, no markdown fences, in this shape: "
                 '{"cards": [{"front": "...", "back": "..."}]} '
                 f"Chapter: '{ch['title']}'. Write every word in {self.lang}. No em dashes. {self.rules}")
            args = ["ask", q, "-n", self.nb]
            for sid in self.chapter_sources(ch):
                args += ["-s", sid]
            code, data, out, err = run_cli_json(self.cli, args, timeout=600)
            if code != 0 or not data:
                self.log(f"flashcards ch{i} failed: {(err or out)[-200:]}")
                continue
            got = parse_cards(data.get("answer", ""))
            if not got:
                self.log(f"flashcards ch{i}: no parsable cards")
                continue
            seen = {str(c.get("front", "")).casefold() for c in cards}
            added = 0
            for card in got:
                key = card["front"].casefold()
                if key in seen:
                    continue
                seen.add(key)
                cards.append({"chapter": i, "chapterTitle": _plain(ch["title"]), **card})
                added += 1
            self.log(f"flashcards ch{i}: {added} cards")
            out_path.write_text(json.dumps({"slug": self.slug, "language": self.lang, "cards": cards},
                                           indent=2, ensure_ascii=False), encoding="utf-8")

    def quiz(self):
        out_path = self.p.data(self.slug) / "quiz.json"
        if out_path.exists():
            self.log("quiz exists, skipping")
            return
        q = self.c.get("quiz") or {}
        diff = q.get("difficulty") or self.u["quiz"]["difficulty"]
        qty = q.get("quantity") or self.u["quiz"]["quantity"]
        aid = self.st.d.get("quiz_artifact")
        if not aid:
            # Artifact dili CLI'da global bir ayar; dersin diliyle üret, sonra eski diline dön.
            with cli_language(self.cli, language_code(self.u)):
                aid = self.generate(
                    "quiz", ["generate", "quiz", f"Cover the core concepts of every {self.noun}. Write for {self.u['audience']}. "
                             f"Write the entire quiz (questions, options, explanations, hints) in {self.lang}. {self.rules}",
                             "-n", self.nb, "--difficulty", diff, "--quantity", qty])
        if not aid:
            self.log("quiz failed after all tries. Rerun the quiz stage later.")
            return
        self.st.d["quiz_artifact"] = aid
        self.st.save()
        code, out, err = run_cli(self.cli, ["download", "quiz", str(out_path), "-n", self.nb, "-a", aid, "--format", "json", "--force"])
        self.log(f"quiz download code {code}: {(err or out).strip()[-160:]}")
        # NotebookLM's export has no question type; the site only auto-grades the types in
        # quiz_types.GRADED, so the type is set here.
        try:
            data = json.loads(out_path.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            return
        qs = data.get("questions") if isinstance(data, dict) else data
        if not isinstance(qs, list) or not qs:
            return
        normalized = normalize_quiz_questions(qs)
        if isinstance(data, dict):
            data["questions"] = normalized
            out_path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        else:
            out_path.write_text(json.dumps(normalized, indent=2, ensure_ascii=False), encoding="utf-8")
        self.log(f"quiz normalized: {len(normalized)} questions, type={normalized[0]['type']}")

    def infographics(self):
        _, plan = self._plan()
        done = self.st.d.setdefault("infographics", {})
        only = {int(x) for x in self.args.chapters.split(",")} if self.args.chapters else None
        # Artifact dili CLI'da global bir ayar; dersin diliyle üret, sonra eski diline dön.
        with cli_language(self.cli, language_code(self.u)):
            for i, ch in enumerate(plan["chapters"], 1):
                if only and i not in only:
                    continue
                dest = self.p.assets(self.slug) / f"chapter-{i}.png"
                if dest.exists():
                    continue
                key = f"infographic-{i}"
                aid = done.get(key)
                if not aid:
                    header = self.chapter_header(i, ch["title"])
                    prompt = (f"Study infographic for {header}. Summarize the key ideas, models and takeaways of these {self.noun}s "
                              f"for {self.u['audience']}. Locked house style, follow exactly: {self.u['figureStyle']}, "
                              f"one header band at the top reading '{header}', shown once only. "
                              f"Write every word on the infographic in {self.lang}. "
                              "No university names, logos, seals or crests. No photos. No em dashes. "
                              f"Keep every label short so no text is cut off. "
                              f"Check every word for correct {self.lang} spelling before rendering. {self.rules}")
                    args = ["generate", "infographic", prompt, "-n", self.nb, "--orientation", "landscape",
                            "--style", "professional", "--detail", "standard"]
                    for sid in self.chapter_sources(ch):
                        args += ["-s", sid]
                    aid = self.generate(key, args)
                    if not aid:
                        self.log(f"{key} failed after all tries")
                        continue
                    done[key] = aid
                    self.st.save()
                code, out, err = run_cli(self.cli, ["download", "infographic", str(dest), "-n", self.nb, "-a", aid, "--force"])
                self.log(f"{key} download code {code}")

    def manifest(self):
        d = self.p.data(self.slug)
        _, plan = self._plan()
        quiz = json.loads((d / "quiz.json").read_text(encoding="utf-8-sig")) if (d / "quiz.json").exists() else {}
        qs = quiz.get("questions", quiz if isinstance(quiz, list) else [])
        imgs = sorted(p.name for p in self.p.assets(self.slug).glob("chapter-*.png"))
        m = {"slug": self.slug, "subject": self.c["subject"], "course": self.c["course"], "mode": self.c.get("mode", "lectures"),
             "notebook_id": self.nb, "notebook_url": f"https://notebooklm.google.com/notebook/{self.nb}",
             "source_count": len(self.ready_sources()), "source_total": len(self.st.d.get("sources", {})),
             "chapter_count": len(plan["chapters"]), "quiz_question_count": len(qs), "infographics": imgs}
        (d / "manifest.json").write_text(json.dumps(m, indent=2, ensure_ascii=False), encoding="utf-8")
        gaps = []
        if not qs:
            gaps.append("no quiz")
        if len(imgs) < len(plan["chapters"]):
            gaps.append(f"{len(plan['chapters']) - len(imgs)} infographics missing")
        if any(not ch.get("grounding") for ch in plan["chapters"]):
            gaps.append("some chapters not grounded")
        self.log(f"manifest: {m['chapter_count']} chapters, {m['source_count']} sources, {len(qs)} questions"
                 + (f". GAPS: {', '.join(gaps)}" if gaps else ". Complete."))


STAGES = ["create", "sources", "plan", "ground", "flashcards", "quiz", "infographics", "manifest"]

# How many cards the flashcards stage asks for per chapter. `scripts/build_study_app.py` shows them.
CARDS_PER_CHAPTER = 8

# NotebookLM's chat rejects a long prompt; the plan stage keeps the whole ask under this many
# characters by shortening the source listing.
MAX_PLAN_PROMPT = 6000

# JSON'da gecerli kacislar. Model bunlardan baska bir kacis yazarsa ("\$" gibi) JSON okunamaz;
# bu kacislar dusurulur, gecerli olanlar (\\, \", \n, \uXXXX) korunur.
_JSON_ESCAPE = re.compile(r'\\(?:["\\/bfnrtu]|u[0-9a-fA-F]{4})|\\.', re.S)


def _plain(text):
    """One line of model text: no runs of whitespace, no citation markers, no space before punctuation."""
    s = re.sub(r"\[\d+(?:\s*[-,]\s*\d+)*\]", "", " ".join(str(text or "").split()))
    return re.sub(r"\s+([.!?])", r"\1", s).strip()


def parse_cards(text):
    """The flashcard list a model writes as JSON, repaired the way the plan answer is."""
    raw = str(text or "")
    start, end = raw.find("{"), raw.rfind("}")
    if start < 0 or end <= start:
        return []
    raw = raw[start:end + 1]
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        try:
            data = json.loads(fix_json_escapes(raw))
        except json.JSONDecodeError:
            return []
    items = data.get("cards") if isinstance(data, dict) else data
    out = []
    for c in items if isinstance(items, list) else []:
        if not isinstance(c, dict):
            continue
        front, back = _plain(c.get("front")), _plain(c.get("back"))
        if not front or not back or len(front) > 160 or len(back) > 600:
            continue
        out.append({"front": front, "back": back})
    return out


def fix_json_escapes(text):
    """Metindeki gecersiz JSON kacislarini kaldirir; gecerli olanlara dokunmaz."""
    def repl(m):
        tok = m.group(0)
        if len(tok) == 2 and tok[1] in '"\\/bfnrtu':
            return tok
        if len(tok) == 6 and tok[1] == "u":
            return tok
        return tok[1]  # gecersiz kacis: yalnizca ters slash atilir
    return _JSON_ESCAPE.sub(repl, text)

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("slug")
    ap.add_argument("stage", choices=STAGES + ["all"])
    ap.add_argument("--chapters", help="ground, flashcards and infographics only: comma list of chapter numbers")
    ap.add_argument("--force", action="store_true", help="ground and flashcards: re-ask chapters that already have notes or cards")
    ap.add_argument("--backoff", type=int, default=420, help="seconds to wait after a failed generation (default 7 min)")
    ap.add_argument("--attempts", type=int, default=3)
    a = ap.parse_args()
    proj = Project(a.project)
    slugs = list(proj.courses) if a.slug == "all" else [a.slug]
    for s in slugs:
        if s not in proj.courses:
            sys.exit(f"Unknown course '{s}'. Known: {', '.join(proj.courses) or 'none'}")
    with Lock(proj.root):
        try:
            for s in slugs:
                r = Runner(proj, s, a)
                for name in (STAGES if a.stage == "all" else [a.stage]):
                    r.log(f"== stage {name}")
                    getattr(r, name)()
        except LimitHit as e:
            print(f"\nSTOPPED: NotebookLM looks rate limited ({e}). The state is saved. "
                  "Wait an hour or more, then rerun the same command and it resumes.", file=sys.stderr)
            sys.exit(3)
    gl = proj.root / "logs" / "generations.jsonl"
    if gl.exists():
        today = time.strftime("%Y-%m-%d")
        n = sum(1 for line in gl.read_text(encoding="utf-8-sig").splitlines() if line.startswith('{"at": "' + today))
        print(f"NotebookLM generations (quiz + infographic calls) logged today for this project: {n}")
