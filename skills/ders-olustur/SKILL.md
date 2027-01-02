---
name: ders-olustur
description: Bu depoya yeni bir AÖF İlahiyat dersi ekler ya da var olan bir dersin iskeletini/üretim hattını kurar: courses.json kaydı, data/<slug>/ iskeleti, NotebookLM kaynak/grounding, içerik üretimi (plan, sohbet, ses, quiz, geçmiş sınav), site/graph/OKF üretimi ve doğrulama.
---

# Ders oluşturma (Açık İlahiyat sitesi)

Bu depo AÖF İlahiyat derslerini yayınlar (`islam-mezhepleri-tarihi`, `turk-dili-1`, `ataturk-ilkeleri-1`, `osmanlica-1`). Yeni ders bu deponun kapsamına girer; Oracle/IFS (`acik-akademi`) başka depodur, buraya karışmaz.

Amaç: yeni bir dersi uçtan uca kurmak; "yarım ders" bırakmamak. Her adım mevcut sözleşmelere uyar (veri şekli `data/AGENTS.md`, üretim `generator/AGENTS.md`, scriptler `scripts/AGENTS.md`). Komutlar Windows'ta `py -3` ile yazıldı (`python` PATH'te yok); bulut/Linux oturumunda aynı komutu `python3` ile çalıştır.

