import * as THREE from "../../vendor/three/build/three.module.min.js";
import { ringOfPanels } from "./panels.js";
import { pointsOf } from "./bottle-points.js";

/**
 * The bottle of mead, raised from the project's own elevation: its outline
 * and the printed label at full size, in points of light and ink like the
 * Modulor (bottle-points.js). The mead inside keeps its volume: it finds its
 * level when the bottle is tilted, late and swaying.
 * Drag to turn it, or by the neck to tilt it; press it to go through the cup on
 * its label into the monastery (walk.js) or, where that can't be, to come
 * close, and again to step back. Once it has taken shape, the project's panels come out from behind it
 * (panels.js): drag them round, and press one to see it whole.
 */

// The outline, measured on the elevation: [height, radius]; the body's radius is 1.
const PX = 257,
  MID = 1060;
const OUTLINE = [
  [128, 98], [150, 100], [178, 107], [195, 108], [205, 104], [213, 98.5], [232, 98.5], [255, 100.5], [280, 104],
  [330, 110.5], [380, 117.5], [430, 124.5], [480, 131], [530, 137], [570, 140], [615, 140], [655, 139], [682, 141],
  [706, 147], [730, 158], [755, 173.5], [780, 191.5], [805, 211], [830, 227.5], [855, 241], [880, 250], [905, 256.5],
  [930, 260.5], [955, 262], [984, 262], [1000, 260], [1012, 257.4], [1040, 257], [1200, 257], [1400, 257], [1600, 257],
  [1780, 257], [1802, 257.4], [1816, 260], [1830, 263], [1860, 264.5], [1905, 264.5], [1938, 261], [1965, 253],
  [1986, 239], [2001, 217], [2008, 188], [2008, 150], [2000, 105], [1994, 50], [1992, 0],
].map(([y, r]) => [(MID - y) / PX, r / PX]);
const TOP = OUTLINE[0][0];
const BOTTOM = (MID - 2008) / PX;
const MEAD = (MID - 442) / PX; // where the mead reaches in the neck
const LABEL = { y: (MID - 1426) / PX, height: 762 / PX, angle: 322 / PX };
const FRONT = 0.05; // seen from slightly above
// The sky in the nearer cup on the label.
const SKY = { angle: (0.61 - 0.5) * LABEL.angle, y: LABEL.y + (0.5 - 0.52) * LABEL.height, height: LABEL.height * 0.09 };

