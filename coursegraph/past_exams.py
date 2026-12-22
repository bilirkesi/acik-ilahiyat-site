"""Çıkmış AÖF vize sorularını ünitelere ve anahtar kelimelere eşler.

Kaynak: data/<slug>/past_exams.json (PDF extract)
Çıktı: unit, keywords, chapter eşlemesi (indexer + site_export kullanır)
"""
from __future__ import annotations

import re
from pathlib import Path

from .indexer import ROOT, fold

# ---- kurs konfigürasyonları ---------------------------------------------------
# Varsayılan: İslâm Mezhepleri Tarihi (geriye uyumluluk için modül seviyesinde de tanımlı)
ISLAM_UNIT_TITLES = {
    1: "Mezhepler Tarihine Giriş",
    2: "Mezheplerin Ortaya Çıkış Nedenleri",
    3: "Yönetim, İman-Küfür ve Kader Meseleleri Etrafında Oluşan İlk Mezhepler",
    4: "Ehl-i Sünnet ve’l Cemaat",
    5: "Şiîlik I",
    6: "Şiîlik II",
    7: "Nusayrîlik, Dürzîlik, Yezidîlik",
    8: "Alevîlik ve Bektaşîlik",
    9: "Mehdilik İnancı Temelinde Oluşan Geç Dönem Mezhepler",
    10: "Çağdaş İslâmî Akımlar",
}

ISLAM_UNIT_TO_CHAPTERS = {
    1: [1],
    2: [2],
    3: [3, 4],
    4: [4],
    5: [5],
    6: [6],
    # 7-10: kitabın son dört ünitesi 2026-12-08'den beri kendi bölümlerinde (book_checks'te
    # bu bölümlerin kart karşılaştırması yok, eşleme buradan gelir).
    7: [7],
    8: [8],
    9: [9],
    10: [10],
}

TD_UNIT_TITLES = {
    1: "Dil ve Kültür",
    2: "Türkçenin Gelişimi ve Tarihsel Dönemleri",
    3: "Ses Bilgisi",
    4: "Biçim Bilgisi",
    5: "Cümle Bilgisi",
    6: "Türkçenin Söz Varlığı",
    7: "Diller Arası Etkileşim ve Türkçe",
    8: "Türkçenin Güncel Sorunları",
}

# study_plan bölümleri ile birebir
TD_UNIT_TO_CHAPTERS = {i: [i] for i in range(1, 9)}

AIT_UNIT_TITLES = {
    1: "Türk İnkılabını Hazırlayan Sebepler ve Doğu Sorunu",
    2: "İkinci Meşrutiyet Dönemi, 31 Mart Vakası ve Yıkıcı Savaşlar",
    3: "Mondros Mütarekesi, İlk İşgaller ve Millî Mücadelenin Doğuşu",
    4: "Yeni Türk Devleti'nin Kuruluşu, TBMM ve Millî Mücadelenin Temelleri",
    5: "Türk İstiklal Harbi, Düzenli Ordunun Kurulması ve Cepheler",
    6: "Lozan Barış Konferansı ve Türkiye Cumhuriyeti'nin Kuruluş Belgesi",
    7: "Atatürk Dönemi İç Politika ve Siyasi Hayattaki Gelişmeler",
    8: "Atatürk Dönemi Türk Dış Politikası (1923-1938)",
}

AIT_UNIT_TO_CHAPTERS = {i: [i] for i in range(1, 9)}