## Kırmızı çizgiler
- **Slug sabittir.** Bir kez seçilen `slug` (küçük harf, tire) değişmez; `courses.json` anahtarı, `data/<slug>/`, `site/` paket adları ve yerel ilerleme anahtarları ona bağlıdır.
- **Kaynak sırası:** Kitap > AÖF özet/infografik > çıkmış soru > altyazı (`university.json` `grounding`). Grounding kuralını ve `source_ids`/`state.json` eşlemesini bozma; kitabı (`Kitap`/`type: book`) bölümün kaynaklarından düşürme.
- **Sitede üretim yok, elle düzenleme yok.** İçerik `data/` altında yazılır; `site/` ve `okf/` üretilir, elle düzeltilmez (yalnız `site-template/` kodu elle).
- **Stdlib-only Python.** Bağımlılık ekleme (Pillow yalnızca görsel işleyen mevcut betiklerde; yeni betik stdlib ile yazılır).
- **DOX ve OKF geçişi zorunlu.** İçerik/ders yapısı değiştiyse iş bitmeden `export_okf.py` + gereksiz timestamp/log temizliği ve etkilenen AGENTS zinciri güncellenir.
- **Push öncesi test.** Dokunulan yüzeye ait testleri çalıştır; CI kırmızıysa yayın kırılır.
- **Sitede NotebookLM ya da başka araç bağlantısı yok** (kullanıcı kararı, 2027-01): ders sayfasındaki her bilgi sitenin kendi sayfasına gider (`#/` rotası ya da `assets/<slug>/...`). NotebookLM yalnız üretimde kullanılır; Osmanlıca vitrini bunu `TestOsmanlicaVitrin` ile zorlar.
- **Site arama motorlarına açık kalır** (`university.json`'a `noindex` eklenmez): yeni dersin sayfaları `build.py`'nin yazdığı `site/sitemap.xml`'de çıkmalı.

## Adımlar

1. **Dersi tanımla.**
   - Girdiler: ders adı/kodu (`subject`, `course`), hoca/kurum, AÖF/üniversite kimliği (`university_id`, `program`, `academic_year`, `semester`, `term_code`, `level`, `ects_credits`, `course_code`), oynatma listesi/videolar veya NotebookLM defteri, vize kapsamı (`vize_chapters` — ünitesel numara; yoksa ilk yarı varsayılır), not.
   - `courses.json`a kaydı ekle (mevcut dersleri örnek al). Ders özel ayar gerekiyorsa `config` ( `language`, `chapters`, `grounding` ) ekle; aksi halde üniversite varsayılanı geçer.
   - Slug önerisi: küçük harf + tire (`add_course.py` `slugify` ile uyumlu).

2. **İskeleti kur.**
   - NotebookLM destekli ders: `py -3 generator/scripts/add_course.py . <slug> --notebook <url|id> --subject "..." --course "..." [--professor ... --school ... --note ...]` (defteri okur, ekleme/çıkarma yapmaz) ya da `--playlist <url> [--playlist ...] --subject ... --course ...` (yt-dlp ile doğrular).
   - Elle yazılacak ders: `py -3 generator/scripts/add_course.py . <slug> --offline --subject "..." --course "..." [--chapters N --chapter "Başlık" ...]`. `data/<slug>/state.json`, `study_plan.json`, `manifest.json` eksikse oluşturur, var olanı ezmez.
   - Oluşan/istenen yapı: `data/<slug>/{manifest.json,state.json,study_plan.json}`. `manifest.json` alanları: `slug, subject, course, mode, notebook_id, notebook_url, source_count, source_total, chapter_count, quiz_question_count, infographics`. `state.json`: `notebook_id`, `sources` (her biri `id,title,url,type,status`, gerekirse `nlm_id`), `order`.

3. **Kaynakları bağla (NotebookLM).**
   - AÖF ders kitabı PDF'i kaynak olarak deftere yüklenir (yerel kopya `assets/<slug>/aof/Kitap.pdf` git-ignored alandadır). `state.json` kaynaklarına `type: "book"`/`pdf` ve `nlm_id` ile ekle.
   - Altyazısız video için ses kaynağı yüklenebilir (`type: "audio"`, `url` YouTube). Üçüncü taraf/kişisel ekran görüntüsü gibi düşük otoriteli kaynaklar defterde kalabilir ama `grounding.tiers[].exclude_titles` ile bölümlere girmemelidir (`common.excluded_from_grounding()`).
   - Kaynak sıralamasını `py -3 scripts/audit_sources.py` ile denetle (kitap ilk kademe).

4. **Bölüm planı ve notlar.**
   - `data/<slug>/study_plan.json`: `chapters[]` = `{title, summary, objectives, lectures, source_ids, ...}`. Her bölümün `source_ids`i onu gerçekten besleyen kaynakları taşır; kitabı taşıyorsa kitabın notları da ona dayanır.
   - NotebookLM üretimi için `generator/scripts/pipeline.py . <slug> ...` akışı (ground/quiz/infographic/flashcards aşamaları) ve `scripts/update_notes_from_kitap.py` kullanılır. Promptlar `grounding_rules()` ile biter ve `notebook_source_id()` kullanır.
   - Kapsam: okuyucu "öğrenci" diye hitap edilmez; tarihî/gerçek kullanım hariç.

5. **Soru ve sınav içeriği.**
   - Geçmiş sınav: AÖF PDF'lerinden `py -3 scripts/import_aof_exams.py <slug> <pdf>...` (bir PDF birden çok oturum/grup taşıyabilir; `--clean` ile yalnız başlık temizliği). Gerekirse ders-özel çıkarıcı (`extract_*_exams.py`) kullanılır; mevcut çıkarıcılar yıkıcı değildir (`merge_exams`/`carry_annotations`).
   - Ünite quizleri: `py -3 scripts/generate_unit_quizzes.py ...` (AÖF) veya `py -3 scripts/generate_assessments.py ...` (ünite=bölüm). Çıktı şeması `data/_exam_schema.md` ve `data/AGENTS.md` ile uyumlu olmalı (tek doğru seçenek, `answerOptions[].isCorrect`, tipler `generator/scripts/quiz_types.py`).
   - Final/deneme quiz: `data/<slug>/quiz.json`. `py -3 scripts/check_quiz_answers.py` temiz dönmeli.

6. **Öğrenme destekleri (isteğe bağlı ama değerli).**
   - Soru-cevap: `py -3 scripts/generate_chat.py . <slug>` → `data/<slug>/chat.json`; `py -3 scripts/check_chat_corpus.py --slug <slug>` (gerekirse `--strict`).
   - Bölüm sesi: `py -3 scripts/generate_chapter_audio.py <slug> ...` (ffmpeg gerekir) → `site/audio/<slug>/` + `data/<slug>/audio.json`.
   - Kartlar: `py -3 generator/scripts/pipeline.py . <slug> flashcards` → `data/<slug>/flashcards.json`.
   - Ders-özel: Osmanlıca gibi dersler için `okunus.json`/`sozluk.json`/`kokler.json`.
   - Çizgi roman: `skills/cizgi-roman/` ile. Önce kitabın ön sayfa sayısını ölç (basılı sayfa = PDF sayfası − ön sayfa) ve `courses.json` `kitap_on_sayfa`'ya yaz; sonra sırayı `py -3 scripts/content_coverage.py <slug> --cizgi-sira` verir (final sorularındaki paya göre).
   - Ders vitrini (`#/course/<slug>` üstündeki tanıtım paneli, `osmVitrinHtml`): şimdilik yalnız harf atölyesi olan derste çıkar. Yeni derse açmak şablon değişikliğidir (`generator/site-template/`); sayılar `build.py` `content_counts`'tan gelir, fiyat/sepet öğesi ve dış bağlantı taşımaz (`tests/test_site_copy.py` `TestOsmanlicaVitrin` kuralları).

7. **Derle, dışa aktar, doğrula.**
   - Site: `py -3 generator/scripts/build.py .` (içerik kapısından geçer; `site/` yeniden yazılır). `course.app` yalnız `site/apps/<slug>.html` varsa açılır (`build_study_app.py --slug <slug>`).
   - Dışa aktarımlar: `py -3 scripts/export_past_exams_site.py`, `py -3 scripts/export_unit_quizzes_site.py`, `py -3 scripts/export_chat_site.py`.
   - Grafik: `py -3 -m coursegraph.watch --once` (node gerekir; `dump_interactive()` `node` ile `site/interactive.js` okur).
   - OKF: `py -3 scripts/export_okf.py`; yalnız timestamp değişen dosyaları ve anlamsız `okf/log.md` girişini geri al (`git diff -I 'generated: '`).
   - Doğrulama (ilgili olanları koş): `py -3 -m unittest discover -s tests`, `py -3 scripts/check_quiz_answers.py`, `py -3 scripts/check_chat_corpus.py --slug <slug>`, `py -3 scripts/audit_sources.py`, `py -3 scripts/unit_report.py <slug> --strict`, `py -3 scripts/content_coverage.py <slug> --gaps`, `py -3 scripts/verify_site.py site`.

8. **DOX, commit, rapor.**
   - Etkilenen AGENTS zincirini güncelle (`data/AGENTS.md` ders listesi/kuralları, gerekirse kök `AGENTS.md` Çocuk DOX/boşluk notları). Yapısal değişiklik yoksa doc'u şişirme.
   - Yalnız ilgili dosyaları stage et; üretilmiş `site/` çıktısı bu depoda CI tarafından da üretilir ama yerel derleme sonucu commit akışına dahil ediliyorsa repodaki mevcut uygulamayı izle (değişen şablon/veri ile tutarlı olsun).
   - Kısa rapor: slug, eklenen içerik (bölüm/soru/ünite), çalışan kontroller, kalan boşluklar.

## Sınav sonrası (her vize/final/yaz oturumundan sonra)
- Yeni sorular: AÖF PDF'i yayımlanınca `py -3 scripts/import_aof_exams.py <slug> <pdf>...`; ünite etiketleri `py -3 scripts/unit_report.py <slug> --strict` temiz dönene kadar (kitaptan pin).
- Tahmin karşılaştırması: sınavdan önce `py -3 scripts/exam_forecast.py snapshot <exam-id>` alınmış olmalı; sonra `add <slug> <dosya> --exam <exam-id>` ile gerçek sınavı ekle, `compare <exam-id>` ile puanla (`university.json` `forecast.results`).
- Çizgi roman sırası: `content_coverage.py --cizgi-sira` yeni paylarla yeniden çalıştır; sıra değiştiyse kullanıcıya söyle.
- Dönem geçişi: bahar dönemi dersi ayrı bir derstir ve kendi `slug`'ını alır (ör. `turk-dili-2`, bu skill'le baştan kurulur); güz dersinin `slug`'ı, verisi ve öğrenci ilerlemesi olduğu gibi kalır.

## Kontrol listesi
- [ ] `courses.json` kaydı tam (slug, kimlik, dönem/kredi, `vize_chapters` gerekiyorsa).
- [ ] `data/<slug>/manifest.json`, `state.json`, `study_plan.json` var ve tutarlı.
- [ ] Bölüm `source_ids` gerçekten besleyen kaynakları taşıyor; kitap dışlanmamış.
- [ ] Quiz/sınav şeması geçerli; `check_quiz_answers.py` temiz.
- [ ] `build.py` temiz; `verify_site.py` ve ilgili testler geçiyor.
- [ ] `past_exams`/`unit_quizzes`/`chat` site paketleri ve graph/OKF güncel.
- [ ] DOX ve OKF geçişi yapıldı; timestamp-only OKF/log bırakılmadı.
- [ ] Ders sayfasında NotebookLM ya da dış araç bağlantısı yok; yeni sayfalar `site/sitemap.xml`'de.
- [ ] Çizgi roman planlanacaksa `kitap_on_sayfa` yazıldı.
- [ ] Push/PR öncesi dokunulan yüzey testleri koşuldu.