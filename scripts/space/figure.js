import * as THREE from "three";

/**
 * The Modulor made of light points, standing at the centre of the room: Le
 * Corbusier's measure of man (1.83 m tall, navel at 1.13 m, raised hand at
 * 2.26 m), modelled in the round in human-points.js, as a glowing cloud
 * with a soft halo.
 *
 * It turns slowly, the cursor stirs the points like smoke (smoke.js), and
 * they part around the camera when it walks (or rushes) through the figure.
 * Under the cursor it stops turning, and the part of the body that would
 * open lights up and keeps its place, so that it can be pressed.
 *
 * Future: replace the procedural body with the owner's own scan. Any point
 * cloud works: pass `{ points: Float32Array(xyz…), layers?: Float32Array }`
 * to `createFigure` (metres, feet at y = 0, facing +z).
 */
import { BONES, humanPoints, REACH } from "./human-points.js";
import { SMOKE } from "./smoke.js";

// Per-point randomness for the shader (twinkle, size, dust); the body's
// shape itself comes from human-points.js.
const rand = (() => {
  let s = 1492;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
})();

const LIGHT = new THREE.Color("#eef9f3");
/** Layer of what is drawn sharp in front of the stage (stage.js). */
export const FRONT = 1;

/**
 * The room has no real-time lamps (its light is baked), so the figure's
 * shadow is drawn: a soft dark contact patch under the feet. (Shading the
 * floor point by point added nothing visible and took most of the loading
 * time: one canvas blur for each of the 40,000 points.)
 */
function shadowTexture() {
  const size = 256,
    extent = 1.8; // metres covered by the texture
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  g.filter = "blur(10px)";
  const contact = g.createRadialGradient(
    size / 2,
    size / 2 + 6,
    2,
    size / 2,
    size / 2 + 6,
    size * 0.2,
  );
  contact.addColorStop(0, "rgba(0,0,0,0.72)");
  contact.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = contact;
  g.beginPath();
  g.ellipse(
    size / 2,
    size / 2 + 6,
    size * 0.2,
    size * 0.1,
    0,
    0,
    Math.PI * 2,
  );
  g.fill();
  const t = new THREE.CanvasTexture(c);
  return { texture: t, extent };
}

/* ------------------------------------------------------------------ */
/* Posture: the skeleton of human-points.js, moved on the GPU.          */
/* ------------------------------------------------------------------ */
const rest = BONES.map((b) => {
  const pivot = new THREE.Vector3(...b.pivot),
    axis = new THREE.Vector3(...b.tip).sub(pivot);
  return { pivot, length: axis.length(), axis: axis.normalize() };
});
/**
 * Bone matrices for a posture. `pose` maps a bone's name to { dir, stretch }:
 * where it points (figure space) and how much longer it is; a bone that is
 * not named follows its parent. Returns { turns, stretches }.
 */
function solve(pose) {
  const turns = [],
    stretches = [];
  BONES.forEach((b, i) => {
    const wanted = pose?.[b.name];
    turns[i] = wanted
      ? new THREE.Quaternion().setFromUnitVectors(rest[i].axis, wanted.dir.clone().normalize())
      : b.parent >= 0
        ? turns[b.parent].clone()
        : new THREE.Quaternion();
    stretches[i] = wanted?.stretch ?? 1;
  });
  return { turns, stretches };
}
const scaling = new THREE.Matrix4(),
  moving = new THREE.Matrix4();