AIT_UNIT_KEYWORDS: dict[int, list[str]] = {
    1: [
        "osmanli devleti", "lale devri", "ii. osman", "katip celebi", "keşfü'z-zünûn",
        "sadrazam", "yeniçeri", "baltacı", "patrona", "kabakçı", "nizam-i cedit",
        "kavaklanma", "sekban-i cedit", "edirne vakası", "lale devri islahatlari",
        "mülki islahat", "kanun-i esasi", "tanzimat", "islahat fermanı", "gülhane",
        "meşrutiyet", "ii. meşrutiyet", "mebusan", "jon turk", "ittihat ve terakki",
        "doğu sorunu", "ermeni meselesi", "ermeni sorunu", "kafkasya", "batı etkisi",
        "avrupa", "islahat", "ıslahatçı", "reform", "osmanlı ıslahat",
        "ii. mahmut", "iii. selim", "abdülhamit", "abdulhamit", "servet-i funun",
        "19. yüzyıl", "20. yüzyıl", "genel bakış", "halefiye", "hal",
        "mekteb-i harbiye", "erkan-i harbiye", "harbiye", "tanzimat dönemi",
        "mustafa reşit", "ali paşa", "fuat paşa", "midhat", "meşveret",
        "şura-yı devlet", "meclis-i vala", "dar-ül funun", "numune-i terakki",
        "çanakkale", "i. dünya savaşı", "birinci dünya savaşı", "kıyık",
        "balkan savaşları", "balkan savaşı", "uşi", "londra antlaşması",
        "monroe", "wilson", "truman", "marshall", "balfor", "14 madde",
        "ırak cephesi", "irak cephesi", "kanal cephesi", "hicaz", "yemen",
        "kafkasya cephesi", "galiçya", "sina", "filistin cephesi", "suriye cephesi",
        "meriç", "bulgaristan", "yunanistan sınır", "osmanlıcılık",
        "batıcılık", "türkçülük", "islamcılık", "adem-i merkeziyet",
        "dilde, fikirde",
        "tercüman-ı ahval", "tasvir-i efkar", "ceride-i havadis", "takvim-i vekayi",
        "vaka-i vakviye", "vaka-i hayriye", "irad-i cedid", "nizam-i cedid",
        "celali", "gümüş", "enflasyon", "tımar", "iltizam", "devşirme",
        "koçi bey", "lütfi paşa", "şark meselesi", "hasta adam", "küçük kaynarca",
    ],
    2: [
        "31 mart", "hak ve hürriyet", "hürriyet fırkası", "alemdar", "müdafaa-i hukuk",
        "halk terakkiperver", "halk fırkası", "aynl zamanda", "aynı zamanda",
        "mahmud şevket", "şevket paşa", "hareket ordusu", "molla efendi",
        "abdulelah", "sultan abdülhamit", "ii. abdülhamit", "kara birlik",
        "mabeyn", "ait mebusan", "sait halim", "talaat", "cavit", "enver",
        "ittihat ve terakki cemiyeti", "ittihat terakki", "bab-ı ali",
        "istifa", "mebusan meclisi", "anayasa", "mecelle", "yıkıcı", "yıpratıcı",
        "savaşlar", "trablusgarp", "libya", "trablus", "balkan", "balkan savaşları",
        "kıbrıs", "adriyatik", "shkodır", "yanya", "selanik", "erzincan",
        "ermeni tehciri", "tehcir", "sürgün", "idman yurdu", "kuvayı milliye",
        "misak-ı milli", "milli misak", "amasya", "erzurum kongresi", "sivas kongresi",
        "havza", "kongre", "cemiyet", "milli cemiyet", "anadolu ve rumeli",
        "müdafaa-i vatan", "red-i ilhak", "ırak", "irak", "irak cephesi",
        "kafkasya cephesi", "kutul amare", "seraskerlik", "mavera-i harp",
    ],
    3: [
        "mondros", "ateşkes", "mütareke", "mudanya", "mudros", "mustafa kemal",
        "9. ordu", "ordu müfettişliği", "müfettiş", "samsun", "havza genelgesi",
        "amasya tamimi", "amasya genelgesi", "milli mücadele", "millimücadele",
        "işgal", "izmir", "işgale", "dortyol", "mersin", "adana", "antep",
        "urfa", "marş", "maras", "sivas", "kuvayı milliye", "kuvayi milli",
        "müdafaa-i hukuk", "müdafaa-i vatan", "cemiyet", "anadolu kadinlari",
        "havza", "orum", "kastamonu", "bolu", "ankara'ya", "heyet-i temsiliye",
        "misak-ı milli", "mebusan", "sevr", "ermeni", "fransız", "ingiliz",
        "italyan", "yunan", "i. ordu", "v. ordu", "kolordu", "karakol",
        "mavera-i harp", "levent", "gönen", "balıkesir", "alassar", "izmit",
    ],
    4: [
        "tbmm", "tbmm'ye", "büyük millet meclisi", "meclis-i ebayan",
        "heyet-i temsiliye", "temsiliye", "ilk meclis", "i. tbmm",
        "sevr", "barış konferansı", "paris", "londra", "san remo",
        "müdafaa-i hukuk", "reis-i cumhur", "mustafa kemal paşa", "hükümet",
        "anadolu ajansı", "hâkimiyet-i milliye", "hakimiyet-i milliye",
        "istiklal", "misak-ı milli", "milli irade", "temsil heyeti",
        "meclis-i mebusan", "meclis-i ayan", "saltanat", "mudanya",
        "ateşkes", "antlaşma", "kuruluş", "yeni türk devleti",
        "milli mücadelenin temelleri", "i. meclis", "ankara hükümeti",
        "cumhuriyet", "reis", "vekil", "şura-yı devlet", "neşriyat",
        "takvim", "havza", "sivas kongresi", "erzurum kongresi",
    ],
    5: [
        "batı cephesi", "doğru cephe", "i. inönü", "ii. inönü", "inönü",
        "sakarya", "başkomutanlık", "taarruz", "dumlupınar", "26 ağustos",
        "30 ağustos", "zafer", "meşale", "kütahya", "eskişehir", "izmir",
        "düşman", "yunan", "ordu", "düzenli ordu", "kağnı", "cebe",
        "tekalif-i milliye", "tekalif", "millet", "milli savunma", "cep",
        "mal", "vatan", "istiklal harbİ", "istiklal harbi", "istiklal",
        "cepheler", "batı anadolu", "anadolu'nun", "yurttan", "kırmızı",
        "yeşil", "sarı", "müfreze", "kuvayı milliye", "düzene", "düzene",
        "düzene", "konya", "isparta", "antalya", "burdur", "i. süvari",
        "kolordu", "tümen", "alay", "tabur", "tugay", "tümen komutanlığı",
        "mustafa kemal", "fevzi", "İsmet", "ismet", "çakmak", "paşa",
        "meclis-i mebusan", "mebusan", "kapatılması", "tehcir", "isyan",
        "koçgiri", "derviş", "sarp", "yağcı", "demirci", "ehmed",
    ],
    6: [
        "lozan", "lozan barış", "barış antlaşması", "mudanya mütarekesi",
        "ismet paşa", "i. inönü", "musul", "kapitülasyon", "boğazlar",
        "boğazlar komisyonu", "mukavele", "karadeniz", "akdeniz",
        "ermenistan", "ermeni", "turancı", "kabul", "ret", "delege",
        "heyet", "başkan", "mustafa kemal", "halil paşa", "rıza nur",
        "beylerbeyi", "antlaşma", "imza", "1923", "sulh",
        "barış", "anlaşmazlık", "tartışma", "müzakere", "görüşme",
        "tebliğ", "not", "hükûmet", "hükümet", "misak-ı milli",
        "milli ant", "sulhname", "zabıt", "kararname", "uygulama",
        "sınır", "suriye", "ırak", "irak", "türkiye-cumhuriyeti",
        "kuruluş belgesi", "uzlaşı", "uzlaşmazlık", "musul vilayeti",
    ],
    7: [
        "saltanatın kaldırılması", "halifeliğin kaldırılması", "cumhuriyet",
        "şapka", "medeni kanun", "latin alfabesi", "kadın", "haklar",
        "tekaüt", "şapka kanunu", "medeni", "hukuk", "mahkeme",
        "şer'iye", "evkaf", "örf", "adet", "tek parti", "cumhuriyet halk",
        "chp", "chf", "istiklal mahkemesi", "istiklal mahkemesi",
        "mustafa kemal atatürk", "atatürk ilkeleri", "inkılap", "inkılaplar",
        "devrim", "devrimler", "lâik", "laik", "seküler", "halkçılık",
        "milliyetçilik", "devletçilik", "iç politika", "siyasi hayat",
        "meclis", "vekil", "cumhurbaşkanı", "reis cumhur", "seçim",
        "tertip", "muhalefet", "serbest cumhuriyet", "fırka", "terakkiperver",
        "serbest fırka", "menemen", "şeyh sait", "dersim", "isyan",
        "takvim", "ölçü", "kılık", "giyim", "latin", "harf", "yazı",
        "ad", "soyadı", "soyadı kanunu", "türk dil kurumu", "tdk",
        "türk tarih kurumu", "ttk", "halk evi", "halkevi",
    ],
    8: [
        "moskova", "kars", "ankara antlaşması", "dostluk", "gürcistan",
        "ermenistan", "azerbaycan", "bolşevik", "rusya", "sovyet",
        "fransa", "ingiltere", "italya", "japonya", "abd",
        "musul", "musul meselesi", "irak", "ırak", "lozan",
        "boğazlar", "montrö", "montro", "cenevre", "kaynaşma",
        "çatalca", "edirne", "kuleli", "istanbul", "adriyatik",
        "yunanistan", "bulgaristan", "yugoslavya", "romanya",
        "balkan antantı", "antant", "sadabad", "pakt", "iki pakt",
        "fransa ile", "ingiltere ile", "italya ile", "almanya",
        "sovyet rusya", "türkiye-cumhuriyeti", "suriye", "fransa-suriye",
        "hatay", "hatay cumhuriyeti", "iskenderun", "antakya",
        "aleksandreta", "1938", "1939", "dış politika", "dis politika",
        "tarafsızlık", "sulh", "barış", "antant", "dostluk antlaşması",
        "salâhiyet", "mustafa kemal", "rusya ile", "gürcistan ile",
    ],
}

