import * as THREE from "three";
import { mergeGeometries } from "../../vendor/three/addons/utils/BufferGeometryUtils.js";
import { applyReveal } from "./reveal.js";

/**
 * The archive itself: its light, its 156 drawers and how they slide. Shared
 * by the room (app.js) and by the portfolio (scripts/portfolio/drawer.js),
 * so that it is the same drawer in both.
 */
const MODELS = new URL("../../assets/models/", import.meta.url);
/** Address of a file of assets/models, from any page. */
export const asset = (file) => new URL(file, MODELS).href;

/** The lighting is Cycles' own, baked in Blender: no real-time lamps. */
export async function loadLightmaps(config, renderer, wanted = Object.keys(config.lightmaps)) {
  const loader = new THREE.TextureLoader();
  const entries = await Promise.all(
    wanted.map(async (key) => {
      const info = config.lightmaps[key];
      const texture = await loader.loadAsync(asset(info.file));
      texture.flipY = false;
      texture.channel = 1;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(
        4,
        renderer.capabilities.getMaxAnisotropy(),
      );
      return [key, { texture, intensity: info.intensity }];
    }),
  );
  return Object.fromEntries(entries);
}
/**
 * Gloss and the carpet's velvet sheen come from a Cycles panorama of the
 * room. Its diffuse share is removed in the shader: diffuse light is
 * already in the lightmaps and must not be counted twice.
 */
const reflectionsOnly = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  "reflectedLight.indirectDiffuse += diffuse * cosineWeightedIrradiance;",
  "",
);
export function patchReflections(material, extra) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_physical_pars_fragment>",
      reflectionsOnly,
    );
    extra?.(shader);
    applyReveal(shader);
  };
  material.customProgramCacheKey = () =>
    extra ? "efedegam-drawers" : "efedegam-room";
}
export async function loadEnvironment(config, renderer) {
  const info = config.environment;
  if (!info) return null;
  const texture = await new THREE.TextureLoader().loadAsync(
    asset(info.file),
  );
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(texture).texture;
  pmrem.dispose();
  texture.dispose();
  return { texture: env, intensity: info.intensity };
}
/** The baked light on a material, calibrated (`cache`: one copy of each). */
export function withLightmap(config, material, lightmap, cache) {
  const key = material.uuid;
  if (!cache.has(key)) {
    const m = material.clone();
    m.lightMap = lightmap.texture;
    m.lightMapIntensity = lightmap.intensity;
    // Calibration against the Cycles reference render (see room.json).
    const tune = config.materialTuning?.[material.name];
    if (tune) {
      if (m.sheenColor) m.sheenColor.multiplyScalar(tune.sheenColorScale ?? 1);
      if (m.specularIntensity !== undefined)
        m.specularIntensity *= tune.specularIntensityScale ?? 1;
      m.lightMapIntensity *= tune.lightMapScale ?? 1;
      // Faces the lightmap cannot resolve (8 mm shadow gaps) get a floor.
      if (tune.emissive) m.emissive.setRGB(...tune.emissive);
      if (tune.tint) m.color.setRGB(...tune.tint);
    }
    patchReflections(m);
    cache.set(key, m);
  }
  return cache.get(key);
}

/**
 * The 156 drawers of the model, in order, each with what its movement needs.
 * `named`: the special ones (scripts/drawers.js).
 */
export function findDrawers(room, config, named) {
  const specials = new Map(named.map((s) => [`CAJON_${s.id}`, s]));
  const drawers = [];
  room.traverse((object) => {
    if (object.name.startsWith("CAJON_")) drawers.push({ node: object, id: object.name.slice(6) });
  });
  drawers.sort((a, b) => a.id.localeCompare(b.id));
  if (drawers.length !== config.grid.columns * config.grid.rows) throw new Error("Unexpected drawer count");
  drawers.forEach((d, index) => {
    const [c, f] = d.id.split("_").map((part) => Number(part.slice(1)));
    Object.assign(d, {
      index,
      closedX: d.node.position.x,
      closedZ: d.node.position.z,
      offset: 0,
      target: 0,
      lead: 0,
      v: 0,
      acc: 0,
      active: false,
      motion: null,
      special: specials.get(d.node.name) ?? null,
      ripple: Math.hypot(c - 7, (f - 6.5) * 1.6) / 9,
      jolt: 0.006 + 0.014 * Math.abs(Math.sin(index * 12.9898) * 0.5 + 0.5),
    });
  });
  return drawers;
}
/** The view into an open drawer: from above, to see and press its folders. */
export function viewInto(d, travel, phone) {
  const at = d.node.getWorldPosition(new THREE.Vector3());
  at.z += travel * 0.5 - d.offset;
  const position = at.clone().add(new THREE.Vector3(0, phone ? 0.78 : 0.56, phone ? 0.74 : 0.6));
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(position, at, new THREE.Vector3(0, 1, 0)),
  );
  return { position, quaternion };
}
/**
 * All the drawers as one mesh per material. Each vertex knows its drawer; a
 * small float texture holds how far every drawer is out (first row) and how
 * far aside (second row).
 */
