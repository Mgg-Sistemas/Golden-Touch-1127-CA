/* ============================================================
   Control de Maquinaria · Repositorio del Reporte Dinámico de Bitácora
   Carga en paralelo equipos, bitácora, órdenes de servicio, compras
   (ordenes + servicios_directos), entregas de almacén, movimientos de
   Tesorería, proveedores y lecturas vigentes.
   ============================================================ */

import { supabase } from '@/shared/lib/supabase';
import { resolverQuien } from '@/shared/lib/directorioUsuarios';
import { listEquipos, type MaquinariaEquipo } from './maquinariaEquipos.repository';
import type { MantenimientoMaquinaria } from './maquinariaMant.repository';
import { lecturasVigentesPorEquipo, listOrdenesServicio, type LecturaVigente, type OrdenServicio } from './flota.repository';
import type {
  ContextoEnsamblajeBitacora,
  EntregaAlmacenCruda,
  FacturaAdjunto,
  MovimientoCajaCrudo,
  OrdenCrudaBitacora,
  ServicioDirectoCrudo,
} from './reporteDinamicoBitacora';

const COLS_ORDEN = [
  'id', 'codigo', 'oc_codigo', 'tipo', 'estado',
  'solicitante', 'solicitante_email', 'oc_creada_por', 'oc_emitida_por', 'aprobada_por',
  'proveedor_id', 'total', 'total_moneda', 'created_at', 'pagada_en',
  'caja_id', 'caja_mov_id', 'factura_path', 'factura_nombre',
  'factura_recepcion_path', 'factura_recepcion_nombre', 'comprobantes_pago',
  'metodo_pago', 'items', 'motivo', 'finalidad', 'numero_administracion',
].join(', ');

const COLS_SD = [
  'id', 'codigo', 'descripcion', 'estado', 'gasto', 'moneda',
  'proveedor_id', 'proveedor_nombre', 'equipo_id', 'equipo_nombre',
  'solicitante', 'actor', 'actor_name', 'created_at', 'finalizada_at', 'pagada_at',
  'caja_id', 'caja_mov_id', 'adjunto_path', 'adjunto_nombre',
  'pago_legs', 'pago_externo', 'pago_externo_nombre', 'items',
].join(', ');

