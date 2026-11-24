/**
 * Sesión guiada: convierte una rutina en pasos y tramos (series, lados, descansos), y define el registro
 * que se guarda al terminar y el resumen que recibe la IA para la próxima rutina.
 * Sin React ni SQLite, para poder probarlo.
 */
import type { Level, PrincipalExercise, RoutineResult, SequenceBlock } from './generador';
import { FICHAS } from './fichas';

export type Esfuerzo = 'facil' | 'adecuada' | 'dificil';
export const TEXTO_ESFUERZO: Record<Esfuerzo, string> = { facil: 'Fácil', adecuada: 'Adecuada', dificil: 'Difícil' };

/** Un tramo de trabajo con `segundos` se cronometra; sin segundos, la persona marca «Listo». */
export type Tramo =
  | { tipo: 'trabajo'; titulo: string; detalle: string; segundos: number | null; finDeSerie: number | null }
  | { tipo: 'descanso'; titulo: string; segundos: number };

export interface PasoSesion {
  clave: string;
  fase: 'preparacion' | 'principal' | 'cierre';
  id: string;
  nombre: string;
  /** «Calentamiento», «Prueba suave», «Ejercicio 2 de 5» o «Cierre». */
  etiqueta: string;
  dosis: string | null;
  /** Indicación de cambio de posición antes de empezar el paso. */
  cambioPosicion: string | null;
  pasos: string[];
  puntos: string[];
  errores: string[];
  /** Instrucciones escritas por Kinetia (sin ficha) o ausentes. */
  origenInstrucciones: 'ficha' | 'kinetia' | 'pendiente';
  tramos: Tramo[];
  /** Solo en principales: para registrar las series hechas. */
  seriesPlan: number | null;
}

const LUGAR: Record<string, string> = {
  de_pie: 'de pie',
  boca_arriba: 'boca arriba en el suelo',
  cuadrupedia: 'en cuadrupedia, con manos y rodillas en el suelo',
  lateral: 'de lado en el suelo',
};

/** Calentamiento y vuelta a la calma no tienen ficha: texto propio de Kinetia, pendiente de revisión. */
const AUXILIARES: Record<string, { nombre: string; pasos: string[] }> = {
  P01: { nombre: 'Marcha', pasos: ['Marcha en el lugar a un ritmo cómodo.', 'Mueve los brazos de forma natural y respira con normalidad.'] },
  P02: { nombre: 'Marcha y giros de hombros', pasos: ['Sigue marchando a un ritmo cómodo.', 'Haz giros suaves de hombros hacia atrás y hacia delante.'] },
  C01: { nombre: 'Caminata suave', pasos: ['Camina a ritmo suave, en el lugar o por el espacio.', 'Deja que la respiración vuelva a la normalidad.'] },
  C02: { nombre: 'Estiramiento de glúteo', pasos: [] },
  C03: { nombre: 'Estiramiento de cuádriceps', pasos: [] },
};

function textoDosis(e: PrincipalExercise): string {
  const { series, cantidad, unidad } = e.dosis;
  const medida = unidad === 'segundos' ? 'segundos de sostén' : 'repeticiones';
  return `${series} ${series === 1 ? 'serie' : 'series'} · ${cantidad} ${medida}${e.lateralidad === 'bilateral' ? '' : ' por lado'}`;
}

