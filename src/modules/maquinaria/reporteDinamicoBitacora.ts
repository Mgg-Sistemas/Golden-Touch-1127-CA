/* ============================================================
   Control de Maquinaria · Reporte Dinámico de Bitácora
   Dos reportes moldeables en formato ficha técnica (1 a 1 o todos):
     1) MANTENIMIENTO Y SERVICIO
     2) REPUESTOS E INSUMOS (estilo factura)
   Cruza bitácora, órdenes de servicio, compras (OC/CS/SD) y tesorería
   (comprobantes y datos de pago), preservando facturas para vista previa.
   ============================================================ */

import { norm } from '@/shared/lib/texto';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import type { MantenimientoMaquinaria } from './maquinariaMant.repository';
import { TIPOS_MANTENIMIENTO } from './maquinariaMant.repository';
import type { LecturaVigente, OrdenServicio } from './flota.repository';
import { etiquetaServicio } from './flota';
import { avisoDeEquipo } from './avisoEquipo';

export type TipoReporteBitacora = 'mantenimiento_servicio' | 'repuestos_insumos';
export type AlcanceReporteBitacora = 'equipo' | 'todos';

export interface FacturaAdjunto {
  bucket: 'compras-oc' | 'servicios-directos';
  path: string;
  nombre: string;
  tipo: 'factura' | 'comprobante';
}

export interface DatosPagoResumen {
  metodoTexto: string;
  comprobanteNumero: string | null;
  fechaPago: string | null;
  cajaNombre: string | null;
  cuenta: string | null;
  montoPagado: number | null;
  monedaPagada: string | null;
}

export interface ItemRepuestoLinea {
  descripcion: string;
  cantidad: number;
  unidad: string;
  precioUnitario: number | null;
  subtotal: number | null;
  moneda: string;
  origen: 'compra' | 'almacen' | 'bitacora';
}

export interface RegistroMantenimientoServicio {
  id: string;
  equipoId: string;
  fecha: string;
  origen: 'bitacora' | 'orden_servicio' | 'solicitud_servicio' | 'servicio_directo';
  codigoReferencia: string | null;
  tipoMantenimiento: string;
  servicioRealizado: string;
  tallerOMecanico: string | null;
  solicitadoPor: string | null;
  analistaSolicitud: string | null;
  costoServicio: number | null;
  moneda: string;
  estadoCompra: string | null;
  numeroComprobantePago: string | null;
  datosPago: DatosPagoResumen | null;
  facturas: FacturaAdjunto[];
  horometro: number | null;
  kilometraje: number | null;
  alertaKm: number | null;
}

export interface RegistroRepuestosInsumos {
  id: string;
  equipoId: string;
  fecha: string;
  codigoReferencia: string | null;
  solicitadoPor: string | null;
  analistaSolicitud: string | null;
  proveedor: string | null;
  items: ItemRepuestoLinea[];
  total: number | null;
  moneda: string;
  datosPago: DatosPagoResumen | null;
  numeroComprobantePago: string | null;
  facturas: FacturaAdjunto[];
  estadoCompra: string | null;
}

export interface ProximoMantenimientoInfo {
  fechaEstimada: string | null;
  detalleLectura: string | null;
  etiqueta: string;
}

export interface FichaEquipoReporte {
  equipo: MaquinariaEquipo;
  mantenimientos: RegistroMantenimientoServicio[];
  repuestos: RegistroRepuestosInsumos[];
  totalesMantPorMoneda: Record<string, number>;
  totalesRepPorMoneda: Record<string, number>;
  proximoMantenimiento: ProximoMantenimientoInfo;
}

export interface FiltroReporteDinamicoBitacora {
  tipoReporte: TipoReporteBitacora;
  alcance: AlcanceReporteBitacora;
  equipoId: string;
  desde: string;
  hasta: string;
  busqueda: string;
  tipoMantenimiento: string;
  proveedorOTaller: string;
  soloConCosto: boolean;
  soloConFactura: boolean;
  fechaProximoManual: string;
}

export const FILTRO_REPORTE_DINAMICO_INICIAL: FiltroReporteDinamicoBitacora = {
  tipoReporte: 'mantenimiento_servicio',
  alcance: 'todos',
  equipoId: '',
  desde: '',
  hasta: '',
  busqueda: '',
  tipoMantenimiento: '',
  proveedorOTaller: '',
  soloConCosto: false,
  soloConFactura: false,
  fechaProximoManual: '',
};

/* ───────────── Tipos crudos para el ensamblador puro ───────────── */

export interface OrdenItemCrudo {
  nombre?: string | null;
  descripcion?: string | null;
  cantidad?: number | null;
  unidad?: string | null;
  precio?: number | null;
  precio_usd?: number | null;
  precio_eur?: number | null;
  equipo_id?: string | null;
  equipo_nombre?: string | null;
  categoria_servicio?: string | null;
  orden_servicio?: string | null;
  insumo_nombre?: string | null;
  insumo_producto_id?: string | null;
  productoId?: string | null;
  pieza_maquinaria?: boolean | null;
  sin_insumo?: boolean | null;
  es_servicio?: boolean | null;
  finalidad?: string | null;
}

export interface MetodoPagoCrudo {
  metodo?: string | null;
  moneda?: string | null;
  monto?: number | null;
  datos?: Record<string, unknown> | null;
}

export interface OrdenCrudaBitacora {
  id: string;
  codigo: string;
  oc_codigo?: string | null;
  tipo?: string | null;
  estado?: string | null;
  solicitante?: string | null;
  solicitante_email?: string | null;
  oc_creada_por?: string | null;
  oc_emitida_por?: string | null;
  aprobada_por?: string | null;
  proveedor_id?: string | null;
  total?: number | string | null;
  total_moneda?: string | null;
  moneda?: string | null;
  created_at: string;
  pagada_en?: string | null;
  caja_id?: string | null;
  caja_mov_id?: string | null;
  factura_path?: string | null;
  factura_nombre?: string | null;
  factura_recepcion_path?: string | null;
  factura_recepcion_nombre?: string | null;
  comprobantes_pago?: Array<{ path?: string; nombre?: string }> | null;
  metodo_pago?: MetodoPagoCrudo[] | null;
  items?: OrdenItemCrudo[] | null;
  motivo?: string | null;
  finalidad?: string | null;
  numero_administracion?: string | null;
}

