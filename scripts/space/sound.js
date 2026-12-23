/**
 * The room's sound, synthesised with Web Audio: no files, no downloads.
 *
 * - the fluorescent hum (100 Hz and harmonics of the 50 Hz mains, a faint
 *   hiss), always there, following how many tubes are on;
 * - tubes: starter clicks and buzz when they come on, fail or go out;
 * - the «Ctrl» key's mechanical click;
 * - drawers: ball-bearing runners while they move, a padded knock on closing;
 * - the construction: a soft, cold sweep following the wave;
 * - the title: heavy liquid that runs in, drips and closes (mercury.js);
 * - the ivy: leaves rustling, then a whole forest out of hand;
 * - ACERVO: pages torn and beaten by the air, and an earthquake;
 *   (these two have their own channel, which grows louder as they do)
 * - the person of light: suspended particles, a faint airy shimmer that
 *   grows as you approach and when the pointer stirs it.
 *
 * Browsers only allow sound after a gesture: the context is created at once
 * (it may already run for returning visitors) and resumed on the first
 * pointer or key press. The visitor can mute it; the choice is remembered.
 */
const STORE = "efedegam-sound";
// Every voice is written very soft (the loudest, near -35 dB): this brings
// the whole room to the level of any other page. See the limiter below.
const LOUD = 9;
// The two drawers that get out of hand: from a contained start to the
// loudest thing in the room, in dB for how far they have gone (0–1).
const WILD = [-19, 5];
const wildGain = (k) => Math.pow(10, (WILD[0] + (WILD[1] - WILD[0]) * k) / 20);

function readMuted() {
  try {
    return localStorage.getItem(STORE) === "off";
  } catch {
    return false;
  }
}
function writeMuted(muted) {
  try {
    localStorage.setItem(STORE, muted ? "off" : "on");
  } catch {
    /* private mode: the choice lasts for this visit only */
  }
}

