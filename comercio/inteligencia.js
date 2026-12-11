/*
 * EL PANEL DEL COMERCIO — la inteligencia (11-dic-2026).
 *
 * Gilberth: «que sea una app muy inteligente». Todo se calcula AQUÍ, en el navegador, con lo que la API ya da
 * (`/hoy`, `/estadisticas`, `/productos`): ninguna ruta nueva, nada sale hacia otro sitio y no se guarda nada fuera de
 * la memoria de la página. Si una cuenta no tiene permiso para algo (el cajero sin «estadisticas»), esa parte
 * simplemente no aparece.
 *
 * - El pronóstico del día («Al ritmo de hoy cerrarías en ~39 $ · un viernes normal: 54 $»): lo que suele venderse
 *   ese día de la semana (los últimos 28 días) y qué parte del día ya pasó según las horas de sus pedidos.
 * - «Lo que importa ahora», en Hoy: pedidos nuevos que nadie abrió, el «para recoger» que espera, el más vendido que
 *   está agotado, la hora fuerte que viene, las opiniones sin responder, cómo va la semana…
 * - En Estadísticas: cuánto cambió frente al periodo anterior, la media de 7 días, el pronóstico del mes y «Lo que
 *   dicen tus números».
 *
 * Las cuentas son funciones puras (sin pantalla) en `C.inteligencia.calc`: tienen su prueba en
 * `herramientas/comercio-simulado/prueba-inteligencia.js` (node, sin navegador).
 */
