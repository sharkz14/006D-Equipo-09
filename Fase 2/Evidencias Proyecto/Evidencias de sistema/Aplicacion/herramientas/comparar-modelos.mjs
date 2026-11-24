/**
 * Kinetia · compara dos modelos de IA con las mismas pruebas (evaluación con el preparador y tiempos de respuesta).
 *
 * Lee los resultados que dejan evaluar-ia-preparador.mjs y medir-tiempos-ia.mjs con una etiqueta por modelo y calcula,
 * para cada uno: coincidencia con el preparador, consistencia entre repeticiones, errores, tiempos, tokens y costo por
 * rutina. No llama a la API ni necesita la clave.
 *
 * Uso (en la carpeta del proyecto):
 *   node herramientas\comparar-modelos.mjs haiku sonnet
 *   → lee resultado_evaluacion_ia_haiku.json, resultado_evaluacion_ia_sonnet.json,
 *     resultado_tiempos_ia_haiku.json y resultado_tiempos_ia_sonnet.json (los de tiempos son opcionales)
 * Resultado: herramientas\resultado_comparacion_modelos.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const etiquetas = process.argv.slice(2).map((e) => e.replace(/[^a-z0-9_-]/gi, '')).filter(Boolean);
if (etiquetas.length < 2) {
  console.error('Uso: node herramientas\\comparar-modelos.mjs <etiqueta1> <etiqueta2>   (por ejemplo: haiku sonnet)');
  process.exit(1);
}

// Precios de la API por millón de tokens (platform.claude.com, consultados el 24-11-2026; Haiku: prompts ≤ 100.000).
const PRECIOS = {
  'claude-haiku-5-5': { entrada: 0.10, salida: 0.50 },
  'claude-sonnet-5-5': { entrada: 2, salida: 10 },
  'claude-opus-5-5': { entrada: 4, salida: 20 },
};
const LIMITE_APP_MS = 45000;

const { casos } = JSON.parse(fs.readFileSync(path.join(aqui, 'casos_evaluacion_ia.json'), 'utf8'));
const porId = new Map(casos.map((c) => [c.id, c]));
const leer = (nombre) => {
  const ruta = path.join(aqui, nombre);
  return fs.existsSync(ruta) ? JSON.parse(fs.readFileSync(ruta, 'utf8')) : null;
};
const promedio = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const percentil = (xs, q) => {
  const o = [...xs].sort((a, b) => a - b);
  return o.length ? o[Math.min(o.length - 1, Math.ceil(q * o.length) - 1)] : null;
};

function analizar(etiqueta) {
  const ev = leer(`resultado_evaluacion_ia_${etiqueta}.json`);
  if (!ev) throw new Error(`No existe resultado_evaluacion_ia_${etiqueta}.json`);
  const ti = leer(`resultado_tiempos_ia_${etiqueta}.json`);
  const modelo = ev.modelo;
  const ok = ev.resultados.filter((r) => !r.error);
  const conPreferencia = ok.filter((r) => r.preferencia !== 'EMPATE');

  // Por historia: la elección más repetida entre las repeticiones (mayoría).
  const historias = new Map();
  for (const r of ok) {
    if (!historias.has(r.id)) historias.set(r.id, []);
    historias.get(r.id).push(r.eleccion);
  }
  let coincideMayoria = 0; let conMayoria = 0; let consistentes = 0; let aceptables = 0;
  for (const [id, elecciones] of historias) {
    const caso = porId.get(id);
    const cuenta = elecciones.reduce((m, e) => m.set(e, (m.get(e) ?? 0) + 1), new Map());
    const [mayoria] = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0];
    if (cuenta.size === 1) consistentes += 1;
    if (caso.preferencia !== 'EMPATE') { conMayoria += 1; if (mayoria === caso.preferencia) coincideMayoria += 1; }
    // "AMBAS": cualquier variante le parece aceptable al preparador; "SOLO LA PREFERIDA": solo la que prefirió.
    if (caso.aceptables === 'AMBAS' || mayoria === caso.preferencia) aceptables += 1;
  }

  // Tokens: de la evaluación y de la medición de tiempos (respuestas correctas con dato).
  const conTokens = [...ok, ...(ti?.resultados ?? []).filter((r) => r.ok)]
    .filter((r) => Number.isFinite(r.tokens_entrada) && Number.isFinite(r.tokens_salida));
  const entrada = promedio(conTokens.map((r) => r.tokens_entrada));
  const salida = promedio(conTokens.map((r) => r.tokens_salida));
  const precio = PRECIOS[modelo];
  const costoRutina = precio && entrada != null ? (entrada * precio.entrada + salida * precio.salida) / 1e6 : null;

  const tiempos = (ti?.resultados ?? []).filter((r) => r.ok).map((r) => r.ms);
  return {
    etiqueta, modelo,
    consultas: ev.resultados.length, errores: ev.resultados.length - ok.length,
    coincidencia_respuestas: { coinciden: conPreferencia.filter((r) => r.eleccion === r.preferencia).length,
      de: conPreferencia.length },
    coincidencia_historias: { coinciden: coincideMayoria, de: conMayoria },
    historias_consistentes: { consistentes, de: historias.size },
    eleccion_aceptable: { aceptables, de: historias.size },
    tiempos: tiempos.length ? {
      respuestas: (ti?.resultados ?? []).length, correctas: tiempos.length,
      promedio_ms: Math.round(promedio(tiempos)), mediana_ms: percentil(tiempos, 0.5), p90_ms: percentil(tiempos, 0.9),
      maximo_ms: Math.max(...tiempos), sobre_45_s: tiempos.filter((ms) => ms > LIMITE_APP_MS).length,
    } : null,
    tokens: entrada != null ? { respuestas_con_dato: conTokens.length, entrada_promedio: Math.round(entrada),
      salida_promedio: Math.round(salida) } : null,
    costo_usd: costoRutina != null ? { por_rutina: Number(costoRutina.toFixed(5)),
      por_1000_rutinas: Number((costoRutina * 1000).toFixed(2)) } : null,
  };
}

const res = etiquetas.map(analizar);
fs.writeFileSync(path.join(aqui, 'resultado_comparacion_modelos.json'), JSON.stringify({
  version: 'comparacion-modelos-0.1', fecha: new Date().toISOString(), precios_usd_por_millon: PRECIOS, modelos: res,
}, null, 2) + '\n');

const s = (ms) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)} s`);
const f = (o, a, b) => (o ? `${o[a]} de ${o[b]}` : '—');
const filas = [
  ['Coincide con el preparador (historias)', (r) => f(r.coincidencia_historias, 'coinciden', 'de')],
  ['Coincide con el preparador (respuestas)', (r) => f(r.coincidencia_respuestas, 'coinciden', 'de')],
  ['Elección aceptable para el preparador', (r) => f(r.eleccion_aceptable, 'aceptables', 'de')],
  ['Misma elección en todas las repeticiones', (r) => f(r.historias_consistentes, 'consistentes', 'de')],
  ['Respuestas con error', (r) => `${r.errores} de ${r.consultas}`],
  ['Tiempo promedio', (r) => s(r.tiempos?.promedio_ms)],
  ['Tiempo: 90 % bajo', (r) => s(r.tiempos?.p90_ms)],
  ['Tiempo máximo', (r) => s(r.tiempos?.maximo_ms)],
  ['Sobre 45 s', (r) => (r.tiempos ? String(r.tiempos.sobre_45_s) : '—')],
  ['Tokens por rutina (entrada / salida)', (r) => (r.tokens ? `${r.tokens.entrada_promedio} / ${r.tokens.salida_promedio}` : '—')],
  ['Costo por rutina (USD)', (r) => (r.costo_usd ? r.costo_usd.por_rutina.toFixed(4) : '—')],
  ['Costo por 1.000 rutinas (USD)', (r) => (r.costo_usd ? r.costo_usd.por_1000_rutinas.toFixed(2) : '—')],
];
const ancho = Math.max(...filas.map(([t]) => t.length));
console.log(`${''.padEnd(ancho)}  ${res.map((r) => r.modelo.padEnd(20)).join('')}`);
for (const [t, fn] of filas) console.log(`${t.padEnd(ancho)}  ${res.map((r) => fn(r).padEnd(20)).join('')}`);
console.log('\nGuardado en herramientas\\resultado_comparacion_modelos.json. Avísale a Claude para el análisis.');
