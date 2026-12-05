"""İndirilen çizgi roman panellerini siteye WebP olarak ekler.

Kullanım: python3 scripts/cizgi_panel_ekle.py <slug> <klasör>
Klasördeki u<ünite>-s<şerit>-p<panel>.(png|jpg|jpeg|webp) dosyaları 768 px genişliğe
küçültülüp site/assets/<slug>/cizgi/ altına aynı adla .webp (kalite 80) yazılır.
Pillow gerekir (build.py'nin WebP görselleri için de gerekli).
"""
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
NAME = re.compile(r"^(u\d+-s\d+-p\d+)\.(png|jpe?g|webp)$", re.I)


def main(slug: str, src: Path, width: int = 768) -> int:
    out = ROOT / "site" / "assets" / slug / "cizgi"
    out.mkdir(parents=True, exist_ok=True)
    n = 0
    for f in sorted(src.iterdir()):
        m = NAME.match(f.name)
        if not m:
            continue
        im = Image.open(f).convert("RGB")
        if im.width > width:
            im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        im.save(out / f"{m.group(1).lower()}.webp", "WEBP", quality=80, method=6)
        n += 1
    print(n, "panel ->", out)
    return n


if __name__ == "__main__":
    main(sys.argv[1], Path(sys.argv[2]))
