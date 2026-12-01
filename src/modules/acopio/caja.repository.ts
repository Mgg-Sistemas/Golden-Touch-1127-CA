/* ============================================================
   Golden Touch · Centro de Acopio · CAJA PERAMANAL (Supabase)
   Libro de caja (réplica de la hoja "CAJA PERAMANAL - GOLDEN TOUCH").
   · Cada movimiento se clasifica en uno de los 5 grupos (CLASIFICACIONES).
   · La TASA del material se deriva de los agregados:
       tasa = (Σ facturados + Σ gastos + Σ nominas) / Σ kg_cerrados
   · Los saldos corrientes (K y M del Excel) se calculan aquí al listar.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import { crearRecepcionDesdeCierre } from '@/modules/recepciones/recepciones.repository';
import { construirMovimientosAcopio } from './movimientosAcopioCalc';
import type { CajaCierre, CajaMovimiento, CajaResumen, EdicionCajaCerrada, ClasificacionAcopio, ContratoAcopio, CostoClase, GrupoClasificacion, TransferenciaInter } from '@/shared/lib/types';

export const GRUPOS: { key: GrupoClasificacion; label: string; color: string }[] = [
  { key: 'movimientos_caja', label: 'Movimientos de Caja', color: '#3b82f6' },
  { key: 'contratos',        label: 'Contratos',           color: '#22c55e' },
  { key: 'gastos_caja',      label: 'Gastos Caja',         color: '#ef4444' },
  { key: 'nomina',           label: 'Nómina',              color: '#a855f7' },
  { key: 'traslado',         label: 'Traslado',            color: '#f59e0b' },
];
export const grupoLabel = (g?: string | null) => GRUPOS.find((x) => x.key === g)?.label ?? '—';
export const grupoColor = (g?: string | null) => GRUPOS.find((x) => x.key === g)?.color ?? 'var(--border-strong)';

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/* ───────────── Clasificaciones ───────────── */

export async function listClasificaciones(): Promise<ClasificacionAcopio[]> {
  const { data, error } = await supabase
    .from('acopio_clasificaciones')
    .select('*')
    .eq('activo', true)
    .order('grupo', { ascending: true })
    .order('orden', { ascending: true });
  if (error) throw error;
  return (data ?? []) as ClasificacionAcopio[];
}

export async function addClasificacion(grupo: GrupoClasificacion, valor: string): Promise<ClasificacionAcopio> {
  const v = valor.trim();
  if (!v) throw new Error('Indica el valor de la clasificación.');
  const { data, error } = await supabase
    .from('acopio_clasificaciones')
    // El número lo pone la base (disparador `acopio_clasificacion_numera`): toma el
    // siguiente del grupo. Antes aquí iba un 999 fijo y todas las categorías nuevas
    // terminaban amontonadas en el mismo puesto, con lo que la numeración de la
    // lista dejaba de significar algo.
    .insert({ grupo, valor: v })
    .select('*')
    .single();
  if (error) {
    if ((error as { code?: string }).code === '23505') throw new Error('Esa clasificación ya existe en el grupo (los acentos no cuentan).');
    throw error;
  }
  return data as ClasificacionAcopio;
}

/** Lista TODAS las clasificaciones (incluidas las inactivas), opcionalmente filtradas por grupo.
 *  Para los gestores de categorías, donde se debe ver y reactivar lo desactivado. */
export async function listClasificacionesAll(grupo?: GrupoClasificacion): Promise<ClasificacionAcopio[]> {
  let q = supabase.from('acopio_clasificaciones').select('*')
    .order('grupo', { ascending: true }).order('orden', { ascending: true }).order('valor', { ascending: true });
  if (grupo) q = q.eq('grupo', grupo);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as ClasificacionAcopio[];
}

export async function updateClasificacion(id: string, valor: string): Promise<void> {
  const v = valor.trim();
  if (!v) throw new Error('Indica el valor de la categoría.');
  const { error } = await supabase.from('acopio_clasificaciones').update({ valor: v }).eq('id', id);
  if (error) {
    if ((error as { code?: string }).code === '23505') throw new Error('Esa categoría ya existe en el grupo (los acentos no cuentan).');
    throw error;
  }
}

export async function setClasificacionActivo(id: string, activo: boolean): Promise<void> {
  const { error } = await supabase.from('acopio_clasificaciones').update({ activo }).eq('id', id);
  if (error) throw error;
}

/* ───────────── Movimientos ───────────── */

export interface CajaMovimientoInput {
  fecha: string;
  descripcion?: string | null;
  usd_entregado?: number;
  kg_cerrados?: number;
  facturados?: number;
  gastos?: number;
  nominas?: number;
  traslado?: number;
  /** Columna K del Excel: sale del saldo de caja, no suma a la tasa ni a Gastos GT. */
  inversion?: number;
  kg_recibidos?: number;
  clasif_grupo?: GrupoClasificacion | null;
  clasif_valor?: string | null;
  costo_clasificacion?: string | null;
  costo_subclasificacion?: string | null;
  equipo?: string | null;
  caja_id?: string | null;
}

/** Las categorías de gasto "atadas a un vehículo/equipo" terminan en
 *  "REPUESTOS - REPARACIONES - SERVICIOS" (VEHÍCULO, MAQ. LIVIANA/PESADA, MOTO…).
 *  En esos gastos el formulario despliega la lista buscable de equipos de combustible. */
export function esCategoriaVehiculo(valor?: string | null): boolean {
  return /REPUESTOS\s*-\s*REPARACIONES\s*-\s*SERVICIOS/i.test(valor ?? '');
}

/**
 * Lista los movimientos en orden cronológico y calcula los saldos corrientes
 * (K = saldo $ y M = saldo Kg) acumulando fila a fila, como en el Excel.
 * Si se pasa `cajaId`, filtra a ese cierre.
 */
export async function listCajaMovimientos(cajaId?: string): Promise<CajaMovimiento[]> {
  let q = supabase
    .from('acopio_caja_movimientos')
    .select('*')
    .order('fecha', { ascending: true })
    .order('orden', { ascending: true })
    .order('created_at', { ascending: true });
  if (cajaId) q = q.eq('caja_id', cajaId);
  const { data, error } = await q;
  if (error) throw error;
  let saldoUsd = 0;
  let saldoKg = 0;
  return (data ?? []).map((row) => {
    const m = row as CajaMovimiento;
    saldoUsd += num(m.usd_entregado) - num(m.facturados) - num(m.gastos) - num(m.nominas) - num(m.traslado) - num(m.inversion);
    saldoKg += num(m.kg_cerrados) - num(m.kg_recibidos);
    return { ...m, saldo_usd: saldoUsd, saldo_kg: saldoKg };
  });
}

/**
 * TASA actual del material en acopio = (Σ facturados + Σ gastos + Σ nóminas) / Σ kg_cerrados.
 * Es la que usa la casiterita como costo al cerrarse un contrato desde Producción.
 */
