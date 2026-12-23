import * as THREE from "three";
import { apps } from "../apps.js";
import { TALE, ENDING, MORAL } from "./tale.js";

/**
 * ACERVO: the drawer that keeps the library. Opened, it blows up: pages torn
 * from a book are shot out of it, hit walls and ceiling, glide and end up on
 * the carpet. Pressed again, the whole archive rumbles for a second and
 * pages burst out of every drawer, like the letters that find their way into
 * the Dursleys' house in the first Harry Potter film. They fill the room,
 * slap against the visitor's eyes and open the owner's library.
 *
 * Every page is a real sheet, bent and with two printed faces. Its whole
 * flight is a function of time worked out by the GPU: nothing is simulated
 * on the way, so it costs nothing once they lie still.
 */
export const LIBRARY_URL = apps.list.find((app) => app.id === "biblioteca").url;
const BLAST = 460; // the first pages
const STORM = 1700; // more pages, from every drawer
const SLAP = 170; // of those, the ones that end up covering the view
const SETTLED = 11; // seconds until the last one of the blast lies still
const VEIL = [3.0, 3.6], // seconds of the storm: the view turns to paper…
  LEAVE = 3.62; // …and the library opens

let r = 23;
const rand = () => (r = (r * 16807) % 2147483647) / 2147483647;