export function tramosEjercicio(e: PrincipalExercise): Tramo[] {
  const { series, cantidad, unidad, descansoEntreSeries, descansoEntreLados } = e.dosis;
  const cronometrado = unidad === 'segundos';
  const trabajo = (titulo: string, detalle: string, finDeSerie: number | null): Tramo =>
    ({ tipo: 'trabajo', titulo, detalle, segundos: cronometrado ? cantidad : null, finDeSerie });
  const tramos: Tramo[] = [];
  for (let s = 1; s <= series; s += 1) {
    const serie = `Serie ${s} de ${series}`;
    if (e.lateralidad === 'por_lado' || e.lateralidad === 'sosten_por_lado') {
      const detalle = cronometrado ? `Sostén ${cantidad} s` : `${cantidad} repeticiones`;
      tramos.push(trabajo(`${serie} · primer lado`, detalle, null));
      if (descansoEntreLados > 0) tramos.push({ tipo: 'descanso', titulo: 'Cambia de lado', segundos: descansoEntreLados });
      tramos.push(trabajo(`${serie} · segundo lado`, detalle, s));
    } else if (e.lateralidad === 'alternado') {
      tramos.push(trabajo(serie, `${cantidad} por lado, alternando`, s));
    } else {
      tramos.push(trabajo(serie, cronometrado ? `Sostén ${cantidad} s` : `${cantidad} repeticiones`, s));
    }
    if (s < series) tramos.push({ tipo: 'descanso', titulo: 'Descanso', segundos: descansoEntreSeries });
  }
  return tramos;
}

function instrucciones(id: string): Pick<PasoSesion, 'pasos' | 'puntos' | 'errores' | 'origenInstrucciones'> {
  const ficha = FICHAS[id];
  if (ficha) return { pasos: ficha.pasos, puntos: ficha.puntos, errores: ficha.errores, origenInstrucciones: 'ficha' };
  const aux = AUXILIARES[id];
  if (aux?.pasos.length) return { pasos: aux.pasos, puntos: [], errores: [], origenInstrucciones: 'kinetia' };
  return { pasos: [], puntos: [], errores: [], origenInstrucciones: 'pendiente' };
}

/** Pasos de la sesión en el orden de la rutina; las transiciones se convierten en indicaciones de posición. */
export function pasosDeSesion(rutina: RoutineResult): PasoSesion[] {
  const pasos: PasoSesion[] = [];
  const total = rutina.principal.length;
  let pendiente: string | null = null;
  let posicionActual = 'de_pie';
  rutina.secuencia.forEach((bloque: SequenceBlock, i) => {
    if (bloque.tipo === 'transicion') {
      if (bloque.hacia !== posicionActual) pendiente = `Colócate ${LUGAR[bloque.hacia] ?? bloque.hacia}.`;
      return;
    }
    const cambio = pendiente ?? (bloque.posicion !== posicionActual ? `Colócate ${LUGAR[bloque.posicion] ?? bloque.posicion}.` : null);
    pendiente = null;
    posicionActual = bloque.posicion;
    const clave = `${i}-${bloque.tipo}-${bloque.id}`;
    if (bloque.tipo === 'principal') {
      const n = rutina.principal.findIndex((x) => x.id === bloque.id) + 1;
      pasos.push({ clave, fase: 'principal', id: bloque.id, nombre: bloque.nombre, etiqueta: `Ejercicio ${n} de ${total}`,
        dosis: textoDosis(bloque), cambioPosicion: cambio, ...instrucciones(bloque.id), tramos: tramosEjercicio(bloque),
        seriesPlan: bloque.dosis.series });
    } else if (bloque.tipo === 'ensayo') {
      const nombre = rutina.principal.find((x) => x.id === bloque.id)?.nombre ?? bloque.id;
      const tramos: Tramo[] = [{ tipo: 'trabajo', titulo: 'Prueba suave', detalle: `${bloque.repeticiones} repeticiones suaves`,
        segundos: null, finDeSerie: null }];
      if (bloque.pausaSegundos > 0) tramos.push({ tipo: 'descanso', titulo: 'Pausa', segundos: bloque.pausaSegundos });
      pasos.push({ clave, fase: 'preparacion', id: bloque.id, nombre, etiqueta: 'Prueba suave', dosis: `${bloque.repeticiones} repeticiones suaves`,
        cambioPosicion: cambio, ...instrucciones(bloque.id), tramos, seriesPlan: null });
    } else {
      const aux = AUXILIARES[bloque.id];
      const tramos: Tramo[] = bloque.dosis
        ? Array.from({ length: bloque.dosis.lados }, (_, lado) => ({ tipo: 'trabajo' as const,
          titulo: bloque.dosis!.lados > 1 ? (lado === 0 ? 'Primer lado' : 'Segundo lado') : 'Sostén',
          detalle: `Mantén ${bloque.dosis!.cantidadPorLado} s, con tensión suave`, segundos: bloque.dosis!.cantidadPorLado, finDeSerie: null }))
        : [{ tipo: 'trabajo', titulo: aux?.nombre ?? bloque.id, detalle: 'A ritmo cómodo', segundos: bloque.segundosEstimados, finDeSerie: null }];
      const minutos = bloque.dosis ? null : `${Math.round(bloque.segundosEstimados / 60)} min`;
      pasos.push({ clave, fase: bloque.fase, id: bloque.id, nombre: aux?.nombre ?? bloque.id,
        etiqueta: bloque.fase === 'preparacion' ? 'Calentamiento' : 'Cierre',
        dosis: bloque.dosis ? `${bloque.dosis.cantidadPorLado} s por lado` : minutos,
        cambioPosicion: cambio, ...instrucciones(bloque.id), tramos, seriesPlan: null });
    }
  });
  return pasos;
}

