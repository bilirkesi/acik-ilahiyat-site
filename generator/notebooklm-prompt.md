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

### Çıkmış soru dağılımı (ünite bazında)

Aşağıdaki paylar, dersin çıkmış vizelerinde çıkan soruların ünitelere göre dağılımından
gelir; eşit dağılım değildir. Sınav kapsamı dışındaki üniteler paya katılmaz.
Kapsam dışı bir üniteden gelen sık çıkan cevap `kapsam dışı` etiketiyle yazılır; vize
için öncelik değildir.

#### İslam Mezhepleri Tarihi

Kapsam: Ünite 1, 2, 3, 4, 5, 6 · dayanak: 7 oturum, 2021-2025 arası 5 yıl, 83 farklı soru

| Ünite | Geçmişte soru | Kapsam içi tahmini pay | Kaç yıl çıkmış |
|---|---|---|---|
| 1 | 13 | %16 | 5 |
| 2 | 11 | %13 | 4 |
| 3 | 27 | %33 | 5 |
| 4 | 13 | %16 | 5 |
| 5 | 19 | %23 | 5 |
| 6 | 0 | %0 | 0 |

En çok soru beklenen üniteler: Ünite 3, Ünite 5.

Geçmiş vizelerde hiç soru gelmeyen kapsam üniteleri: Ünite 6.

Sık çıkan cevaplar: İmâmet (5 yıl, Ünite 5); Haricîlik (4 yıl, Ünite 3); Mu’tezile (4 yıl, Ünite 3); Tefrika (4 yıl, Ünite 1); Ebû Mansur el-Matürîdî (v. 333/944) (3 yıl, Ünite 4); Hadis ehli (3 yıl, Ünite 4).

Sık çıkan kavramlar: Zeydiyye (5 yıl, 6. bölüm); Tahkim (4 yıl, 1. bölüm); el-Menzile beyne'l-menzileteyn (3 yıl, 4. bölüm); Gadir-i Hum (1 yıl, 5. bölüm); Tekfir (1 yıl, 3. bölüm); İsmailiyye (1 yıl, 6. bölüm).

#### Türk Dili

Kapsam: Ünite 1, 2, 3, 4 · dayanak: 7 oturum, 2021-2025 arası 5 yıl, 246 farklı soru

| Ünite | Geçmişte soru | Kapsam içi tahmini pay | Kaç yıl çıkmış |
|---|---|---|---|
| 1 | 21 | %12 | 5 |
| 2 | 46 | %27 | 5 |
| 3 | 47 | %27 | 5 |
| 4 | 58 | %34 | 5 |

En çok soru beklenen üniteler: Ünite 4, Ünite 3.

Sık çıkan cevaplar: Eski Türkçe Dönemi (4 yıl, Ünite 2); Köktürk alfabesi (4 yıl, Ünite 2); Japonca ve Latince (4 yıl, Ünite 7, kapsam dışı); Uygur alfabesi (4 yıl, Ünite 2); İyiler her zaman kazansın isteriz. (4 yıl, Ünite 5, kapsam dışı); Ali Şir Nevayi (3 yıl, Ünite 2).

Sık çıkan kavramlar: Yazı Dili (5 yıl, 7. bölüm); Orhun Yazıtları (5 yıl, 2. bölüm); Yüklem (4 yıl, 5. bölüm); Yeni Lisan (4 yıl, 2. bölüm); Ölçünlü Dil (4 yıl, 8. bölüm); Göçüşme (Metatez) (3 yıl, 3. bölüm).

#### Atatürk İlkeleri ve İnkılap Tarihi

Kapsam: Ünite 1, 2, 3, 4 · dayanak: 7 oturum, 2021-2025 arası 5 yıl, 263 farklı soru

| Ünite | Geçmişte soru | Kapsam içi tahmini pay | Kaç yıl çıkmış |
|---|---|---|---|
| 1 | 97 | %48 | 5 |
| 2 | 30 | %15 | 5 |
| 3 | 63 | %31 | 5 |
| 4 | 14 | %7 | 5 |

En çok soru beklenen üniteler: Ünite 1, Ünite 3.

Sık çıkan cevaplar: Tanzimat Fermanı (4 yıl, Ünite 1); Misak-ı Milli (3 yıl, Ünite 6, kapsam dışı); Takvîm-i Vekâyi (3 yıl, Ünite 1); 31 Mart Vakası (3 yıl, Ünite 1); Albayrak (3 yıl, Ünite 3); Galiçya Cephesi (3 yıl, Ünite 1).

Sık çıkan kavramlar: Misak-ı Milli (5 yıl, 4. bölüm); Mondros Mütarekesi (5 yıl, 3. bölüm); Sivas Kongresi (5 yıl, 4. bölüm); Tanzimat Fermanı (5 yıl, 1. bölüm); Erzurum Kongresi (5 yıl, 4. bölüm); II. Meşrutiyet (4 yıl, 2. bölüm).

