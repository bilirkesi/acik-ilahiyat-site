  // ---- #/okuma: Osmanlıca okuma parçaları (data/<slug>/okuma.json → okuma.js) ----------------
  // Kitaptaki görsel sayfalardan yazıya geçirilmiş Arap harfli metin + çeviri yazı. Paragrafa dokununca
  // çeviri yazı cihazın Türkçe sesiyle okunur; sözlükte olan kelimeler işaretlidir.
  // ---- çizgi roman (#/course/<slug>/cizgi/<ünite>) ------------------------------
  // Senaryo tembel `cizgi.js` paketinde (window.CIZGI); panel görselleri yazısızdır, konuşma
  // balonları burada HTML olarak basılır: sesli okunur, aranır, düzeltilebilir. Her balon ve
  // kanca kitap sayfasıyla gelir; şerit sonu soruları study.cizgi'de "slug:ünite:şerit:soru" → 1/0; açılan tuzaklar "t:slug:ünite:sıra" → 1.
  const CIZGI = () => window.CIZGI || {};
  function cizgiUnit(c, n) {
    const d = CIZGI()[c.slug];
    const us = (d && d.uniteler) || [];
    return { d, u: us.find((x) => x.unite === n) || (us.length === 1 && !n ? us[0] : null), us };
  }
  // Kancanın "imge = kavram" ilk cümlesi: panel oyununun şıkkı. "=" yoksa panel oyuna girmez.
  function czLabel(k) {
    const t = String(k || "").split(/\.\s|\s(?:SINAVDA|Tuzak)/)[0];
    return / = /.test(t) ? (t.length > 120 ? t.slice(0, 117) + "…" : t) : "";
  }
  // Hatalarım → çizgi roman: sorunun kökü + doğru şıkkı ile panel metni (kanca + balonlar) arasında ortak
  // sözcük başları (4+ harfli sözcüğün ilk 5 harfi), her biri kaç panelde geçtiğinin tersiyle ağırlıklı
  // (hamir, kirpik gibi tek panelde geçen örnek sözcük ağır basar). Eşik 1,5 (ünite bilinmiyorsa 2) ve
  // ikinci adaydan açık fark: emin olunmayan eşleşmede bağlantı gösterilmez.
  const CZ_STOP = new Set(["sözcü", "aşağı", "hangi", "örnek", "olmuş", "bulun", "veril", "cümle", "türkç", "değil", "dilin", "yazıl", "olara", "olduğ", "bunla", "şekli", "ünite", "kitap", "sınav", "şerit", "nuri", "defne", "hoca", "için", "olan", "gibi", "daha", "eski", "sonra", "önce", "burad", "bunu"]);
  const czStems = (t) => new Set((String(t).toLocaleLowerCase("tr").match(/[a-zçğıöşüâîû]{4,}/g) || []).map((w) => w.slice(0, 5)).filter((w) => !CZ_STOP.has(w) && !CZ_STOP.has(w.slice(0, 4))));
  const czIdx = new WeakMap();
  // En iyi eşleşen panel: { href, gorsel, sahne } ya da null. czPanelFor yalnız bağlantıyı verir.
  function czPanelFor(slug, unit, text) {
    const hit = czPanelHit(slug, unit, text);
    return hit ? hit.href : null;
  }
  function czPanelHit(slug, unit, text) {
    const d = CIZGI()[slug];
    if (!d) return null;
    let idx = czIdx.get(d);
    if (!idx) {
      const panels = [], df = new Map();
      for (const u of d.uniteler) for (const s of u.seritler) s.paneller.forEach((p, i) => {
        const st = czStems(p.kanca + " " + p.balon.map((b) => b.metin).join(" "));
        st.forEach((w) => df.set(w, (df.get(w) || 0) + 1));
        panels.push({ unit: u.unite, href: `#/course/${slug}/cizgi/${u.unite}?p=s${s.id}p${i + 1}`, gorsel: p.gorsel, sahne: p.sahne, st });
      });
      czIdx.set(d, (idx = { panels, df }));
    }
    const q = czStems(text);
    const scored = idx.panels.filter((p) => !unit || p.unit === unit).map((p) => {
      let n = 0;
      q.forEach((w) => { if (p.st.has(w)) n += 1 / idx.df.get(w); });
      return [n, p];
    }).sort((a, b) => b[0] - a[0]);
    const [best, second] = [scored[0] || [0], scored[1] || [0]];
    return best[0] >= (unit ? 1.5 : 2) && best[0] >= 1.4 * second[0] ? best[1] : null;
  }
  function czWords(u, col) {
    const o = u.ozet;
    if (!o || typeof o[col] !== "number") return [];
    return o.satirlar.flatMap((r) => String(r[o[col]] || "").split(/[,/;]/)).map((w) => w.trim()).filter((w) => w.length > 2);
  }
  function czHighlighter(u) {
    const a = czWords(u, "a"), b = czWords(u, "b");
    if (!a.length && !b.length) return esc;
    const kind = new Map();
    a.forEach((w) => kind.set(w.toLocaleLowerCase("tr"), "a"));
    b.forEach((w) => kind.set(w.toLocaleLowerCase("tr"), "b"));
    const alt = [...kind.keys()].sort((x, y) => y.length - x.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/i/g, "[iİ]").replace(/ı/g, "[ıI]")).join("|");
    const re = new RegExp(`(?<![\\p{L}'])(${alt})(?![\\p{L}'])`, "giu");
    const tip = { a: u.kural?.a?.etiket || u.ozet.sutunlar[u.ozet.a] || "", b: u.kural?.b?.etiket || u.ozet.sutunlar[u.ozet.b] || "" };
    return (text) => {
      const t = String(text ?? "");
      let out = "", at = 0;
      for (const m of t.matchAll(re)) {
        const k = kind.get(m[1].toLocaleLowerCase("tr"));
        if (!k) continue;
        out += esc(t.slice(at, m.index)) + `<mark class="cz-w${k}" title="${esc(tip[k])}">${esc(m[1])}</mark>`;
        at = m.index + m[1].length;
      }
      return out + esc(t.slice(at));
    };
  }
  function czKuralHtml(u) {
    const k = u.kural;
    if (!k) return "";
    return `<section class="desk-card cz-kural"><h2>Tek Kural</h2><p>${esc(k.metin)}</p>
      <div class="cz-kural-row"><p class="cz-kural-a"><b>${esc(k.a.etiket)}</b><br>${esc(k.a.anlam)}</p><p class="cz-kural-b"><b>${esc(k.b.etiket)}</b><br>${esc(k.b.anlam)}</p></div>
      <p class="muted small">Balon ve kancalarda bu kelimeler aynı renkle işaretli. Kitap s. ${esc(k.sayfa)}</p></section>`;
  }
  function czTuzakHtml(c, u, st) {
    const t = u.tuzaklar;
    if (!t || !t.length) return "";
    const key = (i) => `t:${c.slug}:${u.unite}:${i}`;
    const done = t.filter((x, i) => st[key(i)]).length;
    return `<section class="desk-card cz-tuzak"><h2>Tuzak Defteri</h2>
      <p class="muted small">Defne'nin defterindeki sınav tuzakları. Önce cevabı kendin söyle, sonra aç. Her tuzağın çözüldüğü panel hikâyenin içinde. <span data-cz-tsc>${done}/${t.length} açıldı.</span></p>
      <ol class="cz-tuzak-list">${t.map((x, i) => `<li><details data-cz-t="${esc(key(i))}"${st[key(i)] ? ' class="cz-t-done"' : ""}><summary><b>${esc(x.kelime)}</b>: ${esc(x.soru)}${x.sinav ? ` <span class="cz-tag">Çıkmış: ${esc(x.sinav)}</span>` : ""}</summary>
        <p>${esc(x.cevap)} <a href="#s${x.serit}p${x.panel}" data-cz-jump="s${x.serit}p${x.panel}">Şerit ${x.serit}, panel ${x.panel}</a> <span class="muted small">· kitap s. ${esc(x.sayfa)}</span></p>${czTrapRateHtml(czTrapId(c.slug, u.unite, i))}</details></li>`).join("")}</ol></section>`;
  }
  // Tuzak açıldıktan sonra kendini değerlendirme: Bildim kartı ileri atar, Bilemedim Hatalarım'a ve
  // 10 dakika sonraki tekrara düşürür (soru kartlarıyla aynı FSRS kaydı, recordAnswer).
  function czTrapStatus(id) {
    const card = study.cards[id];
    if (!card || !card.reps) return "";
    if (card.ok === false) return "Hatalarım'da. Tekrarda yeniden gelecek.";
    return `Tekrar destende. Sıradaki tekrar: ${fmtDay(dayKey(card.due))}.`;
  }
  function czTrapRateHtml(id) {
    const card = study.cards[id];
    const ratedToday = card && card.reps && dayKey(card.last) === todayKey();
    return `<p class="cz-t-rate" data-cz-tr="${esc(id)}">${ratedToday ? "" : `<span>Bildin mi?</span> <button type="button" class="btn sm-mini" data-ok="1">Bildim</button> <button type="button" class="btn ghost sm-mini" data-ok="0">Bilemedim</button> `}<span class="muted small" data-cz-trs>${esc(czTrapStatus(id) || "Açtığın tuzak tekrar destene girer.")}</span></p>`;
  }
  function czOzetHtml(u) {
    const o = u.ozet;
    if (!o) return "";
    // Tek bakışta: her satır hafıza yolunda numaralı bir durak; iki renkli şerit kuralın iki yanı.
    // "Kendini Sına" değerleri gizler, şeride dokununca açılır (aktif hatırlama).
    const head = (k) => String(o.sutunlar[o[k]] || "");
    const key = (k) => String(u.kural?.[k]?.etiket || head(k));
    const vals = (v) => {
      const items = String(v ?? "").split(/[;,]/).map((x) => x.trim()).filter(Boolean);
      if (!items.length || (items.length === 1 && items[0] === "\u2014")) return `<p class="cz-oz-none">Bu yanda yok</p>`;
      return `<ul class="cz-oz-chips">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
    };
    const lane = (k, r) => `<button type="button" class="cz-oz-lane cz-oz-${k}" data-cz-lane aria-label="${esc(head(k))}">
        <span class="cz-oz-lbl"><span class="cz-oz-dot" aria-hidden="true"></span>${esc(head(k))}</span>${vals(r[o[k]])}</button>`;
    const extra = o.sutunlar.map((h, j) => j).filter((j) => j > 0 && j !== o.a && j !== o.b);
    const rows = o.satirlar.map((r, i) => `<li class="cz-oz-row">
        <div class="cz-oz-head"><span class="cz-oz-n" aria-hidden="true">${i + 1}</span><h3>${esc(r[0])}</h3></div>
        ${extra.length ? `<dl class="cz-oz-dl">${extra.map((j) => `<div><dt>${esc(o.sutunlar[j])}</dt><dd>${esc(r[j] || "\u2014")}</dd></div>`).join("")}</dl>` : ""}
        <div class="cz-oz-lanes">${lane("a", r)}${lane("b", r)}</div></li>`).join("");
    return `<section class="desk-card cz-ozet" id="cz-ozet">
      <div class="cz-oz-top"><h2>${esc(o.baslik)}</h2><button type="button" class="btn ghost cz-oz-quiz-btn" data-cz-ozq aria-pressed="false">Kendini Sına</button></div>
      <p class="muted small">Her satır hafıza yolunda bir durak. Önce rengi hatırla, sonra içini. <b>Kendini Sına</b> değerleri gizler; şeride dokununca açılır.</p>
      <div class="cz-oz-legend" aria-hidden="true"><span class="cz-oz-key cz-oz-a"><span class="cz-oz-dot"></span>${esc(key("a"))}</span><span class="cz-oz-key cz-oz-b"><span class="cz-oz-dot"></span>${esc(key("b"))}</span></div>
      <ol class="cz-oz-list">${rows}</ol>
      ${o.sayfa ? `<p class="muted small">Kitap s. ${esc(o.sayfa)}</p>` : ""}</section>`;
  }
  // Kural/tuzak/özet etkileşimleri: çizgi roman sayfası ve #/sontur ortak kullanır.
  function czBindStudy(app) {
      app.querySelectorAll("[data-cz-ozq]").forEach((b) => (b.onclick = () => {
        const box = b.closest(".cz-ozet"), on = !box.classList.contains("cz-oz-quiz");
        box.classList.toggle("cz-oz-quiz", on);
        box.querySelectorAll(".cz-oz-open").forEach((x) => x.classList.remove("cz-oz-open"));
        b.setAttribute("aria-pressed", String(on));
        b.textContent = on ? "Hepsini Göster" : "Kendini Sına";
      }));
      app.querySelectorAll("[data-cz-lane]").forEach((l) => (l.onclick = () => {
        if (l.closest(".cz-oz-quiz")) l.classList.toggle("cz-oz-open");
      }));
      app.querySelectorAll("[data-cz-t]").forEach((dt) => dt.addEventListener("toggle", () => {
        if (!dt.open) return;
        const st = study.cizgi || (study.cizgi = {});
        if (!st[dt.dataset.czT]) st[dt.dataset.czT] = 1;
        czTrapCard(dt.dataset.czT, false);
        saveStudy();
        paintStudyBadges();
        dt.classList.add("cz-t-done");
        const box = dt.closest(".cz-tuzak"), sc = box && box.querySelector("[data-cz-tsc]");
        if (sc) sc.textContent = `${box.querySelectorAll(".cz-t-done").length}/${box.querySelectorAll("[data-cz-t]").length} açıldı.`;
      }));
      app.querySelectorAll("[data-cz-tr] [data-ok]").forEach((b) => (b.onclick = () => {
        const row = b.closest("[data-cz-tr]"), id = row.dataset.czTr, ok = b.dataset.ok === "1";
        recordAnswer(id, ok, ok ? 3 : 1, "review");
        row.querySelectorAll("button, span:not([data-cz-trs])").forEach((x) => x.remove());
        row.querySelector("[data-cz-trs]").textContent = czTrapStatus(id);
      }));
  }
  // Şerit dinleme konumu: study.aud["cz:slug:ünite:şerit"] = { at } (kaydın saniyesi) ya da { p } (kayıt
  // yoksa cihaz sesinde panel sırası). Şerit sonuna kadar dinlenince silinir; düğme "Kaldığın yerden" olur.
  const czPosKey = (c, u, s) => `cz:${c.slug}:${u.unite}:${s.id}`;
  // Yedekten gelen değer güvenilmez: sayıya çevrilir, HTML'e yalnız sayı girer.
  const czPos = (c, u, s) => {
    const x = (study.aud || {})[czPosKey(c, u, s)] || {};
    const at = Math.max(0, Math.floor(Number(x.at) || 0)), p = Math.max(0, Math.floor(Number(x.p) || 0));
    return at > 0 ? { at } : p > 0 && p < s.paneller.length ? { p } : null;
  };
  const czSayLabel = (pos) => (!pos ? "Şeridi dinle" : pos.at ? `Kaldığın yerden dinle (${fmtClock(pos.at)})` : `Kaldığın yerden dinle (${pos.p + 1}. panel)`);
  const czBalsHtml = (p, fmt) => `<div class="cz-bals">${p.balon.map((b) => `<p class="cz-bal cz-${/^(defne|kerem)/i.test(b.kim) ? "defne" : "nuri"}"><b>${esc(b.kim)}:</b> ${fmt(b.metin)}</p>`).join("")}</div>`;
  // Hareke oyunu (u.hareke): iki karelik çizgi roman. İlk karede kelime harekesiz durur, okur anlamına bakıp
  // esre ya da üstün seçer; ikinci karede doğru çeşme (mavi/altın su) ve harekeli yazılış açılır. İlk kare hep
  // şeridin ilk panelidir: fâ'il ve mef'ûl panellerindeki suyun rengi cevabı söylerdi. Bir tur her bâbdan bir esreli, bir
  // üstünlü kelimedir; yanlış bilinen kelime turun sonunda yeniden sorulur, puanı ilk cevap verir.
  const czBab = (u, w) => u.seritler.find((s) => s.id === w.serit).baslik.replace(/^[^:]*:\s*|\s*\(.*$/g, "");  // "Birinci Çeşme: İf'âl (…)" → "İf'âl"
  const czHarekeRound = (u) => shuffle([...new Set(u.hareke.map((w) => w.serit))]
    .flatMap((s) => ["a", "b"].map((k) => shuffle(u.hareke.filter((w) => w.serit === s && w.su === k))[0])));
  // Aynı harflerle yazılan öbür kelime (مكرم: mükrim, mükerrem): harekeyi yalnız anlam ayırır.
  const czTwin = (u, w) => u.hareke.find((x) => x.su !== w.su && otaBare(x.ar) === otaBare(w.ar));
  function czHarekeSay(u, w, ok) {
    const twin = czTwin(u, w), harf = [...otaBare(w.ar)].slice(-2)[0], esre = w.su === "a";
    return [
      { kim: "Defne", metin: `${ok ? "Buldum" : "Şimdi gördüm"}: ${w.ar}, ${w.okunus}!` },
      { kim: "Nuri", metin: `${ok ? "Doğru." : "Bu su değil."} “${w.anlam}”: ${esre ? "işi yapan, ism-i fâ'il" : "işin yapıldığı, ism-i mef'ûl"}. İkinci aslî harf ${harf} ${esre ? "esreli" : "üstünlü"} okunur.${/\u0651\u0650/.test(w.ar) ? " Şeddeli harfte esre, burada olduğu gibi şeddenin hemen altına konabilir; üstün sanma." : ""}${w.not ? " " + w.not : ""}` },
      ...(twin ? [{ kim: "Nuri", metin: `Dikkat, aynı harfler ${twin.ar} diye de okunur: ${twin.okunus}, “${twin.anlam}” (${czBab(u, twin)}). İkisini anlam ayırır.` }] : []),
    ];
  }
  function czHarekeHtml(u) {
    if (!u.hareke) return "";
    return `<section class="desk-card cz-game" id="cz-hareke">
        <h2>Hareke Oyunu: Mavi Su mu, Altın Su mu?</h2>
        <p class="muted small">Osmanlıcada kısa ünlü yazılmaz. Nuri Hoca harekesiz bir kelime gösterir; anlamına bakıp suyunu seç. Bilemediğin kelime turun sonunda geri gelir.</p>
        <div data-cz-hk></div>
        <div class="btn-row"><button type="button" class="btn small" data-cz-hk-go>Oyunu başlat</button><span class="muted small" data-cz-hk-score></span></div>
      </section>`;
  }
  function bindCzHareke(u) {
    const box = app.querySelector("[data-cz-hk]"), go = app.querySelector("[data-cz-hk-go]"), sc = app.querySelector("[data-cz-hk-score]");
    if (!box) return;
    const pan = (w, k) => u.seritler.find((s) => s.id === w.serit).paneller[k - 1];
    // Okunuş kelimeden gelir, okunus.json'dan değil: orada bir yazılışın tek okunuşu var.
    const say = "speechSynthesis" in window;
    const word = (w) => `<span class="ota${say ? " say" : ""} cz-hk-w" lang="ota" dir="rtl"${say ? ` data-say="${esc(w.okunus)}" role="button" tabindex="0" title="Dinle: ${esc(w.okunus)}"` : ""}>${esc(w.ar)}</span>`;
    const fig = (p, balon, cap, cls) => `<figure class="cz-panel${cls || ""}">${czBalsHtml({ balon }, txtPlain)}
        <img src="${esc(p.gorsel)}" alt="${esc(p.sahne)}" width="768" height="1029" decoding="async"><figcaption>${cap}</figcaption></figure>`;
    let queue = [], total = 0, first = 0, asked = 0, missed = [];
    const ask = () => {
      const w = queue.shift(), again = asked >= total;
      asked++;
      const score = () => { sc.textContent = again ? "Bilemediğin kelimeler" : `Kelime ${asked}/${total} · ${first} doğru`; };
      score();
      go.hidden = true;
      box.innerHTML = `<div class="cz-hk-row">${fig(pan(w, 1), [{ kim: "Nuri", metin: `${otaBare(w.ar)} yazmışlar, harekesi yok. Anlamı “${w.anlam}”.` }, { kim: "Defne", metin: "Hangi sudan içmiş bu kelime?" }],
          `<span class="ota cz-hk-w" lang="ota" dir="rtl">${esc(otaBare(w.ar))}</span> “${esc(w.anlam)}” <span class="muted small">${esc(czBab(u, w))} bâbı</span>`)}
          <div role="status" class="cz-hk-ans"></div></div>
        <div class="cz-hk-pick" role="group" aria-label="Kelimenin harekesi">${["a", "b"].map((k) => `<button type="button" class="btn ghost cz-hk-${k}" data-cz-su="${k}">${esc(u.kural[k].etiket)}</button>`).join("")}</div>`;
      const btns = [...box.querySelectorAll("[data-cz-su]")];
      btns.forEach((b) => (b.onclick = () => {
        const ok = b.dataset.czSu === w.su, r = pan(w, w.panel), id = `s${w.serit}p${w.panel}`;
        btns.forEach((x) => { x.disabled = true; if (x.dataset.czSu === w.su) x.classList.add("right"); });
        if (!ok) { b.classList.add("wrong"); queue.push(w); }
        if (!again) { if (ok) first++; else missed.push(w); }
        score();
        box.querySelector(".cz-hk-ans").innerHTML = fig(r, czHarekeSay(u, w, ok),
          `${word(w)} <b>${esc(w.okunus)}</b> · ${esc(u.kural[w.su].etiket)} <span class="muted small">Kitap s. ${esc(r.sayfa)} · <a href="#${id}" data-cz-hk-see>panele git</a></span>`, " cz-hk-in");
        box.querySelector("[data-cz-hk-see]").onclick = (e) => { e.preventDefault(); document.getElementById(id).scrollIntoView({ behavior: "smooth", block: "center" }); };
        go.hidden = false;
        go.textContent = queue.length ? "Sonraki kelime" : "Turu bitir";
        go.focus({ preventScroll: true });
        box.querySelector(".cz-hk-ans").scrollIntoView({ block: "nearest" });
      }));
      if (asked > 1) { btns[0].focus({ preventScroll: true }); box.scrollIntoView({ block: "start" }); }
    };
    const finish = () => {
      countGame();
      box.innerHTML = `<p role="status"><b>${first}/${total} kelimeyi ilk seferde bildin.</b></p>${missed.length ? `<p>Suyunu karıştırdıkların:</p><ul class="cz-hk-miss">${missed.map((w) => `<li>${word(w)} <b>${esc(w.okunus)}</b>, ${esc(w.anlam)}: ${esc(u.kural[w.su].etiket)}</li>`).join("")}</ul>` : ""}`;
      sc.textContent = "";
      go.textContent = "Yeni tur";
      total = 0;
    };
    go.onclick = () => {
      if (!total) { queue = czHarekeRound(u); total = queue.length; first = asked = 0; missed = []; }
      if (queue.length) ask(); else finish();
    };
  }
  // Harita durağı = şerit. Durum, şerit sonu sorularındaki ilk cevaplardan: "bad" en az biri yanlış, "ok" hepsi
  // doğru, "part" bir kısmı çözülmüş, "new" hiç açılmamış. İpucu kartı önce "ne vardı?" diye sorar, "Göster" ile
  // panellerin kancalarını, SINAVDA tuzaklarını ve kitap sayfasını açar: hepsi mevcut veriden, yeni içerik yok.
  const CZ_PIN = { ok: "hepsi doğru", bad: "yanlış var", part: "yarım", new: "henüz çözülmedi" };
  const czPinState = (r) => r.some((x) => x === 0) ? "bad" : r.length && r.every((x) => x === 1) ? "ok" : r.some((x) => x === 1) ? "part" : "new";
  const czHookParts = (k) => { const t = String(k || ""), m = t.search(/(?:^|\s)(?:SINAVDA|Tuzak)\b/); return m < 0 ? [t.trim(), ""] : [t.slice(0, m).trim(), t.slice(m).trim()]; };
  function czPinHtml(c, u, s, h, st) {
    const state = czPinState(s.sorular.map((q, qi) => st[`${c.slug}:${u.unite}:${s.id}:${qi}`]));
    return `<button type="button" class="cz-pin cz-pin-${state}" data-cz-pin="${s.id}" aria-expanded="false" aria-controls="cz-pc-${s.id}" style="left:${h.x}%;top:${h.y}%" aria-label="Durak ${s.id}: ${esc(s.baslik)} (${CZ_PIN[state]})"><span>${s.id}</span></button>`;
  }
  function czPinCardHtml(s) {
    const parts = s.paneller.map((p) => czHookParts(p.kanca));
    const traps = [...new Set(parts.map((x) => x[1]).filter(Boolean))];
    return `<div class="cz-pincard" id="cz-pc-${s.id}" data-cz-pc="${s.id}" hidden>
        <p><b>Durak ${s.id}.</b> Bu durakta ne vardı? Önce kendin hatırla.</p>
        <button type="button" class="btn small" data-cz-pc-show>İpucunu göster</button>
        <div class="cz-pc-a" hidden><p class="cz-pc-t">${esc(s.baslik)}</p><ol>${parts.filter((x) => x[0]).map((x) => `<li>${esc(x[0])}</li>`).join("")}</ol>${traps.length ? `<ul class="cz-pc-trap">${traps.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
        <p class="muted small">Kitap s. ${esc(s.sayfalar)} · <a href="#s${s.id}" data-cz-jump="s${s.id}">Şeride git</a></p></div>
      </div>`;
  }
  // Yazdır → "Tek sayfa özet": ünitenin hafıza yolu tek A4'te. Harita (duraklar numaralı ve şerit sonucuna göre
  // renkli), her durakta panellerin kancası (SINAVDA kısmı ayrılır, en çok 120 karakter), kitap sayfası;
  // altta tekrarsız SINAVDA tuzakları. Yeni içerik yok; hepsi cizgi.json'dan. Panel görselleri girmez.
  const CZ_PRINT_DENSE = [3100, 3600, 5000];
  const czShort = (t, n) => (t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : t);
  function printCizgiHtml(t, prefs) {
    const { c, n } = t, { u } = cizgiUnit(c, n);
    if (!u) return "";
    const st = study.cizgi || {}, traps = new Set();
    const state = (s) => czPinState(s.sorular.map((q, qi) => st[`${c.slug}:${u.unite}:${s.id}:${qi}`]));
    const stops = u.seritler.map((s) => {
      const hooks = s.paneller.map((p) => {
        const [h, tr] = czHookParts(p.kanca);
        if (tr) traps.add(tr.replace(/^(?:SINAVDA|Tuzak)\s*:?\s*/i, ""));
        return czShort(h, 120);
      }).filter(Boolean);
      return `<section class="pz-stop"><h3><span class="pz-n pz-${state(s)}">${s.id}</span>${esc(s.baslik)}</h3><ul>${hooks.map((h) => `<li>${esc(h)}</li>`).join("")}</ul><p class="pz-p">Kitap s. ${esc(s.sayfalar)}</p></section>`;
    }).join("");
    const map = prefs.img && u.harita ? `<figure class="pz-map"><div class="pz-map-box"><img src="${esc(u.harita.gorsel)}" alt="Hafıza yolu haritası: ${esc(u.hafizaEvi)}" width="768" height="1029">${u.harita.duraklar.map((h) => { const s = u.seritler.find((x) => x.id === h.serit); return s ? `<span class="pz-n pz-${state(s)}" style="left:${h.x}%;top:${h.y}%">${s.id}</span>` : ""; }).join("")}</div></figure>` : "";
    // Yoğunluk: metin uzadıkça yazı küçülür, tek A4'e sığsın (eşikler 14 ünitenin PDF ölçümünden).
    const chars = u.seritler.reduce((a, s) => a + s.paneller.reduce((b, p) => b + Math.min(120, czHookParts(p.kanca)[0].length), 0), 0) + [...traps].join("").length;
    const dense = chars > CZ_PRINT_DENSE[2] ? " pz-d2 pz-d3" : chars > CZ_PRINT_DENSE[1] ? " pz-d2" : chars > CZ_PRINT_DENSE[0] ? " pz-d1" : "";
    return `<article class="pz${dense}" data-chars="${chars}">
      <header><p class="pb-eyebrow">${esc(c.subject)} · Ünite ${u.unite} · Çizgi roman özeti</p><h1>${esc(u.baslik)}</h1><p class="pz-evi">${esc(czShort(String(u.hafizaEvi || ""), 220))}</p></header>
      <div class="pz-stops">${map}${stops}</div>
      ${traps.size ? `<section class="pz-traps"><h2>Sınav tuzakları</h2><ul>${[...traps].map((x) => `<li>${esc(czShort(x, 160))}</li>`).join("")}</ul></section>` : ""}
      <footer class="pz-foot">Durak rengi şerit sonu sorularındaki ilk cevabın: <i class="pz-ok"></i> hepsi doğru <i class="pz-bad"></i> yanlış var <i class="pz-part"></i> yarım <i class="pz-new"></i> çözülmedi. Kancalar hatırlatıcıdır; bilginin kaynağı ders kitabıdır. ${esc(CONFIG.name)} · ${esc(new Date().toLocaleDateString("tr-TR"))}</footer>
    </article>`;
  }
  // Kitap sayfasından konu anlatımına: sayfayı kapsayan site bölümü (bookCheck.sayfalar), çizgi romanın
  // ünitesini anlatan bölüm önce. Kitap kontrolü olmayan derste (Osmanlıca) bölüm = ünite.
  function czChapterFor(c, unit, sayfa) {
    const pages = pageSet(sayfa), chs = c.chapters.map((ch, i) => ({ n: i + 1, bc: ch.bookCheck || null }));
    const hits = (x) => { if (!x.bc) return false; const pp = pageSet(x.bc.sayfalar); for (const n of pages) if (pp.has(n)) return true; return false; };
    const ofUnit = (x) => x.bc && (x.bc.uniteler || []).includes(unit);
    const best = chs.find((x) => hits(x) && ofUnit(x)) || chs.find(hits) || chs.find(ofUnit) || (!chs.some((x) => x.bc) && chs[unit - 1]);
    return best ? best.n : 0;
  }
  const czPageHtml = (c, unit, sayfa) => {
    const n = czChapterFor(c, unit, sayfa);
    return `Kitap s. ${esc(sayfa)}${n ? ` · <a href="#/course/${c.slug}/chapter/${n}">Konu anlatımı</a>` : ""}`;
  };
  // Panel hata bildirimi: #/talep ünite, şerit, panel ve kitap sayfasıyla dolu açılır; okur sorunu yazar.
  const czReportHref = (c, u, s, p, i) => `#/talep?tur=${encodeURIComponent("Hata bildirimi")}&ders=${encodeURIComponent(c.slug)}&mesaj=${encodeURIComponent(`Çizgi roman, Ünite ${u.unite}, Şerit ${s.id}, panel ${i + 1} (kitap s. ${p.sayfa}). Sorun: `)}`;
  function viewCizgi(c, n) {
    const { d, u, us } = cizgiUnit(c, n);
    const crumbs = `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / `;
    if (!d) {
      const off = navigator.onLine === false;
      return `${crumbs}Çizgi roman</p><h1>Çizgi roman</h1>
        <div class="desk-card empty-state"><h3>Çizgi roman paketi bu cihaza inmedi</h3>
        <p class="muted">${off ? "İnternet yok ve çizgi roman bu cihazda kayıtlı değil." : "Çizgi roman paketi yüklenemedi."} Bir kez çevrimiçi açtıktan sonra çevrimdışı da okunur; görseller için dersin çevrimdışı paketini indir.</p>
        <div class="btn-row"><a class="btn" href="#/cevrimdisi">Çevrimdışı sayfası</a><a class="btn ghost" href="#/course/${c.slug}">Derse dön</a></div></div>`;
    }
    if (!u) {
      return `${crumbs}Çizgi roman</p><p class="eyebrow">${esc(c.subject)}</p><h1>Çizgi roman</h1>
        <ul class="ok-list">${us.map((x) => `<li><a href="#/course/${c.slug}/cizgi/${x.unite}"><b>Ünite ${x.unite}: ${esc(x.baslik)}</b><span>${x.seritler.length} şerit · kitap s. ${esc(x.sayfalar)}</span></a></li>`).join("")}</ul>
        <p><a class="btn ghost" href="#/sontur?ders=${c.slug}">Son Tur: kurallar, tuzaklar ve özetler bir arada</a></p>`;
    }
    const st = study.cizgi || {};
    // İki renkli su: özet tablosunun fâ'il (a) ve mef'ûl (b) sütunlarındaki kelimeler balon ve kancalarda renklenir.
    const hl = czHighlighter(u);
    const strips = u.seritler.map((s) => {
      const pos = czPos(c, u, s);
      const panels = s.paneller.map((p, i) => `<figure class="cz-panel" id="s${s.id}p${i + 1}">
          ${czBalsHtml(p, hl)}
          ${p.klip ? `<div class="cz-klip">` : ""}<img src="${esc(p.gorsel)}" alt="${esc(p.sahne)}" width="768" height="1029" loading="lazy" decoding="async">${p.klip ? `<button type="button" class="btn small" data-cz-klip="${esc(p.klip)}">Canlandır</button></div>` : ""}
          <figcaption><span class="cz-no">${i + 1}</span> <b>Hafıza kancası:</b> ${hl(p.kanca)} <span class="muted small">${czPageHtml(c, u.unite, p.sayfa)}</span> <button type="button" class="cz-from" data-cz-from="${s.id}:${i}" aria-label="Şerit ${s.id}, panel ${i + 1}: buradan dinle">▶ Buradan dinle</button> <a class="cz-report" href="${czReportHref(c, u, s, p, i)}" aria-label="Şerit ${s.id}, panel ${i + 1}: hata bildir">Hata bildir</a>
            ${(p.cikmis || []).map((x) => `<span class="cz-exam"><b>Sınavda çıktı</b> ${esc(x.sinav)}: ${esc(x.konu)} <span class="muted">(kitap s. ${esc(x.sayfa)})</span></span>`).join("")}</figcaption>
        </figure>`).join("");
      const qs = s.sorular.map((q, qi) => {
        const key = `${c.slug}:${u.unite}:${s.id}:${qi}`;
        const done = key in st;
        return `<li class="cz-q" data-cz-q="${esc(key)}" data-cz-a="${q.cevap}">
          <p>${esc(q.soru)}${q.cikmis ? ` <span class="cz-tag">Çıkmış: ${esc(q.cikmis)}</span>` : ""}</p>
          <div class="cz-opts">${q.secenekler.map((o, oi) => `<button type="button" class="btn ghost small${done && oi === q.cevap ? " right" : ""}" data-cz-o="${oi}">${"ABCDE"[oi]}) ${esc(o)}</button>`).join("")}</div>
          <p class="cz-fb muted small"${done ? "" : " hidden"}>Doğru cevap: ${"ABCDE"[q.cevap]}) ${esc(q.secenekler[q.cevap])} · ${czPageHtml(c, u.unite, q.sayfa)}</p>
        </li>`;
      }).join("");
      return `<section class="cz-strip" id="s${s.id}">
        <h2>Şerit ${s.id}: ${esc(s.baslik)}</h2>
        <p class="muted small">${czPageHtml(c, u.unite, s.sayfalar)}${s.not ? ". " + esc(s.not) : ""}</p>
        <div class="btn-row"><button type="button" class="btn ghost small" data-cz-say="${s.id}">${czSayLabel(pos)}</button><button type="button" class="btn ghost small" data-cz-restart="${s.id}"${pos ? "" : " hidden"}>Baştan</button>${s.ses ? `<span class="muted small">İki sesli kayıt, ${Math.max(1, Math.round(s.ses.sure / 60))} dk · ${esc(s.ses.kaynak)}</span>` : ""}</div>
        ${s.ses ? `<div class="cz-seek-row"><input type="range" class="cz-seek" data-cz-seek="${s.id}" min="0" max="${Math.ceil(s.ses.sure)}" step="1" value="${(pos && pos.at) || 0}" aria-label="Şerit ${s.id} kaydında konum: istediğin ana kaydır"><span class="muted small" data-cz-time="${s.id}">${fmtClock((pos && pos.at) || 0)} / ${fmtClock(s.ses.sure)}</span></div>` : ""}
        <div class="cz-panels${study.czHide ? " cz-hide" : ""}">${panels}</div>
        ${s.video ? `<figure class="cz-video"><video controls preload="none" playsinline width="720" height="1280" data-rel="${esc(s.video)}" poster="${esc((s.paneller[0] || {}).gorsel || "")}" src="${esc(s.video)}"><track kind="captions" src="${esc(s.video.replace(/\.mp4$/, ".vtt"))}" srclang="tr" label="Türkçe"></video>
          <div class="cz-tools"><span class="muted small">Hız</span>${[0.75, 1, 1.25, 1.5].map((r) => `<button type="button" class="cz-rate" data-rate="${r}" aria-pressed="${(study.vrate || 1) === r}">${r}×</button>`).join("")}<button type="button" class="cz-sleep" data-sleep="30">30 dk sonra dur</button><button type="button" class="cz-off" data-off="${esc(s.video)}">Çevrimdışına al</button></div>
          <figcaption class="muted small">Şeridin videosu: paneller ve iki sesli anlatım birlikte. <a href="${esc(s.video)}" download>Videoyu indir</a>.</figcaption></figure>` : ""}
        <h3>Şerit sonu soruları</h3><ol class="cz-qs">${qs}</ol>
      </section>`;
    }).join("");
    const solved = u.seritler.reduce((a, s) => a + s.sorular.filter((q, qi) => st[`${c.slug}:${u.unite}:${s.id}:${qi}`] === 1).length, 0);
    const total = u.seritler.reduce((a, s) => a + s.sorular.length, 0);
    return `${crumbs}Çizgi roman: Ünite ${u.unite}</p>
      <p class="eyebrow">${esc(c.subject)} · Ünite ${u.unite}</p><h1>${esc(u.baslik)}</h1>
      <p class="lead muted">${esc(u.hafizaEvi)}</p>
      ${u.harita ? `<figure class="cz-map"><div class="cz-map-box"><img src="${esc(u.harita.gorsel)}" alt="Hafıza yolu haritası: ${esc(u.hafizaEvi)}" width="768" height="1029" decoding="async">
        ${u.harita.duraklar.map((h) => { const s = u.seritler.find((x) => x.id === h.serit); return s ? czPinHtml(c, u, s, h, st) : ""; }).join("")}</div>
        ${u.harita.duraklar.map((h) => { const s = u.seritler.find((x) => x.id === h.serit); return s ? czPinCardHtml(s) : ""; }).join("")}
        <figcaption class="muted small">Hafıza yolu: duraklar ünite sırasıdır. Bir durağa dokun: önce ne olduğunu hatırla, sonra ipucunu aç. <span class="cz-pin-key"><i class="cz-pin-ok"></i> hepsi doğru <i class="cz-pin-bad"></i> yanlış var <i class="cz-pin-part"></i> yarım <i class="cz-pin-new"></i> çözülmedi</span>${u.harita.duraklar.length ? " " + u.harita.duraklar.map((h) => { const s = u.seritler.find((x) => x.id === h.serit); return s ? `<b>${s.id}</b> ${esc(s.baslik.split(":")[0])}` : ""; }).join(" · ") : ""}</figcaption></figure>` : ""}
      ${czKuralHtml(u)}
      ${czTuzakHtml(c, u, st)}
      <p class="muted small">${d.karakterler.filter((k) => u.seritler.some((s) => s.paneller.some((p) => p.balon.some((b) => k.ad.startsWith(b.kim))))).map((k) => `<b>${esc(k.ad)}</b>: ${esc(k.tanim)}`).join(" ")} ${esc(d.not)}</p>
      <nav class="chip-row filter-row" aria-label="Şeritler">${u.seritler.map((s) => `<a class="chip" href="#s${s.id}" data-cz-jump="s${s.id}">Şerit ${s.id}</a>`).join("")}${u.ozet ? `<a class="chip" href="#cz-ozet" data-cz-jump="cz-ozet">Tek Bakışta</a>` : ""}${u.hareke ? `<a class="chip" href="#cz-hareke" data-cz-jump="cz-hareke">Hareke Oyunu</a>` : ""}</nav>
      <p class="muted small" data-cz-score>Şerit sonu soruları: ${solved}/${total} doğru.</p>
      <div class="btn-row"><button type="button" class="btn ghost small" data-cz-hide aria-pressed="${study.czHide ? "true" : "false"}">${study.czHide ? "Balonları göster" : "Balonları gizle"}</button>${u.seritler.some((s) => s.ses) ? `<button type="button" class="btn ghost small" data-cz-all>Üniteyi baştan dinle</button>` : ""}<a class="btn ghost small" href="#/tur?ders=${c.slug}&unite=${u.unite}">Hafıza Evi Turu</a></div>
      <p class="muted small">Balonlar gizliyken önce konuşmayı kendin söyle, sonra balona dokunup kontrol et.</p>
      <section class="desk-card cz-game">
        <h2>Hangi kanca?</h2>
        <p class="muted small">Balonları gizli bir panel gelir; panelin hangi kavramı anlattığını seç. Görsel kancayı hatırlamak, sınavda kavramı hatırlatır.</p>
        <div data-cz-game></div>
        <div class="btn-row"><button type="button" class="btn small" data-cz-game-go>Oyunu başlat</button><span class="muted small" data-cz-game-score></span></div>
      </section>
      ${czHarekeHtml(u)}
      ${strips}
      ${czOzetHtml(u)}
      <p class="muted small">Kaynak: ${esc(d.kaynak)}, s. ${esc(u.sayfalar)}.</p>
      <div class="btn-row"><a class="btn ghost" href="#/course/${c.slug}">Derse dön</a></div>`;
  }
  function bindCizgi(c, n, query) {
    const { u } = cizgiUnit(c, n);
    if (!u) return;
    hydrateCizgiVideos();
    document.querySelectorAll("figure.cz-video").forEach(wireCizgiPlayer);
    // ?p=s3p2 (Hatalarım'dan gelen bağlantı): o panele kaydır ve işaretle. Panel o ünitede yoksa
    // (bayat/paylaşılmış link) şeridin ilk paneline düşülür; şeridin kendisi yoksa sessizce geçilir.
    const pm = query && /^s(\d+)p(\d+)$/.exec(query.p || "");
    if (pm) {
      const pk = document.getElementById(query.p) || document.getElementById(`s${pm[1]}p1`);
      if (pk) { pk.classList.add("cz-now"); setTimeout(() => pk.scrollIntoView({ block: "center" }), 60); }
    }
    // Boş balon modu: balon metni bulanık; dokunulan balon açılır. Tercih study.czHide'da kalır.
    const hideBtn = app.querySelector("[data-cz-hide]");
    if (hideBtn) hideBtn.onclick = () => {
      study.czHide = !study.czHide; saveStudy();
      app.querySelectorAll(".cz-panels").forEach((x) => x.classList.toggle("cz-hide", study.czHide));
      app.querySelectorAll(".cz-bal.cz-open").forEach((x) => x.classList.remove("cz-open"));
      hideBtn.textContent = study.czHide ? "Balonları göster" : "Balonları gizle";
      hideBtn.setAttribute("aria-pressed", study.czHide ? "true" : "false");
    };
    app.querySelectorAll(".cz-bal").forEach((x) => (x.onclick = () => { if (x.closest(".cz-hide")) x.classList.toggle("cz-open"); }));
    // Panel klibi: sessizdir, yalnız dokununca iner ve oynar; bitince asıl resme (kancaya) dönülür.
    app.querySelectorAll("[data-cz-klip]").forEach((b) => (b.onclick = () => {
      let v = b.parentElement.querySelector("video");
      if (!v) {
        v = document.createElement("video");
        v.muted = true; v.playsInline = true; v.src = b.dataset.czKlip;
        v.setAttribute("aria-hidden", "true");
        v.onpause = () => { v.hidden = v.ended; b.textContent = v.ended ? "Yeniden oynat" : "Devam et"; b.hidden = false; };
        v.onerror = () => { v.remove(); b.textContent = "Klip açılamadı, yeniden dene"; b.hidden = false; };
        b.before(v);
      }
      b.hidden = true; v.hidden = false;
      v.play().catch(() => { b.hidden = false; });
    }));
    const allBtn = app.querySelector("[data-cz-all]");
    if (allBtn) allBtn.onclick = () => { const f = app.querySelector("[data-cz-say]"); if (f) czPlay(f, 0); };
    // Panel oyunu: balonsuz panel + aynı ünitenin 4 kancası; puan yalnızca bu sayfada tutulur.
    const pool = u.seritler.flatMap((s) => s.paneller.map((p, i) => ({ s, p, i, l: czLabel(p.kanca) }))).filter((x) => x.l);
    const gBox = app.querySelector("[data-cz-game]"), gGo = app.querySelector("[data-cz-game-go]"), gSc = app.querySelector("[data-cz-game-score]");
    const gTally = [0, 0];
    let gLast = null;
    const gRound = () => {
      const cand = pool.filter((x) => x !== gLast);
      const ans = cand[Math.floor(Math.random() * cand.length)];
      gLast = ans;
      const opts = shuffle([ans, ...shuffle(pool.filter((x) => x.l !== ans.l)).slice(0, 3)]);
      gBox.innerHTML = `<img class="cz-game-img" src="${esc(ans.p.gorsel)}" alt="Balonları gizlenmiş çizgi roman paneli" width="768" height="1029" decoding="async">
        <div class="cz-opts">${opts.map((o, k) => `<button type="button" class="btn ghost small" data-cz-g="${k}">${esc(o.l)}</button>`).join("")}</div>
        <p class="cz-fb muted small" hidden></p>`;
      gGo.hidden = true;
      gBox.querySelectorAll("[data-cz-g]").forEach((b) => (b.onclick = () => {
        if (gBox.dataset.done) return;
        gBox.dataset.done = "1";
        const ok = opts[+b.dataset.czG] === ans;
        gBox.querySelectorAll("[data-cz-g]").forEach((x) => { if (opts[+x.dataset.czG] === ans) x.classList.add("right"); });
        if (!ok) b.classList.add("wrong");
        gTally[0] += ok ? 1 : 0; gTally[1]++;
        gSc.textContent = `${gTally[0]}/${gTally[1]} doğru`;
        const fb = gBox.querySelector(".cz-fb");
        fb.hidden = false;
        fb.innerHTML = `${ok ? "Doğru." : "Bu panel başka kancayı anlatıyor."} Şerit ${ans.s.id}, panel ${ans.i + 1} · kitap s. ${esc(ans.p.sayfa)} · <a href="#s${ans.s.id}p${ans.i + 1}" data-cz-see="s${ans.s.id}p${ans.i + 1}">panele git</a>`;
        fb.querySelector("[data-cz-see]").onclick = (e) => { e.preventDefault(); const t = document.getElementById(e.target.dataset.czSee); if (t) t.scrollIntoView({ behavior: "smooth", block: "center" }); };
        gGo.hidden = false; gGo.textContent = "Sonraki panel";
      }));
      delete gBox.dataset.done;
    };
    if (gGo) { if (pool.length < 4) gGo.closest(".cz-game").hidden = true; else gGo.onclick = gRound; }
    bindCzHareke(u);
    app.querySelectorAll("[data-cz-pin]").forEach((b) => (b.onclick = () => {
      const open = b.getAttribute("aria-expanded") === "true";
      app.querySelectorAll("[data-cz-pin]").forEach((x) => x.setAttribute("aria-expanded", "false"));
      app.querySelectorAll("[data-cz-pc]").forEach((x) => (x.hidden = true));
      if (open) return;
      const card = app.querySelector(`[data-cz-pc="${b.dataset.czPin}"]`);
      b.setAttribute("aria-expanded", "true");
      card.hidden = false;
      card.querySelector(".cz-pc-a").hidden = true;
      card.querySelector("[data-cz-pc-show]").hidden = false;
      card.querySelector("[data-cz-pc-show]").focus({ preventScroll: true });
      card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }));
    app.querySelectorAll("[data-cz-pc-show]").forEach((b) => (b.onclick = () => {
      b.hidden = true;
      const a = b.parentElement.querySelector(".cz-pc-a");
      a.hidden = false;
      a.querySelector("a").focus();
    }));
    app.querySelectorAll("[data-cz-jump]").forEach((a) => (a.onclick = (e) => {
      e.preventDefault();
      const t = document.getElementById(a.dataset.czJump);
      if (t) t.scrollIntoView({ behavior: "smooth", block: "start" });
    }));
    // Şeridi dinle: şeridin hazır kaydı (s.ses, Gemini TTS ile iki sesli MP3) varsa onu çalar ve
    // konuşulan paneli işaretler. Kayıt yoksa ya da açılamazsa (çevrimdışı, ses paketi inmemiş)
    // cihaz sesine döner: mobil tarayıcılar ses listesini geç yükler ve birden çok sözceyi tek
    // seferde kuyruğa alınca çoğu zaman sessiz kalır; bu yüzden balonlar birer birer okunur.
    // Bir şerit bitince 2 sn sonra sıradakine geçer; bekleme sırasında sıradaki düğme "Durdur" olur.
    // Tek bir ses öğesi yeniden kullanılır: iOS Safari dokunuşla açılan öğede sonraki şeritleri de çalar.
    // Konum: durdurulan şerit study.aud'da kalır (czPos); düğmeye yeniden dokununca oradan sürer. Panel
    // altındaki "Buradan dinle" o panelden, kaydırma çubuğu kaydın istenen saniyesinden başlatır; "Baştan"
    // ve "Üniteyi baştan dinle" konumu yok sayar. Otomatik geçilen sonraki şerit de baştan başlar.
    let czTok = 0, czAud = null, czEl = null, czCur = null, czSavedAt = 0;
    const czStrip = (sid) => u.seritler.find((x) => String(x.id) === String(sid));
    const czBtn = (sid) => app.querySelector(`[data-cz-say="${sid}"]`);
    const czShowPos = (s) => {
      const b = czBtn(s.id), pos = czPos(c, u, s);
      if (b && !b.dataset.on) b.textContent = czSayLabel(pos);
      const r = app.querySelector(`[data-cz-restart="${s.id}"]`);
      if (r) r.hidden = !pos;
      const sk = app.querySelector(`[data-cz-seek="${s.id}"]`);
      if (sk && !sk.dataset.drag && !(czCur === s && czAud)) { sk.value = (pos && pos.at) || 0; czShowTime(s, +sk.value); }
    };
    const czShowTime = (s, t) => {
      const el = app.querySelector(`[data-cz-time="${s.id}"]`);
      if (el && s.ses) el.textContent = `${fmtClock(t)} / ${fmtClock(s.ses.sure)}`;
    };
    // Kayıt: sonuna 3 sn kala ya da ilk 3 sn içinde konum tutulmaz (bitti / hiç başlamadı sayılır).
    const czSetPos = (s, v) => {
      const aud = study.aud || (study.aud = {}), key = czPosKey(c, u, s);
      if (v) aud[key] = v; else delete aud[key];
      saveStudy();
    };
    const czSaveAudio = (s, t) => {
      czSavedAt = Date.now();
      const end = s.ses ? s.ses.sure : Infinity;
      czSetPos(s, t >= 3 && t < end - 3 ? { at: Math.floor(t) } : null);
    };
    const czMark = (sid, k) => {
      app.querySelectorAll(".cz-panel.cz-now").forEach((x) => x.classList.remove("cz-now"));
      const el = k >= 0 && document.getElementById(`s${sid}p${k + 1}`);
      if (el) { el.classList.add("cz-now"); el.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
    };
    // Çalan şeridi durdurur ve konumunu yazar (kayıtta saniye; cihaz sesinde panel, parts ile).
    const czHalt = () => {
      if (czAud && czCur) czSaveAudio(czCur, czAud.currentTime || 0);
      if (czAud) { czAud.pause(); czAud = null; }
      const synth = window.speechSynthesis;
      if (synth) synth.cancel();
      czCur = null;
    };
    const czReset = (b) => {
      delete b.dataset.on;
      const s = czStrip(b.dataset.czSay);
      b.textContent = s ? czSayLabel(czPos(c, u, s)) : "Şeridi dinle";
      if (s) czShowPos(s);
      czMark(0, -1);
    };
    const czDone = (b, tok) => {
      const s = czStrip(b.dataset.czSay);
      if (s) czSetPos(s, null);
      czCur = null;
      czReset(b);
      const all = [...app.querySelectorAll("[data-cz-say]")];
      const nb = all[all.indexOf(b) + 1];
      if (!nb) return;
      nb.dataset.on = "1"; nb.textContent = "Durdur";
      const strip = nb.closest(".cz-strip");
      if (strip) strip.scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(() => {
        if (tok !== czTok || !nb.isConnected || !nb.dataset.on) return;
        delete nb.dataset.on;
        czPlay(nb, 0);
      }, 2000);
    };
    // from: undefined → kaldığı yerden; sayı → kaydın o saniyesi; { panel } → o panelin başı.
    const czPlay = async (b, from) => {
      const s = czStrip(b.dataset.czSay);
      if (!s) return;
      const synth = window.speechSynthesis;
      const tok = ++czTok;
      if (lis && lis.playing) lisStop();
      const wasOn = !!b.dataset.on && from === undefined;
      czHalt();
      app.querySelectorAll("[data-cz-say][data-on]").forEach(czReset);
      if (wasOn) return;
      b.dataset.on = "1"; b.textContent = "Durdur";
      czCur = s;
      const r = app.querySelector(`[data-cz-restart="${s.id}"]`);
      if (r) r.hidden = false;
      const pos = from === undefined ? czPos(c, u, s) : null;
      const panelAt = from && typeof from === "object" ? from.panel : -1;
      if (s.ses) {
        // play() tıklamanın içinde, beklemeden çağrılır: iOS Safari başka türlü sesi engeller.
        const a = czEl || (czEl = new Audio());
        a.src = s.ses.dosya;
        const startAt = panelAt >= 0 ? s.ses.paneller[panelAt] || 0 : typeof from === "number" ? from : (pos && pos.at) || 0;
        // Bazı tarayıcılar meta veri gelmeden currentTime'ı kabul etmez: hem şimdi hem yüklenince ayarlanır.
        if (startAt > 0) {
          try { a.currentTime = startAt; } catch (e) { /* meta veri bekleniyor */ }
          a.addEventListener("loadedmetadata", () => { if (czAud === a && Math.abs(a.currentTime - startAt) > 1) a.currentTime = startAt; }, { once: true });
        }
        // Kilit ekranı: şerit adı + ilk panel; önceki/sonraki şerit düğmeleri sıradaki şeridi çalar.
        if ("mediaSession" in navigator) try {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: `Şerit ${s.id}: ${s.baslik}`, artist: c.subject, album: `Çizgi roman · Ünite ${u.unite}`,
            artwork: [{ src: s.paneller[0].gorsel, sizes: "768x1029", type: "image/webp" }],
          });
          const all = [...app.querySelectorAll("[data-cz-say]")], at = all.indexOf(b);
          const jump = (d) => () => { const t = all[at + d]; if (t) czPlay(t, 0); };
          navigator.mediaSession.setActionHandler("nexttrack", at < all.length - 1 ? jump(1) : null);
          navigator.mediaSession.setActionHandler("previoustrack", at > 0 ? jump(-1) : null);
          navigator.mediaSession.setActionHandler("play", () => a.play());
          navigator.mediaSession.setActionHandler("pause", () => { a.pause(); czSaveAudio(s, a.currentTime || 0); });
        } catch (e) { /* eski tarayıcı */ }
        a.playbackRate = study.arate || 1;
        czAud = a;
        let k = -1;
        const sk = app.querySelector(`[data-cz-seek="${s.id}"]`);
        a.ontimeupdate = () => {
          if (!b.isConnected) { czSaveAudio(s, a.currentTime || 0); a.pause(); return; }
          if (czAud !== a) return;
          let j = 0;
          s.ses.paneller.forEach((t, i) => { if (a.currentTime >= t) j = i; });
          if (j !== k) { k = j; czMark(s.id, j); }
          if (sk && !sk.dataset.drag) sk.value = Math.floor(a.currentTime);
          czShowTime(s, a.currentTime);
          // Sekme kapanır ya da telefon sesi keserse konum kaybolmasın: 5 sn'de bir yazılır.
          if (Date.now() - czSavedAt > 5000) czSaveAudio(s, a.currentTime);
        };
        a.onended = () => { if (tok === czTok) { czAud = null; czDone(b, tok); } };
        try {
          await a.play();
          return;
        } catch (e) {
          if (tok !== czTok) return;
          czAud = null;
          showToast("Şerit kaydı açılamadı; cihaz sesiyle okunuyor.");
        }
      }
      if (!synth) { czCur = null; czReset(b); showToast("Bu tarayıcı sesli okumayı desteklemiyor."); return; }
      const vs = await voicesReady(1500);
      if (tok !== czTok) return;
      const v = pickVoice(vs, "tr");
      if (!v) {
        czCur = null; czReset(b);
        showToast("Bu cihazda Türkçe okuma sesi bulunamadı.", "Nasıl eklerim?", () => { location.hash = "#/ses"; });
        return;
      }
      const parts = s.paneller.flatMap((p, k) => p.balon.flatMap((x) => listenChunks(sayText(`${x.kim}: ${x.metin}`.replace(/[[\]]/g, ""))).map((t) => ({ t, k }))));
      // Cihaz sesinde konum panel düzeyindedir: kayıt saniyesi varsa panel zaman çizelgesiyle panele çevrilir.
      let p0 = panelAt >= 0 ? panelAt : pos ? (pos.p || 0) : 0;
      if (panelAt < 0 && s.ses) {
        const t = typeof from === "number" ? from : (pos && pos.at) || 0;
        s.ses.paneller.forEach((x, i) => { if (t >= x) p0 = i; });
      }
      let i = Math.max(0, parts.findIndex((x) => x.k >= p0));
      const next = () => {
        if (tok !== czTok) return;
        if (!b.isConnected) { synth.cancel(); return; }
        if (i >= parts.length) { czDone(b, tok); return; }
        const part = parts[i++];
        czMark(s.id, part.k);
        if (!s.ses) czSetPos(s, part.k > 0 ? { p: part.k } : null);
        const ut = new SpeechSynthesisUtterance(part.t);
        ut.lang = "tr-TR"; ut.rate = study.lrate || 1;
        try { ut.voice = v; } catch (e) { /* yalnız dil ile oku */ }
        ut.onend = next;
        ut.onerror = (e) => {
          if (tok !== czTok) return;
          czCur = null; czReset(b);
          if (e.error && e.error !== "interrupted" && e.error !== "canceled") showToast("Okuma durdu. Tekrar denemek için Şeridi dinle düğmesine dokun.");
        };
        synth.speak(ut);
        if (synth.paused) synth.resume();
      };
      next();
    };
    app.querySelectorAll("[data-cz-say]").forEach((b) => (b.onclick = () => czPlay(b)));
    app.querySelectorAll("[data-cz-restart]").forEach((r) => (r.onclick = () => {
      const b = czBtn(r.dataset.czRestart);
      if (b) czPlay(b, 0);
    }));
    app.querySelectorAll("[data-cz-from]").forEach((x) => (x.onclick = () => {
      const [sid, k] = x.dataset.czFrom.split(":");
      const b = czBtn(sid);
      if (b) czPlay(b, { panel: +k });
    }));
    // Kaydırma çubuğu: çalarken kayıt o ana atlar; dururken bırakılınca o andan çalmaya başlar.
    app.querySelectorAll("[data-cz-seek]").forEach((sk) => {
      const s = czStrip(sk.dataset.czSeek);
      if (!s) return;
      sk.oninput = () => {
        sk.dataset.drag = "1";
        czShowTime(s, +sk.value);
        if (czCur === s && czAud) czAud.currentTime = +sk.value;
      };
      sk.onchange = () => {
        delete sk.dataset.drag;
        if (czCur === s && czAud) { czAud.currentTime = +sk.value; czSaveAudio(s, +sk.value); return; }
        const b = czBtn(s.id);
        if (b) czPlay(b, +sk.value);
      };
    });
    czBindStudy(app);
    app.querySelectorAll("[data-cz-q]").forEach((li) => li.querySelectorAll("[data-cz-o]").forEach((b) => (b.onclick = () => {
      const a = +li.dataset.czA, pick = +b.dataset.czO, ok = pick === a;
      li.querySelectorAll("[data-cz-o]").forEach((x) => { x.classList.remove("right", "wrong"); if (+x.dataset.czO === a) x.classList.add("right"); });
      if (!ok) b.classList.add("wrong");
      li.querySelector(".cz-fb").hidden = false;
      const st = study.cizgi || (study.cizgi = {});
      if (!(li.dataset.czQ in st)) { st[li.dataset.czQ] = ok ? 1 : 0; saveStudy(); }
      // İlk cevap kart olarak da yazılır: yanlışsa Hatalarım'a düşer, doğruysa aralıklı tekrara girer.
      if (!study.cards["z:" + li.dataset.czQ]) { recordAnswer("z:" + li.dataset.czQ, ok, ok ? 3 : 1, "fresh"); saveStudy(); }
      czPaintPin(li.dataset.czQ);
    })));
  }
  // Şerit sorusu cevaplanınca haritadaki durağın rengi ve etiketi yenilenir.
  function czPaintPin(qkey) {
    const base = qkey.slice(0, qkey.lastIndexOf(":")), sid = base.slice(base.lastIndexOf(":") + 1);
    const pin = app.querySelector(`[data-cz-pin="${sid}"]`);
    if (!pin) return;
    const st = study.cizgi || {};
    const state = czPinState([...app.querySelectorAll(`[data-cz-q^="${base}:"]`)].map((li) => st[li.dataset.czQ]));
    pin.className = `cz-pin cz-pin-${state}`;
    pin.setAttribute("aria-label", pin.getAttribute("aria-label").replace(/\([^)]*\)$/, `(${CZ_PIN[state]})`));
  }

  const OKUMA = () => window.OKUMA || {};
  const okCourse = () => COURSES.find((c) => (c.okuma || []).length);
  const okWordKey = (w) => otaBare(otaKey(w.replace(/[،؛؟.,:;!?«»()\[\]﴾﴿"“”…–-]/g, "")));
  // Sözlük kelimesi ↔ metindeki biçimleri: { "<biçim>": "<sözlük anahtarı>" }
  function okBag(slug) {
    const d = OKUMA()[slug];
    const out = new Map();
    for (const [k, forms] of Object.entries((d && d.sozlukBag && d.sozlukBag.kelimeler) || {}))
      for (const f of forms) out.set(okWordKey(f), k);
    return out;
  }
  // Sözlük kelimesinin geçtiği okuma parçaları: [{ m, p, i }]. Sözlük sayfası bunu 227 kelimenin her biri
  // için sorar; her soruda tüm parçaları yeniden bölmek telefonda saniyeler sürüyordu. Dizin parça verisi
  // başına bir kez kurulur (WeakMap: okuma.js yeniden yüklenirse yeni veriyle yeniden kurulur).
  const okUsesIdx = new WeakMap();
  function okUses(slug, key) {
    const d = OKUMA()[slug];
    if (!d) return [];
    let idx = okUsesIdx.get(d);
    if (!idx) {
      idx = new Map();
      const bag = okBag(slug);
      for (const m of d.metinler) m.parcalar.forEach((p, i) => {
        const keys = new Set();
        for (const w of p.ota.split(/\s+/)) { const k = bag.get(okWordKey(w)); if (k !== undefined) keys.add(k); }
        for (const k of keys) { if (!idx.has(k)) idx.set(k, []); idx.get(k).push({ m, p, i }); }
      });
      okUsesIdx.set(d, idx);
    }
    return (idx.get(key) || []).slice();
  }
  // Uzun paragraf tek seferde okunursa bazı tarayıcılar yarıda keser: cümle cümle sıraya koy.
  function okSay(text, onEnd) {
    if (!("speechSynthesis" in window)) return;
    if (lis && lis.playing) lisStop();
    speechSynthesis.cancel();
    const parts = [];
    for (const s of sayText(text).split(/(?<=[.!?:;])\s+/)) {
      if (parts.length && (parts[parts.length - 1] + " " + s).length < 220) parts[parts.length - 1] += " " + s;
      else parts.push(s);
    }
    const v = trVoice();
    parts.forEach((s, i) => {
      const u = new SpeechSynthesisUtterance(s);
      u.lang = "tr-TR"; u.rate = 0.85;
      if (v) u.voice = v;
      if (i === parts.length - 1 && onEnd) { u.onend = onEnd; u.onerror = onEnd; }
      speechSynthesis.speak(u);
    });
  }
  function okOtaHtml(ota, bag) {
    return ota.split(/(\s+)/).map((w) => {
      if (/^\s+$/.test(w) || !w) return w;
      const k = bag.get(okWordKey(w));
      return k ? `<button type="button" class="ok-w" data-ok-w="${esc(k)}">${esc(w)}</button>` : esc(w);
    }).join("");
  }

  function viewOkuma(id, query) {
    const c = okCourse();
    const d = c && OKUMA()[c.slug];
    // Okuma parçaları tembel `okuma.js` paketinde gelir. Paket yüklenemediğinde
    // "Sayfa bulunamadı" yanıltıcı olur: sayfa var, verisi bu cihazda yok.
    if (!d) {
      const off = navigator.onLine === false;
      return `<p class="eyebrow">Osmanlı Türkçesi</p><h1>Okuma parçaları</h1>
        <div class="desk-card empty-state"><h3>Okuma paketi bu cihaza inmedi</h3>
        <p class="muted">${off
          ? "İnternet yok ve okuma parçaları bu cihazda kayıtlı değil."
          : "Okuma paketi yüklenemedi."} Bir kez çevrimiçi açtıktan sonra çevrimdışı da okunur.</p>
        <div class="btn-row"><a class="btn" href="#/cevrimdisi">Çevrimdışı sayfası</a><a class="btn ghost" href="#/">Kataloğa dön</a></div></div>`;
    }
    const crumbs = `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / <a href="#/harfler">Harf atölyesi</a> / ${id ? `<a href="#/okuma">Okuma parçaları</a> / ` : ""}`;
    if (!id) {
      const st = study.okuma || {};
      return `${crumbs}Okuma parçaları</p>
        <p class="eyebrow">${esc(c.subject)}</p><h1>Okuma parçaları</h1>
        <p class="lead muted">${esc(d.kaynakKisa)} kitabındaki örnek metinler (ve telif süresi dolmuş ek metinler), Arap harfli sayfalardan yazıya geçirildi. Her paragrafın Arap harfli hâli ve çeviri yazısı yan yana durur; paragrafa dokununca okunuşu sesli okunur. Altı çizili kelimeler sözlükte var.</p>
        <ul class="ok-list">${d.metinler.map((m) => {
          const seen = (st[m.id] || []).length;
          return `<li><a href="#/okuma/${esc(m.id)}"><b>${esc(m.baslik)}</b><span>${m.unite}. ünite · ${esc(m.yazar)} · ${m.kaynak ? esc(m.kaynakKisa || "ek metin") : `s. ${esc(m.sayfalar)}`}</span>
            <span class="muted">${esc(m.aciklama || "")}</span>
            <span class="ok-meta">${m.parcalar.filter((p) => !p.baslik).length} paragraf${seen ? ` · ${seen} paragraf okundu` : ""} · çeviri yazı: ${m.ceviri === "kitap" ? "kitaptan" : m.kaynak ? "Claude okuması" : "Claude okuması, kitapta yok"}</span></a></li>`;
        }).join("")}</ul>
        <p class="muted small">${esc(d.not || "")} Kaynak: ${esc(d.kaynak)}.</p>`;
    }
    const m = d.metinler.find((x) => x.id === id);
    if (!m) return viewNotFound();
    const bag = okBag(c.slug);
    const hide = query.gizle === "1";
    const read = new Set(((study.okuma || {})[m.id]) || []);
    const words = [...new Set(m.parcalar.flatMap((p) => p.ota.split(/\s+/).map((w) => bag.get(okWordKey(w))).filter(Boolean)))];
    const i0 = d.metinler.indexOf(m);
    const prev = d.metinler[i0 - 1], next = d.metinler[i0 + 1];
    const body = m.parcalar.map((p, i) => p.baslik
      ? `<h2 class="ok-h" id="p${i}"><span class="ota" lang="ota" dir="rtl">${esc(p.ota)}</span> <small>${esc(p.latin)}</small></h2>`
      : `<section class="ok-p${read.has(i) ? " done" : ""}" id="p${i}" data-ok-i="${i}">
          <p class="ok-ota ota" lang="ota" dir="rtl">${okOtaHtml(p.ota, bag)}</p>
          <p class="ok-lat${hide ? " hidden-lat" : ""}" ${hide ? `tabindex="0" title="Okunuşu göster"` : ""}>${esc(p.latin)}</p>
          ${p.not ? `<p class="ok-not muted">${esc(p.not)}</p>` : ""}
          ${(p.belirsiz || []).length ? `<p class="ok-not warn">Emin olunamayan okuma: <span class="ota" lang="ota" dir="rtl">${p.belirsiz.map(esc).join("، ")}</span></p>` : ""}
          <div class="ok-bar"><button type="button" class="btn ghost small" data-ok-say="${i}">Dinle</button><span class="muted">Kaynak: ${esc(m.kaynakKisa || d.kaynakKisa)}${p.s ? ` s. ${esc(p.s)}` : ""}</span></div>
        </section>`).join("");
    return `${crumbs}${esc(m.baslik)}</p>
      <p class="eyebrow">${m.unite}. ünite · ${esc(m.yazar)}</p><h1>${esc(m.baslik)}</h1>
      <p class="muted">${esc(m.aciklama || "")} ${m.kaynak
        ? `Kaynak: ${m.kaynakUrl ? `<a href="${esc(m.kaynakUrl)}" target="_blank" rel="noopener">${esc(m.kaynak)}</a>` : esc(m.kaynak)}`
        : `Kitapta s. ${esc(m.sayfalar)}; çeviri yazı ${m.ceviri === "kitap" ? `kitabın s. ${esc(m.ceviriSayfalar)} sayfalarından` : "Claude'un okuması (kitapta yok, emin olunamayan kelimeler işaretli)"}.`}</p>
      ${m.kaynakNot ? `<p class="muted small">${esc(m.kaynakNot)}</p>` : ""}
      <div class="chip-row filter-row">
        ${chipLink(`#/okuma/${esc(m.id)}`, !hide, "Okunuş açık")}
        ${chipLink(`#/okuma/${esc(m.id)}?gizle=1`, hide, "Önce kendim okuyayım")}
      </div>
      ${hide ? `<p class="muted small">Okunuşlar gizli: Arap harfli metni oku, sonra okunuşa dokunup kontrol et.</p>` : ""}
      ${words.length ? `<details class="ok-words"><summary>Bu metindeki sözlük kelimeleri (${words.length})</summary><p>${words.map((k) => `<button type="button" class="chip ok-w" data-ok-w="${esc(k)}"><span class="ota" lang="ota" dir="rtl">${esc(k)}</span> ${esc((c.sozluk[k] || {}).tr || "")}</button>`).join(" ")}</p><p class="muted small"><a href="#/harfler?mod=sozluk">Sözlüğün tamamı</a></p></details>` : ""}
      <div class="ok-text">${body}</div>
      <div class="btn-row">${prev ? `<a class="btn ghost" href="#/okuma/${esc(prev.id)}">← ${esc(prev.baslik)}</a>` : ""}<a class="btn ghost" href="#/okuma">Tüm parçalar</a>${next ? `<a class="btn" href="#/okuma/${esc(next.id)}">${esc(next.baslik)} →</a>` : ""}</div>`;
  }

  function bindOkuma(id) {
    const c = okCourse();
    const d = c && OKUMA()[c.slug];
    const m = d && d.metinler.find((x) => x.id === id);
    app.querySelectorAll("[data-ok-w]").forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      const k = b.dataset.okW, s = (c.sozluk || {})[k] || {};
      const r = (c.okunus || {})[k] || s.tr || "";
      harfSay(r);
      showToast(`${r}${s.tr && s.tr !== r ? " · " + s.tr : ""}`, "Sözlükte aç", () => { location.hash = "#/harfler?mod=sozluk&k=" + encodeURIComponent(k); });
    }));
    if (!m) return;
    const mark = (i) => {
      const st = study.okuma || (study.okuma = {});
      const arr = st[m.id] || (st[m.id] = []);
      if (!arr.includes(i)) { arr.push(i); saveStudy(); }
    };
    app.querySelectorAll("[data-ok-say]").forEach((b) => (b.onclick = () => {
      const i = +b.dataset.okSay, sec = b.closest(".ok-p");
      app.querySelectorAll(".ok-p.speaking").forEach((x) => x.classList.remove("speaking"));
      sec.classList.add("speaking");
      okSay(m.parcalar[i].latin, () => sec.classList.remove("speaking"));
      mark(i); sec.classList.add("done");
    }));
    app.querySelectorAll(".ok-lat.hidden-lat").forEach((p) => {
      const show = () => { p.classList.remove("hidden-lat"); const i = +p.closest(".ok-p").dataset.okI; mark(i); p.closest(".ok-p").classList.add("done"); };
      p.onclick = show;
      p.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); } };
    });
    const h = location.hash.match(/[?&]p=(\d+)/);
    if (h) { const el = document.getElementById("p" + h[1]); if (el) { el.classList.add("flash"); setTimeout(() => el.scrollIntoView({ block: "center" }), 50); } }
  }

  // ---- #/harfler: Osmanlıca harf atölyesi ------------------------------------------------
  // Harflerin dört yazılışı tarayıcının Arap yazısı şekillendirmesiyle üretilir: harfin önüne/arkasına
  // sıfır genişlikli birleştirici (ZWJ) konunca baş, orta ve son biçimi çizilir; ek dosya gerekmez.
  // Bitişmeyen harfler (ا د ذ ر ز ژ و) solundaki harfe bağlanmaz: baş biçimi tek, orta biçimi son biçimiyle aynıdır.
  // Alıştırma sonuçları: study.harf = { L: { "ب": [n, ok] }, W: [n, ok] }.
  const ZWJ = "‍";
  const HARFLER = [
    ["ا", "elif", "a, e", 1], ["ب", "be", "b", 0], ["پ", "pe", "p", 0], ["ت", "te", "t", 0], ["ث", "se", "s", 0],
    ["ج", "cim", "c", 0], ["چ", "çim", "ç", 0], ["ح", "ha", "h", 0], ["خ", "hı", "h", 0], ["د", "dal", "d", 1],
    ["ذ", "zel", "z", 1], ["ر", "re", "r", 1], ["ز", "ze", "z", 1], ["ژ", "je", "j", 1], ["س", "sin", "s", 0],
    ["ش", "şın", "ş", 0], ["ص", "sad", "s", 0], ["ض", "dad", "d, z", 0], ["ط", "tı", "t", 0], ["ظ", "zı", "z", 0],
    ["ع", "ayın", "ʿ (boğazdan)", 0], ["غ", "gayın", "ğ, g", 0], ["ف", "fe", "f", 0], ["ق", "kaf", "k", 0],
    ["ك", "kef", "k, g, ğ, n", 0], ["ڭ", "sağır kef", "n (nazal)", 0], ["ل", "lam", "l", 0], ["م", "mim", "m", 0],
    ["ن", "nun", "n", 0], ["و", "vav", "v, o, ö, u, ü", 1], ["ه", "he", "h, a, e", 0], ["ی", "ye", "y, ı, i", 0],
  ].map(([ch, name, val, sep]) => ({ ch, name, val, sep: !!sep }));
  // Birbirine benzeyen harfler: tanıma alıştırmasında çeldirici olarak önce bunlar gelir.
  const HARF_GROUPS = ["بپتثنی", "جچحخ", "دذ", "رزژ", "سش", "صض", "طظ", "عغ", "فق", "كڭل", "اله", "مه", "وه"];
  const harfForm = (h, f) => (f === "bas" ? (h.sep ? h.ch : h.ch + ZWJ) : f === "orta" ? (h.sep ? ZWJ + h.ch : ZWJ + h.ch + ZWJ) : f === "son" ? ZWJ + h.ch : h.ch);
  const HARF_FORMS = [["tek", "Tek"], ["son", "Sonda"], ["orta", "Ortada"], ["bas", "Başta"]];
  const harfCourse = () => COURSES.find((c) => c.okunus);
  // Sözlük (data/<slug>/sozluk.json) varsa kelime okuma yalnızca anlamı ve örnek cümlesi yazılmış kelimeleri sorar.
  function harfWords() {
    const c = harfCourse();
    if (!c) return [];
    if (c.sozluk) return Object.entries(c.sozluk).filter(([k]) => c.okunus[k]).map(([k, s]) => ({ w: k, r: c.okunus[k].trim(), s }));
    const seen = new Set();
    return Object.entries(c.okunus).filter(([k, v]) => !/\s/.test(k.trim()) && k.trim().length >= 2 && v && !/[,;]/.test(v) && !/^(medli |hemze)/.test(v))
      .map(([k, v]) => ({ w: k.trim(), r: v.trim() })).filter((x) => !seen.has(x.r) && seen.add(x.r));
  }
  const harfStat = () => study.harf || (study.harf = { L: {}, W: [0, 0] });
  function harfSay(text) {
    if (!("speechSynthesis" in window)) return;
    if (lis && lis.playing) lisStop();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(sayText(text));
    u.lang = "tr-TR"; u.rate = 0.85;
    const v = trVoice();
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }

  function viewHarfler(query) {
    const c = harfCourse();
    if (!c) return viewNotFound();
    const okTab = ["tani", "oku", "iz", "sozluk", "kavramlar"].includes(query.mod)
      && (query.mod !== "sozluk" || c.sozluk) && (query.mod !== "kavramlar" || c.kavramSozluk);
    const tab = okTab ? query.mod : "tablo";
    const st = harfStat();
    const tabs = [["tablo", "Harf tablosu"], ["tani", "Harfi tanı"], ["oku", "Kelime oku"], ["iz", "İz sür"]]
      .concat(c.sozluk ? [["sozluk", "Sözlük"]] : [])
      .concat(c.kavramSozluk ? [["kavramlar", "Kavramlar"]] : [])
      .map(([k, l]) => chipLink(`#/harfler${k === "tablo" ? "" : "?mod=" + k}`, tab === k, l)).join("")
      + (okCourse() ? `<a class="chip" href="#/okuma">Okuma parçaları</a>` : "");
    const head = `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / Harf atölyesi</p>
      <p class="eyebrow">${esc(c.subject)}</p><h1>Harf atölyesi</h1>
      <div class="chip-row filter-row">${tabs}</div>`;
    if (tab === "tablo") {
      const acc = (h) => { const r = st.L[h.ch]; return r && r[0] >= 3 ? Math.round((r[1] / r[0]) * 100) : null; };
      const rows = HARFLER.map((h) => {
        const a = acc(h);
        return `<tr><th scope="row"><button type="button" class="hf-name" data-hf-say="${esc(h.name)}">${esc(h.name)}</button><small>${esc(h.val)}</small>${a !== null ? `<span class="hf-acc${a < 70 ? " low" : ""}">%${a}</span>` : ""}</th>
          ${HARF_FORMS.map(([f]) => `<td><span class="ota hf-g" lang="ota" dir="rtl">${harfForm(h, f)}</span></td>`).join("")}</tr>`;
      }).join("");
      return `${head}<p class="lead muted">Osmanlı Türkçesinde harfler kelimedeki yerine göre biçim değiştirir. Tablo sağdan sola okunur: tek başına, sonda, ortada ve başta. Harf adına dokununca sesli okunur.</p>
        <div class="hf-wrap"><table class="hf-table"><thead><tr><th scope="col">Harf</th>${HARF_FORMS.map(([, l]) => `<th scope="col">${l}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>
        <div class="panel hf-notes"><h3>Bilinmesi gerekenler</h3><ul>
          <li><b>Bitişmeyen harfler:</b> <span class="ota" lang="ota" dir="rtl">ا د ذ ر ز ژ و</span> kendinden sonraki (solundaki) harfe bağlanmaz; bu yüzden kelime ortasında boşluk varmış gibi görünür.</li>
          <li><b>Benzer harfler:</b> birçok harf aynı gövdeyi paylaşır, yalnız noktaları ayırır: <span class="ota" lang="ota" dir="rtl">ب پ ت ث</span>, <span class="ota" lang="ota" dir="rtl">ج چ ح خ</span>, <span class="ota" lang="ota" dir="rtl">س ش</span>. Önce noktaların sayısına ve yerine bak.</li>
          <li><b>Ünlüler:</b> <span class="ota" lang="ota" dir="rtl">ا و ه ی</span> hem ünsüz hem ünlü okunabilir; kısa ünlülerin çoğu yazılmaz.</li>
          <li><b>Lamelif ve hemze:</b> lam ile elif yan yana gelince <span class="ota" lang="ota" dir="rtl">لا</span> biçimini alır; hemze (<span class="ota" lang="ota" dir="rtl">ء</span>) kesme gibi bir duraklama gösterir.</li>
        </ul></div>
        <div class="btn-row"><a class="btn" href="#/harfler?mod=tani">Harfi tanı alıştırması</a><a class="btn ghost" href="#/harfler?mod=oku">Kelime okuma</a></div>`;
    }
    if (tab === "sozluk") {
      const items = harfWords().sort((a, b) => a.r.localeCompare(b.r, "tr"));
      return `${head}<p class="muted">Kelime okuma alıştırmasındaki ${items.length} kelime: okunuşu, bugünkü Türkçe karşılığı ve kısa bir örnek. Arap harfli yazıya dokununca okunuşu sesli okunur. Kaynağı yazılı örnekler Ali Öztürk ve Reyhan Çorak'ın <i>Osmanlı Türkçesi</i> kitabından (İÜ AUZEF) alındı; diğer örnek cümleler alıştırma için yazıldı.</p>
        <label class="field hf-find"><span class="sr-only">Sözlükte ara</span><input type="search" placeholder="Kelime ya da anlam ara" data-hf-find></label>
        <ul class="hf-dict">${items.map((x) => `<li data-hf-key="${esc((x.r + " " + x.s.tr + " " + x.s.anlam).toLocaleLowerCase("tr"))}" data-hf-w="${esc(x.w)}">${harfInfo(x, true)}${okUsesHtml(x.w)}</li>`).join("")}</ul>`;
    }
    if (tab === "kavramlar") {
      const ks = c.kavramSozluk || {};
      const items = (ks.kavramlar || []).slice().sort((a, b) => (a.terim || "").localeCompare(b.terim || "", "tr"));
      const refs = (ks.referanslar || []).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\//, ""))}</a>`).join(" · ");
      return `${head}<p class="muted">Osmanlı Türkçesi I dersindeki ${items.length} kavramın kısa tanımı, kökeni ve etimolojik çözümlemesi. Arama kutusuyla kavram, köken ya da anlam içinde süzebilirsin.</p>
        ${refs ? `<p class="small muted">Referans sözlükler: ${refs}</p>` : ""}
        <label class="field hf-find"><span class="sr-only">Kavram ara</span><input type="search" placeholder="Kavram, köken ya da anlam ara" data-hf-find></label>
        <ul class="hf-dict kavram-dict">${items.map((k) => {
          const hay = [k.terim, k.osmanlica, k.koken, k.etimoloji, k.tanim, k.ornek].filter(Boolean).join(" ").toLocaleLowerCase("tr");
          return `<li data-hf-key="${esc(hay)}">
            <div class="hf-term"><b>${esc(k.terim || "")}</b>${k.osmanlica ? ` <span class="ota" lang="ota" dir="rtl">${esc(k.osmanlica)}</span>` : ""}</div>
            ${k.tanim ? `<p class="hf-def">${esc(k.tanim)}</p>` : ""}
            ${k.koken ? `<p class="small"><b>Köken:</b> ${esc(k.koken)}</p>` : ""}
            ${k.etimoloji ? `<p class="small"><b>Etimoloji:</b> ${esc(k.etimoloji)}</p>` : ""}
            ${k.ornek ? `<p class="small muted"><b>Örnek:</b> ${esc(k.ornek)}</p>` : ""}
            ${k.kaynak ? `<p class="small muted">Kaynak: ${esc(k.kaynak)}</p>` : ""}
          </li>`;
        }).join("")}</ul>`;
    }
    if (tab === "iz") {
      return `${head}<p class="muted">Soluk harfin üzerinden parmağınla ya da fareyle geç. Arap yazısı sağdan sola ve çoğunlukla yukarıdan aşağıya yazılır; noktaları en sona bırak.</p>
        <div class="hf-trace" id="hf-trace">
          <div class="hf-trace-top"><b class="ota" lang="ota" dir="rtl" data-hf-cur></b><span data-hf-curname></span>
            <label class="hf-formsel"><span class="sr-only">Biçim</span><select data-hf-form>${HARF_FORMS.map(([f, l]) => `<option value="${f}">${l}</option>`).join("")}</select></label></div>
          <canvas width="600" height="600" aria-label="İz sürme alanı"></canvas>
          <div class="btn-row"><button class="btn ghost" type="button" data-hf-prev>Önceki</button><button class="btn ghost" type="button" data-hf-clear>Temizle</button><button class="btn" type="button" data-hf-next>Sonraki harf</button></div>
        </div>`;
    }
    const total = tab === "tani" ? Object.values(st.L).reduce((a, r) => [a[0] + r[0], a[1] + r[1]], [0, 0]) : st.W;
    return `${head}<p class="muted">${tab === "tani" ? "Gösterilen harfin adını seç. Harf tek başına ya da kelimedeki baş, orta veya son biçimiyle gelir." : "Arap harfli kelimenin okunuşunu seç. Cevaptan sonra doğru okunuş sesli okunur, kelimenin bugünkü karşılığı ve örnek bir cümle görünür."}
      ${total[0] ? ` Şimdiye kadar ${total[0]} cevap, %${Math.round((total[1] / total[0]) * 100)} doğru.` : ""}</p>
      <div id="hf-quiz" data-mod="${tab}"></div>`;
  }

  // Kelimenin güncel karşılığı ve örnek cümlesi (kelime okuma cevabı ve sözlük sekmesi).
  function harfInfo(x, withWord) {
    const s = x.s;
    return `${withWord ? `<p class="hf-dw"><button type="button" class="ota hf-say" lang="ota" dir="rtl" data-hf-say="${esc(x.r)}">${esc(x.w)}</button> <b>${esc(x.r)}</b></p>` : ""}
      <p class="hf-tr"><span class="muted">Güncel Türkçe:</span> <b>${esc(s.tr)}</b></p>
      <p class="hf-ex"><button type="button" class="ota hf-say" lang="ota" dir="rtl" data-hf-say="${esc(s.okunus)}">${esc(s.ornek)}</button></p>
      <p class="hf-exr"><i>${esc(s.okunus)}</i>${s.anlam && s.anlam !== s.okunus ? ` <span class="muted">· ${esc(s.anlam)}</span>` : ""}</p>${s.kaynak ? `
      <p class="hf-src muted">Kaynak: ${esc(s.kaynak)}</p>` : ""}`;
  }

  // Sözlük kelimesinin okuma parçalarında geçtiği yerler (okuma.js yüklüyse).
  function okUsesHtml(w) {
    const c = okCourse();
    if (!c || !window.OKUMA) return "";
    const uses = okUses(c.slug, w);
    if (!uses.length) return "";
    const seen = new Set();
    // Kitap dışı ek metinlerde sayfa yok: aynı metnin ilk geçtiği yer yeter.
    const links = uses.filter((u) => !seen.has(u.m.id + (u.p.s || "")) && seen.add(u.m.id + (u.p.s || ""))).slice(0, 4)
      .map((u) => `<a href="#/okuma/${esc(u.m.id)}?p=${u.i}">${esc(u.m.baslik)}${u.p.s ? ` s. ${esc(u.p.s)}` : ""}</a>`);
    return `<p class="hf-src muted">Okuma parçalarında: ${links.join(", ")}${uses.length > 4 ? " …" : ""}</p>`;
  }

  function bindHarfler() {
    const want = (parseLoc().query || {}).k;
    if (want) {
      const li = [...app.querySelectorAll(".hf-dict > li")].find((x) => x.dataset.hfW === want);
      // route() bind'den sonra sayfayı başa sarar: kaydırmayı bir sonraki kareye bırak.
      if (li) { li.classList.add("flash"); setTimeout(() => li.scrollIntoView({ block: "center" }), 50); }
    }
    app.querySelectorAll("[data-hf-say]").forEach((b) => (b.onclick = () => harfSay(b.dataset.hfSay)));
    const find = app.querySelector("[data-hf-find]");
    if (find) find.oninput = () => {
      const q = find.value.trim().toLocaleLowerCase("tr");
      app.querySelectorAll(".hf-dict > li").forEach((li) => (li.hidden = !!q && !li.dataset.hfKey.includes(q)));
    };
    const quiz = document.getElementById("hf-quiz");
    if (quiz) runHarfQuiz(quiz);
    const trace = document.getElementById("hf-trace");
    if (trace) runHarfTrace(trace);
  }

  function runHarfQuiz(root) {
    const mod = root.dataset.mod, st = harfStat();
    const words = harfWords();
    const N = 10;
    let i = 0, ok = 0;
    const weight = (h) => { const r = st.L[h.ch]; return r ? 1 + (r[0] - r[1]) * 2 / (1 + r[0]) * 3 : 2; }; // zayıf ve yeni harf daha sık
    const pickLetter = () => {
      const tot = HARFLER.reduce((a, h) => a + weight(h), 0);
      let x = Math.random() * tot;
      return HARFLER.find((h) => (x -= weight(h)) <= 0) || HARFLER[0];
    };
    const letterQ = () => {
      const h = pickLetter();
      const form = HARF_FORMS[Math.floor(Math.random() * HARF_FORMS.length)][0];
      const group = HARF_GROUPS.find((g) => g.includes(h.ch)) || "";
      const near = shuffle(HARFLER.filter((x) => x !== h && group.includes(x.ch)));
      const rest = shuffle(HARFLER.filter((x) => x !== h && !near.includes(x)));
      const opts = shuffle([h].concat(near.slice(0, 2), rest).slice(0, 4));
      return { key: h.ch, show: harfForm(h, form), sub: HARF_FORMS.find(([f]) => f === form)[1] + " biçimi", opts: opts.map((x) => x.name), right: h.name, say: h.name };
    };
    const wordQ = () => {
      const x = words[Math.floor(Math.random() * words.length)];
      const others = shuffle(words.filter((y) => y !== x)).sort((a, b) => Math.abs(a.r.length - x.r.length) - Math.abs(b.r.length - x.r.length)).slice(0, 8);
      const opts = shuffle([x.r].concat(shuffle(others).slice(0, 3).map((y) => y.r)));
      return { show: x.w, sub: "", opts, right: x.r, say: x.r, info: x.s ? harfInfo(x) : "" };
    };
    if (mod === "oku" && words.length < 4) { root.innerHTML = `<p class="muted">Okuma alıştırması için yeterli kelime yok.</p>`; return; }
    const ask = () => {
      if (!document.body.contains(root)) return;
      if (i >= N) return finish();
      const q = mod === "oku" ? wordQ() : letterQ();
      root.innerHTML = `<div class="hud session-hud"><div class="hud-item"><span class="hud-k">Soru</span><span class="hud-v">${i + 1}/${N}</span></div>
          <div class="hud-item"><span class="hud-k">Doğru</span><span class="hud-v">${ok}</span></div>
          <div class="hud-bar" aria-hidden="true"><i style="width:${(i / N) * 100}%"></i></div></div>
        <div class="hf-card"><p class="hf-big ota" lang="ota" dir="rtl">${q.show}</p>${q.sub ? `<p class="muted small">${q.sub}</p>` : ""}
          <div class="hf-opts">${q.opts.map((o) => `<button class="btn ghost hf-opt" type="button" data-o="${esc(o)}">${esc(o)}</button>`).join("")}</div>
          <p class="hf-fb" role="status"></p><div class="btn-row" hidden data-hf-next-row><button class="btn" type="button" data-hf-go>${i + 1 < N ? "Sonraki" : "Sonucu gör"}</button></div></div>`;
      root.querySelectorAll(".hf-opt").forEach((b) => (b.onclick = () => {
        const good = b.dataset.o === q.right;
        root.querySelectorAll(".hf-opt").forEach((x) => { x.disabled = true; if (x.dataset.o === q.right) x.classList.add("correct"); });
        if (!good) b.classList.add("wrong");
        if (good) ok++;
        if (mod === "oku") { st.W[0]++; if (good) st.W[1]++; }
        else { const r = st.L[q.key] || (st.L[q.key] = [0, 0]); r[0]++; if (good) r[1]++; }
        saveStudy();
        const fb = root.querySelector(".hf-fb");
        fb.innerHTML = (good ? "<b>Doğru.</b>" : `<b>Doğrusu:</b> ${esc(q.right)}`) + (q.info ? `<div class="hf-info">${q.info}</div>` : "");
        fb.querySelectorAll("[data-hf-say]").forEach((x) => (x.onclick = () => harfSay(x.dataset.hfSay)));
        harfSay(q.say);
        root.querySelector("[data-hf-next-row]").hidden = false;
        const go = root.querySelector("[data-hf-go]");
        go.onclick = () => { i++; ask(); };
        go.focus();
      }));
    };
    const finish = () => {
      const key = dayKey(Date.now()), wasActive = isActive(key);
      const day = dayRec(key);
      day.game = (day.game || 0) + 1;
      saveStudy();
      afterActivity(wasActive, key);
      root.innerHTML = `<div class="desk-card empty-state"><h3>${ok}/${N} doğru</h3>
        <p class="muted">${ok >= 9 ? "Çok iyi. Bir sonraki adımda kelime okumayı dene." : ok >= 6 ? "İyi gidiyor. Zorlandığın harfler bir sonraki turda daha sık gelecek." : "Tabloya bir göz atıp yeniden dene; zorlandığın harfler daha sık gelecek."}</p>
        <div class="btn-row"><button class="btn" type="button" data-hf-again>Yeni tur</button><a class="btn ghost" href="#/harfler">Harf tablosu</a></div></div>`;
      root.querySelector("[data-hf-again]").onclick = () => { i = 0; ok = 0; ask(); };
    };
    ask();
  }

  function runHarfTrace(root) {
    const cv = root.querySelector("canvas"), ctx = cv.getContext("2d");
    const sel = root.querySelector("[data-hf-form]");
    let idx = 0, drawing = false, last = null;
    const css = getComputedStyle(document.documentElement);
    const paint = () => {
      const h = HARFLER[idx], g = harfForm(h, sel.value);
      root.querySelector("[data-hf-cur]").textContent = g;
      root.querySelector("[data-hf-curname]").textContent = `${h.name} · ${h.val}`;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = css.getPropertyValue("--line-strong").trim() || "#bbb";
      ctx.globalAlpha = 0.45;
      ctx.font = '360px "Noto Naskh Arabic", serif';
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.direction = "rtl";
      ctx.fillText(g, cv.width / 2, cv.height / 2 + 20);
      ctx.globalAlpha = 1;
    };
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
    cv.addEventListener("pointerdown", (e) => { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); });
    cv.addEventListener("pointermove", (e) => {
      if (!drawing) return;
      const p = pos(e);
      ctx.strokeStyle = css.getPropertyValue("--navy").trim() || "#1b2a4a";
      ctx.lineWidth = 18; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
      last = p;
    });
    const end = () => { drawing = false; };
    cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
    root.querySelector("[data-hf-clear]").onclick = paint;
    root.querySelector("[data-hf-next]").onclick = () => { idx = (idx + 1) % HARFLER.length; paint(); harfSay(HARFLER[idx].name); };
    root.querySelector("[data-hf-prev]").onclick = () => { idx = (idx + HARFLER.length - 1) % HARFLER.length; paint(); harfSay(HARFLER[idx].name); };
    sel.onchange = paint;
    (document.fonts && document.fonts.load ? document.fonts.load('40px "Noto Naskh Arabic"', "ب") : Promise.resolve()).then(paint, paint);
  }


  // ---- #/sontur: sınav sabahı 20 dakikalık son tur ------------------------------------
  // Çizgi roman ünitelerinin tek kuralı, tuzak defteri ve "Kendini Sına" özeti tek sayfada, ardından
  // açık hatalar. Yeni konu yok. Tuzak anahtarları çizgi roman sayfasıyla aynı (t:slug:ünite:sıra),
  // böylece burada açılan tuzak orada da açılmış görünür.
  const SONTUR_MIN = 20;
  function sonturUnits(slug) {
    const out = [];
    for (const c of COURSES) {
      if (slug && c.slug !== slug) continue;
      const d = CIZGI()[c.slug];
      for (const u of (d && d.uniteler) || []) if (u.kural || (u.tuzaklar || []).length || u.ozet) out.push({ c, u });
    }
    return out;
  }
  function viewSonTur(query) {
    const plan = activePlan();
    const slug = bySlug[query.ders] ? query.ders : "";
    const all = sonturUnits("");
    // Ders seçilince ünite de seçilebilir (?unite=N); ünite yoksa dersin bütün çizgi roman üniteleri.
    const courseUnits = slug ? sonturUnits(slug) : [];
    const unite = courseUnits.some((x) => x.u.unite === +query.unite) ? +query.unite : 0;
    const units = unite ? courseUnits.filter((x) => x.u.unite === unite) : sonturUnits(slug);
    const bank = reviewBank();
    const mist = openMistakes().filter(([id]) => bank.has(id) && (!slug || courseOfId(id) === slug) && (!unite || bank.get(id).unit === unite)).length;
    const st = study.cizgi || {};
    const head = `<p class="crumbs"><a href="#/calisma">Çalışma masan</a> / Son Tur</p>
      <p class="eyebrow">Sınav sabahı</p><h1>Son Tur</h1>
      <p class="lead muted">${plan ? `${esc(plan.exam.name)} \u00b7 ${plan.days <= 0 ? "sınav bugün" : `${plan.days} gün kaldı`}. ` : ""}Yeni konu yok: her ünitenin tek kuralı, sınav tuzakları, tek bakışta özet ve açık hataların. Bir ders yaklaşık 10-15 dakika sürer; sınav sabahı o günün dersini seç.</p>`;
    if (!all.length) {
      return `${head}<div class="desk-card empty-state"><h3>Çizgi roman paketi bu cihaza inmedi</h3>
        <p class="muted">Son Tur, çizgi roman ünitelerinin kural, tuzak ve özetlerinden kurulur. Bir kez çevrimiçi açınca çevrimdışı da çalışır.</p>
        <div class="btn-row"><a class="btn" href="#/son72">Son 72 saat</a><a class="btn ghost" href="#/hatalar">Hatalarım</a></div></div>`;
    }
    const counts = {};
    all.forEach(({ c }) => (counts[c.slug] = (counts[c.slug] || 0) + 1));
    const chips = courseFilterHtml("sontur", slug, counts) + (courseUnits.length > 1 ? `<div class="chip-row filter-row" aria-label="Ünite seç">
      ${chipLink(`#/sontur?ders=${slug}`, !unite, `Tüm Üniteler · ${courseUnits.length}`)}
      ${courseUnits.map((x) => chipLink(`#/sontur?ders=${slug}&unite=${x.u.unite}`, unite === x.u.unite, `Ünite ${x.u.unite} · ${esc(x.u.baslik.split(":")[0])}`)).join("")}
    </div>` : "");
    const name = ({ c, u }) => `${esc(c.subject)} \u00b7 Ünite ${u.unite}`;
    const link = ({ c, u }, p) => `#/course/${c.slug}/cizgi/${u.unite}${p ? `?p=${p}` : ""}`;
    const rules = units.filter((x) => x.u.kural);
    const traps = units.flatMap((x) => (x.u.tuzaklar || []).map((t, i) => ({ x, t, i, key: `t:${x.c.slug}:${x.u.unite}:${i}` })));
    const sums = units.filter((x) => x.u.ozet);
    const done = traps.filter((r) => st[r.key]).length;
    // Süre tahmini: kural 1 dk, tuzak yarım dk, özet satırı çeyrek dk, hata 1 dk (en çok 5 hata).
    const mins = Math.round(rules.length + traps.length * 0.5 + sums.reduce((n, x) => n + x.u.ozet.satirlar.length * 0.25, 0) + Math.min(mist, 5));
    const step = (n, t, d) => `<div class="st-step"><span class="son72-n" aria-hidden="true">${n}</span><div><h2>${t}</h2><p class="muted small">${d}</p></div></div>`;
    const ruleHtml = rules.map((x) => czKuralHtml(x.u).replace("<h2>Tek Kural</h2>", `<h3><a href="${link(x)}">${name(x)}</a></h3>`)).join("");
    const trapHtml = traps.length ? `<section class="desk-card cz-tuzak st-traps">
      <p class="muted small">Önce cevabı kendin söyle, sonra aç. <span data-cz-tsc>${done}/${traps.length} açıldı.</span></p>
      <ol class="cz-tuzak-list">${traps.map(({ x, t, i, key }) => `<li><details data-cz-t="${esc(key)}"${st[key] ? ' class="cz-t-done"' : ""}><summary><b>${esc(t.kelime)}</b>: ${esc(t.soru)} <span class="cz-tag">${name(x)}</span>${t.sinav ? ` <span class="cz-tag">Çıkmış: ${esc(t.sinav)}</span>` : ""}</summary>
        <p>${esc(t.cevap)} <a href="${link(x, `s${t.serit}p${t.panel}`)}">Şerit ${t.serit}, panel ${t.panel}</a> <span class="muted small">\u00b7 kitap s. ${esc(t.sayfa)}</span></p>${czTrapRateHtml(czTrapId(x.c.slug, x.u.unite, i))}</details></li>`).join("")}</ol></section>` : "";
    // Özet doğrudan "Kendini Sına" kipinde açılır; şeride dokununca değer görünür.
    const sumHtml = sums.map((x) => czOzetHtml(x.u)
      .replace(' id="cz-ozet"', "")
      .replace('class="desk-card cz-ozet"', 'class="desk-card cz-ozet cz-oz-quiz"')
      .replace('aria-pressed="false">Kendini Sına', 'aria-pressed="true">Hepsini Göster')
      .replace(/<h2>([^<]*)<\/h2>/, `<h3><a href="${link(x)}">${name(x)}</a>: $1</h3>`)).join("");
    return `${head}${chips}
      <div class="st-bar desk-card"><p><b>${units.length}</b> ünite \u00b7 <b>${traps.length}</b> tuzak \u00b7 <b>${mist}</b> açık hata \u00b7 yaklaşık <b>${mins}</b> dk</p>
        <button type="button" class="btn" data-st-timer aria-live="polite">${SONTUR_MIN} dakikayı başlat</button></div>
      ${rules.length ? step(1, "Tek Kurallar", "Her ünitenin iki renkli kuralı. Rengi ve nesneyi hatırla.") + `<div class="st-rules">${ruleHtml}</div>` : ""}
      ${traps.length ? step(2, "Tuzak Defteri", "Çıkmış sınavların tuzakları. Açtığın tuzak tekrar destene girer; bilemediğin Hatalarım'a düşer.") + trapHtml : ""}
      ${sums.length ? step(3, "Tek Bakışta", "Değerler gizli. Önce hatırla, sonra şeride dokun.") + sumHtml : ""}
      ${step(4, "Açık Hatalar", mist ? `${mist} soru hâlâ yanlış. Son olarak onları kapat.` : "Açık hatan yok.")}
      <div class="btn-row">${mist ? `<a class="btn" href="#/hatalar${slug ? `?ders=${esc(slug)}${unite ? `&unite=${unite}` : ""}` : ""}">Hatalarımı çöz</a>` : ""}<a class="btn ghost" href="#/son72">Son 72 saat</a></div>`;
  }
  let sonturTick = null;
  function bindSonTur() {
    czBindStudy(app);
    const b = app.querySelector("[data-st-timer]");
    if (!b) return;
    clearInterval(sonturTick);
    let end = 0;
    const paint = () => {
      if (!b.isConnected) { clearInterval(sonturTick); return; }
      const left = Math.max(0, end - Date.now()), m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
      b.textContent = left ? `Kalan ${m}:${String(s).padStart(2, "0")} \u00b7 durdur` : "Süre doldu. Başarılar!";
      if (!left) { clearInterval(sonturTick); end = 0; }
    };
    b.onclick = () => {
      if (end) { clearInterval(sonturTick); end = 0; b.textContent = `${SONTUR_MIN} dakikayı başlat`; return; }
      end = Date.now() + SONTUR_MIN * 60000;
      paint();
      sonturTick = setInterval(paint, 1000);
    };
  }

  // ---- ders vitrini: Osmanlıca ders sayfasının başındaki tanıtım paneli --------------------------
  // Harf atölyesi olan (c.okunus) derslerde ders sayfası bu panelle açılır: kapak, hızlı düğmeler,
  // "Bu derste neler var" sayıları ve sitenin Osmanlıca bölümlerine giden kartlar. Sayılar yalnız
  // data.js'ten gelir (c.sayilar build.py content_counts()); tembel paket yüklenmez. Site ücretsizdir:
  // fiyat, sepet ya da ödeme öğesi yoktur.
  function osmVitrinHtml(c) {
    if (!c.okunus) return "";
    const n = c.sayilar || {};
    const cz = c.cizgi || [];
    const czStrips = cz.reduce((t, u) => t + (u.seritler || 0), 0);
    const audio = c.audio ? Object.keys(c.audio).map(Number).sort((a, b) => a - b) : [];
    const words = c.sozluk ? Object.keys(c.sozluk).length : 0;
    const okuma = (c.okuma || []).length;
    const code = String(c.course || "").split(" - ")[0].trim();
    const exam = nextPreset();
    const days = exam ? daysUntil(exam.date) : -1;
    const tag = exam ? (exam.scope === "final" ? "Final hazırlığı" : "Vize hazırlığı") : "Ders paketi";
    const when = exam ? `${esc(exam.name)} · ${fmtDate(exam.date)}${days > 0 ? ` · <b>${days} gün kaldı</b>` : days === 0 ? " · <b>bugün</b>" : ""}` : "";
    const base = `#/course/${c.slug}`;
    const exams = osmVitrinExams(n.kitapciklar);
    const stats = [
      ["Ünite", c.chapters.length, "ders notu ve özet", `${base}/chapter/1`],
      exams.length ? ["Çıkmış sınav", exams.length, `${n.cikmis} kitapçık · ${n.cikmisSoru} farklı soru`, `${base}/exams`] : null,
      n.uniteSoru ? ["Ünite sorusu", n.uniteSoru, "ünite sonu testleri", `${base}/unit-quiz`] : null,
      czStrips ? ["Çizgi roman", czStrips, `şerit · ${cz.length} ünite`, `${base}/cizgi/${cz[0].unite}`] : null,
      okuma ? ["Okuma parçası", okuma, "Arap harfli ve çeviriyazılı", "#/okuma"] : null,
      audio.length ? ["Sesli ders", audio.length, "ünite anlatımı", `${base}/chapter/${audio[0]}`] : null,
    ].filter(Boolean);
    const cards = [
      { t: "Ünite notları ve özetleri", h: `${base}/chapter/1`, d: `${c.chapters.length} ünitenin çalışma notu ve kitap özetinden hazırlanmış ünite infografiği.` },
      { t: "Harf atölyesi", h: "#/harfler", d: "Harflerin başta, ortada, sonda yazılışı; harfi tanı, kelime oku, parmağınla iz sür." },
      n.cikmisSoru ? { t: "Çıkmış sorular", h: `${base}/exams`, d: `${exams.length || n.cikmis} sınavın ${n.cikmis} kitapçığı, ${n.cikmisSoru} farklı soru; ünitesine göre etiketli, çözüm rehberi ve çeviriyazısıyla.` } : null,
      n.uniteSoru ? { t: "Ünite soruları", h: `${base}/unit-quiz`, d: `Her ünitenin sonunda kendini dene: toplam ${n.uniteSoru} soru.` } : null,
      cz.length ? { t: "Çizgi roman", h: `${base}/cizgi/${cz[0].unite}`, d: `${cz.length} ünite, ${czStrips} şerit: şeritler sesli dinlenir, sorular ve sınav tuzaklarıyla biter.` } : null,
      okuma ? { t: "Okuma parçaları", h: "#/okuma", d: `${okuma} metin; Arap harfli hâli ile çeviriyazısı yan yana, dokununca sesli okunur.` } : null,
      words ? { t: "Kelime sözlüğü", h: "#/harfler?mod=sozluk", d: `${words} kelime, güncel karşılığı ve örnek cümlesiyle.` } : null,
      n.cikmisSoru ? { t: "Deneme sınavı", h: "#/deneme", d: "Sınav düzeninde süreli deneme; puanın not hesaplayıcıya yazılır." } : null,
    ].filter(Boolean);
    return `<section class="osm-vitrin" aria-labelledby="osm-v-title">
      <div class="osm-v-head">
        <div class="osm-v-cover" aria-hidden="true">
          <span class="osm-v-tag">${tag}</span>
          <span class="osm-v-script ota" lang="ota" dir="rtl">لسان عثمانی</span>
          <span class="osm-v-read">lisân-ı Osmânî</span>
          <span class="osm-v-name">${esc(c.subject)}</span>
        </div>
        <div class="osm-v-main">
          <p class="eyebrow">Ücretsiz ders paketi</p>
          <h1 id="osm-v-title">${esc(c.subject)}</h1>
          <p class="muted osm-v-sub">${esc(c.school || "")}${c.school ? " · " : ""}İlahiyat Önlisans${code ? ` · ${esc(code)}` : ""}</p>
          ${when ? `<p class="osm-v-exam">${when}</p>` : ""}
          <div class="osm-v-btns">
            <a class="btn" href="${base}/chapter/1">Derse başla</a>
            ${cz.length ? `<a class="btn ghost" href="${base}/cizgi/${cz[0].unite}">Örnek çizgi romanı incele</a>` : ""}
            <a class="btn ghost" href="#/harfler">Harf atölyesi</a>
          </div>
          <ul class="osm-v-ticks">
            <li>Tamamen ücretsiz, üyelik yok</li>
            <li>Telefonda ve bilgisayarda açılır</li>
            <li>İndirip internetsiz çalışabilirsin</li>
          </ul>
        </div>
      </div>
      <div class="osm-v-links">
        <a class="btn ghost" href="#/soru?ders=${c.slug}">Derse soru sor</a>
        <a class="btn ghost" href="#/talep">Hata bildir, öneri yaz</a>
      </div>
      <h2 class="osm-v-h">Bu derste neler var</h2>
      <dl class="osm-v-stats">${stats.map(([k, v, s, h]) => `<div><dt>${k}</dt><dd><a href="${h}"><b>${v}</b><span>${s}</span></a></dd></div>`).join("")}</dl>
      <div class="osm-v-cards">${cards.map((x) => `<article class="osm-v-card"><h3><a class="card-link" href="${x.h}">${x.t}</a></h3><p>${x.d}</p></article>`).join("")}</div>
      <h2 class="osm-v-h">Alfabe şekil özeti</h2>
      <figure class="osm-v-fig">
        <img src="assets/osmanlica-1/alfabe-sekiller-unite-1.webp" alt="Osmanlı Türkçesi alfabesi: harflerin 4 konum şekli, bitişmeyen 7 harf, lam-elif, harekeler, tenvin, şedde, cezm, med ve Türkçeye özgü harfler özet görseli" loading="lazy" width="1400" height="788" />
        <figcaption class="muted">Ünite 1 alfabe ve yazım özeti (kaynak: AÖF Osmanlı Türkçesi I ders kitabı). <a href="assets/osmanlica-1/alfabe-sekiller-unite-1.webp" target="_blank" rel="noopener">Görseli büyüt</a></figcaption>
      </figure>
      ${exams.length ? `<h2 class="osm-v-h">Çıkmış sınavlar</h2>
      <p class="muted osm-v-note">${exams.length} sınav, ${n.cikmis} kitapçık, ${n.cikmisSoru} farklı soru. Aynı sınavın kitapçıkları aynı soruları farklı sırayla sorar, bu yüzden her sınavın soruları bir kez sayılır. Kitapçığa dokununca sorular bu sitede açılır.</p>
      <ul class="osm-v-exams">${exams.map((e) => `<li><span>${esc(e.ad)} <small class="muted">${Math.max(...e.kit.map((k) => k.soru || 0))} soru</small></span><span class="osm-v-kit">${e.kit.map((k) => `<a class="btn ghost" href="${base}/past/${encodeURIComponent(k.id)}" aria-label="${esc(e.ad)} ${esc(k.group || "tek")} kitapçığı, ${k.soru} soru">${esc(k.group || "Aç")}</a>`).join("")}</span></li>`).join("")}</ul>` : ""}
    </section>`;
  }

  // Kitapçıkları sınavlarına toplar (kimliğin son "-<grup>" eki atılır), en yeni sınav başta, kitapçıklar A-D sırasında.
  function osmVitrinExams(list) {
    const map = new Map();
    for (const k of Array.isArray(list) ? list : []) {
      if (!k || !k.id) continue;
      const key = k.group ? String(k.id).replace(/-[a-z]$/i, "") : String(k.id);
      if (!map.has(key)) map.set(key, { key, year: k.year || "", ad: `${k.year ? k.year + " " : ""}${pastSessionName({ exam_id: k.id, term: k.term })}`, kit: [] });
      map.get(key).kit.push(k);
    }
    const out = [...map.values()];
    out.forEach((e) => e.kit.sort((a, b) => String(a.group).localeCompare(String(b.group))));
    return out.sort((a, b) => String(b.year).localeCompare(String(a.year)) || a.key.localeCompare(b.key));
  }
