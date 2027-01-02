"""Site kopyası sözleşmesi: şablon metinleri Türkçe çekimi ve iki içerik yolunu doğru anlatır.

Şablon JavaScript; bu testler onu metin olarak okur, çekim tablosunu ayrıştırır ve
`noun`/`NOUN_FORMS`/`nounForm` bloğunu node varsa gerçekten çalıştırır. Amaç, elle
yazılmış derslerin ("0 kaynak", "2 puanlık soru", NotebookLM'siz site) geri bozulmaması.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from app_template import app_source

ROOT = Path(__file__).resolve().parent.parent
STYLES = ROOT / "generator" / "site-template" / "styles.css"
BUILT = ROOT / "site" / "app.js"

# Ad çekimi tek yerde: kaynak → kaynağı/kaynakların, ders → dersi/derslerin.
EXPECTED_FORMS = {
    "kaynak": {"acc": "kaynağı", "abl": "kaynağından", "pl": "kaynaklar",
               "plGen": "kaynakların", "plAbl": "kaynaklarından"},
    "ders": {"acc": "dersi", "abl": "dersinden", "pl": "dersler",
             "plGen": "derslerin", "plAbl": "derslerinden"},
}


def template_source() -> str:
    return app_source()


def mirror_entry(src: Path, dst: Path) -> None:
    """`src`'yi `dst`'ye bağla: önce sembolik bağ, olmazsa sabit bağ, olmazsa kopya.

    Windows symlink ayrıcalığı olmadan `symlink_to` `WinError 1314` verir; sabit bağ aynı
    diskte ayrıcalık istemez, kopya da her yerde çalışır. Sıra bu yüzden üç kademeli.
    """
    is_dir = src.is_dir()
    try:
        dst.symlink_to(src, target_is_directory=is_dir)
        return
    except (OSError, NotImplementedError):
        pass
    if is_dir:
        dst.mkdir()
        for item in src.iterdir():
            mirror_entry(item, dst / item.name)
        return
    try:
        os.link(src, dst)
    except OSError:
        shutil.copy2(src, dst)


def noun_block(src: str) -> str:
    """`const noun` ile başlayan çekim bloğu; iki içerik yolu bayrakları dışarıda kalır."""
    start = src.index("const noun =")
    ends = [src.index(marker, start) for marker in ("const HAS_NOTEBOOK =", "const byline =")
            if marker in src]
    return src[start:min(ends)]


def parse_forms(src: str) -> dict:
    """JS'teki NOUN_FORMS nesne literalinin kendisi (JSON'a çevrilerek okunur)."""
    match = re.search(r"const NOUN_FORMS = \{(.*?)\n  \};", noun_block(src), re.S)
    if not match:
        raise AssertionError("NOUN_FORMS bulunamadı")
    body = re.sub(r"(\w+)\s*:", r'"\1":', match.group(1)).rstrip()
    if body.endswith(","):
        body = body[:-1]
    return json.loads("{" + body + "}")


class TestTurkishNounForms(unittest.TestCase):
    """Şablonun ad çekimi: ekler adın yapısına ve sayıya göre değişir."""

    def test_forms_match_the_suffix_table(self) -> None:
        self.assertEqual(parse_forms(template_source()), EXPECTED_FORMS)

    def test_no_call_site_glues_a_suffix_onto_the_noun(self) -> None:
        """Ek string birleştirmeyle eklenmemeli: `noun(c, n) + "yı"` = "kaynakyı"."""
        src = template_source()
        glued = re.search(r"noun\(c,[^)]*\)\s*[a-zçğıöşü]", src)
        self.assertIsNone(glued, glued.group(0) if glued else "")

    def test_the_quiz_header_counts_points(self) -> None:
        src = template_source()
        self.assertIn("puanlık soru", src)
        self.assertIsNone(re.search(r"puanlı soru(?![a-zçğıöşü])", src))

    @unittest.skipUnless(shutil.which("node"), "node yok: çekim davranışı koşulamıyor")
    def test_zero_drops_the_suffix_and_counts_keep_it(self) -> None:
        """0 kaynak (eki düşer), 3 kaynağı, kaynaklarından; ders tarafı da aynı kural."""
        script = noun_block(template_source()) + """
const k = { kind: "sources" }, d = { kind: "lectures" };
console.log(JSON.stringify([
  nounForm(k, "acc", 0), nounForm(k, "acc", 1), nounForm(k, "acc", 3),
  nounForm(k, "abl", 0), nounForm(k, "abl", 2), nounForm(k, "plGen", 2),
  nounForm(k, "plAbl", 2), nounForm(k, "pl", 2),
  nounForm(d, "acc", 0), nounForm(d, "acc", 4), nounForm(d, "abl", 1),
  nounForm(d, "plGen", 2), nounForm(d, "pl", 2)
]));
"""
        run = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=60)
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertEqual(json.loads(run.stdout), [
            "kaynak", "kaynağı", "kaynağı",
            "kaynak", "kaynağından", "kaynakların",
            "kaynaklarından", "kaynaklar",
            "ders", "dersi", "dersinden",
            "derslerin", "dersler",
        ])


class TestMistakesCountsFollowTheFilter(unittest.TestCase):
    """#/hatalar: başlık, ders çipleri, çözüm düğmesi ve satırlar hep süzgeçli listeyi sayar.

    Bankaya girmeyen kart (cevap anahtarı olmayan çıkmış soru) hiçbir sayacı şişirmez; dersin
    bölüm sayısı dışı bir ünite (`?unite=99`) süzgeci yok sayılır, uydurma çip ve ölü bağlantı
    üretmez; ünite süzgeci altındaki boş durum üniteden söz eder.
    """

    STUBS = """const location = { hash: "" };
