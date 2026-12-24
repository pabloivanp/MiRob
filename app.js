/* MiRob: límite diario de calorías, comidas y gasto de energía.
   Todo se guarda solo en este teléfono (localStorage). No hay servidor ni cuentas. */
(function () {
  'use strict';

  // ---------- Guardado local ----------
  const KEY = 'mirob.v1';
  const vacio = () => ({ perfil: null, dias: {}, pesos: [], avisoInicio: false });
  let S = cargar();

  function cargar() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return vacio();
      const d = JSON.parse(raw);
      return Object.assign(vacio(), d && typeof d === 'object' ? d : {});
    } catch (e) {
      return vacio();
    }
  }
  function guardar() {
    try {
      localStorage.setItem(KEY, JSON.stringify(S));
      return true;
    } catch (e) {
      aviso('No se pudo guardar en este teléfono. Revisa que no estés en modo privado.');
      return false;
    }
  }

  // ---------- Utilidades ----------
  const ALIMENTOS = Array.isArray(window.MIROB_ALIMENTOS) ? window.MIROB_ALIMENTOS : [];
  const TIPOS = [
    { id: 'desayuno', nombre: 'Desayuno', icono: '☕' },
    { id: 'almuerzo', nombre: 'Almuerzo', icono: '🍽️' },
    { id: 'once', nombre: 'Once', icono: '🫖' },
    { id: 'cena', nombre: 'Cena', icono: '🌙' },
    { id: 'picoteo', nombre: 'Picoteo', icono: '🍪' }
  ];
  const tipoDe = (id) => TIPOS.find((t) => t.id === id) || { id: 'picoteo', nombre: 'Comida', icono: '🍴' };
  const NS = 'http://www.w3.org/2000/svg';
  const nf = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const n0 = (v) => nf.format(Math.round(Number(v) || 0));
  const n1 = (v) => nf1.format(Number(v) || 0);

  function claveDia(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function horaDecimal(d) {
    d = d || new Date();
    return d.getHours() + d.getMinutes() / 60;
  }
  function horaTexto(d) {
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function tipoPorHora(h) {
    if (h < 11) return 'desayuno';
    if (h < 16) return 'almuerzo';
    if (h < 19.5) return 'once';
    return 'cena';
  }
  function numero(txt) {
    const s = String(txt == null ? '' : txt).trim().replace(',', '.');
    if (!s) return null;
    const v = Number(s);
    return isFinite(v) ? v : null;
  }
  function id() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  // Crea un elemento. Los textos siempre van como texto, nunca como HTML.
  function h(tag, attrs, ...hijos) {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    hijos.flat().forEach((c) => {
      if (c == null || c === false) return;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    });
    return el;
  }
  function s(tag, attrs) {
    const el = document.createElementNS(NS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
    return el;
  }

  let toastTimer = null;
  function aviso(texto) {
    const t = document.getElementById('toast');
    t.textContent = texto;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  // ---------- Cálculos ----------
  function dia(k) {
    k = k || claveDia();
    if (!S.dias[k]) S.dias[k] = { comidas: [], ejercicio: null };
    return S.dias[k];
  }
  function diaSiExiste(k) {
    return S.dias[k] || { comidas: [], ejercicio: null };
  }
  function activasDe(d) {
    return d && d.ejercicio && Number(d.ejercicio.activas) > 0 ? Number(d.ejercicio.activas) : 0;
  }
  function resumen(k) {
    const p = S.perfil;
    const d = diaSiExiste(k);
    const consumidas = d.comidas.reduce((a, c) => a + (Number(c.kcal) || 0), 0);
    const proteina = d.comidas.reduce((a, c) => a + (Number(c.prot) || 0), 0);
    const activas = activasDe(d);
    const extra = p.sumar_ejercicio ? activas : 0;
    const limite = Math.round(p.meta_kcal + extra);
    return { consumidas, proteina, activas, extra, limite, faltan: limite - consumidas, metaProt: p.meta_prot_g || 0 };
  }
  function ritmo(r) {
    const inicio = 7, fin = 22;
    const frac = Math.min(1, Math.max(0, (horaDecimal() - inicio) / (fin - inicio)));
    const esperado = Math.round((r.limite * frac) / 10) * 10;
    const dif = Math.round(r.consumidas - esperado);
    const estado = r.consumidas > r.limite ? 'pasado' : dif > 100 ? 'sobre' : dif < -100 ? 'bajo' : 'justo';
    return { esperado, dif, estado };
  }
  function colorEstado(e) {
    return e === 'pasado' ? 'var(--bad)' : e === 'sobre' ? 'var(--warn)' : 'var(--ok)';
  }

  // Mifflin-St Jeor, con actividad ligera. El ejercicio se suma aparte.
  function sugerirMeta(p, objetivo) {
    const edad = p.edad || 35;
    let tmb = 10 * p.peso_kg + 6.25 * p.estatura_cm - 5 * edad;
    tmb += p.genero === 'hombre' ? 5 : p.genero === 'mujer' ? -161 : -78;
    let kcal = tmb * 1.3;
    if (objetivo === 'bajar') kcal -= 400;
    if (objetivo === 'subir') kcal += 300;
    const minimo = p.genero === 'hombre' ? 1500 : 1200;
    return Math.max(minimo, Math.round(kcal / 50) * 50);
  }

  // ---------- Pantalla de bienvenida ----------
  let borrador = null;
  let paso = 1;

  function empezarBienvenida(editando, sinDibujar) {
    const p = S.perfil || {};
    borrador = {
      genero: p.genero || '',
      estatura_cm: p.estatura_cm || '',
      peso_kg: p.peso_kg || '',
      edad: p.edad || '',
      objetivo: p.objetivo || 'bajar',
      meta_kcal: p.meta_kcal || '',
      meta_prot_g: p.meta_prot_g || '',
      peso_meta_kg: p.peso_meta_kg || '',
      sumar_ejercicio: p.sumar_ejercicio != null ? p.sumar_ejercicio : true,
      editando: !!editando
    };
    paso = editando ? 2 : 1;
    if (!sinDibujar) render();
  }

  function pantallaBienvenida(root) {
    const b = borrador;
    const wrap = h('section', { class: 'welcome' });
    wrap.append(h('div', { class: 'steps', 'aria-hidden': 'true' }, [1, 2, 3].map((i) => h('i', { class: i <= paso ? 'on' : '' }))));

    if (paso === 1) {
      wrap.append(
        h('div', { class: 'hello' },
          h('img', { src: 'icons/icon-192.png', alt: '' }),
          h('h1', { text: 'Hola, soy MiRob' }),
          h('p', { class: 'cap', style: 'font-size:16px;max-width:420px', text: 'Te ayudo a llevar tus calorías del día. Fijas tu límite, anotas lo que comes y ves al tiro cuánto te queda.' })
        ),
        h('div', { class: 'card' },
          h('p', { class: 'cap', style: 'font-size:15px', text: '🔒 Todo lo que anotes queda guardado solo en este teléfono. No hay cuentas ni servidor, y nadie más lo ve.' })
        ),
        h('button', { class: 'btn green wide', type: 'button', onclick: () => { paso = 2; render(); } }, 'Empezar')
      );
    }

    if (paso === 2) {
      const msg = h('p', { class: 'cap msg-bad', hidden: true });
      const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Género' },
        [['mujer', 'Mujer'], ['hombre', 'Hombre'], ['otro', 'Prefiero no decir']].map(([v, t]) =>
          h('button', { type: 'button', 'aria-pressed': String(b.genero === v), onclick: (e) => {
            b.genero = v;
            seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === e.currentTarget)));
          } }, t))
      );
      const est = h('input', { class: 'in big-in', type: 'text', autocomplete: 'off', inputmode: 'decimal', min: '100', max: '250', placeholder: '170', value: b.estatura_cm });
      const pes = h('input', { class: 'in big-in', type: 'text', autocomplete: 'off', inputmode: 'decimal', step: '0.1', min: '30', max: '300', placeholder: '70', value: b.peso_kg ? String(b.peso_kg).replace('.', ',') : '' });
      const eda = h('input', { class: 'in', type: 'text', autocomplete: 'off', inputmode: 'numeric', min: '14', max: '100', placeholder: 'Opcional', value: b.edad });
      wrap.append(
        h('h1', { text: 'Cuéntame de ti' }),
        h('p', { class: 'cap', style: 'font-size:15px', text: 'Lo uso para sugerirte un límite diario. Puedes cambiarlo después.' }),
        h('div', { class: 'card', style: 'display:flex;flex-direction:column;gap:16px' },
          h('div', { class: 'f', style: 'display:flex;flex-direction:column;gap:6px;font-size:14px;font-weight:500' }, 'Género', seg),
          h('div', { class: 'grid2' },
            h('label', { class: 'f' }, 'Estatura (cm)', est),
            h('label', { class: 'f' }, 'Peso (kg)', pes)
          ),
          h('label', { class: 'f' }, 'Edad', eda),
          msg
        ),
        h('div', { class: 'row' },
          b.editando ? h('button', { class: 'btn soft', type: 'button', onclick: () => { borrador = null; render(); } }, 'Cancelar') : null,
          h('button', { class: 'btn green', style: 'flex:1', type: 'button', onclick: () => {
            const e1 = numero(est.value), p1 = numero(pes.value), a1 = numero(eda.value);
            let err = '';
            if (!b.genero) err = 'Elige una opción de género.';
            else if (!e1 || e1 < 100 || e1 > 250) err = 'Escribe tu estatura en centímetros, por ejemplo 172.';
            else if (!p1 || p1 < 30 || p1 > 300) err = 'Escribe tu peso en kilos, por ejemplo 72,5.';
            else if (a1 != null && (a1 < 14 || a1 > 100)) err = 'La edad tiene que estar entre 14 y 100 años.';
            if (err) { msg.textContent = err; msg.hidden = false; return; }
            b.estatura_cm = Math.round(e1);
            b.peso_kg = Math.round(p1 * 10) / 10;
            b.edad = a1 ? Math.round(a1) : '';
            paso = 3;
            render();
          } }, 'Siguiente')
        )
      );
    }

    if (paso === 3) {
      const msg = h('p', { class: 'cap msg-bad', hidden: true });
      const kcal = h('input', { class: 'in big-in', type: 'text', autocomplete: 'off', inputmode: 'numeric', min: '800', max: '6000', step: '50' });
      const prot = h('input', { class: 'in', type: 'text', autocomplete: 'off', inputmode: 'numeric', min: '0', max: '400', placeholder: String(Math.round(1.6 * b.peso_kg)) });
      const pmeta = h('input', { class: 'in', type: 'text', autocomplete: 'off', inputmode: 'decimal', step: '0.1', min: '30', max: '300', placeholder: 'Opcional' });
      const sumar = h('input', { type: 'checkbox' });
      sumar.checked = !!b.sumar_ejercicio;
      const sugTxt = h('span', { class: 'v' });
      const sugNota = h('p', { class: 'cap' });
      const pintarSug = () => {
        const v = sugerirMeta(b, b.objetivo);
        sugTxt.replaceChildren(n0(v), h('small', { text: ' kcal al día' }));
        sugNota.textContent = (b.edad ? '' : 'Como no pusiste edad, calculé con 35 años. ') + 'Es una estimación: si tienes una indicación médica o de nutricionista, usa esa.';
        return v;
      };
      const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Objetivo' },
        [['bajar', 'Bajar de peso'], ['mantener', 'Mantener'], ['subir', 'Subir']].map(([v, t]) =>
          h('button', { type: 'button', 'aria-pressed': String(b.objetivo === v), onclick: (e) => {
            b.objetivo = v;
            seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === e.currentTarget)));
            kcal.value = pintarSug();
          } }, t))
      );
      kcal.value = b.meta_kcal || pintarSug();
      pintarSug();
      prot.value = b.meta_prot_g || '';
      pmeta.value = b.peso_meta_kg ? String(b.peso_meta_kg).replace('.', ',') : '';
      wrap.append(
        h('h1', { text: 'Tu límite diario' }),
        h('div', { class: 'card', style: 'display:flex;flex-direction:column;gap:16px' },
          h('div', { style: 'display:flex;flex-direction:column;gap:6px;font-size:14px;font-weight:500' }, '¿Qué quieres lograr?', seg),
          h('div', { class: 'suggest' },
            h('span', { class: 'k', text: 'Te sugiero' }), sugTxt, sugNota,
            h('button', { class: 'btn soft', type: 'button', onclick: () => { kcal.value = pintarSug(); } }, 'Usar la sugerencia')
          ),
          h('label', { class: 'f' }, 'Calorías por día', kcal),
          h('div', { class: 'grid2' },
            h('label', { class: 'f' }, 'Proteína al día (g)', prot),
            h('label', { class: 'f' }, 'Peso meta (kg)', pmeta)
          ),
          h('label', { class: 'switch' },
            h('span', {}, 'Sumar a mi límite las calorías que gaste haciendo ejercicio'),
            sumar
          ),
          msg
        ),
        h('div', { class: 'row' },
          h('button', { class: 'btn soft', type: 'button', onclick: () => { paso = 2; render(); } }, 'Atrás'),
          h('button', { class: 'btn green', style: 'flex:1', type: 'button', onclick: () => {
            const k = numero(kcal.value), pr = numero(prot.value), pm = numero(pmeta.value);
            let err = '';
            if (!k || k < 800 || k > 6000) err = 'Escribe un límite entre 800 y 6.000 calorías.';
            else if (pr != null && (pr < 0 || pr > 400)) err = 'La proteína tiene que estar entre 0 y 400 g.';
            else if (pm != null && (pm < 30 || pm > 300)) err = 'Escribe el peso meta en kilos, o déjalo vacío.';
            if (err) { msg.textContent = err; msg.hidden = false; return; }
            const pesoAntes = S.perfil ? S.perfil.peso_kg : null;
            S.perfil = {
              genero: b.genero,
              estatura_cm: b.estatura_cm,
              peso_kg: b.peso_kg,
              edad: b.edad || null,
              objetivo: b.objetivo,
              meta_kcal: Math.round(k),
              meta_prot_g: pr != null ? Math.round(pr) : Math.round(1.6 * b.peso_kg),
              peso_meta_kg: pm != null ? Math.round(pm * 10) / 10 : null,
              sumar_ejercicio: sumar.checked,
              creado: (S.perfil && S.perfil.creado) || new Date().toISOString()
            };
            if (pesoAntes !== b.peso_kg) anotarPeso(b.peso_kg, false);
            guardar();
            const edit = b.editando;
            borrador = null;
            render();
            aviso(edit ? 'Listo, guardé tus cambios.' : '¡Listo! Ya puedes anotar tu primera comida.');
          } }, b.editando ? 'Guardar cambios' : 'Comenzar')
        )
      );
    }
    root.append(wrap);
  }

  // ---------- Pantalla principal ----------
  let anilloAnimado = false;

  function pantallaInicio(root) {
    const k = claveDia();
    const r = resumen(k);
    const rt = ritmo(r);
    const d = diaSiExiste(k);
    const fecha = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

    root.append(
      h('header', { class: 'top' },
        h('div', {},
          h('div', { class: 'brand' }, h('img', { src: 'icons/icon-192.png', alt: '' }), 'MiRob'),
          h('p', { class: 'fecha', text: fecha.charAt(0).toUpperCase() + fecha.slice(1) })
        ),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Ajustes', onclick: abrirAjustes }, '⚙️')
      )
    );

    if (!S.avisoInicio && !esStandalone()) root.append(tarjetaInstalar());

    // Anillo
    const ringbox = h('div', { class: 'ringbox', role: 'img', 'aria-label': 'Calorías consumidas frente al límite de hoy' });
    ringbox.append(anillo(r, rt));
    ringbox.append(
      h('div', { class: 'center' },
        h('span', { class: 'big', text: n0(r.consumidas) }),
        h('span', { class: 'sub', text: 'de ' + n0(r.limite) + ' kcal' }),
        r.faltan >= 0
          ? h('span', { class: 'left', text: 'Quedan ' + n0(r.faltan) })
          : h('span', { class: 'left', style: 'color:var(--bad)', text: '+' + n0(-r.faltan) + ' sobre el límite' })
      )
    );
    const chip =
      rt.estado === 'pasado' ? h('span', { class: 'chip bad', text: '⛔ Pasaste el límite de hoy' })
      : rt.estado === 'sobre' ? h('span', { class: 'chip warn', text: '⚠️ ' + n0(rt.dif) + ' kcal sobre el ritmo' })
      : rt.estado === 'bajo' ? h('span', { class: 'chip ok', text: '✅ ' + n0(-rt.dif) + ' kcal bajo el ritmo' })
      : h('span', { class: 'chip ok', text: '✅ Vas al ritmo' });
    root.append(
      h('section', { class: 'card hero', id: 'anillo' },
        ringbox,
        chip,
        h('div', { class: 'legend' },
          h('span', {}, h('i', { style: 'background:' + colorEstado(rt.estado) }), 'Consumido'),
          h('span', {}, h('i', { style: 'background:var(--fg)' }), 'Dónde deberías ir: ' + n0(rt.esperado) + ' kcal')
        ),
        r.extra > 0 ? h('p', { class: 'cap', text: '🔥 Incluye ' + n0(r.extra) + ' kcal extra por tu ejercicio de hoy' }) : null
      )
    );

    // Proteína y peso
    const ultimoPeso = S.pesos.length ? S.pesos[S.pesos.length - 1] : null;
    const pesoActual = ultimoPeso ? ultimoPeso.kg : S.perfil.peso_kg;
    const pesoInicial = S.pesos.length ? S.pesos[0].kg : S.perfil.peso_kg;
    const meta = S.perfil.peso_meta_kg;
    let avance = null;
    if (meta && pesoInicial !== meta) avance = Math.min(1, Math.max(0, (pesoInicial - pesoActual) / (pesoInicial - meta)));
    root.append(
      h('div', { class: 'tiles' },
        h('section', { class: 'card tile', id: 'proteina' },
          h('span', { class: 'ico', text: '💪' }),
          h('span', { class: 'k', text: 'Proteína' }),
          h('span', { class: 'v' }, n0(r.proteina), h('small', { text: ' / ' + n0(r.metaProt) + ' g' })),
          barra(r.metaProt ? r.proteina / r.metaProt : 0, 'var(--c2)'),
          h('p', { class: 'cap', text: r.proteina >= r.metaProt ? '¡Meta cumplida!' : 'Faltan ' + n0(r.metaProt - r.proteina) + ' g' })
        ),
        h('section', { class: 'card tile', id: 'peso', style: 'cursor:pointer', onclick: abrirPeso, role: 'button', tabindex: '0', 'aria-label': 'Anotar peso' },
          h('span', { class: 'ico', text: '⚖️' }),
          h('span', { class: 'k', text: 'Peso' }),
          h('span', { class: 'v' }, n1(pesoActual), h('small', { text: ' kg' })),
          avance != null ? barra(avance, 'var(--c3)') : null,
          h('p', { class: 'cap', text: meta ? 'Meta: ' + n1(meta) + ' kg' : 'Toca para anotar tu peso' })
        )
      )
    );

    // Energía gastada (Garmin)
    root.append(tarjetaEnergia(d, r));

    // Comidas del día
    const cardComidas = h('section', { class: 'card', id: 'comidas' }, h('h2', { class: 'h2', text: '🕒 Tus comidas de hoy' }));
    if (d.comidas.length) {
      cardComidas.append(lineaDelDia(d.comidas));
      const lista = h('div', { class: 'meals' });
      d.comidas.slice().sort((a, b) => a.t.localeCompare(b.t)).forEach((c) => {
        const t = tipoDe(c.tipo);
        lista.append(
          h('div', { class: 'meal' },
            h('span', { class: 'mi', text: c.icono || t.icono }),
            h('div', { class: 'mt' },
              h('div', { class: 'mn', text: c.nombre }),
              h('div', { class: 'mm', text: t.nombre + ' · ' + horaTexto(new Date(c.t)) + (c.prot ? ' · ' + n0(c.prot) + ' g prot' : '') })
            ),
            h('span', { class: 'mk', text: n0(c.kcal) + ' kcal' }),
            h('button', { class: 'del', type: 'button', 'aria-label': 'Borrar ' + c.nombre, onclick: () => borrarComida(k, c.id) }, '✕')
          )
        );
      });
      cardComidas.append(lista);
    } else {
      cardComidas.append(h('p', { class: 'cap', style: 'font-size:15px', text: 'Todavía no anotas comidas hoy. Toca “Anotar comida” para empezar.' }));
    }
    root.append(cardComidas);

    // Sugeridos
    root.append(sugeridos(r));

    // Semana
    root.append(semana());

    root.append(h('p', { class: 'cap foot', text: 'MiRob guarda tus datos solo en este teléfono. Los valores de los alimentos son aproximados.' }));
    root.append(h('button', { class: 'fab', type: 'button', onclick: () => abrirAgregar() }, '＋ Anotar comida'));
  }

  function anillo(r, rt) {
    const size = 200, rad = 84, w = 18, C = 2 * Math.PI * rad;
    const svg = s('svg', { viewBox: '0 0 ' + size + ' ' + size, 'aria-hidden': 'true' });
    const g = s('g', { transform: 'rotate(-90 100 100)' });
    g.append(s('circle', { cx: 100, cy: 100, r: rad, fill: 'none', 'stroke-width': w, style: 'stroke: var(--grid)' }));
    const frac = r.limite > 0 ? Math.min(1, r.consumidas / r.limite) : 0;
    const arc = s('circle', { cx: 100, cy: 100, r: rad, fill: 'none', 'stroke-width': w, 'stroke-linecap': 'round', class: 'arc', 'stroke-dasharray': C, 'stroke-dashoffset': anilloAnimado ? C * (1 - frac) : C, style: 'stroke: ' + colorEstado(rt.estado) });
    if (r.consumidas > 0) g.append(arc);
    if (r.consumidas > r.limite && r.limite > 0) {
      const ri = rad - w - 4;
      const extra = Math.min(1, (r.consumidas - r.limite) / r.limite);
      g.append(s('circle', { cx: 100, cy: 100, r: ri, fill: 'none', 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-dasharray': 2 * Math.PI * ri * extra + ' 9999', style: 'stroke: var(--bad); opacity: .6' }));
    }
    if (!anilloAnimado) {
      requestAnimationFrame(() => requestAnimationFrame(() => arc.setAttribute('stroke-dashoffset', C * (1 - frac))));
      anilloAnimado = true;
    }
    if (r.limite > 0) {
      const ang = 2 * Math.PI * Math.min(1, rt.esperado / r.limite);
      g.append(s('circle', { cx: 100 + rad * Math.cos(ang), cy: 100 + rad * Math.sin(ang), r: 7, style: 'fill: var(--panel); stroke: var(--fg)', 'stroke-width': 3 }));
    }
    svg.append(g);
    return svg;
  }

  function barra(frac, color) {
    const b = h('div', { class: 'bar', 'aria-hidden': 'true' });
    const f = h('div', { class: 'fill', style: 'width:0%;background:' + color });
    b.append(f);
    requestAnimationFrame(() => requestAnimationFrame(() => { f.style.width = Math.min(100, Math.max(0, frac * 100)) + '%'; }));
    return b;
  }

  function lineaDelDia(comidas) {
    const box = h('div', { class: 'timeline', role: 'img', 'aria-label': 'Línea del día con tus comidas por hora' });
    const dibujar = () => {
      box.replaceChildren();
      const W = Math.max(260, box.clientWidth || 320), H = 96, pad = 18, y = 46;
      const x = (hh) => pad + ((Math.min(24, Math.max(6, hh)) - 6) / 18) * (W - 2 * pad);
      const maxK = Math.max(1, ...comidas.map((c) => Number(c.kcal) || 0));
      const radio = (k) => 8 + 14 * Math.sqrt(Math.max(0, k) / maxK);
      const svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, height: H, 'aria-hidden': 'true' });
      svg.append(s('line', { x1: pad, x2: W - pad, y1: y, y2: y, 'stroke-width': 4, 'stroke-linecap': 'round', style: 'stroke: var(--grid)' }));
      [6, 12, 18, 24].forEach((hh) => {
        const t = s('text', { x: x(hh), y: H - 4, 'text-anchor': 'middle', style: 'fill: var(--muted); font-size: 11px' });
        t.textContent = hh + 'h';
        svg.append(t);
      });
      const ahora = horaDecimal();
      svg.append(s('line', { x1: x(ahora), x2: x(ahora), y1: 14, y2: y + 26, 'stroke-width': 2, 'stroke-dasharray': '3 3', style: 'stroke: var(--fg)' }));
      const ta = s('text', { x: x(ahora), y: 10, 'text-anchor': 'middle', style: 'fill: var(--fg); font-size: 11px; font-weight: 600' });
      ta.textContent = 'ahora';
      svg.append(ta);
      const tip = h('div', { class: 'tip', hidden: true });
      comidas.forEach((c) => {
        const d = new Date(c.t);
        const hx = x(horaDecimal(d));
        const g = s('g', { style: 'cursor: pointer', tabindex: '0' });
        g.append(s('circle', { cx: hx, cy: y, r: radio(c.kcal), style: 'fill: color-mix(in srgb, var(--c1) 28%, var(--panel)); stroke: var(--c1)', 'stroke-width': 2 }));
        const ic = s('text', { x: hx, y: y + 5, 'text-anchor': 'middle', style: 'font-size: 14px' });
        ic.textContent = c.icono || tipoDe(c.tipo).icono;
        g.append(ic);
        const mostrar = () => {
          tip.replaceChildren(h('b', { text: tipoDe(c.tipo).nombre + ' · ' + horaTexto(d) + ' · ' + n0(c.kcal) + ' kcal' }), h('span', { text: c.nombre }));
          tip.hidden = false;
          tip.style.left = Math.max(0, Math.min(hx - 110, W - 220)) + 'px';
          tip.style.top = y + 30 + 'px';
        };
        g.addEventListener('pointerenter', mostrar);
        g.addEventListener('focus', mostrar);
        g.addEventListener('click', mostrar);
        g.addEventListener('pointerleave', () => { tip.hidden = true; });
        g.addEventListener('blur', () => { tip.hidden = true; });
        svg.append(g);
      });
      box.append(svg, tip);
    };
    requestAnimationFrame(dibujar);
    return box;
  }

  function sugeridos(r) {
    const faltaProt = r.metaProt - r.proteina;
    let caben = ALIMENTOS.filter((a) => a.tipo !== 'libre' && a.kcal <= r.faltan);
    caben.sort(faltaProt >= 20 ? (x, y) => y.prot - x.prot : (x, y) => x.kcal - y.kcal);
    caben = caben.slice(0, 6);
    const libres = ALIMENTOS.filter((a) => a.tipo === 'libre');
    const lista = caben.concat(libres);
    const tonos = { comida: 'var(--c1)', picoteo: 'var(--c2)', bebida: 'var(--c4)', libre: 'var(--c3)' };
    const grid = h('div', { class: 'foods' });
    lista.forEach((a) => {
      const tono = tonos[a.tipo] || 'var(--c1)';
      grid.append(
        h('button', { class: 'food', type: 'button', style: 'background:color-mix(in srgb, ' + tono + ' 14%, var(--panel));border-color:color-mix(in srgb, ' + tono + ' 35%, transparent)', onclick: () => abrirAgregar(a) },
          h('span', { class: 'fi', text: a.icono || '🍴' }),
          h('span', { class: 'fn', text: a.nombre }),
          h('span', { class: 'fp', text: a.porcion }),
          h('span', { class: 'fk' },
            h('span', { class: 'tag', text: n0(a.kcal) + ' kcal' }),
            a.prot >= 5 ? h('span', { class: 'tag', text: n0(a.prot) + ' g prot' }) : null
          )
        )
      );
    });
    return h('section', { id: 'sugeridos' },
      h('h2', { class: 'h2', text: r.faltan > 0 ? '🍽️ Te caben hoy' : '🥒 Si te da hambre, casi sin calorías' }),
      grid
    );
  }

  function semana() {
    const dias = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      dias.push(d);
    }
    const datos = dias.map((d) => ({ d, r: resumen(claveDia(d)) }));
    const max = Math.max(1, ...datos.map((x) => Math.max(x.r.consumidas, x.r.limite)));
    const fmt = new Intl.DateTimeFormat('es-CL', { weekday: 'short' });
    const wrap = h('div', { class: 'week', role: 'img', 'aria-label': 'Calorías de los últimos 7 días frente a tu límite' });
    datos.forEach(({ d, r }) => {
      const e = r.consumidas > r.limite ? 'pasado' : r.consumidas > r.limite * 0.95 ? 'sobre' : 'ok';
      const alto = r.consumidas ? Math.max(3, (r.consumidas / max) * 100) : 3;
      wrap.append(
        h('div', { class: 'day', title: n0(r.consumidas) + ' de ' + n0(r.limite) + ' kcal' },
          h('span', { text: r.consumidas ? n0(r.consumidas) : '' }),
          h('div', { class: 'col', style: 'height:' + alto + '%;background:' + (r.consumidas ? colorEstado(e) : 'var(--grid)') }),
          h('span', { text: fmt.format(d).replace('.', '') })
        )
      );
    });
    return h('section', { class: 'card', id: 'semana' },
      h('h2', { class: 'h2', text: '📊 Tu semana' }),
      wrap,
      h('p', { class: 'cap', style: 'margin-top:8px', text: 'Verde: dentro del límite. Amarillo: muy cerca. Rojo: pasado.' })
    );
  }

  // ---------- Energía gastada (Garmin) ----------
  function tarjetaEnergia(d, r) {
    const ej = d.ejercicio;
    const card = h('section', { class: 'card', id: 'energia' }, h('h2', { class: 'h2', text: '🔥 Energía gastada hoy' }));
    if (ej && r.activas > 0) {
      card.append(
        h('span', { class: 'v' }, n0(r.activas), h('small', { text: ' kcal en ejercicio' })),
        h('p', { class: 'cap', style: 'margin-top:6px', text: ej.fuente && ej.fuente !== 'manual' ? 'Importado desde ' + (NOMBRES_FUENTE[ej.fuente] || 'un archivo') + (ej.actividades && ej.actividades.length ? ': ' + ej.actividades.map((a) => a.nombre + (a.estimado ? ' (estimado por kJ)' : '')).join(', ') : '') : 'Anotado a mano' })
      );
      if (!S.perfil.sumar_ejercicio) card.append(h('p', { class: 'cap', text: 'No se suma a tu límite. Puedes cambiarlo en Ajustes.' }));
    } else {
      card.append(h('p', { class: 'cap', style: 'font-size:15px', text: 'Anota lo que gastaste entrenando, o tráelo desde Garmin, Strava, TrainingPeaks, tu Apple Watch o Samsung Health.' }));
    }
    card.append(
      h('div', { class: 'row', style: 'margin-top:12px' },
        h('button', { class: 'btn soft', type: 'button', onclick: abrirEnergia }, '✍️ Anotar'),
        h('button', { class: 'btn soft', type: 'button', onclick: abrirImportar }, '⌚ Importar')
      ),
      bloqueStrava()
    );
    return card;
  }

  function abrirEnergia() {
    const d = diaSiExiste(claveDia());
    const inp = h('input', { class: 'in big-in', type: 'text', autocomplete: 'off', inputmode: 'numeric', min: '0', max: '8000', placeholder: '350', value: activasDe(d) || '' });
    const msg = h('p', { class: 'cap msg-bad', hidden: true });
    abrirHoja('Energía gastada hoy',
      h('p', { class: 'cap', style: 'font-size:15px', text: 'Escribe tus calorías activas de hoy. Las ves en Garmin Connect (“Calorías activas”), en la app Salud del iPhone o Fitness del Apple Watch (“Energía activa”), o en Samsung Health (“Calorías de actividad”).' }),
      h('label', { class: 'f' }, 'Calorías activas (kcal)', inp),
      h('button', { class: 'btn soft wide', type: 'button', onclick: async () => {
        try {
          const txt = await navigator.clipboard.readText();
          const v = numeroDeTexto(txt);
          if (v == null) { msg.textContent = 'Lo copiado no trae un número de calorías.'; msg.hidden = false; return; }
          inp.value = String(v);
          msg.hidden = true;
        } catch (e) {
          msg.textContent = 'No pude leer lo copiado. Mantén el dedo sobre el campo y elige Pegar.'; msg.hidden = false;
        }
      } }, '📋 Pegar lo que copió el atajo'),
      msg,
      h('div', { class: 'row' },
        activasDe(d) ? h('button', { class: 'btn danger', type: 'button', onclick: () => { dia().ejercicio = null; guardar(); cerrarHoja(); render(); } }, 'Quitar') : null,
        h('button', { class: 'btn green', style: 'flex:1', type: 'button', onclick: () => {
          const v = numero(inp.value);
          if (v == null || v < 0 || v > 8000) { msg.textContent = 'Escribe un número entre 0 y 8.000.'; msg.hidden = false; return; }
          dia().ejercicio = { activas: Math.round(v), fuente: 'manual', actividades: [] };
          guardar();
          cerrarHoja();
          render();
          aviso('Guardé ' + n0(v) + ' kcal de ejercicio.');
        } }, 'Guardar')
      )
    );
    setTimeout(() => inp.focus(), 50);
  }

  // Saca el primer número de un texto como "412,5 kcal" o "1.234 kcal".
  function numeroDeTexto(txt) {
    const m = String(txt || '').match(/\d{1,3}(?:[.,]\d{3})+(?![\d])|\d+(?:[.,]\d+)?/);
    if (!m) return null;
    const v = numeroGarmin(m[0]);
    return v != null && v >= 0 && v <= 8000 ? Math.round(v) : null;
  }

  function normalizar(t) {
    return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^\ufeff/, '').trim();
  }
  function partirCSV(texto) {
    const primera = texto.split(/\r?\n/)[0] || '';
    const sep = (primera.match(/;/g) || []).length > (primera.match(/,/g) || []).length ? ';' : (primera.match(/\t/g) || []).length > (primera.match(/,/g) || []).length ? '\t' : ',';
    const filas = [];
    let fila = [], campo = '', comillas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (comillas) {
        if (c === '"') {
          if (texto[i + 1] === '"') { campo += '"'; i++; } else comillas = false;
        } else campo += c;
      } else if (c === '"') comillas = true;
      else if (c === sep) { fila.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && texto[i + 1] === '\n') i++;
        fila.push(campo); filas.push(fila); fila = []; campo = '';
      } else campo += c;
    }
    if (campo || fila.length) { fila.push(campo); filas.push(fila); }
    return filas.filter((f) => f.some((x) => String(x).trim() !== ''));
  }
  const NOMBRES_FUENTE = { strava_api: 'Strava', garmin: 'Garmin', strava: 'Strava', trainingpeaks: 'TrainingPeaks', samsung: 'Samsung Health', iphone: 'Salud del iPhone', archivo: 'un archivo' };

  function abrirImportar() {
    const file = h('input', { type: 'file', accept: '.csv,.tcx,text/csv,text/plain,application/xml,text/xml', multiple: true, hidden: true });
    const msg = h('p', { class: 'cap' });
    file.addEventListener('change', async () => {
      const archivos = Array.from(file.files || []);
      if (!archivos.length) return;
      const textos = [];
      try {
        for (const f of archivos.slice(0, 50)) textos.push({ nombre: f.name || '', texto: await f.text() });
      } catch (e) {
        msg.className = 'cap msg-bad'; msg.textContent = 'No pude leer el archivo.';
        return;
      }
      const res = importarArchivos(textos);
      if (res.error) { msg.className = 'cap msg-bad'; msg.textContent = res.error; return; }
      guardar();
      cerrarHoja();
      render();
      aviso('Importé ' + res.actividades + (res.actividades === 1 ? ' actividad' : ' actividades') + ' de ' + NOMBRES_FUENTE[res.fuente] + ' (' + res.dias + (res.dias === 1 ? ' día).' : ' días).'));
    });
    const pasos = (titulo, items) => h('details', { class: 'card', style: 'padding:14px' },
      h('summary', { style: 'font-weight:600;font-size:15px', text: titulo }),
      h('ol', { class: 'cap', style: 'font-size:14px;padding-left:20px;margin:10px 0 0;display:flex;flex-direction:column;gap:6px' }, items.map((t) => h('li', { text: t })))
    );
    abrirHoja('Traer tu gasto de energía',
      h('p', { class: 'cap', style: 'font-size:15px', text: 'Garmin, Strava, TrainingPeaks, Apple y Samsung no dejan que una página como MiRob se conecte directo a tu cuenta o a tu reloj. Lo que sí funciona es descargar tus actividades y elegir el archivo aquí, o copiar el número con un atajo. MiRob suma las calorías de cada día.' }),
      pasos('⌚ Garmin Connect', [
        'Entra a connect.garmin.com desde el navegador (en el teléfono, pide la versión de escritorio).',
        'Ve a Actividades › Todas las actividades y toca “Exportar CSV”.',
        'Vuelve aquí y elige ese archivo.'
      ]),
      pasos('🟧 Strava', [
        ...(stravaDisponible() ? ['Lo más fácil: toca “Conectar con Strava” en la tarjeta Energía gastada. Se conecta una sola vez y se actualiza solo.'] : []),
        'En strava.com, ve a Ajustes › Mi cuenta › Descargar tu cuenta › Comenzar, y pide la descarga.',
        'Strava te manda un correo con un archivo .zip; puede tardar unas horas.',
        'Abre el .zip y elige aquí el archivo activities.csv.',
        'Para una sola actividad: ábrela en strava.com, agrega /export_tcx al final de la dirección y elige aquí ese archivo .tcx (solo actividades con GPS).'
      ]),
      pasos('🔵 TrainingPeaks', [
        'En trainingpeaks.com, toca tu nombre › Settings › Export Data.',
        'Elige “Workout Summary”, un período de hasta 12 meses, y toca Export.',
        'Elige aquí ese archivo .csv. Si un entrenamiento no trae calorías, MiRob usa su energía en kJ como estimación (sirve sobre todo en bicicleta con potenciómetro).'
      ]),
      pasos('🍎 Apple Watch y Salud del iPhone', [
        'Una página web no puede leer la app Salud, pero un atajo sí. Abre la app Atajos y crea un atajo nuevo.',
        'Agrega la acción “Buscar muestras de salud”: tipo “Energía activa”, con fecha de inicio “hoy”.',
        'Agrega “Calcular estadísticas” y elige “Suma”. Después agrega “Copiar al portapapeles”.',
        'Ponle de nombre “MiRob energía”. Cuando lo uses, abre MiRob, toca Energía gastada › Anotar › Pegar, y Guardar.',
        'Los nombres de las acciones pueden variar un poco según tu versión de iOS.'
      ]),
      pasos('🤖 Samsung Health y Android', [
        'Una página web no puede leer Health Connect ni Samsung Health directamente.',
        'Lo más rápido: mira “Calorías de actividad” en Samsung Health y anótalas con Energía gastada › Anotar.',
        'Para traer varios días: en Samsung Health toca ⋮ › Ajustes › Descargar datos personales. Los archivos quedan en Mis archivos › Descargas › Samsung Health.',
        'Elige aquí el archivo que tiene “calories_burned” en el nombre.'
      ]),
      h('details', { class: 'card', style: 'padding:14px' },
        h('summary', { style: 'font-weight:600;font-size:15px', text: '🟢 athletedata' }),
        h('p', { class: 'cap', style: 'font-size:14px;margin:10px 0 0' },
          'athletedata junta en una cuenta tus datos de Garmin, TrainingPeaks y otras apps, y los conecta con asistentes como Claude. Es un servicio pagado con prueba gratis. MiRob todavía no puede leer tu cuenta de athletedata directamente. Para crear una cuenta, entra a ',
          h('a', { href: 'https://www.athletedata.health/', target: '_blank', rel: 'noopener' }, 'athletedata.health'),
          '.')
      ),
      h('button', { class: 'btn green wide', type: 'button', onclick: () => file.click() }, '📄 Elegir archivo (.csv o .tcx)'),
      file,
      msg,
      h('p', { class: 'cap', text: 'Si importas un día que ya tenía ejercicio, ese día se reemplaza por lo del archivo. También puedes anotar a mano tus “Calorías activas”.' })
    );
  }

  function numeroGarmin(txt) {
    const t = String(txt || '').trim();
    if (!t || t === '--') return null;
    if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, ''));
    const v = Number(t.replace(',', '.'));
    return isFinite(v) ? v : null;
  }
  const MESES = { jan: 1, ene: 1, feb: 2, mar: 3, apr: 4, abr: 4, may: 5, jun: 6, jul: 7, aug: 8, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dec: 12, dic: 12 };
  function fechaGarmin(txt) {
    const t = String(txt || '').trim();
    let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
    if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    const n = normalizar(t);
    m = n.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/); // Dec 24, 2026
    if (m && MESES[m[1]]) return m[3] + '-' + String(MESES[m[1]]).padStart(2, '0') + '-' + m[2].padStart(2, '0');
    m = n.match(/^(\d{1,2})\s+(?:de\s+)?([a-z]{3})[a-z]*\.?\s+(?:de\s+)?(\d{4})/); // 24 dic 2026
    if (m && MESES[m[2]]) return m[3] + '-' + String(MESES[m[2]]).padStart(2, '0') + '-' + m[1].padStart(2, '0');
    return null;
  }
  function detectarFuente(cab) {
    if (cab.includes('workoutday')) return 'trainingpeaks';
    if (cab.some((c) => /^(activity id|id de actividad)$/.test(c))) return 'strava';
    if (cab.some((c) => /^(favorito|favorite)$/.test(c))) return 'garmin';
    return 'archivo';
  }
  function leerCSVActividades(texto) {
    let filas = partirCSV(texto);
    // Samsung Health pone una línea con el nombre del archivo antes de los encabezados.
    if (filas.length > 2 && filas[0].length <= 3 && filas[1].length > filas[0].length) filas = filas.slice(1);
    if (filas.length < 2) return { error: 'El archivo está vacío o no es un archivo de actividades.' };
    const cab = filas[0].map(normalizar);
    if (cab.some((c) => /calories_burned|active_calorie/.test(c))) return leerSamsung(filas, cab);
    const fuente = detectarFuente(cab);
    const buscar = (pruebas) => {
      for (const p of pruebas) {
        const i = cab.findIndex((c) => p.test(c));
        if (i >= 0) return i;
      }
      return -1;
    };
    const iFecha = buscar([/^workoutday$/, /^fecha$/, /^date$/, /^activity date$/, /^fecha de la actividad$/, /^start time$/, /^hora de inicio$/, /fecha/, /date/]);
    const iKcal = buscar([/^calorias$/, /^calories$/, /^kcal$/, /^calorias \(kcal\)$/, /calori/]);
    const iKj = buscar([/^energy$/, /^energia$/, /^energy \(kj\)$/, /kilojoule/]);
    const iNombre = buscar([/^title$/, /^titulo$/, /^activity name$/, /^nombre de la actividad$/, /^nombre$/, /^workouttype$/, /^tipo de actividad$/, /^activity type$/]);
    if (iFecha < 0 || (iKcal < 0 && iKj < 0)) return { error: 'No encontré las columnas de fecha y calorías. Revisa que sea el archivo de actividades de Garmin, Strava o TrainingPeaks.' };
    const actividades = [];
    filas.slice(1).forEach((f) => {
      const fecha = fechaGarmin(f[iFecha]);
      let kcal = iKcal >= 0 ? numeroGarmin(f[iKcal]) : null;
      let estimado = false;
      if ((kcal == null || kcal <= 0) && iKj >= 0) {
        const kj = numeroGarmin(f[iKj]);
        if (kj != null && kj > 0) { kcal = kj; estimado = true; } // en bicicleta, 1 kJ de trabajo ≈ 1 kcal gastada
      }
      if (!fecha || kcal == null || kcal <= 0 || kcal > 15000) return;
      actividades.push({ fecha, nombre: (iNombre >= 0 ? String(f[iNombre] || '').trim() : '') || 'Actividad', kcal, estimado });
    });
    return { fuente, actividades };
  }
  function leerSamsung(filas, cab) {
    const iKcal = cab.findIndex((c) => /active_calorie$/.test(c));
    const iFecha = ['day_time', 'start_time', 'create_time'].map((n) => cab.findIndex((c) => c === n || c.endsWith('.' + n))).find((i) => i >= 0);
    if (iKcal < 0 || iFecha == null) return { error: 'Este archivo de Samsung Health no trae calorías de actividad. Elige el que tiene “calories_burned” en el nombre.' };
    const porDia = {};
    filas.slice(1).forEach((f) => {
      const crudo = String(f[iFecha] || '').trim();
      const n = Number(crudo);
      const fecha = /^\d{11,}$/.test(crudo) && isFinite(n) ? claveDia(new Date(n)) : fechaGarmin(crudo);
      const kcal = numeroGarmin(f[iKcal]);
      if (!fecha || kcal == null || kcal <= 0 || kcal > 15000) return;
      porDia[fecha] = Math.max(porDia[fecha] || 0, kcal); // un total por día: se usa el mayor
    });
    const actividades = Object.keys(porDia).map((fecha) => ({ fecha, nombre: 'Calorías de actividad', kcal: porDia[fecha], estimado: false }));
    return { fuente: 'samsung', actividades };
  }

  function leerTCX(texto) {
    let doc;
    try {
      doc = new DOMParser().parseFromString(texto, 'application/xml');
    } catch (e) {
      return { error: 'No pude leer el archivo .tcx.' };
    }
    if (!doc || doc.getElementsByTagName('parsererror').length) return { error: 'No pude leer el archivo .tcx.' };
    const porNombre = (el, nombre) => Array.from(el.getElementsByTagName('*')).filter((n) => n.localName === nombre);
    const actividades = [];
    porNombre(doc, 'Activity').forEach((act) => {
      const vueltas = porNombre(act, 'Lap');
      let kcal = 0;
      vueltas.forEach((v) => {
        const c = Array.from(v.children).find((n) => n.localName === 'Calories');
        kcal += c ? Number(c.textContent) || 0 : 0;
      });
      const idEl = Array.from(act.children).find((n) => n.localName === 'Id');
      const inicio = (idEl && idEl.textContent) || (vueltas[0] && vueltas[0].getAttribute('StartTime')) || '';
      const d = new Date(inicio.trim());
      if (!kcal || isNaN(d.getTime())) return;
      const deporte = act.getAttribute('Sport') || 'Actividad';
      const nombres = { Running: 'Carrera', Biking: 'Bicicleta', Other: 'Actividad' };
      actividades.push({ fecha: claveDia(d), nombre: nombres[deporte] || deporte, kcal, estimado: false });
    });
    if (!actividades.length) return { error: 'El archivo .tcx no trae calorías.' };
    const t = texto.slice(0, 4000).toLowerCase();
    return { fuente: t.includes('strava') ? 'strava' : t.includes('garmin') ? 'garmin' : t.includes('trainingpeaks') ? 'trainingpeaks' : 'archivo', actividades };
  }
  function importarArchivos(lista) {
    let todas = [], fuente = null, error = null;
    lista.forEach(({ nombre, texto }) => {
      const esTCX = /\.tcx$/i.test(nombre) || /<TrainingCenterDatabase/i.test(texto.slice(0, 2000));
      const r = esTCX ? leerTCX(texto) : leerCSVActividades(texto);
      if (r.error) { error = error || r.error; return; }
      todas = todas.concat(r.actividades);
      fuente = fuente && fuente !== r.fuente ? 'archivo' : r.fuente;
    });
    if (!todas.length) return { error: error || 'Los archivos no traen actividades con calorías.' };
    const porDia = {};
    todas.forEach((a) => {
      if (!porDia[a.fecha]) porDia[a.fecha] = { activas: 0, actividades: [] };
      porDia[a.fecha].activas += a.kcal;
      porDia[a.fecha].actividades.push({ nombre: a.nombre.slice(0, 60), kcal: Math.round(a.kcal), estimado: a.estimado });
    });
    const fechas = Object.keys(porDia);
    fechas.forEach((fe) => {
      if (!S.dias[fe]) S.dias[fe] = { comidas: [], ejercicio: null };
      S.dias[fe].ejercicio = { activas: Math.round(porDia[fe].activas), fuente: fuente || 'archivo', actividades: porDia[fe].actividades };
    });
    return { actividades: todas.length, dias: fechas.length, fuente: fuente || 'archivo' };
  }
  function importarGarminCSV(texto) {
    return importarArchivos([{ nombre: 'actividades.csv', texto }]);
  }

  // ---------- Strava conectado (una sola vez) ----------
  const CONFIG = window.MIROB_CONFIG || {};
  const SERVIDOR_STRAVA = String(CONFIG.stravaServidor || '').replace(/\/+$/, '');
  const stravaDisponible = () => /^https:\/\//.test(SERVIDOR_STRAVA);
  const stravaConectado = () => !!(S.strava && S.strava.refresh_token);
  let sincronizando = false;

  function conectarStrava() {
    if (!stravaDisponible()) return;
    location.href = SERVIDOR_STRAVA + '/auth/start';
  }

  function leerVueltaDeStrava() {
    const m = location.hash.match(/^#strava=([A-Za-z0-9_-]+)$/);
    if (!m) return;
    history.replaceState(null, '', location.pathname + location.search);
    let d = null;
    try {
      const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
      const txt = typeof TextDecoder === 'function' ? new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))) : decodeURIComponent(escape(bin));
      d = JSON.parse(txt);
    } catch (e) { d = null; }
    if (!d || d.error || !d.refresh_token) {
      const textos = { rechazado: 'No se conectó Strava porque no diste permiso.', permisos: 'Para leer tus calorías, MiRob necesita permiso para ver tus actividades.' };
      setTimeout(() => aviso((d && textos[d.error]) || 'No se pudo conectar Strava. Inténtalo de nuevo.'), 300);
      return;
    }
    S.strava = { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Number(d.expires_at) || 0, nombre: String(d.nombre || '').slice(0, 40), ultimaSync: 0 };
    guardar();
    setTimeout(() => aviso('Strava conectado. Traigo tus calorías…'), 300);
  }

  async function postServidor(ruta, cuerpo) {
    const r = await fetch(SERVIDOR_STRAVA + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    let datos = null;
    try { datos = await r.json(); } catch (e) { datos = null; }
    return { status: r.status, ok: r.ok, datos: datos || {} };
  }

  function desconectadoPorStrava() {
    S.strava = null;
    guardar();
    render();
    aviso('Strava se desconectó. Vuelve a conectarlo cuando quieras.');
  }

  async function tokenStrava() {
    const st = S.strava;
    if (st.access_token && st.expires_at - 120 > Date.now() / 1000) return st.access_token;
    const r = await postServidor('/token/refresh', { refresh_token: st.refresh_token });
    if (r.status === 401) { desconectadoPorStrava(); return null; }
    if (!r.ok || !r.datos.access_token) throw new Error('refresh');
    Object.assign(S.strava, { access_token: r.datos.access_token, refresh_token: r.datos.refresh_token || st.refresh_token, expires_at: Number(r.datos.expires_at) || 0 });
    guardar();
    return S.strava.access_token;
  }

  async function sincronizarStrava(forzar) {
    if (!stravaDisponible() || !stravaConectado() || sincronizando) return;
    if (!forzar && Date.now() - (S.strava.ultimaSync || 0) < 30 * 60 * 1000) return;
    sincronizando = true;
    try {
      const token = await tokenStrava();
      if (!token) return;
      const primera = !S.strava.ultimaSync;
      const desde = new Date();
      desde.setHours(0, 0, 0, 0);
      desde.setDate(desde.getDate() - (primera ? 7 : 1));
      const r = await postServidor('/calorias', { access_token: token, after: Math.floor(desde.getTime() / 1000) });
      if (r.status === 401) { desconectadoPorStrava(); return; }
      if (r.status === 429) { if (forzar) aviso('Strava pidió esperar un rato. Inténtalo más tarde.'); return; }
      if (!r.ok) throw new Error('calorias');
      const porDia = {};
      (r.datos.actividades || []).forEach((a) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(a.fecha) || !(a.kcal > 0)) return;
        if (!porDia[a.fecha]) porDia[a.fecha] = { activas: 0, actividades: [] };
        porDia[a.fecha].activas += a.kcal;
        porDia[a.fecha].actividades.push({ nombre: String(a.nombre || 'Actividad').slice(0, 60), kcal: Math.round(a.kcal), estimado: !!a.estimado });
      });
      Object.keys(porDia).forEach((fe) => {
        if (!S.dias[fe]) S.dias[fe] = { comidas: [], ejercicio: null };
        const actual = S.dias[fe].ejercicio;
        // No pisa lo que anotaste a mano o importaste de otra app.
        if (actual && actual.fuente !== 'strava_api') return;
        S.dias[fe].ejercicio = { activas: Math.round(porDia[fe].activas), fuente: 'strava_api', actividades: porDia[fe].actividades };
      });
      S.strava.ultimaSync = Date.now();
      guardar();
      if (document.getElementById('sheet').hidden && !borrador) render();
      if (forzar) aviso('Calorías de Strava al día.');
    } catch (e) {
      if (forzar) aviso('No pude hablar con Strava ahora. Revisa tu conexión.');
    } finally {
      sincronizando = false;
    }
  }

  async function desconectarStrava() {
    if (!window.confirm('¿Desconectar Strava de MiRob? Las calorías ya traídas se quedan.')) return;
    const token = S.strava && S.strava.access_token;
    S.strava = null;
    guardar();
    render();
    if (token && stravaDisponible()) { try { await postServidor('/auth/revoke', { access_token: token }); } catch (e) { /* nada */ } }
    aviso('Strava desconectado.');
  }

  function bloqueStrava() {
    if (!stravaDisponible()) return null;
    if (!stravaConectado()) {
      return h('button', { class: 'btn wide strava-btn', type: 'button', onclick: conectarStrava }, 'Conectar con Strava');
    }
    return h('div', { class: 'row', style: 'margin-top:10px' },
      h('span', { class: 'cap', style: 'flex:1', text: '🟧 Strava conectado' + (S.strava.nombre ? ' (' + S.strava.nombre + ')' : '') + '. Se actualiza al abrir MiRob.' }),
      h('button', { class: 'btn soft', type: 'button', onclick: () => sincronizarStrava(true) }, 'Actualizar')
    );
  }

  // ---------- Anotar comida ----------
  function abrirAgregar(preElegido) {
    let tipo = tipoPorHora(horaDecimal());
    let elegido = preElegido || null;
    let cantidad = 1;
    let modoOtro = false;
    let prefill = null; // datos que trajo el análisis de una foto
    let foto = null; // { url, estado: 'cargando' | 'error', error }
    let chat = null; // { texto, estado: 'escribiendo' | 'cargando' | 'error', error }

    const cuerpo = h('div', { style: 'display:flex;flex-direction:column;gap:14px' });
    const pintar = () => {
      cuerpo.replaceChildren();
      const segTipo = h('div', { class: 'seg', role: 'group', 'aria-label': 'Tipo de comida' },
        TIPOS.map((t) => h('button', { type: 'button', 'aria-pressed': String(tipo === t.id), onclick: () => { tipo = t.id; pintar(); } }, t.icono + ' ' + t.nombre))
      );
      cuerpo.append(segTipo);

      if (modoOtro) {
        const nom = h('input', { class: 'in', type: 'text', maxlength: '60', placeholder: 'Ej: Sándwich de pollo' });
        const kc = h('input', { class: 'in big-in', type: 'text', autocomplete: 'off', inputmode: 'numeric', min: '0', max: '5000', placeholder: '350' });
        const pr = h('input', { class: 'in', type: 'text', autocomplete: 'off', inputmode: 'numeric', min: '0', max: '300', placeholder: '0' });
        const msg = h('p', { class: 'cap msg-bad', hidden: true });
        if (prefill) {
          nom.value = prefill.nombre || '';
          kc.value = prefill.kcal != null ? String(Math.round(prefill.kcal)) : '';
          pr.value = prefill.prot != null ? String(Math.round(prefill.prot)) : '';
          cuerpo.append(tarjetaResultadoFoto(prefill));
        }
        cuerpo.append(
          h('label', { class: 'f' }, '¿Qué comiste?', nom),
          h('div', { class: 'grid2' }, h('label', { class: 'f' }, 'Calorías', kc), h('label', { class: 'f' }, 'Proteína (g)', pr)),
          msg,
          h('div', { class: 'row' },
            h('button', { class: 'btn soft', type: 'button', onclick: () => { modoOtro = false; prefill = null; pintar(); } }, 'Volver a la lista'),
            h('button', { class: 'btn green', style: 'flex:1', type: 'button', onclick: () => {
              const n = nom.value.trim(), k = numero(kc.value), p = numero(pr.value);
              if (!n) { msg.textContent = 'Escribe qué comiste.'; msg.hidden = false; return; }
              if (k == null || k < 0 || k > 5000) { msg.textContent = 'Escribe las calorías, entre 0 y 5.000.'; msg.hidden = false; return; }
              if (p != null && (p < 0 || p > 300)) { msg.textContent = 'La proteína tiene que estar entre 0 y 300 g.'; msg.hidden = false; return; }
              agregarComida({ nombre: n.slice(0, 60), kcal: Math.round(k), prot: p ? Math.round(p) : 0, tipo, icono: prefill ? (prefill.url ? '📷' : '💬') : tipoDe(tipo).icono });
            } }, 'Agregar')
          )
        );
        if (!prefill) setTimeout(() => nom.focus(), 50);
        return;
      }

      if (chat) {
        const area = h('textarea', { class: 'in', rows: '4', maxlength: '1500', placeholder: 'Ej: almorcé una cazuela de vacuno con una marraqueta y una bebida zero', 'aria-label': 'Lo que comiste' });
        area.value = chat.texto || '';
        const cargando = chat.estado === 'cargando';
        if (cargando) area.disabled = true;
        cuerpo.append(
          h('p', { class: 'cap', style: 'font-size:15px', text: '💬 Cuéntale a Gemini qué comiste, con tus palabras, y calcula las calorías por ti.' }),
          area,
          cargando ? h('p', { class: 'cap', style: 'font-size:15px;text-align:center', text: '🔎 Gemini está calculando…' }) : null,
          chat.estado === 'error' ? h('p', { class: 'cap msg-bad', style: 'font-size:15px', text: chat.error || 'No se pudo hacer el cálculo.' }) : null,
          h('div', { class: 'row' },
            h('button', { class: 'btn soft', type: 'button', disabled: cargando, onclick: () => { chat = null; pintar(); } }, 'Volver a la lista'),
            chat.clave ? h('button', { class: 'btn soft', type: 'button', onclick: () => abrirConfigGemini(() => abrirAgregar()) }, '🔑 Cambiar clave') : null,
            h('button', { class: 'btn green', style: 'flex:1', type: 'button', disabled: cargando, onclick: async () => {
              const txt = area.value.trim();
              if (txt.length < 3) { chat = { texto: txt, estado: 'error', error: 'Escribe qué comiste.' }; pintar(); return; }
              chat = { texto: txt, estado: 'cargando' };
              pintar();
              try {
                const r = await analizarTextoGemini(txt);
                chat = null;
                prefill = r;
                modoOtro = true;
                pintar();
              } catch (e) {
                chat = { texto: txt, estado: 'error', error: e && e.message ? e.message : 'No se pudo hacer el cálculo.', clave: !!(e && e.clave) };
                pintar();
              }
            } }, 'Calcular')
          )
        );
        if (!cargando) setTimeout(() => area.focus(), 50);
        return;
      }

      if (foto) {
        const caja = h('div', { class: 'photo-box' });
        if (foto.url) caja.append(h('img', { src: foto.url, alt: 'Tu foto' }));
        cuerpo.append(caja);
        if (foto.estado === 'cargando') {
          cuerpo.append(h('p', { class: 'cap', style: 'font-size:15px;text-align:center', text: '🔎 Gemini está mirando tu foto…' }));
        } else {
          cuerpo.append(h('p', { class: 'cap msg-bad', style: 'font-size:15px', text: foto.error || 'No se pudo analizar la foto.' }));
          cuerpo.append(h('div', { class: 'row' },
            h('button', { class: 'btn soft', type: 'button', onclick: () => { foto = null; pintar(); } }, 'Volver a la lista'),
            foto.clave ? h('button', { class: 'btn soft', type: 'button', onclick: () => abrirConfigGemini(() => abrirAgregar()) }, '🔑 Cambiar clave') : null,
            h('button', { class: 'btn green', style: 'flex:1', type: 'button', onclick: tomarFoto }, '📷 Otra foto')
          ));
        }
        return;
      }

      if (elegido) {
        const kcal = Math.round(elegido.kcal * cantidad);
        const prot = Math.round(elegido.prot * cantidad);
        cuerpo.append(
          h('div', { class: 'item', 'aria-pressed': 'true', role: 'group' },
            h('span', { style: 'font-size:26px', text: elegido.icono || '🍴' }),
            h('div', { class: 'mt' },
              h('div', { class: 'mn', text: elegido.nombre }),
              h('div', { class: 'mm', text: elegido.porcion })
            ),
            h('button', { class: 'del', type: 'button', 'aria-label': 'Elegir otro', onclick: () => { elegido = null; cantidad = 1; pintar(); } }, '✕')
          ),
          h('div', { style: 'display:flex;flex-direction:column;gap:6px;font-size:14px;font-weight:500' }, 'Cantidad',
            h('div', { class: 'seg', role: 'group', 'aria-label': 'Cantidad' },
              [[0.5, '½'], [1, '1'], [1.5, '1½'], [2, '2'], [3, '3']].map(([v, t]) =>
                h('button', { type: 'button', 'aria-pressed': String(cantidad === v), onclick: () => { cantidad = v; pintar(); } }, t + (v === 1 ? ' porción' : '')))
            )
          ),
          h('button', { class: 'btn green wide', type: 'button', onclick: () => {
            const nombre = (cantidad !== 1 ? (cantidad === 0.5 ? '½ ' : String(cantidad).replace('.', ',') + ' × ') : '') + elegido.nombre;
            agregarComida({ nombre, kcal, prot, tipo, icono: elegido.icono || tipoDe(tipo).icono });
          } }, 'Agregar ' + n0(kcal) + ' kcal')
        );
        return;
      }

      const buscar = h('input', { class: 'in', type: 'search', placeholder: 'Buscar alimento', 'aria-label': 'Buscar alimento' });
      const lista = h('div', { class: 'list' });
      const filtrar = () => {
        const q = normalizar(buscar.value);
        lista.replaceChildren();
        const res = ALIMENTOS.filter((a) => !q || normalizar(a.nombre).includes(q));
        res.forEach((a) => {
          lista.append(
            h('button', { class: 'item', type: 'button', onclick: () => { elegido = a; cantidad = 1; pintar(); } },
              h('span', { style: 'font-size:24px', text: a.icono || '🍴' }),
              h('div', { class: 'mt' }, h('div', { class: 'mn', text: a.nombre }), h('div', { class: 'mm', text: a.porcion })),
              h('span', { class: 'mk', style: 'font-size:14px;font-weight:600;white-space:nowrap', text: n0(a.kcal) + ' kcal' })
            )
          );
        });
        if (!res.length) lista.append(h('p', { class: 'cap', text: 'No está en la lista. Usa “Otro alimento” para escribirlo tú.' }));
      };
      buscar.addEventListener('input', filtrar);
      filtrar();
      cuerpo.append(
        buscar,
        h('div', { class: 'grid2' },
          h('button', { class: 'btn green', type: 'button', onclick: tomarFoto }, '📷 Foto'),
          h('button', { class: 'btn green', type: 'button', onclick: () => {
            if (!claveGemini()) { abrirConfigGemini(() => abrirAgregar()); return; }
            chat = { texto: '', estado: 'escribiendo' };
            pintar();
          } }, '💬 Escribe qué comiste')
        ),
        h('button', { class: 'btn soft wide', type: 'button', onclick: () => { modoOtro = true; prefill = null; pintar(); } }, '✍️ Otro alimento (escribir calorías)'),
        lista
      );
    };
    function tomarFoto() {
      if (!claveGemini()) {
        abrirConfigGemini(() => abrirAgregar());
        return;
      }
      elegirImagen(async (archivo) => {
        let img;
        try {
          img = await prepararImagen(archivo);
        } catch (e) {
          foto = { url: null, estado: 'error', error: 'No pude abrir esa imagen. Prueba con otra foto.' };
          pintar();
          return;
        }
        foto = { url: img.url, estado: 'cargando' };
        pintar();
        try {
          const r = await analizarFotoGemini(img);
          foto = null;
          prefill = Object.assign({ url: img.url }, r);
          modoOtro = true;
          pintar();
        } catch (e) {
          foto = { url: img.url, estado: 'error', error: e && e.message ? e.message : 'No se pudo analizar la foto.', clave: !!(e && e.clave) };
          pintar();
        }
      });
    }

    pintar();
    abrirHoja('Anotar comida', cuerpo);
  }

  // ---------- Foto de la comida con Gemini ----------
  // Cada persona usa su propia clave de Gemini, guardada solo en su teléfono.
  // La foto va directo del teléfono a Google; MiRob no tiene servidor.
  const MODELO_GEMINI = 'gemini-3.8-flash';
  const MODELOS_RESPALDO = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'];

  function claveGemini() {
    return S.gemini && S.gemini.clave ? String(S.gemini.clave) : '';
  }

  function abrirConfigGemini(alListo) {
    const g = S.gemini || {};
    const clave = h('input', { class: 'in', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'Pega aquí tu clave', 'aria-label': 'Clave de Gemini' });
    clave.value = g.clave || '';
    const modelo = h('input', { class: 'in', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: MODELO_GEMINI, 'aria-label': 'Modelo de Gemini' });
    modelo.value = g.modelo || '';
    const msg = h('p', { class: 'cap msg-bad', hidden: true });
    abrirHoja('Calcular comida con Gemini',
      h('p', { class: 'cap', style: 'font-size:15px', text: 'Para reconocer la comida de una foto o de lo que escribes, MiRob usa Gemini de Google. Necesitas tu propia clave, que es gratis:' }),
      h('ol', { class: 'cap', style: 'font-size:15px;padding-left:20px;margin:0;display:flex;flex-direction:column;gap:6px' },
        h('li', {}, 'Entra a ', h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener' }, 'Google AI Studio'), ' con tu cuenta de Google.'),
        h('li', { text: 'Toca “Create API key” (Crear clave de API).' }),
        h('li', { text: 'Copia la clave y pégala aquí.' })
      ),
      h('label', { class: 'f' }, 'Tu clave de Gemini', clave),
      h('details', { class: 'cap' },
        h('summary', { text: 'Opciones avanzadas' }),
        h('label', { class: 'f', style: 'margin-top:8px' }, 'Modelo (déjalo vacío si no sabes)', modelo)
      ),
      msg,
      h('p', { class: 'cap', text: '🔒 La clave queda guardada solo en este teléfono y no entra en los respaldos. Cada foto o texto se envía directo a Google para analizarlo. Con la clave gratuita, Google puede usarlos para mejorar sus productos y hay un límite de usos por día.' }),
      h('div', { class: 'row' },
        g.clave ? h('button', { class: 'btn danger', type: 'button', onclick: () => { S.gemini = null; guardar(); cerrarHoja(); aviso('Quité tu clave de Gemini.'); } }, 'Quitar clave') : null,
        h('button', { class: 'btn green', style: 'flex:1', type: 'button', onclick: () => {
          const c = clave.value.trim();
          if (c.length < 20 || /\s/.test(c)) { msg.textContent = 'Esa clave no parece completa. Cópiala de nuevo desde Google AI Studio.'; msg.hidden = false; return; }
          S.gemini = { clave: c, modelo: modelo.value.trim().replace(/[^a-zA-Z0-9.\-]/g, '') };
          guardar();
          cerrarHoja();
          aviso('Clave guardada. Ya puedes usar fotos y texto.');
          if (alListo) setTimeout(alListo, 60);
        } }, 'Guardar clave')
      )
    );
  }

  function elegirImagen(cb) {
    const inp = h('input', { type: 'file', accept: 'image/*', hidden: true });
    inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0];
      inp.remove();
      if (f) cb(f);
    });
    document.body.append(inp);
    inp.click();
  }

  function leerComoDataURL(archivo) {
    return new Promise((ok, mal) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result || ''));
      r.onerror = () => mal(new Error('lectura'));
      r.readAsDataURL(archivo);
    });
  }

  // Achica la foto (máx. 1024 px) para que viaje rápido y gaste menos.
  async function prepararImagen(archivo) {
    const original = await leerComoDataURL(archivo);
    if (!/^data:image\//.test(original)) throw new Error('no es imagen');
    let url = original;
    try {
      const im = await new Promise((ok, mal) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = () => mal(new Error('imagen'));
        i.src = original;
      });
      const lado = Math.max(im.naturalWidth || im.width, im.naturalHeight || im.height);
      const esc = lado > 1024 ? 1024 / lado : 1;
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round((im.naturalWidth || im.width) * esc));
      cv.height = Math.max(1, Math.round((im.naturalHeight || im.height) * esc));
      const ctx = cv.getContext('2d');
      if (ctx) {
        ctx.drawImage(im, 0, 0, cv.width, cv.height);
        const chica = cv.toDataURL('image/jpeg', 0.82);
        if (/^data:image\/jpeg;base64,/.test(chica) && chica.length > 100) url = chica;
      }
    } catch (e) { /* se usa la original */ }
    const m = url.match(/^data:([^;]+);base64,(.*)$/);
    if (!m) throw new Error('formato');
    if (m[2].length > 15 * 1024 * 1024) throw new Error('muy grande');
    return { url, mime: m[1], base64: m[2] };
  }

  function errorGemini(texto, esClave) {
    const e = new Error(texto);
    e.clave = !!esClave;
    return e;
  }

  const PROMPT_FOTO = [
    'Eres nutricionista. Mira la foto y reconoce la comida o bebida que se ve, con la porción que aparece en la foto.',
    'Estima las calorías (kcal) y la proteína (g) de toda esa porción. Si hay varios alimentos, súmalos.',
    'Usa nombres en español de Chile cuando corresponda (por ejemplo: marraqueta, palta, porotos, once).',
    'Si la foto no muestra comida, usa es_comida = false.',
    'Responde solo con JSON con esta forma:',
    '{"es_comida": true, "nombre": "nombre corto del plato", "porcion": "porción estimada, por ejemplo 1 plato de 300 g", "kcal": 450, "proteina_g": 25, "confianza": "alta|media|baja", "alimentos": [{"nombre": "...", "porcion": "...", "kcal": 0, "proteina_g": 0}], "nota": "una frase corta con lo que podría cambiar el cálculo"}'
  ].join('\n');

  function leerJSON(texto) {
    const limpio = String(texto || '').replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
    try { return JSON.parse(limpio); } catch (e) { /* sigue */ }
    const a = limpio.indexOf('{'), b = limpio.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(limpio.slice(a, b + 1));
    throw new Error('json');
  }

  function analizarFotoGemini(img) {
    return consultarGemini([{ inline_data: { mime_type: img.mime, data: img.base64 } }, { text: PROMPT_FOTO }]);
  }

  const PROMPT_TEXTO = [
    'Eres nutricionista. La persona te cuenta con sus palabras lo que comió o bebió.',
    'Reconoce cada alimento y su porción. Si no dice la porción, usa una porción normal para un adulto en Chile y dila.',
    'Estima las calorías (kcal) y la proteína (g) de cada alimento y el total. Entiende palabras chilenas (marraqueta, hallulla, once, completo, sopaipilla, palta, porotos, chorrillana, etc.).',
    'Si el texto no habla de comida o bebida, usa es_comida = false.',
    'Responde solo con JSON con esta forma:',
    '{"es_comida": true, "nombre": "nombre corto de todo lo que comió", "porcion": "resumen de las porciones", "kcal": 450, "proteina_g": 25, "confianza": "alta|media|baja", "alimentos": [{"nombre": "...", "porcion": "...", "kcal": 0, "proteina_g": 0}], "nota": "una frase corta con lo que podría cambiar el cálculo"}',
    '',
    'Lo que comió:'
  ].join('\n');

  function analizarTextoGemini(texto) {
    return consultarGemini([{ text: PROMPT_TEXTO + '\n' + String(texto).slice(0, 1500) }]);
  }

  async function consultarGemini(partesPedido) {
    const clave = claveGemini();
    if (!clave) throw errorGemini('Falta tu clave de Gemini.', true);
    const elegido = S.gemini && S.gemini.modelo ? S.gemini.modelo : MODELO_GEMINI;
    const modelos = [elegido].concat(MODELOS_RESPALDO.filter((m) => m !== elegido));
    const cuerpo = JSON.stringify({
      contents: [{ parts: partesPedido }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
    });
    let ultimo = null;
    for (const modelo of modelos) {
      let res;
      try {
        res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelo) + ':generateContent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave },
          body: cuerpo
        });
      } catch (e) {
        throw errorGemini('No hay conexión a internet, o Google no respondió. Inténtalo de nuevo.');
      }
      let datos = null;
      try { datos = await res.json(); } catch (e) { datos = null; }
      if (res.status === 404) { ultimo = errorGemini('Ese modelo de Gemini no está disponible.'); continue; }
      if (res.status === 400 && datos && datos.error && /api key/i.test(datos.error.message || '')) throw errorGemini('Google no aceptó tu clave. Revisa que la copiaste completa.', true);
      if (res.status === 401 || res.status === 403) throw errorGemini('Google no aceptó tu clave. Revisa que la copiaste completa o crea una nueva.', true);
      if (res.status === 429) throw errorGemini('Llegaste al límite de usos de tu clave por ahora. Prueba más tarde o anota la comida a mano.');
      if (!res.ok) throw errorGemini('Google respondió con un error (' + res.status + '). Inténtalo de nuevo en un rato.');
      const partes = datos && datos.candidates && datos.candidates[0] && datos.candidates[0].content && datos.candidates[0].content.parts;
      const texto = (partes || []).filter((x) => x && typeof x.text === 'string' && !x.thought).map((x) => x.text).join('');
      if (!texto) throw errorGemini('Gemini no pudo hacer el cálculo. Prueba de nuevo o anótalo a mano.');
      let r;
      try { r = leerJSON(texto); } catch (e) { throw errorGemini('No entendí la respuesta de Gemini. Prueba de nuevo.'); }
      if (r.es_comida === false) throw errorGemini('Gemini no reconoció comida ahí. Prueba de nuevo.');
      const kcal = Number(r.kcal);
      if (!isFinite(kcal) || kcal < 0 || kcal > 5000) throw errorGemini('Gemini no pudo estimar las calorías. Anótala a mano.');
      const prot = Number(r.proteina_g);
      return {
        nombre: String(r.nombre || 'Comida').slice(0, 60),
        porcion: String(r.porcion || '').slice(0, 80),
        kcal: Math.round(kcal),
        prot: isFinite(prot) && prot >= 0 && prot <= 300 ? Math.round(prot) : 0,
        confianza: ['alta', 'media', 'baja'].includes(r.confianza) ? r.confianza : 'media',
        alimentos: (Array.isArray(r.alimentos) ? r.alimentos : []).slice(0, 8).map((a) => ({
          nombre: String((a && a.nombre) || '').slice(0, 60),
          porcion: String((a && a.porcion) || '').slice(0, 60),
          kcal: Math.round(Number(a && a.kcal) || 0)
        })).filter((a) => a.nombre),
        nota: String(r.nota || '').slice(0, 200)
      };
    }
    throw ultimo || errorGemini('No se pudo hacer el cálculo.');
  }

  function tarjetaResultadoFoto(r) {
    return h('div', { class: 'suggest' },
      h('div', { class: 'row', style: 'flex-wrap:nowrap;align-items:flex-start' },
        r.url ? h('img', { src: r.url, alt: '', style: 'width:72px;height:72px;object-fit:cover;border-radius:12px;flex:0 0 auto' }) : null,
        h('div', { style: 'min-width:0' },
          h('div', { style: 'font-weight:600', text: (r.url ? '📷 ' : '💬 ') + r.nombre }),
          r.porcion ? h('div', { class: 'cap', text: r.porcion }) : null,
          h('div', { class: 'cap', text: 'Estimación de Gemini · confianza ' + r.confianza })
        )
      ),
      r.alimentos && r.alimentos.length > 1
        ? h('ul', { class: 'cap', style: 'margin:0;padding-left:18px' }, r.alimentos.map((a) => h('li', { text: a.nombre + (a.porcion ? ' (' + a.porcion + ')' : '') + ' · ' + n0(a.kcal) + ' kcal' })))
        : null,
      r.nota ? h('p', { class: 'cap', text: r.nota }) : null,
      h('p', { class: 'cap', text: 'Revisa los números y cámbialos si algo no calza antes de agregar.' })
    );
  }

  function agregarComida(c) {
    dia().comidas.push(Object.assign({ id: id(), t: new Date().toISOString() }, c));
    if (guardar()) {
      cerrarHoja();
      render();
      aviso('Anotado: ' + c.nombre + ' (' + n0(c.kcal) + ' kcal)');
    }
  }
  function borrarComida(k, cid) {
    const d = S.dias[k];
    if (!d) return;
    const c = d.comidas.find((x) => x.id === cid);
    if (!c || !window.confirm('¿Borrar “' + c.nombre + '”?')) return;
    d.comidas = d.comidas.filter((x) => x.id !== cid);
    guardar();
    render();
  }

  // ---------- Peso ----------
  function anotarPeso(kg, mostrar) {
    const k = claveDia();
    S.pesos = S.pesos.filter((p) => p.fecha !== k);
    S.pesos.push({ fecha: k, kg });
    S.pesos.sort((a, b) => a.fecha.localeCompare(b.fecha));
    if (S.perfil) S.perfil.peso_kg = kg;
    if (mostrar) aviso('Guardé ' + n1(kg) + ' kg hoy.');
  }
  function abrirPeso() {
    const inp = h('input', { class: 'in big-in', type: 'text', autocomplete: 'off', inputmode: 'decimal', step: '0.1', min: '30', max: '300', placeholder: n1(S.perfil.peso_kg) });
    const msg = h('p', { class: 'cap msg-bad', hidden: true });
    const ult = S.pesos.slice(-5).reverse();
    abrirHoja('Anota tu peso de hoy',
      h('label', { class: 'f' }, 'Peso (kg)', inp),
      msg,
      h('button', { class: 'btn green wide', type: 'button', onclick: () => {
        const v = numero(inp.value);
        if (!v || v < 30 || v > 300) { msg.textContent = 'Escribe tu peso en kilos, por ejemplo 71,8.'; msg.hidden = false; return; }
        anotarPeso(Math.round(v * 10) / 10, true);
        guardar();
        cerrarHoja();
        render();
      } }, 'Guardar'),
      ult.length ? h('div', { class: 'list' }, ult.map((p) => h('div', { class: 'meal' }, h('div', { class: 'mt' }, h('div', { class: 'mn', text: p.fecha.split('-').reverse().join('-') })), h('span', { class: 'mk', text: n1(p.kg) + ' kg' })))) : null
    );
    setTimeout(() => inp.focus(), 50);
  }

  // ---------- Ajustes ----------
  function abrirAjustes() {
    const p = S.perfil;
    const sumar = h('input', { type: 'checkbox' });
    sumar.checked = !!p.sumar_ejercicio;
    sumar.addEventListener('change', () => { p.sumar_ejercicio = sumar.checked; guardar(); render(); });
    const archivo = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
    archivo.addEventListener('change', () => {
      const f = archivo.files && archivo.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const d = JSON.parse(String(r.result || ''));
          if (!d || typeof d !== 'object' || !d.perfil || !d.dias) throw new Error('formato');
          if (!window.confirm('Esto reemplaza todo lo que tienes en este teléfono por el respaldo. ¿Seguir?')) return;
          S = Object.assign(vacio(), { perfil: d.perfil, dias: d.dias, pesos: Array.isArray(d.pesos) ? d.pesos : [], avisoInicio: true, gemini: S.gemini || null, strava: S.strava || null });
          guardar();
          cerrarHoja();
          render();
          aviso('Respaldo cargado.');
        } catch (e) {
          aviso('Ese archivo no es un respaldo de MiRob.');
        }
      };
      r.readAsText(f);
    });
    abrirHoja('Ajustes',
      h('div', { class: 'card', style: 'display:flex;flex-direction:column;gap:6px' },
        h('span', { class: 'k', text: 'Tu límite' }),
        h('span', { class: 'v' }, n0(p.meta_kcal), h('small', { text: ' kcal al día · ' + n0(p.meta_prot_g) + ' g de proteína' })),
        h('p', { class: 'cap', text: (p.genero === 'mujer' ? 'Mujer' : p.genero === 'hombre' ? 'Hombre' : 'Sin género indicado') + ' · ' + n0(p.estatura_cm) + ' cm · ' + n1(p.peso_kg) + ' kg' + (p.peso_meta_kg ? ' · meta ' + n1(p.peso_meta_kg) + ' kg' : '') })
      ),
      h('button', { class: 'btn soft wide', type: 'button', onclick: () => { cerrarHoja(); empezarBienvenida(true); } }, '✏️ Cambiar mis datos y mi límite'),
      h('label', { class: 'switch card' }, h('span', {}, 'Sumar a mi límite las calorías del ejercicio'), sumar),
      stravaDisponible() && stravaConectado()
        ? h('button', { class: 'btn soft wide', type: 'button', onclick: () => { cerrarHoja(); desconectarStrava(); } }, '🟧 Desconectar Strava')
        : null,
      h('button', { class: 'btn soft wide', type: 'button', onclick: () => { cerrarHoja(); abrirConfigGemini(); } }, claveGemini() ? '✨ Gemini (fotos y texto): clave guardada' : '✨ Activar Gemini para fotos y texto'),
      h('div', { class: 'links' },
        h('button', { class: 'btn soft wide', type: 'button', onclick: exportar }, '💾 Guardar un respaldo'),
        h('button', { class: 'btn soft wide', type: 'button', onclick: () => archivo.click() }, '📂 Cargar un respaldo'),
        archivo,
        h('button', { class: 'btn danger wide', type: 'button', onclick: () => {
          if (!window.confirm('Se borran tu perfil, tus comidas y tus pesos de este teléfono. No se puede deshacer. ¿Borrar todo?')) return;
          S = vacio();
          try { localStorage.removeItem(KEY); } catch (e) { /* nada */ }
          cerrarHoja();
          empezarBienvenida(false);
        } }, '🗑️ Borrar todos mis datos')
      ),
      h('p', { class: 'cap', text: 'MiRob no envía tus datos a ninguna parte, salvo las fotos o textos que tú mandes a Gemini. Si conectas Strava, MiRob le pide tus actividades para traer las calorías. Si borras los datos de Safari o cambias de teléfono, usa un respaldo para no perderlos.' })
    );
  }

  function exportar() {
    const blob = new Blob([JSON.stringify({ app: 'MiRob', version: 1, exportado: new Date().toISOString(), perfil: S.perfil, dias: S.dias, pesos: S.pesos }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: 'mirob-respaldo-' + claveDia() + '.json' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // ---------- Instalar en el inicio ----------
  function esStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }
  function tarjetaInstalar() {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return h('section', { class: 'card', id: 'instalar', style: 'display:flex;gap:12px;align-items:flex-start' },
      h('span', { style: 'font-size:26px', text: '📲' }),
      h('div', { style: 'flex:1' },
        h('p', { style: 'margin:0 0 4px;font-weight:600', text: 'Deja MiRob en tu pantalla de inicio' }),
        h('p', { class: 'cap', text: ios ? 'En Safari, toca Compartir y luego “Agregar a inicio”.' : 'En el menú del navegador, toca “Instalar app” o “Agregar a la pantalla principal”.' })
      ),
      h('button', { class: 'del', type: 'button', 'aria-label': 'Cerrar aviso', onclick: () => { S.avisoInicio = true; guardar(); render(); } }, '✕')
    );
  }

  // ---------- Hoja inferior ----------
  let focoAntes = null;
  function abrirHoja(titulo, ...contenido) {
    const sh = document.getElementById('sheet');
    document.getElementById('sheet-title').textContent = titulo;
    const body = document.getElementById('sheet-body');
    body.replaceChildren(...contenido.flat().filter(Boolean));
    focoAntes = document.activeElement;
    sh.hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function cerrarHoja() {
    const sh = document.getElementById('sheet');
    sh.hidden = true;
    document.getElementById('sheet-body').replaceChildren();
    document.body.style.overflow = '';
    if (focoAntes && focoAntes.focus) try { focoAntes.focus(); } catch (e) { /* nada */ }
  }
  document.getElementById('sheet').addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) cerrarHoja();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !document.getElementById('sheet').hidden) cerrarHoja();
  });

  // ---------- Dibujo ----------
  function render() {
    const root = document.getElementById('app');
    root.replaceChildren();
    if (!S.perfil && !borrador) empezarBienvenida(false, true);
    if (borrador) pantallaBienvenida(root);
    else pantallaInicio(root);
  }

  let ultimoDia = claveDia();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      S = cargar();
      if (claveDia() !== ultimoDia) ultimoDia = claveDia();
      if (document.getElementById('sheet').hidden) render();
    }
  });
  let anchoAntes = window.innerWidth;
  window.addEventListener('resize', () => {
    if (Math.abs(window.innerWidth - anchoAntes) > 40 && document.getElementById('sheet').hidden && !borrador) {
      anchoAntes = window.innerWidth;
      render();
    }
  });
  setInterval(() => { if (document.visibilityState === 'visible' && document.getElementById('sheet').hidden && !borrador) render(); }, 5 * 60 * 1000);

  // Un atajo puede abrir MiRob con ?activas=350 para anotar la energía de hoy.
  (function desdeEnlace() {
    try {
      const u = new URL(location.href);
      const v = numeroDeTexto(u.searchParams.get('activas'));
      if (v == null) return;
      u.searchParams.delete('activas');
      history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
      if (!S.perfil) return;
      dia().ejercicio = { activas: v, fuente: 'iphone', actividades: [] };
      guardar();
      setTimeout(() => aviso('Guardé ' + n0(v) + ' kcal de ejercicio de hoy.'), 300);
    } catch (e) { /* nada */ }
  })();

  leerVueltaDeStrava();
  render();
  sincronizarStrava(false);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizarStrava(false); });

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  // Para pruebas.
  window.__mirob = { sincronizarStrava, numeroDeTexto, importarGarminCSV, importarArchivos, fechaGarmin, sugerirMeta, resumen, analizarFotoGemini, analizarTextoGemini, leerJSON, estado: () => S };
})();