export interface ServicioDirectoItemCrudo {
  descripcion?: string | null;
  cantidad?: number | null;
  gasto?: number | null;
  equipo_id?: string | null;
  equipo_nombre?: string | null;
  insumo_nombre?: string | null;
  insumo_producto_id?: string | null;
  sin_insumo?: boolean | null;
  categoria?: string | null;
}

export interface ServicioDirectoCrudo {
  id: string;
  codigo?: string | null;
  descripcion?: string | null;
  estado?: string | null;
  gasto?: number | string | null;
  moneda?: string | null;
  proveedor_id?: string | null;
  proveedor_nombre?: string | null;
  equipo_id?: string | null;
  equipo_nombre?: string | null;
  solicitante?: string | null;
  actor?: string | null;
  actor_name?: string | null;
  created_at: string;
  finalizada_at?: string | null;
  pagada_at?: string | null;
  caja_id?: string | null;
  caja_mov_id?: string | null;
  adjunto_path?: string | null;
  adjunto_nombre?: string | null;
  pago_legs?: Array<{ monto?: number; moneda?: string; cajaId?: string; cuenta?: string }> | null;
  pago_externo?: boolean | null;
  pago_externo_nombre?: string | null;
  items?: ServicioDirectoItemCrudo[] | null;
}

export interface EntregaAlmacenCruda {
  id: string;
  codigo: string;
  equipo_id: string;
  ref_codigo?: string | null;
  almacen?: string | null;
  items?: Array<{ nombre?: string; cantidad?: number; unidad?: string }> | null;
  entregado_por?: string | null;
  entregado_por_nombre?: string | null;
  created_at: string;
}

export interface MovimientoCajaCrudo {
  id: string;
  caja_id?: string | null;
  tipo?: string | null;
  monto?: number | string | null;
  moneda?: string | null;
  motivo?: string | null;
  cuenta?: string | null;
  beneficiario?: string | null;
  ref_orden_id?: string | null;
  nota_entrega?: string | null;
  gasto_correlativo?: string | null;
  at?: string | null;
}

export interface ContextoEnsamblajeBitacora {
  equipos: MaquinariaEquipo[];
  mantenimientos: MantenimientoMaquinaria[];
  ordenesServicio: OrdenServicio[];
  ordenesCompra: OrdenCrudaBitacora[];
  serviciosDirectos: ServicioDirectoCrudo[];
  entregasAlmacen: EntregaAlmacenCruda[];
  movimientosCaja: MovimientoCajaCrudo[];
  cajasPorId: Map<string, string>;
  proveedoresPorId: Map<string, string>;
  lecturasPorEquipo: Map<string, LecturaVigente>;
  resolverNombre: (guardado?: string | null, correo?: string | null) => string;
}

/* ───────────── Utilidades de formato y extracción ───────────── */

const METODO_LABEL: Record<string, string> = {
  transferencia: 'Transferencia',
  pago_movil: 'Pago móvil',
  efectivo_usd: 'Efectivo USD',
  efectivo_bs: 'Efectivo Bs',
  zelle: 'Zelle',
  binance_usdt: 'Binance USDT',
  usdt: 'USDT',
  credito: 'Crédito',
  cheque: 'Cheque',
};