TD_UNIT_KEYWORDS: dict[int, list[str]] = {
    1: [
        "dil ve kultur", "dilin ozellikleri", "bilimsel bakimdan",
        "dil nedir", "dil bir sistemdir", "ana dili", "edilen dil",
        "edogmu", "kultur", "medeniyet", "dil ve dusunce", "sapir-whorf",
        "dil felsefesi", "dil bilimi", "dil bilimci", "kavram",
        "sozcuk anlam", "deyim", "kulturel", "irkcilik", "irkcil",
        "milliyetcilik", "dil uygulamasi", "dil politikasi",
        "orta asya", "kultur tasima", "yazi dili", "lehce",
        "agiz", "dialet", "diyalekt", "standart dil",
        # İzole dil tanımı: dil aileleri bölümü (Dil, Kültür ve Dünya Dilleri).
        "coğrafi bakımdan ailenin",
        # Dil aileleri ve kültürün maddi/manevi ögeleri de bu ünitenin konusu.
        "dil ailesi", "koken siniflandirmasi", "soz dizimsel siniflandirma",
        "maddi kultur", "manevi kultur",
        # 2021-22 vize dökümlerinde ünitesiz kalan dil ailesi ve dil türü soruları
        # (kitabın 1. ünitesi, s. 11-15): Ural/Altay ve Avrupa dilleri, siyasal-etnik
        # bakımdan dil türleri. Daha kısa terimler ("ural", "avrupa") başka sözcüklerde eşleşir.
        "ural dilleri", "avrupa dilleri", "siyasal ve etnik",
        # 2023-24 ve 2024-25 vizesindeki "Dil, bir sistemdir." sorusu: "dil bir sistemdir"
        # anahtar kelimesi aradaki virgül yüzünden eşleşmiyordu. Bu tam ifade yalnız o iki
        # sorunun doğru şıkkında geçer (kitabın 1. ünitesi).
        "bir sistemdir",
        # Dillerin yapı bakımından sınıflandırılması ve dilin doğuşu kuramları.
        "bukunklu", "cekimli diller", "bitisken diller", "ilkel insan",
        # Dilin doğuşu kuramları ve dil-düşünce (Sapir-Whorf) soruları: bu terimler yalnız
        # şıklarda geçse de konu 1. ünitenin konusu. "unlem" ve "kok" kısa anahtar
        # kelimeleri "ünlem kuramı" ile "tek köken kuramı"nı yakalayıp bu soruları
        # 4. üniteye (biçim bilgisi) çekiyordu.
        "dilin dogusu", "unlem kurami", "tek koken kurami",
        "ding-dong kurami", "ding dong kurami", "yansima kurami",
        "etkilesim kurami", "gunes dil kurami", "safir-whorf", "ana dilinin izin",
    ],
    2: [
        "turk dilleri", "ilk yazili belge", "orkhon", "gokturk",
        "uygur", "kutadgu bilig", "divanu lugati", "kashgari",
        "kasgarli", "muhakemet", "lugatut turk", "ahmet yesevi",
        "yunus emre", "asik pasa", "sultan veled", "karahanli",
        "hakanlar", "yusuf has hacib", "edip ahmet", "ali sir nevai",
        "hüseyin baykara", "osmanli", "divan edebiyati",
        "halk edebiyati", "tanzimat", "servet-i funun", "milli edebiyat",
        "genc kalemler", "yeni lisan", "yazim", "alfabe",
        "orkhon yazitlari", "turk dili tarihi", "eski turkce",
        "orta turkce", "yeni turkce", "istanbul turkcesi",
        "osmanlica", "arap alfabesi", "latin alfabesi", "kiril",
        "girift harf", "turk dil kurumu", "tdk", "dil inkilabi",
        "yazi devrimi", "sadelesme", "bilinc dili", "konusma dili",
        "yaziyi kabul", "hun", "aksak timur", "timur",
        # Tarihsel dönem soruları: "Türkiye Türkçesinin tarihî gelişimi", Köktürk/Uygur
        # dönemleri ve Uygurların terim türetmesi. "kok" kısa kelimesi "Köktürkçeden"
        # içinde eşleşip bu soruları 4. üniteye çekiyordu.
        "kokturk", "tarihi gelisimi", "terim turetme",
    ],
    3: [
        "ses bilgisi", "unlu", "unluler", "unsuz", "unsuzler",
        "unlu birlesmesi", "unlu uyumu", "unlu daralmasi", "unlu uzamasi",
        "unlulerin siniflandirilmasi", "kalinses", "ince ses",
        "agizlik", "yardimci unlu", "kalin unlu", "kalin sesli",
        "turkcede sekiz unlu", "unlu dusses", "unlu yukselisi",
        "sessizlerin siniflandirilmasi", "cift dudak", "damak",
        "disdi", "yari sessiz", "sert sessiz", "yumusak sessiz",
        "sessiz benzesmesi", "sertlik uyumu", "yanses", "nefeslenme",
        "kalinlik", "ic ses", "dil ucu", "boyunsuz", "ses olayi",
        "ses bilimi", "fonetik", "fonoloji", "hece", "heceleme",
        "hece kurallari", "vurgu", "tonlama", "bozulma",
        "kalin unlu daralmasi", "yumusama", "sertlesme",
        "sessiz dusmesi", "ses bilgisinde", "unlu birlesmeleri",
        "turkce sesler", "sesli harf", "sessiz harf", "ses olaylari",
        # Düzeltme işareti (^) uzun ünlüyü gösterir; kitap bunu ses yapısı bölümünde tanımlar.
        "düzeltme işareti",
        # "Türkçenin ses özellikleri/dizimi ... kökenli sözcük" soruları (kitabın 3. ünitesi,
        # s. 77-105). Bunlar 4. üniteye düşüyordu çünkü "kok" anahtar kelimesi "kökenli"
        # içinde eşleşiyordu. İfadeler uzun olduğu için başka sözcüklerde eşleşmez.
        "ses ozellikleri", "ses dizimi",
    ],
    4: [
        "bicim bilgisi", "ekler", "eklenme", "son eklenme",
        "yapim eki", "cekim eki", "durum eki", "iyelik eki",
        "cogul eki", "soru eki", "aitlik eki", "ek eylem",
        "fiil eki", "isim hali", "belirtisiz", "belirtili",
        "tamlayici", "isim turleri", "sayi ismi", "zaman ismi",
        "yordam ismi", "ulastirma ismi", "degisme ismi", "nitelik ismi",
        "belli belirsiz", "sozcuk turu", "isim", "sifat", "zamir",
        "edat", "baglac", "unlem", "sayi", "edat sozcu",
        "parcal isim", "birlesik isim", "tamlacli isim",
        "ekli isim", "yapim eylemi", "isim yapim eki",
        # "ek" tek başına aranmaz: "ekonomi", "ekmek", "etkileşim" gibi sözcüklerin içinde
        # eşleşip soruları bu üniteye çekiyordu; "ekler", "yapim eki", "cekim eki" yeterli.
        # "kok" de tek başına aranmaz: "kökenli" ve "Köktürkçeden" içinde eşleşip ses bilgisi
        # ile tarih sorularını bu üniteye çekiyordu (2026-12-11). Aşağıdaki tam ifadeler
        # yalnız gerçek kök/gövde sorularını eşler.
        "sozcuk yapisi", "kok degismeden", "kok, daha kucuk", "koku asagidakilerden",
        "koku digerlerinden", "fiil kok", "sozcugunun koku", "govde", "yapim",
        "cekim", "isim cekimi", "fiil cekimi", "kisim eki",
        "zaman kipi", "emir kipi", "dilek kipi", "haber kipi",
        "gecmis zaman", "simdi zaman", "gelecek zaman",
        # Sözcük türleri (zarf/ünlem/eylemsi) ve kitabın 4. ünitesindeki sözcük yapımı
        # yolları: örnekseme, kırpma, karma, kalıplaşma, ters türetme, genelleşme.
        "zarf", "belirtec", "unlem", "eylemsi", "fiilimsi",
        "ornekseme", "kirpma", "genellesme", "kopyalama", "ters turetme",
        "derleme", "kasitli yaratma", "kaliplasma", "sozcuk yapimi",
        "sozcuk uretme", "turetme yolu", "birlesik fiil", "birlestirme yoluyla",
        "eylemden ad yapma", "isimden eylem yapma",
    ],
    # Ünite 5'in anahtar kelimeleri yalnız cümle bilgisinin kendi terimleridir. "mi", "değil",
    # "soru" ve "zarf" gibi kısa ya da her soruda geçen sözcükler buradan çıkarıldı: bunlar
    # "mimari", "değildir", "sorunları", "zarflar" gibi sözcüklerde eşleşip soruları ünite 5'e
    # çekiyordu. Zarf ve ünlem birer sözcük türü olarak ünite 4'te, zarf tümleci ve ünlem
    # cümlesi burada aranır.
    5: [
        "cumle bilgisi", "cumle ogeleri", "cumlenin ogeleri", "oge",
        "cumle disi", "yuklem", "ozne", "nesne", "tumlec",
        "zarf tumleci", "dolayli tumlec", "ad tamlamasi", "sifat tamlamasi",
        "isim tamlamasi", "tamlama", "belirtisiz ad tamlamasi",
        "belirtili ad tamlamasi", "takissiz ad tamlamasi",
        "aitlik obegi", "unvan obegi", "edat obegi", "baglama obegi", "karma obegi",
        "sozcuk obegi", "kelime grubu", "eylem obegi", "cumle turleri", "cumle turu",
        "basit cumle", "birlesik cumle", "bagli cumle",
        "sirali cumle", "devrik cumle", "kuralli cumle", "eylem cumlesi",
        "ad cumlesi", "isim cumlesi", "yuklem turu", "isim yuklem", "eylem yuklem",
        "sozdizimi", "soru cumlesi", "unlem cumlesi", "emir cumlesi",
        "olumlu cumle", "olumsuz cumle", "anlamca olumsuz", "cumle kurulusu",
        "yuklemin turune gore", "ogelerin dizilisi", "ayirmada bir yanlislik",
    ],
    6: [
        "soz varligi", "deyimler", "atasozleri", "ikilemeler",
        "alinti sozler", "agiz ogeleri", "argo", "iliski sozleri",
        "alkis", "kargis", "dua", "beddua", "deyim nedir",
        "atasozu", "deyim ile atasozu", "turkce soz varligi",
        "mecaz", "gercek anlam", "temel anlam", "yan anlam", "terim",
        "sozcuk anlami", "anlam iliskileri", "elesme", "karsitlik",
        "baglilik", "akrilik", "deyim cesitleri", "yali deyim",
        "sozcuklu deyim", "tekerleme", "sokagi aglatan",
        "kesme sugar", "basari", "ikileme", "mukerrer",
        "dillerin zenginligi", "tekrarli sozcuk", "kalin agiz", "istanbul agzi",
        "kibris agzi", "urfa", "mus", "galat", "sporcul sozcuk",
        "iliski soz", "anlamca yakin", "ahkam kesmek",
    ],
    7: [
        "diller arasi etkilesim", "turkceye giren kelimeler",
        "alinti sozcuk", "arapca", "farsca", "fransizca", "ingilizce",
        "italyanca", "rumca", "almanca", "latince", "rusca",
        "yunanca", "ispanyolca", "ermenice", "bulgarca", "macarca",
        "mongolca", "japonca", "ibranice", "fince", "malay",
        "portekizce", "cince", "korece", "urduca", "farca",
        "turkcenin yayilma alanlari", "afsar turkcesi", "ahiska", "rumlardan",
        "altay", "azerbaycan turkcesi", "bashkir", "bashkurt",
        "kazak", "kirgiz", "nogay", "tatar", "tuva", "yakut",
        "turkmen", "uzbek", "gagavuz", "karay", "kirim",
        "yugoslav", "giris sozcuk", "terkip", "kalip",
        "turkceye alinti", "ozgu turkce", "arapca alinti",
        "kultur etkilesimi", "ozturklesme", "karsilikli etkilesim",
        "dünya dillerine", "dilimize giris", "dilimize girdi", "yabancilasma",
        "birbirinden etkilenmesine",
    ],
    8: [
        "guncel sorunlar", "turkcenin kullanimi", "yabanci kelimeler",
        "ozgun turkce", "kirlilik", "sokak dili", "sosyal medya",
        "teknoloji", "internet dili", "kisaltma", "lakap",
        "reklam", "medya", "televizyon", "radyo", "gazete",
        "dil bilinci", "dil bilgisi", "dil sevgisi", "dil bilinci",
        "milli dil", "resmi dil", "standart", "kullanim hatasi",
        "yazim kurali", "noktalama", "buyuk harf", "virgul",
        "iki nokta", "dilimizde", "koruma", "zenginlestirme",
        "yeni kelimeler", "terim", "bilim dili", "teknik terim",
        "ingilizce etkisi", "globallesme", "dil tasfiyesi",
        # "Yabancı kökenli sözcüklere her yerde yer verilmesi" tanımı güncel sorunlar konusu;
        # ses bilgisi sorularının "yabancı kökenli sözcük" ifadesiyle karışmaması için tam yazım.
        "yabanci kokenli sozcuklere",
        "sadelesme hareketi", "turkce gunu", "dil dernekleri",
        "soyleyis bozuklugu", "anlatim bozuklugu", "yabanci sozcuk",
        "karsi karsiya kaldigi sorun", "kullanim sirasinda",
    ],
}

