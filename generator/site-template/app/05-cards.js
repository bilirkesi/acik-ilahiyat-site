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
          <div class="k-a" hidden><p>${txt(back)}${speak ? ` <button class="lp-btn k-say" type="button" data-say-k="b" aria-label="Sesli oku">🔊</button>` : ""}</p>${k.mine ? "" : `<p class="small"><a href="#/madde/${k.slug}/${k.n}/${hashStr(String(k.term).trim())}">Ansiklopedide aç</a></p>`}${kPanel(k)}${hookBox(id)}</div>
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


  // ---- #/ansiklopedi ve #/madde: kişiye özel ansiklopedi ---------------------------------
  // Her bölüm kavramı (INTERACTIVE[slug].chapters[n].concepts) bir maddedir. Madde kimliği kavram
  // kartınınkiyle aynıdır (kId: "slug:n:hash"), böylece kanca (study.hooks), kart (study.kcards) ve
  // öğrencinin kendi tanımı (study.defs) aynı kavramda buluşur. Graf katmanı (CGX().k) maddeye onu
  // soran soruları (q), çizgi roman panellerini (z) ve kitapla çelişen kart işaretini (f) ekler.
  //   defs[madde kimliği] = { t: kendi cümlesiyle tanım, u: son değişiklik }; silinen tanım boş metinle durur.
  const DEF_MAX = 400;
  const defOf = (id) => ((study.defs || {})[id] || {}).t || "";
  function saveDef(id, text) {
    const t = String(text || "").replace(/\s+/g, " ").trim().slice(0, DEF_MAX);
    if (t === defOf(id)) return;
    (study.defs || (study.defs = {}))[id] = { t, u: Date.now() };
    saveStudy();
  }
  let ansCache = null, ansSig = [];
  function ansEntries() {
    const I = INTERACTIVE(), X = CGX();
    if (ansCache && ansSig[0] === I && ansSig[1] === X) return ansCache;
    const kx = new Map((X.k || []).map((k) => [`${k.s}|${k.c}|${k.t}`, k]));
    const out = [], seen = new Set();
    for (const c of COURSES) {
      const chs = (I[c.slug] || {}).chapters || {};
      c.chapters.forEach((ch, i) => {
        const n = i + 1;
        for (const k of (chs[String(n)] || {}).concepts || []) {
          if (!k || !k.term || !k.def) continue;
          const term = String(k.term).trim(), id = kId(c.slug, n, term);
          if (seen.has(id)) continue;
          seen.add(id);
          out.push({ id, slug: c.slug, n, term, def: k.def, chTitle: ch.title || "", g: kx.get(`${c.slug}|${n}|${k.term}`) || { s: c.slug, c: n, t: term } });
        }
      });
    }
    out.sort((a, b) => a.term.localeCompare(b.term, "tr"));
    ansCache = out; ansSig = [I, X];
    return out;
  }
  const ansHref = (e) => `#/madde/${e.slug}/${e.n}/${e.id.slice(e.id.lastIndexOf(":") + 1)}`;
  const ansPast = (e) => (e.g.q || []).filter((id) => id.startsWith("p:")).length;
  // Öncelik: zayıflık × sınav sıklığı. Hiç denenmemiş maddenin zayıflığı 0.3 sayılır; böylece
  // çok sorulan ama hiç çalışılmamış madde öne çıkar, oturmuş madde (hatasız) geri düşer.
  function ansRank(e) {
    const st = conceptStats(e.g), past = ansPast(e);
    const w = st.tries ? (st.err ? st.w : st.w / 2) : 0.3;
    return { st, past, p: w * (1 + past) };
  }
  function ansBadges(e, r) {
    const b = [];
    if (defOf(e.id)) b.push(`<span class="bc-chip ans-mine">kendi tanımın</span>`);
    if (hookOf(e.id)) b.push(`<span class="bc-chip ans-mine">kancan</span>`);
    if (r.st.err) b.push(`<span class="bc-chip ans-weak">${r.st.err} hata</span>`);
    else if (r.st.tries >= 3) b.push(`<span class="bc-chip ans-ok">oturmuş</span>`);
    if (r.past) b.push(`<span class="bc-chip">${r.past} çıkmış soru</span>`);
    return b.join(" ");
  }
  function ansLi(e, r, withDef) {
    const c = bySlug[e.slug];
    // Kesme ve boşluk farkı aramayı bozmasın: "mutezile" de "Mu'tezile"yi bulur.
    const hay = `${fold(`${e.term} ${c.subject} ${defOf(e.id)} ${hookOf(e.id)}`)} ${fold(e.term).replace(/ /g, "")}`;
    const mine = defOf(e.id);
    return `<li data-hay="${esc(hay)}"><a href="${ansHref(e)}"><b>${esc(e.term)}</b></a> <span class="muted small">${esc(c.subject)} · ${e.n}. bölüm</span> ${ansBadges(e, r)}
      ${withDef ? `<p class="small ans-def">${mine ? `<b>Senin tanımın:</b> ${esc(mine)}` : txt(e.def.length > 160 ? e.def.slice(0, 157) + "…" : e.def)}</p>` : ""}</li>`;
  }
  function viewAnsiklopedi(query) {
    const slug = bySlug[query.ders] ? query.ders : "";
    const all = ansEntries();
    const head = `<p class="crumbs"><a href="#/calisma">Çalışma masan</a> / Ansiklopedim</p>
      <p class="eyebrow">Kişiye özel ansiklopedi</p><h1>Ansiklopedim</h1>
      <p class="lead muted">Her bölüm kavramı bir madde. Maddenin içinde kitaptaki tanım, kavramı soran çıkmış sorular, çizgi roman panelleri, vurguların ve senin yazdığın tanım ile kanca bir arada. Sıralama senin cevaplarına göre değişir: zorlandığın ve sınavda sık sorulan maddeler öne çıkar.</p>`;
    if (!all.length) return `${head}<p class="muted">Kavramlar yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    const list = all.filter((e) => !slug || e.slug === slug).map((e) => ({ e, r: ansRank(e) }));
    const counts = {};
    all.forEach((e) => (counts[e.slug] = (counts[e.slug] || 0) + 1));
    const chips = `<div class="chip-row filter-row">${chipLink("#/ansiklopedi", !slug, "Tümü")}${COURSES.filter((c) => counts[c.slug]).map((c) => chipLink(`#/ansiklopedi?ders=${c.slug}`, c.slug === slug, esc(c.subject))).join("")}</div>`;
    const mine = list.filter(({ e }) => defOf(e.id) || hookOf(e.id));
    const weak = list.filter(({ r }) => r.st.err).length;
    const first = list.slice().sort((a, b) => b.r.p - a.r.p || b.r.past - a.r.past).slice(0, 10);
    const groups = new Map();
    for (const x of list) {
      const L = x.e.term.charAt(0).toLocaleUpperCase("tr");
      if (!groups.has(L)) groups.set(L, []);
      groups.get(L).push(x);
    }
    const az = [...groups].map(([L, xs]) => `<section class="ans-group" data-ans-group><h3 class="ans-letter">${esc(L)}</h3><ul class="ans-list">${xs.map((x) => ansLi(x.e, x.r)).join("")}</ul></section>`).join("");
    return `${head}${chips}
      <div class="kpi-grid">
        <div class="desk-card kpi"><span class="desk-k">Madde</span><b>${list.length}</b><span class="muted small">bölüm kavramı</span></div>
        <div class="desk-card kpi"><span class="desk-k">Senin yazdıkların</span><b>${mine.length}</b><span class="muted small">kendi tanımı ya da kancası olan madde</span></div>
        <div class="desk-card kpi"><span class="desk-k">Zorlandıkların</span><b>${weak}</b><span class="muted small">sorusunda ya da kartında hatan olan madde</span></div>
      </div>
      <label class="ans-search"><span class="sr-only">Maddelerde ara</span><input type="search" id="ans-q" placeholder="Maddelerde ara (ör. Mu'tezile, ünlü uyumu)" autocomplete="off"></label>
      <div id="ans-top">
        <h2>Önce bunlar</h2>
        <p class="muted small">Zayıflığın ile çıkmış sınavlarda kaç kez sorulduğu çarpılarak sıralanır. Soru çözdükçe ve kartları tekrarladıkça değişir.</p>
        <ol class="weak-list ans-first">${first.map((x) => ansLi(x.e, x.r, true)).join("")}</ol>
        ${mine.length ? `<h2>Senin maddelerin</h2><ul class="ans-list">${mine.map((x) => ansLi(x.e, x.r, true)).join("")}</ul>` : `<p class="muted">Bir maddeyi açıp tanımı kendi cümlenle yazdığında ya da bir kanca eklediğinde burada <b>senin maddelerin</b> listesi oluşur.</p>`}
      </div>
      <h2>Tüm maddeler</h2>
      <p class="muted small" id="ans-none" hidden>Aramana uyan madde yok.</p>
      ${az}`;
  }
  function bindAnsiklopedi() {
    const q = document.getElementById("ans-q");
    if (!q) return;
    q.addEventListener("input", () => {
      const terms = tokenize(q.value);
      let any = false;
      document.getElementById("ans-top").hidden = terms.length > 0;
      document.querySelectorAll("[data-ans-group]").forEach((g) => {
        let shown = 0;
        g.querySelectorAll("li[data-hay]").forEach((li) => {
          const ok = terms.every((t) => li.dataset.hay.includes(t)) || li.dataset.hay.includes(terms.join(""));
          li.hidden = !ok;
          if (ok) shown++;
        });
        g.hidden = !shown;
        any = any || shown > 0;
      });
      document.getElementById("ans-none").hidden = any;
    });
  }

  // Kendi tanımın: kanca kutusu gibi yerinde düzenlenir.
  const defInner = (id) => {
    const t = defOf(id);
    return t ? `<p class="ans-own">${esc(t)}</p><button class="btn ghost sm-mini" type="button" data-def-edit>Düzenle</button>`
      : `<p class="muted small">Kitaptaki tanımı okuyup kapat, sonra kavramı kendi cümlenle anlat. Kendi kelimelerinle yazdığın tanım, okuduğundan daha kalıcı olur.</p><button class="btn sm-mini" type="button" data-def-edit>Kendi cümlemle yaz</button>`;
  };
  app.addEventListener("click", (e) => {
    const box = e.target.closest("[data-def]");
    if (!box) return;
    const id = box.dataset.def;
    const close = () => { box.innerHTML = defInner(id); box.querySelector("button").focus(); };
    if (e.target.closest("[data-def-edit]")) {
      box.innerHTML = `<form class="mk-form def-form"><label class="mk-f"><span>Bu kavram ne demek? Kendi cümlenle yaz.</span>
          <textarea rows="3" maxlength="${DEF_MAX}" placeholder="Kitaba bakmadan, birine anlatır gibi">${esc(defOf(id))}</textarea></label>
        <div class="btn-row"><button class="btn sm-mini" type="submit">Kaydet</button><button class="btn ghost sm-mini" type="button" data-def-cancel>Vazgeç</button>${defOf(id) ? `<button class="btn ghost sm-mini" type="button" data-def-del>Sil</button>` : ""}</div></form>`;
      box.querySelector("textarea").focus();
    } else if (e.target.closest("[data-def-cancel]")) close();
    else if (e.target.closest("[data-def-del]")) { saveDef(id, ""); close(); }
  });
  app.addEventListener("submit", (e) => {
    if (!e.target.matches(".def-form")) return;
    e.preventDefault();
    const box = e.target.closest("[data-def]");
    saveDef(box.dataset.def, box.querySelector("textarea").value);
    box.innerHTML = defInner(box.dataset.def);
    box.querySelector("button").focus();
  });
  app.addEventListener("keydown", (e) => { if (e.target.closest(".def-box")) e.stopPropagation(); });

  function czPanelAt(slug, unit, strip, panel) {
    const u = ((CIZGI()[slug] || {}).uniteler || []).find((x) => x.unite === unit);
    const s = u && u.seritler.find((x) => x.id === strip);
    const p = s && s.paneller[panel - 1];
    return p ? { p, title: s.baslik || "", href: `#/course/${slug}/cizgi/${unit}?p=s${strip}p${panel}` } : null;
  }
  function viewMadde(slug, n, h) {
    const e = ansEntries().find((x) => x.id === `${slug}:${n}:${h}`);
    const crumbs = `<p class="crumbs"><a href="#/calisma">Çalışma masan</a> / <a href="#/ansiklopedi">Ansiklopedim</a>${e ? ` / ${esc(e.term)}` : ""}</p>`;
    if (!e) return `${crumbs}<h1>Madde bulunamadı</h1><p class="muted">Bu madde artık yok ya da kavramlar henüz yüklenmedi. <a href="#/ansiklopedi">Ansiklopedine dön</a>.</p>`;
    const c = bySlug[e.slug], g = e.g, { st, past } = ansRank(e);
    const bits = [];
    if (st.right + st.wrong) bits.push(`${st.right}/${st.right + st.wrong} doğru`);
    if (st.sure) bits.push(`${st.sure} kez eminken yanlış`);
    if (st.lapses) bits.push(`kartı ${st.lapses} kez unutuldu`);
    const bank = questionBank();
    const qs = (g.q || []).filter((id) => bank.has(id));
    const qRow = (id) => {
      const x = bank.get(id), card = study.cards[id];
      const stem = String(x.q.question || x.q.stem || "").replace(/\s+/g, " ");
      const mark = !card ? `<span class="bc-chip">çözülmedi</span>` : card.ok === false ? `<span class="bc-chip ans-weak">yanlış</span>` : `<span class="bc-chip ans-ok">doğru</span>`;
      return `<li><p class="mistake-meta">${esc(x.label)} ${mark}</p><p><a href="${esc(x.href)}">${txt(stem.length > 180 ? stem.slice(0, 177) + "…" : stem)}</a></p></li>`;
    };
    // Önce yanlışlar, sonra çözülmeyenler, en son doğrular.
    const order = (id) => { const k = study.cards[id]; return !k ? 1 : k.ok === false ? 0 : 2; };
    const panels = (g.z || []).map(([u, s, p]) => czPanelAt(e.slug, u, s, p)).filter(Boolean);
    const keys = conceptKeys({ label: e.term });
    const marks = keys.length ? markList(e.slug, e.n).filter((m) => hasKeys(`${m.q} ${m.note || ""}`, keys)) : [];
    const sib = ansEntries().filter((x) => x.slug === e.slug && x.n === e.n && x.id !== e.id);
    const extras = conceptExtrasHtml(c, { label: e.term, def: e.def, unit: e.n });
    return `${crumbs}
      <article class="madde">
      <p class="eyebrow">${esc(c.subject)} · ${e.n}. bölüm${e.chTitle ? ` · ${esc(e.chTitle)}` : ""}</p>
      <h1>${esc(e.term)}</h1>
      <p class="muted small"><span class="acc-bar" style="--p:${Math.round((1 - st.w) * 100)}"><i></i></span> ${st.tries ? bits.join(" · ") || "hatasız" : "Bu maddeyi henüz sınamadın."}${past ? ` · çıkmış sınavlarda ${past} soru` : ""}</p>
      ${(g.f || []).length ? `<p><span class="bc-chip bc-duzeltme">kartı kitapla çelişiyor</span> <a class="small" href="#/course/${e.slug}/chapter/${e.n}">Bölümdeki kitap notuna bak</a></p>` : ""}
      <section class="desk-card ans-sec"><h2>Tanım</h2><p>${txt(e.def)}</p></section>
      <section class="desk-card ans-sec ans-you"><h2>Senin cümlen</h2>
        <div class="def-box" data-def="${esc(e.id)}">${defInner(e.id)}</div>
        <h3>Hafıza ipucu</h3>${hookBox(e.id)}</section>
      ${extras ? `<section class="ans-sec">${extras}</section>` : ""}
      ${qs.length ? `<section class="ans-sec"><h2>Bu kavramı soran sorular (${qs.length})</h2>
        <div class="btn-row"><button class="btn sm-mini" type="button" data-zq="${esc(qs.join(","))}">Hepsini çöz</button></div>
        <div id="session" data-mode="kavram" hidden></div>
        <ul class="mk-list">${qs.slice().sort((a, b) => order(a) - order(b)).slice(0, 12).map(qRow).join("")}</ul>
        ${qs.length > 12 ? `<p class="muted small">İlk 12 soru gösteriliyor; "Hepsini çöz" ${qs.length} sorunun tamamını açar.</p>` : ""}</section>` : ""}
      ${panels.length ? `<section class="ans-sec"><h2>Çizgi romanda</h2><div class="ans-panels">${panels.map((x) => `<a class="k-cz" href="${esc(x.href)}"><img src="${esc(x.p.gorsel)}" alt="${esc(x.p.sahne)}" width="768" height="1029" loading="lazy" decoding="async"><span>${esc(x.p.kanca || x.title)}</span></a>`).join("")}</div></section>` : ""}
      ${marks.length ? `<section class="ans-sec"><h2>Vurguların ve notların</h2><ul class="mk-list">${marks.map((m) => `<li class="mk-item"><blockquote>${esc(m.q)}</blockquote>${m.note ? `<p>${esc(m.note)}</p>` : ""}</li>`).join("")}</ul></section>` : ""}
      ${ansLinksHtml(e)}
      <div class="btn-row"><a class="btn ghost" href="#/kavram?ders=${e.slug}&bolum=${e.n}&calis=1">Bölümün kavram kartları</a><a class="btn ghost" href="#/course/${e.slug}/chapter/${e.n}">Konuyu oku</a><a class="btn ghost" href="#/ansiklopedi">Ansiklopedim</a></div>
      ${sib.length ? `<h2>Aynı bölümde</h2><div class="chip-row">${sib.map((x) => `<a class="chip" href="${ansHref(x)}">${esc(x.term)}</a>`).join("")}</div>` : ""}
      </article>`;
  }
  // Çapraz bağlar: maddeler birbirine tanımları ve sorularıyla bağlanır.
  //   tanımında geçen: bu maddenin tanımında başka bir maddenin adı geçiyor;
  //   anıldığı: başka bir maddenin tanımında bu maddenin adı geçiyor (dersler arası da);
  //   aynı ad: aynı terim başka ders ya da bölümde de madde;
  //   karıştırılan: İkizler Ringi çiftleri (twinPairs), birbirinin çeldiricisi olmuş cevaplar.
  // Kısa adlar (3 harften az anlamlı sözcük) gürültü yapmasın diye dışarıda kalır.
  const ansKeys = (e) => (e._k || (e._k = conceptKeys({ label: e.term })));
  const ansLinkable = (e) => ansKeys(e).join("").length >= 4;
  function ansLinks(e) {
    const all = ansEntries(), self = fold(e.term);
    const inDef = [], citedBy = [], same = [];
    for (const x of all) {
      if (x.id === e.id) continue;
      if (fold(x.term) === self) { same.push(x); continue; }
      if (ansLinkable(x) && hasKeys(e.def, ansKeys(x))) inDef.push(x);
      if (ansLinkable(e) && hasKeys(x.def, ansKeys(e))) citedBy.push(x);
    }
    const twins = [], seen = new Set();
    if (typeof twinPairs === "function") {
      const me = norm(e.term);
      for (const p of twinPairs(e.slug)) {
        const side = p.a === me ? 1 : p.b === me ? 0 : -1;
        if (side < 0) continue;
        const other = p.names[side], key = norm(other);
        if (seen.has(key)) continue;
        seen.add(key);
        twins.push({ name: other, e: all.find((x) => x.slug === e.slug && norm(x.term) === key) });
      }
    }
    return { inDef: inDef.slice(0, 12), citedBy: citedBy.slice(0, 12), same, twins };
  }
  const ansChip = (x, cur) => `<a class="chip" href="${ansHref(x)}">${esc(x.term)}${x.slug !== cur.slug ? ` <span class="muted small">· ${esc(bySlug[x.slug].subject)}</span>` : ""}</a>`;
  function ansLinksHtml(e) {
    const L = ansLinks(e);
    const rows = [];
    if (L.twins.length) rows.push(`<h3>Karıştırılan</h3><p class="muted small">Sorularda birbirinin yanlış şıkkı olmuş. İkisini ayıran ipucunu bul.</p><div class="chip-row">${L.twins.map((t) => (t.e ? ansChip(t.e, e) : `<span class="chip">${esc(t.name)}</span>`)).join("")}<a class="chip" href="#/ikizler?ders=${e.slug}">İkizler Ringi</a></div>`);
    if (L.same.length) rows.push(`<h3>Aynı ad, başka yerde</h3><div class="chip-row">${L.same.map((x) => `<a class="chip" href="${ansHref(x)}">${esc(bySlug[x.slug].subject)} · ${x.n}. bölüm</a>`).join("")}</div>`);
    if (L.inDef.length) rows.push(`<h3>Tanımında geçen</h3><div class="chip-row">${L.inDef.map((x) => ansChip(x, e)).join("")}</div>`);
    if (L.citedBy.length) rows.push(`<h3>Bu maddeyi anan</h3><div class="chip-row">${L.citedBy.map((x) => ansChip(x, e)).join("")}</div>`);
    return rows.length ? `<section class="ans-sec ans-links"><h2>Bağlantılı maddeler</h2>${rows.join("")}</section>` : "";
  }
  // #/ara: kavram sonucu ders sayfası yerine maddeyi açar (ad ve ders eşleşirse).
  function ansHrefFor(slug, term) {
    const f = fold(term);
    const e = ansEntries().find((x) => x.slug === slug && fold(x.term) === f);
    return e ? ansHref(e) : "";
  }
  // "Hepsini çöz" #/zayif'taki gibi soruları sayfada açar.
  const bindMadde = bindZayif;

  function ansDeskHtml() {
    const all = ansEntries();
    if (!all.length) return "";
    const mine = all.filter((e) => defOf(e.id) || hookOf(e.id)).length;
    return `<a class="desk-card desk-action" href="#/ansiklopedi">
      <span class="desk-k">Ansiklopedim</span>
      <b class="desk-n">${all.length}</b>
      <span>madde${mine ? `, ${mine} tanesinde senin cümlen var` : "; zorlandıkların ve sık sorulanlar önde"}</span>
      <span class="btn ghost">Ansiklopediyi aç</span>
    </a>`;
  }
