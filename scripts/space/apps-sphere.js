import * as THREE from "three";
import { BACKDROP, FRONT } from "./stage.js";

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
const FINS = 5;
const RINGS = [0.76, 0.86, 0.95]; // of the sphere's radius: between glass and views

const WAVES = /* glsl */ `
  uniform float uTime, uStir, uFury;
  uniform vec4 uFin[${FINS}]; // where each fin points, and how far it reaches
  uniform vec3 uFlat[${FINS}]; // across its blade: the axis of its orbit
  vec3 hash3(vec3 p) {
    p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
    return fract(sin(p) * 43758.5453) * 2.0 - 1.0;
  }
  float gnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    #define G(o) dot(hash3(i + o), f - o)
    return mix(mix(mix(G(vec3(0,0,0)), G(vec3(1,0,0)), u.x), mix(G(vec3(0,1,0)), G(vec3(1,1,0)), u.x), u.y),
               mix(mix(G(vec3(0,0,1)), G(vec3(1,0,1)), u.x), mix(G(vec3(0,1,1)), G(vec3(1,1,1)), u.x), u.y), u.z);
  }
  // Fins: the skin is pulled out along an orbit, sharp at the tip.
  float fins(vec3 n) {
    float f = 0.0;
    for (int i = 0; i < ${FINS}; i++) {
      vec3 d = uFin[i].xyz;
      float front = dot(n, d);
      if (front <= 0.0) continue;
      vec3 r = n - d;
      float across = dot(r, uFlat[i]), along = length(r - uFlat[i] * across);
      f += uFin[i].w * smoothstep(0.0, 0.3, front) * exp(-sqrt(across * across + 0.0007) * (7.5 + 7.0 * uFury) - pow(along * (3.4 + 2.6 * uFury), 1.25));
    }
    return f;
  }
  // The slow swell of the liquid, felt by the ball and by its orbits.
  float tide(vec3 n) {
    float t = uTime * 0.42;
    float big = gnoise(n * 1.1 + vec3(0.0, t, t * 0.6));
    return big + 0.45 * gnoise(n * 2.1 + vec3(t * 1.2, -t, big * 1.2));
  }
  float swell(vec3 n) {
    return 1.0 + tide(n) * 0.13 * (1.0 + uStir) + fins(n);
    }`;

