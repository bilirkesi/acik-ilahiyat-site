"""Çizgi roman: data/<slug>/cizgi.json (her ders), build.py'nin cizgi.js çıktısı ve app.js rotası."""
from __future__ import annotations

import importlib.util
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "generator" / "scripts"))

spec = importlib.util.spec_from_file_location("build_mod_cizgi", ROOT / "generator" / "scripts" / "build.py")
build_mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_mod)
import content_check  # noqa: E402
from app_template import app_source

DATA = ROOT / "data" / "ataturk-ilkeleri-1" / "cizgi.json"
ALL = sorted((ROOT / "data").glob("*/cizgi.json"))
APP = app_source()


class TestCizgiData(unittest.TestCase):
    def setUp(self) -> None:
        self.d = json.loads(DATA.read_text(encoding="utf-8"))

    def test_schema_and_semantics(self) -> None:
        v = content_check.load_schema()
        self.assertEqual(v.errors(self.d, v.resolve("#/$defs/cizgi")), [])
        self.assertEqual(content_check.semantic_cizgi(ROOT, "cizgi.json", self.d), [])

    def test_every_panel_and_question_cites_a_book_page(self) -> None:
        for u in self.d["uniteler"]:
            for s in u["seritler"]:
                for p in s["paneller"]:
                    self.assertRegex(p["sayfa"], r"\d")
                    for b in p["balon"]:
                        self.assertIn(b["kim"], ("Defne", "Nuri"))
                for q in s["sorular"]:
                    self.assertEqual(len(q["secenekler"]), 5)

    def test_panels_are_numbered_images_that_exist(self) -> None:
        for u in self.d["uniteler"]:
            for s in u["seritler"]:
                for i, p in enumerate(s["paneller"], 1):
                    self.assertEqual(p["gorsel"], f"assets/ataturk-ilkeleri-1/cizgi/u{u['unite']}-s{s['id']}-p{i}.webp")
                    self.assertTrue((ROOT / "site" / p["gorsel"]).exists(), p["gorsel"])


    def test_strip_audio_lines_up_with_panels(self) -> None:
        """Şerit kaydı (s.ses) varsa: dosya site/audio altında, panel başına bir başlangıç zamanı."""
        for u in self.d["uniteler"]:
            for s in u["seritler"]:
                z = s.get("ses")
                if not z:
                    continue
                self.assertEqual(z["dosya"], f"audio/ataturk-ilkeleri-1/cizgi-u{u['unite']}-s{s['id']}.mp3")
                self.assertTrue((ROOT / "site" / z["dosya"]).exists(), z["dosya"])
                self.assertEqual(len(z["paneller"]), len(s["paneller"]))
                self.assertEqual(z["paneller"][0], 0)

    def test_semantic_check_flags_bad_audio(self) -> None:
        d = json.loads(json.dumps(self.d))
        s = d["uniteler"][0]["seritler"][0]
        s["ses"] = {"dosya": "audio/ataturk-ilkeleri-1/cizgi-yok.mp3", "sure": 1, "paneller": [0, 2], "kaynak": "x"}
        v = content_check.load_schema()
        self.assertEqual(v.errors(d, v.resolve("#/$defs/cizgi")), [])
        errs = content_check.semantic_cizgi(ROOT, "cizgi.json", d)
        self.assertTrue(any("dosya yok" in e for e in errs), errs)
        self.assertTrue(any("panel başlangıç sayısı" in e for e in errs), errs)
        self.assertTrue(any("artan ve süreden küçük" in e for e in errs), errs)


class TestEveryCourseCizgi(unittest.TestCase):
    """Skill (skills/cizgi-roman) ile eklenen her dersin senaryosu aynı kurallara uyar."""

    def test_schema_pages_and_images(self) -> None:
        self.assertGreaterEqual(len(ALL), 2)
        v = content_check.load_schema()
        for f in ALL:
            slug = f.parent.name
            d = json.loads(f.read_text(encoding="utf-8"))
            with self.subTest(slug=slug):
                self.assertEqual(v.errors(d, v.resolve("#/$defs/cizgi")), [])
                self.assertEqual(content_check.semantic_cizgi(ROOT, "cizgi.json", d), [])
                for u in d["uniteler"]:
                    for s in u["seritler"]:
                        for i, p in enumerate(s["paneller"], 1):
                            self.assertEqual(p["gorsel"], f"assets/{slug}/cizgi/u{u['unite']}-s{s['id']}-p{i}.webp")
                            self.assertRegex(p["sayfa"], r"\d")
                            for b in p["balon"]:
                                self.assertIn(b["kim"], {k["ad"].split()[0] for k in d["karakterler"]})
                        for q in s["sorular"]:
                            self.assertEqual(len(q["secenekler"]), 5)
                            self.assertRegex(q["sayfa"], r"\d")


