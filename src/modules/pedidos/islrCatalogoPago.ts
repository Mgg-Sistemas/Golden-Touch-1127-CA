import { tieneServiciosIslr } from '@/modules/retenciones/baseIslrServicios';
import { resolverIslrServicio } from '@/modules/retenciones/seleccionIslrServicioGt';

type RenglonCatalogoIslr = Parameters<typeof resolverIslrServicio>[0] & {
  comprar?: boolean;
  es_servicio?: boolean;
  categoria_servicio?: string | null;
};
type OrdenCatalogoIslr = { tipo?: string | null; items?: readonly RenglonCatalogoIslr[] | null };

type IslrCatalogoPago =
  | { estado: 'sin_servicios' }
  | { estado: 'no_aplica' }
  | { estado: 'revisar'; motivo: string }
  | { estado: 'tasa_plana'; porcentaje: number; codigos: string[] };

/** Encaja únicamente si una tasa plana puede aplicarse a toda la base de servicios. */
export function islrCatalogoParaPago(orden: OrdenCatalogoIslr): IslrCatalogoPago {
  if (!tieneServiciosIslr(orden)) return { estado: 'sin_servicios' };

  const incluidos = (orden.items ?? []).filter((item) => item.comprar !== false);
  const hayServiciosMarcados = incluidos.some((item) => tieneServiciosIslr({ items: [item] }));
  const servicios = incluidos.filter((item) =>
    tieneServiciosIslr({ tipo: hayServiciosMarcados ? undefined : orden.tipo, items: [item] }),
  );
  const reglas = servicios.map(resolverIslrServicio).filter((regla) => regla !== null);
  if (!reglas.length || reglas.length !== servicios.length) {
    return { estado: 'revisar', motivo: 'Faltan conceptos o tipos de contribuyente del ISLR en los servicios de esta orden.' };
  }
  const primera = reglas[0];
  if (reglas.some((regla) => regla.sujeto !== primera.sujeto)) {
    return { estado: 'revisar', motivo: 'Los servicios tienen distintos tipos de contribuyente.' };
  }
  if (reglas.every((regla) => regla.tasa === null)) return { estado: 'no_aplica' };
  if (reglas.some((regla) => typeof regla.tasa === 'string'
    || (regla.tasa !== null && (regla.base !== 100 || (regla.sujeto === 1 && regla.sustraendoPnr))))) {
    return { estado: 'revisar', motivo: 'Hay servicios con base especial, tarifa por tramos o sustraendo.' };
  }
  if (typeof primera.tasa !== 'number' || reglas.some((regla) => regla.tasa !== primera.tasa)) {
    return { estado: 'revisar', motivo: 'Los servicios tienen tasas o tratamientos de ISLR distintos.' };
  }
  const codigos = [...new Set(reglas.flatMap((regla) => regla.codigo ? [regla.codigo] : []))];
  return { estado: 'tasa_plana', porcentaje: primera.tasa, codigos };
}