export async function tasaActualAcopio(): Promise<number> {
  const movs = await listCajaMovimientos();
  const kg = movs.reduce((a, m) => a + num(m.kg_cerrados), 0);
  if (kg <= 0) return 0;
  const base = movs.reduce((a, m) => a + num(m.facturados) + num(m.gastos) + num(m.nominas), 0);
  return base / kg;
}

/* ───────────── Resumen de caja (réplica de la hoja «RESUMEN CAJA PERAMANAL GT») ───────────── */

export interface CategoriaResumen { valor: string; monto: number; pct: number }
export interface ResumenCajaAcopio {
  centro: string;
  fechaInicio: string | null;     // primera fecha de movimiento
  fechaActualizacion: string;     // hoy (fecha del sistema)
  dias: number;                   // días transcurridos desde el inicio
  movimientos: number;
  totalEntregado: number;
  totalFacturado: number;
  totalGastos: number;
  totalNominas: number;
  totalTraslado: number;
  totalInversion: number;         // columna K del Excel (fuera de la tasa)
  totalGastado: number;           // gastos + nóminas
  saldoUsd: number;               // entregado − facturados − gastos − nóminas − traslado − inversión
  pctGastos: number;              // gastos / total gastado
  pctNomina: number;              // nóminas / total gastado
  gastosPorCategoria: CategoriaResumen[];
  nominaPorCategoria: CategoriaResumen[];
  kgProduccion: number;           // Σ kg_cerrados (casiterita que entra)
  kgEnviados: number;             // Σ kg_recibidos (enviado a MGG)
  diferenciaKg: number;           // enviados − producción
  tasaMaterial: number;           // (facturados + gastos + nóminas) / kg producción
}

/** Hoy en zona Venezuela (YYYY-MM-DD). */
function hoyVE(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).slice(0, 10);
}

/**
 * Resumen financiero de la caja del Centro de Acopio (como la hoja del Excel):
 * período + días, saldo actual, total entregado/gastado, % gastos vs % nómina,
 * distribución de gastos y nómina por categoría, y bloque de Kg de casiterita.
 */
export async function resumenCajaAcopio(
  cajaId?: string,
  rango?: { desde?: string | null; hasta?: string | null },
): Promise<ResumenCajaAcopio> {
  const [todosMovs, contratos, caja] = await Promise.all([
    listCajaMovimientos(),
    listContratosParaCierre().catch(() => [] as ContratoAcopio[]),
    cajaId
      ? supabase.from('acopio_cajas').select('*').eq('id', cajaId).maybeSingle().then((r) => (r.data as CajaCierre | null) ?? null)
      : Promise.resolve(null),
  ]);
  const esHistorico = caja?.estado === 'cerrada';
  const movsCaja = todosMovs.filter((m) => {
    if (!cajaId) return true;
    if (esHistorico) return m.caja_id === cajaId;
    return m.caja_id === cajaId || m.caja_id == null;
  });
  // Filtro opcional por rango de fechas (inclusive). Las fechas son 'YYYY-MM-DD',
  // así que la comparación lexicográfica equivale a la cronológica.
  const movs = movsCaja.filter((m) => {
    const f = m.fecha ?? '';
    if (rango?.desde && f < rango.desde) return false;
    if (rango?.hasta && f > rango.hasta) return false;
    return true;
  });
  const ctrs = contratos.filter((c) => {
    if (c.estado !== 'cerrado') return false;
    const f = c.fecha ?? '';
    if (caja?.fecha_inicio && f < caja.fecha_inicio) return false;
    if (esHistorico && caja?.fecha_fin && f > caja.fecha_fin) return false;
    if (rango?.desde && f < rango.desde) return false;
    if (rango?.hasta && f > rango.hasta) return false;
    return true;
  });

  const sum = (f: (m: CajaMovimiento) => unknown) => movs.reduce((a, m) => a + num(f(m)), 0);
  const kgContratos = ctrs.reduce((a, c) => a + num(c.kg_seco_limpio), 0);
  const facturadoContratos = ctrs.reduce((a, c) => {
    if ((c.tipo ?? '') !== 'minero') return a;
    const kg = num(c.kg_seco_limpio);
    const t = num(c.tasa);
    return a + (t > 0 ? Math.round(kg * t * 100) / 100 : 0);
  }, 0);

  const totalEntregado = sum((m) => m.usd_entregado);
  const totalFacturado = sum((m) => m.facturados) + facturadoContratos;
  const totalGastos = sum((m) => m.gastos);
  const totalNominas = sum((m) => m.nominas);
  const totalTraslado = sum((m) => m.traslado);
  const totalInversion = sum((m) => m.inversion);
  const totalGastado = totalGastos + totalNominas;
  // Redondeo a centavos y normalización del «-0» (evita mostrar «$ -0,00»).
  const round2 = (n: number) => { const v = Math.round(n * 100) / 100; return v === 0 ? 0 : v; };
  const saldoUsd = round2(totalEntregado - totalFacturado - totalGastos - totalNominas - totalTraslado - totalInversion);
  const kgProduccion = sum((m) => m.kg_cerrados) + kgContratos;
  const kgEnviados = sum((m) => m.kg_recibidos);

  // Distribución por categoría. La base del % es el total de ESA tabla, así cada
  // tabla (gastos / nómina) cierra en 100% por sí sola.
  const porCategoria = (grupo: GrupoClasificacion, campo: (m: CajaMovimiento) => unknown, base: number): CategoriaResumen[] => {
    const map = new Map<string, number>();
    for (const m of movs) {
      if (m.clasif_grupo !== grupo) continue;
      const k = (m.clasif_valor ?? '').trim() || 'Sin categoría';
      map.set(k, (map.get(k) ?? 0) + num(campo(m)));
    }
    return Array.from(map.entries())
      .map(([valor, monto]) => ({ valor, monto, pct: base > 0 ? monto / base : 0 }))
      .sort((a, b) => b.monto - a.monto);
  };

  const fechas = movs.map((m) => m.fecha).filter(Boolean).sort();
  const hayRango = !!(rango?.desde || rango?.hasta);
  const fechaInicio = (!hayRango && caja?.fecha_inicio) ? caja.fecha_inicio : (fechas[0] ?? null);
  const fechaActualizacion = hoyVE();
  const dias = fechaInicio ? Math.max(0, Math.round((Date.parse(fechaActualizacion) - Date.parse(fechaInicio)) / 86400000)) : 0;

  return {
    centro: 'PERAMANAL GT',
    fechaInicio, fechaActualizacion, dias, movimientos: movs.length + ctrs.length,
    totalEntregado, totalFacturado, totalGastos, totalNominas, totalTraslado, totalInversion, totalGastado, saldoUsd,
    pctGastos: totalGastado > 0 ? totalGastos / totalGastado : 0,
    pctNomina: totalGastado > 0 ? totalNominas / totalGastado : 0,
    // La nómina entra como una categoría más dentro de los gastos: una sola tabla
    // cuyo total es el total gastado y cuyos porcentajes suman 100%.
    gastosPorCategoria: [
      ...porCategoria('gastos_caja', (m) => m.gastos, totalGastado),
      ...porCategoria('nomina', (m) => m.nominas, totalGastado),
    ].sort((a, b) => b.monto - a.monto),
    nominaPorCategoria: [],
    kgProduccion, kgEnviados, diferenciaKg: kgEnviados - kgProduccion,
    tasaMaterial: kgProduccion > 0 ? (totalFacturado + totalGastos + totalNominas) / kgProduccion : 0,
  };
}