class TestCizgiBudget(unittest.TestCase):
    """Çevrimdışı paket telefona iner: panel ve ünite boyutu bütçede, her panelin alt metni (sahne) dolu."""

    PANEL_MAX = 250_000      # bayt; en büyüğü 2026-12-26'da 229 KB
    PANEL_AVG_MAX = 150_000  # ünite ortalaması; en yükseği ~123 KB
    UNIT_MAX = 6_000_000     # harita dahil; en büyüğü osmanlica-1 Ü8, 5,2 MB
    ALT_MIN = 40             # karakter; sahne ekran okuyucuya alt metin olarak gider

    def test_every_unit_fits_the_offline_budget(self) -> None:
        for f in ALL:
            d = json.loads(f.read_text(encoding="utf-8"))
            for u in d["uniteler"]:
                files = [p["gorsel"] for s in u["seritler"] for p in s["paneller"]]
                if u.get("harita"):
                    files.append(u["harita"]["gorsel"])
                sizes = {x: (ROOT / "site" / x).stat().st_size for x in files}
                with self.subTest(slug=f.parent.name, unite=u["unite"]):
                    big = {x: n for x, n in sizes.items() if n > self.PANEL_MAX}
                    self.assertEqual(big, {}, "panel 250 KB'ı aşıyor: WebP kalitesini düşür")
                    self.assertLessEqual(sum(sizes.values()) / len(sizes), self.PANEL_AVG_MAX)
                    self.assertLessEqual(sum(sizes.values()), self.UNIT_MAX)

    def test_every_panel_has_a_real_alt_text(self) -> None:
        for f in ALL:
            d = json.loads(f.read_text(encoding="utf-8"))
            for u in d["uniteler"]:
                for s in u["seritler"]:
                    for i, p in enumerate(s["paneller"], 1):
                        with self.subTest(slug=f.parent.name, panel=f"u{u['unite']}-s{s['id']}-p{i}"):
                            self.assertGreaterEqual(len(p["sahne"].strip()), self.ALT_MIN)
        self.assertIn('alt="${esc(p.sahne)}"', APP)