export function createAppsSphere(apps, atlas, stage, radius = 0.2) {
  const group = new THREE.Group();
  group.name = "Apps_Sphere";
  const uniforms = {
    ...stage.uniforms,
    uTime: { value: 0 },
    uStir: { value: 0 },
    uFin: { value: Array.from({ length: FINS }, () => new THREE.Vector4(0, 1, 0, 0)) },
    uFlat: { value: Array.from({ length: FINS }, () => new THREE.Vector3(1, 0, 0)) },
    uShow: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uPower: { value: 1 },
    uFury: { value: 0 }, // 1 at the burst: the fins are thin rays
    uBorn: { value: 0 }, // seconds since the burst (negative before it)
  };
  /* The liquid glass. */
  const ball = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1, 64),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      vertexShader: /* glsl */ `
        varying vec3 vN, vV, vP; varying float vS;
        ${WAVES}
        void main() {
          vec3 n = normalize(position);
          vec3 t = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), b = cross(n, t);
          const float e = 0.02;
          vec3 n1 = normalize(n + t * e), n2 = normalize(n + b * e);
          vS = swell(n);
          vP = n;
          vec3 p = n * vS, p1 = n1 * swell(n1), p2 = n2 * swell(n2);
          vN = normalize(normalMatrix * normalize(cross(p1 - p, p2 - p)));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN, vV, vP; varying float vS;
        uniform float uShow, uPower; uniform vec2 uRes;
        ${BACKDROP}
        ${WAVES}
        // Folds inside the glass: planes of different thickness, cut sharply.
        float folds(vec3 p) {
          float t = uTime * 0.22;
          float a = gnoise(p * 1.15 + vec3(t, -t * 0.7, 0.0)), b = gnoise(p * 1.6 + vec3(5.0 - t, a * 2.0, t));
          float v = 0.76 + 0.2 * smoothstep(-0.02, 0.02, a) - 0.46 * smoothstep(0.16, 0.18, b) + 0.2 * smoothstep(0.24, 0.255, a + b * 0.6);
          return v + 0.26 * gnoise(p * 2.2 + 11.0) - 0.16 * smoothstep(-0.16, -0.19, b);
        }
        // Light gathered in thin bright threads.
        float threads(vec3 p) {
          float t = uTime * 0.3;
          float r = abs(gnoise(p * 1.7 + vec3(0.0, t, -t)) + 0.35 * gnoise(p * 4.0 - t));
          return smoothstep(0.035, 0.0, r) * smoothstep(0.02, 0.3, gnoise(p * 1.3 + vec3(t, 3.0, 0.0)));
        }
        void main() {
          vec3 n = normalize(vN), v = normalize(vV);
          float c = abs(dot(n, v)), rim = pow(1.0 - c, 2.0);
          float pulled = smoothstep(1.12, 1.5, vS); // on a fin, thin as a film
          vec2 at = gl_FragCoord.xy / uRes;
          // Each colour bends a little differently: rainbows where it folds.
          vec2 bend = -n.xy * (0.05 + 0.16 * (1.0 - c));
          vec3 through = vec3(backdrop(at + bend).r, backdrop(at + bend * 1.2).g, backdrop(at + bend * 1.4).b);
          vec3 split = vec3(n.xy, 0.4) * (0.022 + 0.05 * rim + 0.05 * pulled);
          vec3 q = vP + n * 0.25;
          vec3 inside = vec3(folds(q - split), folds(q), folds(q + split));
          vec3 glint = vec3(threads(q - split * 1.6), threads(q), threads(q + split * 1.6));
          // Grain: fine, in short horizontal lines, never still.
          vec3 g = fract(vec3(floor(gl_FragCoord.xy / vec2(1.5, 1.0)).xyx + floor(uTime * 20.0) * 17.0) * 0.1031);
          g += dot(g, g.yzx + 33.33);
          float grain = fract((g.x + g.y) * g.z) * 2.0 - 1.0;
          vec3 col = inside * mix(vec3(0.78), through, 0.4) * 0.92;
          col += grain * 0.2 * (1.0 - 0.6 * rim) * (1.0 - 0.7 * pulled);
          col = mix(col, vec3(0.95), smoothstep(0.55, 0.95, rim) * 0.7); // a clear edge
          col *= 1.0 - 0.6 * smoothstep(0.32, 0.12, c) * smoothstep(0.0, 0.1, c) * uPower; // drawn on white
          col += glint * (0.75 + pulled);
          vec3 bow = clamp(abs(fract(vS * 2.6 + c * 1.2 + vec3(0.0, 0.33, 0.67)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
          col = mix(col, col * 0.5 + bow * 0.7, pulled * 0.5 * smoothstep(0.75, 0.15, c));
          float film = mix(0.96, 0.34 + 0.5 * rim + 0.5 * max(glint.r, glint.b), pulled);
          gl_FragColor = vec4(clamp(col, 0.0, 1.0) * (0.75 + 0.25 * uPower), film * uShow);
        }`,
    }),
  );
  ball.scale.setScalar(radius * BALL);
  ball.renderOrder = 7;
  /* The orbits: threads of the same liquid, with a coloured ghost each side. */
  const orbits = new THREE.Group();
  const ringGeometry = new THREE.TorusGeometry(1, 0.0024, 5, 220);
  RINGS.forEach((size, i) => {
    const orbit = new THREE.Group();
    // Seen by the shader: the fins of the ball, in the space of this orbit.
    const mine = {
      uFin: { value: Array.from({ length: FINS }, () => new THREE.Vector4(0, 1, 0, 0)) },
      uFlat: uniforms.uFlat,
      uSpin: { value: new THREE.Matrix3() },
      uGrow: { value: 0 }, // 0: not out of the glass yet; 1: a closed orbit
      uFrom: { value: i * 2.51 }, // where its ray leaves the glass
    };
    [
      ["#7f868d", 0.85, 0],
      ["#22c9de", 0.5, 1],
      ["#ff4a6b", 0.45, -1],
    ].forEach(([color, opacity, ghost]) => {
      const ring = new THREE.Mesh(
        ringGeometry,
        new THREE.ShaderMaterial({
          uniforms: {
            ...uniforms,
            ...mine,
            uColor: { value: new THREE.Color(color).convertLinearToSRGB() },
            uAlpha: { value: opacity },
            uGhost: { value: ghost },
          },
          transparent: true,
          depthWrite: false,
          vertexShader: /* glsl */ `
            uniform mat3 uSpin; uniform float uGhost, uGrow, uFrom; varying float vPull, vDrawn, vTip;
            ${WAVES}
            void main() {
              vec3 d = vec3(normalize(position.xy), 0.0), skin = position - d;
              vec3 n = uSpin * d; // the same swell as the ball, at the same side
              float a = tide(n), b = tide(n.zxy + 3.0);
              vPull = 0.0;
              for (int i = 0; i < ${FINS}; i++)
                vPull += uFin[i].w * exp(-(1.0 - dot(d, uFin[i].xyz)) * 16.0);
              // The liquid draws it in, and it shakes there.
              float shake = sin(atan(d.y, d.x) * 34.0 - uTime * 3.0) * 0.007 * vPull;
              float r = 1.0 + a * 0.09 * (1.0 + 0.8 * uStir) - vPull * 0.045 + shake + uGhost * (0.004 + 0.03 * abs(a) * abs(b) + 0.012 * vPull);
              // A ray at first: it leaves the glass, and both ends run around
              // it, opening out, until they meet.
              float arc = abs(mod(atan(d.y, d.x) - uFrom + 3.14159265, 6.2831853) - 3.14159265) / 3.14159265;
              float reach = uGrow * 1.12;
              vDrawn = smoothstep(reach, reach - 0.1, arc);
              vTip = smoothstep(0.22, 0.0, abs(arc - reach + 0.08)) * (1.0 - smoothstep(0.85, 1.0, uGrow));
              float open = 1.0 - pow(1.0 - uGrow, 3.0);
              r *= mix(0.42 + 0.5 * arc, 1.0, open);
              vec3 p = d * r + skin * (1.0 + vPull * 1.4 + vTip * 2.6) + vec3(0.0, 0.0, b * 0.11 + shake);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            }`,
          fragmentShader: /* glsl */ `
            uniform vec3 uColor; uniform float uAlpha, uShow; varying float vPull, vDrawn, vTip;
            void main() { gl_FragColor = vec4(uColor * (1.0 - 0.45 * vTip), uShow * vDrawn * min(1.0, uAlpha * (0.8 + vPull + vTip))); }`,
        }),
      );
      ring.renderOrder = 5;
      ring.frustumCulled = false;
      orbit.add(ring);
    });
    orbit.scale.setScalar(radius * size);
    orbit.rotation.set([1.15, 1.75, 0.55][i], [0.3, -0.45, 0.9][i], 0);
    orbit.userData = mine;
    orbits.add(orbit);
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
  const axis = new THREE.Vector3(),
    out = new THREE.Vector3(),
    twist = new THREE.Quaternion(),
    undo = new THREE.Quaternion(),
    own = new THREE.Vector3(),
    spinning = new THREE.Matrix4();
  // Each fin runs along an orbit, at its own pace.
  const fins = Array.from({ length: FINS }, (_, i) => ({ ring: i % RINGS.length, at: i * 2.51 + (i % 2) * 0.9, pace: [0.34, -0.27, 0.22, -0.4, 0.3][i] }));
  /** Turns `object` by `rate` radians a second around `axis` (group space). */
  const tumble = (object, about, rate, dt) =>
    object.quaternion.premultiply(twist.setFromAxisAngle(own.copy(about).normalize(), rate * dt)).normalize();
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
      const step = reduced ? 0 : dt;
      time += step;
      uniforms.uTime.value = time;
      // Seconds since the particle burst.
      const t = show * BORN - BURST,
        fury = t > 0 && show < 1 ? Math.exp(-t * 1.25) : 0; // the glass is born furious
      uniforms.uBorn.value = t;
      uniforms.uFury.value = fury;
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
      // The glass tumbles where it is, a turn in ~9 s around an axis that
      // wanders: restless, and never a jump. The orbits are dragged along.
      axis.set(Math.sin(time * 0.31) * 0.8, 1, Math.cos(time * 0.23 + 1) * 0.7);
      tumble(ball, axis, 0.7 + fury * 3.5, step);
      orbits.children.forEach((o, i) => {
        out.set(Math.sin(i * 2.1 + time * 0.17), Math.cos(i * 1.3 - time * 0.13) * 0.6, Math.cos(i * 2.6 + time * 0.11));
        tumble(o, axis, 0.2, step);
        tumble(o, out, 0.42 + 0.1 * i, step);
        o.userData.uSpin.value.setFromMatrix4(spinning.makeRotationFromQuaternion(twist.copy(undo.copy(ball.quaternion).invert()).multiply(o.quaternion)));
      });
      ball.position.set(Math.sin(time * 0.53), Math.sin(time * 0.71 + 1), Math.sin(time * 0.37 + 2)).multiplyScalar(radius * 0.025);
      undo.copy(ball.quaternion).invert();
      fins.forEach((f, i) => {
        f.at += step * f.pace;
        const orbit = orbits.children[f.ring];
        // They grow and sink back, some of them always out.
        const reach = 0.12 + 0.72 * Math.pow(0.5 + 0.5 * Math.sin(time * 0.62 + i * 2.4), 1.6) * (1 + 0.25 * Math.min(1, uniforms.uStir.value))
          // The rays of the burst: every fin at full length, then they calm.
          + fury * (0.75 + 0.35 * Math.sin(i * 2.3 + 1)) * Math.min(1, Math.max(0, t - 0.03) * 6);
        out.set(Math.cos(f.at), Math.sin(f.at), 0);
        orbits.children.forEach((o, k) => o.userData.uFin.value[i].set(out.x, out.y, 0, k === f.ring ? reach : 0));
        out.applyQuaternion(orbit.quaternion).applyQuaternion(undo);
        uniforms.uFin.value[i].set(out.x, out.y, out.z, reach);
        uniforms.uFlat.value[i].set(0, 0, 1).applyQuaternion(orbit.quaternion).applyQuaternion(undo);
      });
      uniforms.uStir.value += ((hovered >= 0 ? 0.7 : 0) + fury * 2.4 - uniforms.uStir.value) * Math.min(1, dt * (2.5 + fury * 12));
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