export function batchDrawers({ room, drawers, config, lightmap }) {
  const merged = [];
  const byMaterial = new Map();
  room.updateMatrixWorld(true);
  const inverseRoom = room.matrixWorld.clone().invert();
  drawers.forEach((d) => {
    d.node.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const g = mesh.geometry.clone();
      g.applyMatrix4(inverseRoom.clone().multiply(mesh.matrixWorld));
      g.setAttribute(
        "drawerId",
        new THREE.Float32BufferAttribute(
          new Float32Array(g.attributes.position.count).fill(d.index),
          1,
        ),
      );
      for (const name of Object.keys(g.attributes))
        if (!["position", "normal", "uv", "uv1", "drawerId"].includes(name))
          g.deleteAttribute(name);
      const key = mesh.material.uuid;
      if (!byMaterial.has(key))
        byMaterial.set(key, { material: mesh.material, geometries: [] });
      byMaterial.get(key).geometries.push(g);
      mesh.visible = false;
    });
  });
  // Two rows: how far out each drawer is, and how far aside (its tremble).
  const offsetData = new Float32Array(drawers.length * 2);
  const offsetTexture = new THREE.DataTexture(
    offsetData,
    drawers.length,
    2,
    THREE.RedFormat,
    THREE.FloatType,
  );
  offsetTexture.needsUpdate = true;
  for (const { material, geometries } of byMaterial.values()) {
    const geometry = mergeGeometries(geometries);
    geometries.forEach((g) => g.dispose());
    const m = material.clone();
    m.lightMap = lightmap.texture;
    m.lightMapIntensity =
      lightmap.intensity *
      (config.materialTuning?.[material.name]?.lightMapScale ?? 1);
    patchReflections(m, (shader) => {
      shader.uniforms.drawerOffsets = { value: offsetTexture };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute float drawerId;\nuniform highp sampler2D drawerOffsets;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\ntransformed.z += texelFetch(drawerOffsets, ivec2(int(drawerId + 0.5), 0), 0).r;\ntransformed.x += texelFetch(drawerOffsets, ivec2(int(drawerId + 0.5), 1), 0).r;",
        );
    });
    const mesh = new THREE.Mesh(geometry, m);
    mesh.name = "Archive_Drawers";
    // Bounds include the pulled-out position, so culling never clips a drawer.
    geometry.computeBoundingBox();
    geometry.boundingBox.max.z += config.drawerTravel;
    geometry.computeBoundingSphere();
    geometry.boundingSphere.radius += config.drawerTravel;
    room.add(mesh);
    merged.push(mesh);
  }
  return { offsetData, offsetTexture, merged };
}

/*
 * Drawers run on ball-bearing slides: a hand pulls them along a smooth
 * path (`lead`, zero speed and acceleration at both ends) and the drawer,
 * with its mass, follows it through a damped spring. It starts gently,
 * glides, and settles at its stop with a few millimetres of give.
 */
// Opening settles with a few millimetres of give; closing is critically
// damped, like a soft-close slide, so it never knocks on the frame.
export const SLIDE = {
  open: 0.62,
  close: 0.6,
  omega: 17,
  zetaOpen: 0.72,
  zetaClose: 1,
};
export const smootherstep = (t) => t * t * t * (t * (6 * t - 15) + 10);
/** Advances one drawer, on its rails; `place(x)` puts it there. True while it still moves. */
export function slideDrawer(d, time, dt, travel, place) {
  if (d.motion) {
    const t = Math.min(1, (time - d.motion.start) / d.motion.duration);
    d.lead = THREE.MathUtils.lerp(d.motion.from, d.motion.to, smootherstep(t));
    if (t === 1) d.motion = null;
  }
  const { omega } = SLIDE;
  const zeta = d.target > 0.001 ? SLIDE.zetaOpen : SLIDE.zetaClose;
  const max = travel + 0.004;
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / steps;
  let x = d.offset,
    v = d.v,
    a = 0;
  for (let i = 0; i < steps; i++) {
    a = omega * omega * (d.lead - x) - 2 * zeta * omega * v;
    v += a * h;
    x += v * h;
    // The frame and the slide stops: soft bumpers, not walls.
    if (x < 0) {
      if (v < -0.05) d.knock = Math.max(d.knock ?? 0, -v);
      [x, v] = [0, v < 0 ? -v * 0.2 : v];
    }
    if (x > max) [x, v] = [max, v > 0 ? -v * 0.2 : v];
  }
  d.v = v;
  d.acc = a;
  if (!d.motion && Math.abs(x - d.lead) < 2e-4 && Math.abs(v) < 2e-3) {
    x = d.lead;
    d.v = d.acc = 0;
    d.active = false;
  }
  // Closing: the front meets the frame (bumper above, or settling at 0).
  if (d.target === 0 && x === 0 && d.offset > 0 && !d.knock) d.knock = Math.abs(v) + 0.1;
  if (x !== d.offset) place(x);
  return d.active;
}