class TestCizgiReport(unittest.TestCase):
    """Panel altındaki "Hata bildir" #/talep formunu ünite, şerit, panel ve kitap sayfasıyla doldurur."""

    def test_panel_links_to_a_prefilled_report(self) -> None:
        self.assertIn('class="cz-report" href="${czReportHref(c, u, s, p, i)}"', APP)
        m = re.search(r"const czReportHref = \(c, u, s, p, i\) => (.+);\n", APP)
        self.assertIsNotNone(m)
        self.assertIn('encodeURIComponent("Hata bildirimi")', m.group(1))
        self.assertIn("kitap s. ${p.sayfa}", m.group(1))

    @unittest.skipUnless(shutil.which("node"), "node yok")
    def test_link_round_trips_through_the_router(self) -> None:
        helper = re.search(r"  const czReportHref = .+;\n", APP).group(0)
        parse = APP[APP.index("  function parseLoc() {"):APP.index("    }\n", APP.index("queryPart.split"))] + "    }\n    return query;\n  }\n"
        js = "\n".join([
            "const safeDecode = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };",
            "let location = { hash: '' };",
            helper, parse,
            'location.hash = czReportHref({ slug: "turk-dili-1" }, { unite: 3 }, { id: 2 }, { sayfa: "54-55" }, 0);',
            "process.stdout.write(JSON.stringify(parseLoc()));",
        ])
        out = subprocess.run(["node"], input=js, capture_output=True, text=True, encoding="utf-8", check=True).stdout  # stdin: the data outgrows the argv limit
        q = json.loads(out)
        self.assertEqual(q["tur"], "Hata bildirimi")
        self.assertEqual(q["ders"], "turk-dili-1")
        self.assertEqual(q["mesaj"], "Çizgi roman, Ünite 3, Şerit 2, panel 1 (kitap s. 54-55). Sorun: ")

    def test_form_prefills_and_refuses_an_empty_problem(self) -> None:
        self.assertIn('${esc(String(query.mesaj || "").slice(0, 300))}</textarea>', APP)
        self.assertIn("if (/Sorun:\\s*$/.test(f.mesaj.value))", APP)


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestCizgiEffect(unittest.TestCase):
    """#/analiz: çizgi romanlı ve romansız ünitelerde sınav tipi doğruluk; şerit soruları (z:) sayılmaz."""

    def test_groups_exam_answers_by_comic_units(self) -> None:
        start = APP.index("  const CZ_MIN = 20;")
        block = APP[start:APP.index("  function czEffectHtml()", start)]
        js = "\n".join([
            "function accuracyOf(list) { let r = 0, w = 0; for (const c of list) { r += c.right || 0; w += c.wrong || 0; } return { r, w, n: r + w, p: r + w ? r / (r + w) : 0 }; }",
            'const sourceOf = (id) => id.split(":")[0];',
            'const COURSES = [{ slug: "a", cizgi: [{ unite: 3 }] }, { slug: "b", cizgi: [] }];',
            'const QB = new Map([["p:a:1", { slug: "a", unit: 3 }], ["u:a:4:x", { slug: "a", unit: 4 }], ["z:a:3:1:0", { slug: "a", unit: 3 }], ["f:b:1", { slug: "b", unit: 3 }]]);',
            "const questionBank = () => QB;",
            'const study = { cards: { "p:a:1": { right: 3, wrong: 1 }, "u:a:4:x": { right: 1, wrong: 1 }, "z:a:3:1:0": { right: 9 }, "f:b:1": { right: 5 } } };',
            block,
            "process.stdout.write(JSON.stringify(czEffect()));",
        ])
        out = subprocess.run(["node"], input=js, capture_output=True, text=True, encoding="utf-8", check=True).stdout  # stdin: the data outgrows the argv limit
        r = json.loads(out)
        self.assertEqual((r["y"]["r"], r["y"]["n"]), (3, 4))  # şerit sorusu ve çizgi romansız ders dışarıda
        self.assertEqual((r["n"]["r"], r["n"]["n"]), (1, 2))
        self.assertIn("${czEffectHtml()}", APP)


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestCizgiConceptPanel(unittest.TestCase):
    """#/kavram: cevap açılınca kavramın çizgi roman paneli (küçük görsel + bağlantı), yalnız emin eşleşmede."""

    def _hit(self, term: str, definition: str) -> object:
        start = APP.index("  const CZ_STOP = new Set(")
        block = APP[start:APP.index("  function czWords(u, col)", start)]
        d = json.loads((ROOT / "data" / "turk-dili-1" / "cizgi.json").read_text(encoding="utf-8"))
        js = "\n".join([
            "const window = { CIZGI: { 'turk-dili-1': " + json.dumps(d, ensure_ascii=False) + " } };",
            "const CIZGI = () => window.CIZGI || {};",
            block,
            "process.stdout.write(JSON.stringify(czPanelHit('turk-dili-1', 0, " + json.dumps(f"{term} {definition}", ensure_ascii=False) + ")));",
        ])
        out = subprocess.run(["node"], input=js, capture_output=True, text=True, encoding="utf-8", check=True).stdout  # stdin: the data outgrows the argv limit
        return json.loads(out)

    def test_hit_carries_the_panel_picture(self) -> None:
        d = json.loads((ROOT / "data" / "turk-dili-1" / "cizgi.json").read_text(encoding="utf-8"))
        u = d["uniteler"][0]
        p = u["seritler"][0]["paneller"][0]
        hit = self._hit(p["kanca"], " ".join(b["metin"] for b in p["balon"]))
        self.assertIsNotNone(hit)
        self.assertEqual(set(hit) >= {"href", "gorsel", "sahne"}, True)
        self.assertTrue((ROOT / "site" / hit["gorsel"]).is_file())
        self.assertIn(f"/cizgi/{u['unite']}?p=", hit["href"])

    def test_unrelated_concept_gets_no_panel(self) -> None:
        self.assertIsNone(self._hit("Fotosentez", "Bitkilerin ışıkla besin üretmesi"))

    def test_card_back_and_route_use_it(self) -> None:
        self.assertIn("${kPanel(k)}${hookBox(id)}</div>", APP)
        self.assertIn("czPanelHit(k.slug, u, `${k.term} ${k.def}`)", APP)
        self.assertIn("(c.chapters[k.n - 1] || {}).bookCheck || {}).uniteler || [k.n]", APP)
        self.assertIn('parts[0] === "kavram") { need.add("interactive"); if (COURSES.some((c) => (c.cizgi || []).length)) need.add("cizgi"); }', APP)


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestCizgiMapPins(unittest.TestCase):
    """Harita durağı: renk şerit sorularının ilk cevaplarından; kart önce sorar, kancayı ve tuzağı sonra açar."""

    def _run(self, expr: str) -> object:
        start = APP.index("  const CZ_PIN = {")
        block = APP[start:APP.index("  function czPinHtml(", start)]
        out = subprocess.run(["node", "-e", block + "\nprocess.stdout.write(JSON.stringify(" + expr + "));"],
                             capture_output=True, text=True, encoding="utf-8", check=True).stdout
        return json.loads(out)

    def test_state_follows_first_answers(self) -> None:
        self.assertEqual(self._run("[czPinState([]), czPinState([undefined, undefined]), czPinState([1, undefined]), czPinState([1, 1]), czPinState([1, 0])]"),
                         ["new", "new", "part", "ok", "bad"])

    def test_hook_is_split_from_its_exam_trap(self) -> None:
        self.assertEqual(self._run('czHookParts("Kapı = Mondros. SINAVDA: tuzak şık")'), ["Kapı = Mondros.", "SINAVDA: tuzak şık"])
        self.assertEqual(self._run('czHookParts("Doğu-K, Batı-A")'), ["Doğu-K, Batı-A", ""])
        self.assertEqual(self._run('czHookParts("SINAVDA: boşluk = bâb.")'), ["", "SINAVDA: boşluk = bâb."])

    def test_map_renders_buttons_cards_and_repaints(self) -> None:
        self.assertIn("return s ? czPinHtml(c, u, s, h, st) : \"\";", APP)
        self.assertIn("return s ? czPinCardHtml(s) : \"\";", APP)
        self.assertIn('data-cz-pin="${s.id}" aria-expanded="false" aria-controls="cz-pc-${s.id}"', APP)
        self.assertIn('<div class="cz-pc-a" hidden>', APP)
        self.assertIn("czPaintPin(li.dataset.czQ);", APP)
        for f in ALL:
            d = json.loads(f.read_text(encoding="utf-8"))
            for u in d["uniteler"]:
                ids = {s["id"] for s in u["seritler"]}
                for h in (u.get("harita") or {}).get("duraklar", []):
                    with self.subTest(slug=f.parent.name, unite=u["unite"], serit=h["serit"]):
                        self.assertIn(h["serit"], ids)
                        self.assertTrue(0 <= h["x"] <= 100 and 0 <= h["y"] <= 100)


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestCizgiPrintSummary(unittest.TestCase):
    """Yazdır → "Tek sayfa özet": harita, durak durak kancalar (tuzak ayrı), kitap sayfaları; yoğunluk sınıfı."""

    def _html(self, slug: str, unite: int, img: bool = True) -> str:
        start = APP.index("  const CZ_PIN = {")
        pins = APP[start:APP.index("  function czPinHtml(", start)]
        start = APP.index("  const CZ_PRINT_DENSE =")
        printer = APP[start:APP.index("  // Panel hata bildirimi:", start)]
        label = re.search(r"  function czLabel\(k\) \{.*?\n  \}\n", APP, re.S).group(0)
        js = "\n".join([
            "const fs = require('fs');",
            f"const D = JSON.parse(fs.readFileSync({json.dumps(str(ROOT / 'data' / slug / 'cizgi.json'))}, 'utf8'));",
            "const esc = (s) => String(s ?? '').replace(/[&<>\"']/g, (c) => '&#' + c.charCodeAt(0) + ';');",
            "const study = { cizgi: {} }; const CONFIG = { name: 'Site' };",
            "const cizgiUnit = (c, n) => ({ u: D.uniteler.find((x) => x.unite === n) });",
            label, pins, printer,
            f"process.stdout.write(printCizgiHtml({{ c: {{ slug: {json.dumps(slug)}, subject: 'Ders' }}, n: {unite} }}, {{ img: {'true' if img else 'false'} }}));",
        ])
        return subprocess.run(["node", "-e", js], capture_output=True, text=True, encoding="utf-8", check=True).stdout

    def test_summary_lists_every_stop_with_pages_and_traps(self) -> None:
        d = json.loads((ROOT / "data" / "ataturk-ilkeleri-1" / "cizgi.json").read_text(encoding="utf-8"))
        u = next(x for x in d["uniteler"] if x["unite"] == 5)
        html = self._html("ataturk-ilkeleri-1", 5)
        self.assertEqual(html.count('class="pz-stop"'), len(u["seritler"]))
        for s in u["seritler"]:
            self.assertIn(f"Kitap s. {s['sayfalar']}", html)
        self.assertIn('class="pz-traps"', html)
        self.assertNotIn("SINAVDA", html.split('class="pz-traps"')[0].split('class="pz-stops"')[1])  # tuzak kanca listesinde değil
        self.assertIn('class="pz-map"', html)
        self.assertNotIn('class="pz-map"', self._html("ataturk-ilkeleri-1", 5, img=False))

    def test_long_units_get_a_denser_class(self) -> None:
        self.assertIn('class="pz"', self._html("osmanlica-1", 1))
        self.assertIn('class="pz pz-d2 pz-d3"', self._html("osmanlica-1", 8))

    def test_print_dialog_offers_it_on_comic_pages(self) -> None:
        self.assertIn('if (c && parts[2] === "cizgi" && cizgiUnit(c, +parts[3] || 0).u) out.cizgi = { c, n: +parts[3] || 0 };', APP)
        self.assertIn('const def = t.sheet ? "sheet" : t.cizgi ? "cizgi" : "page";', APP)
        self.assertIn('kind === "cizgi" ? printCizgiHtml(t.cizgi, prefs)', APP)


