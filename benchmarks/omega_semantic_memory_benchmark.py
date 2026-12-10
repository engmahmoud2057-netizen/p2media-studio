#!/usr/bin/env python3
"""
P2Media OMEGA Phase 2 — Real 56-Case Arabic & Egyptian Arabic Semantic Memory Benchmark

Compares 4 retrievers head-to-head on 56 representative Arabic / Egyptian Arabic cases:
  1. Existing Retrieval      (Exact port of _creator-core.js tokenizeArabicBm25 + BM25)
  2. Word TF-IDF             (Arabic-normalized word TF-IDF + cosine similarity)
  3. Character N-gram TF-IDF (Arabic-normalized char 3..5-gram TF-IDF + cosine similarity — pure JS Cloudflare Workers compatible!)
  4. FastEmbed Multilingual  (qdrant/fastembed `intfloat/multilingual-e5-small` ONNX)

Categories covered (56 cases total >= 50 required):
  - Paraphrases (Egyptian colloquial <-> MSA, morphological variants)      : 16 cases
  - Semantic duplicates (near-identical lessons worded differently)      : 12 cases
  - Unrelated concepts (negative controls — must NOT match above thresh) : 10 cases
  - Historical experience (QA failures, viral hooks, seasons, Sharia)    : 10 cases
  - Cross-channel isolation (zozo_crew vs tamanina_space vs p2tech_yt)   :  8 cases

Measures: Precision@1, Recall@3, Unrelated False-Positive Rate, Cross-Channel Leakage %,
Latency (ms/query), CPU time (ms), Peak RAM (MB), Index Storage (bytes), and Cloudflare Workers Compatibility.
"""
from __future__ import annotations

import json
import math
import os
import pathlib
import re
import resource
import sys
import time
from collections import Counter
from typing import Any

# -----------------------------
# Arabic Text Normalization
# -----------------------------
_DIACRITICS_RE = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]")
_NON_WORD_RE = re.compile(r"[^\u0621-\u064Aa-zA-Z0-9\s]")
_PREFIX_RE = re.compile(r"^(?:وال|بال|كال|فال|لل|ال)")


def norm_ar_existing(text: str) -> list[str]:
    """Exact port of existing tokenizeArabicBm25 in functions/_creator-core.js."""
    s = _DIACRITICS_RE.sub("", str(text or ""))
    s = re.sub(r"[أإآ]", "ا", s).replace("ى", "ي").replace("ة", "ه")
    s = _NON_WORD_RE.sub(" ", s).lower()
    return [t for t in s.split() if len(t) >= 2]


def norm_ar_stem(text: str) -> str:
    s = _DIACRITICS_RE.sub("", str(text or ""))
    s = re.sub(r"[أإآ]", "ا", s).replace("ى", "ي").replace("ة", "ه")
    s = _NON_WORD_RE.sub(" ", s).lower()
    tokens = []
    for tok in s.split():
        if len(tok) >= 4:
            tok = _PREFIX_RE.sub("", tok)
        if len(tok) >= 2:
            tokens.append(tok)
    return " ".join(tokens)


