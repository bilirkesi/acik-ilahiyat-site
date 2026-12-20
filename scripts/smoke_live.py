#!/usr/bin/env python3
"""Canlı yayının içerik işaretlerini doğrular (deploy sonrası smoke test).

Usage: smoke_live.py [BASE_URL] [--sitemap]

verify_site --deploy canlı SÜRÜM DAMGASINI (pu-version) doğrular; bu betik ise sayfanın
içeriğini: app.js'te onarılmış hata düzeltmelerinin izleri, cizgi.js'te kitap-sayfası
düzeltmesi, data.js'te window.UNREVIEWABLE ve index.html'de CSP. --sitemap her <loc>
adresinin 200 döndüğünü de kontrol eder. CI static.yml son adımında koşur; testlerde ağ
çağrısı yapılmaz (işaretler tests/test_smoke_live.py ile kaynakla senkron tutulur).

Stdlib only. Herhangi bir işaret eksikse exit 1.
"""
from __future__ import annotations

import argparse
import re
import sys
import time
import urllib.error
import urllib.request

DEFAULT_URL = "https://bilirkesi.github.io/acik-ilahiyat-site/"
UA = "acik-ilahiyat-smoke/1"

# Dosya -> canlıda bulunması gereken alt dizeler. app.js olanlar kaynakla senkron tutulur.
MARKERS = {
    "app.js": [
        "pageSet(cq.sayfa)",                                  # B2: sayfa kesişimiyle panel seçimi
        "bySlug[courseOfId(id)] && bank.has(id)",             # B4: bankaya girmeyen kart sayılmaz
        "if (prev || questionBank().has(id)) study.cards[id] = card;",  # B4: anahtarsız soruya kart açılmaz
        "Bu ünitede açık hata yok",                           # B3: ünite süzgeci + üniteye göre boş durum
        "pm[1]}p1",                                           # B6: bayat ?p= şeridin ilk paneline düşer
        "new Set(window.UNREVIEWABLE || [])",                 # hiçbir sayaç anahtarsız kartı göstermez
    ],
    "data.js": ["window.UNREVIEWABLE = "],
    "index.html": ["pu-version", "script-src 'self'"],
}

# cizgi.js: soru gövdesinden sonra gelen pencere içinde sayfa alanı. Stem ve beklenen sayfa
# veriyle senkron tutulur (test her ikisini de data/osmanlica-1/cizgi.json üzerinden doğrular).
CIZGI_STEM = "med işaretinin doğru tanımıdır"
CIZGI_SAYFA = "12-13"
CIZGI_WINDOW = 1600


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def check_markers(base: str) -> list[str]:
    problems = []
    for name, needles in MARKERS.items():
        try:
            text = fetch(base + name).decode("utf-8", "replace")
        except (urllib.error.URLError, OSError, TimeoutError) as e:
            problems.append(f"{name}: okunamadı ({e})")
            continue
        for n in needles:
            if n not in text:
                problems.append(f"{name}: işaret yok: {n}")
        print(f"{'FAIL' if any(n not in text for n in needles) else 'OK  '} {name}: {len(needles)} işaret")
    try:
        bundle = fetch(base + "cizgi.js").decode("utf-8", "replace")
    except (urllib.error.URLError, OSError, TimeoutError) as e:
        problems.append(f"cizgi.js: okunamadı ({e})")
        bundle = ""
    if bundle:
        i = bundle.find(CIZGI_STEM)
        window = bundle[i:i + CIZGI_WINDOW] if i >= 0 else ""
        ok = i >= 0 and f'"sayfa":"{CIZGI_SAYFA}"' in window
        print(f"{'OK  ' if ok else 'FAIL'} cizgi.js: {CIZGI_STEM[:30]}… -> sayfa {CIZGI_SAYFA}")
        if not ok:
            problems.append(f"cizgi.js: '{CIZGI_STEM}' sonrası {CIZGI_WINDOW} karakterde sayfa {CIZGI_SAYFA} yok")
    return problems


def check_sitemap(base: str) -> list[str]:
    problems = []
    try:
        xml = fetch(base + "sitemap.xml").decode("utf-8", "replace")
    except (urllib.error.URLError, OSError, TimeoutError) as e:
        return [f"sitemap.xml: okunamadı ({e})"]
    urls = re.findall(r"<loc>([^<]+)</loc>", xml)
    bad = 0
    for u in urls:
        try:
            fetch(u)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                bad += 1
                problems.append(f"sitemap 404: {u}")
            else:
                problems.append(f"sitemap {e.code}: {u}")
        except (urllib.error.URLError, OSError, TimeoutError) as e:
            problems.append(f"sitemap erişilemedi: {u} ({e})")
    print(f"{'OK  ' if not bad else 'FAIL'} sitemap: {len(urls)} adres, {bad} adet 404")
    return problems


def run_checks(base: str, sitemap: bool) -> list[str]:
    problems: list[str] = []
    try:
        index = fetch(base).decode("utf-8", "replace")
        m = re.search(r'name="pu-version" content="(\d+)"', index)
        print(f"canlı sürüm: {m.group(1) if m else 'pu-version YOK'}  ({base})")
        if not m:
            problems.append("index.html: pu-version meta yok")
    except (urllib.error.URLError, OSError, TimeoutError) as e:
        problems.append(f"anasayfa okunamadı ({e})")

    problems += check_markers(base)
    if sitemap:
        problems += check_sitemap(base)
    return problems


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("base_url", nargs="?", default=DEFAULT_URL)
    ap.add_argument("--sitemap", action="store_true", help="sitemap.xml adreslerinin de 200 döndüğünü kontrol et")
    ap.add_argument("--wait", type=int, default=0, metavar="SN",
                    help="işaretler eksikse bu süre boyunca yeniden dene (CDN yayılımı yarışı; CI 240 kullanır)")
    ap.add_argument("--interval", type=int, default=20, metavar="SN", help="yeniden deneme aralığı (varsayılan 20)")
    args = ap.parse_args(argv)
    base = args.base_url.rstrip("/") + "/"

    deadline = time.monotonic() + max(0, args.wait)
    attempt = 1
    while True:
        problems = run_checks(base, args.sitemap)
        if not problems:
            print("\nSMOKE OK")
            return 0
        remaining = deadline - time.monotonic()
        if remaining < args.interval:
            sys.stdout.flush()
            print("\nSMOKE FAIL:", file=sys.stderr)
            for p in problems:
                print(" -", p, file=sys.stderr)
            return 1
        print(f"deneme {attempt} eksik ({len(problems)} sorun); {args.interval}s sonra tekrar "
              f"({int(remaining)}s kaldı)", file=sys.stderr)
        time.sleep(args.interval)
        attempt += 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
