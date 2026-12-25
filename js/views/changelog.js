/* University OS — registro de cambios: todo lo que ha cambiado desde la primera
   versión, de la más nueva a la más antigua. Cada versión nueva añade su entrada
   ARRIBA (y la versión coincide con utils.js, sw.js e index.html). */
(function () {
  'use strict';

  const U = UOS.utils, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const CHANGES = [
    {
      version: '1.18.0', date: '2026-12-25', title: 'Aviso de espacio',
      items: [
        '**Aviso de espacio**: si lo que guardan tus apps en el navegador pasa del 70 % (y otra vez al 90 %), te lo dice al abrir.',
        '**Espacio de todas tus apps** (Ajustes → Almacenamiento): cuánto ocupa cada una en los dos almacenes del navegador, el pequeño (localStorage) y el grande (IndexedDB).'
      ]
    },
    {
      version: '1.17.1', date: '2026-12-25', title: 'Arranque rápido y varias pestañas a la vez',
      items: [
        'Corregido: con la app ya instalada o guardada en el navegador, **abrir podía tardar muchos segundos**, con y sin conexión.',
        'Corregido: con la app abierta en **dos pestañas o ventanas**, una podía guardar encima de lo que habías hecho en la otra. Ahora cada una ve al momento lo que cambias en las demás.',
        'Si tienes una ficha a medias y cambian datos en otra pestaña, **te avisa antes de guardar**. Si escribes el mismo apunte en las dos, se guardan las dos versiones.'
      ]
    },
    {
      version: '1.17.0', date: '2026-12-24', title: 'Asignaturas que repites: convocatorias, mínimos y material',
      items: [
        '**Convocatorias gastadas**: en cada asignatura, cuántas llevas y cuántas te quedan. Pones una vez el máximo de tu universidad y las que gastaste cada curso; avisa cuando es la última. También al cerrar el curso y como columna de la tabla.',
        '**Copiar el reparto de otra asignatura**: los mismos bloques, pesos y mínimos, en *Poner medias* y en el sistema de evaluación. Las notas no se copian.',
        '**Por debajo del mínimo**: tarjeta en el inicio con las partes que no llegan al mínimo de la guía y qué necesitas en lo que queda. Solo sale si hay alguna.',
        '**Material del curso pasado**: marca qué temas, documentos y apuntes te valen, cuáles hay que revisar y cuáles ya no. Los temas que ya no valen dejan de contar en el progreso, el plan y los repasos; no se borra nada.',
        'En el móvil, el filtro de periodo y curso ocupa **una sola fila**.'
      ]
    },
    {
      version: '1.16.0', date: '2026-12-24', title: 'Medias a mano y tablas que se editan',
      items: [
        '**Medias de trabajos, asistencia a clase y examen**: en la pestaña Notas, **Poner medias**. Escribes la media de cada parte y lo que pesa, y ves al momento la nota que sale o lo que necesitas para aprobar. No hace falta dar de alta cada entrega.',
        'La media que escribes **manda sobre la calculada** con tus evaluaciones; si la borras, se vuelve a calcular. La de asistencia puede salir de tus faltas con un botón.',
        '**Asignaturas que repites**: *Más acciones → La repito* apunta un curso anterior con sus medias, su nota y sus faltas, aunque entonces no usaras la app. Luego puedes usar en este curso las que te guarden.',
        '**Elegir columnas** en las tablas de Asignaturas, Evaluaciones y Expediente. Hay columnas nuevas: trabajos, asistencia, examen, faltas, profesorado, bloque, lugar y carácter.',
        '**Copiar la tabla** para pegarla en Excel, con las columnas y el orden que estés viendo.',
        '**Editar en la propia tabla**: créditos, curso, cuatrimestre, notas, fechas y pesos, sin abrir la ficha. Intro baja a la fila siguiente y se puede deshacer.',
        '**Marcar varias evaluaciones** como hechas o pendientes a la vez.',
        'Corregido: en el móvil las tablas no se podían deslizar y las últimas columnas quedaban cortadas.'
      ]
    },
    {
      version: '1.15.0', date: '2026-12-24', title: 'Un mismo formato en toda la app',
      items: [
        '**Mismas pastillas en todas partes**: créditos, curso (con su color), cuatrimestre y nota se ven igual en Asignaturas, Evaluaciones, el inicio y el expediente. Las notas llevan siempre el color de su calificación.',
        '**Cabeceras más compactas**: el botón principal queda a la vista y lo demás pasa al menú **Más**. En el móvil, el título y los botones caben en una sola fila.',
        '**Cifras más claras**: número grande, etiqueta pequeña y, donde tiene sentido, una barra (créditos, temas) o la comparación con el curso anterior (media).',
        '**Vista de tabla** también en Asignaturas y en Evaluaciones, ordenable por columnas. Cada pantalla recuerda en este dispositivo la vista que elegiste.',
        '**Letra y espacios unificados**: el tamaño de letra de Ajustes ahora cambia todos los textos (antes había unos cuantos que no crecían).',
        '**Diagnóstico** (Ajustes → Almacenamiento): cuántos datos hay de cada tipo, cuánto ocupan y si hay algo dañado. Solo mira, no cambia nada.',
        '**Recordatorio de copia** antes de importar o combinar: te dice de cuándo es la última y te deja hacerla en ese momento. La haces tú; la app no guarda ninguna por su cuenta.',
        'Corregida la fecha de la versión en Ajustes, que seguía siendo la de la 1.8.0.',
        'Por dentro: los estilos van en un archivo por pantalla y hay pruebas de los cálculos (medias, nota final, extraordinaria) que se pasan antes de publicar.'
      ]
    },
    {
      version: '1.14.0', date: '2026-12-19', title: 'Tabla del expediente, varios planes y media final',
      items: [
        '**Vista de tabla** en el expediente (Por años · Tabla · Mapa): todas las asignaturas en una tabla compacta con ECTS, curso, cuatrimestre, año, convocatoria y nota; pulsa una columna para ordenar.',
        '**Hasta tres planes de matrícula** (por ejemplo, uno ligero y otro completo), con nombre propio, copiar de uno a otro y una pestaña **Comparar** lado a lado. El plan que usas es el que sale en el mapa.',
        '**¿Con qué media acabarías?** En el expediente, mueve la barra con la media que crees que sacarás en lo que te queda y ves la media final de la carrera.'
      ]
    },
    {
      version: '1.13.0', date: '2026-12-19', title: 'La carrera entera: plan, requisitos y mapa',
      items: [
        '**Expediente con nuevo formato**: cada asignatura muestra en pastillas los créditos, el curso (con su color) y el cuatrimestre, y la nota va en un recuadro con el color de su calificación (aprobado, notable, sobresaliente, matrícula).',
        '**Cada curso de la carrera**: lo que llevas de 1.º, 2.º… frente a sus créditos (60 si no dices otra cosa, en *Tus estudios*) y lo que te falta.',
        '**Pendientes de cursos anteriores**: con el filtro de un curso, también salen las asignaturas activas de cursos anteriores, marcadas como pendientes.',
        '**Plan de matrícula** (Expediente → Planifica): apunta lo que piensas matricular, con los créditos de cada cuatrimestre y cuál va más cargado; añade de golpe las que arrastras y crea las asignaturas cuando lo tengas claro.',
        '**Carga de cada cuatrimestre** (al final de Asignaturas): asignaturas, créditos, horas de clase, horas estudiadas y exámenes.',
        '**Pegar fechas de examen** (Evaluaciones): pegas el calendario de la facultad, revisas y se crean los exámenes en su asignatura.',
        '**Notas de corte y requisitos**: la media o los créditos que piden para una beca, un máster o un Erasmus, y si llegas.',
        '**Mapa de la carrera** (Expediente → Mapa): todos los cursos con sus asignaturas aprobadas, en curso, arrastradas o planificadas.',
        '**Resumen del cuatrimestre** (Expediente → Planifica): aprobadas, créditos, media, horas y exámenes, comparado con el anterior.'
      ]
    },
    {
      version: '1.12.0', date: '2026-12-19', title: 'Cursos: en bloque, con su media y su color',
      items: [
        '**Curso y periodo de varias a la vez** (Asignaturas → *Curso y periodo*): marcas las asignaturas y les pones el curso, el periodo o los dos. Se puede deshacer.',
        '**Media por curso de la carrera** en el expediente (1.º, 2.º…), con sus créditos.',
        '**Color por curso**: en Asignaturas, cada grupo de curso lleva un tono suave propio.',
        '**Filtro por pantalla** (Ajustes → Apariencia): el filtro de periodo y curso puede ser el mismo en todas las pantallas o uno distinto en cada una.'
      ]
    },
    {
      version: '1.11.0', date: '2026-12-19', title: 'Nota objetivo y filtro por cuatrimestre y curso',
      items: [
        '**Nota objetivo** por asignatura (al crearla o en la pestaña Notas): la calculadora y la extraordinaria te dicen qué necesitas para llegar a ella, y el inicio te lo recuerda.',
        '**Curso de la carrera** (1.º, 2.º…) en cada asignatura y en el expediente. Al crear una, se propone el del filtro puesto o el de la última que creaste; en Asignaturas se agrupan por curso.',
        '**Filtro por periodo y curso**, arriba en el inicio, Asignaturas, Evaluaciones, Calendario y Expediente: eliges por ejemplo *1.er cuatrimestre* y *2.º curso* y todo se ciñe a eso (las anuales salen en los dos cuatrimestres). Se guarda en este dispositivo.'
      ]
    },
    {
      version: '1.10.0', date: '2026-12-18', title: 'Extraordinaria, horario semanal, lectura y más',
      items: [
        '**Para la extraordinaria** (pestaña Notas de una asignatura suspendida): marcas los bloques que te guardan y te dice qué nota necesitas en lo que repites para el 5, el 7 y el 9.',
        '**Evolución de tu media** en el expediente: la media de cada curso y la acumulada, con tabla.',
        '**Créditos por carácter**: pones los que pide tu plan (básica, obligatoria, optativa, prácticas, TFG) en *Tus estudios* y ves cuántos te faltan de cada uno.',
        '**Semana en horario** (Calendario → Semana → Horario): una rejilla por horas con cada clase y examen en su sitio y en el color de su asignatura.',
        '**Modo lectura** para los apuntes: pantalla limpia, letra con serifa que puedes agrandar. Las líneas con «# » salen como títulos y con «- » como lista.',
        '**Tema papel**: fondo crema y letra con serifa, para estudiar mucho rato.',
        '**Etiquetas en los temas** (*Entra seguro*, *Difícil*, *Repasar*), desde la ficha del tema, con filtro en el temario.',
        '**Aviso de copia** en el inicio cuando toca guardar una copia, con el botón para hacerla.',
        '**Historial de notas**: si cambias la nota de una evaluación o de un bloque, se guardan las anteriores y las ves al editarla.'
      ]
    },
    {
      version: '1.9.0', date: '2026-12-18', title: 'Nuevo formato en todas las pantallas',
      items: [
        '**Asignaturas**: cada tarjeta enseña su nota en grande con su estado (aprobada, suspendida, va aprobando o por debajo de 5), y si es provisional, cuánto está calificado.',
        '**Evaluaciones**: raya del color de la asignatura y **cuenta atrás** destacada la última semana (ámbar a 7 días o menos, rojo a 3 o menos).',
        '**Calendario**: cada clase lleva el color de su asignatura y su tipo en etiqueta; los días no lectivos se ven rayados.',
        '**Inicio**: cifras de arriba más grandes y cabeceras de las tarjetas marcadas.',
        '**Expediente**: filtro *Todas / Ordinaria / Extraordinaria* y la media de cada convocatoria en su tarjeta.'
      ]
    },
    {
      version: '1.8.1', date: '2026-12-18', title: 'Expediente: ordinaria y extraordinaria a la vista',
      items: [
        'Cada asignatura del expediente lleva etiquetas de color con su **convocatoria** (verde ordinaria, ámbar extraordinaria), su carácter y la matrícula de honor; las de extraordinaria tienen además una raya ámbar a la izquierda.',
        'Nueva tarjeta **Por convocatoria**: cuántas aprobaste en cada una, con sus créditos y el porcentaje (solo cuentan las que tienen la convocatoria indicada).'
      ]
    },
    {
      version: '1.8.0', date: '2026-12-17', title: 'Cerrar el curso, horario y la app a tu gusto',
      items: [
        '**Cerrar el curso** (en Asignaturas o en el Expediente): decides de una vez qué pasa con cada asignatura. Las aprobadas pasan al expediente con su nota; las **suspendidas se arrastran** al curso que viene con su intento guardado (nota, bloques y faltas), y puedes empezarlas de cero conservando la nota de los bloques que te guarden. Se puede deshacer.',
        'Las asignaturas arrastradas llevan la etiqueta de su matrícula (2.ª, 3.ª…), una tarjeta *Cursos anteriores* y salen en el expediente en *Asignaturas que arrastras*.',
        '**Pegar el horario** (Calendario): pegas el horario de la web de tu universidad, en lista o en tabla semanal, y se crean las clases de cada semana con su asignatura, saltando los días no lectivos y las que ya tenías.',
        '**Modo concentración**: el cronómetro a pantalla completa, con el reloj grande y lo que queda del bloque; mantiene la pantalla encendida mientras estudias.',
        '**Apariencia**: color principal, tamaño de letra y densidad (cómoda o compacta), los cuatro botones de la barra del móvil y un inicio a tu gusto (qué tarjetas y en qué orden).'
      ]
    },
    {
      version: '1.7.0', date: '2026-12-17', title: 'Asistencia, media objetivo y pomodoro',
      items: [
        '**Asistencia a clase**: en el resumen de cada asignatura pones el límite de la guía docente (número de faltas o % mínimo de asistencia) y apuntas las faltas. Te dice cuántas te quedan y avisa en el inicio cuando te acercas al límite.',
        'Desde una clase del calendario, **No fui** apunta la falta de ese día. El % de asistencia sale de las clases de tu calendario que ya han pasado.',
        '**Media objetivo** en el expediente: pones la media que quieres (beca, máster…) y te dice qué media necesitas en los créditos que te quedan, o si ya es imposible o la tienes asegurada.',
        '**Pomodoro**: el cronómetro puede ir por bloques (25 min y 5 de descanso, o lo que pongas en Ajustes → Cronómetro), con aviso sonoro, descanso largo cada 4 bloques y la cuenta atrás en la pestaña. Solo cuenta el tiempo de los bloques.',
        'Arreglado: desde la 1.5.0, las filas de exámenes y entregas se descolocaban por un estilo de la pantalla Rendimiento.'
      ]
    },
    {
      version: '1.6.0', date: '2026-12-17', title: 'Buscar dentro y varios dispositivos',
      items: [
        'El buscador (Ctrl K) busca también **dentro de tus Word, PowerPoint, Excel** (y OpenDocument y archivos de texto), con el trozo donde aparece y la diapositiva. Los PDF, de momento, solo por el nombre.',
        'Los documentos de Office se pueden **leer dentro de la app** (solo el texto, sin formato) y **buscar en ellos**, con las coincidencias marcadas. Útil en el móvil.',
        'El texto se saca en tu dispositivo, sin enviar nada a ningún sitio, y se rehace solo si cambias el archivo.',
        'Nuevo apartado **Móvil y ordenador** en Ajustes: pasa un archivo de un dispositivo a otro y **combínalo**. Se juntan los cambios de los dos (también lo borrado) y de cada cosa se queda la versión más reciente; no se reemplaza nada.',
        'Con una copia completa (.zip), al combinar también llega el contenido de los documentos que faltaban.'
      ]
    },
    {
      version: '1.5.0', date: '2026-12-17', title: 'Rendimiento',
      items: [
        'En la ficha de cada tema, **¿cómo lo llevas?**: tu confianza de 1 a 5. La pones tú; la app no la deduce de nada.',
        '**Errores** en cada tema: qué fallaste, cómo se hace bien y dónde. Se marcan como resueltos cuando ya te salen.',
        'Pantalla **Rendimiento** con los **puntos débiles**: temas con confianza baja, errores sin resolver o repasos pendientes cerca de un examen, y siempre el porqué.',
        '**Evolución de tus notas** por asignatura (también en su pestaña Notas) y de la media del expediente por curso.',
        'En el inicio, los puntos débiles más urgentes. En la lista de temas, la confianza y los errores sin resolver de cada uno.'
      ]
    },
    {
      version: '1.4.0', date: '2026-12-17', title: 'Plan de estudio y repasos',
      items: [
        '**Plan de estudio**: con las horas que tienes cada día de la semana, reparte los temas pendientes hasta cada examen, del más cercano al más lejano, y avisa si no da tiempo.',
        '**Repaso espaciado**: los temas estudiados vuelven para repasar a los 1, 3, 7, 14, 30 y 60 días. Se marcan con *Repasado*.',
        '**Objetivo semanal de horas** en cada asignatura, con lo que llevas esta semana.',
        'En el inicio, **Para hoy**: lo que toca según el plan y los repasos del día.',
        'Este **registro de cambios**, y un aviso cuando la app se actualiza.'
      ]
    },
    {
      version: '1.3.0', date: '2026-12-17', title: 'Expediente',
      items: [
        '**Expediente** con las asignaturas aprobadas de todos los cursos: media ponderada por créditos, créditos aprobados y progreso de tus estudios.',
        '**Pegar del expediente**: se copia la tabla de la web de la universidad y la app reconoce las columnas.',
        '**Pasar al expediente** una asignatura de este curso, con la nota final de su pestaña Notas.'
      ]
    },
    {
      version: '1.2.0', date: '2026-12-16', title: 'Notas y calculadora',
      items: [
        '**Reparto de la nota** de cada asignatura según la guía docente (bloques con peso y nota mínima; se puede pegar de la guía).',
        'Pestaña **Notas**: la nota que llevas, los puntos asegurados y la nota final.',
        '**Calculadora**: qué necesitas en el examen para el 5, el 7 y el 9, respetando las notas mínimas.',
        '**Trabajos individuales o en grupo**, con sus integrantes.'
      ]
    },
    {
      version: '1.1.1', date: '2026-12-14', title: 'Arreglo para Android',
      items: [
        'Si algún archivo de la app llega vacío, lo dice en vez de quedarse en blanco.',
        'El modo sin conexión ya no se instala con archivos vacíos.'
      ]
    },
    {
      version: '1.1.0', date: '2026-12-13', title: 'Tiempo y calendario',
      items: [
        '**Cronómetro de estudio** y sesiones a mano; horas de estudio por semana en el inicio.',
        '**Calendario** de mes y de semana, con clases, tutorías y días no lectivos que se repiten cada semana.',
        'Exportar las fechas a Google Calendar, Outlook o el móvil (archivo .ics).',
        '**Búsqueda** en toda la app (Ctrl K).',
        '**Copia completa** en .zip, con los documentos.'
      ]
    },
    {
      version: '1.0.0', date: '2026-12-13', title: 'Primera versión',
      items: [
        '**Asignaturas** con color, créditos, profesorado y periodo; se archivan o se eliminan.',
        '**Temas** con cuatro estados (sin empezar, en curso, estudiado, repasado); se puede pegar el índice entero.',
        '**Documentos** (PDF, PowerPoint, imágenes…) con visor, y **apuntes** con guardado automático.',
        '**Exámenes y entregas** con fecha, peso, temas que entran y nota.',
        '**Inicio** con el próximo examen, próximas fechas, qué estudiar ahora, progreso y notas; sin cifras inventadas.',
        'Copia de seguridad, tema claro u oscuro, funciona sin conexión y se instala como app.'
      ]
    }
  ];

  /** «**negrita**» y «*cursiva*» en texto seguro (sin innerHTML). */
  function rich(text) {
    const out = [];
    String(text).split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).forEach(function (part) {
      if (!part) return;
      if (/^\*\*.+\*\*$/.test(part)) out.push(el('strong', { text: part.slice(2, -2) }));
      else if (/^\*.+\*$/.test(part)) out.push(el('em', { text: part.slice(1, -1) }));
      else out.push(part);
    });
    return out;
  }

  function entry(c, isCurrent) {
    return el('section', { class: 'card change' + (isCurrent ? ' change--current' : '') }, [
      el('div', { class: 'change__head' }, [
        el('span', { class: 'change__version', text: 'v' + c.version }),
        el('h2', { class: 'change__title', text: c.title }),
        isCurrent ? ui.badge('Tu versión', 'accent') : null,
        el('span', { class: 'change__date', text: U.fmtDate(c.date, { long: true }) })
      ]),
      el('ul', { class: 'change__list' }, c.items.map(function (t) { return el('li', null, rich(t)); }))
    ]);
  }

  /** Al arrancar: si la app cambió de versión desde la última vez, lo dice una vez. */
  function announce() {
    const st = UOS.store.settings();
    if (st.seenVersion === U.VERSION) return;
    const updated = st.seenVersion ? st.seenVersion !== U.VERSION : UOS.store.counts().subjects > 0;
    UOS.store.updateSettings({ seenVersion: U.VERSION });
    if (!updated) return;
    const c = CHANGES.find(function (x) { return x.version === U.VERSION; });
    ui.toast('University OS se ha actualizado a la ' + U.VERSION + (c ? ': ' + c.title.toLowerCase() : ''), {
      duration: 9000, action: { label: 'Ver novedades', onClick: function () { UOS.router.go('novedades'); } }
    });
  }

  UOS.views.changelog = {
    nav: 'settings',
    title: function () { return 'Novedades'; },
    render: function () {
      return el('div', { class: 'page page--narrow' }, [
        ui.pageHead({
          back: { href: '#/ajustes', label: 'Ajustes' },
          title: 'Registro de cambios',
          subtitle: 'Todo lo que ha cambiado en University OS desde la primera versión.'
        }),
        el('div', { class: 'stack' }, CHANGES.map(function (c) { return entry(c, c.version === U.VERSION); }))
      ]);
    }
  };

  UOS.feature.changelog = { CHANGES, announce };
})();
