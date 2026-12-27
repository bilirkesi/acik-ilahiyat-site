  // ---- yönlendirici ---------------------------------------------------------------
  function parseLoc() {
    // "##/..." biçimindeki eski kalıcı linkler de açılsın diye baştaki tüm # işaretleri atılır.
    const raw = location.hash.replace(/^#+\/?/, "");
    const [pathPart, queryPart] = raw.split("?");
    const parts = pathPart.split("/").filter(Boolean);
    const query = {};
    if (queryPart) {
      queryPart.split("&").forEach((kv) => {
        if (!kv) return;
        const eq = kv.indexOf("=");
        const k = safeDecode(eq < 0 ? kv : kv.slice(0, eq));
        const v = eq < 0 ? "1" : safeDecode(kv.slice(eq + 1).replace(/\+/g, " "));
        query[k] = v;
      });
    }
    return { parts, query, path: parts.join("/") };
  }

  let routeSeq = 0, routed = false, lastPath = null;
  async function route() {
    const seq = ++routeSeq;
    sessionEnd(); // sayfa değişti: süren oturum bitti
    vidSave(true);
    vp = null;
    lisStop();
    walkStop();
    cleanupPrint();
    const { parts, query } = parseLoc();
    if (query.duzenle != null) setEditor(query.duzenle !== "0");
    const need = new Set(["graphx"]);
    const needExamData = () => { need.add("past_exams"); need.add("unit_quizzes"); };
    if (!parts.length) { /* katalog: yalnızca data.js */ }
    else if (parts[0] === "sinavlar") needExamData();
    else if (parts[0] === "ozet") { need.add("interactive"); need.add("coursegraph"); needExamData(); }
    else if (parts[0] === "ara") { need.add("coursegraph"); need.add("interactive"); }
    else if (parts[0] === "soru") need.add("chat");
    else if (parts[0] === "kavram") { need.add("interactive"); if (COURSES.some((c) => (c.cizgi || []).length)) need.add("cizgi"); }
    else if (parts[0] === "notlarim") { if (hookIds().length) { needExamData(); need.add("interactive"); } }
    else if (parts[0] === "tarih") { need.add("interactive"); need.add("cizgi"); }
    else if (parts[0] === "tur") need.add("cizgi");
    else if (parts[0] === "silinen") need.add("interactive");
    else if (parts[0] === "once") need.add("interactive");
    else if (parts[0] === "anlat") need.add("interactive");
    else if (parts[0] === "harfler") { if (query.mod === "sozluk" && okCourse()) need.add("okuma"); }
    else if (parts[0] === "okuma") need.add("okuma");
    else if (parts[0] === "oyunlar") { need.add("interactive"); if (parts[1]) needExamData(); }
    else if (parts[0] === "transcript" || parts[0] === "certificate" || parts[0] === "calisma") { /* data.js yeterli */ }
    else if (["tekrar", "hatalar", "karisik", "analiz", "plan", "puan", "meydan", "deneme", "karne", "altin", "madalya", "terazi", "ters", "otopsi", "ikizler", "ezan", "yuruyus"].includes(parts[0])) {
      needExamData();
      // Hatalarım her hatayı ilgili çizgi roman paneline bağlar (czPanelFor).
      // Şerit soruları da soru bankasında: tekrar ve hata listesi cizgi paketini ister.
      if (["hatalar", "tekrar"].includes(parts[0]) && COURSES.some((c) => (c.cizgi || []).length)) need.add("cizgi");
    }
    else if (parts[0] === "zayif") { needExamData(); need.add("interactive"); }
    else if (parts[0] === "ansiklopedi" || parts[0] === "madde") {
      needExamData(); need.add("interactive");
      if (parts[0] === "madde" && COURSES.some((c) => (c.cizgi || []).length)) need.add("cizgi");
    }
    else if (parts[0] === "son72") needExamData();
    else if (parts[0] === "sontur") { needExamData(); need.add("cizgi"); }
    else if (parts[0] === "sikcikan") { needExamData(); need.add("interactive"); }
    else if (parts[0] === "course" && bySlug[parts[1]]) {
      if (parts[2] === "chapter") { need.add("interactive"); need.add("past_exams"); }
      else if (parts[2] === "quiz") { /* data.js quiz yeterli */ }
      else if (parts[2] === "unit-quiz") need.add("unit_quizzes");
      else if (parts[2] === "exams") needExamData();
      else if (parts[2] === "past") need.add("past_exams");
      else if (parts[2] === "translit") need.add("past_exams");
      else if (parts[2] === "cizgi") need.add("cizgi");
    }
    let missing = [];
    if (need.size) {
      const results = await Promise.allSettled([...need].map(ensureBundle));
      missing = results.filter((r) => r.status === "rejected");
      if (seq !== routeSeq) return;
    }
    let html, bind = () => {};
    if (!parts.length) html = viewCatalog();
    else if (parts[0] === "sinavlar") { html = viewSinavlar(); bind = () => {}; }
    else if (parts[0] === "ozet") { html = viewSummary(); bind = bindSummary; }
    else if (parts[0] === "ara") { html = viewSearch(); bind = bindSearch; }
    else if (parts[0] === "soru") { html = viewChat(query); bind = () => bindChat(query); }
    else if (parts[0] === "transcript") { html = viewTranscript(); bind = bindTranscript; }
    else if (parts[0] === "certificate") { html = viewCertificate(); bind = bindCertificate; }
    else if (parts[0] === "cevrimdisi") { html = viewOffline(); bind = bindOffline; }
    else if (parts[0] === "ses") { html = viewVoices(); bind = bindVoices; }
    else if (parts[0] === "calisma") { html = viewStudyDesk(); bind = bindStudyDesk; }
    else if (parts[0] === "tekrar") { html = viewReview(query); bind = bindReview; }
    else if (parts[0] === "hatalar") { html = viewMistakes(query); bind = bindMistakes; }
    else if (parts[0] === "karisik") { html = viewMix(query); bind = bindMix; }
    else if (parts[0] === "analiz") { html = viewAnalysis(query); bind = () => {}; }
    else if (parts[0] === "zayif") { html = viewZayif(query); bind = bindZayif; }
    else if (parts[0] === "ansiklopedi") { html = viewAnsiklopedi(query); bind = bindAnsiklopedi; }
    else if (parts[0] === "madde") { html = viewMadde(safeDecode(parts[1] || ""), +parts[2] || 0, safeDecode(parts[3] || "")); bind = bindMadde; }
    else if (parts[0] === "son72") html = viewSon72();
    else if (parts[0] === "sontur") { html = viewSonTur(query); bind = bindSonTur; }
    else if (parts[0] === "plan") { html = viewPlan(); bind = bindPlan; }
    else if (parts[0] === "sikcikan") html = viewFrequent(query);
    else if (parts[0] === "puan") { html = viewGrades(); bind = bindGrades; }
    else if (parts[0] === "karne") { html = viewKarne(); bind = bindKarne; }
    else if (parts[0] === "deneme") { html = viewVize(); bind = bindVize; }
    else if (parts[0] === "altin") { html = viewGolden(query); bind = () => bindGolden(query); }
    else if (parts[0] === "madalya") { html = viewMedals(query); bind = bindMedals; }
    else if (parts[0] === "terazi") { html = viewStakes(query); bind = () => bindStakes(query); }
    else if (parts[0] === "ters") { html = viewReverse(query); bind = bindReverse; }
    else if (parts[0] === "otopsi") { html = viewAutopsy(query); bind = bindAutopsy; }
    else if (parts[0] === "ikizler") { html = viewTwins(query); bind = bindTwins; }
    else if (parts[0] === "tarih") { html = viewTimeline(query); bind = bindTimeline; }
    else if (parts[0] === "tur") { html = viewTour(query); bind = () => bindTour(query); }
    else if (parts[0] === "silinen") { html = viewErase(query); bind = () => bindErase(query); }
    else if (parts[0] === "once") { html = viewPre(query); bind = () => bindPre(query); }
    else if (parts[0] === "kok") { html = viewRoots(); bind = bindRoots; }
    else if (parts[0] === "anlat") { html = viewTell(query); bind = () => bindTell(query); }
    else if (parts[0] === "ezan") { html = viewEzan(); bind = bindEzan; }
    else if (parts[0] === "yuruyus") { html = viewWalk(query); bind = () => bindWalk(query); }
    else if (parts[0] === "meydan") { html = viewChallenge(query); bind = bindChallenge; }
    else if (parts[0] === "eklenti") html = viewExtension();
    else if (parts[0] === "kaynaklar") html = viewSources();
    else if (parts[0] === "talep") { html = viewTalep(query); bind = bindTalep; }
    else if (parts[0] === "kavram") { html = viewKavram(query); bind = bindKavram; }
    else if (parts[0] === "notlarim") { html = viewMarks(query); bind = bindMarksPage; }
    else if (parts[0] === "harfler") { html = viewHarfler(query); bind = bindHarfler; }
    else if (parts[0] === "okuma") { html = viewOkuma(parts[1] && safeDecode(parts[1]), query); bind = () => bindOkuma(parts[1] && safeDecode(parts[1])); }
    else if (parts[0] === "oyunlar") {
      const gc = bySlug[parts[1]];
      if (!parts[1]) html = viewGames(query);
      else if (gc) { const gu = +parts[2] || 0, gk = parts[3] || "bulmaca"; html = viewGame(gc, gu, gk); bind = () => bindGame(gc, gu, gk); }
      else html = viewNotFound();
    }
    else if (parts[0] === "course" && bySlug[parts[1]]) {
      const c = bySlug[parts[1]];
      if (parts[2] === "chapter") { html = viewChapter(c, +parts[3]); bind = () => { bindReport(); bindMarks(query); bindListen(query); bindVideos(c); }; }
      else if (parts[2] === "sozluk") { html = viewGloss(c); bind = () => bindGloss(c); }
      else if (parts[2] === "videolar") { html = viewVideos(c, query); bind = () => bindVideos(c); }
      else if (parts[2] === "cizgi") { html = viewCizgi(c, +parts[3] || 0); bind = () => bindCizgi(c, +parts[3] || 0, query); }
      else if (parts[2] === "quiz") {
        if ((c.quiz || []).length) { html = viewQuiz(c); bind = () => bindQuiz(c); }
        else html = viewNoQuiz(c);
      }
      else if (parts[2] === "unit-quiz") {
        const n = +parts[3];
        if (n >= 1) { html = viewUnitQuiz(c, n); bind = () => bindUnitQuiz(c, n); }
        else { html = viewUnitQuizList(c); bind = () => {}; }
      }
      else if (parts[2] === "exams") { html = viewExamHub(c); bind = () => {}; }
      else if (parts[2] === "past") {
        const id = safeDecode(parts[3] || "");
        html = viewPastExam(c, id, query);
        bind = () => (String(query.mod || "") === "rehber" ? bindSolutionGuide(c, id) : bindPastExam(c, id));
      }
      else if (parts[2] === "translit") {
        const id = safeDecode(parts[3] || "");
        html = viewTranslit(c, id);
        bind = () => bindTranslit(c, id);
      }
      else { html = viewCourse(c); }
    } else html = viewNotFound();
    if (missing.length) html = `<div class="notice warn" role="alert"><b>Bu sayfanın bir kısmı yüklenemedi.</b> ${navigator.onLine === false ? "İnternet bağlantınız yok ve bu içerik henüz cihaza kaydedilmemiş." : "Bağlantı sorunu olabilir."} İnternete bağlanınca sayfayı yenileyin. Bir kez çevrimiçi açtıktan sonra site çevrimdışı da çalışır.</div>` + html;
    if (!parts.length) html = installBannerHtml() + todayStripHtml() + html;
    // Sayfa değişimi View Transitions ile kısa bir çapraz geçişle boyanır (Modern Web Guidance:
    // faster-spa-view-transitions / directional-navigation-transitions). Yalnızca yol değişince
    // (ör. #/sinavlar → #/ozet) canlanır; aynı sayfada süzgeç/sorgu değişimi ya da route() ile
    // yeniden çizim anında boyanır. Destek yoksa, hareket azaltma açıksa ya da sekme gizliyse doğrudan
    // boyanır. route() boyama bitmeden çözülmez: route().then(...) eskisi gibi yeni DOM'u görür.
    const path = parts.slice(0, 3).join("/");
    let painted = false;
    const paint = () => {
      if (seq !== routeSeq) return; // bu arada daha yeni bir rota başladı: o boyayacak
      painted = true;
      app.innerHTML = pageToolsHtml() + html;
      bind();
      paintPacks();
      paintStudyBadges();
      typeset(app);
      document.querySelectorAll(".nav a").forEach((a) => {
        const href = a.getAttribute("href");
        const key = parts[0] || "";
        const on = href === "#/" + key || (href === "#/calisma" && ["tekrar", "hatalar", "analiz", "plan", "kavram", "notlarim", "harfler", "ezan"].includes(key)) || (href === "#/sinavlar" && ["karisik", "sikcikan", "puan", "meydan", "deneme", "karne", "altin", "madalya", "terazi", "ters", "otopsi", "ikizler", "tarih", "tur", "silinen", "once", "kok", "anlat", "yuruyus"].includes(key));
        a.classList.toggle("active", on);
        if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
      });
      const dueSum = document.querySelector(".nav-due > summary");
      if (dueSum) dueSum.classList.toggle("active", ["calisma", "tekrar", "hatalar", "analiz", "plan", "kavram", "notlarim", "harfler"].includes(parts[0] || ""));
      // Sayfa değişince başlığı güncelle ve odağı içeriğe taşı (ekran okuyucu yeni sayfayı okusun).
      const h1 = app.querySelector("h1");
      document.title = (h1 && parts.length ? h1.textContent.trim() + " · " : "") + CONFIG.name;
      updateMeta(parts);
      if (routed) app.focus({ preventScroll: true });
      routed = true;
      window.scrollTo(0, 0);
      lastPath = path;
    };
    const animate = routed && path !== lastPath && typeof document.startViewTransition === "function"
      && !document.hidden && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate) { paint(); return; }
    try {
      const vt = document.startViewTransition(paint);
      // Hızlı art arda gezinmede önceki geçiş atlanır; ready/finished o zaman reddedilir, sessizce yut.
      vt.ready.catch(() => {});
      vt.finished.catch(() => {});
      await vt.updateCallbackDone;
    } catch (e) {
      if (painted) throw e; // boyamanın kendi hatası: eskisi gibi route()'tan yükselsin
      paint(); // geçiş başlayamadı: geçişsiz boya
    }
  }
  window.addEventListener("hashchange", route);
  route();

  // ---- PWA: service worker kaydı ve güncelleme bildirimi (offline.js bölümü yukarıda) ----
  setupServiceWorker();

  // ---- tema: sistem / açık / koyu (index.html'deki küçük betik ilk boyamadan önce uygular) ----
  const THEME_KEY = "pu.theme";
  const THEME_LABEL = { "": "Tema: sistem", light: "Tema: açık", dark: "Tema: koyu" };
  const THEME_ICON = {
    "": `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3a9 9 0 1 0 0 18V3z"/><circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`,
    light: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><path stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>`,
    dark: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>`,
  };
  function currentTheme() { try { return localStorage.getItem(THEME_KEY) || ""; } catch (e) { return ""; } }
  function applyTheme(t) {
    if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    const dark = t === "dark" || (!t && window.matchMedia("(prefers-color-scheme: dark)").matches);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? "#0d121d" : CONFIG.colors.primary;
    const btn = document.getElementById("theme-toggle");
    if (btn) { btn.innerHTML = THEME_ICON[t] + `<span>${THEME_LABEL[t].replace("Tema: ", "")}</span>`; btn.setAttribute("aria-label", THEME_LABEL[t] + ". Değiştirmek için dokun."); }
  }
  (function setupTheme() {
    const btn = document.getElementById("theme-toggle");
    applyTheme(currentTheme());
    if (btn) btn.onclick = () => {
      const next = { "": "light", light: "dark", dark: "" }[currentTheme()];
      try { if (next) localStorage.setItem(THEME_KEY, next); else localStorage.removeItem(THEME_KEY); } catch (e) { /* yok */ }
      applyTheme(next);
      showToast(THEME_LABEL[next] + (next ? "" : " (cihazın ayarını izler)"));
    };
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme(currentTheme()));
  })();

  // ---- okuma ayarları: yazı boyutu, satır aralığı, yazı tipi (index.html'deki betik ilk boyamadan önce uygular) ----
  // localStorage "pu.read" = { fs: yüzde, lh: 0|1|2, ff: "" | "sans" }; yalnızca bu cihazda saklanır.
  const READ_KEY = "pu.read";
  const READ_FS = [87.5, 100, 112.5, 125, 137.5, 150];
  function readPrefs() { try { return Object.assign({ fs: 100, lh: 0, ff: "" }, JSON.parse(localStorage.getItem(READ_KEY)) || {}); } catch (e) { return { fs: 100, lh: 0, ff: "" }; } }
  function applyRead(r) {
    const d = document.documentElement;
    d.style.fontSize = r.fs && r.fs !== 100 ? r.fs + "%" : "";
    if (r.lh) d.dataset.lh = r.lh; else delete d.dataset.lh;
    if (r.ff) d.dataset.ff = r.ff; else delete d.dataset.ff;
  }
  // Yedek hatırlatmasını bir hafta erteleyen düğme.
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#backup-later")) return;
    study.backupSnooze = Date.now();
    saveStudy();
    route();
  });

  // Üst çubuktaki sözlük menüsü: bir derse gidince, dışarı tıklayınca ve Escape ile kapanır.
  (function setupGlossNav() {
    const box = document.querySelector("[data-gloss-nav]");
    if (!box) return;
    const sum = box.querySelector("summary");
    const close = () => box.removeAttribute("open");
    box.addEventListener("click", (e) => { if (e.target.closest("a")) close(); });
    document.addEventListener("click", (e) => { if (box.open && !box.contains(e.target)) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && box.open) { close(); if (sum) sum.focus(); } });
  })();

  (function setupRead() {
    const btn = document.getElementById("read-toggle"), panel = document.getElementById("read-panel");
    if (!btn || !panel) return;
    const save = (r) => {
      try { if (r.fs === 100 && !r.lh && !r.ff) localStorage.removeItem(READ_KEY); else localStorage.setItem(READ_KEY, JSON.stringify(r)); } catch (e) { /* özel mod */ }
      applyRead(r);
      paint();
    };
    const seg = (key, opts, r) => `<div class="seg-btns" role="group">${opts.map(([v, l, cls]) => `<button type="button" data-${key}="${v}" aria-pressed="${String(r[key]) === String(v)}"${cls ? ` class="${cls}"` : ""}>${l}</button>`).join("")}</div>`;
    function paint() {
      const r = readPrefs();
      const i = READ_FS.indexOf(+r.fs);
      panel.innerHTML = `<h2>Okuma ayarları</h2>
        <p class="rp-label">Yazı boyutu</p>
        <div class="read-size"><button type="button" data-fsd="-1" aria-label="Yazıyı küçült"${i <= 0 ? " disabled" : ""}>A−</button><output aria-live="polite">%${Math.round(r.fs)}</output><button type="button" data-fsd="1" aria-label="Yazıyı büyüt"${i >= READ_FS.length - 1 ? " disabled" : ""}>A+</button></div>
        <p class="rp-label">Satır aralığı</p>${seg("lh", [[0, "Normal"], [1, "Geniş"], [2, "Çok geniş"]], r)}
        <p class="rp-label">Ders notlarının yazı tipi</p>${seg("ff", [["", "Kitap", "read-serif"], ["sans", "Düz"]], r)}
        <button type="button" class="read-reset" data-read-reset>Varsayılana dön</button>`;
    }
    const focusFirst = () => { const f = panel.querySelector("button:not([disabled])"); if (f) f.focus(); };
    // Popover API olan tarayıcıda panel üst katmanda açılır; dışına dokunma, Esc ve Android geri
    // tuşuyla kapanmayı tarayıcı yapar (Modern Web Guidance: declarative-dialog-popover-control).
    // Olmayanda eski yol: hidden + belge tıklaması + Esc dinleyicisi.
    const usePop = typeof panel.showPopover === "function";
    const isOpen = () => (usePop ? panel.matches(":popover-open") : !panel.hidden);
    const open = (on) => {
      if (usePop) { if (on !== isOpen()) panel.togglePopover(on); return; }
      panel.hidden = !on;
      btn.setAttribute("aria-expanded", String(on));
      if (on) { paint(); focusFirst(); }
    };
    if (usePop) {
      panel.popover = "auto";
      panel.hidden = false; // popover kapalıyken kendini gizler
      btn.popoverTargetElement = panel; // düğme çağıran sayılır: ona dokunmak paneli kapatıp yeniden açmaz
      // Üst katmanda düğmeye göre konumla (genişlik CSS'teki min(300px, 100vw - 32px)); sayfa
      // kayarken düğmeyle birlikte gitsin diye açıkken kaydırmada yeniden konumlanır.
      const place = () => {
        const r = btn.getBoundingClientRect(), w = Math.min(300, window.innerWidth - 32);
        panel.style.top = Math.round(r.bottom + 6) + "px";
        panel.style.left = Math.round(Math.max(8, Math.min(r.left, window.innerWidth - w - 8))) + "px";
      };
      panel.addEventListener("beforetoggle", (e) => {
        if (e.newState !== "open") return;
        paint();
        place();
      });
      panel.addEventListener("toggle", (e) => {
        const on = e.newState === "open";
        btn.setAttribute("aria-expanded", String(on));
        if (on) { focusFirst(); window.addEventListener("scroll", place, { passive: true }); window.addEventListener("resize", place); }
        else { window.removeEventListener("scroll", place); window.removeEventListener("resize", place); }
      });
    } else {
      btn.onclick = (e) => { e.stopPropagation(); open(panel.hidden); };
    }
    panel.onclick = (e) => {
      e.stopPropagation();
      const b = e.target.closest("button");
      if (!b) return;
      const r = readPrefs();
      if (b.dataset.fsd) { const i = Math.max(0, READ_FS.indexOf(+r.fs)); r.fs = READ_FS[Math.max(0, Math.min(READ_FS.length - 1, i + +b.dataset.fsd))]; }
      else if (b.dataset.lh !== undefined) r.lh = +b.dataset.lh;
      else if (b.dataset.ff !== undefined) r.ff = b.dataset.ff;
      else if (b.hasAttribute("data-read-reset")) { r.fs = 100; r.lh = 0; r.ff = ""; }
      const sel = b.dataset.fsd ? `[data-fsd="${b.dataset.fsd}"]` : b.dataset.lh !== undefined ? `[data-lh="${b.dataset.lh}"]` : b.dataset.ff !== undefined ? `[data-ff="${b.dataset.ff}"]` : "[data-read-reset]";
      save(r);
      const again = panel.querySelector(sel + ":not([disabled])");
      if (again) again.focus();
    };
    if (!usePop) {
      document.addEventListener("click", () => { if (!panel.hidden) open(false); });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) { open(false); btn.focus(); } });
    }
    window.addEventListener("hashchange", () => { if (isOpen()) open(false); });
    applyRead(readPrefs());
  })();

  // ---- bağlantı rozeti: çevrimdışıyken köşede "Çevrimdışı çalışıyorsun" ----
  function updateNetBadge() {
    const badge = document.getElementById("net-badge");
    if (badge) badge.hidden = navigator.onLine !== false;
  }
  window.addEventListener("online", updateNetBadge);
  window.addEventListener("offline", updateNetBadge);
  updateNetBadge();
})();
