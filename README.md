# EFEDEGAM · Archivo personal

La sala 3D es la entrada de la web. Se carga directamente desde `index.html`, sin portada ni menú de acceso. Los proyectos tienen además **un enlace propio para enviar**, `portfolio/`: el mismo cajón 023, ya abierto, con la lista al lado. Usa el espacio aportado en Blender, su cámara de referencia y **la luz calculada por Cycles**, horneada en texturas.

Al entrar, una secuencia cinematográfica recorre la sala: espacio, EFEDEGAM, aceleración y frenazo frente al archivo. Los 156 cajones se abren y se cierran. El cajón «Proyectos 023» contiene una carpeta por proyecto real y ninguna de relleno: al pulsarla sale del cajón, se abre y su hoja blanca se convierte en la página del proyecto; otros cinco cajones tienen nombre (El vacío 099, Plantimanía, Película analógica, Teléfono, Acervo). Plantimanía suelta una enredadera dibujada a línea que invade la sala y lleva a la web de Plantimanía; Acervo revienta en hojas arrancadas de un libro, hace temblar todo el archivo y lleva a la biblioteca; los demás tienen su contenido pendiente.

## Desarrollo local

No se necesitan claves, paquetes ni compilación para ejecutar la web. Desde la raíz:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Abre la raíz del servidor en el navegador. Los módulos JavaScript requieren HTTP; no abras `index.html` mediante `file://`. Ctrl+C detiene el servidor.

## Uso

- Arrastra para mirar alrededor. Con el lienzo enfocado, usa WASD o flechas para caminar. También puedes pulsar el suelo para ir a ese punto y avanzar o retroceder con la rueda o la pinza táctil.
- La tecla «Ctrl» de la esquina superior izquierda (o la tecla Ctrl del teclado, pulsada sola) apaga y enciende las luces.
- Escape, un clic o un arrastre terminan la secuencia inicial. Con movimiento reducido no se reproduce.
- Pulsa cualquier cajón para abrirlo o cerrarlo. Los cajones con etiqueta acercan la cámara y muestran un panel.
- Pulsa un cajón con nombre para acercarte: vibra para indicar que se puede abrir. Púlsalo otra vez para abrirlo y otra para cerrarlo; al cerrarse, la cámara vuelve a donde estabas. El 023 se abre a la primera, también a través de la figura de luz, y hasta que se abre se agita solo de vez en cuando; pulsa una carpeta para ir a su proyecto; «Proyectos» o Escape la devuelven al cajón.
- En el paseo por el monasterio se anda libremente con W A S D o las flechas (Mayúsculas, más deprisa), se mira arrastrando y se va a un punto pulsando el suelo; en el móvil, con el mando del pulgar. El nombre del espacio, arriba, abre la lista de todos para ir a cualquiera sin andar; al pisar una escalera de caracol se llega a la planta donde desemboca, y la recta de la fachada sube al mirador. La lista empieza por la vista desde arriba, la de la llegada; desde allí se baja a cualquier espacio. Se sale con «Salir», al final de la lista, con Escape o con la flecha del navegador. Añadiendo `?debug` a la dirección sale un medidor de fluidez.
- No hay botones ni tarjetas de ayuda a la vista. Con el teclado (Tab) aparecen los de «Vista inicial», «Ir a proyectos», «Volver a explorar» y los del cajón. Escape permite volver a explorar.

Si el dispositivo no puede mostrar WebGL, los proyectos aparecen en una lista sobre la imagen estática de la sala. La lista, `portfolio/` y las páginas de los proyectos también funcionan sin JavaScript.

## Estructura