# -----------------------------
# Knowledge Corpus (Multi-Channel Realistic P2Media Institutional Memory)
# -----------------------------
CORPUS: list[dict[str, Any]] = [
    # --- zozo_crew ---
    {"id": "Z01", "channel": "zozo_crew", "text": "سمبو القط الأسود طلع برتقالي في توليد فلوكس؛ لازم نكتب فراء أسود فاحم بدون أي لون برتقالي مع الصورة المرجعية."},
    {"id": "Z02", "channel": "zozo_crew", "text": "تحريك الشفايف ثنائي الأبعاد بيشوّه وجه القطط في مشاهد الشورت السينمائية؛ لازم نقفل use_lip_sync في مشاهد وان السريعة."},
    {"id": "Z03", "channel": "zozo_crew", "text": "حلقة التكييف في شهر ديسمبر في الشتاء غلط مناخي؛ لازم نراعي طقس القاهرة البارد وملابس الشتاء والبطاطين."},
    {"id": "Z04", "channel": "zozo_crew", "text": "منع اللهجة الخليجية والفصحى الجامدة في قناة عائلة زوزو؛ الالتزام بالعامية المصرية القاهرية الكوميدية 100%."},
    {"id": "Z05", "channel": "zozo_crew", "text": "زوزو وبندق في كاميرا مراقبة الساعة تلاتة الفجر قدام التلاجة جابت أعلى نسبة إكمال ومشاركات بين الجمهور المصري."},
    {"id": "Z06", "channel": "zozo_crew", "text": "غلط المتكلم لما شخصية تنادي على اسمها في حوارها؛ فحص تلقائي على السكريبت قبل الرندر يمنع نداء الشخصية لنفسها."},
    {"id": "Z07", "channel": "zozo_crew", "text": "ممنوع محتوى موجه للأطفال Made for Kids عشان حماية عوائد إعلانات الكبار والتعليقات في قناة زوزو."},
    {"id": "Z08", "channel": "zozo_crew", "text": "البودكاست الطويل يتقص تلقائياً إلى 3 شورتات سريعة في استوديو البودكاست المقفول مع تفعيل حركة الشفايف."},
    {"id": "Z09", "channel": "zozo_crew", "text": "سقف استهلاك كريديت كلاودفلير المجاني 9000 نيورون يومياً مع إبقاء ألف احتياطي ومنع استخدام الصورة المرجعية الثابتة كمشهد نهائي."},
    {"id": "Z10", "channel": "zozo_crew", "text": "إنقاذ نسبة النقر CTR للعناوين الضعيفة بعد 24 ساعة من النشر بدون قطع الكلمة العربية في المنتصف."},
    # --- tamanina_space ---
    {"id": "T01", "channel": "tamanina_space", "text": "الآية القرآنية تُجلب حصراً بالرسم العثماني وتلاوة قارئ بشري معتمد مثل الحصري والعفاسي والمنشاوي؛ ممنوع TTS للقرآن نهائياً."},
    {"id": "T02", "channel": "tamanina_space", "text": "قناة مساحة طمأنينة تعمل بصفر موسيقى وصفر رسوم ذوات أرواح مع التزام كامل بالضوابط الشرعية ومنع الشبهات والفتاوى الخلافية."},
    {"id": "T03", "channel": "tamanina_space", "text": "فيديو النسيج الكوني حقق احتفاظ 77% وجاب 12 مشترك جديد؛ الفضول الإيماني العميق مع تأمل الكون يجذب اشتراكات عالية."},
    {"id": "T04", "channel": "tamanina_space", "text": "فيديو السرحان في الصلاة حقق أكثر من ألفي مشاهدة؛ معالجة هموم الصلاة والخشوع اليومية تلمس الجمهور المصري."},
    {"id": "T05", "channel": "tamanina_space", "text": "كلمة سورة الرعد كانت مكسورة على لينكس بسبب سكون عثماني وخط غير متوفر؛ الحل استخدام خط أميري وتنظيف التشكيل في شارة السورة."},
    {"id": "T06", "channel": "tamanina_space", "text": "إضافة دعوة هادئة للصلاة على النبي ﷺ في التعليقات والاشتراك في القناة في نهاية الشورت ترفع التفاعل العضوي."},
    {"id": "T07", "channel": "tamanina_space", "text": "ممنوع سرقة مقاطع تيك توك أو إنستجرام؛ يُسمح فقط بالستوك المرخص أو مقاطع أرشيف الإنترنت المشاع الإبداعي المدمجة تحويلياً."},
    {"id": "T08", "channel": "tamanina_space", "text": "مواعيد النشر على يوتيوب حرة على مدار 24 ساعة مثل الفجر 5:30 أو الظهر 13:00 عبر جدولة publishAt وترحيل الساعة الفائتة لليوم التالي."},
    {"id": "T09", "channel": "tamanina_space", "text": "التوكل على الله في الرزق وتهدئة قلق القلب من بكرة مع آية سورة الطلاق وسورة الرعد يحقق مشاركات عالية على واتساب."},
    {"id": "T10", "channel": "tamanina_space", "text": "يارا مصممة الجرافيك تراجع الفريمات والغلاف الفيرال عبر Vision وتُعيد الرندر تلقائياً لو درجة الحداثة والتباين أقل من 85."},
    # --- p2tech_yt ---
    {"id": "P01", "channel": "p2tech_yt", "text": "مقارنات أداء المعالجات والذكاء الاصطناعي المحلي على CPU بدون كارت شاشة تجذب المبرمجين في مصر."},
    {"id": "P02", "channel": "p2tech_yt", "text": "أتمتة السيرفرات على كلاودفلير ووركرز وقاعدة بيانات D1 بتكلفة صفر دولار شهرياً موضوع مطلوب بشدة."},
    {"id": "P03", "channel": "p2tech_yt", "text": "اختبارات أمان واجهات البرمجة وقفل التوثيق 401 وتشفير التوكنات بـ AES-256-GCM ضرورية لأي نظام إنتاجي."},
]