class TestCizgiCompleteness(unittest.TestCase):
    """Her ünite kural, en az 5 tuzak ve özetle gelir (SKILL.md adım 4); bilinen eksikler aşağıda, tamamlanınca silinir."""

    EKSIK_OZET = {("turk-dili-1", 6)}
    ON_SAYFA_YOK = {"ataturk-ilkeleri-1"}  # kitabın ön sayfa sayısı henüz ölçülmedi

    def units(self):
        for f in ALL:
            for u in json.loads(f.read_text(encoding="utf-8"))["uniteler"]:
                yield f.parent.name, u

    def test_every_unit_has_rule_traps_and_summary(self) -> None:
        for slug, u in self.units():
            with self.subTest(slug=slug, unite=u["unite"]):
                self.assertIsInstance(u.get("kural"), dict)
                self.assertGreaterEqual(len(u.get("tuzaklar") or []), 5)
                if (slug, u["unite"]) not in self.EKSIK_OZET:
                    self.assertTrue((u.get("ozet") or {}).get("satirlar"), "özet yok")

    def test_known_gaps_are_still_gaps(self) -> None:
        have = {(slug, u["unite"]) for slug, u in self.units() if (u.get("ozet") or {}).get("satirlar")}
        self.assertEqual(self.EKSIK_OZET & have, set(), "özet eklendi: EKSIK_OZET'ten sil")

    def test_comic_courses_record_the_book_front_matter(self) -> None:
        courses = json.loads((ROOT / "courses.json").read_text(encoding="utf-8"))
        for f in ALL:
            slug = f.parent.name
            n = courses[slug].get("kitap_on_sayfa")
            with self.subTest(slug=slug):
                if slug in self.ON_SAYFA_YOK:
                    self.assertIsNone(n, "ölçüldü: ON_SAYFA_YOK'tan sil")
                else:
                    self.assertIsInstance(n, int)
                    self.assertGreaterEqual(n, 0)


