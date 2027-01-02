"""Çizgi roman şeritlerini API'siz, yerelde seslendirir (Chatterbox Multilingual, MIT lisanslı açık model).

Ücretli ya da anahtarlı bir servise istek gitmez: model bir kez Hugging Face'ten iner, sonra her şey bu makinede çalışır.
Her karakterin sesi, eski bir kayıttan kesilen 10-15 sn'lik örnekten taklit edilir (--ref Defne=defne.wav).
Sayılar, yıllar, Roma rakamları ve "Hz.", "b." kısaltmaları okunuşa çevrilir: model rakamları okuyamıyor.
Çıktı klasörü cizgi_ses_colab.py ile aynı biçimde: u<ünite>-s<şerit>.mp3 + ses.json -> scripts/cizgi_ses_ekle.py

Kurulum (ayrı sanal ortam önerilir; CPU yeter, 4 çekirdekte gerçek sürenin ~4 katı):
    pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu && pip install chatterbox-tts
    pip install faster-whisper   # yalnız --kontrol için
Kullanım:
    python scripts/cizgi_ses_yerel.py <slug> <ünite[,ünite]> <çıktı klasörü> --ref Defne=a.wav --ref Nuri=b.wav [--kontrol]
Yarıda kalırsa aynı komut, ses.json'da olan şeritleri atlayarak devam eder. --kontrol her şeridi faster-whisper ile
yazıya döker ve metinle karşılaştırır (benzerlik < 0,8 ya da uzunluk farkı > %15 ise UYARI); sessizliklerdeki gürültü
tabanını ve konuşma sonundaki mırıltı kuyruğunu da ölçer (ses_sorunlari). Herhangi bir UYARI'da çıkış kodu 1'dir.
"""
from __future__ import annotations

import argparse
import difflib
import json
import re
import subprocess
import time
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SR = 24000

BIRLER = ["", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"]
ONLAR = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"]
SIRA = {"bir": "birinci", "iki": "ikinci", "üç": "üçüncü", "dört": "dördüncü", "beş": "beşinci", "altı": "altıncı",
        "yedi": "yedinci", "sekiz": "sekizinci", "dokuz": "dokuzuncu", "on": "onuncu", "yirmi": "yirminci",
        "otuz": "otuzuncu", "kırk": "kırkıncı", "elli": "ellinci", "altmış": "altmışıncı", "yetmiş": "yetmişinci",
        "seksen": "sekseninci", "doksan": "doksanıncı", "yüz": "yüzüncü", "bin": "bininci"}
ROMA = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9, "X": 10}
ARAP = re.compile(r"\s*[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+")
BUYUK = "A-ZÂÎÛÇĞİÖŞÜ"
# Modelin yanlış okuduğu kelimeler için TTS'e giden yazım (balon metni değişmez). Her satır Chatterbox ve
# faster-whisper ile denendi: "İshak" -> "İşhak", "ictihat" -> "iktihat", "özlü" -> "özcü/özgü", "fiil" -> "fi" okunuyordu.
TELAFFUZ = [
    (r"\bİshak", "İs hak"),
    (r"\b([iİ])ctihat", r"\1çtihat"),
    (r"\bözlü\b", "öz lü"),
    (r"\b([fF])iil", r"\1îil"),
    (r"\b([fF])â'il", r"\1â il"),
    (r"\b([mM])ef'ûl", r"\1ef ûl"),
    (r"\b([eE])f'al'", r"\1fal'"),
]


