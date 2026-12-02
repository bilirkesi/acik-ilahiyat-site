# Açık İlahiyat Üniversitesi: NotebookLM site brief'i

Bu dosya, depodaki statik site generator'ünün NotebookLM sohbetinde yeniden üretilebilir
bir isteme çevrilmiş halidir. İki parçadan oluşur: (1) deftere **kaynak** olarak eklenecek
veri özeti, (2) sohbete yazılacak **"make me a site"** istemi. Veri değişince
`py -3 scripts/build_notebooklm_prompt.py` ile yeniden üretilir.

## 1. Kaynak: deftere eklenecek veri özeti

Proje: **Açık İlahiyat Üniversitesi** (AÖF İlahiyat ön lisans ücretsiz dersler). AÖF İlahiyat ön lisans öğrencileri için
ücretsiz çalışma sitesi. Dört ders, sınav takvimi, notlandırma ve örnek sorular aşağıda.

### Dersler

| Ders | Kod | Hoca / kurum | Bölüm | Çıkmış oturum | Çıkmış soru | Soru-cevap | Final quiz | Ünite quiz |
|---|---|---|---|---|---|---|---|---|
| İslam Mezhepleri Tarihi | İLH207U - İslam Mezhepleri Tarihi | Doç. Dr. Kadir Gömbeyaz · İstanbul Üniversitesi (e-Medrese yayını) | 6 | 7 | 140 | 60 | 15 | 12 |
| Türk Dili | TÜR201U - Türk Dili I | Anadolu Üniversitesi Açıköğretim Fakültesi | 8 | 7 | 430 | 80 | 15 | 13 |
| Atatürk İlkeleri ve İnkılap Tarihi | TAR201U - Atatürk İlkeleri ve İnkılap Tarihi I | Anadolu Üniversitesi Açıköğretim Fakültesi | 8 | 7 | 398 | 80 | 12 | 12 |
| Osmanlı Türkçesi I | TAR111U - Osmanlı Türkçesi I | Prof. Dr. Nihat Öztoprak, Doç. Dr. Recep Ahıshalı · Anadolu Üniversitesi Açıköğretim Fakültesi | 8 | 7 | 140 | 80 | 25 | 12 |

### Sınav takvimi ve notlandırma

- **Güz ara sınavı (vize)** (`2026-guz-vize`): 2026-12-05 – 2026-12-06 · kapsam: vize
- **Güz dönem sonu sınavı (final)** (`2026-guz-final`): 2027-01-16 – 2027-01-17 · kapsam: final
- **Yaz okulu sınavı** (`2027-yaz`): 2027-08-21 · kapsam: final

- Başarı notu = vize × %30 + final × %70; geçme alt sınırı 35.
- Her sınav 20 soru; AÖF puanı net üzerinden: **4 yanlış 1 doğruyu götürür**, boşlar puan kaybettirmez.
- Kaynak: 2025-26 dönemi için basında aktarılan AÖF kurallarıdır (geçme sınırını Senato belirler).

### İslam Mezhepleri Tarihi: bölümler

1. Din, Mezhep İlişkisi ve Mezhepleşme Süreci
2. Hak Mezhep Söylemi ve Mezhepleşmenin Sebepleri
3. İlk Siyasi-İtikadi Mezhepleşme: Hariciler
4. Kebire Tartışması ve Temel Kelami Meseleler Etrafında Oluşan Mezhepler
5. İslam Toplumunun Temel Ayrılığı: Şia ve İmamet
6. Günümüze Ulaşan Kollarıyla Şia: Zeydiyye ve İsmailiyye

#### İslam Mezhepleri Tarihi: örnek sorular

