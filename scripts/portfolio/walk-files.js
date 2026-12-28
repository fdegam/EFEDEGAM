/**
 * The files of the walk, opened aside: fetched, unsqueezed and decoded in a worker, so that
 * whoever walks never waits for them. The same file is both ends of it; where there
 * can be no worker, the work is done here, and nothing else changes.
 */
import { MeshoptDecoder } from "../../vendor/three/addons/libs/meshopt_decoder.module.js";

const kept = new Map(); // what has been asked for and not yet opened
function bytes(url) {
  if (!kept.has(url)) {
    const coming = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(url);
      const all = await r.arrayBuffer(),
        [a, b] = new Uint8Array(all, 0, 2);
      // They come squeezed (gzip): the first two bytes say so.
      return a === 31 && b === 139 ? new Response(new Blob([all]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : all;
    });
    kept.set(url, coming);
    coming.catch(() => kept.delete(url));
  }
  return kept.get(url);
}

/**
 * Parts things into bunches that lie together, so that those out of sight need not be drawn:
 * halves them across their longest side until each is small. `at`: three numbers for each
 * thing. Gives back their order, and where each bunch begins and what box it fills.
 */
function bunch(at, most) {
  const order = new Uint32Array(at.length / 3).map((_, k) => k),
    parts = [];
  const halve = (from, to) => {
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (let k = from; k < to; k++)
      for (let j = 0; j < 3; j++) {
        const v = at[order[k] * 3 + j];
        if (v < lo[j]) lo[j] = v;
        if (v > hi[j]) hi[j] = v;
      }
    if (to - from <= most) return parts.push({ from, count: to - from, lo, hi });
    const size = lo.map((v, j) => hi[j] - v),
      j = size.indexOf(Math.max(...size)),
      keys = new Float32Array(to - from).map((_, k) => at[order[from + k] * 3 + j]).sort(),
      half = keys[keys.length >> 1],
      left = [],
      right = [];
    // Within each half they keep the order they came in, which the card is quick with.
    for (let k = from; k < to; k++) (at[order[k] * 3 + j] < half ? left : right).push(order[k]);
    if (!left.length || !right.length) return parts.push({ from, count: to - from, lo, hi });
    order.set(left, from);
    order.set(right, from + left.length);
    halve(from, from + left.length);
    halve(from + left.length, to);
  };
  halve(0, order.length);
  return { order, parts };
}
const ball = ({ lo, hi }) => [...lo.map((v, j) => (v + hi[j]) / 2), Math.hypot(...lo.map((v, j) => hi[j] - v)) / 2];

