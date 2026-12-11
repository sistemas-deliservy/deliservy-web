/*
 * EL TRABAJADOR DEL PANEL DEL COMERCIO (service worker, 11-dic-2026). Solo para /comercio/.
 *
 * Tres cosas, nada más:
 *  1. Que el panel ABRA aunque la red se caiga un momento: la página se pide siempre a la red primero (así cada
 *     cambio que se sube a Ferozo se ve al recargar) y, sin red, se usa la última que llegó. Los guiones, estilos,
 *     fuentes, iconos y el mapa se guardan por su dirección con `?v=…`: una versión nueva es otra dirección.
 *  2. Los avisos de pedido nuevo en Android (allí la página no puede crearlos: los crea este trabajador).
 *  3. Al tocar un aviso: abre (o enfoca) el panel en ese pedido.
 *
 * ⚠️ NUNCA toca la API ni nada de otro sitio (api.deliservy.site, el mapa de www.deliservy.website, las fotos): eso va
 * directo a la red, sin guardar nada. Tampoco el sonido (va por partes: «Range»). Lo que guarda es solo lo nuestro y
 * público (lo mismo que cualquiera descarga de /comercio/). Para cambiar este archivo, subir VERSION.
 */
'use strict';

var VERSION = 'comercio-2026121101';
var PAGINA = '/comercio/';

self.addEventListener('install', function (ev) {
  ev.waitUntil(caches.open(VERSION).then(function (c) { return c.add(PAGINA); }).catch(function () { /* sin red al instalar: se guarda luego */ })
    .then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(caches.keys().then(function (nombres) {
    return Promise.all(nombres.filter(function (n) { return n.indexOf('comercio-') === 0 && n !== VERSION; }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});

function guardar(pedido, respuesta) {
  if (!respuesta || respuesta.status !== 200 || respuesta.type !== 'basic') return;
  var copia = respuesta.clone();
  caches.open(VERSION).then(function (c) {
    return c.put(pedido, copia).then(function () {
      // De un mismo archivo queda solo la versión nueva (el `?v=` de antes se borra).
      var url = new URL(pedido.url || pedido);
      return c.keys().then(function (llaves) {
        return Promise.all(llaves.filter(function (k) { var u = new URL(k.url); return u.pathname === url.pathname && u.search !== url.search; }).map(function (k) { return c.delete(k); }));
      });
    });
  }).catch(function () { /* sin espacio: no pasa nada */ });
}

self.addEventListener('fetch', function (ev) {
  var req = ev.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // la API, el mapa y las fotos: directo a la red
  if (url.pathname.indexOf('/api/') === 0 || url.pathname.indexOf('/simulado/') === 0 || url.pathname.indexOf('/__simulado/') === 0) return;
  if (req.headers.has('range') || /\.mp3$/.test(url.pathname)) return;

  // La página: primero la red; sin red, la última que llegó.
  if (req.mode === 'navigate') {
    if (url.pathname !== PAGINA && url.pathname !== PAGINA + 'index.html') return;
    ev.respondWith(fetch(req).then(function (r) {
      if (r && r.ok && r.type === 'basic') { var copia = r.clone(); caches.open(VERSION).then(function (c) { return c.put(PAGINA, copia); }).catch(function () { /* nada */ }); }
      return r;
    }, function () {
      return caches.match(PAGINA).then(function (r) { return r || Response.error(); });
    }));
    return;
  }

  if (url.pathname.indexOf(PAGINA) !== 0 && url.pathname !== '/assets/logo-icon.png') return;
  if (url.pathname === PAGINA + 'sw.js') return;
  // Con `?v=` (no cambia nunca): lo guardado primero. Sin versión (iconos, fuentes, el mapa): lo guardado y se pone al
  // día por detrás.
  var traer = function () { return fetch(req).then(function (r) { guardar(req, r); return r; }); };
  if (/[?&]v=/.test(url.search)) {
    ev.respondWith(caches.match(req).then(function (guardada) { return guardada || traer(); }));
    return;
  }
  var deLaRed = traer();
  ev.waitUntil(deLaRed.then(function () { /* nada */ }, function () { /* sin red: queda la guardada */ }));
  ev.respondWith(caches.match(req).then(function (guardada) { return guardada || deLaRed; }));
});

// Al tocar un aviso de pedido nuevo: la pestaña del panel que ya esté abierta (o una nueva) en ese pedido.
self.addEventListener('notificationclick', function (ev) {
  ev.notification.close();
  var datos = ev.notification.data || {};
  var hash = typeof datos.hash === 'string' && /^#[\w/-]{1,60}$/.test(datos.hash) ? datos.hash : '#pedidos';
  ev.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (lista) {
    var abierta = lista.filter(function (c) { return new URL(c.url).pathname.indexOf(PAGINA) === 0; })[0];
    if (abierta) {
      abierta.postMessage({ tipo: 'ir', hash: hash, storeId: datos.storeId != null ? datos.storeId : null });
      return abierta.focus();
    }
    return self.clients.openWindow(PAGINA + hash);
  }));
});
