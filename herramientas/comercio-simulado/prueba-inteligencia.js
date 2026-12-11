#!/usr/bin/env node
/*
 * LA PRUEBA DE LAS CUENTAS DEL PANEL (11-dic-2026). NO se despliega (`herramientas/` no va a Ferozo).
 *
 * Carga `comercio/base.js` e `inteligencia.js` en node (sin navegador: un `window` de mentira) y revisa las funciones
 * puras de `Comercio.inteligencia.calc`: el pronóstico del día y del mes, la hora fuerte, el periodo anterior, la media
 * de 7 días y «Lo que importa ahora». Un segundo, sin red ni Chrome.
 *
 *   node herramientas/comercio-simulado/prueba-inteligencia.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.resolve(__dirname, '../../comercio');

// ── Un navegador de mentira: lo justo para que los guiones carguen ─────────────────────────────────────────────────
function elemento() {
  return {
    style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, dataset: {},
    setAttribute() {}, removeAttribute() {}, getAttribute: () => null, appendChild(x) { return x; }, append() {},
    addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
  };
}
const almacen = new Map();
const ventana = {
  document: Object.assign(elemento(), {
    documentElement: elemento(), body: elemento(), head: elemento(),
    createElement: elemento, createElementNS: elemento, createTextNode: (t) => ({ nodeValue: t }),
    createDocumentFragment: elemento, getElementById: () => null,
  }),
  localStorage: { getItem: (k) => (almacen.has(k) ? almacen.get(k) : null), setItem: (k, v) => almacen.set(k, String(v)), removeItem: (k) => almacen.delete(k) },
  location: { hostname: 'localhost', hash: '' },
  navigator: { language: 'es-VE' },
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout, setInterval, clearInterval,
  Intl, Date, Math, JSON, Promise,
};
ventana.window = ventana;
vm.createContext(ventana);
for (const n of ['base.js', 'inteligencia.js']) vm.runInContext(fs.readFileSync(path.join(RAIZ, n), 'utf8'), ventana, { filename: n });
const C = ventana.Comercio;
const K = C.inteligencia.calc;

let ok = 0, mal = 0;
function check(nombre, cond, detalle) {
  if (cond) { ok++; console.log('   ✅ ' + nombre); }
  else { mal++; console.log('   ❌ ' + nombre + (detalle !== undefined ? ' · ' + JSON.stringify(detalle) : '')); }
}
const cerca = (a, b, tol) => Math.abs(a - b) <= (tol == null ? 0.01 : tol);

// ── Datos: 28 días (del 13-nov al 10-dic de 2026); los viernes venden 50 $, los demás días 20 $ ─────────────────────
function serie28(hasta) {
  const r = [];
  for (let d = C.sumarDias(hasta, -27); d <= hasta; d = C.sumarDias(d, 1)) {
    r.push({ periodo: d, ventasUsd: C.diaDeLaSemana(d) === 5 ? 50 : 20, pedidos: C.diaDeLaSemana(d) === 5 ? 5 : 2 });
  }
  return r;
}
const HOY = '2026-12-11'; // viernes
const serie = serie28('2026-12-10');
// Pedidos solo entre las 12 y las 14 (100 en total): la mitad a las 12 y la mitad a las 13.
const horas = [{ hora: 12, pedidos: 50 }, { hora: 13, pedidos: 50 }];

console.log('\nLas cuentas');
check('el 11-dic-2026 es viernes', C.diaDeLaSemana(HOY) === 5);
check('porHora: 24 casillas y lo de cada hora', K.porHora(horas).length === 24 && K.porHora(horas)[12] === 50 && K.porHora(horas)[0] === 0);
check('promedioDelDia: los viernes, 50', cerca(K.promedioDelDia(serie, 5), 50));
check('promedioDelDia: un martes, 20', cerca(K.promedioDelDia(serie, 2), 20));
check('promedioDelDia: sin días de ese tipo → null', K.promedioDelDia([], 1) === null);
check('parteDelDia: a las 12:00, nada', cerca(K.parteDelDia(horas, 12), 0));
check('parteDelDia: a las 13:00, la mitad', cerca(K.parteDelDia(horas, 13), 0.5));
check('parteDelDia: a las 12:30, un cuarto', cerca(K.parteDelDia(horas, 12.5), 0.25));
check('parteDelDia: a las 20:00, todo', cerca(K.parteDelDia(horas, 20), 1));
check('parteDelDia: sin pedidos → null', K.parteDelDia([], 13) === null);
check('cambio: de 40 a 50 es +25 %', cerca(K.cambio(50, 40), 25));
check('cambio: sin nada antes → null', K.cambio(50, 0) === null);
const mm = K.mediaMovil([1, 2, 3, 4, 5, 6, 7, 8], 7);
check('mediaMovil de 7: null hasta el 7º, después la media', mm[5] === null && cerca(mm[6], 4) && cerca(mm[7], 5));

console.log('\nEl pronóstico del día');
const temprano = K.pronosticoDelDia({ vendidoHoy: 0, serie, horas, hoy: HOY, horaDecimal: 9 });
check('a las 9 a. m.: «temprano» y lo normal de un viernes (50 $)', temprano && temprano.fase === 'temprano' && cerca(temprano.normal, 50), temprano);
// A las 13:30 (con media hora de demora: las 13:00) ya pasó la mitad del día de pedidos.
const curso = K.pronosticoDelDia({ vendidoHoy: 30, serie, horas, hoy: HOY, horaDecimal: 13.5 });
check('a la mitad del día: «curso»', curso && curso.fase === 'curso', curso);
check('estimado = 30 + 0,5 × (30 + 0,5 × 50) = 57,5', curso && cerca(curso.estimado, 57.5), curso);
check('el cambio frente a un viernes normal: +15 %', curso && cerca(curso.cambioPct, 15), curso);
const cerrado = K.pronosticoDelDia({ vendidoHoy: 44, serie, horas, hoy: HOY, horaDecimal: 22 });
check('de noche: «cerrado», lo vendido es lo estimado', cerrado && cerrado.fase === 'cerrado' && cerca(cerrado.estimado, 44) && cerca(cerrado.cambioPct, -12), cerrado);
check('con poca historia (4 días) no hay pronóstico', K.pronosticoDelDia({ vendidoHoy: 10, serie: serie.slice(-4), horas, hoy: HOY, horaDecimal: 13 }) === null);

console.log('\nLa hora fuerte');
const vf = K.ventanaFuerte([{ hora: 18, pedidos: 30 }, { hora: 19, pedidos: 40 }, { hora: 20, pedidos: 20 }, { hora: 12, pedidos: 10 }], 4);
check('de 6 a 10 p. m., con el 90 %', vf && vf.desde === 18 && vf.hasta === 22 && cerca(vf.parte, 0.9), vf);
const vuelta = K.ventanaFuerte([{ hora: 23, pedidos: 10 }, { hora: 0, pedidos: 10 }, { hora: 1, pedidos: 10 }, { hora: 12, pedidos: 1 }], 4);
check('da la vuelta a la medianoche (22 → 2 o 23 → 3)', vuelta && (vuelta.desde === 22 || vuelta.desde === 23) && vuelta.hasta === (vuelta.desde + 4) % 24, vuelta);
check('horaTexto: 18 → «6 p. m.», 0 → «12 a. m.», 12 → «12 p. m.»', K.horaTexto(18) === '6 p. m.' && K.horaTexto(0) === '12 a. m.' && K.horaTexto(12) === '12 p. m.');

console.log('\nEl periodo anterior y el pronóstico del mes');
const ant = K.periodoAnterior({ desde: '2026-12-01', hasta: '2026-12-11' }, 'mes');
check('«este mes» (1–11 dic) → 1–11 nov', ant.desde === '2026-11-01' && ant.hasta === '2026-11-11', ant);
const ant31 = K.periodoAnterior({ desde: '2026-03-01', hasta: '2026-03-31' }, 'mes');
check('«marzo entero» → febrero entero (28 días)', ant31.desde === '2026-02-01' && ant31.hasta === '2026-02-28', ant31);
const ant7 = K.periodoAnterior({ desde: '2026-12-05', hasta: '2026-12-11' }, 'rango');
check('7 días → los 7 de antes', ant7.desde === '2026-11-28' && ant7.hasta === '2026-12-04', ant7);
const promedios = K.porDiaDeLaSemana(serie);
check('porDiaDeLaSemana: 7, los viernes 50', promedios.length === 7 && cerca(promedios[5].promedio, 50) && promedios[5].dias === 4);
const mes = K.pronosticoDelMes([{ periodo: '2026-12-01', ventasUsd: 10 }, { periodo: '2026-12-11', ventasUsd: 5 }], HOY, promedios);
// Diciembre 2026: del 12 al 31 quedan 20 días (3 viernes: 18, 25 y… no: 18 y 25 → 2 viernes; el 11 es hoy).
const viernesQueFaltan = ['2026-12-18', '2026-12-25'].length;
const esperado = 10 + 0 * 9 /* 2–10 dic sin ventas en esta serie */ + Math.max(5, 50) + viernesQueFaltan * 50 + (20 - viernesQueFaltan) * 20;
check('del mes: llevas 15 $, faltan 20 días', mes && cerca(mes.llevas, 15) && mes.faltanDias === 20, mes);
check('del mes: lo pasado + hoy (lo mayor) + lo normal de lo que falta = ' + esperado, mes && cerca(mes.estimado, esperado), mes);

