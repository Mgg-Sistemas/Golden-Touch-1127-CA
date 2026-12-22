/* ============================================================
   Golden Touch · Cocina · Mensajes de stock para WhatsApp

   Genera reportes claros y neutros para compartir desde la vista de
   teléfono: de todo el stock de Cocina o de un artículo puntual.
   ============================================================ */
import { num } from '@/shared/lib/format';
import type { Producto } from '@/shared/lib/types';

function fechaHoraCaracas(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('es-VE', {
    timeZone: 'America/Caracas',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(ahora);
}

export function esStockBajo(p: Pick<Producto, 'stock' | 'stock_min'>): boolean {
  const min = Number(p.stock_min) || 0;
  return min > 0 && (Number(p.stock) || 0) <= min * 0.2;
}

/** Reporte de WhatsApp para un solo artículo de Cocina. */
export function mensajeStockItem(p: Producto, ahora: Date = new Date()): string {
  const stock = Number(p.stock) || 0;
  const min = Number(p.stock_min) || 0;
  const und = p.unidad ? ` ${p.unidad}` : '';
  const lineas = [
    `📦 *Existencia · ${p.nombre}*`,
    p.sku ? `Código: ${p.sku}` : null,
    `Stock actual: *${num(stock)}${und}*`,
    min > 0 ? `Mínimo configurado: ${num(min)}${und}` : null,
    stock <= 0 ? 'Estado: *Sin existencia*' : esStockBajo(p) ? 'Estado: *Bajo mínimo*' : null,
    `Fecha: ${fechaHoraCaracas(ahora)}`,
  ];
  return lineas.filter(Boolean).join('\n');
}

/** Reporte de WhatsApp para todo el stock listado de Cocina. */
export function mensajeStockTotal(
  productos: Producto[],
  opciones: { titulo?: string; ahora?: Date } = {},
): string {
  const titulo = opciones.titulo?.trim() || 'Stock actual · Cocina';
  const fecha = fechaHoraCaracas(opciones.ahora);
  if (!productos.length) {
    return `📦 *${titulo}*\nFecha: ${fecha}\n\nSin artículos para mostrar.`;
  }

  const bajos = productos.filter((p) => (Number(p.stock) || 0) <= 0 || esStockBajo(p)).length;
  const cabecera = [
    `📦 *${titulo}*`,
    `Fecha: ${fecha}`,
    `Artículos: *${num(productos.length)}*${bajos > 0 ? ` · ${num(bajos)} en nivel crítico` : ''}`,
    '',
  ];

  const filas = productos.map((p) => {
    const stock = Number(p.stock) || 0;
    const und = p.unidad ? ` ${p.unidad}` : '';
    const alerta = stock <= 0 ? ' ⚠️ (0)' : esStockBajo(p) ? ' ⚠️' : '';
    return `• ${p.nombre}: *${num(stock)}${und}*${alerta}`;
  });

  return [...cabecera, ...filas].join('\n');
}

/** Reporte de WhatsApp cuando un cocinero marca que el stock real no coincide con el sistema. */
export function mensajeStockDiferencia(
  p: Producto,
  opciones: { cantidadReal?: number | null; nota?: string | null; reportadoPor?: string | null; ahora?: Date } = {},
): string {
  const stock = Number(p.stock) || 0;
  const und = p.unidad ? ` ${p.unidad}` : '';
  const real = opciones.cantidadReal != null && !Number.isNaN(Number(opciones.cantidadReal))
    ? Number(opciones.cantidadReal)
    : null;
  const lineas = [
    `⚠️ *Diferencia de stock · ${p.nombre}*`,
    p.sku ? `Código: ${p.sku}` : null,
    `Stock en sistema: *${num(stock)}${und}*`,
    real != null ? `Existencia real observada: *${num(real)}${und}*` : 'Existencia real: *No coincide con el sistema*',
    opciones.nota?.trim() ? `Observación: ${opciones.nota.trim()}` : null,
    opciones.reportadoPor?.trim() ? `Reportado por: ${opciones.reportadoPor.trim()}` : null,
    `Fecha: ${fechaHoraCaracas(opciones.ahora)}`,
  ];
  return lineas.filter(Boolean).join('\n');
}
