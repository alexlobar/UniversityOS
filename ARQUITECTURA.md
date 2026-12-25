# University OS — Análisis, arquitectura y plan por fases

Documento de diseño del proyecto. Se actualiza al cerrar cada fase.
Versión de la app documentada: ***1.18.0 (aviso de espacio)** · revisado el 25-12-2026. El historial de versiones está en `HISTORICO.md`, en el README y dentro de la app (`#/novedades`).

---

## 1. Análisis y alcance

### Qué es

Un sistema académico personal: un solo usuario, varias asignaturas, todos sus
materiales y fechas en un mismo sitio, y una pantalla de inicio que dice
**qué toca hacer ahora** a partir de lo que el propio usuario ha registrado.

### Qué no es (y por qué importa)

- **No es un chatbot ni un resumidor de PDFs.** La parte "inteligente" llega por
  fases y siempre se apoya en datos reales: temas marcados, fechas, notas.
- **No inventa nada.** Ningún indicador muestra un porcentaje de dominio que el
  usuario no haya declarado. Si no hay datos, la tarjeta no aparece o explica
  qué registrar. Las reglas de cálculo están en el apartado 8.
- **No es multiusuario:** no hay servidor ni cuentas.
- **No lleva IA ni contraseña.** Se valoraron y se descartaron (17-12-2026).

### Restricciones de partida

| Restricción | Consecuencia |
|---|---|
| Flujo habitual: doble clic en `index.html`, subir la carpeta a GitHub, instalar en el móvil | HTML, CSS y JS sin dependencias ni build. Scripts clásicos (no módulos ES: fallan con `file://`). |
| Hay que guardar PDFs y PowerPoints | `localStorage` (5 MB compartidos con las otras apps de `alexlobar.github.io`) no sirve. Todo va en **IndexedDB**, con cuota de gigas. |
| Privado y seguro | Sin servidor ni servicios de terceros: los datos no salen del dispositivo. |
| Uso diario en ordenador y móvil | PWA instalable, offline, diseño adaptable. |

### Riesgos conocidos

| Riesgo | Mitigación |
|---|---|
| El navegador puede borrar los datos si le falta espacio | `navigator.storage.persist()` en cada arranque y al instalar; estado visible en Ajustes; recordatorio de copia. |
| PC y móvil no se sincronizan solos | Se pasa un archivo de uno a otro y se **combina** (1.6.0): Ajustes → *Móvil y ordenador*. |
| La copia JSON no lleva los archivos (pueden ser gigas) | Los documentos importados sin archivo se marcan «no está en este dispositivo» con opción de volver a subirlo. La copia completa en `.zip` (1.1.0) sí los lleva. |
| PowerPoint/Word no se pueden ver con su formato sin librerías | Se enseña solo su texto (1.6.0) y se ofrece descargarlos. PDF, imágenes, texto, audio y vídeo sí se ven dentro. |
| Cualquiera que use el navegador ve los datos: no hay contraseña ni cifrado | Decisión del usuario. Depende del bloqueo del propio dispositivo. |
| Todas las apps de `alexlobar.github.io` comparten origen: técnicamente, una podría leer la base de datos de otra | Cada app usa sus propios nombres de base y de claves. |

---

## 2. Arquitectura técnica

**Local-first:** la app es un conjunto de archivos estáticos; GitHub Pages solo
los entrega. Todo el estado vive en IndexedDB del navegador.

```
                 ┌──────────────────────────── navegador ────────────────────────────┐
 index.html ───▶ │  views/*  (19 archivos, uno por área)  — pantallas + acciones      │
                 │      │ leen                         │ escriben (save/delete)       │
                 │      ▼                              ▼                              │
                 │  core/calc  (indicadores puros) ◀── core/store (estado en memoria, │
                 │                                       saneado, eventos)            │
                 │  core/router (rutas #/…)               │                           │
                 │  core/ui (modales, toasts, formularios) ▼                           │
                 │  core/icons · core/utils        core/db (IndexedDB + migraciones)  │
                 └────────────────────────────────────────────────────────────────────┘
```

### Capas

| Capa | Hace | No hace |
|---|---|---|
| `core/utils` | Versión, fechas en hora local, formato, `el()`, catálogos | No conoce el estado |
| `core/icons` | Iconos SVG de línea propios | — |
| `core/db` | Abre IndexedDB, aplica migraciones por versión, transacciones | No sanea ni conoce la UI |
| `core/store` | **Única capa que escribe datos.** Carga todo (menos los archivos) a memoria, sanea, mantiene la integridad referencial y emite eventos | No toca el DOM |
| `core/calc` | Indicadores derivados (progreso, próximas fechas, cola de estudio, medias) | No escribe |
| `core/zip` | Escribe y lee archivos `.zip` (copias completas y documentos de Office) | — |
| `core/extract` | Saca el texto de Word, PowerPoint, Excel, OpenDocument y texto | No lee los PDF |
| `core/ics` | Genera el archivo `.ics` para otros calendarios | — |
| `core/ui` | Toasts, modales apilables, menús, constructor de formularios y las piezas comunes: cabecera (`pageHead`, con `more` para el menú «Más»), pastillas (`facts`, `pill`), notas (`gradePill`, `gradeTag`), cifras (`stat`), pestañas (`segTabs`) y tabla ordenable (`sortTable`) | Nunca escribe datos |
| `core/router` | Rutas por hash, repintado agrupado, conserva el foco | — |
| `views/*` | Un archivo por área: pinta su pantalla y orquesta sus acciones. Registra pantallas en `UOS.views` y lo que usan otras vistas en `UOS.feature` | No llaman a IndexedDB directamente |
| `app.js` | Arranque, shell (sidebar y barra inferior), PWA, avisos | — |

### Flujo de datos

1. Al arrancar, `store.load()` lee todas las colecciones de metadatos a memoria
   (son pequeñas) y solo las **claves** de los archivos. Los blobs se leen bajo
   demanda al abrir o descargar un documento.
2. Una acción (p. ej. marcar un tema como estudiado) llama a `store`, que
   actualiza la memoria **de forma síncrona**, emite un evento y escribe en
   IndexedDB en segundo plano. Si la escritura falla, avisa con un toast.
3. `app` escucha los eventos y pide al router un repintado (uno por frame). El
   router guarda el foco por `data-focus-key` y lo devuelve tras repintar.
4. Las subidas de archivos son la excepción: **se espera** a que IndexedDB
   confirme antes de mostrarlos, para no enseñar un documento que no se guardó.
5. **Varias pestañas (1.17.1).** Cada escritura deja una marca (`meta`, clave `rev`) en su misma
   transacción y avisa a las demás por `BroadcastChannel`. La que recibe el aviso vuelve a leer la base
   entera y emite `remote`. Si el aviso no llega, la marca se compara al volver a la pestaña y en cada
   escritura. Por eso **todo lo que escribe datos pasa por `write()`** (solo la caché `texts` va aparte).
   Una ficha abierta enseña un aviso fijo; el editor de apuntes se pone al día o guarda las dos versiones.

### Seguridad y privacidad

- Ningún dato sale del dispositivo: sin servidor, sin analítica, sin fuentes ni
  CDNs externos.
- `Content-Security-Policy` estricta en `index.html`: solo scripts propios,
  `blob:` para ver documentos, nada de `eval` ni recursos remotos.
- El DOM se crea con `el()` y `textContent`; nunca `innerHTML` con datos.
- Los documentos se abren como `blob:` locales y se revocan al cerrar.
- Sin contraseña ni cifrado: se descartó.

### Cómo crece

- **Nueva pantalla:** un archivo en `views/`, registrado en `UOS.views` y una ruta en `router`.
- **Nueva colección** (sesiones de estudio, eventos de calendario…): una
  migración `vN` en `core/db`, su saneado en `core/store` y sus indicadores en `core/calc`.