(function (raiz) {
  'use strict';

  var C = raiz.Comercio;
  var h = C.h, dato = C.dato, ico = C.ico, num = C.num;

  var DIAS_DE_HISTORIA = 28;
  /** El reparto típico de un pedido: de que llega a que se entrega pasan unos 30 min (para comparar con lo entregado). */
  var DEMORA_DE_ENTREGA_H = 0.5;

  // ── Las cuentas (puras) ────────────────────────────────────────────────────

  function esDia(p) { return /^\d{4}-\d{2}-\d{2}$/.test(String(p || '').slice(0, 10)); }
  function suma(lista, campo) { var t = 0; for (var i = 0; i < lista.length; i++) t += num(lista[i][campo]); return t; }

  /** Los pedidos por hora, en un arreglo de 24 (0 = medianoche), venga la lista como venga. */
  function porHora(horas) {
    var r = [];
    for (var i = 0; i < 24; i++) r.push(0);
    (horas || []).forEach(function (x) {
      var k = Math.round(num(x && x.hora));
      if (k >= 0 && k < 24) r[k] += num(x.pedidos);
    });
    return r;
  }

  /** El promedio de un día de la semana (0 = domingo) en una serie por día, o null si no hay ninguno. */
  function promedioDelDia(serie, dds, campo) {
    var dias = (serie || []).filter(function (s) { return s && esDia(s.periodo) && C.diaDeLaSemana(String(s.periodo).slice(0, 10)) === dds; });
    return dias.length ? suma(dias, campo || 'ventasUsd') / dias.length : null;
  }
  /** Los siete promedios (domingo a sábado) de una serie por día: [{ dds, promedio, dias }]. */
  function porDiaDeLaSemana(serie, campo) {
    var r = [];
    for (var dds = 0; dds < 7; dds++) {
      var dias = (serie || []).filter(function (s) { return s && esDia(s.periodo) && C.diaDeLaSemana(String(s.periodo).slice(0, 10)) === dds; });
      r.push({ dds: dds, promedio: dias.length ? suma(dias, campo || 'ventasUsd') / dias.length : null, dias: dias.length });
    }
    return r;
  }

  /** Qué parte de los pedidos de un día suele haber llegado ya a esta hora (0 a 1), o null si no hay pedidos. */
  function parteDelDia(horas, horaDecimal) {
    var ph = porHora(horas);
    var total = ph.reduce(function (a, b) { return a + b; }, 0);
    if (!(total > 0)) return null;
    var hd = Math.max(0, Math.min(24, num(horaDecimal)));
    var entera = Math.min(23, Math.floor(hd));
    var antes = 0;
    for (var i = 0; i < entera; i++) antes += ph[i];
    antes += ph[entera] * (hd - entera);
    if (hd >= 24) antes = total;
    return Math.max(0, Math.min(1, antes / total));
  }

  /**
   * El pronóstico del día. `o`: { vendidoHoy, serie (por día, SIN hoy), horas, hoy 'AAAA-MM-DD', horaDecimal }.
   * Devuelve null si hay poca historia (menos de 5 días con ventas o ninguno de este día de la semana); si no,
   * { fase: 'temprano'|'curso'|'cerrado', normal, vendido, estimado, parte, cambioPct }.
   *
   * Lo vendido hoy son pedidos ENTREGADOS, que van unos 30 min detrás de los que llegan: por eso la parte del día se
   * mira media hora antes. A medio día se mezcla lo que va de hoy con lo normal; cuanto más avanza el día, más pesa hoy:
   * estimado = vendido + (1 − parte) × (vendido + (1 − parte) × normal).
   */
  function pronosticoDelDia(o) {
    var serie = Array.isArray(o.serie) ? o.serie : [];
    var conVentas = serie.filter(function (s) { return num(s.pedidos) > 0 || num(s.ventasUsd) > 0; }).length;
    var normal = promedioDelDia(serie, C.diaDeLaSemana(o.hoy), 'ventasUsd');
    if (normal == null || conVentas < 5 || !(normal > 0)) return null;
    var parte = parteDelDia(o.horas, num(o.horaDecimal) - DEMORA_DE_ENTREGA_H);
    if (parte == null) return null;
    var vendido = Math.max(0, num(o.vendidoHoy));
    var r = { fase: 'curso', normal: C.redondo(normal), vendido: C.redondo(vendido), parte: parte, estimado: null, cambioPct: null };
    if (parte >= 0.97) { r.fase = 'cerrado'; r.estimado = r.vendido; }
    else if (parte < 0.12) { r.fase = 'temprano'; r.estimado = Math.max(r.vendido, r.normal); }
    else r.estimado = C.redondo(vendido + (1 - parte) * (vendido + (1 - parte) * normal));
    r.cambioPct = cambio(r.estimado, r.normal);
    return r;
  }

  /** El cambio en % de `anterior` a `actual`, o null si antes no había nada con qué comparar. */
  function cambio(actual, anterior) {
    var a = num(actual), b = num(anterior);
    if (!(b > 0)) return null;
    return ((a - b) / b) * 100;
  }

  /** La media de los últimos `n` valores en cada punto (null mientras no haya `n`). */
  function mediaMovil(valores, n) {
    return valores.map(function (v, i) {
      if (i < n - 1) return null;
      var t = 0;
      for (var k = i - n + 1; k <= i; k++) t += num(valores[k]);
      return t / n;
    });
  }

  /** Las `ancho` horas seguidas con más pedidos (dando la vuelta a la medianoche): { desde, hasta, parte } o null. */
  function ventanaFuerte(horas, ancho) {
    ancho = ancho || 4;
    var ph = porHora(horas);
    var total = ph.reduce(function (a, b) { return a + b; }, 0);
    if (!(total > 0)) return null;
    var mejor = { desde: 0, n: -1 };
    for (var i = 0; i < 24; i++) {
      var n = 0;
      for (var k = 0; k < ancho; k++) n += ph[(i + k) % 24];
      // Empatadas, la que empieza con pedidos: «de 6 a 10» y no «de 5 a 9» si a las 5 no llega nada.
      if (n > mejor.n || (n === mejor.n && ph[mejor.desde] === 0 && ph[i] > 0)) mejor = { desde: i, n: n };
    }
    return { desde: mejor.desde, hasta: (mejor.desde + ancho) % 24, parte: mejor.n / total };
  }

  /** El periodo de antes, del mismo largo: 30 días → los 30 de antes; «este mes» → los mismos días del mes pasado. */
  function periodoAnterior(r, tipo) {
    if (tipo === 'mes') {
      var mesAntes = C.sumarMeses(r.desde.slice(0, 7), -1);
      var ultimo = C.ultimoDelMes(mesAntes + '-01');
      var mismoDia = mesAntes + '-' + r.hasta.slice(8, 10);
      return { desde: mesAntes + '-01', hasta: mismoDia > ultimo ? ultimo : mismoDia };
    }
    var dias = Math.round((Date.parse(r.hasta + 'T12:00:00Z') - Date.parse(r.desde + 'T12:00:00Z')) / 86400000) + 1;
    return { desde: C.sumarDias(r.desde, -dias), hasta: C.sumarDias(r.desde, -1) };
  }

  /**
   * El pronóstico del mes: lo que ya pasó, más (de hoy al último día) lo que suele venderse cada día de la semana
   * (o lo que ya va, si es más). `promedios`: los siete de `porDiaDeLaSemana`. Devuelve null sin promedios.
   */
  function pronosticoDelMes(serieMes, hoy, promedios, campo) {
    campo = campo || 'ventasUsd';
    if (!promedios || !promedios.some(function (p) { return p.promedio != null; })) return null;
    var porDia = {};
    (serieMes || []).forEach(function (s) { if (s && esDia(s.periodo)) porDia[String(s.periodo).slice(0, 10)] = num(s[campo]); });
    var primero = C.primeroDelMes(hoy), ultimo = C.ultimoDelMes(hoy);
    var llevas = 0, estimado = 0, faltan = 0;
    for (var d = primero; d <= ultimo; d = C.sumarDias(d, 1)) {
      var real = porDia[d] || 0;
      if (d < hoy) { llevas += real; estimado += real; continue; }
      if (d === hoy) llevas += real;
      if (d > hoy) faltan++;
      var normal = promedios[C.diaDeLaSemana(d)].promedio || 0;
      estimado += Math.max(real, normal);
    }
    return { llevas: C.redondo(llevas), estimado: C.redondo(estimado), faltanDias: faltan };
  }

  /** ¿Es el mismo producto? (por su id si los dos lo traen; si no, por el nombre sin tildes). */
  function mismoProducto(a, b) {
    var ia = a && (a.productId != null ? a.productId : a.id), ib = b && (b.productId != null ? b.productId : b.id);
    if (ia != null && ib != null) return Number(ia) === Number(ib);
    return !!a && !!b && C.sinTildes(a.nombre || a.name).trim() === C.sinTildes(b.nombre || b.name).trim() && !!C.sinTildes(a.nombre || a.name).trim();
  }

  function disponible(p) { return p.disponible !== false && p.availability !== false; }
  function tieneFoto(p) { return !!C.fotoSegura(p.imagen || p.image || (Array.isArray(p.images) ? p.images[0] : '')); }
  function precioDe(p) { return num(p.precio != null ? p.precio : p.price); }

  /** «6 p. m.» (en inglés, «6 PM»: la capa de idioma no traduce una hora suelta dentro de una frase). */
  function horaTexto(hh) {
    var n = ((Math.round(num(hh)) % 24) + 24) % 24;
    var en = C.idioma && C.idioma() === 'en';
    return (n % 12 === 0 ? 12 : n % 12) + (n < 12 ? (en ? ' AM' : ' a. m.') : (en ? ' PM' : ' p. m.'));
  }
  function pct(n) { return Math.round(Math.abs(num(n))) + ' %'; }
  /** El punto final, sin repetirlo («… las 3 p. m.» ya lo trae). */
  function conPunto(s) { return /\.$/.test(s) ? s : s + '.'; }

  /**
   * Lo que importa ahora (Hoy), de lo más urgente a lo menos: [{ id, tono, icono, titulo, texto, accion }].
   * `titulo` y `texto` son listas de trozos: un texto (se traduce) o { dato } (un nombre: no se traduce).
   * `o`: { enCurso (resúmenes), visto(id), puede(permiso), ahora (ms), historia (estadísticas de 28 días o null),
   *        productos (lista o null), semana: { esta, anterior } (ventas de 7 días o null) }.
   */
  function sugerenciasDeHoy(o) {
    var ahora = o.ahora == null ? Date.now() : o.ahora;
    var r = [];
    var enCurso = o.enCurso || [];
    var puede = o.puede || function () { return false; };

    // 1. Pedidos nuevos que nadie abrió (el más viejo primero).
    var sinAbrir = enCurso.filter(function (p) { return p.estado === 1 && !o.visto(p.id); })
      .sort(function (a, b) { return Date.parse(a.creadoEn) - Date.parse(b.creadoEn); });
    if (sinAbrir.length) {
      var viejo = sinAbrir[0];
      var min = C.minutosDesde(viejo.creadoEn, ahora);
      if (min >= 3) {
        r.push({
          id: 'sin-abrir', tono: min >= 10 ? 'roja' : 'ambar', icono: 'campana',
          titulo: [sinAbrir.length === 1 ? 'El pedido #' + viejo.id + ' espera que lo abras' : sinAbrir.length + ' pedidos nuevos esperan que los abras'],
          texto: [sinAbrir.length === 1 ? 'Llegó hace ' + min + ' min.' : 'El más viejo llegó hace ' + min + ' min.'],
          accion: { texto: 'Abrir', href: '#pedidos/' + viejo.id },
        });
      }
    }

    // 2. Un «para recoger» que ya abrieron y sigue sin estar listo.
    if (puede('pedidos_acciones')) {
      var recoger = enCurso.filter(function (p) { return p.paraRecoger && p.estado === 1 && o.visto(p.id) && C.minutosDesde(p.creadoEn, ahora) >= 15; })[0];
      if (recoger) {
        r.push({
          id: 'recoger', tono: 'ambar', icono: 'reloj',
          titulo: ['¿Ya está listo el pedido #' + recoger.id + '?'],
          texto: ['Es para recoger y lleva ' + C.minutosDesde(recoger.creadoEn, ahora) + ' min. Avísale al cliente cuando esté.'],
          accion: { texto: 'Marcar listo', href: '#pedidos/' + recoger.id },
        });
      }
    }

    var hist = o.historia;
    var top = hist && Array.isArray(hist.top) ? hist.top : [];
    var productos = Array.isArray(o.productos) ? o.productos : null;

    // 3. Uno de los 5 más vendidos está agotado.
    if (productos && top.length) {
      for (var i = 0; i < Math.min(5, top.length); i++) {
        var p = productos.filter(function (x) { return mismoProducto(top[i], x); })[0];
        if (p && !disponible(p)) {
          r.push({
            id: 'agotado', tono: 'ambar', icono: 'productos',
            titulo: [i === 0 ? 'Lo que más vendes está agotado: ' : 'Tu nº ' + (i + 1) + ' en ventas está agotado: ', { dato: p.nombre || p.name || top[i].nombre }],
            texto: ['Si ya lo tienes, actívalo para no perder pedidos.'],
            accion: { texto: 'Ver producto', href: '#productos/' + p.id },
          });
          break;
        }
      }
    }

    // 4. La hora fuerte: la que viene (en 2 h o menos) o la que está pasando.
    var vf = hist ? ventanaFuerte(hist.horas, 4) : null;
    if (vf && vf.parte >= 0.3) {
      var hd = C.horaDecimalCaracas(ahora);
      var hasta = vf.hasta <= vf.desde ? vf.hasta + 24 : vf.hasta;
      var dentro = (hd >= vf.desde && hd < hasta) || (hd + 24 >= vf.desde && hd + 24 < hasta);
      var falta = ((vf.desde - hd) + 24) % 24;
      var estrella = top[0] && top[0].nombre;
      if (dentro) {
        r.push({
          id: 'hora-fuerte', tono: 'azul', icono: 'rayo',
          titulo: ['Estás en tu hora fuerte (hasta las ' + horaTexto(vf.hasta) + ')'],
          texto: estrella ? ['Entre las ' + horaTexto(vf.desde) + ' y las ' + horaTexto(vf.hasta) + ' llega el ' + pct(vf.parte * 100) + ' de tus pedidos. Lo que más sale: ', { dato: estrella }, '.']
            : ['Entre las ' + horaTexto(vf.desde) + ' y las ' + horaTexto(vf.hasta) + ' llega el ' + pct(vf.parte * 100) + ' de tus pedidos.'],
          accion: null,
        });
      } else if (falta > 0 && falta <= 2) {
        var mins = Math.round(falta * 60);
        r.push({
          id: 'hora-fuerte', tono: 'azul', icono: 'rayo',
          titulo: ['Tu hora fuerte empieza a las ' + horaTexto(vf.desde) + (mins % 60 === 0 ? ' (en ' + (mins / 60) + ' h)'
            : ' (en ' + (mins >= 60 ? Math.floor(mins / 60) + ' h ' : '') + (mins % 60) + ' min)')],
          texto: estrella ? ['Ahí llega el ' + pct(vf.parte * 100) + ' de tus pedidos. Ten listo lo que más sale: ', { dato: estrella }, '.']
            : ['Ahí llega el ' + pct(vf.parte * 100) + ' de tus pedidos.'],
          accion: null,
        });
      }
    }

    // 5. Opiniones sin responder.
    var sinResponder = hist && hist.opiniones ? Math.round(num(hist.opiniones.sinResponder)) : 0;
    if (sinResponder > 0) {
      r.push({
        id: 'opiniones', tono: 'azul', icono: 'chat',
        titulo: [sinResponder === 1 ? 'Tienes 1 opinión sin responder' : 'Tienes ' + sinResponder + ' opiniones sin responder'],
        texto: ['Responderlas le muestra a tus clientes que los escuchas.'],
        accion: { texto: 'Responder', href: '#estadisticas/opiniones' },
      });
    }

    // 6. Cancelaste pedidos esta semana (cada uno cuesta el 10 %).
    var canc = hist && hist.cancelaciones && hist.cancelaciones.hechas ? Math.round(num(hist.cancelaciones.hechas.ultimos7Dias)) : 0;
    if (canc > 0) {
      r.push({
        id: 'cancelaciones', tono: 'ambar', icono: 'alerta',
        titulo: [canc === 1 ? 'Cancelaste 1 pedido en 7 días' : 'Cancelaste ' + canc + ' pedidos en 7 días'],
        texto: ['Cada uno te cuesta el 10 %. Marca como agotado lo que no tengas.'],
        accion: puede('productos') ? { texto: 'Ver productos', href: '#productos' } : null,
      });
    }

    // 7. Cómo va la semana frente a la anterior (solo si cambió de verdad).
    if (o.semana && num(o.semana.anterior) > 0) {
      var c = cambio(o.semana.esta, o.semana.anterior);
      if (c != null && Math.abs(c) >= 15) {
        r.push({
          id: 'semana', tono: c > 0 ? 'verde' : 'ambar', icono: c > 0 ? 'sube' : 'baja',
          titulo: [c > 0 ? 'Estos 7 días vendiste ' + pct(c) + ' más que los 7 anteriores' : 'Estos 7 días vendiste ' + pct(c) + ' menos que los 7 anteriores'],
          texto: [c > 0 ? '¡Vas bien! Mira qué se vendió más en Estadísticas.' : 'Revisa que tus productos tengan foto y estén disponibles.'],
          accion: { texto: 'Estadísticas', href: '#estadisticas' },
        });
      }
    }

    // 8. Productos disponibles sin foto (se piden menos).
    if (productos) {
      var sinFoto = productos.filter(function (x) { return disponible(x) && precioDe(x) > 0 && !tieneFoto(x); });
      if (sinFoto.length) {
        r.push({
          id: 'sin-foto', tono: '', icono: 'foto',
          titulo: [sinFoto.length === 1 ? '1 producto sin foto' : sinFoto.length + ' productos sin foto'],
          texto: ['Con foto se ven mejor en la app y se piden más.'],
          accion: { texto: 'Ponerle foto', href: '#productos/' + sinFoto[0].id },
        });
      }
    }
    return r;
  }

  /** «Lo que dicen tus números» (Estadísticas): frases cortas, con sus trozos. `d`: este periodo; `ant`: el de antes. */
  function lecturasDelPeriodo(d, ant, o) {
    o = o || {};
    var r = [];
    var serie = Array.isArray(d.serie) ? d.serie : [];
    var ventas = suma(serie, 'ventasUsd');
    var antes = ant && Array.isArray(ant.serie) ? suma(ant.serie, 'ventasUsd') : null;
    var c = antes != null ? cambio(ventas, antes) : null;
    if (c != null && Math.abs(c) >= 1) {
      r.push({ icono: c > 0 ? 'sube' : 'baja', tono: c > 0 ? 'verde' : 'ambar', partes: [c > 0 ? 'Vendiste ' + pct(c) + ' más que en el periodo anterior.' : 'Vendiste ' + pct(c) + ' menos que en el periodo anterior.'] });
    }
    if (o.agrupar === 'dia' && serie.length >= 14) {
      var pd = porDiaDeLaSemana(serie, 'ventasUsd').filter(function (x) { return x.dias >= 2 && x.promedio != null; });
      if (pd.length >= 5) {
        var mejor = pd.reduce(function (a, x) { return x.promedio > a.promedio ? x : a; });
        var peor = pd.reduce(function (a, x) { return x.promedio < a.promedio ? x : a; });
        if (mejor.promedio > 0 && mejor.dds !== peor.dds) {
          r.push({ icono: 'calendario', tono: '', partes: ['Tu mejor día es el ' + C.DIAS[mejor.dds] + ': ' + C.dolares(mejor.promedio) + ' en promedio. El más flojo, el ' + C.DIAS[peor.dds] + ': ' + C.dolares(peor.promedio) + '.'] });
        }
      }
    }
    var vf = ventanaFuerte(d.horas, 4);
    if (vf && vf.parte >= 0.3) {
      r.push({ icono: 'reloj', tono: '', partes: [conPunto('El ' + pct(vf.parte * 100) + ' de tus pedidos llega entre las ' + horaTexto(vf.desde) + ' y las ' + horaTexto(vf.hasta))] });
    }
    var top = Array.isArray(d.top) ? d.top : [];
    if (top.length && ventas > 0 && num(top[0].ventasUsd) > 0) {
      r.push({ icono: 'estrella', tono: '', partes: [{ dato: top[0].nombre || '' }, ' deja el ' + pct((num(top[0].ventasUsd) * 100) / ventas) + ' de lo que vendes.'] });
    }
    if (ant && num(ant.ticketPromedioUsd) > 0 && num(d.ticketPromedioUsd) > 0) {
      var ct = cambio(d.ticketPromedioUsd, ant.ticketPromedioUsd);
      if (ct != null && Math.abs(ct) >= 3) {
        r.push({ icono: ct > 0 ? 'sube' : 'baja', tono: ct > 0 ? 'verde' : 'ambar', partes: [(ct > 0 ? 'Tu ticket promedio subió de ' : 'Tu ticket promedio bajó de ') + C.dolares(ant.ticketPromedioUsd) + ' a ' + C.dolares(d.ticketPromedioUsd) + '.'] });
      }
    }
    return r;
  }

  // ── Lo que se pide a la API (con memoria corta, por tienda) ─────────────────

  var memoria = {};
  function guardado(clave, ms, traer) {
    var m = memoria[clave];
    if (m && Date.now() - m.cuando < ms) return m.promesa;
    var promesa = traer().then(function (x) { return x; }, function (e) { delete memoria[clave]; throw e; });
    memoria[clave] = { cuando: Date.now(), promesa: promesa };
    return promesa;
  }
  /** Las estadísticas de los últimos 28 días SIN hoy (por día), de esta tienda. 15 min de memoria. */
  function historia(ctx) {
    if (!ctx.puede('estadisticas') || !C.esDeApp(ctx.tienda)) return Promise.resolve(null);
    var hoy = C.diaCaracas();
    var desde = C.sumarDias(hoy, -DIAS_DE_HISTORIA), hasta = C.sumarDias(hoy, -1);
    return guardado('h' + ctx.tienda.storeId + hoy, 15 * 60000, function () {
      return C.pedir('GET', '/estadisticas?desde=' + desde + '&hasta=' + hasta + '&storeId=' + encodeURIComponent(ctx.tienda.storeId) + '&agrupar=dia');
    });
  }
  /** Los productos de la tienda (para «agotado» y «sin foto»). 2 min de memoria. */
  function productos(ctx) {
    if (!ctx.puede('productos')) return Promise.resolve(null);
    return guardado('p' + ctx.tienda.storeId, 2 * 60000, function () {
      return C.pedir('GET', '/productos?storeId=' + encodeURIComponent(ctx.tienda.storeId)).then(function (d) {
        return Array.isArray(d) ? d : d && Array.isArray(d.productos) ? d.productos : [];
      });
    });
  }
  /** Olvida lo guardado (al cambiar un producto, por ejemplo). */
  function olvidar() { memoria = {}; }

  // ── En pantalla ────────────────────────────────────────────────────────────

  function trozos(lista) {
    return (lista || []).map(function (t) { return t && typeof t === 'object' && !t.nodeType ? dato('span', null, t.dato) : t; });
  }

  /** Una barra de avance (el ancho por CSSOM: la CSP no deja estilos escritos). */
  function barra(parte, clase) {
    var lleno = h('span', { class: 'lleno' });
    lleno.style.width = Math.max(0, Math.min(100, Math.round(num(parte) * 100))) + '%';
    return h('span', { class: 'barra-avance' + (clase ? ' ' + clase : ''), 'aria-hidden': 'true' }, lleno);
  }

  /** «−27 %» o «+12 %» en una pastilla de color (subir es verde). */
  function pastillaDeCambio(c, titulo) {
    if (c == null || !isFinite(c)) return null;
    var r = Math.round(c);
    var tono = r > 0 ? 'sube' : r < 0 ? 'baja' : 'igual';
    return h('span', { class: 'delta ' + tono, title: titulo || null }, r !== 0 ? ico(r > 0 ? 'sube' : 'baja') : null, (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r) + ' %');
  }

  /** El pronóstico dentro de «Ventas de hoy». Se llena solo (cuando llegan los 28 días). */
  function cajaPronostico(ctx, v, vendidoHoy) {
    var caja = h('div', { class: 'pronostico', hidden: true });
    historia(ctx).then(function (hist) {
      if (!v.viva() || !hist) return;
      var p = pronosticoDelDia({ vendidoHoy: vendidoHoy, serie: hist.serie, horas: hist.horas, hoy: C.diaCaracas(), horaDecimal: C.horaDecimalCaracas() });
      if (!p) return;
      var dia = C.DIAS[C.diaDeLaSemana(C.diaCaracas())];
      var linea;
      if (p.fase === 'temprano') linea = [h('span', null, 'Un ' + dia + ' normal vendes ~' + C.dolares(p.normal) + '.')];
      else if (p.fase === 'cerrado') linea = [h('span', null, 'Hoy cerraste con ' + C.dolares(p.vendido) + ' · un ' + dia + ' normal: ' + C.dolares(p.normal) + '.'), pastillaDeCambio(p.cambioPct)];
      else linea = [h('span', null, 'Al ritmo de hoy cerrarías en ~' + C.dolares(p.estimado) + ' · un ' + dia + ' normal: ' + C.dolares(p.normal) + '.'), pastillaDeCambio(p.cambioPct)];
      C.reemplazar(caja, [
        h('div', { class: 'pron-cab' }, ico('chispa'), h('b', null, 'Pronóstico de hoy')),
        p.fase !== 'temprano' ? barra(p.estimado > 0 ? p.vendido / Math.max(p.estimado, p.normal) : 0, 'pron-barra') : null,
        h('p', { class: 'pron-linea' }, linea),
      ]);
      caja.hidden = false;
    }, function () { /* sin historia: no hay pronóstico */ });
    return caja;
  }

  /** «Lo que importa ahora», en Hoy. Se llena sola; si no hay nada, no se ve. */
  function tarjetaImporta(ctx, v, d) {
    var tarjeta = h('section', { class: 'tarjeta importa', hidden: true, 'aria-labelledby': 'titulo-importa' });
    var enCurso = (Array.isArray(d.pedidosEnCurso) ? d.pedidosEnCurso : []).map(C.resumenDePedido);
    var visto = function (id) { return C.pedidoVisto(id) && C.pedidosPendientes().indexOf(Number(id)) < 0; };
    var deApp = C.esDeApp(ctx.tienda);
    var hoy = C.diaCaracas();
    Promise.all([
      deApp ? historia(ctx).catch(function () { return null; }) : Promise.resolve(null),
      deApp ? productos(ctx).catch(function () { return null; }) : Promise.resolve(null),
    ]).then(function (rr) {
      if (!v.viva()) return;
      var hist = rr[0];
      var semana = null;
      if (hist && Array.isArray(hist.serie)) {
        var corte = C.sumarDias(hoy, -7);
        var esta = hist.serie.filter(function (s) { return String(s.periodo) >= corte; });
        var antes = hist.serie.filter(function (s) { return String(s.periodo) < corte && String(s.periodo) >= C.sumarDias(hoy, -14); });
        if (esta.length >= 6 && antes.length >= 6) semana = { esta: suma(esta, 'ventasUsd'), anterior: suma(antes, 'ventasUsd') };
      }
      var lista = sugerenciasDeHoy({ enCurso: enCurso, visto: visto, puede: ctx.puede, ahora: Date.now(), historia: hist, productos: rr[1], semana: semana });
      if (!lista.length) return;
      var mostradas = lista.slice(0, 4);
      C.reemplazar(tarjeta, [
        h('div', { class: 'importa-cab' }, h('span', { class: 'chispa-ico', 'aria-hidden': 'true' }, ico('chispa')),
          h('div', { class: 'txt' }, h('h2', { id: 'titulo-importa' }, 'Lo que importa ahora'), hist ? h('small', null, 'Con tus ventas de los últimos 28 días') : null)),
        h('ul', { class: 'importa-lista' }, mostradas.map(function (s) {
          return h('li', { class: 'importa-item' + (s.tono ? ' tono-' + s.tono : ''), 'data-id': s.id },
            h('span', { class: 'importa-ico', 'aria-hidden': 'true' }, ico(s.icono)),
            h('div', { class: 'txt' }, h('b', null, trozos(s.titulo)), s.texto ? h('p', null, trozos(s.texto)) : null),
            s.accion ? h('a', { class: 'btn chico suave', href: s.accion.href }, s.accion.texto) : null);
        })),
      ]);
      tarjeta.hidden = false;
    });
    return tarjeta;
  }

  C.inteligencia = {
    calc: {
      porHora: porHora, promedioDelDia: promedioDelDia, porDiaDeLaSemana: porDiaDeLaSemana, parteDelDia: parteDelDia,
      pronosticoDelDia: pronosticoDelDia, cambio: cambio, mediaMovil: mediaMovil, ventanaFuerte: ventanaFuerte,
      periodoAnterior: periodoAnterior, pronosticoDelMes: pronosticoDelMes, sugerenciasDeHoy: sugerenciasDeHoy,
      lecturasDelPeriodo: lecturasDelPeriodo, mismoProducto: mismoProducto, horaTexto: horaTexto,
    },
    historia: historia, productos: productos, olvidar: olvidar,
    cajaPronostico: cajaPronostico, tarjetaImporta: tarjetaImporta, pastillaDeCambio: pastillaDeCambio, trozos: trozos, barra: barra,
  };
})(window);
