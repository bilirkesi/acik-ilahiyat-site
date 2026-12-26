  // ---- ders videoları: tıklayınca yüklenen YouTube oynatıcısı ----------------------
  // Sayfa açılırken yalnızca kapak resmi gelir; oynatıcı ancak "Oynat"a basınca yüklenir
  // (youtube-nocookie). Kaldığın yer, hız ve zaman damgalı notlar study.videos içinde, yedeğe dahil.
  const ytId = (u) => { const m = String(u || "").match(/(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/)([\w-]{11})/); return m ? m[1] : ""; };
  function ytStart(u) {
    const m = String(u || "").match(/[?&#](?:t|start)=([0-9hms]+)/);
    if (!m) return 0;
    if (/^\d+$/.test(m[1])) return +m[1];
    const p = m[1].match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/) || [];
    return (+p[1] || 0) * 3600 + (+p[2] || 0) * 60 + (+p[3] || 0);
  }
  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0");
  }
  // Dersin YouTube videoları, bölüm sırasıyla (aynı video iki bölümde geçiyorsa bir kez).
  function courseVideos(c) {
    const seen = new Set(), out = [];
    c.chapters.forEach((ch, i) => (ch.lectures || []).forEach((l) => {
      const id = ytId(l.url);
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push({ id, title: l.title || "Video", url: l.url, ch: i + 1, chTitle: ch.title, start: ytStart(l.url) });
    }));
    return out;
  }
  const vidRec = (id) => (study.videos[id] || (study.videos[id] = { t: 0, d: 0, done: false, at: 0, notes: [] }));
  const vidPeek = (id) => study.videos[id] || null;
  const vidFrac = (r) => (r && r.done ? 1 : r && r.d ? Math.min(1, r.t / r.d) : 0);
  const VID_RATES = [1, 1.25, 1.5, 1.75, 2];
  const PLAY_SVG = `<svg viewBox="0 0 68 48" aria-hidden="true"><path d="M66.5 7.7a8.5 8.5 0 0 0-6-6C55.2.3 34 .3 34 .3s-21.2 0-26.5 1.4a8.5 8.5 0 0 0-6 6C.1 13 .1 24 .1 24s0 11 1.4 16.3a8.5 8.5 0 0 0 6 6C12.8 47.7 34 47.7 34 47.7s21.2 0 26.5-1.4a8.5 8.5 0 0 0 6-6C67.9 35 67.9 24 67.9 24s0-11-1.4-16.3z" fill="currentColor"/><path d="M45 24 27 14v20z" fill="#fff"/></svg>`;

  function videoListHtml(list, current, grouped) {
    let lastCh = 0;
    return list.map((v, i) => {
      const r = vidPeek(v.id), f = vidFrac(r);
      const head = grouped && v.ch !== lastCh ? `<li class="vid-group">${v.ch}. bölüm · ${esc(v.chTitle)}</li>` : "";
      lastCh = v.ch;
      const state = r && r.done ? "izlendi" : f > 0.02 ? fmtClock(r.t) + " / " + fmtClock(r.d) : "";
      return `${head}<li><button type="button" class="vid-item${v.id === current ? " on" : ""}${r && r.done ? " done" : ""}" data-pick="${v.id}"${v.id === current ? ' aria-current="true"' : ""}>
        <span class="vid-n" aria-hidden="true">${r && r.done ? "✓" : i + 1}</span>
        <span class="vid-t">${esc(v.title)}${state ? `<small>${state}</small>` : ""}<i class="vid-prog" style="--p:${Math.round(f * 100)}%"></i></span>
      </button></li>`;
    }).join("");
  }

  function videoNotesHtml(id) {
    const r = vidPeek(id);
    const notes = (r && r.notes) || [];
    return notes.length
      ? `<ul class="vid-notes">${notes.map((n, i) => `<li><button type="button" class="vid-stamp" data-seek="${Number(n.t) || 0}" aria-label="${fmtClock(n.t)} anına git">${fmtClock(n.t)}</button><span>${txt(n.s)}</span><button type="button" class="vid-del" data-del-note="${i}" aria-label="Notu sil">×</button></li>`).join("")}</ul>`
      : `<p class="muted small">Henüz not yok. Video oynarken bir şey yazıp "Not ekle"ye bas; not o saniyeyle kaydedilir, dokununca videoda oraya gidersin.</p>`;
  }

  // Oynatıcı kutusu: önce yalnızca kapak (thumbnail + oynat düğmesi), iframe tıklamada gelir.
  function videoPlayerHtml(c, list, opts) {
    if (!list.length) return "";
    opts = opts || {};
    const cur = list.find((v) => v.id === opts.current) || list.find((v) => !(vidPeek(v.id) || {}).done) || list[0];
    const r = vidPeek(cur.id);
    const resume = opts.t != null ? opts.t : r && !r.done && r.t > 5 ? r.t : cur.start;
    const watched = list.filter((v) => (vidPeek(v.id) || {}).done).length;
    return `<section class="vid" data-vid-root data-course="${c.slug}"${opts.chapter ? ` data-chapter="${opts.chapter}"` : ""} data-current="${cur.id}" data-start="${Math.floor(resume || 0)}"${opts.page ? " data-page" : ""}>
      <div class="vid-main">
        <div class="vid-frame" data-vid-frame>${videoFacadeHtml(cur, resume)}</div>
        <div class="vid-bar">
          <p class="vid-title" data-vid-title>${esc(cur.title)}</p>
          <div class="vid-ctl">
            <div class="pill-group vid-rate" role="group" aria-label="Oynatma hızı">${VID_RATES.map((x) => `<button type="button" data-rate="${x}" aria-pressed="${x === (study.vrate || 1)}">${String(x).replace(".", ",")}×</button>`).join("")}</div>
            <a class="btn ghost sm-mini" data-vid-yt href="https://www.youtube.com/watch?v=${cur.id}" target="_blank" rel="noopener">YouTube'da aç</a>
          </div>
          <form class="vid-note-form" data-vid-note autocomplete="off">
            <label class="sr-only" for="vid-note-in">Bu ana not</label>
            <input id="vid-note-in" maxlength="200" placeholder="Bu ana not yaz…">
            <button class="btn sm-mini" type="submit">Not ekle <span data-vid-now>${fmtClock(resume)}</span></button>
          </form>
          <div data-vid-notes>${videoNotesHtml(cur.id)}</div>
        </div>
      </div>
      <div class="vid-side">
        <p class="vid-sum"><b>${watched}/${list.length}</b> video izlendi${list.length > 1 ? `<label class="chk-inline"><input type="checkbox" data-autonext${study.vauto !== false ? " checked" : ""}> sonrakine otomatik geç</label>` : ""}</p>
        <ol class="vid-list" data-vid-list>${videoListHtml(list, cur.id, opts.page)}</ol>
      </div>
    </section>`;
  }

  function videoFacadeHtml(v, t) {
    return `<button type="button" class="vid-facade" data-vid-play aria-label="${esc(v.title)} videosunu oynat${t > 5 ? ", " + fmtClock(t) + " anından devam" : ""}">
      <img src="https://i.ytimg.com/vi/${v.id}/hqdefault.jpg" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">
      <span class="vid-play">${PLAY_SVG}</span>
      <span class="vid-cap">${t > 5 ? `Kaldığın yerden devam · ${fmtClock(t)}` : "Oynat"}</span>
    </button>`;
  }

  let vp = null; // etkin oynatıcı: { root, iframe, id, t, d, state, ready, lastSave }
  function vpPost(func, args) {
    if (!vp || !vp.iframe || !vp.iframe.contentWindow) return;
    vp.iframe.contentWindow.postMessage(JSON.stringify(func === "listening" ? { event: "listening", id: 1, channel: "widget" } : { event: "command", func, args: args || [] }), "*");
  }
  function vidSave(force) {
    if (!vp || !vp.id) return;
    const now = Date.now();
    if (!force && now - (vp.lastSave || 0) < 5000) return;
    vp.lastSave = now;
    const r = vidRec(vp.id);
    if (vp.d > 0) r.d = Math.round(vp.d);
    r.t = Math.round(vp.t || 0);
    r.at = now;
    if (r.d && r.t >= r.d * 0.9 && !r.done) {
      r.done = true;
      const key = todayKey(), wasActive = isActive(key);
      dayRec(key).vid = (dayRec(key).vid || 0) + 1;
      saveStudy();
      showToast("Video tamamlandı, izlediklerine eklendi.");
      afterActivity(wasActive, key);
      refreshVidList();
      return;
    }
    if (r.d && r.t > r.d - 20) r.t = 0; // sonuna gelmiş: bir dahaki sefere baştan
    saveStudy();
  }
  function refreshVidList() {
    if (!vp || !vp.root || !document.body.contains(vp.root)) return;
    const c = bySlug[vp.root.dataset.course];
    const list = vp.list || [];
    const box = vp.root.querySelector("[data-vid-list]");
    if (box) box.innerHTML = videoListHtml(list, vp.id, vp.root.hasAttribute("data-page"));
    const sum = vp.root.querySelector(".vid-sum b");
    if (sum) sum.textContent = list.filter((v) => (vidPeek(v.id) || {}).done).length + "/" + list.length;
    if (c) paintVideoLinks(c);
  }
  function vidLoad(root, v, start) {
    const frame = root.querySelector("[data-vid-frame]");
    if (navigator.onLine === false) {
      frame.innerHTML = `<div class="vid-offline"><b>Video için internet gerekiyor.</b><span>Notların ve kaldığın yer bu cihazda duruyor; bağlanınca buradan devam edersin.</span><button type="button" class="btn ghost sm-mini" data-vid-play>Yeniden dene</button></div>`;
      return;
    }
    vidSave(true);
    const q = new URLSearchParams({ enablejsapi: "1", rel: "0", modestbranding: "1", playsinline: "1", autoplay: "1", start: String(Math.floor(start || 0)) });
    if (/^https?:/.test(location.origin)) q.set("origin", location.origin);
    frame.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${v.id}?${q}" title="${esc(v.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    const iframe = frame.querySelector("iframe");
    vp = { root, iframe, id: v.id, t: start || 0, d: (vidPeek(v.id) || {}).d || 0, state: -1, ready: false, lastSave: Date.now(), list: root._vidList };
    iframe.addEventListener("load", () => {
      // YouTube oynatıcısı "listening" mesajını alınca durumunu (süre, konum) göndermeye başlar.
      let n = 0;
      const ping = setInterval(() => { if (!vp || vp.iframe !== iframe || vp.ready || ++n > 20) return clearInterval(ping); vpPost("listening"); }, 250);
    });
  }
  window.addEventListener("message", (e) => {
    if (!vp || !vp.iframe || e.source !== vp.iframe.contentWindow) return;
    if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(String(e.origin))) return;
    let d;
    try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch (_) { return; }
    if (!d || typeof d !== "object") return;
    if (d.event === "onReady" || (d.event === "infoDelivery" && !vp.ready)) {
      vp.ready = true;
      if ((study.vrate || 1) !== 1) vpPost("setPlaybackRate", [study.vrate]);
    }
    const info = d.info || {};
    if (typeof info.currentTime === "number") vp.t = info.currentTime;
    if (typeof info.duration === "number" && info.duration > 0) vp.d = info.duration;
    const now = vp.root.querySelector("[data-vid-now]");
    if (now) now.textContent = fmtClock(vp.t);
    if (typeof info.playerState === "number") {
      const was = vp.state;
      vp.state = info.playerState;
      if (vp.state === 2 && was !== 2) vidSave(true);
      if (vp.state === 0 && was !== 0) { vp.t = vp.d || vp.t; vidSave(true); vidNext(); }
    }
    vidSave(false);
  });
  function vidNext() {
    if (!vp || study.vauto === false) return;
    const list = vp.list || [];
    const i = list.findIndex((v) => v.id === vp.id);
    const next = list.slice(i + 1).find((v) => !(vidPeek(v.id) || {}).done) || list[i + 1];
    if (next) setTimeout(() => vidPick(vp.root, next.id, true), 1200);
  }
  function vidPick(root, id, play, t) {
    const list = root._vidList || [];
    const v = list.find((x) => x.id === id);
    if (!v) return;
    root.dataset.current = id;
    const r = vidPeek(id);
    const start = t != null ? t : r && !r.done && r.t > 5 ? r.t : v.start;
    root.dataset.start = Math.floor(start || 0);
    root.querySelector("[data-vid-title]").textContent = v.title;
    root.querySelector("[data-vid-yt]").href = "https://www.youtube.com/watch?v=" + id;
    root.querySelector("[data-vid-notes]").innerHTML = videoNotesHtml(id);
    const now = root.querySelector("[data-vid-now]");
    if (now) now.textContent = fmtClock(start);
    if (play) vidLoad(root, v, start);
    else {
      vidSave(true);
      if (vp && vp.root === root) vp = null;
      root.querySelector("[data-vid-frame]").innerHTML = videoFacadeHtml(v, start);
    }
    if (vp && vp.root === root) vp.list = list;
    const box = root.querySelector("[data-vid-list]");
    if (box) box.innerHTML = videoListHtml(list, id, root.hasAttribute("data-page"));
  }
  function bindVideos(c) {
    const root = document.querySelector("[data-vid-root]");
    if (!root) return;
    const ch = +root.dataset.chapter || 0;
    const list = ch ? courseVideos(c).filter((v) => v.ch === ch) : courseVideos(c);
    root._vidList = list;
    if (parseLoc().query.oynat) vidPick(root, root.dataset.current, true, +root.dataset.start);
    root.addEventListener("click", (e) => {
      const t = e.target.closest("button, a");
      if (!t || !root.contains(t)) return;
      if (t.matches("[data-vid-play]")) { const v = list.find((x) => x.id === root.dataset.current); if (v) vidLoad(root, v, +root.dataset.start || 0); }
      else if (t.matches("[data-pick]")) { vidPick(root, t.dataset.pick, true); root.scrollIntoView({ behavior: "smooth", block: "start" }); }
      else if (t.matches("[data-rate]")) {
        study.vrate = +t.dataset.rate; saveStudy();
        root.querySelectorAll("[data-rate]").forEach((b) => b.setAttribute("aria-pressed", String(b === t)));
        if (vp && vp.root === root) vpPost("setPlaybackRate", [study.vrate]);
      }
      else if (t.matches("[data-seek]")) {
        const s = +t.dataset.seek;
        if (vp && vp.root === root && vp.id === root.dataset.current) { vpPost("seekTo", [s, true]); vpPost("playVideo"); }
        else vidPick(root, root.dataset.current, true, s);
      }
      else if (t.matches("[data-del-note]")) {
        const r = vidRec(root.dataset.current);
        r.notes.splice(+t.dataset.delNote, 1); saveStudy();
        root.querySelector("[data-vid-notes]").innerHTML = videoNotesHtml(root.dataset.current);
      }
    });
    root.addEventListener("change", (e) => {
      if (e.target.matches("[data-autonext]")) { study.vauto = e.target.checked; saveStudy(); }
    });
    const form = root.querySelector("[data-vid-note]");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = form.querySelector("input");
      const s = input.value.trim();
      if (!s) { input.focus(); return; }
      const id = root.dataset.current;
      const t = vp && vp.root === root && vp.id === id ? vp.t : +root.dataset.start || 0;
      const r = vidRec(id);
      r.notes.push({ t: Math.floor(t), s });
      r.notes.sort((a, b) => a.t - b.t);
      r.at = r.at || Date.now();
      saveStudy();
      input.value = "";
      root.querySelector("[data-vid-notes]").innerHTML = videoNotesHtml(id);
    });
    // Bölüm sayfasındaki kaynak listesi: YouTube bağlantısı sitedeki oynatıcıda açılır (Ctrl/orta tık yine YouTube'a gider).
    document.querySelectorAll(".lectures a[data-yt]").forEach((a) => {
      a.addEventListener("click", (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
        e.preventDefault();
        vidPick(root, a.dataset.yt, true);
        root.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    paintVideoLinks(c);
  }
  // Kaynak listesindeki videoların yanına izlenme durumunu yaz.
  function paintVideoLinks() {
    document.querySelectorAll(".lectures a[data-yt]").forEach((a) => {
      const r = vidPeek(a.dataset.yt);
      a.classList.toggle("watched", !!(r && r.done));
      const n = a.querySelector(".n");
      if (n && r && r.done) n.textContent = "✓";
    });
  }
  document.addEventListener("error", (e) => {
    if (e.target && e.target.matches && e.target.matches(".vid-facade img")) e.target.remove(); // çevrimdışı: kapak resmi yok
  }, true);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") vidSave(true); });
  window.addEventListener("pagehide", () => vidSave(true));

  // Çalışma masasında sözlük: her ders kendi destesiyle, bugün tekrar bekleyen kelime sayısıyla.
  function glossDeskHtml() {
    const rows = glossCourses();
    if (!rows.length) return "";
    const due = rows.reduce((n, x) => n + x.due, 0);
    const total = rows.reduce((n, x) => n + x.total, 0);
    const items = rows.map((x) => `<li>${glossRowHtml(x)}</li>`).join("");
    return `<section class="desk-card desk-gloss">
      <h3>Sözlük destesi</h3>
      <p class="muted">${due ? `${due} kelime bugün tekrar bekliyor.` : "Bugün tekrar bekleyen kelime yok."} ${rows.length} derste ${total} kelime.</p>
      <ul class="gl-desk-list">${items}</ul>
    </section>`;
  }

  // Çalışma masası: yarıda kalan son video.
  function resumeVideoHtml() {
    let best = null;
    for (const c of COURSES) for (const v of courseVideos(c)) {
      const r = vidPeek(v.id);
      if (r && !r.done && r.t > 30 && (!best || r.at > best.r.at)) best = { c, v, r };
    }
    if (!best) return "";
    const { c, v, r } = best;
    return `<a class="desk-card vid-resume" href="#/course/${c.slug}/videolar?v=${v.id}">
      <span class="vid-resume-ic">${PLAY_SVG}</span>
      <span><b>Kaldığın videoya devam et</b><small>${esc(c.subject)} · ${esc(v.title)}</small><i class="vid-prog" style="--p:${Math.round(vidFrac(r) * 100)}%"></i><small>${fmtClock(r.t)} / ${fmtClock(r.d)}</small></span>
    </a>`;
  }

  function viewVideos(c, query) {
    const list = courseVideos(c);
    if (!list.length) return viewNotFound();
    const watched = list.filter((v) => (vidPeek(v.id) || {}).done).length;
    const noteCount = list.reduce((n, v) => n + (((vidPeek(v.id) || {}).notes || []).length), 0);
    const cur = list.find((v) => v.id === query.v) ? query.v : null;
    const t = query.t != null && /^\d+$/.test(query.t) ? +query.t : null;
    return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / Ders videoları</p>
      <div class="quiz-head">
        <div><p class="eyebrow">Ders videoları</p><h1 style="margin:0">${esc(c.course)}</h1></div>
        <div class="muted" style="font-size:.9rem">${list.length} video · ${watched} izlendi${noteCount ? ` · ${noteCount} not` : ""}</div>
      </div>
      <p class="muted">Videolar sitede açılır ve kaldığın yeri hatırlar. Hızı ayarlayabilir, izlerken o saniyeye not düşebilirsin. Oynatıcı yalnızca dokununca yüklenir; video izlemek için internet gerekir.</p>
      ${videoPlayerHtml(c, list, { current: cur, t, page: true })}
      ${c.playlist ? `<p class="muted small">Kaynak: <a href="${esc(c.playlist)}" target="_blank" rel="noopener">YouTube oynatma listesi</a>. Videoların tüm hakları sahiplerine aittir.</p>` : ""}`;
  }

  // ---- yazdırma: bu sayfa, sınav kâğıdı (cevap anahtarıyla) ve ders notları kitapçığı ----
  const PRINT_KEY = CONFIG.storageKey + ".print";
  function printPrefs() {
    let p = {};
    try { p = JSON.parse(localStorage.getItem(PRINT_KEY)) || {}; } catch (e) { p = {}; }
    return Object.assign({ img: true, big: false, answers: "end" }, p);
  }
  const LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];

  // Soruyu yazdırmaya uygun tek biçime getirir: kök, şıklar, doğru şık(lar), çözüm.
  function printQ(q) {
    const opts = Array.isArray(q.answerOptions) ? q.answerOptions : null;
    const right = opts ? opts.map((o, j) => (o.isCorrect ? j : -1)).filter((j) => j >= 0) : [];
    const keyText = right.length ? right.map((j) => LETTERS[j]).join(", ")
      : q.type === "fill_in_the_blank" ? String(q.bestAnswer || "")
      : q.grading && q.grading.modelAnswer ? "Örnek cevap" : "";
    const why = q.solution || (right.length && opts[right[0]].rationale) || q.rationale || (q.grading && q.grading.modelAnswer) || "";
    return { q, opts, right, keyText, why };
  }
  function printQuestionHtml(x, i, mode, meta) {
    const { q, opts, right } = x;
    let body = "";
    if (opts) body = `<ol class="ps-opts">${opts.map((o, j) => `<li class="${mode === "inline" && right.includes(j) ? "ps-right" : ""}"><b>${LETTERS[j]})</b> ${optHtml(o)}</li>`).join("")}</ol>`;
    else if (q.type === "fill_in_the_blank") body = `<p class="ps-line">Cevap: ______________________________</p>`;
    else body = `<div class="ps-lines"><span></span><span></span><span></span></div>`;
    const sol = mode === "inline" && (x.keyText || x.why)
      ? `<div class="ps-sol"><b>Cevap: ${esc(x.keyText || "-")}</b>${x.why ? " · " + txt(x.why) : ""}</div>` : "";
    return `<li class="ps-q">${meta ? `<p class="ps-meta">${esc(meta)}</p>` : ""}<div class="ps-stem">${stemHtml(q)}</div>${body}${sol}</li>`;
  }
  function printSheetHtml(o) {
    const items = o.questions.map((q) => printQ(q));
    const date = new Date().toLocaleDateString("tr-TR", { year: "numeric", month: "long", day: "numeric" });
    const mc = items.filter((x) => x.opts).length;
    const maxOpts = Math.max(4, ...items.map((x) => (x.opts ? x.opts.length : 0)));
    const grid = o.answers !== "inline" && mc
      ? `<section class="ps-form"><h2>Cevap formu</h2><p class="ps-note">Cevabını yuvarlağı karalayarak işaretle. Çözdükten sonra ${o.answers === "end" ? "son sayfadaki anahtarla" : "sitede"} kontrol et.</p>
        <ol class="ps-bubbles">${items.map((x, i) => `<li><b>${i + 1}</b>${x.opts ? LETTERS.slice(0, x.opts.length || maxOpts).map((l) => `<span>${l}</span>`).join("") : "<em>yazılı</em>"}</li>`).join("")}</ol></section>` : "";
    const key = o.answers === "end"
      ? `<section class="ps-key"><h2>Cevap anahtarı</h2>
        <ol class="ps-key-grid">${items.map((x, i) => `<li><b>${i + 1}</b> ${esc(x.keyText || "-")}</li>`).join("")}</ol>
        ${items.some((x) => x.why) ? `<h3>Kısa çözümler</h3><ol class="ps-whys">${items.map((x, i) => `<li value="${i + 1}"><b>${esc(x.keyText || "-")}.</b> ${x.why ? txt(x.why) : ""}</li>`).join("")}</ol>` : ""}
      </section>` : "";
    const score = o.scoring ? `<span>Doğru: ____</span><span>Yanlış: ____</span><span>Net: ____</span>` : `<span>Doğru: ____ / ${items.length}</span>`;
    return `<article class="ps">
      <header class="ps-head">
        <p class="ps-brand">${esc(CONFIG.name)}</p>
        <h1>${esc(o.title)}</h1>
        <p class="ps-sub">${esc(o.sub || "")}${o.sub ? " · " : ""}${items.length} soru${o.minutes ? ` · ${o.minutes} dakika` : ""} · ${date}</p>
        <div class="ps-fields"><span>Ad Soyad: ______________________</span>${score}</div>
      </header>
      <ol class="ps-qs">${items.map((x, i) => printQuestionHtml(x, i, o.answers, o.metas ? o.metas[i] : "")).join("")}</ol>
      ${grid}${key}
      <p class="ps-foot">${esc(CONFIG.name)} · ${esc(location.href.split("#")[0])}</p>
    </article>`;
  }
  function printBookletHtml(c, prefs) {
    const date = new Date().toLocaleDateString("tr-TR", { year: "numeric", month: "long", day: "numeric" });
    const chapters = c.chapters.map((ch, i) => {
      const notes = (ch.notes ? md(ch.notes) : `<p class="muted">Bu bölümün notları henüz hazır değil.</p>`).replace(/⟦(\d+)⟧/g, "");
      const vids = (ch.lectures || []).map((l) => `<li>${esc(l.title)}</li>`).join("");
      return `<section class="pb-ch">
        <p class="pb-eyebrow">${i + 1}. Bölüm</p>
        <h2>${esc(ch.title)}</h2>
        <p class="pb-sum">${esc(ch.summary)}</p>
        ${ch.objectives && ch.objectives.length ? `<div class="pb-obj"><b>Öğrenme amaçları</b><ul>${ch.objectives.map((o) => `<li>${esc(o)}</li>`).join("")}</ul></div>` : ""}
        ${prefs.img && ch.image ? `<figure class="pb-fig">${imgTag(ch.image, ch.title + " infografiği", "")}</figure>` : ""}
        <div class="pb-notes">${notes}</div>
        ${vids ? `<p class="pb-src-h">Kaynaklar</p><ol class="pb-src">${vids}</ol>` : ""}
      </section>`;
    }).join("");
    return `<article class="pb">
      <section class="pb-cover">
        <div class="pb-crest">${crest()}</div>
        <p class="ps-brand">${esc(CONFIG.name)}</p>
        <h1>${esc(c.course)}</h1>
        <p class="pb-kind">Ders notları kitapçığı</p>
        ${byline(c) ? `<p class="pb-by">${esc(byline(c))}</p>` : ""}
        <p class="pb-date">${c.chapters.length} bölüm · ${date}</p>
        <p class="pb-url">${esc(location.href.split("#")[0])}</p>
      </section>
      <section class="pb-toc"><h2>İçindekiler</h2><ol>${c.chapters.map((ch) => `<li>${esc(ch.title)}</li>`).join("")}</ol></section>
      ${chapters}
      <p class="ps-foot">${HAS_NOTEBOOK ? "Notlar NotebookLM ile ders kaynaklarından üretilmiştir." : "Notlar ders kaynaklarından derlenmiştir."} Kaynakların tüm hakları sahiplerine aittir.</p>
    </article>`;
  }

  // Bulunulan sayfaya göre yazdırılabilecek şeyler.
  function printTargets() {
    const { parts, query } = parseLoc();
    const out = { sheet: null, booklet: null, cizgi: null };
    const c = parts[0] === "course" ? bySlug[parts[1]] : null;
    if (c && parts[2] === "cizgi" && cizgiUnit(c, +parts[3] || 0).u) out.cizgi = { c, n: +parts[3] || 0 };
    if (c) {
      if (parts[2] === "quiz") out.sheet = { title: c.course + " · Final", sub: "Final deneme sınavı", questions: (c.quiz || []).filter((q) => GRADED.has(q.type)) };
      else if (parts[2] === "unit-quiz" && +parts[3]) {
        const set = unitQuizMap(c.slug)[String(+parts[3])];
        if (set) out.sheet = { title: `${c.subject} · Ünite ${+parts[3]}`, sub: set.unitTitle || "Ünite quiz'i", questions: set.questions || [] };
      } else if (parts[2] === "past") {
        const exam = pastExamFor(c.slug, safeDecode(parts[3] || ""));
        if (exam) out.sheet = {
          title: `${c.subject} · ${exam.year || exam.exam_id} ${pastSessionName(exam)}${exam.group && exam.group !== "A" ? " " + exam.group + " grup" : ""}`,
          sub: "Çıkmış sınav", minutes: Math.round((exam.questions || []).length * MOCK_MIN_PER_Q), scoring: true,
          questions: (exam.questions || []).map((q, i) => pastToQuiz(q, c.slug, exam, i)),
        };
      }
      if (["chapter", undefined, "videolar"].includes(parts[2])) out.booklet = c;
    }
    if (parts[0] === "hatalar") {
      const bank = questionBank();
      const slug = bySlug[query.ders] ? query.ders : "";
      const ids = openMistakes().filter(([id]) => bank.has(id) && (!slug || courseOfId(id) === slug)).map(([id]) => id);
      if (ids.length) out.sheet = {
        title: "Hatalarım" + (slug ? " · " + bySlug[slug].subject : ""), sub: "Yanlış çözdüğün sorular",
        questions: ids.map((id) => bank.get(id).q), metas: ids.map((id) => { const x = bank.get(id); return bySlug[x.slug].subject + " · " + x.label; }),
      };
    }
    if (out.sheet && !out.sheet.questions.length) out.sheet = null;
    return out;
  }

  function printDialogHtml(t, p) {
    const what = [["page", "Bu sayfa", "Ekranda gördüğün içerik, menüler olmadan."]];
    if (t.sheet) what.push(["sheet", `Sınav kâğıdı (${t.sheet.questions.length} soru)`, "Tüm sorular alt alta, cevap formu ile."]);
    if (t.booklet) what.push(["booklet", "Ders notları kitapçığı", `${t.booklet.chapters.length} bölümün notları, kapak ve içindekilerle.`]);
    if (t.cizgi) what.push(["cizgi", "Tek sayfa özet", "Hafıza yolu haritası, durak durak kancalar, sınav tuzakları ve kitap sayfaları; tek A4."]);
    const def = t.sheet ? "sheet" : t.cizgi ? "cizgi" : "page";
    return `<form method="dialog" class="pd" id="print-form">
      <h2 id="pd-h">Yazdır</h2>
      <fieldset><legend>Ne yazdırılsın?</legend>
        ${what.map(([v, l, d]) => `<label class="pd-opt"><input type="radio" name="what" value="${v}"${v === def ? " checked" : ""}><span><b>${l}</b><small>${d}</small></span></label>`).join("")}
      </fieldset>
      ${t.sheet ? `<fieldset data-for="sheet"><legend>Cevaplar</legend>
        <div class="pill-group">${[["none", "Cevapsız"], ["end", "Sonda anahtar"], ["inline", "Soru altında"]].map(([v, l]) => `<label><input type="radio" name="answers" value="${v}"${p.answers === v ? " checked" : ""}><span>${l}</span></label>`).join("")}</div>
      </fieldset>` : ""}
      <fieldset><legend>Seçenekler</legend>
        <label class="chk-inline"><input type="checkbox" name="img"${p.img ? " checked" : ""}><span>Görselleri dahil et<small class="muted">Kapatırsan mürekkep ve kâğıt tasarrufu olur.</small></span></label>
        <label class="chk-inline"><input type="checkbox" name="big"${p.big ? " checked" : ""}><span>Büyük yazı</span></label>
      </fieldset>
      <p class="muted small">PDF olarak kaydetmek için yazıcı listesinden "PDF olarak kaydet"i seç.</p>
      <div class="btn-row"><button class="btn" value="ok">Yazdır</button><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button></div>
    </form>`;
  }

  function openPrintDialog() {
    cleanupPrint();
    const t = printTargets(), p = printPrefs();
    let dlg = document.getElementById("print-dlg");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "print-dlg";
      dlg.className = "dlg";
      dlg.setAttribute("aria-labelledby", "pd-h");
      document.body.appendChild(dlg);
      lightDismiss(dlg);
    }
    dlg.innerHTML = printDialogHtml(t, p);
    const form = dlg.querySelector("form");
    const sync = () => {
      const what = form.what.value;
      form.querySelectorAll("[data-for]").forEach((f) => (f.hidden = f.dataset.for !== what));
    };
    form.addEventListener("change", sync);
    sync();
    dlg.onclose = () => {
      if (dlg.returnValue !== "ok") return;
      const prefs = { img: form.img.checked, big: form.big.checked, answers: form.answers ? form.answers.value : p.answers };
      try { localStorage.setItem(PRINT_KEY, JSON.stringify(prefs)); } catch (e) { /* yok */ }
      runPrint(form.what.value, t, prefs);
    };
    dlg.returnValue = ""; // dışarı dokunma / Esc dönüş değeri vermez: önceki "ok" kalırsa kaydetmiş sayılırdı
    if (typeof dlg.showModal === "function") dlg.showModal(); else runPrint("page", t, p);
  }

  let printPrep = null;
  function preparePrint(kind, t, prefs) {
    if (printPrep) return;
    const body = document.body;
    printPrep = { opened: [], kind };
    body.classList.toggle("print-noimg", !prefs.img);
    body.classList.toggle("print-big", !!prefs.big);
    if (kind === "sheet" || kind === "booklet" || kind === "cizgi") {
      let root = document.getElementById("print-root");
      if (!root) { root = document.createElement("div"); root.id = "print-root"; body.appendChild(root); }
      root.innerHTML = kind === "sheet" ? printSheetHtml(Object.assign({ answers: prefs.answers }, t.sheet)) : kind === "cizgi" ? printCizgiHtml(t.cizgi, prefs) : printBookletHtml(t.booklet, prefs);
      if (kind === "booklet") root.querySelectorAll(".pb-ch").forEach((sec, i) => paintMarks([sec.querySelector(".pb-notes")], t.booklet.slug, i + 1));
      body.classList.add("print-doc");
      typeset(root);
    } else {
      // Bu sayfa: kapalı açılır kutular, "Devamını yükle" sayfaları ve tembel görseller de kâğıda girsin.
      app.querySelectorAll("details:not([open])").forEach((d) => { d.open = true; printPrep.opened.push(d); });
      if (prefs.img) app.querySelectorAll("[data-more-pages]").forEach((b) => b.click());
      const h1 = app.querySelector("h1");
      const head = document.createElement("div");
      head.className = "print-head";
      head.innerHTML = `<b>${esc(CONFIG.name)}</b><span>${esc(h1 ? h1.textContent.trim() : "")}</span><span>${esc(new Date().toLocaleDateString("tr-TR"))} · ${esc(location.href)}</span>`;
      app.prepend(head);
      printPrep.head = head;
    }
    document.querySelectorAll(kind === "page" ? "#app img" : "#print-root img").forEach((img) => { img.loading = "eager"; });
  }
  function cleanupPrint() {
    if (!printPrep) return;
    printPrep.opened.forEach((d) => { d.open = false; });
    if (printPrep.head) printPrep.head.remove();
    document.body.classList.remove("print-doc", "print-noimg", "print-big");
    const root = document.getElementById("print-root");
    if (root) root.innerHTML = "";
    printPrep = null;
  }
  async function runPrint(kind, t, prefs) {
    preparePrint(kind, t, prefs);
    const scope = kind === "page" ? app : document.getElementById("print-root");
    const imgs = prefs.img ? [...scope.querySelectorAll("img")].filter((i) => !i.complete) : [];
    if (imgs.length) {
      showToast("Görseller hazırlanıyor…");
      await Promise.race([
        Promise.all(imgs.map((i) => new Promise((r) => { i.addEventListener("load", r, { once: true }); i.addEventListener("error", r, { once: true }); }))),
        new Promise((r) => setTimeout(r, 6000)),
      ]);
    }
    window.print(); // temizlik afterprint'te; göndermeyen mobil tarayıcılarda bir sonraki sayfa geçişinde
  }
  // Tarayıcının kendi menüsünden (Ctrl+P) yazdırınca da sayfa düzgün çıksın.
  window.addEventListener("beforeprint", () => preparePrint("page", {}, printPrefs()));
  window.addEventListener("afterprint", () => setTimeout(cleanupPrint, 100));

  // ---- paylaşım: sistem paylaşım menüsü, yoksa bağlantıyı kopyala ----
  async function shareCurrent() {
    let url = location.href;
    // Video sayfasında paylaşılan bağlantı o videonun o saniyesine açılır.
    if (vp && vp.root && document.body.contains(vp.root) && vp.root.hasAttribute("data-page")) {
      url = location.href.split("#")[0] + `#/course/${vp.root.dataset.course}/videolar?v=${vp.id}&t=${Math.floor(vp.t || 0)}`;
    }
    const h1 = app.querySelector("h1");
    const title = (h1 ? h1.textContent.trim() + " · " : "") + CONFIG.name;
    const data = { title, text: title, url };
    if (navigator.share) {
      try { await navigator.share(data); return; } catch (e) { if (e && e.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); showToast("Bağlantı kopyalandı."); }
    catch (e) { window.prompt("Bağlantıyı kopyala:", url); }
  }

  function pageToolsHtml() {
    return `<div class="page-tools" data-noprint>
      <button type="button" class="tool-btn" data-print aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" d="M7 9V3h10v6M7 17H4.5A1.5 1.5 0 0 1 3 15.5v-5A1.5 1.5 0 0 1 4.5 9h15a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H17M7 14h10v7H7z"/></svg><span>Yazdır</span></button>
      <button type="button" class="tool-btn" data-share><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v7.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V12"/></svg><span>Paylaş</span></button>
    </div>`;
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-print], [data-share]");
    if (!b) return;
    if (b.hasAttribute("data-print")) openPrintDialog(); else shareCurrent();
  });

  // Sayfa değişince paylaşım önizlemesi için başlık/açıklama etiketlerini güncelle.
  function updateMeta(parts) {
    const h1 = app.querySelector("h1");
    const lead = app.querySelector(".lead, .quiz-head + p.muted, h1 + p");
    const title = (h1 && parts.length ? h1.textContent.trim() + " · " : "") + CONFIG.name;
    const desc = (lead && lead.textContent.trim().replace(/\s+/g, " ").slice(0, 200)) || (document.querySelector('meta[name="description"]') || {}).content || "";
    const set = (sel, v) => { const m = document.querySelector(sel); if (m && v) m.setAttribute("content", v); };
    set('meta[property="og:title"]', title);
    set('meta[name="twitter:title"]', title);
    set('meta[property="og:description"]', desc);
    set('meta[name="twitter:description"]', desc);
    set('meta[property="og:url"]', location.href);
  }

  // ---- kelime oyunları: çapraz bulmaca, harflerden kavram, kelime avı -------------
  // İçerik interactive.js'teki bölüm kavramlarından (terim + tanım) tarayıcıda üretilir; ağ
  // gerekmez. Sonuçlar study.games içinde tutulur (yedeğe dahil), yarım kalan bulmaca ayrıca
  // GAME_CUR_KEY altında bu cihazda saklanır.
  const GAME_KINDS = {
    bulmaca: { name: "Çapraz bulmaca", desc: "Tanımlardan kavramı bul, kareleri doldur." },
    kelime: { name: "Harflerden kavram", desc: "Karışık harflerden tanımı verilen kavramı türet." },
    av: { name: "Kelime avı", desc: "Harf tablosuna gizlenmiş kavramları bul." },
  };
  const GAME_CUR_KEY = CONFIG.storageKey + ".gamecur";
  const TR_UP = (s) => String(s).toLocaleUpperCase("tr");
  const TR_LETTER = /^[A-ZÇĞİÖŞÜ]+$/;
  const KEY_ROWS = ["ERTYUIOPĞÜ", "ASDFGHJKLŞİ", "ZCVBNMÖÇ"];

  // Kavram adını oyun cevabına çevirir: parantez içi atılır, şapkalar düşer, Türkçe büyük harf.
  // Ad maxLen harften uzunsa ya da rakam içeriyorsa ("31 Mart Vakası") en uzun kelimesi sorulur,
  // geri kalanı ipucunda görünür: "31 Mart ……".
  const clean = (w) => TR_UP(w.replace(/[âÂ]/g, "a").replace(/[îÎ]/g, "i").replace(/[ûÛ]/g, "u")).replace(/[’'‘`ʿʾ.\-–]/g, "");
  function gameAnswer(term, maxLen) {
    const label = String(term || "").replace(/\s*\([^)]*\)\s*/g, " ").trim();
    if (!label || label.includes("/")) return null;
    const raw = label.split(/\s+/);
    const words = raw.map(clean);
    const okWord = (w) => TR_LETTER.test(w);
    if (words.every(okWord) && words.join("").length <= maxLen) return { ans: words.join(""), lens: words.map((w) => w.length), label, blank: "" };
    let k = -1;
    words.forEach((w, i) => { if (okWord(w) && w.length >= 4 && w.length <= maxLen && (k < 0 || w.length > words[k].length)) k = i; });
    if (k < 0 || raw.length < 2) return null;
    return { ans: words[k], lens: [words[k].length], label, blank: raw.map((w, i) => (i === k ? "……" : w)).join(" "), hit: raw[k] };
  }
  // Tanımda kavramın kendisi geçiyorsa "…" ile gizle (cevabı ele vermesin).
  function gameClue(def, term) {
    const keys = fold(String(term).replace(/\([^)]*\)/g, " ")).split(" ").filter((w) => w.length >= 3);
    return String(def || "").replace(/[^\s,.;:()"“”!?]+/g, (w) => {
      const f = fold(w), first = f.split(" ")[0];
      return keys.some((k) => first === k || (k.length >= 4 && first.startsWith(k))) ? "…" : w;
    });
  }
  function gamePool(c, unit, maxLen) {
    maxLen = maxLen || 13;
    const d = INTERACTIVE()[c.slug] || {};
    const chs = d.chapters || {};
    const raw = [];
    const add = (list, u) => (list || []).forEach((x) => { if (x && x.term && x.def) raw.push({ term: x.term, def: x.def, unit: u }); });
    if (unit) add((chs[unit] || {}).concepts, unit);
    else { Object.keys(chs).sort((a, b) => a - b).forEach((k) => add(chs[k].concepts, +k)); add(d.concepts, 0); }
    const seen = new Set(), out = [];
    for (const r of raw) {
      const a = gameAnswer(r.term, maxLen);
      if (!a || a.ans.length < 3 || seen.has(a.ans)) continue;
      seen.add(a.ans);
      const clue = gameClue(r.def, r.term);
      out.push(Object.assign({}, r, a, { clue: a.blank ? `«${a.blank}» ${clue}` : clue }));
    }
    return out;
  }
  const gameUnits = (c) => Object.keys((INTERACTIVE()[c.slug] || {}).chapters || {}).map(Number).filter((u) => u >= 1).sort((a, b) => a - b);
  const gameUnitTitle = (c, u) => (u ? (((INTERACTIVE()[c.slug] || {}).chapters || {})[u] || {}).title || (c.chapters[u - 1] || {}).title || `Ünite ${u}` : "Tüm üniteler (karışık)");
  const gameKey = (c, u, kind) => `${c.slug}:${u}:${kind}`;

  // Tohumlu rastgele sayı: aynı tohum aynı bulmacayı verir.
  function seededRandom(str) {
    let a = 2166136261;
    for (let i = 0; i < str.length; i++) a = Math.imul(a ^ str.charCodeAt(i), 16777619);
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rShuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const lensLabel = (it) => `(${it.lens.join(", ")})`;
  const starsHtml = (n) => `<span class="g-stars" aria-label="${n} yıldız">${"★".repeat(n)}<i>${"★".repeat(3 - n)}</i></span>`;

  function gameRecord(key) { return (study.games || {})[key] || null; }
  function gameFinish(key, stars, score) {
    study.games = study.games || {};
    const r = study.games[key] || { n: 0, stars: 0, best: 0 };
    r.n = (r.n || 0) + 1;
    r.stars = Math.max(r.stars || 0, stars);
    r.best = Math.max(r.best || 0, score);
    r.t = Date.now();
    study.games[key] = r;
    const d = dayRec(todayKey());
    d.game = (d.game || 0) + 1;
    saveStudy();
    paintStudyBadges();
  }
  function gameCur(key) {
    try { return (JSON.parse(localStorage.getItem(GAME_CUR_KEY)) || {})[key] || null; } catch (e) { return null; }
  }
  function gameCurSet(key, val) {
    try {
      const all = JSON.parse(localStorage.getItem(GAME_CUR_KEY)) || {};
      if (val) all[key] = val; else delete all[key];
      localStorage.setItem(GAME_CUR_KEY, JSON.stringify(all));
    } catch (e) { /* özel mod */ }
  }

