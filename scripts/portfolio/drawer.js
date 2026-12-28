import * as THREE from "three";
import { GLTFLoader } from "../../vendor/three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "../../vendor/three/addons/libs/meshopt_decoder.module.js";
import { specialDrawers } from "../drawers.js";
import { projects } from "../projects.js";
import { asset, batchDrawers, findDrawers, loadEnvironment, loadLightmaps, viewInto, withLightmap } from "../space/archive.js";
import { prerender, warm } from "../space/departure.js";
import { buildFolders } from "../space/folders.js";
import { addDrawerLabels } from "../space/labels.js";

/**
 * The portfolio: the archive of the room with drawer 023 open, and the list
 * of projects beside it. The list is plain HTML and works on its own; here
 * the drawer is added to it, and each project leaves through its folder.
 */
const canvas = document.querySelector("#drawerCanvas");
const links = [...document.querySelectorAll("[data-project]")];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const params = new URLSearchParams(location.search);
const stay = params.has("sinsalida"); // tests: do not leave the page
const sheet = Object.assign(document.createElement("div"), { className: "sheet" });
sheet.setAttribute("aria-hidden", "true");
document.body.append(sheet);

let renderer, scene, camera, drawer, folders, travel;
let ready = false,
  frame = 0,
  last = 0,
  hovered = -1,
  going = null; // { url } while a folder is out
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const back = new THREE.Vector3();

function invalidate() {
  if (!frame && ready && !document.hidden) frame = requestAnimationFrame(draw);
}
/** The drawer beside the list, or above it on a phone. */
function frameView(centred = 0) {
  const w = innerWidth,
    h = innerHeight,
    phone = w <= 760;
  camera.aspect = w / h;
  const view = viewInto(drawer, travel, phone);
  camera.position.copy(view.position);
  if (phone) camera.position.addScaledVector(back.set(0, 0, 1).applyQuaternion(view.quaternion), 0.16);
  camera.quaternion.copy(view.quaternion);
  const aside = 1 - centred;
  // Moves the picture, not the camera: the drawer keeps its shape.
  camera.setViewOffset(w, h, phone ? 0 : -w * 0.2 * aside, phone ? h * 0.2 * aside : 0, w, h);
  camera.updateProjectionMatrix();
}
function resize() {
  if (!ready) return;
  renderer.setSize(innerWidth, innerHeight, false);
  frameView(folders.lifted);
  invalidate();
}
function draw(time) {
  frame = 0;
  const dt = Math.min(0.05, last ? (time - last) / 1000 : 0.016);
  last = time;
  const moving = folders.update(dt, 0);
  const out = folders.out;
  if (going) {
    sheet.style.opacity = folders.white;
    frameView(THREE.MathUtils.smoothstep(folders.lifted, 0.1, 0.62));
    if (out === null) arrived();
    else if (out === 1 && !going.left) {
      going.left = true;
      if (!stay) location.assign(going.url);
    }
  }
  renderer.render(scene, camera);
  if (moving) invalidate();
  else last = 0;
}
/** The folder is back in its place. */
function arrived() {
  going = null;
  document.body.classList.remove("is-leaving");
}
function open(index) {
  if (going) return;
  const url = links[index].href;
  going = { url };
  hover(-1);
  document.body.classList.add("is-leaving");
  try {
    sessionStorage.setItem("efedegam:origen", "portfolio");
  } catch {} // private windows: it returns here anyway
  // The browser's own arrow comes back with the folder in hand.
  if (!stay) history.replaceState(null, "", `?carpeta=${projects[index].slug}`);
  warm(url);
  prerender(url);
  folders.take(index, camera);
  invalidate();
}
function giveBack(index, from) {
  going = { url: "", left: true };
  document.body.classList.add("is-leaving");
  history.replaceState(null, "", location.pathname);
  folders.putBack(index, camera, from);
  last = 0;
  invalidate();
}
function hover(index) {
  if (index === hovered) return;
  hovered = index;
  folders?.setHovered(index);
  links.forEach((link, i) => link.classList.toggle("is-lifted", i === index));
  if (index >= 0) warm(links[index].href);
  invalidate();
}
function folderAt(event) {
  pointer.set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObject(folders.group, true)[0];
  return hit ? (folders.projectAt(hit) ?? -1) : -1;
}

