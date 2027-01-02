#!/usr/bin/env python3
"""Build the static site for a Personal University project.

Usage: build.py PROJECT

Copies site-template/ into PROJECT/site/, injects university.json, bundles every course that has a
manifest.json into site/data.js, and compresses chapter infographics (sips, else Pillow, else PNG copy).
Cleans NotebookLM text: drops citation markers, fixes doubled LaTeX delimiters, removes em dashes.
Validates the course content first (content_check.py, generator/schemas/content.schema.json) and stops
without touching site/ when an item is broken. `--skip-content-check` builds anyway.
"""
import hashlib, html, json, re, shutil, subprocess, sys, time, zipfile
from pathlib import Path
from common import TEMPLATE_DIR, Project, app_source, language_code, load_university
import content_check


def dash(obj):
    """House rule: no em dashes anywhere in site copy."""
    if isinstance(obj, str):
        return re.sub(r"\s*\u2014\s*", ", ", obj)
    if isinstance(obj, list):
        return [dash(x) for x in obj]
    if isinstance(obj, dict):
        return {k: dash(v) for k, v in obj.items()}
    return obj


def clean(text):
    """Drop NotebookLM citation markers like [1], [2-4], [1, 3]; keep markdown list refs and ⟦k⟧.
    NotebookLM sometimes cites by source title instead of number (`[Recovering Tables and Table
    Partitions]`); those markers are dropped too, so the note reads the same either way."""
    out_lines = []
    for ln in (text or "").splitlines():
        s = ln.strip()
        # referans listesi satırları: "- [1] ..." veya "[1] ..."
        if re.match(r"^(?:[-*]\s+)?\[\d+\]", s):
            out_lines.append(ln)
            continue
        ln = re.sub(r"\s*\[\d+(?:\s*[-,]\s*\d+)*\]", "", ln)
        # adla atıf: köşeli parantezde birden çok kelime, ama markdown link degil ("](...)" degil)
        ln = re.sub(r"\s*\[(?![^\]\n]*\]\()[^\]\n]*[ ,][^\]\n]*\]", "", ln)
        out_lines.append(ln)
    text = "\n".join(out_lines)
    text = re.sub(r"\\\\([()\[\]])", r"\\\1", text)
    # NotebookLM bazen urun tanimlayicisindaki "$" yerine LaTeX kacisi yazar: "V\\(CLUSTER_INTERCONNECTS",
    # "CDB\\(ROOT)", "PDB\\)SEED". Boyle bir kacis KaTeX ayraci gibi gorunur ve tanimlayiciyi bozar;
    # geri "$" isaretine cevrilir. Gercek LaTeX ("\\(x^2\\)") korunur: kacis bir tanimlayici
    # bas harfinden once gelmez (buyuk harf veya alt cizgi).
    text = re.sub(r"(?<=[A-Z_])\\\((?=[A-Za-z_])", "$", text)
    text = re.sub(r"(?<=[A-Z_])\\\)(?=[A-Za-z_])", "$", text)
    # "$" isareti kacisli kalmissa ("CDB\\$ROOT") kacis kaldirilir: KaTeX onu ayrac sanir.
    text = re.sub(r"\\(?=\$)", "", text)
    lines = text.strip().split("\n")
    if lines and lines[0].rstrip().endswith(":") and re.match(r"(Here is|Here are|Based on)", lines[0]):
        lines = lines[1:]
    return re.sub(r"[ \t]+", " ", "\n".join(lines)).strip()


def _save_pillow(png, dest, max_side, quality, tall_max_width):
    try:
        from PIL import Image
    except ImportError:
        return None
    im = Image.open(png).convert("RGB")
    w, h = im.size
    if tall_max_width and h > w * 1.6 and w > tall_max_width:
        ratio = tall_max_width / float(w)
        im = im.resize((tall_max_width, max(1, int(h * ratio))), Image.LANCZOS)
    else:
        im.thumbnail((max_side, max_side), Image.LANCZOS)
    im.save(dest, "JPEG", quality=quality, optimize=True, progressive=True)
    return dest.name


def compress_one(png, out_dir, max_side=1800, quality=78, tall_max_width=None):
    """Return the file name written into out_dir.

    Dikey (çok sayfalı stitch) görsellerde max_side her iki kenara uygulanmaz;
    yalnızca genişlik sınırı kullanılır (yoksa 13k px görsel 158 px'e düşer).
    WebP ve küçük kopyalar sonradan, JPG'den üretilir (bkz. image_variants).
    """
    png = Path(png)
    is_aof = png.name.startswith("aof-infographic-")
    if is_aof:
        max_side = 2400
        quality = 90
        tall_max_width = tall_max_width or 2200
    jpg = out_dir / (png.stem + ".jpg")
    if not (jpg.exists() and jpg.stat().st_mtime >= png.stat().st_mtime):
        full = None
        if shutil.which("sips") and not is_aof:
            r = subprocess.run(["sips", "-Z", str(max_side), "-s", "format", "jpeg", "-s", "formatOptions", str(quality), str(png), "--out", str(jpg)],
                               capture_output=True)
            if r.returncode == 0:
                full = jpg.name
        if full is None:
            full = _save_pillow(png, jpg, max_side, quality, tall_max_width)
            if full is None:  # Pillow yok: PNG kopyası
                shutil.copy2(png, out_dir / png.name)
                full = png.name
    else:
        full = jpg.name
    return full


def site_images(proj, slug, pattern, out_dir):
    """Yield (stem, "assets/<slug>/<file>") for a glob like "chapter-*".

    Kaynak PNG'ler (assets/<slug>/, .gitignore'da) varsa sıkıştırır. Yoksa (ör. temiz bir repo
    klonu) site/assets/<slug>/ altında daha önce üretilmiş JPG'leri kullanır; böylece site,
    kaynak görseller olmadan da yeniden kurulabilir.
    """
    pngs = sorted((proj.root / "assets" / slug).glob(pattern + ".png"))
    if pngs:
        for png in pngs:
            full = compress_one(png, out_dir)
            yield png.stem, f"assets/{slug}/{full}"
        return
    for jpg in sorted(out_dir.glob(pattern + ".jpg")):
        if not jpg.stem.endswith("-sm"):
            yield jpg.stem, f"assets/{slug}/{jpg.name}"


def lecture_url(key, s, course):
    if s.get("url"):
        return s["url"]
    if course.get("mode", "lectures") == "lectures" and re.fullmatch(r"[\w-]{11}", key):
        return f"https://www.youtube.com/watch?v={key}"
    return ""


