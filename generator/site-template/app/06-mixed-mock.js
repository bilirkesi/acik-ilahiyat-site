  // ---- karışık test ve AÖF formatı deneme sınavı (#/karisik) ------------------------
  // Havuz: soru bankası (final, ünite quiz'i, çıkmış vize) ders, kaynak, ünite ve geçmişe göre süzülür.
  // Alıştırma: her sorudan sonra açıklama. Deneme: süre, soru gezgini, sonda puan (4 yanlış 1 doğruyu götürür).
  const MIX_SOURCES = [["p", "Çıkmış vize"], ["f", "Final"], ["u", "Ünite quiz'i"]];
  const MIX_POOLS = [
    ["hepsi", "Tüm sorular"],
    ["yeni", "Hiç çözmediklerim"],
    ["hata", "Yanlışlarım"],
    ["zayif", "Zorlandıklarım"],
    ["son", "Son 50 cevapta yanlışlarım"],
    ["sik", "Sık çıkan konular"],
  ];
  const MIX_COUNTS = [10, 20, 30, 50];
  const MOCK_MIN_PER_Q = 1.5; // AÖF vize: 20 soru 30 dakika
  const sourceOf = (id) => id.split(":")[0];

  function mixDefaults(query) {
    const saved = study.mix || {};
    const plan = query.kapsam ? activePlan() : null;
    const courses = query.ders && bySlug[query.ders] ? [query.ders] : plan ? plan.courses : (saved.courses || []).filter((s) => bySlug[s]);
    return {
      mode: query.mod === "deneme" || query.mod === "alistirma" ? query.mod : saved.mode || "alistirma",
      courses: courses.length ? courses : COURSES.map((c) => c.slug),
      sources: saved.sources && saved.sources.length ? saved.sources : ["p", "f", "u"],
      pool: MIX_POOLS.some(([k]) => k === query.havuz) ? query.havuz : (query.ders || query.unite ? "hepsi" : saved.pool || "hepsi"),
      count: MIX_COUNTS.includes(+query.n) ? +query.n : saved.count || 20,
      scope: !!(query.kapsam && activePlan()),
    };
  }

  function recentWrong(limit) {
    const out = new Set();
    for (const [, id, ok] of (study.log || []).slice(-limit)) if (!ok) out.add(id);
    return out;
  }

  function mixPool(o) {
    const bank = questionBank();
    const recent = o.pool === "son" ? recentWrong(50) : null;
    const courses = new Set(o.courses), sources = new Set(o.sources), units = new Set(o.units);
    const plan = o.scope ? activePlan() : null;
    const out = [];
    for (const [id, x] of bank) {
      if (!courses.has(x.slug) || !sources.has(sourceOf(id))) continue;
      if (units.size && !units.has(x.unit)) continue;
      if (plan && !inPlanScope(plan, x, id)) continue;
      const card = study.cards[id];
      if (o.pool === "yeni" && card) continue;
      if (o.pool === "hata" && !(card && card.ok === false)) continue;
      if (o.pool === "zayif" && !(card && (card.wrong > card.right || card.lapses > 0 || card.s < 3))) continue;
      if (o.pool === "son" && !recent.has(id)) continue;
      if (o.pool === "sik" && !isFrequentQ(x)) continue;
      out.push(id);
    }
    return out;
  }

  // Ünitelere dengeli dağıtarak seç: her üniteden sırayla birer soru (ünite içi karışık).
  function stratifiedPick(ids, n) {
    const bank = questionBank();
    const groups = new Map();
    for (const id of shuffle(ids.slice())) {
      const x = bank.get(id);
      const k = x.slug + ":" + x.unit;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(id);
    }
    const lists = shuffle([...groups.values()]);
    const out = [];
    for (let i = 0; out.length < n && lists.some((l) => i < l.length); i++) {
      for (const l of lists) if (i < l.length && out.length < n) out.push(l[i]);
    }
    return shuffle(out);
  }

  function unitsFor(courses) {
    const bank = questionBank();
    const m = new Map();
    for (const [, x] of bank) {
      if (!courses.includes(x.slug) || !x.unit) continue;
      if (!m.has(x.unit)) m.set(x.unit, x.q.unitTitle || "");
      else if (!m.get(x.unit) && x.q.unitTitle) m.set(x.unit, x.q.unitTitle);
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }

  function viewMix(query) {
    const o = mixDefaults(query);
    return `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Karışık test</p>
      <p class="eyebrow">Karışık test</p><h1>Kendi testini oluştur</h1>
      <p class="lead muted">Dersleri, kaynakları ve üniteleri seç; havuzdan ünitelere dengeli dağılmış sorular gelsin. Alıştırma modunda her sorudan sonra açıklamayı görürsün, deneme modunda gerçek sınav gibi süreyle çözüp sonunda puanını alırsın. Bitirince aynı soruları bir bağlantıyla arkadaşına gönderip meydan okuyabilirsin.</p>
      <form class="mix-form desk-card" id="mix-form">
        <fieldset class="seg"><legend>Mod</legend>
          <label class="seg-opt"><input type="radio" name="mode" value="alistirma"${o.mode === "alistirma" ? " checked" : ""}><span><b>Alıştırma</b><small>Anında geri bildirim, süre yok</small></span></label>
          <label class="seg-opt"><input type="radio" name="mode" value="deneme"${o.mode === "deneme" ? " checked" : ""}><span><b>Deneme sınavı</b><small>AÖF vize formatı: süreli, 4 yanlış 1 doğruyu götürür</small></span></label>
        </fieldset>
        <fieldset><legend>Dersler</legend><div class="chk-row">
          ${COURSES.map((c) => `<label class="chk-chip"><input type="checkbox" name="course" value="${esc(c.slug)}"${o.courses.includes(c.slug) ? " checked" : ""}><span>${esc(c.subject)}</span></label>`).join("")}
        </div></fieldset>
        <fieldset><legend>Kaynak</legend><div class="chk-row">
          ${MIX_SOURCES.map(([k, label]) => `<label class="chk-chip"><input type="checkbox" name="source" value="${k}"${o.sources.includes(k) ? " checked" : ""}><span>${label}</span></label>`).join("")}
        </div></fieldset>
        <fieldset id="mix-units"><legend>Üniteler</legend><div class="chk-row" data-units></div></fieldset>
        ${activePlan() ? `<label class="chk-inline"><input type="checkbox" name="scope"${o.scope ? " checked" : ""}> Yalnızca sınav planımın kapsamı (${esc(activePlan().scope === "vize" ? "vize" : "final")} üniteleri)</label>` : ""}
        <div class="mix-row">
          <label>Soru havuzu
            <select name="pool">${MIX_POOLS.map(([k, label]) => `<option value="${k}"${o.pool === k ? " selected" : ""}>${label}</option>`).join("")}</select>
          </label>
          <label>Soru sayısı
            <select name="count">${MIX_COUNTS.map((n) => `<option value="${n}"${o.count === n ? " selected" : ""}>${n} soru</option>`).join("")}</select>
          </label>
        </div>
        <p class="mix-info" id="mix-info" aria-live="polite"></p>
        <div class="btn-row"><button class="btn" type="submit" id="mix-go">Teste başla</button></div>
      </form>
      ${mockHistoryHtml()}
      <div id="mix-root"></div>`;
  }

  function mockHistoryHtml() {
    const mocks = (study.mocks || []).slice(-5).reverse();
    if (!mocks.length) return "";
    return `<section class="mock-hist"><h2>Son denemelerin</h2><ul class="past-list">${mocks.map((m) => `<li class="past-row"><div>
        <strong>${Math.round(m.score)} puan</strong> · net ${m.net.toFixed(2)} · ${m.d} D / ${m.y} Y / ${m.b} B
        <div class="muted" style="font-size:.82rem">${fmtDay(dayKey(m.t))} · ${m.n} soru · ${fmtMs(m.dur)} · ${(m.courses || []).map((s) => bySlug[s] ? esc(bySlug[s].subject) : "").filter(Boolean).join(", ")}</div>
      </div></li>`).join("")}</ul><p class="muted small"><a href="#/analiz">Tüm gelişimini analiz sayfasında gör</a>.</p></section>`;
  }

  function readMixForm(f) {
    return {
      mode: (f.querySelector("[name=mode]:checked") || {}).value || "alistirma",
      courses: [...f.querySelectorAll("[name=course]:checked")].map((x) => x.value),
      sources: [...f.querySelectorAll("[name=source]:checked")].map((x) => x.value),
      units: [...f.querySelectorAll("[name=unit]:checked")].map((x) => +x.value),
      pool: f.pool.value,
      count: +f.count.value,
      scope: !!(f.scope && f.scope.checked),
    };
  }

  function bindMix() {
    const f = document.getElementById("mix-form");
    if (!f) return;
    const query = parseLoc().query;
    let preUnits = query.unite ? [+query.unite] : [];
    const paintUnits = () => {
      const o = readMixForm(f);
      const box = f.querySelector("[data-units]");
      const wrap = document.getElementById("mix-units");
      if (o.courses.length !== 1) {
        wrap.hidden = true;
        box.innerHTML = "";
        return;
      }
      const keep = new Set(box.innerHTML ? o.units : preUnits);
      preUnits = [];
      const units = unitsFor(o.courses);
      wrap.hidden = !units.length;
      box.innerHTML = units.map(([u, title]) => `<label class="chk-chip" title="${esc(title)}"><input type="checkbox" name="unit" value="${u}"${keep.has(u) ? " checked" : ""}><span>Ünite ${u}</span></label>`).join("")
        + `<p class="muted small" style="flex-basis:100%;margin:.3rem 0 0">Hiçbirini seçmezsen tüm üniteler katılır.</p>`;
    };
    const paintInfo = () => {
      const o = readMixForm(f);
      const pool = mixPool(o);
      const info = document.getElementById("mix-info");
      const go = document.getElementById("mix-go");
      const n = Math.min(o.count, pool.length);
      if (!o.courses.length || !o.sources.length) info.textContent = "En az bir ders ve bir kaynak seç.";
      else if (!pool.length) info.textContent = o.pool === "hata" ? "Bu seçimde açık hatan yok." : o.pool === "son" ? "Son 50 cevabında bu seçimde yanlış yok." : "Bu seçimde soru yok.";
      else info.innerHTML = `Havuzda <b>${pool.length}</b> soru. Test <b>${n}</b> sorudan oluşacak${o.mode === "deneme" ? `, süre <b>${Math.round(n * MOCK_MIN_PER_Q)} dakika</b>` : ""}.`;
      go.disabled = !pool.length || !o.courses.length || !o.sources.length;
      go.textContent = o.mode === "deneme" ? "Denemeyi başlat" : "Alıştırmaya başla";
    };
    paintUnits();
    paintInfo();
    f.addEventListener("change", (e) => {
      if (e.target.name === "course") paintUnits();
      paintInfo();
    });
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const o = readMixForm(f);
      study.mix = { mode: o.mode, courses: o.courses, sources: o.sources, pool: o.pool, count: o.count };
      saveStudy();
      const ids = stratifiedPick(mixPool(o), o.count);
      if (!ids.length) return;
      f.hidden = true;
      const hist = document.querySelector(".mock-hist");
      if (hist) hist.hidden = true;
      const root = document.getElementById("mix-root");
      (o.mode === "deneme" ? runMock : runPractice)(root, ids, o);
    });
  }

  // Sonuç: üniteye göre doğru/yanlış/boş tablosu + soru soru inceleme.
  function unitBreakdownHtml(ids, answers) {
    const bank = questionBank();
    const rows = new Map();
    ids.forEach((id, i) => {
      const x = bank.get(id);
      const k = x.slug + ":" + x.unit;
      if (!rows.has(k)) rows.set(k, { slug: x.slug, unit: x.unit, title: x.q.unitTitle || "", d: 0, y: 0, b: 0 });
      const r = rows.get(k);
      if (!r.title && x.q.unitTitle) r.title = x.q.unitTitle;
      const a = answers[i];
      if (a.ok === true) r.d++; else if (a.ok === false) r.y++; else r.b++;
    });
    const list = [...rows.values()].sort((a, b) => (a.d / (a.d + a.y + a.b)) - (b.d / (b.d + b.y + b.b)));
    return `<div class="table-wrap"><table class="transcript unit-table"><thead><tr><th>Ders · ünite</th><th>D</th><th>Y</th><th>B</th><th>Başarı</th><th></th></tr></thead><tbody>
      ${list.map((r) => {
        const tot = r.d + r.y + r.b;
        const p = tot ? r.d / tot : 0;
        return `<tr><td>${esc(bySlug[r.slug].subject)}${r.unit ? ` · Ünite ${r.unit}` : " · Final"}${r.title ? `<div class="muted" style="font-size:.8rem">${esc(r.title)}</div>` : ""}</td>
          <td>${r.d}</td><td>${r.y}</td><td>${r.b}</td><td><span class="acc-bar" style="--p:${Math.round(p * 100)}"><i></i></span> ${pct(p)}</td>
          <td>${r.unit ? `<a href="#/karisik?ders=${r.slug}&unite=${r.unit}">Çalış</a>` : ""}</td></tr>`;
      }).join("")}
    </tbody></table></div>`;
  }

  function reviewListHtml(ids) {
    return `<div class="chip-row filter-row" id="rv-filter">
        <button class="chip active" type="button" data-f="all">Tüm sorular</button>
        <button class="chip" type="button" data-f="y">Yanlışlar</button>
        <button class="chip" type="button" data-f="b">Boşlar</button>
      </div>
      <div id="rv-list">${ids.map((id, i) => `<div class="q review-item" data-i="${i}"></div>`).join("")}</div>`;
  }
  function paintReviewList(ids, answers) {
    const bank = questionBank();
    document.querySelectorAll("#rv-list .review-item").forEach((box) => {
      const i = +box.dataset.i;
      const x = bank.get(ids[i]);
      const a = answers[i];
      box.dataset.state = a.ok === true ? "d" : a.ok === false ? "y" : "b";
      box.innerHTML = `<p class="review-src"><span class="chip">${esc(bySlug[x.slug].subject)}</span> <span>${esc(x.label)}</span>${medalHtml(x)} <span class="badge ${a.ok === true ? "pass" : a.ok === false ? "fail" : "none"}">${a.ok === true ? "Doğru" : a.ok === false ? "Yanlış" : "Boş"}</span></p>${questionHTML(x.q, i, { conf: false })}`;
      (a.picked || []).forEach((j) => { const inp = box.querySelector(`[name=q${i}][value="${j}"]`); if (inp) inp.checked = true; });
      showFeedback(x.q, i, a.ok === undefined ? null : a.ok, box);
    });
    const filter = document.getElementById("rv-filter");
    if (filter) filter.onclick = (e) => {
      const b = e.target.closest("[data-f]");
      if (!b) return;
      filter.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === b));
      document.querySelectorAll("#rv-list .review-item").forEach((box) => { box.hidden = b.dataset.f !== "all" && box.dataset.state !== b.dataset.f; });
    };
    typeset(document.getElementById("rv-list"));
  }

  function pickedOf(root, i) {
    return [...root.querySelectorAll(`[name=q${i}]:checked`)].map((x) => +x.value);
  }

  function runPractice(root, ids, o) {
    const bank = questionBank();
    sessionBegin();
    const answers = ids.map(() => ({}));
    let idx = 0;
    const t0 = Date.now();
    const show = () => {
      if (idx >= ids.length) return done();
      const x = bank.get(ids[idx]);
      const right = answers.filter((a) => a.ok === true).length;
      root.innerHTML = `<div class="hud session-hud">
          <div class="hud-item"><span class="hud-k">Soru</span><span class="hud-v">${idx + 1}/${ids.length}</span></div>
          <div class="hud-item"><span class="hud-k">Doğru</span><span class="hud-v">${right}</span></div>
          ${o.stakes ? `<div class="hud-item"><span class="hud-k">Puan</span><span class="hud-v">${signed(stakeTally(answers).total)}</span></div>` : ""}
          <div class="hud-item"><span class="hud-k">Bugün</span><span class="hud-v">${(study.days[todayKey()] || { n: 0 }).n}/${study.goal}</span></div>
          <div class="hud-bar" aria-hidden="true"><i style="width:${(idx / ids.length) * 100}%"></i></div>
        </div>
        <div class="q game-q" data-q="${idx}">
          <p class="review-src"><span class="chip">${esc(bySlug[x.slug].subject)}</span> <span>${esc(x.label)}</span>${medalHtml(x)}</p>
          ${questionHTML(x.q, idx, o.stakes ? { conf: "force", stakes: true } : null)}
          <div class="btn-row game-actions" id="px-actions">
            <button class="btn" type="button" id="px-check">Kontrol et</button>
            <button class="btn ghost" type="button" id="px-skip">Boş bırak</button>
          </div>
        </div>`;
      typeset(root);
      const box = root.querySelector(".game-q");
      const actions = root.querySelector("#px-actions");
      const after = (ok) => {
        showFeedback(x.q, idx, ok, box);
        box.classList.add(ok === true ? "hit" : ok === false ? "miss" : "skip-note");
        actions.innerHTML = `<button class="btn" type="button" id="px-next">${idx < ids.length - 1 ? "Sonraki soru" : "Sonucu gör"}</button>`;
        const nx = root.querySelector("#px-next");
        nx.onclick = () => { idx++; show(); };
        nx.focus();
        box.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
      root.querySelector("#px-check").onclick = () => {
        const picked = pickedOf(root, idx);
        if (!picked.length) { root.querySelector("#px-check").textContent = "Önce bir seçenek işaretle"; return; }
        const cfIn = root.querySelector(`[name=conf${idx}]:checked`);
        if (o.stakes && !cfIn) { root.querySelector("#px-check").textContent = "Önce ne kadar emin olduğunu seç"; return; }
        const ok = grade(x.q, idx, root);
        answers[idx] = { ok, picked, cf: cfIn ? +cfIn.value : null };
        // Sıra önemli: showFeedback "Emin misin?" seçimini pendingConf'e yazar,
        // recordAnswer onu aynı soru için okur. Önce kaydedilirse güven skoru kaybolur.
        after(ok);
        recordAnswer(ids[idx], ok, null, "exam");
      };
      root.querySelector("#px-skip").onclick = () => { answers[idx] = { picked: [] }; after(undefined); };
    };
    const done = () => {
      sessionEnd();
      const d = answers.filter((a) => a.ok === true).length, y = answers.filter((a) => a.ok === false).length;
      const b = ids.length - d - y;
      root.innerHTML = `<div class="result ${d / ids.length >= CONFIG.passMark ? "pass" : "fail"} game-result">
          <p class="eyebrow">${o.stakes ? "Eminlik Terazisi bitti" : "Alıştırma bitti"}</p>
          <h2>${o.stakes ? `${signed(stakeTally(answers).total)} puan · ` : ""}${d}/${ids.length} doğru${o.stakes ? "" : ` · ${pct(d / ids.length)}`}</h2>
          <ul class="game-stats"><li><b>${y}</b> yanlış</li><li><b>${b}</b> boş</li><li><b>${fmtMs(Date.now() - t0)}</b> süre</li></ul>
          ${o.challenge ? challengeCompareHtml(o.challenge, "alistirma", { d, n: ids.length }) : ""}
          <div class="btn-row"><button class="btn ghost on-dark" type="button" id="mx-again">Yeni test</button><a class="btn ghost on-dark" href="#/analiz">Analiz</a>${y ? `<a class="btn ghost on-dark" href="#/hatalar">Hatalarım</a>` : ""}</div>
        </div>
        ${o.stakes ? stakeResultHtml(answers) : ""}
        ${challengeShareHtml(!!o.challenge)}
        <h2>Ünitelere göre</h2>${unitBreakdownHtml(ids, answers)}`;
      bindChallengeShare(root, ids, "alistirma", { d });
      root.querySelector("#mx-again").onclick = () => (o.challenge ? (location.hash = "#/karisik") : route());
      root.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    show();
  }

  // ---- #/terazi: eminlik terazisi -------------------------------------------------------------------
  // 10 soruluk alıştırma; her cevaptan önce eminlik seçmek zorunludur, puan CONF_LEVELS tablosundan gelir.
  const STAKE_N = 10;
  function stakeTally(answers) {
    const by = {};
    let total = 0;
    for (const l of CONF_LEVELS) by[l.k] = [0, 0];
    for (const a of answers) {
      const l = a.ok === true || a.ok === false ? confLevel(a.cf) : null;
      if (!l) continue;
      by[l.k][0]++;
      if (a.ok) by[l.k][1]++;
      total += a.ok ? l.ok : l.no;
    }
    return { by, total };
  }
  function stakeResultHtml(answers) {
    const { by } = stakeTally(answers);
    const sureWrong = by.s[0] - by.s[1];
    const verdict = sureWrong
      ? `Emin olup yanıldığın <b>${sureWrong}</b> soru var. Bunlar bildiğini sandığın konular; yarınki <a href="#/tekrar">tekrarın</a> başında karşına gelecek.`
      : by.g[0] + by.u[0] && !by.s[0] ? "Hiç \"Eminim\" demedin. Doğru bildiklerine de güvenmeyi dene; emin olup bilmek daha çok puan getirir."
        : by.s[0] ? "Emin olduklarının hepsi doğru: neyi bildiğini iyi biliyorsun." : "";
    return `<h2>Ne kadar isabetli emin oldun?</h2>
      <div class="table-wrap"><table class="transcript unit-table"><thead><tr><th>Seçimin</th><th>Cevap</th><th>Doğru</th><th>Puan</th></tr></thead><tbody>
      ${CONF_LEVELS.map((l) => { const [n, k] = by[l.k]; return `<tr><td>${l.t}</td><td>${n}</td><td>${k}</td><td>${signed(k * l.ok + (n - k) * l.no)}</td></tr>`; }).join("")}
      </tbody></table></div>${verdict ? `<p>${verdict}</p>` : ""}`;
  }
  function stakePool(slug) {
    const plan = activePlan();
    const bank = questionBank();
    return mixPool({ courses: slug ? [slug] : COURSES.map((c) => c.slug), sources: ["p", "f", "u"], units: [], pool: "hepsi", scope: !!plan })
      .filter((id) => (bank.get(id).q.answerOptions || []).some((a) => a.isCorrect));
  }
  function viewStakes(query) {
    const slug = bySlug[query.ders] ? query.ders : "";
    const plan = activePlan();
    const n = Math.min(STAKE_N, stakePool(slug).length);
    return `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Eminlik Terazisi</p><p class="eyebrow">Kendini tanı</p><h1>Eminlik Terazisi</h1>
      <p class="lead muted">${STAKE_N} soru. Her cevaptan önce ne kadar emin olduğunu seçersin; puanın yalnız doğruya değil, kendini ne kadar iyi tanıdığına da bakar.</p>
      <div class="chip-row filter-row">${chipLink("#/terazi", !slug, "Tümü")}${COURSES.map((c) => chipLink(`#/terazi?ders=${c.slug}`, c.slug === slug, esc(c.subject))).join("")}</div>
      <div id="stake-intro" class="desk-card">
        <div class="table-wrap"><table class="transcript unit-table"><thead><tr><th>Seçimin</th><th>Doğruysa</th><th>Yanlışsa</th><th>Ne zaman seçmeli?</th></tr></thead><tbody>
          ${CONF_LEVELS.map((l) => `<tr><td><b>${l.t}</b></td><td>${signed(l.ok)}</td><td>${signed(l.no)}</td><td>${l.v === 1 ? "Beşte dörtten fazla ihtimalle doğruysa" : l.v ? "Bir fikrin var ama tam emin değilsen" : "Bilmeden işaretlediysen"}</td></tr>`).join("")}
        </tbody></table></div>
        <p class="muted small">Puan yalnız bu tur içindir, sınav notunu etkilemez. Emin olup yanıldığın sorular ertesi gün tekrarın başına alınır.${plan ? ` Sorular sınav planındaki ${plan.scope === "vize" ? "vize" : "final"} kapsamından gelir.` : ""}</p>
        ${n ? `<div class="btn-row"><button class="btn" type="button" id="stake-go">${n} soruyla başla</button></div>` : `<p class="muted">Bu seçimde soru yok. Bağlantın yoksa internete bağlanınca sayfayı yenile.</p>`}
      </div>
      <div id="stake-root"></div>`;
  }
  function bindStakes(query) {
    const go = document.getElementById("stake-go");
    if (!go) return;
    go.onclick = () => {
      document.getElementById("stake-intro").hidden = true;
      runPractice(document.getElementById("stake-root"), stratifiedPick(stakePool(bySlug[query.ders] ? query.ders : ""), STAKE_N), { stakes: true });
    };
  }

  function runMock(root, ids, o) {
    const bank = questionBank();
    const answers = ids.map(() => ({ picked: [] }));
    const flags = new Set();
    let idx = 0;
    const t0 = Date.now();
    const limit = Math.round(o.minutes || ids.length * MOCK_MIN_PER_Q) * 60000;
    // o.conf: deneme vizesinde Eminim/Kararsızım/Attım satırı açık kalır ("force" ayarı kapalıyken de gösterir).
    const confOpt = o.conf ? { conf: o.conf } : { conf: false };
    let timer = null, finished = false;
    sessionBegin();
    root.classList.add("mock");
    root.innerHTML = `<div class="hud mock-hud">
        <div class="hud-item"><span class="hud-k">Soru</span><span class="hud-v" id="mk-idx"></span></div>
        <div class="hud-item"><span class="hud-k">Cevaplanan</span><span class="hud-v" id="mk-done"></span></div>
        <div class="hud-item"><span class="hud-k">Kalan süre</span><span class="hud-v" id="mk-time" role="timer"></span></div>
        <button class="btn mock-finish" type="button" id="mk-finish">Sınavı bitir</button>
        <div class="hud-bar" aria-hidden="true"><i id="mk-bar"></i></div>
      </div>
      <nav class="mock-nav" aria-label="Soru gezgini" id="mk-nav">${ids.map((_, i) => `<button type="button" data-go="${i}" aria-label="${i + 1}. soru">${i + 1}</button>`).join("")}</nav>
      <div id="mk-stage"></div>
      <p class="sr-only" id="mk-live" aria-live="polite"></p>`;
    const stage = root.querySelector("#mk-stage");
    const save = () => {
      answers[idx].picked = pickedOf(stage, idx);
      const cf = stage.querySelector(`[name=conf${idx}]:checked`);
      answers[idx].cf = cf ? +cf.value : null;
    };
    const paintNav = () => {
      root.querySelectorAll("#mk-nav [data-go]").forEach((b) => {
        const i = +b.dataset.go;
        b.classList.toggle("done", answers[i].picked.length > 0);
        b.classList.toggle("flag", flags.has(i));
        b.classList.toggle("cur", i === idx);
        if (i === idx) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
      });
      const doneN = answers.filter((a) => a.picked.length).length;
      root.querySelector("#mk-idx").textContent = `${idx + 1}/${ids.length}`;
      root.querySelector("#mk-done").textContent = `${doneN}/${ids.length}`;
      root.querySelector("#mk-bar").style.width = (doneN / ids.length) * 100 + "%";
    };
    const tick = () => {
      if (!document.body.contains(root)) return clearInterval(timer);
      const left = Math.max(0, limit - (Date.now() - t0));
      const el = root.querySelector("#mk-time");
      const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
      el.textContent = `${m}:${String(s).padStart(2, "0")}`;
      el.classList.toggle("warn", left < 5 * 60000);
      if (left < 5 * 60000 && !root.dataset.warned) { root.dataset.warned = "1"; root.querySelector("#mk-live").textContent = "Son 5 dakika."; }
      if (!left) finish(true);
    };
    const show = (i) => {
      if (finished) return;
      save();
      idx = Math.max(0, Math.min(ids.length - 1, i));
      const x = bank.get(ids[idx]);
      stage.innerHTML = `<div class="q game-q mock-q" data-q="${idx}">
          <p class="review-src"><span class="chip">${esc(bySlug[x.slug].subject)}</span>${x.unit ? ` <span>Ünite ${x.unit}</span>` : ""}</p>
          ${questionHTML(x.q, idx, confOpt)}
          <div class="btn-row mock-actions">
            <button class="btn ghost" type="button" id="mk-prev"${idx ? "" : " disabled"}>Önceki</button>
            <button class="btn ghost" type="button" id="mk-flag" aria-pressed="${flags.has(idx)}">${flags.has(idx) ? "İşareti kaldır" : "Sonra bak"}</button>
            <button class="btn ghost" type="button" id="mk-clear">Cevabı sil</button>
            <button class="btn" type="button" id="mk-next">${idx < ids.length - 1 ? "Sonraki" : "Bitir"}</button>
          </div>
        </div>`;
      answers[idx].picked.forEach((j) => { const inp = stage.querySelector(`[name=q${idx}][value="${j}"]`); if (inp) inp.checked = true; });
      if (answers[idx].cf != null) { const inp = stage.querySelector(`[name=conf${idx}][value="${answers[idx].cf}"]`); if (inp) inp.checked = true; }
      typeset(stage);
      stage.querySelector("#mk-prev").onclick = () => show(idx - 1);
      stage.querySelector("#mk-next").onclick = () => (idx < ids.length - 1 ? show(idx + 1) : finish(false));
      stage.querySelector("#mk-flag").onclick = () => { flags.has(idx) ? flags.delete(idx) : flags.add(idx); show(idx); };
      stage.querySelector("#mk-clear").onclick = () => { stage.querySelectorAll(`[name=q${idx}], [name=conf${idx}]`).forEach((x) => (x.checked = false)); save(); paintNav(); };
      stage.onchange = () => { save(); paintNav(); };
      paintNav();
    };
    root.querySelector("#mk-nav").onclick = (e) => { const b = e.target.closest("[data-go]"); if (b) show(+b.dataset.go); };
    root.querySelector("#mk-finish").onclick = () => finish(false);
    const keys = (e) => {
      if (finished || !document.body.contains(root)) return document.removeEventListener("keydown", keys);
      if (e.target.tagName === "INPUT" && e.target.type === "text") return;
      if (/^[1-6]$/.test(e.key)) {
        const inp = stage.querySelectorAll(`[name=q${idx}]`)[+e.key - 1];
        if (inp) { inp.checked = inp.type === "checkbox" ? !inp.checked : true; save(); paintNav(); e.preventDefault(); }
      } else if (e.key === "ArrowRight" && e.target.tagName !== "SELECT") { show(idx + 1); e.preventDefault(); }
      else if (e.key === "ArrowLeft" && e.target.tagName !== "SELECT") { show(idx - 1); e.preventDefault(); }
    };
    document.addEventListener("keydown", keys);

    function finish(timeUp) {
      if (finished) return;
      save();
      finished = true;
      sessionEnd();
      clearInterval(timer);
      document.removeEventListener("keydown", keys);
      // Puanla: soruları görünmez bir kapta işaretleyip ortak grade() ile değerlendir.
      const tmp = document.createElement("div");
      ids.forEach((id, i) => {
        const a = answers[i];
        if (!a.picked.length) { a.ok = undefined; return; }
        const x = bank.get(id);
        tmp.innerHTML = questionHTML(x.q, i, { conf: false });
        a.picked.forEach((j) => { const inp = tmp.querySelector(`[name=q${i}][value="${j}"]`); if (inp) inp.checked = true; });
        a.ok = grade(x.q, i, tmp);
        // Deneme vizesinde işaretlenen güven, kartlara ve study.calib'e normal sorulardaki gibi yazılır.
        pendingConf = o.conf && a.cf != null ? { id, v: a.cf } : null;
        recordAnswer(id, a.ok, null, "exam");
      });
      const d = answers.filter((a) => a.ok === true).length, y = answers.filter((a) => a.ok === false).length, b = ids.length - d - y;
      const net = d - y / 4;
      const score = Math.max(0, (net / ids.length) * 100);
      const dur = Math.min(limit, Date.now() - t0);
      study.mocks = (study.mocks || []).concat([Object.assign({ t: Date.now(), n: ids.length, d, y, b, net, score, dur, courses: o.courses }, o.kind ? { kind: o.kind } : {})]).slice(-100);
      saveStudy();
      // Altın Sınav hep aynı sorulardır: yalnız aynı dersin önceki Altın Sınavıyla karşılaştırılır.
      const prev = (study.mocks || []).slice(0, -1).filter((m) => o.kind !== "altin" || (m.kind === "altin" && (m.courses || [])[0] === o.courses[0])).pop();
      root.classList.remove("mock");
      root.innerHTML = `<div class="result ${score >= 50 ? "pass" : "fail"} game-result">
          <p class="eyebrow">${timeUp ? "Süre doldu · " : ""}${esc(o.title || "Deneme sınavı")} sonucu</p>
          <h2>${Math.round(score)} puan · net ${net.toFixed(2)}</h2>
          <ul class="game-stats"><li><b>${d}</b> doğru</li><li><b>${y}</b> yanlış</li><li><b>${b}</b> boş</li><li><b>${fmtMs(dur)}</b> süre</li>${prev ? `<li><b>${score >= prev.score ? "▲" : "▼"} ${Math.abs(Math.round(score - prev.score))}</b> önceki denemeye göre</li>` : ""}</ul>
          <p>Puan, AÖF'deki gibi net üzerinden hesaplandı: her 4 yanlış 1 doğruyu götürür, boşlar puan kaybettirmez. Yanlışların Hatalarım listesine eklendi.</p>
          ${o.challenge ? challengeCompareHtml(o.challenge, "deneme", { d, n: ids.length, score }) : ""}
          <div class="btn-row"><button class="btn ghost on-dark" type="button" id="mx-again">Yeni deneme</button><a class="btn ghost on-dark" href="#/analiz">Analiz</a>${y ? `<a class="btn ghost on-dark" href="#/hatalar">Hatalarım</a>` : ""}</div>
        </div>
        ${o.extraResult ? o.extraResult(ids, answers, o) : ""}
        ${challengeShareHtml(!!o.challenge)}
        <h2>Ünitelere göre</h2>${unitBreakdownHtml(ids, answers)}
        <h2>Soru soru inceleme</h2>${reviewListHtml(ids)}`;
      paintReviewList(ids, answers);
      bindChallengeShare(root, ids, "deneme", { d, score });
      root.querySelector("#mx-again").onclick = () => (o.challenge ? (location.hash = "#/karisik?mod=deneme") : route());
      window.scrollTo(0, 0);
    }
    show(0);
    tick();
    timer = setInterval(tick, 1000);
  }

  // ---- #/deneme: deneme vizesi (gerçek sınav provası) -------------------------------------------
  // Her ders GRADING.questions (20) soru, ders başına 20 × MOCK_MIN_PER_Q (30) dakika, tek kitapçık ve ortak süre.
  // Soruların ünitelere dağılımı #/sikcikan ile aynı yöntemdir (çıkmış vizelerde ünitenin payı; PR #72'de
  // dondurulan tahmin de bununla üretildi). Çıkmış verisi olmayan kapsam ünitesi, bilinen ünitelerin ortalama
  // payını alır. Havuz: çıkmış vizeler (p) ve ünite quizleri (u); A/B grubu tekrarları bir kez sayılır.
  // Sonuçta her dersin puanı study.grades[slug].tahmin = { p, t } olarak #/puan'a yazılır.
  const examScopeName = (scope) => (scope === "final" ? "final" : "vize");
  // ?kapsam=final|vize sınav planındaki kapsamı geçersiz kılar: final provası vize tarihini beklemez.
  // Adres kapsam yazdığında sayfa bunu "elle seçildi" diye anar; plan bugün aynı kapsamda olsa bile satır kalır.
  // ?ders=<slug> yalnız o dersi işaretli getirir (sınav merkezindeki "Final provası" kartı bunu kullanır).
  function vizeSetup() {
    const plan = activePlan();
    const q = new URLSearchParams(location.hash.split("?")[1] || "");
    const want = q.get("kapsam");
    const planScope = plan ? plan.scope : "vize";
    // explicit: adres kendi kapsamını yazdı. Bugün plan aynı kapsamda olsa bile adres seçimi görünür kalır,
    // yoksa paylaşılan bir final provası bağlantısı final tarihi yaklaşınca kapsam satırını sessizce kaybeder.
    const explicit = want === "final" || want === "vize";
    const scope = explicit ? want : planScope;
    const over = scope !== planScope;
    let exam = plan ? plan.exam : nextPreset();
    if (over) {
      // Elle seçilen kapsam kendi sınavını gösterir: vize geçmişse geri sayım yerine satır hiç çizilmez.
      exam = (EXAMS || []).filter((e) => e.scope === scope && daysUntil(e.end || e.date) >= 0)
        .sort((a, b) => daysUntil(a.date) - daysUntil(b.date))[0] || null;
    }
    const units = (slug) => (plan && !over && plan.units[slug]) || defaultUnits(bySlug[slug], scope);
    return { plan, scope, exam, units, over, explicit, ders: q.get("ders") };
  }
  // Ünite başına havuz: çıkmış ve ünite quiz soruları, aynı kök + cevap bir kez.
  function vizePools(slug, units) {
    const bank = questionBank();
    const want = new Set(units);
    const pools = new Map(units.map((u) => [u, []]));
    const seen = new Set();
    for (const [id, x] of bank) {
      if (x.slug !== slug || !want.has(x.unit)) continue;
      const src = sourceOf(id);
      if (src !== "p" && src !== "u") continue;
      const k = norm(x.q.question || x.q.stem || "").slice(0, 90) + "|" + norm(correctText(x.q));
      if (seen.has(k)) continue;
      seen.add(k);
      pools.get(x.unit).push(id);
    }
    return pools;
  }
  // En büyük kalan yöntemiyle n soruyu ünite paylarına böler; havuzu yetmeyen ünitenin fazlası diğerlerine geçer.
  function vizeAllocate(slug, units, pools, n) {
    const f = pastFreq(slug);
    const known = units.map((u) => (f.units.find((x) => x.unit === u) || {}).w || 0);
    const pos = known.filter((w) => w > 0);
    const mean = pos.length ? pos.reduce((a, b) => a + b, 0) / pos.length : 1;
    const w = known.map((x) => x || mean);
    const cap = units.map((u) => pools.get(u).length);
    const k = units.map(() => 0);
    // Havuzu payından küçük üniteler havuzu kadar alır ve çıkar; kalan soru diğerleri arasında yeniden bölünür.
    let open = units.map((_, i) => i).filter((i) => cap[i] > 0);
    let left = Math.min(n, cap.reduce((x, y) => x + y, 0));
    for (;;) {
      const ws = open.reduce((x, i) => x + w[i], 0) || 1;
      const full = open.filter((i) => (left * w[i]) / ws >= cap[i]);
      if (!full.length) break;
      for (const i of full) { k[i] = cap[i]; left -= cap[i]; }
      open = open.filter((i) => !full.includes(i));
    }
    if (open.length && left > 0) {
      const ws = open.reduce((x, i) => x + w[i], 0) || 1;
      const exact = open.map((i) => ({ i, v: (left * w[i]) / ws }));
      exact.forEach((e) => { k[e.i] = Math.floor(e.v); });
      let rest = left - exact.reduce((x, e) => x + Math.floor(e.v), 0);
      for (const e of exact.sort((x, y) => (y.v % 1) - (x.v % 1))) { if (rest <= 0) break; k[e.i]++; rest--; }
    }
    const total = w.reduce((a, b) => a + b, 0) || 1;
    return units.map((u, i) => ({ unit: u, k: k[i], avail: cap[i], share: w[i] / total, guessed: !known[i] }));
  }
  // Ders içinde üniteler sırayla gelir (gerçek kitapçık gibi). Ünite içinde seçim eşit değil ağırlıklıdır:
  // cevabı çıkmış sınavlarda birden çok yıl tekrar eden soru (pastFreq.frequentKeys, yarı ömürle) FREQ_W kat,
  // hiç çözülmemiş soru NEW_W kat, çıkmış soru ünite quizine göre EXAM_W kat olasıdır. Ağırlıklı çekiliş
  // Efraimidis–Spirakis anahtarıyla yapılır (u^(1/w), en büyükler alınır), böylece aynı soru iki kez gelmez.
  const FREQ_W = 2.2, NEW_W = 0.3, EXAM_W = 1.2;
  function vizePick(slug, units, preferNew, weightFreq) {
    const pools = vizePools(slug, units);
    const alloc = vizeAllocate(slug, units, pools, GRADING.questions);
    const bank = questionBank();
    const wOf = (id) => {
      let w = 1;
      if (weightFreq) { const x = bank.get(id); if (x && isFrequentQ(x)) w *= FREQ_W; }
      if (preferNew && study.cards[id]) w *= NEW_W;
      if (sourceOf(id) === "p") w *= EXAM_W;
      return w;
    };
    const draw = (list, k) => list
      .map((id) => ({ id, key: Math.pow(Math.random(), 1 / wOf(id)) }))
      .sort((a, b) => b.key - a.key).slice(0, k).map((e) => e.id);
    const ids = [];
    for (const a of alloc) ids.push(...draw(pools.get(a.unit), a.k));
    return ids;
  }

  function vizeHistoryHtml() {
    const list = (study.mocks || []).filter((m) => m.kind === "vize").slice(-5).reverse();
    if (!list.length) return "";
    return `<section class="mock-hist"><h2>Son deneme vizelerin</h2><ul class="past-list">${list.map((m) => `<li class="past-row"><div>
        <strong>${Math.round(m.score)} puan</strong> · net ${m.net.toFixed(2)} · ${m.d} D / ${m.y} Y / ${m.b} B
        <div class="muted" style="font-size:.82rem">${fmtDay(dayKey(m.t))} · ${m.n} soru · ${fmtMs(m.dur)} · ${(m.courses || []).map((s) => bySlug[s] ? esc(bySlug[s].subject) : "").filter(Boolean).join(", ")}</div>
      </div></li>`).join("")}</ul></section>`;
  }

  function viewVize() {
    const { scope, exam, units, over, explicit, ders } = vizeSetup();
    const name = scope === "final" ? "Deneme finali" : "Deneme vizesi";
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / ${name}</p><p class="eyebrow">Sınav provası</p>`;
    const avail = COURSES.filter((c) => [...vizePools(c.slug, units(c.slug)).values()].some((l) => l.length));
    if (!avail.length) return `${head}<h1>${name}</h1><p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile; bir kez açıldıktan sonra internetsiz de çalışır.</p>`;
    const plan = activePlan();
    const chosen = ders ? avail.filter((c) => c.slug === ders) : plan ? avail.filter((c) => plan.courses.includes(c.slug)) : avail;
    const pre = new Set((chosen.length ? chosen : avail).map((c) => c.slug));
    const d = exam ? daysUntil(exam.date) : null;
    const lead = `Gerçek sınavın provası: ${ders ? "tek dersten" : "her dersten"} ${GRADING.questions} soru, ${ders ? "bu ders için" : "ders başına"} ${Math.round(GRADING.questions * MOCK_MIN_PER_Q)} dakika, tek kitapçıkta ortak süre. Sorular ${examScopeName(scope)} kapsamındaki ünitelere çıkmış sınavlardaki paylarına göre dağılır; ünite içinde çıkmış vizelerde birden çok yıl tekrar eden cevaplara sahip sorular daha olasıdır. ${scope === "final" ? "Bitirince puanın, not hesaplayıcıdaki (yoksa deneme vizesinden gelen) vize puanınla birleşip dönem sonucunu gösterir; vize tahminini değiştirmez." : `Bitirince her dersin tahmini ${examScopeName(scope)} puanı not hesaplayıcıya yazılır.`}`;
    return `${head}<h1>${name}</h1>
      <p class="lead muted">${lead}</p>
      ${explicit ? `<p class="freq-sum">Kapsam: <b>${examScopeName(scope)}</b>, adresten elle seçildi${over ? ` (sınav planındaki ${examScopeName(plan ? plan.scope : "vize")} yerine)` : ""}. Planlı provaya dönmek için <a href="#/deneme">deneme sayfasını</a> normal aç.</p>` : ""}
      ${exam ? `<p class="freq-sum"><b>${esc(exam.name)}</b> · ${fmtDate(exam.date)}${d > 0 ? ` · ${d} gün kaldı` : d === 0 ? " · bugün" : ""}</p>` : ""}
      <form class="mix-form desk-card" id="vize-form">
        <fieldset><legend>Dersler</legend><div class="chk-row">
          ${avail.map((c) => `<label class="chk-chip"><input type="checkbox" name="course" value="${esc(c.slug)}"${pre.has(c.slug) ? " checked" : ""}><span>${esc(c.subject)}</span></label>`).join("")}
        </div></fieldset>
        <fieldset><legend>Seçenekler</legend>
          <label class="chk-inline"><input type="checkbox" name="fresh" checked> Önce hiç çözmediğim sorular gelsin</label>
          <label class="chk-inline"><input type="checkbox" name="freq" checked> Ünite içinde yıllarca tekrar sorulan konulara ağırlık ver</label>
          <label class="chk-inline"><input type="checkbox" name="conf"${study.confOff ? "" : " checked"}> Her soruda Eminim / Kararsızım / Attım işaretleyeyim (sonunda attıklarımın puana etkisini gör)</label>
        </fieldset>
        <div id="vize-dist" class="vize-dist"></div>
        <p class="mix-info" id="vize-info" aria-live="polite"></p>
        <div class="btn-row"><button class="btn" type="submit" id="vize-go">${name}ni başlat</button></div>
        <p class="muted small">Puan AÖF'deki gibi hesaplanır: 4 yanlış 1 doğruyu götürür, boş puan kaybettirmez. Kapsamı <a href="#/plan">sınav planından</a> değiştirebilirsin. Süre ve soru sayısı basında aktarılan AÖF formatıdır; sınav giriş belgendeki süreyi esas al.</p>
      </form>
      ${vizeHistoryHtml()}
      <div id="vize-root"></div>`;
  }

  function bindVize() {
    const f = document.getElementById("vize-form");
    if (!f || f.dataset.wired) return;
    f.dataset.wired = "1";
    const { scope, units } = vizeSetup();
    const read = () => ({
      courses: [...f.querySelectorAll("[name=course]:checked")].map((x) => x.value),
      fresh: f.fresh.checked,
      freq: f.freq.checked,
      conf: f.conf.checked,
    });
    const paint = () => {
      const o = read();
      const bank = questionBank();
      let total = 0;
      document.getElementById("vize-dist").innerHTML = o.courses.map((slug) => {
        const us = units(slug);
        const pools = vizePools(slug, us);
        const alloc = vizeAllocate(slug, us, pools, GRADING.questions);
        const n = alloc.reduce((a, x) => a + x.k, 0);
        total += n;
        const poolIds = [...pools.values()].flat();
        const freqN = o.freq ? poolIds.filter((id) => { const x = bank.get(id); return x && isFrequentQ(x); }).length : 0;
        return `<p class="vize-row"><b>${esc(bySlug[slug].subject)}</b> <span class="muted small">${n} soru${n < GRADING.questions ? ` (havuzda yalnız ${n} uygun soru var)` : ""}</span><br>
          ${alloc.map((a) => `<span class="chip" title="Çıkmış sınav payı %${Math.round(a.share * 100)}${a.guessed ? ", çıkmış verisi yok, ortalama pay verildi" : ""}">Ünite ${a.unit}: ${a.k}</span>`).join(" ")}
          ${o.freq ? `<span class="chip chip-soft" title="Havuzunda cevabı çıkmış sınavlarda birden çok yıl tekrar eden soru sayısı; bu sorular ${FREQ_W} kat ağırlıkla çekilir">Tekrar eden: ${freqN}</span>` : ""}</p>`;
      }).join("");
      const info = document.getElementById("vize-info");
      info.innerHTML = o.courses.length ? `Toplam <b>${total}</b> soru, süre <b>${Math.round(o.courses.length * GRADING.questions * MOCK_MIN_PER_Q)} dakika</b>.` : "En az bir ders seç.";
      document.getElementById("vize-go").disabled = !total;
    };
    paint();
    f.addEventListener("change", paint);
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const o = read();
      const ids = o.courses.flatMap((slug) => vizePick(slug, units(slug), o.fresh, o.freq));
      if (!ids.length) return;
      const hist = document.querySelector(".mock-hist");
      const title = scope === "final" ? "Deneme finali" : "Deneme vizesi";
      const mockRoot = document.getElementById("vize-root");
      f.hidden = true;
      if (hist) hist.hidden = true;
      try {
        runMock(mockRoot, ids, {
          mode: "deneme", kind: "vize", title, courses: o.courses, freq: o.freq,
          minutes: o.courses.length * GRADING.questions * MOCK_MIN_PER_Q,
          conf: o.conf ? "force" : false,
          extraResult: (ids2, answers, opts) => vizeResultHtml(ids2, answers, scope, opts),
        });
      } catch (err) {
        // Deneme kurulamadıysa formu geri ver: kapalı form + boş panel yerine yeniden denenecek bir ekran kalsın.
        f.hidden = false;
        if (hist) hist.hidden = false;
        mockRoot.innerHTML = `<p class="freq-sum" role="alert">Deneme başlatılamadı. Sayfayı yenileyip yeniden dene.</p>`;
        throw err;
      }
      if (mockRoot.firstChild) mockRoot.scrollIntoView({ block: "start" });
    });
  }

  // Ders ders puan + tahmini nota yazma + Eminim/Kararsızım/Attım özeti.
  function vizeResultHtml(ids, answers, scope, opts) {
    const bank = questionBank();
    const freqN = ids.filter((id) => { const x = bank.get(id); return x && isFrequentQ(x); }).length;
    const per = new Map();
    const cal = { s: [0, 0, 0], u: [0, 0, 0], g: [0, 0, 0] }; // [cevap, doğru, yanlış]
    ids.forEach((id, i) => {
      const x = bank.get(id), a = answers[i];
      if (!per.has(x.slug)) per.set(x.slug, { d: 0, y: 0, b: 0, n: 0 });
      const r = per.get(x.slug);
      r.n++;
      if (a.ok === true) r.d++; else if (a.ok === false) r.y++; else r.b++;
      if (a.ok !== undefined && a.cf != null) { const row = cal[confLevel(a.cf).k]; row[0]++; row[a.ok ? 1 : 2]++; }
    });
    const grades = study.grades || (study.grades = {});
    const sc = examScopeName(scope);
    const rows = [...per.entries()].map(([slug, r]) => {
      const net = r.d - r.y / 4;
      const puan = clamp100((net * 100) / r.n);
      if (scope !== "final") grades[slug] = Object.assign({}, grades[slug], { tahmin: { p: Math.round(puan), t: Date.now() } });
      const need = needFinal(puan, GRADING.passMin);
      return `<tr><td>${esc(bySlug[slug].subject)}</td><td>${r.d}</td><td>${r.y}</td><td>${r.b}</td><td>${net.toFixed(2).replace(".", ",")}</td><td><b>${Math.round(puan)}</b></td>
        <td>${scope === "final" ? (successNote(+((grades[slug] || {}).vize ?? ((grades[slug] || {}).tahmin || {}).p ?? 0), puan) >= GRADING.passMin ? "geçer" : "kalır") : need > 100 ? "100 de yetmez" : Math.max(0, need)}</td></tr>`;
    }).join("");
    saveStudy();
    const pc = (a, b) => (b ? `%${Math.round((a / b) * 100)}` : "-");
    const gNet = cal.g[1] - cal.g[2] / 4;
    const confHtml2 = cal.s[0] + cal.u[0] + cal.g[0] ? `<section class="desk-card vize-conf"><h3>Eminim / Kararsızım / Attım</h3>
        <ul class="game-stats">
          <li><b>${cal.s[1]}/${cal.s[0]}</b> eminim dediğin doğru (${pc(cal.s[1], cal.s[0])})</li>
          <li><b>${cal.u[1]}/${cal.u[0]}</b> kararsız olduğun doğru (${pc(cal.u[1], cal.u[0])})</li>
          <li><b>${cal.g[1]}/${cal.g[0]}</b> attığın tuttu (${pc(cal.g[1], cal.g[0])})</li>
        </ul>
        <p>${cal.g[0] ? `Attıkların nete <b>${gNet >= 0 ? "+" : ""}${gNet.toFixed(2).replace(".", ",")}</b> kattı. ${gNet > 0 ? "Şıkları eleyerek işaretlemek işine yarıyor; emin olmadığın soruyu boş bırakmak zorunda değilsin." : gNet < 0 ? "Attıkların puan kaybettirdi: hiçbir şıkkı eleyemediğin soruyu boş bırakmak daha iyi olabilir." : "Attıkların puanı değiştirmedi."} ` : ""}${cal.s[2] ? `Emin olup yanlış yaptığın <b>${cal.s[2]}</b> soru, yanlış bildiğin konulardır; <a href="#/hatalar">Hatalarım</a>'da öne çıkar.` : cal.s[0] ? "Emin olduğun soruların hepsi doğru." : ""}</p>
      </section>` : "";
    return `<h2>Ders ders</h2>
      <div class="table-wrap"><table class="transcript unit-table"><thead><tr><th>Ders</th><th>D</th><th>Y</th><th>B</th><th>Net</th><th>Puan</th><th>${scope === "final" ? "Sonuç" : "Geçmek için final"}</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="muted small">${scope === "final" ? `Sonuç, not hesaplayıcıdaki vize puanınla (yoksa deneme vizesiyle) %${GRADING.midterm} / %${GRADING.final} hesaplanır.` : `Bu puanlar tahmini ${sc} notu olarak <a href="#/puan">not hesaplayıcıya</a> yazıldı; gerçek vize puanını girene kadar finalde kaç alman gerektiği onlarla hesaplanır.`}</p>
      ${opts && opts.freq ? (freqN
        ? `<p class="muted small">Soruların <b>${freqN}/${ids.length}</b> tanesi çıkmış sınavlarda birden çok yıl tekrar eden konulardan seçildi.</p>`
        : `<p class="muted small">Bu havuzda çıkmış sınavlarda birden çok yıl tekrar eden soru az olduğu için bu denemede ağırlık devreye girmedi.</p>`) : ""}
      ${confHtml2}`;
  }

  // ---- #/altin: altın sınav ----------------------------------------------------------------------
  // Liste scripts/exam_forecast.py golden'dan gelir (data/forecasts/golden.json → forecast.golden): sınanan kural ile
  // yayımlanan liste aynı kalsın diye burada yeniden hesaplanmaz. Bankada olmayan kimlik atlanır.
  const GOLDEN = (U.forecast || {}).golden || {};
  const goldenCourses = () => COURSES.filter((c) => GOLDEN[c.slug]);
  const goldenIds = (slug) => { const bank = questionBank(); return GOLDEN[slug].q.map(([id]) => id).filter((id) => bank.has(id)); };
  const yearSpan = (g) => { const f = g.years[0], l = +g.years[g.years.length - 1] + 1; return `${f}-${l}`; };
  function viewGolden(query) {
    const list = goldenCourses();
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Altın Sınav</p><p class="eyebrow">En çok tekrar edenler</p><h1>Altın Sınav</h1>`;
    if (!list.length) return `${head}<p class="muted">Altın Sınav listesi henüz hazır değil.</p>`;
    const c = bySlug[query.ders] && GOLDEN[query.ders] ? bySlug[query.ders] : list[0];
    const g = GOLDEN[c.slug], n = goldenIds(c.slug).length;
    const comma = (x) => String(x).replace(".", ",");
    return `${head}
      <p class="lead muted">Geçmiş finallerde ve yaz okulu sınavlarında yıllar içinde en çok tekrar eden soru ve cevaplardan, üniteler dengelenerek seçilmiş ${n || GOLDEN[c.slug].q.length} soru.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/altin?ders=${x.slug}`, x.slug === c.slug, esc(x.subject))).join("")}</div>
      <div id="gold-intro" class="desk-card">
        <h2 style="margin-top:0">${esc(c.subject)}</h2>
        <p>${yearSpan(g)} arası <b>${g.years.length} yılın</b> ${g.sessions} sınav kitapçığından süzüldü.</p>
        <p><b>Bu liste işe yarıyor mu?</b> Aynı yöntemi, her sınav yılını gizleyip yalnız önceki yıllara bakarak denedik. ${esc(g.last.year)}-${+g.last.year + 1} sınavlarındaki ${g.last.questions} farklı sorudan <b>${g.last.hit}</b> tanesi listedeki bir soruyla ya da cevapla aynıydı; rastgele 20 soru ortalama ${comma(g.last.random)} tane tuttururdu. Denenen bütün yıllarda toplam: bu yöntem <b>${g.hit}</b>, rastgele ${comma(g.random)}.</p>
        <p class="muted small">Bunlar geçmişte en çok tekrar edenlerdir, sınavda çıkacak sorular değildir. Sınavın büyük kısmı bu listenin dışından gelir; listeyi konu çalışmasının yerine değil, başlangıç ya da son kontrol olarak kullan.</p>
        ${n ? `<div class="btn-row"><button class="btn" type="button" id="gold-go">Altın Sınavı başlat</button></div><p class="muted small">${n} soru, ${Math.round(n * MOCK_MIN_PER_Q)} dakika. 4 yanlış 1 doğruyu götürür. Sorular her seferinde aynıdır; bir hafta sonra yeniden çözüp farkı görebilirsin.</p>` : `<p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`}
      </div>
      <div id="gold-root"></div>`;
  }
  function goldenResultHtml(slug, ids, answers) {
    const g = GOLDEN[slug], info = new Map(g.q.map(([id, y, k]) => [id, [y, k]]));
    const asked = ids.reduce((a, id) => a + info.get(id)[1], 0);
    const multi = ids.filter((id) => info.get(id)[0] > 1).length;
    const missed = ids.filter((id, i) => answers[i].ok !== true && info.get(id)[0] > 1).length;
    return `<section class="desk-card"><h2 style="margin-top:0">Bu ${ids.length} soru neyi temsil ediyor?</h2>
      <p>${yearSpan(g)} arası <b>${g.years.length} yılın</b> sınavlarında bu sorular kitapçıklarda toplam <b>${asked}</b> kez yer aldı; ${multi} tanesi birden çok yılda aynen soruldu.${missed ? ` Birden çok yılda sorulanlardan <b>${missed}</b> tanesini kaçırdın: önce onlara dön.` : ""}</p></section>`;
  }
  function bindGolden(query) {
    const go = document.getElementById("gold-go");
    if (!go) return;
    go.onclick = () => {
      const slug = GOLDEN[query.ders] && bySlug[query.ders] ? query.ders : goldenCourses()[0].slug;
      document.getElementById("gold-intro").hidden = true;
      const root = document.getElementById("gold-root");
      runMock(root, goldenIds(slug), {
        mode: "deneme", kind: "altin", title: "Altın Sınav", courses: [slug], conf: !study.confOff,
        extraResult: (ids, answers) => goldenResultHtml(slug, ids, answers),
      });
      root.scrollIntoView({ block: "start" });
    };
  }

  // ---- #/madalya: altın, gümüş, bronz cevaplar ---------------------------------------------------
  // Rozet soruya değil cevaba verilir: bir cevabın çıkmış sınavlarda doğru cevap olduğu yıl sayısı. Sorunun kendi
  // tekrar sayısı sonraki yılı ayırt etmiyor, cevabınki ediyor (scripts/exam_forecast.py medal_backtest; eşikler aynı).
  const MEDALS = [
    { k: "altin", t: "Altın", min: 3, d: "3 ya da daha çok yılda doğru cevap olmuş" },
    { k: "gumus", t: "Gümüş", min: 2, d: "2 yılda doğru cevap olmuş" },
    { k: "bronz", t: "Bronz", min: 1, d: "1 yılda doğru cevap olmuş" },
  ];
  const MEDAL_N = 20;
  const medalCache = {};
  // cevap (norm) -> { text, years, ids, k }. Metni olmayan (görsel) ve konu söylemeyen cevap girmez.
  function medalBook(slug) {
    const bank = questionBank();
    const c = medalCache[slug];
    if (c && c.bank === bank) return c.book;
    const book = new Map();
    for (const exam of pastFor(slug)) (exam.questions || []).forEach((q, i) => {
      const id = `p:${slug}:${exam.exam_id}:${q.n || i + 1}`, text = correctText(q).trim(), ans = norm(text), y = yearOf(exam);
      if (!y || !bank.has(id) || vagueAnswer(ans)) return;
      if (!book.has(ans)) book.set(ans, { text, years: new Set(), ids: [] });
      const m = book.get(ans);
      m.years.add(y);
      m.ids.push(id);
    });
    for (const m of book.values()) m.k = MEDALS.find((l) => m.years.size >= l.min).k;
    medalCache[slug] = { bank, book };
    return book;
  }
  // Soru satırındaki rozet; bronz çoğunluk olduğu için yazılmaz. Cevabı ele vermez.
  function medalHtml(x) {
    const m = (GOLDEN[x.slug] || {}).medals && pastFor(x.slug).length ? medalBook(x.slug).get(norm(correctText(x.q))) : null;
    if (!m || m.k === "bronz") return "";
    return ` <a class="medal ${m.k}" href="#/madalya?ders=${x.slug}">${MEDALS.find((l) => l.k === m.k).t} · cevabı ${m.years.size} yılda çıktı</a>`;
  }
  // Cevap tamam: sorularından en az biri doğru yapılmış, açık yanlışı yok.
  const medalDone = (m) => m.ids.some((id) => (study.cards[id] || {}).ok === true) && !m.ids.some((id) => (study.cards[id] || {}).ok === false);
  const medalLeft = (slug, k) => [...medalBook(slug).values()].filter((m) => m.k === k && !medalDone(m));
  const medalNext = (m) => m.ids.find((id) => (study.cards[id] || {}).ok === false) || m.ids.find((id) => !study.cards[id]) || m.ids[0];
  const medalCourses = () => COURSES.filter((c) => GOLDEN[c.slug] && GOLDEN[c.slug].medals && medalBook(c.slug).size);
  function viewMedals(query) {
    const list = medalCourses();
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Altın, Gümüş, Bronz</p><p class="eyebrow">Vaktin azsa sıra bu</p><h1>Altın, Gümüş, Bronz</h1>`;
    if (!list.length) return `${head}<p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    const c = list.find((x) => x.slug === query.ders) || list[0];
    const all = [...medalBook(c.slug).values()], rate = GOLDEN[c.slug].medals;
    const p = (k) => (rate[k][1] ? `%${Math.round((rate[k][0] / rate[k][1]) * 100)}` : "(veri yok)");
    return `${head}
      <p class="lead muted">Çıkmış sınavlarda aynı cevap farklı sorularla yıllarca dönüyor. Rozet, cevabın kaç ayrı yılda doğru cevap olduğunu gösterir. Önce altınları bitir, vaktin kalırsa gümüşe geç.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/madalya?ders=${x.slug}`, x.slug === c.slug, esc(x.subject))).join("")}</div>
      <div id="medal-intro" data-course="${esc(c.slug)}">
        <div class="medal-grid">${MEDALS.map((l) => {
          const total = all.filter((m) => m.k === l.k).length, left = medalLeft(c.slug, l.k).length, n = Math.min(left, MEDAL_N);
          return `<section class="desk-card"><h2><span class="medal ${l.k}">${l.t}</span></h2><p class="muted small">${l.d}</p>
            <p><b>${total - left}/${total}</b> cevap tamam</p><span class="acc-bar" aria-hidden="true" style="--p:${total ? Math.round(((total - left) / total) * 100) : 0}"><i></i></span>
            ${n ? `<div class="btn-row"><button class="btn${l.k === "altin" ? "" : " ghost"}" type="button" data-medal="${l.k}">${left > n ? `Sıradaki ${n} soru` : `Kalan ${n} soru`}</button></div>` : `<p>${total ? "Hepsi tamam." : "Bu derste yok."}</p>`}</section>`;
        }).join("")}</div>
        <p class="muted small">Bu ayrım işe yarıyor mu? Her sınav yılını gizleyip yalnız önceki yıllara baktık: altın cevapların ${p("altin")}, gümüşlerin ${p("gumus")}, bronzların ${p("bronz")} kadarı sonraki yıl yine doğru cevaptı. Geçmişin özetidir, sınavda çıkacakların listesi değildir. Bir cevap, sorularından birini doğru yapınca ve açık yanlışın kalmayınca tamamlanır. Şıkları yalnız görselden oluşan sorular sayılmaz.</p>
        ${all.some((m) => m.k === "altin") ? `<details class="desk-card"><summary>Altın cevapların listesi</summary><ul class="freq-answers">${all.filter((m) => m.k === "altin").sort((a, b) => b.years.size - a.years.size || a.text.localeCompare(b.text, "tr")).map((m) => `<li><a href="${esc(questionBank().get(m.ids[0]).href)}">${txt(m.text)}</a> <span class="muted small">${m.years.size} yıl${medalDone(m) ? " · tamam" : ""}</span></li>`).join("")}</ul></details>` : ""}
      </div>
      <div id="medal-root"></div>`;
  }
  function bindMedals() {
    const intro = document.getElementById("medal-intro");
    if (!intro) return;
    intro.querySelectorAll("[data-medal]").forEach((b) => (b.onclick = () => {
      // Aynı soru iki cevabı temsil edemez; her cevaptan bir soru, ünitelere dengeli.
      const ids = stratifiedPick(medalLeft(intro.dataset.course, b.dataset.medal).map(medalNext), MEDAL_N);
      intro.hidden = true;
      runPractice(document.getElementById("medal-root"), ids, {});
    }));
  }

  // ---- #/meydan: arkadaşına meydan oku ---------------------------------------------------------
  // Sunucu yok: bağlantı soru kimliklerini (sırasıyla), modu ve gönderenin sonucunu taşır.
  // s = kimlikler (ders adı ders sırasına kısaltılır: "p:osmanlica-1:…" → "p:3:…"), m = a (alıştırma) | d (deneme),
  // p = doğru sayısı, n = soru sayısı, pu = deneme puanı, ad = gönderenin adı (isteğe bağlı).
  const chEnc = (id) => { const [s, slug, ...r] = id.split(":"); const i = COURSES.findIndex((c) => c.slug === slug); return [s, i < 0 ? slug : i, ...r].join(":"); };
  const chDec = (id) => { const [s, k, ...r] = id.split(":"); const c = /^\d+$/.test(k) ? COURSES[+k] : bySlug[k]; return c ? [s, c.slug, ...r].join(":") : ""; };
  const chResText = (mode, d, n, pu) => (mode === "deneme" ? `${pu} puan (${d}/${n} doğru)` : `${d}/${n} doğru`);
  const chArg = (v) => encodeURIComponent(v).replace(/%3A/gi, ":").replace(/%2C/gi, ",");

  function challengeUrl(ids, mode, res) {
    const q = [["s", ids.map(chEnc).join(",")], ["m", mode === "deneme" ? "d" : "a"], ["p", res.d], ["n", ids.length]];
    if (mode === "deneme") q.push(["pu", Math.round(res.score)]);
    if (study.nick) q.push(["ad", study.nick]);
    return location.href.split("#")[0] + "#/meydan?" + q.map(([k, v]) => k + "=" + chArg(v)).join("&");
  }

  function challengeShareHtml(again) {
    return `<div class="desk-card ch-share" data-noprint>
        <h3>${again ? "Sen de meydan oku" : "Arkadaşına meydan oku"}</h3>
        <p class="muted small">Arkadaşın aynı soruları aynı sırayla çözer, sonunda iki sonuç yan yana görünür. Bağlantı yalnızca soruları ve senin sonucunu taşır.</p>
        <label class="field"><span class="small">Adın (isteğe bağlı)</span><input type="text" maxlength="24" autocomplete="nickname" data-ch-nick value="${esc(study.nick || "")}" placeholder="Arkadaşın seni nasıl tanısın?"></label>
        <div class="btn-row"><button class="btn" type="button" data-ch-send>Bağlantıyı gönder</button></div>
      </div>`;
  }

  function bindChallengeShare(root, ids, mode, res) {
    const btn = root.querySelector("[data-ch-send]");
    if (!btn) return;
    btn.onclick = async () => {
      const nick = root.querySelector("[data-ch-nick]").value.replace(/\s+/g, " ").trim().slice(0, 24);
      if (nick !== (study.nick || "")) { study.nick = nick; saveStudy(); }
      const url = challengeUrl(ids, mode, res);
      const text = `${nick ? nick + " sana" : "Sana"} ${ids.length} soruluk bir ${mode === "deneme" ? "deneme sınavıyla" : "testle"} meydan okuyor: ${chResText(mode, res.d, ids.length, Math.round(res.score || 0))}. Sen kaç yaparsın?`;
      if (navigator.share) {
        try { await navigator.share({ title: `Meydan okuma · ${CONFIG.name}`, text, url }); return; } catch (e) { if (e && e.name === "AbortError") return; }
      }
      try { await navigator.clipboard.writeText(text + "\n" + url); showToast("Meydan okuma kopyalandı. WhatsApp'a yapıştırıp gönderebilirsin."); }
      catch (e) { window.prompt("Bağlantıyı kopyala:", url); }
    };
  }

  function challengeFromQuery(query) {
    const all = String(query.s || "").split(",").filter(Boolean).map(chDec);
    const bank = questionBank();
    const ids = Array.from(new Set(all.filter((id) => id && bank.has(id))));
    const n = Math.max(1, +query.n || all.length || 1);
    return {
      all, ids, n,
      mode: query.m === "d" ? "deneme" : "alistirma",
      d: Math.max(0, Math.min(n, Math.round(+query.p) || 0)),
      pu: Math.max(0, Math.min(100, Math.round(+query.pu) || 0)),
      ad: String(query.ad || "").replace(/\s+/g, " ").trim().slice(0, 24),
    };
  }

  function viewChallenge(query) {
    const ch = challengeFromQuery(query);
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Meydan okuma</p><p class="eyebrow">Meydan okuma</p>`;
    if (!ch.ids.length) {
      return `${head}<h1>Meydan okuma açılamadı</h1>
        <p class="lead muted">${ch.all.length ? "Bu bağlantıdaki sorular sitenin bu sürümünde bulunamadı." : "Bağlantı eksik görünüyor."} Kendi testini oluşturup arkadaşına sen meydan okuyabilirsin.</p>
        <div class="btn-row"><a class="btn" href="#/karisik">Karışık test</a></div>`;
    }
    const bank = questionBank();
    const courses = Array.from(new Set(ch.ids.map((id) => bank.get(id).slug)));
    const who = ch.ad ? esc(ch.ad) : "Bir arkadaşın";
    return `${head}<h1>${who} sana meydan okuyor</h1>
      <div id="ch-root"><div class="desk-card ch-intro">
        <p class="ch-score"><span class="muted">${ch.ad ? esc(ch.ad) + " adlı arkadaşının" : "Arkadaşının"} sonucu</span><b>${chResText(ch.mode, ch.d, ch.n, ch.pu)}</b></p>
        <ul class="ch-meta">
          <li>${ch.ids.length} soru · ${ch.mode === "deneme" ? `deneme sınavı, ${Math.round(ch.ids.length * MOCK_MIN_PER_Q)} dakika` : "alıştırma, süre yok"}</li>
          <li>${courses.map((s) => esc(bySlug[s].subject)).join(", ")}</li>
        </ul>
        ${ch.ids.length < ch.n ? `<p class="notice warn"><span>Bu bağlantıdaki ${ch.n - ch.ids.length} soru sitenin bu sürümünde yok; kalan ${ch.ids.length} soruyu çözeceksin ve sonuçlar yüzdeyle karşılaştırılacak.</span></p>` : ""}
        <p class="muted">Sorular arkadaşının çözdüğü sırayla gelir. ${ch.mode === "deneme" ? "Cevaplar sınav bitince değerlendirilir; 4 yanlış 1 doğruyu götürür." : "Her sorudan sonra doğru cevabı ve açıklamayı görürsün."}</p>
        <div class="btn-row"><button class="btn" type="button" data-ch-go>Meydan okumayı kabul et</button><a class="btn ghost" href="#/karisik">Kendi testimi oluştur</a></div>
      </div></div>`;
  }

  function bindChallenge() {
    const go = app.querySelector("[data-ch-go]");
    if (!go) return;
    go.onclick = () => {
      const ch = challengeFromQuery(parseLoc().query);
      const bank = questionBank();
      const courses = Array.from(new Set(ch.ids.map((id) => bank.get(id).slug)));
      (ch.mode === "deneme" ? runMock : runPractice)(document.getElementById("ch-root"), ch.ids, { mode: ch.mode, courses, challenge: ch });
    };
  }

  // Sonuç ekranında iki sonuç yan yana. Soru sayısı tutmazsa (eksik soru) yüzde karşılaştırılır.
  function challengeCompareHtml(ch, mode, mine) {
    const same = ch.ids.length === ch.n;
    const mineV = mode === "deneme" ? mine.score : same ? mine.d : mine.d / mine.n;
    const theirV = mode === "deneme" ? ch.pu : same ? ch.d : ch.d / ch.n;
    const who = ch.ad ? esc(ch.ad) : "Arkadaşın";
    const diff = Math.round(mineV) - Math.round(theirV);
    const verdict = mode === "deneme" || same
      ? (diff > 0 ? "Kazandın!" : diff < 0 ? `${who} önde. Bir tur daha?` : "Berabere!")
      : (mineV > theirV ? "Kazandın!" : mineV < theirV ? `${who} önde. Bir tur daha?` : "Berabere!");
    const side = (label, text, me) => `<div class="ch-side${me ? " me" : ""}"><span>${label}</span><b>${text}</b></div>`;
    return `<div class="ch-compare">
        ${side("Sen", chResText(mode, mine.d, mine.n, Math.round(mine.score || 0)), true)}
        ${side(who, chResText(mode, ch.d, ch.n, ch.pu), false)}
        <p class="ch-verdict">${verdict}</p>
      </div>`;
  }

