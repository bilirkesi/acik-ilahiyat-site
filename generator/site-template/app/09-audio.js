  // ---- okuma sesi yardimi ---------------------------------------------------
  // Cihazin hangi dilleri okuyabildigini gosterir ve eksik dilin nasil eklenecegini
  // anlatir. "Notlari dinle" derse dilinde okur; cihazda o dilin sesi yoksa notlar
  // yanlis telaffuzla okunacagi icin okuma durur ve buraya yonlendirilir.
  const VOICE_STEPS = {
    windows: [
      "Ayarlar → Zaman ve dil → <b>Dil ve bölge</b> (Windows 11) ya da Ayarlar → Zaman ve dil → <b>Konuşma</b> (Windows 10).",
      "İngilizce (United States) dilini ekleyin.",
      "Konuşma bölümünde <b>Manage voices / Sesleri yönet</b> (ya da <b>Add voices / Ses ekle</b>) düğmesine basın.",
      "Listedeki bir İngilizce sesi seçip <b>Add / Ekle</b> (indirme) düğmesine basın ve indirmeyi bekleyin.",
      "Tarayıcıyı tamamen kapatıp yeniden açın.",
    ],
    android: [
      "Ayarlar → Sistem → <b>Dil ve giriş yöntemleri</b> → <b>Metin okuma</b> (Text-to-speech).",
      "<b>Tercih edilen motor</b> olarak <b>Google Konuşma</b> (Speech Services by Google) seçili olmalı.",
      "Diller listesinde <b>English (United States)</b> satırının yanındaki indirme simgesine basın.",
      "Play Store'dan <b>Speech Recognition &amp; Synthesis</b> uygulamasını güncelleyin.",
      "Tarayıcıyı kapatıp yeniden açın.",
    ],
    ios: [
      "Ayarlar → <b>Erişilebilirlik</b> → <b>Sesli İçerik</b> → <b>Konuşma</b> → <b>Sesler</b>.",
      "<b>English (United States)</b> (ya da UK) sesini seçip indirin.",
      "İndirme bittikten sonra tarayıcıyı kapatıp yeniden açın.",
      "İndirdiğiniz sesi tarayıcıya tanıtmak gerekirse: Ayarlar → Erişilebilirlik → Sesli İçerik → Konuşma → Sesler bölümünde yeni sesin <b>...</b> menüsünden tarayıcı seçin.",
    ],
    macos: [
      "Sistem Ayarları → <b>Erişilebilirlik</b> → <b>Konuşma içeriği</b> → <b>Sistem sesi</b> → <b>Yönet</b>.",
      "İngilizce seslerin yanındaki indirme düğmesine basın.",
      "İndirdiğiniz sesi seçip <b>Manage Voices / Sesleri yönet</b> bölümünden tarayıcıya tanıtın.",
      "Tarayıcıyı kapatıp yeniden açın.",
    ],
    chromeos: [
      "Ayarlar → <b>Erişilebilirlik</b> → <b>Konuşma</b> → <b>Yeni ses ekle</b>.",
      "İngilizce (United States) sesini indirin.",
      "Tarayıcıyı kapatıp yeniden açın.",
    ],
    linux: [
      "Sistemde konuşma motoru kurulu olmalı. Debian/Ubuntu'da: <code>sudo apt install speech-dispatcher espeak-ng</code>",
      "Sonra tarayıcıyı kapatıp yeniden açın.",
      "İngilizce sesi sistemde kurulu değilse, <code>espeak-ng</code> paketinin İngilizce verisi yeterlidir.",
    ],
  };
  function voicePlatform() {
    const ua = navigator.userAgent || "";
    if (/Windows/i.test(ua)) return "windows";
    if (/Android/i.test(ua)) return "android";
    if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
    if (/CrOS/i.test(ua)) return "chromeos";
    if (/Macintosh|Mac OS X/i.test(ua)) return "macos";
    if (/Linux|X11/i.test(ua)) return "linux";
    return "windows";
  }
  const VOICE_PLATFORM_NAME = {
    windows: "Windows", android: "Android", ios: "iPhone / iPad",
    macos: "macOS", chromeos: "ChromeOS", linux: "Linux",
  };
  // Dersin okunabilmesi icin gereken diller (site diline gore).
  const courseLangCodes = () => [...new Set(COURSES.map((c) => c.language || "tr"))];
  const voiceByLang = (voices, lang) => pickVoice(voices, lang);

  // Osmanlıca okunuş: .ota.say öğesine dokununca cihazın Türkçe sesiyle okur.
  function trVoice() {
    return voiceFor("tr");
  }
  // Çeviriyazı işaretlerini sese uygun hâle getirir: ñ → n, ez-ber → ezber, çık- → çık.
  // Şapkalı ünlüler düz ünlüye iner (bazı Türkçe sesler baştaki â'yı yutar: âmir → "mir"),
  // kesme işareti (ayın/hemze) düşer: mes'ele → mesele.
  const PLAIN = { "â": "a", "î": "i", "û": "u", "Â": "A", "Î": "İ", "Û": "U", "ñ": "n", "Ñ": "N" };
  const sayText = (s) => s.replace(/[âîûÂÎÛñÑ]/g, (ch) => PLAIN[ch]).replace(/['’‘]/g, "")
    .replace(/(\p{L})-(?=\p{L})/gu, "$1").replace(/-/g, "");
  let saying = null;
  function speakOta(el) {
    const synth = window.speechSynthesis;
    if (!synth) return;
    if (lis && lis.playing) lisStop();
    synth.cancel();
    if (saying) saying.classList.remove("speaking");
    if (saying === el) { saying = null; return; }
    const u = new SpeechSynthesisUtterance(sayText(el.dataset.say));
    u.lang = "tr-TR";
    u.rate = 0.85;
    const v = trVoice();
    if (v) { try { u.voice = v; } catch (e) { /* ses atanamadi */ } }
    else if (synth.getVoices().length) showToast("Bu cihazda Türkçe okuma sesi bulunamadı. Telefon ayarlarındaki Metin okuma (TTS) bölümünden Türkçe sesi indirebilirsin.");
    const done = () => { el.classList.remove("speaking"); if (saying === el) saying = null; };
    u.onend = done;
    u.onerror = done;
    el.classList.add("speaking");
    saying = el;
    synth.speak(u);
  }
  if ("speechSynthesis" in window) speechSynthesis.getVoices();
  document.addEventListener("click", (e) => {
    const el = e.target.closest(".ota.say");
    if (!el || el.closest("button, label, a, summary")) return;
    e.preventDefault();
    speakOta(el);
  });
  document.addEventListener("keydown", (e) => {
    if ((e.key !== "Enter" && e.key !== " ") || !e.target.matches || !e.target.matches(".ota.say")) return;
    e.preventDefault();
    speakOta(e.target);
  });
  // Sayfada tek video oynasın: yeni bir şerit videosu başlayınca öncekini durdur.
  document.addEventListener("play", (e) => {
    const playing = e.target;
    if (!(playing instanceof HTMLVideoElement)) return;
    playing.playbackRate = study.vrate || 1;
    document.querySelectorAll("video").forEach((v) => { if (v !== playing && !v.paused) v.pause(); });
  }, true);
  // Şerit videosu araçları: hız ve uyku sayacı.
  const VIDEO_DB = "pu-video";
  const VIDEO_STORE = "files";
  function videoStoreOk() { try { return "indexedDB" in window && !!indexedDB; } catch (e) { return false; } }
  function videoDb() {
    return new Promise((res, rej) => {
      const req = indexedDB.open(VIDEO_DB, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(VIDEO_STORE)) req.result.createObjectStore(VIDEO_STORE); };
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
  }
  async function videoRun(mode, key, value) {
    const db = await videoDb();
    return new Promise((res, rej) => {
      const store = db.transaction(VIDEO_STORE, mode).objectStore(VIDEO_STORE);
      const req = mode === "readonly" ? store.get(key) : value === null ? store.delete(key) : store.put(value, key);
      req.onsuccess = () => res(req.result || null);
      req.onerror = () => rej(req.error);
    });
  }
  async function videoStored(rel) { return videoStoreOk() ? videoRun("readonly", rel).catch(() => null) : null; }
  async function hydrateCizgiVideos() {
    if (!videoStoreOk()) return;
    for (const v of document.querySelectorAll("figure.cz-video video[data-rel]")) {
      const hit = await videoStored(v.dataset.rel);
      const btn = v.closest("figure").querySelector(".cz-off");
      if (hit) {
        v.src = URL.createObjectURL(hit);
        if (btn) btn.textContent = "Çevrimdışından çıkar";
      }
    }
  }
  let sleepTimer = 0;
  function wireCizgiPlayer(fig) {
    const v = fig.querySelector("video");
    fig.querySelectorAll(".cz-rate").forEach((b) => {
      b.addEventListener("click", () => {
        const r = Number(b.dataset.rate) || 1;
        if (v) v.playbackRate = r;
        study.vrate = r;
        saveStudy();
        fig.querySelectorAll(".cz-rate").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      });
    });
    const sleep = fig.querySelector(".cz-sleep");
    if (sleep) sleep.addEventListener("click", () => {
      clearTimeout(sleepTimer);
      const mins = Number(sleep.dataset.sleep) || 30;
      if (sleep.getAttribute("aria-pressed") === "true") {
        sleep.removeAttribute("aria-pressed");
        sleep.textContent = `${mins} dk sonra dur`;
        return;
      }
      sleep.setAttribute("aria-pressed", "true");
      sleep.textContent = `${mins} dk: açık`;
      sleepTimer = setTimeout(() => {
        document.querySelectorAll("video, audio").forEach((m) => m.pause());
        document.querySelectorAll(".cz-sleep").forEach((b) => { b.removeAttribute("aria-pressed"); b.textContent = `${mins} dk sonra dur`; });
      }, mins * 60000);
    });
    const off = fig.querySelector(".cz-off");
    if (off) off.addEventListener("click", async () => {
      if (!videoStoreOk()) { off.textContent = "Tarayıcı desteklemiyor"; return; }
      const rel = off.dataset.off;
      off.textContent = "Kaydediliyor…";
      try {
        if (await videoStored(rel)) {
          await videoRun("readwrite", rel, null);
          off.textContent = "Çevrimdışına al";
          return;
        }
        const res = await fetch(rel, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        await videoRun("readwrite", rel, await res.blob());
        off.textContent = "Çevrimdışından çıkar";
      } catch (err) {
        off.textContent = "Kaydedilemedi";
      }
    });
  }

  // ---- sesli dersler: bölümün NotebookLM sesli özeti (gerçek ses dosyası) ---------------------
  // data/<slug>/audio.json → c.audio["n"] = { src, dur, bytes } (build.py). <audio> öğesiyle çalınır; cihaz
  // sesinden farklı olarak telefon kilitliyken de sürer, kilit ekranından ve kulaklıktan yönetilir
  // (Media Session). Konum study.aud["slug:n"] = { at, done }, hız study.arate. İki dakika dinlemek o günü
  // aktif sayar (day.lis). Çevrimdışı için "<slug>-ses" paketi indirilir; sw.js oradan Range yanıtıyla sunar.
  const AUDIO_RATES = [1, 1.25, 1.5, 0.8];
  const audioOf = (c, n) => (c.audio || {})[String(n)] || null;
  function audioPlayerHtml(c, n) {
    const a = audioOf(c, n);
    if (!a) return "";
    const st = (study.aud || {})[`${c.slug}:${n}`] || {};
    const rate = study.arate || 1;
    return `<div class="ap" data-ap="${esc(c.slug)}:${n}" data-noprint>
      <p class="ap-head"><b>Sesli ders</b> <span class="muted small" data-ap-info>${a.dur ? `${Math.max(1, Math.round(a.dur / 60))} dk · ` : ""}iki sunuculu sohbet${st.done ? " · dinledin" : st.at ? ` · ${fmtClock(st.at)}'da kaldın` : ""}</span></p>
      <audio controls preload="none" src="${esc(a.src)}"></audio>
      <div class="ap-row">
        <button class="lp-btn" type="button" data-ap-act="back" aria-label="15 saniye geri">−15 sn</button>
        <button class="lp-btn" type="button" data-ap-act="fwd" aria-label="30 saniye ileri">+30 sn</button>
        <button class="lp-btn lp-rate" type="button" data-ap-act="rate" aria-label="Dinleme hızı">${String(rate).replace(".", ",")}×</button>
      </div>
      <p class="muted small ap-note">Bu bölümün kaynaklarından NotebookLM ile üretildi; hata içerebilir, sınav için notları ve kitabı esas al. Ekran kilitliyken de çalar.${PACKS[c.slug + "-ses"] ? ` <a href="#/cevrimdisi">İnternetsiz dinlemek için indir</a>` : ""}</p>
    </div>`;
  }
  const apKey = (el) => { const box = el.closest("[data-ap]"); return box ? box.dataset.ap : ""; };
  const apSplit = (key) => [key.slice(0, key.lastIndexOf(":")), +key.slice(key.lastIndexOf(":") + 1)];
  let apSavedAt = 0, apHeard = 0, apLastT = null, apCounted = "";
  function apSave(el, done) {
    const key = apKey(el);
    if (!key) return;
    const aud = study.aud || (study.aud = {});
    const prev = aud[key] || {};
    aud[key] = done ? { at: 0, done: true } : { at: Math.floor(el.currentTime || 0), done: !!prev.done };
    saveStudy();
  }
  function apMedia(el) {
    if (!("mediaSession" in navigator)) return;
    const [slug, n] = apSplit(apKey(el));
    const c = bySlug[slug];
    if (!c) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${n}. ${c.chapters[n - 1].title}`, artist: c.subject, album: `${CONFIG.name} · Sesli dersler`,
        artwork: [{ src: "icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" }],
      });
      const seek = (d) => () => { el.currentTime = Math.max(0, Math.min(el.duration || 1e9, el.currentTime + d)); };
      navigator.mediaSession.setActionHandler("seekbackward", seek(-15));
      navigator.mediaSession.setActionHandler("seekforward", seek(30));
      navigator.mediaSession.setActionHandler("play", () => el.play());
      navigator.mediaSession.setActionHandler("pause", () => el.pause());
    } catch (e) { /* eski tarayıcı */ }
  }
  document.addEventListener("loadedmetadata", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLAudioElement) || !apKey(el)) return;
    const st = (study.aud || {})[apKey(el)] || {};
    if (st.at && !st.done && st.at < (el.duration || 0) - 5) el.currentTime = st.at;
    el.playbackRate = study.arate || 1;
  }, true);
  document.addEventListener("play", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLAudioElement) || !apKey(el)) return;
    lisStop();
    document.querySelectorAll(".ap audio").forEach((x) => { if (x !== el) x.pause(); });
    el.playbackRate = study.arate || 1;
    apLastT = el.currentTime;
    apMedia(el);
  }, true);
  document.addEventListener("timeupdate", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLAudioElement) || !apKey(el) || el.paused) return;
    const t = el.currentTime;
    if (apLastT !== null && t > apLastT && t - apLastT < 5) apHeard += t - apLastT;
    apLastT = t;
    const key = apKey(el);
    // İki dakika dinlemek seriyi ve günlük çalışmayı sayar (oturum başına bir kez).
    if (apHeard >= 120 && apCounted !== key + todayKey()) {
      apCounted = key + todayKey();
      const day = todayKey(), wasActive = isActive(day);
      const r = dayRec(day);
      r.lis = (r.lis || 0) + 1;
      saveStudy();
      afterActivity(wasActive, day);
    }
    if (Date.now() - apSavedAt > 5000) { apSavedAt = Date.now(); apSave(el, false); }
  }, true);
  document.addEventListener("pause", (e) => {
    const el = e.target;
    if (el instanceof HTMLAudioElement && apKey(el) && !el.ended) apSave(el, false);
  }, true);
  document.addEventListener("ended", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLAudioElement) || !apKey(el)) return;
    apSave(el, true);
    const [slug, n] = apSplit(apKey(el));
    const c = bySlug[slug];
    if (!c) return;
    if (!readSet(slug).has(n)) showToast("Sesli dersi bitirdin.", "Okundu işaretle", () => { setRead(slug, n, true); paintChapterRead(); });
    else if (n < c.chapters.length && audioOf(c, n + 1)) showToast("Sesli ders bitti.", "Sonraki bölüme geç", () => { location.hash = `#/course/${slug}/chapter/${n + 1}`; });
  }, true);
  document.addEventListener("error", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLAudioElement) || !apKey(el)) return;
    const info = el.closest("[data-ap]").querySelector("[data-ap-info]");
    if (info) info.textContent = navigator.onLine === false ? "İnternet yok: bu ses cihaza indirilmemiş." : "Ses yüklenemedi; bağlantını kontrol edip tekrar dene.";
  }, true);
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-ap-jump]")) {
      const box = document.querySelector("[data-ap]");
      if (box) { box.scrollIntoView({ behavior: "smooth", block: "center" }); box.querySelector("audio").play(); }
      return;
    }
    const b = e.target.closest("[data-ap-act]");
    if (!b) return;
    const el = b.closest("[data-ap]").querySelector("audio");
    const act = b.dataset.apAct;
    if (act === "rate") {
      const i = AUDIO_RATES.indexOf(study.arate || 1);
      study.arate = AUDIO_RATES[(i + 1) % AUDIO_RATES.length];
      saveStudy();
      el.playbackRate = study.arate;
      b.textContent = String(study.arate).replace(".", ",") + "×";
      return;
    }
    if (el.readyState === 0) { el.play(); return; }
    el.currentTime = Math.max(0, Math.min(el.duration || 1e9, el.currentTime + (act === "back" ? -15 : 30)));
  });

  // ---- notları dinle: bölüm raporunu cihazın Türkçe sesiyle okur ---------------------
  // Metin notların paragraflarından toplanır (etkinlik kartları, kaynak işaretleri ve formüller atlanır;
  // Arap harfli Osmanlıca diziler atlanır). Her cümle ayrı okunur, çünkü bazı tarayıcılar uzun metni
  // yarıda keser. Duraklatma, paragraf başından devam eder (Android'de pause/resume güvenilir değil).
  // Konum study.listen["slug:n"] (paragraf sırası), hız study.lrate'te saklanır. Dinlerken ekran
  // açık tutulur (Wake Lock); telefon kilitlenince okuma çoğu tarayıcıda durur.
  const LISTEN_RATES = [0.8, 1, 1.2, 1.5];
  const ICON_PLAY = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l10.5-6.5z"/></svg>`;
  const ICON_PAUSE = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M7 5h3.5v14H7zm6.5 0H17v14h-3.5z"/></svg>`;
  const ICON_PREV = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M6 5h2.2v14H6zm3.5 7L19 5.5v13z"/></svg>`;
  const ICON_NEXT = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M15.8 5H18v14h-2.2zM5 5.5l9.5 6.5L5 18.5z"/></svg>`;
  let lis = null; // { key, slug, n, blocks: [{ el, text }], i, playing, token, lock, counted }

  function listenBarHtml(c, n) {
    if (!("speechSynthesis" in window)) return "";
    const pos = (study.listen || {})[`${c.slug}:${n}`] || 0;
    return `<div class="lp" data-lp="${esc(c.slug)}:${n}" data-noprint>
      <button class="btn lp-play" type="button" data-lp-act="play" aria-pressed="false">${ICON_PLAY}<span>${pos ? "Dinlemeye devam et" : "Notları dinle"}</span></button>
      <button class="lp-btn" type="button" data-lp-act="prev" aria-label="Önceki paragraf" disabled>${ICON_PREV}</button>
      <button class="lp-btn" type="button" data-lp-act="next" aria-label="Sonraki paragraf" disabled>${ICON_NEXT}</button>
      <button class="lp-btn lp-rate" type="button" data-lp-act="rate" aria-label="Okuma hızı">${String(study.lrate || 1).replace(".", ",")}×</button>
      <span class="lp-status" aria-live="polite"></span>
      <a class="lp-voice" href="#/ses">Okuma sesi</a>
    </div>`;
  }

  // Okunacak metin parçaları: rapordaki notların başlık, paragraf, madde ve tablo satırları.
  function listenBlocks(rp) {
    const out = [];
    const textOf = (el) => {
      const clone = el.cloneNode(true);
      clone.querySelectorAll(".inline-cite, sup, .katex, .rp-act, script, style").forEach((x) => x.remove());
      // Notlarda Arap harfli dizinin yanında okunuşu zaten yazılı; diziyi atla (dokununca ayrıca dinlenir).
      clone.querySelectorAll(".ota").forEach((x) => x.replaceWith(" "));
      return clone.textContent.replace(/\u00ad/g, "").replace(/\s+/g, " ").trim();
    };
    rp.querySelectorAll(".rp-sec").forEach((sec) => {
      sec.querySelectorAll(".rp-h, .notes p, .notes li, .notes h1, .notes h2, .notes h3, .notes h4, .notes tr, .notes blockquote").forEach((el) => {
        if (el.closest(".rp-act")) return;
        if (el.matches("li") && el.querySelector("li")) return; // iç içe listede yalnızca yapraklar
        if (el.matches("p") && el.closest("li, blockquote")) return;
        const t = textOf(el);
        if (t && /\p{L}/u.test(t)) out.push({ el, text: t });
      });
    });
    return out;
  }

  // Cümlelere böl, çok kısa cümleleri birleştir, uzunları virgülden kır.
  function listenChunks(text) {
    // Cümle sonu: noktalama + boşluk + büyük harf/tırnak. "16. yüzyıl", "Hz. Ali", "vb." gibi yerlerde bölme.
    const parts = text.split(/(?<=(?<![\s(]\d{1,4}|\b(?:Hz|vb|vs|bkz|Dr|Prof|Doç|Av|yy|s|c|a\.g\.e|M\.Ö|M\.S))[.!?…]["”’)\]]*)\s+(?=["“‘(]?\p{Lu})|(?<=[;:])\s+/u);
    const out = [];
    for (const p of parts) {
      const s = p.trim();
      if (!s) continue;
      if (out.length && (out[out.length - 1].length < 40 || s.length < 12) && out[out.length - 1].length + s.length < 220) out[out.length - 1] += " " + s;
      else if (s.length > 260) out.push(...(s.match(/[^,]{1,240}(,|$)/g) || [s]).map((x) => x.trim()).filter(Boolean));
      else out.push(s);
    }
    return out;
  }

  function lisPaint() {
    const bar = document.querySelector(".lp");
    if (!bar || !lis || bar.dataset.lp !== lis.key) return;
    const play = bar.querySelector(".lp-play");
    play.innerHTML = lis.playing ? `${ICON_PAUSE}<span>Duraklat</span>` : `${ICON_PLAY}<span>${lis.i ? "Dinlemeye devam et" : "Notları dinle"}</span>`;
    play.setAttribute("aria-pressed", String(!!lis.playing));
    bar.querySelector("[data-lp-act=prev]").disabled = !lis.i;
    bar.querySelector("[data-lp-act=next]").disabled = lis.i >= lis.blocks.length - 1;
    bar.querySelector(".lp-status").textContent = `${Math.min(lis.i + 1, lis.blocks.length)}/${lis.blocks.length} paragraf`;
    bar.classList.toggle("on", !!lis.playing);
  }

  async function lisLock(on) {
    if (!lis) return;
    try {
      if (on && !lis.lock && navigator.wakeLock) {
        lis.lock = await navigator.wakeLock.request("screen");
        lis.lock.addEventListener("release", () => { if (lis) lis.lock = null; });
      } else if (!on && lis.lock) { const l = lis.lock; lis.lock = null; await l.release(); }
    } catch (e) { /* desteklenmiyor ya da pil tasarrufu */ }
  }

  function lisSavePos() {
    if (!lis) return;
    study.listen = study.listen || {};
    if (lis.i > 0 && lis.i < lis.blocks.length) study.listen[lis.key] = lis.i;
    else delete study.listen[lis.key];
    saveStudy();
  }

  function lisMark(on) {
    document.querySelectorAll(".lp-on").forEach((x) => x.classList.remove("lp-on"));
    const b = on && lis && lis.blocks[lis.i];
    if (!b) return;
    b.el.classList.add("lp-on");
    const r = b.el.getBoundingClientRect();
    if (r.top < 70 || r.bottom > window.innerHeight - 40) {
      b.el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    }
  }

  function lisSpeak() {
    const synth = window.speechSynthesis;
    if (!lis || !synth) return;
    const token = ++lis.token;
    synth.cancel();
    if (lis.i >= lis.blocks.length) return lisFinish();
    lis.playing = true;
    lisMark(true);
    lisPaint();
    const chunks = listenChunks(lis.blocks[lis.i].text);
    const lang = courseLang(lis.slug);
    const v = lis.voice || voiceFor(lang);
    chunks.forEach((t, j) => {
      const u = new SpeechSynthesisUtterance(t);
      u.lang = speechTag(lang);
      u.rate = study.lrate || 1;
      // Ses atamasi bazi tarayicilarda hata verir; o zaman yalnizca dil belirleyerek oku.
      if (v) { try { u.voice = v; } catch (e) { /* ses atanamadi */ } }
      if (j === chunks.length - 1) u.onend = () => {
        if (!lis || lis.token !== token) return;
        lis.i++;
        if (lis.i - (lis.start || 0) >= 3 && !lis.counted) lisCount();
        lisSavePos();
        lisSpeak();
      };
      u.onerror = (e) => {
        if (!lis || lis.token !== token) return;
        // Başka bir okuma (ör. Osmanlıca kelimeye dokunma) araya girdi: dur, konumu koru.
        lis.token++;
        lis.playing = false;
        lisMark(false);
        lisPaint();
        lisLock(false);
        if (e.error && e.error !== "interrupted" && e.error !== "canceled") showToast("Okuma durdu. Tekrar başlatmak için Notları dinle düğmesine dokun.");
      };
      synth.speak(u);
    });
  }

  // Seri ve günlük çalışma için: bir oturumda en az 3 paragraf dinlemek o günü aktif sayar.
  function lisCount() {
    lis.counted = true;
    const key = todayKey(), wasActive = isActive(key);
    const day = dayRec(key);
    day.lis = (day.lis || 0) + 1;
    saveStudy();
    afterActivity(wasActive, key);
  }

  function lisFinish() {
    const { slug, n } = lis;
    lis.playing = false;
    lis.i = 0;
    lisSavePos();
    lisMark(false);
    lisPaint();
    lisLock(false);
    if (!lis.counted) lisCount();
    const c = bySlug[slug];
    const read = readSet(slug).has(n);
    if (!read) showToast("Bölümün notlarını dinleyerek bitirdin.", "Okundu işaretle", () => { setRead(slug, n, true); paintChapterRead(); });
    else if (n < c.chapters.length) showToast("Bölüm bitti.", "Sonraki bölümü dinle", () => { location.hash = `#/course/${slug}/chapter/${n + 1}?dinle=1`; });
  }

  function lisStop() {
    if (!lis) return;
    lis.token++;
    lis.playing = false;
    if (window.speechSynthesis) speechSynthesis.cancel();
    lisSavePos();
    lisMark(false);
    lisPaint();
    lisLock(false);
  }

  function lisInit(bar) {
    const rp = document.querySelector(".rp");
    if (!rp) return false;
    const key = bar.dataset.lp;
    if (!lis || lis.key !== key || !lis.blocks[0] || !document.contains(lis.blocks[0].el)) {
      const [slug, n] = [key.slice(0, key.lastIndexOf(":")), +key.slice(key.lastIndexOf(":") + 1)];
      const blocks = listenBlocks(rp);
      const pos = (study.listen || {})[key] || 0;
      lis = { key, slug, n, blocks, i: pos < blocks.length ? pos : 0, playing: false, token: 0, lock: null, counted: false, voice: null };
    }
    return lis.blocks.length > 0;
  }
  async function lisStart(bar) {
    if (!lisInit(bar)) return;
    lis.start = lis.i;
    const lang = courseLang(lis.slug);
    const vs = await voicesReady(1500);
    lis.voice = pickVoice(vs, lang);
    if (!lis.voice) {
      // Dersin dilinde bir ses yok. Başka dildeki sesle okumak (Ingilizce metni Türkçe sesle
      // okutmak) yanlış olur; bunun yerine bölümün dogru dildeki sesli ozetini oner.
      showToast(`Bu cihazda ${langName(lang)} okuma sesi bulunamadı.`, "Nasıl eklerim?", () => { location.hash = "#/ses"; });
      const au = document.querySelector(".ap audio");
      if (au) au.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    lisLock(true);
    lisSpeak();
  }

  function bindListen(query) {
    const bar = document.querySelector(".lp");
    if (!bar) return;
    bar.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-lp-act]");
      if (!btn) return;
      const act = btn.dataset.lpAct;
      if (act === "rate") {
        const i = LISTEN_RATES.indexOf(study.lrate || 1);
        study.lrate = LISTEN_RATES[(i + 1) % LISTEN_RATES.length];
        saveStudy();
        btn.textContent = String(study.lrate).replace(".", ",") + "×";
        if (lis && lis.playing) lisSpeak();
        return;
      }
      if (act === "play") {
        if (lis && lis.key === bar.dataset.lp && lis.playing) lisStop();
        else lisStart(bar);
        return;
      }
      if (!lis || lis.key !== bar.dataset.lp) return;
      lis.i = Math.max(0, Math.min(lis.blocks.length - 1, lis.i + (act === "next" ? 1 : -1)));
      lisSavePos();
      if (lis.playing) lisSpeak();
      else { lisMark(true); lisPaint(); }
    });
    // Bir paragrafa uzun basmadan, çift dokunarak oradan dinlemeye başla.
    document.querySelector(".rp").addEventListener("dblclick", (e) => {
      if (e.target.closest("a, button, summary, .rp-act, .ota.say") || !lisInit(bar)) return;
      const i = lis.blocks.findIndex((b) => b.el.contains(e.target));
      if (i < 0) return;
      lis.i = lis.start = i;
      lisLock(true);
      lisSpeak();
    });
    if (lis && lis.key === bar.dataset.lp) lisPaint();
    if (query && query.dinle) lisStart(bar);
  }

  // Sekme arka plana geçip geri gelince okuma kesilmişse kaldığı paragraftan sürdür.
  document.addEventListener("visibilitychange", () => {
    if (!lis || !lis.playing) return;
    if (document.visibilityState === "visible") {
      lisLock(true);
      setTimeout(() => { if (lis && lis.playing && !speechSynthesis.speaking) lisSpeak(); }, 400);
    }
  });

  // Bölüm sayfasının sonundaki "Okudum" düğmesi (sınav planı okunan bölümleri buradan sayar).
  function chapterReadHtml(c, n) {
    const on = readSet(c.slug).has(n);
    return `<button class="btn ghost ch-read${on ? " is-read" : ""}" type="button" data-ch-read="${esc(c.slug)}:${n}" aria-pressed="${on}">${on ? "✓ Okudum, geri al" : "Bu bölümü okudum"}</button>`;
  }
  function paintChapterRead() {
    document.querySelectorAll("[data-ch-read]").forEach((b) => {
      const [slug, n] = [b.dataset.chRead.slice(0, b.dataset.chRead.lastIndexOf(":")), +b.dataset.chRead.split(":").pop()];
      const on = readSet(slug).has(n);
      b.classList.toggle("is-read", on);
      b.setAttribute("aria-pressed", String(on));
      b.textContent = on ? "✓ Okudum, geri al" : "Bu bölümü okudum";
    });
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ch-read]");
    if (!b) return;
    const key = b.dataset.chRead, i = key.lastIndexOf(":");
    const slug = key.slice(0, i), n = +key.slice(i + 1);
    setRead(slug, n, !readSet(slug).has(n));
    paintChapterRead();
  });

  // Panel etkileşimleri: tek global delegation; bölüm sayfasında da özet sekmesinde de çalışır.
  document.addEventListener("click", (e) => {
    const tab = e.target.closest(".sm-tab");
    if (tab) {
      const panel = tab.closest(".sm-panel");
      panel.querySelectorAll(".sm-tab").forEach((x) => { x.classList.remove("active"); x.setAttribute("aria-selected", "false"); });
      tab.classList.add("active");
      tab.setAttribute("aria-selected", "true");
      panel.querySelectorAll(".sm-pane").forEach((p) => (p.hidden = p.dataset.pane !== tab.dataset.tab));
      return;
    }
    const tl = e.target.closest(".tl-head");
    if (tl) {
      const open = tl.getAttribute("aria-expanded") === "true";
      tl.setAttribute("aria-expanded", String(!open));
      document.getElementById(tl.getAttribute("aria-controls")).hidden = open;
      return;
    }
    const card = e.target.closest(".k-card");
    if (card) { card.classList.toggle("flipped"); return; }
    const node = e.target.closest(".tree-node");
    if (node) {
      const panel = node.closest(".sm-panel");
      const data = JSON.parse(panel.dataset.json || "{}");
      const item = (data.tree || [])[+node.dataset.node];
      panel.querySelectorAll(".tree-node").forEach((x) => { x.classList.remove("active"); x.setAttribute("aria-pressed", "false"); });
      node.classList.add("active");
      node.setAttribute("aria-pressed", "true");
      const detail = panel.querySelector("[data-tree-detail]");
      detail.innerHTML = item ? `<h4>${txtPlain(item.label)}</h4><p>${txtPlain(item.desc)}</p>` +
        ((item.branches || []).length ? `<ul class="tree-branches">${item.branches.map((b) => `<li><strong>${txtPlain(b.label)}:</strong> ${txtPlain(b.d)}</li>`).join("")}</ul>` : "") : "";
      detail.hidden = !item;
      return;
    }
    // Sâik filtresi (iç / dış / tümü)
    const fchip = e.target.closest(".sm-fchip");
    if (fchip) {
      const paneEl = fchip.closest(".sm-pane");
      paneEl.querySelectorAll(".sm-fchip").forEach((x) => { x.classList.remove("active"); x.setAttribute("aria-pressed", "false"); });
      fchip.classList.add("active");
      fchip.setAttribute("aria-pressed", "true");
      const f = fchip.dataset.f;
      paneEl.querySelectorAll(".sf-item").forEach((li) => { li.hidden = f !== "all" && li.dataset.side !== f; });
      return;
    }
    // Pekiştirme testi: anında doğru/yanlış geri bildirimi.
    const check = e.target.closest(".smq-check");
    if (check) {
      const q = check.closest(".smq");
      const data = JSON.parse(q.closest(".sm-panel").dataset.json || "{}");
      const item = (data.quiz || [])[+q.dataset.smq];
      const fb = q.querySelector(".smq-fb");
      if (!item || !fb) return;
      const picked = q.querySelector("input:checked");
      if (!picked) { fb.hidden = false; fb.className = "smq-fb"; fb.textContent = "Lütfen bir seçenek işaretleyin."; return; }
      const ok = +picked.value === item.answer;
      fb.hidden = false;
      fb.className = "smq-fb " + (ok ? "ok" : "no");
      fb.innerHTML = `<strong>${ok ? "Doğru." : "Yanlış."}</strong> ${txtPlain(item.why || "")}`;
      q.querySelectorAll("input").forEach((x) => (x.disabled = true));
      check.disabled = true;
      return;
    }
  });

  function viewSummary() {
    if (!COURSES.length) return `<p class="eyebrow">Hızlı tekrar</p><h1>Ders özetleri</h1><p class="muted">Henüz ders eklenmemiş.</p>`;

    // Not gövdesinden düz metin alıntı: markdown işaretlerini temizler, uzunlukta keser.
    function notesExcerpt(ch, max) {
      const raw = String(ch.notes || "").replace(/⟦\d+⟧/g, "");
      const lines = raw.split(/\n+/)
        .map((l) => l.replace(/^#{1,6}\s*/, "").replace(/\*\*/g, "").replace(/^\s*[-*]\s+/, "").trim())
        .filter((l) => l.length > 24); // başlık/etiket kısayollarını at
      let out = lines.join(" · ");
      if (!out) return "";
      if (out.length > (max || 520)) out = out.slice(0, max || 520).replace(/\s+\S*$/, "") + "…";
      return out;
    }

    // Açılan bölümün altını dolduran içerik: not alıntısı, çıkmış vize linkleri, ünite quiz.
    function bodyFooter(c, n) {
      const ch = c.chapters[n - 1];
      const excerpt = notesExcerpt(ch, 520);
      const cites = chapterPastCites(c, n, 4);
      const uq = unitQuizMap(c.slug)[String(n)];
      const bits = [];
      if (excerpt) bits.push(`<p class="sm-label">Çalışma notundan</p><p class="sm-note-excerpt">${esc(excerpt)}</p>`);
      if (cites.length) {
        const items = cites.map((ct, j) => {
          const short = ct.stem.length > 92 ? ct.stem.slice(0, 89).trimEnd() + "…" : ct.stem;
          return `<li class="cite-item"><a class="cite-link" href="${citeHref(c.slug, ct)}" title="${esc(ct.stem)}"><sup class="cite-num">[${j + 1}]</sup> <span class="cite-year">${esc(ct.year)}</span> · Soru ${ct.no || ct.num}<span class="cite-stem">${esc(short)}</span></a></li>`;
        }).join("");
        bits.push(`<p class="sm-label">Çıkmış vize alıntıları</p><ul class="cite-list">${items}</ul>`);
      }
      const links = [
        uq ? `<a class="btn ghost" href="#/course/${c.slug}/unit-quiz/${n}">Ünite ${n} quiz (${(uq.questions || []).length} soru)</a>` : "",
        cites.length ? `<a class="btn ghost" href="${citeHref(c.slug, cites[0])}">Çıkmış vize çöz</a>` : "",
        (c.quiz || []).length ? `<a class="btn ghost" href="#/course/${c.slug}/quiz">Final sınavı</a>` : "",
      ].filter(Boolean);
      return bits.join("") + (links.length ? `<div class="btn-row sm-quick">${links.join("")}</div>` : "");
    }

    const totalCh = COURSES.reduce((n, c) => n + c.chapters.length, 0);
    const done = COURSES.reduce((n, c) => n + readCount(c), 0);
    const chips = COURSES.map((c, i) => `<button class="chip${i === 0 ? " active" : ""}" type="button" data-filter="${esc(c.slug)}" aria-pressed="${i === 0}">${esc(c.subject)}</button>`).join("");
    const sections = COURSES.map((c) => {
      const rs = readSet(c.slug);
      const items = c.chapters.map((ch, i) => {
        const n = i + 1, isRead = rs.has(n);
        const hay = norm([ch.title, ch.summary, (ch.objectives || []).join(" "), String(ch.notes || "").replace(/⟦\d+⟧/g, "")].join(" "));
        return `<div class="sm-item${isRead ? " is-read" : ""}" data-course="${esc(c.slug)}" data-n="${n}" data-hay="${esc(hay)}">
          <button class="sm-head" type="button" aria-expanded="false" aria-controls="sm-${esc(c.slug)}-${n}">
            <span class="sm-num">${n}</span>
            <span class="sm-title">${esc(ch.title)}</span>
            <span class="sm-flag" aria-hidden="true">${isRead ? "✓" : ""}</span>
            <span class="sm-caret" aria-hidden="true"></span>
          </button>
          <div class="sm-body" id="sm-${esc(c.slug)}-${n}" hidden>
            <p class="sm-sum">${esc(ch.summary)}</p>
            ${chapterPanel(c, n)}
            ${(ch.objectives || []).length ? `<p class="sm-label">Öğrenme amaçları</p><ul class="objectives">${ch.objectives.map((o) => `<li>${esc(o)}</li>`).join("")}</ul>` : ""}
            ${bodyFooter(c, n)}
            <div class="btn-row">
              <button class="btn ghost sm-read" type="button" data-read="${n}" aria-pressed="${isRead}">${isRead ? "Okundu, geri al" : "Okundu olarak işaretle"}</button>
              <a class="btn" href="#/course/${esc(c.slug)}/chapter/${n}">Bölümü aç</a>
            </div>
          </div>
        </div>`;
      }).join("");
      return `<details class="sm-course" data-course="${esc(c.slug)}">
        <summary><span>${esc(c.subject)}</span><span class="sm-count">${readCount(c)} / ${c.chapters.length} okundu</span></summary>
        ${interactivePanel(c)}
        <div class="sm-list">${items}</div>
      </details>`;
    }).join("");
    return `<p class="eyebrow">Hızlı tekrar</p><h1>Ders özetleri</h1>
      <p class="lead muted">Tüm derslerin bölüm özetleri tek yerde. Dokunarak açın, okuduklarınızı işaretleyin; ilerleme yalnızca bu tarayıcıda saklanır.</p>
      <div class="sm-progress" aria-hidden="true"><i style="width:${totalCh ? (done / totalCh) * 100 : 0}%"></i></div>
      <p class="sm-progress-label">${done} / ${totalCh} bölüm okundu</p>
      <div class="sm-tools">
        <input class="sm-search" type="search" id="sm-search" placeholder="Özetlerde ara…" aria-label="Ders özetlerinde ara" autocomplete="off">
        <div id="sm-cg" class="cg-box" hidden></div>
        <div class="sm-chips" role="group" aria-label="Ders filtresi">
          <button class="chip active" type="button" data-filter="" aria-pressed="true">Tümü</button>${chips}
        </div>
        <div class="sm-bulk">
          <button class="btn ghost sm-mini" type="button" id="sm-expand">Tümünü aç</button>
          <button class="btn ghost sm-mini" type="button" id="sm-collapse">Tümünü kapat</button>
          <button class="btn ghost sm-mini" type="button" id="sm-unread">Okunmamışları göster</button>
        </div>
      </div>
      <div class="sm-sections">${sections}</div>
      <p class="sm-empty" hidden>Aramanızla eşleşen bölüm yok.</p>`;
  }

  function bindSummary() {
    const wrap = document.querySelector(".sm-sections");
    if (!wrap) return;
    const search = document.getElementById("sm-search");
    const empty = document.querySelector(".sm-empty");
    const cgBox = document.getElementById("sm-cg");
    let filter = "";

    function renderCg(q) {
      if (!cgBox) return;
      if (!q || q.length < 2) { cgBox.hidden = true; cgBox.innerHTML = ""; return; }
      const hits = cgSearch(q, { limit: 12 }).filter((h) => h.item.type !== "chapter" || !filter || h.item.course === filter);
      if (!hits.length) { cgBox.hidden = true; cgBox.innerHTML = ""; return; }
      cgBox.hidden = false;
      cgBox.innerHTML = `<p class="sm-label">İlgili kavram, test ve sınav</p><ul class="cg-hits">` +
        hits.map((h) => {
          const it = h.item;
          return `<li><a href="${esc(it.href)}"><span class="cg-type">${esc(TYPE_LABEL[it.type] || it.type)}</span><span class="cg-title">${esc(it.title)}</span>${it.course && bySlug[it.course] ? `<span class="cg-course">${esc(bySlug[it.course].subject)}</span>` : ""}</a></li>`;
        }).join("") + `</ul>`;
    }

    function apply() {
      const q = norm(search.value);
      let visible = 0;
      const chapterHits = q ? new Set(cgSearch(q, { type: "chapter", limit: 200 }).map((h) => h.item.id)) : null;
      wrap.querySelectorAll(".sm-item").forEach((it) => {
        let ok = (!filter || it.dataset.course === filter) && (!q || it.dataset.hay.includes(q));
        if (ok && q && chapterHits) {
          const id = `chapter:${it.dataset.course}:${it.dataset.n}`;
          ok = chapterHits.has(id) || it.dataset.hay.includes(q);
        }
        it.hidden = !ok;
        if (ok) visible++;
      });
      wrap.querySelectorAll(".sm-course").forEach((d) => {
        d.hidden = !d.querySelector(".sm-item:not([hidden])");
      });
      if (empty) empty.hidden = visible > 0;
      renderCg(search.value.trim());
    }

    function refreshCounts() {
      let totalDone = 0;
      wrap.querySelectorAll(".sm-course").forEach((d) => {
        const c = bySlug[d.dataset.course];
        if (!c) return;
        const n = readCount(c);
        totalDone += n;
        d.querySelector(".sm-count").textContent = `${n} / ${c.chapters.length} okundu`;
      });
      const totalCh = COURSES.reduce((n, c) => n + c.chapters.length, 0);
      const bar = document.querySelector(".sm-progress > i");
      const label = document.querySelector(".sm-progress-label");
      if (bar) bar.style.width = (totalCh ? (totalDone / totalCh) * 100 : 0) + "%";
      if (label) label.textContent = `${totalDone} / ${totalCh} bölüm okundu`;
    }

    search.addEventListener("input", apply);

    document.querySelectorAll(".sm-chips .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        document.querySelectorAll(".sm-chips .chip").forEach((x) => { x.classList.remove("active"); x.setAttribute("aria-pressed", "false"); });
        chip.classList.add("active");
        chip.setAttribute("aria-pressed", "true");
        filter = chip.dataset.filter || "";
        apply();
      });
    });

    document.getElementById("sm-expand").onclick = () => wrap.querySelectorAll(".sm-course").forEach((d) => (d.open = true));
    document.getElementById("sm-collapse").onclick = () => wrap.querySelectorAll(".sm-course").forEach((d) => (d.open = false));

    // "Okunmamışları göster": okunmuşları gizleyip yalnızca tekrar gerekenleri bırakır; etiket duruma göre değişir.
    const unreadBtn = document.getElementById("sm-unread");
    let unreadOnly = false;
    unreadBtn.onclick = () => {
      unreadOnly = !unreadOnly;
      unreadBtn.textContent = unreadOnly ? "Tümünü göster" : "Okunmamışları göster";
      unreadBtn.setAttribute("aria-pressed", String(unreadOnly));
      wrap.querySelectorAll(".sm-item").forEach((it) => {
        if (unreadOnly && it.classList.contains("is-read")) it.hidden = true;
      });
      apply();
    };

    wrap.addEventListener("click", (e) => {
      const head = e.target.closest(".sm-head");
      if (head) {
        const open = head.getAttribute("aria-expanded") === "true";
        head.setAttribute("aria-expanded", String(!open));
        const body = document.getElementById(head.getAttribute("aria-controls"));
        if (body) body.hidden = open;
        return;
      }
      const readBtn = e.target.closest(".sm-read");
      if (!readBtn) return;
      const item = readBtn.closest(".sm-item");
      const on = !item.classList.contains("is-read");
      item.classList.toggle("is-read", on);
      setRead(item.dataset.course, +item.dataset.n, on);
      readBtn.textContent = on ? "Okundu, geri al" : "Okundu olarak işaretle";
      readBtn.setAttribute("aria-pressed", String(on));
      item.querySelector(".sm-flag").textContent = on ? "✓" : "";
      if (unreadOnly && on) item.hidden = true;
      refreshCounts();
    });
  }

