/** The four carts of the barrel room, that hang from their rails with a barrel each: they go and
 *  come back along their stretch, unhurried, and wait for whoever stands in their way. Where each
 *  may go was worked out beforehand (tools/walk/rails.py): no two of them can ever meet. */
import * as THREE from "../../vendor/three/build/three.module.min.js";

const PACE = 0.24, // metres a second
  REST = 2.6, // seconds at each end
  CLOSE = 2.7; // how near somebody may be

/** `shapes`: the two carts, one that hangs low and one that hangs high. */
export function carts({ runs, shapes, looks, corners, cask, wood }) {
  const group = new THREE.Group(),
    up = new THREE.Vector3(0, 0, 1),
    m = new THREE.Matrix4(),
    side = new THREE.Quaternion(),
    along = new THREE.Vector3();
  const kinds = shapes.map((shape, k) => {
    const mine = runs.filter((run) => run.shape === k),
      own = shape.clone(),
      { corner, size } = corners[k];
    own.setAttribute("tone", new THREE.InstancedBufferAttribute(new Float32Array(mine.length * 3), 3));
    const mesh = new THREE.InstancedMesh(own, looks[k], mine.length);
    mine.forEach((run, i) => Object.assign(run, { mesh, i }));
    group.add(mesh);
    return { mesh, inside: new THREE.Matrix4().compose(corner, new THREE.Quaternion(), new THREE.Vector3(size, size, size)) };
  });
  const barrels = new THREE.InstancedMesh(cask, wood, runs.length);
  group.add(barrels);
  for (const o of group.children) (o.frustumCulled = false), (o.receiveShadow = true);
  runs.forEach((run, k) => {
    run.sum = [0];
    for (let i = 1; i < run.way.length; i++) run.sum.push(run.sum[i - 1] + Math.hypot(run.way[i][0] - run.way[i - 1][0], run.way[i][1] - run.way[i - 1][1]));
    // Each one sets out from where it was drawn, and not all at once.
    Object.assign(run, { k, s: run.sum[run.rest], v: 0, to: k % 2 ? 1 : -1, wait: 0.8 + k * 1.7, at: [] });
    put(run);
  });
  function put(run) {
    let i = 1;
    while (i < run.sum.length - 1 && run.sum[i] < run.s) i++;
    const t = (run.s - run.sum[i - 1]) / (run.sum[i] - run.sum[i - 1]),
      a = run.way[i - 1],
      b = run.way[i],
      p = (run.at = a.map((v, j) => v + (b[j] - v) * t));
    run.mesh.setMatrixAt(run.i, m.makeRotationZ(p[2]).setPosition(p[0], p[1], run.z).multiply(kinds[run.shape].inside));
    run.mesh.geometry.attributes.tone.setXYZ(run.i, p[3], p[4], p[5]);
    side.setFromUnitVectors(up, along.set(Math.cos(p[2]), Math.sin(p[2]), 0));
    barrels.setMatrixAt(run.k, m.makeRotationFromQuaternion(side).setPosition(p[0], p[1], run.z));
  }
  return {
    group,
    runs,
    /** `me`: where somebody walks, or null if there is nobody there. */
    advance(dt, me) {
      for (const run of runs) {
        if (run.wait > 0 && !run.v) {
          run.wait -= dt;
          continue;
        }
        const end = run.sum[run.sum.length - 1],
          left = run.to > 0 ? end - run.s : run.s,
          near = me && Math.hypot(me.x - run.at[0], me.y - run.at[1]) < CLOSE + (run.v ? 0 : 0.4),
          // It gathers way and loses it little by little: what hangs would swing.
          want = near ? 0 : Math.min(PACE, Math.sqrt(2 * 0.06 * Math.max(left, 0)) + 0.004);
        run.v += Math.max(-0.3 * dt, Math.min(0.07 * dt, want - run.v));
        if (!run.v) continue;
        run.s = Math.max(0, Math.min(end, run.s + run.to * run.v * dt));
        if (run.s <= 0 || run.s >= end) Object.assign(run, { v: 0, to: -run.to, wait: REST });
        put(run);
      }
      for (const { mesh } of kinds) (mesh.instanceMatrix.needsUpdate = true), (mesh.geometry.attributes.tone.needsUpdate = true);
      barrels.instanceMatrix.needsUpdate = true;
    },
  };
}
