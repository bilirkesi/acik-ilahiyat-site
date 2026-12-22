# Açık İlahiyat: çizgi roman şeritlerini Gemini 3.1 Flash TTS ile iki sesli MP3'e çevirir, sonra kayıtları yazıya döküp metinle karşılaştırır.
# Colab hücresinde çalıştır. Ücretsiz yol: AI Studio'dan alınan Gemini API anahtarını Colab'ın Gizli değişkenlerine (anahtar simgesi)
# GEMINI_API_KEY adıyla ekle ve not defteri erişimini aç; betik onu bulursa Gemini API ücretsiz katmanını kullanır.
# Anahtar yoksa Vertex AI'a döner: os.environ["CZ_PROJECT"] = "<faturalı, Vertex AI açık proje>" (yoksa gcloud projesi),
# os.environ["CZ_SLUG"] = "<ders>" (varsayılan ataturk-ilkeleri-1), isteğe bağlı os.environ["CZ_UNIT"] = "<ünite>".
# Her balon tek sesli ayrı istekle okunur: çok konuşmacılı istek Nuri'yi de kadın sesiyle okuyordu (PR #86).
# Çıktı: Drive klasörü acik-ilahiyat-cizgi-ses-<ders> (CZ_FOLDER ile değişir; u<ünite>-s<şerit>.mp3 + ses.json) -> scripts/cizgi_ses_ekle.py
# Kota/kesinti ile yarım kalan koşuda aynı hücre tekrar çalıştırılır: Drive'da ses.json'u olan şerit üretilmez,
# böylece kota yeniden s1/s2'ye harcanmaz (her koşu öncesi Drive'daki ses.json ve atlanan MP3'ler inilir).
import json, os, re, subprocess, sys, time, urllib.request, wave
from google.colab import auth
auth.authenticate_user()
from google import genai
from google.genai import types

KEY = os.environ.get("GEMINI_API_KEY")
if not KEY:
    try:
        from google.colab import userdata
        KEY = userdata.get("GEMINI_API_KEY")
    except Exception:
        KEY = None
if KEY:
    print("Gemini API anahtarı (AI Studio, ücretsiz katman)")
    client = genai.Client(api_key=KEY)
else:
    PID = os.environ.get("CZ_PROJECT") or subprocess.run(["gcloud", "config", "get-value", "project"], capture_output=True, text=True).stdout.strip()
    print("Vertex AI projesi (faturalı):", PID)
    client = genai.Client(vertexai=True, project=PID, location="global")
MODEL = "gemini-3.1-flash-tts-preview"
VOICE = {"Defne": "Leda", "Nuri": "Charon", "Kerem": "Puck", "Kâtip": "Algieba"}
STYLE = {"Defne": "Bu Türkçe cümleyi meraklı, canlı, sıcak bir genç kadın öğrenci gibi doğal biçimde seslendir:",
         "Nuri": "Bu Türkçe cümleyi sakin, bilge, gülümseyerek anlatan yaşlı bir erkek arşivci gibi doğal biçimde seslendir:",
         "Kerem": "Bu Türkçe cümleyi meraklı, neşeli bir genç erkek öğrenci gibi doğal biçimde seslendir:",
         "Kâtip": "Bu Türkçe cümleyi neşeli, babacan, yaşlı bir Osmanlı kâtibi gibi doğal biçimde seslendir:"}
SLUG = os.environ.get("CZ_SLUG", "ataturk-ilkeleri-1")
UNIT = os.environ.get("CZ_UNIT")
src = json.load(urllib.request.urlopen(f"https://raw.githubusercontent.com/bilirkesi/acik-ilahiyat-site/main/data/{SLUG}/cizgi.json"))
OUT = "/content/cz"
os.makedirs(OUT, exist_ok=True)
from googleapiclient.discovery import build as gbuild
from googleapiclient.http import MediaFileUpload
gd = gbuild("drive", "v3")
# Ders başına ayrı klasör: ortak klasörde başka dersin aynı ünite numaralı ses.json'u yeni şeritleri "zaten var" diye atlatıyordu.
FNAME = os.environ.get("CZ_FOLDER") or f"acik-ilahiyat-cizgi-ses-{SLUG}"
q = f"name='{FNAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false"
fl = gd.files().list(q=q, fields="files(id)").execute()["files"]
FOLDER = fl[0]["id"] if fl else gd.files().create(body={"name": FNAME, "mimeType": "application/vnd.google-apps.folder"}, fields="id").execute()["id"]
def dl(name):
    """Drive'daki dosyayı /content/cz altına indir; yoksa False (yerden devam için)."""
    got = gd.files().list(q=f"name='{name}' and '{FOLDER}' in parents and trashed=false", fields="files(id)").execute()["files"]
    if not got:
        return False
    with open(f"{OUT}/{name}", "wb") as f:
        f.write(gd.files().get_media(fileId=got[0]["id"]).execute())
    return True
def up(path, mime):
    name = os.path.basename(path)
    old = gd.files().list(q=f"name='{name}' and '{FOLDER}' in parents and trashed=false", fields="files(id)").execute()["files"]
    m = MediaFileUpload(path, mimetype=mime)
    if old:
        gd.files().update(fileId=old[0]["id"], media_body=m).execute()
    else:
        gd.files().create(body={"name": name, "parents": [FOLDER]}, media_body=m, fields="id").execute()

