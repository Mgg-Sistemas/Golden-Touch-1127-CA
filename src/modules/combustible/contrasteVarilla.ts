/* ============================================================
   Golden Touch · Combustible · Contraste de entrada por varilla (CM)

   Reemplaza la confusión de «Litros recibidos (medido)» por la lectura
   real que hace el operador en campo: la altura en la varilla (cm) tras
   descargar. Convierte los cm a litros con `calcularCubicacionTanque` y
   contrasta contra el saldo teórico esperado (`residuo + entrada`).

   Regla clave: NO genera movimientos automáticos ni bloquea el guardado.
   Solo informa el contraste (exacto / saldo a favor / saldo en contra),
   evalúa si `residuo previo + faltante` supera la tolerancia configurable
   del tanque y habilita acciones opcionales intencionales en el formulario.
   ============================================================ */
import type { TanqueCombustible } from '@/shared/lib/types';
import { norm } from '@/shared/lib/texto';
import { calcularCubicacionTanque, detectarClaveTanque, TANQUES_CALCULADORA } from './calculadoraCubicacion';
import { esBidon } from './bidonCombustible';

/** Tolerancia por defecto para TANQUE #1 (8 cm ≈ 375,94 L) cuando aún no está configurada en BD. */
export const TOLERANCIA_VARILLA_DEFECTO_T1_CM = 8;
/** Tolerancia por defecto para TANQUE #3 (4,5 cm = 90 L exactos, tasa 20 L/cm). */
export const TOLERANCIA_VARILLA_DEFECTO_T3_CM = 4.5;

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Detecta si el `equipo` elegido en un «Surtir (uso)» corresponde a otro tanque
 * móvil real (ej. «Camión de servicio / Tanque 3»), para ofrecer cambiar a
 * «Traslado» en 1 toque sin bloquear si en realidad surtió el motor del camión.
 */
