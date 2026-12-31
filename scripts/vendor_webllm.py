#!/usr/bin/env python3
"""WebLLM'i şablona indirir ve pinlenmiş SHA-256 özetleriyle doğrular.

`#/soru` sayfasındaki isteğe bağlı "Yapay zekâyla cevapla" düğmesi, küçük bir dil modelini
öğrencinin kendi tarayıcısında (WebGPU) çalıştırır. Bunu yapan kütüphane WebLLM'dir
(@mlc-ai/web-llm, Apache-2.0). CSP `script-src 'self'` dediği için kütüphane CDN'den değil
depodan gelir: `generator/site-template/vendor/webllm/`. `build.py` klasörü `site/`e kopyalar,
`app.js` onu yalnız düğmeye basılınca `import()` ile yükler; kabuğa (precache) girmez.

Model ağırlıkları depoda değildir: tarayıcı onları ilk kullanımda Hugging Face'ten indirir ve
kendi önbelleğinde tutar (CSP `connect-src` bu yüzden huggingface.co'ya izin verir).

Dosyalar npm paketinden (tarball) alınır. Yeni bir sürüme geçerken `VERSION`, `TARBALL` ve
`FILES` birlikte güncellenir ve `app.js`'teki model kimlikleri yeni sürümün listesinde aranır.

Kullanım:
    py -3 scripts/vendor_webllm.py           # eksik veya bozuk dosyaları indirir, doğrular
    py -3 scripts/vendor_webllm.py --check   # ağa çıkmadan yalnız doğrular
"""
from __future__ import annotations

import hashlib
import io
import sys
import tarfile
import urllib.request
from pathlib import Path

VERSION = "0.2.89"
TARBALL = "https://registry.npmjs.org/@mlc-ai/web-llm/-/web-llm-" + VERSION + ".tgz"
DEST = Path(__file__).resolve().parent.parent / "generator" / "site-template" / "vendor" / "webllm"

# hedef dosya -> (paket içindeki yol, SHA-256)
FILES = {
    "web-llm.js": ("package/lib/index.js", "2655840c7eb90cd8b310a3e3394a91fae30d20012fd8274e9291d688e88325b5"),
    "LICENSE": ("package/LICENSE", "87935f332472db09253871326ef23d5d6a45f4fd2e6c96772f72052866dfab0d"),
}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def download() -> None:
    req = urllib.request.Request(TARBALL, headers={"User-Agent": "acik-ilahiyat-site/vendor-webllm"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        data = resp.read()
    DEST.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        for rel, (member, _) in FILES.items():
            fh = tar.extractfile(member)
            if fh is None:
                raise SystemExit("paket içinde yok: " + member)
            (DEST / rel).write_bytes(fh.read())
            print("yazıldı:", rel)


def problems_now() -> list[str]:
    out = []
    for rel, (_, want) in FILES.items():
        path = DEST / rel
        if not path.exists():
            out.append("eksik: " + rel)
        elif sha256(path) != want:
            out.append("özet uyuşmuyor: " + rel)
    return out


def main(argv: list[str]) -> int:
    problems = problems_now()
    if problems and "--check" not in argv:
        download()
        problems = problems_now()
    if problems:
        for p in problems:
            print("HATA:", p)
        return 1
    print("WebLLM %s: %d dosya doğrulandı." % (VERSION, len(FILES)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
