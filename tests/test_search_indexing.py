"""Site arama motorlarına açık (2026-12-08 kararı): şablonda sabit noindex yok,
site haritası yalnızca kök adresi listeler ve noindex açılınca silinir."""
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
