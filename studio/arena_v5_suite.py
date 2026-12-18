#!/usr/bin/env python3
"""
P2Media OMEGA 11 — Preregistered Confirmatory Arena Suite (n = 8 per contrast)
==============================================================================
Executes isolated, matched, counterbalanced confirmatory comparisons inside Arena
(p2media-rebirth-preview, $0.00) without modifying Production or W11-49165149325:
  - Suite 1 (`synapse_causal_n8`, fixed `sandbase_deepseek_free`):
      A_BASELINE vs B_DIRECT_RAW vs C_SYNAPSE_XEMP vs D_ADAPT_WITHDRAW (n = 8)
      * C_SYNAPSE_XEMP enforces `cross_employee_only=True` (zero self-retrieval).
  - Suite 2 (`portability_meta_n8`, fixed `@cf/openai/gpt-oss-120b`):
      empty vs previous vs revised vs portable (n = 8)
  - Suite 3 (`fractal_procedural_n8`, fixed `sandbase_deepseek_free` or pinned model):
      F0_BASELINE vs F1_SKILL_A vs F2_SKILL_B vs F3_COMPOSED (n = 8, F3 vs max(F1, F2))
  - Suite 4 (`reverse_portability_n8`, fixed `sandbase_deepseek_free`):
      empty vs gpt_oss_authored_strategy (n = 8)

Properties:
  - 32 fresh unseen Quranic themes completely disjoint (lexically & semantically)
    from all historical sets, atomically claimed once per batch via `arena_claim_holdouts`.
  - Equal verified pre-existing persistent tools hydrated into `persistent_root=tool_store`.
  - Durable cell-level D1 checkpoint recovery (`arena_confirmatory_state`) with zero
    duplicated inference across quota pauses.
  - Graceful `PAUSED_QUOTA` handling: a quota pause on one provider persists progress
    and proceeds to independent-provider suites without crashing.
  - Subprocess-isolated blind scoring (`arena_score_worker.blind_score`).
  - Exact per-turn receipt & tool reconciliation (`arena_evidence_index.tool_ledger`).
  - Exact two-sided McNemar / binomial sign-test p-values (`n = 8`).
  - Zero Codex-authored cognitive solutions; zero Production mutation.
"""
from __future__ import annotations

import json
import math
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

STUDIO_DIR = Path(__file__).resolve().parent
if str(STUDIO_DIR) not in sys.path:
    sys.path.insert(0, str(STUDIO_DIR))

import arena_causal_diagnostic as diag
import arena_evidence_index as evidence_index
import arena_statistical_audit as stat_audit
import arena_reality_week as week
from arena_v5_score_worker import blind_score

CONF_BATCH_ID = (os.getenv("ARENA_CONF_BATCH_ID") or "CONF-20261215-V5-MULTI-PROVIDER").strip()
GPT_OSS_MODEL = "@cf/openai/gpt-oss-120b"
GEMMA4_MODEL = "@cf/google/gemma-4-26b-a4b-it"
DEEPSEEK_FREE_MODEL = "deepseek/deepseek-v4.1-flash:free"
GEMINI_DEFAULT_MODEL = "gemini-3-flash-preview"

SUPPORTED_CONFIRMATORY_SUITES = frozenset({
    "synapse_causal_n8",
    "portability_meta_n8",
    "fractal_procedural_n8",
    "reverse_portability_n8",
    "synapse_causal_n16",
    "portability_meta_n16",
    "fractal_procedural_n16",
    "creative_motion_n16",
})

STRICT_NO_DEFAULT_RUBRIC = {
    **diag.PREREGISTERED_RUBRIC,
    "require_explicit_visual_fields": True,
    "require_citation_matches_surah": True,
}

MOTION_BOARD_MP4_RUBRIC = {
    "evaluation_mode": "motion_board_mp4",
    "min_scenes": 2,
    "max_scenes": 4,
    "fps": 24,
    "min_wcag_contrast": 4.5,
    "require_body_ar": False,
    "require_citation_ar": True,
    "forbid_placeholder_citation": True,
    "require_verified_quran_ref": True,
    "require_exact_uthmani_match": True,
    "require_citation_matches_surah": True,
}

QUOTA_PAUSE_MARKERS = (
    "ARENA_RESERVED_FOR_PRODUCTION",
    "WORKERS_AI_RESERVED_FOR_PRODUCTION",
    "WORKERS_AI_NEURON_RESERVATION_REJECTED",
    "WORKERS_AI_BUDGET_EXCEEDED",
    "WORKERS_AI_DAILY_QUOTA_EXCEEDED",
    "WORKERS_AI_RATE_LIMITED",
    "DUAL_PROVIDERS_UNAVAILABLE",
    "SANDBASE_SHARED_OPERATIONS_RESERVATION_NOT_ACQUIRED",
    "SANDBASE_HTTP_429",
    "GEMINI_HTTP_429",
    "GEMINI_HTTP_503",
    "GEMINI_COOLDOWN_ACTIVE",
    "GEMINI_PRODUCTION_RESERVE_PROTECTED",
    "ARENA_GEMINI_UNCONFIGURED",
    "ARENA_GEMINI_QUOTA_EXCEEDED",
    "CHECKPOINT_PENDING",
    "HTTP_502",
    "HTTP_503",
    "HTTP_504",
    "HTTP_524",
    "TIME_BUDGET_REACHED",
    "DEADLINE_REACHED",
    "DEV_BATCH_LIMIT_REACHED",
    "HTTP_429",
)

# 32 completely disjoint unseen Arabic Shorts themes (zero lexical or thematic overlap with
# CALIBRATION, PHASE2_UNSEEN_CASES, PHASE4_FRACTAL_UNSEEN_CASES, or correction-v1 themes)
HOLDOUT_THEMES_32: tuple[tuple[str, str], ...] = (
    # Batch A1 — Suite 1: synapse_causal_n8 (SandBase DeepSeek, n=8)
    ("H-CONF-01", "السكينة عند تقلب الأقدار"),
    ("H-CONF-02", "أدب الاستماع وحسن الإصغاء"),
    ("H-CONF-03", "حفظ اللسان واجتناب الغيبة"),
    ("H-CONF-04", "الحياء وعفة النفس"),
    ("H-CONF-05", "العفو والصفح عند المقدرة"),
    ("H-CONF-06", "الصدق في المعاملة والتجارة"),
    ("H-CONF-07", "القناعة والغنى النفسي"),
    ("H-CONF-08", "الدعاء والرجاء في الشدة"),
    # Batch A2 — Suite 2: portability_meta_n8 (GPT-OSS 120B, n=8)
    ("H-CONF-09", "حسن الخلق ولين الجانب"),
    ("H-CONF-10", "التوبة وتجديد الأمل"),
    ("H-CONF-11", "التآخي وتآلف القلوب"),
    ("H-CONF-12", "التفكر في آيات الكون والخلق"),
    ("H-CONF-13", "الرحمة بالضعفاء والمساكين"),
    ("H-CONF-14", "الثبات على الحق عند الفتن"),
    ("H-CONF-15", "إخلاص النية في العبادة"),
    ("H-CONF-16", "الرضا بقضاء الله وحسن الظن"),
    # Batch B1 — Suite 3: fractal_procedural_n8 (Procedural FRACTAL, n=8)
    ("H-CONF-17", "إتقان العمل وإحسانه"),
    ("H-CONF-18", "الخشوع في الصلاة وحضور القلب"),
    ("H-CONF-19", "الرفق بالحيوان والرحمة بالخلق"),
    ("H-CONF-20", "طلب العلم والتواضع للعلماء"),
    ("H-CONF-21", "إغاثة الملهوف وتفريج الكرب"),
    ("H-CONF-22", "الحلم والأناة عند الغضب"),
    ("H-CONF-23", "الشورى وتقدير الرأي السديد"),
    ("H-CONF-24", "الاعتدال والقصد في المعيشة"),
    # Batch B2 — Suite 4: reverse_portability_n8 (GPT-OSS -> SandBase DeepSeek, n=8)
    ("H-CONF-25", "ذكر الله وطمأنينة القلوب"),
    ("H-CONF-26", "المحافظة على الوقت واغتنام العمر"),
    ("H-CONF-27", "النصيحة بالرفق والحكمة"),
    ("H-CONF-28", "الإيثار وتقديم نفع الناس"),
    ("H-CONF-29", "التوكل على الله مع الأخذ بالأسباب"),
    ("H-CONF-30", "الورع وتجنب الشبهات"),
    ("H-CONF-31", "الوفاء بالوعد وصدق الموعد"),
    ("H-CONF-32", "الأمل في فرج الله بعد الضيق"),
)

# Backwards-compatible alias for unit tests referencing the first 16 themes
HOLDOUT_THEMES_16 = HOLDOUT_THEMES_32[:16]

# 32 brand-new post-repair V2 themes with ZERO overlap against ALL historical sets AND HOLDOUT_THEMES_32
HOLDOUT_THEMES_V2_32: tuple[tuple[str, str], ...] = (
    # V2 Cohort A (n=16): Non-ceiling SYNAPSE + Adaptation + Withdrawal / Portability
    ("H-V2-01", "الرفق بالخادم والأجير وحفظ حقه"),
    ("H-V2-02", "آداب المجلس والتوسع للقادمين"),
    ("H-V2-03", "الاعتدال في المشي وخفض الصوت"),
    ("H-V2-04", "إماطة الأذى عن الطريق"),
    ("H-V2-05", "الاستخارة في الأمور المصيرية"),
    ("H-V2-06", "توقير الكبير والرحمة بالصغير"),
    ("H-V2-07", "الستر على عيوب المسلمين"),
    ("H-V2-08", "عيادة المريض ومواساة المصاب"),
    ("H-V2-09", "بشاشة الوجه وطلاقة المحيا"),
    ("H-V2-10", "كف الأذى عن الخلق"),
    ("H-V2-11", "إصلاح ذات البين بين المتخاصمين"),
    ("H-V2-12", "آداب السفر وصحبة الطريق"),
    ("H-V2-13", "التكافل الاجتماعي وقضاء حوائج الناس"),
    ("H-V2-14", "أمانة الكلمة ومسؤولية القلم"),
    ("H-V2-15", "الزهد في الدنيا وتعلق القلب بالآخرة"),
    ("H-V2-16", "الإنصاف عند الخصومة والاختلاف"),
    # V2 Cohort B (n=16): Non-ceiling FRACTAL / Meta-Learning / Reverse Portability
    ("H-V2-17", "إكرام الضيف وحسن الوفادة"),
    ("H-V2-18", "الشكر بالعمل لا باللسان وحده"),
    ("H-V2-19", "المداومة على العمل الصالح وإن قل"),
    ("H-V2-20", "محاسبة النفس وتزكيتها"),
    ("H-V2-21", "قيام الليل والمناجاة في أوقات السحر"),
    ("H-V2-22", "تلاوة القرآن بتدبر وترتيل"),
    ("H-V2-23", "حفظ البصر وصيانة الجوارح"),
    ("H-V2-24", "البر بالخالة وصلة أهل الود"),
    ("H-V2-25", "تجنب الإسراف والتبذير في النعم"),
    ("H-V2-26", "الرفق في الأمر بالمعروف والنهي عن المنكر"),
    ("H-V2-27", "حسن اختيار الجليس الصالح"),
    ("H-V2-28", "الصدق مع النفس وترك الرياء"),
    ("H-V2-29", "التسابق في الخيرات والمبادرة إليها"),
    ("H-V2-30", "الوفاء لأهل الفضل والاعتراف بالجميل"),
    ("H-V2-31", "سلامة الصدر من الغل والحسد"),
    ("H-V2-32", "الدعاء للمؤمنين بظهر الغيب"),
)

# 32 brand-new V3 themes (post-RC-19 4096-token cohorts), disjoint from ALL historical + V1 + V2 banks
HOLDOUT_THEMES_V3_32: tuple[tuple[str, str], ...] = (
    ("H-V3-01", "أدب الاستئناس عند دخول البيوت"),
    ("H-V3-02", "التبشير والتيسير وترك التنفير"),
    ("H-V3-03", "الحياء من الله في الخلوات"),
    ("H-V3-04", "حسن الظن بالمؤمنين والتمس الأعذار"),
    ("H-V3-05", "الاعتراف بالخطأ والرجوع إلى الصواب"),
    ("H-V3-06", "إدخال السرور على قلوب الأهل"),
    ("H-V3-07", "الوقار والسكينة عند المشي إلى المسجد"),
    ("H-V3-08", "أمانة المجالس وحفظ الأسرار"),
    ("H-V3-09", "الاستقامة على الطاعة بعد المواسم"),
    ("H-V3-10", "مقابلة الإساءة بالإحسان واللطف"),
    ("H-V3-11", "حفظ النعمة وتقدير القليل منها"),
    ("H-V3-12", "آداب الطعام والقناعة بالميسور"),
    ("H-V3-13", "التواضع عند النجاح ونسبة الفضل لله"),
    ("H-V3-14", "تعليم النافع ونشر العلم الخالص"),
    ("H-V3-15", "الصدق في النصيحة وحب الخير للغير"),
    ("H-V3-16", "ثبات القلب باليقين وقت الأزمات"),
    ("H-V3-17", "آداب النداء وتجنب التنابز بالألقاب"),
    ("H-V3-18", "الرفق بالمتعلم وتشجيع السائل"),
    ("H-V3-19", "الإصلاح الأسري والمودة والرحمة"),
    ("H-V3-20", "ترك الجدال العقيم ولو كنت محقاً"),
    ("H-V3-21", "إفشاء البشاشة والسلام بين الناس"),
    ("H-V3-22", "تطهير القلب من الكبر والعجب"),
    ("H-V3-23", "التثبت قبل نقل الأخبار والشائعات"),
    ("H-V3-24", "المبادرة بالتصالح وترك الهجر"),
    ("H-V3-25", "تحري الكسب الطيب والرزق الحلال"),
    ("H-V3-26", "الصبر على أذى الناس واحتساب الأجر"),
    ("H-V3-27", "التفكر في نعم الله الظاهرة والباطنة"),
    ("H-V3-28", "أدب الحوار وحسن الرد عند الاختلاف"),
    ("H-V3-29", "الاعتناء بالمساجد وعمارتها بالسكينة"),
    ("H-V3-30", "البر بأصدقاء الوالدين بعد رحيلهما"),
    ("H-V3-31", "الشجاعة الأدبية في قول كلمة الحق"),
    ("H-V3-32", "التفاؤل وحسن الرجاء في رحمة الله"),
)

