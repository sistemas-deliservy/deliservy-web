/*
 * EL PANEL DEL COMERCIO — «Buscar o ir a…» y los atajos de teclado (11-dic-2026).
 *
 * Ctrl K (⌘ K en el Mac) o «/» abren la paleta: se escribe lo que se busca y Enter. Encuentra:
 *  - las secciones y sus partes («horario», «calendario», «pagar la flota»), también por palabras sueltas
 *    («plata» → Billetera, «ventas de ayer» → el historial de ayer), sin tildes y en español o en inglés;
 *  - un pedido por su número («2601» o «#2601»), y una orden de flota;
 *  - los productos de la tienda por su nombre (→ editarlo);
 *  - acciones: cambiar de tienda, el tema claro u oscuro, el idioma, los avisos, el sonido, la pantalla encendida,
 *    instalar el panel, salir;
 *  - y si la tienda tiene flota, «Pedirle a Alisa: …» con lo escrito (se lo deja listo en el chat, sin mandarlo).
 * Lo último que se usó sale primero. Las flechas mueven, Enter abre, Esc cierra.
 *
 * Atajos: «g» y una letra va a una sección (g h = Hoy, g p = Pedidos…), «?» enseña la lista. No hacen nada mientras se
 * escribe en un campo ni con una ventana abierta (salvo Ctrl K).
 */
