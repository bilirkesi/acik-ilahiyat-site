  // ---- transkript ------------------------------------------------------------
  function viewTranscript() {
    const done = passedCount(), total = CONFIG.totalCourses;
    const rows = COURSES.map((c, i) => {
      const r = progress[c.slug], s = courseStatus(c.slug);
      return `<tr><td>${esc(code(i))}</td><td><a href="#/course/${c.slug}">${esc(c.course)}</a>${byline(c) ? `<div class="muted" style="font-size:.82rem">${esc(byline(c))}</div>` : ""}</td>
        <td>${r ? pct(r.best) : "-"}</td><td>${r ? r.attempts : 0}</td><td><span class="badge ${s.cls}">${r ? (r.passed ? "Geçti" : "Devam ediyor") : "Başlanmadı"}</span></td></tr>`;
    }).join("");
    return `<p class="eyebrow">Akademik kayıt</p><h1>Transkriptiniz</h1>
      <p class="muted">İlerleme yalnızca bu tarayıcıda saklanır. Site verilerini temizlerseniz sıfırlanır. <a href="#/cevrimdisi?b=yedek">İlerlemenizi yedekleyin</a>.</p>
      <p class="muted small">Sıfırlama quiz sonuçlarını, günlük sayaçlarını ve girilen not puanlarını siler; vurgularınız, notlarınız ve sınav planınız korunur.</p>
      <div class="progress" aria-label="${total} dersten ${done} geçildi"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div>
      <p><strong>${total} dersten ${done}</strong> ders geçildi. ${done >= total && total ? `<a href="#/certificate">Belgenizi alın.</a>` : `Belgenizi açmak için ${total === 1 ? "bu dersi" : `tüm ${total} dersi`} geçin.`}</p>
      <div class="table-wrap"><table class="transcript"><thead><tr><th>Kod</th><th>Ders</th><th>En iyi puan</th><th>Deneme</th><th>Durum</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="btn-row" style="max-width:280px"><button class="btn ghost" id="reset">İlerlememi sıfırla</button></div>`;
  }
  function bindTranscript() {
    const b = document.getElementById("reset");
    if (!b) return;
    b.onclick = () => {
      if (b.dataset.armed) {
        progress = {}; save(progress);
        study = loadStudy();
        // Sonuçlar ve sayaçlar silinir; öğrencinin kendi içeriği (vurgular, notlar, kavram
        // kartları, kancalar, video notları, sınav planı) korunur.
        // Varsayılan nesneler kopyalanır: STUDY_DEFAULTS paylaşılan referans olmasın.
        const clone = (v) => (v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v);
        for (const k of ["cards", "days", "frozen", "log", "mocks", "games", "calib", "grades", "harf", "aud", "okuma", "karne", "cizgi"]) study[k] = clone(STUDY_DEFAULTS[k]);
        saveStudy(); route(); return;
      }
      b.dataset.armed = "1";
      b.textContent = "Tüm sonuçları silmek için tekrar tıklayın";
      setTimeout(() => { if (document.body.contains(b)) { delete b.dataset.armed; b.textContent = "İlerlememi sıfırla"; } }, 4000);
    };
  }

  // ---- özet (mobil uyumlu interaktif ders özeti) ---------------------------
  // İlerleme şeması: progress[slug] = { best, attempts, passed, lastAt, read: [bölüm no] }
  function readSet(slug) {
    const r = progress[slug];
    return new Set(Array.isArray(r && r.read) ? r.read : []);
  }
  function setRead(slug, n, on) {
    const rec = progress[slug] || (progress[slug] = { best: 0, attempts: 0, passed: false, read: [] });
    const s = new Set(rec.read || []);
    if (on && !s.has(n)) recordRead();
    if (on) s.add(n); else s.delete(n);
    rec.read = Array.from(s).sort((a, b) => a - b);
    save(progress);
  }
  const readCount = (c) => {
    const s = readSet(c.slug);
    return c.chapters.reduce((n, ch, i) => n + (s.has(i + 1) ? 1 : 0), 0);
  };

  // Rapordaki interaktif çalışma paneli: kavram kartları, karşılaştırma, akış, matris, sâikler, şecere, test.
  // Veri window.INTERACTIVE[slug] altında; bölüm panelleri d.chapters["n"] altındadır.
  // Etiketler ve matris satır başlığı veriden gelir (labels, matrix.rowTerm); gelmezse varsayılan kullanılır.
  function panelHTML(d, prefix) {
    const L = d.labels || {};
    // Yalnızca verisi olan görünümler sekmelenir; ilki açık başlar.
    const tabs = [
      ["kavramlar", L.concepts || "Kavramlar", (d.concepts || []).length > 0],
      ["karsilastirma", L.compare || "Karşılaştırma", !!(d.compare && d.compare.left && d.compare.right)],
      ["akis", L.timeline || "Tarihsel akış", (d.timeline || []).length > 0],
      ["matris", L.matrix || "Karşılaştırma matrisi", (d.matrix && d.matrix.rows || []).length > 0],
      ["sainler", L.factors || "İç ve dış sâikler", (d.factors && d.factors.items || []).length > 0],
      ["secere", L.tree || "Şecere", (d.tree || []).length > 0],
      ["test", L.quiz || "Pekiştirme testi", (d.quiz || []).length > 0],
    ].filter((t) => t[2]);
    if (!tabs.length && !(d.takeaways || []).length) return "";
    const tabbar = tabs.map(([id, label], i) => `<button class="sm-tab${i === 0 ? " active" : ""}" type="button" role="tab" aria-selected="${i === 0}" data-tab="${id}" aria-controls="${esc(prefix)}-${id}">${txtPlain(label)}</button>`).join("");

    const takeaways = (d.takeaways || []).length
      ? `<div class="sm-take"><p class="sm-label">Ana çıkarımlar</p><ul>${d.takeaways.map((k) => `<li><strong>${txtPlain(k.t)}:</strong> ${txtPlain(k.d)}</li>`).join("")}</ul></div>`
      : "";

    const first = tabs.length ? tabs[0][0] : "";
    const vis = (id) => (id === first ? "" : " hidden");
    const pane = (id, inner) => `<div class="sm-pane" data-pane="${id}" role="tabpanel" id="${esc(prefix)}-${id}"${vis(id)}>${inner}</div>`;

    const cards = (d.concepts || []).length
      ? pane("kavramlar", `<p class="sm-hint">Karta dokunup çevirin.</p>
           <div class="sm-cards">${d.concepts.map((k) => `<button class="k-card" type="button" aria-label="${esc(k.term)} kartını çevir"><span class="k-inner"><span class="k-face k-front">${txtPlain(k.term)}</span><span class="k-face k-back">${txtPlain(k.def)}</span></span></button>`).join("")}</div>`)
      : "";

    const cmp = d.compare && d.compare.left && d.compare.right
      ? pane("karsilastirma", `<div class="sm-compare">
           <div class="cmp-card cmp-a"><h4>${txtPlain(d.compare.left.title || "Din")}</h4><ul>${(d.compare.left.points || []).map((p) => `<li><strong>${txtPlain(p.k)}:</strong> ${txtPlain(p.v)}</li>`).join("")}</ul></div>
           <div class="cmp-card cmp-b"><h4>${txtPlain(d.compare.right.title || "Mezhep")}</h4><ul>${(d.compare.right.points || []).map((p) => `<li><strong>${txtPlain(p.k)}:</strong> ${txtPlain(p.v)}</li>`).join("")}</ul></div>
         </div>`)
      : "";

    const timeline = (d.timeline || []).length
      ? pane("akis", `<ol class="sm-timeline">${d.timeline.map((m, i) => `<li class="tl-item">
             <button class="tl-head" type="button" aria-expanded="false" aria-controls="tl-${esc(prefix)}-${i}">
               <span class="tl-year">${txtPlain(m.year)}</span><span class="tl-name">${txtPlain(m.name)}</span><span class="sm-caret" aria-hidden="true"></span>
             </button>
             <div class="tl-desc" id="tl-${esc(prefix)}-${i}" hidden>${txtPlain(m.desc)}</div>
           </li>`).join("")}</ol>`)
      : "";

    const matrix = d.matrix && (d.matrix.rows || []).length
      ? pane("matris", `<p class="sm-hint">${txtPlain(d.matrix.hint || "Karşılaştırmalı tablo. Mobilde tabloyu yana kaydırın.")}</p>
           <div class="table-wrap"><table class="sm-matrix">
             <thead><tr><th>${txtPlain(d.matrix.rowTerm || "Öğe")}</th>${d.matrix.axes.map((a) => `<th>${txtPlain(a)}</th>`).join("")}</tr></thead>
             <tbody>${d.matrix.rows.map((r) => `<tr><th scope="row">${txtPlain(r.label || r.school || "")}</th>${r.cells.map((cell) => `<td>${txtPlain(cell)}</td>`).join("")}</tr>`).join("")}</tbody>
           </table></div>`)
      : "";

    const factors = d.factors && (d.factors.items || []).length
      ? pane("sainler", `<div class="sm-chips sm-fchips" role="group" aria-label="Sâik filtresi">
             <button class="chip sm-fchip active" type="button" data-f="all" aria-pressed="true">Tümü</button>
             <button class="chip sm-fchip" type="button" data-f="ic" aria-pressed="false">İç sâikler</button>
             <button class="chip sm-fchip" type="button" data-f="dis" aria-pressed="false">Dış sâikler</button>
           </div>
           <ul class="sm-factors">${d.factors.items.map((f) => `<li class="sf-item" data-side="${esc(f.side)}">
             <span class="sf-tag sf-${esc(f.side)}">${f.side === "ic" ? "İç" : "Dış"}</span>
             <div><strong>${txtPlain(f.t)}</strong><p>${txtPlain(f.d)}</p></div>
           </li>`).join("")}</ul>`)
      : "";

    const tree = (d.tree || []).length
      ? pane("secere", `<p class="sm-hint">Detay için ekol kutusuna dokunun.</p>
           <div class="sm-tree" role="group" aria-label="Ekoller">${d.tree.map((n, i) => `<button class="tree-node" type="button" data-node="${i}" aria-pressed="false">${txtPlain(n.label)}</button>`).join("")}</div>
           <div class="tree-detail" data-tree-detail hidden></div>`)
      : "";

    const quiz = (d.quiz || []).length
      ? pane("test", (d.quiz).map((q, i) => `<div class="smq" data-smq="${i}">
             <p class="smq-q"><strong>${i + 1}.</strong> ${txtPlain(q.q)}</p>
             ${(q.options || []).map((o, j) => `<label class="smq-opt"><input type="radio" name="${esc(prefix)}-q${i}" value="${j}"><span>${txtPlain(o)}</span></label>`).join("")}
             <div class="smq-actions"><button class="btn ghost sm-mini smq-check" type="button">Kontrol et</button></div>
             <div class="smq-fb" hidden></div>
           </div>`).join(""))
      : "";

    return `<div class="sm-panel" data-panel="${esc(prefix)}" data-json="${esc(JSON.stringify(d))}">
      ${takeaways ? `<p class="sm-panel-title">${txtPlain(d.title || "İnteraktif çalışma paneli")}</p>${takeaways}` : ""}
      ${tabs.length > 1 ? `<div class="sm-tabs" role="tablist" aria-label="Panel görünümleri">${tabbar}</div>` : ""}
      ${cards}${cmp}${timeline}${matrix}${factors}${tree}${quiz}
    </div>`;
  }

  function interactivePanel(c) {
    const d = INTERACTIVE()[c.slug];
    return d ? panelHTML(d, "pnl-" + c.slug) : "";
  }
  function chapterPanel(c, n) {
    const d = INTERACTIVE()[c.slug];
    const ch = d && d.chapters && d.chapters[String(n)];
    return ch ? panelHTML(ch, `chp-${c.slug}-${n}`) : "";
  }

  // ---- interaktif bölüm raporu ---------------------------------------------
  // NotebookLM'in "Learning Overview" raporunun mantığı: çalışma notları başlıklarına göre
  // kısımlara ayrılır ve paneldeki her etkinlik (kavram kartı, test sorusu, akış, karşılaştırma,
  // matris, sâikler, şecere) metinde en çok geçtiği kısmın hemen altına yerleşir. Etkinlikler
  // kapalı kart olarak başlar, okur açınca çalışır. Hepsi data.js ve interactive.js'ten gelir,
  // bu yüzden çevrimdışı da çalışır.
  function splitNotes(text) {
    const parts = [];
    let cur = { title: "", lines: [] };
    for (const raw of String(text || "").split("\n")) {
      const line = raw.trim();
      const h = line.match(/^#{1,6}\s+(.+)$/) || line.match(/^\*\*([^*].*?)\*\*:?$/);
      if (h) {
        if (cur.title || cur.lines.some((l) => l.trim())) parts.push(cur);
        cur = { title: h[1].replace(/\*\*/g, "").trim(), lines: [] };
      } else cur.lines.push(raw);
    }
    if (cur.title || cur.lines.some((l) => l.trim())) parts.push(cur);
    return parts.map((p) => ({ title: p.title, body: p.lines.join("\n").trim() }));
  }

  // Bir etkinliği metnine en çok benzeyen kısma bağla (uzun kelimelerin kısımda geçme oranı).
  function bestSection(secTokens, text, fallback) {
    const words = [...new Set(tokenize(text).filter((w) => w.length >= 4))];
    if (!words.length) return fallback;
    let best = fallback, bestScore = 0;
    secTokens.forEach((set, i) => {
      let hit = 0;
      for (const w of words) if (set.has(w) || [...set].some((t) => t.length >= 5 && (t.startsWith(w) || w.startsWith(t)))) hit++;
      const score = hit / words.length;
      if (score > bestScore) { bestScore = score; best = i; }
    });
    return bestScore >= 0.34 ? best : fallback;
  }

  const ACT_KIND = {
    concepts: ["Kavram kartları", (d) => `${d.concepts.length} kart`],
    quiz: ["Kendini dene", (d) => `${d.quiz.length} soru`],
    compare: ["Karşılaştırma", (d) => `${d.compare.left.title || ""} / ${d.compare.right.title || ""}`],
    timeline: ["Tarihsel akış", (d) => `${d.timeline.length} adım`],
    matrix: ["Karşılaştırma matrisi", (d) => `${d.matrix.rows.length} satır`],
    factors: ["Sâikler", (d) => `${d.factors.items.length} etken`],
    tree: ["Şecere", (d) => `${d.tree.length} kol`],
  };

  function reportActivities(d, sections) {
    const secTokens = sections.map((s) => new Set(tokenize(s.title + " " + s.body)));
    const last = Math.max(0, sections.length - 1);
    const L = d.labels || {};
    const acts = [];
    const add = (kind, sec, data) => acts.push({ kind, sec, data });
    // Kartlar ve sorular tek tek dağıtılır; aynı kısma düşenler tek kartta toplanır.
    const spread = (kind, items, textOf) => {
      const groups = new Map();
      items.forEach((it, i) => {
        const fb = Math.min(last, Math.floor((i * sections.length) / items.length));
        const sec = bestSection(secTokens, textOf(it), fb);
        if (!groups.has(sec)) groups.set(sec, []);
        groups.get(sec).push(it);
      });
      groups.forEach((list, sec) => add(kind, sec, { labels: L, [kind]: list }));
    };
    if ((d.concepts || []).length) spread("concepts", d.concepts, (k) => k.term);
    // Sorular her zaman kısmın sonunda dursun diye en sona eklenir (aşağıda sıralanır).
    const whole = [
      ["compare", d.compare && d.compare.left && d.compare.right, (x) => [x.left.title, x.right.title, ...(x.left.points || []).map((p) => p.k), ...(x.right.points || []).map((p) => p.k)].join(" ")],
      ["timeline", (d.timeline || []).length, (x) => x.map((m) => m.name).join(" ")],
      ["matrix", d.matrix && (d.matrix.rows || []).length, (x) => x.rows.map((r) => r.label || r.school || "").join(" ") + " " + (x.axes || []).join(" ")],
      ["factors", d.factors && (d.factors.items || []).length, (x) => x.items.map((f) => f.t).join(" ")],
      ["tree", (d.tree || []).length, (x) => x.map((n) => n.label).join(" ")],
    ];
    whole.forEach(([kind, ok, textOf], i) => {
      if (!ok) return;
      const fb = Math.min(last, Math.round(((i + 1) * last) / (whole.length + 1)));
      add(kind, bestSection(secTokens, textOf(d[kind]), fb), { labels: L, [kind]: d[kind] });
    });
    if ((d.quiz || []).length) spread("quiz", d.quiz, (q) => q.q + " " + (q.options || [])[q.answer]);
    const order = { concepts: 0, compare: 1, timeline: 2, matrix: 3, factors: 4, tree: 5, quiz: 6 };
    return acts.sort((a, b) => a.sec - b.sec || order[a.kind] - order[b.kind]);
  }

  function activityHtml(act, prefix) {
    const [kindLabel, sub] = ACT_KIND[act.kind];
    const L = act.data.labels || {};
    const named = { concepts: L.concepts, quiz: L.quiz, compare: L.compare, timeline: L.timeline, matrix: L.matrix, factors: L.factors, tree: L.tree }[act.kind];
    return `<details class="rp-act" data-kind="${act.kind}">
      <summary><span class="rp-act-kind">${esc(named || kindLabel)}</span><span class="rp-act-sub">${esc(sub(act.data))}</span><span class="rp-act-cta" aria-hidden="true"></span></summary>
      <div class="rp-act-body">${panelHTML(act.data, prefix)}</div>
    </details>`;
  }

  function chapterReportHtml(c, n) {
    const ch = c.chapters[n - 1];
    const cites = chapterPastCites(c, n);
    if (!ch.notes) return `<h2>Çalışma notları</h2><div class="notes"><p class="muted">Bu bölümün çalışma notları henüz hazır değil.</p></div>`;
    const d = (INTERACTIVE()[c.slug] || {}).chapters || {};
    const data = d[String(n)] || {};
    const sections = splitNotes(ch.notes);
    const acts = reportActivities(data, sections);
    const id = (i) => `rp-${c.slug}-${n}-${i}`;
    const actsIn = (i) => acts.filter((a) => a.sec === i);
    const title = (s, i) => s.title || (i === 0 ? "Giriş" : `${i + 1}. kısım`);
    const toc = sections.length > 1 ? `<nav class="rp-toc" aria-label="Raporun ana hatları">
        <p class="rp-label">Ana hatlar</p>
        <ol>${sections.map((s, i) => {
          const k = actsIn(i).length;
          return `<li><button type="button" class="rp-goto" data-goto="${id(i)}"><span>${txtPlain(title(s, i))}</span>${k ? `<span class="rp-count">${k} etkinlik</span>` : ""}</button></li>`;
        }).join("")}</ol>
      </nav>` : "";
    const take = (data.takeaways || []).length
      ? `<div class="rp-take"><p class="rp-label">Ana çıkarımlar</p><ul>${data.takeaways.map((k) => `<li><strong>${txtPlain(k.t)}:</strong> ${txtPlain(k.d)}</li>`).join("")}</ul></div>`
      : "";
    const body = sections.map((s, i) => {
      const text = notesHtmlWithCites({ notes: s.body }, cites, c.slug);
      const head = sections.length > 1 || s.title ? `<h3 class="rp-h" id="${id(i)}" tabindex="-1">${ota(esc(title(s, i)))}</h3>` : "";
      // Notlar dersin dilinde yazildigi icin ekran okuyucu ve tireleme dili dogru olsun.
      return `<section class="rp-sec">${head}<div class="notes" lang="${c.language || "tr"}">${text}</div>${actsIn(i).map((a, j) => activityHtml(a, `${id(i)}-${a.kind}-${j}`)).join("")}</section>`;
    }).join("");
    const total = acts.length;
    const marks = markList(c.slug, n).length;
    return `<div class="rp" data-rp-total="${total}" data-slug="${c.slug}" data-n="${n}">
      <div class="rp-head">
        <h2>Bölüm raporu</h2>
        <p class="muted rp-lead">Çalışma notları kısımlara ayrıldı${total ? `; ${total} etkinlik ilgili kısmın altında. Açmak için karta dokunun.` : "."}</p>
        ${audioPlayerHtml(c, n)}
        ${listenBarHtml(c, n)}
        ${(data.concepts || []).length ? `<p class="rp-lead k-link" data-noprint><a href="#/kavram?ders=${encodeURIComponent(c.slug)}&bolum=${n}&calis=1">Bu bölümün ${data.concepts.length} kavramını desteyle çalış</a></p>` : ""}
        <p class="muted rp-lead mk-hint" data-noprint>Metni seçerek vurgulayabilir, not ekleyebilir, kavram kartı yapabilir ya da kelimeyi sözlük destesine atabilirsin.<span data-mark-count${marks ? "" : " hidden"}> Bu bölümde <b>${marks}</b> vurgun var · <a href="#/notlarim?ders=${encodeURIComponent(c.slug)}">Notlarım</a></span></p>
        ${c.okunus && "speechSynthesis" in window ? `<p class="muted rp-lead ota-hint">Altı noktalı Osmanlıca kelimelere dokununca okunuşunu dinleyebilirsin.</p>` : ""}
        ${total ? `<div class="rp-progress" aria-live="polite"><span class="rp-bar"><span style="width:0%"></span></span><span class="rp-done">0/${total} etkinlik açıldı</span></div>` : ""}
      </div>
      ${take}${toc}${body}
    </div>`;
  }

  function bindReport() {
    const rp = document.querySelector(".rp");
    if (!rp) return;
    const total = +rp.dataset.rpTotal || 0;
    const paint = () => {
      const done = rp.querySelectorAll(".rp-act.seen").length;
      const bar = rp.querySelector(".rp-bar > span"), lab = rp.querySelector(".rp-done");
      if (bar) bar.style.width = (total ? Math.round((done / total) * 100) : 0) + "%";
      if (lab) lab.textContent = `${done}/${total} etkinlik açıldı`;
    };
    rp.querySelectorAll(".rp-act").forEach((el) => el.addEventListener("toggle", () => {
      if (el.open) { el.classList.add("seen"); paint(); }
    }));
    rp.addEventListener("click", (e) => {
      const go = e.target.closest(".rp-goto");
      if (!go) return;
      const h = document.getElementById(go.dataset.goto);
      if (!h) return;
      h.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      h.focus({ preventScroll: true });
    });
  }

  // ---- vurgular ve notlar ------------------------------------------------------------
  // Bölüm raporunda (.rp .notes) seçilen metin sarı/yeşil vurgulanır, isteğe bağlı not ya da kavram
  // kartı eklenir. Vurgu paragraf sırasına değil metne bağlıdır: seçilen parça (q) ile öncesindeki ve
  // sonrasındaki birkaç harf (pre/suf) saklanır; notlar yeniden üretilse de parça bulunduğu sürece yerinde kalır.
  //   marks[id] = { id, s: slug, n, q, pre, suf, c: "y"|"g", note, k: { f, b } | null, t, u, del }
  // Silinen vurgu yedek birleştirmede geri gelmesin diye { id, del: 1, u } olarak kalır.
  // Vurgudan yapılan kart kavram destesine girer: kcards["slug:n:m<id>"].
  const MARK_CTX = 32;
  const markList = (slug, n) => Object.values(study.marks || {}).filter((m) => m && !m.del && m.q && (!slug || m.s === slug) && (!n || m.n === n));
  const markCardId = (m) => `${m.s}:${m.n}:m${m.id}`;
  // Not metnindeki düğümler: alıntı işaretleri ([n]) ve not simgeleri sayılmaz.
  function markIndex(roots) {
    const nodes = [];
    let text = "";
    for (const root of roots) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: (t) => (t.parentElement.closest(".inline-cite, .hl-ind") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
      });
      let block = null;
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        // Paragraf ve madde sınırı satır sonu sayılır: cümle ve bağlam paragrafı aşmasın.
        const bl = t.parentElement.closest("p, li, h3, h4, blockquote");
        if (block && bl !== block) text += "\n";
        block = bl;
        nodes.push({ t, a: text.length }); text += t.data;
      }
      text += "\n";
    }
    return { nodes, text };
  }
  function markOffset(ix, node, off) {
    if (node.nodeType === 3) {
      const x = ix.nodes.find((y) => y.t === node);
      return x ? x.a + off : -1;
    }
    // Seçim bir öğenin sınırında: o noktadan sonra gelen ilk metin düğümünün başı.
    const r = document.createRange();
    r.setStart(node, off);
    const x = ix.nodes.find((y) => r.comparePoint(y.t, 0) >= 0);
    return x ? x.a : ix.text.length;
  }
  // Saklanan parçayı metinde bulur: aynı parça birden çok yerde geçiyorsa öncesi ve sonrası en çok tutan.
  function markLocate(text, m) {
    let best = -1, score = -1;
    for (let i = text.indexOf(m.q); i >= 0; i = text.indexOf(m.q, i + 1)) {
      let s = 0;
      const pre = text.slice(Math.max(0, i - MARK_CTX), i), suf = text.slice(i + m.q.length, i + m.q.length + MARK_CTX);
      for (let j = 1; j <= Math.min(pre.length, (m.pre || "").length) && pre[pre.length - j] === m.pre[m.pre.length - j]; j++) s++;
      for (let j = 0; j < Math.min(suf.length, (m.suf || "").length) && suf[j] === m.suf[j]; j++) s++;
      if (s > score) { score = s; best = i; }
    }
    return best;
  }
  function markWrap(roots, m) {
    const ix = markIndex(roots);
    const a = markLocate(ix.text, m);
    if (a < 0) return false;
    const b = a + m.q.length;
    let last = null;
    for (const x of ix.nodes) {
      const s = Math.max(a, x.a), e = Math.min(b, x.a + x.t.data.length);
      if (s >= e || !x.t.data.slice(s - x.a, e - x.a).trim()) continue;
      let t = x.t;
      if (e - x.a < t.data.length) t.splitText(e - x.a);
      if (s > x.a) t = t.splitText(s - x.a);
      const el = document.createElement("mark");
      el.className = "hl hl-" + (m.c === "g" ? "g" : "y");
      el.dataset.mk = m.id;
      t.replaceWith(el);
      el.appendChild(t);
      last = el;
    }
    if (last && (m.note || m.k)) {
      const ind = document.createElement("button");
      ind.type = "button";
      ind.className = "hl-ind";
      ind.dataset.mk = m.id;
      ind.setAttribute("aria-label", m.note ? "Notu göster" : "Kavram kartı");
      ind.textContent = m.note ? "✎" : "◆";
      last.after(ind);
    }
    return !!last;
  }
  function paintMarks(roots, slug, n) {
    roots = roots.filter(Boolean);
    if (!roots.length) return;
    roots.forEach((r) => {
      r.querySelectorAll(".hl-ind").forEach((x) => x.remove());
      r.querySelectorAll("mark.hl").forEach((x) => { x.replaceWith(...x.childNodes); });
      r.normalize();
    });
    markList(slug, n).sort((x, y) => x.t - y.t).forEach((m) => markWrap(roots, m));
  }
  function saveMark(m) {
    const marks = study.marks || (study.marks = {});
    m.u = Date.now();
    marks[m.id] = m;
    if (m.k && m.k.f && m.k.b) {
      const kc = study.kcards || (study.kcards = {});
      if (!kc[markCardId(m)]) kc[markCardId(m)] = { s: 0, d: 0, due: 0, last: 0, reps: 0, lapses: 0, ivl: 0 };
    }
    saveStudy();
  }
  function dropMark(id) {
    const m = (study.marks || {})[id];
    if (!m) return;
    if (study.kcards) delete study.kcards[markCardId(m)];
    study.marks[id] = { id, del: 1, u: Date.now() };
    saveStudy();
  }
  // Vurgunun geçtiği cümle: kart arka yüzü için.
  function markSentence(text, a, b) {
    let s = a, e = b;
    while (s > 0 && !/[.!?…\n]/.test(text[s - 1])) s--;
    while (e < text.length && !/[.!?…\n]/.test(text[e])) e++;
    return text.slice(s, Math.min(text.length, e + 1)).replace(/\s+/g, " ").trim();
  }

  // Seçim çubuğu: ekranın altında sabit (telefonun kendi kopyala menüsüyle çakışmaz).
  let hlSel = null, hlCur = null, hlBarTouch = 0;
  function hlBar() {
    let bar = document.getElementById("hl-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "hl-bar";
      bar.className = "hl-bar";
      bar.setAttribute("role", "toolbar");
      bar.setAttribute("aria-label", "Vurgu");
      bar.hidden = true;
      document.body.appendChild(bar);
      // Düğmeye basınca seçim kaybolmasın (masaüstü); telefonda seçim zaten hlSel'de saklı.
      bar.addEventListener("mousedown", (e) => { if (e.target.closest("button")) e.preventDefault(); });
      bar.addEventListener("pointerdown", () => { hlBarTouch = Date.now(); });
      bar.addEventListener("click", hlAction);
    }
    return bar;
  }
  function hlHide() {
    const bar = document.getElementById("hl-bar");
    if (bar) bar.hidden = true;
    hlSel = null; hlCur = null;
  }
  function hlShowNew() {
    const bar = hlBar();
    hlCur = null;
    bar.innerHTML = `<span class="hl-k">Seçimi</span>
      <button type="button" class="hl-sw hl-y" data-hl="y">Sarı</button>
      <button type="button" class="hl-sw hl-g" data-hl="g">Yeşil</button>
      <button type="button" class="hl-b" data-hl="note">Not ekle</button>
      <button type="button" class="hl-b" data-hl="card">Kart yap</button>
      <button type="button" class="hl-b" data-hl="word">Kelime</button>
      <button type="button" class="hl-x" data-hl="close" aria-label="Kapat">×</button>`;
    bar.hidden = false;
  }
  function hlShowMark(m) {
    const bar = hlBar();
    hlSel = null; hlCur = m;
    bar.innerHTML = `${m.note ? `<p class="hl-note-text">${esc(m.note)}</p>` : ""}
      <button type="button" class="hl-sw hl-${m.c === "g" ? "y" : "g"}" data-hl="${m.c === "g" ? "y" : "g"}">${m.c === "g" ? "Sarı yap" : "Yeşil yap"}</button>
      <button type="button" class="hl-b" data-hl="note">${m.note ? "Notu düzenle" : "Not ekle"}</button>
      <button type="button" class="hl-b" data-hl="card">${m.k ? "Kartı düzenle" : "Kart yap"}</button>
      <button type="button" class="hl-b hl-del" data-hl="del">Sil</button>
      <button type="button" class="hl-x" data-hl="close" aria-label="Kapat">×</button>`;
    bar.hidden = false;
  }
  function hlRoots() {
    return [...document.querySelectorAll(".rp .notes")];
  }
  function hlCtx() {
    const rp = document.querySelector(".rp");
    return rp ? { slug: rp.dataset.slug, n: +rp.dataset.n } : null;
  }
  function hlRepaint() {
    const ctx = hlCtx();
    if (ctx) paintMarks(hlRoots(), ctx.slug, ctx.n);
    const cnt = document.querySelector("[data-mark-count]");
    if (cnt && ctx) {
      const k = markList(ctx.slug, ctx.n).length;
      cnt.hidden = !k;
      cnt.querySelector("b").textContent = k;
    }
  }
  function hlNewMark(color) {
    const ctx = hlCtx();
    if (!hlSel || !ctx) return null;
    const m = Object.assign({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), s: ctx.slug, n: ctx.n, c: color || "y", note: "", k: null, t: Date.now() }, hlSel);
    window.getSelection().removeAllRanges();
    return m;
  }
  function hlAction(e) {
    const b = e.target.closest("[data-hl]");
    if (!b) return;
    const act = b.dataset.hl;
    if (act === "close") { window.getSelection().removeAllRanges(); return hlHide(); }
    if (act === "y" || act === "g") {
      if (hlCur) { hlCur.c = act; saveMark(hlCur); }
      else { const m = hlNewMark(act); if (m) saveMark(m); }
      hlHide(); hlRepaint(); return;
    }
    if (act === "del" && hlCur) { dropMark(hlCur.id); hlHide(); hlRepaint(); showToast("Vurgu silindi."); return; }
    if (act === "word") {
      const ctx = hlCtx();
      const term = hlCur ? hlCur.q : (hlSel && hlSel.q) || "";
      const sentence = ctx && term ? glossSentence(term) : "";
      hlHide();
      if (ctx && term) glossDialog(term, ctx.slug, ctx.n, sentence);
      return;
    }
    const m = hlCur || hlNewMark("y");
    if (!m) return hlHide();
    hlHide();
    if (act === "note") markNoteDialog(m);
    if (act === "card") markCardDialog(m);
  }
  // Modal diyaloğu dışına dokununca (ya da Esc / Android geri ile) kapat. closedby="any" destekleyen
  // tarayıcıda bunu tarayıcı yapar (Modern Web Guidance: light-dismiss-a-dialog). Desteklemeyende
  // tıklama diyalog kutusunun dışına düştüyse kapat: e.target === dlg tek başına kutunun kendi iç
  // boşluğuna dokunmayı da "dışarı" sayardı.
  function lightDismiss(dlg) {
    if ("closedBy" in HTMLDialogElement.prototype) { dlg.closedBy = "any"; return; }
    dlg.addEventListener("click", (e) => {
      if (e.target !== dlg) return;
      const r = dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close("cancel");
    });
  }
  function markDialog(html, onSave) {
    let dlg = document.getElementById("mk-dlg");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "mk-dlg";
      dlg.className = "dlg";
      dlg.setAttribute("aria-labelledby", "mk-h");
      document.body.appendChild(dlg);
      lightDismiss(dlg);
    }
    dlg.innerHTML = `<form method="dialog" class="pd mk-form">${html}
      <div class="btn-row"><button class="btn" value="ok">Kaydet</button><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button></div></form>`;
    dlg.onclose = () => { if (dlg.returnValue === "ok") { onSave(dlg.querySelector("form")); hlRepaint(); } };
    dlg.returnValue = ""; // dışarı dokunma / Esc dönüş değeri vermez: önceki "ok" kalırsa kaydetmiş sayılırdı
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
    const first = dlg.querySelector("textarea, input");
    if (first) first.focus();
  }
  function markNoteDialog(m) {
    markDialog(`<h2 id="mk-h">Not</h2>
      <blockquote class="mk-q hl-${m.c === "g" ? "g" : "y"}">${esc(m.q)}</blockquote>
      <label class="mk-f"><span>Kendi sözlerinle</span><textarea name="note" rows="4" maxlength="1000" placeholder="Örneğin: sınavda karıştırdığım yer, kısaltma, örnek">${esc(m.note || "")}</textarea></label>`,
      (f) => { m.note = f.note.value.trim(); saveMark(m); showToast(m.note ? "Not kaydedildi. Hepsi Notlarım sayfasında." : "Vurgu kaydedildi."); });
  }
  function markCardDialog(m) {
    const short = m.q.length <= 60;
    const front = m.k ? m.k.f : short ? m.q.replace(/\s+/g, " ").trim() : "";
    const back = m.k ? m.k.b : short ? (m.ctx || m.q) : m.q.replace(/\s+/g, " ").trim();
    markDialog(`<h2 id="mk-h">Kavram kartı</h2>
      <p class="muted small">Kart, bu bölümün kavram destesine eklenir ve aralıklı tekrarla sorulur.</p>
      <label class="mk-f"><span>Ön yüz: kavram ya da soru</span><input name="f" required maxlength="160" value="${esc(front)}" placeholder="Örneğin: Mudanya Mütarekesi ne zaman imzalandı?"></label>
      <label class="mk-f"><span>Arka yüz: cevap</span><textarea name="b" required rows="4" maxlength="1000">${esc(back)}</textarea></label>`,
      (f) => {
        const fv = f.f.value.trim(), bv = f.b.value.trim();
        if (!fv || !bv) return;
        m.k = { f: fv, b: bv };
        saveMark(m);
        showToast("Kart kavram destesine eklendi.", "Desteyi aç", () => { location.hash = `#/kavram?ders=${encodeURIComponent(m.s)}&bolum=${m.n}&calis=1`; });
      });
  }
  function bindMarks(query) {
    const roots = hlRoots();
    const ctx = hlCtx();
    if (!roots.length || !ctx) return;
    hlRepaint();
    if (query && query.vurgu) {
      const el = document.querySelector(`mark.hl[data-mk="${CSS.escape(query.vurgu)}"]`);
      if (el) { el.classList.add("hl-flash"); setTimeout(() => el.scrollIntoView({ block: "center" }), 60); }
    }
  }
  document.addEventListener("click", (e) => {
    const t = e.target.closest("mark.hl, .hl-ind");
    if (!t || !t.closest(".rp")) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    const m = (study.marks || {})[t.dataset.mk];
    if (m && !m.del) hlShowMark(m);
  });
  let hlTimer = 0;
  document.addEventListener("selectionchange", () => {
    clearTimeout(hlTimer);
    hlTimer = setTimeout(() => {
      const sel = window.getSelection();
      const bar = document.getElementById("hl-bar");
      if (!sel || sel.isCollapsed || !sel.rangeCount) {
        // Telefonda çubuğa dokunmak seçimi siler: o dokunuşta çubuk açık kalsın.
        if (bar && !bar.hidden && !hlCur && Date.now() - hlBarTouch > 800) { bar.hidden = true; hlSel = null; }
        return;
      }
      const r = sel.getRangeAt(0);
      const roots = hlRoots();
      const inside = (node) => roots.some((x) => x.contains(node));
      if (!roots.length || !inside(r.startContainer) || !inside(r.endContainer)) return;
      const ix = markIndex(roots);
      let a = markOffset(ix, r.startContainer, r.startOffset), b = markOffset(ix, r.endContainer, r.endOffset);
      if (a < 0 || b <= a) return;
      while (a < b && /\s/.test(ix.text[a])) a++;
      while (b > a && /\s/.test(ix.text[b - 1])) b--;
      const q = ix.text.slice(a, b);
      if (q.length < 2 || q.length > 1500) return;
      hlSel = { q, pre: ix.text.slice(Math.max(0, a - MARK_CTX), a), suf: ix.text.slice(b, b + MARK_CTX), ctx: markSentence(ix.text, a, b) };
      hlShowNew();
    }, 180);
  });
  window.addEventListener("hashchange", hlHide);

  // ---- #/course/<slug>/sozluk: kelime destesi ------------------------------------------
  // Öğrenci okurken seçtiği kelimeyi kendi anlamıyla desteye atar; tekrar Leitner kutularıyla
  // yürür. Bir kutuyu geçen kelime 3, 7, 16 ve 35 güne yayılır, bilinmeyen en alta döner.
  const GLOSS_STEPS = [0, 1, 3, 7, 16, 35]; // gün
  const GLOSS_KEY = (w) => String(w || "").trim().toLocaleLowerCase("tr").replace(/\s+/g, " ");
  function glossDeck(slug) {
    return (study.gloss && study.gloss[slug]) || [];
  }
  function glossDue(slug, now) {
    const t = now || Date.now();
    return glossDeck(slug).filter((x) => (x.due || 0) <= t);
  }
  // Ders ders deste özeti ve tek satır işaretlemesi: masa kartı ile üst çubuk menüsü buradan okur.
  function glossCourses(now) {
    return COURSES.map((c) => ({ c, due: glossDue(c.slug, now).length, total: glossDeck(c.slug).length }))
      .filter((x) => x.total);
  }
  function glossRowHtml(x, cls) {
    const name = esc(x.c.subject);
    const meta = `${x.due ? `${x.due} sırada` : "bugün yok"} · ${x.total} kelime`;
    return `<a${cls ? ` class="${cls}"` : ""} href="#/course/${x.c.slug}/sozluk"><b>${name}</b><span>${meta}</span></a>`;
  }
  function glossNext(item, rating) {
    const box = Math.max(0, Math.min(GLOSS_STEPS.length - 1, item.box || 0));
    item.seen = (item.seen || 0) + 1;
    if (rating === "again") {
      item.box = 0;
      item.lapses = (item.lapses || 0) + 1;
      item.due = Date.now();
      return item;
    }
    if (rating === "hard") item.box = Math.max(0, box - 1);
    else if (rating === "easy") item.box = Math.min(GLOSS_STEPS.length - 1, box + 2);
    else item.box = Math.min(GLOSS_STEPS.length - 1, box + 1);
    item.due = addDays(Date.now(), GLOSS_STEPS[item.box]);
    return item;
  }
  function saveGlossItem(slug, item) {
    const gloss = study.gloss || (study.gloss = {});
    const deck = gloss[slug] || (gloss[slug] = []);
    const key = GLOSS_KEY(item.w);
    const i = deck.findIndex((x) => GLOSS_KEY(x.w) === key);
    if (i >= 0) deck[i] = Object.assign(deck[i], item);
    else deck.push(item);
    saveStudy();
    return deck;
  }
  // Seçilen kelimenin geçtiği cümle: vurgu çubuğu görünürken okunur, sözlükte bağlam olarak saklanır.
  function glossSentence(term) {
    const sel = window.getSelection();
    let node = sel && sel.anchorNode;
    while (node && node.nodeType !== 1) node = node.parentNode;
    const block = node && node.closest && node.closest("p, li, blockquote, td, dd, .notes");
    const text = block ? block.textContent.replace(/\s+/g, " ") : "";
    const t = String(term || "").trim().toLowerCase();
    if (!text || !t) return "";
    const hit = (text.match(/[^.!?]+[.!?]*/g) || []).find((s) => s.toLowerCase().includes(t));
    return (hit || "").trim().slice(0, 240);
  }

  // Okurken seçilen kelime: çubuktan açılır, kelime hazır gelir, anlamı öğrenci yazar.
  function glossDialog(term, slug, n, sentence) {
    const known = glossDeck(slug).find((x) => GLOSS_KEY(x.w) === GLOSS_KEY(term));
    markDialog(`<h2 id="mk-h">Sözlüğe kelime ekle</h2>
      <p class="muted small">Kelime bu dersin destesine girer ve aralıklı tekrarla sorulur. Anlamı kendi cümlelerinle yaz.</p>
      <label class="mk-f"><span>Kelime</span><input name="w" required maxlength="80" value="${esc(term || "")}"></label>
      <label class="mk-f"><span>Anlamı</span><input name="m" maxlength="200" value="${esc(known && known.m ? known.m : "")}" placeholder="Türkçe karşılığı ya da kısa tanımı"></label>`,
      (f) => {
        const w = f.w.value.trim();
        if (!w) return;
        saveGlossItem(slug, Object.assign({}, known || {}, {
          w, m: f.m.value.trim(), src: n || (known && known.src) || 0,
          ch: n || (known && known.ch) || 0,
          ctx: String(sentence || (known && known.ctx) || "").slice(0, 240),
          box: (known && known.box) || 0, due: Date.now(),
          t: (known && known.t) || Date.now(), seen: (known && known.seen) || 0,
          lapses: (known && known.lapses) || 0,
        }));
        showToast(known ? "Kelime güncellendi." : "Kelime desteye eklendi.", "Desteyi aç", () => { location.hash = `#/course/${slug}/sozluk`; });
      });
  }
  function glossAddHtml(c) {
    return `<form class="gl-add" data-gl-add>
      <h2>Kelime ekle</h2>
      <div class="gl-add-row">
        <label class="field"><span>Kelime</span><input name="w" required maxlength="80" lang="${c.language || "tr"}" placeholder="${c.language === "en" ? "Örn. failover" : "Örn. istiare"}"></label>
        <label class="field"><span>Anlamı</span><input name="m" maxlength="200" placeholder="Kendi cümlenle"></label>
        <button class="btn" type="submit">Ekle</button>
      </div>
    </form>`;
  }
  // Sınav plânı kapsamındaki bölümün kelimeleri önce sorulur: sınav yaklaşırken deste o derse döner.
  function glossInPlan(slug, ch) {
    const plan = activePlan();
    const units = plan && plan.units[slug];
    return !!units && !!ch && units.includes(ch);
  }

  // Sıradaki kelime: sınav kapsamındakiler önce, sonra en eski tekrar; kapsam listesi de döner (sayaç için).
  function glossPick(due, slug) {
    const planned = due.filter((x) => glossInPlan(slug, x.ch));
    const cur = due.slice().sort((a, b) => (planned.includes(b) ? 1 : 0) - (planned.includes(a) ? 1 : 0)
      || (a.due || 0) - (b.due || 0) || (a.t || 0) - (b.t || 0))[0];
    return { planned, cur };
  }

  function viewGloss(c) {
    const deck = glossDeck(c.slug);
    const due = glossDue(c.slug);
    const head = `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / Sözlük</p>
      <p class="eyebrow">${esc(c.course)} · Kelime destesi</p>
      <h1>Sözlük destesi</h1>`;
    if (!deck.length) {
      return `${head}
        <p class="lead muted">Okurken seçtiğin kelimeyi bu desteye atarsın; site onu artan aralıklarla sorar. İlk kelimeni aşağıdan ekle ya da bir bölümde metni seçip çubuktan <b>Kelime</b>'ye dokun.</p>
        ${glossAddHtml(c)}
        <div class="desk-card empty-state"><h3>Deste boş</h3>
        <p class="muted">${c.language === "en" ? "İngilizce metinde anlamadığın terimi seç, Türkçe karşılığını yaz." : "Anlamını karıştırdığın terimi seç, kısa bir tanım yaz."}</p>
        <div class="btn-row"><a class="btn ghost" href="#/course/${c.slug}/chapter/1">İlk bölüme git</a></div></div>`;
    }
    const now = Date.now();
    const { planned, cur } = glossPick(due, c.slug);
    const boxes = GLOSS_STEPS.map((_, i) => deck.filter((x) => (x.box || 0) === i).length);
    const card = cur ? `<div class="sw-track sw-gl" data-r="İyi" data-l="Bilmiyorum"><section class="gl-card sw-content" data-gl-w="${esc(cur.w)}">
        <p class="gl-kicker">${due.length} kelime sırada${planned.length ? ` · ${planned.length} tanesi sınav kapsamında` : ""}</p>
        <p class="gl-front" lang="${c.language || "tr"}">${esc(cur.w)}</p>
        ${Number(cur.src) > 0 ? `<p class="muted small">${Number(cur.src)}. bölümden</p>` : ""}
        ${cur.ctx ? `<blockquote class="gl-ctx">${esc(cur.ctx)}</blockquote>` : ""}
        ${Number(cur.ch) > 0 ? `<p class="muted small"><a href="#/course/${c.slug}/chapter/${Number(cur.ch)}">Bağlamı bölümde aç</a></p>` : ""}
        <div class="gl-reveal" hidden>
          <p class="gl-back" lang="tr">${cur.m ? esc(cur.m) : '<span class="muted">Anlam yazmamışsın.</span>'}</p>
          <div class="btn-row">
            <button type="button" class="btn ghost" data-gl-rate="again">Bilmiyorum</button>
            <button type="button" class="btn ghost" data-gl-rate="hard">Zor</button>
            <button type="button" class="btn" data-gl-rate="good">İyi</button>
            <button type="button" class="btn ghost" data-gl-rate="easy">Kolay</button>
          </div>
          ${SWIPE_HINT.replace("Bilemedim", "Bilmiyorum")}
        </div>
        <div class="btn-row gl-start"><button type="button" class="btn" data-gl-show>Anlamı göster</button></div>
      </section></div>` : `<section class="desk-card"><h3>Bugünlük bitti</h3><p class="muted">Tekrarı gelmiş kelime yok. Yeni kelime ekleyebilir ya da okumaya dönebilirsin.</p></section>`;
    const rows = deck.slice().sort((a, b) => (a.box || 0) - (b.box || 0) || (a.due || 0) - (b.due || 0)).map((x) => {
      const due = Number(x.due) || 0, box = Number(x.box) || 0, src = Number(x.src) || 0, seen = Number(x.seen) || 0;
      const when = due <= now ? "şimdi" : fmtDay(dayKey(due));
      return `<li class="gl-row">
        <div><b lang="${c.language || "tr"}">${esc(x.w)}</b>${x.m ? ` <span class="muted">· ${esc(x.m)}</span>` : ""}
        <div class="muted small">Kutu ${box + 1} · ${when}${src ? ` · ${src}. bölüm` : ""}${seen ? ` · ${seen} tekrar` : " · yeni"}</div></div>
        <button type="button" class="btn ghost sm-mini" data-gl-del="${esc(x.w)}">Sil</button>
      </li>`;
    }).join("");
    return `${head}
      <p class="lead muted">${deck.length} kelime. ${due.length ? `<b>${due.length}</b> tanesi bugün sırada.` : "Bugün sırada kelime yok."} Yanlış bildiğin kelime başa döner; iyi bildiklerin 3, 7, 16 ve 35 güne yayılır.</p>
      ${card}
      ${glossAddHtml(c)}
      <h2>Tüm kelimeler</h2>
      <ul class="gl-list">${rows}</ul>
      <p class="muted small">Kutular: ${boxes.map((n, i) => `${i + 1}. kutu ${n}`).join(" · ")}</p>`;
  }
  function bindGloss(c) {
    const form = app.querySelector("[data-gl-add]");
    if (form) form.onsubmit = (e) => {
      e.preventDefault();
      const w = form.w.value.trim();
      if (!w) return;
      const known = glossDeck(c.slug).find((x) => GLOSS_KEY(x.w) === GLOSS_KEY(w));
      saveGlossItem(c.slug, Object.assign({}, known || {}, {
        w, m: form.m.value.trim(), src: (known && known.src) || 0,
        box: (known && known.box) || 0, due: Date.now(),
        t: (known && known.t) || Date.now(), seen: (known && known.seen) || 0,
        lapses: (known && known.lapses) || 0,
      }));
      route();
    };
    const card = app.querySelector(".gl-card");
    if (card) {
      const w = card.dataset.glW;
      const show = card.querySelector("[data-gl-show]");
      let unswipe = () => {};
      if (show) show.onclick = () => {
        card.querySelector(".gl-reveal").hidden = false;
        card.querySelector(".gl-start").hidden = true;
        unswipe = swipeRate(card.closest(".sw-track"), (dir) => card.querySelector(`[data-gl-rate="${dir === "right" ? "good" : "again"}"]`).click());
      };
      card.querySelectorAll("[data-gl-rate]").forEach((b) => (b.onclick = () => {
        unswipe();
        const item = glossDeck(c.slug).find((x) => GLOSS_KEY(x.w) === GLOSS_KEY(w));
        if (item) {
          glossNext(item, b.dataset.glRate);
          // Tekrar edilen kelime de günün aktivitesidir: seri ve günlük özet bunu sayar.
          const key = dayKey(Date.now()), wasActive = isActive(key);
          const day = dayRec(key);
          day.gl = (day.gl || 0) + 1;
          saveStudy();
          afterActivity(wasActive, key);
        }
        route();
      }));
    }
    app.querySelectorAll("[data-gl-del]").forEach((b) => (b.onclick = () => {
      if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Emin misin?"; return; }
      const key = GLOSS_KEY(b.dataset.glDel);
      study.gloss[c.slug] = glossDeck(c.slug).filter((x) => GLOSS_KEY(x.w) !== key);
      saveStudy();
      route();
    }));
  }

  // ---- #/notlarim: tüm vurgular ve notlar ----------------------------------------------
  function viewMarks(query) {
    const all = markList();
    const slug = bySlug[query.ders] ? query.ders : "";
    const head = `<p class="crumbs"><a href="#/calisma">Çalışma masan</a> / Notlarım</p>
      <p class="eyebrow">Kendi notların</p><h1>Notlarım</h1>`;
    if (!all.length) return `${head}<div class="desk-card empty-state"><h3>Henüz vurgun yok</h3>
      <p class="muted">Bir bölüm raporunda metni seç (telefonda kelimeye basılı tut). Ekranın altında çıkan çubuktan sarı ya da yeşil vurgula, not ekle ya da kavram kartı yap. Hepsi burada derse ve bölüme göre toplanır.</p>
      <div class="btn-row"><a class="btn" href="#/">Derslere git</a></div></div>${hooksHtml("")}`;
    const counts = {};
    all.forEach((m) => { if (bySlug[m.s]) counts[m.s] = (counts[m.s] || 0) + 1; });
    const shown = all.filter((m) => bySlug[m.s] && (!slug || m.s === slug));
    const groups = new Map();
    shown.sort((x, y) => (x.s === y.s ? x.n - y.n || x.t - y.t : COURSES.indexOf(bySlug[x.s]) - COURSES.indexOf(bySlug[y.s])))
      .forEach((m) => { const k = m.s + ":" + m.n; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); });
    let lastSlug = "";
    const body = [...groups.values()].map((list) => {
      const c = bySlug[list[0].s], n = list[0].n, ch = c.chapters[n - 1];
      const courseHead = c.slug !== lastSlug ? `<h2 class="mk-course">${esc(c.subject)}</h2>` : "";
      lastSlug = c.slug;
      return `${courseHead}<section class="mk-ch">
        <h3><a href="#/course/${c.slug}/chapter/${n}">${n}. ${esc(ch ? ch.title : "Bölüm")}</a></h3>
        <ul class="mk-list">${list.map((m) => `<li class="mk-item">
          <blockquote class="mk-q hl-${m.c === "g" ? "g" : "y"}">${esc(m.q)}</blockquote>
          ${m.note ? `<p class="mk-note">${esc(m.note)}</p>` : ""}
          ${m.k ? `<p class="mk-card"><span class="badge">Kart</span> <b>${esc(m.k.f)}</b> · ${esc(m.k.b)}</p>` : ""}
          <p class="mk-meta" data-noprint><a href="#/course/${c.slug}/chapter/${n}?vurgu=${encodeURIComponent(m.id)}">Bölümde gör</a>
            <button type="button" class="btn ghost sm-mini" data-mk-del="${esc(m.id)}">Sil</button></p>
        </li>`).join("")}</ul>
      </section>`;
    }).join("");
    const cards = shown.filter((m) => m.k).length;
    return `${head}<p class="lead muted">${all.length} vurgu${cards ? `, ${cards} tanesinden kavram kartı yapıldı` : ""}. Yazdır düğmesiyle bu sayfayı kâğıda ya da PDF'e alabilirsin; vurgular yedek koduna dahildir.</p>
      ${courseFilterHtml("notlarim", slug, counts)}
      ${body}${hooksHtml(slug)}`;
  }
  function bindMarksPage() {
    app.querySelectorAll("[data-mk-del]").forEach((b) => (b.onclick = () => {
      if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Silmek için tekrar dokun"; return; }
      dropMark(b.dataset.mkDel);
      route();
    }));
  }
  function marksDeskHtml() {
    const k = markList().length;
    return `<a class="desk-card desk-action" href="#/notlarim">
      <span class="desk-k">Notlarım</span>
      <b class="desk-n">${k}</b>
      <span>${k ? "vurgu ve not, derse göre toplu" : "bölüm raporunda metni seçerek vurgula ve not al"}</span>
      <span class="btn ghost">${k ? "Notlarıma bak" : "Nasıl yapılır?"}</span>
    </a>`;
  }

  // Okuma sesi: dersin diline göre seçilir. Türkçe derslerde Türkçe, İngilizce derste İngilizce
  // ses kullanılır. Önce cihazda kurulu (localService) ses seçilir, o internetsiz de çalışır.
  const SPEECH_TAG = { tr: "tr-TR", en: "en-US" };
  // Cihazdaki sesler asenkron yüklenir: getVoices() ilk çağrıda boş liste döner. Ses hazır olana
  // kadar beklenir, yoksa doğru dildeki ses bulunamaz ve tarayıcı varsayılan sese düşer.
  let voicesWait = null;
  function voicesReady(timeout) {
    const vs = speechSynthesis.getVoices();
    if (vs.length) return Promise.resolve(vs);
    if (voicesWait) return voicesWait;
    voicesWait = new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (speechSynthesis.removeEventListener) speechSynthesis.removeEventListener("voiceschanged", finish);
        resolve(speechSynthesis.getVoices());
      };
      if (speechSynthesis.addEventListener) speechSynthesis.addEventListener("voiceschanged", finish);
      setTimeout(finish, timeout || 1500);
    }).then((v) => { voicesWait = null; return v; });
    return voicesWait;
  }
  function pickVoice(voices, lang) {
    const code = String(lang || "tr").toLowerCase().slice(0, 2);
    const all = (voices || []).filter((v) => (v.lang || "").replace("_", "-").toLowerCase().startsWith(code));
    return all.find((v) => v.localService) || all[0] || null;
  }
  function voiceFor(lang) {
    return pickVoice(speechSynthesis.getVoices(), lang);
  }
  // Dersin dili ("tr", "en"): courses.json -> config.language, derlenirken data.js'e yazilir.
  function courseLang(slug) {
    const c = COURSES.find((x) => x.slug === slug);
    return (c && c.language) || "tr";
  }
  const speechTag = (code) => SPEECH_TAG[code] || code;
  const langName = (code) => (code === "en" ? "İngilizce" : "Türkçe");