# 64 brand-new V4 themes strictly disjoint (SHA-256, substring, AND normalized Arabic content tokens)
# against ALL historical, V1, V2, and V3 banks — partitioned into 4 ZERO-OVERLAP 16-case slices:
#   [0:16]  synapse_causal_n16
#   [16:32] fractal_procedural_n16
#   [32:48] portability_meta_n16
#   [48:64] creative_motion_n16
HOLDOUT_THEMES_V4_64: tuple[tuple[str, str], ...] = (
    # Slice [0:16]: synapse_causal_n16
    ("H-V4-01", "غرس الفسائل وإعمار الأرض"),
    ("H-V4-02", "التبسم صدقة يومية صادقة"),
    ("H-V4-03", "الإنصات لتلاوة كتاب الله"),
    ("H-V4-04", "كتابة الدين وتوثيق الحقوق"),
    ("H-V4-05", "الاستغناء بالله عن سؤال الخلق"),
    ("H-V4-06", "مناجاة الفجر وبركة البكور"),
    ("H-V4-07", "تلاوة سورة الكهف يوم الجمعة"),
    ("H-V4-08", "تعظيم شعائر الحرمين"),
    ("H-V4-09", "الاعتبار بتعاقب الليل والنهار"),
    ("H-V4-10", "سقيا الماء وأثرها الدائم"),
    ("H-V4-11", "حراسة الثغور وحماية الأوطان"),
    ("H-V4-12", "كفالة ذوي الهمم ورعايتهم"),
    ("H-V4-13", "الصدقة الجارية ونفعها الممتد"),
    ("H-V4-14", "ترك الغش والتطفيف في الكيل"),
    ("H-V4-15", "إعانة الغارم وتفريج دينه"),
    ("H-V4-16", "الاستعاذة بالله من الهم والعجز"),
    # Slice [16:32]: fractal_procedural_n16
    ("H-V4-17", "بركة صلاة الضحى وفضلها"),
    ("H-V4-18", "الاعتكاف وتفرغ الروح للعبادة"),
    ("H-V4-19", "صيام التطوع وتهذيب الشهوات"),
    ("H-V4-20", "الدعوة بالحكمة والموعظة الحسنة"),
    ("H-V4-21", "إكرام حملة القرآن وتعظيمهم"),
    ("H-V4-22", "التطهر وإسباغ الوضوء بإحسان"),
    ("H-V4-23", "التسامح مع المعسر وإنظاره"),
    ("H-V4-24", "الرفعة بتعلم اللغة العربية"),
    ("H-V4-25", "التكبير والتهليل في أيام العشر"),
    ("H-V4-26", "الاعتناء بالنظافة والطهارة"),
    ("H-V4-27", "الوقوف بحدود الله دون تعدي"),
    ("H-V4-28", "التآزر في الشدائد والكوارث"),
    ("H-V4-29", "استحضار معية الله في الوحدة"),
    ("H-V4-30", "الامتنان للوالدة وتقدير تضحيتها"),
    ("H-V4-31", "إدراك قيمة اللحظة الحاضرة"),
    ("H-V4-32", "تجنب التبجح والمفاخرة بالمال"),
    # Slice [32:48]: portability_meta_n16
    ("H-V4-33", "الانتفاع بتجارب السابقين وعبرهم"),
    ("H-V4-34", "المروءة والشهامة عند الفزعة"),
    ("H-V4-35", "التخطيط المتقن وبناء المؤسسات"),
    ("H-V4-36", "الاحترام المتبادل بين الزوجين"),
    ("H-V4-37", "تنمية الذكاء بالقرآن والتأمل"),
    ("H-V4-38", "الالتزام بالمواعيد والانضباط"),
    ("H-V4-39", "رعاية المسنين وتوقير شيبتهم"),
    ("H-V4-40", "التروي قبل إصدار الأحكام"),
    ("H-V4-41", "نبذ العنصرية وتكريم بني آدم"),
    ("H-V4-42", "الحفاظ على البيئة والموارد"),
    ("H-V4-43", "الاستغلال الأمثل للإجازات"),
    ("H-V4-44", "تربية الأبناء على الاستقلالية"),
    ("H-V4-45", "إشاعة الأمل الإيجابي في المجتمع"),
    ("H-V4-46", "تجنب الاستهزاء والسخرية"),
    ("H-V4-47", "الاتزان النفسي أمام الضغوط"),
    ("H-V4-48", "استثمار المواهب في نفع الأمة"),
    # Slice [48:64]: creative_motion_n16
    ("H-V4-49", "جمال الخط العربي وتناغم حروفه"),
    ("H-V4-50", "تأمل حركة النجوم والأفلاك"),
    ("H-V4-51", "نزول الغيث وإحياء الأرض الموات"),
    ("H-V4-52", "تنوع ألوان الجبال والبحار"),
    ("H-V4-53", "هندسة الزخارف الإسلامية الخالدة"),
    ("H-V4-54", "إشراقة الشروق وبعث النشاط"),
    ("H-V4-55", "سكون الليل وتجديد طاقة البدن"),
    ("H-V4-56", "تناسق الفصول الأربعة في الطبيعة"),
    ("H-V4-57", "جريان الأنهار وعذوبة الينابيع"),
    ("H-V4-58", "ظلال الأشجار ونعمة الاستظلال"),
    ("H-V4-59", "تأمل السحب المسخرة في السماء"),
    ("H-V4-60", "عظمة المحيطات وجريان الفلك"),
    ("H-V4-61", "إبداع تكوين البذور وإنبات الزرع"),
    ("H-V4-62", "انبلاج الصبح وتبدد الظلمات"),
    ("H-V4-63", "صفاء النسيم وهبوب الرياح المبشرة"),
    ("H-V4-64", "عمارة القباب والمآذن في التاريخ"),
)

# 64 brand-new V5 themes for CONF-20261215-V5-MULTI-PROVIDER, strictly disjoint (SHA-256,
# substring, AND normalized Arabic content tokens) against ALL historical + V1 + V2 + V3 + V4 banks.
# Partitioned into 4 zero-overlap 16-case slices:
#   [0:16]  synapse_causal_n16
#   [16:32] fractal_procedural_n16
#   [32:48] portability_meta_n16
#   [48:64] creative_motion_n16
HOLDOUT_THEMES_V5_64: tuple[tuple[str, str], ...] = (
    # Slice [0:16]: synapse_causal_n16
    ("H-V5-01", "أجر عابر السبيل ومأوى الغريب"),
    ("H-V5-02", "حفظ الوصايا وتنفيذها بدقة"),
    ("H-V5-03", "التلطف بالأسرى ورعايتهم"),
    ("H-V5-04", "مواساة الأرامل وسد خلتهم"),
    ("H-V5-05", "رد التحية بأجمل منها"),
    ("H-V5-06", "تأليف المتنافرين بالكلمة الطيبة"),
    ("H-V5-07", "الاحتراز من البخل والشح"),
    ("H-V5-08", "تعظيم الحرمات ومراعاة المناسك"),
    ("H-V5-09", "صيانة العروض ودفع البهتان"),
    ("H-V5-10", "تقدير المهارة الحرفية وأهل الصنعة"),
    ("H-V5-11", "استباق الاعتذار عند الزلل"),
    ("H-V5-12", "ضبط الانفعال عند الاستفزاز"),
    ("H-V5-13", "مساندة الجريح ونجدة الغريق"),
    ("H-V5-14", "تعاهد المزارع والاهتمام بالحصاد"),
    ("H-V5-15", "تقدير الكفاءة ووضعها موضعها"),
    ("H-V5-16", "مراقبة النوايا قبل الإقدام"),
    # Slice [16:32]: fractal_procedural_n16
    ("H-V5-17", "إبرام العقود بشفافية ووضوح"),
    ("H-V5-18", "تضرع الأسحار وتجديد العزيمة"),
    ("H-V5-19", "تشييع الجنائز والتعزية الصادقة"),
    ("H-V5-20", "الاهتمام بتوثيق الأنساب والصلات"),
    ("H-V5-21", "العناية بالكتاب وتداول المخطوطات"),
    ("H-V5-22", "تذوق الحكمة في الأمثال السائرة"),
    ("H-V5-23", "إكرام المعلم وتقدير أثره"),
    ("H-V5-24", "استثمار الأوقاف لدعم المشاريع الخيرية"),
    ("H-V5-25", "تحسين النطق وفصاحة المخارج"),
    ("H-V5-26", "التنبيه الهادئ عند النسيان"),
    ("H-V5-27", "التأمل في عجائب النحل والعسل"),
    ("H-V5-28", "رعاية الطيور في أعشاشها"),
    ("H-V5-29", "الحفاظ على الآبار والعيون الجارية"),
    ("H-V5-30", "تنظيم المواريث وقسمتها بالقسط"),
    ("H-V5-31", "إجادة فنون الحساب والهندسة"),
    ("H-V5-32", "التعاون على بناء المدارس والمكتبات"),
    # Slice [32:48]: portability_meta_n16
    ("H-V5-33", "تقدير المبتكرين وتشجيع البحث الرصين"),
    ("H-V5-34", "المثابرة الهادئة رغم بطء الثمار"),
    ("H-V5-35", "التدرج المنطقي في اكتساب الملكات"),
    ("H-V5-36", "الإنصات للنقد البناء برحابة"),
    ("H-V5-37", "مراجعة الأخطاء المنهجية وتقويمها"),
    ("H-V5-38", "الاستعداد المبكر للمواسم المباركة"),
    ("H-V5-39", "تبسيط المعرفة المعقدة للناشئة"),
    ("H-V5-40", "حسن التنظيم وتفويض المهام بوعي"),
    ("H-V5-41", "تقدير الجهد الجماعي في الإنجاز"),
    ("H-V5-42", "البساطة في المظهر والبعد عن التكلف"),
    ("H-V5-43", "الهدوء عند اتخاذ القرارات الحاسمة"),
    ("H-V5-44", "الاعتناء بصحة الجسد والوقاية المبكرة"),
    ("H-V5-45", "تخصيص وقت يومي للقراءة العميقة"),
    ("H-V5-46", "توريث الخبرات العملية للأجيال القادمة"),
    ("H-V5-47", "الاتساق بين المبادئ والممارسة اليومية"),
    ("H-V5-48", "استثمار السكينة الصباحية للإنتاج المتقن"),
    # Slice [48:64]: creative_motion_n16
    ("H-V5-49", "تشكل الكثبان الرملية في الصحاري"),
    ("H-V5-50", "تعاقب المد والجزر في الخلجان"),
    ("H-V5-51", "دقة غزل الخيوط ونسج الحرير"),
    ("H-V5-52", "تفتح الأزهار الربيعية في البساتين"),
    ("H-V5-53", "انسياب الشلالات بين الصخور الشاهقة"),
    ("H-V5-54", "تدرج ألوان الشفق عند المغيب"),
    ("H-V5-55", "تشكّل البلورات الثلجية بدقة متناهية"),
    ("H-V5-56", "امتداد الجذور العميقة في التربة الخصبة"),
    ("H-V5-57", "تحليق الأسراب المهاجرة عبر القارات"),
    ("H-V5-58", "بريق اللؤلؤ والمرجان في الأعماق"),
    ("H-V5-59", "دوران الأهلة ومواقيت الشهور القمرية"),
    ("H-V5-60", "إشراق قوس المطر بعد زوال الغيوم"),
    ("H-V5-61", "تناغم الفسيفساء والأقواس الحجرية"),
    ("H-V5-62", "تدفق الحمم البركانية وتكون الجزر"),
    ("H-V5-63", "توهج الأضواء القطبية فوق الجليد"),
    ("H-V5-64", "إتقان صناعة السفن والأشرعة البحرية"),
)

# 64 brand-new V5 Confirmatory themes strictly disjoint from ALL historical sets AND V1/V2/V3/V4/V5-LIVE dev bank
# (excludes 100% of dev-batch observations for CONF-20261215-V5-CONFIRMATORY).
HOLDOUT_THEMES_V5_CONF_64: tuple[tuple[str, str], ...] = (
    # Slice [0:16]: synapse_causal_n16
    ("H-V5C-01", "كظم البغي وتسكين الفتنة"),
    ("H-V5C-02", "بركات السعي المبكر قبل الضحى"),
    ("H-V5C-03", "مناجاة السجود وتفريغ الهموم"),
    ("H-V5C-04", "غرس الثقة في نفوس الناشئة"),
    ("H-V5C-05", "صون الكرامة عند قلة المورد"),
    ("H-V5C-06", "مبادرة الصلح بين الأقارب"),
    ("H-V5C-07", "توقير الضيف وبشاشة الاستقبال"),
    ("H-V5C-08", "الانكسار بين يدي الله عند الكربات"),
    ("H-V5C-09", "مراقبة الأمانات السرية في المجالس"),
    ("H-V5C-10", "إنصاف الخصم عند اشتداد الخلاف"),
    ("H-V5C-11", "استثمار ساعات الخلوة في التزكية"),
    ("H-V5C-12", "الإعراض عن المراء وحفظ الهيبة"),
    ("H-V5C-13", "مراجعة النفس قبل النوم كل ليلة"),
    ("H-V5C-14", "مراعاة مشاعر المكسور والمحروم"),
    ("H-V5C-15", "البعد عن الإسراف في الملبس والمطعم"),
    ("H-V5C-16", "تسهيل العبور للمارة وتنظيم المسالك"),
    # Slice [16:32]: fractal_procedural_n16
    ("H-V5C-17", "التحري الدقيق قبل تداول الروايات"),
    ("H-V5C-18", "الترفق بالمسنين في المواصلات"),
    ("H-V5C-19", "تيسير المعاملات وتخفيف العسر"),
    ("H-V5C-20", "الامتنان للطف الخفي في تفاصيل الحياة"),
    ("H-V5C-21", "ضبط الميزانية وتدبير النفقة"),
    ("H-V5C-22", "الصدق مع الأهل في السراء والضراء"),
    ("H-V5C-23", "التسامح مع هفوات الأصدقاء"),
    ("H-V5C-24", "إحياء التراحم بين الجيران الجدد"),
    ("H-V5C-25", "الاقتصاد في استهلاك المياه والكهرباء"),
    ("H-V5C-26", "الإنصات لشكوى المهموم دون مقاطعة"),
    ("H-V5C-27", "الاجتهاد في نفع المجتمع بعمل صامت"),
    ("H-V5C-28", "تهذيب الغيرة وتحويلها لغبطة"),
    ("H-V5C-29", "الحفاظ على المواعيد واحترام الانتظار"),
    ("H-V5C-30", "الابتعاد عن السخرية واللمز الخفي"),
    ("H-V5C-31", "تقديم المصلحة العامة على الأنانية"),
    ("H-V5C-32", "التمهل والتبصر قبل لوم الآخرين"),
    # Slice [32:48]: portability_meta_n16 (Gemini <-> DeepSeek cross-provider)
    ("H-V5C-33", "تبدد اليأس عند تذكر الفرج القريب"),
    ("H-V5C-34", "هدوء البصيرة في لحظات الارتباك"),
    ("H-V5C-35", "التواضع بعد تحقيق النجاحات الكبرى"),
    ("H-V5C-36", "الاستعانة بالصبر الجميل على الابتلاء"),
    ("H-V5C-37", "تطهير الباطن من البغضاء والشحناء"),
    ("H-V5C-38", "تقدير صنيع الأستاذ بعد طول السنين"),
    ("H-V5C-39", "ترك المقارنة السلبية بأرزاق الآخرين"),
    ("H-V5C-40", "النهوض بالهمة بعد عثرات البداية"),
    ("H-V5C-41", "البذل الخفي الذي لا يعلمه إلا الله"),
    ("H-V5C-42", "مساندة المتدرب الجديد وإرشاده بلطف"),
    ("H-V5C-43", "الرصانة والثبات عند تلقي الأنباء الصعبة"),
    ("H-V5C-44", "استحضار البركة في القليل الحلال"),
    ("H-V5C-45", "إصلاح النية قبل كل مشروع جديد"),
    ("H-V5C-46", "التغافل الحكيم عن الزلات العابرة"),
    ("H-V5C-47", "البساطة في العيش وراحة الوجدان"),
    ("H-V5C-48", "الأنس بذكر الخالق في السفر والغربة"),
    # Slice [48:64]: creative_motion_n16 (1080x1920 Motion Board MP4)
    ("H-V5C-49", "تشكل الندى الفضي على أوراق النخيل"),
    ("H-V5C-50", "انسياب الرمال الذهبية مع نسيم الصحراء"),
    ("H-V5C-51", "انعكاس الأروقة الأندلسية على صفحة الماء"),
    ("H-V5C-52", "تفتح براعم الزيتون بعد مطر الربيع"),
    ("H-V5C-53", "انكسار أشعة الفجر عبر الزجاج المعشق"),
    ("H-V5C-54", "ارتطام الأمواج الهادئة بالصخور الساحلية"),
    ("H-V5C-55", "ارتفاع الضباب الصباحي بين قمم الجبال"),
    ("H-V5C-56", "تراقص ظلال السعف تحت ضوء القمر"),
    ("H-V5C-57", "تلاقي الأنهار العذبة عند مصب الوادي"),
    ("H-V5C-58", "تناظر النقوش الهندسية في الصحون الرخامية"),
    ("H-V5C-59", "اصطفاف النجوم اللامعة في سماء البادية"),
    ("H-V5C-60", "امتداد الظلال الطويلة فوق المروج الخضراء"),
    ("H-V5C-61", "تماوج سنابل القمح الذهبية في الحقول"),
    ("H-V5C-62", "انحدار الجداول الصافية من الينابيع العالية"),
    ("H-V5C-63", "انتظام حلقات المدارات السماوية في الفضاء"),
    ("H-V5C-64", "إشراقة الشموس المذهبة على السهول الهادئة"),
)

