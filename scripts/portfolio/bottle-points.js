import * as THREE from "../../vendor/three/build/three.module.min.js";

/**
 * The bottle as points, like the Modulor in the room but far denser. The glass,
 * the mead and the label are drawn first, unseen, as they always were; each
 * point sits on the bottle and takes from there the colour of its place. As
 * the bottle comes closer more of them show, so that the label can be read.
 */
export function pointsOf(parts, count) {
  const at = new Float32Array(count * 3),
    out = new Int8Array(count * 4),
    rank = new Float32Array(count * 3);
  let seed = 1829;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    n = new THREE.Vector3();
  let k = 0;
  parts.forEach(({ geometry, share, skip }, which) => {
    const p = geometry.attributes.position,
      normal = geometry.attributes.normal,
      index = geometry.index.array,
      sums = new Float64Array(index.length / 3);
    let sum = 0;
    for (let i = 0; i < sums.length; i++) {
      a.fromBufferAttribute(p, index[i * 3]);
      b.fromBufferAttribute(p, index[i * 3 + 1]).sub(a);
      c.fromBufferAttribute(p, index[i * 3 + 2]).sub(a);
      sum += b.cross(c).length() / 2;
      sums[i] = sum;
    }
    const end = which === parts.length - 1 ? count : Math.min(count, k + Math.round(count * share)),
      first = k;
    let tries = 0;
    while (k < end && tries++ < count * 6) {
      // Evenly spread along the surface, not by chance alone: fewer clumps.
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
      const [i, j, l] = [index[low * 3], index[low * 3 + 1], index[low * 3 + 2]];
      const mix = (from, to) =>
        to.set(0, 0, 0).addScaledVector(a.fromBufferAttribute(from, i), 1 - u - v).addScaledVector(a.fromBufferAttribute(from, j), u).addScaledVector(a.fromBufferAttribute(from, l), v);
      mix(p, c);
      if (skip?.(c)) continue;
      mix(normal, n).normalize();
      at.set([c.x, c.y, c.z], k * 3);
      out.set([n.x * 127, n.y * 127, n.z * 127, 0], k * 4);
      // In what order they appear, how many there are in one square unit, and chance.
      const many = (end - first) / sum;
      rank.set([rand() * many, many, rand()], k * 3);
      k++;
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(at, 3));
  geometry.setAttribute("facing", new THREE.BufferAttribute(out, 4, true));
  geometry.setAttribute("rank", new THREE.BufferAttribute(rank, 3));
  geometry.setDrawRange(0, k);
  const uniforms = {
    truth: { value: null }, // the bottle, drawn whole
    scale: { value: 600 }, // pixels in one unit, one unit away
    fine: { value: 1.6 }, // size of a point, in pixels
    time: { value: 0 },
    come: { value: 1 }, // 0: dust in the air; 1: a bottle
    burst: { value: 0 }, // going through it
    cup: { value: new THREE.Vector4() }, // where it is entered: its middle and size on the glass
    call: { value: 0 }, // how much it calls
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 facing;
      attribute vec3 rank;
      uniform sampler2D truth;
      uniform float scale, fine, time, come, burst, call;
      uniform vec4 cup;
      varying vec4 tint;
      vec3 hash(vec3 q) { return fract(sin(vec3(dot(q, vec3(127.1, 311.7, 74.7)), dot(q, vec3(269.5, 183.3, 246.1)), dot(q, vec3(113.5, 271.9, 124.6)))) * 43758.5453); }
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.);
        vec3 n = normalize(mat3(modelMatrix) * facing.xyz), v = normalize(cameraPosition - w.xyz);
        float turned = dot(n, v);
        // Its colour is that of its place, wherever it may be flying.
        vec4 home = projectionMatrix * viewMatrix * w;
        vec2 u = home.xy / home.w * .5 + .5;
        vec4 ink = texture2D(truth, u);
        // As many as fill the screen with the same grain, near or far.
        float unit = scale / home.w;
        // What is printed has finer points, and closer: it is to be read.
        float print = step(24000., rank.y), size = fine * mix(1., .74, print), cover = mix(1.9, 3.4, print);
        float wanted = cover * unit * unit / (size * size);
        float shown = smoothstep(1., .82, rank.x / wanted) * smoothstep(.02, .14, turned) * step(.02, ink.a);
        // One in some leaves the glass and drifts, as in the figure in the room.
        vec3 r = hash(floor(position * 5.) + .5), s = hash(position * 91.);
        float loose = step(.955, s.x), drift = fract(s.y + time * (.03 + .05 * s.z));
        w.xyz += loose * drift * (n * .34 + vec3(.05 * sin(time + s.y * 40.), .22 * s.z, 0.));
        w.xyz += .0035 * vec3(sin(time * 1.7 + s.x * 40.), sin(time * 1.3 + s.y * 71.), cos(time * 1.5 + s.z * 13.));
        // It gathers in flakes, from the base to the mouth.
        float e = clamp((come * 1.5 - (position.y + 3.7) / 7.4 * .38 - r.x * .12), 0., 1.), far = pow(1. - e, 2.2);
        w.xyz += far * ((r - .5) * vec3(7., 1.8, 4.) + 1.1 * vec3(sin(r.y * 9. + time + far * 4.), -.2, cos(r.z * 9. + time)) + (s - .5) * .7);
        // Through it, it opens like a curtain.
        w.xyz += burst * burst * (n * (.4 + 1.6 * s.y) + vec3(sign(w.x + 1e-4) * (.25 + s.x), (s.z - .5) * 1.6, .6 * s.x));
        gl_Position = projectionMatrix * viewMatrix * w;
        // Very near there are no more to show: they grow, and still cover.
        gl_PointSize = max(size, sqrt(cover / rank.y) * unit) * (.75 + .65 * rank.z) * (1. + 1.4 * burst);
        // From time to time a ring of light opens from the cup: there it is entered.
        vec2 from = vec2(atan(position.x, position.z) - cup.x, position.y - cup.y);
        float beat = fract(time / 3.6), ring = length(from) / cup.z - beat * 1.5;
        float light = call * step(0., position.z) * exp(-ring * ring * 60.) * (1. - beat) * smoothstep(0., .1, beat);
        ink.rgb = mix(ink.rgb, vec3(1., .93, .74) * ink.a, .75 * light);
        tint = vec4(ink.rgb / max(ink.a, .01), shown * smoothstep(0., .25, e) * (1. - loose * drift) * (1. - .75 * burst));
        if (tint.a < .02) gl_Position = vec4(2., 2., 2., 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 tint;
      void main() {
        float r = length(gl_PointCoord - .5) * 2.;
        gl_FragColor = vec4(tint.rgb, tint.a * smoothstep(1.15, .55, r));
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.matrixAutoUpdate = false;
  return { points, uniforms };
}
