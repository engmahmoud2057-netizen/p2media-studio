import unittest
from pathlib import Path
import sys

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from studio.engine_b_stock_footage import generate_segment_search_queries
from studio.engine_c_motion_board import (
    _build_overlay_html_for_scene,
    _render_scene_html,
    assess_custom_svg_richness,
    build_safe_custom_thumbnail_markup,
    infer_thumbnail_placement_from_prompt,
    resolve_modern_arabic_font,
    sanitize_svg_subtitle_safe_zone,
)
from studio.engines.registry import (
    SceneEngineMeta,
    list_registered_scene_engines,
    register_scene_engine,
    run_registered_scene_engine,
)
from studio.render_episode import (
    build_acting_performance,
    evaluate_final_visual_coupling,
)


class TestVisualAndVoiceFreedomContracts(unittest.TestCase):
    def test_stock_word_boundary_prevents_carpenter_sports_car_collision(self):
        queries = generate_segment_search_queries(
            "النجار شغال في ورشة هادية بيسوّي خشب بإتقان",
            "carpenter hands crafting wood in quiet workshop interior",
        )
        joined = " | ".join(queries).lower()
        self.assertNotIn("sports car", joined)
        self.assertNotIn("cockpit", joined)
        self.assertIn("carpenter", joined)

    def test_stock_automotive_still_matches_real_car_queries(self):
        queries = generate_segment_search_queries(
            "مراجعة سيارة رياضية جديدة على الحلبة",
            "ferrari sports car interior cockpit",
        )
        joined = " | ".join(queries).lower()
        self.assertIn("sports car", joined)

    def test_plugin_engine_registry_runs_builtin_and_isolates_faults(self):
        engines = list_registered_scene_engines(channel_id="tamanina_space")
        self.assertTrue(any(e["engine_id"] == "modern_parallax_canvas" for e in engines))

        res = run_registered_scene_engine(
            "modern_parallax_canvas",
            {"on_screen_title_ar": "طمأنينة القلب", "accent_hex": "#D4A373", "bg_hex": "#0B1622"},
            {"channel_id": "tamanina_space"},
        )
        self.assertTrue(res["ok"])
        self.assertFalse(res["fallback_required"])
        self.assertIn("var(--p)", res["custom_scene_html"])

        # Paid engine violates $0.00 invariant
        with self.assertRaises(ValueError):
            register_scene_engine(
                SceneEngineMeta(engine_id="paid_bad_engine", title_ar="مدفوع", kind="ai_video", cost_usd=0.05),
                lambda s, c: {"ok": True, "custom_scene_html": "<div>x</div>"},
            )

        # Crashing plugin NEVER crashes render — cleanly flags fallback_required
        register_scene_engine(
            SceneEngineMeta(engine_id="test_faulty_plugin", title_ar="معطل", kind="procedural_html", cost_usd=0.0),
            lambda s, c: (_ for _ in ()).throw(RuntimeError("boom")),
        )
        fault_res = run_registered_scene_engine("test_faulty_plugin", {}, {"channel_id": "tamanina_space"})
        self.assertFalse(fault_res["ok"])
        self.assertTrue(fault_res["fallback_required"])
        self.assertIn("RuntimeError", fault_res["error"])

        # AI video plugin blocks immodest prompt on tamanina_space before plugin even runs
        register_scene_engine(
            SceneEngineMeta(engine_id="test_ai_vid_plugin", title_ar="فيديو", kind="ai_video", cost_usd=0.0),
            lambda s, c: {"ok": True, "video_path": "/tmp/fake.mp4"},
        )
        modesty_res = run_registered_scene_engine(
            "test_ai_vid_plugin",
            {"ai_video_prompt_en": "woman in bikini walking on sunny beach"},
            {"channel_id": "tamanina_space"},
        )
        self.assertFalse(modesty_res["ok"])
        self.assertEqual(modesty_res["error"], "POLICY_RELIGIOUS_MODESTY_GUARD")

    def test_thumbnail_photo_rescue_preserves_requested_photo_and_respects_graphic_only(self):
        opaque_html = "<div style='width:100%;height:100%;background:linear-gradient(135deg,#1F3A5F 0%,#2E8B57 100%);'><div>الخط اللي محدش شافه</div></div>"
        fake_uri = "data:image/jpeg;base64,AAAA"

        # Case 1: Employee requested thumbnail_flux_prompt_en -> rescue buried photo automatically!
        rescued_html, rescued = build_safe_custom_thumbnail_markup(
            opaque_html, fake_uri, "#D4A373", "#1F3A5F", preserve_requested_photo=True
        )
        self.assertTrue(rescued)
        self.assertIn("data:image/jpeg;base64,AAAA", rescued_html)

        # Case 2: Employee intentionally chose graphic-only cover -> leave 100% untouched!
        graphic_html, rescued_g = build_safe_custom_thumbnail_markup(
            opaque_html, fake_uri, "#D4A373", "#1F3A5F", preserve_requested_photo=False
        )
        self.assertFalse(rescued_g)
        self.assertNotIn("data:image/jpeg;base64,AAAA", graphic_html)

    def test_svg_safe_zone_keeps_upper_symbols_and_strips_caption_collisions(self):
        svg = (
            '<svg viewBox="0 0 400 400">'
            '<rect width="400" height="400" fill="#1F3A5F"/>'
            '<text x="200" y="90">١٢</text>'
            '<text x="200" y="340">إتقان العمل</text>'
            '<text x="200" y="150">هذه جملة طويلة جداً ستتصادم مع الترجمة السفلية</text>'
            '</svg>'
        )
        cleaned = sanitize_svg_subtitle_safe_zone(svg)
        self.assertIn('preserveAspectRatio="xMidYMid meet"', cleaned)
        self.assertIn("١٢", cleaned)
        self.assertNotIn("إتقان العمل", cleaned)
        self.assertNotIn("ستتصادم مع الترجمة", cleaned)

        bare_richness = assess_custom_svg_richness('<svg viewBox="0 0 400 400"><rect x="10" y="10" width="80" height="80"/></svg>')
        self.assertTrue(bare_richness["under_styled_wireframe"])

        minimal_styled = assess_custom_svg_richness(
            '<svg viewBox="0 0 1080 1920"><defs><radialGradient id="g"><stop offset="0%"/></radialGradient></defs>'
            '<circle cx="540" cy="600" r="220" fill="url(#g)" opacity="0.6"/></svg>'
        )
        self.assertFalse(minimal_styled["under_styled_wireframe"])

    def test_voice_acting_tamanina_custom_speaker_never_falls_into_zozo_comedy(self):
        tagged, style = build_acting_performance(
            "عمرك فكرت ليه الخط المستخبي هو اللي بيفضح الإتقان؟",
            "عمرك فكرت ليه الخط المستخبي هو اللي بيفضح الإتقان؟",
            "الحرفي",
            acting_style_override="",
            dialect="egyptian",
            channel_id="tamanina_space",
        )
        self.assertNotIn("comedic", style.lower())
        self.assertNotIn("sitcom", style.lower())
        self.assertIn("reflective", style.lower())

        # Zozo Crew comedy acting remains 100% preserved
        _, zozo_style = build_acting_performance(
            "إنت بتفتح التلاجة تاني؟!",
            "إنت بتفتح التلاجة تاني؟!",
            "زوزو",
            acting_style_override="",
            dialect="egyptian",
            channel_id="zozo_crew",
        )
        self.assertIn("comedic", zozo_style.lower())

    def test_final_visual_coupling_blocks_true_defects_without_false_blocking_dark_scenes_or_api_errors(self):
        base_pass = {"score": 95, "verdict": "PASS", "can_export_publish": True, "issues": []}

        # 1) Atmospheric dark scene (stddev=16.5) MUST pass untouched
        dark_ok = evaluate_final_visual_coupling(
            {"cinema_vision_self_repair": {"status": "PASSED", "passed": True, "total_score": 88, "technical_checks": {"thumbnail_luminance_stddev": 16.5}, "defects": []}},
            base_pass,
        )
        self.assertEqual(dark_ok["verdict"], "PASS")
        self.assertTrue(dark_ok["can_export_publish"])

        # 2) Skipped/API timeout self-repair MUST NOT falsely block
        api_err_ok = evaluate_final_visual_coupling(
            {"cinema_vision_self_repair": {"status": "UNVERIFIED", "passed": False, "total_score": 0, "defects": ["off_topic_visual_mismatch"]}},
            base_pass,
        )
        self.assertEqual(api_err_ok["verdict"], "PASS")
        self.assertTrue(api_err_ok["can_export_publish"])

        # 3) Unresolved off_topic_visual_mismatch after self-repair MUST block rubber-stamp PASS
        off_topic_blocked = evaluate_final_visual_coupling(
            {"cinema_vision_self_repair": {"status": "FAILED_FALLBACK_CHAMPION", "passed": False, "total_score": 74, "technical_checks": {"thumbnail_luminance_stddev": 28.0}, "defects": ["off_topic_visual_mismatch"]}},
            base_pass,
        )
        self.assertEqual(off_topic_blocked["verdict"], "NEEDS_POLISH")
        self.assertFalse(off_topic_blocked["can_export_publish"])
        self.assertLessEqual(off_topic_blocked["score"], 74)

        # 4) Truly dead/blank cover (stddev=6.0 < 10.0) MUST block rubber-stamp PASS
        dead_cover_blocked = evaluate_final_visual_coupling(
            {"cinema_vision_self_repair": {"status": "COMPLETED", "passed": True, "total_score": 84, "technical_checks": {"thumbnail_luminance_stddev": 6.0}, "defects": []}},
            base_pass,
        )
        self.assertEqual(dead_cover_blocked["verdict"], "NEEDS_POLISH")
        self.assertFalse(dead_cover_blocked["can_export_publish"])

    def test_arabic_font_registry_supports_curated_and_dynamic_google_fonts_with_display_block(self):
        for fam in ("Tajawal", "Alexandria", "El Messiri", "Reem Kufi", "Aref Ruqaa", "Lalezar", "Beiruti"):
            canon, link, stack = resolve_modern_arabic_font(fam)
            self.assertEqual(canon, fam)
            self.assertIn("display=block", link)
            self.assertNotIn("display=swap", link)
            self.assertTrue(stack.startswith(f'"{fam}"'))
        # Dynamic unlisted Google Font chosen freely by Yara MUST NOT silently revert to Cairo
        dyn_canon, dyn_link, dyn_stack = resolve_modern_arabic_font("Harmattan")
        self.assertEqual(dyn_canon, "Harmattan")
        self.assertIn("family=Harmattan", dyn_link)
        self.assertIn("display=block", dyn_link)
        self.assertTrue(dyn_stack.startswith('"Harmattan"'))

    def test_thumbnail_placement_respects_explicit_and_prompt_negative_space_zero_bottom_lock(self):
        self.assertEqual(infer_thumbnail_placement_from_prompt("top", "right", "", "curiosity_spotlight"), ("top", "right"))
        self.assertEqual(infer_thumbnail_placement_from_prompt("center", "center", "", "modern_minimal_clean"), ("center", "center"))
        self.assertEqual(
            infer_thumbnail_placement_from_prompt(None, None, "warm dawn window, clean negative space at top right for bold Arabic headline", "curiosity_spotlight"),
            ("top", "right"),
        )
        self.assertEqual(
            infer_thumbnail_placement_from_prompt(None, None, "clean negative space in the upper third for bold Arabic headline", "bold_contrast_card"),
            ("top", "center"),
        )

    def test_timed_video_overlay_honors_layout_position_align_and_custom_html_without_fixed_box(self):
        html_top = _build_overlay_html_for_scene({
            "body_ar": "لقطة سينمائية بدون صندوق ثابت",
            "headline_ar": "",
            "graphic_style": "editorial_luxury",
            "text_position": "top",
            "text_align": "right",
            "font_family": "El Messiri",
            "accent_hex": "#D4A373",
        })
        self.assertIn("justify-content:flex-start", html_top)
        self.assertIn("text-align:right", html_top)
        self.assertIn("El Messiri", html_top)
        self.assertNotIn("rgba(6,14,22,0.72)", html_top, "Default editorial video captions must NOT force a fixed dark box")

        html_custom = _build_overlay_html_for_scene({
            "body_ar": "كلام المشهد",
            "custom_scene_html": "<section class='yara-free'>{{CAPTION}}</section>",
            "font_family": "Reem Kufi",
        })
        self.assertIn("yara-free", html_custom)
        self.assertIn("كلام المشهد", html_custom)
        self.assertIn("Reem Kufi", html_custom)

        # Progress bar is strictly opt-in (zero unrequested bars on scenes!)
        html_scene = _render_scene_html({
            "mode": "arabic_kinetic_typography",
            "duration_sec": 4.0,
            "eyebrow_ar": "",
            "headline_ar": "",
            "body_ar": "اختبار نظيف",
            "citation_ar": "",
            "accent_hex": "#D4A373",
            "bg_hex": "#101820",
            "font_family": "Alexandria",
            "text_position": "top",
            "text_align": "right",
            "scenes_total": 4,
            "scene_index": 1,
        }, 1080, 1920, 0.5)
        self.assertIn("justify-content:flex-start", html_scene)
        self.assertNotIn("bottom:68px", html_scene)

    def test_zero_forced_cta_badge_and_fonts_ready_awaited(self):
        board_src = (REPO_ROOT / "studio" / "engine_c_motion_board.py").read_text(encoding="utf-8")
        render_src = (REPO_ROOT / "studio" / "render_episode.py").read_text(encoding="utf-8")
        self.assertIn("document.fonts.ready", board_src)
        self.assertNotIn('("🤍 صلِّ على النبي ﷺ" if (idx == len(raw_scenes) - 1', render_src)
        self.assertNotIn("show_badge = bool(sc.get(\"thumbnail_show_badge\")) if \"thumbnail_show_badge\" in sc else (not is_modern_minimal)", render_src)
        self.assertIn("text_position=thumb_text_pos", render_src)
        self.assertIn("text_hex=thumb_text_hex", render_src)

    def test_custom_font_colors_propagate_with_zero_hardcoded_white_override(self):
        # 1) Video overlay (_build_overlay_html_for_scene) MUST apply custom text_hex & caption_text_hex
        ov_html = _build_overlay_html_for_scene({
            "headline_ar": "عنوان ذهبي",
            "body_ar": "كابشن فيروزي",
            "text_hex": "#F4C95D",
            "headline_text_hex": "#F4C95D",
            "caption_text_hex": "#5EEAD4",
            "accent_hex": "#C98A4B",
        })
        self.assertIn("color:#F4C95D", ov_html)
        self.assertIn("color:#5EEAD4", ov_html)
        self.assertNotIn("color:#FFFFFF", ov_html)

        # 2) Motion board scene (_render_scene_html) MUST apply custom text_hex & caption_text_hex (never #ffffff!)
        sc_html = _render_scene_html({
            "mode": "arabic_kinetic_typography",
            "duration_sec": 4.0,
            "eyebrow_ar": "",
            "headline_ar": "عنوان ملون",
            "body_ar": "نص بلون عنبري",
            "citation_ar": "",
            "accent_hex": "#38BDF8",
            "bg_hex": "#0B1622",
            "text_hex": "#FDE047",
            "caption_text_hex": "#FB923C",
            "graphic_style": "editorial_luxury",
        }, 1080, 1920, 0.5)
        self.assertIn("color:#FDE047", sc_html)
        self.assertIn("color:#FB923C", sc_html)
        self.assertNotIn("color:#ffffff", sc_html)

        # 3) Zero leftover hardcoded white text color literals in engine_c_motion_board.py & engines/registry.py!
        import re as _re
        for rel_path in (
            REPO_ROOT / "studio" / "engine_c_motion_board.py",
            REPO_ROOT / "studio" / "engines" / "registry.py",
        ):
            src_txt = rel_path.read_text(encoding="utf-8")
            leftovers = _re.findall(r"color\s*:\s*#(?:fff|ffffff|f8fafc|f1f5f9|e2e8f0|cbd5e1)\b", src_txt, flags=_re.I)
            self.assertEqual(leftovers, [], f"Found leftover hardcoded white/light font colors in {rel_path.name}: {leftovers}")

        # 4) Builtin parallax engine honors Yara's headline_text_hex and 16:9 dimensions
        from studio.engines.registry import run_registered_scene_engine
        plx = run_registered_scene_engine(
            "modern_parallax_canvas",
            {"headline_ar": "لون حر", "headline_text_hex": "#38BDF8", "accent_hex": "#F59E0B", "bg_hex": "#0B1622"},
            {"width": 1920, "height": 1080},
        )
        self.assertTrue(plx["ok"])
        self.assertIn("color:#38BDF8", plx["custom_scene_html"])
        self.assertIn("width:1920px;height:1080px", plx["custom_scene_html"])

        # 5) Athar Cinema sprite renderer honors custom text_rgb (never hardcoded off-white!)
        import struct as _struct
        import tempfile as _tempfile
        from studio.engines.athar_cinema_engine import write_arabic_sprite_rgba
        with _tempfile.TemporaryDirectory() as td:
            sp_path = Path(td) / "cyan_title.rgba"
            write_arabic_sprite_rgba(sp_path, "سكينة", size=64, text_rgb=(56, 189, 248))
            raw = sp_path.read_bytes()
            sw, sh = _struct.unpack("<ii", raw[:8])
            self.assertGreater(sw, 10)
            self.assertGreater(sh, 10)
            pixels = raw[8:]
            found_cyan = False
            for off in range(0, len(pixels), 4):
                r, g, b, a = pixels[off], pixels[off + 1], pixels[off + 2], pixels[off + 3]
                if a > 200 and abs(r - 56) < 25 and abs(g - 189) < 25 and abs(b - 248) < 25:
                    found_cyan = True
                    break
            self.assertTrue(found_cyan, "Athar sprite must render pixels in Yara's custom text_rgb instead of hardcoded white")

    def test_landscape_16x9_daylight_scrim_and_contrast_ink_freedom(self):
        """Regression guard for deep anti-hardcode audit:
        1) 16:9 Long-Form overlays & custom_scene_html never inherit hardcoded 9:16 stage or Shorts 320px bottom padding.
        2) Daylight/dark-ink palettes (#111827) get light scrims & light shadows (never black-on-black mud).
        3) Dark accent pills auto-pick crisp light ink via _contrast_ink_for_hex.
        4) Every _composite_stock_with_timed_captions call in render_episode.py forwards width=vid_w, height=vid_h."""
        from studio.engine_c_motion_board import (
            _build_overlay_html_for_scene,
            _contrast_ink_for_hex,
            _highlight_arabic_keywords,
            _render_scene_html,
        )

        # 1) Contrast ink adapts to dark vs light accent fills
        self.assertEqual(_contrast_ink_for_hex("#1E3A8A"), "#F8FAFC")
        self.assertEqual(_contrast_ink_for_hex("#FDE047"), "#06121A")
        dark_pill = _highlight_arabic_keywords("حكاية الصدق", ["الصدق"], "#1E3A8A", mode="pill")
        self.assertIn("color:#F8FAFC", dark_pill)

        # 2) 16:9 Landscape custom_scene_html uses 1920x1080 virtual stage (not hardcoded 1080x1920)
        sc_land = _render_scene_html({
            "mode": "arabic_kinetic_typography",
            "duration_sec": 5.0,
            "eyebrow_ar": "",
            "headline_ar": "وثائقي عريض",
            "body_ar": "فصل طويل",
            "citation_ar": "",
            "accent_hex": "#B45309",
            "bg_hex": "#F5EFE6",
            "text_hex": "#111827",
            "custom_scene_html": "<div>{{HEADLINE}}</div>",
        }, 1920, 1080, 0.5)
        self.assertIn("width:1920px;height:1080px", sc_land)

        # 3) 16:9 Landscape daylight overlay uses widescreen padding + light scrim (252,248,240), NOT Shorts 320px dark scrim
        ov_land = _build_overlay_html_for_scene({
            "headline_ar": "عنوان نهاري",
            "body_ar": "نص داكن على خلفية نهارية",
            "accent_hex": "#0F766E",
            "text_hex": "#111827",
            "graphic_style": "editorial_luxury",
            "text_position": "bottom",
            "text_align": "right",
        }, width=1920, height=1080)
        self.assertIn("padding:64px 120px 88px 120px", ov_land)
        self.assertIn("rgba(252,248,240,", ov_land)
        self.assertNotIn("padding:155px 112px 320px 84px", ov_land)

        # 4) Every _composite_stock_with_timed_captions call in render_episode.py passes width=vid_w, height=vid_h (AST-verified!)
        import ast as _ast
        re_tree = _ast.parse((REPO_ROOT / "studio" / "render_episode.py").read_text(encoding="utf-8"))
        invocations = [
            node for node in _ast.walk(re_tree)
            if isinstance(node, _ast.Call)
            and isinstance(node.func, _ast.Name)
            and node.func.id == "_composite_stock_with_timed_captions"
        ]
        self.assertGreaterEqual(len(invocations), 5)
        for idx_c, call_node in enumerate(invocations):
            kw_map = {kw.arg: kw.value for kw in call_node.keywords if kw.arg}
            self.assertIn("width", kw_map, f"Invocation #{idx_c+1} at L{call_node.lineno} missing width=vid_w")
            self.assertIn("height", kw_map, f"Invocation #{idx_c+1} at L{call_node.lineno} missing height=vid_h")


if __name__ == "__main__":
    unittest.main()
