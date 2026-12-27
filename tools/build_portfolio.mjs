/** Writes, from scripts/projects.js, everything that lists the projects:
 *
 *    node tools/build_portfolio.mjs
 *
 * portfolio/index.html (the drawer), portfolio/<slug>/index.html (a page for
 * each), the plain list of index.html and sitemap.xml. They are ordinary
 * pages: they read without JavaScript and without 3D. No dependencies, no
 * network access, no publication.
 */
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { pageOf, projects } from "../scripts/projects.js";

const HOME = "https://fdegam.github.io/EFEDEGAM/";
const NAME = "Carlos Fernández Gámez";
const root = new URL("../", import.meta.url);
const escape = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
  );
const two = (n) => String(n).padStart(2, "0");
/** JSON inside a <script>: it may not close the tag. */
const json = (data) => JSON.stringify(data).replace(/</g, "\\u003c");

const head = ({ up, title, description, path, image, imageAlt, card, color, extra = "" }) => `<!doctype html>
<!-- Written by tools/build_portfolio.mjs from scripts/projects.js: do not edit here. -->
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="theme-color" content="${color}" />
    <title>${escape(title)}</title>
    <meta name="description" content="${escape(description)}" />
    <link rel="canonical" href="${HOME}${path}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="EFEDEGAM" />
    <meta property="og:locale" content="es_ES" />
    <meta property="og:title" content="${escape(title)}" />
    <meta property="og:description" content="${escape(description)}" />
    <meta property="og:url" content="${HOME}${path}" />
    <meta property="og:image" content="${HOME}${image}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${escape(imageAlt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <script type="application/ld+json">${json(card)}</script>
    <link rel="icon" href="${up}assets/icons/orb-v1-32.png" sizes="32x32" type="image/png" />
    <link rel="icon" href="${up}assets/icons/orb-v1-64.png" sizes="64x64" type="image/png" />
    <link rel="apple-touch-icon" href="${up}assets/icons/orb-v1-180.png" />
    <link rel="stylesheet" href="${up}styles/portfolio.css" />${extra}
  </head>`;

const person = { "@type": "Person", name: NAME, url: HOME };

function drawerPage() {
  const description = `Proyectos de ${NAME}: el cajón 023 del archivo EFEDEGAM.`;
  const rows = projects
    .map(
      (project, i) => `
          <li style="--mark: ${project.color}">
            <a href="${project.slug}/" data-project="${i}">
              <span class="row-number">${two(i + 1)}</span>
              <span class="row-title">${escape(project.title)}</span>
              <span class="row-category">${escape(project.category)}</span>
            </a>
          </li>`,
    )
    .join("");
  const preload = ["vendor/three/build/three.module.min.js", "vendor/three/build/three.core.min.js", "vendor/three/addons/loaders/GLTFLoader.js", "vendor/three/addons/utils/BufferGeometryUtils.js", "vendor/three/addons/libs/meshopt_decoder.module.js", "scripts/space/archive.js", "scripts/space/reveal.js", "scripts/space/folders.js", "scripts/space/labels.js", "scripts/space/departure.js", "scripts/drawers.js", "scripts/projects.js"]
    .map((file) => `\n    <link rel="modulepreload" href="../${file}" />`)
    .join("");
  return `${head({
    up: "../",
    title: `${NAME} · Portfolio`,
    description,
    path: "portfolio/",
    image: "assets/social/portfolio.jpg",
    imageAlt: "Un cajón de archivo abierto, lleno de carpetas de cartón.",
    color: "#e3e3e0",
    card: {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      url: `${HOME}portfolio/`,
      name: `${NAME} · Portfolio`,
      inLanguage: "es",
      description,
      author: person,
      hasPart: projects.map((p) => ({ "@type": "CreativeWork", name: p.title, url: HOME + pageOf(p) })),
    },
    extra: `
    <script type="importmap">
      { "imports": { "three": "../vendor/three/build/three.module.min.js" } }
    </script>
    <script type="module" src="../scripts/portfolio/drawer.js"></script>${preload}
    <link rel="preload" href="../assets/models/room.json" as="fetch" crossorigin />
    <link rel="preload" href="../assets/models/room.glb" as="fetch" crossorigin />
    <link rel="preload" href="../assets/models/lightmaps/archive.webp" as="image" crossorigin />
    <link rel="preload" href="../assets/models/lightmaps/env.webp" as="image" crossorigin />`,
  })}
  <body class="drawer-page">
    <canvas id="drawerCanvas" class="drawer-canvas" aria-hidden="true"></canvas>
    <main class="index">
      <header>
        <h1>${NAME}</h1>
        <p class="index-kind">Arquitectura</p>
      </header>
      <nav aria-label="Proyectos">
        <ol class="rows">${rows}
        </ol>
      </nav>
      <footer><a class="quiet" href="../">Entrar en el archivo</a></footer>
    </main>
  </body>
</html>
`;
}

