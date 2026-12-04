/* ============================================================
   Golden Touch · Centro de Costo PERAMANAL · Reporte del Día (WhatsApp)
   Consolida actividad real de la jornada (Caracas -04:00) para grupo:
     - Movimientos de Caja (entradas, facturado, gastos, nómina, traslado,
       inversión, kg, desglose por categoría y quién cargó).
     - Recepciones de Mineral del día (kg y quién).
     - Consumos de Martillos y Aceite del día (und/L, USD y quién).
     - Saldos actuales al cierre del día (caja USD, Kg y tasa).
   ============================================================ */
import { fechaEnCaracas, formatoFechaCorta } from '@/shared/lib/recordatorioJornada';
import type { CajaCierre, CajaMovimiento, RecepcionAcopio } from '@/shared/lib/types';
import { resolverActorVisible } from '@/modules/administracion/admin.repository';
import { grupoLabel, type ResumenCajaAcopio } from './caja.repository';
import type { MartilloMovimiento } from './martillos.repository';
import type { AceiteMovimiento } from './aceite.repository';

const fmt2 = (n: number) => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt0 = (n: number) => Math.round(n).toLocaleString('es-VE', { maximumFractionDigits: 0 });
const usd = (n: number) => `$ ${fmt2(n)}`;
const pesoKg = (n: number) => `${fmt2(n)} kg`;
const numV = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export interface SaldosCierreAcopio {
  saldoUsd: number;
  saldoKg: number;
  tasa: number;
}

export interface OpcionesReporteDiarioAcopio {
  fechaVe: string;
  movimientosCaja: readonly CajaMovimiento[];
  recepciones: readonly RecepcionAcopio[];
  martillos: readonly MartilloMovimiento[];
  aceite: readonly AceiteMovimiento[];
  saldosActuales: SaldosCierreAcopio;
  /** Persona o Administrador del Sistema que realizó la última actualización de la caja. */
  actualizadaPor?: string | null;
  resolverActor?: (raw?: string | null) => string;
}

export interface ResultadoReporteDiarioAcopio {
  texto: string;
  movimientosHoy: number;
  recepcionesHoy: number;
  consumosHoy: number;
  hayActividadHoy: boolean;
}

function actorVisible(actorName?: string | null, createdBy?: string | null, resolver?: (raw?: string | null) => string): string {
  const n = actorName?.trim();
  if (n && n.toLowerCase() !== 'sistema') return n;
  const c = createdBy?.trim();
  if (c && c.toLowerCase() !== 'sistema') {
    if (resolver) {
      const r = resolver(c);
      if (r && r.trim() && r.trim() !== '—') return r.trim();
    }
    return resolverActorVisible(c).nombre;
  }
  return 'Sistema';
}

function esDeFecha(fechaVe: string, ...timestamps: (string | null | undefined)[]): boolean {
  return timestamps.some((ts) => (ts ? fechaEnCaracas(ts) === fechaVe : false));
}

function categoriaDeMov(m: CajaMovimiento): string {
  const g = m.clasif_grupo ? grupoLabel(m.clasif_grupo) : '';
  const v = m.clasif_valor?.trim() || m.costo_clasificacion?.trim() || '';
  if (g && g !== '—' && v) return `${g} › ${v}`;
  if (g && g !== '—') return g;
  if (v) return v;
  return 'Sin categoría';
}

function montoPrincipalMov(m: CajaMovimiento): number {
  return (
    numV(m.usd_entregado)
    + numV(m.facturados)
    + numV(m.gastos)
    + numV(m.nominas)
    + numV(m.traslado)
    + numV(m.inversion)
  );
}

/**
 * Determina quién realizó la última actualización de la caja:
 *  - Si la caja tiene sello explícito (`actualizada_por` / `actualizada_en`, por ej.
 *    «ADMINISTRADOR DEL SISTEMA (ANGELICA SOLIS)» tras un cuadre de Excel, o el
 *    nombre estampado por el trigger al editar/crear/eliminar un movimiento) y es
 *    más reciente o igual que el último movimiento, se usa ese sello.
 *  - Si existe un movimiento posterior cargado por otra persona, sale el nombre
 *    de esa persona.
 */