const ESTADO_COMPRA_LABEL: Record<string, string> = {
  pendiente: 'Solicitado',
  aprobada: 'Aprobado',
  oc_creada: 'Por aprobación',
  cuenta_abierta: 'Crédito / cuenta abierta',
  confirmada_metodo: 'Confirmado (método)',
  oc_aprobada: 'Confirmado pagar',
  por_recibir: 'Por recibir',
  pagada: 'Pagado',
  recibida: 'Recibido / realizado',
  finalizada: 'Finalizado',
};

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function diaIso(iso?: string | null): string {
  if (!iso) return '';
  if (iso.length === 10 && /^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function fmtFechaCorta(iso?: string | null): string {
  const f = diaIso(iso);
  const [y, m, d] = f.split('-');
  return y && m && d ? `${d}/${m}/${y}` : f || '—';
}

export function normalizarMoneda(m?: string | null): string {
  const raw = (m ?? '').trim().toUpperCase();
  if (!raw || raw === '$' || raw === 'USD' || raw === 'DIVISA' || raw === 'DIVISAS') return 'USD';
  if (raw === 'USDT') return 'USDT';
  if (raw === 'BS' || raw === 'VES' || raw === 'BOLIVARES' || raw === 'BOLÍVARES') return 'Bs';
  if (raw === 'EUR' || raw === '€') return 'EUR';
  return raw;
}

export function fmtMontoMoneda(monto: number | null | undefined, moneda = 'USD'): string {
  if (monto == null || !Number.isFinite(monto)) return '—';
  const mon = normalizarMoneda(moneda);
  const numStr = Number(monto).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (mon === 'Bs') return `Bs ${numStr}`;
  if (mon === 'EUR') return `€ ${numStr}`;
  if (mon === 'USDT') return `${numStr} USDT`;
  return `$ ${numStr}`;
}

export function limpiarEmojisTexto(s: string): string {
  return s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '').replace(/\s+/g, ' ').trim();
}

export function etiquetaTipoMantLimpia(tipo?: string | null, tipos?: string[] | null): string {
  const lista = Array.isArray(tipos) && tipos.length ? tipos : tipo ? [tipo] : [];
  if (!lista.length) return 'MANTENIMIENTO GENERAL';
  const nombres = [...new Set(lista.map((t) => {
    const found = TIPOS_MANTENIMIENTO.find((x) => x.value === t);
    return (found ? found.label : limpiarEmojisTexto(t)).toUpperCase();
  }).filter(Boolean))];
  return nombres.join(' · ') || 'MANTENIMIENTO GENERAL';
}

/**
 * Extrae el número de comprobante / referencia de pago desde los movimientos de
 * Tesorería (`movimientos_caja`) y/o los datos de la orden.
 * Prioriza: Ref. Bs XXXX · ID Binance XXXX · correlativo de gasto · nota de entrega.
 */
export function extraerNumeroComprobanteTesoreria(
  movs: MovimientoCajaCrudo[],
  orden?: { numero_administracion?: string | null; oc_codigo?: string | null } | null,
): string | null {
  const refs: string[] = [];
  const agregar = (v?: string | null) => {
    const limpio = (v ?? '').trim();
    if (limpio && !refs.includes(limpio)) refs.push(limpio);
  };

  for (const m of movs) {
    if (m.gasto_correlativo) agregar(m.gasto_correlativo);
    if (m.nota_entrega) agregar(`NE ${m.nota_entrega}`);
    const motivo = m.motivo ?? '';
    // Referencias estándar de Tesorería (referenciasPago.ts): «Ref. Bs 1234», «ID Binance NEVP», «Ref. Bs (cuenta) 1234»
    const matches = motivo.matchAll(/(?:Ref\.\s*Bs|ID\s*Binance|Ref\.?\s*(?:Pago|Transf\.?)?|Comprobante\s*#?)\s*(?:\([^)]+\)\s*)?[A-Za-z0-9-]{3,}/gi);
    for (const match of matches) {
      agregar(match[0].replace(/\s+/g, ' ').trim());
    }
  }
  if (!refs.length && orden?.numero_administracion) {
    agregar(orden.numero_administracion);
  }
  return refs.length ? refs.join(' · ') : null;
}

/** Formatea los datos del pago uniendo Compras (`metodo_pago`) y Tesorería (`movimientos_caja`). */
export function construirDatosPago(
  metodoPago: MetodoPagoCrudo[] | null | undefined,
  movs: MovimientoCajaCrudo[],
  cajasPorId: Map<string, string>,
  ordenMeta?: {
    pagadaEn?: string | null;
    numeroAdministracion?: string | null;
    ocCodigo?: string | null;
    pagoLegs?: Array<{ monto?: number; moneda?: string; cajaId?: string; cuenta?: string }> | null;
    pagoExterno?: boolean | null;
    pagoExternoNombre?: string | null;
  },
): DatosPagoResumen | null {
  const movsReales = movs.filter((m) => !/^Comisi[oó]n bancaria/i.test((m.motivo ?? '').trim()));
  const comprobanteNumero = extraerNumeroComprobanteTesoreria(movsReales.length ? movsReales : movs, {
    numero_administracion: ordenMeta?.numeroAdministracion,
    oc_codigo: ordenMeta?.ocCodigo,
  });

  const partesMetodo: string[] = [];
  if (Array.isArray(metodoPago)) {
    for (const mp of metodoPago) {
      const lbl = METODO_LABEL[(mp.metodo ?? '').toLowerCase()] ?? (mp.metodo ?? '');
      const mon = mp.moneda ? normalizarMoneda(mp.moneda) : '';
      const datos = mp.datos ?? {};
      const detalleDato = [
        typeof datos.banco === 'string' ? datos.banco : '',
        typeof datos.telefono === 'string' ? datos.telefono : '',
        typeof datos.email_o_id === 'string' ? datos.email_o_id : '',
        typeof datos.titular === 'string' ? datos.titular : '',
      ].filter(Boolean).slice(0, 2).join(' · ');
      const txt = [lbl, mon, detalleDato].filter(Boolean).join(' ');
      if (txt) partesMetodo.push(txt);
    }
  }

  if (!partesMetodo.length && Array.isArray(ordenMeta?.pagoLegs)) {
    for (const leg of ordenMeta.pagoLegs) {
      const caja = leg.cajaId ? cajasPorId.get(leg.cajaId) : '';
      const txt = [caja, leg.cuenta, leg.moneda ? normalizarMoneda(leg.moneda) : ''].filter(Boolean).join(' · ');
      if (txt) partesMetodo.push(txt);
    }
  }

  if (!partesMetodo.length && ordenMeta?.pagoExterno) {
    partesMetodo.push(ordenMeta.pagoExternoNombre ? `Pago externo (${ordenMeta.pagoExternoNombre})` : 'Pago externo');
  }

  const movPrincipal = movsReales[0] ?? movs[0] ?? null;
  const cajaNombre = movPrincipal?.caja_id ? (cajasPorId.get(movPrincipal.caja_id) ?? null) : null;
  const cuenta = movPrincipal?.cuenta ?? null;
  const fechaPago = diaIso(movPrincipal?.at ?? ordenMeta?.pagadaEn) || null;
  const monedaPagada = movPrincipal?.moneda ? normalizarMoneda(movPrincipal.moneda) : null;
  const montoPagado = movsReales.length
    ? round2(movsReales.reduce((acc, m) => acc + (num(m.monto) ?? 0), 0))
    : null;

  if (!partesMetodo.length && !comprobanteNumero && !movPrincipal) return null;

  const metodoTexto = partesMetodo.length
    ? partesMetodo.join(' | ')
    : [cajaNombre, cuenta, monedaPagada].filter(Boolean).join(' · ') || 'Pagado en Tesorería';

  return {
    metodoTexto,
    comprobanteNumero,
    fechaPago,
    cajaNombre,
    cuenta,
    montoPagado,
    monedaPagada,
  };
}

/** Extrae las facturas y comprobantes adjuntos de una orden (`compras-oc`). */
export function extraerFacturasDeOrden(o: OrdenCrudaBitacora): FacturaAdjunto[] {
  const out: FacturaAdjunto[] = [];
  const vistos = new Set<string>();
  const agregar = (path: string | null | undefined, nombre: string | null | undefined, tipo: 'factura' | 'comprobante') => {
    const p = (path ?? '').trim();
    if (!p || vistos.has(p)) return;
    vistos.add(p);
    out.push({
      bucket: 'compras-oc',
      path: p,
      nombre: (nombre ?? '').trim() || p.split('/').pop() || (tipo === 'factura' ? 'Factura' : 'Comprobante'),
      tipo,
    });
  };
  agregar(o.factura_recepcion_path, o.factura_recepcion_nombre, 'factura');
  agregar(o.factura_path, o.factura_nombre, 'factura');
  if (Array.isArray(o.comprobantes_pago)) {
    for (const c of o.comprobantes_pago) agregar(c?.path, c?.nombre, 'comprobante');
  }
  return out;
}

/** Extrae facturas/adjuntos de un servicio directo (`servicios-directos`). */
export function extraerFacturasDeServicioDirecto(sd: ServicioDirectoCrudo): FacturaAdjunto[] {
  const p = (sd.adjunto_path ?? '').trim();
  if (!p) return [];
  return [{
    bucket: 'servicios-directos',
    path: p,
    nombre: (sd.adjunto_nombre ?? '').trim() || p.split('/').pop() || 'Factura',
    tipo: 'factura',
  }];
}

/** Formatea una línea estilo factura: `- GOMA · 4 UND · $ 3,40 · TOTAL $ 13,60`. */
export function formatearLineaFacturaRepuesto(item: ItemRepuestoLinea): string {
  const cant = Number(item.cantidad || 0).toLocaleString('es-VE', { maximumFractionDigits: 2 });
  const unid = (item.unidad || 'UND').toUpperCase();
  const base = `- ${item.descripcion.toUpperCase()}  ${cant} ${unid}`;
  if (item.precioUnitario == null && item.subtotal == null) return base;
  const pUnit = item.precioUnitario != null ? fmtMontoMoneda(item.precioUnitario, item.moneda) : '—';
  const tot = item.subtotal != null ? fmtMontoMoneda(item.subtotal, item.moneda) : '—';
  return `${base}  ${pUnit}  TOTAL ${tot}`;
}

/** Determina si un ítem de orden corresponde a un repuesto/insumo comprable. */
function esItemRepuesto(it: OrdenItemCrudo, ordenTipo?: string | null): boolean {
  if (ordenTipo === 'producto') return true;
  if (it.pieza_maquinaria === true) return true;
  if ((it.categoria_servicio ?? '').toUpperCase().includes('REPUESTO')) return true;
  if (it.insumo_producto_id || it.insumo_nombre) return true;
  if (it.sin_insumo === true || it.es_servicio === true) return false;
  return false;
}

function monedaDeOrden(o: OrdenCrudaBitacora, movs: MovimientoCajaCrudo[]): string {
  if (o.total_moneda) return normalizarMoneda(o.total_moneda);
  if (o.moneda) return normalizarMoneda(o.moneda);
  const mpMon = o.metodo_pago?.find((m) => m.moneda)?.moneda;
  if (mpMon) return normalizarMoneda(mpMon);
  const movMon = movs.find((m) => m.moneda)?.moneda;
  if (movMon) return normalizarMoneda(movMon);
  return 'USD';
}

function precioUnitarioDeItem(it: OrdenItemCrudo, moneda: string): number | null {
  if (moneda === 'EUR' && num(it.precio_eur) != null) return num(it.precio_eur);
  if ((moneda === 'USD' || moneda === 'USDT') && num(it.precio_usd) != null) return num(it.precio_usd);
  return num(it.precio);
}

/** Extrae códigos OS-YYYY-NNNN / SS-YYYY-NNNN / CS-YYYY-NNNN embebidos en observaciones de bitácora. */
function extraerCodigosTexto(texto?: string | null): { os?: string; ss?: string; cs?: string } {
  const t = texto ?? '';
  const os = t.match(/\bOS-\d{4}-\d+\b/i)?.[0]?.toUpperCase();
  const ss = t.match(/\bSS-\d{4}-\d+\b/i)?.[0]?.toUpperCase();
  const cs = t.match(/\bCS-\d{4}-\d+\b/i)?.[0]?.toUpperCase();
  return { os, ss, cs };
}

/**
 * Calcula la leyenda de PRÓXIMO MANTENIMIENTO del equipo.
 * Si el usuario indica una fecha manual en el modal, esa tiene prioridad.
 * Si no, estima una fecha usando el historial de bitácora + intervalos (horas/km)
 * o indica la meta de horas/km para que siempre salga clara y centrada al pie.
 */
export function calcularProximoMantenimiento(
  equipo: MaquinariaEquipo,
  lectura: LecturaVigente | null,
  mantenimientosEquipo: MantenimientoMaquinaria[],
  fechaManual?: string | null,
): ProximoMantenimientoInfo {
  const manual = (fechaManual ?? '').trim();
  const av = avisoDeEquipo(equipo, lectura, mantenimientosEquipo[0]);

  const partesDetalle: string[] = [];
  if (av.avisoH && lectura?.horometro != null) {
    const metaH = Math.round(lectura.horometro + av.avisoH.restante);
    partesDetalle.push(`${metaH.toLocaleString('es-VE')} h (${av.avisoH.restante <= 0 ? `vencido ${Math.abs(av.avisoH.restante).toLocaleString('es-VE')} h` : `faltan ${av.avisoH.restante.toLocaleString('es-VE')} h`})`);
  } else if (Number(equipo.mantenimiento_cada_hrs) > 0) {
    partesDetalle.push(`cada ${Number(equipo.mantenimiento_cada_hrs).toLocaleString('es-VE')} h`);
  }
  if (av.avisoK && lectura?.kilometraje != null) {
    const metaK = Math.round(lectura.kilometraje + av.avisoK.restante);
    partesDetalle.push(`${metaK.toLocaleString('es-VE')} km (${av.avisoK.restante <= 0 ? `vencido ${Math.abs(av.avisoK.restante).toLocaleString('es-VE')} km` : `faltan ${av.avisoK.restante.toLocaleString('es-VE')} km`})`);
  } else if (Number(equipo.mantenimiento_cada_km) > 0) {
    partesDetalle.push(`cada ${Number(equipo.mantenimiento_cada_km).toLocaleString('es-VE')} km`);
  }
  const detalleLectura = partesDetalle.length ? partesDetalle.join(' · ') : null;

  if (manual) {
    return {
      fechaEstimada: manual,
      detalleLectura,
      etiqueta: `PRÓXIMO MANTENIMIENTO: ${fmtFechaCorta(manual)}`,
    };
  }

  // Si hay >= 2 mantenimientos preventivos con fecha, estimamos la cadencia promedio en días
  const fechas = [...new Set(mantenimientosEquipo.map((m) => diaIso(m.fecha)).filter(Boolean))].sort();
  if (fechas.length >= 2) {
    const ultima = fechas[fechas.length - 1];
    const penultima = fechas[fechas.length - 2];
    const diffDias = Math.round((Date.parse(`${ultima}T12:00:00Z`) - Date.parse(`${penultima}T12:00:00Z`)) / 86_400_000);
    if (diffDias >= 7 && diffDias <= 180) {
      const est = new Date(`${ultima}T12:00:00Z`);
      est.setUTCDate(est.getUTCDate() + diffDias);
      const fechaEst = est.toISOString().slice(0, 10);
      return {
        fechaEstimada: fechaEst,
        detalleLectura,
        etiqueta: `PRÓXIMO MANTENIMIENTO: ${fmtFechaCorta(fechaEst)}`,
      };
    }
  }

  // Si hay al menos 1 mantenimiento, proyectamos +30 días (preventivo estándar mensual) si no hay lectura
  if (fechas.length === 1) {
    const ultima = fechas[0];
    const est = new Date(`${ultima}T12:00:00Z`);
    est.setUTCDate(est.getUTCDate() + 30);
    const fechaEst = est.toISOString().slice(0, 10);
    return {
      fechaEstimada: fechaEst,
      detalleLectura,
      etiqueta: detalleLectura
        ? `PRÓXIMO MANTENIMIENTO: ${fmtFechaCorta(fechaEst)} (${detalleLectura})`
        : `PRÓXIMO MANTENIMIENTO: ${fmtFechaCorta(fechaEst)}`,
    };
  }

  return {
    fechaEstimada: null,
    detalleLectura,
    etiqueta: detalleLectura
      ? `PRÓXIMO MANTENIMIENTO: ${detalleLectura.toUpperCase()}`
      : 'PRÓXIMO MANTENIMIENTO: POR PROGRAMAR',
  };
}

export function sumarTotalesPorMoneda(
  montos: Array<{ monto: number | null; moneda: string }>,
): Record<string, number> {
  const acc: Record<string, number> = {};
  for (const x of montos) {
    if (x.monto == null || !Number.isFinite(x.monto) || x.monto === 0) continue;
    const mon = normalizarMoneda(x.moneda);
    acc[mon] = round2((acc[mon] ?? 0) + x.monto);
  }
  return acc;
}

export function formatearTotalesPorMoneda(totales: Record<string, number>): string {
  const entradas = Object.entries(totales).filter(([, v]) => v > 0);
  if (!entradas.length) return '$ 0,00';
  return entradas.map(([mon, val]) => fmtMontoMoneda(val, mon)).join('  +  ');
}

/* ───────────── Ensamblador principal: une todas las fuentes ───────────── */

export function ensamblarFichasReporteDinamico(
  ctx: ContextoEnsamblajeBitacora,
  filtro: FiltroReporteDinamicoBitacora,
): FichaEquipoReporte[] {
  const equiposPorId = new Map(ctx.equipos.map((e) => [e.id, e]));
  const ordenCompraPorId = new Map(ctx.ordenesCompra.map((o) => [o.id, o]));
  const ordenCompraPorCodigo = new Map<string, OrdenCrudaBitacora>();
  for (const o of ctx.ordenesCompra) {
    if (o.codigo) ordenCompraPorCodigo.set(o.codigo.toUpperCase(), o);
    if (o.oc_codigo) ordenCompraPorCodigo.set(o.oc_codigo.toUpperCase(), o);
  }
  const ordenServPorCodigo = new Map(ctx.ordenesServicio.map((os) => [os.codigo.toUpperCase(), os]));

  // Agrupar movimientos_caja por ref_orden_id y por id directo (caja_mov_id)
  const movsPorOrdenId = new Map<string, MovimientoCajaCrudo[]>();
  const movPorId = new Map<string, MovimientoCajaCrudo>();
  for (const mc of ctx.movimientosCaja) {
    movPorId.set(mc.id, mc);
    if (mc.ref_orden_id) {
      const arr = movsPorOrdenId.get(mc.ref_orden_id) ?? [];
      arr.push(mc);
      movsPorOrdenId.set(mc.ref_orden_id, arr);
    }
  }

  const movsDeOrden = (o: OrdenCrudaBitacora): MovimientoCajaCrudo[] => {
    const arr = [...(movsPorOrdenId.get(o.id) ?? [])];
    if (o.caja_mov_id && movPorId.has(o.caja_mov_id) && !arr.some((x) => x.id === o.caja_mov_id)) {
      arr.push(movPorId.get(o.caja_mov_id)!);
    }
    return arr;
  };

  const movsDeSd = (sd: ServicioDirectoCrudo): MovimientoCajaCrudo[] => {
    const out: MovimientoCajaCrudo[] = [];
    if (sd.caja_mov_id && movPorId.has(sd.caja_mov_id)) out.push(movPorId.get(sd.caja_mov_id)!);
    return out;
  };

  const analistaDeOrden = (o: OrdenCrudaBitacora): string | null => {
    const email = o.oc_creada_por || o.oc_emitida_por || o.aprobada_por || null;
    if (!email) return null;
    const res = ctx.resolverNombre(null, email);
    return res || email;
  };

  const solicitanteDeOrden = (o: OrdenCrudaBitacora): string | null => {
    const res = ctx.resolverNombre(o.solicitante, o.solicitante_email);
    return res || o.solicitante || null;
  };

  // Estructuras por equipo
  const mantPorEquipo = new Map<string, RegistroMantenimientoServicio[]>();
  const repPorEquipo = new Map<string, RegistroRepuestosInsumos[]>();
  const mantCrudosPorEquipo = new Map<string, MantenimientoMaquinaria[]>();

  const pushMant = (r: RegistroMantenimientoServicio) => {
    const arr = mantPorEquipo.get(r.equipoId) ?? [];
    arr.push(r);
    mantPorEquipo.set(r.equipoId, arr);
  };
  const pushRep = (r: RegistroRepuestosInsumos) => {
    const arr = repPorEquipo.get(r.equipoId) ?? [];
    arr.push(r);
    repPorEquipo.set(r.equipoId, arr);
  };

  const osUsadasEnBitacora = new Set<string>();
  const ocUsadasEnMant = new Set<string>();

  // 1) Registros de Bitácora (`maquinaria_mantenimientos`), enriquecidos con OS + Compras + Tesorería
  for (const m of ctx.mantenimientos) {
    if (!equiposPorId.has(m.equipo_id)) continue;
    const arrCrudo = mantCrudosPorEquipo.get(m.equipo_id) ?? [];
    arrCrudo.push(m);
    mantCrudosPorEquipo.set(m.equipo_id, arrCrudo);

    const cods = extraerCodigosTexto(m.observacion);
    const os = cods.os ? ordenServPorCodigo.get(cods.os) : undefined;
    if (os) osUsadasEnBitacora.add(os.id);

    const oc = (os?.orden_compra_id ? ordenCompraPorId.get(os.orden_compra_id) : undefined)
      ?? (cods.ss ? ordenCompraPorCodigo.get(cods.ss) : undefined)
      ?? (cods.cs ? ordenCompraPorCodigo.get(cods.cs) : undefined);

    if (oc) ocUsadasEnMant.add(`${m.equipo_id}:${oc.id}`);

    const movs = oc ? movsDeOrden(oc) : [];
    const moneda = oc ? monedaDeOrden(oc, movs) : 'USD';
    const proveedor = oc?.proveedor_id ? (ctx.proveedoresPorId.get(oc.proveedor_id) ?? null) : null;
    const datosPago = oc
      ? construirDatosPago(oc.metodo_pago, movs, ctx.cajasPorId, {
          pagadaEn: oc.pagada_en,
          numeroAdministracion: oc.numero_administracion,
          ocCodigo: oc.oc_codigo,
        })
      : null;

    const costoRaw = oc ? num(oc.total) : null;
    const costoServicio = costoRaw != null && costoRaw > 0 ? round2(costoRaw) : null;
    const codigosRef = [os?.codigo, oc?.oc_codigo || oc?.codigo].filter(Boolean).join(' · ') || null;
    const servicioRealizado = [
      (m.trabajo ?? '').trim(),
      m.pieza ? `Pieza: ${m.pieza}` : '',
      m.consumibles ? `Consumibles: ${m.consumibles}` : '',
    ].filter(Boolean).join('\n') || (os?.descripcion ?? 'Servicio registrado en bitácora');

    const tallerOMecanico = [
      (m.mecanico ?? '').trim(),
      proveedor && norm(proveedor) !== norm(m.mecanico ?? '') ? proveedor : '',
    ].filter(Boolean).join(' / ') || os?.responsable || null;

    const solicitadoPor = (oc ? solicitanteDeOrden(oc) : null)
      || (os ? ctx.resolverNombre(os.actor_name, os.created_by) : null)
      || ctx.resolverNombre(m.actor_name, m.created_by)
      || null;

    pushMant({
      id: `mant-${m.id}`,
      equipoId: m.equipo_id,
      fecha: diaIso(m.fecha),
      origen: 'bitacora',
      codigoReferencia: codigosRef,
      tipoMantenimiento: etiquetaTipoMantLimpia(m.tipo, m.tipos),
      servicioRealizado,
      tallerOMecanico,
      solicitadoPor,
      analistaSolicitud: oc ? analistaDeOrden(oc) : null,
      costoServicio,
      moneda,
      estadoCompra: oc?.estado ? (ESTADO_COMPRA_LABEL[oc.estado] ?? oc.estado) : null,
      numeroComprobantePago: datosPago?.comprobanteNumero ?? null,
      datosPago,
      facturas: oc ? extraerFacturasDeOrden(oc) : [],
      horometro: num(m.horometro),
      kilometraje: num(m.kilometraje),
      alertaKm: num(m.alerta_km),
    });
  }

  // 2) Órdenes de Servicio no reflejadas todavía en bitácora
  for (const os of ctx.ordenesServicio) {
    if (osUsadasEnBitacora.has(os.id) || os.estado === 'anulada' || !equiposPorId.has(os.equipo_id)) continue;
    const oc = os.orden_compra_id ? ordenCompraPorId.get(os.orden_compra_id) : undefined;
    if (oc) ocUsadasEnMant.add(`${os.equipo_id}:${oc.id}`);
    const movs = oc ? movsDeOrden(oc) : [];
    const moneda = oc ? monedaDeOrden(oc, movs) : 'USD';
    const proveedor = oc?.proveedor_id ? (ctx.proveedoresPorId.get(oc.proveedor_id) ?? null) : null;
    const datosPago = oc
      ? construirDatosPago(oc.metodo_pago, movs, ctx.cajasPorId, {
          pagadaEn: oc.pagada_en,
          numeroAdministracion: oc.numero_administracion,
          ocCodigo: oc.oc_codigo,
        })
      : null;
    const costoRaw = oc ? num(oc.total) : null;

    pushMant({
      id: `os-${os.id}`,
      equipoId: os.equipo_id,
      fecha: diaIso(os.cerrada_at ?? os.created_at),
      origen: 'orden_servicio',
      codigoReferencia: [os.codigo, oc?.oc_codigo || oc?.codigo].filter(Boolean).join(' · '),
      tipoMantenimiento: limpiarEmojisTexto(etiquetaServicio(os.tipo, os.trabajos)).toUpperCase() || 'ORDEN DE SERVICIO',
      servicioRealizado: [os.trabajos?.join('\n'), os.descripcion, os.nota_cierre].filter(Boolean).join('\n') || 'Orden de servicio',
      tallerOMecanico: [os.responsable, proveedor].filter(Boolean).join(' / ') || null,
      solicitadoPor: (oc ? solicitanteDeOrden(oc) : null) || ctx.resolverNombre(os.actor_name, os.created_by) || null,
      analistaSolicitud: oc ? analistaDeOrden(oc) : null,
      costoServicio: costoRaw != null && costoRaw > 0 ? round2(costoRaw) : null,
      moneda,
      estadoCompra: oc?.estado ? (ESTADO_COMPRA_LABEL[oc.estado] ?? oc.estado) : null,
      numeroComprobantePago: datosPago?.comprobanteNumero ?? null,
      datosPago,
      facturas: oc ? extraerFacturasDeOrden(oc) : [],
      horometro: num(os.horometro),
      kilometraje: num(os.kilometraje),
      alertaKm: null,
    });
  }

  // 3) Órdenes de Compras (`ordenes`) ligadas a equipos (servicios + repuestos/insumos)
  for (const oc of ctx.ordenesCompra) {
    const items = Array.isArray(oc.items) ? oc.items : [];
    const itemsPorEquipo = new Map<string, OrdenItemCrudo[]>();
    for (const it of items) {
      if (!it.equipo_id || !equiposPorId.has(it.equipo_id)) continue;
      const arr = itemsPorEquipo.get(it.equipo_id) ?? [];
      arr.push(it);
      itemsPorEquipo.set(it.equipo_id, arr);
    }

    const movs = movsDeOrden(oc);
    const moneda = monedaDeOrden(oc, movs);
    const proveedor = oc.proveedor_id ? (ctx.proveedoresPorId.get(oc.proveedor_id) ?? null) : null;
    const datosPago = construirDatosPago(oc.metodo_pago, movs, ctx.cajasPorId, {
      pagadaEn: oc.pagada_en,
      numeroAdministracion: oc.numero_administracion,
      ocCodigo: oc.oc_codigo,
    });
    const facturas = extraerFacturasDeOrden(oc);
    const solicitadoPor = solicitanteDeOrden(oc);
    const analista = analistaDeOrden(oc);
    const estadoCompra = oc.estado ? (ESTADO_COMPRA_LABEL[oc.estado] ?? oc.estado) : null;
    const codigoRef = [oc.oc_codigo, oc.codigo].filter(Boolean).join(' · ') || oc.codigo;

    for (const [eqId, eqItems] of itemsPorEquipo.entries()) {
      // 3a) Para MANTENIMIENTO Y SERVICIO (si es servicio y no se incluyó ya por bitácora/OS)
      if (oc.tipo === 'servicio' && !ocUsadasEnMant.has(`${eqId}:${oc.id}`)) {
        const soloServicio = eqItems.filter((it) => !esItemRepuesto(it, oc.tipo) || it.es_servicio === true);
        const baseItems = soloServicio.length ? soloServicio : eqItems;
        const costoItems = baseItems.reduce((acc, it) => {
          const p = precioUnitarioDeItem(it, moneda);
          return acc + (p != null ? p * (num(it.cantidad) ?? 1) : 0);
        }, 0);
        const costo = costoItems > 0 ? round2(costoItems) : (itemsPorEquipo.size === 1 && (num(oc.total) ?? 0) > 0 ? round2(num(oc.total)!) : null);
        const tipoTxt = [...new Set(baseItems.map((it) => limpiarEmojisTexto(it.categoria_servicio || 'MANTENIMIENTO').toUpperCase()))].join(' · ');
        const desc = baseItems.map((it) => {
          const nombre = limpiarEmojisTexto(it.nombre || it.descripcion || 'Servicio');
          const fin = (it.finalidad ?? '').trim();
          return fin && norm(fin) !== norm(nombre) ? `${nombre} — ${fin}` : nombre;
        }).join('\n');

        pushMant({
          id: `oc-mant-${oc.id}-${eqId}`,
          equipoId: eqId,
          fecha: diaIso(oc.pagada_en ?? oc.created_at),
          origen: 'solicitud_servicio',
          codigoReferencia: codigoRef,
          tipoMantenimiento: tipoTxt || 'SERVICIO DE MANTENIMIENTO',
          servicioRealizado: desc || oc.finalidad || oc.motivo || 'Servicio de mantenimiento',
          tallerOMecanico: proveedor,
          solicitadoPor,
          analistaSolicitud: analista,
          costoServicio: costo,
          moneda,
          estadoCompra,
          numeroComprobantePago: datosPago?.comprobanteNumero ?? null,
          datosPago,
          facturas,
          horometro: null,
          kilometraje: null,
          alertaKm: null,
        });
      }

      // 3b) Para REPUESTOS E INSUMOS (todo ítem de producto, pieza_maquinaria, categoría REPUESTOS o con insumo)
      const itemsRep = eqItems.filter((it) => esItemRepuesto(it, oc.tipo));
      if (itemsRep.length) {
        const lineas: ItemRepuestoLinea[] = itemsRep.map((it) => {
          const cant = num(it.cantidad) ?? 1;
          const pUnit = precioUnitarioDeItem(it, moneda);
          const sub = pUnit != null ? round2(pUnit * cant) : null;
          return {
            descripcion: limpiarEmojisTexto(it.insumo_nombre || it.nombre || it.descripcion || 'Repuesto'),
            cantidad: cant,
            unidad: (it.unidad || 'UND').toUpperCase(),
            precioUnitario: pUnit != null && pUnit > 0 ? round2(pUnit) : null,
            subtotal: sub != null && sub > 0 ? sub : null,
            moneda,
            origen: 'compra',
          };
        });
        const sumaLineas = round2(lineas.reduce((acc, l) => acc + (l.subtotal ?? 0), 0));
        const total = sumaLineas > 0
          ? sumaLineas
          : (itemsPorEquipo.size === 1 && (num(oc.total) ?? 0) > 0 ? round2(num(oc.total)!) : null);

        pushRep({
          id: `oc-rep-${oc.id}-${eqId}`,
          equipoId: eqId,
          fecha: diaIso(oc.pagada_en ?? oc.created_at),
          codigoReferencia: codigoRef,
          solicitadoPor,
          analistaSolicitud: analista,
          proveedor,
          items: lineas,
          total,
          moneda,
          datosPago,
          numeroComprobantePago: datosPago?.comprobanteNumero ?? null,
          facturas,
          estadoCompra,
        });
      }
    }
  }

  // 4) Servicios Directos (`servicios_directos`)
  for (const sd of ctx.serviciosDirectos) {
    const items = Array.isArray(sd.items) ? sd.items : [];
    const equiposAfectados = new Set<string>();
    if (sd.equipo_id && equiposPorId.has(sd.equipo_id)) equiposAfectados.add(sd.equipo_id);
    for (const it of items) {
      if (it.equipo_id && equiposPorId.has(it.equipo_id)) equiposAfectados.add(it.equipo_id);
    }
    if (!equiposAfectados.size) continue;

    const movs = movsDeSd(sd);
    const moneda = normalizarMoneda(sd.moneda || movs[0]?.moneda || 'USD');
    const proveedor = (sd.proveedor_nombre ?? '').trim() || (sd.proveedor_id ? (ctx.proveedoresPorId.get(sd.proveedor_id) ?? null) : null);
    const datosPago = construirDatosPago(null, movs, ctx.cajasPorId, {
      pagadaEn: sd.pagada_at ?? sd.finalizada_at,
      pagoLegs: sd.pago_legs,
      pagoExterno: sd.pago_externo,
      pagoExternoNombre: sd.pago_externo_nombre,
    });
    const facturas = extraerFacturasDeServicioDirecto(sd);
    const solicitadoPor = (sd.solicitante ?? '').trim() || null;
    const analista = ctx.resolverNombre(sd.actor_name, sd.actor) || null;
    const estadoCompra = sd.estado ? (ESTADO_COMPRA_LABEL[sd.estado] ?? sd.estado) : null;
    const fechaSd = diaIso(sd.pagada_at ?? sd.finalizada_at ?? sd.created_at);

    for (const eqId of equiposAfectados) {
      const propios = items.filter((it) => it.equipo_id === eqId);
      const lineasSd = propios.length ? propios : (sd.equipo_id === eqId ? items : []);
      const costoSd = lineasSd.length
        ? round2(lineasSd.reduce((acc, it) => acc + (num(it.gasto) ?? 0), 0))
        : (num(sd.gasto) ?? null);

      const descSd = lineasSd.map((it) => limpiarEmojisTexto(it.descripcion || 'Servicio directo')).join('\n')
        || limpiarEmojisTexto(sd.descripcion || 'Servicio directo');

      pushMant({
        id: `sd-mant-${sd.id}-${eqId}`,
        equipoId: eqId,
        fecha: fechaSd,
        origen: 'servicio_directo',
        codigoReferencia: sd.codigo ?? 'Servicio directo',
        tipoMantenimiento: limpiarEmojisTexto(lineasSd[0]?.categoria || 'SERVICIO DIRECTO').toUpperCase(),
        servicioRealizado: descSd,
        tallerOMecanico: proveedor,
        solicitadoPor: solicitadoPor ?? analista,
        analistaSolicitud: analista,
        costoServicio: costoSd != null && costoSd > 0 ? costoSd : null,
        moneda,
        estadoCompra,
        numeroComprobantePago: datosPago?.comprobanteNumero ?? null,
        datosPago,
        facturas,
        horometro: null,
        kilometraje: null,
        alertaKm: null,
      });

      const repSd = lineasSd.filter((it) => !!(it.insumo_nombre || it.insumo_producto_id));
      if (repSd.length) {
        const repLineas: ItemRepuestoLinea[] = repSd.map((it) => {
          const cant = num(it.cantidad) ?? 1;
          const sub = num(it.gasto);
          return {
            descripcion: limpiarEmojisTexto(it.insumo_nombre || it.descripcion || 'Insumo'),
            cantidad: cant,
            unidad: 'UND',
            precioUnitario: sub != null && cant > 0 ? round2(sub / cant) : null,
            subtotal: sub != null && sub > 0 ? round2(sub) : null,
            moneda,
            origen: 'compra',
          };
        });
        const totalRep = round2(repLineas.reduce((acc, l) => acc + (l.subtotal ?? 0), 0));
        pushRep({
          id: `sd-rep-${sd.id}-${eqId}`,
          equipoId: eqId,
          fecha: fechaSd,
          codigoReferencia: sd.codigo ?? 'Servicio directo',
          solicitadoPor: solicitadoPor ?? analista,
          analistaSolicitud: analista,
          proveedor,
          items: repLineas,
          total: totalRep > 0 ? totalRep : null,
          moneda,
          datosPago,
          numeroComprobantePago: datosPago?.comprobanteNumero ?? null,
          facturas,
          estadoCompra,
        });
      }
    }
  }

  // 5) Entregas de almacén (repuestos/insumos entregados desde inventario interno)
  for (const ent of ctx.entregasAlmacen) {
    if (!equiposPorId.has(ent.equipo_id)) continue;
    const items = Array.isArray(ent.items) ? ent.items : [];
    if (!items.length) continue;
    pushRep({
      id: `ent-rep-${ent.id}`,
      equipoId: ent.equipo_id,
      fecha: diaIso(ent.created_at),
      codigoReferencia: [ent.codigo, ent.ref_codigo].filter(Boolean).join(' · '),
      solicitadoPor: ctx.resolverNombre(ent.entregado_por_nombre, ent.entregado_por) || null,
      analistaSolicitud: null,
      proveedor: ent.almacen ? `Almacén (${ent.almacen})` : 'Almacén interno',
      items: items.map((it) => ({
        descripcion: limpiarEmojisTexto(it.nombre || 'Insumo'),
        cantidad: num(it.cantidad) ?? 1,
        unidad: (it.unidad || 'UND').toUpperCase(),
        precioUnitario: null,
        subtotal: null,
        moneda: 'USD',
        origen: 'almacen',
      })),
      total: null,
      moneda: 'USD',
      datosPago: null,
      numeroComprobantePago: null,
      facturas: [],
      estadoCompra: 'Entregado de almacén',
    });
  }

  // Aplicar filtros y construir fichas finales
  const q = norm(filtro.busqueda);
  const fTipo = norm(filtro.tipoMantenimiento);
  const fProv = norm(filtro.proveedorOTaller);
  const enRango = (f: string) => (!filtro.desde || f >= filtro.desde) && (!filtro.hasta || f <= filtro.hasta);

  const equiposObjetivo = filtro.alcance === 'equipo' && filtro.equipoId
    ? ctx.equipos.filter((e) => e.id === filtro.equipoId)
    : [...ctx.equipos].sort((a, b) => a.equipo.localeCompare(b.equipo, 'es'));

  const fichas: FichaEquipoReporte[] = [];

  for (const eq of equiposObjetivo) {
    const mants = (mantPorEquipo.get(eq.id) ?? [])
      .filter((r) => enRango(r.fecha))
      .filter((r) => !fTipo || norm(r.tipoMantenimiento).includes(fTipo))
      .filter((r) => !fProv || norm(r.tallerOMecanico ?? '').includes(fProv))
      .filter((r) => !filtro.soloConCosto || (r.costoServicio != null && r.costoServicio > 0))
      .filter((r) => !filtro.soloConFactura || r.facturas.length > 0)
      .filter((r) => !q || norm([
        eq.equipo, eq.placa, r.tipoMantenimiento, r.servicioRealizado, r.tallerOMecanico,
        r.solicitadoPor, r.analistaSolicitud, r.codigoReferencia, r.numeroComprobantePago,
      ].filter(Boolean).join(' ')).includes(q))
      .sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0));

    const reps = (repPorEquipo.get(eq.id) ?? [])
      .filter((r) => enRango(r.fecha))
      .filter((r) => !fProv || norm(r.proveedor ?? '').includes(fProv))
      .filter((r) => !filtro.soloConCosto || (r.total != null && r.total > 0))
      .filter((r) => !filtro.soloConFactura || r.facturas.length > 0)
      .filter((r) => !q || norm([
        eq.equipo, eq.placa, r.proveedor, r.solicitadoPor, r.analistaSolicitud,
        r.codigoReferencia, r.numeroComprobantePago, ...r.items.map((i) => i.descripcion),
      ].filter(Boolean).join(' ')).includes(q))
      .sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0));

    const tieneRegistros = filtro.tipoReporte === 'mantenimiento_servicio' ? mants.length > 0 : reps.length > 0;
    // En modo "todos", solo mostramos equipos que tienen registros tras los filtros.
    // En modo "equipo" (1 a 1), siempre incluimos la ficha del equipo seleccionado.
    if (filtro.alcance === 'todos' && !tieneRegistros) continue;

    const crudos = (mantCrudosPorEquipo.get(eq.id) ?? []).sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    const proximo = calcularProximoMantenimiento(
      eq,
      ctx.lecturasPorEquipo.get(eq.id) ?? null,
      crudos,
      filtro.alcance === 'equipo' ? filtro.fechaProximoManual : null,
    );

    fichas.push({
      equipo: eq,
      mantenimientos: mants,
      repuestos: reps,
      totalesMantPorMoneda: sumarTotalesPorMoneda(mants.map((m) => ({ monto: m.costoServicio, moneda: m.moneda }))),
      totalesRepPorMoneda: sumarTotalesPorMoneda(reps.map((r) => ({ monto: r.total, moneda: r.moneda }))),
      proximoMantenimiento: proximo,
    });
  }

  return fichas;
}
