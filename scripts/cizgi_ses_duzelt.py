"""Şerit kaydında tek bir balonu API'siz yeniden seslendirip yerine koyar (telaffuz düzeltmesi).

Bütün şeridi yeniden üretmek, beğenilen kısımların sesini de değiştirir. Bu araç yalnız hatalı balonu değiştirir:
1. Kayıtta balonun yerini bulur (panel başlangıcı cizgi.json'da; balonlar arasında 0,35 sn tam sessizlik var).
2. Balonu Chatterbox ile birkaç kez üretir (cizgi_ses_yerel.py ile aynı model ve aynı okunus() kuralları,
   TELAFFUZ sözlüğü dâhil) ve her denemeyi faster-whisper ile yazıya döker.
3. Metne en çok benzeyen denemeyi, eski parçanın ses düzeyine eşitleyip kayda yerleştirir; sonraki panellerin
   başlangıç saniyelerini ve şeridin süresini cizgi.json'da günceller.

Kullanım (--yaz olmadan yalnız dener ve denemeleri <çıktı>/ altına yazar):
    python scripts/cizgi_ses_duzelt.py <slug> <ünite> <şerit> <panel> <balon> --ref Defne=a.wav --ref Nuri=b.wav \
        [--deneme 4] [--sart kelime] [--yaz]
panel ve balon 1'den sayılır. --sart: whisper dökümünde geçmesi gereken kelime (ör. içtihat); geçen deneme seçilir.
"""
from __future__ import annotations

import argparse
import difflib
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cizgi_ses_yerel import SR, kelimeler, okunus, parcala  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def oku(path: Path, sr: int = SR) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(path), "-f", "s16le", "-ac", "1", "-ar", str(sr), "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


def sessiz_araliklar(x: np.ndarray, en_az: float = 0.3, esik: float = -70) -> list[tuple[int, int]]:
    """10 ms'lik çerçevelerde `esik` dBFS altı, en az `en_az` sn süren sessiz aralıklar (örnek indisleri).
    Varsayılanlar, üretirken balonlar (0,35 sn) ve paneller (0,6 sn) arasına konan tam sessizliği bulur;
    modelin kendi duraklamaları -40 dB civarında kalır, cümle parçaları arası 0,2 sn olduğu için sayılmaz."""
    f = SR // 100
    n = len(x) // f
    rms = np.sqrt(np.mean(x[: n * f].reshape(n, f) ** 2, axis=1) + 1e-12)
    quiet = 20 * np.log10(rms) < esik
    out, start = [], None
    for i, q in enumerate(list(quiet) + [False]):
        if q and start is None:
            start = i
        elif not q and start is not None:
            if (i - start) / 100 >= en_az:
                out.append((start * f, i * f))
            start = None
    return out


def balon_araligi(x: np.ndarray, panels: list[float], p: int, b: int, n_balon: int) -> tuple[int, int]:
    """p. panelin b. balonunun konuşma aralığı (0'dan sayılır). Balonlar en uzun iç sessizliklerle ayrılır."""
    a = int(panels[p] * SR)
    z = int(panels[p + 1] * SR) if p + 1 < len(panels) else len(x)
    seg = x[a:z]
    sil = sessiz_araliklar(seg)
    # Baştaki ve sondaki sessizliği konuşmadan ayır.
    bas = sil[0][1] if sil and sil[0][0] == 0 else 0
    son = sil[-1][0] if sil and sil[-1][1] >= len(seg) - SR // 100 else len(seg)
    ic = [s for s in sil if s[0] > bas and s[1] < son]
    ayr = sorted(sorted(ic, key=lambda s: s[1] - s[0], reverse=True)[: n_balon - 1])
    if len(ayr) != n_balon - 1:
        raise SystemExit(f"Panelde {n_balon} balon için yeterli sessizlik bulunamadı")
    sinir = [bas] + [v for s in ayr for v in s] + [son]
    return a + sinir[2 * b], a + sinir[2 * b + 1]


