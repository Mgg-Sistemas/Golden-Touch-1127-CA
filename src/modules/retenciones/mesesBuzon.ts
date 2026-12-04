import { diaVE } from '@/modules/tesoreria/tasas.repository';

/** Mes de carga en Venezuela; la fecha de factura puede corresponder a otro mes. */
export function mesCargaBuzon(fecha: string): string {
  return (diaVE(fecha) || '').slice(0, 7);
}

export function ordenarCargasBuzon<T extends { id: string; createdAt: string }>(filas: readonly T[], mes = ''): T[] {
  return filas.filter((f) => !mes || mesCargaBuzon(f.createdAt) === mes)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}

export function nombreMesCarga(mes: string): string {
  if (!/^\d{4}-\d{2}$/.test(mes)) return 'Sin fecha de carga';
  return new Intl.DateTimeFormat('es-VE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${mes}-01T12:00:00Z`));
}
