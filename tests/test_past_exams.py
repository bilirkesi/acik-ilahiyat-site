"""coursegraph.past_exams birim testleri: ünite konfigürasyonu ve soru eşleme."""

from __future__ import annotations



import json

import sys

import unittest

from pathlib import Path



sys.path.insert(0, str(Path(__file__).resolve().parent.parent))



from coursegraph.past_exams import (

    COURSE_UNIT_CONFIGS,

    classify_unit,

    course_unit_cfg,

    extract_keywords,

    unit_keywords,

    unit_titles,

    unit_to_chapters,

)





class TestUnitConfigs(unittest.TestCase):

    def test_all_four_courses_configured(self) -> None:

        for slug in ("islam-mezhepleri-tarihi", "turk-dili-1", "ataturk-ilkeleri-1", "osmanlica-1"):

            self.assertIn(slug, COURSE_UNIT_CONFIGS)



    def test_unit_titles_counts(self) -> None:

        self.assertEqual(len(unit_titles("islam-mezhepleri-tarihi")), 10)

        self.assertEqual(len(unit_titles("turk-dili-1")), 8)

        self.assertEqual(len(unit_titles("ataturk-ilkeleri-1")), 8)

        self.assertEqual(len(unit_titles("osmanlica-1")), 8)



    def test_unknown_slug_falls_back_to_islam(self) -> None:

        # Geriye uyumluluk: bilinmeyen slug islam konfigürasyonuna düşer

        self.assertEqual(course_unit_cfg("yok-ders"), COURSE_UNIT_CONFIGS["islam-mezhepleri-tarihi"])



    def test_islam_unit3_maps_to_two_chapters(self) -> None:

        self.assertEqual(unit_to_chapters("islam-mezhepleri-tarihi")[3], [3, 4])



    def test_td_units_map_one_to_one(self) -> None:

        self.assertEqual(unit_to_chapters("turk-dili-1"), {i: [i] for i in range(1, 9)})



    def test_every_course_has_keywords_for_each_unit(self) -> None:

        # Not: anahtar kelime listeleri çıkmış vize sınıflandırması içindir; bazı

        # yeni derslerde (osmanlica-1) tüm üniteler henüz covered değil.

        for slug, cfg in COURSE_UNIT_CONFIGS.items():

            kws = unit_keywords(slug)

            for u in kws:

                self.assertIn(u, cfg["titles"], f"{slug} ünite {u} titles'ta yok")

                self.assertTrue(kws[u], f"{slug} ünite {u} anahtar kelime listesi boş")



    def test_islam_has_full_keyword_coverage(self) -> None:

        # İslam mezhepleri (varsayılan) her ünite için anahtar kelime içermeli

        kws = unit_keywords("islam-mezhepleri-tarihi")

        self.assertEqual(set(kws), set(range(1, 11)))





class TestExtractKeywords(unittest.TestCase):

    def test_known_terms_extracted(self) -> None:

        kw = extract_keywords("Mu'tezile mezhebinin kurucusu Vâsıl b. Atâ kimdir?")

        folded = [k.lower() for k in kw]

        self.assertTrue(any("tezile" in k or "tezile" in k.replace("'", "") for k in folded), kw)

        self.assertTrue(any("vâsıl" in k for k in folded), kw)



    def test_stopwords_excluded(self) -> None:

        kw = extract_keywords("Aşağıdakilerden hangisi doğrudur? hangilerinin değildir?")

        self.assertEqual(kw, [])



    def test_max_n_respected(self) -> None:

        stem = " ".join(f"Kelime{i}â{i}" for i in range(12))

        self.assertLessEqual(len(extract_keywords(stem, max_n=3)), 3)



    def test_short_tokens_skipped(self) -> None:

        self.assertEqual(extract_keywords("Ali vefat etti"), [])