def benzerlik(beklenen: str, duyulan: str) -> float:
    return difflib.SequenceMatcher(None, kelimeler(beklenen), kelimeler(okunus(duyulan)), autojunk=False).ratio()


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug")
    ap.add_argument("unite", type=int)
    ap.add_argument("serit", type=int)
    ap.add_argument("panel", type=int)
    ap.add_argument("balon", type=int)
    ap.add_argument("--ref", action="append", default=[], metavar="KİM=WAV")
    ap.add_argument("--deneme", type=int, default=4)
    ap.add_argument("--sart", action="append", default=[], help="dökümde geçmesi gereken kelime")
    ap.add_argument("--cikti", type=Path, default=Path("/tmp/cizgi-duzelt"))
    ap.add_argument("--yaz", action="store_true", help="en iyi denemeyi kayda yerleştir ve cizgi.json'u güncelle")
    a = ap.parse_args()

    import torch
    import torchaudio
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS
    from faster_whisper import WhisperModel

    jpath = ROOT / "data" / a.slug / "cizgi.json"
    ham = jpath.read_text(encoding="utf-8")
    data = json.loads(ham)
    unit = next(u for u in data["uniteler"] if u["unite"] == a.unite)
    strip = next(s for s in unit["seritler"] if s["id"] == a.serit)
    panel = strip["paneller"][a.panel - 1]
    balon = panel["balon"][a.balon - 1]
    ses = strip["ses"]
    mp3 = ROOT / "site" / ses["dosya"]
    x = oku(mp3)
    s0, e0 = balon_araligi(x, ses["paneller"], a.panel - 1, a.balon - 1, len(panel["balon"]))
    metin = okunus(balon["metin"])
    print(f"Balon {s0 / SR:.2f}-{e0 / SR:.2f} sn, {balon['kim']}: {metin}", flush=True)

    whisper = WhisperModel("medium", device="cpu", compute_type="int8")

    def dok(w: np.ndarray) -> str:
        w16 = torchaudio.functional.resample(torch.from_numpy(w), SR, 16000).numpy()
        segs, _ = whisper.transcribe(w16, language="tr", beam_size=5)
        return " ".join(s.text.strip() for s in segs)

    print("eski:", dok(x[s0:e0]), flush=True)
    refs = dict(r.split("=", 1) for r in a.ref)
    model = ChatterboxMultilingualTTS.from_pretrained(device="cpu")
    model.prepare_conditionals(refs[balon["kim"]])
    a.cikti.mkdir(parents=True, exist_ok=True)
    adaylar = []
    for k in range(a.deneme):
        torch.manual_seed(100 + k)
        parts = []
        for i, c in enumerate(parcala(metin)):
            w = model.generate(c, language_id="tr")
            if model.sr != SR:
                w = torchaudio.functional.resample(w, model.sr, SR)
            w = w.squeeze(0).cpu().numpy().astype(np.float32)
            if i:
                parts.append(np.zeros(int(SR * 0.2), np.float32))
            parts.append(w)
        w = np.concatenate(parts)
        sil = sessiz_araliklar(w, 0.05, -60)  # model baş ve sonda kısa sessizlik bırakabiliyor; kırp
        bas = sil[0][1] if sil and sil[0][0] == 0 else 0
        son = sil[-1][0] if sil and sil[-1][1] >= len(w) - SR // 100 else len(w)
        w = w[bas:son]
        t = dok(w)
        sart = all(k_.lower() in t.lower() for k_ in a.sart)
        skor = benzerlik(metin, t) + (1 if sart else 0)
        # Çok uzun çıktı sonda mırıltı demektir (cizgi_ses_yerel.py ile aynı ölçüt).
        if len(w) / SR > max(3.0, len(metin) / 14 * 1.6):
            skor -= 1
        adaylar.append((skor, k, w, t))
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                        str(a.cikti / f"deneme-{k}.wav")], input=w.tobytes(), check=True)
        print(f"deneme {k}: {len(w) / SR:.1f} sn, skor {skor:.2f}: {t}", flush=True)
    skor, k, w, t = max(adaylar, key=lambda c: c[0])
    print(f"seçilen deneme {k} (skor {skor:.2f})", flush=True)
    if not a.yaz:
        return
    rms = lambda v: float(np.sqrt(np.mean(v ** 2)) + 1e-9)  # noqa: E731
    w = w * (rms(x[s0:e0]) / rms(w))
    y = np.clip(np.concatenate([x[:s0], w, x[e0:]]), -1, 1)
    delta = (len(w) - (e0 - s0)) / SR
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libmp3lame", "-b:a", "48k", str(mp3)], input=(y * 32767).astype(np.int16).tobytes(), check=True)
    ses["paneller"] = [round(v + delta, 2) if i >= a.panel else v for i, v in enumerate(ses["paneller"])]
    ses["sure"] = round(len(y) / SR, 1)
    jpath.write_text(json.dumps(data, ensure_ascii=False, indent=1) + ("\n" if ham.endswith("\n") else ""),
                     encoding="utf-8", newline="\n")
    print(f"yazıldı: {mp3.name}, süre farkı {delta:+.2f} sn", flush=True)


if __name__ == "__main__":
    main()
