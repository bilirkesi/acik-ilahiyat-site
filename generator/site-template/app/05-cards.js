  // ---- #/kavram: kavram desteleri -----------------------------------------------------
  // Bölüm raporundaki kavram kartları (INTERACTIVE[slug].chapters[n].concepts: { term, def }) her
  // bölüm için bir deste olur. Kartlar soru kartlarıyla aynı FSRS-4.5 planlamasını kullanır ama ayrı
  // saklanır (study.kcards), böylece soru istatistiklerine, Hatalarım'a ve sınav planı sayımlarına
  // karışmaz. Yön: kavramdan tanıma ya da tanımdan kavrama (study.kdir).
  //   kcards["slug:n:hash"] = { s, d, due, last, reps, lapses, ivl }
  const kId = (slug, n, term) => `${slug}:${n}:${hashStr(String(term).trim())}`;
  const kSlug = (id) => id.slice(0, id.indexOf(":"));
  function conceptDecks() {
    const out = [];
    for (const c of COURSES) {
      const chs = ((INTERACTIVE()[c.slug] || {}).chapters) || {};
      c.chapters.forEach((ch, i) => {
        const list = ((chs[String(i + 1)] || {}).concepts || []).filter((k) => k && k.term && k.def);
        // Vurgudan yapılan kendi kartların da bölümün destesine girer.
        const mine = markList(c.slug, i + 1).filter((m) => m.k && m.k.f && m.k.b).map((m) => ({ id: markCardId(m), term: m.k.f, def: m.k.b, mine: true }));
        if (list.length || mine.length) out.push({ slug: c.slug, n: i + 1, title: ch.title, cards: list.map((k) => ({ id: kId(c.slug, i + 1, k.term), term: k.term, def: k.def })).concat(mine) });
      });
    }
    return out;
  }
  // Kavramın çizgi roman paneli: cevapla birlikte küçük görseli ve panele bağlantı. Deste site bölümüdür,
  // çizgi roman AÖF ünitesi: bölümün üniteleri bookCheck.uniteler'den (yoksa bölüm = ünite); arama yalnız
  // o ünitelerin panellerinde. Dersin tümünde aramak kavramı başka ünitenin paneline bağlıyordu.
  function kPanel(k) {
    const c = bySlug[k.slug];
    if (!(c.cizgi || []).length) return "";
    const units = ((c.chapters[k.n - 1] || {}).bookCheck || {}).uniteler || [k.n];
    const hit = units.map((u) => czPanelHit(k.slug, u, `${k.term} ${k.def}`)).find(Boolean);
    return hit ? `<a class="k-cz" href="${esc(hit.href)}"><img src="${esc(hit.gorsel)}" alt="${esc(hit.sahne)}" width="768" height="1029" loading="lazy" decoding="async"><span>Çizgi romanda gör</span></a>` : "";
  }
  const kDue = (now) => Object.entries(study.kcards || {}).filter(([id, c]) => bySlug[kSlug(id)] && c.due <= (now || Date.now()));

  // ---- kendi kancan: öğrencinin kendi yazdığı çağrışım ----
  // hooks[kart kimliği] = { t: metin, u: son değişiklik }; soru, kavram ve tarih olayı aynı depoyu kullanır.
  // Silinen kanca boş metinle durur (yedek birleşince geri gelmesin).
  const HOOK_MAX = 200;
  const hookOf = (id) => ((study.hooks || {})[id] || {}).t || "";
  function saveHook(id, text) {
    const t = String(text || "").replace(/\s+/g, " ").trim().slice(0, HOOK_MAX);
    if (t === hookOf(id)) return;
    (study.hooks || (study.hooks = {}))[id] = { t, u: Date.now() };
    saveStudy();
  }
  // Kanca cevabın kendisini içeriyorsa sorudan önce gösterilmez: yoksa hatırlama değil okuma olur.
  function hookLeaks(hook, answers) {
    const h = ` ${norm(hook)} `;
    return answers.some((a) => {
      const n = norm(a), raw = String(a || "").trim();
      return n ? h.includes(n.length > 2 ? " " + n : ` ${n} `) : !!raw && String(hook).includes(raw);
    });
  }
  function hookHint(id, answers) {
    const t = hookOf(id);
    if (!t) return "";
    return hookLeaks(t, answers) ? `<p class="hook muted small">Kancan cevabı içeriyor; cevaptan sonra göreceksin.</p>` : `<p class="hook"><b>Kancan:</b> ${esc(t)}</p>`;
  }
  const hookInner = (id) => {
    const t = hookOf(id);
    return t ? `<p class="hook"><b>Kancan:</b> ${esc(t)}</p><button class="btn ghost sm-mini" type="button" data-hook-edit>Düzenle</button> <a class="small" href="#/notlarim">Kancalarım</a>`
      : `<button class="btn ghost sm-mini" type="button" data-hook-edit>Kendi kancanı yaz</button>`;
  };
  const hookBox = (id) => `<div class="hook-box" data-hook="${esc(id)}">${hookInner(id)}</div>`;
  // Tek dinleyici: kutu hangi sayfada basılırsa basılsın çalışır. Formdaki tuşlar oturumun 1-4 ve
  // boşluk kısayollarına ulaşmaz, yoksa yazarken kart puanlanırdı.
  app.addEventListener("click", (e) => {
    const box = e.target.closest("[data-hook]");
    if (!box) return;
    const id = box.dataset.hook;
    const close = () => { box.innerHTML = hookInner(id); box.querySelector("button").focus(); };
    if (e.target.closest("[data-hook-edit]")) {
      box.innerHTML = `<form class="mk-form hook-form"><label class="mk-f"><span>Bunu sana ne hatırlatır?</span>
          <textarea rows="2" maxlength="${HOOK_MAX}" placeholder="Bir resim, ses benzerliği ya da tuhaf bir sahne">${esc(hookOf(id))}</textarea></label>
        <p class="muted small">Cevabı yazma, cevabı çağrıştıranı yaz.${id.includes(":t-") ? "" : " Kart tekrara geldiğinde önce bunu göreceksin."}</p>
        <div class="btn-row"><button class="btn sm-mini" type="submit">Kaydet</button><button class="btn ghost sm-mini" type="button" data-hook-cancel>Vazgeç</button>${hookOf(id) ? `<button class="btn ghost sm-mini" type="button" data-hook-del>Sil</button>` : ""}</div></form>`;
      box.querySelector("textarea").focus();
    } else if (e.target.closest("[data-hook-cancel]")) close();
    else if (e.target.closest("[data-hook-del]")) { saveHook(id, ""); close(); }
  });
  app.addEventListener("submit", (e) => {
    if (!e.target.matches(".hook-form")) return;
    e.preventDefault();
    const box = e.target.closest("[data-hook]");
    saveHook(box.dataset.hook, box.querySelector("textarea").value);
    box.innerHTML = hookInner(box.dataset.hook);
    box.querySelector("button").focus();
  });
  app.addEventListener("keydown", (e) => { if (e.target.closest(".hook-box")) e.stopPropagation(); });
  const hookIds = () => Object.keys(study.hooks || {}).filter(hookOf);
  const hookSlug = (id) => (bySlug[kSlug(id)] ? kSlug(id) : courseOfId(id));
  // #/notlarim listesi. Sorusu bulunamayan kanca (paket inmedi, içerik değişti) yine de görünür.
  function hooksHtml(slug) {
    const ids = hookIds().filter((id) => !slug || hookSlug(id) === slug);
    if (!ids.length) return "";
    const bank = reviewBank(), at = new Map();
    conceptDecks().forEach((d) => d.cards.forEach((k) => at.set(k.id, [k.term, `${d.n}. bölüm kavramı`, `#/course/${d.slug}/chapter/${d.n}`])));
    tlEvents().forEach((x) => at.set(x.id, [x.name, `${x.n}. bölüm, tarih`, `#/tarih?unite=${x.n}`]));
    const rows = ids.sort((a, b) => study.hooks[b].u - study.hooks[a].u).map((id) => {
      const x = bank.get(id), c = bySlug[hookSlug(id)];
      const [stem, label, href] = x ? [String(x.q.question || x.q.stem || "").replace(/\s+/g, " "), x.label, x.href] : at.get(id) || ["Bu kancanın kartı şu an bulunamadı", "", ""];
      const short = stem.length > 140 ? stem.slice(0, 137) + "…" : stem;
      return `<li class="mk-item"><p class="mistake-meta">${c ? esc(c.subject) : ""}${label ? ` · ${esc(label)}` : ""}</p>
        <p>${href ? `<a href="${esc(href)}">${txt(short)}</a>` : esc(short)}</p>${hookBox(id)}</li>`;
    }).join("");
    return `<h2 class="mk-course" id="kancalar">Kancaların</h2><ul class="mk-list">${rows}</ul>`;
  }

  function kavramDeskHtml() {
    const due = kDue().length;
    return `<a class="desk-card desk-action" href="#/kavram">
      <span class="desk-k">Kavram desteleri</span>
      <b class="desk-n">${due}</b>
      <span>${due ? "kavram bugün tekrar bekliyor" : Object.keys(study.kcards || {}).length ? "kavram bekliyor, bugünlük tamam" : "bölümlerin kavramlarını 1-2 dakikalık destelerle çalış"}</span>
      <span class="btn ghost">${due ? "Kavramları tekrarla" : "Destelere bak"}</span>
    </a>`;
  }

  function viewKavram(query) {
    const decks = conceptDecks();
    const slug = bySlug[query.ders] ? query.ders : "";
    const n = +query.bolum || 0;
    const head = `<p class="crumbs"><a href="#/calisma">Çalışma masan</a> / Kavram desteleri</p>`;
    if (!decks.length) return `${head}<h1>Kavram desteleri</h1><p class="muted">Kavram kartları yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    if (query.calis) {
      const deck = decks.find((d) => d.slug === slug && d.n === n);
      const title = deck ? `${bySlug[slug].subject} · ${n}. bölüm` : slug ? `${bySlug[slug].subject} · bekleyen kavramlar` : "Bekleyen kavramlar";
      return `${head}<div class="quiz-head"><div><p class="eyebrow">Kavram destesi</p><h1 style="margin:0">${esc(title)}</h1></div></div>
        ${deck ? `<p class="muted">${esc(deck.title)}</p>` : ""}
        <div id="k-session" data-course="${esc(slug)}" data-n="${n}"></div>`;
    }
    const due = kDue();
    const dir = study.kdir === "tanim" ? "tanim" : "kavram";
    const shown = decks.filter((d) => !slug || d.slug === slug);
    const rows = shown.map((d) => {
      const seen = d.cards.filter((k) => (study.kcards || {})[k.id]);
      const dd = seen.filter((k) => study.kcards[k.id].due <= Date.now()).length;
      const mature = seen.filter((k) => study.kcards[k.id].s >= 21).length;
      const pctSeen = Math.round((seen.length / d.cards.length) * 100);
      return `<li class="k-deck">
        <div><b>${esc(bySlug[d.slug].subject)} · ${d.n}. bölüm</b><span>${txtPlain(d.title)}</span>
          <small>${d.cards.length} kavram · ${d.cards.length - seen.length ? `${d.cards.length - seen.length} yeni` : "hepsi görüldü"}${dd ? ` · <b>${dd} bekliyor</b>` : ""}${mature ? ` · ${mature} oturmuş` : ""}</small>
          <span class="k-meter" aria-hidden="true"><i style="width:${pctSeen}%"></i></span></div>
        <a class="btn${dd || seen.length < d.cards.length ? "" : " ghost"}" href="#/kavram?ders=${encodeURIComponent(d.slug)}&bolum=${d.n}&calis=1">Çalış</a>
      </li>`;
    }).join("");
    return `${head}<p class="eyebrow">Öğrenme döngüsü</p><h1>Kavram desteleri</h1>
      <p class="lead muted">Her bölümün temel kavramları kısa bir deste. Kartı çevir, hatırlayıp hatırlamadığını işaretle; zorlandığın kavram yakında, bildiğin kavram haftalar sonra yeniden gelir.</p>
      <div class="desk-card k-top">
        <div><b class="desk-n">${due.length}</b><span> kavram bugün tekrar bekliyor</span></div>
        ${due.length ? `<a class="btn" href="#/kavram?calis=1${slug ? "&ders=" + encodeURIComponent(slug) : ""}">Tekrara başla</a>` : ""}
      </div>
      <fieldset class="seg k-dir" id="k-dir"><legend>Kart yönü</legend>
        <label class="seg-opt"><input type="radio" name="kdir" value="kavram"${dir === "kavram" ? " checked" : ""}><span><b>Kavram → tanım</b><small>Kavramı gör, tanımını hatırla</small></span></label>
        <label class="seg-opt"><input type="radio" name="kdir" value="tanim"${dir === "tanim" ? " checked" : ""}><span><b>Tanım → kavram</b><small>Sınavdaki gibi: tanımdan kavramı bul</small></span></label>
      </fieldset>
      ${courseFilterHtml("kavram", slug, Object.fromEntries(COURSES.map((c) => [c.slug, decks.filter((d) => d.slug === c.slug).reduce((a, d) => a + d.cards.length, 0)]).filter(([, v]) => v)))}
      <ul class="k-decks">${rows}</ul>
      <p class="muted small">Kavram tekrarları seriye sayılır ve <a href="#/cevrimdisi?b=yedek">yedek koduna</a> dahildir.</p>`;
  }

  function bindKavram() {
    const dirBox = document.getElementById("k-dir");
    if (dirBox) dirBox.addEventListener("change", (e) => { study.kdir = e.target.value; saveStudy(); });
    const root = document.getElementById("k-session");
    if (root) runKavram(root);
  }

  async function kSpeak(text, slug) {
    const synth = window.speechSynthesis;
    if (!synth) return;
    if (lis && lis.playing) lisStop();
    synth.cancel();
    const lang = courseLang(slug);
    const vs = await voicesReady(1500);
    const v = pickVoice(vs, lang);
    if (!v) {
      showToast(`Bu cihazda ${langName(lang)} okuma sesi bulunamadı.`, "Nasıl eklerim?", () => { location.hash = "#/ses"; });
      return;
    }
    const u = new SpeechSynthesisUtterance(String(text).replace(OTA_RUN, " ").replace(/\s+/g, " ").trim());
    u.lang = speechTag(lang);
    u.rate = study.lrate || 1;
    try { u.voice = v; } catch (e) { /* ses atanamadi */ }
    synth.speak(u);
  }

  // ---- kaydırarak değerlendirme (flash kartlar) -------------------------------------
  // modern-web-guidance "swipe-to-remove": kart, üç sütunlu yatay bir scroll-snap izinin ortasındadır
  // (sol boşluk | kart | sağ boşluk). Kaydırma tarayıcının kendi kaydırmasıdır (jest kütüphanesi yok);
  // kartın izde görünen payı %40'ın altına inince (yarıyı geçen kart bırakılınca zaten boşluğa oturur) IntersectionObserver karar verir. Sağa = İyi,
  // sola = Bilemedim. Düğmeler ve 1-4 tuşları aynen kalır: kaydırma yalnızca kısayoldur.
  const SWIPE_HINT = `<p class="sw-hint" aria-hidden="true">Kartı kaydır: sağa <b>İyi</b>, sola <b>Bilemedim</b></p>`;
  function swipeRate(track, onSwipe) {
    const off = () => {};
    if (!track || !("IntersectionObserver" in window)) return off;
    const content = track.querySelector(".sw-content");
    track.classList.add("on");
    const w = track.clientWidth;
    if (!content || !w) { track.classList.remove("on"); return off; }
    track.scrollLeft = w; // ortadaki karta otur (scroll-initial-target her tarayıcıda yok)
    let done = false;
    const io = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      if (done || !e.rootBounds) return;
      const dx = e.boundingClientRect.x - e.rootBounds.x;
      if (e.intersectionRatio < 0.4 && Math.abs(dx) > w / 2) {
        done = true;
        io.disconnect();
        onSwipe(dx > 0 ? "right" : "left");
        return;
      }
      track.classList.toggle("hot", e.intersectionRatio < 0.85);
      if (Math.abs(dx) > 1) track.dataset.dir = dx > 0 ? "right" : "left";
    }, { root: track, threshold: [0.4, 0.85] });
    io.observe(content);
    return () => { done = true; io.disconnect(); };
  }

  function runKavram(root) {
    const decks = conceptDecks();
    const slug = root.dataset.course, n = +root.dataset.n;
    const byId = new Map();
    decks.forEach((d) => d.cards.forEach((k) => byId.set(k.id, Object.assign({ slug: d.slug, n: d.n }, k))));
    const kc = study.kcards || (study.kcards = {});
    let queue;
    if (n) {
      const deck = decks.find((d) => d.slug === slug && d.n === n);
      const cards = deck ? deck.cards : [];
      const due = cards.filter((k) => kc[k.id] && kc[k.id].due <= Date.now() + 20 * 60000).sort((a, b) => kc[a.id].due - kc[b.id].due);
      const fresh = cards.filter((k) => !kc[k.id]);
      queue = due.concat(fresh).map((k) => k.id);
      if (!queue.length) queue = shuffle(cards.map((k) => k.id)); // hepsi ileride: istersen yine de çalış
    } else {
      queue = kDue(Date.now() + 20 * 60000).filter(([id]) => byId.has(id) && (!slug || kSlug(id) === slug)).sort((a, b) => a[1].due - b[1].due).map(([id]) => id);
    }
    const reverse = study.kdir === "tanim";
    const tally = { done: 0, again: 0 };
    const total0 = queue.length;
    const speak = "speechSynthesis" in window;
    let keyHandler = null;
    const setKeys = (fn) => {
      if (keyHandler) document.removeEventListener("keydown", keyHandler);
      keyHandler = fn;
      if (fn) document.addEventListener("keydown", fn);
    };
    if (!queue.length) {
      root.innerHTML = `<div class="desk-card empty-state"><h3>Bekleyen kavram yok</h3><p class="muted">Bugünlük kavram tekrarın bitti. Yeni bir bölümün destesini açabilirsin.</p><div class="btn-row"><a class="btn" href="#/kavram">Destelere dön</a></div></div>`;
      return;
    }
    function next() {
      if (!document.body.contains(root)) return setKeys(null);
      const id = queue.shift();
      if (!id) return finish();
      const k = byId.get(id);
      if (!k) return next();
      const card = kc[id];
      const front = reverse ? k.def : k.term, back = reverse ? k.term : k.def;
      const left = queue.length + 1;
      root.innerHTML = `<div class="hud session-hud">
          <div class="hud-item"><span class="hud-k">Kalan</span><span class="hud-v">${left}</span></div>
          <div class="hud-item"><span class="hud-k">Bitti</span><span class="hud-v">${tally.done}</span></div>
          <div class="hud-bar" aria-hidden="true"><i style="width:${Math.min(100, (tally.done / (tally.done + left)) * 100)}%"></i></div>
        </div>
        <div class="sw-track" data-r="İyi" data-l="Bilemedim"><div class="k-flash sw-content${reverse ? " rev" : ""}">
          <p class="review-src"><span class="chip">${esc(bySlug[k.slug].subject)}</span> <span>${k.n}. bölüm</span>${card ? "" : ` <span class="badge none">Yeni</span>`}</p>
          <p class="k-q">${txt(front)}${speak ? ` <button class="lp-btn k-say" type="button" data-say-k="f" aria-label="Sesli oku">🔊</button>` : ""}</p>
          ${hookHint(id, [back])}
          <div class="k-a" hidden><p>${txt(back)}${speak ? ` <button class="lp-btn k-say" type="button" data-say-k="b" aria-label="Sesli oku">🔊</button>` : ""}</p>${kPanel(k)}${hookBox(id)}</div>
          <div class="btn-row game-actions" id="k-actions"><button class="btn" type="button" id="k-show">${reverse ? "Kavramı göster" : "Tanımı göster"}</button></div>
        </div></div>`;
      root.querySelectorAll("[data-say-k]").forEach((b) => (b.onclick = () => kSpeak(b.dataset.sayK === "f" ? front : back, k.slug)));
      const actions = root.querySelector("#k-actions");
      const show = () => {
        root.querySelector(".k-a").hidden = false;
        const grades = [[1, "Bilemedim"], [2, "Zor"], [3, "İyi"], [4, "Kolay"]];
        actions.innerHTML = `<p class="rate-q">Ne kadar iyi hatırladın?</p>
          <div class="rate-row">${grades.map(([g, label]) => `<button class="btn${g === 3 ? "" : " ghost"} rate" type="button" data-g="${g}"><span>${label}</span><small>${fmtInterval(card || {}, g)}</small></button>`).join("")}</div>
          ${SWIPE_HINT}`;
        let unswipe = () => {};
        const rate = (g) => {
          unswipe();
          const now = Date.now();
          const key = dayKey(now), wasActive = isActive(key);
          const nc = fsrsNext(card, g, now);
          kc[id] = { s: nc.s, d: nc.d, due: nc.due, last: nc.last, reps: nc.reps, lapses: nc.lapses, ivl: nc.ivl };
          const day = dayRec(key);
          day.kav = (day.kav || 0) + 1;
          saveStudy();
          afterActivity(wasActive, key);
          tally.done++;
          if (g === 1) { tally.again++; queue.splice(Math.min(queue.length, 3), 0, id); }
          next();
        };
        actions.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => rate(+b.dataset.g)));
        actions.querySelector('[data-g="3"]').focus();
        setKeys((e) => { const g = +e.key; if (g >= 1 && g <= 4) { e.preventDefault(); rate(g); } });
        unswipe = swipeRate(root.querySelector(".sw-track"), (dir) => rate(dir === "right" ? 3 : 1));
      };
      root.querySelector("#k-show").onclick = show;
      // Telefonda tek elle: kartın önyüzüne dokunmak da cevabı açar (🔊 düğmesi hariç).
      root.querySelector(".k-q").onclick = (e) => { if (!e.target.closest("button") && root.querySelector(".k-a").hidden) show(); };
      root.querySelector("#k-show").focus();
      setKeys((e) => { if ((e.key === " " || e.key === "Enter") && e.target.tagName !== "A") { e.preventDefault(); show(); } });
    }
    function finish() {
      setKeys(null);
      const soon = Object.values(kc).filter((c) => c.due < addDays(dayStart(Date.now()), 2)).length;
      const deck = n ? conceptDecks().find((d) => d.slug === slug && d.n === n) : null;
      const nextDeck = deck ? conceptDecks().find((d) => d.slug === slug && d.n === n + 1) : null;
      root.innerHTML = `<div class="result pass game-result">
        <p class="eyebrow">Deste bitti</p>
        <h2>${total0} kavram · ${tally.again ? `${tally.again} kez tekrar` : "hepsi ilk seferde"}</h2>
        <ul class="game-stats">
          <li><b>${streakInfo().n}</b> gün seri</li>
          <li><b>${soon}</b> kavram yarına kadar</li>
        </ul>
        <div class="btn-row">
          <a class="btn ghost on-dark" href="#/kavram">Destelere dön</a>
          ${nextDeck ? `<a class="btn ghost on-dark" href="#/kavram?ders=${encodeURIComponent(slug)}&bolum=${n + 1}&calis=1">Sonraki bölümün destesi</a>` : ""}
          ${deck ? `<a class="btn ghost on-dark" href="#/course/${slug}/chapter/${n}">Bölüme dön</a>` : ""}
        </div></div>`;
    }
    next();
  }

  applyFreeze();