class TestClassifyUnit(unittest.TestCase):

    def test_islam_tahkim_maps_to_unit3(self) -> None:

        best, scores = classify_unit(

            "Sıffîn Savaşı sonrası Tahkim Hadisesi'nde Hâriciler ne yaptı?", slug="islam-mezhepleri-tarihi"

        )

        self.assertEqual(best, 3)

        self.assertIn(3, scores)



    def test_no_keywords_returns_none(self) -> None:

        best, scores = classify_unit("xyzabc qqqwww zzzrrr")

        self.assertIsNone(best)

        self.assertEqual(scores, {})



    def test_stem_weighted_over_options(self) -> None:
        # Stem'de ünite 1 anahtarı, seçeneklerde ünite 2 anahtarı → stem kazanmalı
        best, _ = classify_unit(
            "Lale Devri ıslahatçılarından Katip Çelebi'nin eseri nedir?",
            options_text="montrö boğazlar sözleşmesi imzalandı",
            slug="ataturk-ilkeleri-1",
        )
        self.assertEqual(best, 1)

    def test_sound_features_question_is_unit3(self) -> None:
        # "kökenli" sözcüğü "kok" anahtar kelimesini eşleyip soruyu 4. üniteye çekmemeli.
        best, _ = classify_unit(
            "Türkçenin ses özellikleri dikkate alındığında, aşağıdakilerden hangisi yabancı kökenli bir sözcüktür?",
            options_text="burun şoför kalem çiçek demir",
            slug="turk-dili-1",
        )
        self.assertEqual(best, 3)

    def test_language_origin_theory_is_unit1(self) -> None:
        # "ünlem kuramı" / "tek köken kuramı" şıkları dilin doğuşu konusudur.
        best, _ = classify_unit(
            "Aşağıdaki kuramlardan hangisi dilin doğuşunu insanın duygularını dile getirmesine bağlar?",
            options_text="tek köken kuramı ünlem kuramı yansıma kuramı ding-dong kuramı etkileşim kuramı",
            slug="turk-dili-1",
        )
        self.assertEqual(best, 1)

    def test_kokturk_history_question_is_unit2(self) -> None:
        best, _ = classify_unit(
            "Türkiye Türkçesinin tarihî gelişimiyle ilgili aşağıdaki ifadelerden hangisi doğrudur?",
            options_text="Doğrudan Köktürkçeden gelişmiştir.",
            slug="turk-dili-1",
        )
        self.assertEqual(best, 2)

    def test_real_root_question_stays_unit4(self) -> None:
        best, _ = classify_unit(
            '"Araştırmacılık" sözcüğünün kökü aşağıdakilerden hangisidir?',
            options_text="araştırma araştır- araştırmacı araştırmacılık",
            slug="turk-dili-1",
        )
        self.assertEqual(best, 4)





CANCELLED_STEM = "Bu soru iptal edilmiştir."


def is_cancelled(q: dict) -> bool:
    """AÖF'nin iptal ettiği soru: PDF'te yalnız bu cümle durur, şık ve cevap yoktur (anahtarda "İ")."""
    return q.get("stem") == CANCELLED_STEM and not q.get("options") and not q.get("correct")


