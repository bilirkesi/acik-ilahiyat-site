# Açık İlahiyat: çizgi roman şeritlerini Gemini 3.1 Flash TTS ile iki sesli MP3'e çevirir.
# Colab hücresinde çalıştır: os.environ["CZ_PROJECT"] = "<faturalı, Vertex AI açık proje>" (yoksa gcloud projesi).
# Çıktı: Drive klasörü acik-ilahiyat-cizgi-ses (u<ünite>-s<şerit>.mp3 + ses.json) -> scripts/cizgi_ses_ekle.py
import json, os, re, subprocess, sys, time, urllib.request, wave
from google.colab import auth
auth.authenticate_user()
from google import genai
from google.genai import types

PID = os.environ.get("CZ_PROJECT") or subprocess.run(["gcloud", "config", "get-value", "project"], capture_output=True, text=True).stdout.strip()
print("proje:", PID)
client = genai.Client(vertexai=True, project=PID, location="global")
MODEL = "gemini-3.1-flash-tts-preview"
VOICE = {"Defne": "Leda", "Nuri": "Charon"}
STYLE = "Aşağıdaki Türkçe sohbeti doğal, akıcı ve sıcak bir sesli kitap gibi seslendir; Defne meraklı, canlı bir genç öğrenci, Nuri sakin, bilge, gülümseyerek anlatan yaşlı bir arşivci:"
SLUG = "ataturk-ilkeleri-1"
src = json.load(urllib.request.urlopen(f"https://raw.githubusercontent.com/bilirkesi/acik-ilahiyat-site/main/data/{SLUG}/cizgi.json"))
OUT = "/content/cz"
os.makedirs(OUT, exist_ok=True)
from googleapiclient.discovery import build as gbuild
from googleapiclient.http import MediaFileUpload
gd = gbuild("drive", "v3")
q = "name='acik-ilahiyat-cizgi-ses' and mimeType='application/vnd.google-apps.folder' and trashed=false"
fl = gd.files().list(q=q, fields="files(id)").execute()["files"]
FOLDER = fl[0]["id"] if fl else gd.files().create(body={"name": "acik-ilahiyat-cizgi-ses", "mimeType": "application/vnd.google-apps.folder"}, fields="id").execute()["id"]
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

def tts(lines):
    who = sorted({k for k, _ in lines})
    text = STYLE + "\n\n" + "\n".join(k + ": " + re.sub(r"[\[\]]", "", t) for k, t in lines)
    if len(who) == 2:
        sc = types.SpeechConfig(multi_speaker_voice_config=types.MultiSpeakerVoiceConfig(speaker_voice_configs=[
            types.SpeakerVoiceConfig(speaker=k, voice_config=vc(k)) for k in who]))
    else:
        sc = types.SpeechConfig(voice_config=vc(who[0]))
    for a in range(6):
        try:
            r = client.models.generate_content(model=MODEL, contents=text, config=types.GenerateContentConfig(
                response_modalities=["AUDIO"], speech_config=sc))
            return r.candidates[0].content.parts[0].inline_data.data
        except Exception as e:
            print("  tekrar:", str(e)[:120]); time.sleep(10 * (a + 1))
    raise RuntimeError("TTS başarısız")

meta = {"model": MODEL, "voices": VOICE, "units": {}}
for u in src["uniteler"]:
    for s in u["seritler"]:
        pcm, starts = b"", []
        gap = b"\0\0" * int(24000 * 0.6)
        for i, p in enumerate(s["paneller"]):
            starts.append(round(len(pcm) / 48000, 2))
            pcm += tts([(b["kim"], b["metin"]) for b in p["balon"]]) + gap
            print(f"ünite {u['unite']} şerit {s['id']} panel {i + 1}: {len(' '.join(b['metin'] for b in p['balon']))} harf, {round(len(pcm) / 48000 - starts[-1] - 0.6, 1)} sn")
        base = f"u{u['unite']}-s{s['id']}"
        with wave.open(f"/content/cz/{base}.wav", "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(pcm)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"/content/cz/{base}.wav", "-af", "loudnorm=I=-16:TP=-1.5",
                        "-ac", "1", "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "48k", f"{OUT}/{base}.mp3"], check=True)
        meta["units"].setdefault(str(u["unite"]), {})[str(s["id"])] = {"file": f"{base}.mp3", "duration": round(len(pcm) / 48000, 1), "panels": starts}
        json.dump(meta, open(f"{OUT}/ses.json", "w"), ensure_ascii=False, indent=1)
        up(f"{OUT}/{base}.mp3", "audio/mpeg"); up(f"{OUT}/ses.json", "application/json")
        print(base, "Drive'a yüklendi", meta["units"][str(u["unite"])][str(s["id"])]["duration"], "sn")
print("BİTTİ", "Drive klasörü: acik-ilahiyat-cizgi-ses", FOLDER)