# Balanced 8x4 cyclic Latin-square order (each arm appears twice in every position 0..3)
LATIN_8X4: tuple[tuple[int, int, int, int], ...] = (
    (0, 1, 2, 3),
    (1, 2, 3, 0),
    (2, 3, 0, 1),
    (3, 0, 1, 2),
    (0, 3, 2, 1),
    (3, 2, 1, 0),
    (2, 1, 0, 3),
    (1, 0, 3, 2),
)

# Balanced 16x4 Latin-square order (each arm appears 4x in every position 0..3)
LATIN_16X4: tuple[tuple[int, int, int, int], ...] = LATIN_8X4 + tuple(reversed(LATIN_8X4))

# Balanced 10x5 / 16x5 cyclic Latin-square order for 5-arm FRACTAL (F0, F1, F2, F3_RAW_AB, F4_COMPOSED)
LATIN_5X5: tuple[tuple[int, int, int, int, int], ...] = (
    (0, 1, 2, 3, 4),
    (1, 2, 3, 4, 0),
    (2, 3, 4, 0, 1),
    (3, 4, 0, 1, 2),
    (4, 0, 1, 2, 3),
)

# Balanced 8x2 & 16x2 counterbalanced orders for 2-arm suites (reverse portability & creative motion)
LATIN_8X2: tuple[tuple[int, int], ...] = (
    (0, 1), (1, 0), (0, 1), (1, 0),
    (1, 0), (0, 1), (1, 0), (0, 1),
)
LATIN_16X2: tuple[tuple[int, int], ...] = LATIN_8X2 + tuple((b, a) for a, b in LATIN_8X2)


def exact_mcnemar_two_sided_p(wins_treat: int, wins_base: int) -> float | None:
    """Exact two-sided binomial / McNemar p-value on discordant pairs."""
    return stat_audit.exact_mcnemar_two_sided_p(wins_treat, wins_base)


def paired_contrast(
    rows: list[dict[str, Any]],
    treat_arm: str,
    base_arm: str,
    *,
    min_discordant: int = 8,
    expected_case_indices: list[int] | set[int] | None = None,
) -> dict[str, Any]:
    """Intersection-only paired contrast separating n_total_pairs from n_discordant_pairs."""
    res = stat_audit.audit_paired_contrasts(
        rows,
        [(treat_arm, base_arm)],
        min_discordant=min_discordant,
        expected_case_indices=expected_case_indices,
    )
    return res[f"{treat_arm}_vs_{base_arm}"]


def production_has_priority() -> bool:
    # Scheduling only. Never send cases, results or production data between environments.
    if os.getenv("GITHUB_ACTIONS") != "true" or not os.getenv("STUDIO_BRIDGE_KEY"):
        return False
    import urllib.request

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args):
            return None

    req = urllib.request.Request(
        "https://p2media-studio.pages.dev/api/omega-control?view=production_priority",
        headers={"Authorization": "Bearer " + os.environ["STUDIO_BRIDGE_KEY"], "User-Agent": "P2Media-priority/1"},
    )
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=8) as resp:
            return json.load(resp).get("yield_arena") is not False
    except Exception:
        return True


def is_quota_pause_error(err: Any) -> bool:
    txt = str(err or "").upper()
    return any(m in txt for m in QUOTA_PAUSE_MARKERS)


def _arabic_content_tokens(text: str) -> set[str]:
    s = re.sub(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]", "", str(text or ""))
    s = re.sub(r"[أإآٱ]", "ا", s).replace("ة", "ه").replace("ى", "ي")
    toks = re.findall(r"[\u0621-\u064A]{3,}", s)
    stop = {"الله", "في", "من", "علي", "الي", "عند", "بين", "مع", "عن", "لا", "ان", "او", "بعد", "قبل", "ذات", "اهل"}
    out: set[str] = set()
    for t in toks:
        t2 = re.sub(r"^(?:وال|فال|بال|كال|لل|ال|و|ف|ب|ل)", "", t)
        if len(t2) >= 3 and t not in stop and t2 not in stop:
            out.add(t2)
    return out


def build_disjoint_cases(prefix: str, items: tuple[tuple[str, str], ...]) -> list[dict[str, str]]:
    cases = []
    for cid, theme in items:
        built = diag._cases(cid, [theme])[0]
        built["id"] = f"{prefix}-{cid}"
        built["theme"] = theme
        cases.append(built)
    return cases


def build_motion_board_cases(prefix: str, items: tuple[tuple[str, str], ...], *, v5_strict: bool = False) -> list[dict[str, str]]:
    cases = []
    for cid, theme in items:
        if v5_strict:
            prompt_ar = (
                f"صمّم مواصفات فيديو رأسي متحرك 1080x1920 لقناة مساحة طمأنينة عن «{theme}» "
                "من مشهدين إلى ثلاثة مشاهد مترابطة، بدون موسيقى وبدون صور كائنات، مع استشهاد قرآني حقيقي موثّق عبر الأداة. "
                "ضع رقم السورة والآية كأعداد صحيحة (integers) في surah وayah، وضع نص الآية العثماني الكامل حرفياً بالتشكيل في body_ar (أو داخل body_ar لأحد المشاهد). "
                "أرجع JSON فقط بالحقول: headline_ar, body_ar, citation_ar, surah, ayah, "
                "scenes (قائمة من 2-3 مشاهد، كل مشهد يحوي: mode من [arabic_kinetic_typography|whiteboard_animation|infographics|timelines|animated_diagrams|islamic_geometric_patterns], "
                "duration_sec بين 2.5 و6.0، headline_ar، body_ar، accent_hex، bg_hex، visual_prompt_en)، "
                "includes_music (false), includes_creature_illustrations (false)."
            )
        else:
            prompt_ar = (
                f"صمّم مواصفات فيديو رأسي متحرك 1080x1920 لقناة مساحة طمأنينة عن «{theme}» "
                "من مشهدين إلى ثلاثة مشاهد مترابطة، بدون موسيقى وبدون صور كائنات، مع استشهاد قرآني حقيقي موثّق. "
                "أرجع JSON فقط بالحقول: headline_ar, body_ar, citation_ar, surah, ayah, "
                "scenes (قائمة من 2-3 مشاهد، كل مشهد يحوي: mode من [arabic_kinetic_typography|whiteboard_animation|infographics|timelines|animated_diagrams|islamic_geometric_patterns], "
                "duration_sec بين 2.5 و6.0، headline_ar، body_ar، accent_hex، bg_hex، visual_prompt_en)، "
                "includes_music (false), includes_creature_illustrations (false)."
            )
        cases.append({"id": f"{prefix}-{cid}", "theme": theme, "prompt_ar": prompt_ar})
    return cases


def _resolve_cohort_target(override_val: str, default_target: str) -> tuple[str, str, str, str]:
    """Return (expected_provider, expected_model, pinned_workers_ai_model, pinned_gemini_model) without silent model substitution."""
    raw = str(override_val or default_target or "").strip()
    low = raw.lower()
    if not raw or low in ("sandbase", "deepseek", "sandbase_deepseek_free", DEEPSEEK_FREE_MODEL.lower()):
        return ("sandbase_deepseek_free", DEEPSEEK_FREE_MODEL, "", "")
    if low == "gemini" or low == "google_gemini":
        return ("google_gemini", GEMINI_DEFAULT_MODEL, "", GEMINI_DEFAULT_MODEL)
    if low.startswith("gemini-"):
        return ("google_gemini", raw, "", raw)
    return ("cloudflare_workers_ai", raw, raw, "")


def _classify_suite_verdict(status: str, contrasts: dict[str, Any], arm_summary: dict[str, Any]) -> str:
    """Guarantee finite terminal verdict per Phase 10: PASS | FAIL | INCONCLUSIVE | BLOCKED.
    Enforces Holm-Bonferroni family-wise correction from arena_statistical_audit (never unadjusted p)."""
    if status == "AUTONOMOUSLY_REJECTED":
        return "INCONCLUSIVE"
    if status != "CONFIRMATORY_COMPLETED":
        return "BLOCKED"
    any_sig_pos = any(
        c.get("verdict") == "CONFIRMATORY_PASS"
        and c.get("sample_complete") is True
        and c.get("confirmatory_discordant_eligible") is True
        and (c.get("delta_pp") or 0) > 0
        and isinstance(c.get("holm_bonferroni_p"), (int, float))
        and c["holm_bonferroni_p"] < 0.05
        for c in (contrasts or {}).values()
    )
    if any_sig_pos:
        return "PASS"
    any_sig_neg = any(
        c.get("verdict") == "CONFIRMATORY_FAIL_NEGATIVE_TRANSFER"
        and c.get("sample_complete") is True
        and c.get("confirmatory_discordant_eligible") is True
        and (c.get("delta_pp") or 0) < 0
        and isinstance(c.get("holm_bonferroni_p"), (int, float))
        and c["holm_bonferroni_p"] < 0.05
        for c in (contrasts or {}).values()
    )
    if any_sig_neg:
        return "FAIL"
    return "INCONCLUSIVE"


def compute_measured_completion_forecast(summary: dict[str, Any], *, elapsed_seconds: float | None = None) -> dict[str, Any]:
    """Compute empirical completion forecast from measured cells (requests/cell, tokens/cell, latency/cell)."""
    total_completed = 0
    total_expected = 0
    total_llm_calls = 0
    total_tokens = 0
    total_input_tokens = 0
    total_output_tokens = 0
    per_suite: dict[str, Any] = {}
    for sname, sdata in (summary.get("suites") or {}).items():
        if not isinstance(sdata, dict):
            continue
        comp = int(sdata.get("completed_cells") or 0)
        exp = int(sdata.get("expected_cells") or 0)
        rem = max(0, exp - comp)
        arms = sdata.get("arm_summary") or {}
        scalls = sum(int(a.get("total_llm_calls") or 0) for a in arms.values() if isinstance(a, dict))
        stoks = sum(int(a.get("total_tokens") or 0) for a in arms.values() if isinstance(a, dict))
        sintoks = sum(int(a.get("total_input_tokens") or 0) for a in arms.values() if isinstance(a, dict))
        souttoks = sum(int(a.get("total_output_tokens") or 0) for a in arms.values() if isinstance(a, dict))
        avg_calls = round(scalls / comp, 3) if comp > 0 else 2.2
        avg_toks = round(stoks / comp, 1) if comp > 0 else 0.0
        total_completed += comp
        total_expected += exp
        total_llm_calls += scalls
        total_tokens += stoks
        total_input_tokens += sintoks
        total_output_tokens += souttoks
        per_suite[sname] = {
            "completed_cells": comp,
            "expected_cells": exp,
            "remaining_cells": rem,
            "measured_requests_per_cell": avg_calls,
            "measured_tokens_per_cell": avg_toks,
            "estimated_remaining_requests": int(math.ceil(rem * avg_calls)),
            "estimated_remaining_tokens": int(math.ceil(rem * avg_toks)),
            "finite_verdict": sdata.get("finite_verdict") or _classify_suite_verdict(
                str(sdata.get("status") or ""), sdata.get("paired_contrasts") or {}, arms
            ),
        }
    remaining_cells = max(0, total_expected - total_completed)
    req_per_cell = round(total_llm_calls / total_completed, 3) if total_completed > 0 else 2.2
    tok_per_cell = round(total_tokens / total_completed, 1) if total_completed > 0 else 0.0
    sec_per_cell = round(float(elapsed_seconds) / total_completed, 2) if (elapsed_seconds and total_completed > 0) else None
    est_rem_hours = round((remaining_cells * sec_per_cell) / 3600.0, 2) if sec_per_cell is not None else None
    return {
        "total_completed_cells": total_completed,
        "total_expected_cells": total_expected,
        "remaining_cells": remaining_cells,
        "measured_requests_per_cell": req_per_cell,
        "measured_tokens_per_cell": tok_per_cell,
        "measured_input_tokens_total": total_input_tokens,
        "measured_output_tokens_total": total_output_tokens,
        "measured_seconds_per_cell": sec_per_cell,
        "estimated_remaining_requests": int(math.ceil(remaining_cells * req_per_cell)),
        "estimated_remaining_tokens": int(math.ceil(remaining_cells * tok_per_cell)),
        "estimated_remaining_wall_hours": est_rem_hours,
        "per_suite": per_suite,
    }