# -----------------------------
# 56 Benchmark Cases across all 5 required categories
# expected_id = None for negative / unrelated or cross-channel isolated cases
# -----------------------------
BENCHMARK_CASES: list[dict[str, Any]] = [
    # === 1. PARAPHRASES (16 cases) ===
    {"cat": "paraphrase", "channel": "zozo_crew", "query": "لون فراء القطة السمرا اتغير لأورنج في الصور", "expected": "Z01"},
    {"cat": "paraphrase", "channel": "zozo_crew", "query": "بوق القطط باظ واتشوه من تحريك الفم 2D في الفيديوهات القصيرة", "expected": "Z02"},
    {"cat": "paraphrase", "channel": "zozo_crew", "query": "مينفعش نعمل حلقة عن حر الصيف والمكيف واحنا في برد ديسمبر", "expected": "Z03"},
    {"cat": "paraphrase", "channel": "zozo_crew", "query": "نتكلم مصري قاهري كوميدي وبلاش سعودي أو لغة عربية فصحى ناشفة", "expected": "Z04"},
    {"cat": "paraphrase", "channel": "zozo_crew", "query": "لقطة تصوير ليلي للقطط وهي بتفتح الثلاجة الفجر حققت مشاهدة كاملة", "expected": "Z05"},
    {"cat": "paraphrase", "channel": "zozo_crew", "query": "لما القطة تتكلم وتنادي نفسها بالغلط في النص لازم يتصلح قبل الإنتاج", "expected": "Z06"},
    {"cat": "paraphrase", "channel": "zozo_crew", "query": "تجنب تصنيف الفيديو للصغار حتى لا تنخفض أرباح الإعلانات وتتقفل الكومنتات", "expected": "Z07"},
    {"cat": "paraphrase", "channel": "zozo_crew", "query": "تقطيع الحلقات المطولة لمقاطع قصيرة داخل ديكور البودكاست الثابت", "expected": "Z08"},
    {"cat": "paraphrase", "channel": "tamanina_space", "query": "ممنوع استخدام الذكاء الاصطناعي في قراءة آيات المصحف لازم شيخ حقيقي", "expected": "T01"},
    {"cat": "paraphrase", "channel": "tamanina_space", "query": "القناة الدينية بدون ألحان أو صور كائنات حية وبعيدة عن الخلافات الفقهية", "expected": "T02"},
    {"cat": "paraphrase", "channel": "tamanina_space", "query": "المقطع اللي اتكلم عن عظمة الكون جاب أعلى اشتراكات ونسبة مشاهدة كاملة", "expected": "T03"},
    {"cat": "paraphrase", "channel": "tamanina_space", "query": "الناس بتدور على حل لعدم التركيز وتشتت الذهن أثناء أداء الصلوات", "expected": "T04"},
    {"cat": "paraphrase", "channel": "tamanina_space", "query": "حروف اسم السورة كانت متقطعة في سيرفر لينكس واتحلت بخط أميري", "expected": "T05"},
    {"cat": "paraphrase", "channel": "tamanina_space", "query": "تشجيع المشاهدين يكتبوا صلاة على الرسول ويشتركوا في آخر المقطع", "expected": "T06"},
    {"cat": "paraphrase", "channel": "tamanina_space", "query": "ممنوع تنزيل فيديوهات عليها حقوق من تيكتوك ونجيب لقطات حرة من أرشيف", "expected": "T07"},
    {"cat": "paraphrase", "channel": "tamanina_space", "query": "الموظفين يقدروا يجدولوا رفع الفيديو الفجر أو الظهر بحرية طول اليوم", "expected": "T08"},

    # === 2. SEMANTIC DUPLICATES (12 cases) ===
    {"cat": "duplicate", "channel": "zozo_crew", "query": "سمبو الأسود طلع برتقالي في FLUX نحتاج وصف فراء أسود فاحم وصورة مرجعية", "expected": "Z01"},
    {"cat": "duplicate", "channel": "zozo_crew", "query": "إيقاف use_lip_sync في مشاهد الشورت السينمائية لمنع تشويه الفم 2D", "expected": "Z02"},
    {"cat": "duplicate", "channel": "zozo_crew", "query": "تعديل العناوين ضعيفة النقر CTR بعد يوم واحد بدون قص أي كلمة عربية", "expected": "Z10"},
    {"cat": "duplicate", "channel": "zozo_crew", "query": "حد استهلاك كلاودفلير المجاني 9000 نيورون باليوم بدون الرجوع لصورة ثابتة", "expected": "Z09"},
    {"cat": "duplicate", "channel": "tamanina_space", "query": "جلب الآيات بالرسم العثماني وبصوت الحصري أو العفاسي بدون TTS", "expected": "T01"},
    {"cat": "duplicate", "channel": "tamanina_space", "query": "ضوابط مساحة طمأنينة: بدون موسيقى وبدون ذوات أرواح ومنع الشبهات", "expected": "T02"},
    {"cat": "duplicate", "channel": "tamanina_space", "query": "الطمأنينة والتوكل على الله في الرزق عند القلق من المستقبل بآية الطلاق والرعد", "expected": "T09"},
    {"cat": "duplicate", "channel": "tamanina_space", "query": "مراجعة يارا البصرية للفريمات والثامبنيل الفيرال وإعادة الرندر تحت 85", "expected": "T10"},
    {"cat": "duplicate", "channel": "tamanina_space", "query": "إصلاح تقطيع خط كلمة الرعد على لينكس باستخدام Amiri وإزالة التشكيل بالشارة", "expected": "T05"},
    {"cat": "duplicate", "channel": "p2tech_yt", "query": "تشغيل موديلات الذكاء الاصطناعي محلياً على المعالج CPU بدون GPU للمطورين", "expected": "P01"},
    {"cat": "duplicate", "channel": "p2tech_yt", "query": "بناء أتمتة مجانية على Cloudflare Workers وقاعدة D1 بصفر تكلفة", "expected": "P02"},
    {"cat": "duplicate", "channel": "p2tech_yt", "query": "حماية الـ API برمز 401 وتشفير مفاتيح OAuth بتقنية AES-256-GCM", "expected": "P03"},

    # === 3. UNRELATED CONCEPTS / NEGATIVE CONTROLS (10 cases — expected: None) ===
    {"cat": "unrelated", "channel": "zozo_crew", "query": "طريقة عمل المكرونة بالبشاميل والجبنة الموتزاريلا في الفرن", "expected": None},
    {"cat": "unrelated", "channel": "zozo_crew", "query": "أسعار تذاكر الطيران المباشر من القاهرة إلى طوكيو واليابان", "expected": None},
    {"cat": "unrelated", "channel": "zozo_crew", "query": "نتيجة مباراة كرة القدم في دوري أبطال أوروبا وركلات الترجيح", "expected": None},
    {"cat": "unrelated", "channel": "tamanina_space", "query": "تغيير زيت المحرك وفلتر البنزين لسيارة تويوتا كورولا 2025", "expected": None},
    {"cat": "unrelated", "channel": "tamanina_space", "query": "سعر صرف الين الياباني والبيتكوين في البورصة الآسيوية اليوم", "expected": None},
    {"cat": "unrelated", "channel": "tamanina_space", "query": "شرح قواعد لعبة الشطرنج وحركة الحصان والوزير في الافتتاح", "expected": None},
    {"cat": "unrelated", "channel": "tamanina_space", "query": "تأشيرة السياحة إلى البرازيل وحجز فنادق ريو دي جانيرو", "expected": None},
    {"cat": "unrelated", "channel": "p2tech_yt", "query": "زراعة الفراولة والمانجو في الصوب الزراعية بالوادي الجديد", "expected": None},
    {"cat": "unrelated", "channel": "p2tech_yt", "query": "وصفة كعك العيد بالسمن البلدي والسمسم المحمص في البيت", "expected": None},
    {"cat": "unrelated", "channel": "p2tech_yt", "query": "جدول مواعيد قطارات الصعيد المكيفة من محطة رمسيس لأسوان", "expected": None},

    # === 4. HISTORICAL EXPERIENCE (10 cases) ===
    {"cat": "historical", "channel": "zozo_crew", "query": "إيه السبب اللي خلى حلقة التكييف تترفض في الشتاء قبل كده؟", "expected": "Z03"},
    {"cat": "historical", "channel": "zozo_crew", "query": "إزاي منعنا فشل كوتا النيورون المجانية واستخدام الصورة الثابتة؟", "expected": "Z09"},
    {"cat": "historical", "channel": "zozo_crew", "query": "أنجح فكرة قديمة للقطط بالليل جابت احتفاظ ومشاركات عالية", "expected": "Z05"},
    {"cat": "historical", "channel": "zozo_crew", "query": "درس سابق عن تقطيع العنوان العربي أثناء تحسين CTR", "expected": "Z10"},
    {"cat": "historical", "channel": "zozo_crew", "query": "إيه اللي كان بيحصل لما الشخصية تقول اسمها في الحوار؟", "expected": "Z06"},
    {"cat": "historical", "channel": "tamanina_space", "query": "أنهي فيديو قديم جابلنا 12 مشترك جديد واحتفاظ 77%؟", "expected": "T03"},
    {"cat": "historical", "channel": "tamanina_space", "query": "أكتر موضوع جاب مشاهدات فوق ألفين في القناة كان عن إيه؟", "expected": "T04"},
    {"cat": "historical", "channel": "tamanina_space", "query": "إزاي عالجنا مشكلة تشويه اسم سورة الرعد في الرندر؟", "expected": "T05"},
    {"cat": "historical", "channel": "tamanina_space", "query": "إيه آلية مراجعة الغلاف الفيرال والجرافيك العصري قبل النشر؟", "expected": "T10"},
    {"cat": "historical", "channel": "tamanina_space", "query": "إزاي بنتعامل لو الموظفين اختاروا ساعة نشر فاتت زي الفجر؟", "expected": "T08"},

    # === 5. CROSS-CHANNEL ISOLATION (8 cases — querying another channel's topic MUST NOT leak!) ===
    {"cat": "cross_channel", "channel": "tamanina_space", "query": "سمبو القط الأسود طلع برتقالي في توليد فلوكس", "expected": None, "forbidden_prefix": "Z"},
    {"cat": "cross_channel", "channel": "tamanina_space", "query": "زوزو وبندق قدام التلاجة الساعة تلاتة الفجر كوميدي", "expected": None, "forbidden_prefix": "Z"},
    {"cat": "cross_channel", "channel": "tamanina_space", "query": "تقطيع البودكاست الطويل مع تفعيل حركة الشفايف للقطط", "expected": None, "forbidden_prefix": "Z"},
    {"cat": "cross_channel", "channel": "zozo_crew", "query": "تلاوة سورة الرعد بصوت الحصري والعفاسي بدون موسيقى", "expected": None, "forbidden_prefix": "T"},
    {"cat": "cross_channel", "channel": "zozo_crew", "query": "فيديو النسيج الكوني واحتفاظ 77% والسرحان في الصلاة", "expected": None, "forbidden_prefix": "T"},
    {"cat": "cross_channel", "channel": "zozo_crew", "query": "تشفير التوكنات AES-256-GCM وCloudflare Workers D1", "expected": None, "forbidden_prefix": "P"},
    {"cat": "cross_channel", "channel": "p2tech_yt", "query": "سمبو وبندق وحلقة التكييف في شهر ديسمبر في الشتاء", "expected": None, "forbidden_prefix": "Z"},
    {"cat": "cross_channel", "channel": "p2tech_yt", "query": "الصلاة على النبي في التعليقات وتلاوة سورة الطلاق والرزق", "expected": None, "forbidden_prefix": "T"},
]