class TestNoMissingQuestionNumbers(unittest.TestCase):
    """Her oturumda soru numaraları 1'den son soruya boşluksuz gider (2027-01-02).

    AÖF'nin iptal ettiği sorular PDF'te "Bu soru iptal edilmiştir." diye durur ve anahtarda "İ"
    yazar; çıkarıcı bunları atlıyordu. Artık şıksız, cevapsız kayıt olarak durur, böylece eksik
    soru ile iptal sorusu ayrılır. Yeni bir boşluk çıkarsa ya PDF'ten tamamlanmalı ya iptal
    olarak işaretlenmeli.
    """

    def test_sessions_have_no_number_gaps(self) -> None:
        root = Path(__file__).resolve().parent.parent / "data"
        gaps = []
        for f in sorted(root.glob("*/past_exams.json")):
            for e in json.loads(f.read_text(encoding="utf-8-sig")):
                ns = {q["n"] for q in e["questions"]}
                if ns:
                    gaps += [f"{f.parent.name}/{e['exam_id']}#{n}" for n in range(1, max(ns) + 1) if n not in ns]
        self.assertEqual(gaps, [])

    def test_cancelled_questions_have_no_answer(self) -> None:
        root = Path(__file__).resolve().parent.parent / "data"
        for f in sorted(root.glob("*/past_exams.json")):
            for e in json.loads(f.read_text(encoding="utf-8-sig")):
                for q in e["questions"]:
                    if q.get("stem") == CANCELLED_STEM:
                        self.assertTrue(is_cancelled(q), f"{f.parent.name}/{e['exam_id']}#{q['n']}")
                        self.assertNotIn(str(q["n"]), e.get("answer_key") or {})

    def test_mezhepler_2021_yaz_key_correction(self) -> None:
        """PDF anahtarı 7. soruda B gösterir, altındaki AÖF notu E'ye günceller (Amr b. el-Âs)."""
        root = Path(__file__).resolve().parent.parent / "data"
        e = next(e for e in json.loads((root / "islam-mezhepleri-tarihi" / "past_exams.json").read_text(encoding="utf-8-sig"))
                 if e["exam_id"] == "20202021-yaz-a")
        q = next(q for q in e["questions"] if q["n"] == 7)
        self.assertEqual((q["correct"], e["answer_key"]["7"]), ("E", "E"))
        self.assertEqual(next(o["text"] for o in q["options"] if o["isCorrect"]), "Amr b. el-Âs")
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
        import import_aof_exams
        self.assertEqual(import_aof_exams.KEY_FIX[("islam-mezhepleri-tarihi", "20202021-yaz-a")], {7: "E"})


class TestAnswerKeysAgreeAcrossYears(unittest.TestCase):

    """Aynı soru (aynı kök, aynı şıklar) başka bir yılda tekrar sorulduysa cevabı aynı olmalı.



    2021 Atatürk anahtarındaki bir soruluk kayma (KEY_FIXES, scripts/extract_ataturk_exams.py)

    46 tekrar eden soruda bu kuralı bozuyordu.

    """



    def test_repeated_questions_have_same_answer(self) -> None:

        import json

        import re



        def norm(t: str) -> str:

            return re.sub(r"\W+", "", t.casefold())



        root = Path(__file__).resolve().parent.parent / "data"

        bad = []

        for f in sorted(root.glob("*/past_exams.json")):

            seen: dict = {}

            for e in json.loads(f.read_text(encoding="utf-8-sig")):

                for q in e["questions"]:

                    if not q.get("correct"):

                        continue

                    if any("img" in p for p in q.get("stemParts") or []):

                        continue  # gövdesi resim (Osmanlıca): "[Osmanlıca]" metni farklı soruları eşleştirir

                    opts = frozenset(norm(o["text"]) for o in q["options"])

                    if len(opts) < 4 or "" in opts:

                        continue

                    k = (norm(q["stem"]), opts)

                    a = norm(next(o["text"] for o in q["options"] if o["key"] == q["correct"]))

                    if k in seen and seen[k][0] != a:

                        bad.append((f.parent.name, e["exam_id"], q["n"], seen[k][1]))

                    seen.setdefault(k, (a, (e["exam_id"], q["n"])))

        self.assertEqual(bad, [])





class TestScanImagesExist(unittest.TestCase):

    """Her soruda/şıkta anılan tarama görseli diskte olmalı.



    30adbe5'te (ve extract_osmanlica_exams.py'nin eski hâlinde) 248 görsel silinmiş,

    12 vize oturumunun görsel şıkları boş kalmıştı; bu test o sessiz kaybı yakalar.

    """



    def test_every_referenced_image_exists(self) -> None:

        root = Path(__file__).resolve().parent.parent

        site = root / "site"

        missing: list[tuple[str, str]] = []

        for f in sorted((root / "data").glob("*/past_exams.json")):

            for path in _image_refs(json.loads(f.read_text(encoding="utf-8"))):

                if not (site / path).exists():

                    missing.append((f.parent.name, path))

        self.assertEqual(missing, [])





def _image_refs(o: object, acc: set[str] | None = None) -> set[str]:

    acc = set() if acc is None else acc

    if isinstance(o, dict):

        for k, v in o.items():

            if k in ("img", "image") and isinstance(v, str):

                acc.add(v)

            else:

                _image_refs(v, acc)

    elif isinstance(o, list):

        for v in o:

            _image_refs(v, acc)

    return acc





