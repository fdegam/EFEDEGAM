/**
 * The projects: one folder of drawer 023, and one page, for each. Only real,
 * finished work that may be public (the owner's decision). After editing:
 *
 *   node tools/build_portfolio.mjs
 *
 * writes their pages in portfolio/, the plain list of index.html and the
 * sitemap. The order here is the order everywhere.
 *
 * `slug`    address of its page: portfolio/<slug>/
 * `color`   the mark on its folder; `ink`, its titles (it must read on white)
 * `summary` one line, for lists and search engines
 * `social`  picture for links shared in messages (1200 × 630)
 * `images`  in assets/projects/<slug>/: `file`.webp for the page and
 *           `file`-z.webp to read it up close. `size`: "wide", "half" or
 *           "panel" (small, whole sheets). `heading` starts a section.
 */
export const projects = [
  {
    slug: "parasitar",
    title: "Parasitar",
    category: "Proyectos VIII A",
    color: "#ff7f00",
    ink: "#0b62c4",
    summary:
      "Un antiguo instituto se transforma en estufa fría, junto a una residencia, un colegio público y un centro ocupacional.",
    social: "assets/social/parasitar.jpg",
    facts: [
      ["Asignatura", "Proyectos VIII A"],
      ["Programa", "Estufa fría, residencia, colegio público y centro ocupacional"],
      ["Autoría", "Carlos Fernández Gámez"],
    ],
    images: [
      {
        file: "seccion",
        size: "wide",
        width: 1900,
        height: 1144,
        caption: "Sección, escala 1/30",
        alt: "Sección en perspectiva: a la izquierda, tres plantas del edificio cortadas; a la derecha, un volumen de listones de madera naranja, una pasarela y una escalera sobre el agua.",
      },
      {
        heading: "Estufa fría",
        text: "El antiguo instituto se transforma en una estructura semicerrada que aprovecha sistemas de calefacción pasivos para lograr un microclima en su interior. Gracias a su orientación y al uso de paneles de cristal se consigue sin consumo energético una climatización natural.",
        file: "axonometria",
        size: "wide",
        width: 1684,
        height: 916,
        caption: "Axonometría",
        alt: "Axonometría del edificio en ángulo, con la cubierta ajardinada, pérgolas y dos pasarelas naranjas que llegan desde la calle.",
      },
      {
        file: "vista",
        size: "wide",
        width: 1535,
        height: 603,
        caption: "Vista exterior",
        alt: "Vista desde el jardín: una persona de espaldas entre plantas, el edificio con su invernadero a la derecha y las pasarelas naranjas al fondo.",
      },
      {
        heading: "Fachada",
        file: "detalle",
        size: "half",
        width: 664,
        height: 535,
        caption: "Detalle: listones de madera como celosía, muro cortina y banco perimetral",
        alt: "Detalle de fachada en axonometría, con una persona sentada en el banco, el vidrio y los listones de madera.",
      },
      {
        heading: "Cuatro usos",
        file: "residencia",
        size: "half",
        width: 1035,
        height: 985,
        caption: "Residencia, sala de rehabilitación. Escala 1/100",
        alt: "Planta de la sala de rehabilitación, con cintas de andar y aparatos de ejercicio.",
      },
      {
        file: "estufa-fria",
        size: "half",
        width: 1031,
        height: 984,
        caption: "Estufa fría, azotea. Escala 1/100",
        alt: "Planta de la azotea, con filas de jardineras y pérgolas naranjas.",
      },
      {
        file: "centro-ocupacional",
        size: "half",
        width: 1039,
        height: 991,
        caption: "Centro ocupacional, taller de jardinería. Escala 1/100",
        alt: "Planta del taller de jardinería, con dos mesas largas y un huerto al lado.",
      },
      {
        file: "colegio",
        size: "half",
        width: 1023,
        height: 991,
        caption: "Colegio, sala de juegos. Escala 1/100",
        alt: "Planta de la sala de juegos, con un tobogán en el centro.",
      },
      {
        file: "panorama",
        size: "wide",
        width: 1900,
        height: 479,
        caption: "Vista general",
        alt: "Vista general del conjunto desde la plaza de agua, con las pasarelas y los volúmenes naranjas añadidos a los edificios.",
      },
      {
        heading: "Paneles completos",
        file: "panel-4",
        size: "panel",
        width: 900,
        height: 1274,
        caption: "Panel 4",
        alt: "Panel 4 completo de Parasitar.",
      },
      {
        file: "panel-5",
        size: "panel",
        width: 900,
        height: 1274,
        caption: "Panel 5",
        alt: "Panel 5 completo de Parasitar.",
      },
    ],
  },
];
/** Address of a project's page, from the root of the site. */
export const pageOf = (project) => `portfolio/${project.slug}/`;