class TestCizgiStyleRules(unittest.TestCase):
    """content_check.style_cizgi: SKILL.md adım 4'teki yazım kuralları her derste ve yeni ünitede otomatik denetlenir."""

    def setUp(self) -> None:
        self.d = json.loads((ROOT / "data" / "turk-dili-1" / "cizgi.json").read_text(encoding="utf-8"))
        self.u = self.d["uniteler"][0]

    def errs(self) -> list[str]:
        return content_check.style_cizgi("cizgi.json", self.d)

    def test_every_course_follows_the_rules(self) -> None:
        for f in ALL:
            with self.subTest(slug=f.parent.name):
                self.assertEqual(content_check.style_cizgi(f.name, json.loads(f.read_text(encoding="utf-8"))), [])

    def test_title_case(self) -> None:
        bad = content_check.cz_title_errors
        for ok in ("İmam Ortada mı", "Çözülemeyen ya da Geçici", "Ya İstiklal Ya Ölüm", "Zeyd b. Ali ve Kılıçlı İmam",
                   "Esre (i) · Mavi Su", "Mu'tezile ve Beş Kandil", "Ve Sonra: Ve Gelir", "el-Menzile Kapısı",
                   "Sakarya'dan İzmir'e", "1921'in İlk Baharı", "Şîa Ne Demek, Onu Ayıran Ne?"):
            self.assertEqual(bad(ok), [], ok)
        self.assertEqual(bad("Ünlü Ve Ünsüz"), ["Ve"])
        self.assertEqual(bad("Doğru Mu Yanlış Mı"), ["Mu", "Mı"])
        self.assertEqual(bad("Çözülemeyen Ya Da Geçici"), ["Ya", "Da"])
        self.assertEqual(bad("Zeyd B. Ali"), ["B."])
        self.assertEqual(bad("Ünlü düşmesi"), ["düşmesi"])

    def test_title_fields_are_checked(self) -> None:
        self.u["seritler"][0]["baslik"] = "Konak kapısı"
        self.u["kural"]["a"]["etiket"] = "Dar Geçit · ünlü Olayı"
        self.u["ozet"]["sutunlar"][0] = "Durak Ve Yer"
        self.u["ozet"]["satirlar"][1][0] = "Uyum sokağı"
        e = self.errs()
        for what in ("şerit 1 başlığı", "kural a etiketi", "özet sütunu", "özet satır başlığı"):
            self.assertTrue(any(what in x for x in e), (what, e))

    def test_every_item_has_a_page_inside_the_unit(self) -> None:
        del self.u["ozet"]["sayfa"]
        self.u["tuzaklar"][0]["sayfa"] = "200"
        self.u["seritler"][1]["sorular"][0]["sayfa"] = "65-66"
        e = self.errs()
        self.assertTrue(any("özet: kitap sayfası yok" in x for x in e), e)
        self.assertTrue(any("tuzak 1: s. 200 ünite aralığının" in x for x in e), e)
        self.assertTrue(any("şerit 2 soru 1: s. 65-66" in x for x in e), e)

    def test_trap_points_at_a_panel_on_its_page(self) -> None:
        t = self.u["tuzaklar"][0]
        t["serit"], t["panel"] = 1, 1  # şerit 1 panel 1 ünlüler sayfasında, tuzak s. 80'de
        self.assertTrue(any("tuzak 1 'Okuyorum'" in x and "örtüşmüyor" in x for x in self.errs()))
        t["panel"] = 99
        self.assertTrue(any("tuzak 1: şerit 1 panel 99 yok" in x
                            for x in content_check.semantic_cizgi(ROOT, "cizgi.json", self.d)))

    def test_summary_cells_are_short_terms_without_slash(self) -> None:
        o = self.u["ozet"]
        o["satirlar"][0][o["a"]] = "kalın/ince; düz-yuvarlak"
        o["satirlar"][1][o["b"]] = "ünsüz uyumu; sert ünsüzden sonra gelen ek de sertleşir"
        e = self.errs()
        self.assertTrue(any("hücresinde '/'" in x for x in e), e)
        self.assertTrue(any("uzun terim (7 sözcük)" in x for x in e), e)
        self.assertEqual(content_check.CZ_TERM_WORDS, 5)


class TestHarekeGame(unittest.TestCase):
    """Hareke oyunu (u.hareke): kelimeler kitabın bâb listelerinden, hareke suyla aynı, ilk kare cevabı söylemez."""

    def setUp(self) -> None:
        d = json.loads((ROOT / "data" / "osmanlica-1" / "cizgi.json").read_text(encoding="utf-8"))
        self.u = next(x for x in d["uniteler"] if x["unite"] == 8)

    def test_gate_catches_a_wrong_vowel_panel_repeat_and_missing_water(self) -> None:
        self.assertEqual(content_check.semantic_hareke("u8", self.u), [])
        w = self.u["hareke"]
        w[0]["su"] = "b"
        w[1]["panel"] = 9
        w.append(dict(w[2]))
        self.u["hareke"] = [x for x in w if not (x["serit"] == 6 and x["su"] == "b")]
        errs = content_check.semantic_hareke("u8", self.u)
        for what in ("'mükrim': ikinci aslî harfin", "'muhzır': şerit 2 panel 9 yok", "'muhric': iki kez", "şerit 6 iki sudan"):
            self.assertTrue(any(what in e for e in errs), (what, errs))

    def test_words_come_from_the_unit_comic(self) -> None:
        """Panel metni kitaptan denetlendi; panelde geçmeyen tek kelime müte'arrez, kitap s. 148 listesinde."""
        text = {(s["id"], i): p["kanca"] + " ".join(b["metin"] for b in p["balon"])
                for s in self.u["seritler"] for i, p in enumerate(s["paneller"], 1)}
        out = [w["okunus"] for w in self.u["hareke"] if w["okunus"] not in text[(w["serit"], w["panel"])]]
        self.assertEqual(out, ["müte'arrez"])

    @unittest.skipUnless(shutil.which("node"), "node yok")
    def test_round_and_answers(self) -> None:
        i = APP.index("  const czBab = ")
        js = APP[i:APP.index("  function czHarekeHtml", i)]
        run = subprocess.run(["node", "-"], capture_output=True, text=True, encoding="utf-8", timeout=60, input=f"""
            const shuffle = (a) => a, otaBare = (s) => s.replace(/[\\u064B-\\u0652\\u0670]/g, "");
            const u = {json.dumps(self.u, ensure_ascii=False)};
            {js}
            const by = (o) => u.hareke.find((w) => w.okunus === o);
            console.log(JSON.stringify({{
              round: czHarekeRound(u).map((w) => [w.serit, w.su]), bab: czBab(u, by("mükrim")),
              twins: u.hareke.filter((w) => czTwin(u, w)).map((w) => w.okunus),
              say: czHarekeSay(u, by("mükrim"), true), wrong: czHarekeSay(u, by("münker"), false),
              sedde: ["müderris", "mükerrem", "mükrim"].map((o) => /şeddenin/.test(czHarekeSay(u, by(o), true)[1].metin)) }}));""")
        self.assertEqual(run.returncode, 0, run.stderr)
        r = json.loads(run.stdout)
        self.assertEqual(r["round"], [[s, k] for s in range(2, 7) for k in "ab"])
        self.assertEqual(r["bab"], "İf'âl")
        self.assertEqual(r["twins"], ["mükrim", "mükerrem", "müte'arrız", "müte'arrez"])
        self.assertIn("harf ر esreli", r["say"][1]["metin"])
        self.assertIn("mükerrem, “ikram olunmuş” (Tef'îl)", r["say"][2]["metin"])
        self.assertIn("harf ك üstünlü", r["wrong"][1]["metin"])
        self.assertEqual(r["sedde"], [True, False, False])  # şedde + esre üstüne benzer, yalnız orada uyarılır

    def test_first_frame_does_not_show_the_water(self) -> None:
        self.assertIn("fig(pan(w, 1),", APP)
        self.assertTrue(all(w["panel"] > 1 for w in self.u["hareke"]))


