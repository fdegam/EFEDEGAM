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
        look = self.page.locator('figure .look').first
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

    def test_bottle_turns_comes_close_and_steps_back(self):
        self.page.emulate_media(reduced_motion='reduce')
        self.page.goto(f'{self.url}/portfolio/de-piedra-y-miel/?debug', wait_until='domcontentloaded')
        stage = self.page.locator('[data-bottle]')
        stage.scroll_into_view_if_needed()
        self.page.wait_for_function('window.__bottle', timeout=60000)
        expect(stage).to_have_class(re.compile('is-raised'))
        state = lambda: self.page.evaluate('({...__bottle.state})')
        near = lambda value: self.page.wait_for_function(f'__bottle.state.near === {value}')
        bottle = stage.locator('canvas')
        bottle.evaluate("e => e.scrollIntoView({block: 'start', behavior: 'instant'})")
        box = bottle.bounding_box()
        x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] * 0.6
        before = state()['yaw']
        self.page.mouse.move(x, y)
        self.page.mouse.down()
        self.page.mouse.move(x + 120, y, steps=4)
        self.page.mouse.up()
        self.assertGreater(state()['yaw'], before + 0.5)
        self.assertEqual(state()['near'], 0, 'Turning it is not pressing it')
        # By the neck it tilts instead, and the mead runs to stay level.
        turned = state()['yaw']
        standing = self.page.evaluate('__bottle.mead.w')
        neck = box['y'] + box['height'] * 0.12
        self.page.mouse.move(x, neck)
        self.page.mouse.down()
        self.page.mouse.move(x + 200, neck, steps=5)
        self.page.wait_for_function('Math.abs(__bottle.mead.y - Math.cos(__bottle.state.roll)) < 0.02 && __bottle.state.roll < -0.8')
        self.assertEqual(state()['yaw'], turned)
        self.assertLess(self.page.evaluate('__bottle.mead.w'), standing - 0.5)
        self.page.mouse.up()
        self.page.wait_for_function('__bottle.state.roll === 0')
        self.page.mouse.click(x, y)
        near(1)
        bottle.press('Escape')  # steps back from the bottle, not from the page
        near(0)
        bottle.press('Enter')
        near(1)
        self.assertIn('/de-piedra-y-miel/', self.page.url)

    def test_panels_come_out_and_open(self):
        self.page.emulate_media(reduced_motion='reduce')
        self.page.goto(f'{self.url}/portfolio/de-piedra-y-miel/?debug', wait_until='domcontentloaded')
        self.page.wait_for_function('window.__bottle', timeout=60000)
        self.assertEqual(self.page.evaluate('__bottle.ring.out'), -1, 'The bottle is first')
        self.page.wait_for_function('__bottle.ring.panels.some(p => p.mesh.visible && p.uniforms.shown.value === 1)', timeout=30000)
        # Where each panel in sight is on the screen.
        spots = lambda: self.page.evaluate("""() => { const box = __bottle.canvas.getBoundingClientRect();
            return __bottle.ring.panels.filter(p => p.mesh.visible).map(p => { const v = p.mesh.position.clone().project(__bottle.camera);
              return { i: p.i, x: box.x + (v.x + 1) / 2 * box.width, y: box.y + (1 - v.y) / 2 * box.height }; })
              .filter(s => s.x > 60 && s.x < innerWidth - 60 && Math.abs(s.x - innerWidth / 2) > 150); }""")
        # Dragged, they go round and nothing opens.
        viewer = self.page.locator('.viewer')
        first = spots()[0]
        at = self.page.evaluate('__bottle.ring.move.at')
        yaw = self.page.evaluate('__bottle.state.yaw')
        self.page.mouse.move(first['x'], first['y'])
        self.page.mouse.down()
        self.page.mouse.move(first['x'] + 60, first['y'], steps=4)
        self.page.mouse.up()
        self.assertLess(self.page.evaluate('__bottle.ring.move.at'), at - 0.3)
        self.assertEqual(self.page.evaluate('__bottle.state.yaw'), yaw)
        expect(viewer).to_be_hidden()
        # Pressed, it is seen whole.
        self.page.wait_for_timeout(300)
        spot = spots()[0]
        self.page.mouse.click(spot['x'], spot['y'])
        expect(viewer).to_be_visible()
        links = self.page.locator('.panels a')
        self.assertEqual(viewer.get_attribute('aria-label'), links.nth(spot['i']).locator('img').get_attribute('alt'))
        self.page.keyboard.press('Escape')
        expect(viewer).to_be_hidden()
        self.assertIn('/de-piedra-y-miel/', self.page.url)
        # From the keyboard, the one in turn is marked beside the bottle.
        self.page.locator('.bottle').focus()
        self.page.keyboard.press('Tab')
        self.page.wait_for_function('__bottle.ring.panels.some(p => p.uniforms.picked.value === 1 && p.mesh.visible)')
        self.page.keyboard.press('Enter')
        expect(viewer).to_be_visible()

    @unittest.skipUnless((ROOT / 'assets/projects/de-piedra-y-miel/paseo/paseo.json').is_file(), 'Without its model nothing is said over the bottle')
    def test_bottle_leaves_its_line_readable(self):
        for width, height in [(360, 640), (390, 760), (740, 360), (1280, 800)]:
            with self.subTest(width=width, height=height):
                self.new_context(viewport={'width': width, 'height': height}, reduced_motion='no-preference')
                self.page.goto(f'{self.url}/portfolio/de-piedra-y-miel/?debug', wait_until='domcontentloaded')
                self.page.wait_for_function('window.__bottle', timeout=60000)
                said = self.page.locator('.stage-walk')
                expect(said).to_be_visible(timeout=30000)
                # With the panels out, and the clock by hand: the frames here are slow.
                self.page.evaluate('() => { __bottle.ring.comeOut(); for (let t = 0; t < 6; t += 0.05) __bottle.step(0.05); }')
                self.assertGreater(self.page.evaluate('__bottle.cap()'), said.evaluate('e => e.getBoundingClientRect().bottom') + 6)

    def test_opening_without_3d_keeps_its_pictures(self):
        self.page.add_init_script("HTMLCanvasElement.prototype.getContext = () => null")
        self.page.goto(f'{self.url}/portfolio/de-piedra-y-miel/', wait_until='domcontentloaded')
        expect(self.page.locator('.stage')).to_have_class(re.compile('is-flat'), timeout=30000)
        expect(self.page.locator('.stage-box img')).to_be_visible()
        expect(self.page.locator('[data-bottle] canvas')).to_have_count(0)
        expect(self.page.locator('.stage-hint')).to_be_hidden()
        self.page.locator('.panels a').first.click()
        expect(self.page.locator('.viewer')).to_be_visible()

    @unittest.skipUnless((ROOT / 'assets/projects/de-piedra-y-miel/paseo/paseo.json').is_file(), 'Without its model there is no walk')
    def test_bottle_opens_the_walk_and_lets_out(self):
        self.new_context(viewport={'width': 640, 'height': 480}, reduced_motion='no-preference')
        self.page.goto(f'{self.url}/portfolio/de-piedra-y-miel/?debug', wait_until='domcontentloaded')
        self.page.wait_for_function('window.__bottle', timeout=60000)
        expect(self.page.locator('.stage-walk')).to_be_visible()
        expect(self.page.locator('.stage-near')).to_be_hidden()
        # It takes shape once: its picture is not seen before.
        expect(self.page.locator('.stage-box img')).to_be_hidden()
        # Once it has gathered, pressing the bottle goes in: no need to come close first.
        box = self.page.locator('.bottle').bounding_box()
        self.page.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] * 0.3)
        expect(self.page.get_by_role('dialog', name='Paseo por el monasterio')).to_be_visible(timeout=60000)
        self.page.wait_for_function("__walk.floor && __walk.gauged && __walk.rooms.find(r => r.id === 'sur').group", timeout=90000)
        expect(self.page.locator('main')).to_have_js_property('inert', True)
        # Every room was modelled again and brings its light; the garden of the cloister is planted.
        self.assertEqual(self.page.evaluate("__walk.rooms.filter(r => !r.light).map(r => r.id)"), [])
        # The hands of whoever walks, and the clock by hand: the frames here are slow.
        walk = lambda keys, seconds: self.page.evaluate("""([keys, seconds]) => { const w = __walk, send = (type) => keys.forEach((key) => dispatchEvent(new KeyboardEvent(type, { key, cancelable: true })));
            send('keydown'); for (let t = 0; t < seconds; t += 1 / 30) w.advance(1 / 30); send('keyup');
            return { fly: w.me.fly, x: w.me.x, y: w.me.y, room: w.rooms[w.me.room]?.id }; }""", [keys, seconds])
        # First it comes down from the air by itself, with no key held.
        self.assertEqual(walk([], 12)['fly'], 1)
        start = walk([], 1)
        self.assertEqual(start['room'], 'sur')
        # It stops before the gate, facing it; and W goes in under its arch.
        self.assertGreater(start['x'], 40)
        gate = walk(['w'], 8)
        self.assertLess(gate['x'], start['x'] - 5)
        self.assertLess(abs(self.page.evaluate('__walk.me.tilt')), 0.03)  # the eyes come down to the path as one walks
        # In through the door with W, and back out with S; from one room to another.
        self.page.evaluate("() => { const { me } = __walk; [me.x, me.y, me.z, me.ground, me.yaw] = [9.5, -1.5, -4.02, -4.02, -.142]; }")
        start = walk([], 1)
        there = walk(['w'], 8)
        self.assertGreater(there['y'], start['y'] + 5)
        self.assertNotEqual(there['room'], 'sur')
        self.assertLess(walk(['s'], 2)['y'], there['y'] - 2)
        side = walk([], 1)
        self.assertNotEqual(round(walk(['d'], 1)['x'], 1), round(side['x'], 1))
        # The name of the room opens the list of them all; Escape closes it, and pressing one takes there.
        name = self.page.locator('.walk-place button')
        rooms = self.page.locator('.walk-rooms')
        name.click()
        expect(name).to_have_attribute('aria-expanded', 'true')
        self.assertEqual(rooms.get_by_role('button').all_inner_texts(), ['Desde arriba', 'Portada', 'Claustro', 'Sala capitular',
            'Escalera', 'Laboratorio', 'Oficinas', 'Mirador', 'Bodega', 'Barricas', 'Iglesia', 'Apiario', 'Huertas', 'Salir'])
        self.page.keyboard.press('Escape')
        expect(rooms).to_be_hidden()
        expect(self.page.locator('.walk')).to_have_count(1)
        name.click()
        rooms.get_by_role('button', name='Escalera').click()
        expect(rooms).to_be_hidden()
        self.page.wait_for_function("__walk.rooms.find(r => r.id === 'escalera').group", timeout=60000)
        self.assertEqual(walk([], 4)['room'], 'escalera')
        expect(name).to_have_text('Escalera')
        # Stepping on a spiral stair takes to the floor where it lands.
        self.page.evaluate("() => { const { me } = __walk; [me.x, me.y] = [-5.2, 55.2]; me.yaw = Math.PI; }")
        walk(['w'], 1.5)
        self.page.wait_for_function("__walk.rooms.find(r => r.id === 'primera').group", timeout=60000)
        up = walk([], 4)
        self.assertEqual(up['room'], 'primera')
        # The laboratory sits on its chairs, which are one and the same.
        self.page.wait_for_function("__walk.rooms.find(r => r.id === 'primera').group.children.some(o => o.isInstancedMesh && o.count > 4)", timeout=60000)
        self.assertGreater(self.page.evaluate('__walk.me.z'), 4.5)
        # The room modelled again piece by piece brings its light in an image, and in another what shines reflects.
        name.click()
        rooms.get_by_role('button', name='Bodega').click()
        self.page.wait_for_function("__walk.rooms.find(r => r.id === 'bodega').group", timeout=60000)
        self.assertEqual(walk([], 4)['room'], 'bodega')
        self.assertTrue(self.page.evaluate("() => { const { rooms, draw } = __walk, room = rooms.find(r => r.id === 'bodega'); draw(); return room.lit.light.value.image.width === 2048 && room.lit.mirror.value.image.length === 6; }"))
        # The carts of the barrel room come and go along their rails, never touching, and wait for whoever is near.
        self.page.evaluate("__walk.load(__walk.rooms.findIndex(r => r.id === 'barricas'))")
        self.page.wait_for_function('__walk.rails', timeout=90000)  # they come last, after the rooms next door
        carts = self.page.evaluate("""() => { const { rails } = __walk, seen = rails.runs.map(() => [1e9, -1e9]); let least = 1e9, jump = 0;
            for (let t = 0; t < 400; t += .1) { const was = rails.runs.map(r => r.s); rails.advance(.1, null);
              rails.runs.forEach((r, i) => { jump = Math.max(jump, Math.abs(r.s - was[i])); seen[i] = [Math.min(seen[i][0], r.s), Math.max(seen[i][1], r.s)];
                for (let j = 0; j < i; j++) least = Math.min(least, Math.hypot(r.at[0] - rails.runs[j].at[0], r.at[1] - rails.runs[j].at[1])); }); }
            const run = rails.runs[3]; while (run.v < .2) rails.advance(.1, null);
            const me = { x: run.at[0], y: run.at[1] + run.to * 1.5 }, from = run.s; for (let t = 0; t < 20; t += .1) rails.advance(.1, me);
            return { whole: seen.every(([a, b], i) => a === 0 && b === rails.runs[i].sum.at(-1)), least, jump, stopped: run.v, on: Math.abs(run.s - from) }; }""")
        self.assertTrue(carts['whole'], carts)
        self.assertGreater(carts['least'], 1.3)
        self.assertLess(carts['jump'], 0.03)
        self.assertEqual(carts['stopped'], 0)
        self.assertLess(carts['on'], 0.3)
        # Up to the view one arrived from, where the list still opens; and down into the place one chooses.
        name.click()
        rooms.get_by_role('button', name='Desde arriba').click()
        self.assertEqual(walk([], 12)['fly'], 0)
        expect(name).to_have_text('Desde arriba')
        name.click()
        rooms.get_by_role('button', name='Apiario').click()
        self.page.wait_for_function("__walk.rooms.find(r => r.id === 'apiario').group", timeout=60000)
        down = walk([], 12)
        self.assertEqual((down['fly'], down['room']), (1, 'apiario'))
        expect(name).to_have_text('Apiario')
        # And out in the orchards, with the front the tractors are parked at.
        name.click()
        rooms.get_by_role('button', name='Huertas').click()
        self.page.wait_for_function("__walk.rooms.find(r => r.id === 'norte').group", timeout=60000)
        self.assertEqual(walk([], 4)['room'], 'norte')
        expect(name).to_have_text('Huertas')
        # The wheel never leaves: only Escape does.
        self.page.evaluate("for (let i = 0; i < 200; i++) __walk.canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }))")
        walk([], 2)
        expect(self.page.locator('.walk')).to_have_count(1)
        name.click()
        rooms.get_by_role('button', name='Salir').click()
        expect(self.page.locator('.walk')).to_have_count(0, timeout=60000)
        self.page.wait_for_function('__bottle.state.dive === 0', timeout=60000)
        # In again, and out with Escape.
        self.page.locator('.bottle').press('Enter')
        expect(self.page.locator('.walk')).to_have_count(1, timeout=60000)
        self.page.keyboard.press('Escape')
        expect(self.page.locator('.walk')).to_have_count(0, timeout=60000)
        self.page.wait_for_function('__bottle.state.dive === 0', timeout=60000)
        self.assertTrue(self.page.evaluate('document.activeElement === __bottle.canvas && !document.querySelector("[inert]")'))
        expect(self.page).to_have_url(f'{self.url}/portfolio/de-piedra-y-miel/?debug')

    def test_bottle_stays_shut_with_reduced_motion(self):
        self.new_context(viewport={'width': 640, 'height': 480}, reduced_motion='reduce')
        self.page.goto(f'{self.url}/portfolio/de-piedra-y-miel/?debug', wait_until='domcontentloaded')
        self.page.wait_for_function('window.__bottle', timeout=60000)
        canvas = self.page.locator('.bottle')
        canvas.press('Enter')
        self.page.wait_for_function('__bottle.state.near === 1')
        canvas.press('Enter')
        self.page.wait_for_function('__bottle.state.near === 0')
        expect(self.page.locator('.stage-walk')).to_be_hidden()
        expect(self.page.locator('.walk')).to_have_count(0)

    def test_phone_fits(self):
        self.new_context(viewport={'width': 390, 'height': 760}, has_touch=True, is_mobile=True, reduced_motion='reduce')
        for path in ['', *[s + '/' for s in SLUGS]]:
            self.page.goto(f'{self.url}/portfolio/{path}')
            self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'), 390)
        self.page.goto(f'{self.url}/portfolio/')
        self.assertLess(self.page.locator('.rows a').first.bounding_box()['y'], 760)


if __name__ == '__main__':
    unittest.main(verbosity=2)