export function resolverActualizadoPorCaja(
  cajaActual: Pick<CajaCierre, 'actualizada_por' | 'actualizada_en'> | null | undefined,
  movimientosCaja: readonly CajaMovimiento[],
  resolverActor?: (raw?: string | null) => string,
): string | null {
  let ultimoTs = -1;
  let ultimoNombre: string | null = null;

  for (const m of movimientosCaja) {
    const nombre = actorVisible(m.actor_name, m.created_by, resolverActor);
    if (!nombre || nombre.toLowerCase() === 'sistema') continue;
    const tsRaw = m.updated_at || m.created_at;
    const ts = tsRaw ? Date.parse(tsRaw) : Number.NaN;
    if (Number.isFinite(ts) && ts > ultimoTs) {
      ultimoTs = ts;
      ultimoNombre = nombre;
    }
  }

  const selloNombre = cajaActual?.actualizada_por?.trim() || null;
  const selloTs = cajaActual?.actualizada_en ? Date.parse(cajaActual.actualizada_en) : Number.NaN;

  if (selloNombre) {
    if (ultimoTs < 0 || !Number.isFinite(selloTs) || selloTs >= ultimoTs) {
      return selloNombre.toUpperCase();
    }
  }
  return ultimoNombre ? ultimoNombre.toUpperCase() : null;
}

