import * as THREE from "three";
import { GLTFLoader } from "../../vendor/three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "../../vendor/three/addons/utils/BufferGeometryUtils.js";
import { MeshoptDecoder } from "../../vendor/three/addons/libs/meshopt_decoder.module.js";
import { RoomNavigation } from "./navigation.js";
import { projects } from "../projects.js";
import { specialDrawers } from "../drawers.js";
import { about } from "../about.js";
import { buildFolders } from "./folders.js";
import {
  BUILD,
  BUILD_ZONES,
  applyReveal,
  flickerPanels,
  createReveal,
  patchCeiling,
  revealState,
  switchLights,
  updateLights,
  lightsState,
  sharedUniforms,
} from "./reveal.js";
import { BURN_STEPS, createIvy, PLANTIMANIA_URL } from "./ivy.js";
import { prerender, warm } from "./departure.js";
import { arrival, ground, QUAKE } from "./quake.js";
import { createFigure, FRONT } from "./figure.js";
import { createSmoke } from "./smoke.js";
import { addDrawerLabels } from "./labels.js";
import { createCeilingGlow } from "./glow.js";
import { createSound } from "./sound.js";
import { createOrb } from "./orb.js";
import { createCameraWall } from "./cameras.js";
import { createBust } from "./bust.js";
import { boneOnRay } from "./human-points.js";

const $ = (selector) => document.querySelector(selector);

/*
 * Loading starts as soon as the module runs: the room's configuration is
 * requested at once (index.html preloads it and the heavy files), and the
 * person of light is computed in a worker while the room downloads.
 */
const configRequest = fetch("assets/models/room.json");
const sound = createSound();
const figurePoints = new Promise((resolve) => {
  try {
    const worker = new Worker(new URL("./points-worker.js", import.meta.url), {
      type: "module",
    });
    const done = (data) => {
      worker.terminate();
      resolve(data);
    };
    worker.onmessage = ({ data }) => done(data);
    worker.onerror = () => done(null); // computed on the main thread instead
  } catch {
    resolve(null);
  }
});
const viewport = $("#sceneViewport"),
  canvas = $("#roomCanvas"),
  status = $("#sceneStatus");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let renderer, scene, camera, room, navigation, config;
let frame = 0,
  lastTime = 0,
  journey = null,
  intro = null,
  returnPose = null;
let selected = null, // drawer the camera is focused on
  ready = false,
  failed = false;
const projectDialog = $("#projectDialog");
const raycaster = new THREE.Raycaster(),
  pointer = new THREE.Vector2(),
  projected = new THREE.Vector3();
const hotspot = $("#projectHotspot");
let folders = null; // kraft folders of drawer 023 (scripts/space/folders.js)
const smoke = createSmoke(); // the cursor stirs the clouds of points
let hoveredBone = null; // the part of the figure under the cursor
let figure = null; // a person made of light points, at the centre (scripts/space/figure.js)
let aboutOpen = false; // seen up close: a part of the Modulor, with a painting
let part = null; // what is on stage: { zone, work, painting, sphere, amount, reveal… }
let stage = null; // the blurred, whitened room behind it (scripts/space/stage.js)
let cameraWall = null;
let bustObject = null; // the iridescent bust that rises out of drawer C11_F05 (scripts/space/bust.js)
const BUST_DRAWER = "C11_F05"; // «El vacío» // security cameras on the entrance wall (scripts/space/cameras.js)
let ivy = null; // PLANTIMANÍA (scripts/space/ivy.js)
let pages = null; // ACERVO (scripts/space/pages.js), asked for when it is near
let gone = false; // leaving for another page
let ivyLeft = false; // tests: reached the green, stayed here (?sinsalida)
let labelCount = 0; // stickers and name cards on the named drawers
let wallTitle = null; // EFEDEGAM written across the archive, behind the figure
let reveal = null; // the archive building itself (scripts/space/reveal.js)
const FIGURE_AT = new THREE.Vector3(0, 0, 3.35); // centre of the room

/* ------------------------------------------------------------------ */
/* Drawers: 156 independent drawers drawn as one mesh per material.     */
/* Each vertex knows its drawer; a small float texture holds how far    */
/* every drawer is pulled out, so any drawer can move without breaking  */
/* the batch.                                                           */
/* ------------------------------------------------------------------ */
const drawers = []; // { id, node, index, closedX, closedZ, offset, target, motion, special }
const drawerById = new Map();
let offsetData,
  offsetTexture,
  mergedDrawers = [];
let projectDrawer = null;
const tags = [];

function drawerLabel(d) {
  const [c, f] = d.id.split("_");
  return `${c.replace("C", "Columna ")}, ${f.replace("F", "fila ")}`;
}
function setOffset(d, value) {
  d.offset = value;
  d.node.position.z = d.closedZ + value;
  offsetData[d.index] = value;
  offsetTexture.needsUpdate = true;
}
/*
 * A drawer that can be opened says so by itself: it trembles, as if
 * something pushed from inside, once the camera is in front of it and every
 * few seconds until it is pressed.
 */
const TREMBLE = { length: 620, every: 3800 };
let trembleTimer = 0,
  trembling = null; // { d, start }
function tremble(d, after = 250) {
  clearTimeout(trembleTimer);
  if (!d || reduced.matches) return;
  trembleTimer = setTimeout(() => {
    if (selected !== d || isOpen(d) || d.active || projectDialog.open) return;
    if (!journey) {
      trembling = { d, start: performance.now() };
      sound.rattle();
      invalidate();
    }
    tremble(d, journey ? 200 : TREMBLE.every);
  }, after);
}
/** One step of the tremble; true while it lasts. */
function stepTremble(time) {
  if (!trembling) return false;
  const { d, start } = trembling;
  const t = Math.max(0, time - start) / TREMBLE.length;
  const still = t >= 1 || d.active;
  // Two pushes, the second weaker.
  const push = still ? 0 : t < 0.5 ? Math.sin(t * 2 * Math.PI) : 0.6 * Math.sin((t - 0.5) * 2 * Math.PI);
  const beat = time - start;
  const x = 0.0042 * push * Math.sin(beat * 0.095),
    z = 0.013 * push * (0.75 + 0.25 * Math.sin(beat * 0.12));
  d.node.position.x = d.closedX + x;
  d.node.position.z = d.closedZ + d.offset + z;
  offsetData[d.index] = d.offset + z;
  offsetData[d.index + drawers.length] = x;
  offsetTexture.needsUpdate = true;
  if (still) trembling = null;
  return !still;
}
/*
 * ACERVO, after the first pages: something big and heavy is coming. The whole
 * archive shakes, harder and harder, its drawers sliding open and slamming
 * shut; then it bursts (stormPages).
 */
const RUMBLE = QUAKE.length; // ms
let rumbling = null; // { start }
const soil = {}; // reused: the ground under one drawer, or under the visitor
/** One step of the earthquake; true while it lasts. */
function stepRumble(time) {
  if (!rumbling) return false;
  const t = Math.max(0, time - rumbling.start);
  const over = !ground(t, 0, soil);
  drawers.forEach((d, i) => {
    let x = 0,
      z = 0;
    if (!over) {
      // The wall goes as one with the ground, a little later on the far side;
      // the drawers, loose on their runners, are left behind and rattle.
      const { side, lift, tremor } = ground(t, d.closedX, soil);
      const loose = 0.6 + 0.8 * ((i * 0.618) % 1);
      x = 0.03 * side + 0.0045 * tremor * Math.sin(t * 0.083 + i * 2.1);
      z = 0.07 * loose * Math.max(0, lift) + 0.03 * tremor * Math.max(0, Math.sin(t * (0.07 + 0.02 * loose) + i * 2.4));
    }
    d.node.position.x = d.closedX + x;
    d.node.position.z = d.closedZ + d.offset + z;
    offsetData[d.index] = d.offset + z;
    offsetData[d.index + drawers.length] = x;
  });
  offsetTexture.needsUpdate = true;
  if (over) rumbling = null;
  return Boolean(rumbling);
}
/** The visitor stands on that ground too: moves the view, and returns what puts it back. */
function swayCamera(time) {
  if (!rumbling || !ground(Math.max(0, time - rumbling.start), camera.position.x, soil)) return null;
  const { side, lift, tremor } = soil;
  const was = pose();
  camera.position.x += 0.035 * side;
  camera.position.y += 0.02 * lift + 0.0025 * tremor * Math.sin(time * 0.09);
  camera.rotateZ(0.009 * side);
  camera.rotateX(0.005 * lift + 0.0008 * tremor * Math.sin(time * 0.11));
  return () => {
    camera.position.copy(was.position);
    camera.quaternion.copy(was.quaternion);
  };
}
/*
 * Drawers run on ball-bearing slides: a hand pulls them along a smooth
 * path (`lead`, zero speed and acceleration at both ends) and the drawer,
 * with its mass, follows it through a damped spring. It starts gently,
 * glides, and settles at its stop with a few millimetres of give.
 */
// Opening settles with a few millimetres of give; closing is critically
// damped, like a soft-close slide, so it never knocks on the frame.
const SLIDE = {
  open: 0.62,
  close: 0.6,
  omega: 17,
  zetaOpen: 0.72,
  zetaClose: 1,
};
const smootherstep = (t) => t * t * t * (t * (6 * t - 15) + 10);
function animateDrawer(d, target, haste = 1) {
  d.target = target;
  if (reduced.matches) {
    setOffset(d, target);
    Object.assign(d, {
      lead: target,
      v: 0,
      acc: 0,
      motion: null,
      active: false,
    });
  } else {
    const share = Math.min(1, Math.abs(target - d.lead) / config.drawerTravel);
    const base = target > d.lead ? SLIDE.open : SLIDE.close;
    d.motion = {
      from: d.lead,
      to: target,
      start: performance.now(),
      duration: (base * (0.55 + 0.45 * share) * 1000) / haste,
    };
    d.active = true;
  }
  invalidate();
}
/** Advances one drawer; returns true while it still moves. */
function stepDrawer(d, time, dt) {
  if (d.motion) {
    const t = Math.min(1, (time - d.motion.start) / d.motion.duration);
    d.lead = THREE.MathUtils.lerp(d.motion.from, d.motion.to, smootherstep(t));
    if (t === 1) d.motion = null;
  }
  const { omega } = SLIDE;
  const zeta = d.target > 0.001 ? SLIDE.zetaOpen : SLIDE.zetaClose;
  const max = config.drawerTravel + 0.004;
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
  if (x !== d.offset) setOffset(d, x);
  return d.active;
}
const isOpen = (d) => d.target > 0.001;
function toggleDrawer(d, open = !isOpen(d)) {
  animateDrawer(d, open ? config.drawerTravel * (d.special ? 1 : 0.82) : 0);
  return open;
}

