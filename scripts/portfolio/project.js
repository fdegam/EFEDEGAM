/**
 * A project's page. It reads without this file; here it learns to go back to
 * the drawer it came out of, and to enlarge its drawings.
 */
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const slug = location.pathname.split("/").filter(Boolean).at(-1);

function origin() {
  try {
    return sessionStorage.getItem("efedegam:origen");
  } catch {
    return null;
  }
}
/** From the room, back to the room with its drawer open; else to the list. */
function goBack() {
  const room = origin() === "sala";
  const url = new URL(room ? `../../?sinintro&carpeta=${slug}` : `../?carpeta=${slug}`, location.href);
  // If the drawer is the page just left, the browser still has it whole.
  const from = document.referrer && new URL(document.referrer);
  const kept = from && from.origin === url.origin && from.pathname === url.pathname && history.length > 1;
  document.body.classList.add("is-closing");
  setTimeout(() => (kept ? history.back() : location.assign(url)), reduced.matches ? 0 : 260);
}
const plain = (event) => !(event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
for (const link of document.querySelectorAll('a[href="../"]'))
  link.addEventListener("click", (event) => {
    if (!plain(event)) return;
    event.preventDefault();
    goBack();
  });
addEventListener("pageshow", () => document.body.classList.remove("is-closing"));

/* The drawings, up close: first whole; pressed again, at full detail. */
const viewer = document.createElement("dialog");
viewer.className = "viewer";
viewer.innerHTML = `<button type="button" class="viewer-close" aria-label="Cerrar">×</button><div class="viewer-scroll"><img alt="" /></div>`;
document.body.append(viewer);
const scroll = viewer.querySelector(".viewer-scroll");
const image = viewer.querySelector("img");
let opener = null;
for (const link of document.querySelectorAll(".look"))
  link.addEventListener("click", (event) => {
    if (!plain(event)) return;
    event.preventDefault();
    opener = link;
    const small = link.querySelector("img");
    viewer.classList.remove("is-close");
    viewer.setAttribute("aria-label", small.alt);
    image.alt = small.alt;
    // The one already on the page shows until the detailed one arrives.
    image.src = small.currentSrc || small.src;
    const ratio = small.getAttribute("width") / small.getAttribute("height");
    image.style.aspectRatio = ratio;
    image.style.setProperty("--ratio", ratio);
    const large = new Image();
    large.src = link.href;
    large.decode().then(
      () => opener === link && viewer.open && (image.src = large.src),
      () => {},
    );
    viewer.showModal();
  });
image.addEventListener("click", (event) => {
  const r = image.getBoundingClientRect();
  const x = (event.clientX - r.left) / r.width,
    y = (event.clientY - r.top) / r.height;
  if (viewer.classList.toggle("is-close")) {
    const s = scroll.getBoundingClientRect();
    scroll.scrollTo(x * image.offsetWidth - s.width / 2, y * image.offsetHeight - s.height / 2);
  }
});
scroll.addEventListener("click", (event) => event.target === scroll && viewer.close());
viewer.querySelector(".viewer-close").addEventListener("click", () => viewer.close());
viewer.addEventListener("close", () => {
  image.removeAttribute("src");
  opener?.focus({ preventScroll: true });
  opener = null;
});
addEventListener("keydown", (event) => event.key === "Escape" && !viewer.open && !event.defaultPrevented && goBack());

/* The bottle and the panels, in 3D; if they can't be, their pictures stay. */
const stage = document.querySelector("[data-bottle]");
if (stage)
  import("./bottle.js").then(({ raise }) => raise(stage)).catch(() => stage.classList.add("is-flat"));