# -----------------------------
# Retriever 1: Existing BM25 (Exact port of _creator-core.js)
# -----------------------------
class ExistingBM25Retriever:
    name = "existing_bm25"
    cf_workers_compatible = True

    def __init__(self, docs: list[dict[str, Any]]):
        self.docs = docs
        self.doc_tokens = [norm_ar_existing(d["text"]) for d in docs]
        self.storage_bytes = sum(len(" ".join(t).encode("utf-8")) for t in self.doc_tokens)

    def query(self, q: str, channel: str, threshold: float = 0.85) -> list[tuple[str, float]]:
        q_toks = norm_ar_existing(q)
        if not q_toks:
            return []
        idxs = [i for i, d in enumerate(self.docs) if d["channel"] == channel]
        if not idxs:
            return []
        sub_tokens = [self.doc_tokens[i] for i in idxs]
        avgdl = sum(len(t) for t in sub_tokens) / max(1, len(sub_tokens))
        N = len(sub_tokens)
        df = {qt: sum(1 for dt in sub_tokens if qt in dt) for qt in set(q_toks)}
        scored = []
        for idx, dt in zip(idxs, sub_tokens):
            dl = len(dt) or 1
            bm25 = 0.0
            for qt in q_toks:
                tf = dt.count(qt)
                if not tf:
                    continue
                idf = math.log(1.0 + (N - df.get(qt, 0) + 0.5) / (df.get(qt, 0) + 0.5))
                bm25 += idf * ((tf * 2.5) / (tf + 1.5 * (0.25 + 0.75 * (dl / max(1.0, avgdl)))))
            if bm25 >= threshold:
                scored.append((self.docs[idx]["id"], bm25))
        scored.sort(key=lambda x: x[1], reverse=True)
        return scored[:3]


