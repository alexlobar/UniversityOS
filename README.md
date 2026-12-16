# University OS

Sistema operativo académico personal: tus asignaturas con sus temas, documentos (PDF, PowerPoint…), apuntes y evaluaciones, el tiempo que estudias, un calendario y un inicio que te dice qué viene, qué estudiar ahora y cómo vas. HTML, CSS y JavaScript vanilla: sin dependencias, sin build, offline, con los datos en **IndexedDB** de este navegador.

**Versión documentada: 1.2.0** (16-12-2026) · base de datos versión **2** · copias con esquema **3**.

| Versión | Cambios |
|---|---|
| 1.0.0 | Fase 1: asignaturas, temas con estado, documentos con visor, apuntes, exámenes y entregas, inicio con indicadores reales, copias de seguridad, tema claro/oscuro, PWA |
| 1.1.0 | Fase 2: cronómetro de estudio y sesiones a mano, horas por semana en el inicio, calendario (mes y semana) con clases, tutorías y días no lectivos, exportar a `.ics`, búsqueda global (Ctrl K) y copia completa en `.zip` con los documentos |
| 1.1.1 | Si falta algún archivo de la app o llegó vacío, lo dice en vez de quedarse en blanco; el modo sin conexión no se instala con archivos vacíos |
| 1.2.0 | Fase 3: sistema de evaluación de cada asignatura (bloques con peso y nota mínima, se puede pegar de la guía docente), pestaña **Notas** con la nota que llevas y la calculadora de lo que necesitas en el examen, y trabajos individuales o en grupo con sus integrantes |

El análisis, la arquitectura, el esquema completo y el plan por fases están en [`ARQUITECTURA.md`](ARQUITECTURA.md). Sigue la estructura de `../Base-app-web.md`.

## Archivos

```
index.html             Esqueleto: barra lateral, barra inferior (móvil), #view y CSP
manifest.json          Metadatos PWA (solo se enlaza al servirse por http/https)
sw.js                  Service worker (caché offline, prefijo university-os-v)
icon.svg               Icono (navegador y escritorio)
icon-180.png           iPhone
icon-192.png           Android
icon-512.png           Android
icon-maskable-512.png  Android, a sangre
css/tokens.css         Colores, tipografía, radios y sombras de los dos temas
css/base.css           Reset, utilidades y el armazón (barra lateral, barra inferior)
css/components.css     Botones, formularios, tarjetas, modales, menús, avisos…
css/views.css          Lo propio de cada pantalla
js/boot-theme.js       Aplica el tema antes de pintar (sin destello blanco) y avisa si
                       la app no ha cargado entera (lista PARTS: al día con index.html)
js/core/utils.js       Fechas locales, números, DOM (el), catálogos y LA VERSIÓN
js/core/icons.js       Iconos SVG en línea
js/core/db.js          IndexedDB: apertura, migraciones por versión y transacciones
js/core/store.js       Datos en memoria + escritura en IndexedDB, saneado, copias
js/core/calc.js        Indicadores: progreso, cobertura de exámenes, próximas, qué estudiar, notas, horas
js/core/zip.js         ZIP mínimo (escribe sin comprimir; lee también deflate) para la copia completa
js/core/ics.js         Exportar fechas a .ics (RFC 5545)
js/core/ui.js          Tema, avisos, modales, menús, formularios y piezas visuales
js/core/router.js      Rutas por hash (#/asignaturas/:id/temas, #/calendario/semana…)
js/views/*.js          Una vista por archivo: subjects, topics, documents, notes,
                       assessments, grades (pestaña Notas y calculadora),
                       study (cronómetro y sesiones), calendar,
                       search, dashboard, settings
js/app.js              Arranque, barra lateral, instalación y avisos
```

Orden de carga = orden de dependencia: `utils → icons → db → store → calc → zip → ics → ui → router → vistas → app`. Son scripts clásicos (no módulos ES) para que funcione con doble clic sobre `index.html`; cada archivo cuelga lo suyo de `window.UOS`.

## Pantallas