/** Agregados de cabecera + tasa del material. */
export function resumirCaja(movs: CajaMovimiento[]): CajaResumen {
  const r = movs.reduce(
    (a, m) => ({
      usdEntregado: a.usdEntregado + num(m.usd_entregado),
      kgCerrados: a.kgCerrados + num(m.kg_cerrados),
      facturados: a.facturados + num(m.facturados),
      gastos: a.gastos + num(m.gastos),
      nominas: a.nominas + num(m.nominas),
      traslado: a.traslado + num(m.traslado),
      inversion: a.inversion + num(m.inversion),
      kgRecibidos: a.kgRecibidos + num(m.kg_recibidos),
    }),
    { usdEntregado: 0, kgCerrados: 0, facturados: 0, gastos: 0, nominas: 0, traslado: 0, inversion: 0, kgRecibidos: 0 },
  );
  // L3 = D − G − H − I − J − K: la inversión sale del saldo pero no de la tasa.
  const saldoUsd = r.usdEntregado - r.facturados - r.gastos - r.nominas - r.traslado - r.inversion;
  const saldoKg = r.kgCerrados - r.kgRecibidos;
  // F3 = (G3 + H3 + I3) / E3
  const tasa = r.kgCerrados > 0 ? (r.facturados + r.gastos + r.nominas) / r.kgCerrados : 0;
  return { ...r, saldoUsd, saldoKg, tasa };
}

export async function crearMovimientoCaja(input: CajaMovimientoInput, actor: string, actorName?: string | null, opts?: { skipDeudaMgg?: boolean }): Promise<CajaMovimiento> {
  if (!input.fecha) throw new Error('Indica la fecha del movimiento.');

  // El formulario manda el `caja_id` que la pantalla tenía cargado. Si mientras tanto
  // otra persona cerró esa caja, el movimiento corresponde a la caja NUEVA: se reapunta
  // solo, en vez de perder lo que la persona acaba de escribir. La base igual lo bloquea
  // (trigger `trg_movimiento_en_caja_cerrada`), esto es para que no llegue a ese error.
  let cajaId = input.caja_id ?? null;
  if (cajaId) {
    const { data: c } = await supabase.from('acopio_cajas').select('estado').eq('id', cajaId).maybeSingle();
    if ((c as { estado?: string } | null)?.estado === 'cerrada') {
      const { data: abierta } = await supabase.from('acopio_cajas')
        .select('id').eq('estado', 'abierta').order('created_at', { ascending: false }).limit(1).maybeSingle();
      cajaId = (abierta as { id?: string } | null)?.id ?? null;
    }
  }

  const payload = {
    fecha: input.fecha,
    descripcion: input.descripcion?.trim() || null,
    usd_entregado: num(input.usd_entregado),
    kg_cerrados: num(input.kg_cerrados),
    facturados: num(input.facturados),
    gastos: num(input.gastos),
    nominas: num(input.nominas),
    traslado: num(input.traslado),
    inversion: num(input.inversion),
    kg_recibidos: num(input.kg_recibidos),
    clasif_grupo: input.clasif_grupo ?? null,
    clasif_valor: input.clasif_valor?.trim() || null,
    costo_clasificacion: input.costo_clasificacion?.trim() || null,
    costo_subclasificacion: input.costo_subclasificacion?.trim() || null,
    equipo: input.equipo?.trim() || null,
    caja_id: cajaId,
    created_by: actor,
    actor_name: actorName ?? null,
  };
  const { data, error } = await supabase.from('acopio_caja_movimientos').insert(payload).select('*').single();
  if (error) throw error;

  // La deuda a MGG por "USD entregados" la mantiene SINCRONIZADA un trigger en la
  // base (sync_deuda_mgg_acopio): la cuenta por pagar a MGG siempre vale el total
  // de USD entregados (= la tarjeta), sin importar inserciones/ediciones/bajas. Por
  // eso aquí ya NO se crea/acumula manualmente (evita duplicar el monto).
  const entregado = num(input.usd_entregado);
  if (entregado > 0 && !opts?.skipDeudaMgg) {
    // ESPEJO en el sistema MGG: la misma deuda como CUENTA POR COBRAR (GT como
    // cliente), incremental, vía el puente inter-sistema. Gateado por env: solo se
    // emite cuando MGG ya corre el receptor nuevo (si no, crearía un movimiento
    // basura allí). `transf_id` = id del movimiento → idempotente.
    if ((import.meta.env.VITE_PUENTE_CXC_MGG as string | undefined) === 'on') {
      try {
        await supabase.functions.invoke('transfer-enviar', {
          body: {
            tipo: 'transferencia', recurso: 'cuenta_por_cobrar', transf_id: (data as CajaMovimiento).id,
            empresa_origen: (import.meta.env.VITE_EMPRESA_CODIGO as string | undefined)?.trim() || 'golden-touch',
            empresa_destino: 'mgg', monto: entregado, moneda: 'USD',
            cliente_nombre: 'GOLDEN TOUCH 1127 C.A.',
            motivo: 'USD entregados (centro de costo)', actor, actor_name: actorName ?? null,
          },
        });
      } catch { /* puente best-effort: no bloquea el registro local */ }
    }
  }
  return data as CajaMovimiento;
}