/* ------------------------------------------------------------------ */
function announce(text) {
  status.textContent = text;
}
function invalidate() {
  if (!frame && ready && !gone && !document.hidden && !failed)
    frame = requestAnimationFrame(renderFrame);
}
function pose() {
  return {
    position: camera.position.clone(),
    quaternion: camera.quaternion.clone(),
  };
}
function travelTo(target, duration = 900) {
  navigation.clearInput();
  if (reduced.matches) {
    camera.position.copy(target.position);
    camera.quaternion.copy(target.quaternion);
    journey = null;
  } else
    journey = { from: pose(), to: target, start: performance.now(), duration };
  invalidate();
}
function initialPose() {
  return {
    position: new THREE.Vector3(...config.camera.position),
    quaternion: new THREE.Quaternion(...config.camera.quaternion),
  };
}
/** Where the entrance stops: through the figure, in front of the archive. */
function arrivalPose() {
  return {
    position: new THREE.Vector3(0, 1.28, 2.95), // just past the figure
    quaternion: new THREE.Quaternion(),
  };
}

/* ------------------------------------------------------------------ */
/* Panel and selection                                                  */
/* ------------------------------------------------------------------ */
function updatePanel() {
  const d = selected;
  if (!d) return;
  const open = isOpen(d);
  const projectsKind = d.special?.kind === "projects";
  $("#drawerTitle").textContent = projectsKind
    ? "Un cajón, seis posibilidades."
    : d.special.name;
  $("#drawerCode").textContent = d.special.code
    ? `CAJÓN ${d.special.code}`
    : drawerLabel(d).toUpperCase();
  const plantKind = d.special?.kind === "plant";
  const pagesKind = d.special?.kind === "pages";
  $("#drawerLink").hidden = !pagesKind;
  $("#drawerPanel > p").textContent = projectsKind
    ? open
      ? "Elige una carpeta para consultar su ficha."
      : "Abre el cajón para descubrir las carpetas del archivo."
    : plantKind
      ? open
        ? "La enredadera se escapa. Al final se abre Plantimanía."
        : "Abre el cajón: algo crece dentro y lleva a Plantimanía."
      : pagesKind
        ? open
          ? "Las hojas se escapan. Al final se abre la biblioteca."
          : "Abre el cajón: lleva a la biblioteca."
      : open
        ? `«${d.special.name}» todavía no tiene su contenido en el archivo.`
        : "Abre el cajón para ver qué guarda.";
  $("#toggleDrawer").textContent = open ? "Cerrar cajón" : "Abrir cajón";
  $("#toggleDrawer").setAttribute("aria-expanded", String(open));
  $("#projectChoices").hidden = !(projectsKind && open);
  $(".folder-hint").hidden = !(projectsKind && open);
}
function setSelected(d) {
  selected = d;
  $("#drawerPanel").hidden = !d;
  $("#backToExplore").hidden = !d;
  document.body.classList.toggle("has-selection", Boolean(d));
  updatePanel();
  invalidate();
}
/** The view into an open drawer: from above, to see and press its folders. */
function lookInto(d) {
  const at = d.node.getWorldPosition(new THREE.Vector3());
  at.z += config.drawerTravel * 0.5 - d.offset;
  const phone = innerWidth <= 760;
  const position = at.clone().add(new THREE.Vector3(0, phone ? 0.78 : 0.56, phone ? 0.74 : 0.6));
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(position, at, camera.up),
  );
  travelTo({ position, quaternion }, 1100);
}
/** `keys`: it was reached with the keyboard, which goes on to its buttons. */
function focusDrawer(d, { keys = true } = {}) {
  if (!ready || projectDialog.open || intro) return;
  if (aboutOpen) closeAbout({ restore: false });
  callOff(d);
  if (!selected) returnPose = pose();
  setSelected(d);
  if (d.special.kind === "pages") loadPages();
  // The ivy is drawn up once the camera has arrived, before it is needed.
  if (d.special.kind === "plant") setTimeout(() => selected === d && ivy?.prepare(), 1000);
  const center = d.node.getWorldPosition(new THREE.Vector3());
  center.z -= d.offset;
  const position = center.clone();
  position.z = 1.25;
  // Slightly above the drawer, so its contents show once it is pulled out.
  position.y = THREE.MathUtils.clamp(position.y + 0.3, 0.6, 2.4);
  position.x = THREE.MathUtils.clamp(position.x, -2.6, 2.6);
  const lookTarget = center.clone();
  lookTarget.z += config.drawerTravel * 0.5;
  if (innerWidth <= 760) lookTarget.y -= 0.38;
  const target = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(position, lookTarget, camera.up),
  );
  travelTo({ position, quaternion: target });
  if (keys) $("#toggleDrawer").focus({ preventScroll: true });
  tremble(isOpen(d) ? null : d);
  announce(
    `Cajón «${d.special.name}» seleccionado. Púlsalo para ${isOpen(d) ? "cerrarlo" : "abrirlo"}.`,
  );
}
const focusProjects = () => focusDrawer(projectDrawer);
function backToExplore({ restore = true } = {}) {
  if (!ready) return;
  callOff();
  setSelected(null);
  if (restore && returnPose) travelTo(returnPose);
  else journey = null;
  returnPose = null;
  canvas.focus({ preventScroll: true, focusVisible: false });
  announce(
    "Explorando la sala. Arrastra para mirar; camina con el teclado o tocando el suelo.",
  );
}
function userInput() {
  journey = null;
  if (selected) {
    setSelected(null);
    returnPose = null;
  }
}
function resetCamera() {
  if (!ready || leaving()) return;
  callOff();
  setSelected(null);
  returnPose = null;
  drawers.forEach((d) => isOpen(d) && toggleDrawer(d, false));
  travelTo(initialPose(), 1300);
  canvas.focus({ preventScroll: true, focusVisible: false });
  announce("Vista inicial de la sala.");
}
function setSelectedDrawer(open) {
  if (!ready || !selected) return;
  toggleDrawer(selected, open);
  updatePanel();
  clearTimeout(trembleTimer);
  if (open && selected === projectDrawer) lookInto(selected);
  // The bust's drawer: the camera eases a little backwards as it opens, so
  // the bust has room to rise out of it.
  if (open && selected.id === BUST_DRAWER) {
    // Read the camera once the approach has arrived (it takes ~0.9 s).
    setTimeout(() => {
      if (!selected || selected.id !== BUST_DRAWER || !isOpen(selected)) return;
      const back = new THREE.Vector3();
      camera.getWorldDirection(back);
      const position = camera.position.clone().addScaledVector(back, -0.32);
      travelTo({ position, quaternion: camera.quaternion.clone() }, 1100);
    }, 1000);
  }
  const projectsKind = selected.special?.kind === "projects";
  if (selected.special?.kind === "plant" && ivy) {
    if (open) {
      ivy.grow(performance.now(), reduced.matches);
      warm(PLANTIMANIA_URL);
      goOn(selected, 3400, invadeRoom); // still climbing: it never stops
    } else ivy.retreat(performance.now());
    invalidate();
    announce(
      open
        ? "Plantimanía: una enredadera dibujada a línea sale del cajón y trepa por los cajones vecinos. Después toma la sala y se abre Plantimanía. Para quedarte, cierra el cajón."
        : "Cajón cerrado. La enredadera vuelve a su sitio.",
    );
    return;
  }
  if (selected.special?.kind === "pages") {
    if (open) blowPages(selected);
    else pages?.retreat(performance.now());
    invalidate();
    announce(
      open
        ? "Acervo: salen disparadas hojas arrancadas de un libro. Después tiembla todo el archivo y se abre la biblioteca. Para quedarte, cierra el cajón."
        : "Cajón cerrado. Las hojas vuelven a su sitio.",
    );
    return;
  }
  announce(
    open
      ? projectsKind
        ? "Cajón abierto. Elige una de las seis carpetas."
        : `Cajón «${selected.special.name}» abierto. Su contenido está en preparación.`
      : "Cajón cerrado.",
  );
}

/** ACERVO: its code comes when the drawer is near, not with the room. */
let pagesRequest = null;
const loadPages = () =>
  (pagesRequest ??= import("./pages.js")
    .then(({ createPages, LIBRARY_URL }) => {
      const d = drawers.find((one) => one.special?.kind === "pages");
      const bounds = new THREE.Box3(new THREE.Vector3(-3.39, 0, 0), new THREE.Vector3(3.39, 2.8, 7.2));
      $("#drawerLink").href = LIBRARY_URL;
      pages = createPages(scene, d, sharedUniforms, {
        bounds,
        travel: config.drawerTravel,
        onLeave: () => leaveFor(LIBRARY_URL),
      });
      return renderer.compileAsync(pages.group, camera, scene).catch(() => {});
    })
    .catch(() => (pagesRequest = null)));
/*
 * ACERVO and PLANTIMANÍA need one press only: once open, they go on by
 * themselves to the end. Closing the drawer, stepping back or choosing
 * something else before that calls it off.
 */
let nextTimer = 0;
function goOn(d, after, next) {
  clearTimeout(nextTimer);
  // Without animations there is time to read where it leads.
  nextTimer = setTimeout(() => isOpen(d) && !leaving() && next(d), reduced.matches ? 5000 : after);
}
const leads = (d) => d.special?.kind === "pages" || d.special?.kind === "plant";
function callOff(except = null) {
  if (leaving()) return;
  for (const d of drawers) if (d !== except && leads(d) && isOpen(d)) toggleDrawer(d, false);
  if (except?.special.kind !== "plant") ivy?.retreat(performance.now());
  if (except?.special.kind !== "pages") pages?.retreat(performance.now());
}
/** It opens and… bang: the visitor steps back, the archive shakes. */
function blowPages(d) {
  loadPages().then(() => {
    if (!pages || !isOpen(d) || (pages.stage && !pages.closing)) return;
    pages.blow(performance.now(), reduced.matches);
    warm($("#drawerLink").href);
    goOn(d, 1700, stormPages); // the first pages are still in the air
    if (!reduced.matches) {
      sound.pages(false);
      setTimeout(() => quake(d, 1), 90);
      const at = d.node.getWorldPosition(new THREE.Vector3());
      const position = new THREE.Vector3(at.x * 0.72, Math.min(1.62, at.y - 0.02), 3.5);
      const quaternion = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(position, new THREE.Vector3(at.x * 0.9, 1.3, 0.4), camera.up),
      );
      travelTo({ position, quaternion }, 650);
    }
    invalidate();
  });
}
/** The closed drawers jump in their frames, in a wave from `d`. */
function quake(d, force) {
  for (const one of drawers) {
    if (one === d || isOpen(one)) continue;
    const far = Math.hypot(one.node.position.x - d.node.position.x, one.node.position.y - d.node.position.y);
    setTimeout(() => {
      if (isOpen(one)) return;
      one.v += (one.jolt ?? 0.02) * 26 * force * Math.exp(-far * 0.7);
      one.active = true;
      invalidate();
    }, far * 110);
  }
}
/** Then it all rumbles, the pages burst out, the library opens. */
function stormPages(d) {
  if (pages?.stage !== 1 || pages.closing) return;
  clearTimeout(trembleTimer);
  prepareToLeave($("#drawerLink").href, 300);
  const now = performance.now(),
    calm = reduced.matches;
  // Every drawer gives way, in a wave from this one and a little at random.
  const order = drawers
    .map((one) => ({
      one,
      far: Math.hypot(one.node.position.x - d.node.position.x, one.node.position.y - d.node.position.y) + Math.random() * 1.6,
    }))
    .sort((a, b) => a.far - b.far)
    .map(({ one }) => one);
  pages.storm(now, {
    instant: calm,
    wait: RUMBLE,
    places: order.map((one) => {
      const at = one.node.getWorldPosition(new THREE.Vector3());
      at.z += 0.05;
      return at;
    }),
  });
  if (!calm) {
    trembling = null;
    rumbling = { start: now };
    sound.quake(QUAKE);
    // Every jolt throws open the drawers it passes and slams them shut, more
    // of them and farther out each time. All are shut again for the burst.
    for (const one of order) {
      if (one.special) continue;
      let free = 0;
      for (const jolt of QUAKE.jolts) {
        const at = arrival(jolt, one.closedX) + Math.random() * 70;
        if (at < free || at > RUMBLE - 440 || Math.random() > 0.4 + 0.6 * jolt.force) continue;
        free = at + 580;
        setTimeout(() => animateDrawer(one, config.drawerTravel * (0.4 + jolt.force * 0.75 * Math.random()), 1.8), at);
        setTimeout(() => animateDrawer(one, 0, 2), at + 380);
      }
    }
    order.forEach((one, i) =>
      setTimeout(() => {
        // The named ones only jump: their contents (the bust…) stay inside.
        if (!one.special && i % 3 === 0) animateDrawer(one, config.drawerTravel * (0.35 + Math.random() * 0.6));
        one.v += 1.1 + Math.random() * 1.3; // burst open from inside
        one.active = true;
        invalidate();
      }, RUMBLE + (i / order.length) * 600),
    );
    setTimeout(() => sound.pages(true), RUMBLE - 80);
  }
  setSelected(null);
  returnPose = null;
  navigation.setEnabled(false);
  const position = new THREE.Vector3(0.5, 1.45, 4.3);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(position, new THREE.Vector3(0.7, 1.45, 0), camera.up),
  );
  travelTo({ position, quaternion }, RUMBLE + 300);
  announce("El archivo entero tiembla y de todos los cajones salen hojas. Después se abre la biblioteca.");
}
/** Whether the room is being left: nothing else can be pressed. */
const leaving = () => ivy?.stage >= 2 || pages?.stage >= 2;

