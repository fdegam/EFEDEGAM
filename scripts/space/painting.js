import * as THREE from "three";
import { FRONT } from "./stage.js";
import { boneAt, boneLength } from "./figure.js";
import { SMOKE } from "./smoke.js";

/**
 * A piece of a painting, as a 3D scan, interlaced with the Modulor: the
 * figure is another cloud of points in the same place, seen through the gaps
 * of the scan and going on from its torn side.
 *
 * The Modulor takes the posture of the painted body (`poseFor`), so that
 * each joint lies on the painted one.
 */

/**
 * The posture for `work` (scripts/paintings.js). Its `joints` are points of
 * the picture, 0–1 from the top left, chained as bones: [[bone, from, to]…].
 * Returns { pose, back, scale, origin }: `back` when the figure must be seen
 * from behind for its body to lie on the same side as the painted one;
 * `scale` in metres per picture height, and `origin`, the place of the
 * picture's centre in screen axes (x to the right, y up) from the figure.
 */
export function poseFor(work, limb) {
  const { aspect } = work;
  const at = (p) => new THREE.Vector2((p[0] - 0.5) * aspect, 0.5 - p[1]);
  const bones = work.joints.map(([name, a, b]) => ({ name: name + limb, a: at(a), b: at(b) }));
  const right = limb !== "L";
  // Seen from the front, the body lies to the left of the right-hand limbs.
  const back = work.body ? (work.body === "right") === right : false;
  const side = back ? -1 : 1;
  const long = bones.reduce((sum, j) => sum + boneLength(j.name), 0),
    drawn = bones.reduce((sum, j) => sum + j.a.distanceTo(j.b), 0);
  const scale = (long / drawn) * (work.size ?? 1);
  const pose = {};
  for (const j of bones) {
    const d = j.b.clone().sub(j.a);
    pose[j.name] = {
      dir: new THREE.Vector3(d.x * side, d.y, 0),
      stretch: (d.length() * scale) / boneLength(j.name),
    };
  }
  for (const [name, dir] of Object.entries(work.also ?? {}))
    pose[name.replace("*", limb).replace("~", right ? "L" : "R")] ??= {
      dir: new THREE.Vector3(dir[0] * side, dir[1], dir[2] ?? 0),
      stretch: 1,
    };
  const joint = boneAt(bones[0].name, pose).pivot;
  const origin = new THREE.Vector3(
    joint.x * side - bones[0].a.x * scale,
    joint.y - bones[0].a.y * scale,
    joint.z * side,
  );
  return { pose, back, scale, origin };
}

// A table: the scan asks for noise millions of times as a part is pressed.
const RANDOM = new Float32Array(65536);
for (let i = 0; i < 65536; i++) {
  const v = Math.sin(i * 127.1 + 3.7) * 43758.5453;
  RANDOM[i] = v - Math.floor(v);
}
const hash = (x, y) => RANDOM[((y & 255) << 8) | (x & 255)];
const mix = (a, b, k) => a + (b - a) * k;
const step = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
function noise(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = step(0, 1, x - i),
    v = step(0, 1, y - j);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
function pixels(image) {
  const c = document.createElement("canvas");
  c.width = image.width;
  c.height = image.height;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  return g.getImageData(0, 0, c.width, c.height);
}

/** How far inside the shape a point is: 0 at its edge, 1 at its thickest. */
function distanceInside(image) {
  const k = 200 / Math.max(image.width, image.height),
    gw = Math.max(2, Math.round(image.width * k)),
    gh = Math.max(2, Math.round(image.height * k)),
    far = new Float32Array(gw * gh);
  let most = 0;
  const at = (i, j) => (i < 0 || j < 0 || i >= gw || j >= gh ? 0 : far[j * gw + i]);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const p = Math.floor(((j + 0.5) / gh) * image.height) * image.width + Math.floor(((i + 0.5) / gw) * image.width);
      far[j * gw + i] =
        image.data[p * 4 + 3] < 128
          ? 0
          : Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + 1.414, at(i + 1, j - 1) + 1.414);
    }
  for (let j = gh - 1; j >= 0; j--)
    for (let i = gw - 1; i >= 0; i--) {
      const q = j * gw + i;
      far[q] = Math.min(far[q], at(i + 1, j) + 1, at(i, j + 1) + 1, at(i + 1, j + 1) + 1.414, at(i - 1, j + 1) + 1.414);
      most = Math.max(most, far[q]);
    }
  return {
    at: (u, v) => far[Math.min(gh - 1, Math.floor(v * gh)) * gw + Math.min(gw - 1, Math.floor(u * gw))] / most,
    most: most / gh, // its thickness, in parts of the height
  };
}

/**
 * The painting as if its bodies had been scanned: a cloud of coloured points
 * with real relief, dense where the scanner saw well, with torn edges, gaps
 * in lines and blocks, and stray points around. The eyes of a head are
 * scanned much finer, whole and with more contrast: they rule the picture.
 *
 * `image` and `relief` are the two pictures of the work; `scale`, its height
 * in metres. Returns { group, update }.
 */
