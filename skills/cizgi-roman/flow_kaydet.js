// Google Flow proje sayfasında (Claude in Chrome javascript_tool) çalıştırılır.
// Izgaradaki görsel kartını başlığıyla açar, tam boy görseli 768 px WebP olarak
// İndirilenler klasörüne "cz-<ad>.webp" adıyla indirir ve ızgaraya döner.
// Kullanım: await czByTitle([["Box stuck in narrow alley", "u3-s3-p1"], ...])
// Kart başlıkları Flow'un İngilizce özetleridir; listesini şu ifade verir:
//   [...document.querySelectorAll('button')].map(b => b.textContent.trim()).filter(t => t.startsWith('image'))
// Sayfa yenilenirse (navigate) bu dosyayı yeniden çalıştır.
window.czSaveBig = async (name) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let big = null;
  for (let w = 0; w < 40 && !big; w++) {
    await sleep(400);
    big = [...document.querySelectorAll('img')].find(i => i.naturalWidth >= 800 && i.complete);
  }
  if (!big) return [name, 'no big'];
  const c = document.createElement('canvas');
  c.width = 768; c.height = Math.round(big.naturalHeight * 768 / big.naturalWidth);
  c.getContext('2d').drawImage(big, 0, 0, c.width, c.height);
  const b = await new Promise(r => c.toBlob(r, 'image/webp', 0.8));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = 'cz-' + name + '.webp';
  document.body.appendChild(a); a.click(); a.remove();
  return [name, b.size, location.pathname.slice(-12)];
};
window.czTile = (title) => {
  const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'image' + title);
  if (!btn) return null;
  let e = btn;
  while (e && !e.querySelector('img')) e = e.parentElement;
  return e && e.querySelector('img');
};
window.czByTitle = async (pairs) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const out = [];
  for (const [title, name] of pairs) {
    for (let w = 0; w < 10 && !czTile(title); w++) await sleep(500);
    const img = czTile(title);
    if (!img) { out.push([name, 'no tile']); continue; }
    img.click();
    out.push(await czSaveBig(name));
    history.back(); await sleep(3000);
  }
  return out;
};
// Izgara sanal kaydırmalıdır (cdk-virtual-scrollable): ekranda olmayan kart DOM'da yoktur.
// czByTitle2 kartı bulana kadar ızgarayı yukarıdan aşağı kaydırır; çok görselli projede bunu kullan.
window.czScroller = () => {
  const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith('image'));
  let e = b;
  while (e && !(e.scrollHeight > e.clientHeight + 50 && getComputedStyle(e).overflowY != 'visible')) e = e.parentElement;
  return e || document.scrollingElement;
};
window.czSeek = async (title) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  for (let w = 0; w < 6 && !czTile(title); w++) await sleep(500);
  if (czTile(title)) return czTile(title);
  const s = czScroller(); s.scrollTop = 0; await sleep(800);
  for (let i = 0; i < 40; i++) {
    if (czTile(title)) return czTile(title);
    s.scrollTop += s.clientHeight * 0.6; await sleep(700);
  }
  return null;
};
window.czByTitle2 = async (pairs) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const out = [];
  for (const [t, n] of pairs) {
    const img = await czSeek(t);
    if (!img) { out.push([n, 'no tile']); continue; }
    img.scrollIntoView(); await sleep(300); img.click();
    out.push(await czSaveBig(n));
    history.back(); await sleep(3000);
  }
  return out;
};