function figure(project, image, first) {
  const src = `../../assets/projects/${project.slug}/${image.file}`;
  const sizes = { wide: "min(100vw, 1500px)", half: "(max-width: 760px) 100vw, 720px", strip: "(max-width: 760px) 50vw, 350px", panel: "(max-width: 760px) 50vw, 360px" }[image.size];
  return `
          <figure class="${image.size}">
            <a href="${src}-z.webp" class="look" aria-label="Ampliar: ${escape(image.caption)}">
              <img src="${src}.webp" width="${image.width}" height="${image.height}" sizes="${sizes}" alt="${escape(image.alt)}"${first ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async" />
            </a>
            <figcaption>${escape(image.caption)}</figcaption>
          </figure>`;
}

/**
 * What opens the page: the bottle, to turn by hand, and the panels, which come
 * out from behind it. Without 3D, its picture and the panels in a row.
 */
function stage(project) {
  const { bottle, panels } = project;
  const at = `../../assets/projects/${project.slug}/`;
  return `
        <section class="stage" data-bottle="${at}${bottle.label}.webp"${bottle.walk ? ` data-walk="${at}${bottle.walk}"` : ""} aria-label="Botella y paneles">
          <div class="stage-box">
            <img src="${at}${bottle.file}.webp" width="${bottle.width}" height="${bottle.height}" alt="${escape(bottle.alt)}" fetchpriority="high" />
          </div>
          <ul class="panels">${panels
            .map(
              (panel) => `
            <li><a href="${at}${panel.file}-z.webp" class="look" aria-label="Ampliar: ${escape(panel.caption)}" data-alive="${escape(JSON.stringify(panel.alive))}">
              <img src="${at}${panel.file}.webp" width="${panel.width}" height="${panel.height}" alt="${escape(panel.alt)}" decoding="async" />
            </a></li>`,
            )
            .join("")}
          </ul>
${
            bottle.walk
              ? `          <p class="stage-walk" hidden><strong>${escape(bottle.walkHint[1])}</strong> <span>${escape(bottle.walkHint[0])}</span></p>
`
              : ""
          }          <p class="stage-hint">${escape(bottle.hint)} <span class="stage-near">${escape(bottle.nearHint)}</span> ${escape(bottle.panelsHint)}</p>
        </section>`;
}

/** Tall narrow drawings that follow each other stand in one row. */
function figures(project, images) {
  let html = "";
  for (let i = 0; i < images.length; i++) {
    let end = i;
    while (images[end]?.size === "strip") end++;
    if (end - i > 1) {
      html += `
          <div class="strips">${images.slice(i, end).map((image) => figure(project, image)).join("")}
          </div>`;
      i = end - 1;
    } else html += figure(project, images[i]);
  }
  return html;
}
/** A single small drawing stands beside its heading; with text, the first one. */
function layout({ heading, text, images }) {
  if (!heading || images[0].size === "wide" || images[0].size === "panel") return "";
  const alone = images.length === 1 || (images[1].size === "strip" && images[0].size === "half");
  return alone && (text || images.length === 1) ? ' class="aside"' : "";
}