# AÖF ünite başlıkları (varsayılan kurs: İslâm Mezhepleri Tarihi)
UNIT_TITLES = ISLAM_UNIT_TITLES
UNIT_TO_CHAPTERS = ISLAM_UNIT_TO_CHAPTERS
UNIT_KEYWORDS: dict[int, list[str]] = {
    1: [
        "mezhepler tarihi", "tanimi", "amatlari", "fenomenoloji",
        "dalalat", "dal'let", "ittifak", "tefrika", "makalat",
        "ehl-i heva", "ehli heva", "firka", "isimlendirme", "mezhep isim",
        "yapay olarak", "kirtas", "sebe-i furkan", "ehl-i kilife",
        "ehl-i kilfe", "ehl-i kıble", "mezhep isimlerinin",
        "hak ve batil", "hak, hangilerinin batil", "hangi mezheplerin hak",
        "batil oldugunun", "batil olduğunu", "mezhepsel ve",
        "tarihte biraktiklari", "tarihte bıraktıkları",
        # Cumhuriyet döneminde mezhepler tarihi disiplininin gelişimi.
        "gelisimine katkıda",
    ],
    2: [
        "ortaya cikis", "sebepleri", "sosyo-politik", "sosyopolitik",
        "kulturel", "farkli kultur", "ictimai", "ekonomik faktor",
        "psikolojik sebep", "kurtarici bekleme", "yapay olarak urat",
        "din alanindaki farklil", "ortamin izlerini", "ortamın izlerini",
        "din alanındaki farklılaşmaların", "farklılaşmaların birer ürünü",
        # Hz. Ebû Bekir'in ridde ile mücadelesi (s. 28) ve Hz. Osman'ın hilafetinin
        # zayıflaması (s. 29-30) kitabın 2. ünitesinde; 3. üniteden buraya taşındı (2026-12-22).
        "yalancı peygamber", "hilafetinin zayıflaması",
    ],
    3: [
        "harici", "hârici", "haricilik", "hricilik", "ibadiye", "ibâdiye",
        "azraki", "ezarika", "sufri", "necdi", "necd", "behteri",
        "mutezile", "mu'tezile", "mürcie", "murci", "cebriye", "kaderci",
        "gulat", "taberi", "tahkim", "tahkîm", "cemel",
        "kader", "irade", "kulun fiilleri", "tevhid", "adl", "adâlet",
        "teberra", "teberri", "kebir", "kabair", "muhasebi", "muhâsıbî",
        "vâsil", "vasil", "bişr", "bisr", "ibn ebi evv", "abdullah ibad",
        "ibâd", "yasir", "selefîlik", "selefilik", "hadis ehli",
        "tahkime gitmesi", "tahrime", "tahkim olayi", "tahkim olayı",
        "haricilerin", "hariciler", "hâricîler", "hâriciler",
        # Sıffîn'de mushafın mızraklara takılması (Tahkîm) ilk siyasi-itikadi
        # mezhepleşmedir; ridde ve Hz. Osman'ın hilafetinin zayıflaması 2. ünitede.
        "mızrakların ucuna",
    ],
    4: [
        "ehl-i sunnet", "ehlisunnet", "ehl-i sünnet", "esarî", "esari",
        "eş'ari", "esarîyye", "eş'arîyye", "maturidi", "mâtürîdî",
        "gazali", "gazalî", "ibn taymiye", "selefiye", "hadis ehli",
        "imani", "itikad", "akide", "ibn ebi hatim", "ebu hatim",
        "muhasebi", "muhâsıbî", "ibnü'l-vezîr", "vezîr", "nesevi",
        "nesefi", "ebû yûsuf", "ebu yusuf", "hanife", "hânife",
        "hâris", "muhâsıbî", "selefîlik", "selefîye",
        # Ehl-i Sünnet'in hadis kanadı, Eş'arî'nin görüşleri ve mihne: Ehl-i Sünnet bölümü.
        "ashâb-ı hadis", "ashab-ı hadis", "metodik prensipler",
        "eş‘arî’nin görüşlerinden", "eş’arî’nin görüşlerinden", "mihne",
    ],
    # Ünite 5 (Şiîlik I, kitap s. 79-101): Şia'nın doğuşu, imamet, Keysâniyye, Zeydiyye, İsmâiliyye.
    # Ünite 6 (Şiîlik II, kitap s. 102-127): İmâmiyye / İsnâaşeriyye (on iki imam, gaybet, takiyye, ric'at).
    # Sınır data/islam-mezhepleri-tarihi/book_checks.json'daki bölüm-ünite-sayfa eşlemesinden alındı.
    5: [
        "muhammire", "muhammere", "ehl-i beyt", "ehl beyt", "şîa", "şîa’", "şia'", "şiilik", "şiiliğ", "şii ",
        "imamet", "kerbela", "kerbelâ",
        "cemel", "tahkim", "kaysani", "keysani", "muhtar", "zeydi", "zeydiyye",
        "ismail", "ismâil", "ismailiye", "ismailiyye", "ismailî", "gizlilik donemi", "gizlilik",
        "tenasuh", "teberra", "cemel vak", "cemel vaka", "duyular",
        "kader anlayisinda", "kader anlayışında", "cebriyye",
        "firka-i dalle", "fırka-i dâlle", "dalle",
        "karmat", "karamita", "nizari", "nizâr", "mustali", "musta'li", "hafizi", "hâfızî",
        "batini", "bâtinî", "mustazhir", "mustanşir", "fatimi", "fâtımî", "ubeydullah",
        "sübustayn", "zeydiyye, kader",
        # Hz. Ali'nin Tebük'te Medine'de bırakılması: Şia'nın imamet delillerinden.
        "hz. ali'yi ailesine", "tebük", "tebuk",
    ],
    6: [
        "on iki imam", "oniki imam", "isnaaşeriyye", "isnâaşeriyye", "imamiyye", "imâmiyye",
        "caferi", "ca'feri", "takiyye", "takıyye", "gaybet", "gayb", "rec'at", "ricat", "beda",
        "imamlarin masum", "masum", "imamlarin", "müstevlia", "guyumiye", "mut'a",
    ],
    7: [
        "nusayri", "nusayrilik", "durzi", "durzilik", "yezidi",
        "yezidilik", "hamdan kartab", "nüseyri",
    ],
    8: [
        "alevi", "alevilik", "bektaski", "bektesi", "kizilbas",
        "kalender", "rifai", "nakibend", "nakşibend", "baba ishak",
        "saltuk", "demirbas", "yesevi", "haksal",
        "düşkünlük",
    ],
    9: [
        "mehdilik", "babilik", "bahailik", "mukanna", "kayem",
        "subustayn", "gaib imam", "mezkur imam",
        # Mehdilik temelli geç dönem mezhepler: Mehdi kavramı, Ahmedîlik/Kâdiyânîlik,
        # Bâbîlik-Bahâîlik.
        "mehdi terimi", "ahmediyye", "ahmedili", "ahmedilerin",
        "kâdiyân", "kadiyan", "bahâî", "bahai",
    ],
    10: [
        "ihyacilik", "islamcilik", "vehhabi", "selefilik",
        "cemaluddin afgani", "reşid riza", "muvettidi", "hizb ut",
        "muslim kardesler", "diyalog", "fundamental", "cağdaş",
        "ilimlir", "ılımli", "cağdaş islami",
        # "İhyacılık/İslâmcılık" çekimli gelir (ihyacılığın, İslâmcılığın); çağdaş akımların
        # adları, kurucuları ve dergileri.
        "ihyacı", "ihyaci", "islâmcı", "islamcı",
        "ihvân-ı müslimîn", "ihvan-ı müslimin", "müslüman kardeşler",
        "sırât-ı müstakîm", "sırat-ı müstakim", "luther",
        "metinsel modernizm", "tarihselci modernizm", "islam modernizmi",
        "islâmî hareket", "islami hareket", "cemaat-i tebliğ", "diyobendî", "diyobendi",
        "ittihad-ı islâm", "ittihad-ı islam", "efgani",
    ],
}