const bySlug = {
  a: { slug: "a", subject: "Ders A", chapters: new Array(10), cizgi: [] },
  b: { slug: "b", subject: "Ders B", chapters: new Array(6), cizgi: [] },
};
const COURSES = [{ slug: "a", subject: "Ders A" }, { slug: "b", subject: "Ders B" }];
const study = { cards: { "p:a:s1:3": { ok: true, fixedAt: Date.now() - 1000 } } };
let OPEN = [
  ["p:a:s1:1", { ok: false, wrong: 1, last: 1000 }],
  ["p:a:s1:7", { ok: false, wrong: 2, last: 2000 }],
  ["p:b:s2:1", { ok: false, wrong: 1, last: 3000 }],
  ["p:a:s1:9", { ok: false, wrong: 1, last: 4000 }],
];
const openMistakes = () => OPEN.map(([id, c]) => [id, c]);
const BANK = new Map([
  ["p:a:s1:1", { slug: "a", unit: 3, label: "A · 1", href: "#a1", q: { question: "Soru A1", _qid: "p:a:s1:1" } }],
  ["p:a:s1:3", { slug: "a", unit: 3, label: "A · 3", href: "#a3", q: { question: "Soru A3", _qid: "p:a:s1:3" } }],
  ["p:a:s1:7", { slug: "a", unit: 5, label: "A · 7", href: "#a7", q: { question: "Soru A7", _qid: "p:a:s1:7" } }],
  ["p:b:s2:1", { slug: "b", unit: 1, label: "B · 1", href: "#b1", q: { question: "Soru B1", _qid: "p:b:s2:1" } }],
]);
const questionBank = () => BANK;
const reviewBank = () => BANK; // Hatalarım soru + tuzak kartlarını okur
const courseOfId = (id) => id.split(":")[1];
const addDays = (t, d) => t + d * 86400000;
const dayKey = (t) => String(t);
const fmtDay = (s) => String(s);
const esc = (s) => String(s);
const txt = (s) => String(s);
"""

    ASSERTS = """
const head = (h) => (h.match(/[0-9]+ açık hata · son 7 günde [0-9]+ düzeltildi/) || [""])[0];
const rows = (h) => (h.match(/<li class="mistake"/g) || []).length;
const s1 = viewMistakes({ ders: "a", unite: 3 });
const s2 = viewMistakes({ ders: "a", unite: 99 });
const s3 = viewMistakes({ ders: "a", unite: 8 });
const s4 = viewMistakes({});
OPEN = [];
const s5 = viewMistakes({});
console.log(JSON.stringify({
  filtered: { header: head(s1), btn: /Yanlışlarımı çöz \\(1\\)/.test(s1), rows: rows(s1) },
  badUnit: { header: head(s2), fabricates: s2.includes("Ünite 99") || s2.includes("chapter/99") },
  emptyUnit: { header: head(s3), title: s3.includes("Bu ünitede açık hata yok"),
               btn: s3.includes("Yanlışlarımı çöz") },
  all: { header: head(s4), rows: rows(s4), totalChip: s4.includes("Tümü · 3"),
         courseChips: s4.includes("Ders A · 2") && s4.includes("Ders B · 1") },
  none: { title: s5.includes("Henüz hata yok"), header: head(s5) },
}));
"""

    @unittest.skipUnless(shutil.which("node"), "node yok: hatalarım davranışı koşulamıyor")
    def test_header_buttons_and_rows_count_the_same_filtered_list(self) -> None:
        src = template_source()
        block = src[src.index("function sameRoute"):src.index("function bindMistakes")]
        run = subprocess.run(["node", "-e", self.STUBS + block + self.ASSERTS],
                             capture_output=True, text=True, timeout=60)
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertEqual(json.loads(run.stdout), {
            # Süzgeç: başlık global yerine süzgeçli listeyi, düğme ve satır aynı sayıyı gösterir.
            "filtered": {"header": "1 açık hata · son 7 günde 1 düzeltildi", "btn": True, "rows": 1},
            # Bölüm sayısı (10) dışı ünite yok sayılır: uydurma çip ve ölü chapter/99 bağlantısı yok.
            "badUnit": {"header": "2 açık hata · son 7 günde 1 düzeltildi", "fabricates": False},
            # Geçerli ama hatasız ünite: boş durum üniteden söz eder, çözüm düğmesi çizilmez.
            "emptyUnit": {"header": "0 açık hata · son 7 günde 0 düzeltildi", "title": True, "btn": False},
            # Bankada olmayan kart (p:a:s1:9) sayılmaz: 4 değil 3 açık hata.
            "all": {"header": "3 açık hata · son 7 günde 1 düzeltildi", "rows": 3,
                    "totalChip": True, "courseChips": True},
            "none": {"title": True, "header": "0 açık hata · son 7 günde 1 düzeltildi"},
        })


class TestQueryStringInputsAreValidated(unittest.TestCase):
    """Süzgeçli sayfalar URL değerlerini doğrular: bilinmeyen ?ders= yok sayılır, geçersiz ?unite=
    uydurma çip/ölü bağlantı üretmez (B3 sınıfı hata başka sayfalara sıçramasın diye pimlenir)."""

    def test_no_unguarded_ders_slug(self) -> None:
        src = template_source()
        self.assertNotIn('(query && query.ders) || ""', src,
                         "?ders= bySlug ile doğrulanmalı: bilinmeyen ders tüm dersler gibi davranmalı")

    def test_unite_filters_validate_their_input(self) -> None:
        src = template_source()
        # Hatalarım bölüm sınırıyla, Son Tur çizgi üniteleriyle doğrular; karışık testte ünite
        # değeri gerçek checkbox'lara uymadığı için sessizce yok sayılır (ölü alan kaldırıldı).
        self.assertIn("+query.unite <= (bySlug[slug].chapters || []).length", src)
        self.assertIn("courseUnits.some((x) => x.u.unite === +query.unite)", src)
        self.assertNotIn("units: query.unite ? [+query.unite] : []", src)


class TestUnreviewableCardsAreCountedNowhere(unittest.TestCase):
    """Cevap anahtarı olmayan çıkmış soru kartı hiçbir sayaçta görünmez.

    data.js `window.UNREVIEWABLE` kimliklerini build.py üretir (geçmişte "Bilemedim" ile açılmış
    kartlar); app.js openMistakes/dueCards süzgeci onları başlık, karolar ve "tekrar bekleyen"
    sayımlarından çıkarır. recordAnswer zaten yeni kart açmaz.
    """

    @staticmethod
    def source_line(pattern: str) -> str:
        m = re.search(pattern, template_source(), re.M)
        assert m, f"kaynakta bulunamadı: {pattern}"
        return m.group(0)

    @unittest.skipUnless(shutil.which("node"), "node yok: sayaç davranışı koşulamıyor")
    def test_counts_skip_unreviewable_ids(self) -> None:
        src = "\n".join(self.source_line(p) for p in (
            r"^  const UNREVIEWABLE = .*$",
            r"^  const dueCards = .*$",
            r"^  const openMistakes = .*$",
        ))
        script = """const window = { UNREVIEWABLE: ["p:osmanlica-1:20202021-yaz-a:4"] };