/** PLANTIMANÍA, after the first shoots: the ivy takes the room, then the camera. */
function invadeRoom() {
  if (!ivy || ivy.stage !== 1) return;
  ivy.invade(performance.now(), reduced.matches);
  prepareToLeave(PLANTIMANIA_URL, 3500); // once the camera has stepped back
  setSelected(null);
  returnPose = null;
  navigation.setEnabled(false);
  // Step back to the middle of the room to watch it spread.
  const position = new THREE.Vector3(0, 1.45, 4.6);
  const target = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(
      position,
      new THREE.Vector3(0, 1.55, 0),
      camera.up,
    ),
  );
  travelTo({ position, quaternion: target }, 3200);
  announce(
    "La enredadera invade la sala, las luces del techo se funden una a una y todo acaba en verde. Después se abre Plantimanía.",
  );
}
const leaveForPlantimania = () => leaveFor(PLANTIMANIA_URL);
// Coming back with the browser's arrow shows the room, not the paper.
addEventListener("pageshow", (event) => event.persisted && leaving() && location.reload());
function leaveFor(url) {
  if (new URLSearchParams(location.search).has("sinsalida")) {
    ivyLeft = true; // tests: stay on the green
    return;
  }
  gone = true; // the room stops drawing: the computer is for the next page
  location.assign(url);
}
/** The next page gets ready behind the animation. */
function prepareToLeave(url, delay) {
  if (new URLSearchParams(location.search).has("sinsalida")) return;
  warm(url);
  setTimeout(() => prerender(url), reduced.matches ? 0 : delay);
}

/* ------------------------------------------------------------------ */
/* Picking                                                              */
/* ------------------------------------------------------------------ */
/** Distance along `ray` to the person of light (a 30 cm cylinder), or null. */
function figureHit(ray) {
  const { origin: o, direction: d } = ray;
  const ox = o.x - FIGURE_AT.x,
    oz = o.z - FIGURE_AT.z;
  const a = d.x * d.x + d.z * d.z;
  if (a < 1e-8) return null;
  const b = 2 * (ox * d.x + oz * d.z),
    c = ox * ox + oz * oz - 0.3 * 0.3;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (t < 0.3) return null; // not when walking through it
  const y = o.y + d.y * t;
  return y > 0.05 && y < 2.28 ? t : null;
}
/** The bone of the figure under `ray`, undoing the figure's turn. */
function boneUnder(ray) {
  const undo = new THREE.Quaternion().setFromAxisAngle(camera.up, -figure.angle);
  const o = ray.origin.clone().sub(FIGURE_AT).applyQuaternion(undo),
    d = ray.direction.clone().applyQuaternion(undo);
  return boneOnRay(o.toArray(), d.toArray());
}
function pick(clientX, clientY) {
  const bounds = canvas.getBoundingClientRect();
  pointer.set(
    ((clientX - bounds.left) / bounds.width) * 2 - 1,
    (-(clientY - bounds.top) / bounds.height) * 2 + 1,
  );
  camera.updateMatrixWorld();
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObject(room, true).find((hit) => {
    for (let object = hit.object; object; object = object.parent)
      if (!object.visible) return false;
    return true;
  });
  // The person of light opens «Sobre mí» (its points leave gaps: a cylinder).
  const tFigure = figure?.object.parent ? figureHit(raycaster.ray) : null;
  if (tFigure !== null && (!hit || tFigure < hit.distance)) 
    return { kind: "figure", bone: boneUnder(raycaster.ray) };
  if (!hit) return null;
  // A sticker or name card belongs to its drawer.
  for (let o = hit.object; o; o = o.parent)
    if (o.name.startsWith("Label_")) {
      const d = drawerById.get(o.name.slice(6));
      if (d) return { kind: "drawer", drawer: d };
    }
  const folder = folders?.projectAt(hit);
  if (folder !== null && folder !== undefined)
    return folder >= 0 && isOpen(projectDrawer) && selected === projectDrawer
      ? { kind: "folder", index: folder }
      : { kind: "drawer", drawer: projectDrawer };
  const ids = hit.object.geometry?.attributes?.drawerId;
  if (ids && hit.face) {
    const d = drawers[Math.round(ids.getX(hit.face.a))];
    return { kind: "drawer", drawer: d };
  }
  if (hit.point.y < 0.1) return { kind: "floor", point: hit.point };
  return null;
}
function tap(clientX, clientY) {
  if (intro) return finishIntro();
  if (leaving()) return; // the ivy, or the paper, has the room now
  const hit = pick(clientX, clientY);
  // The cameras turn to the touched point for a moment.
  cameraWall?.setPointer(raycaster.ray, "touch");
  if (aboutOpen) {
    const app = part?.sphere?.pick(raycaster, true);
    if (app) return openApp(app, clientX, clientY);
    if (part?.sphere?.holds(raycaster.ray)) return; // between two views
    return closeAbout(); // a tap beside the text goes back
  }
  if (hit?.kind === "figure") return openPart(hit.bone?.zone ?? "cabeza", hit.bone?.name);
  // Pressing beside the archive steps back from the drawer.
  if (selected && !hit) return backToExplore();
  if (hit?.kind === "folder") openProject(hit.index);
  else if (hit?.kind === "drawer") {
    const d = hit.drawer;
    if (d.special) {
      if (leads(d) && isOpen(d) && (ivy?.stage === 1 || pages?.stage === 1)) return; // on its way
      if (selected === d) {
        const open = !isOpen(d);
        setSelectedDrawer(open);
        // Closed: back to where the visitor was, with nothing else to press.
        if (!open)
          setTimeout(() => selected === d && !isOpen(d) && !journey && backToExplore(), reduced.matches ? 0 : 750);
      } else focusDrawer(d, { keys: false });
    } else {
      const open = toggleDrawer(d);
      announce(
        `${drawerLabel(d)}: cajón ${open ? "abierto. Está vacío" : "cerrado"}.`,
      );
    }
  } else if (hit?.kind === "floor") {
    const position = hit.point.clone();
    position.y = camera.position.y;
    position.x = THREE.MathUtils.clamp(
      position.x,
      config.walkBounds.minX,
      config.walkBounds.maxX,
    );
    position.z = THREE.MathUtils.clamp(
      position.z,
      config.walkBounds.minZ,
      config.walkBounds.maxZ,
    );
    setSelected(null);
    returnPose = null;
    travelTo({ position, quaternion: camera.quaternion.clone() });
    announce("Desplazándote al punto seleccionado de la sala.");
  }
}
function hover(x, y) {
  if (intro) return;
  const hit = pick(x, y);
  smoke.setPointer((pointer.x + 1) / 2, (pointer.y + 1) / 2);
  hoveredBone = hit?.kind === "figure" && !aboutOpen ? hit.bone : null;
  cameraWall?.setPointer(raycaster.ray, "mouse");
  folders?.setHovered(hit?.kind === "folder" ? hit.index : -1);
  invalidate();
  const app = part?.sphere?.pick(raycaster) ?? null;
  showAppLabel(app, x, y);
  canvas.classList.toggle(
    "is-over-project",
    Boolean(app?.url) || !aboutOpen &&
      (hit?.kind === "folder" || hit?.kind === "drawer" || hit?.kind === "figure"),
  );
}
function placeTag(element, d, hidden) {
  d.node.getWorldPosition(projected);
  projected.y += 0.01;
  projected.z += 0.06;
  projected.project(camera);
  element.hidden =
    hidden ||
    projected.z < -1 ||
    projected.z > 1 ||
    Math.abs(projected.x) > 0.93 ||
    Math.abs(projected.y) > 0.83;
  element.style.transform = `translate(${(projected.x * 0.5 + 0.5) * innerWidth}px,${(-projected.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-50%)`;
}
function updateHotspots() {
  const hide = Boolean(selected) || Boolean(intro) || aboutOpen;
  if (bodyParts.hidden !== hide) bodyParts.hidden = hide;
  placeTag(hotspot, projectDrawer, hide);
  if (figure) {
    projected.set(FIGURE_AT.x, 1.6, FIGURE_AT.z).project(camera);
    aboutHotspot.hidden = hide || projected.z > 1 || Math.abs(projected.x) > 0.93 || Math.abs(projected.y) > 0.83;
    aboutHotspot.style.transform = `translate(${(projected.x * 0.5 + 0.5) * innerWidth}px,${(-projected.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-50%)`;
  }
  for (const { element, drawer } of tags) placeTag(element, drawer, hide);
}