/** Writes the matrices of a posture; joints stay joined. */
function skeleton({ turns, stretches }, out) {
  BONES.forEach((b, i) => {
    const { pivot, axis: a } = rest[i];
    const at = b.parent < 0 ? pivot.clone() : pivot.clone().applyMatrix4(out[b.parent]);
    const s = stretches[i] - 1; // lengthened only along the bone
    scaling.set(
      1 + s * a.x * a.x, s * a.x * a.y, s * a.x * a.z, 0,
      s * a.y * a.x, 1 + s * a.y * a.y, s * a.y * a.z, 0,
      s * a.z * a.x, s * a.z * a.y, 1 + s * a.z * a.z, 0,
      0, 0, 0, 1,
    );
    out[i]
      .compose(at, turns[i], new THREE.Vector3(1, 1, 1))
      .multiply(scaling)
      .multiply(moving.makeTranslation(-pivot.x, -pivot.y, -pivot.z));
  });
  return out;
}
const matrices = () => BONES.map(() => new THREE.Matrix4());
/** Where a bone starts and ends in a posture, in figure space. */
export function boneAt(name, pose) {
  const i = BONES.findIndex((b) => b.name === name);
  const m = skeleton(solve(pose), matrices())[i];
  return {
    pivot: new THREE.Vector3(...BONES[i].pivot).applyMatrix4(m),
    tip: new THREE.Vector3(...BONES[i].tip).applyMatrix4(m),
  };
}
/** The bones of the same part of the body, and side, as `bone`. */
const sameLimb = (bone) =>
  new Set(BONES.flatMap((b, i) => (b.zone === bone.zone && (bone.zone === "torso" || b.name.slice(-1) === bone.name.slice(-1)) ? [i] : [])));
export const boneLength = (name) => rest[BONES.findIndex((b) => b.name === name)].length;

/**
 * Builds the figure at `position`. Returns { object, update(dt, state) }.
 * state: { assemble 0–1, luminous 0–1, opacity 0–1, ray: Ray|null, camera, reduced }.
 */