export function createSound() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  let muted = readMuted();
  let ctx = null;
  let master, keyboard, wild, forest, hum, hiss, slide, slideFilter, particles, particlesFilter;
  let noise = null;
  let lastPower = 0; // silent until the room opens (app.js sets it)
  let chargeVoice = null,
    servoVoice = null;
  let creakAt = 0; // audio time of the next branch
  const listeners = new Set();

  function build() {
    if (ctx || !AudioContext) return;
    // iPhone and iPad: sound made by a page is silenced by the mute switch
    // unless the page says that it plays media. There is a mute key on screen.
    try {
      if (navigator.audioSession) navigator.audioSession.type = "playback";
    } catch {
      /* not supported */
    }
    try {
      ctx = new AudioContext();
    } catch {
      ctx = null;
      return;
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : LOUD;
    const out = ctx.createDynamicsCompressor();
    // A limiter: loud moments (the burst, sixty tubes at once) never clip.
    out.threshold.value = -10;
    out.knee.value = 8;
    out.ratio.value = 12;
    out.attack.value = 0.002;
    out.release.value = 0.18;
    // What is too quick for it (a thud's first millisecond) is rounded off.
    const round = ctx.createWaveShaper();
    round.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = i / 1024 - 1,
        over = Math.abs(x) - 0.6;
      return over <= 0 ? x : Math.sign(x) * (0.6 + 0.32 * Math.tanh(over / 0.32));
    });
    master.connect(out).connect(round).connect(ctx.destination);
    // The keys have their own way out: the click that mutes is still heard.
    keyboard = ctx.createGain();
    keyboard.gain.value = 0.42 * LOUD;
    keyboard.connect(out);
    wild = ctx.createGain();
    wild.gain.value = wildGain(0);
    wild.connect(master);

    // White noise, reused by every noisy voice.
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Hum: 100 Hz with weaker harmonics, slightly unsteady, plus hiss.
    hum = ctx.createGain();
    hum.gain.value = 0;
    hum.connect(master);
    [
      // Small speakers give nothing under 300 Hz: they hear the harmonics.
      [100, 0.4, "sine"],
      [200, 0.24, "sine"],
      [400, 0.09, "sine"],
      [600, 0.045, "sine"],
      [100, 0.1, "sawtooth"],
    ].forEach(([f, g, type]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const gain = ctx.createGain();
      gain.gain.value = g;
      if (type === "sawtooth") {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 1400;
        o.connect(lp).connect(gain);
      } else o.connect(gain);
      gain.connect(hum);
      o.start();
    });
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 0.31;
    const wobbleDepth = ctx.createGain();
    wobbleDepth.gain.value = 0.001;
    wobble.connect(wobbleDepth).connect(hum.gain);
    wobble.start();
    hiss = ctx.createGain();
    hiss.gain.value = 0;
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = "bandpass";
    hissFilter.frequency.value = 5200;
    hissFilter.Q.value = 0.6;
    loop().connect(hissFilter).connect(hiss).connect(master);

    // Drawer runners: filtered noise whose level follows the speed.
    slide = ctx.createGain();
    slide.gain.value = 0;
    slideFilter = ctx.createBiquadFilter();
    slideFilter.type = "bandpass";
    slideFilter.frequency.value = 700;
    slideFilter.Q.value = 1.4;
    const rattle = ctx.createGain();
    rattle.gain.value = 0.6;
    const rattleLfo = ctx.createOscillator();
    rattleLfo.type = "square";
    rattleLfo.frequency.value = 23;
    const rattleDepth = ctx.createGain();
    rattleDepth.gain.value = 0.35;
    rattleLfo.connect(rattleDepth).connect(rattle.gain);
    rattleLfo.start();
    loop().connect(slideFilter).connect(rattle).connect(slide).connect(master);

    // Suspended particles: a high, airy bed (grains are added on top).
    particles = ctx.createGain();
    particles.gain.value = 0;
    particlesFilter = ctx.createBiquadFilter();
    particlesFilter.type = "bandpass";
    particlesFilter.frequency.value = 7000;
    particlesFilter.Q.value = 1.8;
    loop().connect(particlesFilter).connect(particles).connect(master);

    setPower(lastPower, true);
    ctx.addEventListener?.("statechange", playIntro);
    listeners.forEach((fn) => fn());
  }
  function loop() {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    source.loopStart = Math.random();
    source.start(0, Math.random() * 1.5);
    return source;
  }
  const live = () => ctx && ctx.state === "running" && !muted;

  /** A short filtered noise burst. */
  function burst(when, { freq = 3000, q = 1, gain = 0.1, length = 0.012, type = "bandpass", to = master }) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(gain, when + 0.002);
    env.gain.exponentialRampToValueAtTime(1e-4, when + length);
    source.connect(filter).connect(env).connect(to);
    source.start(when, Math.random() * 1.5, length + 0.05);
  }
  /** A decaying tone (ballast ping, glints). */
  function tone(when, { freq, gain = 0.05, length = 0.06, type = "sine", to = master }) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(gain, when + 0.003);
    env.gain.exponentialRampToValueAtTime(1e-4, when + length);
    o.connect(env).connect(to);
    o.start(when);
    o.stop(when + length + 0.05);
  }
  /** One tube's starter: a click, a short buzz and sometimes a ping. */
  function tubeClick(when, strength = 1, to = master) {
    burst(when, { freq: 2600, q: 0.8, gain: 0.09 * strength, length: 0.014, to });
    tone(when, { freq: 100, type: "sawtooth", gain: 0.035 * strength, length: 0.09, to });
    if (Math.random() < 0.4)
      tone(when + 0.004, { freq: 3200 + Math.random() * 1600, gain: 0.012 * strength, length: 0.05, to });
  }

  /**
   * The bed under the leaves while the ivy spreads: foliage in gusts and,
   * from below, a dark drone that climbs. Built once, silent until then.
   */
  function growForest() {
    const foliage = ctx.createGain(),
      drone = ctx.createGain(),
      band = ctx.createBiquadFilter(),
      dark = ctx.createBiquadFilter();
    foliage.gain.value = drone.gain.value = 0;
    band.type = "bandpass";
    band.frequency.value = 900;
    band.Q.value = 0.5;
    const gusts = ctx.createGain();
    gusts.gain.value = 0.7;
    for (const [pace, depth] of [[0.9, 0.18], [2.3, 0.12]]) {
      const lfo = ctx.createOscillator(),
        amount = ctx.createGain();
      lfo.frequency.value = pace;
      amount.gain.value = depth;
      lfo.connect(amount).connect(gusts.gain);
      lfo.start();
    }
    loop().connect(band).connect(gusts).connect(foliage).connect(wild);
    dark.type = "lowpass";
    dark.frequency.value = 160;
    const strings = [49, 49.6, 73.8, 98.7].map((freq) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = freq;
      o.connect(dark);
      o.start();
      return { o, freq };
    });
    dark.connect(drone).connect(wild);
    return { foliage, drone, band, dark, strings };
  }
  /** A branch giving way: wood that sticks and slips, faster and faster. */
  function creak(when, force) {
    const pitch = 260 + Math.random() * 420;
    let at = when,
      gap = 0.05 + Math.random() * 0.03;
    for (let i = 0; i < 9 && gap > 0.006; i++, at += gap, gap *= 0.78)
      burst(at, { freq: pitch * (1 + i * 0.05), q: 7, gain: 0.16 * force * (0.4 + i * 0.07), length: 0.03, to: wild });
    if (Math.random() < 0.4 * force) burst(at, { freq: 1500, q: 0.7, gain: 0.12 * force, length: 0.05, to: wild }); // and snaps
  }

  /**
   * One stroke of a mechanical key. Down: the click of the contact and, when
   * the cap reaches the bottom (as seen in keys.js), the «tock» of the
   * plastic on its plate. Up: the cap against its stop, lighter and higher.
   */
  function stroke(down) {
    const t = ctx.currentTime + 0.002,
      to = keyboard,
      k = 0.94 + Math.random() * 0.12; // no two strokes are the same
    const tick = (when, gain) => {
      burst(when, { freq: 5200 * k, q: 1.1, gain, length: 0.007, to });
      burst(when, { freq: 2700 * k, q: 2.5, gain: gain * 0.7, length: 0.01, to });
    };
    const tock = (when, gain, pitch) => {
      burst(when, { freq: 1500 * pitch, q: 0.9, gain: gain * 1.1, length: 0.022, to });
      burst(when, { freq: 320 * pitch, q: 0.8, gain: gain * 1.5, length: 0.045, type: "lowpass", to });
      for (const [freq, level, length] of [[215, 0.5, 0.05], [560, 0.34, 0.035], [1180, 0.2, 0.024], [2240, 0.09, 0.015]])
        tone(when, { freq: freq * pitch, gain: gain * level, length, to });
    };
    if (down) {
      tick(t, 0.2);
      tock(t + 0.026, 0.3, k);
    } else {
      tock(t + 0.018, 0.13, 1.45 * k);
      tick(t + 0.02, 0.1);
    }
  }

  function setPower(power, instant = false) {
    lastPower = power;
    if (!ctx) return;
    const t = ctx.currentTime;
    const level = 0.0045 * Math.max(0, (power - 0.03) / 0.97);
    hum.gain.setTargetAtTime(level, t, instant ? 0.01 : 0.06);
    hiss.gain.setTargetAtTime(level * 0.8, t, instant ? 0.01 : 0.06);
  }

  function unlock() {
    if (!ctx) build();
    if (ctx && !muted && ctx.state !== "running")
      return ctx.resume().then(playIntro, () => {});
    playIntro();
    return Promise.resolve();
  }
  // On a phone a finger only counts as a gesture when it lifts.
  for (const name of ["pointerdown", "mousedown", "pointerup", "keydown", "touchend", "click"])
    addEventListener(name, unlock, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else if (!muted) ctx.resume().catch(() => {});
  });
  // Returning visitors may be allowed to hear the construction at once.
  // Built at once only where the browser already allows sound (an earlier
  // visit with activity); otherwise on the first gesture, which avoids a warning.
  if (!muted && navigator.userActivation?.hasBeenActive) build();

  /* The entrance sound (see intro()). */
  let pendingIntro = null,
    introState = null,
    pour = null; // the way out of the liquid, to cut it if the visitor skips
  /**
   * EFEDEGAM in mercury: a thick flow that comes in from both sides, bubbles
   * and drops that quicken towards the centre, a soft heavy gulp when the
   * letters close, and a slosh when the camera goes through them.
   * Times in the audio clock; whatever is already past is left out.
   */
  function liquid(T0, { start, closed, loose, gone }, bus) {
    const t = ctx.currentTime,
      [a, b, c, z] = [start, closed, loose, gone].map((ms) => T0 + ms / 1000);
    if (t > z - 0.2) return;
    pour = ctx.createGain();
    pour.connect(bus);
    const side = (pan) => {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      p.connect(pour);
      return p;
    };
    /** Thick liquid running: low noise in a throat that opens and closes. */
    const flow = (from, to, pan, [f0, f1], peak, top = 0.62) => {
      const at = Math.max(from, t);
      if (at > to - 0.15) return;
      const left = (to - at) / (to - from),
        n = 96;
      const curve = (fn) => Float32Array.from({ length: n }, (_, i) => fn(1 - left + (left * i) / (n - 1)));
      const seed = Math.random() * 9;
      const gulp = (u) => 0.5 + 0.5 * Math.sin(u * 31 + seed + 2.2 * Math.sin(u * 13 + seed));
      const body = ctx.createBufferSource();
      body.buffer = noise;
      body.loop = true;
      const throat = ctx.createBiquadFilter();
      throat.type = "bandpass";
      throat.Q.value = 5;
      throat.frequency.setValueCurveAtTime(curve((u) => f0 * Math.pow(f1 / f0, u) * (0.72 + 0.75 * gulp(u))), at, to - at);
      const g = ctx.createGain();
      g.gain.setValueCurveAtTime(
        curve((u) => peak * Math.min(1, u / top) * Math.min(1, (1 - u) / (1 - top)) * (0.3 + 0.7 * gulp(u + 0.02))),
        at,
        to - at,
      );
      body.connect(throat).connect(g).connect(side(pan));
      body.start(at, Math.random());
      body.stop(to + 0.1);
    };
    /** A bubble or a drop: its note climbs as it closes. */
    const drop = (at, f, gain, length, pan) => {
      if (at < t) return;
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(f, at);
      o.frequency.exponentialRampToValueAtTime(f * (1.5 + Math.random() * 0.9), at + length);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(gain, at + 0.006);
      g.gain.exponentialRampToValueAtTime(1e-4, at + length);
      o.connect(g).connect(side(pan));
      o.start(at);
      o.stop(at + length + 0.02);
    };
    flow(a, b + 0.15, -0.75, [170, 420], 0.2);
    flow(a + 0.12, b + 0.1, 0.75, [210, 520], 0.17);
    flow(a + 0.5, b + 0.25, 0, [120, 260], 0.2, 0.8);
    for (let i = 0; i < 110; i++) {
      const u = Math.pow(Math.random(), 0.62); // more and more of them
      const deep = Math.random() < 0.3;
      drop(
        a + 0.1 + u * (b - a - 0.05),
        deep ? 150 + Math.random() * 170 : 380 + Math.pow(Math.random(), 1.6) * 1500,
        (deep ? 0.032 : 0.017) * (0.45 + Math.random() * 0.75),
        deep ? 0.1 + Math.random() * 0.1 : 0.03 + Math.random() * 0.06,
        (Math.random() < 0.5 ? -1 : 1) * (1 - 0.75 * u) * (0.6 + 0.4 * Math.random()),
      );
    }
    // Closed: a gulp, and the metal rings, very far away.
    drop(b - 0.05, 78, 0.1, 0.34, 0);
    drop(b + 0.03, 170, 0.045, 0.22, 0.1);
    drop(b + 0.13, 420, 0.02, 0.12, -0.15);
    if (b > t)
      [523.25, 846, 1391, 2093].forEach((f, i) => {
        const o = ctx.createOscillator();
        o.frequency.value = f;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, b);
        g.gain.linearRampToValueAtTime(0.0085 / (1 + i * 0.7), b + 0.12);
        g.gain.exponentialRampToValueAtTime(1e-4, b + 1.7 - i * 0.2);
        o.connect(g).connect(side(i % 2 ? 0.4 : -0.4));
        o.start(b);
        o.stop(b + 1.8);
      });
    // The camera goes through: it is thrown to both sides, in drops.
    flow(c, z + 0.1, -0.5, [230, 950], 0.26, 0.7);
    flow(c, z + 0.1, 0.5, [260, 1150], 0.24, 0.7);
    for (let i = 0; i < 38; i++) {
      const u = Math.random();
      drop(c + 0.2 + u * 0.9, 500 + Math.random() * 1900, 0.018 * (1.1 - u), 0.03 + Math.random() * 0.05, (Math.random() * 2 - 1) * (0.3 + 0.7 * u));
    }
    introState.played.push("liquid");
  }
  function playIntro() {
    const run = pendingIntro;
    if (!run || !ctx || muted || ctx.state !== "running") return;
    pendingIntro = null;
    const t = ctx.currentTime;
    const elapsed = (performance.now() - run.startMs) / 1000;
    const T0 = t - elapsed; // the burst, in the audio clock (may be past)
    const [w0, w1] = run.wave.map((v) => T0 + v / 1000);
    introState = { elapsed: Math.round(elapsed * 1000) / 1000, played: [] };
    const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
    const future = (at) => at >= t - 0.02;

    // A bus with its own small hall, so it all sounds like the room.
    const bus = ctx.createGain();
    const hall = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    hall.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    bus.connect(master);
    bus.connect(hall).connect(wet).connect(master);
    const end = w1 + 3;
    if (run.liquid) liquid(T0, run.liquid, bus);
    if (elapsed > 4.5) return; // the room is long built: only its title, and the hum

    // 1 · The burst: a soft deep thump and a bright crackle of particles.
    // A late start (up to 0.35 s) still gets it, at once: it is the cue.
    if (elapsed < 0.35) {
      const B = Math.max(T0, t);
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(70, B);
      o.frequency.exponentialRampToValueAtTime(34, B + 0.9);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, B);
      g.gain.linearRampToValueAtTime(0.2, B + 0.02);
      g.gain.exponentialRampToValueAtTime(1e-4, B + 1.2);
      o.connect(g).connect(bus);
      o.start(B);
      o.stop(B + 1.3);
      for (let k = 0; k < 40; k++) {
        const at = B + Math.pow(Math.random(), 2) * 0.6;
        const n = ctx.createBufferSource();
        n.buffer = noise;
        const f = ctx.createBiquadFilter();
        f.type = "bandpass";
        f.frequency.value = 2500 + Math.random() * 6000;
        f.Q.value = 3;
        const e = ctx.createGain();
        const l = 0.01 + Math.random() * 0.04;
        e.gain.setValueAtTime(0, at);
        e.gain.linearRampToValueAtTime(0.03 + Math.random() * 0.05, at + 0.002);
        e.gain.exponentialRampToValueAtTime(1e-4, at + l);
        n.connect(f).connect(e).connect(bus);
        n.start(at, Math.random() * 1.5, l + 0.05);
      }
      introState.played.push("burst");
    }

    // 2 · The wave: a cold airy sweep and a rising chord, cut to what is left.
    const from = Math.max(t, w0);
    if (from < w1 - 0.05) {
      const u0 = (from - w0) / (w1 - w0);
      const span = w1 - from;
      const part = (a, b) =>
        Float32Array.from({ length: 48 }, (_, i) => a * Math.pow(b / a, ease(u0 + ((1 - u0) * i) / 47)));
      const level = (u, peak) => (u < 0.5 ? (peak * u) / 0.5 : peak - (peak - peak * 0.43) * ((u - 0.5) / 0.5));
      const air = ctx.createBufferSource();
      air.buffer = noise;
      air.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.Q.value = 2.2;
      band.frequency.setValueCurveAtTime(part(160, 5200), from, span);
      const ag = ctx.createGain();
      ag.gain.setValueAtTime(level(u0, 0.07), from);
      if (u0 < 0.5) ag.gain.linearRampToValueAtTime(0.07, w0 + (w1 - w0) * 0.5);
      ag.gain.linearRampToValueAtTime(0.03, w1);
      ag.gain.linearRampToValueAtTime(0, w1 + 0.9);
      air.connect(band).connect(ag).connect(bus);
      air.start(from, Math.random());
      air.stop(end);
      [523.25, 783.99, 1046.5, 1567.98].forEach((f, i) => {
        const o = ctx.createOscillator();
        o.type = i % 2 ? "triangle" : "sine";
        o.detune.value = (i - 1.5) * 6;
        o.frequency.setValueCurveAtTime(part(f * 0.5, f), from, span);
        const g = ctx.createGain();
        const peak = 0.012 / (1 + i * 0.6);
        g.gain.setValueAtTime(Math.min(peak, (peak * u0) / 0.55), from);
        g.gain.linearRampToValueAtTime(peak, Math.max(from, w0 + (w1 - w0) * 0.55));
        g.gain.linearRampToValueAtTime(0, w1 + 1.2);
        o.connect(g).connect(bus);
        o.start(from);
        o.stop(end);
      });
      // Glints along the edges, panned across the room.
      for (let k = 0; k < 70; k++) {
        let u;
        do u = Math.random();
        while (Math.random() > 6 * u * (1 - u) * 0.66);
        const at = w0 + u * (w1 - w0);
        if (!future(at)) continue;
        const o = ctx.createOscillator();
        o.frequency.value = 2400 + ease(u) * 5600 + Math.random() * 1400;
        const g = ctx.createGain();
        const l = 0.04 + Math.random() * 0.12;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(0.006 + Math.random() * 0.01, at + 0.004);
        g.gain.exponentialRampToValueAtTime(1e-4, at + l);
        const pan = ctx.createStereoPanner();
        pan.pan.value = (Math.random() * 2 - 1) * (0.3 + 0.6 * u);
        o.connect(g).connect(pan).connect(bus);
        o.start(at);
        o.stop(at + l + 0.05);
      }
      introState.played.push("wave");
    }

    // 3 · The tubes coming on, zone by zone (twelve per zone).
    let tubesLeft = 0;
    for (const z of run.zones)
      for (let k = 0; k < 12; k++) {
        const at = T0 + (z + Math.random() * run.flicker) / 1000;
        if (!future(at)) continue;
        tubeClick(at, 1);
        if (Math.random() < 0.5) tubeClick(at + 0.06 + Math.random() * 0.12, 0.6);
        tubesLeft++;
      }
    if (tubesLeft) introState.played.push("tubes");
  }

  return {
    get muted() {
      return muted;
    },
    get running() {
      return !!ctx && ctx.state === "running";
    },
    get created() {
      return !!ctx;
    },
    /** Called from a gesture handler: creates or resumes the context.
        Resolves when it sounds (perhaps never, if it was not a gesture). */
    unlock,
    onReady(fn) {
      listeners.add(fn);
    },
    setMuted(value) {
      muted = value;
      writeMuted(muted);
      if (!ctx && !muted) build();
      if (!ctx) return;
      master.gain.setTargetAtTime(muted ? 0 : LOUD, ctx.currentTime, 0.08);
      if (!muted) ctx.resume().catch(() => {});
    },
    /** Room light level 0.03–1 (lightsState().power). */
    setPower(power) {
      if (Math.abs(power - lastPower) > 1e-3) setPower(power);
    },
    /**
     * The sphere being held: a soft, rising charge (0–1) under its beat;
     * 0 silences it (released, or the burst took over).
     */
    charge(k) {
      if (!ctx) return;
      k = Math.max(0, k);
      const t = ctx.currentTime;
      if (!chargeVoice) {
        if (k <= 0) return;
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        o2.type = "triangle";
        const gain = ctx.createGain();
        gain.gain.value = 0;
        o1.connect(gain);
        o2.connect(gain);
        gain.connect(master);
        o1.start();
        o2.start();
        chargeVoice = { o1, o2, gain };
      }
      const { o1, o2, gain } = chargeVoice;
      o1.frequency.setTargetAtTime(70 + 190 * k * k, t, 0.05);
      o2.frequency.setTargetAtTime(140 + 520 * k * k, t, 0.05);
      gain.gain.setTargetAtTime(muted ? 0 : 0.016 * Math.pow(k, 1.4), t, k > 0 ? 0.08 : 0.03);
    },
    /** «Sobre mí» opening (a soft rising glint) or closing (falling). */
    about(open) {
      if (!live()) return;
      const t = ctx.currentTime;
      [0, 0.07, 0.14].forEach((d, i) => {
        const f = open ? 880 * Math.pow(1.5, i) : 1980 / Math.pow(1.5, i);
        tone(t + d, { freq: f, gain: 0.018 / (1 + i * 0.4), length: 0.5 });
      });
      burst(t, { freq: open ? 5200 : 2600, q: 0.7, gain: 0.025, length: 0.25 });
    },
    /**
     * ACERVO. The blast: a blow, wood, and paper ripped and beaten by the
     * air, with after-shocks. `storm`: a gale that keeps growing.
     */
    pages(storm) {
      if (!live()) return;
      const t = ctx.currentTime + 0.08;
      const flap = (when, force) => {
        burst(when, { freq: 500 + Math.random() * 1300, q: 0.8, gain: 0.05 * force, length: 0.03 + Math.random() * 0.05, to: wild });
        burst(when + 0.012, { freq: 2400 + Math.random() * 3000, q: 1.2, gain: 0.035 * force, length: 0.02 + Math.random() * 0.04, to: wild });
      };
      const blow = (when, force) => {
        tone(when, { freq: 52, gain: 0.12 * force, length: 0.5, to: wild });
        burst(when, { freq: 210, q: 0.6, gain: 0.2 * force, length: 0.16, type: "lowpass", to: wild });
        burst(when, { freq: 1500, q: 0.4, gain: 0.1 * force, length: 0.5, to: wild }); // the tear
        for (let i = 0; i < 26 * force; i++) flap(when + Math.pow(Math.random(), 1.6) * 0.9, force);
      };
      if (!storm) {
        blow(t, 0.8);
        [0.42, 0.8, 1.25, 1.9].forEach((later, i) => blow(t + later, 0.6 - i * 0.03));
        for (let i = 0; i < 90; i++) flap(t + 0.5 + Math.random() * 4, 0.6 * Math.random());
        return;
      }
      for (let i = 0; i < 8; i++) blow(t + i * 0.44, 0.6 + i * 0.07);
      // The wind: it only ever rises, until the paper covers everything.
      for (const [from, to, gain] of [[260, 900, 0.3], [900, 3200, 0.22]]) {
        const source = loop(),
          band = ctx.createBiquadFilter(),
          level = ctx.createGain();
        band.type = "bandpass";
        band.Q.value = 0.6;
        band.frequency.setValueAtTime(from, t);
        band.frequency.exponentialRampToValueAtTime(to, t + 3.4);
        level.gain.setValueAtTime(1e-3, t);
        level.gain.exponentialRampToValueAtTime(gain * 0.3, t + 0.3);
        level.gain.exponentialRampToValueAtTime(gain, t + 3.2);
        level.gain.linearRampToValueAtTime(0, t + 4.2);
        source.connect(band).connect(level).connect(wild);
        source.stop(t + 4.3);
      }
      for (let i = 0; i < 260; i++) flap(t + 3.6 * Math.sqrt(Math.random()), 0.3 + Math.random() * 0.5);
    },
    /** The heart of the sphere: two beats, the burst `after` seconds, the
        rays running out and the views taking their places. */
    heart(after) {
      if (!live()) return;
      const t = ctx.currentTime,
        b = t + after;
      tone(b - 0.62, { freq: 92, gain: 0.03, length: 0.14 });
      tone(b - 0.32, { freq: 104, gain: 0.045, length: 0.16 });
      tone(b - 0.62, { freq: 420, gain: 0.006, length: 0.1 });
      tone(b - 0.32, { freq: 470, gain: 0.01, length: 0.1 });
      tone(b, { freq: 58, gain: 0.09, length: 0.7 });
      burst(b, { freq: 900, q: 0.5, gain: 0.07, length: 0.35 });
      for (let i = 0; i < 26; i++)
        tone(b + Math.pow(Math.random(), 1.8) * 0.7, { freq: 2200 + Math.random() * 5200, gain: 0.003 + Math.random() * 0.006, length: 0.05 + Math.random() * 0.16 });
      [659, 880, 1175].forEach((freq, i) => tone(b + 0.18 + i * 0.16, { freq, gain: 0.009, length: 1.1, type: "triangle" }));
      for (let i = 0; i < 20; i++)
        burst(b + 1 + (i / 20) * 0.95 + Math.random() * 0.03, { freq: 2600 + Math.random() * 1600, q: 3, gain: 0.014, length: 0.02 });
    },
    /** A closed drawer trembling: its runners and the metal front, twice. */
    rattle() {
      if (!live()) return;
      const t = ctx.currentTime;
      for (const [at, k] of [[0, 1], [0.31, 0.6]])
        for (let i = 0; i < 6; i++) {
          const when = t + at + i * 0.036 + Math.random() * 0.008,
            swell = k * Math.sin(((i + 1) / 7) * Math.PI);
          burst(when, { freq: 900 + Math.random() * 700, q: 2.2, gain: 0.07 * swell, length: 0.03 });
          tone(when, { freq: 150 + Math.random() * 30, gain: 0.02 * swell, length: 0.04 });
        }
    },
    /**
     * ACERVO's earthquake (quake.js): the roar of the ground, which never
     * stops growing; a thud for every jolt, and then a hundred and fifty
     * metal drawers clattering in their frames.
     */
    quake({ length, fade, jolts }) {
      if (!live()) return;
      const t = ctx.currentTime,
        end = t + length / 1000,
        over = end + fade / 1000;
      // Three bands of the same roar: under the feet, in the chest, and the
      // stones grinding (the only one that a phone can give).
      for (const [type, from, to, q, gain, throb] of [
        ["lowpass", 60, 120, 0.9, 0.2, 0],
        ["bandpass", 130, 260, 0.8, 0.13, 5.3],
        ["bandpass", 420, 760, 0.7, 0.11, 9.1],
      ]) {
        const source = loop(),
          filter = ctx.createBiquadFilter(),
          grind = ctx.createGain(),
          level = ctx.createGain();
        filter.type = type;
        filter.Q.value = q;
        filter.frequency.setValueAtTime(from, t);
        filter.frequency.exponentialRampToValueAtTime(to, end);
        // Uneven, like rock: it slips in fits, never at one steady beat.
        for (let at = 0; throb && at < (length + fade) / 1000; at += (0.6 + Math.random() * 0.9) / throb)
          grind.gain.setTargetAtTime(0.45 + Math.random() * 0.75, t + at, 0.03);
        level.gain.setValueAtTime(1e-3, t);
        level.gain.exponentialRampToValueAtTime(gain * 0.4, t + 0.5);
        level.gain.exponentialRampToValueAtTime(gain, end);
        level.gain.exponentialRampToValueAtTime(1e-3, over);
        source.connect(filter).connect(grind).connect(level).connect(wild);
        source.stop(over);
      }
      for (const { at, force } of jolts) {
        const when = t + at / 1000 + 0.12; // as it reaches the middle of the wall
        tone(when, { freq: 41, gain: 0.2 * force, length: 0.6, to: wild });
        burst(when, { freq: 170, q: 0.8, gain: 0.3 * force, length: 0.32, type: "lowpass", to: wild });
        burst(when + 0.01, { freq: 480, q: 0.6, gain: 0.2 * force, length: 0.16, to: wild });
        for (let i = 0; i < 46 * force; i++) {
          const late = Math.pow(Math.random(), 1.7) * 0.5;
          const front = when - 0.08 + late;
          burst(front, { freq: 600 + Math.random() * 1700, q: 2.4, gain: 0.13 * force * (1 - late) * Math.random(), length: 0.035, to: wild });
          if (i % 5 === 0) tone(front, { freq: 190 + Math.random() * 260, gain: 0.03 * force, length: 0.07, to: wild });
        }
      }
    },
    /** The «Ctrl» key: down and up of a mechanical switch. */
    keyClick(down = true) {
      if (!ctx || muted) return;
      if (live()) return stroke(down);
      // The very first press wakes the sound: the click waits for it (briefly).
      const asked = performance.now();
      ctx.resume().then(() => live() && performance.now() - asked < 200 && stroke(down), () => {});
    },
    /** Tubes switching: `delays` in ms, one per tube that changes. */
    tubes(delays, on) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      for (const d of delays) {
        const when = t + d / 1000;
        tubeClick(when, on ? 1 : 0.6);
        if (on && Math.random() < 0.5) tubeClick(when + 0.06 + Math.random() * 0.12, 0.6);
      }
    },
    /** A failing tube: a click at every dip of its flicker. */
    flicker({ steps, duration, panels, wild: burning = false }) {
      if (!live()) return;
      const t = ctx.currentTime;
      const step = duration / steps.length / 1000;
      steps.forEach((v, i) => {
        if (i > 0 && Math.abs(v - steps[i - 1]) > 0.4)
          tubeClick(t + i * step, (burning ? 1.5 : 0.5) + 0.25 * panels.length, burning ? wild : master);
      });
    },
    /**
     * The entrance's sound, anchored to the moment the sphere bursts and
     * the construction starts (`startMs`, in performance.now() time). If
     * the audio already runs, it all plays from the start; if it only
     * starts later (on a phone a finger counts as a gesture when it lifts)
     * it joins where the animation is: what is past is skipped and the
     * sweep is cut to end with the wave. Never out of step.
     */
    intro(startMs, timing) {
      pendingIntro = { startMs, ...timing };
      this.charge(0);
      playIntro();
    },
    /** Kept for the debug path: the entrance sound starting now. */
    build(timing) {
      pendingIntro = { startMs: performance.now(), ...timing };
      playIntro();
    },
    /** The entrance is over, or skipped: what was still flowing dies away. */
    dry() {
      if (pendingIntro) delete pendingIntro.liquid;
      if (ctx) pour?.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
      pour = null;
    },
    /** For tests: how the entrance sound was scheduled (or not yet). */
    get introState() {
      return introState;
    },
    /** Called every rendered frame with what is moving in the room. */
    update(dt, { drawerSpeed = 0, closing = false, leaves = 0, wild: far = 0, ending = false, figureNear = 0, stir = 0, servo = 0 }) {
      if (!ctx) return;
      const t = ctx.currentTime;
      // How loud the two wild drawers are now; a quick breath out before the
      // other page opens, so that nothing is cut dead.
      wild.gain.setTargetAtTime(ending ? 0 : wildGain(far), t, ending ? 0.07 : 0.1);
      if (leaves > 0) forest ??= growForest();
      if (forest) {
        forest.foliage.gain.setTargetAtTime(0.3 * Math.pow(leaves, 1.2), t, 0.15);
        forest.band.frequency.setTargetAtTime(900 + 1900 * leaves, t, 0.2);
        forest.drone.gain.setTargetAtTime(0.06 * leaves * leaves, t, 0.2);
        forest.dark.frequency.setTargetAtTime(160 + 620 * leaves * leaves, t, 0.2);
        for (const { o, freq } of forest.strings) o.frequency.setTargetAtTime(freq * (1 + 0.5 * leaves * leaves), t, 0.2);
      }
      // The camera wall's servos: a thin motor whine while the heads turn.
      if (!servoVoice && servo > 0.05 && !muted) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = 180;
        const f = ctx.createBiquadFilter();
        f.type = "bandpass";
        f.frequency.value = 1400;
        f.Q.value = 3;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        o.connect(f).connect(gain).connect(master);
        o.start();
        servoVoice = { o, f, gain };
      }
      if (servoVoice) {
        const k = Math.min(1, servo / 1.5);
        servoVoice.gain.gain.setTargetAtTime(0.025 * k, t, 0.05);
        servoVoice.o.frequency.setTargetAtTime(150 + 160 * k, t, 0.05);
        servoVoice.f.frequency.setTargetAtTime(1100 + 900 * k, t, 0.05);
      }
      const speed = Math.min(1, drawerSpeed / 0.9);
      // With the archive out of hand, its drawers grow louder with the rest.
      const part = ending ? 0 : far > 0.1 ? 0.25 + 0.75 * far : 1;
      slide.gain.setTargetAtTime(0.11 * speed * part, t, 0.03);
      slideFilter.frequency.setTargetAtTime(500 + 900 * speed, t, 0.05);
      const air = figureNear * (0.25 + 0.75 * Math.min(1, stir * 3));
      particles.gain.setTargetAtTime(0.012 * air, t, 0.2);
      if (!live()) return;
      if (closing) {
        burst(t, { freq: 160, q: 0.8, gain: 0.16 * part, length: 0.09, type: "lowpass" });
        tone(t, { freq: 85, gain: 0.07 * part, length: 0.12 });
      }
      if (leaves > 0.15 && !ending && t > creakAt) {
        creak(t, 0.35 + 0.65 * leaves);
        creakAt = t + (0.12 + Math.random() * 0.5) / leaves;
      }
      // Grains: leaves and particles, at a rate per second.
      const leafRate = leaves > 0 && !ending ? 30 + 170 * leaves : 0;
      const glintRate = figureNear * (2 + 14 * Math.min(1, stir * 3));
      const n = Math.min(16, Math.round((leafRate + glintRate) * dt + Math.random() - 0.5));
      for (let i = 0; i < n; i++) {
        const when = t + Math.random() * dt;
        if (Math.random() * (leafRate + glintRate) < leafRate)
          burst(when, {
            freq: 1800 + Math.random() * 4200,
            q: 2 + Math.random() * 3,
            gain: 0.04 + Math.random() * 0.1,
            length: 0.012 + Math.random() * 0.03,
            to: wild,
          });
        else
          tone(when, {
            freq: 5200 + Math.random() * 4800,
            gain: 0.0025 + Math.random() * 0.004,
            length: 0.03 + Math.random() * 0.09,
          });
      }
    },
  };
}