export function createPainting(work, image, relief, scale, count, smoke) {
  const group = new THREE.Group();
  group.name = "Painting";
  const w = scale * work.aspect,
    h = scale;
  const colour = pixels(image),
    near = pixels(relief);
  const W = colour.width,
    H = colour.height;
  const erode = work.erode ?? [0.5, -0.8];
  const { at: depthIn, most } = distanceInside(colour);
  // From the outline to the nearest point: an arm is as deep as it is wide.
  const thick = Math.min(Math.min(w, h) * 0.72, most * h * 1.9);
  const depthAt = (u, v) => {
    // Bilinear: the relief is smaller than the picture.
    const x = Math.min(near.width - 1.001, u * near.width),
      y = Math.min(near.height - 1.001, v * near.height),
      i = Math.floor(x),
      j = Math.floor(y),
      d = (a, b) => near.data[(b * near.width + a) * 4];
    return mix(mix(d(i, j), d(i + 1, j), x - i), mix(d(i, j + 1), d(i + 1, j + 1), x - i), y - j) / 255;
  };
  // How much of the picture is scanned: the same density whatever its shape.
  let solid = 0;
  for (let k = 3; k < colour.data.length; k += 4 * 7) if (colour.data[k] > 128) solid++;
  const area = ((solid * 7) / (W * H)) * w * h;
  const fray = work.fray ?? 0.58; // how far in it frays, in parts of its thickness
  const grain = (work.grain ?? 1) * 62; // crumbs along the height
  const position = new Float32Array(count * 3),
    from = new Float32Array(count * 3),
    rgb = new Uint8Array(count * 3),
    seed = new Float32Array(count * 3); // random, how loose (1: a stray point), size
  const eyes = work.eyes ?? [];
  const apart = eyes.length
    ? Math.hypot((eyes[0][0] - eyes[1][0]) * w, (eyes[0][1] - eyes[1][1]) * h)
    : 0;
  const around = Math.max(apart * 0.42, scale * 0.07); // radius of the fine scan
  /** 1 at an eye, 0 beyond `reach` radii. */
  const eyeAt = (u, v, reach) => {
    let far = Infinity;
    for (const e of eyes) far = Math.min(far, Math.hypot((u - e[0]) * w, ((v - e[1]) * h) / 0.8));
    return step(reach, reach * 0.55, far / around);
  };
  const fine = eyes.length ? 0.3 : 0; // share of the points that the eyes take
  const dot = Math.sqrt(area / (count * (1 - fine))) * 1.75; // just closes where it is dense
  const fineDot = eyes.length ? Math.sqrt((Math.PI * around * around * 0.8 * 2) / (count * fine)) * 2 : dot;
  let n = 0;
  for (let guard = count * 8; n < count && guard; guard--) {
    let u = Math.random(),
      v = Math.random();
    const close = Math.random() < fine;
    if (close) {
      const e = eyes[Math.random() < 0.5 ? 0 : 1],
        a = Math.random() * Math.PI * 2,
        q = Math.sqrt(Math.random()) * around;
      u = e[0] + (Math.cos(a) * q) / w;
      v = e[1] + (Math.sin(a) * q * 0.8) / h;
      if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
    }
    const eye = eyeAt(u, v, 1);
    // The coarse points leave the eyes to the fine ones, and these fade out.
    if (Math.random() < (close ? 1 - eye : eye)) continue;
    const k = (Math.floor(v * H) * W + Math.floor(u * W)) * 4;
    if (colour.data[k + 3] < 128) continue;
    const z = depthAt(u, v),
      r = Math.random();
    // There is no outline: what is seen from the front is whole, and towards
    // the edges (and one side) the scan breaks into crumbs, then nothing.
    const inside = depthIn(u, v),
      along = (u - 0.5) * erode[0] - (v - 0.5) * erode[1] + 0.5;
    const a = u * work.aspect * grain,
      b = v * grain;
    const crumb = noise(a * 0.24, b * 0.24) * 0.34 + noise(a, b) * 0.4 + noise(a * 2.6 + 9, b * 2.6) * 0.26;
    const whole = Math.max(
      step(0, 1, inside / fray) * (1 - step(0.6, 1.1, along + (noise(a * 0.12 + 5, b * 0.12) - 0.5) * 0.5)),
      eyeAt(u, v, 2.1) * step(0, 0.3, inside),
    );
    let x = (u - 0.5) * w,
      y = (0.5 - v) * h,
      d = (z - 0.2) * thick; // around the Modulor: its points show in the gaps
    if ((crumb - 0.5) * 2 + 0.5 > whole * 1.5 - 0.22) {
      // Some of what is lost stays around as stray points, in strands.
      if (r > 0.035) continue;
      const far = Math.pow(Math.random(), 2.4) * scale * 0.5,
        strand = noise(u * 26, v * 26) - 0.5;
      x += (erode[0] * 0.7 + strand * 1.5) * far;
      y += (erode[1] * 0.7 + (noise(v * 26 + 9, u * 26) - 0.5) * 1.5) * far;
      d += (Math.random() - 0.65) * far;
      seed[n * 3 + 1] = 1;
    } else {
      // Whole crumbs come off and stay floating by the edge.
      const off = (1 - whole) * scale * 0.16 * Math.max(0, noise(a * 0.7 + 40, b * 0.7) - 0.45),
        way = noise(a * 0.3, b * 0.3 + 70) * Math.PI * 4;
      x += Math.cos(way) * off;
      y += Math.sin(way) * off;
      seed[n * 3 + 1] = (1 - whole) * 0.4;
      d += (Math.random() - 0.5) * (close ? 0.002 : 0.004 + 0.03 * (1 - whole)) * scale;
    }
    position.set([x, y, d], n * 3);
    from.set([x * 1.5 + (Math.random() - 0.5) * w, y + (Math.random() - 0.5) * h * 0.5, (Math.random() - 0.4) * h], n * 3);
    // A scanner's exposure: a little light into the darkest varnish.
    const deep = eyeAt(u, v, 1.5) * 0.3;
    for (let c = 0; c < 3; c++) {
      const tone = Math.pow(colour.data[k + c] / 255, 0.86);
      rgb[n * 3 + c] = 255 * Math.min(1, Math.max(0, tone + (tone - 0.36) * deep));
    }
    seed[n * 3] = Math.random();
    seed[n * 3 + 2] = close ? fineDot / dot : 1;
    n++;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("aFrom", new THREE.BufferAttribute(from, 3));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(rgb, 3, true));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seed, 3));
  geometry.setDrawRange(0, n);
  const uniforms = {
    ...smoke.uniforms,
    uReveal: { value: 0 },
    uTime: { value: 0 },
    uDim: { value: 1 },
    uHeight: { value: h },
    uDot: { value: dot },
    uScale: { value: 600 },
    uTall: { value: 600 },
    uLoose: { value: eyes.length ? 0.026 : 0.05 }, // metres; a face must stay a face
  };
  const cloud = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aFrom, aColor, aSeed;
        uniform float uReveal, uTime, uHeight, uDot, uScale, uDim, uTall, uLoose;
        ${SMOKE}
        varying vec3 vColor;
        void main() {
          // Scanned from top to bottom: each point falls into place.
          float turn = (0.5 - position.y / uHeight) * 0.55 + aSeed.x * 0.2;
          float k = smoothstep(turn, turn + 0.25, uReveal);
          vec3 p = mix(aFrom, position, k);
          float t = uTime * 0.6 + aSeed.x * 6.3;
          // What is loose floats: the torn edges never rest.
          vec3 q = position / uHeight * 9.0;
          p += aSeed.y * uHeight * 0.014 * vec3(sin(t + q.y * 1.4), cos(t * 1.2 + q.x), sin(t * 0.8));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          // Smoke under the cursor; the fine points of the eyes hold on more.
          waft(gl_Position, aSeed.x, uLoose * (aSeed.z < 1.0 ? 0.45 : 1.0) * (1.0 + aSeed.y) * uScale / uTall / max(0.1, -mv.z));
          float line = smoothstep(0.0, 0.5, k) * (1.0 - smoothstep(0.5, 1.0, k)); // the light passing
          vColor = mix(aColor, vec3(1.0), line * 0.5) * uDim;
          gl_PointSize = k <= 0.0 ? 0.0 : clamp(uDot * aSeed.z * (0.8 + 0.5 * aSeed.x) * uScale / -mv.z, 1.0, 14.0);
          if (k <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: "varying vec3 vColor; void main() { gl_FragColor = vec4(vColor, 1.0); }",
    }),
  );
  cloud.frustumCulled = false;
  cloud.renderOrder = 3;
  group.add(cloud);
  group.traverse((o) => o.layers.set(FRONT));
  let time = 0;
  return {
    group,
    width: w,
    height: h,
    count: n,
    /**
     * `reveal` 0–1; `power`, the light of the room; `look`, the cursor (−1…1
     * across and up): the scan turns a little with it, and its relief shows.
     */
    update(dt, { reveal, power, pixels, tall, look }) {
      time += dt;
      uniforms.uTime.value = time;
      uniforms.uReveal.value = reveal * 1.05;
      uniforms.uDim.value = 0.4 + 0.6 * power;
      uniforms.uScale.value = pixels;
      uniforms.uTall.value = tall;
      const k = 1 - Math.exp(-dt * 3);
      cloud.rotation.y += ((look?.x ?? 0) * (eyes.length ? 0.14 : 0.24) + Math.sin(time * 0.45) * 0.07 - cloud.rotation.y) * k;
      // A head hardly nods: the frame cuts it under the nose.
      cloud.rotation.x += (-(look?.y ?? 0) * (eyes.length ? 0.05 : 0.16) + Math.sin(time * 0.33) * 0.03 - cloud.rotation.x) * k;
    },
    dispose() {
      group.removeFromParent();
      geometry.dispose();
      cloud.material.dispose();
    },
  };
}