- (Ünite None) Dinî anlayışlardaki farklılaşmaların zamanla kurumsallaşmasıyla ortaya çıkan mezheplerin yapısı göz önüne alındığında, aşağıdakilerden hangisi mezhepler hakkında doğru bir değerlendirmedir?
  - A) Mezhepler, ilahî vahyin kendisiyle birebir özdeş kabul edilmelidir.
  - B) Bir mezhebin teşekkülü yalnızca tek bir tarihî olaya veya şahsa indirgenebilir.
  - C) Mezhepler, oluştukları coğrafi, kültürel ve siyasi vasatın izlerini bünyelerinde barındıran beşerî yapılardır.  ← doğru
  - D) Din anlayışındaki farklılaşmalar zorunlu olarak mensuplarının dinden çıkmasıyla sonuçlanır.
- (Ünite None) İslam Mezhepleri Tarihi araştırmalarında betimleyici (tasviri) yöntem esastır. Buna göre aşağıdakilerden hangisi bu disiplinin temel amaçları arasında yer almaz?
  - A) Mezheplerin tarihî süreç içerisinde İslam medeniyetine sağladığı katkıları ortaya koymak
  - B) İncelenen dinî grupların hangilerinin 'hak', hangilerinin 'batıl' olduğunu hükme bağlamak  ← doğru
  - C) Müslüman toplumların sosyal ve psikolojik dinamiklerine dair verilere ulaşmak
  - D) Dinî grupların zaman içerisinde tarihte bıraktıkları izleri tarafsızca görünür kılmak
- (Ünite None) Sözlük anlamı itibarıyla 'daha önce benzeri olmayıp sonradan ortaya konulan şey' anlamına gelen, dinî bir terim olarak ise dinin aslından olmayan inanç veya uygulamaların dine eklenmesini ifade eden kavram aşağıdakilerden hangisidir?
  - A) Tefrika
  - B) Bid’at  ← doğru
  - C) Makâlât
  - D) İttifak

### Türk Dili: bölümler

1. Dil, Kültür ve Dünya Dilleri
2. Türk Dilinin Tarihsel Gelişimi ve Kullanılan Alfabeler
3. Türk Dilinin Ses Yapısı ve Ses Özellikleri
4. Biçim Bilgisi, Ekler ve Sözcük Türleri
5. Cümle Bilgisi, Sözcük Öbekleri ve Cümle Türleri
6. Türkçenin Söz Varlığı, Deyimler ve Atasözleri
7. Diller Arası Etkileşim ve Türkçenin Yaygınlığı
8. Güncel Dil Sorunları ve Türkçenin Kullanımı

#### Türk Dili: örnek sorular

- (Ünite None) Dilin doğuşunu, ilk insanların acı, korku, sevinç gibi içsel durumlarını dışa vururken çıkardıkları seslere ve duygularını ifade etmelerine bağlayan kuram aşağıdakilerden hangisidir?
  - A) Ünlem kuramı  ← doğru
  - B) Yansıma kuramı
  - C) Ding-dong kuramı
  - D) Güneş dil kuramı
- (Ünite None) Doğadaki seslerin, hayvan çığlıklarının ve çevredeki nesnelerin çıkardığı seslerin insanlar tarafından taklit edilmesi esasına dayanan dilin doğuşu kuramı aşağıdakilerden hangisidir?
  - A) Yansıma kuramı  ← doğru
  - B) Ünlem kuramı
  - C) Etkileşim kuramı
  - D) Tek köken kuramı
- (Ünite None) "Tarihteki hiçbir dil günümüz modern dillerinden dil bilgisi yapıları bakımından geri değildir ve insan topluluklarının kullandığı tüm diller toplumun gereksinimlerine cevap verecek yeterliktedir." Bu durum bilimsel bakımdan dilin hangi özelliğini ifade eder?
  - A) İlkel dil, gelişmiş dil ayrımı yoktur.  ← doğru
  - B) Dilin üretim yetisi sınırsızdır.
  - C) Dilde nedensizlik ilkesi esastır.
  - D) Dil, öncelikle yazılı bir anlatım aracıdır.

### Atatürk İlkeleri ve İnkılap Tarihi: bölümler