/* ------------------------------------------------------------------ */
/* Entrance: space, identity, acceleration, brake, interaction.         */
/* ------------------------------------------------------------------ */
const GATHER = [1000, 5000]; // ms: the figure gathering
const INTRO = { hold: 2300, rush: 1250, brake: 1100 };
/** The construction's points and lines: made while the entrance waits. */
function prepareReveal() {
  if (reveal && !reveal.finished) return;
  room.updateMatrixWorld(true);
  const centre = projectDrawer.node.getWorldPosition(new THREE.Vector3());
  centre.z += 0.05; // the wave is born at the front of drawer 023
  reveal = createReveal(scene, revealMeshes(), centre);
}
function startIntro() {
  const from = initialPose();
  const creep = from.position.clone().add(new THREE.Vector3(0, 0.03, -0.32));
  intro = { start: performance.now(), from, creep, to: arrivalPose() };
  drawers.forEach((d) => (d.jolted = false));
  prepareReveal();
  // The entrance sound (burst, wave, tubes by zone) is anchored to this
  // instant: if the audio only starts later, it joins where the room is.
  if (!reduced.matches) sound.intro(intro.start, BUILD_ZONES);
  document.body.classList.add("is-intro");
  $("#introTitle").hidden = false;
  $("#skipIntro").hidden = false;
  announce("EFEDEGAM. Entrando en el archivo. Pulsa Saltar para empezar.");
  invalidate();
}
function finishIntro() {
  if (!intro) return;
  const to = intro.to;
  intro = null;
  reveal?.finish();
  reveal = null;
  setWallTitle(0);
  camera.position.copy(to.position);
  camera.quaternion.copy(to.quaternion);
  drawers.forEach((d) => {
    if (isOpen(d)) return;
    setOffset(d, 0);
    Object.assign(d, { lead: 0, v: 0, acc: 0, active: false });
  });
  document.body.classList.remove(
    "is-intro",
    "intro-show-title",
    "intro-rushing",
  );
  $("#introTitle").hidden = true;
  $("#skipIntro").hidden = true;
  canvas.focus({ preventScroll: true, focusVisible: false });
  announce(
    "Frente al archivo. Pulsa un cajón para abrirlo, o los cajones señalados para descubrir sus contenidos.",
  );
  invalidate();
}
const smooth = (t) => t * t * (3 - 2 * t);
const shake = new THREE.Euler();
const shakeQ = new THREE.Quaternion();
function updateIntro(time) {
  const total = intro.frozen ?? time - intro.start;
  const { from, creep, to } = intro;
  const { hold, rush, brake } = INTRO;
  // The figure comes back out of ash (figure.js): it starts in the dark, as
  // light, and is whole before the rush, with the room already lit.
  intro.assemble = Math.min(1, Math.max(0, (total - GATHER[0]) / (GATHER[1] - GATHER[0])));
  // 00 · Construction: the archive builds itself from drawer 023.
  if (total < BUILD) {
    reveal?.update(total);
    camera.position.copy(from.position);
    camera.quaternion.copy(from.quaternion);
    setWallTitle(0);
    return;
  }
  if (reveal && !reveal.finished) {
    reveal.finish();
    document.body.classList.add("intro-show-title");
  }
  const t = total - BUILD;
  // 02 · Identity: EFEDEGAM appears on the archive, behind the figure; the
  // rush carries the camera through the figure towards it.
  setWallTitle(
    t < hold + rush
      ? Math.min(1, Math.max(0, (t - 500) / 900)) *
          (1 - Math.min(1, Math.max(0, (t - hold) / (rush * 0.75))))
      : 0,
  );
  if (t < hold) {
    // 01 · The space: a slow, almost imperceptible advance.
    const k = smooth(t / hold);
    camera.position.lerpVectors(from.position, creep, k);
    camera.quaternion.copy(from.quaternion);
  } else if (t < hold + rush) {
    // 03 · Movement: accelerate hard, maximum speed just before the wall.
    if (!document.body.classList.contains("intro-rushing"))
      document.body.classList.add("intro-rushing");
    const k = (t - hold) / rush;
    const e = Math.pow(k, 3.2);
    camera.position.lerpVectors(creep, to.position, e);
    camera.quaternion.slerpQuaternions(from.quaternion, to.quaternion, e);
  } else if (t < hold + rush + brake) {
    // 04 · Brake: arrive at full speed, overshoot, damped recoil and shake.
    const s = (t - hold - rush) / 1000;
    const distance = creep.distanceTo(to.position);
    const v0 = (3.2 * distance) / (rush / 1000);
    const w = 19,
      k = 8.5;
    const recoil = (v0 / w) * Math.exp(-k * s) * Math.sin(w * s);
    const dir = to.position.clone().sub(creep).normalize();
    camera.position.copy(to.position).addScaledVector(dir, recoil * 0.55);
    const jolt = Math.exp(-k * 0.8 * s);
    shake.set(
      -0.028 * jolt * Math.sin(w * 1.25 * s),
      0.004 * jolt * Math.sin(w * 1.9 * s + 1.3),
      0.006 * jolt * Math.sin(w * 1.6 * s),
    );
    camera.quaternion.copy(to.quaternion).multiply(shakeQ.setFromEuler(shake));
    // The wall takes the impact: a ripple of small, damped impulses. Each
    // drawer slides out a centimetre or so and taps softly back on its frame.
    for (const d of drawers) {
      if (isOpen(d) || d.jolted || s < d.ripple * 0.32) continue;
      d.jolted = true;
      d.v += d.jolt * 17;
      d.active = true;
    }
  } else return finishIntro();
}

const figureFrustum = new THREE.Frustum();
const figureMatrix = new THREE.Matrix4();
/** Room meshes the construction draws in lines (closed drawers included). */
function revealMeshes() {
  const list = [];
  room.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const owner = `${o.name} ${o.parent?.name ?? ""}`;
    if (
      /Room_Architecture|Archive_Structure|Ceiling_Lights|Archive_Drawers/.test(
        owner,
      ) ||
      /LUZ_ZONA/.test(o.material.name)
    )
      list.push(o);
  });
  return list;
}
/** EFEDEGAM across the archive wall, as a sign painted on air. */
function createWallTitle() {
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#24382c";
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.font = '700 300px "DM Sans", sans-serif';
  g.letterSpacing = "-12px";
  g.fillText("EFEDEGAM", 1024, 330);
  g.letterSpacing = "26px";
  g.font = '500 44px "DM Mono", monospace';
  g.fillText("ARCHIVO PERSONAL", 1024, 450);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 1.2),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  mesh.name = "Wall_Title";
  mesh.position.set(0, 1.42, 0.07); // just in front of the drawer fronts
  mesh.renderOrder = 3;
  mesh.visible = false;
  return mesh;
}
function setWallTitle(opacity) {
  if (!wallTitle) return;
  wallTitle.material.opacity = opacity;
  wallTitle.visible = opacity > 0.002;
}