OSM_UNIT_TITLES = {
    1: "Osmanlı Türkçesi Alfabesi",
    2: "Türkçe Ünlü ve Ünsüzlerin Yazılışı",
    3: "Türkçe Kelimelerin Yapısı, Türkçe Kiplerin ve Edatların Yazılışı",
    4: "Türkçe Ek, Zamir, Zarf ve Sayıların Yazılışı",
    5: "Arapça ve Farsça Kelimelerde Ünlüler ve Yazılışları",
    6: "Arapça Kelimelerin Yapısı",
    7: "Aksâm-ı Seb'a, Mücerred Masdarlar, İsm-i Fâ'il ve İsm-i Mef'ûl",
    8: "Mezîdünfih Masdarlar (I)",
}

OSM_UNIT_TO_CHAPTERS = {i: [i] for i in range(1, 9)}

# Teknik Gelişim (IFS Cloud & Oracle DBA eğitim programı): ünite = bölüm.
# Başlıklar data/teknik-gelistirim/study_plan.json ile aynı olmalı.
TEK_UNIT_TITLES = {
    1: "Program Orientation and IFS Cloud Oracle Architecture",
    2: "Multitenant Database Administration: CDB and PDB",
    3: "Release Lifecycle and Patching: RU, RUR and Upgrades",
    4: "Storage, ASM and Capacity Management",
    5: "RAC and Grid Infrastructure",
    6: "Data Guard, MAA Standards and Failover Operations",
    7: "Application Continuity and Resilience",
    8: "Performance Management and Tuning",
    9: "Monitoring, Alerting and Incident Management",
    10: "Backup, Recovery and Operational Practice",
}
TEK_UNIT_TO_CHAPTERS = {i: [i] for i in range(1, len(TEK_UNIT_TITLES) + 1)}