export function detectarTanqueMovilPorEquipo(
  equipo: string | null | undefined,
  tanques: TanqueCombustible[],
  tanqueActualId?: string | null,
): TanqueCombustible | null {
  const q = norm(equipo ?? '').trim();
  if (!q || q.length < 4) return null;

  const numTanque = q.match(/\btanque\s*#?\s*(\d+)\b/i)?.[1] ?? null;
  const esCamionServicio = q.includes('camion de servicio') || q.includes('camion servicio') || q.includes('lubricador');

  for (const t of tanques) {
    if (tanqueActualId && t.id === tanqueActualId) continue;
    if (esBidon(t.nombre)) continue;
    const nt = norm(t.nombre).trim();
    if (!nt) continue;

    if (numTanque) {
      const tNum = nt.match(/\btanque\s*#?\s*(\d+)\b/i)?.[1] ?? null;
      if (tNum && tNum === numTanque) return t;
    }
    if (esCamionServicio && (t.es_movil || nt.includes('camion de servicio') || nt.includes('tanque 3') || nt.includes('tanque #3'))) {
      return t;
    }
    if (t.es_movil && (q.includes(nt) || (nt.length >= 6 && nt.includes(q)))) {
      return t;
    }
  }
  return null;
}

export interface ContrasteVarilla {
  cm: number;
  operacion: 'suma' | 'resta';
  litrosReales: number;
  residuoPrevio: number;
  litrosMovimiento: number;
  saldoEsperado: number;
  /** `litrosReales - saldoEsperado`. Positivo = saldo a favor; negativo = saldo en contra. */
  diferencia: number;
  estado: 'exacto' | 'favor' | 'contra';
  faltante: number;
  sobrante: number;
  toleranciaCm: number | null;
  toleranciaLitros: number | null;
  /** `true` solo cuando el saldo previo estaba dentro de la zona de fondo (`<= toleranciaLitros`). */
  esResiduoFondo: boolean;
  /** Valor evaluado contra la tolerancia: `residuoPrevio + faltante` si estaba en zona de fondo, o solo `faltante` si tenía saldo operativo normal. */
  acumulado: number;
  superaTolerancia: boolean;
}

/** Tolerancia de varilla en cm configurada para el tanque (o 8 cm en Tanque #1 / 4,5 cm en Tanque #3 por defecto). */
export function obtenerToleranciaVarillaCm(
  tanque: Pick<TanqueCombustible, 'nombre' | 'tolerancia_varilla_cm'> | null | undefined,
): number | null {
  if (!tanque) return null;
  const raw = tanque.tolerancia_varilla_cm;
  if (raw != null && Number.isFinite(Number(raw)) && Number(raw) >= 0) return Number(raw);
  const clave = detectarClaveTanque(tanque.nombre);
  if (clave === 'TANQUE #1') return TOLERANCIA_VARILLA_DEFECTO_T1_CM;
  if (clave === 'TANQUE #3') return TOLERANCIA_VARILLA_DEFECTO_T3_CM;
  return null;
}

/** Altura física máxima (cm al 100%) de un tanque según su geometría. */
export function obtenerAlturaMaxCmTanque(
  tanque: Pick<TanqueCombustible, 'nombre'> | null | undefined,
): number {
  const clave = detectarClaveTanque(tanque?.nombre);
  return TANQUES_CALCULADORA[clave].altura100Cm;
}

/** Equivalencia en litros de una altura en cm desde el fondo para un tanque dado. */
export function litrosPorCmTanque(
  tanque: TanqueCombustible | null | undefined,
  cm: number | null | undefined,
): number | null {
  if (!tanque || cm == null || !Number.isFinite(Number(cm)) || Number(cm) <= 0) return null;
  return r2(calcularCubicacionTanque(tanque.nombre, Number(cm), tanque).volumenLitros);
}

/**
 * Calcula el contraste entre la altura medida con varilla (cm) y el saldo teórico esperado.
 * `operacion`: `'suma'` (entrada / destino de traslado) o `'resta'` (origen de traslado).
 * Si `varillaCm` está vacío, devuelve `{ ok: null, error: null }`.
 */
export function calcularContrasteVarilla(input: {
  tanque: TanqueCombustible;
  saldoPrevio: number;
  litrosMovimiento: number;
  varillaCm: string | number | null | undefined;
  operacion?: 'suma' | 'resta';
}): { ok: ContrasteVarilla | null; error: string | null } {
  const raw = input.varillaCm == null ? '' : String(input.varillaCm).trim().replace(',', '.');
  if (raw === '') return { ok: null, error: null };
  const cm = Number(raw);
  if (!Number.isFinite(cm)) return { ok: null, error: 'Indica una altura de varilla válida en centímetros.' };
  if (cm < 0) return { ok: null, error: 'La altura de varilla no puede ser negativa.' };
  const alturaMaxCm = obtenerAlturaMaxCmTanque(input.tanque);
  if (cm > alturaMaxCm) {
    return {
      ok: null,
      error: `La altura (${cm.toLocaleString('es-VE')} cm) supera el máximo físico de ${input.tanque.nombre} (${alturaMaxCm} cm). Revisa la lectura.`,
    };
  }

  const operacion = input.operacion ?? 'suma';
  const litrosReales = r2(calcularCubicacionTanque(input.tanque.nombre, cm, input.tanque).volumenLitros);
  const residuoPrevio = r2(Math.max(0, Number(input.saldoPrevio) || 0));
  const litrosMovimiento = r2(Math.max(0, Number(input.litrosMovimiento) || 0));
  const saldoEsperado = operacion === 'resta'
    ? r2(Math.max(0, residuoPrevio - litrosMovimiento))
    : r2(residuoPrevio + litrosMovimiento);
  const diferencia = r2(litrosReales - saldoEsperado);

  const estado: ContrasteVarilla['estado'] =
    Math.abs(diferencia) < 0.01 ? 'exacto' : diferencia > 0 ? 'favor' : 'contra';
  const faltante = estado === 'contra' ? r2(Math.abs(diferencia)) : 0;
  const sobrante = estado === 'favor' ? r2(diferencia) : 0;

  const toleranciaCm = obtenerToleranciaVarillaCm(input.tanque);
  const toleranciaLitros = toleranciaCm != null && toleranciaCm > 0
    ? r2(calcularCubicacionTanque(input.tanque.nombre, toleranciaCm, input.tanque).volumenLitros)
    : null;
  // Solo sumar `residuoPrevio` cuando el tanque realmente estaba en zona de fondo (<= tolerancia).
  // Si ya tenía saldo operativo normal (ej. 8.107 L), comparar únicamente el faltante de esta operación.
  const esResiduoFondo = operacion === 'suma'
    && toleranciaLitros != null
    && toleranciaLitros > 0
    && residuoPrevio > 0
    && residuoPrevio <= toleranciaLitros;
  const acumulado = esResiduoFondo ? r2(residuoPrevio + faltante) : faltante;
  const superaTolerancia = faltante > 0 && toleranciaLitros != null && toleranciaLitros > 0
    && acumulado > toleranciaLitros + 1e-6;

  return {
    ok: {
      cm,
      operacion,
      litrosReales,
      residuoPrevio,
      litrosMovimiento,
      saldoEsperado,
      diferencia,
      estado,
      faltante,
      sobrante,
      toleranciaCm,
      toleranciaLitros,
      esResiduoFondo,
      acumulado,
      superaTolerancia,
    },
    error: null,
  };
}
