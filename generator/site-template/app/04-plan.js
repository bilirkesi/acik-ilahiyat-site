  // ---- #/plan: sınav geri sayımı ve günlük plan ------------------------------------
  // Sınav tarihleri university.json "exams" listesinden gelir; öğrenci kendi tarihini de girebilir.
  // Plan kalan güne göre her gün yeniden hesaplanır: kapsamdaki okunmamış bölümler son haftadan önce
  // bitecek şekilde günlere bölünür, hiç çözülmemiş sorular sınav gününe kadar dağıtılır, son hafta
  // deneme sınavı önerilir. Vize kapsamı varsayılan olarak ünitelerin ilk yarısı, final tümüdür.
  //   study.plan = { exam: id | "ozel" | "kapali", date, name, scope: "vize"|"final", units: { slug: [n] }, courses: [slug] | null }
  const EXAMS = (Array.isArray(U.exams) ? U.exams : []).filter((e) => e && /^\d{4}-\d{2}-\d{2}$/.test(e.date));
  const parseDay = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d).getTime(); };
  const daysUntil = (s) => Math.round((parseDay(s) - dayStart(Date.now())) / DAY_MS);
  const fmtDate = (s) => { const t = parseDay(s); return `${fmtDay(dayKey(t))} ${new Date(t).getFullYear()}`; };
  const unitCount = (c) => c.chapters.length;
  // Vize: courses.json vize_chapters (c.vizeChapters) varsa o, yoksa bölümlerin ilk yarısı. Final: hepsi.
  const defaultUnits = (c, scope) => scope === "vize" && Array.isArray(c.vizeChapters) && c.vizeChapters.length
    ? c.vizeChapters.slice()
    : Array.from({ length: scope === "vize" ? Math.ceil(unitCount(c) / 2) : unitCount(c) }, (_, i) => i + 1);
  const nextPreset = () => EXAMS.find((e) => daysUntil(e.end || e.date) >= 0) || null;

  // Geçerli plan: kayıtlı seçim, yoksa takvimdeki ilk yaklaşan sınav. Geçmiş sınav seçiliyse bir sonrakine geçer.
  function activePlan() {
    const p = study.plan || {};
    if (p.exam === "kapali") return null;
    let exam = p.exam === "ozel" ? (p.date ? { id: "ozel", name: p.name || "Sınavım", date: p.date, scope: p.scope || "vize" } : null) : EXAMS.find((e) => e.id === p.exam);
    if (exam && exam.id !== "ozel" && daysUntil(exam.end || exam.date) < 0) exam = null;
    if (!exam) exam = nextPreset();
    if (!exam) return null;
    const scope = exam.id === "ozel" || exam.id === p.exam ? p.scope || exam.scope || "vize" : exam.scope || "vize";
    const courses = (Array.isArray(p.courses) && p.courses.length ? p.courses : studyCourses()).filter((s) => bySlug[s]);
    const units = {};
    for (const slug of courses) {
      const c = bySlug[slug];
      const saved = exam.id === p.exam && p.units && Array.isArray(p.units[slug]) ? p.units[slug].filter((n) => n >= 1 && n <= unitCount(c)) : null;
      units[slug] = saved && saved.length ? saved : defaultUnits(c, scope);
    }
    return { exam, scope, courses, units, days: Math.max(0, daysUntil(exam.date)), saved: !!p.exam }; // çok günlü sınavın 2. günü de "sınav bugün"
  }

  // Bir soru plan kapsamında mı? Ünitesi bilinmeyen çıkmış vize soruları her zaman, final soruları finalde sayılır.
  function inPlanScope(plan, x, id) {
    if (!plan.units[x.slug]) return false;
    const u = x.unit || 0;
    if (u) return plan.units[x.slug].includes(u);
    return sourceOf(id) === "p" || plan.scope === "final";
  }

  // Okuma planı: kapsamdaki okunmamış bölümler, derslere sırayla dağıtılarak. Soru bankası gerektirmez.
  function planReading(plan) {
    const today = study.days[todayKey()] || { n: 0, read: 0 };
    const lists = plan.courses.map((slug) => {
      const read = readSet(slug);
      return plan.units[slug].filter((n) => !read.has(n)).map((n) => ({ slug, n }));
    });
    const unread = [];
    for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) unread.push(l[i]);
    const days = Math.max(0, plan.days);
    // Son hafta (uzun planlarda) ya da son iki gün tekrara ayrılır; okuma ondan önce biter.
    const buffer = days > 14 ? 7 : days > 4 ? 2 : 0;
    const readDays = Math.max(1, days - buffer);
    const readToday = Math.min(today.read || 0, unread.length + (today.read || 0));
    const perDay = Math.ceil((unread.length + readToday) / readDays);
    const toRead = days > buffer || !buffer ? unread.slice(0, Math.max(0, perDay - readToday)) : unread.slice(0, 2);
    const mockToday = (study.mocks || []).some((m) => dayKey(m.t) === todayKey());
    return { unread, toRead, perDay, readToday, buffer, days, mockToday, done: today.n || 0, rev: today.rev || 0 };
  }

  function planNumbers(plan) {
    const bank = questionBank();
    const now = Date.now();
    const r = planReading(plan);
    const days = r.days;
    const perCourse = {};
    let unseen = 0, due = 0, seen = 0, total = 0, ok = 0, answered = 0, firstToday = 0;
    for (const [id, x] of bank) {
      if (!inPlanScope(plan, x, id)) continue;
      const pc = perCourse[x.slug] || (perCourse[x.slug] = { total: 0, seen: 0, ok: 0, answered: 0 });
      const card = study.cards[id];
      total++; pc.total++;
      if (!card) { unseen++; continue; }
      seen++; pc.seen++;
      const a = (card.right || 0) + (card.wrong || 0);
      ok += card.right || 0; answered += a; pc.ok += card.right || 0; pc.answered += a;
      if (card.due <= now) due++;
      if (card.reps === 1 && dayKey(card.last) === todayKey()) firstToday++;
    }
    // Hedef gün başındaki duruma göre sabit kalsın: bugün ilk kez çözülenler ve bugünkü tekrarlar geri eklenir.
    const fresh = Math.ceil((unseen + firstToday) / Math.max(1, days));
    const target = Math.min(150, Math.max(study.goal, due + r.rev + fresh));
    const weak = unitStats()
      .filter((u) => plan.units[u.slug] && plan.units[u.slug].includes(u.unit) && u.cards.length >= 3 && u.acc < 0.7)
      .sort((a, b) => a.acc - b.acc)[0] || null;
    return Object.assign(r, { unseen, due, seen, total, ok, answered, fresh, target, weak, perCourse });
  }

  const planVerb = (plan) => (plan.days === 0 ? "bugün" : plan.days === 1 ? "yarın" : `${plan.days} gün kaldı`);
  const examShort = (e) => e.name.replace(/\s*\(.*\)$/, "");

  // Ana sayfa şeridi ve çalışma masası için kısa geri sayım kartı.
  function planCardHtml() {
    const plan = activePlan();
    if (!plan) return "";
    const k = planReading(plan);
    const due = dueCards().filter(([id]) => plan.units[courseOfId(id)]).length;
    const tasks = [];
    if (k.toRead.length) tasks.push(`${k.toRead.length} bölüm oku`);
    else if (k.unread.length && k.readToday) tasks.push("bugünkü okuma tamam");
    if (due) tasks.push(`${due} tekrar`);
    if (plan.days <= 7) tasks.push(k.mockToday ? "deneme tamam" : "1 deneme sınavı");
    if (!tasks.length) tasks.push(k.done >= study.goal ? "hedef tamam" : `${study.goal - k.done} soru çöz`);
    return `<a class="desk-card plan-card" href="#/plan">
      <div class="plan-count"><b>${plan.days}</b><span>${plan.days === 0 ? "sınav bugün" : "gün kaldı"}</span></div>
      <div>
        <span class="desk-k">${esc(plan.exam.name)} · ${fmtDate(plan.exam.date)}</span>
        <p class="plan-today"><b>Bugünün işi:</b> ${esc(tasks.join(", "))}</p>
        <p class="desk-meta">${plan.scope === "vize" ? "Vize" : "Final"} kapsamında ${k.unread.length ? `${k.unread.length} okunmamış bölüm` : "okunmamış bölüm kalmadı"}</p>
      </div>
      <span class="btn">Planı aç</span>
    </a>`;
  }

  function planTaskHtml(done, title, body, cta) {
    return `<li class="plan-task${done ? " done" : ""}"><span class="plan-check" aria-hidden="true">${done ? "✓" : ""}</span><div><b>${title}</b>${body ? `<p class="muted">${body}</p>` : ""}</div>${cta || ""}</li>`;
  }

  function viewSon72() {
    const plan = activePlan();
    const cards = Object.values(study.cards);
    const wrong = cards.filter((c) => c.ok === false).length;
    const due = dueCards().length;
    const steps = [
      ...(COURSES.some((c) => (c.cizgi || []).length) ? [{ href: "#/sontur", t: "Son Tur", d: "20 dakikada tek kurallar, tuzaklar ve tek bakışta özetler" }] : []),
      { href: "#/hatalar", t: "Hataları kapat", d: wrong ? `${wrong} soru hâlâ yanlış` : "Açık hata yok" },
      { href: "#/tekrar", t: "Tekrar oturumu", d: due ? `${due} kart sırada` : "Tekrar bekleyen kart yok" },
      { href: "#/sikcikan", t: "Sık çıkan konular", d: "Geçmiş sınav ağırlığına göre" },
      { href: "#/deneme", t: "Bir deneme çöz", d: "Vize kapsamından kısa sınav" },
    ];
    const head = `<p class="crumbs"><a href="#/calisma">Çalışma masan</a> / Son 72 saat</p>
      <p class="eyebrow">Sınav haftası</p><h1>Son 72 saat</h1>
      <p class="lead muted">${plan ? `${esc(plan.exam.name)} · ${plan.days <= 0 ? "sınav bugün" : `${plan.days} gün kaldı`}. ` : ""}Yeni konu yok: kapatılacak hatalar, tekrar kartları ve kısa bir deneme.</p>`;
    return `${head}<ol class="son72">${steps.map((s, i) => `<li><a href="${s.href}"><span class="son72-n" aria-hidden="true">${i + 1}</span><span><b>${esc(s.t)}</b><span class="muted"> ${esc(s.d)}</span></span></a></li>`).join("")}</ol>`;
  }

  function viewPlan() {
    const plan = activePlan();
    const p = study.plan || {};
    const sel = p.exam === "kapali" ? "kapali" : plan ? plan.exam.id : "ozel";
    const upcoming = EXAMS.filter((e) => daysUntil(e.end || e.date) >= 0);
    const form = `<h2>Sınavın</h2>
      <form class="desk-card mix-form plan-form" id="plan-form">
        <label>Sınav
          <select name="exam">
            ${upcoming.map((e) => `<option value="${esc(e.id)}"${sel === e.id ? " selected" : ""}>${esc(e.name)} · ${fmtDate(e.date)}</option>`).join("")}
            <option value="ozel"${sel === "ozel" ? " selected" : ""}>Kendi tarihimi gireceğim</option>
            <option value="kapali"${sel === "kapali" ? " selected" : ""}>Plan kapalı</option>
          </select>
        </label>
        <div class="plan-own" ${sel === "ozel" ? "" : "hidden"}>
          <label>Sınav adı <input name="ename" type="text" maxlength="60" value="${esc(p.name || "")}" placeholder="Örneğin bütünleme"></label>
          <label>Tarih <input name="date" type="date" value="${esc(p.exam === "ozel" ? p.date || "" : "")}" min="${todayKey()}"></label>
        </div>
        ${plan ? `<fieldset class="seg"><legend>Kapsam</legend>
          <label class="seg-opt"><input type="radio" name="scope" value="vize"${plan.scope === "vize" ? " checked" : ""}><span><b>Vize</b><small>Varsayılan: ünitelerin ilk yarısı${COURSES.some((c) => c.vizeChapters) ? ` (${COURSES.filter((c) => c.vizeChapters).map((c) => `${esc(c.subject)}: ${c.vizeChapters.length === c.chapters.length ? "tüm bölümler" : c.vizeChapters.join(", ")}`).join("; ")}, çıkmış vizelere göre)` : ""}</small></span></label>
          <label class="seg-opt"><input type="radio" name="scope" value="final"${plan.scope === "final" ? " checked" : ""}><span><b>Final</b><small>Tüm üniteler</small></span></label>
        </fieldset>
        <fieldset><legend>Dersler</legend><div class="chk-row">
          ${COURSES.map((c) => `<label class="chk-chip"><input type="checkbox" name="course" value="${esc(c.slug)}"${plan.courses.includes(c.slug) ? " checked" : ""}><span>${esc(c.subject)}</span></label>`).join("")}
        </div></fieldset>
        <details class="plan-units"><summary>Kapsamdaki üniteleri düzenle</summary>
          ${plan.courses.map((slug) => {
            const c = bySlug[slug];
            return `<fieldset><legend>${esc(c.subject)}</legend><div class="chk-row">${c.chapters.map((ch, i) => `<label class="chk-chip" title="${esc(ch.title)}"><input type="checkbox" name="u:${esc(slug)}" value="${i + 1}"${plan.units[slug].includes(i + 1) ? " checked" : ""}><span>Ünite ${i + 1}</span></label>`).join("")}</div></fieldset>`;
          }).join("")}
          <p class="muted small">AÖF her dönem sınav kapsamını duyurur; farklıysa buradan düzelt. Ünite numaraları ders kitabıyla aynıdır.</p>
        </details>` : ""}
      </form>`;
    const head = `<p class="crumbs"><a href="#/calisma">Çalışma masası</a> / Sınav planı</p>
      <p class="eyebrow">Sınav planı</p>`;
    if (!plan) {
      return `${head}<h1>Sınavına kaç gün kaldı?</h1>
        <p class="lead muted">Sınav tarihini seç; kalan güne göre her gün ne okuyacağını ve kaç soru çözeceğini planlayalım.</p>${form}`;
    }
    const k = planNumbers(plan);
    const e = plan.exam;
    const readList = k.toRead.map(({ slug, n }) => `<li><a href="#/course/${slug}/chapter/${n}">${esc(bySlug[slug].subject)} · ${n}. bölüm: ${esc(bySlug[slug].chapters[n - 1].title)}</a></li>`).join("");
    const qLeft = Math.max(0, k.target - k.done);
    const tasks = [];
    tasks.push(k.unread.length
      ? planTaskHtml(!k.toRead.length, k.toRead.length ? `${k.toRead.length} bölüm oku` : "Bugünün okuması tamam",
        k.toRead.length ? `Okuduğun bölümü sayfanın sonundaki "Okudum" düğmesiyle işaretle. Notları dinleyerek de çalışabilirsin.<ol class="plan-read">${readList}</ol>` : `Kapsamda ${k.unread.length} okunmamış bölüm kaldı; yarın plana gelecek.`)
      : planTaskHtml(true, "Kapsamdaki tüm bölümleri okudun", "Kalan günleri soru çözmeye ve tekrara ayır."));
    tasks.push(planTaskHtml(qLeft === 0, `${k.target} soru çöz`,
      `Bugün ${k.done} soru çözdün.${k.due ? ` ${k.due} tekrar kartı bekliyor; önce onları bitir.` : ""}${k.fresh ? ` Kapsamda ${k.unseen} hiç çözülmemiş soru var; ${k.fresh > k.target ? "hepsine yetişmek zor; önce yanlışlarını ve tekrarlarını bitir." : `sınava kadar günde yaklaşık ${k.fresh} yeni soru yeter.`}` : ""}`,
      `<a class="btn${qLeft ? "" : " ghost"}" href="${k.due ? "#/tekrar" : "#/karisik?kapsam=1&havuz=yeni"}">${k.due ? "Tekrara başla" : "Soru çöz"}</a>`));
    if (k.weak) {
      const wc = bySlug[k.weak.slug];
      tasks.push(planTaskHtml(false, `Zayıf ünite: ${esc(wc.subject)} · Ünite ${k.weak.unit}`,
        `Bu ünitede doğruluğun ${pct(k.weak.acc)}. 10 soruluk kısa bir alıştırma iyi gelir.`,
        `<a class="btn ghost" href="#/karisik?ders=${encodeURIComponent(k.weak.slug)}&unite=${k.weak.unit}&n=10">Alıştırma</a>`));
    }
    const kd = kDue().filter(([id]) => plan.units[kSlug(id)] && plan.units[kSlug(id)].includes(+id.split(":")[1])).length;
    if (kd) tasks.push(planTaskHtml(false, `${kd} kavram tekrarı`, "Kapsamdaki bölümlerin kavram destelerinden bugün tekrar zamanı gelenler.", `<a class="btn ghost" href="#/kavram?calis=1">Kavramlar</a>`));
    if (plan.days <= 7) {
      tasks.push(planTaskHtml(k.mockToday, k.mockToday ? "Bugünün denemesi tamam" : "Deneme sınavı çöz",
        "Son hafta her gün bir deneme: AÖF formatında, süreli, 4 yanlış 1 doğruyu götürür. Yanlışların Hatalarım'a düşer.",
        k.mockToday ? `<a class="btn ghost" href="#/hatalar">Hatalarım</a>` : `<a class="btn" href="#/karisik?mod=deneme&kapsam=1">Denemeyi başlat</a>`));
    }
    const rows = plan.courses.map((slug) => {
      const c = bySlug[slug], pc = k.perCourse[slug] || { total: 0, seen: 0, ok: 0, answered: 0 };
      const read = readSet(slug), units = plan.units[slug];
      const r = units.filter((n) => read.has(n)).length;
      return `<tr><th scope="row">${esc(c.subject)}<small>Ünite ${units.length === unitCount(c) ? "tümü" : units.join(", ")}</small></th>
        <td>${r}/${units.length}</td><td>${pc.seen}/${pc.total}</td><td>${pc.answered ? pct(pc.ok / pc.answered) : "-"}</td><td><a href="#/puan">${readinessText(readiness(slug, units))}</a></td></tr>`;
    }).join("");
    const phase = plan.days === 0 ? "Sınav günü: yeni konu açma, Hatalarım'a göz at ve dinlen."
      : plan.days <= k.buffer ? "Tekrar dönemindesin: okuma bitti sayılır, soru çöz, deneme yap, yanlışlarını kapat."
      : k.unread.length ? `Okuma dönemindesin: kapsamdaki ${k.unread.length} bölümü günde ${k.perDay} bölümle ${k.buffer ? `sınavdan ${k.buffer} gün önce` : "sınava kadar"} bitirirsin.`
      : "Okuma bitti; şimdi soru ve tekrarla pekiştir.";
    return `${head}<h1>${esc(examShort(e))}: ${planVerb(plan)}</h1>
      <p class="lead muted">${fmtDate(e.date)}${e.end ? ` – ${fmtDate(e.end)}` : ""} · ${plan.scope === "vize" ? "Vize kapsamı" : "Final kapsamı"}. ${phase}</p>
      <div class="plan-hero">
        <div class="plan-count big"><b>${plan.days}</b><span>${plan.days === 0 ? "sınav bugün" : "gün kaldı"}</span></div>
        <div class="btn-row"><button class="btn ghost" type="button" id="plan-ics">Takvimime ekle</button><a class="btn ghost" href="#/deneme">${plan.scope === "final" ? "Deneme finali" : "Deneme vizesi"}</a></div>
      </div>
      <h2>Bugünün işi</h2>
      <ul class="plan-tasks">${tasks.join("")}</ul>
      <h2>Kapsamdaki durumun</h2>
      <div class="table-wrap"><table class="plan-table"><thead><tr><th scope="col">Ders</th><th scope="col">Okunan bölüm</th><th scope="col">Görülen soru</th><th scope="col">Doğruluk</th><th scope="col">Tahmini puan</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="muted small">Tahmini puan, çözdüğün soruları bugün ne kadar hatırladığından hesaplanır. <a href="#/puan">Not hesaplayıcı</a> · <a href="#/sikcikan">Sık çıkan konular</a></p>
      ${form}
      <p class="muted small">Plan her gün kalan güne göre yeniden hesaplanır. Ayarlar bu tarayıcıda saklanır ve <a href="#/cevrimdisi?b=yedek">yedek koduna</a> dahildir.</p>`;
  }

  // Takvim dosyası (.ics): sınav günü tüm gün etkinlik, bir hafta ve bir gün önce hatırlatma.
  function planIcs(plan) {
    const e = plan.exam;
    const d = (s) => s.replace(/-/g, "");
    const endDay = dayKey(addDays(parseDay(e.end || e.date), 1));
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const fold = (s) => s.replace(/[\\;,]/g, (m) => "\\" + m);
    const alarm = (tr, msg) => ["BEGIN:VALARM", "ACTION:DISPLAY", `TRIGGER:${tr}`, `DESCRIPTION:${fold(msg)}`, "END:VALARM"];
    const courses = plan.courses.map((s) => bySlug[s].subject).join(", ");
    return ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${fold(CONFIG.name)}//Sinav plani//TR`, "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      "BEGIN:VEVENT", `UID:${e.id}-${e.date}@${CONFIG.storageKey}`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d(e.date)}`, `DTEND;VALUE=DATE:${d(endDay)}`,
      `SUMMARY:${fold("AÖF " + e.name)}`, `DESCRIPTION:${fold(courses + ". Plan: " + location.origin + location.pathname + "#/plan")}`,
      ...alarm("-P7D", "Sınava bir hafta kaldı: deneme sınavı zamanı"), ...alarm("-PT12H", "Sınav yarın"),
      "END:VEVENT", "END:VCALENDAR"].join("\r\n") + "\r\n";
  }

  function bindPlan() {
    const ics = document.getElementById("plan-ics");
    if (ics) ics.addEventListener("click", () => {
      const plan = activePlan();
      if (!plan) return;
      const url = URL.createObjectURL(new Blob([planIcs(plan)], { type: "text/calendar;charset=utf-8" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: `sinav-${plan.exam.date}.ics` });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast("Takvim dosyası indirildi. Açınca sınav günü telefon takvimine eklenir.");
    });
    const f = document.getElementById("plan-form");
    if (!f) return;
    f.addEventListener("change", (ev) => {
      const prev = study.plan || {};
      const exam = f.exam.value;
      const next = { exam };
      if (exam === "ozel") {
        f.querySelector(".plan-own").hidden = false;
        next.name = f.elements.ename.value.trim();
        next.date = f.elements.date.value;
        if (!next.date) { study.plan = Object.assign({}, prev, next); saveStudy(); return; }
      }
      const examChanged = exam !== prev.exam;
      const scopeEl = f.querySelector("[name=scope]:checked");
      const preset = EXAMS.find((e) => e.id === exam);
      next.scope = examChanged && preset ? preset.scope : scopeEl ? scopeEl.value : (prev.scope || "vize");
      const picked = [...f.querySelectorAll("[name=course]:checked")].map((x) => x.value);
      if (picked.length) next.courses = picked.length === COURSES.length ? null : picked;
      // Kapsam ya da sınav değişince üniteler varsayılana döner; aksi hâlde işaretlenenler saklanır.
      if (!examChanged && ev.target.name !== "scope" && ev.target.name !== "exam") {
        next.units = {};
        for (const c of COURSES) {
          const boxes = f.querySelectorAll(`[name="u:${c.slug}"]`);
          if (boxes.length) next.units[c.slug] = [...boxes].filter((x) => x.checked).map((x) => +x.value);
        }
        for (const [slug, u] of Object.entries(prev.units || {})) if (!(slug in next.units)) next.units[slug] = u;
      }
      study.plan = next;
      saveStudy();
      const open = !!(f.querySelector(".plan-units") || {}).open;
      const y = window.scrollY;
      route().then(() => {
        const d = document.querySelector(".plan-units");
        if (d && open) d.open = true;
        window.scrollTo(0, y);
      });
    });
  }

  // Zaten açık olan adrese bağlantı vermek ölü tıklama üretir (boş-korpus kartındaki gibi):
  // hedef location.hash ile aynıysa bağlantı değil, o anki durumu gösteren bir öğe çizilir.
  function sameRoute(href) {
    const norm = (h) => (h || "").replace(/^#+/, "") || "/";
    return norm(href) === norm(location.hash);
  }
  function chipLink(href, on, label) {
    const cls = `chip${on ? " active" : ""}`;
    if (sameRoute(href)) return `<span class="${cls}" aria-current="page">${label}</span>`;
    return `<a class="${cls}" href="${href}">${label}</a>`;
  }

  function courseFilterHtml(mode, active, counts) {
    const href = (slug) => `#/${mode}${slug ? "?ders=" + slug : ""}`;
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return `<div class="chip-row filter-row">
      ${chipLink(href(""), !active, `Tümü · ${total}`)}
      ${COURSES.filter((c) => counts[c.slug]).map((c) => chipLink(href(c.slug), active === c.slug, `${esc(c.subject)} · ${counts[c.slug]}`)).join("")}
    </div>`;
  }
  function countBy(entries) {
    const out = {};
    for (const [id] of entries) { const s = courseOfId(id); if (bySlug[s]) out[s] = (out[s] || 0) + 1; }
    return out;
  }

  function viewReview(query) {
    const slug = bySlug[query.ders] ? query.ders : "";
    const due = dueCards().filter(([id]) => bySlug[courseOfId(id)]);
    const mine = due.filter(([id]) => !slug || courseOfId(id) === slug);
    const fresh = freshLeftToday();
    const sureN = mine.filter(([, c]) => c.sd).length;
    return `<p class="crumbs"><a href="#/calisma">Çalışma masan</a> / Aralıklı tekrar</p>
      <div class="quiz-head">
        <div><p class="eyebrow">Aralıklı tekrar</p><h1 style="margin:0">Bugünün tekrarları</h1></div>
        <div class="muted" style="font-size:.9rem">${mine.length} bekleyen kart · ${fresh} yeni kart hakkı</div>
      </div>
      <p class="muted">Soruyu çöz, sonra ne kadar kolay geldiğini işaretle. Zorlandığın kart yakında, kolay bildiğin kart haftalar sonra yeniden gelir. Kısayol: 1-4 tuşları.${sureN ? ` <b>Emin olup yanıldığın ${sureN} soru en başta.</b>` : ""}</p>
      ${due.length ? courseFilterHtml("tekrar", slug, countBy(due)) : ""}
      <div id="session" data-mode="tekrar" data-course="${esc(slug)}"></div>`;
  }

  function czLink(x, stem) {
    if (!(bySlug[x.slug].cizgi || []).length || x.q._qid.startsWith("z")) return "";
    const right = (x.q.answerOptions || []).filter((o) => o.isCorrect).map((o) => o.text || "").join(" ");
    const href = czPanelFor(x.slug, x.unit, `${stem} ${right}`);
    return href ? `<a class="btn ghost sm-mini" href="${esc(href)}">Çizgi romanda gör</a>` : "";
  }
  function viewMistakes(query) {
    const slug = bySlug[query.ders] ? query.ders : "";
    const bank = reviewBank();
    // Bankaya girmeyen kart (cevap anahtarı olmayan çıkmış soru) satırı, oturumu ve süzgeci olmayan
    // bir hatadır: listeye girmezse başlık, ders çipleri, düğme ve satırlar hep aynı sayıyı gösterir.
    const all = openMistakes().filter(([id]) => bySlug[courseOfId(id)] && bank.has(id));
    // Emin olup yanlış yaptıkların ("yanlış bildiklerin") en üstte.
    const sureWrong = (c) => (c.cf === 1 ? 1 : 0);
    // ?unite=N (ders seçiliyken): yalnız o ünitenin soruları. Final deneme sorularının ünitesi yoktur.
    // Dersin bölüm sayısı dışı bir ünite (bayat/paylaşılmış link) süzgeci yok sayılır.
    const unite = slug && +query.unite > 0 && +query.unite <= (bySlug[slug].chapters || []).length ? +query.unite : 0;
    const unitOf = (id) => { const x = bank.get(id); return x && x.unit ? x.unit : 0; };
    const inScope = (id) => (!slug || courseOfId(id) === slug) && (!unite || unitOf(id) === unite);
    const list = all.filter(([id]) => inScope(id)).sort((a, b) => (sureWrong(b[1]) - sureWrong(a[1])) || (b[1].wrong - a[1].wrong) || (b[1].last - a[1].last));
    const fixedWeek = Object.entries(study.cards).filter(([id, c]) => c.ok && c.fixedAt && c.fixedAt > addDays(Date.now(), -7) && inScope(id)).length;
    const units = {};
    for (const [id] of all.filter(([i]) => slug && courseOfId(i) === slug)) { const x = bank.get(id); const u = x && x.unit ? x.unit : 0; units[u] = (units[u] || 0) + 1; }
    const weakest = !slug ? [] : Object.entries(units).filter(([u]) => +u).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (unite && !weakest.some(([u]) => +u === unite)) weakest.push([String(unite), units[unite] || 0]);
    const rows = list.map(([id, card]) => {
      const x = bank.get(id);
      if (!x) return "";
      const c = bySlug[x.slug];
      const stem = String(x.q.question || x.q.stem || "").replace(/\s+/g, " ");
      return `<li class="mistake" data-id="${esc(id)}">
        <div class="mistake-body">
          <p class="mistake-meta">${esc(c.subject)} · ${esc(x.label)}${x.unit ? ` · Ünite ${x.unit}` : ""}</p>
          <p class="mistake-q">${txt(stem.length > 180 ? stem.slice(0, 177) + "…" : stem)}</p>
          <p class="mistake-meta">${card.cf === 1 ? `<span class="badge fail conf-badge">Emin olduğun hata</span> ` : ""}${card.wrong} kez yanlış${card.right ? `, ${card.right} kez doğru` : ""} · son: ${fmtDay(dayKey(card.last))}</p>
        </div>
        <div class="mistake-actions">
          <button class="btn sm-mini" type="button" data-ask="${esc(id)}">Soruyu sor</button>
          <a class="btn ghost sm-mini" href="${esc(x.href)}">${x.q.type === "trap" ? "Çizgi romanda gör" : "Çözüme bak"}</a>
          ${czLink(x, stem)}
          <button class="btn ghost sm-mini" type="button" data-drop="${esc(id)}">Listeden çıkar</button>
        </div>
      </li>`;
    }).join("");
    return `<p class="crumbs"><a href="#/calisma">Çalışma masan</a> / Hatalarım</p>
      <div class="quiz-head">
        <div><p class="eyebrow">Hatalarım</p><h1 style="margin:0">Yanlış çözdüğün sorular</h1></div>
        <div class="muted" style="font-size:.9rem">${list.length} açık hata · son 7 günde ${fixedWeek} düzeltildi</div>
      </div>
      <p class="muted">Bir soruyu yanlış cevapladığında buraya düşer, doğru cevapladığında listeden çıkar. Pasif okumak yerine yanlışlarını yeniden çözmek en hızlı kazanımdır.</p>
      ${all.length ? courseFilterHtml("hatalar", slug, countBy(all)) : ""}
      ${weakest.length ? `<p class="weak-units">En çok hata: ${weakest.map(([u, n]) => chipLink(`#/hatalar?ders=${slug}&unite=${u}`, unite === +u, `Ünite ${u} · ${n}`)).join(" ")}${unite ? ` ${chipLink(`#/hatalar?ders=${slug}`, false, "Tüm üniteler")}` : ""} <a href="#/course/${slug}/chapter/${unite || weakest[0][0]}">Ünite ${unite || weakest[0][0]} konu anlatımına git</a></p>` : ""}
      <div id="session" data-mode="hatalar" data-course="${esc(slug)}"${unite ? ` data-unite="${unite}"` : ""} hidden></div>
      ${list.length
        ? `<div class="btn-row" id="mistake-start"><button class="btn" type="button" data-start>Yanlışlarımı çöz (${list.length})</button></div><ol class="mistake-list">${rows}</ol>`
        : `<div class="desk-card empty-state"><h3>${!slug ? "Henüz hata yok" : unite ? "Bu ünitede açık hata yok" : "Bu derste açık hata yok"}</h3><p class="muted">Sınav, ünite quiz'i ya da çıkmış vize çözdükçe, tuzak defterinde "Bilemedim" dedikçe yanlışların burada toplanır.</p><div class="btn-row"><a class="btn" href="#/sinavlar">Sınavlara git</a></div></div>`}`;
  }

  function bindMistakes() {
    document.querySelectorAll("[data-drop]").forEach((b) => {
      b.onclick = () => {
        const card = study.cards[b.dataset.drop];
        if (card) { card.ok = null; saveStudy(); }
        b.closest(".mistake").remove();
        paintStudyBadges();
      };
    });
    // Tüm listeyi ya da (Soruyu sor ile) tek bir soruyu oturum olarak aç.
    const open = (only) => {
      document.getElementById("mistake-start").remove();
      document.querySelector(".mistake-list").remove();
      const s = document.getElementById("session");
      if (only) s.dataset.only = only;
      s.hidden = false;
      runSession(s);
      s.scrollIntoView({ block: "start" });
    };
    const start = document.querySelector("[data-start]");
    if (start) start.onclick = () => open("");
    document.querySelectorAll("[data-ask]").forEach((b) => (b.onclick = () => open(b.dataset.ask)));
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // Oturum: tekrar kipinde kuyruk = vadesi gelen kartlar + günlük yeni kart hakkı; "Tekrar" denen
  // kart birkaç soru sonra yeniden gelir. Hatalar kipinde kuyruk = açık hatalar (karışık sırada).
  function runSession(root) {
    const mode = root.dataset.mode;
    const slug = root.dataset.course;
    const bank = reviewBank();
    const unite = +root.dataset.unite || 0;
    const inScope = (id) => bank.has(id) && (!slug || courseOfId(id) === slug) && (!unite || bank.get(id).unit === unite);
    let queue, freshIds = new Set();
    if (mode === "tekrar") {
      const due = dueCards(Date.now() + 20 * 60000).filter(([id]) => inScope(id)).sort(dueOrder).map(([id]) => id);
      // Yeni kart yalnız sorulardan gelir; tuzak kartı defterde açılınca girer.
      const qb = questionBank();
      const fresh = freshCandidates(freshLeftToday(), slug ? new Map([...qb].filter(([, x]) => x.slug === slug)) : qb);
      fresh.forEach((id) => freshIds.add(id));
      queue = due.concat(fresh);
    } else if (root.dataset.only) {
      queue = inScope(root.dataset.only) ? [root.dataset.only] : [];
    } else if (root.dataset.ids) {
      queue = shuffle(root.dataset.ids.split(",").filter(inScope));
    } else {
      queue = shuffle(openMistakes().filter(([id]) => inScope(id)).map(([id]) => id));
    }
    const total0 = queue.length;
    const tally = { done: 0, ok: 0, again: 0 };
    const t0 = Date.now();

    if (!queue.length) {
      root.innerHTML = mode === "tekrar"
        ? `<div class="desk-card empty-state"><h3>Bugünlük bu kadar</h3><p class="muted">${Object.keys(study.cards).length ? "Bekleyen kart yok. Yeni kart hakkını da kullandın ya da kapattın." : "Desten henüz boş. Ayarlardan günlük yeni kart sayısını aç ya da bir sınav çöz; çözdüğün her soru desteye girer."}</p>
            <div class="btn-row"><a class="btn" href="#/calisma">Çalışma masası</a><a class="btn ghost" href="#/sinavlar">Sınavlar</a></div></div>`
        : "";
      return;
    }

    function hudHtml() {
      const left = queue.length;
      return `<div class="hud session-hud">
        <div class="hud-item"><span class="hud-k">Kalan</span><span class="hud-v">${left}</span></div>
        <div class="hud-item"><span class="hud-k">Çözülen</span><span class="hud-v">${tally.done}</span></div>
        <div class="hud-item"><span class="hud-k">Doğru</span><span class="hud-v">${tally.ok}</span></div>
        <div class="hud-item"><span class="hud-k">Bugün</span><span class="hud-v">${(study.days[todayKey()] || { n: 0 }).n}/${study.goal}</span></div>
        <div class="hud-bar" aria-hidden="true"><i style="width:${total0 ? Math.min(100, (tally.done / (tally.done + left)) * 100) : 0}%"></i></div>
      </div>`;
    }

    let keyHandler = null;
    function setKeys(fn) {
      if (keyHandler) document.removeEventListener("keydown", keyHandler);
      keyHandler = fn;
      if (fn) document.addEventListener("keydown", fn);
    }

    function next() {
      if (!document.body.contains(root)) return setKeys(null);
      const id = queue.shift();
      if (!id) return finish();
      const x = bank.get(id);
      if (!x) return next();
      const c = bySlug[x.slug];
      const card = study.cards[id];
      const isFresh = !card;
      const q = x.q;
      if (q.type === "trap") return trapCard(id, x, c, card);
      root.innerHTML = `${hudHtml()}
        <div class="q game-q review-q" data-q="0">
          <p class="review-src"><span class="chip">${esc(c.subject)}</span> <span>${esc(x.label)}</span>${medalHtml(x)}${isFresh ? ` <span class="badge none">Yeni kart</span>` : card.sd ? ` <span class="badge fail">Emin olduğun hata</span>` : card.ok === false ? ` <span class="badge fail">Hata</span>` : ""}</p>
          ${hookHint(id, (q.answerOptions || []).filter((o) => o.isCorrect).map((o) => o.text).concat(q.bestAnswer))}
          ${questionHTML(q, 0)}
          <div class="btn-row game-actions" id="rv-actions">
            <button class="btn" type="button" id="rv-check">Kontrol et</button>
            <button class="btn ghost" type="button" id="rv-skip">Bilmiyorum, cevabı göster</button>
          </div>
        </div>`;
      typeset(root);
      const box = root.querySelector(".review-q");
      const actions = root.querySelector("#rv-actions");
      const reveal = (forced) => {
        let ok = forced ? false : grade(q, 0, root);
        if (ok === null) ok = false;
        showFeedback(q, 0, ok, box);
        box.classList.add(ok ? "hit" : "miss");
        tally.done++;
        if (ok) tally.ok++;
        if (mode === "hatalar" || mode === "ezan") {
          recordAnswer(id, ok, ok ? 3 : 1, "exam");
          if (!ok) tally.again++;
          // Tek soru (Soruyu sor): sonuç ekranı yerine doğrudan hata listesine dön.
          const go = root.dataset.only ? () => { setKeys(null); route(); } : next;
          actions.innerHTML = `<button class="btn" type="button" id="rv-next">${root.dataset.only ? "Hata listesine dön" : queue.length ? "Sonraki soru" : "Bitir"}</button>`;
          const b = root.querySelector("#rv-next");
          b.onclick = go;
          b.focus();
          setKeys((e) => { if (e.key === "Enter" && e.target.tagName !== "BUTTON") { e.preventDefault(); go(); } });
          return;
        }
        const base = card || {};
        const grades = ok
          ? [[2, "Zor"], [3, "İyi"], [4, "Kolay"]]
          : [[1, "Tekrar"]];
        actions.innerHTML = `<p class="rate-q">${ok ? "Ne kadar kolay hatırladın?" : "Bu kart birkaç soru sonra yeniden gelecek."}</p>
          <div class="rate-row">${grades.map(([g, label]) => `<button class="btn${g === 3 || g === 1 ? "" : " ghost"} rate" type="button" data-g="${g}"><span>${label}</span><small>${fmtInterval(base, g)}</small></button>`).join("")}</div>`;
        const rate = (g) => {
          recordAnswer(id, ok, g, isFresh ? "fresh" : "review");
          if (g === 1) { tally.again++; queue.splice(Math.min(queue.length, 3), 0, id); }
          next();
        };
        actions.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => rate(+b.dataset.g)));
        // Atarak doğru bulunduysa "Zor" önerilir.
        const guessed = ok && pendingConf && pendingConf.id === id && pendingConf.v === 0;
        if (guessed) actions.querySelector(".rate-q").textContent = "Atarak buldun; Zor işaretlemeni öneririz.";
        (actions.querySelector(guessed ? '[data-g="2"]' : '[data-g="3"]') || actions.querySelector('[data-g="1"]')).focus();
        setKeys((e) => {
          const g = +e.key;
          if (grades.some(([x]) => x === g)) { e.preventDefault(); rate(g); }
        });
        box.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
      root.querySelector("#rv-check").onclick = () => {
        const answered = root.querySelector(`[name=q0]:checked`) || (root.querySelector(`input[type=text][name=q0]`) || {}).value;
        if (!answered) { root.querySelector("#rv-check").textContent = "Önce bir seçenek işaretle"; return; }
        reveal(false);
      };
      root.querySelector("#rv-skip").onclick = () => reveal(true);
      setKeys((e) => {
        if (/^[1-6]$/.test(e.key) && e.target.tagName !== "INPUT") {
          const opt = root.querySelectorAll("[name=q0]")[+e.key - 1];
          if (opt && opt.type !== "text") { opt.checked = true; e.preventDefault(); }
        } else if (e.key === "Enter" && e.target.tagName !== "BUTTON" && e.target.tagName !== "A") {
          e.preventDefault();
          root.querySelector("#rv-check").click();
        }
      });
    }

    // Tuzak kartı: önce cevabı kendin söyle, sonra aç ve ne kadar bildiğini işaretle.
    // Hatalar kipinde Bildim/Bilemedim; tekrar kipinde dört derece (Bilemedim = Tekrar).
    function trapCard(id, x, c, card) {
      const q = x.q;
      root.innerHTML = `${hudHtml()}
        <div class="q game-q review-q trap-q">
          <p class="review-src"><span class="chip">${esc(c.subject)}</span> <span>${esc(x.label)}</span>${card && card.ok === false ? ` <span class="badge fail">Hata</span>` : ""}${q.sinav ? ` <span class="cz-tag">Çıkmış: ${esc(q.sinav)}</span>` : ""}</p>
          <div class="qt"><b>${esc(q.kelime)}</b>: ${esc(q.soru)}</div>
          <p class="muted small">Önce cevabı kendin söyle, sonra aç.</p>
          <div class="trap-a" hidden><p>${esc(q.cevap)}</p><p class="muted small"><a href="${esc(x.href)}">Çizgi romanda gör</a> \u00b7 kitap s. ${esc(q.sayfa)}</p></div>
          <div class="btn-row game-actions" id="rv-actions"><button class="btn" type="button" id="rv-show">Cevabı göster</button></div>
        </div>`;
      const actions = root.querySelector("#rv-actions");
      const box = root.querySelector(".trap-q");
      const base = card && card.reps ? card : {};
      const show = () => {
        root.querySelector(".trap-a").hidden = false;
        const grades = mode === "hatalar" ? [[1, "Bilemedim"], [3, "Bildim"]] : [[1, "Bilemedim"], [2, "Zor"], [3, "İyi"], [4, "Kolay"]];
        actions.innerHTML = `<p class="rate-q">Ne kadar iyi hatırladın?</p>
          <div class="rate-row">${grades.map(([g, label]) => `<button class="btn${g === 3 ? "" : " ghost"} rate" type="button" data-g="${g}"><span>${label}</span>${mode === "hatalar" ? "" : `<small>${fmtInterval(base, g)}</small>`}</button>`).join("")}</div>`;
        const rate = (g) => {
          const ok = g > 1;
          recordAnswer(id, ok, g, mode === "hatalar" ? "exam" : "review");
          tally.done++;
          if (ok) tally.ok++;
          else tally.again++;
          box.classList.add(ok ? "hit" : "miss");
          if (mode === "hatalar" && root.dataset.only) { setKeys(null); route(); return; }
          if (mode !== "hatalar" && g === 1) queue.splice(Math.min(queue.length, 3), 0, id);
          next();
        };
        actions.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => rate(+b.dataset.g)));
        actions.querySelector('[data-g="3"]').focus();
        setKeys((e) => { const g = +e.key; if (grades.some(([v]) => v === g)) { e.preventDefault(); rate(g); } });
      };
      root.querySelector("#rv-show").onclick = show;
      root.querySelector("#rv-show").focus();
      setKeys((e) => { if ((e.key === " " || e.key === "Enter") && e.target.tagName !== "A") { e.preventDefault(); show(); } });
    }

    function finish() {
      setKeys(null);
      root.dispatchEvent(new Event("session-done"));
      const mins = Math.max(1, Math.round((Date.now() - t0) / 60000));
      const tomorrow = Object.values(study.cards).filter((c) => c.due < addDays(dayStart(Date.now()), 2)).length;
      const left = openMistakes().filter(([id]) => inScope(id)).length;
      root.innerHTML = `<div class="result pass game-result">
        <p class="eyebrow">${mode === "tekrar" ? "Tekrar oturumu bitti" : mode === "ezan" ? `${EZAN[+root.dataset.vakit]} vakti tamam` : mode === "kavram" ? "Kavram turu bitti" : "Hata turu bitti"}</p>
        <h2>${tally.done} soru · ${tally.ok} doğru · ${tally.done ? pct(tally.ok / tally.done) : "0%"}</h2>
        <ul class="game-stats">
          <li><b>${mins} dk</b> süre</li>
          <li><b>${streakInfo().n}</b> gün seri</li>
          <li><b>${(study.days[todayKey()] || { n: 0 }).n}/${study.goal}</b> günlük hedef</li>
          <li><b>${mode === "tekrar" ? tomorrow : left}</b> ${mode === "tekrar" ? "kart yarına kadar" : "hata kaldı"}</li>
        </ul>
        <div class="btn-row">
          <a class="btn ghost on-dark" href="#/calisma">Çalışma masası</a>
          ${mode === "tekrar" && openMistakes().length ? `<a class="btn ghost on-dark" href="#/hatalar">Hatalarım</a>` : ""}
          ${mode === "hatalar" && left ? `<button class="btn ghost on-dark" type="button" id="again">Kalanları yeniden çöz</button>` : ""}
        </div></div>`;
      const again = document.getElementById("again");
      if (again) again.onclick = () => route();
      paintStudyBadges();
    }
    next();
  }

  function bindReview() {
    const s = document.getElementById("session");
    if (s) runSession(s);
  }