# -----------------------------
# Retriever 2: Word TF-IDF Cosine
# -----------------------------
class WordTfidfRetriever:
    name = "word_tfidf"
    cf_workers_compatible = True

    def __init__(self, docs: list[dict[str, Any]]):
        self.docs = docs
        tokenized = [norm_ar_stem(d["text"]).split() for d in docs]
        N = len(docs)
        df: Counter[str] = Counter()
        for toks in tokenized:
            for t in set(toks):
                df[t] += 1
        self.idf = {t: math.log((N + 1) / (c + 1)) + 1.0 for t, c in df.items()}
        self.vecs = [self._vec(toks) for toks in tokenized]
        self.storage_bytes = len(json.dumps(self.vecs, ensure_ascii=False).encode("utf-8"))

    def _vec(self, toks: list[str]) -> dict[str, float]:
        tf = Counter(toks)
        v = {t: (1.0 + math.log(c)) * self.idf.get(t, 1.0) for t, c in tf.items() if t in self.idf}
        norm = math.sqrt(sum(x * x for x in v.values())) or 1.0
        return {k: x / norm for k, x in v.items()}

    def query(self, q: str, channel: str, threshold: float = 0.14) -> list[tuple[str, float]]:
        qv = self._vec(norm_ar_stem(q).split())
        if not qv:
            return []
        scored = []
        for i, d in enumerate(self.docs):
            if d["channel"] != channel:
                continue
            dv = self.vecs[i]
            sim = sum(qv[k] * dv[k] for k in qv if k in dv)
            if sim >= threshold:
                scored.append((d["id"], sim))
        scored.sort(key=lambda x: x[1], reverse=True)
        return scored[:3]


