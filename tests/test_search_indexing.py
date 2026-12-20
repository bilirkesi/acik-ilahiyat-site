"""Site arama motorlarına açık (2026-12-08 kararı): şablonda sabit noindex yok,
site haritası kök adresi ve ders/bölüm sayfalarını listeler, noindex açılınca silinir.
Ders ve bölüm içerikleri #/ adresleri yerine `ders/<slug>/[<n>/]` altında gerçek sayfalardır."""
import importlib.util
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "generator/scripts"))
spec = importlib.util.spec_from_file_location("pu_build", ROOT / "generator/scripts/build.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


class SearchIndexingTest(unittest.TestCase):
    def test_template_has_no_fixed_noindex(self):
        page = (ROOT / "generator/site-template/index.html").read_text(encoding="utf-8")
        self.assertIn('<meta name="robots" content="{{ROBOTS}}">', page)
        self.assertNotIn('content="noindex"', page)

    def test_sitemap_written_and_removed(self):
        with tempfile.TemporaryDirectory() as d:
            site = Path(d)
            build.write_sitemap(site, "https://example.org/x/", False)
            xml = (site / "sitemap.xml").read_text(encoding="utf-8")
            self.assertIn("<loc>https://example.org/x/</loc>", xml)
            build.write_sitemap(site, "https://example.org/x/", True)
            self.assertFalse((site / "sitemap.xml").exists())

    def test_sitemap_lists_static_pages(self):
        with tempfile.TemporaryDirectory() as d:
            site = Path(d)
            build.write_sitemap(site, "https://example.org/x/", False, ["ders/a/", "ders/a/1/"])
            xml = (site / "sitemap.xml").read_text(encoding="utf-8")
            self.assertIn("<loc>https://example.org/x/</loc>", xml)
            self.assertIn("<loc>https://example.org/x/ders/a/1/</loc>", xml)
            self.assertEqual(xml.count("<url>"), 3)

    def test_static_pages_are_indexable(self):
        data = [{"slug": "a", "subject": "Ders A", "course": "Ders A", "chapters": [
            {"title": "Giriş", "summary": "Kısa özet.", "objectives": ["Hedef"],
             "notes": "## 1. Giriş\n\nMetin **kalın** ⟦1⟧.\n\n### Alt\n- madde"},
            {"title": "İkinci", "summary": "", "objectives": [], "notes": ""}]}]
        with tempfile.TemporaryDirectory() as d:
            site = Path(d)
            (site / "ders" / "eski").mkdir(parents=True)  # bayat klasör silinmeli
            paths = build.write_static_pages(site, "https://example.org/x/", {"name": "Uni"}, data,
                                             "index, follow", "1", "")
            self.assertEqual(paths, ["ders/a/", "ders/a/1/", "ders/a/2/"])
            self.assertFalse((site / "ders" / "eski").exists())
            page = (site / "ders/a/1/index.html").read_text(encoding="utf-8")
            self.assertIn('<link rel="canonical" href="https://example.org/x/ders/a/1/">', page)
            self.assertIn('<meta name="robots" content="index, follow">', page)
            self.assertEqual(page.count("<h1"), 1)
            self.assertIn("<h1>1. Giriş</h1>", page)
            self.assertIn("<strong>kalın</strong>", page)
            self.assertNotIn("⟦", page)
            # tek betik benzeri etiket yapılandırılmış veri bloğudur; çalışan betik yok
            self.assertEqual(page.count("<script"), page.count('<script type="application/ld+json">'))
            self.assertIn('href="../../../#/course/a/chapter/1"', page)
            course = (site / "ders/a/index.html").read_text(encoding="utf-8")
            self.assertIn('<a href="1/">1. Giriş</a>', course)

    def test_static_pages_have_structured_data(self):
        import json
        import re
        data = [{"slug": "a", "subject": "Ders A", "course": "TÜR201U - Ders A I", "chapters": [
            {"title": "Giriş", "summary": "Bu bölümde sesler anlatılır.", "objectives": ["Hedef"], "notes": ""}]}]
        with tempfile.TemporaryDirectory() as d:
            site = Path(d)
            build.write_static_pages(site, "https://example.org/x/", {"name": "Uni"}, data,
                                     "index, follow", "1", "")
            page = (site / "ders/a/1/index.html").read_text(encoding="utf-8")
            self.assertIn("TÜR201U Ders A 1. bölüm ders notu ve özeti: Sesler anlatılır.", page)
            self.assertIn('<meta property="og:image" content="https://example.org/x/og-image.png">', page)
            ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', page).group(1))
            types = [g["@type"] for g in ld["@graph"]]
            self.assertEqual(types, ["LearningResource", "BreadcrumbList"])
            self.assertEqual(ld["@graph"][0]["about"]["courseCode"], "TÜR201U")
            self.assertEqual(ld["@graph"][1]["itemListElement"][-1]["item"], "https://example.org/x/ders/a/1/")
            course = (site / "ders/a/index.html").read_text(encoding="utf-8")
            cld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', course).group(1))
            self.assertEqual(cld["@graph"][0]["hasPart"][0]["url"], "https://example.org/x/ders/a/1/")

    def test_json_ld_cannot_close_its_block(self):
        self.assertNotIn("</script><", build.json_ld({"name": "</script><b>"})[:-10])

    def test_sitemap_uses_given_lastmod(self):
        with tempfile.TemporaryDirectory() as d:
            site = Path(d)
            build.write_sitemap(site, "https://example.org/x/", False, ["ders/a/"],
                                {"": "2026-12-01", "ders/a/": "2026-11-02"})
            xml = (site / "sitemap.xml").read_text(encoding="utf-8")
            self.assertIn("<loc>https://example.org/x/ders/a/</loc><lastmod>2026-11-02</lastmod>", xml)

    def test_home_has_website_structured_data(self):
        page = (ROOT / "site/index.html").read_text(encoding="utf-8")
        self.assertIn('<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite"', page)

    def test_home_links_static_pages(self):
        page = (ROOT / "generator/site-template/index.html").read_text(encoding="utf-8")
        self.assertIn("{{STATIC_LINKS}}", page)

    def test_settings_read_from_full_config(self):
        # public_config() bu anahtarları süzer; build.py tam yapılandırmadan okumalı.
        src = (ROOT / "generator/scripts/build.py").read_text(encoding="utf-8")
        self.assertIn('proj.uni.get("noindex")', src)
        self.assertIn('proj.uni.get("googleSiteVerification")', src)

    def test_published_page_is_indexable(self):
        page = (ROOT / "site/index.html").read_text(encoding="utf-8")
        self.assertIn('content="index, follow', page)
        self.assertTrue((ROOT / "site/sitemap.xml").exists())


if __name__ == "__main__":
    unittest.main()