# Teknik Gelişim'in Türkçe sürümü: aynı defter, kendi bölüm başlıkları.
# Başlıklar data/teknik-gelistirim-tr/study_plan.json ile aynı olmalı.
TEK_TR_UNIT_TITLES = {
    1: "Bölüm 1: Program Oryantasyonu ve IFS Cloud Oracle Altyapı Mimarisi",
    2: "Bölüm 2: Multitenant Veritabanı Yönetimi: CDB ve PDB İzolasyonu",
    3: "Bölüm 3: Sürüm Yaşam Döngüsü, Yama Yönetimi ve Veritabanı Yükseltme",
    4: "Bölüm 4: Depolama Mimarisi, ASM ve Kapasite Yönetimi",
    5: "Bölüm 5: RAC ve Grid Infrastructure Kümeleme Mimarisi",
    6: "Bölüm 6: Data Guard, MAA Standartları ve Felaket Kurtarma Operasyonları",
    7: "Bölüm 7: Uygulama Sürekliliği ve Dayanıklılık Mimarisi",
    8: "Bölüm 8: Performans Yönetimi, Tuning ve Teşhis Araçları",
    9: "Bölüm 9: İzleme, Alarm ve Olay Yönetimi Mimarisi",
    10: "Bölüm 10: Yedekleme, Kurtarma ve Operasyonel Uygulama",
}
TEK_TR_UNIT_TO_CHAPTERS = {i: [i] for i in range(1, len(TEK_TR_UNIT_TITLES) + 1)}

# Osmanlıca soruların çoğu Arap harfli görseldir; ünite her soru için elle
# data/osmanlica-1/past_exams_notes.json'da verilir. Anahtar kelimeler yalnızca yedektir.
OSM_UNIT_KEYWORDS: dict[int, list[str]] = {
    1: ["hareke", "esre", "ötre", "üstün", "tenvin", "şedde", "cezm", "med işaret", "bitiş", "alfabe"],
    2: ["ünlüsünün yazı", "kalın", "ince", "nazal", "kâf-ı nûnî", "okunuşu"],
    3: ["kip", "edat", "ünlem", "çekim eki", "yapım eki"],
    4: ["zarf", "zamir", "çokluk", "çoğul", "rakam", "sayı", "hal ek"],
    5: ["ayın", "hemze", "farsça", "arapça kelime"],
    # 6-8: Arapça kelimenin yapısı, aksam-ı seb'a ve mezidünfih bablar. Soru gövdeleri çoğu
    # zaman görsel kaldığı için bu terimler şıklarda da aranır (classify_unit şıkları 1x sayar).
    6: ["cem'-i mükesser", "cem-i mükesser", "mükesser", "tesniye", "müennes", "müzekker",
        "sülasi", "rubai", "mehmuz", "muzaaf", "mu'tel", "mutel", "evzan", "zaid harf", "zâid harf"],
    7: ["aksam-ı seb", "aksâm-ı seb", "mücerred", "ism-i fa", "ism-i fâ", "ism-i mef",
        "mec'ûl", "mec'ul", "sâlim", "salim"],
    8: ["mezidünfih", "mezîdünfih", "if'âl", "if'al", "if‘âl", "tef'îl", "tef'il",
        "müfâale", "tefâul", "infiâl", "iftiâl", "istif'âl", "fa'lele", "fa’lele"],
}

# slug -> konfigürasyon
COURSE_UNIT_CONFIGS = {
    "islam-mezhepleri-tarihi": {
        "titles": ISLAM_UNIT_TITLES,
        "chapters": ISLAM_UNIT_TO_CHAPTERS,
        "keywords": UNIT_KEYWORDS,  # islam keywords atama sonrası doldurulur
    },
    "turk-dili-1": {
        "titles": TD_UNIT_TITLES,
        "chapters": TD_UNIT_TO_CHAPTERS,
        "keywords": TD_UNIT_KEYWORDS,
    },
    "ataturk-ilkeleri-1": {
        "titles": AIT_UNIT_TITLES,
        "chapters": AIT_UNIT_TO_CHAPTERS,
        "keywords": AIT_UNIT_KEYWORDS,
    },
    "osmanlica-1": {
        "titles": OSM_UNIT_TITLES,
        "chapters": OSM_UNIT_TO_CHAPTERS,
        "keywords": OSM_UNIT_KEYWORDS,
    },
    "teknik-gelistirim": {
        "titles": TEK_UNIT_TITLES,
        "chapters": TEK_UNIT_TO_CHAPTERS,
        "keywords": {},  # bu derste çıkmış sınav yok, ünite eşleştirmesi gerekmiyor
    },
    "teknik-gelistirim-tr": {
        "titles": TEK_TR_UNIT_TITLES,
        "chapters": TEK_TR_UNIT_TO_CHAPTERS,
        "keywords": {},  # bu derste çıkmış sınav yok, ünite eşleştirmesi gerekmiyor
    },
}

# islam UNIT_KEYWORDS ataması (yukarıdaki dict literalinden sonra)
COURSE_UNIT_CONFIGS["islam-mezhepleri-tarihi"]["keywords"] = UNIT_KEYWORDS


