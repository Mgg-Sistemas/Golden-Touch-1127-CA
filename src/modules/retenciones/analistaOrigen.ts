/* ============================================================
   Golden Touch · Retenciones · Resolución del analista a cargo del origen
   Muestra SIEMPRE Nombre y Apellido (nunca correo electrónico).
   ============================================================ */
import { nombrePersonaCompras } from '@/modules/pedidos/personasCompras';
import type { OrigenSeleccionableRegistro } from './colaPorHacer';

type ItemAnalista = Pick<
  OrigenSeleccionableRegistro,
  'docKind' | 'ordenItem' | 'facturaOrigen' | 'analistaRaw'
>;

/**
 * Resuelve el Nombre y Apellido del analista a cargo de una OC, Compra directa
 * o Servicio directo para mostrarlo en el selector y resumen de Retenciones.
 */
export function resolverAnalistaOrigen(item: ItemAnalista, mapaPersonas?: Map<string, string>): string {
  const limpiar = (raw?: string | null): string => {
    const valor = (raw ?? '').trim();
    if (!valor || valor === '—' || valor === '-') return '';
    const resuelto = nombrePersonaCompras(valor, mapaPersonas).trim();
    return !resuelto || resuelto.includes('@') || resuelto === '—' || resuelto === '-' ? '' : resuelto;
  };

  if (item.docKind === 'oc' && item.ordenItem?.orden) {
    const o = item.ordenItem.orden;
    return limpiar(
      o.oc_creada_por
        || o.oc_emitida_por
        || o.metodo_pago_por
        || o.solicitante_email
        || item.facturaOrigen?.subidoPor
        || item.analistaRaw,
    );
  }

  return limpiar(item.analistaRaw || item.facturaOrigen?.subidoPor);
}