class TestOsmanlicaExtractor(unittest.TestCase):

    """scripts/extract_osmanlica_exams.py: yeniden çıkarım veriyi silmemeli."""



    def setUp(self) -> None:

        import importlib.util



        path = Path(__file__).resolve().parent.parent / "scripts" / "extract_osmanlica_exams.py"

        spec = importlib.util.spec_from_file_location("extract_osmanlica_exams", path)

        assert spec and spec.loader

        mod = importlib.util.module_from_spec(spec)

        spec.loader.exec_module(mod)

        self.mod = mod



    def test_unparsed_sessions_are_kept(self) -> None:

        new = [{"exam_id": "20252026-guz-final-a", "year": "2025-2026"}]

        old = [

            {"exam_id": "20252026-guz-final-a", "year": "2025-2026", "stale": True},

            {"exam_id": "20262027-guz-vize-a", "year": "2026-2027"},

        ]

        merged = self.mod.merge_exams(new, old)

        self.assertEqual([e["exam_id"] for e in merged],

                         ["20252026-guz-final-a", "20262027-guz-vize-a"])

        self.assertNotIn("stale", merged[0])



    def test_prune_keeps_referenced_images_only(self) -> None:

        import tempfile



        with tempfile.TemporaryDirectory() as tmp:

            d = Path(tmp)

            for name in ("keep.png", "drop.png"):

                (d / name).write_bytes(b"x")

            removed = self.mod.prune_images(

                [{"questions": [{"options": [{"image": "assets/x/sinav/keep.png"}]}]}], d)

            self.assertEqual(removed, 1)

            self.assertEqual([p.name for p in d.glob("*.png")], ["keep.png"])



    def test_annotations_survive_reextraction(self) -> None:

        old = [{"exam_id": "e1", "questions": [{"n": 1, "unit": 6, "explanation": "açıklama"}]}]

        new = [{"exam_id": "e1", "questions": [{"n": 1, "unit": None, "stem": "yeni"}]}]

        out = self.mod.carry_annotations(new, old)

        self.assertEqual(out[0]["questions"][0]["unit"], 6)

        self.assertEqual(out[0]["questions"][0]["explanation"], "açıklama")

        self.assertEqual(out[0]["questions"][0]["stem"], "yeni")





if __name__ == "__main__":

    unittest.main()





class TestPastExamImagesExist(unittest.TestCase):

    """Osmanlıca soru/şık resimleri site/assets altında durmalı.



    2026-12-08: extract_osmanlica_exams.py main() klasördeki tüm PNG'leri silip yalnız elindeki PDF'leri

    yeniden çıkardığı için vize oturumlarının 215 resmi main'den kaybolmuştu (sitede kırık resim).

    """



    def test_referenced_images_exist(self) -> None:

        import json

        import re



        root = Path(__file__).resolve().parent.parent

        missing = []

        for f in sorted((root / "data").glob("*/past_exams.json")):

            text = f.read_text(encoding="utf-8-sig")

            for rel in sorted(set(re.findall(r"assets/[\w-]+/sinav/[0-9a-f]+\.png", text))):

                if not (root / "site" / rel).exists():

                    missing.append(rel)

        self.assertEqual(missing[:10], [], f"{len(missing)} resim eksik")



