import * as THREE from "three";

/**
 * The two keys in the corner («Ctrl» and the sound), as real objects: a
 * sculpted cap with a dished top, standing on its switch. Pressed, the cap
 * travels down and leans towards the finger; released, its spring brings it
 * back. They have a small canvas of their own, drawn only while they move.
 *
 * The HTML buttons stay on top, transparent: they are what is pressed, what
 * the keyboard reaches and what a screen reader reads. This module only
 * watches them (`is-down`, `aria-pressed`). Without WebGL, the CSS keys stay.
 *
 * Units are CSS pixels at desktop size.
 */
const VIEW = { width: 160, height: 104 }; // the canvas, see .keys-3d
const PITCH = 64; // between the centres of the keys
const HALF = 27; // of the cap, at its base
const TALL = 26;
const TRAVEL = 11;
const TILT = 37; // degrees from above
const INK = "#26306e";
const PLASTIC = "#f1ece1";

/** A closed ring of points around a rounded rectangle. */
function ring(halfX, halfZ, r, shiftZ, height) {
  const points = [];
  const CORNER = 9,
    SIDE = 16;
  for (let c = 0; c < 4; c++) {
    const from = (c * Math.PI) / 2;
    const sx = c === 0 || c === 3 ? 1 : -1,
      sz = c < 2 ? 1 : -1;
    const cx = sx * (halfX - r),
      cz = sz * (halfZ - r);
    for (let i = 0; i <= CORNER; i++) {
      const a = from + (i / CORNER) * (Math.PI / 2);
      points.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
    }
    // The straight side up to the next corner.
    const [x0, z0] = points[points.length - 1];
    const along = c % 2 === 0 ? [-2 * (halfX - r) * sx, 0] : [0, -2 * (halfZ - r) * sz];
    for (let i = 1; i < SIDE; i++) points.push([x0 + (along[0] * i) / SIDE, z0 + (along[1] * i) / SIDE]);
  }
  return points.map(([x, z]) => [x, height(x, z), z + shiftZ]);
}

