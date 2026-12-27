"""3D integration checks: python3 tests/check_space.py.

Chromium uses software WebGL here. This checks behavior, not phone GPU speed.
"""
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from pathlib import Path
import re
import time
import shutil
import unittest

from playwright.sync_api import sync_playwright, expect
from check_site import QuietHandler

ROOT = Path(__file__).resolve().parents[1]


class SpaceChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(ROOT)))
        cls.thread = Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.url = f'http://127.0.0.1:{cls.server.server_port}'
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(
            executable_path=shutil.which('chromium') or shutil.which('google-chrome'),
            args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
        )

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def setUp(self):
        self.context = self.browser.new_context(viewport={'width': 960, 'height': 540}, reduced_motion='reduce')
        self.page = self.context.new_page()
        self.page.set_default_timeout(15000)
        self.errors, self.external, self.failed = [], [], []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('request', lambda r: self.external.append(r.url) if not r.url.startswith((self.url, 'blob:', 'data:')) else None)
        self.page.on('response', lambda r: self.failed.append(r.url) if r.status >= 400 else None)

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'JavaScript errors')
        self.assertEqual(self.external, [], 'Unexpected external requests')
        self.assertEqual(self.failed, [], 'Missing resources')

    def load(self, query=''):
        # Shader compilation can block the page for minutes here: no short navigation timeout.
        self.page.goto(self.url + '/' + query, wait_until='domcontentloaded', timeout=180000)
        expect(self.page.locator('#sceneViewport')).to_have_class(re.compile('is-ready'), timeout=420000)
        self.enter()

    def enter(self):
        # With motion allowed, the loader waits for «Mantener pulsado».
        if self.page.locator('#enterRoom').is_visible():
            self.hold_sphere(1.6)

    def hold_sphere(self, seconds):
        box = self.page.locator('#enterRoom').bounding_box()
        self.page.mouse.move(box['x'] + box['width'] / 2, box['y'] + 60)
        self.page.mouse.down()
        self.page.wait_for_timeout(int(seconds * 1000))
        self.page.mouse.up()

    def key(self, target):
        """The room's buttons are only for the keyboard: reach one and press it."""
        button = self.page.locator(target) if isinstance(target, str) else target
        button.focus()
        self.page.keyboard.press('Enter')

    def press_drawer(self, name):
        point = self.page.evaluate("async id => (await import('./scripts/space/app.js')).getRoomState().drawerScreen(id)", name)
        self.page.mouse.click(point['x'], point['y'])

    def state(self):
        return self.page.evaluate("async () => (await import('./scripts/space/app.js')).getRoomState()")

    def wait_state(self, expression):
        # Software WebGL draws about one frame per second at this size; the
        # drawer and its folders need ~20 frames to settle.
        deadline = time.monotonic() + 45
        while time.monotonic() < deadline:
            result = self.page.evaluate(
                "async () => { const s=(await import('./scripts/space/app.js')).getRoomState(); return " + expression + "; }"
            )
            if result:
                return
            self.page.wait_for_timeout(50)
        self.fail('Scene did not reach expected state: ' + expression)

    def test_initial_camera_resources_and_instancing(self):
        self.load()
        expected = self.page.request.get(self.url + '/assets/models/room.json').json()['camera']
        current = self.state()
        for a, b in zip(current['camera']['position'], expected['position']):
            self.assertAlmostEqual(a, b, places=4)
        # Named drawers carry stickers and name cards in 3D; the HTML shortcut
        # stays for the keyboard and appears only when focused.
        self.assertEqual(current['labels'], 6)
        expect(self.page.locator('#projectHotspot')).to_have_css('opacity', '0')
        self.page.locator('#projectHotspot').focus()
        self.page.keyboard.press('Tab')
        self.page.keyboard.press('Shift+Tab')
        expect(self.page.locator('#projectHotspot')).to_have_css('opacity', '1')
        self.assertLess(current['render']['calls'], 50, 'Repeated drawers should be instanced')
        self.assertGreater(current['render']['triangles'], 10000, 'The actual model must render')
        self.assertFalse(self.page.evaluate('document.documentElement.scrollWidth > innerWidth'))

    def test_keyboard_movement_wheel_limits_and_home(self):
        self.load()
        before = self.state()['camera']
        self.page.locator('#roomCanvas').focus()
        self.page.keyboard.down('w')
        self.wait_state('s.camera.position[2] < ' + str(before['position'][2] - .12))
        self.page.keyboard.up('w')
        self.assertLess(self.state()['camera']['position'][2], before['position'][2] - .1)
        for direction, edge in [(-1, 'minZ'), (1, 'maxZ')]:
            self.page.locator('#roomCanvas').evaluate('''(canvas, direction) => {
              for(let i=0; i<40; i++)canvas.dispatchEvent(new WheelEvent('wheel', {deltaY:direction*2000, cancelable:true}));
            }''', direction)
            state = self.state()
            self.assertAlmostEqual(state['camera']['position'][2], state['bounds'][edge], places=4)
        self.key('#resetCamera')
        self.assertEqual(self.state()['camera'], before)

    def test_drag_rotates_without_opening_a_drawer(self):
        self.load()
        before = self.state()['camera']['quaternion']
        self.page.mouse.move(300, 300)
        self.page.mouse.down()
        self.page.mouse.move(500, 350, steps=8)
        self.page.mouse.up()
        current = self.state()
        self.assertNotEqual(current['camera']['quaternion'], before)
        self.assertFalse(current['selected'])
        self.key('#resetCamera')

    def test_focus_open_projects_and_return(self):
        self.load()
        before = self.state()['camera']
        self.page.locator('#projectHotspot').focus()
        self.page.keyboard.press('Enter')
        expect(self.page.locator('#toggleDrawer')).to_be_focused()
        # One press is enough: it goes there and opens.
        opened = self.state()
        self.assertTrue(opened['selected'])
        self.assertTrue(opened['isOpen'])
        self.assertLess(opened['camera']['position'][2], before['position'][2])
        # Each folder is a real project with a page of its own.
        for link in self.page.locator('#projectChoices a').all():
            self.assertRegex(link.get_attribute('href'), r'^portfolio/[a-z0-9-]+/$')
        self.key('#backToExplore')
        self.assertEqual(self.state()['camera'], before)
        self.assertFalse(self.state()['selected'])
        self.key('#resetCamera')
        self.assertFalse(self.state()['isOpen'])

    def test_a_project_opens_and_returns_to_the_open_drawer(self):
        # Without motion: straight to the page, and straight back to the drawer.
        self.load()
        self.key('#focusProjects')
        self.key(self.page.locator('#projectChoices a').first)
        expect(self.page).to_have_url(re.compile(r'/portfolio/[a-z0-9-]+/$'))
        self.page.locator('#back').click()
        expect(self.page.locator('#sceneViewport')).to_have_class(re.compile('is-ready'), timeout=420000)
        state = self.state()
        self.assertTrue(state['isOpen'])
        self.assertTrue(state['selected'])
        self.assertFalse(state['taking'])
        self.assertEqual(self.page.evaluate('location.search'), '')

    def test_folder_comes_out_becomes_the_page_and_goes_back(self):
        self.page.emulate_media(reduced_motion='no-preference')
        self.load('?debug&sinintro&sinparpadeo&sinsalida')
        self.page.evaluate("__efedegam.drawer('C07_F06', true)")
        self.wait_state('s.isOpen && s.drawerZ > 0')
        self.key(self.page.locator('#projectChoices a').first)
        self.wait_state('s.taking && s.folderOut === 1')
        expect(self.page.locator('#folderSheet')).to_have_css('opacity', '1')
        self.page.mouse.click(480, 270)  # nothing else can be pressed meanwhile
        self.assertTrue(self.state()['taking'])
        # The browser's arrow, with the room still in its memory.
        self.page.evaluate("dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}))")
        self.wait_state('!s.taking && s.folderOut === null')
        expect(self.page.locator('#folderSheet')).to_have_css('opacity', '0')
        self.assertTrue(self.state()['isOpen'])

    def test_mobile_touch_controls_and_dialog(self):
        self.context.close()
        self.context = self.browser.new_context(viewport={'width':390,'height':844}, has_touch=True, is_mobile=True, reduced_motion='reduce')
        self.page = self.context.new_page()
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.load()
        # No on-screen arrows: on a phone you walk by touching the floor.
        expect(self.page.locator('[data-move]')).to_have_count(0)
        before = self.state()['camera']['position']
        self.page.touchscreen.tap(195, 690)
        self.wait_state('s.camera.position[2] !== ' + str(before[2]) + ' || s.camera.position[0] !== ' + str(before[0]))
        self.assertNotEqual(self.state()['camera']['position'], before)
        self.key('#focusProjects')
        expect(self.page.locator('#projectChoices a').last).to_be_attached()
        self.key('#backToExplore')
        # Nothing explains the room on screen: no buttons, no cards.
        self.page.touchscreen.tap(195, 690)
        expect(self.page.locator('.space-bottom')).to_have_css('opacity', '0')

    def test_a_finger_opens_the_projects_through_the_figure(self):
        # From the door the person of light stands before drawer 023: it must not take its press.
        self.context.close()
        self.context = self.browser.new_context(viewport={'width':390,'height':844}, has_touch=True, is_mobile=True, reduced_motion='reduce')
        self.page = self.context.new_page()
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.load('?debug')
        at = self.page.evaluate("""() => { const e = __efedegam, d = e.drawers.find((d) => d.special?.kind === 'projects');
            const v = d.node.getWorldPosition(new e.THREE.Vector3()); v.z += .03; v.project(e.camera);
            return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }""")
        self.page.touchscreen.tap(*at)
        self.wait_state('s.isOpen && s.selected')
        # Only folders of projects, all of them within reach of a finger.
        for i in range(self.page.locator('#projectChoices a').count()):
            x, y = self.page.evaluate('(i) => __efedegam.folderAt(i)', i)
            self.assertTrue(10 < x < 380 and 60 < y < 800, (x, y))
        self.page.touchscreen.tap(*self.page.evaluate('__efedegam.folderAt(0)'))
        expect(self.page).to_have_url(re.compile(r'/portfolio/[a-z0-9-]+/$'))

    def test_floor_destination_and_physical_drawer_click(self):
        self.load()
        initial = self.state()['camera']['position']
        self.page.mouse.click(750, 390)
        self.assertNotEqual(self.state()['camera']['position'], initial)
        self.key('#resetCamera')
        # Walk closer before clicking a physical part of the drawer outside
        # its HTML label; this exercises the model raycast, not the shortcut.
        self.page.locator('#roomCanvas').evaluate("canvas => {for(let i=0;i<14;i++)canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:-1000,cancelable:true}));}")
        target = self.state()['drawerTarget']
        self.page.mouse.click(target['x'], target['y'])
        # One press opens it, and with no card; once more closes it.
        self.wait_state('s.selected && s.isOpen')
        expect(self.page.locator('#drawerPanel')).to_have_css('opacity', '0')
        self.press_drawer('C07_F06')
        self.wait_state('!s.isOpen && !s.selected')

    def test_entrance_sequence_brakes_in_front_of_archive(self):
        self.page.emulate_media(reduced_motion='no-preference')
        self.page.goto(self.url + '/', wait_until='domcontentloaded', timeout=180000)
        expect(self.page.locator('#sceneViewport')).to_have_class(re.compile('is-ready'), timeout=420000)
        expect(self.page.locator('#enterRoom')).to_be_visible()
        self.assertTrue(self.state()['awaitingEnter'])
        # Where the camera is as the entrance begins, read from inside: a
        # reading from here can arrive seconds late.
        self.page.evaluate('''async () => {
          const { getRoomState } = await import('./scripts/space/app.js');
          const timer = setInterval(() => {
            const s = getRoomState();
            if (!s.intro) return;
            window.startsAt = s.camera.position[2];
            clearInterval(timer);
          }, 15);
        }''')
        self.hold_sphere(1.6)
        self.page.wait_for_function('window.startsAt !== undefined', timeout=45000)
        start = self.page.evaluate('window.startsAt')
        self.assertTrue(self.state()['sound']['created'], 'Holding unlocks the sound')
        samples = []
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            s = self.state()
            samples.append(s['camera']['position'][2])
            if not s['intro']:
                break
            self.page.wait_for_timeout(20)
        final = self.state()
        self.assertFalse(final['intro'], 'Entrance must end by itself')
        self.assertAlmostEqual(final['camera']['position'][2], 2.95, places=3)
        # The construction is over: whole room drawn, fully lit, no lines left.
        self.assertFalse(final['building'])
        self.assertGreaterEqual(final['reveal']['radius'], 1000)
        self.assertEqual(final['reveal']['power'], 1)
        self.assertEqual(final['reveal']['lines'], 0)
        self.assertTrue(final['figure']['inScene'])
        self.assertGreater(final['figure']['points'], 20000)
        self.assertFalse(final['title']['visible'])
        self.assertFalse(final['title']['kept'], 'The mercury gives its memory back')
        self.assertGreater(start, 6, 'The entrance starts far from the archive')
        self.assertEqual(final['openDrawers'], [])
        expect(self.page.locator('#introTitle')).to_be_hidden()
        expect(self.page.locator('#lightSwitch')).to_be_visible()

    def test_title_runs_together_in_mercury_behind_the_figure(self):
        self.page.set_viewport_size({'width': 480, 'height': 270})
        self.page.emulate_media(reduced_motion='no-preference')
        self.page.goto(self.url + '/?debug&sinparpadeo', wait_until='domcontentloaded', timeout=180000)
        self.wait_state('s.intro')
        seen = self.page.evaluate("""async () => {
          const { getRoomState } = await import('./scripts/space/app.js');
          const { scene, renderer, camera, introAt, frame } = window.__efedegam;
          const gl = renderer.getContext(), out = {};
          const metal = scene.getObjectByName('Mercury_Title');
          // How much of the picture the liquid changes: the frame, and the word in thirds.
          const shot = () => { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, d = new Uint8Array(w * h * 4);
            renderer.render(scene, camera); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); return { w, h, d }; };
          for (const ms of [800, 3400, 6900]) {
            introAt(ms); frame();
            const group = metal.parent, shown = group.visible, a = shot();
            group.visible = false; const b = shot(); group.visible = shown;
            const word = [0, 0, 0]; let frameOf = 0, middle = 0;
            for (let i = 0; i < a.d.length; i += 4) {
              if (Math.abs(a.d[i] - b.d[i]) + Math.abs(a.d[i + 2] - b.d[i + 2]) < 40) continue;
              const x = (i / 4) % a.w / a.w, y = Math.floor(i / 4 / a.w) / a.h;
              if (x < 0.07 || x > 0.93 || y < 0.12 || y > 0.88) frameOf++;
              else if (y > 0.35 && y < 0.8) { middle++; word[Math.min(2, Math.floor((x - 0.07) / 0.287))]++; }
            }
            out[ms] = { light: shown, metal: metal.visible, frameOf, middle, word };
          }
          return { ...out, error: gl.getError() };
        }""")
        self.assertEqual(seen['error'], 0)
        self.assertTrue(seen['800']['light'], 'Motes stay in the air after the burst')
        self.assertFalse(seen['800']['metal'], 'They have not melted yet')
        self.assertGreater(seen['3400']['frameOf'], 1500, 'The creeper frames the screen first')
        self.assertLess(seen['3400']['middle'], seen['3400']['frameOf'] / 3)
        self.assertTrue(all(p > 800 for p in seen['6900']['word']), seen)
        self.page.keyboard.press('Escape')
        state = self.state()
        self.assertFalse(state['intro'])
        self.assertFalse(state['title']['kept'], 'Skipping frees it, too')

    def test_skip_entrance(self):
        self.page.emulate_media(reduced_motion='no-preference')
        self.page.goto(self.url + '/', wait_until='domcontentloaded', timeout=180000)
        expect(self.page.locator('#sceneViewport')).to_have_class(re.compile('is-ready'), timeout=420000)
        expect(self.page.locator('#enterRoom')).to_be_visible()
        self.assertTrue(self.state()['awaitingEnter'])
        self.hold_sphere(1.6)
        self.wait_state('s.intro')
        self.assertTrue(self.state()['sound']['created'], 'Holding unlocks the sound')
        # No button: Escape, a click or a drag end it.
        self.page.keyboard.press('Escape')
        state = self.state()
        self.assertFalse(state['intro'])
        self.assertAlmostEqual(state['camera']['position'][2], 2.95, places=4)
        self.assertFalse(state['building'], 'Skipping must leave the room built')
        self.assertGreaterEqual(state['reveal']['radius'], 1000)
        self.assertEqual(state['reveal']['power'], 1)

    def test_every_drawer_opens_independently(self):
        self.load()
        self.assertEqual(self.state()['drawerCount'], 156)
        self.page.locator('#roomCanvas').evaluate("canvas => {for(let i=0;i<14;i++)canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:-1000,cancelable:true}));}")
        for drawer in ['C05_F07', 'C08_F10']:
            point = self.page.evaluate("async id => (await import('./scripts/space/app.js')).getRoomState().drawerScreen(id)", drawer)
            self.page.mouse.click(point['x'] - 30, point['y'] + 12)
        self.assertEqual(sorted(self.state()['openDrawers']), ['C05_F07', 'C08_F10'])
        self.assertFalse(self.state()['selected'], 'Plain drawers open in place')
        point = self.page.evaluate("async () => (await import('./scripts/space/app.js')).getRoomState().drawerScreen('C05_F07')")
        self.page.mouse.click(point['x'] - 30, point['y'] + 12)
        self.assertEqual(self.state()['openDrawers'], ['C08_F10'])
        self.key('#resetCamera')
        self.assertEqual(self.state()['openDrawers'], [])

    def test_ctrl_key_switches_the_lights(self):
        self.load()
        key = self.page.locator('#lightSwitch')
        expect(key).to_be_visible()
        self.assertTrue(self.state()['lights']['on'])
        key.click()
        self.wait_state('!s.lights.on && s.lights.power <= 0.05')
        expect(key).to_have_attribute('aria-pressed', 'true')
        # Ctrl combined with another key is not a light switch.
        self.page.keyboard.press('Control+c')
        self.assertFalse(self.state()['lights']['on'])
        # The physical Ctrl key, pressed alone, switches them back on.
        self.page.keyboard.press('Control')
        self.wait_state('s.lights.on && s.lights.power === 1')
        expect(key).to_have_attribute('aria-pressed', 'false')

    def test_sphere_opens_only_when_held(self):
        self.page.emulate_media(reduced_motion='no-preference')
        self.page.goto(self.url + '/', wait_until='domcontentloaded', timeout=180000)
        expect(self.page.locator('#enterRoom')).to_be_visible(timeout=420000)
        expect(self.page.locator('#enterRoom')).to_have_text(re.compile(r'^\s*Mantener pulsado\s*$'))
        # Released at once: nothing opens, the sphere calms down.
        self.hold_sphere(0.4)
        self.page.wait_for_timeout(600)
        state = self.state()
        self.assertTrue(state['awaitingEnter'])
        self.assertFalse(state['entrance']['opened'])
        # Held with the keyboard for a moment: it bursts and the room builds.
        self.page.locator('#enterRoom').focus()
        self.page.keyboard.down('Space')
        self.page.wait_for_timeout(1600)
        self.page.keyboard.up('Space')
        self.wait_state('s.entrance.opened && s.intro && !s.awaitingEnter')
        expect(self.page.locator('#loadingState')).to_be_hidden()

    def test_a_finger_opens_on_release_with_its_sound(self):
        # Browsers only let a page sound after a gesture, and a finger counts
        # when it lifts. Playwright grants that permission with every question
        # to the page, so here the page keeps its own diary, read at the end.
        browser = self.playwright.chromium.launch(
            executable_path=shutil.which('chromium') or shutil.which('google-chrome'),
            args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
                  '--autoplay-policy=document-user-activation-required'],
        )
        try:
            context = browser.new_context(viewport={'width': 195, 'height': 422}, has_touch=True, is_mobile=True)
            page = context.new_page()
            page.add_init_script("""
              window.diary = []; let context = null;
              const Real = window.AudioContext;
              window.AudioContext = class extends Real { constructor(...a) { super(...a); context = this; } };
              const note = (what) => window.diary.push({ what, sound: context?.state ?? 'none',
                open: document.querySelector('#enterRoom')?.hidden, label: document.querySelector('.enter-label')?.textContent.trim() });
              for (const name of ['pointerdown', 'pointerup']) addEventListener(name, () => note(name), true);
            """)
            page.goto(self.url + '/', wait_until='commit')
            time.sleep(16)
            touch = context.new_cdp_session(page)
            def press(seconds):
                touch.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 97, 'y': 190}]})
                time.sleep(seconds)
                touch.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
            press(3)
            time.sleep(3)
            diary = page.evaluate('window.diary')
            state = page.evaluate("async () => (await import('./scripts/space/app.js')).getRoomState()")
        finally:
            browser.close()
        down, up = diary[:2]
        self.assertEqual((down['what'], up['what']), ('pointerdown', 'pointerup'))
        self.assertFalse(down['open'], 'The sphere was ready before the press')
        self.assertFalse(up['open'], 'Under the finger, it waits: nothing could sound yet')
        self.assertEqual(up['label'], 'Suelta para abrir')
        self.assertTrue(state['entrance']['opened'])
        self.assertTrue(state['sound']['running'])
        self.assertIn('burst', state['sound']['intro']['played'], 'The burst is heard')
        self.assertIn('liquid', state['sound']['intro']['played'], 'So is the mercury')

    def test_person_of_light_opens_about(self):
        self.load('?sinparpadeo')
        # The figure is on screen from the reference view: press it.
        box = self.page.evaluate('''async () => {
          const m = await import('./scripts/space/app.js');
          return m.getRoomState().camera;
        }''')
        self.assertIsNotNone(box)
        self.page.locator('#aboutHotspot').focus()
        self.page.keyboard.press('Enter')
        self.wait_state('s.about')
        expect(self.page.locator('#aboutPanel')).to_be_visible()
        expect(self.page.locator('#aboutTitle')).to_contain_text('Sobre mí')
        self.wait_state("s.part?.zone === 'torso' && s.part.painted")
        self.page.keyboard.press('Escape')
        self.wait_state('!s.about && !s.part')
        expect(self.page.locator('#aboutPanel')).to_be_hidden()

    def press_bone(self, name):
        """Presses the Modulor on the middle of a bone, as a visitor would."""
        at = self.page.evaluate('''async (name) => {
          const [THREE, app, body] = await Promise.all([import('three'),
            import('./scripts/space/app.js'), import('./scripts/space/human-points.js')]);
          const s = app.getRoomState(), b = body.BONES.find((b) => b.name === name);
          const camera = new THREE.PerspectiveCamera(s.camera.fov, innerWidth / innerHeight, 0.01, 50);
          camera.position.fromArray(s.camera.position);
          camera.quaternion.fromArray(s.camera.quaternion);
          camera.updateMatrixWorld();
          const p = new THREE.Vector3(...b.pivot).lerp(new THREE.Vector3(...b.tip), 0.5)
            .applyAxisAngle(new THREE.Vector3(0, 1, 0), s.figure.angle)
            .add(new THREE.Vector3(...s.figure.position)).project(camera);
          return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight];
        }''', name)
        self.page.mouse.click(*at)

    def test_each_part_of_the_modulor_opens_a_painting(self):
        paintings = []
        self.page.on('request', lambda r: paintings.append(r.url) if '/assets/paintings/' in r.url or '/assets/apps/' in r.url else None)
        self.load('?sinparpadeo')
        self.wait_state('s.cameras')
        self.assertEqual(paintings, [], 'No painting is downloaded before pressing')
        home = self.state()['camera']['position'][2]
        for bone, zone in [('head', 'cabeza'), ('armR', 'brazo'), ('torso', 'torso'), ('thighL', 'pierna')]:
            with self.subTest(zone):
                self.press_bone(bone)
                self.wait_state(f"s.part?.zone === '{zone}' && s.part.painted")
                # The head stands alone under the sphere; the rest, with «Sobre mí».
                self.assertEqual(self.state()['about'], zone != 'cabeza')
                expect(self.page.locator('#aboutPanel')).to_be_visible(visible=zone != 'cabeza')
                expect(self.page.locator('#workTitle')).not_to_be_empty()
                self.page.keyboard.press('Escape')
                self.wait_state(f'!s.part && Math.abs(s.camera.position[2] - {home}) < 0.01')
        self.assertTrue(paintings)

    def test_parts_from_the_keyboard_never_repeat_the_painting(self):
        self.load('?sinparpadeo')
        for zone in ['mano', 'brazo']:
            seen = []
            for _ in range(3):
                self.page.locator(f'#bodyParts [data-part={zone}]').focus()
                self.page.keyboard.press('Enter')
                self.wait_state(f"s.part?.zone === '{zone}' && s.part.painted")
                seen.append(self.state()['part']['work'])
                self.page.keyboard.press('Escape')
                self.wait_state('!s.part')
            for before, after in zip(seen, seen[1:]):
                self.assertNotEqual(before, after)

    def test_pressing_the_sphere_goes_to_the_application(self):
        self.context.route(re.compile('^https://fdegam'), lambda r: r.fulfill(body='ok'))
        self.load('?sinparpadeo')
        self.page.locator('#bodyParts [data-part=cabeza]').focus()
        self.page.keyboard.press('Enter')
        self.wait_state('s.part?.sphere && s.part.painted')
        links = self.page.locator('#appLinks a').evaluate_all('(l) => l.map((a) => a.href)')
        self.assertEqual(len(links), 3)
        opened = []
        self.context.on('page', lambda p: opened.append(p))
        for x, y in [(480, 150), (440, 120), (520, 180), (450, 200), (530, 110), (480, 90)]:
            self.page.mouse.click(x, y)
            self.page.wait_for_timeout(700)
            self.assertIsNotNone(self.state()['part'], 'Pressing the sphere never closes the scene')
        self.assertTrue(opened, 'A view opens its application')
        for page in opened:
            page.wait_for_load_state()
            self.assertIn(page.url, links)
        self.page.mouse.click(930, 300)  # beside it: back to the room
        self.wait_state('!s.part')

    def test_sound_key_mutes_and_remembers(self):
        self.load()
        key = self.page.locator('#soundSwitch')
        expect(key).to_be_visible()
        expect(key).to_have_attribute('aria-pressed', 'false')
        self.assertFalse(self.state()['sound']['muted'])
        key.click()
        expect(key).to_have_attribute('aria-pressed', 'true')
        self.assertTrue(self.state()['sound']['muted'])
        # The choice survives a reload; «M» switches it back on.
        self.load()
        expect(self.page.locator('#soundSwitch')).to_have_attribute('aria-pressed', 'true')
        self.page.locator('#roomCanvas').focus()
        self.page.keyboard.press('m')
        expect(self.page.locator('#soundSwitch')).to_have_attribute('aria-pressed', 'false')
        self.assertFalse(self.state()['sound']['muted'])

    def test_a_tube_flickers_and_the_room_settles(self):
        self.page.emulate_media(reduced_motion='no-preference')
        self.load('?debug&sinintro&sinparpadeo')
        # Asked in the same breath: the flicker lasts less than a slow frame.
        panels, flickering = self.page.evaluate('''async () => {
          const { getRoomState } = await import('./scripts/space/app.js');
          return [window.__efedegam.flicker([3]), getRoomState().lights.flickering];
        }''')
        self.assertEqual(panels, [3])
        self.assertTrue(flickering)
        self.wait_state('!s.lights.flickering && s.lights.power === 1')
        self.assertTrue(self.state()['lights']['on'])

    def test_plantimania_ivy_takes_the_room(self):
        self.page.goto(self.url + '/?sinsalida', wait_until='domcontentloaded', timeout=180000)
        expect(self.page.locator('#sceneViewport')).to_have_class(re.compile('is-ready'), timeout=420000)
        tag = self.page.locator('.drawer-tag', has_text='PLANTIMANÍA')
        tag.focus()
        self.page.keyboard.press('Enter')
        expect(self.page.locator('#drawerTitle')).to_have_text('Plantimanía')
        self.key('#toggleDrawer')
        state = self.state()
        self.assertEqual(state['ivy']['stage'], 1)
        self.assertGreater(state['ivy']['strokes'], 20000)
        # It burns out the first ceiling tubes; closing the drawer undoes it all.
        self.wait_state('s.lights.power < 0.97')
        self.key('#toggleDrawer')
        self.wait_state('s.ivy.stage === 0 && s.lights.power === 1')
        self.assertEqual(self.state()['ivy']['wild'], 0)
        self.key('#toggleDrawer')
        self.wait_state('s.ivy.stage === 1 && s.lights.power < 0.97')
        # Nobody presses again: it takes the room by itself.
        self.wait_state('s.ivy.stage >= 2')
        # With reduced motion it reaches the green at once; ?sinsalida keeps
        # the test here instead of opening the Plantimanía site.
        self.wait_state('s.ivy.left')
        self.assertEqual(self.state()['ivy']['wild'], 1, 'As loud as it gets')
        self.assertLess(self.state()['lights']['power'], 0.02) # every tube is out
        expect(self.page.locator('.ivy-veil')).to_have_css('opacity', '1')

    def test_acervo_blows_pages_and_opens_the_library(self):
        self.load('?sinsalida')
        self.key(self.page.locator('.drawer-tag', has_text='ACERVO'))
        expect(self.page.locator('#drawerTitle')).to_have_text('Acervo')
        # With the keyboard, a plain link does the same.
        expect(self.page.locator('#drawerLink')).to_have_attribute('href', re.compile('mi-biblioteca'))
        self.key('#toggleDrawer')
        self.wait_state('s.pages?.stage === 1')
        self.assertGreater(self.state()['pages']['count'], 300)
        # Closed, the pages go back in; open again, they come out again.
        self.key('#toggleDrawer')
        self.wait_state('s.pages.stage === 0')
        self.key('#toggleDrawer')
        self.wait_state('s.pages.stage === 1')
        # Also when it is opened again before they are all inside.
        self.page.evaluate("() => { const b = document.querySelector('#toggleDrawer'); b.click(); b.click(); }")
        self.page.wait_for_timeout(1500)
        self.assertEqual(self.state()['pages']['stage'], 1)
        # Nobody presses again: the storm, and then the library (?sinsalida
        # keeps the test here).
        self.wait_state('s.pages.stage === 3 && s.pages.left')
        expect(self.page.locator('.paper-veil')).to_have_css('opacity', '1')

    def test_acervo_goes_on_by_itself_and_can_be_called_off(self):
        self.page.emulate_media(reduced_motion='no-preference')
        self.page.set_viewport_size({'width': 480, 'height': 270}) # more frames per second
        self.load('?debug&sinintro&sinparpadeo&sinsalida')
        # Stepping back in time closes it, and nothing else happens. In one go:
        # from here, a key could arrive once it is under way.
        self.page.evaluate('''async () => {
          const { getRoomState } = await import('./scripts/space/app.js');
          window.__efedegam.drawer('C10_F04', true);
          await new Promise((done) => {
            const timer = setInterval(() => getRoomState().pages?.stage === 1 && done(clearInterval(timer)), 15);
          });
          document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        }''')
        self.wait_state('s.pages.stage === 0')
        self.page.wait_for_timeout(2500)
        self.assertEqual(self.state()['pages']['stage'], 0)
        self.assertNotIn('C10_F04', self.state()['openDrawers'])
        self.assertEqual(self.state()['pages']['wild'], 0, 'Its sound goes down with it')
        # Left alone, the archive shakes, its drawers open and slam, it bursts.
        self.page.evaluate('''async () => {
          const { getRoomState } = await import('./scripts/space/app.js');
          // Counted as they are told to move: too quick for the few frames
          // per second of software WebGL.
          window.slammed = 0;
          for (const d of window.__efedegam.drawers.filter((one) => !one.special)) {
            let target = d.target;
            Object.defineProperty(d, 'target', { get: () => target, set(to) {
              if (target > 0 && to === 0 && getRoomState().pages.rumbling) window.slammed++;
              target = to;
            } });
          }
          window.loudness = [];
          setInterval(() => window.loudness.push(getRoomState().pages.wild), 30);
          window.__efedegam.drawer('C10_F04', true);
        }''')
        self.wait_state('s.pages.stage === 3 && s.pages.left && !s.pages.rumbling')
        self.assertGreater(self.page.evaluate('window.slammed'), 40)
        # The sound follows it: it only ever grows, up to the end.
        loudness = [v for v in self.page.evaluate('window.loudness') if v > 0]
        self.assertEqual(loudness, sorted(loudness))
        self.assertLess(loudness[0], 0.3)
        self.assertEqual(loudness[-1], 1)
        # The ground moved the view, not the visitor.
        for value, expected in zip(self.state()['camera']['position'], [0.5, 1.45, 4.3]):
            self.assertAlmostEqual(value, expected, places=6)

    def test_earthquake_swells_crosses_the_wall_and_ends(self):
        self.load()
        result = self.page.evaluate('''async () => {
          const { ground, arrival, QUAKE } = await import('./scripts/space/quake.js');
          const strongest = (from, to) => {
            let most = 0;
            for (let t = from; t < to; t += 5) {
              const g = ground(t, 0);
              if (g) most = Math.max(most, Math.abs(g.side), Math.abs(g.lift));
            }
            return most;
          };
          return {
            thirds: [0, 1, 2].map((i) => strongest((i * QUAKE.length) / 3, ((i + 1) * QUAKE.length) / 3)),
            crosses: QUAKE.jolts.every((j) => (arrival(j, 3) - arrival(j, -3)) * j.from < 0),
            over: ground(QUAKE.length + QUAKE.fade, 0),
          };
        }''')
        self.assertEqual(result['thirds'], sorted(result['thirds']))
        self.assertTrue(result['crosses'])
        self.assertIsNone(result['over'])

    def test_drawer_trembles_and_smoke_follows_the_cursor(self):
        self.page.emulate_media(reduced_motion='no-preference')
        self.load('?debug&sinintro&sinparpadeo')
        # Under the cursor, the figure waits to be pressed.
        self.page.mouse.move(420, 300)
        self.page.mouse.move(480, 260, steps=6)
        self.wait_state('s.smoke > 0')
        self.wait_state('s.figure.waiting')
        # A tremble is short: on a slow machine a large view could skip it
        # whole between two frames.
        self.page.set_viewport_size({'width': 480, 'height': 270})
        self.page.evaluate("window.__efedegam.drawers.find((d) => d.id === 'C11_F05') && window.__efedegam.focus('C11_F05')")
        self.page.wait_for_function('''() => {
          const d = window.__efedegam.drawers.find((d) => d.id === 'C11_F05');
          return Math.abs(d.node.position.z - d.closedZ) > 0.001;
        }''', polling=30, timeout=45000)
        self.assertEqual(self.state()['openDrawers'], [], 'It trembles, it does not open')

    def test_next_page_gets_ready_only_on_this_address(self):
        self.load()
        asked = []
        self.page.on('request', lambda r: asked.append(r.url))
        rules = self.page.evaluate('''async () => {
          const { warm, prerender } = await import('./scripts/space/departure.js');
          const near = new URL('espacio.html', location.href).href, far = 'https://example.invalid/';
          for (const url of [near, near, far]) { await warm(url); prerender(url); }
          return [...document.querySelectorAll('script[type="speculationrules"]')].map((s) => s.textContent);
        }''')
        self.assertEqual(len(rules), 1, 'Once, and only this address')
        self.assertIn('espacio.html', rules[0])
        self.assertTrue(any('espacio.html' in url for url in asked))
        self.assertFalse(any('example.invalid' in url for url in asked), 'Nobody else hears of the visit')

    def test_named_drawers_keep_their_names(self):
        self.load()
        tags = self.page.locator('.drawer-tag:not(.about-hotspot)')
        expect(tags).to_have_count(5)
        names = [t.lower() for t in tags.all_inner_texts()]
        for name in ['el vacío', 'plantimanía', 'película analógica', 'teléfono', 'acervo']:
            self.assertTrue(any(name in t for t in names), name)
        self.page.locator('.drawer-tag', has_text='EL VACÍO').focus()
        self.page.keyboard.press('Enter')
        self.assertEqual(self.state()['selected'], 'C11_F05')
        expect(self.page.locator('#drawerTitle')).to_have_text('El vacío')
        expect(self.page.locator('#drawerCode')).to_have_text('CAJÓN 099')
        self.key('#toggleDrawer')
        self.assertIn('C11_F05', self.state()['openDrawers'])
        expect(self.page.locator('#projectChoices')).to_be_hidden()

    def test_context_loss_restores_static_poster(self):
        self.load()
        self.page.locator('#roomCanvas').dispatch_event('webglcontextlost', {'cancelable':True})
        expect(self.page.locator('#sceneError')).to_be_visible()
        expect(self.page.locator('#scenePoster')).to_be_visible()
        self.assertFalse(self.state()['ready'])

    def test_no_webgl_fallback(self):
        self.page.add_init_script('''(() => {
          const original = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function(type, ...args) {
            if(type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl')return null;
            return original.call(this, type, ...args);
          };
        })();''')
        self.page.goto(self.url + '/', wait_until='networkidle')
        expect(self.page.locator('#sceneError')).to_be_visible()
        expect(self.page.locator('#scenePoster')).to_be_visible()
        expect(self.page.locator('#sceneViewport')).to_have_attribute('aria-busy', 'false')
        first = self.page.locator('#fallbackProjects a').first
        title = first.locator('.fallback-title').inner_text()
        first.click()
        expect(self.page.locator('h1')).to_have_text(title)

    def test_animated_focus_completes_and_idle_render_stops(self):
        self.page.emulate_media(reduced_motion='no-preference')
        self.load()
        # Not with Enter: during the entrance that key skips it.
        self.page.locator('#focusProjects').evaluate('b => b.click()')
        self.wait_state('s.isOpen && !s.framePending')
        self.assertFalse(self.state()['framePending'], 'Idle scene must stop scheduling frames')
        self.page.keyboard.press('Escape')
        self.wait_state('!s.framePending')
        self.assertFalse(self.state()['selected'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
