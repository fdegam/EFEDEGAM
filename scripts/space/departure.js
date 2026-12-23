/**
 * Leaving for another of the owner's sites (Plantimanía, the library) without
 * a wait: it gets ready while the animation plays, not after it.
 *
 * `warm` brings its page, code and styles to the browser's cache. `prerender`
 * asks the browser to have it drawn, out of sight: then it opens at once
 * (Chrome, Edge; the others keep what `warm` brought). Both only for sites
 * on this same address: nobody else hears of the visit in advance.
 */
const here = (url) => new URL(url, location.href).origin === location.origin;
const warmed = new Set();
const asked = new Set();

export async function warm(url) {
  if (!here(url) || warmed.has(url)) return;
  warmed.add(url);
  try {
    const page = await fetch(url, { priority: "low" });
    if (!page.ok) return;
    const doc = new DOMParser().parseFromString(await page.text(), "text/html");
    const parts = doc.querySelectorAll('script[src], link[rel~="stylesheet"][href], link[rel~="modulepreload"][href]');
    await Promise.all(
      [...parts]
        .map((el) => new URL(el.getAttribute("src") ?? el.getAttribute("href"), url).href)
        .filter(here)
        .map((part) => fetch(part, { priority: "low" }).then((r) => r.blob())),
    );
  } catch {
    warmed.delete(url); // it will load when it opens, as always
  }
}

export function prerender(url) {
  if (!here(url) || asked.has(url) || !HTMLScriptElement.supports?.("speculationrules")) return;
  asked.add(url);
  const rules = document.createElement("script");
  rules.type = "speculationrules";
  rules.textContent = JSON.stringify({ prerender: [{ urls: [url], eagerness: "immediate" }] });
  document.head.append(rules);
}