export function createFigure(position, source, smoke) {
  source ??= humanPoints();
  const { points, layers, bones } = source;
  const n = points.length / 3;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(points, 3));
  const seed = new Float32Array(n);
  for (let i = 0; i < n; i++) seed[i] = rand();
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  geo.setAttribute(
    "aLayer",
    new THREE.BufferAttribute(layers ?? new Float32Array(n), 1),
  );
  geo.setAttribute("aBone", new THREE.BufferAttribute(bones ?? new Float32Array(n * 3), 3));
  let posture = solve(null),
    from = posture,
    goal = posture,
    postureAt = 1,
    facing = null; // the angle it turns to and keeps, or null: it goes on turning
  const uniforms = {
    uBones: { value: skeleton(posture, matrices()) },
    uInk: { value: 0 }, // 0: light added to the room; 1: ink over a white scene
    uClear: { value: new THREE.Vector2() }, // 1: no points on the right half (x) or the lower half (y)
    uFine: { value: 1 }, // size of the sparks, smaller when seen up close
    uTime: { value: 0 },
    uAngle: { value: 0 },
    uAssemble: { value: 1 },
    uOpacity: { value: 1 },
    uLuminous: { value: 0 },
    ...smoke.uniforms,
    uReach: { value: 0.06 }, // metres that the smoke may carry a point
    uTall: { value: 600 }, // height of the screen, in pixels
    uHot: { value: BONES.map(() => 0) }, // 1: bones under the cursor
    uCam: { value: new THREE.Vector3() },
    uPart: { value: 1 }, // 0: the points do not part around the camera
    uScale: { value: 600 },
    uLight: { value: LIGHT },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    // Light adds to the room (it glows); over a white scene it would not be
    // seen, so there it is drawn as ink. Both, premultiplied: see uInk.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute float aSeed, aLayer;
      attribute vec3 aBone;
      uniform mat4 uBones[${BONES.length}];
      uniform float uFine, uInk;
      uniform vec2 uClear;
      uniform float uTime, uAngle, uAssemble, uOpacity, uScale, uLuminous, uReach, uTall;
      uniform float uHot[${BONES.length}];
      uniform vec3 uCam;
      ${SMOKE}
      uniform float uPart;
      varying float vAlpha, vGlow, vLayer, vAsh;
      /* The gathering: the body comes back as it does after the Blip in the
         Avengers films (the owner's reference). Not point by point: in flakes
         of ash that tumble along turning currents of air, from everywhere, and settle on the
         body in patches, from the chest outwards; feet and raised hand, last. */
      vec3 hash3(vec3 q) {
        q = vec3(dot(q, vec3(127.1, 311.7, 74.7)), dot(q, vec3(269.5, 183.3, 246.1)), dot(q, vec3(113.5, 271.9, 124.6)));
        return fract(sin(q) * 43758.5453);
      }
      vec3 eddy(vec3 q, float t) {
        return vec3(
          sin(q.y * 2.3 + t + 1.7 * sin(q.z * 1.9 - t * 0.6)),
          sin(q.z * 2.1 - t * 0.8 + 1.5 * sin(q.x * 2.4 + t * 0.5)),
          sin(q.x * 2.6 + t * 0.9 + 1.6 * sin(q.y * 1.7 - t * 0.7)));
      }
      // Moves p (figure space, then turned by facing) to where it is now.
      float gather(inout vec3 p, mat2 facing, out float ash, out float landing) {
        vec3 cell = floor(p * mix(26.0, 44.0, step(0.5, fract(aSeed * 91.7))));
        vec3 h = hash3(cell + 0.5), centre = (cell + 0.5) / mix(26.0, 44.0, step(0.5, fract(aSeed * 91.7)));
        vec3 far = (centre - vec3(-0.03, 1.32, 0.0)) * vec3(1.5, 1.0, 1.5);
        float patches = 0.5 + 0.25 * (sin(centre.y * 17.0 + 2.0 * sin(centre.x * 13.0)) + sin(centre.x * 21.0 + centre.z * 19.0 + centre.y * 6.0));
        float turn = clamp(length(far) / 1.36 * 0.74 + patches * 0.2 + h.x * 0.06, 0.0, 1.0);
        turn = min(1.0, turn + step(0.965, h.y) * 0.18); // stragglers
        float e = clamp((uAssemble - turn * 0.64) / 0.36, 0.0, 1.0);
        float away = pow(1.0 - e, 1.9); // it slows down as it settles
        // The flake tumbles; in the end it lies flat on the body.
        vec3 bit = p - centre, axis = normalize(h - 0.5 + 1e-3);
        float roll = away * (7.0 + 9.0 * h.z), cr = cos(roll), sr = sin(roll);
        bit = bit * cr + cross(axis, bit) * sr + axis * dot(axis, bit) * (1.0 - cr);
        centre.xz = facing * centre.xz;
        bit.xz = facing * bit.xz;
        // The currents: eleven, evenly around, above and below. Every flake
        // takes one, so that at any moment they come from the whole room.
        vec3 s1 = hash3(cell + 7.5);
        float way = floor(s1.x * 11.0);
        float round = 6.2832 * (way / 11.0 + 0.07 * (s1.y - 0.5)), rise = 0.85 * sin(way * 2.4) + 0.15 + 0.3 * (s1.z - 0.5);
        vec3 from = vec3(cos(round), rise, sin(round) * 0.8);
        float whirl = away * (1.5 + 1.1 * h.z), cw = cos(whirl), sw = sin(whirl);
        vec3 at = centre;
        at.xz = mat2(cw, -sw, sw, cw) * (at.xz * (1.0 + away * 1.6));
        at += away * (0.6 + 1.2 * h.y) * 1.35 * from;
        at += eddy(centre * 1.6 + from * 1.7 + away * 1.4, uTime * 1.1) * vec3(0.3, 0.24, 0.3) * away * (0.7 + 0.6 * h.z);
        p = at + bit * (1.0 + away * 0.5);
        p.y = max(p.y, 0.01);
        float shown = smoothstep(0.0, 0.22, e);
        ash = shown * (1.0 - smoothstep(0.72, 0.98, e));
        landing = smoothstep(0.7, 0.92, e) * (1.0 - smoothstep(0.94, 1.0, e));
        return shown;
      }
      void main() {
        vec4 r = vec4(position, 1.0);
        vec3 p = mix((uBones[int(aBone.x + 0.5)] * r).xyz, (uBones[int(aBone.y + 0.5)] * r).xyz, aBone.z);
        float c = cos(uAngle), s = sin(uAngle);
        mat2 facing = mat2(c, -s, s, c);
        float ash = 0.0, landing = 0.0, come = 1.0;
        if (uAssemble < 1.0) {
          come = gather(p, facing, ash, landing);
        } else p.xz = facing * p.xz;
        vec3 w = (modelMatrix * vec4(p, 1.0)).xyz;
        // A living surface: a breath of motion per point.
        w += 0.0035 * vec3(sin(uTime * 1.7 + aSeed * 40.0), sin(uTime * 1.3 + aSeed * 71.0), cos(uTime * 1.5 + aSeed * 13.0));
        // Walking through: the points part around the camera.
        vec3 fc = w - uCam;
        float dc = length(fc);
        float g = pow(clamp(1.0 - dc / 0.95, 0.0, 1.0), 2.0) * uPart;
        w += fc / max(dc, 1e-4) * g * 0.55;
        vec4 mv = viewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mv;
        float hot = mix(uHot[int(aBone.x + 0.5)], uHot[int(aBone.y + 0.5)], aBone.z);
        float f = waft(gl_Position, aSeed, uReach * (1.0 - 0.8 * hot) * uScale / uTall / max(0.1, -mv.z));
        // Body sparks and a faint halo; in the dark the halo grows strong.
        float layer = aLayer < 0.5 ? 0.75 * (1.0 + 0.6 * uLuminous) : mix(0.045, 0.26, uLuminous);
        // The ash only exists while it comes: nothing floats before.
        vAlpha = uOpacity * (aLayer < 0.5 ? come : (1.0 - ash) * come * come) * layer * mix(1.0, smoothstep(0.08, 0.4, dc), uPart) * (0.75 + 0.25 * sin(uTime * 2.0 + aSeed * 60.0));
        vGlow = f * 0.35 + g + hot * 1.1 + landing * 0.9 + ash * 0.35;
        // Over the lit walls it comes as dark ash, and turns into light on landing.
        vAsh = ash * (1.0 - uLuminous) * 0.85;
        vLayer = aLayer;
        float size = aLayer < 0.5 ? 0.0047 + aSeed * 0.0047 : (0.05 + aSeed * 0.07) * (1.0 + 0.55 * uLuminous);
        // Under a text, nothing.
        vec2 at = gl_Position.xy / gl_Position.w;
        vAlpha *= 1.0 - uClear.x * smoothstep(-0.12, 0.02, at.x);
        vAlpha *= 1.0 - uClear.y * smoothstep(0.12, -0.02, at.y);
        if (aLayer > 0.5) vAlpha *= 1.0 - 0.8 * uInk;
        gl_PointSize = clamp(size * (1.0 + 0.3 * hot + 0.35 * ash) * uFine * uScale / -mv.z, 1.0, aLayer < 0.5 ? 8.0 : 96.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLight;
      uniform float uInk;
      varying float vAlpha, vGlow, vLayer, vAsh;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        // Sparks: a bright core with a soft edge. Halo: a wide gaussian haze.
        float a = vLayer < 0.5
          ? smoothstep(1.0, 0.2, r) * (0.55 + 0.45 * smoothstep(0.5, 0.0, r))
          : exp(-r * r * 3.5) * (1.0 - r);
        a *= vAlpha * (1.0 + vGlow * 1.5);
        if (a < 0.004) discard;
        gl_FragColor = mix(vec4(uLight * a * a, 0.0), vec4(vec3(0.16, 0.18, 0.2) * a, a), max(uInk, vAsh));
      }`,
  });
  const { texture: shade, extent } = shadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    color: "#0e1a13",
    alphaMap: shade,
    transparent: true,
    depthWrite: false,
    opacity: 0,
  });
  // alphaMap reads the green channel; the canvas is black on transparent,
  // so use its alpha instead.
  shadowMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <alphamap_fragment>",
      "diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).a;",
    );
  };
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(extent, extent),
    shadowMat,
  );
  shadow.geometry.rotateX(-Math.PI / 2);
  shadow.position.copy(position).setY(0.004);
  shadow.renderOrder = 1;
  shadow.name = "Point_Figure_Shadow";
  // Lights out: the figure lights the carpet around its feet.
  const pc = document.createElement("canvas");
  pc.width = pc.height = 128;
  const pctx = pc.getContext("2d");
  const grad = pctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  pctx.fillStyle = grad;
  pctx.fillRect(0, 0, 128, 128);
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(pc),
      color: LIGHT,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  pool.position.copy(position).setY(0.005);
  pool.name = "Point_Figure_Glow";
  pool.renderOrder = 1;
  const object = new THREE.Points(geo, material);
  object.name = "Point_Figure";
  object.position.copy(position);
  object.frustumCulled = false;
  object.renderOrder = 4;
  // The space it sweeps as it turns, for the "is it on screen" test: tight,
  // so nothing is drawn while the visitor has their back to it.
  const bounds = new THREE.Box3(
    position.clone().add(new THREE.Vector3(-0.34, 0, -0.34)),
    position.clone().add(new THREE.Vector3(0.34, REACH, 0.34)),
  );
  let time = 0,
    spin = 1; // 0: it waits, still, under the cursor
  return {
    object,
    shadow,
    pool,
    bounds,
    get angle() {
      return uniforms.uAngle.value;
    },
    /** True while it stands still under the cursor. */
    get waiting() {
      return spin < 0.1;
    },
    /** True while it changes posture. */
    get posing() {
      return postureAt < 1;
    },
    /**
     * Takes a posture (see `solve`) and turns to `angle`, where it stays.
     * With no arguments, back to the Modulor's own, turning again.
     */
    pose(next = null, angle = null) {
      from = posture;
      goal = solve(next);
      postureAt = 0;
      facing = angle;
    },
    /** Advances the figure; returns true while it needs more frames. */
    update(
      dt,
      {
        camera,
        viewportHeight,
        assemble = 1,
        luminous = 0,
        opacity = 1,
        reduced = false,
        part = 1,
        ink = 0,
        fine = 1,
        clear = 0,
        hovered = null, // the bone under the cursor
      },
    ) {
      time += dt;
      uniforms.uTime.value = reduced ? 0 : time;
      if (facing !== null) {
        // The short way round, slowing down as it arrives.
        const turn = Math.PI * 2;
        const left = ((((facing - uniforms.uAngle.value) % turn) + turn * 1.5) % turn) - Math.PI;
        uniforms.uAngle.value += left * (reduced ? 1 : 1 - Math.exp(-dt * 3.4));
      } else if (!reduced) {
        spin += ((hovered ? 0 : 1) - spin) * (1 - Math.exp(-dt * 5));
        uniforms.uAngle.value += dt * 0.22 * spin; // a full turn in ~29 s
      }
      // The whole part lights up: an arm is two bones of the same side.
      const over = hovered && sameLimb(hovered);
      uniforms.uHot.value.forEach((hot, i, all) => {
        all[i] = hot + ((over?.has(i) ? 1 : 0) - hot) * (1 - Math.exp(-dt * 9));
      });
      uniforms.uReach.value = part ? 0.06 : 0.045;
      uniforms.uTall.value = viewportHeight;
      if (postureAt < 1) {
        postureAt = reduced ? 1 : Math.min(1, postureAt + dt / 1.5);
        const k = postureAt * postureAt * (3 - 2 * postureAt);
        posture = {
          turns: goal.turns.map((q, i) => from.turns[i].clone().slerp(q, k)),
          stretches: goal.stretches.map((v, i) => from.stretches[i] + (v - from.stretches[i]) * k),
        };
        skeleton(posture, uniforms.uBones.value);
      }
      uniforms.uInk.value = ink;
      const upright = camera.aspect < 1;
      uniforms.uClear.value.set(upright ? 0 : clear, upright ? clear : 0);
      uniforms.uFine.value = fine;
      uniforms.uAssemble.value = assemble;
      uniforms.uLuminous.value = luminous;
      pool.material.opacity = 0.22 * luminous * Math.min(1, assemble);
      pool.visible = pool.material.opacity > 0.002;
      uniforms.uOpacity.value = opacity;
      shadow.rotation.y = uniforms.uAngle.value; // it turns with the figure
      shadow.material.opacity =
        opacity *
        Math.min(1, Math.max(0, (assemble - 0.68) / 0.3)) * // with the feet
        (1 - luminous * 0.8);
      uniforms.uCam.value.copy(camera.position);
      // Seen up close («Sobre mí»), the bust stays whole.
      uniforms.uPart.value += ((part ?? 1) - uniforms.uPart.value) * Math.min(1, dt * 4);
      uniforms.uScale.value =
        viewportHeight /
        (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      return !reduced || uniforms.uHot.value.some((hot, i) => Math.abs(hot - (over?.has(i) ? 1 : 0)) > 0.02);
    },
  };
}