- **Campo nuevo:** su valor por defecto y su saneado en `core/store`, y subir `SCHEMA` si va en las copias.
- **Ajuste nuevo:** en `defaultSettings` y `cleanSettings`; en `SHARED_SETTINGS` solo si debe viajar al otro dispositivo.
- **Archivo JS o CSS nuevo:** añadirlo a `index.html` **y** a la lista de `sw.js` (y, si es JS, a `PARTS` de `boot-theme.js`); si falta en `sw.js`, no funciona sin conexión.
- **Créditos, curso, periodo o nota en una pantalla:** siempre con `ui.facts`, `ui.gradeTag` o `ui.gradePill`, nunca con un formato propio.
- **Letra y separación:** solo con las variables de `tokens.css` (`--fs-*` y `--g1`…`--g6`). Un tamaño en píxeles no crece con *Tamaño de letra*.
- **Cálculo nuevo o cambiado:** en `calc.js`, con su caso hecho a mano en `pruebas/calculos.js`.
- **Versión nueva:** cambiarla en `utils.js` (`VERSION`), `sw.js` (`CACHE`) e `index.html` (`data-build`), y añadir su
  entrada arriba en `views/changelog.js`, con la fecha de `BUILD_DATE`. `Plantillas\Comprobar-version.ps1` avisa si algo no cuadra.
---

## 3. Esquema de datos (IndexedDB `universityOS`, versión 4)

La base de datos y las copias tienen numeraciones distintas: la base va por la **versión 4** y las copias por el
**esquema 11** (`SCHEMA` en `store.js`). El esquema sube con cada campo nuevo, para que una app anterior rechace la
copia en vez de importarla perdiendo datos.

Todos los registros llevan `createdAt` y `updatedAt`, aunque no se repita en cada tabla.

Fechas de calendario: `"AAAA-MM-DD"` en hora local. Marcas de tiempo: milisegundos (`Date.now()`).

### `subjects` — asignaturas

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | UUID |
| `name` | string | obligatorio |
| `code` | string | código oficial, opcional |
| `teacher`, `teacherEmail`, `officeHours` | string | profesor, correo y tutorías |
| `description` | string | |
| `color` | id de catálogo | `indigo`, `blue`, `teal`… (`utils.SUBJECT_COLORS`) |
| `credits` | number \| null | ECTS |
| `semester` | `''` \| `1C` \| `2C` \| `anual` | |
| `level` | `''` \| `1`…`6` | curso de la carrera (1.11.0) |
| `targetGrade` | number \| null | nota objetivo, de 5 a 10 (1.11.0) |
| `weeklyGoal` | number \| null | objetivo de estudio, en minutos a la semana (1.4.0) |
| `evaluation` | `[{ id, name, weight, minGrade, grade, log }]` | bloques de la guía docente (1.2.0, hasta 20). `grade` es la nota directa de un bloque sin evaluaciones; `log`, sus notas anteriores (1.10.0) |
| `evaluationNotes` | string | reglas de la guía que la app no calcula |
| `archived` | boolean | archivadas: fuera del inicio y la barra lateral |
| `attendance` | `{ max, minPct, total, justifiedCount }` | límite de faltas (1.7.0): un número de faltas **o** un % mínimo sobre `total` clases (vacío: las clases de la asignatura en el calendario); si las justificadas cuentan |
| `absences` | `[{ id, date, justified, note, at }]` | faltas apuntadas (hasta 400), ordenadas por día |
| `attempts` | `[{ id, year, grade, noShow, absences, blocks: [{ name, grade }], at }]` | cursos en que se suspendió y se arrastró (1.8.0, hasta 20): la matrícula es `attempts.length + 1` |
| `order`, `createdAt`, `updatedAt` | number | |

### `units` — temas y unidades (índice `subjectId`)

| Campo | Tipo | Notas |
|---|---|---|
| `id`, `subjectId` | string | |
| `title` | string | |
| `order` | number | orden en el temario |
| `status` | `pending` \| `studying` \| `studied` \| `reviewed` | **lo declara el usuario** |
| `statusAt` | number \| null | cuándo cambió por última vez |
| `history` | `[{ s, at }]` (máx. 30) | historial de estados: base del repaso espaciado |
| `confidence`, `confidenceAt` | 1–5 \| null, number \| null | autoevaluación del usuario (1.5.0) |
| `confidenceLog` | `[{ v, at }]` (máx. 20) | valores anteriores de la confianza |
| `mistakes` | `[{ id, text, fix, source, resolved, resolvedAt, at }]` (máx. 100) | errores apuntados (1.5.0) |
| `tags` | `sure` \| `hard` \| `review` (varias) | «Entra seguro», «Difícil», «Repasar» (1.10.0) |

### `documents` — metadatos de documentos (índice `subjectId`)

| Campo | Tipo | Notas |
|---|---|---|
| `id`, `subjectId` | string | |
| `unitId` | string \| null | tema al que pertenece, opcional |
| `name`, `mime`, `size` | | |
| `category` | `teoria` \| `apuntes` \| `ejercicios` \| `examenes` \| `practicas` \| `bibliografia` \| `otro` | se deduce del nombre al subir y se puede cambiar |
| `fileId` | string | clave en `files` |

### `files` — contenido binario

`{ id, blob }`. Separado de `documents` para que listar no cargue megas.

### `texts` — texto sacado de los documentos (versión 4)

`{ id: fileId, docId, v, kind, text, parts: [{ label, start }], error, size, at }`. Lo llena `extract.js`
(Word, PowerPoint, Excel, OpenDocument y texto; hasta 400 000 caracteres por documento) para buscar dentro.
Es una **caché**: no va en las copias, se rehace si cambia el archivo (`size`) o el lector (`v`), se borra
con su documento y con *Borrar todo*, y se carga aparte, después de arrancar.

### `notes` — apuntes personales (índice `subjectId`)

`id`, `subjectId`, `unitId|null`, `title`, `body` (texto), `pinned`, `createdAt`, `updatedAt`.

### `assessments` — exámenes y entregas (índice `subjectId`)

| Campo | Tipo | Notas |
|---|---|---|
| `type` | `exam` \| `partial` \| `assignment` \| `lab` \| `presentation` \| `other` | los dos primeros cuentan como «examen» |
| `title`, `date`, `time`, `place`, `notes` | | `date` puede ir vacía (sin fecha aún) |
| `weight` | number \| null | % de la nota final |
| `unitIds` | string[] | temas que entran; vacío = todo el temario |
| `status` | `pending` \| `done` | |
| `grade`, `maxGrade` | number \| null, number | nota obtenida (la introduce el usuario) sobre `maxGrade` (10 por defecto) |
| `componentId` | string \| null | bloque de `subject.evaluation` al que pertenece (1.2.0) |
| `group`, `members` | boolean, string[] | trabajo en grupo y sus integrantes (hasta 12) |
| `gradeLog` | `[{ g, max, at }]` (máx. 12) | notas anteriores (1.10.0) |

### `sessions` — sesiones de estudio (índice `subjectId`, versión 2)

| Campo | Tipo | Notas |
|---|---|---|
| `id`, `subjectId` | string | |
| `unitId` | string \| null | tema estudiado, opcional |
| `date`, `time` | `"AAAA-MM-DD"`, `"HH:MM"` \| `''` | día y hora de inicio (locales). Una sesión que pasa de medianoche cuenta en el día en que empezó |
| `minutes` | entero 1–720 | duración real (cronómetro) o la que apunte el usuario |
| `source` | `timer` \| `manual` | de dónde salió: no cambia el cálculo, solo se muestra |
| `note` | string | qué se hizo, opcional |

### `events` — eventos propios del calendario (versión 2)

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | |
| `subjectId` | string \| null | asignatura, opcional |
| `kind` | `class` \| `tutoring` \| `holiday` \| `other` | clase, tutoría, día no lectivo, otro |
| `title`, `place`, `notes` | string | |
| `date`, `time`, `endTime` | | `time` vacío = todo el día; `endTime` > `time` |
| `seriesId` | string \| null | los eventos creados con «repetir cada semana» comparten serie |