def sayi(n: int) -> str:
    """0-999999 arası sayının Türkçe okunuşu: 1240 -> 'bin iki yüz kırk'."""
    if n == 0:
        return "sıfır"
    out = []
    if n >= 1000:
        k = n // 1000
        out.append("bin" if k == 1 else sayi(k) + " bin")
        n %= 1000
    if n >= 100:
        h = n // 100
        out.append("yüz" if h == 1 else BIRLER[h] + " yüz")
        n %= 100
    if n >= 10:
        out.append(ONLAR[n // 10])
        n %= 10
    if n:
        out.append(BIRLER[n])
    return " ".join(out)


def sira(n: int) -> str:
    """Sıra sayısı: 15 -> 'on beşinci'."""
    w = sayi(n).split()
    w[-1] = SIRA[w[-1]]
    return " ".join(w)


def buyuk_harf(w: str) -> str:
    return ("İ" + w[1:]) if w[:1] == "i" else w[:1].upper() + w[1:]


def okunus(t: str) -> str:
    """Balon metnini TTS'in doğru okuyacağı biçime çevirir (rakam, Roma rakamı, kısaltma, parantez, tire)."""
    t = ARAP.sub("", re.sub(r"[\[\]]", "", t)).replace("()", "")
    t = re.sub(r"\bHz\.\s*", "Hazreti ", t)
    t = re.sub(rf"\bb\.\s+(?=[{BUYUK}])", "bin ", t)
    t = re.sub(rf"\b(I{{1,3}}|IV|VI{{0,3}}|IX|X)\.\s+(?=[{BUYUK}])", lambda m: buyuk_harf(sira(ROMA[m.group(1)])) + " ", t)
    t = re.sub(r"\((\d{3,4})\s*-\s*(\d{3,4})\)", r", \1 ile \2,", t)
    t = re.sub(r"\b(\d{3,4})\s*-\s*(\d{3,4})\b", r"\1 ile \2", t)
    t = re.sub(r"\b(\d+)\.(?=\s+[a-zçğıöşü])", lambda m: sira(int(m.group(1))), t)
    t = re.sub(r"\b(\d+)'(\w+)", lambda m: sayi(int(m.group(1))) + m.group(2), t)
    t = re.sub(r"\d+", lambda m: sayi(int(m.group())), t)
    t = t.replace("(", ", ").replace(")", ",")
    t = re.sub(r"(?<=\w)-(?=\w)", " ", t)
    t = re.sub(r"\s*,\s*,", ",", t)
    t = re.sub(r",\s*([:.;])", r"\1", t)
    t = re.sub(r"\s+,", ",", t)
    for kalip, yazim in TELAFFUZ:
        t = re.sub(kalip, yazim, t)
    return re.sub(r"\s{2,}", " ", t).strip()


def parcala(t: str, sinir: int = 120) -> list[str]:
    """Uzun balonu cümle sınırlarından böler: model uzun girdide sonu yutabiliyor."""
    if len(t) <= sinir:
        return [t]
    parts, cur = [], ""
    for s in re.split(r"(?<=[.!?;:])\s+", t):
        if cur and len(cur) + len(s) > sinir:
            parts.append(cur)
            cur = s
        else:
            cur = (cur + " " + s).strip()
    return parts + ([cur] if cur else [])


def uret(slug: str, units: set[str], out: Path, refs: dict[str, str]) -> None:
    import numpy as np
    import torch
    import torchaudio
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS

    torch.manual_seed(7)
    src = json.loads((ROOT / "data" / slug / "cizgi.json").read_text(encoding="utf-8"))
    model = ChatterboxMultilingualTTS.from_pretrained(device="cuda" if torch.cuda.is_available() else "cpu")
    conds = {}
    for who, path in refs.items():
        model.prepare_conditionals(path)
        conds[who] = model.conds

    def sessizlik(sn: float):
        return np.zeros(int(SR * sn), np.float32)

    def soyle(who: str, metin: str):
        model.conds = conds[who]
        parts = []
        for i, c in enumerate(parcala(okunus(metin))):
            best = None
            for _ in range(4):
                w = model.generate(c, language_id="tr")
                if model.sr != SR:
                    w = torchaudio.functional.resample(w, model.sr, SR)
                w = w.squeeze(0).cpu().numpy().astype(np.float32)
                if best is None or len(w) < len(best):
                    best = w
                # Konuşma ~14 harf/sn; çok uzun çıktı sonda anlamsız mırıltı demektir, yeniden üret.
                if len(w) / SR <= max(3.0, len(c) / 14 * 1.6):
                    break
                print("  uzun çıktı, yeniden:", round(len(w) / SR, 1), "sn,", len(c), "harf", flush=True)
            if i:
                parts.append(sessizlik(0.2))
            parts.append(best)
        return np.concatenate(parts)

    out.mkdir(parents=True, exist_ok=True)
    metaf = out / "ses.json"
    meta = json.loads(metaf.read_text(encoding="utf-8")) if metaf.exists() else {
        "model": "Chatterbox Multilingual (Resemble AI, MIT)", "voices": {k: f"Chatterbox ({k} örneği)" for k in refs},
        "kaynak": "Chatterbox açık kaynak TTS", "units": {}}
    for u in src["uniteler"]:
        if str(u["unite"]) not in units:
            continue
        for s in u["seritler"]:
            base = f"u{u['unite']}-s{s['id']}"
            if str(s["id"]) in meta["units"].get(str(u["unite"]), {}):
                print(base, "zaten var, atlandı")
                continue
            t0, pcm, starts, n = time.time(), [], [], 0
            for p in s["paneller"]:
                starts.append(round(n / SR, 2))
                for j, b in enumerate(p["balon"]):
                    seg = ([sessizlik(0.35)] if j else []) + [soyle(b["kim"], b["metin"])]
                    pcm += seg
                    n += sum(len(x) for x in seg)
                pcm.append(sessizlik(0.6))
                n += len(pcm[-1])
            x = np.clip(np.concatenate(pcm), -1, 1)
            wav_path = out / f"{base}.wav"
            with wave.open(str(wav_path), "wb") as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(SR)
                w.writeframes((x * 32767).astype(np.int16).tobytes())
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav_path), "-af", "loudnorm=I=-16:TP=-1.5",
                            "-ac", "1", "-ar", str(SR), "-c:a", "libmp3lame", "-b:a", "48k", str(out / f"{base}.mp3")], check=True)
            meta["units"].setdefault(str(u["unite"]), {})[str(s["id"])] = {
                "file": f"{base}.mp3", "duration": round(n / SR, 1), "panels": starts}
            metaf.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
            print(base, "bitti:", round(n / SR, 1), "sn ses,", round(time.time() - t0), "sn", flush=True)