/* ------------------------------------------------------------------ */
function renderFrame(time) {
  frame = 0;
  if (!ready || failed || gone || document.hidden) return;
  const dt = Math.min((time - (lastTime || time)) / 1000, 0.1);
  lastTime = time;
  let moving = false;
  if (intro) {
    updateIntro(time);
    moving = true;
  } else moving = navigation.update(dt);
  if (journey) {
    const t = Math.min(1, (time - journey.start) / journey.duration),
      ease = 1 - Math.pow(1 - t, 3);
    camera.position.lerpVectors(
      journey.from.position,
      journey.to.position,
      ease,
    );
    camera.quaternion.slerpQuaternions(
      journey.from.quaternion,
      journey.to.quaternion,
      ease,
    );
    if (t === 1) journey = null;
  }
  let drawerMoving = false,
    drawerSpeed = 0,
    closing = false;
  for (const d of drawers) {
    if (d.active && stepDrawer(d, time, dt)) drawerMoving = true;
    if (d.active) drawerSpeed = Math.max(drawerSpeed, Math.abs(d.v));
    if (d.knock) {
      closing = !intro; // the entrance's jolts stay silent
      d.knock = 0;
    }
  }
  if (stepTremble(time)) drawerMoving = true;
  if (stepRumble(time)) drawerMoving = true;
  // The ivy, and the ceiling tubes it burns out as it spreads.
  if (ivy?.stage) {
    if (ivy.update(time)) drawerMoving = true;
    lightsChanging = true;
  }
  if (pages?.update(time, camera)) drawerMoving = true;
  // The light switch: tubes going out (or coming on) one by one.
  if ((!reveal || reveal.finished) && lightsChanging)
    lightsChanging = updateLights(time, ivy?.tubes);
  if (lightsChanging) drawerMoving = true;
  if (figure) {
    const state = revealState();
    const stirred = smoke.update(reduced.matches ? 0 : dt, { aspect: camera.aspect, calm: moving || Boolean(journey) });
    const animating = figure.update(dt, {
      hovered: aboutOpen || intro ? null : hoveredBone,
      camera,
      viewportHeight: renderer.domElement.height,
      assemble: intro?.assemble ?? 1,
      // In the dark (construction, or the Ctrl key) the figure glows.
      luminous:
        reveal && !reveal.finished
          ? 1 - (state.power - 0.1) / 0.9
          : Math.min(1, Math.max(0, (1 - state.power) / 0.97)) * (1 - 0.65 * (ivy?.taken ?? 0)),
      reduced: reduced.matches,
      part: aboutOpen ? 0 : 1,
      // Over the white scene, light would not be seen: the points are ink.
      ink: part ? part.amount * state.power : 0,
      fine: part ? 1 - 0.55 * part.amount : 1,
      clear: part && part.zone !== "cabeza" ? part.amount : 0,
    });
    if (part && updatePart(dt, state.power)) drawerMoving = true;
    // It turns forever, but only costs frames while it is on screen.
    figureFrustum.setFromProjectionMatrix(
      figureMatrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    if ((animating || stirred) && figureFrustum.intersectsBox(figure.bounds))
      drawerMoving = true;
  }
  // The bust rises out of its drawer, floats and hops while it is open.
  const bustDrawer = bustObject && drawerById.get(BUST_DRAWER);
  if (bustObject && bustDrawer) {
    if (
      bustObject.update(
        dt,
        {
          node: bustDrawer.node,
          closedZ: bustDrawer.closedZ,
          offset: bustDrawer.offset,
          travel: config.drawerTravel,
        },
        reduced.matches,
      )
    )
      drawerMoving = true;
  }
  // The camera wall watches the cursor, or the visitor.
  if (cameraWall?.update(dt, { camera, reduced: reduced.matches }))
    drawerMoving = true;
  if (folders) {
    folders.group.visible = projectDrawer.offset > 0.01;
    if (folders.group.visible && folders.update(dt, projectDrawer.acc))
      drawerMoving = true;
  }
  // The hum follows the room's light, once there is a room.
  if (!awaitingEnter) sound.setPower(revealState().power);
  sound.update(dt, {
    drawerSpeed: intro ? 0 : drawerSpeed,
    closing,
    // Both grow louder as they get out of hand (0–1), up to a breath before
    // the other page opens.
    leaves: ivy?.wild ?? 0,
    wild: Math.max(ivy?.wild ?? 0, pages?.wild ?? 0),
    ending: Boolean(ivy?.ending || pages?.ending),
    figureNear: figure
      ? Math.max(0, 1 - (camera.position.distanceTo(FIGURE_AT) - 0.6) / 5)
      : 0,
    // Its particles are heard as they come, too.
    stir: Math.max(smoke.stir, intro ? 0.5 * Math.sin(Math.PI * (intro.assemble ?? 0)) : 0),
    servo: cameraWall?.state.speed ?? 0,
  });
  room.updateMatrixWorld(true);
  const steady = swayCamera(time);
  camera.updateMatrixWorld();
  updateHotspots();
  if (part?.amount > 0) stage.render(scene, camera, part.amount, revealState().power, part.zone === "cabeza" ? 0.25 : 1.3);
  else renderer.render(scene, camera);
  steady?.();
  if (aboutOpen && part && part.zone !== "cabeza") placeAboutLine();
  if (moving || journey || drawerMoving || intro) invalidate();
}
function resize() {
  if (!renderer || !camera) return;
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  // Preserve the authored desktop camera; on portrait, widen the view enough
  // to retain both walls instead of stretching the model or walking outside it.
  const fitAspect = Math.max(camera.aspect, 0.78);
  camera.fov = THREE.MathUtils.radToDeg(
    2 *
      Math.atan(
        (Math.tan(THREE.MathUtils.degToRad(config.camera.fov) / 2) *
          config.camera.referenceAspect) /
          Math.min(config.camera.referenceAspect, fitAspect),
      ),
  );
  camera.updateProjectionMatrix();
  invalidate();
}
/** Built while the room downloads; attached to drawer 023 once it exists. */
async function prepareFolders() {
  // Labels are drawn with the page's own typeface.
  await document.fonts?.load('500 30px "DM Mono"').catch(() => {});
  const built = buildFolders(projects);
  built.group.visible = false;
  return built;
}
function addTags() {
  for (const d of drawers) {
    if (!d.special || d.special.kind === "projects") continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "drawer-tag";
    button.hidden = true;
    button.setAttribute("aria-label", `Acercarse al cajón «${d.special.name}»`);
    button.innerHTML = d.special.code
      ? `<span class="tag-code">${d.special.code}</span>`
      : "";
    button.append(document.createTextNode(d.special.name.toUpperCase()));
    button.addEventListener("click", () => focusDrawer(d));
    viewport.append(button);
    tags.push({ element: button, drawer: d });
  }
}
function showError(message) {
  document.body.classList.remove("is-loading");
  failed = true;
  ready = false;
  intro = null;
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  navigation?.dispose();
  document.body.classList.remove(
    "is-intro",
    "intro-show-title",
    "intro-rushing",
  );
  $("#introTitle").hidden = true;
  $("#skipIntro").hidden = true;
  viewport.classList.remove("is-ready");
  viewport.setAttribute("aria-busy", "false");
  canvas.hidden = true;
  $("#scenePoster").hidden = false;
  hotspot.hidden = true;
  tags.forEach(({ element }) => (element.hidden = true));
  $("#drawerPanel").hidden = true;
  $("#backToExplore").hidden = true;
  $("#loadingState").hidden = true;
  $("#sceneError").hidden = false;
  $("#focusProjects").disabled = true;
  $("#resetCamera").disabled = true;
  $("#errorMessage").textContent = message;
  announce(message);
}

/**
 * Technical loader: one percentage and a hairline bar. The number counts
 * smoothly towards the real progress and grows with it (styles/space.css).
 */
let targetProgress = 0,
  shownProgress = 0,
  progressFrame = 0,
  progressTime = 0;
function setProgress(share) {
  // Servers may announce the compressed size while counting decompressed
  // bytes: never show more than 100 %.
  targetProgress = Math.max(targetProgress, Math.min(1, Math.max(0, share)));
  if (!progressFrame) progressFrame = requestAnimationFrame(tickProgress);
}
function tickProgress(time) {
  const dt = Math.min(0.1, (time - (progressTime || time)) / 1000);
  progressTime = time;
  // Eases in (about a quarter of a second behind), never overshoots.
  shownProgress += (targetProgress - shownProgress) * (1 - Math.exp(-dt * 9));
  if (targetProgress - shownProgress < 0.002) shownProgress = targetProgress;
  const value = Math.round(shownProgress * 100);
  $("#loadingText").textContent = `${String(value).padStart(2, "0")} %`;
  $("#loadingText").style.setProperty("--p", shownProgress.toFixed(4));
  $("#loadingBar").style.transform = `scaleX(${shownProgress})`;
  progressFrame =
    shownProgress < targetProgress ? requestAnimationFrame(tickProgress) : 0;
  if (!progressFrame) progressTime = 0;
}

/* ------------------------------------------------------------------ */
/* Scene set-up                                                         */
/* ------------------------------------------------------------------ */
/** The lighting is Cycles' own, baked in Blender: no real-time lamps. */
async function loadLightmaps() {
  const loader = new THREE.TextureLoader();
  const entries = await Promise.all(
    Object.entries(config.lightmaps).map(async ([key, info]) => {
      const texture = await loader.loadAsync(`assets/models/${info.file}`);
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
function patchReflections(material, extra) {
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
async function loadEnvironment() {
  const info = config.environment;
  if (!info) return null;
  const texture = await new THREE.TextureLoader().loadAsync(
    `assets/models/${info.file}`,
  );
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(texture).texture;
  pmrem.dispose();
  texture.dispose();
  return { texture: env, intensity: info.intensity };
}
function withLightmap(material, lightmap, cache) {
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
 * The owner's velvet photo (Drive › Recursos, also V20's carpet) replaces the
 * near-black procedural texture of the .blend. It is sized in metres: the
 * scale comes from the floor's own UVs, so it does not depend on the export.
 */
/** The photo and the pile's relief (kept out of the GLB to make it lighter). */
function loadCarpet() {
  const info = config.carpet;
  if (!info) return null;
  const loader = new THREE.TextureLoader();
  return Promise.all([
    loader.loadAsync(`assets/models/${info.file}`),
    info.normal ? loader.loadAsync(`assets/models/${info.normal.file}`) : null,
  ]);
}
function applyCarpet(maps) {
  const info = config.carpet;
  if (!info || !maps) return;
  const [texture, normalMap] = maps;
  let floor = null;
  room.traverse((o) => {
    if (o.isMesh && o.material.name === info.material) floor = o;
  });
  if (!floor) return;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const { position, normal, uv } = floor.geometry.attributes;
  let x0 = Infinity,
    x1 = -Infinity,
    u0 = Infinity,
    u1 = -Infinity;
  for (let i = 0; i < position.count; i++) {
    if (normal.getY(i) < 0.9) continue; // the walkable top face
    x0 = Math.min(x0, position.getX(i));
    x1 = Math.max(x1, position.getX(i));
    u0 = Math.min(u0, uv.getX(i));
    u1 = Math.max(u1, uv.getX(i));
  }
  const uvPerMetre = Math.abs(u1 - u0) / Math.max(1e-6, x1 - x0);
  texture.repeat.setScalar(1 / (uvPerMetre * info.repeatMetres));
  const m = floor.material;
  m.map = texture; // its colour is tinted by materialTuning (room.json)
  if (normalMap) {
    // As GLTFLoader would set it: glTF orientation, linear data, and the
    // sign it already gave normalScale.y for meshes without tangents.
    normalMap.flipY = false;
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
    normalMap.anisotropy = texture.anisotropy;
    m.normalMap = normalMap;
    const scale = info.normal.scale ?? 1;
    m.normalScale.set(scale, Math.sign(m.normalScale.y || 1) * scale);
  }
  m.needsUpdate = true;
}
function batchDrawers(lightmap) {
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
  offsetData = new Float32Array(drawers.length * 2);
  offsetTexture = new THREE.DataTexture(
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
    mergedDrawers.push(mesh);
  }
}
async function start() {
  viewport.setAttribute("aria-busy", "true");
  try {
    const response = await configRequest;
    if (!response.ok) throw new Error("Room configuration unavailable");
    config = await response.json();
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Same view transform as the Blender file (AgX).
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = config.exposure ?? 1;
    scene = new THREE.Scene();
    scene.background = new THREE.Color("#c9cec8");
    camera = new THREE.PerspectiveCamera(
      config.camera.fov,
      innerWidth / innerHeight,
      0.025,
      50,
    );
    camera.position.fromArray(config.camera.position);
    camera.quaternion.fromArray(config.camera.quaternion);
    // Every download runs at the same time; the folders are drawn meanwhile.
    const folderBuild = prepareFolders();
    const [gltf, lightmaps, environment, carpet] = await Promise.all([
      new GLTFLoader()
        .setMeshoptDecoder(MeshoptDecoder)
        .loadAsync("assets/models/room.glb", (event) => {
          if (event.total)
            setProgress(Math.min(1, event.loaded / event.total) * 0.9);
        }),
      loadLightmaps(),
      loadEnvironment(),
      loadCarpet(),
    ]);
    if (environment) {
      scene.environment = environment.texture;
      scene.environmentIntensity = environment.intensity;
    }
    room = gltf.scene;
    scene.add(room);
    const cache = new Map();
    const ceilingLights = [];
    room.traverse((object) => {
      if (!object.isMesh) return;
      // Meshes may be unnamed after compression; their nodes keep the name.
      const owner = `${object.name} ${object.parent?.name ?? ""}`;
      if (owner.includes("Room_Architecture"))
        object.material = withLightmap(object.material, lightmaps.room, cache);
      else if (owner.includes("Archive_Structure"))
        object.material = withLightmap(
          object.material,
          lightmaps.archive,
          cache,
        );
      else if (/LUZ_ZONA/.test(object.material.name)) {
        // Brighter than the white walls, so the panels read as the source.
        object.material.emissiveIntensity = config.panelEmission ?? 1;
        patchCeiling(object.material);
        ceilingLights.push(object);
      }
    });
    createCeilingGlow(scene, ceilingLights);
    applyCarpet(carpet);
    const specials = new Map(specialDrawers.map((s) => [`CAJON_${s.id}`, s]));
    room.traverse((object) => {
      if (!object.name.startsWith("CAJON_")) return;
      drawers.push({ node: object, id: object.name.slice(6) });
    });
    drawers.sort((a, b) => a.id.localeCompare(b.id));
    if (drawers.length !== config.grid.columns * config.grid.rows)
      throw new Error("Unexpected drawer count");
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
      drawerById.set(d.id, d);
    });
    projectDrawer = drawerById.get(config.projectDrawer.slice(6));
    if (!projectDrawer) throw new Error("Project drawer unavailable");
    batchDrawers(lightmaps.archive);
    folders = await folderBuild;
    projectDrawer.node.add(folders.group);
    addTags();
    labelCount = addDrawerLabels(drawers);
    const plantDrawer = drawers.find((d) => d.special?.kind === "plant");
    if (plantDrawer)
      ivy = createIvy(scene, plantDrawer, sharedUniforms, {
        renderer,
        camera,
        onGreen: leaveForPlantimania,
        onBurn: (panel, duration) => sound.flicker({ panels: [panel], steps: BURN_STEPS, duration, wild: true }),
      });
    figure = createFigure(FIGURE_AT, (await figurePoints) ?? undefined, smoke);
    figure.object.layers.set(FRONT); // sharp in front of the stage
    camera.layers.enable(FRONT);
    scene.add(figure.object, figure.shadow, figure.pool);
    wallTitle = createWallTitle();
    scene.add(wallTitle);
    navigation = new RoomNavigation(camera, canvas, config.walkBounds, {
      onChange: invalidate,
      onInput: () => (intro ? finishIntro() : userInput()),
      onTap: tap,
      onHover: hover,
    });
    resize();
    // Compile before dismissing the loading state, so the first interaction
    // is not spent waiting for materials to initialize.
    setProgress(0.96);
    await renderer.compileAsync(scene, camera);
    setProgress(1);
    // Let the number reach 100 % (and its full size) before the room shows.
    await new Promise((resolve) => {
      const since = performance.now();
      (function wait() {
        if (shownProgress >= 1 || performance.now() - since > 600) resolve();
        else requestAnimationFrame(wait);
      })();
    });
    if (new URLSearchParams(location.search).has("debug"))
      window.__efedegam = {
        THREE,
        scene,
        renderer,
        camera,
        drawers,
        /** Freeze the PLANTIMANÍA ivy at `seconds` (debug only). */
        ivyAt: (seconds) => {
          ivy?.at(seconds);
          lightsChanging = Boolean(ivy);
          invalidate();
        },
        /** Open or close a drawer by id, e.g. `drawer("C11_F05", true)` (debug only). */
        drawer(id, open = true) {
          const d = drawerById.get(id);
          if (!d || !ready || intro) return false;
          focusDrawer(d);
          setSelectedDrawer(open);
          return true;
        },
        /** Go to a named drawer, as if pressed (debug only). */
        focus: (id) => focusDrawer(drawerById.get(id), { keys: false }),
        /** Bring a part of the Modulor on stage, e.g. `part("mano", "handR")` (debug only). */
        part: (zone, bone, work) => openPart(zone, bone, work),
        /** Make a tube fail now, e.g. `flicker([0])` (debug only). */
        flicker: (panels) => flickerTube(panels),
        /** Draw one complete frame now (debug only). */
        frame: () => renderFrame(performance.now()),
        /** Freeze the entrance at `ms` (debug only), e.g. to inspect a frame. */
        introAt(ms) {
          if (!intro) return false;
          intro.start = performance.now() - ms;
          intro.frozen = ms;
          return true;
        },
      };
    ready = true;
    failed = false;
    renderFrame(performance.now());
    viewport.classList.add("is-ready");
    viewport.setAttribute("aria-busy", "false");
    $("#scenePoster").hidden = true;
    $("#resetCamera").disabled = false;
    $("#focusProjects").disabled = false;
    const params = new URLSearchParams(location.search);
    const skip = reduced.matches || params.has("sinintro");
    if (skip) {
      openRoom();
      // Without motion, the visitor sees the validated reference framing.
      announce(
        "Sala lista. Pulsa un cajón para abrirlo, o selecciona Proyectos.",
      );
    } else if (params.has("debug")) {
      // Reviews and frozen frames start the construction at once.
      openRoom();
      startIntro();
    } else awaitEnter();
    invalidate();
    // The camera wall and the bust are not needed to open the room: they
    // download while the browser is idle, and appear a moment later.
    // (With a limit: the sphere's animation may never leave it idle.)
    const idle = window.requestIdleCallback ?? ((task) => setTimeout(task, 400));
    idle(() => loadAccessories(), { timeout: 1000 });
  } catch (error) {
    console.warn(
      "Room could not initialize:",
      error instanceof Error ? error.message : "unknown error",
    );
    showError(
      "No se ha podido mostrar la sala 3D en este dispositivo. Las carpetas siguen disponibles aquí; también puedes reintentarlo.",
    );
  }
}

/** The camera wall and the bust, loaded after the room is on screen. */
async function loadAccessories() {
  const load = (url) =>
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url).catch(() => null);
  const [cameraModel, bustModel] = await Promise.all([
    load("assets/models/camera.glb"),
    load("assets/models/bust.glb"),
  ]);
  if (failed) return;
  // Prepared out of the scene, with their shaders compiled in the
  // background, so they join it without a hitch.
  const waiting = new THREE.Scene();
  const wall = cameraModel && createCameraWall(waiting, cameraModel);
  const bustReady =
    bustModel && drawerById.get(BUST_DRAWER) && createBust(waiting, bustModel);
  waiting.environment = scene.environment;
  waiting.environmentIntensity = scene.environmentIntensity;
  await renderer.compileAsync(waiting, camera).catch(() => {});
  if (failed) return;
  if (wall) scene.add(wall.group);
  if (bustReady) scene.add(bustReady.group);
  cameraWall = wall || null;
  bustObject = bustReady || null;
  invalidate();
  import("./keys.js")
    .then(({ createKeys }) => createKeys(lightSwitch, soundSwitch, { calm: () => reduced.matches }))
    .then((made) => (keys3d = made))
    .catch(() => {}); // the CSS keys stay
  loadKit();
}
/** The loader steps aside: the room (or its construction) shows. */
function openRoom() {
  awaitingEnter = false;
  document.body.classList.remove("is-loading", "awaiting-enter");
  $("#loadingState").hidden = true;
  $("#enterRoom").hidden = true;
}
/**
 * «Mantener pulsado»: at 100 % the loader shows a small ball of
 * blue liquid glass (scripts/space/orb.js) exactly where drawer 023 will
 * appear. Held for a moment (HOLD in orb.js) — mouse, finger, Space or
 * Enter — it beats ever harder, bursts, and the construction wave is born
 * there. The press also unlocks the sound: browsers only allow it after a
 * gesture, and a finger only counts as one when it LIFTS. So under a finger
 * the ball stays charged and bursts on release: seen and heard at once.
 */
let awaitingEnter = false,
  orb = null;
/** Drawer 023's front on screen, as the entrance's first frame shows it. */
function orbPoint() {
  const view = camera.clone();
  const pose = initialPose();
  view.position.copy(pose.position);
  view.quaternion.copy(pose.quaternion);
  view.updateMatrixWorld();
  room.updateMatrixWorld(true);
  const p = projectDrawer.node.getWorldPosition(new THREE.Vector3());
  p.z += 0.05;
  p.project(view);
  const box = canvas.getBoundingClientRect();
  return [box.left + ((p.x + 1) / 2) * box.width, box.top + ((1 - p.y) / 2) * box.height];
}
function placeOrb() {
  if (!orb || !awaitingEnter) return;
  const [x, y] = orbPoint();
  orb.moveTo(x, y);
  const button = $("#enterRoom");
  const box = $("#loadingState").getBoundingClientRect();
  button.style.left = `${x - box.left}px`;
  button.style.top = `${y - box.top}px`;
}
function awaitEnter() {
  awaitingEnter = true;
  document.body.classList.add("awaiting-enter");
  const button = $("#enterRoom");
  const loader = $("#loadingState");
  button.hidden = false;
  const label = button.querySelector(".enter-label");
  orb = createOrb($("#enterOrb"));
  orb.listen({
    onArmed: () => {
      label.textContent = "Suelta para abrir";
      announce("Suelta para abrir.");
    },
    onHold: (k) => sound.charge(k),
    onOpen: () => {
      cleanup();
      announce("Abriendo el archivo.");
      openRoom();
      startIntro();
      invalidate();
    },
  });
  const [x, y] = orbPoint();
  orb.show(x, y);
  placeOrb();
  // No automatic focus (it would underline the label): Space and Enter work
  // anywhere, and Tab reaches the button.
  announce("Sala preparada. Mantén pulsado un momento para abrir.");
  // Ready before it is needed, so that the burst does not stumble.
  setTimeout(() => {
    if (!awaitingEnter || failed) return;
    prepareReveal();
    renderer.compileAsync(scene, camera).catch(() => {});
  }, 250);
  const press = (event) => {
    if (event.type === "keydown") {
      if (event.repeat || !(event.code === "Space" || event.key === "Enter")) return;
      event.preventDefault();
    } else if (event.button > 0) return;
    sound.unlock();
    const finger = event.type === "pointerdown" && event.pointerType !== "mouse";
    orb.hold(true, { waits: () => finger && !sound.muted && !sound.running });
    button.classList.add("is-holding");
  };
  const release = (event) => {
    if (event.type === "keyup" && !(event.code === "Space" || event.key === "Enter")) return;
    button.classList.remove("is-holding");
    if (event.type === "pointercancel" || event.type === "blur") return orb.hold(false, { lost: true });
    if (!orb.armed) return orb.hold(false);
    // The finger has lifted: it bursts as soon as the sound is awake.
    Promise.race([sound.unlock(), new Promise((done) => setTimeout(done, 300))]).then(() => orb.hold(false));
  };
  // A press anywhere on the loader counts, so it does not need precision.
  const listeners = [
    [loader, "pointerdown", press],
    [window, "keydown", press],
    [window, "pointerup", release],
    [window, "pointercancel", release],
    [window, "keyup", release],
    [window, "blur", release],
    [window, "resize", placeOrb],
    [loader, "contextmenu", (e) => e.preventDefault()],
  ];
  listeners.forEach(([t, n, f]) => t.addEventListener(n, f, true));
  function cleanup() {
    listeners.forEach(([t, n, f]) => t.removeEventListener(n, f, true));
    button.classList.remove("is-holding");
  }
}

/* ------------------------------------------------------------------ */
/* Native dialog keeps project information available without 3D.       */
/* ------------------------------------------------------------------ */
let currentProject = 0;
function openProject(index) {
  currentProject = index;
  const project = projects[index];
  $("#projectTitle").textContent = project.title;
  $("#projectCategory").textContent = project.category;
  $("#projectDescription").textContent = project.description;
  $("#projectWord").textContent = project.word;
  $("#projectArt").style.setProperty("--project-color", project.color);
  if (!projectDialog.open) {
    navigation?.setEnabled(false);
    projectDialog.showModal();
  }
}
projects.forEach((project, index) => {
  const button = document.createElement("button");
  button.type = "button";
  const swatch = document.createElement("span");
  swatch.className = "folder-swatch";
  swatch.setAttribute("aria-hidden", "true");
  swatch.style.setProperty("--folder-color", project.color);
  button.append(swatch, document.createTextNode(project.title));
  button.addEventListener("click", () => openProject(index));
  $("#projectChoices").append(button);
});
$("#closeProjectDialog").addEventListener("click", () => projectDialog.close());
$("#nextProject").addEventListener("click", () =>
  openProject((currentProject + 1) % projects.length),
);
projectDialog.addEventListener("close", () => {
  navigation?.setEnabled(true);
  invalidate();
});
projectDialog.addEventListener("click", (event) => {
  if (event.target === projectDialog) {
    const r = projectDialog.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      projectDialog.close();
  }
});
hotspot.addEventListener("click", focusProjects);
$("#focusProjects").addEventListener("click", () => {
  finishIntro();
  focusProjects();
});
$("#resetCamera").addEventListener("click", () => {
  finishIntro();
  resetCamera();
});
$("#skipIntro").addEventListener("click", finishIntro);
$("#backToExplore").addEventListener("click", () => backToExplore());
$("#closeDrawerPanel").addEventListener("click", () => backToExplore());

/* ------------------------------------------------------------------ */
/* «Sobre mí»: the person of light, up close.                          */
/* ------------------------------------------------------------------ */
const aboutPanel = $("#aboutPanel"),
  aboutLine = $("#aboutLine"),
  aboutHotspot = $("#aboutHotspot"),
  bodyParts = $("#bodyParts"),
  appLinks = $("#appLinks");
let aboutTimer = 0;
(function fillAbout() {
  $(".about-title-text").textContent = about.title;
  const box = $("#aboutText");
  about.paragraphs.forEach((text, i) => {
    const p = document.createElement("p");
    p.textContent = text;
    p.style.transitionDelay = `${0.75 + i * 0.12}s`;
    box.append(p);
  });
  if (about.provisional) {
    const note = document.createElement("p");
    note.className = "about-note";
    note.textContent = "Texto provisional";
    note.style.transitionDelay = `${0.75 + about.paragraphs.length * 0.12}s`;
    box.append(note);
  }
})();
const workPanel = $("#workPanel"),
  appLabel = $("#appLabel");
const lastWork = {}; // the painting shown last for each part: not twice in a row
/** What the close-ups need, asked for once the room is ready (or pressed). */
let kit = null,
  kitRequest = null;
const loadKit = () =>
  (kitRequest ??= Promise.all([
    import("./stage.js"),
    import("./painting.js"),
    import("./apps-sphere.js"),
    import("../paintings.js"),
    import("../apps.js"),
  ])
    .then((modules) => (kit = Object.assign({}, ...modules)))
    .catch(() => (kitRequest = null))); // pressing again asks again
function chooseWork(zone) {
  const works = kit.paintings.filter((w) => w.part === zone);
  const fresh = works.filter((w) => w.id !== lastWork[zone]);
  const from = fresh.length ? fresh : works;
  return from[Math.floor(Math.random() * from.length)] ?? null;
}
const openAbout = () => openPart("torso", "torso");
/**
 * A part of the Modulor up close: the room steps back, the figure takes the
 * posture of a painted body and interlaces with it. The head stands alone
 * under the sphere of applications, with the wall of cameras behind (the
 * owner's collage); any other part comes with «Sobre mí» at its side.
 */
function openPart(zone, boneName = null, workId = null) {
  if (!ready || intro || failed || aboutOpen || leaving()) return;
  if (!kit) return void loadKit().then(() => kit && openPart(zone, boneName, workId));
  const { apps, createAppsSphere, createPainting, createStage, poseFor } = kit;
  const work = kit.paintings.find((w) => w.id === workId) ?? chooseWork(zone);
  if (!work) return;
  callOff();
  if (part) endPart();
  lastWork[zone] = work.id;
  if (selected) setSelected(null);
  if (!returnPose) returnPose = pose();
  aboutOpen = true;
  navigation.setEnabled(false, { touch: true });
  stage ??= createStage(renderer);
  const head = zone === "cabeza";
  const limb = /[RL]$/.test(boneName ?? "") ? boneName.slice(-1) : head || zone === "torso" ? "" : "R";
  const { pose: posture, back, scale, origin } = poseFor(work, limb);
  // The head is seen from the archive, with the wall of cameras behind; any
  // other part, from where the visitor stands.
  const dir = head ? new THREE.Vector3(0, 0, -1) : camera.position.clone().sub(FIGURE_AT).setY(0);
  if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
  dir.normalize();
  const yaw = Math.atan2(dir.x, dir.z);
  const root = new THREE.Group();
  root.position.copy(FIGURE_AT);
  root.rotation.y = yaw;
  scene.add(root);
  figure.pose(posture, yaw + (back ? Math.PI : 0));
  const phone = innerWidth <= 760 || innerHeight > innerWidth;
  const vHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)),
    hHalf = vHalf * camera.aspect;
  // The picture's centre is placed at a point of the frame: [x, y], 0–1 from
  // the centre to the edge.
  const place = phone ? [0, 0.46] : [-0.48, 0.02];
  const distance = head
    ? phone ? 0.36 : 0.39
    : THREE.MathUtils.clamp(
        phone
          ? Math.max(scale / 2 / (0.44 * vHalf), (scale * work.aspect) / 2 / (0.8 * hHalf))
          : Math.max(scale / 2 / (0.72 * vHalf), (scale * work.aspect) / 2 / (0.42 * hHalf)),
        0.34,
        2.2,
      );
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const position = FIGURE_AT.clone()
    .addScaledVector(dir, distance + origin.z)
    .addScaledVector(right, origin.x - place[0] * distance * hHalf);
  position.y = origin.y - place[1] * distance * vHalf;
  if (head) {
    // The frame cuts the face just under the nose, with the eyes near the
    // middle: the relief comes forward, so it is measured on the face.
    const face = work.aspect * scale * 0.42;
    const eyes = (work.eyes[0][0] + work.eyes[1][0]) / 2;
    position
      .copy(FIGURE_AT)
      .addScaledVector(dir, distance + origin.z + face)
      .addScaledVector(right, origin.x + (eyes - 0.5) * 0.45 * work.aspect * scale);
    position.y = origin.y + (0.5 - work.nose[1]) * scale + distance * vHalf * 0.9;
  }
  const quaternion = new THREE.Quaternion().setFromAxisAngle(camera.up, yaw);
  travelTo({ position, quaternion }, 1500);
  const mine = (part = { zone, work, root, painting: null, sphere: null, amount: 0, reveal: 0, show: 0, age: 0, closing: false });
  const texture = (url) => new THREE.TextureLoader().loadAsync(url).catch(() => null);
  const image = async (url) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  };
  Promise.all([image(work.src), image(work.relief)])
    .then(([picture, relief]) => {
      if (part !== mine || mine.closing) return;
      mine.painting = createPainting(work, picture, relief, scale, phone ? 95000 : 170000, smoke);
      mine.painting.group.position.copy(origin);
      root.add(mine.painting.group);
      invalidate();
    })
    .catch(() => {}); // without the picture, the figure alone
  if (head)
    texture(apps.atlas.src).then((atlas) => {
      if (!atlas) return;
      if (part !== mine || mine.closing) return atlas.dispose();
      // Behind the head and above it, in the same column of the frame.
      const depth = distance * 2.6,
        at = phone ? 0.17 : 0.42;
      const radius = Math.min(0.48, (hHalf / vHalf) * 0.78) * depth * vHalf;
      const local = root.worldToLocal(position.clone());
      mine.sphere = createAppsSphere(apps, atlas, stage, radius);
      mine.sphere.group.position.set(
        local.x,
        local.y + at * depth * vHalf,
        local.z - depth,
      );
      root.add(mine.sphere.group);
      invalidate();
    });
  document.body.classList.add("part-open");
  document.body.classList.toggle("head-open", head);
  // The sphere, for the keyboard and screen readers.
  appLinks.hidden = !head;
  appLinks.replaceChildren(
    ...apps.list.filter((app) => head && app.url).map((app) => {
      const link = document.createElement("a");
      Object.assign(link, { href: app.url, target: "_blank", rel: "noopener", textContent: `${app.name} ↗` });
      return link;
    }),
  );
  $("#workTitle").textContent = work.title;
  $("#workAuthor").textContent = `${work.author}, ${work.year}`;
  workPanel.hidden = false;
  clearTimeout(aboutTimer);
  if (!head) {
    document.body.classList.add("about-open");
    aboutPanel.hidden = false;
    aboutLine.removeAttribute("hidden"); // an SVG element: no .hidden property
  }
  // The line draws itself once the camera has arrived, then the text.
  aboutTimer = setTimeout(() => {
    workPanel.classList.add("is-open");
    if (head) return;
    placeAboutLine();
    aboutLine.classList.add("is-open");
    aboutPanel.classList.add("is-open");
  }, reduced.matches ? 0 : 1350);
  sound.about?.(true);
  $(head ? "#closeWork" : "#closeAbout").focus({ preventScroll: true });
  announce(
    `${work.title}, de ${work.author}. Museo del Prado.` +
      (head ? "" : ` ${about.title}. ${about.paragraphs.join(" ")}`),
  );
  invalidate();
}
/** One step of what is on stage; true while it moves. */
function updatePart(dt, power) {
  const p = part;
  p.age += dt;
  const toward = (value, goal, seconds) =>
    reduced.matches ? goal : value + THREE.MathUtils.clamp(goal - value, -dt / seconds, dt / seconds);
  const open = !p.closing;
  p.amount = toward(p.amount, open && p.age > 0.25 ? 1 : p.closing ? 0 : p.amount, 0.9);
  if (p.painting) p.reveal = toward(p.reveal, open ? (p.age > 0.7 ? 1 : 0) : 0, open ? 1.9 : 0.8);
  if (p.sphere) {
    p.show = toward(p.show, open && p.age > 0.75 ? 1 : 0, open ? kit.BORN : 0.75);
    // The particle beats as it appears, then bursts: heard as it is seen.
    if (open && !p.heard && p.show > 0) {
      p.heard = true;
      if (!reduced.matches) sound.heart(p.sphere.burst);
    }
  }
  const { width, height } = renderer.domElement;
  const pixels = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  p.painting?.update(reduced.matches ? 0 : dt, { reveal: p.reveal, power, pixels, tall: height, look: pointer });
  p.sphere?.update(dt, { show: p.show, power, reduced: reduced.matches, width, height });
  if (p.closing && p.amount <= 0 && p.reveal <= 0 && p.show <= 0) {
    endPart();
    return true;
  }
  return !reduced.matches || p.closing;
}
function endPart() {
  part?.painting?.dispose();
  part?.sphere?.dispose();
  part?.root.removeFromParent();
  part = null;
}
function showAppLabel(app, x, y) {
  appLabel.hidden = !app;
  if (!app) return;
  appLabel.textContent = app.url ? `${app.name} ↗` : `${app.name} · próximamente`;
  appLabel.style.transform = `translate(${x + 14}px, ${y - 12}px)`;
}
/** Pressing a view of the sphere goes to the web of its application. */
let appLabelTimer = 0;
function openApp(app, x, y) {
  if (app.url) {
    const tab = window.open(app.url, "_blank");
    if (tab) tab.opener = null;
    else location.assign(app.url); // the browser allows no new tab: here
    return;
  }
  announce(`${app.name}: próximamente.`);
  showAppLabel(app, x, y);
  clearTimeout(appLabelTimer);
  appLabelTimer = setTimeout(() => showAppLabel(null), 2200);
}
function closeAbout({ restore = true } = {}) {
  if (!aboutOpen) return;
  aboutOpen = false;
  if (part) {
    part.closing = true;
    part.sphere?.leave();
  }
  figure.pose();
  showAppLabel(null);
  aboutPanel.classList.remove("is-open");
  aboutLine.classList.remove("is-open");
  workPanel.classList.remove("is-open");
  document.body.classList.remove("about-open", "part-open", "head-open");
  clearTimeout(aboutTimer);
  aboutTimer = setTimeout(() => {
    aboutPanel.hidden = true;
    workPanel.hidden = true;
    aboutLine.setAttribute("hidden", "");
  }, reduced.matches ? 0 : 450);
  navigation.setEnabled(true);
  if (restore && returnPose) travelTo(returnPose, 1100);
  returnPose = null;
  sound.about?.(false);
  canvas.focus({ preventScroll: true, focusVisible: false });
  announce("De vuelta en la sala.");
  invalidate();
}
/** The thin line: a point on the bust, a diagonal, then along to the title. */
function placeAboutLine() {
  const w = innerWidth,
    h = innerHeight;
  aboutLine.setAttribute("viewBox", `0 0 ${w} ${h}`);
  // A point of the painted body, towards the text.
  const p = new THREE.Vector3(...(part.work.anchor ?? [0.3, 0.1])).multiply(
    new THREE.Vector3(part.painting?.width ?? 0.2, part.painting?.height ?? 0.2, 0),
  );
  (part.painting?.group ?? part.root).localToWorld(p).project(camera);
  const ax = (p.x * 0.5 + 0.5) * w,
    ay = (-p.y * 0.5 + 0.5) * h;
  const title = $(".about-title-text").getBoundingClientRect();
  const phone = w <= 760 || h > w;
  const ex = title.left - (phone ? 0 : 14),
    ey = phone ? title.top - 12 : title.top + title.height * 0.55;
  const elbowX = phone ? ex + 28 : Math.max(ex - 46, Math.min(ax + 24, ex - 12)),
    elbowY = ey;
  const pts = [[ax, ay], [elbowX, elbowY], [ex, ey]];
  const len = Math.hypot(elbowX - ax, elbowY - ay) + Math.hypot(ex - elbowX, ey - elbowY);
  const line = aboutLine.querySelector("polyline");
  line.setAttribute("points", pts.map((q) => q.map((v) => v.toFixed(1)).join(",")).join(" "));
  line.style.setProperty("--len", len.toFixed(1));
  aboutLine.querySelector("rect").setAttribute("transform", `translate(${ax.toFixed(1)},${ay.toFixed(1)})`);
}
$("#closeAbout").addEventListener("click", () => closeAbout());
$("#closeWork").addEventListener("click", () => closeAbout());
aboutHotspot.addEventListener("click", openAbout);
bodyParts.addEventListener("click", ({ target }) => {
  const { part: zone, bone } = target.closest("button")?.dataset ?? {};
  if (zone) openPart(zone, bone);
});
addEventListener("resize", () => aboutOpen && part && part.zone !== "cabeza" && placeAboutLine());
$("#toggleDrawer").addEventListener("click", () =>
  setSelectedDrawer(!isOpen(selected)),
);
$("#retryScene").addEventListener("click", () => location.reload());
addEventListener("keydown", (event) => {
  if (intro && ["Escape", "Enter", " "].includes(event.key)) {
    event.preventDefault();
    finishIntro();
  } else if (event.key === "Escape" && aboutOpen) {
    event.preventDefault();
    closeAbout();
  } else if (event.key === "Escape" && !projectDialog.open && (selected || drawers.some((d) => leads(d) && isOpen(d)))) {
    event.preventDefault();
    backToExplore();
  }
});
/* «Ctrl»: the light switch, a real key. Mouse, touch, its own keyboard focus
   and the physical Ctrl key (pressed alone) all give the same keystroke. */