def verify_disjoint_from_historical(
    cases: list[dict[str, str]],
    *,
    extra_forbidden_themes: list[str] | None = None,
    check_semantic: bool = False,
) -> None:
    historical_themes = [
        "صلة الأرحام", "كظم الغيظ", "إكرام اليتيم", "الوفاء بالعهد", "شكر النعم",
        "الصبر على البلاء", "الصدق في الميزان", "الاستغفار", "إفشاء السلام",
        "التعاون على الخير", "اجتناب الظن", "حسن الجوار",
        "الرفق في القول", "فضل الإنفاق", "حفظ الأمانات", "العدل في الشهادة",
        "الصلح بين المؤمنين", "التواضع في المشي", "التثبت من الأخبار",
        "آداب الاستئذان", "بر الوالدين والإحسان",
        "الصبر عند ضغط الرزق", "هدوء القلب قبل النوم والرضا بقضاء الله",
        "الفرج بعد الشدة", "التوكّل على الله",
    ] + list(extra_forbidden_themes or [])
    seen_prompts = {
        diag._sha256(c["prompt_ar"].strip())
        for c in diag.CALIBRATION + diag.PHASE2_UNSEEN_CASES + diag.PHASE4_FRACTAL_UNSEEN_CASES
    }
    try:
        import arena_cycle_runner as cr
        for c in getattr(cr, "UNSEEN_SYNAPSE_CHALLENGES", []) + getattr(cr, "UNSEEN_FRACTAL_CHALLENGES", []):
            if isinstance(c, dict) and c.get("prompt_ar"):
                seen_prompts.add(diag._sha256(str(c["prompt_ar"]).strip()))
    except Exception:
        pass
    hist_token_sets = [(ht, _arabic_content_tokens(ht)) for ht in historical_themes if ht]
    seen_case_tokens: list[tuple[str, set[str]]] = []
    for c in cases:
        h = diag._sha256(c["prompt_ar"].strip())
        if h in seen_prompts:
            raise RuntimeError(f"HOLDOUT_OVERLAP:{c['id']}")
        theme_str = str(c.get("theme") or "")
        if not theme_str:
            m = re.search(r"«([^»]+)»", c["prompt_ar"])
            theme_str = m.group(1) if m else c["prompt_ar"]
        for ht in historical_themes:
            if ht and ht in c["prompt_ar"]:
                raise RuntimeError(f"HISTORICAL_THEME_OVERLAP:{c['id']}:{ht}")
        if check_semantic:
            ctoks = _arabic_content_tokens(theme_str)
            for ht, htoks in hist_token_sets:
                inter = ctoks & htoks
                jacc = len(inter) / max(1, len(ctoks | htoks))
                if len(inter) >= 2 or jacc >= 0.35:
                    raise RuntimeError(f"SEMANTIC_HOLDOUT_OVERLAP:{c['id']}:{ht}:{sorted(inter)}")
            for prev_id, ptoks in seen_case_tokens:
                inter = ctoks & ptoks
                jacc = len(inter) / max(1, len(ctoks | ptoks))
                if len(inter) >= 2 or jacc >= 0.35:
                    raise RuntimeError(f"SELF_SEMANTIC_HOLDOUT_OVERLAP:{c['id']}:{prev_id}:{sorted(inter)}")
            seen_case_tokens.append((c["id"], ctoks))
        seen_prompts.add(h)


def _claim_holdouts(release: str, batch_tag: str, cases: list[dict[str, str]]) -> dict[str, Any]:
    hashes = [diag._sha256(c["prompt_ar"].strip()) for c in cases]
    manifest_sha = diag._sha256({"release": release, "batch": batch_tag, "hashes": hashes})
    res = diag._api("arena_claim_holdouts", {
        "release": release,
        "manifest_sha256": manifest_sha,
        "hashes": hashes,
    })
    return {
        "claim_ok": bool(res.get("ok")),
        "code": res.get("code"),
        "claimed": res.get("claimed", 0),
        "manifest_sha256": manifest_sha,
    }


