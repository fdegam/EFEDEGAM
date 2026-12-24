# Espacio interactivo del portfolio

## Estado y alcance

La sala 3D es la experiencia principal y completa del portfolio: `index.html` la carga directamente al entrar. `espacio.html` solo redirige a la raíz para conservar enlaces antiguos. Los controles mantienen DM Sans local y la paleta crema/oliva.

La sala procede de `Espacio_Portfolio.blend` (Blender 4.3): habitación de 6,8 × 7,7 m, techo reticular de 36 paneles luminosos, moqueta verde aterciopelada y una pared de **156 cajones (13 columnas × 12 filas)**, cada uno con frente de 18 mm y cuerpo completo. El encuadre de referencia es la cámara activa `CAM_01_Referencia` del archivo.

## Fidelidad visual: la luz es la de Cycles

La iluminación no se imita con focos genéricos de Three.js. Se calcula en Blender con Cycles y se «hornea» en texturas:

- `assets/models/lightmaps/room.webp` y `archive.webp`: luz difusa directa e indirecta (rebotes incluidos) de las 4 luces de área y los 36 paneles emisivos. Cada uno de los 156 frentes tiene su celda propia en el atlas del archivo.
- `assets/models/lightmaps/env.webp`: panorámica de 360° de la sala, renderizada con Cycles desde su centro. Se usa **solo** para brillos y para el terciopelo de la moqueta, que dependen del ángulo de visión. Su aportación difusa se elimina en el shader para no contar la luz dos veces.
- El navegador usa la misma transformación de color que el archivo (AgX) y no tiene luces en tiempo real.

Calibración frente al render de Cycles del encuadre de referencia (`assets/scene-preview/room.jpg`), guardada en `assets/models/room.json`:

- `exposure: 1.3`.
- Moqueta: el relieve del pelo es el mapa normal del `.blend`, sacado del GLB a `textures/moqueta-normal.webp` con `tools/split_carpet_textures.py` (el GLB llevaba dentro 765 KB de PNG, incluido el color que la foto sustituye). El color es la foto de terciopelo verde del propietario (Google Drive › `Recursos`, la misma que usaba V20), preparada con `tools/encode_carpet.py`: recorte, eliminación de su propia iluminación, repetición sin costuras y repetida cada 0,9 m. El tinte frío de V20 y el brillo se calibraron fila a fila frente al render Cycles: `tint [0.76, 1, 1.65]`, `lightMapScale 0.128`, `specularIntensityScale 1.5`. La textura de 512 px del `.blend` era casi negra (su verde lo ponía el _sheen_ de Cycles); la luz horneada no depende de ese color, así que no hubo que volver a hornear.
- `Juntas_sombra` (`emissive 0.12`): las rendijas de 8 mm entre paneles de pared son más finas que un píxel de la textura de luz.

Diferencias conocidas: los tiradores, de unos 3 px en el atlas, quedan ligeramente más suaves que en Cycles.

## Experiencia

### Entrada (unos 10 s)

**00 · Construcción** (unos 3,8 s, `scripts/space/reveal.js`), inspirada en la referencia del propietario (bricelab.dev): carga técnica con retícula, porcentaje y barra en blanco frío; el número cuenta con suavidad y crece con la carga, de pequeño al 0 % a su tamaño completo al 100 % (la interfaz de la sala no aparece hasta que hay sala); la sala a oscuras dibujada solo en líneas; una onda de luz **blanca fría, tirando a azul** (`#bcd8ff`), nace en el cajón 023. Su frente no es una línea, sino una **nube de puntos** (`frontPoints()`: unos 190.000 puntos tomados de las superficies y aristas de la sala, un 40 % menos en móviles) que llegan sueltos por el aire, brillan en el frente y se posan; por delante solo queda un plano de líneas apenas visible y por detrás las superficies aparecen también a granos (archivo, suelo con una retícula escaneada, paredes y techo); después los paneles se encienden por zonas, Z1→Z3, con parpadeo de fluorescente. Las líneas aparecen y se desvanecen con fundidos suaves y desaparecen al terminar, sin coste en reposo. Los puntos y las líneas se preparan mientras la entrada espera (`prepareReveal()`), para que la explosión no dé un tirón.