| Archivo                             | Responsabilidad                                             |
| ----------------------------------- | ----------------------------------------------------------- |
| `index.html`                        | Entrada: sala, controles y lista de proyectos sin 3D        |
| `portfolio/`                        | Cajón y lista, y una página por proyecto. **Las escribe `tools/build_portfolio.mjs`: no se editan a mano** |
| `assets/projects/`                  | Dibujos de cada proyecto, en dos tamaños                    |
| `styles/portfolio.css`              | Aspecto del portfolio y de los proyectos                    |
| `scripts/portfolio/drawer.js`       | Cajón 3D del portfolio y paso a cada proyecto               |
| `scripts/portfolio/project.js`      | Página de un proyecto: volver al cajón y ampliar dibujos    |
| `scripts/portfolio/bottle.js`       | Botella de «de Piedra y miel» en 3D: girar, inclinar, entrar |
| `scripts/portfolio/bottle-points.js` | La nube de puntos que forma la botella                     |
| `scripts/portfolio/panels.js`       | Paneles que salen alrededor de la botella, y su movimiento  |
| `scripts/portfolio/walk.js`        | Paseo libre por el monasterio, sala a sala; se entra pulsando la botella |
| `scripts/portfolio/walk-materials.js` | Piedra, madera, hierba y lo demás del paseo, sin imágenes   |
| `scripts/portfolio/walk-finish.js` | Materiales de las salas rehechas pieza a pieza: veta, sillares, acero, reflejos y las telas y chapas que se transparentan |
| `scripts/portfolio/walk-plants.js` | Jardines del claustro, la entrada y el apiario, árbol y cipreses de la portada y arbustos del cultivo: todo de puntos y hecho al llegar |
| `scripts/portfolio/walk-carts.js` | Los cuatro carros de la sala de barricas: van y vienen por su vía y se paran si alguien se acerca |
| `scripts/portfolio/walk-files.js` | Descarga y abre los archivos del paseo en segundo plano, para que la imagen no se pare |
| `scripts/space/archive.js`          | Archivo compartido por la sala y el portfolio: luz y cajones |
| `scripts/space/folders.js`          | Carpetas del cajón 023 y su animación                       |
| `scripts/space/poster.js`           | Cartel de la carpeta: se despliega al abrir y se pliega al volver |
| `styles/space.css`                  | Presentación y adaptación a pantallas                       |
| `styles/noscript.css`               | Acceso a los proyectos sin JavaScript                       |
| `scripts/space/app.js`              | La sala: renderizado, entrada, navegación y cajones         |
| `scripts/space/navigation.js`       | Movimiento, gestos y límites de la sala                     |
| `scripts/space/human-points.js`     | Nube de puntos de la figura, calculada en un _worker_       |
| `scripts/space/glow.js`             | Halo de los paneles de luz del techo                        |
| `scripts/space/smoke.js`            | Humo que el cursor mueve en las nubes de puntos             |
| `scripts/space/sound.js`            | Sonido sintetizado: fluorescentes, cajones, enredadera, figura  |
| `scripts/space/orb.js`              | Bola líquida azul de la entrada (mantener pulsado)          |
| `scripts/space/mercury.js`          | Título EFEDEGAM en mercurio líquido, en la entrada          |
| `scripts/space/pages.js`            | Acervo: hojas de papel en 3D que llevan a la biblioteca     |
| `scripts/space/tale.js`             | Texto de las hojas: «Caperucita roja» (Perrault, trad. 1883) |
| `scripts/space/liquid.js`           | Bola de cristal líquido: entrada y esfera de aplicaciones   |
| `scripts/projects.js`               | Lista editable de los proyectos: textos, datos e imágenes   |
| `scripts/space/stage.js`            | Fondo desenfocado de los primeros planos                    |
| `scripts/space/painting.js`         | Cuadros como escaneos 3D y postura del Modulor              |
| `scripts/space/apps-sphere.js`      | Esfera de aplicaciones y bola de cristal líquido            |
| `scripts/paintings.js`              | Cuadros (lo escribe `tools/prepare_paintings.py`)           |
| `scripts/apps.js`                   | Aplicaciones de la esfera: nombre, enlace y vistas          |
| `scripts/about.js`                  | Texto editable del «Sobre mí» (figura de luz)               |
| `scripts/space/cameras.js`          | Muro de cámaras de seguridad que siguen al visitante        |
| `scripts/drawers.js`                | Los seis cajones con nombre y su posición                   |
| `assets/models/`                    | Modelo GLB, texturas de luz y configuración                 |
| `assets/scene-preview/`             | Imagen de respaldo y procedencia                            |
| `assets/fonts/`                     | Fuentes locales y licencias                                 |
| `vendor/three/`                     | Three.js local, licencia e integridad                       |
| `tools/bake_lightmaps.py`           | Horneado Cycles y exportación del modelo desde Blender      |
| `tools/encode_lightmaps.py`         | Limpieza y codificación WebP de las texturas de luz         |
| `tools/encode_carpet.py`            | Foto de la moqueta como textura repetible                   |
| `tools/split_carpet_textures.py`    | Saca del GLB las texturas de la moqueta (modelo más ligero) |
| `tools/build_portfolio.mjs`         | Escribe `portfolio/`, la lista de `index.html` y el mapa del sitio |
| `tools/prepare_panels.py`           | Recorta los dibujos de las láminas (PDF o PNG) y los aligera |
| `tools/walk/`                      | Rehace las bóvedas de la iglesia, quita del modelo lo que no se ve, separa el interior para quien mira desde fuera, saca su nube de puntos y lo comprime por salas |
| `tools/walk/pieces.py`, `light.py`, `normals.py` | Vuelven a modelar cada sala pieza a pieza con sus mismas medidas, hornean su luz en una imagen y comprueban normales y desviaciones |
| `tools/walk/gaze.py`               | Segunda mirada, por rayos, a lo que se ve desde cada sala: recoge las piezas pequeñas que se escapan a `see.cjs` |
| `tools/walk/lights.py`             | Sitúa las luces eléctricas de los renders: apliques, luces de suelo, postes del mirador, apiario y coronas de barricas |
| `tools/walk/carts.py`              | Recupera del modelo original los carritos colgados de la sala de barricas, que al aligerar habían quedado deformes |
| `tools/walk/monsalud.py`           | Talla lo que la piedra antigua tiene en Monsalud: bóvedas y capiteles de la sala capitular, bóvedas del claustro, portada y fachada de la iglesia. Nunca toca la intervención |
| `tools/walk/rails.py`              | Lee en el modelo por dónde va la vía de los carros y comprueba que nunca se toquen ni rocen nada |
| `tools/walk/ground.py`             | Iguala el terreno con la puerta lateral de la iglesia, limpia su tarima y amplía por dónde se camina para rodear el monasterio |
| `tools/walk/beds.py`               | Busca la tierra libre de la entrada y del apiario, donde se planta como en el claustro |
| `tools/walk/trees.py`              | Sitúa el árbol y los cipreses de la portada, que no estaban en el modelo |
| `tools/walk/mirrors.cjs`           | Mira cada sala una vez y guarda lo que reflejan sus materiales, para no calcularlo al pasear |
| `tests/`                            | Comprobaciones de la entrada, acceso sin 3D e interacciones |

