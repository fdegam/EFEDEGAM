import * as THREE from "../../vendor/three/build/three.module.min.js";

/**
 * The bottle as points in the round, like the Modulor in the room but far
 * denser. Every point is a thing of its own: on the glass, on both its walls
 * and hardly there; in the mead, which fills the inside up to its level; on
 * the cap; and, closest and sharpest of all, on the label, each with the ink
 * of its place. The bottle can be turned and seen through from any side.
 */
const GLASS = 0,
  CAP = 1,
  LABEL = 2,
  MEAD = 3,
  HAZE = 4;
/** How many points each part has, on a large screen. */
const MANY = { glass: 120000, haze: 2600, mead: 90000, cap: 26000, label: 330000 };

export function pointsOf({ glass, cap, label, mead: honey }, share) {
  const total = Object.values(MANY).reduce((sum, n) => sum + Math.round(n * share), 0);
  const at = new Float32Array(total * 3),
    out = new Int8Array(total * 4), // which way it faces, and what it is
    place = new Uint16Array(total * 2), // on the label
    seed = new Uint16Array(total * 2);
  let next = 1829;
  const rand = () => ((next = (next * 16807) % 2147483647) - 1) / 2147483646;
  let k = 0;
  const put = (x, y, z, nx, ny, nz, kind, u = 0, v = 0) => {
    at.set([x, y, z], k * 3);
    out.set([nx * 127, ny * 127, nz * 127, kind], k * 4);
    place.set([u * 65535, v * 65535], k * 2);
    seed.set([rand() * 65535, rand() * 65535], k * 2);
    k++;
  };
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    n = new THREE.Vector3();
  /** Spreads points over a surface, evenly and not by chance alone. */
  function spread({ geometry, skip }, kind, many) {
    const { position: p, normal, uv } = geometry.attributes,
      index = geometry.index.array,
      sums = new Float64Array(index.length / 3);
    let sum = 0;
    for (let i = 0; i < sums.length; i++) {
      a.fromBufferAttribute(p, index[i * 3]);
      b.fromBufferAttribute(p, index[i * 3 + 1]).sub(a);
      c.fromBufferAttribute(p, index[i * 3 + 2]).sub(a);
      sums[i] = sum += b.cross(c).length() / 2;
    }
    const end = k + many;
    for (let tries = 1; k < end && tries < many * 6; tries++) {
      const want = ((tries * 0.6180339887) % 1) * sum;
      let low = 0,
        high = sums.length - 1;
      while (low < high) {
        const mid = (low + high) >> 1;
        if (sums[mid] < want) low = mid + 1;
        else high = mid;
      }
      let u = rand(),
        v = rand();
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      const corners = [index[low * 3], index[low * 3 + 1], index[low * 3 + 2]],
        parts = [1 - u - v, u, v];
      const mix = (from, to) => corners.reduce((sum, corner, i) => sum.addScaledVector(a.fromBufferAttribute(from, corner), parts[i]), to.set(0, 0, 0));
      mix(p, c);
      if (skip?.(c)) continue;
      mix(normal, n).normalize();
      const of = (get) => corners.reduce((sum, corner, i) => sum + uv[get](corner) * parts[i], 0);
      if (kind === LABEL) put(c.x, c.y, c.z, n.x, n.y, n.z, kind, of("getX"), of("getY"));
      else put(c.x, c.y, c.z, n.x, n.y, n.z, kind);
    }
  }
  const of = (name) => Math.round(MANY[name] * share);
  spread(glass, GLASS, of("glass"));
  spread(glass, HAZE, of("haze"));
  // The mead: anywhere inside the glass.
  const wall = honey.inside.sort((p, q) => p[0] - q[0]),
    [low, high] = [wall[0][0], wall.at(-1)[0]],
    sides = Array.from({ length: 512 }, (_, i) => {
      const y = low + ((high - low) * i) / 511;
      return Math.max(...wall.filter(([h]) => Math.abs(h - y) < 0.03).map(([, r]) => r), 0);
    });
  for (const end = k + of("mead"); k < end; ) {
    const y = rand(),
      x = rand() * 2 - 1,
      z = rand() * 2 - 1,
      side = sides[Math.round(y * 511)],
      far = Math.hypot(x, z);
    // A little more of them by the glass, so that the shape of it is read.
    if (far < side && rand() < 0.45 + 0.55 * (far / side) ** 3) put(x, low + y * (high - low), z, x / (far || 1), 0, z / (far || 1), MEAD);
  }
  spread(cap, CAP, of("cap"));
  const first = k;
  spread(label, LABEL, of("label"));
  // From near, the label asks for more points than from afar: they come in any order.
  const box = label.geometry.parameters,
    dense = (k - first) / (box.height * box.radiusTop * box.thetaLength);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(at, 3));
  geometry.setAttribute("facing", new THREE.BufferAttribute(out, 4));
  geometry.setAttribute("place", new THREE.BufferAttribute(place, 2, true));
  geometry.setAttribute("seed", new THREE.BufferAttribute(seed, 2, true));
  geometry.setDrawRange(0, k);
  const uniforms = {
    print: { value: label.texture },
    dots: { value: label.texture.image.height / label.tall }, // of the print, in one unit
    dense: { value: dense },
    scale: { value: 600 }, // pixels in one unit, one unit away
    fine: { value: 1 }, // size of a point
    time: { value: 0 },
    come: { value: 1 }, // 0: dust in the air; 1: a bottle
    burst: { value: 0 }, // going through it
    cup: { value: new THREE.Vector4() }, // where it is entered: its middle and size on the glass
    call: { value: 0 }, // how much it calls
    hand: { value: new THREE.Vector3() }, // the cursor, and how much it stirs
    mead: { value: new THREE.Vector4(0, 1, 0, 2) }, // its level: a plane, seen from the bottle
    ripple: { value: new THREE.Vector3() }, // height, phase, and how far it climbs when spun
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 facing;
      attribute vec2 place, seed;
      uniform sampler2D print;
      uniform float dots, dense, scale, fine, time, come, burst, call;
      uniform vec4 cup, mead;
      uniform vec3 hand, ripple;
      varying vec4 tint;
      varying float soft;
      // The same currents that bring the Modulor.
      vec3 eddy(vec3 q, float t) {
        return vec3(
          sin(q.y * 2.3 + t + 1.7 * sin(q.z * 1.9 - t * .6)),
          sin(q.z * 2.1 - t * .8 + 1.5 * sin(q.x * 2.4 + t * .5)),
          sin(q.x * 2.6 + t * .9 + 1.6 * sin(q.y * 1.7 - t * .7)));
      }
      float is(float kind) { return step(abs(facing.w - kind), .5); }
      void main() {
        float glass = is(0.), cap = is(1.), label = is(2.), honey = is(3.), haze = is(4.);
        vec3 p = position;
        vec2 s = seed;
        vec3 n = normalize(mat3(modelMatrix) * facing.xyz);
        // The mead turns in slow currents, and only shows below its level.
        float level = 0.;
        if (honey > .5) {
          p += .05 * eddy(p * 1.6 + s.x, time * .5);
          level = dot(mead.xyz, p) - mead.w;
          level -= ripple.x * 2. * (sin(p.x * 7. + ripple.y) + .6 * sin(p.z * 9. - ripple.y * 1.3)) + ripple.z * (dot(p.xz, p.xz) * 3.2 - .5);
        }
        vec4 w = modelMatrix * vec4(p, 1.);
        vec3 v = normalize(cameraPosition - w.xyz);
        float turned = dot(n, v), front = smoothstep(-.1, .25, turned);
        // A breath in each point; the label, which is to be read, keeps still.
        w.xyz += mix(.007, .0012, label) * vec3(sin(time * 1.7 + s.x * 40.), sin(time * 1.3 + s.y * 71.), cos(time * 1.5 + s.x * 13.));
        // One in some leaves the glass and drifts away.
        float loose = glass * step(.965, s.x), drift = fract(s.y + time * (.03 + .05 * fract(s.y * 37.)));
        w.xyz += loose * drift * (n * .4 + vec3(.06 * sin(time + s.y * 40.), .25 * fract(s.y * 91.), 0.));
        // It comes along turning currents, from the base to the mouth, each point its own way.
        float patches = .5 + .25 * (sin(p.y * 3.1 + 2. * sin(p.x * 2.3)) + sin(p.x * 3.7 + p.z * 3.3 + p.y));
        float e = clamp((come - .5 * ((p.y + 3.7) / 7.4 * .62 + patches * .26 + s.x * .12)) / .5, 0., 1.), far = pow(1. - e, 1.9);
        float whirl = far * (1.6 + .8 * s.y), cw = cos(whirl), sw = sin(whirl);
        w.xz = mix(w.xz, mat2(cw, -sw, sw, cw) * w.xz * (1. + 1.7 * far), step(1e-4, far));
        w.xyz += far * (1.5 * eddy(p * .7 + far * 1.3, time * .9) * vec3(1.2, .55, .8) + (vec3(s, fract(s.x * 57.)) - .5) * .5);
        // Under the cursor it gives way as smoke does; the label hardly.
        vec4 now = projectionMatrix * viewMatrix * w;
        vec2 off = now.xy / now.w - hand.xy;
        off.x *= projectionMatrix[1][1] / projectionMatrix[0][0];
        float stir = hand.z * exp(-dot(off, off) * 42.) * (1. - label) * (.25 + 1.5 * s.y * s.y * s.y);
        w.xy += stir * (.5 * off + .13 * eddy(vec3(off * 7., s.x), time * 1.4).xy);
        // Through it, it opens like a curtain.
        w.xyz += burst * burst * (n * (.4 + 1.6 * s.y) + vec3(sign(w.x + 1e-4) * (.25 + s.x), (s.y - .5) * 1.6, .6 * s.x));
        gl_Position = projectionMatrix * viewMatrix * w;
        float unit = scale / gl_Position.w; // pixels in one unit, here
        float close = pow(max(unit / (130. * fine), 1.), .62);
        float light = .5 + .5 * dot(n, normalize(vec3(-.62, .42, .66)));
        float size, alpha;
        vec3 ink;
        soft = 0.;
        if (label > .5) {
          // As many as cover it, however near; and the print, as sharp as they are.
          float cover = 6.5;
          size = max(1.5 * fine, sqrt(cover / dense) * unit);
          vec4 tone = textureLod(print, place, max(0., log2(dots * size * .8 / unit)));
          ink = tone.rgb * mix(.74, 1., light);
          alpha = tone.a * smoothstep(1., .85, s.x * dense * size * size / (cover * unit * unit));
          // From behind, the back of the paper, through the glass.
          ink = mix(vec3(.60, .56, .46), ink, front);
          alpha *= mix(.2, 1., front);
        } else if (honey > .5) {
          float top = exp(-level * level * 900.);
          size = fine * close * (1.5 + 1.3 * s.y + top);
          // No colour of its own: as clear as the glass, and lighter where it ends.
          ink = mix(vec3(.17, .20, .19), vec3(.56, .60, .58), clamp(.25 + .55 * light + .35 * s.x - .2 * step(p.y, -3.2), 0., 1.));
          ink = mix(ink, vec3(.86, .90, .88), top * .7);
          alpha = (.34 + .55 * top) * smoothstep(.012, -.012, level);
        } else if (cap > .5) {
          size = fine * close * (1.25 + .7 * s.y);
          ink = mix(vec3(.13, .12, .10), vec3(.66, .61, .50), pow(light, 2.4));
          alpha = mix(.1, .8, front);
        } else {
          // The glass is hardly there: fainter still on edge, or it would draw an outline.
          size = fine * close * (1.3 + 1.2 * s.y * s.y);
          ink = mix(vec3(.17, .19, .13), vec3(.52, .52, .42), light);
          alpha = mix(.13, .5, smoothstep(.0, .55, abs(turned))) * mix(.62, 1., front);
          if (haze > .5) {
            soft = 1.;
            size = unit * (.10 + .16 * s.y);
            alpha = .035;
            ink = vec3(.34, .37, .36);
          }
        }
        // From time to time a ring of light opens from the cup: there it is entered.
        vec2 from = vec2(atan(p.x, p.z) - cup.x, p.y - cup.y);
        float beat = fract(time / 3.6), ring = length(from) / cup.z - beat * 1.5;
        float lit = call * step(0., p.z) * (1. - honey) * exp(-ring * ring * 60.) * (1. - beat) * smoothstep(0., .1, beat);
        ink = mix(ink, vec3(1., .90, .66), .75 * lit);
        // On its way it is lighter, and grows as it is passed through.
        gl_PointSize = min(size * (1. + 1.4 * burst), 90.);
        tint = vec4(ink, alpha * smoothstep(0., .25, e) * (1. - loose * drift) * (1. - .75 * burst));
        if (tint.a < .01) gl_Position = vec4(2., 2., 2., 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 tint;
      varying float soft;
      void main() {
        float r = length(gl_PointCoord - .5) * 2.;
        // A core and a soft edge; or only haze.
        float a = mix(smoothstep(1.1, .45, r), exp(-r * r * 3.5) * max(1. - r, 0.), soft);
        gl_FragColor = vec4(tint.rgb, tint.a * a);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, uniforms };
}