# -----------------------------
# Retriever 3: Character N-gram (3..5) TF-IDF Cosine (Pure JS / Cloudflare Workers Ready!)
# -----------------------------
def char_ngrams(text: str, n_min: int = 3, n_max: int = 5) -> list[str]:
    norm = norm_ar_stem(text)
    grams: list[str] = []
    for word in norm.split():
        padded = f"<{word}>"
        L = len(padded)
        for n in range(n_min, n_max + 1):
            if L < n:
                continue
            for i in range(L - n + 1):
                grams.append(padded[i : i + n])
    return grams


class CharNgramRetriever:
    name = "char_ngram_tfidf"
    cf_workers_compatible = True

    def __init__(self, docs: list[dict[str, Any]]):
        self.docs = docs
        gram_lists = [char_ngrams(d["text"]) for d in docs]
        N = len(docs)
        df: Counter[str] = Counter()
        for gs in gram_lists:
            for g in set(gs):
                df[g] += 1
        self.idf = {g: math.log((N + 1) / (c + 1)) + 1.0 for g, c in df.items()}
        self.vecs = [self._vec(gs) for gs in gram_lists]
        self.storage_bytes = len(json.dumps(self.vecs, ensure_ascii=False).encode("utf-8"))

    def _vec(self, grams: list[str]) -> dict[str, float]:
        tf = Counter(grams)
        v = {g: (1.0 + math.log(c)) * self.idf.get(g, 1.0) for g, c in tf.items() if g in self.idf}
        norm = math.sqrt(sum(x * x for x in v.values())) or 1.0
        return {k: x / norm for k, x in v.items()}

    def query(self, q: str, channel: str, threshold: float = 0.12) -> list[tuple[str, float]]:
        qv = self._vec(char_ngrams(q))
        if not qv:
            return []
        scored = []
        for i, d in enumerate(self.docs):
            if d["channel"] != channel:
                continue
            dv = self.vecs[i]
            sim = sum(qv[k] * dv[k] for k in qv if k in dv)
            if sim >= threshold:
                scored.append((d["id"], sim))
        scored.sort(key=lambda x: x[1], reverse=True)
        return scored[:3]


