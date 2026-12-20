"""coursegraph.indexer birim testleri: fold, tokenize, GraphBuilder, commit'li index tazeliği."""
from __future__ import annotations

import json
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from coursegraph.indexer import ROOT, TR_FOLD_MAP, GraphBuilder, INDEX_DIR, fold, inputs_sha, tokenize
from app_template import app_source


class TestCommittedIndexFreshness(unittest.TestCase):
    def test_committed_index_matches_its_inputs(self) -> None:
        """data/*/ veya site/interactive.js değişince graf `watch --once` ile yeniden üretilmeli.

        Bayat commit'li index ile CI'ın taze üretimi birbirinden ayrılır: yerel build ile canlı
        yayın farklı `content_version` damgası taşır (coursegraph/AGENTS Work Guidance).
        """
        meta = json.loads((INDEX_DIR / "meta.json").read_text(encoding="utf-8-sig"))
        self.assertEqual(
            meta.get("inputs_sha"),
            inputs_sha(),
            "Graf bayat: py -3 -m coursegraph.watch --once çalıştırıp coursegraph/index/ ve "
            "site/coursegraph.js'i commit et",
        )


class TestFold(unittest.TestCase):
    def test_turkish_lowercasing(self) -> None:
        self.assertEqual(fold("Türkçe ŞeKÂYET İlahiyat"), "turkce sekayet ilahiyat")

    def test_dotless_i_and_dotted_capital_i(self) -> None:
        # ı -> i, İ -> i; aksi halde arama "ışık"/"İlahiyat" için kırılır
        self.assertEqual(fold("Irkçılık"), "irkcilik")
        self.assertEqual(fold("İstanbul"), "istanbul")

    def test_translate_table_circumflex(self) -> None:
        # â/î/û -> a/i/u (eskiden â yanlışlıkla i'ye gidiyordu: "İslâm" -> "islim")
        self.assertEqual(fold("Mâbed"), "mabed")
        self.assertEqual(fold("Hâlid"), "halid")
        self.assertEqual(fold("İslâm"), "islam")
        self.assertEqual(fold("ÂLİM Îman Ûmmet"), "alim iman ummet")

    def test_combining_marks_stripped(self) -> None:
        # Tabloda olmayan aksanlı harfler NFD ile soyulur (é→e, ā→a)
        self.assertEqual(fold("café"), "cafe")
        self.assertEqual(fold("kâr"), "kar")

    def test_matches_site_fold_table(self) -> None:
        # app.js CG_FOLD tek tablodur (TR_FOLD ve chatNorm onu kullanır); Python tablosuyla aynı olmalı.
        # Depo genelindeki kopyaları tests/test_turkish_fold.py denetler.
        app = app_source()
        m = re.search(r"const CG_FOLD = (\{[^}]*\});", app)
        self.assertIsNotNone(m)
        self.assertEqual(json.loads(m.group(1)), TR_FOLD_MAP)

    def test_arabic_script_preserved(self) -> None:
        # Osmanlıca Arap harfleri silinmemeli (arama bunları da kapsar)
        self.assertEqual(fold("ط - ت"), "ط - ت")

    def test_non_string_input(self) -> None:
        self.assertEqual(fold(123), "123")


class TestTokenize(unittest.TestCase):
    def test_splits_on_non_alnum(self) -> None:
        self.assertEqual(tokenize("Misak-ı Millî 1920!"), ["misak", "i", "milli", "1920"])

    def test_empty_and_punctuation_only(self) -> None:
        self.assertEqual(tokenize(""), [])
        self.assertEqual(tokenize("?!..."), [])


class TestGraphBuilder(unittest.TestCase):
    def test_node_upsert_merges_properties(self) -> None:
        g = GraphBuilder()
        g.node("a", "course", "Ders", slug="x")
        g.node("a", "course", "Ders", level=1)  # aynı id: günceller, kopyalamaz
        self.assertEqual(len(g.nodes), 1)
        self.assertEqual(g.nodes["a"]["slug"], "x")
        self.assertEqual(g.nodes["a"]["level"], 1)

    def test_duplicate_edges_deduped(self) -> None:
        g = GraphBuilder()
        g.node("a", "t", "A")
        g.node("b", "t", "B")
        g.edge("a", "b", "rel")
        g.edge("a", "b", "rel")  # tekrar: atlanmalı
        g.edge("a", "b", "other")  # farklı rel: kalmalı
        self.assertEqual(len(g.edges), 2)

    def test_to_dict_shape(self) -> None:
        g = GraphBuilder()
        g.node("a", "t", "A")
        d = g.to_dict()
        self.assertEqual(d["version"], 1)
        self.assertIn("generated_at", d)
        self.assertEqual(len(d["nodes"]), 1)
        self.assertIsInstance(d["edges"], list)


if __name__ == "__main__":
    unittest.main()
