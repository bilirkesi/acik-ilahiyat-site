/* #/soru "Yapay zekâyla cevapla": WebLLM motoru bu Web Worker'da çalışır, böylece model açılırken
 * ve cevap yazarken sayfa donmaz. app.js bu dosyayı `new Worker("yz-worker.js?v=…", {type:"module"})`
 * ile açar; kütüphane aynı sürüm damgasıyla yüklenir. Kütüphane gelene kadar gelen mesajlar sıraya
 * alınır, sonra işleyiciye verilir. */
const queue = [];
let handler = null;
self.onmessage = (msg) => { if (handler) handler.onmessage(msg); else queue.push(msg); };
import("./vendor/webllm/web-llm.js" + self.location.search).then((lib) => {
  handler = new lib.WebWorkerMLCEngineHandler();
  for (const msg of queue.splice(0)) handler.onmessage(msg);
}).catch((e) => { self.postMessage({ kind: "yz-fail", content: String(e && e.message || e) }); });