const study = { cards: {
  "p:osmanlica-1:20202021-yaz-a:4": { ok: false, due: 1, wrong: 1, last: 1 },
  "p:a:s1:1": { ok: false, due: 2, wrong: 1, last: 2 },
  "p:b:s2:1": { ok: true, due: 3, right: 1, last: 3 },
} };
""" + src + """
console.log(JSON.stringify({
  open: openMistakes().map(([id]) => id),
  due: dueCards().map(([id]) => id),
}));
"""
        run = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=60)
        self.assertEqual(run.returncode, 0, run.stderr)
        # iptal sorusu kartı listede ve due'da yok; diğer açık hata ve vadesi gelen kart yerinde.
        self.assertEqual(json.loads(run.stdout), {
            "open": ["p:a:s1:1"],
            "due": ["p:a:s1:1", "p:b:s2:1"],
        })


class TestBothContentPaths(unittest.TestCase):
    """NotebookLM'siz proje, sahip olmadığı defteri iddia etmemeli."""

    def test_notebook_claims_sit_behind_the_flag(self) -> None:
        src = template_source()
        self.assertIn("const HAS_NOTEBOOK = COURSES.some((c) => !!c.notebook);", src)
        self.assertIn("const HAS_QUIZ = COURSES.some((c) => (c.quiz || []).length > 0);", src)
        for line in src.splitlines():
            if "NotebookLM defterinde yaşar" in line or "NotebookLM ile ders kaynaklarından üretilmiştir" in line:
                self.assertIn("HAS_NOTEBOOK", line, line.strip())

    def test_a_course_only_promises_an_exam_it_has(self) -> None:
        src = template_source()
        lead = re.search(r"parts\.push\(`Bu sayfa .*?içerir\.`\);", src)
        self.assertIsNotNone(lead)
        self.assertIn("(c.quiz || []).length", lead.group(0))

    def test_a_course_without_questions_has_no_quiz_path(self) -> None:
        """Soru bankası boşsa "Final (oyun)" düğmesi, "Sınav" satırı ve sınav rotası kapalı olmalı."""
        src = template_source()
        for line in src.splitlines():
            if "Final (oyun)" in line:
                self.assertIn("(c.quiz || []).length", line)
        self.assertIn("viewNoQuiz(c)", src)
        guarded = [ln for ln in src.splitlines() if "viewQuiz(c)" in ln and "parts[2]" not in ln]
        self.assertTrue(guarded, "sınav rotası viewQuiz çağırmıyor")
        for line in guarded:
            self.assertIn("(c.quiz || []).length", line)

    def test_the_exam_hub_does_not_offer_a_missing_final(self) -> None:
        """Soru yoksa sınav merkezindeki "Final (oyun modu)" kartı bağlantısız olmalı."""
        src = template_source()
        self.assertIn("href: quizN ? `#/course/${c.slug}/quiz` : null,", src)
        self.assertIn('"Bu ders için final soruları henüz yok."', src)
        # Statik kart özelliği kalmamalı; soru bankasındaki `href` yalnız var olan sorulara takılır.
        self.assertNotIn("href: `#/course/${c.slug}/quiz`,", src)
        self.assertNotIn("Cevap anahtarı PDF'in son sayfasından alınmıştır. Puan", src)

    def test_the_mixed_test_page_refuses_an_empty_pool(self) -> None:
        """Karışık testte havuz boşsa "Teste başla" kapalı kalmalı."""
        src = template_source()
        self.assertIn('"Bu seçimde soru yok."', src)
        self.assertIn("go.disabled = !pool.length", src)

    def test_the_bilingual_reading_path_is_gone(self) -> None:
        """Hiçbir ders eşlenmiş değil; çift dilli okuma yolu şablonda, veride ve CSS'te yok."""
        import json
        from pathlib import Path

        root = Path(__file__).resolve().parents[1]
        data = (root / "site" / "data.js").read_text(encoding="utf-8")
        start = data.index("window.COURSES = ") + len("window.COURSES = ")
        courses, _ = json.JSONDecoder().raw_decode(data[start:])
        for c in courses:
            self.assertNotIn("pair", c, c["slug"])
        src = template_source()
        for dead in ("viewParallel", "pairedCourse", "pairedChapter", "pairLangName",
                     'parts[2] === "cift"', "Çift dilli", "par-grid"):
            self.assertNotIn(dead, src, dead)
        self.assertNotIn("par-grid", (root / "generator" / "site-template" / "styles.css").read_text(encoding="utf-8"))
        self.assertNotIn('course["pair"]', (root / "generator" / "scripts" / "build.py").read_text(encoding="utf-8"))

    def test_a_filter_chip_never_links_to_the_page_it_already_serves(self) -> None:
        """Aktif filtre çipi kendi adresine bağlanınca tıklama ölü kalıyordu.

        `#/zayif`, `#/kavram`, `#/harfler` gibi sayfalarda "Tümü"/aktif tab zaten açık olan
        rotaya gidiyordu; boş-korpus kartındaki ölü `#/soru` bağlantısıyla aynı hata.
        """
        src = template_source()
        start = src.index("function sameRoute(")
        helper = src[start:src.index("\n  }", src.index("function chipLink(")) + 4]
        self.assertIn("location.hash", helper)
        self.assertIn('aria-current="page"', helper)
        self.assertIn("<span", helper)
        for fn in ("function courseFilterHtml(", "function viewZayif(", "function viewHarfler("):
            block = src[src.index(fn):]
            block = block[:block.index("\n  function ", 1)]
            self.assertIn("chipLink(", block)
        self.assertNotIn('<a class="chip${!active ? " active" : ""}"', src)
        self.assertNotIn('<a class="chip${tab === k ? " active" : ""}"', src)
        self.assertNotIn('<a class="chip${slug ? "" : " active"}"', src)

    def test_a_chip_that_can_be_active_is_never_hand_written_as_a_link(self) -> None:
        """Aktif olabilen her çip `chipLink`'ten geçmeli; elle `<a>` ölü tıklama üretiyordu.

        Analiz sekmeleri (`#/analiz?gun=…`), sık çıkan konular (`#/sikcikan?ders=…`) ve
        okuma sayfası (`#/okuma/<id>`) çipleri açık olan rotaya bağlanıyordu.
        """
        src = template_source()
        hand = re.findall(r'<a class="chip\$\{[^}]*?" active"', src)
        self.assertEqual(hand, [], hand)
        # Sık çıkan konular sayfasındaki “tahmin karnesi” cümlesi de kendi adresine bağlanıyordu.
        snapshot = src[src.index("function snapshotSection("):]
        snapshot = snapshot[:snapshot.index("\n  function ", 1)]
        self.assertIn("sameRoute(", snapshot)
        for fn in ("function viewFrequent(", "function viewAnalysis(", "function viewOkuma("):
            block = src[src.index(fn):]
            block = block[:block.index("\n  function ", 1)]
            self.assertIn("chipLink(", block, fn)

    def test_replaying_a_past_exam_starts_at_the_first_question(self) -> None:
        """“Tekrar oyna” son sorudan başlıyordu: sonuç kartı adreste `?soru=20` bırakıyordu.

        `bindPastExam` her soruda adresi `?soru=<n>` yapıyor; sonuç kartı bu sorguyu
        temizlemezse `route()` onu yeniden okuyup sınavı kaldığı yerden açıyor.
        """
        src = template_source()
        block = src[src.index("function bindPastExam("):]
        block = block[:block.index("\n  function ", 1)]
        # Sorgusuz taban adres tek yerde tanımlanır; `?soru=` yalnız oyun sırasında eklenir.
        base = "const base = `#/course/${c.slug}/past/${encodeURIComponent(exam.exam_id)}`;"
        self.assertEqual(block.count(base), 1)
        self.assertEqual(block.count("history.replaceState("), 2)
        show = block[block.index("function showQuestion(i) {"):]
        show = show[:show.index("\n    }")]
        self.assertIn("+ base + hashQ", show)
        finish = block[block.index("function finish() {"):]
        finish = finish[:finish.index("\n    }")]
        self.assertIn('history.replaceState(null, "", location.pathname + location.search + base);', finish)
        # Düğme hâlâ `route()` çağırır; temizlenen adres sayesinde 1. sorudan başlar.
        self.assertIn('document.getElementById("retry").onclick = () => route();', finish)

    @unittest.skipUnless(shutil.which("node"), "node yok: çip davranışı koşulamıyor")
    def test_the_active_chip_is_inert_while_siblings_stay_links(self) -> None:
        """Aynı adrese giden çip span döner; farklı adrese giden kardeşi bağlantı kalır."""
        src = template_source()
        start = src.index("function sameRoute(")
        helper = src[start:src.index("\n  }", src.index("function chipLink(")) + 4]
        script = "const location = { hash: '#/analiz?gun=30' };\n" + helper + """
console.log(JSON.stringify([
  chipLink("#/analiz?gun=30", true, "30 gün"),
  chipLink("#/analiz?gun=7", false, "7 gün"),
  chipLink("#/analiz?gun=30", false, "aynı adres, pasif çip"),
]));
"""
        run = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=60)
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertEqual(json.loads(run.stdout), [
            '<span class="chip active" aria-current="page">30 gün</span>',
            '<a class="chip" href="#/analiz?gun=7">7 gün</a>',
            '<span class="chip" aria-current="page">aynı adres, pasif çip</span>',
        ])

    def test_the_empty_corpus_card_only_links_to_pages_that_open(self) -> None:
        """Boş korpus kartındaki her bağlantı başka bir rotaya gitmeli; `#/soru` ölü kalıyordu.

        Korpusta `bindChat` erken döner (kartta `#chat-q` yok), yani karttaki hiçbir öğe
        tıklama bağlayamaz: hepsi gerçek bir rota olmak zorunda.
        """
        src = template_source()
        start = src.index("function viewChat(")
        block = src[start:src.index("function bindChat(", start)]
        self.assertIn("Korpus bu cihaza inmedi", block)
        self.assertNotIn('href="#/soru"', block)
        self.assertIn('href="#/cevrimdisi"', block)
        self.assertIn('href="#/"', block)

    def test_a_missing_reading_pack_explains_itself_instead_of_404(self) -> None:
        """`okuma.js` yüklenemezse okuma sayfası 404 değil, okunur bir kart göstermeli."""
        src = template_source()
        start = src.index("function viewOkuma(")
        block = src[start:src.index("function bindOkuma(", start)]
        self.assertIn("Okuma paketi bu cihaza inmedi", block)
        self.assertIn("#/cevrimdisi", block)
        self.assertNotIn("if (!d) return viewNotFound();", block)

    def test_the_glossary_deck_is_wired_to_the_course(self) -> None:
        """Kelime destesi dersten açılır ve seçim çubuğundan kelime alır."""
        src = template_source()
        self.assertIn("function viewGloss(c) {", src)
        self.assertIn('else if (parts[2] === "sozluk") { html = viewGloss(c); bind = () => bindGloss(c); }', src)
        self.assertIn('data-hl="word"', src)
        self.assertIn("Sözlük destesi", src)

    def test_the_glossary_deck_schedules_with_growing_intervals(self) -> None:
        """Tekrar kutuları büyür, deste yedekle birleşir ve varsayılan olarak boştur."""
        src = template_source()
        self.assertIn("const GLOSS_STEPS = [0, 1, 3, 7, 16, 35];", src)
        self.assertIn("harf: null, gloss: {},", src)
        self.assertIn("for (const [slug, list] of Object.entries(b.gloss || {})) {", src)
        self.assertIn("item.due = addDays(Date.now(), GLOSS_STEPS[item.box]);", src)

    def test_a_reviewed_word_counts_as_the_day_and_reaches_the_desk(self) -> None:
        """Sözlük tekrarı seriye sayar ve çalışma masasında sırada görünür."""
        src = template_source()
        self.assertIn("r.kav || r.game || r.gl", src)
        self.assertIn("day.gl = (day.gl || 0) + 1;", src)
        self.assertIn("${glossDeskHtml()}", src)
        self.assertIn("kelime bugün tekrar bekliyor", src)
        # Masa kartı ders ders ayrılır: her ders kendi destesine bağlanır.
        self.assertIn("gl-desk-list", src)
        self.assertIn("href=\"#/course/${x.c.slug}/sozluk\"", src)
        self.assertIn("${x.due ? `${x.due} sırada` : \"bugün yok\"} · ${x.total} kelime", src)
        # Satır verisi ve işaretlemesi tek yerde: masa kartı ile üst çubuk aynı yardımcıyı kullanır.
        self.assertIn("function glossCourses(now) {", src)
        self.assertIn("function glossRowHtml(x, cls) {", src)
        self.assertIn("rows.map((x) => `<li>${glossRowHtml(x)}</li>`)", src)
        self.assertIn('glossRows.map((x) => glossRowHtml(x, "nav-due-row"))', src)
        self.assertEqual(src.count('href="#/course/${x.c.slug}/sozluk"'), 1)
        # Üst çubuktaki "Çalışma" menüsü aynı desteleri her sayfadan açar.
        from pathlib import Path
        index = (Path(__file__).resolve().parents[1] / "generator" / "site-template" / "index.html").read_text(encoding="utf-8")
        self.assertIn("data-gloss-nav", index)
        self.assertIn("data-gloss-list", index)
        self.assertIn('document.querySelectorAll("[data-gloss-list]").forEach', src)
        self.assertIn("Sözlükte henüz kelime yok.", src)

    def gloss_block(self) -> str:
        """`glossInPlan` + `glossPick`: sıranın seçildiği blok, `activePlan` stub'lanarak koşulur."""
        src = template_source()
        start = src.index("function glossInPlan(slug, ch) {")
        return src[start:src.index("function viewGloss(c) {", start)]

    @unittest.skipUnless(shutil.which("node"), "node yok: sözlük sırası koşulamıyor")
    def test_the_plan_lifts_in_scope_words_and_skips_words_without_a_chapter(self) -> None:
        """Plân kapsamındaki kelime öne alınır; bölümü kaydedilmemiş kelime kapsam dışıdır."""
        script = """let PLAN = { units: { c: [1] } };
function activePlan() { return PLAN; }
""" + self.gloss_block() + """
const due = [
  { w: "bes", ch: 5, due: 1, t: 1 },
  { w: "bolumsuz", due: 0, t: 0 },
  { w: "kapsam", ch: 1, due: 9, t: 9 },
  { w: "disi", ch: 2, due: 5, t: 5 },
];
const lifted = glossPick(due, "c");
PLAN = null;
const plain = glossPick(due, "c");
console.log(JSON.stringify({
  cur: lifted.cur.w,
  planned: lifted.planned.map((x) => x.w),
  withoutPlan: plain.cur.w,
  noChapter: glossInPlan("c", undefined),
  otherChapter: glossInPlan("c", 2),
  noPlan: glossInPlan("c", 1),
}));
"""
        run = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=60)
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertEqual(json.loads(run.stdout), {
            # Plan varken kapsam kelimesi, tekrar zamanı daha yeni olmasına rağmen öne geçer.
            "cur": "kapsam",
            "planned": ["kapsam"],
            # Plan yokken eski davranış: en eski tekrar, bölümü olmayan kelime de sıradadır.
            "withoutPlan": "bolumsuz",
            "noChapter": False,
            "otherChapter": False,
            "noPlan": False,
        })

    def test_the_published_copy_is_the_built_template(self) -> None:
        """site/ elle düzenlenmez: yayınlanan kopya şablonun aynısı olmalı."""
        if not BUILT.exists():
            self.skipTest("site/app.js yok: önce build.py çalıştırılmalı")
        self.assertEqual(BUILT.read_text(encoding="utf-8").replace("\r\n", "\n"),
                         template_source().replace("\r\n", "\n"))


