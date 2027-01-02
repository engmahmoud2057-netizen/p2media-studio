"""Local UI checks of the login and privacy surfaces linked from Astra."""
import unittest
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1] / 'public'


class AstraSurfaces(unittest.TestCase):
    def test_account_layout(self):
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
                if u.path.startswith('/api/'):
                    return route.fulfill(json={})
                file=ROOT/u.path[1:]
                return route.fulfill(path=file) if file.is_file() else route.abort()
            page.route('**/*',local)
            for name in ['login','privacy']:
                page.goto('https://local.test/'+name+'.html')
                for width in [320,390,768,1360]:
                    page.set_viewport_size({'width':width,'height':850})
                    self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'),width+1)
            self.assertEqual(errors,[])
            browser.close()
