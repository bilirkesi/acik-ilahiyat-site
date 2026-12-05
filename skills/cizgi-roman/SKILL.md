---
name: cizgi-roman
description: Bir ders ünitesini kitaba dayalı, çıkmış sorulara bağlı, yazısız panelli bir çizgi romana çevirip siteye (#/course/<slug>/cizgi/<ünite>) ekler; senaryo, Google Flow panelleri, Gemini TTS sesi ve PR adımları.
---

# Çizgi roman (Açık İlahiyat)

Bir AÖF ünitesini hafıza teknikli kısa çizgi roman şeritlerine çevirir. İlk örnek İnkılap Tarihi Ünite 5 (PR #82, ses PR #84-#86), ikincisi Türk Dili I Ünite 3 "Ses Mahallesi". Site tarafı hazırdır: yeni bir ders için yalnızca `data/<slug>/cizgi.json` ve paneller eklenir.

## Kırmızı çizgiler
- Gerçek tarihî kişi (Atatürk dahil) yapay zekâyla çizilmez; anlatıcılar kurgusal **Defne** ve **Nuri Hoca**'dır, gerçek kişiler yalnızca adıyla anılır. Kalabalık figürlerin yüzü seçilmez ya da dönüktür.
- Panelde hiçbir yazı, harf, rakam olmaz. Balonlar sitede HTML olarak basılır (okunur, aranır, düzeltilir, sesli okunur). Bu yüzden harf ya da sözcük gösteren sahne yazma; kavramı nesneyle anlat (çalan çan = ötümlüleşme, dar geçit = daralma).
- **Türk-İslam kültürü:** bina, atmosfer, dükkân, nesne ve semboller Türk-İslam kültürüne ve ananelerine uygun olur: cumbalı ahşap konaklar, arnavut kaldırımı, mermer Osmanlı çeşmesi, çarşı ve han kemerleri, uzakta cami kubbesi ve minaresi, bakır ibrik, tülbent, Ramazan davulu, simit fırını, misvak gibi. Kilise, haç, çan kulesi, Avrupa dükkân cepheleri kullanılmaz. Metaforu da buna göre seç (ör. ötümlüleşme için çan değil Ramazan davulunun titreşen zarı).
- Her balon, kanca ve soru ders kitabının sayfasını taşır (`sayfa`). Kaynak sırası `university.json` `grounding`: Kitap > AÖF özet/infografik > çıkmış > altyazı. Kitapla çelişen çıkmış soru anahtarı kullanılmaz.

## Adımlar
1. **Konu seç.** `data/<slug>/past_exams.json` (BOM'lu: `encoding="utf-8-sig"`) ve `#/sikcikan` payından en sık sorulan üniteyi/konuları say. Vize kapsamı `courses.json` `vize_chapters` (yoksa ilk yarı). Kullanıcının terimi kitapta yoksa en yakın kitap terimini seç ve söyle (ör. "öteleştirme" → ötümlüleşme/ötümsüzleşme).
2. **Kitabı oku.** Kitap PDF'i kullanıcının PC'sinde: `acik-ilahiyat-poc\assets\<slug>\aof\<DERS> - Kitap.pdf` (klasör erişimi + `device_stage_files`). `pdftotext -layout`; basılı sayfa = PDF sayfası − ön sayfa sayısı (Türk Dili I'de 12). Örnekleri ve tanımları kitaptan al.
3. **Senaryo.** Bir hafıza yolu kur (Hafıza Evi, Ses Mahallesi…): her şerit bir oda/durak, sıra ünite sırası. 5-6 şerit × 5-6 panel, şerit başına 2 çıkmış soru. Panel: `sahne` (çizilecek, yazısız), 1-2 `balon` (`kim`: `Defne`|`Nuri`, mobilde kısa, ≤ ~30 sözcük), `kanca` (hatırlatıcı + SINAVDA tuzak şık), `sayfa`, varsa `cikmis[{konu, sinav, sayfa}]` ("2023, 2024 güz vizesi"). Soru: 5 şık, `cevap` indeksi, `sayfa`, `cikmis`. Biçim: `data/AGENTS.md` ve şema `#/$defs/cizgi`. İsteğe göre önce senaryoyu kullanıcıya onaylat (proje dosyasına `cizgi-roman/<slug>-unite-<n>-senaryo.json`).
4. **Paneller (Google Flow, kullanıcının PC'sindeki Chrome).** flow.google.com yeni projede sağdaki ajan sohbetiyle çalışır (Nano Banana 2.1, ücretsiz). Önce sohbete yazıyla bir karakter sayfası ürettir (Defne + Nuri Hoca, tam boy, yazısız; görsel yüklemek "kullanım hakları" onayı ister, bundan kaçınmak için yükleme yapma). Sonra 5-10 paneli tek mesajda iste: "bu projedeki karakter sayfasını referans al, N ayrı görsel, 3:4" + stil + Türk-İslam mekân satırı + "Panel 1: <sahne> …". Stil ve mekân metni: `python3 scripts/cizgi_flow_prompts.py <slug> <ünite>` başlığındaki cümleler. Panel başına bir görsel yeter; tutmayanı aynı yolla yeniden ürettir.
5. **Panelleri al.** Flow görselleri çerezli URL'lerdir; konteynere doğrudan gelmez. Çalışan yol: proje sayfasında `skills/cizgi-roman/flow_kaydet.js` içeriğini `javascript_tool` ile çalıştır, sonra `await czByTitle([["<kart başlığı>", "u3-s1-p1"], …])`; her görsel 768×1029 WebP olarak `İndirilenler\cz-<ad>.webp` olur. İndirilenler klasörünü bir kez `device_request_folder_access` ile iste, `device_stage_files` ile al (yalnızca `cz-*.webp` dosyalarına dokun), önekleri at, `python3 scripts/cizgi_panel_ekle.py <slug> <klasör>` (768 px WebP → `site/assets/<slug>/cizgi/`). Eklemeden önce 5'li temas sayfasıyla gözden geçir: yazı sızmış mı, sahne kancayı anlatıyor mu, mekân kültüre uygun mu.
6. **Ses (isteğe bağlı).** Kullanıcının Colab'ında `scripts/cizgi_ses_colab.py` (`CZ_PROJECT`, `CZ_SLUG`, `CZ_UNIT`); her balon tek sesli ayrı istek (Defne = Leda, Nuri = Charon). Drive klasörü `acik-ilahiyat-cizgi-ses` → Google Drive bağlayıcısıyla indir → `python3 scripts/cizgi_ses_ekle.py <slug> <klasör>`.
7. **Doğrula ve yayınla.** `python3 generator/scripts/build.py .` (Pillow gerekir), `python3 -m unittest tests.test_cizgi`, `python3 generator/scripts/content_check.py` varsa, OKF geçişi (`python3 scripts/export_okf.py`, kök `AGENTS.md`), Playwright ile `#/course/<slug>/cizgi/<ünite>` mobil ekran görüntüsü. Taslak PR → yeşilse birleştir (kullanıcı önceden onayladı; bulutta birleştirme engellenirse PR'ı adıyla soran karar kartı).

## Kontrol listesi
- [ ] Her panelin görseli var, adı sırayla `u<ü>-s<ş>-p<n>.webp`.
- [ ] Balon/soru cevapları kitapla aynı; tuzak şıklar kancada yazıyor.
- [ ] Panelde yazı yok, gerçek kişi yok; mekân ve nesneler Türk-İslam kültürüne uygun.
- [ ] Ders sayfasında "Çizgi roman" düğmesi çıkıyor; şerit soruları `study.cizgi`'ye yazılıyor; çevrimdışı pakete giriyor.
