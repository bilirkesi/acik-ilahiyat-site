# Farklı versiyon infografikler (baoyu-infographic denemesi)

Kaynak düzen/stil tanımları: https://github.com/JimLiu/baoyu-skills `skills/baoyu-infographic` (MIT).
İçerik `data/<slug>/unit_infographics.json` ünite özetinden (Kitap) alınır; görsel Google Flow'da
(Nano Banana) çizilir. Promptlar `<slug>-u<N>/prompts/` altında. Siteye eklenen sürüm
`unit_infographics.json` içinde `alternatives: [{file, label, note}]` olarak durur ve
`site/assets/<slug>/<file>` (JPG; build WebP kopyalarını üretir) dosyasını gösterir.

Notlar: Flow ajanı istemi İngilizceye çevirebiliyor ve etiketleri yeniden yazabiliyor; her
görseldeki yazıyı kitapla karşılaştırmadan ekleme. Gerçek kişi çizilmez.