#### Osmanlı Türkçesi I

Kapsam: Ünite 1, 2, 3, 4 · dayanak: 7 oturum, 2021-2025 arası 5 yıl, 86 farklı soru

| Ünite | Geçmişte soru | Kapsam içi tahmini pay | Kaç yıl çıkmış |
|---|---|---|---|
| 1 | 18 | %22 | 5 |
| 2 | 21 | %26 | 5 |
| 3 | 20 | %25 | 5 |
| 4 | 22 | %27 | 5 |

En çok soru beklenen üniteler: Ünite 4, Ünite 2.

Sık çıkan cevaplar: ne vakit ki (3 yıl, Ünite 3); Esreli tenvin (2 yıl, Ünite 1); fi'l-hal (2 yıl, Ünite 4); çıkmalı (2 yıl, Ünite 3).

Sık çıkan kavramlar: Esre (Kesre) (4 yıl, 1. bölüm); Üstün (Fetha) (3 yıl, 1. bölüm); Gereklilik Kipi (-malı/-meli) (3 yıl, 3. bölüm); Şedde (3 yıl, 1. bölüm); Zarflar (2 yıl, 4. bölüm); Ünlemler (2 yıl, 3. bölüm).

### Tahmin karnesi ve geriye dönük test

Site, sınavdan önce donmuş bir tahmin yayınlar (ünite payları, en çok beklenen üniteler,
sık çıkan cevaplar). Tahmin gerçek sınavla karşılaştırıldığında bir karneye dönüşür.

- Gerçek sınavla karşılaştırma henüz yapılmadı (sınav 2026-12-05/06); karne boş.
- Geriye dönük test, her yılı yalnızca önceki yıllardan tahmin edip 2023-2025 sınavlarıyla
  ölçer. Ünite sapması ve eşit dağılım sütunu aynı ölçektedir (küçük olan daha iyi):

| Ders | Ünite sapması | Eşit dağılım varsayımı | Kapsam isabeti |
|---|---|---|---|
| İslam Mezhepleri Tarihi | 5.4 puan | 8.5 puan | %100 |
| Türk Dili | 5.1 puan | 8.0 puan | %74 |
| Atatürk İlkeleri ve İnkılap Tarihi | 5.8 puan | 12.5 puan | %72 |
| Osmanlı Türkçesi I | 4.1 puan | 4.1 puan | %92 |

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

#### İslam Mezhepleri Tarihi: çıkmış soru örneği

Çıkmış vize oturumlarından alınmış gerçek sorular; site bunları sayı olarak değil
soru olarak göstermelidir.

- (2021-2022 guz A) ------- hakem tayinini, yani tahkimi kabul etmesinden dolayı Hz. Ali'yi suçlayıp ondan ayrılanların meydana getirdiği bir fırkadır. Yukarıdaki cümlede boş bırakılan yeri aşağıdakilerden hangisi doğru şekilde tamamlar?
  - A) Ahmediyye
  - B) Mu’tezile
  - C) Haricîlik  ← doğru
  - D) Mürcie
  - E) Sünnîlik
- (2021-2022 guz B) Mu'tezile mezhebinin kurucusu aşağıdakilerden hangisidir?
  - A) Abdullah b. İbâd
  - B) Hasan-ı Basrî
  - C) Ebû Mûsâ el-Eş'arî
  - D) Cehm b. Safvân
  - E) Vâsıl b. Atâ  ← doğru
- (2022-2023 guz A) Mu'tezile mezhebinin kurucusu aşağıdakilerden hangisidir?
  - A) Bişr b. el-Mu'temir
  - B) Cehm b. Safvân
  - C) Vâsıl b. Atâ  ← doğru
  - D) Ebû'l-Hüzeyl el-Allâf
  - E) Hasan-ı Basrî
- (2022-2023 guz B) Mu'tezile mezhebinin kurucusu aşağıdakilerden hangisidir?
  - A) Vâsıl b. Atâ  ← doğru
  - B) Ebû'l-Hüzeyl el-Allâf
  - C) Cehm b. Safvân
  - D) Hasan-ı Basrî
  - E) Bişr b. el-Mu'temir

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

#### Türk Dili: çıkmış soru örneği

Çıkmış vize oturumlarından alınmış gerçek sorular; site bunları sayı olarak değil
soru olarak göstermelidir.

- (2025/2026 guz A) Bugünkü bilgilerimize göre Türkçenin metinlerle izleyebildiğimiz tarihi boyunca kullandıkları ilk düzenli, kuralları yerleşmiş yazı sistemidir. Bu yazı sistemi, Türkçenin seslerini yazıya geçirebilme özelliği bakımından bugün kullandığımız Latin kökenli alfabe bir yana tarih boyunca kullandığımız bütün alfabelerden daha yeterlidir. Bu parçada açıklanan alfabe aşağıdakilerden hangisidir?
  - A) Mani alfabesi
  - B) Köktürk alfabesi  ← doğru
  - C) Soğut alfabesi
  - D) Uygur alfabesi
  - E) Kiril alfabesi