links.forEach((link, index) => {
  link.addEventListener("pointerenter", () => hover(index));
  link.addEventListener("pointerleave", () => hover(-1));
  link.addEventListener("focus", () => hover(index));
  link.addEventListener("blur", () => hover(-1));
  link.addEventListener("click", (event) => {
    // New tabs, and visitors without motion or 3D, follow the plain link.
    if (!ready || reduced.matches || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open(index);
  });
});
canvas.addEventListener("pointermove", (event) => {
  if (!ready || going || event.pointerType === "touch") return;
  const index = folderAt(event);
  hover(index);
  canvas.style.cursor = index >= 0 ? "pointer" : "";
});
canvas.addEventListener("pointerleave", () => hover(-1));
canvas.addEventListener("click", (event) => {
  if (!ready || going) return;
  const index = folderAt(event);
  if (index < 0) return;
  if (reduced.matches) location.assign(links[index].href);
  else open(index);
});
canvas.addEventListener("webglcontextlost", () => {
  ready = false;
  document.body.classList.remove("has-drawer", "is-leaving");
  sheet.style.opacity = 0;
});
addEventListener("resize", resize);
document.addEventListener("visibilitychange", () => {
  last = 0;
  invalidate();
});
addEventListener("pageshow", (event) => {
  if (event.persisted && going && ready) giveBack(null, 1);
});

async function start() {
  try {
    const config = await (await fetch(asset("room.json"))).json();
    travel = config.drawerTravel;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = config.exposure ?? 1;
    scene = new THREE.Scene();
    scene.background = new THREE.Color("#c9cec8");
    camera = new THREE.PerspectiveCamera(config.camera.fov, innerWidth / innerHeight, 0.025, 50);
    const [gltf, lightmaps, environment] = await Promise.all([
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(asset("room.glb")),
      loadLightmaps(config, renderer, ["archive"]),
      loadEnvironment(config, renderer),
      // Labels are drawn with the page's own typeface.
      document.fonts?.load('500 30px "DM Mono"').catch(() => {}),
    ]);
    if (environment) {
      scene.environment = environment.texture;
      scene.environmentIntensity = environment.intensity;
    }
    const room = gltf.scene;
    scene.add(room);
    const cache = new Map();
    room.traverse((object) => {
      if (!object.isMesh) return;
      const owner = `${object.name} ${object.parent?.name ?? ""}`;
      if (owner.includes("Archive_Structure")) object.material = withLightmap(config, object.material, lightmaps.archive, cache);
      // Only the archive is in sight: the room itself is left undrawn.
      else if (owner.includes("Room_Architecture") || /LUZ_ZONA/.test(object.material.name)) object.visible = false;
    });
    const drawers = findDrawers(room, config, specialDrawers.filter((d) => d.kind === "projects"));
    const { offsetData, offsetTexture } = batchDrawers({ room, drawers, config, lightmap: lightmaps.archive });
    drawer = drawers.find((d) => d.special);
    drawer.offset = travel;
    drawer.node.position.z = drawer.closedZ + travel;
    offsetData[drawer.index] = travel;
    offsetTexture.needsUpdate = true;
    addDrawerLabels(drawers);
    folders = buildFolders(projects);
    drawer.node.add(folders.group);
    ready = true;
    resize();
    await renderer.compileAsync(scene, camera);
    const returning = projects.findIndex((p) => p.slug === params.get("carpeta"));
    if (returning >= 0 && !reduced.matches) giveBack(returning, folders.openAt(returning));
    else if (returning >= 0) history.replaceState(null, "", location.pathname);
    if (links.includes(document.activeElement)) hover(links.indexOf(document.activeElement));
    invalidate();
    requestAnimationFrame(() => document.body.classList.add("has-drawer"));
  } catch (error) {
    ready = false; // the list is the portfolio too
    console.warn("Drawer could not initialize:", error instanceof Error ? error.message : "unknown error");
  }
}
if (params.has("debug"))
  window.__portfolio = {
    get state() {
      return { ready, hovered, out: folders?.out ?? null, going: going?.url ?? null, left: Boolean(going?.left) };
    },
    /** Where a project's folder is on the screen. */
    folder(index) {
      return folders.screenOf(index, camera);
    },
  };
start();
