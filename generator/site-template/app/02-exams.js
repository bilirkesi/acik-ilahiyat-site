  // ---- sınav ----------------------------------------------------------------
  const GRADED = new Set(["multiple_choice", "multiple_select", "fill_in_the_blank"]);
  // Türkçe karakterleri ASCII karşılıklarına çevirip küçük harfe çevirerek karşılaştır.
  const TR_FOLD = CG_FOLD;  // tek Türkçe katlama tablosu (CG_FOLD)
  const norm = (s) => String(s || "").replace(/[çÇğĞıİIöÖşŞüÜâÂîÎûÛ]/g, (ch) => TR_FOLD[ch]).toLowerCase().replace(/\$/g, "").replace(/[^a-z0-9.%-]+/g, " ").trim();

  // "Emin misin?" satırı: cevabı kontrol etmeden önce isteğe bağlı Eminim / Kararsızım / Attım seçimi. Emin olup
  // yanlış yapılan sorular ("yanlış bildiklerin") Hatalarım'da öne çıkar, tahminle doğrular erken tekrar edilir.
  // Deneme sınavında ve sonuç listesinde gösterilmez (opts.conf === false).
  // Puanlar (Eminlik Terazisi, #/terazi) güvene dayalı puanlamadır (certainty-based marking): emin olma olasılığın
  // %80'in altındaysa "Eminim", %67'nin altındaysa "Kararsızım" demek puan kaybettirir; dürüst seçim kazandırır.
  // Değer kartta cf olarak durur: 1 eminim, 0.5 kararsızım, 0 attım.
  const CONF_LEVELS = [
    { v: 1, k: "s", t: "Eminim", ok: 3, no: -6 },
    { v: 0.5, k: "u", t: "Kararsızım", ok: 2, no: -2 },
    { v: 0, k: "g", t: "Attım", ok: 1, no: 0 },
  ];
  const confLevel = (v) => CONF_LEVELS.find((l) => l.v === v);
  const signed = (n) => (n > 0 ? "+" + n : n < 0 ? "\u2212" + -n : "0");
  function confHtml(q, i, opts) {
    if ((opts && opts.conf === false) || (study.confOff && !(opts && opts.conf === "force")) || !q._qid) return "";
    if (!Array.isArray(q.answerOptions) || !q.answerOptions.some((o) => o.isCorrect)) return "";
    return `<div class="conf-row" data-conf><span>Cevabından emin misin?</span>
      ${CONF_LEVELS.map((l) => `<label class="conf-opt"><input type="radio" name="conf${i}" value="${l.v}"><span>${l.t}${opts && opts.stakes ? ` <small>${signed(l.ok)} / ${signed(l.no)}</small>` : ""}</span></label>`).join("")}</div>`;
  }
  function topicOpenHtml(q, slug, bare) {
    if (!q) return "";
    const s = slug || q._slug || (q._qid ? String(q._qid).split(":")[1] : "");
    const c = bySlug[s];
    if (!c || !(c.chapters || []).length) return "";
    const meta = (Array.isArray(q.chapterMeta) ? q.chapterMeta : []).find((m) => m && +m.n > 0);
    const n = +((Array.isArray(q.chapters) ? q.chapters[0] : 0) || (meta && meta.n) || q._unit || q.unit || 0);
    if (!(n >= 1 && n <= c.chapters.length)) return "";
    const title = (meta && +meta.n === n && meta.title) || ((c.chapters[n - 1] || {}).title || "");
    const label = title ? `Konuyu aç · ${n}. ${title}` : "Konuyu aç";
    return `<p class="topic-open-row" data-noprint><a class="btn ghost topic-open" href="#/course/${c.slug}/chapter/${n}" target="_blank" rel="noopener" aria-label="${esc(label + ", yeni sekmede")}" title="${esc(label + ", yeni sekmede")}">Konuyu aç <span aria-hidden="true">↗</span></a>${title && !bare ? ` <span class="topic-open-title">${esc(n + ". " + title)}</span>` : ""}</p>`;
  }

  function questionHTML(q, i, opts) {
    const head = `<div class="qn">Soru ${(opts && opts.no) || i + 1}${GRADED.has(q.type) ? "" : " · Tartışma, puanlanmaz"}</div><div class="qt">${stemHtml(q)}</div>${topicOpenHtml(q)}`;
    if ((q.type === "multiple_choice" || q.type === "multiple_select") && Array.isArray(q.answerOptions)) {
      const type = q.type === "multiple_choice" ? "radio" : "checkbox";
      const opts2 = q.answerOptions.map((o, j) => `<label class="opt" data-opt="${j}"><input type="${type}" name="q${i}" value="${j}"><span>${optHtml(o, true)}</span></label><div class="rationale" data-rat="${j}" hidden>${txt(o.rationale || "")}</div>`).join("");
      return head + (q.type === "multiple_select" ? `<p class="muted" style="font-size:.85rem;margin-top:-.4rem">Doğru olan tüm seçenekleri işaretleyin.</p>` : "") + opts2 + confHtml(q, i, opts) + (q.hint ? `<details class="hint"><summary>İpucu</summary>${esc(q.hint)}</details>` : "");
    }
    if (q.type === "fill_in_the_blank") {
      return head + `<input type="text" name="q${i}" autocomplete="off" placeholder="Cevabınız">` + (q.hint ? `<details class="hint"><summary>İpucu</summary>${esc(q.hint)}</details>` : "");
    }
    return head + `<textarea name="q${i}" placeholder="Cevabınızı yazın, gönderdikten sonra örnek cevapla karşılaştırın."></textarea>`;
  }

  function grade(q, i, form) {
    if ((q.type === "multiple_choice" || q.type === "multiple_select") && Array.isArray(q.answerOptions)) {
      const chosen = new Set([...form.querySelectorAll(`[name=q${i}]:checked`)].map((x) => +x.value));
      const right = new Set(q.answerOptions.map((o, j) => (o.isCorrect ? j : -1)).filter((j) => j >= 0));
      return chosen.size === right.size && [...right].every((j) => chosen.has(j));
    }
    if (q.type === "fill_in_the_blank") {
      const v = norm(form.querySelector(`[name=q${i}]`).value);
      return [q.bestAnswer, ...(q.acceptableAnswers || [])].some((a) => norm(a) === v);
    }
    return null;
  }

  // ---- "Bana açıkla": yanlış cevaplanan soruyu Gemini'nin öğrenme modunda açar ------------------
  // Soru, şıklar, öğrencinin cevabı, doğru cevap, sitedeki açıklama ve ilgili bölüm tek bir istemde birleşir.
  // Gemini'nin bu adres biçimi resmî belgelenmemiştir; istem her durumda panoya da kopyalanır. Yalnız çevrimiçi görünür.
  const AI_URL = "https://gemini.google.com/guided-learning?query=";
  const AI_MAX = 1800; // adres çubuğu sınırı için istemin üst uzunluğu
  function plainOf(html) {
    const d = document.createElement("div");
    d.innerHTML = String(html || "");
    const img = d.querySelector("img");
    return { text: d.textContent.replace(/\s+/g, " ").trim(), img: !!img };
  }
  function aiPrompt(q, i, box) {
    const c = bySlug[q._slug || q.course];
    const stem = plainOf(stemHtml(q));
    const lines = [
      `${CONFIG.name} sitesinde${c ? ` "${c.subject}" dersine` : ""} çalışıyorum. Aşağıdaki soruyu yanlış cevapladım.`,
      "Doğru cevabı bana adım adım, ara sorular sorarak öğret ve benim cevabımın neden yanlış olduğunu açıkla. Ders kitabıyla çelişen bir şey söyleme; emin olmadığın yeri belirt. Türkçe cevap ver.",
      "",
      "Soru: " + (stem.text || "(Soru metni görsel olarak verilmiş.)") + (stem.img ? " [Soruda bir görsel var.]" : ""),
    ];
    let mine = "", right = "";
    if (Array.isArray(q.answerOptions)) {
      lines.push("Şıklar:");
      const picked = new Set([...box.querySelectorAll(`[name=q${i}]:checked`)].map((x) => +x.value));
      q.answerOptions.forEach((o, j) => {
        const t = `${LETTERS[j]}) ${plainOf(optHtml(o)).text}`;
        lines.push(t);
        if (picked.has(j)) mine += (mine ? "; " : "") + t;
        if (o.isCorrect) right += (right ? "; " : "") + t;
      });
      const why = q.answerOptions.filter((o, j) => picked.has(j) && o.rationale).map((o) => plainOf(txt(o.rationale)).text);
      if (why.length) lines.push("Seçtiğim şık hakkında sitedeki not: " + why.join(" "));
      const rwhy = q.answerOptions.filter((o, j) => o.isCorrect && !picked.has(j) && o.rationale).map((o) => plainOf(txt(o.rationale)).text);
      if (rwhy.length) lines.push("Doğru şık hakkında sitedeki not: " + rwhy.join(" "));
    } else if (q.type === "fill_in_the_blank") {
      const inp = box.querySelector(`[name=q${i}]`);
      mine = inp ? inp.value.trim() : "";
      right = String(q.bestAnswer || "");
    }
    lines.push("Benim cevabım: " + (mine || "(boş)"), "Doğru cevap: " + right);
    const sol = q.solution ? plainOf(txt(q.solution)).text : q.rationale ? String(q.rationale) : "";
    if (sol) lines.push("Sitedeki açıklama: " + sol);
    const ch = Array.isArray(q.chapterMeta) && q.chapterMeta[0];
    if (ch) lines.push(`İlgili bölüm: ${ch.n}. ${ch.title}${ch.summary ? ", " + ch.summary : ""}`);
    let text = lines.join("\n");
    if (text.length > AI_MAX) text = text.slice(0, AI_MAX - 1) + "…";
    return text;
  }
  function aiButton(q, i, box) {
    if (!(q.type === "multiple_choice" || q.type === "multiple_select" || q.type === "fill_in_the_blank")) return;
    const row = document.createElement("div");
    row.className = "ai-row";
    row.dataset.noprint = "";
    row.hidden = navigator.onLine === false;
    row.innerHTML = `<button type="button" class="btn ghost ai-btn">Bana açıkla <span class="muted small">· Gemini</span></button>
      <span class="muted small">Soru ve cevabın hazır bir istemle yapay zekâya gider; istem panoya da kopyalanır.</span>`;
    box.appendChild(row);
    row.querySelector("button").onclick = async () => {
      const text = aiPrompt(q, i, box);
      let copied = false;
      try { await navigator.clipboard.writeText(text); copied = true; } catch (e) { /* izin yok */ }
      const w = window.open(AI_URL + encodeURIComponent(text), "_blank", "noopener");
      if (!w && !copied) window.prompt("İstemi kopyala:", text);
      else showToast(copied ? "İstem panoya kopyalandı. Gemini soruyu açmazsa sohbet kutusuna yapıştır." : "Gemini açılıyor.");
    };
  }

  const aiOnline = () => document.querySelectorAll(".ai-row").forEach((r) => (r.hidden = navigator.onLine === false));
  window.addEventListener("online", aiOnline);
  window.addEventListener("offline", aiOnline);

  function showFeedback(q, i, ok, box) {
    const confIn = box.querySelector("[data-conf] input:checked");
    const conf = confIn ? +confIn.value : null;
    pendingConf = q._qid ? { id: q._qid, v: conf } : null;
    if ((q.type === "multiple_choice" || q.type === "multiple_select") && Array.isArray(q.answerOptions)) {
      q.answerOptions.forEach((o, j) => {
        const lab = box.querySelector(`[data-opt="${j}"]`);
        const picked = lab.querySelector("input").checked;
        if (o.isCorrect) lab.classList.add("correct");
        else if (picked) lab.classList.add("wrong");
        if (o.isCorrect || picked) box.querySelector(`[data-rat="${j}"]`).hidden = false;
      });
    }
    let fb = "";
    if (q.type === "fill_in_the_blank") fb = `<strong>Cevap:</strong> ${esc(q.bestAnswer)}. ${esc(q.rationale || "")}`;
    if (q.type === "short_answer" && q.grading) {
      fb = `<strong>Örnek cevap:</strong> ${esc(q.grading.modelAnswer)}` +
        (q.grading.requiredAttributes ? `<ul style="margin:.5rem 0 0">${q.grading.requiredAttributes.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : "");
    }
    if ((q.type === "multiple_choice" || q.type === "multiple_select") && q.solution) {
      fb = txt(q.solution);
    }
    if (fb || ok !== null) {
      const d = document.createElement("div");
      d.className = "feedback " + (ok === true ? "ok" : ok === false ? "no" : "");
      d.setAttribute("role", "status");
      d.innerHTML = (ok === true ? "<strong>Doğru.</strong> " : ok === false ? "<strong>Tam değil.</strong> " : "") + fb;
      box.appendChild(d);
      typeset(d);
    }
    if (conf === 1 && ok === false) box.insertAdjacentHTML("beforeend", `<p class="conf-note hc"><b>Emin olduğun bir yanlış.</b> Bunlar en değerli hatalar: doğrusunu şimdi dikkatle okursan kalıcı düzelir. Soru Hatalarım'da en üste alındı, yarınki tekrarın da ilk sorularından olacak.</p>`);
    else if (conf === 0 && ok === true) box.insertAdjacentHTML("beforeend", `<p class="conf-note"><b>Atarak doğru.</b> Bu soru bilinmiş sayılmaz; tekrar listesine erken gelecek.</p>`);
    if (q._qid) box.insertAdjacentHTML("beforeend", hookBox(q._qid));
    box.insertAdjacentHTML("beforeend", bookFlagHtml(q._qid));
    if (Array.isArray(q.chapterMeta) && q.chapterMeta.length) {
      const wrap = document.createElement("div");
      wrap.className = "solution-links";
      wrap.innerHTML = `<p class="solution-label">Çözüm · ilgili bölüm</p>` + q.chapterMeta.map((m) => {
        const slug = q._slug || q.course || "";
        const href = `#/course/${slug}/chapter/${m.n}`;
        return `<a class="solution-link" href="${href}">${esc(m.n)}. ${esc(m.title)}${m.summary ? `<span>${esc(m.summary)}</span>` : ""}</a>`;
      }).join("") + (q._examId ? `<button type="button" class="sol-copy sol-game-copy" data-q="${q._pos || (i || 0) + 1}">Bu sorunun linkini kopyala</button>` : "");
      box.appendChild(wrap);
      const copyBtn = wrap.querySelector(".sol-game-copy");
      if (copyBtn && q._examId) {
        const path = `#/course/${q._slug || q.course}/past/${encodeURIComponent(q._examId)}?soru=${q._pos || (i || 0) + 1}`;
        copyBtn.dataset.link = path;
        copyBtn.onclick = async () => {
          const abs = location.href.split("#")[0] + path;
          try { await navigator.clipboard.writeText(abs); copyBtn.textContent = "Kopyalandı"; }
          catch (_) { copyBtn.textContent = abs; }
          setTimeout(() => { copyBtn.textContent = "Bu sorunun linkini kopyala"; }, 2000);
        };
      }
    }
    if (ok === false) aiButton(q, i, box);
    box.querySelectorAll("input,textarea").forEach((x) => (x.disabled = true));
  }

  // ---- oyun modu sınavı (learnGitBranching golf ilhamlı) --------------------
  // progress[slug].game = { bestXp, bestStreak, bestTimeMs, runs }
  function gameStats(slug) {
    const r = progress[slug];
    return (r && r.game) || { bestXp: 0, bestStreak: 0, bestTimeMs: 0, runs: 0 };
  }
  function saveGameStats(slug, run) {
    const rec = progress[slug] || (progress[slug] = { best: 0, attempts: 0, passed: false, read: [] });
    const g = rec.game || (rec.game = { bestXp: 0, bestStreak: 0, bestTimeMs: 0, runs: 0 });
    g.bestXp = Math.max(g.bestXp, run.xp);
    g.bestStreak = Math.max(g.bestStreak, run.streak);
    if (run.timeMs > 0 && (g.bestTimeMs === 0 || run.timeMs < g.bestTimeMs)) g.bestTimeMs = run.timeMs;
    g.runs += 1;
    rec.best = Math.max(rec.best || 0, run.score);
    rec.passed = rec.passed || run.passed;
    rec.attempts = (rec.attempts || 0) + 1;
    rec.lastAt = new Date().toISOString();
    save(progress);
    return g;
  }

  function fmtMs(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m ? `${m}:${String(r).padStart(2, "0")}` : `${r}s`;
  }

  function quizHudHtml(c, idx, total) {
    const g = gameStats(c.slug);
    return `<div class="hud" id="quiz-hud">
      <div class="hud-item"><span class="hud-k">Soru</span><span class="hud-v" id="hud-idx">${idx + 1}/${total}</span></div>
      <div class="hud-item"><span class="hud-k">Doğru</span><span class="hud-v" id="hud-right">0</span></div>
      <div class="hud-item"><span class="hud-k">Seri</span><span class="hud-v" id="hud-streak">0</span></div>
      <div class="hud-item"><span class="hud-k">Puan</span><span class="hud-v" id="hud-xp">0</span></div>
      <div class="hud-item"><span class="hud-k">Süre</span><span class="hud-v" id="hud-time">0s</span></div>
      <div class="hud-item hud-best"><span class="hud-k">Rekor</span><span class="hud-v">${g.bestXp} XP · seri ${g.bestStreak}</span></div>
      <div class="hud-bar" aria-hidden="true"><i id="hud-bar" style="width:${(idx / total) * 100}%"></i></div>
    </div>`;
  }

  // Soru bankası boş olan ders (elle yazılmış taslak): sınav yolu kapalı, boş oyun açılmaz.
  function viewNoQuiz(c) {
    return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${esc(c.slug)}">${esc(c.subject)}</a> / Sınav</p>
      <h1>Bu derste henüz soru yok</h1>
      <p class="lead muted">${esc(c.course)} için soru bankası boş. Sorular eklendiğinde final sınavı burada açılır.</p>
      <div class="btn-row"><a class="btn" href="#/course/${esc(c.slug)}">Ders planına dön</a></div>`;
  }

  function viewQuiz(c, opts) {
    if (!canAccess("quiz")) return viewGate("quiz");
    const o = opts || {};
    const questions = o.questions || c.quiz;
    const title = o.title || "Final";
    const eyebrow = o.eyebrow || "Oyun modu · Final";
    const graded = questions.filter((q) => GRADED.has(q.type)).length;
    const r = progress[c.slug];
    const g = gameStats(c.slug);
    return `<p class="crumbs">${o.crumbs || `<a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / Sınav`}</p>
      <div class="quiz-head">
        <div><p class="eyebrow">${esc(eyebrow)}</p><h1 style="margin:0">${esc(o.heading || c.course)}</h1></div>
        <div class="muted" style="font-size:.9rem">${graded} puanlık soru · geçme ${pct(CONFIG.passMark)}${r ? ` · en iyi ${pct(r.best)}` : ""}</div>
      </div>
      <p class="muted">${o.lead || "Sorular sırayla gelir. Her doğru <strong>+10</strong>; seri katlayarak bonus verir. Yanlış seriyi sıfırlar."}</p>
      <div id="game-root" data-course="${esc(c.slug)}">
        ${quizHudHtml(c, 0, questions.length)}
        <div id="game-stage"></div>
        <div id="result"></div>
      </div>`;
  }

  function bindQuiz(c, opts) {
    const o = opts || {};
    const root = document.getElementById("game-root");
    const stage = document.getElementById("game-stage");
    if (!root || !stage) return;

    const questions = o.questions || c.quiz;
    const gameKey = o.gameKey || c.slug;
    let idx = 0;
    let right = 0;
    let streak = 0;
    let bestStreakRun = 0;
    let xp = 0;
    let gradedDone = 0;
    let gradedRight = 0;
    const t0 = Date.now();
    let timer = null;
    const perQ = {}; // süreler
    sessionBegin();

    const hud = (id) => document.getElementById(id);
    function paintHud() {
      if (!hud("hud-idx")) return clearInterval(timer); // başka sayfaya geçildi
      hud("hud-idx").textContent = `${Math.min(idx + 1, questions.length)}/${questions.length}`;
      hud("hud-right").textContent = String(right);
      hud("hud-streak").textContent = String(streak);
      hud("hud-xp").textContent = String(xp);
      hud("hud-time").textContent = fmtMs(Date.now() - t0);
      const bar = hud("hud-bar");
      if (bar) bar.style.width = (idx / questions.length) * 100 + "%";
    }

    function startTimer() {
      clearInterval(timer);
      timer = setInterval(paintHud, 500);
    }

    function showQuestion(i) {
      const q = questions[i];
      if (!q) { finish(); return; }
      const qStart = Date.now();
      stage.innerHTML = `<div class="q game-q" data-q="${i}">${questionHTML(q, i)}
        <div class="btn-row game-actions">
          <button class="btn" type="button" id="check-ans">Kontrol et</button>
          <button class="btn ghost" type="button" id="skip-q" hidden>Sonraki</button>
        </div>
      </div>`;
      paintHud();
      const box = stage.querySelector(".game-q");
      const check = document.getElementById("check-ans");
      const skip = document.getElementById("skip-q");
      check.focus();
      check.onclick = () => {
        const ok = grade(q, i, stage);
        showFeedback(q, i, ok, box);
        perQ[i] = Date.now() - qStart;
        const isGraded = GRADED.has(q.type);
        if (isGraded) {
          recordAnswer(q._qid, ok, null, "exam");
          gradedDone++;
          if (ok === true) {
            gradedRight++;
            right++;
            streak++;
            bestStreakRun = Math.max(bestStreakRun, streak);
            const bonus = streak >= 3 ? streak * 2 : 0;
            xp += 10 + bonus;
            box.classList.add("hit");
          } else {
            streak = 0;
            box.classList.add("miss");
          }
        } else {
          box.classList.add("skip-note");
        }
        check.hidden = true;
        skip.hidden = false;
        skip.textContent = i < questions.length - 1 ? "Sonraki soru" : "Sonucu gör";
        skip.focus();
        skip.onclick = () => { idx++; showQuestion(idx); };
        paintHud();
        box.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
      skip.onclick = () => {
        if (!check.hidden) {
          // bilerek geç: seriyi bozmadan, puan yok
          streak = 0;
          paintHud();
        }
        idx++;
        showQuestion(idx);
      };
      startTimer();
    }

    function finish() {
      sessionEnd();
      clearInterval(timer);
      const totalGraded = questions.filter((q) => GRADED.has(q.type)).length;
      const score = gradedDone ? gradedRight / gradedDone : 0;
      const passed = totalGraded > 0 && score >= CONFIG.passMark;
      const timeMs = Date.now() - t0;
      const avgMs = gradedDone ? Math.round(timeMs / Math.max(1, idx)) : 0;
      const run = { xp, streak: bestStreakRun, score, passed, timeMs, right: gradedRight, total: gradedDone };
      const g = saveGameStats(gameKey, run);
      const isRecord = xp >= g.bestXp && xp > 0;
      const box = document.getElementById("result");
      box.innerHTML = `<div class="result ${passed ? "pass" : "fail"} game-result">
        <p class="eyebrow">${passed ? "Geçti" : "Henüz geçemedi"}${isRecord ? " · Yeni rekor!" : ""}</p>
        <h2>${xp} XP · ${gradedRight}/${gradedDone} doğru · ${pct(score)}</h2>
        <ul class="game-stats">
          <li><b>${bestStreakRun}</b> en uzun seri</li>
          <li><b>${fmtMs(timeMs)}</b> toplam süre</li>
          <li><b>${fmtMs(avgMs)}</b> soru başına</li>
          <li><b>${g.bestXp}</b> rekor XP (${g.runs} deneme)</li>
        </ul>
        <p>${passed ? "Bu ders artık transkriptinizde." : `Geçmek için ${pct(CONFIG.passMark)} gerekir. Özet sayfasından tekrar edin.`}</p>
        <div class="btn-row"><a class="btn ghost on-dark" href="#/transcript">Transkript</a>
        <button class="btn ghost on-dark" type="button" id="retry">Tekrar oyna</button></div></div>`;
      document.getElementById("retry").onclick = () => route();
      const hudBar = document.getElementById("hud-bar");
      if (hudBar) hudBar.style.width = "100%";
      paintHud();
      box.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    showQuestion(0);
  }

  // ---- sınav hub + çıkmış vize/final/yaz (self-graded anımsama) --------------
  const PAST = () => (window.PAST_EXAMS || {});

  function pastFor(slug) {
    const list = (PAST()[slug] || []).slice().sort((a, b) => String(b.year || b.exam_id).localeCompare(String(a.year || a.exam_id))
      || pastKind(a).localeCompare(pastKind(b)) || String(a.group || "").localeCompare(String(b.group || "")));
    // Çeviriyazı atölyesinde yazılan metin sınav sayfasında da görünsün: gövde ve şıkkın
    // resimden gelen metni varsa onun yerine öğrencinin yazdığı geçer (aslı _ocr alanında durur).
    for (const exam of list) {
      for (const q of exam.questions || []) {
        const t = translitFor(slug, exam.exam_id, q.n);
        if (!t) continue;
        if (t.stem) {
          if (q._ocrStem === undefined) q._ocrStem = q.stem;
          q.stem = t.stem;
        }
        for (const o of q.options || []) {
          const v = t[o.key];
          if (!v) continue;
          if (o._ocrText === undefined) o._ocrText = o.text;
          o.text = v;
        }
      }
    }
    return list;
  }
  // Çıkmış oturumun türü: dönem sonu oturumları "exam": "final" ve "-final-" kimliği taşır, gerisi vizedir.
  // Yaz okulu ("exam": "yaz", "-yaz-") tüm üniteleri kapsadığı için sıklık ve deneme hesabında final sayılır.
  const isPastYaz = (e) => !!e && (e.exam === "yaz" || /-yaz(-|$)/.test(e.exam_id || ""));
  function pastKind(e) {
    return e && (e.exam === "final" || isPastYaz(e) || /-final(-|$)/.test(e.exam_id || "")) ? "final" : "vize";
  }
  const pastKindName = (e) => (isPastYaz(e) ? "yaz okulu" : pastKind(e) === "final" ? "final" : "vize");
  // "Güz vize", "Güz final", "Yaz okulu"
  const pastSessionName = (e) => (isPastYaz(e) ? "Yaz okulu" : `${termName(e.term)} ${pastKindName(e)}`);

  // ---- çeviriyazı (transliterasyon) atölyesi ---------------------------------
  // Sınav PDF'lerinde soru gövdesi ve şıkların bir kısmı resim; Latin harfli karşılığını
  // öğrenci bu sayfada yazar. Yazılanlar tarayıcıda (progress.translit) durur, JSON ile taşınır.
  const TRANSLIT_MAX = 200;
  const translitStore = () => (progress.translit = progress.translit || {});
  const translitKey = (slug, examId, n) => `${slug}|${examId}|${n}`;
  const translitFor = (slug, examId, n) => (progress.translit || {})[translitKey(slug, examId, n)] || null;
  const translitClean = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, TRANSLIT_MAX) : "");
  const translitCount = (slug, exam) => (exam.questions || []).filter((q) => (translitFor(slug, exam.exam_id, q.n) || {}).stem).length;

  function viewTranslit(c, examId) {
    const sessions = pastFor(c.slug);
    if (!sessions.length) return viewNotFound();
    const exam = pastExamFor(c.slug, examId) || sessions[0];
    const qs = exam.questions || [];
    const picker = sessions.map((s) => `<option value="${esc(s.exam_id)}"${s.exam_id === exam.exam_id ? " selected" : ""}>${esc(s.year || s.exam_id)} · ${pastKindName(s)}${s.group ? " " + esc(s.group) : ""}</option>`).join("");
    const rows = qs.map((q, i) => {
      const t = translitFor(c.slug, exam.exam_id, q.n) || {};
      const stemImg = (q.stemParts || []).map((p) => (p.img ? otaImg(p.img, [p.w, p.h], "", 0.55) : txt(p.text))).join(" ");
      const opts = (q.options || []).map((o) => `<label class="tl-opt"><span class="tl-key">${esc(o.key)}</span>${o.image ? otaImg(o.image, o.imageSize, "", 0.55) : ""}<input class="tl-in" data-n="${q.n}" data-f="${esc(o.key)}" value="${esc(t[o.key] || o.text || "")}" placeholder="${esc(o.key)} şıkkı" aria-label="Soru ${q.n} ${esc(o.key)} şıkkı çeviriyazı"></label>`).join("");
      return `<li class="tl-q" data-q="${q.n}">
        <div class="tl-head"><b>Soru ${pastNo(q, i)}</b>${q.unit ? ` · Ünite ${q.unit}` : ""} · doğru: <b>${esc(q.correct || "-")}</b></div>
        ${stemImg ? `<div class="tl-stem">${stemImg}</div>` : ""}
        <label class="tl-lab">Gövde (çeviriyazı)<textarea class="tl-in" data-n="${q.n}" data-f="stem" rows="2" placeholder="Gövdeyi Latin harfleriyle yaz">${esc(t.stem || "")}</textarea></label>
        <div class="tl-opts">${opts}</div>
      </li>`;
    }).join("");
    return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / <a href="#/course/${c.slug}/exams">Sınavlar</a> / Çeviriyazı</p>
      <div class="quiz-head">
        <div><p class="eyebrow">Çeviriyazı atölyesi</p><h1 style="margin:0">${esc(c.course)}</h1></div>
        <div class="muted">${qs.length} soru · yazdıkların bu tarayıcıda saklanır</div>
      </div>
      <p class="muted">Soru gövdesi ve şıkların bir kısmı sınav kâğıdında resim. Latin harfli karşılığını buraya yaz; yazdığın metin sınav sayfasında da görünür. Hazır olunca JSON olarak indirip paylaşabilirsin.</p>
      <div class="tl-bar">
        <label>Oturum <select id="tl-exam">${picker}</select></label>
        <span class="chip" id="tl-count">${translitCount(c.slug, exam)}/${qs.length} soru yazıldı</span>
        <button class="btn ghost" id="tl-md" type="button">Markdown kopyala</button>
        <button class="btn ghost" id="tl-json" type="button">JSON indir</button>
        <label class="btn ghost">JSON yükle<input id="tl-up" type="file" accept="application/json,.json" hidden></label>
      </div>
      <ul class="tl-list">${rows}</ul>`;
  }

  function bindTranslit(c, examId) {
    const exam = pastExamFor(c.slug, examId);
    if (!exam) return;
    const counter = document.getElementById("tl-count");
    const refresh = () => { if (counter) counter.textContent = `${translitCount(c.slug, exam)}/${(exam.questions || []).length} soru yazıldı`; };
    document.querySelectorAll(".tl-in").forEach((el) => {
      el.addEventListener("input", () => {
        const key = translitKey(c.slug, exam.exam_id, +el.dataset.n);
        const store = translitStore();
        store[key] = store[key] || {};
        store[key][el.dataset.f] = translitClean(el.value);
        save(progress);
        refresh();
      });
    });
    const picker = document.getElementById("tl-exam");
    if (picker) picker.addEventListener("change", () => { location.hash = `#/course/${c.slug}/translit/${encodeURIComponent(picker.value)}`; });
    const md = document.getElementById("tl-md");
    if (md) md.addEventListener("click", () => {
      const lines = [`# ${c.course} · ${exam.year || exam.exam_id} ${pastKindName(exam)} çeviriyazı`, ""];
      for (const q of exam.questions || []) {
        const t = translitFor(c.slug, exam.exam_id, q.n) || {};
        lines.push(`**${pastNo(q, 0)}.** ${t.stem || "-"}${q.unit ? ` _(ünite ${q.unit})_` : ""}`);
        for (const o of q.options || []) lines.push(`- ${o.key}) ${t[o.key] || o.text || "-"}${o.key === q.correct ? " ✓" : ""}`);
        lines.push("");
      }
      const text = lines.join("\n");
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => { md.textContent = "Kopyalandı"; setTimeout(() => { md.textContent = "Markdown kopyala"; }, 1500); }, () => {});
    });
    const json = document.getElementById("tl-json");
    if (json) json.addEventListener("click", () => {
      const store = translitStore();
      const out = {};
      for (const [k, v] of Object.entries(store)) if (k.startsWith(c.slug + "|")) out[k] = v;
      const blob = new Blob([JSON.stringify({ app: CONFIG.storageKey, course: c.slug, translit: out }, null, 1)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${c.slug}-ceviriyazi.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    const up = document.getElementById("tl-up");
    if (up) up.addEventListener("change", () => {
      const file = up.files && up.files[0];
      if (!file || file.size > 2 * 1024 * 1024) return;
      // Dışarıdan gelen dosya güvenilmez: zarf, ders, anahtar biçimi ve uzunluklar denetlenir.
      file.text().then((raw) => {
        let data;
        try { data = JSON.parse(raw); } catch (e) { return; }
        if (!data || data.app !== CONFIG.storageKey || data.course !== c.slug || !data.translit) return;
        const store = translitStore();
        for (const [k, v] of Object.entries(data.translit)) {
          if (!/^[a-z0-9-]+\|[a-z0-9-]+\|\d+$/.test(k) || !k.startsWith(c.slug + "|") || !v || typeof v !== "object") continue;
          const clean = { stem: translitClean(v.stem) };
          for (const key of ["A", "B", "C", "D", "E", "F"]) if (typeof v[key] === "string") clean[key] = translitClean(v[key]);
          store[k] = clean;
        }
        save(progress);
        route();
      });
    });
  }

  function examKindMeta(kind) {
    if (kind === "vize") return { title: "Vize", note: "Dönem içi üniteler; çıkmış vize arşivi varsa burada." };
    if (kind === "final") return { title: "Final", note: "Ders quiz bankası; oyun modunda puanlanır." };
    if (kind === "yaz") return { title: "Yaz Okulu", note: "Yaz dönemi hızlı tekrar testi." };
    return { title: kind, note: "" };
  }

  function viewExamHub(c) {
    const sessions = pastFor(c.slug);
    const totalPast = sessions.reduce((n, s) => n + (s.questions || []).length, 0);
    const quizN = (c.quiz || []).length;
    const finalUnits = defaultUnits(c, "final");
    const finalPool = [...vizePools(c.slug, finalUnits).values()].reduce((n, l) => n + l.length, 0);
    const cards = [
      {
        kind: "final",
        title: "Final (oyun modu)",
        desc: quizN
          ? `${quizN} soru · anlık HUD, seri ve XP. Geçme notu ${pct(CONFIG.passMark)}.`
          : "Bu ders için final soruları henüz yok.",
        href: quizN ? `#/course/${c.slug}/quiz` : null,
        badge: quizN ? "Puanlanır" : "Yakında",
      },
      {
        kind: "finalprova",
        title: "Final provası",
        desc: finalPool
          ? `${finalPool} soruluk havuzdan ${GRADING.questions} soru · ${finalUnits.length} ünitenin tamamı · AÖF puanı. Vize tarihini beklemez; sonuç vize puanınla birleşip dönem sonunu gösterir.`
          : "Bu ders için final provası havuzu henüz yok.",
        href: finalPool ? `#/deneme?ders=${encodeURIComponent(c.slug)}&kapsam=final` : null,
        badge: finalPool ? "Tüm üniteler" : "Yakında",
      },
      {
        kind: "vize",
        title: "Çıkmış sınav arşivi",
        desc: totalPast
          ? `${sessions.length} oturum (vize ve final) · ${totalPast} soru · cevap anahtarlı puanlı mod.`
          : "Bu ders için çıkmış sınav arşivi henüz yok.",
        href: sessions.length ? `#/course/${c.slug}/past/${encodeURIComponent(sessions[0].exam_id)}` : null,
        badge: totalPast ? "Puanlı" : "Yakında",
      },
      {
        kind: "vize",
        title: "Çeviriyazı atölyesi",
        desc: sessions.length
          ? "Resim olan soru gövdelerini ve şıkları Latin harfleriyle yaz; sınav sayfasında görünür."
          : "Bu ders için çeviriyazı yazılacak çıkmış sınav yok.",
        href: sessions.length ? `#/course/${c.slug}/translit/${encodeURIComponent(sessions[0].exam_id)}` : null,
        badge: sessions.length ? "Düzenle" : "Yakında",
      },
      {
        kind: "yaz",
        title: "Yaz okulu tekrarı",
        desc: quizN ? "Yaz dönemi için hızlı final turu; aynı oyun motorunu kullanır." : "Final soruları eklendiğinde yaz turu da açılır.",
        href: quizN ? `#/course/${c.slug}/quiz` : null,
        badge: "Tekrar",
      },
    ];
    const pastList = sessions.map((s) => {
      const n = (s.questions || []).length;
      const id = encodeURIComponent(s.exam_id);
      return `<li class="past-row">
        <div>
          <a href="#/course/${c.slug}/past/${id}"><strong>${esc(s.year || s.exam_id)}</strong>${s.group ? " · " + esc(s.group) + " grup" : ""} · ${esc(pastSessionName(s))}</a>
          <div class="muted" style="font-size:.82rem">${n} soru${s.hasAnswerKey === false ? "" : " · cevap anahtarı var"}</div>
        </div>
        <div class="btn-row" style="margin:0">
          <a class="btn ghost" href="#/course/${c.slug}/past/${id}?mod=rehber">Çözüm rehberi</a>
          <a class="btn ghost" href="#/course/${c.slug}/past/${id}">Çöz</a>
        </div>
      </li>`;
    }).join("");
    return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / Sınavlar</p>
      <p class="eyebrow">Sınav modları</p>
      <h1>${esc(c.subject)}</h1>
      <p class="muted">${sessions.length ? "Cevap anahtarı PDF'in son sayfasından alınmıştır. " : ""}Puan, süre ve seri anlık HUD'da izlenir.</p>
      <div class="exam-cards">
        ${cards.map((x) => `<a class="exam-card${x.href ? "" : " disabled"}" ${x.href ? `href="${x.href}"` : 'aria-disabled="true"'}>
          <span class="exam-badge">${esc(x.badge)}</span>
          <h3>${esc(x.title)}</h3>
          <p>${esc(x.desc)}</p>
        </a>`).join("")}
        ${unitQuizCard(c)}
        <a class="exam-card" href="#/karisik?ders=${c.slug}"><span class="exam-badge">Karışık</span><h3>Karışık test</h3><p>Bu dersten ünite seçerek alıştırma ya da süreli deneme sınavı.</p></a>
        ${sessions.length ? `<a class="exam-card" href="#/sikcikan?ders=${c.slug}"><span class="exam-badge">Strateji</span><h3>Sık çıkan konular</h3><p>Çıkmış vize ve finallerde ünite dağılımı ve yıllarca tekrar sorulan konular.</p></a>` : ""}
      </div>
      ${sessions.length ? `<h2>Çıkmış sınav dönemleri</h2><ul class="past-list">${pastList}</ul>` : ""}`;
  }

  // ---- ünite quiz'leri (NotebookLM çıkmış soru üretimi) --------------------
  const UQ = () => (window.UNIT_QUIZZES || {});

  function unitQuizMap(slug) {
    return UQ()[slug] || {};
  }

  function viewUnitQuizList(c) {
    const map = unitQuizMap(c.slug);
    const units = Object.keys(map).map((k) => +k).sort((a, b) => a - b);
    if (!units.length) return viewNotFound();
    const rows = units.map((u) => {
      const q = map[String(u)];
      const n = (q.questions || []).length;
      return `<li class="past-row">
        <div>
          <a href="#/course/${c.slug}/unit-quiz/${u}"><strong>Ünite ${u}</strong> · ${esc(q.unitTitle || q.title || "")}</a>
          <div class="muted" style="font-size:.82rem">${n} soru · çıkmış vize kaynaklı · oyun modu</div>
        </div>
        <div class="btn-row" style="margin:0">
          <a class="btn ghost" href="#/course/${c.slug}/unit-quiz/${u}">Çöz</a>
          <a class="btn ghost" href="#/course/${c.slug}/chapter/${u}">Konu anlatımı</a>
        </div>
      </li>`;
    }).join("");
    const total = units.reduce((n, u) => n + ((map[String(u)].questions || []).length), 0);
    return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / <a href="#/course/${c.slug}/exams">Sınavlar</a> / Ünite quiz'leri</p>
      <div class="quiz-head">
        <div><p class="eyebrow">Ünite quiz'leri</p><h1 style="margin:0">${esc(c.course)}</h1></div>
        <div class="muted" style="font-size:.9rem">${units.length} ünite · ${total} soru · NotebookLM çıkmış vize kaynaklı</div>
      </div>
      <p class="muted">Her ünite için 10-15 soruluk oyun modu. Sorular NotebookLM'de yüklenen çıkmış vize PDF'lerinden üretildi.</p>
      <ul class="past-list">${rows}</ul>`;
  }

  function viewUnitQuiz(c, n) {
    const q = unitQuizMap(c.slug)[String(n)];
    if (!q || !(q.questions || []).length) return viewNotFound();
    const questions = q.questions;
    const eyebrow = `Ünite quiz · ${n}`;
    const heading = q.unitTitle || `Ünite ${n}`;
    return viewQuiz(c, {
      questions,
      eyebrow,
      heading,
      crumbs: `<a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / <a href="#/course/${c.slug}/unit-quiz">Ünite quiz'leri</a> / Ünite ${n}`,
      lead: `${questions.length} soru · çıkmış vize kaynaklı. Her doğru <strong>+10</strong>; seri bonusu verir.`,
    });
  }

  function bindUnitQuiz(c, n) {
    const q = unitQuizMap(c.slug)[String(n)];
    if (!q) return;
    tagUnitQuizzes();
    bindQuiz(c, { questions: q.questions, gameKey: `${c.slug}:u${n}` });
  }

  function unitQuizCard(c) {
    const units = Object.keys(unitQuizMap(c.slug)).length;
    if (!units) return "";
    const total = Object.values(unitQuizMap(c.slug)).reduce((n, x) => n + ((x.questions || []).length), 0);
    return `<a class="exam-card" href="#/course/${c.slug}/unit-quiz">
      <span class="exam-badge">Yeni</span>
      <h3>Ünite quiz'leri</h3>
      <p>${units} ünite · ${total} soru · çıkmış vize kaynaklı, her ünite 10-15 soru.</p>
    </a>`;
  }

  // ---- global sınav sayfası (tüm dersler tek yerde) -------------------------
  function viewSinavlar() {
    if (!COURSES.length) return `<p class="eyebrow">Sınavlar</p><h1>Sınav merkezi</h1><p class="muted">Henüz ders eklenmemiş.</p>`;
    const rows = COURSES.map((c) => {
      const sessions = pastFor(c.slug);
      const totalPast = sessions.reduce((n, s) => n + (s.questions || []).length, 0);
      const uq = unitQuizMap(c.slug);
      const unitKeys = Object.keys(uq).map((k) => +k).sort((a, b) => a - b);
      const unitQ = unitKeys.reduce((n, u) => n + ((uq[String(u)].questions || []).length), 0);
      const quizN = (c.quiz || []).length;
      const r = progress[c.slug];
      const g = gameStats(c.slug);
      const chips = [
        quizN ? `<a class="btn ghost sm-mini" href="#/course/${c.slug}/quiz">Final (${quizN})</a>` : "",
        unitKeys.length ? `<a class="btn ghost sm-mini" href="#/course/${c.slug}/unit-quiz">Ünite quiz (${unitKeys.length} · ${unitQ})</a>` : "",
        totalPast ? `<a class="btn ghost sm-mini" href="#/course/${c.slug}/exams">Çıkmış sınav (${sessions.length} · ${totalPast})</a>` : "",
      ].filter(Boolean).join("");
      return `<li class="past-row">
        <div>
          <a href="#/course/${c.slug}/exams"><strong>${esc(c.subject)}</strong></a>
          <div class="muted" style="font-size:.82rem">
            ${quizN ? `final ${quizN} soru` : ""}
            ${unitKeys.length ? ` · ${unitKeys.length} ünite quiz (${unitQ} soru)` : ""}
            ${totalPast ? ` · ${sessions.length} çıkmış oturum (${totalPast} soru)` : ""}
            ${r && r.best ? ` · en iyi ${pct(r.best)}` : ""}
            ${g.runs ? ` · ${g.bestXp} XP rekor` : ""}
          </div>
        </div>
        <div class="btn-row" style="margin:0;flex-wrap:wrap;justify-content:flex-end">${chips}</div>
      </li>`;
    }).join("");
    const totalSessions = COURSES.reduce((n, c) => n + pastFor(c.slug).length, 0);
    const totalPastQ = COURSES.reduce((n, c) => n + pastFor(c.slug).reduce((m, s) => m + (s.questions || []).length, 0), 0);
    const totalUnits = COURSES.reduce((n, c) => n + Object.keys(unitQuizMap(c.slug)).length, 0);
    const totalQuizQ = COURSES.reduce((n, c) => n + COURSES.find((x) => x.slug === c.slug).quiz.length, 0);
    const passedN = passedCount();
    return `${todayStripHtml()}<p class="eyebrow">Sınav merkezi</p><h1>Tüm sınavlar</h1>
      <p class="lead muted">Final quiz'leri, ünite quiz'leri ve çıkmış vize arşivleri tek listede. Puan, XP ve seri ilerlemesi bu tarayıcıda saklanır.</p>
      <div class="stat" style="display:flex;gap:1.5rem;flex-wrap:wrap;margin:.5rem 0 1.4rem">
        <span><b>${COURSES.length}</b>ders</span>
        <span><b>${totalQuizQ}</b>final sorusu</span>
        <span><b>${totalUnits}</b>ünite quiz</span>
        <span><b>${totalSessions}</b>çıkmış oturum</span>
        <span><b>${totalPastQ}</b>arşiv sorusu</span>
        <span><b>${passedN}/${COURSES.length}</b>geçilen ders</span>
      </div>
      <div class="exam-cards">
        <a class="exam-card" href="#/karne"><span class="exam-badge">Sınavdan sonra</span><h3>Vize karnem</h3><p>Vizede işaretlediğin cevapları gir; doğru, yanlış ve puanın çıksın, puan not hesaplayıcıya yazılsın.</p></a>
        <a class="exam-card" href="#/deneme"><span class="exam-badge">Sınav provası</span><h3>Deneme vizesi</h3><p>Her dersten 20 soru, ders başına 30 dakika, ünitelere çıkmış sınavlardaki gibi dağılmış. Sonunda tahmini notun not hesaplayıcıya yazılır.</p></a>
        ${goldenCourses().length ? `<a class="exam-card" href="#/altin"><span class="exam-badge">En çok tekrar edenler</span><h3>Altın Sınav</h3><p>Geçmiş finallerde yıllar içinde en çok tekrar eden 20 soru, ders ders. Zamanın azsa buradan başla.</p></a>` : ""}
        ${COURSES.some((c) => (GOLDEN[c.slug] || {}).medals) ? `<a class="exam-card" href="#/madalya"><span class="exam-badge">Önce bunlar</span><h3>Altın, Gümüş, Bronz</h3><p>Yıllarca doğru cevap olmuş kavramlar rozetli. Vaktin azsa altınlardan başla, ilerlemeni izle.</p></a>` : ""}
        <a class="exam-card" href="#/terazi"><span class="exam-badge">Kendini tanı</span><h3>Eminlik Terazisi</h3><p>Her cevaptan önce ne kadar emin olduğunu seç. Dürüst olan kazanır; bildiğini sandığın yanlışlar ortaya çıkar.</p></a>
        <a class="exam-card" href="#/ters"><span class="exam-badge">Ters köşe</span><h3>Ters Sınav</h3><p>Cevap ortada, soru kayıp: bu cevabın hangi soruya ait olduğunu bul. Benzer konuları ayırt etmeyi çalıştırır.</p></a>
        <a class="exam-card" href="#/otopsi"><span class="exam-badge">Bir sorudan çok bilgi</span><h3>Şık Otopsisi</h3><p>Soruyu çöz, sonra yanlış şıkların hangi soruların cevabı olduğunu bul. Şıklar aynı kalır, soru değişir.</p></a>
        <a class="exam-card" href="#/ikizler"><span class="exam-badge">Karışanlar</span><h3>İkizler Ringi</h3><p>Sınavda birbirinin çeldiricisi olmuş iki kavram karşı karşıya: soru hangisini anlatıyor?</p></a>
        <a class="exam-card" href="#/tarih"><span class="exam-badge">Hafıza</span><h3>Tarih Kancası</h3><p>Atatürk İlkeleri olayları karışık gelir, sıraya dizersin. Sonra her tarihi çizgi roman sahnesine ya da kendi kancana bağlarsın.</p></a>
        ${COURSES.some((c) => (c.cizgi || []).length) ? `<a class="exam-card" href="#/tur"><span class="exam-badge">Hafıza</span><h3>Hafıza Evi Turu</h3><p>Çizgi romanın odalarını yazısız gez. Her durakta ne olduğunu hatırla, panel sonra açılsın.</p></a>` : ""}
        <a class="exam-card" href="#/silinen"><span class="exam-badge">Hafıza</span><h3>Silinen Sayfa</h3><p>Bölüm özeti her okuyuşta biraz daha silinir. Beşinci turda yalnız başlıklar kalır, metni sen yazarsın.</p></a>
        <a class="exam-card" href="#/anlat"><span class="exam-badge">Hafıza</span><h3>Nuri Hoca'ya Anlat</h3><p>Bölümü kendi cümlelerinle anlat, hangi anahtar kavramları atladığını gör.</p></a>
        <a class="exam-card" href="#/ezan"><span class="exam-badge">Alışkanlık</span><h3>Ezan Arası 5 Soru</h3><p>Her vakit namazından sonra 5 soru: tekrarı gelenler, yanlışların, sonra yeniler.</p></a>
        <a class="exam-card" href="#/yuruyus"><span class="exam-badge">Hafıza</span><h3>Yürüyüş Sınavı</h3><p>Soru sesli okunur, 5 saniye susar, cevabı söyler. Ekrana bakmadan çalış.</p></a>
        <a class="exam-card" href="#/once"><span class="exam-badge">Okumadan önce</span><h3>Önce Yanıl</h3><p>Bölümü okumadan üç soruya tahmin ver. Yanlış tahmin bile okurken dikkatini toplar; cevaplar bölümün sonunda.</p></a>
        ${rootCourse() ? `<a class="exam-card" href="#/kok"><span class="exam-badge">Osmanlıca</span><h3>Kök Ailesi</h3><p>Bir kökten türeyen kelimelerin kalıbını bul: k-t-b'den kâtib, mektûb, mekteb.</p></a>` : ""}
        <a class="exam-card" href="#/karisik?mod=deneme"><span class="exam-badge">AÖF formatı</span><h3>Deneme sınavı</h3><p>Seçtiğin derslerden 20 soru, 30 dakika. Sonunda net ve puan; 4 yanlış 1 doğruyu götürür.</p></a>
        <a class="exam-card" href="#/karisik?mod=alistirma"><span class="exam-badge">Karışık</span><h3>Karışık test</h3><p>Ders, kaynak ve ünite seçerek kendi testini oluştur; yanlışlarından ya da hiç çözmediklerinden.</p></a>
        <a class="exam-card" href="#/analiz"><span class="exam-badge">Analiz</span><h3>Gelişim paneli</h3><p>Ünite ünite doğruluk, en zayıf 10 konu ve deneme puanlarının gelişimi.</p></a>
        <a class="exam-card" href="#/sikcikan"><span class="exam-badge">Strateji</span><h3>Sık çıkan konular</h3><p>Çıkmış vize ve finallerde hangi üniteden kaç soru geldi, hangi konular yıllarca tekrar soruldu.</p></a>
        <a class="exam-card" href="#/puan"><span class="exam-badge">Hesapla</span><h3>Not hesaplayıcı</h3><p>Finalde kaç alman gerektiği ve bugün sınava girsen tahmini puanın.</p></a>
      </div>
      <h2>Dersler</h2>
      <ul class="past-list">${rows}</ul>`;
  }

  // Adreste sınav adı yoksa en yeni oturum açılır; bilinmeyen bir ad sessizce başka sınava düşmez.
  function pastExamFor(slug, examId) {
    const sessions = pastFor(slug);
    if (!examId) return sessions[0] || null;
    return sessions.find((s) => s.exam_id === examId) || null;
  }

  function viewPastExam(c, examId, query) {
    const exam = pastExamFor(c.slug, examId);
    if (!exam) {
      return `<h1>Sınav bulunamadı</h1><p class="muted">Bu bağlantıdaki çıkmış sınav artık yok ya da adı değişti.</p>
        <p><a class="btn" href="#/course/${c.slug}/exams">${esc(c.subject)} sınavlarına dön</a></p>`;
    }
    const n = (exam.questions || []).length;
    const hasKey = exam.hasAnswerKey !== false && (exam.questions || []).some((q) => q.correct || (q.options || []).some((o) => o.isCorrect));
    const grp = exam.group && exam.group !== "A" ? ` · ${exam.group} grup` : "";
    const eid = encodeURIComponent(exam.exam_id);
    const rehber = String(query.mod || "") === "rehber";
    if (rehber) {
      return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / <a href="#/course/${c.slug}/exams">Sınavlar</a> / <a href="#/course/${c.slug}/past/${eid}">Çıkmış vize</a> / Çözüm rehberi</p>
        <div class="quiz-head">
          <div><p class="eyebrow">Çözüm rehberi</p><h1 style="margin:0">${esc(exam.year || exam.exam_id)}${esc(grp)}</h1></div>
          <div class="muted" style="font-size:.9rem">${n} soru · her sorunun kalıcı linki var</div>
        </div>
        <div class="btn-row"><a class="btn ghost" href="#/course/${c.slug}/past/${eid}">Oyun moduna geç</a></div>
        <ol class="sol-toc" id="sol-toc">
          ${(exam.questions || []).map((q, i) => `<li><a href="#/course/${c.slug}/past/${eid}?mod=rehber&amp;soru=${i + 1}">${pastNo(q, i)}. soru</a></li>`).join("")}
        </ol>
        <div id="sol-guide" data-exam="${esc(exam.exam_id)}" data-course="${esc(c.slug)}" data-n="${n}"></div>`;
    }
    return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / <a href="#/course/${c.slug}/exams">Sınavlar</a> / Çıkmış ${pastKindName(exam)}</p>
      <div class="quiz-head">
        <div><p class="eyebrow">Çıkmış ${pastKindName(exam)}${hasKey ? " · puanlı" : " · anımsama"}</p><h1 style="margin:0">${esc(exam.year || exam.exam_id)}${esc(grp)}</h1></div>
        <div class="muted" style="font-size:.9rem">${n} soru · ${hasKey ? "cevap anahtarı var (PDF son sayfa)" : "cevap anahtarı yok"}${exam.group ? " · grup " + esc(exam.group) : ""}</div>
      </div>
      <p class="muted">${hasKey ? "Doğru cevap otomatik işaretlenir. Puan, süre ve seri anlık HUD'da." : "Seçenekler PDF OCR olabilir; kendinizi işaretleyin."}</p>
      <div class="btn-row"><a class="btn ghost" href="#/course/${c.slug}/past/${eid}?mod=rehber">Çözüm rehberi (tüm sorular)</a><a class="btn ghost" href="#/course/${c.slug}/translit/${eid}">Çeviriyazıyı düzenle</a></div>
      <div id="game-root" data-course="${esc(c.slug)}" data-exam="${esc(exam.exam_id)}" data-mode="past">
        ${quizHudHtml(c, 0, n)}
        <div id="game-stage"></div>
        <div id="result"></div>
      </div>`;
  }

  // Kitapçıktaki soru numarası. Bazı PDF'lerde bir soru çıkarılamadı (ör. 11 yok); o zaman sıra ile
  // numara ayrışır: etiket kitapçık numarasını, adres (`?soru=`) sıradaki yeri gösterir.
  function pastNo(q, i) {
    return (q && +q.n) || i + 1;
  }

  function pastQuestionHtml(q, i) {
    const letters = ["A", "B", "C", "D", "E", "F"];
    const opts = (q.options || []).map((o, j) => `<label class="opt" data-opt="${j}"><input type="radio" name="q${i}" value="${j}"><span><b>${esc(o.key || letters[j])})</b> ${optHtml(o, true)}</span></label>`).join("");
    const chLinks = (q.chapters || []).map((n) => `<a href="#/course/${q._slug}/chapter/${n}">${n}. bölüm</a>`).join(" · ");
    const kw = (q.keywords || []).map((k) => `<span class="chip">${esc(k)}</span>`).join("");
    return `<div class="qn">Soru ${pastNo(q, i)}${q.unit ? ` · Ünite ${q.unit}` : ""}</div>
      <div class="qt">${stemHtml(q)}</div>
      ${topicOpenHtml(q)}
      ${opts ? opts : `<p class="muted">Bu soru için okunabilir seçenek metni yok. Aklınızdaki cevabı düşünüp alttaki butonla işaretleyin.</p>`}
      ${q.unitTitle ? `<p class="muted" style="font-size:.85rem;margin:.6rem 0 0">İlgili ünite: <strong>${esc(q.unitTitle)}</strong>${chLinks ? " · " + chLinks : ""}</p>` : ""}
      ${kw ? `<div class="chip-row">${kw}</div>` : ""}`;
  }

  function solutionGuideItemHtml(q, i, c, examId) {
    const letters = ["A", "B", "C", "D", "E", "F"];
    const correctIdx = (q.options || []).findIndex((o) => o.isCorrect || o.key === q.correct);
    const opts = (q.options || []).map((o, j) => {
      const letter = o.key || letters[j];
      const cls = j === correctIdx ? "opt sol-correct" : "opt";
      const mark = j === correctIdx ? " · doğru" : "";
      return `<div class="${cls}"><span><b>${esc(letter)})</b> ${optHtml(o)}${mark}</span></div>`;
    }).join("");
    const link = "#/course/" + c.slug + "/past/" + encodeURIComponent(examId) + "?mod=rehber&soru=" + (i + 1);
    const metas = Array.isArray(q.chapterMeta) && q.chapterMeta.length
      ? q.chapterMeta
      : (q.chapters || []).map((n) => ({ n: n, title: n + ". bölüm", summary: "" }));
    const chHtml = metas.map((m) => {
      const sum = m.summary ? `<span>${esc(m.summary)}</span>` : "";
      return `<a class="solution-link" href="#/course/${c.slug}/chapter/${m.n}">${esc(m.n)}. ${esc(m.title || "")}${sum}</a>`;
    }).join("");
    const solHtml = q.solution
      ? `<div class="feedback ok sol-feedback"><strong>Çözüm.</strong> ${txt(q.solution)}</div>`
      : "";
    return `<article class="q sol-item" id="soru-${i + 1}" data-soru="${i + 1}">
      <div class="sol-item-head">
        <div class="qn">Soru ${pastNo(q, i)}${q.unit ? ` · Ünite ${q.unit}` : ""}</div>
        <button type="button" class="sol-copy" data-link="${esc(link)}" title="Bu sorunun linkini kopyala">Linki kopyala</button>
      </div>
      <div class="qt">${stemHtml(q)}</div>
      ${opts}
      ${solHtml}
      <div class="solution-links">
        ${topicOpenHtml(q, c.slug, true)}
        <p class="solution-label">İlgili bölüm</p>
        ${chHtml}
        <a class="solution-link sol-self" href="${esc(link)}">Bu sorunun kalıcı linki<span>${esc(link)}</span></a>
      </div>
    </article>`;
  }

  function bindSolutionGuide(c, examId) {
    const root = document.getElementById("sol-guide");
    if (!root) return;
    const exam = pastExamFor(c.slug, examId);
    if (!exam) return;
    const questions = exam.questions || [];
    root.innerHTML = questions.map((q, i) => {
      const n = Object.assign({}, q, { _slug: c.slug });
      return solutionGuideItemHtml(n, i, c, exam.exam_id);
    }).join("");
    root.querySelectorAll(".sol-copy").forEach((btn) => {
      btn.onclick = async () => {
        const abs = location.href.split("#")[0] + btn.dataset.link;
        try {
          await navigator.clipboard.writeText(abs);
          btn.textContent = "Kopyalandı";
        } catch (_) {
          btn.textContent = abs;
        }
        setTimeout(() => { btn.textContent = "Linki kopyala"; }, 2000);
      };
    });
    const qraw = parseLoc().query.soru;
    const qnum = parseInt(String(qraw || "").split("#")[0], 10);
    const hl = String(parseLoc().query.hl || "") === "sol";
    if (qnum >= 1 && qnum <= questions.length) {
      const el = root.querySelector(`#soru-${qnum}`);
      if (el) {
        el.classList.add("sol-focus");
        if (hl) {
          const sol = el.querySelector(".sol-feedback");
          if (sol) sol.classList.add("sol-highlight");
        }
        requestAnimationFrame(() => el.scrollIntoView({ behavior: "smooth", block: "start" }));
      }
    }
  }

  function bindPastExam(c, examId) {
    const root = document.getElementById("game-root");
    const stage = document.getElementById("game-stage");
    if (!root || !stage) return;
    const exam = pastExamFor(c.slug, examId);
    if (!exam) return;
    const questions = (exam.questions || []).map((q, i) => pastToQuiz(q, c.slug, exam, i));
    const hasKey = questions.some((q) => q.answerOptions.some((o) => o.isCorrect));
    const startQ = Math.max(1, Math.min(questions.length || 1, parseInt(String(parseLoc().query.soru || "1").split("#")[0], 10) || 1));
    const base = `#/course/${c.slug}/past/${encodeURIComponent(exam.exam_id)}`;
    let idx = startQ - 1, right = 0, streak = 0, bestStreakRun = 0, xp = 0, gradedDone = 0, gradedRight = 0;
    const t0 = Date.now();
    sessionBegin();
    let timer = null;
    const hud = (id) => document.getElementById(id);

    function paintHud() {
      if (!hud("hud-idx")) return clearInterval(timer); // başka sayfaya geçildi
      hud("hud-idx").textContent = `${Math.min(idx + 1, questions.length)}/${questions.length}`;
      hud("hud-right").textContent = String(right);
      hud("hud-streak").textContent = String(streak);
      hud("hud-xp").textContent = String(xp);
      hud("hud-time").textContent = fmtMs(Date.now() - t0);
      const bar = hud("hud-bar");
      if (bar) bar.style.width = (idx / questions.length) * 100 + "%";
    }

    function advance(box, i) {
      const next = document.createElement("div");
      next.className = "btn-row game-actions";
      const b = document.createElement("button");
      b.className = "btn";
      b.type = "button";
      b.textContent = i < questions.length - 1 ? "Sonraki soru" : "Sonucu gör";
      b.onclick = () => { idx++; showQuestion(idx); };
      next.appendChild(b);
      box.appendChild(next);
      b.focus();
      paintHud();
      box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    function showQuestion(i) {
      clearInterval(timer);
      const q = questions[i];
      if (!q) { finish(); return; }
      if (q._examId == null) q._examId = exam.exam_id;
      const hashQ = `?soru=${i + 1}`;
      history.replaceState(null, "", location.pathname + location.search + base + hashQ);
      if (hasKey) {
        stage.innerHTML = `<div class="q game-q" data-q="${i}">${questionHTML(q, i, { no: pastNo(q, i) })}
          <div class="btn-row game-actions">
            <button class="btn" type="button" id="check-ans">Kontrol et</button>
            <button class="btn ghost" type="button" id="skip-q">Geç</button>
          </div>
        </div>`;
        paintHud();
        const box = stage.querySelector(".game-q");
        const check = document.getElementById("check-ans");
        const skip = document.getElementById("skip-q");
        check.focus();
        check.onclick = () => {
          const ok = grade(q, i, stage);
          showFeedback(q, i, ok, box);
          recordAnswer(q._qid, ok, null, "exam");
          check.hidden = true;
          skip.hidden = true;
          gradedDone++;
          if (ok === true) {
            gradedRight++;
            right++;
            streak++;
            bestStreakRun = Math.max(bestStreakRun, streak);
            const bonus = streak >= 3 ? streak * 2 : 0;
            xp += 10 + bonus;
            box.classList.add("hit");
          } else {
            streak = 0;
            box.classList.add("miss");
          }
          advance(box, i);
        };
        skip.onclick = () => { streak = 0; paintHud(); idx++; showQuestion(idx); };
      } else {
        // self-graded fallback
        stage.innerHTML = `<div class="q game-q" data-q="${i}">
          ${pastQuestionHtml(q, i)}
          <div class="btn-row game-actions">
            <button class="btn" type="button" id="check-ans">Seçimi göster</button>
            <button class="btn ghost" type="button" id="skip-q">Geç</button>
          </div>
          <div class="self-grade" id="self-grade" hidden>
            <p class="muted" style="margin:.2rem 0 .5rem;font-size:.9rem">Bu sorunun cevap anahtarı yok. Kendinizi dürüstçe işaretleyin.</p>
            <div class="btn-row">
              <button class="btn" type="button" data-mark="ok">Bildim (+10 XP)</button>
              <button class="btn ghost" type="button" data-mark="no">Bilemedim</button>
            </div>
          </div>
        </div>`;
        paintHud();
        const box = stage.querySelector(".game-q");
        const check = document.getElementById("check-ans");
        const skip = document.getElementById("skip-q");
        const self = document.getElementById("self-grade");
        check.onclick = () => {
          check.hidden = true;
          skip.hidden = true;
          self.hidden = false;
          box.classList.add("revealed");
          self.querySelector("[data-mark=ok]").focus();
        };
        skip.onclick = () => { streak = 0; paintHud(); idx++; showQuestion(idx); };
        self.querySelectorAll("[data-mark]").forEach((btn) => {
          btn.onclick = () => {
            const ok = btn.dataset.mark === "ok";
            recordAnswer(q._qid, ok, null, "exam");
            gradedDone++;
            if (ok) {
              gradedRight++;
              right++;
              streak++;
              bestStreakRun = Math.max(bestStreakRun, streak);
              const bonus = streak >= 3 ? streak * 2 : 0;
              xp += 10 + bonus;
              box.classList.add("hit");
            } else {
              streak = 0;
              box.classList.add("miss");
            }
            self.hidden = true;
            advance(box, i);
          };
        });
      }
      timer = setInterval(paintHud, 500);
    }

    function finish() {
      sessionEnd();
      clearInterval(timer);
      // Oyun boyunca adres `?soru=N` taşır. Sonuç kartı bu sorguyu temizler: “Tekrar oyna”
      // (ve sayfa yenileme) son sorudan değil 1. sorudan başlasın.
      history.replaceState(null, "", location.pathname + location.search + base);
      const score = gradedDone ? gradedRight / gradedDone : 0;
      const timeMs = Date.now() - t0;
      const avgMs = gradedDone ? Math.round(timeMs / Math.max(1, idx)) : 0;
      const run = { xp, streak: bestStreakRun, score, passed: score >= CONFIG.passMark, timeMs, right: gradedRight, total: gradedDone };
      const g = saveGameStats(c.slug, run);
      const isRecord = xp >= g.bestXp && xp > 0;
      document.getElementById("result").innerHTML = `<div class="result ${score >= CONFIG.passMark ? "pass" : "fail"} game-result">
        <p class="eyebrow">Çıkmış vize tamamlandı${isRecord ? " · Yeni rekor!" : ""}</p>
        <h2>${xp} XP · ${gradedRight}/${gradedDone} bildim · ${pct(score)}</h2>
        <ul class="game-stats">
          <li><b>${bestStreakRun}</b> en uzun seri</li>
          <li><b>${fmtMs(timeMs)}</b> toplam süre</li>
          <li><b>${fmtMs(avgMs)}</b> soru başına</li>
          <li><b>${g.bestXp}</b> rekor XP</li>
        </ul>
        <div class="btn-row">
          <a class="btn ghost on-dark" href="#/course/${c.slug}/exams">Sınavlar</a>
          <button class="btn ghost on-dark" type="button" id="retry">Tekrar oyna</button>
        </div></div>`;
      document.getElementById("retry").onclick = () => route();
      const bar = document.getElementById("hud-bar");
      if (bar) bar.style.width = "100%";
      paintHud();
      document.getElementById("result").scrollIntoView({ behavior: "smooth", block: "center" });
    }

    showQuestion(idx);
  }

