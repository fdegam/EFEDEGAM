"""The portfolio and its projects: python3 tests/check_portfolio.py.

Chromium uses software WebGL here. This checks behavior, not phone GPU speed.
"""
from pathlib import Path
import json
import re
import subprocess
import unittest

from playwright.sync_api import expect
from check_space import SpaceChecks as Base

ROOT = Path(__file__).resolve().parents[1]
HOME = 'https://fdegam.github.io/EFEDEGAM/'
SLUGS = sorted(p.name for p in (ROOT / 'portfolio').iterdir() if p.is_dir())


class PortfolioChecks(unittest.TestCase):
    setUpClass = classmethod(Base.setUpClass.__func__)
    tearDownClass = classmethod(Base.tearDownClass.__func__)
    setUp = Base.setUp
    tearDown = Base.tearDown

    def open(self, query='', motion='no-preference'):
        self.page.emulate_media(reduced_motion=motion)
        self.page.goto(self.url + '/portfolio/' + query, wait_until='domcontentloaded', timeout=180000)

    def wait(self, expression):
        self.page.wait_for_function(f'(() => {{ const s = window.__portfolio.state; return {expression}; }})()', timeout=180000)

    def new_context(self, **options):
        self.context.close()
        self.context = self.browser.new_context(**options)
        self.page = self.context.new_page()
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))

    def test_generated_pages_are_up_to_date(self):
        files = [ROOT / 'index.html', ROOT / 'sitemap.xml', *sorted((ROOT / 'portfolio').rglob('*.html'))]
        before = [f.read_text() for f in files]
        subprocess.run(['node', 'tools/build_portfolio.mjs'], cwd=ROOT, check=True, capture_output=True)
        self.assertEqual(before, [f.read_text() for f in files], 'Run node tools/build_portfolio.mjs')

    def test_reads_without_javascript(self):
        self.new_context(java_script_enabled=False, viewport={'width': 960, 'height': 540})
        self.open()
        rows = self.page.locator('.rows a')
        expect(rows).to_have_count(len(SLUGS))
        self.assertEqual(sorted(r.get_attribute('href').strip('/') for r in rows.all()), SLUGS)
        rows.first.click()
        expect(self.page.locator('h1')).to_be_visible()
        self.assertGreater(self.page.locator('figure img').count(), 0)
        self.page.locator('#back').click()
        expect(self.page).to_have_url(self.url + '/portfolio/')
        expect(self.page.locator('a[href="../"]')).to_have_text('Entrar en el archivo')

    def test_titles_links_and_pictures(self):
        for path in ['portfolio/', *[f'portfolio/{s}/' for s in SLUGS]]:
            self.page.goto(f'{self.url}/{path}', wait_until='domcontentloaded')
            meta = lambda key: self.page.locator(f'meta[name="{key}"], meta[property="{key}"]').get_attribute('content')
            self.assertEqual(self.page.locator('link[rel=canonical]').get_attribute('href'), HOME + path)
            self.assertEqual(self.page.locator('h1').count(), 1)
            self.assertLessEqual(len(meta('description')), 160)
            self.assertTrue((ROOT / meta('og:image').removeprefix(HOME)).is_file(), meta('og:image'))
            card = json.loads(self.page.locator('script[type="application/ld+json"]').inner_text())
            self.assertEqual(card['url'], HOME + path)
            # Only the name is public: no address, mail or telephone.
            self.assertEqual(set(card['author']), {'@type', 'name', 'url'})
            for image in self.page.locator('.look').all():
                src = (ROOT / path / image.get_attribute('href')).resolve()
                self.assertTrue(src.is_file(), src)
                inner = image.locator('img')
                self.assertTrue(inner.get_attribute('alt'))
                self.assertTrue((ROOT / path / inner.get_attribute('src')).resolve().is_file())

    def test_list_and_folders_go_together(self):
        self.open('?debug&sinsalida')
        self.wait('s.ready')
        row = self.page.locator('.rows a').first
        row.hover()
        self.wait('s.hovered === 0')
        self.page.mouse.move(5, 5)
        self.wait('s.hovered === -1')
        x, y = self.page.evaluate('__portfolio.folder(0)')
        self.page.mouse.move(x, y)
        expect(row).to_have_class(re.compile('is-lifted'))
        # The folder and the name open the same project.
        self.page.mouse.click(x, y)
        self.wait('s.out === 1')
        self.assertEqual(self.page.evaluate('__portfolio.state.going'), row.evaluate('(a) => a.href'))
        expect(self.page.locator('.sheet')).to_have_css('opacity', '1')
        self.page.evaluate("dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}))")
        self.wait('s.out === null && s.going === null')
        expect(self.page.locator('.index')).to_have_css('opacity', '1')

    def test_keyboard_there_and_back(self):
        self.open('?debug')
        self.wait('s.ready')
        self.page.keyboard.press('Tab')
        self.wait('s.hovered === 0')
        self.page.keyboard.press('Enter')
        expect(self.page).to_have_url(re.compile(r'/portfolio/[a-z0-9-]+/$'), timeout=120000)
        self.page.keyboard.press('Escape')
        expect(self.page).to_have_url(re.compile(r'/portfolio/(\?carpeta=[a-z0-9-]+)?$'), timeout=120000)
        # The folder goes back in and the address is clean again.
        expect(self.page).to_have_url(self.url + '/portfolio/', timeout=180000)
        expect(self.page.locator('.index')).to_have_css('opacity', '1', timeout=120000)

    def test_reduced_motion_goes_straight(self):
        self.open(motion='reduce')
        expect(self.page.locator('body')).to_have_class(re.compile('has-drawer'), timeout=180000)
        self.page.locator('.rows a').first.click()
        expect(self.page).to_have_url(re.compile(r'/portfolio/[a-z0-9-]+/$'))

    def test_without_3d_the_list_remains(self):
        self.page.add_init_script("HTMLCanvasElement.prototype.getContext = () => null")
        self.open()
        self.page.wait_for_timeout(1500)
        expect(self.page.locator('body')).not_to_have_class(re.compile('has-drawer'))
        self.page.locator('.rows a').first.click()
        expect(self.page.locator('.opening h1')).to_be_visible()

    def test_drawings_enlarge(self):
        self.page.goto(f'{self.url}/portfolio/{SLUGS[0]}/')
        look = self.page.locator('.look').first
        look.click()
        viewer = self.page.locator('.viewer')
        expect(viewer).to_be_visible()
        image = viewer.locator('img')
        expect(image).to_have_attribute('src', re.compile(r'-z\.webp$'))
        whole = image.bounding_box()
        self.assertLessEqual(whole['height'], 541)
        image.click()
        self.assertGreater(image.bounding_box()['width'], whole['width'] * 1.5)
        self.page.keyboard.press('Escape')
        expect(viewer).not_to_be_visible()
        expect(look).to_be_focused()
        self.assertIn(f'/portfolio/{SLUGS[0]}/', self.page.url)

    def test_phone_fits(self):
        self.new_context(viewport={'width': 390, 'height': 760}, has_touch=True, is_mobile=True, reduced_motion='reduce')
        for path in ['', *[s + '/' for s in SLUGS]]:
            self.page.goto(f'{self.url}/portfolio/{path}')
            self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'), 390)
        self.page.goto(f'{self.url}/portfolio/')
        self.assertLess(self.page.locator('.rows a').first.bounding_box()['y'], 760)


if __name__ == '__main__':
    unittest.main(verbosity=2)