const lightSwitch = $("#lightSwitch");
let lightsChanging = false,
  keyDownAt = 0,
  ctrlArmed = false;
function pressKey(down) {
  sound.keyClick(down);
  if (down) {
    keyDownAt = performance.now();
    lightSwitch.classList.add("is-down");
    return;
  }
  // A tap still shows the key travelling all the way down.
  const held = performance.now() - keyDownAt;
  setTimeout(
    () => lightSwitch.classList.remove("is-down"),
    Math.max(0, 70 - held),
  );
}
function toggleLights() {
  if (!ready || intro || failed) return;
  const on = !lightsState().on;
  sound.tubes(switchLights(on, performance.now(), reduced.matches), on);
  lightsChanging = true;
  lightSwitch.setAttribute("aria-pressed", String(!on));
  document.body.classList.toggle("lights-off", !on);
  const label = on ? "Apagar las luces" : "Encender las luces";
  lightSwitch.setAttribute("aria-label", label);
  announce(
    on
      ? "Luces encendidas."
      : "Luces apagadas. La figura de luz brilla en la oscuridad.",
  );
  invalidate();
}
lightSwitch.addEventListener("pointerdown", () => pressKey(true));
for (const name of ["pointerup", "pointerleave", "pointercancel"])
  lightSwitch.addEventListener(name, () => {
    if (lightSwitch.classList.contains("is-down")) pressKey(false);
  });
