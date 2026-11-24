/* Kinetia · pruebas de qué hace la app cuando algo falla varias veces:
 * la IA (reintento y aviso tras 3 fallas), un ejercicio que la persona no logra en 3 sesiones y el dolor repetido.
 * Uso: node prueba_fallas.mjs <build_app_compilada> <carpeta_servidor>
 */
import assert from 'node:assert';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [buildDir, servidorDir] = process.argv.slice(2);
const require = createRequire(import.meta.url);
const gen = require(path.resolve(buildDir, 'lib/generador.js'));
const ses = require(path.resolve(buildDir, 'lib/sesion.js'));
const carga = require(path.resolve(buildDir, 'lib/carga-perfil.js'));
const ia = require(path.resolve(buildDir, 'lib/ia/rutina-ia.js'));
const srv = await import(pathToFileURL(path.resolve(servidorDir, 'kinetia-ia.mjs')).href);

const resultados = []; let fallos = 0;
async function prueba(nombre, fn) {
  try { const d = await fn(); resultados.push({ nombre, ok: true, ...(d ? { detalle: d } : {}) }); }
  catch (e) { fallos += 1; resultados.push({ nombre, ok: false, error: e.message }); }
}

const BASE = { nivel: 'I', equipo: 'PC', duracion: 30, filtroSuperado: true, modo: 'borrador',
  excluir: { ids: [], familias: [], tags: [] } };
const PERFIL = { edad: 30, pesoKg: 60, estaturaCm: 165, nivel: 'I' };
const AHORA = new Date(2026, 10, 24, 18, 0);
const OPC = { url: 'https://kinetia.pages.dev/api/rutina', reintentoMs: 1 };

