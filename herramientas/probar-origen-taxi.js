// Prueba de deliservy.com/taxi (30-nov-2026): corre el guion de la página con un navegador simulado y comprueba
// qué código de origen manda (taxi-<origen> y taxi-<origen>-wa) y qué enlace de descarga pone, en 28 casos + ?sin=1.
//   node herramientas/probar-origen-taxi.js taxi/index.html     → «TODO BIEN» o cuántos casos fallan.
// Corre el guion de deliservy.com/taxi con un navegador de mentira y mira qué códigos manda.
const fs = require('fs'), vm = require('vm');
const html = fs.readFileSync(process.argv[2], 'utf8');
const guion = html.match(/<script>\s*\/\/ deliservy\.com\/taxi[\s\S]*?<\/script>/)[0].replace(/^<script>|<\/script>$/g, '');
const ANDROID = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36';
const IG = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 Instagram 350.0.0.0 Android';
const FB = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0.0.0;]';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
function correr(busqueda, ua, ref) {
  const llamadas = [];
  const el = () => { const o = { href: '', hidden: false, className: '', textContent: '', parentNode: { insertBefore() {} }, oyentes: {}, addEventListener(t, f) { this.oyentes[t] = f; } }; return o; };
  const els = {};
  const ctx = {
    navigator: { userAgent: ua }, location: { search: busqueda, origin: 'https://deliservy.com', pathname: '/taxi/' },
    document: { referrer: ref || '', getElementById: (id) => (els[id] = els[id] || el()) },
    URLSearchParams, encodeURIComponent, Image: function () { return {}; },
    fetch: (u) => { llamadas.push(u.split('/').pop()); return Promise.resolve(); },
  };
  vm.runInNewContext(guion, ctx);
  els.wa.oyentes.click && els.wa.oyentes.click();
  return { llamadas, descarga: els.app.href.split('/').pop(), wa: els.wa.href.slice(0, 30) };
}
const casos = [
  ['?gclid=x&gad_source=1&gad_campaignid=24555823891', ANDROID, 'https://www.google.com/', 'taxi-googlebuscador'],
  ['?gclid=x&gad_source=2&gad_campaignid=24543494622', ANDROID, '', 'taxi-googleyoutube'],
  ['?gclid=x', ANDROID, 'android-app://com.google.android.youtube/', 'taxi-googleyoutube'],
  ['?gbraid=x', IPHONE, 'https://www.google.com/', 'taxi-googlebuscador'],
  ['?gclid=x', ANDROID, 'android-app://com.google.android.googlequicksearchbox/', 'taxi-googlebuscador'],
  ['?gclid=x', IPHONE, '', 'taxi-google'],
  ['?gad_source=1', ANDROID, '', 'taxi-google'],
  ['?gclid=x&gad_campaignid=999', ANDROID, 'https://www.youtube.com/', 'taxi-googleyoutube'],
  ['?fbclid=x', IG, '', 'taxi-metainstagram'],
  ['', IG, '', 'taxi-metainstagram'],
  ['?fbclid=x', FB, '', 'taxi-metafacebook'],
  ['?fbclid=x', ANDROID, 'https://l.instagram.com/', 'taxi-metainstagram'],
  ['?fbclid=x', ANDROID, 'https://lm.facebook.com/', 'taxi-metafacebook'],
  ['?fbclid=x', IPHONE, '', 'taxi-meta'],
  ['', ANDROID, 'android-app://com.google.android.youtube/', 'taxi-youtube'],
  ['?c=Prueba-1', IG, '', 'taxi-prueba1'],
  ['', ANDROID, '', 'taxi-directo'],
  ['', ANDROID, 'https://www.google.com/', 'taxi-directo'],
  ['?gclid=x', ANDROID, 'https://googleads.g.doubleclick.net/pagead/ads?x=1', 'taxi-google'],
  ['?gclid=x', ANDROID, 'https://tpc.googlesyndication.com/x', 'taxi-google'],
  ['?gclid=x&gad_campaignid=constructor', ANDROID, '', 'taxi-google'],
  ['?gclid=x&gad_campaignid=__proto__', ANDROID, 'https://www.google.co.ve/', 'taxi-googlebuscador'],
  ['?gclid=x', ANDROID, 'https://m.youtube.com/watch?v=1', 'taxi-googleyoutube'],
  ['?gclid=x', ANDROID, 'https://www.google.co.ve/search?q=taxi', 'taxi-googlebuscador'],
  ['', ANDROID, 'https://deliservy.com/?utm_source=youtube', 'taxi-directo'],
  ['?gclid=x', ANDROID, 'https://deliservy.com/?q=google', 'taxi-google'],
  ['?fbclid=x', ANDROID, 'https://m.facebook.com/', 'taxi-metafacebook'],
  ['?fbclid=x', ANDROID, 'https://notinstagram.com.evil.net/', 'taxi-meta'],
];
let mal = 0;
for (const [b, ua, ref, esperado] of casos) {
  const r = correr(b, ua, ref);
  const ok = r.llamadas[0] === esperado && r.llamadas[1] === esperado + '-wa' && r.descarga === (esperado.startsWith('taxi-meta') ? 'meta-taxi' : 'google-taxi');
  if (!ok) mal++;
  console.log(ok ? 'OK ' : 'MAL', (b || '(nada)').padEnd(48), (ref || '').padEnd(52), JSON.stringify(r));
}
// ?sin=1 no cuenta la visita
const s = correr('?sin=1', ANDROID, '');
console.log(s.llamadas[0] === 'taxi-directo-wa' && s.llamadas.length === 1 ? 'OK ' : 'MAL', '?sin=1 solo cuenta el toque', JSON.stringify(s.llamadas));
console.log(mal ? `${mal} MAL` : 'TODO BIEN');