**Inicio.** Cuatro cifras (asignaturas y créditos, exámenes en 30 días, entregas pendientes, temas estudiados), el **próximo examen** con cuenta atrás y cuántos de sus temas llevas estudiados, **próximas fechas** (45 días, más lo que tiene fecha pasada sin marcar), **estudio esta semana** (solo cuando ya hay alguna sesión: total, la semana anterior, minutos por día y reparto por asignatura), **qué estudiar ahora** (los temas sin estudiar del examen más cercano, en el orden del temario, y cada uno con su motivo), el **progreso** por asignatura y las **calificaciones**. Arriba, *Nuevo* (evaluación, evento, sesión o asignatura) y *Estudiar*. Sin datos, una guía de tres pasos.

**Estudiar.** *Empezar a estudiar* (barra lateral, inicio, cada asignatura o la ficha de un tema) pone en marcha un **cronómetro** que sigue aunque cierres la app: en el ordenador vive en la barra lateral y en el móvil en una barra encima de las pestañas, y la pestaña del navegador enseña el tiempo. Se puede pausar y cambiar de tema. Al terminar se confirma la duración (editable), el tema y, si quieres, cómo queda; *Seguir estudiando* o *Descartar* también están. Lo estudiado sin cronómetro se registra a mano. Cada asignatura enseña su **tiempo de estudio** y cada tema sus sesiones.

**Calendario.** Vista de **mes** (con el día elegido al lado, o debajo en el móvil) y de **semana** (horas de estudio de esa semana y agenda día a día). Junta evaluaciones, sesiones y **eventos** propios: clases, tutorías, días no lectivos y otros, con hora de inicio y fin opcionales y **repetición semanal** (borrar «solo este día» o «este y los siguientes»). *Exportar* crea un `.ics` para Google Calendar, Outlook o el móvil.

**Buscar** (Ctrl K, «/» o el botón de la barra lateral): asignaturas, temas, documentos, apuntes (también dentro del texto), evaluaciones y eventos, sin distinguir mayúsculas ni tildes. Flechas e Intro para abrir.

**Asignaturas.** Tarjetas con color, créditos, profesor, progreso y la próxima evaluación; activas o archivadas. Cada asignatura tiene seis pestañas:

- **Resumen**: progreso del temario, evaluaciones pendientes (también las que aún no tienen fecha), profesorado, materiales y notas.
- **Temas**: escribe uno y pulsa Intro, o **pega el índice entero** (una línea por tema; quita «1.», «-» y líneas vacías). Cada tema tiene cuatro estados (*Sin empezar*, *En curso*, *Estudiado*, *Repasado*), se reordena y abre una **ficha** con sus documentos, apuntes y las evaluaciones en las que entra.
- **Documentos**: sube con el botón o **arrastrando** archivos. La categoría se adivina por el nombre (*Teoría*, *Ejercicios*, *Exámenes anteriores*…) y se puede cambiar, igual que el tema al que pertenece. El **visor** abre PDF, imágenes, vídeo, audio y texto; lo demás (PowerPoint, Word…) se descarga.
- **Apuntes**: editor con guardado automático, vinculables a un tema, fijables arriba y descargables como `.txt`.
- **Evaluaciones**: exámenes, parciales, trabajos, prácticas y presentaciones, con fecha, hora, peso, lugar, temas que entran, nota y su **bloque de la guía**. Los trabajos, prácticas y presentaciones pueden ser **individuales o en grupo**, con sus integrantes.
- **Notas**: el **reparto de la nota** según la guía docente (bloques con nombre, peso y nota mínima; se escriben o se **pegan de la guía**, una línea por bloque con su %, y las reglas que la app no calcula se apuntan como texto). Enseña la **nota que llevas** en lo calificado, los puntos asegurados y, con todo calificado, la nota final. La **calculadora** deja suponer notas para lo pendiente (no se guardan): con un solo bloque en blanco dice qué nota necesitas en él para el 5, el 7 y el 9, sin bajar nunca de su mínimo. Un bloque sin evaluaciones en la app (participación…) admite su nota directa.