// ---------------------------------------------------------------------------
// Registro de la sesión

export interface EjercicioRegistrado { id: string; series: number; hechas: number }

export interface RegistroSesion {
  fecha: string;
  plantilla: string;
  nivel: Level;
  duracionMin: 20 | 30 | 40;
  origen: 'ia' | 'reglas';
  ejercicios: EjercicioRegistrado[];
  completada: boolean;
  detenidaPorDolor: boolean;
  esfuerzo: Esfuerzo | null;
  dolor: boolean;
}

/**
 * Ejercicios hechos alguna vez (al menos una serie), a partir de la columna `ejercicios` de cada sesión guardada.
 * Una fila dañada se ignora. Sirve para abrir la técnica solo la primera vez que aparece un ejercicio.
 */
export function ejerciciosHechosDe(filas: readonly string[]): string[] {
  const ids = new Set<string>();
  for (const fila of filas) {
    try {
      const lista: unknown = JSON.parse(fila);
      if (!Array.isArray(lista)) continue;
      for (const e of lista) {
        if (e && typeof e.id === 'string' && typeof e.hechas === 'number' && e.hechas > 0) ids.add(e.id);
      }
    } catch {
      // Una fila dañada no impide leer las demás.
    }
  }
  return [...ids];
}

export function crearRegistro(rutina: RoutineResult, origen: 'ia' | 'reglas', hechas: Record<string, number>,
  respuestas: { detenidaPorDolor: boolean; esfuerzo: Esfuerzo | null; dolor: boolean }, ahora = new Date()): RegistroSesion {
  const ejercicios = rutina.principal.map((x) => ({ id: x.id, series: x.dosis.series,
    hechas: Math.max(0, Math.min(x.dosis.series, Math.floor(hechas[x.id] ?? 0))) }));
  return validarRegistro({
    fecha: ahora.toISOString(), plantilla: rutina.plantilla ?? '', nivel: rutina.entrada.nivel,
    duracionMin: rutina.entrada.duracion, origen, ejercicios,
    completada: !respuestas.detenidaPorDolor && ejercicios.every((x) => x.hechas >= x.series),
    detenidaPorDolor: respuestas.detenidaPorDolor, esfuerzo: respuestas.esfuerzo,
    dolor: respuestas.dolor || respuestas.detenidaPorDolor,
  });
}

