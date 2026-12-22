/* Kişisel Üniversite service worker: çevrimdışı çalışma.
 *
 * - Uygulama kabuğu (HTML, CSS, JS veri paketleri, fontlar, ikonlar) kurulumda önbelleğe alınır.
 *   Liste ve her dosyanın içerik özeti (rev) build.py tarafından aşağıya yazılır; içerik değişince
 *   bu dosya da değişir ve tarayıcı yeni sürümü kurar.
 * - Ders görselleri (assets/<ders>/) kullanıcı "Çevrimdışı" sayfasından indirirse "pu-pack-<ders>"
 *   önbelleğine girer (yalnız tam boy WebP; "-sm.webp" isteği ona düşer). Gezinirken görülen
 *   görseller sınırlı bir çalışma önbelleğinde tutulur.
 * - Sesli dersler (audio/<ders>/) indirilirse "pu-pack-<ders>-ses" önbelleğinden aralıklı (206) yanıtla
 *   sunulur; Safari ses öğesine tam dosya değil Range yanıtı ister. İndirilmemiş ses ağdan gelir.
 * - Önbellek anahtarları sorgu dizesi olmadan tutulur (app.js?v=... ile app.js aynı kayıttır).
 * - Önbellekte olmayan bir istek ağa da ulaşamazsa boş bir 504 yerine ne olduğunu söyleyen kısa
 *   bir 503 metni döner.
 * - Yeni sürüm beklemede kalmaz: kurulum bitince SKIP_WAITING ile hemen devralır, activate eski
 *   pu-shell-* önbelleğini siler ve açık sekmeleri kendisi yeniden yükler (clients.navigate). Böylece
 *   düzeltme öncesi app.js'i çalıştıran bir sekme bile eski kodda kalmaz. Süren bir sınav/deneme
 *   oturumu varsa sayfa {busy:true} der, yenileme oturum bitince sayfanın kendisine bırakılır.
 */
const VERSION = "1089405110467";
const SHELL = [["index.html", "4bee8f3126"], ["boot.js", "7e6c2fdde7"], ["styles.css", "d5fbc7d6dd"], ["app.js", "50efd71430"], ["data.js", "e94c8d61f2"], ["interactive.js", "7e70c9d5c3"], ["coursegraph.js", "93fe904dc8"], ["graphx.js", "143d7edea7"], ["past_exams.js", "29389f7658"], ["unit_quizzes.js", "149476408d"], ["okuma.js", "5f734c4581"], ["cizgi.js", "8153a11b34"], ["manifest.webmanifest", "058ed2a74f"], ["favicon.svg", "ea24055a8b"], ["fonts/eb-garamond-latin-ext-wght-italic.woff2", "fa866520f8"], ["fonts/eb-garamond-latin-ext-wght-normal.woff2", "f8d3fa06e2"], ["fonts/eb-garamond-latin-wght-italic.woff2", "c664773f7e"], ["fonts/eb-garamond-latin-wght-normal.woff2", "8860338416"], ["fonts/inter-latin-ext-wght-normal.woff2", "34b9c504ca"], ["fonts/inter-latin-wght-normal.woff2", "3100e775e8"], ["fonts/noto-naskh-arabic-arabic-wght-normal.woff2", "2a10d33e1f"], ["icons/apple-touch-icon.png", "8ef1b1ee84"], ["icons/icon-192.png", "399ab6a8d5"], ["icons/icon-512.png", "aa0c408645"], ["icons/icon-maskable-512.png", "4519727993"]];
const SHELL_PREFIX = "pu-shell-";
const SHELL_CACHE = SHELL_PREFIX + VERSION;
const PACK_PREFIX = "pu-pack-";
const RUNTIME_CACHE = "pu-runtime";
const RUNTIME_MAX = 60;
const REV_HEADER = "X-PU-Rev";

const scope = () => self.registration.scope;
const abs = (path) => new URL(path, scope()).href;

async function withRev(res, rev) {
  const headers = new Headers(res.headers);
  headers.set(REV_HEADER, rev);
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers });
}

// Önceki sürümün kabuğunda aynı içerik varsa yeniden indirme.
async function previousCopy(url, rev) {
  for (const name of await caches.keys()) {
    if (!name.startsWith(SHELL_PREFIX) || name === SHELL_CACHE) continue;
    const hit = await (await caches.open(name)).match(url);
    if (hit && hit.headers.get(REV_HEADER) === rev) return hit;
  }
  return null;
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const queue = SHELL.slice();
    const worker = async () => {
      while (queue.length) {
        const [path, rev] = queue.shift();
        const url = abs(path);
        let res = await previousCopy(url, rev);
        if (!res) {
          const net = await fetch(url + "?v=" + rev, { cache: "reload" });
          if (!net.ok) throw new Error("Önbelleğe alınamadı: " + path + " (" + net.status + ")");
          res = await withRev(net, rev);
        }
        await cache.put(url, res);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    // Kabuk hazır: yeni sürüm bir sonraki ziyareti beklemeden devralsın. Eski önbellek activate'ta
    // silinir; zaten denetlenen sayfa controllerchange görünce kendini yeniler.
    await self.skipWaiting();
  })());
});

