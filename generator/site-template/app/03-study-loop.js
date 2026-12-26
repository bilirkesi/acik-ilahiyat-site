  // ---- öğrenme döngüsü: aralıklı tekrar, hatalarım, günlük seri ve hedef ------------
  // Her puanlı cevap (final, ünite quiz'i, çıkmış vize, tekrar) bir "kart"a işlenir. Kartlar FSRS-4.5
  // (açık kaynak aralıklı tekrar algoritması, varsayılan ağırlıklar) ile planlanır; bir sonraki
  // tekrar, unutma olasılığı %10'a çıktığı gün gelir. Yanlış cevaplanan sorular "Hatalarım"da durur.
  // Veri ayrı anahtarda saklanır: localStorage[storageKey + ".study"].
  //   cards[id] = { s, d, due, last, reps, lapses, ok, wrong, right, fixedAt }
  //   days["YYYY-MM-DD"] = { n: cevap, ok: doğru, rev: tekrar, fresh: yeni kart, read: okunan bölüm }
  const STUDY_KEY = CONFIG.storageKey + ".study";
  const DAY_MS = 86400000;
  const GOAL_OPTIONS = [10, 20, 30, 50];
  const NEW_OPTIONS = [0, 5, 10, 20, 30];
  // Çalışma durumunun tam varsayılanları. Yedek birleştirmesi "bu ayar hâlâ varsayılanda mı"
  // diye bununla karşılaştırır, bu yüzden burada tanımlı olmayan bir alan yedekten gelemez.
  const STUDY_DEFAULTS = {
    v: 1, cards: {}, days: {}, frozen: [], goal: 20, newPerDay: 10, courses: null, goalDone: "",
    log: [], mocks: [], videos: {}, vrate: 1, listen: {}, lrate: 1, arate: 1, plan: null,
    kcards: {}, kdir: "kavram", games: {}, marks: {}, harf: null, gloss: {},
    calib: { s: [0, 0], u: [0, 0], g: [0, 0] }, grades: {}, hooks: {}, defs: {}, mix: null, nick: "", remind: null, confOff: false, aud: {}, okuma: {}, karne: {}, cizgi: {},
  };
  function loadStudy() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(STUDY_KEY)) || {}; } catch (e) { s = {}; }
    // Varsayılanlar her çağrıda yeniden üretilir: paylaşılan nesne mutasyona uğramasın.
    return Object.assign(JSON.parse(JSON.stringify(STUDY_DEFAULTS)), s);
  }
  function saveStudy() {
    try { localStorage.setItem(STUDY_KEY, JSON.stringify(study)); } catch (e) { /* özel mod */ }
  }
  let study = loadStudy();

  // -- tarih yardımcıları (yerel gün) --
  const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
  const todayKey = () => dayKey(Date.now());
  const TR_MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  const fmtDay = (key) => { const [y, m, d] = key.split("-").map(Number); return `${d} ${TR_MONTHS[m - 1]}`; };
  function dayRec(key) {
    return study.days[key] || (study.days[key] = { n: 0, ok: 0, rev: 0, fresh: 0, read: 0 });
  }
  const isActive = (key) => { const r = study.days[key]; return !!(r && (r.n || r.read || r.vid || r.lis || r.kav || r.game || r.gl)) || study.frozen.includes(key); };

  // Seri: bugünden (bugün henüz çalışılmadıysa dünden) geriye kesintisiz aktif gün sayısı.
  function streakInfo() {
    let t = Date.now();
    const today = isActive(dayKey(t));
    if (!today) t = addDays(t, -1);
    let n = 0;
    while (isActive(dayKey(t))) { n++; t = addDays(t, -1); }
    return { n, today };
  }
  function bestStreak() {
    const keys = Object.keys(study.days).filter(isActive).concat(study.frozen).sort();
    let best = 0, run = 0, prev = null;
    for (const k of Array.from(new Set(keys))) {
      const t = new Date(k + "T12:00:00").getTime();
      run = prev !== null && dayKey(addDays(prev, 1)) === k ? run + 1 : 1;
      best = Math.max(best, run);
      prev = t;
    }
    return best;
  }
  // Seri dondurma: ayda bir kez, tek bir boş gün seriyi bozmaz (dün boşsa ve önceki gün aktifse).
  function applyFreeze() {
    const y = addDays(Date.now(), -1), yk = dayKey(y);
    const month = yk.slice(0, 7);
    if (isActive(yk) || !isActive(dayKey(addDays(y, -1)))) return;
    if (study.frozen.some((k) => k.slice(0, 7) === month)) return;
    study.frozen.push(yk);
    saveStudy();
  }
  const freezeUsedThisMonth = () => study.frozen.find((k) => k.slice(0, 7) === todayKey().slice(0, 7)) || "";

  // -- FSRS-4.5 --
  const FSRS_W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
  const FSRS_DECAY = -0.5, FSRS_FACTOR = 19 / 81;
  const clampD = (d) => Math.min(10, Math.max(1, d));
  const initD = (g) => clampD(FSRS_W[4] - (g - 3) * FSRS_W[5]);
  const retrievability = (days, s) => Math.pow(1 + FSRS_FACTOR * days / s, FSRS_DECAY);
  const intervalDays = (s) => Math.min(365, Math.max(1, Math.round(s))); // %90 hedef tutmada aralık = kararlılık
  // Kararlılık (gün): g = 1 Tekrar (bilemedim), 2 Zor, 3 İyi, 4 Kolay.
  function fsrsStability(c, g, now) {
    if (!c.reps || !c.s) return FSRS_W[g - 1];
    const elapsed = Math.max(0, (now - c.last) / DAY_MS);
    const r = retrievability(elapsed, c.s);
    if (g === 1) return Math.min(c.s, FSRS_W[11] * Math.pow(c.d, -FSRS_W[12]) * (Math.pow(c.s + 1, FSRS_W[13]) - 1) * Math.exp(FSRS_W[14] * (1 - r)));
    // Aynı gün içindeki ikinci bakış: FSRS-5'in kısa dönem formülü (uzun dönem formülü burada neredeyse hiç büyümez).
    if (elapsed < 1) return c.s * Math.exp(0.5425 * (g - 3 + 0.0912));
    return c.s * (1 + Math.exp(FSRS_W[8]) * (11 - c.d) * Math.pow(c.s, -FSRS_W[9]) * (Math.exp(FSRS_W[10] * (1 - r)) - 1)
      * (g === 2 ? FSRS_W[15] : 1) * (g === 4 ? FSRS_W[16] : 1));
  }
  // Kartın yeni hâlini döndürür (eskisini değiştirmez). ivl: gün cinsinden aralık; Zor < İyi < Kolay sırası korunur.
  function fsrsNext(card, g, now) {
    const c = Object.assign({ reps: 0, lapses: 0 }, card);
    const s = Math.max(0.1, fsrsStability(c, g, now));
    let ivl = g === 1 ? 0 : intervalDays(s);
    if (g === 3) ivl = Math.max(ivl, intervalDays(fsrsStability(c, 2, now)) + 1);
    if (g === 4) ivl = Math.max(ivl, intervalDays(fsrsStability(c, 3, now)) + 2);
    ivl = Math.min(365, ivl);
    c.d = !c.reps || !c.d ? initD(g) : clampD(FSRS_W[7] * initD(3) + (1 - FSRS_W[7]) * (c.d - FSRS_W[6] * (g - 3)));
    if (g === 1 && c.reps) c.lapses++;
    c.s = s;
    c.ivl = ivl;
    c.reps++;
    c.last = now;
    // Bilemediğin kart 10 dakika sonra aynı oturumda yeniden gelir; diğerleri gün başında açılır.
    c.due = g === 1 ? now + 10 * 60000 : addDays(dayStart(now), ivl);
    return c;
  }
  const fmtInterval = (card, g) => {
    if (g === 1) return "10 dk";
    const days = fsrsNext(card, g, Date.now()).ivl;
    return days < 30 ? `${days} g` : days < 365 ? `${Math.round(days / 30)} ay` : "1 yıl";
  };

  // -- soru bankası: her puanlı sorunun kalıcı kimliği ve oynatılabilir hâli --
  function hashStr(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36);
  }
  const termName = (t) => String(t || "guz").replace("guz", "Güz").replace("bahar", "Bahar").replace("yaz", "Yaz");
  // Çıkmış vize sorusunu oyun motorunun beklediği biçime çevirir (cevap anahtarı seçeneklerde işaretli).
  function pastToQuiz(q, slug, exam, i) {
    return {
      ...q,
      _slug: slug,
      course: slug,
      _examId: exam.exam_id,
      _qid: `p:${slug}:${exam.exam_id}:${q.n || i + 1}`,
      _pos: i + 1,
      type: "multiple_choice",
      question: q.question || q.stem || "",
      solution: q.solution || "",
      chapterMeta: q.chapterMeta || [],
      answerOptions: (q.options || []).map((o) => ({
        text: o.text,
        image: o.image,
        imageSize: o.imageSize,
        rationale: o.rationale || "",
        isCorrect: !!(o.isCorrect || (q.correct && o.key === q.correct)),
      })),
    };
  }
  COURSES.forEach((c) => (c.quiz || []).forEach((q) => { q._qid = `f:${c.slug}:${hashStr(q.question || "")}`; q._slug = c.slug; }));
  function tagUnitQuizzes() {
    for (const c of COURSES) {
      for (const [u, set] of Object.entries(unitQuizMap(c.slug))) {
        (set.questions || []).forEach((q) => {
          if (!q._qid) { q._qid = `u:${c.slug}:${u}:${hashStr(q.question || q.stem || "")}`; q._slug = c.slug; }
          if (!q._unit) q._unit = +u;
        });
      }
    }
  }
  let bankCache = null, bankSig = "";
  // Kitap sayfası listesi ("12-13", "7, 13") sayfa numaralarına çevrilir. Şerit sonu sorusunun
  // doğru paneli sayfa kesişimiyle bulunur: tam metin eşitliği "166-167" ile "166-168" gibi
  // üst üste binen sayfaları kaçırıyor ve soru sessizce şeridin son paneline düşüyordu.
  function pageSet(spec) {
    const out = new Set();
    String(spec == null ? "" : spec).split(",").forEach((part) => {
      const t = part.trim();
      const m = /^(\d+)-(\d+)$/.exec(t);
      if (m) for (let n = +m[1]; n <= +m[2]; n++) out.add(n);
      else if (/^\d+$/.test(t)) out.add(+t);
    });
    return out;
  }
  // id -> { q, slug, unit, label, href } ; çıkmış sorular past_exams.js yüklüyse eklenir.
  function questionBank() {
    const sig = Object.keys(PAST()).length + ":" + Object.keys(UQ()).length + ":" + Object.keys(window.CIZGI || {}).length;
    if (bankCache && sig === bankSig) return bankCache;
    tagUnitQuizzes();
    const bank = new Map();
    for (const c of COURSES) {
      (c.quiz || []).forEach((q, i) => {
        if (GRADED.has(q.type)) bank.set(q._qid, { q, slug: c.slug, unit: 0, label: `Final · ${i + 1}. soru`, href: `#/course/${c.slug}/quiz` });
      });
      for (const [u, set] of Object.entries(unitQuizMap(c.slug))) {
        (set.questions || []).forEach((q, i) => {
          if (GRADED.has(q.type)) bank.set(q._qid, { q, slug: c.slug, unit: +u, label: `Ünite ${u} quiz · ${i + 1}. soru`, href: `#/course/${c.slug}/unit-quiz/${u}` });
        });
      }
      for (const exam of pastFor(c.slug)) {
        (exam.questions || []).forEach((raw, i) => {
          const q = pastToQuiz(raw, c.slug, exam, i);
          if (!q.answerOptions.some((o) => o.isCorrect)) return;
          bank.set(q._qid, {
            q, slug: c.slug, unit: +raw.unit || 0,
            label: `${exam.year || exam.exam_id} ${pastSessionName(exam)}${exam.group && exam.group !== "A" ? " " + exam.group + " grup" : ""} · ${pastNo(raw, i)}. soru`,
            href: `#/course/${c.slug}/past/${encodeURIComponent(exam.exam_id)}?mod=rehber&soru=${i + 1}`,
          });
        });
      }
    }
    // Çizgi roman şerit sonu soruları (cizgi.js yüklüyse): id "z:slug:ünite:şerit:soru". Şeritte yanlış
    // cevaplanan soru Hatalarım'a ve aralıklı tekrara girer; doğru şıkkın açıklaması panelin kancasıdır.
    for (const [slug, d] of Object.entries(window.CIZGI || {})) {
      if (!bySlug[slug]) continue;
      for (const u of d.uniteler || []) for (const st of u.seritler) st.sorular.forEach((cq, qi) => {
        const qPages = pageSet(cq.sayfa);
        const cites = (p) => { const pp = pageSet(p.sayfa); for (const n of qPages) if (pp.has(n)) return true; return false; };
        let pi = st.paneller.findIndex(cites);
        // Sayfaları kesişen panel yoksa (eski/yanlış veri) şeridin son paneline düşülür; kanca
        // yalnız sayfası gerçekten kesişen panele bağlanır, başka panelin kancası sunulmaz.
        const cited = pi >= 0;
        if (pi < 0) pi = st.paneller.length - 1;
        const kanca = st.paneller[pi].kanca;
        const q = {
          _qid: `z:${slug}:${u.unite}:${st.id}:${qi}`, _slug: slug, type: "multiple_choice", question: cq.soru,
          answerOptions: cq.secenekler.map((t, j) => ({ text: t, isCorrect: j === cq.cevap, rationale: j === cq.cevap ? (cited ? `Kanca: ${kanca} (kitap s. ${cq.sayfa})` : `Kitap s. ${cq.sayfa}`) : "" })),
        };
        bank.set(q._qid, { q, slug, unit: u.unite, label: `Çizgi roman · Ünite ${u.unite}, Şerit ${st.id} · ${qi + 1}. soru`, href: `#/course/${slug}/cizgi/${u.unite}?p=s${st.id}p${pi + 1}` });
      });
    }
    bankCache = bank; bankSig = sig;
    return bank;
  }

  // Tuzak defteri kartları: id "zt:slug:ünite:sıra". Çoktan seçmeli değil, kendini sınama kartıdır
  // (önce cevabı söyle, sonra aç ve "Bildim / Bilemedim" de). Bu yüzden questionBank()'a girmez:
  // karışık test, deneme ve istatistikler yalnız soruları görür. Tekrar ve Hatalarım reviewBank() kullanır.
  // Defterde ya da Son Tur'da açılan tuzak (study.cizgi "t:slug:ünite:sıra") desteye kart olarak girer.
  const czTrapId = (slug, unite, i) => `zt:${slug}:${unite}:${i}`;
  let trapCache = null, trapSig = "";
  function trapBank() {
    const sig = Object.keys(window.CIZGI || {}).join(",");
    if (trapCache && sig === trapSig) return trapCache;
    const bank = new Map();
    for (const [slug, d] of Object.entries(window.CIZGI || {})) {
      if (!bySlug[slug]) continue;
      for (const u of d.uniteler || []) (u.tuzaklar || []).forEach((t, i) => {
        const id = czTrapId(slug, u.unite, i);
        const q = { _qid: id, _slug: slug, type: "trap", question: `${t.kelime}: ${t.soru}`, kelime: t.kelime, soru: t.soru, cevap: t.cevap, sinav: t.sinav || "", sayfa: t.sayfa };
        bank.set(id, { q, slug, unit: u.unite, label: `Tuzak defteri · Ünite ${u.unite}, ${i + 1}. tuzak`, href: `#/course/${slug}/cizgi/${u.unite}?p=s${t.serit}p${t.panel}` });
      });
    }
    trapCache = bank; trapSig = sig;
    czSyncTrapCards();
    return bank;
  }
  let reviewCache = null, reviewSig = null;
  function reviewBank() {
    const qb = questionBank(), tb = trapBank();
    if (reviewCache && reviewSig && reviewSig[0] === qb && reviewSig[1] === tb) return reviewCache;
    reviewCache = new Map([...qb, ...tb]);
    reviewSig = [qb, tb];
    return reviewCache;
  }
  // Açılmış ama henüz kartı olmayan tuzaklara kart aç. Yeni açılan tuzak ertesi gün, daha önce
  // açılmış olanlar (bu özellikten önce) bugün tekrara gelir. Kart değerlendirilene kadar reps 0'dır.
  function czTrapCard(key, dueNow) {
    const m = /^t:([^:]+):(\d+):(\d+)$/.exec(key);
    if (!m) return false;
    const id = czTrapId(m[1], m[2], m[3]);
    if (study.cards[id]) return false;
    const now = Date.now();
    study.cards[id] = { s: 0, d: 0, due: dueNow ? dayStart(now) : addDays(dayStart(now), 1), last: now, reps: 0, lapses: 0, right: 0, wrong: 0 };
    return true;
  }
  function czSyncTrapCards() {
    let n = 0;
    for (const [k, v] of Object.entries(study.cizgi || {})) if (v && k.startsWith("t:") && czTrapCard(k, true)) n++;
    if (n) saveStudy();
  }

  // -- cevap kaydı: tüm sınav modları buradan geçer --
  // g verilmezse doğru=İyi(3), yanlış=Tekrar(1) sayılır. kind: "exam" | "review" | "fresh"
  // Son kontrol edilen sorunun "Emin misin?" seçimi (showFeedback yazar, recordAnswer aynı soru için tüketir).
  let pendingConf = null;
  // Kartta cf: son cevaptaki güven (1 eminim, 0.5 kararsızım, 0 attım), sw: emin olup yanlış yapma sayısı,
  // sd: emin olunan yanlışın zamanı. sd'li kart ertesi gün tekrar kuyruğunun başındadır: aynı gün düzeltilse bile
  // yarına gelir, sd ancak sonraki bir günde doğru cevaplanınca silinir.
  // study.calib = { s, u, g } eminim / kararsızım / attım cevaplarının isabeti, her biri [cevap, doğru].
  function recordAnswer(id, ok, g, kind) {
    if (!id || ok === null || ok === undefined) return;
    const conf = pendingConf && pendingConf.id === id ? pendingConf.v : null;
    pendingConf = null;
    const now = Date.now();
    const key = dayKey(now);
    const wasActive = isActive(key);
    const prev = study.cards[id];
    // Tahminle bulunan doğru "İyi" değil "Zor" sayılır: kart daha erken yeniden gelir.
    const card = fsrsNext(prev, g || (ok ? (conf === 0 ? 2 : 3) : 1), now);
    card.right = (prev && prev.right || 0) + (ok ? 1 : 0);
    card.wrong = (prev && prev.wrong || 0) + (ok ? 0 : 1);
    if (ok && prev && prev.ok === false) card.fixedAt = now;
    card.ok = !!ok;
    if (conf === null) delete card.cf;
    else {
      card.cf = conf;
      if (conf === 1 && !ok) card.sw = (card.sw || 0) + 1;
      const cal = study.calib || (study.calib = {});
      const k = confLevel(conf).k;
      const row = cal[k] || (cal[k] = [0, 0]);
      row[0]++;
      if (ok) row[1]++;
    }
    if (!ok && (conf === 1 || card.sd)) card.sd = now;
    else if (ok && card.sd) {
      if (dayStart(now) > dayStart(card.sd)) delete card.sd;
      else { card.ivl = 1; card.due = addDays(dayStart(now), 1); }
    }
    // Cevap anahtarı olmayan çıkmış soru bankada değildir; satırı, oturumu ve süzgeci olmayan bir
    // "kart" hiçbir yerde gözden geçirilemez. Yeni kart bu yüzden oluşmaz; varsa (geçmişte
    // "Bilemedim" ile açılmışsa) güncellenmeye devam eder, "Bildim" ile listeden çıkar.
    if (prev || questionBank().has(id)) study.cards[id] = card;
    // Son cevaplar (karışık testte "son 50 cevapta yanlışlarım" süzgeci için), en fazla 3000 kayıt.
    study.log.push([now, id, ok ? 1 : 0]);
    if (study.log.length > 3000) study.log.splice(0, study.log.length - 3000);
    const day = dayRec(key);
    day.n++;
    if (ok) day.ok++;
    if (kind === "review") day.rev++;
    if (kind === "fresh" || (!prev && kind === "review")) day.fresh++;
    saveStudy();
    afterActivity(wasActive, key);
  }
  function recordRead() {
    const key = todayKey();
    const wasActive = isActive(key);
    dayRec(key).read++;
    saveStudy();
    afterActivity(wasActive, key);
  }
  function afterActivity(wasActive, key) {
    const day = study.days[key];
    if (!wasActive) {
      const s = streakInfo().n;
      if (s > 1) showToast(`Seri ${s} gün oldu. Böyle devam!`);
    }
    if (day.n >= study.goal && study.goalDone !== key) {
      study.goalDone = key;
      saveStudy();
      showToast(`Günlük hedef tamam: bugün ${day.n} soru çözdün.`, "Çalışma masası", () => { location.hash = "#/calisma"; });
    }
    paintStudyBadges();
  }

  // -- sayımlar --
  // data.js'in her sayfada taşıdığı, cevap anahtarı olmayan çıkmış soru kimlikleri: bunlar hiçbir
  // zaman gözden geçirilemez (recordAnswer yeni kart açmaz), oluşmuş kartları da (özellikten önce
  // açıldıysa) hiçbir sayaç göstermez: dashboard, "tekrar bekleyen" ve Hatalarım aynı sayıyı verir.
  const UNREVIEWABLE = new Set(window.UNREVIEWABLE || []);
  const dueCards = (now) => Object.entries(study.cards).filter(([id, c]) => c.due <= (now || Date.now()) && !UNREVIEWABLE.has(id));
  const openMistakes = () => Object.entries(study.cards).filter(([id, c]) => c.ok === false && !UNREVIEWABLE.has(id));
  // Tekrar sırası: önce emin olunan yanlışlar (sd), sonra vadesi en eski olan.
  const dueOrder = (a, b) => (b[1].sd ? 1 : 0) - (a[1].sd ? 1 : 0) || a[1].due - b[1].due;
  const courseOfId = (id) => id.split(":")[1];
  const studyCourses = () => (Array.isArray(study.courses) && study.courses.length ? study.courses.filter((s) => bySlug[s]) : COURSES.map((c) => c.slug));
  const freshLeftToday = () => Math.max(0, study.newPerDay - ((study.days[todayKey()] || {}).fresh || 0));
  function paintStudyBadges() {
    const n = dueCards().filter(([id]) => bySlug[courseOfId(id)]).length;
    document.querySelectorAll("[data-due-badge]").forEach((b) => { b.hidden = !n; b.textContent = n > 99 ? "99+" : String(n); });
    // Üst çubuk: "Çalışma" menüsü masa kartının satırlarını her sayfadan açar.
    const glossRows = glossCourses();
    document.querySelectorAll("[data-gloss-list]").forEach((box) => {
      const nav = box.closest("details");
      // Kapalı menünün içeriği boş kalır: gizli kutu ölçülmesin, açılınca paintStudyBadges doldurur.
      if (nav && !nav.open) { box.innerHTML = ""; return; }
      box.innerHTML = glossRows.length
        ? `<p class="nav-due-title">Sözlük destesi</p>${glossRows.map((x) => glossRowHtml(x, "nav-due-row")).join("")}`
        : `<p class="nav-due-empty">Sözlükte henüz kelime yok.</p>`;
    });
    document.querySelectorAll("[data-gloss-nav]").forEach((d) => {
      if (d.dataset.glossWired) return;
      d.dataset.glossWired = "1";
      d.addEventListener("toggle", () => { if (d.open) paintStudyBadges(); });
    });
    // Ana ekrana eklenmiş uygulamanın simgesinde bekleyen tekrar sayısı (destekleyen cihazlarda; iPhone'da bildirim izni ister).
    try {
      if (n && navigator.setAppBadge) navigator.setAppBadge(n).catch(() => {});
      else if (!n && navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
    } catch (e) { /* desteklenmiyor */ }
  }

  // Yeni kartlar: seçili derslerden sırayla (ders ders karışık), ünite sırasına göre; hiç görülmemiş sorular.
  function freshCandidates(limit, bank) {
    const lists = studyCourses().map((slug) => [...bank.entries()]
      .filter(([id, x]) => x.slug === slug && !study.cards[id])
      .sort((a, b) => (a[1].unit || 99) - (b[1].unit || 99) || a[0].localeCompare(b[0])));
    const out = [];
    for (let i = 0; out.length < limit && lists.some((l) => i < l.length); i++) {
      for (const l of lists) if (i < l.length && out.length < limit) out.push(l[i][0]);
    }
    return out;
  }

  // -- ana sayfa şeridi --
  const FLAME = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2c1 3.5-1.6 5.3-2.8 7.4C8 11.5 8.3 14 10 15c-.3-1.7.6-3 2-4 .2 2.4 2.8 3.4 2.8 6 0 2.1-1.6 3.8-3.8 4C7.5 21.3 5 18.6 5 15.3 5 9.6 11 7.6 12 2zm3.3 6.2c2.6 1.9 3.7 4.6 3.7 7 0 3.2-2.3 6-5.5 6.7 1.6-1 2.6-2.7 2.6-4.6 0-3.2-2.4-4.3-2-7.3.4-.6.8-1.2 1.2-1.8z"/></svg>`;
  function todayStripHtml() {
    const st = streakInfo();
    const day = study.days[todayKey()] || { n: 0 };
    const due = dueCards().filter(([id]) => bySlug[courseOfId(id)]).length;
    const mist = openMistakes().length;
    const goalPct = Math.min(100, Math.round((day.n / study.goal) * 100));
    const plan = activePlan();
    return `<section class="today-strip" aria-label="Bugünkü çalışma">
      <a class="ts-item ts-streak${st.today ? " lit" : ""}" href="#/calisma">${FLAME}<span><b>${st.n}</b> gün seri</span></a>
      <a class="ts-item ts-goal" href="#/calisma"><span class="ring" style="--p:${goalPct}"><i>${goalPct}%</i></span><span><b>${day.n}/${study.goal}</b> bugünkü hedef</span></a>
      <a class="ts-item" href="#/tekrar"><span><b>${due}</b> tekrar bekliyor</span></a>
      <a class="ts-item" href="#/hatalar"><span><b>${mist}</b> açık hata</span></a>
      ${plan ? `<a class="ts-item ts-plan" href="#/plan" title="${esc(plan.exam.name)}"><span>${plan.days === 0 ? "<b>Sınav bugün</b>" : `${plan.scope === "vize" ? "Vizeye" : "Finale"} <b>${plan.days}</b> gün`}</span></a>` : ""}
      ${plan && plan.days <= 3 ? `<a class="ts-item" href="#/son72" title="Sınav haftası"><span>Son 72 saat</span></a><a class="ts-item" href="#/sontur" title="Sınav sabahı"><span>Son Tur</span></a>` : ""}
      <a class="btn ts-cta" href="#/tekrar">${due ? "Tekrara başla" : "Yeni kart öğren"}</a>
    </section>`;
  }

  // -- #/calisma: çalışma masası (seri, hedef, haftalık özet, ısı haritası, ayarlar) --
  function weekStats(offsetWeeks) {
    const now = new Date();
    const monday = dayStart(addDays(now.getTime(), -((now.getDay() + 6) % 7) - 7 * offsetWeeks));
    const s = { n: 0, ok: 0, rev: 0, read: 0, active: 0 };
    for (let i = 0; i < 7; i++) {
      const k = dayKey(addDays(monday, i));
      const r = study.days[k];
      if (r) { s.n += r.n; s.ok += r.ok; s.rev += r.rev; s.read += r.read; }
      if (isActive(k)) s.active++;
    }
    return s;
  }
  function trend(a, b) {
    if (a === b) return `<span class="trend">aynı</span>`;
    return a > b ? `<span class="trend up">▲ ${a - b}</span>` : `<span class="trend down">▼ ${b - a}</span>`;
  }
  function heatmapHtml(weeks) {
    const today = Date.now();
    const start = addDays(dayStart(today), -((new Date(today).getDay() + 6) % 7) - 7 * (weeks - 1));
    let cells = "";
    for (let w = 0; w < weeks; w++) {
      for (let d = 0; d < 7; d++) {
        const t = addDays(start, w * 7 + d);
        const k = dayKey(t);
        if (t > today) { cells += `<i class="hm-cell future"></i>`; continue; }
        const r = study.days[k];
        const n = r ? r.n + r.read * 3 + (r.vid || 0) * 3 + (r.lis || 0) * 3 + (r.kav || 0) + (r.game || 0) * 2 : 0;
        const lvl = study.frozen.includes(k) && !n ? "frz" : n === 0 ? 0 : n < 10 ? 1 : n < 25 ? 2 : n < 50 ? 3 : 4;
        cells += `<i class="hm-cell l${lvl}" title="${fmtDay(k)}: ${r ? `${r.n} soru, ${r.read} bölüm${r.vid ? `, ${r.vid} video` : ""}${r.lis ? `, ${r.lis} dinleme` : ""}${r.kav ? `, ${r.kav} kavram` : ""}${r.game ? `, ${r.game} oyun` : ""}` : lvl === "frz" ? "seri donduruldu" : "çalışılmadı"}"></i>`;
      }
    }
    return `<div class="heatmap" style="--weeks:${weeks}" role="img" aria-label="Son ${weeks} haftanın çalışma takvimi">${cells}</div>
      <div class="hm-legend"><span>Az</span><i class="hm-cell l0"></i><i class="hm-cell l1"></i><i class="hm-cell l2"></i><i class="hm-cell l3"></i><i class="hm-cell l4"></i><span>Çok</span><i class="hm-cell lfrz"></i><span>Dondurma</span></div>`;
  }
  function forecastHtml() {
    const start = dayStart(Date.now());
    const counts = Array.from({ length: 7 }, (_, i) => {
      const from = i === 0 ? -Infinity : addDays(start, i), to = addDays(start, i + 1);
      return Object.values(study.cards).filter((c) => c.due >= from && c.due < to).length;
    });
    const max = Math.max(1, ...counts);
    const names = ["Bugün", "Yarın"].concat(Array.from({ length: 5 }, (_, i) => ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"][new Date(addDays(start, i + 2)).getDay()]));
    return `<div class="forecast">${counts.map((n, i) => `<div class="fc-col"><span class="fc-n">${n}</span><i style="height:${Math.round((n / max) * 100)}%"></i><span class="fc-d">${names[i]}</span></div>`).join("")}</div>`;
  }
  function deckLevels() {
    const out = { learning: 0, young: 0, mature: 0 };
    for (const c of Object.values(study.cards)) {
      if (c.ok === false || c.s < 3) out.learning++;
      else if (c.s < 21) out.young++;
      else out.mature++;
    }
    return out;
  }
  // Yedek hatırlatması: ilerleme yalnızca bu tarayıcıda; uzun süre yedek alınmadıysa masada bir kez sorulur.
  function backupReminderHtml() {
    const total = Object.keys(study.cards).length
      + Object.values(study.gloss || {}).reduce((n, l) => n + (l ? l.length : 0), 0);
    if (total < 20 || (study.backupSnooze && Date.now() - study.backupSnooze < 7 * DAY_MS)) return "";
    const days = study.backupAt ? Math.floor((Date.now() - study.backupAt) / DAY_MS) : null;
    if (days !== null && days < 30) return "";
    return `<section class="desk-card desk-backup">
      <h3>Yedeğini al</h3>
      <p class="muted">${days === null ? "Hiç yedek almadın." : `Son yedeğin ${days} gün önce.`} ${total} kayıt (soru kartı ve kelime) yalnızca bu tarayıcıda duruyor; tarayıcı verisi silinirse gider.</p>
      <div class="btn-row"><a class="btn" href="#/cevrimdisi?b=yedek">Yedek al</a><button class="btn ghost" type="button" id="backup-later">Bir hafta sonra</button></div>
    </section>`;
  }

  function viewStudyDesk() {
    const st = streakInfo();
    const day = study.days[todayKey()] || { n: 0, ok: 0, rev: 0, read: 0 };
    const due = dueCards().filter(([id]) => bySlug[courseOfId(id)]).length;
    const mist = openMistakes().length;
    const goalPct = Math.min(100, Math.round((day.n / study.goal) * 100));
    const w = weekStats(0), pw = weekStats(1);
    const acc = w.n ? pct(w.ok / w.n) : "-";
    const lv = deckLevels();
    const total = Object.keys(study.cards).length;
    const frz = freezeUsedThisMonth();
    const sel = new Set(studyCourses());
    return `<p class="eyebrow">Öğrenme döngüsü</p><h1>Çalışma masan</h1>
      <p class="lead muted">Her gün biraz: unutmak üzere olduğun sorular tekrar kuyruğuna gelir, yanlışların ayrı bir listede toplanır, serin ve hedefin burada izlenir.</p>
      ${planCardHtml() || `<a class="desk-card plan-card plan-empty" href="#/plan"><div><span class="desk-k">Sınav planı</span><p class="plan-today">Sınav tarihini seç, her gün ne çalışacağını planlayalım.</p></div><span class="btn ghost">Plan oluştur</span></a>`}
      <div class="desk-grid">
        <section class="desk-card desk-streak${st.today ? " lit" : ""}">
          <div class="desk-big">${FLAME}<b>${st.n}</b><span>gün seri</span></div>
          <p class="muted">${st.today ? "Bugün çalıştın, seri güvende." : st.n ? "Seriyi korumak için bugün en az bir soru çöz, bir bölüm oku ya da bir kelime tekrar et." : "Bir soru çözerek ya da bir bölüm okuyarak seriyi başlat."}</p>
          <p class="desk-meta">En uzun seri: <b>${Math.max(bestStreak(), st.n)}</b> gün · Seri dondurma: ${frz ? `bu ay ${fmtDay(frz)} günü kullanıldı` : "bu ay 1 hakkın var (tek boş gün seriyi bozmaz)"}</p>
        </section>
        <section class="desk-card desk-goal">
          <div class="goal-ring" style="--p:${goalPct}"><div><b>${day.n}</b><span>/ ${study.goal} soru</span></div></div>
          <div>
            <h3>Bugünkü hedef</h3>
            <p class="muted">${day.n >= study.goal ? "Hedef tamam. Ekstra her soru bir sonraki tekrarı kolaylaştırır." : `Hedefe ${study.goal - day.n} soru kaldı.`}</p>
            <p class="desk-meta">${day.ok} doğru · ${day.rev} tekrar · ${day.read} bölüm okundu${day.vid ? ` · ${day.vid} video` : ""}${day.lis ? ` · ${day.lis} bölüm dinlendi` : ""}${day.kav ? ` · ${day.kav} kavram` : ""}${day.gl ? ` · ${day.gl} kelime` : ""}${day.game ? ` · ${day.game} oyun` : ""}</p>
          </div>
        </section>
        <a class="desk-card desk-action" href="#/tekrar">
          <span class="desk-k">Aralıklı tekrar</span>
          <b class="desk-n">${due}</b>
          <span>${due ? "kart bugün tekrar bekliyor" : "kart bekliyor, bugünlük tamam"}${freshLeftToday() ? ` · ${freshLeftToday()} yeni kart hakkı` : ""}</span>
          <span class="btn">${due ? "Tekrara başla" : "Yeni kart öğren"}</span>
        </a>
        <a class="desk-card desk-action" href="#/hatalar">
          <span class="desk-k">Hatalarım</span>
          <b class="desk-n">${mist}</b>
          <span>${mist ? "soruyu henüz düzeltmedin" : "açık hata yok"}</span>
          <span class="btn ghost">${mist ? "Yanlışlarımı çöz" : "Listeye bak"}</span>
        </a>
        ${kavramDeskHtml()}
        ${ansDeskHtml()}
        ${glossDeskHtml()}
        ${marksDeskHtml()}
        ${backupReminderHtml()}
      </div>
      <div class="btn-row desk-links"><a class="btn ghost" href="#/ezan">Ezan Arası (${ezanDay(todayKey()).filter(Boolean).length}/${EZAN.length})</a><a class="btn ghost" href="#/yuruyus">Yürüyüş Sınavı</a><a class="btn ghost" href="#/karisik">Karışık test</a><a class="btn ghost" href="#/deneme">Deneme vizesi</a><a class="btn ghost" href="#/karisik?mod=deneme">Deneme sınavı</a>${goldenCourses().length ? `<a class="btn ghost" href="#/altin">Altın Sınav</a>` : ""}<a class="btn ghost" href="#/terazi">Eminlik Terazisi</a><a class="btn ghost" href="#/ters">Ters Sınav</a><a class="btn ghost" href="#/analiz">Gelişim analizi</a><a class="btn ghost" href="#/zayif">Zayıf kavramlar</a><a class="btn ghost" href="#/ansiklopedi">Ansiklopedim</a><a class="btn ghost" href="#/sikcikan">Sık çıkan konular</a><a class="btn ghost" href="#/puan">Not hesaplayıcı</a><a class="btn ghost" href="#/oyunlar">Bulmaca ve kelime oyunları</a>${harfCourse() ? `<a class="btn ghost" href="#/harfler">Osmanlıca harf atölyesi</a>` : ""}</div>
      ${resumeVideoHtml()}
      <h2>Bu hafta</h2>
      <div class="week-grid">
        <div class="stat"><b>${w.n}</b><span>soru</span> ${trend(w.n, pw.n)}</div>
        <div class="stat"><b>${acc}</b><span>doğruluk</span></div>
        <div class="stat"><b>${w.rev}</b><span>tekrar</span> ${trend(w.rev, pw.rev)}</div>
        <div class="stat"><b>${w.read}</b><span>bölüm</span> ${trend(w.read, pw.read)}</div>
        <div class="stat"><b>${w.active}/7</b><span>aktif gün</span></div>
      </div>
      <p class="muted small">Geçen hafta: ${pw.n} soru, ${pw.rev} tekrar, ${pw.read} bölüm, ${pw.active} aktif gün.</p>
      <div class="desk-two">
        <section class="desk-card">
          <h3>Son 16 hafta</h3>
          ${heatmapHtml(16)}
        </section>
        <section class="desk-card">
          <h3>Önümüzdeki 7 gün</h3>
          ${total ? forecastHtml() : `<p class="muted">Kart desteğin boş. Bir sınav çöz ya da tekrar sayfasından yeni kart öğren.</p>`}
          <p class="desk-meta">Destede <b>${total}</b> kart: ${lv.learning} öğreniliyor · ${lv.young} pekişiyor · ${lv.mature} oturmuş (3 haftadan uzun aralık)</p>
        </section>
      </div>
      <h2>Ayarlar</h2>
      <form class="desk-card desk-settings" id="study-settings">
        <label>Günlük hedef
          <select name="goal">${GOAL_OPTIONS.map((n) => `<option value="${n}"${n === study.goal ? " selected" : ""}>${n} soru</option>`).join("")}</select>
        </label>
        <label>Günde yeni kart
          <select name="newPerDay">${NEW_OPTIONS.map((n) => `<option value="${n}"${n === study.newPerDay ? " selected" : ""}>${n ? n + " kart" : "Kapalı"}</option>`).join("")}</select>
        </label>
        <label class="chk"><input type="checkbox" name="conf"${study.confOff ? "" : " checked"}> Soruları kontrol etmeden önce "Emin misin?" diye sor</label>
        <fieldset><legend>Tekrara katılan dersler</legend>
          ${COURSES.map((c) => `<label class="chk"><input type="checkbox" name="course" value="${esc(c.slug)}"${sel.has(c.slug) ? " checked" : ""}> ${esc(c.subject)}</label>`).join("")}
        </fieldset>
        <fieldset><legend>Günlük hatırlatıcı</legend>
          <div class="remind-row"><label>Saat <input type="time" name="remind" value="${esc(study.remind || "20:30")}"></label>
            <button class="btn ghost" type="button" id="remind-ics">Takvime ekle</button></div>
          <p class="muted small">Site bildirim gönderemez; her gün bu saatte tekrar eden bir takvim etkinliği indirilir, hatırlatmayı telefonunun takvimi yapar. Saati değiştirirsen eski etkinliği takviminden silip yenisini ekle.</p>
        </fieldset>
        <p class="muted small">Ayarlar ve tekrar geçmişi bu tarayıcıda saklanır; <a href="#/cevrimdisi?b=yedek">yedek koduna</a> dahildir. Yazı boyutu, satır aralığı ve yazı tipi üst çubuktaki <b>Aa</b> düğmesinde. Notlar dinlenirken cihazın <b>okuma sesi</b> kullanılır; eksik dilin nasıl ekleneceğini <a href="#/ses">Okuma sesi</a> sayfasında anlatıyoruz.</p>
      </form>`;
  }
  // Günlük çalışma hatırlatıcısı: her gün aynı saatte tekrar eden, yerel saatli takvim etkinliği.
  function remindIcs(hhmm) {
    const [h, m] = (/^\d\d:\d\d$/.test(hhmm) ? hhmm : "20:30").split(":").map(Number);
    const p2 = (x) => String(x).padStart(2, "0");
    const now = new Date();
    const day = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}`;
    const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const fold = (s) => s.replace(/[\\;,]/g, (x) => "\\" + x);
    return ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${fold(CONFIG.name)}//Gunluk hatirlatici//TR`, "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      "BEGIN:VEVENT", `UID:gunluk-${CONFIG.storageKey}@${location.host || "site"}`, `DTSTAMP:${stamp}`,
      `DTSTART:${day}T${p2(h)}${p2(m)}00`, "DURATION:PT30M", "RRULE:FREQ=DAILY",
      `SUMMARY:${fold("Ders çalışma zamanı · " + CONFIG.name)}`,
      `DESCRIPTION:${fold("Bugünün tekrarları ve günlük hedefin: " + location.origin + location.pathname + "#/calisma")}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:PT0M", `DESCRIPTION:${fold("Ders çalışma zamanı")}`, "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"].join("\r\n") + "\r\n";
  }
  function bindStudyDesk() {
    const f = document.getElementById("study-settings");
    if (!f) return;
    f.addEventListener("change", () => {
      study.goal = +f.goal.value || 20;
      study.newPerDay = +f.newPerDay.value;
      study.confOff = !f.conf.checked;
      if (/^\d\d:\d\d$/.test(f.remind.value)) study.remind = f.remind.value;
      const picked = [...f.querySelectorAll("[name=course]:checked")].map((x) => x.value);
      study.courses = picked.length === COURSES.length ? null : picked;
      saveStudy();
      showToast("Ayarlar kaydedildi.");
    });
    document.getElementById("remind-ics").onclick = () => {
      const t = /^\d\d:\d\d$/.test(f.remind.value) ? f.remind.value : "20:30";
      study.remind = t;
      saveStudy();
      const url = URL.createObjectURL(new Blob([remindIcs(t)], { type: "text/calendar;charset=utf-8" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: `gunluk-calisma-${t.replace(":", "")}.ics` });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast(`Takvim dosyası indirildi. Açınca her gün saat ${t} için hatırlatma kurulur.`);
    };
  }

  // -- #/tekrar ve #/hatalar oturumları (aynı motor) --