### `records` — expediente (versión 3)

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | |
| `subjectId` | string \| null | si se pasó desde una asignatura de la app; null si se borra |
| `name`, `code`, `notes` | string | |
| `credits` | number \| null | 0–60 ECTS |
| `grade` | number \| null | 0–10; null si es reconocida sin nota |
| `recognized` | boolean | reconocida o convalidada sin nota: suma créditos, no entra en la media |
| `honors` | boolean | matrícula de honor (solo con nota ≥ 9) |
| `year` | string | curso «2024-25» o vacío |
| `semester` | `''` \| `1C` \| `2C` \| `anual` | |
| `level` | `''` \| `1`…`6` | curso de la carrera (1.11.0); `year` es el año académico |
| `type` | `''` \| `basic` \| `mandatory` \| `optional` \| `internship` \| `thesis` \| `other` | carácter |
| `call` | `''` \| `ord` \| `extra` | convocatoria |

### `meta`

`{ key: 'settings', value: { … } }`, con dos clases de ajustes:

**Compartidos** (`SHARED_SETTINGS`: viajan al combinar con otro dispositivo)

| Campo | Notas |
|---|---|
| `name`, `academicYear`, `degreeName`, `degreeCredits` | perfil y carrera |
| `creditsByType` | créditos que pide el plan de cada carácter (1.10.0) |
| `creditsPerLevel` | créditos de cada curso; vacío = 60 (1.13.0) |
| `enrolPlan` | `[{ id, plan, name, credits, semester, level, subjectId }]`: asignaturas de los planes de matrícula A, B y C (1.13.0; varios planes desde la 1.14.0). Hasta 40 por plan |
| `enrolPlanNames`, `enrolPlanActive` | nombre de cada plan y cuál se usa (el del mapa) |
| `requirements` | `[{ id, name, minAvg, minCredits, deadline, note }]`: notas de corte y requisitos (1.13.0, hasta 12) |
| `studyDays`, `topicMinutes` | minutos libres de lunes a domingo y estimación por tema |
| `maxCalls` | convocatorias por asignatura en tu universidad; vacío = sin indicar (1.17.0) |
| `targetAverage` | media objetivo del expediente |
| `pomodoro` | `{ on, work, rest, longRest }` |
| `backupEveryDays` | cada cuánto se recuerda la copia: 0 (nunca), 7, 14 o 30 |

**De cada dispositivo** (no viajan al combinar)

| Campo | Notas |
|---|---|
| `theme` | `auto` \| `light` \| `dark` \| `paper` |
| `look` | `{ accent, text, density }` |
| `tabbar`, `dash` | 4 botones de la barra del móvil; `{ order, hidden }` de las tarjetas del inicio |
| `scope`, `scopeMode`, `scopes` | filtro de periodo y curso: el común, si es `shared` o `screen`, y el de cada pantalla (1.11.0 y 1.12.0) |
| `tableCols` | columnas elegidas en cada tabla: `{ subjects, assessments, transcript }`; sin elegir, las de siempre (1.16.0) |
| `views` | vista elegida: `subjects` (`cards` \| `table`), `assessments` (`list` \| `table`) y `transcript` (`list` \| `table` \| `map`) (1.15.0) |
| `pinnedFolds`, `seenVersion`, `lastBackupAt`, `lastSyncAt` | lo plegado, última versión vista y fechas de copia y de combinación |

`updatedAt` es la fecha del último cambio en los compartidos.

En el mismo almacén, desde la versión 2 de la base, está el cronómetro: `{ key: 'timer', value: { subjectId, unitId, startedAt, pausedAt, pausedMs, pomo, breakUntil } | null }`:
el cronómetro guarda **marcas de tiempo**, no un contador, así que sigue siendo exacto
aunque se recargue, se cierre la app o el móvil suspenda la pestaña. No va en las copias.
Con el pomodoro (1.7.0), `pomo` guarda las duraciones elegidas al empezar y los bloques hechos; al cumplirse un bloque, el cronómetro se pausa **en el minuto exacto en que acabó** (aunque la app estuviera cerrada) y `breakUntil` marca el fin del descanso. Nunca sigue solo.

Desde la 1.6.0, `{ key: 'deleted', value: [{ col, id, at }] }`: lo borrado de los últimos 400 días (hasta 5000).
Va en las copias (`deleted`) para que al combinar no reaparezca lo que se borró en el otro dispositivo; deshacer
un borrado lo quita de la lista. `settings.updatedAt` cambia solo cuando cambia algo compartido
(perfil, carrera, plan, recordatorio de copias), no con el tema ni con las fechas de copia.

Desde la 1.17.1, `{ key: 'rev', value }`: marca de la última escritura, para saber si otra pestaña ha guardado algo. No va en las copias.

### `localStorage`

Solo lo que hay que leer antes de pintar o es de poca importancia; nunca datos académicos:

| Clave | Contenido |
|---|---|
| `universityOS.theme` | copia del tema, para que `boot-theme.js` lo aplique sin destello |
| `universityOS.look` | copia de color, letra y densidad |
| `universityOS.readSize` | tamaño de letra del modo lectura |

### Relaciones e integridad

```
subject 1──n units
subject 1──n documents n──1 files
subject 1──n notes
subject 1──n assessments n──n units (unitIds)
subject 1──n sessions
subject 0..1──n events, records (opcional)
units   1──n documents / notes / sessions (opcional)
```

- Borrar una **asignatura** borra en una sola transacción sus temas, documentos
  (y archivos), apuntes, evaluaciones, sesiones y eventos. Sus líneas del expediente se conservan. Pide confirmación con el recuento.
- Borrar un **tema** no borra sus documentos, apuntes ni sesiones: quedan «sin tema». Se puede deshacer.
- Al cargar y al importar se repara la integridad (referencias a temas que no existen → `null`).
- **Migraciones:** `db.js` tiene una función por versión (`v1`, `v2`…) que se
  ejecuta en orden en `onupgradeneeded`. Un campo nuevo no necesita migración:
  basta con su valor por defecto en el saneado.

---

## 4. Estructura de carpetas

```
UniversityOS/
├── index.html            Shell: sidebar, barra inferior, contenedor de vistas
├── manifest.json · sw.js · icon.svg · icon-*.png
├── css/
│   ├── tokens.css        Variables de diseño: colores (claro/oscuro/papel), tipografía, radios
│   ├── base.css          Reset, tipografía y layout del shell
│   ├── components.css    Botones, tarjetas, formularios, modales, menús, toasts
│   ├── comunes.css       Piezas de varias pantallas: cifras, pastillas, tablas, filtro, buscador, densidad
│   ├── inicio.css · asignaturas.css · estudio.css
│   ├── calendario.css    Calendario y evaluaciones
│   └── expediente.css · ajustes.css
├── js/
│   ├── boot-theme.js     Aplica el tema y el aspecto antes de pintar (evita el destello)
│   ├── core/             utils, icons, db, store, calc, zip, extract, ics, ui, router
│   ├── views/            22 archivos (tabla de abajo)
│   └── app.js            Arranque
├── pruebas/              Casos de los cálculos hechos a mano (index.html o en-node.js), con una base de datos de mentira
├── ARQUITECTURA.md       Este documento
├── HISTORICO.md          Todos los cambios por versión
└── README.md             Uso, publicación y decisiones
```

