"""Açık İlahiyat site generator'ünü NotebookLM 'make me a site' brief'ine çevirir.

Çıktı: generator/notebooklm-prompt.md (brief + sohbete yapıştırılacak istem).
Tek seferlik dönüşümdür; veri değişince yeniden çalıştırılır.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
uni = json.loads((ROOT / "university.json").read_text(encoding="utf-8-sig"))
courses = json.loads((ROOT / "courses.json").read_text(encoding="utf-8-sig"))


def read(path, default=None):
    p = ROOT / path
    if not p.exists():
        return default
    return json.loads(p.read_text(encoding="utf-8-sig"))


def questions(slug, limit=3):
    for rel in (f"data/{slug}/unit_quizzes/unit-1.json", f"data/{slug}/quiz.json"):
        data = read(rel) or {}
        qs = data.get("questions") or []
        out = []
        for q in qs:
            opts = q.get("answerOptions") or q.get("options") or []
            if len(opts) < 2:
                continue
            out.append({"stem": q.get("stem") or q.get("question"),
                        "options": [o.get("text") for o in opts],
                        "answer": next((i for i, o in enumerate(opts) if o.get("isCorrect")), None),
                        "unit": q.get("unit")})
            if len(out) >= limit:
                break
        if out:
            return out
    return []


def past_questions(slug, limit=4):
    """Çıkmış sınavların kendi sorularından, oturumlara yayılmış örnekler."""
    past = read(f"data/{slug}/past_exams.json") or []
    usable = []
    for entry in past:
        qs = [q for q in (entry.get("questions") or [])
              if (q.get("stem") or "").strip() and len(q.get("options") or []) >= 2]
        if qs:
            usable.append((entry, qs))
    if not usable:
        return []
    step = max(1, len(usable) // limit)
    picked = usable[::step][:limit]
    out = []
    for entry, qs in picked:
        q = qs[len(qs) // 2]
        opts = q.get("options") or []
        correct = q.get("correct")
        if not correct:
            correct = next((o.get("key") or "ABCDE"[i] for i, o in enumerate(opts) if o.get("isCorrect")), None)
        session = " ".join(x for x in (entry.get("year"), entry.get("term"), entry.get("group")) if x)
        out.append({"session": session, "unit": q.get("unit"), "stem": q.get("stem"),
                    "options": [(o.get("key") or "ABCDE"[i], o.get("text")) for i, o in enumerate(opts)],
                    "correct": correct})
    return out


SNAP = read("data/forecasts/2026-guz-vize.json") or {}
BACKTEST = read("data/forecasts/backtest.json") or {}


def snapshot_course(slug):
    return (SNAP.get("courses") or {}).get(slug) or {}


def pct(share):
    return f"%{round((share or 0) * 100)}"


def counts(slug):
    plan = read(f"data/{slug}/study_plan.json") or {}
    past = read(f"data/{slug}/past_exams.json") or []
    chat = read(f"data/{slug}/chat.json") or {}
    units = read(f"data/{slug}/unit_quizzes/unit-1.json") or {}
    quiz = read(f"data/{slug}/quiz.json") or {}
    return {"chapters": len(plan.get("chapters") or []),
            "sessions": len(past),
            "past_questions": sum(len(e.get("questions") or []) for e in past),
            "chat": len(chat.get("items") or []),
            "quiz": len(quiz.get("questions") or []),
            "unit_quiz": len(units.get("questions") or [])}


lines = []
w = lines.append
w("# Açık İlahiyat Üniversitesi: NotebookLM site brief'i")
w("")
w("Bu dosya, depodaki statik site generator'ünün NotebookLM sohbetinde yeniden üretilebilir")
w("bir isteme çevrilmiş halidir. İki parçadan oluşur: (1) deftere **kaynak** olarak eklenecek")
w("veri özeti, (2) sohbete yazılacak **\"make me a site\"** istemi. Veri değişince")
w("`py -3 scripts/build_notebooklm_prompt.py` ile yeniden üretilir.")
w("")
w("## 1. Kaynak: deftere eklenecek veri özeti")
w("")
w(f"Proje: **{uni['name']}** ({uni.get('tagline','')}). AÖF İlahiyat ön lisans öğrencileri için")
w("ücretsiz çalışma sitesi. Dört ders, sınav takvimi, notlandırma ve örnek sorular aşağıda.")
w("")
w("### Dersler")
w("")
w("| Ders | Kod | Hoca / kurum | Bölüm | Çıkmış oturum | Çıkmış soru | Soru-cevap | Final quiz | Ünite quiz |")
w("|---|---|---|---|---|---|---|---|---|")
order = [s for s in courses if (ROOT / "data" / s / "study_plan.json").exists()]
subjects = {}
for slug in order:
    c = courses[slug]
    n = counts(slug)
    subjects[slug] = c.get("subject") or slug
    who = " · ".join(x for x in (c.get("professor"), c.get("school")) if x)
    w(f"| {c.get('subject')} | {c.get('course','')} | {who} "
      f"| {n['chapters']} | {n['sessions']} | {n['past_questions']} | {n['chat']} | {n['quiz']} | {n['unit_quiz']} |")
w("")
w("### Çıkmış soru dağılımı (ünite bazında)")
w("")
w("Aşağıdaki paylar, dersin çıkmış vizelerinde çıkan soruların ünitelere göre dağılımından")
w("gelir; eşit dağılım değildir. Sınav kapsamı dışındaki üniteler paya katılmaz.")
w("Kapsam dışı bir üniteden gelen sık çıkan cevap `kapsam dışı` etiketiyle yazılır; vize")
w("için öncelik değildir.")
w("")
for slug in order:
    sc = snapshot_course(slug)
    if not sc:
        continue
    bo = sc.get("basedOn") or {}
    years = bo.get("years") or []
    w(f"#### {subjects[slug]}")
    w("")
    w(f"Kapsam: Ünite {', '.join(str(u) for u in sc.get('scope') or [])} · dayanak: "
      f"{bo.get('sessions', 0)} oturum, {years[0]}-{years[-1]} arası {len(years)} yıl, "
      f"{bo.get('questions', 0)} farklı soru")
    w("")
    w("| Ünite | Geçmişte soru | Kapsam içi tahmini pay | Kaç yıl çıkmış |")
    w("|---|---|---|---|")
    for u in sc.get("units") or []:
        if not u.get("inScope"):
            continue
        w(f"| {u['unit']} | {u['n']} | {pct(u.get('scopeShare'))} | {u.get('years', 0)} |")
    w("")
    top = sc.get("topUnits") or []
    if top:
        w("En çok soru beklenen üniteler: " + ", ".join(f"Ünite {u}" for u in top) + ".")
        w("")
    zero = [u["unit"] for u in sc.get("units") or [] if u.get("inScope") and not u.get("n")]
    if zero:
        w("Geçmiş vizelerde hiç soru gelmeyen kapsam üniteleri: "
          + ", ".join(f"Ünite {u}" for u in zero) + ".")
        w("")
    scope = set(sc.get("scope") or [])
    freq = (sc.get("frequent") or [])[:6]
    if freq:
        w("Sık çıkan cevaplar: " + "; ".join(
            f"{f['text']} ({f.get('years', 0)} yıl, Ünite {f.get('unit')}"
            f"{', kapsam dışı' if f.get('unit') not in scope else ''})" for f in freq) + ".")
        w("")
    con = (sc.get("concepts") or [])[:6]
    if con:
        w("Sık çıkan kavramlar: " + "; ".join(
            f"{c['term']} ({c.get('years', 0)} yıl, {c.get('chapter')}. bölüm)" for c in con) + ".")
        w("")
w("### Tahmin karnesi ve geriye dönük test")
w("")
w("Site, sınavdan önce donmuş bir tahmin yayınlar (ünite payları, en çok beklenen üniteler,")
w("sık çıkan cevaplar). Tahmin gerçek sınavla karşılaştırıldığında bir karneye dönüşür.")
w("")
res = (uni.get("forecast") or {}).get("results") or {}
if res:
    w("- Gerçek sınavla karşılaştırma yapıldı; `university.json` → `forecast.results` dolu.")
else:
    w("- Gerçek sınavla karşılaştırma henüz yapılmadı (sınav 2026-12-05/06); karne boş.")
w("- Geriye dönük test, her yılı yalnızca önceki yıllardan tahmin edip 2023-2025 sınavlarıyla")
w("  ölçer. Ünite sapması ve eşit dağılım sütunu aynı ölçektedir (küçük olan daha iyi):")
w("")
w("| Ders | Ünite sapması | Eşit dağılım varsayımı | Kapsam isabeti |")
w("|---|---|---|---|")
for slug in order:
    bt = ((BACKTEST.get("courses") or {}).get(slug) or {}).get("None") or {}
    if not bt:
        continue
    w(f"| {subjects[slug]} | {round(bt.get('unitMAE', 0) * 100, 1)} puan "
      f"| {round(bt.get('uniformMAE', 0) * 100, 1)} puan | {pct(bt.get('scopeHit'))} |")
w("")
w("### Sınav takvimi ve notlandırma")
w("")
for e in uni.get("exams") or []:
    w(f"- **{e['name']}** (`{e['id']}`): {e['date']}{(' – ' + e['end']) if e.get('end') else ''} · kapsam: {e.get('scope','')}")
g = uni.get("grading") or {}
w("")
w(f"- Başarı notu = vize × %{g.get('midterm')} + final × %{g.get('final')}; geçme alt sınırı {g.get('passMin')}.")
w(f"- Her sınav {g.get('questions')} soru; AÖF puanı net üzerinden: **4 yanlış 1 doğruyu götürür**, boşlar puan kaybettirmez.")
w(f"- Kaynak: {g.get('source','')}.")
w("")
for slug in order:
    plan = read(f"data/{slug}/study_plan.json") or {}
    chs = plan.get("chapters") or []
    w(f"### {subjects[slug]}: bölümler")
    w("")
    for i, ch in enumerate(chs, 1):
        w(f"{i}. {ch.get('title')}")
    w("")
    qs = questions(slug)
    if qs:
        w(f"#### {subjects[slug]}: örnek sorular")
        w("")
        for q in qs:
            w(f"- (Ünite {q['unit']}) {q['stem']}")
            for j, o in enumerate(q["options"]):
                w(f"  - {'ABCDE'[j]}) {o}{'  ← doğru' if j == q['answer'] else ''}")
        w("")
    past = past_questions(slug)
    if past:
        w(f"#### {subjects[slug]}: çıkmış soru örneği")
        w("")
        w("Çıkmış vize oturumlarından alınmış gerçek sorular; site bunları sayı olarak değil")
        w("soru olarak göstermelidir.")
        w("")
        for q in past:
            w(f"- ({q['session']}) {q['stem']}")
            for key, text in q["options"]:
                w(f"  - {key}) {text}{'  ← doğru' if key == q['correct'] else ''}")
        w("")

w("### Osmanlıca sözlük örneği (kelime kartı)")
w("")
gloss = read("data/osmanlica-1/sozluk.json") or {}
for key, val in list(gloss.items())[:5]:
    w(f"- {key} → {val.get('okunus','')} · {val.get('anlam','')}")
w("")
w("## 2. Sohbete yapıştırılacak istem")
w("")
w("```text")
w("make me a site")
w("")
w("Açık İlahiyat Üniversitesi için, yukarıdaki kaynaklardaki dört AÖF İlahiyat dersinden")
w("beslenen, tek sayfa uygulama gibi çalışan Türkçe bir çalışma sitesi kur. Hedef kitle:")
w("sınava hazırlanan AÖF İlahiyat ön lisans öğrencileri. Arayüz tamamen Türkçe olsun;")
w("notlar öğrenciye değil konuya hitap etsin (\"bu bölümde ... ele alınmaktadır\").")
w("")
w("Bölümler ve davranışları:")
w("1. **Katalog**: dört ders kartı; her kartta ders kodu, hoca/kurum, bölüm sayısı ve")
w("   \"Çalışmaya başla\" düğmesi. Üstte sınav sayacı (\"Vizeye N gün\").")
w("2. **Sınav planı**: sınav seçimi, kalan gün, günlük okuma/soru hedefi; kapsam dışı")
w("   bölümleri işaretleme.")
w("3. **Bölüm sayfası**: başlık, özet, öğrenme hedefleri, kısa not ve \"tamamlandı\" işareti;")
w("   ilerleme çubuğu tarayıcıda saklansın.")
w("4. **Sık çıkan konular**: ders başına ünite dağılımı; yüzdeleri yukarıdaki \"Çıkmış soru")
w("   dağılımı\" tablolarından al ve eşit dağılım varsayma. Sayıyı yaz, \"kaynakta yok\" diye")
w("   eşit paya düşme. Kapsam ve dayanak ayrı satırlarda ve her etiket yalnız bir kez yazılır:")
w("   \"Kapsam: Ünite 1, 2, 3, 4\" ve \"Dayanak: 7 oturum, 2021-2025 arası 5 yıl, 86 farklı")
w("   soru\". \"Dayanak: Kapsam: ... · dayanak: ...\" gibi iç içe veya tekrarlı etiket yazma.")
w("   Kapsam dışı bir üniteden gelen sık çıkan cevabı \"kapsam dışı\" etiketiyle göster;")
w("   vize için öncelikli konu gibi sunma. İki farklı yılda tekrar sorulan konuları ve en çok")
w("   beklenen üniteleri göster; üniteye göre filtre koy.")
w("5. **Sorular**: ders ve ünite filtresi; çoktan seçmeli soru, anında doğru/yanlış geri")
w("   bildirimi ve kısa açıklama; 20 soruluk deneme sınavı, geri sayım, sonunda net ve puan")
w("   (4 yanlış 1 doğruyu götürür). Çıkmış sorular yalnız sayı olarak kalmasın: ayrı bir")
w("   \"Çıkmış sorular\" görünümünde yukarıdaki \"çıkmış soru örneği\" kayıtlarını yıl/oturum")
w("   etiketiyle soru olarak göster, ders ve yıl filtresi koy, cevabı \"Cevabı göster\" ile aç.")
w("6. **Not hesaplayıcı**: vize puanını gir, geçmek için gereken final puanını göster")
w("   (vize %30, final %70, geçme alt sınırı 35); doğru/yanlış girip net hesapla.")
w("7. **Kavram kartları**: bölüm kavramlarından deste, \"biliyorum / tekrar\" düğmeleri,")
w("   tekrar sayısı tarayıcıda saklansın.")
w("8. **Soru sor**: yazılan soruyu kaynaklardaki bölüm notlarında ara, en yakın cevabı")
w("   kaynak/bölüm bağlantısıyla göster; zayıf eşleşmede \"bulunamadı\" de.")
w("9. **Kaynaklar ve telif**: kitapların/infografiklerin kendi sahiplerine ait olduğu,")
w("   sitenin resmî bir kurum olmadığı uyarısı.")
w("10. **Tahmin karnesi**: sınav öncesi donmuş tahmini (ders başına en çok beklenen iki ünite,")
w("    ünite payları) ve geriye dönük test satırını göster; gerçek sınav karşılaştırması")
w("    yapılmadıysa bunu açıkça yaz, olmayan bir sonucu uydurma.")
w("")
w("Tasarım ve teknik sınırlar:")
w("- Renkler: lacivert #1b2a4a, altın #b08d4a, kâğıt #f8f4ea; açık/koyu tema düğmesi.")
w("- Mobil öncelikli, tek sütun; 44px dokunma hedefi; klavye ile gezilebilir.")
w("- Dış betik, dış font ve CDN yok; her şey sayfanın içinde çalışsın.")
w("- Veri uydurma: yalnız kaynaklardaki bölüm, konu, soru ve istatistikleri kullan.")
w("- Ünite payları, sık çıkan cevaplar ve geriye dönük test sayıları yukarıdaki tablolardan")
w("  aynen alınır; kaynakta olmayan bir istatistik, tarih veya soru eklenmez.")
w("- Uzun tire (—) kullanma; Türkçe tipografiyi koru.")
w("```")
w("")
w("İpucu: istem uzun gelirse aynı metni iki mesaja böl; ilk mesaj \"make me a site\" +")
w("bölüm listesi, ikinci mesaj tasarım ve sınırlar olsun.")
w("")

out = ROOT / "generator" / "notebooklm-prompt.md"
out.write_text("\n".join(lines), encoding="utf-8", newline="\n")
print(out.relative_to(ROOT), len("\n".join(lines)), "karakter")