def course_data(proj, slug):
    d = proj.root / "data" / slug
    if not (d / "manifest.json").exists():
        return None
    c, m = proj.courses[slug], json.loads((d / "manifest.json").read_text(encoding="utf-8-sig"))
    st = json.loads((d / "state.json").read_text(encoding="utf-8-sig"))
    plan = json.loads((d / "study_plan.json").read_text(encoding="utf-8-sig"))
    quiz = json.loads((d / "quiz.json").read_text(encoding="utf-8-sig")) if (d / "quiz.json").exists() else {"questions": []}
    questions = quiz.get("questions", []) if isinstance(quiz, dict) else quiz
    by_sid = {s["id"]: {"title": s["title"], "url": lecture_url(k, s, c), "type": s.get("type", "")}
              for k, s in st["sources"].items() if s.get("status") == "ready" and s.get("id")}
    out_dir = proj.root / "site" / "assets" / slug
    out_dir.mkdir(parents=True, exist_ok=True)
    images = dict(site_images(proj, slug, "chapter-*", out_dir))
    aof_infographics = {}
    aof_pages = {}
    for stem, path in site_images(proj, slug, "aof-infographic-*", out_dir):
        # aof-infographic-3-p2 veya aof-infographic-2
        aof_infographics[stem] = path
        pm = re.fullmatch(r"aof-infographic-(\d+)-p(\d+)", stem)
        if pm:
            aof_pages.setdefault(int(pm.group(1)), []).append((int(pm.group(2)), path))
    # düzeltilmiş NLM infografikleri (varsa)
    nlm_infographics = {}
    for stem, path in site_images(proj, slug, "nlm-infographic-*", out_dir):
        nm = re.fullmatch(r"nlm-infographic-(\d+)", stem)
        if nm:
            nlm_infographics[int(nm.group(1))] = path
    chapters = []
    for i, ch in enumerate(plan["chapters"], 1):
        pages = [p for _, p in sorted(aof_pages.get(i, []))]
        single = aof_infographics.get(f"aof-infographic-{i}")
        aof = pages if pages else (single and [single]) or None
        chapters.append({
            "title": ch["title"], "summary": clean(ch.get("summary", "")), "objectives": [clean(o) for o in ch.get("objectives", [])],
            "lectures": [by_sid[s] for s in ch.get("source_ids", []) if s in by_sid],
            "notes": clean(ch.get("grounding", {}).get("answer", "")),
            "cites": ch.get("cites") or [],
            "image": images.get(f"chapter-{i}"),
            "aofInfographic": aof,
            "nlmInfographic": nlm_infographics.get(i),
        })
    # Kitap kontrol notları (data/<slug>/book_checks.json): altyazı tabanlı kart ve Soru & Cevap içeriğinin
    # ders kitabıyla karşılaştırması. Yalnız eklenir; mevcut içerik yeniden üretilmez. data.js'e gömülür (çevrimdışı).
    checks = d / "book_checks.json"
    if checks.exists():
        bc = json.loads(checks.read_text(encoding="utf-8"))
        meta = {k: bc[k] for k in ("kaynak", "kapsam", "tarih") if bc.get(k)}
        for key, entry in (bc.get("chapters") or {}).items():
            i = int(key)
            if 1 <= i <= len(chapters) and entry.get("maddeler"):
                chapters[i - 1]["bookCheck"] = {**meta, **entry}
    mode = c.get("mode", "lectures")
    # Dersin dili: site bu dili sesli okuma ve ekran okuyucu icin kullanir (İngilizce ders Türkçe okunmaz).
    lang = language_code(load_university(proj.root, slug))
    course = {"slug": slug, "subject": c["subject"], "course": c["course"], "professor": c.get("professor", ""),
            "school": c.get("school", ""), "playlist": c.get("playlist", ""), "note": c.get("note", ""),
            "kind": "lectures" if mode == "lectures" else "sources",
            "notebook": m["notebook_url"], "sourceCount": m["source_count"],
            "language": lang, "chapters": chapters, "quiz": questions}
    # Varsayılan vize kapsamı (bölüm numaraları). Yoksa site bölümlerin ilk yarısını alır.
    if c.get("vize_chapters"):
        course["vizeChapters"] = [int(n) for n in c["vize_chapters"] if 1 <= int(n) <= len(chapters)]
    book_units = hap_bilgi(proj, slug, out_dir, book_unit_images(proj, slug, out_dir))
    if book_units:
        course["bookUnits"] = book_units
    # Osmanlıca sesli okunuş sözlüğü (Arap harfli dizi → Latin okunuş); site cihazın TTS'iyle okur.
    okunus = d / "okunus.json"
    if okunus.exists():
        course["okunus"] = json.loads(okunus.read_text(encoding="utf-8"))
    # Harf atölyesi sözlüğü: kelimenin güncel karşılığı ve örnek cümle (Arap harfli, okunuş, anlam).
    sozluk = d / "sozluk.json"
    if sozluk.exists():
        course["sozluk"] = json.loads(sozluk.read_text(encoding="utf-8"))
    # Kavram sözlüğü: ders kavramlarının kökeni, etimolojisi ve örneği.
    kavram_sozluk = d / "kavram_sozlugu.json"
    if kavram_sozluk.exists():
        course["kavramSozluk"] = json.loads(kavram_sozluk.read_text(encoding="utf-8"))
    # Kök Ailesi (#/kok): kökler, türeyen kelimeler ve kalıpları.
    kokler = d / "kokler.json"
    if kokler.exists():
        course["kokler"] = {k: v for k, v in json.loads(kokler.read_text(encoding="utf-8")).items() if k != "not"}
    # Okuma parçaları: metinler okuma.js'e (ayrı paket), katalog için yalnız başlık listesi data.js'e.
    okuma = d / "okuma.json"
    if okuma.exists():
        ok = json.loads(okuma.read_text(encoding="utf-8"))
        course["okuma"] = [{"id": t["id"], "unite": t.get("unite"), "baslik": t["baslik"], "yazar": t.get("yazar", ""),
                            "ceviri": t.get("ceviri", ""), **({"kaynak": t["kaynak"]} if t.get("kaynak") else {})}
                           for t in ok.get("metinler", [])]
        if ok.get("kaynak"):
            course["okumaKaynak"] = ok["kaynak"]
    # Çizgi roman: senaryo cizgi.js'e (ayrı paket); data.js'e ünite listesi ve panel görselleri
    # (offline_packs() görselleri bu yollardan bulup dersin çevrimdışı paketine koyar).
    cizgi = d / "cizgi.json"
    if cizgi.exists():
        cz = json.loads(cizgi.read_text(encoding="utf-8"))
        course["cizgi"] = [{"unite": u["unite"], "baslik": u["baslik"], "seritler": len(u["seritler"]),
                            "gorseller": ([u["harita"]["gorsel"]] if u.get("harita") else []) + [p["gorsel"] for s in u["seritler"] for p in s["paneller"]],
                            "sesler": [s["ses"]["dosya"] for s in u["seritler"] if s.get("ses")]}
                           for u in cz.get("uniteler", [])]
    counts = content_counts(d)
    if counts:
        course["sayilar"] = counts
    audio = chapter_audio(proj, slug)
    if audio:
        course["audio"] = audio
    # Tek dosyalık çalışma uygulaması (scripts/build_study_app.py üretir): build.py yalnız bağlar.
    if (proj.root / "site" / "apps" / f"{slug}.html").exists():
        course["app"] = f"apps/{slug}.html"
    return course