/** The outline as smooth points, base to mouth. */
function smoothOutline() {
  const curve = new THREE.CatmullRomCurve3(
    OUTLINE.map(([y, r]) => new THREE.Vector3(r, y, 0)),
    false,
    "centripetal",
  );
  return curve.getPoints(620).map((p) => new THREE.Vector2(Math.max(p.x, 0), p.y)).reverse();
}
/** A crown cap: twenty-one teeth. */
function crownCap() {
  const rings = [
    [80, 0, 0], [80, 60, 0], [81.5, 82, 0], [85, 93, 0], [91, 100, 0.0], [99, 103.5, 0.012], [108, 105, 0.03],
    [118, 107, 0.05], [127, 109.5, 0.066], [132, 110.5, 0.07], [131, 104, 0.06],
  ];
  const around = 21 * 14,
    position = [],
    index = [];
  for (const [y, r, depth] of rings)
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2;
      const tooth = Math.abs(Math.cos((a * 21) / 2)) ** 1.5; // sharp valleys, round crests
      const radius = r / PX - depth * (1 - tooth);
      position.push(Math.sin(a) * radius, (MID - y) / PX, Math.cos(a) * radius);
    }
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < around; i++) {
      const a = j * (around + 1) + i,
        b = a + around + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Where the level is for a tilt, so that the mead is always the same amount.
 * `up` is the vertical seen from the bottle.
 */
function levels(points) {
  const slices = [],
    step = (TOP - BOTTOM) / 90,
    inside = points.filter((p, i) => i % 3 === 0 && p.x > 0);
  for (let y = BOTTOM + step / 2; y < TOP; y += step) {
    let nearest = inside[0];
    for (const p of inside) if (Math.abs(p.y - y) < Math.abs(nearest.y - y) || (Math.abs(p.y - y) < step / 3 && p.x > nearest.x)) nearest = p;
    slices.push([y, nearest.x * 0.96]);
  }
  const amount = (up, w) => {
    const side = Math.hypot(up.x, up.z);
    let sum = 0;
    for (const [y, r] of slices) {
      const h = w - up.y * y; // the chord of this slice, times `side`
      if (h >= side * r) sum += Math.PI * r * r;
      else if (h > -side * r) {
        const k = h / (side * r);
        sum += r * r * (Math.PI - Math.acos(k) + k * Math.sqrt(1 - k * k));
      }
    }
    return sum;
  };
  const full = amount({ x: 0, y: 1, z: 0 }, MEAD);
  return (up) => {
    let low = -5,
      high = 5;
    for (let i = 0; i < 18; i++) {
      const w = (low + high) / 2;
      if (amount(up, w) < full) low = w;
      else high = w;
    }
    return (low + high) / 2;
  };
}

export async function raise(figure) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const canvas = Object.assign(document.createElement("canvas"), { className: "bottle", tabIndex: 0 });
  canvas.setAttribute("role", "application");
  canvas.setAttribute("aria-label", `${figure.querySelector("img").alt} Flechas para girarla, Intro para acercarse.`);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  const label = await new THREE.TextureLoader().loadAsync(figure.dataset.bottle);
  label.anisotropy = renderer.capabilities.getMaxAnisotropy();
  // The figures go to the screen as printed: no conversion.
  label.colorSpace = THREE.NoColorSpace;

  const points = smoothOutline();
  const levelFor = levels(points);
  const bottle = new THREE.Group();
  // The label is paper: it hides what is behind it, and only from the front.
  const paper = new THREE.Mesh(
    new THREE.CylinderGeometry(1.004, 1.004, LABEL.height, 48, 12, true, -LABEL.angle / 2, LABEL.angle),
    new THREE.MeshBasicMaterial({ map: label, alphaTest: 0.5, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 40 }),
  );
  paper.geometry.translate(0, LABEL.y, 0);
  paper.renderOrder = 4;
  bottle.add(paper);
  // Under its points, the print itself: no gaps, and its letters are read.
  const print = new THREE.Mesh(
    paper.geometry,
    new THREE.ShaderMaterial({
      vertexShader: "varying vec2 U; varying float l; void main() { U = uv; l = .5 + .5 * dot(normalize(mat3(modelMatrix) * normal), normalize(vec3(-.62, .42, .66))); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "varying vec2 U; varying float l; uniform sampler2D map; uniform float shown; void main() { vec4 c = texture2D(map, U); gl_FragColor = vec4(c.rgb * mix(.74, 1., l), c.a * shown); }",
      uniforms: { map: { value: label }, shown: { value: reduced.matches ? 1 : 0 } },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 40,
    }),
  );
  print.renderOrder = 4.5;
  bottle.add(print);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 3),
    new THREE.ShaderMaterial({
      vertexShader: "varying vec2 U; void main() { U = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader:
        "varying vec2 U; uniform float strength; void main() { float d = length(U * vec2(1., 1.)); gl_FragColor = vec4(.10, .09, .07, strength * pow(smoothstep(1., .12, d), 1.7)); }",
      uniforms: { strength: { value: 0.5 } },
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = BOTTOM - 0.02;
  // A simple body to take hold of.
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 5.4, 12), new THREE.MeshBasicMaterial());
  body.position.y = BOTTOM + 2.7;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.9, TOP - BOTTOM - 5.2, 12), body.material);
  neck.position.y = (TOP + BOTTOM + 5.4) / 2;
  const grip = new THREE.Group();
  grip.add(body, neck);
  grip.visible = false;
  bottle.add(grip);
  const links = [...figure.querySelectorAll(".panels a")];
  const ring = ringOfPanels(links, { reduced: () => reduced.matches, anisotropy: label.anisotropy });
  ring.changed = () => invalidate();
  const scene = new THREE.Scene();
  const small = matchMedia("(pointer: coarse)").matches;
  const onPaper = (p, room) => p.z > 0 && Math.abs(Math.atan2(p.x, p.z)) < LABEL.angle / 2 - room && Math.abs(p.y - LABEL.y) < LABEL.height / 2 - room;
  const cloud = pointsOf(
    {
      glass: { geometry: new THREE.LatheGeometry(points, 160), skip: (p) => onPaper(p, 0.02) },
      cap: { geometry: crownCap() },
      label: { geometry: paper.geometry, texture: label, tall: LABEL.height },
      // The mead fills the inside, up to its level.
      mead: { inside: points.filter((p) => p.x > 0).map((p) => [p.y, p.x * 0.93]) },
    },
    small ? 0.5 : 1,
  );
  const { mead, ripple } = cloud.uniforms;
  cloud.uniforms.cup.value.set(SKY.angle, SKY.y, 1, 0);
  cloud.uniforms.come.value = reduced.matches ? 1 : 0;
  cloud.points.renderOrder = 5;
  bottle.add(cloud.points); // they turn with it
  scene.add(shadow, bottle, ring.group);
  const camera = new THREE.PerspectiveCamera(20, 1, 0.5, 60);

  const state = { yaw: reduced.matches ? 0 : -1.25, pitch: FRONT, roll: 0, near: 0, focus: 0, dive: 0, slosh: [0, 0], swirl: 0, stir: 0 };
  const speed = { yaw: 0, pitch: 0, roll: 0, slosh: [0, 0] };
  const goal = { yaw: 0, near: 0, focus: LABEL.y };
  let walk = null, // where the walk is kept, if there is one
    away = false, // walking: here nothing moves
    diving = 0; // into the cup (1), out of it (-1)
  let stirred = false, // the cursor is over it
    held = null,
    settling = true, // turning by itself towards goal.yaw
    visible = false,
    angle = 0, // of the swirl
    phase = 0,
    upright = false,
    lift = 0, // on a phone, the bottle makes room for the panels
    above = 0, // and everywhere, for what is said over it: how much of the height that takes
    clear = 0, // the same, little by little
    frame = 0,
    last = 0;
  const level = new THREE.Vector3(),
    turned = new THREE.Matrix3(),
    tan = Math.tan(THREE.MathUtils.degToRad(10));

  const seen = { roll: 0, pitch: FRONT }; // where the mead last saw the glass

  function resize() {
    const { width, height } = figure.querySelector(".stage-box").getBoundingClientRect();
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio, 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    cloud.uniforms.fine.value = ratio ** 0.75;
    camera.aspect = width / height;
    // Upright, the panels pass below the bottle; else, on both sides of it.
    upright = camera.aspect < 0.95;
    const half = ((upright ? 12.6 : 8.5) * camera.aspect) / 2;
    if (upright) ring.layout({ height: 4.1, y: BOTTOM - 0.55 - 2.05, back: 0, radius: 9, half, behind: false });
    else ring.layout({ height: 6.5, y: 0.05, back: -4.2, radius: 12, half: half * 1.15, behind: true });
    heed();
    invalidate();
  }
  /** What is said over the bottle takes its lines, and some air below them. */
  function heed() {
    const said = figure.querySelector(".stage-walk"),
      box = figure.querySelector(".stage-box").getBoundingClientRect();
    above = said.hidden || !box.height ? 0 : Math.min(0.4, (said.getBoundingClientRect().bottom - box.top + 14) / box.height);
  }
  /** How much height is seen, and where its middle is: the foot stays, and the top backs away if the cap would touch what is said. */
  function view() {
    const room = upright ? lift : 0,
      foot = -4.25 - 4.3 * room,
      whole = Math.max(9.1 + 4.1 * room, (TOP - foot) / (1 - clear));
    return { whole, middle: foot + whole / 2 };
  }
  function invalidate() {
    if (!frame && visible && !away && !document.hidden && !document.querySelector("dialog[open]")) frame = requestAnimationFrame(draw);
  }
  /** Moves everything on by dt; true while something still moves. */
  function advance(dt) {
    if (!held) {
      if (settling) {
        speed.yaw += (-(state.yaw - goal.yaw) * 9 - speed.yaw * 5.4) * dt;
      } else speed.yaw *= Math.exp(-1.5 * dt);
      state.yaw += speed.yaw * dt;
      speed.pitch += (-(state.pitch - FRONT * (1 - goal.near)) * 46 - speed.pitch * 8.5) * dt;
      state.pitch += speed.pitch * dt;
    }
    // Turned fast, it leans as if held by the neck.
    if (!held?.neck) {
      const lean = THREE.MathUtils.clamp(-speed.yaw * 0.03, -0.24, 0.24) * (1 - state.near);
      speed.roll += (-(state.roll - lean) * 46 - speed.roll * 6.5) * dt;
      state.roll += speed.roll * dt;
    }
    // The mead goes along with the glass at first, then falls back and sways.
    const moved = [-(state.roll - seen.roll), state.pitch - seen.pitch];
    Object.assign(seen, { roll: state.roll, pitch: state.pitch });
    angle += speed.yaw * dt;
    state.swirl += (THREE.MathUtils.clamp(Math.abs(speed.yaw) / 9, 0, 1) - state.swirl) * (1 - Math.exp(-2.2 * dt));
    const spun = [Math.cos(angle), Math.sin(angle)];
    for (const i of [0, 1]) {
      speed.slosh[i] += (-state.slosh[i] * 90 - speed.slosh[i] * 1.9 + spun[i] * state.swirl * 26) * dt;
      state.slosh[i] = THREE.MathUtils.clamp(state.slosh[i] + speed.slosh[i] * dt + moved[i] * 0.55, -0.62, 0.62);
    }
    const shaken = Math.min(1, Math.hypot(...speed.slosh) * 0.35);
    state.stir = Math.max(shaken, state.stir * Math.exp(-1.6 * dt));
    phase += 11 * dt;
    const ease = 1 - Math.exp(-6 * dt);
    state.near += (goal.near - state.near) * ease;
    state.focus += (goal.focus * goal.near - state.focus) * ease;
    state.dive = THREE.MathUtils.clamp(state.dive + (diving * dt) / 1.25, 0, 1);
    return (
      (state.dive > 0 && state.dive < 1) ||
      Math.abs(goal.near - state.near) + Math.abs(goal.focus * goal.near - state.focus) > 0.002 ||
      Math.abs(speed.yaw) + Math.abs(speed.pitch) + Math.abs(speed.roll) > 0.004 ||
      Math.abs(speed.slosh[0]) + Math.abs(speed.slosh[1]) + Math.abs(state.slosh[0]) + Math.abs(state.slosh[1]) > 0.004 ||
      state.stir + state.swirl > 0.02
    );
  }
  function place() {
    // Near enough for the label to fill the width.
    const across = 2 * (3.85 * Math.abs(Math.sin(state.roll)) + 1.1);
    const { whole: least, middle } = view();
    const whole = Math.max(least, across / camera.aspect),
      close = Math.max(1.62 / camera.aspect, 2.3);
    const into = state.dive * state.dive * (3 - 2 * state.dive);
    const near = whole * (close / whole) ** state.near;
    // Into the cup: until its sky is all there is.
    const height = near * (Math.min(SKY.height, (SKY.height * 1.7) / camera.aspect) / near) ** into;
    const y = state.focus + middle * (1 - state.near);
    camera.position.set(0, y, height / 2 / tan + state.near);
    camera.updateProjectionMatrix();
    camera.lookAt(0, y, 0);
    camera.updateMatrixWorld();
    bottle.rotation.set(state.pitch, state.yaw, state.roll, "ZXY");
    bottle.updateMatrixWorld();
    level.set(state.slosh[0], 1, state.slosh[1]).normalize();
    level.applyMatrix3(turned.setFromMatrix4(bottle.matrixWorld).transpose());
    mead.value.set(level.x, level.y, level.z, levelFor(level));
    ripple.value.set(state.stir * 0.022, phase, state.swirl * 0.16);
    shadow.material.uniforms.strength.value = 0.5 * THREE.MathUtils.smoothstep(cloud.uniforms.come.value, 0.1, 0.8) * Math.max(0, 1 - (Math.abs(state.pitch - FRONT) + Math.abs(state.roll)) * 1.1);
    ring.place(state.near);
    cloud.uniforms.scale.value = (canvas.height / 2) * camera.projectionMatrix.elements[5];
    cloud.uniforms.burst.value = THREE.MathUtils.smoothstep(state.dive, 0.45, 1);
    paper.visible = print.visible = cloud.uniforms.come.value === 1 && !cloud.uniforms.burst.value;
    // Behind the points that open there is the dark where the walk begins.
    renderer.setClearColor(0x000000, THREE.MathUtils.smoothstep(state.dive, 0.5, 0.8));
    renderer.render(scene, camera);
  }
  function draw(time) {
    frame = 0;
    const dt = Math.min((time - (last || time - 16)) / 1000, 0.05);
    last = time;
    if (step(dt) || held) invalidate();
    else last = 0;
  }
  function step(dt) {
    const passed = dt;
    let still = true,
      moving = ring.advance(dt, goal.near);
    const room = ring.out < 0 ? 0 : 1;
    lift += (room - lift) * (reduced.matches ? 1 : 1 - Math.exp(-3 * dt));
    clear += (above - clear) * (reduced.matches ? 1 : 1 - Math.exp(-3 * dt));
    if (Math.abs(room - lift) + Math.abs(above - clear) > 0.002) moving = true;
    if (reduced.matches) {
      if (!held) state.yaw = settling ? goal.yaw : state.yaw;
      Object.assign(state, { pitch: held ? state.pitch : FRONT, near: goal.near, focus: goal.focus * goal.near });
      Object.assign(state, { roll: held ? state.roll : 0, slosh: [0, 0], stir: 0, swirl: 0 });
      Object.assign(speed, { yaw: 0, pitch: 0, roll: 0, slosh: [0, 0] });
    } else for (; dt > 0; dt -= 0.008) still = !advance(Math.min(dt, 0.008));
    // As the figure in the room, it is alive: it gathers, breathes and calls.
    const { time, come, call, hand } = cloud.uniforms;
    if (reduced.matches) Object.assign(come, { value: 1 }), (call.value = 0);
    else {
      time.value += passed;
      hand.value.z += ((stirred ? 1 : 0) - hand.value.z) * (1 - Math.exp(-(stirred ? 7 : 1.6) * passed));
      come.value = Math.min(1, come.value + passed / 1.9);
      if (come.value === 1) print.material.uniforms.shown.value += (1 - print.material.uniforms.shown.value) * (1 - Math.exp(-3 * passed));
      call.value += ((walk && come.value === 1 && !diving ? 1 : 0) - call.value) * (1 - Math.exp(-2 * passed));
      moving = true;
    }
    place();
    return moving || !still;
  }
  const nearest = (yaw) => Math.round(yaw / (Math.PI * 2)) * Math.PI * 2;
  function approach(on, y = LABEL.y) {
    if (diving > 0) return;
    if (on && walk) import("./walk.js").then(({ prepare }) => prepare(walk)).catch(() => {});
    goal.near = on ? 1 : 0;
    canvas.classList.toggle("is-near", on);
    if (on) {
      goal.focus = THREE.MathUtils.clamp(y, BOTTOM + 0.5, TOP - 0.3);
      const front = nearest(state.yaw);
      // Pressing the label brings it to the front.
      if (Math.abs(state.yaw - front) < 1.3 && Math.abs(goal.focus - LABEL.y) < LABEL.height / 2 + 0.1) {
        goal.yaw = front;
        settling = true;
      }
    }
    invalidate();
  }

  const canEnter = () => !!walk && !reduced.matches && "DecompressionStream" in window;
  /** Through the cup on the label, into the monastery; and back out of it. */
  async function enter() {
    if (diving > 0) return;
    diving = 1;
    Object.assign(goal, { near: 1, yaw: nearest(state.yaw) - SKY.angle, focus: SKY.y });
    settling = true;
    invalidate();
    try {
      const [{ prepare, enter: walkIn }] = await Promise.all([import("./walk.js"), new Promise((done) => setTimeout(done, 1050))]);
      await prepare(walk);
      const left = walkIn(walk);
      setTimeout(() => (away = diving > 0), 700);
      await left;
    } catch {
      walk = null; // it could not be: nothing is promised any more
      invite(false);
    }
    away = false;
    diving = -1;
    last = 0;
    Object.assign(goal, { yaw: nearest(state.yaw), near: walk ? 0 : 1, focus: LABEL.y });
    canvas.focus({ preventScroll: true });
    invalidate();
  }

  const ray = new THREE.Raycaster(),
    spot = new THREE.Vector2();
  /** What is under the pointer: the bottle, one of the panels or nothing. */
  function under(event) {
    const box = canvas.getBoundingClientRect();
    spot.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    ray.setFromCamera(spot, camera);
    if (goal.near) return { bottle: true };
    const [touched] = ray.intersectObjects(grip.children, false);
    if (touched) return { bottle: true, neck: bottle.worldToLocal(touched.point).y > 1.2 };
    const shown = ring.panels.filter((p) => p.mesh.visible).map((p) => p.mesh);
    const [sheet] = ray.intersectObjects(shown, false);
    return { panel: sheet && ring.panels.find((p) => p.mesh === sheet.object) };
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button || held || diving > 0) return;
    canvas.setPointerCapture(event.pointerId);
    held = { id: event.pointerId, x: event.clientX, y: event.clientY, t: event.timeStamp, far: 0, ...under(event) };
    // The neck tilts it; the body turns it; anywhere else, the panels go round.
    if (held.bottle) {
      settling = false;
      speed.yaw = 0;
    } else {
      Object.assign(ring.move, { held: true, speed: 0, to: null });
    }
    canvas.classList.add("is-held");
    invalidate();
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!held && event.pointerType === "mouse") {
      const { panel, bottle: ours } = under(event);
      canvas.classList.toggle("on-bottle", !!ours && canEnter());
      canvas.classList.toggle("on-panel", !!panel);
      ring.move.pause = !!panel;
      stirred = !!ours;
      cloud.uniforms.hand.value.set(spot.x, spot.y, cloud.uniforms.hand.value.z);
      return;
    }
    if (event.pointerId !== held?.id) return;
    const dx = event.clientX - held.x,
      dy = event.clientY - held.y,
      dt = Math.max((event.timeStamp - held.t) / 1000, 0.004);
    held.far += Math.hypot(dx, dy);
    if (held.far < 6) return;
    if (!held.bottle) {
      const along = (-dx * 2 * tan * camera.position.z) / canvas.clientHeight;
      ring.move.at += along;
      ring.move.speed += (along / dt - ring.move.speed) * 0.4;
      Object.assign(held, { x: event.clientX, y: event.clientY, t: event.timeStamp });
      return invalidate();
    }
    const turn = THREE.MathUtils.lerp(0.0095, 0.0026, state.near);
    if (held.neck) {
      const to = THREE.MathUtils.clamp(state.roll - dx * 0.006, -1.45, 1.45);
      speed.roll += ((to - state.roll) / dt - speed.roll) * 0.4;
      state.roll = to;
    } else {
      state.yaw += dx * turn;
      speed.yaw += ((dx * turn) / dt - speed.yaw) * 0.4;
    }
    if (goal.near) {
      const unit = (2 * tan * camera.position.z) / canvas.clientHeight;
      goal.focus = THREE.MathUtils.clamp(goal.focus + dy * unit, BOTTOM + 0.5, TOP - 0.3);
      state.focus = goal.focus;
    } else {
      const to = THREE.MathUtils.clamp(state.pitch + dy * 0.006, -1.1, 1.2);
      speed.pitch += ((to - state.pitch) / dt - speed.pitch) * 0.4;
      state.pitch = to;
    }
    Object.assign(held, { x: event.clientX, y: event.clientY, t: event.timeStamp });
    invalidate();
  });
  function release(event, cancelled) {
    if (event.pointerId !== held?.id) return;
    const { far, t, bottle: ours, panel } = held;
    held = null;
    canvas.classList.remove("is-held");
    if (!ours) {
      ring.move.held = false;
      if (event.timeStamp - t > 90) ring.move.speed = 0;
      if (!cancelled && far < 6 && panel) panel.link.click();
      return invalidate();
    }
    if (event.timeStamp - t > 90) Object.assign(speed, { yaw: 0, pitch: 0, roll: 0 }); // stopped before letting go
    if (cancelled) return invalidate();
    if (far < 6 && canEnter()) return enter();
    if (far < 6) {
      const r = canvas.getBoundingClientRect();
      const up = 0.5 - (event.clientY - r.top) / r.height;
      approach(!goal.near, state.focus + up * 2 * tan * camera.position.z);
    }
    invalidate();
  }
  canvas.addEventListener("pointerup", (event) => release(event, false));
  canvas.addEventListener("pointerleave", () => (stirred = false));
  canvas.addEventListener("pointercancel", (event) => release(event, true));
  canvas.addEventListener("keydown", (event) => {
    const turn = { ArrowLeft: -0.35, ArrowRight: 0.35 }[event.key];
    const move = { ArrowUp: 0.4, ArrowDown: -0.4 }[event.key];
    if (turn) {
      goal.yaw = (settling ? goal.yaw : state.yaw) + turn;
      settling = true;
    } else if (move && goal.near) goal.focus = THREE.MathUtils.clamp(goal.focus + move, BOTTOM + 0.5, TOP - 0.3);
    else if (event.key === "Enter" || event.key === " ") canEnter() ? enter() : approach(!goal.near);
    else if (event.key === "Escape" && goal.near) approach(false);
    else return;
    event.preventDefault();
    invalidate();
  });
  canvas.addEventListener("webglcontextlost", () => {
    figure.classList.remove("is-raised");
    figure.classList.add("is-flat");
    canvas.remove();
  });
  // A sideways swipe on the trackpad also takes the panels round.
  canvas.addEventListener(
    "wheel",
    (event) => {
      if (goal.near || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      Object.assign(ring.move, { at: ring.move.at + event.deltaX * 0.01, to: null });
      invalidate();
    },
    { passive: false },
  );
  // From the keyboard, the panel in turn comes to the front, marked.
  links.forEach((link, i) => {
    link.addEventListener("focus", () => {
      if (!link.matches(":focus-visible")) return;
      if (goal.near) approach(false);
      ring.pick(i);
      ring.bring(i);
      ring.move.pause = true;
      invalidate();
    });
    link.addEventListener("blur", () => {
      ring.pick(-1);
      ring.move.pause = false;
      invalidate();
    });
  });
  document.addEventListener("close", () => ((last = 0), invalidate()), true); // back from a panel seen whole
  document.addEventListener("visibilitychange", () => ((last = 0), invalidate()));

  // If it took so long that its picture is already there, it does not form again.
  if (getComputedStyle(figure.querySelector(".stage-box img")).visibility === "visible") {
    cloud.uniforms.come.value = print.material.uniforms.shown.value = 1;
    state.yaw = 0;
  }
  figure.querySelector(".stage-box").append(canvas);
  new ResizeObserver(resize).observe(figure.querySelector(".stage-box"));
  resize();
  place();
  figure.classList.add("is-raised");
  // The first room of the walk comes while the bottle is looked at, so that
  // pressing it enters at once; if data is to be saved, only on touching it.
  const ahead = (little) => walk && canEnter() && import("./walk.js").then(({ prepare }) => prepare(walk, little)).catch(() => {});
  // On a phone, only what the view from the air needs, until the bottle is touched.
  if (!navigator.connection?.saveData) setTimeout(() => (window.requestIdleCallback ?? setTimeout)(() => ahead(matchMedia("(pointer: coarse)").matches)), 2500);
  canvas.addEventListener("pointerdown", () => ahead(false), { once: true });
  // It only opens, and is only spoken of, if the walk is there.
  const says = canvas.getAttribute("aria-label");
  function invite(on) {
    figure.querySelector(".stage-walk").hidden = !on;
    figure.querySelector(".stage-near").hidden = on;
    canvas.setAttribute("aria-label", on ? says.replace("Intro para acercarse", "Intro para entrar en el monasterio") : says);
  }
  if (figure.dataset.walk && !reduced.matches && "DecompressionStream" in window)
    fetch(`${figure.dataset.walk}paseo.json`, { method: "HEAD" }).then(
      ({ ok }) => {
        if (!ok) return;
        walk = figure.dataset.walk;
        invite(true);
        heed();
        invalidate();
      },
      () => {},
    );
  let waiting = 0;
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      last = 0;
      if (!visible && goal.near) {
        approach(false);
        Object.assign(state, { near: 0, focus: 0 });
      }
      invalidate();
      // The bottle first, alone; as soon as it has taken shape, the panels.
      if (visible) waiting ||= setTimeout(() => (ring.comeOut(), invalidate()), reduced.matches ? 1000 : 1700);
    },
    { threshold: 0.25 },
  ).observe(canvas);
  if (new URLSearchParams(location.search).has("debug")) {
    const show = (values) => (Object.assign(state, values), (goal.near = state.near), (goal.focus = state.focus || LABEL.y), place());
    window.__bottle = { enter, under, state, goal, speed, show, step, advance, place, approach, canvas, ring, camera, mead: mead.value, cap: () => canvas.getBoundingClientRect().top + ((1 - new THREE.Vector3(0, TOP, 0).project(camera).y) / 2) * canvas.clientHeight };
  }
}
