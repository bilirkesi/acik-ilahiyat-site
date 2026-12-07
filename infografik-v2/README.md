# Farklı versiyon infografikler (baoyu-infographic denemesi)

Kaynak düzen/stil tanımları: https://github.com/JimLiu/baoyu-skills `skills/baoyu-infographic` (MIT).
İçerik `data/<slug>/unit_infographics.json` ünite özetinden (Kitap) alınır; görsel Google Flow'da
(Nano Banana) çizilir. Promptlar `<slug>-u<N>/prompts/` altında. Siteye eklenen sürümün adı
"Hap Bilgi": `data/<slug>/hap_bilgi.json` içinde `units: [{unit, chapter, title, file, note}]` olarak
durur ve `site/assets/<slug>/<file>` (JPG; build WebP kopyalarını üretir) dosyasını gösterir. Ünitenin
kitap özeti infografiği varsa "Kitap özeti | Hap Bilgi" sekmeleri, yoksa Hap Bilgi tek başına görünür.
Hap Bilgi, o ünitenin çizgi romanındaki hafıza yolunun (mekân sırası = kitap sırası) haritasıdır.

Notlar: Flow ajanı istemi İngilizceye çevirebiliyor ve etiketleri yeniden yazabiliyor; her
görseldeki yazıyı kitapla karşılaştırmadan ekleme. Gerçek kişi çizilmez.