/** The cap: a tapered skirt, a rolled edge and a top hollowed for the finger. */
function capGeometry() {
  const TOP = [20.5, 21.5],
    ROLL = 2.4,
    SHIFT = -1.6,
    HOLLOW = 2.7;
  const hollow = (x) => TALL - HOLLOW * Math.max(0, 1 - (x / (TOP[0] - 1)) ** 2);
  const rings = [
    { p: ring(HALF - 4, HALF - 4, 4, 0, () => 3), shade: 0.35 }, // inside
    { p: ring(HALF - 1.8, HALF - 1.8, 3.6, 0, () => 0.1), shade: 0.6 },
    { p: ring(HALF - 0.4, HALF - 0.4, 4, 0, () => 0), shade: 0.72 },
    { p: ring(HALF, HALF, 4.2, 0, () => 0.7), shade: 0.8 },
  ];
  for (let i = 1; i <= 6; i++) {
    // The skirt narrows a little faster near the top.
    const t = i / 6,
      k = t * (0.86 + 0.14 * t);
    rings.push({
      p: ring(
        THREE.MathUtils.lerp(HALF, TOP[0] + ROLL * 0.6, k),
        THREE.MathUtils.lerp(HALF, TOP[1] + ROLL * 0.6, k),
        4.2 + 3.2 * t,
        SHIFT * t,
        () => 0.7 + (TALL - ROLL - 0.7) * t,
      ),
      shade: 0.82 + 0.18 * Math.min(1, t * 1.6),
    });
  }
  for (let i = 1; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    const out = ROLL * 0.6 - ROLL * (1 - Math.cos(a));
    rings.push({
      p: ring(TOP[0] + out, TOP[1] + out, 7.2 - 0.5 * (i / 5), SHIFT, () => TALL - ROLL * (1 - Math.sin(a))),
      shade: 1,
    });
  }
  const last = { x: TOP[0] - ROLL * 0.4, z: TOP[1] - ROLL * 0.4 };
  for (const k of [0.95, 0.88, 0.76, 0.6, 0.42, 0.22, 0])
    rings.push({ p: ring(last.x * k, last.z * k, 6.7 * k, SHIFT, (x) => hollow(x)), shade: 1 });

  const n = rings[0].p.length;
  const position = [],
    color = [],
    uv = [],
    index = [];
  rings.forEach(({ p, shade }, r) => {
    for (const [x, y, z] of p) {
      position.push(x, y, z);
      color.push(shade, shade, shade);
      uv.push((x + HALF) / (2 * HALF), 1 - (z + HALF) / (2 * HALF));
    }
    if (!r) return;
    for (let i = 0; i < n; i++) {
      const a = (r - 1) * n + i,
        b = (r - 1) * n + ((i + 1) % n);
      index.push(a, a + n, b, b, a + n, b + n);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** What is printed on a cap, seen from above. `draw` works in CSS pixels. */
function legend(draw) {
  const SIZE = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext("2d");
  g.fillStyle = PLASTIC;
  g.fillRect(0, 0, SIZE, SIZE);
  g.scale(SIZE / (2 * HALF), SIZE / (2 * HALF));
  g.translate(11.5, 11);
  g.scale(1, 1.18); // the top is seen at an angle
  g.fillStyle = g.strokeStyle = INK;
  draw(g);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
const word = (text) =>
  legend((g) => {
    g.font = '500 13.5px "DM Sans", sans-serif';
    g.fillText(text, 0, 10);
  });
/** The speaker, from the button's own drawing. */
const speaker = (svg, hide) =>
  legend((g) => {
    g.lineWidth = 1.5;
    g.lineCap = "round";
    for (const path of svg.querySelectorAll("path")) {
      if (path.classList.contains(hide)) continue;
      const line = new Path2D(path.getAttribute("d"));
      if (path.getAttribute("fill") === "none") g.stroke(line);
      else g.fill(line);
    }
  });

/**
 * @param light  the «Ctrl» button
 * @param sound  the sound button
 */
export async function createKeys(light, sound, { calm = () => false } = {}) {
  await document.fonts?.load('500 13px "DM Sans"', "Ctrl").catch(() => {});
  const canvas = document.createElement("canvas");
  canvas.className = "keys-3d";
  canvas.setAttribute("aria-hidden", "true");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    return null; // the CSS keys do
  }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(16, VIEW.width / VIEW.height, 50, 900);
  const far = VIEW.height / 2 / Math.tan(THREE.MathUtils.degToRad(8));
  const tilt = THREE.MathUtils.degToRad(TILT);
  const target = new THREE.Vector3(0, 17, 0);
  camera.position.set(0, target.y + far * Math.cos(tilt), far * Math.sin(tilt));
  camera.lookAt(target);
  // The room's light: the ceiling, and a softer one from the visitor's side.
  scene.add(new THREE.HemisphereLight("#ffffff", "#8b877b", 1.5));
  const ceiling = new THREE.DirectionalLight("#ffffff", 1.45);
  ceiling.position.set(-60, 150, 10);
  const front = new THREE.DirectionalLight("#ffffff", 0.4);
  front.position.set(40, 40, 120);
  scene.add(ceiling, front);

  const cap = capGeometry();
  const housing = new THREE.BoxGeometry(37, TRAVEL + 1, 41).translate(0, (TRAVEL + 1) / 2, 0);
  const dark = new THREE.MeshStandardMaterial({ color: "#23262a", roughness: 0.6 });
  const svg = sound.querySelector("svg");
  const prints = {
    ctrl: word("Ctrl"),
    on: speaker(svg, "sound-off"),
    off: speaker(svg, "sound-waves"),
  };
  const keys = [light, sound].map((button, i) => {
    const material = new THREE.MeshStandardMaterial({ map: i ? prints.on : prints.ctrl, vertexColors: true, roughness: 0.48 });
    const body = new THREE.Mesh(cap, material);
    const base = new THREE.Mesh(housing, dark);
    // Under the cap: a shadow that gathers as it comes down.
    const shade = new THREE.Mesh(
      new THREE.PlaneGeometry(130, 130).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uDown: { value: 0 } },
        vertexShader: `varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float uDown; varying vec2 vAt;
          float box(vec2 p, float half_, float r) { vec2 d = abs(p) - half_ + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
          void main() {
            float wide = mix(17.0, 9.0, uDown);
            float thrown = 1.0 - smoothstep(-wide * 0.6, wide, box(vAt - vec2(2.0, mix(9.0, 3.0, uDown)), 25.0, 7.0));
            float touch = 1.0 - smoothstep(-1.0, mix(7.0, 3.0, uDown), box(vAt, 25.5, 4.0));
            gl_FragColor = vec4(0.05, 0.06, 0.05, 1.0 - (1.0 - 0.36 * thrown) * (1.0 - mix(0.12, 0.45, uDown) * touch));
          }`,
      }),
    );
    const group = new THREE.Group();
    group.position.x = (i - 0.5) * PITCH;
    group.add(shade, base, body);
    scene.add(group);
    return { button, body, base, shade, material, down: false, y: 0, v: 0, lean: [0, 0], at: [0, 0] };
  });

  const place = (key) => {
    const y = Math.min(1, key.y);
    key.body.position.y = 1.5 + TRAVEL * (1 - key.y);
    key.body.rotation.set(key.lean[1] * y, 0, -key.lean[0] * y);
    key.base.scale.y = 1 - 0.75 * Math.max(0, y); // the switch goes in, too
    key.shade.material.uniforms.uDown.value = Math.max(0, y);
  };
  let frame = 0,
    last = 0;
  function step(now) {
    frame = 0;
    const dt = Math.min(0.05, Math.max(0, now - (last || now - 16)) / 1000);
    last = now;
    let moving = false;
    for (const key of keys) {
      const goal = key.down ? 1 : 0;
      if (calm()) [key.y, key.v] = [goal, 0];
      else {
        // The finger pushes hard; the spring, on its way back, a bit less.
        const omega = key.down ? 95 : 62,
          zeta = key.down ? 0.95 : 0.5;
        for (let i = 0; i < 12; i++) {
          const h = dt / 12;
          key.v += (omega * omega * (goal - key.y) - 2 * zeta * omega * key.v) * h;
          key.y += key.v * h;
          if (key.y > 1) [key.y, key.v] = [1, -key.v * 0.15]; // it reaches the bottom
        }
        if (Math.abs(goal - key.y) < 2e-3 && Math.abs(key.v) < 0.05) [key.y, key.v] = [goal, 0];
        else moving = true;
      }
      if (key.down) key.lean = [...key.at];
      place(key);
    }
    renderer.render(scene, camera);
    if (moving) wake();
    else last = 0;
  }
  const wake = () => (frame ||= requestAnimationFrame(step));

  /** What the buttons say, on the keys. */
  function read() {
    for (const key of keys) key.down = key.button.classList.contains("is-down");
    keys[1].material.map = sound.getAttribute("aria-pressed") === "true" ? prints.off : prints.on;
    wake();
  }
  const watcher = new MutationObserver(read);
  for (const key of keys) {
    watcher.observe(key.button, { attributes: true, attributeFilter: ["class", "aria-pressed"] });
    // Pressed on a side, it leans that way. (Capture: before `is-down`.)
    key.button.addEventListener(
      "pointerdown",
      (event) => {
        const r = key.button.getBoundingClientRect();
        const off = (v) => THREE.MathUtils.clamp(v, -1, 1) * 0.1;
        key.at = [off(((event.clientX - r.left) / r.width) * 2 - 1), off(((event.clientY - r.top) / r.height) * 2 - 1)];
      },
      true,
    );
    key.button.addEventListener("keydown", () => (key.at = [0, 0]), true);
  }
  function fit() {
    const width = canvas.clientWidth || VIEW.width;
    renderer.setPixelRatio(Math.min(3, Math.max(2, devicePixelRatio || 1)));
    renderer.setSize(width, (width * VIEW.height) / VIEW.width, false);
    wake();
  }
  canvas.addEventListener("webglcontextlost", () => {
    document.body.classList.remove("has-keys-3d");
    canvas.remove();
  });

  light.before(canvas);
  await renderer.compileAsync(scene, camera).catch(() => {});
  addEventListener("resize", fit);
  fit();
  read();
  // Shown once drawn: the CSS keys step aside in the same frame.
  requestAnimationFrame(() => requestAnimationFrame(() => canvas.isConnected && document.body.classList.add("has-keys-3d")));
  return {
    canvas,
    get state() {
      return keys.map((key) => Number(key.y.toFixed(3)));
    },
  };
}
