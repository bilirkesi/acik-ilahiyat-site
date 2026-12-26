---
name: cizgi-roman
description: Bir AÖF ünitesini kitaba dayalı, çıkmış sorulara bağlı, yazısız panelli, hafıza teknikli çizgi romana çevirip Açık İlahiyat sitesine ekler (senaryo, kural/tuzak/özet, Google Flow, Gemini TTS, PR).
---

# Çizgi roman (Açık İlahiyat sitesi)

Bir AÖF ünitesini hafıza yolu üzerine kurulmuş kısa çizgi roman şeritlerine çevirir ve `#/course/<slug>/cizgi/<ünite>` sayfasına ekler. Site tarafı hazırdır: yeni ünite için `data/<slug>/cizgi.json` ve paneller eklenir. Örnekler: İnkılap Ü5 (PR #82), Türk Dili Ü3 "Ses Mahallesi" (#87), Ü5 "Cümle Kalesi"; Mezhepler Ü3 "Dört Eyvanlı Medrese" (#93), Ü5 "Üç Kapılı Kervansaray" (#120), Ü10 "Üç Yollu Köprü" (#146); Osmanlıca Ü1 "Harf Çarşısı" (#95), Ü8 "Beş Çeşmeli Su Yolu" (#124; şerit 7-9 ikinci anlatıcı çifti Kerem ile Kâtip Efendi'nin tekrar hikâyesi); Atatürk Ü6 Lozan "Arşiv Konağı" (#129, ses #130).

NotebookLM Comics'in güçlü yanları (tek görsel kural, tuzakları hikâyeye çevirmek, sondaki özet) sitede `kural`, `tuzaklar`, `ozet` alanlarıyla taşınır; Comics'in zayıf yanları sitede baştan kapalıdır.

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
2. **Kitabı oku.** Kitap PDF'i kullanıcının PC'sinde (`...\assets\<slug>\aof\<DERS> - Kitap.pdf` ya da İndirilenler) ya da Gemini Notebook kaynağında (`document.body.innerText`; sayfa numarası yok, içindekilerden al). Basılı sayfa = PDF sayfası − ön sayfa (Türk Dili 12, Mezhepler 10, Osmanlıca 8).
3. **Senaryo.** Hafıza yolu kur (`hafizaEvi`: konak, kale, kervansaray, su yolu): her şerit bir durak, sıra ünite sırası. 5-7 şerit × 5 panel, şerit başına 2 çıkmış soru. Panel: `sahne` (yazısız), 1-2 `balon` (`kim`: Defne|Nuri, ≤ ~30 sözcük), `kanca` (hatırlatıcı + "SINAVDA tuzak"), `sayfa`, varsa `cikmis[{konu, sinav, sayfa}]`. Soru: 5 şık, `cevap`, `sayfa`, `cikmis`. Teknikler: kelime kökü kancası, karşıtlık, kısaltma, sayı = nesne, "boş yer" kancası (hangisi değildir), kültür nesnesi metaforu.
4. **Kural, tuzak, özet.**
   - `kural{metin, a{etiket, anlam}, b{etiket, anlam}, sayfa}`: ünitenin tek ikili kuralı, bir nesneye bağlı (a mavi, b amber).
   - `tuzaklar[{kelime, soru, cevap, serit, panel, sayfa, sinav}]`: 5-6 çıkmış final/yaz tuzağı, her biri çözen panele bağlı. Soru "… mi?" biçiminde yanlış inancı sorar; cevap "Hayır. …" ile doğrusunu ve nedenini verir.
   - `ozet{baslik, sutunlar, satirlar, a, b, sayfa}`: 6-9 satır; `a`/`b` sütunlarındaki terimler (";" ve "," ile ayrılır, ≥3 harf) balon ve kancalarda aynı renkle vurgulanır, o yüzden hücrelere kısa terim yaz.
   - Başlıklar (`baslik`, `sutunlar`, satır başlıkları, kural etiketleri, şerit başlıkları) her sözcüğün ilk harfi büyük.
   - Biçim: `data/AGENTS.md`, şema `#/$defs/cizgi`.
   - Otomatik denetim (`content_check.style_cizgi`, derlemede ve `tests/test_cizgi.py`'de çalışır): başlık harfleri; her öğede kitap sayfası ve ünite `sayfalar` aralığında (çıkmış konu başka üniteyi gösterebilir); tuzağın bağlı paneli tuzağın sayfasında; özet `a`/`b` hücrelerinde terim ≤ 5 sözcük ve "/" yok.
5. **Paneller (Google Flow, kullanıcının Chrome'u).** Proje `https://flow.google.com/project/9813be43-8acd-46f2-b75a-28d8b0b3b425` (karakter sayfası hazır; görsel yükleme hak onayı ister, yapma). Ajan sohbetine şerit başına bir mesaj (tek satır):
   - İlk mesaj tam stil: ligne-claire, siyah kontur, düz sıcak renk, 3:4, üst üçte boşluk, yazı yok, gerçek kişi yok, Türk-Osmanlı mekân, "same character reference sheet as the earlier u5 panels", "Name each image with its code", sonra `[u6-s1-p1] sahne …`.
   - Sonrakiler kısa: "Same style, same characters, same rules (no text, no real people). Name each image with its code." + sahneler.
   - Her mesaj 45-70 sn; bitince sıradakini gönder. Sahne metinleri: `python3 scripts/cizgi_flow_prompts.py <slug> <ünite>`.
   - İsteğe bağlı harita: yazısız, insansız kuşbakışı yol, `u<ü>-harita`; `harita{gorsel, duraklar[{serit,x,y}]}`.
   - **Flow kotası bittiyse (açık model, API anahtarsız):** sahnelerin İngilizcesini `scripts/cizgi_sahne_en/<slug>-u<ü>.json`'a yaz (şerit > panel, `harita`), dalı it, kullanıcının Colab'ında (T4) `scripts/cizgi_panel_colab.py`'yi `CZ_STRIP=hepsi CZ_HARITA=1 CZ_GIT_REF=<commit> CZ_SAHNE_EN=… CZ_REFS=u3-s3-p1@455,515,768,990` ile çalıştır (FLUX.2 klein 4B, ~65 sn/panel; Türk Dili Ü6 böyle çizildi). `cz-panel.zip` İndirilenler'e iner. klein sayı tutturamaz, sahnede fazla kişi varsa Defne'yi iki kez çizer: temas sayfasında her paneli gözle kontrol et, sorunluyu sade sahneyle ve `CZ_PANELS` + başka `CZ_SEED` ile yeniden çiz. Gemini Notebook Comics sayfasında yazısız bir kare varsa 768:1029 kesit de panel olabilir (Ü6 s6-p2); şeridin `not`'u kaynağı söyler. Comics sayfalarının kendisi yazı gömülü olduğundan siteye konmaz.
   - **Flow erişilemezse (bulut oturumu):** aynı istemleri yerleşik görsel aracıyla 3 sütun × 2 satır yazısız panel sayfası olarak üret, kenar boşluklarını kırpıp 768×1024 WebP'ye ölçekle ve `cizgi_panel_ekle.py` ile ekle (ünite 4 böyle yapıldı); harita ayrı bir 3:4 görseldir.
6. **Panelleri al.** Izgara sanaldır; bir `setInterval` ile `[role=group]` kartlarının `aria-label` (= kod) ve `img.src`'sini `window._czSrc`'ye topla, `.cdk-virtual-scrollable`'ı kaydırarak hepsini yakala. Sonra arka planda (window değişkeniyle; uzun döngü CDP'yi zaman aşımına sokar) her `src`'de `=s512…` → `=s0`, fetch → canvas → `toBlob('image/webp')` → anchor `download="cz-<önek>-<kod>.webp"`. Dosyalar İndirilenler'e düşer (çakışmada Chrome " (1)" ekler, yeni önek kullan). `device_stage_files` ile al, öneki at, `python3 scripts/cizgi_panel_ekle.py <slug> <klasör>` (768 px WebP). **Temas sayfasıyla kendin gözden geçir:** yazı sızması, gerçek yüz, kilise benzeri mimari, sahnenin kancayı anlatması. Sorunluyu yeniden ürettir; prompt değiştiyse `sahne`'yi de güncelle.
7. **Doğrula ve yayınla.** `python3 generator/scripts/build.py .`; `python -m unittest discover -s tests` (tek modül import hatası verebilir); Playwright (Pixel 7, `serviceWorkers:'block'`) ile sayfa, kural, tuzak, özet ekran görüntüsü. Yalnızca `data/<slug>/cizgi.json`, `site/assets/<slug>/cizgi/`, ses MP3'leri, şablon değiştiyse `generator/…` + `site/app.js` + `site/styles.css` commit edilir; diğer derleme çıktıları geri alınır. `app.js`'te düz uzun tire (—) qa.py'yi düşürür, `\u2014` yaz. `data/AGENTS.md` ders listesini güncelle; OKF geçişi (`scripts/export_okf.py`, kök `AGENTS.md`) ve DOX geçişi. Taslak PR → hazır → yeşilse birleştir (kullanıcı birleştirmeleri önceden onayladı).
8. **Ses.** Birleşmeden sonra kullanıcının Colab'ında yeni not defteri, boş hücreye (yer tutucudaki bağlantıya değil, sağ boşluğa tıkla) tek satır, Shift+Enter:
   `import os,urllib.request;os.environ.update(CZ_SLUG="<slug>",CZ_UNIT="<ünite>");exec(urllib.request.urlopen("https://raw.githubusercontent.com/bilirkesi/acik-ilahiyat-site/main/scripts/cizgi_ses_colab.py").read().decode())`
   Ücretsiz yol: AI Studio'dan alınan Gemini API anahtarı Colab'ın Gizli değişkenlerinde (anahtar simgesi) `GEMINI_API_KEY` adıyla durur ve not defteri erişimi açıktır; betik onu bulursa Gemini API ücretsiz katmanını kullanır. Anahtar yoksa Vertex AI'a döner (faturalı): satıra `CZ_PROJECT="gen-lang-client-0523771493"` ekle. Ücretsiz katmanın dakikalık sınırında (HTTP 429) betik bir dakika bekleyip devam eder; günlük sınır dolarsa ertesi gün `CZ_UNIT` ile kalan üniteden sürdür. Anahtar ön ödemeli (ücretli) bir projeye bağlıysa ücretsiz katman yoktur (HTTP 402, "prepayment credits are depleted"): kullanıcı istemeden ücretli yola geçme, anahtarsız Edge TTS (`edge-tts`) ile balon balon kaydet ve `ses.json`'a `kaynak` yaz (örnek: Osmanlıca I Ü8 şerit 7-9; Kerem = `tr-TR-AhmetNeural` +8% +22Hz, Kâtip = aynı ses -8% -16Hz).
   **API'siz yol (kullanıcı "API kullanma" derse; 2026-12-25'ten beri varsayılan):** `scripts/cizgi_ses_yerel.py` Chatterbox Multilingual'ı yerelde çalıştırır, istek hiçbir servise gitmez. Defne ve Nuri için eski bir şerit MP3'ünden tek kişinin konuştuğu 10-15 sn'lik parçayı kes (`ffmpeg -ss … -to … -ar 24000 defne.wav`; panel başları `ses.paneller`, balon arası 0,35 sn sessizlik `silencedetect` ile bulunur), sonra `python3 scripts/cizgi_ses_yerel.py <slug> <ünite> <klasör> --ref Defne=defne.wav --ref Nuri=nuri.wav --kontrol` → `cizgi_ses_ekle.py`. 4 CPU çekirdeğinde şerit başına ~5,5 dk; sesler eski Gemini seslerine benzer ama aynı değildir, kullanıcıya söyle. Kullanıcı bir kelimenin yanlış okunduğunu söylerse şeridi baştan üretme: doğru okunan yazımı `TELAFFUZ` sözlüğüne ekle (önce kısa cümleyle Chatterbox + whisper denemesi), sonra yalnız o balonu `scripts/cizgi_ses_duzelt.py <slug> <ünite> <şerit> <panel> <balon> --ref … --sart <kelime> --yaz` ile yeniden seslendirip kayda yerleştir.
   "Allow this notebook to access your Google credentials" çıkarsa karar kartıyla kullanıcıya sor (kendin basma). Balon başına tek sesli istek (Defne = Leda, Nuri = Charon), 6 şerit ≈ 10 dk. Sonda gemini-2.5-flash dökümüyle karşılaştırma yazar ("tamam" / "UYARI"). Drive klasörü `acik-ilahiyat-cizgi-ses-<slug>` → Drive bağlayıcısıyla `ses.json` + `u<ü>-s*.mp3` → `python3 scripts/cizgi_ses_ekle.py <slug> <klasör>` → PR.
9. **Video (isteğe bağlı).** `python3 scripts/cizgi_video.py <slug> [--unit N]`; klip istemleri `cizgi_flow_prompts.py … --video`. Tek paneli canlandırmak için paneli 9:16 tuvale ortala, Flow'da Video > Frames ile ilk kare olarak ver (4 sn; kredi harcar, önce kullanıcıya sor), çıktıyı 3:4'e kırp, sesini at ve `site/assets/<slug>/cizgi-video/u<ü>-s<ş>-p<n>.mp4` olarak kaydet; derleme "Canlandır" düğmesini kendisi ekler.
10. **Raporla.** Kısa özet: şerit/panel/soru sayısı, kural, tuzaklar, kendi gözden geçirmenin sonucu, PR bağlantısı; sesi teklif et.

## Kontrol listesi
- [ ] Paneller bütçede (`TestCizgiBudget`: panel ≤ 250 KB, ünite ortalaması ≤ 150 KB, ünite ≤ 6 MB); dersin çevrimdışı paketi 20/64 MB içinde (`tests/test_offline_packs.py`). Aşarsa WebP kalite 75 ile yeniden kaydet.
- [ ] Her panel var (`u<ü>-s<ş>-p<n>.webp`), yazısız, gerçek kişi yok, mekân kültüre uygun.
- [ ] Balon, kanca, soru, tuzak, özet kitapla aynı ve sayfalı; kitap hatası aktarılmadı.
- [ ] Kural iki yanı nesneye bağlı; renkler panelle çakışmıyor.
- [ ] Tuzaklar çıkmış sorulardan ve çözen panele bağlı; özet hücreleri kısa terim.
- [ ] Başlıklarda ilk harfler büyük; yazım denetlendi.
- [ ] Ders sayfasında "Çizgi roman" düğmesi çıkıyor; şerit soruları ve açılan tuzaklar `study.cizgi`'ye yazılıyor; çevrimdışı pakete giriyor.
- [ ] Testler geçti, telefonda kontrol edildi; ses eklendiyse döküm "tamam".