1. Türk İnkılabını Hazırlayan Sebepler ve Doğu Sorunu
2. İkinci Meşrutiyet Dönemi, 31 Mart Vakası ve Yıkıcı Savaşlar
3. Mondros Mütarekesi, İlk İşgaller ve Millî Mücadelenin Doğuşu
4. Yeni Türk Devleti'nin Kuruluşu, TBMM ve Millî Mücadelenin Temelleri
5. Türk İstiklal Harbi, Düzenli Ordunun Kurulması ve Cepheler
6. Lozan Barış Konferansı ve Türkiye Cumhuriyeti'nin Kuruluş Belgesi
7. Atatürk Dönemi İç Politika ve Siyasi Hayattaki Gelişmeler
8. Atatürk Dönemi Türk Dış Politikası (1923-1938)

#### Atatürk İlkeleri ve İnkılap Tarihi: örnek sorular

- (Ünite None) XVII. yüzyıl Osmanlı ıslahatçı düşünürlerinden Kâtip Çelebi'nin, devlet mekanizmasındaki bozulmaları ve yönetimdeki aksaklıkları eleştirerek çözüm yolları sunduğu ünlü eseri aşağıdakilerden hangisidir?
  - A) Düstûrü'l-Amel li Islahı'l-Halel  ← doğru
  - B) Asafnâme
  - C) Keşfü'z-Zünûn
  - D) Cihannüma
- (Ünite None) Osmanlı Devleti'nde III. Selim döneminde gerçekleştirilen Nizam-ı Cedit ıslahatları kapsamında yer almayan gelişme aşağıdakilerden hangisidir?
  - A) Evkaf Vekâletinin kurulması  ← doğru
  - B) Mühendishane-i Berr-i Hümayun matbaasının açılması
  - C) Mühendishane-i Bahri-i Hümayunun yeniden düzenlenmesi
  - D) Humbaracı ve topçu ocaklarının ıslah edilmesi
- (Ünite None) Osmanlı Devleti'nde idari ve hukuki yapıyı yeniden şekillendiren, 23 Aralık 1876 tarihinde ilan edilerek Türk tarihinin ilk anayasası olma özelliğini taşıyan belge aşağıdakilerden hangisidir?
  - A) Kanun-i Esasi  ← doğru
  - B) Tanzimat Fermanı
  - C) Sened-i İttifak
  - D) Islahat Fermanı

### Osmanlı Türkçesi I: bölümler

1. Osmanlı Türkçesi Alfabesi
2. Türkçe Ünlü ve Ünsüzlerin Yazılışı
3. Türkçe Kelimelerin Yapısı, Türkçe Kiplerin ve Edatların Yazılışı
4. Türkçe Ek, Zamir, Zarf ve Sayıların Yazılışı
5. Arapça ve Farsça Kelimelerde Ünlüler ve Yazılışları
6. Arapça Kelimelerin Yapısı
7. Aksâm-ı Seb'a, Mücerred Masdarlar, İsm-i Fâil ve İsm-i Mef'ûl
8. Mezîdünfih Masdarlar (I)

#### Osmanlı Türkçesi I: örnek sorular

- (Ünite None) Batı Türkçesinin 13. yüzyıldan İstanbul'un fethine (15. yüzyıl ortası) kadar süren ilk dönemine ne ad verilir?
  - A) Eski Anadolu Türkçesi  ← doğru
  - B) Klâsik Osmanlı Türkçesi
  - C) Yeni Osmanlı Türkçesi
  - D) Çağatay Türkçesi
- (Ünite None) Osmanlı Türkçesi alfabesi 28 harfli Arap alfabesine dayanmakla birlikte Türklerin ve İranlıların katkılarıyla genişletilmiştir. Aşağıdakilerden hangisi bu ilave edilen harflerden biridir?
  - A) pe (پ)  ← doğru
  - B) te (ت)
  - C) re (ر)
  - D) fe (ف)
