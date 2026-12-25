# University OS

Sistema operativo académico personal: tus asignaturas con sus temas, documentos (PDF, PowerPoint…), apuntes y evaluaciones, el tiempo que estudias, un calendario y un inicio que te dice qué viene, qué estudiar ahora y cómo vas. HTML, CSS y JavaScript vanilla: sin dependencias, sin build, offline, con los datos en **IndexedDB** de este navegador.

***Versión documentada: 1.18.0** (25-12-2026) · base de datos versión **4** · copias con esquema **13**.

Dentro de la app, *Ajustes → Privacidad y versión → Registro de cambios* (`#/novedades`) enseña esta misma lista, y al actualizarse avisa una vez de lo nuevo. Cada versión nueva añade su entrada arriba en `js/views/changelog.js`.

| Versión | Cambios |
|---|---|
| 1.0.0 | Fase 1: asignaturas, temas con estado, documentos con visor, apuntes, exámenes y entregas, inicio con indicadores reales, copias de seguridad, tema claro/oscuro, PWA |
| 1.1.0 | Fase 2: cronómetro de estudio y sesiones a mano, horas por semana en el inicio, calendario (mes y semana) con clases, tutorías y días no lectivos, exportar a `.ics`, búsqueda global (Ctrl K) y copia completa en `.zip` con los documentos |
| 1.1.1 | Si falta algún archivo de la app o llegó vacío, lo dice en vez de quedarse en blanco; el modo sin conexión no se instala con archivos vacíos |
| 1.2.0 | Fase 3: sistema de evaluación de cada asignatura (bloques con peso y nota mínima, se puede pegar de la guía docente), pestaña **Notas** con la nota que llevas y la calculadora de lo que necesitas en el examen, y trabajos individuales o en grupo con sus integrantes |
| 1.3.0 | Fase 4: **expediente** con las asignaturas aprobadas de todos los cursos, media ponderada por créditos, créditos aprobados y progreso de los estudios; se pega la tabla del expediente de la universidad y una asignatura actual se pasa al expediente con su nota final |
| 1.4.0 | Fase 5: **plan de estudio** que reparte los temas pendientes hasta cada examen con las horas libres de cada día y avisa si no da tiempo, **repaso espaciado** (1, 3, 7, 14, 30 y 60 días), **objetivo semanal de horas** por asignatura, tarjeta *Para hoy* en el inicio y **registro de cambios** dentro de la app |
| 1.5.0 | Fase 6: **confianza de 1 a 5** y **errores** apuntados en cada tema, pantalla **Rendimiento** con los puntos débiles y su porqué (confianza baja, errores sin resolver, repasos pendientes cerca de un examen), **evolución de las notas** por asignatura y de la media del expediente por curso |
| 1.6.0 | Fase 7 y 8 (sin IA ni contraseña, descartadas): **buscar dentro** de Word, PowerPoint, Excel, OpenDocument y archivos de texto (Ctrl K, con el trozo y la diapositiva), **leer su texto** en la app con buscador dentro, y **combinar** los datos de dos dispositivos con un archivo (Ajustes → *Móvil y ordenador*), sin reemplazar nada y respetando lo borrado |
| 1.7.0 | **Asistencia a clase** (límite de faltas de la guía docente, faltas apuntadas desde la asignatura o la clase del calendario, aviso en el inicio), **media objetivo** en el expediente (qué media necesitas en lo que te queda) y **pomodoro** en el cronómetro (bloques con aviso y descanso que no cuenta) |
| 1.8.0 | **Cerrar el curso** (aprobadas al expediente, **suspendidas arrastradas** al curso siguiente con su intento guardado, deshacer), **pegar el horario** de clases como clases semanales, **modo concentración** del cronómetro y **apariencia**: color principal, tamaño de letra, densidad, barra del móvil e inicio a tu gusto |
| 1.8.1 | Expediente: etiquetas de **ordinaria / extraordinaria**, carácter y MH; tarjeta *Por convocatoria* |
| 1.9.0 | Nuevo formato: nota y estado en las tarjetas de asignaturas, cuenta atrás en evaluaciones, colores de asignatura en el calendario, inicio más marcado, filtro y media por convocatoria en el expediente |
| 1.10.0 | Simulador de la **extraordinaria**, **evolución de la media**, **créditos por carácter** del plan, **semana en horario**, **modo lectura** de apuntes, **tema papel**, **etiquetas** en los temas, **aviso de copia** en el inicio e **historial de notas** |
| 1.11.0 | **Nota objetivo** por asignatura, **curso de la carrera** en asignaturas y expediente, y **filtro por periodo y curso** en el inicio, Asignaturas, Evaluaciones, Calendario y Expediente |
| 1.12.0 | **Curso y periodo de varias asignaturas a la vez**, **media por curso de la carrera**, **color por curso** y **filtro común o por pantalla** |
| 1.13.0 | Nuevo formato del expediente (pastillas de créditos, curso y cuatrimestre; nota por calificación), progreso por curso, pendientes de cursos anteriores, **plan de matrícula**, carga por cuatrimestre, **pegar fechas de examen**, notas de corte, **mapa de la carrera** y resumen del cuatrimestre (js/views/career.js, esquema 11) |
| 1.14.0 | Vista de tabla en el expediente, hasta tres planes de matrícula con comparación y simulador de la media final |
| 1.15.0 | **Un mismo formato en toda la app** (pastillas, cabeceras con menú «Más», cifras con barra o comparación, letra y espacios unificados), **tabla en Asignaturas y Evaluaciones**, **diagnóstico** de los datos, **recordatorio de copia** antes de importar o combinar, estilos por pantalla y pruebas de los cálculos |
| 1.16.0 | **Medias de trabajos, asistencia y examen** puestas a mano, **cursos anteriores** de las asignaturas que se repiten, y en las tablas: elegir columnas, copiar para Excel, editar y marcar varias evaluaciones (esquema 12) |
| 1.17.0 | **Convocatorias** gastadas y las que quedan, copiar el reparto de otra asignatura, aviso de **mínimos** en el inicio, **material del curso pasado** y filtro del móvil en una fila (esquema 13) |
| 1.17.1 | Corregidos el **arranque lento** con la app instalada y la pérdida de cambios con **varias pestañas** abiertas |
| 1.18.0 | **Aviso de espacio** al 70 % y al 90 %, y desglose de lo que ocupa cada app en `localStorage` y en IndexedDB (`js/core/almacen.js`, común a todas las apps) |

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
css/comunes.css        Piezas de varias pantallas: cifras, pastillas, tablas, filtro, buscador
css/inicio.css · asignaturas.css · estudio.css · calendario.css · expediente.css · ajustes.css
                       Lo propio de cada pantalla (calendario.css lleva también las evaluaciones)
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
js/views/*.js          Una vista por archivo: tables (herramientas de las tablas), averages
                       (medias a mano y cursos anteriores), repeat (convocatorias y material
                       del curso pasado), subjects, topics, documents, notes,
                       assessments, grades (pestaña Notas y calculadora),
                       transcript (expediente), plan (plan de estudio y repasos),
                       performance (rendimiento y gráfico de evolución),
                       changelog (registro de cambios),
                       study (cronómetro y sesiones), calendar,
                       search, dashboard, settings
js/app.js              Arranque, barra lateral, instalación y avisos
pruebas/               Pruebas de los cálculos: abre pruebas/index.html con doble clic
```

Orden de carga = orden de dependencia: `utils → icons → db → store → calc → zip → ics → ui → router → vistas → app`. Son scripts clásicos (no módulos ES) para que funcione con doble clic sobre `index.html`; cada archivo cuelga lo suyo de `window.UOS`.

## Pantallas

**Inicio.** Cuatro cifras (asignaturas y créditos, exámenes en 30 días, entregas pendientes, temas estudiados), el **próximo examen** con cuenta atrás y cuántos de sus temas llevas estudiados, **para hoy** (lo que toca según el plan y los repasos del día; solo si hay algo), el **objetivo de esta semana** de cada asignatura que lo tenga, **próximas fechas** (45 días, más lo que tiene fecha pasada sin marcar), **estudio esta semana** (solo cuando ya hay alguna sesión: total, la semana anterior, minutos por día y reparto por asignatura), **qué estudiar ahora** (los temas sin estudiar del examen más cercano, en el orden del temario, y cada uno con su motivo), el **progreso** por asignatura y las **calificaciones**. Arriba, *Nuevo* (evaluación, evento, sesión o asignatura) y *Estudiar*. Sin datos, una guía de tres pasos.

**Estudiar.** *Empezar a estudiar* (barra lateral, inicio, cada asignatura o la ficha de un tema) pone en marcha un **cronómetro** que sigue aunque cierres la app: en el ordenador vive en la barra lateral y en el móvil en una barra encima de las pestañas, y la pestaña del navegador enseña el tiempo. Se puede pausar y cambiar de tema. Al terminar se confirma la duración (editable), el tema y, si quieres, cómo queda; *Seguir estudiando* o *Descartar* también están. Lo estudiado sin cronómetro se registra a mano. Cada asignatura enseña su **tiempo de estudio** y cada tema sus sesiones.

**Calendario.** Vista de **mes** (con el día elegido al lado, o debajo en el móvil) y de **semana** (horas de estudio de esa semana y agenda día a día). Junta evaluaciones, sesiones y **eventos** propios: clases, tutorías, días no lectivos y otros, con hora de inicio y fin opcionales y **repetición semanal** (borrar «solo este día» o «este y los siguientes»). *Exportar* crea un `.ics` para Google Calendar, Outlook o el móvil.

**Buscar** (Ctrl K, «/» o el botón de la barra lateral): asignaturas, temas, documentos, apuntes (también dentro del texto), evaluaciones y eventos, sin distinguir mayúsculas ni tildes. Flechas e Intro para abrir. Busca también **dentro de los documentos** de Word (`.docx`), PowerPoint (`.pptx`), Excel (`.xlsx`, el texto de las celdas), OpenDocument (`.odt`, `.odp`, `.ods`) y de texto: sale el trozo donde aparece y, en las presentaciones, la diapositiva. Al abrirlo, el visor enseña el texto del documento (sin formato ni imágenes) con las palabras marcadas y un buscador dentro. El texto se saca en el dispositivo, en segundo plano, y se rehace si cambias el archivo. **Los PDF solo se buscan por el nombre**: leerlos por dentro necesitaría añadir pdf.js (unos 1,7 MB), y se decidió no hacerlo.

**Móvil y ordenador** (Ajustes): para tener lo mismo en los dos. *Descargar archivo* (o *Compartir archivo* en el móvil) en uno y *Combinar archivo* en el otro; si cambiaste cosas en los dos, también al revés. Al combinar no se reemplaza nada: de cada cosa (asignatura, tema, apunte, sesión…) se queda la versión cambiada más tarde, lo borrado en un dispositivo se borra en el otro (salvo que allí se cambiara después), y antes de aplicar se enseña qué cambiará. Los ajustes del perfil, la carrera y el plan se toman del más reciente; el tema de colores y el cronómetro son de cada dispositivo. Viaja la lista de documentos, no su contenido (salvo si se combina una copia completa `.zip`).

**Asignaturas.** Tarjetas con color, créditos, profesor, progreso y la próxima evaluación; activas o archivadas. Cada asignatura tiene seis pestañas:

- **Resumen**: progreso del temario, evaluaciones pendientes (también las que aún no tienen fecha), profesorado, materiales y notas.
- **Temas**: escribe uno y pulsa Intro, o **pega el índice entero** (una línea por tema; quita «1.», «-» y líneas vacías). Cada tema tiene cuatro estados (*Sin empezar*, *En curso*, *Estudiado*, *Repasado*), se reordena y abre una **ficha** con su próximo repaso, **¿cómo lo llevas?** (tu confianza de 1 a 5, con la anterior si la cambias), sus **errores** (qué fallaste, cómo se hace bien y dónde; se marcan como resueltos), documentos, apuntes y las evaluaciones en las que entra. En la lista, cada tema enseña su confianza y sus errores sin resolver.
- **Documentos**: sube con el botón o **arrastrando** archivos. La categoría se adivina por el nombre (*Teoría*, *Ejercicios*, *Exámenes anteriores*…) y se puede cambiar, igual que el tema al que pertenece. El **visor** abre PDF, imágenes, vídeo, audio y texto; lo demás (PowerPoint, Word…) se descarga.
- **Apuntes**: editor con guardado automático, vinculables a un tema, fijables arriba y descargables como `.txt`.
- **Evaluaciones**: exámenes, parciales, trabajos, prácticas y presentaciones, con fecha, hora, peso, lugar, temas que entran, nota y su **bloque de la guía**. Los trabajos, prácticas y presentaciones pueden ser **individuales o en grupo**, con sus integrantes.
- **Notas**: el **reparto de la nota** según la guía docente (bloques con nombre, peso y nota mínima; se escriben o se **pegan de la guía**, una línea por bloque con su %, y las reglas que la app no calcula se apuntan como texto). Enseña la **nota que llevas** en lo calificado, los puntos asegurados y, con todo calificado, la nota final. La **calculadora** deja suponer notas para lo pendiente (no se guardan): con un solo bloque en blanco dice qué nota necesitas en él para el 5, el 7 y el 9, sin bajar nunca de su mínimo. Un bloque sin evaluaciones en la app (participación…) admite su nota directa.

**Plan de estudio** (barra lateral; en el móvil, desde *Qué estudiar ahora* o *Para hoy* en el inicio). En *Mis horas* pones cuánto puedes estudiar cada día de la semana y, si hace falta, cuánto te lleva un tema. El plan reparte los temas sin estudiar de los exámenes de los próximos 60 días entre hoy y el día antes de cada examen, primero el más cercano y en el orden del temario, y enseña los próximos 14 días con algo que hacer, cada tema con su tiempo y un botón para estudiarlo ya. Si no da tiempo antes de un examen, lo dice con los minutos y temas que faltan. Al lado, los **repasos** que tocan hoy (botón *Repasado*) y los **objetivos de la semana**. No se guarda: se recalcula cada vez, así que lo no hecho pasa a los días siguientes.

**Rendimiento** (barra lateral; en el móvil, desde *Progreso por asignatura* o *Puntos débiles* en el inicio). Los **puntos débiles**: temas en los que te pusiste un 1 o un 2, con errores sin resolver, o a los que les toca repaso y entran en un examen en los próximos 14 días. Cada uno dice por cuál de esos motivos sale, primero los que entran antes en un examen. Al lado, cuántos temas has autoevaluado en cada asignatura y cómo (barra de 1 a 5) y la **media del expediente por curso**. Debajo, la **evolución de tus notas** de cada asignatura (sobre 10, en orden de fecha, con la línea del 5). *Apuntar un error* pide asignatura y tema.

**Evaluaciones.** Todas juntas por meses, con *Fecha pasada sin marcar* arriba, *Sin fecha* y *Hechas* al final.

**Expediente** (barra lateral; en el móvil, botón *Expediente* en Asignaturas). Las asignaturas aprobadas de todos los cursos, agrupadas por curso con sus créditos y su media: nota (y la calificación en palabras o *Matrícula de honor*), créditos, carácter, periodo, convocatoria y código. Arriba, la **media del expediente** ponderada por créditos, los **créditos aprobados**, cuántas asignaturas y, si estás cursando alguna, los créditos en curso. En *Tus estudios* se apuntan el nombre y los créditos del grado: entonces sale el **progreso** y lo que queda, además de los créditos por carácter. Tres formas de llenarlo:
- *Añadir asignatura*, una a una (con nota de 5 a 10 o *reconocida sin nota*).
- *Pegar del expediente*: se copia la tabla de la web de la universidad (o el texto de un PDF) y la app adivina qué es cada columna; arriba de la vista previa se corrige. Solo entran las aprobadas y las reconocidas: las suspensas, las no presentadas y las que ya estaban se saltan, y se dice cuántas y por qué.
- Desde una asignatura actual, *Más acciones → Pasar al expediente*: propone la nota final de su pestaña Notas (si está todo calificado), se confirma la del acta y, si quieres, la asignatura se archiva sin borrar nada.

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
| Media del expediente | Σ (créditos × nota) ÷ Σ créditos de las aprobadas con nota (la fórmula del RD 1125/2003). Las reconocidas sin nota suman créditos pero no entran; la matrícula de honor cuenta con su nota. Para trámites manda la del certificado |
| Créditos aprobados y progreso | suma de créditos del expediente; el progreso solo si has puesto los créditos del grado. «En curso» son los créditos de las asignaturas activas que aún no están en el expediente, sin suponer que se aprueban |
| Qué estudiar ahora | orden del temario dentro del examen más cercano; nunca «puntos débiles» que no se han medido |
| Horas de estudio | suma de las sesiones registradas (cronómetro o a mano), cada una entera en el día en que empezó. Sin ninguna sesión, la tarjeta no aparece |
| Tiempo por tema | suma de las sesiones de ese tema; las sesiones «sin tema concreto» solo cuentan para la asignatura |
| Semana anterior | solo el número, sin flechas ni juicios, y solo si ya registrabas antes de esta semana |
| Tiempo de un tema (plan) | media de lo registrado en los temas ya estudiados de esa asignatura, si hay al menos 2 con sesiones; si no, la estimación que pones tú, y el plan dice cuál usa. Se resta lo ya registrado en ese tema |
| Plan de estudio | reparto de esos tiempos en tus horas libres, examen más cercano primero. Hoy cuenta solo lo que te queda (horas del día − lo ya registrado hoy). Si no cabe, «No da tiempo» con lo que falta |
| Repaso espaciado | 1, 3, 7, 14, 30 y 60 días (luego cada 60) desde que estudiaste o repasaste el tema, según su historial. Son intervalos fijos: no miden lo que recuerdas |
| Objetivo semanal | minutos registrados de lunes a domingo en la asignatura frente al objetivo que pones |
| Confianza de un tema | la pones tú (1–5). La app no la calcula ni la deduce del tiempo, del estado ni de las notas |
| Puntos débiles | temas con confianza 1–2, con errores sin resolver, o con repaso pendiente y examen en ≤ 14 días; cada uno con su motivo escrito. Sin puntuaciones ni porcentajes de dominio |
| Evolución de las notas | las notas con fecha de la asignatura pasadas a base 10, en orden; las que no tienen fecha se cuentan aparte. Hacen falta 2 |
| Media por curso | la del expediente (créditos × nota) de cada curso con nota. Hacen falta 2 cursos |

El gráfico semanal usa un solo color (el de acento) para los minutos por día: los colores de asignatura los elige cada uno y no siempre se distinguen entre sí, así que el reparto por asignatura va con nombres (lista y detalle al pasar el ratón), y el gráfico tiene vista en tabla.

Lo demás del encargo llega en las fases siguientes (ver `ARQUITECTURA.md` §7); hasta entonces no se enseña nada que no se pueda medir.

## Datos

Todo vive en IndexedDB (`universityOS`), en este navegador. Solo el tema va además en `localStorage` (`universityOS.theme`) para pintarlo antes de arrancar.

| Almacén | Qué guarda |
|---|---|
| `subjects` | asignaturas (nombre, código, periodo, créditos, color, profesorado, archivada, objetivo semanal `weeklyGoal` en minutos, reparto de la nota `evaluation` y sus reglas `evaluationNotes`) |
| `units` | temas (asignatura, orden, título, estado e historial de estados, confianza `confidence` con su historial `confidenceLog`, y errores `mistakes`: texto, cómo se hace, dónde, resuelto) |
| `documents` | metadatos de cada archivo (nombre, tipo, tamaño, categoría, tema, `fileId`) |
| `files` | el contenido de los archivos (Blob), separado para no cargarlo al arrancar |
| `texts` | el texto sacado de cada documento (por `fileId`, con dónde empieza cada diapositiva) para buscar dentro. Es una caché: no va en las copias y se rehace desde el archivo |
| `notes` | apuntes |
| `assessments` | exámenes y trabajos (tipo, fecha, peso, temas, estado, nota, bloque `componentId`, en grupo `group` e integrantes `members`) |
| `sessions` | sesiones de estudio (asignatura, tema opcional, día, hora, minutos, cronómetro o a mano, nota) |
| `events` | eventos del calendario (tipo, asignatura opcional, título, día, horas, lugar, notas, serie semanal) |
| `records` | expediente: asignaturas aprobadas (nombre, código, créditos, nota o reconocida, matrícula de honor, curso, periodo, carácter, convocatoria, notas y `subjectId` si vino de una asignatura de la app) |
| `meta` | ajustes (también los estudios: nombre y créditos totales; las horas libres de cada día `studyDays` y los minutos por tema `topicMinutes` del plan; la última versión vista `seenVersion`; cuándo cambió lo que se comparte entre dispositivos `updatedAt` y la última combinación `lastSyncAt`; la media objetivo `targetAverage` y las duraciones del pomodoro `pomodoro`; el aspecto de este dispositivo: `look` con color, letra y densidad, `tabbar` con los botones de la barra del móvil y `dash` con el orden y las tarjetas ocultas del inicio), el cronómetro en marcha (marcas de tiempo, y los bloques del pomodoro si va por bloques; no va en las copias) y el **registro de borrados** `deleted` (colección, id y cuándo, de los últimos 400 días): va en las copias para que, al combinar, lo borrado no vuelva |

Ejemplo de copia (`university-os-AAAA-MM-DD.json`):

```json
{
  "kind": "university-os-backup",
  "schema": 10,
  "app": "1.14.0",
  "exportedAt": "2026-12-17T10:00:00.000Z",
  "data": {
    "subjects": [{ "id": "…", "name": "Cálculo II", "credits": 6, "color": "indigo",
      "evaluation": [{ "id": "…", "name": "Examen final", "weight": 60, "minGrade": 4, "grade": null }] }],
    "units": [{ "id": "…", "subjectId": "…", "order": 0, "title": "Integrales impropias", "status": "studied" }],
    "documents": [{ "id": "…", "subjectId": "…", "name": "Tema 1.pdf", "category": "teoria", "fileId": "…" }],
    "sessions": [{ "id": "…", "subjectId": "…", "unitId": "…", "date": "2026-12-13", "time": "09:30", "minutes": 50, "source": "manual" }],
    "events": [{ "id": "…", "subjectId": "…", "kind": "class", "date": "2026-12-15", "time": "10:00", "endTime": "12:00", "seriesId": "…" }],
    "records": [{ "id": "…", "name": "Cálculo I", "credits": 6, "grade": 7.5, "year": "2023-24", "type": "basic", "call": "ord" }],
    "notes": [], "assessments": [], "settings": { "theme": "auto", "backupEveryDays": 14, "degreeCredits": 240 }
  },
  "deleted": [{ "col": "notes", "id": "…", "at": 1797500000000 }]
}
```

Las copias anteriores se siguen importando: las de la 1.0.0 (esquema 1) llegan sin sesiones ni eventos, las de la 1.1 (esquema 2) sin reparto de la nota, las de la 1.2 (esquema 3) sin expediente, las de la 1.3 (esquema 4) sin horas del plan ni objetivos semanales y las de la 1.4 (esquema 5) sin confianza ni errores. Las de la 1.6 (esquema 6) añaden el registro de borrados, que las versiones anteriores ignoran, y llegan sin asistencia, media objetivo ni pomodoro; las de la 1.7 (esquema 7), sin asignaturas arrastradas ni aspecto; las de la 1.8 y 1.9 (esquema 8), sin etiquetas de temas, historial de notas ni créditos por carácter. Una copia nueva **no** entra en una app más antigua (se avisa): así no se pierde nada sin decirlo.

**Dos copias.** La normal (`.json`, o `.txt` compartido en el móvil) **no lleva el contenido de los documentos**: es ligera para hacerla a menudo. Al importarla en otro dispositivo, los documentos que faltan salen marcados *No está en este dispositivo* y se pueden volver a subir sin perder su tema ni su categoría. La **copia completa** (`university-os-completa-AAAA-MM-DD.zip`, desde *Ajustes → Copias*) lleva además el contenido, en carpetas legibles por asignatura (`documentos/Cálculo II/Tema 1.pdf`), un `university-os.json` y un `LEEME.txt`; se importa con el mismo botón, eligiendo el `.zip` tal cual (también si se descomprimió y se volvió a comprimir). Límite: 4 GB.

**Saneado y migraciones.** Todo lo que entra (formularios, copias, la propia base de datos) pasa por `CLEAN` en `store.js`: tipos, longitudes máximas, valores permitidos y referencias rotas (un tema de una asignatura que no existe se descarta; un documento con un tema borrado se queda sin tema). Los cambios de estructura van en `MIGRATIONS` de `db.js`, una función por versión, y las copias con un esquema más nuevo que la app se rechazan con un mensaje claro.

## Instalar y usar

- **En el PC**: doble clic en `index.html`. Funciona sin servidor. Los datos de la versión abierta con doble clic y los de la publicada son almacenes distintos aunque sea el mismo navegador: para pasar de una a otra, *Guardar copia* e *Importar copia*.
- **Publicada** (GitHub Pages, `https://alexlobar.github.io/UniversityOS/`): funciona sin conexión gracias al service worker. En Android, el botón **Instalar la app** de la barra lateral (o *Ajustes → Instalar*) la añade como app; en iPhone, *Compartir → Añadir a pantalla de inicio*.
- Los datos del PC y del móvil no se sincronizan solos: cada navegador tiene los suyos. Para tener lo mismo en los dos, *Ajustes → Móvil y ordenador*: un archivo de uno se **combina** en el otro (en el móvil, el archivo se comparte como `.txt` para poder guardarlo en Drive). *Importar copia* en cambio **reemplaza** todo: es para recuperar una copia o empezar en un dispositivo vacío.

## Publicar una versión nueva

1. Cambia la versión en los **tres** sitios: `VERSION` y `BUILD_DATE` en `js/core/utils.js`, `CACHE` en `sw.js` y `data-build` en `index.html`. Si no coinciden, la app lo avisa al arrancar.
2. Si añades un archivo, apúntalo también en `ASSETS` de `sw.js` (y, si es un script, en `PARTS` de `js/boot-theme.js`).
3. Añade su entrada en `js/views/changelog.js` (con la misma fecha que `BUILD_DATE`) y la fila en la tabla de versiones de arriba. Después, **antes de subir nada**, pasa el comprobador, que avisa si un número no coincide, si falta un archivo en `sw.js` o si algún cálculo ha dejado de cuadrar:

   ```powershell
   & "$env:OneDrive\Escritorio\MiNeotex\Plantillas\Comprobar-version.ps1"
   ```

4. En el repositorio, *Add file → Upload files* y arrastra **el contenido** de esta carpeta (no la carpeta), en un solo commit titulado `vX.Y.Z`.
5. A los 2-3 minutos, **comprueba la publicación** desde PowerShell en `Plantillas`:

   ```powershell
   & "$env:OneDrive\Escritorio\MiNeotex\Plantillas\Comprobar-publicacion.ps1" UniversityOS
   ```

   Compara el contenido de cada archivo del PC con el del repositorio y con el que sirve la web, y dice qué hacer: volver a subir lo que no llegó al repositorio, o, si el repositorio está bien y la web no, esperar 10 minutos y, si sigue, hacer un commit nuevo para que GitHub publique otra vez.
6. Al abrirla, la app descarga la versión nueva y se recarga sola una vez.

**Qué pasó con la 1.1.0.** El repositorio tenía los 36 archivos completos y el despliegue de GitHub Pages figuraba como correcto, pero la web servía 19-21 archivos vacíos (0 bytes, cabecera `ETag "…-0"`). Cada servidor de su red daba una lista distinta, y la app se quedaba en blanco en el móvil. No fue la subida ni OneDrive. Desde la 1.1.1, si pasa, la app dice qué le falta en lugar de quedarse en blanco, y el modo sin conexión no se instala con archivos vacíos. Un commit nuevo hace que GitHub vuelva a publicar.

El service worker solo borra las cachés que empiezan por `university-os-v`: el resto de apps de `alexlobar.github.io` comparten el almacén de cachés. Busca cada archivo por su dirección exacta y solo en su caché: con `ignoreSearch`, abrir la app instalada tardaba unas 15 veces más.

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

- La sincronización es a mano (un archivo que se combina), no automática: no hay servidor ni cuentas. Si se crea la misma asignatura por separado en los dos dispositivos, sale dos veces. Si un mismo registro se cambia en los dos antes de combinar, gana el cambio más reciente entero (no se mezclan campos).
- No hay cifrado con contraseña ni asistente con IA (descartados).
- Los PDF no se buscan por dentro (ver *Buscar*).
- El `.ics` es una foto: si cambias algo en la app, hay que volver a exportarlo (no es una suscripción). Las evaluaciones con hora van sin hora de fin, porque la app no sabe cuánto duran.
- La copia completa se descarga, no se comparte: en Android, el menú de compartir no acepta `.zip`.
- PowerPoint, Word y Excel no tienen vista previa con su formato: la app enseña solo su texto; para verlos tal cual, se descargan. Los `.doc`/`.ppt`/`.xls` antiguos no se leen.
- En el móvil, los navegadores no muestran PDF dentro de una página: el visor ofrece *Abrir* (visor de PDF del teléfono) y *Descargar*. En el ordenador se ven dentro de la app.
- El espacio disponible depende del navegador y del disco; *Ajustes → Almacenamiento* enseña lo usado y si el almacenamiento es persistente.