class TestCizgiBundle(unittest.TestCase):
    def test_player_prefers_recording_then_device_voice(self) -> None:
        i = APP.index("function bindCizgi")
        body = APP[i:APP.index("data-cz-q", i)]
        self.assertLess(body.index("a.src = s.ses.dosya"), body.index("await voicesReady"))
        self.assertIn("czMark(s.id", body)

    def test_strip_end_moves_on_to_the_next_strip(self) -> None:
        i = APP.index("function bindCizgi")
        body = APP[i:APP.index("data-cz-q", i)]
        self.assertIn("czDone(b, tok)", body[body.index("a.onended"):])
        self.assertIn("if (i >= parts.length) { czDone(b, tok); return; }", body)
        self.assertRegex(body, r"setTimeout\(\(\) => \{[^}]*tok !== czTok[\s\S]*?czPlay\(nb, 0\);\s*\}, 2000\)")

    def test_strip_resumes_where_it_was_left(self) -> None:
        """Durdurulan şerit study.aud'da kalır; düğme oradan sürer, panel/çubuk/Baştan başka yerden başlatır."""
        i = APP.index("function bindCizgi")
        body = APP[i:APP.index("data-cz-q", i)]
        self.assertIn("czSaveAudio(czCur, czAud.currentTime", body)
        self.assertIn("(b.onclick = () => czPlay(b))", body)
        self.assertIn("czPlay(b, { panel: +k })", body)
        self.assertIn("czPlay(b, +sk.value)", body)
        self.assertIn("czPlay(b, 0)", body)
        self.assertIn("if (s) czSetPos(s, null);", body[body.index("const czDone"):])
        self.assertIn("s.ses.paneller[panelAt]", body)
        self.assertIn('data-cz-from="${s.id}:${i}"', APP)
        self.assertIn('data-cz-seek="${s.id}"', APP)

    def test_strip_audio_goes_into_the_audio_pack(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            site = Path(tmp)
            (site / "audio" / "x").mkdir(parents=True)
            (site / "audio" / "x" / "cizgi-u1-s1.mp3").write_bytes(b"ID3abc")
            course = {"slug": "x", "cizgi": [{"unite": 1, "baslik": "b", "seritler": 1, "gorseller": [],
                                               "sesler": ["audio/x/cizgi-u1-s1.mp3"]}]}
            packs = build_mod.offline_packs(site, [course], {})["packs"]
            self.assertEqual([f[0] for f in packs["x-ses"]["files"]], ["audio/x/cizgi-u1-s1.mp3"])

    def test_cizgi_js_is_a_shell_file_and_lazy_bundle(self) -> None:
        self.assertIn("cizgi.js", build_mod.SHELL_FILES)
        self.assertRegex(APP, r'cizgi: "cizgi\.js"')
        self.assertIn('parts[2] === "cizgi") need.add("cizgi")', APP)

    def test_write_cizgi_bundles_each_course(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "data" / "x").mkdir(parents=True)
            (root / "data" / "x" / "cizgi.json").write_text('{"uniteler": []}', encoding="utf-8")
            (root / "site").mkdir()
            build_mod.write_cizgi(root, root / "site", ["x", "y"])
            js = (root / "site" / "cizgi.js").read_text(encoding="utf-8")
            self.assertEqual(js, 'window.CIZGI = {"x":{"uniteler":[]}};\n')

    def test_write_cizgi_adds_the_strip_video_when_the_mp4_exists(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "data" / "x").mkdir(parents=True)
            (root / "data" / "x" / "cizgi.json").write_text(
                '{"uniteler": [{"unite": 2, "seritler": [{"id": 1, "paneller": []}, {"id": 2, "paneller": []}]}]}',
                encoding="utf-8")
            video = root / "site" / "assets" / "x" / "cizgi-video"
            video.mkdir(parents=True)
            (video / "u2-s1.mp4").write_bytes(b"\x00")
            build_mod.write_cizgi(root, root / "site", ["x"])
            js = (root / "site" / "cizgi.js").read_text(encoding="utf-8")
            seritler = json.loads(js.split("=", 1)[1].strip().rstrip(";"))["x"]["uniteler"][0]["seritler"]
            self.assertEqual(seritler[0]["video"], "assets/x/cizgi-video/u2-s1.mp4")
            self.assertNotIn("video", seritler[1])

    def test_write_cizgi_adds_the_panel_clip_when_the_mp4_exists(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "data" / "x").mkdir(parents=True)
            (root / "data" / "x" / "cizgi.json").write_text(
                '{"uniteler": [{"unite": 2, "seritler": [{"id": 1, "paneller": [{}, {}]}]}]}', encoding="utf-8")
            video = root / "site" / "assets" / "x" / "cizgi-video"
            video.mkdir(parents=True)
            (video / "u2-s1-p2.mp4").write_bytes(b"\x00")
            build_mod.write_cizgi(root, root / "site", ["x"])
            js = (root / "site" / "cizgi.js").read_text(encoding="utf-8")
            serit = json.loads(js.split("=", 1)[1].strip().rstrip(";"))["x"]["uniteler"][0]["seritler"][0]
            self.assertEqual(serit["paneller"], [{}, {"klip": "assets/x/cizgi-video/u2-s1-p2.mp4"}])
            self.assertNotIn("video", serit)

    def test_panel_clip_plays_muted_and_only_on_tap(self) -> None:
        body = APP[APP.index('querySelectorAll("[data-cz-klip]")'):]
        body = body[:body.index("const allBtn")]
        self.assertIn("b.onclick", body)
        self.assertIn("v.muted = true", body)
        self.assertIn("v.hidden = v.ended", body)  # the drawing (and its memory hook) comes back at the end
        self.assertNotIn("autoplay", body)

    def test_every_panel_clip_belongs_to_a_panel(self) -> None:
        for f in (ROOT / "site" / "assets").glob("*/cizgi-video/u*-s*-p*.mp4"):
            slug = f.parent.parent.name
            d = json.loads((ROOT / "data" / slug / "cizgi.json").read_text(encoding="utf-8"))
            names = {Path(p["gorsel"]).stem for u in d["uniteler"] for s in u["seritler"] for p in s["paneller"]}
            self.assertIn(f.stem, names)

    def test_write_cizgi_writes_captions_for_each_video(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "data" / "x").mkdir(parents=True)
            (root / "data" / "x" / "cizgi.json").write_text(
                '{"uniteler": [{"unite": 1, "seritler": [{"id": 1, "video": "assets/x/cizgi-video/u1-s1.mp4",'
                ' "ses": {"sure": 10.0, "paneller": [0.0, 4.0]},'
                ' "paneller": [{"balon": [{"kim": "D", "metin": "Birinci."}], "sahne": "x"},'
                ' {"sahne": "İkinci sahne.", "balon": []}]}]}]}',
                encoding="utf-8")
            video = root / "site" / "assets" / "x" / "cizgi-video"
            video.mkdir(parents=True)
            (video / "u1-s1.mp4").write_bytes(b"\x00")
            build_mod.write_cizgi(root, root / "site", ["x"])
            vtt = (video / "u1-s1.vtt").read_text(encoding="utf-8")
            self.assertTrue(vtt.startswith("WEBVTT"))
            self.assertIn("00:00:00.000 --> 00:00:04.000", vtt)
            self.assertIn("00:00:04.000 --> 00:00:10.000", vtt)
            self.assertIn("Birinci.", vtt)
            self.assertIn("İkinci sahne.", vtt)

    def test_strip_video_references_point_at_existing_files(self) -> None:
        seen = 0
        for path in sorted((ROOT / "data").glob("*/cizgi.json")):
            slug = path.parent.name
            d = json.loads(path.read_text(encoding="utf-8"))
            for u in d.get("uniteler") or []:
                for s in u.get("seritler") or []:
                    if "video" not in s:
                        continue
                    seen += 1
                    self.assertIn(f"assets/{slug}/cizgi-video/", s["video"])
                    self.assertTrue((ROOT / "site" / s["video"]).exists(), s["video"])
        self.assertGreater(seen, 0)

    def test_only_one_strip_video_plays_at_a_time(self) -> None:
        self.assertIn('document.addEventListener("play"', APP)
        self.assertIn("v.pause()", APP)

    def test_progress_is_reset_with_results(self) -> None:
        self.assertTrue(re.search(r'"karne", "cizgi"\]\) study\[k\]', APP))

    def test_strip_question_lands_on_a_panel_that_cites_its_pages(self) -> None:
        """Soru → panel eşleşmesi sayfa kesişimiyle yapılır; tam metin eşitliği üst üste binen
        sayfaları ("166-167" ≠ "166-168") kaçırdığı için kalktı. Kanca yalnız sayfası gerçekten
        kesişen panele bağlanır."""
        i = APP.index("for (const [slug, d] of Object.entries(window.CIZGI")
        body = APP[i:APP.index("bankCache = bank", i)]
        self.assertIn("pageSet(cq.sayfa)", body)
        self.assertIn("findIndex(cites)", body)
        self.assertNotIn("String(p.sayfa) === String(cq.sayfa)", body)
        self.assertIn("cited ? `Kanca:", body)

    def test_a_stale_panel_link_falls_back_to_the_strip_start(self) -> None:
        """`?p=s3p99` gibi aralık dışı bir derin bağlantı şeridin ilk paneline düşer, sessizce kaybolmaz."""
        i = APP.index("function bindCizgi")
        body = APP[i:APP.index("data-cz-q", i)]
        self.assertIn("getElementById(`s${pm[1]}p1`)", body)

    @unittest.skipUnless(shutil.which("node"), "node yok: sayfa ayrıştırması koşulamıyor")
    def test_page_parsing_agrees_with_the_content_gate(self) -> None:
        """Aynı kural iki yerde: app.js `pageSet` ile content_check `cz_pages` aynı kümedir."""
        i = APP.index("function pageSet")
        j = APP.index("// id -> { q, slug", i)
        specs = ["", "0", "5", "12-13", "7, 13", "166-167", "37, 41", "41, 55", "13", "12-14"]
        script = (APP[i:j] + "\nconsole.log(JSON.stringify("
                  + json.dumps(specs) + ".map((s) => [...pageSet(s)].sort((a, b) => a - b))));\n")
        run = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=60)
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertEqual(json.loads(run.stdout),
                         [sorted(content_check.cz_pages(s)) for s in specs])


