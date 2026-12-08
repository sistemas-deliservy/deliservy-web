<?php
/*
 * «DESCARGA LA APP» EN deliservy.com, DENTRO DE INSTAGRAM, FACEBOOK, MESSENGER, TIKTOK… (7-dic-2026).
 *
 * Gilberth: «ya no podemos mostrar los de la API». Los mensajes llevan deliservy.com/app y deliservy.com/r/<código>.
 * En un navegador normal, el `.htaccess` de app/ y de r/ salta directo a api.deliservy.site/api/referral/r/<código>
 * (cuenta la visita con la IP de verdad y manda a la tienda: iPhone → App Store, Android → Google Play, computadora →
 * deliservy.com); la barra nunca se queda en la API porque son saltos 302.
 *
 * Dentro de las apps de redes la API no salta: enseña una «página puente» con el botón de la tienda, y esa página se
 * quedaría en api.deliservy.site. Por eso esos navegadores vienen AQUÍ: se le pide la página a la API como si fuera el
 * visitante (su User-Agent, idioma e IP) y se devuelve tal cual, así que la barra sigue en deliservy.com. La visita
 * se cuenta igual, con su código.
 *
 * Si la API contesta un salto a una tienda, se da el mismo salto. Si no contesta a tiempo o contesta otra cosa, el
 * visitante va al enlace de la API (nunca se queda sin la tienda). Nada se guarda ni se escribe aquí.
 */
declare(strict_types=1);

ini_set('display_errors', '0');

const API_DE_DELISERVY = 'https://api.deliservy.site';
const SEGUNDOS_PARA_CONECTAR = 3;
const SEGUNDOS_EN_TOTAL = 6;
const TAMANO_MAXIMO = 262144; // 256 KB: la página puente pesa ~1 KB

/** Los saltos que se repiten tal cual: solo a las dos tiendas y a la web. */
const SALTOS_PERMITIDOS = [
    'https://apps.apple.com/',
    'https://play.google.com/',
    'https://deliservy.com',
    'https://www.deliservy.com',
];

/** La API: la de siempre. Solo una prueba local puede cambiarla, y solo por un localhost. */
function base_de_la_api(): string
{
    $b = $_SERVER['DELISERVY_API_PRUEBA'] ?? getenv('DELISERVY_API_PRUEBA');
    if (is_string($b) && preg_match('#^http://(127\.0\.0\.1|localhost):\d{2,5}$#', $b)) {
        return $b;
    }
    return API_DE_DELISERVY;
}

function sin_cache(): void
{
    header_remove('X-Powered-By');
    header('Cache-Control: no-store');
    header('X-Robots-Tag: noindex');
    header('X-Content-Type-Options: nosniff');
}

function saltar(string $a): void
{
    sin_cache();
    header('Location: ' . $a, true, 302);
    exit;
}

function no_esta(): void
{
    http_response_code(404);
    sin_cache();
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<meta name="robots" content="noindex"><title>Deliservy</title></head>'
        . '<body style="font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:48px 16px">'
        . '<h1 style="font-size:22px">Esto ya no está disponible</h1>'
        . '<p><a href="https://deliservy.com/app" style="color:#e41616;font-weight:700">Descargar Deliservy</a></p></body></html>';
    exit;
}

/** Una cabecera del visitante, sin saltos de línea ni caracteres de control, y corta. */
function del_visitante(string $nombre, int $largo): ?string
{
    $v = $_SERVER[$nombre] ?? '';
    if (!is_string($v) || $v === '') {
        return null;
    }
    $v = substr((string) preg_replace('/[\x00-\x1F\x7F]/', '', $v), 0, $largo);
    return $v === '' ? null : $v;
}

/** Con cURL (lo normal en Ferozo), sin seguir saltos. `null` si no hay cURL. */
function pedir_con_curl(string $url, array $cabeceras): ?array
{
    if (!function_exists('curl_init')) {
        return null;
    }
    $cuerpo = '';
    $c = curl_init($url);
    curl_setopt_array($c, [
        CURLOPT_HTTPHEADER => $cabeceras,
        CURLOPT_CONNECTTIMEOUT => SEGUNDOS_PARA_CONECTAR,
        CURLOPT_TIMEOUT => SEGUNDOS_EN_TOTAL,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_ENCODING => '',
        CURLOPT_WRITEFUNCTION => function ($_c, string $trozo) use (&$cuerpo): int {
            $cuerpo .= $trozo;
            return strlen($cuerpo) > TAMANO_MAXIMO ? 0 : strlen($trozo);
        },
    ]);
    $ok = curl_exec($c);
    $estado = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
    $tipo = (string) curl_getinfo($c, CURLINFO_CONTENT_TYPE);
    $salto = (string) (curl_getinfo($c, CURLINFO_REDIRECT_URL) ?: '');
    unset($c);
    if ($ok === false) {
        return ['estado' => 0, 'tipo' => '', 'cuerpo' => '', 'salto' => ''];
    }
    return ['estado' => $estado, 'tipo' => $tipo, 'cuerpo' => $cuerpo, 'salto' => $salto];
}

