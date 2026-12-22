import * as THREE from "three";

/**
 * The Modulor made of light points, standing at the centre of the room: Le
 * Corbusier's measure of man (1.83 m tall, navel at 1.13 m, raised hand at
 * 2.26 m), modelled in the round in human-points.js, as a glowing cloud
 * with a soft halo.
 *
 * It turns slowly, the points shy away from the pointer like dust, and they
 * part around the camera when it walks (or rushes) through the figure.
 *
 * Future: replace the procedural body with the owner's own scan. Any point
 * cloud works: pass `{ points: Float32Array(xyz…), layers?: Float32Array }`
 * to `createFigure` (metres, feet at y = 0, facing +z).
 */
import { BONES, humanPoints, REACH } from "./human-points.js";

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
export const boneLength = (name) => rest[BONES.findIndex((b) => b.name === name)].length;

/**
 * Builds the figure at `position`. Returns { object, update(dt, state) }.
 * state: { assemble 0–1, luminous 0–1, opacity 0–1, ray: Ray|null, camera, reduced }.
 */
export function createFigure(position, source = humanPoints()) {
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
    uFlowPos: { value: new THREE.Vector3(0, -100, 0) },
    uFlow: { value: new THREE.Vector3() },
    uStir: { value: 0 },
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
      uniform float uTime, uAngle, uAssemble, uOpacity, uStir, uScale, uLuminous;
      uniform vec3 uFlowPos, uFlow, uCam;
      uniform float uPart;
      varying float vAlpha, vGlow, vLayer;
      void main() {
        vec4 r = vec4(position, 1.0);
        vec3 p = mix((uBones[int(aBone.x + 0.5)] * r).xyz, (uBones[int(aBone.y + 0.5)] * r).xyz, aBone.z);
        // Assemble from a drifting cloud of dust.
        // Independent hashes: a real cloud, not points strung along a curve.
        vec3 dir = normalize(fract(sin(vec3(aSeed * 127.1 + 3.1, aSeed * 311.7 + 7.3, aSeed * 74.7 + 1.9)) * 43758.5453) * 2.0 - 1.0 + 1e-4);
        vec3 dust = dir * (1.2 + aSeed * 2.4) + vec3(0.0, 1.0, 0.0);
        float k = clamp((uAssemble - aSeed * 0.55) / 0.45, 0.0, 1.0);
        k = k * k * (3.0 - 2.0 * k);
        p = mix(dust, p, k);
        float c = cos(uAngle), s = sin(uAngle);
        p.xz = mat2(c, -s, s, c) * p.xz;
        vec3 w = (modelMatrix * vec4(p, 1.0)).xyz;
        // A living surface: a breath of motion per point.
        w += 0.0035 * vec3(sin(uTime * 1.7 + aSeed * 40.0), sin(uTime * 1.3 + aSeed * 71.0), cos(uTime * 1.5 + aSeed * 13.0));
        // The pointer stirs the points like smoke: they are carried along
        // its motion, curl around it and drift, then settle back. Nothing
        // is pushed away radially, so no hole opens.
        vec3 rel = w - uFlowPos;
        float fall = exp(-dot(rel, rel) / (0.34 * 0.34));
        vec3 turb = vec3(
          sin(w.y * 7.0 + uTime * 1.3 + aSeed * 6.0),
          sin(w.z * 6.0 + uTime * 1.1 + aSeed * 4.0),
          sin(w.x * 7.0 + uTime * 1.7 + aSeed * 5.0));
        vec3 axis = normalize(uFlow + vec3(1e-4, 0.0, 0.0));
        vec3 swirl = cross(axis, rel);
        float f = fall * uStir;
        w += fall * uFlow * (0.16 + aSeed * 0.16)
          + f * (turb * 0.045 + swirl * 0.9);
        // Walking through: the points part around the camera.
        vec3 fc = w - uCam;
        float dc = length(fc);
        float g = pow(clamp(1.0 - dc / 0.95, 0.0, 1.0), 2.0) * uPart;
        w += fc / max(dc, 1e-4) * g * 0.55;
        vec4 mv = viewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mv;
        // Body sparks and a faint halo; in the dark the halo grows strong.
        float layer = aLayer < 0.5 ? 0.75 * (1.0 + 0.6 * uLuminous) : mix(0.045, 0.26, uLuminous);
        // Dust only exists while it gathers: nothing floats before.
        vAlpha = uOpacity * clamp(uAssemble * 3.0, 0.0, 1.0) * layer * mix(1.0, smoothstep(0.08, 0.4, dc), uPart) * (0.75 + 0.25 * sin(uTime * 2.0 + aSeed * 60.0));
        vGlow = f + g;
        vLayer = aLayer;
        float size = aLayer < 0.5 ? 0.0047 + aSeed * 0.0047 : (0.05 + aSeed * 0.07) * (1.0 + 0.55 * uLuminous);
        // Under a text, nothing.
        vec2 at = gl_Position.xy / gl_Position.w;
        vAlpha *= 1.0 - uClear.x * smoothstep(-0.12, 0.02, at.x);
        vAlpha *= 1.0 - uClear.y * smoothstep(0.12, -0.02, at.y);
        if (aLayer > 0.5) vAlpha *= 1.0 - 0.8 * uInk;
        gl_PointSize = clamp(size * uFine * uScale / -mv.z, 1.0, aLayer < 0.5 ? 8.0 : 96.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLight;
      uniform float uInk;
      varying float vAlpha, vGlow, vLayer;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        // Sparks: a bright core with a soft edge. Halo: a wide gaussian haze.
        float a = vLayer < 0.5
          ? smoothstep(1.0, 0.2, r) * (0.55 + 0.45 * smoothstep(0.5, 0.0, r))
          : exp(-r * r * 3.5) * (1.0 - r);
        a *= vAlpha * (1.0 + vGlow * 1.5);
        if (a < 0.004) discard;
        gl_FragColor = mix(vec4(uLight * a * a, 0.0), vec4(vec3(0.16, 0.18, 0.2) * a, a), uInk);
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
  // Pointer as a stirring stick: where it crosses the figure's axis.
  let time = 0,
    pointerAt = null;
  const last = new THREE.Vector3(),
    velocity = new THREE.Vector3(),
    axis = position.clone();
  let hasLast = false;
  return {
    object,
    shadow,
    pool,
    bounds,
    /** How strongly the pointer is stirring the points (0–1+), for sound. */
    get stir() {
      return uniforms.uStir.value;
    },
    setPointer(ray) {
      if (!ray) {
        pointerAt = null;
        hasLast = false;
        return;
      }
      // Point of the ray nearest the figure's vertical axis.
      const o = ray.origin,
        d = ray.direction;
      const dxz = d.x * d.x + d.z * d.z;
      const t =
        dxz > 1e-6 ? ((axis.x - o.x) * d.x + (axis.z - o.z) * d.z) / dxz : 0;
      pointerAt = o.clone().addScaledVector(d, Math.max(0, t));
    },
    get angle() {
      return uniforms.uAngle.value;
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
      },
    ) {
      time += dt;
      const flow = uniforms.uFlow.value;
      if (pointerAt && hasLast && dt > 0) {
        velocity
          .subVectors(pointerAt, last)
          .divideScalar(dt)
          .clampLength(0, 1.6);
      } else velocity.set(0, 0, 0);
      if (pointerAt) {
        uniforms.uFlowPos.value.lerp(pointerAt, 1 - Math.exp(-dt * 12));
        last.copy(pointerAt);
        hasLast = true;
      }
      // The smoke follows the stick, then lingers and slowly settles.
      flow.lerp(velocity, 1 - Math.exp(-dt * 2.6));
      uniforms.uStir.value = Math.max(
        uniforms.uStir.value * Math.exp(-dt * 1.3),
        Math.min(1, velocity.length() * 0.9),
      );
      uniforms.uTime.value = reduced ? 0 : time;
      if (facing !== null) {
        // The short way round, slowing down as it arrives.
        const turn = Math.PI * 2;
        const left = ((((facing - uniforms.uAngle.value) % turn) + turn * 1.5) % turn) - Math.PI;
        uniforms.uAngle.value += left * (reduced ? 1 : 1 - Math.exp(-dt * 3.4));
      } else if (!reduced) uniforms.uAngle.value += dt * 0.22; // a full turn in ~29 s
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
        Math.min(1, Math.max(0, assemble * 1.4 - 0.4)) *
        (1 - luminous * 0.8);
      uniforms.uCam.value.copy(camera.position);
      // Seen up close («Sobre mí»), the bust stays whole.
      uniforms.uPart.value += ((part ?? 1) - uniforms.uPart.value) * Math.min(1, dt * 4);
      uniforms.uScale.value =
        viewportHeight /
        (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      return !reduced || uniforms.uStir.value > 2e-3 || flow.length() > 1e-3;
    },
  };
}
