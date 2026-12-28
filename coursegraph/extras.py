"""Grafın ders içeriği dışındaki katmanları.

`indexer.build()` her dersin bölüm, quiz ve çıkmış sınav düğümlerini kurduktan sonra buradaki
adımları çağırır:

- bölüm kavramları (kavram desteleri), çalışma kartları, Soru & Cevap, sesli dersler, görseller
- kitap kontrol notları ve kitapla çelişen içeriğin işaretlenmesi (`flags_*` kenarları)
- çizgi roman şeritleri (`data/<slug>/cizgi.json`), şerit soruları ve şerit → kavram bağları
  (`depicts_concept`, panel numarasıyla): kavramın hangi panelde anlatıldığı
- kavram ↔ soru bağları (`tests_concept`): zayıf kavram haritasının dayanağı
- Osmanlıca okuma parçaları ve sözlük, diğer derslerin kavramlarına bağlantı (`ottoman_*`)
- dondurulmuş vize tahmini ve deneme vizesi
- NotebookLM artifact kataloğu (`data/artifacts/catalog.json`)

Eşleme kuralı tektir (`term_tokens` + `contains_term`): terim katlanır (fold), kesme işaretleri
atılır, kelimelere bölünür; metinde aynı kelime dizisi geçerse eşleşir. Son kelime en az dört
harfse metindeki kelimenin başı olarak da eşleşir (ek almış hâli: "mezhep" → "mezhepler").
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from .indexer import ROOT, GraphBuilder, fold, load_json

APOS = re.compile(r"[’'‘ʿʾ`´]")
PAREN = re.compile(r"\s*\([^)]*\)")

# Kitapla çelişme dereceleri: durum → işaret. "eksik" ve "dogru" içerikte hata göstermez.
FLAG_STATES = {"duzeltme": "conflict", "kitapta_yok": "unverified"}

# Bir kavram dersin sorularının bu payından fazlasında geçiyorsa (ör. "Dil", "Mezhep") soru bağı
# bilgi taşımaz; bağ kurulmaz.
GENERIC_SHARE = 0.12
GENERIC_MIN = 8

# Bir kontrol maddesinin terimi en fazla bu kadar soruyu işaretleyebilir.
FLAG_MAX_HITS = 3

# Kendi başına anlamı zayıf kelimeler: soru-cevap metninden terim çıkarırken atlanır.
_STOP = set(
    """
    ve ile icin gibi olan olarak hangi nedir nasil neden bir bu su o da de ki mi mu mı mü ne
    ders derse derste dersin gore kaynak kaynaklarda temel onemli sekilde arasindaki ayrica
    aciklanmaktadir aciklanir aciklayiniz anlami anlamina gelmektedir midir mudur kimdir
    kitap kitapta kitaba kitabin altyazi altyazida kartta karti sayfa sayfada degil olarak
    sonra once arasinda turkcenin turkce donemde birinci ikinci ucuncu konular bulunmayan
    yerine ancak sadece yalnizca ayrica fakat kendi diger butun tamamini sinavda
    """.split()
)


def norm_tokens(text: str) -> list[str]:
    return [t for t in re.split(r"[^a-z0-9]+", fold(APOS.sub("", str(text or "")))) if t]


def term_tokens(term: str) -> list[str]:
    """Kart/kavram başlığından eşleme anahtarı. Parantez içi açıklama atılır."""
    base = PAREN.sub("", str(term or "")).split(":")[0]
    return norm_tokens(base)


def contains_term(text_tokens: list[str], tt: list[str]) -> bool:
    if not tt:
        return False
    if len(tt) == 1 and len(tt[0]) < 4:
        return False
    n = len(tt)
    last = tt[-1]
    for i in range(len(text_tokens) - n + 1):
        if text_tokens[i : i + n - 1] != tt[:-1]:
            continue
        w = text_tokens[i + n - 1]
        if w == last or (len(last) >= 4 and w.startswith(last)):
            return True
    return False


def _read(path: Path, default=None):
    if not path.exists():
        return default
    try:
        return load_json(path)
    except (OSError, ValueError):
        return default


def _chapters_of_unit(slug: str, unit) -> list[int]:
    from .past_exams import COURSE_UNIT_CONFIGS, unit_to_chapters

    if not unit or slug not in COURSE_UNIT_CONFIGS:
        return []
    return list(unit_to_chapters(slug).get(int(unit), []))


# ---------------------------------------------------------------------------------------------
# bölüm içerikleri


def add_chapter_concepts(g: GraphBuilder, slug: str, cid: str, panel: dict) -> None:
    """INTERACTIVE[slug].chapters[n].concepts → kavram düğümü + `defines_concept` (bölüm → kavram)."""
    for key, chd in (panel.get("chapters") or {}).items():
        try:
            n = int(key)
        except ValueError:
            continue
        chid = f"chapter:{slug}:{n:02d}"
        if chid not in g.nodes:
            continue
        for con in chd.get("concepts") or []:
            term = (con or {}).get("term", "")
            if not term:
                continue
            kid = f"concept:{slug}:{fold(term)[:40]}"
            prev = g.nodes.get(kid, {})
            chs = sorted(set(prev.get("chapters") or []) | {n})
            g.node(
                kid,
                "concept",
                term,
                course=slug,
                definition=prev.get("definition") or con.get("def", ""),
                chapters=chs,
                chapter=chs[0],
                text=f"{term} {con.get('def', '')}",
            )
            g.edge(cid, kid, "defines_concept")
            g.edge(chid, kid, "defines_concept")


def add_cards_and_qa(g: GraphBuilder, slug: str) -> None:
    """flashcards.json (çalışma kartları) ve chat.json (Soru & Cevap) düğümleri."""
    d = ROOT / "data" / slug
    for i, card in enumerate((_read(d / "flashcards.json", {}) or {}).get("cards") or [], 1):
        n = int(card.get("chapter") or 0)
        nid = f"card:{slug}:{n:02d}:{i:03d}"
        g.node(nid, "flashcard", card.get("front", ""), course=slug, chapter=n,
               answer=card.get("back", ""), text=f"{card.get('front', '')} {card.get('back', '')}")
        if f"chapter:{slug}:{n:02d}" in g.nodes:
            g.edge(f"chapter:{slug}:{n:02d}", nid, "has_card")
    for i, it in enumerate((_read(d / "chat.json", {}) or {}).get("items") or [], 1):
        n = int(it.get("chapter") or 0)
        nid = f"qa:{slug}:{i:03d}"
        g.node(nid, "qa_item", (it.get("q") or "")[:80], course=slug, chapter=n,
               question=it.get("q", ""), answer=(it.get("a") or "")[:600], text=it.get("q", ""))
        if f"chapter:{slug}:{n:02d}" in g.nodes:
            g.edge(f"chapter:{slug}:{n:02d}", nid, "has_qa")


IMG_RE = re.compile(r"^(chapter|nlm-infographic|aof-infographic|kitap-unite)-(\d+)(?:-p(\d+))?\.(?:jpg|jpeg|png)$")
IMG_KIND = {"chapter": "notebooklm", "nlm-infographic": "notebooklm", "aof-infographic": "aof", "kitap-unite": "kitap"}


def add_media(g: GraphBuilder, slug: str) -> None:
    """Sesli dersler (audio.json) ve görseller (site/assets/<slug>/) düğümleri.

    Görselin türü kaynağını söyler: `notebooklm` bölümün (çoğu altyazı) kaynaklarından üretildi,
    `aof` AÖF'nin kendi infografiği, `kitap` ders kitabının ünite özetinden hazırlandı.
    """
    for a in (_read(ROOT / "data" / slug / "audio.json", {}) or {}).get("chapters") or []:
        n = int(a.get("chapter") or 0)
        nid = f"audio:{slug}:{n:02d}"
        g.node(nid, "audio", f"Sesli ders · {n}. bölüm", course=slug, chapter=n,
               file=a.get("file", ""), duration=a.get("duration"), source="notebooklm")
        if f"chapter:{slug}:{n:02d}" in g.nodes:
            g.edge(f"chapter:{slug}:{n:02d}", nid, "has_audio")
    assets = ROOT / "site" / "assets" / slug
    if not assets.is_dir():
        return
    u2c = None
    for f in sorted(assets.iterdir()):
        m = IMG_RE.match(f.name)
        if not m:
            continue
        kind_key, num, page = m.group(1), int(m.group(2)), m.group(3)
        kind = IMG_KIND[kind_key]
        nid = f"image:{slug}:{kind_key}-{num}" + (f"-p{page}" if page else "")
        if kind_key == "kitap-unite":
            if u2c is None:
                from .past_exams import COURSE_UNIT_CONFIGS, unit_to_chapters

                u2c = unit_to_chapters(slug) if slug in COURSE_UNIT_CONFIGS else {}
            chs, unit = list(u2c.get(num, [])), num
        else:
            chs, unit = [num], None
        g.node(nid, "infographic", f"{ {'notebooklm': 'NotebookLM görseli', 'aof': 'AÖF infografiği', 'kitap': 'Kitap ünite özeti'}[kind]} · {num}",
               course=slug, chapter=chs[0] if chs else None, chapters=chs, unit=unit, kind=kind,
               file=f"assets/{slug}/{f.name}")
        for n in chs:
            if f"chapter:{slug}:{n:02d}" in g.nodes:
                g.edge(f"chapter:{slug}:{n:02d}", nid, "has_infographic")


# ---------------------------------------------------------------------------------------------
# çizgi roman


# Bir kavram bir ünitenin bu kadar panelinden fazlasında geçiyorsa (ör. "Şîa" Şîa ünitesinde)
# panel bağı bilgi taşımaz: yalnız kancasında geçtiği panellere, o da yoksa ilk panele bağlanır.
COMIC_PANEL_MAX = 3


def _panel_text(p: dict) -> str:
    return " ".join([p.get("kanca", "")] + [b.get("metin", "") for b in p.get("balon") or []])


def add_comics(g: GraphBuilder, slug: str) -> None:
    """cizgi.json → şerit düğümü (`comic_strip`) ve şerit sorusu (`comic_question`).

    `unite` AÖF kitap ünitesidir (grafın `unit` düğümü, çıkmış soruların `unit` alanı): ünite →
    şerit `has_comic_strip`, şerit → ünitenin bölümleri `in_chapter`. Şerit soruları
    `add_concept_questions` ile kavramlara bağlansın diye ondan önce çağrılır.
    """
    d = _read(ROOT / "data" / slug / "cizgi.json")
    if not d:
        return
    for u in d.get("uniteler") or []:
        unit = int(u.get("unite") or 0)
        chs = _chapters_of_unit(slug, unit)
        uid = f"unit:{slug}:{unit}"
        for st in u.get("seritler") or []:
            sid = int(st.get("id") or 0)
            nid = f"comic:{slug}:{unit}:{sid}"
            panels = st.get("paneller") or []
            texts = [_panel_text(p) for p in panels]
            g.node(nid, "comic_strip", st.get("baslik", ""), course=slug, unit=unit, strip=sid,
                   chapters=chs, chapter=chs[0] if chs else None, pages=st.get("sayfalar", ""),
                   unit_title=u.get("baslik", ""), kancalar=[p.get("kanca", "") for p in panels],
                   gorsel=panels[0].get("gorsel", "") if panels else "", text=" ".join([st.get("baslik", "")] + texts))
            if uid in g.nodes:
                g.edge(uid, nid, "has_comic_strip")
            for n_ in chs:
                if f"chapter:{slug}:{n_:02d}" in g.nodes:
                    g.edge(nid, f"chapter:{slug}:{n_:02d}", "in_chapter")
            for qi, cq in enumerate(st.get("sorular") or []):
                opts = cq.get("secenekler") or []
                ans = opts[cq["cevap"]] if isinstance(cq.get("cevap"), int) and cq["cevap"] < len(opts) else ""
                qid = f"czq:{slug}:{unit}:{sid}:{qi}"
                g.node(qid, "comic_question", cq.get("soru", "")[:80], course=slug, unit=unit, strip=sid, num=qi,
                       question=cq.get("soru", ""), answer=ans, page=cq.get("sayfa", ""), cikmis=cq.get("cikmis", ""))
                g.edge(nid, qid, "has_question")


def add_comic_concepts(g: GraphBuilder, slug: str) -> None:
    """Şerit → kavram (`depicts_concept`, `panels` = 1 tabanlı panel sıraları).

    Yalnız ünitenin bölümlerinde tanımlı, genel olmayan (`generic`) kavrama, terim panelin kanca ya
    da balon metninde aynen geçiyorsa kurulur. `generic` işareti `add_concept_questions`'tan gelir,
    bu yüzden ondan sonra çağrılır. Şeritte `kavramlar` listesi varsa başlıklarıyla eşleşen kavramlar
    da eklenir (metin eşleşmesi kaçtığında açık bağ).
    """
    d = _read(ROOT / "data" / slug / "cizgi.json")
    if not d:
        return
    concept_rows = [(nid, n, set(n.get("chapters") or []), term_tokens(n.get("title", ""))) for nid, n in g.nodes.items()
                    if n.get("type") == "concept" and n.get("course") == slug and not n.get("generic")]
    for u in d.get("uniteler") or []:
        unit = int(u.get("unite") or 0)
        chs = set(_chapters_of_unit(slug, unit))
        for st in u.get("seritler") or []:
            nid = f"comic:{slug}:{unit}:{int(st.get('id') or 0)}"
            panels = st.get("paneller") or []
            toks = [norm_tokens(_panel_text(p)) for p in panels]
            hooks = [norm_tokens(p.get("kanca", "")) for p in panels]
            explicit = [norm_tokens(x) for x in (st.get("kavramlar") or []) if norm_tokens(x)]
            for kid, n, kchs, kt in concept_rows:
                if chs and kchs and not (chs & kchs):
                    continue
                hit = [i + 1 for i, t in enumerate(toks) if contains_term(t, kt)]
                if not hit and explicit:
                    ctitle = norm_tokens(n.get("title", ""))
                    if ctitle in explicit:
                        hit = [1]
                if not hit:
                    continue
                if len(hit) > COMIC_PANEL_MAX:
                    hook_hit = [i for i in hit if contains_term(hooks[i - 1], kt)]
                    hit = hook_hit[:COMIC_PANEL_MAX] or hit[:1]
                g.edge(nid, kid, "depicts_concept", panels=hit)


# ---------------------------------------------------------------------------------------------
# kitap kontrol notları


def _check_terms(m: dict, df: dict[str, int] | None = None) -> list[list[str]]:
    """Bir kontrol maddesinin eşleme terimleri: ilgili kart başlıkları; kartı olmayan maddede
    Soru & Cevap sorusuyla düzeltme metninin ortak, ayırt edici kelimeleri."""
    terms = [term_tokens(r.get("metin", "")) for r in m.get("ilgili") or [] if r.get("tur") == "kart"]
    terms = [t for t in terms if t and len(t) <= 4]
    if terms:
        return terms
    body = set(norm_tokens(m.get("metin", "")))
    out = []
    for r in m.get("ilgili") or []:
        if r.get("tur") != "soru":
            continue
        for t in norm_tokens(r.get("metin", "")):
            # Soru metninden gelen tek kelime ancak dersin sorularında nadirse (en çok iki soruda) terimdir.
            if len(t) >= 5 and t in body and t not in _STOP and [t] not in out and (df is None or df.get(t, 0) <= 2):
                out.append([t])
    return out


def add_book_checks(g: GraphBuilder, slug: str) -> None:
    """data/<slug>/book_checks.json → `book_check` düğümleri ve işaretler.

    - bölüm → madde: `has_book_check`
    - madde → kart / Soru & Cevap (maddenin kendi `ilgili` listesi): `checks_card`, `checks_qa`
    - çelişen (`duzeltme`) ve kitapta olmayan (`kitapta_yok`) maddeler için ayrıca:
      `flags_question` (aynı bölümün terimi geçen final, ünite quiz'i ve deneme soruları),
      `flags_concept` (kavram destesi kartı), `flags_audio` ve `flags_infographic` (bölümün
      NotebookLM ile üretilen sesi ve görseli). Çıkmış AÖF soruları işaretlenmez: onlar kaynaktır.
    """
    bc = _read(ROOT / "data" / slug / "book_checks.json")
    if not bc:
        return
    cards = {fold(n.get("title", "")).strip(): nid for nid, n in g.nodes.items()
             if n.get("type") == "flashcard" and n.get("course") == slug}
    qas = {fold(n.get("question", "")).strip(): nid for nid, n in g.nodes.items()
           if n.get("type") == "qa_item" and n.get("course") == slug}
    questions = []
    for nid, n in g.nodes.items():
        if n.get("course") != slug or n.get("type") not in ("quiz_question", "unit_quiz_question", "exam_question"):
            continue
        if n["type"] == "unit_quiz_question":
            chs = _chapters_of_unit(slug, n.get("unit"))
        else:
            chs = None  # final ve deneme soruları bölüme bağlı değil: tüm bölümler
        toks = norm_tokens(f"{n.get('question', '')} {n.get('answer', '')}")
        questions.append((nid, chs, toks))
    df: dict[str, int] = {}
    for _, _, toks in questions:
        for t in set(toks):
            df[t] = df.get(t, 0) + 1
    concepts = [(nid, n.get("chapters") or [], term_tokens(n.get("title", ""))) for nid, n in g.nodes.items()
                if n.get("type") == "concept" and n.get("course") == slug]
    media = [(nid, n) for nid, n in g.nodes.items() if n.get("course") == slug and (
        n.get("type") == "audio" or (n.get("type") == "infographic" and n.get("kind") == "notebooklm"))]

    for key, entry in sorted((bc.get("chapters") or {}).items(), key=lambda kv: int(kv[0])):
        ch = int(key)
        chid = f"chapter:{slug}:{ch:02d}"
        for j, m in enumerate(entry.get("maddeler") or [], 1):
            nid = f"bookcheck:{slug}:{ch:02d}:{j:02d}"
            state = m.get("durum", "")
            flag = FLAG_STATES.get(state)
            g.node(nid, "book_check", (m.get("metin") or "")[:80], course=slug, chapter=ch,
                   state=state, flag=flag, page=m.get("sayfa", ""), units=entry.get("uniteler") or [],
                   claim=m.get("metin", ""), text=m.get("metin", ""))
            if chid in g.nodes:
                g.edge(chid, nid, "has_book_check")
            for r in m.get("ilgili") or []:
                k = fold(r.get("metin", "")).strip()
                hit = (cards if r.get("tur") == "kart" else qas).get(k)
                if hit:
                    g.edge(nid, hit, "checks_card" if r.get("tur") == "kart" else "checks_qa")
            if not flag:
                continue
            # Terim, bölümün sorularından FLAG_MAX_HITS'ten fazlasında geçiyorsa (ör. "Millî", "imamet")
            # hangi sorunun etkilendiğini ayırt etmez; o terimle işaret konmaz.
            # İkinci kanıt: soru, terimin dışında düzeltme metninin ayırt edici bir kelimesini de
            # içermeli. "imamet" geçen her soru Kureyş şartı düzeltmesiyle ilgili değildir.
            cand = [(qid, toks) for qid, chs, toks in questions if chs is None or ch in chs]
            claim = {t for t in norm_tokens(m.get("metin", "")) if len(t) >= 5 and t not in _STOP}
            for tt in _check_terms(m, df):
                rest = claim - set(tt)
                hits = [qid for qid, toks in cand if contains_term(toks, tt) and rest & set(toks)]
                if len(hits) > FLAG_MAX_HITS:
                    continue
                for qid in hits:
                    g.edge(nid, qid, "flags_question", flag=flag, term=" ".join(tt))
            terms = _check_terms(m, df)
            for kid, chs, kt in concepts:
                if ch in chs and any(kt == tt or contains_term(kt, tt) for tt in terms):
                    g.edge(nid, kid, "flags_concept", flag=flag)
            for mid, mn in media:
                if mn.get("chapter") == ch or ch in (mn.get("chapters") or []):
                    g.edge(nid, mid, "flags_audio" if mn["type"] == "audio" else "flags_infographic", flag=flag)


# ---------------------------------------------------------------------------------------------
# kavram ↔ soru


def add_concept_questions(g: GraphBuilder, slug: str) -> None:
    """Soru (gövde + doğru cevap) kavramın terimini içeriyorsa `tests_concept` (soru → kavram).

    Ünitesi bilinen soru yalnızca o ünitenin bölümlerinde tanımlı kavrama bağlanır; dersin
    sorularının çoğunda geçen genel terimler (GENERIC_SHARE) bağ almaz.
    """
    concepts = [(nid, set(n.get("chapters") or []), term_tokens(n.get("title", ""))) for nid, n in g.nodes.items()
                if n.get("type") == "concept" and n.get("course") == slug]
    qs = []
    for nid, n in g.nodes.items():
        t = n.get("type")
        if n.get("course") != slug or t not in ("quiz_question", "unit_quiz_question", "exam_question", "past_question", "comic_question"):
            continue
        chs = set(_chapters_of_unit(slug, n.get("unit"))) if t in ("unit_quiz_question", "past_question", "comic_question") else set()
        body = n.get("question", "")
        if t == "past_question":
            body += " " + " ".join(o.get("text", "") for o in n.get("options") or [] if o.get("isCorrect") or o.get("key") == n.get("correct"))
        else:
            body += " " + (n.get("answer") or "")
        qs.append((nid, chs, norm_tokens(body)))
    if not qs:
        return
    limit = max(GENERIC_MIN, int(len(qs) * GENERIC_SHARE))
    for kid, kchs, kt in concepts:
        hits = [qid for qid, chs, toks in qs if (not chs or not kchs or chs & kchs) and contains_term(toks, kt)]
        if len(hits) > limit:
            g.nodes[kid]["generic"] = True
            continue
        for qid in hits:
            g.edge(qid, kid, "tests_concept")


# ---------------------------------------------------------------------------------------------
# Osmanlıca


OSM = "osmanlica-1"


def add_ottoman(g: GraphBuilder) -> None:
    """okuma.json (okuma parçaları) ve sozluk.json (sözlük) düğümleri; diğer derslerin
    kavramlarına `ottoman_text` (kavram → parça) ve `ottoman_word` (kavram → kelime) bağları."""
    d = ROOT / "data" / OSM
    cid = f"course:{OSM}"
    if cid not in g.nodes:
        return
    readings = []
    for text in (_read(d / "okuma.json", {}) or {}).get("metinler") or []:
        rid = f"reading:{OSM}:{text.get('id')}"
        g.node(rid, "reading", text.get("baslik", ""), course=OSM, book_unit=text.get("unite"),
               author=text.get("yazar", ""), pages=text.get("sayfalar", ""), description=text.get("aciklama", ""),
               text=f"{text.get('baslik', '')} {text.get('yazar', '')} {text.get('aciklama', '')}")
        g.edge(cid, rid, "has_reading")
        for k, p in enumerate(text.get("parcalar") or []):
            if p.get("baslik") or not p.get("latin"):
                continue
            readings.append((rid, k, p, norm_tokens(p.get("latin", ""))))
    words = []
    for key, w in (_read(d / "sozluk.json", {}) or {}).items():
        wid = f"word:{OSM}:{key}"
        g.node(wid, "ottoman_word", w.get("tr", key), course=OSM, ota=key, example=w.get("ornek", ""),
               reading=w.get("okunus", ""), meaning=w.get("anlam", ""), text=w.get("tr", ""))
        g.edge(cid, wid, "has_word")
        for part in re.split(r"[,;/]", w.get("tr", "")):
            tt = norm_tokens(part)
            if tt:
                words.append((wid, tt))
    for kid, n in list(g.nodes.items()):
        if n.get("type") != "concept" or n.get("course") == OSM:
            continue
        kt = term_tokens(n.get("title", ""))
        if not kt or n.get("generic") or (len(kt) == 1 and len(kt[0]) < 4):
            continue
        hits = 0
        for rid, k, p, toks in readings:
            if contains_term(toks, kt):
                g.edge(kid, rid, "ottoman_text", part=k, page=p.get("s", ""))
                hits += 1
                if hits >= 3:
                    break
        for wid, tt in words:
            if tt == kt:
                g.edge(kid, wid, "ottoman_word")


# ---------------------------------------------------------------------------------------------
# tahmin, deneme vizesi, artifact kataloğu


def add_forecasts(g: GraphBuilder) -> None:
    """data/forecasts/<exam>.json (dondurulmuş #/sikcikan tahmini) → `forecast` düğümü, ünite
    payları `forecasts_unit` kenarında; `<exam>-sonuc.json` varsa karne değerleri düğüme eklenir.
    Aynı sınavın deneme sürümü (`mock_exam`) varsayılan kapsamın ünitelerini `covers_unit` ile tutar."""
    fdir = ROOT / "data" / "forecasts"
    if not fdir.is_dir():
        return
    courses = _read(ROOT / "courses.json", {}) or {}
    for path in sorted(fdir.glob("*.json")):
        if path.stem.endswith("-sonuc") or path.stem == "backtest":
            continue
        fc = _read(path, {}) or {}
        exam = fc.get("exam") or {}
        if not exam.get("id"):
            continue
        fid = f"forecast:{exam['id']}"
        result = _read(fdir / f"{path.stem}-sonuc.json")
        g.node(fid, "forecast", f"Tahmin · {exam.get('name', exam['id'])}", exam_id=exam["id"], date=exam.get("date", ""),
               scope=exam.get("scope", ""), created=fc.get("createdAt", ""), frozen=True,
               scored=bool(result), text=f"vize tahmini sık çıkan {exam.get('name', '')}")
        mid = f"mock:{exam['id']}"
        g.node(mid, "mock_exam", f"Deneme · {exam.get('name', exam['id'])}", exam_id=exam["id"], scope=exam.get("scope", ""),
               href="#/deneme", text="deneme vizesi deneme sınavı")
        g.edge(mid, fid, "based_on_forecast")
        for slug, row in (fc.get("courses") or {}).items():
            if f"course:{slug}" not in g.nodes:
                continue
            g.edge(f"course:{slug}", fid, "has_forecast")
            g.edge(f"course:{slug}", mid, "has_mock_exam")
            for u in row.get("units") or []:
                uid = f"unit:{slug}:{u.get('unit')}"
                if uid in g.nodes:
                    g.edge(fid, uid, "forecasts_unit", share=u.get("share"), scope_share=u.get("scopeShare"), in_scope=u.get("inScope"))
            chs = (courses.get(slug) or {}).get("vize_chapters") if exam.get("scope") == "vize" else None
            scope = chs or row.get("scope") or []
            for n in scope:
                chid = f"chapter:{slug}:{int(n):02d}"
                if chid in g.nodes:
                    g.edge(mid, chid, "covers_chapter", chapter=int(n))


CATALOG = ROOT / "data" / "artifacts" / "catalog.json"
LOCAL_CATALOG = ROOT / "artifacts" / "catalog.json"


def load_catalog() -> list[dict]:
    """Repodaki katalog (tek kaynak) + yerel `artifacts/catalog.json` (varsa yeni kayıtlar)."""
    seen: dict[tuple, dict] = {}
    for path in (CATALOG, LOCAL_CATALOG):
        for art in _read(path, []) or []:
            if art.get("course") and art.get("filename"):
                seen[(art["course"], art["filename"])] = art
    return sorted(seen.values(), key=lambda a: (a["course"], a.get("category", ""), a["filename"]))


def write_catalog(arts: list[dict]) -> Path:
    CATALOG.parent.mkdir(parents=True, exist_ok=True)
    CATALOG.write_text(json.dumps(arts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return CATALOG