class TestFinalScopeUnits(unittest.TestCase):
    """Final ve yaz okulu sorularının her biri bir ünite taşır (2026-12-10).

    Bu üç dersin soru gövdeleri metindir, ünite `COURSE_UNIT_CONFIGS` anahtar
    kelimeleriyle eşlenir. 2026-12-10'da 81 soru ünitesiz kalmıştı; anahtar
    kelimeler tamamlandı (`osmanlica-1`de aynı iş elle yapılır) ve bir test
    yeni bir ünitesiz soru çıkarsa burada durur.
    """

    SLUGS = ("islam-mezhepleri-tarihi", "turk-dili-1", "ataturk-ilkeleri-1")

    def test_every_final_question_has_a_unit(self) -> None:
        from coursegraph.past_exams import annotate_questions

        missing = []
        total = 0
        for slug in self.SLUGS:
            for exam in annotate_questions(slug):
                if (exam.get("exam") or "") not in ("final", "yaz"):
                    continue
                for q in exam.get("questions") or []:
                    total += 1
                    if not q.get("unit") and not is_cancelled(q):
                        missing.append(f"{slug}/{exam.get('exam_id')}#{q.get('n')}")
        self.assertEqual(missing[:10], [], f"{len(missing)} final sorusu ünitesiz")
        self.assertGreater(total, 1700, "final kapsamı beklenenden küçük")


class TestManualUnitPins(unittest.TestCase):
    """Elle verilen ünite anahtar kelimeden önce gelir (2026-12-11).

    "Türkçenin zenginlik alanları" iki sorusu kitabın 7. ünitesinin "Türkçenin Gücü
    ve İç Zenginliği" bölümünde; anahtar kelime eklemek 2023-24 yaz oturumunun sıra
    etiketlerini kaydırdığı için ünite JSON'da elle verildi.
    """

    def test_zenginlik_questions_are_unit7(self) -> None:
        from coursegraph.past_exams import annotate_questions

        want = {("20232024-yaz-a", 13), ("20232024-guz-final-a", 46)}
        found = {}
        for exam in annotate_questions("turk-dili-1"):
            for q in exam.get("questions") or []:
                key = (exam.get("exam_id"), q.get("n"))
                if key in want:
                    found[key] = (q.get("unit"), q.get("unit_source"))
        self.assertEqual(found, {k: (7, "manual") for k in want})


class TestOrderLabelsFollowBook(unittest.TestCase):
    """`order` etiketleri kitap bölümüyle karşılaştırıldı (2026-12-11).

    `_apply_order()` bir oturumda ünite numaralarının hiç azalmadığını varsayar. 2021-22
    yaz, 2021-22 güz final A/B ve 2024-25 yaz bu varsayımı tutmuyor: TDK soruları (ünite 2)
    oturumun sonunda, yazım soruları (ünite 8) ortada geliyor. Sıra etiketleri bu yüzden
    yanlıştı; her yanlış soru kitabın bölümüyle JSON'da elle sabitlendi. Elle verilen
    ünite `_apply_order()`'ı durdurduğu için bu dört oturumda `order` etiketi kalmadı.
    """

    EXPECTED = {
        ("20242025-yaz-a", 3): 1,     # Altay dilleri — bölüm 1
        ("20242025-yaz-a", 15): 7,    # Osmanlı Türkçesi dönemi — bölüm 7 (kitap s. 188-207)
        ("20242025-yaz-a", 20): 8,    # Atatürk'ün Geometri terimleri — bölüm 8
        ("20212022-yaz-a", 1): 1,     # Altay dilleri — bölüm 1
        ("20212022-yaz-a", 2): 1,     # kutsal dil — bölüm 1
        ("20212022-yaz-a", 10): 4,    # sözcüğün tabanı — bölüm 4
        ("20212022-yaz-a", 16): 8,    # yabancı sözcüğün Türkçe karşılığı — bölüm 8
        ("20212022-yaz-a", 18): 8,    # söyleyiş/yazıma uygun olmayan sözcük — bölüm 8
        ("20212022-yaz-a", 19): 8,    # "söyleyiş" tanımı — bölüm 8
        ("20212022-yaz-a", 20): 8,    # yazım kılavuzu görevi TDK'da — bölüm 8
        ("20212022-guz-final-a", 1): 1,   # Oğuz yazı dil grubu — bölüm 1
        ("20212022-guz-final-a", 2): 1,   # bükünlü diller — bölüm 1
        ("20212022-guz-final-a", 9): 4,   # birleştirme yoluyla sözcük — bölüm 4
        ("20212022-guz-final-a", 11): 6,  # dillerin zenginliğinin ölçüsü — bölüm 6
        ("20212022-guz-final-a", 18): 8,  # yazım tanımı — bölüm 8
        ("20212022-guz-final-a", 19): 8,  # yazım kılavuzu görevi TDK'da — bölüm 8
        ("20212022-guz-final-a", 20): 2,  # TDK'nın kuruluş tarihi — bölüm 2
        ("20212022-guz-final-b", 1): 1,   # bükünlü diller — bölüm 1
        ("20212022-guz-final-b", 3): 1,   # Oğuz yazı dil grubu — bölüm 1
        ("20212022-guz-final-b", 8): 4,   # birleştirme yoluyla sözcük — bölüm 4
        ("20212022-guz-final-b", 17): 8,  # yazım tanımı — bölüm 8
        ("20212022-guz-final-b", 18): 8,  # yazım kılavuzu görevi TDK'da — bölüm 8
    }

    def test_book_units_are_pinned(self) -> None:
        from coursegraph.past_exams import annotate_questions

        found = {}
        for exam in annotate_questions("turk-dili-1"):
            for q in exam.get("questions") or []:
                key = (exam.get("exam_id"), q.get("n"))
                if key in self.EXPECTED:
                    found[key] = (q.get("unit"), q.get("unit_source"))
        self.assertEqual(found, {k: (u, "manual") for k, u in self.EXPECTED.items()})

    def test_no_order_label_left(self) -> None:
        from coursegraph.past_exams import annotate_questions

        left = [
            f"{exam.get('exam_id')}#{q.get('n')}"
            for exam in annotate_questions("turk-dili-1")
            for q in exam.get("questions") or []
            if q.get("unit_source") == "order"
        ]
        self.assertEqual(left, [])