// Açık pencere sınav/deneme ortasında mı? Sayfa PU_UPDATE mesajına {busy} ile cevap verir. Cevap
// gelmezse (bu sürümden önceki app.js) false sayılır ve pencere hemen yenilenir.
function askBusy(client) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    let settled = false;
    const done = (busy) => { if (settled) return; settled = true; resolve(busy); };
    channel.port1.onmessage = (event) => done(!!(event.data && event.data.busy));
    try { client.postMessage({ type: "PU_UPDATE" }, [channel.port2]); } catch (e) { done(false); }
    setTimeout(() => done(false), 700);
  });
}

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    // Bizden başka bir kabuk önbelleği varsa bu bir güncellemedir (ilk kurulumda yalnız kendi
    // önbelleğimiz olur); o zaman açık sekmeler yeniden yüklenir.
    const replaces = names.some((name) => name.startsWith(SHELL_PREFIX) && name !== SHELL_CACHE);
    const old = names.filter((name) =>
      (name.startsWith(SHELL_PREFIX) && name !== SHELL_CACHE) || name === RUNTIME_CACHE || /^pu-\d+$/.test(name));
    await Promise.all(old.map((name) => caches.delete(name)));
    await self.clients.claim();
    // Güncellemede açık sekmeler eski app.js ile kalmasın: controllerchange'i dinlemeyen (düzeltme
    // öncesi) sayfaları da worker kendi yeniden yükler. İlk kurulumda ziyaretçinin sayfası yerinde kalır.
    if (!replaces) return;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: false });
    // navigate() promise'i beklenmez: yönlendirme bu worker'ın fetch'inden geçtiği için activate
    // bitmeden tamamlanmaz ve beklemek kilitlenir. Ateşle-bırak; hata olursa sayfa kendisi yenilenir.
    windows.forEach(async (client) => {
      if (!client.navigate) return;
      if (await askBusy(client)) return; // süren sınav: sayfa oturum bitince kendini yeniler
      client.navigate(client.url).catch(() => null);
    });
  })());
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

async function match(key) {
  const own = await (await caches.open(SHELL_CACHE)).match(key);
  if (own) return own;
  for (const name of await caches.keys()) {
    if (!name.startsWith(PACK_PREFIX) && name !== RUNTIME_CACHE) continue;
    const hit = await (await caches.open(name)).match(key);
    if (hit) return hit;
  }
  return null;
}

async function remember(key, res) {
  try {
    const cache = await caches.open(RUNTIME_CACHE);
    await cache.put(key, res);
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - RUNTIME_MAX))) await cache.delete(old);
  } catch (e) { /* kota dolu: yalnızca bu görsel önbelleğe girmez */ }
}

// Önbellekte yok ve ağa da ulaşılamıyorsa boş bir hata yerine ne olduğunu söyleyen kısa bir yanıt.
function offline() {
  return new Response("Çevrimdışısınız ve bu dosya bu cihaza kaydedilmemiş.\n", {
    status: 503,
    statusText: "Offline",
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

// Ders paketinde yalnız tam boy WebP durur (build.py offline_packs). Tarayıcı küçük ekranda
// 640px'lik "-sm.webp"yi isterse ağa gitmeden ya da çevrimdışı hata vermeden paketteki tam boy sunulur.
const PACK_FALLBACK = /-sm\.webp$/;

async function respond(req, url) {
  const key = url.origin + url.pathname;
  const hit = await match(key);
  if (hit) return hit;
  if (PACK_FALLBACK.test(key)) {
    const full = await match(key.replace(PACK_FALLBACK, ".webp"));
    if (full) return full;
  }
  try {
    const res = await fetch(req);
    if (res.ok && url.pathname.includes("/assets/")) remember(key, res.clone());
    return res;
  } catch (e) {
    return offline();
  }
}

async function audio(req, url) {
  const hit = await match(url.origin + url.pathname);
  if (!hit) {
    try { return await fetch(req); } catch (e) { return offline(); }
  }
  const range = req.headers.get("range");
  if (!range) return hit;
  const blob = await hit.blob();
  const size = blob.size;
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  let start = m[1] ? +m[1] : 0, end = m[2] ? +m[2] : size - 1;
  if (!m[1] && m[2]) { start = Math.max(0, size - +m[2]); end = size - 1; }
  end = Math.min(end, size - 1);
  if (start > end) return new Response("", { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(blob.slice(start, end + 1), { status: 206, headers: {
    "Content-Type": hit.headers.get("Content-Type") || "audio/mp4",
    "Content-Range": `bytes ${start}-${end}/${size}`,
    "Content-Length": String(end - start + 1),
    "Accept-Ranges": "bytes",
  } });
}

async function navigate(req) {
  const page = await (await caches.open(SHELL_CACHE)).match(abs("index.html"));
  if (page) return page;
  try {
    return await fetch(req);
  } catch (e) {
    return new Response("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>" +
      "<p style='font:16px system-ui;padding:2rem'>İnternet bağlantısı yok ve site henüz bu cihaza kaydedilmedi. " +
      "Bağlantı gelince sayfayı yenileyin.</p>", { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (!url.href.startsWith(scope())) return; // başka sitelere giden istekler olduğu gibi geçer
  // Sayfanın ders paketi indirirken yaptığı istekler (assets/...?v=rev) doğrudan ağa gider.
  if (url.pathname.includes("/assets/") && url.searchParams.has("v")) return;
  const path = url.pathname.slice(new URL(scope()).pathname.length);
  if (path.startsWith("audio/")) {
    if (url.searchParams.has("v")) return; // paket indirmesi doğrudan ağa gider
    event.respondWith(audio(req, url));
    return;
  }
  if (req.mode === "navigate" && (path === "" || path === "index.html")) {
    event.respondWith(navigate(req));
    return;
  }
  event.respondWith(respond(req, url));
});
