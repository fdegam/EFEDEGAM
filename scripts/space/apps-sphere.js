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
 */
const CARDS = 64;
const BALL = 0.44; // radius of the glass, of the sphere's

const FINS = 5;
const RINGS = [0.76, 0.86, 0.95]; // of the sphere's radius: between glass and views

const WAVES = /* glsl */ `
  uniform float uTime, uStir;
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
      f += uFin[i].w * smoothstep(0.0, 0.3, front) * exp(-sqrt(across * across + 0.0007) * 7.5 - pow(along * 3.4, 1.25));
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
            uniform mat3 uSpin; uniform float uGhost; varying float vPull;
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
              vec3 p = d * r + skin * (1.0 + vPull * 1.4) + vec3(0.0, 0.0, b * 0.11 + shake);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            }`,
          fragmentShader: /* glsl */ `
            uniform vec3 uColor; uniform float uAlpha, uShow; varying float vPull;
            void main() { gl_FragColor = vec4(uColor, uShow * min(1.0, uAlpha * (0.8 + vPull))); }`,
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
  function place(show) {
    places.forEach((p, i) => {
      look.lookAt(p, zero, up); // facing outwards
      q.setFromRotationMatrix(look);
      const s = radius * 0.135 * (1 + grown[i] * 0.9) * Math.min(1, Math.max(0, show * 1.6 - (i / CARDS) * 0.6));
      m.compose(p.clone().multiplyScalar(radius * (1 + grown[i] * 0.08)), q, size.set(s * 0.8, s, 1));
      cards.setMatrixAt(i, m);
    });
    cards.instanceMatrix.needsUpdate = true;
  }
  place(0);
  group.add(cards, orbits, ball);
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
  const fins = Array.from({ length: FINS }, (_, i) => ({ ring: i % RINGS.length, at: i * 2.51, pace: [0.34, -0.27, 0.22, -0.4, 0.3][i] }));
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
    /** The application under `raycaster`, or null. */
    /**
     * The application under the ray. A finger is wider than a view: with
     * `near`, the closest one on this side of the sphere will do.
     */
    pick(raycaster, near = false) {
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
    get ball() {
      return ball.position;
    },
    update(dt, { show, power = 1, reduced = false, width, height }) {
      const step = reduced ? 0 : dt;
      time += step;
      uniforms.uTime.value = time;
      uniforms.uShow.value = Math.min(1, show * 1.4);
      uniforms.uPower.value = power;
      uniforms.uRes.value.set(width, height);
      // It slows down under the cursor, so a view can be pressed.
      speed += ((hovered >= 0 ? 0.04 : 1) - speed) * Math.min(1, dt * 6);
      cards.rotation.y += step * 0.3 * speed; // a turn in ~20 s, around the glass
      cards.rotation.x = 0.22 + Math.sin(time * 0.2) * 0.08;
      for (let i = 0; i < CARDS; i++) grown[i] += ((i === hovered ? 1 : 0) - grown[i]) * Math.min(1, dt * 9);
      place(show);
      // The glass tumbles where it is, a turn in ~9 s around an axis that
      // wanders: restless, and never a jump. The orbits are dragged along.
      axis.set(Math.sin(time * 0.31) * 0.8, 1, Math.cos(time * 0.23 + 1) * 0.7);
      tumble(ball, axis, 0.7, step);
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
        const reach = 0.12 + 0.72 * Math.pow(0.5 + 0.5 * Math.sin(time * 0.62 + i * 2.4), 1.6) * (1 + 0.25 * uniforms.uStir.value);
        out.set(Math.cos(f.at), Math.sin(f.at), 0);
        orbits.children.forEach((o, k) => o.userData.uFin.value[i].set(out.x, out.y, 0, k === f.ring ? reach : 0));
        out.applyQuaternion(orbit.quaternion).applyQuaternion(undo);
        uniforms.uFin.value[i].set(out.x, out.y, out.z, reach);
        uniforms.uFlat.value[i].set(0, 0, 1).applyQuaternion(orbit.quaternion).applyQuaternion(undo);
      });
      uniforms.uStir.value += ((hovered >= 0 ? 0.7 : 0) - uniforms.uStir.value) * Math.min(1, dt * 2.5);
      ball.scale.setScalar(radius * BALL * Math.min(1, show * 1.3));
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