/** Genera el mensaje diario de Centro de Costo PERAMANAL para grupo de WhatsApp. */
export function armarReporteDiarioAcopio(o: OpcionesReporteDiarioAcopio): ResultadoReporteDiarioAcopio {
  const movsHoy = o.movimientosCaja.filter((m) => esDeFecha(o.fechaVe, m.created_at, m.updated_at));
  const recsHoy = o.recepciones.filter((r) => esDeFecha(o.fechaVe, r.created_at, r.updated_at, r.cerrada_en, r.anulada_en));
  const martHoy = o.martillos.filter((m) => esDeFecha(o.fechaVe, m.created_at));
  const aceHoy = o.aceite.filter((m) => esDeFecha(o.fechaVe, m.created_at));

  const consumosHoy = martHoy.length + aceHoy.length;
  const hayActividadHoy = movsHoy.length > 0 || recsHoy.length > 0 || consumosHoy > 0;

  const L: string[] = [];
  L.push('📲 *REPORTE DEL DÍA · CENTRO DE COSTO PERAMANAL*');
  L.push(`📅 Jornada: *${formatoFechaCorta(o.fechaVe)}*`);

  if (!hayActividadHoy) {
    L.push('');
    L.push('ℹ️ Sin cargas ni actualizaciones registradas hoy');
  }

  // 1. Movimientos de Caja hoy
  if (movsHoy.length > 0) {
    let entradas = 0;
    let facturados = 0;
    let gastos = 0;
    let nominas = 0;
    let traslado = 0;
    let inversion = 0;
    let kgCerrados = 0;
    let kgRecibidos = 0;

    const porCat = new Map<string, { count: number; usd: number; kg: number }>();
    const porUser = new Map<string, number>();

    for (const m of movsHoy) {
      entradas += numV(m.usd_entregado);
      facturados += numV(m.facturados);
      gastos += numV(m.gastos);
      nominas += numV(m.nominas);
      traslado += numV(m.traslado);
      inversion += numV(m.inversion);
      kgCerrados += numV(m.kg_cerrados);
      kgRecibidos += numV(m.kg_recibidos);

      const cat = categoriaDeMov(m);
      const prevCat = porCat.get(cat) ?? { count: 0, usd: 0, kg: 0 };
      prevCat.count += 1;
      prevCat.usd += montoPrincipalMov(m);
      prevCat.kg += numV(m.kg_cerrados) + numV(m.kg_recibidos);
      porCat.set(cat, prevCat);

      const quien = actorVisible(m.actor_name, m.created_by, o.resolverActor);
      porUser.set(quien, (porUser.get(quien) ?? 0) + 1);
    }

    L.push('');
    L.push(`💰 *Movimientos de Caja cargados hoy (${movsHoy.length})*`);
    if (entradas > 0) L.push(`💵 Entradas (USD entregados): *${usd(entradas)}*`);
    if (facturados !== 0) L.push(`🧾 Facturado: *${usd(facturados)}*`);
    if (kgCerrados !== 0) L.push(`⚖ Cerrados: *${pesoKg(kgCerrados)}*`);
    if (kgRecibidos !== 0) L.push(`📦 Recibidos por MGG: *${pesoKg(kgRecibidos)}*`);
    if (gastos !== 0) L.push(`💸 Gastos de caja: *${usd(gastos)}*`);
    if (nominas !== 0) L.push(`👷 Nómina: *${usd(nominas)}*`);
    if (traslado !== 0) L.push(`🚚 Traslado: *${usd(traslado)}*`);
    if (inversion !== 0) L.push(`🏗 Inversión: *${usd(inversion)}*`);
    L.push('', '📂 *Por categoría*');
    const catsOrd = [...porCat.entries()].sort((a, b) => b[1].usd - a[1].usd || b[1].count - a[1].count);
    for (const [cat, info] of catsOrd) {
      const kgTxt = info.kg !== 0 ? ` · ${pesoKg(info.kg)}` : '';
      L.push(`  🔹 ${cat}: *${usd(info.usd)}*${kgTxt} (${info.count})`);
    }
    L.push('', '📋 *Detalle de los movimientos*');
    for (const m of movsHoy) {
      const valores: ReadonlyArray<readonly [string, number, (n: number) => string]> = [
        ['💵 Entregado', numV(m.usd_entregado), usd],
        ['⚖ Cerrados', numV(m.kg_cerrados), pesoKg],
        ['📦 Recibidos por MGG', numV(m.kg_recibidos), pesoKg],
        ['🧾 Facturado', numV(m.facturados), usd],
        ['💸 Gastos', numV(m.gastos), usd],
        ['👷 Nómina', numV(m.nominas), usd],
        ['🚚 Traslado', numV(m.traslado), usd],
        ['🏗 Inversión', numV(m.inversion), usd],
      ];
      L.push('', `▪ ${m.descripcion?.trim() || 'Movimiento de caja'}`);
      for (const [etiqueta, valor, formato] of valores) {
        if (valor !== 0) L.push(`  ${etiqueta} *${formato(valor)}*`);
      }
    }
    const usersTxt = [...porUser.entries()].sort((a, b) => b[1] - a[1]).map(([u, c]) => `${u} (${c})`).join(', ');
    L.push('', `👥 Quién cargó *${usersTxt}*`);
  }

  // 2. Recepciones de Mineral hoy
  if (recsHoy.length > 0) {
    L.push('');
    L.push(`🪨 *Recepciones de Mineral hoy (${recsHoy.length})*`);
    for (const r of recsHoy) {
      const icon = r.estado === 'cerrada' ? '✅' : r.estado === 'anulada' ? '❌' : '🟡';
      const estTxt = r.estado === 'cerrada' ? 'Cerrada' : r.estado === 'anulada' ? 'Anulada' : 'Abierta';
      const kg = numV(r.mov_cantidad) > 0
        ? numV(r.mov_cantidad)
        : (r.lotes ?? []).reduce((a, l) => a + numV(l.peso_recepcionado_kg || l.peso_neto_kg), 0);
      const quien = actorVisible(r.actor_name, r.cerrada_por || r.created_by, o.resolverActor);
      L.push('', `${icon} *${r.numero}* (${estTxt})${kg > 0 ? `: *${pesoKg(kg)}*` : ''}`);
      L.push(`  👤 Cargó/Cerró *${quien}*`);
    }
  }

  // 3. Consumos (Martillos / Aceite) hoy
  if (consumosHoy > 0) {
    L.push('');
    L.push('🔧 *Consumos cargados hoy*');
    if (martHoy.length > 0) {
      const cons = martHoy.reduce((a, m) => a + numV(m.consumidos), 0);
      const ent = martHoy.reduce((a, m) => a + numV(m.cantidad_entregados), 0);
      const fac = martHoy.reduce((a, m) => a + numV(m.usd_facturados) + numV(m.usd_entregados), 0);
      const users = [...new Set(martHoy.map((m) => actorVisible(m.actor_name, m.created_by, o.resolverActor)))].join(', ');
      const detalle = cons > 0 ? `*${fmt0(cons)} und* consumidas` : `*${fmt0(ent)} und* entregadas`;
      L.push(`🔨 Martillos: ${detalle}${fac > 0 ? ` (*${usd(fac)}*)` : ''} · Cargó: ${users}`);
    }
    if (aceHoy.length > 0) {
      const cons = aceHoy.reduce((a, m) => a + numV(m.consumidos), 0);
      const ent = aceHoy.reduce((a, m) => a + numV(m.cantidad_entregados), 0);
      const fac = aceHoy.reduce((a, m) => a + numV(m.usd_facturados) + numV(m.usd_entregados), 0);
      const users = [...new Set(aceHoy.map((m) => actorVisible(m.actor_name, m.created_by, o.resolverActor)))].join(', ');
      const detalle = cons > 0 ? `*${fmt0(cons)} L* consumidos` : `*${fmt0(ent)} L* entregados`;
      L.push(`🛢️ Aceite: ${detalle}${fac > 0 ? ` (*${usd(fac)}*)` : ''} · Cargó: ${users}`);
    }
  }

  const quienAct = o.actualizadaPor?.trim();
  if (quienAct) {
    L.push('');
    L.push(`*CAJA ACTUALIZADA POR ${quienAct.toUpperCase()}*`);
  }
  const recibidoAcumulado = o.movimientosCaja.reduce((total, m) => total + numV(m.kg_recibidos), 0);
  L.push('', '📌 *Saldos actuales*');
  L.push(`💼 Saldo de caja: *${usd(o.saldosActuales.saldoUsd)}*`);
  L.push(`⚖ Saldo de casiterita: *${pesoKg(o.saldosActuales.saldoKg)}*`);
  L.push(`📦 Recibido por MGG: *${pesoKg(recibidoAcumulado)}*`);
  L.push(`📈 Tasa actual: *${usd(o.saldosActuales.tasa)}/kg*`);

  return {
    texto: L.join('\n'),
    movimientosHoy: movsHoy.length,
    recepcionesHoy: recsHoy.length,
    consumosHoy,
    hayActividadHoy,
  };
}