// ---------- IA: reintento y fallas seguidas ----------
/** Servicio falso: `pasos` dice qué hace en cada llamada ('ok', 'red', un código HTTP o 'lento'). */
function servicio(pasos) {
  const llamadas = [];
  const fetchImpl = async (url, op) => {
    const paso = pasos[Math.min(llamadas.length, pasos.length - 1)];
    llamadas.push(paso);
    if (paso === 'red') throw new TypeError('Network request failed');
    if (paso === 'lento') {
      return new Promise((_, rechazar) => op.signal.addEventListener('abort',
        () => rechazar(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    }
    if (typeof paso === 'number') return new Response(JSON.stringify({ error: 'x' }), { status: paso });
    return new Response(JSON.stringify(srv.respuestaSimulada(JSON.parse(op.body))), { status: 200 });
  };
  return { fetchImpl, llamadas };
}

await prueba('IA: una falla rápida (servicio caído) se reintenta una vez y la segunda vez responde', async () => {
  const s = servicio([503, 'ok']);
  const r = await ia.generarRutinaConIA(BASE, PERFIL, { ...OPC, fetchImpl: s.fetchImpl });
  assert.strictEqual(r.origen, 'ia');
  assert.strictEqual(s.llamadas.length, 2);
  const s2 = servicio(['red', 'ok']);
  const r2 = await ia.generarRutinaConIA(BASE, PERFIL, { ...OPC, fetchImpl: s2.fetchImpl });
  assert.strictEqual(r2.origen, 'ia');
  return `503 → reintento → IA · sin conexión → reintento → IA`;
});

await prueba('IA: si vuelve a fallar, rutina por reglas con el motivo (solo un reintento)', async () => {
  const s = servicio(['red', 'red', 'red']);
  const r = await ia.generarRutinaConIA(BASE, PERFIL, { ...OPC, fetchImpl: s.fetchImpl });
  assert.strictEqual(r.origen, 'reglas');
  assert.strictEqual(r.intentoIA, true);
  assert.strictEqual(s.llamadas.length, 2);
  assert.match(r.aviso, /No se pudo conectar/);
  assert.ok(r.rutina.principal.length > 0);
  return `${s.llamadas.length} llamadas · «${r.aviso}»`;
});

await prueba('IA: no se reintenta si ya esperó el máximo, si el servicio rechazó la solicitud o si la respuesta no es válida', async () => {
  const lento = servicio(['lento', 'ok']);
  const r1 = await ia.generarRutinaConIA(BASE, PERFIL, { ...OPC, timeoutMs: 30, fetchImpl: lento.fetchImpl });
  assert.strictEqual(r1.origen, 'reglas'); assert.strictEqual(lento.llamadas.length, 1);
  assert.match(r1.aviso, /tardó demasiado/);
  const rechazo = servicio([403, 'ok']);
  const r2 = await ia.generarRutinaConIA(BASE, PERFIL, { ...OPC, fetchImpl: rechazo.fetchImpl });
  assert.strictEqual(r2.origen, 'reglas'); assert.strictEqual(rechazo.llamadas.length, 1);
  const invalida = { llamadas: [], fetchImpl: async () => { invalida.llamadas.push(1);
    return new Response(JSON.stringify({ modelo: 'x', resumen: 'x', cupos: [{ familia: 'sentadilla', ejercicio: 'K99',
      series: 1, intensidad: 'completa', descanso: 'estandar', motivo: 'x' }] }), { status: 200 }); } };
  const r3 = await ia.generarRutinaConIA(BASE, PERFIL, { ...OPC, fetchImpl: invalida.fetchImpl });
  assert.strictEqual(r3.origen, 'reglas'); assert.strictEqual(invalida.llamadas.length, 1);
  return 'tardanza: 1 llamada · 403: 1 llamada · respuesta inválida: 1 llamada';
});

await prueba('IA: la cuenta de fallas seguidas llega a 3 (aviso) y vuelve a 0 cuando la IA responde', async () => {
  const falla = { origen: 'reglas', intentoIA: true };
  const sinIntento = { origen: 'reglas', intentoIA: false };
  const bien = { origen: 'ia' };
  let n = 0;
  for (const r of [falla, falla, sinIntento, falla]) n = ia.contarFallasIA(n, r);
  assert.strictEqual(n, 3);
  assert.ok(n >= ia.FALLAS_IA_AVISO);
  assert.strictEqual(ia.contarFallasIA(n, bien), 0);
  const sinUrl = await ia.generarRutinaConIA(BASE, PERFIL, {});
  assert.strictEqual(sinUrl.intentoIA, false);
  return `falla, falla, (sin intento), falla → ${n} · responde → 0`;
});

// ---------- Ejercicio no logrado en 3 sesiones ----------
const SESION = [['K01', 2], ['K03', 2], ['K09', 2], ['K08', 2], ['K12', 2]];
/** Sesión de I30_PC; `hechas` cambia las series hechas de algunos ejercicios. */
function sesion(diasAtras, { hechas = {}, esfuerzo = 'adecuada', dolor = false, detenida = false, lista = SESION } = {}) {
  const ejercicios = lista.map(([id, s]) => ({ id, series: s, hechas: hechas[id] ?? s }));
  return ses.validarRegistro({ fecha: new Date(2026, 10, 24 - diasAtras, 10).toISOString(), plantilla: 'I30_PC',
    nivel: 'I', duracionMin: 30, origen: 'ia', ejercicios,
    completada: !detenida && ejercicios.every((e) => e.hechas >= e.series), detenidaPorDolor: detenida, esfuerzo,
    dolor: dolor || detenida });
}
const falla = (d, extra = {}) => sesion(d, { hechas: { K08: 1 }, esfuerzo: 'dificil', ...extra });

await prueba('No logrado con versión más fácil: el puente a una pierna, 3 veces sin completar → puente bilateral', () => {
  const ajustes = ses.ejerciciosNoLogrados([falla(0), falla(2), falla(4)], AHORA);
  assert.deepStrictEqual(ajustes, [{ id: 'K08', accion: 'cambiar', a: 'K06' }]);
  // La app lo excluye: en el cupo del puente queda la versión más fácil, con y sin IA.
  const entrada = { ...BASE, excluir: { ids: ['K08'], familias: [], tags: [] } };
  const plan = gen.planCupos(entrada);
  const puente = plan.cupos.find((c) => c.familia === 'puente');
  assert.ok(!puente.candidatos.some((c) => c.id === 'K08') && puente.candidatos.some((c) => c.id === 'K06'));
  assert.ok(gen.generateRoutine(entrada).principal.some((x) => x.id === 'K06'));
  const sol = ia.prepararSolicitudIA(entrada, PERFIL);
  assert.ok(!JSON.stringify(sol).includes('"K08"'));
  return 'K08 → K06 en la rutina por reglas y en las opciones que recibe la IA';
});

await prueba('No logrado sin versión más fácil: se mantiene con menos repeticiones y se explica el motivo', () => {
  const s = (d) => sesion(d, { hechas: { K01: 1 }, esfuerzo: 'dificil' });
  assert.deepStrictEqual(ses.ejerciciosNoLogrados([s(0), s(2), s(4)], AHORA), [{ id: 'K01', accion: 'reducir' }]);
  const normal = gen.generateRoutine(BASE).principal.find((x) => x.id === 'K01');
  const conAjuste = gen.generateRoutine({ ...BASE, perfilCarga: { edad: 30, pesoKg: 60, estaturaCm: 165 },
    noLogrados: ['K01'] });
  const k01 = conAjuste.principal.find((x) => x.id === 'K01');
  assert.ok(k01.dosis.cantidad < normal.dosis.cantidad, 'Debe bajar las repeticiones');
  assert.ok(k01.ajustePerfil.reglas.includes('no_logrado'));
  assert.ok(conAjuste.cargaPerfil.reglas.includes('no_logrado'));
  const sol = ia.prepararSolicitudIA({ ...BASE, noLogrados: ['K01'] }, PERFIL);
  const cand = sol.cupos.flatMap((c) => c.candidatos).find((c) => c.id === 'K01');
  assert.strictEqual(cand.tope_intensidad, 'reducida');
  assert.ok(sol.ajustes_perfil.includes(carga.REGLAS_CARGA.no_logrado.texto));
  srv.validarSolicitud(sol);
  return `K01: ${normal.dosis.cantidad} → ${k01.dosis.cantidad} repeticiones · la IA recibe el límite y el motivo`;
});

await prueba('No cuenta como no logrado: sesiones detenidas por dolor, ejercicios a los que no llegó, solo 2 fallas o un logro entre medio', () => {
  const conDolor = [falla(0), falla(2, { detenida: true }), falla(4)];
  assert.deepStrictEqual(ses.ejerciciosNoLogrados(conDolor, AHORA), []);
  // Abandonó antes del puente: no hizo K08 ni los siguientes → sin dato para K08.
  const abandono = (d) => sesion(d, { hechas: { K08: 0, K12: 0 }, esfuerzo: 'adecuada' });
  assert.deepStrictEqual(ses.ejerciciosNoLogrados([abandono(0), abandono(2), abandono(4)], AHORA)
    .filter((a) => a.id === 'K08'), []);
  // En cambio, si lo saltó y siguió con el dead bug, sí cuenta.
  const salto = (d) => sesion(d, { hechas: { K08: 0 }, esfuerzo: 'adecuada' });
  assert.deepStrictEqual(ses.ejerciciosNoLogrados([salto(0), salto(2), salto(4)], AHORA)
    .map((a) => a.id), ['K08']);
  assert.deepStrictEqual(ses.ejerciciosNoLogrados([falla(0), falla(2)], AHORA), []);
  assert.deepStrictEqual(ses.ejerciciosNoLogrados([falla(0), sesion(2), falla(4), falla(6)], AHORA), []);
  return 'dolor · abandono antes del ejercicio · 2 fallas · logro entre medio → sin ajuste; saltarlo sí cuenta';
});

await prueba('El ajuste se levanta con 2 sesiones seguidas fáciles y completas, o a los 30 días', () => {
  // Mientras el ajuste está activo, la rutina trae el puente bilateral (K06) en vez del puente a una pierna (K08).
  const conK06 = SESION.map(([id, n]) => [id === 'K08' ? 'K06' : id, n]);
  const facil = (d) => sesion(d, { esfuerzo: 'facil', lista: conK06 });
  const fallas = [falla(4), falla(6), falla(8)];
  assert.strictEqual(ses.ejerciciosNoLogrados([facil(2), ...fallas], AHORA).length, 1);
  assert.deepStrictEqual(ses.ejerciciosNoLogrados([facil(0), facil(2), ...fallas], AHORA), []);
  assert.deepStrictEqual(ses.ejerciciosNoLogrados([falla(31), falla(33), falla(35)], AHORA), []);
  return '1 fácil: sigue · 2 fáciles: se levanta · fallas de hace más de 30 días: no aplica';
});

// ---------- Dolor repetido ----------
await prueba('Dolor: se cuentan las sesiones seguidas con dolor desde la más reciente (3 → aviso firme)', () => {
  const dolor = (d, detenida = false) => sesion(d, { dolor: !detenida, detenida });
  assert.strictEqual(ses.sesionesSeguidasConDolor([dolor(0, true), dolor(2), dolor(4, true)]), 3);
  assert.ok(ses.sesionesSeguidasConDolor([dolor(0), dolor(2), dolor(4)]) >= ses.SESIONES_DOLOR_AVISO);
  assert.strictEqual(ses.sesionesSeguidasConDolor([dolor(0), dolor(2), sesion(4), dolor(6)]), 2);
  assert.strictEqual(ses.sesionesSeguidasConDolor([sesion(0), dolor(2), dolor(4), dolor(6)]), 0);
  return '3 seguidas → 3 · una sin dolor corta la cuenta';
});

fs.writeFileSync('resultado_prueba_fallas.json', JSON.stringify({ version: 'fallas-0.1', fecha: new Date().toISOString(),
  resultados }, null, 2) + '\n');
for (const r of resultados) console.log(`${r.ok ? '✓' : '✗'} ${r.nombre}${r.ok ? '' : ` → ${r.error}`}`);
console.log(`\n${resultados.length - fallos}/${resultados.length} pruebas correctas.`);
process.exit(fallos ? 1 : 0);