export async function actualizarMovimientoCaja(id: string, input: CajaMovimientoInput): Promise<CajaMovimiento> {
  const { data, error } = await supabase
    .from('acopio_caja_movimientos')
    .update({
      fecha: input.fecha,
      descripcion: input.descripcion?.trim() || null,
      usd_entregado: num(input.usd_entregado),
      kg_cerrados: num(input.kg_cerrados),
      facturados: num(input.facturados),
      gastos: num(input.gastos),
      nominas: num(input.nominas),
      traslado: num(input.traslado),
      inversion: num(input.inversion),
      kg_recibidos: num(input.kg_recibidos),
      clasif_grupo: input.clasif_grupo ?? null,
      clasif_valor: input.clasif_valor?.trim() || null,
      costo_clasificacion: input.costo_clasificacion?.trim() || null,
      costo_subclasificacion: input.costo_subclasificacion?.trim() || null,
      equipo: input.equipo?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return data as CajaMovimiento;
}

/* ───────────── Consumo de gastos por equipo (drill-down del resumen) ───────────── */

export interface ConsumoEquipoAcopio { id: string; nombre: string; cantidad: number; valor: number }

/**
 * Gasto por EQUIPO de una categoría de vehículo (grupo gastos_caja), en un rango/caja.
 * `cantidad` = cantidad de movimientos; `valor` = suma de gastos $. Alimenta la gráfica
 * de "consumo por equipo" del resumen de caja (réplica de la gráfica de combustible).
 */
export async function consumoGastosPorEquipo(opts: {
  categoria: string; cajaId?: string | null; desde?: string | null; hasta?: string | null;
}): Promise<ConsumoEquipoAcopio[]> {
  let q = supabase.from('acopio_caja_movimientos')
    .select('equipo, gastos')
    .eq('clasif_grupo', 'gastos_caja')
    .eq('clasif_valor', opts.categoria);
  if (opts.cajaId) q = q.eq('caja_id', opts.cajaId);
  if (opts.desde) q = q.gte('fecha', opts.desde);
  if (opts.hasta) q = q.lte('fecha', opts.hasta);
  const { data, error } = await q;
  if (error) throw error;
  const acc = new Map<string, { cantidad: number; valor: number }>();
  for (const row of (data ?? []) as Array<{ equipo: string | null; gastos: number }>) {
    const g = num(row.gastos);
    if (g <= 0) continue;
    const clave = (row.equipo ?? '').trim() || '— sin equipo —';
    const cur = acc.get(clave) ?? { cantidad: 0, valor: 0 };
    cur.cantidad += 1; cur.valor += g;
    acc.set(clave, cur);
  }
  return Array.from(acc.entries())
    .map(([nombre, v]) => ({ id: nombre, nombre, cantidad: v.cantidad, valor: Math.round(v.valor * 100) / 100 }))
    .sort((a, b) => b.valor - a.valor);
}

/**
 * Detalle de gasto de UNA categoría (cualquiera), agrupado por la DESCRIPCIÓN del
 * movimiento. `cantidad` = nº de movimientos con esa descripción; `valor` = suma de
 * gastos $. Alimenta la gráfica/tabla del drill-down de cualquier categoría de gasto
 * (las de vehículo usan `consumoGastosPorEquipo`, que agrupa por equipo).
 */
export async function gastosDetalleCategoria(opts: {
  categoria: string; cajaId?: string | null; desde?: string | null; hasta?: string | null;
}): Promise<ConsumoEquipoAcopio[]> {
  let q = supabase.from('acopio_caja_movimientos')
    .select('descripcion, gastos, fecha')
    .eq('clasif_grupo', 'gastos_caja')
    .eq('clasif_valor', opts.categoria);
  if (opts.cajaId) q = q.eq('caja_id', opts.cajaId);
  if (opts.desde) q = q.gte('fecha', opts.desde);
  if (opts.hasta) q = q.lte('fecha', opts.hasta);
  const { data, error } = await q;
  if (error) throw error;
  const acc = new Map<string, { cantidad: number; valor: number }>();
  for (const row of (data ?? []) as Array<{ descripcion: string | null; gastos: number }>) {
    const g = num(row.gastos);
    if (g <= 0) continue;
    const clave = (row.descripcion ?? '').trim() || '— sin descripción —';
    const cur = acc.get(clave) ?? { cantidad: 0, valor: 0 };
    cur.cantidad += 1; cur.valor += g;
    acc.set(clave, cur);
  }
  return Array.from(acc.entries())
    .map(([nombre, v]) => ({ id: nombre, nombre, cantidad: v.cantidad, valor: Math.round(v.valor * 100) / 100 }))
    .sort((a, b) => b.valor - a.valor);
}

/* ───────────── Cierres (cajas) + taxonomía de costos + resumen ───────────── */

export async function listCajas(): Promise<CajaCierre[]> {
  const { data, error } = await supabase
    .from('acopio_cajas')
    .select('*')
    .order('fecha_inicio', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as CajaCierre[];
}

export async function crearCaja(input: { numero: string; nombre?: string | null; recepcion?: string | null; fecha_inicio: string }, actor: string): Promise<CajaCierre> {
  const { data, error } = await supabase
    .from('acopio_cajas')
    .insert({
      numero: input.numero.trim() || 'Caja',
      nombre: input.nombre?.trim() || null,
      recepcion: input.recepcion?.trim() || null,
      fecha_inicio: input.fecha_inicio,
      estado: 'abierta',
      created_by: actor,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as CajaCierre;
}

/**
 * Descripción FIJA con la que se registra todo dinero que llega del sistema
 * externo (Mineral Group). Aparece en la columna «Descripción» de los
 * Movimientos del Centro de Acopio y suma en la tarjeta «$Usd entregados».
 */
export const DESC_ENTRADA_EXTERNA = 'CAJA MULTIMONEDAS MGG / CAJA GT PERAMANAL';

/**
 * Acepta una transferencia ENTRANTE del otro sistema acreditándola en los
 * MOVIMIENTOS del Centro de Acopio: registra un movimiento (usd_entregado ↑
 * saldo, clasificado en "Movimientos de Caja", descripción fija de entrada
 * externa), marca la transferencia como recibida y avisa al origen (ACK). El id
 * global de la transferencia evita doble acreditación. No exige caja abierta;
 * si hay una, se asocia, y si no, el movimiento entra igual (caja_id null).
 */
export async function aceptarEntradaEnCajaAcopio(input: {
  row: TransferenciaInter;
  cajaId?: string | null;      // acopio_cajas.id (opcional: caja abierta a la que se asocia)
  cajaNombre?: string | null;
  actor: string;
  actorName?: string | null;
}): Promise<void> {
  const { row } = input;
  const cajaId = input.cajaId ?? null;
  if (row.estado !== 'por_confirmar') throw new Error('Esta transferencia ya fue procesada.');
  if (row.aceptado_acopio) throw new Error('Esta transferencia ya fue aceptada en el Centro de Acopio.');
  const legs = (row.legs ?? []).filter((l) => Number(l.monto) > 0);
  if (!legs.length) throw new Error('La transferencia no tiene montos.');
  const montoUsd = legs.reduce((a, l) => a + num(l.monto), 0);

  // ── Reserva atómica (GT-SIN-06) ────────────────────────────────────────────
  // Los dos `if` de arriba miran el objeto que ESTE navegador tiene en la
  // tarjeta «Dinero por entrar». Si dos personas presionan ACEPTAR sobre la misma
  // transferencia, las dos los pasan y el dinero se acredita DOS VECES —y el
  // trigger sync_deuda_mgg_acopio infla la deuda con MGG igual. El comentario
  // de esta función decía que el id global evitaba la doble acreditación, pero
  // en este camino esa idempotencia no existía. Se marca primero, condicionado
  // al estado real en la base, y solo el que gana acredita.
  const { data: reserva, error: errReserva } = await supabase
    .from('transferencias_inter')
    .update({
      aceptado_acopio: true,
      destino_caja_id: cajaId,
      destino_caja_nombre: input.cajaNombre ?? null,
    })
    .eq('id', row.id)
    .eq('estado', 'por_confirmar')
    .not('aceptado_acopio', 'is', true)
    .select('id');
  if (errReserva) throw errReserva;
  if (!reserva?.length) throw new Error('Esta transferencia ya fue aceptada por otro usuario.');

  // Entra a los movimientos (sube el saldo USD), grupo Movimientos de Caja,
  // con la descripción fija de entrada externa. La deuda a MGG por este USD la
  // registra crearMovimientoCaja, que acumula la cuenta por pagar incrementalmente.
  try {
    await crearMovimientoCaja({
      fecha: new Date().toISOString().slice(0, 10),
      descripcion: DESC_ENTRADA_EXTERNA,
      usd_entregado: montoUsd,
      clasif_grupo: 'movimientos_caja',
      caja_id: cajaId,
    }, input.actor, input.actorName ?? null);
  } catch (e) {
    // No se acreditó: se libera la marca para poder reintentar.
    await supabase.from('transferencias_inter')
      .update({ aceptado_acopio: false, destino_caja_id: null, destino_caja_nombre: null })
      .eq('id', row.id).eq('aceptado_acopio', true);
    throw e;
  }

  // 3) ¿Ambos módulos ya aceptaron? (re-lee banderas frescas para evitar carreras)
  const { data: fresh } = await supabase.from('transferencias_inter')
    .select('aceptado_acopio, aceptado_tesoreria, callback_base, transf_id, estado').eq('id', row.id).single();
  const fr = fresh as { aceptado_acopio?: boolean; aceptado_tesoreria?: boolean; callback_base?: string | null; transf_id: string; estado: string } | null;
  if (fr && fr.estado !== 'recibida' && fr.aceptado_acopio && fr.aceptado_tesoreria) {
    await supabase.from('transferencias_inter').update({ estado: 'recibida', confirmada_at: new Date().toISOString() }).eq('id', row.id);
    if (fr.callback_base) {
      await supabase.functions.invoke('transfer-enviar', {
        body: { tipo: 'ack', transf_id: fr.transf_id, callback_base: fr.callback_base },
      }).catch(() => { /* el ACK no bloquea */ });
    }
  }
}

/* ───────────── Gastos de Tesorería POR ACEPTAR (cola) ─────────────
   Los gastos marcados «Es de Peramanal» en Tesorería ya no entran directo a los
   movimientos: caen en esta cola. Acopio ve el detalle y Acepta (entra a los
   movimientos, grupo Gastos/Nómina) o Rechaza (se descarta). Si Tesorería borra
   el gasto, desaparece de la cola (o del movimiento si ya se aceptó). */

export interface GastoPorAceptar {
  id: string;
  ref_tesoreria_mov_id: string;
  descripcion: string | null;
  /** Monto en $ (ya convertido si el gasto venía en Bs). */
  monto: number;
  es_nomina: boolean;
  gasto_categoria: string | null;
  gasto_subcategoria: string | null;
  /** Moneda y monto originales del gasto (informativo). */
  moneda: string | null;
  monto_original: number | null;
  actor: string | null;
  actor_name: string | null;
  estado: string;
  created_at: string;
}

/** Gastos pendientes de aceptar en el Centro de Acopio (los que aún no se procesaron). */
export async function listGastosPorAceptar(): Promise<GastoPorAceptar[]> {
  const { data, error } = await supabase.from('acopio_gastos_por_aceptar')
    .select('*').eq('estado', 'por_aceptar').order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as GastoPorAceptar[];
}

/** Acepta un gasto de la cola: entra a los movimientos de Acopio (Gastos o Nómina). */
export async function aceptarGastoAcopio(id: string): Promise<void> {
  const { error } = await supabase.rpc('aceptar_gasto_acopio', { p_id: id });
  if (error) throw error;
}

/** Rechaza un gasto de la cola: se descarta (no entra a los movimientos de Acopio). */
export async function rechazarGastoAcopio(id: string): Promise<void> {
  const { error } = await supabase.rpc('rechazar_gasto_acopio', { p_id: id });
  if (error) throw error;
}

/** Cierra una caja: fija fecha de cierre, saldo final y estado. */
export async function cerrarCaja(id: string, saldoFinal: number, actor: string, fechaFin?: string): Promise<void> {
  const { error } = await supabase
    .from('acopio_cajas')
    .update({
      estado: 'cerrada',
      fecha_fin: fechaFin || new Date().toISOString().slice(0, 10),
      saldo_final: saldoFinal,
      cerrada_por: actor,
      cerrada_en: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) throw error;
}

/** Próximo número correlativo de caja a partir de los existentes ("Caja N"). */
function siguienteNumeroCaja(cajas: CajaCierre[]): string {
  let max = 0;
  for (const c of cajas) {
    const m = /(\d+)/.exec(c.numero ?? '');
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `Caja ${max + 1}`;
}

/** Número sugerido para la próxima caja (incremental desde el mayor existente).
 *  Sirve para prellenar el input del cierre: la primera vez el usuario lo puede
 *  cambiar y a partir de ahí sigue incremental. */
export async function proximoNumeroCaja(): Promise<string> {
  return siguienteNumeroCaja(await listCajas());
}

/** Contratos frescos para recalcular el cierre. Se lee la tabla directo, y no con
 *  `listContratos` de Producción, para no cerrar un ciclo de imports: ese módulo ya
 *  importa `tasaActualAcopio` de aquí. */
async function listContratosParaCierre(): Promise<ContratoAcopio[]> {
  const { data, error } = await supabase
    .from('acopio_contratos')
    .select('*')
    .is('eliminado_en', null)
    .order('seq', { ascending: false });
  if (error) throw error;
  return (data ?? []) as ContratoAcopio[];
}

/**
 * CIERRE de caja del Centro de Acopio. Congela la caja abierta (sus movimientos y
 * los saldos de las tarjetas quedan en histórico, `resumen_json`) y abre una caja
 * nueva que arranca SOLO con el saldo acumulado:
 *   · Saldo USD → entra a la caja nueva como un movimiento de «USD entregados»
 *     (fila «Saldo anterior»), SIN generar deuda a MGG (es arrastre interno).
 *   · Saldo Kg  → se guarda como saldo de apertura (`saldo_inicial_kg`).
 * Tasa, gastos, nóminas y facturado se REINICIAN: la caja nueva no arrastra esas
 * bases; se recalculan con sus propios movimientos.
 */
export async function cerrarYAbrirCaja(input: {
  cajaActual: CajaCierre | null;
  snapshot: import('@/shared/lib/types').CierreSnapshot;
  actor: string;
  actorName?: string | null;
  /** Número para la caja NUEVA que se abre. Si no viene, se autoincrementa. El usuario
   *  lo indica al cerrar (la primera vez) y luego se prellena incremental. */
  numeroNueva?: string | null;
}): Promise<CajaCierre> {
  const { snapshot, actor, actorName } = input;
  const hoy = hoyVE();
  const cajas = await listCajas();

  // 1) Determinar la caja a cerrar. Solo se cierra una caja ABIERTA: si la pantalla
  //    venía apuntando a una ya cerrada (le pasó por encima el cierre de otro usuario),
  //    se ignora y se toma la abierta de verdad. Si no hay ninguna, se crea una para
  //    cerrarla (así los movimientos previos quedan correctamente archivados en ella).
  const abiertaReal = cajas.find((c) => c.estado === 'abierta') ?? null;
  let cerrando =
    (input.cajaActual ? cajas.find((c) => c.id === input.cajaActual!.id && c.estado === 'abierta') : null)
    ?? abiertaReal;
  if (!cerrando) {
    cerrando = await crearCaja({ numero: siguienteNumeroCaja(cajas), fecha_inicio: snapshot.fechaInicio ?? hoy }, actor);
  }
  const laCaja = cerrando;

  // 2) RESERVA. Marcar la caja como cerrada es lo PRIMERO que se hace, y solo prospera
  //    si seguía abierta. Así, si dos personas cierran a la vez, una gana y la otra se
  //    entera; antes las dos seguían de largo y quedaban dos cajas nuevas arrastrando
  //    cada una el mismo saldo. El saldo y la foto se escriben después, ya recalculados.
  const cerradaEn = new Date().toISOString();
  const { data: reserva, error: eRes } = await supabase
    .from('acopio_cajas')
    .update({ estado: 'cerrada', fecha_fin: hoy, cerrada_por: actor, cerrada_en: cerradaEn, updated_at: cerradaEn })
    .eq('id', laCaja.id)
    .eq('estado', 'abierta')
    .select('id');
  if (eRes) throw eRes;
  if (!reserva?.length) {
    throw new Error('La caja ' + laCaja.numero + ' ya fue cerrada por otra persona. Actualiza la pantalla antes de volver a intentar.');
  }

  // A partir de aquí la caja YA está cerrada. Si algo falla hay que devolverla a abierta
  // y soltar los movimientos capturados, o el centro de acopio queda sin caja donde
  // registrar.
  let capturados: string[] = [];
  const revertir = async () => {
    try {
      if (capturados.length) {
        await supabase.from('acopio_caja_movimientos').update({ caja_id: null }).in('id', capturados);
      }
      await supabase.from('acopio_cajas')
        .update({ estado: 'abierta', fecha_fin: null, cerrada_por: null, cerrada_en: null, updated_at: new Date().toISOString() })
        .eq('id', laCaja.id);
    } catch { /* el revert es best-effort: el error que importa es el de abajo */ }
  };

  try {
    // 3) Congelar: los movimientos sin asignar pasan a pertenecer a la caja que se cierra,
    //    CON CORTE en `cerradaEn`. Lo que alguien registre mientras corre el cierre queda
    //    sin asignar y cae en la caja nueva. Antes se barría la tabla entera sin corte y
    //    esos movimientos entraban a una caja ya cerrada: dinero archivado fuera del
    //    reporte, sin aparecer en ningún lado.
    const { data: barridos, error: eBar } = await supabase
      .from('acopio_caja_movimientos')
      .update({ caja_id: laCaja.id })
      .is('caja_id', null)
      .lte('created_at', cerradaEn)
      .select('id');
    if (eBar) throw eBar;
    capturados = (barridos ?? []).map((r) => (r as { id: string }).id);

    // 4) RECALCULAR la foto desde la base, no desde la pantalla. `snapshot` lo armó el
    //    navegador con lo que tenía cargado; si entró un movimiento después (otro usuario,
    //    o el barrido del paso 3), ese saldo quedó viejo. Y el saldo es justamente lo que
    //    se arrastra a la caja nueva: creerle a una lectura vieja inventa o borra dinero.
    //    Se usa la MISMA función que alimenta la tabla, así el histórico coincide con lo
    //    que la gente venía viendo en pantalla.
    const [contratosFrescos, movsFrescos] = await Promise.all([listContratosParaCierre(), listCajaMovimientos()]);
    const recalc = construirMovimientosAcopio({
      contratos: contratosFrescos,
      cajaMovs: movsFrescos,
      caja: { ...laCaja, estado: 'cerrada', fecha_fin: hoy },
      esHistorico: true,
    });
    const saldoUsd = Math.round(recalc.resumen.saldoUsd * 100) / 100;
    const saldoKg = recalc.resumen.saldoKg;

    const fotoReal: import('@/shared/lib/types').CierreSnapshot = {
      ...snapshot,
      numero: laCaja.numero,
      nombre: laCaja.nombre ?? snapshot.nombre ?? null,
      fechaInicio: laCaja.fecha_inicio ?? snapshot.fechaInicio ?? null,
      fechaCierre: hoy,
      resumen: {
        saldoUsd,
        saldoKg,
        tasa: recalc.resumen.tasa,
        usdEntregado: recalc.resumen.usdEntregado,
        gastos: recalc.resumen.gastos,
        nominas: recalc.resumen.nominas,
        facturado: recalc.resumen.facturado,
        totalKg: recalc.filas.reduce((a, f) => a + f.kgCerrados, 0),
        traslado: recalc.resumen.traslado, inversion: recalc.resumen.inversion, kgRecibidos: recalc.resumen.kgRecibidos,
      },
      filas: recalc.filas.map((f) => ({
        fecha: f.fecha, descripcion: f.descripcion, usdEntregado: f.usdEntregado,
        kgCerrados: f.kgCerrados, usdFacturados: f.usdFacturados, gastosGt: f.gastosGt,
        nominasGt: f.nominasGt, trasladoCaja: f.trasladoCaja, inversion: f.inversion,
        saldoUsd: f.saldoUsd, saldoKgCasiterita: f.saldoKgCasiterita,
      })),
    };

    // 5) Guardar la foto y el saldo final ya recalculados en la caja cerrada.
    const { error: e1 } = await supabase.from('acopio_cajas')
      .update({ saldo_final: saldoUsd, resumen_json: fotoReal, updated_at: new Date().toISOString() })
      .eq('id', laCaja.id);
    if (e1) throw e1;

    // 6) Abrir la caja nueva. El saldo USD se arrastra (entra como «USD entregados»);
    //    el saldo de KG de casiterita NO se arrastra: se REINICIA en 0 porque todo el
    //    acumulado se despacha a Recepción (paso 8). La caja nueva arranca su Kg desde 0.
    const cajasTrasCerrar = [...cajas.filter((c) => c.id !== laCaja.id), { ...laCaja }];
    const numeroNueva = input.numeroNueva?.trim() || siguienteNumeroCaja(cajasTrasCerrar);
    const nueva = await crearCaja({ numero: numeroNueva, fecha_inicio: hoy }, actor);
    const { error: e2 } = await supabase.from('acopio_cajas').update({
      saldo_inicial_usd: saldoUsd,
      saldo_inicial_kg: 0,
    }).eq('id', nueva.id);
    if (e2) throw e2;

    // 7) El saldo USD entra a la caja nueva como movimiento de «USD entregados»
    //    (fila «Saldo anterior»), sin deuda a MGG. El saldo Kg ya viaja en saldo_inicial_kg.
    if (saldoUsd !== 0) {
      await crearMovimientoCaja({
        fecha: hoy,
        descripcion: 'Saldo anterior · ' + laCaja.numero + ' (cierre ' + hoy + ')',
        usd_entregado: saldoUsd,
        clasif_grupo: 'movimientos_caja',
        caja_id: nueva.id,
      }, actor, actorName ?? null, { skipDeudaMgg: true });
    }

    // 8) RECEPCIÓN: el saldo de KG de casiterita acumulado genera una RECEPCIÓN para el
    //    laboratorio (módulo Recepciones). OJO: NO entra al inventario al cerrar la caja
    //    (el ingreso a inventario es un paso posterior, aún por definir). Best-effort:
    //    si falla, el cierre no se bloquea (la recepción se puede crear a mano).
    try {
      await crearRecepcionDesdeCierre({
        cajaId: laCaja.id,
        cajaNumero: laCaja.numero,
        pesoKg: saldoKg,
        tasa: recalc.resumen.tasa,
        actor,
        actorName: actorName ?? null,
      });
    } catch { /* no bloquea el cierre */ }

    return { ...nueva, saldo_inicial_usd: saldoUsd, saldo_inicial_kg: 0 };
  } catch (e) {
    await revertir();
    throw e;
  }
}

/** Mínimo que pide un motivo para editar una caja cerrada. */
export const MOTIVO_EDICION_MIN = 8;

/**
 * 01/12/2026 · Agrega un movimiento nuevo dentro de una caja YA CERRADA, con motivo.
 * Pasa por la RPC `acopio_caja_cerrada_agregar` (habilita `gt.caja_cerrada_ok` dentro
 * de la transacción, respetando RLS). Luego la app invoca `recalcularCajaCerrada`.
 */
export async function agregarMovimientoCajaCerrada(
  cajaId: string,
  input: CajaMovimientoInput,
  motivo: string,
  actor: string,
  actorName?: string | null,
): Promise<CajaMovimiento> {
  const m = motivo.trim();
  if (m.length < MOTIVO_EDICION_MIN) {
    throw new Error('Escribe el motivo de la edición (al menos ' + MOTIVO_EDICION_MIN + ' letras).');
  }
  if (!input.fecha) throw new Error('Indica la fecha del movimiento.');
  const { data, error } = await supabase.rpc('acopio_caja_cerrada_agregar', {
    p_caja_id: cajaId,
    p_mov: {
      fecha: input.fecha,
      descripcion: input.descripcion?.trim() || null,
      usd_entregado: num(input.usd_entregado),
      kg_cerrados: num(input.kg_cerrados),
      facturados: num(input.facturados),
      gastos: num(input.gastos),
      nominas: num(input.nominas),
      traslado: num(input.traslado),
      inversion: num(input.inversion),
      kg_recibidos: num(input.kg_recibidos),
      clasif_grupo: input.clasif_grupo ?? null,
      clasif_valor: input.clasif_valor?.trim() || null,
      costo_clasificacion: input.costo_clasificacion?.trim() || null,
      costo_subclasificacion: input.costo_subclasificacion?.trim() || null,
      equipo: input.equipo?.trim() || null,
      created_by: actor,
      actor_name: actorName ?? null,
    },
    p_motivo: m,
  });
  if (error) throw error;
  return data as CajaMovimiento;
}

/**
 * 11/11/2026 · Editar una caja YA CERRADA (Centro de Costo PERAMANAL) con motivo.
 * Después de editar o borrar un movimiento de la caja cerrada, se rehace su foto (misma
 * cuenta que al cerrar), se anota la edición con el motivo y el saldo antes → después, y
 * si el saldo cambió se corrige el «Saldo anterior» de la caja siguiente (y la foto de
 * esa caja si también está cerrada), para que el saldo arrastrado siga siendo el real.
 */
export async function recalcularCajaCerrada(input: {
  cajaId: string; motivo: string; cambio: string; actor: string; actorName?: string | null;
}): Promise<{ saldoAntes: number | null; saldoDespues: number; arrastradas: string[] }> {
  const motivo = input.motivo.trim();
  if (motivo.length < MOTIVO_EDICION_MIN) throw new Error('Escribe el motivo de la edición (al menos ' + MOTIVO_EDICION_MIN + ' letras).');
  const arrastradas: string[] = [];
  let cajaId: string | null = input.cajaId;
  let cambio = input.cambio;
  let primero: { saldoAntes: number | null; saldoDespues: number } | null = null;
  // Se recorre la cadena hacia adelante mientras haya cajas cerradas cuyo saldo cambió.
  for (let vuelta = 0; cajaId && vuelta < 24; vuelta++) {
    const { data: c, error: eC } = await supabase.from('acopio_cajas').select('*').eq('id', cajaId).maybeSingle();
    if (eC) throw eC;
    const caja = c as CajaCierre | null;
    if (!caja) throw new Error('No se encontró la caja.');
    if (caja.estado !== 'cerrada') break;
    const [contratos, movs] = await Promise.all([listContratosParaCierre(), listCajaMovimientos()]);
    const recalc = construirMovimientosAcopio({ contratos, cajaMovs: movs, caja, esHistorico: true });
    const saldoUsd = Math.round(recalc.resumen.saldoUsd * 100) / 100;
    const base = caja.resumen_json;
    const foto: import('@/shared/lib/types').CierreSnapshot = {
      ...(base ?? { numero: caja.numero, fechaInicio: caja.fecha_inicio ?? null, fechaCierre: caja.fecha_fin ?? hoyVE(), filas: [] }),
      numero: caja.numero,
      resumen: {
        saldoUsd,
        saldoKg: recalc.resumen.saldoKg,
        tasa: recalc.resumen.tasa,
        usdEntregado: recalc.resumen.usdEntregado,
        gastos: recalc.resumen.gastos,
        nominas: recalc.resumen.nominas,
        facturado: recalc.resumen.facturado,
        totalKg: recalc.filas.reduce((a, f) => a + f.kgCerrados, 0),
        traslado: recalc.resumen.traslado, inversion: recalc.resumen.inversion, kgRecibidos: recalc.resumen.kgRecibidos,
      },
      filas: recalc.filas.map((f) => ({
        fecha: f.fecha, descripcion: f.descripcion, usdEntregado: f.usdEntregado,
        kgCerrados: f.kgCerrados, usdFacturados: f.usdFacturados, gastosGt: f.gastosGt,
        nominasGt: f.nominasGt, trasladoCaja: f.trasladoCaja, inversion: f.inversion,
        saldoUsd: f.saldoUsd, saldoKgCasiterita: f.saldoKgCasiterita,
      })),
    };
    const saldoAntes = caja.saldo_final == null ? null : Number(caja.saldo_final);
    const edicion: EdicionCajaCerrada = {
      at: new Date().toISOString(), actor: input.actor, actor_name: input.actorName ?? null,
      motivo, cambio, saldo_antes: saldoAntes, saldo_despues: saldoUsd,
    };
    const { error: eU } = await supabase.from('acopio_cajas').update({
      saldo_final: saldoUsd, resumen_json: foto,
      ediciones: [...(Array.isArray(caja.ediciones) ? caja.ediciones : []), edicion],
      updated_at: new Date().toISOString(),
    }).eq('id', caja.id);
    if (eU) throw eU;
    if (!primero) primero = { saldoAntes, saldoDespues: saldoUsd };
    else arrastradas.push(caja.numero);

    // ¿Cambió el saldo? Se corrige la fila «Saldo anterior · <numero>» de la caja siguiente.
    if (saldoAntes != null && Math.abs(saldoAntes - saldoUsd) < 0.005) break;
    const { data: sig, error: eS } = await supabase.from('acopio_caja_movimientos')
      .select('id, caja_id, usd_entregado')
      .like('descripcion', 'Saldo anterior · ' + caja.numero + ' (%')
      .limit(1);
    if (eS) throw eS;
    const filaSig = (sig ?? [])[0] as { id: string; caja_id: string | null; usd_entregado: number | null } | undefined;
    if (!filaSig) break;
    const { error: eM } = await supabase.from('acopio_caja_movimientos')
      .update({ usd_entregado: saldoUsd, updated_at: new Date().toISOString() }).eq('id', filaSig.id);
    if (eM) throw eM;
    if (!filaSig.caja_id) break;
    const { error: eI } = await supabase.from('acopio_cajas')
      .update({ saldo_inicial_usd: saldoUsd, updated_at: new Date().toISOString() }).eq('id', filaSig.caja_id);
    if (eI) throw eI;
    cajaId = filaSig.caja_id;
    cambio = 'Arrastre: cambió el saldo de ' + caja.numero + ' (' + (saldoAntes ?? 0).toFixed(2) + ' → ' + saldoUsd.toFixed(2) + ')';
  }
  return { saldoAntes: primero?.saldoAntes ?? null, saldoDespues: primero?.saldoDespues ?? 0, arrastradas };
}

export async function reabrirCaja(id: string): Promise<void> {
  const { error } = await supabase
    .from('acopio_cajas')
    .update({ estado: 'abierta', fecha_fin: null, cerrada_por: null, cerrada_en: null, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function listCostoClases(): Promise<CostoClase[]> {
  const { data, error } = await supabase
    .from('acopio_costo_clases')
    .select('*')
    .eq('activo', true)
    .order('clasificacion', { ascending: true })
    .order('orden', { ascending: true });
  if (error) throw error;
  return (data ?? []) as CostoClase[];
}

export async function addCostoClase(clasificacion: string, subclasificacion: string): Promise<CostoClase> {
  const cl = clasificacion.trim(), sub = subclasificacion.trim();
  if (!cl || !sub) throw new Error('Indica clasificación y sub-clasificación.');
  const { data, error } = await supabase
    .from('acopio_costo_clases')
    .insert({ clasificacion: cl, subclasificacion: sub, orden: 999 })
    .select('*')
    .single();
  if (error) {
    if ((error as { code?: string }).code === '23505') throw new Error('Esa sub-clasificación ya existe (los acentos no cuentan).');
    throw error;
  }
  return data as CostoClase;
}

/** Reporte de cierre calculado (réplica del RESUMEN del Excel). */
export interface CierreResumen extends CajaResumen {
  dias: number;
  totalGastado: number;
  /** Distribución del gasto por categoría (los 5 grupos), en % del total gastado. */
  porGrupo: { grupo: GrupoClasificacion; label: string; color: string; monto: number; pct: number }[];
  /** Distribución del gasto por clasificación de costo (2 niveles). */
  porCosto: { clasificacion: string; subclasificacion: string; monto: number; pct: number }[];
}

export function resumirCierre(caja: CajaCierre | null, movs: CajaMovimiento[]): CierreResumen {
  const base = resumirCaja(movs);
  const totalGastado = base.facturados + base.gastos + base.nominas + base.traslado;
  // Salidas por grupo de clasificación (suma de gastos+nominas+traslado+facturados de cada fila).
  const salida = (m: CajaMovimiento) => num(m.gastos) + num(m.nominas) + num(m.traslado) + num(m.facturados);
  const grupAcc = new Map<string, number>();
  const costoAcc = new Map<string, number>();
  for (const m of movs) {
    const s = salida(m);
    if (s > 0 && m.clasif_grupo) grupAcc.set(m.clasif_grupo, (grupAcc.get(m.clasif_grupo) ?? 0) + s);
    if (s > 0 && m.costo_clasificacion) {
      const k = `${m.costo_clasificacion}||${m.costo_subclasificacion ?? ''}`;
      costoAcc.set(k, (costoAcc.get(k) ?? 0) + s);
    }
  }
  const porGrupo = GRUPOS.map((g) => ({
    grupo: g.key, label: g.label, color: g.color,
    monto: grupAcc.get(g.key) ?? 0,
    pct: totalGastado > 0 ? ((grupAcc.get(g.key) ?? 0) / totalGastado) * 100 : 0,
  })).filter((x) => x.monto > 0).sort((a, b) => b.monto - a.monto);
  const porCosto = [...costoAcc.entries()].map(([k, monto]) => {
    const [clasificacion, subclasificacion] = k.split('||');
    return { clasificacion, subclasificacion, monto, pct: totalGastado > 0 ? (monto / totalGastado) * 100 : 0 };
  }).sort((a, b) => b.monto - a.monto);
  // Días transcurridos del cierre.
  let dias = 0;
  if (caja?.fecha_inicio) {
    const fin = caja.fecha_fin || new Date().toISOString().slice(0, 10);
    dias = Math.max(0, Math.round((Date.parse(fin) - Date.parse(caja.fecha_inicio)) / 86400000));
  }
  return { ...base, dias, totalGastado, porGrupo, porCosto };
}

export async function eliminarMovimientoCaja(id: string): Promise<void> {
  const { error } = await supabase.from('acopio_caja_movimientos').delete().eq('id', id);
  if (error) throw error;
}
