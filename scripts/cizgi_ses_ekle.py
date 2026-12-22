"""Çizgi roman şerit kayıtlarını siteye bağlar.

Colab'da üretilen (Gemini TTS, iki ses) MP3'ler ve ses.json bir klasörde durur:
    ses.json = {"model", "voices": {"Defne": ..., "Nuri": ...},
                "units": {"5": {"1": {"file": "u5-s1.mp3", "duration": 63.2, "panels": [0, 7.8, ...]}}}}
Kullanım: python3 scripts/cizgi_ses_ekle.py <slug> <klasör>
MP3'ler site/audio/<slug>/cizgi-u<ünite>-s<şerit>.mp3 olarak kopyalanır, data/<slug>/cizgi.json'da
ilgili şeride "ses" alanı yazılır (dosya, sure, paneller, kaynak).
"""
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main(slug: str, src: Path) -> None:
    meta = json.loads((src / "ses.json").read_text(encoding="utf-8"))
    data_f = ROOT / "data" / slug / "cizgi.json"
    data = json.loads(data_f.read_text(encoding="utf-8"))
    out_dir = ROOT / "site" / "audio" / slug
    out_dir.mkdir(parents=True, exist_ok=True)
    voices = ", ".join(f"{k}: {v}" for k, v in meta.get("voices", {}).items())
    kaynak = meta.get("kaynak") or (f"Gemini 3.1 Flash TTS ({voices})" if voices else "Gemini 3.1 Flash TTS")
    n = 0
    for u in data["uniteler"]:
        for s in u["seritler"]:
            m = meta.get("units", {}).get(str(u["unite"]), {}).get(str(s["id"]))
            if not m:
                continue
            if len(m["panels"]) != len(s["paneller"]):
                sys.exit(f"ünite {u['unite']} şerit {s['id']}: {len(m['panels'])} panel zamanı, {len(s['paneller'])} panel")
            name = f"cizgi-u{u['unite']}-s{s['id']}.mp3"
            shutil.copyfile(src / m["file"], out_dir / name)
            s["ses"] = {"dosya": f"audio/{slug}/{name}", "sure": m["duration"], "paneller": m["panels"], "kaynak": kaynak}
            n += 1
    data_f.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{n} şerit kaydı bağlandı")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], Path(sys.argv[2]))