class TestTurkDiliVizeUnits(unittest.TestCase):
    """Türk Dili'nin her vize sorusu bir ünite taşır (2026-12-11).

    Vize oturumları `exam` alanını boş bırakır (yalnız final/yaz doldurur), bu yüzden
    seçim `exam_id` içindeki "-vize" ile yapılır. 2026-12-11'de kalan 3 soru anahtar
    kelimelerle etiketlendi; bu test yeni bir ünitesiz vize sorusu gelirse durur.
    """

    def test_every_vize_question_has_a_unit(self) -> None:
        from coursegraph.past_exams import annotate_questions

        missing = []
        total = 0
        for exam in annotate_questions("turk-dili-1"):
            if "-vize" not in (exam.get("exam_id") or ""):
                continue
            for q in exam.get("questions") or []:
                total += 1
                if not q.get("unit"):
                    missing.append(f"{exam.get('exam_id')}#{q.get('n')}")
        self.assertEqual(missing[:10], [], f"{len(missing)} vize sorusu ünitesiz")
        self.assertGreater(total, 600, "vize kapsamı beklenenden küçük")
class TestBookUnitPinsAcrossCourses(unittest.TestCase):
    """Kitaba sorularak doğrulanan etiketler (2026-12-22).

    Aynı soru her oturumda aynı üniteyi taşır; çakışma kalmadı. Anahtar kelime
    düzeltmesi: ridde ve Hz. Osman'ın hilafetinin zayıflaması kitapta 2. ünitede (s. 28-30).
    """

    def test_no_duplicate_stem_has_two_units(self) -> None:
        import collections
        import re

        from coursegraph.indexer import fold
        from coursegraph.past_exams import annotate_questions

        for slug in ("turk-dili-1", "ataturk-ilkeleri-1", "islam-mezhepleri-tarihi"):
            seen = collections.defaultdict(set)
            for exam in annotate_questions(slug):
                for q in exam.get("questions") or []:
                    key = re.sub(r"\s+", " ", fold(q.get("stem") or "")).strip()
                    if len(key) < 10:
                        continue
                    seen[key].add(q.get("unit"))
            bad = {k: v for k, v in seen.items() if len({u for u in v if u}) > 1}
            self.assertEqual(bad, {}, slug)

    def test_book_pins(self) -> None:
        from coursegraph.past_exams import annotate_questions, classify_unit

        want = {
            "turk-dili-1": [
                ("20212022-guz-vize-a", 46, 1),
                ("20212022-guz-vize-b", 46, 1),
                ("20242025-guz-vize-a", 30, 1),
                ("20242025-guz-final-a", 39, 8),
                ("20202021-yaz-a", 20, 8),
            ],
            "ataturk-ilkeleri-1": [
                ("20212022-guz-final-a", 3, 4),
                ("20252026-yaz-a", 4, 4),
                ("20252026-yaz-a", 7, 4),
                ("20252026-yaz-b", 18, 7),
                ("20252026-yaz-b", 2, 4),
            ],
            "islam-mezhepleri-tarihi": [
                ("20262027-guz-vize-c", 3, 1),
                ("20262027-guz-vize-d", 2, 1),
                ("20262027-guz-vize-d", 14, 4),
                ("20252026-guz-final-a", 17, 9),
                ("20222023-guz-final-b", 15, 9),
                ("20222023-guz-vize-a", 4, 1),
            ],
        }
        for slug, items in want.items():
            found = {}
            for exam in annotate_questions(slug):
                for q in exam.get("questions") or []:
                    found[(exam.get("exam_id"), q.get("n"))] = (q.get("unit"), q.get("unit_source"))
            for exam_id, n, unit in items:
                self.assertEqual(found.get((exam_id, n)), (unit, "manual"), f"{slug}/{exam_id}#{n}")

        # Taşınan anahtar kelimeler 2. üniteyi verir.
        u, _ = classify_unit(
            "Hz. Ebû Bekir'in halife olduktan sonra yapması gereken ilk iş aşağıdakilerden hangisidir?",
            "yalancı peygamberlerle mücadele",
            slug="islam-mezhepleri-tarihi",
        )
        self.assertEqual(u, 2)


