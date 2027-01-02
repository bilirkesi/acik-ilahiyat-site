  // ---- görünümler ------------------------------------------------------------
  function viewCatalog() {
    const sources = COURSES.reduce((n, c) => n + c.sourceCount, 0);
    const allLectures = COURSES.every((c) => c.kind !== "sources");
    const chapters = COURSES.reduce((n, c) => n + c.chapters.length, 0);
    const total = CONFIG.totalCourses;
    const cards = COURSES.map((c, i) => {
      const s = courseStatus(c.slug);
      return `<a class="card" href="#/course/${c.slug}">
        <span class="code">${esc(code(i))} · ${esc(c.subject)}</span>
        <h3>${esc(c.course)}</h3>
        ${byline(c) ? `<span class="by">${esc(byline(c))}</span>` : ""}
        <span class="meta"><span>${c.sourceCount} ${noun(c, c.sourceCount)} · ${c.chapters.length} bölüm</span><span class="badge ${s.cls}">${s.label}</span></span>
      </a>`;
    }).join("");
    const pending = Math.max(0, total - COURSES.length);
    const ghost = Array.from({ length: pending }, () => `<div class="card pending"><span class="code">Hazırlanıyor</span><h3>Ders yakında</h3><span class="by">Defter hazırlanıyor</span></div>`).join("");
    const headline = CONFIG.headline ? esc(CONFIG.headline) : `${total} ders.<br>Tek bir çalışma masası.`;
    const finish = total === 1 ? "Onu geç" : `Hepsini (${total} dersi) tamamla`;
    return `<section class="hero">
        <div>
          <p class="eyebrow">Ders kataloğu</p>
          <h1>${headline}</h1>
          <p class="lead">${HAS_NOTEBOOK ? "Buradaki her ders kendi NotebookLM defterinde yaşar. " : "Her ders kendi kaynaklarından derlenmiş notlarla gelir. "}Ders planını oku. Her bölümü çalış.${HAS_QUIZ ? " Sınavı geç." : ""} ${finish} ve Tamamlama Belgesi'ni kazan.</p>
          <div class="stats">
            <div class="stat"><b>${COURSES.length}</b><span>Açık ders</span></div>
            <div class="stat"><b>${sources}</b><span>${allLectures ? "Ders" : "Kaynak"}</span></div>
            <div class="stat"><b>${chapters}</b><span>Bölüm</span></div>
            <div class="stat"><b>${passedCount()}</b><span>Geçilen</span></div>
          </div>
        </div>
        <div class="crest-lg">${crest()}</div>
      </section>
      ${chatCtaHtml()}
      <div class="catalog">${cards}${ghost}</div>`;
  }

  // Katalogdaki "soru sor" cagrisi: korpus varsa gosterilir. Sayi build aninda data.js'e yazilir,
  // boylece katalog 1 MB'lik chat.js paketini yuklemek zorunda kalmaz.
  function chatCtaHtml() {
    const s = window.CHAT_SUMMARY || null;
    if (!s || !s.questions) return "";
    return `<section class="chat-cta">
      <div>
        <p class="eyebrow">Soru &amp; Cevap</p>
        <h2>Derslerine sor</h2>
        <p class="muted">Notların kaynaklarından üretilmiş ${s.questions} soru-cevap. Sorunu yaz, en uygun cevabı
        kaynaklarıyla birlikte gösterelim.</p>
      </div>
      <div class="btn-row"><a class="btn" href="#/soru">Soru sor</a></div>
    </section>`;
  }

  function courseLead(c) {
    const parts = [];
    if (c.professor && c.school) parts.push(`Ders ${esc(c.professor)} tarafından ${esc(c.school)} bünyesinde verilmektedir.`);
    else if (byline(c)) parts.push(`${esc(byline(c))} kaynağından derlenmiştir.`);
    if (c.kind !== "sources" && isYouTube(c.playlist)) parts.push("Her ders YouTube'da ücretsizdir.");
    parts.push(`Bu sayfa ${c.sourceCount} ${nounForm(c, "acc", c.sourceCount)} ${c.chapters.length} bölüme düzenler; çalışma notları${(c.quiz || []).length ? " ve bir final sınavı" : ""} içerir.`);
    return parts.join(" ");
  }

  function viewCourse(c) {
    const s = courseStatus(c.slug);
    const vids = courseVideos(c);
    const chapters = c.chapters.map((ch, i) => `<li>
        <div class="ch-text">
          <h3><a href="#/course/${c.slug}/chapter/${i + 1}">${esc(ch.title)}</a></h3>
          <p class="count">${ch.lectures.length} ${noun(c, ch.lectures.length)}</p>
          <p>${esc(ch.summary)}</p>
          <ul class="objectives">${ch.objectives.map((o) => `<li>${esc(o)}</li>`).join("")}</ul>
          ${ch.image ? `<figure class="plate">${imgTag(ch.image, ch.title + " infografiği", " data-zoom")}<figcaption><b>Şekil ${i + 1}.</b> ${esc(ch.title)}.${ch.lectures.length ? ` Bu bölümün ${ch.lectures.length} ${nounForm(c, "abl", ch.lectures.length)} ${c.notebook ? "NotebookLM ile üretildi" : "kullanıldı"}.` : ""}</figcaption></figure>` : ""}
          ${aofFiguresHtml(ch, i + 1, "plate")}
          ${bookUnitFiguresHtml(c, i + 1, "plate")}
        </div>
      </li>`).join("");
    const credit = c.playlist
      ? `<p class="muted" style="font-size:.82rem;margin:.9rem 0 0">${c.kind === "sources" ? "Kaynaklar" : "Dersler"}: <a href="${esc(c.playlist)}" target="_blank" rel="noopener">özgün kaynak</a>.${byline(c) ? ` Tüm hakları ${esc(byline(c))}ye aittir.` : " Tüm hakları özgün sahiplerine aittir."}</p>`
      : `<p class="muted" style="font-size:.82rem;margin:.9rem 0 0">Bu ${nounForm(c, "plGen", 2)} tüm hakları özgün sahiplerine aittir.</p>`;
    // Osmanlıca vitrini sayfanın başlığını (h1) taşır; altındaki ders planı başlığı h2 olur.
    const vitrin = osmVitrinHtml(c);
    const hTag = vitrin ? "h2" : "h1";
    return `<p class="crumbs"><a href="#/">Katalog</a> / ${esc(c.subject)}</p>
      ${vitrin}
      <section class="course-head">
        <div>
          <p class="eyebrow">${esc(c.subject)} · Ders planı</p>
          <${hTag}>${esc(c.course)}</${hTag}>
          <p class="lead muted">${courseLead(c)}</p>
          ${c.note ? `<p class="muted"><em>${esc(c.note)}</em></p>` : ""}
        </div>
        <aside class="panel">
          <dl>
            ${c.professor ? `<dt>Öğretim üyesi</dt><dd>${esc(c.professor)}</dd>` : ""}
            ${c.school ? `<dt>Özgün ders</dt><dd>${esc(c.school)}</dd>` : ""}
            <dt>${cap(noun(c, 2))}</dt><dd>${c.sourceCount}</dd>
            ${(c.quiz || []).length ? `<dt>Sınav</dt><dd>${c.quiz.length} soru</dd>` : ""}
            <dt>Durum</dt><dd><span class="badge ${s.cls}">${s.label}</span></dd>
          </dl>
          <div class="btn-row">
            ${vitrin ? "" : notebookButton(c)}
            ${vids.length ? `<a class="btn ghost" href="#/course/${c.slug}/videolar">Ders videoları (${vids.length})</a>` : ""}
            ${c.audio ? `<a class="btn ghost" href="#/course/${c.slug}/chapter/${Object.keys(c.audio).map(Number).sort((a, b) => a - b)[0]}">Sesli dersler (${Object.keys(c.audio).length})</a>` : ""}
            <a class="btn ghost" href="#/ozet">Ders özeti</a>
            ${(c.quiz || []).length ? `<a class="btn ghost" href="#/course/${c.slug}/quiz">Final (oyun)</a>` : ""}
            <a class="btn ghost" href="#/course/${c.slug}/exams">Çıkmış / sınavlar</a>
            <a class="btn ghost" href="#/oyunlar?ders=${c.slug}">Bulmaca ve oyunlar</a>
            ${c.okunus ? `<a class="btn ghost" href="#/harfler">Harf atölyesi</a>` : ""}
            ${c.kavramSozluk ? `<a class="btn ghost" href="#/harfler?mod=kavramlar">Kavramlar sözlüğü (${(c.kavramSozluk.kavramlar || []).length})</a>` : ""}
            ${(c.okuma || []).length ? `<a class="btn ghost" href="#/okuma">Okuma parçaları (${c.okuma.length})</a>` : ""}
            ${(c.cizgi || []).map((u) => `<a class="btn ghost" href="#/course/${c.slug}/cizgi/${u.unite}">Çizgi roman: Ünite ${u.unite}</a>`).join("")}
            <a class="btn ghost" href="#/course/${c.slug}/sozluk">Sözlük destesi${glossDeck(c.slug).length ? ` (${glossDeck(c.slug).length})` : ""}</a>
            ${c.app ? `<a class="btn ghost" href="${esc(c.app)}" download>Çalışma uygulaması</a>` : ""}
          </div>
          ${credit}
        </aside>
      </section>
      ${offlineCourseCardHtml(c)}
      <h2>Bölümler</h2>
      <ol class="syllabus">${chapters}</ol>
      ${bookUnitsExtraHtml(c)}`;
  }

  // Ders kitabı ünite özetlerinden üretilen infografikler (AÖF'ün yayınlamadığı dersler için).
  function bookUnitFigure(c, u, cls) {
    const alts = u.alts || [];
    // Hap Bilgi: ünitenin hafıza yolunu tek sayfada toplayan infografik (data/<slug>/hap_bilgi.json).
    const altFig = (a) => `<figure class="${cls} aof-figure">${imgTag(a.image, `Ünite ${u.unit} ${a.label}: ${a.title}`, " data-zoom")}<figcaption><b>${esc(a.label)} · Ünite ${u.unit}${a.title ? `: ${esc(a.title)}` : ""}.</b> ${esc(a.note)}</figcaption></figure>`;
    if (!u.image) return alts.map(altFig).join("");
    const main = `<figure class="${cls} aof-figure">${imgTag(u.image, `${u.title} ünite infografiği`, " data-zoom")}<figcaption><b>Ünite ${u.unit} özeti.</b> ${esc(u.title)}. AÖF ders kitabının ünite özetinden bu site için hazırlandı; resmî AÖF infografiği değildir.</figcaption></figure>`;
    if (!alts.length) return main;
    // Kitap özeti varsayılan sekme kalır; Hap Bilgi yanında seçilir.
    const uid = `bu-${u.unit}-${Math.random().toString(36).slice(2, 7)}`;
    const tabs = [`<button type="button" class="inf-tab is-active" data-pane="${uid}-0">Kitap özeti</button>`];
    const panes = [`<div class="inf-pane is-active" id="${uid}-0">${main}</div>`];
    alts.forEach((a, i) => {
      tabs.push(`<button type="button" class="inf-tab" data-pane="${uid}-${i + 1}">${esc(a.label)}</button>`);
      panes.push(`<div class="inf-pane" id="${uid}-${i + 1}">${altFig(a)}</div>`);
    });
    return `<div class="inf-toggle" data-uid="${uid}"><div class="inf-tabs">${tabs.join("")}</div>${panes.join("")}</div>`;
  }

  function bookUnitFiguresHtml(c, n, cls) {
    return (c.bookUnits || []).filter((u) => u.chapter === n).map((u) => bookUnitFigure(c, u, cls)).join("");
  }

  function bookUnitsExtraHtml(c) {
    const rest = (c.bookUnits || []).filter((u) => !u.chapter);
    if (!rest.length) return "";
    return `<h2>Diğer üniteler</h2>
      <p class="muted">Ders kitabında olup bölümlerde henüz işlenmeyen ünitelerin özet infografikleri.</p>
      ${rest.map((u) => bookUnitFigure(c, u, "plate")).join("")}`;
  }

  function aofFiguresHtml(ch, n, cls) {
    const raw = ch.aofInfographic;
    const nlmRaw = ch.nlmInfographic;
    if (!raw && !nlmRaw) return "";
    const aofList = raw ? (Array.isArray(raw) ? raw : [raw]) : [];
    const nlmList = nlmRaw ? (Array.isArray(nlmRaw) ? nlmRaw : [nlmRaw]) : [];
    if (!aofList.length && !nlmList.length) return "";
    const uid = `inf-${n}-${Math.random().toString(36).slice(2, 7)}`;
    const tabs = [];
    const panes = [];
    if (nlmList.length) {
      tabs.push(`<button type="button" class="inf-tab is-active" data-pane="${uid}-nlm">Düzeltilmiş Infografik</button>`);
      panes.push(`<div class="inf-pane is-active" id="${uid}-nlm">${pagedHtml(nlmList.map((src, j) => infFigureHtml(src, ch, n, j, nlmList.length, cls, "nlm")))}</div>`);
    }
    if (aofList.length) {
      tabs.push(`<button type="button" class="inf-tab${nlmList.length ? "" : " is-active"}" data-pane="${uid}-aof">AÖF Infografik</button>`);
      panes.push(`<div class="inf-pane${nlmList.length ? "" : " is-active"}" id="${uid}-aof">${pagedHtml(aofList.map((src, j) => infFigureHtml(src, ch, n, j, aofList.length, cls, "aof")))}</div>`);
    }
    if (tabs.length < 2) return panes.join("");
    return `<div class="inf-toggle" data-uid="${uid}"><div class="inf-tabs">${tabs.join("")}</div>${panes.join("")}</div>`;
  }

  function infFigureHtml(src, ch, n, j, total, cls, kind) {
    const label = kind === "nlm" ? "Düzeltilmiş infografik" : "AÖF infografik";
    const cap = total > 1
      ? `<b>${label} ${j + 1}/${total}.</b> Ünite özet grafiği (yüksek çözünürlük).`
      : `<b>${label}.</b> Ünite özet grafiği (yüksek çözünürlük).`;
    return `<figure class="${cls} aof-figure">${imgTag(src, `${ch.title} ${label} ${j + 1}`, ` data-zoom`)}<figcaption>${cap}</figcaption></figure>`;
  }

  // Konu anlatımındaki citation için: bu bölüme bağlı çıkmış vize soruları.
  function chapterPastCites(c, n, limit) {
    const ch = (c.chapters || [])[n - 1];
    if (Array.isArray(ch && ch.cites) && ch.cites.length) {
      return ch.cites.slice(0, limit || 14).map((ct) => ({
        examId: ct.exam_id || ct.examId,
        year: ct.year,
        num: ct.num,
        no: ct.no,
        stem: ct.stem || "",
      }));
    }
    const max = limit || 14;
    const out = [];
    for (const exam of pastFor(c.slug)) {
      if (out.length >= max) break;
      (exam.questions || []).forEach((q, i) => {
        if (out.length >= max) return;
        const chs = Array.isArray(q.chapters) && q.chapters.length
          ? q.chapters
          : (q.chapterMeta || []).map((m) => m.n);
        if (chs.indexOf(n) >= 0) {
          out.push({
            examId: exam.exam_id,
            year: exam.year || exam.exam_id,
            num: i + 1,
            no: pastNo(q, i),
            stem: q.stem || q.question || "",
          });
        }
      });
    }
    return out;
  }

  function citeHref(slug, ct) {
    return `#/course/${slug}/past/${encodeURIComponent(ct.examId || ct.exam_id)}?mod=rehber&soru=${ct.num}&hl=sol`;
  }

  // Not gövdesindeki ⟦k⟧ marker'ları satır içi citation linklerine çevirir.
  function notesHtmlWithCites(ch, cites, slug) {
    let html = ch.notes ? md(ch.notes) : `<p class="muted">Bu bölümün çalışma notları henüz hazır değil.</p>`;
    if (!cites.length) {
      return html.replace(/⟦(\d+)⟧/g, "");
    }
    return html.replace(/⟦(\d+)⟧/g, (_, k) => {
      const idx = parseInt(k, 10) - 1;
      const ct = cites[idx];
      if (!ct) return "";
      const title = (ct.stem || "").replace(/"/g, "&quot;");
      return `<a class="inline-cite" href="${citeHref(slug, ct)}" title="${esc(title)}" aria-label="Kaynak ${k}: ${esc(title)}"><sup>[${k}]</sup></a>`;
    });
  }

  function chapterCiteHtml(c, n) {
    const cites = chapterPastCites(c, n);
    if (!cites.length) return "";
    const items = cites.map((ct, j) => {
      const href = citeHref(c.slug, ct);
      const short = ct.stem.length > 88 ? ct.stem.slice(0, 85).trimEnd() + "…" : ct.stem;
      return `<li class="cite-item"><a class="cite-link" href="${href}" title="${esc(ct.stem)}"><sup class="cite-num">[${j + 1}]</sup> <span class="cite-year">${esc(ct.year)}</span> · Soru ${ct.no || ct.num}<span class="cite-stem">${esc(short)}</span></a></li>`;
    }).join("");
    return `<section class="cite-block">
      <h2>Çıkmış ${cites.some((ct) => /-final-/.test(ct.examId || "")) ? "sınav" : "vize"} alıntıları</h2>
      <p class="muted" style="margin-top:-.3rem">Notlar içindeki <sup>[n]</sup> işaretleri bu listeye açılır. Alıntıya tıklayın; çözüm rehberinde soru açılır ve çözümü vurgulanır.</p>
      <ol class="cite-list">${items}</ol>
    </section>`;
  }

  // Kitap kontrol notları: altyazı tabanlı kart ve Soru & Cevap içeriğinin ders kitabıyla karşılaştırması.
  // Düzeltme, kitapta olmayan ve eksik kalan noktalar tam yazılır; doğrulananlar kısa listede durur.
  const BC_GROUPS = [
    ["duzeltme", "Düzeltmeler", "Kartta veya Soru & Cevap'ta kitaptan farklı anlatılan noktalar. Sınava kitaptaki hâliyle çalış."],
    ["kitapta_yok", "Kitapta yok", "Altyazıda geçen ama kitapta bulunmayan bilgiler. Yanlış olmayabilir; sınavda kitaptakine öncelik ver."],
    ["eksik", "Kitapta olup eksik kalanlar", "Kartlarda ve Soru & Cevap'ta yer almayan kitap bilgileri."],
    ["dogru", "Kitapla doğrulananlar", ""],
  ];
  function bookCheckHtml(ch) {
    const bc = ch.bookCheck;
    if (!bc || !(bc.maddeler || []).length) return "";
    const by = {};
    bc.maddeler.forEach((m) => (by[m.durum] = by[m.durum] || []).push(m));
    const count = (k) => (by[k] || []).length;
    const label = { dogru: "doğrulandı", duzeltme: "düzeltme", kitapta_yok: "kitapta yok", eksik: "eksik" };
    const chips = BC_GROUPS.filter(([k]) => count(k)).map(([k]) => `<span class="bc-chip bc-${k}">${count(k)} ${label[k]}</span>`).join("");
    const pg = (m) => (m.sayfa ? ` <span class="bc-page">Kitap s. ${esc(m.sayfa)}</span>` : "");
    const rel = (m) => (m.ilgili || []).length
      ? `<div class="bc-rel">${m.ilgili.map((r) => `<span>${r.tur === "kart" ? "Kart" : "Soru & Cevap"}: ${esc(r.metin.length > 90 ? r.metin.slice(0, 87).trimEnd() + "…" : r.metin)}</span>`).join("")}</div>`
      : "";
    const groups = BC_GROUPS.filter(([k]) => count(k)).map(([k, title, hint]) => {
      const items = by[k].map((m) => k === "dogru"
        ? `<li>${esc(m.metin)}${pg(m)}</li>`
        : `<li><p>${esc(m.metin)}${pg(m)}</p>${rel(m)}</li>`).join("");
      return `<h3 class="bc-h bc-${k}">${title} <span class="muted">(${count(k)})</span></h3>${hint ? `<p class="muted small">${hint}</p>` : ""}<ul class="bc-list${k === "dogru" ? " bc-compact" : ""}">${items}</ul>`;
    }).join("");
    const units = (bc.uniteler || []).length ? `Kitap ${bc.uniteler.length > 1 ? "üniteleri" : "ünitesi"} ${bc.uniteler.join(", ")}` : "Ders kitabı";
    return `<details class="bc-block" id="kitap-kontrol">
      <summary><span class="bc-title">Kitap kontrol notları</span><span class="bc-chips">${chips}</span></summary>
      <p class="muted small">${units}${bc.sayfalar ? `, s. ${esc(bc.sayfalar)}` : ""}. ${esc(bc.kapsam || "")}${bc.tarih ? ` Kontrol tarihi: ${esc(fmtDate(bc.tarih))}.` : ""}</p>
      ${groups}
    </details>`;
  }

  // ---- CourseGraph işaretleri: kitapla çelişen içerik (graphx.js) ----------------------------
  // Graf, kitap kontrol notlarındaki düzeltmeleri (duzeltme) ve kitapta bulunmayan bilgileri
  // (kitapta_yok) aynı bölümün quiz sorularına, kavram kartlarına ve NotebookLM ile üretilen
  // ses/görsellere bağlar. İçerik yeniden üretilmez; yalnızca uyarı gösterilir.
  const BK_LABEL = { duzeltme: "Kitapla çelişiyor", kitapta_yok: "Kitapta yok" };
  const bkPage = (x) => (x.p ? ` <span class="bc-page">Kitap s. ${esc(x.p)}</span>` : "");
  function bookFlagHtml(qid) {
    const ids = (qid && CGX().q[qid]) || [];
    if (!ids.length) return "";
    const items = ids.map((i) => CGX().checks[i]).filter(Boolean);
    const worst = items.some((x) => x.d === "duzeltme") ? "duzeltme" : "kitapta_yok";
    return `<div class="bk-flag bk-${worst}" role="note"><p><b>${BK_LABEL[worst]}.</b> Bu soru, kitap kontrolünde ${worst === "duzeltme" ? "kitaptan farklı anlatıldığı" : "kitapta bulunmadığı"} görülen bir konuya değiyor. Sınavda kitaptaki hâli esas al:</p>
      <ul>${items.map((x) => `<li>${esc(x.m)}${bkPage(x)} <a href="#/course/${esc(x.s)}/chapter/${x.c}">${x.c}. bölüm</a></li>`).join("")}</ul></div>`;
  }
  function mediaFlagHtml(c, n) {
    const ids = ((CGX().ch[c.slug] || {})[String(n)]) || [];
    if (!ids.length) return "";
    const items = ids.map((i) => CGX().checks[i]).filter(Boolean);
    const fix = items.filter((x) => x.d === "duzeltme").length, none = items.length - fix;
    const what = [audioOf(c, n) ? "sesli ders" : "", c.chapters[n - 1] && (c.chapters[n - 1].image || c.chapters[n - 1].nlmInfographic) ? "NotebookLM görseli" : ""].filter(Boolean).join(" ve ");
    if (!what) return "";
    return `<p class="bk-flag bk-${fix ? "duzeltme" : "kitapta_yok"}" role="note" data-noprint><b>Kitap kontrolü:</b> bu bölümün ${what} aynı altyazı kaynaklarından üretildi; kontrol notlarındaki ${fix ? `${fix} düzeltme` : ""}${fix && none ? " ve " : ""}${none ? `${none} kitapta olmayan bilgi` : ""} burada da geçebilir. <a href="#kitap-kontrol" data-bc-open>Kitap kontrol notlarına git</a></p>`;
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-bc-open]");
    if (!b) return;
    e.preventDefault();
    const d = document.getElementById("kitap-kontrol");
    if (d) { d.open = true; d.scrollIntoView({ behavior: "smooth", block: "start" }); }
  });
  // Osmanlıca bağlantıları: bu bölümün kavramlarının Osmanlıca okuma parçalarında ve sözlükte geçtiği yerler.
  function osmanliLinksHtml(c, n) {
    const rows = CGX().k.filter((k) => k.s === c.slug && k.c === n && (k.o || []).length);
    if (!rows.length || !bySlug["osmanlica-1"]) return "";
    const items = rows.flatMap((k) => k.o.map((o) => o.w
      ? `<li><b>${esc(k.t)}</b>: sözlükte <span class="ota" lang="ota">${esc(o.w)}</span> (${esc(o.tr)}) <a href="#/harfler?mod=sozluk">Sözlükte aç</a></li>`
      : `<li><b>${esc(k.t)}</b>: <a href="#/okuma/${esc(o.r)}">${esc(o.b)}</a>${o.p ? ` <span class="muted small">kitap s. ${esc(o.p)}</span>` : ""}</li>`)).join("");
    return `<section class="osm-links"><h2>Osmanlıca'da bu bölüm</h2><p class="muted small">Bu bölümün kavramları Osmanlı Türkçesi okuma parçalarında da geçiyor. Okurken hem metni hem kavramı tekrar edersin.</p><ul>${items}</ul></section>`;
  }

  function viewChapter(c, n) {
    const ch = c.chapters[n - 1];
    if (!ch) return viewNotFound();
    // Bir kaynağı yalnızca URL'si varsa bağla. Belgelerin, PDF'lerin ve yapıştırılmış metinlerin çoğu URL taşımaz.
    const lectures = ch.lectures.map((l, i) => {
      const inner = `<span class="n">${i + 1}</span><span>${esc(l.title)}</span>`;
      const yt = ytId(l.url);
      return `<li>${l.url ? `<a href="${esc(l.url)}" target="_blank" rel="noopener"${yt ? ` data-yt="${yt}"` : ""}>${inner}</a>` : `<span class="src">${inner}</span>`}</li>`;
    }).join("");
    const prev = n > 1 ? `<a class="btn ghost" href="#/course/${c.slug}/chapter/${n - 1}">Önceki bölüm</a>` : `<a class="btn ghost" href="#/course/${c.slug}">Ders planına dön</a>`;
    const next = n < c.chapters.length
      ? `<a class="btn" href="#/course/${c.slug}/chapter/${n + 1}">Sonraki bölüm</a>`
      : (c.quiz || []).length ? `<a class="btn" href="#/course/${c.slug}/quiz">Sınavı çöz</a>` : "";
    const nb = notebookButton(c);
    const allVids = courseVideos(c), chVids = allVids.filter((v) => v.ch === n);
    return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / ${n}. Bölüm</p>
      <p class="eyebrow">${esc(c.course)} · ${n}. Bölüm</p>
      <h1>${esc(ch.title)}</h1>
      <p class="lead muted" style="font:1.15rem/1.6 var(--serif)">${esc(ch.summary)}</p>
      ${audioOf(c, n) ? `<div class="btn-row" data-noprint><button class="btn ghost" type="button" data-ap-jump>Sesli dersi dinle (${Math.max(1, Math.round(audioOf(c, n).dur / 60))} dk)</button></div>` : ""}
      ${mediaFlagHtml(c, n)}
      ${ch.image ? `<figure class="figure">${imgTag(ch.image, ch.title + " infografiği", " data-zoom")}<figcaption><b>Şekil ${n}.</b> Yalnızca bu bölümün ${nounForm(c, "plAbl", 2)} ${c.notebook ? "NotebookLM ile üretildi" : "kullanıldı"}.</figcaption></figure>` : ""}
      ${aofFiguresHtml(ch, n, "figure")}
      ${bookUnitFiguresHtml(c, n, "figure")}
      ${chVids.length ? `<h2 id="videolar">Bu bölümün videoları</h2>${videoPlayerHtml(c, chVids, { chapter: n })}${allVids.length > chVids.length ? `<p class="muted small" data-noprint><a href="#/course/${c.slug}/videolar">Dersin tüm videoları (${allVids.length})</a></p>` : ""}` : ""}
      ${preTopHtml(c, n)}
      <div class="two-col">
        <div>
          ${chapterReportHtml(c, n)}
          ${bookCheckHtml(ch)}
          ${osmanliLinksHtml(c, n)}
          ${chapterCiteHtml(c, n)}
        </div>
        <aside>
          <div class="panel">
            <h3>Öğrenme amaçları</h3>
            <ul class="objectives">${ch.objectives.map((o) => `<li>${esc(o)}</li>`).join("")}</ul>
          </div>
          <h3 style="margin-top:1.8rem">Bu bölümdeki ${nounForm(c, "pl", 2)}</h3>
          <ul class="lectures">${lectures}</ul>
          ${nb ? `<div class="btn-row">${nb}</div>` : ""}
        </aside>
      </div>
      ${preEndHtml(c, n)}
      <div class="ch-read-row" data-noprint>${chapterReadHtml(c, n)}</div>
      ${gameStripHtml(c, n)}
      <div class="pager">${prev}${next}</div>`;
  }

