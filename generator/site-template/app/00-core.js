/* Kişisel Üniversite: statik çalışma sitesi. window.UNIVERSITY ve window.COURSES'u data.js'ten okur. Arka uç yoktur. */
(function () {
  "use strict";

  const U = window.UNIVERSITY || {};
  const COURSES = window.COURSES || [];
  // Ağır veri paketleri (interactive/coursegraph/past_exams/unit_quizzes) rota
  // bazlı olarak sonradan yüklenir; bu yüzden window'dan her seferinde okunur.
  const INTERACTIVE = () => window.INTERACTIVE || {};
  const CG = () => window.CG || { items: [], edges: {} };
  const CHAT = () => window.CHAT || {};
  // CourseGraph site katmanı (graphx.js): kitapla çelişen içerik işaretleri, kavram-soru bağları,
  // Osmanlıca bağlantıları. Her sayfada yüklenir (küçük), sitenin kendi soru kimlikleriyle yazılır.
  const CGX = () => window.CGX || { checks: [], q: {}, ch: {}, k: [] };
  const VERSION = (document.querySelector('meta[name="pu-version"]') || {}).content || "";
  const LAZY_BUNDLES = {
    interactive: "interactive.js",
    coursegraph: "coursegraph.js",
    past_exams: "past_exams.js",
    unit_quizzes: "unit_quizzes.js",
    chat: "chat.js",
    okuma: "okuma.js",
    cizgi: "cizgi.js",
    graphx: "graphx.js",
  };
  const loadedBundles = {};
  function ensureBundle(name) {
    if (loadedBundles[name]) return loadedBundles[name];
    loadedBundles[name] = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = LAZY_BUNDLES[name] + (VERSION ? "?v=" + VERSION : "");
      s.onload = () => resolve();
      s.onerror = () => { loadedBundles[name] = null; reject(new Error("bundle: " + name)); };
      document.head.appendChild(s);
    });
    return loadedBundles[name];
  }
  const DEFAULT_COLORS = { primary: "#1b2a4a", accent: "#b08d4a", paper: "#f8f4ea" };
  const slugify = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  // ---- yapılandırma (university.json'dan, build.py tarafından enjekte edilir) ----
  const CONFIG = {
    name: U.name || "Kişisel Üniversite",
    tagline: U.tagline || "",
    headline: U.headline || "",
    issuer: U.issuer || U.name || "Kişisel Üniversite",
    passMark: typeof U.passMark === "number" ? (U.passMark > 1 ? U.passMark / 100 : U.passMark) : 0.7,
    codePrefix: U.codePrefix || "PU",
    colors: Object.assign({}, DEFAULT_COLORS, U.colors || {}),
    showNotebookLinks: U.showNotebookLinks !== false,
    totalCourses: Math.max(COURSES.length, U.plannedCourses || 0),
    // Sabit anahtar (university.json storageKey): site adı değişse de öğrencinin ilerlemesi kaybolmaz.
    storageKey: "pu." + (U.storageKey || slugify(U.name) || "university") + ".v1",
  };

  // Kapı kancası. Herkese true döner. Dersleri veya belgeyi üyelere özel
  // yapmak için gövdeyi değiştirin (örneğin URL'de veya çerezde bir token kontrolü).
  function canAccess(feature) { // feature: "quiz" | "certificate"
    return true;
  }

  // Paleti uygula. Varsayılanlar sayfanın tam stil değerlerini korur.
  (function applyColors() {
    const r = document.documentElement.style, c = CONFIG.colors;
    if (c.primary !== DEFAULT_COLORS.primary) { r.setProperty("--navy", c.primary); r.setProperty("--navy-2", `color-mix(in srgb, ${c.primary} 80%, white)`); }
    if (c.accent !== DEFAULT_COLORS.accent) { r.setProperty("--gold", c.accent); r.setProperty("--gold-soft", `color-mix(in srgb, ${c.accent} 32%, white)`); }
    if (c.paper !== DEFAULT_COLORS.paper) r.setProperty("--ivory", c.paper);
  })();

  const bySlug = Object.fromEntries(COURSES.map((c) => [c.slug, c]));
  const app = document.getElementById("app");

  // ---- CourseGraph yerel arama (coursegraph.js) -----------------------------
  const TYPE_LABEL = {
    course: "Ders",
    chapter: "Bölüm",
    concept: "Kavram",
    event: "Olay",
    quiz_question: "Test",
    exam_question: "Sınav",
    quiz: "Quiz",
    exam: "Sınav",
    artifact: "Kaynak",
    past_exam: "Çıkmış Vize",
    past_question: "Çıkmış Soru",
    unit: "Ünite",
    keyword: "Anahtar",
    unit_quiz: "Ünite Quiz'i",
    unit_quiz_question: "Ünite Sorusu",
    comic_strip: "Çizgi Roman",
  };
  const TYPE_RANK = { course: 0, chapter: 1, concept: 2, quiz_question: 3, unit_quiz_question: 4, exam_question: 5, past_question: 6, unit: 7, unit_quiz: 8, keyword: 9, event: 10, artifact: 11, past_exam: 12, quiz: 13, exam: 14, comic_strip: 3 };

  // Tek Türkçe katlama tablosu: coursegraph/indexer.py TR_FOLD_MAP ile aynı olmalı (tests/test_turkish_fold.py).
  const CG_FOLD = { "ç": "c", "Ç": "c", "ğ": "g", "Ğ": "g", "ı": "i", "İ": "i", "I": "i", "ö": "o", "Ö": "o", "ş": "s", "Ş": "s", "ü": "u", "Ü": "u", "â": "a", "Â": "a", "î": "i", "Î": "i", "û": "u", "Û": "u" };
  const fold = (s) => String(s || "").replace(/[çÇğĞıİIöÖşŞüÜâÂîÎûÛ]/g, (ch) => CG_FOLD[ch]).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const tokenize = (s) => fold(s).split(/\s+/).filter(Boolean);
  const hayOf = (it) => it.hay || tokenize([it.title, it.snippet, it.definition, it.answer, it.course].filter(Boolean).join(" ")).join(" ");

  function scoreItem(it, terms, raw) {
    const hay = hayOf(it);
    const title = fold(it.title || "");
    let score = 0;
    for (const t of terms) {
      if (!hay.includes(t)) {
        // Kesme ve boşluk farkı: "mutezile" de "Mu'tezile"yi (hay: "mu tezile") bulsun.
        if (t.length < 5 || !(it._sq || (it._sq = hay.replace(/ /g, ""))).includes(t)) return 0;
        score += 1;
        continue;
      }
      if (title.includes(t)) score += title === t ? 12 : 6;
      else score += 2;
    }
    if (raw && hay.includes(raw)) score += 3;
    score += (TYPE_RANK[it.type] !== undefined ? 8 - TYPE_RANK[it.type] : 0);
    if (it.course && bySlug[it.course]) score += 1;
    return score;
  }

  function cgSearch(q, opts) {
    const o = opts || {};
    const raw = fold(q || "").trim();
    if (!raw) return [];
    const terms = raw.split(/\s+/).filter((t) => t.length >= 2);
    if (!terms.length) return [];
    const limit = o.limit || 40;
    const hits = [];
    for (const it of CG().items || []) {
      if (o.type && it.type !== o.type) continue;
      if (o.course && it.course !== o.course) continue;
      const s = scoreItem(it, terms, raw);
      if (s > 0) hits.push({ item: it, score: s });
    }
    hits.sort((a, b) => b.score - a.score || (a.item.title || "").localeCompare(b.item.title || "", "tr"));
    return hits.slice(0, limit);
  }

  function cgRelated(id, limit) {
    const n = limit || 6;
    const cg = CG();
    const ids = (cg.edges && cg.edges[id]) || [];
    const out = [];
    const seen = new Set();
    for (const other of ids) {
      if (seen.has(other)) continue;
      seen.add(other);
      const it = (cg.items || []).find((x) => x.id === other);
      if (it) out.push(it);
      if (out.length >= n) break;
    }
    return out;
  }

  // ---- yardımcılar ----------------------------------------------------------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  // Bozuk yüzde-kodlaması (ör. "%E0%A4%A") decodeURIComponent'i fırlatıp yönlendiriciyi
  // durdurmasın: çözülemeyen parça ham hâliyle geçer.
  const safeDecode = (s) => { try { return decodeURIComponent(s); } catch (e) { return String(s ?? ""); } };
  // Dış veriden gelen bağlantı yalnızca http(s) ya da göreli yol olabilir; javascript:/data:/vbscript:
  // gibi şemalar "#"e düşer. Kontrol, araya sokulan boşluk/kontrol karakterlerini ayıklayarak yapılır.
  const safeHref = (u) => {
    const raw = String(u ?? "").trim();
    const probe = raw.replace(/[\u0000-\u0020\u007F]+/g, "").toLowerCase();
    const scheme = probe.match(/^([a-z][a-z0-9+.-]*):/);
    return scheme && scheme[1] !== "http" && scheme[1] !== "https" ? "#" : raw;
  };
  const pct = (x) => Math.round(x * 100) + "%";
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const code = (i) => `${CONFIG.codePrefix} ${101 + i * 10}`;
  const noun = (c, n) => (c.kind === "sources" ? "kaynak" : "ders");
  // Türkçe ad çekimi: sayı addan önce geldiğinde ad tekil kalır ("0 kaynak", "5 kaynak"),
  // eki ise adın kendi yapısı belirler (kaynak → kaynağı, ders → dersi).
  const NOUN_FORMS = {
    kaynak: { acc: "kaynağı", abl: "kaynağından", pl: "kaynaklar", plGen: "kaynakların", plAbl: "kaynaklarından" },
    ders: { acc: "dersi", abl: "dersinden", pl: "dersler", plGen: "derslerin", plAbl: "derslerinden" },
  };
  function nounForm(c, form, n) {
    const base = noun(c, n);
    // 0 kaynak: belirtme ve -den eki düşer, ad yalın kalır.
    if (n === 0 && (form === "acc" || form === "abl")) return base;
    return (NOUN_FORMS[base] || {})[form] || base;
  }
  // Site iki yoldan da beslenebilir: NotebookLM defterleri ya da elle yazilmis dersler.
  // Bu iki bayrak, NotebookLM'e atif yapan her metni yalnizca gercekten defter varsa gosterir.
  const HAS_NOTEBOOK = COURSES.some((c) => !!c.notebook);
  const HAS_QUIZ = COURSES.some((c) => (c.quiz || []).length > 0);
  const byline = (c) => [c.professor, c.school].filter(Boolean).join(", ");
  const isYouTube = (u) => /youtube\.com|youtu\.be/.test(u || "");
  // Görseller: build.py her JPG için boyutu ve WebP kopyalarını (tam boy + varsa 640px -sm)
  // window.OFFLINE.images içine yazar. WebP'yi destekleyen tarayıcı onu, diğerleri JPG'yi alır;
  // width/height sayfa kaymasını önler. data-full yakınlaştırmada açılacak tam boy dosyadır.
  const IMAGES = (window.OFFLINE && window.OFFLINE.images) || {};
  const fullImage = (src) => (IMAGES[src] ? String(src).replace(/\.jpg$/i, ".webp") : src);
  function imgTag(src, alt, extra) {
    if (!src) return "";
    const info = IMAGES[src];
    const img = (attrs) => `<img src="${esc(src)}"${attrs} alt="${esc(alt)}" loading="lazy" decoding="async" data-full="${esc(fullImage(src))}"${extra || ""}>`;
    if (!info) return img("");
    const [w, h, hasSmall] = info;
    const base = String(src).replace(/\.jpg$/i, "");
    const set = (hasSmall ? `${base}-sm.webp 640w, ` : "") + `${base}.webp ${w}w`;
    return `<picture><source type="image/webp" srcset="${esc(set)}" sizes="(max-width: 760px) 100vw, 720px">${img(` width="${w}" height="${h}"`)}</picture>`;
  }

  // Çok sayfalı infografik setleri: ilk sayfa hemen, kalanlar "Devamını yükle" ile (template içinde
  // durdukları için o ana kadar indirilmezler).
  function pagedHtml(items) {
    if (items.length < 2) return items.join("");
    const rest = items.length - 1;
    return `${items[0]}<template>${items.slice(1).join("")}</template><button type="button" class="btn ghost more-pages" data-more-pages>Devamını yükle (${rest} sayfa daha)</button>`;
  }

  // Arap harfli (Osmanlıca) metin: kaçışlı HTML içindeki Arapça dizileri sağdan sola bir span'e sarar.
  const OTA_RUN = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+(?:[\s\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]*[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF])?/g;
  // Sesli okunuş: data/<slug>/okunus.json (Arap harfli dizi → Latin okunuş). Okunuşu bilinen dizi
  // dokunulabilir olur; cihazın Türkçe metin okuma sesiyle okunur (ek dosya indirmez, internetsiz çalışır).
  const otaKey = (s) => String(s).replace(/ی/g, "ى").replace(/ک/g, "ك").replace(/\s+/g, " ").trim();
  const otaBare = (s) => s.replace(/[\u064B-\u0652\u0670]/g, "");
  const OKUNUS = new Map();
  for (const c of COURSES) for (const [k, v] of Object.entries(c.okunus || {})) {
    OKUNUS.set(otaKey(k), v);
    if (!OKUNUS.has(otaBare(otaKey(k)))) OKUNUS.set(otaBare(otaKey(k)), v);
  }
  const otaSay = (m) => { const k = otaKey(m); return OKUNUS.get(k) || OKUNUS.get(otaBare(k)) || ""; };
  const ota = (html) => String(html).replace(OTA_RUN, (m) => {
    const say = "speechSynthesis" in window ? otaSay(m) : "";
    return say
      ? `<span class="ota say" lang="ota" dir="rtl" data-say="${esc(say)}" role="button" tabindex="0" title="Dinle: ${esc(say)}">${m}</span>`
      : `<span class="ota" lang="ota" dir="rtl">${m}</span>`;
  });
  const txt = (s) => ota(esc(s));
  // Düğme/etiket içinde iç içe dokunulabilir öğe olmasın: okunuşsuz sarma.
  const txtPlain = (s) => esc(s).replace(OTA_RUN, (m) => `<span class="ota" lang="ota" dir="rtl">${m}</span>`);
  // Sınav kâğıdından kırpılmış Osmanlıca görsel; boyut [genişlik, yükseklik] 2x çözünürlüktedir.
  function otaImg(src, size, alt, scale) {
    if (!src) return "";
    const w = size && size[0] ? ` width="${Math.round(size[0] * (scale || 0.4))}"` : "";
    return `<img class="ota-img" src="${esc(src)}"${w} alt="${esc(alt || "Osmanlıca ifade")}" loading="lazy" decoding="async">`;
  }
  // Soru gövdesi: stemParts varsa (metin + görsel parçaları) onları, yoksa düz metni basar.
  function stemHtml(q) {
    if (!Array.isArray(q.stemParts) || !q.stemParts.length) return txt(q.question || q.stem || "");
    // Sınav PDF'inde soru gövdesi resim: okunur olsun diye çeviriyazıyı göster, aslını açılır kutuda ver.
    const src = q.stemParts.map((p) => (p.img ? otaImg(p.img, [p.w, p.h], "", 0.5) : txt(p.text))).join(" ");
    return `${txt(q.question || q.stem || "")}<details class="ota-src"><summary>Sınav kâğıdındaki hâli</summary><div>${src}</div></details>`;
  }
  function optHtml(o, plain) {
    return (o.image ? otaImg(o.image, o.imageSize, "", 0.62) + (o.text ? " " : "") : "") + (plain ? txtPlain : txt)(o.text || "");
  }

  function load() {
    try { return JSON.parse(localStorage.getItem(CONFIG.storageKey)) || {}; } catch (e) { return {}; }
  }
  function save(p) {
    try { localStorage.setItem(CONFIG.storageKey, JSON.stringify(p)); } catch (e) { /* özel mod: ilerleme yalnızca bu sekmede yaşar */ }
  }
  let progress = load();

  function courseStatus(slug) {
    const r = progress[slug];
    if (!r) return { label: "Başlanmadı", cls: "none" };
    return r.passed ? { label: "Geçti " + pct(r.best), cls: "pass" } : { label: "En iyi " + pct(r.best), cls: "fail" };
  }
  const passedCount = () => COURSES.filter((c) => progress[c.slug] && progress[c.slug].passed).length;

  let katexP = null;
  function ensureKatex() {
    if (window.renderMathInElement) return Promise.resolve();
    if (katexP) return katexP;
    const base = "vendor/katex/";
    const load = (src) => new Promise((res, rej) => {
      const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
    // Stil de yerelden gelir (CSP: script-src 'self'); bir kez eklenir.
    if (!document.querySelector("link[data-katex]")) {
      const css = document.createElement("link");
      css.rel = "stylesheet"; css.href = base + "katex.min.css"; css.setAttribute("data-katex", "");
      document.head.appendChild(css);
    }
    // auto-render, katex yüklendikten sonra gelmeli: paralel yüklemede katex henuz tanimli
    // olmadigi icin auto-render "ParseError" okumaya calisiyor ve hata veriyordu.
    katexP = load(base + "katex.min.js")
      .then(() => load(base + "contrib/auto-render.min.js"))
      .catch(() => { katexP = null; });
    return katexP;
  }

  // KaTeX'in auto-render'i metindeki herhangi iki "$" isaretini eslestirir. Urun adlarindaki
  // isaretler (CDB$ROOT, $ORACLE_HOME) formul degildir: isaretin solunda ya da saginda harf
  // varsa ya da icerigi boslukla basliyorsa matematik sayilmaz. LaTeX ayraci olanlar
  // (\\(, \\)) yalnizca eslesmis bir cift varsa sayilir.
  const MATH_MARK = /(^|[^\w$])\$(?:[^$\s][^$\n]*[^$\s]|[^$\s])\$(?![\w$])|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/;

  // Gecerli matematik ciftleri disinda kalan "$" sayisi: urun adlarindaki isaretler.
  function strayDollars(text) {
    const total = (text.match(/\$/g) || []).length;
    let inMath = 0;
    const re = new RegExp(MATH_MARK.source, "g");
    let m;
    while ((m = re.exec(text)) !== null) {
      for (let i = 0; i < m[0].length; i++) if (m[0][i] === "$") inMath++;
    }
    return total - inMath;
  }

  function typeset(el) {
    // KaTeX yalnızca metinde formül işareti varsa yüklenir (dış sunucuya gereksiz istek ve çevrimdışı hata olmasın).
    const text = el.textContent || "";
    if (!MATH_MARK.test(text)) return;
    // Matematik disi "$" isareti varsa (CDB$ROOT gibi urun adlari) bu ogeyi hic typeset etme:
    // KaTeX'in auto-render'i iki isareti de eslestirip urun adini bozardi.
    if (strayDollars(text) > 0) return;
    ensureKatex().then(() => {
      if (window.renderMathInElement) {
        window.renderMathInElement(el, {
          delimiters: [{ left: "$$", right: "$$", display: true }, { left: "\\[", right: "\\]", display: true },
            { left: "\\(", right: "\\)", display: false }, { left: "$", right: "$", display: false }],
          throwOnError: false,
          output: "mathml",
        });
      }
    });
  }

  // NotebookLM notları için en küçük markdown: başlıklar, madde imleri, kalın.
  // Kitaptan (PDF) alınmış notlarda satırlar sayfa genişliğinde kırılmış, kelimeler yumuşak tire (U+00AD)
  // ile ikiye bölünmüş olabilir. Bölünmüş kelimeleri birleştir, cümle ortasında kırılan satırları aynı
  // paragrafa al; böylece metin hem düzgün görünür hem de sesli okumada kesik kesik okunmaz.
  const LIST_LINE = /^\s*(?:[*•-]\s|#|\d+[.)]\s|[A-ZÇĞİÖŞÜ][.)]\s|---)/;
  // Satır bağlaçla bitiyorsa ("19. ve" / "20. yüzyıl") cümle sürüyordur.
  const TR_LINK_END = /\s(?:ve|ile|veya|ya da|ya|yahut|ile|bir|olan|için|gibi|de|da|ki|ise|ama|fakat|ancak|hem|ne|en|çok|daha|sonra|önce|kadar|göre|karşı|dolayı|itibaren|beri|üzere|olarak|tarafından)$/u;
  const TR_MONTH_END = /\s\d{1,2} (?:Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık)$/u;
  const lowerShare = (s) => {
    const w = s.split(/\s+/).filter((x) => /^\p{L}/u.test(x));
    return w.length ? w.filter((x) => /^\p{Ll}/u.test(x)).length / w.length : 0;
  };
  function unwrap(text) {
    const lines = String(text || "").replace(/\u00ad[ \t]*\n[ \t]*/g, "").split("\n");
    const out = [];
    let last = ""; // bir önceki fiziksel satır (birleştirilmiş paragrafın tamamı değil)
    for (const raw of lines) {
      const line = raw.trim();
      const p = last;
      // Büyük harfle başlayan satır özel ad da olabilir başlık da: önceki satır uzunsa ya da kelimelerinin
      // çoğu küçük harfliyse (başlıklar Baş Harfleri Büyük yazılır) cümle sürüyor demektir.
      // Satır içi "•" listesi (anahtar sözcükler) ya da bağlaçla biten satır ("19. ve" / "20. yüzyıl") da sürer.
      const bulletRun = /^•\s/.test(line) && / • /.test(p);
      // Noktayla bitmemiş uzun düz yazı paragrafı ya da numaralı öğrenme çıktısı ("1 Mudanya Mütarekesi’nin Millî" /
      // "Mücadele’deki ...") büyük harfle başlayan özel adla sürebilir; "-bilme" ile biten çıktı ve "öğrenme çıktıları" kutusu biter.
      const para = out.length ? out[out.length - 1].trim() : "";
      const open = /[\p{L}\d’']$/u.test(p) && !/bilme$|çıktıları$|(?:Şekil|Tablo|Resim) [\d.]+$/iu.test(p) && !/^\d+\. Ünite/u.test(p) && !/^\d{1,2} \p{Lu}/u.test(line)
        && ((para.length >= 80 && (lowerShare(para) >= 0.5 || (/\p{L}, \p{L}/u.test(para) && lowerShare(para) >= 0.3)))
          || /^\d{1,2} \p{Lu}/u.test(para)
          // Cümle gibi başlayan satır ("Aynı günlerde ...") ya da satır içi virgül: başlıklar Baş Harfleri Büyük ve virgülsüzdür.
          || (p.length >= 35 && p.split(/\s+/).length >= 4 && (/^\p{Lu}[\p{Ll}’']+ \p{Ll}/u.test(p) || /\p{L}, \p{L}/u.test(p))));
      const dated = TR_MONTH_END.test(p) && /^\d{4}\b/.test(line); // "1 Kasım" / "1918 tarihinde"
      const linked = TR_LINK_END.test(p) || dated;
      const join = p && line && (bulletRun || linked || !LIST_LINE.test(line)) && !/^#/.test(p) && !/[.!?:;…"”)]$|⟧$/.test(p)
        && (bulletRun || linked || open || /^\p{Ll}/u.test(line) || /^[,.;:)]/.test(line) || /[,-]$/.test(p)
          || (/[\p{L}\d]$/u.test(p) && (p.length >= 45 || (p.split(/\s+/).length >= 4 && lowerShare(p) >= 0.5)))
          // İki satıra bölünmüş başlık: ikisi de kısa ve Baş Harfleri Büyük ("Bir İmparatorluğun" / "Dönüşümü").
          || (p.split(/\s+/).length >= 3 && p.length <= 50 && line.length <= 40 && !/^\d+\. Ünite/.test(p)
            && /^\p{Lu}/u.test(line) && lowerShare(p) < 0.5 && lowerShare(line) < 0.5 && !/\d/.test(line)));
      if (join) {
        const q = out[out.length - 1].trimEnd();
        out[out.length - 1] = /\p{L}-$/u.test(p) || /^[,.;:)]/.test(line) ? q + line : q + " " + line;
      } else out.push(raw);
      last = line;
    }
    return out.join("\n");
  }
  function md(text) {
    const inline = (s) => ota(esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>"));
    let html = "", inList = false;
    for (const raw of unwrap(text).split("\n")) {
      const line = raw.trim();
      const bullet = line.match(/^[*-]\s+(.*)/);
      if (bullet) { if (!inList) { html += "<ul>"; inList = true; } html += "<li>" + inline(bullet[1]) + "</li>"; continue; }
      if (inList) { html += "</ul>"; inList = false; }
      if (!line || /^[-*_]{3,}$/.test(line)) continue;
      const h = line.match(/^#{1,6}\s+(.*)/);
      html += h ? "<h4>" + inline(h[1]) + "</h4>" : "<p>" + inline(line) + "</p>";
    }
    return html + (inList ? "</ul>" : "");
  }

  // ---- amblem ----------------------------------------------------------------
  // Özgün marka: açık kitap ve arkasından yükselen ışık. Hiçbir okulun armasına ya da
  // bayrağa dayanmaz. Geometri `generator/site-template/crest.svg` ile birebir aynıdır
  // (ikisini de scripts/render_brand_icons.py üretir).
  function crest() {
    const P = CONFIG.colors.primary, A = CONFIG.colors.accent, C = CONFIG.colors.paper;
    return `<svg viewBox="0 0 100 118" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(CONFIG.name)} amblemi">
      <circle cx="50" cy="50" r="46.5" fill="${P}"/>
      <circle cx="50" cy="37" r="17" fill="${A}"/>
      <g fill="${A}">
        <path d="M51.3 16 L50 6 L48.7 16 Z"/>
        <path d="M60.37 18.7 L63.59 9.14 L58.04 17.56 Z"/>
        <path d="M41.96 17.56 L36.41 9.14 L39.63 18.7 Z"/>
        <path d="M66.92 24.5 L73.75 17.07 L65.25 22.51 Z"/>
        <path d="M34.75 22.51 L26.25 17.07 L33.08 24.5 Z"/>
      </g>
      <g stroke="${A}" stroke-width="2.2" stroke-linejoin="round" fill="${C}">
        <path d="M50 58 L52.21 57.48 L54.43 56.92 L56.64 56.32 L58.86 55.67 L61.07 54.99 L63.29 54.27 L65.5 53.5 L67.71 52.69 L69.93 51.85 L72.14 50.96 L74.36 50.03 L76.57 49.06 L78.79 48.05 L81 47 L81 70 L78.79 70.85 L76.57 71.67 L74.36 72.48 L72.14 73.27 L69.93 74.03 L67.71 74.78 L65.5 75.5 L63.29 76.2 L61.07 76.89 L58.86 77.55 L56.64 78.19 L54.43 78.82 L52.21 79.42 L50 80 L50 58 Z"/>
        <path d="M50 58 L47.79 57.48 L45.57 56.92 L43.36 56.32 L41.14 55.67 L38.93 54.99 L36.71 54.27 L34.5 53.5 L32.29 52.69 L30.07 51.85 L27.86 50.96 L25.64 50.03 L23.43 49.06 L21.21 48.05 L19 47 L19 70 L21.21 70.85 L23.43 71.67 L25.64 72.48 L27.86 73.27 L30.07 74.03 L32.29 74.78 L34.5 75.5 L36.71 76.2 L38.93 76.89 L41.14 77.55 L43.36 78.19 L45.57 78.82 L47.79 79.42 L50 80 L50 58 Z"/>
      </g>
      <path d="M50 58 L50 80" stroke="${A}" stroke-width="2.2" fill="none"/>
      <text x="50" y="112" text-anchor="middle" font-family="EB Garamond, Georgia, serif" font-size="9" letter-spacing="2" fill="${A}">${new Date().getFullYear()}</text>
    </svg>`;
  }
  document.querySelectorAll("[data-crest]").forEach((el) => (el.innerHTML = crest()));

  // Düzenleyici modu: siteyi bir kez "#/?duzenle=1" ile açan tarayıcı NotebookLM düzenleme düğmesini görür; "#/?duzenle=0" kapatır.
  const EDITOR_KEY = CONFIG.storageKey + ".editor";
  function isEditor() {
    try { return localStorage.getItem(EDITOR_KEY) === "1"; } catch (e) { return false; }
  }
  function setEditor(on) {
    try { if (on) localStorage.setItem(EDITOR_KEY, "1"); else localStorage.removeItem(EDITOR_KEY); } catch (e) { /* özel mod */ }
  }
  // NotebookLM'in yeni adresi; Notebook-Nest eklentisi iki adreste de çalışır.
  const notebookEditUrl = (c) => c.notebook.replace("//notebooklm.google.com", "//notebook.google.com");

  function notebookButton(c, ghost) {
    if (!CONFIG.showNotebookLinks || !c.notebook) return "";
    const open = `<a class="btn${ghost ? " ghost" : ""}" href="${esc(c.notebook)}" target="_blank" rel="noopener">NotebookLM'de aç</a>`;
    if (!isEditor()) return open;
    return open + `<a class="btn ghost" href="${esc(notebookEditUrl(c))}" target="_blank" rel="noopener" title="Notebook-Nest eklentisiyle kaynakları klasörle">NotebookLM'de düzenle</a>`
      + `<a class="btn ghost" href="#/eklenti">Eklentiyi kur</a>`;
  }

