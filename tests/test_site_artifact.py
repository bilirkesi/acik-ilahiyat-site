"""Yayın sözleşmesi testleri: KaTeX yerelden gelir, CSP tek kaynaktır, kapı çalışır.

`scripts/verify_site.py` yayını bloklayan kapıdır; bu testler onun hem iyi hem kötü
ağaçlarda doğru karar verdiğini ve şablonun gerçekten `script-src 'self'` dediğini
doğrular. KaTeX dosyaları pinlenmiş SHA-256 ile depoda durur (`scripts/vendor_katex.py`).
"""
from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from app_template import app_source

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "generator" / "site-template"


def load(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


verify = load("verify_site_under_test", ROOT / "scripts" / "verify_site.py")
vendor = load("vendor_katex_under_test", ROOT / "scripts" / "vendor_katex.py")


def quiet(fn, *args):
    """Betikler ilerlemeyi stdout'a yazar; test çıktısını kirletmesin."""
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = fn(*args)
    return code, buf.getvalue()


def make_tree(root: Path, *, script_src: str = "'self'", inline: bool = False,
              version: str = "1700000000", sw_version: str | None = None,
              shell: tuple[str, ...] = ("app.js", "styles.css")) -> Path:
    site = root / "site"
    site.mkdir(parents=True)
    for name in ("app.js", "boot.js", "styles.css", "data.js", "manifest.webmanifest", "favicon.svg"):
        (site / name).write_text("/* x */\n", encoding="utf-8")
    vendor_dir = site / "vendor" / "katex"
    (vendor_dir / "contrib").mkdir(parents=True)
    for rel in ("katex.min.js", "katex.min.css", "contrib/auto-render.min.js"):
        (vendor_dir / rel).write_text("/* x */\n", encoding="utf-8")
    (site / "vendor" / "webllm").mkdir(parents=True)
    (site / "vendor" / "webllm" / "web-llm.js").write_text("/* x */\n", encoding="utf-8")
    inline_tag = "<script>var a = 1;</script>" if inline else ""
    (site / "index.html").write_text(
        "<!doctype html><html><head>"
        "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; "
        f"script-src {script_src}\">"
        f'<meta name="pu-version" content="{version}">'
        "</head><body>"
        '<script src="app.js"></script>'
        + inline_tag
        + "</body></html>\n",
        encoding="utf-8",
    )
    entries = [[name, "abc123"] for name in shell]
    (site / "sw.js").write_text(
        f'const VERSION = "{sw_version or version}";\nconst SHELL = {json.dumps(entries)};\n',
        encoding="utf-8",
    )
    return site


class TestTemplateCsp(unittest.TestCase):
    def test_scripts_come_only_from_own_origin(self) -> None:
        """KaTeX depoda: CSP artık dış betik kaynağına izin vermez."""
        page = verify.parse_page((TEMPLATE / "index.html").read_text(encoding="utf-8"))
        src = verify.directive(verify.csp_of(page), "script-src")
        # Tek ek izin WebAssembly derlemesidir (cihaz içi model); dış adres ya da JS eval yok.
        self.assertEqual(src, ["'self'", "'wasm-unsafe-eval'"])

    def test_the_template_has_no_inline_script(self) -> None:
        page = verify.parse_page((TEMPLATE / "index.html").read_text(encoding="utf-8"))
        self.assertEqual([s for s in page.scripts if not s.get("src")], [])

    def test_app_loads_katex_from_the_vendored_copy(self) -> None:
        source = app_source()
        self.assertIn('const base = "vendor/katex/";', source)
        self.assertNotIn("cdnjs.cloudflare.com", source)
        self.assertIn('css.href = base + "katex.min.css"', source)


class TestVendoredKatex(unittest.TestCase):
    def test_every_file_matches_its_pinned_hash(self) -> None:
        code, output = quiet(vendor.main, ["--check"])
        self.assertEqual(code, 0, output)

    def test_the_builder_copies_the_vendor_folder_but_keeps_it_out_of_the_shell(self) -> None:
        build = (ROOT / "generator" / "scripts" / "build.py").read_text(encoding="utf-8")
        self.assertIn('VENDOR_DIRS = ["vendor"]', build)
        self.assertNotIn("vendor", build.split("SHELL_DIRS = ", 1)[1].split("\n", 1)[0])
        self.assertTrue(all(rel.startswith("vendor/") for rel in verify.VENDOR_REQUIRED))

    def test_the_built_site_ships_the_vendored_files(self) -> None:
        site = ROOT / "site"
        if not (site / "index.html").exists():
            self.skipTest("site/ yok: önce build.py çalıştırılmalı")
        for rel in verify.VENDOR_REQUIRED:
            self.assertTrue((site / rel).is_file(), rel)


class TestVerifySite(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def run_verify(self, site: Path, *extra: str):
        return quiet(verify.main, [str(site), *extra])

    def test_a_good_tree_passes(self) -> None:
        site = make_tree(self.tmp)
        code, output = self.run_verify(site, "--deploy")
        self.assertEqual(code, 0, output)

    def test_an_external_script_source_is_rejected(self) -> None:
        site = make_tree(self.tmp, script_src="'self' https://cdnjs.cloudflare.com")
        code, output = self.run_verify(site)
        self.assertEqual(code, 1)
        self.assertIn("script-src", output)

    def test_wasm_compilation_is_the_only_extra_script_permission(self) -> None:
        """'wasm-unsafe-eval' (cihaz içi model) geçer; JS eval açan 'unsafe-eval' geçmez."""
        ok = make_tree(self.tmp / "ok", script_src="'self' 'wasm-unsafe-eval'")
        code, output = self.run_verify(ok)
        self.assertEqual(code, 0, output)
        bad = make_tree(self.tmp / "bad", script_src="'self' 'unsafe-eval'")
        code, output = self.run_verify(bad)
        self.assertEqual(code, 1)
        self.assertIn("script-src", output)

    def test_an_inline_script_is_rejected(self) -> None:
        site = make_tree(self.tmp, inline=True)
        code, output = self.run_verify(site)
        self.assertEqual(code, 1)
        self.assertIn("satır içi", output)

    def test_a_missing_version_marker_is_rejected(self) -> None:
        site = make_tree(self.tmp)
        html = (site / "index.html").read_text(encoding="utf-8").replace("pu-version", "pu-stale")
        (site / "index.html").write_text(html, encoding="utf-8")
        code, output = self.run_verify(site)
        self.assertEqual(code, 1)
        self.assertIn("pu-version", output)

    def test_a_stale_service_worker_is_rejected(self) -> None:
        site = make_tree(self.tmp, sw_version="1699999999")
        code, output = self.run_verify(site)
        self.assertEqual(code, 1)
        self.assertIn("sw.js VERSION", output)

    def test_a_shell_entry_that_is_not_on_disk_is_rejected(self) -> None:
        site = make_tree(self.tmp, shell=("app.js", "eksik.js"))
        code, output = self.run_verify(site)
        self.assertEqual(code, 1)
        self.assertIn("kabuk dosyası yok", output)

    def test_katex_in_the_shell_is_rejected(self) -> None:
        site = make_tree(self.tmp, shell=("app.js", "vendor/katex/katex.min.js"))
        code, output = self.run_verify(site)
        self.assertEqual(code, 1)
        self.assertIn("kabuğa girmemeli", output)

    def test_an_oversized_file_is_rejected(self) -> None:
        site = make_tree(self.tmp)
        original = verify.FILE_LIMIT
        verify.FILE_LIMIT = 4
        try:
            code, output = self.run_verify(site)
        finally:
            verify.FILE_LIMIT = original
        self.assertEqual(code, 1)
        self.assertIn("dosya sınırı", output)

    def test_webp_files_without_references_are_rejected(self) -> None:
        """Pillow'suz derleme WebP kopyalarını üretir ama data.js'ten düşürür."""
        site = make_tree(self.tmp)
        assets = site / "assets" / "ders"
        assets.mkdir(parents=True)
        (assets / "x.webp").write_bytes(b"RIFF")
        (site / "data.js").write_text("window.OFFLINE = {};\n", encoding="utf-8")
        code, output = self.run_verify(site)
        self.assertEqual(code, 1)
        self.assertIn("WebP", output)

    def test_deploy_mode_rejects_internal_docs(self) -> None:
        site = make_tree(self.tmp)
        (site / "AGENTS.md").write_text("# iç doküman\n", encoding="utf-8")
        self.assertEqual(self.run_verify(site)[0], 0)
        code, output = self.run_verify(site, "--deploy")
        self.assertEqual(code, 1)
        self.assertIn("AGENTS.md", output)

    def test_live_check_accepts_the_local_version(self) -> None:
        site = make_tree(self.tmp, version="1700000042")
        live = (site / "index.html").read_text(encoding="utf-8")
        original = verify.fetch
        seen: list[str] = []

        def fake(url: str) -> str:
            seen.append(url)
            return live

        verify.fetch = fake
        try:
            code, output = self.run_verify(site, "--url", "https://ornek.test/repo/",
                                           "--attempts", "1", "--delay", "0")
        finally:
            verify.fetch = original
        self.assertEqual(code, 0, output)
        self.assertEqual(seen, ["https://ornek.test/repo/index.html?build=1700000042"])

    def test_live_check_rejects_a_stale_release(self) -> None:
        site = make_tree(self.tmp, version="1700000042")
        stale = (site / "index.html").read_text(encoding="utf-8").replace("1700000042", "1700000001")
        original = verify.fetch
        verify.fetch = lambda url: stale
        try:
            code, output = self.run_verify(site, "--url", "https://ornek.test/repo",
                                           "--attempts", "2", "--delay", "0")
        finally:
            verify.fetch = original
        self.assertEqual(code, 1)
        self.assertIn("canlı yayın yerel derlemeyi göstermiyor", output)


class TestBuiltArtifact(unittest.TestCase):
    def test_the_built_site_passes_the_contract(self) -> None:
        """Commit'li site/ bu derlemenin çıktısı olmalı (CSP, kabuk, sürüm, boyut)."""
        site = ROOT / "site"
        if not (site / "index.html").exists():
            self.skipTest("site/ yok: önce build.py çalıştırılmalı")
        code, output = quiet(verify.main, [str(site)])
        self.assertEqual(code, 0, output)


# sw.js'i node'da sahte bir ortamda koşan önsöz: `caches`, `clients`, `self`, `fetch` taklitleri.
# Önsözün ardından dosyanın kendisi, en sonda senaryo gelir; böylece `VERSION`/`SHELL_CACHE`
# gerçek koddan okunur, testte tekrar edilmez.
SW_PRELUDE = """
const H = {};
const NAMES = [];
const STORE = new Map();
const DELETED = [];
const FETCHED = [];
let SKIPS = 0;
let CLAIMS = 0;
const busy = { url: "https://example.test/app/#/deneme", navigated: 0,
  postMessage(msg, ports) { ports[0].postMessage({ busy: true }); },
  navigate() { this.navigated += 1; return Promise.resolve(); } };
const idle = { url: "https://example.test/app/#/sikcikan", navigated: 0,
  postMessage(msg, ports) { setTimeout(() => ports[0].postMessage({ busy: false }), 5); },
  navigate() { this.navigated += 1; return Promise.resolve(); } };
const fakeCaches = {
  async keys() { return NAMES.slice(); },
  async open(name) {
    if (!NAMES.includes(name)) NAMES.push(name);
    return {
      async match(key) { return STORE.get(name + "|" + key); },
      async put(key, res) { STORE.set(name + "|" + key, res); },
    };
  },
  async delete(name) { DELETED.push(name); const i = NAMES.indexOf(name); if (i >= 0) NAMES.splice(i, 1); return true; },
};
const fakeSelf = {
  registration: { scope: "https://example.test/app/" },
  addEventListener(type, handler) { H[type] = handler; },
  async skipWaiting() { SKIPS += 1; },
  clients: { async claim() { CLAIMS += 1; }, async matchAll() { return [busy, idle]; } },
};
// Gerçek MessagePort olay döngüsünü açık tuttuğu için kanal da taklit edilir.
function FakeMessageChannel() {
  const make = () => ({ onmessage: null, _peer: null,
    postMessage(data) { const port = this; setImmediate(() => { if (port._peer.onmessage) port._peer.onmessage({ data }); }); } });
  const a = make(); const b = make();
  a._peer = b; b._peer = a;
  this.port1 = a; this.port2 = b;
}
function define(name, value) {
  try { Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); }
  catch (e) { globalThis[name] = value; }
}
define("MessageChannel", FakeMessageChannel);
define("self", fakeSelf);
define("caches", fakeCaches);
define("fetch", async (url) => {
  FETCHED.push(String(url));
  if (globalThis.NET_DOWN) throw new TypeError("ağ yok");
  return new Response("x", { status: 200 });
});
"""

SW_INSTALL = """
(async () => {
  const install = H["install"];
  if (!install) throw new Error("install dinleyicisi yok");
  let wait;
  install({ waitUntil(p) { wait = p; } });
  await wait;
  console.log(JSON.stringify({ skipped: SKIPS, caches: NAMES, shell: "pu-shell-" + VERSION, entries: STORE.size }));
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
"""

SW_ACTIVATE = """
(async () => {
  NAMES.push("pu-shell-111", "pu-shell-" + VERSION, "pu-runtime", "pu-pack-turk-dili-1", "pu-42");
  const activate = H["activate"];
  if (!activate) throw new Error("activate dinleyicisi yok");
  let wait;
  activate({ waitUntil(p) { wait = p; } });
  await wait;
  await new Promise((r) => setTimeout(r, 120));
  console.log(JSON.stringify({
    deleted: DELETED, remaining: NAMES, claimed: CLAIMS,
    busy: busy.navigated, idle: idle.navigated, shell: "pu-shell-" + VERSION,
  }));
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
"""


# Çevrimdışı senaryo: kabukta yalnız index.html var, ağ tamamen kopuk.
SW_OFFLINE = """
(async () => {
  globalThis.NET_DOWN = true;
  const shell = "pu-shell-" + VERSION;
  NAMES.push(shell);
  STORE.set(shell + "|https://example.test/app/index.html",
    new Response("<html>kabuk</html>", { status: 200, headers: { "Content-Type": "text/html" } }));
  const handler = H["fetch"];
  const ask = async (request) => {
    let answer;
    handler({ request, respondWith(p) { answer = p; } });
    return answer ? await answer : null;
  };
  const page = await ask({ method: "GET", url: "https://example.test/app/#/sikcikan", mode: "navigate", headers: new Headers() });
  const missing = await ask({ method: "GET", url: "https://example.test/app/chat.js", mode: "no-cors", headers: new Headers() });
  const sound = await ask({ method: "GET", url: "https://example.test/app/audio/turk-dili-1/chapter-1.mp3", mode: "no-cors", headers: new Headers() });
  console.log(JSON.stringify({
    pageStatus: page.status, pageBody: await page.text(),
    missingStatus: missing.status,
    missingType: missing.headers.get("content-type") || "",
    missingBody: (await missing.text()).trim(),
    soundStatus: sound.status,
    soundType: sound.headers.get("content-type") || "",
    soundBody: (await sound.text()).trim(),
  }));
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
"""


class TestServiceWorkerUpdateFlow(unittest.TestCase):
    """Güncelleme akışı sessizce bozulmasın: devralma, eski kabuk temizliği, oturum sıkışması.

    Sürüm damgasının `sw.js` `VERSION` ile eşitliği `verify_site.py`'nin işi (bu modüldeki
    `TestBuiltArtifact` onu koşar), o yüzden burada tekrarlanmaz. `site/sw.js` sahte `caches`,
    `clients`, `self` ve `MessageChannel` üzerinde node ile gerçekten koşar: `install`/`activate`
    dinleyicileri çağrılır, sonuç kaynak metninden değil taklitlerin kaydından okunur —
    adlandırılmış dinleyici, yardımcıya taşınmış gövde ya da yeniden adlandırma testi kırmaz.
    `app.js` koşulmadığı için sayfa tarafı hâlâ kaynakta aranır; node yoksa davranış testleri atlanır.
    """

    @classmethod
    def setUpClass(cls) -> None:
        site = ROOT / "site"
        if not (site / "sw.js").exists() or not (site / "app.js").exists():
            raise unittest.SkipTest("site/ yok: önce build.py çalıştırılmalı")
        cls.app = re.sub(r"\s+", " ", (site / "app.js").read_text(encoding="utf-8"))

    def run_worker(self, suffix: str) -> dict:
        """`site/sw.js`'i node'da sahte ortamda koşar, senaryonun JSON çıktısını döndürür."""
        script = SW_PRELUDE + (ROOT / "site" / "sw.js").read_text(encoding="utf-8") + suffix
        done = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)
        return json.loads(done.stdout)

    @unittest.skipUnless(shutil.which("node"), "node yok: service worker davranışı koşulamıyor")
    def test_install_caches_the_shell_and_takes_over_at_once(self) -> None:
        """Kurulum kabuğu önbelleğe alıp `skipWaiting` ile devralmalı; yoksa güncelleme bekler."""
        result = self.run_worker(SW_INSTALL)
        self.assertEqual(result["skipped"], 1)
        self.assertEqual(result["caches"], [result["shell"]])
        self.assertGreater(result["entries"], 10, "kabuk dosyaları önbelleğe girmemiş")

    @unittest.skipUnless(shutil.which("node"), "node yok: service worker davranışı koşulamıyor")
    def test_activate_drops_old_shells_and_spares_a_busy_tab(self) -> None:
        """Eski kabuklar silinmeli, paketler kalmalı, süren oturumlu sekme yenilenmemeli."""
        result = self.run_worker(SW_ACTIVATE)
        self.assertEqual(sorted(result["deleted"]), ["pu-42", "pu-runtime", "pu-shell-111"])
        self.assertEqual(result["remaining"], [result["shell"], "pu-pack-turk-dili-1"])
        self.assertEqual(result["claimed"], 1)
        self.assertEqual(result["busy"], 0, "süren sınavın sekmesi yenilenmiş")
        self.assertEqual(result["idle"], 1, "boşta sekme yenilenmemiş")

    @unittest.skipUnless(shutil.which("node"), "node yok: service worker davranışı koşulamıyor")
    def test_offline_navigation_serves_the_cached_shell(self) -> None:
        """Ağ yokken gezinme kabuktaki index.html'e düşmeli: beyaz sayfa değil, site açılır."""
        result = self.run_worker(SW_OFFLINE)
        self.assertEqual(result["pageStatus"], 200)
        self.assertIn("kabuk", result["pageBody"])

    @unittest.skipUnless(shutil.which("node"), "node yok: service worker davranışı koşulamıyor")
    def test_an_uncached_request_explains_the_offline_state(self) -> None:
        """Önbellekte de ağda da olmayan istek boş bir 504 yerine okunur bir metin almalı."""
        result = self.run_worker(SW_OFFLINE)
        self.assertEqual(result["missingStatus"], 503)
        self.assertIn("text/plain", result["missingType"])
        self.assertIn("Çevrimdışı", result["missingBody"])

    @unittest.skipUnless(shutil.which("node"), "node yok: service worker davranışı koşulamıyor")
    def test_an_uncached_audio_request_explains_the_offline_state(self) -> None:
        """Ses yolu da aynı okunur metni dönmeli: indirilmemiş ders kaydı boş hata vermesin."""
        result = self.run_worker(SW_OFFLINE)
        self.assertEqual(result["soundStatus"], 503)
        self.assertIn("text/plain", result["soundType"])
        self.assertIn("Çevrimdışı", result["soundBody"])

    def test_the_page_answers_the_session_question(self) -> None:
        """app.js {busy} ile cevap vermeli ve yenilemeyi oturum sonuna kuyruklamalı.

        Worker tarafı yukarıdaki davranış testinde koşuyor; sayfa koşulmadığı için burada
        kaynakta aranır. Cevap sabit bir boolean değil, o anki oturum durumundan gelir.
        """
        self.assertRegex(self.app, r"""["']PU_UPDATE["']""")
        self.assertRegex(self.app, r"postMessage\(\{\s*busy:")
        self.assertNotRegex(self.app, r"postMessage\(\{\s*busy:\s*(?:true|false)\s*\}")
        self.assertIn("updatePending", self.app)


if __name__ == "__main__":
    unittest.main()
