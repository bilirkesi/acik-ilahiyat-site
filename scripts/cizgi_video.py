"""Çizgi roman şeritlerini ses dosyasıyla birlikte 9:16 videoya çevirir.

Kullanım:
  python3 scripts/cizgi_video.py <slug> [--unit N] [--strip N] [--out DİZİN] [--fps 30]

Her şerit için `data/<slug>/cizgi.json` → `uniteler[].seritler[]` okunur:
panellerin başlangıç saniyeleri `ses.paneller` içindedir, bitiş bir sonraki
panelin başlangıcı (son panelde sesin süresi) alınır. Panel görseli (yazısız),
üstünde başlık şeridi, altında HTML balonlarının video karşılığı ile 1080x1920
kareye yerleştirilir; her panel kendi penceresi kadar sürer ve yavaş bir
yakınlaşma (Ken Burns) alır. Ses `site/audio/<slug>/cizgi-u<ünite>-s<şerit>.mp3`
dosyasından geçer: içerik, hız ve senkron değişmez, yalnızca 24 kHz → 48 kHz
yeniden örneklenir (bazı oynatıcılar 24 kHz sesli MP4'ü yanlış perdede çalar),
böylece video sayfadaki okumayla saniye saniye eşleşir.

Google Flow katmanı isteğe bağlıdır ve bu betiğin dışındadır: Flow'un birinci
taraf API'si yok, klipler tarayıcıda üretilir. Panel başına istem listesi
`scripts/cizgi_flow_prompts.py --video <slug>` ile alınır; bu betiğin ürettiği
video, o klipler gelene kadar da geçerlidir (gelince aynı zaman çizgisine oturur).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

try:  # Pillow is optional: the module must import where it is absent (CI, data tests)
    from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont
except ImportError:
    Image = ImageDraw = ImageEnhance = ImageFilter = ImageFont = None

ROOT = Path(__file__).resolve().parents[1]

W, H = 1080, 1920
MARGIN = 50
HEADER_H = 292
CARD_W = 900
CARD_H = round(CARD_W * 4 / 3)
CARD_TOP = HEADER_H + 6
BAL_BOTTOM = H - 76
PAPER = (255, 253, 247)
INK = (29, 36, 51)
GOLD = (134, 103, 43)
BG_TINT = (27, 31, 41)

def font_dir() -> Path:
    """CIZGI_FONT_DIR, yoksa yerel `assets/fonts/dejavu`, yoksa Linux yolu.

    Betik DejaVu ile yazıldı; sahibin Windows makinesinde o dizin yok. Yerel
    klasör git-ignored'dır (`/assets/`), yani makinede kalır, repoya girmez.
    """
    env = os.environ.get("CIZGI_FONT_DIR")
    if env:
        return Path(env)
    local = ROOT / "assets" / "fonts" / "dejavu"
    if (local / "DejaVuSans.ttf").exists():
        return local
    return Path("/usr/share/fonts/truetype/dejavu")


FONT_DIR = font_dir()
SANS = FONT_DIR / "DejaVuSans.ttf"
SANS_B = FONT_DIR / "DejaVuSans-Bold.ttf"
SERIF_B = FONT_DIR / "DejaVuSerif-Bold.ttf"


def ffmpeg_exe() -> str:
    env = os.environ.get("CIZGI_FFMPEG")
    if env:
        return env
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        pass
    found = shutil.which("ffmpeg")
    if found:
        return found
    sys.exit("ffmpeg bulunamadı: `pip install imageio-ffmpeg` ya da CIZGI_FFMPEG=/yol/ffmpeg")


def ffmpeg(*args: str) -> None:
    proc = subprocess.run([ffmpeg_exe(), "-hide_banner", "-loglevel", "error", *args],
                          capture_output=True, text=True)
    if proc.returncode != 0:
        raise SystemExit(f"ffmpeg başarısız: {' '.join(args)}\n{proc.stderr[-2000:]}")


def duration(path: Path) -> float:
    proc = subprocess.run([ffmpeg_exe(), "-i", str(path)], capture_output=True, text=True)
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", proc.stderr)
    if not m:
        raise SystemExit(f"süre okunamadı: {path}")
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))


def font(path: Path, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(path), size)


def wrap(text: str, f: ImageFont.FreeTypeFont, width: int) -> list[str]:
    lines, cur = [], ""
    for word in text.split():
        trial = f"{cur} {word}".strip()
        if seg_width(f, trial) <= width or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


ARABIC = re.compile(r"[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+")


def segs(text: str) -> list[tuple[str, str | None]]:
    """Metni Latin ve Arapça koşulara ayırır; Arapça koşular sağdan sola dizilir."""
    out, pos = [], 0
    for m in ARABIC.finditer(text):
        if m.start() > pos:
            out.append((text[pos:m.start()], None))
        out.append((m.group(), "rtl"))
        pos = m.end()
    if pos < len(text):
        out.append((text[pos:], None))
    return out


def seg_width(f: ImageFont.FreeTypeFont, text: str) -> int:
    return round(sum(f.getlength(t, direction=d) for t, d in segs(text)))


def draw_rich(draw: ImageDraw.ImageDraw, xy: tuple[int, int], text: str,
              f: ImageFont.FreeTypeFont, fill: tuple[int, int, int]) -> None:
    x, y = xy
    for chunk, direction in segs(text):
        draw.text((x, y), chunk, font=f, fill=fill, direction=direction)
        x += f.getlength(chunk, direction=direction)


def trim_blank_top(im: Image.Image) -> Image.Image:
    """Panelin üstünde balon için bırakılmış boş şeridi kırpar."""
    g = im.convert("L")
    px = g.load()
    w, h = im.size

    def row_span(y: int) -> tuple[int, int]:
        lo, hi = 255, 0
        for x in range(0, w, 4):
            v = px[x, y]
            if v < lo:
                lo = v
            if v > hi:
                hi = v
        return lo, hi

    start = 0
    for y in range(min(int(h * 0.45), h)):
        lo, hi = row_span(y)
        if hi - lo > 10:
            start = y
            break
    if not (h * 0.16 <= start <= h * 0.42):
        return im
    lo, hi = 255, 0
    for y in range(0, start, 4):
        a, b = row_span(y)
        lo, hi = min(lo, a), max(hi, b)
    if hi - lo > 12:
        return im
    return im.crop((0, start, w, h))


def cover(im: Image.Image, w: int, h: int) -> Image.Image:
    scale = max(w / im.width, h / im.height)
    nw, nh = max(w, round(im.width * scale)), max(h, round(im.height * scale))
    im = im.resize((nw, nh), Image.LANCZOS)
    left, top = (nw - w) // 2, (nh - h) // 2
    return im.crop((left, top, left + w, top + h))


def rounded(im: Image.Image, radius: int) -> Image.Image:
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, im.width - 1, im.height - 1), radius, fill=255)
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    out.paste(im, (0, 0), mask)
    return out


def balloon(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], name: str, text: str,
            right: bool, f_text: ImageFont.FreeTypeFont) -> None:
    x0, y0, x1, y1 = box
    draw.rounded_rectangle(box, radius=30, fill=PAPER, outline=INK, width=5)
    tail_x = x1 - 90 if right else x0 + 90
    draw.polygon([(tail_x - 22, y1 - 2), (tail_x + 22, y1 - 2), (tail_x, y1 + 34)], fill=PAPER, outline=INK)
    draw.line([(tail_x - 22, y1 - 2), (tail_x, y1 + 34), (tail_x + 22, y1 - 2)], fill=INK, width=5)
    draw.line([(tail_x - 22, y1 - 2), (tail_x + 22, y1 - 2)], fill=PAPER, width=7)
    draw.text((x0 + 30, y0 + 14), name, font=font(SANS_B, 27),
              fill=GOLD if name.lower().startswith(("defne", "kerem")) else INK)
    y = y0 + 50
    for line in wrap(text, f_text, x1 - x0 - 60):
        draw_rich(draw, (x0 + 30, y), line, f_text, INK)
        y += f_text.size + 9


def balloon_plan(bals: list[dict], top: int, min_card: int = 700) -> tuple[ImageFont.FreeTypeFont, list[tuple], int]:
    """Balon kutularını, görsele en az `min_card` yer bırakan en büyük yazı boyuyla hesaplar."""
    gap = 20
    last = None
    for size in (32, 30, 28, 26, 24, 22, 20, 18):
        f_text = font(SANS, size)
        boxes, y = [], top
        for b in bals:
            right = not b["kim"].lower().startswith(("defne", "kerem"))
            x0, x1 = (120, W - 56) if right else (56, W - 120)
            n = len(wrap(b["metin"], f_text, x1 - x0 - 60))
            h = 50 + n * (size + 9) + 16
            boxes.append((x0, y, x1, y + h, right))
            y += h + gap
        need = y - gap - top
        last = (f_text, boxes, need)
        if min(CARD_H, BAL_BOTTOM - top - need - 26) >= min_card:
            return last
    return last


def frame_image(course: str, unit: dict, strip: dict, idx: int, panel: dict, out: Path) -> None:
    art = trim_blank_top(Image.open(ROOT / "site" / panel["gorsel"]).convert("RGB"))
    canvas = ImageEnhance.Brightness(cover(art, W, H).filter(ImageFilter.GaussianBlur(30))).enhance(0.32)
    canvas = Image.blend(canvas, Image.new("RGB", (W, H), BG_TINT), 0.45)
    d = ImageDraw.Draw(canvas)

    bals = panel.get("balon") or []
    f_text, boxes, need = balloon_plan(bals, CARD_TOP) if bals else (None, [], 0)
    card_h = max(360, min(CARD_H, BAL_BOTTOM - CARD_TOP - (need + 26 if bals else 0)))
    card_w = min(CARD_W, round(card_h * 3 / 4))
    card_x = (W - card_w) // 2

    card = rounded(cover(art, card_w, card_h), 26)
    canvas.paste(card, (card_x, CARD_TOP), card)
    d.rounded_rectangle((card_x, CARD_TOP, card_x + card_w, CARD_TOP + card_h),
                        radius=26, outline=INK, width=6)

    d.text((MARGIN, 74), course.upper(), font=font(SANS_B, 28), fill=(217, 184, 116))
    tf = font(SERIF_B, 46)
    y = 122
    for line in wrap(strip["baslik"], tf, W - 2 * MARGIN - 150)[:2]:
        d.text((MARGIN, y), line, font=tf, fill=PAPER)
        y += 54
    meta = (f"Ünite {unit['unite']} · Şerit {strip['id']}/{len(unit['seritler'])}"
            f" · Panel {idx + 1}/{len(strip['paneller'])}")
    d.text((MARGIN, y + 2), meta, font=font(SANS, 28), fill=(200, 205, 215))
    d.text((W - MARGIN, 78), f"s. {panel.get('sayfa', strip.get('sayfalar', ''))}",
           font=font(SANS, 26), fill=(200, 205, 215), anchor="ra")

    shift = CARD_TOP + card_h + 26 - (boxes[0][1] if boxes else 0)
    for b, box in zip(bals, boxes):
        x0, y0, x1, y1, right = box
        balloon(d, (x0, y0 + shift, x1, y1 + shift), b["kim"], b["metin"], right, f_text)

    canvas.save(out, "PNG")


def panel_windows(starts: list[float], sure: float, actual: float) -> list[tuple[float, float]]:
    """Panel pencereleri: her panel bir sonrakinin başlangıcına kadar, son panel sesin sonuna kadar."""
    ends = list(starts[1:]) + [max(actual, sure)]
    if ends[-1] < actual:
        ends[-1] = actual
    return [(s, e) for s, e in zip(starts, ends)]


def build_strip(course: str, slug: str, unit: dict, strip: dict, out_dir: Path, fps: int) -> Path:
    audio = ROOT / "site" / "audio" / slug / f"cizgi-u{unit['unite']}-s{strip['id']}.mp3"
    if not audio.exists():
        raise SystemExit(f"ses yok: {audio}")
    windows = panel_windows(strip["ses"]["paneller"], float(strip["ses"].get("sure", 0)), duration(audio))

    out = out_dir / f"{slug}-u{unit['unite']}-s{strip['id']}.mp4"
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        segs = []
        for i, (panel, (start, end)) in enumerate(zip(strip["paneller"], windows)):
            dur = max(0.5, end - start)
            frames = max(1, round(dur * fps))
            png = tmp / f"p{i}.png"
            frame_image(course, unit, strip, i, panel, png)
            seg = tmp / f"s{i}.mp4"
            zoom = (f"zoompan=z='1+0.045*on/{frames}':x='iw/2-(iw/zoom/2)':"
                    f"y='ih/2-(ih/zoom/2)':d={frames}:s={W}x{H}:fps={fps}")
            ffmpeg("-y", "-i", str(png), "-vf", zoom, "-frames:v", str(frames),
                   "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
                   "-pix_fmt", "yuv420p", "-r", str(fps), str(seg))
            segs.append(seg)
        lst = tmp / "list.txt"
        lst.write_text("".join(f"file '{s}'\n" for s in segs), encoding="utf-8")
        # Kaynak MP3 24 kHz (Gemini TTS); bazı oynatıcılar 24 kHz sesli MP4'ü
        # yanlış hız/perdede çalar. 48 kHz'e yeniden örneklemek şeffaftır ve
        # o sorunu ortadan kaldırır (ses içeriği, hızı ve senkronu değişmez).
        ffmpeg("-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-i", str(audio),
               "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac",
               "-b:a", "160k", "-ar", "48000",
               "-shortest", "-movflags", "+faststart", str(out))
    return out


def main(argv: list[str]) -> int:
    if Image is None:
        print("Pillow gerekli: python3 -m pip install Pillow", file=sys.stderr)
        return 2
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("slug")
    ap.add_argument("--unit", type=int)
    ap.add_argument("--strip", type=int)
    ap.add_argument("--out", default="artifacts/cizgi-video")
    ap.add_argument("--fps", type=int, default=30)
    a = ap.parse_args(argv)

    data = json.loads((ROOT / "data" / a.slug / "cizgi.json").read_text(encoding="utf-8"))
    course = json.loads((ROOT / "courses.json").read_text(encoding="utf-8"))[a.slug].get("subject", a.slug)
    out_dir = ROOT / a.out
    out_dir.mkdir(parents=True, exist_ok=True)
    for u in data["uniteler"]:
        if a.unit is not None and u["unite"] != a.unit:
            continue
        for s in u["seritler"]:
            if a.strip is not None and s["id"] != a.strip:
                continue
            path = build_strip(course, a.slug, u, s, out_dir, a.fps)
            print(f"{path.relative_to(ROOT)}  {duration(path):.1f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
