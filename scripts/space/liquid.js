import * as THREE from "three";
import { BACKDROP } from "./stage.js";

/**
 * The ball of liquid glass and its orbits: one body, after the owner's
 * reference (an animated orb). The ball keeps its place and tumbles without
 * rest; the orbits tilt around it, and its skin is pulled out in sharp fins
 * that run along them, while they ripple with the same swell and give way
 * where a fin pulls.
 *
 * Two places share it: the heart of the applications (apps-sphere.js) and,
 * in blue, the sphere that opens the page (orb.js).
 */
const FINS = 5;
const RINGS = [0.76, 0.86, 0.95]; // of the whole radius: outside the glass
// Each orbit: a thread and a coloured ghost each side [colour, opacity, side].
const COLORS = {
  glass: [
    ["#7f868d", 0.85, 0],
    ["#22c9de", 0.5, 1],
    ["#ff4a6b", 0.45, -1],
  ],
  blue: [
    ["#a9ccff", 0.6, 0],
    ["#3d86ff", 0.4, 1],
    ["#5fb4ff", 0.35, -1],
  ],
};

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

/**
 * @param backdrop  uniforms of what the glass refracts: uRoom and uWash (stage.js)
 * @param radius    of the whole; `size`: the glass's share of it
 * @param thread    half the thickness of an orbit, for an orbit of radius 1
 */
export function createLiquid(backdrop, { radius, ball: size, detail = 64, thread = 0.0024, blue = false }) {
  const uniforms = {
    ...backdrop,
    uTime: { value: 0 },
    uStir: { value: 0 },
    uFin: { value: Array.from({ length: FINS }, () => new THREE.Vector4(0, 1, 0, 0)) },
    uFlat: { value: Array.from({ length: FINS }, () => new THREE.Vector3(1, 0, 0)) },
    uShow: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uPower: { value: 1 },
    uFury: { value: 0 }, // 1 at the burst: the fins are thin rays
    uBlue: { value: blue ? 1 : 0 }, // how much it shines in blue
  };
  /* The liquid glass. */
  const ball = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1, detail),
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
        uniform float uShow, uPower, uBlue; uniform vec2 uRes;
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
          if (uBlue > 0.0) {
            // The one of the entrance, in the dark: the same silver glass, under
            // a cold blue light that burns on its edges and folds.
            float body = smoothstep(0.25, 1.05, dot(inside, vec3(0.333)));
            vec3 night = mix(vec3(0.015, 0.035, 0.085), vec3(0.40, 0.56, 0.80), body * body);
            night += vec3(0.30, 0.58, 1.0) * (pow(1.0 - c, 1.5) * 1.05 + pulled * 0.3);
            night += glint * vec3(0.75, 0.9, 1.0) * 1.3 + grain * 0.13 * vec3(0.8, 0.95, 1.2);
            night += bow * vec3(0.1, 0.22, 0.4) * smoothstep(0.75, 0.15, c);
            col = mix(col, night * uBlue, min(uBlue, 1.0));
          }
          float film = mix(0.96, 0.34 + 0.5 * rim + 0.5 * max(glint.r, glint.b), pulled);
          gl_FragColor = vec4(clamp(col, 0.0, 1.0) * (0.75 + 0.25 * uPower), film * uShow);
        }`,
    }),
  );
  ball.scale.setScalar(radius * size);
  ball.renderOrder = 7;
  /* The orbits: threads of the same liquid, with a coloured ghost each side. */
  const orbits = new THREE.Group();
  const ringGeometry = new THREE.TorusGeometry(1, thread, 5, 220);
  RINGS.forEach((share, i) => {
    const orbit = new THREE.Group();
    // Seen by the shader: the fins of the ball, in the space of this orbit.
    const mine = {
      uFin: { value: Array.from({ length: FINS }, () => new THREE.Vector4(0, 1, 0, 0)) },
      uFlat: uniforms.uFlat,
      uSpin: { value: new THREE.Matrix3() },
      uGrow: { value: 0 }, // 0: not out of the glass yet; 1: a closed orbit
      uFrom: { value: i * 2.51 }, // where its ray leaves the glass
    };
    COLORS[blue ? "blue" : "glass"].forEach(([color, opacity, ghost]) => {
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
      ring.renderOrder = blue ? 8 : 5; // the blue ones shine over the glass, too
      ring.frustumCulled = false;
      orbit.add(ring);
    });
    orbit.scale.setScalar(radius * share);
    orbit.rotation.set([1.15, 1.75, 0.55][i], [0.3, -0.45, 0.9][i], 0);
    orbit.userData = mine;
    orbits.add(orbit);
  });
  let time = 0;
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
  return {
    ball,
    orbits,
    uniforms,
    /**
     * @param step  seconds that the liquid moves (0: still); `dt`, that pass
     * @param fury  0–1 and more: how violently; `rays`: its fins at full length
     * @param stir  agitation of the skin
     */
    update(step, dt, { fury = 0, rays = 1, stir = 0 } = {}) {
      time += step;
      uniforms.uTime.value = time;
      uniforms.uFury.value = fury;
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
          + fury * (0.75 + 0.35 * Math.sin(i * 2.3 + 1)) * rays;
        out.set(Math.cos(f.at), Math.sin(f.at), 0);
        orbits.children.forEach((o, k) => o.userData.uFin.value[i].set(out.x, out.y, 0, k === f.ring ? reach : 0));
        out.applyQuaternion(orbit.quaternion).applyQuaternion(undo);
        uniforms.uFin.value[i].set(out.x, out.y, out.z, reach);
        uniforms.uFlat.value[i].set(0, 0, 1).applyQuaternion(orbit.quaternion).applyQuaternion(undo);
      });
      uniforms.uStir.value += (stir + fury * 2.4 - uniforms.uStir.value) * Math.min(1, dt * (2.5 + fury * 12));
    },
  };
}