def vc(name):
    return types.VoiceConfig(prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=VOICE[name]))

# Balonlardaki Arap harfli yazım (Osmanlıca harf örnekleri) okunmaz: Türkçe adı zaten yanında yazar.
ARAP = re.compile(r"\s*[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+")


def spoken(line):
    return ARAP.sub("", re.sub(r"[\[\]]", "", line)).replace("()", "").strip()


def tts1(who, line):
    text = STYLE[who] + "\n\n" + spoken(line)
    sc = types.SpeechConfig(voice_config=vc(who))
    for a in range(6):
        try:
            r = client.models.generate_content(model=MODEL, contents=text, config=types.GenerateContentConfig(
                response_modalities=["AUDIO"], speech_config=sc))
            return r.candidates[0].content.parts[0].inline_data.data
        except Exception as e:
            msg = str(e)
            print("  tekrar:", msg[:120])
            # Ücretsiz katmanın dakikalık sınırı dolunca bir dakika bekle; günlük sınır dolarsa ertesi gün CZ_UNIT ile kalan üniteden devam et.
            time.sleep(60 if ("429" in msg or "RESOURCE_EXHAUSTED" in msg) else 10 * (a + 1))
    raise RuntimeError("TTS başarısız")

def tts(lines):
    small = b"\0\0" * int(24000 * 0.35)
    return small.join(tts1(k, t) for k, t in lines)

meta = {"model": MODEL, "voices": VOICE, "units": {}}
if dl("ses.json"):
    try:
        meta["units"] = json.load(open(f"{OUT}/ses.json", encoding="utf-8")).get("units", {})
        print("önceki koşudan:", {u: list(v) for u, v in meta["units"].items()})
    except Exception as e:
        print("önceki ses.json okunamadı, yeniden başlanıyor:", e)
for u in src["uniteler"]:
    if UNIT and str(u["unite"]) != UNIT:
        continue
    for s in u["seritler"]:
        base = f"u{u['unite']}-s{s['id']}"
        if str(s["id"]) in meta["units"].get(str(u["unite"]), {}) and dl(f"{base}.mp3"):
            print(base, "zaten Drive'da, atlandı")
            continue
        pcm, starts = b"", []
        gap = b"\0\0" * int(24000 * 0.6)
        for i, p in enumerate(s["paneller"]):
            starts.append(round(len(pcm) / 48000, 2))
            pcm += tts([(b["kim"], b["metin"]) for b in p["balon"]]) + gap
            print(f"ünite {u['unite']} şerit {s['id']} panel {i + 1}: {len(' '.join(b['metin'] for b in p['balon']))} harf, {round(len(pcm) / 48000 - starts[-1] - 0.6, 1)} sn")
        with wave.open(f"/content/cz/{base}.wav", "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(pcm)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"/content/cz/{base}.wav", "-af", "loudnorm=I=-16:TP=-1.5",
                        "-ac", "1", "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "48k", f"{OUT}/{base}.mp3"], check=True)
        meta["units"].setdefault(str(u["unite"]), {})[str(s["id"])] = {"file": f"{base}.mp3", "duration": round(len(pcm) / 48000, 1), "panels": starts}
        json.dump(meta, open(f"{OUT}/ses.json", "w"), ensure_ascii=False, indent=1)
        up(f"{OUT}/{base}.mp3", "audio/mpeg"); up(f"{OUT}/ses.json", "application/json")
        print(base, "Drive'a yüklendi", meta["units"][str(u["unite"])][str(s["id"])]["duration"], "sn")
print("BİTTİ", "Drive klasörü:", FNAME, FOLDER)

# Kontrol: her şerit kaydını gemini-2.5-flash ile yazıya döker ve metinle karşılaştırır (CZ_CHECK=0 kapatır).
# Uyarı verir: döküm uzunluğu metinden %15'ten fazla saparsa (eksik/fazla okuma) ya da stil talimatı sesli okunmuşsa.
if os.environ.get("CZ_CHECK", "1") != "0":
    import difflib
    def words(t):
        return re.findall(r"\w+", t.lower())
    for u in src["uniteler"]:
        if UNIT and str(u["unite"]) != UNIT:
            continue
        for s in u["seritler"]:
            base = f"u{u['unite']}-s{s['id']}"
            r = client.models.generate_content(model="gemini-2.5-flash", contents=[
                types.Part.from_bytes(data=open(f"{OUT}/{base}.mp3", "rb").read(), mime_type="audio/mpeg"),
                "Bu Türkçe ses kaydını kelimesi kelimesine yazıya dök. Yalnızca dökümü ver."])
            got = r.text.strip()
            exp = " ".join(spoken(b["metin"]) for p in s["paneller"] for b in p["balon"])
            sim = difflib.SequenceMatcher(None, words(exp), words(got), autojunk=False).ratio()
            leak = [w for w in ("seslendir", "doğal biçimde", "gibi doğal") if w in got.lower()]
            off = abs(len(got) - len(exp)) / max(len(exp), 1) > 0.15
            print(base, "sözcük benzerliği", round(sim, 2), "uzunluk", len(exp), "->", len(got), "UYARI" if (leak or off) else "tamam", leak or "")
            if leak or off:
                print("  döküm:", got[:1200])
    print("KONTROL BİTTİ")