export function validarRegistro(r: unknown): RegistroSesion {
  const ok = (cond: boolean, msg: string) => { if (!cond) throw new Error(msg); };
  ok(typeof r === 'object' && r !== null, 'Registro de sesión no válido.');
  const v = r as Record<string, unknown>;
  ok(typeof v.fecha === 'string' && !Number.isNaN(Date.parse(v.fecha)), 'Fecha de sesión no válida.');
  ok(typeof v.plantilla === 'string' && /^[PI]\d{2}(_(PC|M1))?$/.test(v.plantilla), 'Plantilla no válida.');
  ok(v.nivel === 'P' || v.nivel === 'I', 'Nivel no válido.');
  ok([20, 30, 40].includes(v.duracionMin as number), 'Duración no válida.');
  ok(v.origen === 'ia' || v.origen === 'reglas', 'Origen no válido.');
  ok(Array.isArray(v.ejercicios) && v.ejercicios.length >= 1 && v.ejercicios.length <= 8 &&
    v.ejercicios.every((e: unknown) => {
      const x = e as Record<string, unknown>;
      return typeof x === 'object' && x !== null && typeof x.id === 'string' && /^K\d{2}$/.test(x.id) &&
        Number.isInteger(x.series) && (x.series as number) >= 1 && (x.series as number) <= 4 &&
        Number.isInteger(x.hechas) && (x.hechas as number) >= 0 && (x.hechas as number) <= (x.series as number);
    }), 'Ejercicios de la sesión no válidos.');
  ok(typeof v.completada === 'boolean' && typeof v.detenidaPorDolor === 'boolean' && typeof v.dolor === 'boolean',
    'Estado de la sesión no válido.');
  ok(v.esfuerzo === null || ['facil', 'adecuada', 'dificil'].includes(v.esfuerzo as string), 'Esfuerzo no válido.');
  const ejercicios = (v.ejercicios as EjercicioRegistrado[]).map((e) => ({ id: e.id, series: e.series, hechas: e.hechas }));
  return { fecha: v.fecha as string, plantilla: v.plantilla as string, nivel: v.nivel as Level,
    duracionMin: v.duracionMin as 20 | 30 | 40, origen: v.origen as 'ia' | 'reglas', ejercicios,
    completada: v.completada as boolean, detenidaPorDolor: v.detenidaPorDolor as boolean,
    esfuerzo: (v.esfuerzo ?? null) as Esfuerzo | null, dolor: v.dolor as boolean };
}

/** Días de calendario (hora local) entre la sesión y ahora. */
export function diasDesde(fecha: string, ahora = new Date()): number {
  const d = new Date(fecha);
  const inicio = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  return Math.max(0, Math.round((inicio(ahora) - inicio(d)) / 86400000));
}

function cuando(fecha: string, ahora: Date): string {
  const dias = diasDesde(fecha, ahora);
  return dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : dias <= 30 ? `hace ${dias} días` : 'hace más de 30 días';
}

/** Resumen para la IA: valores breves (el servidor admite hasta 6 claves de 40 caracteres). */
export function antecedentesUltimaSesion(r: RegistroSesion, ahora = new Date()): Record<string, string> {
  const terminados = r.ejercicios.filter((e) => e.hechas >= e.series).length;
  const hechos = r.ejercicios.filter((e) => e.hechas > 0).map((e) => e.id).join(', ');
  return {
    cuando: cuando(r.fecha, ahora),
    sesion: `${r.nivel === 'P' ? 'principiante' : 'intermedio'}, ${r.duracionMin} min`,
    resultado: r.completada ? 'completa' : `incompleta (${terminados} de ${r.ejercicios.length} ejercicios)`,
    // Con las palabras de la persona; «adecuada» se aclara para que no se lea como «fácil».
    le_resulto: r.esfuerzo === 'adecuada' ? 'adecuada (ni fácil ni difícil)'
      : r.esfuerzo ? TEXTO_ESFUERZO[r.esfuerzo].toLowerCase() : 'sin respuesta',
    molestias: r.dolor ? (r.detenidaPorDolor ? 'sí, la detuvo por dolor' : 'sí') : 'no',
    ejercicios_hechos: (hechos || 'ninguno').slice(0, 40),
  };
}