`espacio.html` solo redirige a la raíz para mantener los enlaces anteriores. La portada, la sala CSS, los antiguos menús y sus recursos se han retirado; permanecen en el historial de Git.

### Añadir un proyecto

1. Solo trabajos terminados que se puedan enseñar en público. Los de un estudio, cliente o concurso necesitan antes su permiso por escrito; hasta entonces no entran en el repositorio, ni ocultos.
2. Sus dibujos, en `assets/projects/<slug>/`: `nombre.webp` para la página y `nombre-z.webp` para ampliar. Con láminas en PDF o PNG, añade los recortes a `tools/prepare_panels.py` y ejecútalo. Imagen para compartir el enlace (1200 × 630) en `assets/social/`.
3. Su entrada en `scripts/projects.js`. Los textos son los del propietario: no se inventan.
4. Escribe las páginas:

```sh
node tools/build_portfolio.mjs
```

La biblioteca de inspiración está en [REFERENCIAS.md](REFERENCIAS.md). Las instrucciones de desarrollo y privacidad están en [AGENTS.md](AGENTS.md); las skills de `.agents/skills/` no se cargan en la web.

## Comprobaciones

Requieren Python, Playwright para Python y Chromium, disponibles en el entorno preparado. Son herramientas de desarrollo, no dependencias de los visitantes:

```sh
python3 tests/check_site.py
python3 tests/check_space.py
python3 tests/check_portfolio.py
```

Cada programa inicia y cierra un servidor local. El primero comprueba la entrada directa a la sala, los proyectos sin JavaScript, móvil y la redirección antigua. El segundo verifica cámara, movimiento, límites, selección real del modelo, ida y vuelta a un proyecto, tacto y recuperación ante fallos de WebGL. El tercero, el portfolio: lista y carpetas, animación, teclado, móvil, sin 3D, sin JavaScript y con movimiento reducido. La prueba 3D usa renderizado por software; no demuestra rendimiento en teléfonos físicos.

## Buscadores

En la cabecera de `index.html` están la descripción que suele mostrar Google, la dirección oficial (`canonical`), la ficha del autor (JSON-LD: solo nombre, sin datos de contacto) y las etiquetas para compartir el enlace, con la foto `assets/social/sala.jpg` (1200 × 630). El título es solo «EFEDEGAM», por decisión del propietario. `sitemap.xml` se envía desde Google Search Console; no hay `robots.txt` porque en una subcarpeta los buscadores lo ignoran. `portfolio/` y cada proyecto llevan lo mismo, con su propia foto. Si cambia la dirección de la web, hay que cambiarla en `index.html`, `espacio.html`, `tools/build_portfolio.mjs`, `tests/check_site.py` y `tests/check_portfolio.py`, y volver a escribir las páginas.

## Modelo, privacidad y publicación

Consulta [ESPACIO_INTERACTIVO.md](docs/ESPACIO_INTERACTIVO.md) para los controles, el horneado, la calibración y las limitaciones. El `.blend` original permanece fuera del repositorio. Three.js 0.180.0 y las fuentes se sirven localmente, sin CDN, rastreo ni claves. La luz difusa es la de Cycles; los brillos y el terciopelo de la moqueta se calibran contra el render de referencia.

No guardes datos personales ni secretos en archivos, imágenes, capturas o historial. `.gitignore` ayuda a prevenir errores; no sustituye la revisión. Antes de subir o publicar, revisa los archivos y solicita autorización explícita del propietario. Un envío a `main` puede activar GitHub Pages si está configurado.