**Figura de luz** (`scripts/space/figure.js`): el **Modulor** de Le Corbusier de pie en el centro de la sala (z = 3,35 m), modelado en volumen con sus medidas (1,83 m de altura, ombligo abierto a 1,13 m y mano alzada a 2,26 m; `scripts/space/human-points.js`), hecho de unos 40.000 puntos luminosos (y 7.000 de halo suave), según las imágenes de referencia del propietario. En la entrada **vuelve de la ceniza**, como las personas tras el chasquido en las películas de Vengadores (referencia del propietario): no punto a punto, sino en escamas que llegan de toda la sala, se voltean en corrientes de aire que giran hacia él y se posan a trozos, del pecho hacia fuera, con los pies y la mano alzada al final (unos 4 s, `GATHER` en `app.js`); a oscuras son luz, y con la sala encendida, ceniza que se vuelve luz al posarse. Gira sobre sí misma, se remueve como humo al pasar el cursor (los puntos siguen su movimiento, giran en remolinos y vuelven poco a poco, sin abrir huecos) y se dispersa cuando la cámara la atraviesa (la entrada la atraviesa al acelerar; también se puede cruzar caminando). Proyecta una sombra suave en el suelo, generada a partir de sus propios puntos, porque la sala no tiene luces en tiempo real. Está preparada para sustituirla por un escaneo del propietario: `createFigure(posición, { points, layers })`. El título «EFEDEGAM» se forma justo detrás de ella.

1. **Espacio**: plano general desde la cámara de referencia, con un avance casi imperceptible.
2. **Identidad** (`scripts/space/mercury.js`, tiempos en `MERCURY`): **EFEDEGAM en mercurio líquido**, según las referencias del propietario.
   - **Motas**: al estallar la bola quedan 220 motas de su luz en el aire. Flotan hacia los bordes y, donde se posan, se derriten en mercurio.
   - **Enredadera** (`creeper()`): desde las esquinas crecen dos hebras que se cruzan por cada borde hasta enmarcar la pantalla, con ramas que se enrollan, espinas y puentes finos que dejan huecos como de hueso. En un móvil el marco se abre a la altura de la palabra.
   - **Palabra** (`LETTERS`): se forma como una **lámpara de lava** (referencia del propietario): columnas continuas, alternadas desde arriba y desde abajo, con cabeza gorda y redonda, cuello que se estira y base ancha en el borde; bajan y suben despacio y se funden en las letras, nunca en bolitas, a 63 cm por detrás del Modulor, que queda delante. No son una tipografía: están dibujadas a mano (`[x, y, grosor]` por trazo), con púas (`spurs`) que salen disparadas al cerrarse y rúbricas en los extremos.
   - **Metal**: cada columna es una fila muy apretada de gotas blandas que se suman en una textura pequeña, así que lo que se toca se funde solo; una segunda pasada lo convierte en espejo de la propia sala, plateado, con un reflejo leve del azul de la bola líquida. Alrededor, la imagen de la sala se curva, ondula y separa un poco sus colores; lleva un resplandor y una sombra suaves.

   Todo es función del tiempo, y su memoria se libera al terminar o saltar la entrada. Con movimiento reducido o `?sinintro` no se crea.
3. **Movimiento**: aceleración fuerte (curva t^3,2); el mercurio se estira en hilos al paso de la cámara.
4. **Frenazo**: la cámara llega a máxima velocidad, se pasa unos 15 cm y retrocede con una oscilación amortiguada y un ligero cabeceo. La pared encaja el golpe: cada cajón recibe un pequeño impulso, en onda desde el centro, sale como mucho unos 6 mm y vuelve amortiguado, sin rebotes secos.
5. **Interacción**: tras atravesar la figura, la cámara queda a 2,95 m del archivo.

No hay botón para saltar la entrada (decisión del propietario): Escape, Intro, un clic o un arrastre la terminan al instante. Con `prefers-reduced-motion` no hay entrada: se muestra directamente el encuadre de referencia. Para revisar sin entrada se puede añadir `?sinintro` a la dirección.