/** Eight printed faces of the same book: title, five pages, ending, moral. */
const SERIF = "Georgia, 'Times New Roman', serif";
function printedPages() {
  const W = 320,
    H = 448,
    LEFT = 42,
    RIGHT = W - 26,
    BOTTOM = H - 46,
    LINE = 20;
  const canvas = document.createElement("canvas");
  canvas.width = W * 4;
  canvas.height = H * 2;
  const g = canvas.getContext("2d");
  const page = (i, number) => {
    g.setTransform(1, 0, 0, 1, (i % 4) * W, Math.floor(i / 4) * H);
    g.fillStyle = ["#f4eddc", "#efe6d1", "#f6f0e2", "#ebe1c9"][i % 4];
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#2b2622";
    if (number) centred(String(number), H - 20, `11px ${SERIF}`);
  };
  const centred = (text, y, font) => {
    g.font = font;
    g.textAlign = "center";
    g.fillText(text, (LEFT + RIGHT) / 2, y);
    g.textAlign = "left";
  };
  /** Justified paragraphs, flowing over the pages `from`…`to`. */
  const set = (paragraphs, from, to, y) => {
    let i = from;
    const body = `16px ${SERIF}`;
    g.font = body;
    const space = g.measureText(" ").width;
    for (const paragraph of paragraphs) {
      const words = paragraph.split(" ").map((text) => [text, g.measureText(text).width]);
      let indent = 16;
      while (words.length) {
        if (y > BOTTOM) {
          if (++i > to) return;
          page(i, 60 + i);
          g.font = body;
          y = 46;
        }
        const room = RIGHT - LEFT - indent,
          line = [];
        let wide = 0;
        while (words.length && (!line.length || wide + words[0][1] + line.length * space <= room)) {
          wide += words[0][1];
          line.push(words.shift());
        }
        const gap = words.length ? (room - wide) / Math.max(1, line.length - 1) : space;
        let x = LEFT + indent;
        for (const [text, w] of line) {
          g.fillText(text, x, y);
          x += w + gap;
        }
        indent = 0;
        y += LINE;
      }
    }
  };
  page(0);
  centred("CUENTOS DE HADAS", 92, `13px ${SERIF}`);
  centred("Caperucita", 168, `38px ${SERIF}`);
  centred("roja", 206, `38px ${SERIF}`);
  g.fillRect((LEFT + RIGHT) / 2 - 24, 232, 48, 1.5);
  centred("Charles Perrault", 266, `italic 17px ${SERIF}`);
  centred("traducción de", 330, `italic 12px ${SERIF}`);
  centred("Teodoro Baró y Sureda", 348, `13px ${SERIF}`);
  centred("Barcelona, 1883", 400, `12px ${SERIF}`);
  page(1, 61);
  centred("CAPERUCITA ROJA.", 70, `18px ${SERIF}`);
  set(TALE, 1, 5, 108);
  page(6, 67);
  set(ENDING, 6, 6, 60);
  page(7, 68);
  centred("MORALEJA.", 84, `17px ${SERIF}`);
  g.font = `italic 16px ${SERIF}`;
  MORAL.forEach((verse, n) => g.fillText(verse, 88, 124 + n * 22));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const FLIGHT = /* glsl */ `
  attribute vec3 aSpeed;  // how it is thrown out of the drawer (m/s)
  attribute vec4 aSeed;
  attribute vec3 aFrom;   // the drawer it comes out of
  attribute vec4 aLife;   // birth in the blast (or in the storm, x < 0); slap: x, y, moment
  uniform float uTime, uStorm, uRetreat, uShadow;
  uniform vec3 uMouth, uRoomMin, uRoomMax, uEye, uLook;
  uniform vec2 uView; // half width and height of what is seen at 1 m
  varying vec2 vUv; varying vec3 vWorld, vN; varying float vHigh, vNear;
  flat varying vec2 vTile; flat varying float vSeed; // one per page: interpolated, the tear would be noise
  mat3 spin(vec3 a, float t) {
    float c = cos(t), s = sin(t); vec3 q = a * (1.0 - c);
    return mat3(q.x * a.x + c, q.x * a.y + s * a.z, q.x * a.z - s * a.y,
                q.y * a.x - s * a.z, q.y * a.y + c, q.y * a.z + s * a.x,
                q.z * a.x + s * a.y, q.z * a.y - s * a.x, q.z * a.z + c);
  }
  float bounce(float v, float a, float b) { // off the walls
    if (v < a) v = a + (a - v) * 0.45;
    if (v > b) v = b - (v - b) * 0.45;
    return clamp(v, a, b);
  }
  void main() {
    bool late = aLife.x < 0.0;
    float t = late ? uStorm + aLife.x + 0.01 : uTime - aLife.x;
    vUv = uv; vSeed = aSeed.x; vHigh = 1.0; vNear = 0.0;
    float cell = floor(aSeed.w * 7.99);
    vTile = vec2(mod(cell, 4.0), floor(cell / 4.0));
    if (t <= 0.0 || uRetreat >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    // Thrown out at full speed, stopped by the air; then it sinks, gliding
    // from side to side, down to the carpet.
    float drag = 1.5 + 1.3 * aSeed.y, run = (1.0 - exp(-drag * t)) / drag;
    float calm = 1.0 - exp(-1.3 * t), sway = t * (1.7 + 1.1 * aSeed.z) + aSeed.x * 40.0;
    vec3 side = vec3(cos(aSeed.x * 50.0), 0.0, sin(aSeed.x * 50.0));
    vec3 p = aFrom + (aSeed.yzw - 0.5) * vec3(0.34, 0.07, 0.12) + aSpeed * run;
    float sink = (0.42 + 0.3 * aSeed.z) * (t - (1.0 - exp(-1.6 * t)) / 1.6);
    p.y -= sink;
    float rest = 0.006 + 0.03 * aSeed.w * aSeed.w;
    if (p.y > uRoomMax.y) p.y = uRoomMax.y - (p.y - uRoomMax.y) * 0.35;
    float high = max(0.0, p.y - rest), air = smoothstep(0.0, 0.5, high);
    p += side * sin(sway) * 0.2 * calm * air;
    p.y += abs(cos(sway)) * 0.05 * calm * air;
    p.x = bounce(p.x, uRoomMin.x, uRoomMax.x);
    p.z = bounce(p.z, uRoomMin.z, uRoomMax.z);
    float down = 1.0 - smoothstep(0.0, 0.16, high);
    p.y = max(p.y, rest);
    vec3 axis = normalize(aSeed.zxy - 0.5 + 1e-3);
    float roll = (14.0 + 16.0 * aSeed.y) * run + 0.55 * sin(sway + 1.0) * calm * air;
    mat3 turn = spin(axis, roll);
    mat3 flat_ = spin(vec3(0.0, 1.0, 0.0), aSeed.y * 6.28) * mat3(1.0, 0.0, 0.0, 0.0, 0.0, -1.0, 0.0, aSeed.x > 0.5 ? 1.0 : -1.0, 0.0);
    float bend = mix(5.5 * sin(t * 9.0 + aSeed.x * 30.0) * exp(-t * 0.9) + 2.6 * sin(sway * 1.3), 1.6 * (aSeed.z - 0.3), down);
    // The storm: everything is lifted into a whirl around the visitor.
    float w = uStorm <= 0.0 ? 0.0 : late ? smoothstep(0.2, 1.15, t) : smoothstep(0.0, 0.9, uStorm - 0.25 - 0.9 * aSeed.z);
    if (w > 0.0) {
      float a = aSeed.x * 6.283 + uStorm * (2.6 + 2.6 * aSeed.y) + uStorm * uStorm * 0.35;
      float far = mix(3.1, 0.75 + 1.3 * aSeed.z, smoothstep(0.3, 3.0, uStorm)) * (0.75 + 0.5 * aSeed.w);
      vec3 whirl = uEye + uLook * 1.5 + vec3(cos(a) * far, (aSeed.w - 0.5) * 2.4 + 0.3 * sin(a * 2.0 + aSeed.z * 9.0), sin(a) * far);
      whirl = clamp(whirl, uRoomMin + 0.05, uRoomMax);
      p = mix(p, whirl, w);
      turn = spin(axis, roll + uStorm * (5.0 + 7.0 * aSeed.y) * w);
      bend = mix(bend, 5.0 * sin(uStorm * 11.0 + aSeed.x * 60.0), w);
      down *= 1.0 - w;
    }
    vec3 q = position * vec3(0.148, 0.21, 1.0);
    q.xy *= 0.9 + 0.2 * aSeed.z;
    // A bent sheet: a piece of a cylinder, along its own diagonal.
    float along = q.x * cos(aSeed.y * 2.0) + q.y * sin(aSeed.y * 2.0);
    q.z += bend * along * along + 0.012 * sin(q.y * 38.0 + aSeed.x * 20.0) * (1.0 - 0.5 * down);
    mat3 pose = mat3(mix(turn[0], flat_[0], down), mix(turn[1], flat_[1], down), mix(turn[2], flat_[2], down));
    if (aLife.w > 0.0 && uStorm > 0.0) {
      // The last ones, slapped against the view until nothing else is seen.
      float s = smoothstep(aLife.w - 0.32, aLife.w, uStorm);
      vec3 right = normalize(cross(uLook, vec3(0.0, 1.0, 0.0))), up = cross(right, uLook);
      float d = 0.36 + 0.34 * aSeed.x; // each at its own distance, or they mix
      vec3 there = uEye + uLook * d + right * aLife.y * uView.x * d + up * aLife.z * uView.y * d;
      p = mix(p, there, s);
      mat3 face = mat3(right, up, -uLook) * spin(vec3(0.0, 0.0, 1.0), (aSeed.y - 0.5) * 2.6) * spin(vec3(1.0, 0.0, 0.0), 0.35 * (aSeed.z - 0.5));
      pose = mat3(mix(pose[0], face[0], s), mix(pose[1], face[1], s), mix(pose[2], face[2], s));
      q.z *= 1.0 - 0.8 * s;
      vNear = s;
    }
    if (uRetreat > 0.0) { // sucked back into the drawer
      float k = smoothstep(0.35 * aSeed.x, 0.35 * aSeed.x + 0.65, uRetreat);
      p = mix(p, uMouth - vec3(0.0, 0.0, 0.2), k * k);
      q *= 1.0 - 0.9 * k;
    }
    vec2 across = 2.0 * bend * along * vec2(cos(aSeed.y * 2.0), sin(aSeed.y * 2.0));
    vN = pose * normalize(vec3(-across.x, -across.y - 0.456 * cos(q.y * 38.0 + aSeed.x * 20.0), 1.0));
    if (uStorm <= 0.0) { // none stays stuck to the visitor's eyes
      vec3 away = p - uEye; float gap = length(away);
      p += away / max(gap, 1e-3) * max(0.0, 0.75 - gap);
    }
    vec3 at = pose * q + p;
    if (uShadow > 0.5) {
      vHigh = at.y;
      at = vec3(at.x + at.y * 0.1, 0.004, at.z);
    } else at.y = max(at.y, 0.005 + 0.004 * aSeed.w);
    vWorld = at;
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }`;
const TEAR = /* glsl */ `
  varying vec2 vUv; varying vec3 vWorld, vN; varying float vHigh, vNear;
  flat varying vec2 vTile; flat varying float vSeed; // one per page: interpolated, the tear would be noise
  float h1(float x) { return fract(sin(x * 91.7 + vSeed * 311.0) * 43758.5); }
  float ragged(float y) { float i = floor(y), f = fract(y); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
  // How far inside the paper: its inner side was torn off the book.
  float paper() {
    float rip = 0.03 + 0.10 * ragged(vUv.y * 5.0) + 0.035 * ragged(vUv.y * 27.0 + 40.0) + 0.012 * ragged(vUv.y * 90.0 + 90.0);
    float d = vUv.x - rip;
    if (vSeed > 0.6) d = min(d, (vUv.x + vUv.y - 0.28 - 0.5 * h1(3.0) * 0.5) + 0.06 * ragged(vUv.x * 19.0)); // a corner, too
    return d;
  }`;

function sheets(drawer, coarse) {
  const count = BLAST + Math.round(STORM * (coarse ? 0.6 : 1));
  const plane = new THREE.PlaneGeometry(1, 1, 6, 9);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = plane.index;
  geo.setAttribute("position", plane.attributes.position);
  geo.setAttribute("uv", plane.attributes.uv);
  const speed = new Float32Array(count * 3),
    seed = new Float32Array(count * 4),
    life = new Float32Array(count * 4),
    v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const late = i >= BLAST;
    // Out of the drawer: forwards, open like a fan, most of them upwards.
    // In the storm they come from everywhere: straight out, evenly.
    v.set((rand() - 0.5) * (late ? 1.1 : 1.7), late ? (rand() - 0.42) * 0.9 : -0.25 + rand() * 1.05, 0.55 + rand() * 0.75)
      .normalize()
      .multiplyScalar(late ? 6 + rand() * 9 : 3.5 + Math.pow(rand(), 0.7) * 9.5)
      .toArray(speed, i * 3);
    for (let n = 0; n < 4; n++) seed[i * 4 + n] = rand();
    if (!late) {
      // One great blow and four after-shocks.
      const blow = rand();
      life[i * 4] = 0.1 + (blow < 0.55 ? rand() * 0.16 : [0.42, 0.8, 1.25, 1.9][Math.floor(rand() * 4)] + rand() * 0.12);
      continue;
    }
    life[i * 4] = -(0.02 + Math.pow(rand(), 0.8) * 2.3);
    const n = i - BLAST;
    if (n < SLAP) {
      // Spread evenly over the view, in no visible order.
      const cx = ((n * 0.7548777) % 1) * 2 - 1,
        cy = ((n * 0.5698403) % 1) * 2 - 1;
      life.set([-(0.02 + rand() * 0.9), cx * 1.1, cy * 1.1, 1.7 + Math.pow(n / SLAP, 0.6) * 1.6], i * 4);
    }
  }
  geo.setAttribute("aSpeed", new THREE.InstancedBufferAttribute(speed, 3));
  geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 4));
  geo.setAttribute("aFrom", new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute("aLife", new THREE.InstancedBufferAttribute(life, 4));
  geo.instanceCount = BLAST;
  geo.userData = { all: count };
  return geo;
}