console.log('\nLo que importa ahora');
const ahora = Date.parse('2026-12-11T16:00:00-04:00'); // 4 p. m. en Caracas
const hace = (min) => new Date(ahora - min * 60000).toISOString();
const base = { ahora, visto: () => false, puede: () => true };
let s = K.sugerenciasDeHoy(Object.assign({}, base, { enCurso: [{ id: 7, estado: 1, creadoEn: hace(2) }] }));
check('un pedido nuevo de 2 min todavía no se avisa', !s.some((x) => x.id === 'sin-abrir'), s);
s = K.sugerenciasDeHoy(Object.assign({}, base, { enCurso: [{ id: 7, estado: 1, creadoEn: hace(4) }, { id: 8, estado: 1, creadoEn: hace(11) }] }));
const sa = s.filter((x) => x.id === 'sin-abrir')[0];
check('dos sin abrir: lo dice, en rojo (11 min), y abre el más viejo', sa && sa.tono === 'roja' && sa.accion.href === '#pedidos/8' && /^2 pedidos nuevos/.test(sa.titulo[0]), sa);
s = K.sugerenciasDeHoy(Object.assign({}, base, { visto: () => true, enCurso: [{ id: 9, estado: 1, paraRecoger: true, creadoEn: hace(20) }] }));
check('el «para recoger» abierto que lleva 20 min: «¿Ya está listo?»', s.some((x) => x.id === 'recoger' && /#9/.test(x.titulo[0])), s);
s = K.sugerenciasDeHoy(Object.assign({}, base, { puede: (p) => p !== 'pedidos_acciones', visto: () => true, enCurso: [{ id: 9, estado: 1, paraRecoger: true, creadoEn: hace(20) }] }));
check('…pero no a quien no puede marcarlo listo', !s.some((x) => x.id === 'recoger'), s);
const hist = {
  top: [{ productId: 1, nombre: 'Arepa reina', ventasUsd: 80 }, { productId: 2, nombre: 'Papelón', ventasUsd: 20 }],
  horas: [{ hora: 18, pedidos: 30 }, { hora: 19, pedidos: 40 }, { hora: 20, pedidos: 20 }, { hora: 12, pedidos: 10 }],
  opiniones: { sinResponder: 2 }, cancelaciones: { hechas: { ultimos7Dias: 1 } },
};
const productos = [{ id: 1, nombre: 'Arepa reina', disponible: false, precio: 5, imagen: 'https://x/a.jpg' }, { id: 2, nombre: 'Papelón', disponible: true, precio: 2 }];
s = K.sugerenciasDeHoy(Object.assign({}, base, { enCurso: [], historia: hist, productos, semana: { esta: 130, anterior: 100 } }));
const ids = s.map((x) => x.id);
check('el más vendido agotado', ids.includes('agotado') && s.filter((x) => x.id === 'agotado')[0].titulo[1].dato === 'Arepa reina', s);
check('la hora fuerte que viene (a las 4 p. m., la de 6 p. m.)', s.some((x) => x.id === 'hora-fuerte' && /6 p\. m\. \(en 2 h\)/.test(x.titulo[0])), s.filter((x) => x.id === 'hora-fuerte'));
check('opiniones, cancelaciones, la semana (+30 %) y el producto sin foto', ['opiniones', 'cancelaciones', 'semana', 'sin-foto'].every((i) => ids.includes(i)), ids);
check('en orden: lo urgente primero (agotado antes que opiniones)', ids.indexOf('agotado') < ids.indexOf('opiniones'), ids);
s = K.sugerenciasDeHoy(Object.assign({}, base, { enCurso: [], semana: { esta: 105, anterior: 100 } }));
check('la semana con +5 % no se menciona', !s.some((x) => x.id === 'semana'), s);
check('mismoProducto: por id y, sin id, por el nombre (sin tildes ni mayúsculas)', K.mismoProducto({ productId: 3 }, { id: 3 }) && !K.mismoProducto({ productId: 3 }, { id: 4 })
  && K.mismoProducto({ nombre: 'Papelón ' }, { name: 'papelon' }) && !K.mismoProducto({ nombre: 'Papelón' }, { nombre: 'Malta' }) && !K.mismoProducto({ nombre: '' }, { nombre: '' }));

console.log('\nLo que dicen tus números');
const lect = K.lecturasDelPeriodo(
  { serie, horas: hist.horas, top: [{ nombre: 'Arepa reina', ventasUsd: 300 }], ticketPromedioUsd: 11 },
  { serie: serie.map((x) => Object.assign({}, x, { ventasUsd: x.ventasUsd / 2 })), ticketPromedioUsd: 10 }, { agrupar: 'dia' });
const textos = lect.map((x) => x.partes.map((p) => (typeof p === 'string' ? p : p.dato)).join(''));
check('vendiste 100 % más', textos.some((t) => /^Vendiste 100 % más/.test(t)), textos);
check('el mejor día (viernes) y el más flojo', textos.some((t) => /mejor día es el viernes/.test(t)), textos);
check('la hora fuerte, sin punto repetido', textos.some((t) => /entre las 6 p\. m\. y las 10 p\. m\.$/.test(t)), textos);
check('el ticket promedio subió', textos.some((t) => /ticket promedio subió/.test(t)), textos);

console.log('\n' + (mal ? '❌ ' : '✅ ') + ok + ' bien, ' + mal + ' mal');
process.exit(mal ? 1 : 0);
