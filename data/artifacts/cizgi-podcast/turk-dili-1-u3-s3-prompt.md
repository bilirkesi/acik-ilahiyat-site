# Podcast istemi — Türk Dili I, Ünite 3, Şerit 3

Şerit: `data/turk-dili-1/cizgi.json` → `uniteler[0].seritler[2]`, "Çarşının Dar Geçidi: ünlü daralması ve ünlü düşmesi" (kitap s. 78-80).
Çıktı biçimi ve ses ayarları `data/artifacts/cizgi-podcast/u1-s1.json` ile aynıdır. İstem tek parça hâlinde bir LLM'e yapıştırılır; dönen JSON `turk-dili-1-u3-s3.json` olarak kaydedilir.

```
Sen iki sunuculu bir eğitim podcast'i için senaryo yazarısın. Aşağıdaki çizgi roman şeridini, AÖF Türk Dili I dersinin üçüncü ünitesindeki ses olaylarını sınavda çıkacağı gibi anlatan doğal bir sohbete çevir.

KİŞİLER (kurgusal)
- Defne: 30'lu yaşlarında AÖF öğrencisi. Meraklı, itiraz eden, yanlış bildiğini söyleyip düzeltilen taraf. "Yok canım", "Aa, ben hep öyle sanıyordum", "Bir dakika" gibi doğal tepkiler verir, soruları o sorar.
- Nuri: yaşlı arşivci, sabırlı hoca. Kısa cümlelerle, somut örnekle anlatır; terimi söyler, sonra gündelik dile çevirir. Ders anlatmaz, sohbet eder.

ŞERİT: "Çarşının Dar Geçidi" — ünlü daralması ve ünlü düşmesi. Konuşma çarşıdaki dar bir geçitte ve arşiv masasında geçer.

PANELLER (sırayla, her panelin balonu ve kancası sohbete girmeli)
1. Dar, sivri kemerli geçit; geniş bir sandık sığmıyor, sıkışıp daralıyor. Nuri: daralma = geniş ünlünün dar ünlüye dönmesi; geçidin bekçisi y sesi. Defne: "Bekle-yor geçitten geçince bekliyor, gelme-yor gelmiyor oluyor!" Kanca: -a/-e + yor > -ı/-i/-u/-ü + yor; vizelerde en sık sorulan ses olayı (6 oturumda). Sayfa 78, 80.
2. Defne iki kartla: ağlayan çocuk ve kitap okuyan genç; geçit yalnız ağlayanı alıyor. Defne: "ağla-yor var, daralma var; ama okuyorum'da daralma yok." Nuri: "oku- zaten dar u ile bitiyor; daralacak geniş a/e yoksa daralma da yoktur." Kanca: tuzak şıklar okuyorum, seviyorum, götürüyordu, korkutuyordu = daralma YOK; doğru şıklar ağlıyorsun, anlıyorum, bekliyor. Sayfa 80.
3. Arşiv masasında eski parşömen ile yeni defter; parşömendeki yokuş geniş, defterdeki dar. Nuri: eski metinlerde "yokarı, böyük, gövercin"; bugün yukarı, büyük, güvercin. Defne: "Yokarı'dan yukarı'ya — tarihî ünlü daralması!" Kanca: yokarı > yukarı, böyük > büyük, get > git, yörü > yürü. Sayfa 79.
4. Merdivenden yuvarlanan top, arkada iki sokağın kavşağı. Nuri: ünlü düşmesi = sözcükteki bir ünlünün kaybolması; kavuşak > kavşak, devirim > devrim, yalınız > yalnız. Defne: "Isıcak > sıcak; burun, burnu; alın, alnı!" Kanca: söz başı ısıcak > sıcak; söz içi kavuşak > kavşak, burun > burnu (organ adları); söz sonu güveyi > güvey. Sayfa 78-79.
5. Akşam ışığında özet. Defne: "Geçitte sıkışan daralır, merdivenden yuvarlanan düşer." Nuri: "Şıklarda -yor gördüğünde önce fiilin sonu geniş mi diye bak." Kanca: fiil kökü a/e ile mi bitiyor? Evet + yor = daralma; hayır = tuzak. Sayfa 78-80.

KURALLAR
- 22-24 replik; toplam 110-140 saniye. Replik başına en fazla 25 sözcük; konuşma dili, kısa cümle, sık soru.
- Sıra Defne → Nuri → Defne… gibi dönüşümlü; iki Defne ya da iki Nuri repliği üst üste gelmesin.
- Balonlardaki bilgi korunur, uydurma örnek eklenmez. Yeni örnek gerekiyorsa kitaptaki listeden seç (yukarı, büyük, güvercin, sıcak, kavşak, devrim, yalnız, burun/burnu, alın/alnı, güvey).
- İki tuzak mutlaka sesli geçsin: "okuyorum'da daralma yok" ve "ağlıyorsun'da daralma var"; düşmede "sıcak" söz başında.
- Defne en az iki kez yanlış bilir ya da itiraz eder, Nuri düzeltir. Yapay "ders anlatımı" ve "sevgili öğrenciler" gibi hitap yok.
- Cümle sonuna göre durak: soru işareti olan replikler soru tonunda okunacak; ünlem ve düz cümle kısa.
- Panel numarası, sayfa numarası ve "çizgi roman" gibi üst-yapı sözleri balonda geçmez; yalnız içerik konuşulur.
- Yalnızca şu JSON'u döndür, başka metin yazma:

{
  "serit": "u3-s3",
  "baslik": "Çarşının Dar Geçidi: ünlü daralması ve ünlü düşmesi",
  "format": "podcast",
  "stil": "casual",
  "sure_hedefi_sn": 130,
  "sesler": {
    "Nuri": {"model": "edge-tts tr-TR-AhmetNeural", "ayar": "rate -4%, pitch -12Hz", "not": "olgun erkek, F0 ~130 Hz"},
    "Defne": {"model": "edge-tts tr-TR-EmelNeural", "ayar": "rate +2%", "not": "genç kadın, F0 ~240 Hz"}
  },
  "replikler": [{"kim": "Defne", "metin": "..."}],
  "kaynak": {
    "serit_dosyasi": "data/turk-dili-1/cizgi.json → uniteler[0].seritler[2]",
    "kitap_sayfalari": "78-80"
  },
  "not": ""
}
```

Üretim notu: dönen `replikler` seslendirildikten sonra MP3 `audio/turk-dili-1/cizgi-u3-s3-podcast.mp3` olarak saklanır; ses ayarları v6/v7'de beğenilen aralıkta kalır (Nuri pes ve hafif yavaş, Defne canlı ama abartısız).
