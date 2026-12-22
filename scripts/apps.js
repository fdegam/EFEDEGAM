/**
 * The applications in the sphere above the head (scripts/space/apps-sphere.js).
 * To add one: its views in assets/apps/atlas.webp (tools/build_apps_atlas.py),
 * the cells they take, and an entry here. Without `url` it is only shown.
 */
const range = (from, to) => Array.from({ length: to - from }, (_, i) => from + i);
export const apps = {
  list: [
    { id: "plantimania", name: "Plantimanía", url: "https://fdegam.github.io/Plantimania-a/" },
    { id: "simply", name: "SIMply Creator", url: "https://fdegam.github.io/SIMply-Creator/" },
    { id: "biblioteca", name: "Mi biblioteca", url: "https://fdegam.github.io/https-github.com-fdegam-mi-biblioteca/" },
    // Work material: only its name until the owner says what can be public.
    { id: "serdel", name: "Portal de Serdel", url: null },
  ],
  atlas: {
    src: "assets/apps/atlas.webp",
    columns: 8,
    rows: 8,
    cells: { plantimania: range(0, 20), simply: range(20, 40), biblioteca: range(40, 60), serdel: range(60, 64) },
  },
};