- (2024/2025 guz A) Aşağıdakilerin hangisinde söz dizimi özne-nesne-yüklem sıralamasında olan diller birlikte ve doğru verilmiştir?
  - A) Fransızca-Farsça- Japonca
  - B) Türkçe- Farsça- Portekizce
  - C) Farsça-Hintçe-Japonca  ← doğru
  - D) Rusça-Macarca-Malayca
  - E) İngilizce-İspanyolca-Fransızca
- (2023/2024 guz A) I. Türklerin kullandıkları ilk düzenli, kuralları yerleşmiş yazı sistemidir. II. Bu alfabe yabancılarca Runik alfabe olarak da adlandırılmıştır. III. Orhun yazıtları bu alfabe ile taşa yazılmıştır. IV. Bu alfabeyi okumayı başaran ilk bilgin V. Thomsen’dir. Yukarıda özellikleri verilen Türkçenin yazımında kullanılan alfabe aşağıdakilerden hangisidir?
  - A) Köktürk alfabesi  ← doğru
  - B) Soğut alfabesi
  - C) Mani alfabesi
  - D) Brahmi alfabesi
  - E) Uygur alfabesi
- (2022/2023 guz A) I. Soğut yazı sistemi geliştirilerek oluşturulmuş bir alfabedir. II. Hitaylar, Moğollar, Mançular gibi halkların alfabelerine kaynaklık etmiştir. III. Göç Destanı bu alfabe ile yazılmıştır. IV. Uzun bir süre büyük bir kültür birikiminin taşıyıcısı olmuştur. Yukarıda özellikleri verilen Türkçenin yazımında kullanılan alfabe aşağıdakilerden hangisidir?
  - A) Süryani alfabesi
  - B) Brahmi alfabesi
  - C) Grek aifabesi
  - D) Soğut alfabesi
  - E) Uygur alfabesi  ← doğru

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

#### Atatürk İlkeleri ve İnkılap Tarihi: çıkmış soru örneği

Çıkmış vize oturumlarından alınmış gerçek sorular; site bunları sayı olarak değil
soru olarak göstermelidir.

- (2025/2026 guz A) Osmanlı Devleti’nin ilk resmî gazetesidir. Birinci sayısı 25 Cemâziyelevvel 1247’de (1 Kasım 1831) Türkçe olarak yayımlanmış, çok düzenli olmasa bile daha sonraki dönemlerde başta Fransızca olmak üzere diğer dillerde de nüshaları neşredilmiş, Avrupa’daki örneklerine uygun biçimde iç ve dış kamuoyunu daha düzenli ve hızlı şekilde bilgilendirmek amacıyla çıkarılmıştır. Yukarıdaki parçada sözü edilen gazete aşağıdakilerden hangisidir?
  - A) Ceride-i Resmiye
  - B) Takvîm-i Vekâyi  ← doğru
  - C) İrade-i Milliye
  - D) Takvîm-i Maarif
  - E) Hâkimiyet-i Milliye
- (2024/2025 guz A) Aşağıdakilerden hangisi I. TBMM'ye yönelik ayaklanmalardan biri değildir?
  - A) Milli Aşiret Ayaklanması
  - B) Anzavur Ayaklanması
  - C) Çerkez Ethem Ayaklanması
  - D) Demirci Efe Ayaklanması
  - E) Sason Ayaklanması  ← doğru
- (2023/2024 guz A) Osmanlı tarihinde ilk kez ilan edilen anayasa aşağıdakilerden hangisidir?
  - A) Senedi İttifak
  - B) Tanzimat Fermanı
  - C) Teşkilatı Esasiye Kanunu
  - D) Kanuni Esasi  ← doğru
  - E) Islahat Fermanı
- (2022/2023 guz A) I. Dünya Savaşı sonunda Avusturya'nın zengin tarım ve endüstri bölgelerini kaybetmesine ve ekonomik açıdan büyük yıkıma uğramasına neden olan antlaşma aşağıdakilerden hangisidir?
  - A) St. Germen Barış Antlaşması  ← doğru
  - B) Versailles (versay) Barış Antlaşması
  - C) Neuilly (Nöyi) Antlaşması
  - D) Trianon Antlaşması
  - E) St. Jean de Maurienne Antlaşması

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

#### Osmanlı Türkçesi I: çıkmış soru örneği

Çıkmış vize oturumlarından alınmış gerçek sorular; site bunları sayı olarak değil
soru olarak göstermelidir.