function projectPage(project, i) {
  const next = projects[(i + 1) % projects.length];
  const [hero, ...rest] = project.images;
  // A heading opens a section, with the drawings that follow it.
  const sections = [];
  for (const image of rest) {
    if (image.heading || !sections.length) sections.push({ heading: image.heading, text: image.text, images: [] });
    sections.at(-1).images.push(image);
  }
  const body = sections
    .map(
      ({ heading, text, images }) => `
        <section${layout({ heading, text, images })}>${heading ? `
          <div class="words">
            <h2>${escape(heading)}</h2>${text ? `
            <p>${escape(text)}</p>` : ""}
          </div>` : ""}${figures(project, images)}
        </section>`,
    )
    .join("");
  return `${head({
    up: "../../",
    title: `${project.title} · ${NAME}`,
    description: project.description ?? project.summary,
    path: pageOf(project),
    image: project.social,
    imageAlt: hero.alt,
    color: "#ffffff",
    card: {
      "@context": "https://schema.org",
      "@type": "CreativeWork",
      name: project.title,
      url: HOME + pageOf(project),
      inLanguage: "es",
      description: project.summary,
      image: HOME + project.social,
      author: person,
    },
    extra: `
    <script type="module" src="../../scripts/portfolio/project.js"></script>`,
  })}
  <body class="project-page" style="--mark: ${project.color}; --title: ${project.ink}">
    <header class="top">
      <a id="back" class="quiet" href="../">Proyectos</a>
      <a class="quiet" href="../">${NAME}</a>
    </header>
    <main>
      <article>${project.bottle ? stage(project) : ""}
        <div class="opening">
          <h1>${escape(project.title)}</h1>
          <p class="summary">${escape(project.summary)}</p>
          <dl>${project.facts
            .map(
              ([name, value]) => `
            <div><dt>${escape(name)}</dt><dd>${escape(value)}</dd></div>`,
            )
            .join("")}
          </dl>
        </div>
        <section class="hero">${figure(project, hero, !project.bottle)}
        </section>${body}
      </article>
    </main>
    <footer class="end">${next === project ? "" : `
      <a class="next" href="../${next.slug}/"><span>Siguiente proyecto</span> ${escape(next.title)}</a>`}
      <a class="quiet" href="../">Todos los proyectos</a>
    </footer>
  </body>
</html>
`;
}

async function write(path, text) {
  await mkdir(new URL("./", new URL(path, root)), { recursive: true });
  await writeFile(new URL(path, root), text);
}
await write("portfolio/index.html", drawerPage());
for (const [i, project] of projects.entries()) await write(`${pageOf(project)}index.html`, projectPage(project, i));
// The page of a project that is no longer in the list goes too.
for (const entry of await readdir(new URL("portfolio/", root), { withFileTypes: true }))
  if (entry.isDirectory() && !projects.some((p) => p.slug === entry.name)) await rm(new URL(`portfolio/${entry.name}/index.html`, root), { force: true });

const home = await readFile(new URL("index.html", root), "utf8");
const marker = /<!-- PROJECT_FALLBACK:start -->[\s\S]*?<!-- PROJECT_FALLBACK:end -->/;
if (!marker.test(home)) throw new Error("Native project fallback markers not found.");
const list = projects
  .map(
    (project) => `
            <a href="${pageOf(project)}">
              <span class="fallback-title">${escape(project.title)}</span>
              <span class="fallback-category">${escape(project.category)}</span>
              <span>${escape(project.summary)}</span>
            </a>`,
  )
  .join("\n");
await write(
  "index.html",
  home.replace(marker, () => `<!-- PROJECT_FALLBACK:start -->${list}\n            <!-- PROJECT_FALLBACK:end -->`),
);
const places = ["", "portfolio/", ...projects.map(pageOf)];
await write(
  "sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${places.map((path) => `  <url>\n    <loc>${HOME}${path}</loc>\n  </url>`).join("\n")}
</urlset>
`,
);
console.log(`Páginas: ${places.length}`);
