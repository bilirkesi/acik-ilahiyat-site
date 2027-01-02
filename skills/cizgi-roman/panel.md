# Paneller (çizgi roman, adım 6-7)

`SKILL.md` adım 5'teki kitap karşılaştırması bitmeden panel üretme: sahne metni kitapla çelişirse panel de çelişir.

## Google Flow (varsayılan, kullanıcının Chrome'u)
Proje `https://flow.google.com/project/9813be43-8acd-46f2-b75a-28d8b0b3b425` (karakter sayfası hazır; görsel yükleme hak onayı ister, yapma). Ajan sohbetine şerit başına bir mesaj (tek satır):
- İlk mesaj tam stil: ligne-claire, siyah kontur, düz sıcak renk, 3:4, üst üçte boşluk, yazı yok, gerçek kişi yok, Türk-Osmanlı mekân, "same character reference sheet as the earlier u5 panels", "Name each image with its code", sonra `[u6-s1-p1] sahne …`.
- Sonrakiler kısa: "Same style, same characters, same rules (no text, no real people). Name each image with its code." + sahneler.
- Her mesaj 45-70 sn; bitince sıradakini gönder. Sahne metinleri: `python3 scripts/cizgi_flow_prompts.py <slug> <ünite>`.
- İsteğe bağlı harita: yazısız, insansız kuşbakışı yol, `u<ü>-harita`; `harita{gorsel, duraklar[{serit,x,y}]}`.

## Flow kotası bittiyse (açık model, API anahtarsız)
İlk belirti `Failed / You've reached (limit)` kartıdır: hata kartlarını sil, daha fazla deneme yapma; 4 saat sonra yeni bir otomasyon saatle (Avrupa/İstanbul) ve turu bitir. Kota açıkken alternatif yol: sahnelerin İngilizcesini `scripts/cizgi_sahne_en/<slug>-u<ü>.json`'a yaz (şerit > panel, `harita`), dalı it, kullanıcının Colab'ında (T4) `scripts/cizgi_panel_colab.py`'yi `CZ_STRIP=hepsi CZ_HARITA=1 CZ_GIT_REF=<commit> CZ_SAHNE_EN=… CZ_REFS=u3-s3-p1@455,515,768,990` ile çalıştır (FLUX.2 klein 4B, ~65 sn/panel; Türk Dili Ü6 böyle çizildi). `cz-panel.zip` İndirilenler'e iner. klein sayı tutturamaz, sahnede fazla kişi varsa Defne'yi iki kez çizer: temas sayfasında her paneli gözle kontrol et, sorunluyu sade sahneyle ve `CZ_PANELS` + başka `CZ_SEED` ile yeniden çiz. Gemini Notebook Comics sayfasında yazısız bir kare varsa 768:1029 kesit de panel olabilir (Ü6 s6-p2); şeridin `not`'u kaynağı söyler. Comics sayfalarının kendisi yazı gömülü olduğundan siteye konmaz.

## Flow erişilemezse (bulut oturumu)
Aynı istemleri yerleşik görsel aracıyla 3 sütun × 2 satır yazısız panel sayfası olarak üret, kenar boşluklarını kırpıp 768×1024 WebP'ye ölçekle ve `cizgi_panel_ekle.py` ile ekle (ünite 4 böyle yapıldı); harita ayrı bir 3:4 görseldir.

## Panelleri al
Izgara sanaldır; bir `setInterval` ile `[role=group]` kartlarının `aria-label` (= kod) ve `img.src`'sini `window._czSrc`'ye topla, `.cdk-virtual-scrollable`'ı kaydırarak hepsini yakala. Sonra arka planda (window değişkeniyle; uzun döngü CDP'yi zaman aşımına sokar) her `src`'de `=s512…` → `=s0`, fetch → canvas → `toBlob('image/webp')` → anchor `download="cz-<önek>-<kod>.webp"`. Dosyalar İndirilenler'e düşer (çakışmada Chrome " (1)" ekler, yeni önek kullan). `device_stage_files` ile al, öneki at, `python3 scripts/cizgi_panel_ekle.py <slug> <klasör>` (768 px WebP).

**Toplu indirme:** bu yol tıkalıysa (ajan tarafındaki `files:`/anchor indirme Flow'da çalışmıyor) seçili kartlardan koleksiyon zip'i indir ve indirmeyi kullanıcıya teslim et; zip'ten çıkan `kod_XXXXXXXX.jpg` dosyalarını kanonik `kod.jpg`'ye çevir (betik `u<ü>-s<ş>-p<n>` adını birebir bekler, `_XXXXXXXX` sonekli adı eşlemez). Görsel doğrulama bayat ya da yanlış bir sonuç verirse dosyayı kanonik adla kesip yeniden oku ya da yerel http sunucusu + tarayıcı ekran görüntüsü kullan.

## Temas sayfasıyla kendin gözden geçir
Yazı sızması, gerçek yüz, kilise benzeri mimari, sahnenin kancayı anlatması. Sorunluyu yeniden ürettir; prompt değiştiyse `sahne`'yi de güncelle.