| Archivo de `views/` | Contenido |
|---|---|
| `dashboard` | Inicio |
| `subjects` | Lista y ficha de asignaturas, barra del filtro, curso y periodo en bloque |
| `tables` | Lo común de las tablas: columnas, copiar, editar en la celda y marcar varias |
| `averages` | Medias de trabajos, asistencia y examen puestas a mano; cursos anteriores de una asignatura que se repite |
| `repeat` | Convocatorias gastadas y material del curso pasado |
| `topics` | Temas, etiquetas, confianza y errores |
| `documents`, `notes` | Documentos con visor; apuntes y modo lectura |
| `assessments` | Exámenes y entregas |
| `grades` | Pestaña Notas: bloques, calculadora, nota objetivo y extraordinaria |
| `transcript` | Expediente: por años, tabla, medias y créditos |
| `career` | Planes de matrícula, requisitos, carga y resumen del cuatrimestre, pegar exámenes, mapa y media final |
| `course` | Cerrar el curso y asignaturas arrastradas |
| `attendance` | Asistencia y faltas |
| `calendar`, `timetable` | Mes, semana y horario; pegar el horario |
| `plan`, `performance` | Plan de estudio y repasos; puntos débiles y evolución |
| `study` | Cronómetro, pomodoro, concentración y sesiones |
| `search` | Buscador (Ctrl K) |
| `settings`, `changelog` | Ajustes y copias; novedades |

Orden de carga: `utils → icons → db → store → calc → zip → extract → ics → ui → router → views/* → app`.
---

## 5. Dependencias

**Ninguna en tiempo de ejecución.** Gráficos (barras y anillos) en SVG/CSS
propios, iconos propios, tipografía del sistema.

Solo para probar en local: el Node portátil de `~/dev/tools` sirviendo la carpeta.

El texto de Word, PowerPoint y Excel se saca con código propio (son `.zip` con XML:
`zip.js` + `DOMParser`). `pdf.js` (≈1,7 MB) se valoró para los PDF y se decidió no añadirlo.

---

## 6. Diseño visual y navegación

**Principios:** sobrio y denso como Linear, cálido como Notion, datos claros
como Stripe. Una acción principal por pantalla. Nada de botones decorativos.

| Elemento | Decisión |
|---|---|
| Tema | Claro, oscuro, papel (crema, con serifa) o automático (del sistema). Variables en `tokens.css`. |
| Tipografía | Pila del sistema (Inter/Segoe UI/SF), 14 px en escritorio, 15 px en móvil, números tabulares |
| Color | Neutros + un color principal a elegir entre 8 (índigo por defecto). Cada asignatura tiene su color, y cada curso de la carrera (1.º–6.º) el suyo |
| Notas | Color por calificación: gris aprobado, azul notable, verde sobresaliente, principal con ★ matrícula de honor, rojo suspenso. Siempre con la cifra: nunca solo color |
| Superficies | Tarjetas con borde de 1 px, radio 12 px, sombra mínima; el fondo no compite |
| Movimiento | Entradas de 150–200 ms; se desactiva con `prefers-reduced-motion` |
| Estados de tema | Iconos tipo Linear: círculo vacío → medio → check → check con anillo |

### Navegación

- **Escritorio:** sidebar fija con Inicio, Asignaturas, Calendario, Evaluaciones, Plan de estudio, Rendimiento y
  Expediente, el botón de estudiar, la lista de asignaturas activas (con su color) y Ajustes abajo.
- **Móvil (< 860 px):** barra inferior con 4 botones a elegir en Ajustes, más Ajustes; la cabecera de cada pantalla hace de barra superior.
- **Filtro de periodo y curso:** barra en Inicio, Asignaturas, Evaluaciones, Calendario y Expediente. Es común a todas o uno por pantalla.
- **Rutas:** `#/` inicio · `#/asignaturas` · `#/asignaturas/:id/:pestaña` · `#/evaluaciones` · `#/expediente` ·
  `#/calendario/:mes` · `#/calendario/semana/:día` · `#/plan` · `#/rendimiento` · `#/novedades` · `#/ajustes`.
  La pestaña va en la ruta: recargar o volver atrás deja donde estabas.
---

## 7. Fases y tareas

Cada tarea es pequeña y se da por buena solo cuando se comprueba en el navegador.

### Fase 1 — Cimientos + asignaturas (v1.0.0) · hecha

| # | Tarea | Se comprueba |
|---|---|---|
| 1.1 | Shell, rutas, tema claro/oscuro, PWA (manifest, sw, iconos, botón Instalar) | Navegar por todas las rutas; cambiar tema sin destello; F5 conserva la ruta |
| 1.2 | IndexedDB con migraciones, store con saneado y eventos | Recargar conserva los datos; un campo corrupto no rompe el arranque |
| 1.3 | Asignaturas: crear, editar, archivar, eliminar en cascada | El recuento de la confirmación coincide con lo borrado |
| 1.4 | Temas: alta rápida (varias líneas a la vez), estado, orden, ficha del tema | Pegar 5 líneas crea 5 temas; el progreso cambia al marcar |
| 1.5 | Documentos: subir (botón y arrastrar), ver, descargar, editar, reemplazar, eliminar | Un PDF se ve dentro; un PPTX ofrece descargar; borrar libera el archivo |
| 1.6 | Apuntes: editor con guardado automático, fijar, por tema | Escribir y recargar conserva el texto |
| 1.7 | Evaluaciones: exámenes y entregas con temas, peso, estado y nota | Marcar como hecha y poner nota actualiza el inicio |
| 1.8 | Inicio: indicadores, próximas fechas, progreso, «qué estudiar ahora», notas | Todo cuadra con los datos introducidos; sin datos, no hay tarjetas vacías |
| 1.9 | Ajustes: perfil, tema, copia (exportar/importar), almacenamiento, versión, borrar todo | Exportar → borrar → importar deja todo igual (salvo archivos) |

### Fase 2 — Tiempo y calendario (v1.1.0) · hecha

| # | Tarea | Se comprueba |
|---|---|---|
| 2.1 | Base de datos v2: `sessions`, `events` y cronómetro en `meta`; copias con esquema 2 (las de esquema 1 se siguen importando) | Una base v1 con datos pasa a v2 sin perder nada; una copia v1 se importa |
| 2.2 | Cronómetro: empezar (asignatura y, si quieres, tema), pausar, seguir, parar y guardar; al guardar se puede marcar el estado del tema | Recargar con el cronómetro en marcha sigue contando; al pararlo se guarda la sesión con su duración |
| 2.3 | Sesiones a mano (registrar, editar, borrar con deshacer); tiempo por asignatura (resumen) y por tema (ficha) | Lo que se ve suma exactamente las sesiones registradas |
| 2.4 | **Estudio esta semana** en el inicio: minutos por día (una serie, color de acento), reparto por asignatura con nombres, total y semana anterior; vista en tabla | Solo aparece si hay sesiones; los totales cuadran con la lista |
| 2.5 | Calendario: mes con día seleccionado y semana con agenda y horas; eventos propios (clase, tutoría, día no lectivo) con repetición semanal | Evaluaciones, eventos y sesiones salen en su día; borrar «este y los siguientes» no toca los anteriores |
| 2.6 | Exportar `.ics` (evaluaciones y eventos; de hoy en adelante o todo) | El archivo es válido (líneas plegadas, caracteres escapados) y las horas son locales |
| 2.7 | Búsqueda global (Ctrl+K o botón): asignaturas, temas, documentos, apuntes, evaluaciones y eventos | Encuentra sin importar tildes ni mayúsculas; flechas + Intro abren el resultado |
| 2.8 | Copia completa en ZIP: datos + documentos en carpetas por asignatura; importar el ZIP restaura también los archivos | Exportar ZIP → borrar todo → importar ZIP deja los documentos abriéndose |

Decisiones:
- **Navegación**: entra *Calendario* (barra lateral y barra inferior, que pasa a 5 destinos).
  La vista *Semana* del calendario es también la pantalla del estudio semanal: no hay una sexta sección.
- **El cronómetro guarda marcas de tiempo** (ver `meta`), no cuenta segundos en memoria.
  Si se queda en marcha más de 12 horas, al pararlo se avisa y se propone corregir la duración.
