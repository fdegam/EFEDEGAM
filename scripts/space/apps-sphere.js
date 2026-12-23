import * as THREE from "three";
import { createLiquid } from "./liquid.js";
import { FRONT } from "./stage.js";

/**
 * The sphere above the head: the applications the owner is making with AI.
 * Their views (assets/apps/atlas.webp) lie on a sphere that turns slowly.
 * Inside it, a ball of liquid glass, which bends the room behind it, and its
 * orbits: one body. It follows the owner's reference (an animated orb): the
 * ball keeps its place and tumbles without rest; the orbits tilt around it,
 * and its skin is pulled out in sharp fins that run along them, while they
 * ripple with the same swell and give way where a fin pulls.
 *
 * It is born from its heart, a single particle: it beats, bursts, and the
 * liquid glass swells out of it, throwing rays that close into the orbits;
 * then the views fly out of the glass in a spiral to their places. Closing
 * plays the same thing backwards, fast, into the particle.
 */
const CARDS = 64;
const BALL = 0.44; // radius of the glass, of the sphere's

// The birth, in seconds: the particle bursts at BURST and all is in place at BORN.
const BURST = 1.0;
export const BORN = 4.0;
const SPARKS = 900;

export function createAppsSphere(apps, atlas, stage, radius = 0.2) {
  const group = new THREE.Group();
  group.name = "Apps_Sphere";
  /* The liquid glass and its orbits (liquid.js). */
  const liquid = createLiquid(stage.uniforms, { radius, ball: BALL });
  const { ball, orbits } = liquid;
  const uniforms = Object.assign(liquid.uniforms, {
    uBorn: { value: 0 }, // seconds since the burst (negative before it)
  });
  /* The heart: one particle, that beats and bursts. */
  const heart = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uSize: { value: radius * 1.5 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      vertexShader: /* glsl */ `
        uniform float uSize; varying vec2 vAt;
        void main() { vAt = position.xy; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * uSize; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        uniform float uBorn, uPower; varying vec2 vAt;
        void main() {
          float r = length(vAt), t = uBorn;
          // Before: it grows out of nothing, beats twice and shrinks, holding its breath.
          float life = smoothstep(${(-BURST).toFixed(2)}, ${(-BURST + 0.3).toFixed(2)}, t);
          float beat = exp(-pow((t + 0.62) * 11.0, 2.0)) + 1.3 * exp(-pow((t + 0.32) * 11.0, 2.0));
          float size = 0.034 * life * (1.0 + 0.75 * beat) * mix(1.0, 0.35, smoothstep(-0.2, 0.0, t));
          float before = step(t, 0.0);
          float core = smoothstep(size, size * 0.72, r) * before;
          float halo = exp(-r * r / (size * size * 5.0 + 1e-6)) * 0.22 * life * before;
          // The rainbow of the glass to come, around it at each beat.
          vec3 hint = exp(-pow((vec3(r) - size * vec3(1.7, 1.95, 2.2)) / (size * 0.5 + 1e-5), vec3(2.0))) * (0.08 + 0.26 * beat) * life * before;
          vec3 ink = mix(vec3(0.93, 0.98, 1.0), vec3(0.09, 0.1, 0.12), uPower);
          vec3 col = mix(ink, vec3(1.0), smoothstep(size * 0.45, 0.0, r));
          float a = max(core, halo * (0.6 + beat));
          float hinted = max(hint.r, max(hint.g, hint.b));
          if (hinted > a) { col = clamp(1.0 - 0.9 * (vec3(hinted) - hint) / hinted, 0.0, 1.0); a = hinted; }
          // After: a flash and a wave of air, split into colours.
          if (t > 0.0) {
            float flash = exp(-t * 7.0) * exp(-r * r * 9.0 / (0.12 + t * 2.2));
            float wide = 1.0 - exp(-t * 3.4), thin = 0.012 + 0.05 * wide;
            vec3 ring = exp(-pow((vec3(r) - wide * vec3(0.90, 0.93, 0.96)) / thin, vec3(2.0))) * exp(-t * 4.2);
            float rim = max(ring.r, max(ring.g, ring.b));
            col = mix(vec3(1.0), clamp(1.15 - 1.1 * (vec3(rim) - ring) - 0.4 * uPower * rim, 0.0, 1.0), rim);
            a = max(flash, rim * 0.75);
          }
          if (a < 0.004) discard;
          gl_FragColor = vec4(col, a);
        }`,
    }),
  );
  heart.renderOrder = 9;
  heart.frustumCulled = false;
  /* What the burst throws: motes and drops that the air stops. */
  const sparkGeometry = new THREE.BufferGeometry();
  {
    const way = new Float32Array(SPARKS * 3),
      seed = new Float32Array(SPARKS),
      v = new THREE.Vector3();
    for (let i = 0; i < SPARKS; i++) {
      v.randomDirection().toArray(way, i * 3);
      seed[i] = Math.random();
    }
    sparkGeometry.setAttribute("position", new THREE.BufferAttribute(way, 3));
    sparkGeometry.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  }
  const sparks = new THREE.Points(
    sparkGeometry,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uRadius: { value: radius } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform float uBorn, uRadius; uniform vec2 uRes; varying float vA; varying vec3 vC; uniform float uPower;
        void main() {
          float t = max(uBorn, 0.0), far = 0.35 + 1.25 * pow(aSeed, 1.6), turn = (1.0 - exp(-t * 1.5)) * (1.2 - aSeed);
          vec3 d = position; float c = cos(turn), s = sin(turn); d.xz = mat2(c, -s, s, c) * d.xz;
          vec3 p = d * uRadius * far * (1.0 - exp(-t * (3.0 + 3.0 * fract(aSeed * 17.3))));
          p.y -= uRadius * 0.12 * t * t * fract(aSeed * 31.7);
          vA = step(0.0, uBorn) * exp(-t * (1.1 + 1.6 * fract(aSeed * 7.7))) * smoothstep(3.0, 1.6, t);
          float hue = fract(aSeed * 53.1);
          vec3 bow = clamp(abs(fract(hue + vec3(0.0, 0.67, 0.33)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
          vC = mix(mix(vec3(0.95), vec3(0.13, 0.15, 0.17), uPower), bow, step(0.72, fract(aSeed * 91.3)) * 0.8);
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(uRadius * (0.006 + 0.016 * pow(fract(aSeed * 11.9), 4.0)) * projectionMatrix[1][1] * uRes.y * 0.5 / -mv.z, 1.0, 9.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; varying vec3 vC;
        void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.6, r) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }`,
    }),
  );
  sparks.renderOrder = 8;
  sparks.frustumCulled = false;
  /* The views of the applications. */
  const { columns, rows, cells } = apps.atlas;
  const cell = new Float32Array(CARDS * 2),
    owner = [];
  // Shuffled (always alike), so that no side of the sphere has only one.
  const turn = Array.from({ length: CARDS }, (_, i) => i);
  for (let i = CARDS - 1, s = 7; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [turn[i], turn[j]] = [turn[j], turn[i]];
  }
  const list = turn.map((i) => {
    const app = apps.list[i % apps.list.length];
    owner.push(app);
    const views = cells[app.id];
    return views[Math.floor(i / apps.list.length) % views.length];
  });
  list.forEach((k, i) => cell.set([k % columns, rows - 1 - Math.floor(k / columns)], i * 2));
  const cardGeometry = new THREE.PlaneGeometry(1, 1);
  cardGeometry.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 2));
  atlas.colorSpace = THREE.NoColorSpace;
  const cards = new THREE.InstancedMesh(
    cardGeometry,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uAtlas: { value: atlas }, uGrid: { value: new THREE.Vector2(columns, rows) } },
      side: THREE.DoubleSide,
      transparent: true,
      vertexShader: /* glsl */ `
        attribute vec2 aCell; uniform vec2 uGrid; varying vec2 vAt; varying vec2 vCell;
        void main() { vAt = uv; vCell = aCell; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uAtlas; uniform vec2 uGrid; uniform float uShow, uPower; varying vec2 vAt, vCell;
        void main() {
          vec2 q = vAt; if (!gl_FrontFacing) q.x = 1.0 - q.x; // never mirrored
          vec3 c = texture2D(uAtlas, (vCell + 0.004 + q * 0.992) / uGrid).rgb;
          gl_FragColor = vec4(c * (0.55 + 0.45 * uPower), uShow);
        }`,
    }),
    CARDS,
  );
  cards.renderOrder = 4;
  cards.frustumCulled = false;
  const places = Array.from({ length: CARDS }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / CARDS,
      a = i * Math.PI * (3 - Math.sqrt(5));
    return new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
  });
  const m = new THREE.Matrix4(),
    zero = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0),
    q = new THREE.Quaternion(),
    look = new THREE.Matrix4(),
    size = new THREE.Vector3();
  const grown = new Float32Array(CARDS);
  const at = new THREE.Vector3();
  /** Puts the views in place `t` seconds after the burst: they fly out of
      the glass in a spiral, one after another. */
  function place(t) {
    places.forEach((p, i) => {
      const k = Math.min(1, Math.max(0, (t - 0.95 - ((i * 23) % CARDS) / CARDS * 0.85) / 1.05)),
        out = 1 - Math.pow(1 - k, 3),
        spring = out + Math.sin(k * Math.PI) * 0.16 * k; // a little too far, and back
      at.copy(p).applyAxisAngle(up, (out - 1) * 2.6);
      look.lookAt(at, zero, up); // facing outwards
      q.setFromRotationMatrix(look);
      const s = radius * 0.135 * (1 + grown[i] * 0.9) * out;
      m.compose(at.multiplyScalar(radius * (BALL * 0.7 + (1 - BALL * 0.7) * spring) * (1 + grown[i] * 0.08)), q, size.set(s * 0.8, s, 1));
      cards.setMatrixAt(i, m);
    });
    cards.instanceMatrix.needsUpdate = true;
  }
  place(-1);
  group.add(cards, orbits, ball, sparks, heart);
  group.traverse((o) => o.layers.set(FRONT));

  let time = 0,
    speed = 1,
    hovered = -1;
  const middle = new THREE.Vector3(),
    spot = new THREE.Vector3(),
    where = new THREE.Matrix4();
  function nearest(ray) {
    const front = ray.origin.distanceTo(group.getWorldPosition(middle));
    let best = -1,
      least = radius * 0.24;
    for (let i = 0; i < CARDS; i++) {
      cards.getMatrixAt(i, where);
      spot.setFromMatrixPosition(where).applyMatrix4(cards.matrixWorld);
      if (ray.origin.distanceTo(spot) > front) continue;
      const far = ray.distanceToPoint(spot);
      if (far < least) (least = far), (best = i);
    }
    return best;
  }
  return {
    group,
    radius,
    burst: BURST,
    /** The application under `raycaster`, or null. */
    /**
     * The application under the ray. A finger is wider than a view: with
     * `near`, the closest one on this side of the sphere will do.
     */
    pick(raycaster, near = false) {
      if (uniforms.uBorn.value < 1.9) return null; // the views are not out yet
      raycaster.layers.enable(FRONT);
      cards.boundingSphere = null; // the cards have moved
      const hit = raycaster.intersectObject(cards)[0];
      raycaster.layers.set(0);
      hovered = hit ? hit.instanceId : near ? nearest(raycaster.ray) : -1;
      return hovered >= 0 ? owner[hovered] : null;
    },
    /** Whether the ray goes through the sphere, pressing a view or not. */
    holds(ray) {
      return ray.distanceToPoint(group.getWorldPosition(middle)) < radius * 1.1;
    },
    leave() {
      hovered = -1;
    },
    update(dt, { show, power = 1, reduced = false, width, height }) {
      const step = reduced ? 0 : dt; // the liquid keeps the same time
      time += step;
      // Seconds since the particle burst.
      const t = show * BORN - BURST,
        fury = t > 0 && show < 1 ? Math.exp(-t * 1.25) : 0; // the glass is born furious
      uniforms.uBorn.value = t;
      uniforms.uShow.value = t > 0 ? 1 : 0;
      heart.visible = t < 1.6;
      sparks.visible = t > 0 && t < 3;
      ball.visible = cards.visible = t > 0;
      orbits.children.forEach((o, i) => {
        const k = Math.min(1, Math.max(0, (t - 0.04 - i * 0.1) / 1.25));
        o.userData.uGrow.value = show >= 1 ? 1 : 1 - Math.pow(1 - k, 2);
        o.visible = k > 0;
      });
      uniforms.uPower.value = power;
      uniforms.uRes.value.set(width, height);
      // It slows down under the cursor, so a view can be pressed.
      speed += ((hovered >= 0 ? 0.04 : 1) - speed) * Math.min(1, dt * 6);
      cards.rotation.y += step * 0.3 * (speed + fury * 4); // a turn in ~20 s, around the glass
      cards.rotation.x = 0.22 + Math.sin(time * 0.2) * 0.08;
      for (let i = 0; i < CARDS; i++) grown[i] += ((i === hovered ? 1 : 0) - grown[i]) * Math.min(1, dt * 9);
      place(show >= 1 ? 9 : t);
      liquid.update(step, dt, {
        fury,
        rays: Math.min(1, Math.max(0, t - 0.03) * 6),
        stir: hovered >= 0 ? 0.7 : 0,
      });
      // It swells out of the point, past its size, and settles.
      const swollen = show >= 1 ? 1 : t <= 0 ? 0 : 1 - Math.exp(-t * 4.2) * Math.cos(t * 9.5);
      ball.scale.setScalar(Math.max(1e-4, radius * BALL * swollen));
      return !reduced;
    },
    dispose() {
      group.removeFromParent();
      group.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      atlas.dispose();
    },
  };
}
