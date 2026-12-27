import * as THREE from "../../vendor/three/build/three.module.min.js";

/**
 * The project's panels, in a ring around the bottle. They come out from
 * behind it one after another, and what is alive in each one moves: see `alive`
 * in scripts/projects.js.
 */
const RATIO = 900 / 1275;
const KINDS = { float: 1, flap: 2, sway: 3, blink: 4, fly: 5, drip: 6 };
const MOST = 16;

const FRAGMENT = /* glsl */ `
  varying vec2 U;
  uniform sampler2D map;
  uniform float time, shown, picked, life;
  uniform vec4 zone[${MOST}];
  uniform vec2 kind[${MOST}];
  void main() {
    vec2 p = vec2(U.x, 1. - U.y), moved = vec2(0.); // from the top left, as in the drawing
    float glow = 0.;
    if (life > 0.) for (int i = 0; i < ${MOST}; i++) {
      float k = kind[i].x;
      if (k < .5) break;
      vec4 z = zone[i];
      vec2 q = (p - z.xy) / z.zw;
      float inside = 1. - smoothstep(.62, 1., length(q)), t = time + kind[i].y;
      if (inside <= 0.) continue;
      if (k < 1.5) moved += inside * vec2(sin(t * .9) * .0085, sin(t * 1.7) * .0055 + sin(t * .6) * .0035);
      else if (k < 2.5) moved += inside * vec2(q.x * abs(q.x) * z.z * .30 * abs(sin(t * 7.)) * step(.2, sin(t * .7) + .9), sin(t * 2.1) * .0016);
      else if (k < 3.5) moved += (1. - smoothstep(.7, 1., max(abs(q.x), abs(q.y)))) * (.5 - .5 * q.y) * vec2(sin(t * 1.1 + p.x * 19.) + .5 * sin(t * 2.3 + p.x * 47. + p.y * 30.), 0.) * .0052;
      else if (k < 4.5) glow += (1. - smoothstep(0., 1., length(q))) * pow(.5 + .5 * sin(t * 2.4), 6.);
      else if (k < 5.5) moved += inside * vec2(sin(t * .8) * .007, sin(t * 1.3) * .004) + inside * vec2(0., q.y * z.w * .5 * sin(t * 9.));
      else moved += inside * vec2(0., (.5 + .5 * q.y) * .0055 * (.5 + .5 * sin(t * 1.4)));
    }
    p -= moved * life;
    vec3 ink = texture2D(map, vec2(p.x, 1. - p.y)).rgb;
    ink += vec3(1., .12, .05) * glow * .8 * life;
    vec3 colour = ink;
    // A hair of shade at the edge of the paper.
    vec2 e = min(U, 1. - U) * vec2(${RATIO.toFixed(4)}, 1.);
    colour *= 1. - .10 * (1. - smoothstep(0., .004, min(e.x, e.y)));
    float line = 1. - smoothstep(.004, .006, min(e.x, e.y));
    colour = mix(colour, vec3(.76, .23, .08), line * picked);
    gl_FragColor = vec4(colour, smoothstep(0., .12, shown));
  }`;
const SHADE = /* glsl */ `
  varying vec2 U;
  uniform float shown;
  void main() {
    vec2 d = abs(U * 2. - 1.) * vec2(1.16);
    vec2 s = 1. - smoothstep(vec2(.80), vec2(1.16), d);
    gl_FragColor = vec4(.16, .12, .07, .26 * s.x * s.y * shown);
  }`;
const VERTEX = "varying vec2 U; void main() { U = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }";
const clamp = THREE.MathUtils.clamp;