- (2025-2026 guz A) Edat anlam eşleştirmelerinden aşağıdakilerden hangisi yanlıştır?
  - A) der-kenâr: kenarda
  - B) vaktaki: ne vakit ki
  - C) der-dest: elde etme
  - D) fi’l-hakika: lâkin  ← doğru
  - E) der-hâl: hemen
- (2024-2025 guz A) Osmanlı Türkçesinde kullanılan “hemen, o anda” anlamına gelen zarf aşağıdakilerden hangisidir?
  - A) fi'l-hal  ← doğru
  - B) ba'de
  - C) pîş
  - D) berü
  - E) ne gûne
- (2023-2024 guz A) "Atkı" kelimesinin eski harflerle doğru yazımı aşağıdakilerden hangisidir?
  - A) 
  - B)   ← doğru
  - C) 
  - D) 
  - E) 
- (2022-2023 guz B) Osmanlı Türkçesinde "نيجه" zarfı ------- anlamında kullanılır. Yukarıdaki cümlede boş bırakılan yeri aşağıdakilerden hangisi doğru olarak tamamlar?
  - A) nasıl  ← doğru
  - B) daima
  - C) daha önce
  - D) arka
  - E) sonra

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
4. **Sık çıkan konular**: ders başına ünite dağılımı; yüzdeleri yukarıdaki "Çıkmış soru
   dağılımı" tablolarından al ve eşit dağılım varsayma. Sayıyı yaz, "kaynakta yok" diye
   eşit paya düşme. Kapsam ve dayanak ayrı satırlarda ve her etiket yalnız bir kez yazılır:
   "Kapsam: Ünite 1, 2, 3, 4" ve "Dayanak: 7 oturum, 2021-2025 arası 5 yıl, 86 farklı
   soru". "Dayanak: Kapsam: ... · dayanak: ..." gibi iç içe veya tekrarlı etiket yazma.
   Kapsam dışı bir üniteden gelen sık çıkan cevabı "kapsam dışı" etiketiyle göster;
   vize için öncelikli konu gibi sunma. İki farklı yılda tekrar sorulan konuları ve en çok
   beklenen üniteleri göster; üniteye göre filtre koy.
5. **Sorular**: ders ve ünite filtresi; çoktan seçmeli soru, anında doğru/yanlış geri
   bildirimi ve kısa açıklama; 20 soruluk deneme sınavı, geri sayım, sonunda net ve puan
   (4 yanlış 1 doğruyu götürür). Çıkmış sorular yalnız sayı olarak kalmasın: ayrı bir
   "Çıkmış sorular" görünümünde yukarıdaki "çıkmış soru örneği" kayıtlarını yıl/oturum
   etiketiyle soru olarak göster, ders ve yıl filtresi koy, cevabı "Cevabı göster" ile aç.
6. **Not hesaplayıcı**: vize puanını gir, geçmek için gereken final puanını göster
   (vize %30, final %70, geçme alt sınırı 35); doğru/yanlış girip net hesapla.
7. **Kavram kartları**: bölüm kavramlarından deste, "biliyorum / tekrar" düğmeleri,
   tekrar sayısı tarayıcıda saklansın.
8. **Soru sor**: yazılan soruyu kaynaklardaki bölüm notlarında ara, en yakın cevabı
   kaynak/bölüm bağlantısıyla göster; zayıf eşleşmede "bulunamadı" de.
9. **Kaynaklar ve telif**: kitapların/infografiklerin kendi sahiplerine ait olduğu,
   sitenin resmî bir kurum olmadığı uyarısı.
10. **Tahmin karnesi**: sınav öncesi donmuş tahmini (ders başına en çok beklenen iki ünite,
    ünite payları) ve geriye dönük test satırını göster; gerçek sınav karşılaştırması
    yapılmadıysa bunu açıkça yaz, olmayan bir sonucu uydurma.

Tasarım ve teknik sınırlar:
- Renkler: lacivert #1b2a4a, altın #b08d4a, kâğıt #f8f4ea; açık/koyu tema düğmesi.
- Mobil öncelikli, tek sütun; 44px dokunma hedefi; klavye ile gezilebilir.
- Dış betik, dış font ve CDN yok; her şey sayfanın içinde çalışsın.
- Veri uydurma: yalnız kaynaklardaki bölüm, konu, soru ve istatistikleri kullan.
- Ünite payları, sık çıkan cevaplar ve geriye dönük test sayıları yukarıdaki tablolardan
  aynen alınır; kaynakta olmayan bir istatistik, tarih veya soru eklenmez.
- Uzun tire (—) kullanma; Türkçe tipografiyi koru.
```

İpucu: istem uzun gelirse aynı metni iki mesaja böl; ilk mesaj "make me a site" +
bölüm listesi, ikinci mesaj tasarım ve sınırlar olsun.