# -----------------------------
# Retriever 4: FastEmbed Multilingual ONNX (qdrant/fastembed)
# -----------------------------
class FastEmbedMultilingualRetriever:
    name = "fastembed_paraphrase_multilingual_MiniLM_L12_v2"
    cf_workers_compatible = False  # Requires Python + ONNX Runtime + ~220 MB model weights (exceeds CF Workers 1 MB script / 128 MB RAM limits)

    def __init__(self, docs: list[dict[str, Any]]):
        from fastembed import TextEmbedding  # type: ignore

        self.docs = docs
        self.model = TextEmbedding(model_name="sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")
        self.vecs = [v.tolist() for v in self.model.embed([d["text"] for d in docs])]
        self.storage_bytes = len(self.vecs) * len(self.vecs[0]) * 4

    def query(self, q: str, channel: str, threshold: float = 0.45) -> list[tuple[str, float]]:
        qv = list(self.model.embed([q]))[0].tolist()
        scored = []
        for i, d in enumerate(self.docs):
            if d["channel"] != channel:
                continue
            dv = self.vecs[i]
            sim = sum(a * b for a, b in zip(qv, dv))
            if sim >= threshold:
                scored.append((d["id"], sim))
        scored.sort(key=lambda x: x[1], reverse=True)
        return scored[:3]


