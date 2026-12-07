/* Tema ve okuma ayarlarını ilk boyamadan önce uygular.
 *
 * index.html bu dosyayı <head> içinde, defer'sız yükler; böylece koyu tema ve
 * yazı boyutu sayfa görünmeden önce yerleşir. Satır içi <script> yerine ayrı
 * dosya olmasının nedeni CSP: index.html yalnızca 'self' kaynaklı betiklere
 * izin verir, satır içi betik çalıştırmaz.
 */
try {
  var d = document.documentElement, t = localStorage.getItem("pu.theme");
  if (t) d.dataset.theme = t;
  var r = JSON.parse(localStorage.getItem("pu.read") || "{}");
  if (r.fs) d.style.fontSize = r.fs + "%";
  if (r.lh) d.dataset.lh = r.lh;
  if (r.ff) d.dataset.ff = r.ff;
} catch (e) {}

/* Çerçeve koruması: GitHub Pages X-Frame-Options / frame-ancestors başlığı gönderemez ve
 * frame-ancestors <meta> ile verilemez. Site başka bir kökenin <iframe>'i içinde açılırsa
 * içerik gizlenir, yalnız "siteyi kendi sekmesinde aç" bağlantısı görünür (sahte arayüz
 * üstüne bindirme / tıklama tuzağına karşı). Aynı kökenden çerçeve (sitenin kendisi) etkilenmez. */
(function () {
  var framed = false;
  try { framed = window.top !== window.self && window.top.location.origin !== window.location.origin; }
  catch (e) { framed = true; } // başka kökenin location'ı okunamaz: yabancı çerçeve
  if (!framed) return;
  var d = document.documentElement;
  d.setAttribute("data-framed", "1");
  var style = document.createElement("style");
  style.textContent = "html[data-framed] body > :not(#framed-note){display:none !important}" +
    "#framed-note{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:1rem;text-align:center}";
  d.appendChild(style);
  document.addEventListener("DOMContentLoaded", function () {
    var box = document.createElement("div"), p = document.createElement("p"), a = document.createElement("a");
    box.id = "framed-note";
    p.textContent = "Bu site başka bir sayfanın içinde açılmış. Güvenliğiniz için kendi sekmesinde açın.";
    a.href = window.location.href;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "Siteyi kendi sekmesinde aç";
    box.appendChild(p);
    box.appendChild(a);
    document.body.appendChild(box);
  });
})();