class TestNoShadowedFunctions(unittest.TestCase):
    def test_app_js_declares_each_top_level_function_once(self) -> None:
        """Aynı adla iki `function` bildirimi sessizce birini ezer (sözlükte "İyi" düğmesi böyle çöktü)."""
        names = re.findall(r"^  (?:async )?function ([A-Za-z0-9_$]+)\(", template_source(), re.M)
        dupes = sorted({n for n in names if names.count(n) > 1})
        self.assertEqual(dupes, [])


class TestSwipeRate(unittest.TestCase):
    def test_flash_cards_swipe_to_rate(self) -> None:
        """Kavram ve sözlük kartları kaydırma izinde; sağa İyi, sola Bilemedim/Bilmiyorum."""
        src = template_source()
        self.assertIn('rate(dir === "right" ? 3 : 1)', src)
        self.assertIn('dir === "right" ? "good" : "again"', src)
        self.assertEqual(src.count('class="sw-track'), 2)
        css = STYLES.read_text(encoding="utf-8")
        self.assertIn("scroll-snap-type: x mandatory", css)


class TestDisclaimerFooter(unittest.TestCase):
    def test_qa_accepts_the_rendered_disclaimer(self) -> None:
        """qa.py yayına hazır siteyi reddetmemeli: altlıktaki metin şablonun yazdığı metindir."""
        run = subprocess.run([sys.executable, str(ROOT / "generator" / "scripts" / "qa.py"), str(ROOT)],
                             capture_output=True, text=True)
        self.assertNotIn("disclaimer", run.stdout + run.stderr)
        self.assertEqual(run.returncode, 0, run.stdout + run.stderr)

    def test_a_sentence_that_is_not_the_disclaimer_fails(self) -> None:
        """'bağlantılı değildir' tek başına yetmez: altlık cümlesi üniversite bağını söyler."""
        page = (ROOT / "site" / "index.html").read_text(encoding="utf-8")
        self.assertIn("üniversiteyle bağlantılı değildir", page)
        broken = page.replace("üniversiteyle bağlantılı değildir", "birbirine bağlantılı değildir")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ("university.json", "courses.json", "universities.json"):
                shutil.copy2(ROOT / name, root / name)
            site = root / "site"
            site.mkdir()
            for entry in (ROOT / "site").iterdir():
                if entry.name != "index.html":
                    mirror_entry(entry, site / entry.name)
            (site / "index.html").write_text(broken, encoding="utf-8")
            mirror_entry(ROOT / "data", root / "data")
            run = subprocess.run([sys.executable, str(ROOT / "generator" / "scripts" / "qa.py"), str(root)],
                                 capture_output=True, text=True)
        self.assertEqual(run.returncode, 1, run.stdout + run.stderr)
        self.assertIn("disclaimer footer missing", run.stdout)


