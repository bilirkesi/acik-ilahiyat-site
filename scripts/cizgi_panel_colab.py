# Açık İlahiyat: çizgi roman panellerini Colab'da açık kaynak FLUX.2 [klein] 4B (Apache 2.0) ile çizer. API anahtarı yok.
# Amaç önce DENEME: var olan bir şeridin panellerini aynı istemlerle yeniden çizip Flow (Nano Banana) panelleriyle yan yana koymak.
# Colab: Çalışma zamanı > Çalışma zamanı türünü değiştir > T4 GPU. Sonra bir hücreye:
#   import os; os.environ["CZ_SLUG"] = "turk-dili-1"; os.environ["CZ_UNIT"] = "3"; os.environ["CZ_STRIP"] = "1"
#   !wget -q -O cz.py https://raw.githubusercontent.com/bilirkesi/acik-ilahiyat-site/main/scripts/cizgi_panel_colab.py && python cz.py
# İsteğe bağlı: CZ_SAHNE_EN (İngilizce sahne JSON'u), CZ_REF_PX (referansların uzun kenarı, varsayılan 512), CZ_REFS = "u3-s3-p1@455,515,768,990" (karakter ve stil referansı olacak paneller, ; ile ayrılır, @ kırpma kutusu; yoksa aynı ünitenin başka
# şeritlerinden Defne ve Nuri'nin birlikte göründüğü ilk iki panel), CZ_SEED (varsayılan 7), CZ_STEPS (varsayılan 4).
# Çıktı: /content/cz-panel/<ad>.webp (768x1029, WebP q75: TestCizgiBudget) + karsilastirma.jpg (üst sıra Flow, alt sıra klein)
# + cz-panel.zip (indirilir). Referans paneller aynı şeritten seçilmez: model şeridi kopyalamasın, yeniden çizsin.
import io, json, os, subprocess, sys, time, urllib.request, zipfile

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")  # parçalı bellekte büyük VAE ayırması sığsın

# Model kartı Flux2KleinPipeline için diffusers ana dalını istiyor.
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-U", "git+https://github.com/huggingface/diffusers.git",
                "transformers", "accelerate", "sentencepiece"], check=True)

import torch
from diffusers import Flux2KleinPipeline
from PIL import Image, ImageDraw

RAW = "https://raw.githubusercontent.com/bilirkesi/acik-ilahiyat-site/" + os.environ.get("CZ_GIT_REF", "main")  # dal ya da commit
SLUG = os.environ.get("CZ_SLUG", "turk-dili-1")
UNIT = int(os.environ.get("CZ_UNIT", "3"))
STRIP = int(os.environ.get("CZ_STRIP", "1"))
SEED = int(os.environ.get("CZ_SEED", "7"))
STEPS = int(os.environ.get("CZ_STEPS", "4"))
OUT = "/content/cz-panel"
os.makedirs(OUT, exist_ok=True)

# scripts/cizgi_flow_prompts.py'nin stil satırı, klein için iki değişiklikle (deneme 2): "balonlar için boş alan" klein'e
# boş balon çizdiriyordu; gotik pencere ve katlı süs havuzu açıkça yasak. klein sayı tutturamıyor (8 tokmak yerine 4):
# kancası tam sayıya dayanan panel gözle kontrol edilir, gerekirse başka CZ_SEED ile yeniden çizilir.
STYLE = ("Ligne-claire comic panel, clean even black outlines, flat colours, warm earthy palette, "
         "simple uncluttered background, portrait 3:4. Absolutely no text, letters, numbers, "
         "speech balloons, empty balloons, panels or captions anywhere in the image. Keep the upper third "
         "calm and simple (sky or plain wall). Never depict real historical people. "
         "Setting: Turkish-Islamic culture and tradition (Ottoman-Turkish town: wooden konak houses "
         "with cumba bay windows, cobblestones, marble Ottoman fountains, bazaar arches, a mosque dome "
         "and minaret in the distance outdoors); no church, cross, bell tower or European shop fronts. "
         "No Gothic, pointed-arch or European-style windows, gables or spires. Fountains are Ottoman wall "
         "fountains (çeşme) with a marble niche and a spout; no tiered European garden fountains.")
REF_NOTE = ("Use the reference image only for the two characters' look (faces, hair, clothes, colours) and the "
            "line style. Do not copy its background, framing or poses: draw the scene described below.")


def get(path: str) -> bytes:
    return urllib.request.urlopen(f"{RAW}/{path}").read()


d = json.loads(get(f"data/{SLUG}/cizgi.json"))
u = next(x for x in d["uniteler"] if x["unite"] == UNIT)
strip = next(s for s in u["seritler"] if s["id"] == STRIP)

panels = {f"u{UNIT}-s{s['id']}-p{i}": p for s in u["seritler"] for i, p in enumerate(s["paneller"], 1)}
# CZ_REFS = "u3-s3-p1@455,515,768,990;u3-s4-p2": panel adları, isteğe bağlı @x0,y0,x1,y1 kırpma kutusu (karakterleri
# sahnesinden ayırmak için). Tam sahne referans verilince model o sahnenin kompozisyonunu kopyalıyordu (deneme 1).
boxes = {}
if os.environ.get("CZ_REFS"):
    refs = []
    for r in os.environ["CZ_REFS"].split(";"):
        name, _, box = r.strip().partition("@")
        if name:
            refs.append(name)
            if box:
                boxes[name] = tuple(int(v) for v in box.split(","))
