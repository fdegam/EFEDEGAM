import * as THREE from "three";

/**
 * The sheet inside a project's folder when it is a poster (`poster` in
 * projects.js): folded in strips like a drawing, with its own picture printed
 * on it. It leaves the folder, opens strip by strip until it is whole before
 * the eye, and closes the same way when the visitor comes back.
 *
 * Every strip follows from the one that is held: seen from the side, the sheet
 * is a line that turns at each crease, and the paper gives a little while it
 * moves.
 */
const ROWS = 9; // of each strip, so that it can bend
const STRIP = 0.15; // no strip is taller than the folder
const THICK = 0.0009; // between one strip and the next, folded

/** Seconds, from pressing the folder: what happens when. */
export const TIMES = { whole: 3, travel: [0.95, 1.8], down: [1.05, 1.95], up: [1.4, 2.1], lag: 0.12, white: [2.55, 2.95] };

const vertexShader = /* glsl */ `
  varying vec2 U;
  varying vec3 N;
  void main() {
    U = uv;
    N = normalize(mat3(modelViewMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;
const fragmentShader = /* glsl */ `
  varying vec2 U;
  varying vec3 N;
  uniform sampler2D map;
  uniform float printed, strips, creased, lit;
  void main() {
    // The print goes to the screen as it is: no conversion.
    vec3 ink = mix(vec3(1.), texture2D(map, U).rgb, printed);
    vec3 n = normalize(N);
    if (!gl_FrontFacing) {
      ink = mix(vec3(.955, .95, .935), ink, .07); // hardly seen through
      n = -n;
    }
    float light = mix(.62, 1.05, clamp(dot(n, normalize(vec3(-.25, .5, 1.))) , 0., 1.));
    // Head on, as in the owner's file.
    light = mix(light, 1., smoothstep(.97, 1., n.z) * lit);
    float row = U.y * strips, near = abs(row - floor(row + .5));
    float inside = step(.5, row) * step(row, strips - .5);
    light *= 1. - inside * creased * .16 * exp(-near * near * 900.);
    gl_FragColor = vec4(ink * light, 1.);
  }`;

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const between = (t, [a, b]) => clamp01((t - a) / (b - a));

export function foldedPoster({ src, width, height }, wide) {
  const tall = (wide * height) / width;
  const strips = Math.max(2, Math.ceil(tall / STRIP));
  const each = tall / strips;
  const held = Math.floor((strips - 1) / 2); // the strip the rest unfold from
  const lines = strips * (ROWS + 1);
  const position = new Float32Array(lines * 2 * 3),
    normal = new Float32Array(lines * 2 * 3),
    uv = new Float32Array(lines * 2 * 2),
    index = [];
  for (let s = 0; s < strips; s++)
    for (let r = 0; r <= ROWS; r++) {
      const line = s * (ROWS + 1) + r;
      uv.set([0, 1 - (s + r / ROWS) / strips, 1, 1 - (s + r / ROWS) / strips], line * 4);
      if (r < ROWS) index.push(line * 2, line * 2 + 2, line * 2 + 1, line * 2 + 1, line * 2 + 2, line * 2 + 3);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  blank.needsUpdate = true;
  const uniforms = { map: { value: blank }, printed: { value: 0 }, strips: { value: strips }, creased: { value: 1 }, lit: { value: 0 } };
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, side: THREE.DoubleSide, toneMapped: false }),
  );
  mesh.name = "Folder_Poster";
  mesh.frustumCulled = false;
  mesh.raycast = () => {}; // its folder is what is pressed
  mesh.matrixAutoUpdate = false;

  // Its picture comes on its own time: until then the paper is blank.
  let request = null,
    missing = false;
  const load = () =>
    (request ??= new THREE.TextureLoader().loadAsync(src).then(
      (map) => {
        map.colorSpace = THREE.NoColorSpace;
        map.anisotropy = 8;
        uniforms.map.value = map;
        uniforms.printed.value = 1;
      },
      () => (missing = true),
    ));

  /**
   * One side of the sheet, from the held strip outwards. `way` is −1 down,
   * 1 up; each strip folds the opposite way to the one before.
   */
  function side(way, open, far) {
    let y = (way * each) / 2,
      z = 0,
      angle = 0,
      fold = way < 0 ? 1 : -1; // the first below comes to the front; above, goes behind
    for (let k = 1; held - way * k >= 0 && held - way * k < strips; k++) {
      const p = open(k - 1);
      angle += fold * Math.PI * (1 - p);
      const s = held - way * k,
        give = -fold * 0.55 * Math.sin(Math.PI * p) * (1 - 0.4 * far),
        lift = (way < 0 ? 1 : -1) * THICK * k * (1 - p);
      for (let r = 0; r <= ROWS; r++) {
        // From the crease outwards.
        const t = r / ROWS,
          a = angle + give * Math.sin(Math.PI * t) * (1 - t * 0.5);
        if (r) {
          y += (way * Math.cos(a) * each) / ROWS;
          z += (Math.sin(a) * each) / ROWS;
        }
        const line = s * (ROWS + 1) + (way < 0 ? r : ROWS - r);
        put(line, y, z + lift, Math.cos(a), -way * Math.sin(a));
      }
      fold = -fold;
    }
  }
  function put(line, y, z, nz, ny) {
    position.set([-wide / 2, y, z, wide / 2, y, z], line * 6);
    normal.set([0, ny, nz, 0, ny, nz], line * 6);
  }
  /** `t`, in seconds, as in TIMES. */
  function shape(t) {
    for (let r = 0; r <= ROWS; r++) put(held * (ROWS + 1) + r, each / 2 - (r / ROWS) * each, 0, 1, 0);
    const at = ([a, b]) => (k) => ease(between(t, [a + k * TIMES.lag, b + k * TIMES.lag]));
    side(-1, at(TIMES.down), 0);
    side(1, at(TIMES.up), 1);
    const flat = ease(between(t, [TIMES.up[1] - 0.35, TIMES.up[1] + 0.3]));
    uniforms.creased.value = 1 - 0.55 * flat;
    uniforms.lit.value = flat;
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.normal.needsUpdate = true;
  }
  shape(0);

  return {
    mesh,
    load,
    shape,
    tall,
    each,
    wide,
    /** Still on its way: the folder waits for it before going back in. */
    get ready() {
      return missing || uniforms.printed.value === 1;
    },
    /** From the middle of the held strip to the middle of the whole sheet. */
    middle: (held - (strips - 1) / 2) * each,
  };
}