### Cajones

- **Todos los cajones se abren y se cierran** al pulsarlos. Se deslizan sobre su eje, sin atravesar el mueble.
- Movimiento de guías de rodamientos (`slideDrawer` en `scripts/space/archive.js`): una trayectoria sin tirones (velocidad y aceleración nulas en los extremos) que el cajón sigue con su inercia mediante un muelle amortiguado. Al abrir arranca suave, desliza a menos de 1 m/s y se asienta con unos 2 mm de juego (≈0,9 s). Al cerrar, la amortiguación es crítica, como un cierre suave: llega al marco a ~6 cm/s, sin golpe.
- Cajón 023: 32 carpetas colgantes de cartón kraft (`scripts/space/folders.js`), según la foto de referencia de Drive › `Referencias`. Están muy juntas e inclinadas unos 17° hacia el fondo, con pestañas escalonadas, etiquetas blancas que asoman y algunos folios. Las de proyectos (una por cada uno de `scripts/projects.js`) llevan su título y una marca de su color; al pasar el ratón por encima, la carpeta se levanta 2,8 cm. Al pulsarla (`take`), sube, viene hacia la cámara, se abre y su hoja llena la pantalla en 1,55 s: una capa blanca cubre el final y la página del proyecto empieza sobre ese mismo blanco. Al volver (`putBack`) hace el camino contrario. La sala vuelve con `?sinintro&carpeta=<slug>`: cajón abierto, sin entrada. Con movimiento reducido se pasa directamente. Las carpetas se balancean por inercia cuando el cajón arranca o frena. No sobresalen del cajón para no atravesar el estante superior al cerrarlo.
- Seis cajones tienen nombre. Como en la referencia del propietario, cada uno lleva en el frente una **pegatina de color** con lo que archiva y una **tarjeta en un portaetiquetas metálico** con su número y posición (`scripts/space/labels.js`; colores en `scripts/drawers.js`). Se abren con el cajón. Los accesos HTML para teclado y lectores de pantalla siguen ahí, invisibles hasta recibir el foco. Al pulsarlos, la cámara se acerca y aparece un panel. Su ubicación sigue la composición de V20 y se edita en `scripts/drawers.js`:

| Cajón (columna_fila) | Código | Nombre             | Estado                            |
| -------------------- | ------ | ------------------ | --------------------------------- |
| C07_F06              | 023    | Proyectos          | Seis fichas de ejemplo            |
| C11_F05              | 099    | El vacío           | Contenido pendiente               |
| C04_F09              |        | Plantimanía        | Hiedra pixelada → web Plantimanía |
| C04_F02              |        | Película analógica | Contenido pendiente               |
| C11_F08              |        | Teléfono           | Contenido pendiente               |
| C10_F04              |        | Acervo             | Hojas de papel → Mi biblioteca    |

Las columnas van de C01 a C13, de izquierda a derecha; las filas, de F01 a F12, de arriba abajo. No se ha inventado el contenido de los cajones pendientes. La planta, el teléfono y la película no existen como objetos 3D en el `.blend`; solo están en la versión 2D V20 (historial de Git).

**Acervo** (`scripts/space/pages.js`, se descarga al acercarse al cajón): al abrirlo revienta y salen disparadas 460 hojas arrancadas de un libro, en 3D: curvadas, impresas por las dos caras con *Caperucita roja*, de Perrault, en la traducción de Teodoro Baró (Barcelona, 1883; autor y traductor fallecidos hace más de cien años; texto literal en `scripts/space/tale.js`) y con el borde rasgado. Chocan con paredes y techo, planean y quedan sobre la moqueta con su sombra; los cajones vecinos saltan en sus marcos y el visitante retrocede. A los 1,7 s, **sin volver a pulsar**, la cámara retrocede más y durante 2,8 s hay un **terremoto** (`scripts/space/quake.js`): primero un temblor fino y rápido y luego sacudidas amplias e irregulares, cada una más fuerte, que cruzan la pared de lado a lado. El archivo entero se mueve con el suelo, los cajones por los que pasa cada sacudida se abren y se cierran de golpe y la vista se balancea un poco; entonces revientan todos: salen unas 2.000 hojas que llenan la sala, tapan la vista y abren la biblioteca (la dirección está en `scripts/apps.js`). Es un guiño a las cartas que entran por toda la casa en la primera película de *Harry Potter*. Cerrar el cajón antes del temblor, «Volver», Escape o elegir otra cosa lo cancela: las hojas vuelven dentro. El vuelo de cada hoja es una función del tiempo que calcula la GPU: en reposo no cuesta nada. Con teclado, la ficha añade un enlace directo; con movimiento reducido, las hojas aparecen ya en el suelo y la biblioteca se abre sin vendaval. `?sinsalida` impide salir de la página.

