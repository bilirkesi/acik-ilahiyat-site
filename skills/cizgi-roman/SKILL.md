---
name: cizgi-roman
description: Bir AÖF ünitesini kitaba dayalı, çıkmış sorulara bağlı, yazısız panelli, hafıza teknikli çizgi romana çevirip Açık İlahiyat sitesine ekler (senaryo, kural/tuzak/özet, kitapla karşılaştırma kapısı, Google Flow ya da FLUX.2 klein, API'siz yerel ses, PR).
---

# Çizgi roman (Açık İlahiyat sitesi)

Bir AÖF ünitesini hafıza yolu üzerine kurulmuş kısa çizgi roman şeritlerine çevirir ve `#/course/<slug>/cizgi/<ünite>` sayfasına ekler. Site tarafı hazırdır: yeni ünite için `data/<slug>/cizgi.json` ve paneller eklenir. Örnekler: İnkılap Ü5 (PR #82), Türk Dili Ü3 "Ses Mahallesi" (#87), Ü5 "Cümle Kalesi"; Mezhepler Ü3 "Dört Eyvanlı Medrese" (#93), Ü5 "Üç Kapılı Kervansaray" (#120), Ü8 "Dört Kapılı Tekke" (doğrudan main'e, 87bc4e5; ses #167), Ü9 "Bekleyiş Hanı" (#174, ses #177), Ü10 "Üç Yollu Köprü" (#146); Osmanlıca Ü1 "Harf Çarşısı" (#95), Ü6 "Üç Taşlı Han" (#169, ses #170), Ü7 "Yedi Kapılı Han" (5 şerit/25 panel; yerel Chatterbox ses, Ü3 referanslarıyla), Ü8 "Beş Çeşmeli Su Yolu" (#124; şerit 7-9 ikinci anlatıcı çifti Kerem ile Kâtip Efendi'nin tekrar hikâyesi); Atatürk Ü6 Lozan "Arşiv Konağı" (#129, ses #130). Yeni turlar: Mezhepler Ü7 "Sırlı Konak" (#173, ses #175), Türk Dili Ü6 "Söz Hanı" (#182; panel düzeltmeleri #183, #185; ses #189), Atatürk Ü7 "Taş Konak" (7 şerit/35 panel; Flow'da düz zeminli karakter sayfasıyla çizildi).

Bu dosya akışı ve kuralları taşır; uzun teknik yollar yanındaki dosyalarda, yalnız o adıma gelince okunur: [panel.md](panel.md) (Flow, açık model, panelleri alma ve gözden geçirme), [ses.md](ses.md) (API'siz yerel ses, gürültü kapısı, Colab/Gemini yolu), [video.md](video.md). Komutlar Windows'ta `py -3`, bulut/Linux oturumunda `python3` ile çalışır (aynı betik).

NotebookLM Comics'in güçlü yanları (tek görsel kural, tuzakları hikâyeye çevirmek, sondaki özet) sitede `kural`, `tuzaklar`, `ozet` alanlarıyla taşınır; Comics'in zayıf yanları sitede baştan kapalıdır. Kullanıcının claude.ai'deki `notebook-comics` skill'i bu yüzden yalnız kitapla denetim ve yazısız kare kaynağıdır; ürettiği yazılı sayfalar siteye girmez.

| Görülen sorun | Önlem |
|---|---|
| Resme gömülü yazı düzeltilemez | Panel yazısız; balon, kanca, soru HTML (aranır, sesli okunur, düzeltilir) |
| Kaynaksız ya da yanlış bilgi | Her balon, kanca, soru, tuzak ve özet satırı kitap `sayfa`'sı taşır; çıkmış soru anahtarı kitapla çelişiyorsa kullanılmaz |
| Kitapta hata (ör. Atatürk "Bozcaada (Taşoz)") | Kitap hatası aynen aktarılmaz; doğrusu yazılır, kullanıcıya söylenir |
| Gerçek kişi, kutsal şahıs çizimi | Anlatıcılar kurgusal Defne ve Nuri Hoca; kalabalık yüzsüz ya da arkadan |
| Kültüre aykırı mekân | Nesne listesi promptta; temas sayfasında kilise benzeri tonoz, çan, haç aranır |
| Tek renk kuralı panelde tutarsız | Kural nesneye bağlanır (mühür/kum saati, taş/şerit, kapı); renkler HTML'de, panel nesnesi ile çakışmaz (Mezhepler'de İsmâilî perdesi yeşil olduğu için yeşil/mor değil mavi/amber) |
| Özet düz tablo, ezber zor | Özet numaralı durak kartları + iki renkli şerit + "Kendini Sına" (bulanıklaştır, dokununca aç) |
| Başlık yazımı karışık | Başlıklarda her sözcüğün ilk harfi büyük; "ve, ile, ya da, ki, mı/mi, b." küçük |

## Kırmızı çizgiler
- Gerçek tarihî kişi (Atatürk dahil) yapay zekâyla çizilmez; yalnızca adı balonda geçer. Peygamberler, sahabe, ehl-i beyt, mezhep imamları hiçbir biçimde (yüzsüz, siluet, ışık dahil) çizilmez. Kutsal metin panele konmaz.
- Panelde hiçbir yazı, harf, rakam, sembollü bayrak olmaz ("1 yerine çiçek" gibi rakam anan sahne bile yazma). Kavramı nesneyle anlat (dar geçit = daralma, kırık mühür = Mondros'un sonu).
- **Türk-İslam kültürü:** cumbalı ahşap konak, arnavut kaldırımı, Osmanlı çeşmesi ve lülesi, çarşı ve han kemeri, medrese avlusu, cami kubbesi ve minaresi, bakır ibrik, tespih, Ramazan davulu, simit fırını. Kilise, haç, çan kulesi, Avrupa dükkân cephesi, tiyatro maskesi yok.
- Arapça/Osmanlıca harf yalnızca HTML balonda; panelde asla.
- Kaynak sırası `university.json` `grounding`: Kitap > AÖF özet/infografik > çıkmış > altyazı.

## Adımlar
1. **Konu seç.** Önce `python3 scripts/content_coverage.py --cizgi-sira` (çizgi romanı olmayan üniteler, dersin final sorularındaki paya göre; `hepsi` tüm arşiv). Sonra `data/<slug>/past_exams.json` (`encoding="utf-8-sig"`) ve `#/sikcikan`'dan en çok sorulan konuları say (final için `exam` final+yaz; vize kapsamı `courses.json` `vize_chapters`, yoksa ilk yarı). `unite` = AÖF kitap ünitesi (site bölümü değil). Kullanıcının terimi kitapta yoksa en yakın kitap terimini seç ve söyle.
2. **Kitabı oku.** Kitap PDF'i kullanıcının PC'sinde (`...\assets\<slug>\aof\<DERS> - Kitap.pdf` ya da İndirilenler) ya da Gemini Notebook kaynağında (`document.body.innerText`; sayfa numarası yok, içindekilerden al). Basılı sayfa = PDF sayfası − `courses.json` `kitap_on_sayfa` (Türk Dili 12, Mezhepler 10, Osmanlıca 8, Atatürk 10). Yeni bir derste değer yoksa kitabın sayfa altındaki basılı numaralardan ölç, `courses.json`'a yaz ve `tests/test_cizgi.py` `TestCizgiCompleteness.ON_SAYFA_YOK`'tan sil.
3. **Senaryo.** Hafıza yolu kur (`hafizaEvi`: konak, kale, kervansaray, su yolu): her şerit bir durak, sıra ünite sırası. 5-7 şerit × 5 panel, şerit başına 2 çıkmış soru. Panel: `sahne` (yazısız), 1-2 `balon` (`kim`: Defne|Nuri, ≤ ~30 sözcük), `kanca` (hatırlatıcı + "SINAVDA tuzak"), `sayfa`, varsa `cikmis[{konu, sinav, sayfa}]`. Soru: 5 şık, `cevap`, `sayfa`, `cikmis`. Teknikler: kelime kökü kancası, karşıtlık, kısaltma, sayı = nesne, "boş yer" kancası (hangisi değildir), kültür nesnesi metaforu.
4. **Kural, tuzak, özet.**
   - `kural{metin, a{etiket, anlam}, b{etiket, anlam}, sayfa}`: ünitenin tek ikili kuralı, bir nesneye bağlı (a mavi, b amber).
   - `tuzaklar[{kelime, soru, cevap, serit, panel, sayfa, sinav}]`: 5-6 çıkmış final/yaz tuzağı, her biri çözen panele bağlı. Soru "… mi?" biçiminde yanlış inancı sorar; cevap "Hayır. …" ile doğrusunu ve nedenini verir.
   - `ozet{baslik, sutunlar, satirlar, a, b, sayfa}` (zorunlu: `TestCizgiCompleteness` her ünitede kural, ≥ 5 tuzak ve özet ister; bilinen eksik `EKSIK_OZET`'te, tamamlanınca oradan sil): 6-9 satır; `a`/`b` sütunlarındaki terimler (";" ve "," ile ayrılır, ≥3 harf) balon ve kancalarda aynı renkle vurgulanır, o yüzden hücrelere kısa terim yaz.
   - Başlıklar (`baslik`, `sutunlar`, satır başlıkları, kural etiketleri, şerit başlıkları) her sözcüğün ilk harfi büyük.
   - Biçim: `data/AGENTS.md`, şema `#/$defs/cizgi`.
   - Otomatik denetim (`content_check.style_cizgi`, derlemede ve `tests/test_cizgi.py`'de çalışır): başlık harfleri; her öğede kitap sayfası ve ünite `sayfalar` aralığında (çıkmış konu başka üniteyi gösterebilir); tuzağın bağlı paneli tuzağın sayfasında; özet `a`/`b` hücrelerinde terim ≤ 5 sözcük ve "/" yok. Aynı kapı (`content_check.garbled_text`) her dize alanında bozuk Türkçe karakteri durdurur: harfler arasında "?" (`A?a??dakilerden`: Windows konsolu UTF-8'i kaybetti) ya da `Ã§`, `Ä±`, `ÅŸ` (iki kez çözülmüş UTF-8). JSON'u yazar yazmaz `py -3 generator/scripts/content_check.py .` çalıştır; betikleri `PYTHONUTF8=1` ile ya da `py -3 -X utf8` ile koş, dosyaları `encoding="utf-8"` ile yaz.
5. **Kitapla karşılaştır (kapı).** Panel üretmeden önce senaryonun her panelini (`sahne`, `balon`, `kanca`), her soruyu, tuzağı, kural ve özet satırını gösterdiği kitap sayfasıyla yan yana oku. Ara: sıra (kitapta ikinci olan senaryoda ikinci mi), eksik tür ya da alt başlık, terimin kitaptaki yazımı (ör. "mastar" değil "masdar"), bir nesneye başka ünitede verilmiş anlamın tekrar kullanılması (Osmanlıca'da püskül Ü6'da müenneslik işareti) ve ünitenin en çok sorulan konusunun kendi paneli var mı. Osmanlıca Ü7'de bu karşılaştırma üç çelişki buldu (kapı sırası ters, lefîfin makrûn türü eksik, "mastar") ve en çok sorulan mec'ûl masdar panelsizdi. Bulduklarını kullanıcıya madde madde yaz, senaryoyu ve `cizgi_flow_prompts.py` sahnelerini düzelt; kapı temiz değilse adım 6'ya geçme.
6. **Paneller.** [panel.md](panel.md): Google Flow (kullanıcının Chrome'u), kota bittiyse Colab'da FLUX.2 klein, Flow erişilemezse yerleşik görsel aracı; isteğe bağlı harita.
7. **Panelleri al ve gözden geçir.** [panel.md](panel.md): Flow ızgarasından indirme, toplu zip, `cizgi_panel_ekle.py`, temas sayfasıyla yazı sızması, gerçek yüz, kilise benzeri mimari ve kancayı anlatıp anlatmadığı.
8. **Doğrula ve yayınla.** `python3 generator/scripts/build.py .`; `python -m unittest discover -s tests` (tek modül import hatası verebilir); **push/PR öncesi dokunduğun yüzeye ait testleri de koş** (ör. vitrin/şablon değiştiyse `tests/test_site_copy.py` içindeki ilgili sınıf). Playwright (Pixel 7, `serviceWorkers:'block'`) ile sayfa, kural, tuzak, özet ekran görüntüsü. Yalnızca `data/<slug>/cizgi.json`, `site/assets/<slug>/cizgi/`, ses MP3'leri, şablon değiştiyse `generator/…` + `site/app.js` + `site/styles.css` commit edilir; diğer derleme çıktıları geri alınır. `app.js`'te düz uzun tire (—) qa.py'yi düşürür, `\u2014` yaz. `data/AGENTS.md` ders listesini güncelle; OKF geçişi (`scripts/export_okf.py`, kök `AGENTS.md`) ve DOX geçişi. Osmanlıca vitrine görsel/link eklersen `TestOsmanlicaVitrin` sözleşmesine uy: vitrin `href`'leri `#/` rotası ya da sitenin kendi `assets/osmanlica-1/...` dosyası olmalı; dış URL ve sayfa içi `#id` çapa kabul edilmez. Taslak PR → hazır → yeşilse birleştir (kullanıcı birleştirmeleri önceden onayladı).
9. **Ses.** [ses.md](ses.md): birleşmeden sonra varsayılan API'siz yerel Chatterbox yolu (`cizgi_ses_yerel.py --kontrol`; gürültü kapısı UYARI verirse yayınlama), yanlış okunan kelime için `cizgi_ses_duzelt.py`; Colab/Gemini TTS yolu yedekte.
10. **Video (isteğe bağlı).** [video.md](video.md).
11. **Raporla.** Kısa özet: şerit/panel/soru sayısı, kural, tuzaklar, adım 5'te kitapla bulunan çelişkiler, kendi gözden geçirmenin sonucu, PR bağlantısı; sesi teklif et.

## Kontrol listesi
- [ ] Paneller bütçede (`TestCizgiBudget`: panel ≤ 250 KB, ünite ortalaması ≤ 150 KB, ünite ≤ 6 MB); dersin çevrimdışı paketi 32/88 MB içinde (`tests/test_offline_packs.py`). Aşarsa WebP kalite 75 ile yeniden kaydet.
- [ ] Her panel var (`u<ü>-s<ş>-p<n>.webp`), yazısız, gerçek kişi yok, mekân kültüre uygun.
- [ ] Balon, kanca, soru, tuzak, özet kitapla aynı ve sayfalı; kitap hatası aktarılmadı.
- [ ] Kural iki yanı nesneye bağlı; renkler panelle çakışmıyor.
- [ ] Tuzaklar çıkmış sorulardan ve çözen panele bağlı; özet hücreleri kısa terim.
- [ ] Başlıklarda ilk harfler büyük; yazım denetlendi.
- [ ] Ders sayfasında "Çizgi roman" düğmesi çıkıyor; şerit soruları ve açılan tuzaklar `study.cizgi`'ye yazılıyor; çevrimdışı pakete giriyor.
- [ ] Adım 5 kitap karşılaştırması yapıldı, bulunan çelişkiler kullanıcıya yazıldı ve düzeltildi.
- [ ] Ünitede kural, ≥ 5 tuzak ve özet var (`TestCizgiCompleteness`); içerik kapısında bozuk karakter yok.
- [ ] Testler geçti, telefonda kontrol edildi; ses eklendiyse `--kontrol` her şeritte "tamam" (metin ve gürültü).
