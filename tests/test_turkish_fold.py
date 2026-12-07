"""Türkçe katlama (ç→c, ı/İ→i, â→a …) için depo geneli koruma.

2026-12-07'de `coursegraph/indexer.py` `fold()` `â` harfini `i`'ye eşliyordu: iki eşit uzunlukta
dizeyle yazılmış bir `str.maketrans("…â…", "…i…")` tablosunda tek harf kaymıştı ve hem test hem
AGENTS.md bu çıktıyı "sözleşme" diye sabitlemişti. Bu dosya aynı sınıf hatanın geri gelmesini önler:

1. Tek tablo `coursegraph.indexer.TR_FOLD_MAP`'tir. Kaynak kodda Türkçe harf içeren her eşleme
   sözlüğü/nesnesi (Python dict, JS nesne) bu tabloyla harf harf aynı olmalıdır.
2. İki dizeli `str.maketrans("abc", "xyz")` biçimi Türkçe harf içeriyorsa yasaktır: harf kayması
   gözle görülmez. Sözlük biçimi ya da doğrudan `TR_FOLD_MAP` kullanılır.
3. Tarayıcıdaki katlama fonksiyonları (`fold`, `norm`, `chatNorm`) node ile çalıştırılıp Python
   `fold()` ile aynı sonucu verdiği denetlenir (node yoksa atlanır).
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from coursegraph.indexer import TR_FOLD_MAP, fold  # noqa: E402

# Elle yazılan kaynak; site/ build çıktısıdır (template'ten kopyalanır), taranmaz.
SOURCE_DIRS = ("coursegraph", "scripts", "generator", "extensions", "tests")
TURKISH = set("çÇğĞıİöÖşŞüÜâÂîÎûÛ")
PAIR = re.compile(r"""["']([^"'\\])["']\s*:\s*["']([^"'\\]*)["']""")
OBJ = re.compile(r"\{[^{}]*\}", re.S)
TWO_STRING_MAKETRANS = re.compile(r"""maketrans\(\s*(["'])(.*?)\1\s*,\s*(["'])(.*?)\3""", re.S)
SAMPLES = ["İslâm", "Mâbed", "kâr", "ÂLİM Îman Ûmmet", "Irkçılık", "Şîa Çağ Ğ Ö Ü", "İSLAM", "islâm"]


def is_fold_table(obj: str) -> bool:
    """Bir Türkçe katlama tablosu: en az üç Türkçe harf anahtarı ve "ç" ya da "ı" içerir."""
    keys = {k for k, _ in PAIR.findall(obj)}
    return len(keys & TURKISH) >= 3 and bool(keys & {"ç", "ı"})


def source_files():
    for d in SOURCE_DIRS:
        for p in sorted((ROOT / d).rglob("*")):
            if p.suffix in (".py", ".js") and p.is_file() and "node_modules" not in p.parts \
                    and p.name != "test_turkish_fold.py":
                yield p


class TestOneFoldTable(unittest.TestCase):
    def test_every_fold_mapping_agrees_with_the_shared_table(self) -> None:
        checked = 0
        for path in source_files():
            text = path.read_text(encoding="utf-8", errors="replace")
            for obj in OBJ.findall(text):
                if not is_fold_table(obj):
                    continue
                pairs = PAIR.findall(obj)
                checked += 1
                for k, v in pairs:
                    if k in TR_FOLD_MAP:
                        self.assertEqual(v, TR_FOLD_MAP[k], f"{path.relative_to(ROOT)}: {k!r} → {v!r}, "
                                         f"tek tabloda {TR_FOLD_MAP[k]!r} (coursegraph/indexer.py TR_FOLD_MAP)")
        self.assertGreater(checked, 0, "hiç katlama tablosu bulunamadı; tarama bozulmuş olabilir")

    def test_no_two_string_maketrans_with_turkish_letters(self) -> None:
        for path in source_files():
            text = path.read_text(encoding="utf-8", errors="replace")
            for m in TWO_STRING_MAKETRANS.finditer(text):
                src = m.group(2)
                self.assertFalse(set(src) & TURKISH,
                                 f"{path.relative_to(ROOT)}: Türkçe harfler iki dizeli maketrans ile eşlenmiş; "
                                 "harf kayması görünmez. Sözlük ya da TR_FOLD_MAP kullan.")

    def test_site_template_has_one_fold_table(self) -> None:
        app = (ROOT / "generator" / "site-template" / "app.js").read_text(encoding="utf-8")
        # PLAIN (sesli okunuş için büyük harfi koruyan â/î/û sadeleştirmesi) katlama tablosu değildir.
        tables = [o for o in OBJ.findall(app) if is_fold_table(o)]
        self.assertEqual(len(tables), 1, "app.js'te tek Türkçe katlama tablosu (CG_FOLD) olmalı")


@unittest.skipUnless(shutil.which("node"), "node yok")
class TestBrowserFoldMatchesPython(unittest.TestCase):
    def test_fold_norm_and_chat_norm(self) -> None:
        app = (ROOT / "generator" / "site-template" / "app.js").read_text(encoding="utf-8")
        grab = lambda pat: re.search(pat, app, re.S).group(0)  # noqa: E731
        js = "\n".join([
            grab(r"const CG_FOLD = \{[^}]*\};"),
            grab(r"const fold = \(s\) => [^\n]*;"),
            grab(r"const TR_FOLD = CG_FOLD;[^\n]*"),
            grab(r"const norm = \(s\) => [^\n]*;"),
            grab(r"function chatNorm\(s\) \{.*?\n  \}"),
            "const xs = " + json.dumps(SAMPLES, ensure_ascii=False) + ";",
            "process.stdout.write(JSON.stringify(xs.map((x) => [fold(x), norm(x), chatNorm(x)])));",
        ])
        out = json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True,
                                        encoding="utf-8", check=True).stdout)
        for sample, (f, n, c) in zip(SAMPLES, out):
            want = " ".join(t for t in re.split(r"[^a-z0-9]+", fold(sample)) if t)
            self.assertEqual(f, want, f"app.js fold({sample!r})")
            self.assertEqual(n, want, f"app.js norm({sample!r})")
            self.assertEqual(" ".join(t for t in re.split(r"[^a-z0-9]+", c) if t), want, f"chatNorm({sample!r})")


if __name__ == "__main__":
    unittest.main()
