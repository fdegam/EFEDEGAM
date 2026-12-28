import * as THREE from "three";
import { applyReveal } from "./reveal.js";
import { TIMES, foldedPoster } from "./poster.js";

/**
 * Kraft hanging folders for drawer 023, after the owner's reference photo
 * (Drive › Referencias: manila folders, staggered tabs and white labels). One
 * for each project of the portfolio and none to fill the drawer (the owner's
 * decision), so that whatever is pressed is a project. Each carries its title
 * and a small mark of its colour. Pressed, it comes out, up to the eye, opens,
 * and its white sheet becomes the page. If the project has a poster
 * (poster.js), that is the sheet: it unfolds whole first, and folds on the way back.
 *
 * Drawn as instances while each folder still leans, sways and lifts on its own.
 *
 * Interior of a drawer, in its local space (from the Blender model):
 * x ±0.245, y −0.093 (floor) to ~0.10 (rim), z −0.029 (front) to −0.474.
 */
// Leaning back moves each top ~5 cm towards the back: start further forward.
const INNER = { floor: -0.092, front: -0.04, back: -0.405 };
const APART = 0.1; // between one and the next, while there is room
const TAKE = 1.55; // seconds from the drawer to the page
const W = 0.405; // leaf width
const H = 0.168; // back leaf height: tabs reach the rim, as in the photo
const TAB = { width: 0.18, height: 0.036 };
const TAB_X = [-0.098, 0.098, 0]; // staggered tabs
const LABEL = { w: 512, h: 96, cols: 2 };
const LIFT = 0.028; // a hovered project folder rises 2.8 cm

const rand = (() => {
  let s = 230923; // deterministic: the drawer looks the same on every visit
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
})();

function kraftTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#c29f6d";
  g.fillRect(0, 0, 512, 256);
  const img = g.getImageData(0, 0, 512, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 18;
    img.data[i] += n;
    img.data[i + 1] += n * 0.9;
    img.data[i + 2] += n * 0.7;
  }
  g.putImageData(img, 0, 0);
  g.globalAlpha = 0.06; // long paper fibres
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = rand() < 0.5 ? "#7a5a33" : "#f1dcb5";
    g.lineWidth = 0.6 + rand();
    const x = rand() * 512,
      y = rand() * 256;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rand() - 0.5) * 40, y + (rand() - 0.5) * 6);
    g.stroke();
  }
  // Light lost deep in the drawer: darker towards the bottom of each folder.
  g.globalAlpha = 1;
  const shade = g.createLinearGradient(0, 0, 0, 256);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(0.55, "rgba(30,18,6,0.18)");
  shade.addColorStop(1, "rgba(30,18,6,0.62)");
  g.fillStyle = shade;
  g.fillRect(0, 0, 512, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** All labels in one canvas; each folder reads its own cell. */
function labelAtlas(labels) {
  const rows = Math.ceil(labels.length / LABEL.cols);
  const c = document.createElement("canvas");
  c.width = LABEL.w * LABEL.cols;
  c.height = LABEL.h * rows;
  const g = c.getContext("2d");
  labels.forEach(({ text, color }, i) => {
    const ox = (i % LABEL.cols) * LABEL.w,
      oy = Math.floor(i / LABEL.cols) * LABEL.h;
    g.fillStyle = "#f3f0e6";
    g.fillRect(ox, oy, LABEL.w, LABEL.h);
    g.strokeStyle = "rgba(60,50,30,0.25)";
    g.lineWidth = 3;
    g.strokeRect(ox + 1.5, oy + 1.5, LABEL.w - 3, LABEL.h - 3);
    let x = 16;
    if (color) {
      g.fillStyle = color;
      g.fillRect(ox + 20, oy + 24, 18, 48);
      x = 56;
    }
    g.fillStyle = "#2a2a24";
    g.font = `500 ${text.length > 18 ? 34 : 42}px "DM Mono", monospace`;
    g.textBaseline = "middle";
    g.fillText(text.toUpperCase(), ox + x, oy + 51, LABEL.w - x - 14);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { texture: t, rows };
}

/** Back leaf outline with its tab (x centred, y from 0). */
function leafWithTab(tabCentre) {
  const s = new THREE.Shape();
  const hw = W / 2,
    a = tabCentre - TAB.width / 2,
    b = tabCentre + TAB.width / 2;
  s.moveTo(-hw, 0);
  s.lineTo(hw, 0);
  s.lineTo(hw, H);
  s.lineTo(b + 0.006, H);
  s.lineTo(b, H + TAB.height);
  s.lineTo(a, H + TAB.height);
  s.lineTo(a - 0.006, H);
  s.lineTo(-hw, H);
  s.closePath();
  const geo = new THREE.ShapeGeometry(s);
  const uv = geo.attributes.uv; // the kraft texture maps once per folder
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (uv.getX(i) + hw) / W, uv.getY(i) / (H + TAB.height));
  return geo;
}

export function buildFolders(projects) {
  const count = projects.length;
  const kraft = kraftTexture();
  // Paper follows the room's light: it darkens when the lights go out.
  const paper = (color, map = null) => {
    const m = new THREE.MeshStandardMaterial({
      color,
      map,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    m.onBeforeCompile = (shader) => applyReveal(shader);
    m.customProgramCacheKey = () => "efedegam-folder-paper";
    return m;
  };

  // Folder layout: deterministic, packed front to back.
  const step = Math.min(APART, (INNER.front - INNER.back) / Math.max(1, count - 1)),
    start = Math.min(INNER.front, (INNER.front + INNER.back) / 2 + 0.06 + (step * (count - 1)) / 2);
  const folders = projects.map((_, i) => ({
    tab: i % 3,
    x: (rand() - 0.5) * 0.012,
    y: INNER.floor + (rand() - 0.5) * 0.004,
    z: start - i * step,
    tilt: -0.28 - rand() * 0.05, // leaning back ~17°, as in the photo
    yaw: (rand() - 0.5) * 0.03,
    roll: (rand() - 0.5) * 0.016,
    sheet: -0.002 + rand() * 0.008,
    swayGain: 0.75 + 0.5 * rand(),
    lift: 0,
    liftV: 0,
  }));
  const { texture: atlas, rows } = labelAtlas(projects.map(({ title, color }) => ({ text: title, color })));

  const group = new THREE.Group();
  group.name = "Drawer_023_Folders";
  const parts = [];
  let leaf = -1,
    page = -1; // which part is the front leaf, and which the white sheet
  const posters = projects.map(({ slug, poster }) => {
    if (!poster) return null;
    const src = new URL(`../../assets/projects/${slug}/${poster.file}.webp`, import.meta.url).href;
    const made = foldedPoster({ ...poster, src }, W - 0.03);
    group.add(made.mesh);
    return made;
  });
  const add = (geometry, material, members, local) => {
    const mesh = new THREE.InstancedMesh(geometry, material, members.length);
    mesh.frustumCulled = false; // a handful of folders inside one drawer
    mesh.userData.folderOf = members; // instance → folder index (picking)
    group.add(mesh);
    parts.push({ mesh, members, local });
    return mesh;
  };
  const all = folders.map((_, i) => i);
  const kraftBack = paper("#ffffff", kraft);
  TAB_X.slice(0, count).forEach((tx, k) =>
    add(
      leafWithTab(tx),
      kraftBack,
      all.filter((i) => folders[i].tab === k),
      () => new THREE.Matrix4(),
    ),
  );
  const front = new THREE.PlaneGeometry(W, H - 0.022);
  front.translate(0, (H - 0.022) / 2, 0);
  front.applyMatrix4(
    new THREE.Matrix4()
      .makeTranslation(0, 0, 0.0045)
      .multiply(new THREE.Matrix4().makeRotationX(0.06)), // a slight V
  );
  leaf = parts.length;
  add(
    front,
    paper(new THREE.Color(1.04, 1.02, 1), kraft),
    all,
    () => new THREE.Matrix4(),
  );
  const sheet = new THREE.PlaneGeometry(W - 0.03, H);
  sheet.translate(0, H / 2, 0);
  page = parts.length;
  add(
    sheet,
    paper("#ecebe4"),
    all,
    (f) => new THREE.Matrix4().makeTranslation(0, f.sheet, 0.002),
  );
  // Labels: one plane per tab, each instance reading its own atlas cell.
  const labelGeo = new THREE.PlaneGeometry(TAB.width - 0.008, 0.032);
  const cells = new Float32Array(count * 2);
  folders.forEach((_, i) => {
    cells[i * 2] = (i % LABEL.cols) / LABEL.cols;
    cells[i * 2 + 1] = 1 - (Math.floor(i / LABEL.cols) + 1) / rows;
  });
  labelGeo.setAttribute(
    "labelCell",
    new THREE.InstancedBufferAttribute(cells, 2),
  );
  const labelMat = new THREE.MeshStandardMaterial({
    map: atlas,
    roughness: 0.8,
  });
  labelMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec2 labelCell;",
      )
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>\nvMapUv = vMapUv * vec2(${(1 / LABEL.cols).toFixed(6)}, ${(1 / rows).toFixed(6)}) + labelCell;`,
      );
    applyReveal(shader);
  };
  labelMat.customProgramCacheKey = () => "efedegam-folder-labels";
  add(labelGeo, labelMat, all, (f) =>
    new THREE.Matrix4().makeTranslation(
      TAB_X[f.tab],
      H + TAB.height * 0.6, // the white slip stands proud of the tab
      0.0006,
    ),
  );

  const m = new THREE.Matrix4(),
    part = new THREE.Matrix4(),
    white = new THREE.Color(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler(),
    p = new THREE.Vector3(),
    one = new THREE.Vector3(1, 1, 1);
  const locals = parts.map(({ members, local }) =>
    members.map((i) => local(folders[i])),
  );
  let sway = 0,
    swayV = 0,
    hovered = -1,
    taken = null; // { i, camera, t: 0 in the drawer … 1 the page, way }
  const none = new THREE.Matrix4().makeScale(0, 0, 0);
  /** How long a folder takes, and how far its own way out has got (0–1). */
  const length = () => (posters[taken?.i] ? TIMES.whole : TAKE);
  const lifted = () => (taken ? Math.min(1, (taken.t * length()) / TAKE) : 0);
  const share = (t, a, b) => ((t = Math.min(1, Math.max(0, (t - a) / (b - a)))), t * t * (3 - 2 * t));
  const at = new THREE.Vector3(),
    turn = new THREE.Quaternion(),
    size = new THREE.Vector3(),
    goal = new THREE.Vector3(),
    eye = new THREE.Vector3(),
    inverse = new THREE.Matrix4();
  /** The poster of a folder: in it, or open before the eye. */
  function hang(i, frame) {
    const poster = posters[i],
      seconds = i === taken?.i ? taken.t * TIMES.whole : 0;
    m.multiplyMatrices(frame, part.makeTranslation(0, H + folders[i].sheet - poster.each / 2, 0.002));
    if (seconds) {
      const { camera } = taken,
        go = share(seconds, ...TIMES.travel);
      m.premultiply(group.matrixWorld).decompose(at, turn, size);
      const high = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 2;
      const far = Math.max(poster.tall / (high * 0.88), poster.wide / (high * camera.aspect * 0.88));
      // As large as it looks from there, but nearer than its folder and the drawer's front.
      const near = Math.min(1, Math.min(0.42, taken.far - 0.07) / far);
      camera.getWorldDirection(eye).multiplyScalar(near * far * (1 - 0.05 * share(seconds, TIMES.up[1], TIMES.whole))).add(camera.position);
      goal.set(0, -poster.middle * near, 0).applyQuaternion(camera.quaternion).add(eye);
      at.lerp(goal, go);
      turn.slerp(camera.quaternion, go);
      size.multiplyScalar(1 + (near - 1) * go);
      m.compose(at, turn, size).premultiply(inverse.copy(group.matrixWorld).invert());
    }
    poster.mesh.matrix.copy(m);
    poster.shape(seconds);
  }
  /** The folder on its way: up out of the drawer, to the eye, and open. */
  function carry(home) {
    const { camera } = taken,
      t = lifted();
    group.updateWorldMatrix(true, false);
    m.multiplyMatrices(group.matrixWorld, home).decompose(at, turn, size);
    const high = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 2;
    // Whole on the screen; on a phone, near enough to stay clear of the rest.
    const far = Math.min(0.74, Math.max(H / (high * 0.6), W / (high * camera.aspect * 0.86)));
    camera.getWorldDirection(eye).multiplyScalar(far).add(camera.position);
    goal.set(0, -H / 2, 0).applyQuaternion(camera.quaternion).add(eye);
    at.y += 0.2 * share(t, 0, 0.4);
    // Those at the back clear the drawer above on their way up.
    at.z += Math.max(0, -0.2 - folders[taken.i].z) * share(t, 0, 0.2);
    at.lerp(goal, share(t, 0.15, 0.66));
    turn.slerp(camera.quaternion, share(t, 0.16, 0.62));
    taken.far = far;
    return inverse.copy(group.matrixWorld).invert().multiply(m.compose(at, turn, size)).clone();
  }
  function place() {
    const frame = folders.map((f) => {
      e.set(f.tilt + sway * f.swayGain, f.yaw, f.roll);
      p.set(f.x, f.y + f.lift, f.z);
      return new THREE.Matrix4().compose(p, q.setFromEuler(e), one);
    });
    if (taken) frame[taken.i] = carry(frame[taken.i]);
    posters.forEach((poster, i) => poster && hang(i, frame[i]));
    // Its poster open, the folder is let go: it drops out of sight.
    const seconds = taken && posters[taken.i] ? taken.t * TIMES.whole : 0;
    if (seconds) {
      at.set(0, -0.62 * share(seconds, 1.15, 2.05), 0).applyQuaternion(taken.camera.quaternion);
      at.applyQuaternion(group.getWorldQuaternion(turn).invert());
      frame[taken.i].premultiply(part.makeTranslation(at.x, at.y, at.z));
    }
    const t = lifted();
    parts.forEach(({ mesh, members }, k) => {
      members.forEach((i, j) => {
        // Out of the drawer's shade, its sheet is white.
        if (k === page) mesh.setColorAt(j, white.setScalar(i === taken?.i ? 1 + 0.75 * share(t, 0.3, 0.75) : 1));
        m.multiplyMatrices(frame[i], locals[k][j]);
        if (i === taken?.i) {
          // The front leaf falls open on its lower edge; the sheet comes on
          // until there is nothing else to see.
          if (k === leaf) m.multiply(part.makeRotationX(2.5 * share(t, 0.56, 0.86)));
          if (k === page) m.multiply(part.makeTranslation(0, 0, (taken.far - 0.075) * share(t, 0.72, 1)));
        }
        mesh.setMatrixAt(j, k === page && posters[i] ? none : m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  }
  place();

  return {
    group,
    /** Index of the project under a raycast hit. */
    projectAt(hit) {
      const members = hit.object.userData.folderOf;
      if (!members || hit.instanceId === undefined) return null;
      return members[hit.instanceId];
    },
    setHovered(index) {
      hovered = index ?? -1;
    },
    /** Takes a project's folder out: `out` goes from 0 to 1. */
    take(index, camera) {
      if (folders[index]) taken = { i: index, camera, t: 0, way: 1, far: 1 };
    },
    /** Puts it back; `index`, if the visitor returns to a drawer just drawn. */
    putBack(index = null, camera = null, from = 1) {
      if (folders[index]) taken = { i: index, camera, t: from, way: -1, far: 1 };
      else if (taken) Object.assign(taken, { t: from, way: -1 });
    },
    /** How far out the taken folder is, or null: all of them are in. */
    get out() {
      return taken ? taken.t : null;
    },
    /** How far on its own way out it is: the view follows it. */
    get lifted() {
      return lifted();
    },
    /** How much of the page's white covers the screen (0–1). */
    get white() {
      if (!taken) return 0;
      const [a, b] = posters[taken.i] ? TIMES.white.map((s) => s / TIMES.whole) : [0.84, 0.98];
      return Math.min(1, Math.max(0, (taken.t - a) / (b - a)));
    },
    /** From where a folder goes back, seen from the drawer: open, before the white. */
    openAt: (index) => (posters[index] ? TIMES.white[0] / TIMES.whole : 0.62),
    /** Where a project's tab is on the screen, in pixels. */
    screenOf(index, camera) {
      const f = folders[index];
      at.set(TAB_X[f.tab], H + TAB.height / 2, 0).applyEuler(e.set(f.tilt, f.yaw, f.roll)).add(p.set(f.x, f.y, f.z));
      group.localToWorld(at).project(camera);
      return [((at.x + 1) / 2) * innerWidth, ((1 - at.y) / 2) * innerHeight];
    },
    /** Returns true while anything is still moving. */
    update(dt, drawerAcceleration) {
      for (const poster of posters) poster?.load();
      // Coming back, the poster closes with its picture on: a moment for it.
      const late = taken?.way < 0 && posters[taken.i]?.ready === false && (taken.wait = (taken.wait ?? 0) + dt) < 2.5;
      if (taken && !late) {
        taken.t = Math.min(1, Math.max(0, taken.t + (taken.way * dt) / length()));
        if (taken.t === 0 && taken.way < 0) taken = null;
      }
      const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
      const h = dt / steps;
      for (let s = 0; s < steps; s++) {
        // Inertia: a pendulum (ω≈14 rad/s, ζ≈0.5) on each folder's bottom
        // edge, driven by the drawer's acceleration.
        const a = -196 * sway - 14 * swayV - drawerAcceleration * 1.2;
        swayV += a * h;
        sway += swayV * h;
        for (const [i, f] of folders.entries()) {
          const goal = i === hovered ? LIFT : 0;
          f.liftV += (420 * (goal - f.lift) - 34 * f.liftV) * h;
          f.lift += f.liftV * h;
        }
      }
      sway = THREE.MathUtils.clamp(sway, -0.09, 0.09);
      const swaying = Math.abs(sway) > 3e-4 || Math.abs(swayV) > 4e-3;
      if (!swaying) sway = swayV = 0;
      let moving = swaying || (taken !== null && !(taken.t === 1 && taken.way > 0));
      for (const [i, f] of folders.entries()) {
        const goal = i === hovered ? LIFT : 0;
        if (Math.abs(f.lift - goal) > 2e-4 || Math.abs(f.liftV) > 2e-3)
          moving = true;
        else [f.lift, f.liftV] = [goal, 0];
      }
      place();
      return moving;
    },
  };
}
