"""AÖF PDF sayfa başlığı soru köküne yapışmasın (scripts/import_aof_exams.py strip_page_header).

Çıkarıcılar her sayfanın tepesindeki filigran cümlesini, "2025-2026 GÜZ DÖNEM SONU - A" satırını,
"Dönem Sonu Sınavı" yazısını, ders adını ve grup harfini o sayfanın ilk sorusuna ekliyordu; sitede
sorular "Yayınlanmış eski sınav soruları http://..." diye başlıyordu.
"""
from __future__ import annotations

import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from import_aof_exams import strip_page_header  # noqa: E402

LEFTOVER = re.compile(
    r"^(?:Yayınlanmış eski sınav|\S*eogrenme\.anadolu|(?:20\d{2}\s+)?GÜZ\s+(?:ARA|DÖNEM\s+SONU)\s*-|Dönem Sonu Sınavı\b"
    r"|İSL[ÂA]M MEZHEPLER[İI] TAR[İI]H[İI]\b|TÜRK D[İI]L[İI]\s*-?\s*I\b|ATATÜRK İLKELER[İI] VE\b|-?\s*(?:20\d{2}\s*)?Güz Dönemi Ara Sınav)"
)


class StripPageHeaderTest(unittest.TestCase):
    def test_full_final_header(self) -> None:
        s = ("Yayınlanmış eski sınav soruları http://eogrenme.anadolu.edu.tr adresinde yer alan deneme sınavı "
             "hizmetinde öğrencilerimize sunulmaktadır. Dönem Sonu Sınavı İSLÂM MEZHEPLERİ TARİHİ D Aşağıdakilerden hangisi?")
        self.assertEqual(strip_page_header(s, "D"), "Aşağıdakilerden hangisi?")

    def test_session_line_keeps_roman_numeral(self) -> None:
        s = "2023 GÜZ DÖNEM SONU - B Dönem Sonu Sınavı I. Düzenli ordu kurulana kadar"
        self.assertEqual(strip_page_header(s, "B"), "I. Düzenli ordu kurulana kadar")

    def test_course_name_and_group(self) -> None:
        self.assertEqual(strip_page_header("TÜRK DİLİ I C Almanya'da çalışan", "C"), "Almanya'da çalışan")
        self.assertEqual(strip_page_header("TÜRK DİLİ-I A Aynı meslek", "A"), "Aynı meslek")
        self.assertEqual(strip_page_header("ATATÜRK İLKELERİ VE İNKILAP TARİHİ I Türkiye Büyük", "A"), "Türkiye Büyük")
        self.assertEqual(strip_page_header("- 2025 Güz Dönemi Ara Sınav -------, Şîa’yı", "A"), "-------, Şîa’yı")

    def test_letter_other_than_group_is_kept(self) -> None:
        self.assertEqual(strip_page_header("Dönem Sonu Sınavı A ve B şıkları", "D"), "A ve B şıkları")

    def test_plain_stems_untouched(self) -> None:
        for s in ("Osmanlı Türkçesi ile ilgili hangisi doğrudur?", "------- dinin özündeki", "A ve B birlikte",
                  "İslam Mezhepleri Tarihi disiplininin konusu nedir?"):
            self.assertEqual(strip_page_header(s, "A"), s)

    def test_committed_exam_data_is_clean(self) -> None:
        bad = []
        for path in sorted((ROOT / "data").glob("*/past_exams.json")):
            for sess in json.loads(path.read_text(encoding="utf-8-sig")):
                for q in sess.get("questions") or []:
                    if LEFTOVER.match(q.get("stem") or ""):
                        bad.append(f"{path.parent.name} {sess.get('exam_id')} #{q.get('n')}")
        self.assertEqual(bad, [], "Başlık artığı kalan sorular: python3 scripts/import_aof_exams.py <slug> --clean")


if __name__ == "__main__":
    unittest.main()
