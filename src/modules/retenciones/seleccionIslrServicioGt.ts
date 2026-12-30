import type { ItemOrden, Proveedor } from '@/shared/lib/types';
import tabla from './tablaIslrDecreto1808.json';

export const SUJETOS_ISLR_SERVICIO = [
  'Persona natural no residente',
  'Persona natural residente',
  'Persona jurídica no domiciliada',
  'Persona jurídica domiciliada',
] as const;

export type SeleccionIslr = Pick<ItemOrden, 'islr_codigo' | 'islr_sujeto' | 'islr_concepto'>;

export interface ReglaIslrServicio {
  concepto: string;
  articulo: string;
  clave: string;
  sujeto: number;
  codigo: string | null;
  base: number | string | null;
  tasa: number | string | null;
  sustraendoPnr: boolean;
}

export function reglasIslrServicio(sujeto: number): ReglaIslrServicio[] {
  if (!Number.isInteger(sujeto) || sujeto < 0 || sujeto >= SUJETOS_ISLR_SERVICIO.length) return [];
  return tabla.conceptos.map(({ concepto, articulo, sujetos, sustraendoPnr }) => ({
    concepto, articulo, clave: articulo + ' · ' + concepto, sujeto, sustraendoPnr, ...sujetos[sujeto],
  }));
}

/** La clave de concepto distingue regímenes sin código y códigos compartidos. */
export function resolverIslrServicio(item: SeleccionIslr): ReglaIslrServicio | null {
  if (item.islr_sujeto == null || !item.islr_concepto) return null;
  return reglasIslrServicio(item.islr_sujeto).find((regla) =>
    regla.clave === item.islr_concepto && regla.codigo === item.islr_codigo,
  ) ?? null;
}

export function tasaIslrServicio(regla: ReglaIslrServicio): string {
  if (regla.tasa == null) return 'No aplica';
  return typeof regla.tasa === 'number' ? regla.tasa.toLocaleString('es-VE') + ' %' : regla.tasa;
}

export function camposIslrServicio(regla: ReglaIslrServicio): SeleccionIslr {
  return { islr_sujeto: regla.sujeto, islr_concepto: regla.clave, islr_codigo: regla.codigo };
}

export function islrServicioParaProveedor(
  seleccion: SeleccionIslr,
  proveedor?: Pick<Proveedor, 'rif' | 'origen'>,
): SeleccionIslr {
  if (proveedor?.origen !== 'nacional' || !/^J\d{9}$/i.test(proveedor.rif.replace(/[^a-z0-9]/gi, ''))) {
    return seleccion;
  }
  const regla = resolverIslrServicio(seleccion);
  if (regla?.articulo !== '9.11' || regla.sujeto === 3) return seleccion;
  const aplicable = reglasIslrServicio(3).find((fila) => fila.clave === regla.clave);
  return aplicable ? camposIslrServicio(aplicable) : seleccion;
}
