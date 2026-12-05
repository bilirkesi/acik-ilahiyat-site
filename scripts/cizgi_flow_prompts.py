"""Çizgi roman panelleri için Google Flow (Nano Banana) istemlerini yazar.

Kullanım: python3 scripts/cizgi_flow_prompts.py <slug> [ünite] > istemler.txt
Her panel için bir satır grubu: dosya adı (u<ünite>-s<şerit>-p<panel>) + tek satırlık istem.
İstemde stil, iki kurgusal anlatıcının tarifi ve sahne vardır; panelde yazı istenmez
(balonlar sitede HTML olarak basılır). Flow'da karakter sayfası her istemde referans
olarak yeniden eklenir (gönderimden sonra referans temizleniyor).
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STYLE = ("Ligne-claire comic panel, clean even black outlines, flat colours, warm earthy palette, "
         "simple uncluttered background, portrait 3:4. Absolutely no text, letters, numbers, "
         "speech balloons or captions anywhere in the image. Leave calm empty space in the upper "
         "third for speech balloons added later. Never depict real historical people. "
         "Setting: Turkish-Islamic culture and tradition (Ottoman-Turkish town: wooden konak houses "
         "with cumba bay windows, cobblestones, marble Ottoman fountains, bazaar arches, a mosque dome "
         "and minaret in the distance outdoors); no church, cross, bell tower or European shop fronts.")


def prompts(slug: str, unit: int | None = None) -> list[tuple[str, str]]:
    d = json.loads((ROOT / "data" / slug / "cizgi.json").read_text(encoding="utf-8"))
    chars = " ".join(f"{c['ad']}: {c['tanim']}" for c in d["karakterler"])
    out = []
    for u in d["uniteler"]:
        if unit is not None and u["unite"] != unit:
            continue
        for s in u["seritler"]:
            for i, p in enumerate(s["paneller"], 1):
                who = [c["ad"] for c in d["karakterler"] if c["ad"].split()[0] in p["sahne"]]
                cast = f" Characters (match the reference sheet): {chars}" if who else ""
                out.append((f"u{u['unite']}-s{s['id']}-p{i}", f"{STYLE}{cast} Scene (Turkish): {p['sahne']}"))
    return out


if __name__ == "__main__":
    for name, text in prompts(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else None):
        print(f"## {name}\n{text}\n")
