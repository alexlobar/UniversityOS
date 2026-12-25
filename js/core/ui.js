/* University OS — piezas de interfaz reutilizables: toasts, modales apilables,
   menús, constructor de formularios y componentes. Nunca escribe datos: quien
   la usa (las vistas) decide qué guardar. */
UOS.ui = (function () {
  'use strict';

  const U = UOS.utils;
  const I = UOS.icons;
  const el = U.el;

  let toastsNode = null;

  function init() {
    toastsNode = document.getElementById('toasts');
    if (!toastsNode) {
      toastsNode = el('div', { id: 'toasts', class: 'toasts', 'aria-live': 'polite' });
      document.body.appendChild(toastsNode);
    }
    document.addEventListener('keydown', onKeydown, true);
  }

  /* ── Tema ────────────────────────────────────────────────── */

  const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function resolvedTheme(pref) {
    if (pref === 'light' || pref === 'dark') return pref;
    if (pref === 'paper') return 'light';
    return darkQuery && darkQuery.matches ? 'dark' : 'light';
  }
  function applyTheme(pref) {
    const t = resolvedTheme(pref);
    document.documentElement.setAttribute('data-theme', t);
    if (pref === 'paper') document.documentElement.setAttribute('data-paper', ''); else document.documentElement.removeAttribute('data-paper');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0d0e11' : pref === 'paper' ? '#f6f0e4' : '#fbfbfa');
    try { localStorage.setItem(U.THEME_KEY, pref || 'auto'); } catch (e) { /* bloqueado: no pasa nada */ }
  }
  /** Color principal, tamaño de letra y densidad (atributos en <html>; tokens.css hace el resto). */
  function applyLook(look) {
    const l = look || {};
    const root = document.documentElement;
    root.setAttribute('data-accent', l.accent || 'indigo');
    root.setAttribute('data-text', l.text || 'normal');
    root.setAttribute('data-density', l.density || 'comfy');
    try { localStorage.setItem(U.LOOK_KEY, JSON.stringify({ accent: l.accent, text: l.text, density: l.density })); } catch (e) { /* bloqueado */ }
  }
  function onSystemTheme(fn) {
    if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', fn);
  }

  /* ── Toasts ──────────────────────────────────────────────── */

  /** opts: { type: 'success'|'error'|'info', action: { label, onClick }, duration } */
  function toast(message, opts) {
    const o = opts || {};
    const node = el('div', { class: 'toast' + (o.type ? ' toast--' + o.type : ''), role: o.type === 'error' ? 'alert' : 'status' });
    const icon = o.type === 'error' ? 'alert' : o.type === 'success' ? 'check' : 'info';
    node.appendChild(el('span', { class: 'toast__icon' }, I.get(icon, 16)));
    node.appendChild(el('span', { class: 'toast__text', text: message }));
    let life = o.type === 'error' ? 6000 : 3200;
    if (o.action) {
      node.appendChild(el('button', {
        type: 'button', class: 'toast__action', text: o.action.label,
        on: { click: function () { node.remove(); o.action.onClick(); } }
      }));
      life = 7000;      // da tiempo real para leer y decidir
    }
    if (o.duration > 0) life = o.duration;
    node.appendChild(el('button', {
      type: 'button', class: 'toast__close', 'aria-label': 'Cerrar aviso',
      on: { click: function () { leave(node); } }
    }, I.get('x', 14)));
    toastsNode.appendChild(node);
    while (toastsNode.children.length > 4) toastsNode.firstChild.remove();
    setTimeout(function () { leave(node); }, life);
    return node;
  }
  function leave(node) {
    if (!node.isConnected) return;
    node.classList.add('is-leaving');
    setTimeout(function () { node.remove(); }, 220);
  }

  /* ── Foco que sobrevive a un repintado ───────────────────── */

  /**
   * Sustituye el contenido de un contenedor conservando el foco: si el
   * elemento enfocado tenía data-focus-key, se enfoca el equivalente nuevo.
   */
  function swap(container, node) {
    const active = document.activeElement;
    let key = null, selStart = null, selEnd = null;
    if (active && container.contains(active) && active.dataset && active.dataset.focusKey) {
      key = active.dataset.focusKey;
      try { selStart = active.selectionStart; selEnd = active.selectionEnd; } catch (e) { /* no es de texto */ }
    }
    U.clear(container);
    container.appendChild(node);
    if (key) {
      const next = container.querySelector('[data-focus-key="' + CSS.escape(key) + '"]');
      if (next) {
        next.focus({ preventScroll: true });
        if (selStart != null && next.setSelectionRange) { try { next.setSelectionRange(selStart, selEnd); } catch (e) { /* */ } }
      }
    }
  }

  /* ── Modales ─────────────────────────────────────────────── */

  const stack = [];

  /**
   * Abre un modal. o: { title, size: 'sm'|'md'|'lg', body: Node | render(), live,
   * actions: [{ label, kind, icon, onClick(api) → false para no cerrar }],
   * beforeClose() → bool | Promise<bool>, onClose(), className, headExtra }.
   * Si live es true, el cuerpo se vuelve a pintar cuando cambian los datos.
   */
  function modal(o) {
    const size = o.size || 'md';
    const titleId = 'm-' + U.uid().slice(0, 8);
    const layer = el('div', { class: 'modal-layer' });
    const box = el('div', { class: 'modal modal--' + size + (o.className ? ' ' + o.className : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId });
    const body = el('div', { class: 'modal__body' });
    const api = { layer: layer, box: box, body: body, close: close, refresh: refresh, live: !!o.live, closing: false };

    const head = el('div', { class: 'modal__head' }, [
      el('div', { class: 'modal__titles' }, [
        el('h2', { class: 'modal__title', id: titleId, text: o.title || '' }),
        o.subtitle ? el('p', { class: 'modal__subtitle', text: o.subtitle }) : null
      ]),
      o.headExtra || null,
      el('button', { type: 'button', class: 'btn btn--ghost btn--icon', 'aria-label': 'Cerrar', title: 'Cerrar (Esc)', on: { click: function () { close(); } } }, I.get('x', 18))
    ]);
    box.appendChild(head);
    box.appendChild(body);

    if (o.actions && o.actions.length) {
      const foot = el('div', { class: 'modal__foot' });
      o.actions.forEach(function (a) {
        if (a.spacer) { foot.appendChild(el('span', { class: 'modal__spacer' })); return; }
        const b = button(a.label, { kind: a.kind || 'secondary', icon: a.icon, onClick: function () {
          Promise.resolve(a.onClick ? a.onClick(api) : undefined).then(function (r) { if (r !== false) close(true); });
        } });
        if (a.primary) b.setAttribute('data-primary', '');
        foot.appendChild(b);
      });
      box.appendChild(foot);
    }

    layer.appendChild(box);
    layer.addEventListener('mousedown', function (ev) {
      if (ev.target === layer && o.dismissible !== false) close();
    });

    function render() {
      const content = typeof o.body === 'function' ? o.body(api) : o.body;
      if (content) swap(body, content);
    }
    function refresh() { if (o.live && typeof o.body === 'function') render(); }

    async function close(force) {
      if (api.closing) return;
      if (!force && o.beforeClose) {
        const ok = await o.beforeClose();
        if (!ok) return;
      }
      api.closing = true;
      const i = stack.indexOf(api);
      if (i > -1) stack.splice(i, 1);
      layer.classList.add('is-leaving');
      setTimeout(function () { layer.remove(); }, 160);
      updateInert();
      if (api.prevFocus && api.prevFocus.isConnected) api.prevFocus.focus({ preventScroll: true });
      if (o.onClose) o.onClose();
    }

    api.prevFocus = document.activeElement;
    render();
    document.body.appendChild(layer);
    stack.push(api);
    updateInert();
    // Foco inicial: el campo marcado, el primer campo, el botón principal (salvo
    // si es destructivo: ahí, Cancelar, para que un Intro no borre nada), un
    // botón del cuerpo o, como último recurso, cerrar. En pantallas táctiles
    // solo se enfoca un campo si está marcado: si no, el teclado taparía la
    // ficha cada vez que se abre solo para consultarla.
    requestAnimationFrame(function () {
      const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      const target = box.querySelector('[autofocus]') ||
        (!touch && body.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select')) ||
        box.querySelector('.modal__foot [data-primary]:not(.btn--danger)') ||
        box.querySelector('.modal__foot .btn') ||
        body.querySelector('button') ||
        box.querySelector('.modal__head .btn:last-child');
      if (target) target.focus({ preventScroll: true });
    });
    return api;
  }

  /** Solo el modal de arriba responde; lo de debajo queda inerte. */
  function updateInert() {
    const app = document.getElementById('app');
    if (app) app.inert = stack.length > 0;
    stack.forEach(function (m, i) { m.layer.inert = i !== stack.length - 1; });
    document.body.classList.toggle('has-modal', stack.length > 0);
  }

  /** Aviso fijo dentro de las fichas abiertas para editar (una vez en cada una). */
  function noticeForms(text) {
    stack.forEach(function (m) {
      if (m.live || m.noticed || !m.box.querySelector('.modal__foot [data-primary]') || !m.body.querySelector('input, textarea, select')) return;
      m.noticed = true;
      m.box.insertBefore(el('div', { class: 'banner banner--warning modal__notice', role: 'alert' }, [I.get('alert', 16), el('span', { text: text })]), m.body);
    });
  }
  function refreshModals() { stack.forEach(function (m) { m.refresh(); }); }
  /** Al cambiar de pantalla (un enlace dentro de un modal, atrás…) se cierran los modales. */
  function closeAll() { stack.slice().reverse().forEach(function (m) { m.close(true); }); }
  function topModal() { return stack[stack.length - 1] || null; }

  /** Confirmación. Devuelve una promesa con true/false. */
  function confirm(o) {
    return new Promise(function (resolve) {
      let answered = false;
      const body = el('div', { class: 'confirm' }, [
        o.message ? el('p', { text: o.message }) : null,
        o.details && o.details.length ? el('ul', { class: 'confirm__list' }, o.details.map(function (d) { return el('li', { text: d }); })) : null,
        o.note ? el('p', { class: 'confirm__note', text: o.note }) : null
      ]);
      modal({
        title: o.title, size: 'sm', body: body,
        actions: [
          { label: 'Cancelar', kind: 'ghost', onClick: function () { answered = true; resolve(false); } },
          { label: o.confirmLabel || 'Aceptar', kind: o.danger ? 'danger' : 'primary', primary: true, onClick: function () { answered = true; resolve(true); } }
        ],
        onClose: function () { if (!answered) resolve(false); }
      });
    });
  }

  function onKeydown(ev) {
    const top = topModal();
    if (ev.key === 'Escape') {
      if (closeMenu()) { ev.preventDefault(); return; }
      if (top) { ev.preventDefault(); top.close(); }
      return;
    }
    if (ev.key === 'Tab' && top) trapFocus(ev, top.box);
  }

  function trapFocus(ev, box) {
    const items = Array.from(box.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
      .filter(function (n) { return !n.disabled && n.offsetParent !== null; });
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
  }

  /* ── Menús contextuales ──────────────────────────────────── */

  let openMenu = null;

  function closeMenu() {
    if (!openMenu) return false;
    const m = openMenu;
    openMenu = null;
    m.node.remove();
    document.removeEventListener('pointerdown', m.outside, true);
    window.removeEventListener('resize', m.dismiss);
    window.removeEventListener('scroll', m.dismiss, true);
    if (m.anchor && m.anchor.isConnected) { m.anchor.setAttribute('aria-expanded', 'false'); if (m.refocus) m.anchor.focus({ preventScroll: true }); }
    return true;
  }

  /** items: [{ label, icon, onClick, danger, disabled, checked, hint } | 'sep' | { heading }] */
  function menu(anchor, items) {
    const wasOpen = openMenu && openMenu.anchor === anchor;
    closeMenu();
    if (wasOpen) return;
    const node = el('div', { class: 'menu', role: 'menu' });
    items.forEach(function (it) {
      if (!it) return;
      if (it === 'sep') { node.appendChild(el('div', { class: 'menu__sep', role: 'separator' })); return; }
      if (it.heading) { node.appendChild(el('div', { class: 'menu__heading', text: it.heading })); return; }
      node.appendChild(el('button', {
        type: 'button', role: 'menuitem',
        class: 'menu__item' + (it.danger ? ' is-danger' : '') + (it.checked ? ' is-checked' : ''),
        disabled: !!it.disabled,
        // El foco vuelve al botón que abrió el menú: si la acción repinta, el
        // router lo recupera por data-focus-key; si abre un modal, vuelve a él al cerrarlo.
        on: { click: function () { closeMenu(); if (it.onClick) it.onClick(); } }
      }, [
        it.iconNode ? el('span', { class: 'menu__icon' }, it.iconNode) : it.icon ? el('span', { class: 'menu__icon' }, I.get(it.icon, 16)) : null,
        el('span', { class: 'menu__label', text: it.label }),
        it.hint ? el('span', { class: 'menu__hint', text: it.hint }) : null,
        it.checked ? el('span', { class: 'menu__check' }, I.get('check', 14)) : null
      ]));
    });
    document.body.appendChild(node);

    // Posición: debajo del botón; hacia dentro de la pantalla (alineado a su
    // izquierda si el botón está en la mitad izquierda, a su derecha si no).
    // Si no cabe debajo, encima.
    const r = anchor.getBoundingClientRect();
    const w = node.offsetWidth, h = node.offsetHeight;
    let left = r.left + r.width / 2 < window.innerWidth / 2 ? r.left : r.right - w;
    left = Math.min(window.innerWidth - w - 8, Math.max(8, left));
    let top = r.bottom + 4;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 4);
    node.style.left = left + 'px';
    node.style.top = top + 'px';

    const m = {
      node: node, anchor: anchor, refocus: true,
      outside: function (ev) { if (!node.contains(ev.target) && !anchor.contains(ev.target)) { m.refocus = false; closeMenu(); } },
      dismiss: function () { m.refocus = false; closeMenu(); }
    };
    openMenu = m;
    anchor.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', m.outside, true);
    window.addEventListener('resize', m.dismiss);
    window.addEventListener('scroll', m.dismiss, true);
    node.addEventListener('keydown', function (ev) {
      const btns = Array.from(node.querySelectorAll('.menu__item:not(:disabled)'));
      const i = btns.indexOf(document.activeElement);
      if (ev.key === 'ArrowDown') { ev.preventDefault(); btns[(i + 1) % btns.length].focus(); }
      if (ev.key === 'ArrowUp') { ev.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
    });
    const first = node.querySelector('.menu__item:not(:disabled)');
    if (first) first.focus({ preventScroll: true });
  }

  /* ── Formularios ─────────────────────────────────────────── */

  /**
   * Construye un formulario a partir de una lista de campos.
   * Campo: { name, label, type, options, placeholder, required, hint, min, max,
   * step, rows, width: 'full'|'half'|'third', autofocus, maxlength, empty }.
   * Tipos: text, email, number, date, time, textarea, select, color, segmented, checklist, toggle.
   * opts: { onSubmit(), onChange(name, values, api) }.
   */
  function form(fields, values, opts) {
    const o = opts || {};
    const v0 = values || {};
    const node = el('div', { class: 'form' });
    const refs = {};

    fields.forEach(function (f) {
      if (!f) return;
      if (f.type === 'heading') {
        node.appendChild(el('div', { class: 'form__heading', text: f.label }));
        if (f.hint) node.appendChild(el('p', { class: 'field__hint form__heading-hint', text: f.hint }));
        return;
      }
      const id = 'f-' + f.name + '-' + U.uid().slice(0, 6);
      const wrap = el('div', { class: 'field field--' + (f.width || 'full') });
      const label = f.label ? el('label', { class: 'field__label', for: id }, [f.label, f.required ? el('span', { class: 'field__req', 'aria-hidden': 'true', text: ' *' }) : null]) : null;
      if (label && (f.type === 'segmented' || f.type === 'color' || f.type === 'checklist')) label.removeAttribute('for');
      let control;
      const val = v0[f.name];

      if (f.type === 'textarea') {
        control = el('textarea', { id: id, class: 'input textarea', rows: f.rows || 3, placeholder: f.placeholder || '', maxlength: f.maxlength });
        control.value = val == null ? '' : val;
      } else if (f.type === 'select') {
        control = el('select', { id: id, class: 'input select' }, (f.options || []).map(function (op) {
          return el('option', { value: op.id, text: op.name });
        }));
        control.value = val == null ? (f.options && f.options[0] ? f.options[0].id : '') : val;
      } else if (f.type === 'color') {
        control = el('div', { class: 'swatches', role: 'radiogroup', 'aria-label': f.label });
        U.SUBJECT_COLORS.forEach(function (c) {
          control.appendChild(el('label', { class: 'swatch', title: c.name, style: { '--c': c.hex } }, [
            el('input', { type: 'radio', name: id, value: c.id, checked: (val || 'indigo') === c.id, 'aria-label': c.name }),
            el('span', { class: 'swatch__dot' }, I.get('check', 14))
          ]));
        });
      } else if (f.type === 'segmented') {
        control = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': f.label });
        (f.options || []).forEach(function (op) {
          control.appendChild(el('label', { class: 'seg__item' }, [
            el('input', { type: 'radio', name: id, value: op.id, checked: (val == null ? f.options[0].id : val) === op.id }),
            el('span', { text: op.name })
          ]));
        });
      } else if (f.type === 'checklist') {
        control = el('div', { class: 'checklist' });
        fillChecklist(control, f, val || []);
      } else if (f.type === 'toggle') {
        control = el('label', { class: 'toggle' }, [
          el('input', { type: 'checkbox', id: id, checked: !!val }),
          el('span', { class: 'toggle__track' }),
          el('span', { class: 'toggle__label', text: f.toggleLabel || '' })
        ]);
      } else {
        control = el('input', {
          id: id, class: 'input', type: f.type || 'text', placeholder: f.placeholder || '',
          min: f.min, max: f.max, step: f.step, maxlength: f.maxlength, autocomplete: f.autocomplete || 'off',
          inputmode: f.inputmode
        });
        control.value = val == null ? '' : val;
      }
      if (f.autofocus) (control.matches('input, textarea, select') ? control : control.querySelector('input')).setAttribute('autofocus', '');
      if (label) wrap.appendChild(label);
      wrap.appendChild(control);
      if (f.hint) wrap.appendChild(el('p', { class: 'field__hint', text: f.hint }));
      wrap.appendChild(el('p', { class: 'field__error', hidden: true }));
      node.appendChild(wrap);
      refs[f.name] = { f: f, wrap: wrap, control: control };
    });

    function fillChecklist(control, f, selected) {
      U.clear(control);
      const opts2 = f.options || [];
      if (!opts2.length) {
        control.appendChild(el('p', { class: 'field__hint', text: f.empty || 'No hay opciones.' }));
        return;
      }
      const sel = new Set(selected);
      opts2.forEach(function (op) {
        control.appendChild(el('label', { class: 'check' }, [
          el('input', { type: 'checkbox', value: op.id, checked: sel.has(op.id) }),
          el('span', { class: 'check__box' }, I.get('check', 12)),
          el('span', { class: 'check__label', text: op.name })
        ]));
      });
    }

    function read(name) {
      const r = refs[name];
      const f = r.f, c = r.control;
      if (f.type === 'color' || f.type === 'segmented') {
        const on = c.querySelector('input:checked');
        return on ? on.value : '';
      }
      if (f.type === 'checklist') return Array.from(c.querySelectorAll('input:checked')).map(function (i) { return i.value; });
      if (f.type === 'toggle') return c.querySelector('input').checked;
      if (f.type === 'number') return c.value === '' ? null : Number(String(c.value).replace(',', '.'));
      if (f.type === 'textarea') return c.value;
      return typeof c.value === 'string' ? c.value.trim() : c.value;
    }
    function get() {
      const out = {};
      Object.keys(refs).forEach(function (k) { out[k] = read(k); });
      return out;
    }
    const initial = JSON.stringify(get());

    function setError(name, msg) {
      const r = refs[name];
      const p = r.wrap.querySelector('.field__error');
      p.textContent = msg || '';
      p.hidden = !msg;
      r.wrap.classList.toggle('has-error', !!msg);
    }
    function validate() {
      let firstBad = null;
      Object.keys(refs).forEach(function (k) {
        const r = refs[k];
        let msg = '';
        const val = read(k);
        if (r.f.required && (val === '' || val == null || (Array.isArray(val) && !val.length))) msg = 'Este campo es obligatorio.';
        else if (r.f.type === 'number' && val != null && (isNaN(val) || (r.f.min != null && val < r.f.min) || (r.f.max != null && val > r.f.max))) {
          msg = 'Introduce un número' + (r.f.min != null && r.f.max != null ? ' entre ' + r.f.min + ' y ' + r.f.max : '') + '.';
        } else if (r.f.type === 'email' && val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) msg = 'El correo no parece válido.';
        else if (r.f.validate) msg = r.f.validate(val, get()) || '';
        setError(k, msg);
        if (msg && !firstBad) firstBad = r;
      });
      if (firstBad) {
        const target = firstBad.control.matches('input, select, textarea') ? firstBad.control : firstBad.control.querySelector('input');
        if (target) target.focus();
        return false;
      }
      return true;
    }

    const api = {
      node: node, get: get, read: read, validate: validate, setError: setError,
      isDirty: function () { return JSON.stringify(get()) !== initial; },
      setOptions: function (name, options, selected) {
        const r = refs[name];
        r.f.options = options;
        if (r.f.type === 'checklist') fillChecklist(r.control, r.f, selected || []);
        else if (r.f.type === 'select') {
          U.clear(r.control);
          options.forEach(function (op) { r.control.appendChild(el('option', { value: op.id, text: op.name })); });
          r.control.value = selected != null ? selected : (options[0] ? options[0].id : '');
        }
      },
      /** Enseña u oculta un campo (p. ej. según lo elegido en otro). */
      show: function (name, on) { if (refs[name]) refs[name].wrap.hidden = !on; },
      setValue: function (name, value) {
        const r = refs[name];
        if (r && r.control.matches('input, select, textarea')) r.control.value = value == null ? '' : value;
      },
      field: function (name) { return refs[name] ? refs[name].wrap : null; }
    };

    node.addEventListener('input', function (ev) {
      const wrap = ev.target.closest('.field');
      if (wrap && wrap.classList.contains('has-error')) {
        const name = Object.keys(refs).find(function (k) { return refs[k].wrap === wrap; });
        if (name) setError(name, '');
      }
    });
    node.addEventListener('change', function (ev) {
      if (!o.onChange) return;
      const wrap = ev.target.closest('.field');
      const name = Object.keys(refs).find(function (k) { return refs[k].wrap === wrap; });
      if (name) o.onChange(name, get(), api);
    });
    node.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' || !o.onSubmit) return;
      const t = ev.target;
      const isArea = t.tagName === 'TEXTAREA';
      if ((isArea && (ev.ctrlKey || ev.metaKey)) || (!isArea && t.tagName === 'INPUT' && t.type !== 'checkbox' && t.type !== 'radio')) {
        ev.preventDefault();
        o.onSubmit();
      }
    });
    return api;
  }

  /* ── Componentes ─────────────────────────────────────────── */

  function button(label, o) {
    o = o || {};
    const b = el('button', {
      type: o.type || 'button',
      class: 'btn btn--' + (o.kind || 'secondary') + (o.size ? ' btn--' + o.size : '') + (label ? '' : ' btn--icon') + (o.className ? ' ' + o.className : ''),
      title: o.title, 'aria-label': label ? null : o.title, disabled: !!o.disabled,
      on: o.onClick ? { click: o.onClick } : null
    }, [o.icon ? I.get(o.icon, o.size === 'sm' ? 14 : 16) : null, label ? el('span', { text: label }) : null]);
    if (o.focusKey) b.dataset.focusKey = o.focusKey;
    return b;
  }

  function iconButton(icon, title, onClick, o) {
    return button('', Object.assign({ icon: icon, title: title, onClick: onClick, kind: 'ghost' }, o || {}));
  }

  function link(href, children, cls) { return el('a', { href: href, class: cls || null }, children); }

  /**
   * Cabecera de pantalla. actions: botones siempre a la vista (el principal, el último).
   * more: acciones secundarias [{ label, icon, onClick, title }], que van en el menú «Más»
   * (si solo hay una, en pantallas anchas sale como botón).
   */
  function pageHead(o) {
    const acts = (o.actions || []).filter(Boolean);
    const more = (o.more || []).filter(Boolean);
    const moreNodes = [];
    if (more.length) {
      const b = button('Más', { icon: 'more', title: 'Más acciones', focusKey: 'head-more', className: 'page-head__more' + (more.length === 1 ? ' only-narrow' : ''),
        onClick: function (ev) { menu(ev.currentTarget, more); } });
      b.setAttribute('aria-haspopup', 'menu');
      if (more.length === 1) moreNodes.push(button(more[0].label, { icon: more[0].icon, title: more[0].title, onClick: more[0].onClick, className: 'hide-narrow' }));
      moreNodes.push(b);
    }
    const all = moreNodes.concat(acts);
    // Con pocos botones, título y acciones caben en la misma fila también en el móvil.
    const slim = !o.back && acts.length + (more.length ? 1 : 0) <= 2;
    return el('header', { class: 'page-head' + (o.color ? ' page-head--colored' : '') + (slim ? ' page-head--slim' : ''), style: o.color ? { '--c': o.color } : null }, [
      o.back ? el('a', { class: 'page-head__back', href: o.back.href }, [I.get('chevronLeft', 14), el('span', { text: o.back.label })]) : null,
      el('div', { class: 'page-head__row' }, [
        el('div', { class: 'page-head__titles' }, [
          o.eyebrow || null,
          el('h1', { class: 'page-head__title', text: o.title }),
          o.subtitle ? (typeof o.subtitle === 'string' ? el('p', { class: 'page-head__sub', text: o.subtitle }) : el('div', { class: 'page-head__sub' }, o.subtitle)) : null
        ]),
        all.length ? el('div', { class: 'page-head__actions' }, all) : null
      ])
    ]);
  }

  function card(o) {
    return el('section', { class: 'card' + (o.className ? ' ' + o.className : '') }, [
      o.title ? el('div', { class: 'card__head' }, [
        el('h2', { class: 'card__title' }, [o.icon ? I.get(o.icon, 15) : null, el('span', { text: o.title })]),
        o.meta ? el('span', { class: 'card__meta', text: o.meta }) : null,
        o.action || null
      ]) : null,
      el('div', { class: 'card__body' + (o.flush ? ' card__body--flush' : '') }, o.body)
    ]);
  }

  function empty(o) {
    return el('div', { class: 'empty' + (o.compact ? ' empty--compact' : '') }, [
      o.icon ? el('div', { class: 'empty__icon' }, I.get(o.icon, 22)) : null,
      el('p', { class: 'empty__title', text: o.title }),
      o.text ? el('p', { class: 'empty__text', text: o.text }) : null,
      o.actions ? el('div', { class: 'empty__actions' }, o.actions) : null
    ]);
  }

  function badge(text, tone) { return el('span', { class: 'badge badge--' + (tone || 'neutral'), text: text }); }

  function dot(hex) { return el('span', { class: 'dot', style: { '--c': hex } }); }

  /* Datos de una asignatura (matriculada o del expediente): las mismas pastillas en
     toda la app y siempre en el mismo orden: créditos, curso, periodo y código. */
  const SEM_SHORT = { '1C': '1.er cuatr.', '2C': '2.º cuatr.', anual: 'Anual' };

  function pill(kind, icon, text, title, extra) {
    return el('span', Object.assign({ class: 'rfact rfact--' + kind, title: title || null }, extra || {}),
      [icon ? I.get(icon, 13) : el('i', { class: 'rfact__dot' }), el('span', { text: text })]);
  }

  /** x: { credits, level, semester, code }. o.missing: enseña también lo que falta (en gris). o.only: qué datos. */
  function facts(x, o) {
    o = o || {};
    const want = function (k) { return !o.only || o.only.indexOf(k) > -1; };
    const list = [
      !want('credits') ? null : x.credits != null ? pill('ects', 'flag', U.fmtNum(x.credits, 1) + ' ECTS', 'Créditos')
        : o.missing ? pill('ects is-missing', 'flag', 'Sin créditos', 'Créditos sin indicar') : null,
      !want('level') ? null : x.level ? pill('level', null, U.nameOf(U.LEVELS, x.level), 'Curso de la carrera', { 'data-level': x.level })
        : o.missing ? pill('level is-missing', null, 'Sin curso', 'Curso de la carrera sin indicar', { 'data-level': '0' }) : null,
      want('semester') && x.semester ? pill('sem', 'calendar', SEM_SHORT[x.semester] || U.nameOf(U.SEMESTERS, x.semester), U.nameOf(U.SEMESTERS, x.semester)) : null,
      want('code') && x.code ? el('span', { class: 'rfact rfact--code', title: 'Código', text: x.code }) : null
    ].filter(Boolean);
    return list.length ? el('span', { class: 'rfacts' }, list) : null;
  }

  /** Curso con su color, para las tablas. */
  function levelCell(level) {
    return level ? el('span', { class: 'rtable__lv', 'data-level': level }, [el('i'), el('span', { text: U.nameOf(U.LEVELS, level).replace(' curso', '') })])
      : el('span', { class: 'muted', text: '—' });
  }

  /** Banda de una nota sobre 10: suspenso, aprobado, notable, sobresaliente o matrícula. */
  function gradeBand(n, honors) {
    const x = Math.round(n * 100) / 100;
    return honors ? 'mh' : x >= 9 ? 'sb' : x >= 7 ? 'nt' : x >= 5 ? 'ap' : 'ss';
  }

  /** Nota en recuadro grande, con su calificación en palabras. */
  function gradePill(n, honors) {
    return el('span', { class: 'gpill gpill--' + gradeBand(n, honors), title: 'Nota sobre 10' }, [
      el('strong', { class: 'gpill__num', text: U.fmtNum(n, 2) }),
      el('small', { class: 'gpill__label', text: honors ? 'Matrícula de honor' : UOS.calc.gradeLabel(n) })]);
  }

  /** Nota en pastilla. n: sobre 10 (decide el color). o: { honors, text, title } */
  function gradeTag(n, o) {
    o = o || {};
    return el('span', { class: 'gtag gtag--' + gradeBand(n, o.honors), title: o.title || (o.honors ? 'Matrícula de honor' : UOS.calc.gradeLabel(n)),
      text: (o.text || U.fmtNum(n, 2)) + (o.honors ? ' ★' : '') });
  }

  /**
   * Cifra: etiqueta pequeña, número grande y debajo una mini-barra (bar: 0..1) o una
   * comparación (delta: { dir: 1|0|-1, text }). Solo con datos registrados.
   */
  function stat(o) {
    return el(o.href ? 'a' : 'div', { class: 'stat' + (o.tone ? ' stat--' + o.tone : ''), href: o.href || null }, [
      el('div', { class: 'stat__top' }, [el('span', { class: 'stat__label', text: o.label }), o.icon ? el('span', { class: 'stat__icon' }, I.get(o.icon, 15)) : null]),
      el('div', { class: 'stat__value' }, [el('span', { text: String(o.value) }), o.unit ? el('small', { class: 'stat__unit', text: o.unit }) : null]),
      o.bar != null ? el('div', { class: 'stat__bar', 'aria-hidden': 'true' }, el('span', { style: { width: Math.round(Math.max(0, Math.min(1, o.bar)) * 1000) / 10 + '%' } })) : null,
      o.delta ? el('div', { class: 'stat__delta stat__delta--' + (o.delta.dir > 0 ? 'up' : o.delta.dir < 0 ? 'down' : 'same') }, [
        el('span', { 'aria-hidden': 'true', text: o.delta.dir > 0 ? '▲' : o.delta.dir < 0 ? '▼' : '=' }), el('span', { text: o.delta.text })]) : null,
      o.sub ? el('div', { class: 'stat__sub', text: o.sub }) : null
    ]);
  }

  /** Pestañas en línea para elegir una vista o un filtro. list: [[id, nombre, recuento?]] */
  function segTabs(o) {
    return el('div', { class: 'seg seg--tabs', role: 'tablist', 'aria-label': o.label }, o.list.map(function (x) {
      const on = o.value === x[0];
      return el('button', { type: 'button', role: 'tab', class: 'seg__btn' + (on ? ' is-on' : ''), 'aria-selected': String(on), 'data-focus-key': o.key + '-' + x[0],
        on: { click: function () { o.onPick(x[0]); } } }, [x[1], x[2] != null ? el('span', { class: 'seg__count', text: String(x[2]) }) : null]);
    }));
  }

  /**
   * Tabla ordenable (Asignaturas, Evaluaciones y Expediente). o: { key, rows, sort: { key, dir }, onSort(sort),
   * cols: [{ key, label, num, desc, val(r), cell(r), cls }], onOpen(r), name(r), foot: { columna: contenido }, color(r) }
   * y, para feature.tables: order (ids: orden fijo), plain (la fila no se abre), lead(r) (casilla delante), picked(r), verb.
   */
  const sortCol = function (o) { return o.cols.find(function (c) { return c.key === o.sort.key; }) || o.cols[0]; };
  function sortRows(o) {
    if (o.order) {
      const at = function (r) { const i = o.order.indexOf(r.id); return i < 0 ? 1e6 : i; };
      return o.rows.slice().sort(function (a, b) { return at(a) - at(b); });
    }
    const col = sortCol(o);
    return o.rows.slice().sort(function (a, b) {
      const x = col.val(a), y = col.val(b);
      if (x === y) return U.norm(o.name(a)).localeCompare(U.norm(o.name(b)));
      return (x < y ? -1 : 1) * o.sort.dir;
    });
  }
  function sortTable(o) {
    const col = sortCol(o);
    const list = sortRows(o);
    const head = el('tr', null, [o.lead ? el('th', { class: 'rtable__pick' }, el('span', { class: 'sr-only', text: 'Marcar' })) : null, o.cols.map(function (c) {
      const on = c.key === col.key;
      if (o.plain) return el('th', { scope: 'col', class: c.num ? 'num' : null, text: c.label });
      return el('th', { scope: 'col', class: c.num ? 'num' : null, 'aria-sort': on ? (o.sort.dir > 0 ? 'ascending' : 'descending') : 'none' },
        el('button', { type: 'button', class: 'th-sort' + (on ? ' is-on' : ''), 'data-focus-key': o.key + '-s-' + c.key, title: 'Ordenar por ' + c.label.toLowerCase(),
          on: { click: function () { o.onSort(on ? { key: c.key, dir: -o.sort.dir } : { key: c.key, dir: c.desc || c.num ? -1 : 1 }); } } },
          [c.label, el('span', { class: 'th-sort__arrow', 'aria-hidden': 'true', text: on ? (o.sort.dir > 0 ? '▲' : '▼') : '' })]));
    })]);
    const body = list.map(function (r) {
      const cells = o.cols.map(function (c) { return el('td', { class: [c.num ? 'num' : '', c.cls || ''].filter(Boolean).join(' ') || null }, c.cell(r)); });
      if (o.plain) return el('tr', null, cells);
      const tr = el('tr', { class: 'rtable__row' + (o.picked && o.picked(r) ? ' is-picked' : ''), tabindex: '0', 'data-focus-key': o.key + '-' + r.id, title: (o.verb || 'Abrir') + ' ' + o.name(r), style: o.color ? { '--c': o.color(r) } : null },
        [o.lead ? el('td', { class: 'rtable__pick' }, o.lead(r)) : null, cells]);
      tr.addEventListener('click', function () { o.onOpen(r); });
      tr.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && ev.target === tr) o.onOpen(r); });
      return tr;
    });
    const foot = o.foot ? el('tr', null, [o.lead ? el('td') : null, o.cols.map(function (c, i) {
      return el(i ? 'td' : 'th', { scope: i ? null : 'row', class: c.num ? 'num' : null }, o.foot[c.key] != null ? o.foot[c.key] : null);
    })]) : null;
    return el('section', { class: 'card card--flush' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table rtable' }, [
      el('thead', null, head), el('tbody', null, body), foot ? el('tfoot', null, foot) : null])));
  }

  function subjectChip(s, asLink) {
    if (!s) return null;
    const inner = [dot(U.colorHex(s.color)), el('span', { text: s.name })];
    return asLink
      ? el('a', { class: 'chip', href: '#/asignaturas/' + encodeURIComponent(s.id) }, inner)
      : el('span', { class: 'chip' }, inner);
  }

  /** Barra apilada por estado de los temas. Sin temas, una barra vacía. */
  function progressBar(c, o) {
    const bar = el('div', { class: 'pbar' + (o && o.thin ? ' pbar--thin' : ''), role: 'img',
      'aria-label': c.total ? c.done + ' de ' + c.total + ' temas estudiados' : 'Sin temas' });
    if (c.total) {
      [['reviewed', c.reviewed], ['studied', c.studied], ['studying', c.studying]].forEach(function (p) {
        if (p[1]) bar.appendChild(el('span', { class: 'pbar__seg pbar__seg--' + p[0], style: { width: (p[1] / c.total * 100) + '%' } }));
      });
    }
    return bar;
  }

  /** Anillo de progreso (SVG). value: 0..1 */
  function ring(value, size, label) {
    const NS = 'http://www.w3.org/2000/svg';
    const s = size || 44, stroke = 5, r = (s - stroke) / 2, circ = 2 * Math.PI * r;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + s + ' ' + s);
    svg.setAttribute('width', s);
    svg.setAttribute('height', s);
    svg.setAttribute('class', 'ring');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label || Math.round(value * 100) + ' %');
    [['ring__track', circ, 0], ['ring__value', circ, circ * (1 - value)]].forEach(function (x) {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', s / 2); c.setAttribute('cy', s / 2); c.setAttribute('r', r);
      c.setAttribute('class', x[0]);
      c.setAttribute('stroke-width', stroke);
      c.setAttribute('stroke-dasharray', x[1]);
      c.setAttribute('stroke-dashoffset', x[2]);
      c.setAttribute('transform', 'rotate(-90 ' + s / 2 + ' ' + s / 2 + ')');
      svg.appendChild(c);
    });
    return svg;
  }

  /** Botón con el icono de estado de un tema; abre un menú con los cuatro estados. */
  function statusButton(unit, onPick) {
    const name = U.nameOf(U.UNIT_STATUS, unit.status);
    const b = el('button', {
      type: 'button', class: 'status-btn status-btn--' + unit.status, title: name + ' · cambiar estado',
      'aria-label': 'Estado: ' + name + '. Cambiar', 'aria-haspopup': 'menu',
      'data-focus-key': 'status-' + unit.id
    }, I.status(unit.status, 16));
    b.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      menu(b, [{ heading: 'Estado del tema' }].concat(U.UNIT_STATUS.map(function (s) {
        return { label: s.name, iconNode: I.status(s.id, 16), checked: s.id === unit.status, onClick: function () { onPick(s.id); } };
      })));
    });
    return b;
  }

  const KIND_ICON = { pdf: 'fileText', slides: 'slides', doc: 'fileText', sheet: 'sheet', image: 'image', video: 'play', audio: 'music', text: 'fileText', archive: 'archiveBox', other: 'file' };
  function fileIcon(kind) {
    return el('span', { class: 'ficon ficon--' + kind, title: U.KIND_LABEL[kind] }, I.get(KIND_ICON[kind] || 'file', 16));
  }

  function dateBlock(k) {
    if (!U.isKey(k)) return el('div', { class: 'dblock dblock--none', title: 'Sin fecha' }, [el('span', { class: 'dblock__d', text: '—' }), el('span', { class: 'dblock__m', text: 's/f' })]);
    const d = U.fromKey(k);
    return el('div', { class: 'dblock', title: U.fmtDate(k, { long: true }) }, [
      el('span', { class: 'dblock__d', text: String(d.getDate()) }),
      el('span', { class: 'dblock__m', text: U.MONTHS_SHORT[d.getMonth()] })
    ]);
  }

  /* ── Archivos ────────────────────────────────────────────── */

  /** Abre el selector de archivos. El input va dentro del documento (Firefox no abre el diálogo si no). */
  function pickFiles(o) {
    o = o || {};
    return new Promise(function (resolve) {
      const input = el('input', { type: 'file', multiple: o.multiple !== false, accept: o.accept, style: { position: 'fixed', left: '-9999px' } });
      input.addEventListener('change', function () { resolve(Array.from(input.files || [])); input.remove(); });
      input.addEventListener('cancel', function () { resolve([]); input.remove(); });
      document.body.appendChild(input);
      input.click();
    });
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: name || 'archivo', style: { display: 'none' } });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  return {
    init, applyTheme, applyLook, resolvedTheme, onSystemTheme,
    toast, swap, modal, confirm, refreshModals, noticeForms, closeAll, topModal, menu, closeMenu,
    form, button, iconButton, link, pageHead, card, empty, badge, dot, subjectChip,
    pill, facts, levelCell, gradePill, gradeTag, stat, segTabs, sortTable, sortRows, SEM_SHORT,
    progressBar, ring, statusButton, fileIcon, dateBlock,
    pickFiles, downloadBlob
  };
})();
