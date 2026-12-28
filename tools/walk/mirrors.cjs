/**
 * What the steel and the varnish of each room give back: the room, seen once from its middle.
 *
 *     node tools/walk/mirrors.cjs MODEL [ROOM...]     needs playwright, and python3 with pillow
 *
 * After pack.mjs, with the site served at the address in SITE (http://127.0.0.1:8203). Writes
 * ROOM.espejo.webp beside the rest of the walk, its six sides in a row, and how strong it
 * is in paseo.json and in MODEL/mirrors.json, where pack.mjs finds it the next time.
 */
const { chromium } = require("playwright"),
  { execFileSync } = require("child_process"),
  fs = require("fs"),
  path = require("path");
const [, , MODEL, ...some] = process.argv,
  SITE = process.env.SITE ?? "http://127.0.0.1:8203",
  OUT = path.join(__dirname, "../../assets/projects/de-piedra-y-miel/paseo/"),
  SIZE = 128;
(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }),
    page = await browser.newPage({ viewport: { width: 64, height: 40 } });
  page.on("pageerror", (e) => console.log("ERROR", e.message));
  await page.goto(`${SITE}/portfolio/?debug`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => void import("/scripts/portfolio/walk.js").then((m) => m.enter("/assets/projects/de-piedra-y-miel/paseo/")));
  await page.waitForFunction("window.__walk?.rooms.find((r) => r.id === 'sur').group", null, { timeout: 60000 });
  const index = JSON.parse(fs.readFileSync(OUT + "paseo.json")),
    kept = fs.existsSync(`${MODEL}/mirrors.json`) ? JSON.parse(fs.readFileSync(`${MODEL}/mirrors.json`)) : {};
  for (const room of index.rooms) {
    if (some.length && !some.includes(room.id)) continue;
    delete kept[room.id];
    delete room.mirror;
    fs.rmSync(`${OUT}${room.id}.espejo.webp`, { force: true });
    if (!room.hall || room.hall[3] - room.hall[0] > 119) continue; // outdoors there is only the sky to reflect
    await page.evaluate((id) => __walk.load(__walk.rooms.findIndex((r) => r.id === id)), room.id);
    await page.waitForFunction((id) => __walk.rooms.find((r) => r.id === id).group, room.id, { timeout: 60000 });
    const [strong, raw] = await page.evaluate(
      async ([id, size]) => {
        const { THREE, renderer, scene, root, sky, lamp, daylight, indoors, rooms } = __walk,
          room = rooms.find((r) => r.id === id),
          { group, hall } = room,
          cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType }),
          eye = new THREE.CubeCamera(0.1, 4000, cube),
          [x0, y0, z0, x1, y1, z1] = hall,
          all = [...scene.children, ...root.children],
          shown = all.map((o) => o.visible),
          was = [lamp.value, daylight.value, indoors.value];
        for (const o of all) if (!o.isLight) o.visible = o === root || o === sky || o === group;
        [lamp.value, daylight.value, indoors.value] = [0, 1, room.open ? 0 : 1];
        eye.position.set((x0 + x1) / 2, z0 + Math.min(3.9, (z1 - z0) * 0.55), -(y0 + y1) / 2);
        sky.position.copy(eye.position);
        room.lit.shine.value = 0; // it is not to reflect itself
        eye.updateMatrixWorld();
        eye.update(renderer, scene);
        all.forEach((o, k) => (o.visible = shown[k]));
        [lamp.value, daylight.value, indoors.value] = was;
        const sides = [];
        for (let k = 0; k < 6; k++) {
          const half = new Uint16Array(size * size * 4);
          renderer.readRenderTargetPixels(cube, 0, 0, size, size, half, k);
          sides.push(Float32Array.from(half, THREE.DataUtils.fromHalfFloat));
        }
        cube.dispose();
        const values = sides.flatMap((s) => [...s].filter((_, k) => k % 4 < 3)).sort((a, b) => a - b),
          strong = Math.max(0.05, values[Math.floor(values.length * 0.9985)]),
          out = new Uint8Array(size * 6 * size * 3);
        const print = (v) => ((v = Math.min(1, Math.max(0, v / strong))), Math.round(255 * (v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
        for (let k = 0; k < 6; k++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let c = 0; c < 3; c++) out[(y * size * 6 + k * size + x) * 3 + c] = print(sides[k][(y * size + x) * 4 + c]);
        let text = "";
        for (let k = 0; k < out.length; k += 8192) text += String.fromCharCode(...out.subarray(k, k + 8192));
        return [strong, btoa(text)];
      },
      [room.id, SIZE],
    );
    execFileSync("python3", ["-c", `import sys;from PIL import Image;Image.frombytes('RGB',(${SIZE * 6},${SIZE}),sys.stdin.buffer.read()).save(sys.argv[1],quality=88,method=6)`, `${OUT}${room.id}.espejo.webp`], { input: Buffer.from(raw, "base64") });
    kept[room.id] = room.mirror = +strong.toFixed(4);
    console.log(room.id, "fuerza", room.mirror, fs.statSync(`${OUT}${room.id}.espejo.webp`).size, "bytes");
  }
  fs.writeFileSync(OUT + "paseo.json", JSON.stringify(index));
  fs.writeFileSync(`${MODEL}/mirrors.json`, JSON.stringify(kept));
  await browser.close();
})().catch((e) => (console.log("FALLO", e.message), process.exit(1)));
