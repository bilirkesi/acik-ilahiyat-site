"""Kitaptan doğrulanmış 30 soru-ünite çiftiyle anahtar kelime kuralını ölçer.

Her çift kitaba bakılarak doğrulanmıştır (2026-12-22 denetimi ve önceki kitap
kontrolleri); sorular tekrar eden gövdelerden seçilmedi. `classify_unit()` yalnız
anahtar kelime kuralını ölçer: elle sabitlenmiş etiket (`unit_source == "manual"`)
kuralın ne kadar doğru bildiğini gizlemesin diye tahmin doğrudan çağrılır.

Kural değişince bu test doğruluğu ölçer. ALT SINIR yalnız kural iyileştikçe
yükseltilir; düşerse test yeni bir hatayı gösterir.
"""
import unittest

from coursegraph.past_exams import annotate_questions, classify_unit

# (slug, exam_id, n, kitap ünitesi)
GOLDEN = [
    # İslam Mezhepleri Tarihi
    ("islam-mezhepleri-tarihi", "20222023-guz-final-a", 3, 3),
    ("islam-mezhepleri-tarihi", "20222023-guz-final-a", 4, 1),
    ("islam-mezhepleri-tarihi", "20222023-guz-vize-b", 5, 3),
    ("islam-mezhepleri-tarihi", "20222023-guz-vize-b", 6, 2),
    ("islam-mezhepleri-tarihi", "20222023-guz-vize-b", 16, 4),
    ("islam-mezhepleri-tarihi", "20232024-guz-vize", 5, 2),
    ("islam-mezhepleri-tarihi", "20242025-guz-final-a", 10, 7),
    ("islam-mezhepleri-tarihi", "20252026-guz-final-d", 4, 4),
    ("islam-mezhepleri-tarihi", "20252026-guz-vize", 11, 3),
    ("islam-mezhepleri-tarihi", "20262027-guz-vize-d", 2, 1),
    # Türk Dili I
    ("turk-dili-1", "20212022-guz-final-a", 11, 6),
    ("turk-dili-1", "20212022-guz-final-a", 20, 2),
    ("turk-dili-1", "20212022-guz-final-b", 1, 1),
    ("turk-dili-1", "20212022-guz-final-b", 17, 8),
    ("turk-dili-1", "20212022-yaz-a", 1, 1),
    ("turk-dili-1", "20212022-yaz-a", 18, 8),
    ("turk-dili-1", "20232024-yaz-a", 13, 7),
    ("turk-dili-1", "20242025-yaz-a", 3, 1),
    ("turk-dili-1", "20242025-yaz-a", 15, 7),
    ("turk-dili-1", "20242025-yaz-a", 20, 8),
    # Atatürk İlkeleri ve İnkılap Tarihi I
    ("ataturk-ilkeleri-1", "20242025-guz-vize-a", 35, 2),
    ("ataturk-ilkeleri-1", "20242025-guz-vize-a", 42, 3),
    ("ataturk-ilkeleri-1", "20252026-yaz-c", 17, 7),
    ("ataturk-ilkeleri-1", "20252026-yaz-d", 2, 3),
    ("ataturk-ilkeleri-1", "20252026-yaz-d", 3, 4),
    ("ataturk-ilkeleri-1", "20252026-yaz-d", 5, 4),
    ("ataturk-ilkeleri-1", "20252026-yaz-d", 7, 1),
    ("ataturk-ilkeleri-1", "20252026-yaz-d", 15, 7),
    ("ataturk-ilkeleri-1", "20252026-guz-vize-a", 57, 4),
    ("ataturk-ilkeleri-1", "20262027-guz-vize-d", 48, 4),
]

# 2026-12-22 ölçümü: 30 çiftin 13'ü anahtar kelimeyle doğru.
MIN_CORRECT = 13


def _answers():
    rows = {}
    for slug in {item[0] for item in GOLDEN}:
        for exam in annotate_questions(slug):
            for q in exam.get("questions") or []:
                rows[(slug, exam.get("exam_id"), q.get("n"))] = q
    return rows


class TestGoldenUnitSet(unittest.TestCase):
    def test_set_size_and_unique_stems(self) -> None:
        self.assertGreaterEqual(len(GOLDEN), 20)
        self.assertLessEqual(len(GOLDEN), 30)
        rows = _answers()
        missing = [item[:3] for item in GOLDEN if item[:3] not in rows]
        self.assertEqual(missing, [])
        stems = [(slug, (rows[(slug, ex, n)].get("stem") or "").strip()) for slug, ex, n, _ in GOLDEN]
        self.assertEqual(len(set(stems)), len(GOLDEN), "altın sette aynı gövde iki kez var")

    def test_golden_pairs_match_data(self) -> None:
        rows = _answers()
        wrong = []
        for slug, exam_id, n, unit in GOLDEN:
            q = rows[(slug, exam_id, n)]
            if q.get("unit") != unit:
                wrong.append((slug, exam_id, n, unit, q.get("unit")))
        self.assertEqual(wrong, [], "altın ünite ile verideki etiket ayrıştı")

    def test_keyword_rule_accuracy(self) -> None:
        rows = _answers()
        correct = 0
        misses = []
        for slug, exam_id, n, unit in GOLDEN:
            q = rows[(slug, exam_id, n)]
            opts = " ".join(o.get("text", "") for o in q.get("options") or [])
            best, _ = classify_unit(q.get("stem") or "", opts, slug=slug)
            if best == unit:
                correct += 1
            else:
                misses.append(f"{slug}/{exam_id}#{n}: beklenen {unit}, tahmin {best}")
        accuracy = correct / len(GOLDEN)
        self.assertGreaterEqual(
            correct,
            MIN_CORRECT,
            f"anahtar kelime doğruluğu {correct}/{len(GOLDEN)} ({accuracy:.0%}); "
            f"alt sınır {MIN_CORRECT}.\n" + "\n".join(misses),
        )


if __name__ == "__main__":
    unittest.main()
