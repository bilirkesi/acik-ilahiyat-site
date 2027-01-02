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

  // ---- sınav ----------------------------------------------------------------
  const GRADED = new Set(["multiple_choice", "multiple_select", "fill_in_the_blank"]);
  // Türkçe karakterleri ASCII karşılıklarına çevirip küçük harfe çevirerek karşılaştır.
  const TR_FOLD = CG_FOLD;  // tek Türkçe katlama tablosu (CG_FOLD)
  const norm = (s) => String(s || "").replace(/[çÇğĞıİIöÖşŞüÜâÂîÎûÛ]/g, (ch) => TR_FOLD[ch]).toLowerCase().replace(/\$/g, "").replace(/[^a-z0-9.%-]+/g, " ").trim();

  // "Emin misin?" satırı: cevabı kontrol etmeden önce isteğe bağlı Eminim / Kararsızım / Attım seçimi. Emin olup
  // yanlış yapılan sorular ("yanlış bildiklerin") Hatalarım'da öne çıkar, tahminle doğrular erken tekrar edilir.
  // Deneme sınavında ve sonuç listesinde gösterilmez (opts.conf === false).
  // Puanlar (Eminlik Terazisi, #/terazi) güvene dayalı puanlamadır (certainty-based marking): emin olma olasılığın
  // %80'in altındaysa "Eminim", %67'nin altındaysa "Kararsızım" demek puan kaybettirir; dürüst seçim kazandırır.
  // Değer kartta cf olarak durur: 1 eminim, 0.5 kararsızım, 0 attım.
  const CONF_LEVELS = [
    { v: 1, k: "s", t: "Eminim", ok: 3, no: -6 },
    { v: 0.5, k: "u", t: "Kararsızım", ok: 2, no: -2 },
    { v: 0, k: "g", t: "Attım", ok: 1, no: 0 },
  ];
  const confLevel = (v) => CONF_LEVELS.find((l) => l.v === v);
  const signed = (n) => (n > 0 ? "+" + n : n < 0 ? "\u2212" + -n : "0");
  function confHtml(q, i, opts) {
    if ((opts && opts.conf === false) || (study.confOff && !(opts && opts.conf === "force")) || !q._qid) return "";
    if (!Array.isArray(q.answerOptions) || !q.answerOptions.some((o) => o.isCorrect)) return "";
    return `<div class="conf-row" data-conf><span>Cevabından emin misin?</span>
      ${CONF_LEVELS.map((l) => `<label class="conf-opt"><input type="radio" name="conf${i}" value="${l.v}"><span>${l.t}${opts && opts.stakes ? ` <small>${signed(l.ok)} / ${signed(l.no)}</small>` : ""}</span></label>`).join("")}</div>`;
  }
  function topicOpenHtml(q, slug, bare) {
    if (!q) return "";
    const s = slug || q._slug || (q._qid ? String(q._qid).split(":")[1] : "");
    const c = bySlug[s];
    if (!c || !(c.chapters || []).length) return "";
    const meta = (Array.isArray(q.chapterMeta) ? q.chapterMeta : []).find((m) => m && +m.n > 0);
    const n = +((Array.isArray(q.chapters) ? q.chapters[0] : 0) || (meta && meta.n) || q._unit || q.unit || 0);
    if (!(n >= 1 && n <= c.chapters.length)) return "";
    const title = (meta && +meta.n === n && meta.title) || ((c.chapters[n - 1] || {}).title || "");
    const label = title ? `Konuyu aç · ${n}. ${title}` : "Konuyu aç";
    return `<p class="topic-open-row" data-noprint><a class="btn ghost topic-open" href="#/course/${c.slug}/chapter/${n}" target="_blank" rel="noopener" aria-label="${esc(label + ", yeni sekmede")}" title="${esc(label + ", yeni sekmede")}">Konuyu aç <span aria-hidden="true">↗</span></a>${title && !bare ? ` <span class="topic-open-title">${esc(n + ". " + title)}</span>` : ""}</p>`;
  }

  function questionHTML(q, i, opts) {
    const head = `<div class="qn">Soru ${(opts && opts.no) || i + 1}${GRADED.has(q.type) ? "" : " · Tartışma, puanlanmaz"}</div><div class="qt">${stemHtml(q)}</div>${topicOpenHtml(q)}`;
    if ((q.type === "multiple_choice" || q.type === "multiple_select") && Array.isArray(q.answerOptions)) {
      const type = q.type === "multiple_choice" ? "radio" : "checkbox";
      const opts2 = q.answerOptions.map((o, j) => `<label class="opt" data-opt="${j}"><input type="${type}" name="q${i}" value="${j}"><span>${optHtml(o, true)}</span></label><div class="rationale" data-rat="${j}" hidden>${txt(o.rationale || "")}</div>`).join("");
      return head + (q.type === "multiple_select" ? `<p class="muted" style="font-size:.85rem;margin-top:-.4rem">Doğru olan tüm seçenekleri işaretleyin.</p>` : "") + opts2 + confHtml(q, i, opts) + (q.hint ? `<details class="hint"><summary>İpucu</summary>${esc(q.hint)}</details>` : "");
    }
    if (q.type === "fill_in_the_blank") {
      return head + `<input type="text" name="q${i}" autocomplete="off" placeholder="Cevabınız">` + (q.hint ? `<details class="hint"><summary>İpucu</summary>${esc(q.hint)}</details>` : "");
    }
    return head + `<textarea name="q${i}" placeholder="Cevabınızı yazın, gönderdikten sonra örnek cevapla karşılaştırın."></textarea>`;
  }

  function grade(q, i, form) {
    if ((q.type === "multiple_choice" || q.type === "multiple_select") && Array.isArray(q.answerOptions)) {
      const chosen = new Set([...form.querySelectorAll(`[name=q${i}]:checked`)].map((x) => +x.value));
      const right = new Set(q.answerOptions.map((o, j) => (o.isCorrect ? j : -1)).filter((j) => j >= 0));
      return chosen.size === right.size && [...right].every((j) => chosen.has(j));
    }
    if (q.type === "fill_in_the_blank") {
      const v = norm(form.querySelector(`[name=q${i}]`).value);
      return [q.bestAnswer, ...(q.acceptableAnswers || [])].some((a) => norm(a) === v);
    }
    return null;
  }

  // ---- "Bana açıkla": yanlış cevaplanan soruyu Gemini'nin öğrenme modunda açar ------------------
  // Soru, şıklar, öğrencinin cevabı, doğru cevap, sitedeki açıklama ve ilgili bölüm tek bir istemde birleşir.
  // Gemini'nin bu adres biçimi resmî belgelenmemiştir; istem her durumda panoya da kopyalanır. Yalnız çevrimiçi görünür.
  const AI_URL = "https://gemini.google.com/guided-learning?query=";
  const AI_MAX = 1800; // adres çubuğu sınırı için istemin üst uzunluğu
  function plainOf(html) {
    const d = document.createElement("div");
    d.innerHTML = String(html || "");
    const img = d.querySelector("img");
    return { text: d.textContent.replace(/\s+/g, " ").trim(), img: !!img };
  }
  function aiPrompt(q, i, box) {
    const c = bySlug[q._slug || q.course];
    const stem = plainOf(stemHtml(q));
    const lines = [
      `${CONFIG.name} sitesinde${c ? ` "${c.subject}" dersine` : ""} çalışıyorum. Aşağıdaki soruyu yanlış cevapladım.`,
      "Doğru cevabı bana adım adım, ara sorular sorarak öğret ve benim cevabımın neden yanlış olduğunu açıkla. Ders kitabıyla çelişen bir şey söyleme; emin olmadığın yeri belirt. Türkçe cevap ver.",
      "",
      "Soru: " + (stem.text || "(Soru metni görsel olarak verilmiş.)") + (stem.img ? " [Soruda bir görsel var.]" : ""),
    ];
    let mine = "", right = "";
    if (Array.isArray(q.answerOptions)) {
      lines.push("Şıklar:");
      const picked = new Set([...box.querySelectorAll(`[name=q${i}]:checked`)].map((x) => +x.value));
      q.answerOptions.forEach((o, j) => {
        const t = `${LETTERS[j]}) ${plainOf(optHtml(o)).text}`;
        lines.push(t);
        if (picked.has(j)) mine += (mine ? "; " : "") + t;
        if (o.isCorrect) right += (right ? "; " : "") + t;
      });
      const why = q.answerOptions.filter((o, j) => picked.has(j) && o.rationale).map((o) => plainOf(txt(o.rationale)).text);
      if (why.length) lines.push("Seçtiğim şık hakkında sitedeki not: " + why.join(" "));
      const rwhy = q.answerOptions.filter((o, j) => o.isCorrect && !picked.has(j) && o.rationale).map((o) => plainOf(txt(o.rationale)).text);
      if (rwhy.length) lines.push("Doğru şık hakkında sitedeki not: " + rwhy.join(" "));
    } else if (q.type === "fill_in_the_blank") {
      const inp = box.querySelector(`[name=q${i}]`);
      mine = inp ? inp.value.trim() : "";
      right = String(q.bestAnswer || "");
    }
    lines.push("Benim cevabım: " + (mine || "(boş)"), "Doğru cevap: " + right);
    const sol = q.solution ? plainOf(txt(q.solution)).text : q.rationale ? String(q.rationale) : "";
    if (sol) lines.push("Sitedeki açıklama: " + sol);
    const ch = Array.isArray(q.chapterMeta) && q.chapterMeta[0];
    if (ch) lines.push(`İlgili bölüm: ${ch.n}. ${ch.title}${ch.summary ? ", " + ch.summary : ""}`);
    let text = lines.join("\n");
    if (text.length > AI_MAX) text = text.slice(0, AI_MAX - 1) + "…";
    return text;
  }
  function aiButton(q, i, box) {
    if (!(q.type === "multiple_choice" || q.type === "multiple_select" || q.type === "fill_in_the_blank")) return;
    const row = document.createElement("div");
    row.className = "ai-row";
    row.dataset.noprint = "";
    row.hidden = navigator.onLine === false;
    row.innerHTML = `<button type="button" class="btn ghost ai-btn">Bana açıkla <span class="muted small">· Gemini</span></button>
      <span class="muted small">Soru ve cevabın hazır bir istemle yapay zekâya gider; istem panoya da kopyalanır.</span>`;
    box.appendChild(row);
    row.querySelector("button").onclick = async () => {
      const text = aiPrompt(q, i, box);
      let copied = false;
      try { await navigator.clipboard.writeText(text); copied = true; } catch (e) { /* izin yok */ }
      const w = window.open(AI_URL + encodeURIComponent(text), "_blank", "noopener");
      if (!w && !copied) window.prompt("İstemi kopyala:", text);
      else showToast(copied ? "İstem panoya kopyalandı. Gemini soruyu açmazsa sohbet kutusuna yapıştır." : "Gemini açılıyor.");
    };
  }

  const aiOnline = () => document.querySelectorAll(".ai-row").forEach((r) => (r.hidden = navigator.onLine === false));
  window.addEventListener("online", aiOnline);
  window.addEventListener("offline", aiOnline);

  function showFeedback(q, i, ok, box) {
    const confIn = box.querySelector("[data-conf] input:checked");
    const conf = confIn ? +confIn.value : null;
    pendingConf = q._qid ? { id: q._qid, v: conf } : null;
    if ((q.type === "multiple_choice" || q.type === "multiple_select") && Array.isArray(q.answerOptions)) {
      q.answerOptions.forEach((o, j) => {
        const lab = box.querySelector(`[data-opt="${j}"]`);
        const picked = lab.querySelector("input").checked;
        if (o.isCorrect) lab.classList.add("correct");
        else if (picked) lab.classList.add("wrong");
        if (o.isCorrect || picked) box.querySelector(`[data-rat="${j}"]`).hidden = false;
      });
    }
    let fb = "";
    if (q.type === "fill_in_the_blank") fb = `<strong>Cevap:</strong> ${esc(q.bestAnswer)}. ${esc(q.rationale || "")}`;
    if (q.type === "short_answer" && q.grading) {
      fb = `<strong>Örnek cevap:</strong> ${esc(q.grading.modelAnswer)}` +
        (q.grading.requiredAttributes ? `<ul style="margin:.5rem 0 0">${q.grading.requiredAttributes.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : "");
    }
    if ((q.type === "multiple_choice" || q.type === "multiple_select") && q.solution) {
      fb = txt(q.solution);
    }
    if (fb || ok !== null) {
      const d = document.createElement("div");
      d.className = "feedback " + (ok === true ? "ok" : ok === false ? "no" : "");
      d.setAttribute("role", "status");
      d.innerHTML = (ok === true ? "<strong>Doğru.</strong> " : ok === false ? "<strong>Tam değil.</strong> " : "") + fb;
      box.appendChild(d);
      typeset(d);
    }
    if (conf === 1 && ok === false) box.insertAdjacentHTML("beforeend", `<p class="conf-note hc"><b>Emin olduğun bir yanlış.</b> Bunlar en değerli hatalar: doğrusunu şimdi dikkatle okursan kalıcı düzelir. Soru Hatalarım'da en üste alındı, yarınki tekrarın da ilk sorularından olacak.</p>`);
    else if (conf === 0 && ok === true) box.insertAdjacentHTML("beforeend", `<p class="conf-note"><b>Atarak doğru.</b> Bu soru bilinmiş sayılmaz; tekrar listesine erken gelecek.</p>`);
    if (q._qid) box.insertAdjacentHTML("beforeend", hookBox(q._qid));
    box.insertAdjacentHTML("beforeend", bookFlagHtml(q._qid));
    if (Array.isArray(q.chapterMeta) && q.chapterMeta.length) {
      const wrap = document.createElement("div");
      wrap.className = "solution-links";
      wrap.innerHTML = `<p class="solution-label">Çözüm · ilgili bölüm</p>` + q.chapterMeta.map((m) => {
        const slug = q._slug || q.course || "";
        const href = `#/course/${slug}/chapter/${m.n}`;
        return `<a class="solution-link" href="${href}">${esc(m.n)}. ${esc(m.title)}${m.summary ? `<span>${esc(m.summary)}</span>` : ""}</a>`;
      }).join("") + (q._examId ? `<button type="button" class="sol-copy sol-game-copy" data-q="${q._pos || (i || 0) + 1}">Bu sorunun linkini kopyala</button>` : "");
      box.appendChild(wrap);
      const copyBtn = wrap.querySelector(".sol-game-copy");
      if (copyBtn && q._examId) {
        const path = `#/course/${q._slug || q.course}/past/${encodeURIComponent(q._examId)}?soru=${q._pos || (i || 0) + 1}`;
        copyBtn.dataset.link = path;
        copyBtn.onclick = async () => {
          const abs = location.href.split("#")[0] + path;
          try { await navigator.clipboard.writeText(abs); copyBtn.textContent = "Kopyalandı"; }
          catch (_) { copyBtn.textContent = abs; }
          setTimeout(() => { copyBtn.textContent = "Bu sorunun linkini kopyala"; }, 2000);
        };
      }
    }
    if (ok === false) aiButton(q, i, box);
    box.querySelectorAll("input,textarea").forEach((x) => (x.disabled = true));
  }

  // ---- oyun modu sınavı (learnGitBranching golf ilhamlı) --------------------
  // progress[slug].game = { bestXp, bestStreak, bestTimeMs, runs }
  function gameStats(slug) {
    const r = progress[slug];
    return (r && r.game) || { bestXp: 0, bestStreak: 0, bestTimeMs: 0, runs: 0 };
  }
  function saveGameStats(slug, run) {
    const rec = progress[slug] || (progress[slug] = { best: 0, attempts: 0, passed: false, read: [] });
    const g = rec.game || (rec.game = { bestXp: 0, bestStreak: 0, bestTimeMs: 0, runs: 0 });
    g.bestXp = Math.max(g.bestXp, run.xp);
    g.bestStreak = Math.max(g.bestStreak, run.streak);
    if (run.timeMs > 0 && (g.bestTimeMs === 0 || run.timeMs < g.bestTimeMs)) g.bestTimeMs = run.timeMs;
    g.runs += 1;
    rec.best = Math.max(rec.best || 0, run.score);
    rec.passed = rec.passed || run.passed;
    rec.attempts = (rec.attempts || 0) + 1;
    rec.lastAt = new Date().toISOString();
    save(progress);
    return g;
  }

  function fmtMs(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m ? `${m}:${String(r).padStart(2, "0")}` : `${r}s`;
  }

  function quizHudHtml(c, idx, total) {
    const g = gameStats(c.slug);
    return `<div class="hud" id="quiz-hud">
      <div class="hud-item"><span class="hud-k">Soru</span><span class="hud-v" id="hud-idx">${idx + 1}/${total}</span></div>
      <div class="hud-item"><span class="hud-k">Doğru</span><span class="hud-v" id="hud-right">0</span></div>
      <div class="hud-item"><span class="hud-k">Seri</span><span class="hud-v" id="hud-streak">0</span></div>
      <div class="hud-item"><span class="hud-k">Puan</span><span class="hud-v" id="hud-xp">0</span></div>
      <div class="hud-item"><span class="hud-k">Süre</span><span class="hud-v" id="hud-time">0s</span></div>
      <div class="hud-item hud-best"><span class="hud-k">Rekor</span><span class="hud-v">${g.bestXp} XP · seri ${g.bestStreak}</span></div>
      <div class="hud-bar" aria-hidden="true"><i id="hud-bar" style="width:${(idx / total) * 100}%"></i></div>
    </div>`;
  }

  // Soru bankası boş olan ders (elle yazılmış taslak): sınav yolu kapalı, boş oyun açılmaz.
  function viewNoQuiz(c) {
    return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${esc(c.slug)}">${esc(c.subject)}</a> / Sınav</p>
      <h1>Bu derste henüz soru yok</h1>
      <p class="lead muted">${esc(c.course)} için soru bankası boş. Sorular eklendiğinde final sınavı burada açılır.</p>
      <div class="btn-row"><a class="btn" href="#/course/${esc(c.slug)}">Ders planına dön</a></div>`;
  }

  function viewQuiz(c, opts) {
    if (!canAccess("quiz")) return viewGate("quiz");
    const o = opts || {};
    const questions = o.questions || c.quiz;
    const title = o.title || "Final";
    const eyebrow = o.eyebrow || "Oyun modu · Final";
    const graded = questions.filter((q) => GRADED.has(q.type)).length;
    const r = progress[c.slug];
    const g = gameStats(c.slug);
    return `<p class="crumbs">${o.crumbs || `<a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / Sınav`}</p>
      <div class="quiz-head">
        <div><p class="eyebrow">${esc(eyebrow)}</p><h1 style="margin:0">${esc(o.heading || c.course)}</h1></div>
        <div class="muted" style="font-size:.9rem">${graded} puanlık soru · geçme ${pct(CONFIG.passMark)}${r ? ` · en iyi ${pct(r.best)}` : ""}</div>
      </div>
      <p class="muted">${o.lead || "Sorular sırayla gelir. Her doğru <strong>+10</strong>; seri katlayarak bonus verir. Yanlış seriyi sıfırlar."}</p>
      <div id="game-root" data-course="${esc(c.slug)}">
        ${quizHudHtml(c, 0, questions.length)}
        <div id="game-stage"></div>
        <div id="result"></div>
      </div>`;
  }

  function bindQuiz(c, opts) {
    const o = opts || {};
    const root = document.getElementById("game-root");
    const stage = document.getElementById("game-stage");
    if (!root || !stage) return;

    const questions = o.questions || c.quiz;
    const gameKey = o.gameKey || c.slug;
    let idx = 0;
    let right = 0;
    let streak = 0;
    let bestStreakRun = 0;
    let xp = 0;
    let gradedDone = 0;
    let gradedRight = 0;
    const t0 = Date.now();
    let timer = null;
    const perQ = {}; // süreler
    sessionBegin();

    const hud = (id) => document.getElementById(id);
    function paintHud() {
      if (!hud("hud-idx")) return clearInterval(timer); // başka sayfaya geçildi
      hud("hud-idx").textContent = `${Math.min(idx + 1, questions.length)}/${questions.length}`;
      hud("hud-right").textContent = String(right);
      hud("hud-streak").textContent = String(streak);
      hud("hud-xp").textContent = String(xp);
      hud("hud-time").textContent = fmtMs(Date.now() - t0);
      const bar = hud("hud-bar");
      if (bar) bar.style.width = (idx / questions.length) * 100 + "%";
    }

    function startTimer() {
      clearInterval(timer);
      timer = setInterval(paintHud, 500);
    }

    function showQuestion(i) {
      const q = questions[i];
      if (!q) { finish(); return; }
      const qStart = Date.now();
      stage.innerHTML = `<div class="q game-q" data-q="${i}">${questionHTML(q, i)}
        <div class="btn-row game-actions">
          <button class="btn" type="button" id="check-ans">Kontrol et</button>
          <button class="btn ghost" type="button" id="skip-q" hidden>Sonraki</button>
        </div>
      </div>`;
      paintHud();
      const box = stage.querySelector(".game-q");
      const check = document.getElementById("check-ans");
      const skip = document.getElementById("skip-q");
      check.focus();
      check.onclick = () => {
        const ok = grade(q, i, stage);
        showFeedback(q, i, ok, box);
        perQ[i] = Date.now() - qStart;
        const isGraded = GRADED.has(q.type);
        if (isGraded) {
          recordAnswer(q._qid, ok, null, "exam");
          gradedDone++;
          if (ok === true) {
            gradedRight++;
            right++;
            streak++;
            bestStreakRun = Math.max(bestStreakRun, streak);
            const bonus = streak >= 3 ? streak * 2 : 0;
            xp += 10 + bonus;
            box.classList.add("hit");
          } else {
            streak = 0;
            box.classList.add("miss");
          }
        } else {
          box.classList.add("skip-note");
        }
        check.hidden = true;
        skip.hidden = false;
        skip.textContent = i < questions.length - 1 ? "Sonraki soru" : "Sonucu gör";
        skip.focus();
        skip.onclick = () => { idx++; showQuestion(idx); };
        paintHud();
        box.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
      skip.onclick = () => {
        if (!check.hidden) {
          // bilerek geç: seriyi bozmadan, puan yok
          streak = 0;
          paintHud();
        }
        idx++;
        showQuestion(idx);
      };
      startTimer();
    }

    function finish() {
      sessionEnd();
      clearInterval(timer);
      const totalGraded = questions.filter((q) => GRADED.has(q.type)).length;
      const score = gradedDone ? gradedRight / gradedDone : 0;
      const passed = totalGraded > 0 && score >= CONFIG.passMark;
      const timeMs = Date.now() - t0;
      const avgMs = gradedDone ? Math.round(timeMs / Math.max(1, idx)) : 0;
      const run = { xp, streak: bestStreakRun, score, passed, timeMs, right: gradedRight, total: gradedDone };
      const g = saveGameStats(gameKey, run);
      const isRecord = xp >= g.bestXp && xp > 0;
      const box = document.getElementById("result");
      box.innerHTML = `<div class="result ${passed ? "pass" : "fail"} game-result">
        <p class="eyebrow">${passed ? "Geçti" : "Henüz geçemedi"}${isRecord ? " · Yeni rekor!" : ""}</p>
        <h2>${xp} XP · ${gradedRight}/${gradedDone} doğru · ${pct(score)}</h2>
        <ul class="game-stats">
          <li><b>${bestStreakRun}</b> en uzun seri</li>
          <li><b>${fmtMs(timeMs)}</b> toplam süre</li>
          <li><b>${fmtMs(avgMs)}</b> soru başına</li>
          <li><b>${g.bestXp}</b> rekor XP (${g.runs} deneme)</li>
        </ul>
        <p>${passed ? "Bu ders artık transkriptinizde." : `Geçmek için ${pct(CONFIG.passMark)} gerekir. Özet sayfasından tekrar edin.`}</p>
        <div class="btn-row"><a class="btn ghost on-dark" href="#/transcript">Transkript</a>
        <button class="btn ghost on-dark" type="button" id="retry">Tekrar oyna</button></div></div>`;
      document.getElementById("retry").onclick = () => route();
      const hudBar = document.getElementById("hud-bar");
      if (hudBar) hudBar.style.width = "100%";
      paintHud();
      box.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    showQuestion(0);
  }

  // ---- sınav hub + çıkmış vize/final/yaz (self-graded anımsama) --------------
  const PAST = () => (window.PAST_EXAMS || {});

  function pastFor(slug) {
    const list = (PAST()[slug] || []).slice().sort((a, b) => String(b.year || b.exam_id).localeCompare(String(a.year || a.exam_id))
      || pastKind(a).localeCompare(pastKind(b)) || String(a.group || "").localeCompare(String(b.group || "")));
    // Çeviriyazı atölyesinde yazılan metin sınav sayfasında da görünsün: gövde ve şıkkın
    // resimden gelen metni varsa onun yerine öğrencinin yazdığı geçer (aslı _ocr alanında durur).
    for (const exam of list) {
      for (const q of exam.questions || []) {
        const t = translitFor(slug, exam.exam_id, q.n);
        if (!t) continue;
        if (t.stem) {
          if (q._ocrStem === undefined) q._ocrStem = q.stem;
          q.stem = t.stem;
        }
        for (const o of q.options || []) {
          const v = t[o.key];
          if (!v) continue;
          if (o._ocrText === undefined) o._ocrText = o.text;
          o.text = v;
        }
      }
    }
    return list;
  }
  // Çıkmış oturumun türü: dönem sonu oturumları "exam": "final" ve "-final-" kimliği taşır, gerisi vizedir.
  // Yaz okulu ("exam": "yaz", "-yaz-") tüm üniteleri kapsadığı için sıklık ve deneme hesabında final sayılır.
  const isPastYaz = (e) => !!e && (e.exam === "yaz" || /-yaz(-|$)/.test(e.exam_id || ""));
  function pastKind(e) {
    return e && (e.exam === "final" || isPastYaz(e) || /-final(-|$)/.test(e.exam_id || "")) ? "final" : "vize";
  }
  const pastKindName = (e) => (isPastYaz(e) ? "yaz okulu" : pastKind(e) === "final" ? "final" : "vize");
  // "Güz vize", "Güz final", "Yaz okulu"
  const pastSessionName = (e) => (isPastYaz(e) ? "Yaz okulu" : `${termName(e.term)} ${pastKindName(e)}`);

  // ---- çeviriyazı (transliterasyon) atölyesi ---------------------------------
  // Sınav PDF'lerinde soru gövdesi ve şıkların bir kısmı resim; Latin harfli karşılığını
  // öğrenci bu sayfada yazar. Yazılanlar tarayıcıda (progress.translit) durur, JSON ile taşınır.
  const TRANSLIT_MAX = 200;
  const translitStore = () => (progress.translit = progress.translit || {});
  const translitKey = (slug, examId, n) => `${slug}|${examId}|${n}`;
  const translitFor = (slug, examId, n) => (progress.translit || {})[translitKey(slug, examId, n)] || null;
  const translitClean = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, TRANSLIT_MAX) : "");
  const translitCount = (slug, exam) => (exam.questions || []).filter((q) => (translitFor(slug, exam.exam_id, q.n) || {}).stem).length;

  function viewTranslit(c, examId) {
    const sessions = pastFor(c.slug);
    if (!sessions.length) return viewNotFound();
    const exam = pastExamFor(c.slug, examId) || sessions[0];
    const qs = exam.questions || [];
    const picker = sessions.map((s) => `<option value="${esc(s.exam_id)}"${s.exam_id === exam.exam_id ? " selected" : ""}>${esc(s.year || s.exam_id)} · ${pastKindName(s)}${s.group ? " " + esc(s.group) : ""}</option>`).join("");
    const rows = qs.map((q, i) => {
      const t = translitFor(c.slug, exam.exam_id, q.n) || {};
      const stemImg = (q.stemParts || []).map((p) => (p.img ? otaImg(p.img, [p.w, p.h], "", 0.55) : txt(p.text))).join(" ");
      const opts = (q.options || []).map((o) => `<label class="tl-opt"><span class="tl-key">${esc(o.key)}</span>${o.image ? otaImg(o.image, o.imageSize, "", 0.55) : ""}<input class="tl-in" data-n="${q.n}" data-f="${esc(o.key)}" value="${esc(t[o.key] || o.text || "")}" placeholder="${esc(o.key)} şıkkı" aria-label="Soru ${q.n} ${esc(o.key)} şıkkı çeviriyazı"></label>`).join("");
      return `<li class="tl-q" data-q="${q.n}">
        <div class="tl-head"><b>Soru ${pastNo(q, i)}</b>${q.unit ? ` · Ünite ${q.unit}` : ""} · doğru: <b>${esc(q.correct || "-")}</b></div>
        ${stemImg ? `<div class="tl-stem">${stemImg}</div>` : ""}
        <label class="tl-lab">Gövde (çeviriyazı)<textarea class="tl-in" data-n="${q.n}" data-f="stem" rows="2" placeholder="Gövdeyi Latin harfleriyle yaz">${esc(t.stem || "")}</textarea></label>
        <div class="tl-opts">${opts}</div>
      </li>`;
    }).join("");
    return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / <a href="#/course/${c.slug}/exams">Sınavlar</a> / Çeviriyazı</p>
      <div class="quiz-head">
        <div><p class="eyebrow">Çeviriyazı atölyesi</p><h1 style="margin:0">${esc(c.course)}</h1></div>
        <div class="muted">${qs.length} soru · yazdıkların bu tarayıcıda saklanır</div>
      </div>
      <p class="muted">Soru gövdesi ve şıkların bir kısmı sınav kâğıdında resim. Latin harfli karşılığını buraya yaz; yazdığın metin sınav sayfasında da görünür. Hazır olunca JSON olarak indirip paylaşabilirsin.</p>
      <div class="tl-bar">
        <label>Oturum <select id="tl-exam">${picker}</select></label>
        <span class="chip" id="tl-count">${translitCount(c.slug, exam)}/${qs.length} soru yazıldı</span>
        <button class="btn ghost" id="tl-md" type="button">Markdown kopyala</button>
        <button class="btn ghost" id="tl-json" type="button">JSON indir</button>
        <label class="btn ghost">JSON yükle<input id="tl-up" type="file" accept="application/json,.json" hidden></label>
      </div>
      <ul class="tl-list">${rows}</ul>`;
  }

  function bindTranslit(c, examId) {
    const exam = pastExamFor(c.slug, examId);
    if (!exam) return;
    const counter = document.getElementById("tl-count");
    const refresh = () => { if (counter) counter.textContent = `${translitCount(c.slug, exam)}/${(exam.questions || []).length} soru yazıldı`; };
    document.querySelectorAll(".tl-in").forEach((el) => {
      el.addEventListener("input", () => {
        const key = translitKey(c.slug, exam.exam_id, +el.dataset.n);
        const store = translitStore();
        store[key] = store[key] || {};
        store[key][el.dataset.f] = translitClean(el.value);
        save(progress);
        refresh();
      });
    });
    const picker = document.getElementById("tl-exam");
    if (picker) picker.addEventListener("change", () => { location.hash = `#/course/${c.slug}/translit/${encodeURIComponent(picker.value)}`; });
    const md = document.getElementById("tl-md");
    if (md) md.addEventListener("click", () => {
      const lines = [`# ${c.course} · ${exam.year || exam.exam_id} ${pastKindName(exam)} çeviriyazı`, ""];
      for (const q of exam.questions || []) {
        const t = translitFor(c.slug, exam.exam_id, q.n) || {};
        lines.push(`**${pastNo(q, 0)}.** ${t.stem || "-"}${q.unit ? ` _(ünite ${q.unit})_` : ""}`);
        for (const o of q.options || []) lines.push(`- ${o.key}) ${t[o.key] || o.text || "-"}${o.key === q.correct ? " ✓" : ""}`);
        lines.push("");
      }
      const text = lines.join("\n");
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => { md.textContent = "Kopyalandı"; setTimeout(() => { md.textContent = "Markdown kopyala"; }, 1500); }, () => {});
    });
    const json = document.getElementById("tl-json");
    if (json) json.addEventListener("click", () => {
      const store = translitStore();
      const out = {};
      for (const [k, v] of Object.entries(store)) if (k.startsWith(c.slug + "|")) out[k] = v;
      const blob = new Blob([JSON.stringify({ app: CONFIG.storageKey, course: c.slug, translit: out }, null, 1)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${c.slug}-ceviriyazi.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    const up = document.getElementById("tl-up");
    if (up) up.addEventListener("change", () => {
      const file = up.files && up.files[0];
      if (!file || file.size > 2 * 1024 * 1024) return;
      // Dışarıdan gelen dosya güvenilmez: zarf, ders, anahtar biçimi ve uzunluklar denetlenir.
      file.text().then((raw) => {
        let data;
        try { data = JSON.parse(raw); } catch (e) { return; }
        if (!data || data.app !== CONFIG.storageKey || data.course !== c.slug || !data.translit) return;
        const store = translitStore();
        for (const [k, v] of Object.entries(data.translit)) {
          if (!/^[a-z0-9-]+\|[a-z0-9-]+\|\d+$/.test(k) || !k.startsWith(c.slug + "|") || !v || typeof v !== "object") continue;
          const clean = { stem: translitClean(v.stem) };
          for (const key of ["A", "B", "C", "D", "E", "F"]) if (typeof v[key] === "string") clean[key] = translitClean(v[key]);
          store[k] = clean;
        }
        save(progress);
        route();
      });
    });
  }

  function examKindMeta(kind) {
    if (kind === "vize") return { title: "Vize", note: "Dönem içi üniteler; çıkmış vize arşivi varsa burada." };
    if (kind === "final") return { title: "Final", note: "Ders quiz bankası; oyun modunda puanlanır." };
    if (kind === "yaz") return { title: "Yaz Okulu", note: "Yaz dönemi hızlı tekrar testi." };
    return { title: kind, note: "" };
  }

  function viewExamHub(c) {
    const sessions = pastFor(c.slug);
    const totalPast = sessions.reduce((n, s) => n + (s.questions || []).length, 0);
    const quizN = (c.quiz || []).length;
    const finalUnits = defaultUnits(c, "final");
    const finalPool = [...vizePools(c.slug, finalUnits).values()].reduce((n, l) => n + l.length, 0);
    const cards = [
      {
        kind: "final",
        title: "Final (oyun modu)",
        desc: quizN
          ? `${quizN} soru · anlık HUD, seri ve XP. Geçme notu ${pct(CONFIG.passMark)}.`
          : "Bu ders için final soruları henüz yok.",
        href: quizN ? `#/course/${c.slug}/quiz` : null,
        badge: quizN ? "Puanlanır" : "Yakında",
      },
      {
        kind: "finalprova",
        title: "Final provası",
        desc: finalPool
          ? `${finalPool} soruluk havuzdan ${GRADING.questions} soru · ${finalUnits.length} ünitenin tamamı · AÖF puanı. Vize tarihini beklemez; sonuç vize puanınla birleşip dönem sonunu gösterir.`
          : "Bu ders için final provası havuzu henüz yok.",
        href: finalPool ? `#/deneme?ders=${encodeURIComponent(c.slug)}&kapsam=final` : null,
        badge: finalPool ? "Tüm üniteler" : "Yakında",
      },
      {
        kind: "vize",
        title: "Çıkmış sınav arşivi",
        desc: totalPast
          ? `${sessions.length} oturum (vize ve final) · ${totalPast} soru · cevap anahtarlı puanlı mod.`
          : "Bu ders için çıkmış sınav arşivi henüz yok.",
        href: sessions.length ? `#/course/${c.slug}/past/${encodeURIComponent(sessions[0].exam_id)}` : null,
        badge: totalPast ? "Puanlı" : "Yakında",
      },
      {
        kind: "vize",
        title: "Çeviriyazı atölyesi",
        desc: sessions.length
          ? "Resim olan soru gövdelerini ve şıkları Latin harfleriyle yaz; sınav sayfasında görünür."
          : "Bu ders için çeviriyazı yazılacak çıkmış sınav yok.",
        href: sessions.length ? `#/course/${c.slug}/translit/${encodeURIComponent(sessions[0].exam_id)}` : null,
        badge: sessions.length ? "Düzenle" : "Yakında",
      },
      {
        kind: "yaz",
        title: "Yaz okulu tekrarı",
        desc: quizN ? "Yaz dönemi için hızlı final turu; aynı oyun motorunu kullanır." : "Final soruları eklendiğinde yaz turu da açılır.",
        href: quizN ? `#/course/${c.slug}/quiz` : null,
        badge: "Tekrar",
      },
    ];
    const pastList = sessions.map((s) => {
      const n = (s.questions || []).length;
      const id = encodeURIComponent(s.exam_id);
      return `<li class="past-row">
        <div>
          <a href="#/course/${c.slug}/past/${id}"><strong>${esc(s.year || s.exam_id)}</strong>${s.group ? " · " + esc(s.group) + " grup" : ""} · ${esc(pastSessionName(s))}</a>
          <div class="muted" style="font-size:.82rem">${n} soru${s.hasAnswerKey === false ? "" : " · cevap anahtarı var"}</div>
        </div>
        <div class="btn-row" style="margin:0">
          <a class="btn ghost" href="#/course/${c.slug}/past/${id}?mod=rehber">Çözüm rehberi</a>
          <a class="btn ghost" href="#/course/${c.slug}/past/${id}">Çöz</a>
        </div>
      </li>`;
    }).join("");
    return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / Sınavlar</p>
      <p class="eyebrow">Sınav modları</p>
      <h1>${esc(c.subject)}</h1>
      <p class="muted">${sessions.length ? "Cevap anahtarı PDF'in son sayfasından alınmıştır. " : ""}Puan, süre ve seri anlık HUD'da izlenir.</p>
      <div class="exam-cards">
        ${cards.map((x) => `<a class="exam-card${x.href ? "" : " disabled"}" ${x.href ? `href="${x.href}"` : 'aria-disabled="true"'}>
          <span class="exam-badge">${esc(x.badge)}</span>
          <h3>${esc(x.title)}</h3>
          <p>${esc(x.desc)}</p>
        </a>`).join("")}
        ${unitQuizCard(c)}
        <a class="exam-card" href="#/karisik?ders=${c.slug}"><span class="exam-badge">Karışık</span><h3>Karışık test</h3><p>Bu dersten ünite seçerek alıştırma ya da süreli deneme sınavı.</p></a>
        ${sessions.length ? `<a class="exam-card" href="#/sikcikan?ders=${c.slug}"><span class="exam-badge">Strateji</span><h3>Sık çıkan konular</h3><p>Çıkmış vize ve finallerde ünite dağılımı ve yıllarca tekrar sorulan konular.</p></a>` : ""}
      </div>
      ${sessions.length ? `<h2>Çıkmış sınav dönemleri</h2><ul class="past-list">${pastList}</ul>` : ""}`;
  }

  // ---- ünite quiz'leri (NotebookLM çıkmış soru üretimi) --------------------
  const UQ = () => (window.UNIT_QUIZZES || {});

  function unitQuizMap(slug) {
    return UQ()[slug] || {};
  }

  function viewUnitQuizList(c) {
    const map = unitQuizMap(c.slug);
    const units = Object.keys(map).map((k) => +k).sort((a, b) => a - b);
    if (!units.length) return viewNotFound();
    const rows = units.map((u) => {
      const q = map[String(u)];
      const n = (q.questions || []).length;
      return `<li class="past-row">
        <div>
          <a href="#/course/${c.slug}/unit-quiz/${u}"><strong>Ünite ${u}</strong> · ${esc(q.unitTitle || q.title || "")}</a>
          <div class="muted" style="font-size:.82rem">${n} soru · çıkmış vize kaynaklı · oyun modu</div>
        </div>
        <div class="btn-row" style="margin:0">
          <a class="btn ghost" href="#/course/${c.slug}/unit-quiz/${u}">Çöz</a>
          <a class="btn ghost" href="#/course/${c.slug}/chapter/${u}">Konu anlatımı</a>
        </div>
      </li>`;
    }).join("");
    const total = units.reduce((n, u) => n + ((map[String(u)].questions || []).length), 0);
    return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / <a href="#/course/${c.slug}/exams">Sınavlar</a> / Ünite quiz'leri</p>
      <div class="quiz-head">
        <div><p class="eyebrow">Ünite quiz'leri</p><h1 style="margin:0">${esc(c.course)}</h1></div>
        <div class="muted" style="font-size:.9rem">${units.length} ünite · ${total} soru · NotebookLM çıkmış vize kaynaklı</div>
      </div>
      <p class="muted">Her ünite için 10-15 soruluk oyun modu. Sorular NotebookLM'de yüklenen çıkmış vize PDF'lerinden üretildi.</p>
      <ul class="past-list">${rows}</ul>`;
  }

  function viewUnitQuiz(c, n) {
    const q = unitQuizMap(c.slug)[String(n)];
    if (!q || !(q.questions || []).length) return viewNotFound();
    const questions = q.questions;
    const eyebrow = `Ünite quiz · ${n}`;
    const heading = q.unitTitle || `Ünite ${n}`;
    return viewQuiz(c, {
      questions,
      eyebrow,
      heading,
      crumbs: `<a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / <a href="#/course/${c.slug}/unit-quiz">Ünite quiz'leri</a> / Ünite ${n}`,
      lead: `${questions.length} soru · çıkmış vize kaynaklı. Her doğru <strong>+10</strong>; seri bonusu verir.`,
    });
  }

  function bindUnitQuiz(c, n) {
    const q = unitQuizMap(c.slug)[String(n)];
    if (!q) return;
    tagUnitQuizzes();
    bindQuiz(c, { questions: q.questions, gameKey: `${c.slug}:u${n}` });
  }

  function unitQuizCard(c) {
    const units = Object.keys(unitQuizMap(c.slug)).length;
    if (!units) return "";
    const total = Object.values(unitQuizMap(c.slug)).reduce((n, x) => n + ((x.questions || []).length), 0);
    return `<a class="exam-card" href="#/course/${c.slug}/unit-quiz">
      <span class="exam-badge">Yeni</span>
      <h3>Ünite quiz'leri</h3>
      <p>${units} ünite · ${total} soru · çıkmış vize kaynaklı, her ünite 10-15 soru.</p>
    </a>`;
  }

  // ---- global sınav sayfası (tüm dersler tek yerde) -------------------------
  function viewSinavlar() {
    if (!COURSES.length) return `<p class="eyebrow">Sınavlar</p><h1>Sınav merkezi</h1><p class="muted">Henüz ders eklenmemiş.</p>`;
    const rows = COURSES.map((c) => {
      const sessions = pastFor(c.slug);
      const totalPast = sessions.reduce((n, s) => n + (s.questions || []).length, 0);
      const uq = unitQuizMap(c.slug);
      const unitKeys = Object.keys(uq).map((k) => +k).sort((a, b) => a - b);
      const unitQ = unitKeys.reduce((n, u) => n + ((uq[String(u)].questions || []).length), 0);
      const quizN = (c.quiz || []).length;
      const r = progress[c.slug];
      const g = gameStats(c.slug);
      const chips = [
        quizN ? `<a class="btn ghost sm-mini" href="#/course/${c.slug}/quiz">Final (${quizN})</a>` : "",
        unitKeys.length ? `<a class="btn ghost sm-mini" href="#/course/${c.slug}/unit-quiz">Ünite quiz (${unitKeys.length} · ${unitQ})</a>` : "",
        totalPast ? `<a class="btn ghost sm-mini" href="#/course/${c.slug}/exams">Çıkmış sınav (${sessions.length} · ${totalPast})</a>` : "",
      ].filter(Boolean).join("");
      return `<li class="past-row">
        <div>
          <a href="#/course/${c.slug}/exams"><strong>${esc(c.subject)}</strong></a>
          <div class="muted" style="font-size:.82rem">
            ${quizN ? `final ${quizN} soru` : ""}
            ${unitKeys.length ? ` · ${unitKeys.length} ünite quiz (${unitQ} soru)` : ""}
            ${totalPast ? ` · ${sessions.length} çıkmış oturum (${totalPast} soru)` : ""}
            ${r && r.best ? ` · en iyi ${pct(r.best)}` : ""}
            ${g.runs ? ` · ${g.bestXp} XP rekor` : ""}
          </div>
        </div>
        <div class="btn-row" style="margin:0;flex-wrap:wrap;justify-content:flex-end">${chips}</div>
      </li>`;
    }).join("");
    const totalSessions = COURSES.reduce((n, c) => n + pastFor(c.slug).length, 0);
    const totalPastQ = COURSES.reduce((n, c) => n + pastFor(c.slug).reduce((m, s) => m + (s.questions || []).length, 0), 0);
    const totalUnits = COURSES.reduce((n, c) => n + Object.keys(unitQuizMap(c.slug)).length, 0);
    const totalQuizQ = COURSES.reduce((n, c) => n + COURSES.find((x) => x.slug === c.slug).quiz.length, 0);
    const passedN = passedCount();
    return `${todayStripHtml()}<p class="eyebrow">Sınav merkezi</p><h1>Tüm sınavlar</h1>
      <p class="lead muted">Final quiz'leri, ünite quiz'leri ve çıkmış vize arşivleri tek listede. Puan, XP ve seri ilerlemesi bu tarayıcıda saklanır.</p>
      <div class="stat" style="display:flex;gap:1.5rem;flex-wrap:wrap;margin:.5rem 0 1.4rem">
        <span><b>${COURSES.length}</b>ders</span>
        <span><b>${totalQuizQ}</b>final sorusu</span>
        <span><b>${totalUnits}</b>ünite quiz</span>
        <span><b>${totalSessions}</b>çıkmış oturum</span>
        <span><b>${totalPastQ}</b>arşiv sorusu</span>
        <span><b>${passedN}/${COURSES.length}</b>geçilen ders</span>
      </div>
      <div class="exam-cards">
        <a class="exam-card" href="#/karne"><span class="exam-badge">Sınavdan sonra</span><h3>Vize karnem</h3><p>Vizede işaretlediğin cevapları gir; doğru, yanlış ve puanın çıksın, puan not hesaplayıcıya yazılsın.</p></a>
        <a class="exam-card" href="#/deneme"><span class="exam-badge">Sınav provası</span><h3>Deneme vizesi</h3><p>Her dersten 20 soru, ders başına 30 dakika, ünitelere çıkmış sınavlardaki gibi dağılmış. Sonunda tahmini notun not hesaplayıcıya yazılır.</p></a>
        ${goldenCourses().length ? `<a class="exam-card" href="#/altin"><span class="exam-badge">En çok tekrar edenler</span><h3>Altın Sınav</h3><p>Geçmiş finallerde yıllar içinde en çok tekrar eden 20 soru, ders ders. Zamanın azsa buradan başla.</p></a>` : ""}
        ${COURSES.some((c) => (GOLDEN[c.slug] || {}).medals) ? `<a class="exam-card" href="#/madalya"><span class="exam-badge">Önce bunlar</span><h3>Altın, Gümüş, Bronz</h3><p>Yıllarca doğru cevap olmuş kavramlar rozetli. Vaktin azsa altınlardan başla, ilerlemeni izle.</p></a>` : ""}
        <a class="exam-card" href="#/terazi"><span class="exam-badge">Kendini tanı</span><h3>Eminlik Terazisi</h3><p>Her cevaptan önce ne kadar emin olduğunu seç. Dürüst olan kazanır; bildiğini sandığın yanlışlar ortaya çıkar.</p></a>
        <a class="exam-card" href="#/ters"><span class="exam-badge">Ters köşe</span><h3>Ters Sınav</h3><p>Cevap ortada, soru kayıp: bu cevabın hangi soruya ait olduğunu bul. Benzer konuları ayırt etmeyi çalıştırır.</p></a>
        <a class="exam-card" href="#/otopsi"><span class="exam-badge">Bir sorudan çok bilgi</span><h3>Şık Otopsisi</h3><p>Soruyu çöz, sonra yanlış şıkların hangi soruların cevabı olduğunu bul. Şıklar aynı kalır, soru değişir.</p></a>
        <a class="exam-card" href="#/ikizler"><span class="exam-badge">Karışanlar</span><h3>İkizler Ringi</h3><p>Sınavda birbirinin çeldiricisi olmuş iki kavram karşı karşıya: soru hangisini anlatıyor?</p></a>
        <a class="exam-card" href="#/tarih"><span class="exam-badge">Hafıza</span><h3>Tarih Kancası</h3><p>Atatürk İlkeleri olayları karışık gelir, sıraya dizersin. Sonra her tarihi çizgi roman sahnesine ya da kendi kancana bağlarsın.</p></a>
        ${COURSES.some((c) => (c.cizgi || []).length) ? `<a class="exam-card" href="#/tur"><span class="exam-badge">Hafıza</span><h3>Hafıza Evi Turu</h3><p>Çizgi romanın odalarını yazısız gez. Her durakta ne olduğunu hatırla, panel sonra açılsın.</p></a>` : ""}
        <a class="exam-card" href="#/silinen"><span class="exam-badge">Hafıza</span><h3>Silinen Sayfa</h3><p>Bölüm özeti her okuyuşta biraz daha silinir. Beşinci turda yalnız başlıklar kalır, metni sen yazarsın.</p></a>
        <a class="exam-card" href="#/anlat"><span class="exam-badge">Hafıza</span><h3>Nuri Hoca'ya Anlat</h3><p>Bölümü kendi cümlelerinle anlat, hangi anahtar kavramları atladığını gör.</p></a>
        <a class="exam-card" href="#/ezan"><span class="exam-badge">Alışkanlık</span><h3>Ezan Arası 5 Soru</h3><p>Her vakit namazından sonra 5 soru: tekrarı gelenler, yanlışların, sonra yeniler.</p></a>
        <a class="exam-card" href="#/yuruyus"><span class="exam-badge">Hafıza</span><h3>Yürüyüş Sınavı</h3><p>Soru sesli okunur, 5 saniye susar, cevabı söyler. Ekrana bakmadan çalış.</p></a>
        <a class="exam-card" href="#/once"><span class="exam-badge">Okumadan önce</span><h3>Önce Yanıl</h3><p>Bölümü okumadan üç soruya tahmin ver. Yanlış tahmin bile okurken dikkatini toplar; cevaplar bölümün sonunda.</p></a>
        ${rootCourse() ? `<a class="exam-card" href="#/kok"><span class="exam-badge">Osmanlıca</span><h3>Kök Ailesi</h3><p>Bir kökten türeyen kelimelerin kalıbını bul: k-t-b'den kâtib, mektûb, mekteb.</p></a>` : ""}
        <a class="exam-card" href="#/karisik?mod=deneme"><span class="exam-badge">AÖF formatı</span><h3>Deneme sınavı</h3><p>Seçtiğin derslerden 20 soru, 30 dakika. Sonunda net ve puan; 4 yanlış 1 doğruyu götürür.</p></a>
        <a class="exam-card" href="#/karisik?mod=alistirma"><span class="exam-badge">Karışık</span><h3>Karışık test</h3><p>Ders, kaynak ve ünite seçerek kendi testini oluştur; yanlışlarından ya da hiç çözmediklerinden.</p></a>
        <a class="exam-card" href="#/analiz"><span class="exam-badge">Analiz</span><h3>Gelişim paneli</h3><p>Ünite ünite doğruluk, en zayıf 10 konu ve deneme puanlarının gelişimi.</p></a>
        <a class="exam-card" href="#/sikcikan"><span class="exam-badge">Strateji</span><h3>Sık çıkan konular</h3><p>Çıkmış vize ve finallerde hangi üniteden kaç soru geldi, hangi konular yıllarca tekrar soruldu.</p></a>
        <a class="exam-card" href="#/puan"><span class="exam-badge">Hesapla</span><h3>Not hesaplayıcı</h3><p>Finalde kaç alman gerektiği ve bugün sınava girsen tahmini puanın.</p></a>
      </div>
      <h2>Dersler</h2>
      <ul class="past-list">${rows}</ul>`;
  }

  // Adreste sınav adı yoksa en yeni oturum açılır; bilinmeyen bir ad sessizce başka sınava düşmez.
  function pastExamFor(slug, examId) {
    const sessions = pastFor(slug);
    if (!examId) return sessions[0] || null;
    return sessions.find((s) => s.exam_id === examId) || null;
  }

  function viewPastExam(c, examId, query) {
    const exam = pastExamFor(c.slug, examId);
    if (!exam) {
      return `<h1>Sınav bulunamadı</h1><p class="muted">Bu bağlantıdaki çıkmış sınav artık yok ya da adı değişti.</p>
        <p><a class="btn" href="#/course/${c.slug}/exams">${esc(c.subject)} sınavlarına dön</a></p>`;
    }
    const n = (exam.questions || []).length;
    const hasKey = exam.hasAnswerKey !== false && (exam.questions || []).some((q) => q.correct || (q.options || []).some((o) => o.isCorrect));
    const grp = exam.group && exam.group !== "A" ? ` · ${exam.group} grup` : "";
    const eid = encodeURIComponent(exam.exam_id);
    const rehber = String(query.mod || "") === "rehber";
    if (rehber) {
      return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / <a href="#/course/${c.slug}/exams">Sınavlar</a> / <a href="#/course/${c.slug}/past/${eid}">Çıkmış vize</a> / Çözüm rehberi</p>
        <div class="quiz-head">
          <div><p class="eyebrow">Çözüm rehberi</p><h1 style="margin:0">${esc(exam.year || exam.exam_id)}${esc(grp)}</h1></div>
          <div class="muted" style="font-size:.9rem">${n} soru · her sorunun kalıcı linki var</div>
        </div>
        <div class="btn-row"><a class="btn ghost" href="#/course/${c.slug}/past/${eid}">Oyun moduna geç</a></div>
        <ol class="sol-toc" id="sol-toc">
          ${(exam.questions || []).map((q, i) => `<li><a href="#/course/${c.slug}/past/${eid}?mod=rehber&amp;soru=${i + 1}">${pastNo(q, i)}. soru</a></li>`).join("")}
        </ol>
        <div id="sol-guide" data-exam="${esc(exam.exam_id)}" data-course="${esc(c.slug)}" data-n="${n}"></div>`;
    }
    return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / <a href="#/course/${c.slug}/exams">Sınavlar</a> / Çıkmış ${pastKindName(exam)}</p>
      <div class="quiz-head">
        <div><p class="eyebrow">Çıkmış ${pastKindName(exam)}${hasKey ? " · puanlı" : " · anımsama"}</p><h1 style="margin:0">${esc(exam.year || exam.exam_id)}${esc(grp)}</h1></div>
        <div class="muted" style="font-size:.9rem">${n} soru · ${hasKey ? "cevap anahtarı var (PDF son sayfa)" : "cevap anahtarı yok"}${exam.group ? " · grup " + esc(exam.group) : ""}</div>
      </div>
      <p class="muted">${hasKey ? "Doğru cevap otomatik işaretlenir. Puan, süre ve seri anlık HUD'da." : "Seçenekler PDF OCR olabilir; kendinizi işaretleyin."}</p>
      <div class="btn-row"><a class="btn ghost" href="#/course/${c.slug}/past/${eid}?mod=rehber">Çözüm rehberi (tüm sorular)</a><a class="btn ghost" href="#/course/${c.slug}/translit/${eid}">Çeviriyazıyı düzenle</a></div>
      <div id="game-root" data-course="${esc(c.slug)}" data-exam="${esc(exam.exam_id)}" data-mode="past">
        ${quizHudHtml(c, 0, n)}
        <div id="game-stage"></div>
        <div id="result"></div>
      </div>`;
  }

  // Kitapçıktaki soru numarası. Bazı PDF'lerde bir soru çıkarılamadı (ör. 11 yok); o zaman sıra ile
  // numara ayrışır: etiket kitapçık numarasını, adres (`?soru=`) sıradaki yeri gösterir.
  function pastNo(q, i) {
    return (q && +q.n) || i + 1;
  }

  function pastQuestionHtml(q, i) {
    const letters = ["A", "B", "C", "D", "E", "F"];
    const opts = (q.options || []).map((o, j) => `<label class="opt" data-opt="${j}"><input type="radio" name="q${i}" value="${j}"><span><b>${esc(o.key || letters[j])})</b> ${optHtml(o, true)}</span></label>`).join("");
    const chLinks = (q.chapters || []).map((n) => `<a href="#/course/${q._slug}/chapter/${n}">${n}. bölüm</a>`).join(" · ");
    const kw = (q.keywords || []).map((k) => `<span class="chip">${esc(k)}</span>`).join("");
    return `<div class="qn">Soru ${pastNo(q, i)}${q.unit ? ` · Ünite ${q.unit}` : ""}</div>
      <div class="qt">${stemHtml(q)}</div>
      ${topicOpenHtml(q)}
      ${opts ? opts : `<p class="muted">Bu soru için okunabilir seçenek metni yok. Aklınızdaki cevabı düşünüp alttaki butonla işaretleyin.</p>`}
      ${q.unitTitle ? `<p class="muted" style="font-size:.85rem;margin:.6rem 0 0">İlgili ünite: <strong>${esc(q.unitTitle)}</strong>${chLinks ? " · " + chLinks : ""}</p>` : ""}
      ${kw ? `<div class="chip-row">${kw}</div>` : ""}`;
  }

  function solutionGuideItemHtml(q, i, c, examId) {
    const letters = ["A", "B", "C", "D", "E", "F"];
    const correctIdx = (q.options || []).findIndex((o) => o.isCorrect || o.key === q.correct);
    const opts = (q.options || []).map((o, j) => {
      const letter = o.key || letters[j];
      const cls = j === correctIdx ? "opt sol-correct" : "opt";
      const mark = j === correctIdx ? " · doğru" : "";
      return `<div class="${cls}"><span><b>${esc(letter)})</b> ${optHtml(o)}${mark}</span></div>`;
    }).join("");
    const link = "#/course/" + c.slug + "/past/" + encodeURIComponent(examId) + "?mod=rehber&soru=" + (i + 1);
    const metas = Array.isArray(q.chapterMeta) && q.chapterMeta.length
      ? q.chapterMeta
      : (q.chapters || []).map((n) => ({ n: n, title: n + ". bölüm", summary: "" }));
    const chHtml = metas.map((m) => {
      const sum = m.summary ? `<span>${esc(m.summary)}</span>` : "";
      return `<a class="solution-link" href="#/course/${c.slug}/chapter/${m.n}">${esc(m.n)}. ${esc(m.title || "")}${sum}</a>`;
    }).join("");
    const solHtml = q.solution
      ? `<div class="feedback ok sol-feedback"><strong>Çözüm.</strong> ${txt(q.solution)}</div>`
      : "";
    return `<article class="q sol-item" id="soru-${i + 1}" data-soru="${i + 1}">
      <div class="sol-item-head">
        <div class="qn">Soru ${pastNo(q, i)}${q.unit ? ` · Ünite ${q.unit}` : ""}</div>
        <button type="button" class="sol-copy" data-link="${esc(link)}" title="Bu sorunun linkini kopyala">Linki kopyala</button>
      </div>
      <div class="qt">${stemHtml(q)}</div>
      ${opts}
      ${solHtml}
      <div class="solution-links">
        ${topicOpenHtml(q, c.slug, true)}
        <p class="solution-label">İlgili bölüm</p>
        ${chHtml}
        <a class="solution-link sol-self" href="${esc(link)}">Bu sorunun kalıcı linki<span>${esc(link)}</span></a>
      </div>
    </article>`;
  }

  function bindSolutionGuide(c, examId) {
    const root = document.getElementById("sol-guide");
    if (!root) return;
    const exam = pastExamFor(c.slug, examId);
    if (!exam) return;
    const questions = exam.questions || [];
    root.innerHTML = questions.map((q, i) => {
      const n = Object.assign({}, q, { _slug: c.slug });
      return solutionGuideItemHtml(n, i, c, exam.exam_id);
    }).join("");
    root.querySelectorAll(".sol-copy").forEach((btn) => {
      btn.onclick = async () => {
        const abs = location.href.split("#")[0] + btn.dataset.link;
        try {
          await navigator.clipboard.writeText(abs);
          btn.textContent = "Kopyalandı";
        } catch (_) {
          btn.textContent = abs;
        }
        setTimeout(() => { btn.textContent = "Linki kopyala"; }, 2000);
      };
    });
    const qraw = parseLoc().query.soru;
    const qnum = parseInt(String(qraw || "").split("#")[0], 10);
    const hl = String(parseLoc().query.hl || "") === "sol";
    if (qnum >= 1 && qnum <= questions.length) {
      const el = root.querySelector(`#soru-${qnum}`);
      if (el) {
        el.classList.add("sol-focus");
        if (hl) {
          const sol = el.querySelector(".sol-feedback");
          if (sol) sol.classList.add("sol-highlight");
        }
        requestAnimationFrame(() => el.scrollIntoView({ behavior: "smooth", block: "start" }));
      }
    }
  }

  function bindPastExam(c, examId) {
    const root = document.getElementById("game-root");
    const stage = document.getElementById("game-stage");
    if (!root || !stage) return;
    const exam = pastExamFor(c.slug, examId);
    if (!exam) return;
    const questions = (exam.questions || []).map((q, i) => pastToQuiz(q, c.slug, exam, i));
    const hasKey = questions.some((q) => q.answerOptions.some((o) => o.isCorrect));
    const startQ = Math.max(1, Math.min(questions.length || 1, parseInt(String(parseLoc().query.soru || "1").split("#")[0], 10) || 1));
    const base = `#/course/${c.slug}/past/${encodeURIComponent(exam.exam_id)}`;
    let idx = startQ - 1, right = 0, streak = 0, bestStreakRun = 0, xp = 0, gradedDone = 0, gradedRight = 0;
    const t0 = Date.now();
    sessionBegin();
    let timer = null;
    const hud = (id) => document.getElementById(id);

    function paintHud() {
      if (!hud("hud-idx")) return clearInterval(timer); // başka sayfaya geçildi
      hud("hud-idx").textContent = `${Math.min(idx + 1, questions.length)}/${questions.length}`;
      hud("hud-right").textContent = String(right);
      hud("hud-streak").textContent = String(streak);
      hud("hud-xp").textContent = String(xp);
      hud("hud-time").textContent = fmtMs(Date.now() - t0);
      const bar = hud("hud-bar");
      if (bar) bar.style.width = (idx / questions.length) * 100 + "%";
    }

    function advance(box, i) {
      const next = document.createElement("div");
      next.className = "btn-row game-actions";
      const b = document.createElement("button");
      b.className = "btn";
      b.type = "button";
      b.textContent = i < questions.length - 1 ? "Sonraki soru" : "Sonucu gör";
      b.onclick = () => { idx++; showQuestion(idx); };
      next.appendChild(b);
      box.appendChild(next);
      b.focus();
      paintHud();
      box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    function showQuestion(i) {
      clearInterval(timer);
      const q = questions[i];
      if (!q) { finish(); return; }
      if (q._examId == null) q._examId = exam.exam_id;
      const hashQ = `?soru=${i + 1}`;
      history.replaceState(null, "", location.pathname + location.search + base + hashQ);
      if (hasKey) {
        stage.innerHTML = `<div class="q game-q" data-q="${i}">${questionHTML(q, i, { no: pastNo(q, i) })}
          <div class="btn-row game-actions">
            <button class="btn" type="button" id="check-ans">Kontrol et</button>
            <button class="btn ghost" type="button" id="skip-q">Geç</button>
          </div>
        </div>`;
        paintHud();
        const box = stage.querySelector(".game-q");
        const check = document.getElementById("check-ans");
        const skip = document.getElementById("skip-q");
        check.focus();
        check.onclick = () => {
          const ok = grade(q, i, stage);
          showFeedback(q, i, ok, box);
          recordAnswer(q._qid, ok, null, "exam");
          check.hidden = true;
          skip.hidden = true;
          gradedDone++;
          if (ok === true) {
            gradedRight++;
            right++;
            streak++;
            bestStreakRun = Math.max(bestStreakRun, streak);
            const bonus = streak >= 3 ? streak * 2 : 0;
            xp += 10 + bonus;
            box.classList.add("hit");
          } else {
            streak = 0;
            box.classList.add("miss");
          }
          advance(box, i);
        };
        skip.onclick = () => { streak = 0; paintHud(); idx++; showQuestion(idx); };
      } else {
        // self-graded fallback
        stage.innerHTML = `<div class="q game-q" data-q="${i}">
          ${pastQuestionHtml(q, i)}
          <div class="btn-row game-actions">
            <button class="btn" type="button" id="check-ans">Seçimi göster</button>
            <button class="btn ghost" type="button" id="skip-q">Geç</button>
          </div>
          <div class="self-grade" id="self-grade" hidden>
            <p class="muted" style="margin:.2rem 0 .5rem;font-size:.9rem">Bu sorunun cevap anahtarı yok. Kendinizi dürüstçe işaretleyin.</p>
            <div class="btn-row">
              <button class="btn" type="button" data-mark="ok">Bildim (+10 XP)</button>
              <button class="btn ghost" type="button" data-mark="no">Bilemedim</button>
            </div>
          </div>
        </div>`;
        paintHud();
        const box = stage.querySelector(".game-q");
        const check = document.getElementById("check-ans");
        const skip = document.getElementById("skip-q");
        const self = document.getElementById("self-grade");
        check.onclick = () => {
          check.hidden = true;
          skip.hidden = true;
          self.hidden = false;
          box.classList.add("revealed");
          self.querySelector("[data-mark=ok]").focus();
        };
        skip.onclick = () => { streak = 0; paintHud(); idx++; showQuestion(idx); };
        self.querySelectorAll("[data-mark]").forEach((btn) => {
          btn.onclick = () => {
            const ok = btn.dataset.mark === "ok";
            recordAnswer(q._qid, ok, null, "exam");
            gradedDone++;
            if (ok) {
              gradedRight++;
              right++;
              streak++;
              bestStreakRun = Math.max(bestStreakRun, streak);
              const bonus = streak >= 3 ? streak * 2 : 0;
              xp += 10 + bonus;
              box.classList.add("hit");
            } else {
              streak = 0;
              box.classList.add("miss");
            }
            self.hidden = true;
            advance(box, i);
          };
        });
      }
      timer = setInterval(paintHud, 500);
    }

    function finish() {
      sessionEnd();
      clearInterval(timer);
      // Oyun boyunca adres `?soru=N` taşır. Sonuç kartı bu sorguyu temizler: “Tekrar oyna”
      // (ve sayfa yenileme) son sorudan değil 1. sorudan başlasın.
      history.replaceState(null, "", location.pathname + location.search + base);
      const score = gradedDone ? gradedRight / gradedDone : 0;
      const timeMs = Date.now() - t0;
      const avgMs = gradedDone ? Math.round(timeMs / Math.max(1, idx)) : 0;
      const run = { xp, streak: bestStreakRun, score, passed: score >= CONFIG.passMark, timeMs, right: gradedRight, total: gradedDone };
      const g = saveGameStats(c.slug, run);
      const isRecord = xp >= g.bestXp && xp > 0;
      document.getElementById("result").innerHTML = `<div class="result ${score >= CONFIG.passMark ? "pass" : "fail"} game-result">
        <p class="eyebrow">Çıkmış vize tamamlandı${isRecord ? " · Yeni rekor!" : ""}</p>
        <h2>${xp} XP · ${gradedRight}/${gradedDone} bildim · ${pct(score)}</h2>
        <ul class="game-stats">
          <li><b>${bestStreakRun}</b> en uzun seri</li>
          <li><b>${fmtMs(timeMs)}</b> toplam süre</li>
          <li><b>${fmtMs(avgMs)}</b> soru başına</li>
          <li><b>${g.bestXp}</b> rekor XP</li>
        </ul>
        <div class="btn-row">
          <a class="btn ghost on-dark" href="#/course/${c.slug}/exams">Sınavlar</a>
          <button class="btn ghost on-dark" type="button" id="retry">Tekrar oyna</button>
        </div></div>`;
      document.getElementById("retry").onclick = () => route();
      const bar = document.getElementById("hud-bar");
      if (bar) bar.style.width = "100%";
      paintHud();
      document.getElementById("result").scrollIntoView({ behavior: "smooth", block: "center" });
    }

    showQuestion(idx);
  }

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
  // ---- karışık test ve AÖF formatı deneme sınavı (#/karisik) ------------------------
  // Havuz: soru bankası (final, ünite quiz'i, çıkmış vize) ders, kaynak, ünite ve geçmişe göre süzülür.
  // Alıştırma: her sorudan sonra açıklama. Deneme: süre, soru gezgini, sonda puan (4 yanlış 1 doğruyu götürür).
  const MIX_SOURCES = [["p", "Çıkmış vize"], ["f", "Final"], ["u", "Ünite quiz'i"]];
  const MIX_POOLS = [
    ["hepsi", "Tüm sorular"],
    ["yeni", "Hiç çözmediklerim"],
    ["hata", "Yanlışlarım"],
    ["zayif", "Zorlandıklarım"],
    ["son", "Son 50 cevapta yanlışlarım"],
    ["sik", "Sık çıkan konular"],
  ];
  const MIX_COUNTS = [10, 20, 30, 50];
  const MOCK_MIN_PER_Q = 1.5; // AÖF vize: 20 soru 30 dakika
  const sourceOf = (id) => id.split(":")[0];

  function mixDefaults(query) {
    const saved = study.mix || {};
    const plan = query.kapsam ? activePlan() : null;
    const courses = query.ders && bySlug[query.ders] ? [query.ders] : plan ? plan.courses : (saved.courses || []).filter((s) => bySlug[s]);
    return {
      mode: query.mod === "deneme" || query.mod === "alistirma" ? query.mod : saved.mode || "alistirma",
      courses: courses.length ? courses : COURSES.map((c) => c.slug),
      sources: saved.sources && saved.sources.length ? saved.sources : ["p", "f", "u"],
      pool: MIX_POOLS.some(([k]) => k === query.havuz) ? query.havuz : (query.ders || query.unite ? "hepsi" : saved.pool || "hepsi"),
      count: MIX_COUNTS.includes(+query.n) ? +query.n : saved.count || 20,
      scope: !!(query.kapsam && activePlan()),
    };
  }

  function recentWrong(limit) {
    const out = new Set();
    for (const [, id, ok] of (study.log || []).slice(-limit)) if (!ok) out.add(id);
    return out;
  }

  function mixPool(o) {
    const bank = questionBank();
    const recent = o.pool === "son" ? recentWrong(50) : null;
    const courses = new Set(o.courses), sources = new Set(o.sources), units = new Set(o.units);
    const plan = o.scope ? activePlan() : null;
    const out = [];
    for (const [id, x] of bank) {
      if (!courses.has(x.slug) || !sources.has(sourceOf(id))) continue;
      if (units.size && !units.has(x.unit)) continue;
      if (plan && !inPlanScope(plan, x, id)) continue;
      const card = study.cards[id];
      if (o.pool === "yeni" && card) continue;
      if (o.pool === "hata" && !(card && card.ok === false)) continue;
      if (o.pool === "zayif" && !(card && (card.wrong > card.right || card.lapses > 0 || card.s < 3))) continue;
      if (o.pool === "son" && !recent.has(id)) continue;
      if (o.pool === "sik" && !isFrequentQ(x)) continue;
      out.push(id);
    }
    return out;
  }

  // Ünitelere dengeli dağıtarak seç: her üniteden sırayla birer soru (ünite içi karışık).
  function stratifiedPick(ids, n) {
    const bank = questionBank();
    const groups = new Map();
    for (const id of shuffle(ids.slice())) {
      const x = bank.get(id);
      const k = x.slug + ":" + x.unit;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(id);
    }
    const lists = shuffle([...groups.values()]);
    const out = [];
    for (let i = 0; out.length < n && lists.some((l) => i < l.length); i++) {
      for (const l of lists) if (i < l.length && out.length < n) out.push(l[i]);
    }
    return shuffle(out);
  }

  function unitsFor(courses) {
    const bank = questionBank();
    const m = new Map();
    for (const [, x] of bank) {
      if (!courses.includes(x.slug) || !x.unit) continue;
      if (!m.has(x.unit)) m.set(x.unit, x.q.unitTitle || "");
      else if (!m.get(x.unit) && x.q.unitTitle) m.set(x.unit, x.q.unitTitle);
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }

  function viewMix(query) {
    const o = mixDefaults(query);
    return `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Karışık test</p>
      <p class="eyebrow">Karışık test</p><h1>Kendi testini oluştur</h1>
      <p class="lead muted">Dersleri, kaynakları ve üniteleri seç; havuzdan ünitelere dengeli dağılmış sorular gelsin. Alıştırma modunda her sorudan sonra açıklamayı görürsün, deneme modunda gerçek sınav gibi süreyle çözüp sonunda puanını alırsın. Bitirince aynı soruları bir bağlantıyla arkadaşına gönderip meydan okuyabilirsin.</p>
      <form class="mix-form desk-card" id="mix-form">
        <fieldset class="seg"><legend>Mod</legend>
          <label class="seg-opt"><input type="radio" name="mode" value="alistirma"${o.mode === "alistirma" ? " checked" : ""}><span><b>Alıştırma</b><small>Anında geri bildirim, süre yok</small></span></label>
          <label class="seg-opt"><input type="radio" name="mode" value="deneme"${o.mode === "deneme" ? " checked" : ""}><span><b>Deneme sınavı</b><small>AÖF vize formatı: süreli, 4 yanlış 1 doğruyu götürür</small></span></label>
        </fieldset>
        <fieldset><legend>Dersler</legend><div class="chk-row">
          ${COURSES.map((c) => `<label class="chk-chip"><input type="checkbox" name="course" value="${esc(c.slug)}"${o.courses.includes(c.slug) ? " checked" : ""}><span>${esc(c.subject)}</span></label>`).join("")}
        </div></fieldset>
        <fieldset><legend>Kaynak</legend><div class="chk-row">
          ${MIX_SOURCES.map(([k, label]) => `<label class="chk-chip"><input type="checkbox" name="source" value="${k}"${o.sources.includes(k) ? " checked" : ""}><span>${label}</span></label>`).join("")}
        </div></fieldset>
        <fieldset id="mix-units"><legend>Üniteler</legend><div class="chk-row" data-units></div></fieldset>
        ${activePlan() ? `<label class="chk-inline"><input type="checkbox" name="scope"${o.scope ? " checked" : ""}> Yalnızca sınav planımın kapsamı (${esc(activePlan().scope === "vize" ? "vize" : "final")} üniteleri)</label>` : ""}
        <div class="mix-row">
          <label>Soru havuzu
            <select name="pool">${MIX_POOLS.map(([k, label]) => `<option value="${k}"${o.pool === k ? " selected" : ""}>${label}</option>`).join("")}</select>
          </label>
          <label>Soru sayısı
            <select name="count">${MIX_COUNTS.map((n) => `<option value="${n}"${o.count === n ? " selected" : ""}>${n} soru</option>`).join("")}</select>
          </label>
        </div>
        <p class="mix-info" id="mix-info" aria-live="polite"></p>
        <div class="btn-row"><button class="btn" type="submit" id="mix-go">Teste başla</button></div>
      </form>
      ${mockHistoryHtml()}
      <div id="mix-root"></div>`;
  }

  function mockHistoryHtml() {
    const mocks = (study.mocks || []).slice(-5).reverse();
    if (!mocks.length) return "";
    return `<section class="mock-hist"><h2>Son denemelerin</h2><ul class="past-list">${mocks.map((m) => `<li class="past-row"><div>
        <strong>${Math.round(m.score)} puan</strong> · net ${m.net.toFixed(2)} · ${m.d} D / ${m.y} Y / ${m.b} B
        <div class="muted" style="font-size:.82rem">${fmtDay(dayKey(m.t))} · ${m.n} soru · ${fmtMs(m.dur)} · ${(m.courses || []).map((s) => bySlug[s] ? esc(bySlug[s].subject) : "").filter(Boolean).join(", ")}</div>
      </div></li>`).join("")}</ul><p class="muted small"><a href="#/analiz">Tüm gelişimini analiz sayfasında gör</a>.</p></section>`;
  }

  function readMixForm(f) {
    return {
      mode: (f.querySelector("[name=mode]:checked") || {}).value || "alistirma",
      courses: [...f.querySelectorAll("[name=course]:checked")].map((x) => x.value),
      sources: [...f.querySelectorAll("[name=source]:checked")].map((x) => x.value),
      units: [...f.querySelectorAll("[name=unit]:checked")].map((x) => +x.value),
      pool: f.pool.value,
      count: +f.count.value,
      scope: !!(f.scope && f.scope.checked),
    };
  }

  function bindMix() {
    const f = document.getElementById("mix-form");
    if (!f) return;
    const query = parseLoc().query;
    let preUnits = query.unite ? [+query.unite] : [];
    const paintUnits = () => {
      const o = readMixForm(f);
      const box = f.querySelector("[data-units]");
      const wrap = document.getElementById("mix-units");
      if (o.courses.length !== 1) {
        wrap.hidden = true;
        box.innerHTML = "";
        return;
      }
      const keep = new Set(box.innerHTML ? o.units : preUnits);
      preUnits = [];
      const units = unitsFor(o.courses);
      wrap.hidden = !units.length;
      box.innerHTML = units.map(([u, title]) => `<label class="chk-chip" title="${esc(title)}"><input type="checkbox" name="unit" value="${u}"${keep.has(u) ? " checked" : ""}><span>Ünite ${u}</span></label>`).join("")
        + `<p class="muted small" style="flex-basis:100%;margin:.3rem 0 0">Hiçbirini seçmezsen tüm üniteler katılır.</p>`;
    };
    const paintInfo = () => {
      const o = readMixForm(f);
      const pool = mixPool(o);
      const info = document.getElementById("mix-info");
      const go = document.getElementById("mix-go");
      const n = Math.min(o.count, pool.length);
      if (!o.courses.length || !o.sources.length) info.textContent = "En az bir ders ve bir kaynak seç.";
      else if (!pool.length) info.textContent = o.pool === "hata" ? "Bu seçimde açık hatan yok." : o.pool === "son" ? "Son 50 cevabında bu seçimde yanlış yok." : "Bu seçimde soru yok.";
      else info.innerHTML = `Havuzda <b>${pool.length}</b> soru. Test <b>${n}</b> sorudan oluşacak${o.mode === "deneme" ? `, süre <b>${Math.round(n * MOCK_MIN_PER_Q)} dakika</b>` : ""}.`;
      go.disabled = !pool.length || !o.courses.length || !o.sources.length;
      go.textContent = o.mode === "deneme" ? "Denemeyi başlat" : "Alıştırmaya başla";
    };
    paintUnits();
    paintInfo();
    f.addEventListener("change", (e) => {
      if (e.target.name === "course") paintUnits();
      paintInfo();
    });
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const o = readMixForm(f);
      study.mix = { mode: o.mode, courses: o.courses, sources: o.sources, pool: o.pool, count: o.count };
      saveStudy();
      const ids = stratifiedPick(mixPool(o), o.count);
      if (!ids.length) return;
      f.hidden = true;
      const hist = document.querySelector(".mock-hist");
      if (hist) hist.hidden = true;
      const root = document.getElementById("mix-root");
      (o.mode === "deneme" ? runMock : runPractice)(root, ids, o);
    });
  }

  // Sonuç: üniteye göre doğru/yanlış/boş tablosu + soru soru inceleme.
  function unitBreakdownHtml(ids, answers) {
    const bank = questionBank();
    const rows = new Map();
    ids.forEach((id, i) => {
      const x = bank.get(id);
      const k = x.slug + ":" + x.unit;
      if (!rows.has(k)) rows.set(k, { slug: x.slug, unit: x.unit, title: x.q.unitTitle || "", d: 0, y: 0, b: 0 });
      const r = rows.get(k);
      if (!r.title && x.q.unitTitle) r.title = x.q.unitTitle;
      const a = answers[i];
      if (a.ok === true) r.d++; else if (a.ok === false) r.y++; else r.b++;
    });
    const list = [...rows.values()].sort((a, b) => (a.d / (a.d + a.y + a.b)) - (b.d / (b.d + b.y + b.b)));
    return `<div class="table-wrap"><table class="transcript unit-table"><thead><tr><th>Ders · ünite</th><th>D</th><th>Y</th><th>B</th><th>Başarı</th><th></th></tr></thead><tbody>
      ${list.map((r) => {
        const tot = r.d + r.y + r.b;
        const p = tot ? r.d / tot : 0;
        return `<tr><td>${esc(bySlug[r.slug].subject)}${r.unit ? ` · Ünite ${r.unit}` : " · Final"}${r.title ? `<div class="muted" style="font-size:.8rem">${esc(r.title)}</div>` : ""}</td>
          <td>${r.d}</td><td>${r.y}</td><td>${r.b}</td><td><span class="acc-bar" style="--p:${Math.round(p * 100)}"><i></i></span> ${pct(p)}</td>
          <td>${r.unit ? `<a href="#/karisik?ders=${r.slug}&unite=${r.unit}">Çalış</a>` : ""}</td></tr>`;
      }).join("")}
    </tbody></table></div>`;
  }

  function reviewListHtml(ids) {
    return `<div class="chip-row filter-row" id="rv-filter">
        <button class="chip active" type="button" data-f="all">Tüm sorular</button>
        <button class="chip" type="button" data-f="y">Yanlışlar</button>
        <button class="chip" type="button" data-f="b">Boşlar</button>
      </div>
      <div id="rv-list">${ids.map((id, i) => `<div class="q review-item" data-i="${i}"></div>`).join("")}</div>`;
  }
  function paintReviewList(ids, answers) {
    const bank = questionBank();
    document.querySelectorAll("#rv-list .review-item").forEach((box) => {
      const i = +box.dataset.i;
      const x = bank.get(ids[i]);
      const a = answers[i];
      box.dataset.state = a.ok === true ? "d" : a.ok === false ? "y" : "b";
      box.innerHTML = `<p class="review-src"><span class="chip">${esc(bySlug[x.slug].subject)}</span> <span>${esc(x.label)}</span>${medalHtml(x)} <span class="badge ${a.ok === true ? "pass" : a.ok === false ? "fail" : "none"}">${a.ok === true ? "Doğru" : a.ok === false ? "Yanlış" : "Boş"}</span></p>${questionHTML(x.q, i, { conf: false })}`;
      (a.picked || []).forEach((j) => { const inp = box.querySelector(`[name=q${i}][value="${j}"]`); if (inp) inp.checked = true; });
      showFeedback(x.q, i, a.ok === undefined ? null : a.ok, box);
    });
    const filter = document.getElementById("rv-filter");
    if (filter) filter.onclick = (e) => {
      const b = e.target.closest("[data-f]");
      if (!b) return;
      filter.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === b));
      document.querySelectorAll("#rv-list .review-item").forEach((box) => { box.hidden = b.dataset.f !== "all" && box.dataset.state !== b.dataset.f; });
    };
    typeset(document.getElementById("rv-list"));
  }

  function pickedOf(root, i) {
    return [...root.querySelectorAll(`[name=q${i}]:checked`)].map((x) => +x.value);
  }

  function runPractice(root, ids, o) {
    const bank = questionBank();
    sessionBegin();
    const answers = ids.map(() => ({}));
    let idx = 0;
    const t0 = Date.now();
    const show = () => {
      if (idx >= ids.length) return done();
      const x = bank.get(ids[idx]);
      const right = answers.filter((a) => a.ok === true).length;
      root.innerHTML = `<div class="hud session-hud">
          <div class="hud-item"><span class="hud-k">Soru</span><span class="hud-v">${idx + 1}/${ids.length}</span></div>
          <div class="hud-item"><span class="hud-k">Doğru</span><span class="hud-v">${right}</span></div>
          ${o.stakes ? `<div class="hud-item"><span class="hud-k">Puan</span><span class="hud-v">${signed(stakeTally(answers).total)}</span></div>` : ""}
          <div class="hud-item"><span class="hud-k">Bugün</span><span class="hud-v">${(study.days[todayKey()] || { n: 0 }).n}/${study.goal}</span></div>
          <div class="hud-bar" aria-hidden="true"><i style="width:${(idx / ids.length) * 100}%"></i></div>
        </div>
        <div class="q game-q" data-q="${idx}">
          <p class="review-src"><span class="chip">${esc(bySlug[x.slug].subject)}</span> <span>${esc(x.label)}</span>${medalHtml(x)}</p>
          ${questionHTML(x.q, idx, o.stakes ? { conf: "force", stakes: true } : null)}
          <div class="btn-row game-actions" id="px-actions">
            <button class="btn" type="button" id="px-check">Kontrol et</button>
            <button class="btn ghost" type="button" id="px-skip">Boş bırak</button>
          </div>
        </div>`;
      typeset(root);
      const box = root.querySelector(".game-q");
      const actions = root.querySelector("#px-actions");
      const after = (ok) => {
        showFeedback(x.q, idx, ok, box);
        box.classList.add(ok === true ? "hit" : ok === false ? "miss" : "skip-note");
        actions.innerHTML = `<button class="btn" type="button" id="px-next">${idx < ids.length - 1 ? "Sonraki soru" : "Sonucu gör"}</button>`;
        const nx = root.querySelector("#px-next");
        nx.onclick = () => { idx++; show(); };
        nx.focus();
        box.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
      root.querySelector("#px-check").onclick = () => {
        const picked = pickedOf(root, idx);
        if (!picked.length) { root.querySelector("#px-check").textContent = "Önce bir seçenek işaretle"; return; }
        const cfIn = root.querySelector(`[name=conf${idx}]:checked`);
        if (o.stakes && !cfIn) { root.querySelector("#px-check").textContent = "Önce ne kadar emin olduğunu seç"; return; }
        const ok = grade(x.q, idx, root);
        answers[idx] = { ok, picked, cf: cfIn ? +cfIn.value : null };
        // Sıra önemli: showFeedback "Emin misin?" seçimini pendingConf'e yazar,
        // recordAnswer onu aynı soru için okur. Önce kaydedilirse güven skoru kaybolur.
        after(ok);
        recordAnswer(ids[idx], ok, null, "exam");
      };
      root.querySelector("#px-skip").onclick = () => { answers[idx] = { picked: [] }; after(undefined); };
    };
    const done = () => {
      sessionEnd();
      const d = answers.filter((a) => a.ok === true).length, y = answers.filter((a) => a.ok === false).length;
      const b = ids.length - d - y;
      root.innerHTML = `<div class="result ${d / ids.length >= CONFIG.passMark ? "pass" : "fail"} game-result">
          <p class="eyebrow">${o.stakes ? "Eminlik Terazisi bitti" : "Alıştırma bitti"}</p>
          <h2>${o.stakes ? `${signed(stakeTally(answers).total)} puan · ` : ""}${d}/${ids.length} doğru${o.stakes ? "" : ` · ${pct(d / ids.length)}`}</h2>
          <ul class="game-stats"><li><b>${y}</b> yanlış</li><li><b>${b}</b> boş</li><li><b>${fmtMs(Date.now() - t0)}</b> süre</li></ul>
          ${o.challenge ? challengeCompareHtml(o.challenge, "alistirma", { d, n: ids.length }) : ""}
          <div class="btn-row"><button class="btn ghost on-dark" type="button" id="mx-again">Yeni test</button><a class="btn ghost on-dark" href="#/analiz">Analiz</a>${y ? `<a class="btn ghost on-dark" href="#/hatalar">Hatalarım</a>` : ""}</div>
        </div>
        ${o.stakes ? stakeResultHtml(answers) : ""}
        ${challengeShareHtml(!!o.challenge)}
        <h2>Ünitelere göre</h2>${unitBreakdownHtml(ids, answers)}`;
      bindChallengeShare(root, ids, "alistirma", { d });
      root.querySelector("#mx-again").onclick = () => (o.challenge ? (location.hash = "#/karisik") : route());
      root.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    show();
  }

  // ---- #/terazi: eminlik terazisi -------------------------------------------------------------------
  // 10 soruluk alıştırma; her cevaptan önce eminlik seçmek zorunludur, puan CONF_LEVELS tablosundan gelir.
  const STAKE_N = 10;
  function stakeTally(answers) {
    const by = {};
    let total = 0;
    for (const l of CONF_LEVELS) by[l.k] = [0, 0];
    for (const a of answers) {
      const l = a.ok === true || a.ok === false ? confLevel(a.cf) : null;
      if (!l) continue;
      by[l.k][0]++;
      if (a.ok) by[l.k][1]++;
      total += a.ok ? l.ok : l.no;
    }
    return { by, total };
  }
  function stakeResultHtml(answers) {
    const { by } = stakeTally(answers);
    const sureWrong = by.s[0] - by.s[1];
    const verdict = sureWrong
      ? `Emin olup yanıldığın <b>${sureWrong}</b> soru var. Bunlar bildiğini sandığın konular; yarınki <a href="#/tekrar">tekrarın</a> başında karşına gelecek.`
      : by.g[0] + by.u[0] && !by.s[0] ? "Hiç \"Eminim\" demedin. Doğru bildiklerine de güvenmeyi dene; emin olup bilmek daha çok puan getirir."
        : by.s[0] ? "Emin olduklarının hepsi doğru: neyi bildiğini iyi biliyorsun." : "";
    return `<h2>Ne kadar isabetli emin oldun?</h2>
      <div class="table-wrap"><table class="transcript unit-table"><thead><tr><th>Seçimin</th><th>Cevap</th><th>Doğru</th><th>Puan</th></tr></thead><tbody>
      ${CONF_LEVELS.map((l) => { const [n, k] = by[l.k]; return `<tr><td>${l.t}</td><td>${n}</td><td>${k}</td><td>${signed(k * l.ok + (n - k) * l.no)}</td></tr>`; }).join("")}
      </tbody></table></div>${verdict ? `<p>${verdict}</p>` : ""}`;
  }
  function stakePool(slug) {
    const plan = activePlan();
    const bank = questionBank();
    return mixPool({ courses: slug ? [slug] : COURSES.map((c) => c.slug), sources: ["p", "f", "u"], units: [], pool: "hepsi", scope: !!plan })
      .filter((id) => (bank.get(id).q.answerOptions || []).some((a) => a.isCorrect));
  }
  function viewStakes(query) {
    const slug = bySlug[query.ders] ? query.ders : "";
    const plan = activePlan();
    const n = Math.min(STAKE_N, stakePool(slug).length);
    return `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Eminlik Terazisi</p><p class="eyebrow">Kendini tanı</p><h1>Eminlik Terazisi</h1>
      <p class="lead muted">${STAKE_N} soru. Her cevaptan önce ne kadar emin olduğunu seçersin; puanın yalnız doğruya değil, kendini ne kadar iyi tanıdığına da bakar.</p>
      <div class="chip-row filter-row">${chipLink("#/terazi", !slug, "Tümü")}${COURSES.map((c) => chipLink(`#/terazi?ders=${c.slug}`, c.slug === slug, esc(c.subject))).join("")}</div>
      <div id="stake-intro" class="desk-card">
        <div class="table-wrap"><table class="transcript unit-table"><thead><tr><th>Seçimin</th><th>Doğruysa</th><th>Yanlışsa</th><th>Ne zaman seçmeli?</th></tr></thead><tbody>
          ${CONF_LEVELS.map((l) => `<tr><td><b>${l.t}</b></td><td>${signed(l.ok)}</td><td>${signed(l.no)}</td><td>${l.v === 1 ? "Beşte dörtten fazla ihtimalle doğruysa" : l.v ? "Bir fikrin var ama tam emin değilsen" : "Bilmeden işaretlediysen"}</td></tr>`).join("")}
        </tbody></table></div>
        <p class="muted small">Puan yalnız bu tur içindir, sınav notunu etkilemez. Emin olup yanıldığın sorular ertesi gün tekrarın başına alınır.${plan ? ` Sorular sınav planındaki ${plan.scope === "vize" ? "vize" : "final"} kapsamından gelir.` : ""}</p>
        ${n ? `<div class="btn-row"><button class="btn" type="button" id="stake-go">${n} soruyla başla</button></div>` : `<p class="muted">Bu seçimde soru yok. Bağlantın yoksa internete bağlanınca sayfayı yenile.</p>`}
      </div>
      <div id="stake-root"></div>`;
  }
  function bindStakes(query) {
    const go = document.getElementById("stake-go");
    if (!go) return;
    go.onclick = () => {
      document.getElementById("stake-intro").hidden = true;
      runPractice(document.getElementById("stake-root"), stratifiedPick(stakePool(bySlug[query.ders] ? query.ders : ""), STAKE_N), { stakes: true });
    };
  }

  function runMock(root, ids, o) {
    const bank = questionBank();
    const answers = ids.map(() => ({ picked: [] }));
    const flags = new Set();
    let idx = 0;
    const t0 = Date.now();
    const limit = Math.round(o.minutes || ids.length * MOCK_MIN_PER_Q) * 60000;
    // o.conf: deneme vizesinde Eminim/Kararsızım/Attım satırı açık kalır ("force" ayarı kapalıyken de gösterir).
    const confOpt = o.conf ? { conf: o.conf } : { conf: false };
    let timer = null, finished = false;
    sessionBegin();
    root.classList.add("mock");
    root.innerHTML = `<div class="hud mock-hud">
        <div class="hud-item"><span class="hud-k">Soru</span><span class="hud-v" id="mk-idx"></span></div>
        <div class="hud-item"><span class="hud-k">Cevaplanan</span><span class="hud-v" id="mk-done"></span></div>
        <div class="hud-item"><span class="hud-k">Kalan süre</span><span class="hud-v" id="mk-time" role="timer"></span></div>
        <button class="btn mock-finish" type="button" id="mk-finish">Sınavı bitir</button>
        <div class="hud-bar" aria-hidden="true"><i id="mk-bar"></i></div>
      </div>
      <nav class="mock-nav" aria-label="Soru gezgini" id="mk-nav">${ids.map((_, i) => `<button type="button" data-go="${i}" aria-label="${i + 1}. soru">${i + 1}</button>`).join("")}</nav>
      <div id="mk-stage"></div>
      <p class="sr-only" id="mk-live" aria-live="polite"></p>`;
    const stage = root.querySelector("#mk-stage");
    const save = () => {
      answers[idx].picked = pickedOf(stage, idx);
      const cf = stage.querySelector(`[name=conf${idx}]:checked`);
      answers[idx].cf = cf ? +cf.value : null;
    };
    const paintNav = () => {
      root.querySelectorAll("#mk-nav [data-go]").forEach((b) => {
        const i = +b.dataset.go;
        b.classList.toggle("done", answers[i].picked.length > 0);
        b.classList.toggle("flag", flags.has(i));
        b.classList.toggle("cur", i === idx);
        if (i === idx) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
      });
      const doneN = answers.filter((a) => a.picked.length).length;
      root.querySelector("#mk-idx").textContent = `${idx + 1}/${ids.length}`;
      root.querySelector("#mk-done").textContent = `${doneN}/${ids.length}`;
      root.querySelector("#mk-bar").style.width = (doneN / ids.length) * 100 + "%";
    };
    const tick = () => {
      if (!document.body.contains(root)) return clearInterval(timer);
      const left = Math.max(0, limit - (Date.now() - t0));
      const el = root.querySelector("#mk-time");
      const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
      el.textContent = `${m}:${String(s).padStart(2, "0")}`;
      el.classList.toggle("warn", left < 5 * 60000);
      if (left < 5 * 60000 && !root.dataset.warned) { root.dataset.warned = "1"; root.querySelector("#mk-live").textContent = "Son 5 dakika."; }
      if (!left) finish(true);
    };
    const show = (i) => {
      if (finished) return;
      save();
      idx = Math.max(0, Math.min(ids.length - 1, i));
      const x = bank.get(ids[idx]);
      stage.innerHTML = `<div class="q game-q mock-q" data-q="${idx}">
          <p class="review-src"><span class="chip">${esc(bySlug[x.slug].subject)}</span>${x.unit ? ` <span>Ünite ${x.unit}</span>` : ""}</p>
          ${questionHTML(x.q, idx, confOpt)}
          <div class="btn-row mock-actions">
            <button class="btn ghost" type="button" id="mk-prev"${idx ? "" : " disabled"}>Önceki</button>
            <button class="btn ghost" type="button" id="mk-flag" aria-pressed="${flags.has(idx)}">${flags.has(idx) ? "İşareti kaldır" : "Sonra bak"}</button>
            <button class="btn ghost" type="button" id="mk-clear">Cevabı sil</button>
            <button class="btn" type="button" id="mk-next">${idx < ids.length - 1 ? "Sonraki" : "Bitir"}</button>
          </div>
        </div>`;
      answers[idx].picked.forEach((j) => { const inp = stage.querySelector(`[name=q${idx}][value="${j}"]`); if (inp) inp.checked = true; });
      if (answers[idx].cf != null) { const inp = stage.querySelector(`[name=conf${idx}][value="${answers[idx].cf}"]`); if (inp) inp.checked = true; }
      typeset(stage);
      stage.querySelector("#mk-prev").onclick = () => show(idx - 1);
      stage.querySelector("#mk-next").onclick = () => (idx < ids.length - 1 ? show(idx + 1) : finish(false));
      stage.querySelector("#mk-flag").onclick = () => { flags.has(idx) ? flags.delete(idx) : flags.add(idx); show(idx); };
      stage.querySelector("#mk-clear").onclick = () => { stage.querySelectorAll(`[name=q${idx}], [name=conf${idx}]`).forEach((x) => (x.checked = false)); save(); paintNav(); };
      stage.onchange = () => { save(); paintNav(); };
      paintNav();
    };
    root.querySelector("#mk-nav").onclick = (e) => { const b = e.target.closest("[data-go]"); if (b) show(+b.dataset.go); };
    root.querySelector("#mk-finish").onclick = () => finish(false);
    const keys = (e) => {
      if (finished || !document.body.contains(root)) return document.removeEventListener("keydown", keys);
      if (e.target.tagName === "INPUT" && e.target.type === "text") return;
      if (/^[1-6]$/.test(e.key)) {
        const inp = stage.querySelectorAll(`[name=q${idx}]`)[+e.key - 1];
        if (inp) { inp.checked = inp.type === "checkbox" ? !inp.checked : true; save(); paintNav(); e.preventDefault(); }
      } else if (e.key === "ArrowRight" && e.target.tagName !== "SELECT") { show(idx + 1); e.preventDefault(); }
      else if (e.key === "ArrowLeft" && e.target.tagName !== "SELECT") { show(idx - 1); e.preventDefault(); }
    };
    document.addEventListener("keydown", keys);

    function finish(timeUp) {
      if (finished) return;
      save();
      finished = true;
      sessionEnd();
      clearInterval(timer);
      document.removeEventListener("keydown", keys);
      // Puanla: soruları görünmez bir kapta işaretleyip ortak grade() ile değerlendir.
      const tmp = document.createElement("div");
      ids.forEach((id, i) => {
        const a = answers[i];
        if (!a.picked.length) { a.ok = undefined; return; }
        const x = bank.get(id);
        tmp.innerHTML = questionHTML(x.q, i, { conf: false });
        a.picked.forEach((j) => { const inp = tmp.querySelector(`[name=q${i}][value="${j}"]`); if (inp) inp.checked = true; });
        a.ok = grade(x.q, i, tmp);
        // Deneme vizesinde işaretlenen güven, kartlara ve study.calib'e normal sorulardaki gibi yazılır.
        pendingConf = o.conf && a.cf != null ? { id, v: a.cf } : null;
        recordAnswer(id, a.ok, null, "exam");
      });
      const d = answers.filter((a) => a.ok === true).length, y = answers.filter((a) => a.ok === false).length, b = ids.length - d - y;
      const net = d - y / 4;
      const score = Math.max(0, (net / ids.length) * 100);
      const dur = Math.min(limit, Date.now() - t0);
      study.mocks = (study.mocks || []).concat([Object.assign({ t: Date.now(), n: ids.length, d, y, b, net, score, dur, courses: o.courses }, o.kind ? { kind: o.kind } : {})]).slice(-100);
      saveStudy();
      // Altın Sınav hep aynı sorulardır: yalnız aynı dersin önceki Altın Sınavıyla karşılaştırılır.
      const prev = (study.mocks || []).slice(0, -1).filter((m) => o.kind !== "altin" || (m.kind === "altin" && (m.courses || [])[0] === o.courses[0])).pop();
      root.classList.remove("mock");
      root.innerHTML = `<div class="result ${score >= 50 ? "pass" : "fail"} game-result">
          <p class="eyebrow">${timeUp ? "Süre doldu · " : ""}${esc(o.title || "Deneme sınavı")} sonucu</p>
          <h2>${Math.round(score)} puan · net ${net.toFixed(2)}</h2>
          <ul class="game-stats"><li><b>${d}</b> doğru</li><li><b>${y}</b> yanlış</li><li><b>${b}</b> boş</li><li><b>${fmtMs(dur)}</b> süre</li>${prev ? `<li><b>${score >= prev.score ? "▲" : "▼"} ${Math.abs(Math.round(score - prev.score))}</b> önceki denemeye göre</li>` : ""}</ul>
          <p>Puan, AÖF'deki gibi net üzerinden hesaplandı: her 4 yanlış 1 doğruyu götürür, boşlar puan kaybettirmez. Yanlışların Hatalarım listesine eklendi.</p>
          ${o.challenge ? challengeCompareHtml(o.challenge, "deneme", { d, n: ids.length, score }) : ""}
          <div class="btn-row"><button class="btn ghost on-dark" type="button" id="mx-again">Yeni deneme</button><a class="btn ghost on-dark" href="#/analiz">Analiz</a>${y ? `<a class="btn ghost on-dark" href="#/hatalar">Hatalarım</a>` : ""}</div>
        </div>
        ${o.extraResult ? o.extraResult(ids, answers, o) : ""}
        ${challengeShareHtml(!!o.challenge)}
        <h2>Ünitelere göre</h2>${unitBreakdownHtml(ids, answers)}
        <h2>Soru soru inceleme</h2>${reviewListHtml(ids)}`;
      paintReviewList(ids, answers);
      bindChallengeShare(root, ids, "deneme", { d, score });
      root.querySelector("#mx-again").onclick = () => (o.challenge ? (location.hash = "#/karisik?mod=deneme") : route());
      window.scrollTo(0, 0);
    }
    show(0);
    tick();
    timer = setInterval(tick, 1000);
  }

  // ---- #/deneme: deneme vizesi (gerçek sınav provası) -------------------------------------------
  // Her ders GRADING.questions (20) soru, ders başına 20 × MOCK_MIN_PER_Q (30) dakika, tek kitapçık ve ortak süre.
  // Soruların ünitelere dağılımı #/sikcikan ile aynı yöntemdir (çıkmış vizelerde ünitenin payı; PR #72'de
  // dondurulan tahmin de bununla üretildi). Çıkmış verisi olmayan kapsam ünitesi, bilinen ünitelerin ortalama
  // payını alır. Havuz: çıkmış vizeler (p) ve ünite quizleri (u); A/B grubu tekrarları bir kez sayılır.
  // Sonuçta her dersin puanı study.grades[slug].tahmin = { p, t } olarak #/puan'a yazılır.
  const examScopeName = (scope) => (scope === "final" ? "final" : "vize");
  // ?kapsam=final|vize sınav planındaki kapsamı geçersiz kılar: final provası vize tarihini beklemez.
  // Adres kapsam yazdığında sayfa bunu "elle seçildi" diye anar; plan bugün aynı kapsamda olsa bile satır kalır.
  // ?ders=<slug> yalnız o dersi işaretli getirir (sınav merkezindeki "Final provası" kartı bunu kullanır).
  function vizeSetup() {
    const plan = activePlan();
    const q = new URLSearchParams(location.hash.split("?")[1] || "");
    const want = q.get("kapsam");
    const planScope = plan ? plan.scope : "vize";
    // explicit: adres kendi kapsamını yazdı. Bugün plan aynı kapsamda olsa bile adres seçimi görünür kalır,
    // yoksa paylaşılan bir final provası bağlantısı final tarihi yaklaşınca kapsam satırını sessizce kaybeder.
    const explicit = want === "final" || want === "vize";
    const scope = explicit ? want : planScope;
    const over = scope !== planScope;
    let exam = plan ? plan.exam : nextPreset();
    if (over) {
      // Elle seçilen kapsam kendi sınavını gösterir: vize geçmişse geri sayım yerine satır hiç çizilmez.
      exam = (EXAMS || []).filter((e) => e.scope === scope && daysUntil(e.end || e.date) >= 0)
        .sort((a, b) => daysUntil(a.date) - daysUntil(b.date))[0] || null;
    }
    const units = (slug) => (plan && !over && plan.units[slug]) || defaultUnits(bySlug[slug], scope);
    return { plan, scope, exam, units, over, explicit, ders: q.get("ders") };
  }
  // Ünite başına havuz: çıkmış ve ünite quiz soruları, aynı kök + cevap bir kez.
  function vizePools(slug, units) {
    const bank = questionBank();
    const want = new Set(units);
    const pools = new Map(units.map((u) => [u, []]));
    const seen = new Set();
    for (const [id, x] of bank) {
      if (x.slug !== slug || !want.has(x.unit)) continue;
      const src = sourceOf(id);
      if (src !== "p" && src !== "u") continue;
      const k = norm(x.q.question || x.q.stem || "").slice(0, 90) + "|" + norm(correctText(x.q));
      if (seen.has(k)) continue;
      seen.add(k);
      pools.get(x.unit).push(id);
    }
    return pools;
  }
  // En büyük kalan yöntemiyle n soruyu ünite paylarına böler; havuzu yetmeyen ünitenin fazlası diğerlerine geçer.
  function vizeAllocate(slug, units, pools, n) {
    const f = pastFreq(slug);
    const known = units.map((u) => (f.units.find((x) => x.unit === u) || {}).w || 0);
    const pos = known.filter((w) => w > 0);
    const mean = pos.length ? pos.reduce((a, b) => a + b, 0) / pos.length : 1;
    const w = known.map((x) => x || mean);
    const cap = units.map((u) => pools.get(u).length);
    const k = units.map(() => 0);
    // Havuzu payından küçük üniteler havuzu kadar alır ve çıkar; kalan soru diğerleri arasında yeniden bölünür.
    let open = units.map((_, i) => i).filter((i) => cap[i] > 0);
    let left = Math.min(n, cap.reduce((x, y) => x + y, 0));
    for (;;) {
      const ws = open.reduce((x, i) => x + w[i], 0) || 1;
      const full = open.filter((i) => (left * w[i]) / ws >= cap[i]);
      if (!full.length) break;
      for (const i of full) { k[i] = cap[i]; left -= cap[i]; }
      open = open.filter((i) => !full.includes(i));
    }
    if (open.length && left > 0) {
      const ws = open.reduce((x, i) => x + w[i], 0) || 1;
      const exact = open.map((i) => ({ i, v: (left * w[i]) / ws }));
      exact.forEach((e) => { k[e.i] = Math.floor(e.v); });
      let rest = left - exact.reduce((x, e) => x + Math.floor(e.v), 0);
      for (const e of exact.sort((x, y) => (y.v % 1) - (x.v % 1))) { if (rest <= 0) break; k[e.i]++; rest--; }
    }
    const total = w.reduce((a, b) => a + b, 0) || 1;
    return units.map((u, i) => ({ unit: u, k: k[i], avail: cap[i], share: w[i] / total, guessed: !known[i] }));
  }
  // Ders içinde üniteler sırayla gelir (gerçek kitapçık gibi). Ünite içinde seçim eşit değil ağırlıklıdır:
  // cevabı çıkmış sınavlarda birden çok yıl tekrar eden soru (pastFreq.frequentKeys, yarı ömürle) FREQ_W kat,
  // hiç çözülmemiş soru NEW_W kat, çıkmış soru ünite quizine göre EXAM_W kat olasıdır. Ağırlıklı çekiliş
  // Efraimidis–Spirakis anahtarıyla yapılır (u^(1/w), en büyükler alınır), böylece aynı soru iki kez gelmez.
  const FREQ_W = 2.2, NEW_W = 0.3, EXAM_W = 1.2;
  function vizePick(slug, units, preferNew, weightFreq) {
    const pools = vizePools(slug, units);
    const alloc = vizeAllocate(slug, units, pools, GRADING.questions);
    const bank = questionBank();
    const wOf = (id) => {
      let w = 1;
      if (weightFreq) { const x = bank.get(id); if (x && isFrequentQ(x)) w *= FREQ_W; }
      if (preferNew && study.cards[id]) w *= NEW_W;
      if (sourceOf(id) === "p") w *= EXAM_W;
      return w;
    };
    const draw = (list, k) => list
      .map((id) => ({ id, key: Math.pow(Math.random(), 1 / wOf(id)) }))
      .sort((a, b) => b.key - a.key).slice(0, k).map((e) => e.id);
    const ids = [];
    for (const a of alloc) ids.push(...draw(pools.get(a.unit), a.k));
    return ids;
  }

  function vizeHistoryHtml() {
    const list = (study.mocks || []).filter((m) => m.kind === "vize").slice(-5).reverse();
    if (!list.length) return "";
    return `<section class="mock-hist"><h2>Son deneme vizelerin</h2><ul class="past-list">${list.map((m) => `<li class="past-row"><div>
        <strong>${Math.round(m.score)} puan</strong> · net ${m.net.toFixed(2)} · ${m.d} D / ${m.y} Y / ${m.b} B
        <div class="muted" style="font-size:.82rem">${fmtDay(dayKey(m.t))} · ${m.n} soru · ${fmtMs(m.dur)} · ${(m.courses || []).map((s) => bySlug[s] ? esc(bySlug[s].subject) : "").filter(Boolean).join(", ")}</div>
      </div></li>`).join("")}</ul></section>`;
  }

  function viewVize() {
    const { scope, exam, units, over, explicit, ders } = vizeSetup();
    const name = scope === "final" ? "Deneme finali" : "Deneme vizesi";
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / ${name}</p><p class="eyebrow">Sınav provası</p>`;
    const avail = COURSES.filter((c) => [...vizePools(c.slug, units(c.slug)).values()].some((l) => l.length));
    if (!avail.length) return `${head}<h1>${name}</h1><p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile; bir kez açıldıktan sonra internetsiz de çalışır.</p>`;
    const plan = activePlan();
    const chosen = ders ? avail.filter((c) => c.slug === ders) : plan ? avail.filter((c) => plan.courses.includes(c.slug)) : avail;
    const pre = new Set((chosen.length ? chosen : avail).map((c) => c.slug));
    const d = exam ? daysUntil(exam.date) : null;
    const lead = `Gerçek sınavın provası: ${ders ? "tek dersten" : "her dersten"} ${GRADING.questions} soru, ${ders ? "bu ders için" : "ders başına"} ${Math.round(GRADING.questions * MOCK_MIN_PER_Q)} dakika, tek kitapçıkta ortak süre. Sorular ${examScopeName(scope)} kapsamındaki ünitelere çıkmış sınavlardaki paylarına göre dağılır; ünite içinde çıkmış vizelerde birden çok yıl tekrar eden cevaplara sahip sorular daha olasıdır. ${scope === "final" ? "Bitirince puanın, not hesaplayıcıdaki (yoksa deneme vizesinden gelen) vize puanınla birleşip dönem sonucunu gösterir; vize tahminini değiştirmez." : `Bitirince her dersin tahmini ${examScopeName(scope)} puanı not hesaplayıcıya yazılır.`}`;
    return `${head}<h1>${name}</h1>
      <p class="lead muted">${lead}</p>
      ${explicit ? `<p class="freq-sum">Kapsam: <b>${examScopeName(scope)}</b>, adresten elle seçildi${over ? ` (sınav planındaki ${examScopeName(plan ? plan.scope : "vize")} yerine)` : ""}. Planlı provaya dönmek için <a href="#/deneme">deneme sayfasını</a> normal aç.</p>` : ""}
      ${exam ? `<p class="freq-sum"><b>${esc(exam.name)}</b> · ${fmtDate(exam.date)}${d > 0 ? ` · ${d} gün kaldı` : d === 0 ? " · bugün" : ""}</p>` : ""}
      <form class="mix-form desk-card" id="vize-form">
        <fieldset><legend>Dersler</legend><div class="chk-row">
          ${avail.map((c) => `<label class="chk-chip"><input type="checkbox" name="course" value="${esc(c.slug)}"${pre.has(c.slug) ? " checked" : ""}><span>${esc(c.subject)}</span></label>`).join("")}
        </div></fieldset>
        <fieldset><legend>Seçenekler</legend>
          <label class="chk-inline"><input type="checkbox" name="fresh" checked> Önce hiç çözmediğim sorular gelsin</label>
          <label class="chk-inline"><input type="checkbox" name="freq" checked> Ünite içinde yıllarca tekrar sorulan konulara ağırlık ver</label>
          <label class="chk-inline"><input type="checkbox" name="conf"${study.confOff ? "" : " checked"}> Her soruda Eminim / Kararsızım / Attım işaretleyeyim (sonunda attıklarımın puana etkisini gör)</label>
        </fieldset>
        <div id="vize-dist" class="vize-dist"></div>
        <p class="mix-info" id="vize-info" aria-live="polite"></p>
        <div class="btn-row"><button class="btn" type="submit" id="vize-go">${name}ni başlat</button></div>
        <p class="muted small">Puan AÖF'deki gibi hesaplanır: 4 yanlış 1 doğruyu götürür, boş puan kaybettirmez. Kapsamı <a href="#/plan">sınav planından</a> değiştirebilirsin. Süre ve soru sayısı basında aktarılan AÖF formatıdır; sınav giriş belgendeki süreyi esas al.</p>
      </form>
      ${vizeHistoryHtml()}
      <div id="vize-root"></div>`;
  }

  function bindVize() {
    const f = document.getElementById("vize-form");
    if (!f || f.dataset.wired) return;
    f.dataset.wired = "1";
    const { scope, units } = vizeSetup();
    const read = () => ({
      courses: [...f.querySelectorAll("[name=course]:checked")].map((x) => x.value),
      fresh: f.fresh.checked,
      freq: f.freq.checked,
      conf: f.conf.checked,
    });
    const paint = () => {
      const o = read();
      const bank = questionBank();
      let total = 0;
      document.getElementById("vize-dist").innerHTML = o.courses.map((slug) => {
        const us = units(slug);
        const pools = vizePools(slug, us);
        const alloc = vizeAllocate(slug, us, pools, GRADING.questions);
        const n = alloc.reduce((a, x) => a + x.k, 0);
        total += n;
        const poolIds = [...pools.values()].flat();
        const freqN = o.freq ? poolIds.filter((id) => { const x = bank.get(id); return x && isFrequentQ(x); }).length : 0;
        return `<p class="vize-row"><b>${esc(bySlug[slug].subject)}</b> <span class="muted small">${n} soru${n < GRADING.questions ? ` (havuzda yalnız ${n} uygun soru var)` : ""}</span><br>
          ${alloc.map((a) => `<span class="chip" title="Çıkmış sınav payı %${Math.round(a.share * 100)}${a.guessed ? ", çıkmış verisi yok, ortalama pay verildi" : ""}">Ünite ${a.unit}: ${a.k}</span>`).join(" ")}
          ${o.freq ? `<span class="chip chip-soft" title="Havuzunda cevabı çıkmış sınavlarda birden çok yıl tekrar eden soru sayısı; bu sorular ${FREQ_W} kat ağırlıkla çekilir">Tekrar eden: ${freqN}</span>` : ""}</p>`;
      }).join("");
      const info = document.getElementById("vize-info");
      info.innerHTML = o.courses.length ? `Toplam <b>${total}</b> soru, süre <b>${Math.round(o.courses.length * GRADING.questions * MOCK_MIN_PER_Q)} dakika</b>.` : "En az bir ders seç.";
      document.getElementById("vize-go").disabled = !total;
    };
    paint();
    f.addEventListener("change", paint);
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const o = read();
      const ids = o.courses.flatMap((slug) => vizePick(slug, units(slug), o.fresh, o.freq));
      if (!ids.length) return;
      const hist = document.querySelector(".mock-hist");
      const title = scope === "final" ? "Deneme finali" : "Deneme vizesi";
      const mockRoot = document.getElementById("vize-root");
      f.hidden = true;
      if (hist) hist.hidden = true;
      try {
        runMock(mockRoot, ids, {
          mode: "deneme", kind: "vize", title, courses: o.courses, freq: o.freq,
          minutes: o.courses.length * GRADING.questions * MOCK_MIN_PER_Q,
          conf: o.conf ? "force" : false,
          extraResult: (ids2, answers, opts) => vizeResultHtml(ids2, answers, scope, opts),
        });
      } catch (err) {
        // Deneme kurulamadıysa formu geri ver: kapalı form + boş panel yerine yeniden denenecek bir ekran kalsın.
        f.hidden = false;
        if (hist) hist.hidden = false;
        mockRoot.innerHTML = `<p class="freq-sum" role="alert">Deneme başlatılamadı. Sayfayı yenileyip yeniden dene.</p>`;
        throw err;
      }
      if (mockRoot.firstChild) mockRoot.scrollIntoView({ block: "start" });
    });
  }

  // Ders ders puan + tahmini nota yazma + Eminim/Kararsızım/Attım özeti.
  function vizeResultHtml(ids, answers, scope, opts) {
    const bank = questionBank();
    const freqN = ids.filter((id) => { const x = bank.get(id); return x && isFrequentQ(x); }).length;
    const per = new Map();
    const cal = { s: [0, 0, 0], u: [0, 0, 0], g: [0, 0, 0] }; // [cevap, doğru, yanlış]
    ids.forEach((id, i) => {
      const x = bank.get(id), a = answers[i];
      if (!per.has(x.slug)) per.set(x.slug, { d: 0, y: 0, b: 0, n: 0 });
      const r = per.get(x.slug);
      r.n++;
      if (a.ok === true) r.d++; else if (a.ok === false) r.y++; else r.b++;
      if (a.ok !== undefined && a.cf != null) { const row = cal[confLevel(a.cf).k]; row[0]++; row[a.ok ? 1 : 2]++; }
    });
    const grades = study.grades || (study.grades = {});
    const sc = examScopeName(scope);
    const rows = [...per.entries()].map(([slug, r]) => {
      const net = r.d - r.y / 4;
      const puan = clamp100((net * 100) / r.n);
      if (scope !== "final") grades[slug] = Object.assign({}, grades[slug], { tahmin: { p: Math.round(puan), t: Date.now() } });
      const need = needFinal(puan, GRADING.passMin);
      return `<tr><td>${esc(bySlug[slug].subject)}</td><td>${r.d}</td><td>${r.y}</td><td>${r.b}</td><td>${net.toFixed(2).replace(".", ",")}</td><td><b>${Math.round(puan)}</b></td>
        <td>${scope === "final" ? (successNote(+((grades[slug] || {}).vize ?? ((grades[slug] || {}).tahmin || {}).p ?? 0), puan) >= GRADING.passMin ? "geçer" : "kalır") : need > 100 ? "100 de yetmez" : Math.max(0, need)}</td></tr>`;
    }).join("");
    saveStudy();
    const pc = (a, b) => (b ? `%${Math.round((a / b) * 100)}` : "-");
    const gNet = cal.g[1] - cal.g[2] / 4;
    const confHtml2 = cal.s[0] + cal.u[0] + cal.g[0] ? `<section class="desk-card vize-conf"><h3>Eminim / Kararsızım / Attım</h3>
        <ul class="game-stats">
          <li><b>${cal.s[1]}/${cal.s[0]}</b> eminim dediğin doğru (${pc(cal.s[1], cal.s[0])})</li>
          <li><b>${cal.u[1]}/${cal.u[0]}</b> kararsız olduğun doğru (${pc(cal.u[1], cal.u[0])})</li>
          <li><b>${cal.g[1]}/${cal.g[0]}</b> attığın tuttu (${pc(cal.g[1], cal.g[0])})</li>
        </ul>
        <p>${cal.g[0] ? `Attıkların nete <b>${gNet >= 0 ? "+" : ""}${gNet.toFixed(2).replace(".", ",")}</b> kattı. ${gNet > 0 ? "Şıkları eleyerek işaretlemek işine yarıyor; emin olmadığın soruyu boş bırakmak zorunda değilsin." : gNet < 0 ? "Attıkların puan kaybettirdi: hiçbir şıkkı eleyemediğin soruyu boş bırakmak daha iyi olabilir." : "Attıkların puanı değiştirmedi."} ` : ""}${cal.s[2] ? `Emin olup yanlış yaptığın <b>${cal.s[2]}</b> soru, yanlış bildiğin konulardır; <a href="#/hatalar">Hatalarım</a>'da öne çıkar.` : cal.s[0] ? "Emin olduğun soruların hepsi doğru." : ""}</p>
      </section>` : "";
    return `<h2>Ders ders</h2>
      <div class="table-wrap"><table class="transcript unit-table"><thead><tr><th>Ders</th><th>D</th><th>Y</th><th>B</th><th>Net</th><th>Puan</th><th>${scope === "final" ? "Sonuç" : "Geçmek için final"}</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="muted small">${scope === "final" ? `Sonuç, not hesaplayıcıdaki vize puanınla (yoksa deneme vizesiyle) %${GRADING.midterm} / %${GRADING.final} hesaplanır.` : `Bu puanlar tahmini ${sc} notu olarak <a href="#/puan">not hesaplayıcıya</a> yazıldı; gerçek vize puanını girene kadar finalde kaç alman gerektiği onlarla hesaplanır.`}</p>
      ${opts && opts.freq ? (freqN
        ? `<p class="muted small">Soruların <b>${freqN}/${ids.length}</b> tanesi çıkmış sınavlarda birden çok yıl tekrar eden konulardan seçildi.</p>`
        : `<p class="muted small">Bu havuzda çıkmış sınavlarda birden çok yıl tekrar eden soru az olduğu için bu denemede ağırlık devreye girmedi.</p>`) : ""}
      ${confHtml2}`;
  }

  // ---- #/altin: altın sınav ----------------------------------------------------------------------
  // Liste scripts/exam_forecast.py golden'dan gelir (data/forecasts/golden.json → forecast.golden): sınanan kural ile
  // yayımlanan liste aynı kalsın diye burada yeniden hesaplanmaz. Bankada olmayan kimlik atlanır.
  const GOLDEN = (U.forecast || {}).golden || {};
  const goldenCourses = () => COURSES.filter((c) => GOLDEN[c.slug]);
  const goldenIds = (slug) => { const bank = questionBank(); return GOLDEN[slug].q.map(([id]) => id).filter((id) => bank.has(id)); };
  const yearSpan = (g) => { const f = g.years[0], l = +g.years[g.years.length - 1] + 1; return `${f}-${l}`; };
  function viewGolden(query) {
    const list = goldenCourses();
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Altın Sınav</p><p class="eyebrow">En çok tekrar edenler</p><h1>Altın Sınav</h1>`;
    if (!list.length) return `${head}<p class="muted">Altın Sınav listesi henüz hazır değil.</p>`;
    const c = bySlug[query.ders] && GOLDEN[query.ders] ? bySlug[query.ders] : list[0];
    const g = GOLDEN[c.slug], n = goldenIds(c.slug).length;
    const comma = (x) => String(x).replace(".", ",");
    return `${head}
      <p class="lead muted">Geçmiş finallerde ve yaz okulu sınavlarında yıllar içinde en çok tekrar eden soru ve cevaplardan, üniteler dengelenerek seçilmiş ${n || GOLDEN[c.slug].q.length} soru.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/altin?ders=${x.slug}`, x.slug === c.slug, esc(x.subject))).join("")}</div>
      <div id="gold-intro" class="desk-card">
        <h2 style="margin-top:0">${esc(c.subject)}</h2>
        <p>${yearSpan(g)} arası <b>${g.years.length} yılın</b> ${g.sessions} sınav kitapçığından süzüldü.</p>
        <p><b>Bu liste işe yarıyor mu?</b> Aynı yöntemi, her sınav yılını gizleyip yalnız önceki yıllara bakarak denedik. ${esc(g.last.year)}-${+g.last.year + 1} sınavlarındaki ${g.last.questions} farklı sorudan <b>${g.last.hit}</b> tanesi listedeki bir soruyla ya da cevapla aynıydı; rastgele 20 soru ortalama ${comma(g.last.random)} tane tuttururdu. Denenen bütün yıllarda toplam: bu yöntem <b>${g.hit}</b>, rastgele ${comma(g.random)}.</p>
        <p class="muted small">Bunlar geçmişte en çok tekrar edenlerdir, sınavda çıkacak sorular değildir. Sınavın büyük kısmı bu listenin dışından gelir; listeyi konu çalışmasının yerine değil, başlangıç ya da son kontrol olarak kullan.</p>
        ${n ? `<div class="btn-row"><button class="btn" type="button" id="gold-go">Altın Sınavı başlat</button></div><p class="muted small">${n} soru, ${Math.round(n * MOCK_MIN_PER_Q)} dakika. 4 yanlış 1 doğruyu götürür. Sorular her seferinde aynıdır; bir hafta sonra yeniden çözüp farkı görebilirsin.</p>` : `<p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`}
      </div>
      <div id="gold-root"></div>`;
  }
  function goldenResultHtml(slug, ids, answers) {
    const g = GOLDEN[slug], info = new Map(g.q.map(([id, y, k]) => [id, [y, k]]));
    const asked = ids.reduce((a, id) => a + info.get(id)[1], 0);
    const multi = ids.filter((id) => info.get(id)[0] > 1).length;
    const missed = ids.filter((id, i) => answers[i].ok !== true && info.get(id)[0] > 1).length;
    return `<section class="desk-card"><h2 style="margin-top:0">Bu ${ids.length} soru neyi temsil ediyor?</h2>
      <p>${yearSpan(g)} arası <b>${g.years.length} yılın</b> sınavlarında bu sorular kitapçıklarda toplam <b>${asked}</b> kez yer aldı; ${multi} tanesi birden çok yılda aynen soruldu.${missed ? ` Birden çok yılda sorulanlardan <b>${missed}</b> tanesini kaçırdın: önce onlara dön.` : ""}</p></section>`;
  }
  function bindGolden(query) {
    const go = document.getElementById("gold-go");
    if (!go) return;
    go.onclick = () => {
      const slug = GOLDEN[query.ders] && bySlug[query.ders] ? query.ders : goldenCourses()[0].slug;
      document.getElementById("gold-intro").hidden = true;
      const root = document.getElementById("gold-root");
      runMock(root, goldenIds(slug), {
        mode: "deneme", kind: "altin", title: "Altın Sınav", courses: [slug], conf: !study.confOff,
        extraResult: (ids, answers) => goldenResultHtml(slug, ids, answers),
      });
      root.scrollIntoView({ block: "start" });
    };
  }

  // ---- #/madalya: altın, gümüş, bronz cevaplar ---------------------------------------------------
  // Rozet soruya değil cevaba verilir: bir cevabın çıkmış sınavlarda doğru cevap olduğu yıl sayısı. Sorunun kendi
  // tekrar sayısı sonraki yılı ayırt etmiyor, cevabınki ediyor (scripts/exam_forecast.py medal_backtest; eşikler aynı).
  const MEDALS = [
    { k: "altin", t: "Altın", min: 3, d: "3 ya da daha çok yılda doğru cevap olmuş" },
    { k: "gumus", t: "Gümüş", min: 2, d: "2 yılda doğru cevap olmuş" },
    { k: "bronz", t: "Bronz", min: 1, d: "1 yılda doğru cevap olmuş" },
  ];
  const MEDAL_N = 20;
  const medalCache = {};
  // cevap (norm) -> { text, years, ids, k }. Metni olmayan (görsel) ve konu söylemeyen cevap girmez.
  function medalBook(slug) {
    const bank = questionBank();
    const c = medalCache[slug];
    if (c && c.bank === bank) return c.book;
    const book = new Map();
    for (const exam of pastFor(slug)) (exam.questions || []).forEach((q, i) => {
      const id = `p:${slug}:${exam.exam_id}:${q.n || i + 1}`, text = correctText(q).trim(), ans = norm(text), y = yearOf(exam);
      if (!y || !bank.has(id) || vagueAnswer(ans)) return;
      if (!book.has(ans)) book.set(ans, { text, years: new Set(), ids: [] });
      const m = book.get(ans);
      m.years.add(y);
      m.ids.push(id);
    });
    for (const m of book.values()) m.k = MEDALS.find((l) => m.years.size >= l.min).k;
    medalCache[slug] = { bank, book };
    return book;
  }
  // Soru satırındaki rozet; bronz çoğunluk olduğu için yazılmaz. Cevabı ele vermez.
  function medalHtml(x) {
    const m = (GOLDEN[x.slug] || {}).medals && pastFor(x.slug).length ? medalBook(x.slug).get(norm(correctText(x.q))) : null;
    if (!m || m.k === "bronz") return "";
    return ` <a class="medal ${m.k}" href="#/madalya?ders=${x.slug}">${MEDALS.find((l) => l.k === m.k).t} · cevabı ${m.years.size} yılda çıktı</a>`;
  }
  // Cevap tamam: sorularından en az biri doğru yapılmış, açık yanlışı yok.
  const medalDone = (m) => m.ids.some((id) => (study.cards[id] || {}).ok === true) && !m.ids.some((id) => (study.cards[id] || {}).ok === false);
  const medalLeft = (slug, k) => [...medalBook(slug).values()].filter((m) => m.k === k && !medalDone(m));
  const medalNext = (m) => m.ids.find((id) => (study.cards[id] || {}).ok === false) || m.ids.find((id) => !study.cards[id]) || m.ids[0];
  const medalCourses = () => COURSES.filter((c) => GOLDEN[c.slug] && GOLDEN[c.slug].medals && medalBook(c.slug).size);
  function viewMedals(query) {
    const list = medalCourses();
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Altın, Gümüş, Bronz</p><p class="eyebrow">Vaktin azsa sıra bu</p><h1>Altın, Gümüş, Bronz</h1>`;
    if (!list.length) return `${head}<p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    const c = list.find((x) => x.slug === query.ders) || list[0];
    const all = [...medalBook(c.slug).values()], rate = GOLDEN[c.slug].medals;
    const p = (k) => (rate[k][1] ? `%${Math.round((rate[k][0] / rate[k][1]) * 100)}` : "(veri yok)");
    return `${head}
      <p class="lead muted">Çıkmış sınavlarda aynı cevap farklı sorularla yıllarca dönüyor. Rozet, cevabın kaç ayrı yılda doğru cevap olduğunu gösterir. Önce altınları bitir, vaktin kalırsa gümüşe geç.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/madalya?ders=${x.slug}`, x.slug === c.slug, esc(x.subject))).join("")}</div>
      <div id="medal-intro" data-course="${esc(c.slug)}">
        <div class="medal-grid">${MEDALS.map((l) => {
          const total = all.filter((m) => m.k === l.k).length, left = medalLeft(c.slug, l.k).length, n = Math.min(left, MEDAL_N);
          return `<section class="desk-card"><h2><span class="medal ${l.k}">${l.t}</span></h2><p class="muted small">${l.d}</p>
            <p><b>${total - left}/${total}</b> cevap tamam</p><span class="acc-bar" aria-hidden="true" style="--p:${total ? Math.round(((total - left) / total) * 100) : 0}"><i></i></span>
            ${n ? `<div class="btn-row"><button class="btn${l.k === "altin" ? "" : " ghost"}" type="button" data-medal="${l.k}">${left > n ? `Sıradaki ${n} soru` : `Kalan ${n} soru`}</button></div>` : `<p>${total ? "Hepsi tamam." : "Bu derste yok."}</p>`}</section>`;
        }).join("")}</div>
        <p class="muted small">Bu ayrım işe yarıyor mu? Her sınav yılını gizleyip yalnız önceki yıllara baktık: altın cevapların ${p("altin")}, gümüşlerin ${p("gumus")}, bronzların ${p("bronz")} kadarı sonraki yıl yine doğru cevaptı. Geçmişin özetidir, sınavda çıkacakların listesi değildir. Bir cevap, sorularından birini doğru yapınca ve açık yanlışın kalmayınca tamamlanır. Şıkları yalnız görselden oluşan sorular sayılmaz.</p>
        ${all.some((m) => m.k === "altin") ? `<details class="desk-card"><summary>Altın cevapların listesi</summary><ul class="freq-answers">${all.filter((m) => m.k === "altin").sort((a, b) => b.years.size - a.years.size || a.text.localeCompare(b.text, "tr")).map((m) => `<li><a href="${esc(questionBank().get(m.ids[0]).href)}">${txt(m.text)}</a> <span class="muted small">${m.years.size} yıl${medalDone(m) ? " · tamam" : ""}</span></li>`).join("")}</ul></details>` : ""}
      </div>
      <div id="medal-root"></div>`;
  }
  function bindMedals() {
    const intro = document.getElementById("medal-intro");
    if (!intro) return;
    intro.querySelectorAll("[data-medal]").forEach((b) => (b.onclick = () => {
      // Aynı soru iki cevabı temsil edemez; her cevaptan bir soru, ünitelere dengeli.
      const ids = stratifiedPick(medalLeft(intro.dataset.course, b.dataset.medal).map(medalNext), MEDAL_N);
      intro.hidden = true;
      runPractice(document.getElementById("medal-root"), ids, {});
    }));
  }

  // ---- #/meydan: arkadaşına meydan oku ---------------------------------------------------------
  // Sunucu yok: bağlantı soru kimliklerini (sırasıyla), modu ve gönderenin sonucunu taşır.
  // s = kimlikler (ders adı ders sırasına kısaltılır: "p:osmanlica-1:…" → "p:3:…"), m = a (alıştırma) | d (deneme),
  // p = doğru sayısı, n = soru sayısı, pu = deneme puanı, ad = gönderenin adı (isteğe bağlı).
  const chEnc = (id) => { const [s, slug, ...r] = id.split(":"); const i = COURSES.findIndex((c) => c.slug === slug); return [s, i < 0 ? slug : i, ...r].join(":"); };
  const chDec = (id) => { const [s, k, ...r] = id.split(":"); const c = /^\d+$/.test(k) ? COURSES[+k] : bySlug[k]; return c ? [s, c.slug, ...r].join(":") : ""; };
  const chResText = (mode, d, n, pu) => (mode === "deneme" ? `${pu} puan (${d}/${n} doğru)` : `${d}/${n} doğru`);
  const chArg = (v) => encodeURIComponent(v).replace(/%3A/gi, ":").replace(/%2C/gi, ",");

  function challengeUrl(ids, mode, res) {
    const q = [["s", ids.map(chEnc).join(",")], ["m", mode === "deneme" ? "d" : "a"], ["p", res.d], ["n", ids.length]];
    if (mode === "deneme") q.push(["pu", Math.round(res.score)]);
    if (study.nick) q.push(["ad", study.nick]);
    return location.href.split("#")[0] + "#/meydan?" + q.map(([k, v]) => k + "=" + chArg(v)).join("&");
  }

  function challengeShareHtml(again) {
    return `<div class="desk-card ch-share" data-noprint>
        <h3>${again ? "Sen de meydan oku" : "Arkadaşına meydan oku"}</h3>
        <p class="muted small">Arkadaşın aynı soruları aynı sırayla çözer, sonunda iki sonuç yan yana görünür. Bağlantı yalnızca soruları ve senin sonucunu taşır.</p>
        <label class="field"><span class="small">Adın (isteğe bağlı)</span><input type="text" maxlength="24" autocomplete="nickname" data-ch-nick value="${esc(study.nick || "")}" placeholder="Arkadaşın seni nasıl tanısın?"></label>
        <div class="btn-row"><button class="btn" type="button" data-ch-send>Bağlantıyı gönder</button></div>
      </div>`;
  }

  function bindChallengeShare(root, ids, mode, res) {
    const btn = root.querySelector("[data-ch-send]");
    if (!btn) return;
    btn.onclick = async () => {
      const nick = root.querySelector("[data-ch-nick]").value.replace(/\s+/g, " ").trim().slice(0, 24);
      if (nick !== (study.nick || "")) { study.nick = nick; saveStudy(); }
      const url = challengeUrl(ids, mode, res);
      const text = `${nick ? nick + " sana" : "Sana"} ${ids.length} soruluk bir ${mode === "deneme" ? "deneme sınavıyla" : "testle"} meydan okuyor: ${chResText(mode, res.d, ids.length, Math.round(res.score || 0))}. Sen kaç yaparsın?`;
      if (navigator.share) {
        try { await navigator.share({ title: `Meydan okuma · ${CONFIG.name}`, text, url }); return; } catch (e) { if (e && e.name === "AbortError") return; }
      }
      try { await navigator.clipboard.writeText(text + "\n" + url); showToast("Meydan okuma kopyalandı. WhatsApp'a yapıştırıp gönderebilirsin."); }
      catch (e) { window.prompt("Bağlantıyı kopyala:", url); }
    };
  }

  function challengeFromQuery(query) {
    const all = String(query.s || "").split(",").filter(Boolean).map(chDec);
    const bank = questionBank();
    const ids = Array.from(new Set(all.filter((id) => id && bank.has(id))));
    const n = Math.max(1, +query.n || all.length || 1);
    return {
      all, ids, n,
      mode: query.m === "d" ? "deneme" : "alistirma",
      d: Math.max(0, Math.min(n, Math.round(+query.p) || 0)),
      pu: Math.max(0, Math.min(100, Math.round(+query.pu) || 0)),
      ad: String(query.ad || "").replace(/\s+/g, " ").trim().slice(0, 24),
    };
  }

  function viewChallenge(query) {
    const ch = challengeFromQuery(query);
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Meydan okuma</p><p class="eyebrow">Meydan okuma</p>`;
    if (!ch.ids.length) {
      return `${head}<h1>Meydan okuma açılamadı</h1>
        <p class="lead muted">${ch.all.length ? "Bu bağlantıdaki sorular sitenin bu sürümünde bulunamadı." : "Bağlantı eksik görünüyor."} Kendi testini oluşturup arkadaşına sen meydan okuyabilirsin.</p>
        <div class="btn-row"><a class="btn" href="#/karisik">Karışık test</a></div>`;
    }
    const bank = questionBank();
    const courses = Array.from(new Set(ch.ids.map((id) => bank.get(id).slug)));
    const who = ch.ad ? esc(ch.ad) : "Bir arkadaşın";
    return `${head}<h1>${who} sana meydan okuyor</h1>
      <div id="ch-root"><div class="desk-card ch-intro">
        <p class="ch-score"><span class="muted">${ch.ad ? esc(ch.ad) + " adlı arkadaşının" : "Arkadaşının"} sonucu</span><b>${chResText(ch.mode, ch.d, ch.n, ch.pu)}</b></p>
        <ul class="ch-meta">
          <li>${ch.ids.length} soru · ${ch.mode === "deneme" ? `deneme sınavı, ${Math.round(ch.ids.length * MOCK_MIN_PER_Q)} dakika` : "alıştırma, süre yok"}</li>
          <li>${courses.map((s) => esc(bySlug[s].subject)).join(", ")}</li>
        </ul>
        ${ch.ids.length < ch.n ? `<p class="notice warn"><span>Bu bağlantıdaki ${ch.n - ch.ids.length} soru sitenin bu sürümünde yok; kalan ${ch.ids.length} soruyu çözeceksin ve sonuçlar yüzdeyle karşılaştırılacak.</span></p>` : ""}
        <p class="muted">Sorular arkadaşının çözdüğü sırayla gelir. ${ch.mode === "deneme" ? "Cevaplar sınav bitince değerlendirilir; 4 yanlış 1 doğruyu götürür." : "Her sorudan sonra doğru cevabı ve açıklamayı görürsün."}</p>
        <div class="btn-row"><button class="btn" type="button" data-ch-go>Meydan okumayı kabul et</button><a class="btn ghost" href="#/karisik">Kendi testimi oluştur</a></div>
      </div></div>`;
  }

  function bindChallenge() {
    const go = app.querySelector("[data-ch-go]");
    if (!go) return;
    go.onclick = () => {
      const ch = challengeFromQuery(parseLoc().query);
      const bank = questionBank();
      const courses = Array.from(new Set(ch.ids.map((id) => bank.get(id).slug)));
      (ch.mode === "deneme" ? runMock : runPractice)(document.getElementById("ch-root"), ch.ids, { mode: ch.mode, courses, challenge: ch });
    };
  }

  // Sonuç ekranında iki sonuç yan yana. Soru sayısı tutmazsa (eksik soru) yüzde karşılaştırılır.
  function challengeCompareHtml(ch, mode, mine) {
    const same = ch.ids.length === ch.n;
    const mineV = mode === "deneme" ? mine.score : same ? mine.d : mine.d / mine.n;
    const theirV = mode === "deneme" ? ch.pu : same ? ch.d : ch.d / ch.n;
    const who = ch.ad ? esc(ch.ad) : "Arkadaşın";
    const diff = Math.round(mineV) - Math.round(theirV);
    const verdict = mode === "deneme" || same
      ? (diff > 0 ? "Kazandın!" : diff < 0 ? `${who} önde. Bir tur daha?` : "Berabere!")
      : (mineV > theirV ? "Kazandın!" : mineV < theirV ? `${who} önde. Bir tur daha?` : "Berabere!");
    const side = (label, text, me) => `<div class="ch-side${me ? " me" : ""}"><span>${label}</span><b>${text}</b></div>`;
    return `<div class="ch-compare">
        ${side("Sen", chResText(mode, mine.d, mine.n, Math.round(mine.score || 0)), true)}
        ${side(who, chResText(mode, ch.d, ch.n, ch.pu), false)}
        <p class="ch-verdict">${verdict}</p>
      </div>`;
  }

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

  // ---- transkript ------------------------------------------------------------
  function viewTranscript() {
    const done = passedCount(), total = CONFIG.totalCourses;
    const rows = COURSES.map((c, i) => {
      const r = progress[c.slug], s = courseStatus(c.slug);
      return `<tr><td>${esc(code(i))}</td><td><a href="#/course/${c.slug}">${esc(c.course)}</a>${byline(c) ? `<div class="muted" style="font-size:.82rem">${esc(byline(c))}</div>` : ""}</td>
        <td>${r ? pct(r.best) : "-"}</td><td>${r ? r.attempts : 0}</td><td><span class="badge ${s.cls}">${r ? (r.passed ? "Geçti" : "Devam ediyor") : "Başlanmadı"}</span></td></tr>`;
    }).join("");
    return `<p class="eyebrow">Akademik kayıt</p><h1>Transkriptiniz</h1>
      <p class="muted">İlerleme yalnızca bu tarayıcıda saklanır. Site verilerini temizlerseniz sıfırlanır. <a href="#/cevrimdisi?b=yedek">İlerlemenizi yedekleyin</a>.</p>
      <p class="muted small">Sıfırlama quiz sonuçlarını, günlük sayaçlarını ve girilen not puanlarını siler; vurgularınız, notlarınız ve sınav planınız korunur.</p>
      <div class="progress" aria-label="${total} dersten ${done} geçildi"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div>
      <p><strong>${total} dersten ${done}</strong> ders geçildi. ${done >= total && total ? `<a href="#/certificate">Belgenizi alın.</a>` : `Belgenizi açmak için ${total === 1 ? "bu dersi" : `tüm ${total} dersi`} geçin.`}</p>
      <div class="table-wrap"><table class="transcript"><thead><tr><th>Kod</th><th>Ders</th><th>En iyi puan</th><th>Deneme</th><th>Durum</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="btn-row" style="max-width:280px"><button class="btn ghost" id="reset">İlerlememi sıfırla</button></div>`;
  }
  function bindTranscript() {
    const b = document.getElementById("reset");
    if (!b) return;
    b.onclick = () => {
      if (b.dataset.armed) {
        progress = {}; save(progress);
        study = loadStudy();
        // Sonuçlar ve sayaçlar silinir; öğrencinin kendi içeriği (vurgular, notlar, kavram
        // kartları, kancalar, video notları, sınav planı) korunur.
        // Varsayılan nesneler kopyalanır: STUDY_DEFAULTS paylaşılan referans olmasın.
        const clone = (v) => (v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v);
        for (const k of ["cards", "days", "frozen", "log", "mocks", "games", "calib", "grades", "harf", "aud", "okuma", "karne", "cizgi"]) study[k] = clone(STUDY_DEFAULTS[k]);
        saveStudy(); route(); return;
      }
      b.dataset.armed = "1";
      b.textContent = "Tüm sonuçları silmek için tekrar tıklayın";
      setTimeout(() => { if (document.body.contains(b)) { delete b.dataset.armed; b.textContent = "İlerlememi sıfırla"; } }, 4000);
    };
  }

  // ---- özet (mobil uyumlu interaktif ders özeti) ---------------------------
  // İlerleme şeması: progress[slug] = { best, attempts, passed, lastAt, read: [bölüm no] }
  function readSet(slug) {
    const r = progress[slug];
    return new Set(Array.isArray(r && r.read) ? r.read : []);
  }
  function setRead(slug, n, on) {
    const rec = progress[slug] || (progress[slug] = { best: 0, attempts: 0, passed: false, read: [] });
    const s = new Set(rec.read || []);
    if (on && !s.has(n)) recordRead();
    if (on) s.add(n); else s.delete(n);
    rec.read = Array.from(s).sort((a, b) => a - b);
    save(progress);
  }
  const readCount = (c) => {
    const s = readSet(c.slug);
    return c.chapters.reduce((n, ch, i) => n + (s.has(i + 1) ? 1 : 0), 0);
  };

  // Rapordaki interaktif çalışma paneli: kavram kartları, karşılaştırma, akış, matris, sâikler, şecere, test.
  // Veri window.INTERACTIVE[slug] altında; bölüm panelleri d.chapters["n"] altındadır.
  // Etiketler ve matris satır başlığı veriden gelir (labels, matrix.rowTerm); gelmezse varsayılan kullanılır.
  function panelHTML(d, prefix) {
    const L = d.labels || {};
    // Yalnızca verisi olan görünümler sekmelenir; ilki açık başlar.
    const tabs = [
      ["kavramlar", L.concepts || "Kavramlar", (d.concepts || []).length > 0],
      ["karsilastirma", L.compare || "Karşılaştırma", !!(d.compare && d.compare.left && d.compare.right)],
      ["akis", L.timeline || "Tarihsel akış", (d.timeline || []).length > 0],
      ["matris", L.matrix || "Karşılaştırma matrisi", (d.matrix && d.matrix.rows || []).length > 0],
      ["sainler", L.factors || "İç ve dış sâikler", (d.factors && d.factors.items || []).length > 0],
      ["secere", L.tree || "Şecere", (d.tree || []).length > 0],
      ["test", L.quiz || "Pekiştirme testi", (d.quiz || []).length > 0],
    ].filter((t) => t[2]);
    if (!tabs.length && !(d.takeaways || []).length) return "";
    const tabbar = tabs.map(([id, label], i) => `<button class="sm-tab${i === 0 ? " active" : ""}" type="button" role="tab" aria-selected="${i === 0}" data-tab="${id}" aria-controls="${esc(prefix)}-${id}">${txtPlain(label)}</button>`).join("");

    const takeaways = (d.takeaways || []).length
      ? `<div class="sm-take"><p class="sm-label">Ana çıkarımlar</p><ul>${d.takeaways.map((k) => `<li><strong>${txtPlain(k.t)}:</strong> ${txtPlain(k.d)}</li>`).join("")}</ul></div>`
      : "";

    const first = tabs.length ? tabs[0][0] : "";
    const vis = (id) => (id === first ? "" : " hidden");
    const pane = (id, inner) => `<div class="sm-pane" data-pane="${id}" role="tabpanel" id="${esc(prefix)}-${id}"${vis(id)}>${inner}</div>`;

    const cards = (d.concepts || []).length
      ? pane("kavramlar", `<p class="sm-hint">Karta dokunup çevirin.</p>
           <div class="sm-cards">${d.concepts.map((k) => `<button class="k-card" type="button" aria-label="${esc(k.term)} kartını çevir"><span class="k-inner"><span class="k-face k-front">${txtPlain(k.term)}</span><span class="k-face k-back">${txtPlain(k.def)}</span></span></button>`).join("")}</div>`)
      : "";

    const cmp = d.compare && d.compare.left && d.compare.right
      ? pane("karsilastirma", `<div class="sm-compare">
           <div class="cmp-card cmp-a"><h4>${txtPlain(d.compare.left.title || "Din")}</h4><ul>${(d.compare.left.points || []).map((p) => `<li><strong>${txtPlain(p.k)}:</strong> ${txtPlain(p.v)}</li>`).join("")}</ul></div>
           <div class="cmp-card cmp-b"><h4>${txtPlain(d.compare.right.title || "Mezhep")}</h4><ul>${(d.compare.right.points || []).map((p) => `<li><strong>${txtPlain(p.k)}:</strong> ${txtPlain(p.v)}</li>`).join("")}</ul></div>
         </div>`)
      : "";

    const timeline = (d.timeline || []).length
      ? pane("akis", `<ol class="sm-timeline">${d.timeline.map((m, i) => `<li class="tl-item">
             <button class="tl-head" type="button" aria-expanded="false" aria-controls="tl-${esc(prefix)}-${i}">
               <span class="tl-year">${txtPlain(m.year)}</span><span class="tl-name">${txtPlain(m.name)}</span><span class="sm-caret" aria-hidden="true"></span>
             </button>
             <div class="tl-desc" id="tl-${esc(prefix)}-${i}" hidden>${txtPlain(m.desc)}</div>
           </li>`).join("")}</ol>`)
      : "";

    const matrix = d.matrix && (d.matrix.rows || []).length
      ? pane("matris", `<p class="sm-hint">${txtPlain(d.matrix.hint || "Karşılaştırmalı tablo. Mobilde tabloyu yana kaydırın.")}</p>
           <div class="table-wrap"><table class="sm-matrix">
             <thead><tr><th>${txtPlain(d.matrix.rowTerm || "Öğe")}</th>${d.matrix.axes.map((a) => `<th>${txtPlain(a)}</th>`).join("")}</tr></thead>
             <tbody>${d.matrix.rows.map((r) => `<tr><th scope="row">${txtPlain(r.label || r.school || "")}</th>${r.cells.map((cell) => `<td>${txtPlain(cell)}</td>`).join("")}</tr>`).join("")}</tbody>
           </table></div>`)
      : "";

    const factors = d.factors && (d.factors.items || []).length
      ? pane("sainler", `<div class="sm-chips sm-fchips" role="group" aria-label="Sâik filtresi">
             <button class="chip sm-fchip active" type="button" data-f="all" aria-pressed="true">Tümü</button>
             <button class="chip sm-fchip" type="button" data-f="ic" aria-pressed="false">İç sâikler</button>
             <button class="chip sm-fchip" type="button" data-f="dis" aria-pressed="false">Dış sâikler</button>
           </div>
           <ul class="sm-factors">${d.factors.items.map((f) => `<li class="sf-item" data-side="${esc(f.side)}">
             <span class="sf-tag sf-${esc(f.side)}">${f.side === "ic" ? "İç" : "Dış"}</span>
             <div><strong>${txtPlain(f.t)}</strong><p>${txtPlain(f.d)}</p></div>
           </li>`).join("")}</ul>`)
      : "";

    const tree = (d.tree || []).length
      ? pane("secere", `<p class="sm-hint">Detay için ekol kutusuna dokunun.</p>
           <div class="sm-tree" role="group" aria-label="Ekoller">${d.tree.map((n, i) => `<button class="tree-node" type="button" data-node="${i}" aria-pressed="false">${txtPlain(n.label)}</button>`).join("")}</div>
           <div class="tree-detail" data-tree-detail hidden></div>`)
      : "";

    const quiz = (d.quiz || []).length
      ? pane("test", (d.quiz).map((q, i) => `<div class="smq" data-smq="${i}">
             <p class="smq-q"><strong>${i + 1}.</strong> ${txtPlain(q.q)}</p>
             ${(q.options || []).map((o, j) => `<label class="smq-opt"><input type="radio" name="${esc(prefix)}-q${i}" value="${j}"><span>${txtPlain(o)}</span></label>`).join("")}
             <div class="smq-actions"><button class="btn ghost sm-mini smq-check" type="button">Kontrol et</button></div>
             <div class="smq-fb" hidden></div>
           </div>`).join(""))
      : "";

    return `<div class="sm-panel" data-panel="${esc(prefix)}" data-json="${esc(JSON.stringify(d))}">
      ${takeaways ? `<p class="sm-panel-title">${txtPlain(d.title || "İnteraktif çalışma paneli")}</p>${takeaways}` : ""}
      ${tabs.length > 1 ? `<div class="sm-tabs" role="tablist" aria-label="Panel görünümleri">${tabbar}</div>` : ""}
      ${cards}${cmp}${timeline}${matrix}${factors}${tree}${quiz}
    </div>`;
  }

  function interactivePanel(c) {
    const d = INTERACTIVE()[c.slug];
    return d ? panelHTML(d, "pnl-" + c.slug) : "";
  }
  function chapterPanel(c, n) {
    const d = INTERACTIVE()[c.slug];
    const ch = d && d.chapters && d.chapters[String(n)];
    return ch ? panelHTML(ch, `chp-${c.slug}-${n}`) : "";
  }

  // ---- interaktif bölüm raporu ---------------------------------------------
  // NotebookLM'in "Learning Overview" raporunun mantığı: çalışma notları başlıklarına göre
  // kısımlara ayrılır ve paneldeki her etkinlik (kavram kartı, test sorusu, akış, karşılaştırma,
  // matris, sâikler, şecere) metinde en çok geçtiği kısmın hemen altına yerleşir. Etkinlikler
  // kapalı kart olarak başlar, okur açınca çalışır. Hepsi data.js ve interactive.js'ten gelir,
  // bu yüzden çevrimdışı da çalışır.
  function splitNotes(text) {
    const parts = [];
    let cur = { title: "", lines: [] };
    for (const raw of String(text || "").split("\n")) {
      const line = raw.trim();
      const h = line.match(/^#{1,6}\s+(.+)$/) || line.match(/^\*\*([^*].*?)\*\*:?$/);
      if (h) {
        if (cur.title || cur.lines.some((l) => l.trim())) parts.push(cur);
        cur = { title: h[1].replace(/\*\*/g, "").trim(), lines: [] };
      } else cur.lines.push(raw);
    }
    if (cur.title || cur.lines.some((l) => l.trim())) parts.push(cur);
    return parts.map((p) => ({ title: p.title, body: p.lines.join("\n").trim() }));
  }

  // Bir etkinliği metnine en çok benzeyen kısma bağla (uzun kelimelerin kısımda geçme oranı).
  function bestSection(secTokens, text, fallback) {
    const words = [...new Set(tokenize(text).filter((w) => w.length >= 4))];
    if (!words.length) return fallback;
    let best = fallback, bestScore = 0;
    secTokens.forEach((set, i) => {
      let hit = 0;
      for (const w of words) if (set.has(w) || [...set].some((t) => t.length >= 5 && (t.startsWith(w) || w.startsWith(t)))) hit++;
      const score = hit / words.length;
      if (score > bestScore) { bestScore = score; best = i; }
    });
    return bestScore >= 0.34 ? best : fallback;
  }

  const ACT_KIND = {
    concepts: ["Kavram kartları", (d) => `${d.concepts.length} kart`],
    quiz: ["Kendini dene", (d) => `${d.quiz.length} soru`],
    compare: ["Karşılaştırma", (d) => `${d.compare.left.title || ""} / ${d.compare.right.title || ""}`],
    timeline: ["Tarihsel akış", (d) => `${d.timeline.length} adım`],
    matrix: ["Karşılaştırma matrisi", (d) => `${d.matrix.rows.length} satır`],
    factors: ["Sâikler", (d) => `${d.factors.items.length} etken`],
    tree: ["Şecere", (d) => `${d.tree.length} kol`],
  };

  function reportActivities(d, sections) {
    const secTokens = sections.map((s) => new Set(tokenize(s.title + " " + s.body)));
    const last = Math.max(0, sections.length - 1);
    const L = d.labels || {};
    const acts = [];
    const add = (kind, sec, data) => acts.push({ kind, sec, data });
    // Kartlar ve sorular tek tek dağıtılır; aynı kısma düşenler tek kartta toplanır.
    const spread = (kind, items, textOf) => {
      const groups = new Map();
      items.forEach((it, i) => {
        const fb = Math.min(last, Math.floor((i * sections.length) / items.length));
        const sec = bestSection(secTokens, textOf(it), fb);
        if (!groups.has(sec)) groups.set(sec, []);
        groups.get(sec).push(it);
      });
      groups.forEach((list, sec) => add(kind, sec, { labels: L, [kind]: list }));
    };
    if ((d.concepts || []).length) spread("concepts", d.concepts, (k) => k.term);
    // Sorular her zaman kısmın sonunda dursun diye en sona eklenir (aşağıda sıralanır).
    const whole = [
      ["compare", d.compare && d.compare.left && d.compare.right, (x) => [x.left.title, x.right.title, ...(x.left.points || []).map((p) => p.k), ...(x.right.points || []).map((p) => p.k)].join(" ")],
      ["timeline", (d.timeline || []).length, (x) => x.map((m) => m.name).join(" ")],
      ["matrix", d.matrix && (d.matrix.rows || []).length, (x) => x.rows.map((r) => r.label || r.school || "").join(" ") + " " + (x.axes || []).join(" ")],
      ["factors", d.factors && (d.factors.items || []).length, (x) => x.items.map((f) => f.t).join(" ")],
      ["tree", (d.tree || []).length, (x) => x.map((n) => n.label).join(" ")],
    ];
    whole.forEach(([kind, ok, textOf], i) => {
      if (!ok) return;
      const fb = Math.min(last, Math.round(((i + 1) * last) / (whole.length + 1)));
      add(kind, bestSection(secTokens, textOf(d[kind]), fb), { labels: L, [kind]: d[kind] });
    });
    if ((d.quiz || []).length) spread("quiz", d.quiz, (q) => q.q + " " + (q.options || [])[q.answer]);
    const order = { concepts: 0, compare: 1, timeline: 2, matrix: 3, factors: 4, tree: 5, quiz: 6 };
    return acts.sort((a, b) => a.sec - b.sec || order[a.kind] - order[b.kind]);
  }

  function activityHtml(act, prefix) {
    const [kindLabel, sub] = ACT_KIND[act.kind];
    const L = act.data.labels || {};
    const named = { concepts: L.concepts, quiz: L.quiz, compare: L.compare, timeline: L.timeline, matrix: L.matrix, factors: L.factors, tree: L.tree }[act.kind];
    return `<details class="rp-act" data-kind="${act.kind}">
      <summary><span class="rp-act-kind">${esc(named || kindLabel)}</span><span class="rp-act-sub">${esc(sub(act.data))}</span><span class="rp-act-cta" aria-hidden="true"></span></summary>
      <div class="rp-act-body">${panelHTML(act.data, prefix)}</div>
    </details>`;
  }

  function chapterReportHtml(c, n) {
    const ch = c.chapters[n - 1];
    const cites = chapterPastCites(c, n);
    if (!ch.notes) return `<h2>Çalışma notları</h2><div class="notes"><p class="muted">Bu bölümün çalışma notları henüz hazır değil.</p></div>`;
    const d = (INTERACTIVE()[c.slug] || {}).chapters || {};
    const data = d[String(n)] || {};
    const sections = splitNotes(ch.notes);
    const acts = reportActivities(data, sections);
    const id = (i) => `rp-${c.slug}-${n}-${i}`;
    const actsIn = (i) => acts.filter((a) => a.sec === i);
    const title = (s, i) => s.title || (i === 0 ? "Giriş" : `${i + 1}. kısım`);
    const toc = sections.length > 1 ? `<nav class="rp-toc" aria-label="Raporun ana hatları">
        <p class="rp-label">Ana hatlar</p>
        <ol>${sections.map((s, i) => {
          const k = actsIn(i).length;
          return `<li><button type="button" class="rp-goto" data-goto="${id(i)}"><span>${txtPlain(title(s, i))}</span>${k ? `<span class="rp-count">${k} etkinlik</span>` : ""}</button></li>`;
        }).join("")}</ol>
      </nav>` : "";
    const take = (data.takeaways || []).length
      ? `<div class="rp-take"><p class="rp-label">Ana çıkarımlar</p><ul>${data.takeaways.map((k) => `<li><strong>${txtPlain(k.t)}:</strong> ${txtPlain(k.d)}</li>`).join("")}</ul></div>`
      : "";
    const body = sections.map((s, i) => {
      const text = notesHtmlWithCites({ notes: s.body }, cites, c.slug);
      const head = sections.length > 1 || s.title ? `<h3 class="rp-h" id="${id(i)}" tabindex="-1">${ota(esc(title(s, i)))}</h3>` : "";
      // Notlar dersin dilinde yazildigi icin ekran okuyucu ve tireleme dili dogru olsun.
      return `<section class="rp-sec">${head}<div class="notes" lang="${c.language || "tr"}">${text}</div>${actsIn(i).map((a, j) => activityHtml(a, `${id(i)}-${a.kind}-${j}`)).join("")}</section>`;
    }).join("");
    const total = acts.length;
    const marks = markList(c.slug, n).length;
    return `<div class="rp" data-rp-total="${total}" data-slug="${c.slug}" data-n="${n}">
      <div class="rp-head">
        <h2>Bölüm raporu</h2>
        <p class="muted rp-lead">Çalışma notları kısımlara ayrıldı${total ? `; ${total} etkinlik ilgili kısmın altında. Açmak için karta dokunun.` : "."}</p>
        ${audioPlayerHtml(c, n)}
        ${listenBarHtml(c, n)}
        ${(data.concepts || []).length ? `<p class="rp-lead k-link" data-noprint><a href="#/kavram?ders=${encodeURIComponent(c.slug)}&bolum=${n}&calis=1">Bu bölümün ${data.concepts.length} kavramını desteyle çalış</a></p>` : ""}
        <p class="muted rp-lead mk-hint" data-noprint>Metni seçerek vurgulayabilir, not ekleyebilir, kavram kartı yapabilir ya da kelimeyi sözlük destesine atabilirsin.<span data-mark-count${marks ? "" : " hidden"}> Bu bölümde <b>${marks}</b> vurgun var · <a href="#/notlarim?ders=${encodeURIComponent(c.slug)}">Notlarım</a></span></p>
        ${c.okunus && "speechSynthesis" in window ? `<p class="muted rp-lead ota-hint">Altı noktalı Osmanlıca kelimelere dokununca okunuşunu dinleyebilirsin.</p>` : ""}
        ${total ? `<div class="rp-progress" aria-live="polite"><span class="rp-bar"><span style="width:0%"></span></span><span class="rp-done">0/${total} etkinlik açıldı</span></div>` : ""}
      </div>
      ${take}${toc}${body}
    </div>`;
  }

  function bindReport() {
    const rp = document.querySelector(".rp");
    if (!rp) return;
    const total = +rp.dataset.rpTotal || 0;
    const paint = () => {
      const done = rp.querySelectorAll(".rp-act.seen").length;
      const bar = rp.querySelector(".rp-bar > span"), lab = rp.querySelector(".rp-done");
      if (bar) bar.style.width = (total ? Math.round((done / total) * 100) : 0) + "%";
      if (lab) lab.textContent = `${done}/${total} etkinlik açıldı`;
    };
    rp.querySelectorAll(".rp-act").forEach((el) => el.addEventListener("toggle", () => {
      if (el.open) { el.classList.add("seen"); paint(); }
    }));
    rp.addEventListener("click", (e) => {
      const go = e.target.closest(".rp-goto");
      if (!go) return;
      const h = document.getElementById(go.dataset.goto);
      if (!h) return;
      h.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      h.focus({ preventScroll: true });
    });
  }

  // ---- vurgular ve notlar ------------------------------------------------------------
  // Bölüm raporunda (.rp .notes) seçilen metin sarı/yeşil vurgulanır, isteğe bağlı not ya da kavram
  // kartı eklenir. Vurgu paragraf sırasına değil metne bağlıdır: seçilen parça (q) ile öncesindeki ve
  // sonrasındaki birkaç harf (pre/suf) saklanır; notlar yeniden üretilse de parça bulunduğu sürece yerinde kalır.
  //   marks[id] = { id, s: slug, n, q, pre, suf, c: "y"|"g", note, k: { f, b } | null, t, u, del }
  // Silinen vurgu yedek birleştirmede geri gelmesin diye { id, del: 1, u } olarak kalır.
  // Vurgudan yapılan kart kavram destesine girer: kcards["slug:n:m<id>"].
  const MARK_CTX = 32;
  const markList = (slug, n) => Object.values(study.marks || {}).filter((m) => m && !m.del && m.q && (!slug || m.s === slug) && (!n || m.n === n));
  const markCardId = (m) => `${m.s}:${m.n}:m${m.id}`;
  // Not metnindeki düğümler: alıntı işaretleri ([n]) ve not simgeleri sayılmaz.
  function markIndex(roots) {
    const nodes = [];
    let text = "";
    for (const root of roots) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: (t) => (t.parentElement.closest(".inline-cite, .hl-ind") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
      });
      let block = null;
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        // Paragraf ve madde sınırı satır sonu sayılır: cümle ve bağlam paragrafı aşmasın.
        const bl = t.parentElement.closest("p, li, h3, h4, blockquote");
        if (block && bl !== block) text += "\n";
        block = bl;
        nodes.push({ t, a: text.length }); text += t.data;
      }
      text += "\n";
    }
    return { nodes, text };
  }
  function markOffset(ix, node, off) {
    if (node.nodeType === 3) {
      const x = ix.nodes.find((y) => y.t === node);
      return x ? x.a + off : -1;
    }
    // Seçim bir öğenin sınırında: o noktadan sonra gelen ilk metin düğümünün başı.
    const r = document.createRange();
    r.setStart(node, off);
    const x = ix.nodes.find((y) => r.comparePoint(y.t, 0) >= 0);
    return x ? x.a : ix.text.length;
  }
  // Saklanan parçayı metinde bulur: aynı parça birden çok yerde geçiyorsa öncesi ve sonrası en çok tutan.
  function markLocate(text, m) {
    let best = -1, score = -1;
    for (let i = text.indexOf(m.q); i >= 0; i = text.indexOf(m.q, i + 1)) {
      let s = 0;
      const pre = text.slice(Math.max(0, i - MARK_CTX), i), suf = text.slice(i + m.q.length, i + m.q.length + MARK_CTX);
      for (let j = 1; j <= Math.min(pre.length, (m.pre || "").length) && pre[pre.length - j] === m.pre[m.pre.length - j]; j++) s++;
      for (let j = 0; j < Math.min(suf.length, (m.suf || "").length) && suf[j] === m.suf[j]; j++) s++;
      if (s > score) { score = s; best = i; }
    }
    return best;
  }
  function markWrap(roots, m) {
    const ix = markIndex(roots);
    const a = markLocate(ix.text, m);
    if (a < 0) return false;
    const b = a + m.q.length;
    let last = null;
    for (const x of ix.nodes) {
      const s = Math.max(a, x.a), e = Math.min(b, x.a + x.t.data.length);
      if (s >= e || !x.t.data.slice(s - x.a, e - x.a).trim()) continue;
      let t = x.t;
      if (e - x.a < t.data.length) t.splitText(e - x.a);
      if (s > x.a) t = t.splitText(s - x.a);
      const el = document.createElement("mark");
      el.className = "hl hl-" + (m.c === "g" ? "g" : "y");
      el.dataset.mk = m.id;
      t.replaceWith(el);
      el.appendChild(t);
      last = el;
    }
    if (last && (m.note || m.k)) {
      const ind = document.createElement("button");
      ind.type = "button";
      ind.className = "hl-ind";
      ind.dataset.mk = m.id;
      ind.setAttribute("aria-label", m.note ? "Notu göster" : "Kavram kartı");
      ind.textContent = m.note ? "✎" : "◆";
      last.after(ind);
    }
    return !!last;
  }
  function paintMarks(roots, slug, n) {
    roots = roots.filter(Boolean);
    if (!roots.length) return;
    roots.forEach((r) => {
      r.querySelectorAll(".hl-ind").forEach((x) => x.remove());
      r.querySelectorAll("mark.hl").forEach((x) => { x.replaceWith(...x.childNodes); });
      r.normalize();
    });
    markList(slug, n).sort((x, y) => x.t - y.t).forEach((m) => markWrap(roots, m));
  }
  function saveMark(m) {
    const marks = study.marks || (study.marks = {});
    m.u = Date.now();
    marks[m.id] = m;
    if (m.k && m.k.f && m.k.b) {
      const kc = study.kcards || (study.kcards = {});
      if (!kc[markCardId(m)]) kc[markCardId(m)] = { s: 0, d: 0, due: 0, last: 0, reps: 0, lapses: 0, ivl: 0 };
    }
    saveStudy();
  }
  function dropMark(id) {
    const m = (study.marks || {})[id];
    if (!m) return;
    if (study.kcards) delete study.kcards[markCardId(m)];
    study.marks[id] = { id, del: 1, u: Date.now() };
    saveStudy();
  }
  // Vurgunun geçtiği cümle: kart arka yüzü için.
  function markSentence(text, a, b) {
    let s = a, e = b;
    while (s > 0 && !/[.!?…\n]/.test(text[s - 1])) s--;
    while (e < text.length && !/[.!?…\n]/.test(text[e])) e++;
    return text.slice(s, Math.min(text.length, e + 1)).replace(/\s+/g, " ").trim();
  }

  // Seçim çubuğu: ekranın altında sabit (telefonun kendi kopyala menüsüyle çakışmaz).
  let hlSel = null, hlCur = null, hlBarTouch = 0;
  function hlBar() {
    let bar = document.getElementById("hl-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "hl-bar";
      bar.className = "hl-bar";
      bar.setAttribute("role", "toolbar");
      bar.setAttribute("aria-label", "Vurgu");
      bar.hidden = true;
      document.body.appendChild(bar);
      // Düğmeye basınca seçim kaybolmasın (masaüstü); telefonda seçim zaten hlSel'de saklı.
      bar.addEventListener("mousedown", (e) => { if (e.target.closest("button")) e.preventDefault(); });
      bar.addEventListener("pointerdown", () => { hlBarTouch = Date.now(); });
      bar.addEventListener("click", hlAction);
    }
    return bar;
  }
  function hlHide() {
    const bar = document.getElementById("hl-bar");
    if (bar) bar.hidden = true;
    hlSel = null; hlCur = null;
  }
  function hlShowNew() {
    const bar = hlBar();
    hlCur = null;
    bar.innerHTML = `<span class="hl-k">Seçimi</span>
      <button type="button" class="hl-sw hl-y" data-hl="y">Sarı</button>
      <button type="button" class="hl-sw hl-g" data-hl="g">Yeşil</button>
      <button type="button" class="hl-b" data-hl="note">Not ekle</button>
      <button type="button" class="hl-b" data-hl="card">Kart yap</button>
      <button type="button" class="hl-b" data-hl="word">Kelime</button>
      <button type="button" class="hl-x" data-hl="close" aria-label="Kapat">×</button>`;
    bar.hidden = false;
  }
  function hlShowMark(m) {
    const bar = hlBar();
    hlSel = null; hlCur = m;
    bar.innerHTML = `${m.note ? `<p class="hl-note-text">${esc(m.note)}</p>` : ""}
      <button type="button" class="hl-sw hl-${m.c === "g" ? "y" : "g"}" data-hl="${m.c === "g" ? "y" : "g"}">${m.c === "g" ? "Sarı yap" : "Yeşil yap"}</button>
      <button type="button" class="hl-b" data-hl="note">${m.note ? "Notu düzenle" : "Not ekle"}</button>
      <button type="button" class="hl-b" data-hl="card">${m.k ? "Kartı düzenle" : "Kart yap"}</button>
      <button type="button" class="hl-b hl-del" data-hl="del">Sil</button>
      <button type="button" class="hl-x" data-hl="close" aria-label="Kapat">×</button>`;
    bar.hidden = false;
  }
  function hlRoots() {
    return [...document.querySelectorAll(".rp .notes")];
  }
  function hlCtx() {
    const rp = document.querySelector(".rp");
    return rp ? { slug: rp.dataset.slug, n: +rp.dataset.n } : null;
  }
  function hlRepaint() {
    const ctx = hlCtx();
    if (ctx) paintMarks(hlRoots(), ctx.slug, ctx.n);
    const cnt = document.querySelector("[data-mark-count]");
    if (cnt && ctx) {
      const k = markList(ctx.slug, ctx.n).length;
      cnt.hidden = !k;
      cnt.querySelector("b").textContent = k;
    }
  }
  function hlNewMark(color) {
    const ctx = hlCtx();
    if (!hlSel || !ctx) return null;
    const m = Object.assign({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), s: ctx.slug, n: ctx.n, c: color || "y", note: "", k: null, t: Date.now() }, hlSel);
    window.getSelection().removeAllRanges();
    return m;
  }
  function hlAction(e) {
    const b = e.target.closest("[data-hl]");
    if (!b) return;
    const act = b.dataset.hl;
    if (act === "close") { window.getSelection().removeAllRanges(); return hlHide(); }
    if (act === "y" || act === "g") {
      if (hlCur) { hlCur.c = act; saveMark(hlCur); }
      else { const m = hlNewMark(act); if (m) saveMark(m); }
      hlHide(); hlRepaint(); return;
    }
    if (act === "del" && hlCur) { dropMark(hlCur.id); hlHide(); hlRepaint(); showToast("Vurgu silindi."); return; }
    if (act === "word") {
      const ctx = hlCtx();
      const term = hlCur ? hlCur.q : (hlSel && hlSel.q) || "";
      const sentence = ctx && term ? glossSentence(term) : "";
      hlHide();
      if (ctx && term) glossDialog(term, ctx.slug, ctx.n, sentence);
      return;
    }
    const m = hlCur || hlNewMark("y");
    if (!m) return hlHide();
    hlHide();
    if (act === "note") markNoteDialog(m);
    if (act === "card") markCardDialog(m);
  }
  // Modal diyaloğu dışına dokununca (ya da Esc / Android geri ile) kapat. closedby="any" destekleyen
  // tarayıcıda bunu tarayıcı yapar (Modern Web Guidance: light-dismiss-a-dialog). Desteklemeyende
  // tıklama diyalog kutusunun dışına düştüyse kapat: e.target === dlg tek başına kutunun kendi iç
  // boşluğuna dokunmayı da "dışarı" sayardı.
  function lightDismiss(dlg) {
    if ("closedBy" in HTMLDialogElement.prototype) { dlg.closedBy = "any"; return; }
    dlg.addEventListener("click", (e) => {
      if (e.target !== dlg) return;
      const r = dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close("cancel");
    });
  }
  function markDialog(html, onSave) {
    let dlg = document.getElementById("mk-dlg");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "mk-dlg";
      dlg.className = "dlg";
      dlg.setAttribute("aria-labelledby", "mk-h");
      document.body.appendChild(dlg);
      lightDismiss(dlg);
    }
    dlg.innerHTML = `<form method="dialog" class="pd mk-form">${html}
      <div class="btn-row"><button class="btn" value="ok">Kaydet</button><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button></div></form>`;
    dlg.onclose = () => { if (dlg.returnValue === "ok") { onSave(dlg.querySelector("form")); hlRepaint(); } };
    dlg.returnValue = ""; // dışarı dokunma / Esc dönüş değeri vermez: önceki "ok" kalırsa kaydetmiş sayılırdı
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
    const first = dlg.querySelector("textarea, input");
    if (first) first.focus();
  }
  function markNoteDialog(m) {
    markDialog(`<h2 id="mk-h">Not</h2>
      <blockquote class="mk-q hl-${m.c === "g" ? "g" : "y"}">${esc(m.q)}</blockquote>
      <label class="mk-f"><span>Kendi sözlerinle</span><textarea name="note" rows="4" maxlength="1000" placeholder="Örneğin: sınavda karıştırdığım yer, kısaltma, örnek">${esc(m.note || "")}</textarea></label>`,
      (f) => { m.note = f.note.value.trim(); saveMark(m); showToast(m.note ? "Not kaydedildi. Hepsi Notlarım sayfasında." : "Vurgu kaydedildi."); });
  }
  function markCardDialog(m) {
    const short = m.q.length <= 60;
    const front = m.k ? m.k.f : short ? m.q.replace(/\s+/g, " ").trim() : "";
    const back = m.k ? m.k.b : short ? (m.ctx || m.q) : m.q.replace(/\s+/g, " ").trim();
    markDialog(`<h2 id="mk-h">Kavram kartı</h2>
      <p class="muted small">Kart, bu bölümün kavram destesine eklenir ve aralıklı tekrarla sorulur.</p>
      <label class="mk-f"><span>Ön yüz: kavram ya da soru</span><input name="f" required maxlength="160" value="${esc(front)}" placeholder="Örneğin: Mudanya Mütarekesi ne zaman imzalandı?"></label>
      <label class="mk-f"><span>Arka yüz: cevap</span><textarea name="b" required rows="4" maxlength="1000">${esc(back)}</textarea></label>`,
      (f) => {
        const fv = f.f.value.trim(), bv = f.b.value.trim();
        if (!fv || !bv) return;
        m.k = { f: fv, b: bv };
        saveMark(m);
        showToast("Kart kavram destesine eklendi.", "Desteyi aç", () => { location.hash = `#/kavram?ders=${encodeURIComponent(m.s)}&bolum=${m.n}&calis=1`; });
      });
  }
  function bindMarks(query) {
    const roots = hlRoots();
    const ctx = hlCtx();
    if (!roots.length || !ctx) return;
    hlRepaint();
    if (query && query.vurgu) {
      const el = document.querySelector(`mark.hl[data-mk="${CSS.escape(query.vurgu)}"]`);
      if (el) { el.classList.add("hl-flash"); setTimeout(() => el.scrollIntoView({ block: "center" }), 60); }
    }
  }
  document.addEventListener("click", (e) => {
    const t = e.target.closest("mark.hl, .hl-ind");
    if (!t || !t.closest(".rp")) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    const m = (study.marks || {})[t.dataset.mk];
    if (m && !m.del) hlShowMark(m);
  });
  let hlTimer = 0;
  document.addEventListener("selectionchange", () => {
    clearTimeout(hlTimer);
    hlTimer = setTimeout(() => {
      const sel = window.getSelection();
      const bar = document.getElementById("hl-bar");
      if (!sel || sel.isCollapsed || !sel.rangeCount) {
        // Telefonda çubuğa dokunmak seçimi siler: o dokunuşta çubuk açık kalsın.
        if (bar && !bar.hidden && !hlCur && Date.now() - hlBarTouch > 800) { bar.hidden = true; hlSel = null; }
        return;
      }
      const r = sel.getRangeAt(0);
      const roots = hlRoots();
      const inside = (node) => roots.some((x) => x.contains(node));
      if (!roots.length || !inside(r.startContainer) || !inside(r.endContainer)) return;
      const ix = markIndex(roots);
      let a = markOffset(ix, r.startContainer, r.startOffset), b = markOffset(ix, r.endContainer, r.endOffset);
      if (a < 0 || b <= a) return;
      while (a < b && /\s/.test(ix.text[a])) a++;
      while (b > a && /\s/.test(ix.text[b - 1])) b--;
      const q = ix.text.slice(a, b);
      if (q.length < 2 || q.length > 1500) return;
      hlSel = { q, pre: ix.text.slice(Math.max(0, a - MARK_CTX), a), suf: ix.text.slice(b, b + MARK_CTX), ctx: markSentence(ix.text, a, b) };
      hlShowNew();
    }, 180);
  });
  window.addEventListener("hashchange", hlHide);

  // ---- #/course/<slug>/sozluk: kelime destesi ------------------------------------------
  // Öğrenci okurken seçtiği kelimeyi kendi anlamıyla desteye atar; tekrar Leitner kutularıyla
  // yürür. Bir kutuyu geçen kelime 3, 7, 16 ve 35 güne yayılır, bilinmeyen en alta döner.
  const GLOSS_STEPS = [0, 1, 3, 7, 16, 35]; // gün
  const GLOSS_KEY = (w) => String(w || "").trim().toLocaleLowerCase("tr").replace(/\s+/g, " ");
  function glossDeck(slug) {
    return (study.gloss && study.gloss[slug]) || [];
  }
  function glossDue(slug, now) {
    const t = now || Date.now();
    return glossDeck(slug).filter((x) => (x.due || 0) <= t);
  }
  // Ders ders deste özeti ve tek satır işaretlemesi: masa kartı ile üst çubuk menüsü buradan okur.
  function glossCourses(now) {
    return COURSES.map((c) => ({ c, due: glossDue(c.slug, now).length, total: glossDeck(c.slug).length }))
      .filter((x) => x.total);
  }
  function glossRowHtml(x, cls) {
    const name = esc(x.c.subject);
    const meta = `${x.due ? `${x.due} sırada` : "bugün yok"} · ${x.total} kelime`;
    return `<a${cls ? ` class="${cls}"` : ""} href="#/course/${x.c.slug}/sozluk"><b>${name}</b><span>${meta}</span></a>`;
  }
  function glossNext(item, rating) {
    const box = Math.max(0, Math.min(GLOSS_STEPS.length - 1, item.box || 0));
    item.seen = (item.seen || 0) + 1;
    if (rating === "again") {
      item.box = 0;
      item.lapses = (item.lapses || 0) + 1;
      item.due = Date.now();
      return item;
    }
    if (rating === "hard") item.box = Math.max(0, box - 1);
    else if (rating === "easy") item.box = Math.min(GLOSS_STEPS.length - 1, box + 2);
    else item.box = Math.min(GLOSS_STEPS.length - 1, box + 1);
    item.due = addDays(Date.now(), GLOSS_STEPS[item.box]);
    return item;
  }
  function saveGlossItem(slug, item) {
    const gloss = study.gloss || (study.gloss = {});
    const deck = gloss[slug] || (gloss[slug] = []);
    const key = GLOSS_KEY(item.w);
    const i = deck.findIndex((x) => GLOSS_KEY(x.w) === key);
    if (i >= 0) deck[i] = Object.assign(deck[i], item);
    else deck.push(item);
    saveStudy();
    return deck;
  }
  // Seçilen kelimenin geçtiği cümle: vurgu çubuğu görünürken okunur, sözlükte bağlam olarak saklanır.
  function glossSentence(term) {
    const sel = window.getSelection();
    let node = sel && sel.anchorNode;
    while (node && node.nodeType !== 1) node = node.parentNode;
    const block = node && node.closest && node.closest("p, li, blockquote, td, dd, .notes");
    const text = block ? block.textContent.replace(/\s+/g, " ") : "";
    const t = String(term || "").trim().toLowerCase();
    if (!text || !t) return "";
    const hit = (text.match(/[^.!?]+[.!?]*/g) || []).find((s) => s.toLowerCase().includes(t));
    return (hit || "").trim().slice(0, 240);
  }

  // Okurken seçilen kelime: çubuktan açılır, kelime hazır gelir, anlamı öğrenci yazar.
  function glossDialog(term, slug, n, sentence) {
    const known = glossDeck(slug).find((x) => GLOSS_KEY(x.w) === GLOSS_KEY(term));
    markDialog(`<h2 id="mk-h">Sözlüğe kelime ekle</h2>
      <p class="muted small">Kelime bu dersin destesine girer ve aralıklı tekrarla sorulur. Anlamı kendi cümlelerinle yaz.</p>
      <label class="mk-f"><span>Kelime</span><input name="w" required maxlength="80" value="${esc(term || "")}"></label>
      <label class="mk-f"><span>Anlamı</span><input name="m" maxlength="200" value="${esc(known && known.m ? known.m : "")}" placeholder="Türkçe karşılığı ya da kısa tanımı"></label>`,
      (f) => {
        const w = f.w.value.trim();
        if (!w) return;
        saveGlossItem(slug, Object.assign({}, known || {}, {
          w, m: f.m.value.trim(), src: n || (known && known.src) || 0,
          ch: n || (known && known.ch) || 0,
          ctx: String(sentence || (known && known.ctx) || "").slice(0, 240),
          box: (known && known.box) || 0, due: Date.now(),
          t: (known && known.t) || Date.now(), seen: (known && known.seen) || 0,
          lapses: (known && known.lapses) || 0,
        }));
        showToast(known ? "Kelime güncellendi." : "Kelime desteye eklendi.", "Desteyi aç", () => { location.hash = `#/course/${slug}/sozluk`; });
      });
  }
  function glossAddHtml(c) {
    return `<form class="gl-add" data-gl-add>
      <h2>Kelime ekle</h2>
      <div class="gl-add-row">
        <label class="field"><span>Kelime</span><input name="w" required maxlength="80" lang="${c.language || "tr"}" placeholder="${c.language === "en" ? "Örn. failover" : "Örn. istiare"}"></label>
        <label class="field"><span>Anlamı</span><input name="m" maxlength="200" placeholder="Kendi cümlenle"></label>
        <button class="btn" type="submit">Ekle</button>
      </div>
    </form>`;
  }
  // Sınav plânı kapsamındaki bölümün kelimeleri önce sorulur: sınav yaklaşırken deste o derse döner.
  function glossInPlan(slug, ch) {
    const plan = activePlan();
    const units = plan && plan.units[slug];
    return !!units && !!ch && units.includes(ch);
  }

  // Sıradaki kelime: sınav kapsamındakiler önce, sonra en eski tekrar; kapsam listesi de döner (sayaç için).
  function glossPick(due, slug) {
    const planned = due.filter((x) => glossInPlan(slug, x.ch));
    const cur = due.slice().sort((a, b) => (planned.includes(b) ? 1 : 0) - (planned.includes(a) ? 1 : 0)
      || (a.due || 0) - (b.due || 0) || (a.t || 0) - (b.t || 0))[0];
    return { planned, cur };
  }

  function viewGloss(c) {
    const deck = glossDeck(c.slug);
    const due = glossDue(c.slug);
    const head = `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / Sözlük</p>
      <p class="eyebrow">${esc(c.course)} · Kelime destesi</p>
      <h1>Sözlük destesi</h1>`;
    if (!deck.length) {
      return `${head}
        <p class="lead muted">Okurken seçtiğin kelimeyi bu desteye atarsın; site onu artan aralıklarla sorar. İlk kelimeni aşağıdan ekle ya da bir bölümde metni seçip çubuktan <b>Kelime</b>'ye dokun.</p>
        ${glossAddHtml(c)}
        <div class="desk-card empty-state"><h3>Deste boş</h3>
        <p class="muted">${c.language === "en" ? "İngilizce metinde anlamadığın terimi seç, Türkçe karşılığını yaz." : "Anlamını karıştırdığın terimi seç, kısa bir tanım yaz."}</p>
        <div class="btn-row"><a class="btn ghost" href="#/course/${c.slug}/chapter/1">İlk bölüme git</a></div></div>`;
    }
    const now = Date.now();
    const { planned, cur } = glossPick(due, c.slug);
    const boxes = GLOSS_STEPS.map((_, i) => deck.filter((x) => (x.box || 0) === i).length);
    const card = cur ? `<div class="sw-track sw-gl" data-r="İyi" data-l="Bilmiyorum"><section class="gl-card sw-content" data-gl-w="${esc(cur.w)}">
        <p class="gl-kicker">${due.length} kelime sırada${planned.length ? ` · ${planned.length} tanesi sınav kapsamında` : ""}</p>
        <p class="gl-front" lang="${c.language || "tr"}">${esc(cur.w)}</p>
        ${Number(cur.src) > 0 ? `<p class="muted small">${Number(cur.src)}. bölümden</p>` : ""}
        ${cur.ctx ? `<blockquote class="gl-ctx">${esc(cur.ctx)}</blockquote>` : ""}
        ${Number(cur.ch) > 0 ? `<p class="muted small"><a href="#/course/${c.slug}/chapter/${Number(cur.ch)}">Bağlamı bölümde aç</a></p>` : ""}
        <div class="gl-reveal" hidden>
          <p class="gl-back" lang="tr">${cur.m ? esc(cur.m) : '<span class="muted">Anlam yazmamışsın.</span>'}</p>
          <div class="btn-row">
            <button type="button" class="btn ghost" data-gl-rate="again">Bilmiyorum</button>
            <button type="button" class="btn ghost" data-gl-rate="hard">Zor</button>
            <button type="button" class="btn" data-gl-rate="good">İyi</button>
            <button type="button" class="btn ghost" data-gl-rate="easy">Kolay</button>
          </div>
          ${SWIPE_HINT.replace("Bilemedim", "Bilmiyorum")}
        </div>
        <div class="btn-row gl-start"><button type="button" class="btn" data-gl-show>Anlamı göster</button></div>
      </section></div>` : `<section class="desk-card"><h3>Bugünlük bitti</h3><p class="muted">Tekrarı gelmiş kelime yok. Yeni kelime ekleyebilir ya da okumaya dönebilirsin.</p></section>`;
    const rows = deck.slice().sort((a, b) => (a.box || 0) - (b.box || 0) || (a.due || 0) - (b.due || 0)).map((x) => {
      const due = Number(x.due) || 0, box = Number(x.box) || 0, src = Number(x.src) || 0, seen = Number(x.seen) || 0;
      const when = due <= now ? "şimdi" : fmtDay(dayKey(due));
      return `<li class="gl-row">
        <div><b lang="${c.language || "tr"}">${esc(x.w)}</b>${x.m ? ` <span class="muted">· ${esc(x.m)}</span>` : ""}
        <div class="muted small">Kutu ${box + 1} · ${when}${src ? ` · ${src}. bölüm` : ""}${seen ? ` · ${seen} tekrar` : " · yeni"}</div></div>
        <button type="button" class="btn ghost sm-mini" data-gl-del="${esc(x.w)}">Sil</button>
      </li>`;
    }).join("");
    return `${head}
      <p class="lead muted">${deck.length} kelime. ${due.length ? `<b>${due.length}</b> tanesi bugün sırada.` : "Bugün sırada kelime yok."} Yanlış bildiğin kelime başa döner; iyi bildiklerin 3, 7, 16 ve 35 güne yayılır.</p>
      ${card}
      ${glossAddHtml(c)}
      <h2>Tüm kelimeler</h2>
      <ul class="gl-list">${rows}</ul>
      <p class="muted small">Kutular: ${boxes.map((n, i) => `${i + 1}. kutu ${n}`).join(" · ")}</p>`;
  }
  function bindGloss(c) {
    const form = app.querySelector("[data-gl-add]");
    if (form) form.onsubmit = (e) => {
      e.preventDefault();
      const w = form.w.value.trim();
      if (!w) return;
      const known = glossDeck(c.slug).find((x) => GLOSS_KEY(x.w) === GLOSS_KEY(w));
      saveGlossItem(c.slug, Object.assign({}, known || {}, {
        w, m: form.m.value.trim(), src: (known && known.src) || 0,
        box: (known && known.box) || 0, due: Date.now(),
        t: (known && known.t) || Date.now(), seen: (known && known.seen) || 0,
        lapses: (known && known.lapses) || 0,
      }));
      route();
    };
    const card = app.querySelector(".gl-card");
    if (card) {
      const w = card.dataset.glW;
      const show = card.querySelector("[data-gl-show]");
      let unswipe = () => {};
      if (show) show.onclick = () => {
        card.querySelector(".gl-reveal").hidden = false;
        card.querySelector(".gl-start").hidden = true;
        unswipe = swipeRate(card.closest(".sw-track"), (dir) => card.querySelector(`[data-gl-rate="${dir === "right" ? "good" : "again"}"]`).click());
      };
      card.querySelectorAll("[data-gl-rate]").forEach((b) => (b.onclick = () => {
        unswipe();
        const item = glossDeck(c.slug).find((x) => GLOSS_KEY(x.w) === GLOSS_KEY(w));
        if (item) {
          glossNext(item, b.dataset.glRate);
          // Tekrar edilen kelime de günün aktivitesidir: seri ve günlük özet bunu sayar.
          const key = dayKey(Date.now()), wasActive = isActive(key);
          const day = dayRec(key);
          day.gl = (day.gl || 0) + 1;
          saveStudy();
          afterActivity(wasActive, key);
        }
        route();
      }));
    }
    app.querySelectorAll("[data-gl-del]").forEach((b) => (b.onclick = () => {
      if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Emin misin?"; return; }
      const key = GLOSS_KEY(b.dataset.glDel);
      study.gloss[c.slug] = glossDeck(c.slug).filter((x) => GLOSS_KEY(x.w) !== key);
      saveStudy();
      route();
    }));
  }

  // ---- #/notlarim: tüm vurgular ve notlar ----------------------------------------------
  function viewMarks(query) {
    const all = markList();
    const slug = bySlug[query.ders] ? query.ders : "";
    const head = `<p class="crumbs"><a href="#/calisma">Çalışma masan</a> / Notlarım</p>
      <p class="eyebrow">Kendi notların</p><h1>Notlarım</h1>`;
    if (!all.length) return `${head}<div class="desk-card empty-state"><h3>Henüz vurgun yok</h3>
      <p class="muted">Bir bölüm raporunda metni seç (telefonda kelimeye basılı tut). Ekranın altında çıkan çubuktan sarı ya da yeşil vurgula, not ekle ya da kavram kartı yap. Hepsi burada derse ve bölüme göre toplanır.</p>
      <div class="btn-row"><a class="btn" href="#/">Derslere git</a></div></div>${hooksHtml("")}`;
    const counts = {};
    all.forEach((m) => { if (bySlug[m.s]) counts[m.s] = (counts[m.s] || 0) + 1; });
    const shown = all.filter((m) => bySlug[m.s] && (!slug || m.s === slug));
    const groups = new Map();
    shown.sort((x, y) => (x.s === y.s ? x.n - y.n || x.t - y.t : COURSES.indexOf(bySlug[x.s]) - COURSES.indexOf(bySlug[y.s])))
      .forEach((m) => { const k = m.s + ":" + m.n; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); });
    let lastSlug = "";
    const body = [...groups.values()].map((list) => {
      const c = bySlug[list[0].s], n = list[0].n, ch = c.chapters[n - 1];
      const courseHead = c.slug !== lastSlug ? `<h2 class="mk-course">${esc(c.subject)}</h2>` : "";
      lastSlug = c.slug;
      return `${courseHead}<section class="mk-ch">
        <h3><a href="#/course/${c.slug}/chapter/${n}">${n}. ${esc(ch ? ch.title : "Bölüm")}</a></h3>
        <ul class="mk-list">${list.map((m) => `<li class="mk-item">
          <blockquote class="mk-q hl-${m.c === "g" ? "g" : "y"}">${esc(m.q)}</blockquote>
          ${m.note ? `<p class="mk-note">${esc(m.note)}</p>` : ""}
          ${m.k ? `<p class="mk-card"><span class="badge">Kart</span> <b>${esc(m.k.f)}</b> · ${esc(m.k.b)}</p>` : ""}
          <p class="mk-meta" data-noprint><a href="#/course/${c.slug}/chapter/${n}?vurgu=${encodeURIComponent(m.id)}">Bölümde gör</a>
            <button type="button" class="btn ghost sm-mini" data-mk-del="${esc(m.id)}">Sil</button></p>
        </li>`).join("")}</ul>
      </section>`;
    }).join("");
    const cards = shown.filter((m) => m.k).length;
    return `${head}<p class="lead muted">${all.length} vurgu${cards ? `, ${cards} tanesinden kavram kartı yapıldı` : ""}. Yazdır düğmesiyle bu sayfayı kâğıda ya da PDF'e alabilirsin; vurgular yedek koduna dahildir.</p>
      ${courseFilterHtml("notlarim", slug, counts)}
      ${body}${hooksHtml(slug)}`;
  }
  function bindMarksPage() {
    app.querySelectorAll("[data-mk-del]").forEach((b) => (b.onclick = () => {
      if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Silmek için tekrar dokun"; return; }
      dropMark(b.dataset.mkDel);
      route();
    }));
  }
  function marksDeskHtml() {
    const k = markList().length;
    return `<a class="desk-card desk-action" href="#/notlarim">
      <span class="desk-k">Notlarım</span>
      <b class="desk-n">${k}</b>
      <span>${k ? "vurgu ve not, derse göre toplu" : "bölüm raporunda metni seçerek vurgula ve not al"}</span>
      <span class="btn ghost">${k ? "Notlarıma bak" : "Nasıl yapılır?"}</span>
    </a>`;
  }

  // Okuma sesi: dersin diline göre seçilir. Türkçe derslerde Türkçe, İngilizce derste İngilizce
  // ses kullanılır. Önce cihazda kurulu (localService) ses seçilir, o internetsiz de çalışır.
  const SPEECH_TAG = { tr: "tr-TR", en: "en-US" };
  // Cihazdaki sesler asenkron yüklenir: getVoices() ilk çağrıda boş liste döner. Ses hazır olana
  // kadar beklenir, yoksa doğru dildeki ses bulunamaz ve tarayıcı varsayılan sese düşer.
  let voicesWait = null;
  function voicesReady(timeout) {
    const vs = speechSynthesis.getVoices();
    if (vs.length) return Promise.resolve(vs);
    if (voicesWait) return voicesWait;
    voicesWait = new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (speechSynthesis.removeEventListener) speechSynthesis.removeEventListener("voiceschanged", finish);
        resolve(speechSynthesis.getVoices());
      };
      if (speechSynthesis.addEventListener) speechSynthesis.addEventListener("voiceschanged", finish);
      setTimeout(finish, timeout || 1500);
    }).then((v) => { voicesWait = null; return v; });
    return voicesWait;
  }
  function pickVoice(voices, lang) {
    const code = String(lang || "tr").toLowerCase().slice(0, 2);
    const all = (voices || []).filter((v) => (v.lang || "").replace("_", "-").toLowerCase().startsWith(code));
    return all.find((v) => v.localService) || all[0] || null;
  }
  function voiceFor(lang) {
    return pickVoice(speechSynthesis.getVoices(), lang);
  }
  // Dersin dili ("tr", "en"): courses.json -> config.language, derlenirken data.js'e yazilir.
  function courseLang(slug) {
    const c = COURSES.find((x) => x.slug === slug);
    return (c && c.language) || "tr";
  }
  const speechTag = (code) => SPEECH_TAG[code] || code;
  const langName = (code) => (code === "en" ? "İngilizce" : "Türkçe");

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

  // ---- ders videoları: tıklayınca yüklenen YouTube oynatıcısı ----------------------
  // Sayfa açılırken yalnızca kapak resmi gelir; oynatıcı ancak "Oynat"a basınca yüklenir
  // (youtube-nocookie). Kaldığın yer, hız ve zaman damgalı notlar study.videos içinde, yedeğe dahil.
  const ytId = (u) => { const m = String(u || "").match(/(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/)([\w-]{11})/); return m ? m[1] : ""; };
  function ytStart(u) {
    const m = String(u || "").match(/[?&#](?:t|start)=([0-9hms]+)/);
    if (!m) return 0;
    if (/^\d+$/.test(m[1])) return +m[1];
    const p = m[1].match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/) || [];
    return (+p[1] || 0) * 3600 + (+p[2] || 0) * 60 + (+p[3] || 0);
  }
  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0");
  }
  // Dersin YouTube videoları, bölüm sırasıyla (aynı video iki bölümde geçiyorsa bir kez).
  function courseVideos(c) {
    const seen = new Set(), out = [];
    c.chapters.forEach((ch, i) => (ch.lectures || []).forEach((l) => {
      const id = ytId(l.url);
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push({ id, title: l.title || "Video", url: l.url, ch: i + 1, chTitle: ch.title, start: ytStart(l.url) });
    }));
    return out;
  }
  const vidRec = (id) => (study.videos[id] || (study.videos[id] = { t: 0, d: 0, done: false, at: 0, notes: [] }));
  const vidPeek = (id) => study.videos[id] || null;
  const vidFrac = (r) => (r && r.done ? 1 : r && r.d ? Math.min(1, r.t / r.d) : 0);
  const VID_RATES = [1, 1.25, 1.5, 1.75, 2];
  const PLAY_SVG = `<svg viewBox="0 0 68 48" aria-hidden="true"><path d="M66.5 7.7a8.5 8.5 0 0 0-6-6C55.2.3 34 .3 34 .3s-21.2 0-26.5 1.4a8.5 8.5 0 0 0-6 6C.1 13 .1 24 .1 24s0 11 1.4 16.3a8.5 8.5 0 0 0 6 6C12.8 47.7 34 47.7 34 47.7s21.2 0 26.5-1.4a8.5 8.5 0 0 0 6-6C67.9 35 67.9 24 67.9 24s0-11-1.4-16.3z" fill="currentColor"/><path d="M45 24 27 14v20z" fill="#fff"/></svg>`;

  function videoListHtml(list, current, grouped) {
    let lastCh = 0;
    return list.map((v, i) => {
      const r = vidPeek(v.id), f = vidFrac(r);
      const head = grouped && v.ch !== lastCh ? `<li class="vid-group">${v.ch}. bölüm · ${esc(v.chTitle)}</li>` : "";
      lastCh = v.ch;
      const state = r && r.done ? "izlendi" : f > 0.02 ? fmtClock(r.t) + " / " + fmtClock(r.d) : "";
      return `${head}<li><button type="button" class="vid-item${v.id === current ? " on" : ""}${r && r.done ? " done" : ""}" data-pick="${v.id}"${v.id === current ? ' aria-current="true"' : ""}>
        <span class="vid-n" aria-hidden="true">${r && r.done ? "✓" : i + 1}</span>
        <span class="vid-t">${esc(v.title)}${state ? `<small>${state}</small>` : ""}<i class="vid-prog" style="--p:${Math.round(f * 100)}%"></i></span>
      </button></li>`;
    }).join("");
  }

  function videoNotesHtml(id) {
    const r = vidPeek(id);
    const notes = (r && r.notes) || [];
    return notes.length
      ? `<ul class="vid-notes">${notes.map((n, i) => `<li><button type="button" class="vid-stamp" data-seek="${Number(n.t) || 0}" aria-label="${fmtClock(n.t)} anına git">${fmtClock(n.t)}</button><span>${txt(n.s)}</span><button type="button" class="vid-del" data-del-note="${i}" aria-label="Notu sil">×</button></li>`).join("")}</ul>`
      : `<p class="muted small">Henüz not yok. Video oynarken bir şey yazıp "Not ekle"ye bas; not o saniyeyle kaydedilir, dokununca videoda oraya gidersin.</p>`;
  }

  // Oynatıcı kutusu: önce yalnızca kapak (thumbnail + oynat düğmesi), iframe tıklamada gelir.
  function videoPlayerHtml(c, list, opts) {
    if (!list.length) return "";
    opts = opts || {};
    const cur = list.find((v) => v.id === opts.current) || list.find((v) => !(vidPeek(v.id) || {}).done) || list[0];
    const r = vidPeek(cur.id);
    const resume = opts.t != null ? opts.t : r && !r.done && r.t > 5 ? r.t : cur.start;
    const watched = list.filter((v) => (vidPeek(v.id) || {}).done).length;
    return `<section class="vid" data-vid-root data-course="${c.slug}"${opts.chapter ? ` data-chapter="${opts.chapter}"` : ""} data-current="${cur.id}" data-start="${Math.floor(resume || 0)}"${opts.page ? " data-page" : ""}>
      <div class="vid-main">
        <div class="vid-frame" data-vid-frame>${videoFacadeHtml(cur, resume)}</div>
        <div class="vid-bar">
          <p class="vid-title" data-vid-title>${esc(cur.title)}</p>
          <div class="vid-ctl">
            <div class="pill-group vid-rate" role="group" aria-label="Oynatma hızı">${VID_RATES.map((x) => `<button type="button" data-rate="${x}" aria-pressed="${x === (study.vrate || 1)}">${String(x).replace(".", ",")}×</button>`).join("")}</div>
            <a class="btn ghost sm-mini" data-vid-yt href="https://www.youtube.com/watch?v=${cur.id}" target="_blank" rel="noopener">YouTube'da aç</a>
          </div>
          <form class="vid-note-form" data-vid-note autocomplete="off">
            <label class="sr-only" for="vid-note-in">Bu ana not</label>
            <input id="vid-note-in" maxlength="200" placeholder="Bu ana not yaz…">
            <button class="btn sm-mini" type="submit">Not ekle <span data-vid-now>${fmtClock(resume)}</span></button>
          </form>
          <div data-vid-notes>${videoNotesHtml(cur.id)}</div>
        </div>
      </div>
      <div class="vid-side">
        <p class="vid-sum"><b>${watched}/${list.length}</b> video izlendi${list.length > 1 ? `<label class="chk-inline"><input type="checkbox" data-autonext${study.vauto !== false ? " checked" : ""}> sonrakine otomatik geç</label>` : ""}</p>
        <ol class="vid-list" data-vid-list>${videoListHtml(list, cur.id, opts.page)}</ol>
      </div>
    </section>`;
  }

  function videoFacadeHtml(v, t) {
    return `<button type="button" class="vid-facade" data-vid-play aria-label="${esc(v.title)} videosunu oynat${t > 5 ? ", " + fmtClock(t) + " anından devam" : ""}">
      <img src="https://i.ytimg.com/vi/${v.id}/hqdefault.jpg" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">
      <span class="vid-play">${PLAY_SVG}</span>
      <span class="vid-cap">${t > 5 ? `Kaldığın yerden devam · ${fmtClock(t)}` : "Oynat"}</span>
    </button>`;
  }

  let vp = null; // etkin oynatıcı: { root, iframe, id, t, d, state, ready, lastSave }
  function vpPost(func, args) {
    if (!vp || !vp.iframe || !vp.iframe.contentWindow) return;
    vp.iframe.contentWindow.postMessage(JSON.stringify(func === "listening" ? { event: "listening", id: 1, channel: "widget" } : { event: "command", func, args: args || [] }), "*");
  }
  function vidSave(force) {
    if (!vp || !vp.id) return;
    const now = Date.now();
    if (!force && now - (vp.lastSave || 0) < 5000) return;
    vp.lastSave = now;
    const r = vidRec(vp.id);
    if (vp.d > 0) r.d = Math.round(vp.d);
    r.t = Math.round(vp.t || 0);
    r.at = now;
    if (r.d && r.t >= r.d * 0.9 && !r.done) {
      r.done = true;
      const key = todayKey(), wasActive = isActive(key);
      dayRec(key).vid = (dayRec(key).vid || 0) + 1;
      saveStudy();
      showToast("Video tamamlandı, izlediklerine eklendi.");
      afterActivity(wasActive, key);
      refreshVidList();
      return;
    }
    if (r.d && r.t > r.d - 20) r.t = 0; // sonuna gelmiş: bir dahaki sefere baştan
    saveStudy();
  }
  function refreshVidList() {
    if (!vp || !vp.root || !document.body.contains(vp.root)) return;
    const c = bySlug[vp.root.dataset.course];
    const list = vp.list || [];
    const box = vp.root.querySelector("[data-vid-list]");
    if (box) box.innerHTML = videoListHtml(list, vp.id, vp.root.hasAttribute("data-page"));
    const sum = vp.root.querySelector(".vid-sum b");
    if (sum) sum.textContent = list.filter((v) => (vidPeek(v.id) || {}).done).length + "/" + list.length;
    if (c) paintVideoLinks(c);
  }
  function vidLoad(root, v, start) {
    const frame = root.querySelector("[data-vid-frame]");
    if (navigator.onLine === false) {
      frame.innerHTML = `<div class="vid-offline"><b>Video için internet gerekiyor.</b><span>Notların ve kaldığın yer bu cihazda duruyor; bağlanınca buradan devam edersin.</span><button type="button" class="btn ghost sm-mini" data-vid-play>Yeniden dene</button></div>`;
      return;
    }
    vidSave(true);
    const q = new URLSearchParams({ enablejsapi: "1", rel: "0", modestbranding: "1", playsinline: "1", autoplay: "1", start: String(Math.floor(start || 0)) });
    if (/^https?:/.test(location.origin)) q.set("origin", location.origin);
    frame.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${v.id}?${q}" title="${esc(v.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    const iframe = frame.querySelector("iframe");
    vp = { root, iframe, id: v.id, t: start || 0, d: (vidPeek(v.id) || {}).d || 0, state: -1, ready: false, lastSave: Date.now(), list: root._vidList };
    iframe.addEventListener("load", () => {
      // YouTube oynatıcısı "listening" mesajını alınca durumunu (süre, konum) göndermeye başlar.
      let n = 0;
      const ping = setInterval(() => { if (!vp || vp.iframe !== iframe || vp.ready || ++n > 20) return clearInterval(ping); vpPost("listening"); }, 250);
    });
  }
  window.addEventListener("message", (e) => {
    if (!vp || !vp.iframe || e.source !== vp.iframe.contentWindow) return;
    if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(String(e.origin))) return;
    let d;
    try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch (_) { return; }
    if (!d || typeof d !== "object") return;
    if (d.event === "onReady" || (d.event === "infoDelivery" && !vp.ready)) {
      vp.ready = true;
      if ((study.vrate || 1) !== 1) vpPost("setPlaybackRate", [study.vrate]);
    }
    const info = d.info || {};
    if (typeof info.currentTime === "number") vp.t = info.currentTime;
    if (typeof info.duration === "number" && info.duration > 0) vp.d = info.duration;
    const now = vp.root.querySelector("[data-vid-now]");
    if (now) now.textContent = fmtClock(vp.t);
    if (typeof info.playerState === "number") {
      const was = vp.state;
      vp.state = info.playerState;
      if (vp.state === 2 && was !== 2) vidSave(true);
      if (vp.state === 0 && was !== 0) { vp.t = vp.d || vp.t; vidSave(true); vidNext(); }
    }
    vidSave(false);
  });
  function vidNext() {
    if (!vp || study.vauto === false) return;
    const list = vp.list || [];
    const i = list.findIndex((v) => v.id === vp.id);
    const next = list.slice(i + 1).find((v) => !(vidPeek(v.id) || {}).done) || list[i + 1];
    if (next) setTimeout(() => vidPick(vp.root, next.id, true), 1200);
  }
  function vidPick(root, id, play, t) {
    const list = root._vidList || [];
    const v = list.find((x) => x.id === id);
    if (!v) return;
    root.dataset.current = id;
    const r = vidPeek(id);
    const start = t != null ? t : r && !r.done && r.t > 5 ? r.t : v.start;
    root.dataset.start = Math.floor(start || 0);
    root.querySelector("[data-vid-title]").textContent = v.title;
    root.querySelector("[data-vid-yt]").href = "https://www.youtube.com/watch?v=" + id;
    root.querySelector("[data-vid-notes]").innerHTML = videoNotesHtml(id);
    const now = root.querySelector("[data-vid-now]");
    if (now) now.textContent = fmtClock(start);
    if (play) vidLoad(root, v, start);
    else {
      vidSave(true);
      if (vp && vp.root === root) vp = null;
      root.querySelector("[data-vid-frame]").innerHTML = videoFacadeHtml(v, start);
    }
    if (vp && vp.root === root) vp.list = list;
    const box = root.querySelector("[data-vid-list]");
    if (box) box.innerHTML = videoListHtml(list, id, root.hasAttribute("data-page"));
  }
  function bindVideos(c) {
    const root = document.querySelector("[data-vid-root]");
    if (!root) return;
    const ch = +root.dataset.chapter || 0;
    const list = ch ? courseVideos(c).filter((v) => v.ch === ch) : courseVideos(c);
    root._vidList = list;
    if (parseLoc().query.oynat) vidPick(root, root.dataset.current, true, +root.dataset.start);
    root.addEventListener("click", (e) => {
      const t = e.target.closest("button, a");
      if (!t || !root.contains(t)) return;
      if (t.matches("[data-vid-play]")) { const v = list.find((x) => x.id === root.dataset.current); if (v) vidLoad(root, v, +root.dataset.start || 0); }
      else if (t.matches("[data-pick]")) { vidPick(root, t.dataset.pick, true); root.scrollIntoView({ behavior: "smooth", block: "start" }); }
      else if (t.matches("[data-rate]")) {
        study.vrate = +t.dataset.rate; saveStudy();
        root.querySelectorAll("[data-rate]").forEach((b) => b.setAttribute("aria-pressed", String(b === t)));
        if (vp && vp.root === root) vpPost("setPlaybackRate", [study.vrate]);
      }
      else if (t.matches("[data-seek]")) {
        const s = +t.dataset.seek;
        if (vp && vp.root === root && vp.id === root.dataset.current) { vpPost("seekTo", [s, true]); vpPost("playVideo"); }
        else vidPick(root, root.dataset.current, true, s);
      }
      else if (t.matches("[data-del-note]")) {
        const r = vidRec(root.dataset.current);
        r.notes.splice(+t.dataset.delNote, 1); saveStudy();
        root.querySelector("[data-vid-notes]").innerHTML = videoNotesHtml(root.dataset.current);
      }
    });
    root.addEventListener("change", (e) => {
      if (e.target.matches("[data-autonext]")) { study.vauto = e.target.checked; saveStudy(); }
    });
    const form = root.querySelector("[data-vid-note]");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = form.querySelector("input");
      const s = input.value.trim();
      if (!s) { input.focus(); return; }
      const id = root.dataset.current;
      const t = vp && vp.root === root && vp.id === id ? vp.t : +root.dataset.start || 0;
      const r = vidRec(id);
      r.notes.push({ t: Math.floor(t), s });
      r.notes.sort((a, b) => a.t - b.t);
      r.at = r.at || Date.now();
      saveStudy();
      input.value = "";
      root.querySelector("[data-vid-notes]").innerHTML = videoNotesHtml(id);
    });
    // Bölüm sayfasındaki kaynak listesi: YouTube bağlantısı sitedeki oynatıcıda açılır (Ctrl/orta tık yine YouTube'a gider).
    document.querySelectorAll(".lectures a[data-yt]").forEach((a) => {
      a.addEventListener("click", (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
        e.preventDefault();
        vidPick(root, a.dataset.yt, true);
        root.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    paintVideoLinks(c);
  }
  // Kaynak listesindeki videoların yanına izlenme durumunu yaz.
  function paintVideoLinks() {
    document.querySelectorAll(".lectures a[data-yt]").forEach((a) => {
      const r = vidPeek(a.dataset.yt);
      a.classList.toggle("watched", !!(r && r.done));
      const n = a.querySelector(".n");
      if (n && r && r.done) n.textContent = "✓";
    });
  }
  document.addEventListener("error", (e) => {
    if (e.target && e.target.matches && e.target.matches(".vid-facade img")) e.target.remove(); // çevrimdışı: kapak resmi yok
  }, true);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") vidSave(true); });
  window.addEventListener("pagehide", () => vidSave(true));

  // Çalışma masasında sözlük: her ders kendi destesiyle, bugün tekrar bekleyen kelime sayısıyla.
  function glossDeskHtml() {
    const rows = glossCourses();
    if (!rows.length) return "";
    const due = rows.reduce((n, x) => n + x.due, 0);
    const total = rows.reduce((n, x) => n + x.total, 0);
    const items = rows.map((x) => `<li>${glossRowHtml(x)}</li>`).join("");
    return `<section class="desk-card desk-gloss">
      <h3>Sözlük destesi</h3>
      <p class="muted">${due ? `${due} kelime bugün tekrar bekliyor.` : "Bugün tekrar bekleyen kelime yok."} ${rows.length} derste ${total} kelime.</p>
      <ul class="gl-desk-list">${items}</ul>
    </section>`;
  }

  // Çalışma masası: yarıda kalan son video.
  function resumeVideoHtml() {
    let best = null;
    for (const c of COURSES) for (const v of courseVideos(c)) {
      const r = vidPeek(v.id);
      if (r && !r.done && r.t > 30 && (!best || r.at > best.r.at)) best = { c, v, r };
    }
    if (!best) return "";
    const { c, v, r } = best;
    return `<a class="desk-card vid-resume" href="#/course/${c.slug}/videolar?v=${v.id}">
      <span class="vid-resume-ic">${PLAY_SVG}</span>
      <span><b>Kaldığın videoya devam et</b><small>${esc(c.subject)} · ${esc(v.title)}</small><i class="vid-prog" style="--p:${Math.round(vidFrac(r) * 100)}%"></i><small>${fmtClock(r.t)} / ${fmtClock(r.d)}</small></span>
    </a>`;
  }

  function viewVideos(c, query) {
    const list = courseVideos(c);
    if (!list.length) return viewNotFound();
    const watched = list.filter((v) => (vidPeek(v.id) || {}).done).length;
    const noteCount = list.reduce((n, v) => n + (((vidPeek(v.id) || {}).notes || []).length), 0);
    const cur = list.find((v) => v.id === query.v) ? query.v : null;
    const t = query.t != null && /^\d+$/.test(query.t) ? +query.t : null;
    return `<p class="crumbs"><a href="#/">Katalog</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / Ders videoları</p>
      <div class="quiz-head">
        <div><p class="eyebrow">Ders videoları</p><h1 style="margin:0">${esc(c.course)}</h1></div>
        <div class="muted" style="font-size:.9rem">${list.length} video · ${watched} izlendi${noteCount ? ` · ${noteCount} not` : ""}</div>
      </div>
      <p class="muted">Videolar sitede açılır ve kaldığın yeri hatırlar. Hızı ayarlayabilir, izlerken o saniyeye not düşebilirsin. Oynatıcı yalnızca dokununca yüklenir; video izlemek için internet gerekir.</p>
      ${videoPlayerHtml(c, list, { current: cur, t, page: true })}
      ${c.playlist ? `<p class="muted small">Kaynak: <a href="${esc(c.playlist)}" target="_blank" rel="noopener">YouTube oynatma listesi</a>. Videoların tüm hakları sahiplerine aittir.</p>` : ""}`;
  }

  // ---- yazdırma: bu sayfa, sınav kâğıdı (cevap anahtarıyla) ve ders notları kitapçığı ----
  const PRINT_KEY = CONFIG.storageKey + ".print";
  function printPrefs() {
    let p = {};
    try { p = JSON.parse(localStorage.getItem(PRINT_KEY)) || {}; } catch (e) { p = {}; }
    return Object.assign({ img: true, big: false, answers: "end" }, p);
  }
  const LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];

  // Soruyu yazdırmaya uygun tek biçime getirir: kök, şıklar, doğru şık(lar), çözüm.
  function printQ(q) {
    const opts = Array.isArray(q.answerOptions) ? q.answerOptions : null;
    const right = opts ? opts.map((o, j) => (o.isCorrect ? j : -1)).filter((j) => j >= 0) : [];
    const keyText = right.length ? right.map((j) => LETTERS[j]).join(", ")
      : q.type === "fill_in_the_blank" ? String(q.bestAnswer || "")
      : q.grading && q.grading.modelAnswer ? "Örnek cevap" : "";
    const why = q.solution || (right.length && opts[right[0]].rationale) || q.rationale || (q.grading && q.grading.modelAnswer) || "";
    return { q, opts, right, keyText, why };
  }
  function printQuestionHtml(x, i, mode, meta) {
    const { q, opts, right } = x;
    let body = "";
    if (opts) body = `<ol class="ps-opts">${opts.map((o, j) => `<li class="${mode === "inline" && right.includes(j) ? "ps-right" : ""}"><b>${LETTERS[j]})</b> ${optHtml(o)}</li>`).join("")}</ol>`;
    else if (q.type === "fill_in_the_blank") body = `<p class="ps-line">Cevap: ______________________________</p>`;
    else body = `<div class="ps-lines"><span></span><span></span><span></span></div>`;
    const sol = mode === "inline" && (x.keyText || x.why)
      ? `<div class="ps-sol"><b>Cevap: ${esc(x.keyText || "-")}</b>${x.why ? " · " + txt(x.why) : ""}</div>` : "";
    return `<li class="ps-q">${meta ? `<p class="ps-meta">${esc(meta)}</p>` : ""}<div class="ps-stem">${stemHtml(q)}</div>${body}${sol}</li>`;
  }
  function printSheetHtml(o) {
    const items = o.questions.map((q) => printQ(q));
    const date = new Date().toLocaleDateString("tr-TR", { year: "numeric", month: "long", day: "numeric" });
    const mc = items.filter((x) => x.opts).length;
    const maxOpts = Math.max(4, ...items.map((x) => (x.opts ? x.opts.length : 0)));
    const grid = o.answers !== "inline" && mc
      ? `<section class="ps-form"><h2>Cevap formu</h2><p class="ps-note">Cevabını yuvarlağı karalayarak işaretle. Çözdükten sonra ${o.answers === "end" ? "son sayfadaki anahtarla" : "sitede"} kontrol et.</p>
        <ol class="ps-bubbles">${items.map((x, i) => `<li><b>${i + 1}</b>${x.opts ? LETTERS.slice(0, x.opts.length || maxOpts).map((l) => `<span>${l}</span>`).join("") : "<em>yazılı</em>"}</li>`).join("")}</ol></section>` : "";
    const key = o.answers === "end"
      ? `<section class="ps-key"><h2>Cevap anahtarı</h2>
        <ol class="ps-key-grid">${items.map((x, i) => `<li><b>${i + 1}</b> ${esc(x.keyText || "-")}</li>`).join("")}</ol>
        ${items.some((x) => x.why) ? `<h3>Kısa çözümler</h3><ol class="ps-whys">${items.map((x, i) => `<li value="${i + 1}"><b>${esc(x.keyText || "-")}.</b> ${x.why ? txt(x.why) : ""}</li>`).join("")}</ol>` : ""}
      </section>` : "";
    const score = o.scoring ? `<span>Doğru: ____</span><span>Yanlış: ____</span><span>Net: ____</span>` : `<span>Doğru: ____ / ${items.length}</span>`;
    return `<article class="ps">
      <header class="ps-head">
        <p class="ps-brand">${esc(CONFIG.name)}</p>
        <h1>${esc(o.title)}</h1>
        <p class="ps-sub">${esc(o.sub || "")}${o.sub ? " · " : ""}${items.length} soru${o.minutes ? ` · ${o.minutes} dakika` : ""} · ${date}</p>
        <div class="ps-fields"><span>Ad Soyad: ______________________</span>${score}</div>
      </header>
      <ol class="ps-qs">${items.map((x, i) => printQuestionHtml(x, i, o.answers, o.metas ? o.metas[i] : "")).join("")}</ol>
      ${grid}${key}
      <p class="ps-foot">${esc(CONFIG.name)} · ${esc(location.href.split("#")[0])}</p>
    </article>`;
  }
  function printBookletHtml(c, prefs) {
    const date = new Date().toLocaleDateString("tr-TR", { year: "numeric", month: "long", day: "numeric" });
    const chapters = c.chapters.map((ch, i) => {
      const notes = (ch.notes ? md(ch.notes) : `<p class="muted">Bu bölümün notları henüz hazır değil.</p>`).replace(/⟦(\d+)⟧/g, "");
      const vids = (ch.lectures || []).map((l) => `<li>${esc(l.title)}</li>`).join("");
      return `<section class="pb-ch">
        <p class="pb-eyebrow">${i + 1}. Bölüm</p>
        <h2>${esc(ch.title)}</h2>
        <p class="pb-sum">${esc(ch.summary)}</p>
        ${ch.objectives && ch.objectives.length ? `<div class="pb-obj"><b>Öğrenme amaçları</b><ul>${ch.objectives.map((o) => `<li>${esc(o)}</li>`).join("")}</ul></div>` : ""}
        ${prefs.img && ch.image ? `<figure class="pb-fig">${imgTag(ch.image, ch.title + " infografiği", "")}</figure>` : ""}
        <div class="pb-notes">${notes}</div>
        ${vids ? `<p class="pb-src-h">Kaynaklar</p><ol class="pb-src">${vids}</ol>` : ""}
      </section>`;
    }).join("");
    return `<article class="pb">
      <section class="pb-cover">
        <div class="pb-crest">${crest()}</div>
        <p class="ps-brand">${esc(CONFIG.name)}</p>
        <h1>${esc(c.course)}</h1>
        <p class="pb-kind">Ders notları kitapçığı</p>
        ${byline(c) ? `<p class="pb-by">${esc(byline(c))}</p>` : ""}
        <p class="pb-date">${c.chapters.length} bölüm · ${date}</p>
        <p class="pb-url">${esc(location.href.split("#")[0])}</p>
      </section>
      <section class="pb-toc"><h2>İçindekiler</h2><ol>${c.chapters.map((ch) => `<li>${esc(ch.title)}</li>`).join("")}</ol></section>
      ${chapters}
      <p class="ps-foot">${HAS_NOTEBOOK ? "Notlar NotebookLM ile ders kaynaklarından üretilmiştir." : "Notlar ders kaynaklarından derlenmiştir."} Kaynakların tüm hakları sahiplerine aittir.</p>
    </article>`;
  }

  // Bulunulan sayfaya göre yazdırılabilecek şeyler.
  function printTargets() {
    const { parts, query } = parseLoc();
    const out = { sheet: null, booklet: null, cizgi: null };
    const c = parts[0] === "course" ? bySlug[parts[1]] : null;
    if (c && parts[2] === "cizgi" && cizgiUnit(c, +parts[3] || 0).u) out.cizgi = { c, n: +parts[3] || 0 };
    if (c) {
      if (parts[2] === "quiz") out.sheet = { title: c.course + " · Final", sub: "Final deneme sınavı", questions: (c.quiz || []).filter((q) => GRADED.has(q.type)) };
      else if (parts[2] === "unit-quiz" && +parts[3]) {
        const set = unitQuizMap(c.slug)[String(+parts[3])];
        if (set) out.sheet = { title: `${c.subject} · Ünite ${+parts[3]}`, sub: set.unitTitle || "Ünite quiz'i", questions: set.questions || [] };
      } else if (parts[2] === "past") {
        const exam = pastExamFor(c.slug, safeDecode(parts[3] || ""));
        if (exam) out.sheet = {
          title: `${c.subject} · ${exam.year || exam.exam_id} ${pastSessionName(exam)}${exam.group && exam.group !== "A" ? " " + exam.group + " grup" : ""}`,
          sub: "Çıkmış sınav", minutes: Math.round((exam.questions || []).length * MOCK_MIN_PER_Q), scoring: true,
          questions: (exam.questions || []).map((q, i) => pastToQuiz(q, c.slug, exam, i)),
        };
      }
      if (["chapter", undefined, "videolar"].includes(parts[2])) out.booklet = c;
    }
    if (parts[0] === "hatalar") {
      const bank = questionBank();
      const slug = bySlug[query.ders] ? query.ders : "";
      const ids = openMistakes().filter(([id]) => bank.has(id) && (!slug || courseOfId(id) === slug)).map(([id]) => id);
      if (ids.length) out.sheet = {
        title: "Hatalarım" + (slug ? " · " + bySlug[slug].subject : ""), sub: "Yanlış çözdüğün sorular",
        questions: ids.map((id) => bank.get(id).q), metas: ids.map((id) => { const x = bank.get(id); return bySlug[x.slug].subject + " · " + x.label; }),
      };
    }
    if (out.sheet && !out.sheet.questions.length) out.sheet = null;
    return out;
  }

  function printDialogHtml(t, p) {
    const what = [["page", "Bu sayfa", "Ekranda gördüğün içerik, menüler olmadan."]];
    if (t.sheet) what.push(["sheet", `Sınav kâğıdı (${t.sheet.questions.length} soru)`, "Tüm sorular alt alta, cevap formu ile."]);
    if (t.booklet) what.push(["booklet", "Ders notları kitapçığı", `${t.booklet.chapters.length} bölümün notları, kapak ve içindekilerle.`]);
    if (t.cizgi) what.push(["cizgi", "Tek sayfa özet", "Hafıza yolu haritası, durak durak kancalar, sınav tuzakları ve kitap sayfaları; tek A4."]);
    const def = t.sheet ? "sheet" : t.cizgi ? "cizgi" : "page";
    return `<form method="dialog" class="pd" id="print-form">
      <h2 id="pd-h">Yazdır</h2>
      <fieldset><legend>Ne yazdırılsın?</legend>
        ${what.map(([v, l, d]) => `<label class="pd-opt"><input type="radio" name="what" value="${v}"${v === def ? " checked" : ""}><span><b>${l}</b><small>${d}</small></span></label>`).join("")}
      </fieldset>
      ${t.sheet ? `<fieldset data-for="sheet"><legend>Cevaplar</legend>
        <div class="pill-group">${[["none", "Cevapsız"], ["end", "Sonda anahtar"], ["inline", "Soru altında"]].map(([v, l]) => `<label><input type="radio" name="answers" value="${v}"${p.answers === v ? " checked" : ""}><span>${l}</span></label>`).join("")}</div>
      </fieldset>` : ""}
      <fieldset><legend>Seçenekler</legend>
        <label class="chk-inline"><input type="checkbox" name="img"${p.img ? " checked" : ""}><span>Görselleri dahil et<small class="muted">Kapatırsan mürekkep ve kâğıt tasarrufu olur.</small></span></label>
        <label class="chk-inline"><input type="checkbox" name="big"${p.big ? " checked" : ""}><span>Büyük yazı</span></label>
      </fieldset>
      <p class="muted small">PDF olarak kaydetmek için yazıcı listesinden "PDF olarak kaydet"i seç.</p>
      <div class="btn-row"><button class="btn" value="ok">Yazdır</button><button class="btn ghost" value="cancel" formnovalidate>Vazgeç</button></div>
    </form>`;
  }

  function openPrintDialog() {
    cleanupPrint();
    const t = printTargets(), p = printPrefs();
    let dlg = document.getElementById("print-dlg");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "print-dlg";
      dlg.className = "dlg";
      dlg.setAttribute("aria-labelledby", "pd-h");
      document.body.appendChild(dlg);
      lightDismiss(dlg);
    }
    dlg.innerHTML = printDialogHtml(t, p);
    const form = dlg.querySelector("form");
    const sync = () => {
      const what = form.what.value;
      form.querySelectorAll("[data-for]").forEach((f) => (f.hidden = f.dataset.for !== what));
    };
    form.addEventListener("change", sync);
    sync();
    dlg.onclose = () => {
      if (dlg.returnValue !== "ok") return;
      const prefs = { img: form.img.checked, big: form.big.checked, answers: form.answers ? form.answers.value : p.answers };
      try { localStorage.setItem(PRINT_KEY, JSON.stringify(prefs)); } catch (e) { /* yok */ }
      runPrint(form.what.value, t, prefs);
    };
    dlg.returnValue = ""; // dışarı dokunma / Esc dönüş değeri vermez: önceki "ok" kalırsa kaydetmiş sayılırdı
    if (typeof dlg.showModal === "function") dlg.showModal(); else runPrint("page", t, p);
  }

  let printPrep = null;
  function preparePrint(kind, t, prefs) {
    if (printPrep) return;
    const body = document.body;
    printPrep = { opened: [], kind };
    body.classList.toggle("print-noimg", !prefs.img);
    body.classList.toggle("print-big", !!prefs.big);
    if (kind === "sheet" || kind === "booklet" || kind === "cizgi") {
      let root = document.getElementById("print-root");
      if (!root) { root = document.createElement("div"); root.id = "print-root"; body.appendChild(root); }
      root.innerHTML = kind === "sheet" ? printSheetHtml(Object.assign({ answers: prefs.answers }, t.sheet)) : kind === "cizgi" ? printCizgiHtml(t.cizgi, prefs) : printBookletHtml(t.booklet, prefs);
      if (kind === "booklet") root.querySelectorAll(".pb-ch").forEach((sec, i) => paintMarks([sec.querySelector(".pb-notes")], t.booklet.slug, i + 1));
      body.classList.add("print-doc");
      typeset(root);
    } else {
      // Bu sayfa: kapalı açılır kutular, "Devamını yükle" sayfaları ve tembel görseller de kâğıda girsin.
      app.querySelectorAll("details:not([open])").forEach((d) => { d.open = true; printPrep.opened.push(d); });
      if (prefs.img) app.querySelectorAll("[data-more-pages]").forEach((b) => b.click());
      const h1 = app.querySelector("h1");
      const head = document.createElement("div");
      head.className = "print-head";
      head.innerHTML = `<b>${esc(CONFIG.name)}</b><span>${esc(h1 ? h1.textContent.trim() : "")}</span><span>${esc(new Date().toLocaleDateString("tr-TR"))} · ${esc(location.href)}</span>`;
      app.prepend(head);
      printPrep.head = head;
    }
    document.querySelectorAll(kind === "page" ? "#app img" : "#print-root img").forEach((img) => { img.loading = "eager"; });
  }
  function cleanupPrint() {
    if (!printPrep) return;
    printPrep.opened.forEach((d) => { d.open = false; });
    if (printPrep.head) printPrep.head.remove();
    document.body.classList.remove("print-doc", "print-noimg", "print-big");
    const root = document.getElementById("print-root");
    if (root) root.innerHTML = "";
    printPrep = null;
  }
  async function runPrint(kind, t, prefs) {
    preparePrint(kind, t, prefs);
    const scope = kind === "page" ? app : document.getElementById("print-root");
    const imgs = prefs.img ? [...scope.querySelectorAll("img")].filter((i) => !i.complete) : [];
    if (imgs.length) {
      showToast("Görseller hazırlanıyor…");
      await Promise.race([
        Promise.all(imgs.map((i) => new Promise((r) => { i.addEventListener("load", r, { once: true }); i.addEventListener("error", r, { once: true }); }))),
        new Promise((r) => setTimeout(r, 6000)),
      ]);
    }
    window.print(); // temizlik afterprint'te; göndermeyen mobil tarayıcılarda bir sonraki sayfa geçişinde
  }
  // Tarayıcının kendi menüsünden (Ctrl+P) yazdırınca da sayfa düzgün çıksın.
  window.addEventListener("beforeprint", () => preparePrint("page", {}, printPrefs()));
  window.addEventListener("afterprint", () => setTimeout(cleanupPrint, 100));

  // ---- paylaşım: sistem paylaşım menüsü, yoksa bağlantıyı kopyala ----
  async function shareCurrent() {
    let url = location.href;
    // Video sayfasında paylaşılan bağlantı o videonun o saniyesine açılır.
    if (vp && vp.root && document.body.contains(vp.root) && vp.root.hasAttribute("data-page")) {
      url = location.href.split("#")[0] + `#/course/${vp.root.dataset.course}/videolar?v=${vp.id}&t=${Math.floor(vp.t || 0)}`;
    }
    const h1 = app.querySelector("h1");
    const title = (h1 ? h1.textContent.trim() + " · " : "") + CONFIG.name;
    const data = { title, text: title, url };
    if (navigator.share) {
      try { await navigator.share(data); return; } catch (e) { if (e && e.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); showToast("Bağlantı kopyalandı."); }
    catch (e) { window.prompt("Bağlantıyı kopyala:", url); }
  }

  function pageToolsHtml() {
    return `<div class="page-tools" data-noprint>
      <button type="button" class="tool-btn" data-print aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" d="M7 9V3h10v6M7 17H4.5A1.5 1.5 0 0 1 3 15.5v-5A1.5 1.5 0 0 1 4.5 9h15a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H17M7 14h10v7H7z"/></svg><span>Yazdır</span></button>
      <button type="button" class="tool-btn" data-share><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v7.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V12"/></svg><span>Paylaş</span></button>
    </div>`;
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-print], [data-share]");
    if (!b) return;
    if (b.hasAttribute("data-print")) openPrintDialog(); else shareCurrent();
  });

  // Sayfa değişince paylaşım önizlemesi için başlık/açıklama etiketlerini güncelle.
  function updateMeta(parts) {
    const h1 = app.querySelector("h1");
    const lead = app.querySelector(".lead, .quiz-head + p.muted, h1 + p");
    const title = (h1 && parts.length ? h1.textContent.trim() + " · " : "") + CONFIG.name;
    const desc = (lead && lead.textContent.trim().replace(/\s+/g, " ").slice(0, 200)) || (document.querySelector('meta[name="description"]') || {}).content || "";
    const set = (sel, v) => { const m = document.querySelector(sel); if (m && v) m.setAttribute("content", v); };
    set('meta[property="og:title"]', title);
    set('meta[name="twitter:title"]', title);
    set('meta[property="og:description"]', desc);
    set('meta[name="twitter:description"]', desc);
    set('meta[property="og:url"]', location.href);
  }

  // ---- kelime oyunları: çapraz bulmaca, harflerden kavram, kelime avı -------------
  // İçerik interactive.js'teki bölüm kavramlarından (terim + tanım) tarayıcıda üretilir; ağ
  // gerekmez. Sonuçlar study.games içinde tutulur (yedeğe dahil), yarım kalan bulmaca ayrıca
  // GAME_CUR_KEY altında bu cihazda saklanır.
  const GAME_KINDS = {
    bulmaca: { name: "Çapraz bulmaca", desc: "Tanımlardan kavramı bul, kareleri doldur." },
    kelime: { name: "Harflerden kavram", desc: "Karışık harflerden tanımı verilen kavramı türet." },
    av: { name: "Kelime avı", desc: "Harf tablosuna gizlenmiş kavramları bul." },
  };
  const GAME_CUR_KEY = CONFIG.storageKey + ".gamecur";
  const TR_UP = (s) => String(s).toLocaleUpperCase("tr");
  const TR_LETTER = /^[A-ZÇĞİÖŞÜ]+$/;
  const KEY_ROWS = ["ERTYUIOPĞÜ", "ASDFGHJKLŞİ", "ZCVBNMÖÇ"];

  // Kavram adını oyun cevabına çevirir: parantez içi atılır, şapkalar düşer, Türkçe büyük harf.
  // Ad maxLen harften uzunsa ya da rakam içeriyorsa ("31 Mart Vakası") en uzun kelimesi sorulur,
  // geri kalanı ipucunda görünür: "31 Mart ……".
  const clean = (w) => TR_UP(w.replace(/[âÂ]/g, "a").replace(/[îÎ]/g, "i").replace(/[ûÛ]/g, "u")).replace(/[’'‘`ʿʾ.\-–]/g, "");
  function gameAnswer(term, maxLen) {
    const label = String(term || "").replace(/\s*\([^)]*\)\s*/g, " ").trim();
    if (!label || label.includes("/")) return null;
    const raw = label.split(/\s+/);
    const words = raw.map(clean);
    const okWord = (w) => TR_LETTER.test(w);
    if (words.every(okWord) && words.join("").length <= maxLen) return { ans: words.join(""), lens: words.map((w) => w.length), label, blank: "" };
    let k = -1;
    words.forEach((w, i) => { if (okWord(w) && w.length >= 4 && w.length <= maxLen && (k < 0 || w.length > words[k].length)) k = i; });
    if (k < 0 || raw.length < 2) return null;
    return { ans: words[k], lens: [words[k].length], label, blank: raw.map((w, i) => (i === k ? "……" : w)).join(" "), hit: raw[k] };
  }
  // Tanımda kavramın kendisi geçiyorsa "…" ile gizle (cevabı ele vermesin).
  function gameClue(def, term) {
    const keys = fold(String(term).replace(/\([^)]*\)/g, " ")).split(" ").filter((w) => w.length >= 3);
    return String(def || "").replace(/[^\s,.;:()"“”!?]+/g, (w) => {
      const f = fold(w), first = f.split(" ")[0];
      return keys.some((k) => first === k || (k.length >= 4 && first.startsWith(k))) ? "…" : w;
    });
  }
  function gamePool(c, unit, maxLen) {
    maxLen = maxLen || 13;
    const d = INTERACTIVE()[c.slug] || {};
    const chs = d.chapters || {};
    const raw = [];
    const add = (list, u) => (list || []).forEach((x) => { if (x && x.term && x.def) raw.push({ term: x.term, def: x.def, unit: u }); });
    if (unit) add((chs[unit] || {}).concepts, unit);
    else { Object.keys(chs).sort((a, b) => a - b).forEach((k) => add(chs[k].concepts, +k)); add(d.concepts, 0); }
    const seen = new Set(), out = [];
    for (const r of raw) {
      const a = gameAnswer(r.term, maxLen);
      if (!a || a.ans.length < 3 || seen.has(a.ans)) continue;
      seen.add(a.ans);
      const clue = gameClue(r.def, r.term);
      out.push(Object.assign({}, r, a, { clue: a.blank ? `«${a.blank}» ${clue}` : clue }));
    }
    return out;
  }
  const gameUnits = (c) => Object.keys((INTERACTIVE()[c.slug] || {}).chapters || {}).map(Number).filter((u) => u >= 1).sort((a, b) => a - b);
  const gameUnitTitle = (c, u) => (u ? (((INTERACTIVE()[c.slug] || {}).chapters || {})[u] || {}).title || (c.chapters[u - 1] || {}).title || `Ünite ${u}` : "Tüm üniteler (karışık)");
  const gameKey = (c, u, kind) => `${c.slug}:${u}:${kind}`;

  // Tohumlu rastgele sayı: aynı tohum aynı bulmacayı verir.
  function seededRandom(str) {
    let a = 2166136261;
    for (let i = 0; i < str.length; i++) a = Math.imul(a ^ str.charCodeAt(i), 16777619);
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rShuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const lensLabel = (it) => `(${it.lens.join(", ")})`;
  const starsHtml = (n) => `<span class="g-stars" aria-label="${n} yıldız">${"★".repeat(n)}<i>${"★".repeat(3 - n)}</i></span>`;

  function gameRecord(key) { return (study.games || {})[key] || null; }
  function gameFinish(key, stars, score) {
    study.games = study.games || {};
    const r = study.games[key] || { n: 0, stars: 0, best: 0 };
    r.n = (r.n || 0) + 1;
    r.stars = Math.max(r.stars || 0, stars);
    r.best = Math.max(r.best || 0, score);
    r.t = Date.now();
    study.games[key] = r;
    const d = dayRec(todayKey());
    d.game = (d.game || 0) + 1;
    saveStudy();
    paintStudyBadges();
  }
  function gameCur(key) {
    try { return (JSON.parse(localStorage.getItem(GAME_CUR_KEY)) || {})[key] || null; } catch (e) { return null; }
  }
  function gameCurSet(key, val) {
    try {
      const all = JSON.parse(localStorage.getItem(GAME_CUR_KEY)) || {};
      if (val) all[key] = val; else delete all[key];
      localStorage.setItem(GAME_CUR_KEY, JSON.stringify(all));
    } catch (e) { /* özel mod */ }
  }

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
  // ---- oyun merkezi ----
  function viewGames(query) {
    const list = COURSES.filter((c) => gameUnits(c).length);
    if (!list.length) return `<p class="eyebrow">Kelime oyunları</p><h1>Oyunlar</h1><p class="muted">Bu derslerde henüz oyun üretilecek kavram yok.</p>`;
    const open = query.ders && bySlug[query.ders] ? query.ders : "";
    const last = Object.entries(study.games || {}).sort((a, b) => (b[1].t || 0) - (a[1].t || 0))[0];
    const lastSlug = last ? last[0].split(":")[0] : "";
    const chip = (c, u, kind) => {
      const r = gameRecord(gameKey(c, u, kind));
      return `<a class="btn ghost g-chip" href="#/oyunlar/${c.slug}/${u}/${kind}">${GAME_KINDS[kind].name}${r ? starsHtml(r.stars || 0) : ""}</a>`;
    };
    const row = (c, u) => {
      const n = gamePool(c, u).length;
      return `<li class="past-row g-row">
        <div><strong>${u ? `Ünite ${u}` : "Karışık"}</strong> · ${esc(gameUnitTitle(c, u))}<div class="muted" style="font-size:.82rem">${n} kavram</div></div>
        <div class="btn-row" style="margin:0">${Object.keys(GAME_KINDS).map((k) => chip(c, u, k)).join("")}</div>
      </li>`;
    };
    const sections = list.map((c, i) => {
      const units = gameUnits(c).filter((u) => gamePool(c, u).length >= 3);
      const isOpen = open ? open === c.slug : (lastSlug ? lastSlug === c.slug : i === 0);
      const done = Object.keys(study.games || {}).filter((k) => k.startsWith(c.slug + ":")).length;
      return `<details class="g-course"${isOpen ? " open" : ""}><summary><span>${esc(c.subject)}</span><span class="muted small">${units.length} ünite${done ? ` · ${done} oyun bitti` : ""}</span></summary>
        <ul class="past-list">${units.map((u) => row(c, u)).join("")}${row(c, 0)}</ul></details>`;
    }).join("");
    return `<p class="eyebrow">Kelime oyunları</p><h1>Bulmaca ve kelime oyunları</h1>
      <p class="lead muted">Her ünitenin kavramları ve tanımlarıyla üretilen üç oyun: çapraz bulmaca, karışık harflerden kavram türetme ve kelime avı. İnternetsiz çalışır; bitirdiğin oyunlar yıldızlarıyla burada görünür, seriye sayılır ve yedeğe dahildir.</p>
      <div class="g-kinds">${Object.values(GAME_KINDS).map((k) => `<div><b>${k.name}</b><span class="muted small">${k.desc}</span></div>`).join("")}</div>
      ${sections}
      ${harfCourse() ? `<p class="muted" style="margin-top:1rem">Osmanlıca harfleri tanıma, kelime okuma ve iz sürme için <a href="#/harfler">harf atölyesi</a>.</p>` : ""}`;
  }

  // Kavram kartı ekleri: ders notlarından örnek kullanım ve kavramın geçtiği sınav sorusu.
  // Çıkmış vize arşivinden (past_exams.js) eşleşen soru öncelikli; yoksa final quiz bankası.
  // Kavramın bütün kelimeleri aranır; kısa olanlar ("a Ünlüsü") tam eşleşmeli, bağlaçlar atlanır.
  const conceptKeys = (it) => fold(it.label).split(" ").filter((w) => w && !["ve", "ile", "veya"].includes(w));
  const hasKeys = (text, keys) => {
    const toks = fold(text).split(" ");
    return keys.every((k) => toks.some((t) => t === k || (k.length >= 4 && t.startsWith(k))));
  };
  const noteSentences = {};
  function chapterSentences(c, n) {
    const id = c.slug + ":" + n;
    if (noteSentences[id]) return noteSentences[id];
    const ch = c.chapters[n - 1] || {};
    // PDF satır kırılımlarını birleştir; madde işaretli satırlar kendi başına cümle sayılır, başlıklar atılır.
    const blocks = [];
    let para = [];
    const flush = () => { if (para.length) blocks.push(para.join(" ")); para = []; };
    for (const line of String(ch.notes || "").replace(/­\n?/g, "").replace(/⟦k⟧/g, "").split("\n")) {
      const l = line.trim();
      if (!l || /^#/.test(l) || /^\*[^*].*\*$/.test(l)) { flush(); continue; }
      if (/^([-*•]|\d+[.)])\s+/.test(l)) { flush(); blocks.push(l.replace(/^([-*•]|\d+[.)])\s+/, "")); continue; }
      para.push(l);
    }
    flush();
    // Notlarda geçmeyen kavramlar için bölüm panelindeki metinler (öne çıkanlar, zaman çizelgesi, karşılaştırma).
    const panel = (((INTERACTIVE()[c.slug] || {}).chapters) || {})[n] || {};
    const walk = (v) => {
      if (typeof v === "string") { if (v.length >= 30) blocks.push(v); return; }
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (v && typeof v === "object") {
        const head = v.name || v.t || v.label || v.title;
        const body = v.desc || v.d || v.def;
        if (typeof head === "string" && typeof body === "string") { blocks.push(`${head}: ${body}`); return; }
        Object.values(v).forEach(walk);
      }
    };
    for (const [k, v] of Object.entries(panel)) if (!["concepts", "quiz", "labels", "title"].includes(k)) walk(v);
    const tidy = (x) => x.replace(/\*\*|__|`/g, "").replace(/\[\d+(?:[,\-–]\s*\d+)*\]/g, "").replace(/\s+/g, " ").trim();
    return (noteSentences[id] = blocks.flatMap((b) => tidy(b).split(/(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ"“(])/)).map((x) => x.trim()).filter((x) => x.length >= 30 && x.length <= 300));
  }
  const conceptMemo = new Map();
  function conceptExtras(c, it) {
    const id = c.slug + ":" + it.unit + ":" + it.label;
    if (conceptMemo.has(id)) return conceptMemo.get(id);
    const keys = conceptKeys(it);
    const out = { example: "", q: null };
    if (keys.length) {
      const defF = fold(it.def);
      const units = it.unit ? [it.unit] : c.chapters.map((_, i) => i + 1);
      const cand = [];
      for (const n of units) for (const sen of chapterSentences(c, n)) {
        if (!hasKeys(sen, keys) || fold(sen) === defF) continue;
        cand.push({ sen, score: (/[>:]|örne|mesela|gibi/i.test(sen) ? 3 : 0) - Math.abs(sen.length - 150) / 60 });
      }
      cand.sort((a, b) => b.score - a.score);
      if (cand[0]) out.example = cand[0].sen;
      // Sınav sorusu: kavram doğru cevapta geçiyorsa daha iyi; aynı ünite tercih edilir.
      let best = null;
      const consider = (q, stem, opts, label) => {
        const right = opts.filter((o) => o.isCorrect).map((o) => o.text || "").join(" ");
        if (!right) return;
        const inRight = hasKeys(right, keys), inStem = hasKeys(stem, keys);
        if (!inRight && !inStem) return;
        const sameUnit = it.unit && (q.unit === it.unit || (q.chapters || []).includes(it.unit));
        const score = (inRight ? 4 : 0) + (inStem ? 2 : 0) + (sameUnit ? 3 : 0) - stem.length / 400;
        if (!best || score > best.score) best = { score, stem, opts, label };
      };
      for (const ex of PAST()[c.slug] || []) (ex.questions || []).forEach((q) => {
        if (q.stem && Array.isArray(q.options)) consider(q, q.stem, q.options, `${ex.year || ex.exam_id} ${termName(ex.term)} vizesi${ex.group && ex.group !== "A" ? ` (${ex.group} grubu)` : ""}, ${q.n}. soru`);
      });
      const lettered = (opts) => opts.map((o, j) => Object.assign({ key: "ABCDE"[j] }, o));
      if (!best) for (const [u, uq] of Object.entries(unitQuizMap(c.slug))) (uq.questions || []).forEach((q, i) => {
        if (q.question && Array.isArray(q.answerOptions)) consider({ unit: +u }, q.question, lettered(q.answerOptions), `Ünite ${u} quiz'i, ${i + 1}. soru (çıkmış vizelerden)`);
      });
      if (!best) (c.quiz || []).forEach((q, i) => {
        if (q.question && Array.isArray(q.answerOptions)) consider(q, q.question, lettered(q.answerOptions), `Final deneme sorusu, ${i + 1}. soru`);
      });
      if (!best) for (const [u, ch] of Object.entries(((INTERACTIVE()[c.slug] || {}).chapters) || {})) (ch.quiz || []).forEach((q, i) => {
        if (q.q && Array.isArray(q.options)) consider({ unit: +u }, q.q, lettered(q.options.map((t, j) => ({ text: t, isCorrect: j === q.answer }))), `${u}. bölüm pekiştirme testi, ${i + 1}. soru`);
      });
      out.q = best;
    }
    conceptMemo.set(id, out);
    return out;
  }
  function conceptExtrasHtml(c, it) {
    const x = conceptExtras(c, it);
    const parts = [];
    if (x.example) parts.push(`<p class="g-ex"><span class="g-k">Örnek kullanım</span>${txt(x.example)}</p>`);
    if (x.q) {
      const right = x.q.opts.find((o) => o.isCorrect);
      parts.push(`<div class="g-q"><span class="g-k">Sınavda · ${esc(x.q.label)}</span><p>${txt(x.q.stem)}</p>
        <ol class="g-opts">${x.q.opts.map((o) => `<li class="${o.isCorrect ? "ok" : ""}"><b>${esc(o.key || "")})</b> ${txt(o.text || "")}</li>`).join("")}</ol>
        <p class="g-ans">Cevap: <b>${esc(right.key || "")}) ${txt(right.text || "")}</b></p></div>`);
    }
    return parts.join("");
  }
  // Oyun sonu özeti: tanım her zaman görünür, örnek ve sınav sorusu açılır kutuda.
  function conceptRecapLi(c, it, cls) {
    const more = conceptExtrasHtml(c, it);
    return `<li${cls ? ` class="${cls}"` : ""}><b>${esc(it.label)}</b>: ${txt(it.def)}${more ? `<details class="g-more"><summary>Örnek ve sınav sorusu</summary>${more}</details>` : ""}</li>`;
  }
  const conceptCardHtml = (c, it) => `<b>${esc(it.label)}</b>: ${txt(it.def)}${conceptExtrasHtml(c, it)}`;

  function gameStripHtml(c, n) {
    if (gamePool(c, n).length < 3) return "";
    return `<div class="g-strip" data-noprint><span>Bu ünitenin kavramlarıyla oyna:</span>${Object.keys(GAME_KINDS).map((k) => `<a class="btn ghost sm-mini" href="#/oyunlar/${c.slug}/${n}/${k}">${GAME_KINDS[k].name}</a>`).join("")}<a class="btn ghost sm-mini" href="#/silinen?ders=${c.slug}&unite=${n}">Silinen Sayfa</a><a class="btn ghost sm-mini" href="#/anlat?ders=${c.slug}&unite=${n}">Nuri Hoca'ya Anlat</a>${c.kokler && c.kokler.kaliplar.some((k) => k.bolum === n) ? `<a class="btn ghost sm-mini" href="#/kok">Kök Ailesi</a>` : ""}</div>`;
  }

  function gameShell(c, u, kind, body) {
    const others = Object.keys(GAME_KINDS).filter((k) => k !== kind).map((k) => `<a href="#/oyunlar/${c.slug}/${u}/${k}">${GAME_KINDS[k].name}</a>`).join(" · ");
    return `<p class="crumbs"><a href="#/oyunlar?ders=${c.slug}">Oyunlar</a> / <a href="#/course/${c.slug}">${esc(c.subject)}</a> / ${u ? `Ünite ${u}` : "Karışık"}</p>
      <p class="eyebrow">${GAME_KINDS[kind].name} · ${u ? `Ünite ${u}` : "Tüm üniteler"}</p>
      <h1 class="g-title">${esc(gameUnitTitle(c, u))}</h1>
      <div id="game" class="game game-${kind}">${body}</div>
      <p class="muted small g-other" data-noprint>Aynı kavramlarla: ${others}${u ? ` · <a href="#/course/${c.slug}/chapter/${u}">Konu anlatımı</a>` : ""}</p>`;
  }

  function viewGame(c, u, kind) {
    if (!GAME_KINDS[kind]) return viewNotFound();
    if (gamePool(c, u).length < 3) return gameShell(c, u, kind, `<p class="muted">Bu ünitede oyun için yeterli kavram yok.</p>`);
    return gameShell(c, u, kind, `<p class="muted">Hazırlanıyor…</p>`);
  }
  function bindGame(c, u, kind) {
    const root = document.getElementById("game");
    if (!root || gamePool(c, u).length < 3) return;
    if (kind === "bulmaca") crosswordGame(root, c, u);
    else if (kind === "kelime") anagramGame(root, c, u);
    else if (kind === "av") wordSearchGame(root, c, u);
  }

  // Fiziksel klavye: o an açık oyuna harf/silme/enter iletir.
  let gameKeyHandler = null;
  document.addEventListener("keydown", (e) => {
    if (!gameKeyHandler || !document.body.contains(gameKeyHandler.root)) { gameKeyHandler = null; return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    let k = e.key;
    if (k === "Backspace" || k === "Delete") k = "⌫";
    else if (k === "Enter") k = "↵";
    else if (k.startsWith("Arrow")) { /* yön tuşu olduğu gibi */ }
    else if (k.length === 1) { k = TR_UP(k); if (!TR_LETTER.test(k)) return; }
    else return;
    if (gameKeyHandler.fn(k) !== false) e.preventDefault();
  });
  function keyboardHtml() {
    return `<div class="g-kbd" role="group" aria-label="Harf klavyesi">${KEY_ROWS.map((r, i) => `<div>${[...r].map((ch) => `<button type="button" data-k="${ch}">${ch}</button>`).join("")}${i === 2 ? `<button type="button" data-k="⌫" class="wide" aria-label="Sil">⌫</button>` : ""}</div>`).join("")}</div>`;
  }
  function gameWinHtml(stars, lines, again) {
    return `<section class="result pass g-win" role="status">
      <p class="eyebrow">Tamamlandı</p>
      <h2>${["Bitti", "İyi iş", "Çok iyi", "Kusursuz"][stars]} ${starsHtml(stars)}</h2>
      ${lines}
      <div class="btn-row"><button type="button" class="btn ghost on-dark" data-g-again>${again}</button><a class="btn ghost on-dark" href="#/oyunlar">Diğer oyunlar</a></div>
    </section>`;
  }
  const fmtTime = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)} dk ${String(s % 60).padStart(2, "0")} sn`; };

  // ---- çapraz bulmaca ----
  // Açgözlü yerleştirme: uzun kelimeden başla, her kelimeyi en çok kesişen geçerli yere koy;
  // birkaç farklı sırayla dene, en çok kelimeyi en küçük alana sığdıranı al.
  function buildCrossword(items, rnd, maxN) {
    items = items.filter((it) => it.ans.length <= maxN);
    if (!items.length) return null;
    let best = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const order = rShuffle(items.slice(), rnd).sort((a, b) => b.ans.length - a.ans.length);
      if (attempt) for (let s = 0; s < 2; s++) { const i = Math.floor(rnd() * order.length), j = Math.floor(rnd() * order.length); [order[i], order[j]] = [order[j], order[i]]; }
      const cells = new Map(); // "x,y" -> { ch, h, v }
      const placed = [];
      let minX = 0, maxX = 0, minY = 0, maxY = 0;
      const at = (x, y) => cells.get(x + "," + y);
      const fits = (w, x, y, dir) => {
        const dx = dir === "h" ? 1 : 0, dy = 1 - dx;
        if (at(x - dx, y - dy) || at(x + dx * w.length, y + dy * w.length)) return -1;
        let cross = 0;
        for (let i = 0; i < w.length; i++) {
          const cx = x + dx * i, cy = y + dy * i, cell = at(cx, cy);
          if (cell) {
            if (cell.ch !== w[i] || cell[dir]) return -1;
            cross++;
          } else if (at(cx + dy, cy + dx) || at(cx - dy, cy - dx)) return -1;
        }
        const nx0 = Math.min(minX, x), ny0 = Math.min(minY, y);
        const nx1 = Math.max(maxX, x + dx * (w.length - 1)), ny1 = Math.max(maxY, y + dy * (w.length - 1));
        if (nx1 - nx0 + 1 > maxN || ny1 - ny0 + 1 > maxN) return -1;
        return cross;
      };
      const put = (it, x, y, dir) => {
        const dx = dir === "h" ? 1 : 0, dy = 1 - dx;
        for (let i = 0; i < it.ans.length; i++) {
          const k = (x + dx * i) + "," + (y + dy * i);
          const cell = cells.get(k) || { ch: it.ans[i] };
          cell[dir] = true;
          cells.set(k, cell);
        }
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x + dx * (it.ans.length - 1)); maxY = Math.max(maxY, y + dy * (it.ans.length - 1));
        placed.push({ it, x, y, dir });
      };
      const tryPlace = (it) => {
        let cand = null;
        for (const p of placed) {
          const dir = p.dir === "h" ? "v" : "h";
          for (let i = 0; i < p.it.ans.length; i++) for (let j = 0; j < it.ans.length; j++) {
            if (p.it.ans[i] !== it.ans[j]) continue;
            const px = p.x + (p.dir === "h" ? i : 0), py = p.y + (p.dir === "v" ? i : 0);
            const x = px - (dir === "h" ? j : 0), y = py - (dir === "v" ? j : 0);
            const cross = fits(it.ans, x, y, dir);
            if (cross < 1) continue;
            const area = (Math.max(maxX, x + (dir === "h" ? it.ans.length - 1 : 0)) - Math.min(minX, x) + 1) * (Math.max(maxY, y + (dir === "v" ? it.ans.length - 1 : 0)) - Math.min(minY, y) + 1);
            const score = cross * 40 - area + rnd() * 6;
            if (!cand || score > cand.score) cand = { x, y, dir, score };
          }
        }
        if (cand) put(it, cand.x, cand.y, cand.dir);
        return !!cand;
      };
      if (order[0].ans.length > maxN) continue;
      put(order[0], 0, 0, rnd() < 0.5 ? "h" : "v");
      let rest = order.slice(1);
      for (let pass = 0; pass < 2 && rest.length; pass++) rest = rest.filter((it) => !tryPlace(it));
      const w = maxX - minX + 1, h = maxY - minY + 1;
      const score = placed.length * 1000 - w * h - Math.abs(w - h) * 3;
      if (!best || score > best.score) best = { score, w, h, placed: placed.map((p) => ({ it: p.it, x: p.x - minX, y: p.y - minY, dir: p.dir })) };
    }
    if (!best) return null;
    // Numaralar: okuma sırasıyla (üstten alta, soldan sağa) her kelimenin başlangıç karesine.
    const starts = new Map();
    best.placed.sort((a, b) => a.y - b.y || a.x - b.x);
    let num = 0;
    for (const p of best.placed) {
      const k = p.x + "," + p.y;
      if (!starts.has(k)) starts.set(k, ++num);
      p.num = starts.get(k);
    }
    return best;
  }

  function crosswordGame(root, c, u) {
    const key = gameKey(c, u, "bulmaca");
    const pool = gamePool(c, u);
    const maxWords = u ? 10 : 12;
    let saved = gameCur(key);
    const start = (seed) => {
      const rnd = seededRandom(key + ":" + seed);
      const items = rShuffle(pool.slice(), rnd).slice(0, maxWords + 4);
      const cw = buildCrossword(items, rnd, 13);
      // Sığmayan fazlalık kelimeler atılır; en fazla maxWords kelime kalsın.
      if (cw && cw.placed.length > maxWords) return buildCrossword(cw.placed.slice(0, maxWords).map((p) => p.it), rnd, 13);
      return cw;
    };
    let seed = saved ? saved.seed : 1;
    let cw = start(seed);
    if (!cw) { root.innerHTML = `<p class="muted">Bulmaca üretilemedi.</p>`; return; }
    const W = cw.w, H = cw.h;
    const grid = []; // [y][x] -> { ch, val, num, h: entry, v: entry, rev }
    for (let y = 0; y < H; y++) grid.push(Array.from({ length: W }, () => null));
    cw.placed.forEach((p, idx) => {
      for (let i = 0; i < p.it.ans.length; i++) {
        const x = p.x + (p.dir === "h" ? i : 0), y = p.y + (p.dir === "v" ? i : 0);
        const cell = grid[y][x] || (grid[y][x] = { ch: p.it.ans[i], val: "", rev: false });
        cell[p.dir] = idx;
        if (i === 0) cell.num = p.num;
      }
    });
    const vals = saved && saved.vals && saved.vals.length === W * H ? saved.vals : null;
    let hints = saved ? saved.hints || 0 : 0;
    let t0 = Date.now() - (saved ? saved.ms || 0 : 0);
    if (vals) grid.forEach((row, y) => row.forEach((cell, x) => { if (cell) { const v = vals[y * W + x]; cell.val = v === "." ? "" : v; cell.rev = !!(saved.rev && saved.rev[y * W + x] === "1"); } }));
    let sel = null; // { x, y, dir }
    let done = false;
    const entryCells = (idx) => { const p = cw.placed[idx]; return [...p.it.ans].map((_, i) => [p.x + (p.dir === "h" ? i : 0), p.y + (p.dir === "v" ? i : 0)]); };
    const entryOk = (idx) => entryCells(idx).every(([x, y]) => grid[y][x].val === grid[y][x].ch);
    const persist = () => {
      if (done) return;
      let v = "", r = "";
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const cell = grid[y][x]; v += cell ? cell.val || "." : "."; r += cell && cell.rev ? "1" : "0"; }
      gameCurSet(key, { seed, vals: v, rev: r, hints, ms: Date.now() - t0 });
    };
    const clueLi = (idx) => {
      const p = cw.placed[idx];
      return `<li data-e="${idx}"><b>${p.num}</b> <span>${txt(p.it.clue)}</span> <i class="muted">${lensLabel(p.it)}</i></li>`;
    };
    const across = cw.placed.map((p, i) => (p.dir === "h" ? i : -1)).filter((i) => i >= 0);
    const down = cw.placed.map((p, i) => (p.dir === "v" ? i : -1)).filter((i) => i >= 0);
    root.innerHTML = `
      <div class="g-bar"><span>${cw.placed.length} kelime · ${pool.length > cw.placed.length ? `${pool.length} kavramdan seçildi` : "ünitenin tüm kavramları"}</span><span class="g-time" aria-hidden="true"></span></div>
      <div class="cw-wrap">
        <div class="cw-grid" style="--cols:${W}" role="grid" aria-label="Bulmaca, ${W} sütun ${H} satır">${grid.map((row, y) => row.map((cell, x) => cell
          ? `<button type="button" class="cw-cell" data-x="${x}" data-y="${y}" aria-label="${cell.num ? cell.num + ". kare, " : ""}satır ${y + 1} sütun ${x + 1}">${cell.num ? `<sup>${cell.num}</sup>` : ""}<span></span></button>`
          : `<div class="cw-block" aria-hidden="true"></div>`).join("")).join("")}</div>
        <div class="cw-clues">
          ${across.length ? `<h3>Soldan sağa</h3><ol class="cw-list">${across.map(clueLi).join("")}</ol>` : ""}
          ${down.length ? `<h3>Yukarıdan aşağı</h3><ol class="cw-list">${down.map(clueLi).join("")}</ol>` : ""}
        </div>
      </div>
      <div class="g-dock" data-noprint>
        <p class="cw-cur" aria-live="polite">Bir kareye ya da tanıma dokun.</p>
        ${keyboardHtml()}
        <div class="g-actions"><button type="button" class="btn ghost" data-a="letter">Harf aç</button><button type="button" class="btn ghost" data-a="word">Kelimeyi aç</button><button type="button" class="btn ghost" data-a="check">Kontrol et</button><button type="button" class="btn ghost" data-a="new">Yeni bulmaca</button></div>
      </div>
      <div class="g-end"></div>`;
    const cellEl = (x, y) => root.querySelector(`.cw-cell[data-x="${x}"][data-y="${y}"]`);
    const paint = () => {
      const active = sel ? grid[sel.y][sel.x][sel.dir] : -1;
      const inActive = new Set(active >= 0 ? entryCells(active).map(([x, y]) => x + "," + y) : []);
      grid.forEach((row, y) => row.forEach((cell, x) => {
        if (!cell) return;
        const el = cellEl(x, y);
        el.querySelector("span").textContent = cell.val;
        el.classList.toggle("on", inActive.has(x + "," + y));
        el.classList.toggle("cur", !!sel && sel.x === x && sel.y === y);
        el.classList.toggle("rev", cell.rev);
        if (!cell.val) el.classList.remove("bad");
      }));
      root.querySelectorAll(".cw-list li").forEach((li) => {
        const idx = +li.dataset.e;
        li.classList.toggle("on", idx === active);
        li.classList.toggle("ok", entryOk(idx));
      });
      const cur = root.querySelector(".cw-cur");
      if (active >= 0) {
        const p = cw.placed[active];
        cur.innerHTML = `<b>${p.num} ${p.dir === "h" ? "Soldan sağa" : "Yukarıdan aşağı"}</b> ${txt(p.it.clue)} <i>${lensLabel(p.it)}</i>`;
      }
    };
    const select = (x, y, dir) => {
      const cell = grid[y] && grid[y][x];
      if (!cell) return;
      if (dir === undefined) dir = sel && sel.x === x && sel.y === y ? (sel.dir === "h" ? "v" : "h") : (sel && cell[sel.dir] !== undefined ? sel.dir : "h");
      if (cell[dir] === undefined) dir = dir === "h" ? "v" : "h";
      sel = { x, y, dir };
      paint();
    };
    const step = (d) => {
      if (!sel) return;
      const dx = sel.dir === "h" ? d : 0, dy = sel.dir === "v" ? d : 0;
      const n = grid[sel.y + dy] && grid[sel.y + dy][sel.x + dx];
      if (n && n[sel.dir] === grid[sel.y][sel.x][sel.dir]) { sel = { x: sel.x + dx, y: sel.y + dy, dir: sel.dir }; }
    };
    const checkWin = () => {
      if (!grid.every((row) => row.every((cell) => !cell || cell.val === cell.ch))) return;
      done = true;
      gameCurSet(key, null);
      const letters = grid.flat().filter(Boolean).length;
      const revealed = grid.flat().filter((cell) => cell && cell.rev).length;
      const stars = revealed === 0 && hints === 0 ? 3 : revealed <= letters * 0.2 ? 2 : 1;
      const ms = Date.now() - t0;
      gameFinish(key, stars, Math.round(100 * (1 - revealed / letters)));
      sel = null;
      paint();
      root.querySelector(".g-dock").hidden = true;
      root.querySelector(".g-end").innerHTML = gameWinHtml(stars,
        `<p>${cw.placed.length} kelimeyi ${fmtTime(ms)} içinde tamamladın${revealed ? `; ${revealed} harf açıldı` : ", hiç ipucu almadan"}.</p>
        <ul class="g-recap">${cw.placed.map((p) => conceptRecapLi(c, p.it)).join("")}</ul>`, "Yeni bulmaca");
      root.querySelector("[data-g-again]").onclick = () => { gameCurSet(key, { seed: seed + 1 }); route(); };
      root.querySelector(".g-end").scrollIntoView({ behavior: "smooth", block: "start" });
    };
    const type = (k) => {
      if (done) return false;
      if (k.startsWith("Arrow")) {
        if (!sel) { const p = cw.placed[0]; select(p.x, p.y, p.dir); return; }
        const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[k];
        let x = sel.x + d[0], y = sel.y + d[1];
        while (grid[y] && x >= 0 && x < W && !grid[y][x]) { x += d[0]; y += d[1]; }
        if (grid[y] && grid[y][x]) select(x, y, d[0] ? "h" : "v");
        return;
      }
      if (!sel) { const p = cw.placed[0]; select(p.x, p.y, p.dir); }
      const cell = grid[sel.y][sel.x];
      if (k === "⌫") {
        if (cell.val && !cell.rev) cell.val = "";
        else { step(-1); const pc = grid[sel.y][sel.x]; if (!pc.rev) pc.val = ""; }
      } else if (k === "↵") {
        const order = across.concat(down);
        const next = order[(order.indexOf(cell[sel.dir]) + 1) % order.length];
        const p = cw.placed[next];
        select(p.x, p.y, p.dir);
        return;
      } else {
        if (!cell.rev) cell.val = k;
        step(1);
      }
      paint();
      persist();
      checkWin();
    };
    gameKeyHandler = { root, fn: type };
    root.querySelector(".cw-grid").addEventListener("click", (e) => {
      const b = e.target.closest(".cw-cell");
      if (b) select(+b.dataset.x, +b.dataset.y);
    });
    root.querySelectorAll(".cw-list li").forEach((li) => li.addEventListener("click", () => {
      const p = cw.placed[+li.dataset.e];
      const firstEmpty = entryCells(+li.dataset.e).find(([x, y]) => !grid[y][x].val) || [p.x, p.y];
      select(firstEmpty[0], firstEmpty[1], p.dir);
      root.querySelector(".g-dock").scrollIntoView({ block: "nearest" });
    }));
    root.querySelector(".g-kbd").addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b) type(b.dataset.k); });
    root.querySelector(".g-actions").addEventListener("click", (e) => {
      const b = e.target.closest("[data-a]");
      if (!b || done) return;
      const a = b.dataset.a;
      if (a === "new") {
        if (!b.dataset.armed && grid.flat().some((cell) => cell && cell.val)) { b.dataset.armed = "1"; b.textContent = "Emin misin? Tekrar dokun"; setTimeout(() => { delete b.dataset.armed; b.textContent = "Yeni bulmaca"; }, 3000); return; }
        gameCurSet(key, { seed: seed + 1 });
        route();
        return;
      }
      if (a === "check") {
        let bad = 0;
        grid.forEach((row, y) => row.forEach((cell, x) => { if (cell && cell.val && cell.val !== cell.ch) { bad++; cellEl(x, y).classList.add("bad"); } }));
        hints++;
        persist();
        showToast(bad ? `${bad} harf yanlış, kırmızıyla işaretlendi.` : "Şu ana kadar yazdıkların doğru.");
        return;
      }
      if (!sel) { showToast("Önce bir kare seç."); return; }
      const cells = a === "letter" ? [[sel.x, sel.y]] : entryCells(grid[sel.y][sel.x][sel.dir]);
      cells.forEach(([x, y]) => { const cell = grid[y][x]; if (cell.val !== cell.ch) { cell.val = cell.ch; cell.rev = true; } });
      if (a === "letter") step(1);
      paint();
      persist();
      checkWin();
    });
    const tick = root.querySelector(".g-time");
    const timer = setInterval(() => {
      if (!document.body.contains(root) || done) { clearInterval(timer); return; }
      tick.textContent = fmtTime(Date.now() - t0);
    }, 1000);
    paint();
  }

  // ---- harflerden kavram (kelime türetme) ----
  function anagramGame(root, c, u) {
    const key = gameKey(c, u, "kelime");
    const rnd = seededRandom(key + ":" + Date.now());
    const items = rShuffle(gamePool(c, u, 16), rnd).slice(0, u ? 10 : 12);
    let i = 0, score = 0, solved = 0, helped = 0;
    const results = [];
    let tiles, slots, locked, hintsHere;
    const t0 = Date.now();
    const setup = () => {
      const it = items[i];
      let letters;
      do { letters = rShuffle([...it.ans], rnd); } while (letters.join("") === it.ans && new Set(it.ans).size > 1);
      tiles = letters.map((ch) => ({ ch, used: false }));
      slots = Array(it.ans.length).fill(-1);
      locked = Array(it.ans.length).fill(false);
      hintsHere = 0;
      render();
    };
    const slotGroups = (it) => {
      let k = 0;
      return it.lens.map((n) => `<div class="an-word">${Array.from({ length: n }, () => { const j = k++; return `<button type="button" class="an-slot" data-s="${j}"></button>`; }).join("")}</div>`).join("");
    };
    const render = () => {
      const it = items[i];
      root.innerHTML = `
        <div class="g-bar"><span>Kavram ${i + 1}/${items.length}</span><span>Puan <b>${score}</b></span></div>
        <div class="an-card">
          <p class="an-clue">${txt(it.clue)}</p>
          <p class="muted small">${it.lens.length > 1 ? `${it.lens.length} kelime ${lensLabel(it)}` : `${it.ans.length} harf`}</p>
          <div class="an-slots" aria-label="Cevap">${slotGroups(it)}</div>
          <div class="an-tiles">${tiles.map((t, j) => `<button type="button" class="an-tile" data-t="${j}">${t.ch}</button>`).join("")}</div>
          <p class="an-msg" role="status"></p>
        </div>
        <div class="g-actions"><button type="button" class="btn ghost" data-a="hint">İpucu</button><button type="button" class="btn ghost" data-a="clear">Temizle</button><button type="button" class="btn ghost" data-a="skip">Cevabı göster</button></div>`;
      paint();
      root.querySelector(".an-tiles").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) pick(+b.dataset.t); });
      root.querySelector(".an-slots").addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (b) unpick(+b.dataset.s); });
      root.querySelector(".g-actions").addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b) act(b.dataset.a); });
    };
    const paint = () => {
      root.querySelectorAll(".an-slot").forEach((el, j) => { el.textContent = slots[j] >= 0 ? tiles[slots[j]].ch : ""; el.classList.toggle("lock", locked[j]); });
      root.querySelectorAll(".an-tile").forEach((el, j) => { el.disabled = tiles[j].used; });
    };
    let busy = false;
    const pick = (tj) => {
      if (busy || tiles[tj].used) return;
      const j = slots.indexOf(-1);
      if (j < 0) return;
      slots[j] = tj; tiles[tj].used = true;
      paint();
      if (slots.indexOf(-1) < 0) check();
    };
    const unpick = (j) => {
      if (busy || slots[j] < 0 || locked[j]) return;
      tiles[slots[j]].used = false; slots[j] = -1;
      root.querySelector(".an-msg").textContent = "";
      paint();
    };
    const word = () => slots.map((t) => (t >= 0 ? tiles[t].ch : "")).join("");
    const advance = (ok, shown) => {
      const it = items[i];
      results.push({ it, ok, shown });
      busy = true;
      const msg = root.querySelector(".an-msg");
      msg.innerHTML = (ok ? `<b class="ok-t">Doğru!</b> ` : "Cevap: ") + `<div class="g-card">${conceptCardHtml(c, it)}</div>`;
      root.querySelector(".an-slots").classList.add(ok ? "win" : "shown");
      const next = document.createElement("button");
      next.type = "button"; next.className = "btn"; next.textContent = i + 1 < items.length ? "Sonraki kavram" : "Sonucu gör";
      next.onclick = () => { busy = false; i++; if (i < items.length) setup(); else finish(); };
      root.querySelector(".g-actions").replaceChildren(next);
      next.focus({ preventScroll: true });
    };
    const check = () => {
      const it = items[i];
      if (word() === it.ans) {
        const pts = Math.max(2, 10 + Math.min(it.ans.length, 10) - hintsHere * 4);
        score += pts; solved++;
        if (hintsHere) helped++;
        advance(true, false);
      } else {
        const s = root.querySelector(".an-slots");
        s.classList.remove("shake"); void s.offsetWidth; s.classList.add("shake");
        root.querySelector(".an-msg").textContent = "Olmadı. Harflere dokunarak geri al ya da Temizle'ye bas.";
      }
    };
    const act = (a) => {
      if (busy) return;
      const it = items[i];
      if (a === "clear") { slots.forEach((t, j) => { if (t >= 0 && !locked[j]) { tiles[t].used = false; slots[j] = -1; } }); root.querySelector(".an-msg").textContent = ""; paint(); }
      else if (a === "skip") { slots = [...it.ans].map(() => -1); advance(false, true); root.querySelectorAll(".an-slot").forEach((el, j) => { el.textContent = it.ans[j]; }); }
      else if (a === "hint") {
        const j = slots.findIndex((t, k) => t < 0 || tiles[t].ch !== it.ans[k]);
        if (j < 0) return;
        // j. kareden sonrasını boşalt, doğru harfi kilitli olarak koy.
        slots.forEach((t, k) => { if (k >= j && t >= 0 && !locked[k]) { tiles[t].used = false; slots[k] = -1; } });
        const tj = tiles.findIndex((t) => !t.used && t.ch === it.ans[j]);
        slots[j] = tj; tiles[tj].used = true; locked[j] = true;
        hintsHere++;
        paint();
        if (slots.indexOf(-1) < 0) check();
      }
    };
    const finish = () => {
      gameKeyHandler = null;
      const stars = solved === items.length && !helped ? 3 : solved >= items.length * 0.7 ? 2 : solved ? 1 : 0;
      gameFinish(key, stars, score);
      root.innerHTML = gameWinHtml(stars,
        `<p>${items.length} kavramdan <b>${solved}</b> tanesini buldun${helped ? ` (${helped} tanesinde ipucu aldın)` : ""}. Puan: <b>${score}</b> · ${fmtTime(Date.now() - t0)}</p>
        <ul class="g-recap">${results.map((r) => conceptRecapLi(c, r.it, r.ok ? "ok" : "miss")).join("")}</ul>`, "Yeniden oyna");
      root.querySelector("[data-g-again]").onclick = () => route();
    };
    gameKeyHandler = {
      root,
      fn: (k) => {
        if (k === "↵") { const n = root.querySelector(".g-actions .btn:not(.ghost)"); if (n) n.click(); return; }
        if (busy) return false;
        if (k === "⌫") { for (let j = slots.length - 1; j >= 0; j--) if (slots[j] >= 0 && !locked[j]) { unpick(j); break; } return; }
        if (k.length !== 1) return false;
        const tj = tiles.findIndex((t) => !t.used && t.ch === k);
        if (tj >= 0) pick(tj);
      },
    };
    setup();
  }

  // ---- kelime avı ----
  function wordSearchGame(root, c, u) {
    const key = gameKey(c, u, "av");
    const rnd = seededRandom(key + ":" + Date.now());
    const pool = rShuffle(gamePool(c, u, 11), rnd);
    const N = Math.max(8, Math.min(11, Math.max(...pool.slice(0, 8).map((it) => it.ans.length))));
    const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
    const grid = Array.from({ length: N }, () => Array(N).fill(""));
    const words = [];
    for (const it of pool) {
      if (words.length >= (u ? 8 : 10)) break;
      for (let tries = 0; tries < 300; tries++) {
        const [dx, dy] = DIRS[Math.floor(rnd() * DIRS.length)];
        const L = it.ans.length;
        const x = Math.floor(rnd() * N), y = Math.floor(rnd() * N);
        const ex = x + dx * (L - 1), ey = y + dy * (L - 1);
        if (ex < 0 || ex >= N || ey < 0 || ey >= N) continue;
        let ok = true;
        for (let i = 0; i < L && ok; i++) { const g = grid[y + dy * i][x + dx * i]; if (g && g !== it.ans[i]) ok = false; }
        if (!ok) continue;
        for (let i = 0; i < L; i++) grid[y + dy * i][x + dx * i] = it.ans[i];
        words.push({ it, x, y, dx, dy, found: false });
        break;
      }
    }
    const filler = "AAEEİİIRRNNLLKKMMDDYYTTSSUUOBBŞZGÇHĞVCÜÖPF";
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!grid[y][x]) grid[y][x] = filler[Math.floor(rnd() * filler.length)];
    const owner = {}; // "x,y" -> [renk sınıfı]
    let hints = 0, foundN = 0, start = null, dragging = false, path = [];
    const t0 = Date.now();
    root.innerHTML = `
      <div class="g-bar"><span><b class="ws-n">0</b>/${words.length} kavram bulundu</span><span class="g-time" aria-hidden="true"></span></div>
      <p class="muted small">Kelimenin ilk harfine, sonra son harfine dokun (ya da parmağını sürükle). Kelimeler soldan sağa, yukarıdan aşağı ya da çapraz gizlendi.</p>
      <div class="ws-grid" style="--cols:${N}">${grid.map((row, y) => row.map((ch, x) => `<span class="ws-cell" data-x="${x}" data-y="${y}">${ch}</span>`).join("")).join("")}</div>
      <ul class="ws-words">${words.map((w, j) => `<li data-w="${j}"><button type="button">${w.it.hit ? esc(w.it.label).replace(esc(w.it.hit), `<u>${esc(w.it.hit)}</u>`) : esc(w.it.label)}</button></li>`).join("")}</ul>
      <p class="ws-def muted small" role="status">Bulduğun kavrama dokunursan tanımı burada görünür.</p>
      <div class="g-actions"><button type="button" class="btn ghost" data-a="hint">İpucu</button><button type="button" class="btn ghost" data-a="new">Yeni tablo</button></div>
      <div class="g-end"></div>`;
    const gridEl = root.querySelector(".ws-grid");
    const cellAt = (x, y) => gridEl.querySelector(`[data-x="${x}"][data-y="${y}"]`);
    const line = (a, b) => {
      const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
      const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      if ((dx && dy && Math.abs(b.x - a.x) !== Math.abs(b.y - a.y)) || n === 0) return n === 0 ? [a] : null;
      return Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + dx * i, y: a.y + dy * i }));
    };
    const mark = (cells, cls) => { gridEl.querySelectorAll(".ws-cell.sel").forEach((el) => el.classList.remove("sel")); (cells || []).forEach((p) => cellAt(p.x, p.y).classList.add(cls)); };
    const tryWord = (cells) => {
      if (!cells || cells.length < 3) return false;
      const s = cells.map((p) => grid[p.y][p.x]).join("");
      const rev = [...s].reverse().join("");
      const j = words.findIndex((w) => !w.found && (w.it.ans === s || w.it.ans === rev) && (() => {
        // Aynı harfler başka yerde de dizilebilir; yalnızca gizlenen yer sayılır.
        const a = { x: w.x, y: w.y }, b = { x: w.x + w.dx * (w.it.ans.length - 1), y: w.y + w.dy * (w.it.ans.length - 1) };
        const f = cells[0], l = cells[cells.length - 1];
        return (f.x === a.x && f.y === a.y && l.x === b.x && l.y === b.y) || (f.x === b.x && f.y === b.y && l.x === a.x && l.y === a.y);
      })());
      if (j < 0) return false;
      const w = words[j];
      w.found = true; foundN++;
      cells.forEach((p) => { cellAt(p.x, p.y).classList.add("found", "f" + (j % 6)); });
      const li = root.querySelector(`.ws-words [data-w="${j}"]`);
      li.classList.add("ok", "f" + (j % 6));
      root.querySelector(".ws-n").textContent = foundN;
      root.querySelector(".ws-def").innerHTML = conceptCardHtml(c, w.it);
      if (foundN === words.length) win();
      return true;
    };
    const finishSel = (end) => {
      const cells = line(start, end);
      mark(null);
      if (!tryWord(cells) && cells && cells.length > 1) {
        gridEl.classList.remove("shake"); void gridEl.offsetWidth; gridEl.classList.add("shake");
      }
      start = null;
    };
    const cellFromEvent = (e) => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const cell = el && el.closest && el.closest(".ws-cell");
      return cell && gridEl.contains(cell) ? { x: +cell.dataset.x, y: +cell.dataset.y } : null;
    };
    let downAt = null;
    gridEl.addEventListener("pointerdown", (e) => {
      const p = cellFromEvent(e);
      if (!p || foundN === words.length) return;
      e.preventDefault();
      if (start && (start.x !== p.x || start.y !== p.y)) { finishSel(p); return; } // dokun-dokun seçimi
      start = p; downAt = p; dragging = true; path = [p];
      mark([p], "sel");
      try { gridEl.setPointerCapture(e.pointerId); } catch (err) { /* yok */ }
    });
    gridEl.addEventListener("pointermove", (e) => {
      if (!dragging || !start) return;
      const p = cellFromEvent(e);
      if (!p) return;
      path = line(start, p) || path;
      mark(path, "sel");
    });
    gridEl.addEventListener("pointerup", (e) => {
      if (!dragging) return;
      dragging = false;
      const p = cellFromEvent(e);
      if (p && downAt && (p.x !== downAt.x || p.y !== downAt.y)) finishSel(p); // sürükleme bitti
      // aynı karede bırakıldıysa: ilk harf seçili kalır, ikinci dokunuşu bekler
    });
    gridEl.addEventListener("pointercancel", () => { dragging = false; });
    root.querySelector(".ws-words").addEventListener("click", (e) => {
      const li = e.target.closest("[data-w]");
      if (!li) return;
      const w = words[+li.dataset.w];
      root.querySelector(".ws-def").innerHTML = w.found ? conceptCardHtml(c, w.it) : `<b>${esc(w.it.label)}</b> henüz bulunmadı. İpucu: ${txt(w.it.clue)}`;
    });
    root.querySelector(".g-actions").addEventListener("click", (e) => {
      const b = e.target.closest("[data-a]");
      if (!b) return;
      if (b.dataset.a === "new") { route(); return; }
      const w = words.find((x) => !x.found);
      if (!w) return;
      hints++;
      const el = cellAt(w.x, w.y);
      el.classList.remove("blink"); void el.offsetWidth; el.classList.add("blink");
      root.querySelector(".ws-def").innerHTML = `<b>${esc(w.it.label)}</b> yanıp sönen harften başlıyor.`;
    });
    const tick = root.querySelector(".g-time");
    const timer = setInterval(() => {
      if (!document.body.contains(root) || foundN === words.length) { clearInterval(timer); return; }
      tick.textContent = fmtTime(Date.now() - t0);
    }, 1000);
    function win() {
      const ms = Date.now() - t0;
      const stars = hints === 0 ? 3 : hints <= 2 ? 2 : 1;
      gameFinish(key, stars, Math.max(0, 100 - hints * 10));
      root.querySelector(".g-actions").hidden = true;
      root.querySelector(".g-end").innerHTML = gameWinHtml(stars,
        `<p>${words.length} kavramın hepsini ${fmtTime(ms)} içinde buldun${hints ? `; ${hints} ipucu aldın` : ""}.</p>
        <ul class="g-recap">${words.map((w) => conceptRecapLi(c, w.it)).join("")}</ul>`, "Yeni tablo");
      root.querySelector("[data-g-again]").onclick = () => route();
    }
  }

  // ---- #/ters: ters sınav -----------------------------------------------------------------------
  // Doğru cevap verilir, dört soru kökünden hangisine ait olduğu bulunur. Yalnız tek eşleşmesi savunulabilen sorular
  // girer: olumsuz kökler ("değildir", "yanlıştır"), öncüllü ve görselli sorular, konu söylemeyen cevaplar elenir.
  // Çeldirici kök, cevabı kendi yanlış şıklarında taşıyorsa kesin yanlıştır ve önce o seçilir; birden çok doğrusu
  // olabilen kök ("…biridir", "hangi cümlede…", "…örnektir") ancak bu kanıtla çeldirici olur. Farklı bir beceri olduğu için soru kartlarını değiştirmez.
  const REV_N = 10, REV_OPTS = 4;
  const REV_SKIP = /degil|yanlis|haric|disinda|yoktur|dogru|yukarida|oncul|[a-z]{2,}m[ae]z|m[ae]mis/;
  const REV_LOOSE = /\bbiri(dir|sidir|ni|nde)?\b|hangi(si|leri)nde\b|ornek|cumle|sozcuk/;
  const revCache = {};
  function revPool(slug) {
    const bank = questionBank();
    const c = revCache[slug];
    if (c && c.bank === bank) return c.list;
    const seen = new Set(), list = [];
    for (const [id, x] of bank) {
      if (x.slug !== slug || x.q.type !== "multiple_choice" || id.startsWith("z")) continue;
      const stem = String(x.q.question || x.q.stem || "").replace(/\s+/g, " ").trim();
      const s = norm(stem), ansText = correctText(x.q).trim(), ans = norm(ansText);
      if (stem.length < 40 || stem.length > 220 || REV_SKIP.test(s) || /\bI{1,3}\b|\bIV\b|!\[/.test(stem)) continue;
      if (x.q.image || (x.q.stemParts || []).some((p) => p && (p.image || p.src)) || /<img/i.test(stemHtml(x.q))) continue;
      if (vagueAnswer(ans) || s.includes(ans) || seen.has(s.slice(0, 90))) continue;
      seen.add(s.slice(0, 90));
      list.push({ id, unit: x.unit, stem, ansText, ans, href: x.href, q: x.q, loose: REV_LOOSE.test(s),
        wrong: new Set((x.q.answerOptions || []).filter((o) => !o.isCorrect).map((o) => norm(o.text))) });
    }
    revCache[slug] = { bank, list };
    return list;
  }
  const revAlike = (a, b) => a === b || a.includes(b) || b.includes(a) || (a.split(" ")[0].length > 4 && a.split(" ")[0] === b.split(" ")[0]);
  function revOptions(list, t) {
    const ok = list.filter((x) => x.id !== t.id && !revAlike(x.ans, t.ans) && (!x.loose || x.wrong.has(t.ans)));
    // Aynı ünite ve benzer uzunlukta cevap (kavram-kavram, cümle-cümle) ayırt etmeyi zorlaştırır.
    const long = (a) => a.split(" ").length > 4;
    const rank = (x) => (x.wrong.has(t.ans) ? 4 : 0) + (x.unit === t.unit ? 2 : 0) + (long(x.ans) === long(t.ans) ? 1 : 0);
    const used = new Set(), out = [];
    for (const x of shuffle(ok).sort((a, b) => rank(b) - rank(a))) {
      if (used.has(x.ans)) continue;
      used.add(x.ans);
      out.push(x);
      if (out.length === REV_OPTS - 1) break;
    }
    return out.length === REV_OPTS - 1 ? shuffle([t].concat(out)) : null;
  }
  function countGame() {
    const key = dayKey(Date.now()), wasActive = isActive(key), day = dayRec(key);
    day.game = (day.game || 0) + 1;
    saveStudy();
    afterActivity(wasActive, key);
  }
  const revCourses = () => COURSES.filter((c) => revPool(c.slug).length >= REV_N);
  function viewReverse(query) {
    const list = revCourses();
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Ters Sınav</p><p class="eyebrow">Ters köşe</p><h1>Ters Sınav</h1>`;
    if (!list.length) return `${head}<p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    const c = list.find((x) => x.slug === query.ders) || list[0];
    return `${head}
      <p class="lead muted">Cevap ortada, soru kayıp. ${REV_N} turda, verilen cevabın dört sorudan hangisine ait olduğunu bul. Yanılırsan seçtiğin sorunun gerçek cevabını da görürsün.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/ters?ders=${x.slug}`, x.slug === c.slug, esc(x.subject))).join("")}</div>
      <div id="rev-root" data-course="${esc(c.slug)}"></div>`;
  }
  function bindReverse() {
    const root = document.getElementById("rev-root");
    if (root) runReverse(root);
  }
  function runReverse(root) {
    const list = revPool(root.dataset.course);
    const rounds = [];
    for (const t of shuffle(list.slice())) {
      const opts = revOptions(list, t);
      if (opts) rounds.push({ t, opts });
      if (rounds.length === REV_N) break;
    }
    const missed = [];
    let i = 0, ok = 0;
    const ask = () => {
      if (i >= rounds.length) return finish();
      const { t, opts } = rounds[i];
      root.innerHTML = `<div class="hud session-hud"><div class="hud-item"><span class="hud-k">Tur</span><span class="hud-v">${i + 1}/${rounds.length}</span></div>
          <div class="hud-item"><span class="hud-k">Doğru</span><span class="hud-v">${ok}</span></div>
          <div class="hud-bar" aria-hidden="true"><i style="width:${(i / rounds.length) * 100}%"></i></div></div>
        <div class="q rev-card"><p class="rev-k">Cevap</p><p class="rev-ans">${txt(t.ansText)}</p>
          <p class="rev-k" id="rev-ask">Bu cevap hangi sorunun?</p>
          <div class="rev-opts" role="group" aria-labelledby="rev-ask">${opts.map((x, j) => `<button class="rev-opt" type="button" data-j="${j}"><b>${j + 1}</b><span>${txt(x.stem)}</span></button>`).join("")}</div>
          <p class="hf-fb" role="status"></p>
          <div class="btn-row" hidden data-rev-row><button class="btn" type="button" data-rev-next>${i + 1 < rounds.length ? "Sonraki" : "Sonucu gör"}</button><a class="btn ghost" href="${esc(t.href)}">Çözüme bak</a></div></div>`;
      typeset(root);
      const btns = [...root.querySelectorAll(".rev-opt")];
      btns.forEach((b) => (b.onclick = () => {
        const x = opts[+b.dataset.j], good = x === t;
        btns.forEach((y) => { y.disabled = true; if (opts[+y.dataset.j] === t) y.classList.add("correct"); });
        if (good) ok++;
        else { b.classList.add("wrong"); missed.push({ t, x }); }
        root.querySelector(".hf-fb").innerHTML = good ? "<b>Doğru.</b>" : `<b>Bu değil.</b> Seçtiğin sorunun cevabı: <b>${txt(x.ansText)}</b>`;
        root.querySelector("[data-rev-row]").hidden = false;
        root.querySelector("[data-rev-next]").onclick = () => { i++; ask(); };
        root.querySelector("[data-rev-next]").focus();
      }));
    };
    const finish = () => {
      countGame();
      root.innerHTML = `<div class="result ${ok / rounds.length >= 0.6 ? "pass" : "fail"} game-result"><p class="eyebrow">Ters Sınav bitti</p><h2>${ok}/${rounds.length} doğru</h2>
          <div class="btn-row"><button class="btn ghost on-dark" type="button" data-rev-again>Yeni tur</button><a class="btn ghost on-dark" href="#/sinavlar">Sınavlar</a></div></div>
        ${missed.length ? `<h2>Karıştırdıkların</h2><ul class="rev-missed">${missed.map(({ t, x }) => `<li><p><b>${txt(t.ansText)}</b>: <a href="${esc(t.href)}">${txt(t.stem)}</a></p><p class="muted"><b>${txt(x.ansText)}</b>: <a href="${esc(x.href)}">${txt(x.stem)}</a></p></li>`).join("")}</ul>` : ""}`;
      typeset(root);
      root.querySelector("[data-rev-again]").onclick = () => runReverse(root);
    };
    ask();
  }

  // ---- #/otopsi: şık otopsisi ---------------------------------------------------------------------
  // Soru çözülür, sonra şıklar aynı kalır ve soru değişir: her yanlış şıkkın doğru cevap olduğu çıkmış soru sorulur.
  // Bağlanan soru ya tek cevaplıdır ya da kalan şıkları kendi yanlış şıklarında taşır; böylece ikinci doğru şık olmaz.
  const AUT_N = 5, AUT_MIN = 2;
  function autopsyPool(slug) {
    const pool = revPool(slug), by = new Map(), out = [];
    for (const x of pool) { if (!by.has(x.ans)) by.set(x.ans, []); by.get(x.ans).push(x); }
    for (const t of pool) {
      const opts = t.q.answerOptions.map((o) => norm(o.text));
      if (opts.some((k) => !k) || new Set(opts).size !== opts.length) continue;
      const links = [];
      opts.forEach((k, j) => {
        if (k === t.ans) return;
        const rest = opts.filter((z) => z !== k);
        if (rest.some((z) => z.includes(k) || k.includes(z))) return;
        const c = (by.get(k) || []).filter((x) => !x.loose || rest.every((z) => x.wrong.has(z)));
        if (c.length) links.push({ j, c });
      });
      if (links.length >= AUT_MIN) out.push({ t, links });
    }
    return out;
  }
  function gamePage(key, query, list, name, eyebrow, lead) {
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / ${name}</p><p class="eyebrow">${eyebrow}</p><h1>${name}</h1>`;
    if (!list.length) return `${head}<p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    const c = list.find((x) => x.slug === query.ders) || list[0];
    return `${head}<p class="lead muted">${lead}</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/${key}?ders=${x.slug}`, x.slug === c.slug, esc(x.subject))).join("")}</div>
      <div id="${key}-root" data-course="${esc(c.slug)}"></div>`;
  }
  // Ortak tur: steps = [{ kicker, stem, href, opts: [html], right, note(j) , done(ok) }]
  function runSteps(root, steps, o) {
    const say = o.plain ? txtPlain : txt; // plain: aynı yazım birden çok okunuyorsa dokununca seslendirilmez
    const missed = [];
    let i = 0, ok = 0;
    const ask = () => {
      if (i >= steps.length) return finish();
      const s = steps[i];
      root.innerHTML = `<div class="hud session-hud"><div class="hud-item"><span class="hud-k">Adım</span><span class="hud-v">${i + 1}/${steps.length}</span></div>
          <div class="hud-item"><span class="hud-k">Doğru</span><span class="hud-v">${ok}</span></div>
          <div class="hud-bar" aria-hidden="true"><i style="width:${(i / steps.length) * 100}%"></i></div></div>
        <div class="q rev-card"><p class="rev-k">${s.kicker}</p><p class="rev-ans rev-stem" id="step-ask">${say(s.stem)}</p>
          <div class="rev-opts${s.opts.length === 2 ? " duel" : ""}" role="group" aria-labelledby="step-ask">${s.opts.map((h, j) => `<button class="rev-opt" type="button" data-j="${j}"><b>${s.opts.length === 2 ? j + 1 : LETTERS[j]}</b><span>${say(h)}</span></button>`).join("")}</div>
          <p class="hf-fb" role="status"></p>
          <div class="btn-row" hidden data-rev-row><button class="btn" type="button" data-rev-next>${i + 1 < steps.length ? "Sonraki" : "Sonucu gör"}</button><a class="btn ghost" href="${esc(s.href)}">Çözüme bak</a></div></div>`;
      typeset(root);
      const btns = [...root.querySelectorAll(".rev-opt")];
      btns.forEach((b) => (b.onclick = () => {
        const j = +b.dataset.j, good = j === s.right;
        btns.forEach((y) => { y.disabled = true; if (+y.dataset.j === s.right) y.classList.add("correct"); });
        if (good) ok++;
        else { b.classList.add("wrong"); missed.push({ s, j }); }
        if (s.done) s.done(good);
        root.querySelector(".hf-fb").innerHTML = good ? "<b>Doğru.</b>" : `<b>Bu değil.</b> Doğrusu: <b>${say(s.opts[s.right])}</b>`;
        root.querySelector("[data-rev-row]").hidden = false;
        root.querySelector("[data-rev-next]").onclick = () => { i++; ask(); };
        root.querySelector("[data-rev-next]").focus();
      }));
    };
    const finish = () => {
      countGame();
      root.innerHTML = `<div class="result ${ok / steps.length >= 0.6 ? "pass" : "fail"} game-result"><p class="eyebrow">${o.name} bitti</p><h2>${ok}/${steps.length} doğru</h2>
          <div class="btn-row"><button class="btn ghost on-dark" type="button" data-rev-again>Yeni tur</button><a class="btn ghost on-dark" href="#/sinavlar">Sınavlar</a></div></div>
        ${missed.length ? `<h2>Karıştırdıkların</h2><ul class="rev-missed">${missed.map(({ s, j }) => `<li><p><a href="${esc(s.href)}">${say(s.stem)}</a></p><p><b>${say(s.opts[s.right])}</b> <span class="muted">(sen: ${say(s.opts[j])})</span></p></li>`).join("")}</ul>` : ""}`;
      typeset(root);
      root.querySelector("[data-rev-again]").onclick = o.again;
    };
    ask();
  }
  function autopsySteps(slug) {
    const seen = new Set(), topics = new Set(), rounds = [];
    for (const { t, links } of shuffle(autopsyPool(slug))) {
      if (rounds.length === AUT_N) break;
      if (seen.has(t.id) || topics.has(t.ans)) continue;  // aynı kavram bir turda bir kez ana soru olur
      const opts = t.q.answerOptions.map((o) => o.text), picks = [];
      for (const l of shuffle(links)) {
        const x = shuffle(l.c.slice()).find((y) => !seen.has(y.id));
        if (x) picks.push([l.j, x]);
      }
      if (picks.length < AUT_MIN) continue;
      seen.add(t.id);
      topics.add(t.ans);
      picks.forEach(([, x]) => seen.add(x.id));
      // Yalnız ilk adım gerçek sorunun kendisidir ve karta işlenir.
      rounds.push([{ stem: t.stem, href: t.href, opts, right: opts.findIndex((o) => norm(o) === t.ans), done: (good) => recordAnswer(t.id, good, null, "exam") }]
        .concat(picks.map(([j, x]) => ({ kicker: "Şıklar aynı, soru değişti", stem: x.stem, href: x.href, opts, right: j }))));
    }
    rounds.forEach((r, k) => (r[0].kicker = `Soru ${k + 1}/${rounds.length}`));
    return rounds.flat();
  }
  const viewAutopsy = (query) => gamePage("otopsi", query, COURSES.filter((c) => autopsyPool(c.slug).length >= AUT_N), "Şık Otopsisi", "Bir sorudan çok bilgi",
    `Önce soruyu çöz; sonra şıklar aynı kalır, soru değişir ve yanlış şıkların hangi soruların cevabı olduğunu bulursun. Başka soruda karşılığı olmayan şıklar sorulmaz.`);
  function bindAutopsy() {
    const root = document.getElementById("otopsi-root");
    if (root) runSteps(root, autopsySteps(root.dataset.course), { name: "Şık Otopsisi", again: () => bindAutopsy() });
  }

  // ---- #/ikizler: ikizler ringi --------------------------------------------------------------------
  // İkiz: A'nın sorusunda B, B'nin sorusunda A yanlış şık olmuş iki cevap. Çiftler elle yazılmaz, sorulardan çıkar;
  // her soruda öteki kavramın yanlış olduğu cevap anahtarıyla kesindir. Örnek cümle/sözcük soruları kavram ayırt etmez.
  const TWIN_PAIRS = 5;
  const TWIN_SKIP = /ornek|(asagidaki|verilen) (\w+ ){0,3}(sozcuk|cumle|kelime)/;
  function twinPairs(slug) {
    const pool = revPool(slug).filter((x) => !TWIN_SKIP.test(norm(x.stem)));
    const name = new Map(pool.map((x) => [x.ans, x.ansText])), m = new Map();
    for (const x of pool) for (const b of x.wrong) {
      if (!name.has(b) || b.includes(x.ans) || x.ans.includes(b)) continue;
      const k = [x.ans, b].sort(), key = k.join("|");
      if (!m.has(key)) m.set(key, { a: k[0], b: k[1], qa: [], qb: [] });
      m.get(key)[x.ans === k[0] ? "qa" : "qb"].push(x);
    }
    return [...m.values()].filter((p) => p.qa.length && p.qb.length).map((p) => ({ ...p, names: [name.get(p.a), name.get(p.b)] }));
  }
  function twinSteps(slug) {
    const used = new Set(), steps = [];
    let n = 0;
    for (const p of shuffle(twinPairs(slug))) {
      if (n === TWIN_PAIRS) break;
      const two = [p.qa, p.qb].map((l) => shuffle(l.slice()).find((x) => !used.has(x.id)));
      if (!two[0] || !two[1]) continue;
      n++;
      two.forEach((x, side) => {
        used.add(x.id);
        const flip = Math.random() < 0.5;
        steps.push({ kicker: "Hangisi?", stem: x.stem, href: x.href, opts: flip ? [p.names[1], p.names[0]] : p.names, right: flip ? 1 - side : side });
      });
    }
    return shuffle(steps);
  }
  const viewTwins = (query) => gamePage("ikizler", query, COURSES.filter((c) => twinPairs(c.slug).length >= TWIN_PAIRS), "İkizler Ringi", "Karışanlar",
    `Çıkmış ve hazırlanmış sorularda birbirinin çeldiricisi olmuş ${TWIN_PAIRS} çift, karışık sırayla ${TWIN_PAIRS * 2} soru. Ezber değil, ikisini ayıran ipucunu ara.`);
  function bindTwins() {
    const root = document.getElementById("ikizler-root");
    if (root) runSteps(root, twinSteps(root.dataset.course), { name: "İkizler Ringi", again: () => bindTwins() });
  }

  // ---- #/tarih: tarih kancası ----------------------------------------------------------------------
  // Olaylar bölüm raporlarının zaman çizelgesinden gelir (INTERACTIVE[TL_SLUG].chapters[n].timeline), sıraları oradaki sıradır.
  // Karışık turda yıllar farklıdır: aynı yılın iki olayının sırası veriden her zaman çıkmaz.
  const TL_SLUG = "ataturk-ilkeleri-1", TL_MIX = 6;
  function tlYear(y) {
    const c = /^(\d{1,2})\. yy/.exec(y), m = /\d{4}/.exec(y);
    return c ? (c[1] - 1) * 100 : m ? +m[0] : 0;
  }
  function tlEvents() {
    const chs = ((INTERACTIVE()[TL_SLUG] || {}).chapters) || {};
    return bySlug[TL_SLUG] ? bySlug[TL_SLUG].chapters.flatMap((ch, i) => ((chs[String(i + 1)] || {}).timeline || []).filter((e) => tlYear(e.year))
      .map((e) => ({ ...e, n: i + 1, title: ch.title, id: `${TL_SLUG}:${i + 1}:t-${hashStr(e.name)}` }))) : [];
  }
  function tlRound(n) {
    const all = tlEvents();
    if (n) return all.filter((x) => x.n === n);
    const years = new Set(), out = [];
    for (const x of shuffle(all)) if (out.length < TL_MIX && !years.has(tlYear(x.year))) { years.add(tlYear(x.year)); out.push(x); }
    return out.sort((a, b) => tlYear(a.year) - tlYear(b.year));
  }
  // Olay → çizgi roman paneli, elle: benzerlikle eşleştirme (czPanelFor) II. İnönü'yü ve Lozan kesintisini yanlış panele bağlıyordu.
  // Yeni bir ünitenin çizgi romanı eklenince olayları buraya yazılır.
  const TL_SCENES = {
    "I. İnönü Muharebesi": "s3p1", "II. İnönü Muharebesi": "s3p5", "Kütahya-Eskişehir": "s4p1", "Sakarya Meydan Muharebesi": "s4p4", "Büyük Taarruz": "s4p6",
    "Mudanya ve Davet": "s1p4", "Saltanatın Kaldırılması": "s2p4", "I. Dönem Başladı": "s4p1", "Kesinti": "s4p5", "İmza": "s5p5",
  };
  function tlScene(x) {
    const m = /^s(\d+)p(\d+)$/.exec(TL_SCENES[x.name] || ""), d = m && CIZGI()[TL_SLUG];
    const u = d && d.uniteler.find((z) => z.unite === x.n), st = u && u.seritler.find((z) => +z.id === +m[1]), p = st && st.paneller[m[2] - 1];
    return p ? { href: `#/course/${TL_SLUG}/cizgi/${x.n}?p=${m[0]}`, kanca: p.kanca.split(/\s*SINAVDA/)[0] } : null;
  }
  function viewTimeline(query) {
    const units = [...new Set(tlEvents().map((x) => x.n))], n = units.includes(+query.unite) ? +query.unite : 0;
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Tarih Kancası</p><p class="eyebrow">Hafıza</p><h1>Tarih Kancası</h1>`;
    if (!units.length) return `${head}<p class="muted">Zaman çizelgesi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Olaylara eskiden yeniye doğru sırayla dokun. Kontrol edince yıllar ve sahneler açılır; sahnesi olmayan tarihe kendi kancanı yaz.</p>
      <div class="chip-row filter-row">${chipLink("#/tarih", !n, "Karışık")}${units.map((u) => chipLink(`#/tarih?unite=${u}`, u === n, `Ünite ${u}`)).join("")}</div>
      <div id="tl-root" data-n="${n}"></div>`;
  }
  function bindTimeline() {
    const root = document.getElementById("tl-root");
    if (!root) return;
    const n = +root.dataset.n, right = tlRound(n), cards = shuffle(right.slice());
    let picked = [];
    root.innerHTML = `<div class="q"><p class="rev-k" id="tl-ask">${n ? esc(right[0].title) : "Farklı ünitelerden"}: hangisi önce oldu?</p>
      <div class="rev-opts" role="group" aria-labelledby="tl-ask">${cards.map((x, j) => `<button class="rev-opt" type="button" data-j="${j}" aria-pressed="false"><b></b><span>${esc(x.name)}${n ? "" : `<small class="muted">${esc(x.title)}</small>`}</span></button>`).join("")}</div>
      <p class="muted small">Yanlış dokunduysan aynı olaya yeniden dokun, sıradan çıkar.</p>
      <div class="btn-row"><button class="btn" type="button" id="tl-check" disabled>Kontrol et</button></div></div>`;
    const btns = [...root.querySelectorAll(".rev-opt")], check = root.querySelector("#tl-check");
    btns.forEach((b) => (b.onclick = () => {
      const x = cards[+b.dataset.j];
      picked = picked.includes(x) ? picked.filter((y) => y !== x) : picked.concat(x);
      btns.forEach((y) => {
        const k = picked.indexOf(cards[+y.dataset.j]) + 1;
        y.querySelector("b").textContent = k || "";
        y.setAttribute("aria-pressed", String(!!k));
      });
      check.disabled = picked.length < cards.length;
    }));
    check.onclick = () => {
      const ok = right.filter((x, k) => picked[k] === x).length;
      countGame();
      root.innerHTML = `<div class="result ${ok / right.length >= 0.6 ? "pass" : "fail"} game-result" tabindex="-1"><p class="eyebrow">Sıralama bitti</p><h2>${ok}/${right.length} olay yerinde</h2>
          <div class="btn-row"><button class="btn ghost on-dark" type="button" id="tl-again">${n ? "Yeniden diz" : "Yeni tur"}</button><a class="btn ghost on-dark" href="#/sinavlar">Sınavlar</a></div></div>
        <h2>Doğru sıra</h2><ol class="tl-result">${right.map((x, k) => {
          const mine = picked.indexOf(x), sc = tlScene(x);
          return `<li><p><b class="tl-year">${esc(x.year)}</b> <b>${esc(x.name)}</b> ${mine === k ? `<span class="badge pass">Yerinde</span>` : `<span class="badge fail">Sen: ${mine + 1}. sıra</span>`}</p>
            <p>${esc(x.desc)}</p>${sc ? `<p class="hook"><b>Sahne:</b> ${esc(sc.kanca)} <a href="${esc(sc.href)}">Çizgi romanda gör</a></p>` : ""}${hookBox(x.id)}</li>`;
        }).join("")}</ol>`;
      root.querySelector("#tl-again").onclick = () => bindTimeline();
      root.querySelector(".result").focus();
    };
  }

  // ---- #/tur: hafıza evi turu ----------------------------------------------------------------------
  // Çizgi romanın odaları (şerit) sırayla gezilir: panel yazısız gelir, balon ve kanca hatırladıktan sonra açılır.
  function tourStops(u, room) {
    return u.seritler.filter((s) => !room || +s.id === room).flatMap((s) => s.paneller.map((p, i) => ({ s, p, i, at: `s${s.id}p${i + 1}` })));
  }
  const roomName = (s) => s.baslik.split(":")[0];
  function tourPick(query) {
    const list = COURSES.filter((c) => ((CIZGI()[c.slug] || {}).uniteler || []).length);
    const c = list.find((x) => x.slug === query.ders) || list[0];
    if (!c) return { list };
    const us = CIZGI()[c.slug].uniteler, u = us.find((x) => x.unite === +query.unite) || us[0];
    const room = query.oda === "0" ? 0 : +(u.seritler.find((s) => +s.id === +query.oda) || u.seritler[0]).id;
    return { list, c, us, u, room };
  }
  function viewTour(query) {
    const { list, c, us, u, room } = tourPick(query);
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Hafıza Evi Turu</p><p class="eyebrow">Hafıza</p><h1>Hafıza Evi Turu</h1>`;
    if (!c) return `${head}<p class="muted">Çizgi roman paketi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    const at = (n, o) => `#/tur?ders=${c.slug}&unite=${n}&oda=${o}`;
    return `${head}<p class="lead muted">Odaları sırayla gez. Her durakta sahne yazısız gelir: burada ne olduğunu ve neyi hatırlattığını söyle, sonra aç.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/tur?ders=${x.slug}`, x === c, esc(x.subject))).join("")}</div>
      <div class="chip-row filter-row">${us.map((x) => chipLink(at(x.unite, x.seritler[0].id), x === u, `Ünite ${x.unite}`)).join("")}</div>
      <div class="chip-row filter-row">${u.seritler.map((s) => chipLink(at(u.unite, s.id), +s.id === room, `${s.id}. ${esc(roomName(s))}`)).join("")}${chipLink(at(u.unite, 0), !room, "Bütün ev")}</div>
      <p class="muted small">Bu üniteyi henüz okumadıysan önce <a href="#/course/${c.slug}/cizgi/${u.unite}">çizgi romanını oku</a>.</p>
      <div id="tur-root"></div>`;
  }
  function bindTour(query) {
    const root = document.getElementById("tur-root");
    if (!root) return;
    const { c, us, u, room } = tourPick(query), hl = czHighlighter(u);
    const href = (x) => `#/course/${c.slug}/cizgi/${u.unite}?p=${x.at}`;
    const walk = (stops) => {
      const missed = [];
      let i = 0;
      const stop = () => {
        const x = stops[i], next = stops[i + 1];
        root.innerHTML = `<div class="q"><p class="rev-k" id="tur-at" tabindex="-1">${esc(roomName(x.s))} · Durak ${i + 1}/${stops.length}</p>
          <img class="cz-game-img" src="${esc(x.p.gorsel)}" alt="${esc(x.p.sahne)}" width="768" height="1029" decoding="async">
          <div id="tur-open" aria-live="polite"><p><b>Burada ne oluyor, sana neyi hatırlatıyor?</b></p>
          <div class="btn-row"><button class="btn" type="button" id="tur-show">Söyledim, aç</button></div></div></div>`;
        if (next) new Image().src = next.p.gorsel;
        root.querySelector("#tur-show").onclick = () => {
          root.querySelector("#tur-open").innerHTML = `${czBalsHtml(x.p, hl)}<p class="hook"><b>Hafıza kancası:</b> ${hl(x.p.kanca)} <span class="muted small">Kitap s. ${esc(x.p.sayfa)}</span></p>
            <div class="btn-row" role="group" aria-label="Hatırladın mı?"><button class="btn" type="button" data-ok="1">Hatırladım</button><button class="btn ghost" type="button" data-ok="0">Hatırlamadım</button></div>`;
          root.querySelectorAll("[data-ok]").forEach((b) => (b.onclick = () => {
            if (b.dataset.ok === "0") missed.push(x);
            i++;
            if (next) { stop(); root.querySelector("#tur-at").focus({ preventScroll: true }); root.scrollIntoView({ block: "start" }); } else finish();
          }));
          root.querySelector("[data-ok]").focus({ preventScroll: true });
        };
      };
      const finish = () => {
        countGame();
        const ok = stops.length - missed.length, k = u.seritler.findIndex((s) => +s.id === room), after = room ? u.seritler[k + 1] : null;
        root.innerHTML = `<div class="result ${ok / stops.length >= 0.6 ? "pass" : "fail"} game-result" tabindex="-1"><p class="eyebrow">Tur bitti</p><h2>${ok}/${stops.length} durak aklında</h2>
            <div class="btn-row">${missed.length ? `<button class="btn ghost on-dark" type="button" id="tur-missed">Takıldıklarını yeniden gez</button>` : ""}${after ? `<a class="btn ghost on-dark" href="#/tur?ders=${c.slug}&unite=${u.unite}&oda=${after.id}">Sonraki oda: ${esc(roomName(after))}</a>` : ""}<button class="btn ghost on-dark" type="button" id="tur-again">Baştan gez</button></div></div>
          ${missed.length ? `<h2>Takıldığın duraklar</h2><ul class="ok-list">${missed.map((x) => `<li><a href="${esc(href(x))}"><b>${esc(roomName(x.s))}, panel ${x.i + 1}</b><span>${esc(x.p.kanca)}</span></a></li>`).join("")}</ul>` : ""}`;
        if (missed.length) root.querySelector("#tur-missed").onclick = () => walk(missed);
        root.querySelector("#tur-again").onclick = () => walk(tourStops(u, room));
        root.querySelector(".result").focus();
      };
      stop();
    };
    walk(tourStops(u, room));
  }

  // ---- #/silinen: silinen sayfa --------------------------------------------------------------------
  // Metin bölüm panelinin "Ana çıkarımlar"ıdır. Her turda biraz daha silinir; silinen kelime sonraki turda da siliktir.
  // Son turda yalnız başlıklar kalır, öğrenci metni yazar; yazdığı metin saklanmaz.
  const ERASE_SHARE = [0, 0.25, 0.5, 0.75, 1];
  const eraseText = (slug, n) => ((((INTERACTIVE()[slug] || {}).chapters || {})[String(n)] || {}).takeaways || []).filter((x) => x.t && x.d);
  // [öndeki noktalama, kelime, sondaki noktalama]; noktalama yerinde kalır.
  const eraseWords = (d) => String(d).split(/\s+/).filter(Boolean).map((w) => /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}\p{M}]*)$/u.exec(w).slice(1));
  // Silinme sırası: önce anlam taşıyan uzun kelimeler, en son "ve", "ile" gibi kısalar.
  function eraseOrder(words) {
    const ids = shuffle(words.map((w, i) => i).filter((i) => words[i][1]));
    return ids.filter((i) => words[i][1].length > 3).concat(ids.filter((i) => words[i][1].length <= 3));
  }
  // Ekler farklı olabilir ("Ankara'da", "Ankara"): ilk 5 harf karşılaştırılır. Arap harfli kelimede norm() boş kalır.
  const eraseStem = (w) => (norm(String(w).replace(/['’].*$/, "")) || String(w)).slice(0, 5);
  const eraseKey = (w) => w.length > 3 || /[\d\u0600-\u06ff]/.test(w);
  function eraseCheck(d, mine) {
    const said = new Set(eraseWords(mine).map((w) => eraseStem(w[1])));
    return eraseWords(d).map(([a, w, b]) => ({ a, w, b, key: eraseKey(w), hit: eraseKey(w) && said.has(eraseStem(w)) }));
  }
  function erasePick(query) {
    const list = COURSES.filter((c) => c.chapters.some((ch, i) => eraseText(c.slug, i + 1).length));
    const c = list.find((x) => x.slug === query.ders) || list[0];
    const ns = c ? c.chapters.map((ch, i) => i + 1).filter((k) => eraseText(c.slug, k).length) : [];
    return { list, c, ns, n: ns.includes(+query.unite) ? +query.unite : ns[0] };
  }
  function viewErase(query) {
    const { list, c, ns, n } = erasePick(query);
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Silinen Sayfa</p><p class="eyebrow">Hafıza</p><h1>Silinen Sayfa</h1>`;
    if (!c) return `${head}<p class="muted">Bölüm özetleri yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Özeti oku; her turda biraz daha silinir. Boşlukları aklından tamamla. Beşinci turda yalnız başlıklar kalır ve metni sen yazarsın.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/silinen?ders=${x.slug}`, x === c, esc(x.subject))).join("")}</div>
      <div class="chip-row filter-row">${ns.map((k) => chipLink(`#/silinen?ders=${c.slug}&unite=${k}`, k === n, `${k}. bölüm`)).join("")}</div>
      <h2><a href="#/course/${c.slug}/chapter/${n}">${esc(c.chapters[n - 1].title)}</a></h2>
      <div id="sil-root"></div>`;
  }
  function bindErase(query) {
    const root = document.getElementById("sil-root");
    if (!root) return;
    const { c, n } = erasePick(query), last = ERASE_SHARE.length - 1;
    const items = eraseText(c.slug, n).map((x) => { const words = eraseWords(x.d); return { ...x, words, order: eraseOrder(words) }; });
    const top = () => { root.querySelector("#sil-at").focus({ preventScroll: true }); root.scrollIntoView({ block: "start" }); };
    const bar = (r) => `<p class="rev-k" id="sil-at" tabindex="-1">Tur ${r + 1}/${last + 1}</p>`;
    const read = (r) => {
      root.innerHTML = `<div class="q">${bar(r)}${items.map((x) => {
        const gone = new Set(x.order.slice(0, Math.round(x.order.length * ERASE_SHARE[r])));
        return `<h3>${txtPlain(x.t)}</h3><p class="sil-text">${x.words.map(([a, w, b], i) => esc(a) + (gone.has(i) ? `<button type="button" class="sil-gap" data-w="${esc(w)}" style="min-width:${Math.min(w.length, 14)}ch" aria-label="Silinen kelimeyi göster"></button>` : txtPlain(w)) + esc(b)).join(" ")}</p>`;
      }).join("")}
        ${r ? `<p class="muted small">Takılırsan boşluğa dokun, kelime görünür.</p>` : ""}
        <div class="btn-row"><button class="btn" type="button" id="sil-next">${r + 1 === last ? "Hepsini sil, ben yazacağım" : "Okudum, biraz sil"}</button></div></div>`;
      root.querySelectorAll(".sil-gap").forEach((b) => (b.onclick = () => { b.outerHTML = `<mark class="sil-seen">${txtPlain(b.dataset.w)}</mark>`; }));
      root.querySelector("#sil-next").onclick = () => { if (r + 1 === last) write(); else read(r + 1); top(); };
    };
    const write = () => {
      sessionBegin(); // yeni sürüm gelirse sayfa yazının ortasında yenilenmesin
      root.innerHTML = `<div class="q">${bar(last)}<p class="muted">Kendi cümlelerinle yaz; kelimesi kelimesine aynı olması gerekmez.</p>
        ${items.map((x, i) => `<h3 id="sil-h${i}">${txtPlain(x.t)}</h3><textarea class="tl-in" rows="3" maxlength="1000" aria-labelledby="sil-h${i}"></textarea>`).join("")}
        <div class="btn-row"><button class="btn" type="button" id="sil-check">Metinle karşılaştır</button></div></div>`;
      root.querySelector("#sil-check").onclick = () => done([...root.querySelectorAll("textarea")].map((t) => t.value));
    };
    const done = (mine) => {
      sessionEnd();
      countGame();
      const res = items.map((x, i) => eraseCheck(x.d, mine[i])), keys = res.flat().filter((w) => w.key), hit = keys.filter((w) => w.hit).length;
      root.innerHTML = `<div class="result pass game-result" id="sil-at" tabindex="-1"><p class="eyebrow">Sayfa tamamlandı</p><h2>${hit}/${keys.length} kelime metinle ortak</h2>
          <div class="btn-row"><button class="btn ghost on-dark" type="button" id="sil-again">Baştan başla</button><a class="btn ghost on-dark" href="#/sinavlar">Sınavlar</a></div></div>
        <p class="muted small">Sayı yalnız ortak kelimeleri gösterir, not değildir. Asıl ölçü anlam: aşağıda kendi yazdığını metinle karşılaştır. İşaretli kelimeler sende de var.</p>
        ${items.map((x, i) => `<h3>${txtPlain(x.t)}</h3><p class="sil-text">${res[i].map((w) => esc(w.a) + (w.hit ? `<mark class="sil-seen">${txtPlain(w.w)}</mark>` : txtPlain(w.w)) + esc(w.b)).join(" ")}</p>
          <p class="hook"><b>Sen:</b> ${mine[i].trim() ? txtPlain(mine[i].trim()) : "boş bıraktın"}</p>`).join("")}`;
      root.querySelector("#sil-again").onclick = () => { read(0); top(); };
      top();
    };
    read(0);
  }

  // ---- #/kok (Kök Ailesi): bir kökten türeyen kelimeler (data/<slug>/kokler.json) -----------
  // Turda 4 aile, her birinden 3 kelime: kelimenin kalıbı, kalıptan kelime, yine kalıp sorulur.
  const ROOT_FAMS = 4;
  const rootCourse = () => COURSES.find((c) => c.kokler);
  const rootWord = (u) => `${u.tr} ${u.ar}`;
  function rootSteps(d) {
    const by = Object.fromEntries(d.kaliplar.map((k) => [k.ad, k])), name = (k) => `${k.ad} ${k.ar}`;
    return shuffle(d.aileler.slice()).slice(0, ROOT_FAMS).flatMap((a) => shuffle(a.uyeler.slice()).slice(0, 3).map((u, i) => {
      const k = by[u.kalip], word = i === 1;
      // Çeldiriciler önce aynı aileden gelir: kök aynı kalınca ayırt eden yalnız kalıptır.
      const kin = shuffle(a.uyeler.filter((x) => x !== u)).slice(0, 3);
      const wrong = word ? kin.map(rootWord)
        : kin.map((x) => by[x.kalip]).concat(shuffle(d.kaliplar.filter((x) => x !== k && !kin.some((y) => y.kalip === x.ad)))).slice(0, 3).map(name);
      const right = word ? rootWord(u) : name(k), opts = shuffle([right, ...wrong]);
      return {
        kicker: `${word ? "Kelimeyi türet" : "Kalıbı bul"} · kök ${txtPlain(a.kok)} (${esc(a.okunus)})`,
        stem: word ? `“${a.anlam}” kökünü ${name(k)} kalıbına dök (${k.islev}). Hangi kelime çıkar?` : `${rootWord(u)}: ${u.anlam}. Bu kelimenin kalıbı hangisi?`,
        href: `#/course/${rootCourse().slug}/chapter/${k.bolum}`, opts, right: opts.indexOf(right),
      };
    }));
  }
  function viewRoots() {
    const c = rootCourse();
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Kök Ailesi</p><p class="eyebrow">Osmanlı Türkçesi</p><h1>Kök Ailesi</h1>`;
    if (!c) return `${head}<p class="muted">Kök listesi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Aynı üç harften bir aile dolusu kelime çıkar: kâtib, mektûb, mekteb. Kalıbı tanırsan ilk kez gördüğün kelimenin de anlamını çıkarırsın.</p>
      <div id="kok-root"></div>
      <h2>Aileler</h2><p class="muted small">Önce turu çöz, sonra buradan bak.</p>
      ${c.kokler.aileler.map((a) => `<details class="kok-fam"><summary><b>${txtPlain(a.kok)}</b> ${esc(a.okunus)} · ${esc(a.anlam)} (${a.uyeler.length})</summary><ul>${a.uyeler.map((u) => `<li>${txtPlain(rootWord(u))}: ${esc(u.anlam)} <span class="muted small">${esc(u.kalip)}</span></li>`).join("")}</ul></details>`).join("")}`;
  }
  function bindRoots() {
    const root = document.getElementById("kok-root");
    if (!root) return;
    const start = () => runSteps(root, rootSteps(rootCourse().kokler), { name: "Kök Ailesi", again: start, plain: true });
    start();
  }

  // ---- #/once (Önce Yanıl): bölümü okumadan 3 tahmin -----------------------------------------
  // Sorular bölüm panelinin kendi testidir. Tahmin karta, istatistiğe ve yedeğe yazılmaz: okunmamış
  // bölümün yanlışı hata değildir. Sayfa kapanana kadar bellekte durur; cevap bölümün sonunda açılır.
  const PRE_N = 3, preGuess = new Map();
  const preQuiz = (slug, n) => (((((INTERACTIVE()[slug] || {}).chapters || {})[n] || {}).quiz) || []).slice(0, PRE_N);
  const preChapters = (c) => c.chapters.map((ch, i) => i + 1).filter((n) => preQuiz(c.slug, n).length === PRE_N);
  function prePick(query) {
    const list = COURSES.filter((c) => preChapters(c).length);
    const c = list.find((x) => x.slug === query.ders) || list[0], ns = c ? preChapters(c) : [], read = c ? readSet(c.slug) : new Set();
    return { list, c, ns, n: ns.includes(+query.unite) ? +query.unite : ns.find((k) => !read.has(k)) || ns[0] };
  }
  function viewPre(query) {
    const { list, c, ns, n } = prePick(query);
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Önce Yanıl</p><p class="eyebrow">Okumadan önce</p><h1>Önce Yanıl</h1>`;
    if (!c) return `${head}<p class="muted">Bölüm soruları yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Bölümü okumadan üç soruya tahmin ver. Bilmemen normal: yanlış tahmin bile okurken dikkatini doğru yere çeker. Cevaplar bölümün sonunda açılır.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/once?ders=${x.slug}`, x === c, esc(x.subject))).join("")}</div>
      <div class="chip-row filter-row">${ns.map((k) => chipLink(`#/once?ders=${c.slug}&unite=${k}`, k === n, `${k}. bölüm`)).join("")}</div>
      <h2>${esc(c.chapters[n - 1].title)}</h2>
      ${readSet(c.slug).has(n) ? `<p class="muted small">Bu bölümü okumuşsun. Önce Yanıl, okumadığın bölümde daha çok işe yarar.</p>` : ""}
      <div id="once-root"></div>`;
  }
  function bindPre(query) {
    const root = document.getElementById("once-root");
    if (!root) return;
    const { c, n } = prePick(query), qs = preQuiz(c.slug, n), picks = [];
    const ask = () => {
      const i = picks.length, q = qs[i];
      root.innerHTML = `<div class="q rev-card"><p class="rev-k" id="once-at" tabindex="-1">Tahmin ${i + 1}/${qs.length}</p><p class="rev-ans rev-stem" id="once-ask">${txt(q.q)}</p>
        <div class="rev-opts" role="group" aria-labelledby="once-ask">${q.options.map((o, j) => `<button class="rev-opt" type="button" data-j="${j}"><b>${LETTERS[j]}</b><span>${txtPlain(o)}</span></button>`).join("")}</div></div>`;
      typeset(root);
      root.querySelectorAll(".rev-opt").forEach((b) => (b.onclick = () => {
        picks.push(+b.dataset.j);
        if (picks.length < qs.length) ask(); else done();
        root.querySelector("#once-at").focus();
      }));
    };
    const done = () => {
      countGame();
      preGuess.set(`${c.slug}:${n}`, picks);
      root.innerHTML = `<div class="q"><p class="rev-k" id="once-at" tabindex="-1">Üç tahmin tamam</p><h3>Şimdi oku ve bunların cevabını ara</h3>${preListHtml(qs, picks)}
        <div class="btn-row"><a class="btn" href="#/course/${c.slug}/chapter/${n}">Bölümü oku</a></div></div>`;
      typeset(root);
    };
    ask();
  }
  const preListHtml = (qs, picks) => `<ul class="rev-missed">${qs.map((q, i) => `<li><p>${txt(q.q)}</p><p class="muted small">Tahminin: ${txt(q.options[picks[i]])}</p></li>`).join("")}</ul>`;
  // Bölüm sayfasının başı: tahmin verildiyse aranacak sorular, verilmediyse ve bölüm okunmadıysa davet.
  function preTopHtml(c, n) {
    const qs = preQuiz(c.slug, n), picks = preGuess.get(`${c.slug}:${n}`);
    if (qs.length < PRE_N) return "";
    if (picks) return `<section class="hook" data-noprint><h2>Okurken bunların cevabını ara</h2>${preListHtml(qs, picks)}</section>`;
    return readSet(c.slug).has(n) ? "" : `<div class="g-strip" data-noprint><span>Okumadan önce üç tahmin ver, dikkatin toplansın:</span><a class="btn ghost sm-mini" href="#/once?ders=${c.slug}&unite=${n}">Önce Yanıl</a></div>`;
  }
  function preEndHtml(c, n) {
    const qs = preQuiz(c.slug, n), picks = preGuess.get(`${c.slug}:${n}`);
    if (!picks) return "";
    return `<details class="q" data-noprint><summary>Önce Yanıl tahminlerinin cevaplarını aç</summary><ul class="rev-missed">${qs.map((q, i) => `<li><p>${txt(q.q)}</p><p><b>${txt(q.options[q.answer])}</b> <span class="muted">${picks[i] === q.answer ? "(tahminin doğruydu)" : `(tahminin: ${txt(q.options[picks[i]])})`}</span></p><p class="small">${txt(q.why || "")}</p></li>`).join("")}</ul></details>`;
  }

  // ---- #/anlat (Nuri Hoca'ya Anlat): konuyu kendi cümlenle yaz, eksik kavramları gör ---------
  // Kavramlar bölüm panelinin `concepts` listesidir. Yalnız kavramın adı aranır; anlatılanın doğruluğu
  // ölçülmez ve sayfa bunu söyler. Yazılan metin saklanmaz, hiçbir yere gönderilmez.
  const TELL_MIN = 4;
  // "Tef'îl" ile "tefil" aynı sayılır; "-i", "-yı" tamlama ekleri kavramın parçası değildir.
  const tellWords = (s) => tokenize(String(s).replace(/['’‘`]/g, "").replace(/-y?[ıiuüIİUÜ](?=[\s)]|$)/g, " "));
  // Kısa kelimede yalnız kendisi ya da çekim eki kabul edilir: "nas" kavramı "nasıl" ile sayılmaz.
  const TELL_SUFFIX = /^(([yns]?[aeiou](n|m|ni|na|ne|nda|nde|ndan|nden)?)|(l[ae]r.*)|([dt][ae]n?))$/;
  function tellHit(word, said) {
    if (word.length > 3) { const stem = word.slice(0, 5); return said.some((w) => w.startsWith(stem)); }
    return said.some((w) => w === word || (word.length === 3 && w.startsWith(word) && TELL_SUFFIX.test(w.slice(3))));
  }
  // [{ t, d, ways: [[kelime]] }]: ways, kavramı saydıran adlardır. "Şedde (…)" gibi ayraç içi ikinci ad da
  // sayılır; aynı ad iki kavramda geçiyorsa ("Dil (Ergin)", "Dil (Bangoğlu)") ayraç içi de aranır.
  function tellTerms(slug, n) {
    const list = ((((INTERACTIVE()[slug] || {}).chapters || {})[n] || {}).concepts || []).filter((k) => k.term && k.def).map((k) => {
      const m = /^(.*?)\s*\((.*)\)\s*$/.exec(k.term) || [0, k.term.replace(/\([^)]*\)/g, " "), ""];
      return { t: k.term, d: k.def, main: tellWords(m[1]), par: /^\s*-/.test(m[2]) ? [] : tellWords(m[2]) };
    });
    const count = (key, x) => list.filter((y) => y[key].join(" ") === x[key].join(" ")).length;
    return list.map((x) => ({ t: x.t, d: x.d, ways: x.par.length && count("main", x) > 1 ? [x.main.concat(x.par)]
      : x.par.length && count("par", x) === 1 && x.par.join("").length > 3 ? [x.main, x.par] : [x.main] })).filter((x) => x.ways[0].length);
  }
  function tellCheck(terms, text) {
    const said = tellWords(text);
    return terms.map((x) => ({ ...x, hit: x.ways.some((w) => w.every((k) => tellHit(k, said))) }));
  }
  const tellChapters = (c) => c.chapters.map((ch, i) => i + 1).filter((n) => tellTerms(c.slug, n).length >= TELL_MIN);
  function tellPick(query) {
    const list = COURSES.filter((c) => tellChapters(c).length);
    const c = list.find((x) => x.slug === query.ders) || list[0], ns = c ? tellChapters(c) : [];
    return { list, c, ns, n: ns.includes(+query.unite) ? +query.unite : ns[0] };
  }
  function viewTell(query) {
    const { list, c, ns, n } = tellPick(query);
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Nuri Hoca'ya Anlat</p><p class="eyebrow">Hafıza</p><h1>Nuri Hoca'ya Anlat</h1>`;
    if (!c) return `${head}<p class="muted">Bölüm kavramları yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Bölümü kitaba bakmadan, kendi cümlelerinle anlat. Anlatabildiğin şeyi öğrenmişsindir; eksik kalan kavramları hoca sana söyler.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/anlat?ders=${x.slug}`, x === c, esc(x.subject))).join("")}</div>
      <div class="chip-row filter-row">${ns.map((k) => chipLink(`#/anlat?ders=${c.slug}&unite=${k}`, k === n, `${k}. bölüm`)).join("")}</div>
      <h2>${esc(c.chapters[n - 1].title)}</h2>
      <div id="anlat-root"></div>`;
  }
  function bindTell(query) {
    const root = document.getElementById("anlat-root");
    if (!root) return;
    const { c, n } = tellPick(query), terms = tellTerms(c.slug, n);
    let counted = false;
    const write = (text) => {
      sessionBegin(); // yeni sürüm gelirse sayfa yazının ortasında yenilenmesin
      root.innerHTML = `<div class="q"><label class="rev-k" for="anlat-in">Nuri Hoca: “Bana bu bölümü anlat bakalım.”</label>
        <textarea class="tl-in" id="anlat-in" rows="9" maxlength="5000" placeholder="Bu bölümde…"></textarea>
        <p class="hf-fb" role="status"></p>
        <p class="muted small">Bölümde ${terms.length} anahtar kavram var. Yazdığın metin bu sayfadan çıkmaz ve saklanmaz.</p>
        <div class="btn-row"><button class="btn" type="button" id="anlat-ok">Anlattım, bak hocam</button></div></div>`;
      const box = root.querySelector("#anlat-in");
      box.value = text;
      if (text) box.focus();
      root.querySelector("#anlat-ok").onclick = () => {
        if (box.value.trim()) return show(box.value);
        root.querySelector(".hf-fb").textContent = "Önce birkaç cümle yaz; hatırladığın kadarı yeter.";
        box.focus();
      };
    };
    const show = (text) => {
      sessionEnd();
      if (!counted) { counted = true; countGame(); }
      const res = tellCheck(terms, text), hit = res.filter((x) => x.hit), miss = res.filter((x) => !x.hit);
      root.innerHTML = `<div class="result pass game-result" id="anlat-at" tabindex="-1"><p class="eyebrow">Nuri Hoca dinledi</p><h2>${hit.length}/${res.length} kavramı andın</h2>
          <div class="btn-row">${miss.length ? `<button class="btn ghost on-dark" type="button" id="anlat-more">Anlatmaya devam et</button>` : ""}<button class="btn ghost on-dark" type="button" id="anlat-new">Baştan anlat</button><a class="btn ghost on-dark" href="#/course/${c.slug}/chapter/${n}">Bölümü aç</a></div></div>
        <p class="muted small">Site yalnız kavramın adını arar; doğru anlatıp anlatmadığını ölçemez. Onu aşağıdaki tanımlarla kendin karşılaştır.</p>
        ${miss.length ? `<h3>“Şunları duymadım”</h3><p class="muted small">Önce ne olduğunu kendin söyle, sonra aç.</p>${miss.map(tellItem).join("")}` : `<p><b>Nuri Hoca:</b> “Aferin, hepsini andın.”</p>`}
        ${hit.length ? `<h3>Andıkların</h3>${hit.map(tellItem).join("")}` : ""}
        <h3>Senin anlatımın</h3><p class="hook anlat-text">${txtPlain(text.trim())}</p>`;
      const more = root.querySelector("#anlat-more");
      if (more) more.onclick = () => write(text);
      root.querySelector("#anlat-new").onclick = () => { write(""); root.querySelector("#anlat-in").focus(); };
      root.querySelector("#anlat-at").focus({ preventScroll: true });
      root.scrollIntoView({ block: "start" });
    };
    write("");
  }
  const tellItem = (x) => `<details class="kok-fam"><summary><b>${txtPlain(x.t)}</b></summary><p>${txt(x.d)}</p></details>`;

  // ---- #/ezan (Ezan Arası 5 Soru): günün beş vaktine bağlı kısa tekrar -------------------------
  // Site vakit hesaplamaz ve konum istemez: hangi vaktin arasında olduğunu öğrenci seçer.
  // Biten vakit günün kaydına ez0..ez4 = 1 yazılır; yedek birleşince iki cihazın vakitleri toplanır.
  const EZAN = ["Sabah", "Öğle", "İkindi", "Akşam", "Yatsı"], EZAN_N = 5;
  const ezanDay = (key) => EZAN.map((v, i) => !!(study.days[key] || {})["ez" + i]);
  // Sıra: vadesi gelen kartlar, açık hatalar, plan kapsamındaki yeni sorular, sonra kalanlar. Bugün cevaplanan
  // soru en sona kalır: yanlış yapılan kart hemen vadeye girer, yoksa her vakitte aynı beş soru dönerdi.
  function ezanPick() {
    const plan = activePlan(), slugs = new Set(studyCourses()), all = new Map([...questionBank()].filter(([, x]) => slugs.has(x.slug)));
    const scope = plan ? new Map([...all].filter(([id, x]) => inPlanScope(plan, x, id))) : all;
    const ids = (list) => list.filter(([id]) => all.has(id)).map(([id]) => id);
    const today = new Set(study.log.filter(([t]) => t >= dayStart(Date.now())).map(([, id]) => id));
    const list = [...new Set([...ids(dueCards().sort(dueOrder)), ...ids(openMistakes()), ...freshCandidates(EZAN_N, scope), ...freshCandidates(EZAN_N, all), ...shuffle([...all.keys()])])];
    return list.filter((id) => !today.has(id)).concat(list.filter((id) => today.has(id))).slice(0, EZAN_N);
  }
  function ezanRowHtml() {
    const done = ezanDay(todayKey()), n = done.filter(Boolean).length;
    const week = Array.from({ length: 7 }, (_, i) => ezanDay(dayKey(addDays(Date.now(), -i))).filter(Boolean).length);
    return `<div class="btn-row">${EZAN.map((v, i) => `<button class="btn${done[i] ? " ghost" : ""}" type="button" data-ezan="${i}">${done[i] ? "✓ " : ""}${v}${done[i] ? `<span class="sr-only"> tamamlandı</span>` : ""}</button>`).join("")}</div>
      <p class="muted small">Bugün ${n}/${EZAN.length} vakit${n === EZAN.length ? ". Beş vaktin beşi de tamam!" : ""} · Son 7 günde ${week.reduce((a, b) => a + b, 0)}/${7 * EZAN.length}</p>`;
  }
  function viewEzan() {
    const head = `<p class="crumbs"><a href="#/calisma">Çalışma</a> / Ezan Arası</p><p class="eyebrow">Alışkanlık</p><h1>Ezan Arası 5 Soru</h1>`;
    if (!questionBank().size) return `${head}<p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Her vakit namazından sonra yalnız 5 soru. Zaten var olan bir alışkanlığa bağlanan tekrar unutulmaz; gün sonunda 25 soru eder.</p>
      <div id="ezan-row">${ezanRowHtml()}</div>
      <p class="muted small">Vaktini seç, sorular başlasın. Site ezan saatini hesaplamaz ve konumunu istemez. Önce tekrarı gelenler, sonra yanlışların, sonra yeni sorular gelir.</p>
      <div id="session" data-mode="ezan" data-course="" hidden></div>`;
  }
  function bindEzan() {
    const row = document.getElementById("ezan-row"), s = document.getElementById("session");
    if (!row || !s) return;
    const paint = () => {
      row.innerHTML = ezanRowHtml();
      row.querySelectorAll("[data-ezan]").forEach((b) => (b.onclick = () => {
        s.dataset.vakit = b.dataset.ezan;
        s.dataset.ids = ezanPick().join(",");
        s.hidden = false;
        row.hidden = true; // oturum bitmeden başka vakit başlatılmaz
        runSession(s);
        s.scrollIntoView({ block: "start" });
      }));
    };
    s.addEventListener("session-done", () => {
      dayRec(todayKey())["ez" + s.dataset.vakit] = 1;
      saveStudy();
      paint();
      row.hidden = false;
    });
    paint();
  }

  // ---- #/yuruyus (Yürüyüş Sınavı): soru sesli okunur, 5 saniye susulur, cevap söylenir ----------
  // Ekrana bakılmadığı için yalnız şıksız cevaplanabilen sorular girer: revPool'un tek doğrulu kökleri,
  // Arap harfi ve "aşağıdaki kelimelerden hangisi…" gibi listeye bakmayı gerektiren kök olmadan.
  const WALK_COUNTS = [10, 20, 40], WALK_THINK = 5000, WALK_GAP = 1500, WALK_ANS = 120;
  const WALK_SKIP = /l[ae]rd[ae]n hangisi(?!dir)|hangiler|alti cizili|dortlu|metinde|parcada/;
  function walkOk(x) {
    const s = norm(x.stem), ota = (t) => t.search(OTA_RUN) >= 0;
    return !x.loose && x.ansText.length <= WALK_ANS && !ota(x.stem) && !ota(x.ansText) && !WALK_SKIP.test(s)
      && (!s.includes("asag") || /asagidakilerden hangisidir[ .]*$/.test(s));
  }
  // Yazı → söz: görülmeyen listeden söz edilmez, kısaltma ve işaretler okunur hâle gelir.
  function walkSay(s) {
    return sayText(String(s).replace(/\u00ad/g, "").replace(/aşağıdakilerden hangisidir/gi, "hangisidir")
      .replace(/\bHz\./g, "Hazreti").replace(/(?<=\s)b\.(?=\s\p{Lu})/gu, "bin")
      .replace(/(\d)\s*[-–]\s*(?=\d)/g, "$1 ").replace(/(\d)['’‘](?=\p{L})/gu, "$1 ").replace(/-?\s*>/g, ",").replace(/\s[-–]\s/g, ", ")
      .replace(/\.{3,}|…|_{2,}/g, " boşluk ").replace(/[/~*$]/g, " ").replace(/\(\s*\)/g, " ")).replace(/\s+([,.?])/g, "$1").replace(/\s+/g, " ").trim();
  }
  const walkPool = (slug) => revPool(slug).filter(walkOk);
  const walkCourses = () => COURSES.filter((c) => walkPool(c.slug).length >= WALK_COUNTS[0]);
  // Önce açık hatalar, sonra karışık.
  function walkPick(slug, n) {
    const bad = (x) => ((study.cards[x.id] || {}).ok === false ? 1 : 0);
    return shuffle(walkPool(slug).slice()).sort((a, b) => bad(b) - bad(a)).slice(0, n);
  }
  function walkArgs(query) {
    const list = walkCourses();
    return { list, c: list.find((x) => x.slug === query.ders) || list[0], n: WALK_COUNTS.includes(+query.n) ? +query.n : WALK_COUNTS[0] };
  }
  function viewWalk(query) {
    const head = `<p class="crumbs"><a href="#/sinavlar">Sınavlar</a> / Yürüyüş Sınavı</p><p class="eyebrow">Hafıza</p><h1>Yürüyüş Sınavı</h1>`;
    if (!("speechSynthesis" in window)) return `${head}<p class="muted">Bu tarayıcı sesli okumayı desteklemiyor. Bölümlerin sesli ders kayıtlarını dinleyebilirsin.</p>`;
    const { list, c, n } = walkArgs(query);
    if (!c) return `${head}<p class="muted">Soru arşivi yüklenemedi. İnternete bağlanınca sayfayı yenile.</p>`;
    return `${head}<p class="lead muted">Soru sesli okunur, 5 saniye susar, sonra cevabı söyler. Ekrana bakman gerekmez: susunca cevabı içinden ya da sesli söyle.</p>
      <div class="chip-row filter-row">${list.map((x) => chipLink(`#/yuruyus?ders=${x.slug}&n=${n}`, x === c, esc(x.subject))).join("")}</div>
      <div class="chip-row filter-row">${WALK_COUNTS.map((k) => chipLink(`#/yuruyus?ders=${c.slug}&n=${k}`, k === n, `${k} soru`)).join("")}</div>
      <div id="walk-root"></div>
      <p class="muted small">Okuma sürerken ekran açık tutulur; ekranı kilitlersen çoğu telefonda ses durur. Yolda trafiği duyacak kadar kıs.</p>`;
  }
  let walk = null;
  // Sayfa değişince router çağırır: ses, sayaç ve ekran kilidi bırakılır.
  function walkStop() {
    if (!walk) return;
    walkHush();
    walk = null;
  }
  function walkHush() {
    walk.tok++;
    walk.on = false;
    clearTimeout(walk.timer);
    walk.timer = 0;
    speechSynthesis.cancel();
    sessionEnd();
    walkLock(false);
  }
  async function walkLock(on) {
    const w = walk;
    try {
      if (on && !w.lock && navigator.wakeLock) {
        const l = await navigator.wakeLock.request("screen");
        if (walk !== w || !w.on || w.lock) { l.release(); return; } // beklerken durduruldu
        w.lock = l;
        l.addEventListener("release", () => { if (w.lock === l) w.lock = null; });
      } else if (!on && w.lock) { const l = w.lock; w.lock = null; await l.release(); }
    } catch (e) { /* desteklenmiyor ya da pil tasarrufu */ }
  }
  function walkSpeak(text, then) {
    const w = walk, tok = w.tok, parts = listenChunks(text);
    // Söz nesneleri w.us'ta tutulur: bazı tarayıcılar bırakılan nesnenin onend'ini hiç çağırmaz.
    w.us = parts.map((t, j) => {
      const u = new SpeechSynthesisUtterance(t);
      u.lang = speechTag(courseLang(w.slug));
      u.rate = study.lrate || 1;
      try { u.voice = w.voice; } catch (e) { /* yalnız dil ile oku */ }
      if (j === parts.length - 1) u.onend = () => { if (walk === w && w.tok === tok) then(); };
      u.onerror = (e) => {
        if (walk !== w || w.tok !== tok) return;
        walkHush();
        walkPaint();
        if (e.error && e.error !== "interrupted" && e.error !== "canceled") showToast("Okuma durdu. Devam et düğmesine dokun.");
      };
      return u;
    });
    w.us.forEach((u) => speechSynthesis.speak(u));
    if (speechSynthesis.paused) speechSynthesis.resume();
  }
  function walkWait(ms, then) {
    const w = walk, tok = w.tok;
    w.timer = setTimeout(() => { w.timer = 0; if (walk === w && w.tok === tok) then(); }, ms);
  }
  function walkAsk() {
    const w = walk;
    if (w.i >= w.list.length) return walkDone();
    const x = w.list[w.i];
    w.tok++;
    clearTimeout(w.timer);
    speechSynthesis.cancel();
    w.on = true;
    w.step = "soru";
    walkPaint();
    walkSpeak(`${w.i + 1}. soru. ${walkSay(x.stem)}`, () => {
      w.step = "sus";
      walkPaint();
      walkWait(WALK_THINK, () => {
        w.step = "cevap";
        w.heard = Math.max(w.heard, w.i + 1);
        if (w.heard === 5) countGame(); // yarıda bırakılan yürüyüş de çalışmadır
        walkPaint();
        walkSpeak(`Cevap: ${walkSay(x.ansText)}`, () => walkWait(WALK_GAP, () => { w.i++; walkAsk(); }));
      });
    });
  }
  async function walkStart() {
    const w = walk;
    if (typeof lis !== "undefined" && lis && lis.playing) lisStop();
    if (!w.voice) {
      const lang = courseLang(w.slug), vs = await voicesReady(1500);
      if (walk !== w || w.on) return;
      w.voice = pickVoice(vs, lang);
      if (!w.voice) return showToast(`Bu cihazda ${langName(lang)} okuma sesi bulunamadı.`, "Nasıl eklerim?", () => { location.hash = "#/ses"; });
    }
    sessionBegin(); // yeni sürüm gelirse sayfa yürüyüşün ortasında yenilenmesin
    walkAsk();
    walkLock(true);
  }
  function walkPaint() {
    const w = walk, root = document.getElementById("walk-root");
    if (!root) return;
    const x = w.list[w.i], fresh = !w.on && !w.i && !w.step;
    const info = !w.on ? (fresh ? "Hazır" : "Duraklatıldı") : { soru: "Soru okunuyor", sus: "Sıra sende: 5 saniye", cevap: "Cevap" }[w.step];
    const had = root.contains(document.activeElement) && document.activeElement.dataset.walk;
    root.innerHTML = `<div class="q walk"><p class="rev-k">${w.i + 1}/${w.list.length} · ${info}</p>
      ${fresh ? `<p>Kulaklığını tak, Başlat'a dokun ve yürü.</p>` : `<div class="qt">${txtPlain(x.stem)}</div>${w.step === "cevap" ? `<p><b>Cevap:</b> ${txtPlain(x.ansText)}</p>` : ""}`}
      <div class="btn-row"><button class="btn" type="button" data-walk="play">${w.on ? "Duraklat" : fresh ? "Başlat" : "Devam et"}</button>
        ${fresh ? "" : `<button class="btn ghost" type="button" data-walk="next">Sonraki soru</button>`}
        <button class="btn ghost" type="button" data-walk="rate" aria-label="Okuma hızı">${String(study.lrate || 1).replace(".", ",")}×</button>
        ${w.heard ? `<button class="btn ghost" type="button" data-walk="end">Bitir</button>` : ""}</div></div>`;
    const act = {
      play: () => { if (w.on) { walkHush(); walkPaint(); } else walkStart(); },
      next: () => { w.i++; if (w.i >= w.list.length) walkDone(); else if (w.on) walkAsk(); else { w.step = "soru"; walkPaint(); } },
      rate: () => { study.lrate = LISTEN_RATES[(LISTEN_RATES.indexOf(study.lrate || 1) + 1) % LISTEN_RATES.length]; saveStudy(); if (w.on) walkAsk(); else walkPaint(); },
      end: () => walkDone(),
    };
    root.querySelectorAll("[data-walk]").forEach((b) => (b.onclick = act[b.dataset.walk]));
    const again = had && root.querySelector(`[data-walk="${had}"]`);
    if (again) again.focus({ preventScroll: true });
  }
  // Sitenin duymadığı cevap doğru sayılmaz; öğrenci yalnız bilemediklerini hata listesine ekler.
  function walkDone() {
    const w = walk, root = document.getElementById("walk-root");
    walkHush();
    if (!root) return;
    const list = w.list.slice(0, w.heard);
    root.innerHTML = `<div class="result pass game-result" id="walk-at" tabindex="-1"><p class="eyebrow">Yürüyüş bitti</p><h2>${list.length} soru dinledin</h2>
        <div class="btn-row"><button class="btn ghost on-dark" type="button" id="walk-again">Yeni yürüyüş</button><a class="btn ghost on-dark" href="#/hatalar">Hatalarım</a></div></div>
      ${list.length ? `<p class="muted small">Site seni duymadı, bu yüzden not vermez. Bilemediklerini işaretle; Hatalarım'a ve tekrara eklensin.</p>` : ""}
      ${list.map((x, i) => `<div class="q"><div class="qt">${txtPlain(x.stem)}</div><p><b>Cevap:</b> ${txtPlain(x.ansText)}</p>
        <div class="btn-row"><button class="btn ghost sm-mini" type="button" data-walk-miss="${i}">Bilemedim</button><a class="btn ghost sm-mini" href="${esc(x.href)}">Soruya git</a></div></div>`).join("")}`;
    root.querySelectorAll("[data-walk-miss]").forEach((b) => (b.onclick = () => {
      recordAnswer(list[+b.dataset.walkMiss].id, false, 1, "exam");
      b.disabled = true;
      b.textContent = "✓ Hatalarım'a eklendi";
      paintStudyBadges();
    }));
    root.querySelector("#walk-again").onclick = () => { walkNew(w.slug, w.n); root.scrollIntoView({ block: "start" }); };
    root.querySelector("#walk-at").focus({ preventScroll: true });
    root.scrollIntoView({ block: "start" });
  }
  function walkNew(slug, n) {
    walk = { slug, n, list: walkPick(slug, n), i: 0, heard: 0, step: "", on: false, tok: 0, timer: 0, lock: null, voice: null, us: [] };
    walkPaint();
  }
  function bindWalk(query) {
    if (!document.getElementById("walk-root")) return;
    const { c, n } = walkArgs(query);
    walkNew(c.slug, n);
  }
  // Ekran kapanıp açıldıysa kilit yeniden istenir; ses kesilmişse aynı soru baştan okunur.
  document.addEventListener("visibilitychange", () => {
    if (!walk || !walk.on || document.visibilityState !== "visible") return;
    walkLock(true);
    setTimeout(() => { if (walk && walk.on && !walk.timer && !speechSynthesis.speaking) walkAsk(); }, 400);
  });
  // ---- yönlendirici ---------------------------------------------------------------
  function parseLoc() {
    // "##/..." biçimindeki eski kalıcı linkler de açılsın diye baştaki tüm # işaretleri atılır.
    const raw = location.hash.replace(/^#+\/?/, "");
    const [pathPart, queryPart] = raw.split("?");
    const parts = pathPart.split("/").filter(Boolean);
    const query = {};
    if (queryPart) {
      queryPart.split("&").forEach((kv) => {
        if (!kv) return;
        const eq = kv.indexOf("=");
        const k = safeDecode(eq < 0 ? kv : kv.slice(0, eq));
        const v = eq < 0 ? "1" : safeDecode(kv.slice(eq + 1).replace(/\+/g, " "));
        query[k] = v;
      });
    }
    return { parts, query, path: parts.join("/") };
  }

  let routeSeq = 0, routed = false, lastPath = null;
  async function route() {
    const seq = ++routeSeq;
    sessionEnd(); // sayfa değişti: süren oturum bitti
    vidSave(true);
    vp = null;
    lisStop();
    walkStop();
    cleanupPrint();
    const { parts, query } = parseLoc();
    if (query.duzenle != null) setEditor(query.duzenle !== "0");
    const need = new Set(["graphx"]);
    const needExamData = () => { need.add("past_exams"); need.add("unit_quizzes"); };
    if (!parts.length) { /* katalog: yalnızca data.js */ }
    else if (parts[0] === "sinavlar") needExamData();
    else if (parts[0] === "ozet") { need.add("interactive"); need.add("coursegraph"); needExamData(); }
    else if (parts[0] === "ara") { need.add("coursegraph"); need.add("interactive"); }
    else if (parts[0] === "soru") need.add("chat");
    else if (parts[0] === "kavram") { need.add("interactive"); if (COURSES.some((c) => (c.cizgi || []).length)) need.add("cizgi"); }
    else if (parts[0] === "notlarim") { if (hookIds().length) { needExamData(); need.add("interactive"); } }
    else if (parts[0] === "tarih") { need.add("interactive"); need.add("cizgi"); }
    else if (parts[0] === "tur") need.add("cizgi");
    else if (parts[0] === "silinen") need.add("interactive");
    else if (parts[0] === "once") need.add("interactive");
    else if (parts[0] === "anlat") need.add("interactive");
    else if (parts[0] === "harfler") { if (query.mod === "sozluk" && okCourse()) need.add("okuma"); }
    else if (parts[0] === "okuma") need.add("okuma");
    else if (parts[0] === "oyunlar") { need.add("interactive"); if (parts[1]) needExamData(); }
    else if (parts[0] === "transcript" || parts[0] === "certificate" || parts[0] === "calisma") { /* data.js yeterli */ }
    else if (["tekrar", "hatalar", "karisik", "analiz", "plan", "puan", "meydan", "deneme", "karne", "altin", "madalya", "terazi", "ters", "otopsi", "ikizler", "ezan", "yuruyus"].includes(parts[0])) {
      needExamData();
      // Hatalarım her hatayı ilgili çizgi roman paneline bağlar (czPanelFor).
      // Şerit soruları da soru bankasında: tekrar ve hata listesi cizgi paketini ister.
      if (["hatalar", "tekrar"].includes(parts[0]) && COURSES.some((c) => (c.cizgi || []).length)) need.add("cizgi");
    }
    else if (parts[0] === "zayif") { needExamData(); need.add("interactive"); }
    else if (parts[0] === "ansiklopedi" || parts[0] === "madde") {
      needExamData(); need.add("interactive");
      if (parts[0] === "madde" && COURSES.some((c) => (c.cizgi || []).length)) need.add("cizgi");
    }
    else if (parts[0] === "son72") needExamData();
    else if (parts[0] === "sontur") { needExamData(); need.add("cizgi"); }
    else if (parts[0] === "sikcikan") { needExamData(); need.add("interactive"); }
    else if (parts[0] === "course" && bySlug[parts[1]]) {
      if (parts[2] === "chapter") { need.add("interactive"); need.add("past_exams"); }
      else if (parts[2] === "quiz") { /* data.js quiz yeterli */ }
      else if (parts[2] === "unit-quiz") need.add("unit_quizzes");
      else if (parts[2] === "exams") needExamData();
      else if (parts[2] === "past") need.add("past_exams");
      else if (parts[2] === "translit") need.add("past_exams");
      else if (parts[2] === "cizgi") need.add("cizgi");
    }
    let missing = [];
    if (need.size) {
      const results = await Promise.allSettled([...need].map(ensureBundle));
      missing = results.filter((r) => r.status === "rejected");
      if (seq !== routeSeq) return;
    }
    let html, bind = () => {};
    if (!parts.length) html = viewCatalog();
    else if (parts[0] === "sinavlar") { html = viewSinavlar(); bind = () => {}; }
    else if (parts[0] === "ozet") { html = viewSummary(); bind = bindSummary; }
    else if (parts[0] === "ara") { html = viewSearch(); bind = bindSearch; }
    else if (parts[0] === "soru") { html = viewChat(query); bind = () => bindChat(query); }
    else if (parts[0] === "transcript") { html = viewTranscript(); bind = bindTranscript; }
    else if (parts[0] === "certificate") { html = viewCertificate(); bind = bindCertificate; }
    else if (parts[0] === "cevrimdisi") { html = viewOffline(); bind = bindOffline; }
    else if (parts[0] === "ses") { html = viewVoices(); bind = bindVoices; }
    else if (parts[0] === "calisma") { html = viewStudyDesk(); bind = bindStudyDesk; }
    else if (parts[0] === "tekrar") { html = viewReview(query); bind = bindReview; }
    else if (parts[0] === "hatalar") { html = viewMistakes(query); bind = bindMistakes; }
    else if (parts[0] === "karisik") { html = viewMix(query); bind = bindMix; }
    else if (parts[0] === "analiz") { html = viewAnalysis(query); bind = () => {}; }
    else if (parts[0] === "zayif") { html = viewZayif(query); bind = bindZayif; }
    else if (parts[0] === "ansiklopedi") { html = viewAnsiklopedi(query); bind = bindAnsiklopedi; }
    else if (parts[0] === "madde") { html = viewMadde(safeDecode(parts[1] || ""), +parts[2] || 0, safeDecode(parts[3] || "")); bind = bindMadde; }
    else if (parts[0] === "son72") html = viewSon72();
    else if (parts[0] === "sontur") { html = viewSonTur(query); bind = bindSonTur; }
    else if (parts[0] === "plan") { html = viewPlan(); bind = bindPlan; }
    else if (parts[0] === "sikcikan") html = viewFrequent(query);
    else if (parts[0] === "puan") { html = viewGrades(); bind = bindGrades; }
    else if (parts[0] === "karne") { html = viewKarne(); bind = bindKarne; }
    else if (parts[0] === "deneme") { html = viewVize(); bind = bindVize; }
    else if (parts[0] === "altin") { html = viewGolden(query); bind = () => bindGolden(query); }
    else if (parts[0] === "madalya") { html = viewMedals(query); bind = bindMedals; }
    else if (parts[0] === "terazi") { html = viewStakes(query); bind = () => bindStakes(query); }
    else if (parts[0] === "ters") { html = viewReverse(query); bind = bindReverse; }
    else if (parts[0] === "otopsi") { html = viewAutopsy(query); bind = bindAutopsy; }
    else if (parts[0] === "ikizler") { html = viewTwins(query); bind = bindTwins; }
    else if (parts[0] === "tarih") { html = viewTimeline(query); bind = bindTimeline; }
    else if (parts[0] === "tur") { html = viewTour(query); bind = () => bindTour(query); }
    else if (parts[0] === "silinen") { html = viewErase(query); bind = () => bindErase(query); }
    else if (parts[0] === "once") { html = viewPre(query); bind = () => bindPre(query); }
    else if (parts[0] === "kok") { html = viewRoots(); bind = bindRoots; }
    else if (parts[0] === "anlat") { html = viewTell(query); bind = () => bindTell(query); }
    else if (parts[0] === "ezan") { html = viewEzan(); bind = bindEzan; }
    else if (parts[0] === "yuruyus") { html = viewWalk(query); bind = () => bindWalk(query); }
    else if (parts[0] === "meydan") { html = viewChallenge(query); bind = bindChallenge; }
    else if (parts[0] === "eklenti") html = viewExtension();
    else if (parts[0] === "kaynaklar") html = viewSources();
    else if (parts[0] === "talep") { html = viewTalep(query); bind = bindTalep; }
    else if (parts[0] === "kavram") { html = viewKavram(query); bind = bindKavram; }
    else if (parts[0] === "notlarim") { html = viewMarks(query); bind = bindMarksPage; }
    else if (parts[0] === "harfler") { html = viewHarfler(query); bind = bindHarfler; }
    else if (parts[0] === "okuma") { html = viewOkuma(parts[1] && safeDecode(parts[1]), query); bind = () => bindOkuma(parts[1] && safeDecode(parts[1])); }
    else if (parts[0] === "oyunlar") {
      const gc = bySlug[parts[1]];
      if (!parts[1]) html = viewGames(query);
      else if (gc) { const gu = +parts[2] || 0, gk = parts[3] || "bulmaca"; html = viewGame(gc, gu, gk); bind = () => bindGame(gc, gu, gk); }
      else html = viewNotFound();
    }
    else if (parts[0] === "course" && bySlug[parts[1]]) {
      const c = bySlug[parts[1]];
      if (parts[2] === "chapter") { html = viewChapter(c, +parts[3]); bind = () => { bindReport(); bindMarks(query); bindListen(query); bindVideos(c); }; }
      else if (parts[2] === "sozluk") { html = viewGloss(c); bind = () => bindGloss(c); }
      else if (parts[2] === "videolar") { html = viewVideos(c, query); bind = () => bindVideos(c); }
      else if (parts[2] === "cizgi") { html = viewCizgi(c, +parts[3] || 0); bind = () => bindCizgi(c, +parts[3] || 0, query); }
      else if (parts[2] === "quiz") {
        if ((c.quiz || []).length) { html = viewQuiz(c); bind = () => bindQuiz(c); }
        else html = viewNoQuiz(c);
      }
      else if (parts[2] === "unit-quiz") {
        const n = +parts[3];
        if (n >= 1) { html = viewUnitQuiz(c, n); bind = () => bindUnitQuiz(c, n); }
        else { html = viewUnitQuizList(c); bind = () => {}; }
      }
      else if (parts[2] === "exams") { html = viewExamHub(c); bind = () => {}; }
      else if (parts[2] === "past") {
        const id = safeDecode(parts[3] || "");
        html = viewPastExam(c, id, query);
        bind = () => (String(query.mod || "") === "rehber" ? bindSolutionGuide(c, id) : bindPastExam(c, id));
      }
      else if (parts[2] === "translit") {
        const id = safeDecode(parts[3] || "");
        html = viewTranslit(c, id);
        bind = () => bindTranslit(c, id);
      }
      else { html = viewCourse(c); }
    } else html = viewNotFound();
    if (missing.length) html = `<div class="notice warn" role="alert"><b>Bu sayfanın bir kısmı yüklenemedi.</b> ${navigator.onLine === false ? "İnternet bağlantınız yok ve bu içerik henüz cihaza kaydedilmemiş." : "Bağlantı sorunu olabilir."} İnternete bağlanınca sayfayı yenileyin. Bir kez çevrimiçi açtıktan sonra site çevrimdışı da çalışır.</div>` + html;
    if (!parts.length) html = installBannerHtml() + todayStripHtml() + html;
    // Sayfa değişimi View Transitions ile kısa bir çapraz geçişle boyanır (Modern Web Guidance:
    // faster-spa-view-transitions / directional-navigation-transitions). Yalnızca yol değişince
    // (ör. #/sinavlar → #/ozet) canlanır; aynı sayfada süzgeç/sorgu değişimi ya da route() ile
    // yeniden çizim anında boyanır. Destek yoksa, hareket azaltma açıksa ya da sekme gizliyse doğrudan
    // boyanır. route() boyama bitmeden çözülmez: route().then(...) eskisi gibi yeni DOM'u görür.
    const path = parts.slice(0, 3).join("/");
    let painted = false;
    const paint = () => {
      if (seq !== routeSeq) return; // bu arada daha yeni bir rota başladı: o boyayacak
      painted = true;
      app.innerHTML = pageToolsHtml() + html;
      bind();
      paintPacks();
      paintStudyBadges();
      typeset(app);
      document.querySelectorAll(".nav a").forEach((a) => {
        const href = a.getAttribute("href");
        const key = parts[0] || "";
        const on = href === "#/" + key || (href === "#/calisma" && ["tekrar", "hatalar", "analiz", "plan", "kavram", "notlarim", "harfler", "ezan"].includes(key)) || (href === "#/sinavlar" && ["karisik", "sikcikan", "puan", "meydan", "deneme", "karne", "altin", "madalya", "terazi", "ters", "otopsi", "ikizler", "tarih", "tur", "silinen", "once", "kok", "anlat", "yuruyus"].includes(key));
        a.classList.toggle("active", on);
        if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
      });
      const dueSum = document.querySelector(".nav-due > summary");
      if (dueSum) dueSum.classList.toggle("active", ["calisma", "tekrar", "hatalar", "analiz", "plan", "kavram", "notlarim", "harfler"].includes(parts[0] || ""));
      // Sayfa değişince başlığı güncelle ve odağı içeriğe taşı (ekran okuyucu yeni sayfayı okusun).
      const h1 = app.querySelector("h1");
      document.title = (h1 && parts.length ? h1.textContent.trim() + " · " : "") + CONFIG.name;
      updateMeta(parts);
      if (routed) app.focus({ preventScroll: true });
      routed = true;
      window.scrollTo(0, 0);
      lastPath = path;
    };
    const animate = routed && path !== lastPath && typeof document.startViewTransition === "function"
      && !document.hidden && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate) { paint(); return; }
    try {
      const vt = document.startViewTransition(paint);
      // Hızlı art arda gezinmede önceki geçiş atlanır; ready/finished o zaman reddedilir, sessizce yut.
      vt.ready.catch(() => {});
      vt.finished.catch(() => {});
      await vt.updateCallbackDone;
    } catch (e) {
      if (painted) throw e; // boyamanın kendi hatası: eskisi gibi route()'tan yükselsin
      paint(); // geçiş başlayamadı: geçişsiz boya
    }
  }
  window.addEventListener("hashchange", route);
  route();

  // ---- PWA: service worker kaydı ve güncelleme bildirimi (offline.js bölümü yukarıda) ----
  setupServiceWorker();

  // ---- tema: sistem / açık / koyu (index.html'deki küçük betik ilk boyamadan önce uygular) ----
  const THEME_KEY = "pu.theme";
  const THEME_LABEL = { "": "Tema: sistem", light: "Tema: açık", dark: "Tema: koyu" };
  const THEME_ICON = {
    "": `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3a9 9 0 1 0 0 18V3z"/><circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`,
    light: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><path stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>`,
    dark: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>`,
  };
  function currentTheme() { try { return localStorage.getItem(THEME_KEY) || ""; } catch (e) { return ""; } }
  function applyTheme(t) {
    if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    const dark = t === "dark" || (!t && window.matchMedia("(prefers-color-scheme: dark)").matches);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? "#0d121d" : CONFIG.colors.primary;
    const btn = document.getElementById("theme-toggle");
    if (btn) { btn.innerHTML = THEME_ICON[t] + `<span>${THEME_LABEL[t].replace("Tema: ", "")}</span>`; btn.setAttribute("aria-label", THEME_LABEL[t] + ". Değiştirmek için dokun."); }
  }
  (function setupTheme() {
    const btn = document.getElementById("theme-toggle");
    applyTheme(currentTheme());
    if (btn) btn.onclick = () => {
      const next = { "": "light", light: "dark", dark: "" }[currentTheme()];
      try { if (next) localStorage.setItem(THEME_KEY, next); else localStorage.removeItem(THEME_KEY); } catch (e) { /* yok */ }
      applyTheme(next);
      showToast(THEME_LABEL[next] + (next ? "" : " (cihazın ayarını izler)"));
    };
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme(currentTheme()));
  })();

  // ---- okuma ayarları: yazı boyutu, satır aralığı, yazı tipi (index.html'deki betik ilk boyamadan önce uygular) ----
  // localStorage "pu.read" = { fs: yüzde, lh: 0|1|2, ff: "" | "sans" }; yalnızca bu cihazda saklanır.
  const READ_KEY = "pu.read";
  const READ_FS = [87.5, 100, 112.5, 125, 137.5, 150];
  function readPrefs() { try { return Object.assign({ fs: 100, lh: 0, ff: "" }, JSON.parse(localStorage.getItem(READ_KEY)) || {}); } catch (e) { return { fs: 100, lh: 0, ff: "" }; } }
  function applyRead(r) {
    const d = document.documentElement;
    d.style.fontSize = r.fs && r.fs !== 100 ? r.fs + "%" : "";
    if (r.lh) d.dataset.lh = r.lh; else delete d.dataset.lh;
    if (r.ff) d.dataset.ff = r.ff; else delete d.dataset.ff;
  }
  // Yedek hatırlatmasını bir hafta erteleyen düğme.
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#backup-later")) return;
    study.backupSnooze = Date.now();
    saveStudy();
    route();
  });

  // Üst çubuktaki sözlük menüsü: bir derse gidince, dışarı tıklayınca ve Escape ile kapanır.
  (function setupGlossNav() {
    const box = document.querySelector("[data-gloss-nav]");
    if (!box) return;
    const sum = box.querySelector("summary");
    const close = () => box.removeAttribute("open");
    box.addEventListener("click", (e) => { if (e.target.closest("a")) close(); });
    document.addEventListener("click", (e) => { if (box.open && !box.contains(e.target)) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && box.open) { close(); if (sum) sum.focus(); } });
  })();

  (function setupRead() {
    const btn = document.getElementById("read-toggle"), panel = document.getElementById("read-panel");
    if (!btn || !panel) return;
    const save = (r) => {
      try { if (r.fs === 100 && !r.lh && !r.ff) localStorage.removeItem(READ_KEY); else localStorage.setItem(READ_KEY, JSON.stringify(r)); } catch (e) { /* özel mod */ }
      applyRead(r);
      paint();
    };
    const seg = (key, opts, r) => `<div class="seg-btns" role="group">${opts.map(([v, l, cls]) => `<button type="button" data-${key}="${v}" aria-pressed="${String(r[key]) === String(v)}"${cls ? ` class="${cls}"` : ""}>${l}</button>`).join("")}</div>`;
    function paint() {
      const r = readPrefs();
      const i = READ_FS.indexOf(+r.fs);
      panel.innerHTML = `<h2>Okuma ayarları</h2>
        <p class="rp-label">Yazı boyutu</p>
        <div class="read-size"><button type="button" data-fsd="-1" aria-label="Yazıyı küçült"${i <= 0 ? " disabled" : ""}>A−</button><output aria-live="polite">%${Math.round(r.fs)}</output><button type="button" data-fsd="1" aria-label="Yazıyı büyüt"${i >= READ_FS.length - 1 ? " disabled" : ""}>A+</button></div>
        <p class="rp-label">Satır aralığı</p>${seg("lh", [[0, "Normal"], [1, "Geniş"], [2, "Çok geniş"]], r)}
        <p class="rp-label">Ders notlarının yazı tipi</p>${seg("ff", [["", "Kitap", "read-serif"], ["sans", "Düz"]], r)}
        <button type="button" class="read-reset" data-read-reset>Varsayılana dön</button>`;
    }
    const focusFirst = () => { const f = panel.querySelector("button:not([disabled])"); if (f) f.focus(); };
    // Popover API olan tarayıcıda panel üst katmanda açılır; dışına dokunma, Esc ve Android geri
    // tuşuyla kapanmayı tarayıcı yapar (Modern Web Guidance: declarative-dialog-popover-control).
    // Olmayanda eski yol: hidden + belge tıklaması + Esc dinleyicisi.
    const usePop = typeof panel.showPopover === "function";
    const isOpen = () => (usePop ? panel.matches(":popover-open") : !panel.hidden);
    const open = (on) => {
      if (usePop) { if (on !== isOpen()) panel.togglePopover(on); return; }
      panel.hidden = !on;
      btn.setAttribute("aria-expanded", String(on));
      if (on) { paint(); focusFirst(); }
    };
    if (usePop) {
      panel.popover = "auto";
      panel.hidden = false; // popover kapalıyken kendini gizler
      btn.popoverTargetElement = panel; // düğme çağıran sayılır: ona dokunmak paneli kapatıp yeniden açmaz
      // Üst katmanda düğmeye göre konumla (genişlik CSS'teki min(300px, 100vw - 32px)); sayfa
      // kayarken düğmeyle birlikte gitsin diye açıkken kaydırmada yeniden konumlanır.
      const place = () => {
        const r = btn.getBoundingClientRect(), w = Math.min(300, window.innerWidth - 32);
        panel.style.top = Math.round(r.bottom + 6) + "px";
        panel.style.left = Math.round(Math.max(8, Math.min(r.left, window.innerWidth - w - 8))) + "px";
      };
      panel.addEventListener("beforetoggle", (e) => {
        if (e.newState !== "open") return;
        paint();
        place();
      });
      panel.addEventListener("toggle", (e) => {
        const on = e.newState === "open";
        btn.setAttribute("aria-expanded", String(on));
        if (on) { focusFirst(); window.addEventListener("scroll", place, { passive: true }); window.addEventListener("resize", place); }
        else { window.removeEventListener("scroll", place); window.removeEventListener("resize", place); }
      });
    } else {
      btn.onclick = (e) => { e.stopPropagation(); open(panel.hidden); };
    }
    panel.onclick = (e) => {
      e.stopPropagation();
      const b = e.target.closest("button");
      if (!b) return;
      const r = readPrefs();
      if (b.dataset.fsd) { const i = Math.max(0, READ_FS.indexOf(+r.fs)); r.fs = READ_FS[Math.max(0, Math.min(READ_FS.length - 1, i + +b.dataset.fsd))]; }
      else if (b.dataset.lh !== undefined) r.lh = +b.dataset.lh;
      else if (b.dataset.ff !== undefined) r.ff = b.dataset.ff;
      else if (b.hasAttribute("data-read-reset")) { r.fs = 100; r.lh = 0; r.ff = ""; }
      const sel = b.dataset.fsd ? `[data-fsd="${b.dataset.fsd}"]` : b.dataset.lh !== undefined ? `[data-lh="${b.dataset.lh}"]` : b.dataset.ff !== undefined ? `[data-ff="${b.dataset.ff}"]` : "[data-read-reset]";
      save(r);
      const again = panel.querySelector(sel + ":not([disabled])");
      if (again) again.focus();
    };
    if (!usePop) {
      document.addEventListener("click", () => { if (!panel.hidden) open(false); });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) { open(false); btn.focus(); } });
    }
    window.addEventListener("hashchange", () => { if (isOpen()) open(false); });
    applyRead(readPrefs());
  })();

  // ---- bağlantı rozeti: çevrimdışıyken köşede "Çevrimdışı çalışıyorsun" ----
  function updateNetBadge() {
    const badge = document.getElementById("net-badge");
    if (badge) badge.hidden = navigator.onLine !== false;
  }
  window.addEventListener("online", updateNetBadge);
  window.addEventListener("offline", updateNetBadge);
  updateNetBadge();
})();