/** Sin cURL: con el «http» de PHP, si el hosting lo deja. `null` si tampoco. */
function pedir_con_php(string $url, array $cabeceras): ?array
{
    if (!filter_var(ini_get('allow_url_fopen'), FILTER_VALIDATE_BOOLEAN)) {
        return null;
    }
    $contexto = stream_context_create(['http' => [
        'method' => 'GET', 'header' => implode("\r\n", $cabeceras), 'timeout' => SEGUNDOS_EN_TOTAL,
        'follow_location' => 0, 'max_redirects' => 0, 'ignore_errors' => true,
    ]]);
    $cuerpo = @file_get_contents($url, false, $contexto, 0, TAMANO_MAXIMO + 1);
    $lineas = function_exists('http_get_last_response_headers') ? (http_get_last_response_headers() ?? []) : ($http_response_header ?? []);
    if ($cuerpo === false || !$lineas) {
        return ['estado' => 0, 'tipo' => '', 'cuerpo' => '', 'salto' => ''];
    }
    $estado = preg_match('#^HTTP/\S+\s+(\d{3})#', (string) $lineas[0], $m) ? (int) $m[1] : 0;
    $tipo = '';
    $salto = '';
    foreach ($lineas as $l) {
        if (stripos((string) $l, 'Content-Type:') === 0) {
            $tipo = trim(substr((string) $l, 13));
        } elseif (stripos((string) $l, 'Location:') === 0) {
            $salto = trim(substr((string) $l, 9));
        }
    }
    return ['estado' => $estado, 'tipo' => $tipo, 'cuerpo' => (string) $cuerpo, 'salto' => $salto];
}

function es_salto_permitido(string $a): bool
{
    if ($a === '' || preg_match('/[\x00-\x20\x7F]/', $a)) {
        return false;
    }
    foreach (SALTOS_PERMITIDOS as $p) {
        if ($a === $p || strncmp($a, rtrim($p, '/') . '/', strlen(rtrim($p, '/')) + 1) === 0) {
            return true;
        }
    }
    return false;
}

// ── Qué se pide ─────────────────────────────────────────────────────────────

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($metodo !== 'GET' && $metodo !== 'HEAD') {
    sin_cache();
    http_response_code(405);
    header('Allow: GET, HEAD');
    exit;
}

$codigo = $_GET['c'] ?? '';
if (!is_string($codigo) || !preg_match('/^[A-Za-z0-9_-]{1,60}$/', $codigo)) {
    no_esta();
}
$ruta = '/api/referral/r/' . $codigo;

// ── Se le pide a la API, como si fuera el visitante ─────────────────────────

$cabeceras = ['Accept: text/html', 'X-Deliservy-Desde: deliservy.com'];
foreach ([['HTTP_USER_AGENT', 'User-Agent', 512], ['HTTP_ACCEPT_LANGUAGE', 'Accept-Language', 128]] as [$var, $nombre, $largo]) {
    $v = del_visitante($var, $largo);
    if ($v !== null) {
        $cabeceras[] = $nombre . ': ' . $v;
    }
}
$ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
if (filter_var($ip, FILTER_VALIDATE_IP)) {
    $cabeceras[] = 'X-Forwarded-For: ' . $ip;
    $cabeceras[] = 'X-Real-IP: ' . $ip;
}

$r = pedir_con_curl(base_de_la_api() . $ruta, $cabeceras) ?? pedir_con_php(base_de_la_api() . $ruta, $cabeceras);

// La API manda a una tienda (o a la web): el mismo salto, desde aquí.
if ($r !== null && in_array($r['estado'], [301, 302, 303, 307, 308], true) && es_salto_permitido($r['salto'])) {
    saltar($r['salto']);
}

// La página puente: tal cual.
if ($r !== null && $r['estado'] === 200 && stripos($r['tipo'], 'text/html') === 0
    && $r['cuerpo'] !== '' && strlen($r['cuerpo']) <= TAMANO_MAXIMO) {
    http_response_code(200);
    sin_cache();
    header('Content-Type: text/html; charset=utf-8');
    header('X-Frame-Options: SAMEORIGIN');
    header("Content-Security-Policy: frame-ancestors 'self'");
    echo $r['cuerpo'];
    exit;
}

// La API no contestó como debía: que no se quede sin la tienda.
saltar(base_de_la_api() . $ruta);