def _load_video_module():
    spec = importlib.util.spec_from_file_location(
        "cizgi_video_mod", ROOT / "scripts" / "cizgi_video.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class _FakeImage:
    """Pillow-free stand-in carrying grayscale rows: enough for trim_blank_top."""

    def __init__(self, rows: list[bytearray]) -> None:
        self._rows = rows
        self.size = (len(rows[0]), len(rows))

    @property
    def height(self) -> int:
        return self.size[1]

    def convert(self, mode: str) -> "_FakeImage":
        assert mode == "L"
        return self

    def load(self):
        rows = self._rows

        class _Pixel:
            def __getitem__(self, xy: tuple[int, int]) -> int:
                return rows[xy[1]][xy[0]]

        return _Pixel()

    def crop(self, box: tuple[int, int, int, int]) -> "_FakeImage":
        left, top, right, bottom = box
        return _FakeImage([row[left:right] for row in self._rows[top:bottom]])


def _rows(width: int, height: int, top: int, varied: bool) -> list[bytearray]:
    blank = bytearray([247]) * width
    rows = []
    for y in range(height):
        if y < top or not varied:
            rows.append(bytearray(blank))
        else:
            rows.append(bytearray((x * 7 + y * 5) % 256 for x in range(width)))
    return rows


class TestCizgiVideo(unittest.TestCase):
    """scripts/cizgi_video.py: panel pencereleri, Arapça koşular, boş bant kırpma."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.mod = _load_video_module()

    def test_windows_follow_the_audio(self) -> None:
        for starts, sure, actual in (([0.0, 15.31, 40.2], 60.0, 63.4),
                                     ([0.0, 10.0], 22.5, 22.5),
                                     ([0.0], 30.0, 12.0)):
            w = self.mod.panel_windows(starts, sure, actual)
            self.assertEqual([s for s, _ in w], starts)
            self.assertEqual(w[-1][1], max(actual, sure))
            self.assertTrue(all(e > s for s, e in w))

    def test_arabic_runs_are_split_right_to_left(self) -> None:
        text = "İranlılar üç harf ekledi: pe پ, çe چ, je ژ."
        runs = self.mod.segs(text)
        self.assertEqual("".join(t for t, _ in runs), text)
        self.assertEqual([d for _, d in runs if d], ["rtl", "rtl", "rtl"])

    def test_trim_blank_top_only_cuts_a_reserved_band(self) -> None:
        flat = _FakeImage(_rows(300, 300, top=120, varied=True))
        self.assertEqual(self.mod.trim_blank_top(flat).height, 180)
        busy = _FakeImage(_rows(300, 300, top=0, varied=True))
        self.assertEqual(self.mod.trim_blank_top(busy).height, 300)


class TestCizgiSesYerel(unittest.TestCase):
    """scripts/cizgi_ses_yerel.py: TTS'e giden okunuş (model rakamları okuyamıyor)."""

    @classmethod
    def setUpClass(cls) -> None:
        sp = importlib.util.spec_from_file_location("cizgi_ses_yerel", ROOT / "scripts" / "cizgi_ses_yerel.py")
        cls.mod = importlib.util.module_from_spec(sp)
        sp.loader.exec_module(cls.mod)

    def test_numbers_years_and_abbreviations_are_spelled_out(self) -> None:
        o = self.mod.okunus
        self.assertEqual(o("1240'ta II. Gıyâseddin"), "bin iki yüz kırkta İkinci Gıyâseddin")
        self.assertEqual(o("15. yüzyılın"), "on beşinci yüzyılın")
        self.assertEqual(o("Hz. Hüseyin"), "Hazreti Hüseyin")
        self.assertEqual(o("Muhammed b. Abdülvahhâb (1703-1792), Selefiyye"),
                         "Muhammed bin Abdülvahhâb, bin yedi yüz üç ile bin yedi yüz doksan iki, Selefiyye")
        self.assertEqual(o("'Hak-Muhammed-Ali' pe پ"), "'Hak Muhammed Ali' pe")

    def test_misread_words_get_their_tts_spelling(self) -> None:
        o = self.mod.okunus
        self.assertEqual(o("Baba İshak önderliğinde"), "Baba İs hak önderliğinde")
        self.assertEqual(o("ictihat kapısını"), "içtihat kapısını")
        self.assertEqual(o("birkaç özlü söz"), "birkaç öz lü söz")
        self.assertEqual(o("fiil, isim; Fiillerin"), "fîil, isim; Fîillerin")
        self.assertEqual(o("ism-i fâ'il, ism-i mef'ûl, ef'al'in"), "ism i fâ il, ism i mef ûl, efal'in")

    def test_every_balloon_reaches_tts_without_digits(self) -> None:
        for f in ALL:
            for u in json.loads(f.read_text(encoding="utf-8"))["uniteler"]:
                for s in u["seritler"]:
                    for p in s["paneller"]:
                        for b in p["balon"]:
                            self.assertNotRegex(self.mod.okunus(b["metin"]), r"\d", (f.parent.name, u["unite"], s["id"]))

    def test_noise_check_passes_a_gated_recording(self) -> None:
        # konuşma -20 dB, üretimin koyduğu tam sessizlik, gate sonrası taban -95 dB civarı, konuşma hemen söner
        clean = ([-20.0] * 150 + [-45.0] * 10 + [-95.0] * 60) * 5
        self.assertEqual(self.mod.ses_sorunlari(clean), [])

    def test_noise_check_flags_a_raised_floor_and_a_murmur_tail(self) -> None:
        noisy = ([-20.0] * 150 + [-76.0] * 60) * 5
        self.assertEqual(len(self.mod.ses_sorunlari(noisy)), 1)
        self.assertIn("gürültü", self.mod.ses_sorunlari(noisy)[0])
        tail = [-20.0] * 150 + [-50.0] * 40 + [-95.0] * 60 + [-20.0] * 150 + [-95.0] * 60
        out = self.mod.ses_sorunlari(tail)
        self.assertEqual(out, ["1.5. saniyede 0.4 sn mırıltı kuyruğu"])

    def test_long_balloons_split_at_sentence_ends(self) -> None:
        t = "Birinci cümle burada biter. " * 6
        parts = self.mod.parcala(t.strip())
        self.assertGreater(len(parts), 1)
        self.assertTrue(all(len(x) <= 120 for x in parts))
        self.assertEqual(" ".join(parts), t.strip())


if __name__ == "__main__":
    unittest.main()