lightSwitch.addEventListener("keydown", (event) => {
  if ((event.code === "Space" || event.code === "Enter") && !event.repeat)
    pressKey(true);
});
lightSwitch.addEventListener("keyup", (event) => {
  if (event.code === "Space" || event.code === "Enter") pressKey(false);
});
lightSwitch.addEventListener("click", toggleLights);

/*
 * Every 10 s a random tube fails for a moment (and the room dips with it).
 * Only with the lights on, in a visible tab, outside the entrance and the
 * ivy's invasion, and never with reduced motion.
 */
const FLICKER_EVERY = 10000;
const flickerOff = new URLSearchParams(location.search).has("sinparpadeo");
function flickerTube(panels = null) {
  if (!ready || failed || !lightsState().on) return null;
  const event = flickerPanels(performance.now(), panels);
  lightsChanging = true;
  sound.flicker(event);
  invalidate();
  return event.panels;
}
setInterval(() => {
  if (
    flickerOff ||
    reduced.matches ||
    document.hidden ||
    intro ||
    lightsChanging ||
    leaving()
  )
    return;
  flickerTube();
}, FLICKER_EVERY);

/* Sound: a second key; «M» toggles it too. */
const soundSwitch = $("#soundSwitch");
let keys3d = null; // the two keys as objects (scripts/space/keys.js)
function showSound() {
  const muted = sound.muted;
  soundSwitch.setAttribute("aria-pressed", String(muted));
  const label = muted ? "Activar el sonido" : "Silenciar el sonido";
  soundSwitch.setAttribute("aria-label", label);
}
function toggleSound() {
  sound.setMuted(!sound.muted);
  if (!sound.muted) sound.keyClick(true); // back, and the first thing heard is the key
  showSound();
  announce(sound.muted ? "Sonido silenciado." : "Sonido activado.");
}
function pressSoundKey(down) {
  if (down) {
    soundSwitch.classList.add("is-down");
    soundSwitch.dataset.downAt = String(performance.now());
    sound.keyClick(true);
    return;
  }
  const held = performance.now() - Number(soundSwitch.dataset.downAt || 0);
  setTimeout(
    () => soundSwitch.classList.remove("is-down"),
    Math.max(0, 70 - held),
  );
  sound.keyClick(false);
}
showSound();
soundSwitch.addEventListener("pointerdown", () => pressSoundKey(true));
for (const name of ["pointerup", "pointerleave", "pointercancel"])
  soundSwitch.addEventListener(name, () => {
    if (soundSwitch.classList.contains("is-down")) pressSoundKey(false);
  });