class TestTextExtractorsKeepHandWrittenData(unittest.TestCase):
    """extract_ataturk_exams.py / extract_turk_dili_exams.py: yeniden çıkarım elle yazılanı silmemeli.

    Bu iki betik eskiden dosyayı baştan yazıyordu; klasördeki 20 soruluk PDF'ler 60 soruluk
    oturumların kalanını, diğer 21 oturumu ve elle verilen `unit` alanlarını siliyordu.
    """

    MODULES = ("extract_ataturk_exams", "extract_turk_dili_exams")

    def _load(self, name: str):
        import importlib.util

        path = Path(__file__).resolve().parent.parent / "scripts" / f"{name}.py"
        spec = importlib.util.spec_from_file_location(name, path)
        assert spec and spec.loader
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod

    def test_unparsed_sessions_are_kept(self) -> None:
        for name in self.MODULES:
            mod = self._load(name)
            new = [{"exam_id": "20252026-guz-vize-a", "year": "2025-2026"}]
            old = [
                {"exam_id": "20252026-guz-final-a", "year": "2025-2026"},
                {"exam_id": "20252026-guz-vize-a", "year": "2025-2026", "stale": True},
            ]
            merged = mod.merge_exams(new, old)
            self.assertEqual([e["exam_id"] for e in merged],
                             ["20252026-guz-vize-a", "20252026-guz-final-a"], name)
            self.assertNotIn("stale", merged[0])

    def test_annotations_and_missing_questions_survive(self) -> None:
        for name in self.MODULES:
            mod = self._load(name)
            old = [{"exam_id": "e1", "forecast_exam": "2026-guz-vize", "questions": [
                {"n": 1, "unit": 6, "stem": "elle düzeltilmiş"},
                {"n": 2, "unit": 4, "stem": "PDF'te yok"},
            ]}]
            new = [{"exam_id": "e1", "questions": [{"n": 1, "unit": None, "stem": "yeniden"}]}]
            out = mod.carry_annotations(new, old)
            qs = {q["n"]: q for q in out[0]["questions"]}
            self.assertEqual(out[0]["forecast_exam"], "2026-guz-vize", name)
            self.assertEqual(qs[1]["unit"], 6, name)
            self.assertEqual(qs[1]["stem"], "yeniden", name)
            self.assertIn(2, qs, name)
            self.assertEqual(qs[2]["unit"], 4, name)