- **ZIP sin compresión** (los PDF y PowerPoint ya vienen comprimidos): escribirlo es rápido
  y leerlo no necesita librerías. Se leen también ZIP comprimidos (*deflate*) si el navegador
  tiene `DecompressionStream`. Límite: 4 GB (sin ZIP64).
- **.ics con hora local «flotante»**: un examen a las 10:00 sale a las 10:00 en el calendario,
  sin conversiones de zona. Las evaluaciones con hora no tienen duración (no se inventa una).
- **Gráfico semanal de una sola serie**: los 12 colores de asignatura no pasan las comprobaciones
  de distinción (daltonismo y visión normal: cian/verde azulado, violeta/índigo…) y los elige el
  usuario, así que las barras van en el color de acento y el reparto por asignatura va con nombres.
- **Eventos de una serie**: editar cambia solo ese día; borrar pregunta «solo este» o «este y los siguientes».

Comprobado en el navegador (escritorio y móvil, claro y oscuro): migración v1 → v2 con datos, copia
de esquema 1, cronómetro tras recargar, terminar/pausa/descartar, sesiones a mano con validación,
calendario con series y día no lectivo, `.ics` (plegado a 75 octetos, escapes, CRLF), búsqueda con
teclado, y copia completa: ZIP leído por .NET, CRC-32 contra el valor de referencia, y exportar →
borrar todo → importar con el documento abriéndose.

### Fase 3 — Notas de las asignaturas actuales (v1.2.0) · hecha

Pedido el 16-12-2026: seguir la nota de cada asignatura según su guía docente, saber qué
hace falta en el examen y apuntar los trabajos (individuales o en grupo).

| # | Tarea | Se comprueba |
|---|---|---|
| 3.1 | Sistema de evaluación en la asignatura (`subject.evaluation`: bloques con nombre, peso y nota mínima; más reglas en texto). Editor con filas y *Pegar de la guía* | Pegar «Examen final 60 % (mínimo 4)» crea el bloque con su peso y su mínimo |
| 3.2 | Cada evaluación se vincula a un bloque (`componentId`); un bloque sin evaluaciones admite nota directa (participación…) | Borrar un bloque desvincula sus evaluaciones sin borrarlas |
| 3.3 | Pestaña **Notas**: nota de lo calificado, puntos asegurados y, con todo calificado, nota final con los mínimos | Cuadra con la cuenta a mano de un caso de la guía |
| 3.4 | Calculadora: notas supuestas para lo pendiente; si queda un bloque sin rellenar, qué nota necesita para 5, 7 y 9 (respetando su mínimo) | «Imposible» si pasa de 10; «ya lo tienes» si basta con el mínimo |
| 3.5 | Trabajos: individual o en grupo, con integrantes; se ven en las filas de evaluaciones | Un trabajo en grupo enseña sus integrantes y su nota |
| 3.6 | Inicio y resumen de la asignatura: nota actual y, si solo queda un bloque, qué nota hace falta en él | Sin sistema de evaluación, sigue la media de antes |

Decisiones:
- **Sin migración de base de datos**: el sistema va dentro de la asignatura y el bloque dentro de la
  evaluación. Las copias pasan a **esquema 3** para que una app 1.1 no importe una copia 1.2 perdiendo
  el sistema de evaluación.
- **Dentro de un bloque**, las evaluaciones cuentan lo mismo, salvo que todas tengan su propio peso
  (entonces se reparte el del bloque en esa proporción). Se dice en pantalla.
- **Nada inventado**: lo pendiente no tiene nota hasta que el usuario la supone en la calculadora; si los
  pesos no suman 100 %, no hay nota final ni calculadora (se avisa). Reglas que la app no sabe calcular
  (p. ej. «si no llegas al mínimo, la nota es la del examen») se apuntan como texto y se enseñan.
- **Aprobado = 5** sobre 10 y todos los mínimos cumplidos. La nota necesaria se redondea hacia arriba
  (un 9,833… se dice 9,84: con 9,83 no llegaría).
- Comprobado (16-12-2026): un caso de guía hecho a mano (60 % examen con mínimo 4, 25 % prácticas, 15 % trabajo)
  da 7,75 de media, 3,1 puntos asegurados y 4 / 6,5 / 9,84 para 5 / 7 / 9; con un 3,5 en el examen sale 5,2 pero
  suspenso por el mínimo. La copia ida y vuelta conserva bloques, grupo e integrantes, y quitar un bloque deja
  su trabajo sin bloque.

### Fase 4 — Expediente (v1.3.0) · hecha

| # | Tarea | Se comprueba |
|---|---|---|
| 4.1 | Base de datos v3: almacén `records` (asignaturas aprobadas); estudios (nombre y créditos) en ajustes; copias con esquema 4 | Una base v2 con datos pasa a v3; la copia ida y vuelta conserva el expediente |
| 4.2 | Pantalla *Expediente*: por cursos, media ponderada por créditos, créditos, progreso y créditos por carácter | La media cuadra con la cuenta a mano |
| 4.3 | Alta y edición una a una (con nota de 5 a 10 o reconocida sin nota, matrícula de honor desde 9) | No deja guardar un suspenso |
| 4.4 | *Pegar del expediente*: columnas por tabulador, «;», varios espacios o texto de PDF; títulos reconocidos; la app adivina qué es cada columna y se corrige | Suspensas, no presentadas y repetidas se saltan y se dice por qué |
| 4.5 | *Pasar al expediente* desde una asignatura actual, con la nota final de la pestaña Notas y la opción de archivarla | Borrar la asignatura deja su línea en el expediente |

Decisiones:
- **Un almacén aparte** y no una asignatura archivada: lo de otros años no tiene temas ni documentos, y
  el expediente debe sobrevivir a borrar una asignatura (su `subjectId` pasa a null).
- **Solo aprobadas**: es lo que pidió el usuario («asignaturas que ya he superado»). Una suspensa sigue
  como asignatura activa hasta la convocatoria siguiente.
- **La media es la del RD 1125/2003**: Σ créditos × nota ÷ Σ créditos de las que tienen nota; las
  reconocidas sin nota no cuentan en la media. Se dice que para trámites vale la del certificado.
- **La nota la confirma el usuario**: la calculada en Notas solo se propone; la oficial es la del acta.
- **En el móvil** la barra inferior ya tiene cinco botones: el expediente se abre desde *Asignaturas*.
- Comprobado (17-12-2026): una tabla con títulos de la web y un texto de PDF sin columnas se leen bien
  (la suspensa se salta, la matrícula de honor y la reconocida se detectan); 7 asignaturas dan 7,28 de
  media y 42 ECTS, como la cuenta a mano. Pasar *Redes* con un 6,8 la archiva, y al borrarla su línea se queda.

### Fase 5 — Planificación (v1.4.0) · hecha

| # | Tarea | Se comprueba |
|---|---|---|
| 5.1 | *Mis horas*: minutos libres de lunes a domingo (`studyDays`) y estimación de minutos por tema (`topicMinutes`) en ajustes; copias con esquema 5 | Sin horas, el plan lo pide en vez de inventarlas |
| 5.2 | Plan (`calc.plan`): temas sin estudiar de los exámenes de los próximos 60 días, examen más cercano primero, hasta el día antes; hoy solo con lo que queda del día | Cuadra con la cuenta a mano y avisa de lo que no cabe |
| 5.3 | Tiempo de un tema: media de los temas estudiados de la asignatura con sesiones (2 o más) o la estimación del usuario, menos lo ya registrado | El plan dice qué dato usa en cada asignatura |
| 5.4 | Repaso espaciado (`calc.reviewInfo`): 1, 3, 7, 14, 30, 60 días desde el último estudio o repaso de la racha; *Repasado* (`store.reviewUnit`) lo apunta aunque el tema ya estuviera repasado | Estudiado hoy → mañana; repasado → a los 3 días |
| 5.5 | Objetivo semanal (`weeklyGoal`, minutos) en el formulario de la asignatura; barra en el inicio, en el plan y en *Tiempo de estudio* | Cuenta de lunes a domingo |
| 5.6 | Inicio: *Para hoy* (plan del día y repasos) justo después del próximo examen, también en el móvil | Sin nada para hoy, no aparece |
| 5.7 | Registro de cambios desde la 1.0.0 (`#/novedades`, enlace en Ajustes) y aviso único tras actualizar (`seenVersion`) | La primera vez que se abre la app no avisa |