export function ringOfPanels(links, { reduced, anisotropy }) {
  const group = new THREE.Group();
  const sheet = new THREE.PlaneGeometry(RATIO, 1);
  const layout = { height: 5.5, y: 0, back: -4.2, radius: 12, half: 7, behind: true };
  const move = { at: 0, speed: 0, to: null, held: false, pause: false };
  let since = null, // seconds since they start to come out
    time = 0,
    gap = 1,
    round = 1,
    started = false;

  const panels = links.map((link, i) => {
    const zone = Array.from({ length: MOST }, () => new THREE.Vector4()),
      kind = Array.from({ length: MOST }, () => new THREE.Vector2());
    JSON.parse(link.dataset.alive || "[]").slice(0, MOST).forEach(([name, x, y, w, h], k) => {
      zone[k].set(x, y, w, h);
      kind[k].set(KINDS[name], k * 1.7 + i * 0.9);
    });
    const shown = { value: 0 };
    const uniforms = { map: { value: null }, time: { value: 0 }, picked: { value: 0 }, life: { value: 0 }, shown, zone: { value: zone }, kind: { value: kind } };
    const mesh = new THREE.Mesh(sheet, new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, transparent: true }));
    const shade = new THREE.Mesh(sheet, new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: SHADE, uniforms: { shown }, transparent: true, depthWrite: false }));
    shade.scale.set(1.16, 1.16, 1);
    shade.position.set(0, -0.025, -0.012);
    mesh.add(shade);
    mesh.visible = false;
    group.add(mesh);
    const panel = { link, mesh, uniforms, i, ready: false, born: null };
    // The picture of the page itself: it is not asked for twice.
    const image = link.querySelector("img");
    image.loading = "eager";
    image.decode().then(() => {
      const map = new THREE.Texture(image);
      map.colorSpace = THREE.NoColorSpace;
      map.anisotropy = anisotropy;
      map.needsUpdate = true;
      uniforms.map.value = map;
      panel.ready = true;
      api.changed();
    }, () => {});
    return panel;
  });

  /** Along the ring, the short way round. */
  const wrap = (x) => x - round * Math.round(x / round);
  const along = (panel) => wrap(panel.i * gap + gap / 2 - move.at);

  const api = {
    group,
    move,
    panels,
    changed() {},
    layout(values) {
      Object.assign(layout, values);
      const width = layout.height * RATIO;
      const before = gap;
      gap = Math.max(width * 1.12, (2 * layout.half + 2.4 * width) / panels.length);
      round = gap * panels.length;
      move.at = started ? (move.at * gap) / before : gap; // the first two, one on each side
      started = true;
    },
    comeOut() {
      since ??= 0;
    },
    /** Turns until this panel is beside the bottle. */
    bring(i) {
      const width = layout.height * RATIO;
      const aside = layout.behind ? Math.max(0, Math.min(layout.half - width * 0.55, width * 0.5 + 1.8)) : 0;
      const x = wrap(panels[i].i * gap + gap / 2 - move.at);
      move.to = move.at + x - (x < 0 ? -aside : aside);
    },
    pick(i) {
      panels.forEach((p) => (p.uniforms.picked.value = p.i === i ? 1 : 0));
    },
    get out() {
      return since ?? -1;
    },
    /** Moves on; true while it needs to be drawn again. */
    advance(dt, near) {
      if (since === null) return false;
      since += dt;
      if (!reduced()) time += dt;
      if (move.to !== null && !move.held) {
        const left = move.to - move.at;
        move.at += left * (reduced() ? 1 : 1 - Math.exp(-4 * dt));
        move.speed = 0;
        if (Math.abs(left) < 0.004) move.to = null;
      } else if (!move.held) {
        const drift = move.pause || reduced() || near ? 0 : 0.24;
        move.speed += (drift - move.speed) * (1 - Math.exp(-1.8 * dt));
        move.at += move.speed * dt;
      }
      return !reduced() || move.to !== null;
    },
    place(near) {
      const width = layout.height * RATIO;
      for (const panel of panels) {
        const { mesh, uniforms } = panel;
        const x = along(panel);
        if (since !== null && panel.ready && panel.born === null) {
          // One after another, the ones beside the bottle first.
          const rank = panels.filter((p) => Math.abs(along(p)) < Math.abs(x) - 1e-6).length;
          panel.born = since + (reduced() ? 0 : rank * 0.28);
        }
        const age = panel.born === null ? -1 : since - panel.born;
        const out = reduced() ? +(age >= 0) : clamp(age / 1.7, 0, 1);
        const eased = 1 - (1 - out) ** 3;
        uniforms.shown.value = clamp(out * 4, 0, 1) * (1 - near);
        uniforms.life.value = reduced() ? 0 : clamp((age - 1.7) / 1.5, 0, 1);
        uniforms.time.value = time;
        const angle = (x * eased) / layout.radius;
        mesh.visible = out > 0 && near < 0.99 && Math.abs(angle) < 1.35 && Math.abs(x) < layout.half + 1.6 * width;
        mesh.position.set(Math.sin(angle) * layout.radius, layout.y, layout.back + (1 - Math.cos(angle)) * layout.radius);
        mesh.rotation.y = -angle;
        mesh.scale.setScalar(layout.height * (0.42 + 0.58 * eased));
        mesh.renderOrder = 1 + (mesh.position.z - layout.back) / 100;
        mesh.children[0].renderOrder = mesh.renderOrder - 0.001;
      }
    },
  };
  return api;
}