class TestMockExamFlow(unittest.TestCase):
    """Deneme sınavı tek dokunuşla biter, kendi başında açılır ve sonuç tekrar ağırlığını yazar."""

    def mock_block(self) -> str:
        src = template_source()
        return src[src.index("function runMock("):src.index("function vizeResultHtml(")]

    def test_finishing_a_mock_does_not_wait_on_a_native_dialog(self) -> None:
        # Tarayıcı otomasyonu window.confirm'i kapatır; onay varsa sınav hiç bitmez.
        self.assertNotIn("window.confirm", self.mock_block())

    def test_the_mock_opens_at_its_own_top(self) -> None:
        self.assertIn('mockRoot.scrollIntoView({ block: "start" })', template_source())

    def test_the_repetition_weight_reaches_the_result_page(self) -> None:
        block = self.mock_block()
        self.assertIn("freq: o.freq", block)
        self.assertIn("tekrar eden konulardan seçildi", template_source())
        self.assertIn("ağırlık devreye girmedi", template_source())

    def test_a_unit_title_is_filled_from_a_later_question(self) -> None:
        # Ünite testi soruları unitTitle taşımaz; bir ünitenin ilk sorusu onlardan
        # gelirse satır çıplak "Ünite 8" kalmamalı, başlık sonraki sorudan tamamlanmalı.
        src = template_source()
        block = src[src.index("function unitBreakdownHtml("):src.index("function reviewListHtml(")]
        js = "\n".join([
            'const fs = require("fs");',
            "global.window = {};",
            'eval(fs.readFileSync("site/unit_quizzes.js", "utf8"));',
            'eval(fs.readFileSync("site/past_exams.js", "utf8"));',
            "const bank = new Map();",
            "const quiz = window.UNIT_QUIZZES['turk-dili-1']['8'].questions;",
            "const exam = window.PAST_EXAMS['turk-dili-1']",
            "  .flatMap((e) => e.questions).filter((q) => +q.unit === 8);",
            "quiz.forEach((q, i) => bank.set('q' + i, { slug: 'turk-dili-1', unit: 8, q }));",
            "exam.forEach((q, i) => bank.set('e' + i, { slug: 'turk-dili-1', unit: 8, q }));",
            "const questionBank = () => bank;",
            "const esc = (s) => String(s == null ? '' : s);",
            "const bySlug = { 'turk-dili-1': { subject: 'Türk Dili' } };",
            "const pct = (p) => Math.round(p * 100) + '%';",
            block,
            "const ids = [...bank.keys()];",
            "process.stdout.write(unitBreakdownHtml(ids, ids.map(() => ({}))));",
        ])
        run = subprocess.run(["node", "-e", js], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertIn("Türk Dili · Ünite 8", run.stdout)
        self.assertIn("Türkçenin Güncel Sorunları", run.stdout)


class TestFinalRehearsal(unittest.TestCase):
    """Final provası tek dersten ve plan beklemeden açılabilir; kartı sınav merkezinde durur."""

    def setUp(self) -> None:
        self.src = template_source()

    def setup_block(self) -> str:
        src = self.src
        return src[src.index("function vizeSetup("):src.index("function viewVize(")]

    def test_scope_and_course_come_from_the_url(self) -> None:
        block = self.setup_block()
        self.assertIn('.get("kapsam")', block)
        self.assertIn('.get("ders")', block)
        self.assertIn('want === "final" || want === "vize"', block)

    def test_a_forced_scope_shows_its_own_exam(self) -> None:
        block = self.setup_block()
        self.assertIn('e.scope === scope && daysUntil(e.end || e.date) >= 0', block)

    def test_the_exam_hub_links_the_final_rehearsal(self) -> None:
        block = self.src[self.src.index("function viewExamHub("):self.src.index("const pastList = sessions.map")]
        self.assertIn('title: "Final provası"', block)
        self.assertIn("#/deneme?ders=", block)
        self.assertIn("kapsam=final", block)
        self.assertIn('defaultUnits(c, "final")', block)

    def test_a_failed_start_gives_the_form_back(self) -> None:
        # Deneme kurulamazsa form kapalı kalmamalı: boş panel yerine görünür bir uyarı ve tekrar denenebilir form.
        block = self.src[self.src.index("function bindVize("):self.src.index("function vizeResultHtml(")]
        self.assertIn('if (!f || f.dataset.wired) return;', block)
        self.assertIn("} catch (err) {", block)
        self.assertIn("f.hidden = false;", block)
        self.assertIn('role="alert"', block)

    def test_a_url_scope_stays_visible_when_the_plan_matches(self) -> None:
        # Adres kendi kapsamını yazdığında not görünür kalır; plan bugün aynı kapsamda olsa da satır sessizce kaybolmaz.
        block = self.setup_block()
        self.assertIn('const explicit = want === "final" || want === "vize";', block)
        self.assertIn("const scope = explicit ? want : planScope;", block)
        view = self.src[self.src.index("function viewVize("):self.src.index("function bindVize(")]
        self.assertIn('explicit ? `<p class="freq-sum">Kapsam:', view)

    def test_a_final_rehearsal_does_not_claim_to_write_the_calculator(self) -> None:
        # Final provası vize tahminini ezmez; kapsam notu buna göre yazılır.
        block = self.src[self.src.index("function viewVize("):self.src.index("function bindVize(")]
        self.assertIn('scope === "final" ? "Bitirince puanın', block)
        self.assertIn("vize tahminini değiştirmez", block)
        self.assertIn("elle seçildi", block)


class TestTranslitStudio(unittest.TestCase):
    """Çeviriyazı atölyesi: resim gövde/şık Latin harfleriyle yazılır, tarayıcıda saklanır.

    Depo: progress.translit["<slug>|<exam_id>|<n>"] = {stem, A..E}. Sayfa: #/course/<slug>/translit/<exam_id>.
    """

    def test_route_and_storage_are_wired(self) -> None:
        src = template_source()
        self.assertIn('parts[2] === "translit"', src)
        self.assertIn('const translitKey = (slug, examId, n) => `${slug}|${examId}|${n}`;', src)
        self.assertIn("const TRANSLIT_MAX = 200;", src)
        self.assertIn("progress.translit", src)

    def test_a_saved_transliteration_replaces_the_image_text(self) -> None:
        src = template_source()
        block = src[src.index("function pastFor("):src.index("function viewTranslit(")]
        self.assertIn("if (q._ocrStem === undefined) q._ocrStem = q.stem;", block)
        self.assertIn("q.stem = t.stem;", block)
        self.assertIn("o.text = v;", block)

    def test_an_imported_file_is_untrusted(self) -> None:
        src = template_source()
        block = src[src.index('const up = document.getElementById("tl-up")'):src.index("  // Adreste sınav adı yoksa")]
        self.assertIn("data.app !== CONFIG.storageKey", block)
        self.assertIn("data.course !== c.slug", block)
        self.assertIn(r"/^[a-z0-9-]+\|[a-z0-9-]+\|\d+$/", block)
        self.assertIn("translitClean", block)

    def test_editor_rows_have_styles(self) -> None:
        css = (ROOT / "generator" / "site-template" / "styles.css").read_text(encoding="utf-8")
        for rule in (".tl-bar", ".tl-q", ".tl-opt", ".tl-in", ".tl-key"):
            self.assertIn(rule + " ", css)


class TestOsmanlicaFinalUnits(unittest.TestCase):
    """Final kapsamındaki bütün sorular üniteli: ünite payı (#/sikcikan) ve havuz (#/deneme) eksik kalmasın.

    Ünitsiz tek soru 2020-2021 yaz okulundaki iptal edilmiş sorudur ("Bu soru iptal edilmiştir."),
    içeriği olmadığı için ünite verilemez. Yeni bir ünitsiz soru çıkarsa bu test kırılır.
    """

    def test_every_final_scope_question_carries_a_unit(self) -> None:
        import collections

        from coursegraph.past_exams import annotate_questions

        # site/past_exams.js de bu görünümden üretilir: elle not + anahtar kelime + sıra.
        data = annotate_questions("osmanlica-1")
        scope = [e for e in data if (e.get("exam") or "") in ("final", "yaz")]
        self.assertEqual(len(scope), 19)
        units = [q.get("unit") for e in scope for q in e["questions"]]
        self.assertEqual(len(units), 380)
        unlabelled = [(e["exam_id"], q["n"]) for e in scope for q in e["questions"] if not q.get("unit")]
        self.assertEqual(unlabelled, [("20202021-yaz-a", 4)])
        per = collections.Counter(u for u in units if u)
        for unit in (6, 7, 8):
            self.assertGreaterEqual(per[unit], 20, f"ünite {unit} payı boş kalmasın: {dict(per)}")


if __name__ == "__main__":
    unittest.main()


class TestOsmanlicaVitrin(unittest.TestCase):
    """Osmanlıca ders vitrini (osmVitrinHtml): yalnız harf atölyesi olan derste çıkar, sayıları ve kitapçık
    listesini data.js'ten (build.py content_counts) alır, her bilgi sitenin kendi sayfasına doğrudan gider
    (NotebookLM ya da başka bir araç araya girmez), ücretsiz sitede fiyat/sepet/ödeme öğesi taşımaz."""

    def vitrin_source(self) -> str:
        src = template_source()
        start = src.index("function osmVitrinHtml")
        end = src.index("\n  }\n", src.index("function osmVitrinExams")) + 4
        return src[start:end]

    def test_no_price_cart_or_payment(self) -> None:
        body = self.vitrin_source().lower()
        for word in ("sepet", "ödeme", "₺", "satın", "whatsapp", "fiyat"):
            self.assertNotIn(word, body)

    def test_no_notebooklm_on_the_vitrin_page(self) -> None:
        src = template_source()
        self.assertNotIn("notebook", self.vitrin_source().lower())
        self.assertIn('${vitrin ? "" : notebookButton(c)}', src)

    def test_course_heading_steps_down_under_the_vitrin(self) -> None:
        src = template_source()
        self.assertIn('const hTag = vitrin ? "h2" : "h1";', src)
        self.assertIn('<h1 id="osm-v-title">', self.vitrin_source())

    @unittest.skipUnless(shutil.which("node"), "node yok")
    def test_counts_and_booklet_links_come_from_the_course_data(self) -> None:
        sessions = json.loads((ROOT / "data" / "osmanlica-1" / "past_exams.json").read_text(encoding="utf-8-sig"))
        sessions = [x for x in sessions if x.get("questions")]
        per_exam = {}
        for x in sessions:
            key = re.sub(r"-[a-z]$", "", x["exam_id"]) if x.get("group") else x["exam_id"]
            per_exam[key] = max(per_exam.get(key, 0), len(x["questions"]))
        exams = set(per_exam)
        past_q = sum(per_exam.values())  # aynı sınavın kitapçıkları tekrar sayılmaz
        self.assertLess(past_q, sum(len(x["questions"]) for x in sessions))
        unit_q = sum(len(json.loads(f.read_text(encoding="utf-8-sig")).get("questions") or [])
                     for f in (ROOT / "data" / "osmanlica-1" / "unit_quizzes").glob("unit-*.json"))
        cz = json.loads((ROOT / "data" / "osmanlica-1" / "cizgi.json").read_text(encoding="utf-8"))["uniteler"]
        strips = sum(len(u["seritler"]) for u in cz)
        src = template_source()
        consts = [re.search(r"^  const %s = .*$" % name, src, re.M).group(0)
                  for name in ("termName", "isPastYaz", "pastKindName", "pastSessionName")]
        kind = re.search(r"^  function pastKind\(e\) \{\n.*?\n  \}$", src, re.M | re.S).group(0)
        helpers = "\n".join(consts[:2] + [kind] + consts[2:])
        script = """
const window = {}; %s
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[ch]));
const nextPreset = () => ({ name: "Final", date: "2027-01-16", scope: "final" });
const daysUntil = () => 14, fmtDate = () => "16 Ocak 2027";
%s
%s
const out = {};
for (const c of window.COURSES) out[c.slug] = osmVitrinHtml(c);
console.log(JSON.stringify(out));
""" % ((ROOT / "site" / "data.js").read_text(encoding="utf-8"), helpers, self.vitrin_source())
        res = subprocess.run(["node", "-"], input=script, capture_output=True, text=True, encoding="utf-8", check=True)
        html = json.loads(res.stdout)
        self.assertEqual({k for k, v in html.items() if v}, {"osmanlica-1"})
        page = html["osmanlica-1"]
        stats = dict(re.findall(r"<dt>([^<]+)</dt><dd><a href=\"#/[^\"]+\"><b>(\d+)</b>", page))
        self.assertEqual(stats["Çıkmış sınav"], str(len(exams)))
        self.assertEqual(stats["Ünite sorusu"], str(unit_q))
        self.assertEqual(stats["Çizgi roman"], str(strips))
        self.assertEqual(stats["Ünite"], "8")
        self.assertIn(f"{len(sessions)} kitapçık · {past_q} farklı soru", page)
        links = re.findall(r'href="#/course/osmanlica-1/past/([^"]+)"', page)
        self.assertEqual(sorted(links), sorted(x["exam_id"] for x in sessions))
        self.assertEqual(page.count("<li><span>"), len(exams))
        self.assertIn("14 gün kaldı", page)
        # Her bağlantı sitede kalır: bir rota (#/...) ya da sitenin kendi dosyası (assets/...); dış adres
        # (şema ya da //) ve hash yönlendiriciyi bozan sayfa içi çapa (#id) yok.
        links = re.findall(r'href="([^"]+)"', page)
        self.assertFalse([h for h in links if not (h.startswith("#/") or h.startswith(f"assets/osmanlica-1/"))])
        for src in re.findall(r'src="([^"]+)"', page):
            self.assertTrue((ROOT / "site" / src).is_file(), src)