Decisiones:
- **El plan no se guarda**: se recalcula con lo que hay cada vez. Nada que mantener al día ni que se quede
  desfasado; lo que no se hace un día pasa al siguiente.
- **Solo temas, solo exámenes**: los trabajos no tienen temas que estudiar; su fecha ya está en el inicio.
- **El tiempo de un tema es honesto**: medido cuando hay datos, y si no, la cifra del usuario con su nombre.
- **Repasos con intervalos fijos**, no un algoritmo de memoria: la app no sabe lo que recuerdas (eso es la
  autoevaluación de la Fase 6). Solo dice cuándo toca volver a mirar un tema.
- **En el móvil** el plan se abre desde *Qué estudiar ahora* o *Para hoy*: la barra inferior sigue con cinco botones.
- Comprobado (17-12-2026): 6 temas de 1 h, 1 estudiado, 30 min ya hechos hoy en otro, examen en 4 días y
  2 h libres de lunes a viernes (jueves): hoy 30 min + 1 h, viernes 2 h, y «No da tiempo» con 1 h de 1 tema.

### Fase 6 — Rendimiento y debilidades (v1.5.0) · hecha

| # | Tarea | Se comprueba |
|---|---|---|
| 6.1 | Tema con `confidence` (1–5 o null), `confidenceAt` y `confidenceLog` (últimas 20) y `mistakes` (hasta 100: texto, cómo se hace, dónde, resuelto); copias con esquema 6, sin migración de la base | Tras recargar, la confianza, su historial y los errores siguen ahí |
| 6.2 | Ficha del tema: *¿Cómo lo llevas?* (1–5, con el valor anterior), errores con resolver/editar/borrar (con deshacer) y el próximo repaso | Un error resuelto se tacha y no cuenta como punto débil |
| 6.3 | `calc.weaknesses`: confianza ≤ 2, errores sin resolver, o repaso pendiente con examen en ≤ 14 días; cada motivo escrito; orden por examen más cercano y número de motivos | Con un 2 y un error abierto salen los dos temas, cada uno con su motivo |
| 6.4 | Gráfico de evolución (`performance.lineChart`): notas con fecha a base 10, en orden, línea del 5, último valor rotulado, detalle al pasar el ratón y vista en tabla; en Rendimiento y en la pestaña Notas | 15/20 sale como 7,5; la nota sin fecha se cuenta aparte |
| 6.5 | Media del expediente por curso con el mismo gráfico | 6 y 7,5/8,5 con iguales créditos dan 6 y 8 |
| 6.6 | Pantalla *Rendimiento* (`#/rendimiento`), *Puntos débiles* en el inicio, confianza y errores en la lista de temas, *Apuntar un error* con asignatura y tema | — |

Decisiones:
- **La confianza la pone el usuario** y nunca se deduce (ni del tiempo, ni del estado, ni de las notas): es la
  única forma de no inventar un «dominio».
- **Errores dentro del tema** y no en un almacén aparte: se copian, se borran y se restauran con su tema sin
  migrar la base de datos.
- **Sin puntuación de debilidad**: se ordena, pero lo que se enseña son los motivos.
- **Notas en orden y a la misma distancia**, no en una escala de tiempo: son pocas y lo que importa es la secuencia;
  la fecha va debajo de cada punto y en la tabla.
- **Una sola serie por gráfico** (color de acento, sin leyenda): varias asignaturas van en gráficos separados
  con la misma escala 0–10, porque los colores de asignatura los elige el usuario y pueden no distinguirse.
- Comprobado (17-12-2026): un tema con 4 → 2 y otro con un error abierto y uno resuelto salen como puntos débiles
  con su motivo y el examen en 5 días; 4, 15/20 y 6,5 se dibujan como 4, 7,5 y 6,5; dos cursos dan 6 y 8.

### Fases 7 y 8 — Buscar dentro y varios dispositivos (v1.6.0) · hechas, sin IA ni contraseña

El asistente con IA y la contraseña con cifrado se **descartaron** (decisión del usuario, 17-12-2026).

| # | Tarea | Se comprueba |
|---|---|---|
| 7.1 | `extract.js`: texto de `.docx` (párrafos, notas al pie), `.pptx` (por diapositiva, en orden numérico), `.xlsx` (cadenas de las celdas), `.odt/.odp/.ods` y texto, con `zip.read` + `DOMParser`; cola en segundo plano al arrancar y al cambiar documentos | Un `.pptx` con las diapositivas 1, 2 y 10 sale en ese orden y con su etiqueta |
| 7.2 | Almacén `texts` (migración 4), caché por `fileId`; se borra con el documento, al reemplazar el archivo y con *Borrar todo*; lo huérfano se limpia | Tras borrar todo no queda texto |
| 7.3 | Ctrl K busca dentro (todas las palabras, sin tildes), con el trozo marcado y la diapositiva; aviso de cuántos documentos están leídos y de que los PDF van por nombre | «limites» encuentra «Límites laterales» en la diapositiva 2 |
| 7.4 | Visor: los de Office enseñan su texto con buscador dentro (anterior/siguiente, marcas), y abre en la primera coincidencia al venir del buscador | — |
| 8.1 | Registro de borrados (`meta.deleted`) en cada borrado, quitado al deshacer; va en las copias | — |
| 8.2 | `store.planMerge` / `mergeData`: por id gana el `updatedAt` mayor; lo borrado después del último cambio se borra; asignatura borrada vuelve si el otro le añadió algo después; ajustes compartidos del más reciente; cronómetro y archivos de cada dispositivo; resumen antes de aplicar | Ver abajo |
| 8.3 | Ajustes → *Móvil y ordenador*: *Descargar/Compartir archivo* y *Combinar archivo* (también `.zip`, que trae el contenido de los documentos que faltan) | — |

Decisiones:
- **Sincronizar con un archivo que se combina**, no con Google Drive automático: sin configurar nada, sin código
  de terceros y sin que los datos pasen por ningún servicio. Se paga con hacerlo a mano.
- **Combinar, no reemplazar**: *Importar copia* sigue reemplazando (recuperar o empezar en un dispositivo vacío).
- **Gana el registro entero más reciente**, sin mezclar campos: es predecible y cada registro es pequeño.
- **Sin pdf.js**: los PDF se buscan por nombre. Es la única forma de mantener la app sin dependencias, también con doble clic.
- Comprobado (17-12-2026): con «uno» borrado aquí, «dos» cambiado aquí después que en el otro, «tres» nuevo en el
  otro y «cuatro» borrado en el otro, el resultado es «dos» (la versión de aquí) y «tres», también tras recargar;
  la carrera llega del otro y el tema de colores se queda.

### Asistencia, media objetivo y pomodoro (v1.7.0) · hecha

| # | Tarea | Se comprueba |
|---|---|---|
| 9.1 | Asignatura con `attendance` y `absences`, sin migración (copias con esquema 7); `calc.attendance` y `attendanceAlerts` | 80 % de 10 clases → 2 faltas; con 1 apuntada, «Solo te queda 1 falta» |
| 9.2 | Tarjeta *Asistencia* en el resumen de la asignatura, *No fui* / *Quitar la falta* en la clase del calendario (etiqueta «Falté»), tarjeta en el inicio solo si alguna va justa o pasada | — |
| 9.3 | Media objetivo en el expediente: media necesaria en los créditos que quedan, o imposible, o asegurada | 7 y 9 en 12 ECTS de 24, objetivo 8,5 → 9; 9,5 imposible; 6 asegurada |
| 9.4 | Pomodoro: opción al empezar y en *Ajustes → Cronómetro*, pausa retroactiva al acabar el bloque, aviso con sonido (Web Audio) y vibración, descanso largo cada 4, cuenta atrás en la pestaña | Un bloque de 25 min empezado hace 26 queda en 25:00 exactos y en descanso |

