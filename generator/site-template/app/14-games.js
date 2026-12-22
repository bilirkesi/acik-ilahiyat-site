  // ---- oyun merkezi ----
  function viewGames(query) {
    const list = COURSES.filter((c) => gameUnits(c).length);
    if (!list.length) return `<p class="eyebrow">Kelime oyunları</p><h1>Oyunlar</h1><p class="muted">Bu derslerde henüz oyun üretilecek kavram yok.</p>`;
    const open = query.ders && bySlug[query.ders] ? query.ders : "";
    const last = Object.entries(study.games || {}).sort((a, b) => (b[1].t || 0) - (a[1].t || 0))[0];
    const lastSlug = last ? last[0].split(":")[0] : "";
    const chip = (c, u, kind) => {
      const r = gameRecord(gameKey(c, u, kind));
      return `<a class="btn ghost g-chip" href="#/oyunlar/${c.slug}/${u}/${kind}">${GAME_KINDS[kind].name}${r ? starsHtml(r.stars || 0) : ""}</a>`;
    };
    const row = (c, u) => {
      const n = gamePool(c, u).length;
      return `<li class="past-row g-row">
        <div><strong>${u ? `Ünite ${u}` : "Karışık"}</strong> · ${esc(gameUnitTitle(c, u))}<div class="muted" style="font-size:.82rem">${n} kavram</div></div>
        <div class="btn-row" style="margin:0">${Object.keys(GAME_KINDS).map((k) => chip(c, u, k)).join("")}</div>
      </li>`;
    };
    const sections = list.map((c, i) => {
      const units = gameUnits(c).filter((u) => gamePool(c, u).length >= 3);
      const isOpen = open ? open === c.slug : (lastSlug ? lastSlug === c.slug : i === 0);
      const done = Object.keys(study.games || {}).filter((k) => k.startsWith(c.slug + ":")).length;
      return `<details class="g-course"${isOpen ? " open" : ""}><summary><span>${esc(c.subject)}</span><span class="muted small">${units.length} ünite${done ? ` · ${done} oyun bitti` : ""}</span></summary>
        <ul class="past-list">${units.map((u) => row(c, u)).join("")}${row(c, 0)}</ul></details>`;
    }).join("");
    return `<p class="eyebrow">Kelime oyunları</p><h1>Bulmaca ve kelime oyunları</h1>
      <p class="lead muted">Her ünitenin kavramları ve tanımlarıyla üretilen üç oyun: çapraz bulmaca, karışık harflerden kavram türetme ve kelime avı. İnternetsiz çalışır; bitirdiğin oyunlar yıldızlarıyla burada görünür, seriye sayılır ve yedeğe dahildir.</p>
      <div class="g-kinds">${Object.values(GAME_KINDS).map((k) => `<div><b>${k.name}</b><span class="muted small">${k.desc}</span></div>`).join("")}</div>
      ${sections}
      ${harfCourse() ? `<p class="muted" style="margin-top:1rem">Osmanlıca harfleri tanıma, kelime okuma ve iz sürme için <a href="#/harfler">harf atölyesi</a>.</p>` : ""}`;
  }

  // Kavram kartı ekleri: ders notlarından örnek kullanım ve kavramın geçtiği sınav sorusu.
  // Çıkmış vize arşivinden (past_exams.js) eşleşen soru öncelikli; yoksa final quiz bankası.
  // Kavramın bütün kelimeleri aranır; kısa olanlar ("a Ünlüsü") tam eşleşmeli, bağlaçlar atlanır.
  const conceptKeys = (it) => fold(it.label).split(" ").filter((w) => w && !["ve", "ile", "veya"].includes(w));
  const hasKeys = (text, keys) => {
    const toks = fold(text).split(" ");
    return keys.every((k) => toks.some((t) => t === k || (k.length >= 4 && t.startsWith(k))));
  };
  const noteSentences = {};
  function chapterSentences(c, n) {
    const id = c.slug + ":" + n;
    if (noteSentences[id]) return noteSentences[id];
    const ch = c.chapters[n - 1] || {};
    // PDF satır kırılımlarını birleştir; madde işaretli satırlar kendi başına cümle sayılır, başlıklar atılır.
    const blocks = [];
    let para = [];
    const flush = () => { if (para.length) blocks.push(para.join(" ")); para = []; };
    for (const line of String(ch.notes || "").replace(/­\n?/g, "").replace(/⟦k⟧/g, "").split("\n")) {
      const l = line.trim();
      if (!l || /^#/.test(l) || /^\*[^*].*\*$/.test(l)) { flush(); continue; }
      if (/^([-*•]|\d+[.)])\s+/.test(l)) { flush(); blocks.push(l.replace(/^([-*•]|\d+[.)])\s+/, "")); continue; }
      para.push(l);
    }
    flush();
    // Notlarda geçmeyen kavramlar için bölüm panelindeki metinler (öne çıkanlar, zaman çizelgesi, karşılaştırma).
    const panel = (((INTERACTIVE()[c.slug] || {}).chapters) || {})[n] || {};
    const walk = (v) => {
      if (typeof v === "string") { if (v.length >= 30) blocks.push(v); return; }
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (v && typeof v === "object") {
        const head = v.name || v.t || v.label || v.title;
        const body = v.desc || v.d || v.def;
        if (typeof head === "string" && typeof body === "string") { blocks.push(`${head}: ${body}`); return; }
        Object.values(v).forEach(walk);
      }
    };
    for (const [k, v] of Object.entries(panel)) if (!["concepts", "quiz", "labels", "title"].includes(k)) walk(v);
    const tidy = (x) => x.replace(/\*\*|__|`/g, "").replace(/\[\d+(?:[,\-–]\s*\d+)*\]/g, "").replace(/\s+/g, " ").trim();
    return (noteSentences[id] = blocks.flatMap((b) => tidy(b).split(/(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ"“(])/)).map((x) => x.trim()).filter((x) => x.length >= 30 && x.length <= 300));
  }
  const conceptMemo = new Map();
  function conceptExtras(c, it) {
    const id = c.slug + ":" + it.unit + ":" + it.label;
    if (conceptMemo.has(id)) return conceptMemo.get(id);
    const keys = conceptKeys(it);
    const out = { example: "", q: null };
    if (keys.length) {
      const defF = fold(it.def);
      const units = it.unit ? [it.unit] : c.chapters.map((_, i) => i + 1);
      const cand = [];
      for (const n of units) for (const sen of chapterSentences(c, n)) {
        if (!hasKeys(sen, keys) || fold(sen) === defF) continue;
        cand.push({ sen, score: (/[>:]|örne|mesela|gibi/i.test(sen) ? 3 : 0) - Math.abs(sen.length - 150) / 60 });
      }
      cand.sort((a, b) => b.score - a.score);
      if (cand[0]) out.example = cand[0].sen;
      // Sınav sorusu: kavram doğru cevapta geçiyorsa daha iyi; aynı ünite tercih edilir.
      let best = null;
      const consider = (q, stem, opts, label) => {
        const right = opts.filter((o) => o.isCorrect).map((o) => o.text || "").join(" ");
        if (!right) return;
        const inRight = hasKeys(right, keys), inStem = hasKeys(stem, keys);
        if (!inRight && !inStem) return;
        const sameUnit = it.unit && (q.unit === it.unit || (q.chapters || []).includes(it.unit));
        const score = (inRight ? 4 : 0) + (inStem ? 2 : 0) + (sameUnit ? 3 : 0) - stem.length / 400;
        if (!best || score > best.score) best = { score, stem, opts, label };
      };
      for (const ex of PAST()[c.slug] || []) (ex.questions || []).forEach((q) => {
        if (q.stem && Array.isArray(q.options)) consider(q, q.stem, q.options, `${ex.year || ex.exam_id} ${termName(ex.term)} vizesi${ex.group && ex.group !== "A" ? ` (${ex.group} grubu)` : ""}, ${q.n}. soru`);
      });
      const lettered = (opts) => opts.map((o, j) => Object.assign({ key: "ABCDE"[j] }, o));
      if (!best) for (const [u, uq] of Object.entries(unitQuizMap(c.slug))) (uq.questions || []).forEach((q, i) => {
        if (q.question && Array.isArray(q.answerOptions)) consider({ unit: +u }, q.question, lettered(q.answerOptions), `Ünite ${u} quiz'i, ${i + 1}. soru (çıkmış vizelerden)`);
      });
      if (!best) (c.quiz || []).forEach((q, i) => {
        if (q.question && Array.isArray(q.answerOptions)) consider(q, q.question, lettered(q.answerOptions), `Final deneme sorusu, ${i + 1}. soru`);
      });
      if (!best) for (const [u, ch] of Object.entries(((INTERACTIVE()[c.slug] || {}).chapters) || {})) (ch.quiz || []).forEach((q, i) => {
        if (q.q && Array.isArray(q.options)) consider({ unit: +u }, q.q, lettered(q.options.map((t, j) => ({ text: t, isCorrect: j === q.answer }))), `${u}. bölüm pekiştirme testi, ${i + 1}. soru`);
      });
      out.q = best;
    }
    conceptMemo.set(id, out);
    return out;
  }
  function conceptExtrasHtml(c, it) {
    const x = conceptExtras(c, it);
    const parts = [];
    if (x.example) parts.push(`<p class="g-ex"><span class="g-k">Örnek kullanım</span>${txt(x.example)}</p>`);
    if (x.q) {
      const right = x.q.opts.find((o) => o.isCorrect);
      parts.push(`<div class="g-q"><span class="g-k">Sınavda · ${esc(x.q.label)}</span><p>${txt(x.q.stem)}</p>
        <ol class="g-opts">${x.q.opts.map((o) => `<li class="${o.isCorrect ? "ok" : ""}"><b>${esc(o.key || "")})</b> ${txt(o.text || "")}</li>`).join("")}</ol>
        <p class="g-ans">Cevap: <b>${esc(right.key || "")}) ${txt(right.text || "")}</b></p></div>`);
    }
    return parts.join("");
  }
  // Oyun sonu özeti: tanım her zaman görünür, örnek ve sınav sorusu açılır kutuda.
  function conceptRecapLi(c, it, cls) {
    const more = conceptExtrasHtml(c, it);
    return `<li${cls ? ` class="${cls}"` : ""}><b>${esc(it.label)}</b>: ${txt(it.def)}${more ? `<details class="g-more"><summary>Örnek ve sınav sorusu</summary>${more}</details>` : ""}</li>`;
  }
  const conceptCardHtml = (c, it) => `<b>${esc(it.label)}</b>: ${txt(it.def)}${conceptExtrasHtml(c, it)}`;

  function gameStripHtml(c, n) {
    if (gamePool(c, n).length < 3) return "";
    return `<div class="g-strip" data-noprint><span>Bu ünitenin kavramlarıyla oyna:</span>${Object.keys(GAME_KINDS).map((k) => `<a class="btn ghost sm-mini" href="#/oyunlar/${c.slug}/${n}/${k}">${GAME_KINDS[k].name}</a>`).join("")}<a class="btn ghost sm-mini" href="#/silinen?ders=${c.slug}&unite=${n}">Silinen Sayfa</a><a class="btn ghost sm-mini" href="#/anlat?ders=${c.slug}&unite=${n}">Nuri Hoca'ya Anlat</a>${c.kokler && c.kokler.kaliplar.some((k) => k.bolum === n) ? `<a class="btn ghost sm-mini" href="#/kok">Kök Ailesi</a>` : ""}</div>`;
  }

  function gameShell(c, u, kind, body) {
    const others = Object.keys(GAME_KINDS).filter((k) => k !== kind).map((k) => `<a href="#/oyunlar/${c.slug}/${u}/${k}">${GAME_KINDS[k].name}</a>`).join(" · ");
    return `<p class="crumbs"><a href="#/oyunlar?ders=${c.slug}">Oyunlar</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / ${u ? `Ünite ${u}` : "Karışık"}</p>
      <p class="eyebrow">${GAME_KINDS[kind].name} · ${u ? `Ünite ${u}` : "Tüm üniteler"}</p>
      <h1 class="g-title">${esc(gameUnitTitle(c, u))}</h1>
      <div id="game" class="game game-${kind}">${body}</div>
      <p class="muted small g-other" data-noprint>Aynı kavramlarla: ${others}${u ? ` · <a href="#/course/${c.slug}/chapter/${u}">Konu anlatımı</a>` : ""}</p>`;
  }

  function viewGame(c, u, kind) {
    if (!GAME_KINDS[kind]) return viewNotFound();
    if (gamePool(c, u).length < 3) return gameShell(c, u, kind, `<p class="muted">Bu ünitede oyun için yeterli kavram yok.</p>`);
    return gameShell(c, u, kind, `<p class="muted">Hazırlanıyor…</p>`);
  }
  function bindGame(c, u, kind) {
    const root = document.getElementById("game");
    if (!root || gamePool(c, u).length < 3) return;
    if (kind === "bulmaca") crosswordGame(root, c, u);
    else if (kind === "kelime") anagramGame(root, c, u);
    else if (kind === "av") wordSearchGame(root, c, u);
  }

  // Fiziksel klavye: o an açık oyuna harf/silme/enter iletir.
  let gameKeyHandler = null;
  document.addEventListener("keydown", (e) => {
    if (!gameKeyHandler || !document.body.contains(gameKeyHandler.root)) { gameKeyHandler = null; return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    let k = e.key;
    if (k === "Backspace" || k === "Delete") k = "⌫";
    else if (k === "Enter") k = "↵";
    else if (k.startsWith("Arrow")) { /* yön tuşu olduğu gibi */ }
    else if (k.length === 1) { k = TR_UP(k); if (!TR_LETTER.test(k)) return; }
    else return;
    if (gameKeyHandler.fn(k) !== false) e.preventDefault();
  });
  function keyboardHtml() {
    return `<div class="g-kbd" role="group" aria-label="Harf klavyesi">${KEY_ROWS.map((r, i) => `<div>${[...r].map((ch) => `<button type="button" data-k="${ch}">${ch}</button>`).join("")}${i === 2 ? `<button type="button" data-k="⌫" class="wide" aria-label="Sil">⌫</button>` : ""}</div>`).join("")}</div>`;
  }
  function gameWinHtml(stars, lines, again) {
    return `<section class="result pass g-win" role="status">
      <p class="eyebrow">Tamamlandı</p>
      <h2>${["Bitti", "İyi iş", "Çok iyi", "Kusursuz"][stars]} ${starsHtml(stars)}</h2>
      ${lines}
      <div class="btn-row"><button type="button" class="btn ghost on-dark" data-g-again>${again}</button><a class="btn ghost on-dark" href="#/oyunlar">Diğer oyunlar</a></div>
    </section>`;
  }
  const fmtTime = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)} dk ${String(s % 60).padStart(2, "0")} sn`; };

  // ---- çapraz bulmaca ----
  // Açgözlü yerleştirme: uzun kelimeden başla, her kelimeyi en çok kesişen geçerli yere koy;
  // birkaç farklı sırayla dene, en çok kelimeyi en küçük alana sığdıranı al.
  function buildCrossword(items, rnd, maxN) {
    items = items.filter((it) => it.ans.length <= maxN);
    if (!items.length) return null;
    let best = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const order = rShuffle(items.slice(), rnd).sort((a, b) => b.ans.length - a.ans.length);
      if (attempt) for (let s = 0; s < 2; s++) { const i = Math.floor(rnd() * order.length), j = Math.floor(rnd() * order.length); [order[i], order[j]] = [order[j], order[i]]; }
      const cells = new Map(); // "x,y" -> { ch, h, v }
      const placed = [];
      let minX = 0, maxX = 0, minY = 0, maxY = 0;
      const at = (x, y) => cells.get(x + "," + y);
      const fits = (w, x, y, dir) => {
        const dx = dir === "h" ? 1 : 0, dy = 1 - dx;
        if (at(x - dx, y - dy) || at(x + dx * w.length, y + dy * w.length)) return -1;
        let cross = 0;
        for (let i = 0; i < w.length; i++) {
          const cx = x + dx * i, cy = y + dy * i, cell = at(cx, cy);
          if (cell) {
            if (cell.ch !== w[i] || cell[dir]) return -1;
            cross++;
          } else if (at(cx + dy, cy + dx) || at(cx - dy, cy - dx)) return -1;
        }
        const nx0 = Math.min(minX, x), ny0 = Math.min(minY, y);
        const nx1 = Math.max(maxX, x + dx * (w.length - 1)), ny1 = Math.max(maxY, y + dy * (w.length - 1));
        if (nx1 - nx0 + 1 > maxN || ny1 - ny0 + 1 > maxN) return -1;
        return cross;
      };
      const put = (it, x, y, dir) => {
        const dx = dir === "h" ? 1 : 0, dy = 1 - dx;
        for (let i = 0; i < it.ans.length; i++) {
          const k = (x + dx * i) + "," + (y + dy * i);
          const cell = cells.get(k) || { ch: it.ans[i] };
          cell[dir] = true;
          cells.set(k, cell);
        }
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x + dx * (it.ans.length - 1)); maxY = Math.max(maxY, y + dy * (it.ans.length - 1));
        placed.push({ it, x, y, dir });
      };
      const tryPlace = (it) => {
        let cand = null;
        for (const p of placed) {
          const dir = p.dir === "h" ? "v" : "h";
          for (let i = 0; i < p.it.ans.length; i++) for (let j = 0; j < it.ans.length; j++) {
            if (p.it.ans[i] !== it.ans[j]) continue;
            const px = p.x + (p.dir === "h" ? i : 0), py = p.y + (p.dir === "v" ? i : 0);
            const x = px - (dir === "h" ? j : 0), y = py - (dir === "v" ? j : 0);
            const cross = fits(it.ans, x, y, dir);
            if (cross < 1) continue;
            const area = (Math.max(maxX, x + (dir === "h" ? it.ans.length - 1 : 0)) - Math.min(minX, x) + 1) * (Math.max(maxY, y + (dir === "v" ? it.ans.length - 1 : 0)) - Math.min(minY, y) + 1);
            const score = cross * 40 - area + rnd() * 6;
            if (!cand || score > cand.score) cand = { x, y, dir, score };
          }
        }
        if (cand) put(it, cand.x, cand.y, cand.dir);
        return !!cand;
      };
      if (order[0].ans.length > maxN) continue;
      put(order[0], 0, 0, rnd() < 0.5 ? "h" : "v");
      let rest = order.slice(1);
      for (let pass = 0; pass < 2 && rest.length; pass++) rest = rest.filter((it) => !tryPlace(it));
      const w = maxX - minX + 1, h = maxY - minY + 1;
      const score = placed.length * 1000 - w * h - Math.abs(w - h) * 3;
      if (!best || score > best.score) best = { score, w, h, placed: placed.map((p) => ({ it: p.it, x: p.x - minX, y: p.y - minY, dir: p.dir })) };
    }
    if (!best) return null;
    // Numaralar: okuma sırasıyla (üstten alta, soldan sağa) her kelimenin başlangıç karesine.
    const starts = new Map();
    best.placed.sort((a, b) => a.y - b.y || a.x - b.x);
    let num = 0;
    for (const p of best.placed) {
      const k = p.x + "," + p.y;
      if (!starts.has(k)) starts.set(k, ++num);
      p.num = starts.get(k);
    }
    return best;
  }

  function crosswordGame(root, c, u) {
    const key = gameKey(c, u, "bulmaca");
    const pool = gamePool(c, u);
    const maxWords = u ? 10 : 12;
    let saved = gameCur(key);
    const start = (seed) => {
      const rnd = seededRandom(key + ":" + seed);
      const items = rShuffle(pool.slice(), rnd).slice(0, maxWords + 4);
      const cw = buildCrossword(items, rnd, 13);
      // Sığmayan fazlalık kelimeler atılır; en fazla maxWords kelime kalsın.
      if (cw && cw.placed.length > maxWords) return buildCrossword(cw.placed.slice(0, maxWords).map((p) => p.it), rnd, 13);
      return cw;
    };
    let seed = saved ? saved.seed : 1;
    let cw = start(seed);
    if (!cw) { root.innerHTML = `<p class="muted">Bulmaca üretilemedi.</p>`; return; }
    const W = cw.w, H = cw.h;
    const grid = []; // [y][x] -> { ch, val, num, h: entry, v: entry, rev }
    for (let y = 0; y < H; y++) grid.push(Array.from({ length: W }, () => null));
    cw.placed.forEach((p, idx) => {
      for (let i = 0; i < p.it.ans.length; i++) {
        const x = p.x + (p.dir === "h" ? i : 0), y = p.y + (p.dir === "v" ? i : 0);
        const cell = grid[y][x] || (grid[y][x] = { ch: p.it.ans[i], val: "", rev: false });
        cell[p.dir] = idx;
        if (i === 0) cell.num = p.num;
      }
    });
    const vals = saved && saved.vals && saved.vals.length === W * H ? saved.vals : null;
    let hints = saved ? saved.hints || 0 : 0;
    let t0 = Date.now() - (saved ? saved.ms || 0 : 0);
    if (vals) grid.forEach((row, y) => row.forEach((cell, x) => { if (cell) { const v = vals[y * W + x]; cell.val = v === "." ? "" : v; cell.rev = !!(saved.rev && saved.rev[y * W + x] === "1"); } }));
    let sel = null; // { x, y, dir }
    let done = false;
    const entryCells = (idx) => { const p = cw.placed[idx]; return [...p.it.ans].map((_, i) => [p.x + (p.dir === "h" ? i : 0), p.y + (p.dir === "v" ? i : 0)]); };
    const entryOk = (idx) => entryCells(idx).every(([x, y]) => grid[y][x].val === grid[y][x].ch);
    const persist = () => {
      if (done) return;
      let v = "", r = "";
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const cell = grid[y][x]; v += cell ? cell.val || "." : "."; r += cell && cell.rev ? "1" : "0"; }
      gameCurSet(key, { seed, vals: v, rev: r, hints, ms: Date.now() - t0 });
    };
    const clueLi = (idx) => {
      const p = cw.placed[idx];
      return `<li data-e="${idx}"><b>${p.num}</b> <span>${txt(p.it.clue)}</span> <i class="muted">${lensLabel(p.it)}</i></li>`;
    };
    const across = cw.placed.map((p, i) => (p.dir === "h" ? i : -1)).filter((i) => i >= 0);
    const down = cw.placed.map((p, i) => (p.dir === "v" ? i : -1)).filter((i) => i >= 0);
    root.innerHTML = `
      <div class="g-bar"><span>${cw.placed.length} kelime · ${pool.length > cw.placed.length ? `${pool.length} kavramdan seçildi` : "ünitenin tüm kavramları"}</span><span class="g-time" aria-hidden="true"></span></div>
      <div class="cw-wrap">
        <div class="cw-grid" style="--cols:${W}" role="grid" aria-label="Bulmaca, ${W} sütun ${H} satır">${grid.map((row, y) => row.map((cell, x) => cell
          ? `<button type="button" class="cw-cell" data-x="${x}" data-y="${y}" aria-label="${cell.num ? cell.num + ". kare, " : ""}satır ${y + 1} sütun ${x + 1}">${cell.num ? `<sup>${cell.num}</sup>` : ""}<span></span></button>`
          : `<div class="cw-block" aria-hidden="true"></div>`).join("")).join("")}</div>
        <div class="cw-clues">
          ${across.length ? `<h3>Soldan sağa</h3><ol class="cw-list">${across.map(clueLi).join("")}</ol>` : ""}
          ${down.length ? `<h3>Yukarıdan aşağı</h3><ol class="cw-list">${down.map(clueLi).join("")}</ol>` : ""}
        </div>
      </div>
      <div class="g-dock" data-noprint>
        <p class="cw-cur" aria-live="polite">Bir kareye ya da tanıma dokun.</p>
        ${keyboardHtml()}
        <div class="g-actions"><button type="button" class="btn ghost" data-a="letter">Harf aç</button><button type="button" class="btn ghost" data-a="word">Kelimeyi aç</button><button type="button" class="btn ghost" data-a="check">Kontrol et</button><button type="button" class="btn ghost" data-a="new">Yeni bulmaca</button></div>
      </div>
      <div class="g-end"></div>`;
    const cellEl = (x, y) => root.querySelector(`.cw-cell[data-x="${x}"][data-y="${y}"]`);
    const paint = () => {
      const active = sel ? grid[sel.y][sel.x][sel.dir] : -1;
      const inActive = new Set(active >= 0 ? entryCells(active).map(([x, y]) => x + "," + y) : []);
      grid.forEach((row, y) => row.forEach((cell, x) => {
        if (!cell) return;
        const el = cellEl(x, y);
        el.querySelector("span").textContent = cell.val;
        el.classList.toggle("on", inActive.has(x + "," + y));
        el.classList.toggle("cur", !!sel && sel.x === x && sel.y === y);
        el.classList.toggle("rev", cell.rev);
        if (!cell.val) el.classList.remove("bad");
      }));
      root.querySelectorAll(".cw-list li").forEach((li) => {
        const idx = +li.dataset.e;
        li.classList.toggle("on", idx === active);
        li.classList.toggle("ok", entryOk(idx));
      });
      const cur = root.querySelector(".cw-cur");
      if (active >= 0) {
        const p = cw.placed[active];
        cur.innerHTML = `<b>${p.num} ${p.dir === "h" ? "Soldan sağa" : "Yukarıdan aşağı"}</b> ${txt(p.it.clue)} <i>${lensLabel(p.it)}</i>`;
      }
    };
    const select = (x, y, dir) => {
      const cell = grid[y] && grid[y][x];
      if (!cell) return;
      if (dir === undefined) dir = sel && sel.x === x && sel.y === y ? (sel.dir === "h" ? "v" : "h") : (sel && cell[sel.dir] !== undefined ? sel.dir : "h");
      if (cell[dir] === undefined) dir = dir === "h" ? "v" : "h";
      sel = { x, y, dir };
      paint();
    };
    const step = (d) => {
      if (!sel) return;
      const dx = sel.dir === "h" ? d : 0, dy = sel.dir === "v" ? d : 0;
      const n = grid[sel.y + dy] && grid[sel.y + dy][sel.x + dx];
      if (n && n[sel.dir] === grid[sel.y][sel.x][sel.dir]) { sel = { x: sel.x + dx, y: sel.y + dy, dir: sel.dir }; }
    };
    const checkWin = () => {
      if (!grid.every((row) => row.every((cell) => !cell || cell.val === cell.ch))) return;
      done = true;
      gameCurSet(key, null);
      const letters = grid.flat().filter(Boolean).length;
      const revealed = grid.flat().filter((cell) => cell && cell.rev).length;
      const stars = revealed === 0 && hints === 0 ? 3 : revealed <= letters * 0.2 ? 2 : 1;
      const ms = Date.now() - t0;
      gameFinish(key, stars, Math.round(100 * (1 - revealed / letters)));
      sel = null;
      paint();
      root.querySelector(".g-dock").hidden = true;
      root.querySelector(".g-end").innerHTML = gameWinHtml(stars,
        `<p>${cw.placed.length} kelimeyi ${fmtTime(ms)} içinde tamamladın${revealed ? `; ${revealed} harf açıldı` : ", hiç ipucu almadan"}.</p>
        <ul class="g-recap">${cw.placed.map((p) => conceptRecapLi(c, p.it)).join("")}</ul>`, "Yeni bulmaca");
      root.querySelector("[data-g-again]").onclick = () => { gameCurSet(key, { seed: seed + 1 }); route(); };
      root.querySelector(".g-end").scrollIntoView({ behavior: "smooth", block: "start" });
    };
    const type = (k) => {
      if (done) return false;
      if (k.startsWith("Arrow")) {
        if (!sel) { const p = cw.placed[0]; select(p.x, p.y, p.dir); return; }
        const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[k];
        let x = sel.x + d[0], y = sel.y + d[1];
        while (grid[y] && x >= 0 && x < W && !grid[y][x]) { x += d[0]; y += d[1]; }
        if (grid[y] && grid[y][x]) select(x, y, d[0] ? "h" : "v");
        return;
      }
      if (!sel) { const p = cw.placed[0]; select(p.x, p.y, p.dir); }
      const cell = grid[sel.y][sel.x];
      if (k === "⌫") {
        if (cell.val && !cell.rev) cell.val = "";
        else { step(-1); const pc = grid[sel.y][sel.x]; if (!pc.rev) pc.val = ""; }
      } else if (k === "↵") {
        const order = across.concat(down);
        const next = order[(order.indexOf(cell[sel.dir]) + 1) % order.length];
        const p = cw.placed[next];
        select(p.x, p.y, p.dir);
        return;
      } else {
        if (!cell.rev) cell.val = k;
        step(1);
      }
      paint();
      persist();
      checkWin();
    };
    gameKeyHandler = { root, fn: type };
    root.querySelector(".cw-grid").addEventListener("click", (e) => {
      const b = e.target.closest(".cw-cell");
      if (b) select(+b.dataset.x, +b.dataset.y);
    });
    root.querySelectorAll(".cw-list li").forEach((li) => li.addEventListener("click", () => {
      const p = cw.placed[+li.dataset.e];
      const firstEmpty = entryCells(+li.dataset.e).find(([x, y]) => !grid[y][x].val) || [p.x, p.y];
      select(firstEmpty[0], firstEmpty[1], p.dir);
      root.querySelector(".g-dock").scrollIntoView({ block: "nearest" });
    }));
    root.querySelector(".g-kbd").addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b) type(b.dataset.k); });
    root.querySelector(".g-actions").addEventListener("click", (e) => {
      const b = e.target.closest("[data-a]");
      if (!b || done) return;
      const a = b.dataset.a;
      if (a === "new") {
        if (!b.dataset.armed && grid.flat().some((cell) => cell && cell.val)) { b.dataset.armed = "1"; b.textContent = "Emin misin? Tekrar dokun"; setTimeout(() => { delete b.dataset.armed; b.textContent = "Yeni bulmaca"; }, 3000); return; }
        gameCurSet(key, { seed: seed + 1 });
        route();
        return;
      }
      if (a === "check") {
        let bad = 0;
        grid.forEach((row, y) => row.forEach((cell, x) => { if (cell && cell.val && cell.val !== cell.ch) { bad++; cellEl(x, y).classList.add("bad"); } }));
        hints++;
        persist();
        showToast(bad ? `${bad} harf yanlış, kırmızıyla işaretlendi.` : "Şu ana kadar yazdıkların doğru.");
        return;
      }
      if (!sel) { showToast("Önce bir kare seç."); return; }
      const cells = a === "letter" ? [[sel.x, sel.y]] : entryCells(grid[sel.y][sel.x][sel.dir]);
      cells.forEach(([x, y]) => { const cell = grid[y][x]; if (cell.val !== cell.ch) { cell.val = cell.ch; cell.rev = true; } });
      if (a === "letter") step(1);
      paint();
      persist();
      checkWin();
    });
    const tick = root.querySelector(".g-time");
    const timer = setInterval(() => {
      if (!document.body.contains(root) || done) { clearInterval(timer); return; }
      tick.textContent = fmtTime(Date.now() - t0);
    }, 1000);
    paint();
  }

  // ---- harflerden kavram (kelime türetme) ----
  function anagramGame(root, c, u) {
    const key = gameKey(c, u, "kelime");
    const rnd = seededRandom(key + ":" + Date.now());
    const items = rShuffle(gamePool(c, u, 16), rnd).slice(0, u ? 10 : 12);
    let i = 0, score = 0, solved = 0, helped = 0;
    const results = [];
    let tiles, slots, locked, hintsHere;
    const t0 = Date.now();
    const setup = () => {
      const it = items[i];
      let letters;
      do { letters = rShuffle([...it.ans], rnd); } while (letters.join("") === it.ans && new Set(it.ans).size > 1);
      tiles = letters.map((ch) => ({ ch, used: false }));
      slots = Array(it.ans.length).fill(-1);
      locked = Array(it.ans.length).fill(false);
      hintsHere = 0;
      render();
    };
    const slotGroups = (it) => {
      let k = 0;
      return it.lens.map((n) => `<div class="an-word">${Array.from({ length: n }, () => { const j = k++; return `<button type="button" class="an-slot" data-s="${j}"></button>`; }).join("")}</div>`).join("");
    };
    const render = () => {
      const it = items[i];
      root.innerHTML = `
        <div class="g-bar"><span>Kavram ${i + 1}/${items.length}</span><span>Puan <b>${score}</b></span></div>
        <div class="an-card">
          <p class="an-clue">${txt(it.clue)}</p>
          <p class="muted small">${it.lens.length > 1 ? `${it.lens.length} kelime ${lensLabel(it)}` : `${it.ans.length} harf`}</p>
          <div class="an-slots" aria-label="Cevap">${slotGroups(it)}</div>
          <div class="an-tiles">${tiles.map((t, j) => `<button type="button" class="an-tile" data-t="${j}">${t.ch}</button>`).join("")}</div>
          <p class="an-msg" role="status"></p>
        </div>
        <div class="g-actions"><button type="button" class="btn ghost" data-a="hint">İpucu</button><button type="button" class="btn ghost" data-a="clear">Temizle</button><button type="button" class="btn ghost" data-a="skip">Cevabı göster</button></div>`;
      paint();
      root.querySelector(".an-tiles").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) pick(+b.dataset.t); });
      root.querySelector(".an-slots").addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (b) unpick(+b.dataset.s); });
      root.querySelector(".g-actions").addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b) act(b.dataset.a); });
    };
    const paint = () => {
      root.querySelectorAll(".an-slot").forEach((el, j) => { el.textContent = slots[j] >= 0 ? tiles[slots[j]].ch : ""; el.classList.toggle("lock", locked[j]); });
      root.querySelectorAll(".an-tile").forEach((el, j) => { el.disabled = tiles[j].used; });
    };
    let busy = false;
    const pick = (tj) => {
      if (busy || tiles[tj].used) return;
      const j = slots.indexOf(-1);
      if (j < 0) return;
      slots[j] = tj; tiles[tj].used = true;
      paint();
      if (slots.indexOf(-1) < 0) check();
    };
    const unpick = (j) => {
      if (busy || slots[j] < 0 || locked[j]) return;
      tiles[slots[j]].used = false; slots[j] = -1;
      root.querySelector(".an-msg").textContent = "";
      paint();
    };
    const word = () => slots.map((t) => (t >= 0 ? tiles[t].ch : "")).join("");
    const advance = (ok, shown) => {
      const it = items[i];
      results.push({ it, ok, shown });
      busy = true;
      const msg = root.querySelector(".an-msg");
      msg.innerHTML = (ok ? `<b class="ok-t">Doğru!</b> ` : "Cevap: ") + `<div class="g-card">${conceptCardHtml(c, it)}</div>`;
      root.querySelector(".an-slots").classList.add(ok ? "win" : "shown");
      const next = document.createElement("button");
      next.type = "button"; next.className = "btn"; next.textContent = i + 1 < items.length ? "Sonraki kavram" : "Sonucu gör";
      next.onclick = () => { busy = false; i++; if (i < items.length) setup(); else finish(); };
      root.querySelector(".g-actions").replaceChildren(next);
      next.focus({ preventScroll: true });
    };
    const check = () => {
      const it = items[i];
      if (word() === it.ans) {
        const pts = Math.max(2, 10 + Math.min(it.ans.length, 10) - hintsHere * 4);
        score += pts; solved++;
        if (hintsHere) helped++;
        advance(true, false);
      } else {
        const s = root.querySelector(".an-slots");
        s.classList.remove("shake"); void s.offsetWidth; s.classList.add("shake");
        root.querySelector(".an-msg").textContent = "Olmadı. Harflere dokunarak geri al ya da Temizle'ye bas.";
      }
    };
    const act = (a) => {
      if (busy) return;
      const it = items[i];
      if (a === "clear") { slots.forEach((t, j) => { if (t >= 0 && !locked[j]) { tiles[t].used = false; slots[j] = -1; } }); root.querySelector(".an-msg").textContent = ""; paint(); }
      else if (a === "skip") { slots = [...it.ans].map(() => -1); advance(false, true); root.querySelectorAll(".an-slot").forEach((el, j) => { el.textContent = it.ans[j]; }); }
      else if (a === "hint") {
        const j = slots.findIndex((t, k) => t < 0 || tiles[t].ch !== it.ans[k]);
        if (j < 0) return;
        // j. kareden sonrasını boşalt, doğru harfi kilitli olarak koy.
        slots.forEach((t, k) => { if (k >= j && t >= 0 && !locked[k]) { tiles[t].used = false; slots[k] = -1; } });
        const tj = tiles.findIndex((t) => !t.used && t.ch === it.ans[j]);
        slots[j] = tj; tiles[tj].used = true; locked[j] = true;
        hintsHere++;
        paint();
        if (slots.indexOf(-1) < 0) check();
      }
    };
    const finish = () => {
      gameKeyHandler = null;
      const stars = solved === items.length && !helped ? 3 : solved >= items.length * 0.7 ? 2 : solved ? 1 : 0;
      gameFinish(key, stars, score);
      root.innerHTML = gameWinHtml(stars,
        `<p>${items.length} kavramdan <b>${solved}</b> tanesini buldun${helped ? ` (${helped} tanesinde ipucu aldın)` : ""}. Puan: <b>${score}</b> · ${fmtTime(Date.now() - t0)}</p>
        <ul class="g-recap">${results.map((r) => conceptRecapLi(c, r.it, r.ok ? "ok" : "miss")).join("")}</ul>`, "Yeniden oyna");
      root.querySelector("[data-g-again]").onclick = () => route();
    };
    gameKeyHandler = {
      root,
      fn: (k) => {
        if (k === "↵") { const n = root.querySelector(".g-actions .btn:not(.ghost)"); if (n) n.click(); return; }
        if (busy) return false;
        if (k === "⌫") { for (let j = slots.length - 1; j >= 0; j--) if (slots[j] >= 0 && !locked[j]) { unpick(j); break; } return; }
        if (k.length !== 1) return false;
        const tj = tiles.findIndex((t) => !t.used && t.ch === k);
        if (tj >= 0) pick(tj);
      },
    };
    setup();
  }

  // ---- kelime avı ----
  function wordSearchGame(root, c, u) {
    const key = gameKey(c, u, "av");
    const rnd = seededRandom(key + ":" + Date.now());
    const pool = rShuffle(gamePool(c, u, 11), rnd);
    const N = Math.max(8, Math.min(11, Math.max(...pool.slice(0, 8).map((it) => it.ans.length))));
    const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
    const grid = Array.from({ length: N }, () => Array(N).fill(""));
    const words = [];
    for (const it of pool) {
      if (words.length >= (u ? 8 : 10)) break;
      for (let tries = 0; tries < 300; tries++) {
        const [dx, dy] = DIRS[Math.floor(rnd() * DIRS.length)];
        const L = it.ans.length;
        const x = Math.floor(rnd() * N), y = Math.floor(rnd() * N);
        const ex = x + dx * (L - 1), ey = y + dy * (L - 1);
        if (ex < 0 || ex >= N || ey < 0 || ey >= N) continue;
        let ok = true;
        for (let i = 0; i < L && ok; i++) { const g = grid[y + dy * i][x + dx * i]; if (g && g !== it.ans[i]) ok = false; }
        if (!ok) continue;
        for (let i = 0; i < L; i++) grid[y + dy * i][x + dx * i] = it.ans[i];
        words.push({ it, x, y, dx, dy, found: false });
        break;
      }
    }
    const filler = "AAEEİİIRRNNLLKKMMDDYYTTSSUUOBBŞZGÇHĞVCÜÖPF";
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!grid[y][x]) grid[y][x] = filler[Math.floor(rnd() * filler.length)];
    const owner = {}; // "x,y" -> [renk sınıfı]
    let hints = 0, foundN = 0, start = null, dragging = false, path = [];
    const t0 = Date.now();
    root.innerHTML = `
      <div class="g-bar"><span><b class="ws-n">0</b>/${words.length} kavram bulundu</span><span class="g-time" aria-hidden="true"></span></div>
      <p class="muted small">Kelimenin ilk harfine, sonra son harfine dokun (ya da parmağını sürükle). Kelimeler soldan sağa, yukarıdan aşağı ya da çapraz gizlendi.</p>
      <div class="ws-grid" style="--cols:${N}">${grid.map((row, y) => row.map((ch, x) => `<span class="ws-cell" data-x="${x}" data-y="${y}">${ch}</span>`).join("")).join("")}</div>
      <ul class="ws-words">${words.map((w, j) => `<li data-w="${j}"><button type="button">${w.it.hit ? esc(w.it.label).replace(esc(w.it.hit), `<u>${esc(w.it.hit)}</u>`) : esc(w.it.label)}</button></li>`).join("")}</ul>
      <p class="ws-def muted small" role="status">Bulduğun kavrama dokunursan tanımı burada görünür.</p>
      <div class="g-actions"><button type="button" class="btn ghost" data-a="hint">İpucu</button><button type="button" class="btn ghost" data-a="new">Yeni tablo</button></div>
      <div class="g-end"></div>`;
    const gridEl = root.querySelector(".ws-grid");
    const cellAt = (x, y) => gridEl.querySelector(`[data-x="${x}"][data-y="${y}"]`);
    const line = (a, b) => {
      const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
      const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      if ((dx && dy && Math.abs(b.x - a.x) !== Math.abs(b.y - a.y)) || n === 0) return n === 0 ? [a] : null;
      return Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + dx * i, y: a.y + dy * i }));
    };
    const mark = (cells, cls) => { gridEl.querySelectorAll(".ws-cell.sel").forEach((el) => el.classList.remove("sel")); (cells || []).forEach((p) => cellAt(p.x, p.y).classList.add(cls)); };
    const tryWord = (cells) => {
      if (!cells || cells.length < 3) return false;
      const s = cells.map((p) => grid[p.y][p.x]).join("");
      const rev = [...s].reverse().join("");
      const j = words.findIndex((w) => !w.found && (w.it.ans === s || w.it.ans === rev) && (() => {
        // Aynı harfler başka yerde de dizilebilir; yalnızca gizlenen yer sayılır.
        const a = { x: w.x, y: w.y }, b = { x: w.x + w.dx * (w.it.ans.length - 1), y: w.y + w.dy * (w.it.ans.length - 1) };
        const f = cells[0], l = cells[cells.length - 1];
        return (f.x === a.x && f.y === a.y && l.x === b.x && l.y === b.y) || (f.x === b.x && f.y === b.y && l.x === a.x && l.y === a.y);
      })());
      if (j < 0) return false;
      const w = words[j];
      w.found = true; foundN++;
      cells.forEach((p) => { cellAt(p.x, p.y).classList.add("found", "f" + (j % 6)); });
      const li = root.querySelector(`.ws-words [data-w="${j}"]`);
      li.classList.add("ok", "f" + (j % 6));
      root.querySelector(".ws-n").textContent = foundN;
      root.querySelector(".ws-def").innerHTML = conceptCardHtml(c, w.it);
      if (foundN === words.length) win();
      return true;
    };
    const finishSel = (end) => {
      const cells = line(start, end);
      mark(null);
      if (!tryWord(cells) && cells && cells.length > 1) {
        gridEl.classList.remove("shake"); void gridEl.offsetWidth; gridEl.classList.add("shake");
      }
      start = null;
    };
    const cellFromEvent = (e) => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const cell = el && el.closest && el.closest(".ws-cell");
      return cell && gridEl.contains(cell) ? { x: +cell.dataset.x, y: +cell.dataset.y } : null;
    };
    let downAt = null;
    gridEl.addEventListener("pointerdown", (e) => {
      const p = cellFromEvent(e);
      if (!p || foundN === words.length) return;
      e.preventDefault();
      if (start && (start.x !== p.x || start.y !== p.y)) { finishSel(p); return; } // dokun-dokun seçimi
      start = p; downAt = p; dragging = true; path = [p];
      mark([p], "sel");
      try { gridEl.setPointerCapture(e.pointerId); } catch (err) { /* yok */ }
    });
    gridEl.addEventListener("pointermove", (e) => {
      if (!dragging || !start) return;
      const p = cellFromEvent(e);
      if (!p) return;
      path = line(start, p) || path;
      mark(path, "sel");
    });
    gridEl.addEventListener("pointerup", (e) => {
      if (!dragging) return;
      dragging = false;
      const p = cellFromEvent(e);
      if (p && downAt && (p.x !== downAt.x || p.y !== downAt.y)) finishSel(p); // sürükleme bitti
      // aynı karede bırakıldıysa: ilk harf seçili kalır, ikinci dokunuşu bekler
    });
    gridEl.addEventListener("pointercancel", () => { dragging = false; });
    root.querySelector(".ws-words").addEventListener("click", (e) => {
      const li = e.target.closest("[data-w]");
      if (!li) return;
      const w = words[+li.dataset.w];
      root.querySelector(".ws-def").innerHTML = w.found ? conceptCardHtml(c, w.it) : `<b>${esc(w.it.label)}</b> henüz bulunmadı. İpucu: ${txt(w.it.clue)}`;
    });
    root.querySelector(".g-actions").addEventListener("click", (e) => {
      const b = e.target.closest("[data-a]");
      if (!b) return;
      if (b.dataset.a === "new") { route(); return; }
      const w = words.find((x) => !x.found);
      if (!w) return;
      hints++;
      const el = cellAt(w.x, w.y);
      el.classList.remove("blink"); void el.offsetWidth; el.classList.add("blink");
      root.querySelector(".ws-def").innerHTML = `<b>${esc(w.it.label)}</b> yanıp sönen harften başlıyor.`;
    });
    const tick = root.querySelector(".g-time");
    const timer = setInterval(() => {
      if (!document.body.contains(root) || foundN === words.length) { clearInterval(timer); return; }
      tick.textContent = fmtTime(Date.now() - t0);
    }, 1000);
    function win() {
      const ms = Date.now() - t0;
      const stars = hints === 0 ? 3 : hints <= 2 ? 2 : 1;
      gameFinish(key, stars, Math.max(0, 100 - hints * 10));
      root.querySelector(".g-actions").hidden = true;
      root.querySelector(".g-end").innerHTML = gameWinHtml(stars,
        `<p>${words.length} kavramın hepsini ${fmtTime(ms)} içinde buldun${hints ? `; ${hints} ipucu aldın` : ""}.</p>
        <ul class="g-recap">${words.map((w) => conceptRecapLi(c, w.it)).join("")}</ul>`, "Yeni tablo");
      root.querySelector("[data-g-again]").onclick = () => route();
    }
  }

  // ---- #/ters: ters sınav -----------------------------------------------------------------------
  // Doğru cevap verilir, dört soru kökünden hangisine ait olduğu bulunur. Yalnız tek eşleşmesi savunulabilen sorular
  // girer: olumsuz kökler ("değildir", "yanlıştır"), öncüllü ve görselli sorular, konu söylemeyen cevaplar elenir.
  // Çeldirici kök, cevabı kendi yanlış şıklarında taşıyorsa kesin yanlıştır ve önce o seçilir; birden çok doğrusu
  // olabilen kök ("…biridir", "hangi cümlede…", "…örnektir") ancak bu kanıtla çeldirici olur. Farklı bir beceri olduğu için soru kartlarını değiştirmez.
  const REV_N = 10, REV_OPTS = 4;
  const REV_SKIP = /degil|yanlis|haric|disinda|yoktur|dogru|yukarida|oncul|[a-z]{2,}m[ae]z|m[ae]mis/;
  const REV_LOOSE = /\bbiri(dir|sidir|ni|nde)?\b|hangi(si|leri)nde\b|ornek|cumle|sozcuk/;
  const revCache = {};
  function revPool(slug) {
    const bank = questionBank();
    const c = revCache[slug];
    if (c && c.bank === bank) return c.list;
    const seen = new Set(), list = [];
    for (const [id, x] of bank) {
      if (x.slug !== slug || x.q.type !== "multiple_choice" || id.startsWith("z")) continue;
      const stem = String(x.q.question || x.q.stem || "").replace(/\s+/g, " ").trim();
      const s = norm(stem), ansText = correctText(x.q).trim(), ans = norm(ansText);
      if (stem.length < 40 || stem.length > 220 || REV_SKIP.test(s) || /\bI{1,3}\b|\bIV\b|!\[/.test(stem)) continue;
      if (x.q.image || (x.q.stemParts || []).some((p) => p && (p.image || p.src)) || /<img/i.test(stemHtml(x.q))) continue;
      if (vagueAnswer(ans) || s.includes(ans) || seen.has(s.slice(0, 90))) continue;
      seen.add(s.slice(0, 90));
      list.push({ id, unit: x.unit, stem, ansText, ans, href: x.href, q: x.q, loose: REV_LOOSE.test(s),
        wrong: new Set((x.q.answerOptions || []).filter((o) => !o.isCorrect).map((o) => norm(o.text))) });
    }
    revCache[slug] = { bank, list };
    return list;
  }
  const revAlike = (a, b) => a === b || a.includes(b) || b.includes(a) || (a.split(" ")[0].length > 4 && a.split(" ")[0] === b.split(" ")[0]);
  function revOptions(list, t) {
    const ok = list.filter((x) => x.id !== t.id && !revAlike(x.ans, t.ans) && (!x.loose || x.wrong.has(t.ans)));
    // Aynı ünite ve benzer uzunlukta cevap (kavram-kavram, cümle-cümle) ayırt etmeyi zorlaştırır.
    const long = (a) => a.split(" ").length > 4;
    const rank = (x) => (x.wrong.has(t.ans) ? 4 : 0) + (x.unit === t.unit ? 2 : 0) + (long(x.ans) === long(t.ans) ? 1 : 0);
    const used = new Set(), out = [];
    for (const x of shuffle(ok).sort((a, b) => rank(b) - rank(a))) {
      if (used.has(x.ans)) continue;
      used.add(x.ans);
      out.push(x);
      if (out.length === REV_OPTS - 1) break;
    }
    return out.length === REV_OPTS - 1 ? shuffle([t].concat(out)) : null;
  }
  function countGame() {
    const key = dayKey(Date.now()), wasActive = isActive(key), day = dayRec(key);
    day.game = (day.game || 0) + 1;
    saveStudy();
    afterActivity(wasActive, key);
  }
  const revCourses = () => COURSES.filter((c) => revPool(c.slug).length >= REV_N);
  function viewReverse(query) {
    const list = revCourses();
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Ters Sınav</p><p class="eyebrow">Ters köşe</p><h1>Ters Sınav</h1>`;
    if (!list.length) return `${head}<p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    const c = list.find((x) => x.slug === query.ders) || list[0];
    return `${head}
      <p class="lead muted">Cevap ortada, soru kayıp. ${REV_N} turda, verilen cevabın dört sorudan hangisine ait olduğunu bul. Yanılırsan seçtiğin sorunun gerçek cevabını da görürsün.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/ters?ders=${x.slug}`, x.slug === c.slug, esc(x.subject))).join("")}</div>
      <div id="rev-root" data-course="${esc(c.slug)}"></div>`;
  }
  function bindReverse() {
    const root = document.getElementById("rev-root");
    if (root) runReverse(root);
  }
  function runReverse(root) {
    const list = revPool(root.dataset.course);
    const rounds = [];
    for (const t of shuffle(list.slice())) {
      const opts = revOptions(list, t);
      if (opts) rounds.push({ t, opts });
      if (rounds.length === REV_N) break;
    }
    const missed = [];
    let i = 0, ok = 0;
    const ask = () => {
      if (i >= rounds.length) return finish();
      const { t, opts } = rounds[i];
      root.innerHTML = `<div class="hud session-hud"><div class="hud-item"><span class="hud-k">Tur</span><span class="hud-v">${i + 1}/${rounds.length}</span></div>
          <div class="hud-item"><span class="hud-k">Doğru</span><span class="hud-v">${ok}</span></div>
          <div class="hud-bar" aria-hidden="true"><i style="width:${(i / rounds.length) * 100}%"></i></div></div>
        <div class="q rev-card"><p class="rev-k">Cevap</p><p class="rev-ans">${txt(t.ansText)}</p>
          <p class="rev-k" id="rev-ask">Bu cevap hangi sorunun?</p>
          <div class="rev-opts" role="group" aria-labelledby="rev-ask">${opts.map((x, j) => `<button class="rev-opt" type="button" data-j="${j}"><b>${j + 1}</b><span>${txt(x.stem)}</span></button>`).join("")}</div>
          <p class="hf-fb" role="status"></p>
          <div class="btn-row" hidden data-rev-row><button class="btn" type="button" data-rev-next>${i + 1 < rounds.length ? "Sonraki" : "Sonucu gör"}</button><a class="btn ghost" href="${esc(t.href)}">Çözüme bak</a></div></div>`;
      typeset(root);
      const btns = [...root.querySelectorAll(".rev-opt")];
      btns.forEach((b) => (b.onclick = () => {
        const x = opts[+b.dataset.j], good = x === t;
        btns.forEach((y) => { y.disabled = true; if (opts[+y.dataset.j] === t) y.classList.add("correct"); });
        if (good) ok++;
        else { b.classList.add("wrong"); missed.push({ t, x }); }
        root.querySelector(".hf-fb").innerHTML = good ? "<b>Doğru.</b>" : `<b>Bu değil.</b> Seçtiğin sorunun cevabı: <b>${txt(x.ansText)}</b>`;
        root.querySelector("[data-rev-row]").hidden = false;
        root.querySelector("[data-rev-next]").onclick = () => { i++; ask(); };
        root.querySelector("[data-rev-next]").focus();
      }));
    };
    const finish = () => {
      countGame();
      root.innerHTML = `<div class="result ${ok / rounds.length >= 0.6 ? "pass" : "fail"} game-result"><p class="eyebrow">Ters Sınav bitti</p><h2>${ok}/${rounds.length} doğru</h2>
          <div class="btn-row"><button class="btn ghost on-dark" type="button" data-rev-again>Yeni tur</button><a class="btn ghost on-dark" href="#/sinavlar">Sınavlar</a></div></div>
        ${missed.length ? `<h2>Karıştırdıkların</h2><ul class="rev-missed">${missed.map(({ t, x }) => `<li><p><b>${txt(t.ansText)}</b>: <a href="${esc(t.href)}">${txt(t.stem)}</a></p><p class="muted"><b>${txt(x.ansText)}</b>: <a href="${esc(x.href)}">${txt(x.stem)}</a></p></li>`).join("")}</ul>` : ""}`;
      typeset(root);
      root.querySelector("[data-rev-again]").onclick = () => runReverse(root);
    };
    ask();
  }

  // ---- #/otopsi: şık otopsisi ---------------------------------------------------------------------
  // Soru çözülür, sonra şıklar aynı kalır ve soru değişir: her yanlış şıkkın doğru cevap olduğu çıkmış soru sorulur.
  // Bağlanan soru ya tek cevaplıdır ya da kalan şıkları kendi yanlış şıklarında taşır; böylece ikinci doğru şık olmaz.
  const AUT_N = 5, AUT_MIN = 2;
  function autopsyPool(slug) {
    const pool = revPool(slug), by = new Map(), out = [];
    for (const x of pool) { if (!by.has(x.ans)) by.set(x.ans, []); by.get(x.ans).push(x); }
    for (const t of pool) {
      const opts = t.q.answerOptions.map((o) => norm(o.text));
      if (opts.some((k) => !k) || new Set(opts).size !== opts.length) continue;
      const links = [];
      opts.forEach((k, j) => {
        if (k === t.ans) return;
        const rest = opts.filter((z) => z !== k);
        if (rest.some((z) => z.includes(k) || k.includes(z))) return;
        const c = (by.get(k) || []).filter((x) => !x.loose || rest.every((z) => x.wrong.has(z)));
        if (c.length) links.push({ j, c });
      });
      if (links.length >= AUT_MIN) out.push({ t, links });
    }
    return out;
  }
  function gamePage(key, query, list, name, eyebrow, lead) {
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / ${name}</p><p class="eyebrow">${eyebrow}</p><h1>${name}</h1>`;
    if (!list.length) return `${head}<p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    const c = list.find((x) => x.slug === query.ders) || list[0];
    return `${head}<p class="lead muted">${lead}</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/${key}?ders=${x.slug}`, x.slug === c.slug, esc(x.subject))).join("")}</div>
      <div id="${key}-root" data-course="${esc(c.slug)}"></div>`;
  }
  // Ortak tur: steps = [{ kicker, stem, href, opts: [html], right, note(j) , done(ok) }]
  function runSteps(root, steps, o) {
    const say = o.plain ? txtPlain : txt; // plain: aynı yazım birden çok okunuyorsa dokununca seslendirilmez
    const missed = [];
    let i = 0, ok = 0;
    const ask = () => {
      if (i >= steps.length) return finish();
      const s = steps[i];
      root.innerHTML = `<div class="hud session-hud"><div class="hud-item"><span class="hud-k">Adım</span><span class="hud-v">${i + 1}/${steps.length}</span></div>
          <div class="hud-item"><span class="hud-k">Doğru</span><span class="hud-v">${ok}</span></div>
          <div class="hud-bar" aria-hidden="true"><i style="width:${(i / steps.length) * 100}%"></i></div></div>
        <div class="q rev-card"><p class="rev-k">${s.kicker}</p><p class="rev-ans rev-stem" id="step-ask">${say(s.stem)}</p>
          <div class="rev-opts${s.opts.length === 2 ? " duel" : ""}" role="group" aria-labelledby="step-ask">${s.opts.map((h, j) => `<button class="rev-opt" type="button" data-j="${j}"><b>${s.opts.length === 2 ? j + 1 : LETTERS[j]}</b><span>${say(h)}</span></button>`).join("")}</div>
          <p class="hf-fb" role="status"></p>
          <div class="btn-row" hidden data-rev-row><button class="btn" type="button" data-rev-next>${i + 1 < steps.length ? "Sonraki" : "Sonucu gör"}</button><a class="btn ghost" href="${esc(s.href)}">Çözüme bak</a></div></div>`;
      typeset(root);
      const btns = [...root.querySelectorAll(".rev-opt")];
      btns.forEach((b) => (b.onclick = () => {
        const j = +b.dataset.j, good = j === s.right;
        btns.forEach((y) => { y.disabled = true; if (+y.dataset.j === s.right) y.classList.add("correct"); });
        if (good) ok++;
        else { b.classList.add("wrong"); missed.push({ s, j }); }
        if (s.done) s.done(good);
        root.querySelector(".hf-fb").innerHTML = good ? "<b>Doğru.</b>" : `<b>Bu değil.</b> Doğrusu: <b>${say(s.opts[s.right])}</b>`;
        root.querySelector("[data-rev-row]").hidden = false;
        root.querySelector("[data-rev-next]").onclick = () => { i++; ask(); };
        root.querySelector("[data-rev-next]").focus();
      }));
    };
    const finish = () => {
      countGame();
      root.innerHTML = `<div class="result ${ok / steps.length >= 0.6 ? "pass" : "fail"} game-result"><p class="eyebrow">${o.name} bitti</p><h2>${ok}/${steps.length} doğru</h2>
          <div class="btn-row"><button class="btn ghost on-dark" type="button" data-rev-again>Yeni tur</button><a class="btn ghost on-dark" href="#/sinavlar">Sınavlar</a></div></div>
        ${missed.length ? `<h2>Karıştırdıkların</h2><ul class="rev-missed">${missed.map(({ s, j }) => `<li><p><a href="${esc(s.href)}">${say(s.stem)}</a></p><p><b>${say(s.opts[s.right])}</b> <span class="muted">(sen: ${say(s.opts[j])})</span></p></li>`).join("")}</ul>` : ""}`;
      typeset(root);
      root.querySelector("[data-rev-again]").onclick = o.again;
    };
    ask();
  }
  function autopsySteps(slug) {
    const seen = new Set(), topics = new Set(), rounds = [];
    for (const { t, links } of shuffle(autopsyPool(slug))) {
      if (rounds.length === AUT_N) break;
      if (seen.has(t.id) || topics.has(t.ans)) continue;  // aynı kavram bir turda bir kez ana soru olur
      const opts = t.q.answerOptions.map((o) => o.text), picks = [];
      for (const l of shuffle(links)) {
        const x = shuffle(l.c.slice()).find((y) => !seen.has(y.id));
        if (x) picks.push([l.j, x]);
      }
      if (picks.length < AUT_MIN) continue;
      seen.add(t.id);
      topics.add(t.ans);
      picks.forEach(([, x]) => seen.add(x.id));
      // Yalnız ilk adım gerçek sorunun kendisidir ve karta işlenir.
      rounds.push([{ stem: t.stem, href: t.href, opts, right: opts.findIndex((o) => norm(o) === t.ans), done: (good) => recordAnswer(t.id, good, null, "exam") }]
        .concat(picks.map(([j, x]) => ({ kicker: "Şıklar aynı, soru değişti", stem: x.stem, href: x.href, opts, right: j }))));
    }
    rounds.forEach((r, k) => (r[0].kicker = `Soru ${k + 1}/${rounds.length}`));
    return rounds.flat();
  }
  const viewAutopsy = (query) => gamePage("otopsi", query, COURSES.filter((c) => autopsyPool(c.slug).length >= AUT_N), "Şık Otopsisi", "Bir sorudan çok bilgi",
    `Önce soruyu çöz; sonra şıklar aynı kalır, soru değişir ve yanlış şıkların hangi soruların cevabı olduğunu bulursun. Başka soruda karşılığı olmayan şıklar sorulmaz.`);
  function bindAutopsy() {
    const root = document.getElementById("otopsi-root");
    if (root) runSteps(root, autopsySteps(root.dataset.course), { name: "Şık Otopsisi", again: () => bindAutopsy() });
  }

  // ---- #/ikizler: ikizler ringi --------------------------------------------------------------------
  // İkiz: A'nın sorusunda B, B'nin sorusunda A yanlış şık olmuş iki cevap. Çiftler elle yazılmaz, sorulardan çıkar;
  // her soruda öteki kavramın yanlış olduğu cevap anahtarıyla kesindir. Örnek cümle/sözcük soruları kavram ayırt etmez.
  const TWIN_PAIRS = 5;
  const TWIN_SKIP = /ornek|(asagidaki|verilen) (\w+ ){0,3}(sozcuk|cumle|kelime)/;
  function twinPairs(slug) {
    const pool = revPool(slug).filter((x) => !TWIN_SKIP.test(norm(x.stem)));
    const name = new Map(pool.map((x) => [x.ans, x.ansText])), m = new Map();
    for (const x of pool) for (const b of x.wrong) {
      if (!name.has(b) || b.includes(x.ans) || x.ans.includes(b)) continue;
      const k = [x.ans, b].sort(), key = k.join("|");
      if (!m.has(key)) m.set(key, { a: k[0], b: k[1], qa: [], qb: [] });
      m.get(key)[x.ans === k[0] ? "qa" : "qb"].push(x);
    }
    return [...m.values()].filter((p) => p.qa.length && p.qb.length).map((p) => ({ ...p, names: [name.get(p.a), name.get(p.b)] }));
  }
  function twinSteps(slug) {
    const used = new Set(), steps = [];
    let n = 0;
    for (const p of shuffle(twinPairs(slug))) {
      if (n === TWIN_PAIRS) break;
      const two = [p.qa, p.qb].map((l) => shuffle(l.slice()).find((x) => !used.has(x.id)));
      if (!two[0] || !two[1]) continue;
      n++;
      two.forEach((x, side) => {
        used.add(x.id);
        const flip = Math.random() < 0.5;
        steps.push({ kicker: "Hangisi?", stem: x.stem, href: x.href, opts: flip ? [p.names[1], p.names[0]] : p.names, right: flip ? 1 - side : side });
      });
    }
    return shuffle(steps);
  }
  const viewTwins = (query) => gamePage("ikizler", query, COURSES.filter((c) => twinPairs(c.slug).length >= TWIN_PAIRS), "İkizler Ringi", "Karışanlar",
    `Çıkmış ve hazırlanmış sorularda birbirinin çeldiricisi olmuş ${TWIN_PAIRS} çift, karışık sırayla ${TWIN_PAIRS * 2} soru. Ezber değil, ikisini ayıran ipucunu ara.`);
  function bindTwins() {
    const root = document.getElementById("ikizler-root");
    if (root) runSteps(root, twinSteps(root.dataset.course), { name: "İkizler Ringi", again: () => bindTwins() });
  }

  // ---- #/tarih: tarih kancası ----------------------------------------------------------------------
  // Olaylar bölüm raporlarının zaman çizelgesinden gelir (INTERACTIVE[TL_SLUG].chapters[n].timeline), sıraları oradaki sıradır.
  // Karışık turda yıllar farklıdır: aynı yılın iki olayının sırası veriden her zaman çıkmaz.
  const TL_SLUG = "ataturk-ilkeleri-1", TL_MIX = 6;
  function tlYear(y) {
    const c = /^(\d{1,2})\. yy/.exec(y), m = /\d{4}/.exec(y);
    return c ? (c[1] - 1) * 100 : m ? +m[0] : 0;
  }
  function tlEvents() {
    const chs = ((INTERACTIVE()[TL_SLUG] || {}).chapters) || {};
    return bySlug[TL_SLUG] ? bySlug[TL_SLUG].chapters.flatMap((ch, i) => ((chs[String(i + 1)] || {}).timeline || []).filter((e) => tlYear(e.year))
      .map((e) => ({ ...e, n: i + 1, title: ch.title, id: `${TL_SLUG}:${i + 1}:t-${hashStr(e.name)}` }))) : [];
  }
  function tlRound(n) {
    const all = tlEvents();
    if (n) return all.filter((x) => x.n === n);
    const years = new Set(), out = [];
    for (const x of shuffle(all)) if (out.length < TL_MIX && !years.has(tlYear(x.year))) { years.add(tlYear(x.year)); out.push(x); }
    return out.sort((a, b) => tlYear(a.year) - tlYear(b.year));
  }
  // Olay → çizgi roman paneli, elle: benzerlikle eşleştirme (czPanelFor) II. İnönü'yü ve Lozan kesintisini yanlış panele bağlıyordu.
  // Yeni bir ünitenin çizgi romanı eklenince olayları buraya yazılır.
  const TL_SCENES = {
    "I. İnönü Muharebesi": "s3p1", "II. İnönü Muharebesi": "s3p5", "Kütahya-Eskişehir": "s4p1", "Sakarya Meydan Muharebesi": "s4p4", "Büyük Taarruz": "s4p6",
    "Mudanya ve Davet": "s1p4", "Saltanatın Kaldırılması": "s2p4", "I. Dönem Başladı": "s4p1", "Kesinti": "s4p5", "İmza": "s5p5",
  };
  function tlScene(x) {
    const m = /^s(\d+)p(\d+)$/.exec(TL_SCENES[x.name] || ""), d = m && CIZGI()[TL_SLUG];
    const u = d && d.uniteler.find((z) => z.unite === x.n), st = u && u.seritler.find((z) => +z.id === +m[1]), p = st && st.paneller[m[2] - 1];
    return p ? { href: `#/course/${TL_SLUG}/cizgi/${x.n}?p=${m[0]}`, kanca: p.kanca.split(/\s*SINAVDA/)[0] } : null;
  }
  function viewTimeline(query) {
    const units = [...new Set(tlEvents().map((x) => x.n))], n = units.includes(+query.unite) ? +query.unite : 0;
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Tarih Kancası</p><p class="eyebrow">Hafıza</p><h1>Tarih Kancası</h1>`;
    if (!units.length) return `${head}<p class="muted">Zaman çizelgesi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Olaylara eskiden yeniye doğru sırayla dokun. Kontrol edince yıllar ve sahneler açılır; sahnesi olmayan tarihe kendi kancanı yaz.</p>
      <div class="chip-row filter-row">${chipLink("#/tarih", !n, "Karışık")}${units.map((u) => chipLink(`#/tarih?unite=${u}`, u === n, `Ünite ${u}`)).join("")}</div>
      <div id="tl-root" data-n="${n}"></div>`;
  }
  function bindTimeline() {
    const root = document.getElementById("tl-root");
    if (!root) return;
    const n = +root.dataset.n, right = tlRound(n), cards = shuffle(right.slice());
    let picked = [];
    root.innerHTML = `<div class="q"><p class="rev-k" id="tl-ask">${n ? esc(right[0].title) : "Farklı ünitelerden"}: hangisi önce oldu?</p>
      <div class="rev-opts" role="group" aria-labelledby="tl-ask">${cards.map((x, j) => `<button class="rev-opt" type="button" data-j="${j}" aria-pressed="false"><b></b><span>${esc(x.name)}${n ? "" : `<small class="muted">${esc(x.title)}</small>`}</span></button>`).join("")}</div>
      <p class="muted small">Yanlış dokunduysan aynı olaya yeniden dokun, sıradan çıkar.</p>
      <div class="btn-row"><button class="btn" type="button" id="tl-check" disabled>Kontrol et</button></div></div>`;
    const btns = [...root.querySelectorAll(".rev-opt")], check = root.querySelector("#tl-check");
    btns.forEach((b) => (b.onclick = () => {
      const x = cards[+b.dataset.j];
      picked = picked.includes(x) ? picked.filter((y) => y !== x) : picked.concat(x);
      btns.forEach((y) => {
        const k = picked.indexOf(cards[+y.dataset.j]) + 1;
        y.querySelector("b").textContent = k || "";
        y.setAttribute("aria-pressed", String(!!k));
      });
      check.disabled = picked.length < cards.length;
    }));
    check.onclick = () => {
      const ok = right.filter((x, k) => picked[k] === x).length;
      countGame();
      root.innerHTML = `<div class="result ${ok / right.length >= 0.6 ? "pass" : "fail"} game-result" tabindex="-1"><p class="eyebrow">Sıralama bitti</p><h2>${ok}/${right.length} olay yerinde</h2>
          <div class="btn-row"><button class="btn ghost on-dark" type="button" id="tl-again">${n ? "Yeniden diz" : "Yeni tur"}</button><a class="btn ghost on-dark" href="#/sinavlar">Sınavlar</a></div></div>
        <h2>Doğru sıra</h2><ol class="tl-result">${right.map((x, k) => {
          const mine = picked.indexOf(x), sc = tlScene(x);
          return `<li><p><b class="tl-year">${esc(x.year)}</b> <b>${esc(x.name)}</b> ${mine === k ? `<span class="badge pass">Yerinde</span>` : `<span class="badge fail">Sen: ${mine + 1}. sıra</span>`}</p>
            <p>${esc(x.desc)}</p>${sc ? `<p class="hook"><b>Sahne:</b> ${esc(sc.kanca)} <a href="${esc(sc.href)}">Çizgi romanda gör</a></p>` : ""}${hookBox(x.id)}</li>`;
        }).join("")}</ol>`;
      root.querySelector("#tl-again").onclick = () => bindTimeline();
      root.querySelector(".result").focus();
    };
  }

  // ---- #/tur: hafıza evi turu ----------------------------------------------------------------------
  // Çizgi romanın odaları (şerit) sırayla gezilir: panel yazısız gelir, balon ve kanca hatırladıktan sonra açılır.
  function tourStops(u, room) {
    return u.seritler.filter((s) => !room || +s.id === room).flatMap((s) => s.paneller.map((p, i) => ({ s, p, i, at: `s${s.id}p${i + 1}` })));
  }
  const roomName = (s) => s.baslik.split(":")[0];
  function tourPick(query) {
    const list = COURSES.filter((c) => ((CIZGI()[c.slug] || {}).uniteler || []).length);
    const c = list.find((x) => x.slug === query.ders) || list[0];
    if (!c) return { list };
    const us = CIZGI()[c.slug].uniteler, u = us.find((x) => x.unite === +query.unite) || us[0];
    const room = query.oda === "0" ? 0 : +(u.seritler.find((s) => +s.id === +query.oda) || u.seritler[0]).id;
    return { list, c, us, u, room };
  }
  function viewTour(query) {
    const { list, c, us, u, room } = tourPick(query);
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Hafıza Evi Turu</p><p class="eyebrow">Hafıza</p><h1>Hafıza Evi Turu</h1>`;
    if (!c) return `${head}<p class="muted">Çizgi roman paketi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    const at = (n, o) => `#/tur?ders=${c.slug}&unite=${n}&oda=${o}`;
    return `${head}<p class="lead muted">Odaları sırayla gez. Her durakta sahne yazısız gelir: burada ne olduğunu ve neyi hatırlattığını söyle, sonra aç.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/tur?ders=${x.slug}`, x === c, esc(x.subject))).join("")}</div>
      <div class="chip-row filter-row">${us.map((x) => chipLink(at(x.unite, x.seritler[0].id), x === u, `Ünite ${x.unite}`)).join("")}</div>
      <div class="chip-row filter-row">${u.seritler.map((s) => chipLink(at(u.unite, s.id), +s.id === room, `${s.id}. ${esc(roomName(s))}`)).join("")}${chipLink(at(u.unite, 0), !room, "Bütün ev")}</div>
      <p class="muted small">Bu üniteyi henüz okumadıysan önce <a href="#/course/${c.slug}/cizgi/${u.unite}">çizgi romanını oku</a>.</p>
      <div id="tur-root"></div>`;
  }
  function bindTour(query) {
    const root = document.getElementById("tur-root");
    if (!root) return;
    const { c, us, u, room } = tourPick(query), hl = czHighlighter(u);
    const href = (x) => `#/course/${c.slug}/cizgi/${u.unite}?p=${x.at}`;
    const walk = (stops) => {
      const missed = [];
      let i = 0;
      const stop = () => {
        const x = stops[i], next = stops[i + 1];
        root.innerHTML = `<div class="q"><p class="rev-k" id="tur-at" tabindex="-1">${esc(roomName(x.s))} · Durak ${i + 1}/${stops.length}</p>
          <img class="cz-game-img" src="${esc(x.p.gorsel)}" alt="${esc(x.p.sahne)}" width="768" height="1029" decoding="async">
          <div id="tur-open" aria-live="polite"><p><b>Burada ne oluyor, sana neyi hatırlatıyor?</b></p>
          <div class="btn-row"><button class="btn" type="button" id="tur-show">Söyledim, aç</button></div></div></div>`;
        if (next) new Image().src = next.p.gorsel;
        root.querySelector("#tur-show").onclick = () => {
          root.querySelector("#tur-open").innerHTML = `${czBalsHtml(x.p, hl)}<p class="hook"><b>Hafıza kancası:</b> ${hl(x.p.kanca)} <span class="muted small">Kitap s. ${esc(x.p.sayfa)}</span></p>
            <div class="btn-row" role="group" aria-label="Hatırladın mı?"><button class="btn" type="button" data-ok="1">Hatırladım</button><button class="btn ghost" type="button" data-ok="0">Hatırlamadım</button></div>`;
          root.querySelectorAll("[data-ok]").forEach((b) => (b.onclick = () => {
            if (b.dataset.ok === "0") missed.push(x);
            i++;
            if (next) { stop(); root.querySelector("#tur-at").focus({ preventScroll: true }); root.scrollIntoView({ block: "start" }); } else finish();
          }));
          root.querySelector("[data-ok]").focus({ preventScroll: true });
        };
      };
      const finish = () => {
        countGame();
        const ok = stops.length - missed.length, k = u.seritler.findIndex((s) => +s.id === room), after = room ? u.seritler[k + 1] : null;
        root.innerHTML = `<div class="result ${ok / stops.length >= 0.6 ? "pass" : "fail"} game-result" tabindex="-1"><p class="eyebrow">Tur bitti</p><h2>${ok}/${stops.length} durak aklında</h2>
            <div class="btn-row">${missed.length ? `<button class="btn ghost on-dark" type="button" id="tur-missed">Takıldıklarını yeniden gez</button>` : ""}${after ? `<a class="btn ghost on-dark" href="#/tur?ders=${c.slug}&unite=${u.unite}&oda=${after.id}">Sonraki oda: ${esc(roomName(after))}</a>` : ""}<button class="btn ghost on-dark" type="button" id="tur-again">Baştan gez</button></div></div>
          ${missed.length ? `<h2>Takıldığın duraklar</h2><ul class="ok-list">${missed.map((x) => `<li><a href="${esc(href(x))}"><b>${esc(roomName(x.s))}, panel ${x.i + 1}</b><span>${esc(x.p.kanca)}</span></a></li>`).join("")}</ul>` : ""}`;
        if (missed.length) root.querySelector("#tur-missed").onclick = () => walk(missed);
        root.querySelector("#tur-again").onclick = () => walk(tourStops(u, room));
        root.querySelector(".result").focus();
      };
      stop();
    };
    walk(tourStops(u, room));
  }

  // ---- #/silinen: silinen sayfa --------------------------------------------------------------------
  // Metin bölüm panelinin "Ana çıkarımlar"ıdır. Her turda biraz daha silinir; silinen kelime sonraki turda da siliktir.
  // Son turda yalnız başlıklar kalır, öğrenci metni yazar; yazdığı metin saklanmaz.
  const ERASE_SHARE = [0, 0.25, 0.5, 0.75, 1];
  const eraseText = (slug, n) => ((((INTERACTIVE()[slug] || {}).chapters || {})[String(n)] || {}).takeaways || []).filter((x) => x.t && x.d);
  // [öndeki noktalama, kelime, sondaki noktalama]; noktalama yerinde kalır.
  const eraseWords = (d) => String(d).split(/\s+/).filter(Boolean).map((w) => /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}\p{M}]*)$/u.exec(w).slice(1));
  // Silinme sırası: önce anlam taşıyan uzun kelimeler, en son "ve", "ile" gibi kısalar.
  function eraseOrder(words) {
    const ids = shuffle(words.map((w, i) => i).filter((i) => words[i][1]));
    return ids.filter((i) => words[i][1].length > 3).concat(ids.filter((i) => words[i][1].length <= 3));
  }
  // Ekler farklı olabilir ("Ankara'da", "Ankara"): ilk 5 harf karşılaştırılır. Arap harfli kelimede norm() boş kalır.
  const eraseStem = (w) => (norm(String(w).replace(/['’].*$/, "")) || String(w)).slice(0, 5);
  const eraseKey = (w) => w.length > 3 || /[\d\u0600-\u06ff]/.test(w);
  function eraseCheck(d, mine) {
    const said = new Set(eraseWords(mine).map((w) => eraseStem(w[1])));
    return eraseWords(d).map(([a, w, b]) => ({ a, w, b, key: eraseKey(w), hit: eraseKey(w) && said.has(eraseStem(w)) }));
  }
  function erasePick(query) {
    const list = COURSES.filter((c) => c.chapters.some((ch, i) => eraseText(c.slug, i + 1).length));
    const c = list.find((x) => x.slug === query.ders) || list[0];
    const ns = c ? c.chapters.map((ch, i) => i + 1).filter((k) => eraseText(c.slug, k).length) : [];
    return { list, c, ns, n: ns.includes(+query.unite) ? +query.unite : ns[0] };
  }
  function viewErase(query) {
    const { list, c, ns, n } = erasePick(query);
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Silinen Sayfa</p><p class="eyebrow">Hafıza</p><h1>Silinen Sayfa</h1>`;
    if (!c) return `${head}<p class="muted">Bölüm özetleri yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Özeti oku; her turda biraz daha silinir. Boşlukları aklından tamamla. Beşinci turda yalnız başlıklar kalır ve metni sen yazarsın.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/silinen?ders=${x.slug}`, x === c, esc(x.subject))).join("")}</div>
      <div class="chip-row filter-row">${ns.map((k) => chipLink(`#/silinen?ders=${c.slug}&unite=${k}`, k === n, `${k}. bölüm`)).join("")}</div>
      <h2><a href="#/course/${c.slug}/chapter/${n}">${esc(c.chapters[n - 1].title)}</a></h2>
      <div id="sil-root"></div>`;
  }
  function bindErase(query) {
    const root = document.getElementById("sil-root");
    if (!root) return;
    const { c, n } = erasePick(query), last = ERASE_SHARE.length - 1;
    const items = eraseText(c.slug, n).map((x) => { const words = eraseWords(x.d); return { ...x, words, order: eraseOrder(words) }; });
    const top = () => { root.querySelector("#sil-at").focus({ preventScroll: true }); root.scrollIntoView({ block: "start" }); };
    const bar = (r) => `<p class="rev-k" id="sil-at" tabindex="-1">Tur ${r + 1}/${last + 1}</p>`;
    const read = (r) => {
      root.innerHTML = `<div class="q">${bar(r)}${items.map((x) => {
        const gone = new Set(x.order.slice(0, Math.round(x.order.length * ERASE_SHARE[r])));
        return `<h3>${txtPlain(x.t)}</h3><p class="sil-text">${x.words.map(([a, w, b], i) => esc(a) + (gone.has(i) ? `<button type="button" class="sil-gap" data-w="${esc(w)}" style="min-width:${Math.min(w.length, 14)}ch" aria-label="Silinen kelimeyi göster"></button>` : txtPlain(w)) + esc(b)).join(" ")}</p>`;
      }).join("")}
        ${r ? `<p class="muted small">Takılırsan boşluğa dokun, kelime görünür.</p>` : ""}
        <div class="btn-row"><button class="btn" type="button" id="sil-next">${r + 1 === last ? "Hepsini sil, ben yazacağım" : "Okudum, biraz sil"}</button></div></div>`;
      root.querySelectorAll(".sil-gap").forEach((b) => (b.onclick = () => { b.outerHTML = `<mark class="sil-seen">${txtPlain(b.dataset.w)}</mark>`; }));
      root.querySelector("#sil-next").onclick = () => { if (r + 1 === last) write(); else read(r + 1); top(); };
    };
    const write = () => {
      sessionBegin(); // yeni sürüm gelirse sayfa yazının ortasında yenilenmesin
      root.innerHTML = `<div class="q">${bar(last)}<p class="muted">Kendi cümlelerinle yaz; kelimesi kelimesine aynı olması gerekmez.</p>
        ${items.map((x, i) => `<h3 id="sil-h${i}">${txtPlain(x.t)}</h3><textarea class="tl-in" rows="3" maxlength="1000" aria-labelledby="sil-h${i}"></textarea>`).join("")}
        <div class="btn-row"><button class="btn" type="button" id="sil-check">Metinle karşılaştır</button></div></div>`;
      root.querySelector("#sil-check").onclick = () => done([...root.querySelectorAll("textarea")].map((t) => t.value));
    };
    const done = (mine) => {
      sessionEnd();
      countGame();
      const res = items.map((x, i) => eraseCheck(x.d, mine[i])), keys = res.flat().filter((w) => w.key), hit = keys.filter((w) => w.hit).length;
      root.innerHTML = `<div class="result pass game-result" id="sil-at" tabindex="-1"><p class="eyebrow">Sayfa tamamlandı</p><h2>${hit}/${keys.length} kelime metinle ortak</h2>
          <div class="btn-row"><button class="btn ghost on-dark" type="button" id="sil-again">Baştan başla</button><a class="btn ghost on-dark" href="#/sinavlar">Sınavlar</a></div></div>
        <p class="muted small">Sayı yalnız ortak kelimeleri gösterir, not değildir. Asıl ölçü anlam: aşağıda kendi yazdığını metinle karşılaştır. İşaretli kelimeler sende de var.</p>
        ${items.map((x, i) => `<h3>${txtPlain(x.t)}</h3><p class="sil-text">${res[i].map((w) => esc(w.a) + (w.hit ? `<mark class="sil-seen">${txtPlain(w.w)}</mark>` : txtPlain(w.w)) + esc(w.b)).join(" ")}</p>
          <p class="hook"><b>Sen:</b> ${mine[i].trim() ? txtPlain(mine[i].trim()) : "boş bıraktın"}</p>`).join("")}`;
      root.querySelector("#sil-again").onclick = () => { read(0); top(); };
      top();
    };
    read(0);
  }

  // ---- #/kok (Kök Ailesi): bir kökten türeyen kelimeler (data/<slug>/kokler.json) -----------
  // Turda 4 aile, her birinden 3 kelime: kelimenin kalıbı, kalıptan kelime, yine kalıp sorulur.
  const ROOT_FAMS = 4;
  const rootCourse = () => COURSES.find((c) => c.kokler);
  const rootWord = (u) => `${u.tr} ${u.ar}`;
  function rootSteps(d) {
    const by = Object.fromEntries(d.kaliplar.map((k) => [k.ad, k])), name = (k) => `${k.ad} ${k.ar}`;
    return shuffle(d.aileler.slice()).slice(0, ROOT_FAMS).flatMap((a) => shuffle(a.uyeler.slice()).slice(0, 3).map((u, i) => {
      const k = by[u.kalip], word = i === 1;
      // Çeldiriciler önce aynı aileden gelir: kök aynı kalınca ayırt eden yalnız kalıptır.
      const kin = shuffle(a.uyeler.filter((x) => x !== u)).slice(0, 3);
      const wrong = word ? kin.map(rootWord)
        : kin.map((x) => by[x.kalip]).concat(shuffle(d.kaliplar.filter((x) => x !== k && !kin.some((y) => y.kalip === x.ad)))).slice(0, 3).map(name);
      const right = word ? rootWord(u) : name(k), opts = shuffle([right, ...wrong]);
      return {
        kicker: `${word ? "Kelimeyi türet" : "Kalıbı bul"} · kök ${txtPlain(a.kok)} (${esc(a.okunus)})`,
        stem: word ? `“${a.anlam}” kökünü ${name(k)} kalıbına dök (${k.islev}). Hangi kelime çıkar?` : `${rootWord(u)}: ${u.anlam}. Bu kelimenin kalıbı hangisi?`,
        href: `#/course/${rootCourse().slug}/chapter/${k.bolum}`, opts, right: opts.indexOf(right),
      };
    }));
  }
  function viewRoots() {
    const c = rootCourse();
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Kök Ailesi</p><p class="eyebrow">Osmanlı Türkçesi</p><h1>Kök Ailesi</h1>`;
    if (!c) return `${head}<p class="muted">Kök listesi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Aynı üç harften bir aile dolusu kelime çıkar: kâtib, mektûb, mekteb. Kalıbı tanırsan ilk kez gördüğün kelimenin de anlamını çıkarırsın.</p>
      <div id="kok-root"></div>
      <h2>Aileler</h2><p class="muted small">Önce turu çöz, sonra buradan bak.</p>
      ${c.kokler.aileler.map((a) => `<details class="kok-fam"><summary><b>${txtPlain(a.kok)}</b> ${esc(a.okunus)} · ${esc(a.anlam)} (${a.uyeler.length})</summary><ul>${a.uyeler.map((u) => `<li>${txtPlain(rootWord(u))}: ${esc(u.anlam)} <span class="muted small">${esc(u.kalip)}</span></li>`).join("")}</ul></details>`).join("")}`;
  }
  function bindRoots() {
    const root = document.getElementById("kok-root");
    if (!root) return;
    const start = () => runSteps(root, rootSteps(rootCourse().kokler), { name: "Kök Ailesi", again: start, plain: true });
    start();
  }

  // ---- #/once (Önce Yanıl): bölümü okumadan 3 tahmin -----------------------------------------
  // Sorular bölüm panelinin kendi testidir. Tahmin karta, istatistiğe ve yedeğe yazılmaz: okunmamış
  // bölümün yanlışı hata değildir. Sayfa kapanana kadar bellekte durur; cevap bölümün sonunda açılır.
  const PRE_N = 3, preGuess = new Map();
  const preQuiz = (slug, n) => (((((INTERACTIVE()[slug] || {}).chapters || {})[n] || {}).quiz) || []).slice(0, PRE_N);
  const preChapters = (c) => c.chapters.map((ch, i) => i + 1).filter((n) => preQuiz(c.slug, n).length === PRE_N);
  function prePick(query) {
    const list = COURSES.filter((c) => preChapters(c).length);
    const c = list.find((x) => x.slug === query.ders) || list[0], ns = c ? preChapters(c) : [], read = c ? readSet(c.slug) : new Set();
    return { list, c, ns, n: ns.includes(+query.unite) ? +query.unite : ns.find((k) => !read.has(k)) || ns[0] };
  }
  function viewPre(query) {
    const { list, c, ns, n } = prePick(query);
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Önce Yanıl</p><p class="eyebrow">Okumadan önce</p><h1>Önce Yanıl</h1>`;
    if (!c) return `${head}<p class="muted">Bölüm soruları yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Bölümü okumadan üç soruya tahmin ver. Bilmemen normal: yanlış tahmin bile okurken dikkatini doğru yere çeker. Cevaplar bölümün sonunda açılır.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/once?ders=${x.slug}`, x === c, esc(x.subject))).join("")}</div>
      <div class="chip-row filter-row">${ns.map((k) => chipLink(`#/once?ders=${c.slug}&unite=${k}`, k === n, `${k}. bölüm`)).join("")}</div>
      <h2>${esc(c.chapters[n - 1].title)}</h2>
      ${readSet(c.slug).has(n) ? `<p class="muted small">Bu bölümü okumuşsun. Önce Yanıl, okumadığın bölümde daha çok işe yarar.</p>` : ""}
      <div id="once-root"></div>`;
  }
  function bindPre(query) {
    const root = document.getElementById("once-root");
    if (!root) return;
    const { c, n } = prePick(query), qs = preQuiz(c.slug, n), picks = [];
    const ask = () => {
      const i = picks.length, q = qs[i];
      root.innerHTML = `<div class="q rev-card"><p class="rev-k" id="once-at" tabindex="-1">Tahmin ${i + 1}/${qs.length}</p><p class="rev-ans rev-stem" id="once-ask">${txt(q.q)}</p>
        <div class="rev-opts" role="group" aria-labelledby="once-ask">${q.options.map((o, j) => `<button class="rev-opt" type="button" data-j="${j}"><b>${LETTERS[j]}</b><span>${txtPlain(o)}</span></button>`).join("")}</div></div>`;
      typeset(root);
      root.querySelectorAll(".rev-opt").forEach((b) => (b.onclick = () => {
        picks.push(+b.dataset.j);
        if (picks.length < qs.length) ask(); else done();
        root.querySelector("#once-at").focus();
      }));
    };
    const done = () => {
      countGame();
      preGuess.set(`${c.slug}:${n}`, picks);
      root.innerHTML = `<div class="q"><p class="rev-k" id="once-at" tabindex="-1">Üç tahmin tamam</p><h3>Şimdi oku ve bunların cevabını ara</h3>${preListHtml(qs, picks)}
        <div class="btn-row"><a class="btn" href="#/course/${c.slug}/chapter/${n}">Bölümü oku</a></div></div>`;
      typeset(root);
    };
    ask();
  }
  const preListHtml = (qs, picks) => `<ul class="rev-missed">${qs.map((q, i) => `<li><p>${txt(q.q)}</p><p class="muted small">Tahminin: ${txt(q.options[picks[i]])}</p></li>`).join("")}</ul>`;
  // Bölüm sayfasının başı: tahmin verildiyse aranacak sorular, verilmediyse ve bölüm okunmadıysa davet.
  function preTopHtml(c, n) {
    const qs = preQuiz(c.slug, n), picks = preGuess.get(`${c.slug}:${n}`);
    if (qs.length < PRE_N) return "";
    if (picks) return `<section class="hook" data-noprint><h2>Okurken bunların cevabını ara</h2>${preListHtml(qs, picks)}</section>`;
    return readSet(c.slug).has(n) ? "" : `<div class="g-strip" data-noprint><span>Okumadan önce üç tahmin ver, dikkatin toplansın:</span><a class="btn ghost sm-mini" href="#/once?ders=${c.slug}&unite=${n}">Önce Yanıl</a></div>`;
  }
  function preEndHtml(c, n) {
    const qs = preQuiz(c.slug, n), picks = preGuess.get(`${c.slug}:${n}`);
    if (!picks) return "";
    return `<details class="q" data-noprint><summary>Önce Yanıl tahminlerinin cevaplarını aç</summary><ul class="rev-missed">${qs.map((q, i) => `<li><p>${txt(q.q)}</p><p><b>${txt(q.options[q.answer])}</b> <span class="muted">${picks[i] === q.answer ? "(tahminin doğruydu)" : `(tahminin: ${txt(q.options[picks[i]])})`}</span></p><p class="small">${txt(q.why || "")}</p></li>`).join("")}</ul></details>`;
  }

  // ---- #/anlat (Nuri Hoca'ya Anlat): konuyu kendi cümlenle yaz, eksik kavramları gör ---------
  // Kavramlar bölüm panelinin `concepts` listesidir. Yalnız kavramın adı aranır; anlatılanın doğruluğu
  // ölçülmez ve sayfa bunu söyler. Yazılan metin saklanmaz, hiçbir yere gönderilmez.
  const TELL_MIN = 4;
  // "Tef'îl" ile "tefil" aynı sayılır; "-i", "-yı" tamlama ekleri kavramın parçası değildir.
  const tellWords = (s) => tokenize(String(s).replace(/['’‘`]/g, "").replace(/-y?[ıiuüIİUÜ](?=[\s)]|$)/g, " "));
  // Kısa kelimede yalnız kendisi ya da çekim eki kabul edilir: "nas" kavramı "nasıl" ile sayılmaz.
  const TELL_SUFFIX = /^(([yns]?[aeiou](n|m|ni|na|ne|nda|nde|ndan|nden)?)|(l[ae]r.*)|([dt][ae]n?))$/;
  function tellHit(word, said) {
    if (word.length > 3) { const stem = word.slice(0, 5); return said.some((w) => w.startsWith(stem)); }
    return said.some((w) => w === word || (word.length === 3 && w.startsWith(word) && TELL_SUFFIX.test(w.slice(3))));
  }
  // [{ t, d, ways: [[kelime]] }]: ways, kavramı saydıran adlardır. "Şedde (…)" gibi ayraç içi ikinci ad da
  // sayılır; aynı ad iki kavramda geçiyorsa ("Dil (Ergin)", "Dil (Bangoğlu)") ayraç içi de aranır.
  function tellTerms(slug, n) {
    const list = ((((INTERACTIVE()[slug] || {}).chapters || {})[n] || {}).concepts || []).filter((k) => k.term && k.def).map((k) => {
      const m = /^(.*?)\s*\((.*)\)\s*$/.exec(k.term) || [0, k.term.replace(/\([^)]*\)/g, " "), ""];
      return { t: k.term, d: k.def, main: tellWords(m[1]), par: /^\s*-/.test(m[2]) ? [] : tellWords(m[2]) };
    });
    const count = (key, x) => list.filter((y) => y[key].join(" ") === x[key].join(" ")).length;
    return list.map((x) => ({ t: x.t, d: x.d, ways: x.par.length && count("main", x) > 1 ? [x.main.concat(x.par)]
      : x.par.length && count("par", x) === 1 && x.par.join("").length > 3 ? [x.main, x.par] : [x.main] })).filter((x) => x.ways[0].length);
  }
  function tellCheck(terms, text) {
    const said = tellWords(text);
    return terms.map((x) => ({ ...x, hit: x.ways.some((w) => w.every((k) => tellHit(k, said))) }));
  }
  const tellChapters = (c) => c.chapters.map((ch, i) => i + 1).filter((n) => tellTerms(c.slug, n).length >= TELL_MIN);
  function tellPick(query) {
    const list = COURSES.filter((c) => tellChapters(c).length);
    const c = list.find((x) => x.slug === query.ders) || list[0], ns = c ? tellChapters(c) : [];
    return { list, c, ns, n: ns.includes(+query.unite) ? +query.unite : ns[0] };
  }
  function viewTell(query) {
    const { list, c, ns, n } = tellPick(query);
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Nuri Hoca'ya Anlat</p><p class="eyebrow">Hafıza</p><h1>Nuri Hoca'ya Anlat</h1>`;
    if (!c) return `${head}<p class="muted">Bölüm kavramları yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Bölümü kitaba bakmadan, kendi cümlelerinle anlat. Anlatabildiğin şeyi öğrenmişsindir; eksik kalan kavramları hoca sana söyler.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/anlat?ders=${x.slug}`, x === c, esc(x.subject))).join("")}</div>
      <div class="chip-row filter-row">${ns.map((k) => chipLink(`#/anlat?ders=${c.slug}&unite=${k}`, k === n, `${k}. bölüm`)).join("")}</div>
      <h2>${esc(c.chapters[n - 1].title)}</h2>
      <div id="anlat-root"></div>`;
  }
  function bindTell(query) {
    const root = document.getElementById("anlat-root");
    if (!root) return;
    const { c, n } = tellPick(query), terms = tellTerms(c.slug, n);
    let counted = false;
    const write = (text) => {
      sessionBegin(); // yeni sürüm gelirse sayfa yazının ortasında yenilenmesin
      root.innerHTML = `<div class="q"><label class="rev-k" for="anlat-in">Nuri Hoca: “Bana bu bölümü anlat bakalım.”</label>
        <textarea class="tl-in" id="anlat-in" rows="9" maxlength="5000" placeholder="Bu bölümde…"></textarea>
        <p class="hf-fb" role="status"></p>
        <p class="muted small">Bölümde ${terms.length} anahtar kavram var. Yazdığın metin bu sayfadan çıkmaz ve saklanmaz.</p>
        <div class="btn-row"><button class="btn" type="button" id="anlat-ok">Anlattım, bak hocam</button></div></div>`;
      const box = root.querySelector("#anlat-in");
      box.value = text;
      if (text) box.focus();
      root.querySelector("#anlat-ok").onclick = () => {
        if (box.value.trim()) return show(box.value);
        root.querySelector(".hf-fb").textContent = "Önce birkaç cümle yaz; hatırladığın kadarı yeter.";
        box.focus();
      };
    };
    const show = (text) => {
      sessionEnd();
      if (!counted) { counted = true; countGame(); }
      const res = tellCheck(terms, text), hit = res.filter((x) => x.hit), miss = res.filter((x) => !x.hit);
      root.innerHTML = `<div class="result pass game-result" id="anlat-at" tabindex="-1"><p class="eyebrow">Nuri Hoca dinledi</p><h2>${hit.length}/${res.length} kavramı andın</h2>
          <div class="btn-row">${miss.length ? `<button class="btn ghost on-dark" type="button" id="anlat-more">Anlatmaya devam et</button>` : ""}<button class="btn ghost on-dark" type="button" id="anlat-new">Baştan anlat</button><a class="btn ghost on-dark" href="#/course/${c.slug}/chapter/${n}">Bölümü aç</a></div></div>
        <p class="muted small">Site yalnız kavramın adını arar; doğru anlatıp anlatmadığını ölçemez. Onu aşağıdaki tanımlarla kendin karşılaştır.</p>
        ${miss.length ? `<h3>“Şunları duymadım”</h3><p class="muted small">Önce ne olduğunu kendin söyle, sonra aç.</p>${miss.map(tellItem).join("")}` : `<p><b>Nuri Hoca:</b> “Aferin, hepsini andın.”</p>`}
        ${hit.length ? `<h3>Andıkların</h3>${hit.map(tellItem).join("")}` : ""}
        <h3>Senin anlatımın</h3><p class="hook anlat-text">${txtPlain(text.trim())}</p>`;
      const more = root.querySelector("#anlat-more");
      if (more) more.onclick = () => write(text);
      root.querySelector("#anlat-new").onclick = () => { write(""); root.querySelector("#anlat-in").focus(); };
      root.querySelector("#anlat-at").focus({ preventScroll: true });
      root.scrollIntoView({ block: "start" });
    };
    write("");
  }
  const tellItem = (x) => `<details class="kok-fam"><summary><b>${txtPlain(x.t)}</b></summary><p>${txt(x.d)}</p></details>`;

  // ---- #/ezan (Ezan Arası 5 Soru): günün beş vaktine bağlı kısa tekrar -------------------------
  // Site vakit hesaplamaz ve konum istemez: hangi vaktin arasında olduğunu öğrenci seçer.
  // Biten vakit günün kaydına ez0..ez4 = 1 yazılır; yedek birleşince iki cihazın vakitleri toplanır.
  const EZAN = ["Sabah", "Öğle", "İkindi", "Akşam", "Yatsı"], EZAN_N = 5;
  const ezanDay = (key) => EZAN.map((v, i) => !!(study.days[key] || {})["ez" + i]);
  // Sıra: vadesi gelen kartlar, açık hatalar, plan kapsamındaki yeni sorular, sonra kalanlar. Bugün cevaplanan
  // soru en sona kalır: yanlış yapılan kart hemen vadeye girer, yoksa her vakitte aynı beş soru dönerdi.
  function ezanPick() {
    const plan = activePlan(), slugs = new Set(studyCourses()), all = new Map([...questionBank()].filter(([, x]) => slugs.has(x.slug)));
    const scope = plan ? new Map([...all].filter(([id, x]) => inPlanScope(plan, x, id))) : all;
    const ids = (list) => list.filter(([id]) => all.has(id)).map(([id]) => id);
    const today = new Set(study.log.filter(([t]) => t >= dayStart(Date.now())).map(([, id]) => id));
    const list = [...new Set([...ids(dueCards().sort(dueOrder)), ...ids(openMistakes()), ...freshCandidates(EZAN_N, scope), ...freshCandidates(EZAN_N, all), ...shuffle([...all.keys()])])];
    return list.filter((id) => !today.has(id)).concat(list.filter((id) => today.has(id))).slice(0, EZAN_N);
  }
  function ezanRowHtml() {
    const done = ezanDay(todayKey()), n = done.filter(Boolean).length;
    const week = Array.from({ length: 7 }, (_, i) => ezanDay(dayKey(addDays(Date.now(), -i))).filter(Boolean).length);
    return `<div class="btn-row">${EZAN.map((v, i) => `<button class="btn${done[i] ? " ghost" : ""}" type="button" data-ezan="${i}">${done[i] ? "✓ " : ""}${v}${done[i] ? `<span class="sr-only"> tamamlandı</span>` : ""}</button>`).join("")}</div>
      <p class="muted small">Bugün ${n}/${EZAN.length} vakit${n === EZAN.length ? ". Beş vaktin beşi de tamam!" : ""} · Son 7 günde ${week.reduce((a, b) => a + b, 0)}/${7 * EZAN.length}</p>`;
  }
  function viewEzan() {
    const head = `<p class="crumbs"><a href="#/calisma">Çalışma</a> / Ezan Arası</p><p class="eyebrow">Alışkanlık</p><h1>Ezan Arası 5 Soru</h1>`;
    if (!questionBank().size) return `${head}<p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Her vakit namazından sonra yalnız 5 soru. Zaten var olan bir alışkanlığa bağlanan tekrar unutulmaz; gün sonunda 25 soru eder.</p>
      <div id="ezan-row">${ezanRowHtml()}</div>
      <p class="muted small">Vaktini seç, sorular başlasın. Site ezan saatini hesaplamaz ve konumunu istemez. Önce tekrarı gelenler, sonra yanlışların, sonra yeni sorular gelir.</p>
      <div id="session" data-mode="ezan" data-course="" hidden></div>`;
  }
  function bindEzan() {
    const row = document.getElementById("ezan-row"), s = document.getElementById("session");
    if (!row || !s) return;
    const paint = () => {
      row.innerHTML = ezanRowHtml();
      row.querySelectorAll("[data-ezan]").forEach((b) => (b.onclick = () => {
        s.dataset.vakit = b.dataset.ezan;
        s.dataset.ids = ezanPick().join(",");
        s.hidden = false;
        row.hidden = true; // oturum bitmeden başka vakit başlatılmaz
        runSession(s);
        s.scrollIntoView({ block: "start" });
      }));
    };
    s.addEventListener("session-done", () => {
      dayRec(todayKey())["ez" + s.dataset.vakit] = 1;
      saveStudy();
      paint();
      row.hidden = false;
    });
    paint();
  }

  // ---- #/yuruyus (Yürüyüş Sınavı): soru sesli okunur, 5 saniye susulur, cevap söylenir ----------
  // Ekrana bakılmadığı için yalnız şıksız cevaplanabilen sorular girer: revPool'un tek doğrulu kökleri,
  // Arap harfi ve "aşağıdaki kelimelerden hangisi…" gibi listeye bakmayı gerektiren kök olmadan.
  const WALK_COUNTS = [10, 20, 40], WALK_THINK = 5000, WALK_GAP = 1500, WALK_ANS = 120;
  const WALK_SKIP = /l[ae]rd[ae]n hangisi(?!dir)|hangiler|alti cizili|dortlu|metinde|parcada/;
  function walkOk(x) {
    const s = norm(x.stem), ota = (t) => t.search(OTA_RUN) >= 0;
    return !x.loose && x.ansText.length <= WALK_ANS && !ota(x.stem) && !ota(x.ansText) && !WALK_SKIP.test(s)
      && (!s.includes("asag") || /asagidakilerden hangisidir[ .]*$/.test(s));
  }
  // Yazı → söz: görülmeyen listeden söz edilmez, kısaltma ve işaretler okunur hâle gelir.
  function walkSay(s) {
    return sayText(String(s).replace(/\u00ad/g, "").replace(/aşağıdakilerden hangisidir/gi, "hangisidir")
      .replace(/\bHz\./g, "Hazreti").replace(/(?<=\s)b\.(?=\s\p{Lu})/gu, "bin")
      .replace(/(\d)\s*[-–]\s*(?=\d)/g, "$1 ").replace(/(\d)['’‘](?=\p{L})/gu, "$1 ").replace(/-?\s*>/g, ",").replace(/\s[-–]\s/g, ", ")
      .replace(/\.{3,}|…|_{2,}/g, " boşluk ").replace(/[/~*$]/g, " ").replace(/\(\s*\)/g, " ")).replace(/\s+([,.?])/g, "$1").replace(/\s+/g, " ").trim();
  }
  const walkPool = (slug) => revPool(slug).filter(walkOk);
  const walkCourses = () => COURSES.filter((c) => walkPool(c.slug).length >= WALK_COUNTS[0]);
  // Önce açık hatalar, sonra karışık.
  function walkPick(slug, n) {
    const bad = (x) => ((study.cards[x.id] || {}).ok === false ? 1 : 0);
    return shuffle(walkPool(slug).slice()).sort((a, b) => bad(b) - bad(a)).slice(0, n);
  }
  function walkArgs(query) {
    const list = walkCourses();
    return { list, c: list.find((x) => x.slug === query.ders) || list[0], n: WALK_COUNTS.includes(+query.n) ? +query.n : WALK_COUNTS[0] };
  }
  function viewWalk(query) {
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Yürüyüş Sınavı</p><p class="eyebrow">Hafıza</p><h1>Yürüyüş Sınavı</h1>`;
    if (!("speechSynthesis" in window)) return `${head}<p class="muted">Bu tarayıcı sesli okumayı desteklemiyor. Bölümlerin sesli ders kayıtlarını dinleyebilirsin.</p>`;
    const { list, c, n } = walkArgs(query);
    if (!c) return `${head}<p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Soru sesli okunur, 5 saniye susar, sonra cevabı söyler. Ekrana bakman gerekmez: susunca cevabı içinden ya da sesli söyle.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/yuruyus?ders=${x.slug}&n=${n}`, x === c, esc(x.subject))).join("")}</div>
      <div class="chip-row filter-row">${WALK_COUNTS.map((k) => chipLink(`#/yuruyus?ders=${c.slug}&n=${k}`, k === n, `${k} soru`)).join("")}</div>
      <div id="walk-root"></div>
      <p class="muted small">Okuma sürerken ekran açık tutulur; ekranı kilitlersen çoğu telefonda ses durur. Yolda trafiği duyacak kadar kıs.</p>`;
  }
  let walk = null;
  // Sayfa değişince router çağırır: ses, sayaç ve ekran kilidi bırakılır.
  function walkStop() {
    if (!walk) return;
    walkHush();
    walk = null;
  }
  function walkHush() {
    walk.tok++;
    walk.on = false;
    clearTimeout(walk.timer);
    walk.timer = 0;
    speechSynthesis.cancel();
    sessionEnd();
    walkLock(false);
  }
  async function walkLock(on) {
    const w = walk;
    try {
      if (on && !w.lock && navigator.wakeLock) {
        const l = await navigator.wakeLock.request("screen");
        if (walk !== w || !w.on || w.lock) { l.release(); return; } // beklerken durduruldu
        w.lock = l;
        l.addEventListener("release", () => { if (w.lock === l) w.lock = null; });
      } else if (!on && w.lock) { const l = w.lock; w.lock = null; await l.release(); }
    } catch (e) { /* desteklenmiyor ya da pil tasarrufu */ }
  }
  function walkSpeak(text, then) {
    const w = walk, tok = w.tok, parts = listenChunks(text);
    // Söz nesneleri w.us'ta tutulur: bazı tarayıcılar bırakılan nesnenin onend'ini hiç çağırmaz.
    w.us = parts.map((t, j) => {
      const u = new SpeechSynthesisUtterance(t);
      u.lang = speechTag(courseLang(w.slug));
      u.rate = study.lrate || 1;
      try { u.voice = w.voice; } catch (e) { /* yalnız dil ile oku */ }
      if (j === parts.length - 1) u.onend = () => { if (walk === w && w.tok === tok) then(); };
      u.onerror = (e) => {
        if (walk !== w || w.tok !== tok) return;
        walkHush();
        walkPaint();
        if (e.error && e.error !== "interrupted" && e.error !== "canceled") showToast("Okuma durdu. Devam et düğmesine dokun.");
      };
      return u;
    });
    w.us.forEach((u) => speechSynthesis.speak(u));
    if (speechSynthesis.paused) speechSynthesis.resume();
  }
  function walkWait(ms, then) {
    const w = walk, tok = w.tok;
    w.timer = setTimeout(() => { w.timer = 0; if (walk === w && w.tok === tok) then(); }, ms);
  }
  function walkAsk() {
    const w = walk;
    if (w.i >= w.list.length) return walkDone();
    const x = w.list[w.i];
    w.tok++;
    clearTimeout(w.timer);
    speechSynthesis.cancel();
    w.on = true;
    w.step = "soru";
    walkPaint();
    walkSpeak(`${w.i + 1}. soru. ${walkSay(x.stem)}`, () => {
      w.step = "sus";
      walkPaint();
      walkWait(WALK_THINK, () => {
        w.step = "cevap";
        w.heard = Math.max(w.heard, w.i + 1);
        if (w.heard === 5) countGame(); // yarıda bırakılan yürüyüş de çalışmadır
        walkPaint();
        walkSpeak(`Cevap: ${walkSay(x.ansText)}`, () => walkWait(WALK_GAP, () => { w.i++; walkAsk(); }));
      });
    });
  }
  async function walkStart() {
    const w = walk;
    if (typeof lis !== "undefined" && lis && lis.playing) lisStop();
    if (!w.voice) {
      const lang = courseLang(w.slug), vs = await voicesReady(1500);
      if (walk !== w || w.on) return;
      w.voice = pickVoice(vs, lang);
      if (!w.voice) return showToast(`Bu cihazda ${langName(lang)} okuma sesi bulunamadı.`, "Nasıl eklerim?", () => { location.hash = "#/ses"; });
    }
    sessionBegin(); // yeni sürüm gelirse sayfa yürüyüşün ortasında yenilenmesin
    walkAsk();
    walkLock(true);
  }
  function walkPaint() {
    const w = walk, root = document.getElementById("walk-root");
    if (!root) return;
    const x = w.list[w.i], fresh = !w.on && !w.i && !w.step;
    const info = !w.on ? (fresh ? "Hazır" : "Duraklatıldı") : { soru: "Soru okunuyor", sus: "Sıra sende: 5 saniye", cevap: "Cevap" }[w.step];
    const had = root.contains(document.activeElement) && document.activeElement.dataset.walk;
    root.innerHTML = `<div class="q walk"><p class="rev-k">${w.i + 1}/${w.list.length} · ${info}</p>
      ${fresh ? `<p>Kulaklığını tak, Başlat'a dokun ve yürü.</p>` : `<div class="qt">${txtPlain(x.stem)}</div>${w.step === "cevap" ? `<p><b>Cevap:</b> ${txtPlain(x.ansText)}</p>` : ""}`}
      <div class="btn-row"><button class="btn" type="button" data-walk="play">${w.on ? "Duraklat" : fresh ? "Başlat" : "Devam et"}</button>
        ${fresh ? "" : `<button class="btn ghost" type="button" data-walk="next">Sonraki soru</button>`}
        <button class="btn ghost" type="button" data-walk="rate" aria-label="Okuma hızı">${String(study.lrate || 1).replace(".", ",")}×</button>
        ${w.heard ? `<button class="btn ghost" type="button" data-walk="end">Bitir</button>` : ""}</div></div>`;
    const act = {
      play: () => { if (w.on) { walkHush(); walkPaint(); } else walkStart(); },
      next: () => { w.i++; if (w.i >= w.list.length) walkDone(); else if (w.on) walkAsk(); else { w.step = "soru"; walkPaint(); } },
      rate: () => { study.lrate = LISTEN_RATES[(LISTEN_RATES.indexOf(study.lrate || 1) + 1) % LISTEN_RATES.length]; saveStudy(); if (w.on) walkAsk(); else walkPaint(); },
      end: () => walkDone(),
    };
    root.querySelectorAll("[data-walk]").forEach((b) => (b.onclick = act[b.dataset.walk]));
    const again = had && root.querySelector(`[data-walk="${had}"]`);
    if (again) again.focus({ preventScroll: true });
  }
  // Sitenin duymadığı cevap doğru sayılmaz; öğrenci yalnız bilemediklerini hata listesine ekler.
  function walkDone() {
    const w = walk, root = document.getElementById("walk-root");
    walkHush();
    if (!root) return;
    const list = w.list.slice(0, w.heard);
    root.innerHTML = `<div class="result pass game-result" id="walk-at" tabindex="-1"><p class="eyebrow">Yürüyüş bitti</p><h2>${list.length} soru dinledin</h2>
        <div class="btn-row"><button class="btn ghost on-dark" type="button" id="walk-again">Yeni yürüyüş</button><a class="btn ghost on-dark" href="#/hatalar">Hatalarım</a></div></div>
      ${list.length ? `<p class="muted small">Site seni duymadı, bu yüzden not vermez. Bilemediklerini işaretle; Hatalarım'a ve tekrara eklensin.</p>` : ""}
      ${list.map((x, i) => `<div class="q"><div class="qt">${txtPlain(x.stem)}</div><p><b>Cevap:</b> ${txtPlain(x.ansText)}</p>
        <div class="btn-row"><button class="btn ghost sm-mini" type="button" data-walk-miss="${i}">Bilemedim</button><a class="btn ghost sm-mini" href="${esc(x.href)}">Soruya git</a></div></div>`).join("")}`;
    root.querySelectorAll("[data-walk-miss]").forEach((b) => (b.onclick = () => {
      recordAnswer(list[+b.dataset.walkMiss].id, false, 1, "exam");
      b.disabled = true;
      b.textContent = "✓ Hatalarım'a eklendi";
      paintStudyBadges();
    }));
    root.querySelector("#walk-again").onclick = () => { walkNew(w.slug, w.n); root.scrollIntoView({ block: "start" }); };
    root.querySelector("#walk-at").focus({ preventScroll: true });
    root.scrollIntoView({ block: "start" });
  }
  function walkNew(slug, n) {
    walk = { slug, n, list: walkPick(slug, n), i: 0, heard: 0, step: "", on: false, tok: 0, timer: 0, lock: null, voice: null, us: [] };
    walkPaint();
  }
  function bindWalk(query) {
    if (!document.getElementById("walk-root")) return;
    const { c, n } = walkArgs(query);
    walkNew(c.slug, n);
  }
  // Ekran kapanıp açıldıysa kilit yeniden istenir; ses kesilmişse aynı soru baştan okunur.
  document.addEventListener("visibilitychange", () => {
    if (!walk || !walk.on || document.visibilityState !== "visible") return;
    walkLock(true);
    setTimeout(() => { if (walk && walk.on && !walk.timer && !speechSynthesis.speaking) walkAsk(); }, 400);
  });