def content_counts(d):
    """Dersin tembel paketlerdeki içerik sayıları ve çıkmış kitapçık listesi: ders vitrini (#/course/<slug>) 8 MB'lık past_exams.js'i
    yüklemeden gösterebilsin diye data.js'e yalnız sayılar girer. Dosya yoksa ya da bozuksa o sayı atlanır."""
    out = {}
    try:
        sessions = json.loads((d / "past_exams.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        sessions = None
    if isinstance(sessions, list):
        sessions = [s for s in sessions if isinstance(s, dict) and s.get("questions")]
        if sessions:
            # Aynı sınavın kitapçıkları (A-D) aynı soruları karışık sırayla sorar: soru sayısı sınav başına
            # bir kez, en uzun kitapçığından sayılır. Sınav = kimliğin "-<grup>" eki atılmış hâli.
            per_exam = {}
            for s in sessions:
                key = re.sub(r"-[a-z]$", "", str(s.get("exam_id", ""))) if s.get("group") else str(s.get("exam_id", ""))
                per_exam[key] = max(per_exam.get(key, 0), len(s["questions"]))
            out["cikmis"] = len(sessions)
            out["cikmisSinav"] = len(per_exam)
            out["cikmisSoru"] = sum(per_exam.values())
            # Kitapçık listesi: vitrin her sınavın kitapçığına doğrudan link verir (past_exams.js yüklenmeden).
            out["kitapciklar"] = [{"id": s["exam_id"], "year": s.get("year", ""), "term": s.get("term", ""),
                                   "group": s.get("group", ""), "soru": len(s["questions"])}
                                  for s in sessions if s.get("exam_id")]
    unit_q = 0
    for f in sorted((d / "unit_quizzes").glob("unit-*.json")):
        try:
            unit_q += len(json.loads(f.read_text(encoding="utf-8-sig")).get("questions") or [])
        except (OSError, ValueError, AttributeError):
            continue
    if unit_q:
        out["uniteSoru"] = unit_q
    return out


def write_okuma(root, site, order):
    """data/<slug>/okuma.json (Osmanlıca okuma parçaları) -> site/okuma.js (window.OKUMA).

    Uygulama kabuğuna girer: internetsiz de okunur. Metin yoksa boş nesne yazılır.
    """
    out = {}
    for slug in order:
        f = root / "data" / slug / "okuma.json"
        if f.exists():
            out[slug] = json.loads(f.read_text(encoding="utf-8"))
    (site / "okuma.js").write_text("window.OKUMA = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n",
                                   encoding="utf-8")


def _vtt_time(seconds):
    ms = int(round(float(seconds) * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"


def _cue_text(panel):
    balon = " ".join((b.get("metin") or "").strip() for b in panel.get("balon") or []).strip()
    return balon or (panel.get("sahne") or "").strip()


def write_strip_captions(site, rel, strip):
    """Şerit videosunun altyazısı: ses.paneller zamanları + panel metni -> <video>.vtt."""
    ses = strip.get("ses") or {}
    starts = ses.get("paneller") or []
    paneller = strip.get("paneller") or []
    if not starts or not paneller:
        return None
    out = site / (rel[:-4] + ".vtt" if rel.endswith(".mp4") else rel + ".vtt")
    lines = ["WEBVTT", ""]
    for i, start in enumerate(starts):
        end = starts[i + 1] if i + 1 < len(starts) else (ses.get("sure") or float(start) + 5)
        if end <= start:
            continue
        text = _cue_text(paneller[i]) if i < len(paneller) else ""
        if not text:
            continue
        lines += [f"{_vtt_time(start)} --> {_vtt_time(end)}", text, ""]
    if len(lines) <= 2:
        return None
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\n".join(lines), encoding="utf-8")
    return out


def write_cizgi(root, site, order):
    """data/<slug>/cizgi.json (çizgi roman senaryoları) -> site/cizgi.js (window.CIZGI).

    Uygulama kabuğuna girer; panel görselleri dersin çevrimdışı paketindedir.
    """
    out = {}
    for slug in order:
        f = root / "data" / slug / "cizgi.json"
        if f.exists():
            d = json.loads(f.read_text(encoding="utf-8"))
            # Şerit videosu (scripts/cizgi_video.py çıktısı) varsa senaryoya yolunu ekle:
            # site/assets/<slug>/cizgi-video/u<ünite>-s<şerit>.mp4. Dosya yoksa şeritte video olmaz.
            for u in d.get("uniteler") or []:
                for s in u.get("seritler") or []:
                    rel = s.get("video") or f"assets/{slug}/cizgi-video/u{u.get('unite')}-s{s.get('id')}.mp4"
                    if (site / rel).exists():
                        s["video"] = rel
                        write_strip_captions(site, rel, s)
                    else:
                        s.pop("video", None)
                    # Panel klibi: u<ünite>-s<şerit>-p<panel>.mp4 dosyası varsa panelde "Canlandır" düğmesi çıkar.
                    for i, p in enumerate(s.get("paneller") or [], 1):
                        clip = f"assets/{slug}/cizgi-video/u{u.get('unite')}-s{s.get('id')}-p{i}.mp4"
                        if (site / clip).exists():
                            p["klip"] = clip
            out[slug] = d
    (site / "cizgi.js").write_text("window.CIZGI = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n",
                                   encoding="utf-8")


def chapter_audio(proj, slug):
    """Bölüm sesli dersleri (scripts/generate_chapter_audio.py üretir).

    data/<slug>/audio.json'daki her bölüm için site/audio/<slug>/<file> varsa
    {"<n>": {src, dur, bytes}} döner; app.js bölüm sayfasında <audio> oynatıcısı gösterir.
    """
    spec = proj.root / "data" / slug / "audio.json"
    if not spec.exists():
        return None
    out = {}
    for a in json.loads(spec.read_text(encoding="utf-8-sig")).get("chapters", []):
        f = proj.root / "site" / "audio" / slug / a["file"]
        if f.exists():
            out[str(a["chapter"])] = {"src": f"audio/{slug}/{a['file']}", "dur": round(a.get("duration", 0)),
                                      "bytes": f.stat().st_size}
    return out or None


def hap_bilgi(proj, slug, out_dir, book_units):
    """data/<slug>/hap_bilgi.json → ünite başına "Hap Bilgi" infografiği (hafıza yolu haritası).

    Kitap ünite infografiği olan ünitede onun yanına sekme olur (alts); olmayan ünitede
    tek başına gösterilir (image yok, yalnız alts). Görsel site/assets/<slug>/<file> JPG'sidir.
    """
    spec = proj.root / "data" / slug / "hap_bilgi.json"
    units = list(book_units or [])
    if not spec.exists():
        return units or None
    by_unit = {u["unit"]: u for u in units}
    for h in json.loads(spec.read_text(encoding="utf-8")).get("units", []):
        if not h.get("file") or not (out_dir / h["file"]).exists():
            continue
        alt = {"label": "Hap Bilgi", "title": h.get("title") or "", "note": h.get("note") or "",
               "image": f"assets/{slug}/{h['file']}"}
        u = by_unit.get(h["unit"])
        if u is None:
            u = {"unit": h["unit"], "title": h.get("title") or "", "chapter": h.get("chapter")}
            by_unit[h["unit"]] = u
            units.append(u)
        u.setdefault("alts", []).append(alt)
    return sorted(units, key=lambda u: u["unit"]) or None


def book_unit_images(proj, slug, out_dir):
    """Ders kitabı ünite özeti infografikleri (scripts/render_unit_infographics.py üretir).

    data/<slug>/unit_infographics.json'daki her ünite için site/assets/<slug>/kitap-unite-N.jpg
    varsa {unit, title, chapter, image} döner; app.js bunları bölümlere ya da "Diğer üniteler"e koyar.
    """
    spec = proj.root / "data" / slug / "unit_infographics.json"
    if not spec.exists():
        return
    out = []
    for u in json.loads(spec.read_text(encoding="utf-8")).get("units", []):
        name = f"kitap-unite-{u['unit']}.jpg"
        if (out_dir / name).exists():
            out.append({"unit": u["unit"], "title": u["title"], "chapter": u.get("chapter"),
                        "image": f"assets/{slug}/{name}"})
    return out


def forecast_snapshots(root):
    """data/forecasts/<sınav-id>.json → site kartı: sınavdan önce dondurulmuş tahmin.

    `#/sikcikan` ve `#/puan` donmuş tahmini buradan gösterir (scope, ünite payları,
    en çok soru beklenen üniteler). Yalnız kapsam içi üniteler taşınır; `-sonuc` (gerçek
    sınavla karşılaştırma) ve `backtest` kart değildir. Bozuk dosya atlanır."""
    out = {}
    folder = Path(root) / "data" / "forecasts"
    if not folder.is_dir():
        return {}
    for path in sorted(folder.glob("*.json")):
        if path.name.endswith("-sonuc.json") or path.name in ("backtest.json", "golden.json"):
            continue
        try:
            snap = json.loads(path.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            continue
        courses = {}
        for slug, c in (snap.get("courses") or {}).items():
            b = c.get("basedOn") or {}
            courses[slug] = {
                "scope": c.get("scope") or [], "topUnits": c.get("topUnits") or [],
                "units": [{"unit": u.get("unit"), "n": u.get("n"), "share": round(u.get("scopeShare") or 0, 4)}
                          for u in c.get("units") or [] if u.get("inScope") and u.get("unit")],
                "sessions": b.get("sessions"), "questions": b.get("questions")}
        if courses:
            out[(snap.get("exam") or {}).get("id") or path.stem] = {
                "exam": snap.get("exam") or {}, "createdAt": snap.get("createdAt"),
                "commit": snap.get("commit"), "method": snap.get("method"), "courses": courses}
    return out


def golden_exam(root):
    """data/forecasts/golden.json → `forecast.golden` (#/altin). Geriye dönük testte rastgele seçimi geçemeyen
    ders yayımlanmaz. Soru satırı: [site kimliği, farklı yıl sayısı, kaç kez soruldu]."""
    try:
        data = json.loads((Path(root) / "data" / "forecasts" / "golden.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return {}
    out = {}
    for slug, c in (data.get("courses") or {}).items():
        b = c.get("backtest") or {}
        if not b.get("tests") or b["hit"] <= b["random"]:
            continue
        out[slug] = {"q": [[q["id"], len(q["years"]), q["asked"]] for q in c["questions"]],
                     "years": c["years"], "sessions": c["sessions"],
                     "hit": b["hit"], "random": b["random"], "last": b["tests"][-1]}
        # Rozetler (#/madalya) yalnız altın cevaplar bronzlardan daha sık geri dönmüşse yayımlanır.
        m = c.get("medals") or {}
        gold, bronze = m.get("altin", [0, 0]), m.get("bronz", [0, 0])
        if gold[1] and bronze[1] and gold[0] / gold[1] > bronze[0] / bronze[1]:
            out[slug]["medals"] = m
    return out


def public_config(u):
    keys = ["name", "shortName", "tagline", "headline", "issuer", "issuerUrl", "passMark", "codePrefix", "colors",
            "showNotebookLinks", "ai", "plannedCourses", "storageKey", "exams", "grading", "repoUrl", "forecast", "talep"]
    return {k: u[k] for k in keys if k in u}


def rev(path):
    """İçerik özeti: service worker ve indirme paketleri dosyanın değişip değişmediğini buna bakarak anlar.
    Metin dosyalarında satır sonları normalleştirilir: Windows'ta core.autocrlf ile çalışma ağacı CRLF
    olur, depoda LF; hash her iki yerde aynı olmalı ki cache-bust çalışsın. İkili dosyalar (png, woff2)
    ham baytlarıyla hash'lenir."""
    data = path.read_bytes()
    if b"\x00" not in data:
        data = data.replace(b"\r\n", b"\n")
    return hashlib.sha256(data).hexdigest()[:10]


SMALL_WIDTH = 640


def image_variants(site, data):
    """Ders verisindeki her JPG'nin yanına .webp (aynı boy) ve genişse -sm.webp (640px) üretir.

    Dönüş: {"assets/<ders>/x.jpg": [genişlik, yükseklik, küçük_kopya_var_mı]}. app.js bununla
    <picture> + width/height yazar; çevrimdışı paketler JPG yerine WebP'leri indirir.
    Pillow yoksa boş döner ve site JPG'lerle çalışmaya devam eder.
    """
    try:
        from PIL import Image
    except ImportError:
        print("warning: Pillow yok; WebP kopyaları üretilmedi", file=sys.stderr)
        return {}
    paths = sorted(set(re.findall(r'assets/[^"\\]+?\.jpg', json.dumps(data, ensure_ascii=False))))
    out = {}
    for p in paths:
        jpg = site / p
        if not jpg.exists():
            continue
        with Image.open(jpg) as im:
            w, h = im.size
            targets = [(jpg.with_suffix(".webp"), w, 80)]
            if w > SMALL_WIDTH * 1.25:
                targets.append((jpg.with_name(jpg.stem + "-sm.webp"), SMALL_WIDTH, 75))
            stale = [t for t in targets if not (t[0].exists() and t[0].stat().st_mtime >= jpg.stat().st_mtime)]
            if stale:
                rgb = im.convert("RGB")
                for dest, width, quality in stale:
                    img = rgb if width == w else rgb.resize((width, max(1, round(h * width / w))), Image.LANCZOS)
                    img.save(dest, "WEBP", quality=quality, method=6)
        out[p] = [w, h, len(targets) > 1]
    return out


def chat_summary(root, slugs):
    """Soru-cevap korpusunun ozeti: katalog sayfasi 1 MB'lik chat.js'i yuklemeden sayiyi gosterir."""
    questions = 0
    courses = 0
    for slug in slugs:
        path = root / "data" / slug / "chat.json"
        if not path.exists():
            continue
        try:
            items = json.loads(path.read_text(encoding="utf-8-sig")).get("items") or []
        except (OSError, ValueError):
            continue
        n = sum(1 for it in items if it.get("q") and it.get("a"))
        if n:
            questions += n
            courses += 1
    return {"questions": questions, "courses": courses}


def unreviewable_ids(root, slugs):
    """Cevap anahtarı olmayan çıkmış soru kimlikleri (p:slug:exam:n).

    pastToQuiz'in isCorrect kuralını yansıtır (`o.isCorrect || (correct && key == correct)`).
    Site bunları `window.UNREVIEWABLE` olarak alır: incelemeye alınamazlar (yeni kartları
    recordAnswer'da açılmaz), oluşmuş kartları da hiçbir sayaç göstermez.
    """
    out = []
    for slug in slugs:
        path = root / "data" / slug / "past_exams.json"
        if not path.exists():
            continue
        try:
            sessions = json.loads(path.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            continue
        for sess in sessions if isinstance(sessions, list) else []:
            for i, q in enumerate(sess.get("questions") or []):
                correct = q.get("correct")
                if not any(o.get("isCorrect") or (correct and o.get("key") == correct)
                           for o in q.get("options") or []):
                    out.append(f"p:{slug}:{sess.get('exam_id')}:{q.get('n') or i + 1}")
    return out


def cizgi_part(files):
    """Paketteki çizgi roman payı [dosya, bayt]: çevrimdışı sayfası boyutu parça parça gösterir."""
    hits = [f for f in files if "/cizgi" in f[0]]
    return [len(hits), sum(f[2] for f in hits)]


def offline_packs(site, data, images):
    """Ders başına çevrimdışı paket: data.js'in andığı görseller (WebP kopyası varsa onlar)."""
    packs = {}
    # Çıkmış sınav ve ünite testi görselleri (ör. Osmanlıca şıklar) data.js dışında durur.
    extra = "".join((site / n).read_text(encoding="utf-8") for n in ("past_exams.js", "unit_quizzes.js")
                    if (site / n).exists())
    for course in data:
        slug = course["slug"]
        paths = sorted(set(re.findall(r'assets/' + re.escape(slug) + r'/[^"\\]+?\.(?:jpg|jpeg|png|webp)',
                                      json.dumps(course, ensure_ascii=False) + extra)))
        files = []
        for p in paths:
            # Pakete yalnız tam boy WebP girer: telefonlar (2-3x ekran) zaten onu seçer, yakınlaştırma
            # da onu açar. -sm.webp istenirse sw.js paketteki tam boya düşer (PACK_FALLBACK).
            q = p[:-4] + ".webp" if p in images else p
            f = site / q
            if not f.exists():
                print(f"warning: {q} is referenced but missing", file=sys.stderr)
                continue
            files.append([q, rev(f), f.stat().st_size])
        packs[slug] = {"bytes": sum(x[2] for x in files), "files": files, "cizgi": cizgi_part(files)}
        # Sesli dersler ayrı paket: görsellerden bağımsız indirilip silinebilsin.
        audio = [[a["src"], rev(site / a["src"]), a["bytes"]] for _, a in sorted((course.get("audio") or {}).items(), key=lambda x: int(x[0]))]
        # Çizgi roman şerit kayıtları (audio/<ders>/cizgi-*.mp3) da ses paketine girer.
        for src in (x for u in course.get("cizgi") or [] for x in u.get("sesler", [])):
            f = site / src
            if f.exists():
                audio.append([src, rev(f), f.stat().st_size])
            else:
                print(f"warning: {src} is referenced but missing", file=sys.stderr)
        if audio:
            packs[slug + "-ses"] = {"bytes": sum(x[2] for x in audio), "files": audio, "cizgi": cizgi_part(audio)}
    # Soru-cevap korpusu kabukta değil: soru soran öğrenci tek dosyalık paketi kendisi indirir.
    chat = site / "chat.js"
    if chat.exists():
        size = chat.stat().st_size
        packs["soru"] = {"bytes": size, "files": [["chat.js", rev(chat), size]]}
    return {"packs": packs, "images": images}


# Paylaşım önizlemesi (og:image) için kullanılabilecek yazı tipleri; ilk bulunan kullanılır.
OG_FONTS = {
    "serif": ["/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf", "C:/Windows/Fonts/georgia.ttf",
              "/System/Library/Fonts/Supplemental/Georgia.ttf", "/Library/Fonts/Georgia.ttf"],
    "serif-bold": ["/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", "C:/Windows/Fonts/georgiab.ttf",
                   "/System/Library/Fonts/Supplemental/Georgia Bold.ttf", "/Library/Fonts/Georgia Bold.ttf"],
    "sans": ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "C:/Windows/Fonts/segoeui.ttf",
             "C:/Windows/Fonts/arial.ttf", "/System/Library/Fonts/Supplemental/Arial.ttf", "/Library/Fonts/Arial.ttf"],
}


def og_image(site, uni, data):
    """1200x630 paylaşım görseli: site adı, slogan ve dersler. Pillow veya yazı tipi yoksa eskisi korunur."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        return
    def font(kind, size):
        for f in OG_FONTS[kind]:
            if Path(f).exists():
                return ImageFont.truetype(f, size)
        return None
    if not font("serif", 10) or not font("sans", 10):
        print("warning: og-image.png not regenerated (no TTF font found)", file=sys.stderr)
        return
    colors = uni.get("colors") or {}
    navy, gold, paper = colors.get("primary", "#1b2a4a"), colors.get("accent", "#b08d4a"), colors.get("paper", "#f8f4ea")
    W, H = 1200, 630
    im = Image.new("RGB", (W, H), navy)
    d = ImageDraw.Draw(im)
    d.rectangle([24, 24, W - 25, H - 25], outline=gold, width=3)
    d.rectangle([36, 36, W - 37, H - 37], outline=gold, width=1)
    # Arma: kalkan + on uçlu yıldız + açık kitap (crest() ile aynı motif).
    import math
    ox, oy, k = 92, 150, 1.45
    sx = lambda x: ox + x * k
    sy = lambda y: oy + y * k
    shield = [(sx(8), sy(6)), (sx(112), sy(6)), (sx(112), sy(68))]
    shield += [(sx(60 + 52 * math.cos(a / 20 * math.pi)), sy(68 + 72 * math.sin(a / 20 * math.pi))) for a in range(0, 21)]
    shield += [(sx(8), sy(68))]
    d.polygon(shield, fill=navy, outline=gold, width=4)
    star = []
    for i in range(20):
        r = 7 if i % 2 else 16
        a = math.pi / 10 * i - math.pi / 2
        star.append((sx(60 + r * math.cos(a)), sy(40 + r * math.sin(a))))
    d.polygon(star, fill=gold)
    d.polygon([(sx(26), sy(80)), (sx(58), sy(76)), (sx(58), sy(110)), (sx(26), sy(114))], fill=paper)
    d.polygon([(sx(94), sy(80)), (sx(62), sy(76)), (sx(62), sy(110)), (sx(94), sy(114))], fill="#efe6d2")

    def fit(text, kind, size, maxw):
        while size > 14:
            f = font(kind, size)
            if d.textlength(text, font=f) <= maxw:
                return f
            size -= 2
        return font(kind, size)
    x, maxw = 330, W - 330 - 80
    sans = font("sans", 22)
    d.text((x, 130), (uni.get("shortName") or uni["name"]).upper(), font=sans, fill=gold)
    title = fit(uni["name"], "serif-bold" if font("serif-bold", 10) else "serif", 68, maxw)
    d.text((x, 168), uni["name"], font=title, fill=paper)
    tag = uni.get("tagline", "")
    y = 268
    if tag:
        d.text((x, y), tag, font=fit(tag, "serif", 34, maxw), fill="#e9dcbf")
        y += 62
    d.line([(x, y + 8), (x + 120, y + 8)], fill=gold, width=3)
    y += 34
    small = font("sans", 25)
    for c in data[:5]:
        d.text((x, y), "•  " + c["subject"], font=small, fill=paper)
        y += 38
    foot = "Çalışma notları · Çıkmış sorular · Deneme sınavları · İnternetsiz çalışır"
    d.text((x, H - 92), foot, font=fit(foot, "sans", 22, maxw), fill=gold)
    im.save(site / "og-image.png", optimize=True)


# Kurulumda önbelleğe alınan uygulama kabuğu (görseller hariç; onlar ders paketlerinde).
SHELL_FILES = ["index.html", "boot.js", "styles.css", "app.js", "data.js", "interactive.js", "coursegraph.js",
               "graphx.js", "past_exams.js", "unit_quizzes.js", "okuma.js", "cizgi.js",
               "manifest.webmanifest", "favicon.svg"]
SHELL_DIRS = ["fonts", "icons"]
# Kendi kaynağımızdan gelen üçüncü taraf dosyaları (KaTeX). Uygulama kabuğuna girmez:
# içerikte formül yok, 550 KB'ı her kurulumda önbelleğe almak boşa yük olur. Yalnızca
# kopyalanır, sayfa gerektiğinde `vendor/katex/` yolundan yükler.
VENDOR_DIRS = ["vendor"]


def write_sitemap(site, site_url, noindex, paths=(), lastmod=None):
    """Uygulama #/ adreslerinde çalışır ve Google karma (#) sonrasını ayrı sayfa saymaz; bu yüzden
    site haritası kök adresi ve `write_static_pages` ile yazılan ders/bölüm sayfalarını (paths,
    site köküne göre `ders/<slug>/` biçiminde) listeler. Proje alt yolunda (github.io/<repo>/)
    robots.txt okunmaz; tarama izni meta robots ile verilir. lastmod: yol -> YYYY-MM-DD
    (`content_dates`); verilmeyen yol bugünün tarihini alır."""
    out = site / "sitemap.xml"
    if noindex or not site_url:
        out.unlink(missing_ok=True)
        return
    day = time.strftime("%Y-%m-%d", time.gmtime())
    lastmod = lastmod or {}
    rows = "".join(f'  <url><loc>{html.escape(site_url + p)}</loc><lastmod>{lastmod.get(p, day)}</lastmod></url>\n'
                   for p in ["", *paths])
    out.write_text('<?xml version="1.0" encoding="UTF-8"?>\n'
                   '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                   + rows + '</urlset>\n', encoding="utf-8")


def _git_day(root, *rels):
    """Verilen yolların son değişiklik günü (YYYY-MM-DD). Commit edilmemiş değişiklik varsa ya da
    git yoksa bugün: site haritası her derlemede tüm sayfalara yeni tarih basmasın, ama gerçek
    içerik değişikliği de gecikmesin."""
    today = time.strftime("%Y-%m-%d", time.gmtime())
    try:
        dirty = subprocess.run(["git", "status", "--porcelain", "--", *rels], cwd=root,
                               capture_output=True, text=True, timeout=30)
        if dirty.returncode or dirty.stdout.strip():
            return today
        r = subprocess.run(["git", "log", "-1", "--format=%cs", "--", *rels], cwd=root,
                           capture_output=True, text=True, timeout=30)
        return r.stdout.strip() or today
    except (OSError, subprocess.SubprocessError):
        return today


def content_dates(root, paths):
    """Site haritası lastmod değerleri: ders/bölüm sayfası `data/<slug>/` (ve sayfaları yazan
    build.py) en son ne zaman değiştiyse o gün; kök adres bunların en yenisi."""
    gen = "generator/scripts/build.py"
    by_slug, out = {}, {}
    for p in paths:
        slug = p.split("/")[1]
        if slug not in by_slug:
            by_slug[slug] = _git_day(root, f"data/{slug}", gen)
        out[p] = by_slug[slug]
    out[""] = max([*out.values(), _git_day(root, "data/university.json", "generator/site-template/index.html", gen)])
    return out


STATIC_DIR = "ders"


def _inline_md(text):
    t = html.escape(text, quote=False)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    return re.sub(r"(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?!\w)", r"<em>\1</em>", t)


def md_to_html(text):
    """Çalışma notlarının küçük Markdown alt kümesi (başlık, paragraf, madde, kalın/eğik) için
    dizinlenebilir HTML. Uygulamadaki `md()` ile aynı içeriği okur ama etkileşim eklemez."""
    text = re.sub(r"⟦[^⟧]*⟧", "", text or "").replace("\u00ad", "")
    out, para, items, kind = [], [], [], None
    levels = [len(m) for m in re.findall(r"^\s*(#{1,6})\s", text, re.M)]
    top = min(levels) if levels else 2

    def flush():
        nonlocal para, items, kind
        if para:
            out.append("<p>" + " ".join(_inline_md(x) for x in para) + "</p>")
            para = []
        if items:
            out.append(f"<{kind}>" + "".join(f"<li>{_inline_md(x)}</li>" for x in items) + f"</{kind}>")
            items, kind = [], None

    for ln in text.splitlines():
        s = ln.strip()
        h = re.match(r"^(#{1,6})\s+(.*)$", s)
        b = re.match(r"^[-*•]\s+(.*)$", s)
        o = re.match(r"^\d+[.)]\s+(.*)$", s)
        if not s:
            flush()
        elif h:
            flush()
            lvl = min(3 + len(h.group(1)) - top, 6)  # h1 bölüm başlığı, h2 "Çalışma notları"
            out.append(f"<h{lvl}>{_inline_md(h.group(2).strip('# '))}</h{lvl}>")
        elif b or o:
            if para:
                flush()
            k = "ul" if b else "ol"
            if kind and kind != k:
                flush()
            kind = k
            items.append((b or o).group(1))
        else:
            if items:
                flush()
            para.append(s)
    flush()
    return "\n".join(out)


def _desc(text, limit=155):
    t = re.sub(r"\s+", " ", re.sub(r"[*#⟦⟧]", "", text or "")).strip()
    return t if len(t) <= limit else t[:limit].rsplit(" ", 1)[0].rstrip(",;:") + "…"


def json_ld(obj):
    """Yapılandırılmış veri (schema.org JSON-LD) bloğu. Veri bloğudur, betik değildir: CSP
    `script-src 'self'` onu engellemez, tarayıcı çalıştırmaz, arama motorları okur.
    `</` kaçışı metnin bloğu erken kapatmasını önler."""
    if not obj:
        return ""
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    return f'<script type="application/ld+json">{text}</script>\n'


def course_code(c):
    """`course` alanının başındaki ders kodu (ör. "TÜR201U - Türk Dili I" -> "TÜR201U")."""
    m = re.match(r"\s*([A-ZÇĞİÖŞÜ]{2,5}\d{3}[A-Z]?)\b", c.get("course") or "")
    return m.group(1) if m else ""


def _chapter_lead(summary):
    """Bölüm özetleri çoğunlukla "Bu bölümde ..." diye açılır; arama sonucunda bu kalıp yer
    kaplamasın diye atılır ve cümle büyük harfle başlar."""
    t = re.sub(r"^\s*Bu (?:bölüm|ünite)(?:de|nin amacı)[,:]?\s*", "", summary or "")
    if t and t != summary:
        t = ("İ" if t[0] == "i" else t[0].upper()) + t[1:]
    return t


def _static_page(*, title, desc, canonical, depth, robots, csp, v, name, body, site_url="", jsonld=None):
    up = "../" * depth
    canon = f'<link rel="canonical" href="{html.escape(canonical)}">\n' if canonical else ""
    og_url = f'<meta property="og:url" content="{html.escape(canonical)}">\n' if canonical else ""
    if site_url:  # paylaşım önizlemesi: sitenin ortak görseli (og:image mutlak adres ister)
        img = html.escape(site_url + "og-image.png")
        og_url += (f'<meta property="og:image" content="{img}">\n'
                   '<meta property="og:image:width" content="1200">\n'
                   '<meta property="og:image:height" content="630">\n'
                   '<meta name="twitter:card" content="summary_large_image">\n'
                   f'<meta name="twitter:image" content="{img}">\n')
    og_url += json_ld(jsonld)
    return f"""<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
{csp}<meta name="referrer" content="strict-origin-when-cross-origin">
<title>{html.escape(title)}</title>
<meta name="description" content="{html.escape(desc)}">
<meta name="robots" content="{robots}">
{canon}<meta property="og:type" content="article">
<meta property="og:site_name" content="{html.escape(name)}">
<meta property="og:locale" content="tr_TR">
<meta property="og:title" content="{html.escape(title)}">
<meta property="og:description" content="{html.escape(desc)}">
{og_url}<link rel="icon" href="{up}favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="{up}styles.css?v={v}">
</head>
<body>
<header class="masthead">
  <a class="brand" href="{up}"><span class="brand-text"><span class="brand-name">{html.escape(name)}</span></span></a>
</header>
<main id="app">
{body}
</main>
<footer class="footer">
  <p>{html.escape(name)} gönüllü hazırlanan ücretsiz bir çalışma projesidir; resmî bir kurum değildir. Çalışma notları NotebookLM ile ders kaynaklarından üretilmiştir ve hata içerebilir.</p>
</footer>
</body>
</html>
"""


def write_static_pages(site, site_url, uni, data, robots, v, csp_meta):
    """Her ders ve bölüm için `site/ders/<slug>/[<n>/]index.html` yazar: başlık, açıklama,
    canonical, tek h1 ve bölümün çalışma notları düz HTML olarak. Arama motorları bu gerçek
    adresleri ayrı sayfa olarak dizinler; her sayfa uygulamadaki karşılığına (#/course/...)
    bağlantı verir. Betik yüklemez; klasör her derlemede baştan yazılır. Döndürdüğü yollar
    site haritasına girer."""
    root = site / STATIC_DIR
    if root.exists():
        shutil.rmtree(root)
    name = uni["name"]
    paths = []
    for c in data:
        slug, subject = c["slug"], c.get("subject") or c["slug"]
        chapters = c.get("chapters") or []
        cdir = root / slug
        cdir.mkdir(parents=True)
        crel = f"{STATIC_DIR}/{slug}/"
        code = course_code(c)
        label = f"{code} {subject}".strip()
        curl = site_url + crel if site_url else ""
        cdesc = _desc(f"AÖF İlahiyat {label}: {len(chapters)} bölümlük ücretsiz ders notları, bölüm özetleri, "
                      f"çıkmış sorular ve deneme sınavları. Konular: " + ", ".join(ch["title"] for ch in chapters), 160)
        publisher = {"@type": "Organization", "name": name, **({"url": site_url} if site_url else {})}
        about = {"@type": "Course", "name": c.get("course") or subject, "inLanguage": "tr",
                 **({"courseCode": code} if code else {})}
        crumbs = [{"@type": "ListItem", "position": 1, "name": name, **({"item": site_url} if site_url else {})},
                  {"@type": "ListItem", "position": 2, "name": subject, **({"item": curl} if curl else {})}]
        cld = {"@context": "https://schema.org", "@graph": [
            {"@type": "CollectionPage", "name": f"{subject} ders notları", "description": cdesc,
             **({"url": curl, "@id": curl} if curl else {}), "inLanguage": "tr", "isAccessibleForFree": True,
             "about": about, "publisher": publisher,
             "hasPart": [{"@type": "LearningResource", "name": f"{i}. {ch['title']}",
                          **({"url": f"{curl}{i}/"} if curl else {})} for i, ch in enumerate(chapters, 1)]},
            {"@type": "BreadcrumbList", "itemListElement": crumbs}]}
        rows = "\n".join(
            f'<li><a href="{i}/">{i}. {html.escape(ch["title"])}</a>'
            + (f'<br><span class="muted small">{html.escape(_desc(ch.get("summary"), 220))}</span>' if ch.get("summary") else "")
            + "</li>" for i, ch in enumerate(chapters, 1))
        body = (f'<p class="crumbs"><a href="../../">Katalog</a> / {html.escape(subject)}</p>\n'
                f'<h1>{html.escape(subject)}</h1>\n'
                + (f'<p>{html.escape(c["course"])}</p>\n' if c.get("course") and c["course"] != subject else "")
                + f'<h2>Bölümler</h2>\n<ol class="static-chapters">\n{rows}\n</ol>\n'
                f'<p><a class="btn" href="../../#/course/{slug}">Derse etkileşimli sürümde git</a></p>')
        (cdir / "index.html").write_text(_static_page(
            title=f"{subject}{f' ({code})' if code else ''} ders notları ve özetleri | {name}", desc=cdesc,
            canonical=curl, depth=2, robots=robots, csp=csp_meta,
            v=v, name=name, body=body, site_url=site_url, jsonld=cld), encoding="utf-8")
        paths.append(crel)
        for i, ch in enumerate(chapters, 1):
            (cdir / str(i)).mkdir()
            rel = f"{crel}{i}/"
            notes = ch.get("notes") or ""
            # Notlar çoğu derste bölüm başlığı, özet ve hedeflerle açılır: başlık h1'de, özet ve hedefler
            # notlarda zaten varsa ayrıca yazılmaz (aynı metin sayfada iki kez durmasın).
            notes = re.sub(r"^\s*#{1,6}\s*(?:\d+\.\s*)?" + re.escape(ch["title"]) + r"\s*\n", "", notes)
            summary = ch.get("summary") or ""
            in_notes = bool(summary) and summary[:60] in notes
            objs = [] if in_notes else (ch.get("objectives") or [])
            nav = []
            if i > 1:
                nav.append(f'<a class="btn ghost" href="../{i - 1}/">Önceki bölüm</a>')
            if i < len(chapters):
                nav.append(f'<a class="btn ghost" href="../{i + 1}/">Sonraki bölüm</a>')
            body = (f'<p class="crumbs"><a href="../../../">Katalog</a> / <a href="../">{html.escape(subject)}</a> / {i}. Bölüm</p>\n'
                    f'<h1>{i}. {html.escape(ch["title"])}</h1>\n'
                    + (f'<p>{html.escape(summary)}</p>\n' if summary and not in_notes else "")
                    + (f'<h2>Öğrenme hedefleri</h2>\n<ul>{"".join(f"<li>{html.escape(o)}</li>" for o in objs)}</ul>\n' if objs else "")
                    + f'<p><a class="btn" href="../../../#/course/{slug}/chapter/{i}">Bölümü etkileşimli sürümde aç</a></p>\n'
                    + (f'<h2>Çalışma notları</h2>\n<div class="notes">\n{md_to_html(notes)}\n</div>\n' if notes.strip() else "")
                    + (f'<p class="btn-row">{" ".join(nav)}</p>' if nav else ""))
            url = site_url + rel if site_url else ""
            desc = _desc(f"{label} {i}. bölüm ders notu ve özeti: "
                         + (_chapter_lead(summary) or _desc(notes, 400) or ch["title"]))
            ld = {"@context": "https://schema.org", "@graph": [
                {"@type": "LearningResource", "name": f"{i}. {ch['title']}", "description": desc,
                 **({"url": url, "@id": url} if url else {}), "inLanguage": "tr", "isAccessibleForFree": True,
                 "learningResourceType": "Ders notu", "educationalLevel": "Ön lisans",
                 **({"teaches": ch["objectives"]} if ch.get("objectives") else {}),
                 "about": about, "publisher": publisher,
                 **({"isPartOf": {"@id": curl}} if curl else {})},
                {"@type": "BreadcrumbList", "itemListElement": crumbs + [
                    {"@type": "ListItem", "position": 3, "name": f"{i}. {ch['title']}", **({"item": url} if url else {})}]}]}
            (cdir / str(i) / "index.html").write_text(_static_page(
                title=f"{subject} {i}. bölüm: {ch['title']} | ders notu", desc=desc,
                canonical=url, depth=3, robots=robots, csp=csp_meta,
                v=v, name=name, body=body, site_url=site_url, jsonld=ld), encoding="utf-8")
            paths.append(rel)
    return paths


# Sürüm damgasına giren, kabuk dışındaki site kökü dosyaları: app.js bunları ?v=<sürüm> ile tembel yükler.
VERSION_EXTRA = ["chat.js"]


def content_version(site, page_template):
    """Sürüm damgası (pu-version, sw.js VERSION, ?v=) içerikten hesaplanır, saatten değil.

    Aynı girdiler aynı damgayı verir: içerik değişmeyen bir yayın service worker'ı güncellemez,
    telefonlar kabuğu yeniden indirmez, açık sekmeler yenilenmez. index.html damgayı kendisi
    taşıdığı için özete {{V}} yerleştirilmemiş şablonu girer; sw.js özetin sonucudur, girmez."""
    h = hashlib.sha256()
    for path, r in shell_manifest(site):
        if path != "index.html":
            h.update(f"{path}\0{r}\n".encode())
    for name in VERSION_EXTRA:
        if (site / name).exists():
            h.update(f"{name}\0{rev(site / name)}\n".encode())
    h.update(page_template.encode("utf-8"))
    return str(int(h.hexdigest()[:10], 16))


def shell_manifest(site):
    files = [site / n for n in SHELL_FILES if (site / n).exists()]
    for d in SHELL_DIRS:
        files += sorted(f for f in (site / d).rglob("*") if f.is_file() and f.suffix != ".txt")
    return [[f.relative_to(site).as_posix(), rev(f)] for f in files]


def pack_extensions(root, site):
    """extensions/<ad>/ tarayıcı eklentilerini site/downloads/<ad>.zip olarak paketler.
    Sabit tarih damgası: içerik değişmedikçe zip baytı da değişmez."""
    src = root / "extensions"
    if not src.is_dir():
        return
    out = site / "downloads"
    for ext in sorted(d for d in src.iterdir() if (d / "manifest.json").is_file()):
        out.mkdir(exist_ok=True)
        with zipfile.ZipFile(out / f"{ext.name}.zip", "w", zipfile.ZIP_DEFLATED) as z:
            for f in sorted(p for p in ext.rglob("*") if p.is_file() and p.name != "AGENTS.md"):
                info = zipfile.ZipInfo(f"{ext.name}/{f.relative_to(ext).as_posix()}", (2020, 1, 1, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o644 << 16
                z.writestr(info, f.read_bytes())


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    proj = Project(sys.argv[1])
    site = proj.root / "site"
    if "--skip-content-check" not in sys.argv[2:]:
        problems, notes = content_check.check_project(proj.root)
        content_check.report(problems, notes)
        if problems:
            sys.exit(f"İçerik şeması: {len(problems)} sorun; site/ yazılmadı "
                     "(düzelt ya da --skip-content-check ile yine de derle)")
    site.mkdir(exist_ok=True)
    order = proj.uni.get("order") or list(proj.courses)
    data = [dash(x) for x in (course_data(proj, s) for s in order if s in proj.courses) if x]
    uni = dash(public_config(proj.uni))
    snaps = forecast_snapshots(proj.root)
    if snaps:  # donmuş tahmin depoda kalmasın: site iki sayfada da gösterir
        uni["forecast"] = dict(uni.get("forecast") or {}, snapshots=dash(snaps))
    gold = golden_exam(proj.root)
    if gold:
        uni["forecast"] = dict(uni.get("forecast") or {}, golden=gold)
    offline = offline_packs(site, data, image_variants(site, data))
    unrev = unreviewable_ids(proj.root, [s for s in order if s in proj.courses])
    (site / "data.js").write_text("window.UNIVERSITY = " + json.dumps(uni, ensure_ascii=False) + ";\n"
                                  + "window.COURSES = " + json.dumps(data, ensure_ascii=False) + ";\n"
                                  + "window.CHAT_SUMMARY = "
                                  + json.dumps(chat_summary(proj.root, order), ensure_ascii=False) + ";\n"
                                  + "window.UNREVIEWABLE = " + json.dumps(unrev, ensure_ascii=False) + ";\n"
                                  + "window.OFFLINE = " + json.dumps(offline, ensure_ascii=False)
                                  + ";\n", encoding="utf-8")
    write_okuma(proj.root, site, order)
    write_cizgi(proj.root, site, order)
    (site / "app.js").write_bytes(app_source().encode("utf-8"))  # site-template/app/NN-*.js birleşir
    shutil.copy2(TEMPLATE_DIR / "boot.js", site / "boot.js")
    shutil.copy2(TEMPLATE_DIR / "yz-worker.js", site / "yz-worker.js")  # #/soru cihaz içi model; kabukta değil
    shutil.copy2(TEMPLATE_DIR / "styles.css", site / "styles.css")
    shutil.copy2(TEMPLATE_DIR / "favicon.svg", site / "favicon.svg")
    for d in SHELL_DIRS:  # fontlar ve ikonlar: dış sunucuya gerek kalmasın
        if (TEMPLATE_DIR / d).exists():
            shutil.copytree(TEMPLATE_DIR / d, site / d, dirs_exist_ok=True)
    for d in VENDOR_DIRS:  # KaTeX: CDN yerine kendi kaynağımız (CSP script-src 'self')
        if (TEMPLATE_DIR / d).exists():
            shutil.copytree(TEMPLATE_DIR / d, site / d, dirs_exist_ok=True)
    # interactive.js proje verisidir: varsa koru, yoksa şablondan boş iskelet kopyala.
    if not (site / "interactive.js").exists() and (TEMPLATE_DIR / "interactive.js").exists():
        shutil.copy2(TEMPLATE_DIR / "interactive.js", site / "interactive.js")
    # coursegraph.js proje verisidir: site export üretir; yoksa boş stub.
    for name, stub in (
        ("coursegraph.js", "window.CG = { items: [], edges: {} };\n"),
        ("graphx.js", "window.CGX = { v: 1, checks: [], q: {}, ch: {}, k: [] };\n"),
        ("past_exams.js", "window.PAST_EXAMS = {};\n"),
        ("unit_quizzes.js", "window.UNIT_QUIZZES = {};\n"),
        ("chat.js", "window.CHAT = {};\n"),
    ):
        if not (site / name).exists():
            (site / name).write_text(stub, encoding="utf-8")
    pack_extensions(proj.root, site)
    issuer = html.escape(uni.get("issuer") or uni["name"])
    if uni.get("issuerUrl"):
        issuer = f'<a href="{html.escape(uni["issuerUrl"])}" target="_blank" rel="noopener">{issuer}</a>'
    n = len(data)
    has_past = (site / "past_exams.js").exists() and (site / "past_exams.js").stat().st_size > 200
    subjects = ", ".join(x.get("subject") or x.get("title") or x["slug"] for x in data)
    desc = ("AÖF İlahiyat ön lisans için " + f"{n} ücretsiz ders" + (f" ({subjects})" if subjects else "")
            + ": çalışma notları, infografikler, ders videoları"
            + (", çıkmış sorular" if has_past else "") + " ve deneme sınavları. Telefona kurulur, internetsiz de çalışır.")
    og_image(site, uni, data)
    site_url = (proj.uni.get("siteUrl") or "").strip()
    if site_url and not site_url.endswith("/"):
        site_url += "/"
    colors = uni.get("colors") or {}
    primary = colors.get("primary", "#1b2a4a")
    paper = colors.get("paper", "#f8f4ea")
    short = uni.get("shortName") or (uni["name"].split()[0] if uni.get("name") else "PU")
    # Arama motorları: varsayılan dizine açık. university.json "noindex": true geri kapatır.
    # "googleSiteVerification": Search Console'un HTML etiketi yöntemindeki content değeri.
    noindex = bool(proj.uni.get("noindex"))
    robots = "noindex" if noindex else "index, follow, max-image-preview:large"
    gsv = (proj.uni.get("googleSiteVerification") or "").strip()
    gsv_tag = f'<meta name="google-site-verification" content="{html.escape(gsv)}">\n' if gsv else ""
    page = (TEMPLATE_DIR / "index.html").read_text(encoding="utf-8")
    csp_meta = "".join(re.findall(r'<meta http-equiv="Content-Security-Policy"[^>]*>\n', page))
    home_ld = json_ld({"@context": "https://schema.org", "@type": "WebSite", "name": uni["name"],
                       "description": desc, "inLanguage": "tr", **({"url": site_url} if site_url else {}),
                       "hasPart": [{"@type": "CollectionPage", "name": f'{x.get("subject") or x["slug"]} ders notları',
                                    **({"url": f'{site_url}{STATIC_DIR}/{x["slug"]}/'} if site_url else {})}
                                   for x in data]})
    static_links = " · ".join(f'<a href="{STATIC_DIR}/{x["slug"]}/">{html.escape(x.get("subject") or x["slug"])}</a>'
                              for x in data)
    for k, val in {"{{NAME}}": html.escape(uni["name"]), "{{TAGLINE}}": html.escape(uni.get("tagline", "")),
                   "{{DESCRIPTION}}": html.escape(desc), "{{ISSUER}}": issuer,
                   "{{PRIMARY}}": primary, "{{SHORT}}": html.escape(short), "{{URL}}": html.escape(site_url),
                   "{{ROBOTS}}": robots, "{{GSV}}": gsv_tag, "{{STATIC_LINKS}}": static_links,
                   "{{JSONLD}}": home_ld}.items():
        page = page.replace(k, val)
    if not site_url:  # adres bilinmiyorsa mutlak adres isteyen etiketleri at (görsel göreli kalır)
        page = re.sub(r'<link rel="canonical" href="">\n|<meta property="og:url" content="">\n', "", page)
    # PWA: manifest + service worker (aynı {{V}} ile önbellek kırılır). Manifest kabukta olduğu
    # için damgadan önce yazılır.
    manifest = (TEMPLATE_DIR / "manifest.webmanifest").read_text(encoding="utf-8")
    for k, val in {"{{NAME}}": uni["name"], "{{SHORT}}": short, "{{DESCRIPTION}}": desc,
                   "{{PAPER}}": paper, "{{PRIMARY}}": primary}.items():
        manifest = manifest.replace(k, val)
    (site / "manifest.webmanifest").write_text(manifest, encoding="utf-8")
    v = content_version(site, page)
    static_paths = write_static_pages(site, site_url, uni, data, robots, v, csp_meta)
    write_sitemap(site, site_url, noindex, static_paths, content_dates(proj.root, static_paths))
    (site / "index.html").write_text(page.replace("{{V}}", v), encoding="utf-8")
    shell = shell_manifest(site)
    sw = (TEMPLATE_DIR / "sw.js").read_text(encoding="utf-8").replace("{{V}}", v).replace("/*SHELL*/[]", json.dumps(shell))
    (site / "sw.js").write_text(sw, encoding="utf-8")
    print(f"built {site}: {n} course(s):",
          ", ".join(f"{x['slug']}({len(x['chapters'])}ch/{len(x['quiz'])}q/"
                    f"{sum(1 for ch in x['chapters'] if ch['image'])}img)" for x in data) or "none yet")
    skipped = [s for s in proj.courses if s not in {x["slug"] for x in data}]
    if skipped:
        print("not on the site yet (no manifest):", ", ".join(skipped))