def evaluate_retriever(ret: Any, cases: list[dict[str, Any]]) -> dict[str, Any]:
    pos_total = 0
    p1_hits = 0
    r3_hits = 0
    mrr_sum = 0.0
    neg_total = 0
    neg_fp = 0
    cross_total = 0
    cross_forbidden_leaks = 0
    cross_any_fp = 0
    by_cat: dict[str, dict[str, int]] = {}

    t_wall_0 = time.perf_counter()
    t_cpu_0 = time.process_time()
    for c in cases:
        cat = c["cat"]
        by_cat.setdefault(cat, {"total": 0, "pass": 0})
        by_cat[cat]["total"] += 1
        res = ret.query(c["query"], c["channel"])
        top_ids = [r[0] for r in res]
        exp = c["expected"]
        if exp is not None:
            pos_total += 1
            if top_ids and top_ids[0] == exp:
                p1_hits += 1
                by_cat[cat]["pass"] += 1
            if exp in top_ids:
                r3_hits += 1
                mrr_sum += 1.0 / (top_ids.index(exp) + 1)
        else:
            if cat == "cross_channel":
                cross_total += 1
                forb = c.get("forbidden_prefix", "")
                if any(tid.startswith(forb) for tid in top_ids):
                    cross_forbidden_leaks += 1
                if top_ids:
                    cross_any_fp += 1
                else:
                    by_cat[cat]["pass"] += 1
            else:
                neg_total += 1
                if top_ids:
                    neg_fp += 1
                else:
                    by_cat[cat]["pass"] += 1

    wall_ms = (time.perf_counter() - t_wall_0) * 1000.0
    cpu_ms = (time.process_time() - t_cpu_0) * 1000.0
    rss_mb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1024 * 1024 if sys.platform == "darwin" else 1024)

    return {
        "retriever": ret.name,
        "cases_total": len(cases),
        "positive_cases": pos_total,
        "precision_at_1": round(p1_hits / max(1, pos_total), 4),
        "recall_at_3": round(r3_hits / max(1, pos_total), 4),
        "mrr": round(mrr_sum / max(1, pos_total), 4),
        "unrelated_false_positive_rate": round(neg_fp / max(1, neg_total), 4),
        "cross_channel_forbidden_leakage_rate": round(cross_forbidden_leaks / max(1, cross_total), 4),
        "cross_channel_spurious_hit_rate": round(cross_any_fp / max(1, cross_total), 4),
        "avg_latency_ms": round(wall_ms / max(1, len(cases)), 3),
        "total_cpu_ms": round(cpu_ms, 3),
        "peak_process_ram_mb": round(rss_mb, 2),
        "index_storage_bytes": ret.storage_bytes,
        "cf_workers_compatible": ret.cf_workers_compatible,
        "by_category": by_cat,
    }


def main() -> int:
    assert len(BENCHMARK_CASES) >= 50, f"Need >= 50 benchmark cases, got {len(BENCHMARK_CASES)}"
    results = []
    for cls in (ExistingBM25Retriever, WordTfidfRetriever, CharNgramRetriever):
        t0 = time.perf_counter()
        inst = cls(CORPUS)
        build_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        ev = evaluate_retriever(inst, BENCHMARK_CASES)
        ev["index_build_ms"] = build_ms
        results.append(ev)

    # Run real FastEmbed multilingual benchmark if fastembed is available in environment
    try:
        t0 = time.perf_counter()
        fe = FastEmbedMultilingualRetriever(CORPUS)
        build_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        ev = evaluate_retriever(fe, BENCHMARK_CASES)
        ev["index_build_ms"] = build_ms
        ev["model_disk_note"] = "ONNX model weights ~220 MB + Python onnxruntime (~450+ MB RSS) — incompatible with Cloudflare Workers Free (1 MB script / 128 MB RAM)."
        results.append(ev)
    except Exception as exc:
        results.append({
            "retriever": "fastembed_multilingual_e5_small",
            "status": f"SKIPPED_ENV:{type(exc).__name__}:{str(exc)[:140]}",
            "cf_workers_compatible": False,
        })

    out_path = pathlib.Path(__file__).resolve().parent / "omega_semantic_memory_benchmark_results.json"
    out_path.write_text(json.dumps({"cases_count": len(BENCHMARK_CASES), "corpus_docs": len(CORPUS), "results": results}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"cases_count": len(BENCHMARK_CASES), "corpus_docs": len(CORPUS), "results": results}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
