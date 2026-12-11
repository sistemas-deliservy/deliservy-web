/*
 * EL PANEL DEL COMERCIO — «Ajustes» de este equipo y lo de app instalada (11-dic-2026).
 *
 * Todo se guarda en ESTE navegador (no en la cuenta): cada caja o tablet tiene los suyos.
 *  - El tema: automático (el del equipo), claro u oscuro (base.js lo pone al abrir, sin destello).
 *  - Leer en voz alta los pedidos nuevos (para la cocina): «Nuevo pedido, número 2601. 2 Arepa reina pepiada…».
 *  - Mantener la pantalla encendida (la tablet del mostrador): el «wake lock» del navegador, mientras el panel se ve.
 *  - Instalar el panel como app (Android, Chrome y Edge en la computadora; en el iPhone se explica «Agregar a inicio»).
 *
 * Y lo de app: el trabajador (`/comercio/sw.js`: el panel abre aunque se caiga la red un momento, y los avisos de
 * pedido nuevo funcionan en Android, que no deja crearlos desde la página), el aviso que se toca y lleva al pedido, y
 * el número de pedidos sin abrir en el icono de la app instalada.
 */
(function (raiz) {
  'use strict';

  var C = raiz.Comercio;
  var documento = raiz.document;
  var nav = raiz.navigator || {};
  var h = C.h, ico = C.ico;
  var CLAVE_VOZ = 'deliservy_comercio_voz';
  var CLAVE_PANTALLA = 'deliservy_comercio_pantalla';
  var nada = function () { /* nada */ };

  // ── Leer los pedidos en voz alta ───────────────────────────────────────────

  function puedeVoz() { return 'speechSynthesis' in raiz && typeof raiz.SpeechSynthesisUtterance === 'function'; }
  function vozActiva() { return puedeVoz() && C.almacen.leer(CLAVE_VOZ) === true; }
  function laVoz(idioma) {
    var voces = [];
    try { voces = raiz.speechSynthesis.getVoices() || []; } catch (_) { voces = []; }
    var prefer = idioma === 'en' ? ['en-US', 'en-GB', 'en'] : ['es-VE', 'es-US', 'es-419', 'es-MX', 'es-CO', 'es-ES', 'es'];
    for (var i = 0; i < prefer.length; i++) {
      var p = prefer[i].toLowerCase();
      var v = voces.filter(function (x) { var l = String(x.lang || '').toLowerCase().replace('_', '-'); return l === p || (p.length === 2 && l.indexOf(p + '-') === 0); })[0];
      if (v) return v;
    }
    return null;
  }
  function decir(texto) {
    if (!puedeVoz() || !texto) return;
    try {
      var en = C.idioma() === 'en';
      var u = new raiz.SpeechSynthesisUtterance(texto);
      u.lang = en ? 'en-US' : 'es-VE';
      var v = laVoz(en ? 'en' : 'es');
      if (v) u.voice = v;
      raiz.speechSynthesis.cancel();
      raiz.speechSynthesis.speak(u);
    } catch (_) { /* el navegador no pudo: queda el tono */ }
  }
  function ponerVoz(on) {
    C.almacen.guardar(CLAVE_VOZ, on ? true : null);
    C.avisar(on ? 'Leeré en voz alta los pedidos nuevos' : 'Ya no leo los pedidos en voz alta');
    if (on) decir(C.segunIdioma('Listo. Así te diré cada pedido nuevo.', 'Done. This is how I will read each new order.'));
  }
  /** Lo que se dice al llegar pedidos (después del tono). Solo se oye: no pasa por la capa de idioma. */
  function leerPedidos(lista) {
    if (!vozActiva() || !lista || !lista.length) return;
    var en = C.idioma() === 'en';
    var frases = lista.slice(0, 3).map(function (p) {
      var lineas = String(p.comanda || '').split('\n').filter(Boolean).slice(0, 6).map(function (l) { return l.replace(/\s*×\s*/, ' '); });
      return (en ? 'New order, number ' : 'Nuevo pedido, número ') + p.id + '. ' + lineas.join('. ');
    });
    if (lista.length > 3) frases.push(en ? 'And ' + (lista.length - 3) + ' more.' : 'Y ' + (lista.length - 3) + ' más.');
    setTimeout(function () { decir(frases.join('. ')); }, 1800);
  }

  // ── La pantalla encendida ──────────────────────────────────────────────────

  var cerrojo = null;
  function puedePantalla() { return !!(nav.wakeLock && typeof nav.wakeLock.request === 'function'); }
  function pantallaEncendida() { return puedePantalla() && C.almacen.leer(CLAVE_PANTALLA) === true; }
  function pedirCerrojo() {
    if (!pantallaEncendida() || cerrojo || documento.visibilityState !== 'visible') return;
    nav.wakeLock.request('screen').then(function (c) {
      cerrojo = c;
      c.addEventListener('release', function () { cerrojo = null; });
    }, nada);
  }
  function soltarCerrojo() { if (cerrojo) { try { cerrojo.release(); } catch (_) { /* nada */ } cerrojo = null; } }
  function ponerPantalla(on) {
    C.almacen.guardar(CLAVE_PANTALLA, on ? true : null);
    if (on) pedirCerrojo(); else soltarCerrojo();
    C.avisar(on ? 'La pantalla queda encendida' : 'La pantalla se puede apagar');
  }
  // El navegador lo suelta al cambiar de pestaña: se vuelve a pedir al volver.
  documento.addEventListener('visibilitychange', pedirCerrojo);

  // ── Instalar el panel ──────────────────────────────────────────────────────

  var instalacion = null;
  raiz.addEventListener('beforeinstallprompt', function (ev) { ev.preventDefault(); instalacion = ev; });
  raiz.addEventListener('appinstalled', function () { instalacion = null; C.avisar('Listo: el panel quedó instalado'); });
  function instalada() { return !!((raiz.matchMedia && raiz.matchMedia('(display-mode: standalone)').matches) || nav.standalone === true); }
  function puedeInstalar() { return !!instalacion && !instalada(); }
  function esIOS() { return /iPhone|iPad|iPod/.test(nav.userAgent || '') || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1); }
  function instalar() {
    if (!instalacion) return;
    var e = instalacion;
    instalacion = null;
    try { e.prompt(); } catch (_) { /* nada */ }
  }

  // ── El trabajador: abrir sin red, avisos en Android y el aviso que lleva al pedido ──

  function registrar() {
    if (!nav.serviceWorker || !raiz.isSecureContext) return;
    nav.serviceWorker.register('/comercio/sw.js', { scope: '/comercio/' }).catch(nada);
    // Al tocar un aviso, el trabajador le pide a esta pestaña que abra el pedido (y cambie de tienda si hace falta).
    nav.serviceWorker.addEventListener('message', function (ev) {
      var m = ev.data || {};
      if (m.tipo !== 'ir' || typeof m.hash !== 'string' || !/^#[\w/-]{1,60}$/.test(m.hash)) return;
      if (m.storeId != null && C.ctx && C.ctx.tienda && Number(m.storeId) !== Number(C.ctx.tienda.storeId) && C.elegirTienda) C.elegirTienda(Number(m.storeId));
      C.ir(m.hash);
    });
  }
  if (documento.readyState === 'complete') registrar(); else raiz.addEventListener('load', registrar);

  /** Un aviso del sistema hecho por el trabajador (Android no deja `new Notification`). Una promesa. */
  function avisoPorTrabajador(titulo, opciones) {
    if (!nav.serviceWorker || !nav.serviceWorker.getRegistration) return Promise.reject(new Error('sin trabajador'));
    return nav.serviceWorker.getRegistration('/comercio/').then(function (reg) {
      if (!reg || !reg.showNotification) throw new Error('sin trabajador');
      return reg.showNotification(titulo, opciones);
    });
  }

  /** El número en el icono de la app instalada (los pedidos sin abrir); 0 lo quita. */
  function insignia(n) {
    try {
      if (n > 0 && nav.setAppBadge) nav.setAppBadge(n).catch(nada);
      else if (nav.clearAppBadge) nav.clearAppBadge().catch(nada);
    } catch (_) { /* este navegador no tiene insignias */ }
  }

  // ── La ventana de Ajustes ──────────────────────────────────────────────────

  function fila(titulo, ayuda, control, clase) {
    return h('div', { class: 'ajuste' + (clase ? ' ' + clase : '') }, h('div', { class: 'txt' }, h('b', null, titulo), ayuda ? h('small', null, ayuda) : null), control);
  }
  function abrir() {
    var cuerpo = [];
    cuerpo.push(fila('Tema', 'En automático sigue al de tu equipo.',
      C.segmentos('Tema', [['auto', 'Automático'], ['claro', 'Claro'], ['oscuro', 'Oscuro']], C.tema.actual(), function (t) { C.tema.poner(t); }, 'chico')));
    if (C.probarSonido) cuerpo.push(fila('Sonido de pedidos', 'Suena al llegar cada pedido nuevo.', C.boton('Probar', { class: 'btn borde chico', onclick: C.probarSonido }, 'sonido')));
    if (puedeVoz()) {
      var voz = C.interruptor('ajuste-voz', vozActiva(), null, function (on) { ponerVoz(on); });
      voz.input.setAttribute('aria-label', 'Leer en voz alta los pedidos nuevos');
      cuerpo.push(fila('Leer en voz alta los pedidos nuevos', 'Para la cocina: dice el número y lo que pidieron.', voz.caja));
    }
    if (puedePantalla()) {
      var pantalla = C.interruptor('ajuste-pantalla', pantallaEncendida(), null, function (on) { ponerPantalla(on); });
      pantalla.input.setAttribute('aria-label', 'Mantener la pantalla encendida');
      cuerpo.push(fila('Mantener la pantalla encendida', 'Para la tablet del mostrador: no se apaga mientras el panel está abierto.', pantalla.caja));
    }
    if (instalada()) cuerpo.push(fila('App instalada', 'Ya abres el panel como una app.', h('span', { class: 'ok-ico', 'aria-hidden': 'true' }, ico('check'))));
    else if (puedeInstalar()) cuerpo.push(fila('Instalar el panel', 'Ábrelo como una app, con su icono, sin buscar la página.', C.boton('Instalar', { class: 'btn chico', onclick: function () { instalar(); C.cerrarDialogos(); } }, 'descargar')));
    else if (esIOS()) cuerpo.push(fila('Instalar el panel', 'En el iPhone o iPad: toca Compartir y luego «Agregar a inicio».', h('span', { class: 'ok-ico gris', 'aria-hidden': 'true' }, ico('compartir'))));
    if (!C.esTactil() && C.comandos) cuerpo.push(fila('Atajos de teclado', C.comandos.TECLA + ' K para buscar o ir a cualquier parte.', C.boton('Ver', { class: 'btn borde chico', onclick: function () { C.cerrarDialogos(); C.comandos.atajos(); } }, 'teclado')));
    cuerpo.push(h('p', { class: 'nota pie-ajustes' }, 'Se guardan en este equipo.'));
    C.abrirDialogo({ titulo: 'Ajustes', cuerpo: h('div', { class: 'ajustes' }, cuerpo) });
  }

  C.ajustes = {
    abrir: abrir,
    puedeVoz: puedeVoz, vozActiva: vozActiva, ponerVoz: ponerVoz, leerPedidos: leerPedidos,
    puedePantalla: puedePantalla, pantallaEncendida: pantallaEncendida, ponerPantalla: ponerPantalla, pedirCerrojo: pedirCerrojo,
    puedeInstalar: puedeInstalar, instalar: instalar, instalada: instalada,
    avisoPorTrabajador: avisoPorTrabajador, insignia: insignia,
  };
})(window);
