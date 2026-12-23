/* ============================================================
   Golden Touch · Cocina · Mensajes de stock para WhatsApp

   Sigue exactamente el mismo formato que `mensajeComida.ts`:
   - Emojis con presentación de color por defecto (SIN selector U+FE0F).
   - Título en mayúsculas en negrita, líneas clave/valor, lista con `🔸`.
   - Pie con el nombre de la empresa (`GOLDEN TOUCH 1127 C.A.`).
   ============================================================ */
import { num } from '@/shared/lib/format';
import { norm } from '@/shared/lib/texto';
import type { Producto } from '@/shared/lib/types';

const EMPRESA = 'GOLDEN TOUCH 1127 C.A.';

function fechaCaracas(ahora: Date = new Date()): string {
  const iso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
  return iso.length === 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso;
}

function pie(reportadoPor?: string | null): string {
  const quien = reportadoPor?.trim();
  return `🏢 ${EMPRESA}${quien ? ` · Reportado por ${quien}` : ''}`;
}

function inicialNormalizada(nombre: string): string {
  return norm(nombre).trim().charAt(0).toUpperCase();
}

/** Ordena por inicial alfabética (sin acentos) y, si coincide la inicial, de mayor a menor cantidad. */
export function ordenarStockReporte<T extends Pick<Producto, 'nombre' | 'stock'>>(productos: T[]): T[] {
  return [...productos].sort((a, b) => {
    const ia = inicialNormalizada(a.nombre);
    const ib = inicialNormalizada(b.nombre);
    if (ia !== ib) return ia.localeCompare(ib, 'es-VE');
    const diff = (Number(b.stock) || 0) - (Number(a.stock) || 0);
    if (diff !== 0) return diff;
    return a.nombre.localeCompare(b.nombre, 'es-VE');
  });
}

export function esStockBajo(p: Pick<Producto, 'stock' | 'stock_min'>): boolean {
  const min = Number(p.stock_min) || 0;
  return min > 0 && (Number(p.stock) || 0) <= min * 0.2;
}

/** Reporte de WhatsApp para un solo artículo de Cocina. */
export function mensajeStockItem(
  p: Producto,
  opciones: { reportadoPor?: string | null; ahora?: Date } | Date = {},
): string {
  const opts = opciones instanceof Date ? { ahora: opciones } : opciones;
  const stock = Number(p.stock) || 0;
  const min = Number(p.stock_min) || 0;
  const und = p.unidad ? ` ${p.unidad.trim()}` : '';
  const lineas: string[] = [
    '📦 *EXISTENCIA DE COCINA*',
    '',
    `🧾 *Artículo:* ${p.nombre}`,
  ];
  if (p.sku) lineas.push(`🔢 *Código:* ${p.sku}`);
  lineas.push(`📊 *Stock actual:* ${num(stock)}${und}`);
  if (min > 0) lineas.push(`📉 *Mínimo:* ${num(min)}${und}`);
  if (stock <= 0) lineas.push('🚨 *Estado:* Sin existencia');
  else if (esStockBajo(p)) lineas.push('🚨 *Estado:* Bajo mínimo');
  lineas.push(`📅 *Fecha:* ${fechaCaracas(opts.ahora)}`);
  lineas.push('', pie(opts.reportadoPor));
  return lineas.join('\n');
}

/** Reporte de WhatsApp para el stock listado de Cocina.
 *  - Por defecto omite los artículos con existencia 0 para acortar el mensaje.
 *  - Si `incluirSinExistencia` es `true`, los lista aparte al final.
 *  - Ordena por inicial alfabética y, dentro de cada inicial, de mayor a menor cantidad. */
export function mensajeStockTotal(
  productos: Producto[],
  opciones: {
    titulo?: string;
    reportadoPor?: string | null;
    incluirSinExistencia?: boolean;
    ahora?: Date;
  } = {},
): string {
  const titulo = (opciones.titulo?.trim() || 'STOCK ACTUAL DE COCINA').toUpperCase();
  const fecha = fechaCaracas(opciones.ahora);
  const incluirCeros = !!opciones.incluirSinExistencia;

  const conStock = ordenarStockReporte(productos.filter((p) => (Number(p.stock) || 0) > 0));
  const sinStock = ordenarStockReporte(productos.filter((p) => (Number(p.stock) || 0) <= 0));

  if (!conStock.length && (!incluirCeros || !sinStock.length)) {
    return [
      `📦 *${titulo}*`,
      '',
      `📅 *Fecha:* ${fecha}`,
      'Sin artículos con existencia para mostrar.',
      '',
      pie(opciones.reportadoPor),
    ].join('\n');
  }

  const bajos = conStock.filter((p) => esStockBajo(p)).length;
  const resumenPartes = [`${num(conStock.length)} con existencia`];
  if (bajos > 0) resumenPartes.push(`${num(bajos)} bajo mínimo`);
  if (incluirCeros && sinStock.length > 0) resumenPartes.push(`${num(sinStock.length)} sin existencia`);

  const lineas: string[] = [
    `📦 *${titulo}*`,
    '',
    `📅 *Fecha:* ${fecha}`,
    `📊 *Artículos:* ${resumenPartes.join(' · ')}`,
  ];

  if (conStock.length > 0) {
    lineas.push('', '🥘 *Existencias:*');
    for (const p of conStock) {
      const stock = Number(p.stock) || 0;
      const und = p.unidad ? ` ${p.unidad.trim()}` : '';
      const estado = esStockBajo(p) ? ' · Bajo mínimo' : '';
      lineas.push(`🔸 ${num(stock)}${und} · ${p.nombre}${estado}`);
    }
  }

  if (incluirCeros && sinStock.length > 0) {
    lineas.push('', '🚨 *Sin existencia (0):*');
    for (const p of sinStock) {
      const und = p.unidad ? ` ${p.unidad.trim()}` : '';
      lineas.push(`🔸 0${und} · ${p.nombre}`);
    }
  }

  lineas.push('', pie(opciones.reportadoPor));
  return lineas.join('\n');
}

/** Reporte de WhatsApp cuando el stock real no coincide con el sistema. */
export function mensajeStockDiferencia(
  p: Producto,
  opciones: { cantidadReal?: number | null; nota?: string | null; reportadoPor?: string | null; ahora?: Date } = {},
): string {
  const stock = Number(p.stock) || 0;
  const und = p.unidad ? ` ${p.unidad.trim()}` : '';
  const real = opciones.cantidadReal != null && !Number.isNaN(Number(opciones.cantidadReal))
    ? Number(opciones.cantidadReal)
    : null;
  const lineas: string[] = [
    '🚨 *DIFERENCIA DE STOCK EN COCINA*',
    '',
    `🧾 *Artículo:* ${p.nombre}`,
  ];
  if (p.sku) lineas.push(`🔢 *Código:* ${p.sku}`);
  lineas.push(`📊 *Stock en sistema:* ${num(stock)}${und}`);
  lineas.push(real != null ? `🔎 *Existencia real:* ${num(real)}${und}` : '🔎 *Existencia real:* No coincide con el sistema');
  lineas.push(`📅 *Fecha:* ${fechaCaracas(opciones.ahora)}`);
  if (opciones.nota?.trim()) lineas.push('', `📝 *Observación:* ${opciones.nota.trim()}`);
  lineas.push('', pie(opciones.reportadoPor));
  return lineas.join('\n');
}
