"""Read-only browser checks. All requests are fulfilled locally, no external traffic."""
import unittest
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

PUBLIC = Path(__file__).resolve().parents[1] / 'public' / 'astra'


class AstraBrowser(unittest.TestCase):
    def test_layout_navigation_and_failure(self):
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                page = browser.new_page(locale='ar-EG')
                errors, remote, reads = [], [], []
                page.on('pageerror', lambda err: errors.append(str(err)))

                def local(route):
                    req = route.request
                    parsed = urlparse(req.url)
                    if req.method != 'GET' or parsed.netloc != 'astra.test':
                        remote.append(req.url)
                        return route.abort()
                    if parsed.path == '/api/r003-read':
                        reads.append(req)
                        return route.fulfill(status=403, json={'error': {'code': 'SCOPE_DENIED'}})
                    file = PUBLIC / ('assets' if '/assets/' in parsed.path else '') / (Path(parsed.path).name if not parsed.path.endswith('/') else 'index.html')
                    if not file.is_file():
                        return route.abort()
                    return route.fulfill(path=str(file))

                page.route('**/*', local)
                page.set_default_timeout(4000)
                page.goto('https://astra.test/astra/?demo=1')
                page.wait_for_selector('.numbers')
                for width in (320,390,768,1024,1360):
                    page.set_viewport_size({'width':width, 'height':845})
                    self.assertLessEqual(page.evaluate('document.body.scrollWidth'), width)
                    self.assertTrue(page.locator('#demo').is_visible())
                    self.assertEqual(page.locator('.numbers button').count(),4)
                    self.assertEqual(page.locator('nav button').count(),5)
                    self.assertEqual(page.locator('.columns section').count(),2)
                    self.assertEqual(page.locator('.journey .signal').count(),3)
                    self.assertEqual(page.locator('.journey .road li[aria-current=step]').count(),1)
                    self.assertTrue(page.locator('.journey .blocker').is_visible())
                    self.assertEqual(page.locator('.journey .plan dd').count(),3)
                    self.assertEqual(page.get_by_text('أحدث حلقة').count(),1)
                    self.assertEqual(page.locator('.setup li').count(),3)
                    boxes = [item.bounding_box() for item in page.locator('.columns section').all()]
                    self.assertTrue(boxes[1]['y'] >= boxes[0]['y']+boxes[0]['height']-1 or
                                    boxes[1]['x']+boxes[1]['width'] <= boxes[0]['x']+1)
                    self.assertGreater(len(page.screenshot()),5000)
                page.locator('[data-key=add]').click()
                page.locator('[data-save]').click()
                self.assertIn('لا يبدو مفتاحًا',page.locator('dialog').inner_text())
                page.locator('[name=api_key]').fill('AIzaPreviewOnlyKey_0000000000')
                page.locator('[data-save]').click()
                page.get_by_text('لم يُحفظ أي شيء').wait_for()
                self.assertNotIn('AIzaPreview',page.content())
                page.keyboard.press('Escape')
                page.locator('#add').click()
                page.locator('#address').fill('https://example.org/@test')
                page.locator('[data-next]').click()
                self.assertEqual(page.locator('[data-create]').count(), 0)
                page.locator('#address').fill('youtube.com/@Noor_Studio')
                self.assertEqual(page.locator('#channelName').input_value(), 'Noor Studio')
                page.locator('[data-next]').click()
                page.locator('[data-edit]').click()
                self.assertEqual(page.locator('#address').input_value(), 'youtube.com/@Noor_Studio')
                page.locator('[data-next]').click()
                page.locator('[data-create]').click()
                page.get_by_text('انتهت المعاينة').wait_for()
                page.keyboard.press('Escape')
                page.locator('[data-metric="1"]').click()
                self.assertEqual(page.locator('[data-metric="1"]').get_attribute('aria-pressed'),'true')
                page.locator('nav [data-page=stats]').click()
                self.assertEqual(page.locator('.ledger tbody tr:visible').count(),7)
                page.locator('[data-history]').click()
                page.locator('[data-metric="2"]').click()
                self.assertEqual(page.locator('.ledger tbody tr:visible').count(),28)
                page.locator('nav [data-page=team]').click()
                page.locator('[data-filter=running]').click()
                self.assertEqual(page.locator('[data-item]:visible').count(),1)
                self.assertIn('يارا',page.locator('[data-item]:visible').inner_text())
                page.locator('[data-filter=all]').click()
                page.locator('[data-expand]').click()
                self.assertTrue(page.locator('.decision').is_visible())
                self.assertEqual(page.locator('[data-item]').count(),5)
                page.locator('[data-item=team-0]').click()
                self.assertIn('DEMO-0',page.locator('dialog').inner_text())
                page.keyboard.press('Escape')
                page.locator('nav [data-page=learn]').click()
                page.locator('[data-filter=applied]').click()
                self.assertEqual(page.locator('[data-item]:visible').count(),1)
                self.assertEqual(page.locator('.intel-meter progress').count(),4)
                page.locator('[data-item=learn-0]').click()
                self.assertIn('غير مقاس',page.locator('dialog').inner_text())
                page.keyboard.press('Escape')
                page.locator('nav [data-page=production]').click()
                self.assertIn('بانتظار قرار الإنتاج',page.locator('.feature').inner_text())
                page.go_back()
                page.wait_for_selector('.intel-panel')
                page.locator('[data-choose]').click()
                page.locator('[data-id=zozo_crew]').click()
                page.get_by_text('التشغيل متوقف').wait_for()
                self.assertFalse(page.locator('#add').is_visible())
                self.assertNotIn('نور',page.locator('main').inner_text())
                self.assertEqual(reads,[])
                page.goto('https://astra.test/astra/?business_id=tamanina_space')
                page.get_by_text('لا تملك صلاحية عرض القناة.').wait_for()
                self.assertFalse(page.locator('#demo').is_visible())
                self.assertEqual(page.locator('.numbers').count(),0)
                self.assertEqual(len(reads),1)
                self.assertEqual(reads[0].headers['x-p2media-dashboard'],'1')
                self.assertEqual(remote+errors,[])
            finally:
                browser.close()

    def test_stage8_confirmation_revocation_and_partial_panels(self):
        import json
        from urllib.parse import parse_qs
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page(locale='ar-EG')
            page.set_default_timeout(3500)
            posts = []
            registrations = []
            scope = ['p2media','alpha']
            revoked = []
            def local(route):
                req=route.request
                u=urlparse(req.url)
                if u.netloc != 'astra.test':
                    return route.abort()
                if req.method == 'POST':
                    x=req.post_data_json
                    posts.append(x)
                    return route.fulfill(json={'code':'CONFIRMED','receipt':{
                        'action':x['action'],'business_id':'alpha','revision':'v1','key':x['idempotency_key'],
                        **({'channel_id':'noor_studio'} if x['action']=='add_channel' else {})}})
                if u.path == '/api/r003-read':
                    q=parse_qs(u.query)
                    if 'registration' in q:
                        registrations.append(req.url)
                    if q['view']==['astra_channels']:
                        return route.fulfill(json={'channels':[] if revoked else [{'id':'alpha','name':'حساب التجربة'}]})
                    return route.fulfill(json={'contract_version':'2.0.0-draft.1',
                        'contract_digest':'74efe91ae49eba2a036258a313b6e5d5448afa78d8ecddc3c49d2b793e476051',
                        'request_generation':int(q['generation'][0]),'availability':'ready',
                        'requested_scope':scope,'snapshot':{'scope':scope,'paused':False},
                        'astra':{'version':1,'name':'حساب التجربة','control':{'revision':'v1'},
                                 'history':[{'subscribers':326}],'lessons':[None],'goals':[]}})
                return route.fulfill(path=str(PUBLIC / ('assets' if '/assets/' in u.path else '') / ('index.html' if u.path.endswith('/') else Path(u.path).name)))
            page.route('**/*',local)
            page.goto('https://astra.test/astra/?business_id=alpha')
            page.get_by_text('326').wait_for()
            page.get_by_text('مصدر البيانات غير متاح.').wait_for()
            page.locator('summary').click()
            page.locator('[data-act=toggle_autopilot]').click()
            page.locator('[data-review]').click()
            self.assertEqual(posts,[])
            page.locator('[data-confirm]').click()
            page.get_by_text('إيصال مؤكّد').wait_for()
            self.assertEqual(len(posts),1)
            self.assertIs(posts[0]['enabled'],False)
            page.keyboard.press('Escape')
            page.locator('#add').click()
            page.locator('#address').fill('youtube.com/@Noor_Studio')
            page.locator('#niche').fill('علوم مبسطة')
            page.locator('#dialect').select_option('fusha')
            page.locator('[data-next]').click()
            self.assertEqual(len(posts),1)
            page.locator('[data-create]').click()
            page.get_by_text('تم تسجيل القناة').wait_for()
            self.assertEqual(len(posts),2)
            self.assertNotIn('id',posts[1])
            self.assertEqual(registrations,[])
            self.assertEqual(posts[1]['niche_ar'],'علوم مبسطة')
            self.assertEqual(posts[1]['default_dialect'],'fusha')
            self.assertEqual(page.locator('dialog a.primary').get_attribute('href'),'/api/oauth/youtube/start?channel_id=noor_studio')
            self.assertEqual(posts[1]['handle'],'@Noor_Studio')
            self.assertEqual(posts[1]['business_id'],'alpha')
            page.keyboard.press('Escape')
            page.locator('[data-key=add]').click()
            page.locator('[name=api_key]').fill('AIzaFixtureOnlyKey_000000000000')
            page.locator('[data-save]').click()
            page.get_by_text('تم حفظ المفتاح').wait_for()
            self.assertEqual(posts[2]['action'],'add_channel_key')
            self.assertEqual(posts[2]['business_id'],'alpha')
            self.assertNotIn('AIzaFixture',page.content())
            page.keyboard.press('Escape')
            revoked.append(True)
            page.evaluate("window.dispatchEvent(new Event('focus'))")
            page.get_by_text('لا تملك صلاحية عرض القناة.').wait_for()
            self.assertEqual(page.locator('[data-act]').count(),0)
            self.assertNotIn('326',page.locator('body').inner_text())
            browser.close()
