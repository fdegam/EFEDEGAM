# EFEDEGAM · Archivo personal

La sala 3D **es el portfolio**. Se carga directamente al entrar en la web, desde `index.html`, sin portada ni menú de acceso. Usa el espacio aportado en Blender, su cámara de referencia y **la luz calculada por Cycles**, horneada en texturas.

Al entrar, una secuencia cinematográfica recorre la sala: espacio, EFEDEGAM, aceleración y frenazo frente al archivo. Los 156 cajones se abren y se cierran. El cajón «Proyectos 023» contiene seis fichas de ejemplo; otros cinco cajones tienen nombre (El vacío 099, Plantimanía, Película analógica, Teléfono, Acervo). Plantimanía suelta una enredadera dibujada a línea que invade la sala y lleva a la web de Plantimanía; Acervo revienta en hojas arrancadas de un libro, hace temblar todo el archivo y lleva a la biblioteca; los demás tienen su contenido pendiente. Los trabajos y textos siguen siendo provisionales.

## Desarrollo local

No se necesitan claves, paquetes ni compilación para ejecutar la web. Desde la raíz:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Abre la raíz del servidor en el navegador. Los módulos JavaScript requieren HTTP; no abras `index.html` mediante `file://`. Ctrl+C detiene el servidor.

## Uso

- Arrastra para mirar alrededor. Con el lienzo enfocado, usa WASD o flechas para caminar. También puedes pulsar el suelo para ir a ese punto y avanzar o retroceder con la rueda o la pinza táctil.
- La tecla «Ctrl» de la esquina superior izquierda (o la tecla Ctrl del teclado, pulsada sola) apaga y enciende las luces.
- «Saltar entrada», Escape o un clic terminan la secuencia inicial. Con movimiento reducido no se reproduce.
- Pulsa cualquier cajón para abrirlo o cerrarlo. Los cajones con etiqueta acercan la cámara y muestran un panel.
- Pulsa un cajón con nombre para acercarte: vibra para indicar que se puede abrir. Púlsalo otra vez para abrirlo y otra para cerrarlo; al cerrarse, la cámara vuelve a donde estabas. En el 023, pulsa una carpeta para ver su ficha.
- No hay botones ni tarjetas de ayuda a la vista. Con el teclado (Tab) aparecen los de «Vista inicial», «Ir a proyectos», «Volver a explorar» y los del cajón. Escape cierra primero la ficha y después permite volver a explorar.

Si el dispositivo no puede mostrar WebGL, las mismas fichas se pueden consultar en la propia página, sobre la imagen estática de la sala. También están disponibles sin JavaScript. No existe una segunda versión del portfolio detrás de un menú.

## Estructura

| Archivo                             | Responsabilidad                                             |
| ----------------------------------- | ----------------------------------------------------------- |
| `index.html`                        | Entrada única: sala, controles, fichas y alternativa nativa |
| `styles/space.css`                  | Presentación y adaptación a pantallas                       |
| `styles/noscript.css`               | Acceso a las fichas sin JavaScript                          |
| `scripts/space/app.js`              | Renderizado, luz horneada, cajones, entrada y fichas        |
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
| `scripts/projects.js`               | Fuente editable de las fichas de ejemplo                    |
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
| `tools/update_project_fallback.mjs` | Sincronización del contenido nativo con los proyectos       |
| `tests/`                            | Comprobaciones de la entrada, acceso sin 3D e interacciones |

`espacio.html` solo redirige a la raíz para mantener los enlaces anteriores. La portada, la sala CSS, los antiguos menús y sus recursos se han retirado; permanecen en el historial de Git.

Después de editar `scripts/projects.js`, actualiza las fichas nativas con Node.js:

```sh
node tools/update_project_fallback.mjs
```

La biblioteca de inspiración está en [REFERENCIAS.md](REFERENCIAS.md). Las instrucciones de desarrollo y privacidad están en [AGENTS.md](AGENTS.md); las skills de `.agents/skills/` no se cargan en la web.

## Comprobaciones

Requieren Python, Playwright para Python y Chromium, disponibles en el entorno preparado. Son herramientas de desarrollo, no dependencias de los visitantes:

```sh
python3 tests/check_site.py
python3 tests/check_space.py
```

Cada programa inicia y cierra un servidor local. El primero comprueba la entrada directa a la sala, las fichas sin JavaScript, móvil y la redirección antigua. El segundo verifica cámara, movimiento, límites, selección real del modelo, fichas, tacto y recuperación ante fallos de WebGL. La prueba 3D usa renderizado por software; no demuestra rendimiento en teléfonos físicos.

## Buscadores

En la cabecera de `index.html` están la descripción que suele mostrar Google, la dirección oficial (`canonical`), la ficha del autor (JSON-LD: solo nombre, sin datos de contacto) y las etiquetas para compartir el enlace, con la foto `assets/social/sala.jpg` (1200 × 630). El título es solo «EFEDEGAM», por decisión del propietario. `sitemap.xml` se envía desde Google Search Console; no hay `robots.txt` porque en una subcarpeta los buscadores lo ignoran. Las fichas de ejemplo llevan `data-nosnippet` para que no aparezcan como resumen: quítalo cuando haya proyectos reales. Si cambia la dirección de la web, hay que cambiarla en `index.html`, `espacio.html`, `sitemap.xml` y `tests/check_site.py`.

## Modelo, privacidad y publicación

Consulta [ESPACIO_INTERACTIVO.md](docs/ESPACIO_INTERACTIVO.md) para los controles, el horneado, la calibración y las limitaciones. El `.blend` original permanece fuera del repositorio. Three.js 0.180.0 y las fuentes se sirven localmente, sin CDN, rastreo ni claves. La luz difusa es la de Cycles; los brillos y el terciopelo de la moqueta se calibran contra el render de referencia.

No guardes datos personales ni secretos en archivos, imágenes, capturas o historial. `.gitignore` ayuda a prevenir errores; no sustituye la revisión. Antes de subir o publicar, revisa los archivos y solicita autorización explícita del propietario. Un envío a `main` puede activar GitHub Pages si está configurado.
