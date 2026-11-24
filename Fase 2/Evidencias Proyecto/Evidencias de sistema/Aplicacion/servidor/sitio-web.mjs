/**
 * Kinetia web: la app y el servicio de IA en un solo sitio de Cloudflare Pages.
 * `herramientas/preparar-web.mjs` copia este archivo, con kinetia-ia.mjs incluido, como `_worker.js`.
 *
 * - POST /api/rutina → el mismo servicio de IA que servidor/local.mjs. La clave se guarda como variable
 *   secreta del proyecto en Cloudflare (ANTHROPIC_API_KEY): nunca viaja en la página ni en la app.
 *   Lo pueden usar la propia página y la app instalada (APK), que se identifica con la contraseña de la app
 *   (secreto KINETIA_TOKEN_APP en Cloudflare; la app la envía en la cabecera x-kinetia-token).
 * - GET /api/estado → indica si la clave está configurada, sin mostrarla.
 * - Todo lo demás → los archivos de la app web, con las cabeceras de aislamiento que exige expo-sqlite
 *   (SharedArrayBuffer) para guardar el perfil y las sesiones en el navegador.
 */
import { MODELO_POR_DEFECTO, VERSION_CONTRATO, manejarSolicitud } from './kinetia-ia.mjs';

const AISLAMIENTO = {
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
  'cross-origin-resource-policy': 'same-origin',
};

function json(estado, datos) {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export async function manejarSitio(request, env = {}) {
  const url = new URL(request.url);

  if (url.pathname === '/api/estado') {
    const modo = env.KINETIA_SIMULADO === '1' ? 'simulado' : env.ANTHROPIC_API_KEY ? 'claude' : 'sin_clave';
    return json(200, {
      servicio: 'kinetia-ia', contrato: VERSION_CONTRATO, modo,
      modelo: modo === 'claude' ? env.KINETIA_MODELO || MODELO_POR_DEFECTO : null,
    });
  }

  if (url.pathname === '/api/rutina') {
    // Pueden pedir rutinas la propia página (el navegador envía siempre Origin en un POST) y la app instalada, que no
    // envía Origin pero trae la contraseña de la app. Esa contraseña va dentro del APK, así que solo frena el uso
    // casual: la protección final del saldo es el límite de gasto mensual de la cuenta de Anthropic.
    const origen = request.headers.get('origin');
    const desdeLaPagina = origen === url.origin;
    const desdeLaApp = !origen && Boolean(env.KINETIA_TOKEN_APP) &&
      request.headers.get('x-kinetia-token') === env.KINETIA_TOKEN_APP;
    if (request.method !== 'OPTIONS' && !desdeLaPagina && !desdeLaApp) {
      return json(403, { error: 'Origen no permitido.' });
    }
    return manejarSolicitud(request, env);
  }

  if (url.pathname.startsWith('/api/')) return json(404, { error: 'No existe.' });

  const archivo = await env.ASSETS.fetch(request);
  const respuesta = new Response(archivo.body, archivo);
  for (const [nombre, valor] of Object.entries(AISLAMIENTO)) respuesta.headers.set(nombre, valor);
  return respuesta;
}

export default { fetch: (request, env) => manejarSitio(request, env) };