/** Versión WhatsApp ejecutiva del Resumen de Caja de Peramanal. */
export function armarResumenCajaAcopioWhatsapp(
  resumen: ResumenCajaAcopio,
  saldos: SaldosCierreAcopio,
  actualizadaPor?: string | null,
): string {
  const pctTxt = (v: number) => `${(v * 100).toFixed(1)}%`;
  const L: string[] = [];
  L.push('📊 *RESUMEN DE CAJA · CENTRO DE COSTO PERAMANAL*');
  L.push(`📅 Corte: *${formatoFechaCorta(resumen.fechaActualizacion)}* (${resumen.dias} días acumulados)`);
  L.push('');
  L.push(`💵 USD entregados: *${usd(resumen.totalEntregado)}*`);
  L.push(`🧾 Facturados: *${usd(resumen.totalFacturado)}*`);
  L.push(`💸 Gastos Caja: *${usd(resumen.totalGastos)}* (${pctTxt(resumen.pctGastos)})`);
  L.push(`👷 Nómina: *${usd(resumen.totalNominas)}* (${pctTxt(resumen.pctNomina)})`);
  if (resumen.totalTraslado > 0) L.push(`🚚 Traslado: *${usd(resumen.totalTraslado)}*`);
  if (resumen.totalInversion > 0) L.push(`🏗️ Inversión: *${usd(resumen.totalInversion)}*`);

  if (resumen.gastosPorCategoria.length > 0) {
    L.push('');
    L.push('📂 *Top categorías de gasto*');
    for (const c of resumen.gastosPorCategoria.slice(0, 6)) {
      L.push(`  🔹 ${c.valor}: *${usd(c.monto)}* (${pctTxt(c.pct)})`);
    }
  }

  L.push('');
  L.push('📌 *Saldos vigentes*');
  L.push(`💼 Saldo de caja: *${usd(saldos.saldoUsd)}*`);
  L.push(`⚖️ Saldo en Kg: *${fmt0(saldos.saldoKg)} Kg*`);
  L.push(`📈 Tasa actual: *${usd(saldos.tasa)} /Kg*`);

  const quienAct = actualizadaPor?.trim();
  if (quienAct) {
    L.push('');
    L.push(`*CAJA ACTUALIZADA POR ${quienAct.toUpperCase()}*`);
  }
  return L.join('\n');
}