- (Ünite None) Harfin üstüne konulan ve ilgili harfi /o/, /ö/, /u/ veya /ü/ sesleriyle okutmaya yarayan hareke aşağıdakilerden hangisidir?
  - A) Ötre (damme)  ← doğru
  - B) Üstün (fetha)
  - C) Esre (kesre)
  - D) Cezm (sükûn)

### Osmanlıca sözlük örneği (kelime kartı)

- آت → Bu at çok güzeldir. · Bu at çok güzel.
- آتقی → Soğukta atkı tak. · Soğukta atkı tak.
- آز → Su az kaldı. · Su az kaldı.
- آش → Anam aş pişirdi. · Annem yemek pişirdi.
- آغاچلر → Ağaçlar çiçek açtı. · Ağaçlar çiçek açtı.

## 2. Sohbete yapıştırılacak istem

```text
make me a site

Açık İlahiyat Üniversitesi için, yukarıdaki kaynaklardaki dört AÖF İlahiyat dersinden
beslenen, tek sayfa uygulama gibi çalışan Türkçe bir çalışma sitesi kur. Hedef kitle:
sınava hazırlanan AÖF İlahiyat ön lisans öğrencileri. Arayüz tamamen Türkçe olsun;
notlar öğrenciye değil konuya hitap etsin ("bu bölümde ... ele alınmaktadır").

Bölümler ve davranışları:
1. **Katalog**: dört ders kartı; her kartta ders kodu, hoca/kurum, bölüm sayısı ve
   "Çalışmaya başla" düğmesi. Üstte sınav sayacı ("Vizeye N gün").
2. **Sınav planı**: sınav seçimi, kalan gün, günlük okuma/soru hedefi; kapsam dışı
   bölümleri işaretleme.
3. **Bölüm sayfası**: başlık, özet, öğrenme hedefleri, kısa not ve "tamamlandı" işareti;
   ilerleme çubuğu tarayıcıda saklansın.
4. **Sık çıkan konular**: ders başına ünite dağılımı (yüzdeler), iki farklı yılda tekrar
   sorulan konular; üniteye göre filtre.
5. **Sorular**: ders ve ünite filtresi; çoktan seçmeli soru, anında doğru/yanlış geri
   bildirimi ve kısa açıklama; 20 soruluk deneme sınavı, geri sayım, sonunda net ve puan
   (4 yanlış 1 doğruyu götürür).
6. **Not hesaplayıcı**: vize puanını gir, geçmek için gereken final puanını göster
   (vize %30, final %70, geçme alt sınırı 35); doğru/yanlış girip net hesapla.
7. **Kavram kartları**: bölüm kavramlarından deste, "biliyorum / tekrar" düğmeleri,
   tekrar sayısı tarayıcıda saklansın.
8. **Soru sor**: yazılan soruyu kaynaklardaki bölüm notlarında ara, en yakın cevabı
   kaynak/bölüm bağlantısıyla göster; zayıf eşleşmede "bulunamadı" de.
9. **Kaynaklar ve telif**: kitapların/infografiklerin kendi sahiplerine ait olduğu,
   sitenin resmî bir kurum olmadığı uyarısı.

Tasarım ve teknik sınırlar:
- Renkler: lacivert #1b2a4a, altın #b08d4a, kâğıt #f8f4ea; açık/koyu tema düğmesi.
- Mobil öncelikli, tek sütun; 44px dokunma hedefi; klavye ile gezilebilir.
- Dış betik, dış font ve CDN yok; her şey sayfanın içinde çalışsın.
- Veri uydurma: yalnız kaynaklardaki bölüm, konu ve soruları kullan. Kaynakta olmayan
- bir istatistik, tarih veya soru ekleme.
- Uzun tire (—) kullanma; Türkçe tipografiyi koru.
```

İpucu: istem uzun gelirse aynı metni iki mesaja böl; ilk mesaj "make me a site" +
bölüm listesi, ikinci mesaj tasarım ve sınırlar olsun.