def course_unit_cfg(slug: str) -> dict:
    return COURSE_UNIT_CONFIGS.get(slug, COURSE_UNIT_CONFIGS["islam-mezhepleri-tarihi"])


def unit_titles(slug: str) -> dict[int, str]:
    return course_unit_cfg(slug)["titles"]


_BOOK_U2C: dict[str, dict[int, list[int]] | None] = {}


def book_unit_chapters(slug: str) -> dict[int, list[int]] | None:
    """data/<slug>/book_checks.json → ünite → bölüm eşlemesi (kitap sayfalarıyla kontrol edilmiş).

    Kitap kontrolünde her bölümün hangi kitap ünitelerini ve sayfalarını kapsadığı yazılı
    (`chapters[n].uniteler`). Bu dosya varsa elle yazılmış eşlemenin yerine geçer.
    """
    if slug in _BOOK_U2C:
        return _BOOK_U2C[slug]
    path = ROOT / "data" / slug / "book_checks.json"
    out: dict[int, list[int]] | None = None
    if path.exists():
        import json

        try:
            bc = json.loads(path.read_text(encoding="utf-8-sig"))
        except ValueError:
            bc = {}
        m: dict[int, list[int]] = {}
        for key, entry in (bc.get("chapters") or {}).items():
            for u in entry.get("uniteler") or []:
                m.setdefault(int(u), []).append(int(key))
        out = {u: sorted(set(v)) for u, v in m.items()} or None
    _BOOK_U2C[slug] = out
    return out


def unit_to_chapters(slug: str) -> dict[int, list[int]]:
    cfg = course_unit_cfg(slug)["chapters"]
    book = book_unit_chapters(slug) if slug in COURSE_UNIT_CONFIGS else None
    if not book:
        return cfg
    return {u: book.get(u) or cfg.get(u, []) for u in sorted(set(cfg) | set(book))}


def unit_keywords(slug: str) -> dict[int, list[str]]:
    return course_unit_cfg(slug)["keywords"]


# Geriye uyumluluk: varsayılan islam
# Soru gövdesinden anahtar kelime adayları
_STOP = {
    "hangi", "hangilerinin", "asagidakilerden", "asagidaki", "asagidakilerin",
    "hangisi", "hangisidir", "hangisinin", "degildir", "degildir", "saglar",
    "saglamaktadir", "saglanir", "oldugunu", "olduğu", "olan", "olarak",
    "bicimde", "biçimde", "sekilde", "şekilde", "dahil", "disinda", "dışında",
    "birisi", "biri", "ancak", "yalniz", "yalnız", "hepsi", "tumu", "tümü",
    "dogru", "yanlis", "yanlış", "cevap", "soru", "sorusu", "sorulari",
    "mezheplerin", "mezhepleri", "mezhep", "dinin", "din", "islam", "islami",
    "musluman", "müslüman", "muslumanlarin", "toplumun", "toplum",
    "aşağıdakilerden", "aşağıdakiler", "aşağıdaki", "hangisi", "gerektirir",
    "gösterir", "belirtir", "ifade", "etmektedir", "etmek", "olup", "olduğu",
    "olabilir", "olmaktadır", "nasıl", "nasil", "nedir", "niçin", "neden",
    "sebep", "sebepleri", "hususunda", "konusunda", "hakkında", "hakkinda",
}

_TERM_RE = re.compile(
    r"[A-ZÂÎÛ][A-Za-zÂÎÛâîûıİğĞşŞüÜöÖçÇ'’\-]{2,}(?:\s+(?:b\.\s*)?[A-ZÂÎÛ][A-Za-zÂÎÛâîûıİğĞşŞüÜöÖçÇ'’\-]{1,}|"
    r"(?:el-|es-|ez-|ad-|an-|ibnü'|ebû |ebu |abdullah|muhammed|ömer|ali|hüseyin)[A-Za-zÂÎÛâîûıİğĞşŞüÜöÖçÇ'’\-]*)*"
)


def extract_keywords(stem: str, max_n: int = 8) -> list[str]:
    """Soru stem'inden ayırt edici terimler."""
    text = re.sub(r"\s+", " ", stem or "").strip()
    found: list[str] = []
    seen: set[str] = set()

    def add(term: str) -> None:
        term = term.strip(" .,:;()[]\"'’‘")
        if len(term) < 4:
            return
        key = fold(term)
        if key in seen or key in _STOP or any(fold(s) == key for s in _STOP):
            return
        # 2 kelime veya daha azsa ve stopword içeriyorsa atla
        words = term.split()
        if len(words) == 1 and key in _STOP:
            return
        seen.add(key)
        found.append(term)

    # bilinen terimler (regex)
    for m in re.finditer(
        r"(Mu['‘’]?tezile|Haric[iî]lik|Hariciler|Mürci[eê]|Mürcie|Eş['‘’]?arî[yi]e?"
        r"|Eş['‘’]?arî|Mâtürîdî|Maturidi|Muhâsıbî|Muhasebî|Vâsıl|Bişr|Muhammire"
        r"|Zeydiyye|İsmail[iî]ye|Karmat|Ehl-i Sünnet|Ehl-i Beyt|Ehl-i Kıble"
        r"|Ehl-i K[bı]le|Makâlât|Makalat|Tefrika|İttifak|Dalâlet|Dal'let"
        r"|Tahk[iî]m|Cemel|Kerbela|Kerbela|Mürcie|Selefîlik|Selefîye"
        r"|Abdullah b\.? ?İbâd|İbâdiyye|İbadiyye|Ebû Hânim|Mâtürîdî"
        r"|İbnü['’]?l-Vezîr|Hâris|Muhâsıbî|Tenâsüh|Teberâ|Teberra"
        r"|Adl|Adâlet|Tevh[idı]|Nass|Gizlilik|Cebriyye|Makâlâtü)",
        text,
    ):
        add(m.group(0))

    for m in _TERM_RE.finditer(text):
        add(m.group(0))

    return found[:max_n]


def classify_unit(stem: str, options_text: str = "", slug: str = "islam-mezhepleri-tarihi") -> tuple[int | None, dict[int, int]]:
    """Soruyu AÖF ünitesine eşler. (best_unit, scores).

    Stem (soru gövdesi) 3x, seçenekler 1x ağırlıkta; aksi halde doğru cevap
    metnindeki anahtar kelimeler (ör. Boğazlar) üniteyi şaşırtır.
    """
    scores: dict[int, int] = {}
    stems = fold(stem or "")
    opts = fold(options_text or "")
    for unit, keys in unit_keywords(slug).items():
        s = 0
        for k in keys:
            kf = fold(k)
            if not kf:
                continue
            w = 3 if len(kf) > 8 else 2
            if kf in stems:
                s += w * 3
            if kf in opts:
                s += w
        if s:
            scores[unit] = s
    if not scores:
        return None, scores
    best = max(scores, key=scores.get)
    if scores[best] < 2:
        return None, scores
    return best, scores


def load_past_exams(slug: str) -> list[dict]:
    path = ROOT / "data" / slug / "past_exams.json"
    if not path.exists():
        return []
    import json

    return json.loads(path.read_text(encoding="utf-8-sig"))