const WORK = {
  /** Only brought near: it will be opened when it is wanted. */
  bring: ({ url }) => bytes(url).then(() => null),
  /** The meshes of a file: for each, its streams, and the ball it fits in. */
  async meshes({ url, meshes }) {
    const [all] = await Promise.all([bytes(url), MeshoptDecoder.ready]);
    kept.delete(url);
    return meshes.map((mesh) => {
      const open = (key, count, stride) => {
        const [from, size] = mesh[key],
          out = new Uint8Array(count * stride);
        MeshoptDecoder[key === "i" ? "decodeIndexBuffer" : "decodeVertexBuffer"](out, count, stride, new Uint8Array(all, from, size));
        return out.buffer;
      };
      const p = open("p", mesh.n, 8),
        q = new Uint16Array(p),
        size = mesh.n < 65536 ? 2 : 4,
        i = open("i", mesh.t, size),
        was = size === 2 ? new Uint16Array(i) : new Uint32Array(i),
        many = mesh.t / 3,
        at = new Float32Array(many * 3);
      for (let k = 0; k < many; k++) for (let j = 0; j < 3; j++) at[k * 3 + j] = q[was[k * 3] * 4 + j];
      const { order, parts } = bunch(at, mesh.m === "lawn" ? Infinity : 9000),
        now = new was.constructor(was.length);
      order.forEach((t, k) => ((now[k * 3] = was[t * 3]), (now[k * 3 + 1] = was[t * 3 + 1]), (now[k * 3 + 2] = was[t * 3 + 2])));
      for (const part of parts) {
        const lo = [65535, 65535, 65535],
          hi = [0, 0, 0];
        for (let k = part.from * 3; k < (part.from + part.count) * 3; k++)
          for (let j = 0; j < 3; j++) {
            const v = q[now[k] * 4 + j];
            if (v < lo[j]) lo[j] = v;
            if (v > hi[j]) hi[j] = v;
          }
        Object.assign(part, { from: part.from * 3, count: part.count * 3, ball: ball({ lo, hi }).map((v) => v / 65535) });
      }
      return { p, l: mesh.l && open("l", mesh.n, mesh.made ? 16 : 8), i: now.buffer, parts };
    });
  },
  /** So many dots of eight bytes, the first three numbers their place; in bunches, if it is said how many are drawn. */
  async dots({ url, n, drawn }) {
    const [all] = await Promise.all([bytes(url), MeshoptDecoder.ready]);
    kept.delete(url);
    const out = new Uint8Array(n * 8);
    MeshoptDecoder.decodeVertexBuffer(out, n, 8, new Uint8Array(all));
    if (!drawn) return out.buffer;
    const q = new Uint16Array(out.buffer, 0, drawn * 4),
      at = new Float32Array(drawn * 3).map((_, k) => q[Math.floor(k / 3) * 4 + (k % 3)] / 65535),
      { order, parts } = bunch(at, 6000),
      now = new Uint16Array(drawn * 4);
    order.forEach((t, k) => now.set(q.subarray(t * 4, t * 4 + 4), k * 4));
    return { dots: now.buffer, parts };
  },
  /** The floor: its cells, where each column of them starts and how high each is. */
  async floor(job) {
    const cells = await WORK.dots(job),
      q = new Uint16Array(cells),
      { n } = job;
    let wide = 0,
      deep = 0;
    for (let k = 0; k < n; k++) (wide = Math.max(wide, q[k * 4] + 1)), (deep = Math.max(deep, q[k * 4 + 1] + 1));
    const starts = new Int32Array(wide * deep + 1).fill(-1),
      height = new Float32Array(n);
    for (let k = n - 1; k >= 0; k--) (starts[q[k * 4] * deep + q[k * 4 + 1]] = k), (height[k] = q[k * 4 + 2] / 1000 - 20);
    return { cells, wide, deep, starts: starts.buffer, height: height.buffer };
  },
  /** An image, ready for the graphics card. Its first row is the top one. */
  picture: async ({ url }) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url);
    return createImageBitmap(await r.blob());
  },
  /** The six sides of what is reflected, that come in a row. */
  sides: async ({ url }) => {
    const all = await WORK.picture({ url }),
      size = all.height;
    return Promise.all([0, 1, 2, 3, 4, 5].map((k) => createImageBitmap(all, k * size, 0, size, size)));
  },
  /** What grows in the gardens. */
  async plants({ field, plots, avenue }) {
    const grow = await import("./walk-plants.js");
    // (`one`: of every so many, those that are left when it is seen from afar)
    const near = ({ position, seed }, one = null) => {
      const some = one ? seed.map((_, k) => k).filter(one) : null,
        at = some ? new Float32Array(some.length * 3).map((_, k) => position[some[Math.floor(k / 3)] * 3 + (k % 3)]) : position,
        own = some ? some.map((k) => seed[k]) : seed,
        { order, parts } = bunch(at, 6000);
      return { position: new Float32Array(at.length).map((_, k) => at[order[Math.floor(k / 3)] * 3 + (k % 3)]), seed: new Float32Array(own.length).map((_, k) => own[order[k]]), parts };
    };
    return {
      field: near(grow.field(field)),
      avenue: near(grow.avenue(avenue)),
      plots: plots.map((plot) => {
        const all = grow.plot(plot);
        return { id: plot.id, z: plot.z, ...near(all, plot.far && ((k) => k % plot.far)), haze: plot.far ? near(all, (k) => !(k % plot.far)) : null };
      }),
    };
  },
};

/** Everything in it that can change hands without being copied. */
function goods(v, all = new Set()) {
  if (v instanceof ArrayBuffer) all.add(v);
  else if (ArrayBuffer.isView(v)) all.add(v.buffer);
  else if (typeof ImageBitmap !== "undefined" && v instanceof ImageBitmap) all.add(v);
  else if (v && typeof v === "object") for (const x of Object.values(v)) goods(x, all);
  return all;
}

const aside = typeof document === "undefined";
if (aside)
  onmessage = async ({ data: { id, what, job } }) => {
    try {
      const out = await WORK[what](job);
      postMessage({ id, out }, [...goods(out)]);
    } catch (error) {
      postMessage({ id, error: String(error) });
    }
  };

let hands, // the worker; null, if there can be none
  last = 0;
const waiting = new Map();
function hire() {
  if (hands !== undefined) return hands;
  try {
    hands = new Worker(new URL("./walk-files.js", import.meta.url), { type: "module" });
  } catch {
    return (hands = null);
  }
  hands.onmessage = ({ data: { id, out, error } }) => {
    const { yes, no } = waiting.get(id);
    waiting.delete(id);
    error ? no(new Error(error)) : yes(out);
  };
  // It never started, or it broke: what it had in hand is done here.
  hands.onerror = (event) => {
    event.preventDefault?.();
    hands?.terminate();
    hands = null;
    for (const [id, { what, job, yes, no }] of waiting) waiting.delete(id), WORK[what](job).then(yes, no);
  };
  return hands;
}
export function ask(what, job) {
  if (!hire()) return WORK[what](job);
  return new Promise((yes, no) => {
    waiting.set(++last, { what, job, yes, no });
    hands.postMessage({ id: last, what, job });
  });
}