### PLANTIMANÍA

El cajón C04_F09 (`scripts/space/ivy.js`). Al abrirlo sale de su interior una **enredadera dibujada a línea** que trepa por los cajones vecinos (unos 4 s) y funde los dos primeros tubos del techo. Sin parar ni volver a pulsar, **invade toda la sala** (la cámara retrocede al centro) y, según avanza, **las luces del techo se funden una a una**: cada tubo da un último fogonazo, tartamudea y muere, con su chasquido. Con la sala a oscuras crece **sobre la cámara** desde los bordes, y la pantalla queda en el verde de Plantimanía (#47622f con grano) antes de abrir https://fdegam.github.io/Plantimania-a/. Cerrar el cajón antes de la invasión, o «Vista inicial», lo hace todo al revés: el dibujo se desdibuja y los tubos vuelven.

El aspecto sale de dos referencias del propietario: un paisaje que se deshilacha en trazos de tinta y lima, y otro que se deshace en contornos finos sobre negro. Con luz, los trazos son tinta y verde; a oscuras, líneas claras. Hay unos 110.000, en una sola llamada de dibujo: ramas, barridos largos, garabatos, lianas que cuelgan del techo y, por delante, trazas rectas y rectángulos concéntricos como los cajones. El recorrido es aleatorio, por el camino más corto sobre una retícula de 7 cm (la mitad de trazos en pantallas táctiles). Detrás del frente aparece, trazo a trazo, el **bosque** (una textura generada, no una fotografía) y algunas ramas florecen en blanco. Todo depende de un solo reloj (`uTime`), así que cualquier instante se puede congelar con `__efedegam.ivyAt(segundos)` en `?debug`. Se prepara al acercarse al cajón. Con movimiento reducido, cada fase aparece de golpe, con 5 s entre ellas para poder leer y cerrar. En las pruebas, `?sinsalida` evita abrir la otra web.

**El paso a la otra web** (`scripts/space/departure.js`): mientras se ve la animación, el navegador ya descarga la página de destino y, en Chrome y Edge, la deja dibujada sin mostrarla. Al terminar, la sala deja de dibujar y la página aparece casi al instante. Solo se hace con webs de la misma dirección.

### Luces: la tecla «Ctrl»

En la esquina superior izquierda hay una tecla de teclado beige con «Ctrl», como una tecla real: al pulsarla se hunde sobre su faldón y vuelve con un pequeño rebote de muelle. Apaga las luces y, al volver a pulsarla, las enciende. También funciona la tecla Ctrl del teclado pulsada sola (no cuando se combina, como en Ctrl+C).

Esta tecla y la del sonido son **objetos 3D** (`scripts/space/keys.js`): un capuchón esculpido, hueco por arriba para el dedo, sobre su propia sombra. Al pulsar baja de verdad, se inclina hacia donde se ha tocado, su sombra se recoge y el muelle la devuelve. Viven en un lienzo propio y pequeño que solo se dibuja mientras se mueven; los botones reales siguen encima, transparentes, para el ratón, el teclado y los lectores de pantalla. Sin WebGL quedan las teclas CSS. El sonido (`keyClick` en `sound.js`) es el de un teclado mecánico: chasquido y golpe seco al bajar, otro más ligero y agudo al subir, nunca dos iguales.

Los 36 paneles del techo se apagan de forma descoordinada: cada uno recibe un retraso y un parpadeo propios, distintos en cada pulsación (`switchLights` / `updateLights` en `scripts/space/reveal.js`). La luz horneada de la sala sigue a los tubos que quedan encendidos hasta quedar en penumbra (3 %). A oscuras, la figura de puntos brilla con un halo fuerte e ilumina la moqueta a sus pies; la cabecera también se oscurece. Con movimiento reducido el cambio es instantáneo.

### El Modulor y los cuadros del Prado

Pulsar una parte de la **figura de luz** (cabeza, brazo, mano, torso, pierna o pie) la abre en **primer plano**: la sala retrocede, desenfocada y lavada en blanco (`scripts/space/stage.js`), y la nube de puntos se entrelaza con esa misma parte del cuerpo de un cuadro del Museo del Prado, elegido **al azar** y sin repetir el último. El cuadro no se deforma: es el Modulor quien cambia de postura (14 huesos movidos en la tarjeta gráfica, `figure.js`) hasta que sus articulaciones coinciden con las pintadas.

- **Escaneo 3D** (`scripts/space/painting.js`): cada pieza es una nube de unos 170.000 puntos de color con relieve (95.000 en móvil). No hay silueta recortada: el centro es nítido y los bordes se deshacen en grumos y puntos sueltos. Gira un poco con el cursor.
- **Humo** (`scripts/space/smoke.js`): el cursor (o el dedo) remueve las nubes de puntos como si fueran humo. Es un fluido real y pequeño, calculado en una cuadrícula sobre la pantalla: arrastra los puntos, hace remolinos y los devuelve despacio a su sitio. La mayoría apenas cede, para que la forma se siga leyendo; los más ligeros se van lejos.
- **Pulsar sin perseguir**: con el cursor encima, el Modulor deja de girar y la parte que se va a abrir se ilumina entera y casi no se mueve.
- **Cabeza**: sin «Sobre mí». La cámara mira al muro de cámaras de vigilancia; el rostro queda cortado por el borde inferior a la altura de la nariz, con los ojos escaneados con mucho más detalle. Encima, la **esfera de aplicaciones** (`scripts/space/apps-sphere.js`) gira alrededor de una bola de cristal líquido. La bola no se desplaza: da vueltas sobre sí misma con un eje que vaga, y su piel se estira en crestas a lo largo de las tres órbitas, que se inclinan y ondulan con ella.
- **Nacimiento de la esfera** (4 s, `BORN` y `BURST` en `apps-sphere.js`): su corazón es **una partícula** que late dos veces, se encoge y explota; de ella sale la bola líquida, muy agitada; de la bola salen rayos que se cierran en las circunferencias, y después las fotos, en espiral, hasta su sitio. Suena a la vez (`heart()` en `sound.js`). Al cerrar se recoge en la partícula. Las fotos solo se pueden pulsar cuando ya están fuera; con movimiento reducido la esfera aparece formada y sin explosión.
- **Pulsar un icono de la esfera** abre la web de su aplicación en otra pestaña. La lista está en `scripts/apps.js`; sin `url`, solo muestra «próximamente».
- **Las demás partes** llevan el «SOBRE MÍ» (`scripts/about.js`, texto editable; ahora provisional), unido al cuadro por una línea fina, y la cartela con título, autor y museo.
- Se cierra con «×», Escape o pulsando fuera. Para teclado y lector de pantalla hay un botón por parte y un enlace por aplicación, que aparecen con el foco. Con movimiento reducido no hay viajes ni giros.
- Nada de esto se descarga al inicio: los módulos llegan con la sala ya abierta, y cada cuadro, al pulsar.

**Añadir un cuadro**: `tools/prepare_paintings.py` (lista `WORKS`: zona, contorno holgado, articulaciones y, en las cabezas, ojos y nariz) recorta la pieza, estima su relieve y escribe `scripts/paintings.js`. Los originales son fotografías de obras en dominio público de Wikimedia Commons; no se guardan en el repositorio, como tampoco el modelo de relieve (Depth Anything V2 Small, Apache 2.0).

### Muro de cámaras

La pared de enfrente del archivo está cubierta por **28 cámaras de seguridad** (modelo del propietario, `assets/models/camera.glb`, preparado con `tools/prepare_camera.py`: base fija y cabeza que gira sobre la rótula; 5.500 triángulos y 75 KB). Siguen el punto bajo el cursor; con el ratón quieto unos segundos o en el móvil, miran al visitante, y al tocar la pantalla se giran un momento hacia el punto tocado. Cada una reacciona con un pequeño retraso distinto y un muelle amortiguado, con un zumbido de servo suave. Siguen la luz de la sala (Ctrl) y la onda de construcción. La zona por la que se camina termina a 6,55 m para no atravesarlas.

### Luz de los paneles

Los paneles emiten algo más que las paredes (`panelEmission` 1,3 en `room.json`) y cada uno tiene un **halo** (`scripts/space/glow.js`): un resplandor suave pegado a los bordes del panel que se derrama sobre la perfilería, como en la foto de referencia del propietario (sin destellos redondos). Bajo cada panel hay además **luz en el aire**: una columna tenue de polvo iluminado, más densa junto al panel y que se desvanece al bajar (1,3 m), calculada en el shader a lo largo de la mirada. Siempre está presente; no se puede quitar. Son capas aditivas instanciadas (36 paneles, una llamada de dibujo cada una), sin postproceso, y siguen exactamente el estado de cada tubo: construcción por zonas, tecla Ctrl y parpadeos. Los blancos (lacado de los archivadores y paredes paneladas) tienen un 12 % más de luz y la perfilería un 8 % (`materialTuning`).

**Parpadeo**: cada 10 s un tubo al azar (a veces dos) falla un instante, durante unos 0,9 s, y la luz de la sala baja ligeramente con él. Solo con las luces encendidas, la pestaña visible y fuera de la entrada y de la invasión de la enredadera; nunca con movimiento reducido. `?sinparpadeo` lo desactiva para revisar.

### Sonido

Todo el sonido se sintetiza en el navegador con Web Audio (`scripts/space/sound.js`): no hay archivos de audio ni descargas.

- **Fluorescentes**: zumbido constante de 100 Hz con armónicos (red de 50 Hz) y un siseo suave; baja con los tubos que se apagan.
- **Tubos**: chasquidos de cebador y zumbido al encenderse por zonas en la construcción, al pulsar Ctrl (con el clic de la tecla) y en cada parpadeo.
- **Cajones**: rodadura de guías de bolas que sigue a la velocidad del cajón y un golpe amortiguado al cerrar.
- **Onda de luz**: un pulso grave y suave al nacer en el cajón 023, un barrido de aire frío que sube y se abre con la propia curva de la onda, un acorde cristalino que asciende, destellos agudos repartidos en estéreo al recorrer las aristas (más densos donde la onda corre más) y una cola con la reverberación de la sala.
- **Mercurio del título**: un caudal denso y liso que entra por los dos lados, sin burbujas ni gorgoteo (decisión del propietario); un brillo metálico que se va afinando mientras se junta; un peso grave con un eco metálico al cerrarse las letras y un deslizamiento hacia los lados cuando la cámara las atraviesa. Si se salta la entrada, se apaga en unas décimas.
- **Cajón que vibra**: dos golpecitos metálicos al acercarse a un cajón con nombre.
- **Plantimanía**: de un crujido de hojas a un bosque desbocado: follaje a ráfagas, ramas que ceden y un fondo oscuro que sube de tono; los tubos que se funden suenan cada vez más.
- **Acervo**: papel arrancado y golpeado por el aire; el rugido del terremoto en tres bandas (la más aguda, para los altavoces de un móvil), un golpe sordo por sacudida con el traqueteo de los cajones, y un viento que no deja de crecer.
- **Figura de luz**: partículas suspendidas, un brillo aéreo que crece al acercarse y al removerla con el cursor.

**Dos cajones que se descontrolan**: Plantimanía y Acervo suenan por un canal propio (`wild`), cuyo nivel sigue en cada fotograma lo avanzada que va su animación (0–1): empieza contenido y acaba siendo lo más fuerte de la sala. Si se cancela, baja con ella; justo antes de abrirse la otra web se apaga en unas décimas, para no cortarse en seco.

**Volumen**: cada voz se escribe muy suave y `LOUD` (en `sound.js`) sube el conjunto al nivel de una web normal, con un limitador para que los momentos fuertes no saturen. El zumbido lleva armónicos por encima de 300 Hz: los altavoces pequeños no dan los graves. En iPhone y iPad la página se declara reproductora de medios, para que el interruptor de silencio no la calle; para silenciarla está su tecla.

Los navegadores no permiten sonar antes de un gesto del visitante. Por eso, al llegar al 100 %, el cargador muestra una **bola líquida azul** pequeña (`scripts/space/orb.js`, unos 85 px): la misma que hay sobre la cabeza del Modulor (`scripts/space/liquid.js`, compartida por las dos), bajo una luz azul fría, con sus tres circunferencias y una nube de electrones que pasan por detrás y por delante. El cristal se dibuja en un lienzo WebGL propio, que se prepara cuando la sala ya está lista (durante unas décimas el núcleo es de puntos) y se libera tras la explosión; si no se puede crear, queda la esfera de puntos. Está situada exactamente donde aparecerá el cajón 023. Debajo, sin recuadro: «MANTENER PULSADO PARA ABRIR». Al mantener pulsado (ratón, dedo, Espacio o Intro; vale en cualquier punto del cargador) la bola late cada vez más rápido y fuerte, se agita y saca picos, y suena una carga que sube de tono; si se suelta antes, se calma. A los **1,2 s (`HOLD` en `orb.js`) estalla**: un destello, los picos se vuelven rayos, el cristal se deshace en luz, los electrones salen disparados (las circunferencias se apagan: ninguna sale despedida) y en ese instante nace la onda que construye la sala, desde el mismo punto. La pulsación activa el sonido. **Con el dedo**, los navegadores solo lo permiten al *levantarlo*: la bola se queda cargada, temblando, el texto cambia a «SUELTA PARA ABRIR» y estalla al soltar, con su sonido. Si el sonido ya estaba activo o silenciado, se abre sola también con el dedo. Al probarlo, ojo: Playwright concede ese permiso cada vez que consulta la página (ver `test_a_finger_opens_on_release_with_its_sound`). Con movimiento reducido o `?sinintro` se entra directamente; con `?debug`, la construcción empieza sin esperar.

### Navegación

Arrastra para mirar. En el ordenador, WASD o las flechas del teclado para caminar; en el móvil, pellizca para avanzar o retroceder. No hay flechas en pantalla. La rueda o la pinza avanzan y retroceden. Una pulsación en el suelo lleva a ese punto. El desplazamiento se limita a un rectángulo de suelo libre delante de los archivadores. Al pulsar un cajón con nombre, la cámara se acerca y el cajón **vibra** cada pocos segundos: otra pulsación lo abre y otra lo cierra, y entonces la cámara vuelve a donde estaba. No hay tarjetas ni botones de ayuda; los de «Vista inicial», «Ir a proyectos» y los del cajón existen para el teclado y los lectores de pantalla, y solo se ven con el foco. «Vista inicial» vuelve al encuadre de referencia y cierra todos los cajones. Escape devuelve a la exploración.

Si WebGL no arranca o se interrumpe, aparecen la imagen estática y la lista de proyectos en la misma página. También sin JavaScript.

## Rendimiento

- Unos 1,1 MB de descarga hasta que la sala está lista, con la compresión del servidor: GLB de 1,6 MB (185 KB comprimido; geometría con meshopt, sin cuantizar y sin imágenes), texturas de luz de unos 0,2 MB, moqueta de 0,37 MB (foto y relieve) y Three.js.
- Carga en paralelo: `index.html` anuncia al navegador todos los módulos y recursos (`modulepreload` / `preload`), de modo que se descargan a la vez en lugar de uno tras otro. Mientras llegan, la figura de puntos se calcula en un _worker_ (`scripts/space/points-worker.js`, con `human-points.js`; si el navegador no puede, se calcula como antes) y las carpetas del cajón 023 se dibujan. La imagen de respaldo solo se descarga si falla el 3D (o sin JavaScript).
- El muro de cámaras y el busto (`loadAccessories` en `app.js`) se descargan y preparan **después** de que la sala esté lista, mientras el visitante ve la esfera de la entrada. No los añadas a `preload` ni `prefetch`: competirían con la sala.
- Cuidado con `ctx.filter = "blur(…)"` dentro de un bucle: la sombra de la figura aplicaba uno por punto (40.000) y ocupaba casi toda la espera sin pintar nada visible.
- 13 llamadas de dibujo (18 con el cajón 023 abierto: las 32 carpetas son instancias) y unos 32.000 triángulos. Los 156 cajones se dibujan en una malla por material. Cada vértice sabe a qué cajón pertenece y una pequeña textura guarda cuánto sobresale cada uno, de modo que se mueven por separado sin perder el agrupamiento.
- Render bajo demanda: sin movimiento no se dibuja. Resolución de píxel limitada a 1,7.

## Regenerar el modelo y la luz

El `.blend` permanece fuera del repositorio. Desde la raíz, con Blender 4.3 o posterior (también vale el módulo `bpy` 5.2.3 de PyPI), sustituye las rutas por las de tu equipo:

```sh
blender --background --factory-startup --disable-autoexec /ruta/privada/Espacio_Portfolio.blend \
  --python tools/bake_lightmaps.py -- /ruta/al/repositorio/EFEDEGAM 96 /ruta/temporal
python3 tools/encode_lightmaps.py /ruta/temporal
python3 tools/encode_carpet.py /ruta/a/la/foto_de_moqueta.jpg
npx --yes gltfpack@0.24.0 -i assets/models/room.glb -o assets/models/room.glb -cc -noq -kn -km -kv
python3 tools/split_carpet_textures.py
```

1. `bake_lightmaps.py` crea las UV de luz y hornea con Cycles (96 muestras: unos 45 min con 4 núcleos de CPU). Después renderiza la panorámica y escribe `room.glb` y `room.json` sin guardar el `.blend`. Las caras que nadie puede ver se encogen en el atlas. Los frentes se proyectan en alzado, una celda por cajón.
2. `encode_lightmaps.py` (Python con numpy y Pillow) elimina el ruido residual sin mezclar texturas vacías y rellena los márgenes. Después escribe los WebP en sRGB con un ligero tramado.
3. `gltfpack` comprime la geometría. `-kv` es imprescindible: conserva las UV de luz, que ningún material del GLB referencia.
4. `split_carpet_textures.py` saca del GLB las texturas de la moqueta: el relieve pasa a WebP y su intensidad a `room.json` › `carpet.normal`.

`assets/scene-preview/room.jpg` es un render Cycles independiente del encuadre de referencia (Blender 4.3.2, 64 muestras, 1280 × 720). Sirve como imagen de respaldo y como referencia para la calibración.

Three.js 0.180.0 está incluido en `vendor/three/` con licencia MIT, procedencia e integridad en `SOURCE.json`. Incluye el descompresor meshopt de ese mismo paquete. No hay CDN, rastreo ni claves.

## Validación y límites

```sh
python3 tests/check_site.py
python3 tests/check_space.py
python3 tests/check_portfolio.py
```

La suite 3D comprueba: encuadre exportado, recursos locales, agrupación de cajones, movimiento y límites, arrastre sin selección accidental, entrada completa (empieza lejos y termina frente al archivo), salto de la entrada, apertura independiente de cajones, los seis cajones con nombre, ida y vuelta a un proyecto, tacto, alternativa sin WebGL y cese del renderizado en reposo. Usa WebGL por software: no demuestra el rendimiento en teléfonos ni sustituye una revisión en dispositivos reales.

## Referencia y privacidad

La referencia de interacción elegida por el propietario fue https://3dhouse.schumacher.com/ (consultada el 1 de noviembre de 2026). No autoriza a copiar código ni recursos.

Antes de compartir, revisa los archivos exportados y sus metadatos para detectar datos personales o secretos. El GLB se exporta sin `extras`, scripts ni rutas de origen. Cualquier publicación requiere autorización explícita del propietario.