/**
 * @param drawer   the drawer's record (its node gives the place)
 * @param uniforms sharedUniforms of reveal.js: the pages follow the light
 * @param onLeave  called once, when the view is all paper
 */
export function createPages(scene, drawer, uniforms, { bounds, travel, onLeave } = {}) {
  const mouth = drawer.node.getWorldPosition(new THREE.Vector3());
  mouth.z += travel * 0.75 - drawer.offset;
  mouth.y += 0.05;
  const U = {
    uTime: { value: 0 },
    uStorm: { value: 0 },
    uRetreat: { value: 0 },
    uMouth: { value: mouth },
    uRoomMin: { value: new THREE.Vector3(bounds.min.x + 0.1, 0.02, bounds.min.z + 0.12) },
    uRoomMax: { value: new THREE.Vector3(bounds.max.x - 0.1, bounds.max.y - 0.12, bounds.max.z - 0.1) },
    uEye: { value: new THREE.Vector3() },
    uLook: { value: new THREE.Vector3(0, 0, -1) },
    uView: { value: new THREE.Vector2(1, 1) },
    uPrint: { value: printedPages() },
    uRevealPower: uniforms.uRevealPower,
  };
  const geometry = sheets(drawer, matchMedia("(pointer: coarse)").matches);
  const from = geometry.attributes.aFrom;
  for (let i = 0; i < from.count; i++) from.setXYZ(i, mouth.x, mouth.y, mouth.z);
  const paper = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...U, uShadow: { value: 0 } },
      side: THREE.DoubleSide,
      vertexShader: FLIGHT,
      fragmentShader: /* glsl */ `
        uniform sampler2D uPrint; uniform float uRevealPower;
        ${TEAR}
        void main() {
          float inside = paper();
          if (inside < 0.0) discard;
          vec2 at = vUv; vec2 tile = vTile;
          if (!gl_FrontFacing) { at.x = 1.0 - at.x; tile.x = mod(tile.x + 1.0, 4.0); } // the other face
          vec3 c = texture2D(uPrint, vec2((tile.x + at.x) / 4.0, (tile.y + at.y) / 2.0)).rgb;
          c = mix(vec3(0.93, 0.90, 0.84), c, smoothstep(0.0, 0.022, inside)); // fibres where it was torn
          // Lit from the ceiling; a little light goes through the paper.
          vec3 n = normalize(vN);
          float light = 0.6 + 0.55 * abs(n.y) + 0.12 * n.z * n.z;
          light *= 0.86 + 0.14 * smoothstep(0.0, 1.6, vWorld.y);
          light = mix(light, 0.95 + 0.25 * vSeed, vNear);
          gl_FragColor = vec4(c * vec3(1.0, 0.92, 0.77) * light * (0.06 + 0.94 * uRevealPower), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  const shade = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...U, uShadow: { value: 1 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: FLIGHT,
      fragmentShader: /* glsl */ `
        uniform float uRevealPower;
        ${TEAR}
        void main() {
          vec2 e = min(vUv, 1.0 - vUv);
          float soft = smoothstep(0.0, 0.05 + 0.4 * min(1.0, vHigh), min(e.x, e.y));
          gl_FragColor = vec4(0.0, 0.0, 0.0, soft * 0.34 * exp(-vHigh * 2.6) * uRevealPower);
        }`,
    }),
  );
  paper.name = "Acervo_Pages";
  shade.renderOrder = 1;
  const group = new THREE.Group();
  group.add(shade, paper);
  group.visible = false;
  for (const o of [paper, shade]) o.frustumCulled = false;
  scene.add(group);
  const veil = document.createElement("div");
  veil.className = "paper-veil";
  veil.setAttribute("aria-hidden", "true");
  document.body.append(veil);

  let stage = 0, // 0 in the drawer, 1 the blast, 2 the storm, 3 gone
    since = 0,
    stormAt = 0,
    rumble = 0, // ms of earthquake before the storm…
    shaking = 0, // …and how much of it has passed (0–1)
    retreatAt = 0;
  return {
    group,
    get stage() {
      return stage;
    },
    /** On their way back into the drawer. */
    get closing() {
      return retreatAt > 0;
    },
    get count() {
      return stage ? geometry.instanceCount : 0;
    },
    /** 0–1: how far out of hand it is (the sound follows it). */
    get wild() {
      if (!stage) return 0;
      if (stage === 3) return 1;
      const blast = 0.16 + 0.06 * Math.min(1, U.uTime.value / 1.7);
      if (stage === 1) return blast * (1 - U.uRetreat.value);
      return shaking < 1 ? blast + (0.68 - blast) * shaking : 0.68 + 0.32 * Math.min(1, U.uStorm.value / VEIL[0]);
    },
    /** The last moment before the library opens. */
    get ending() {
      return stage === 3 || (stage === 2 && U.uStorm.value > LEAVE - 0.3);
    },
    /** The drawer was opened. */
    blow(now, instant = false) {
      stage = 1;
      retreatAt = 0;
      since = instant ? now - 1e5 : now;
      U.uStorm.value = U.uRetreat.value = 0;
      geometry.instanceCount = BLAST;
      group.visible = true;
    },
    /**
     * The rest, from every drawer.
     * @param places  where they burst from, in the order they give way
     * @param wait    ms of rumble before the first one
     */
    storm(now, { instant = false, places = [], wait = 0 } = {}) {
      if (stage !== 1 || retreatAt) return;
      stage = 2;
      stormAt = instant ? now - 1e5 : now + wait;
      rumble = wait;
      shaking = 0;
      // The first pages come from the first drawers that burst; then, from all.
      const life = geometry.attributes.aLife;
      for (let i = BLAST; places.length && i < from.count; i++) {
        const open = Math.min(1, (0.12 - life.getX(i)) / 0.6);
        const at = places[Math.floor(rand() * places.length * open)];
        from.setXYZ(i, at.x, at.y, at.z);
      }
      from.needsUpdate = true;
      geometry.instanceCount = geometry.userData.all;
      document.body.classList.add("ivy-invasion"); // the interface steps aside
    },
    /** It was closed: they go back in. */
    retreat(now) {
      if (stage === 1 && !retreatAt) retreatAt = now;
    },
    /** Advances; returns true while something moves. */
    update(now, camera) {
      if (!stage || stage === 3) return false;
      U.uTime.value = Math.min(60, (now - since) / 1000);
      if (retreatAt) {
        const k = (U.uRetreat.value = Math.min(1, (now - retreatAt) / 800));
        if (k < 1) return true;
        stage = retreatAt = 0;
        group.visible = false;
        return false;
      }
      camera.getWorldPosition(U.uEye.value);
      camera.getWorldDirection(U.uLook.value);
      if (stage === 1) return U.uTime.value < SETTLED;
      const t = (U.uStorm.value = Math.max(0, (now - stormAt) / 1000));
      shaking = rumble ? Math.min(1, Math.max(0, 1 - (stormAt - now) / rumble)) : 1;
      const tall = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      U.uView.value.set(tall * camera.aspect, tall);
      veil.style.opacity = String(Math.min(1, Math.max(0, (t - VEIL[0]) / (VEIL[1] - VEIL[0]))));
      if (t < LEAVE) return true;
      stage = 3;
      onLeave?.();
      return false;
    },
  };
}
