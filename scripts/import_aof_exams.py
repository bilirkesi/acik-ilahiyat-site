#!/usr/bin/env python3
"""AÖF "Çıkmış Sınav Soruları" PDF'lerini mevcut data/<slug>/past_exams.json'a ekler (vize ve final).

Bir PDF birden çok oturum taşıyabilir ("2026-2027 GÜZ ARA - A", "... - B", "... - C", "... - D",
"2025-2026 GÜZ DÖNEM SONU - A", "2023 YAZ OKULU - A"...). Script PDF'i başlıklara göre grup grup böler, her parçayı dersin
kendi çıkarıcısıyla okur (extract_ataturk_exams / extract_turk_dili_exams / extract_osmanlica_exams) ve
oturumu sınav kimliğiyle yazar: "<yıl1><yıl2>-guz-vize-<grup>" ya da "<yıl1><yıl2>-guz-final-<grup>"
(final oturumlarında ayrıca "exam": "final"). Yaz okulu oturumları "<yıl1><yıl2>-yaz-<grup>",
"term": "yaz", "exam": "yaz" olur; tüm üniteleri kapsadığı için site ve tahmin bunları final türünde sayar. Aynı kimlikte bir oturum varsa ezilir; diğerlerine dokunulmaz,
böylece eski PDF'ler elde olmasa da arşiv büyür.

Yıl kuralı mevcut veriyle aynıdır: "2022 GÜZ" başlığı 2021-2022 akademik yılıdır (filigran öyle der);
"2023 YAZ OKULU" da 2022-2023 yılının yaz okuludur.

Kullanım: python3 scripts/import_aof_exams.py <slug> <pdf> [<pdf> ...] [--exam 2026-guz-vize]
          python3 scripts/import_aof_exams.py <slug> --clean   (PDF'siz: kayıtlı soruların başlık artığını temizler)
  --exam: bu sınavın gerçek soruları (exam_forecast.py compare ile ölçülür); yalnız o yılın vize/final
          oturumlarına "forecast_exam" yazılır.
Gereksinim: pip install pypdf pymupdf pillow
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import re
import sys
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
EXTRACTOR = {
    "ataturk-ilkeleri-1": "extract_ataturk_exams",
    "turk-dili-1": "extract_turk_dili_exams",
    # İslam Mezhepleri Tarihi PDF'leri Türk Dili'nin metin düzenini kullanır.
    "islam-mezhepleri-tarihi": "extract_turk_dili_exams",
    "osmanlica-1": "extract_osmanlica_exams",
}
# Çıkarıcının okuyamadığı sorular (şıkları yalnız rakam: "1", "2"… soru numarasıyla karışır). PDF'ten elle;
# yeniden içe aktarmada da eklenir. (slug, exam_id) -> [soru]
_TD_BICIM = {"stem": "Oğlumu haftaya doktora götüreceğim. Yukarıdaki cümlede bulunan bağımsız biçim birim sayısı "
                     "aşağıdakilerden hangisidir?",
             "options": [{"key": k, "text": t} for k, t in zip("ABCDE", "12345")], "correct": "D"}
MANUAL = {("turk-dili-1", f"20252026-yaz-{g}"): [dict(_TD_BICIM, n=n)] for g, n in (("a", 9), ("b", 9), ("c", 6), ("d", 9))}
# D şıkkı "19. Yüzyıla…" diye başladığı için çıkarıcı onu 19. soru sanıp soruyu düşürüyordu.
_IMT_DURZI = {"stem": "Aşağıdakilerden hangisi Dürzîliğin inanç esasları ve amelî hayatla ilgili anlayış ve uygulamaları "
                      "yüzyıllarca bilinememiş olmasının sebeplerinden biri değildir?",
              "options": [{"key": k, "text": t} for k, t in zip("ABCDE", (
                  "Dürzîliğin inanç esaslarının batınî özellik arz etmesi",
                  "Mensuplarının kapalı toplum olarak yaşaması",
                  "Öğretilerin başkalarına yansıtılmaması gerektiği konusundaki vurgulu tutum",
                  "19. Yüzyıla kadar fırkanın temel eserlerine ulaşılamaması",
                  "Dürzîliğin inanç esasları ve amelî uygulamalarının ilgi görmemesi"))],
              "correct": "E"}
MANUAL[("islam-mezhepleri-tarihi", "20222023-guz-final-a")] = [dict(_IMT_DURZI, n=9)]
MANUAL[("islam-mezhepleri-tarihi", "20222023-guz-final-b")] = [dict(_IMT_DURZI, n=10)]
# PDF'in anahtar tablosu eski cevabı gösterip altına düzeltme notu düşüyor ("7. Sorunun cevabı E olarak
# güncellenmiştir."). Çıkarıcı yalnız tabloyu okur; yeniden içe aktarmada da düzeltme uygulanır.
KEY_FIX = {("islam-mezhepleri-tarihi", "20202021-yaz-a"): {7: "E"}}

HEAD = re.compile(r"(20\d{2}(?:-20\d{2})?)\s+(?:GÜZ\s+)?(ARA|DÖNEM\s+SONU|YAZ\s+OKULU)\s*-\s*([A-E])")


# AÖF PDF'lerinde her sayfanın tepesindeki yazılar (filigran cümlesi, "2025-2026 GÜZ DÖNEM SONU - A",
# "Dönem Sonu Sınavı", ders adı ve grup harfi) çıkarıcıların okuduğu metinde o sayfanın ilk sorusunun
# başına yapışır. Sırayla ve yalnız soru kökünün başından atılır; ders adları büyük harfle aranır ki
# "Osmanlı Türkçesi" gibi soru içi geçişler silinmesin.
_PAGE_HEAD = [
    re.compile(r"Yayınlanmış eski sınav soruları\s+\S*eogrenme\S*\s+adresinde yer alan deneme sınavı"
               r"\s+hizmetinde öğrencilerimize sunulmaktadır\.\s*"),
    re.compile(r"(?:20\d{2}(?:\s*-\s*20\d{2})?\s+)?(?:GÜZ\s+)?(?:ARA|DÖNEM\s+SONU|YAZ\s+OKULU)\s*-\s*[A-E]\s+"),
    re.compile(r"(?:Dönem Sonu|Ara|Yaz Okulu) Sınavı\s+"),
    # Eski düzen: "2024 - 2025 Güz Dönemi Ara Sınav" satırından kalan "- 2025 Güz Dönemi Ara Sınav".
    re.compile(r"(?:-\s*)?(?:20\d{2}\s*-?\s*)*Güz Dönemi Ara Sınav[ıi]?\s+"),
    re.compile(r"(?:İSL[ÂA]M MEZHEPLER[İI] TAR[İI]H[İI]|TÜRK D[İI]L[İI]\s*-?\s*I|ATATÜRK İLKELER[İI] VE İNKILAP TAR[İI]H[İI] I"
               r"|OSMANLI TÜRKÇES[İI] I)\s+"),
]
_GROUP_LETTER = re.compile(r"[A-E]\s+(?=\S)")


def strip_page_header(stem: str, group: str | None = None) -> str:
    """Soru kökünün başına yapışan sayfa başlığını atar (bkz. _PAGE_HEAD). Başlık yoksa kök aynen döner.

    group verilirse başlıktan sonra kalan tek harf yalnız oturumun grup harfiyse atılır."""
    s = stem or ""
    hit = True
    stripped = False
    while hit:
        hit = False
        for pat in _PAGE_HEAD:
            m = pat.match(s)
            if m:
                s, hit, stripped = s[m.end():], True, True
    if stripped:
        # Başlıktan sonra tek başına kalan grup harfi ("... Sınavı D Aşağıdakilerden"); "I." gibi
        # Roma rakamları A-E dışında olduğu için dokunulmaz.
        m = _GROUP_LETTER.match(s)
        if m and (group is None or s[0] == group.upper()):
            s = s[m.end():]
    return s.lstrip()


def clean_sessions(sessions: list[dict]) -> int:
    """Tüm oturumlardaki soru köklerine strip_page_header uygular; değişen soru sayısını döner."""
    n = 0
    for sess in sessions:
        for q in sess.get("questions") or []:
            new = strip_page_header(q.get("stem") or "", sess.get("group"))
            if new != (q.get("stem") or ""):
                q["stem"] = new
                n += 1
    return n


def load(mod: str):
    spec = importlib.util.spec_from_file_location(mod, ROOT / "scripts" / f"{mod}.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def split(pdf: Path, out: Path) -> list[tuple[str, str, str, Path]]:
    """[(akademik yıl 'YYYY-YYYY', 'vize'|'final', grup, parça.pdf)] — başlıksız sayfa önceki oturuma aittir."""
    import pymupdf  # yalnız PDF bölerken gerekir; --clean ve testler onsuz çalışır

    doc = pymupdf.open(pdf)
    groups: dict[tuple, list[int]] = {}
    cur = None
    for i, page in enumerate(doc):
        m = HEAD.search(page.get_text())
        if m:
            year, kind, grp = m.groups()
            if "-" not in year:
                year = f"{int(year) - 1}-{year}"
            cur = (year, "vize" if kind == "ARA" else "yaz" if kind.startswith("YAZ") else "final", grp)
        if cur:
            groups.setdefault(cur, []).append(i)
    parts = []
    for (year, kind, grp), pages in groups.items():
        part = pymupdf.open()
        for i in pages:
            part.insert_pdf(doc, from_page=i, to_page=i)
        # Çıkarıcıların grup/anahtar tespiti A/B'ye göre yazıldı; her parça tek grup taşıdığı için
        # dosyayı "A" grubu gibi okutup grubu burada veriyoruz.
        path = out / f"{pdf.stem} - {year} {kind} {grp}.pdf"
        part.save(path)
        parts.append((year, kind, grp, path))
    return parts


def extract(slug: str, mod, path: Path) -> list[dict]:
    sessions = [s for s in mod.extract_pdf(path) if s.get("questions")]
    if not sessions and slug != "osmanlica-1":
        # Türk Dili 2022 finali seçenek etiketlerini metinden önce yazar (Atatürk düzeni).
        other = "extract_ataturk_exams" if EXTRACTOR[slug] != "extract_ataturk_exams" else "extract_turk_dili_exams"
        sessions = [s for s in load(other).extract_pdf(path) if s.get("questions")]
    return sessions


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("slug", choices=sorted(EXTRACTOR))
    ap.add_argument("pdfs", nargs="*", type=Path)
    ap.add_argument("--clean", action="store_true", help="PDF okumadan kayıtlı soruların başlık artığını temizle")
    ap.add_argument("--exam", help="university.json exams id (ör. 2026-guz-vize)")
    args = ap.parse_args()
    mod = load(EXTRACTOR[args.slug])
    out_path = ROOT / "data" / args.slug / "past_exams.json"
    sessions = json.loads(out_path.read_text(encoding="utf-8-sig")) if out_path.exists() else []
    if not args.pdfs and not args.clean:
        ap.error("en az bir PDF ya da --clean gerekir")
    exam_year = kind_of_exam = None
    if args.exam:
        m = re.match(r"(\d{4})-\w+-(vize|final)", args.exam)
        if m:
            exam_year, kind_of_exam = f"{m.group(1)}-{int(m.group(1)) + 1}", m.group(2)
    added = []
    with tempfile.TemporaryDirectory() as tmp:
        for pdf in args.pdfs:
            for year, kind, grp, part in split(pdf, Path(tmp)):
                got = extract(args.slug, mod, part)
                if not got:
                    print(f"  ! {pdf.name}: {year} {kind} {grp} okunamadı")
                    continue
                s = got[0]
                if len(got) > 1:  # aynı grubun parçaları: soruları birleştir
                    for extra in got[1:]:
                        s["questions"] += extra["questions"]
                y1, y2 = year.split("-")
                term = "yaz" if kind == "yaz" else "guz"
                eid = f"{y1}{y2}-yaz-{grp.lower()}" if kind == "yaz" else f"{y1}{y2}-guz-{kind}-{grp.lower()}"
                have = {q["n"] for q in s["questions"]}
                s["questions"] += [json.loads(json.dumps(q)) for q in MANUAL.get((args.slug, eid), []) if q["n"] not in have]
                for q in s["questions"]:
                    fix = KEY_FIX.get((args.slug, eid), {}).get(q["n"])
                    if fix:
                        q["correct"] = fix
                        for o in q.get("options") or []:
                            if "isCorrect" in o:
                                o["isCorrect"] = o["key"] == fix
                qs = sorted(s["questions"], key=lambda q: q["n"])
                sess = {"exam_id": eid, "year": year, "term": term, "group": grp, "file": pdf.name}
                if kind in ("final", "yaz"):
                    sess["exam"] = kind
                if exam_year == year and kind_of_exam == kind:
                    sess["forecast_exam"] = args.exam
                sess["questions"] = qs
                # Aynı oturum yeniden içe aktarılırken elle yazılan alanlar (unit, explanation, stem),
                # oturum alanları (forecast_exam, key_note) ve elle eklenen sorular korunur.
                prev = next((e for e in sessions if e.get("exam_id") == eid), None)
                if prev:
                    mod.carry_annotations([sess], [prev])
                sess["answer_key"] = {str(q["n"]): q.get("correct") for q in sess["questions"] if q.get("correct")}
                sessions = [e for e in sessions if e.get("exam_id") != eid]
                sessions.append(sess)
                keyed = len(sess["answer_key"])
                bad = [q["n"] for q in qs if len(q.get("options") or []) != 5 or not q.get("correct")]
                added.append(eid)
                print(f"  {eid}: {len(qs)} soru, {keyed} anahtarlı{', kontrol: ' + str(bad) if bad else ''}")
    cleaned = clean_sessions(sessions)
    if cleaned:
        print(f"  başlık artığı temizlenen soru: {cleaned}")
    sessions.sort(key=lambda e: (re.sub(r"\D", "", str(e.get("year")))[:8], {"vize": 0, "final": 1, "yaz": 2}.get(e.get("exam") or ("final" if "-final-" in e.get("exam_id", "") else "vize"), 0),
                                 e.get("group") or ""), reverse=True)
    out_path.write_text(json.dumps(sessions, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{out_path.relative_to(ROOT)}: {len(added)} oturum eklendi/yenilendi, toplam {len(sessions)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