/** Carga todo el contexto cruzado (Maquinaria + Compras + Tesorería) para 1 equipo o todos. */
export async function cargarContextoReporteDinamicoBitacora(
  equipoId?: string | null,
): Promise<ContextoEnsamblajeBitacora> {
  const eqId = (equipoId ?? '').trim() || undefined;

  const [
    equipos,
    resolverNombre,
    mantenimientos,
    ordenesServicio,
    lecturasPorEquipo,
    entregasAlmacen,
    cajasRes,
    serviciosDirectosRes,
  ] = await Promise.all([
    listEquipos(),
    resolverQuien(),
    (async () => {
      let q = supabase.from('maquinaria_mantenimientos').select('*').order('fecha', { ascending: false }).order('created_at', { ascending: false });
      if (eqId) q = q.eq('equipo_id', eqId);
      const { data, error } = await q;
      if (error) return [] as MantenimientoMaquinaria[];
      return (data ?? []) as MantenimientoMaquinaria[];
    })(),
    listOrdenesServicio(eqId).catch(() => [] as OrdenServicio[]),
    lecturasVigentesPorEquipo().catch(() => new Map<string, LecturaVigente>()),
    (async () => {
      let q = supabase
        .from('maquinaria_entregas_almacen')
        .select('id, codigo, equipo_id, ref_codigo, almacen, items, entregado_por, entregado_por_nombre, created_at')
        .order('created_at', { ascending: false });
      if (eqId) q = q.eq('equipo_id', eqId);
      const { data, error } = await q;
      if (error) return [] as EntregaAlmacenCruda[];
      return (data ?? []) as EntregaAlmacenCruda[];
    })(),
    supabase.from('cajas').select('id, nombre').then((r) => (r.data ?? []) as Array<{ id: string; nombre: string }>, () => []),
    (async () => {
      let q = supabase
        .from('servicios_directos')
        .select(COLS_SD)
        .is('eliminado_en', null)
        .neq('estado', 'anulada')
        .order('created_at', { ascending: false });
      if (eqId) q = q.or(`equipo_id.eq.${eqId},items.cs.[{"equipo_id":"${eqId}"}]`);
      const { data, error } = await q;
      if (error) return [] as ServicioDirectoCrudo[];
      return (data ?? []) as unknown as ServicioDirectoCrudo[];
    })(),
  ]);

  // Órdenes de compra/servicio vinculadas a maquinaria: por orden_compra_id de OS o por items con equipo_id
  const ordenIdsDeOs = [...new Set(ordenesServicio.map((o) => o.orden_compra_id).filter(Boolean))] as string[];
  const ordenesMap = new Map<string, OrdenCrudaBitacora>();

  const cargarOrdenesPorFiltro = async () => {
    const promesas: Promise<OrdenCrudaBitacora[]>[] = [];
    if (eqId) {
      promesas.push(
        (async () => {
          const { data, error } = await supabase
            .from('ordenes')
            .select(COLS_ORDEN)
            .is('eliminado_en', null)
            .not('estado', 'in', '(cancelada,rechazada)')
            .contains('items', JSON.stringify([{ equipo_id: eqId }]))
            .order('created_at', { ascending: false });
          if (error) return [];
          return (data ?? []) as unknown as OrdenCrudaBitacora[];
        })(),
      );
    } else {
      // Todos los equipos: traemos todas las órdenes de servicio y las de producto que tengan items con equipo_id
      promesas.push(
        (async () => {
          const { data, error } = await supabase
            .from('ordenes')
            .select(COLS_ORDEN)
            .is('eliminado_en', null)
            .not('estado', 'in', '(cancelada,rechazada)')
            .order('created_at', { ascending: false })
            .limit(1000);
          if (error) return [];
          return ((data ?? []) as unknown as OrdenCrudaBitacora[]).filter((o) => {
            if (ordenIdsDeOs.includes(o.id)) return true;
            const items = Array.isArray(o.items) ? o.items : [];
            return items.some((it) => !!it.equipo_id);
          });
        })(),
      );
    }

    if (ordenIdsDeOs.length) {
      for (let i = 0; i < ordenIdsDeOs.length; i += 100) {
        const lote = ordenIdsDeOs.slice(i, i + 100);
        promesas.push(
          (async () => {
            const { data, error } = await supabase
              .from('ordenes')
              .select(COLS_ORDEN)
              .in('id', lote)
              .is('eliminado_en', null);
            if (error) return [];
            return (data ?? []) as unknown as OrdenCrudaBitacora[];
          })(),
        );
      }
    }

    const resultados = await Promise.all(promesas);
    for (const lista of resultados) {
      for (const o of lista) ordenesMap.set(o.id, o);
    }
  };
  await cargarOrdenesPorFiltro();

  const ordenesCompra = [...ordenesMap.values()];

  // Proveedores y movimientos de Tesorería relacionados
  const provIds = [...new Set([
    ...ordenesCompra.map((o) => o.proveedor_id),
    ...serviciosDirectosRes.map((sd) => sd.proveedor_id),
  ].filter(Boolean))] as string[];

  const ordenIds = ordenesCompra.map((o) => o.id);
  const cajaMovIds = [...new Set([
    ...ordenesCompra.map((o) => o.caja_mov_id),
    ...serviciosDirectosRes.map((sd) => sd.caja_mov_id),
  ].filter(Boolean))] as string[];

  const [proveedoresPorId, movimientosCaja] = await Promise.all([
    (async () => {
      const m = new Map<string, string>();
      for (let i = 0; i < provIds.length; i += 120) {
        const { data } = await supabase.from('proveedores').select('id, nombre').in('id', provIds.slice(i, i + 120));
        for (const p of (data ?? []) as Array<{ id: string; nombre: string }>) m.set(p.id, p.nombre);
      }
      return m;
    })(),
    (async () => {
      const porId = new Map<string, MovimientoCajaCrudo>();
      const colsMov = 'id, caja_id, tipo, monto, moneda, motivo, cuenta, beneficiario, ref_orden_id, nota_entrega, gasto_correlativo, at';
      for (let i = 0; i < ordenIds.length; i += 100) {
        const { data } = await supabase.from('movimientos_caja').select(colsMov).in('ref_orden_id', ordenIds.slice(i, i + 100));
        for (const mc of (data ?? []) as MovimientoCajaCrudo[]) porId.set(mc.id, mc);
      }
      for (let i = 0; i < cajaMovIds.length; i += 100) {
        const { data } = await supabase.from('movimientos_caja').select(colsMov).in('id', cajaMovIds.slice(i, i + 100));
        for (const mc of (data ?? []) as MovimientoCajaCrudo[]) porId.set(mc.id, mc);
      }
      return [...porId.values()];
    })(),
  ]);

  const cajasPorId = new Map(cajasRes.map((c) => [c.id, c.nombre]));
  const equiposLista: MaquinariaEquipo[] = equipos;

  return {
    equipos: equiposLista,
    mantenimientos,
    ordenesServicio,
    ordenesCompra,
    serviciosDirectos: serviciosDirectosRes,
    entregasAlmacen,
    movimientosCaja,
    cajasPorId,
    proveedoresPorId,
    lecturasPorEquipo,
    resolverNombre,
  };
}

/** Genera una URL firmada temporal (10 min) para abrir la factura o comprobante en vista previa. */
export async function obtenerUrlFacturaBitacora(adj: FacturaAdjunto): Promise<string> {
  const { data, error } = await supabase.storage.from(adj.bucket).createSignedUrl(adj.path, 60 * 10);
  if (error || !data?.signedUrl) {
    throw error ?? new Error('No se pudo obtener la vista previa de la factura.');
  }
  return data.signedUrl;
}