**Evaluaciones.** Todas juntas por meses, con *Fecha pasada sin marcar* arriba, *Sin fecha* y *Hechas* al final.

**Ajustes** (apartados plegables con chincheta): perfil, apariencia (automático, claro u oscuro), copias de seguridad, almacenamiento, instalar la app, privacidad y versión, y zona peligrosa.

Teclado: Ctrl K busca, Intro guarda los formularios, Ctrl+Intro dentro de un texto largo, Esc cierra (en *Terminar sesión*, Esc deja el cronómetro en pausa).

## Indicadores honestos

La app **no inventa** resultados ni porcentajes de dominio. Cada cifra sale de algo que has marcado:

| Indicador | Cómo se calcula |
|---|---|
| Progreso de una asignatura | temas *Estudiado* + *Repasado* entre el total. Sin temas no hay porcentaje |
| Cobertura de un examen | lo mismo, sobre los temas que marcaste que entran (o todo el temario si no marcaste ninguno, y lo dice) |
| Media (asignatura sin reparto de la nota) | notas pasadas a base 10; ponderada solo si todas las evaluaciones con nota tienen peso. Dice cuántas notas y qué % del peso lleva |
| Nota que llevas | con el reparto de la guía: media ponderada de lo calificado, con el % de la nota que ya está calificado y los puntos asegurados sobre 10. Lo pendiente no cuenta |
| Nota final | solo con todo calificado y los bloques sumando 100 %. Aprobado = 5 y todos los mínimos cumplidos; si falla un mínimo lo dice |
| Lo que necesitas | (objetivo × 100 − puntos calificados y supuestos) ÷ peso pendiente del bloque en blanco, redondeado hacia arriba y nunca por debajo de su mínimo. Más de 10 = «imposible». Sin pesos que sumen 100 %, no hay calculadora |
| Qué estudiar ahora | orden del temario dentro del examen más cercano; nunca «puntos débiles» que no se han medido |
| Horas de estudio | suma de las sesiones registradas (cronómetro o a mano), cada una entera en el día en que empezó. Sin ninguna sesión, la tarjeta no aparece |
| Tiempo por tema | suma de las sesiones de ese tema; las sesiones «sin tema concreto» solo cuentan para la asignatura |
| Semana anterior | solo el número, sin flechas ni juicios, y solo si ya registrabas antes de esta semana |

El gráfico semanal usa un solo color (el de acento) para los minutos por día: los colores de asignatura los elige cada uno y no siempre se distinguen entre sí, así que el reparto por asignatura va con nombres (lista y detalle al pasar el ratón), y el gráfico tiene vista en tabla.

Lo demás del encargo llega en las fases siguientes (ver `ARQUITECTURA.md` §7); hasta entonces no se enseña nada que no se pueda medir.

## Datos

Todo vive en IndexedDB (`universityOS`), en este navegador. Solo el tema va además en `localStorage` (`universityOS.theme`) para pintarlo antes de arrancar.

| Almacén | Qué guarda |
|---|---|
| `subjects` | asignaturas (nombre, código, periodo, créditos, color, profesorado, archivada, reparto de la nota `evaluation` y sus reglas `evaluationNotes`) |
| `units` | temas (asignatura, orden, título, estado e historial de estados) |
| `documents` | metadatos de cada archivo (nombre, tipo, tamaño, categoría, tema, `fileId`) |
| `files` | el contenido de los archivos (Blob), separado para no cargarlo al arrancar |
| `notes` | apuntes |
| `assessments` | exámenes y trabajos (tipo, fecha, peso, temas, estado, nota, bloque `componentId`, en grupo `group` e integrantes `members`) |
| `sessions` | sesiones de estudio (asignatura, tema opcional, día, hora, minutos, cronómetro o a mano, nota) |
| `events` | eventos del calendario (tipo, asignatura opcional, título, día, horas, lugar, notas, serie semanal) |
| `meta` | ajustes y el cronómetro en marcha (marcas de tiempo; no va en las copias) |

Ejemplo de copia (`university-os-AAAA-MM-DD.json`):