else:
    both = [k for k, p in panels.items() if not k.startswith(f"u{UNIT}-s{STRIP}-")
            and all(c["ad"].split()[0] in p["sahne"] for c in d["karakterler"][:2])]
    seen, refs = set(), []
    for k in both:  # iki ayrı şeritten: tek sahnenin ayrıntısı (ör. yabancı tarz bir köşk) referansa baskın çıkmasın
        if k.split("-p")[0] not in seen and len(refs) < 2:
            seen.add(k.split("-p")[0]); refs.append(k)
    refs = refs or [k for k in panels if not k.startswith(f"u{UNIT}-s{STRIP}-")][:2]
# Referanslar küçültülür: T4 bf16 hızlı dikkat çekirdeğini desteklemez, tam boyutlu iki referansla dikkat 8,5 GB ister (OOM).
REF_PX = int(os.environ.get("CZ_REF_PX", "512"))
ref_imgs = []
for r in refs:
    im = Image.open(io.BytesIO(get(f"site/{panels[r]['gorsel']}"))).convert("RGB")
    if r in boxes:
        im = im.crop(boxes[r])
    k = REF_PX / max(im.size)
    ref_imgs.append(im.resize((round(im.width * k / 16) * 16, round(im.height * k / 16) * 16), Image.LANCZOS))
print("Referans paneller:", ", ".join(refs))

# Bellek: Colab T4 makinesinde 12 GB RAM var, model 16 GB. enable_model_cpu_offload parçaları RAM'de tutup ilk panelin
# sonunda süreci öldürüyordu (^C). Bunun yerine iki aşama: (1) metin kodlayıcı GPU'da bütün istemleri kodlar ve bellekten
# atılır, (2) çizim modeli (~8 GB) doğrudan GPU'ya yüklenir ve istem gömmeleriyle çalışır.
import gc
from diffusers import Flux2Transformer2DModel

MODEL = "black-forest-labs/FLUX.2-klein-4B"
# CZ_SAHNE_EN: İngilizce sahneleri tutan JSON'un depodaki yolu ({"1": "...", ...}); yoksa cizgi.json'daki Türkçe sahne.
# Deneme 1'de Türkçe sahneler izlenmedi; metin kodlayıcı (Qwen3) İngilizceyi daha iyi anlıyor.
EN = json.loads(get(os.environ["CZ_SAHNE_EN"])) if os.environ.get("CZ_SAHNE_EN") else {}
jobs = []
for i, p in enumerate(strip["paneller"], 1):
    who = " ".join(f"{c['ad']}: {c['tanim']}" for c in d["karakterler"] if c["ad"].split()[0] in p["sahne"])
    scene = f"Scene: {EN[str(i)]}" if str(i) in EN else f"Scene (Turkish): {p['sahne']}"
    jobs.append((f"u{UNIT}-s{STRIP}-p{i}", f"{STYLE} {REF_NOTE if who else ''} Characters: {who} {scene}".replace("  ", " ")))

pipe = Flux2KleinPipeline.from_pretrained(MODEL, transformer=None, torch_dtype=torch.bfloat16).to("cuda")
with torch.no_grad():
    embeds = [pipe.encode_prompt(prompt=text, device="cuda")[0] for _, text in jobs]
pipe.text_encoder = None
gc.collect(); torch.cuda.empty_cache()
pipe.transformer = Flux2Transformer2DModel.from_pretrained(MODEL, subfolder="transformer", torch_dtype=torch.bfloat16, device_map="cuda")
pipe.vae.enable_tiling()  # 768x1024 çözümü T4'te tek parça 3,4 GB daha istiyordu (OOM); parça parça çözülür
pipe.vae.enable_slicing()
print(f"İstemler kodlandı, çizim modeli GPU'da ({torch.cuda.memory_allocated() / 2**30:.1f} GB)")

made = []
for (name, _), emb in zip(jobs, embeds):
    t = time.time()
    kw = dict(prompt_embeds=emb, height=1024, width=768, guidance_scale=1.0, num_inference_steps=STEPS,
              generator=torch.Generator("cpu").manual_seed(SEED + len(made) + 1))
    img = pipe(image=ref_imgs, **kw).images[0]  # image listesi çoklu referans (pipeline_flux2_klein __call__)
    torch.cuda.empty_cache()
    img = img.convert("RGB").resize((768, 1029), Image.LANCZOS)
    img.save(f"{OUT}/{name}.webp", "WEBP", quality=75, method=6)
    made.append(name)
    print(f"{name}: {time.time() - t:.0f} sn, {os.path.getsize(f'{OUT}/{name}.webp') // 1000} KB")

# Karşılaştırma: üst sıra sitedeki Flow paneli, alt sıra klein. Göz kontrolü: yazı sızmış mı, karakterler tanınıyor mu,
# mekân Türk-İslam kültürüne uygun mu, sahne kancayı anlatıyor mu.
W, H = 256, 343
sheet = Image.new("RGB", (W * len(made), H * 2 + 24), "white")
dr = ImageDraw.Draw(sheet)
for j, name in enumerate(made):
    old = Image.open(io.BytesIO(get(f"site/{strip['paneller'][j]['gorsel']}"))).convert("RGB").resize((W, H))
    new = Image.open(f"{OUT}/{name}.webp").resize((W, H))
    sheet.paste(old, (j * W, 0))
    sheet.paste(new, (j * W, H + 24))
    dr.text((j * W + 6, H + 6), f"{name}  (üst: Flow, alt: klein)", fill="black")
sheet.save(f"{OUT}/karsilastirma.jpg", quality=85)

with zipfile.ZipFile("/content/cz-panel.zip", "w") as z:
    for f in sorted(os.listdir(OUT)):
        z.write(f"{OUT}/{f}", f)
print("Bitti:", OUT, "ve /content/cz-panel.zip")
try:
    from IPython.display import Image as IPImage, display
    display(IPImage(f"{OUT}/karsilastirma.jpg"))
    from google.colab import files
    files.download("/content/cz-panel.zip")
except Exception:
    pass