Decisiones:
- **Las faltas cuentan solo si las apuntas.** El % de asistencia sale de las clases del calendario que ya han pasado; sin calendario, solo hay faltas y límite.
- **El pomodoro no sigue solo** tras el descanso: así el tiempo guardado es solo el estudiado.
- **La media objetivo supone que todo lo que queda se aprueba con nota**: lo dice la tarjeta.

### Cerrar el curso, horario y apariencia (v1.8.0) · hecha

| # | Tarea | Se comprueba |
|---|---|---|
| 10.1 | `course.js`: *Cerrar el curso* propone por asignatura (aprobada → expediente y archivada; suspendida → arrastrada; sigue; archivar) según sus notas; confirma con el resumen; deshacer en el aviso. Pasa el curso de Ajustes al siguiente | Aprobada con 7,25 → expediente del 2026-27 y curso 2027-28; *Deshacer* lo deja todo como estaba |
| 10.2 | `store.carrySubject`: guarda el intento; con *empezar de cero*, bloques sin nota (salvo los que se guardan), evaluaciones hechas sin bloque y faltas a cero. Etiqueta «2.ª matrícula», tarjeta *Cursos anteriores* y *Asignaturas que arrastras* en el expediente | Examen 3 y prácticas 8 guardadas → prácticas sigue con 8, examen sin nota, faltas 0 |
| 10.3 | `timetable.js`: lee listas («Lunes 10:00-12:00 …», «L y J», «X», «de 12.00 a 14.00») y la tabla semanal (días arriba, horas a la izquierda; celdas seguidas iguales = una clase); reconoce la asignatura por nombre, código o siglas, y el aula; se revisa y corrige antes de añadir; salta los no lectivos y las clases que ya estaban | 4 líneas de ejemplo → 5 clases con su asignatura; la tabla une 9-10 y 10-11 de Cálculo |
| 10.4 | Modo concentración: capa a pantalla completa con reloj, bloque y barra; *Wake Lock* para que la pantalla no se apague; Esc sale (sin cerrar el modal de encima) | Esc la cierra |
| 10.5 | Apariencia: `data-accent`, `data-text` y `data-density` en `<html>` (`boot-theme.js` los pone antes de pintar desde `localStorage`); barra del móvil con 4 botones elegidos + Ajustes; inicio con orden (CSS `order`) y tarjetas ocultas | Turquesa, letra grande y compacta se aplican y se guardan; vuelven a lo normal al borrar todo |

Decisiones:
- **El aspecto es de cada dispositivo** (como el tema): no entra en `SHARED_SETTINGS`.
- **Los colores principales** se eligieron con contraste ≥ 4,5:1 (texto blanco sobre el color, y el color como texto sobre el fondo), en claro y en oscuro.
- **Arrastrar no borra nada**: lo del curso anterior queda en el intento y en la lista de evaluaciones.

### Formatos y expediente (v1.8.1 a v1.10.0) · hecho

| Versión | Tarea | Dónde |
|---|---|---|
| 1.8.1 | Convocatoria y carácter en etiquetas; tarjeta *Por convocatoria* | `transcript` |
| 1.9.0 | Nota con su estado en las tarjetas, cuenta atrás en evaluaciones, color de la asignatura en el calendario | varias vistas y sus estilos |
| 1.10.0 | Calculadora de la extraordinaria, historial de notas | `grades`, `store` |
| 1.10.0 | Evolución de la media y créditos por carácter | `transcript` |
| 1.10.0 | Semana en horario, modo lectura, tema papel, etiquetas de temas, aviso de copia en el inicio | `calendar`, `notes`, `tokens.css`, `topics`, `dashboard` |

### Cursos, filtro y carrera (v1.11.0 a v1.14.0) · hecho

| Versión | Tarea | Dónde |
|---|---|---|
| 1.11.0 | Nota objetivo, curso de la carrera y filtro por periodo y curso | `grades`, `subjects`, `calc.inScope` |
| 1.12.0 | Curso y periodo en bloque, media y color por curso, filtro común o por pantalla | `subjects`, `transcript`, `calc.setScope` |
| 1.13.0 | Nuevo formato de las filas del expediente, progreso por curso y pendientes de cursos anteriores | `transcript`, `calc.isBehind` |
| 1.13.0 | Plan de matrícula, requisitos, carga y resumen del cuatrimestre, pegar fechas de examen, mapa de la carrera | `career` |
| 1.14.0 | Tabla del expediente ordenable, hasta tres planes con comparación y simulador de la media final | `transcript`, `career` |

Decisiones:
- **El filtro vive en `calc`**, no en cada pantalla: las que usan `scopedSubjects` o `inScope` lo siguen solas. Con
  *uno por pantalla*, Plan de estudio y Rendimiento no se filtran.
- **Las anuales salen en los dos cuatrimestres**, y en los planes sus créditos cuentan la mitad en cada uno.
- **Las cifras del expediente son siempre globales**; el filtro solo afecta a la lista, y la pantalla lo dice.
- **Planes y requisitos van en los ajustes**, no en un almacén propio: son listas cortas y así no hace falta migrar la base.
- **Un plan no crea nada** hasta pulsar *Crear las asignaturas*.
- **Lo pegado se revisa antes de guardarse**: fechas de examen, igual que el horario y el expediente.

### Formato común, diagnóstico y pruebas (v1.15.0) · hecho

| Tarea | Dónde |
|---|---|
| Mismas pastillas, notas, cifras, cabeceras y tablas en todas las pantallas | `core/ui`, `css/comunes.css` |
| Vista de tabla en Asignaturas y Evaluaciones; cada pantalla recuerda la suya | `subjects`, `assessments`, `settings.views` |
| Diagnóstico: registros, tamaño y daños | `store.diagnose`, `settings` |
| Recordatorio de copia antes de importar o combinar | `settings.remindBackup` |
| Estilos divididos por pantalla | `css/` |
| Pruebas de los cálculos y comprobador de versión | `pruebas/`, `Plantillas\Comprobar-version.ps1` |

Decisiones:
- **La copia la hace siempre quien usa la app.** Antes de importar o combinar solo se recuerda; no se guarda ninguna copia automática.
- **El diagnóstico solo lee.** Compara lo guardado en IndexedDB con lo que hay en memoria y comprueba que una copia hecha ahora se puede leer entera.
- **`views.css` se dividió** porque tenía 1.094 líneas y reglas de la misma pantalla repartidas por versiones. No hace la app más rápida: la hace más fácil de cambiar. Se comprobó que cada pantalla quedaba idéntica antes de tocar el formato.
- **`extraNeed` y `finalAverage` pasaron a `calc`**: dentro de una pantalla no se podían probar.
- **Las pruebas no cargan `db.js`**, así que no pueden tocar los datos reales.

### Medias a mano, repetidas y tablas (v1.16.0) · hecho

| Tarea | Dónde |
|---|---|
| Medias de trabajos, asistencia y examen, con su peso y lo que falta para aprobar | `averages`, `calc.block`, `calc.combine` |
| Apuntar un curso anterior y usar las medias que se guardan | `averages.openAttempt`, `course` |
| Columnas de trabajos, asistencia y examen en la tabla de asignaturas | `calc.kindGrades`, `subjects` |
| Elegir columnas, copiar, editar y marcar varias | `tables`, `ui.sortTable` |