```json
{
  "kind": "university-os-backup",
  "schema": 3,
  "app": "1.2.0",
  "exportedAt": "2026-12-16T10:00:00.000Z",
  "data": {
    "subjects": [{ "id": "…", "name": "Cálculo II", "credits": 6, "color": "indigo",
      "evaluation": [{ "id": "…", "name": "Examen final", "weight": 60, "minGrade": 4, "grade": null }] }],
    "units": [{ "id": "…", "subjectId": "…", "order": 0, "title": "Integrales impropias", "status": "studied" }],
    "documents": [{ "id": "…", "subjectId": "…", "name": "Tema 1.pdf", "category": "teoria", "fileId": "…" }],
    "sessions": [{ "id": "…", "subjectId": "…", "unitId": "…", "date": "2026-12-13", "time": "09:30", "minutes": 50, "source": "manual" }],
    "events": [{ "id": "…", "subjectId": "…", "kind": "class", "date": "2026-12-15", "time": "10:00", "endTime": "12:00", "seriesId": "…" }],
    "notes": [], "assessments": [], "settings": { "theme": "auto", "backupEveryDays": 14 }
  }
}
```

Las copias anteriores se siguen importando: las de la 1.0.0 (esquema 1) llegan sin sesiones ni eventos, y las de la 1.1 (esquema 2) sin reparto de la nota. Una copia de la 1.2 (esquema 3) **no** entra en una app 1.1: así no se pierde el reparto sin avisar.

**Dos copias.** La normal (`.json`, o `.txt` compartido en el móvil) **no lleva el contenido de los documentos**: es ligera para hacerla a menudo. Al importarla en otro dispositivo, los documentos que faltan salen marcados *No está en este dispositivo* y se pueden volver a subir sin perder su tema ni su categoría. La **copia completa** (`university-os-completa-AAAA-MM-DD.zip`, desde *Ajustes → Copias*) lleva además el contenido, en carpetas legibles por asignatura (`documentos/Cálculo II/Tema 1.pdf`), un `university-os.json` y un `LEEME.txt`; se importa con el mismo botón, eligiendo el `.zip` tal cual (también si se descomprimió y se volvió a comprimir). Límite: 4 GB.

**Saneado y migraciones.** Todo lo que entra (formularios, copias, la propia base de datos) pasa por `CLEAN` en `store.js`: tipos, longitudes máximas, valores permitidos y referencias rotas (un tema de una asignatura que no existe se descarta; un documento con un tema borrado se queda sin tema). Los cambios de estructura van en `MIGRATIONS` de `db.js`, una función por versión, y las copias con un esquema más nuevo que la app se rechazan con un mensaje claro.

## Instalar y usar

- **En el PC**: doble clic en `index.html`. Funciona sin servidor. Los datos de la versión abierta con doble clic y los de la publicada son almacenes distintos aunque sea el mismo navegador: para pasar de una a otra, *Guardar copia* e *Importar copia*.
- **Publicada** (GitHub Pages, `https://alexlobar.github.io/UniversityOS/`): funciona sin conexión gracias al service worker. En Android, el botón **Instalar la app** de la barra lateral (o *Ajustes → Instalar*) la añade como app; en iPhone, *Compartir → Añadir a pantalla de inicio*.
- Los datos del PC y del móvil **no se sincronizan**: cada navegador tiene los suyos. Para pasarlos, *Guardar copia* en uno e *Importar copia* en el otro (en el móvil, la copia se comparte como `.txt` para poder guardarla en Drive).

## Publicar una versión nueva

