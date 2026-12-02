/* ============================================================================
   Golden Touch · Administración · parafiscales (cálculo puro)
   FAOV/BANAVIH (Gaceta Extra 6.805, art. 98): la multa = FACTOR × el tipo de
   cambio de referencia de MAYOR valor del BCV, según el tamaño de la nómina:
     · ≤ 50 trabajadores  → 165
     · 51–100 trabajadores → 330
     · > 100 trabajadores  → 1.000
   El total sale en Bs (factor × tasa). Sin React, determinista.
   ============================================================================ */

export type NivelNomina = 'hasta50' | 'hasta100' | 'mas100';

export interface TierFaov {
  nivel: NivelNomina;
  factor: number;
  label: string;
}

export type OrganismoParafiscalId = 'inces' | 'faov' | 'ivss' | 'mintras';
export type PiezaParafiscalKey = 'declaracion' | 'planilla' | 'pago' | 'solvencia';

export interface PiezaParafiscalDef {
  key: PiezaParafiscalKey;
  label: string;
  tipoDocumento: string;
}

export interface OrganismoParafiscalDef {
  id: OrganismoParafiscalId;
  nombre: string;
  proveedorNombre: string;
  periodicidad: 'mensual' | 'trimestral';
  periodicidadLabel: string;
  entidadEmisora: string;
  piezas: PiezaParafiscalDef[];
}

/**
 * Catálogo normativo de organismos parafiscales y laborales.
 * Define periodicidad oficial y las piezas documentales exigidas para cada uno:
 *  - INCES: Trimestral (Declaración, Solvencia, Pagos)
 *  - BANAVIH / FAOV: Mensual (Planilla, Pago, Solvencia)
 *  - IVSS: Trimestral (Planilla, Pago, Solvencia)
 *  - MINTRAS / RNET: Trimestral (Declaración, Pago, Solvencia)
 */
export const PARAFISCALES_CATALOGO: OrganismoParafiscalDef[] = [
  {
    id: 'inces',
    nombre: 'INCES',
    proveedorNombre: 'INCES',
    periodicidad: 'trimestral',
    periodicidadLabel: 'Trimestral',
    entidadEmisora: 'INCES · Instituto Nacional de Capacitación y Educación Socialista',
    piezas: [
      { key: 'declaracion', label: 'Declaración', tipoDocumento: 'inces_declaracion' },
      { key: 'pago', label: 'Pagos', tipoDocumento: 'inces_pago' },
      { key: 'solvencia', label: 'Solvencia', tipoDocumento: 'inces_solvencia' },
    ],
  },
  {
    id: 'faov',
    nombre: 'BANAVIH / FAOV',
    proveedorNombre: 'BANAVIH',
    periodicidad: 'mensual',
    periodicidadLabel: 'Mensual',
    entidadEmisora: 'BANAVIH · Fondo de Ahorro Obligatorio para la Vivienda (FAOV)',
    piezas: [
      { key: 'planilla', label: 'Planilla', tipoDocumento: 'faov_planilla' },
      { key: 'pago', label: 'Pago', tipoDocumento: 'faov_pago' },
      { key: 'solvencia', label: 'Solvencia', tipoDocumento: 'faov_solvencia' },
    ],
  },
  {
    id: 'ivss',
    nombre: 'IVSS',
    proveedorNombre: 'IVSS',
    periodicidad: 'trimestral',
    periodicidadLabel: 'Trimestral',
    entidadEmisora: 'IVSS · Instituto Venezolano de los Seguros Sociales',
    piezas: [
      { key: 'planilla', label: 'Planilla', tipoDocumento: 'ivss_planilla' },
      { key: 'pago', label: 'Pago', tipoDocumento: 'ivss_pago' },
      { key: 'solvencia', label: 'Solvencia', tipoDocumento: 'ivss_solvencia' },
    ],
  },
  {
    id: 'mintras',
    nombre: 'MINTRAS / RNET',
    proveedorNombre: 'MINTRAS / RNET',
    periodicidad: 'trimestral',
    periodicidadLabel: 'Trimestral',
    entidadEmisora: 'MINTRAS / RNET · Ministerio del Poder Popular para el Proceso Social de Trabajo',
    piezas: [
      { key: 'declaracion', label: 'Declaración', tipoDocumento: 'mintras_declaracion' },
      { key: 'pago', label: 'Pago', tipoDocumento: 'mintras_pago' },
      { key: 'solvencia', label: 'Solvencia', tipoDocumento: 'mintras_solvencia' },
    ],
  },
];

/** Resuelve el organismo y pieza parafiscal a partir de un `TipoDocumento`. */
export function resolverParafiscalPorTipo(tipo: string): {
  organismo: OrganismoParafiscalDef;
  pieza: PiezaParafiscalDef | null;
} | null {
  for (const org of PARAFISCALES_CATALOGO) {
    if (org.id === tipo) return { organismo: org, pieza: null };
    const pieza = org.piezas.find((p) => p.tipoDocumento === tipo);
    if (pieza) return { organismo: org, pieza };
  }
  return null;
}

export const FAOV_TIERS: TierFaov[] = [
  { nivel: 'hasta50', factor: 165, label: 'Nómina ≤ 50 trabajadores' },
  { nivel: 'hasta100', factor: 330, label: 'Nómina 51–100 trabajadores' },
  { nivel: 'mas100', factor: 1000, label: 'Nómina > 100 trabajadores' },
];

/**
 * Tramo (y factor) segun el numero de trabajadores de la nomina.
 *
 * Los factores se pueden pasar: son de ley, pero la ley cambia. Antes estaban
 * escritos aqui y hacia falta tocar codigo y desplegar para ajustarlos
 * (12/11/2026). Ahora se guardan en Configuracion y FAOV_TIERS es solo el
 * valor de partida.
 */
export function tierPorTrabajadores(n: number, tiers: TierFaov[] = FAOV_TIERS): TierFaov {
  const t = Math.max(0, Math.trunc(Number(n) || 0));
  const usar = factoresValidos(tiers) ? tiers : FAOV_TIERS;
  if (t <= 50) return usar[0];
  if (t <= 100) return usar[1];
  return usar[2];
}

/**
 * Si unos factores sirven para calcular: los tres tramos, en orden, con factor
 * mayor que cero. Sin esto se podria guardar media tabla y las multas saldrian
 * mal sin que nadie lo notara.
 */
export function factoresValidos(tiers: unknown): tiers is TierFaov[] {
  if (!Array.isArray(tiers) || tiers.length !== 3) return false;
  const orden: NivelNomina[] = ['hasta50', 'hasta100', 'mas100'];
  return tiers.every((t, i) => {
    const x = t as Partial<TierFaov> | null;
    return !!x && x.nivel === orden[i] && Number.isFinite(Number(x.factor)) && Number(x.factor) > 0;
  });
}

/** Total a pagar del FAOV = factor × tasa de referencia (en Bs), a 2 decimales. */
export function calcularFaov(factor: number, tasaReferencia: number): number {
  const f = Number(factor) || 0;
  const t = Number(tasaReferencia) || 0;
  return Math.round(f * t * 100) / 100;
}