/** Línea para la pantalla de inicio. */
export function textoUltimaSesion(r: RegistroSesion, ahora = new Date()): string {
  const c = cuando(r.fecha, ahora);
  const partes = [c.charAt(0).toUpperCase() + c.slice(1), r.completada ? 'completa' : 'incompleta'];
  if (r.esfuerzo) partes.push(`te resultó ${TEXTO_ESFUERZO[r.esfuerzo].toLowerCase()}`);
  return partes.join(' · ');
}

// ---------------------------------------------------------------------------
// Progresión: con dos sesiones seguidas fáciles, completas y sin molestias, la variante básica se cambia
// por la exigente. Regla del proyecto (no validada): un avance a la vez, solo después de dominar la básica.

export interface Progresion { familia: string; basica: string; exigente: string; nombre: string }

/** Pares de variantes del mismo equipo: la exigente es de nivel intermedio. */
export const PROGRESIONES: readonly Progresion[] = [
  { familia: 'puente', basica: 'K06', exigente: 'K08', nombre: 'el puente a una pierna' },
  { familia: 'dead_bug', basica: 'K11', exigente: 'K12', nombre: 'el dead bug con extensión' },
];

export const SESIONES_PARA_AVANZAR = 2;
const VIGENCIA_DIAS = 30;

function facilYCompleta(r: RegistroSesion): boolean {
  return r.esfuerzo === 'facil' && r.completada && !r.dolor && !r.detenidaPorDolor;
}

/** Sesiones seguidas, desde la más reciente, que fueron fáciles, completas y sin molestias. */
export function rachaFacil(recientes: readonly RegistroSesion[]): number {
  let n = 0;
  for (const r of recientes) {
    if (!facilYCompleta(r)) break;
    n += 1;
  }
  return n;
}

/**
 * Avances listos. `recientes` va de la más reciente a la más antigua. Exige que las últimas sesiones hayan sido
 * fáciles y completas, recientes (30 días) y que en todas se completara la variante básica.
 */
export function progresionesListas(recientes: readonly RegistroSesion[], ahora = new Date()): Progresion[] {
  const ultimas = recientes.slice(0, SESIONES_PARA_AVANZAR);
  if (ultimas.length < SESIONES_PARA_AVANZAR || rachaFacil(ultimas) < SESIONES_PARA_AVANZAR) return [];
  if (ultimas.some((r) => diasDesde(r.fecha, ahora) > VIGENCIA_DIAS)) return [];
  return PROGRESIONES.filter((p) => ultimas.every((r) =>
    r.ejercicios.some((e) => e.id === p.basica && e.hechas >= e.series)));
}

/** Antecedente breve para la IA (máximo 6 claves de 40 caracteres). */
export function antecedentesProgresion(avances: readonly Progresion[]): Record<string, string> {
  const salida: Record<string, string> = { motivo: `${SESIONES_PARA_AVANZAR} sesiones seguidas fáciles y completas` };
  for (const p of avances) salida[p.familia] = `pasa al ${p.nombre.replace(/^el /, '')}`.slice(0, 40);
  return salida;
}

/** Avances a una sesión fácil de distancia: la racha va en 1 y la última completó la variante básica. */
export function progresionesProximas(recientes: readonly RegistroSesion[], ahora = new Date()): Progresion[] {
  const ultima = recientes[0];
  if (!ultima || rachaFacil(recientes) !== SESIONES_PARA_AVANZAR - 1) return [];
  if (diasDesde(ultima.fecha, ahora) > VIGENCIA_DIAS) return [];
  return PROGRESIONES.filter((p) => ultima.ejercicios.some((e) => e.id === p.basica && e.hechas >= e.series));
}

// ---------------------------------------------------------------------------
// Fallas repetidas: qué hace Kinetia si la persona no logra un ejercicio o siente dolor varias veces seguidas.