(function (raiz) {
  'use strict';

  var C = raiz.Comercio;
  var documento = raiz.document;
  var h = C.h, dato = C.dato, ico = C.ico;
  var CLAVE_RECIENTES = 'deliservy_comercio_recientes';
  var esMac = /Mac|iPhone|iPad|iPod/.test((raiz.navigator && (raiz.navigator.platform || raiz.navigator.userAgent)) || '');
  var TECLA = esMac ? '⌘' : 'Ctrl';

  // Las palabras con las que también se encuentra cada sección (sin tildes; en español y en inglés).
  var PALABRAS = {
    hoy: 'inicio resumen principal today home dashboard',
    pedidos: 'ordenes comandas ventas orders sales',
    productos: 'catalogo menu articulos precios inventario products catalog items prices',
    vendedores: 'vendedores externos afiliados revendedores comision sellers affiliates resellers',
    billetera: 'dinero saldo retirar retiro plata cobros bolivares facturas wallet money balance withdraw payout invoices',
    flota: 'motorizado moto delivery repartidor envio mensajero fleet rider courier driver',
    estadisticas: 'ventas graficas numeros reportes opiniones calificaciones analitica stats sales reports charts reviews ratings analytics',
    plan: 'membresia premium deluxe comision cobro plan membership fee',
    tienda: 'datos rif ubicacion logo configuracion store settings profile',
  };
  // g + letra → sección.
  var ATAJOS = { h: 'hoy', p: 'pedidos', r: 'productos', v: 'vendedores', b: 'billetera', f: 'flota', e: 'estadisticas', m: 'plan', t: 'tienda' };

  function norm(t) { return C.sinTildes(t).replace(/[^a-z0-9#ñ ]+/g, ' ').replace(/\s+/g, ' ').trim(); }

  // ── Lo que se puede hacer ──────────────────────────────────────────────────

  function ir(hash) { return function () { C.ir(hash); }; }

  /** Las entradas fijas (según la cuenta, la tienda y lo que deja el navegador). */
  function entradasFijas(ctx) {
    var r = [];
    var vis = C.seccionesVisibles ? C.seccionesVisibles() : [];
    var ve = function (id) { return vis.indexOf(id) >= 0; };
    var hoy = C.diaCaracas();
    var add = function (id, grupo, texto, icono, hacer, palabras, extra) {
      r.push(Object.assign({ id: id, grupo: grupo, texto: texto, icono: icono, hacer: hacer, palabras: palabras || '' }, extra || {}));
    };
    vis.forEach(function (id) {
      var s = C.secciones[id];
      add('ir-' + id, 'Ir a', s.titulo, s.icono, ir('#' + id), PALABRAS[id], { peso: 4 });
    });
    if (ve('pedidos')) {
      add('pedidos-historial', 'Ir a', 'Historial de pedidos', 'pedidos', ir('#pedidos/historial'), 'historial pasados history past');
      add('pedidos-calendario', 'Ir a', 'Calendario de pedidos', 'calendario', ir('#pedidos/calendario'), 'calendario mes dias calendar');
      if (C.verHistorial) {
        add('pedidos-hoy', 'Ir a', 'Pedidos de hoy', 'pedidos', function () { C.verHistorial('dia', hoy); }, 'hoy ventas vendido today sales');
        add('pedidos-ayer', 'Ir a', 'Pedidos de ayer', 'pedidos', function () { C.verHistorial('dia', C.sumarDias(hoy, -1)); }, 'ayer ventas vendido yesterday sales');
        add('pedidos-semana', 'Ir a', 'Pedidos de esta semana', 'pedidos', function () { C.verHistorial('semana', hoy); }, 'semana ventas week sales');
        add('pedidos-mes', 'Ir a', 'Pedidos de este mes', 'pedidos', function () { C.verHistorial('mes', hoy); }, 'mes ventas month sales');
      }
    }
    if (ve('productos') && ctx.puede('productos')) add('producto-nuevo', 'Acciones', 'Agregar producto', 'agregar', ir('#productos/nuevo'), 'nuevo crear anadir subir add new create product');
    if (ve('estadisticas')) add('opiniones', 'Ir a', 'Opiniones sin responder', 'chat', ir('#estadisticas/opiniones'), 'opiniones resenas responder comentarios reviews reply comments');
    if (ve('flota') && ctx.tienda && ctx.tienda.flota) {
      if (ctx.puede('flota_pedir')) {
        add('flota-pedir', 'Acciones', 'Pedir motorizado', 'moto', ir('#flota/pedir'), 'pedir motorizado envio llevar delivery order rider send');
        add('flota-alisa', 'Acciones', 'Pedir motorizado con Alisa', 'chat', ir('#flota/pedir/alisa'), 'alisa chat asistente ia assistant ai');
      }
      if (ctx.esDueno) add('flota-pagar', 'Acciones', 'Pagar la flota', 'billetera', ir('#flota/pagar'), 'pagar deuda saldo pay debt');
    }
    if (ve('tienda')) {
      add('tienda-horario', 'Ir a', 'Horario de la tienda', 'reloj', ir('#tienda/horario'), 'horario abrir cerrar hours open close schedule');
      add('tienda-imagenes', 'Ir a', 'Imágenes de la tienda', 'foto', ir('#tienda/imagenes'), 'imagenes logo portada fotos images cover photos');
      add('tienda-trabajadores', 'Ir a', 'Trabajadores', 'personas', ir('#tienda/trabajadores'), 'trabajadores cajero empleados equipo staff cashier team employees');
    }
    (ctx.tiendas || []).forEach(function (t) {
      if (!ctx.tienda || t.storeId === ctx.tienda.storeId) return;
      add('tienda-' + t.storeId, 'Tiendas', 'Cambiar a ', 'tienda', function () { if (C.elegirTienda) C.elegirTienda(t.storeId); }, 'cambiar tienda sucursal switch store branch', { dato: t.nombre });
    });
    // Ajustes de este equipo.
    var A = C.ajustes;
    if (A) add('ajustes', 'Ajustes', 'Ajustes', 'ajustes', function () { A.abrir(); }, 'ajustes preferencias configuracion settings preferences');
    var tema = C.tema ? C.tema.actual() : 'auto';
    if (C.tema) {
      if (tema !== 'oscuro') add('tema-oscuro', 'Ajustes', 'Tema oscuro', 'luna', function () { C.tema.poner('oscuro'); C.avisar('Tema oscuro'); }, 'oscuro noche negro tema dark mode night theme');
      if (tema !== 'claro') add('tema-claro', 'Ajustes', 'Tema claro', 'sol', function () { C.tema.poner('claro'); C.avisar('Tema claro'); }, 'claro dia blanco tema light mode day theme');
      if (tema !== 'auto') add('tema-auto', 'Ajustes', 'Tema automático (el del equipo)', 'pantalla', function () { C.tema.poner('auto'); C.avisar('Tema automático'); }, 'automatico sistema tema auto system theme');
    }
    if (C.cambiarIdioma) add('idioma', 'Ajustes', C.idioma() === 'en' ? 'Cambiar a español' : 'Cambiar a inglés (English)', 'info', C.cambiarIdioma, 'idioma ingles espanol english spanish language');
    if (C.activarAvisos && 'Notification' in raiz && raiz.Notification.permission === 'default') add('avisos', 'Ajustes', 'Activar avisos de pedidos nuevos', 'campana', C.activarAvisos, 'avisos notificaciones alertas notifications alerts');
    if (C.probarSonido) add('sonido', 'Ajustes', 'Probar el sonido de pedidos', 'sonido', C.probarSonido, 'sonido tono timbre audio volumen sound test');
    if (A && A.puedePantalla()) {
      add('pantalla', 'Ajustes', A.pantallaEncendida() ? 'Dejar que la pantalla se apague' : 'Mantener la pantalla encendida', 'pantalla',
        function () { A.ponerPantalla(!A.pantallaEncendida()); }, 'pantalla encendida dormir bloqueo tablet screen awake wake lock');
    }
    if (A && A.puedeVoz()) {
      add('voz', 'Ajustes', A.vozActiva() ? 'Dejar de leer los pedidos en voz alta' : 'Leer en voz alta los pedidos nuevos', 'sonido',
        function () { A.ponerVoz(!A.vozActiva()); }, 'voz leer hablar cocina voice read aloud speak kitchen');
    }
    if (A && A.puedeInstalar()) add('instalar', 'Ajustes', 'Instalar el panel como app', 'descargar', function () { A.instalar(); }, 'instalar app aplicacion escritorio inicio install pwa desktop');
    if (!C.esTactil()) add('atajos', 'Ajustes', 'Atajos de teclado', 'teclado', mostrarAtajos, 'atajos teclas teclado shortcuts keyboard keys');
    if (C.salir) add('salir', 'Ajustes', 'Salir', 'salir', C.salir, 'salir cerrar sesion logout sign out');
    return r;
  }

  /** Lo que depende de lo escrito: un número de pedido y «Pedirle a Alisa». */
  function entradasDe(ctx, q) {
    var r = [];
    var vis = C.seccionesVisibles ? C.seccionesVisibles() : [];
    var m = /^#?\s*(\d{1,9})$/.exec(q.trim());
    if (m) {
      var n = String(Number(m[1]));
      if (vis.indexOf('pedidos') >= 0) r.push({ id: 'pedido-' + n, grupo: 'Pedido', texto: 'Abrir el pedido #' + n, icono: 'pedidos', hacer: ir('#pedidos/' + n), forzado: 1000 });
      if (vis.indexOf('flota') >= 0 && ctx.tienda && ctx.tienda.flota) r.push({ id: 'orden-' + n, grupo: 'Pedido', texto: 'Abrir la orden de flota #' + n, icono: 'moto', hacer: ir('#flota/pedido/' + n), forzado: 900 });
    }
    var limpio = q.trim();
    if (limpio.length >= 6 && !m && vis.indexOf('flota') >= 0 && ctx.tienda && ctx.tienda.flota && ctx.puede('flota_pedir')) {
      r.push({
        id: 'alisa-texto', grupo: 'Alisa', texto: 'Pedirle a Alisa: ', dato: '«' + limpio.slice(0, 120) + '»', icono: 'chat', forzado: 1,
        hacer: function () { C.alisaPendiente = limpio.slice(0, 500); C.ir('#flota/pedir/alisa'); },
      });
    }
    return r;
  }

  function entradasDeProductos(lista, q) {
    var tokens = norm(q).split(' ').filter(Boolean);
    if (!tokens.length || !Array.isArray(lista)) return [];
    return lista.map(function (p) {
      var nombre = String(p.nombre || p.name || '');
      var hay = norm(nombre);
      var ok = tokens.every(function (t) { return hay.indexOf(t) >= 0; });
      if (!ok) return null;
      var precio = C.num(p.precio != null ? p.precio : p.price);
      var agotado = p.disponible === false || p.availability === false;
      return { id: 'producto-' + p.id, grupo: 'Producto', texto: '', dato: nombre, detalle: [C.dolares(precio), agotado ? ' · ' : null, agotado ? 'Agotado' : null], icono: 'productos', hacer: ir('#productos/' + p.id), forzado: hay.indexOf(tokens[0]) === 0 ? 70 : 50 };
    }).filter(Boolean).slice(0, 6);
  }

  /** Cuánto se parece una entrada a lo escrito (0 = nada). Cada palabra escrita tiene que aparecer. */
  function puntaje(e, tokens) {
    if (e.forzado != null) return e.forzado;
    if (!tokens.length) return 1;
    if (!e._hay) {
      var visible = (e.texto || '') + ' ' + (e.dato || '');
      e._texto = norm(visible);
      e._hay = e._texto + ' ' + norm(C.traducir ? C.traducir(e.texto || '') : '') + ' ' + norm(e.palabras || '');
      e._palabras = e._hay.split(' ');
    }
    var total = 0;
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i], mejor = 0;
      if (e._texto.indexOf(t) === 0) mejor = 100;
      for (var k = 0; k < e._palabras.length && mejor < 60; k++) if (e._palabras[k].indexOf(t) === 0) mejor = Math.max(mejor, 60 - Math.min(30, k));
      if (!mejor && e._hay.indexOf(t) >= 0) mejor = 15;
      if (!mejor) return 0;
      total += mejor;
    }
    return total + (e.peso || 0);
  }

  // ── Lo último que se usó ───────────────────────────────────────────────────

  function recientes() { var v = C.almacen.leer(CLAVE_RECIENTES); return Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string'; }) : []; }
  function recordar(id) {
    if (!/^(ir-|pedidos-|tienda-|flota-|producto-nuevo|opiniones|ajustes|tema-|pantalla|voz)/.test(id)) return;
    var l = recientes().filter(function (x) { return x !== id; });
    l.unshift(id);
    C.almacen.guardar(CLAVE_RECIENTES, l.slice(0, 5));
  }

  // ── La paleta ──────────────────────────────────────────────────────────────

  var abierta = null;

  function abrirPaleta(inicial) {
    var ctx = C.ctx;
    if (!ctx || !ctx.cuenta || !ctx.tienda) return;
    if (abierta) { try { abierta.input.focus(); } catch (_) { /* nada */ } return; }
    C.cerrarDialogos();
    var fijas = entradasFijas(ctx);
    var productos = null;
    var input = h('input', {
      class: 'campo paleta-q', id: 'paleta-q', type: 'search', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'go',
      role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'paleta-lista', 'aria-autocomplete': 'list',
      placeholder: C.segunIdioma('Busca una sección, un pedido, un producto…', 'Search a section, an order, a product…'), 'aria-label': 'Buscar o ir a…',
    });
    var lista = h('ul', { class: 'paleta-lista', id: 'paleta-lista', role: 'listbox', 'aria-label': 'Resultados' });
    var vistas = [];
    var activa = 0;
    var pie = C.esTactil() ? null : h('div', { class: 'paleta-pie', 'aria-hidden': 'true' },
      h('span', null, h('kbd', null, '↑'), h('kbd', null, '↓'), ' ', h('span', null, 'para moverte')),
      h('span', null, h('kbd', null, 'Enter'), ' ', h('span', null, 'para abrir')),
      h('span', null, h('kbd', null, 'Esc'), ' ', h('span', null, 'para cerrar')));
    var d = C.abrirDialogo({
      titulo: 'Buscar o ir a…', cuerpo: [h('div', { class: 'paleta-buscar' }, ico('buscar'), input), lista, pie],
      alCerrar: function () { abierta = null; },
    });
    d.caja.classList.add('paleta');
    abierta = { dialogo: d, input: input };

    var marcar = function (i) {
      if (!vistas.length) { input.removeAttribute('aria-activedescendant'); return; }
      activa = (i + vistas.length) % vistas.length;
      Array.prototype.forEach.call(lista.querySelectorAll('[role="option"]'), function (li) {
        var si = Number(li.getAttribute('data-i')) === activa;
        li.setAttribute('aria-selected', String(si));
        if (si) { input.setAttribute('aria-activedescendant', li.id); if (li.scrollIntoView) li.scrollIntoView({ block: 'nearest' }); }
      });
    };
    var hacer = function (i) {
      var e = vistas[i];
      if (!e) return;
      recordar(e.id);
      d.cerrar();
      setTimeout(function () { try { e.hacer(); } catch (err) { if (raiz.console) raiz.console.error(err); } }, 0);
    };
    var pintar = function () {
      var q = input.value || '';
      var tokens = norm(q).split(' ').filter(Boolean);
      var todas = entradasDe(ctx, q).concat(fijas, entradasDeProductos(productos, q));
      var grupos = null;
      if (!tokens.length) {
        // Sin escribir: lo último que usó, y después todo por grupos.
        var rec = recientes().map(function (id) { return fijas.filter(function (e) { return e.id === id; })[0]; }).filter(Boolean).slice(0, 4);
        vistas = rec.map(function (e) { return Object.assign({}, e, { grupo: 'Recientes' }); }).concat(fijas);
        grupos = true;
      } else {
        vistas = todas.map(function (e) { return { e: e, p: puntaje(e, tokens) }; }).filter(function (x) { return x.p > 0; })
          .sort(function (a, b) { return b.p - a.p; }).map(function (x) { return x.e; }).slice(0, 40);
      }
      C.vaciar(lista);
      var anterior = null;
      vistas.forEach(function (e, i) {
        if (grupos && e.grupo !== anterior) { lista.appendChild(h('li', { class: 'paleta-grupo', role: 'presentation' }, e.grupo)); anterior = e.grupo; }
        var li = h('li', { class: 'paleta-item', role: 'option', id: 'paleta-op-' + i, 'data-i': String(i), 'aria-selected': 'false' },
          h('span', { class: 'paleta-ico', 'aria-hidden': 'true' }, ico(e.icono || 'adelante')),
          h('span', { class: 'paleta-txt' }, e.texto ? h('span', null, e.texto) : null, e.dato ? dato('b', null, e.dato) : null,
            e.detalle ? h('small', null, e.detalle) : null),
          !grupos ? h('span', { class: 'paleta-etq' }, e.grupo) : null);
        li.addEventListener('mousemove', function () { if (activa !== i) marcar(i); });
        li.addEventListener('click', function () { hacer(i); });
        lista.appendChild(li);
      });
      if (!vistas.length) lista.appendChild(h('li', { class: 'paleta-nada', role: 'presentation' }, 'No encontré nada con eso.'));
      marcar(0);
    };
    input.addEventListener('input', pintar);
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); marcar(activa + 1); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); marcar(activa - 1); }
      else if (ev.key === 'Home' && ev.ctrlKey) { ev.preventDefault(); marcar(0); }
      else if (ev.key === 'End' && ev.ctrlKey) { ev.preventDefault(); marcar(vistas.length - 1); }
      else if (ev.key === 'Enter') { ev.preventDefault(); hacer(activa); }
    });
    if (inicial) input.value = inicial;
    pintar();
    setTimeout(function () { try { input.focus({ preventScroll: true }); } catch (_) { /* nada */ } }, 40);
    // Los productos llegan después (con memoria corta): si ya hay algo escrito, se vuelve a pintar.
    if (C.inteligencia && ctx.puede('productos') && C.esDeApp(ctx.tienda)) {
      C.inteligencia.productos(ctx).then(function (l) { productos = l; if (abierta && abierta.input === input && input.value.trim()) pintar(); }, function () { /* sin productos: el resto sigue */ });
    }
  }

  // ── Los atajos ─────────────────────────────────────────────────────────────

  function mostrarAtajos() {
    var vis = C.seccionesVisibles ? C.seccionesVisibles() : [];
    // `junto`: las teclas a la vez (Ctrl K); si no, una y luego la otra (G y luego H).
    var fila = function (teclas, texto, junto) {
      return h('div', { class: 'atajo' }, h('span', { class: 'teclas' }, teclas.map(function (t, i) { return [i && !junto ? h('span', { class: 'luego' }, 'luego') : null, h('kbd', null, t)]; })), h('span', null, texto));
    };
    var cuerpo = [
      h('div', { class: 'atajos' },
        fila([TECLA, 'K'], 'Buscar o ir a…', true),
        fila(['/'], 'También abre la búsqueda'),
        fila(['?'], 'Ver los atajos'),
        fila(['Esc'], 'Cerrar la ventana')),
      h('h3', { class: 'etq' }, 'Ir a una sección'),
      h('div', { class: 'atajos' }, Object.keys(ATAJOS).filter(function (k) { return vis.indexOf(ATAJOS[k]) >= 0; }).map(function (k) {
        return fila(['G', k.toUpperCase()], C.secciones[ATAJOS[k]].titulo);
      })),
    ];
    C.abrirDialogo({ titulo: 'Atajos de teclado', cuerpo: cuerpo, pie: C.boton('Entendido', { class: 'btn', onclick: function () { C.cerrarDialogos(); } }) });
  }

  // ── El teclado ─────────────────────────────────────────────────────────────

  function escribiendo(el) {
    if (!el) return false;
    var t = (el.tagName || '').toLowerCase();
    return t === 'input' || t === 'textarea' || t === 'select' || el.isContentEditable;
  }
  var esperaG = 0;
  documento.addEventListener('keydown', function (ev) {
    if (!C.ctx || !C.ctx.cuenta) return;
    var k = String(ev.key || '');
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && k.toLowerCase() === 'k') {
      ev.preventDefault();
      if (abierta) abierta.dialogo.cerrar(); else abrirPaleta();
      return;
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.defaultPrevented) return;
    if (escribiendo(ev.target) || documento.body.classList.contains('con-dialogo')) return;
    if (k === '/') { ev.preventDefault(); abrirPaleta(); return; }
    if (k === '?') { ev.preventDefault(); mostrarAtajos(); return; }
    if (k === 'g' || k === 'G') { esperaG = Date.now(); return; }
    if (esperaG && Date.now() - esperaG < 1500) {
      esperaG = 0;
      var id = ATAJOS[k.toLowerCase()];
      if (id && C.seccionesVisibles && C.seccionesVisibles().indexOf(id) >= 0) { ev.preventDefault(); C.ir('#' + id); }
    }
  });

  C.comandos = { abrir: abrirPaleta, atajos: mostrarAtajos, TECLA: TECLA, calc: { norm: norm, puntaje: puntaje, entradasDeProductos: entradasDeProductos } };
})(window);