# AÖF ara sınavı tek oturumluk (20 soruluk) kitapçıkta soruları ünite sırasıyla dizer. Anahtar
# kelime sınıflandırıcısı bu sırayı çoğunlukla tutturur; tutturduğu kitapçıkta sıradan sapan ve
# sınıflandırılamayan sorular sıraya en az maliyetle uyan üniteye taşınır (unit_source="order").
# Birden çok kitapçığın birleştiği 40-60 soruluk dosyalarda sıra yoktur; onlara dokunulmaz.
# Final ve yaz okulu kitapçıkları da sırayı tutmaz: elle etiketlere karşı ölçümde (2026-12-22)
# sıra kuralının taşıdığı 111 etiketin 84'ü yanlıştı (vizede 88'de 34). O oturumlarda
# sınıflandırılamayan soru ünitesiz kalır ve `unit_report.py --strict` onu gösterir.
# Elle verilen ünite (manual) sabit noktadır: değişmez, komşu soruların ünitesini sınırlar.
ORDER_MAX_QUESTIONS = 25
ORDER_MIN_MONOTONE = 0.75
ORDER_EXAMS = ("vize",)


def _monotone_share(units: list[int | None]) -> float:
    seq = [u for u in units if u]
    if len(seq) < 6:
        return 0.0
    pairs = list(zip(seq, seq[1:]))
    return sum(1 for a, b in pairs if b >= a) / len(pairs)


def order_units(rows: list[dict], max_unit: int) -> list[int | None]:
    """Sıra kısıtıyla (ünite numarası soru sırasıyla azalmaz) en az maliyetli ünite dizisi.

    Maliyet: sınıflandırılmış soruda 1 - skor(u)/en_iyi_skor, sınıflandırılamayanda 0. Eşitlikte
    sınıflandırıcının kendi seçimi, o da yoksa küçük ünite tercih edilir. `manual` satır yalnız
    kendi ünitesini alabilir; elle verilen üniteler azalan sırada olmamalıdır (`_apply_order` denetler).
    """
    n = len(rows)
    units = list(range(1, max_unit + 1))
    INF = float("inf")

    def cost(r: dict, u: int) -> float:
        if r.get("unit_source") == "manual":
            return 0.0 if u == r["unit"] else INF
        sc = r.get("unit_scores") or {}
        if not sc or not r.get("unit"):
            return 0.0
        best = max(sc.values())
        return 1.0 - sc.get(u, 0) / best + (0 if u == r["unit"] else 1e-6)

    dp = [[INF] * len(units) for _ in range(n)]
    back = [[0] * len(units) for _ in range(n)]
    for j, u in enumerate(units):
        dp[0][j] = cost(rows[0], u) + j * 1e-9
    for i in range(1, n):
        bi, bv = 0, INF
        for j, u in enumerate(units):
            if dp[i - 1][j] < bv:
                bi, bv = j, dp[i - 1][j]
            dp[i][j] = bv + cost(rows[i], u) + j * 1e-9
            back[i][j] = bi
    j = min(range(len(units)), key=lambda k: dp[n - 1][k])
    out: list[int | None] = [None] * n
    for i in range(n - 1, -1, -1):
        out[i] = units[j]
        j = back[i][j]
    return out


def _apply_order(rows: list[dict], slug: str, exam: str = "vize") -> None:
    if exam not in ORDER_EXAMS or not rows or len(rows) > ORDER_MAX_QUESTIONS:
        return
    pins = [r["unit"] for r in rows if r.get("unit_source") == "manual"]
    if any(b < a for a, b in zip(pins, pins[1:])):  # kitapçık sırayı tutmuyor
        return
    if _monotone_share([r.get("unit") for r in rows]) < ORDER_MIN_MONOTONE:
        return
    max_unit = max(unit_titles(slug)) if unit_titles(slug) else 0
    if not max_unit:
        return
    titles = unit_titles(slug)
    chapters = unit_to_chapters(slug)
    for r, u in zip(rows, order_units(rows, max_unit)):
        if u != r.get("unit"):
            r["unit_keyword"] = r.get("unit")
            r["unit"] = u
            r["unit_source"] = "order"
            r["unitTitle"] = titles.get(u)
            r["chapters"] = list(chapters.get(u, []))


def annotate_questions(slug: str) -> list[dict]:
    """past_exams.json sorularına unit + keywords ekler."""
    exams = load_past_exams(slug)
    titles = unit_titles(slug)
    chapters = unit_to_chapters(slug)
    out = []
    for exam in exams:
        rows = []
        for i, q in enumerate(exam.get("questions") or [], 1):
            stem = q.get("stem") or q.get("question") or ""
            opts = " ".join(o.get("text", "") for o in q.get("options") or [])
            unit, scores = classify_unit(stem, opts, slug=slug)
            source = "keywords" if unit else None
            if q.get("unit"):  # elle verilmiş ünite (ör. Osmanlıca) tahminden önce gelir
                unit = q["unit"]
                source = "manual"
            kws = extract_keywords(stem)
            rows.append(
                {
                    **q,
                    "index": i,
                    "stem": stem,
                    "unit": unit,
                    "unitTitle": titles.get(unit) if unit else None,
                    "chapters": list(chapters.get(unit, [])) if unit else [],
                    "unit_scores": scores,
                    "unit_source": source,
                    "keywords": kws,
                }
            )
        _apply_order(rows, slug, exam.get("exam") or "vize")
        out.append({**exam, "questions": rows})
    return out


def unit_coverage(slug: str) -> dict[int, dict]:
    """Ünite başına soru sayısı, yıllar, anahtar kelimeler."""
    titles = unit_titles(slug)
    chapters = unit_to_chapters(slug)
    cov: dict[int, dict] = {}
    for exam in annotate_questions(slug):
        year = exam.get("year") or exam.get("exam_id", "")
        for q in exam.get("questions") or []:
            u = q.get("unit")
            if not u:
                continue
            row = cov.setdefault(u, {"unit": u, "title": titles.get(u, f"Ünite {u}"), "count": 0, "years": set(), "keywords": set(), "samples": []})
            row["count"] += 1
            if year:
                row["years"].add(year)
            for k in q.get("keywords") or []:
                row["keywords"].add(k)
            if len(row["samples"]) < 3:
                row["samples"].append(q.get("stem", "")[:120])
    for u, row in cov.items():
        row["years"] = sorted(row["years"])
        row["keywords"] = sorted(row["keywords"], key=str.lower)[:20]
        row["chapters"] = chapters.get(u, [])
    return cov


if __name__ == "__main__":
    import sys as _sys

    slug = _sys.argv[1] if len(_sys.argv) > 1 else "islam-mezhepleri-tarihi"
    cov = unit_coverage(slug)
    total = sum(c["count"] for c in cov.values())
    print(f"{slug}: {total} labeled / units={len(cov)}")
    for u in sorted(cov):
        c = cov[u]
        print(f"U{u:02d} n={c['count']} years={c['years']} ch={c['chapters']}")
        print(f"   kw={c['keywords'][:8]}")