1. Cambia la versión en los **tres** sitios: `VERSION` y `BUILD_DATE` en `js/core/utils.js`, `CACHE` en `sw.js` y `data-build` en `index.html`. Si no coinciden, la app lo avisa al arrancar.
2. Si añades un archivo, apúntalo también en `ASSETS` de `sw.js` (y, si es un script, en `PARTS` de `js/boot-theme.js`).
3. Añade la fila a la tabla de versiones de arriba.
4. En el repositorio, *Add file → Upload files* y arrastra **el contenido** de esta carpeta (no la carpeta), en un solo commit titulado `vX.Y.Z`.
5. A los 2-3 minutos, **comprueba la publicación** desde PowerShell en `Plantillas`:

   ```powershell
   & "$env:OneDrive\Escritorio\MiNeotex\Plantillas\Comprobar-publicacion.ps1" UniversityOS
   ```

   Compara el contenido de cada archivo del PC con el del repositorio y con el que sirve la web, y dice qué hacer: volver a subir lo que no llegó al repositorio, o, si el repositorio está bien y la web no, esperar 10 minutos y, si sigue, hacer un commit nuevo para que GitHub publique otra vez.
6. Al abrirla, la app descarga la versión nueva y se recarga sola una vez.

**Qué pasó con la 1.1.0.** El repositorio tenía los 36 archivos completos y el despliegue de GitHub Pages figuraba como correcto, pero la web servía 19-21 archivos vacíos (0 bytes, cabecera `ETag "…-0"`). Cada servidor de su red daba una lista distinta, y la app se quedaba en blanco en el móvil. No fue la subida ni OneDrive. Desde la 1.1.1, si pasa, la app dice qué le falta en lugar de quedarse en blanco, y el modo sin conexión no se instala con archivos vacíos. Un commit nuevo hace que GitHub vuelva a publicar.

El service worker solo borra las cachés que empiezan por `university-os-v`: el resto de apps de `alexlobar.github.io` comparten el almacén de cachés.

## Cómo ampliar

- **Una vista nueva**: un archivo en `js/views/` que registre `UOS.views.<nombre> = { nav, title(params), render(params) }` (`nav` marca la entrada del menú; `render` devuelve un nodo), su ruta en `ROUTES` de `router.js`, su `<script>` en `index.html` y su entrada en `ASSETS` de `sw.js`.
- **Un dato nuevo en una colección**: añádelo a su `CLEAN` en `store.js` con un valor por defecto; los registros antiguos lo reciben al cargarse.
- **Una colección nueva** (como `sessions` y `events` en la 1.1.0): sube `VERSION` en `db.js`, crea el almacén en `MIGRATIONS[n]`, añádela a `COLS` y a su `CLEAN` en `store.js` (y a `CHILD_COLS` si cuelga de una asignatura, para que se borre con ella) y sube `SCHEMA` de las copias.
- **Un indicador nuevo**: en `calc.js`, devolviendo `null` cuando no hay datos para calcularlo, y apúntalo en la tabla de indicadores (`ARQUITECTURA.md` §8).

## Decisiones

- **IndexedDB y no `localStorage`**: los documentos son archivos de varios MB y `localStorage` tiene 5 MB para todo `alexlobar.github.io`. Al arrancar se pide almacenamiento persistente para que el navegador no lo borre por falta de espacio.
- **Todo en memoria, escritura en segundo plano**: la interfaz responde al instante; si una escritura falla (disco lleno, modo privado) sale un aviso y, si IndexedDB no abre, la app funciona en modo temporal avisando de que no se guardará.
- **Sin `innerHTML` con datos** y CSP estricta: lo que escribes nunca se interpreta como código.
- **Sin frameworks ni build**: se abre con doble clic y se publica copiando la carpeta.

## Limitaciones conocidas

- No hay sincronización entre dispositivos ni cifrado con contraseña (fase 6).
- El `.ics` es una foto: si cambias algo en la app, hay que volver a exportarlo (no es una suscripción). Las evaluaciones con hora van sin hora de fin, porque la app no sabe cuánto duran.
- La copia completa se descarga, no se comparte: en Android, el menú de compartir no acepta `.zip`.
- PowerPoint y Word no tienen vista previa: se descargan y se abren con su programa.
- En el móvil, los navegadores no muestran PDF dentro de una página: el visor ofrece *Abrir* (visor de PDF del teléfono) y *Descargar*. En el ordenador se ven dentro de la app.
- El espacio disponible depende del navegador y del disco; *Ajustes → Almacenamiento* enseña lo usado y si el almacenamiento es persistente.
