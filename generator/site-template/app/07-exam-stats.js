  // ---- #/sikcikan: çıkmış vizelerde sık sorulan üniteler, cevaplar ve kavramlar ------------------
  // Aynı soru A/B grubunda ya da aynı derlemede iki kez geçebilir; sayımlar soru kökü + doğru cevapla
  // tekilleştirilir. Bir sorunun "yılı" çıkmış oturumun akademik yılının ilk yılıdır. Kavramlar bölüm
  // raporundaki kavram kartlarından (INTERACTIVE) gelir; terim soru kökünde ya da doğru cevapta geçiyorsa sayılır.
  const yearOf = (e) => String(e.year || e.exam_id || "").replace(/\D/g, "").slice(0, 4);
  const correctText = (q) => {
    const o = (q.options || q.answerOptions || []).find((x) => x.isCorrect || (q.correct && x.key === q.correct));
    return o ? String(o.text || "") : "";
  };
  // Tek başına konu söylemeyen cevaplar (I ve II, Yalnız III, tek harf) sık cevap listesine girmez.
  const vagueAnswer = (k) => k.length < 4 || !/[a-z]{3}/.test(k) || /^(yalniz |i ve |ii ve |i ii|hepsi|hicbiri|ikisi )/.test(k);
  const FORECAST = U.forecast || {};
  // Dondurulmuş tahmin: build.py her data/forecasts/<sınav-id>.json için küçük bir kart
  // üretip forecast.snapshots'a koyar. #/sikcikan sınavdan önceki tahmini, #/puan kısa
  // satırlarını gösterir; dosya sınavdan sonra değişmediği için kart da değişmez.
  const SNAPSHOTS = FORECAST.snapshots || {};
  const pctOf = (x) => `%${Math.round((+x || 0) * 100)}`;
  function snapshotSection(id, s, slug) {
    const e = s.exam || {}, c = (s.courses || {})[slug];
    if (!c) return "";
    const units = c.units || [];
    const top = (c.topUnits || []).map((n) => {
      const u = units.find((x) => x.unit === n);
      return `Ünite ${n}${u ? ` (${pctOf(u.share)})` : ""}`;
    }).join(", ");
    const rows = units.map((u) => `<tr><td>Ünite ${u.unit}</td><td>${pctOf(u.share)}</td><td>${u.n}</td></tr>`).join("");
    return `<section class="forecast-card" id="donmus-${esc(id)}">
      <h2>Dondurulmuş tahmin: ${esc(e.name || id)}</h2>
      <p class="muted">${e.date ? `${fmtDate(e.date)} sınavı için ` : ""}${esc((s.createdAt || "").slice(0, 10))} tarihinde donduruldu (commit ${esc(s.commit || "-")}). Sınavdan önce kaydedildiği için sınavdan sonra değiştirilmez; sınav soruları eklenince ${sameRoute(`#/sikcikan?ders=${slug}`) ? "<b>tahmin karnesi</b>" : `<a href="#/sikcikan?ders=${slug}">tahmin karnesi</a>`} bu tahmini ölçer.</p>
      <ul class="forecast-facts">
        <li>Kapsam: Ünite ${(c.scope || []).join(", ")}</li>
        <li>En çok soru beklenen üniteler: ${top || "-"}</li>
        <li>Dayanak: ${c.sessions || 0} oturum · ${c.questions || 0} farklı soru</li>
      </ul>
      ${rows ? `<table class="forecast-table"><thead><tr><th>Ünite</th><th>Tahmini pay</th><th>Geçmişte soru</th></tr></thead><tbody>${rows}</tbody></table>` : ""}
    </section>`;
  }
  // Tahmin kartları sayfada seçili türle (vize/final) aynı kapsamdaki sınavlar için gösterilir.
  const examIdKind = (id) => (/final/.test(id) ? "final" : "vize");
  function frozenForecastHtml(slug, kind) {
    return Object.entries(SNAPSHOTS).filter(([id, s]) => s && s.courses && s.courses[slug] && (!kind || examIdKind(id) === kind))
      .map(([id, s]) => snapshotSection(id, s, slug)).join("");
  }
  function frozenForecastRows() {
    const rows = [];
    for (const [id, s] of Object.entries(SNAPSHOTS)) {
      for (const slug of Object.keys((s && s.courses) || {})) {
        const c = s.courses[slug], e = s.exam || {};
        if (!bySlug[slug] || !c) continue;
        const units = c.units || [];
        const top = (c.topUnits || []).map((n) => {
          const u = units.find((x) => x.unit === n);
          return `Ünite ${n}${u ? ` (${pctOf(u.share)})` : ""}`;
        }).join(", ");
        rows.push(`<li class="freq-row"><div class="freq-main">
          <p class="freq-title"><b>${esc(bySlug[slug].subject)}</b> <span class="muted">${esc(e.name || id)}${e.date ? ` · ${fmtDate(e.date)}` : ""}</span></p>
          <p class="muted small">${esc((s.createdAt || "").slice(0, 10))} tarihinde donduruldu · kapsam: Ünite ${(c.scope || []).join(", ")} · en çok soru beklenen: ${top || "-"}</p>
        </div><div class="weak-actions"><a class="btn sm-mini" href="#/sikcikan?ders=${slug}">Sık çıkanlar</a></div></li>`);
      }
    }
    return rows.length ? `<h2>Dondurulmuş tahmin</h2>
      <p class="muted">Sınavdan önce dondurulan tahmin; sınavdan sonra gerçek sorularla karşılaştırılır.</p>
      <ol class="freq-list">${rows.join("")}</ol>` : "";
  }
  let freqCache = {}, freqSig = "";
  // Sınav planı finaldeyse sık çıkanlar, deneme ağırlığı ve hazırlık tahmini çıkmış finallerden hesaplanır.
  const planKind = () => { const p = activePlan(); return p && p.scope === "final" ? "final" : "vize"; };
  const pastKindFor = (slug, kind) => (kind === "final" && !pastFor(slug).some((e) => pastKind(e) === "final") ? "vize" : kind);
  // kind: "vize" ya da "final"; verilmezse sınav planının kapsamı (planKind). O türde oturum yoksa vizeler.
  function pastFreq(slug, kind) {
    const sig = Object.keys(PAST()).length + ":" + Object.keys(INTERACTIVE()).length;
    if (freqSig !== sig) { freqCache = {}; freqSig = sig; }
    kind = pastKindFor(slug, kind || planKind());
    const ck = slug + ":" + kind;
    if (freqCache[ck]) return freqCache[ck];
    const exams = pastFor(slug).filter((e) => pastKind(e) === kind);
    const seen = new Map();
    const years = new Set();
    for (const exam of exams) {
      const y = yearOf(exam);
      years.add(y);
      (exam.questions || []).forEach((q, i) => {
        const ans = correctText(q);
        const k = norm(q.stem || q.question).slice(0, 90) + "|" + norm(ans);
        if (!seen.has(k)) {
          seen.set(k, { unit: +q.unit || 0, unitTitle: q.unitTitle || "", years: new Set(), ans: norm(ans), ansText: ans.trim(),
            href: `#/course/${slug}/past/${encodeURIComponent(exam.exam_id)}?mod=rehber&soru=${i + 1}`,
            text: " " + norm((q.stem || q.question || "") + " " + ans) + " " });
        }
        seen.get(k).years.add(y);
      });
    }
    const qs = [...seen.values()];
    // Yıl ağırlığı (university.json forecast.halfLife, scripts/exam_forecast.py backtest seçer): yarı ömür
    // kadar eski bir yılın sorusu yarım sayılır. Boşsa her yıl eşittir. Ünite payını ve "Önce bu"yu etkiler.
    const hl = +FORECAST.halfLife || 0;
    const latest = Math.max(0, ...[...years].map(Number).filter(Boolean));
    const weight = (q) => (hl ? Math.max(...[...q.years].map((y) => (y ? 0.5 ** ((latest - +y) / hl) : 1))) : 1);
    const units = new Map();
    let wTotal = 0;
    for (const q of qs) {
      if (!units.has(q.unit)) units.set(q.unit, { unit: q.unit, title: q.unitTitle, n: 0, w: 0, years: new Set() });
      const u = units.get(q.unit);
      u.n++;
      const w = weight(q);
      u.w += w;
      wTotal += w;
      q.years.forEach((y) => u.years.add(y));
      if (!u.title) u.title = q.unitTitle;
    }
    const answers = new Map();
    for (const q of qs) {
      if (!q.ans || vagueAnswer(q.ans)) continue;
      if (!answers.has(q.ans)) answers.set(q.ans, { key: q.ans, text: q.ansText, unit: q.unit, years: new Set(), n: 0, href: q.href });
      const a = answers.get(q.ans);
      a.n++;
      q.years.forEach((y) => a.years.add(y));
    }
    const frequent = [...answers.values()].filter((a) => a.years.size >= 2)
      .sort((a, b) => b.years.size - a.years.size || b.n - a.n || a.text.localeCompare(b.text, "tr"));
    const concepts = [];
    const chs = ((INTERACTIVE()[slug] || {}).chapters) || {};
    for (const [n, ch] of Object.entries(chs)) {
      for (const k of ch.concepts || []) {
        const t = norm(String(k.term || "").replace(/\(.*?\)/g, ""));
        if (t.length < 4) continue;
        const hits = qs.filter((q) => q.text.includes(" " + t));
        if (!hits.length) continue;
        concepts.push({ term: k.term, n: +n, q: hits.length, years: new Set(hits.flatMap((q) => [...q.years])).size, href: hits[0].href });
      }
    }
    concepts.sort((a, b) => b.years - a.years || b.q - a.q || a.term.localeCompare(b.term, "tr"));
    return (freqCache[ck] = {
      kind, total: qs.length, wTotal: wTotal || 1, sessions: exams.length, years: years.size,
      units: [...units.values()].sort((a, b) => (a.unit || 99) - (b.unit || 99)),
      frequent, frequentKeys: new Set(frequent.map((a) => a.key)), concepts,
    });
  }
  // Soru bankasındaki bir soru (hangi kaynaktan olursa olsun) sık çıkan bir cevaba mı sahip?
  const isFrequentQ = (x) => pastFreq(x.slug).frequentKeys.has(norm(correctText(x.q)));

  // Tahmin karnesi: sınavdan önce dondurulan tahmin (data/forecasts/<id>.json) gerçek sorularla ölçüldüğünde
  // scripts/exam_forecast.py compare özeti university.json forecast.results'a yazar; burada gösterilir.
  function forecastCard(slug, kind) {
    const res = Object.entries(FORECAST.results || {}).filter(([id, r]) => r && r.courses && r.courses[slug] && r.courses[slug].n && (!kind || examIdKind(id) === kind));
    if (!res.length) return "";
    const pc = (x) => `%${Math.round(x * 100)}`;
    return res.map(([id, r]) => {
      const k = r.courses[slug];
      const rows = (k.units || []).map(([u, p, a]) => `<tr><td>Ünite ${u}</td><td>${pc(p)}</td><td>${pc(a)}</td></tr>`).join("");
      return `<section class="forecast-card" id="karne-${esc(id)}">
        <h2>Tahmin karnesi: ${esc(r.name || id)}</h2>
        <p class="muted">Bu sayfanın sınavdan önce kaydedilen tahmini, sınavda gerçekten çıkan ${k.n} soruyla karşılaştırıldı.</p>
        <ul class="forecast-facts">
          <li><b>${pc(k.scopeHit)}</b> soru sınav kapsamındaki ünitelerden geldi.</li>
          <li>Ünite paylarında ortalama sapma <b>${Math.round(k.unitMAE * 1000) / 10} puan</b>; her üniteye eşit pay verilseydi ${Math.round(k.uniformMAE * 1000) / 10} puan olurdu.</li>
          <li>En çok soru beklenen iki üniteden <b>${k.top}/2</b> tuttu.</li>
          <li><b>${k.freq}</b> sorunun cevabı "birden çok yıl sorulan konular" listesindeydi; <b>${k.ansRepeat}</b> sorunun cevabı daha önceki bir vizede de doğru cevaptı.</li>
          ${k.conListed ? `<li>Listedeki ilk ${k.conListed} kavramdan <b>${k.con}</b> tanesi sorularda geçti.</li>` : ""}
        </ul>
        ${rows ? `<table class="forecast-table"><thead><tr><th>Ünite</th><th>Tahmin</th><th>Gerçek</th></tr></thead><tbody>${rows}</tbody></table>` : ""}
      </section>`;
    }).join("");
  }

  function forecastTableHtml() {
    const rows = [];
    for (const [id, r] of Object.entries(FORECAST.results || {})) {
      for (const slug of Object.keys((r && r.courses) || {})) {
        const k = r.courses[slug];
        if (!bySlug[slug] || !k || !k.n) continue;
        rows.push(`<tr><td>${esc(r.name || id)}</td><td>${esc(bySlug[slug].subject)}</td><td>${pctOf(k.scopeHit)}</td><td><a href="#/sikcikan?ders=${slug}">karnede aç</a></td></tr>`);
      }
    }
    return rows.length ? `<h2>Tahmin karnesi</h2>
      <p class="muted">Sınavdan önce dondurulan tahmin, sınavda çıkan gerçek sorularla karşılaştırıldı.</p>
      <div class="table-wrap"><table class="transcript unit-table"><thead><tr><th>Sınav</th><th>Ders</th><th>Kapsam isabeti</th><th></th></tr></thead><tbody>${rows.join("")}</tbody></table></div>` : "";
  }

  function viewFrequent(query) {
    const withPast = COURSES.filter((c) => pastFor(c.slug).length);
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Sık çıkan konular</p><p class="eyebrow">Çıkmış soru haritası</p>`;
    if (!withPast.length) return `${head}<h1>Sık çıkan konular</h1><p class="muted">Çıkmış sınav arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    const plan = activePlan();
    const slug = bySlug[query.ders] && pastFor(query.ders).length ? query.ders
      : (plan && plan.courses.find((s) => pastFor(s).length)) || withPast[0].slug;
    const c = bySlug[slug];
    // Vize / final seçimi: ?sinav=vize|final, yoksa sınav planının kapsamı.
    const hasFinal = pastFor(slug).some((e) => pastKind(e) === "final");
    const f = pastFreq(slug, query.sinav === "final" || query.sinav === "vize" ? query.sinav : planKind());
    const kind = f.kind, kw = kind === "final" ? "final" : "vize";
    // Plan kapsamı yalnız planla aynı türde gösterilir (vize planında final sayımı tüm üniteleri kapsar).
    const scope = plan && plan.units[slug] && (plan.scope === "final" ? "final" : "vize") === kind ? new Set(plan.units[slug]) : null;
    // Vize sayımında sık çıkan cevaplar dersin vize kapsamına göre etiketlenir (plan final olsa bile).
    const vizeScope = new Set(defaultUnits(c, "vize"));
    const outOfVize = (a) => kind === "vize" && !!a.unit && !vizeScope.has(a.unit);
    const mine = new Map(unitStats().filter((u) => u.slug === slug).map((u) => [u.unit, u]));
    // Öncelik: sınavdaki payı yüksek ve senin doğruluğun düşük (ya da hiç çözmediğin) üniteler.
    const known = f.units.filter((u) => u.unit && (!scope || scope.has(u.unit)));
    const share = (u) => u.w / f.wTotal;
    const score = (u) => share(u) * (1 - (mine.get(u.unit) && mine.get(u.unit).n >= 3 ? mine.get(u.unit).p : 0.35));
    const top = new Set(known.slice().sort((a, b) => score(b) - score(a)).slice(0, 2).map((u) => u.unit));
    const maxW = Math.max(1e-9, ...f.units.map((u) => u.w));
    const unitRows = f.units.map((u) => {
      const m = mine.get(u.unit);
      const out = scope && u.unit && !scope.has(u.unit);
      const title = u.unit ? `Ünite ${u.unit}` : "Ünitesi belirlenemedi";
      return `<li class="freq-row${out ? " out" : ""}">
        <div class="freq-main">
          <p class="freq-title"><b>${title}</b>${u.title && u.unit ? ` <span class="muted">${esc(u.title)}</span>` : ""}${top.has(u.unit) ? ` <span class="badge fail">Önce bu</span>` : ""}${out ? ` <span class="badge none">Kapsam dışı</span>` : ""}</p>
          <span class="freq-bar" style="--p:${Math.round((u.w / maxW) * 100)}"><i></i></span>
          <p class="muted small">${u.n} soru · %${Math.round(share(u) * 100)} · ${u.years.size}/${f.years} yılda sorulmuş · ${m && m.n ? `senin doğruluğun ${pct(m.p)} (${m.n} cevap)` : "henüz bu üniteden soru çözmedin"}</p>
        </div>
        ${u.unit ? `<div class="weak-actions"><a class="btn sm-mini" href="#/karisik?ders=${slug}&unite=${u.unit}&mod=alistirma">Test</a>${u.unit <= c.chapters.length ? `<a class="btn ghost sm-mini" href="#/course/${slug}/chapter/${u.unit}">Konu</a>` : ""}</div>` : ""}
      </li>`;
    }).join("");
    const ansRow = (a) => `<li${outOfVize(a) ? ` class="out"` : ""}><a href="${esc(a.href)}">${esc(a.text)}</a> <span class="muted small">${a.years.size} yıl${a.n > a.years.size ? ` · ${a.n} soru` : ""}${a.unit ? ` · Ünite ${a.unit}` : ""}</span>${outOfVize(a) ? ` <span class="badge none">Vize kapsamı dışı</span>` : ""}</li>`;
    const conRow = (k) => `<li><a href="#/madde/${slug}/${k.n}/${hashStr(String(k.term).trim())}">${esc(k.term)}</a> <span class="muted small">${k.years} yıl · ${k.q} soru · ${k.n}. bölüm</span> <a class="small" href="#/kavram?ders=${slug}&bolum=${k.n}&calis=1">desteyle çalış</a></li>`;
    const sq = query.sinav ? `&sinav=${kind}` : "";
    const chips = withPast.map((x) => chipLink(`#/sikcikan?ders=${x.slug}${sq}`, x.slug === slug, esc(x.subject))).join("");
    const kindChips = hasFinal ? `<div class="chip-row filter-row" aria-label="Sınav türü">${[["vize", "Vize"], ["final", "Final"]]
      .map(([k, t]) => chipLink(`#/sikcikan?ders=${slug}&sinav=${k}`, k === kind, t)).join("")}</div>` : "";
    return `${head}<h1>Sık çıkan konular</h1>
      <p class="lead muted">Çıkmış ${kw}lerde hangi üniteden kaç soru geldiği ve hangi konuların yıllar içinde tekrar tekrar sorulduğu. Zamanın azsa önce buradan başla.</p>
      <div class="chip-row filter-row">${chips}</div>
      ${kindChips}
      <p class="freq-sum"><b>${esc(c.subject)}</b> · çıkmış ${kw}ler · ${f.sessions} oturum · ${f.years} yıl · ${f.total} farklı soru</p>
      <h2>Ünitelere göre</h2>
      ${scope ? `<p class="muted small">Sınav planındaki kapsam (${plan.scope === "vize" ? "vize" : "final"}): Ünite ${[...scope].sort((a, b) => a - b).join(", ")}. "Önce bu", kapsamda payı büyük ve senin zayıf olduğun ünitelerdir.</p>` : `<p class="muted small">"Önce bu", sınavda payı büyük ve senin zayıf olduğun (ya da hiç çözmediğin) ünitelerdir.</p>`}
      ${+FORECAST.halfLife ? `<p class="muted small">Yüzdeler son yıllara daha çok ağırlık verir: ${FORECAST.halfLife} yıl önceki bir soru yarım sayılır (geçmiş sınavlarla yapılan testte bu yöntem daha isabetli çıktı).</p>` : ""}
      <ol class="freq-list">${unitRows}</ol>
      ${frozenForecastHtml(slug, kind)}
      ${forecastCard(slug, kind)}
      <h2>Birden çok yıl sorulan konular</h2>
      ${f.frequent.length ? `<p class="muted">Aşağıdakiler en az iki farklı yılın ${kw}inde doğru cevap olarak çıktı. Dokununca sorunun çözümü açılır.${f.frequent.some(outOfVize) ? " Vize kapsamı dışındaki ünitelerden gelenler etiketlidir; vize için öncelik değildir." : ""}</p>
        <ol class="freq-answers">${f.frequent.slice(0, 20).map(ansRow).join("")}</ol>
        ${f.frequent.length > 20 ? `<details><summary>${f.frequent.length - 20} konu daha</summary><ol class="freq-answers" start="21">${f.frequent.slice(20).map(ansRow).join("")}</ol></details>` : ""}
        <div class="btn-row"><a class="btn" href="#/karisik?ders=${slug}&havuz=sik&mod=alistirma">Bu konulardan test çöz</a></div>`
        : `<p class="muted">Bu derste iki farklı yılda aynı cevapla sorulan konu bulunamadı.</p>`}
      <h2>Sorularda geçen kavramlar</h2>
      ${f.concepts.length ? `<p class="muted">Bölüm raporlarındaki kavramlardan çıkmış sorularda geçenler, sorulduğu yıl sayısına göre.</p><ol class="freq-answers">${f.concepts.slice(0, 15).map(conRow).join("")}</ol>`
        : `<p class="muted">Kavram listesi yüklenemedi ya da bu dersin kavramları sorularda geçmiyor.</p>`}
      <p class="muted small">Sayımlar sitedeki çıkmış ${kw} derlemelerinden yapılır; A-D grupları ve tekrar eden sorular bir kez sayılır. Sorular ünitelere otomatik eşlendiği için birkaçı yanlış üniteye düşmüş olabilir. Geçmiş sorular gelecek sınavı garanti etmez; konuyu bütün olarak çalışmayı unutma.</p>`;
  }

  // ---- #/puan: not hesaplayıcı ve hazırlık tahmini ----------------------------------------
  // Başarı notu = vize × ara ağırlık + final × final ağırlığı (university.json "grading"). Geçme alt sınırı
  // yönetmelikte sayı olarak yazmaz; Senato kararıdır, her dönem kontrol edilmeli. Harf notları bağıl olduğu
  // için harf notu hesaplanmaz. Girilen puanlar study.grades[slug] = { vize, final } içinde, yedeğe dahil.
  // tahmin = { p, t }: #/deneme'nin son deneme vizesi puanı; gerçek vize girilmemişse "geçmek için final" onunla hesaplanır.
  const GRADING = Object.assign({ midterm: 30, final: 70, passMin: 35, questions: 20 }, U.grading || {});
  const clamp100 = (v) => Math.max(0, Math.min(100, v));
  const needFinal = (vize, target) => Math.ceil(((target - (vize * GRADING.midterm) / 100) * 100) / GRADING.final - 1e-9);
  const successNote = (vize, fin) => (vize * GRADING.midterm + fin * GRADING.final) / 100;
  // AÖF puanı: 4 yanlış 1 doğruyu götürür, net × (100 / soru sayısı).
  const netScore = (d, y) => { const net = d - y / 4; return { net, puan: clamp100((net * 100) / GRADING.questions) }; };

  // Hazırlık tahmini: kapsamdaki her ünitenin sınavdaki payı (çıkmış soru dağılımı) ile o ünitedeki
  // kartlarının bugünkü hatırlanma olasılığı (FSRS) birleşir. Az veri olan ünitede tahmin 0,35'e çekilir
  // (beş şıkta şans 0,2). Tüm sorular cevaplanmış varsayılır; sonuç aralık olarak verilir.
  const READY_PRIOR = 0.35, READY_WEIGHT = 3;
  function readiness(slug, units) {
    const bank = questionBank();
    const f = pastFreq(slug);
    const now = Date.now();
    const per = new Map(units.map((u) => [u, { unit: u, sum: 0, k: 0 }]));
    for (const [id, card] of Object.entries(study.cards)) {
      const x = bank.get(id);
      if (!x || x.slug !== slug || !per.has(x.unit)) continue;
      const r = card.ok === false ? 0.25 : retrievability(Math.max(0, (now - card.last) / DAY_MS), card.s || 1);
      const u = per.get(x.unit);
      u.sum += r; u.k++;
    }
    const weightOf = (u) => ((f.units.find((x) => x.unit === u) || {}).n || 0);
    let wSum = units.reduce((a, u) => a + weightOf(u), 0);
    const w = (u) => (wSum ? weightOf(u) / wSum : 1 / units.length);
    let p = 0, covered = 0, best = null;
    for (const u of per.values()) {
      u.p = (u.sum + READY_WEIGHT * READY_PRIOR) / (u.k + READY_WEIGHT);
      u.w = w(u.unit);
      p += u.w * u.p;
      if (u.k >= 5) covered += u.w;
      const gain = u.w * (0.9 - u.p);
      if (!best || gain > best.gain) best = { unit: u.unit, gain, p: u.p, k: u.k };
    }
    const n = GRADING.questions;
    const e = n * p, sd = Math.sqrt(n * p * (1 - p));
    const score = (d) => netScore(d, n - d).puan;
    return { p, e, lo: Math.max(0, e - sd), hi: Math.min(n, e + sd), puan: score(e), puanLo: score(Math.max(0, e - sd)), puanHi: score(Math.min(n, e + sd)), covered, best };
  }
  // Kapsamın dörtte birinden azında veri varsa sayı yerine "veri az" yazılır.
  const readinessText = (r) => (r.covered < 0.25 ? "veri az" : `${Math.round(r.puanLo)}-${Math.round(r.puanHi)}`);

  function viewGrades() {
    const plan = activePlan();
    const grades = study.grades || {};
    const scopeOf = (c) => (plan && plan.units[c.slug]) || defaultUnits(c, plan ? plan.scope : "vize");
    const scopeName = plan ? (plan.scope === "vize" ? "vize" : "final") : "vize";
    const rows = COURSES.map((c) => {
      const g = grades[c.slug] || {};
      return `<div class="grade-row" data-row="${esc(c.slug)}"><b class="grade-name">${esc(c.subject)}</b>${g.kv ? `<p class="grade-sim">Vize puanı <a href="#/karne">vize karnenden</a> geldi.</p>` : ""}${g.tahmin ? `<p class="grade-sim">Son deneme vizesi: <b>${g.tahmin.p}</b> puan · ${fmtDay(dayKey(g.tahmin.t))} · <a href="#/deneme">yeniden çöz</a></p>` : ""}
        <div class="grade-cells">
          <label>Vize <input class="num-in" type="number" inputmode="numeric" min="0" max="100" step="1" name="vize" value="${g.vize ?? ""}"${g.tahmin ? ` placeholder="${g.tahmin.p}" data-tahmin="${g.tahmin.p}"` : ""}></label>
          <p class="grade-out"><span>Geçmek için final</span><span data-need></span></p>
          <label>Final <input class="num-in" type="number" inputmode="numeric" min="0" max="100" step="1" name="final" value="${g.final ?? ""}"></label>
          <p class="grade-out"><span>Başarı notu</span><span data-total></span></p>
        </div></div>`;
    }).join("");
    const ready = COURSES.filter((c) => pastFor(c.slug).length || Object.keys(unitQuizMap(c.slug)).length).map((c) => {
      const units = scopeOf(c);
      const r = readiness(c.slug, units);
      const low = r.covered < 0.5;
      return `<li class="freq-row">
        <div class="freq-main">
          <p class="freq-title"><b>${esc(c.subject)}</b> <span class="muted">Ünite ${units.join(", ")}</span></p>
          ${low && r.covered < 0.25 ? `<p class="ready-score"><b>Veri az</b> <span class="muted small">· tahmin için bu kapsamdan daha çok soru çözmelisin</span></p>`
            : `<p class="ready-score"><b>${readinessText(r)}</b> puan <span class="muted small">· ${GRADING.questions} soruda yaklaşık ${Math.round(r.lo)}-${Math.round(r.hi)} doğru</span></p>`}
          <span class="freq-bar" style="--p:${Math.round(r.covered * 100)}"><i></i></span>
          <p class="muted small">Kapsamın %${Math.round(r.covered * 100)} kadarında yeterli verin var.${low ? " Tahmin henüz güvenilir değil; birkaç test çözdükçe netleşir." : ""}${r.best ? ` En çok puanı Ünite ${r.best.unit} kazandırır${r.best.k ? ` (şu an %${Math.round(r.best.p * 100)})` : " (henüz çözmedin)"}.` : ""}</p>
        </div>
        ${r.best ? `<div class="weak-actions"><a class="btn sm-mini" href="#/karisik?ders=${c.slug}&unite=${r.best.unit}&mod=alistirma">Ünite ${r.best.unit} testi</a></div>` : ""}
      </li>`;
    }).join("");
    return `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Not hesaplayıcı</p>
      <p class="eyebrow">Not hesaplayıcı</p><h1>Finalde kaç almalıyım?</h1>
      <p class="lead muted">Vize puanını gir (ya da <a href="#/karne">vize karnende</a> cevaplarını işaretle); geçmek için finalde en az kaç alman gerektiğini hesaplayalım. Final puanını da girersen başarı notunu görürsün.</p>
      <form class="desk-card" id="grade-form" autocomplete="off">
        <div class="grade-list">${rows}</div>
        <p class="muted small">Başarı notu = vize × %${GRADING.midterm} + final × %${GRADING.final}. Geçme alt sınırı ${GRADING.passMin} kabul edildi. Bu değerler ${esc(GRADING.source || "basında aktarılan güncel kurallardır")}; AÖF'ün resmî duyurusunu kontrol et. Harf notları sınava girenlerin ortalamasına göre (bağıl) belirlendiği için burada harf notu verilmez. Yaz okulunda tek sınav %100 sayılır.</p>
      </form>
      ${frozenForecastRows()}
      ${forecastTableHtml()}
      <h2>Doğru ve yanlıştan puan</h2>
      <form class="desk-card net-form" id="net-form" autocomplete="off">
        <label>Doğru <input class="num-in" type="number" inputmode="numeric" min="0" max="${GRADING.questions}" name="d" value=""></label>
        <label>Yanlış <input class="num-in" type="number" inputmode="numeric" min="0" max="${GRADING.questions}" name="y" value=""></label>
        <p class="net-out" id="net-out" aria-live="polite">${GRADING.questions} soruluk sınavda doğru ve yanlış sayını gir.</p>
      </form>
      <h2>Bugün sınava girsen</h2>
      <p class="muted">Çözdüğün soruların bugün ne kadarını hatırladığına ve ünitelerin çıkmış sınavlardaki payına göre ${scopeName} kapsamında tahmini puanın. Kesin not değildir; nereye çalışman gerektiğini gösterir.</p>
      ${ready ? `<ol class="freq-list">${ready}</ol>` : `<p class="muted">Tahmin için soru verisi yüklenemedi.</p>`}
      <div class="btn-row"><a class="btn ghost" href="#/sikcikan">Sık çıkan konular</a><a class="btn ghost" href="#/plan">Sınav planı</a></div>`;
  }
  function bindGrades() {
    const f = document.getElementById("grade-form");
    if (!f) return;
    const num = (inp) => { const v = inp.value.trim(); if (v === "") return null; const n = +v; return isFinite(n) ? clamp100(n) : null; };
    const paint = () => {
      f.querySelectorAll("[data-row]").forEach((tr) => {
        const vize = num(tr.querySelector("[name=vize]")), fin = num(tr.querySelector("[name=final]"));
        const needCell = tr.querySelector("[data-need]"), totCell = tr.querySelector("[data-total]");
        // Gerçek vize girilmediyse deneme vizesinin tahmini puanı kullanılır (etiketle belirtilir).
        const sim = tr.querySelector("[name=vize]").dataset.tahmin;
        const est = vize === null && sim !== undefined;
        if (vize === null && !est) needCell.innerHTML = `<span class="muted">vizeyi gir</span>`;
        else if (est) {
          const need = needFinal(+sim, GRADING.passMin);
          needCell.innerHTML = need > 100 ? `<b class="bad">100 de yetmiyor</b><small>deneme vizesine göre</small>` : `<b>${Math.max(0, need)}</b><small>deneme vizesine göre</small>`;
        } else {
          const need = Math.max(0, needFinal(vize, GRADING.passMin));
          const n50 = needFinal(vize, 50), n70 = needFinal(vize, 70);
          needCell.innerHTML = need > 100 ? `<b class="bad">100 de yetmiyor</b>`
            : `<b>${need}</b><small>50 için ${n50 > 100 ? "yetmez" : Math.max(0, n50)} · 70 için ${n70 > 100 ? "yetmez" : Math.max(0, n70)}</small>`;
        }
        if (vize === null || fin === null) totCell.textContent = "-";
        else {
          const t = successNote(vize, fin);
          totCell.innerHTML = `<b class="${t >= GRADING.passMin ? "good" : "bad"}">${t.toFixed(1).replace(".", ",")}</b><small>${t >= GRADING.passMin ? "geçer" : "kalır"}</small>`;
        }
      });
    };
    f.addEventListener("input", () => {
      const grades = study.grades || (study.grades = {});
      f.querySelectorAll("[data-row]").forEach((tr) => {
        const vize = num(tr.querySelector("[name=vize]")), fin = num(tr.querySelector("[name=final]"));
        const old = grades[tr.dataset.row] || {};
        const keep = old.tahmin ? { tahmin: old.tahmin } : {};
        // Karneden gelen vize (kv) elle değiştirilmedikçe karneye bağlı kalır.
        if (old.kv && vize === old.vize) keep.kv = 1;
        if (vize === null && fin === null && !old.tahmin) delete grades[tr.dataset.row];
        else grades[tr.dataset.row] = Object.assign(keep, vize === null ? {} : { vize }, fin === null ? {} : { final: fin });
      });
      saveStudy();
      paint();
    });
    paint();
    const nf = document.getElementById("net-form"), out = document.getElementById("net-out");
    nf.addEventListener("input", () => {
      const d = Math.max(0, +nf.d.value || 0), y = Math.max(0, +nf.y.value || 0);
      if (d + y > GRADING.questions) { out.textContent = `Doğru ve yanlış toplamı ${GRADING.questions}'yi geçemez.`; return; }
      const r = netScore(d, y);
      out.innerHTML = `Net <b>${r.net.toFixed(2).replace(".", ",")}</b> · puan <b>${Math.round(r.puan)}</b> · ${GRADING.questions - d - y} boş`;
    });
  }

  // ---- #/karne: vize karnesi ---------------------------------------------------------
  // Öğrenci gerçek vizede işaretlediği cevapları girer; anahtar varsa D/Y/B, net ve puan çıkar.
  // Anahtar iki yerden gelir: dönemin vizesi çıkmış soru arşivine (past_exams) eklenmişse oradan
  // (o zaman ünite dökümü ve Hatalarım'a ekleme de açılır), yoksa öğrencinin AÖF'ten yazdığı anahtardan.
  //   study.karne[examId][slug] = { g: "A"|"B", a: "AB-?…" (? işaretlenmedi, - boş), k: "elle anahtar", rec: arşiv exam_id, t }
  // Puan not hesaplayıcıya vize olarak yazılır (grades[slug].kv = karneden geldi); elle girilmiş vize ezilmez.
  const KARNE_LETTERS = ["A", "B", "C", "D", "E"];
  function karneExam() {
    const vizes = EXAMS.filter((e) => e.scope === "vize");
    const past = vizes.filter((e) => daysUntil(e.date) <= 0);
    return past[past.length - 1] || vizes[0] || null;
  }
  // "2026-guz-vize" (5 Aralık 2026) → arşivde year "2026-2027", term "guz" olan vize oturumları.
  function karneSessions(exam, slug) {
    if (!exam) return [];
    const y = +exam.date.slice(0, 4), m = +exam.date.slice(5, 7);
    const year = m >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
    const term = /bahar/.test(exam.id) ? "bahar" : /yaz/.test(exam.id) ? "yaz" : "guz";
    return pastFor(slug).filter((s) => s.year === year && String(s.term || "guz") === term && /vize/.test(s.exam_id));
  }
  const keyOf = (q) => q.correct || ((q.options || []).find((o) => o.isCorrect) || {}).key || "";
  // Okuma kayıt oluşturmaz: boş karneler yedeğe ve depoya girmesin.
  const karneGet = (examId, slug) => ((study.karne || {})[examId] || {})[slug] || { g: "A", a: "", k: "", t: 0 };
  function karneRec(examId, slug) {
    const all = study.karne || (study.karne = {});
    const ex = all[examId] || (all[examId] = {});
    return ex[slug] || (ex[slug] = { g: "A", a: "", k: "", t: 0 });
  }
  // Seçili gruptaki arşiv oturumu (anahtarlıysa) ya da elle anahtar; ikisi de yoksa key boş.
  function karneSource(exam, slug, r) {
    const sessions = karneSessions(exam, slug);
    const s = sessions.find((x) => (x.group || "A") === r.g && (x.questions || []).some(keyOf));
    if (s) return { session: s, n: s.questions.length, key: s.questions.map(keyOf), groups: sessions.map((x) => x.group || "A") };
    const k = String(r.k || "").toUpperCase().replace(/[^A-E]/g, "");
    return { session: null, n: GRADING.questions, key: k ? k.split("") : [], groups: sessions.map((x) => x.group || "A") };
  }
  function karneScore(src, r) {
    let d = 0, y = 0, b = 0, unset = 0;
    const units = new Map(), wrong = [];
    for (let i = 0; i < src.n; i++) {
      const a = (r.a || "")[i] || "?", k = src.key[i];
      if (a === "?") { unset++; continue; }
      const q = src.session ? src.session.questions[i] : null;
      const u = q && q.unit ? q.unit : 0;
      const row = units.get(u) || units.set(u, { unit: u, d: 0, y: 0, b: 0 }).get(u);
      if (!k) continue;
      if (a === "-") { b++; row.b++; if (q) wrong.push(i); }
      else if (a === k) { d++; row.d++; }
      else { y++; row.y++; if (q) wrong.push(i); }
    }
    return Object.assign({ d, y, b, unset, units: [...units.values()].sort((p, q) => (p.unit || 99) - (q.unit || 99)), wrong, scored: !!src.key.length }, netScore(d, y));
  }

  function viewKarne() {
    const exam = karneExam();
    if (!exam) return `<p class="eyebrow">Vize karnem</p><h1>Vize karnem</h1><p class="muted">Takvimde vize yok.</p>`;
    const days = daysUntil(exam.date);
    const cards = COURSES.map((c) => {
      const r = karneGet(exam.id, c.slug);
      const src = karneSource(exam, c.slug, r);
      const groups = Array.from(new Set(["A", "B"].concat(src.groups)));
      const rows = Array.from({ length: src.n }, (_, i) => {
        const a = (r.a || "")[i] || "?";
        const opts = KARNE_LETTERS.concat("-").map((L) => `<label class="kn-opt"><input type="radio" name="${esc(c.slug)}-${i}" value="${L}"${a === L ? " checked" : ""}><span>${L === "-" ? "Boş" : L}</span></label>`).join("");
        return `<li class="kn-row" data-i="${i}"><b class="kn-n">${i + 1}</b><span class="kn-opts">${opts}</span><span class="kn-mark" data-mark aria-hidden="true"></span></li>`;
      }).join("");
      return `<section class="desk-card kn-card" data-karne="${esc(c.slug)}">
        <h2 class="kn-title">${esc(c.subject)}</h2>
        <div class="kn-head">
          <label>Kitapçık <select name="g">${groups.map((g) => `<option value="${g}"${r.g === g ? " selected" : ""}>${g} grubu</option>`).join("")}</select></label>
          <p class="muted small" data-src></p>
        </div>
        <label class="kn-key" data-keybox${src.session ? " hidden" : ""}>Cevap anahtarı <input type="text" name="k" inputmode="text" autocapitalize="characters" spellcheck="false" maxlength="40" placeholder="ör. ACBDE BBAEC …" value="${esc(r.k || "")}"></label>
        <details class="kn-answers"${(r.a || "").replace(/\?/g, "") ? "" : " open"}><summary>Cevaplarım <span class="muted small" data-count></span></summary>
          <ol class="kn-list">${rows}</ol>
          <div class="btn-row"><button class="btn ghost sm-mini" type="button" data-clear>Cevapları temizle</button></div>
        </details>
        <div class="kn-out" data-out aria-live="polite"></div>
      </section>`;
    }).join("");
    return `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Vize karnem</p>
      <p class="eyebrow">Vize karnem</p><h1>${esc(exam.name || "Vize")} karnem</h1>
      <p class="lead muted">${days > 0 ? `Vize ${fmtDate(exam.date)} tarihinde. Sınavdan sonra buraya dön. ` : ""}Sınavda işaretlediğin cevapları gir; doğru, yanlış, boş ve puanını hemen gör. Puanın not hesaplayıcıya vize notu olarak yazılır.</p>
      <p class="muted small">AÖF soru kitapçıklarını ve cevap anahtarını sınavdan birkaç gün sonra yayımlıyor. Bu dönemin soruları siteye eklenince anahtar kendiliğinden gelir, ünite ünite dökümün çıkar ve yanlışlarını Hatalarım'a ekleyebilirsin. O zamana kadar anahtarı AÖF'ün sayfasından kendin yazabilirsin. Boş bıraktığın soruyu "Boş" diye işaretle. Puan, bütün sorular işaretlenince not hesaplayıcıya yazılır.</p>
      ${cards}
      <p class="muted small">Karne bu tarayıcıda saklanır ve <a href="#/cevrimdisi?b=yedek">yedek koduna</a> dahildir. Puan, AÖF kuralıyla hesaplanır: 4 yanlış 1 doğruyu götürür, net × ${(100 / GRADING.questions).toLocaleString("tr-TR")}.</p>
      <div class="btn-row"><a class="btn ghost" href="#/puan">Not hesaplayıcı</a><a class="btn ghost" href="#/hatalar">Hatalarım</a><a class="btn ghost" href="#/plan">Final planı</a></div>`;
  }

  function bindKarne() {
    const exam = karneExam();
    if (!exam) return;
    document.querySelectorAll("[data-karne]").forEach((box) => {
      const slug = box.dataset.karne;
      const paint = () => {
        const r = karneGet(exam.id, slug);
        const src = karneSource(exam, slug, r);
        const s = karneScore(src, r);
        box.querySelector("[data-keybox]").hidden = !!src.session;
        box.querySelector("[data-src]").textContent = src.session
          ? `Cevap anahtarı sitede: ${src.session.year} ${src.session.group || "A"} grubu, ${src.n} soru.`
          : src.key.length ? `Anahtarı sen girdin (${src.key.length} harf).` : "Bu dönemin cevap anahtarı sitede henüz yok.";
        const marked = src.n - s.unset;
        box.querySelector("[data-count]").textContent = `· ${marked}/${src.n} işaretli`;
        box.querySelectorAll(".kn-row").forEach((li) => {
          const i = +li.dataset.i, a = (r.a || "")[i] || "?", k = src.key[i];
          const st = a === "?" || !k ? "" : a === "-" ? "b" : a === k ? "d" : "y";
          li.dataset.st = st;
          li.querySelector("[data-mark]").textContent = st === "d" ? "✓" : st === "y" ? `✗ ${k}` : st === "b" ? `· ${k}` : "";
        });
        const out = box.querySelector("[data-out]");
        if (!s.scored) { out.innerHTML = `<p class="muted">Puanı görmek için cevap anahtarı gerekiyor.</p>`; return; }
        if (!marked) { out.innerHTML = `<p class="muted">Cevaplarını işaretledikçe puanın burada görünür.</p>`; return; }
        const puan = Math.round(s.puan);
        const g = (study.grades || {})[slug] || {};
        let gradeNote = "";
        if (s.unset) {
          gradeNote = `Bu şimdilik puan. ${s.unset} soru daha işaretleyince (hatırlamadıklarını "Boş" diye) not hesaplayıcıya vize olarak yazılır.`;
        } else if (g.vize == null || g.kv) {
          if (g.vize !== puan || !g.kv) {
            const grades = study.grades || (study.grades = {});
            grades[slug] = Object.assign({}, g, { vize: puan, kv: 1 });
            saveStudy();
          }
          const need = needFinal(puan, GRADING.passMin);
          gradeNote = `Not hesaplayıcıya vize <b>${puan}</b> yazıldı. Geçmek için finalde en az <b>${need > 100 ? "100'den fazla" : Math.max(0, need)}</b> gerekiyor.`;
        } else {
          gradeNote = `Not hesaplayıcıda elle girdiğin vize <b>${g.vize}</b> duruyor. <button class="btn ghost sm-mini" type="button" data-usegrade>Karnedeki ${puan} ile değiştir</button>`;
        }
        const unitRows = src.session && s.units.length
          ? `<table class="transcript unit-table kn-units"><thead><tr><th>Ünite</th><th>D</th><th>Y</th><th>B</th><th></th></tr></thead><tbody>${s.units.map((u) => `<tr><td>${u.unit ? `Ünite ${u.unit}` : "Ünitesi belirsiz"}</td><td>${u.d}</td><td>${u.y}</td><td>${u.b}</td><td>${u.unit && u.y + u.b ? `<a href="#/karisik?ders=${slug}&unite=${u.unit}&mod=alistirma">Çalış</a>` : ""}</td></tr>`).join("")}</tbody></table>`
          : "";
        const eid = src.session ? encodeURIComponent(src.session.exam_id) : "";
        const wrongLinks = src.session && s.wrong.length
          ? `<p class="small">Yanlış ve boşların: ${s.wrong.map((i) => `<a href="#/course/${slug}/past/${eid}?mod=rehber&soru=${i + 1}">${pastNo((src.session.questions || [])[i], i)}</a>`).join(" · ")}</p>`
          : "";
        const r2 = karneGet(exam.id, slug);
        const done = src.session && r2.rec === src.session.exam_id;
        const recBtn = src.session && s.wrong.length + s.d
          ? done ? `<p class="muted small">Cevapların tekrar kartlarına eklendi; yanlışların Hatalarım'da.</p>`
            : `<button class="btn sm-mini" type="button" data-rec>Yanlışlarımı Hatalarım'a ekle</button>`
          : "";
        out.innerHTML = `<p class="kn-score"><b>${puan}</b> puan <span class="muted">· ${s.d} doğru, ${s.y} yanlış, ${s.b} boş · net ${s.net.toFixed(2).replace(".", ",")}${s.unset ? ` · ${s.unset} soru işaretsiz` : ""}</span></p>
          <p class="small">${gradeNote}</p>${unitRows}${wrongLinks}${recBtn}`;
      };
      const save = () => { karneRec(exam.id, slug).t = Date.now(); saveStudy(); paint(); };
      box.addEventListener("change", (e) => {
        const t = e.target, r = karneRec(exam.id, slug);
        if (t.name === "g") { r.g = t.value; save(); route(); return; }
        const m = /-(\d+)$/.exec(t.name || "");
        if (t.type === "radio" && m) {
          const i = +m[1], arr = (r.a || "").padEnd(i + 1, "?").split("");
          arr[i] = t.value; r.a = arr.join("").replace(/\?+$/, "");
          save();
        }
      });
      box.addEventListener("input", (e) => { if (e.target.name === "k") { karneRec(exam.id, slug).k = e.target.value; save(); } });
      box.addEventListener("click", (e) => {
        const t = e.target;
        if (t.matches("[data-clear]")) {
          const r = karneRec(exam.id, slug); r.a = ""; save();
          box.querySelectorAll(".kn-row input").forEach((x) => { x.checked = false; });
          paint();
        } else if (t.matches("[data-usegrade]")) {
          const r = karneRec(exam.id, slug), s = karneScore(karneSource(exam, slug, r), r);
          const grades = study.grades || (study.grades = {});
          grades[slug] = Object.assign({}, grades[slug], { vize: Math.round(s.puan), kv: 1 });
          saveStudy(); paint();
        } else if (t.matches("[data-rec]")) {
          // Her işaretli soru bir kez tekrar kartına işlenir: doğru "İyi", yanlış ve boş "Tekrar".
          const r = karneRec(exam.id, slug), src = karneSource(exam, slug, r);
          if (!src.session || r.rec === src.session.exam_id) return;
          src.session.questions.forEach((q, i) => {
            const a = (r.a || "")[i] || "?", k = src.key[i];
            if (a === "?" || !k) return;
            recordAnswer(pastToQuiz(q, slug, src.session, i)._qid, a === k, undefined, "exam");
          });
          r.rec = src.session.exam_id; save();
        }
      });
      paint();
    });
  }

  // ---- analiz paneli (#/analiz) ---------------------------------------------------
  function accuracyOf(list) {
    let r = 0, w = 0;
    for (const c of list) { r += c.right || 0; w += c.wrong || 0; }
    return { r, w, n: r + w, p: r + w ? r / (r + w) : 0 };
  }
  // Günlük sütun (çözülen) + doğruluk çizgisi, saf SVG.
  function dailyChartSvg(days) {
    const W = 640, H = 200, P = { l: 30, r: 34, t: 14, b: 26 };
    const keys = Array.from({ length: days }, (_, i) => dayKey(addDays(Date.now(), i - days + 1)));
    const rows = keys.map((k) => study.days[k] || { n: 0, ok: 0 });
    const max = Math.max(5, ...rows.map((r) => r.n));
    const bw = (W - P.l - P.r) / days;
    const y = (v) => P.t + (H - P.t - P.b) * (1 - v / max);
    const yp = (p) => P.t + (H - P.t - P.b) * (1 - p);
    const bars = rows.map((r, i) => r.n ? `<rect class="ch-bar" x="${(P.l + i * bw + bw * 0.15).toFixed(1)}" y="${y(r.n).toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${(H - P.b - y(r.n)).toFixed(1)}"><title>${fmtDay(keys[i])}: ${r.n} soru, ${r.ok} doğru</title></rect>` : "").join("");
    const pts = rows.map((r, i) => (r.n ? `${(P.l + i * bw + bw / 2).toFixed(1)},${yp(r.ok / r.n).toFixed(1)}` : null)).filter(Boolean);
    const dots = rows.map((r, i) => (r.n ? `<circle class="ch-dot" cx="${(P.l + i * bw + bw / 2).toFixed(1)}" cy="${yp(r.ok / r.n).toFixed(1)}" r="2.6"/>` : "")).join("");
    const step = days <= 7 ? 1 : days <= 30 ? 5 : 15;
    const labels = keys.map((k, i) => ((days - 1 - i) % step === 0 ? `<text class="ch-lbl" x="${(P.l + i * bw + bw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${fmtDay(k).replace(/ (\S{3})\S*/, " $1")}</text>` : "")).join("");
    const total = rows.reduce((a, r) => a + r.n, 0);
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Son ${days} gün: toplam ${total} soru">
      <line class="ch-grid" x1="${P.l}" x2="${W - P.r}" y1="${y(max)}" y2="${y(max)}"/><line class="ch-grid" x1="${P.l}" x2="${W - P.r}" y1="${y(max / 2)}" y2="${y(max / 2)}"/><line class="ch-axis" x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}"/>
      <text class="ch-lbl" x="${P.l - 6}" y="${y(max) + 4}" text-anchor="end">${max}</text><text class="ch-lbl" x="${P.l - 6}" y="${y(max / 2) + 4}" text-anchor="end">${Math.round(max / 2)}</text>
      <text class="ch-lbl ch-acc" x="${W - P.r + 6}" y="${yp(1) + 4}">%100</text><text class="ch-lbl ch-acc" x="${W - P.r + 6}" y="${yp(0.5) + 4}">%50</text>
      ${bars}${pts.length > 1 ? `<polyline class="ch-line" points="${pts.join(" ")}"/>` : ""}${dots}${labels}
    </svg>
    <p class="chart-legend"><span class="lg-bar"></span> Çözülen soru <span class="lg-line"></span> Doğruluk</p>`;
  }
  function mockChartSvg(mocks) {
    const W = 640, H = 170, P = { l: 30, r: 12, t: 14, b: 22 };
    const n = mocks.length;
    const x = (i) => P.l + (n === 1 ? (W - P.l - P.r) / 2 : (i * (W - P.l - P.r)) / (n - 1));
    const y = (v) => P.t + (H - P.t - P.b) * (1 - v / 100);
    const pts = mocks.map((m, i) => `${x(i).toFixed(1)},${y(m.score).toFixed(1)}`);
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Deneme puanları: ${mocks.map((m) => Math.round(m.score)).join(", ")}">
      ${[0, 50, 100].map((v) => `<line class="ch-grid" x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ch-lbl" x="${P.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("")}
      ${n > 1 ? `<polyline class="ch-line" points="${pts.join(" ")}"/>` : ""}
      ${mocks.map((m, i) => `<circle class="ch-dot" cx="${x(i).toFixed(1)}" cy="${y(m.score).toFixed(1)}" r="4"><title>${fmtDay(dayKey(m.t))}: ${Math.round(m.score)} puan, net ${m.net.toFixed(2)}</title></circle>`).join("")}
    </svg>`;
  }

  function unitStats() {
    const bank = questionBank();
    const units = new Map();
    for (const [id, card] of Object.entries(study.cards)) {
      const x = bank.get(id);
      if (!x || !x.unit) continue;
      const k = x.slug + ":" + x.unit;
      if (!units.has(k)) units.set(k, { slug: x.slug, unit: x.unit, title: "", chapter: 0, cards: [] });
      const u = units.get(k);
      u.cards.push(card);
      if (!u.title && x.q.unitTitle) u.title = x.q.unitTitle;
      if (!u.chapter && Array.isArray(x.q.chapters) && x.q.chapters.length) u.chapter = x.q.chapters[0];
    }
    for (const u of units.values()) Object.assign(u, accuracyOf(u.cards), { open: u.cards.filter((c) => c.ok === false).length });
    return [...units.values()];
  }
  // Çizgi roman etkisi, okurun kendi verisiyle: çizgi romanı olan derslerde sınav tipi soruların (çıkmış vize,
  // final, ünite quiz'i; şerit soruları "z:" sayılmaz, onlar şeridin hemen ardından çözülür) doğruluğu,
  // çizgi romanlı ve çizgi romansız ünitelerde ayrı. Üniteler aynı zorlukta değil: bir ipucu, deney değil.
  const CZ_MIN = 20;
  function czEffect() {
    const bank = questionBank();
    const has = new Map(COURSES.filter((c) => (c.cizgi || []).length).map((c) => [c.slug, new Set(c.cizgi.map((u) => u.unite))]));
    const g = { y: [], n: [] };
    for (const [id, card] of Object.entries(study.cards)) {
      if (!["p", "f", "u"].includes(sourceOf(id))) continue;
      const x = bank.get(id), set = x && has.get(x.slug);
      if (!set || !x.unit) continue;
      g[set.has(x.unit) ? "y" : "n"].push(card);
    }
    return { y: accuracyOf(g.y), n: accuracyOf(g.n) };
  }
  function czEffectHtml() {
    if (!COURSES.some((c) => (c.cizgi || []).length)) return "";
    const { y, n } = czEffect();
    const head = `<h2>Çizgi roman işe yarıyor mu?</h2>`;
    if (y.n < CZ_MIN || n.n < CZ_MIN) return `${head}<p class="muted">Çizgi romanlı ve çizgi romansız ünitelerden en az ${CZ_MIN}'şer sınav sorusu çözünce burada ikisinin doğruluğunu karşılaştırırız. Şimdilik ${y.n} ve ${n.n} cevap var.</p>`;
    const d = Math.round((y.p - n.p) * 100);
    return `${head}<div class="kpi-grid">
        <div class="desk-card kpi"><span class="desk-k">Çizgi romanlı ünitelerde</span><b>${pct(y.p)}</b><span class="muted small">${y.n} cevap</span></div>
        <div class="desk-card kpi"><span class="desk-k">Çizgi romansız ünitelerde</span><b>${pct(n.p)}</b><span class="muted small">${n.n} cevap</span></div>
      </div>
      <p class="muted small">Yalnız sınav tipi sorular (çıkmış, final, ünite quiz'i) sayılır; şerit sonu soruları dışarıda. Fark ${d > 0 ? `+${d}` : d} puan. Üniteler aynı zorlukta olmadığı için bu bir ipucudur, kesin sonuç değil.</p>`;
  }
  const accClass = (p) => (p >= 0.8 ? "a4" : p >= 0.65 ? "a3" : p >= 0.5 ? "a2" : "a1");

  // "Emin misin?" isabeti: eminim / kararsızım / attım cevaplarının doğruluğu ve hâlâ açık "yanlış bildiklerin".
  function calibHtml(cards) {
    const cal = study.calib || {};
    const [sn, sk] = cal.s || [0, 0], [un, uk] = cal.u || [0, 0], [gn, gk] = cal.g || [0, 0];
    if (!sn && !un && !gn) return study.confOff ? "" : `<h2>Emin misin?</h2><p class="muted">Soruyu kontrol etmeden önce "Eminim", "Kararsızım" ya da "Attım" seçersen burada neyi bildiğini sandığını ve gerçekte bildiğini karşılaştırırız.</p>`;
    const sure = cards.filter(([, c]) => c.ok === false && c.cf === 1).length;
    return `<h2>Emin misin?</h2>
      <div class="kpi-grid">
        <div class="desk-card kpi"><span class="desk-k">"Eminim" dediklerin</span><b>${sn ? pct(sk / sn) : "-"}</b><span class="muted small">${sn} cevabın ${sk} tanesi doğru</span></div>
        <div class="desk-card kpi"><span class="desk-k">"Kararsızım" dediklerin</span><b>${un ? pct(uk / un) : "-"}</b><span class="muted small">${un} cevabın ${uk} tanesi doğru</span></div>
        <div class="desk-card kpi"><span class="desk-k">"Attım" dediklerin</span><b>${gn ? pct(gk / gn) : "-"}</b><span class="muted small">${gn} cevabın ${gk} tanesi doğru</span></div>
        <a class="desk-card kpi" href="#/hatalar"><span class="desk-k">Yanlış bildiklerin</span><b>${sure}</b><span class="muted small">emin olup yanlış yaptığın, henüz düzeltilmemiş soru</span></a>
      </div>
      <p class="muted small">${sn >= 10 && sk / sn < 0.8 ? "Emin olduğun cevapların beşte birinden fazlası yanlış: bazı konuları bildiğini sanıyorsun. Hatalarım'daki \"Emin olduğun hata\" sorularına öncelik ver." : "Emin olup yanılmak en verimli öğrenme anlarından biridir: doğrusunu okuyunca kalıcı düzelir."}</p>`;
  }

  // ---- #/zayif: zayıf kavram haritası ------------------------------------------------------
  // CourseGraph her bölüm kavramını o kavramı soran sorulara bağlar (graphx.js k[].q). Kavramın
  // zayıflığı, bu soruların cevap geçmişi (study.cards: doğru, yanlış, "eminken yanlış") ve kavram
  // destesindeki kartın unutulma sayısıyla (study.kcards lapses) hesaplanır:
  //   hata = yanlış + eminken yanlış + kart unutma, deneme = cevap + kart tekrarı,
  //   zayıflık = (hata + 1) / (deneme + 2)  (az veride aşırı uç değer çıkmasın diye)
  // Varsayılan olarak sınav planının kapsamındaki bölümler gösterilir.
  function conceptStats(k) {
    let right = 0, wrong = 0, sure = 0, seenQ = 0;
    for (const id of k.q || []) {
      const c = study.cards[id];
      if (!c) continue;
      seenQ++;
      right += c.right || 0;
      wrong += c.wrong || 0;
      sure += c.sw || 0;
    }
    const kc = (study.kcards || {})[kId(k.s, k.c, k.t)];
    const lapses = kc ? kc.lapses || 0 : 0, reps = kc ? kc.reps || 0 : 0;
    const err = wrong + sure + lapses, tries = right + wrong + reps;
    return { right, wrong, sure, lapses, reps, seenQ, tries, err, w: (err + 1) / (tries + 2) };
  }
  function viewZayif(query) {
    const plan = activePlan();
    const slug = bySlug[query.ders] ? query.ders : "";
    const all = query.tum === "1";
    const inScope = (k) => all || !plan || !plan.units[k.s] || plan.units[k.s].includes(k.c);
    const rows = CGX().k.filter((k) => bySlug[k.s] && (!slug || k.s === slug) && inScope(k)).map((k) => ({ k, st: conceptStats(k) }));
    const head = `<p class="crumbs"><a href="#/calisma">Çalışma masan</a> / Zayıf kavramlar</p>
      <p class="eyebrow">Zayıf kavram haritası</p><h1>Hangi kavramda zayıfsın?</h1>
      <p class="lead muted">Her bölüm kavramı, onu soran quiz ve çıkmış sınav sorularına bağlı. Bu soruların sonuçları, Eminim/Kararsızım/Attım işaretlerin ve kavram kartlarındaki unutmaların birleşip kavram başına bir zayıflık puanı oluşturur. ${plan && !all ? `${plan.scope === "vize" ? "Vize" : "Final"} planının kapsamı gösteriliyor. <a href="#/zayif?tum=1${slug ? `&ders=${slug}` : ""}">Tüm bölümleri göster</a>.` : plan ? `<a href="#/zayif${slug ? `?ders=${slug}` : ""}">Yalnızca plan kapsamı</a>.` : ""}</p>`;
    if (!CGX().k.length) return `${head}<p class="muted">Kavram haritası yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    const counts = {};
    rows.forEach((r) => (counts[r.k.s] = (counts[r.k.s] || 0) + 1));
    const chips = `<div class="chip-row filter-row">${chipLink(`#/zayif${all ? "?tum=1" : ""}`, !slug, "Tümü")}${COURSES.filter((c) => counts[c.slug] || c.slug === slug).map((c) => chipLink(`#/zayif?ders=${c.slug}${all ? "&tum=1" : ""}`, c.slug === slug, esc(c.subject))).join("")}</div>`;
    const tried = rows.filter((r) => r.st.tries >= 2 && r.st.err > 0).sort((a, b) => b.st.w - a.st.w || b.st.err - a.st.err);
    const strong = rows.filter((r) => r.st.tries >= 3 && r.st.err === 0).length;
    const untouched = rows.filter((r) => !r.st.tries && (r.k.q || []).length).sort((a, b) => (b.k.q || []).length - (a.k.q || []).length);
    const bank = questionBank();
    const line = (r) => {
      const { k, st } = r;
      const c = bySlug[k.s];
      const qs = (k.q || []).filter((id) => bank.has(id));
      const bits = [];
      if (st.right + st.wrong) bits.push(`${st.right}/${st.right + st.wrong} doğru`);
      if (st.sure) bits.push(`${st.sure} kez eminken yanlış`);
      if (st.lapses) bits.push(`kartı ${st.lapses} kez unutuldu`);
      return `<li>
        <div><a href="#/madde/${k.s}/${k.c}/${hashStr(String(k.t).trim())}"><b>${esc(k.t)}</b></a> <span class="muted">${esc(c.subject)} · ${k.c}. bölüm</span>${(k.f || []).length ? ` <span class="bc-chip bc-duzeltme">kartı kitapla çelişiyor</span>` : ""}
          <div class="muted small"><span class="acc-bar" style="--p:${Math.round((1 - st.w) * 100)}"><i></i></span> ${bits.join(" · ") || "veri az"}</div></div>
        <div class="weak-actions">${qs.length ? `<button class="btn sm-mini" type="button" data-zq="${esc(qs.join(","))}">Soruları çöz (${qs.length})</button>` : ""}<a class="btn ghost sm-mini" href="#/kavram?ders=${k.s}&bolum=${k.c}&calis=1">Kavram kartları</a><a class="btn ghost sm-mini" href="#/course/${k.s}/chapter/${k.c}">Konu</a>${(k.z || []).length ? `<a class="btn ghost sm-mini" href="#/course/${k.s}/cizgi/${k.z[0][0]}?p=s${k.z[0][1]}p${k.z[0][2]}">Çizgi romanda gör</a>` : ""}</div>
      </li>`;
    };
    return `${head}${chips}
      <div class="kpi-grid">
        <div class="desk-card kpi"><span class="desk-k">Zayıf kavram</span><b>${tried.length}</b><span class="muted small">hatası olan kavram</span></div>
        <div class="desk-card kpi"><span class="desk-k">Oturmuş</span><b>${strong}</b><span class="muted small">3+ denemede hatasız</span></div>
        <div class="desk-card kpi"><span class="desk-k">Hiç denenmedi</span><b>${untouched.length}</b><span class="muted small">sorusu olan kavram</span></div>
      </div>
      <div id="session" data-mode="kavram" hidden></div>
      <h2>En zayıf kavramlar</h2>
      ${tried.length ? `<ol class="weak-list">${tried.slice(0, 25).map(line).join("")}</ol>` : `<p class="muted">Henüz hatalı kavram yok. Soru çözdükçe ve kavram kartlarını tekrar ettikçe burada en zayıf kavramların sıralanır.</p>`}
      ${untouched.length ? `<h2>Hiç denemediğin kavramlar</h2><p class="muted small">Bu kavramları soran sorular var ama henüz hiçbirini çözmedin.</p><ol class="weak-list">${untouched.slice(0, 15).map(line).join("")}</ol>` : ""}`;
  }
  function bindZayif() {
    document.querySelectorAll("[data-zq]").forEach((b) => {
      b.onclick = () => {
        const s = document.getElementById("session");
        s.dataset.ids = b.dataset.zq;
        s.hidden = false;
        runSession(s);
        s.scrollIntoView({ block: "start" });
      };
    });
  }

  function viewAnalysis(query) {
    const range = [7, 30, 90].includes(+query.gun) ? +query.gun : 30;
    const cards = Object.entries(study.cards).filter(([id]) => bySlug[courseOfId(id)]);
    const all = accuracyOf(cards.map(([, c]) => c));
    if (!all.n) {
      return `<p class="eyebrow">Analiz</p><h1>Gelişim paneli</h1>
        <div class="desk-card empty-state"><h3>Henüz veri yok</h3><p class="muted">Soru çözdükçe burada derslere ve ünitelere göre doğruluk, zayıf konular ve gelişim grafikleri oluşur.</p>
        <div class="btn-row"><a class="btn" href="#/karisik">Karışık test çöz</a><a class="btn ghost" href="#/tekrar">Tekrar et</a></div></div>`;
    }
    const keys = Array.from({ length: range }, (_, i) => dayKey(addDays(Date.now(), -i)));
    const inRange = keys.map((k) => study.days[k]).filter(Boolean);
    const rN = inRange.reduce((a, r) => a + r.n, 0), rOk = inRange.reduce((a, r) => a + r.ok, 0);
    const activeDays = keys.filter(isActive).length;
    const mature = cards.filter(([, c]) => c.s >= 21).length;
    const units = unitStats();
    const weakest = units.filter((u) => u.n >= 3).sort((a, b) => a.p - b.p || b.open - a.open).slice(0, 10);
    const perCourse = COURSES.map((c) => {
      const cs = cards.filter(([id]) => courseOfId(id) === c.slug).map(([, x]) => x);
      const bankN = [...questionBank().values()].filter((x) => x.slug === c.slug).length;
      return { c, ...accuracyOf(cs), seen: cs.length, bankN, open: cs.filter((x) => x.ok === false).length, lv: { m: cs.filter((x) => x.s >= 21).length, y: cs.filter((x) => x.ok !== false && x.s >= 3 && x.s < 21).length } };
    }).filter((r) => r.seen);
    const bySource = MIX_SOURCES.map(([k, label]) => ({ label, ...accuracyOf(cards.filter(([id]) => sourceOf(id) === k).map(([, c]) => c)) })).filter((s) => s.n);
    const mocks = (study.mocks || []).slice(-20);
    const tabs = [7, 30, 90].map((d) => chipLink(`#/analiz?gun=${d}`, d === range, `${d} gün`)).join("");
    const week = Array.from({ length: 7 }, (_, i) => study.days[dayKey(addDays(Date.now(), i - 6))] || { n: 0, ok: 0 });
    const wN = week.reduce((a, r) => a + r.n, 0), wOk = week.reduce((a, r) => a + r.ok, 0), wActive = week.filter((r) => r.n).length;
    const printReport = `<section class="print-only week-report"><h2>Haftalık rapor</h2>
      <p>${fmtDay(dayKey(addDays(Date.now(), -6)))} – ${fmtDay(dayKey(Date.now()))}: ${wN} soru, doğruluk ${wN ? pct(wOk / wN) : "-"}, ${wActive}/7 aktif gün, ${cards.length} kart (${mature} oturmuş).</p></section>`;
    return `<p class="eyebrow">Analiz</p><h1>Gelişim paneli</h1>
      <p class="lead muted">Hangi derste ve ünitede güçlü, nerede zayıf olduğunu gör; zayıf konulara tek dokunuşla karışık test başlat. Sınavda neyin çok sorulduğunu <a href="#/sikcikan">sık çıkan konular</a> sayfasında görebilirsin.</p>
      ${printReport}
      <div class="chip-row filter-row">${tabs}</div>
      <div class="kpi-grid">
        <div class="desk-card kpi"><span class="desk-k">Çözülen soru</span><b>${rN}</b><span class="muted small">son ${range} gün · toplam ${all.n}</span></div>
        <div class="desk-card kpi"><span class="desk-k">Doğruluk</span><b>${rN ? pct(rOk / rN) : "-"}</b><span class="muted small">son ${range} gün · genel ${pct(all.p)}</span></div>
        <div class="desk-card kpi"><span class="desk-k">Aktif gün</span><b>${activeDays}/${range}</b><span class="muted small">günde ort. ${activeDays ? Math.round(rN / activeDays) : 0} soru</span></div>
        <div class="desk-card kpi"><span class="desk-k">Oturmuş bilgi</span><b>${mature}</b><span class="muted small">${cards.length} karttan, 3+ hafta aralıklı</span></div>
      </div>
      <section class="desk-card chart-card"><h3>Günlük çalışma ve doğruluk</h3>${dailyChartSvg(range)}</section>
      <h2>En zayıf 10 konu</h2>
      <p class="muted small">Kavram düzeyinde görmek için <a href="#/zayif">zayıf kavram haritası</a>.</p>
      ${weakest.length ? `<ol class="weak-list">${weakest.map((u) => `<li>
          <div><b>${esc(bySlug[u.slug].subject)} · Ünite ${u.unit}</b>${u.title ? ` <span class="muted">${esc(u.title)}</span>` : ""}
            <div class="muted small"><span class="acc-bar" style="--p:${Math.round(u.p * 100)}"><i></i></span> ${pct(u.p)} doğru · ${u.n} cevap · ${u.open} açık hata</div></div>
          <div class="weak-actions"><a class="btn sm-mini" href="#/karisik?ders=${u.slug}&unite=${u.unit}&mod=alistirma">Bu üniteden test</a>${u.chapter || u.unit <= bySlug[u.slug].chapters.length ? `<a class="btn ghost sm-mini" href="#/course/${u.slug}/chapter/${u.chapter || u.unit}">Konu anlatımı</a>` : ""}</div>
        </li>`).join("")}</ol>` : `<p class="muted">Zayıf konu çıkarmak için ünite başına en az 3 cevap gerekiyor.</p>`}
      <h2>Derslere göre</h2>
      <div class="table-wrap"><table class="transcript"><thead><tr><th>Ders</th><th>Görülen soru</th><th>Doğruluk</th><th>Açık hata</th><th>Kart durumu</th></tr></thead><tbody>
        ${perCourse.map((r) => `<tr><td><a href="#/course/${r.c.slug}">${esc(r.c.subject)}</a></td>
          <td>${r.seen}<span class="muted small"> / ${r.bankN}</span></td>
          <td><span class="acc-bar" style="--p:${Math.round(r.p * 100)}"><i></i></span> ${pct(r.p)}</td>
          <td>${r.open ? `<a href="#/hatalar?ders=${r.c.slug}">${r.open}</a>` : 0}</td>
          <td><span class="stack-bar" role="img" aria-label="${r.lv.m} oturmuş, ${r.lv.y} pekişiyor, ${r.seen - r.lv.m - r.lv.y} öğreniliyor"><i class="m" style="flex:${r.lv.m}"></i><i class="y" style="flex:${r.lv.y}"></i><i class="l" style="flex:${r.seen - r.lv.m - r.lv.y}"></i></span></td></tr>`).join("")}
      </tbody></table></div>
      <p class="muted small"><span class="lg-sq m"></span> oturmuş <span class="lg-sq y"></span> pekişiyor <span class="lg-sq l"></span> öğreniliyor</p>
      <h2>Ünite haritası</h2>
      <p class="muted">Her kutu bir ünite; renk doğruluk oranını gösterir. Kutuya dokununca o üniteden test başlar.</p>
      ${perCourse.map((r) => {
        const us = units.filter((u) => u.slug === r.c.slug).sort((a, b) => a.unit - b.unit);
        if (!us.length) return "";
        return `<div class="unit-map"><h3>${esc(r.c.subject)}</h3><div class="unit-grid">${us.map((u) => `<a class="unit-cell ${accClass(u.p)}" href="#/karisik?ders=${u.slug}&unite=${u.unit}&mod=alistirma" title="${esc(u.title)}"><b>${u.unit}</b><span>${pct(u.p)}</span><small>${u.n} cevap</small></a>`).join("")}</div></div>`;
      }).join("")}
      <p class="muted small acc-legend"><span class="unit-cell a1"></span> %50 altı <span class="unit-cell a2"></span> %50-65 <span class="unit-cell a3"></span> %65-80 <span class="unit-cell a4"></span> %80 üstü</p>
      ${czEffectHtml()}
      ${calibHtml(cards)}
      ${bySource.length > 1 ? `<h2>Kaynağa göre</h2><div class="week-grid">${bySource.map((s) => `<div class="stat"><b>${pct(s.p)}</b><span>${esc(s.label)} · ${s.n} cevap</span></div>`).join("")}</div>` : ""}
      <h2>Deneme sınavları</h2>
      ${mocks.length ? `<section class="desk-card chart-card">${mockChartSvg(mocks)}<p class="desk-meta">Son ${mocks.length} deneme · en yüksek ${Math.round(Math.max(...mocks.map((m) => m.score)))} puan · ortalama ${Math.round(mocks.reduce((a, m) => a + m.score, 0) / mocks.length)} puan</p></section>`
        : `<p class="muted">Henüz deneme sınavı çözmedin. <a href="#/karisik?mod=deneme">AÖF formatında bir deneme başlat</a>.</p>`}`;
  }

