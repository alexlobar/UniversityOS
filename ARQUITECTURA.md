# University OS — Análisis, arquitectura y plan por fases

Documento de diseño del proyecto. Se actualiza al cerrar cada fase.
Versión de la app documentada: **1.0.0 (Fase 1)** · 13-12-2026.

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
- **No es multiusuario** (todavía). La arquitectura no lo impide, pero hoy no
  hay servidor ni cuentas.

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
| PC y móvil no se sincronizan | Copia de seguridad exportable/importable (Fase 1). Sincronización real: fase futura. |
| La copia JSON no lleva los archivos (pueden ser gigas) | Los documentos importados sin archivo se marcan «no está en este dispositivo» con opción de volver a subirlo. Copia completa en ZIP: Fase 2. |
| PowerPoint/Word no se pueden previsualizar sin librerías | Se dice claramente y se ofrece descargar/abrir con la app del sistema. PDF, imágenes, texto, audio y vídeo sí se ven dentro. |

---

## 2. Arquitectura técnica

**Local-first:** la app es un conjunto de archivos estáticos; GitHub Pages solo
los entrega. Todo el estado vive en IndexedDB del navegador.

```
                 ┌──────────────────────────── navegador ────────────────────────────┐
 index.html ───▶ │  views/*  (dashboard, subjects, topics, documents, notes,          │
                 │            assessments, settings)  — pantallas + acciones          │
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
| `core/ui` | Toasts, modales apilables, menús, constructor de formularios, componentes | Nunca escribe datos |
| `core/router` | Rutas por hash, repintado agrupado, conserva el foco | — |
| `views/*` | Una carpeta funcional por área: pinta su pantalla y orquesta sus acciones | No llaman a IndexedDB directamente |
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

### Seguridad y privacidad

- Ningún dato sale del dispositivo: sin servidor, sin analítica, sin fuentes ni
  CDNs externos.
- `Content-Security-Policy` estricta en `index.html`: solo scripts propios,
  `blob:` para ver documentos, nada de `eval` ni recursos remotos.
- El DOM se crea con `el()` y `textContent`; nunca `innerHTML` con datos.
- Los documentos se abren como `blob:` locales y se revocan al cerrar.
- Fase futura: contraseña opcional con cifrado (PBKDF2 + AES-GCM), como en Vida digital.

### Cómo crece

- **Nueva pantalla:** un archivo en `views/`, registrado en `UOS.views` y una ruta en `router`.
- **Nueva colección** (sesiones de estudio, eventos de calendario…): una
  migración `vN` en `core/db`, su saneado en `core/store` y sus indicadores en `core/calc`.
- **IA (fase futura):** un módulo `core/ai` aislado, opcional, con la clave del
  propio usuario y aviso explícito de qué texto se envía. El resto de la app no depende de él.

---

## 3. Esquema de datos (IndexedDB `universityOS`, versión 2)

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
| `archived` | boolean | archivadas: fuera del inicio y la barra lateral |
| `order`, `createdAt`, `updatedAt` | number | |

### `units` — temas y unidades (índice `subjectId`)

| Campo | Tipo | Notas |
|---|---|---|
| `id`, `subjectId` | string | |
| `title` | string | |
| `order` | number | orden en el temario |
| `status` | `pending` \| `studying` \| `studied` \| `reviewed` | **lo declara el usuario** |
| `statusAt` | number \| null | cuándo cambió por última vez |
| `history` | `[{ s, at }]` (máx. 30) | historial de estados: base para el repaso espaciado (Fase 3) |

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

### `meta`

`{ key: 'settings', value: { name, academicYear, theme, backupEveryDays, lastBackupAt, pinnedFolds } }`
y, desde la versión 2, `{ key: 'timer', value: { subjectId, unitId, startedAt, pausedAt, pausedMs } | null }`:
el cronómetro guarda **marcas de tiempo**, no un contador, así que sigue siendo exacto
aunque se recargue, se cierre la app o el móvil suspenda la pestaña. No va en las copias.

### Relaciones e integridad

```
subject 1──n units
subject 1──n documents n──1 files
subject 1──n notes
subject 1──n assessments n──n units (unitIds)
subject 1──n sessions, events (opcional)
units   1──n documents / notes / sessions (opcional)
```

- Borrar una **asignatura** borra en una sola transacción sus temas, documentos
  (y archivos), apuntes, evaluaciones, sesiones y eventos. Pide confirmación con el recuento.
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
│   ├── tokens.css        Variables de diseño: colores (claro/oscuro), tipografía, radios
│   ├── base.css          Reset, tipografía y layout del shell
│   ├── components.css    Botones, tarjetas, formularios, modales, menús, toasts
│   └── views.css         Estilos propios de cada pantalla
├── js/
│   ├── boot-theme.js     Aplica el tema antes de pintar (evita el destello)
│   ├── core/             utils, icons, db, store, calc, ui, router
│   ├── views/            dashboard, subjects, topics, documents, notes, assessments, settings
│   └── app.js            Arranque
├── ARQUITECTURA.md       Este documento
└── README.md             Uso, publicación y decisiones
```

Orden de carga: `utils → icons → db → store → calc → ui → router → views/* → app`.

---

## 5. Dependencias

**Ninguna en tiempo de ejecución.** Gráficos (barras y anillos) en SVG/CSS
propios, iconos propios, tipografía del sistema.

Solo para probar en local: el Node portátil de `~/dev/tools` sirviendo la carpeta.

Posibles en fases futuras (vendorizadas, sin build): `pdf.js` para extraer
texto de PDFs si se añade búsqueda dentro de documentos o IA.

---

## 6. Diseño visual y navegación

**Principios:** sobrio y denso como Linear, cálido como Notion, datos claros
como Stripe. Una acción principal por pantalla. Nada de botones decorativos.

| Elemento | Decisión |
|---|---|
| Tema | Claro, oscuro o automático (del sistema). Variables en `tokens.css`. |
| Tipografía | Pila del sistema (Inter/Segoe UI/SF), 14 px en escritorio, 15 px en móvil, números tabulares |
| Color | Neutros + un acento índigo. Cada asignatura tiene su color (punto, franja y tinte suave) |
| Superficies | Tarjetas con borde de 1 px, radio 12 px, sombra mínima; el fondo no compite |
| Movimiento | Entradas de 150–200 ms; se desactiva con `prefers-reduced-motion` |
| Estados de tema | Iconos tipo Linear: círculo vacío → medio → check → check con anillo |

### Navegación

- **Escritorio:** sidebar fija con Inicio, Asignaturas, Evaluaciones, la lista
  de asignaturas activas (con su color) y Ajustes abajo.
- **Móvil (< 860 px):** barra inferior con 4 destinos; la cabecera de cada pantalla hace de barra superior.
- **Rutas:** `#/` inicio · `#/asignaturas` · `#/asignaturas/:id/:pestaña`
  (`resumen`, `temas`, `documentos`, `apuntes`, `evaluaciones`) · `#/evaluaciones` · `#/ajustes`.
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

### Fase 4 — Expediente (v1.3.0) ← **siguiente**

- Cursos académicos y asignaturas superadas de años anteriores: nota, convocatoria, créditos y tipo.
- Media del expediente ponderada por créditos (la oficial), créditos aprobados y progreso del grado.
- Cerrar una asignatura actual la pasa al expediente con su nota final (de la Fase 3).
- Alta rápida pegando la tabla del expediente de la universidad.

### Fase 5 — Planificación

- Planificador semanal: reparte los temas pendientes entre hoy y cada examen
  según las horas disponibles que indique el usuario.
- Repaso espaciado a partir del historial de estados de cada tema.
- Objetivos semanales de horas por asignatura.

### Fase 6 — Rendimiento y debilidades

- Autoevaluación por tema (confianza 1–5, la pone el usuario) y registro de errores en ejercicios.
- Detección de debilidades **solo con esos datos**: temas con baja confianza,
  muchos errores o sin repasar cerca de un examen. Siempre se muestra el porqué.
- Evolución de notas por asignatura.

### Fase 7 — Asistente sobre los materiales (opcional)

- Extracción de texto de PDFs (pdf.js) y búsqueda dentro de documentos.
- Asistente con IA sobre los materiales de una asignatura: preguntas de práctica,
  resúmenes, explicación de un tema. Opt-in, con clave propia y aviso de privacidad.

### Fase 8 — Seguridad y varios dispositivos

- Contraseña opcional con cifrado de los datos.
- Sincronización entre dispositivos (carpeta de Drive o backend propio).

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
| Qué necesito en un bloque | (objetivo × 100 − lo calificado − lo supuesto) ÷ peso pendiente del bloque, y nunca menos que su mínimo. Solo si es el único bloque sin nota supuesta | «Rellena todas menos una» |
| Horas de estudio | Suma de los minutos de las sesiones registradas (cronómetro o a mano), por día de inicio. Semana de lunes a domingo | La tarjeta del inicio no aparece hasta la primera sesión |
| Tiempo por tema | Suma de las sesiones con ese tema | «Sin sesiones de este tema» |
| Comparación con la semana anterior | Solo la cifra de la semana anterior, sin juicios («mejor», «peor») | Se omite si la semana anterior no tiene sesiones |
