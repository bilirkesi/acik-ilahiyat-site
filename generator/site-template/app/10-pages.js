  // ---- belge ------------------------------------------------------------------
  function viewCertificate() {
    if (!canAccess("certificate")) return viewGate("certificate");
    const done = passedCount(), total = CONFIG.totalCourses;
    if (!total || done < total) {
      return `<div class="locked"><div class="crest-lg">${crest()}</div><p class="eyebrow">Tamamlama Belgesi</p>
        <h1>Kilitli</h1><p class="muted">Belgenizi açmak için ${total === 1 ? "ders sınavını" : `tüm ${total} ders sınavını`} ${pct(CONFIG.passMark)} veya üzeri ile geçin. Şu ana kadar ${done} ders geçtiniz.</p>
        <div class="btn-row" style="justify-content:center"><a class="btn" href="#/transcript">Transkripti görüntüle</a></div></div>`;
    }
    return `<p class="eyebrow">Tamamlama Belgesi</p><h1>${total === 1 ? "Dersi tamamladınız." : `Tüm ${total} dersi tamamladınız.`}</h1>
      <div class="field"><label for="cname">Belgede görünecek isim</label><input id="cname" maxlength="48" placeholder="Adınız soyadınız"></div>
      <div class="cert-wrap"><canvas id="cert" width="2000" height="1414" hidden></canvas><img id="cert-img" alt="Tamamlama Belgeniz"></div>
      <div class="btn-row"><button class="btn" type="button" id="cert-share">Belgeyi paylaş</button><a class="btn ghost" id="cert-dl" download="tamamlama-belgesi.png" href="#">PNG olarak indir</a></div>
      <p class="muted" style="font-size:.88rem">Paylaş düğmesi telefonunda WhatsApp, Instagram gibi uygulamaları açar. Bilgisayarda belge indirilir.</p>`;
  }

  function certId(name, date) {
    let h = 2166136261;
    for (const ch of name + "|" + date) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    return CONFIG.codePrefix.replace(/\s+/g, "") + "-" + (h >>> 0).toString(36).toUpperCase().padStart(7, "0");
  }

  // Metni ortala, sığana kadar puntoyu küçült.
  function fitText(x, text, cx, y, maxW, font, size) {
    let s = size;
    do { x.font = font.replace("{s}", s + "px"); s -= 2; } while (x.measureText(text).width > maxW && s > 12);
    x.fillText(text, cx, y);
  }

  async function drawCert(name) {
    const cv = document.getElementById("cert");
    if (!cv) return;
    const x = cv.getContext("2d"), W = cv.width, H = cv.height, P = CONFIG.colors.primary, A = CONFIG.colors.accent;
    try { await Promise.all(["500 96px 'EB Garamond'", "italic 400 60px 'EB Garamond'", "500 24px Inter"].map((f) => document.fonts.load(f))); } catch (e) { /* Georgia'ya düş */ }
    const date = new Date().toLocaleDateString("tr-TR", { year: "numeric", month: "long", day: "numeric" });
    const total = COURSES.length, maxW = W - 360;
    x.fillStyle = "#fffdf7"; x.fillRect(0, 0, W, H);
    x.strokeStyle = P; x.lineWidth = 18; x.strokeRect(40, 40, W - 80, H - 80);
    x.strokeStyle = A; x.lineWidth = 3; x.strokeRect(78, 78, W - 156, H - 156);
    x.lineWidth = 1; x.strokeRect(92, 92, W - 184, H - 184);
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(crest());
    await new Promise((r) => { img.onload = r; img.onerror = r; });
    x.drawImage(img, W / 2 - 75, 140, 150, 180);
    x.textAlign = "center"; x.fillStyle = A;
    fitText(x, CONFIG.name.toUpperCase().split("").join(" "), W / 2, 380, maxW, "600 {s} Inter, sans-serif", 26);
    x.fillStyle = P; fitText(x, "Tamamlama Belgesi", W / 2, 510, maxW, "500 {s} 'EB Garamond', Georgia, serif", 104);
    x.fillStyle = "#5d6475"; x.font = "italic 400 40px 'EB Garamond', Georgia, serif"; x.fillText("Bu belge şunu gösterir ki", W / 2, 610);
    x.fillStyle = "#1d2433"; fitText(x, name || "Adınız", W / 2, 730, maxW, "italic 400 {s} 'EB Garamond', Georgia, serif", 92);
    x.strokeStyle = A; x.lineWidth = 2; x.beginPath(); x.moveTo(W / 2 - 420, 765); x.lineTo(W / 2 + 420, 765); x.stroke();
    x.fillStyle = "#1d2433";
    const line1 = total === 1 ? `${CONFIG.name} çalışma programını tamamladığını` : `${CONFIG.name} çalışma programının tüm ${total} dersini tamamladığını`;
    const line2 = total === 1 ? `ve final sınavını ${pct(CONFIG.passMark)} veya üzeri puanla geçtiğini` : `ve her final sınavını ${pct(CONFIG.passMark)} veya üzeri puanla geçtiğini`;
    fitText(x, line1, W / 2, 840, maxW, "400 {s} 'EB Garamond', Georgia, serif", 36);
    fitText(x, line2, W / 2, 890, maxW, "400 {s} 'EB Garamond', Georgia, serif", 36);
    x.fillStyle = "#5d6475";
    fitText(x, COURSES.map((c) => c.subject).join("  ·  "), W / 2, 970, maxW, "400 {s} Inter, sans-serif", 26);
    const foot = (label, val, cx) => {
      x.strokeStyle = P; x.lineWidth = 1.5; x.beginPath(); x.moveTo(cx - 220, 1150); x.lineTo(cx + 220, 1150); x.stroke();
      x.fillStyle = "#1d2433"; fitText(x, val, cx, 1135, 440, "500 {s} 'EB Garamond', Georgia, serif", 34);
      x.fillStyle = "#5d6475"; x.font = "500 20px Inter, sans-serif"; x.fillText(label.toUpperCase(), cx, 1188);
    };
    foot("Tarih", date, W / 2 - 520);
    foot("Veren", CONFIG.issuer, W / 2 + 520);
    x.fillStyle = "#8a8f9c";
    fitText(x, `Belge No ${certId(name || "", date)}. Ücretsiz bir özgün çalışma programıdır. Herhangi bir üniversite ile bağlantılı değildir.`, W / 2, H - 130, maxW, "400 {s} Inter, sans-serif", 18);
    const out = document.getElementById("cert-img");
    if (out) out.src = cv.toDataURL("image/png");
  }
  function bindCertificate() {
    const input = document.getElementById("cname");
    if (!input) return;
    const saved = (() => { try { return localStorage.getItem(CONFIG.storageKey + ".name") || ""; } catch (e) { return ""; } })();
    input.value = saved;
    drawCert(saved);
    input.addEventListener("input", () => { try { localStorage.setItem(CONFIG.storageKey + ".name", input.value); } catch (e) {} drawCert(input.value.trim()); });
    const dl = document.getElementById("cert-dl");
    dl.addEventListener("click", () => { dl.href = document.getElementById("cert").toDataURL("image/png"); });
    document.getElementById("cert-share").onclick = () => {
      document.getElementById("cert").toBlob(async (blob) => {
        if (!blob) return;
        const file = new File([blob], "tamamlama-belgesi.png", { type: "image/png" });
        const text = `${CONFIG.name} çalışma programını tamamladım.`;
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: "Tamamlama Belgesi", text }); return; } catch (e) { if (e && e.name === "AbortError") return; }
        }
        dl.href = URL.createObjectURL(blob);
        dl.click();
        showToast("Belge indirildi.");
      }, "image/png");
    };
  }

  function viewGate(feature) {
    return `<div class="locked"><div class="crest-lg">${crest()}</div><h1>Yalnızca üyelere</h1><p class="muted">${esc(CONFIG.issuer)} üyelerine açıktır.</p></div>`;
  }
  // ---- eklentiler: indirme ve kurulum (#/eklenti) ----
  // ---- talep ve öneri formu (#/talep) ----------------------------------------
  // Site statik: mesaj Web3Forms'a (api.web3forms.com) gider, o da university.json → talep.accessKey
  // anahtarının bağlı olduğu e-posta adresine iletir. Anahtar herkese açık olabilir (adres kodda yok).
  // Çevrimdışı ya da ağ hatasında mesaj bu cihazda kuyruğa girer (localStorage, en fazla 20) ve
  // bağlantı gelince ya da site bir sonraki açılışta kendiliğinden gönderilir.
  const TALEP = U.talep || {};
  const TALEP_URL = "https://api.web3forms.com/submit";
  const TALEP_KEY = CONFIG.storageKey + ".talep";
  const TALEP_TYPES = ["Hata bildirimi", "İçerik talebi", "Öneri", "Soru", "Diğer"];
  let talepFrom = "", talepBusy = false;
  window.addEventListener("hashchange", (e) => {
    if (location.hash.startsWith("#/talep")) {
      const old = String(e.oldURL || "").split("#")[1] || "";
      if (old && !old.startsWith("/talep")) talepFrom = "#" + old;
    }
  });
  function talepQueue() {
    try { const q = JSON.parse(localStorage.getItem(TALEP_KEY) || "[]"); return Array.isArray(q) ? q.filter((t) => t && t.id && t.mesaj) : []; } catch (e) { return []; }
  }
  function talepSave(q) {
    try { if (q.length) localStorage.setItem(TALEP_KEY, JSON.stringify(q.slice(-20))); else localStorage.removeItem(TALEP_KEY); } catch (e) { /* özel mod */ }
  }
  async function talepPost(t) {
    const site = U.shortName || CONFIG.name;
    const body = {
      access_key: TALEP.accessKey,
      subject: `[${site}] ${t.tur}${t.ders ? ` · ${t.ders}` : ""}`,
      from_name: t.ad ? `${t.ad} (${site})` : `${site} talep formu`,
      "Tür": t.tur, "Ders": t.ders || "-", "Ad": t.ad || "-", "E-posta": t.eposta || "-",
      "Mesaj": t.mesaj, "Sayfa": t.sayfa || "-", "Yazıldığı an": t.zaman,
      botcheck: "",
    };
    if (t.eposta) body.replyto = t.eposta;
    const r = await fetch(TALEP_URL, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    let j = {};
    try { j = await r.json(); } catch (e) { /* gövde yok */ }
    if (!r.ok || j.success === false) throw new Error(j.message || `HTTP ${r.status}`);
  }
  // Kuyruktakileri sırayla gönderir; ilk hatada durur (mesaj kaybolmaz, sonra yeniden denenir).
  async function talepFlush() {
    if (talepBusy || !TALEP.accessKey || navigator.onLine === false || !talepQueue().length) return { sent: 0 };
    talepBusy = true;
    let sent = 0, error = "";
    try {
      for (const t of talepQueue()) {
        try { await talepPost(t); } catch (e) { error = String(e.message || e); break; }
        talepSave(talepQueue().filter((x) => x.id !== t.id));
        sent++;
      }
    } finally { talepBusy = false; }
    return { sent, error };
  }
  async function talepFlushQuiet() {
    const { sent } = await talepFlush();
    if (sent) showToast(sent === 1 ? "Bekleyen talebin gönderildi. Teşekkürler!" : `Bekleyen ${sent} talebin gönderildi. Teşekkürler!`);
    if (sent && location.hash.startsWith("#/talep")) route();
  }
  window.addEventListener("online", talepFlushQuiet);
  setTimeout(talepFlushQuiet, 4000);

  function viewTalep(query) {
    const q = talepQueue();
    const on = !!TALEP.accessKey;
    const tur = TALEP_TYPES.includes(query.tur) ? query.tur : "";
    const fromSlug = (/^#\/course\/([^/?]+)/.exec(talepFrom) || [])[1];
    const ders = (bySlug[query.ders] || bySlug[fromSlug] || {}).subject || "";
    const pending = q.length ? `<div class="notice talep-wait" role="status"><span><b>${q.length} talep bu cihazda bekliyor.</b> ${navigator.onLine === false ? "İnternete bağlanınca kendiliğinden gönderilecek." : "Gönderilemedi; tekrar deneyebilirsin."}</span>
        <button class="btn ghost" type="button" data-talep-retry>Şimdi gönder</button>
        <button class="btn ghost" type="button" data-talep-drop>Bekleyenleri sil</button></div>` : "";
    return `<p class="crumbs"><a href="#/">Katalog</a> / Talep ve öneri</p>
      <p class="eyebrow">Bize yaz</p>
      <h1>Talep ve öneri formu</h1>
      <p class="lead">Bir hata mı gördün, bir ders, ünite ya da soru mu istiyorsun? Yaz, site yöneticisine e-postayla iletilsin.</p>
      ${on ? "" : `<div class="notice warn" role="note"><span><b>Form henüz etkin değil.</b> Site yöneticisi e-posta bağlantısını kurunca buradan gönderebileceksin.</span></div>`}
      ${pending}
      <form class="talep-form" id="talep-form" novalidate>
        <label class="field"><span>Konu türü</span>
          <select name="tur" required>
            <option value="">Seç…</option>
            ${TALEP_TYPES.map((x) => `<option${x === tur ? " selected" : ""}>${esc(x)}</option>`).join("")}
          </select></label>
        <label class="field"><span>Ders (isteğe bağlı)</span>
          <select name="ders">
            <option value="">Genel</option>
            ${COURSES.map((c) => `<option${c.subject === ders ? " selected" : ""}>${esc(c.subject)}</option>`).join("")}
          </select></label>
        <label class="field talep-msg"><span>Mesajın</span>
          <textarea name="mesaj" required minlength="10" maxlength="3000" rows="6" aria-describedby="talep-msg-help" placeholder="Örn. Türk Dili 3. ünite testinde 5. sorunun cevabı kitapla uyuşmuyor.">${esc(String(query.mesaj || "").slice(0, 300))}</textarea>
          <small id="talep-msg-help" class="muted">En az 10, en çok 3000 karakter. Hata bildiriyorsan sayfayı ve soruyu yaz.</small></label>
        <label class="field"><span>Adın (isteğe bağlı)</span>
          <input name="ad" maxlength="60" autocomplete="name"></label>
        <label class="field"><span>E-posta adresin (isteğe bağlı, cevap almak istersen)</span>
          <input name="eposta" type="email" maxlength="120" autocomplete="email" autocapitalize="none" autocorrect="off" spellcheck="false"></label>
        <input class="talep-hp" name="botcheck" type="checkbox" tabindex="-1" autocomplete="off" aria-hidden="true">
        <p class="muted small">Gönderdiğin bilgiler yalnızca site yöneticisine e-posta olarak iletilir; Web3Forms hizmeti aracılık eder. Sitede yayımlanmaz. İnternet yoksa mesaj bu cihazda bekler ve bağlantı gelince gönderilir.</p>
        <div class="btn-row"><button class="btn" type="submit"${on ? "" : " disabled"}>Gönder</button></div>
        <p class="talep-status" id="talep-status" role="status" aria-live="polite"></p>
      </form>`;
  }
  function bindTalep() {
    const form = document.getElementById("talep-form");
    const status = document.getElementById("talep-status");
    const retry = document.querySelector("[data-talep-retry]");
    const drop = document.querySelector("[data-talep-drop]");
    if (retry) retry.onclick = async () => {
      retry.disabled = true;
      const { sent, error } = await talepFlush();
      if (sent) showToast("Bekleyen talepler gönderildi. Teşekkürler!");
      else if (error || navigator.onLine === false) showToast(navigator.onLine === false ? "İnternet bağlantısı yok." : `Gönderilemedi: ${error}`);
      route();
    };
    if (drop) drop.onclick = () => { talepSave([]); route(); };
    if (!form) return;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = form.elements;
      if (f.botcheck.checked) return; // bot
      if (!form.checkValidity()) {
        const bad = form.querySelector(":invalid");
        form.classList.add("tried");
        status.textContent = bad && bad.name === "mesaj" ? "Mesaj en az 10 karakter olmalı." : bad && bad.name === "eposta" ? "E-posta adresini kontrol et ya da boş bırak." : "Konu türünü seç.";
        if (bad) bad.focus();
        return;
      }
      // Panelden gelen ön dolu mesaj: "Sorun:" boş kaldıysa gönderme.
      if (/Sorun:\s*$/.test(f.mesaj.value)) { status.textContent = "Sorunu \"Sorun:\" sözcüğünden sonra yaz."; f.mesaj.focus(); return; }
      const t = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        tur: f.tur.value, ders: f.ders.value, mesaj: f.mesaj.value.trim(),
        ad: f.ad.value.trim(), eposta: f.eposta.value.trim(),
        sayfa: talepFrom, zaman: new Date().toLocaleString("tr-TR"),
      };
      const btn = form.querySelector("button[type=submit]");
      btn.disabled = true;
      talepSave(talepQueue().concat(t));
      if (navigator.onLine === false) {
        form.reset();
        status.textContent = "İnternet yok: talebin bu cihaza kaydedildi, bağlantı gelince kendiliğinden gönderilecek.";
        btn.disabled = false;
        return;
      }
      status.textContent = "Gönderiliyor…";
      const { error } = await talepFlush();
      const left = talepQueue().some((x) => x.id === t.id);
      if (!left) {
        form.reset();
        status.textContent = "Teşekkürler, talebin iletildi.";
        showToast("Talebin iletildi. Teşekkürler!");
      } else {
        status.textContent = `Şu an gönderilemedi${error ? ` (${error})` : ""}. Talebin bu cihazda bekliyor; bağlantı gelince ya da siteyi bir sonraki açışında yeniden denenecek.`;
      }
      btn.disabled = false;
    });
  }

  // ---- kaynaklar ve telif ------------------------------------------------------
  // Her içerik türünün nereden geldiği ve kime ait olduğu. Yalnızca data.js'e bakar.
  function viewSources() {
    const repo = U.repoUrl || "";
    const courses = COURSES.map((c) => {
      const books = [...new Set(c.chapters.flatMap((ch) => (ch.lectures || []).filter((l) => l.type === "file").map((l) => l.title)))];
      const vids = new Set(c.chapters.flatMap((ch) => (ch.lectures || []).filter((l) => l.type === "youtube").map((l) => l.url))).size;
      const aof = c.chapters.some((ch) => ch.aofInfographic);
      const items = [];
      if (c.school || c.professor) items.push(`Ders: ${esc([c.course, c.professor, c.school].filter(Boolean).join(", "))}`);
      if (books.length) items.push(`Kaynak belgeler (sitede yayımlanmaz, notlar bunlardan üretildi): ${esc(books.join("; "))}`);
      if (vids) items.push(`${vids} ders videosu: YouTube'daki sahibinin kanalından gömülü oynatılır${c.playlist ? `, <a href="${esc(c.playlist)}" target="_blank" rel="noopener">oynatma listesi</a>` : ""}. Altyazılar yalnız not üretiminde kullanıldı.`);
      if (aof) items.push("Ders infografikleri: üniversitenin yayımladığı özgün görseller, telif hakkı yayıncısına aittir.");
      if (c.audio) items.push(`${Object.keys(c.audio).length} sesli özet: NotebookLM Audio Overview ile kaynaklardan üretildi.`);
      if (c.okumaKaynak) {
        const t = (c.okuma || []).map((m) => `${esc(m.baslik)}${m.yazar ? ` (${esc(m.yazar)})` : ""}${m.ceviri === "kitap" ? ", çeviri yazı kitaptan" : ""}${m.kaynak ? `, kaynak: ${esc(m.kaynak)}` : ""}`).join("; ");
        items.push(`Okuma parçaları: ${esc(c.okumaKaynak)}. Metinler: ${t}.`);
      }
      return `<h3>${esc(c.subject)}</h3><ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul>`;
    }).join("");
    return `<p class="crumbs"><a href="#/">Katalog</a> / Kaynaklar ve telif</p>
      <p class="eyebrow">Hakkında</p>
      <h1>Kaynaklar ve telif</h1>
      <p class="lead">${esc(CONFIG.name)} gönüllü hazırlanan ücretsiz bir çalışma projesidir. Resmî bir kurum değildir; hiçbir üniversiteyle bağlantılı değildir ve onların onayını taşımaz. Tamamlama belgesi resmî bir belge değildir.</p>
      <h2>İçerik türleri</h2>
      <ul>
        <li><b>Çalışma notları, özetler, quizler, kavram kartları, oyunlar, sesli özetler ve bölüm infografikleri</b>: NotebookLM (Google) ve Claude ile ders kaynaklarından üretildi. Hata içerebilir; sınav için ders kitabını esas al.</li>
        <li><b>Ders kitapları ve özetleri</b>: sitede yayımlanmaz. Notlarda yalnızca konu ve sayfa atfı olarak geçer.</li>
        <li><b>Çıkmış sınav soruları</b>: soruların hakları sınavı hazırlayan kuruma aittir. Burada kişisel çalışma ve tekrar amacıyla, cevap açıklamalarıyla birlikte sunulur.</li>
        <li><b>Ders videoları</b>: YouTube'daki sahiplerinin kanallarından gömülü oynatılır; video dosyası bu sitede bulunmaz.</li>
        <li><b>Kısa alıntılar</b>: sözlük örneklerinde ve notlarda kitaplardan yapılan kısa alıntılar sayfa numarasıyla gösterilir.</li>
      </ul>
      <h2>Dersler</h2>
      ${courses}
      <h2>Yazılım ve yazı tipleri</h2>
      <ul>
        <li>Site kodu: GNU GPL-3.0${repo ? ` (<a href="${esc(repo)}" target="_blank" rel="noopener">kaynak kod</a>)` : ""}. Bu lisans yalnız kodu kapsar; yukarıdaki üçüncü taraf içeriklerin hakları sahiplerindedir.</li>
        <li>Notebook-Nest eklentisi: benju66/Notebook-Nest projesinin değiştirilmiş sürümü, GPL-3.0. Lisans metni zip dosyasının içindedir.</li>
        <li>KaTeX: MIT lisansı. EB Garamond, Inter ve Noto Naskh Arabic yazı tipleri: SIL Open Font License 1.1.</li>
      </ul>
      <h2>Telif sahibi misiniz?</h2>
      <p>Bir içeriğin kaldırılmasını veya atfın düzeltilmesini istiyorsanız ${repo ? `<a href="${esc(repo)}/issues" target="_blank" rel="noopener">GitHub üzerinden bildirin</a>` : "site sahibine bildirin"}; içerik incelenip hızla kaldırılır.</p>`;
  }

  function viewExtension() {
    const rows = COURSES.filter((c) => c.notebook).map((c) =>
      `<li><a href="${esc(notebookEditUrl(c))}" target="_blank" rel="noopener">${esc(c.subject)}</a></li>`).join("");
    return `<p class="crumbs"><a href="#/">Katalog</a> / Notebook-Nest</p>
      <p class="eyebrow">Düzenleyici aracı</p>
      <h1>NotebookLM'de düzenle: Notebook-Nest</h1>
      <p class="lead">Notebook-Nest, NotebookLM defterlerinde kaynakları ve Studio çıktılarını iç içe klasörlere ayıran bir Chrome eklentisidir. Bir klasörün onay kutusu o klasördeki bütün kaynakları tek tıkla seçer; böylece sohbet ve Studio üretimleri yalnızca o ünitenin kaynaklarıyla çalışır.</p>
      <div class="btn-row"><a class="btn" href="downloads/notebook-nest.zip" download>Eklentiyi indir (.zip)</a></div>
      <h2>Kurulum</h2>
      <ol>
        <li>İndirdiğin zip dosyasını bir klasöre çıkar. Eklenti o klasörden çalışır; kurduktan sonra klasörü silme veya taşıma.</li>
        <li>Chrome'da <code>chrome://extensions</code> sayfasını aç (Edge'de <code>edge://extensions</code>).</li>
        <li>Sağ üstten <b>Geliştirici modu</b>nu aç.</li>
        <li><b>Paketlenmemiş öğe yükle</b> düğmesine bas ve zipten çıkan <code>notebook-nest</code> klasörünü seç.</li>
        <li>Aşağıdaki defterlerden birini aç veya açık sekmeyi yenile; kaynak listesinde klasör ağacı görünür.</li>
      </ol>
      <h2>Defterler</h2>
      <ul>${rows}</ul>
      <h2>Bilmen gerekenler</h2>
      <ul>
        <li>Yalnızca masaüstü Chrome ve Edge'de çalışır; telefonda çalışmaz.</li>
        <li>Klasörler ve görevler yalnızca bu tarayıcıda saklanır. NotebookLM'e gitmez, defteri paylaştığın kişiler görmez. Eklentiyi kaldırmadan önce eklentideki <b>Export</b> düğmesiyle yedek al.</li>
        <li>Defterde değişiklik (kaynak ekleme, silme) yapabilmek için defterin sahibi veya düzenleyicisi olman gerekir.</li>
      </ul>
      <div class="panel" style="margin-top:1.4rem">
        <p class="eyebrow">İkinci eklenti</p>
        <h2 style="margin-top:.2rem">Çalışma uygulaması dışa aktarıcı</h2>
        <p class="muted">Açık defteri tek dosyalık bir çalışma uygulamasına çevirir: sayfadan topladığı başlık, kaynak ve notlarla kart, konu ve test sekmeleri olan bir HTML dosyası indirir. Dosya sunucusuz ve internetsiz açılır; ilerleme o dosyanın kendi tarayıcı deposunda tutulur. Kurulum yukarıdaki adımlarla aynıdır.</p>
        <div class="btn-row"><a class="btn ghost" href="downloads/notebooklm-study-app.zip" download>Dışa aktarıcıyı indir (.zip)</a></div>
      </div>
      <p class="muted">Notebook-Nest, Benju66'nın <a href="https://github.com/benju66/Notebook-Nest" target="_blank" rel="noopener">NotebookLM Pro Tree</a> eklentisinin değiştirilmiş kopyasıdır (GPL-3.0). Kaynak kodu ve yapılan değişiklikler zip içindeki README ve LICENSE dosyalarındadır. <a href="#/?duzenle=0">Düzenleyici modunu kapat</a></p>`;
  }

  const viewNotFound = () => `<h1>Sayfa bulunamadı</h1><p><a href="#/">Kataloğa dön</a></p>`;

  // ---- soru-cevap (#/soru) -----------------------------------------------------
  // Site statiktir: tarayici NotebookLM'e canli soramaz. Cevaplar `chat.js` icindeki
  // korpustan gelir; korpus NotebookLM ile, defterin kendi kaynaklarina dayanarak uretilmistir.
  // Esleme icin metni normalize eder: Turkce kucuk harf kurallari (I -> i) ve aksanlar
  // atilir; boylece "sga_target" ile "sga target", "SGA" ile "sga" ayni sayilir.
  // Katlama küçük harfe çevirmeden ÖNCE yapılır: "İ".toLowerCase() "i̇" (i + birleşik nokta) verir
  // ve "İslam" aramasını "i" + "slam" diye böler. Tablo CG_FOLD'dur (tek kaynak).
  function chatNorm(s) {
    return String(s || "")
      .replace(/[çÇğĞıİIöÖşŞüÜâÂîÎûÛ]/g, (c) => CG_FOLD[c])
      .toLowerCase();
  }
  // Durak kelimeler: her derste sik gecen, anlam tasiyan kelimeler. Kural: eslesme bunlari
  // saymaz, yoksa "bu nedir" gibi bir soru her soruyu puanlar.
  const CHAT_STOP = new Set(["acaba", "ancak", "artik", "bir", "boyle", "bu", "cevap", "da", "daha",
    "de", "defa", "en", "gibi", "hem", "her", "ile", "ise", "mi", "mu", "nasil",
    "neden", "nerede", "ne", "o", "olan", "olarak", "olur", "on", "soru", "ve", "veya", "ya",
    "yani", "cok", "cunku", "icin", "var", "yok", "hangi", "hangisi", "kadar", "gore", "sonra",
    "nedir", "nedendir", "neredir", "nelerdir", "neler", "nasildir",
    "kac", "kactir", "kim", "kimdir"]);
  const chatTokens = (s) => chatNorm(s).split(/[^a-z0-9_]+/).filter((w) => w.length > 1 && !CHAT_STOP.has(w));

  // Korpusu bir kez indeksler: soru jetonlari, tf-idf agirliklari, cevap jetonlari.
  let chatIndex = null;
  function chatBuildIndex() {
    if (chatIndex) return chatIndex;
    const docs = [];
    for (const [slug, bundle] of Object.entries(CHAT())) {
      for (const it of bundle.items || []) {
        docs.push({
          slug,
          item: it,
          qTokens: new Set(chatTokens(it.q)),
          aTokens: new Set(chatTokens(it.a)),
        });
      }
    }
    const df = new Map();
    for (const d of docs) {
      for (const t of new Set([...d.qTokens, ...d.aTokens])) df.set(t, (df.get(t) || 0) + 1);
    }
    chatIndex = { docs, df, n: Math.max(1, docs.length) };
    return chatIndex;
  }

  // Korpustaki her kaydi soruya gore puanlar. chatSearch (hazir cevap) ve aiContext (cihaz ici
  // modelin dayanacagi kaynaklar) ayni puani kullanir, yalniz esikleri farklidir.
  function chatScore(q, slug) {
    const idx = chatBuildIndex();
    const query = chatTokens(q);
    if (!query.length) return { floor: 0, scored: [] };
    // Bir jetonun butun korpusta yaygin olmasi zayif kanittir: "ne", "nasil" gibi kelimeler
    // her yerde gecer. Iki kural birlikte calisir:
    //  - taban (floor): en iyi olasi toplam puanin altinda kalan eslesmeler reddedilir.
    //  - kapsam (coverage): sorunun kelimelerinin kacini karsiladigimiz olcer. Korpusta
    //    hic bulunmayan bir kelime (yazim hatasi ya da alakasiz kelime) kapsami dusurur,
    //    boylece alakasiz bir soruya zayif bir karsilik gosterilmez.
    const totalIdf = query.reduce((s, t) => s + Math.log(1 + idx.n / (idx.df.get(t) || 1)), 0);
    const docs = slug ? idx.docs.filter((d) => d.slug === slug) : idx.docs;
    const scored = [];
    for (const d of docs) {
      let score = 0;
      let hitIdf = 0;
      let qIdf = 0;
      for (const t of query) {
        const idf = Math.log(1 + idx.n / (idx.df.get(t) || 1));
        if (d.qTokens.has(t)) { score += 3 * idf; hitIdf += idf; qIdf += idf; }   // soru basliginda gecmesi guclu bir isaret
        else if (d.aTokens.has(t)) { score += 1 * idf; hitIdf += idf; }  // cevap icinde gecmesi zayif bir isaret
      }
      if (score > 0) scored.push({ score, qIdf, cov: hitIdf / totalIdf, doc: d });
    }
    // Esit puanda soru basliginda gecen kayit one cikar: anahtar kelimeyi soruda gecen kayit
    // yalnizca cevabinda gecen kayittan daha ilgili.
    scored.sort((a, b) => (b.score - a.score) || (b.qIdf - a.qIdf));
    return { floor: totalIdf * 0.34, scored };
  }

  function chatSearch(q, limit, slug) {
    const { floor, scored } = chatScore(q, slug);
    return scored.filter((h) => h.score >= floor && h.cov >= 0.4).slice(0, limit || 5);
  }

  // Cevap metnindeki [1] atif isaretlerini kaynak listesine baglayan ust bilgiye cevirir.
  function chatRefHtml(n, s) {
    const href = (s && s.url) || "";
    return href
      ? `<a class="chat-ref" href="${esc(href)}" target="_blank" rel="noopener" title="${esc(s.title || "")}">${n}</a>`
      : `<sup class="chat-ref">${n}</sup>`;
  }
  function chatAnswerHtml(item, sources) {
    const text = String(item.a || "");
    return esc(text).replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (m, nums) => {
      const parts = nums.split(/\s*,\s*/).map(Number).filter((n) => n >= 1 && sources[n - 1]);
      if (!parts.length) return m;
      return "[" + parts.map((n) => chatRefHtml(n, sources[n - 1])).join(", ") + "]";
    });
  }

  function chatResultHtml(hit) {
    const { item, slug } = hit.doc;
    const course = bySlug[slug];
    const sources = item.sources || [];
    const chHref = course ? `#/course/${slug}/chapter/${item.chapter}` : "#/ara";
    const subs = sources.map((s, i) => {
      const href = s.url ? safeHref(s.url) : "";
      return `
      <li><span class="chat-src-n">${i + 1}</span>${href
        ? `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(s.title || s.url)}</a>`
        : `<span>${esc(s.title || "")}</span>`}</li>`;
    }).join("");
    return `<article class="chat-card">
      <h3>${esc(item.q)}</h3>
      <div class="chat-a">${chatAnswerHtml(item, sources)}</div>
      ${subs ? `<details class="chat-srcs"><summary>Kaynaklar (${sources.length})</summary><ol>${subs}</ol></details>` : ""}
      <p class="chat-foot">${course ? `<a href="${chHref}">${esc(course.subject)} · ${item.chapter}. bölüm</a>` : ""}</p>
    </article>`;
  }

  function chatSuggestionsHtml(slug) {
    const bundle = CHAT()[slug];
    const items = bundle ? (bundle.items || [])
      : Object.values(CHAT()).flatMap((b) => b.items || []);
    const picks = [];
    const step = Math.max(1, Math.floor(items.length / 4));
    for (let i = 0; i < items.length && picks.length < 4; i += step) picks.push(items[i]);
    if (!picks.length) return "";
    return `<div class="chat-sug">${picks.map((it) =>
      `<button class="chat-chip" type="button" data-chat-q="${esc(it.q)}">${esc(it.q)}</button>`).join("")}</div>`;
  }

  function viewChat(query) {
    const q = String((query && query.q) || "").trim();
    // Bilinmeyen ?ders= yok sayılır (tüm dersler): uydurma çip ya da yanıltıcı "cevap yok" olmasın.
    const slug = query && bySlug[query.ders] ? query.ders : "";
    const courses = Object.keys(CHAT());
    if (!courses.length) {
      return `<p class="eyebrow">Soru &amp; Cevap</p><h1>Derslerine sor</h1>
        <div class="desk-card empty-state"><h3>Korpus bu cihaza inmedi</h3>
        <p class="muted">${navigator.onLine === false ? "İnternet yok ve soru-cevap korpusu bu cihazda kayıtlı değil." : "Korpus yüklenemedi."} Korpusu bir kez indirdikten sonra internetsiz de soru sorabilirsin.</p>
        <div class="btn-row"><a class="btn" href="#/cevrimdisi">Çevrimdışı sayfası</a><a class="btn ghost" href="#/">Kataloğa dön</a></div></div>`;
    }
    let body = "";
    if (q) {
      const hits = chatSearch(q, 5, slug);
      if (hits.length) {
        body = `<p class="sm-progress-label">${hits.length} eşleşme</p>` + hits.map(chatResultHtml).join("");
      } else {
        body = `<p class="sm-empty">Bu soruya uygun bir cevap yok. Aşağıdaki arama sayfasında tüm derslerde ara.</p>
          <p><a class="btn ghost" href="#/ara?q=${encodeURIComponent(q)}">Aramada aç</a></p>`;
      }
    } else {
      body = `<p class="muted">Sorunu yaz; ders notlarından hazırlanmış cevaplar arasından en uygun olanı göstereyim.</p>`;
    }
    return `<p class="eyebrow">Soru &amp; Cevap</p><h1>Derslerine sor</h1>
      <p class="lead muted">Cevaplar ders notlarının kaynaklarından üretildi. Her cevabın kaynakları ve
      bölüm bağlantısı vardır; site statiktir, cevaplar cihazında saklanır.</p>
      <div class="sm-tools">
        <input class="sm-search" type="search" id="chat-q" placeholder="Örn. Lozan'un ilkeleri, sga_target nedir..."
          aria-label="Sorunu yaz" autocomplete="off" value="${esc(q)}">
      </div>
      ${courses.length ? `<div class="chat-filter">
        <button class="chat-chip${slug ? "" : " on"}" type="button" data-chat-course="">Tüm dersler</button>
        ${courses.map((s) => {
          const c = bySlug[s];
          return `<button class="chat-chip${slug === s ? " on" : ""}" type="button" data-chat-course="${esc(s)}">${esc(c ? c.subject : s)}</button>`;
        }).join("")}</div>` : ""}
      <div id="chat-results">${body}</div>
      ${aiCardHtml(slug)}
      ${q ? "" : chatSuggestionsHtml(slug)}`;
  }

  function bindChat(query) {
    const input = document.getElementById("chat-q");
    const box = document.getElementById("chat-results");
    if (!input || !box) return;
    const slug = query && bySlug[query.ders] ? query.ders : "";
    const paint = () => {
      const q = input.value.trim();
      const hits = q ? chatSearch(q, 5, slug) : [];
      if (!q) {
        box.innerHTML = `<p class="muted">Sorunu yaz; ders notlarından hazırlanmış cevaplar arasından en uygun olanı göstereyim.</p>`;
      } else if (hits.length) {
        box.innerHTML = `<p class="sm-progress-label">${hits.length} eşleşme</p>` + hits.map(chatResultHtml).join("");
      } else {
        box.innerHTML = `<p class="sm-empty">Bu soruya uygun bir cevap yok. Tüm derslerde aramak için
          <a href="#/ara?q=${encodeURIComponent(q)}">arama sayfasını aç</a>.</p>`;
      }
      const next = new URLSearchParams();
      if (q) next.set("q", q);
      if (slug) next.set("ders", slug);
      history.replaceState(null, "", `#/soru${next.toString() ? "?" + next.toString() : ""}`);
    };
    let timer = null;
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(paint, 140);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { clearTimeout(timer); paint(); }
    });
    document.querySelectorAll("[data-chat-course]").forEach((b) => {
      b.onclick = () => {
        const s = b.dataset.chatCourse;
        const next = new URLSearchParams();
        if (input.value.trim()) next.set("q", input.value.trim());
        if (s) next.set("ders", s);
        location.hash = `#/soru${next.toString() ? "?" + next.toString() : ""}`;
        route();
      };
    });
    document.querySelectorAll("[data-chat-q]").forEach((b) => {
      b.onclick = () => {
        input.value = b.dataset.chatQ;
        paint();
        input.focus();
      };
    });
    bindAi(slug, input);
    if (!input.value) input.focus();
  }

  // ---- cihaz içi yapay zekâ cevabı (#/soru, deneme) ---------------------------
  // Site statik kalır: soru hiçbir sunucuya gitmez. Küçük bir dil modeli öğrencinin kendi
  // tarayıcısında WebGPU ile çalışır (WebLLM, vendor/webllm/, yalnız düğmeye basınca import()).
  // Model ağırlıkları ilk kullanımda Hugging Face'ten bir kez iner ve tarayıcının önbelleğinde
  // kalır; sonra internetsiz çalışır. Model yalnız chat.js'ten bulunan kaynak cevaplara dayanır
  // (aiContext) ve her cümlede [n] ile hangisine dayandığını yazar; kaynak yoksa model çağrılmaz.
  // Hangi derslerde açık olduğu university.json "ai.courses" ile seçilir.
  const AI_COURSES = new Set(((U.ai || {}).courses || []).filter((s) => bySlug[s]));
  const AI_MODELS = [
    // İş bilgisayarında (Intel Xe-LPG) denendi: 2B kaynaklı, düzgün Türkçe cevap verdi; 0.8B aynı
    // cümleyi tekrarlayan döngülere girdi. Varsayılan 2B, 0.8B yalnız zayıf cihazlar için.
    { id: "Qwen3.5-2B", label: "Önerilen: Qwen3.5 2B (yaklaşık 1,1 GB)" },
    { id: "Qwen3.5-0.8B", label: "Hafif: Qwen3.5 0.8B (yaklaşık 450 MB, daha zayıf)" },
  ];
  const AI_KEY = CONFIG.storageKey + ".yz";
  const AI_CTX = 3;
  const AI_NONE = "Kaynaklarda bu sorunun cevabı yok.";
  const aiOn = (slug) => !!slug && AI_COURSES.has(slug);
  function aiState() {
    try {
      const s = JSON.parse(localStorage.getItem(AI_KEY) || "{}");
      return { model: AI_MODELS.some((m) => m.id === s.model) ? s.model : AI_MODELS[0].id, ready: s.ready && typeof s.ready === "object" ? s.ready : {} };
    } catch (e) { return { model: AI_MODELS[0].id, ready: {} }; }
  }
  function aiSave(st) { try { localStorage.setItem(AI_KEY, JSON.stringify(st)); } catch (e) { /* özel mod */ } }

  // Modelin dayanacağı kaynaklar: hazır cevaptan gevşek eşik (kapsam %25), en çok AI_CTX kayıt.
  function aiContext(q, slug) {
    return chatScore(q, slug).scored.filter((h) => h.cov >= 0.25).slice(0, AI_CTX).map((h) => h.doc);
  }
  // İstem: numaralı bilgiler + soru. Küçük model "Soru:/Cevap:" biçimini görünce onu kopyalıyordu
  // (iş bilgisayarında denendi), bu yüzden yalnız cevap metinleri verilir, kendi [n] işaretleri atılır
  // ve talimat kullanıcı mesajında, soru en sonda tekrarlanır.
  function aiMessages(q, docs) {
    const qq = String(q).slice(0, 500);
    const facts = docs.map((d, i) => `[${i + 1}] ${String(d.item.a || "").replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, "")}`).join("\n");
    return [
      { role: "system", content: "Sen Türkçe konuşan bir ders asistanısın. Kısa, doğru ve düzgün Türkçe cevap verirsin." },
      { role: "user", content: "Aşağıdaki bilgileri kullanarak soruyu 2-3 cümleyle cevapla. Bilgileri aynen kopyalama, kendi cümlelerinle anlat. "
        + "Her cümlenin sonuna kullandığın bilginin numarasını köşeli parantezle yaz, örneğin [1]. "
        + "Bilgilerde cevap yoksa yalnızca \"" + AI_NONE + "\" yaz.\n\n"
        + "Soru: " + qq + "\n\nBilgiler:\n" + facts + "\n\nSoru: " + qq },
    ];
  }
  // Modelin düşünme bloğu (<think>…</think>, kapanmamışı da) cevaba girmez.
  const aiClean = (t) => String(t || "").replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();
  // Cevap metni kaçışlanır; [n] işaretleri kaynağın bölümüne bağlanır. Aralık dışı numara düz kalır.
  function aiAnswerHtml(text, docs) {
    return esc(aiClean(text)).replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (m, nums) => {
      const parts = nums.split(/\s*,\s*/).map(Number).filter((n) => n >= 1 && docs[n - 1]);
      if (!parts.length) return m;
      return "[" + parts.map((n) => {
        const d = docs[n - 1];
        return `<a class="chat-ref" href="#/course/${esc(d.slug)}/chapter/${esc(d.item.chapter)}" title="${esc(d.item.q)}">${n}</a>`;
      }).join(", ") + "]";
    });
  }
  function aiSourcesHtml(docs) {
    return `<details class="chat-srcs"><summary>Dayandığı cevaplar (${docs.length})</summary><ol>${docs.map((d, i) =>
      `<li><span class="chat-src-n">${i + 1}</span><a href="#/course/${esc(d.slug)}/chapter/${esc(d.item.chapter)}">${esc(d.item.q)}</a> <span class="muted">· ${esc(d.item.chapter)}. bölüm</span></li>`).join("")}</ol></details>`;
  }

  function aiCardHtml(slug) {
    if (!AI_COURSES.size) return "";
    if (!aiOn(slug)) {
      const first = [...AI_COURSES][0];
      return `<p class="muted yz-hint">Deneme: <a href="#/soru?ders=${esc(first)}">${esc(bySlug[first].subject)}</a> dersinde soruyu bu cihazda çalışan bir yapay zekâ da cevaplayabilir.</p>`;
    }
    const st = aiState();
    return `<section class="chat-card yz-card" id="yz-card">
      <h3>Yapay zekâyla cevapla <span class="chip">deneme</span></h3>
      <p class="muted">Küçük bir dil modeli bu cihazda çalışır; sorun hiçbir yere gönderilmez. Model ilk kullanımda
      bir kez indirilir (Wi-Fi önerilir), sonra internetsiz çalışır. Cevabı yalnız bu dersin hazır cevaplarından kurar
      ve dayandığı cevabı numarayla gösterir. Küçük model yanılabilir: önemli bir bilgide numaraya tıklayıp kaynağa bak.</p>
      <div class="btn-row">
        <select id="yz-model" aria-label="Model">${AI_MODELS.map((m) =>
          `<option value="${esc(m.id)}"${m.id === st.model ? " selected" : ""}>${esc(m.label)}${st.ready[m.id] ? " · indirildi" : ""}</option>`).join("")}</select>
        <button class="btn" type="button" id="yz-go">Cevapla</button>
        <button class="btn ghost" type="button" id="yz-stop" hidden>Durdur</button>
        <button class="btn ghost" type="button" id="yz-del"${st.ready[st.model] ? "" : " hidden"}>Modeli sil</button>
      </div>
      <p class="muted yz-status" id="yz-status" aria-live="polite"></p>
      <div class="chat-a" id="yz-out"></div>
    </section>`;
  }

  // Motor bir kez yüklenir; model değişince yeniden yüklenir.
  let aiLib = null, aiEngine = null, aiLoaded = "", aiBusy = false;
  // Motoru ve worker'ını tamamen bırakır. Model değişince reload() eski modeli ekran kartında tutup
  // "device lost" verdi; hata sonrası da motor bozuk kalıyordu ("Object has already been disposed").
  // Bu yüzden her iki durumda motor kapatılır ve sonraki soru yenisini açar.
  async function aiDrop() {
    const eng = aiEngine;
    aiEngine = null; aiLoaded = "";
    if (!eng) return;
    try { await Promise.race([eng.unload(), new Promise((r) => setTimeout(r, 3000))]); } catch (e) { /* zaten ölü */ }
    try { if (eng.__worker) eng.__worker.terminate(); } catch (e) { /* yok */ }
  }
  async function aiImport() {
    if (!aiLib) aiLib = import(`./vendor/webllm/web-llm.js${VERSION ? "?v=" + VERSION : ""}`).catch((e) => { aiLib = null; throw e; });
    return aiLib;
  }
  // Ekran kartı yarı duyarlıklı sayıyı (shader-f16) destekliyorsa daha küçük q4f16 sürümü seçilir.
  async function aiModelId(base) {
    let f16 = false;
    try { const ad = await navigator.gpu.requestAdapter(); f16 = !!(ad && ad.features.has("shader-f16")); } catch (e) { /* yok */ }
    return base + (f16 ? "-q4f16_1-MLC" : "-q4f32_1-MLC");
  }
  // İndirilen kütüphane çevrimdışı da açılsın: sw.js "pu-pack-" önbelleklerine bakar.
  function aiKeepLibOffline() {
    if (!("caches" in window)) return;
    caches.open("pu-pack-yz").then((c) => c.addAll(["vendor/webllm/web-llm.js", "yz-worker.js"]
      .map((f) => new URL(f, location.href).href))).catch(() => null);
  }
  // Motor Web Worker'da çalışır (yz-worker.js): ana iş parçacığında model açılırken ve cevap yazarken
  // sekme dondu. Worker kütüphaneyi yükleyemezse "yz-fail" der ve bekleme hata ile biter.
  async function aiCreateEngine(lib, id, progress) {
    const worker = new Worker(`yz-worker.js${VERSION ? "?v=" + VERSION : ""}`, { type: "module" });
    const failed = new Promise((_, reject) => worker.addEventListener("message", (e) => {
      if (e.data && e.data.kind === "yz-fail") reject(new Error(e.data.content));
    }));
    try {
      const eng = await Promise.race([lib.CreateWebWorkerMLCEngine(worker, id, { initProgressCallback: progress }), failed]);
      eng.__worker = worker;
      return eng;
    } catch (e) { worker.terminate(); throw e; }
  }
  // WebLLM ilerlemeyi yalnız bir parça (~35 MB) bitince artırır; arada süre ve inen MB gösterilir ki
  // "%0" donmuş gibi görünmesin.
  function aiProgressText(r, first, secs) {
    const mb = /(\d+)MB (?:fetched|loaded)/.exec((r && r.text) || "");
    return (first ? "Model indiriliyor (yalnız ilk sefer): " : "Model açılıyor: ")
      + Math.round(((r && r.progress) || 0) * 100) + "%" + (mb ? ` · ${mb[1]} MB` : "") + ` · ${secs} sn`;
  }

  function bindAi(slug, input) {
    const card = document.getElementById("yz-card");
    if (!card || !input) return;
    const go = document.getElementById("yz-go");
    const stop = document.getElementById("yz-stop");
    const del = document.getElementById("yz-del");
    const sel = document.getElementById("yz-model");
    const status = document.getElementById("yz-status");
    const out = document.getElementById("yz-out");
    const say = (t) => { status.textContent = t; };
    if (!navigator.gpu) {
      go.disabled = true;
      say("Bu tarayıcı cihaz içi modeli çalıştıramıyor (WebGPU yok). Android'de güncel Chrome, iPhone'da iOS 26 Safari ya da bilgisayarda güncel Chrome/Edge gerekir.");
      return;
    }
    sel.onchange = () => {
      const st = aiState(); st.model = sel.value; aiSave(st);
      del.hidden = !st.ready[sel.value];
    };
    stop.onclick = () => { if (aiEngine) aiEngine.interruptGenerate(); };
    del.onclick = async () => {
      if (aiBusy) return;
      const base = sel.value;
      try {
        const lib = await aiImport();
        if (aiEngine && aiLoaded.startsWith(base)) await aiDrop();
        for (const suf of ["-q4f16_1-MLC", "-q4f32_1-MLC"]) await lib.deleteModelAllInfoInCache(base + suf);
      } catch (e) { /* önbellek zaten boş */ }
      const st = aiState(); delete st.ready[base]; aiSave(st);
      del.hidden = true;
      sel.querySelector(`option[value="${base}"]`).textContent = AI_MODELS.find((m) => m.id === base).label;
      say("Model bu cihazdan silindi.");
    };
    go.onclick = async () => {
      if (aiBusy) return;
      const q = input.value.trim();
      if (!q) { say("Önce sorunu yaz."); input.focus(); return; }
      const docs = aiContext(q, slug);
      out.innerHTML = "";
      if (!docs.length) { say("Bu derste soruna yakın bir hazır cevap yok; model uydurmasın diye cevaplamıyorum."); return; }
      const base = sel.value;
      const st = aiState();
      if (navigator.onLine === false && !st.ready[base]) { say("İnternet yok ve bu model bu cihaza henüz inmedi. İnternete bağlanınca bir kez indir."); return; }
      aiBusy = true; go.disabled = true; sel.disabled = true;
      try {
        const id = await aiModelId(base);
        if (!aiEngine || aiLoaded !== id) {
          const first = !st.ready[base];
          const t0 = Date.now();
          let last = null;
          const tick = () => say(aiProgressText(last, first, Math.round((Date.now() - t0) / 1000)));
          tick();
          const timer = setInterval(tick, 1000);
          try {
            const lib = await aiImport();
            // Yüzde geri gitmesin: WebLLM bitişte bir an daha küçük bir değer bildirebiliyor.
            const progress = (r) => { if (!last || (r.progress || 0) >= (last.progress || 0)) last = r; tick(); };
            await aiDrop();
            aiEngine = await aiCreateEngine(lib, id, progress);
          } finally { clearInterval(timer); }
          aiLoaded = id;
          st.ready[base] = 1; aiSave(st);
          del.hidden = false;
          sel.querySelector(`option[value="${base}"]`).textContent = AI_MODELS.find((m) => m.id === base).label + " · indirildi";
          aiKeepLibOffline();
        }
        say("Cevap yazılıyor…");
        stop.hidden = false;
        let text = "";
        const stream = await aiEngine.chat.completions.create({
          // repetition_penalty: küçük model aynı cümleyi/kelimeyi döngüyle tekrarlıyordu.
          messages: aiMessages(q, docs), temperature: 0.2, max_tokens: 320, stream: true, repetition_penalty: 1.15,
          extra_body: { enable_thinking: false },
        });
        for await (const chunk of stream) {
          text += (chunk.choices[0] && chunk.choices[0].delta && chunk.choices[0].delta.content) || "";
          out.innerHTML = aiAnswerHtml(text, docs);
        }
        const answered = aiClean(text);
        out.innerHTML = (answered ? aiAnswerHtml(text, docs) : esc(AI_NONE)) + aiSourcesHtml(docs);
        say("Bu cevap bu cihazda üretildi. Numaralar hazır cevaplara gider.");
      } catch (e) {
        say("Model çalıştırılamadı: " + (e && e.message ? e.message : e) + ". Tekrar Cevapla'ya bas; yine olmazsa hafif modeli dene ya da sayfayı yenile.");
        await aiDrop();
      } finally {
        aiBusy = false; go.disabled = false; sel.disabled = false; stop.hidden = true;
      }
    };
  }

  // ---- CourseGraph arama sayfası (#/ara) ------------------------------------
  function searchResultsHtml(q) {
    const hits = cgSearch(q, { limit: 60 });
    if (!q || q.length < 2) {
      return `<p class="muted">En az 2 karakter yazın. Ders, bölüm, kavram, test ve sınav sorularında aranır.</p>`;
    }
    if (!hits.length) return `<p class="sm-empty">Aramanızla eşleşen sonuç yok.</p>`;
    const byType = {};
    for (const h of hits) (byType[h.item.type] = byType[h.item.type] || []).push(h);
    const order = ["course", "chapter", "concept", "comic_strip", "quiz_question", "unit_quiz_question", "past_question", "exam_question", "unit", "unit_quiz", "keyword", "event", "artifact", "past_exam"];
    let out = `<p class="sm-progress-label">${hits.length} sonuç</p>`;
    for (const t of order) {
      const list = byType[t];
      if (!list) continue;
      out += `<section class="cg-section"><h2>${esc(TYPE_LABEL[t] || t)} <span class="sm-count">${list.length}</span></h2><ul class="cg-hits">`;
      for (const h of list) {
        const it = h.item;
        const courseSub = it.course && bySlug[it.course] ? esc(bySlug[it.course].subject) : "";
        const chap = it.chapter ? ` · B${it.chapter}` : "";
        const href = (it.type === "concept" && ansHrefFor(it.course, it.title)) || it.href;
        out += `<li><a href="${esc(href)}"><span class="cg-title">${esc(it.title)}</span><span class="cg-course">${courseSub}${chap}</span></a>${it.snippet ? `<p class="cg-snippet">${esc(it.snippet)}</p>` : ""}${it.answer ? `<p class="cg-snippet">Cevap: ${esc(it.answer)}</p>` : ""}</li>`;
      }
      out += `</ul></section>`;
    }
    return out;
  }

  function viewSearch() {
    const q = new URLSearchParams(location.hash.split("?")[1] || "").get("q") || "";
    return `<p class="eyebrow">CourseGraph</p><h1>Arama</h1>
      <p class="lead muted">Dersler, bölümler, kavramlar, test ve sınav soruları tek indekste.</p>
      <div class="sm-tools">
        <input class="sm-search" type="search" id="cg-q" placeholder="Örn. Lozan, iman, üslup..." aria-label="Ara" autocomplete="off" value="${esc(q)}">
      </div>
      <div id="cg-results">${searchResultsHtml(q)}</div>`;
  }

  function bindSearch() {
    const input = document.getElementById("cg-q");
    const box = document.getElementById("cg-results");
    if (!input || !box) return;
    let timer = null;
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const q = input.value.trim();
        box.innerHTML = searchResultsHtml(q);
        const base = "#/ara";
        history.replaceState(null, "", q ? `${base}?q=${encodeURIComponent(q)}` : base);
      }, 120);
    });
    if (!input.value) input.focus();
  }

  // üst cubuk arama + Ctrl/Cmd+K
  (function bindNavSearch() {
    const form = document.getElementById("nav-search");
    const input = document.getElementById("nav-q");
    if (!form || !input) return;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const q = input.value.trim();
      location.hash = q ? `#/ara?q=${encodeURIComponent(q)}` : "#/ara";
      if (location.hash.startsWith("#/ara")) route();
    });
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.focus();
        input.select();
      }
    });
  })();

  // ---- zoom (popup pencere) --------------------------------------
  function openZoomPopup(src, alt) {
    const w = 1100, h = 900;
    const left = Math.max(0, (screen.width - w) / 2);
    const top = Math.max(0, (screen.height - h) / 2);
    const win = window.open("", "infografik_zoom", `width=${w},height=${h},left=${left},top=${top},scrollbars=yes,resizable=yes`);
    if (!win) return;
    const dl = esc(safeHref(src));
    const safeAlt = esc(alt || "İnfografik");
    // Popup belgesi yalnızca işaretleme taşır: CSP satır içi <script> çalıştırmaz,
    // bu yüzden yakınlaştırma davranışı burada, açan pencerenin bağlamında bağlanır.
    const doc = win.document;
    doc.open();
    doc.write(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${safeAlt}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,-apple-system,sans-serif;background:#1a1f2e;color:#e8ecf4;min-height:100vh}
.bar{position:sticky;top:0;z-index:10;display:flex;align-items:center;gap:8px;padding:10px 16px;background:#232a3b;border-bottom:1px solid #36405a}
.bar .title{flex:1;font-size:13px;font-weight:600;opacity:.85;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button,a.btn{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:8px;border:1px solid #4a5570;background:#2d3548;color:#e8ecf4;font-size:13px;font-weight:600;cursor:pointer;text-decoration:none}
button:hover,a.btn:hover{background:#39435c}
a.btn{background:#2563eb;border-color:#2563eb}
a.btn:hover{background:#1d4ed8}
.wrap{display:flex;justify-content:center;padding:20px;overflow:auto}
img{max-width:none;transform-origin:top center;transition:transform .12s ease;border-radius:4px;box-shadow:0 8px 32px rgba(0,0,0,.5)}
</style></head><body>
<div class="bar">
  <span class="title">${safeAlt}</span>
  <button type="button" id="zout" title="Uzaklaştır">−</button>
  <span id="pct" style="min-width:44px;text-align:center;font-size:13px;font-weight:700">100%</span>
  <button type="button" id="zin" title="Yakınlaştır">+</button>
  <button type="button" id="zreset" title="Sıfırla">1:1</button>
  <a class="btn" href="${dl}" download>İndir</a>
</div>
<div class="wrap"><img id="zimg" src="${dl}" alt="${safeAlt}"></div>
</body></html>`);
    doc.close();
    const img = doc.getElementById("zimg");
    const pct = doc.getElementById("pct");
    let s = 1;
    const apply = () => { img.style.transform = `scale(${s})`; pct.textContent = Math.round(s * 100) + "%"; };
    doc.getElementById("zin").onclick = () => { s = Math.min(6, s * 1.25); apply(); };
    doc.getElementById("zout").onclick = () => { s = Math.max(.2, s / 1.25); apply(); };
    doc.getElementById("zreset").onclick = () => { s = 1; apply(); };
    img.ondblclick = (e) => { e.preventDefault(); s = s > 1 ? 1 : 2; apply(); };
    doc.addEventListener("keydown", (e) => {
      if (e.key === "+" || e.key === "=") { s = Math.min(6, s * 1.25); apply(); }
      else if (e.key === "-" || e.key === "_") { s = Math.max(.2, s / 1.25); apply(); }
      else if (e.key === "0") { s = 1; apply(); }
      else if (e.key === "Escape") win.close();
    });
    doc.getElementById("zin").focus();
  }

  document.addEventListener("click", (e) => {
    const img = e.target.closest("img[data-zoom]");
    if (img) {
      e.preventDefault();
      openZoomPopup(img.getAttribute("data-full") || img.src, img.alt);
      return;
    }
    const more = e.target.closest("[data-more-pages]");
    if (more) {
      const tpl = more.previousElementSibling;
      if (tpl && tpl.tagName === "TEMPLATE") tpl.replaceWith(tpl.content);
      more.remove();
      return;
    }
    const tab = e.target.closest(".inf-tab");
    if (tab) {
      const group = tab.closest(".inf-toggle");
      if (!group) return;
      group.querySelectorAll(".inf-tab").forEach((b) => b.classList.remove("is-active"));
      group.querySelectorAll(".inf-pane").forEach((p) => p.classList.remove("is-active"));
      tab.classList.add("is-active");
      const pane = group.querySelector("#" + CSS.escape(tab.dataset.pane));
      if (pane) pane.classList.add("is-active");
    }
  });

