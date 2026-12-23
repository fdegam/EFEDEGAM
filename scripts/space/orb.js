import * as THREE from "three";
import { createLiquid } from "./liquid.js";

/**
 * The entrance: the ball of liquid glass that also floats above the head of
 * the Modulor (liquid.js), here tiny and shining in blue, with its orbits
 * and a cloud of electrons — points on great circles in fourteen planes —
 * passing behind and in front of it. Held down, it beats faster and harder;
 * after HOLD seconds it bursts, while the construction wave (reveal.js) is
 * born where it stood: drawer 023.
 *
 * The glass is drawn by a small WebGL canvas of its own and copied to the 2D
 * one, that adds the light. Without it (no second context), a nucleus of
 * points takes its place. Time is real time, not frames.
 */
const HOLD = 1.2; // seconds to open
const BURST = 0.9; // seconds the burst lasts on screen
const REACH = 42; // pixels from the centre to the outermost orbit
const GLASS = 0.57; // radius of the glass, of REACH
const VIEW = 130; // half the side of the glass's canvas, in pixels: room for its fins

/** The blue glass, in its own canvas; null where there cannot be one. */
function createGlass() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
  } catch {
    return null;
  }
  const canvas = renderer.domElement;
  renderer.setPixelRatio(Math.min(3, (devicePixelRatio || 1) * 2)); // tiny: twice as sharp
  renderer.setSize(VIEW * 2, VIEW * 2, false);
  const night = new THREE.DataTexture(new Uint8Array([20, 44, 96, 255]), 1, 1);
  night.needsUpdate = true;
  const liquid = createLiquid(
    { uRoom: { value: night }, uWash: { value: 0 } },
    { radius: 1, ball: GLASS, detail: 20, thread: 0.0085, blue: true },
  );
  const { ball, orbits, uniforms } = liquid;
  uniforms.uShow.value = 1;
  renderer.getDrawingBufferSize(uniforms.uRes.value);
  orbits.children.forEach((o) => (o.userData.uGrow.value = 1));
  const scene = new THREE.Scene();
  scene.add(ball, orbits);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
  camera.position.z = VIEW / REACH / Math.tan(Math.PI / 12);
  let ready = false,
    gone = false;
  renderer
    .compileAsync(scene, camera)
    .then(() => (ready = true))
    .catch(() => {});
  return {
    canvas,
    get ready() {
      return ready && !gone && !renderer.getContext().isContextLost();
    },
    draw(dt, { swell, shine, show, threads, ...mood }) {
      liquid.update(dt, dt, mood);
      ball.scale.setScalar(GLASS * swell);
      uniforms.uBlue.value = shine;
      uniforms.uShow.value = show;
      orbits.visible = threads;
      renderer.render(scene, camera);
    },
    dispose() {
      if (gone) return;
      gone = true;
      scene.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      night.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const gauss = () => {
  let u = 0;
  for (let i = 0; i < 6; i++) u += rnd();
  return (u - 3) / 1.4;
};
const unit = () => {
  let x, y, z, d;
  do {
    x = rnd() * 2 - 1;
    y = rnd() * 2 - 1;
    z = rnd() * 2 - 1;
    d = x * x + y * y + z * z;
  } while (d > 1 || d < 1e-4);
  d = Math.sqrt(d);
  return [x / d, y / d, z / d];
};
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

function particles() {
  const P = [];
  for (let i = 0; i < 1100; i++) {
    const [x, y, z] = unit();
    const r = Math.pow(rnd(), 1.8) * 0.32;
    P.push({ kind: 0, x: x * r, y: y * r, z: z * r, ph: rnd() * 6.28, sp: 0.5 + rnd(), b: 0.7 + rnd() * 0.3 });
  }
  const planes = Array.from({ length: 14 }, () => {
    const n = unit();
    const a = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = cross(n, a);
    const ul = Math.hypot(...u);
    const U = u.map((v) => v / ul);
    return { U, V: cross(n, U), r: 0.55 + rnd() * 0.4, sp: (0.6 + rnd() * 0.8) * (rnd() < 0.5 ? -1 : 1) };
  });
  for (let i = 0; i < 1700; i++) {
    const pl = planes[i % planes.length];
    const r = pl.r + gauss() * 0.035;
    // Outside the glass, when there is one: `wide`.
    P.push({ kind: 1, pl, r, wide: 0.42 + r * 0.6, ph: rnd() * 6.28, sp: pl.sp * (0.9 + rnd() * 0.2), b: 0.35 + rnd() * 0.5 });
  }
  for (let i = 0; i < 900; i++) {
    const [x, y, z] = unit();
    const r = Math.cbrt(rnd());
    P.push({ kind: 2, x: x * r, y: y * r, z: z * r, ph: rnd() * 6.28, sp: 0.3 + rnd(), b: 0.12 + rnd() * 0.25 });
  }
  for (const p of P) {
    p.dir = Math.atan2(gauss(), gauss());
    p.v = 0.6 + rnd() * 1.4;
  }
  return P;
}

/**
 * The glass is prepared once the room is ready, never competing with it: for
 * some tenths of a second the nucleus is made of points, and it is born there.
 * @param canvas  a full-screen canvas over the loader
 */
export function createOrb(canvas) {
  let onOpen, onHold, onArmed;
  let glass = null,
    formed = 0; // seconds since the glass took the place of the nucleus
  const g = canvas.getContext("2d");
  const P = particles();
  let x0 = 0,
    y0 = 0,
    w = 0,
    h = 0;
  let holding = false,
    held = 0, // seconds held (decays when released)
    pressAt = 0,
    timer = 0,
    heldAtPress = 0,
    waits = null, // () => whether, once charged, it opens on release
    armed = false,
    burstAt = -1, // < 0 until it bursts, then seconds since
    clock = 0,
    turn = 0,
    phase = 0,
    last = 0,
    frame = 0,
    running = false;

  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    w = innerWidth;
    h = innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(dt) {
    g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, w, h);
    const burst = burstAt >= 0 ? burstAt : 0;
    const k = Math.min(1, held / HOLD);
    const amp = 0.03 + 0.22 * k * k;
    const pulse = 1 + amp * Math.sin(phase);
    const R = 34 * pulse * (1 - 0.18 * k);
    const solid = !!glass?.ready;
    // Charged, it trembles until it is let go.
    const cx = x0 + (armed ? Math.sin(clock * 11) * 0.9 : 0),
      cy = y0 + (armed ? Math.cos(clock * 13.7) * 0.9 : 0);
    g.globalCompositeOperation = "lighter";
    if (burst < 0.25) {
      const hr = R * (3.2 + 1.4 * k) * (burst ? 1 + burst * 8 : 1);
      const ha = (0.3 + 0.35 * k) * (burst ? 1 - burst * 4 : 1);
      const halo = g.createRadialGradient(cx, cy, 0, cx, cy, hr);
      halo.addColorStop(0, `rgba(150,196,255,${ha})`);
      halo.addColorStop(0.4, `rgba(110,168,255,${ha * 0.4})`);
      halo.addColorStop(1, "rgba(90,150,255,0)");
      g.fillStyle = halo;
      g.beginPath();
      g.arc(cx, cy, hr, 0, 6.283);
      g.fill();
    }
    const cr = Math.cos(turn),
      sr = Math.sin(turn),
      cx2 = Math.cos(0.4),
      sx2 = Math.sin(0.4);
    const points = (front) => {
    for (const p of P) {
      if (solid && p.kind === 0 && formed > 0.5) continue; // the glass is the nucleus
      let x, y, z;
      if (p.kind === 1) {
        const a = p.ph + clock * p.sp * 1.6,
          r = solid ? p.r + (p.wide - p.r) * Math.min(1, formed * 1.5) : p.r,
          ca = Math.cos(a) * r,
          sa = Math.sin(a) * r;
        x = p.pl.U[0] * ca + p.pl.V[0] * sa;
        y = p.pl.U[1] * ca + p.pl.V[1] * sa;
        z = p.pl.U[2] * ca + p.pl.V[2] * sa;
      } else {
        const j = p.kind ? 0.05 : 0.03;
        x = p.x + Math.sin(clock * 2.1 * p.sp + p.ph) * j;
        y = p.y + Math.cos(clock * 1.7 * p.sp + p.ph * 1.3) * j;
        z = p.z + Math.sin(clock * 1.3 * p.sp + p.ph * 0.7) * j;
      }
      [x, z] = [x * cr + z * sr, -x * sr + z * cr];
      [y, z] = [y * cx2 - z * sx2, y * sx2 + z * cx2];
      if (solid && z > 0 !== front) continue;
      // Over the glass they are few and faint: it must be seen.
      const over = solid && !burst && front && x * x + y * y < 0.36;
      if (over && p.v < 1.35) continue;
      let px = cx + x * R * 1.25,
        py = cy + y * R * 1.25;
      let a = p.b * (0.65 + 0.35 * (z + 1) / 2) * (0.8 + 0.6 * k);
      let size = p.kind === 0 ? 1.1 : 0.9;
      if (burst) {
        const d = burst * burst * 900 * p.v + burst * 260 * p.v;
        const dx = x || Math.cos(p.dir),
          dy = y || Math.sin(p.dir);
        const len = Math.hypot(dx, dy) || 1;
        px += (dx / len) * d;
        py += (dy / len) * d;
        a *= Math.max(0, 1 - burst * 1.6);
        size *= 1 + burst * 2;
      }
      if (a <= 0.01) continue;
      g.fillStyle = `rgba(214,232,255,${Math.min(1, a)})`;
      g.fillRect(px - size / 2, py - size / 2, size, size);
    }
    };
    points(false);
    if (solid) {
      // Behind it, half of the electrons; in front, the other half. In the
      // burst its fins are rays, and it comes apart in the flash; its orbits
      // go out at once: no circle ever flies out (the owner's wish).
      if (burst < 0.2) {
        const gone = burst / 0.2;
        glass.draw(dt, {
          swell: pulse * (1 - 0.1 * k) * Math.sin(Math.min(1, formed * 1.5) * 1.5708),
          shine: 1 + 0.5 * k,
          show: (1 - gone) * (1 - 0.4 * gone),
          threads: !burst && formed > 0.5,
          fury: burst ? 1.5 : 0.5 * k * k,
          stir: k,
        });
        const side = VIEW * (1 + gone * 1.4);
        // It comes apart into light.
        g.globalCompositeOperation = burst ? "lighter" : "source-over";
        g.drawImage(glass.canvas, cx - side, cy - side, side * 2, side * 2);
        g.globalCompositeOperation = "lighter";
      }
      points(true);
    }
    if (burst) {
      // A flash where the sphere was; no ring: the wave is the room's own.
      const flash = Math.exp(-burst * 9);
      const fr = g.createRadialGradient(cx, cy, 0, cx, cy, 420);
      fr.addColorStop(0, `rgba(230,240,255,${flash})`);
      fr.addColorStop(1, "rgba(188,216,255,0)");
      g.fillStyle = fr;
      g.fillRect(0, 0, w, h);
    }
    g.globalCompositeOperation = "source-over";
  }

  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, Math.max(0, now - (last || now)) / 1000); // smooth on a slow frame
    last = now;
    if (burstAt < 0) {
      // While held, the clock decides (not the frames): exactly HOLD.
      // (A frame's time can be a little earlier than the press: never below 0.)
      held = armed ? HOLD : holding ? heldAtPress + Math.max(0, now - pressAt) / 1000 : Math.max(0, held - dt * 1.5);
      if (held >= HOLD) charged();
    } else burstAt += dt;
    if (glass?.ready) formed += dt;
    const k = Math.min(1, held / HOLD);
    onHold?.(burstAt >= 0 ? 0 : k);
    // Faster and deeper beats, faster particles, as the hold goes on.
    phase += dt * 6.283 * (0.8 + 4.5 * k * k);
    clock += dt * (1 + 4 * k);
    turn += dt * 0.35;
    draw(dt);
    if (burstAt > BURST) {
      stop();
      glass?.dispose();
      canvas.hidden = true;
      return;
    }
    if (running) frame = requestAnimationFrame(tick);
  }
  /** Held for HOLD: it opens, or waits for the finger to lift. */
  function charged() {
    held = HOLD;
    if (armed || burstAt >= 0) return;
    if (!waits?.()) return open();
    armed = true;
    onArmed?.();
  }
  /** The burst: once, the moment the hold reaches HOLD. */
  function open() {
    if (burstAt >= 0) return;
    clearTimeout(timer);
    armed = false;
    held = HOLD;
    burstAt = 1e-4; // seconds since the burst, in real time
    onOpen?.();
  }
  function stop() {
    running = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }
  addEventListener("resize", () => running && resize());

  return {
    /**
     * onOpen: called once, the moment the sphere bursts; onHold: with the
     * hold share (0–1) every frame, for sound; onArmed: when it is charged
     * and waits to be released.
     */
    listen(calls) {
      ({ onOpen, onHold, onArmed } = calls);
    },
    /** Shows the sphere centred on (x, y), in CSS pixels. */
    show(x, y) {
      x0 = x;
      y0 = y;
      resize();
      canvas.hidden = false;
      if (!running) {
        running = true;
        setTimeout(() => burstAt < 0 && (glass ??= createGlass()), 120);
        last = 0;
        frame = requestAnimationFrame(tick);
      }
    },
    moveTo(x, y) {
      x0 = x;
      y0 = y;
    },
    /**
     * @param down     pressed or released
     * @param options  `waits()`: asked once charged; true to open on release.
     *                 `lost`: the press was cancelled, not released: if it was
     *                 charged, it stays so until the next release.
     */
    hold(down, options = {}) {
      if (burstAt >= 0) return;
      if (armed) {
        if (!down && !options.lost) open();
        return;
      }
      if (down === holding) return;
      const now = performance.now();
      if (down) {
        holding = true;
        waits = options.waits;
        pressAt = now;
        heldAtPress = held;
        // A timer, not the frames, decides: it opens at exactly HOLD even
        // if the page draws slowly.
        clearTimeout(timer);
        timer = setTimeout(() => holding && charged(), (HOLD - heldAtPress) * 1000);
      } else {
        held = heldAtPress + (now - pressAt) / 1000;
        holding = false;
        clearTimeout(timer);
        if (held >= HOLD) open();
      }
    },
    dispose() {
      stop();
      glass?.dispose();
    },
    get armed() {
      return armed;
    },
    get holding() {
      return holding;
    },
    get held() {
      return held;
    },
    get opened() {
      return burstAt >= 0;
    },
  };
}