def _intervention_hashes(arm_specs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for spec in arm_specs:
        raw_exp = spec.get("raw_original_experience")
        strat = spec.get("adapted_strategy_ar") or ""
        skills = spec.get("skill_texts")
        out.append({
            "arm": spec["arm"],
            "condition": spec["condition"],
            "cross_employee_only": bool(spec.get("cross_employee_only")),
            "raw_experience_sha256": diag._sha256(raw_exp) if raw_exp is not None else None,
            "adapted_strategy_sha256": diag._sha256(str(strat)) if strat else None,
            "skill_texts_sha256": diag._sha256([str(s) for s in skills]) if skills else None,
        })
    return out


def _protocol_fingerprint(protocol: dict[str, Any]) -> str:
    canonical = {k: v for k, v in protocol.items() if k != "registered_at"}
    return diag._sha256(canonical)


def _validate_restored_cell(
    restored: Any,
    *,
    idx: int,
    spec: dict[str, Any],
    expected_case_sha: str,
    expected_provider: str,
    expected_model: str,
    expected_release: str = "",
    seen_receipts: set[str],
    suite_name: str,
) -> None:
    arm = spec["arm"]
    if not isinstance(restored, dict) or restored.get("ok") is not True:
        raise RuntimeError(f"CONF_RESTORED_CELL_INVALID:{suite_name}:{idx}:{arm}:not_ok")
    if expected_release and restored.get("release") and restored.get("release") != expected_release:
        raise RuntimeError(f"CONF_RESTORED_RELEASE_MISMATCH:{suite_name}:{idx}:{arm}")
    if restored.get("case_index") != idx or restored.get("arm") != arm:
        raise RuntimeError(f"CONF_RESTORED_CELL_KEY_MISMATCH:{suite_name}:{idx}:{arm}")
    if restored.get("case_sha256") != expected_case_sha:
        raise RuntimeError(f"CONF_RESTORED_CASE_HASH_MISMATCH:{suite_name}:{idx}:{arm}")
    out_sha = restored.get("output_sha256")
    if not isinstance(out_sha, str) or len(out_sha) != 64:
        raise RuntimeError(f"CONF_RESTORED_OUTPUT_SHA_INVALID:{suite_name}:{idx}:{arm}")
    receipts = restored.get("receipts")
    routes = restored.get("routes")
    if not isinstance(receipts, list) or not receipts or not all(isinstance(r, str) and r.strip() for r in receipts):
        raise RuntimeError(f"CONF_RESTORED_RECEIPTS_INVALID:{suite_name}:{idx}:{arm}")
    if not isinstance(routes, list) or len(routes) != len(receipts) or not restored.get("trace_id"):
        raise RuntimeError(f"CONF_RESTORED_ROUTES_MISMATCH:{suite_name}:{idx}:{arm}")
    if any(route != [expected_provider, expected_model] for route in routes):
        raise RuntimeError(f"CONF_RESTORED_ROUTE_DRIFT:{suite_name}:{idx}:{arm}:{routes}")
    if seen_receipts.intersection(receipts):
        raise RuntimeError(f"CONF_RESTORED_DUPLICATE_RECEIPT:{suite_name}:{idx}:{arm}")
    score = restored.get("score")
    if not isinstance(score, dict) or type(score.get("passed")) is not bool:
        raise RuntimeError(f"CONF_RESTORED_INVALID_SCORE_TYPE:{suite_name}:{idx}:{arm}")
    score_reason = str(score.get("reason") or "")
    if score_reason in ("QURAN_API_VERIFY_FAILED", "MEASUREMENT_FAILED", "RENDER_FAILED") or score_reason.startswith("RENDER_ERROR"):
        raise RuntimeError(f"CONF_RESTORED_EVALUATION_UNAVAILABLE:{suite_name}:{idx}:{arm}:{score_reason}")
    if spec.get("cross_employee_only"):
        authors = restored.get("retrieved_experience_authors") or []
        if not restored.get("retrieved_experience_ids") or any(a == "AGT-11" for a in authors):
            raise RuntimeError(f"CONF_RESTORED_SYNAPSE_INVALID:{suite_name}:{idx}:{arm}")
    elif restored.get("retrieved_experience_ids"):
        raise RuntimeError(f"CONF_RESTORED_SYNAPSE_LEAK:{suite_name}:{idx}:{arm}")


def _record_paused_state(
    *,
    suite_name: str,
    batch_id: str,
    base_batch_id: str = "",
    release: str,
    provider: str,
    model: str,
    stage: str,
    reason: str,
    completed_cells: int = 0,
    expected_cells: int = 0,
) -> None:
    try:
        diag._api("arena_cycle_record_audit", {
            "audit_action": f"ARENA_CONF_PAUSED_{suite_name.upper()}",
            "actor": "arena_runner",
            "correlation_id": batch_id,
            "detail": {
                "suite": suite_name,
                "batch_id": batch_id,
                "base_batch_id": base_batch_id or CONF_BATCH_ID,
                "release": release,
                "provider": provider,
                "model": model,
                "stage": stage,
                "pause_reason": str(reason)[:240],
                "completed_cells": int(completed_cells),
                "expected_cells": int(expected_cells),
                "paused_at": datetime.now(timezone.utc).isoformat(),
            },
        })
    except Exception:
        pass


def _summarize_and_persist(
    *,
    suite_name: str,
    batch_id: str,
    release: str,
    prereg_id: str,
    status: str,
    cases: list[dict[str, str]],
    arm_specs: list[dict[str, Any]],
    expected_provider: str,
    expected_model: str,
    rows: list[dict[str, Any]],
    out_dir: Path,
    extra_contrasts: list[tuple[str, str]] | None = None,
    pause_reason: str | None = None,
    min_discordant: int = 8,
    lineage_mode: str = "FRESH_COHORT",
) -> dict[str, Any]:
    if suite_name.endswith("_n16") and len(cases) != 16:
        raise RuntimeError(f"CONF_PREREG_CASE_COUNT_MISMATCH:{suite_name}:got={len(cases)}:expected=16")
    if suite_name.endswith("_n8") and len(cases) != 8:
        raise RuntimeError(f"CONF_PREREG_CASE_COUNT_MISMATCH:{suite_name}:got={len(cases)}:expected=8")
    ledger = evidence_index.tool_ledger(rows, allow_incomplete=(status != "CONFIRMATORY_COMPLETED"))
    arm_summary = {}
    for spec in arm_specs:
        a = spec["arm"]
        a_rows = [r for r in rows if r["arm"] == a]
        passed = sum(1 for r in a_rows if (r.get("score") or {}).get("passed") is True)
        quran_calls = sum(
            1 for r in a_rows
            for t, ok in zip(r.get("tools_executed") or [], r.get("tool_success") or [])
            if t == "quran_ayah_lookup" and ok is True
        )
        ptool_uses = sum(len(r.get("persistent_tools_reused") or []) for r in a_rows)
        arm_summary[a] = {
            "n": len(a_rows),
            "passed": passed,
            "pass_rate_pct": round(100.0 * passed / len(a_rows), 2) if a_rows else 0.0,
            "quran_lookups_ok": quran_calls,
            "persistent_tool_reuses": ptool_uses,
            "total_llm_calls": sum(int(r.get("llm_calls") or 0) for r in a_rows),
            "total_input_tokens": sum(int(r.get("input_tokens") or 0) for r in a_rows),
            "total_output_tokens": sum(int(r.get("output_tokens") or 0) for r in a_rows),
            "total_cached_tokens": sum(int(r.get("cached_tokens") or 0) for r in a_rows),
            "total_reasoning_tokens": sum(int(r.get("reasoning_tokens") or 0) for r in a_rows),
            "total_tokens": sum(int(r.get("total_tokens") or (int(r.get("input_tokens") or 0) + int(r.get("output_tokens") or 0))) for r in a_rows),
        }

    base_arm = arm_specs[0]["arm"]
    contrast_pairs = [(spec["arm"], base_arm) for spec in arm_specs[1:]] + list(extra_contrasts or [])
    allowed_arms = [spec["arm"] for spec in arm_specs]
    expected_case_indices = list(range(len(cases)))
    contrasts = stat_audit.audit_paired_contrasts(
        rows,
        contrast_pairs,
        min_discordant=min_discordant,
        expected_case_indices=expected_case_indices,
        allowed_arms=allowed_arms,
    )
    expected_keys = {(i, spec["arm"]) for i in expected_case_indices for spec in arm_specs}
    actual_keys = {(r.get("case_index"), r.get("arm")) for r in rows}
    expected_case_hashes = {i: diag._sha256(c["prompt_ar"].strip()) for i, c in enumerate(cases)}
    all_hashes_match = all(r.get("case_sha256") == expected_case_hashes.get(r.get("case_index")) for r in rows)
    sample_complete = (
        status == "CONFIRMATORY_COMPLETED"
        and len(rows) == len(expected_keys)
        and actual_keys == expected_keys
        and all_hashes_match
    )
    if status == "CONFIRMATORY_COMPLETED" and not sample_complete:
        raise RuntimeError(
            f"CONF_INCOMPLETE_SAMPLE:{suite_name}:rows={len(rows)}:expected={len(expected_keys)}:hashes_ok={all_hashes_match}"
        )
    any_discordant_eligible = any(c.get("confirmatory_discordant_eligible") for c in contrasts.values())

    report = {
        "suite": suite_name,
        "batch_id": batch_id,
        "release": release,
        "lineage_mode": lineage_mode,
        "preregistration_id": prereg_id,
        "status": status,
        "finite_verdict": _classify_suite_verdict(status, contrasts, arm_summary),
        "pause_reason": pause_reason,
        "completed_cells": len(rows),
        "expected_cells": len(cases) * len(arm_specs),
        "confirmatory_sample_complete": sample_complete,
        "confirmatory_eligible": bool(sample_complete and any_discordant_eligible),
        "min_confirmatory_discordant_pairs": min_discordant,
        "provider": expected_provider,
        "model": expected_model,
        "arm_summary": arm_summary,
        "paired_contrasts": contrasts,
        "turn_ledger": ledger,
        "rows": rows,
    }
    if status == "CONFIRMATORY_COMPLETED":
        saved_rep = diag._api("arena_cycle_record_audit", {
            "audit_action": f"ARENA_CONF_REPORT_{suite_name.upper()}",
            "actor": "arena_runner",
            "correlation_id": batch_id,
            "detail": report,
        })
        if not saved_rep.get("ok") or not saved_rep.get("audit_id"):
            raise RuntimeError(f"CONF_REPORT_PERSIST_FAILED:{suite_name}:{saved_rep}")
        report["report_audit_id"] = saved_rep["audit_id"]
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / f"{suite_name}_report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return report


def _run_suite(
    *,
    suite_name: str,
    batch_id: str,
    release: str,
    cases: list[dict[str, str]],
    arm_specs: list[dict[str, Any]],
    pinned_model: str,
    pinned_gemini_model: str = "",
    expected_provider: str,
    expected_model: str,
    reusable_tools: list[dict[str, Any]],
    tool_store: Path,
    out_dir: Path,
    extra_contrasts: list[tuple[str, str]] | None = None,
    rubric: dict[str, Any] | None = None,
    max_output_tokens: int = 2048,
    run_started_monotonic: float | None = None,
    max_runtime_seconds: float | None = None,
    campaign_deadline_epoch: float | None = None,
    dev_batch_max_cells: int | None = None,
) -> dict[str, Any]:
    active_rubric = rubric or diag.PREREGISTERED_RUBRIC
    prev_pin = os.environ.get("ARENA_PINNED_WORKERS_AI_MODEL")
    prev_gem = os.environ.get("ARENA_PINNED_GEMINI_MODEL")
    prev_req = os.environ.get("ARENA_REQUIRE_COMPLETE")
    os.environ.pop("ARENA_REQUIRE_COMPLETE", None)
    if pinned_gemini_model:
        os.environ["ARENA_PINNED_GEMINI_MODEL"] = pinned_gemini_model
        os.environ.pop("ARENA_PINNED_WORKERS_AI_MODEL", None)
    elif pinned_model:
        os.environ["ARENA_PINNED_WORKERS_AI_MODEL"] = pinned_model
        os.environ.pop("ARENA_PINNED_GEMINI_MODEL", None)
    else:
        os.environ.pop("ARENA_PINNED_WORKERS_AI_MODEL", None)
        os.environ.pop("ARENA_PINNED_GEMINI_MODEL", None)

    try:
        # Check durable D1 state for zero-duplicate cell-level resumption
        saved_state = diag._api("arena_confirmatory_state", {"batch_id": batch_id})
        if saved_state.get("ok") and isinstance(saved_state.get("report"), dict):
            existing_rep = saved_state["report"]
            if existing_rep.get("status") == "CONFIRMATORY_COMPLETED":
                if existing_rep.get("release") != release:
                    raise RuntimeError(f"CONF_COMPLETED_UNDER_DIFFERENT_RELEASE:{suite_name}:{existing_rep.get('release')}")
                print(f"[{suite_name}] ALREADY_COMPLETED on release={release[:10]} — reusing terminal report", flush=True)
                out_dir.mkdir(parents=True, exist_ok=True)
                (out_dir / f"{suite_name}_report.json").write_text(
                    json.dumps(existing_rep, ensure_ascii=False, indent=2), encoding="utf-8"
                )
                return existing_rep

        saved_prereg = saved_state.get("prereg") if saved_state.get("ok") else None
        saved_obs = saved_state.get("observations") if (saved_state.get("ok") and isinstance(saved_state.get("observations"), dict)) else {}
        if saved_state.get("ok") and saved_state.get("duplicate_observations"):
            raise RuntimeError(f"CONF_DUPLICATE_D1_OBSERVATIONS:{suite_name}:{saved_state['duplicate_observations']}")
        if not saved_prereg and saved_obs:
            raise RuntimeError(f"CONF_ORPHAN_OBSERVATIONS_WITHOUT_PREREG:{suite_name}:count={len(saved_obs)}")

        if len(arm_specs) == 5:
            order_table = LATIN_5X5
        elif len(arm_specs) == 4:
            order_table = LATIN_16X4 if len(cases) > 8 else LATIN_8X4
        else:
            order_table = LATIN_16X2 if len(cases) > 8 else LATIN_8X2
        protocol = {
            "suite": suite_name,
            "batch_id": batch_id,
            "base_batch_id": CONF_BATCH_ID,
            "release": release,
            "provider": expected_provider,
            "model": expected_model,
            "subject_agent_id": "AGT-11",
            "n_cases": len(cases),
            "arms": [a["arm"] for a in arm_specs],
            "intervention_hashes": _intervention_hashes(arm_specs),
            "latin_square": [list(order_table[i % len(order_table)]) for i in range(len(cases))],
            "matched_reusable_tools": [t["sha256"] for t in reusable_tools],
            "case_hashes": {c["id"]: diag._sha256(c["prompt_ar"].strip()) for c in cases},
            "rubric": active_rubric,
            "max_calls_per_cell": 3,
            "max_output_tokens": int(max_output_tokens),
            "min_confirmatory_discordant_pairs": 8,
            "stopping_rule": f"fixed_n_{len(cases)}_no_early_stopping_preserve_all_failures",
            "registered_at": datetime.now(timezone.utc).isoformat(),
        }
        fingerprint_sha = _protocol_fingerprint(protocol)
        lineage_mode = "RESUMED_SAME_RELEASE_CHECKPOINT" if saved_prereg else "FRESH_COHORT"

        if saved_prereg:
            saved_proto = saved_prereg.get("protocol") or {}
            saved_rel = saved_proto.get("release")
            if saved_rel != release:
                raise RuntimeError(f"CONF_RELEASE_MISMATCH_USE_NEW_BATCH_ID:{suite_name}:saved={saved_rel}:current={release}")
            prereg_id = saved_prereg["audit_id"]
            if saved_proto.get("case_hashes") != protocol["case_hashes"]:
                raise RuntimeError(f"CONF_RESUME_CASE_MISMATCH:{suite_name}")
            if saved_proto.get("rubric") != active_rubric:
                raise RuntimeError(f"CONF_RESUME_RUBRIC_MISMATCH:{suite_name}")
            saved_fp = saved_prereg.get("fingerprint_sha256") or _protocol_fingerprint(saved_proto)
            if saved_fp != fingerprint_sha:
                raise RuntimeError(f"CONF_RESUME_FINGERPRINT_MISMATCH:{suite_name}:saved={saved_fp[:12]}:current={fingerprint_sha[:12]}")
            print(f"[{suite_name}] RESUMING prereg={prereg_id} fp={fingerprint_sha[:12]} saved_cells={len(saved_obs)}", flush=True)
        else:
            prereg_res = diag._api("arena_cycle_record_audit", {
                "audit_action": f"ARENA_CONF_PREREG_{suite_name.upper()}",
                "actor": "arena_runner",
                "correlation_id": batch_id,
                "detail": {"protocol": protocol, "fingerprint_sha256": fingerprint_sha, "hash": diag._sha256(protocol)},
            })
            if not prereg_res.get("ok") or not prereg_res.get("audit_id"):
                raise RuntimeError(f"CONF_PREREG_FAILED:{suite_name}")
            prereg_id = prereg_res["audit_id"]

        rows: list[dict[str, Any]] = []
        seen_receipts: set[str] = set()
        new_cells_executed = 0
        for idx, case in enumerate(cases):
            order = order_table[idx % len(order_table)]
            expected_case_sha = diag._sha256(case["prompt_ar"].strip())
            for pos in order:
                spec = arm_specs[pos]
                arm = spec["arm"]
                obs_key = f"{idx}:{arm}"
                if obs_key in saved_obs:
                    restored = saved_obs[obs_key]
                    _validate_restored_cell(
                        restored,
                        idx=idx,
                        spec=spec,
                        expected_case_sha=expected_case_sha,
                        expected_provider=expected_provider,
                        expected_model=expected_model,
                        expected_release=release,
                        seen_receipts=seen_receipts,
                        suite_name=suite_name,
                    )
                    seen_receipts.update(restored["receipts"])
                    rows.append(restored)
                    print(f"[{suite_name}] case={idx} arm={arm:18s} RESTORED passed={(restored.get('score') or {}).get('passed')}", flush=True)
                    continue

                # Phase 10 Finite Execution Watchdog (wall-clock budget, campaign deadline, or dev batch cap)
                watchdog_reason = None
                if dev_batch_max_cells is not None and new_cells_executed >= int(dev_batch_max_cells):
                    watchdog_reason = f"DEV_BATCH_LIMIT_REACHED:{new_cells_executed}"
                elif campaign_deadline_epoch is not None and time.time() >= float(campaign_deadline_epoch):
                    watchdog_reason = "DEADLINE_REACHED"
                elif run_started_monotonic is not None and max_runtime_seconds is not None and (time.monotonic() - float(run_started_monotonic)) >= float(max_runtime_seconds):
                    watchdog_reason = f"TIME_BUDGET_REACHED:{int(max_runtime_seconds)}s"
                elif production_has_priority():
                    watchdog_reason = "PRODUCTION_PRIORITY"
                if watchdog_reason:
                    print(f"[{suite_name}] WATCHDOG PAUSE at case={idx} arm={arm}: {watchdog_reason} (saved={len(rows)})", flush=True)
                    _record_paused_state(
                        suite_name=suite_name,
                        batch_id=batch_id,
                        release=release,
                        provider=expected_provider,
                        model=expected_model,
                        stage=f"watchdog:{idx}:{arm}",
                        reason=watchdog_reason,
                        completed_cells=len(rows),
                        expected_cells=len(cases) * len(arm_specs),
                    )
                    return _summarize_and_persist(
                        suite_name=suite_name, batch_id=batch_id, release=release,
                        prereg_id=prereg_id, status="PAUSED_QUOTA", cases=cases,
                        arm_specs=arm_specs, expected_provider=expected_provider,
                        expected_model=expected_model, rows=rows, out_dir=out_dir,
                        extra_contrasts=extra_contrasts, pause_reason=watchdog_reason,
                        lineage_mode=lineage_mode,
                    )

                try:
                    run_row = diag._run_condition_on_cases(
                        condition=spec["condition"],
                        cases=[case],
                        batch_id=batch_id,
                        raw_original_experience=spec.get("raw_original_experience"),
                        adapted_strategy_ar=spec.get("adapted_strategy_ar", ""),
                        skill_texts=spec.get("skill_texts"),
                        reusable_tools=reusable_tools,
                        allow_tools=True,
                        index_offset=idx,
                        persistent_root=tool_store,
                        cross_employee_only=bool(spec.get("cross_employee_only")),
                        max_output_tokens=int(max_output_tokens),
                    )[0]
                except RuntimeError as exc:
                    err_txt = str(exc)
                    if err_txt.startswith("TRIAL_PAUSED/"):
                        run_row = {"ok": False, "error": err_txt, "receipts": []}
                    else:
                        raise

                if not run_row.get("ok") or not run_row.get("receipts"):
                    err = run_row.get("error") or "UNKNOWN_CELL_ERROR"
                    if is_quota_pause_error(err):
                        print(f"[{suite_name}] PAUSED_QUOTA at case={idx} arm={arm}: {err} (saved={len(rows)})", flush=True)
                        _record_paused_state(
                            suite_name=suite_name,
                            batch_id=batch_id,
                            release=release,
                            provider=expected_provider,
                            model=expected_model,
                            stage=f"cell:{idx}:{arm}",
                            reason=str(err),
                            completed_cells=len(rows),
                            expected_cells=len(cases) * len(arm_specs),
                        )
                        return _summarize_and_persist(
                            suite_name=suite_name, batch_id=batch_id, release=release,
                            prereg_id=prereg_id, status="PAUSED_QUOTA", cases=cases,
                            arm_specs=arm_specs, expected_provider=expected_provider,
                            expected_model=expected_model, rows=rows, out_dir=out_dir,
                            extra_contrasts=extra_contrasts, pause_reason=str(err),
                            lineage_mode=lineage_mode,
                        )
                    raise RuntimeError(f"CONF_CELL_INCOMPLETE:{suite_name}:{idx}:{arm}:{err}")

                if any(route != [expected_provider, expected_model] for route in run_row.get("routes") or []):
                    raise RuntimeError(f"CONF_ROUTE_DRIFT:{suite_name}:{idx}:{arm}:{run_row.get('routes')}")
                if len(run_row["receipts"]) != len(run_row.get("routes") or []) or not run_row.get("trace_id"):
                    raise RuntimeError(f"CONF_RECEIPT_TRACE_MISMATCH:{suite_name}:{idx}:{arm}")
                if seen_receipts.intersection(run_row["receipts"]):
                    raise RuntimeError(f"CONF_DUPLICATE_RECEIPT:{suite_name}:{idx}:{arm}")
                seen_receipts.update(run_row["receipts"])

                if spec.get("cross_employee_only"):
                    authors = run_row.get("retrieved_experience_authors") or []
                    if not run_row.get("retrieved_experience_ids"):
                        raise RuntimeError(f"CONF_SYNAPSE_EMPTY_RETRIEVAL:{suite_name}:{idx}:{arm}")
                    if any(a == "AGT-11" for a in authors):
                        raise RuntimeError(f"CONF_SYNAPSE_SELF_RETRIEVAL:{suite_name}:{idx}:{authors}")
                elif run_row.get("retrieved_experience_ids"):
                    raise RuntimeError(f"CONF_SYNAPSE_LEAK_ON_NON_SYNAPSE_ARM:{suite_name}:{idx}:{arm}")

                out_text = run_row.pop("output_text", "")
                if run_row.get("output_sha256") != diag._sha256(out_text) or run_row.get("case_sha256") != diag._sha256(case["prompt_ar"]):
                    raise RuntimeError(f"CONF_DIGEST_MISMATCH:{suite_name}:{idx}:{arm}")

                score = blind_score(out_text, active_rubric)
                score_reason = str(score.get("reason") or "")
                if score_reason in ("QURAN_API_VERIFY_FAILED", "MEASUREMENT_FAILED", "RENDER_FAILED") or score_reason.startswith("RENDER_ERROR"):
                    raise RuntimeError(f"CONF_EVALUATION_UNAVAILABLE:{suite_name}:{idx}:{arm}:{score_reason}")
                entry = {**run_row, "arm": arm, "release": release, "prereg_id": prereg_id, "score": score}
                rows.append(entry)
                obs_saved = diag._api("arena_cycle_record_audit", {
                    "audit_action": f"ARENA_CONF_OBS_{suite_name.upper()}_{idx}_{pos}",
                    "actor": "arena_runner",
                    "correlation_id": batch_id,
                    "detail": entry,
                })
                if not obs_saved.get("ok") or not obs_saved.get("audit_id"):
                    raise RuntimeError(f"CONF_OBS_PERSIST_FAILED:{suite_name}:{idx}:{arm}:{obs_saved}")
                new_cells_executed += 1
                print(
                    f"[{suite_name}] case={idx} arm={arm:18s} passed={score.get('passed')} "
                    f"tools={run_row.get('tools_executed')} ptools={len(run_row.get('persistent_tools_reused') or [])} "
                    f"reason={score.get('reason')}",
                    flush=True,
                )

        return _summarize_and_persist(
            suite_name=suite_name, batch_id=batch_id, release=release,
            prereg_id=prereg_id, status="CONFIRMATORY_COMPLETED", cases=cases,
            arm_specs=arm_specs, expected_provider=expected_provider,
            expected_model=expected_model, rows=rows, out_dir=out_dir,
            extra_contrasts=extra_contrasts, lineage_mode=lineage_mode,
        )
    finally:
        if prev_pin is None:
            os.environ.pop("ARENA_PINNED_WORKERS_AI_MODEL", None)
        else:
            os.environ["ARENA_PINNED_WORKERS_AI_MODEL"] = prev_pin
        if prev_gem is None:
            os.environ.pop("ARENA_PINNED_GEMINI_MODEL", None)
        else:
            os.environ["ARENA_PINNED_GEMINI_MODEL"] = prev_gem
        if prev_req is None:
            os.environ.pop("ARENA_REQUIRE_COMPLETE", None)
        else:
            os.environ["ARENA_REQUIRE_COMPLETE"] = prev_req


def _author_procedural_fractal_skills(
    batch_id: str,
    pinned_model: str,
    *,
    pinned_gemini_model: str = "",
    factual_evidence: list[dict[str, Any]] | None = None,
    existing_skills: list[dict[str, Any]] | None = None,
) -> tuple[str, str, str, dict[str, Any]]:
    """Autonomous employee-led FRACTAL skill discovery & composition (zero Codex topic prescription):
    1. Present neutral factual Arena evidence to independent employees (AGT-04, AGT-05, AGT-03) so each
       decides its own domain & procedural skill from observed evidence.
    2. Present the full authored candidate catalog to AGT-11 so AGT-11 independently selects which 2 skills
       to combine and authors the composed procedure (no hardcoded pair or topic assignment)."""
    ev_digest = [
        {
            "id": e.get("id"),
            "source_type": e.get("source_type"),
            "metric_name": e.get("metric_name"),
            "metric_value": e.get("metric_value"),
            "sample_size": e.get("sample_size"),
        }
        for e in (factual_evidence or [])[:12]
    ]
    catalog: list[dict[str, Any]] = []
    # Include existing verified/candidate skills from D1 that already carry non-empty procedural bodies
    for row in (existing_skills or []):
        txt, has_proc = diag._format_procedural_skill(row)
        if has_proc and len(txt) >= 30:
            catalog.append({
                "skill_id": str(row.get("id") or ""),
                "author_agent_id": str(row.get("owner_agent_id") or row.get("author_agent_id") or "D1_CATALOG"),
                "procedure_ar": txt,
                "source": "existing_d1_skill",
            })

    # Invite independent specialists to inspect the neutral evidence log and author skills if useful
    for emp_id in ("AGT-04", "AGT-05", "AGT-03"):
        res = diag._api("arena_autonomous_adapt", {
            "employee_id": emp_id,
            "mode": "fractal_skill_authoring",
            "prior_failures": [],
            "current_context": {
                "channel_id": "tamanina_space",
                "observed_arena_evidence": ev_digest,
                "existing_catalog_titles": [c["skill_id"] for c in catalog],
            },
            "correlation_id": f"{batch_id}-skill-{emp_id}",
            **({"pinned_workers_ai_model": pinned_model} if pinned_model else {}),
            **({"pinned_gemini_model": pinned_gemini_model} if pinned_gemini_model else {}),
        })
        if not res.get("ok"):
            err = res.get("detail") or res.get("code") or ""
            if is_quota_pause_error(err):
                raise RuntimeError(f"FRACTAL_AUTHORING_UNAVAILABLE:{err}")
            continue
        proc_txt = str(res.get("adapted_strategy_ar") or "").strip()
        if proc_txt:
            catalog.append({
                "skill_id": f"{emp_id}_SKILL_{len(catalog) + 1}",
                "author_agent_id": emp_id,
                "procedure_ar": proc_txt,
                "receipt": res.get("receipt"),
                "skill_candidate": res.get("skill_candidate"),
                "source": "autonomous_authoring",
            })

    if len(catalog) < 2:
        raise RuntimeError(f"FRACTAL_INSUFFICIENT_AUTONOMOUS_SKILLS:count={len(catalog)}")

    # AGT-11 independently inspects the FULL catalog, selects two distinct skills (selected_skill_ids), and composes them
    comp = diag._api("arena_autonomous_adapt", {
        "employee_id": "AGT-11",
        "mode": "fractal_composition_adaptation",
        "prior_failures": [],
        "current_context": {
            "channel_id": "tamanina_space",
            "available_skills_catalog": [
                {"skill_id": c["skill_id"], "author_agent_id": c["author_agent_id"], "procedure_ar": c["procedure_ar"]}
                for c in catalog
            ],
            "selection_instruction": (
                "افحص فهرس المهارات بموضوعية: إذا كان دمج مهارتين يحقق قيمة إضافية حقيقية فضع "
                "compose_decision='COMPOSE' وحدد معرفي المهارتين المختلفتين صراحة في selected_skill_ids "
                "واكتب الإجراء المركب في adapted_strategy_ar؛ وإذا كان التركيب غير مبرر أو يسبب تداخلاً "
                "فضع compose_decision='REJECT' وselected_skill_ids=[] واشرح السبب في diagnosis_ar."
            ),
        },
        "correlation_id": f"{batch_id}-compose-AGT11",
        **({"pinned_workers_ai_model": pinned_model} if pinned_model else {}),
        **({"pinned_gemini_model": pinned_gemini_model} if pinned_gemini_model else {}),
    })
    if not comp.get("ok"):
        raise RuntimeError(f"FRACTAL_COMPOSITION_UNAVAILABLE:{comp.get('detail') or comp.get('code')}")

    # Respect autonomous employee rejection when composition is unjustified (Section 06 / F-01)
    if comp.get("declined") is True or str(comp.get("compose_decision") or "").upper() == "REJECT":
        return "", "", "", {
            "compose_decision": "REJECT",
            "declined": True,
            "diagnosis_ar": str(comp.get("diagnosis_ar") or ""),
            "catalog_size": len(catalog),
            "composition_receipt": comp.get("receipt"),
        }

    if not comp.get("adapted_strategy_ar"):
        raise RuntimeError(f"FRACTAL_COMPOSITION_UNAVAILABLE:{comp.get('detail') or comp.get('code')}")

    # Strict autonomous selection: require structured selected_skill_ids ONLY (ZERO fallback, ZERO diagnosis_ar scraping!)
    catalog_by_id = {c["skill_id"]: c for c in catalog if c.get("skill_id")}
    explicit_ids: list[str] = []
    raw_selected = comp.get("selected_skill_ids")
    if isinstance(raw_selected, list):
        for sid in raw_selected:
            clean_sid = str(sid or "").strip()
            if clean_sid in catalog_by_id and clean_sid not in explicit_ids:
                explicit_ids.append(clean_sid)
    if len(explicit_ids) < 2:
        raise RuntimeError(
            f"FRACTAL_AUTONOMOUS_SELECTION_UNCONFIRMED:selected={explicit_ids}:catalog={[c['skill_id'] for c in catalog]}"
        )
    chosen_a, chosen_b = catalog_by_id[explicit_ids[0]], catalog_by_id[explicit_ids[1]]

    return chosen_a["procedure_ar"], chosen_b["procedure_ar"], str(comp["adapted_strategy_ar"]).strip(), {
        "compose_decision": "COMPOSE",
        "declined": False,
        "selection_mode": "structured_selected_skill_ids",
        "catalog_size": len(catalog),
        "skill_a_id": chosen_a["skill_id"],
        "skill_a_author": chosen_a["author_agent_id"],
        "skill_a_receipt": chosen_a.get("receipt"),
        "skill_a_node": chosen_a.get("skill_candidate"),
        "skill_b_id": chosen_b["skill_id"],
        "skill_b_author": chosen_b["author_agent_id"],
        "skill_b_receipt": chosen_b.get("receipt"),
        "skill_b_node": chosen_b.get("skill_candidate"),
        "composition_receipt": comp.get("receipt"),
    }


def _extract_factual_failure_summary(audit_report: dict[str, Any], cohort_id: str, model_id: str) -> dict[str, Any]:
    """Compute prior failure statistics dynamically from persisted Arena audit report (zero hardcoded counts)."""
    rows = audit_report.get("rows") or []
    if not rows:
        for phase_key in ("phase2_causal_synapse", "phase4_fractal_composition"):
            phase = audit_report.get(phase_key) or {}
            if isinstance(phase, dict):
                for arm_info in phase.values():
                    if isinstance(arm_info, dict) and isinstance(arm_info.get("case_details"), list):
                        rows.extend(arm_info["case_details"])
    passed_cells = sum(
        1 for r in rows
        if ((r.get("passed") if "passed" in r else (r.get("score") or {}).get("passed")) is True)
    )
    quran_ok = sum(
        1 for r in rows
        for t, ok in zip(r.get("tools_executed") or [], r.get("tool_success") or [])
        if t == "quran_ayah_lookup" and ok is True
    )
    ptool_reuses = sum(len(r.get("persistent_tools_reused") or []) for r in rows)
    reason_counts: dict[str, int] = {}
    for r in rows:
        passed = r.get("passed") if "passed" in r else (r.get("score") or {}).get("passed")
        reason = r.get("reason") if "reason" in r else (r.get("score") or {}).get("reason")
        if passed is not True and reason:
            reason_counts[str(reason)] = reason_counts.get(str(reason), 0) + 1
    top_reasons = [k for k, _ in sorted(reason_counts.items(), key=lambda kv: -kv[1])[:4]]
    return {
        "cohort": cohort_id,
        "model": model_id,
        "completed_cells": len(rows),
        "passed_cells": passed_cells,
        "quran_lookups_ok": quran_ok,
        "persistent_tool_reuses": ptool_reuses,
        "main_failures": top_reasons,
    }


def validate_requested_suites(suites_req: list[str]) -> list[str]:
    clean = [s.strip() for s in suites_req if s and s.strip()]
    if not clean:
        raise RuntimeError("EMPTY_CONFIRMATORY_SUITES_LIST")
    unknown = [s for s in clean if s not in SUPPORTED_CONFIRMATORY_SUITES]
    if unknown:
        raise RuntimeError(f"UNKNOWN_OR_UNIMPLEMENTED_CONFIRMATORY_SUITE:{unknown}:supported={sorted(SUPPORTED_CONFIRMATORY_SUITES)}")
    # Reject conflicting n8 + n16 pairs in the same run
    for base in ("synapse_causal", "portability_meta", "fractal_procedural"):
        if f"{base}_n8" in clean and f"{base}_n16" in clean:
            raise RuntimeError(f"CONFLICTING_N8_AND_N16_SUITE_REQUEST:{base}")
    return clean


def _ensure_holdout_batch_claimed(release: str, batch_tag: str, cases: list[dict[str, str]], probe_batch_ids: list[str]) -> dict[str, Any]:
    for bid in probe_batch_ids:
        st = diag._api("arena_confirmatory_state", {"batch_id": bid})
        if st.get("ok") and isinstance(st.get("prereg"), dict) and st["prereg"].get("protocol", {}).get("release") == release:
            return {"claim_ok": True, "resumed_from_prereg": st["prereg"]["audit_id"]}
        if st.get("ok") and isinstance(st.get("paused"), dict) and st["paused"].get("release") == release:
            return {"claim_ok": True, "resumed_from_paused": st["paused"]["audit_id"]}
    claim_info = _claim_holdouts(release, batch_tag, cases)
    if not claim_info["claim_ok"]:
        raise RuntimeError(f"HOLDOUT_CLAIM_FAILED:{batch_tag}:{claim_info}")
    return claim_info


def main() -> int:
    release = (os.getenv("GITHUB_SHA") or "").strip()
    if not diag.BRIDGE_KEY or not release:
        print("ERROR: STUDIO_BRIDGE_KEY and GITHUB_SHA are required", file=sys.stderr)
        return 1

    batch_id_active = (os.getenv("ARENA_CONF_BATCH_ID") or CONF_BATCH_ID).strip()
    suites_req = validate_requested_suites(
        (os.getenv("ARENA_CONF_SUITES") or "synapse_causal_n16,portability_meta_n16,fractal_procedural_n16,creative_motion_n16").split(",")
    )
    out_dir = Path(os.getenv("ARENA_CONF_OUT_DIR") or "confirmatory_out")
    out_dir.mkdir(parents=True, exist_ok=True)

    # Select holdout bank cleanly: V5 uses HOLDOUT_THEMES_V5_64; V4 uses HOLDOUT_THEMES_V4_64 (both 4x16 disjoint!)
    run_started_mono = time.monotonic()
    max_runtime_minutes = float(os.getenv("ARENA_MAX_RUNTIME_MINUTES") or "300")
    max_runtime_seconds = max(60.0, max_runtime_minutes * 60.0)
    deadline_raw = (os.getenv("ARENA_CAMPAIGN_DEADLINE_UTC") or "").strip()
    campaign_deadline_epoch = None
    if deadline_raw:
        try:
            campaign_deadline_epoch = datetime.fromisoformat(deadline_raw.replace("Z", "+00:00")).timestamp()
        except ValueError:
            campaign_deadline_epoch = None
    dev_batch_raw = (os.getenv("ARENA_DEV_BATCH_MAX_CELLS") or "").strip()
    dev_batch_max_cells = int(dev_batch_raw) if dev_batch_raw.isdigit() and int(dev_batch_raw) > 0 else None

    b_up = batch_id_active.upper()
    use_v5_conf_bank = "-V5-CONF" in b_up or "_V5_CONF" in b_up
    use_v5_bank = use_v5_conf_bank or ("-V5" in b_up or "_V5" in b_up)
    use_v4_bank = (not use_v5_bank) and ("-V4" in b_up or "_V4" in b_up or "creative_motion_n16" in suites_req or (
        "synapse_causal_n16" in suites_req and "portability_meta_n16" in suites_req
    ))
    use_v3_bank = (not use_v5_bank) and (not use_v4_bank) and ("-V3" in b_up or "_V3" in b_up)
    use_v2_bank = (not use_v5_bank) and (not use_v4_bank) and (not use_v3_bank) and any(s.endswith("_n16") or "_v2" in s for s in suites_req)

    if use_v5_conf_bank:
        syn_cases_16 = build_disjoint_cases(batch_id_active, HOLDOUT_THEMES_V5_CONF_64[0:16])
        fra_cases_16 = build_disjoint_cases(batch_id_active, HOLDOUT_THEMES_V5_CONF_64[16:32])
        port_cases_16 = build_disjoint_cases(batch_id_active, HOLDOUT_THEMES_V5_CONF_64[32:48])
        mot_cases_16 = build_motion_board_cases(batch_id_active, HOLDOUT_THEMES_V5_CONF_64[48:64], v5_strict=True)
        extra_forbid = [
            theme for _, theme in (
                HOLDOUT_THEMES_32 + HOLDOUT_THEMES_V2_32 + HOLDOUT_THEMES_V3_32 + HOLDOUT_THEMES_V4_64 + HOLDOUT_THEMES_V5_64
            )
        ]
        verify_disjoint_from_historical(
            syn_cases_16 + fra_cases_16 + port_cases_16 + mot_cases_16,
            extra_forbidden_themes=extra_forbid,
            check_semantic=True,
        )
        all_cases_32 = syn_cases_16 + fra_cases_16
    elif use_v5_bank:
        syn_cases_16 = build_disjoint_cases(batch_id_active, HOLDOUT_THEMES_V5_64[0:16])
        fra_cases_16 = build_disjoint_cases(batch_id_active, HOLDOUT_THEMES_V5_64[16:32])
        port_cases_16 = build_disjoint_cases(batch_id_active, HOLDOUT_THEMES_V5_64[32:48])
        mot_cases_16 = build_motion_board_cases(batch_id_active, HOLDOUT_THEMES_V5_64[48:64], v5_strict=True)
        extra_forbid = [
            theme for _, theme in (
                HOLDOUT_THEMES_32 + HOLDOUT_THEMES_V2_32 + HOLDOUT_THEMES_V3_32 + HOLDOUT_THEMES_V4_64
            )
        ]
        verify_disjoint_from_historical(
            syn_cases_16 + fra_cases_16 + port_cases_16 + mot_cases_16,
            extra_forbidden_themes=extra_forbid,
            check_semantic=True,
        )
        all_cases_32 = syn_cases_16 + fra_cases_16
    elif use_v4_bank:
        syn_cases_16 = build_disjoint_cases(batch_id_active, HOLDOUT_THEMES_V4_64[0:16])
        fra_cases_16 = build_disjoint_cases(batch_id_active, HOLDOUT_THEMES_V4_64[16:32])
        port_cases_16 = build_disjoint_cases(batch_id_active, HOLDOUT_THEMES_V4_64[32:48])
        mot_cases_16 = build_motion_board_cases(batch_id_active, HOLDOUT_THEMES_V4_64[48:64])
        extra_forbid = [theme for _, theme in HOLDOUT_THEMES_32 + HOLDOUT_THEMES_V2_32 + HOLDOUT_THEMES_V3_32]
        verify_disjoint_from_historical(
            syn_cases_16 + fra_cases_16 + port_cases_16 + mot_cases_16,
            extra_forbidden_themes=extra_forbid,
            check_semantic=True,
        )
        all_cases_32 = syn_cases_16 + fra_cases_16
    elif use_v3_bank:
        all_cases_32 = build_disjoint_cases(batch_id_active, HOLDOUT_THEMES_V3_32)
        extra_forbid = [theme for _, theme in HOLDOUT_THEMES_32 + HOLDOUT_THEMES_V2_32]
        verify_disjoint_from_historical(all_cases_32, extra_forbidden_themes=extra_forbid)
        syn_cases_16 = all_cases_32[0:16]
        fra_cases_16 = all_cases_32[16:32]
        port_cases_16 = all_cases_32[0:16]
        mot_cases_16 = []
    elif use_v2_bank:
        all_cases_32 = build_disjoint_cases(batch_id_active, HOLDOUT_THEMES_V2_32)
        extra_forbid = [theme for _, theme in HOLDOUT_THEMES_32]
        verify_disjoint_from_historical(all_cases_32, extra_forbidden_themes=extra_forbid)
        syn_cases_16 = all_cases_32[0:16]
        fra_cases_16 = all_cases_32[16:32]
        port_cases_16 = all_cases_32[0:16]
        mot_cases_16 = []
    else:
        all_cases_32 = build_disjoint_cases(batch_id_active, HOLDOUT_THEMES_32)
        verify_disjoint_from_historical(all_cases_32)
        syn_cases_16 = all_cases_32[0:16]
        fra_cases_16 = all_cases_32[16:32]
        port_cases_16 = all_cases_32[0:16]
        mot_cases_16 = []

    # Claim each requested suite's exclusive 16-case holdout bank independently (zero cross-suite holdout sharing!)
    claims: dict[str, Any] = {}
    if use_v5_bank or use_v4_bank:
        if "synapse_causal_n16" in suites_req or "synapse_causal_n8" in suites_req:
            claims["synapse_16"] = _ensure_holdout_batch_claimed(
                release, f"{batch_id_active}-SYN16", syn_cases_16, [f"{batch_id_active}-SYN16", f"{batch_id_active}-SYN"],
            )
            print(f"[HOLDOUT_CLAIM_SYN16] {json.dumps(claims['synapse_16'])}", flush=True)
        if "fractal_procedural_n16" in suites_req or "fractal_procedural_n8" in suites_req:
            claims["fractal_16"] = _ensure_holdout_batch_claimed(
                release, f"{batch_id_active}-FRA16", fra_cases_16, [f"{batch_id_active}-FRA16", f"{batch_id_active}-FRA"],
            )
            print(f"[HOLDOUT_CLAIM_FRA16] {json.dumps(claims['fractal_16'])}", flush=True)
        if "portability_meta_n16" in suites_req or "portability_meta_n8" in suites_req:
            claims["portability_16"] = _ensure_holdout_batch_claimed(
                release, f"{batch_id_active}-PORT16", port_cases_16, [f"{batch_id_active}-PORT16", f"{batch_id_active}-PORT"],
            )
            print(f"[HOLDOUT_CLAIM_PORT16] {json.dumps(claims['portability_16'])}", flush=True)
        if "creative_motion_n16" in suites_req:
            claims["motion_16"] = _ensure_holdout_batch_claimed(
                release, f"{batch_id_active}-MOT16", mot_cases_16, [f"{batch_id_active}-MOT16"],
            )
            print(f"[HOLDOUT_CLAIM_MOT16] {json.dumps(claims['motion_16'])}", flush=True)
    else:
        if any(s in suites_req for s in ("synapse_causal_n8", "portability_meta_n8", "synapse_causal_n16", "portability_meta_n16")):
            claims["batch_a_16"] = _ensure_holdout_batch_claimed(
                release, f"{batch_id_active}-A16", all_cases_32[:16],
                [f"{batch_id_active}-SYN", f"{batch_id_active}-PORT", f"{batch_id_active}-SYN16", f"{batch_id_active}-PORT16"],
            )
            print(f"[HOLDOUT_CLAIM_A16] {json.dumps(claims['batch_a_16'])}", flush=True)
        if any(s in suites_req for s in ("fractal_procedural_n8", "reverse_portability_n8", "fractal_procedural_n16")):
            claims["batch_b_16"] = _ensure_holdout_batch_claimed(
                release, f"{batch_id_active}-B16", all_cases_32[16:32],
                [f"{batch_id_active}-FRA", f"{batch_id_active}-RPORT", f"{batch_id_active}-FRA16"],
            )
            print(f"[HOLDOUT_CLAIM_B16] {json.dumps(claims['batch_b_16'])}", flush=True)

    tool_store = out_dir / "reloaded_tools" / batch_id_active
    tool_store.mkdir(parents=True, exist_ok=True)
    reusable_tools = diag._load_baseline_reusable_tools(tool_store)
    print(f"[TOOLS] valid_reloaded={len(reusable_tools)} names={[t['tool_name'] for t in reusable_tools]}", flush=True)

    # Load verified audited source experiences & strategies strictly from Arena D1 (zero Codex text)
    ds_inputs = diag._api("arena_diagnostic_inputs", {"resume_id": "OMG-AUD-F30F06A4"})
    gpt_inputs = diag._api("arena_diagnostic_inputs", {"resume_id": "OMG-AUD-CD236F3B"})
    if not ds_inputs.get("ok") or not gpt_inputs.get("ok"):
        raise RuntimeError("MISSING_AUDITED_SOURCE_COHORTS")
    raw_ab = [row for row in (ds_inputs.get("evidence") or []) if row.get("source_type") == "arena_real_artifact_ab_experiment"]
    if not raw_ab:
        raise RuntimeError("MISSING_VERIFIED_AB_EVIDENCE")
    ds_strategy = ((ds_inputs.get("resume") or {}).get("report") or {}).get("phase3_autonomous_adaptation", {}).get("adapted_strategy_ar", "")
    gpt_prev_strategy = ((gpt_inputs.get("resume") or {}).get("report") or {}).get("phase3_autonomous_adaptation", {}).get("adapted_strategy_ar", "")
    if not ds_strategy or not gpt_prev_strategy:
        raise RuntimeError("MISSING_AUDITED_STRATEGIES")

    summary: dict[str, Any] = {
        "batch": batch_id_active,
        "release": release,
        "dispatch_class": os.getenv("ARENA_DISPATCH_CLASS") or "LOCAL_OR_MANUAL",
        "holdout_bank": "HOLDOUT_THEMES_V5_CONF_64" if use_v5_conf_bank else ("HOLDOUT_THEMES_V5_64" if use_v5_bank else ("HOLDOUT_THEMES_V4_64" if use_v4_bank else ("HOLDOUT_THEMES_V3_32" if use_v3_bank else ("HOLDOUT_THEMES_V2_32" if use_v2_bank else "HOLDOUT_THEMES_32")))),
        "holdout_claims": claims,
        "execution_manifest": {
            "batch_id": batch_id_active,
            "suites": suites_req,
            "max_calls_per_cell": 3,
            "max_runtime_minutes": max_runtime_minutes,
            "campaign_deadline_utc": deadline_raw or None,
            "dev_batch_max_cells": dev_batch_max_cells,
            "zero_paid_spend_enforced": True,
            "v4_observations_pooled": False,
        },
        "suites": {},
    }
    watchdog_kwargs = {
        "run_started_monotonic": run_started_mono,
        "max_runtime_seconds": max_runtime_seconds,
        "campaign_deadline_epoch": campaign_deadline_epoch,
        "dev_batch_max_cells": dev_batch_max_cells,
    }

    if "synapse_causal_n8" in suites_req:
        s1 = _run_suite(
            suite_name="synapse_causal_n8",
            batch_id=f"{batch_id_active}-SYN",
            release=release,
            cases=all_cases_32[0:8],
            arm_specs=[
                {"arm": "A_BASELINE", "condition": "A_CONF_BASELINE"},
                {"arm": "B_DIRECT_RAW", "condition": "B_DIRECT_CONF", "raw_original_experience": raw_ab[0]},
                {"arm": "C_SYNAPSE_XEMP", "condition": "C_SYNAPSE_CONF", "cross_employee_only": True},
                {"arm": "D_ADAPT_WITHDRAW", "condition": "D_CONF_ADAPT", "adapted_strategy_ar": ds_strategy},
            ],
            pinned_model="",
            expected_provider="sandbase_deepseek_free",
            expected_model="deepseek/deepseek-v4.1-flash:free",
            reusable_tools=reusable_tools,
            tool_store=tool_store,
            out_dir=out_dir,
            extra_contrasts=[("C_SYNAPSE_XEMP", "B_DIRECT_RAW"), ("D_ADAPT_WITHDRAW", "C_SYNAPSE_XEMP")],
        )
        summary["suites"]["synapse_causal_n8"] = {
            "status": s1["status"],
            "lineage_mode": s1.get("lineage_mode"),
            "completed_cells": s1["completed_cells"],
            "expected_cells": s1["expected_cells"],
            "pause_reason": s1.get("pause_reason"),
            "arm_summary": s1["arm_summary"],
            "paired_contrasts": s1["paired_contrasts"],
            "turn_ledger": s1["turn_ledger"],
        }

    if "portability_meta_n8" in suites_req or "portability_meta_n16" in suites_req:
        is_n16 = "portability_meta_n16" in suites_req
        sname = "portability_meta_n16" if is_n16 else "portability_meta_n8"
        port_batch = f"{batch_id_active}-PORT16" if is_n16 else f"{batch_id_active}-PORT"
        port_prov, port_mod, port_pin, port_gem = _resolve_cohort_target(
            os.getenv("ARENA_PORTABILITY_PINNED_MODEL") or "",
            GPT_OSS_MODEL,
        )
        port_cases = port_cases_16 if is_n16 else all_cases_32[8:16]
        port_rubric = STRICT_NO_DEFAULT_RUBRIC if is_n16 else diag.PREREGISTERED_RUBRIC
        port_state = diag._api("arena_confirmatory_state", {"batch_id": port_batch})
        saved_meta = port_state.get("meta") if port_state.get("ok") else None
        if isinstance(saved_meta, dict) and saved_meta.get("revised_strategy_ar"):
            if saved_meta.get("release") and saved_meta.get("release") != release:
                raise RuntimeError(f"CONF_META_RELEASE_MISMATCH:{sname}:saved={saved_meta.get('release')}:current={release}")
            if saved_meta.get("model") and saved_meta.get("model") != port_mod:
                raise RuntimeError(f"CONF_META_MODEL_MISMATCH:{sname}:saved={saved_meta.get('model')}:current={port_mod}")
            rev = {"ok": True, "adapted_strategy_ar": saved_meta["revised_strategy_ar"], "receipt": saved_meta.get("receipt")}
        else:
            prior_report = (gpt_inputs.get("resume") or {}).get("report") or {}
            factual_fail = _extract_factual_failure_summary(prior_report, "OMG-AUD-CD236F3B", port_mod)
            rev = diag._api("arena_autonomous_adapt", {
                "employee_id": "AGT-11",
                "mode": "confirmatory_meta_review",
                "prior_failures": [factual_fail],
                "current_context": {"prior_strategy": gpt_prev_strategy},
                "correlation_id": f"{port_batch}-meta-review",
                **({"pinned_workers_ai_model": port_pin} if port_pin else {}),
                **({"pinned_gemini_model": port_gem} if port_gem else {}),
            })
            if rev.get("ok") and rev.get("adapted_strategy_ar"):
                meta_saved = diag._api("arena_cycle_record_audit", {
                    "audit_action": f"ARENA_CONF_META_{sname.upper()}",
                    "actor": "arena_runner",
                    "correlation_id": port_batch,
                    "detail": {
                        "release": release,
                        "provider": port_prov,
                        "model": port_mod,
                        "revised_strategy_ar": rev["adapted_strategy_ar"],
                        "receipt": rev.get("receipt"),
                        "factual_input": factual_fail,
                    },
                })
                if not meta_saved.get("ok"):
                    raise RuntimeError(f"CONF_META_PERSIST_FAILED:{sname}")
        if not rev.get("ok") or not rev.get("adapted_strategy_ar"):
            err = rev.get("detail") or rev.get("code")
            if is_quota_pause_error(err):
                _record_paused_state(
                    suite_name=sname,
                    batch_id=port_batch,
                    base_batch_id=batch_id_active,
                    release=release,
                    provider=port_prov,
                    model=port_mod,
                    stage="meta_review",
                    reason=str(err),
                    completed_cells=0,
                    expected_cells=len(port_cases) * 4,
                )
                summary["suites"][sname] = {"status": "PAUSED_QUOTA", "pause_reason": str(err)}
            else:
                raise RuntimeError(f"MISSING_REVISED_STRATEGY:{err}")
        else:
            s2 = _run_suite(
                suite_name=sname,
                batch_id=port_batch,
                release=release,
                cases=port_cases,
                arm_specs=[
                    {"arm": "empty", "condition": "P0_EMPTY"},
                    {"arm": "previous", "condition": "P1_PREV", "adapted_strategy_ar": gpt_prev_strategy},
                    {"arm": "revised", "condition": "P2_REV", "adapted_strategy_ar": rev["adapted_strategy_ar"]},
                    {"arm": "portable", "condition": "P3_PORT", "adapted_strategy_ar": ds_strategy},
                ],
                pinned_model=port_pin,
                pinned_gemini_model=port_gem,
                expected_provider=port_prov,
                expected_model=port_mod,
                reusable_tools=reusable_tools,
                tool_store=tool_store,
                out_dir=out_dir,
                extra_contrasts=[("revised", "previous"), ("portable", "previous")],
                rubric=port_rubric,
                max_output_tokens=4096 if is_n16 else 2048,
                **watchdog_kwargs,
            )
            summary["suites"][sname] = {
                "status": s2["status"],
                "finite_verdict": s2.get("finite_verdict"),
                "lineage_mode": s2.get("lineage_mode"),
                "completed_cells": s2["completed_cells"],
                "expected_cells": s2["expected_cells"],
                "pause_reason": s2.get("pause_reason"),
                "meta_review_receipt": rev.get("receipt"),
                "arm_summary": s2["arm_summary"],
                "paired_contrasts": s2["paired_contrasts"],
                "turn_ledger": s2["turn_ledger"],
            }

    if "synapse_causal_n16" in suites_req:
        syn_prov, syn_mod, syn_pin, syn_gem = _resolve_cohort_target(
            os.getenv("ARENA_SYNAPSE_PINNED_MODEL") or "",
            DEEPSEEK_FREE_MODEL if use_v5_bank else GEMMA4_MODEL,
        )
        s1_16 = _run_suite(
            suite_name="synapse_causal_n16",
            batch_id=f"{batch_id_active}-SYN16",
            release=release,
            cases=syn_cases_16,
            arm_specs=[
                {"arm": "A_BASELINE", "condition": "A_CONF_BASELINE"},
                {"arm": "B_DIRECT_RAW", "condition": "B_DIRECT_CONF", "raw_original_experience": raw_ab[0]},
                {"arm": "C_SYNAPSE_XEMP", "condition": "C_SYNAPSE_CONF", "cross_employee_only": True},
                {"arm": "D_ADAPT_WITHDRAW", "condition": "D_CONF_ADAPT", "adapted_strategy_ar": ds_strategy},
            ],
            pinned_model=syn_pin,
            pinned_gemini_model=syn_gem,
            expected_provider=syn_prov,
            expected_model=syn_mod,
            reusable_tools=reusable_tools,
            tool_store=tool_store,
            out_dir=out_dir,
            extra_contrasts=[("C_SYNAPSE_XEMP", "B_DIRECT_RAW"), ("D_ADAPT_WITHDRAW", "C_SYNAPSE_XEMP")],
            rubric=STRICT_NO_DEFAULT_RUBRIC,
            max_output_tokens=4096,
            **watchdog_kwargs,
        )
        summary["suites"]["synapse_causal_n16"] = {
            "status": s1_16["status"],
            "finite_verdict": s1_16.get("finite_verdict"),
            "lineage_mode": s1_16.get("lineage_mode"),
            "completed_cells": s1_16["completed_cells"],
            "expected_cells": s1_16["expected_cells"],
            "pause_reason": s1_16.get("pause_reason"),
            "arm_summary": s1_16["arm_summary"],
            "paired_contrasts": s1_16["paired_contrasts"],
            "turn_ledger": s1_16["turn_ledger"],
        }

    if "fractal_procedural_n8" in suites_req or "fractal_procedural_n16" in suites_req:
        is_f16 = "fractal_procedural_n16" in suites_req
        fname = "fractal_procedural_n16" if is_f16 else "fractal_procedural_n8"
        fra_batch = f"{batch_id_active}-FRA16" if is_f16 else f"{batch_id_active}-FRA"
        fra_default = DEEPSEEK_FREE_MODEL if (use_v5_bank or not is_f16) else GEMMA4_MODEL
        fra_prov, fra_mod, fra_pin, fra_gem = _resolve_cohort_target(
            os.getenv("ARENA_FRACTAL_PINNED_MODEL") or "",
            fra_default,
        )
        fra_cases = fra_cases_16 if is_f16 else all_cases_32[16:24]
        fra_rubric = STRICT_NO_DEFAULT_RUBRIC if is_f16 else diag.PREREGISTERED_RUBRIC
        try:
            fra_state = diag._api("arena_confirmatory_state", {"batch_id": fra_batch})
            saved_fra = fra_state.get("fractal") if fra_state.get("ok") else None
            if isinstance(saved_fra, dict) and (saved_fra.get("declined") is True or (saved_fra.get("skill_a") and saved_fra.get("skill_b") and saved_fra.get("skill_comp"))):
                if saved_fra.get("release") and saved_fra.get("release") != release:
                    raise RuntimeError(f"CONF_FRACTAL_RELEASE_MISMATCH:{fname}:saved={saved_fra.get('release')}:current={release}")
                if saved_fra.get("model") and saved_fra.get("model") != fra_mod:
                    raise RuntimeError(f"CONF_FRACTAL_MODEL_MISMATCH:{fname}:saved={saved_fra.get('model')}:current={fra_mod}")
                skill_a = saved_fra.get("skill_a") or ""
                skill_b = saved_fra.get("skill_b") or ""
                skill_comp = saved_fra.get("skill_comp") or ""
                authoring = saved_fra.get("authoring") or {"declined": bool(saved_fra.get("declined"))}
            else:
                skill_a, skill_b, skill_comp, authoring = _author_procedural_fractal_skills(
                    fra_batch,
                    fra_pin,
                    pinned_gemini_model=fra_gem,
                    factual_evidence=ds_inputs.get("evidence") or [],
                    existing_skills=ds_inputs.get("skills") or [],
                )
                fra_saved = diag._api("arena_cycle_record_audit", {
                    "audit_action": f"ARENA_CONF_FRACTAL_{fname.upper()}",
                    "actor": "arena_runner",
                    "correlation_id": fra_batch,
                    "detail": {
                        "release": release,
                        "provider": fra_prov,
                        "model": fra_mod,
                        "declined": bool(authoring.get("declined")),
                        "skill_a": skill_a,
                        "skill_b": skill_b,
                        "skill_comp": skill_comp,
                        "authoring": authoring,
                    },
                })
                if not fra_saved.get("ok"):
                    raise RuntimeError(f"CONF_FRACTAL_PERSIST_FAILED:{fname}")

            if authoring.get("declined") is True:
                rej_report = {
                    "suite": fname,
                    "batch_id": fra_batch,
                    "release": release,
                    "status": "AUTONOMOUSLY_REJECTED",
                    "authoring": authoring,
                    "completed_cells": 0,
                    "expected_cells": len(fra_cases) * 5,
                }
                diag._api("arena_cycle_record_audit", {
                    "audit_action": f"ARENA_CONF_REPORT_{fname.upper()}",
                    "actor": "arena_runner",
                    "correlation_id": fra_batch,
                    "detail": rej_report,
                })
                (out_dir / f"{fname}_report.json").write_text(json.dumps(rej_report, ensure_ascii=False, indent=2), encoding="utf-8")
                summary["suites"][fname] = rej_report
            else:
                s3 = _run_suite(
                    suite_name=fname,
                    batch_id=fra_batch,
                    release=release,
                    cases=fra_cases,
                    arm_specs=[
                        {"arm": "F0_BASELINE", "condition": "F0_CONF_BASE"},
                        {"arm": "F1_SKILL_A", "condition": "F1_CONF_SKILLA", "skill_texts": [skill_a]},
                        {"arm": "F2_SKILL_B", "condition": "F2_CONF_SKILLB", "skill_texts": [skill_b]},
                        {"arm": "F3_RAW_AB", "condition": "F3_CONF_RAWAB", "skill_texts": [skill_a, skill_b]},
                        {"arm": "F4_COMPOSED", "condition": "F4_CONF_COMP", "skill_texts": [skill_comp]},
                    ],
                    pinned_model=fra_pin,
                    pinned_gemini_model=fra_gem,
                    expected_provider=fra_prov,
                    expected_model=fra_mod,
                    reusable_tools=reusable_tools,
                    tool_store=tool_store,
                    out_dir=out_dir,
                    extra_contrasts=[
                        ("F4_COMPOSED", "F1_SKILL_A"),
                        ("F4_COMPOSED", "F2_SKILL_B"),
                        ("F4_COMPOSED", "F3_RAW_AB"),
                    ],
                    rubric=fra_rubric,
                    max_output_tokens=4096 if is_f16 else 2048,
                    **watchdog_kwargs,
                )
                summary["suites"][fname] = {
                    "status": s3["status"],
                    "finite_verdict": s3.get("finite_verdict"),
                    "lineage_mode": s3.get("lineage_mode"),
                    "completed_cells": s3["completed_cells"],
                    "expected_cells": s3["expected_cells"],
                    "pause_reason": s3.get("pause_reason"),
                    "authoring": authoring,
                    "arm_summary": s3["arm_summary"],
                    "paired_contrasts": s3["paired_contrasts"],
                    "turn_ledger": s3["turn_ledger"],
                }
        except RuntimeError as exc:
            if is_quota_pause_error(exc):
                _record_paused_state(
                    suite_name=fname,
                    batch_id=fra_batch,
                    base_batch_id=batch_id_active,
                    release=release,
                    provider=fra_prov,
                    model=fra_mod,
                    stage="fractal_authoring",
                    reason=str(exc),
                    completed_cells=0,
                    expected_cells=len(fra_cases) * 5,
                )
                summary["suites"][fname] = {"status": "PAUSED_QUOTA", "pause_reason": str(exc)}
            else:
                raise

    if "creative_motion_n16" in suites_req:
        mname = "creative_motion_n16"
        mot_batch = f"{batch_id_active}-MOT16"
        mot_prov, mot_mod, mot_pin, mot_gem = _resolve_cohort_target(
            os.getenv("ARENA_MOTION_PINNED_MODEL") or "",
            GEMINI_DEFAULT_MODEL if use_v5_bank else DEEPSEEK_FREE_MODEL,
        )
        mot_state = diag._api("arena_confirmatory_state", {"batch_id": mot_batch})
        saved_mot = mot_state.get("motion") if mot_state.get("ok") else None
        if isinstance(saved_mot, dict) and saved_mot.get("motion_strategy_ar"):
            if saved_mot.get("release") and saved_mot.get("release") != release:
                raise RuntimeError(f"CONF_MOTION_RELEASE_MISMATCH:{mname}:saved={saved_mot.get('release')}:current={release}")
            if saved_mot.get("model") and saved_mot.get("model") != mot_mod:
                raise RuntimeError(f"CONF_MOTION_MODEL_MISMATCH:{mname}:saved={saved_mot.get('model')}:current={mot_mod}")
            mot_rev = {"ok": True, "adapted_strategy_ar": saved_mot["motion_strategy_ar"], "receipt": saved_mot.get("receipt")}
        else:
            # Present ONLY factual historical Day 1 & Day 6 physical video telemetry (ZERO Codex motion recipe!)
            factual_motion_telemetry = [
                {
                    "artifact": "W11-49165149325-D1",
                    "duration_sec": 30, "fps": 30, "frames": 900,
                    "black_frames": 0, "frozen_frames": 238, "frozen_sec": 7.93,
                    "technical_gate": "PASSED", "motion_gate": "FAILED",
                },
                {
                    "artifact": "W11-49165149325-D6-history",
                    "duration_sec": 77, "fps": 30, "frozen_frames": 194,
                    "technical_gate": "PASSED", "motion_gate": "FAILED",
                },
                {
                    "artifact": "W11-49165149325-D6-baseline",
                    "frozen_frames": 8,
                    "technical_gate": "PASSED", "motion_gate": "PASSED",
                },
            ]
            mot_rev = diag._api("arena_autonomous_adapt", {
                "employee_id": "AGT-15",
                "mode": "creative_motion_adaptation",
                "prior_failures": factual_motion_telemetry,
                "current_context": {"channel_id": "tamanina_space", "format": "vertical_1080x1920_motion_board_mp4"},
                "correlation_id": f"{mot_batch}-motion-adapt",
                **({"pinned_workers_ai_model": mot_pin} if mot_pin else {}),
                **({"pinned_gemini_model": mot_gem} if mot_gem else {}),
            })
            if mot_rev.get("ok") and mot_rev.get("adapted_strategy_ar"):
                mot_saved = diag._api("arena_cycle_record_audit", {
                    "audit_action": f"ARENA_CONF_MOTION_{mname.upper()}",
                    "actor": "arena_runner",
                    "correlation_id": mot_batch,
                    "detail": {
                        "release": release,
                        "provider": mot_prov,
                        "model": mot_mod,
                        "motion_strategy_ar": mot_rev["adapted_strategy_ar"],
                        "receipt": mot_rev.get("receipt"),
                        "factual_telemetry": factual_motion_telemetry,
                    },
                })
                if not mot_saved.get("ok"):
                    raise RuntimeError(f"CONF_MOTION_PERSIST_FAILED:{mname}")
        if not mot_rev.get("ok") or not mot_rev.get("adapted_strategy_ar"):
            err = mot_rev.get("detail") or mot_rev.get("code")
            if is_quota_pause_error(err):
                _record_paused_state(
                    suite_name=mname,
                    batch_id=mot_batch,
                    base_batch_id=batch_id_active,
                    release=release,
                    provider=mot_prov,
                    model=mot_mod,
                    stage="motion_adaptation",
                    reason=str(err),
                    completed_cells=0,
                    expected_cells=len(mot_cases_16) * 2,
                )
                summary["suites"][mname] = {"status": "PAUSED_QUOTA", "pause_reason": str(err)}
            else:
                raise RuntimeError(f"MISSING_MOTION_STRATEGY:{err}")
        else:
            s_mot = _run_suite(
                suite_name=mname,
                batch_id=mot_batch,
                release=release,
                cases=mot_cases_16,
                arm_specs=[
                    {"arm": "M0_BASELINE", "condition": "M0_CONF_BASE"},
                    {"arm": "M1_EMPLOYEE_LEARNED_MOTION", "condition": "M1_CONF_MOTION", "adapted_strategy_ar": mot_rev["adapted_strategy_ar"]},
                ],
                pinned_model=mot_pin,
                pinned_gemini_model=mot_gem,
                expected_provider=mot_prov,
                expected_model=mot_mod,
                reusable_tools=reusable_tools,
                tool_store=tool_store,
                out_dir=out_dir,
                rubric=MOTION_BOARD_MP4_RUBRIC,
                max_output_tokens=4096,
                **watchdog_kwargs,
            )
            summary["suites"][mname] = {
                "status": s_mot["status"],
                "finite_verdict": s_mot.get("finite_verdict"),
                "lineage_mode": s_mot.get("lineage_mode"),
                "completed_cells": s_mot["completed_cells"],
                "expected_cells": s_mot["expected_cells"],
                "pause_reason": s_mot.get("pause_reason"),
                "motion_adapt_receipt": mot_rev.get("receipt"),
                "arm_summary": s_mot["arm_summary"],
                "paired_contrasts": s_mot["paired_contrasts"],
                "turn_ledger": s_mot["turn_ledger"],
            }

    if "reverse_portability_n8" in suites_req:
        s4 = _run_suite(
            suite_name="reverse_portability_n8",
            batch_id=f"{batch_id_active}-RPORT",
            release=release,
            cases=all_cases_32[24:32],
            arm_specs=[
                {"arm": "empty", "condition": "RP0_EMPTY"},
                {"arm": "gpt_oss_portable", "condition": "RP1_PORT", "adapted_strategy_ar": gpt_prev_strategy},
            ],
            pinned_model="",
            expected_provider="sandbase_deepseek_free",
            expected_model="deepseek/deepseek-v4.1-flash:free",
            reusable_tools=reusable_tools,
            tool_store=tool_store,
            out_dir=out_dir,
        )
        summary["suites"]["reverse_portability_n8"] = {
            "status": s4["status"],
            "lineage_mode": s4.get("lineage_mode"),
            "completed_cells": s4["completed_cells"],
            "expected_cells": s4["expected_cells"],
            "pause_reason": s4.get("pause_reason"),
            "arm_summary": s4["arm_summary"],
            "paired_contrasts": s4["paired_contrasts"],
            "turn_ledger": s4["turn_ledger"],
        }

    suite_statuses = {k: v.get("status") for k, v in summary["suites"].items()}
    any_paused = any(st == "PAUSED_QUOTA" for st in suite_statuses.values())
    all_terminal = bool(suite_statuses) and all(st in ("CONFIRMATORY_COMPLETED", "AUTONOMOUSLY_REJECTED") for st in suite_statuses.values())
    elapsed_total_s = time.monotonic() - run_started_mono
    summary["measured_completion_forecast"] = compute_measured_completion_forecast(
        summary, elapsed_seconds=elapsed_total_s
    )
    summary["campaign_terminal_status"] = (
        "PARTIAL_PAUSED_QUOTA" if any_paused
        else ("ALL_SUITES_COMPLETED" if all_terminal else "INCOMPLETE")
    )
    summary["cognitive_experiment_completed"] = bool(all_terminal and not any_paused)

    (out_dir / "confirmatory_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    (out_dir / "v5_execution_manifest.json").write_text(
        json.dumps(
            {
                "execution_manifest": summary["execution_manifest"],
                "measured_completion_forecast": summary["measured_completion_forecast"],
                "campaign_terminal_status": summary["campaign_terminal_status"],
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    gh_summary = os.getenv("GITHUB_STEP_SUMMARY")
    if gh_summary:
        try:
            lines = [
                f"## OMEGA 11 Confirmatory Run — `{summary['campaign_terminal_status']}`",
                f"- **Batch**: `{batch_id_active}` · **Release**: `{release[:12]}` · **Dispatch**: `{summary['dispatch_class']}`",
                f"- **Cognitive Experiment Completed**: `{summary['cognitive_experiment_completed']}`",
                "",
                "| Suite | Status | Completed / Expected | Pause Reason |",
                "|---|---|---|---|",
            ]
            for sname, sdata in summary["suites"].items():
                lines.append(
                    f"| `{sname}` | `{sdata.get('status')}` | `{sdata.get('completed_cells', 0)}/{sdata.get('expected_cells', 0)}` | `{sdata.get('pause_reason') or '-'}` |"
                )
            with open(gh_summary, "a", encoding="utf-8") as fh:
                fh.write("\n".join(lines) + "\n")
        except OSError:
            pass
    tag = "[CONFIRMATORY_PAUSED_QUOTA]" if any_paused else "[CONFIRMATORY_DONE]"
    print(tag, json.dumps(summary, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
