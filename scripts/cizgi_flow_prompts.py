"""Çizgi roman panelleri için Google Flow (Nano Banana / Veo) istemlerini yazar.

Kullanım:
  python3 scripts/cizgi_flow_prompts.py <slug> [ünite] > istemler.txt
  python3 scripts/cizgi_flow_prompts.py <slug> [ünite] --video > video-istemler.txt

Görsel modunda her panel için bir satır grubu: dosya adı (u<ünite>-s<şerit>-p<panel>) +
tek satırlık istem. İstemde stil, iki kurgusal anlatıcının tarifi ve sahne vardır; panelde
yazı istenmez (balonlar sitede HTML olarak basılır). Flow'da karakter sayfası her istemde
referans olarak yeniden eklenir (gönderimden sonra referans temizleniyor).

`--video` modunda aynı paneller için kısa klip istemi yazılır. Flow'da model başına klip
uzunluğu değişir: Veo 3.1 Lite 4/6/8 saniye ve her iki en-boy oranını verir, Omni Flash 1.2
aboneliksiz 3-10, Google AI Plus/Pro/Ultra ile 3-15 saniyeye çıkar; Flow'un kendi herkese açık
API'si yok, klipler tarayıcıda üretilir. Panel görseli hem ilk hem son kare olarak verilir;
klip panelin açılışını canlandırır, geri kalan süre `cizgi_video.py`'nin ürettiği hareketsiz
kareyle geçer. Ses her iki durumda da sitenin kendi MP3'üdür; klibin kendi ses kanalı
(Flow klipleri sesli doğar) montajda kapatılır.
"""
from __future__ import annotations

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
VIDEO = ("Animate this exact still as a living comic panel. {secs} seconds, 9:16, fixed camera with a "
         "barely perceptible push-in (under 3%), no cuts, no camera shake, no scene change. Only "
         "what belongs to the scene moves: the characters breathe, blink and shift their weight, "
         "cloth and hair stir in a light breeze, sunlight flickers a little through the leaves. "
         "Keep the composition, colours and line art unchanged, and make the last frame identical "
         "to the first so the clip loops seamlessly back into the still. Absolutely no text, "
         "letters, numbers, speech balloons, captions, subtitles, logos or watermarks, and nobody "
         "new entering the frame.")


def _load(slug: str):
    return json.loads((ROOT / "data" / slug / "cizgi.json").read_text(encoding="utf-8"))


def prompts(slug: str, unit: int | None = None) -> list[tuple[str, str]]:
    d = _load(slug)
    # Yalnız sahnede adı geçen anlatıcılar tarif edilir: ünite 8'de iki ayrı ikili var.
    out = []
    for u in d["uniteler"]:
        if unit is not None and u["unite"] != unit:
            continue
        for s in u["seritler"]:
            for i, p in enumerate(s["paneller"], 1):
                who = " ".join(f"{c['ad']}: {c['tanim']}" for c in d["karakterler"] if c["ad"].split()[0] in p["sahne"])
                cast = f" Characters (match the reference sheet): {who}" if who else ""
                out.append((f"u{u['unite']}-s{s['id']}-p{i}", f"{STYLE}{cast} Scene (Turkish): {p['sahne']}"))
    return out


def video_prompts(slug: str, unit: int | None = None, secs: int = 8) -> list[tuple[str, str]]:
    d = _load(slug)
    out = []
    for u in d["uniteler"]:
        if unit is not None and u["unite"] != unit:
            continue
        for s in u["seritler"]:
            for i, p in enumerate(s["paneller"], 1):
                still = f"site/{p['gorsel']}"
                out.append((f"u{u['unite']}-s{s['id']}-p{i}",
                            f"{VIDEO.format(secs=secs)} Use {still} as both the first and the last frame. "
                            f"Scene (Turkish): {p['sahne']}"))
    return out


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser(description="Google Flow istemleri (panel görseli ya da klip).")
    ap.add_argument("slug")
    ap.add_argument("unit", nargs="?", type=int)
    ap.add_argument("--video", action="store_true", help="panel başına klip istemi yaz")
    ap.add_argument("--clip", type=int, default=8, help="klip saniyesi (Veo 3.1 Lite 4/6/8, Omni Flash 3-15)")
    a = ap.parse_args()
    for name, text in (video_prompts(a.slug, a.unit, a.clip) if a.video else prompts(a.slug, a.unit)):
        print(f"## {name}\n{text}\n")
