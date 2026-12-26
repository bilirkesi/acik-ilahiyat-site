  // ---- çevrimdışı kullanım: ders paketleri, kurulum, yedek ---------------------------
  // Görseller ders başına "pu-pack-<ders>" önbelleğine indirilir; sw.js oradan sunar.
  // Paket listesi (yol, içerik özeti, bayt) build.py tarafından window.OFFLINE içine yazılır.
  const PACKS = (window.OFFLINE && window.OFFLINE.packs) || {};
  const PACK_PREFIX = "pu-pack-";
  const REV_HEADER = "X-PU-Rev";
  const canCache = "caches" in window && /^https?:$/.test(location.protocol);
  const packUrl = (path) => new URL(path, location.origin + location.pathname).href;
  const mb = (bytes) => (bytes / 1048576).toLocaleString("tr-TR", { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + " MB";
  const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let installEvent = null;
  // Web Install API (navigator.install, Modern Web Guidance: install-web-app): destekleyen tarayıcıda
  // kurulum düğmesi beforeinstallprompt beklemeden gösterilir; onay penceresini tarayıcı açar.
  // Manifestte sabit "id" var; argümansız çağrı bu sitenin uygulamasını kurar.
  const canWebInstall = () => typeof navigator.install === "function" && window.isSecureContext;
  const activeDownloads = {}; // slug -> { done, total }

  async function packStatus(slug) {
    const pack = PACKS[slug];
    if (!pack || !canCache) return null;
    const files = pack.files.length;
    if (!(await caches.has(PACK_PREFIX + slug))) return { ready: 0, files, missingBytes: pack.bytes };
    const cache = await caches.open(PACK_PREFIX + slug);
    let ready = 0, missingBytes = 0;
    for (const [path, rev, bytes] of pack.files) {
      const hit = await cache.match(packUrl(path));
      if (hit && hit.headers.get(REV_HEADER) === rev) ready++;
      else missingBytes += bytes;
    }
    return { ready, files, missingBytes };
  }

  async function requestPersist() {
    try {
      if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
    } catch (e) { /* desteklenmiyor */ }
  }

  async function downloadPack(slug, onProgress) {
    const pack = PACKS[slug];
    const cache = await caches.open(PACK_PREFIX + slug);
    const queue = [];
    let total = 0, done = 0;
    for (const f of pack.files) {
      const hit = await cache.match(packUrl(f[0]));
      if (!(hit && hit.headers.get(REV_HEADER) === f[1])) { queue.push(f); total += f[2]; }
    }
    onProgress(0, total);
    const worker = async () => {
      while (queue.length) {
        const [path, rev, bytes] = queue.shift();
        const res = await fetch(path + "?v=" + rev, { cache: "no-store" });
        if (!res.ok) throw new Error("İndirilemedi: " + path);
        const headers = new Headers(res.headers);
        headers.set(REV_HEADER, rev);
        await cache.put(packUrl(path), new Response(await res.blob(), { status: 200, headers }));
        done += bytes;
        onProgress(done, total);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    const keep = new Set(pack.files.map((f) => packUrl(f[0])));
    for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
    await requestPersist();
  }

  // Paket anahtarı "<ders>" görseller, "<ders>-ses" sesli dersler içindir.
  const isAudioPack = (key) => key.endsWith("-ses") && !!PACKS[key];
  // Paket içeriği tek satırda: "52 görsel + 66 çizgi roman paneli" / "8 sesli ders + 12 çizgi roman sesi".
  // build.py her pakete çizgi roman payını [dosya, bayt] olarak yazar (cizgi_part).
  function packParts(key) {
    const pack = PACKS[key];
    if (key === "soru") return `${pack.files.length} dosya`;
    const [cn] = pack.cizgi || [0, 0];
    const rest = pack.files.length - cn;
    const out = [];
    if (rest) out.push(`${rest} ${isAudioPack(key) ? "sesli ders" : "görsel"}`);
    if (cn) out.push(`${cn} çizgi roman ${isAudioPack(key) ? "sesi" : "paneli"}`);
    return out.join(" + ");
  }
  const packSubject = (key) => {
    if (key === "soru") return "Soru & Cevap";
    const c = bySlug[isAudioPack(key) ? key.slice(0, -4) : key];
    return c ? c.subject : "Ders";
  };
  // Görsel paketinin düğmesi "Sesler olmadan indir" der: sesler dersin en büyük parçasıdır
  // (ders başına ~25 MB), yeri az telefonda yalnız görseller ve çizgi roman panelleri indirilir.
  const packTitle = (c, key) => (key === "soru" ? c.subject : isAudioPack(key) ? "Sesler" : "Görseller ve çizgi romanlar");
  const getLabel = (key) => (key === "soru" ? "İndir" : isAudioPack(key) ? "Sesleri indir" : "Sesler olmadan indir");
  function packRowHtml(c, key) {
    key = key || c.slug;
    const pack = PACKS[key];
    if (!pack) return "";
    return `<div class="pack" data-pack="${esc(key)}">
        <div class="pack-text"><b>${esc(packTitle(c, key))}</b><span class="muted" data-pack-info>${packParts(key)} · ${mb(pack.bytes)}</span></div>
        <div class="pack-bar" hidden><i></i></div>
        <div class="pack-actions" data-pack-actions></div>
      </div>`;
  }

  // Bir dersin iki paketi bir arada: başlıkta toplam ve "sesler olmadan" boyutu, "Hepsini indir".
  const coursePackKeys = (c) => [c.slug, c.slug + "-ses"].filter((k) => PACKS[k]);
  const packsBytes = (keys) => keys.reduce((n, k) => n + PACKS[k].bytes, 0);
  function packGroupHtml(c) {
    const keys = coursePackKeys(c);
    if (!keys.length) return "";
    const sizes = keys.length > 1
      ? `Hepsi ${mb(packsBytes(keys))} · sesler olmadan ${mb(PACKS[c.slug].bytes)}`
      : mb(packsBytes(keys));
    return `<div class="pack-course" data-pack-course="${esc(c.slug)}">
        <div class="pack-head"><div class="pack-text"><b>${esc(c.subject)}</b><span class="muted small">${sizes}</span></div>
          ${keys.length > 1 ? `<div class="pack-actions" data-pack-all-box></div>` : ""}</div>
        ${keys.map((k) => packRowHtml(c, k)).join("")}
      </div>`;
  }

  function offlineCourseCardHtml(c) {
    if (!PACKS[c.slug] || !canCache) return "";
    return `<section class="offline-card"><p class="eyebrow">Çevrimdışı</p>
      <p>Ders notları, testler ve çıkmış sorular siteyi bir kez açınca bu cihaza kaydedilir. Görselleri ve sesli dersleri de internetsiz kullanmak için dersi indirin; telefonda yer azsa <b>sesler olmadan</b> indirin.</p>
      ${packGroupHtml(c)}
      <p class="muted small"><a href="#/cevrimdisi">Tüm dersler, yedek ve kurulum</a></p></section>`;
  }

  async function paintPack(el) {
    const slug = el.dataset.pack;
    const info = el.querySelector("[data-pack-info]");
    const actions = el.querySelector("[data-pack-actions]");
    const bar = el.querySelector(".pack-bar");
    const pack = PACKS[slug];
    const dl = activeDownloads[slug];
    if (dl) {
      bar.hidden = false;
      bar.querySelector("i").style.width = (dl.total ? (dl.done / dl.total) * 100 : 0) + "%";
      info.textContent = `İndiriliyor: ${mb(dl.done)} / ${mb(dl.total)}`;
      actions.innerHTML = "";
      return;
    }
    bar.hidden = true;
    let st = null;
    try { st = await packStatus(slug); } catch (e) { st = null; }
    if (!st) { info.textContent = "Bu tarayıcı indirmeyi desteklemiyor."; actions.innerHTML = ""; return; }
    if (st.ready === st.files) {
      info.innerHTML = `<span class="badge pass">İndirildi</span> ${packParts(slug)} · ${mb(pack.bytes)}`;
      actions.innerHTML = `<button class="btn ghost" data-pack-del>Sil</button>`;
    } else if (st.ready > 0) {
      info.innerHTML = `<span class="badge fail">Güncelleme var</span> ${mb(st.missingBytes)} indirilecek`;
      actions.innerHTML = `<button class="btn" data-pack-get>Güncelle</button><button class="btn ghost" data-pack-del>Sil</button>`;
    } else {
      info.textContent = `${packParts(slug)} · ${mb(pack.bytes)}`;
      actions.innerHTML = `<button class="btn" data-pack-get>${getLabel(slug)}</button>`;
    }
  }

  // "Hepsini indir" yalnız dersin paketlerinden biri eksikken ve indirme sürmüyorken görünür.
  async function paintGroup(el) {
    const box = el.querySelector("[data-pack-all-box]");
    if (!box) return;
    const c = bySlug[el.dataset.packCourse];
    const keys = coursePackKeys(c);
    if (keys.some((k) => activeDownloads[k])) { box.innerHTML = ""; return; }
    let missing = 0;
    for (const k of keys) {
      let st = null;
      try { st = await packStatus(k); } catch (e) { st = null; }
      if (!st) { box.innerHTML = ""; return; }
      missing += st.missingBytes;
    }
    box.innerHTML = missing ? `<button class="btn ghost" data-pack-all>Hepsini indir · ${mb(missing)}</button>` : "";
  }

  function paintPacks() {
    document.querySelectorAll("[data-pack]").forEach((el) => { paintPack(el); });
    document.querySelectorAll("[data-pack-course]").forEach((el) => { paintGroup(el); });
  }

  // Cihazdaki boş yer paketten azsa indirmeye hiç başlama: yarıda kalan indirme hem yer tüketir
  // hem bir şey kazandırmaz. Tahmin yoksa (eski tarayıcı) indirmeye izin verilir; kota hatası yine yakalanır.
  async function roomFor(bytes) {
    try {
      if (!(navigator.storage && navigator.storage.estimate)) return true;
      const est = await navigator.storage.estimate();
      if (!est.quota) return true;
      const free = est.quota - (est.usage || 0);
      if (free >= bytes * 1.05) return true;
      showToast(`Cihazda bu site için yaklaşık ${mb(Math.max(0, free))} yer var, indirilecek ${mb(bytes)}. Sesler olmadan indirmeyi ya da başka bir dersi silmeyi deneyin.`);
      return false;
    } catch (e) { return true; }
  }

  document.addEventListener("click", async (e) => {
    const all = e.target.closest("[data-pack-all]");
    if (all) {
      const c = bySlug[e.target.closest("[data-pack-course]").dataset.packCourse];
      const keys = coursePackKeys(c);
      let need = 0;
      for (const k of keys) { const st = await packStatus(k); need += st ? st.missingBytes : 0; }
      if (navigator.onLine === false) { showToast("İndirmek için internet bağlantısı gerekiyor."); return; }
      if (!(await roomFor(need))) return;
      for (const k of keys) if (!(await startDownload(k, true))) break;
      return;
    }
    const get = e.target.closest("[data-pack-get]");
    const del = e.target.closest("[data-pack-del]");
    if (!get && !del) return;
    const slug = e.target.closest("[data-pack]").dataset.pack;
    if (del) {
      await caches.delete(PACK_PREFIX + slug);
      paintPacks();
      paintStorage();
      return;
    }
    await startDownload(slug, false);
  });

  // Tek paketi indirir; başarıda true. checked: boş yer "Hepsini indir"de toplu denetlendi.
  async function startDownload(slug, checked) {
    if (activeDownloads[slug]) return false;
    if (navigator.onLine === false) { showToast("İndirmek için internet bağlantısı gerekiyor."); return false; }
    if (!checked) {
      const st = await packStatus(slug);
      if (st && !(await roomFor(st.missingBytes))) return false;
    }
    activeDownloads[slug] = { done: 0, total: 0 };
    paintPacks();
    let ok = true;
    try {
      await downloadPack(slug, (done, total) => { activeDownloads[slug] = { done, total }; paintPacks(); });
      delete activeDownloads[slug];
      const done = isAudioPack(slug) ? "sesleri indirildi. Sesli dersler ve çizgi roman sesleri artık internetsiz çalar."
        : slug === "soru" ? "korpusu indirildi. Artık internetsiz de soru sorabilirsin."
        : "görselleri indirildi. Görseller ve çizgi romanlar artık internetsiz de açılır.";
      showToast(`${packSubject(slug)} ${done}`);
    } catch (err) {
      ok = false;
      delete activeDownloads[slug];
      const full = err && (err.name === "QuotaExceededError" || /quota/i.test(String(err.message)));
      showToast(full ? "Cihazda yer kalmadı. Sesler olmadan indirmeyi ya da başka bir dersi silmeyi deneyin."
        : "İndirme yarıda kaldı. Bağlantı gelince tekrar dokunun; indirilenler korunur.");
    }
    paintPacks();
    paintStorage();
    return ok;
  }

  async function paintStorage() {
    const el = document.getElementById("storage-info");
    if (!el) return;
    const parts = [];
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        parts.push(`Bu site cihazınızda ${mb(est.usage || 0)} yer kullanıyor.`);
      }
      if (navigator.storage && navigator.storage.persisted) {
        parts.push((await navigator.storage.persisted())
          ? "Tarayıcı bu verileri kalıcı olarak saklıyor."
          : "Tarayıcı yer açmak için bu verileri silebilir; ana ekrana eklemek bunu önler.");
      }
    } catch (e) { /* bilgi yok */ }
    el.textContent = parts.join(" ");
  }

  function installHtml() {
    if (isStandalone()) return `<p><span class="badge pass">Kurulu</span> Site uygulama olarak açık.</p>`;
    if (installEvent || canWebInstall()) return `<p>Siteyi telefonunuza uygulama gibi kurun. Ana ekrandan tek dokunuşla, internetsiz açılır.</p>
      <div class="btn-row"><button class="btn" id="install-btn">Uygulamayı yükle</button></div>`;
    if (isIOS) return `<p>iPhone ve iPad'de siteyi ana ekrana ekleyin. Safari, ana ekrana eklenmemiş sitelerin kayıtlı verilerini bir süre girilmeyince silebiliyor; ana ekrandaki uygulama bundan korunur.</p>
      <ol class="steps"><li>Safari'de alttaki <b>Paylaş</b> düğmesine dokunun.</li><li><b>Ana Ekrana Ekle</b>'yi seçin.</li><li>Sonra siteyi ana ekrandaki simgeden açın ve dersleri oradan indirin.</li></ol>`;
    return `<p>Tarayıcı menüsünden <b>Uygulamayı yükle</b> ya da <b>Ana ekrana ekle</b>'yi seçerek siteyi uygulama gibi kurabilirsiniz.</p>`;
  }

  // ---- okuma sesi sayfasi: cihazdaki sesler ve eksik dilin eklenmesi -------------
  function viewVoices() {
    if (!("speechSynthesis" in window)) {
      return `<p class="eyebrow">Okuma</p><h1>Okuma sesi</h1>
        <p class="lead muted">Bu tarayıcı metin okumayı (TTS) desteklemiyor, bu yüzden notlar
        ekranda okunmuyor. Bölümlerin <b>sesli ders</b> kayıtları her cihazda çalışır.</p>`;
    }
    const plat = voicePlatform();
    const langs = courseLangCodes();
    return `<p class="eyebrow">Okuma</p><h1>Okuma sesi</h1>
      <p class="lead muted">Notlar <b>dilin sesinde</b> okunur. Bu cihazda o dilin sesi yoksa notlar
      yanlış telaffuzla okunmasın diye okuma durur ve <b>sesli ders</b> kaydı önerilir.</p>

      <h2>Bu cihazdaki sesler</h2>
      <p id="voice-state" class="muted">Sesler aranıyor…</p>
      <div id="voice-list" class="voice-list"></div>
      <div class="btn-row"><button class="btn ghost" type="button" id="voice-refresh">Sesleri yeniden tara</button></div>

      <h2>Ders dilleri</h2>
      <div id="voice-courses" class="voice-list"></div>

      <h2>${esc(VOICE_PLATFORM_NAME[plat])} cihazda İngilizce sesi eklemek</h2>
      <ol class="voice-steps">${(VOICE_STEPS[plat] || VOICE_STEPS.windows).map((s) => `<li>${s}</li>`).join("")}</ol>
      <details class="voice-steps"><summary>Başka bir cihaz için adımlar</summary>
        ${Object.keys(VOICE_STEPS).filter((k) => k !== plat).map((k) => `
          <h3>${esc(VOICE_PLATFORM_NAME[k])}</h3>
          <ol>${VOICE_STEPS[k].map((s) => `<li>${s}</li>`).join("")}</ol>`).join("")}
      </details>

      <h2>Sesi hemen dene</h2>
      <p class="muted small">Eklediğiniz sesi dinleyin; doğru telaffuz olduğundan emin olun.</p>
      <div class="btn-row" id="voice-test"></div>

      <h2>Sesli ders kaydı</h2>
      <p>Her bölümün başında <b>sesli ders</b> kaydı vardır: NotebookLM'in o bölümü İngilizce anlattığı
      sesli özet. Cihazda hangi dil olursa olsun doğru dilde çalar ve telefonda çevrimdışı da
      dinlenebilir. <a href="#/cevrimdisi">Sesli dersleri indirin</a>.</p>`;
  }

  async function bindVoices() {
    const list = document.getElementById("voice-list");
    const state = document.getElementById("voice-state");
    const courses = document.getElementById("voice-courses");
    const test = document.getElementById("voice-test");
    if (!list || !state) return;

    const paint = async () => {
      const vs = await voicesReady(1200);
      const groups = new Map();
      for (const v of vs) {
        const code = (v.lang || "").replace("_", "-").split("-")[0].toLowerCase();
        if (!groups.has(code)) groups.set(code, []);
        groups.get(code).push(v);
      }
      state.textContent = vs.length
        ? `${vs.length} ses bulundu.`
        : "Bu cihazda henüz ses görünmüyor. Tarayıcıyı yeniden başlatmayı deneyin.";
      list.innerHTML = vs.length
        ? [...groups.entries()].map(([code, arr]) => `
            <div class="voice-row">
              <b>${esc(langName(code) + " (" + code.toUpperCase() + ")")}</b>
              <span class="muted small">${arr.map((v) => esc(v.name)).join(" · ")}</span>
            </div>`).join("")
        : `<p class="muted small">Cihazınızda "Metin okuma" (TTS) sesleri kurulu değil ya da tarayıcı henüz
             yükleyemedi. Aşağıdaki adımlarla ekleyin.</p>`;

      const langs = courseLangCodes();
      courses.innerHTML = langs.map((code) => {
        const v = voiceByLang(vs, code);
        const dersler = COURSES.filter((c) => (c.language || "tr") === code);
        return `<div class="voice-row">
          <b>${esc(langName(code))}</b>
          ${v ? `<span class="voice-ok">${esc(v.name)}</span>`
               : `<span class="voice-no">bu cihazda yok</span>`}
          <span class="muted small">${dersler.map((c) => esc(c.subject)).join(", ")}</span>
        </div>`;
      }).join("");

      if (test) {
        test.innerHTML = langs.map((code) => {
          const v = voiceByLang(vs, code);
          const metin = code === "en"
            ? "This chapter explains Oracle multitenant architecture, data guard, and performance tuning."
            : "Bu bölüm Oracle çok kiracılı mimarisini, veri koruma ve başarım ayarlamasını anlatıyor.";
          return `<button class="btn ghost" type="button" data-vtest="${code}"${v ? "" : " disabled"}>
            ${esc(langName(code))} sesini dene</button>`;
        }).join("");
        test.querySelectorAll("[data-vtest]").forEach((b) => {
          b.onclick = () => {
            const code = b.dataset.vtest;
            const u = new SpeechSynthesisUtterance(code === "en"
              ? "This chapter explains Oracle multitenant architecture."
              : "Bu bölüm Oracle çok kiracılı mimarisini anlatıyor.");
            u.lang = speechTag(code);
            const v = voiceByLang(vs, code);
            if (v) { try { u.voice = v; } catch (e) { /* ses atanamadi */ } }
            speechSynthesis.cancel();
            speechSynthesis.speak(u);
          };
        });
      }
    };

    await paint();
    const refresh = document.getElementById("voice-refresh");
    if (refresh) refresh.onclick = () => paint();
  }

  function viewOffline() {
    const rows = COURSES.map(packGroupHtml).join("");
    const keys = COURSES.flatMap(coursePackKeys);
    const quiet = COURSES.filter((c) => PACKS[c.slug]).map((c) => c.slug);
    return `<p class="eyebrow">İnternetsiz çalışma</p><h1>Çevrimdışı kullanım</h1>
      <p class="lead muted">Siteyi bir kez açtığınızda ders notları, testler, çıkmış sorular ve arama bu cihaza kaydedilir. Görseller, çizgi romanlar ve sesler büyük olduğu için ders ders indirilir. Paketin en büyük kısmı seslerdir; telefonda yer azsa <b>sesler olmadan</b> indirin, sesleri sonra ekleyebilirsiniz.</p>
      <p id="shell-state" class="muted">${canCache ? "Kontrol ediliyor…" : "Bu tarayıcı çevrimdışı kaydı desteklemiyor."}</p>
      <h2>Ders paketleri</h2>
      ${canCache ? `<div class="packs">${rows}</div>
        <p class="muted small">Tüm dersler: hepsi ${mb(packsBytes(keys))}, sesler olmadan ${mb(packsBytes(quiet))}.</p>
        <p class="muted small" id="storage-info"></p>` : ""}
      <h2>Soru &amp; Cevap korpusu</h2>
      <p class="muted small">Soru sayfası cevapları bu dosyadan okur; ilk açılışta kabuğun parçası değildir. İndirirseniz internetsiz de soru sorabilirsiniz.</p>
      ${canCache ? `<div class="packs">${packRowHtml({ subject: "Soru & Cevap" }, "soru")}</div>` : ""}
      <h2>Uygulama olarak kurun</h2>
      <div id="install-box">${installHtml()}</div>
      <h2 id="yedek">İlerleme yedeği</h2>
      <p>Test sonuçlarınız ve okuduğunuz bölümler yalnızca bu tarayıcıda durur. Telefon değiştirirken ya da tarayıcı verileri silinmeden önce yedek alın.</p>
      <div class="btn-row"><button class="btn" id="backup-dl">Yedek dosyası indir</button><button class="btn ghost" id="backup-copy">Yedek kodunu kopyala</button></div>
      <details class="backup-in"><summary>Yedeği geri yükle</summary>
        <p class="muted small">Yedek dosyasını seçin ya da kopyaladığınız kodu yapıştırın. Mevcut ilerlemenizle birleştirilir; hiçbir sonuç silinmez.</p>
        <input type="file" id="backup-file" accept="application/json,.json">
        <textarea id="backup-text" rows="4" placeholder="Yedek kodunu buraya yapıştırın"></textarea>
        <div class="btn-row"><button class="btn" id="backup-restore">Geri yükle</button></div>
        <p id="backup-msg" class="muted small" role="status"></p>
      </details>`;
  }

  function backupJson() {
    study.backupAt = Date.now();
    saveStudy();
    let name = "";
    try { name = localStorage.getItem(CONFIG.storageKey + ".name") || ""; } catch (e) { /* yok */ }
    return JSON.stringify({ app: CONFIG.storageKey, savedAt: new Date().toISOString(), progress, name, study });
  }

  // Aynı dersin iki kaydını birleştirir: sayılarda büyük olan, listelerde birleşim; bestTimeMs'te küçük olan.
  function mergeRecord(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) return Array.from(new Set(a.concat(b))).sort((x, y) => x - y);
    if (a && b && typeof a === "object" && typeof b === "object") {
      const out = Object.assign({}, a);
      for (const k of Object.keys(b)) {
        if (!(k in a)) out[k] = b[k];
        else if (k === "bestTimeMs" && typeof a[k] === "number" && typeof b[k] === "number") out[k] = Math.min(a[k] || b[k], b[k] || a[k]);
        else if (typeof a[k] === "number" && typeof b[k] === "number") out[k] = Math.max(a[k], b[k]);
        else if (typeof a[k] === "boolean") out[k] = a[k] || !!b[k];
        else out[k] = mergeRecord(a[k], b[k]);
      }
      return out;
    }
    return a === undefined ? b : a;
  }

  // Tekrar geçmişi: kartta en son tekrar edilen sürüm, günlerde alan alan büyük olan kazanır.
  function mergeStudy(b) {
    for (const [id, card] of Object.entries(b.cards || {})) {
      const a = study.cards[id];
      if (!a || (card && card.last > a.last)) study.cards[id] = card;
    }
    for (const [k, day] of Object.entries(b.days || {})) study.days[k] = study.days[k] ? mergeRecord(study.days[k], day) : day;
    study.frozen = Array.from(new Set(study.frozen.concat(b.frozen || []))).sort();
    const byT = (list) => Array.from(new Map(list.map((x) => [Array.isArray(x) ? x[0] + x[1] : x.t, x])).values()).sort((x, y) => (x.t || x[0]) - (y.t || y[0]));
    study.log = byT(study.log.concat(b.log || [])).slice(-3000);
    study.mocks = byT(study.mocks.concat(b.mocks || [])).slice(-100);
    // Videolar: konumda en son izlenen kayıt kazanır, notlar birleşir.
    for (const [id, v] of Object.entries(b.videos || {})) {
      const a = study.videos[id];
      if (!v || typeof v !== "object") continue;
      const notes = Array.from(new Map(((a && a.notes) || []).concat(v.notes || []).map((n) => [n.t + "|" + n.s, n])).values()).sort((x, y) => x.t - y.t);
      study.videos[id] = Object.assign({}, !a || (v.at || 0) > (a.at || 0) ? v : a, { done: !!((a && a.done) || v.done), notes });
    }
    // Sınav planı ve dinleme konumu: bu cihazda yoksa yedekten gelir.
    if (!study.plan && b.plan && typeof b.plan === "object") study.plan = b.plan;
    study.listen = Object.assign({}, b.listen || {}, study.listen || {});
    study.aud = Object.assign({}, b.aud || {}, study.aud || {});
    study.kcards = study.kcards || {};
    for (const [id, card] of Object.entries(b.kcards || {})) {
      const a = study.kcards[id];
      if (!a || (card && card.last > a.last)) study.kcards[id] = card;
    }
    // Oyunlar: yıldızda ve puanda büyük olan, oynama sayısında büyük olan kalır.
    for (const [k, r] of Object.entries(b.games || {})) if (r && typeof r === "object") study.games[k] = study.games[k] ? mergeRecord(study.games[k], r) : r;
    // "Emin misin?" sayaçları büyük olan, girilen notlar bu cihazda yoksa yedekten gelir.
    if (b.calib && typeof b.calib === "object") {
      const cal = study.calib || (study.calib = {});
      for (const k of ["s", "u", "g"]) if (Array.isArray(b.calib[k]) && (!cal[k] || b.calib[k][0] > cal[k][0])) cal[k] = b.calib[k].slice(0, 2);
    }
    if (b.grades && typeof b.grades === "object") study.grades = Object.assign({}, b.grades, study.grades || {});
    // Vize karnesi: her sınavda ve derste en son değiştirilen kayıt kalır.
    if (b.karne && typeof b.karne === "object") {
      const kr = study.karne || (study.karne = {});
      for (const [ex, per] of Object.entries(b.karne)) {
        if (!per || typeof per !== "object") continue;
        const mine = kr[ex] || (kr[ex] = {});
        for (const [slug, r] of Object.entries(per)) if (r && typeof r === "object" && (!mine[slug] || (r.t || 0) > (mine[slug].t || 0))) mine[slug] = r;
      }
    }
    // Vurgular: son değiştirilen sürüm kazanır; silinmiş kayıt da bir sürümdür, geri gelmez.
    const marks = study.marks || (study.marks = {});
    for (const [id, m] of Object.entries(b.marks || {})) if (m && typeof m === "object" && (!marks[id] || (m.u || 0) > (marks[id].u || 0))) marks[id] = m;
    const hooks = study.hooks || (study.hooks = {});
    for (const [id, h] of Object.entries(b.hooks || {})) if (!hooks[id] || h.u > hooks[id].u) hooks[id] = h;
    const defs = study.defs || (study.defs = {});
    for (const [id, h] of Object.entries(b.defs || {})) if (!defs[id] || h.u > defs[id].u) defs[id] = h;
    // Kelime destesi: aynı kelime iki cihazda varsa daha çok tekrarlanmış sürüm kalır.
    const gloss = study.gloss || (study.gloss = {});
    for (const [slug, list] of Object.entries(b.gloss || {})) {
      if (!Array.isArray(list)) continue;
      const deck = gloss[slug] || (gloss[slug] = []);
      for (const item of list) {
        if (!item || !item.w) continue;
        const i = deck.findIndex((x) => GLOSS_KEY(x.w) === GLOSS_KEY(item.w));
        if (i < 0) deck.push(item);
        else if ((item.seen || 0) > (deck[i].seen || 0) || ((item.seen || 0) === (deck[i].seen || 0) && (item.t || 0) > (deck[i].t || 0))) deck[i] = item;
      }
    }
    // Harf atölyesi: her harfte ve kelime okumada daha çok cevaplanmış sayaç kalır.
    if (b.harf && typeof b.harf === "object") {
      const hs = harfStat(), big = (a, x) => (Array.isArray(x) && (!a || x[0] > a[0]) ? x.slice(0, 2) : a);
      for (const [ch, r] of Object.entries(b.harf.L || {})) hs.L[ch] = big(hs.L[ch], r);
      hs.W = big(hs.W, b.harf.W);
    }
    // Okuma parçaları: okunan paragraflar birleşir.
    if (b.okuma && typeof b.okuma === "object") {
      const ok = study.okuma || (study.okuma = {});
      for (const [id, list] of Object.entries(b.okuma)) if (Array.isArray(list)) ok[id] = Array.from(new Set((ok[id] || []).concat(list))).sort((x, y) => x - y);
    }
    // Ayarlar ve seçimler: bu cihaz hâlâ varsayılan değerdeyse yedekteki seçim gelir;
    // elle değiştirilmişse bu cihazınki korunur (yerel tercih, mergeRecord'in ölçek kuralı).
    // Bu alanlar önceden hiç aktarılmıyordu; yedek başka bir cihazda geri yüklendiğinde kayboluyordu.
    for (const k of ["goal", "newPerDay", "courses", "goalDone", "kdir", "vrate", "lrate", "arate",
                     "mix", "nick", "remind", "confOff"]) {
      if (b[k] === undefined || b[k] === null) continue;
      const cur = study[k] === undefined ? null : study[k];
      if (JSON.stringify(cur ?? null) === JSON.stringify(STUDY_DEFAULTS[k] ?? null)) study[k] = b[k];
    }
    saveStudy();
  }

  // ---- yedek geri yükleme: şema zorlaması ----
  // Yedek kodu dışarıdan gelir (WhatsApp, e-posta, dosya): içindeki her alan güvenilmez veridir.
  // Geri yüklemeden önce yalnız tanınan derslerin, beklenen tipteki alanları kalır. Sayı beklenen
  // yerde sayı olmayan değer atılır; metinler kısaltılır; __proto__ gibi anahtarlar düşer. Böylece
  // yedekteki bir metin, kaçışsız basılan bir sayı alanına (ör. sözlükte src/ch/box/seen) sızamaz.
  const BACKUP_MAX_CHARS = 8 * 1024 * 1024;
  const BAD_KEYS = new Set(["__proto__", "constructor", "prototype"]);
  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const shortStr = (v, n) => (typeof v === "string" ? v.slice(0, n) : undefined);
  // Genel temizlik: derinlik, liste boyu ve metin boyu sınırlı; sonlu olmayan sayı ve tehlikeli anahtar düşer.
  function cleanAny(v, depth) {
    if (depth > 8) return undefined;
    if (typeof v === "string") return v.slice(0, 4000);
    if (typeof v === "boolean" || v === null) return v;
    if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
    if (Array.isArray(v)) return v.slice(0, 5000).map((x) => cleanAny(x, depth + 1)).filter((x) => x !== undefined);
    if (v && typeof v === "object") {
      const out = {};
      for (const k of Object.keys(v).slice(0, 20000)) {
        if (BAD_KEYS.has(k)) continue;
        const x = cleanAny(v[k], depth + 1);
        if (x !== undefined) out[k] = x;
      }
      return out;
    }
    return undefined;
  }
  // Yalnız sayı ve doğru/yanlış tutan kayıt (tekrar kartları, gün sayaçları).
  function numBoolRecord(r) {
    if (!r || typeof r !== "object" || Array.isArray(r)) return null;
    const out = {};
    for (const [k, v] of Object.entries(r)) if (!BAD_KEYS.has(k) && (isNum(v) || typeof v === "boolean")) out[k] = v;
    return out;
  }
  function cleanMap(m, fn) {
    const out = {};
    if (!m || typeof m !== "object" || Array.isArray(m)) return out;
    for (const [k, v] of Object.entries(m)) {
      if (BAD_KEYS.has(k)) continue;
      const x = fn(v, k);
      if (x !== null && x !== undefined) out[k.slice(0, 200)] = x;
    }
    return out;
  }
  // progress[slug] = { best, attempts, passed, lastAt, read: [bölüm no], game: { … sayılar } }
  function cleanProgressRec(r) {
    if (!r || typeof r !== "object" || Array.isArray(r)) return null;
    const out = {};
    for (const [k, v] of Object.entries(r)) {
      if (BAD_KEYS.has(k)) continue;
      if (isNum(v) || typeof v === "boolean") out[k] = v;
      else if (k === "lastAt" && typeof v === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v)) out[k] = v;
      else if (Array.isArray(v)) out[k] = v.filter((x) => isInt(x, 0, 1000)).slice(0, 1000);
      else if (v && typeof v === "object") out[k] = numBoolRecord(v);
    }
    return out;
  }
  // Sözlük destesi öğesi: w/m/ctx metin, src/ch/box/due/t/seen sayı.
  function cleanGlossItem(x) {
    if (!x || typeof x !== "object") return null;
    const w = shortStr(x.w, 200);
    if (!w || !w.trim()) return null;
    const out = { w };
    const m = shortStr(x.m, 2000), ctx = shortStr(x.ctx, 2000);
    if (m !== undefined) out.m = m;
    if (ctx !== undefined) out.ctx = ctx;
    for (const k of ["src", "ch", "seen"]) out[k] = isInt(x[k], 0, 100000) ? x[k] : 0;
    out.box = isInt(x.box, 0, GLOSS_STEPS.length - 1) ? x.box : 0;
    for (const k of ["due", "t"]) out[k] = isNum(x[k]) ? x[k] : Date.now();
    return out;
  }
  // Ayarlar: varsayılanıyla aynı tipte ya da izinli değerlerden biri olmalı.
  const SETTING_CHECK = {
    goal: (v) => GOAL_OPTIONS.includes(v), newPerDay: (v) => NEW_OPTIONS.includes(v),
    courses: (v) => Array.isArray(v) && v.every((x) => typeof x === "string" && bySlug[x]),
    goalDone: (v) => typeof v === "string" && /^(\d{4}-\d\d-\d\d)?$/.test(v),
    kdir: (v) => v === "kavram" || v === "tanim",
    vrate: (v) => isNum(v) && v >= 0.25 && v <= 4, lrate: (v) => isNum(v) && v >= 0.25 && v <= 4, arate: (v) => isNum(v) && v >= 0.25 && v <= 4,
    nick: (v) => typeof v === "string" && v.length <= 60, confOff: (v) => typeof v === "boolean",
    mix: (v) => v === null || (typeof v === "object" && !Array.isArray(v)), remind: (v) => v === null || (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)),
  };
  // Dışa açık: test ve geri yükleme aynı temizliği kullanır. Hata metni ya da temiz yedek döner.
  function cleanBackup(text) {
    const raw = String(text || "").trim();
    if (raw.length > BACKUP_MAX_CHARS) return { error: "Yedek çok büyük (8 MB sınırı). Doğru dosyayı seçtiğinizden emin olun." };
    let data;
    try { data = JSON.parse(raw); } catch (e) { return { error: "Bu bir yedek kodu değil. Kodun tamamını yapıştırdığınızdan emin olun." }; }
    if (!data || typeof data !== "object" || Array.isArray(data)) return { error: "Bu bir yedek kodu değil." };
    if (data.app !== CONFIG.storageKey) return { error: "Bu yedek bu siteye ait değil; geri yüklenmedi." };
    if (!data.progress || typeof data.progress !== "object" || Array.isArray(data.progress)) return { error: "Yedekte ilerleme bilgisi bulunamadı." };
    const known = (m, fn) => cleanMap(m, (v, k) => (bySlug[k] ? fn(v) : null));
    const out = { progress: known(data.progress, cleanProgressRec), name: shortStr(data.name, 80) || "" };
    const b = data.study;
    if (b && typeof b === "object" && !Array.isArray(b)) {
      const st = cleanAny(b, 0) || {};
      st.cards = cleanMap(b.cards, numBoolRecord);
      st.kcards = cleanMap(b.kcards, numBoolRecord);
      st.days = cleanMap(b.days, numBoolRecord);
      st.hooks = cleanMap(b.hooks, (h) => (h && typeof h.t === "string" && isNum(h.u) ? { t: h.t.slice(0, HOOK_MAX), u: h.u } : null));
      st.defs = cleanMap(b.defs, (h) => (h && typeof h.t === "string" && isNum(h.u) ? { t: h.t.slice(0, DEF_MAX), u: h.u } : null));
      st.frozen = Array.isArray(b.frozen) ? b.frozen.filter((k) => typeof k === "string" && /^\d{4}-\d\d-\d\d$/.test(k)) : [];
      st.gloss = known(b.gloss, (list) => (Array.isArray(list) ? list.slice(0, 5000).map(cleanGlossItem).filter(Boolean) : null));
      // Video kaydı { t, d, done, at, notes: [{ t: saniye, s: not }] }: t notta kaçışsız data-seek'e basılır.
      st.videos = cleanMap(b.videos, (v) => {
        const r = numBoolRecord(v);
        if (!r) return null;
        r.notes = Array.isArray(v.notes) ? v.notes.filter((n) => n && isNum(n.t) && typeof n.s === "string").slice(0, 500).map((n) => ({ t: n.t, s: n.s.slice(0, 2000) })) : [];
        return r;
      });
      st.okuma = cleanMap(b.okuma, (list) => (Array.isArray(list) ? list.filter((x) => isInt(x, 0, 100000)) : null));
      for (const [k, ok] of Object.entries(SETTING_CHECK)) if (k in st && !ok(st[k])) delete st[k];
      out.study = st;
    }
    return { data: out };
  }

  function restoreBackup(text, ask) {
    const res = cleanBackup(text);
    if (res.error) return res.error;
    const data = res.data;
    if (ask && !ask("Yedek, bu cihazdaki ilerlemeyle birleştirilecek. Yalnız güvendiğiniz bir yedeği yükleyin. Devam edilsin mi?")) return "Geri yükleme iptal edildi.";
    for (const [slug, rec] of Object.entries(data.progress)) {
      progress[slug] = progress[slug] ? mergeRecord(progress[slug], rec) : rec;
    }
    save(progress);
    if (data.study) mergeStudy(data.study);
    try {
      if (data.name && !localStorage.getItem(CONFIG.storageKey + ".name")) localStorage.setItem(CONFIG.storageKey + ".name", data.name);
    } catch (e) { /* yok */ }
    return "";
  }

  function bindOffline() {
    paintPacks();
    paintStorage();
    const shell = document.getElementById("shell-state");
    if (shell && canCache && "serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistration().then((reg) => {
        shell.innerHTML = reg && reg.active
          ? `<span class="badge pass">Hazır</span> Notlar, testler ve çıkmış sorular bu cihazda kayıtlı.`
          : "Site bu cihaza kaydediliyor. Birkaç saniye sonra bu sayfayı yeniden açın.";
      });
    }
    const ib = document.getElementById("install-btn");
    if (ib) ib.onclick = async () => {
      if (ib.getAttribute("aria-disabled") === "true") return;
      if (canWebInstall()) {
        ib.setAttribute("aria-disabled", "true");
        let note = "";
        try {
          await navigator.install(); // tıklama içinde çağrılmalı: kullanıcı etkileşimi gerekir
          note = "Uygulama kuruldu ya da açıldı.";
        } catch (err) {
          if (err && err.name === "AbortError") note = "Kurulum iptal edildi ya da tamamlanamadı.";
          else if (installEvent) { ib.removeAttribute("aria-disabled"); installEvent.prompt(); return; }
          else note = "Kurulum başlatılamadı. Tarayıcı menüsünden Uygulamayı yükle'yi deneyin.";
        }
        ib.removeAttribute("aria-disabled");
        showToast(note);
        return;
      }
      if (!installEvent) return;
      installEvent.prompt();
      try { await installEvent.userChoice; } catch (e) { /* kapatıldı */ }
      installEvent = null;
      const box = document.getElementById("install-box");
      if (box) box.innerHTML = installHtml();
    };
    const dl = document.getElementById("backup-dl");
    if (dl) dl.onclick = () => {
      const blob = new Blob([backupJson()], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "acik-akademi-yedek-" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    };
    const cp = document.getElementById("backup-copy");
    if (cp) cp.onclick = async () => {
      const text = backupJson();
      try { await navigator.clipboard.writeText(text); showToast("Yedek kodu kopyalandı. Kendinize WhatsApp'tan ya da e-postayla gönderebilirsiniz."); }
      catch (e) { const t = document.getElementById("backup-text"); t.value = text; t.closest("details").open = true; t.select(); showToast("Kod aşağıda seçili; kopyalayın."); }
    };
    const file = document.getElementById("backup-file");
    if (file) file.onchange = () => {
      const f = file.files && file.files[0];
      if (!f) return;
      if (f.size > BACKUP_MAX_CHARS) { document.getElementById("backup-msg").textContent = "Bu dosya yedek olamayacak kadar büyük (8 MB sınırı)."; file.value = ""; return; }
      f.text().then((t) => { document.getElementById("backup-text").value = t; });
    };
    const rs = document.getElementById("backup-restore");
    if (rs) rs.onclick = () => {
      const msg = document.getElementById("backup-msg");
      const err = restoreBackup(document.getElementById("backup-text").value, (q) => window.confirm(q));
      msg.textContent = err || "Yedek yüklendi. Transkriptinizde görebilirsiniz.";
    };
    const q = parseLoc().query;
    if (q.b) { const t = document.getElementById(q.b); if (t) setTimeout(() => t.scrollIntoView(), 0); }
  }

  // Katalogda bir kez gösterilen kurulum ipucu (iOS'ta veri silinmesine karşı en etkili önlem).
  function installBannerHtml() {
    let dismissed = false;
    try { dismissed = localStorage.getItem(CONFIG.storageKey + ".installHint") === "0"; } catch (e) { /* yok */ }
    if (dismissed || isStandalone() || !(isIOS || installEvent || canWebInstall())) return "";
    return `<div class="notice" id="install-hint"><span>Siteyi ana ekrana ekleyin: internetsiz açılır, ilerlemeniz korunur.</span>
      <a class="btn" href="#/cevrimdisi">Nasıl?</a><button class="btn ghost" id="install-hint-x" aria-label="İpucunu kapat">Kapat</button></div>`;
  }
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#install-hint-x")) return;
    try { localStorage.setItem(CONFIG.storageKey + ".installHint", "0"); } catch (err) { /* yok */ }
    const h = document.getElementById("install-hint");
    if (h) h.remove();
  });

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installEvent = e;
    const box = document.getElementById("install-box");
    if (box) { box.innerHTML = installHtml(); bindOffline(); }
  });
  window.addEventListener("appinstalled", () => { installEvent = null; });

  let toastTimer = null;
  function showToast(message, actionLabel, action) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.innerHTML = `<span>${esc(message)}</span>${actionLabel ? `<button class="btn" type="button">${esc(actionLabel)}</button>` : ""}<button class="toast-x" type="button" aria-label="Kapat">×</button>`;
    t.hidden = false;
    const btn = t.querySelector(".btn");
    if (btn) btn.onclick = () => { t.hidden = true; action(); };
    t.querySelector(".toast-x").onclick = () => { t.hidden = true; };
    clearTimeout(toastTimer);
    if (!actionLabel) toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
  }

  // Süren sınav/deneme oturumu varken sürüm yenilemesi ertelenir: worker activate'te sayfaya
  // PU_UPDATE ile "meşgul müsün" diye sorar; oturum bitince (veya sayfadan çıkılınca) sayfa yenilenir.
  let sessionLive = false;
  let updatePending = false;
  function sessionBegin() { sessionLive = true; }
  function sessionEnd() { sessionLive = false; applyPendingUpdate(); }
  function applyPendingUpdate() {
    if (!updatePending || sessionLive) return;
    updatePending = false;
    location.reload();
  }

  // sw.js kurulum bitince kendiliğinden devralır (skipWaiting). Zaten denetlenen bir sayfa bunu
  // controllerchange'te yenilenerek karşılar; ilk kurulumda (henüz denetleyici yokken) sayfa yerinde kalır.
  function setupServiceWorker() {
    if (!("serviceWorker" in navigator) || !/^https?:$/.test(location.protocol)) return;
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener("message", (e) => {
      const msg = e.data || {};
      if (msg.type !== "PU_UPDATE" || !e.ports || !e.ports[0]) return;
      e.ports[0].postMessage({ busy: sessionLive });
      if (sessionLive) updatePending = true;
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      // sw.js açık sayfaları activate'te kendisi yeniden yükler; bu yalnızca yedek: worker'ın
      // navigate çağrısı desteklenmiyorsa sayfa bir saniye sonra kendini yeniler. Süren oturumda
      // yedek yenileme de beklemede kalır.
      if (!hadController || reloading) return;
      if (sessionLive) { updatePending = true; return; }
      reloading = true;
      setTimeout(() => location.reload(), 1000);
    });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
      // Bu sürümden önce kurulmuş bir worker beklemede kaldıysa devralmasını iste.
      if (reg.waiting) reg.waiting.postMessage({ type: "SKIP_WAITING" });
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        if (!w || navigator.serviceWorker.controller) return; // güncelleme sayfayı kendisi yeniler
        w.addEventListener("statechange", () => {
          if (w.state === "installed") showToast("Site bu cihaza kaydedildi; artık internet olmadan da açılır.", "Görseller", () => { location.hash = "#/cevrimdisi"; });
        });
      });
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") reg.update().catch(() => {});
      });
    }).catch(() => { /* kayıt başarısız: site yine çalışır */ });
  }