soundSwitch.addEventListener("click", toggleSound);
addEventListener("keydown", (event) => {
  if (
    event.code !== "KeyM" ||
    event.repeat ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.target.closest?.("input, textarea, [contenteditable]")
  )
    return;
  pressSoundKey(true);
  toggleSound();
  pressSoundKey(false);
});
addEventListener("keydown", (event) => {
  if (event.key === "Control") {
    if (!event.repeat) {
      ctrlArmed = true;
      pressKey(true);
    }
  } else ctrlArmed = false; // Ctrl+C and friends are not a light switch
});
addEventListener("keyup", (event) => {
  if (event.key !== "Control") return;
  pressKey(false);
  if (ctrlArmed) toggleLights();
  ctrlArmed = false;
});
// The outline around the room is for the keyboard only.
addEventListener("keydown", (e) => e.key === "Tab" && document.body.classList.add("using-keys"), true);
addEventListener("pointerdown", () => document.body.classList.remove("using-keys"), true);
addEventListener("blur", () => {
  ctrlArmed = false;
  lightSwitch.classList.remove("is-down");
});
addEventListener("resize", resize);
canvas.addEventListener("pointerleave", () => {
  smoke.setPointer(null);
  hoveredBone = null;
  invalidate();
});
addEventListener("blur", () => {
  lastTime = 0;
});
document.addEventListener("visibilitychange", () => {
  lastTime = 0;
  if (!document.hidden) invalidate();
});
reduced.addEventListener("change", () => {
  if (reduced.matches) {
    finishIntro();
    if (journey) {
      camera.position.copy(journey.to.position);
      camera.quaternion.copy(journey.to.quaternion);
      journey = null;
    }
    drawers.forEach((d) => {
      if (!d.active) return;
      setOffset(d, d.target);
      Object.assign(d, {
        lead: d.target,
        v: 0,
        acc: 0,
        motion: null,
        active: false,
      });
    });
  }
  invalidate();
});
canvas.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  showError(
    "Se ha interrumpido la vista 3D. Puedes reintentarlo o consultar las carpetas aquí mismo.",
  );
});
start();

/** Read-only state for local integration tests; contains no credentials. */
export function getRoomState() {
  const screen = (d) => {
    if (!d || !camera) return null;
    camera.updateMatrixWorld();
    const point = d.node
      .localToWorld(new THREE.Vector3(0.2, 0, 0.02))
      .project(camera);
    return {
      x: (point.x * 0.5 + 0.5) * innerWidth,
      y: (-point.y * 0.5 + 0.5) * innerHeight,
    };
  };
  return {
    drawerTarget: screen(projectDrawer),
    drawerScreen: (id) => screen(drawerById.get(id)),
    ready,
    intro: Boolean(intro),
    reveal: revealState(),
    lights: lightsState(),
    awaitingEnter,
    entrance: orb ? { holding: orb.holding, armed: orb.armed, held: orb.held, opened: orb.opened } : null,
    sound: {
      intro: sound.introState,
      muted: sound.muted,
      created: sound.created,
      running: sound.running,
    },
    keys: keys3d?.state ?? null, // how far down each key is, 0-1
    pages: pages ? { stage: pages.stage, count: pages.count, wild: pages.wild, rumbling: Boolean(rumbling), left: ivyLeft } : null,
    ivy: ivy ? { stage: ivy.stage, strokes: ivy.strokes, wild: ivy.wild, left: ivyLeft } : null,
    labels: labelCount,
    building: Boolean(reveal && !reveal.finished),
    cameras: cameraWall?.state ?? null,
    bust: bustObject ? { height: bustObject.height } : null,
    about: aboutOpen && part?.zone !== "cabeza",
    part: part
      ? {
          zone: part.zone,
          work: part.work.id,
          painted: Boolean(part.painting),
          sphere: Boolean(part.sphere),
          amount: part.amount,
          reveal: part.reveal,
          closing: part.closing,
        }
      : null,
    smoke: smoke.active ? 1 : 0,
    figure: figure
      ? {
          points: figure.object.geometry.attributes.position.count,
          inScene: Boolean(figure.object.parent),
          position: FIGURE_AT.toArray(),
          angle: figure.angle,
          waiting: figure.waiting,
        }
      : null,
    wallTitle: wallTitle
      ? { visible: wallTitle.visible, opacity: wallTitle.material.opacity }
      : null,
    selected: selected?.id ?? null,
    isOpen: projectDrawer ? isOpen(projectDrawer) : false,
    openDrawers: drawers.filter(isOpen).map((d) => d.id),
    drawerCount: drawers.length,
    camera: camera
      ? {
          position: camera.position.toArray(),
          quaternion: camera.quaternion.toArray(),
          fov: camera.fov,
        }
      : null,
    drawerZ: projectDrawer?.node.position.z,
    bounds: config?.walkBounds,
    framePending: Boolean(frame),
    render: renderer
      ? {
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
        }
      : null,
  };
}