# Gürültü denetimi (Osmanlıca Ü7'de beş düzeltme turu gerektiren iki sorun). 10 ms'lik çerçeve dBFS değerleri üzerinde:
# - Üretimin koyduğu tam sessizlikler (balonlar arası 0,35, paneller arası 0,6 sn) temiz kayıtta -90 dB civarındadır;
#   gürültülü kayıtta -75 dB civarına çıkar. -60 dB altındaki bütün çerçevelerin ortancası GURULTU_TABAN'dan yüksekse UYARI.
# - Konuşma bitip sessizlik başlamadan önce -60..-38 dB bandında 0,3 sn'den uzun kalan kısım modelin mırıltı kuyruğudur
#   (temiz kayıtlarda en çok 0,2 sn). Eşikler Ü7 şerit 1-5'in ilk (gürültülü) ve son (temiz) kayıtlarıyla ayarlandı.
SESSIZ_DB, KUYRUK_UST_DB, GURULTU_TABAN, KUYRUK_CERCEVE = -60.0, -38.0, -85.0, 30


def ses_sorunlari(db: list[float]) -> list[str]:
    """10 ms çerçeve dBFS listesinden gürültü tabanı ve mırıltı kuyruğu uyarıları (boş liste = temiz)."""
    out, runs, start = [], [], None
    for i, v in enumerate(list(db) + [0.0]):
        if v < SESSIZ_DB and start is None:
            start = i
        elif v >= SESSIZ_DB and start is not None:
            if i - start >= 30:
                runs.append((start, i))
            start = None
    quiet = sorted(v for v in db if v < SESSIZ_DB)
    if quiet and quiet[len(quiet) // 2] > GURULTU_TABAN:
        out.append(f"sessiz aralıklarda gürültü: taban {quiet[len(quiet) // 2]:.0f} dB (temiz kayıt ≤ {GURULTU_TABAN:.0f})")
    for a, _ in runs:
        j = a
        while j > 0 and SESSIZ_DB <= db[j - 1] < KUYRUK_UST_DB:
            j -= 1
        if a - j >= KUYRUK_CERCEVE:
            out.append(f"{j / 100:.1f}. saniyede {(a - j) / 100:.1f} sn mırıltı kuyruğu")
    return out


def kelimeler(t: str) -> list[str]:
    t = t.lower().replace("â", "a").replace("î", "i").replace("û", "u")
    return re.findall(r"\w+", t)


def kontrol(slug: str, units: set[str], out: Path) -> None:
    import numpy as np
    from faster_whisper import WhisperModel

    src = json.loads((ROOT / "data" / slug / "cizgi.json").read_text(encoding="utf-8"))
    model = WhisperModel("medium", device="cpu", compute_type="int8")
    kotu = 0
    for u in src["uniteler"]:
        if str(u["unite"]) not in units:
            continue
        for s in u["seritler"]:
            base = f"u{u['unite']}-s{s['id']}"
            raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(out / f"{base}.mp3"), "-f", "s16le",
                                  "-ac", "1", "-ar", "16000", "-"], capture_output=True, check=True).stdout
            segs, _ = model.transcribe(np.frombuffer(raw, np.int16).astype(np.float32) / 32768, language="tr", beam_size=5)
            got = okunus(" ".join(x.text.strip() for x in segs))
            exp = " ".join(okunus(b["metin"]) for p in s["paneller"] for b in p["balon"])
            sim = difflib.SequenceMatcher(None, kelimeler(exp), kelimeler(got), autojunk=False).ratio()
            off = abs(len(got) - len(exp)) / max(len(exp), 1)
            f = SR // 100
            x = np.frombuffer(subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(out / f"{base}.mp3"), "-f", "s16le",
                                              "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout,
                              np.int16).astype(np.float32) / 32768
            n = len(x) // f
            gur = ses_sorunlari((20 * np.log10(np.sqrt(np.mean(x[: n * f].reshape(n, f) ** 2, axis=1)) + 1e-9)).tolist())
            bad = sim < 0.8 or off > 0.15 or gur
            kotu += bool(bad)
            print(base, "benzerlik", round(sim, 2), "uzunluk", len(exp), "->", len(got), *gur,
                  "UYARI" if bad else "tamam", flush=True)
    if kotu:
        raise SystemExit(f"{kotu} şeritte UYARI: yayınlamadan önce düzelt (cizgi_ses_duzelt.py ya da şeridi yeniden üret)")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug")
    ap.add_argument("units", help="virgülle ayrılmış ünite numaraları, ör. 8,10")
    ap.add_argument("out", type=Path)
    ap.add_argument("--ref", action="append", default=[], metavar="KİM=WAV", help="karakterin ses örneği (10-15 sn)")
    ap.add_argument("--kontrol", action="store_true", help="üretimden sonra faster-whisper ile yazıya döküp karşılaştır")
    ap.add_argument("--yalniz-kontrol", action="store_true", help="üretmeden yalnız kontrol et")
    a = ap.parse_args()
    units = set(a.units.split(","))
    if not a.yalniz_kontrol:
        refs = dict(r.split("=", 1) for r in a.ref)
        if not refs:
            ap.error("en az bir --ref KİM=WAV gerekli")
        uret(a.slug, units, a.out, refs)
    if a.kontrol or a.yalniz_kontrol:
        kontrol(a.slug, units, a.out)


if __name__ == "__main__":
    main()
