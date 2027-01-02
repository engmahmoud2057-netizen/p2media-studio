"""Local UI checks of the studio, login and privacy surfaces linked from Astra."""
import unittest
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1] / 'public'


class AstraSurfaces(unittest.TestCase):
    def test_studio_and_account_layout(self):
        with sync_playwright() as pw:
            browser=pw.chromium.launch()
            page=browser.new_page(locale='ar-EG', reduced_motion='reduce')
            page.set_default_timeout(4000)
            errors=[]
            page.on('pageerror',lambda e: errors.append(str(e)))
            def local(route):
                u=urlsplit(route.request.url)
                if u.netloc!='local.test' or route.request.method!='GET':
                    errors.append('unexpected external request or write')
                    return route.abort()
                if u.path=='/api/channels':
                    ch={'id':'demo','name':'مساحة المعاينة','handle':'@demo','auto_pilot_enabled':False}
                    return route.fulfill(json={'channels':[ch],'active_channel':ch})
                if u.path.startswith('/api/'):
                    return route.fulfill(json={})
                file=ROOT/(u.path[1:] or 'index.html')
                return route.fulfill(path=file) if file.is_file() else route.abort()
            page.route('**/*',local)
            page.goto('https://local.test/')
            page.get_by_text('مساحة المعاينة',exact=True).first.wait_for()
            for width in [320,390,768,1024,1360]:
                page.set_viewport_size({'width':width,'height':850})
                for tab in ['home','channels','production','resources']:
                    page.locator(f'[data-tab={tab}]:visible').first.click()
                    self.assertTrue(page.locator('#panel-'+tab).is_visible())
                    self.assertLessEqual(page.locator('.app-shell').evaluate('el=>el.scrollWidth'),width+1)
                self.assertNotIn('NaN', page.locator('#resourcesDetailList').inner_text())
                self.assertNotIn('متاح',page.locator('#resourcesDetailList .chip').all_text_contents())
                self.assertEqual(page.locator('#kpiSubs').text_content(),'—')
                for tab,button in [('resources','#btnAddResource'),('channels','#btnAddChannel')]:
                    page.locator(f'[data-tab={tab}]:visible').first.click()
                    page.locator(button).click()
                    self.assertLessEqual(page.locator('dialog[open]').evaluate('el=>el.scrollWidth'),width)
                    page.keyboard.press('Escape')
            for name in ['login','privacy']:
                page.goto('https://local.test/'+name+'.html')
                for width in [320,390,768,1360]:
                    page.set_viewport_size({'width':width,'height':850})
                    self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'),width+1)
            self.assertEqual(errors,[])
            browser.close()