Decisiones:
- **Las medias son los bloques de la guía**, no un dato aparte: el bloque gana `fixed` (media a mano, que manda sobre la calculada) y `kept` (guardada de otro curso). Esquema de copias 12, sin migrar la base.
- **El tipo de un bloque sale de su nombre** (`utils.gradeKind`): no hay que elegirlo, y si no se reconoce, no entra en esas columnas.
- **La nota de asistencia nunca se pone sola**: se ofrece el % de clases como nota y se acepta con un botón, porque cada guía la puntúa a su manera.
- **Las evaluaciones sin bloque no se meten solas en uno** si la asignatura se repite: pueden ser del curso anterior.
- **Al editar una tabla, las filas no se mueven** aunque cambie el dato por el que se ordenan, y «Deshacer» no pisa un dato que haya cambiado después en otro sitio.

### Asignaturas que se repiten (v1.17.0) · hecho

| Tarea | Dónde |
|---|---|
| Convocatorias gastadas y las que quedan | `repeat`, `calc.calls`, `course` |
| Copiar bloques, pesos y mínimos de otra asignatura | `averages.schemeButton`, `grades` |
| Aviso de partes por debajo del mínimo | `calc.belowMin`, `grades.minsCard` |
| Qué vale del material del curso pasado | `repeat`, `calc.liveUnits` |

Decisiones:
- **Las convocatorias las escribe quien usa la app** (`attempts[].calls` y `callsNow`): cada universidad cuenta a su manera las no presentadas. Con algún curso sin indicar, lo que queda se da como máximo y no se avisa de «última».
- **La marca del material va en la asignatura** (`reuse: { id: ok | check | old }`), no en cada apunte: así no cambia su fecha de edición.
- **Los temas que ya no valen no se borran**, pero `calc.liveUnits` los deja fuera de progreso, exámenes, plan y repasos. Un indicador nuevo sobre temas tiene que usar `liveUnits`, no `S.units`.

---

## 8. Reglas de los indicadores (no inventar)

| Indicador | Cálculo | Si no hay datos |
|---|---|---|
| Progreso de una asignatura | Temas marcados `studied` o `reviewed` ÷ temas totales | «Sin temas»: invita a añadir el temario |
| Cobertura de un examen | Igual, pero solo con los temas del examen (todos si no se indicaron) | — |
| Próximos exámenes | Evaluaciones `exam`/`partial` pendientes con fecha en los próximos 30 días | «Ninguno en 30 días» |
| Entregas pendientes | Resto de tipos, pendientes, con fecha hoy o futura; las vencidas se cuentan aparte | 0 |
| Qué estudiar ahora | Temas no estudiados que entran en el examen pendiente más cercano, en orden del temario. Se muestra el motivo («Parcial en 5 días») | Temas pendientes en orden, con «sin examen próximo» |
| Media de notas (sin sistema de evaluación) | Notas registradas normalizadas a 10; ponderada por `weight` si todas lo tienen, indicando qué % del peso está calificado | La tarjeta no aparece |
| Nota actual (con sistema de evaluación) | Σ peso × nota de lo calificado ÷ peso calificado, y los puntos asegurados (Σ peso × nota ÷ 100). Dice qué % del peso está calificado | «Sin notas todavía» |
| Nota final | Solo con todo calificado y los pesos sumando 100 %; aprobado si ≥ 5 y se cumplen los mínimos | Calculadora con notas supuestas |
| Media del expediente | Σ (créditos × nota) ÷ Σ créditos de las aprobadas con nota; reconocidas sin nota fuera; matrícula de honor con su nota | «—» si no hay ninguna con nota y créditos |
| Progreso de los estudios | créditos del expediente ÷ créditos del grado que ponga el usuario | La tarjeta no aparece |
| Qué necesito en un bloque | (objetivo × 100 − lo calificado − lo supuesto) ÷ peso pendiente del bloque, y nunca menos que su mínimo. Solo si es el único bloque sin nota supuesta | «Rellena todas menos una» |
| Horas de estudio | Suma de los minutos de las sesiones registradas (cronómetro o a mano), por día de inicio. Semana de lunes a domingo | La tarjeta del inicio no aparece hasta la primera sesión |
| Tiempo de un tema (plan) | Media de minutos registrados en los temas estudiados de la asignatura (con 2 o más), o la estimación del usuario, que se nombra como tal; menos lo ya registrado en el tema | Pide la estimación |
| Plan de estudio | Reparto de esos tiempos en los minutos libres de cada día hasta el día antes de cada examen, el más cercano primero | Pide las horas; «No da tiempo» con lo que falta |
| Repaso espaciado | 1, 3, 7, 14, 30, 60 días (luego 60) desde el último estudio o repaso, según el historial. No mide memoria | Sin temas estudiados, explica cómo funciona |
| Objetivo semanal | Minutos registrados de lunes a domingo ÷ objetivo del usuario | Sin objetivo, no aparece |
| Confianza de un tema | La pone el usuario (1–5); nunca se calcula | «Sin autoevaluar» |
| Puntos débiles | Confianza ≤ 2, errores sin resolver, o repaso pendiente con examen en ≤ 14 días; cada motivo escrito, sin puntuación | Explica qué marcar para que aparezcan |
| Evolución de notas | Notas con fecha a base 10 en orden de fecha (las sin fecha se cuentan aparte) | No aparece con menos de 2 |
| Media por curso | Media del expediente (créditos × nota) de cada curso con nota | No aparece con menos de 2 cursos |
| Tiempo por tema | Suma de las sesiones con ese tema | «Sin sesiones de este tema» |
| Comparación con la semana anterior | Solo la cifra de la semana anterior, sin juicios («mejor», «peor») | Se omite si la semana anterior no tiene sesiones |
| Faltas que te quedan | Límite (número de la guía, o ⌊clases × (100 − % mínimo) ÷ 100⌋, con las clases puestas a mano o las del calendario) − faltas apuntadas (las justificadas, si cuentan) | «Sin límite de faltas puesto»; con %, pide cuántas clases hay |
| % de asistencia | (clases del calendario ya pasadas − faltas en esos días) ÷ clases pasadas | No aparece sin clases pasadas en el calendario |
| Media objetivo | (objetivo × (créditos con nota + los que quedan) − Σ créditos × nota) ÷ créditos que quedan. «Imposible» si pasa de 10, «asegurada» si no llega a 5 | Pide los créditos de la carrera |
| Nota necesaria para tu objetivo | Igual que «qué necesito en un bloque», con la nota objetivo de la asignatura | Sin objetivo, solo 5, 7 y 9 |
| Nota para la extraordinaria | (objetivo × 100 − Σ peso × nota de los bloques guardados) ÷ peso de los que se repiten, y nunca menos que sus mínimos. No es posible si pasa de 10 o si un bloque guardado no llega a su mínimo | — |
| Progreso de un curso de la carrera | Créditos del expediente con ese curso ÷ créditos por curso (60 si no se ponen) | No aparece si ninguna asignatura del expediente tiene curso |
| Notas de corte y requisitos | Media ponderada y créditos aprobados frente a los mínimos que ponga el usuario | «Sin datos» o «Sin mínimos» |
| Horas de clase por semana | Minutos de las clases con inicio y fin ÷ semanas del calendario en las que hay alguna | «—» |
| Resumen de un cuatrimestre | Aprobadas, créditos y media del expediente con ese año y cuatrimestre (las anuales, en el 2.º). Horas y exámenes por fechas aproximadas: 1.º de septiembre a enero, 2.º de febrero a julio | «—» en la media |
| Media final simulada | (Σ créditos × nota + media supuesta × créditos que quedan) ÷ (créditos con nota + créditos que quedan). Supone que todo lo que queda tendrá nota | Pide los créditos de la carrera |
| Bloques del pomodoro | Tiempo contado ÷ duración del bloque elegida al empezar | — |
| Propuesta al cerrar el curso | Nota final de la app (todo calificado y pesos al 100 %): aprobada si ≥ 5 y cumple los mínimos; si no, suspendida; sin nota final, «sigue». Siempre se puede cambiar antes de aplicar | «Sin notas en la app» |
