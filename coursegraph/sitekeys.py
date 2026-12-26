"""Sitenin (app.js) soru ve kart kimliklerinin Python karşılığı.

app.js her puanlı soruya kalıcı bir kimlik verir ve cevap geçmişini (study.cards) o kimlikle
saklar. Graf, sitede gösterilecek işaretleri (kitapla çelişen soru, kavram-soru bağı) aynı
kimliklerle yazar; bu yüzden hesap app.js'teki `hashStr` ile birebir aynı olmalıdır.
"""
from __future__ import annotations


def hash_str(s: str) -> str:
    """app.js hashStr(): UTF-16 kod birimleri üzerinde FNV-1a 32 bit, 36 tabanında."""
    h = 0x811C9DC5
    data = str(s).encode("utf-16-le")
    for i in range(0, len(data), 2):
        h ^= data[i] | (data[i + 1] << 8)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return _base36(h)


def _base36(n: int) -> str:
    if n == 0:
        return "0"
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = []
    while n:
        n, r = divmod(n, 36)
        out.append(digits[r])
    return "".join(reversed(out))


def final_qid(slug: str, question: str) -> str:
    """Final (oyun) sorusu: `f:<slug>:<hash(soru)>`."""
    return f"f:{slug}:{hash_str(question or '')}"


def unit_quiz_qid(slug: str, unit: int, question: str) -> str:
    """Ünite quiz'i sorusu: `u:<slug>:<ünite>:<hash(soru)>`."""
    return f"u:{slug}:{unit}:{hash_str(question or '')}"


def past_qid(slug: str, exam_id: str, num: int) -> str:
    """Çıkmış vize sorusu: `p:<slug>:<exam_id>:<soru no>`."""
    return f"p:{slug}:{exam_id}:{num}"


def comic_qid(slug: str, unit: int, strip: int, num: int) -> str:
    """Çizgi roman şerit sorusu: `z:<slug>:<ünite>:<şerit>:<soru sırası, 0 tabanlı>`."""
    return f"z:{slug}:{unit}:{strip}:{num}"


def concept_card_id(slug: str, chapter: int, term: str) -> str:
    """Kavram destesi kartı (study.kcards): `<slug>:<bölüm>:<hash(terim)>`."""
    return f"{slug}:{chapter}:{hash_str(str(term).strip())}"
