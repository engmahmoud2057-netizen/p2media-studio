import unittest

from studio.render_episode import youtube_payload


class TestSeoYouTubePayloadWireBudget(unittest.TestCase):
    def test_quote_aware_wire_budget_never_exceeds_youtube_500_char_limit(self):
        long_tags = [
            f"كلمة بحثية مصرية طويلة رقم {i:02d} للطمأنينة"
            for i in range(1, 16)
        ]
        ep = {
            "channel_id": "tamanina_space",
            "format": "short",
            "title_ar": "دعاء خفي يغير يومك قبل أن تبدأ",
            "description_ar": "وقفة هادئة قبل بداية اليوم",
            "seo": {
                "youtube_tags": long_tags,
                "youtube_hashtags": ["#دعاء_الصباح", "#سكينة_القلب", "#shorts", "#مساحة_طمأنينة"],
            },
        }
        payload = youtube_payload(ep, {"privacyStatus": "private", "selfDeclaredMadeForKids": False})
        tags = payload["snippet"]["tags"]
        wire_len = len(",".join(tags)) + 2 * sum(" " in t for t in tags)
        self.assertGreater(len(tags), 0)
        self.assertLessEqual(len(tags), 15)
        self.assertLessEqual(wire_len, 480)
        self.assertLessEqual(wire_len, 500)


if __name__ == "__main__":
    unittest.main()