/** Sesiones seguidas sin completar un ejercicio para bajarle la dificultad. */
export const SESIONES_NO_LOGRADO = 3;
/** Sesiones seguidas con dolor para mostrar el aviso firme. */
export const SESIONES_DOLOR_AVISO = 3;

/** Variante más fácil del mismo movimiento (misma familia y cupo). Las que no aparecen se mantienen con menos carga. */
export const VARIANTE_MAS_FACIL: Readonly<Record<string, string>> = {
  K02: 'K01', // sentadilla goblet → sentadilla corporal
  K04: 'K03', // split squat goblet → split squat corporal
  K07: 'K06', // puente con mancuerna → puente bilateral
  K08: 'K06', // puente a una pierna → puente bilateral
  K10: 'K09', // talones goblet → talones corporal
  K12: 'K11', // dead bug con extensión → dead bug inicial
};

export interface AjusteNoLogrado {
  id: string;
  /** «cambiar»: se ofrece la variante más fácil; «reducir»: se mantiene con intensidad reducida. */
  accion: 'cambiar' | 'reducir';
  /** Variante que la reemplaza (solo con «cambiar»). */
  a?: string;
}

/**
 * Cómo le fue con un ejercicio en una sesión. «sin_dato»: no apareció, o la persona dejó la sesión antes de llegar a él
 * (no hizo ese ni ninguno de los siguientes). Si lo intentó o lo saltó y siguió con otros, cuenta como no logrado.
 */
function resultadoEjercicio(r: RegistroSesion, id: string): 'logrado' | 'no_logrado' | 'sin_dato' {
  const i = r.ejercicios.findIndex((e) => e.id === id);
  if (i < 0) return 'sin_dato';
  const e = r.ejercicios[i];
  if (e.hechas >= e.series) return 'logrado';
  return e.hechas > 0 || r.ejercicios.slice(i + 1).some((x) => x.hechas > 0) ? 'no_logrado' : 'sin_dato';
}

/**
 * Ejercicios que la persona no completó (menos series de las indicadas) en las últimas 3 sesiones en que los intentó.
 * No cuentan las sesiones detenidas por dolor (eso lo cubre el aviso de dolor) ni los ejercicios a los que no llegó.
 * El ajuste deja de aplicarse con 2 sesiones seguidas fáciles y completas después de la última falla (la misma regla
 * que la progresión) o a los 30 días. `recientes` va de la más reciente a la más antigua.
 */
export function ejerciciosNoLogrados(recientes: readonly RegistroSesion[], ahora = new Date()): AjusteNoLogrado[] {
  const validas = recientes.filter((r) => !r.detenidaPorDolor);
  const ids = [...new Set(validas.flatMap((r) => r.ejercicios.map((e) => e.id)))];
  const ajustes: AjusteNoLogrado[] = [];
  for (const id of ids) {
    const conDato = validas.filter((r) => resultadoEjercicio(r, id) !== 'sin_dato').slice(0, SESIONES_NO_LOGRADO);
    if (conDato.length < SESIONES_NO_LOGRADO) continue;
    if (!conDato.every((r) => resultadoEjercicio(r, id) === 'no_logrado')) continue;
    const ultimaFalla = conDato[0];
    if (diasDesde(ultimaFalla.fecha, ahora) > VIGENCIA_DIAS) continue;
    if (rachaFacil(recientes.slice(0, recientes.indexOf(ultimaFalla))) >= SESIONES_PARA_AVANZAR) continue;
    const a = VARIANTE_MAS_FACIL[id];
    ajustes.push(a ? { id, accion: 'cambiar', a } : { id, accion: 'reducir' });
  }
  return ajustes;
}

/** Sesiones seguidas, desde la más reciente, en que la persona sintió dolor o detuvo la sesión por dolor. */
export function sesionesSeguidasConDolor(recientes: readonly RegistroSesion[]): number {
  let n = 0;
  for (const r of recientes) {
    if (!r.dolor && !r.detenidaPorDolor) break;
    n += 1;
  }
  return n;
}
