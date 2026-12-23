/**
 * ACERVO's earthquake: one description of the ground for everything that
 * feels it (the drawers, the camera and the sound, see app.js and sound.js).
 *
 * As in a real one, first comes a fine, quick tremor that could be a lorry
 * passing by; then the ground itself: slow, wide, uneven jolts, each stronger
 * than the last, that run through the archive from side to side.
 */
export const QUAKE = {
  length: 2800, // ms until everything bursts
  fade: 1500, // ms it still takes to calm down
  /** at: ms · force: 0–1 · from: the side it arrives from (−1 left, 1 right) */
  jolts: [
    { at: 620, force: 0.3, from: 1 },
    { at: 1120, force: 0.46, from: -1 },
    { at: 1490, force: 0.6, from: -1 },
    { at: 1960, force: 0.76, from: 1 },
    { at: 2270, force: 0.88, from: -1 },
    { at: 2620, force: 1, from: 1 },
    { at: 3080, force: 0.8, from: -1 }, // under the pages
    { at: 3560, force: 0.45, from: 1 },
  ],
};
const SPEED = 0.0145; // metres per ms: about half a second from wall to wall
const HALF = 3.4; // metres from the centre to a side wall

/** When a jolt reaches `x` (metres from the centre), in ms. */
export const arrival = (jolt, x) => jolt.at + (HALF - jolt.from * x) / SPEED;

/**
 * The ground under `x` at `t` ms: `side` and `lift` swing around zero (−1…1,
 * roughly), `tremor` is the fine shaking (0–1). Null once it is over.
 */
export function ground(t, x, out = {}) {
  const { length, fade, jolts } = QUAKE;
  if (t >= length + fade) return null;
  let side = 0,
    lift = 0;
  for (const [i, jolt] of jolts.entries()) {
    const u = (t - arrival(jolt, x)) / 1000;
    if (u <= 0 || u > 1.4) continue;
    // A shove and its swings, each weaker; no two at the same pace.
    const swing = jolt.force * Math.min(1, u / 0.05) * Math.exp(-u / 0.3);
    const pace = 2 * Math.PI * (2.7 + 0.5 * ((i * 0.618) % 1));
    side -= jolt.from * swing * Math.cos(pace * u);
    lift += swing * Math.sin(pace * 1.37 * u + i);
  }
  const calm = Math.min(1, Math.max(0, (length + fade - t) / fade));
  const rise = Math.min(1, t / length);
  out.side = side * calm;
  out.lift = lift * calm;
  out.tremor = calm * Math.min(1, t / 250) * (0.22 + 0.78 * rise * rise);
  return out;
}
