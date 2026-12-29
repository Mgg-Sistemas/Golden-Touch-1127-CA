import { errorIslrObligatorio } from '@/modules/retenciones/baseIslrServicios';
import type { RetiroMotorizado } from './retiroMotorizado';
import { validarPagoTecnologico } from './serviciosTecnologicos';
import { importeRecepcionComprada } from './recepcionExcedentes';
import { supabase } from '@/shared/lib/supabase';
import { quienSync } from '@/shared/lib/directorioUsuarios';
import { cambiarPapeleraCompras } from './papeleraCompras';
import {
  codigosOrdenServicioEnOrdenCompra,
  eliminarOrdenesMaquinariaDeSolicitudServicio,
  ordenServicioMaquinariaHuerfana,
} from '@/modules/maquinaria/sincronizacionComprasServicio';
import { todasLasFilas } from '@/shared/lib/todasLasFilas';
import type { FilaCierre, FilaCotizacionCierre } from './cierreDiario';
import { cantidadEnUso, precioEnUso, rotuloConversion } from '@/modules/inventario/presentaciones';
import { pagarOrden } from '@/modules/tesoreria/tesoreria.repository';
import { MENSAJE_PAGO_REGISTRADO_SIN_DATOS, NOMBRE_PAGO_REGISTRADO_SIN_DATOS } from './pagoOcAvisos';
import { baseNetaDesdeTotal, impuestosDeOrden, ivaCambio, recomponerConIva, recomponerImpuestos, type IvaEditado } from './impuestosOrden';
import { egresarDivisa, revertirEgresoDivisa } from '@/modules/tesoreria/cajaSaldos.repository';
import { registrarMovimiento } from '@/modules/inventario/movimientos.repository';
import { guardarDatosPago, requiereDatos, type DatosPago } from './datosPago.repository';
import { errorRenglonesSinFicha } from './nombreInventario';
import { columnasRetencionesCompras, leerRetencionesCompras, netoAPagarCompras, normalizarRetencionesCompras, type CamposRetencionesCompras, type RetencionesCompras } from './retencionesCompras';
import { IMPUESTOS_PAGO, normalizarImpuestosMoneda, type ImpuestoPago, type MonedaImpuesto } from './impuestosMoneda';
import { getTasaHoy } from '@/modules/tesoreria/tasas.repository';
import { rotuloMarcaModelo, descripcionConMarcaModelo, marcaRecibida, cambioDeMarca } from '@/shared/lib/marcaModelo';
import { createProducto, nextSku } from '@/modules/inventario/inventario.repository';
import { ALMACEN_MINA } from '@/modules/inventario/depositos';
import {
  calcularDespiece, erroresDespiece, resumenDespiece,
  type CorteListo, type DespiecePorItem, type TrazaDespiece,
} from './despieceRes';
import type {
  AbonoCredito,
  AdjuntoOferta,
  CreditoDetalle,
  CuentaCaja,
  DetalleServicioItem,
  EstadoOrden,
  EventoHistorial,
  FichaOferta,
  ItemOrden,
  Orden,
  PagoMetodo,
  Producto,
  Proveedor,
  RetencionMomento,
  Usuario,
} from '@/shared/lib/types';
import type { ModalidadEntrega } from '@/shared/lib/types';
import { normalizarCreditoDetalle, sellarVencimientoAlConfirmar } from './creditoVencimiento';

/** Las versiones anteriores guardaban la ficha de la oferta en `oferta_detalle` / `detalle`.
 *  GT usa `ficha`; se leen todos los alias para no perder créditos ya registrados. */
type OrdenConFicha = Orden & {
  ficha?: FichaOferta | null;
  oferta_detalle?: FichaOferta | null;
  detalle?: FichaOferta | null;
};

function leerFichaCredito(o: Orden): FichaOferta | null {
  const x = o as OrdenConFicha;
  return x.ficha ?? x.oferta_detalle ?? x.detalle ?? null;
}

function sinCredito(ficha: FichaOferta | null): FichaOferta | null {
  if (!ficha?.credito) return ficha;
  const { credito: _omit, ...resto } = ficha;
  void _omit;
  return Object.keys(resto).length ? resto : null;
}

/** En GT la condición de crédito vive en `ofertas_proveedor.ficha`: la tabla `ordenes`
 *  NO tiene columna `ficha` (ni `oferta_detalle`). La pegamos en memoria a cada orden al
 *  listarla para que banners, reportes, PDF y WhatsApp lean siempre el mismo bloque, sin
 *  consultar la oferta en cada pantalla. Es un campo TRANSITORIO: nunca se escribe a `ordenes`. */
export async function adjuntarFichaCredito<T extends Orden | OrdenPorPagar>(filas: T[]): Promise<T[]> {
  const ordenDe = (f: T): Orden => ('orden' in f ? (f as OrdenPorPagar).orden : (f as Orden));
  // Solo interesan los estados del ciclo de compra donde el crédito puede afectar
  // (alertas, confirmación o edición). Evita consultar ofertas de todas las órdenes
  // históricas cada vez que se abre Compras o Tesorería.
  const ESTADOS_CON_CREDITO = new Set(['pendiente', 'oc_creada', 'confirmada_metodo', 'oc_aprobada', 'cuenta_abierta']);
  const ids = [...new Set(filas.map((f) => ordenDe(f))
    .filter((o) => ESTADOS_CON_CREDITO.has(o.estado))
    .map((o) => o.id).filter(Boolean))];
  if (!ids.length) return filas;
  type Vista = { ficha: FichaOferta | null; aceptada: boolean };
  const vistas = new Map<string, Vista>();
  // PostgREST corta en 1.000 filas sin avisar: pedimos de 900 en 900.
  for (let i = 0; i < ids.length; i += 900) {
    const { data, error } = await supabase.from('ofertas_proveedor')
      .select('orden_id, estado, registrada_en, ficha')
      .in('orden_id', ids.slice(i, i + 900))
      .order('registrada_en', { ascending: false });
    if (error) continue; // best-effort: si falla, simplemente no hay alertas de crédito
    for (const of of data ?? []) {
      const id = (of as { orden_id?: string | null }).orden_id;
      if (!id) continue;
      const aceptada = (of as { estado?: string | null }).estado === 'aceptada';
      const actual = vistas.get(id);
      if (!actual || (!actual.aceptada && aceptada)) {
        vistas.set(id, { ficha: ((of as { ficha?: FichaOferta | null }).ficha) ?? null, aceptada });
      }
    }
  }
  for (const f of filas) {
    const o = ordenDe(f);
    const vista = vistas.get(o.id);
    if (vista) (o as OrdenConFicha).ficha = vista.ficha;
  }
  return filas;
}

/** Bucket de Storage para los adjuntos de pago de OC (factura / retención). */
const BUCKET_OC = 'compras-oc';

/* ============================================================
   Golden Touch · Pedidos (Órdenes) · Repository
   Portado del demo `src-full/modules/ordenes/ordenes.controller.*`
   a Supabase. La lógica de negocio (estados, historial, etc.)
   se mantiene en el cliente para preservar la cronología y los
   guards del demo; la persistencia es directa contra `ordenes`.
   ============================================================ */

const TABLE = 'ordenes';

async function reconciliarSolicitudesServicioHuerfanas(filas: Orden[]): Promise<Orden[]> {
  const codigosReferenciados = new Set<string>();
  for (const o of filas) {
    for (const c of codigosOrdenServicioEnOrdenCompra(o)) codigosReferenciados.add(c);
  }
  if (!codigosReferenciados.size) return filas;

  const { data, error } = await supabase
    .from('maquinaria_ordenes_servicio')
    .select('codigo')
    .in('codigo', [...codigosReferenciados]);
  if (error) return filas;

  const osVivas = new Set<string>(
    ((data ?? []) as Array<{ codigo?: string | null }>)
      .map((r) => String(r.codigo ?? '').trim().toUpperCase())
      .filter(Boolean),
  );

  return filas.map((o) => {
    const check = ordenServicioMaquinariaHuerfana(o, osVivas);
    if (!check.cancelar) return o;
    const motivo = `Cancelada automáticamente al eliminarse la orden de servicio ${check.codigosEliminados.join(', ')} en Control de Maquinaria`;
    const nuevoHist = appendHistorial(o, 'cancelada', 'sistema', { motivo });
    void supabase
      .from(TABLE)
      .update({ estado: 'cancelada' as EstadoOrden, historial: nuevoHist })
      .eq('id', o.id)
      .then(() => undefined, () => undefined);
    return {
      ...o,
      estado: 'cancelada' as EstadoOrden,
      historial: nuevoHist,
    };
  });
}

/** Todas las órdenes, por páginas: PostgREST corta en 1.000 filas sin avisar, y pasado
 *  ese número «Ver detalle» (?detalle=ID) no encontraría las viejas (reporte MGG, 14/10/2026). */
export async function listOrdenes(): Promise<Orden[]> {
  await reconciliarAnulacionOc0250().catch(() => false);
  const filas = await todasLasFilas<Orden>((d, h) => supabase
    .from(TABLE)
    .select('*')
    .order('created_at', { ascending: false })
    .order('id')
    .range(d, h));
  const activas = filas.filter((o) => !(o as { eliminado_en?: unknown }).eliminado_en);
  return adjuntarFichaCredito(await reconciliarSolicitudesServicioHuerfanas(activas));
}

export async function getOrdenById(id: string): Promise<Orden | null> {
  const { data, error } = await supabase.from(TABLE).select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  const filas = await adjuntarFichaCredito((data ? [data as Orden] : []) as Orden[]);
  return filas[0] ?? null;
}

/** Finalidad general fija de los pedidos de MERCADO (reposición de víveres).
 *  Sirve además como marcador para reconocer la "última compra de mercado". */
export const FINALIDAD_MERCADO = 'PEDIDO PARA RESTABLECER EL MERCADO';

/** Última Solicitud de Pedido de MERCADO: la SP más reciente con la finalidad de
 *  mercado, para repetir/re-seleccionar su lista al "restablecer el mercado". */
export async function getUltimaCompraMercado(): Promise<Orden | null> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('finalidad', FINALIDAD_MERCADO)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as Orden | null;
}

export async function listProveedoresActivos(): Promise<Proveedor[]> {
  const { data, error } = await supabase
    .from('proveedores')
    .select('*')
    .eq('estado', 'activo')
    .order('razon_social', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Proveedor[];
}

/** Todos los proveedores (activos e inactivos). Para resolver nombres en las
 *  órdenes aunque el proveedor haya quedado inactivo. */
export async function listProveedores(): Promise<Proveedor[]> {
  const { data, error } = await supabase
    .from('proveedores')
    .select('*')
    .order('razon_social', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Proveedor[];
}

export async function listProductosActivos(): Promise<Producto[]> {
  const { data, error } = await supabase
    .from('productos')
    .select('*')
    .eq('estado', 'activo')
    .neq('almacen', ALMACEN_MINA)   // Depósito Mina: independiente, no entra aquí.
    .order('nombre', { ascending: true });
  if (error) throw error;
  // Orden alfabético A→Z real (español) en el cliente, igual que el inventario,
  // para que el buscador de Solicitud de Pedido liste los productos de la A a la Z.
  return ((data ?? []) as Producto[]).sort((a, b) =>
    (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es', { sensitivity: 'base', numeric: true }));
}

/** Lee el rol del usuario actual desde la tabla `usuarios`. */
export async function getCurrentUsuario(): Promise<Usuario | null> {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth?.user?.id;
  if (!uid) return null;
  const { data, error } = await supabase
    .from('usuarios')
    .select('*')
    .eq('id', uid)
    .maybeSingle();
  if (error) return null;
  return (data ?? null) as Usuario | null;
}

/**
 * Genera el siguiente código SP-YYYY-#### (Solicitud de Pedido) con el correlativo
 * ATÓMICO de la base, igual que OC/SS/CS.
 *
 * GT-INT-03 · Antes se calculaba `count(*) + 1` sobre TODAS las órdenes. Dos
 * problemas: dos personas creando a la vez pedían el mismo número (y una recibía
 * un error de clave duplicada sin explicación, perdiendo el formulario), y —peor—
 * al borrar cualquier orden el conteo retrocedía y el siguiente número YA EXISTÍA,
 * dejando el módulo sin poder crear solicitudes hasta que alguien lo diagnosticara.
 *
 * OJO AL DESPLEGAR: el contador `sp-<año>` debe sembrarse con el máximo actual
 * (ver supabase/seguridad-2026-09-02.sql) ANTES de publicar este cambio.
 */
export async function nextCodigo(): Promise<string> {
  const year = new Date().getFullYear();
  const { data, error } = await supabase.rpc('next_correlativo', { p_clave: `sp-${year}` });
  if (error) throw error;
  const seq = String(Number(data) || 1).padStart(4, '0');
  return `SP-${year}-${seq}`;
}

export interface CrearOrdenInput {
  proveedor_id: string | null;
  items: ItemOrden[];
  notas?: string | null;
  motivo?: string | null;
  finalidad?: string | null;
  clasificacion?: string[] | null;
  solicitante_email: string;
  solicitante: string | null;
  unidad_solicitante?: string | null;
  ci_solicitante: string | null;
  /** OP marcada como urgente por el solicitante. */
  urgente?: boolean | null;
  /** Imagen adjunta a la OP (path en bucket `op-imagenes`). */
  imagen_path?: string | null;
  /** Tipo de orden: 'producto' (default) o 'servicio' (Solicitud de Servicio). */
  tipo?: 'producto' | 'servicio';
  /** Detalle del servicio (piezas + descripción). Solo para tipo='servicio'. */
  detalle_servicio?: DetalleServicioItem[] | null;
  /** Dónde entrega el delivery (04/11/2026): Almacén Los Pinos o Matanza. */
  sede_entrega?: 'los_pinos' | 'matanza' | null;
  /** Compra fija de la que sale (12/11/2026). Solo se manda si viene. */
  compra_fija_id?: string | null;
}

/** Actualiza SOLO el detalle del servicio (piezas + descripción) de una orden de servicio.
 *  Disponible en cualquier estado (es puramente descriptivo, no toca montos ni flujo). */
export async function actualizarDetalleServicio(ordenId: string, detalle: DetalleServicioItem[]): Promise<void> {
  const { error } = await supabase.from(TABLE).update({ detalle_servicio: detalle ?? [] }).eq('id', ordenId);
  if (error) throw error;
}

/**
 * Registra / EDITA / QUITA el PAGO ANTICIPADO de una orden de SERVICIO. El anticipo es un
 * adelanto de referencia: NO toca caja. Se resta del total (siembra `abonado_total`) y deja el
 * resto como crédito pendiente; marca la orden como crédito (`condiciones_pago='credito'`) para
 * que, al confirmarse, entre a «cuenta abierta» y aparezca en Tesorería. Editable mientras la
 * orden no esté pagada/recibida/finalizada. `monto<=0` quita el anticipo. Conserva abonos reales.
 */
export async function registrarAnticipoServicio(
  orden: Orden,
  input: { monto: number; moneda: 'USD' | 'Bs' },
  actorEmail: string,
): Promise<Orden> {
  if (orden.tipo !== 'servicio') throw new Error('El anticipo solo aplica a órdenes de servicio.');
  if (['pagada', 'recibida', 'finalizada'].includes(orden.estado)) throw new Error('La orden ya está pagada/cerrada: no se puede cambiar el anticipo.');
  const total = Math.round((Number(orden.total) || 0) * 100) / 100;
  if (total <= 0) throw new Error('La orden aún no tiene monto total (acepta una oferta primero).');
  const monedaOrden: 'USD' | 'Bs' = orden.total_moneda === 'Bs' ? 'Bs' : 'USD';
  const raw = Math.round((Number(input.monto) || 0) * 100) / 100;

  // Convierte el anticipo a la moneda del total de la orden.
  let anticipoOrden = 0;
  if (raw > 0) {
    if (input.moneda === monedaOrden) anticipoOrden = raw;
    else {
      const t = await getTasaHoy();
      const tasa = Number(t.usd) || 0;
      if (!(tasa > 0)) throw new Error('No hay tasa BCV para convertir el anticipo. Cárgala en Tesorería → Tasas.');
      anticipoOrden = input.moneda === 'Bs' ? Math.round((raw / tasa) * 100) / 100 : Math.round((raw * tasa) * 100) / 100;
    }
    anticipoOrden = Math.min(anticipoOrden, total);
  }

  // Conserva abonos REALES (con caja) ya registrados; el anticipo es la fila sin caja.
  const { data: prevAb } = await supabase.from('abonos_credito').select('monto').eq('orden_id', orden.id).not('caja_id', 'is', null);
  const abonosReales = Math.round((prevAb ?? []).reduce((a, r) => a + (Number((r as { monto: number }).monto) || 0), 0) * 100) / 100;
  const nuevoAbonado = Math.round((abonosReales + anticipoOrden) * 100) / 100;

  const patch: Record<string, unknown> = {
    abonado_total: nuevoAbonado,
    anticipo_monto: anticipoOrden > 0 ? raw : 0,
    anticipo_moneda: anticipoOrden > 0 ? input.moneda : null,
    anticipo_en: anticipoOrden > 0 ? new Date().toISOString() : null,
    historial: appendHistorial(orden, anticipoOrden > 0 ? 'anticipo' : 'anticipo_quitado', actorEmail, {
      monto: raw, moneda: input.moneda, aplicado: anticipoOrden, saldo_restante: Math.round((total - nuevoAbonado) * 100) / 100,
    }),
  };
  // Marca crédito para que al confirmarse vaya a «cuenta abierta» (si aún no se fijaron condiciones).
  if (anticipoOrden > 0 && !orden.condiciones_pago) patch.condiciones_pago = 'credito';

  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', orden.id).select('*').single();
  if (error) throw error;

  // Sincroniza la bitácora de abonos: quita el anticipo anterior (fila sin caja) y agrega el nuevo.
  await supabase.from('abonos_credito').delete().eq('orden_id', orden.id).is('caja_id', null);
  if (anticipoOrden > 0) {
    const antTxt = input.moneda === monedaOrden ? '' : ` (${raw} ${input.moneda === 'Bs' ? 'Bs' : '$'})`;
    const { error: abErr } = await supabase.from('abonos_credito').insert({
      orden_id: orden.id, monto: anticipoOrden, moneda: monedaOrden, caja_id: null, caja_mov_id: null,
      saldo_restante: Math.round((total - nuevoAbonado) * 100) / 100,
      actor: actorEmail, nota: `Pago anticipado (no afecta caja)${antTxt}`,
    });
    if (abErr) throw abErr;
  }
  return data as Orden;
}

/**
 * Regla de enrutamiento inicial de Solicitudes de Pedido (19/11/2026; ajuste 20/11/2026):
 *   · Servicios (SS) y SP con CUALQUIER renglón `es_servicio` (p. ej. un cambio de
 *     aceite): nacen en 'pendiente' y siguen el flujo normal de Servicios/Compras.
 *     Nunca pasan por Almacén: un servicio no tiene existencias que revisar.
 *   · Compras Fijas (`compra_fija_id` presente): son las ÚNICAS solicitudes de
 *     pedido de productos que pasan directo a Compras ('aprobada' → cotización).
 *   · Cualquier otra Solicitud de Pedido de productos: pasa SIEMPRE primero por
 *     Almacén ('revision_almacen'), sin importar la categoría o finalidad de sus ítems.
 *
 * El guard de `es_servicio` es el espejo del que ya tenía la base en
 * `supabase/2026-10-29-compras-revision-almacen.sql` (`ordenes_a_revision_almacen`).
 * Al insertar la SP directamente en 'revision_almacen' ese trigger BEFORE no corría,
 * por eso la regla tiene que cumplirse también aquí.
 */
type EntradaEnrutamiento<T extends Pick<ItemOrden, 'es_servicio'>> =
  Pick<CrearOrdenInput, 'tipo' | 'compra_fija_id' | 'solicitante_email'> & {
    /** Opcional para no romper llamadas que solo consultan el tipo (y sus pruebas). */
    items?: ReadonlyArray<T>;
  };

export function enrutarSolicitudInicial<T extends Pick<ItemOrden, 'es_servicio'>>(
  input: EntradaEnrutamiento<T>,
  nowIso = new Date().toISOString(),
): {
  estado: EstadoOrden;
  aprobada_en?: string;
  aprobada_por?: string;
  historial: EventoHistorial[];
} {
  const actor = input.solicitante_email;
  const base: EventoHistorial[] = [{ at: nowIso, evento: 'creada', actor }];
  const llevaServicio = input.items?.some((it) => it.es_servicio === true) ?? false;

  if (input.tipo === 'servicio' || llevaServicio) {
    return { estado: 'pendiente', historial: base };
  }

  const compraFijaId = (input.compra_fija_id ?? '').trim();
  if (compraFijaId) {
    return {
      estado: 'aprobada',
      aprobada_en: nowIso,
      aprobada_por: actor,
      historial: [
        ...base,
        {
          at: nowIso,
          evento: 'aprobada',
          actor,
          motivo: 'Compra fija: pasa directo a Compras para cotizar (sin revisión de Almacén)',
        },
      ],
    };
  }

  return {
    estado: 'revision_almacen',
    historial: [
      ...base,
      {
        at: nowIso,
        evento: 'enviada_revision_almacen',
        actor,
        motivo: 'Enviada a Almacén para revisar existencias antes de Compras',
      },
    ],
  };
}

export async function crearOrden(input: CrearOrdenInput): Promise<Orden> {
  const esServicio = input.tipo === 'servicio';
  const codigo = esServicio ? await nextCodigoServicio() : await nextCodigo();
  const total = input.items.reduce((a, i) => a + i.cantidad * i.precio, 0);
  const ruteo = enrutarSolicitudInicial(input);
  const row = {
    codigo,
    tipo: esServicio ? 'servicio' : 'producto',
    proveedor_id: input.proveedor_id,
    solicitante_email: input.solicitante_email,
    solicitante: input.solicitante,
    unidad_solicitante: input.unidad_solicitante ?? null,
    ci_solicitante: input.ci_solicitante,
    items: input.items,
    total,
    estado: ruteo.estado,
    ...(ruteo.aprobada_en ? { aprobada_en: ruteo.aprobada_en, aprobada_por: ruteo.aprobada_por } : {}),
    notas: input.notas ?? null,
    motivo: input.motivo?.trim() || null,
    finalidad: input.finalidad?.trim() || null,
    clasificacion: input.clasificacion?.length ? input.clasificacion : null,
    urgente: input.urgente ?? false,
    imagen_path: input.imagen_path ?? null,
    detalle_servicio: esServicio ? (input.detalle_servicio ?? []) : null,
    sede_entrega: esServicio ? null : (input.sede_entrega ?? null),
    historial: ruteo.historial,
    ...(input.compra_fija_id ? { compra_fija_id: input.compra_fija_id } : {}),
  };
  const { data, error } = await supabase.from(TABLE).insert(row).select('*').single();
  if (error) throw error;
  return data as Orden;
}

/* ── Imagen adjunta a la OP (bucket privado `op-imagenes`) ── */
const OP_IMG_BUCKET = 'op-imagenes';
const MAX_OP_IMG_BYTES = 10 * 1024 * 1024;

/** Sube un adjunto (imagen o PDF) para la OP y devuelve su path en el bucket. */
export async function subirImagenOrden(file: File): Promise<string> {
  const esImagen = file.type.startsWith('image/');
  const esPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!esImagen && !esPdf) throw new Error('El archivo debe ser una imagen o un PDF');
  if (file.size > MAX_OP_IMG_BYTES) throw new Error('El archivo no puede superar 10 MB');
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-80);
  const path = `${Date.now()}-${safeName}`;
  const { error } = await supabase.storage
    .from(OP_IMG_BUCKET)
    .upload(path, file, { contentType: file.type || (esPdf ? 'application/pdf' : 'application/octet-stream'), upsert: false });
  if (error) throw error;
  return path;
}

/** Genera un signed URL (5 min) para ver el adjunto (imagen/PDF) de una OP. */
export async function getImagenOrdenSignedUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(OP_IMG_BUCKET).createSignedUrl(path, 300);
  if (error || !data) throw error ?? new Error('No se pudo generar enlace');
  return data.signedUrl;
}

/** Elimina un adjunto de la OP del bucket (best-effort, al reemplazar o quitar). */
export async function eliminarImagenOrden(path: string): Promise<void> {
  if (!path) return;
  await supabase.storage.from(OP_IMG_BUCKET).remove([path]).catch(() => { /* best-effort */ });
}

/**
 * Marca/desmarca qué ítems se compran en una OP (etapa sin oferta/precio).
 * Permite que en una OP con 4 productos se aprueben solo algunos: los marcados
 * (`comprar !== false`) son los que luego se cotizan/compran.
 */
export async function actualizarComprarItems(
  o: Orden,
  comprarPorSku: Record<string, boolean>,
  actorEmail: string,
): Promise<Orden> {
  if (Number(o.total) > 0) throw new Error('La OP ya tiene oferta con precio: no se pueden cambiar los ítems a comprar.');
  const items = o.items.map((it) =>
    Object.prototype.hasOwnProperty.call(comprarPorSku, it.sku)
      ? { ...it, comprar: comprarPorSku[it.sku] }
      : it,
  );
  const { data, error } = await supabase
    .from(TABLE)
    .update({ items, historial: appendHistorial(o, 'items_actualizados', actorEmail) })
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw error;
  return data as Orden;
}

/** Estados en los que la orden todavía se puede editar: TODO el trámite antes de
 *  que el Gerente General apruebe la OC (firma). A partir de `oc_aprobada` se congela. */
const ESTADOS_EDITABLES_ORDEN: EstadoOrden[] = ['revision_almacen', 'pendiente', 'aprobada', 'oc_creada', 'confirmada_metodo', 'cuenta_abierta'];

/**
 * Modifica una orden mientras NO la haya aprobado el Gerente General. Permite cambiar
 * los ítems (cantidades, agregar/quitar, comprar), el motivo y la finalidad en cualquier
 * etapa previa a la firma del GG. Una vez aprobada la OC, queda congelada.
 */
export async function actualizarOrdenEditable(
  o: Orden,
  patch: {
    items?: ItemOrden[]; motivo?: string | null; finalidad?: string | null;
    unidad_solicitante?: string | null; clasificacion?: string[] | null; urgente?: boolean;
    solicitante?: string | null; ci_solicitante?: string | null; notas?: string | null;
    imagen_path?: string | null; total?: number;
    /** Descuento obtenido (monto, $) que se resta del total de la OC. Opcional. */
    descuento_obtenido?: number;
    /** Detalle del servicio (piezas + descripción). Solo aplica a órdenes de servicio. */
    detalle_servicio?: DetalleServicioItem[];
    /** IVA escrito a mano al editar (servicios, 01/10/2026). Manda sobre el de la oferta:
     *  se puede prender, apagar o corregir. Solo se aplica junto con `total`. */
    iva?: IvaEditado;
    /** Condición de pago (contado, contra entrega, anticipado, crédito). Solo mientras la OC
     *  espera la aprobación del Gerente General: al aprobarla, el estado sale de aquí. */
    condiciones_pago?: string | null;
    /** Ficha de la oferta, incluido el bloque `credito` (plazos y vencimiento). */
    ficha?: FichaOferta | null;
  },
  actorEmail: string,
): Promise<Orden> {
  if (!ESTADOS_EDITABLES_ORDEN.includes(o.estado)) {
    throw new Error('Solo se puede modificar la orden hasta indicar el método de pago; una vez enviada a pagar queda congelada.');
  }
  if (patch.items && !patch.items.length) throw new Error('La OC debe tener al menos un ítem.');
  if (patch.items && !patch.items.some((i) => i.comprar !== false)) {
    throw new Error('Marca al menos un ítem a comprar.');
  }
  const descCambia = patch.descuento_obtenido !== undefined;
  const descNuevo = descCambia ? Math.max(0, Math.round((Number(patch.descuento_obtenido) || 0) * 100) / 100) : null;
  // ¿Hubo un cambio MATERIAL (ítems/cantidad/precio/qué se compra, o el descuento)? Un
  // cambio de solo texto (nota, motivo, finalidad, solicitante…) NO cuenta. Se compara por
  // una firma canónica de los ítems para ignorar diferencias cosméticas (trim, orden de keys).
  const sigItems = (arr?: ItemOrden[] | null) => JSON.stringify(
    (arr ?? []).map((i) => [i.productoId ?? i.sku ?? i.nombre, Number(i.cantidad) || 0, Number(i.precio) || 0, i.comprar !== false, !!i.exento]),
  );
  const itemsCambian = patch.items !== undefined && sigItems(patch.items) !== sigItems(o.items);
  const descCambiaMaterial = descCambia && Math.round((descNuevo ?? 0) * 100) !== Math.round((Number(o.descuento_obtenido) || 0) * 100);
  // IVA editado a mano (servicios): se compone ya, porque cambiar el IVA cambia el total a
  // pagar y eso también es un cambio MATERIAL (una OC firmada vuelve al Gerente General).
  const impPrevOrden = impuestosDeOrden(o);
  const conIvaEditado = patch.iva !== undefined && patch.total !== undefined
    ? recomponerConIva(
      baseNetaDesdeTotal(o.total, impPrevOrden),
      Math.round((Number(patch.total) || 0) * 100) / 100,
      impPrevOrden, patch.iva,
    )
    : null;
  const ivaCambia = !!conIvaEditado && ivaCambio(impPrevOrden, conIvaEditado);
  const condNueva = patch.condiciones_pago !== undefined ? (patch.condiciones_pago?.trim() || null) : undefined;
  const condCambia = condNueva !== undefined && condNueva !== (o.condiciones_pago ?? null);
  if (condCambia && o.estado !== 'oc_creada' && o.estado !== 'cuenta_abierta') {
    throw new Error('La condición de pago solo se cambia mientras la OC espera la aprobación del Gerente General o está en crédito.');
  }
  const cambioMaterial = itemsCambian || descCambiaMaterial || ivaCambia;
  // Solo un cambio MATERIAL sobre una OC ya FIRMADA (confirmada_metodo) la devuelve a
  // aprobación del Gerente General (vuelve a `oc_creada`) y limpia la firma previa. Guardar
  // solo texto o sin cambios NO reabre ni borra la firma (antes cualquier guardado la borraba).
  const vuelveAGerente = o.estado === 'confirmada_metodo' && cambioMaterial;
  const upd: Record<string, unknown> = {
    historial: appendHistorial(o, 'orden_modificada', actorEmail, {
      ...(vuelveAGerente ? { nota: 'Modificada tras la firma · vuelve a aprobación del Gerente General' } : {}),
      ...(descCambia ? { descuento_obtenido: descNuevo } : {}),
      ...(ivaCambia && conIvaEditado ? { iva_anterior: impPrevOrden.ivaAplicado ? impPrevOrden.ivaMonto : 0, iva_nuevo: conIvaEditado.ivaMonto } : {}),
      ...(condCambia ? { condicion_anterior: o.condiciones_pago ?? null, condicion_nueva: condNueva } : {}),
    }),
  };
  if (condCambia) upd.condiciones_pago = condNueva;
  // El crédito viaja dentro de la ficha. Cambiar sus plazos es un cambio de TEXTO
  // (no reabre la firma), igual que notas o motivo. Si la condición dejó de ser
  // crédito, se quita el bloque para no arrastrar vencimientos anteriores.
  const fichaNueva: FichaOferta | null | undefined = patch.ficha !== undefined
    ? patch.ficha
    : (condNueva !== undefined && condNueva !== 'credito' ? sinCredito(leerFichaCredito(o)) : undefined);
  const fichaAGuardar: FichaOferta | null | undefined = fichaNueva?.credito
    ? {
        ...fichaNueva,
        credito: normalizarCreditoDetalle(
          fichaNueva.credito,
          o.oc_aprobada_en ?? o.oc_creada_en ?? new Date().toISOString(),
        ),
      }
    : fichaNueva;
  // OJO: `ordenes` no tiene columna `ficha`. El bloque se guarda SOLO en la oferta
  // aceptada (más abajo); aquí no se toca la tabla de órdenes.
  if (descCambia) upd.descuento_obtenido = descNuevo;
  if (vuelveAGerente) {
    upd.estado = 'oc_creada' as EstadoOrden;
    upd.oc_aprobada_por = null;
    upd.oc_aprobada_en = null;
  }
  if (patch.items) upd.items = patch.items;
  // Si se editó el costo o la cantidad de los productos, recalculamos el total de
  // la OC (y el total en divisa cuando aplica) para que precio·cantidad cuadre en
  // TODA la OC: tarjeta, PDF, Tesorería y costo de inventario al recibir.
  // `patch.total` llega como BASE − descuento (SIN impuestos).
  //
  // Los impuestos se RECOMPONEN sobre la base nueva con el % de la oferta. Antes
  // se re-sumaba el MONTO viejo tal cual, y eso arrastraba el IVA de la base
  // anterior: SP-2026-0194 se armó con 1 unidad a $110 (IVA $17,60) y al
  // corregirla a 14 unidades quedó con base $1.540 y el IVA todavía en $17,60,
  // total $1.557,60 en vez de $1.786,40. La oferta tenía el número bien; la
  // orden se le había despegado.
  if (patch.total !== undefined) {
    const impPrev = impuestosDeOrden(o);
    const basePrev = baseNetaDesdeTotal(o.total, impPrev);
    const baseNeta = Math.round((Number(patch.total) || 0) * 100) / 100;
    const imp = conIvaEditado ?? recomponerImpuestos(basePrev, baseNeta, impPrev);
    upd.total = imp.total;
    if (conIvaEditado) {
      // La pantalla puede prender o apagar el IVA: se escriben las tres columnas.
      upd.iva_aplicado = conIvaEditado.ivaAplicado;
      upd.iva_pct = conIvaEditado.ivaPct;
      upd.iva_monto = conIvaEditado.ivaAplicado ? conIvaEditado.ivaMonto : null;
      upd.iva_incluido = conIvaEditado.ivaIncluido;
    } else if (o.iva_aplicado) upd.iva_monto = imp.ivaMonto;
    if (o.igtf_aplicado) upd.igtf_monto = imp.igtfMonto;
    if (o.pago_en_divisa || o.total_divisa != null) upd.total_divisa = imp.total;
  }
  if (patch.motivo !== undefined) upd.motivo = patch.motivo;
  if (patch.finalidad !== undefined) upd.finalidad = patch.finalidad;
  if (patch.unidad_solicitante !== undefined) upd.unidad_solicitante = patch.unidad_solicitante?.trim() || null;
  if (patch.clasificacion !== undefined) upd.clasificacion = patch.clasificacion?.length ? patch.clasificacion : null;
  if (patch.urgente !== undefined) upd.urgente = patch.urgente;
  if (patch.solicitante !== undefined) upd.solicitante = patch.solicitante?.trim() || null;
  if (patch.ci_solicitante !== undefined) upd.ci_solicitante = patch.ci_solicitante?.trim() || null;
  if (patch.notas !== undefined) upd.notas = patch.notas?.trim() || null;
  if (patch.imagen_path !== undefined) upd.imagen_path = patch.imagen_path;
  if (patch.detalle_servicio !== undefined) upd.detalle_servicio = patch.detalle_servicio;
  const { data, error } = await supabase
    .from(TABLE)
    .update(upd)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw error;
  // Cotización aceptada al día (30/09/2026): si a una OC con oferta elegida (pendiente del
  // GG o esperando método) se le agregan/quitan productos o cambian precios, la oferta
  // ACEPTADA toma los mismos renglones y su precio, para que la comparativa, el PDF
  // (precio BCV / divisa) y «Reelegir» hablen de lo mismo que la OC.
  if (patch.items && itemsCambian && (o.estado === 'oc_creada' || o.estado === 'confirmada_metodo') && Number(o.total) > 0) {
    await sincronizarOfertaAceptada(o.id, patch.items);
  }
  // El IVA editado también va a la oferta aceptada: es la fuente de los impuestos de la
  // OC, y si quedara con el IVA viejo lo volvería a imponer la próxima vez que se edite.
  if (conIvaEditado && ivaCambia) {
    const { error: eOf } = await supabase.from('ofertas_proveedor').update({
      iva_aplicado: conIvaEditado.ivaAplicado,
      iva_pct: conIvaEditado.ivaPct,
      iva_monto: conIvaEditado.ivaAplicado ? conIvaEditado.ivaMonto : 0,
      iva_incluido: conIvaEditado.ivaIncluido,
    }).eq('orden_id', o.id).eq('estado', 'aceptada');
    if (eOf) throw eOf;
  }
  // La condición de pago también sale de la oferta aceptada: se mantiene igual en las dos.
  if (condCambia) {
    const { error: eCond } = await supabase.from('ofertas_proveedor').update({ condiciones_pago: condNueva })
      .eq('orden_id', o.id).eq('estado', 'aceptada');
    if (eCond) throw eCond;
  }
  // Y la ficha con el bloque de crédito: la oferta aceptada es la fuente de la OC.
  if (fichaAGuardar !== undefined) {
    const { error: eFicha } = await supabase.from('ofertas_proveedor').update({ ficha: fichaAGuardar ?? null })
      .eq('orden_id', o.id).eq('estado', 'aceptada');
    if (eFicha) throw eFicha;
  }
  return data as Orden;
}

/** Copia los renglones de la OC a su oferta aceptada y recalcula su precio (BCV y, si lo
 *  tenía, en divisa: por suma de precios USD o, si no hay, proporcional al cambio). */
async function sincronizarOfertaAceptada(ordenId: string, items: ItemOrden[]): Promise<void> {
  const { data, error: errSel } = await supabase.from('ofertas_proveedor')
    .select('id, precio_total, precio_divisa').eq('orden_id', ordenId).eq('estado', 'aceptada').maybeSingle();
  if (errSel) throw errSel;
  const of = data as { id: string; precio_total: number | null; precio_divisa: number | null } | null;
  if (!of) return;
  const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
  const comprados = items.filter((i) => i.comprar !== false);
  const bcv = r2(comprados.reduce((a, i) => a + (Number(i.cantidad) || 0) * (Number(i.precio) || 0), 0));
  const usd = r2(comprados.reduce((a, i) => a + (Number(i.cantidad) || 0) * (Number(i.precio_usd) || 0), 0));
  const upd: Record<string, unknown> = { items, precio_total: bcv };
  if (of.precio_divisa != null) {
    const prevBcv = Number(of.precio_total) || 0;
    upd.precio_divisa = usd > 0 ? usd : (prevBcv > 0 ? r2((Number(of.precio_divisa) || 0) * bcv / prevBcv) : bcv);
  }
  const { error } = await supabase.from('ofertas_proveedor').update(upd).eq('id', of.id);
  if (error) throw error;
}

/**
 * Edita los ítems de una OC ya «confirmada para pagar» (`confirmada_metodo` u
 * `oc_aprobada`) SIN devolverla a aprobación ni cambiar su estado: permite ajustar
 * precios de los ítems existentes y AGREGAR productos nuevos (los agregados llegan en
 * `items` y no estaban en `o.items`). El total a pagar se ajusta por la DIFERENCIA
 * (delta) que introduce el nuevo arreglo, preservando los montos de IVA/IGTF/descuentos
 * ya calculados. Queda registrado en la traza (historial) y, como Tesorería lee `total`,
 * el monto a pagar se sincroniza solo.
 */
export async function editarPreciosOrdenPorPagar(
  o: Orden,
  items: ItemOrden[] | null,
  actorEmail: string,
  /** Ajuste de IVA/IGTF desde la misma pantalla (10/09/2026). Si no viene, se conserva
   *  lo que la OC ya tenía (comportamiento anterior). Si viene, MANDA: se puede prender,
   *  apagar o corregir cada impuesto, y el total se recompone desde la base. */
  impuestos?: {
    conIva: boolean; ivaPct: number; ivaMonto: number;
    conIgtf: boolean; igtfPct: number; igtfMonto: number;
  } | null,
  notaSp?: string,
  retencion?: {
    retencionMomento: RetencionMomento | null;
    retenciones: RetencionesCompras | null;
  } | null,
): Promise<Orden> {
  if (o.estado !== 'confirmada_metodo' && o.estado !== 'oc_aprobada') {
    throw new Error('Solo se pueden editar los precios de una OC confirmada para pagar.');
  }
  const nota = notaSp === undefined || notaSp.trim() === (o.notas ?? '').trim()
    ? undefined
    : notaSp.trim() || null;
  const tieneRet = !!(retencion?.retencionMomento && retencion?.retenciones && retencion.retenciones.total > 0);
  const retPatch = retencion !== undefined
    ? {
        retencion_momento: retencion?.retencionMomento ?? null,
        ...(tieneRet ? { comprobante_tipo: 'factura' as const } : {}),
        ...columnasRetencionesCompras(tieneRet ? retencion.retenciones : null),
      }
    : null;
  if (items === null) {
    if (nota === undefined && !retPatch) return o;
    const { data, error } = await supabase.from(TABLE).update({
      ...(nota !== undefined ? { notas: nota } : {}),
      ...(retPatch ?? {}),
      historial: appendHistorial(o, retPatch ? 'precios_editados' : 'nota_editada', actorEmail, {
        ...(retPatch ? { retencion_momento: retPatch.retencion_momento } : {}),
      }),
    }).eq('id', o.id).eq('estado', o.estado).select('*').single();
    if (error) throw error;
    return data as Orden;
  }
  if (!items.length) throw new Error('La OC debe tener al menos un ítem.');
  const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
  const comprados = (arr: ItemOrden[]) => arr.filter((i) => i.comprar !== false);
  const baseBs = (arr: ItemOrden[]) => arr.reduce((a, i) => a + Number(i.cantidad) * Number(i.precio), 0);
  const baseUsd = (arr: ItemOrden[]) => arr.reduce((a, i) => a + Number(i.cantidad) * (Number(i.precio_usd) || 0), 0);
  const deltaBs = r2(baseBs(comprados(items)) - baseBs(comprados(o.items ?? [])));
  const deltaUsd = r2(baseUsd(comprados(items)) - baseUsd(comprados(o.items ?? [])));
  const enDivisa = !!o.pago_en_divisa;

  // ── GT-INT-01 · IVA/IGTF se RECALCULAN sobre la base nueva ─────────────────
  // Antes el delta se sumaba al total dejando `iva_monto`/`igtf_monto` intactos.
  // Con base 1.000 e IVA 16% (=160, total 1.160), corregir la base a 1.200 daba
  // total 1.360 con el IVA todavía en 160 cuando debía ser 192: el PDF de la OC
  // y Retenciones mostraban una base y un IVA que NO cuadraban con lo que
  // Tesorería pagaba, y la retención salía calculada sobre la base vieja.
  // Se compone desde cero, igual que hace `indicarMetodoPago`:
  //     total = base (ya con descuento) + IVA + IGTF
  const ivaPrev = o.iva_aplicado ? Math.max(0, Number(o.iva_monto) || 0) : 0;
  const igtfPrev = o.igtf_aplicado ? Math.max(0, Number(o.igtf_monto) || 0) : 0;
  // 05/11/2026: el IVA que ya viene en los precios no está sumado al total.
  const ivaIncl = !!o.iva_incluido;
  const basePrev = Math.max(0, r2((Number(o.total) || 0) - (ivaIncl ? 0 : ivaPrev) - igtfPrev));
  const baseNueva = Math.max(0, r2(basePrev + (enDivisa ? deltaUsd : deltaBs)));
  const ivaPct = Math.max(0, Number(o.iva_pct) || 0);
  const igtfPct = Math.max(0, Number(o.igtf_pct) || 0);
  // Con `impuestos` manda lo que se escribió en la pantalla; sin él, se conserva
  // lo que la OC ya traía y solo se re-escala por el cambio de base.
  const ivaAp = impuestos ? !!impuestos.conIva : !!o.iva_aplicado;
  const igtfAp = impuestos ? !!impuestos.conIgtf : !!o.igtf_aplicado;
  const ivaPctFinal = impuestos ? Math.max(0, Math.min(100, r2(impuestos.ivaPct))) : ivaPct;
  const igtfPctFinal = impuestos ? Math.max(0, Math.min(100, r2(impuestos.igtfPct))) : igtfPct;
  // El recálculo vive en un solo lugar (impuestosOrden.ts), así los dos caminos
  // que mueven la base —editar la orden y editar los precios— dan lo mismo.
  const recompuesto = recomponerImpuestos(basePrev, baseNueva, {
    ivaAplicado: ivaAp, ivaPct: ivaPctFinal, ivaMonto: ivaPrev, ivaIncluido: ivaIncl,
    igtfAplicado: igtfAp, igtfPct: igtfPctFinal, igtfMonto: igtfPrev,
  });
  const ivaNuevo = !ivaAp ? 0
    : impuestos ? Math.max(0, r2(impuestos.ivaMonto))
    : recompuesto.ivaMonto;
  const igtfNuevo = !igtfAp ? 0
    : impuestos ? Math.max(0, r2(impuestos.igtfMonto))
    : recompuesto.igtfMonto;
  // El `total` que paga Tesorería está en divisa cuando el pago es en divisa; si no, en Bs.
  const totalNuevo = Math.max(0, r2(baseNueva + (ivaIncl ? 0 : ivaNuevo) + igtfNuevo));
  if (comprados(items).some((i) => !(Number(i.cantidad) > 0))) {
    throw new Error('La cantidad de cada producto debe ser mayor que 0.');
  }
  // Las cantidades cambiadas de los ítems originales quedan en la traza de la OC.
  const cantidades = (o.items ?? []).flatMap((antes, idx) => {
    const despues = items[idx];
    return despues && Number(despues.cantidad) !== Number(antes.cantidad)
      ? [{ sku: antes.sku ?? null, nombre: antes.nombre, antes: Number(antes.cantidad), despues: Number(despues.cantidad) }]
      : [];
  });
  const upd: Record<string, unknown> = {
    items,
    ...(nota !== undefined ? { notas: nota } : {}),
    ...(retPatch ?? {}),
    total: totalNuevo,
    historial: appendHistorial(o, 'precios_editados', actorEmail, {
      total_anterior: r2(Number(o.total) || 0), total_nuevo: totalNuevo, delta: enDivisa ? deltaUsd : deltaBs,
      iva_anterior: ivaPrev, iva_nuevo: ivaNuevo, igtf_anterior: igtfPrev, igtf_nuevo: igtfNuevo,
      ...(cantidades.length ? { cantidades } : {}),
      ...(nota !== undefined ? { nota_editada: true } : {}),
      ...(retPatch ? { retencion_momento: retPatch.retencion_momento } : {}),
    }),
  };
  if (impuestos) {
    // La pantalla puede prender o apagar cada impuesto, así que se escriben las tres
    // columnas. Tesorería lee `total`, así que el monto a pagar queda sincronizado.
    upd.iva_aplicado = ivaAp;
    upd.iva_pct = ivaAp ? ivaPctFinal : 0;
    upd.iva_monto = ivaAp ? ivaNuevo : null;
    upd.igtf_aplicado = igtfAp;
    upd.igtf_pct = igtfAp ? igtfPctFinal : 0;
    upd.igtf_monto = igtfAp ? igtfNuevo : null;
  } else {
    if (o.iva_aplicado) upd.iva_monto = ivaNuevo;
    if (o.igtf_aplicado) upd.igtf_monto = igtfNuevo;
  }
  if (enDivisa) upd.total_divisa = totalNuevo;
  else if (o.total_divisa != null) upd.total_divisa = Math.max(0, r2((Number(o.total_divisa) || 0) + deltaUsd));
  const { data, error } = await supabase.from(TABLE).update(upd).eq('id', o.id).eq('estado', o.estado).select('*').single();
  if (error) throw error;
  return data as Orden;
}

function appendHistorial(
  o: Orden,
  evento: string,
  actor: string,
  extra: Record<string, unknown> = {}
): EventoHistorial[] {
  const entry: EventoHistorial = {
    at: new Date().toISOString(),
    evento,
    actor,
    ...extra,
  };
  return [...(o.historial ?? []), entry];
}

/** Órdenes en estado `pendiente` (esperando aprobación), más antiguas primero. */
export async function listOrdenesPendientes(): Promise<Orden[]> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('estado', 'pendiente')
    .order('created_at', { ascending: true });
  if (error) throw error;
  const activas = ((data ?? []) as Orden[]).filter((o) => !(o as { eliminado_en?: unknown }).eliminado_en);
  const reconciliadas = await reconciliarSolicitudesServicioHuerfanas(activas);
  return adjuntarFichaCredito(reconciliadas.filter((o) => o.estado === 'pendiente'));
}

/** Aprueba EN LOTE varias OP pendientes (pendiente → aprobada). Devuelve cuántas. */
export async function aprobarOrdenesEnLote(ordenes: Orden[], actorEmail: string): Promise<number> {
  const elegibles = ordenes.filter((o) => o.estado === 'pendiente');
  if (!elegibles.length) throw new Error('No hay órdenes pendientes por aprobar.');
  const nowIso = new Date().toISOString();
  for (const o of elegibles) {
    const patch = {
      estado: 'aprobada' as EstadoOrden,
      aprobada_por: actorEmail,
      aprobada_en: nowIso,
      historial: appendHistorial(o, 'aprobada', actorEmail),
    };
    const { error } = await supabase.from(TABLE).update(patch).eq('id', o.id);
    if (error) throw error;
  }
  return elegibles.length;
}

export async function aprobarOrden(o: Orden, actorEmail: string): Promise<Orden> {
  if (o.estado !== 'pendiente') throw new Error('Solo se aprueban órdenes pendientes');
  const patch = {
    estado: 'aprobada' as EstadoOrden,
    aprobada_por: actorEmail,
    aprobada_en: new Date().toISOString(),
    historial: appendHistorial(o, 'aprobada', actorEmail),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw error;
  return data as Orden;
}

/**
 * Elige la oferta ganadora sobre una OP ya APROBADA → crea la Orden de Compra
 * (estado `oc_creada`, "sin confirmar"). Casa el proveedor, hereda items/total
 * de la oferta, genera el código OC y deja registro en el historial.
 * (Mantiene el nombre `aprobarOrdenConOferta` por compatibilidad con la UI.)
 */
/**
 * Escala los precios unitarios de los ítems para que su suma cuadre con el total
 * con descuento (precio en divisa). Así "el precio final" queda vinculado en TODA
 * la OC: ítems, total, Tesorería, trazabilidad y costo de inventario al recibir.
 */
function escalarItemsADescuento(items: ItemOrden[], totalBase: number, totalDescuento: number): ItemOrden[] {
  if (!(totalBase > 0) || !(totalDescuento > 0) || totalBase === totalDescuento) return items;
  const factor = totalDescuento / totalBase;
  return items.map((it) => ({ ...it, precio: Math.round((Number(it.precio) || 0) * factor * 10000) / 10000 }));
}

export async function aprobarOrdenConOferta(
  o: Orden,
  ofertaProveedorId: string,
  ofertaItems: ItemOrden[],
  ofertaPrecioTotal: number,
  scoreCalculado: number | null,
  actorEmail: string,
  /** Selección de marca cuando un producto tenía varias alternativas (mismo sku): solo
   *  los ítems elegidos entran a la OC, con sus totales ya recalculados. */
  override?: { items: ItemOrden[]; precioTotal: number; precioDivisa: number | null } | null,
  /** Justificación del analista (por qué eligió esta oferta) + adjuntos de respaldo.
   *  Se guarda en la OC para que el Gerente General (al aprobar) y Tesorería lo vean. */
  seleccion?: { observacion: string | null; adjuntos: AdjuntoOferta[]; modalidadPago?: 'divisa' | 'bcv' } | null,
): Promise<Orden> {
  if (!['aprobada', 'desistida_proveedor'].includes(o.estado))
    throw new Error('Solo se crea la OC sobre órdenes de pedido aprobadas');

  const nowIso = new Date().toISOString();
  // Copiamos las condiciones de pago de la oferta elegida a la orden.
  // OJO: `ofertaProveedorId` es el id del PROVEEDOR (se guarda en proveedor_id),
  // no el id de la oferta; por eso la oferta se busca por orden + proveedor.
  const { data: ofRow } = await supabase
    .from('ofertas_proveedor')
    .select('condiciones_pago, anticipo_monto, anticipo_moneda, precio_divisa, descuento_obtenido, iva_pct, iva_monto, iva_aplicado, iva_incluido, igtf_pct, igtf_monto, igtf_aplicado, ficha')
    .eq('orden_id', o.id).eq('proveedor_id', ofertaProveedorId)
    .order('registrada_en', { ascending: false })
    .limit(1)
    .maybeSingle();
  // Si el analista eligió modalidad o si la oferta trae precio con descuento (divisa),
  // se respeta la decisión: 'divisa' escala ítems y fija total en USD, 'bcv' mantiene precio BCV.
  const precioDivisaDb = (ofRow?.precio_divisa as number | null) ?? null;
  const precioDivisa = override ? override.precioDivisa : precioDivisaDb;
  const modalidadPago = seleccion?.modalidadPago;
  const pagaEnDivisa = modalidadPago != null
    ? modalidadPago === 'divisa'
    : (!override && precioDivisa != null && precioDivisa > 0 && precioDivisa !== ofertaPrecioTotal);
  const usaDescuento = pagaEnDivisa && !override && precioDivisa != null && precioDivisa > 0 && precioDivisa !== ofertaPrecioTotal;
  const itemsFinal = override ? override.items : (usaDescuento ? escalarItemsADescuento(ofertaItems, ofertaPrecioTotal, precioDivisa!) : ofertaItems);
  // DESCUENTO OBTENIDO (monto): se resta del total de la OC y queda registrado para la
  // trazabilidad y el PDF. Se sincroniza con la factura (el total final ya es neto).
  const descuentoObtenido = Math.max(0, Number((ofRow?.descuento_obtenido as number | null) ?? 0) || 0);
  // IVA / IGTF de la oferta: se ARRASTRAN a la OC (montos absolutos) y se SUMAN al total,
  // y quedan guardados en la orden para que Tesorería los vea precargados (fuente única).
  const ivaAplicado = !!(ofRow?.iva_aplicado);
  const ivaPct = ivaAplicado ? Math.max(0, Math.min(100, Number((ofRow?.iva_pct as number | null) ?? 0) || 0)) : 0;
  const ivaMonto = ivaAplicado ? Math.max(0, Math.round((Number((ofRow?.iva_monto as number | null) ?? 0) || 0) * 100) / 100) : 0;
  const igtfAplicado = !!(ofRow?.igtf_aplicado);
  const igtfPct = igtfAplicado ? Math.max(0, Math.min(100, Number((ofRow?.igtf_pct as number | null) ?? 0) || 0)) : 0;
  const igtfMonto = igtfAplicado ? Math.max(0, Math.round((Number((ofRow?.igtf_monto as number | null) ?? 0) || 0) * 100) / 100) : 0;
  // 05/11/2026: si los precios cotizados ya traen el IVA, se guarda pero no suma.
  const ivaIncluido = ivaAplicado && !!(ofRow?.iva_incluido);
  const impuestos = (ivaIncluido ? 0 : ivaMonto) + igtfMonto;
  const totalBruto = override
    ? (pagaEnDivisa && override.precioDivisa != null ? override.precioDivisa : override.precioTotal)
    : (usaDescuento ? precioDivisa! : ofertaPrecioTotal);
  const totalFinal = Math.round((totalBruto - descuentoObtenido + impuestos) * 100) / 100;
  const totalDivisaFinal = precioDivisa != null ? Math.round((precioDivisa - descuentoObtenido + impuestos) * 100) / 100 : null;
  // Anticipo parcial (adelanto): solo en órdenes de SERVICIO con condición 'anticipado' y monto > 0.
  // Se aplica DESPUÉS de crear la OC (cuando ya tiene total). Enruta a crédito para que el saldo
  // restante quede como «cuenta abierta» en Tesorería (prepago total, sin monto, sigue como hoy).
  const condOferta = (ofRow?.condiciones_pago as string | null) ?? null;
  const anticipoMontoOf = Math.max(0, Number((ofRow?.anticipo_monto as number | null) ?? 0) || 0);
  const anticipoMonedaOf: 'USD' | 'Bs' = (ofRow?.anticipo_moneda as string | null) === 'Bs' ? 'Bs' : 'USD';
  const aplicaAnticipoParcial = o.tipo === 'servicio' && condOferta === 'anticipado' && anticipoMontoOf > 0;
  const comprables = itemsFinal.filter(it => it.comprar !== false && Number(it.cantidad) > 0);
  const cotizados = comprables.filter(it => Number(pagaEnDivisa && it.precio_usd != null ? it.precio_usd : it.precio) > 0);
  if (o.tipo !== 'servicio' && !o.op_padre_id && cotizados.length > 0 && cotizados.length < comprables.length) {
    const [hija] = await repartirOpEntreProveedores(o, [{
      proveedorId: ofertaProveedorId, items: cotizados.map(i => pagaEnDivisa && i.precio_usd != null ? { ...i, precio: Number(i.precio_usd) } : i), pagoEnDivisa: pagaEnDivisa,
      total: Math.round(cotizados.reduce((a, i) => a + Number(i.cantidad) * Number(pagaEnDivisa && i.precio_usd != null ? i.precio_usd : i.precio), 0) * 100) / 100,
      totalDivisa: pagaEnDivisa ? precioDivisa : null, condicionesPago: condOferta,
      descuentoObtenido, ivaAplicado, ivaPct, ivaMonto, ivaIncluido, igtfAplicado, igtfPct, igtfMonto,
    }], actorEmail);
    return hija;
  }
  const ocCodigo = o.oc_codigo ?? (o.tipo === 'servicio' ? await nextCsCodigo() : await nextOcCodigo());
  const patch = {
    estado: 'oc_creada' as EstadoOrden,
    proveedor_id: ofertaProveedorId,
    items: itemsFinal,
    total: totalFinal,
    total_divisa: totalDivisaFinal,
    pago_en_divisa: pagaEnDivisa,
    descuento_obtenido: descuentoObtenido,
    iva_aplicado: ivaAplicado,
    iva_pct: ivaPct,
    iva_monto: ivaAplicado ? ivaMonto : null,
    iva_incluido: ivaIncluido,
    igtf_aplicado: igtfAplicado,
    igtf_pct: igtfPct,
    igtf_monto: igtfAplicado ? igtfMonto : null,
    oc_codigo: ocCodigo,
    // Con anticipo parcial, la orden va a crédito (el resto queda como saldo pendiente).
    condiciones_pago: aplicaAnticipoParcial ? 'credito' : condOferta,
    // El bloque `credito` ya vive en `ofertas_proveedor.ficha` (la oferta aceptada).
    // `ordenes` no tiene columna `ficha`; las listas lo pegan en memoria al leer.
    oc_creada_por: actorEmail,
    oc_creada_en: nowIso,
    oc_seleccion_observacion: seleccion?.observacion?.trim() || null,
    oc_seleccion_adjuntos: seleccion?.adjuntos ?? [],
    historial: appendHistorial(o, 'oc_creada', actorEmail, {
      proveedorId: ofertaProveedorId,
      precio: totalFinal,
      precio_bcv: ofertaPrecioTotal,
      precio_divisa: precioDivisa,
      modalidad_pago: pagaEnDivisa ? 'divisa' : 'bcv',
      con_descuento: usaDescuento,
      descuento_obtenido: descuentoObtenido,
      score: scoreCalculado,
      oc_codigo: ocCodigo,
    }),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw error;
  // Aplica el anticipo parcial sobre la OC ya creada (con total): siembra abonado_total,
  // deja el saldo a crédito y registra la trazabilidad (no toca caja). Reutiliza la lógica única.
  if (aplicaAnticipoParcial) {
    return await registrarAnticipoServicio(data as Orden, { monto: anticipoMontoOf, moneda: anticipoMonedaOf }, actorEmail);
  }
  return data as Orden;
}

/**
 * Reabre la ELECCIÓN de oferta de una OC «Pendiente por aprobación (Gerente General)»
 * (estado `oc_creada`): la devuelve a `aprobada` y REACTIVA todas sus ofertas (la
 * aceptada y las descartadas vuelven a `pendiente`), para volver a mostrarlas TODAS y
 * re-elegir, editar precios o cargarle IVA/IGTF/descuento a la oferta antes de aprobar.
 * Al re-elegir, esos valores se arrastran de nuevo a la OC (y a Tesorería). No toca caja
 * ni inventario (aún no se pagó).
 *
 * REPARTO MULTIPROVEEDOR: si la OC es HIJA de un reparto, reelegir la devuelve a la
 * ORDEN PADRE con todas sus ofertas (ver `devolverHijaAPadre`) y lo que se obtiene de
 * vuelta es la madre, no la hija.
 *
 * CAMBIO DE PROVEEDOR al indicar el método de pago (20-10-2026): también se puede reabrir
 * desde `confirmada_metodo` («Confirmada · indicar método de pago»). Cambiar de proveedor
 * ES volver a cotizar: la OC regresa a la etapa de elección con todas las cotizaciones, se
 * escoge una nueva y el Gerente General la aprueba de nuevo. Desde ahí se EXIGE un motivo
 * y se ANULA la aprobación del Gerente (oc_aprobada_por/en). Todo queda en la traza
 * (evento `eleccion_reabierta`): quién y cuándo, el motivo, el proveedor anterior, el total
 * que tenía y quién había aprobado antes.
 *
 * Solo escribe si la OC sigue en el estado que se vio: si otro usuario ya la movió (p. ej.
 * ya la mandó a pagar), no se pisa.
 */
export async function reabrirEleccionOferta(
  o: Orden,
  actorEmail: string,
  opciones: { motivo?: string } = {},
): Promise<Orden> {
  const desdeMetodoPago = o.estado === 'confirmada_metodo' || o.estado === 'oc_aprobada';
  if (o.estado !== 'oc_creada' && !desdeMetodoPago)
    throw new Error('Solo se puede reelegir la oferta mientras la OC está «Pendiente por aprobación del Gerente General», «Confirmada (indicar método de pago)» o «Confirmada pagar».');
  const motivo = opciones.motivo?.trim() || (o.estado === 'oc_aprobada' ? 'Reelección de oferta (OC pendiente de pago)' : null);
  if (o.estado === 'confirmada_metodo' && !motivo) throw new Error('Escribe el motivo del cambio de proveedor.');
  // Otro usuario pudo mover la OC mientras esta pantalla estaba abierta (p. ej. ya la mandó a
  // pagar): se comprueba ANTES de tocar nada, para no dejar las ofertas reactivadas a medias.
  const MOVIDA = 'La orden cambió de estado mientras la editabas (otro usuario la movió). Actualiza la pantalla y revísala antes de reabrir la elección.';
  const { data: vigente } = await supabase.from(TABLE).select('estado').eq('id', o.id).maybeSingle();
  if (!vigente || (vigente as { estado: string }).estado !== o.estado) throw new Error(MOVIDA);
  // OC hija de un reparto: los ítems vuelven a la madre y se re-elige desde ahí, con
  // todas las ofertas de nuevo a la vista.
  if (o.op_padre_id) return devolverHijaAPadre(o, actorEmail, 'eleccion_reabierta', motivo ?? undefined);
  // 1) Reactivar TODAS las ofertas de la orden (aceptada + descartadas → pendiente).
  const { error: ofErr } = await supabase
    .from('ofertas_proveedor')
    .update({ estado: 'pendiente', decidida_por_email: null, decidida_en: null, motivo_descarte: null })
    .eq('orden_id', o.id);
  if (ofErr) throw ofErr;
  // 2) Devolver la OC a «aprobada» para reabrir la comparativa/elección. Se limpian los
  //    datos de creación de la OC; al re-elegir se vuelven a fijar desde la oferta.
  const extras: Record<string, unknown> = { oc_codigo: o.oc_codigo ?? null };
  const patch: Record<string, unknown> = {
    estado: 'aprobada' as EstadoOrden,
    oc_creada_por: null,
    oc_creada_en: null,
    oc_seleccion_observacion: null,
    oc_seleccion_adjuntos: [],
  };
  if (desdeMetodoPago) {
    // El proveedor anterior, con su nombre tal como era hoy (no cambia si luego lo renombran).
    let anterior: string | null = null;
    if (o.proveedor_id) {
      const { data: prov } = await supabase.from('proveedores').select('razon_social').eq('id', o.proveedor_id).maybeSingle();
      anterior = (prov as { razon_social?: string } | null)?.razon_social ?? null;
    }
    Object.assign(extras, {
      cambioProveedor: true,
      motivo,
      estadoAnterior: o.estado,
      proveedorAnteriorId: o.proveedor_id ?? null,
      proveedorAnterior: anterior,
      totalAnterior: o.total ?? null,
      aprobacionAnteriorPor: o.oc_aprobada_por ?? null,
      aprobacionAnteriorEn: o.oc_aprobada_en ?? null,
    });
    // Se anula la aprobación del Gerente: volverá a aprobar la nueva cotización.
    // Además, si ya se había indicado método de pago (oc_aprobada), se resetea para salir de Tesorería.
    Object.assign(patch, {
      oc_aprobada_por: null,
      oc_aprobada_en: null,
      metodo_pago: null,
      metodo_pago_por: null,
      metodo_pago_en: null,
      metodo_pago_imagen_path: null,
      comprobante_tipo: null,
      retencion_modo: null,
      retencion_momento: null,
    });
  }
  patch.historial = appendHistorial(o, 'eleccion_reabierta', actorEmail, extras);
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).eq('estado', o.estado).select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(MOVIDA);
  return data as Orden;
}

/** Un grupo del reparto: los ítems (ya con precio de la oferta de ese proveedor)
 *  que se le compran a UN proveedor, con su total BCV y total en divisa. */
export interface GrupoReparto {
  pagoEnDivisa?: boolean;
  proveedorId: string;
  items: ItemOrden[];
  total: number;
  totalDivisa?: number | null;
  condicionesPago?: string | null;
  /** Descuento obtenido (monto $) de la oferta, prorrateado a la parte de esta hija. */
  descuentoObtenido?: number | null;
  /** IVA/IGTF de la oferta, prorrateados a la parte de esta hija. Se SUMAN al total de la
   *  OC hija y quedan guardados (igual que en la aceptación simple: fuente única = la oferta). */
  ivaIncluido?: boolean;
  ivaAplicado?: boolean;
  ivaPct?: number | null;
  ivaMonto?: number | null;
  igtfAplicado?: boolean;
  igtfPct?: number | null;
  igtfMonto?: number | null;
}

/**
 * Reparte una OP aprobada entre VARIOS proveedores: por cada grupo crea una OC HIJA
 * (estado `oc_creada`) con sus ítems y precios, ligada a la OP madre (`op_padre_id`).
 * La OP madre queda `reasignada` (ya repartida). Cada OC hija sigue el flujo normal
 * (aprobación del GG, método de pago por proveedor, Tesorería, PDF). Las ofertas de
 * los proveedores elegidos quedan `aceptada`; el resto, `descartada`.
 */
export async function repartirOpEntreProveedores(
  op: Orden,
  grupos: GrupoReparto[],
  actorEmail: string,
): Promise<Orden[]> {
  if (!['aprobada', 'desistida_proveedor'].includes(op.estado))
    throw new Error('Solo se reparte una solicitud de pedido aprobada.');
  // Solo entran a la OC los ítems CON precio (> 0). Los que queden en 0 (sin oferta real)
  // se consideran pendientes y vuelven a la SP madre para cotizarlos.
  const validos = grupos
    .map((g) => {
      const items = g.items.filter((it) => (Number(it.precio) || 0) > 0);
      const total = Math.round(items.reduce((a, it) => a + (Number(it.cantidad) || 0) * (Number(it.precio) || 0), 0) * 100) / 100;
      return { ...g, items, total };
    })
    .filter((g) => g.proveedorId && g.items.length);
  if (!validos.length) throw new Error('Asigna al menos un ítem con precio a un proveedor.');
  const nowIso = new Date().toISOString();
  const hijos: Orden[] = [];

  // Las hijas se numeran DESPUÉS de las que ya existan para esta OP (reparto repetido o
  // parcial), para no chocar con el UNIQUE (codigo): si ya hay SP-...-1 y -2, las nuevas
  // arrancan en -3.
  const { data: hijasPrevias } = await supabase
    .from(TABLE)
    .select('codigo')
    .like('codigo', `${op.codigo}-%`);
  let maxSuf = 0;
  for (const r of hijasPrevias ?? []) {
    const m = /-(\d+)$/.exec((r as { codigo: string }).codigo ?? '');
    if (m) maxSuf = Math.max(maxSuf, Number(m[1]));
  }

  for (let i = 0; i < validos.length; i++) {
    const g = validos[i];
    const ocCodigo = await nextOcCodigo();
    // Mismo criterio que la aceptación simple: si el grupo tiene precio con descuento
    // (divisa), ese es el total final de la OC hija y se escalan sus ítems.
    const gDivisa = g.totalDivisa != null ? Number(g.totalDivisa) : null;
    const gUsaDescuento = gDivisa != null && gDivisa > 0 && gDivisa !== g.total;
    const gItems = gUsaDescuento ? escalarItemsADescuento(g.items, g.total, gDivisa) : g.items;
    // Descuento obtenido prorrateado a esta hija (se resta del total y queda en la trazabilidad).
    const gDescuento = Math.max(0, Number(g.descuentoObtenido) || 0);
    // IVA/IGTF de la oferta, prorrateados a esta hija: se SUMAN al total (fuente única = la
    // oferta) y quedan guardados para que la tarjeta, el PDF y Tesorería reflejen el impuesto.
    const gIvaAplicado = !!g.ivaAplicado;
    const gIvaPct = gIvaAplicado ? Math.max(0, Math.min(100, Number(g.ivaPct) || 0)) : 0;
    const gIvaMonto = gIvaAplicado ? Math.max(0, Math.round((Number(g.ivaMonto) || 0) * 100) / 100) : 0;
    const gIgtfAplicado = !!g.igtfAplicado;
    const gIgtfPct = gIgtfAplicado ? Math.max(0, Math.min(100, Number(g.igtfPct) || 0)) : 0;
    const gIgtfMonto = gIgtfAplicado ? Math.max(0, Math.round((Number(g.igtfMonto) || 0) * 100) / 100) : 0;
    const gImpuestos = (g.ivaIncluido ? 0 : gIvaMonto) + gIgtfMonto;
    const gTotal = Math.round(((gUsaDescuento ? gDivisa! : g.total) - gDescuento + gImpuestos) * 100) / 100;
    const row = {
      codigo: `${op.codigo}-${maxSuf + i + 1}`,
      proveedor_id: g.proveedorId,
      solicitante_email: op.solicitante_email,
      solicitante: op.solicitante ?? null,
      unidad_solicitante: op.unidad_solicitante ?? null,
      ci_solicitante: op.ci_solicitante ?? null,
      items: gItems,
      total: gTotal,
      total_divisa: gDivisa != null ? Math.round((gDivisa - gDescuento + gImpuestos) * 100) / 100 : null,
      pago_en_divisa: g.pagoEnDivisa ?? gUsaDescuento,
      descuento_obtenido: gDescuento,
      iva_aplicado: gIvaAplicado,
      iva_pct: gIvaPct,
      iva_monto: gIvaAplicado ? gIvaMonto : null,
      iva_incluido: !!g.ivaIncluido,
      igtf_aplicado: gIgtfAplicado,
      igtf_pct: gIgtfPct,
      igtf_monto: gIgtfAplicado ? gIgtfMonto : null,
      estado: 'oc_creada' as EstadoOrden,
      notas: op.notas ?? null,
      motivo: op.motivo ?? null,
      finalidad: op.finalidad ?? null,
      clasificacion: op.clasificacion?.length ? op.clasificacion : null,
      urgente: op.urgente ?? false,
      imagen_path: op.imagen_path ?? null,
      oc_codigo: ocCodigo,
      condiciones_pago: g.condicionesPago ?? null,
      op_padre_id: op.id,
      aprobada_por: op.aprobada_por ?? null,
      aprobada_en: op.aprobada_en ?? null,
      oc_creada_por: actorEmail,
      oc_creada_en: nowIso,
      historial: [
        ...(op.historial ?? []),
        { at: nowIso, evento: 'oc_creada_reparto', actor: actorEmail, proveedorId: g.proveedorId, oc_codigo: ocCodigo, total: gTotal, con_descuento: gUsaDescuento, descuento_obtenido: gDescuento } as EventoHistorial,
      ],
    };
    const { data, error } = await supabase.from(TABLE).insert(row).select('*').single();
    if (error) throw error;
    hijos.push(data as Orden);
  }

  // Ítems que NO se asignaron a ningún proveedor (reparto parcial): vuelven a la SP madre.
  const keyOf = (it: ItemOrden) => it.productoId ?? it.sku ?? it.nombre;
  const asignados = new Set(validos.flatMap((g) => g.items.map(keyOf)));
  const sobranteItems = (op.items ?? []).filter((it) => it.comprar !== false && !asignados.has(keyOf(it)));

  if (sobranteItems.length) {
    // Reparto PARCIAL: la SP madre se queda en «Pendiente (cargar ofertas)» con solo
    // los ítems que faltan, para cotizarlos y crear su(s) OC aparte.
    await supabase.from(TABLE).update({
      estado: 'aprobada' as EstadoOrden,
      items: sobranteItems,
      total: 0,
      total_divisa: null,
      pago_en_divisa: false,
      historial: [
        ...(op.historial ?? []),
        { at: nowIso, evento: 'op_repartida_parcial', actor: actorEmail, hijos: hijos.map((h) => h.oc_codigo), items_pendientes: sobranteItems.length } as unknown as EventoHistorial,
      ],
      updated_at: nowIso,
    }).eq('id', op.id);
  } else {
    // OP madre: queda repartida (ya no avanza por sí misma).
    await supabase.from(TABLE).update({
      estado: 'reasignada' as EstadoOrden,
      historial: [
        ...(op.historial ?? []),
        { at: nowIso, evento: 'op_repartida', actor: actorEmail, hijos: hijos.map((h) => h.oc_codigo) } as unknown as EventoHistorial,
      ],
      updated_at: nowIso,
    }).eq('id', op.id);
  }

  // Ofertas: aceptar las de los proveedores elegidos; descartar el resto.
  const provIds = validos.map((g) => g.proveedorId);
  await supabase.from('ofertas_proveedor')
    .update({ estado: 'aceptada', decidida_por_email: actorEmail, decidida_en: nowIso })
    .eq('orden_id', op.id).in('proveedor_id', provIds).eq('estado', 'pendiente');
  const { data: sobrantes } = await supabase.from('ofertas_proveedor')
    .select('id, proveedor_id').eq('orden_id', op.id).eq('estado', 'pendiente');
  const descartar = (sobrantes ?? []).filter((r) => !provIds.includes((r as { proveedor_id: string }).proveedor_id)).map((r) => (r as { id: string }).id);
  if (descartar.length) {
    await supabase.from('ofertas_proveedor')
      .update({ estado: 'descartada', decidida_por_email: actorEmail, decidida_en: nowIso })
      .in('id', descartar);
  }
  return hijos;
}

/**
 * Estado destino de una OC al confirmarla el gerente, según su condición de pago:
 *  · contra_entrega → 'por_recibir'   (recibe primero, luego paga lo recibido)
 *  · credito        → 'cuenta_abierta' (abonos hasta saldar)
 *  · contado/anticipado/null → 'confirmada_metodo' (flujo actual: indicar método → Tesorería paga)
 */
export function destinoPorCondicion(cond?: string | null): EstadoOrden {
  if (cond === 'contra_entrega') return 'por_recibir';
  if (cond === 'credito') return 'cuenta_abierta';
  return 'confirmada_metodo';
}

/**
 * Aprueba/confirma EN LOTE varias OCs creadas (checklist). Cada OC pasa de
 * `oc_creada` al estado que corresponde a su condición de pago (ver
 * `destinoPorCondicion`): anticipado→Tesorería, contra_entrega→recepción,
 * crédito→cuenta abierta. Un lote con condiciones mixtas reparte cada orden.
 */
export async function aprobarOcsEnLote(
  ordenes: Orden[],
  actorEmail: string,
  almacenDestino?: string | null,
): Promise<number> {
  const elegibles = ordenes.filter((o) => o.estado === 'oc_creada');
  if (!elegibles.length) throw new Error('No hay órdenes de compra por confirmar.');
  const destino = almacenDestino?.trim() || null;
  const nowIso = new Date().toISOString();
  for (const o of elegibles) {
    const nuevoEstado = destinoPorCondicion(o.condiciones_pago);
    const fichaActual = leerFichaCredito(o);
    // Al confirmar una OC a crédito se SELLA la fecha base y el vencimiento (días),
    // para que alertas y reportes no recalculen el plazo con la fecha de hoy.
    const fichaConfirmada = nuevoEstado === 'cuenta_abierta' && fichaActual?.credito
      ? sellarVencimientoAlConfirmar(fichaActual, nowIso)
      : undefined;
    const patch = {
      estado: nuevoEstado,
      oc_aprobada_por: actorEmail,
      oc_aprobada_en: nowIso,
      // Si se indicó destino, lo guardamos; si no, conservamos el que ya tuviera la orden.
      ...(destino ? { almacen_destino: destino } : {}),
      // El evento es el estado al que va (`confirmada_metodo`, `confirmada_por_recibir`,
      // `confirmada_cuenta_abierta`). Antes se le anteponía otro "confirmada_" y salía
      // "confirmada_confirmada_metodo", que la línea de tiempo no sabía traducir.
      historial: appendHistorial(o, nuevoEstado, actorEmail, { oc_codigo: o.oc_codigo, almacen_destino: destino, condicion: o.condiciones_pago }),
    };
    const { error } = await supabase.from(TABLE).update(patch).eq('id', o.id);
    if (error) throw error;
    // Sellar el vencimiento significa fijar la fecha base en la OFERTA aceptada
    // (aquí vive el bloque `credito` en GT), no en `ordenes`.
    if (fichaConfirmada !== undefined) {
      const { error: eFicha } = await supabase.from('ofertas_proveedor')
        .update({ ficha: fichaConfirmada }).eq('orden_id', o.id).eq('estado', 'aceptada');
      if (eFicha) throw eFicha;
    }
  }
  return elegibles.length;
}

/**
 * Actualiza los términos de vencimiento / recepción de una orden a crédito (`ficha.credito`),
 * incluso cuando ya está en `cuenta_abierta`, sin reabrir la confirmación del Gerente.
 * Equivale al `actualizarCondicionCreditoOrden` de la versión que usa `oferta_detalle`.
 */
export async function actualizarCondicionCreditoOrden(
  o: Orden,
  credito: CreditoDetalle | null,
  actorEmail: string,
): Promise<Orden> {
  const baseFecha = o.oc_aprobada_en ?? o.oc_creada_en ?? new Date().toISOString();
  const crNorm = normalizarCreditoDetalle(credito, baseFecha);
  const fichaActual = leerFichaCredito(o);
  const fichaNueva: FichaOferta | null = crNorm
    ? { ...(fichaActual ?? {}), credito: crNorm }
    : sinCredito(fichaActual);
  const patch = {
    historial: appendHistorial(o, 'orden_modificada', actorEmail, {
      motivo: crNorm
        ? `Condición de crédito: ${crNorm.primero_recibe ? 'Primero recibe y luego paga' : ''}${crNorm.dias ? `${crNorm.primero_recibe ? ' · ' : ''}Vence en ${crNorm.dias} día(s)` : ''}${crNorm.fecha_vencimiento ? ` · Fecha vigente hasta ${crNorm.fecha_vencimiento}` : ''}`
        : 'Condición de crédito limpiada',
    }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw error;
  // La oferta aceptada es la fuente de la ficha: se mantiene alineada.
  const { error: eFicha } = await supabase.from('ofertas_proveedor').update({ ficha: fichaNueva ?? null })
    .eq('orden_id', o.id).eq('estado', 'aceptada');
  if (eFicha) throw eFicha;
  return data as Orden;
}

/**
 * Indica el método de pago de una OC confirmada (multipago) y la ENVÍA A PAGAR:
 * `confirmada_metodo` → `oc_aprobada` (Confirmada pagar). Aparece en Tesorería.
 */
/** Catálogo de métodos de pago. `sinComprobante` = no exige comprobante (efectivo). */
export const METODOS_PAGO: { value: string; label: string; sinComprobante?: boolean }[] = [
  { value: 'divisas_efectivo', label: 'Divisas en efectivo', sinComprobante: true },
  { value: 'efectivo_bs', label: 'Efectivo (Bs)', sinComprobante: true },
  { value: 'transferencia', label: 'Transferencia' },
  { value: 'pago_movil', label: 'Pago móvil' },
  { value: 'binance_usdt', label: 'Binance / USDT' },
  { value: 'zelle', label: 'Zelle' },
  { value: 'otro', label: 'Otro' },
];
export function labelMetodoPago(v?: string | null): string {
  return METODOS_PAGO.find((m) => m.value === v)?.label ?? (v ?? '—');
}
/** true si TODAS las patas son en efectivo (no requieren comprobante). */
export function pagoSinComprobante(metodos?: PagoMetodo[] | null): boolean {
  const list = metodos ?? [];
  if (!list.length) return false;
  return list.every((m) => METODOS_PAGO.find((x) => x.value === m.metodo)?.sinComprobante);
}

export async function indicarMetodoPago(
  o: Orden,
  metodos: PagoMetodo[],
  actorEmail: string,
  soporte?: {
    comprobanteTipo: 'nota_entrega' | 'factura';
    retencionModo?: 'se_paga_despues' | 'completo_reembolso' | null;
    /** Nuevo flujo: retener antes de pagar (Retenciones primero) o después (Tesorería primero). */
    retencionMomento?: RetencionMomento | null;
    conIva?: boolean; ivaPct?: number; ivaMonto?: number;
    /** 05/11/2026: los precios ya traen el IVA (se guarda, no suma). */
    ivaIncluido?: boolean;
    conIgtf?: boolean; igtfPct?: number; igtfMonto?: number;
    conDescuento?: boolean; descuentoMonto?: number;
    /** Número de administración del proveedor (lo ven Retenciones y Tesorería). */
    numeroAdministracion?: string | null;
    /** Retenciones por tipo (03/11/2026): solo con factura y «¿cuándo se retiene?» marcado.
     *  NO tocan `total`: neto = total − retenciones (ver retencionesCompras.ts). */
    retenciones?: RetencionesCompras | null;
    /** 04/11/2026: quién entrega la OC pagada (Delivery / Carga pesada / el proveedor a domicilio). */
    modalidadEntrega?: ModalidadEntrega | null;
    /** 08/11/2026: en qué moneda se paga cada impuesto (IVA, IGTF, ISLR, ISAE). Los «Bs»
     *  salen solo en Tesorería, no en el WhatsApp. Ver impuestosMoneda.ts. */
    impuestosMoneda?: Partial<Record<ImpuestoPago, MonedaImpuesto>> | null;
  },
  /** Imagen del pago (ej. QR de Binance/CR20) que verá Tesorería. `undefined` = no tocar;
   *  `null` = quitar la existente; string = nuevo path en el bucket `op-imagenes`. */
  imagenPath?: string | null,
): Promise<Orden> {
  // Flujo normal: confirmada_metodo → oc_aprobada. Contra entrega: tras recibir
  // (recibida) se indica el método para pagar SOLO lo recibido → oc_aprobada.
  const esContraEntregaRecibida = o.estado === 'recibida' && o.condiciones_pago === 'contra_entrega';
  // Re-indicación: la OC ya está "Confirmada pagar" (oc_aprobada) pero todavía NO se
  // pagó en Tesorería → se permite CAMBIAR el método de pago. Queda en el mismo estado.
  const esReindicar = o.estado === 'oc_aprobada';
  if (o.estado !== 'confirmada_metodo' && !esContraEntregaRecibida && !esReindicar)
    throw new Error('La OC debe estar en "Confirmada (indicar método de pago)" o "Confirmada pagar".');
  const errIslr = errorIslrObligatorio(o, {
    factura: soporte?.comprobanteTipo === 'factura',
    momento: soporte?.retencionMomento,
    montoIslr: soporte?.retenciones?.islr.monto,
  });
  if (errIslr) throw new Error(errIslr);
  // El monto lo define Tesorería al pagar; aquí solo se registran método(s), moneda(s)
  // y los datos del proveedor para pagarle (pago móvil / transferencia / zelle / binance).
  const limpios = (metodos ?? [])
    .map((m) => ({
      metodo: m.metodo,
      moneda: m.moneda,
      monto: Math.round((Number(m.monto) || 0) * 100) / 100,
      ...(m.datos && Object.keys(m.datos).length ? { datos: m.datos } : {}),
    }))
    .filter((m) => m.metodo && m.moneda);
  if (!limpios.length) throw new Error('Indica al menos un método de pago.');
  // Teléfono de administración del proveedor: OBLIGATORIO (la actividad económica no).
  const numeroAdministracion = (soporte?.numeroAdministracion ?? '').replace(/\D/g, '');
  if (numeroAdministracion.length < 7) throw new Error('Coloca el número de administración del proveedor (teléfono, al menos 7 dígitos). Es obligatorio.');
  // Soporte: Nota de entrega → directo a Tesorería (como hoy). Factura → además
  // entra a Retenciones (se marca el tipo y el modo de retención). En ambos casos
  // la OC queda "Confirmada pagar" (oc_aprobada) para que Tesorería pague.
  const comprobanteTipo = soporte?.comprobanteTipo ?? null;
  const retencionModo = comprobanteTipo === 'factura' ? (soporte?.retencionModo ?? null) : null;
  const retencionMomento = comprobanteTipo === 'factura' ? (soporte?.retencionMomento ?? null) : null;
  // Pago en divisa/efectivo: si el proveedor ofreció un precio menor en divisa
  // (`total_divisa`) y se paga con un método/moneda en divisa, el monto a pagar (y la
  // cuenta por pagar en Tesorería) usa ese precio con descuento, no el general (BCV).
  const METODOS_DIVISA = ['divisas_efectivo', 'binance_usdt', 'zelle'];
  const totalDivisa = Number(o.total_divisa) || 0;
  const pagaEnDivisa = totalDivisa > 0 && limpios.some(
    (m) => m.moneda === 'USD' || m.moneda === 'USDT' || METODOS_DIVISA.includes(m.metodo),
  );
  // Base NETA: `o.total`/`total_divisa` ya pueden traer IVA/IGTF sumados desde la oferta.
  // Los restamos para no duplicarlos al re-sumar los del método de pago (que llegan
  // precargados desde la oferta y pueden ajustarse aquí). Fuente única: la oferta.
  // El IVA incluido en los precios nunca se sumó: no se resta.
  const ivaPrev = o.iva_aplicado && !o.iva_incluido ? Math.max(0, Number(o.iva_monto) || 0) : 0;
  const igtfPrev = o.igtf_aplicado ? Math.max(0, Number(o.igtf_monto) || 0) : 0;
  const grossBase = pagaEnDivisa ? totalDivisa : (Number(o.total) || 0);
  const baseTotal = Math.max(0, Math.round((grossBase - ivaPrev - igtfPrev) * 100) / 100);
  // IVA: suma al total. El % es de referencia (16 por defecto) y el MONTO manda (se puede
  // indicar por % o a mano), tal cual lo calculó/ajustó la UI. NO depende del comprobante
  // (05/10/2026): con nota de entrega el proveedor también cobra el IVA de su oferta, y
  // Tesorería lo pagaba, pero aquí se borraba el IVA dejando el total con él adentro
  // (OC-2026-0134/0135/0136 y 9 más). Llega precargado desde la oferta.
  const aplicaIva = !!soporte?.conIva;
  const ivaPct = aplicaIva
    ? Math.max(0, Math.min(100, Math.round((Number(soporte?.ivaPct ?? 16) || 0) * 100) / 100))
    : 0;
  const ivaMonto = aplicaIva ? Math.max(0, Math.round((Number(soporte?.ivaMonto ?? 0) || 0) * 100) / 100) : 0;
  const ivaIncluido = aplicaIva && ivaMonto > 0 && (soporte?.ivaIncluido ?? !!o.iva_incluido);
  const ivaSuma = ivaIncluido ? 0 : ivaMonto;
  // IGTF (impuesto a las grandes transacciones financieras): independiente del comprobante
  // (aplica al pagar en divisa). También por % (3 sugerido) o monto manual; suma al total.
  const aplicaIgtf = !!soporte?.conIgtf;
  const igtfPct = aplicaIgtf
    ? Math.max(0, Math.min(100, Math.round((Number(soporte?.igtfPct ?? 3) || 0) * 100) / 100))
    : 0;
  const igtfMonto = aplicaIgtf ? Math.max(0, Math.round((Number(soporte?.igtfMonto ?? 0) || 0) * 100) / 100) : 0;
  // Descuento del método de pago: RESTA del total a pagar (ej. pronto pago). Monto manual.
  // Se acota al total con impuestos para que nunca deje el total en negativo.
  const aplicaDescuento = !!soporte?.conDescuento;
  const descuentoMonto = aplicaDescuento
    ? Math.min(
        Math.max(0, Math.round((Number(soporte?.descuentoMonto ?? 0) || 0) * 100) / 100),
        Math.round((baseTotal + ivaSuma + igtfMonto) * 100) / 100,
      )
    : 0;
  const totalFinal = Math.max(0, Math.round((baseTotal + ivaSuma + igtfMonto - descuentoMonto) * 100) / 100);
  // Retenciones por tipo (03/11/2026): solo con factura y con «¿cuándo se retiene?» marcado;
  // si no, se limpian. El total NO cambia (sigue siendo el de la factura): el neto a pagar
  // es total − retenciones y Tesorería lo precarga cuando se retiene ANTES de pagar.
  const retencionesCompras = comprobanteTipo === 'factura' && retencionMomento
    ? normalizarRetencionesCompras(soporte?.retenciones, totalFinal)
    : null;
  // Moneda de pago de los impuestos (08/11/2026): solo se guardan los que van en Bs y
  // siguen activos en la OC. La columna se manda solo si hay algo en Bs o hay que limpiar
  // un valor previo: así la OC se sigue enviando aunque falte aplicar la migración.
  const activosImp: ImpuestoPago[] = [
    ...(aplicaIva && ivaMonto > 0 ? ['iva' as const] : []),
    ...(aplicaIgtf && igtfMonto > 0 ? ['igtf' as const] : []),
  ];
  if (retencionesCompras) {
    for (const t of IMPUESTOS_PAGO) if (retencionesCompras[t].monto > 0 && !activosImp.includes(t)) activosImp.push(t);
  }
  const impuestosMoneda = normalizarImpuestosMoneda(soporte?.impuestosMoneda, activosImp);
  const mandarImpuestosMoneda = impuestosMoneda !== null || o.impuestos_moneda != null;
  const patch = {
    estado: 'oc_aprobada' as EstadoOrden,
    metodo_pago: limpios,
    ...(mandarImpuestosMoneda ? { impuestos_moneda: impuestosMoneda } : {}),
    metodo_pago_por: actorEmail,
    metodo_pago_en: new Date().toISOString(),
    // Imagen del pago (QR): undefined = no tocar; null = quitar; string = nuevo path.
    ...(imagenPath !== undefined ? { metodo_pago_imagen_path: imagenPath } : {}),
    comprobante_tipo: comprobanteTipo,
    retencion_modo: retencionModo,
    retencion_momento: retencionMomento,
    numero_administracion: numeroAdministracion,
    ...(soporte?.modalidadEntrega !== undefined ? { modalidad_entrega: soporte.modalidadEntrega } : {}),
    iva_aplicado: aplicaIva,
    iva_pct: ivaPct,
    iva_monto: aplicaIva ? ivaMonto : null,
    iva_incluido: ivaIncluido,
    igtf_aplicado: aplicaIgtf,
    igtf_pct: igtfPct,
    igtf_monto: aplicaIgtf ? igtfMonto : null,
    descuento_pago_aplicado: aplicaDescuento,
    descuento_pago_monto: aplicaDescuento ? descuentoMonto : null,
    pago_en_divisa: pagaEnDivisa,
    // El `total` SIEMPRE se reescribe con base + IVA + IGTF − descuento: si solo se escribiera
    // al aplicar algo, quitar un impuesto dejaba el total viejo con el impuesto adentro.
    total: totalFinal,
    ...columnasRetencionesCompras(retencionesCompras && retencionesCompras.total > 0 ? retencionesCompras : null),
    historial: appendHistorial(o, 'metodo_pago', actorEmail, { metodos: limpios, comprobante: comprobanteTipo, retencion_modo: retencionModo, retencion_momento: retencionMomento, ...(retencionesCompras && retencionesCompras.total > 0 ? { retenciones_compras: retencionesCompras } : {}), iva_aplicado: aplicaIva, iva_pct: ivaPct, iva_monto: ivaMonto, igtf_aplicado: aplicaIgtf, igtf_pct: igtfPct, igtf_monto: igtfMonto, descuento_pago_aplicado: aplicaDescuento, descuento_pago_monto: descuentoMonto, pago_en_divisa: pagaEnDivisa, ...(impuestosMoneda ? { impuestos_moneda: impuestosMoneda } : {}) }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) {
    if (mandarImpuestosMoneda && /impuestos_moneda/i.test(error.message ?? '')) {
      throw new Error('Falta aplicar en la base la migración «2026-11-08-impuestos-moneda.sql» para guardar los impuestos en Bs. Deja los impuestos en $ o pide que la apliquen.');
    }
    throw error;
  }

  // Guardar/actualizar los datos de pago del proveedor para reutilizarlos en próximas compras.
  if (o.proveedor_id) {
    for (const m of limpios) {
      if (requiereDatos(m.metodo) && 'datos' in m && m.datos) {
        try { await guardarDatosPago(o.proveedor_id, m.metodo, m.datos as DatosPago, actorEmail); } catch { /* no bloquea el flujo */ }
      }
    }
  }
  return data as Orden;
}

/**
 * 09/11/2026 · Crédito (cuenta abierta, en Compras y en Servicios): se indica con qué método
 * se le paga al proveedor —y sus datos— SIN sacarla del crédito: no cambia el estado ni el
 * total (los abonos se siguen registrando en Tesorería). Sale en el WhatsApp de la orden.
 */
export async function indicarMetodoPagoCredito(
  o: Orden, metodos: PagoMetodo[], actorEmail: string, numeroAdministracion?: string | null,
): Promise<Orden> {
  if (o.estado !== 'cuenta_abierta') throw new Error('Solo se indica así el método de pago de una orden a crédito (cuenta abierta).');
  const limpios = (metodos ?? [])
    .map((m) => ({
      metodo: m.metodo, moneda: m.moneda, monto: Math.round((Number(m.monto) || 0) * 100) / 100,
      ...(m.datos && Object.keys(m.datos).length ? { datos: m.datos } : {}),
    }))
    .filter((m) => m.metodo && m.moneda);
  if (!limpios.length) throw new Error('Indica al menos un método de pago.');
  const adm = (numeroAdministracion ?? '').replace(/\D/g, '');
  const { data, error } = await supabase.from(TABLE).update({
    metodo_pago: limpios,
    metodo_pago_por: actorEmail,
    metodo_pago_en: new Date().toISOString(),
    ...(adm.length >= 7 ? { numero_administracion: adm } : {}),
    historial: appendHistorial(o, 'metodo_pago', actorEmail, { metodos: limpios, credito: true }),
  }).eq('id', o.id).eq('estado', 'cuenta_abierta').select('*');
  if (error) throw error;
  const r = (data ?? [])[0] as Orden | undefined;
  if (!r) throw new Error('La orden ya no está a crédito (se saldó o cambió). Recarga.');
  if (o.proveedor_id) {
    for (const m of limpios) {
      if (requiereDatos(m.metodo) && 'datos' in m && m.datos) {
        try { await guardarDatosPago(o.proveedor_id, m.metodo, m.datos as DatosPago, actorEmail); } catch { /* no bloquea */ }
      }
    }
  }
  return r;
}

export async function rechazarOrden(
  o: Orden,
  actorEmail: string,
  motivo: string
): Promise<Orden> {
  if (o.estado !== 'pendiente') throw new Error('Solo se rechazan órdenes pendientes');
  if (!motivo.trim()) throw new Error('Debes indicar un motivo');
  const patch = {
    estado: 'rechazada' as EstadoOrden,
    rechazada_por: actorEmail,
    rechazada_en: new Date().toISOString(),
    motivo_rechazo: motivo,
    historial: appendHistorial(o, 'rechazada', actorEmail, { motivo }),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw error;
  await eliminarOrdenesMaquinariaDeSolicitudServicio(o).catch(() => undefined);
  return data as Orden;
}

/**
 * Genera el siguiente código OC-YYYY-#### con un correlativo ATÓMICO en la base
 * (función `next_correlativo`): nunca retrocede ni reutiliza, aunque se cancelen o
 * borren OCs, y es seguro entre varios usuarios a la vez (sin colisiones de número).
 */
export async function nextOcCodigo(): Promise<string> {
  const year = new Date().getFullYear();
  const { data, error } = await supabase.rpc('next_correlativo', { p_clave: `oc-${year}` });
  if (error) throw error;
  const seq = String(Number(data) || 1).padStart(4, '0');
  return `OC-${year}-${seq}`;
}

/** Siguiente código SS-YYYY-#### (Solicitud de Servicio) con correlativo atómico propio. */
export async function nextCodigoServicio(): Promise<string> {
  const year = new Date().getFullYear();
  const { data, error } = await supabase.rpc('next_correlativo', { p_clave: `ss-${year}` });
  if (error) throw error;
  const seq = String(Number(data) || 1).padStart(4, '0');
  return `SS-${year}-${seq}`;
}

/** Siguiente código CS-YYYY-#### (Control de Servicio, equivalente a la OC para servicios). */
export async function nextCsCodigo(): Promise<string> {
  const year = new Date().getFullYear();
  const { data, error } = await supabase.rpc('next_correlativo', { p_clave: `cs-${year}` });
  if (error) throw error;
  const seq = String(Number(data) || 1).padStart(4, '0');
  return `CS-${year}-${seq}`;
}

/** Lista las OPs aprobadas de un proveedor (excluyendo opcionalmente una específica). */
export async function listAprobadasDeProveedor(proveedorId: string, exceptOrdenId?: string): Promise<Orden[]> {
  let q = supabase
    .from(TABLE)
    .select('*')
    .eq('estado', 'aprobada')
    .eq('proveedor_id', proveedorId);
  if (exceptOrdenId) q = q.neq('id', exceptOrdenId);
  const { data, error } = await q.order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Orden[];
}

/**
 * Emite UNA orden de compra consolidando varias OPs aprobadas del mismo proveedor.
 * Todas reciben el mismo oc_codigo y pasan a estado 'oc_emitida'.
 */
export async function emitirOrdenCompraGrupo(
  ordenes: Orden[],
  actorEmail: string,
  documentos: string[] = [],
): Promise<{ ocCodigo: string; cantidad: number }> {
  if (!ordenes.length) throw new Error('No hay órdenes para emitir');
  const proveedorId = ordenes[0].proveedor_id;
  if (!proveedorId) throw new Error('La orden no tiene proveedor adjudicado');
  for (const o of ordenes) {
    if (o.estado !== 'aprobada')
      throw new Error(`La orden ${o.codigo} no está aprobada (estado: ${o.estado})`);
    if (o.proveedor_id !== proveedorId)
      throw new Error(`Las órdenes deben tener el mismo proveedor`);
  }

  const ocCodigo = await nextOcCodigo();
  const nowIso = new Date().toISOString();

  // Actualizar cada orden individualmente para preservar su historial.
  for (const o of ordenes) {
    const patch = {
      estado: 'oc_emitida' as EstadoOrden,
      oc_codigo: ocCodigo,
      oc_emitida_por: actorEmail,
      oc_emitida_en: nowIso,
      historial: appendHistorial(o, 'oc_emitida', actorEmail, {
        oc_codigo: ocCodigo,
        consolidada_con: ordenes.filter((x) => x.id !== o.id).map((x) => x.codigo),
        ...(documentos.length ? { documentos } : {}),
      }),
    };
    const { error } = await supabase.from(TABLE).update(patch).eq('id', o.id);
    if (error) throw error;
  }

  return { ocCodigo, cantidad: ordenes.length };
}

/**
 * Emite la orden de compra formal a partir de una orden aprobada.
 * Genera un código OC-YYYY-#### único, cambia estado a 'oc_emitida' y
 * registra timestamp + actor.
 */
export async function emitirOrdenCompra(o: Orden, actorEmail: string): Promise<Orden> {
  if (o.estado !== 'aprobada') throw new Error('Solo se emite OC sobre órdenes aprobadas');
  if (!o.proveedor_id) throw new Error('La orden no tiene proveedor adjudicado');
  const ocCodigo = o.oc_codigo ?? (o.tipo === 'servicio' ? await nextCsCodigo() : await nextOcCodigo());
  const patch = {
    estado: 'oc_emitida' as EstadoOrden,
    oc_codigo: ocCodigo,
    oc_emitida_por: actorEmail,
    oc_emitida_en: new Date().toISOString(),
    historial: appendHistorial(o, 'oc_emitida', actorEmail, { oc_codigo: ocCodigo }),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw error;
  return data as Orden;
}

/* ───────── Pago de la OC desde Tesorería (oc_aprobada → pagada) ───────── */

/**
 * Corre una promesa con tope de tiempo. Si se pasa, RECHAZA (no cuelga). Se usa para
 * la subida del comprobante en el pago de OC: como el pago ya cometió el egreso y el
 * cierre de la OC ANTES de subir el adjunto (best-effort), una subida colgada NO debe
 * congelar el modal para siempre. Al vencer, el pago igual queda y el comprobante se
 * puede recargar desde el detalle de la OC.
 */
function conTimeout<T>(p: PromiseLike<T>, ms: number, msg: string): Promise<T> {
  return Promise.race([
    Promise.resolve(p),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(msg)), ms)),
  ]);
}
const SUBIDA_ADJUNTO_TIMEOUT_MS = 45000;

async function subirAdjuntoOc(ordenId: string, file: File, tipo: 'factura' | 'retencion'): Promise<string> {
  const safe = file.name.replace(/[^\w.-]+/g, '_');
  const path = `${ordenId}/${tipo}-${safe}`;
  const { error } = await conTimeout(
    supabase.storage.from(BUCKET_OC).upload(path, file, {
      upsert: true, contentType: file.type || 'application/pdf',
    }),
    SUBIDA_ADJUNTO_TIMEOUT_MS,
    `La subida del comprobante tardó demasiado (> ${SUBIDA_ADJUNTO_TIMEOUT_MS / 1000}s).`,
  );
  if (error) throw error;
  return path;
}

/** Tope de comprobantes que admite un pago. Se valida aquí y también en la base. */
export const MAX_COMPROBANTES_PAGO = 6;

/**
 * Sube los comprobantes de un pago (hasta MAX_COMPROBANTES_PAGO) y devuelve la lista
 * en el mismo orden. El PRIMERO conserva la ruta histórica `factura-…`, para que el
 * detalle del movimiento, el PDF de la OC y el histórico sigan encontrándolo donde
 * siempre estuvo; los demás van numerados. Si uno falla, se devuelven los que sí
 * subieron: mejor tener cinco capturas que ninguna.
 */
async function subirComprobantesOc(ordenId: string, files: File[]): Promise<{ path: string; nombre: string }[]> {
  const out: { path: string; nombre: string }[] = [];
  const tanda = files.slice(0, MAX_COMPROBANTES_PAGO);
  for (let i = 0; i < tanda.length; i++) {
    const file = tanda[i];
    // Ojo con la \ de \w: sin ella el nombre del archivo perdía todas las letras.
    const safe = file.name.replace(/[^\w.-]+/g, '_');
    const path = `${ordenId}/${i === 0 ? 'factura' : `factura-${i + 1}`}-${safe}`;
    const { error } = await conTimeout(
      supabase.storage.from(BUCKET_OC).upload(path, file, { upsert: true, contentType: file.type || 'application/pdf' }),
      SUBIDA_ADJUNTO_TIMEOUT_MS,
      `La subida del comprobante ${i + 1} tardó demasiado (> ${SUBIDA_ADJUNTO_TIMEOUT_MS / 1000}s).`,
    );
    if (error) break;
    out.push({ path, nombre: file.name });
  }
  return out;
}

/** Los archivos del pago: la lista nueva si vino, si no el único de siempre. */
function comprobantesDelPago(comprobantes?: File[] | null, factura?: File | null): File[] {
  const lista = (comprobantes ?? []).filter(Boolean);
  if (lista.length) return lista.slice(0, MAX_COMPROBANTES_PAGO);
  return factura ? [factura] : [];
}

export async function urlAdjuntoOc(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET_OC).createSignedUrl(path, 60 * 10);
  if (error) throw error;
  return data.signedUrl;
}

/** Adjunta la factura del proveedor al finalizar la OC (bucket compras-oc). */
export async function adjuntarFacturaRecepcion(ordenId: string, file: File): Promise<void> {
  const safe = file.name.replace(/[^\w.-]+/g, '_');
  const path = `${ordenId}/factura-recepcion-${safe}`;
  const { error: upErr } = await supabase.storage.from(BUCKET_OC).upload(path, file, {
    upsert: true, contentType: file.type || 'application/pdf',
  });
  if (upErr) throw upErr;
  const { error } = await supabase.from(TABLE)
    .update({ factura_recepcion_path: path, factura_recepcion_nombre: file.name })
    .eq('id', ordenId);
  if (error) throw error;
}

export interface OrdenPorPagar {
  orden: Orden;
  proveedorNombre: string;
  /** Datos completos del proveedor de la OC (RIF, teléfono, dirección…) para mostrarlos
   *  en Tesorería sin tener que ir al directorio. Null si la OC no tiene proveedor. */
  proveedor: Proveedor | null;
  /** Contra entrega = se paga solo lo recibido. */
  esContraEntrega: boolean;
  /** Monto sugerido a pagar (lo recibido en contra entrega, el total en el resto).
   *  11/11/2026: si Compras marcó «retener ANTES de pagar» con sus retenciones, es el NETO. */
  montoAPagar: number;
  /** Lo que vale la factura antes de la retención de Compras (= montoAPagar si no hay). */
  montoBruto: number;
  /** Retención que Compras indicó para restar ANTES de pagar (moneda de la OC); 0 si no hay. */
  retencionAntes: number;
  /** true = aprobada por el GG pero Compras aún no indicó el método de pago
   *  (estado `confirmada_metodo`). Tesorería la ve y conoce el monto, pero aún
   *  no puede pagar: espera que Compras indique el método. */
  esperandoMetodo: boolean;
}

/**
 * 11/11/2026 · La retención que Compras cargó en el método de pago con «retener ANTES de
 * pagar» (IVA/ISLR/ISAE/IGTF) se resta de lo que paga Tesorería: el WhatsApp ya decía
 * «Neto a pagar» pero Tesorería y el tablero seguían en el total de la factura. Si ya se
 * pagó con otra retención (retencion_aplicada) no se vuelve a restar.
 */
export function retencionAntesDePagar(
  o: Pick<Orden, 'comprobante_tipo' | 'retencion_momento' | 'total' | 'condiciones_pago' | 'retencion_aplicada'> & CamposRetencionesCompras,
  montoBruto: number,
): number {
  if (o.condiciones_pago === 'credito' || o.retencion_aplicada) return 0;
  const ret = leerRetencionesCompras(o);
  if (!ret || ret.momento !== 'antes_de_pagar') return 0;
  return ret.total < montoBruto ? ret.total : 0;
}

function mapPorPagar(orden: Orden, pm: Map<string, Proveedor>): OrdenPorPagar {
  const esContraEntrega = orden.condiciones_pago === 'contra_entrega';
  const montoBruto = esContraEntrega && orden.recibido_total != null ? Number(orden.recibido_total) : Number(orden.total);
  const proveedor = (orden.proveedor_id && pm.get(orden.proveedor_id)) || null;
  const retencionAntes = retencionAntesDePagar(orden, montoBruto);
  return {
    orden,
    proveedor,
    proveedorNombre: proveedor?.razon_social || '—',
    esContraEntrega,
    montoAPagar: netoAPagarCompras(montoBruto, retencionAntes),
    montoBruto,
    retencionAntes,
    esperandoMetodo: orden.estado === 'confirmada_metodo',
  };
}

/** Lista las OC pendientes de pago en Tesorería desde que las aprueba el Gerente General.
 *  Incluye:
 *   · `confirmada_metodo` → aprobada por el GG, Compras aún no indica el método
 *     (Tesorería ya la ve y conoce el monto, pero no puede pagar todavía).
 *   · `oc_aprobada`       → método indicado por Compras → lista para pagar.
 *  Las de crédito NO aparecen: se saldan por abonos. */
/**
 * Auto-repara "pagos huérfanos": OC que YA tienen un egreso de pago (movimiento
 * `pago_oc` casado en el Libro Mayor) pero quedaron en 'oc_aprobada'/'confirmada_metodo'
 * porque el cierre de la orden no se completó (caída de red o fallo justo después del
 * egreso). Las lleva a 'pagada' para que no sigan apareciendo en "pendientes por pagar"
 * con la caja ya descontada. Es idempotente: se ejecuta al listar las OC por pagar.
 *
 * Seguro: los movimientos `pago_oc` solo los crea el pago de una OC (que en el mismo
 * paso deja la orden en 'pagada'). Un abono a crédito usa la misma categoría pero sobre
 * órdenes en 'cuenta_abierta', que NO entran aquí. Por eso, un `pago_oc` casado a una OC
 * todavía en aprobada/confirmada = pago que no terminó de cerrar → corresponde 'pagada'.
 */
export async function reconciliarPagosOcHuerfanos(): Promise<number> {
  const { data: os } = await supabase.from(TABLE).select('*')
    .in('estado', ['confirmada_metodo', 'oc_aprobada']);
  const ordenes = (os ?? []) as Orden[];
  if (!ordenes.length) return 0;
  const ids = ordenes.map((o) => o.id);
  const { data: movs } = await supabase.from('movimientos_caja')
    .select('id, caja_id, ref_orden_id, actor, at, tipo, categoria, monto')
    .in('categoria', ['pago_oc', 'reverso'])
    .in('ref_orden_id', ids)
    .order('at', { ascending: false });
  // Si un intento fallido se revirtió (suma de reversos >= suma de pago_oc), NO reconciliar como pagada.
  const netoPorOrden = new Map<string, number>();
  const porOrden = new Map<string, { id: string; caja_id: string; actor: string | null; at: string }>();
  for (const m of (movs ?? []) as Array<{ id: string; caja_id: string; ref_orden_id: string; actor: string | null; at: string; tipo: string; categoria: string; monto: number }>) {
    if (!m.ref_orden_id) continue;
    const val = Number(m.monto) || 0;
    const signo = m.categoria === 'pago_oc' && m.tipo === 'salida' ? val : m.categoria === 'reverso' && m.tipo === 'ingreso' ? -val : 0;
    netoPorOrden.set(m.ref_orden_id, (netoPorOrden.get(m.ref_orden_id) ?? 0) + signo);
    if (m.categoria === 'pago_oc' && m.tipo === 'salida' && !porOrden.has(m.ref_orden_id)) {
      porOrden.set(m.ref_orden_id, { id: m.id, caja_id: m.caja_id, actor: m.actor, at: m.at });
    }
  }
  let reparadas = 0;
  for (const o of ordenes) {
    const mov = porOrden.get(o.id);
    if (!mov || (netoPorOrden.get(o.id) ?? 0) <= 0.01) continue;
    const patch = {
      estado: 'pagada' as EstadoOrden,
      pagada_por: mov.actor ?? o.oc_aprobada_por ?? null,
      pagada_en: mov.at,
      caja_id: mov.caja_id,
      caja_mov_id: mov.id,
      ...(o.comprobante_tipo === 'factura' ? { retencion_pagada: true, retencion_pagada_en: mov.at } : {}),
      historial: appendHistorial(o, 'pagada', mov.actor ?? 'sistema', {
        conciliado: true, motivo: 'pago detectado en caja; cierre de OC reconciliado', caja_mov_id: mov.id,
      }),
    };
    const { error } = await supabase.from(TABLE).update(patch).eq('id', o.id).eq('estado', o.estado);
    if (!error) reparadas += 1;
  }
  return reparadas;
}

/** Estados del reporte «Compras por estado» (solo cuentas a crédito y pendientes por pagar). */
export const ESTADOS_REPORTE_COMPRAS: readonly EstadoOrden[] = [
  'cuenta_abierta', 'oc_aprobada',
];

/**
 * OC de los cuatro estados del reporte «Compras por estado», en una sola consulta.
 * No trae proveedores ni dispara la reconciliación de pagos: el reporte no los usa.
 */
export async function listOrdenesReporteCompras(): Promise<Orden[]> {
  const filas = await todasLasFilas<Orden>((d, h) => supabase
    .from(TABLE)
    .select('*')
    .in('estado', [...ESTADOS_REPORTE_COMPRAS])
    .order('created_at', { ascending: true })
    .order('id')
    .range(d, h));
  return adjuntarFichaCredito(filas);
}

/**
 * Lo que el «Cierre diario» cuenta: todas las órdenes, pero SOLO las columnas que
 * hacen falta (estado, fechas y analista), sin ítems ni historial, que pesan.
 */
export async function listOrdenesCierreDiario(): Promise<FilaCierre[]> {
  return todasLasFilas<FilaCierre>((d, h) => supabase
    .from(TABLE)
    .select('id, estado, created_at, op_padre_id, oc_creada_en, oc_aprobada_en, aprobada_en, pagada_en, finalizada_en, finalizada_por, oc_creada_por, oc_emitida_por, oc_codigo, codigo, proveedor_id, total, condiciones_pago, recibido_total, tipo, recibida_en, retiro_confirmado_en, modalidad_entrega')
    .order('created_at', { ascending: true })
    .order('id')
    .range(d, h));
}

/**
 * Nombres de los proveedores (id → razón social) para el detalle de «Órdenes por pagar»
 * del «Cierre diario». Solo dos columnas.
 */
export async function listNombresProveedoresCierreDiario(): Promise<Map<string, string>> {
  const filas = await todasLasFilas<{ id: string; razon_social: string | null }>((d, h) => supabase
    .from('proveedores')
    .select('id, razon_social')
    .order('id')
    .range(d, h));
  return new Map(filas.map((p) => [p.id, p.razon_social ?? '']));
}

/**
 * Cotizaciones registradas para el «Cierre diario»: quién la cargó y cuándo.
 */
export async function listCotizacionesCierreDiario(): Promise<FilaCotizacionCierre[]> {
  return todasLasFilas<FilaCotizacionCierre>((d, h) => supabase
    .from('ofertas_proveedor')
    .select('registrada_por_email, registrada_en')
    .order('registrada_en', { ascending: true })
    .range(d, h));
}

/** Última vez (ms) que esta sesión corrió la reconciliación de pagos huérfanos de OC. */
let ultimaReconciliacionOc = 0;
/** Cada cuánto, como máximo, se vuelve a reconciliar al listar (ver `listOrdenesPorPagar`). */
const RECONCILIAR_CADA_MS = 5 * 60_000;

// La retención es OPCIONAL (01/11/2026): la OC llega a Tesorería y se paga igual, retenga
// Retenciones o no. `retencion_momento` queda solo como dato informativo (hasta el 31/10 un
// filtro frenaba aquí las «antes de pagar» hasta finalizar la retención, y la base también).

export async function listOrdenesPorPagar(): Promise<OrdenPorPagar[]> {
  // Antes de listar, reconciliamos pagos huérfanos (caja descontada pero OC sin cerrar)
  // para que no aparezcan como pendientes cuando ya se pagaron. Best-effort.
  //
  // Una vez cada 5 min por sesión, no en cada listado: Tesorería lista con cada evento
  // de tiempo real, y la reconciliación lee las OC enteras y la caja (y a veces escribe,
  // lo que dispara otro evento). Un pago huérfano es un accidente raro (corte de red
  // justo después del egreso); esperarlo hasta 5 min no cambia nada.
  if (Date.now() - ultimaReconciliacionOc >= RECONCILIAR_CADA_MS) {
    ultimaReconciliacionOc = Date.now();
    await reconciliarPagosOcHuerfanos().catch(() => 0);
  }
  const [{ data: os, error }, { data: provs }] = await Promise.all([
    supabase.from(TABLE).select('*').eq('estado', 'oc_aprobada')
      .order('oc_aprobada_en', { ascending: true }),
    supabase.from('proveedores').select('*'),
  ]);
  if (error) throw error;
  const pm = new Map((provs ?? []).map((p) => [(p as Proveedor).id, p as Proveedor]));
  const filas = (os ?? [])
    .filter((r) => Array.isArray((r as Orden).metodo_pago) && ((r as Orden).metodo_pago?.length ?? 0) > 0)
    .map((r) => mapPorPagar(r as Orden, pm));
  return adjuntarFichaCredito(filas);
}

/** Resumen LIVIANO (solo conteos, sin writes) de lo pendiente por pagar, para el
 *  badge en Compras. Suma OC/CS listas con método cargado + compras y servicios
 *  directos por pagar; `credito` = OC con cuenta abierta. Seguro para realtime
 *  (no dispara la reconciliación de pagos huérfanos, que sí corre al abrir el PDF). */
export async function resumenPendientesPorPagar(): Promise<{ porPagar: number; credito: number }> {
  const head = { count: 'exact' as const, head: true };
  const [oc, cd, sd, cr] = await Promise.all([
    supabase.from(TABLE).select('id', head).eq('estado', 'oc_aprobada'),
    supabase.from('compras_directas').select('id', head).eq('estado', 'por_pagar'),
    supabase.from('servicios_directos').select('id', head).eq('estado', 'por_pagar'),
    supabase.from(TABLE).select('id', head).eq('estado', 'cuenta_abierta'),
  ]);
  return {
    porPagar: (oc.count ?? 0) + (cd.count ?? 0) + (sd.count ?? 0),
    credito: cr.count ?? 0,
  };
}

/**
 * Cuántas OC a crédito siguen debiendo dinero (total − abonado > 0). Solo el CONTEO:
 * trae dos columnas y no toca el directorio de proveedores.
 *
 * Existe para el badge de Tesorería, que antes usaba listOrdenesEnCredito() y por
 * un número bajaba las órdenes enteras MÁS los 168 proveedores en cada recarga
 * (y Tesorería recarga con cada evento de tiempo real).
 */
export async function contarCreditosPendientes(): Promise<number> {
  const { data, error } = await supabase.from(TABLE)
    .select('total, abonado_total').eq('estado', 'cuenta_abierta');
  if (error) throw error;
  return (data ?? [])
    .filter((o) => (Number((o as Orden).total) || 0) - (Number((o as Orden).abonado_total) || 0) > 0.01)
    .length;
}

/** Lista las OC a crédito con cuenta abierta (para la vista de crédito + abonos). */
export async function listOrdenesEnCredito(): Promise<OrdenPorPagar[]> {
  const [{ data: os, error }, { data: provs }] = await Promise.all([
    supabase.from(TABLE).select('*').eq('estado', 'cuenta_abierta').order('oc_aprobada_en', { ascending: true }),
    supabase.from('proveedores').select('*'),
  ]);
  if (error) throw error;
  const pm = new Map((provs ?? []).map((p) => [(p as Proveedor).id, p as Proveedor]));
  const filas = (os ?? []).map((r) => mapPorPagar(r as Orden, pm));
  return adjuntarFichaCredito(filas);
}

export interface PagarOcInput {
  orden: Orden;
  cajaId: string;
  monto: number;
  factura?: File | null;
  /** Comprobantes del pago (hasta 6). Si viene, manda sobre `factura`. */
  comprobantes?: File[] | null;
  retencion?: File | null;
  motivoPago?: string | null;
  seriales?: string[] | null;   // seriales de billetes (USD físico)
  // Opcional: anclar el pago a un GASTO (categoría → subcategoría del catálogo).
  gastoCategoria?: string | null;
  gastoSubcategoria?: string | null;
  /** Comisión bancaria opcional: egreso EXTRA de la caja, NO suma al total de la OC. */
  comision?: AbonoComision | null;
  /** Retención descontada del total de la factura (moneda de la OC). */
  retencionMonto?: number | null;
  /** La misma retención en bolívares (el comprobante sale en Bs). */
  retencionMontoBs?: number | null;
  /** Tasa (Bs por $) con la que se convirtió la retención. */
  retencionTasa?: number | null;
  /** Lo pagado DE MÁS, en la moneda de la caja: sale en otro egreso «REEMBOLSO DE ORDEN DE COMPRA». */
  reembolsoMonto?: number | null;
  /** El mismo excedente en USD equivalente (para la traza en la orden). */
  reembolsoUsd?: number | null;
  actorEmail: string;
  actorName?: string | null;
}

/** Normaliza la lista de seriales: recorta, descarta vacíos y duplicados. */
function limpiarSeriales(seriales?: string[] | null): string[] {
  const out: string[] = [];
  for (const s of seriales ?? []) {
    const v = String(s ?? '').trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

/** Concepto del egreso de una OC: incluye el motivo de la OP y el del pago. */
function conceptoPagoOc(o: Orden, motivoPago?: string | null, sufijo?: string, seriales?: string[] | null): string {
  const ser = limpiarSeriales(seriales);
  const extra = [
    o.notas?.trim() ? `motivo OP: ${o.notas.trim()}` : '',
    motivoPago?.trim() ? `pago: ${motivoPago.trim()}` : '',
    ser.length ? `billetes: ${ser.join(', ')}` : '',
  ].filter(Boolean).join(' · ');
  return `Pago OC ${o.oc_codigo ?? o.codigo}${extra ? ` · ${extra}` : ''}${sufijo ? ` · ${sufijo}` : ''}`;
}

/**
 * RESERVA ATÓMICA del cierre de pago de una OC. Marca la orden `pagada` en la base SOLO
 * si sigue en su estado esperado (`o.estado`), gracias al `.eq('estado', o.estado)`. Es
 * el candado de idempotencia: si dos llamadas compiten (doble clic, o un reintento tras
 * un error de red / de storage que dejó el primer intento a medias), solo UNA cambia la
 * fila; la otra recibe 0 filas y NO debe cobrar. Se llama ANTES de mover dinero, así el
 * doble clic ya no genera doble egreso. Devuelve true si esta llamada ganó la reserva.
 */
/**
 * El pago YA se hizo (el dinero salió de la caja y la OC quedó pagada) pero el
 * último paso —guardar en la OC los datos del pago— falló. NO es un pago fallido:
 * decirle "No se pudo pagar" al usuario lo lleva a pagar dos veces. El egreso
 * queda igual enlazado a la orden por el disparador `trg_enlazar_pago_oc` de la
 * base (supabase/2026-09-21-pago-oc-enlace-automatico.sql); lo único que puede
 * faltar es el comprobante, que se vuelve a subir desde el detalle de la OC.
 */
export class PagoRegistradoSinDatos extends Error {
  constructor(public readonly ordenId: string, public readonly causa: unknown) {
    super(MENSAJE_PAGO_REGISTRADO_SIN_DATOS);
    this.name = NOMBRE_PAGO_REGISTRADO_SIN_DATOS;
  }
}

/**
 * Escribe los datos del pago en la OC con reintentos. Es el paso que, al fallar,
 * dejaba el pago "a medias": el dinero afuera, la OC pagada y la pantalla diciendo
 * que no se pudo pagar (pasó 23 veces entre el 27/07 y el 21/08/2026).
 */
async function guardarDatosDelPago(ordenId: string, patch: Record<string, unknown>): Promise<Orden | null> {
  let ultimo: unknown = null;
  for (let intento = 1; intento <= 3; intento++) {
    const { data, error } = await supabase.from(TABLE).update(patch).eq('id', ordenId).select('*').single();
    if (!error) return data as Orden;
    ultimo = error;
    if (intento < 3) await new Promise((r) => setTimeout(r, 400 * intento));
  }
  console.error('No se pudieron guardar los datos del pago en la OC', ordenId, ultimo);
  return null;
}

async function reservarCierrePagoOrden(o: Orden, actorEmail: string): Promise<boolean> {
  const { data, error } = await supabase
    .from(TABLE)
    .update({
      estado: 'pagada' as EstadoOrden,
      pagada_por: actorEmail,
      pagada_en: new Date().toISOString(),
      historial: appendHistorial(o, 'pagada', actorEmail, { oc_codigo: o.oc_codigo }),
    })
    .eq('id', o.id)
    .eq('estado', o.estado)
    .select('id');
  if (error) throw error;
  return !!(data && data.length);
}

/**
 * Libera la reserva anterior: devuelve la OC a su estado previo. Se usa cuando el egreso
 * falla DESPUÉS de reservar (p. ej. saldo insuficiente), para que la orden quede tal como
 * estaba y no aparezca «pagada» sin dinero movido.
 */
async function liberarCierrePagoOrden(o: Orden): Promise<void> {
  await supabase
    .from(TABLE)
    .update({
      estado: o.estado,
      pagada_por: o.pagada_por ?? null,
      pagada_en: o.pagada_en ?? null,
      historial: o.historial ?? null,
    })
    .eq('id', o.id)
    .eq('estado', 'pagada');
}

const centavos = (n: unknown) => Math.round((Number(n) || 0) * 100) / 100;

/** Concepto del egreso por lo pagado DE MÁS en una OC. */
function conceptoReembolsoOc(o: Orden, motivoPago?: string | null, sufijo?: string): string {
  const pago = motivoPago?.trim() ? ` · pago: ${motivoPago.trim()}` : '';
  return `REEMBOLSO DE ORDEN DE COMPRA ${o.oc_codigo ?? o.codigo}${pago}${sufijo ? ` · ${sufijo}` : ''}`;
}

/** Texto de la retención para el concepto del pago: dice en Bs, la tasa y lo que se restó. */
function textoRetencion(o: Orden, retencion: number, enBs?: number | null, tasa?: number | null): string {
  if (retencion <= 0) return '';
  const monedaOc = o.total_moneda ?? 'USD';
  const bs = Number(enBs) || 0;
  const t = Number(tasa) || 0;
  if (bs > 0 && monedaOc !== 'Bs' && t > 0) {
    return `retención ${bs.toFixed(2)} Bs a tasa ${t} = ${retencion.toFixed(2)} ${monedaOc}`;
  }
  return `retención ${retencion.toFixed(2)} ${monedaOc}${t > 0 ? ` (tasa ${t})` : ''}`;
}

/** Valida la retención contra el total de la factura. */
function validarRetencion(o: Orden, retencion: number): void {
  if (retencion < 0) throw new Error('La retención no puede ser negativa.');
  if (retencion > 0 && retencion >= (Number(o.total) || 0))
    throw new Error('La retención tiene que ser menor que el total de la factura.');
}

/**
 * Anota en la orden la retención y el reembolso. Va APARTE del cierre del pago y es
 * best-effort: el dinero ya se movió bien, y si esta escritura fallara (por ejemplo,
 * antes de correr la migración de estas columnas) no puede dejar el pago a medias.
 */
async function anotarRetencionYReembolso(
  o: Orden, pagada: Orden, retencion: number, reembolsoUsd: number, reembolsoMovIds: string[],
  retencionBs = 0, retencionTasa = 0,
): Promise<Orden> {
  if (retencion <= 0 && reembolsoUsd <= 0) return pagada;
  // El monto en Bs y la tasa van en OTRA escritura: son columnas de una migración
  // posterior, y si no existieran no deben arrastrar al monto retenido ni al reembolso.
  if (retencion > 0 && (retencionBs > 0 || retencionTasa > 0)) {
    const { error: eBs } = await supabase.from(TABLE).update({
      retencion_monto_bs: retencionBs > 0 ? retencionBs : null,
      retencion_tasa: retencionTasa > 0 ? retencionTasa : null,
    }).eq('id', o.id);
    if (eBs) console.warn('No se pudo anotar la retención en Bs / tasa en la OC', o.id, eBs);
  }
  const { data, error } = await supabase.from(TABLE).update({
    retencion_aplicada: retencion > 0,
    retencion_monto: retencion,
    reembolso_usd: reembolsoUsd,
    reembolso_caja_mov_ids: reembolsoMovIds,
  }).eq('id', o.id).select('*').single();
  if (error) {
    console.warn('No se pudo anotar retención/reembolso en la OC', o.id, error);
    return pagada;
  }
  return data as Orden;
}

/**
 * Paga una OC confirmada (estaba `oc_aprobada`): descuenta el monto de la caja
 * elegida (egreso en Tesorería / Libro Mayor, categoría 'pago_oc' casado con la
 * orden), adjunta la factura (y retención opcional) y deja la OC en `pagada`.
 */
export async function pagarOrdenCompra(input: PagarOcInput): Promise<Orden> {
  const { orden: o } = input;
  // Se paga una OC ya aprobada por el GG. Se admite además `confirmada_metodo`
  // (aún sin método indicado por Compras): Tesorería puede pagarla igual, sobre todo
  // al pagar varias del MISMO proveedor juntas.
  if (o.estado !== 'oc_aprobada' && o.estado !== 'confirmada_metodo')
    throw new Error('Solo se pagan órdenes de compra aprobadas por el Gerente General.');
  if (!input.cajaId) throw new Error('Elige la caja con la que se paga.');
  const monto = Math.round((Number(input.monto) || 0) * 100) / 100;
  if (monto <= 0) throw new Error('Indica el monto a pagar.');
  const seriales = limpiarSeriales(input.seriales);

  // 0) TODO lo que puede rechazar el pago se valida ANTES de reservar: una
  //    validación que falle después dejaría la OC «pagada» sin dinero movido.
  const comision = input.comision && (Number(input.comision.monto) || 0) > 0 ? input.comision : null;
  const retencion = centavos(input.retencionMonto);
  validarRetencion(o, retencion);
  const reembolso = centavos(input.reembolsoMonto);

  // 1) RESERVA ATÓMICA del cierre ANTES de mover dinero. Si un doble clic o un reintento
  //    (tras un fallo previo) llega aquí con la OC ya cerrada, no cobramos de nuevo.
  if (!(await reservarCierrePagoOrden(o, input.actorEmail)))
    throw new Error('Esta OC ya fue pagada. No se realizó ningún cobro.');

  // 2) Egreso(s). Si falla (p. ej. saldo insuficiente), liberamos la reserva para que la
  //    OC no quede «pagada» sin dinero movido.
  const reembolsoMovIds: string[] = [];
  let mov: { id: string } | null = null;
  let comisionMovId: string | null = null;
  const revertirSimple = async (movId: string, montoRev: number) => {
    const { data: mRow } = await supabase.from('movimientos_caja')
      .select('caja_id, moneda, cuenta').eq('id', movId).maybeSingle();
    if (!mRow) return;
    const r = mRow as { caja_id: string; moneda: string; cuenta?: string | null };
    if (r.cuenta) {
      await revertirEgresoDivisa({
        cajaId: r.caja_id, cuenta: r.cuenta as CuentaCaja, moneda: r.moneda, monto: montoRev,
        concepto: `Reverso automático por fallo al pagar ${o.oc_codigo ?? o.codigo}`,
        refOrdenId: o.id, actor: input.actorEmail, actorName: input.actorName ?? null,
      });
    } else {
      await supabase.rpc('aplicar_saldo_caja', { p_caja_id: r.caja_id, p_delta: montoRev, p_permitir_negativo: true });
    }
  };
  const revertirHechosSimple: Array<() => Promise<void>> = [];
  try {
    mov = await pagarOrden({
      cajaId: input.cajaId, ordenId: o.id, monto,
      concepto: conceptoPagoOc(o, input.motivoPago, textoRetencion(o, retencion, input.retencionMontoBs, input.retencionTasa) || undefined, seriales),
      gastoCategoria: input.gastoCategoria ?? null, gastoSubcategoria: input.gastoSubcategoria ?? null,
      actor: input.actorEmail, actorName: input.actorName ?? null,
    });
    const movPrincipalId = mov.id;
    revertirHechosSimple.push(() => revertirSimple(movPrincipalId, monto));
    // Lo pagado DE MÁS: sale de la misma caja en un egreso APARTE, para que el pago
    // de la OC diga exactamente lo que valía la factura.
    if (reembolso > 0) {
      const movR = await pagarOrden({
        cajaId: input.cajaId, ordenId: o.id, monto: reembolso,
        concepto: conceptoReembolsoOc(o, input.motivoPago), categoria: 'reembolso_oc',
        actor: input.actorEmail, actorName: input.actorName ?? null,
      });
      reembolsoMovIds.push(movR.id);
      revertirHechosSimple.push(() => revertirSimple(movR.id, reembolso));
    }
    // Comisión bancaria opcional: egreso EXTRA (no suma al total de la OC).
    if (comision) {
      const movC = await egresarDivisa({
        cajaId: comision.cajaId, cuenta: comision.cuenta, moneda: comision.moneda, monto: comision.monto,
        concepto: `Comisión bancaria · ${o.oc_codigo ?? o.codigo}`, categoria: 'comision_bancaria', refOrdenId: o.id,
        actor: input.actorEmail, actorName: input.actorName ?? null,
      });
      comisionMovId = movC.id;
    }
  } catch (e) {
    for (const fn of [...revertirHechosSimple].reverse()) {
      await fn().catch(() => { /* best-effort */ });
    }
    await liberarCierrePagoOrden(o).catch(() => { /* best-effort */ });
    throw e;
  }

  // 2) Adjuntos DESPUÉS del cierre atómico y best-effort: la OC ya está pagada y el dinero
  //    ya salió, así que un fallo de storage NO debe descuadrar el pago (se recargan luego).
  let facturaPath: string | null = null, facturaNombre: string | null = null;
  let retencionPath: string | null = null, retencionNombre: string | null = null;
  let comprobantes: { path: string; nombre: string }[] = [];
  try {
    comprobantes = await subirComprobantesOc(o.id, comprobantesDelPago(input.comprobantes, input.factura));
    if (comprobantes.length) { facturaPath = comprobantes[0].path; facturaNombre = comprobantes[0].nombre; }
    if (input.retencion) { retencionPath = await subirAdjuntoOc(o.id, input.retencion, 'retencion'); retencionNombre = input.retencion.name; }
  } catch { /* best-effort: los adjuntos se pueden recargar desde el detalle */ }

  // 3) Completar los datos del pago (la OC ya quedó 'pagada' en la reserva).
  const patch = {
    caja_id: input.cajaId,
    caja_mov_id: mov.id,
    factura_path: facturaPath, factura_nombre: facturaNombre,
    comprobantes_pago: comprobantes,
    retencion_path: retencionPath, retencion_nombre: retencionNombre,
    comision_monto: comision ? Math.round((Number(comision.monto) || 0) * 100) / 100 : 0,
    comision_moneda: comision?.moneda ?? null,
    comision_usd: comision ? Math.round((Number(comision.montoUsd) || 0) * 100) / 100 : 0,
    comision_caja_mov_id: comisionMovId,
    ...(seriales.length ? { seriales_billetes: seriales } : {}),
    // Si la OC es por Factura, al pagar se marca automáticamente en Retenciones.
    ...(o.comprobante_tipo === 'factura' ? { retencion_pagada: true, retencion_pagada_en: new Date().toISOString() } : {}),
  };
  const guardada = await guardarDatosDelPago(o.id, patch);
  if (!guardada) throw new PagoRegistradoSinDatos(o.id, null);
  return anotarRetencionYReembolso(o, guardada, retencion, centavos(input.reembolsoUsd), reembolsoMovIds,
    centavos(input.retencionMontoBs), Number(input.retencionTasa) || 0);
}

/**
 * 06/11/2026 · «Pendientes por recibir»: el analista confirma que la OC pagada se retira y cómo
 * (delivery, carga pesada o a domicilio). Recién entonces le llega al delivery (la base avisa
 * y la lista). Atómico: solo si sigue pagada y sin confirmar.
 */
export async function confirmarRetiroOc(o: Orden, modalidad: NonNullable<Orden['modalidad_entrega']>, actorEmail: string, retiroMotorizado?: RetiroMotorizado | null): Promise<Orden> {
  if (o.estado !== 'pagada' || o.recibida_en) throw new Error('Solo se confirma el retiro de una OC pagada y sin recibir.');
  const { data, error } = await supabase.from(TABLE).update({
    modalidad_entrega: modalidad,
    retiro_confirmado_en: new Date().toISOString(),
    retiro_confirmado_por: actorEmail,
    historial: appendHistorial(o, 'retiro_confirmado', actorEmail, { modalidad, antes: o.modalidad_entrega ?? null, retiro_motorizado: modalidad === 'delivery' ? retiroMotorizado : null }),
  }).eq('id', o.id).eq('estado', 'pagada').is('retiro_confirmado_en', null).select('*');
  if (error) throw error;
  const r = (data ?? [])[0] as Orden | undefined;
  if (!r) throw new Error('El retiro de esta OC ya fue confirmado (o la OC cambió). Recarga la lista.');
  return r;
}

/**
 * 25/11/2026 · Reelegir tipo de transporte / modalidad de entrega:
 * Permite a Compras o Administrador reelegir o corregir la modalidad de entrega
 * ('delivery', 'carga_pesada' o 'proveedor') en cualquier OC no recibida.
 * Si ya estaba asignada o tomada en delivery o carga pesada, cancela el pedido previo para que
 * quede inmediatamente disponible en la nueva modalidad.
 */
export async function reelegirModalidadEntregaOc(
  o: Orden,
  modalidad: ModalidadEntrega,
  actorEmail: string,
  motivo?: string
): Promise<Orden> {
  if (o.recibida_en) throw new Error('No se puede cambiar el transporte de una orden que ya fue recibida.');
  const ahora = new Date().toISOString();

  // 1. Si tenía pedidos activos en delivery_pedidos para esta OC, cancelarlos para liberar la orden
  try {
    await supabase.from('delivery_pedidos')
      .update({
        estado: 'cancelado',
        cancelado_en: ahora,
        motivo_cancel: `Cambio de transporte a ${modalidad}${motivo ? `: ${motivo}` : ''}`
      })
      .eq('orden_id', o.id)
      .eq('origen', 'compra')
      .not('estado', 'in', '("entregado","cancelado")');
  } catch (err) {
    console.warn('reelegirModalidadEntregaOc: no se pudo cancelar pedido previo de delivery:', err);
  }

  // 2. Actualizar la orden con la nueva modalidad y registrar en historial
  const updatePayload: Record<string, unknown> = {
    modalidad_entrega: modalidad,
    historial: appendHistorial(o, 'modalidad_cambiada', actorEmail, {
      modalidad,
      antes: o.modalidad_entrega ?? null,
      motivo: motivo || 'Transporte reelegido por Compras',
    }),
  };

  // Si la orden ya está pagada (o tenía retiro confirmado), refrescamos retiro_confirmado_en para reactivar avisos
  if (o.estado === 'pagada' || o.retiro_confirmado_en) {
    updatePayload.retiro_confirmado_en = ahora;
    updatePayload.retiro_confirmado_por = actorEmail;
  }

  const { data, error } = await supabase.from(TABLE).update(updatePayload).eq('id', o.id).select('*');
  if (error) throw error;
  const r = (data ?? [])[0] as Orden | undefined;
  if (!r) throw new Error('No se pudo reelegir el transporte de la orden.');
  return r;
}

/** Motivos sugeridos para marcar una OC pagada sin descontar caja (06/11/2026). */
export const MOTIVOS_PAGADA_SIN_CAJA = [
  'Pagada por otra empresa del grupo',
  'Pagada por un socio o directivo',
  'Pago hecho fuera del sistema',
  'Cruce de cuentas o canje con el proveedor',
  'Otro',
] as const;

/**
 * 06/11/2026: marca una OC aprobada como PAGADA SIN DESCONTAR SALDO DE CAJAS. No hay
 * egreso en el Libro Mayor; el MOTIVO es obligatorio y queda en la orden y en su
 * trazabilidad. Sigue el flujo de siempre: al quedar 'pagada' pasa al delivery (trigger
 * ordenes_a_delivery) y después entra al almacén al recibirse.
 * El cierre es atómico (solo si sigue en su estado), así un doble clic no la marca dos veces.
 */
export async function marcarOcPagadaSinCaja(input: {
  orden: Orden; motivo: string; comprobantes?: File[] | null; actorEmail: string;
}): Promise<Orden> {
  const o = input.orden;
  if (o.estado !== 'oc_aprobada' && o.estado !== 'confirmada_metodo')
    throw new Error('Solo se marcan pagadas las órdenes de compra aprobadas por el Gerente General.');
  const motivo = (input.motivo ?? '').trim();
  if (motivo.length < 5) throw new Error('Indica el motivo por el que no se descuenta dinero de la caja.');
  const ahora = new Date().toISOString();
  const { data, error } = await supabase.from(TABLE).update({
    estado: 'pagada' as EstadoOrden,
    pagada_por: input.actorEmail,
    pagada_en: ahora,
    pagada_sin_caja: true,
    pagada_sin_caja_motivo: motivo,
    caja_id: null,
    caja_mov_id: null,
    ...(o.comprobante_tipo === 'factura' ? { retencion_pagada: true, retencion_pagada_en: ahora } : {}),
    historial: appendHistorial(o, 'pagada_sin_caja', input.actorEmail, { oc_codigo: o.oc_codigo, motivo }),
  }).eq('id', o.id).eq('estado', o.estado).select('*');
  if (error) throw error;
  const pagada = (data ?? [])[0] as Orden | undefined;
  if (!pagada) throw new Error('Esta OC ya no está por pagar (alguien la pagó o la cambió). Recarga la lista.');
  // Comprobantes opcionales, best-effort: la OC ya quedó pagada.
  const files = (input.comprobantes ?? []).filter(Boolean);
  if (files.length) {
    try {
      const comprobantes = await subirComprobantesOc(o.id, files);
      if (comprobantes.length) {
        const r = await guardarDatosDelPago(o.id, {
          comprobantes_pago: comprobantes, factura_path: comprobantes[0].path, factura_nombre: comprobantes[0].nombre,
        });
        if (r) return r;
      }
    } catch { /* se pueden subir luego desde el detalle */ }
  }
  return pagada;
}

export interface PagarOcMultiLeg {
  cuenta: CuentaCaja;
  moneda: string;
  monto: number;        // EN SU PROPIA MONEDA
  montoUsd?: number;    // equivalente USD (solo para la traza)
}
export interface PagarOcMultiInput {
  orden: Orden;
  cajaId: string;
  legs: PagarOcMultiLeg[];
  factura?: File | null;
  /** Comprobantes del pago (hasta 6). Si viene, manda sobre `factura`. */
  comprobantes?: File[] | null;
  motivoPago?: string | null;
  seriales?: string[] | null;   // seriales de billetes (pata USD físico)
  gastoCategoria?: string | null;
  gastoSubcategoria?: string | null;
  actorEmail: string;
  actorName?: string | null;
}

/**
 * Paga una OC confirmada con MULTIPAGO desde la caja Multimoneda: una pata por
 * moneda (USDT, Bs, USD físico…), cada una descontada de su saldo real en
 * `caja_saldos`. Cada pata queda como un egreso en el Libro Mayor casado con la
 * orden. Deja la OC en `pagada`.
 */
export async function pagarOrdenCompraMulti(input: PagarOcMultiInput): Promise<Orden> {
  const { orden: o } = input;
  validarPagoTecnologico(o, (input.legs ?? []).map((l) => l.moneda));
  if (o.estado !== 'oc_aprobada')
    throw new Error('Solo se pagan órdenes de compra confirmadas (aprobadas en lote).');
  if (!input.cajaId) throw new Error('Elige la caja con la que se paga.');
  const legs = (input.legs ?? []).filter((l) => l.moneda && (Number(l.monto) || 0) > 0);
  if (!legs.length) throw new Error('Indica al menos un monto a pagar.');
  const seriales = limpiarSeriales(input.seriales);

  // Reserva atómica ANTES de mover dinero: bloquea el doble cobro por doble clic/reintento.
  if (!(await reservarCierrePagoOrden(o, input.actorEmail)))
    throw new Error('Esta OC ya fue pagada. No se realizó ningún cobro.');

  // Un egreso por moneda (cada uno valida el saldo de su cuenta). Los seriales de
  // billetes solo aplican a la pata en USD físico. Si algo falla, liberamos la reserva.
  const movIds: string[] = [];
  try {
    for (const leg of legs) {
      const serLeg = leg.moneda === 'USD' ? seriales : null;
      const mov = await egresarDivisa({
        cajaId: input.cajaId, cuenta: leg.cuenta, moneda: leg.moneda, monto: leg.monto,
        concepto: conceptoPagoOc(o, input.motivoPago, leg.moneda, serLeg), categoria: 'pago_oc', refOrdenId: o.id,
        gastoCategoria: input.gastoCategoria ?? null, gastoSubcategoria: input.gastoSubcategoria ?? null,
        actor: input.actorEmail, actorName: input.actorName ?? null,
      });
      movIds.push(mov.id);
    }
  } catch (e) {
    await liberarCierrePagoOrden(o).catch(() => { /* best-effort */ });
    throw e;
  }

  // Adjunto best-effort tras el cierre atómico (un fallo de storage no descuadra el pago).
  let facturaPath: string | null = null, facturaNombre: string | null = null;
  let comprobantes: { path: string; nombre: string }[] = [];
  try {
    comprobantes = await subirComprobantesOc(o.id, comprobantesDelPago(input.comprobantes, input.factura));
    if (comprobantes.length) { facturaPath = comprobantes[0].path; facturaNombre = comprobantes[0].nombre; }
  } catch { /* best-effort */ }

  const patch = {
    caja_id: input.cajaId,
    caja_mov_id: movIds[0] ?? null,
    factura_path: facturaPath, factura_nombre: facturaNombre,
    comprobantes_pago: comprobantes,
    ...(seriales.length ? { seriales_billetes: seriales } : {}),
    ...(o.comprobante_tipo === 'factura' ? { retencion_pagada: true, retencion_pagada_en: new Date().toISOString() } : {}),
  };
  const guardada = await guardarDatosDelPago(o.id, patch);
  if (!guardada) throw new PagoRegistradoSinDatos(o.id, null);
  return guardada;
}

/** Egreso "legado" de una OC: descuenta el saldo visible de la caja (cajas.saldo)
 *  y espeja caja_saldos general si existe. Para cajas sin saldos multimoneda. */
async function egresarLegacyOC(input: {
  cajaId: string; monto: number; concepto: string; refOrdenId: string;
  /** Por defecto 'pago_oc'. */
  categoria?: string | null;
  gastoCategoria?: string | null; gastoSubcategoria?: string | null;
  actor: string; actorName?: string | null;
}): Promise<{ id: string }> {
  const monto = Math.round((Number(input.monto) || 0) * 100) / 100;
  const { data: caja, error: cErr } = await supabase.from('cajas').select('id, nombre, moneda, saldo').eq('id', input.cajaId).single();
  if (cErr || !caja) throw new Error('Caja no encontrada.');
  const saldoAntes = Number((caja as { saldo: number }).saldo) || 0;
  const cajaMon = (caja as { moneda: string }).moneda;
  if (monto > saldoAntes) throw new Error(`Saldo insuficiente en ${(caja as { nombre: string }).nombre}. Disponible: ${saldoAntes} ${cajaMon}.`);
  const saldoDespues = Math.round((saldoAntes - monto) * 100) / 100;
  const { data: mov, error: mErr } = await supabase.from('movimientos_caja').insert({
    caja_id: input.cajaId, tipo: 'salida', monto, moneda: cajaMon,
    saldo_antes: saldoAntes, saldo_despues: saldoDespues,
    motivo: input.concepto, categoria: input.categoria || 'pago_oc', ref_orden_id: input.refOrdenId,
    gasto_categoria: input.gastoCategoria ?? null, gasto_subcategoria: input.gastoSubcategoria ?? null,
    actor: input.actor, actor_name: input.actorName ?? null,
  }).select('id').single();
  if (mErr) throw mErr;
  await supabase.from('cajas').update({ saldo: saldoDespues, updated_at: new Date().toISOString() }).eq('id', input.cajaId);
  const { data: s } = await supabase.from('caja_saldos').select('id, saldo').eq('caja_id', input.cajaId).eq('cuenta', 'general').eq('moneda', cajaMon).maybeSingle();
  if (s) {
    await supabase.from('caja_saldos').update({ saldo: Math.round(((Number((s as { saldo: number }).saldo) || 0) - monto) * 100) / 100, updated_at: new Date().toISOString() }).eq('id', (s as { id: string }).id);
  }
  return mov as { id: string };
}

export interface PagarOcMultiCajasLeg {
  cajaId: string;
  cuenta: CuentaCaja;
  moneda: string;
  monto: number;   // EN SU PROPIA MONEDA
}
export interface PagarOcMultiCajasInput {
  orden: Orden;
  legs: PagarOcMultiCajasLeg[];
  factura?: File | null;
  /** Comprobantes del pago (hasta 6). Si viene, manda sobre `factura`. */
  comprobantes?: File[] | null;
  motivoPago?: string | null;
  seriales?: string[] | null;
  gastoCategoria?: string | null;
  gastoSubcategoria?: string | null;
  /** Comisión bancaria opcional: egreso EXTRA de la caja, NO suma al total de la OC. */
  comision?: AbonoComision | null;
  /** Retención descontada del total de la factura (moneda de la OC). */
  retencionMonto?: number | null;
  /** La misma retención en bolívares (el comprobante sale en Bs). */
  retencionMontoBs?: number | null;
  /** Tasa (Bs por $) con la que se convirtió la retención. */
  retencionTasa?: number | null;
  /** Lo pagado DE MÁS: una pata por cuenta, cada una sale en su egreso de reembolso. */
  reembolsoLegs?: PagarOcMultiCajasLeg[] | null;
  /** El excedente en USD equivalente (para la traza en la orden). */
  reembolsoUsd?: number | null;
  actorEmail: string;
  actorName?: string | null;
}

/**
 * Paga una OC confirmada combinando VARIAS CAJAS (multipago entre cajas): cada
 * pata indica de qué caja + cuenta/moneda sale el dinero. Las cuentas con saldo
 * multimoneda (caja_saldos) se descuentan con egresarDivisa; las cajas sin esos
 * saldos descuentan su saldo visible (legado). Un egreso por pata, casado a la
 * orden. Deja la OC en `pagada`.
 */
export async function pagarOrdenCompraMultiCajas(input: PagarOcMultiCajasInput): Promise<Orden> {
  const { orden: o } = input;
  validarPagoTecnologico(o, (input.legs ?? []).map((l) => l.moneda));
  if (o.estado !== 'oc_aprobada' && o.estado !== 'confirmada_metodo')
    throw new Error('Solo se pagan órdenes de compra confirmadas (aprobadas en lote).');
  const legs = (input.legs ?? []).filter((l) => l.cajaId && l.moneda && (Number(l.monto) || 0) > 0);
  if (!legs.length) throw new Error('Indica al menos un monto a pagar.');
  const seriales = limpiarSeriales(input.seriales);

  // Lo que puede rechazar el pago se valida ANTES de reservar (si no, la OC
  // quedaría «pagada» sin que salga un peso, o se descontaría una pata y fallaría la comisión).
  const comision = input.comision && (Number(input.comision.monto) || 0) > 0 ? input.comision : null;
  const retencion = centavos(input.retencionMonto);
  validarRetencion(o, retencion);
  const retTxt = textoRetencion(o, retencion, input.retencionMontoBs, input.retencionTasa);
  const reembolsoLegs = (input.reembolsoLegs ?? []).filter((l) => l.cajaId && l.moneda && (Number(l.monto) || 0) > 0);

  // Pre-validación agregada por (caja, cuenta, moneda) antes de mover dinero:
  // si pata + reembolso + comisión supera el disponible de esa cuenta, rechaza sin tocar ningún saldo.
  const requeridoPorCuenta = new Map<string, { cajaId: string; cuenta: CuentaCaja; moneda: string; total: number }>();
  const acumularReq = (cajaId: string, cuenta: CuentaCaja, moneda: string, montoLeg: number) => {
    const m = centavos(montoLeg);
    if (m <= 0) return;
    const k = `${cajaId}|${cuenta}|${moneda}`;
    const prev = requeridoPorCuenta.get(k);
    requeridoPorCuenta.set(k, {
      cajaId,
      cuenta,
      moneda,
      total: centavos((prev?.total ?? 0) + m),
    });
  };
  for (const l of legs) acumularReq(l.cajaId, l.cuenta, l.moneda, l.monto);
  for (const l of reembolsoLegs) acumularReq(l.cajaId, l.cuenta, l.moneda, l.monto);
  if (comision) acumularReq(comision.cajaId, comision.cuenta, comision.moneda, comision.monto);

  const cajaIdsInvolucradas = [...new Set([...requeridoPorCuenta.values()].map((r) => r.cajaId))];
  if (cajaIdsInvolucradas.length > 0) {
    const { data: saldosRows } = await supabase
      .from('caja_saldos')
      .select('caja_id, cuenta, moneda, saldo')
      .in('caja_id', cajaIdsInvolucradas);
    const mapaSaldos = new Map<string, number>();
    for (const r of (saldosRows ?? []) as Array<{ caja_id: string; cuenta: string; moneda: string; saldo: number }>) {
      mapaSaldos.set(`${r.caja_id}|${r.cuenta}|${r.moneda}`, centavos(r.saldo));
    }
    for (const req of requeridoPorCuenta.values()) {
      const k = `${req.cajaId}|${req.cuenta}|${req.moneda}`;
      if (mapaSaldos.has(k)) {
        const disp = mapaSaldos.get(k) ?? 0;
        if (req.total > disp + 0.005) {
          throw new Error(`Saldo insuficiente en ${req.moneda} (${req.cuenta}). Disponible: ${disp}.`);
        }
      }
    }
  }

  // Reserva atómica ANTES de mover dinero: bloquea el doble cobro por doble clic/reintento.
  if (!(await reservarCierrePagoOrden(o, input.actorEmail)))
    throw new Error('Esta OC ya fue pagada. No se realizó ningún cobro.');
  const reembolsoMovIds: string[] = [];
  const movIds: string[] = [];
  let comisionMovId: string | null = null;
  const revertirHechos: Array<() => Promise<void>> = [];
  const registrarReversoLegacy = (cajaId: string, montoRev: number) => async () => {
    const { data: cj } = await supabase.from('cajas').select('moneda').eq('id', cajaId).maybeSingle();
    const mon = (cj as { moneda?: string } | null)?.moneda ?? 'Bs';
    const { data: r } = await supabase.rpc('aplicar_saldo_caja', { p_caja_id: cajaId, p_delta: montoRev, p_permitir_negativo: true });
    const res = (r ?? {}) as { saldo_antes?: number; saldo_despues?: number };
    await supabase.from('movimientos_caja').insert({
      caja_id: cajaId, tipo: 'ingreso', monto: montoRev, moneda: mon,
      saldo_antes: Number(res.saldo_antes) || 0, saldo_despues: Number(res.saldo_despues) || 0,
      motivo: `Reverso automático por fallo al pagar ${o.oc_codigo ?? o.codigo}`, categoria: 'reverso',
      ref_orden_id: o.id, actor: input.actorEmail, actor_name: input.actorName ?? null,
    });
  };
  try {
    for (const leg of legs) {
      const serLeg = leg.moneda === 'USD' ? seriales : null;
      const concepto = conceptoPagoOc(o, input.motivoPago, retTxt ? `${leg.moneda} · ${retTxt}` : leg.moneda, serLeg);
      // ¿La caja maneja este saldo en caja_saldos? Si sí, egreso multimoneda; si no, legado.
      const { data: row } = await supabase.from('caja_saldos').select('id')
        .eq('caja_id', leg.cajaId).eq('cuenta', leg.cuenta).eq('moneda', leg.moneda).maybeSingle();
      if (row) {
        const mov = await egresarDivisa({
          cajaId: leg.cajaId, cuenta: leg.cuenta, moneda: leg.moneda, monto: leg.monto,
          concepto, categoria: 'pago_oc', refOrdenId: o.id,
          gastoCategoria: input.gastoCategoria ?? null, gastoSubcategoria: input.gastoSubcategoria ?? null,
          actor: input.actorEmail, actorName: input.actorName ?? null,
        });
        movIds.push(mov.id);
        revertirHechos.push(() => revertirEgresoDivisa({
          cajaId: leg.cajaId, cuenta: leg.cuenta, moneda: leg.moneda, monto: leg.monto,
          concepto: `Reverso automático por fallo al pagar ${o.oc_codigo ?? o.codigo}`,
          refOrdenId: o.id, actor: input.actorEmail, actorName: input.actorName ?? null,
        }));
      } else {
        const mov = await egresarLegacyOC({
          cajaId: leg.cajaId, monto: leg.monto, concepto, refOrdenId: o.id,
          gastoCategoria: input.gastoCategoria ?? null, gastoSubcategoria: input.gastoSubcategoria ?? null,
          actor: input.actorEmail, actorName: input.actorName ?? null,
        });
        movIds.push(mov.id);
        revertirHechos.push(registrarReversoLegacy(leg.cajaId, leg.monto));
      }
    }
    // Lo pagado DE MÁS: cada cuenta devuelve su parte en un egreso APARTE, desde el
    // mismo saldo del que salió.
    for (const leg of reembolsoLegs) {
      const concepto = conceptoReembolsoOc(o, input.motivoPago, leg.moneda);
      const { data: rowR } = await supabase.from('caja_saldos').select('id')
        .eq('caja_id', leg.cajaId).eq('cuenta', leg.cuenta).eq('moneda', leg.moneda).maybeSingle();
      if (rowR) {
        const movR = await egresarDivisa({
          cajaId: leg.cajaId, cuenta: leg.cuenta, moneda: leg.moneda, monto: leg.monto,
          concepto, categoria: 'reembolso_oc', refOrdenId: o.id,
          actor: input.actorEmail, actorName: input.actorName ?? null,
        });
        reembolsoMovIds.push(movR.id);
        revertirHechos.push(() => revertirEgresoDivisa({
          cajaId: leg.cajaId, cuenta: leg.cuenta, moneda: leg.moneda, monto: leg.monto,
          concepto: `Reverso automático de reembolso · ${o.oc_codigo ?? o.codigo}`,
          refOrdenId: o.id, actor: input.actorEmail, actorName: input.actorName ?? null,
        }));
      } else {
        const movR = await egresarLegacyOC({
          cajaId: leg.cajaId, monto: leg.monto, concepto, refOrdenId: o.id, categoria: 'reembolso_oc',
          actor: input.actorEmail, actorName: input.actorName ?? null,
        });
        reembolsoMovIds.push(movR.id);
        revertirHechos.push(registrarReversoLegacy(leg.cajaId, leg.monto));
      }
    }
    // Comisión bancaria opcional: egreso EXTRA (no suma al total de la OC).
    if (comision) {
      const { data: rowC } = await supabase.from('caja_saldos').select('id')
        .eq('caja_id', comision.cajaId).eq('cuenta', comision.cuenta).eq('moneda', comision.moneda).maybeSingle();
      const movC = rowC
        ? await egresarDivisa({
            cajaId: comision.cajaId, cuenta: comision.cuenta, moneda: comision.moneda, monto: comision.monto,
            concepto: `Comisión bancaria · ${o.oc_codigo ?? o.codigo}`, categoria: 'comision_bancaria', refOrdenId: o.id,
            actor: input.actorEmail, actorName: input.actorName ?? null,
          })
        : await egresarLegacyOC({
            cajaId: comision.cajaId, monto: comision.monto,
            concepto: `Comisión bancaria · ${o.oc_codigo ?? o.codigo}`, refOrdenId: o.id, categoria: 'comision_bancaria',
            actor: input.actorEmail, actorName: input.actorName ?? null,
          });
      comisionMovId = movC.id;
    }
  } catch (e) {
    for (const fn of [...revertirHechos].reverse()) {
      await fn().catch(() => { /* best-effort */ });
    }
    await liberarCierrePagoOrden(o).catch(() => { /* best-effort */ });
    throw e;
  }

  // Adjunto best-effort tras el cierre atómico (un fallo de storage no descuadra el pago).
  let facturaPath: string | null = null, facturaNombre: string | null = null;
  let comprobantes: { path: string; nombre: string }[] = [];
  try {
    comprobantes = await subirComprobantesOc(o.id, comprobantesDelPago(input.comprobantes, input.factura));
    if (comprobantes.length) { facturaPath = comprobantes[0].path; facturaNombre = comprobantes[0].nombre; }
  } catch { /* best-effort */ }

  const patch = {
    caja_id: legs[0].cajaId,
    caja_mov_id: movIds[0] ?? null,
    factura_path: facturaPath, factura_nombre: facturaNombre,
    comprobantes_pago: comprobantes,
    comision_monto: comision ? Math.round((Number(comision.monto) || 0) * 100) / 100 : 0,
    comision_moneda: comision?.moneda ?? null,
    comision_usd: comision ? Math.round((Number(comision.montoUsd) || 0) * 100) / 100 : 0,
    comision_caja_mov_id: comisionMovId,
    ...(seriales.length ? { seriales_billetes: seriales } : {}),
    ...(o.comprobante_tipo === 'factura' ? { retencion_pagada: true, retencion_pagada_en: new Date().toISOString() } : {}),
  };
  const guardada = await guardarDatosDelPago(o.id, patch);
  if (!guardada) throw new PagoRegistradoSinDatos(o.id, null);
  return anotarRetencionYReembolso(o, guardada, retencion, centavos(input.reembolsoUsd), reembolsoMovIds,
    centavos(input.retencionMontoBs), Number(input.retencionTasa) || 0);
}

/**
 * Cierra el ciclo: el analista/obrero confirma que el pedido fue
 * recibido correctamente. Solo aplicable post-recepción.
 */
/** ¿El crédito está totalmente saldado? (Σ abonos ≥ total). */
function creditoSaldado(o: Orden): boolean {
  return (Number(o.abonado_total) || 0) >= Number(o.total) - 0.01;
}

/**
 * Crédito saldado y SIN recibir → lo envía a "Pendiente por recepción" (por_recibir).
 * Lo dispara el analista desde Compras cuando ve la cuenta resaltada como pagada.
 */
export async function enviarCreditoARecepcion(o: Orden, actorEmail: string): Promise<Orden> {
  if (o.estado !== 'cuenta_abierta') throw new Error('Solo aplica a créditos con cuenta abierta.');
  if (!creditoSaldado(o)) throw new Error('La cuenta aún tiene saldo pendiente por pagar.');
  if (o.recibida_en) throw new Error('La mercancía ya fue recibida.');
  const patch = {
    estado: 'por_recibir' as EstadoOrden,
    historial: appendHistorial(o, 'credito_saldado', actorEmail, { enviada_a: 'por_recibir' }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw error;
  return data as Orden;
}

export async function finalizarPedido(o: Orden, actorEmail: string): Promise<Orden> {
  // Anticipado/contado/crédito finalizan desde 'recibida'. Contra entrega recibe
  // ANTES de pagar, así que finaliza desde 'pagada' (ya tiene recibida_en).
  const contraEntregaPagada = o.estado === 'pagada' && o.condiciones_pago === 'contra_entrega' && !!o.recibida_en;
  // Crédito recibido ANTES de saldar: cuando termina de pagarse queda listo para
  // finalizar directamente (ya entró al inventario, ya está saldado).
  const creditoRecibidoSaldado = o.estado === 'cuenta_abierta' && o.condiciones_pago === 'credito' && !!o.recibida_en && creditoSaldado(o);
  if (o.estado !== 'recibida' && !contraEntregaPagada && !creditoRecibidoSaldado)
    throw new Error('Solo se finaliza una orden ya recibida');
  const patch = {
    estado: 'finalizada' as EstadoOrden,
    finalizada_por: actorEmail,
    finalizada_en: new Date().toISOString(),
    historial: appendHistorial(o, 'finalizada', actorEmail),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw error;
  // El contador de mantenimiento del equipo (horas/km) NO se reinicia solo al finalizar la
  // compra (13/10/2026): cuando la máquina llega a sus horas (p. ej. 250 h) lo reinicia el
  // usuario con «✔ Mantt. hecho» en Servicio de Mantenimiento o en el expediente.
  return data as Orden;
}

/**
 * ¿Esta orden mueve stock al recibirse?
 *
 * Dos motivos para que NO, y los dos tienen que valer igual al RECIBIR y al REVERTIR —
 * si se separan, borrar una orden descuenta stock que nunca entró:
 *
 *  1. Es una orden de SERVICIO. Un servicio se presta; no llega mercadería que guardar.
 *     Su rastro queda en el historial del equipo asociado y en el reinicio del contador
 *     de mantenimiento, no en el kardex. Vale aunque la orden traiga renglones con
 *     producto (los repuestos de un mantenimiento se compran y se montan en el equipo,
 *     no se almacenan) y aunque `afecta_inventario` haya quedado en true: hasta hoy
 *     nadie lo ponía en false para servicios, así que el tipo es lo que manda.
 *
 *  2. Está marcada «no afecta inventario»: la mercadería ya se cargó a mano y sumarla
 *     otra vez la duplicaría.
 */
export function ordenAfectaInventario(o: Pick<Orden, 'tipo' | 'afecta_inventario'>): boolean {
  if (o.tipo === 'servicio') return false;
  return o.afecta_inventario !== false;
}

/* ───────────── Despiece de la RES EN CANAL ─────────────
   Una res en canal no se guarda como «res»: al recibirla se despieza y lo que
   queda en el almacén son los cortes. El rastro en el kardex es una cadena de
   tres pasos, y los tres tienen que estar para que la cuenta cierre:

     1. ENTRADA de la canal por lo que se compró (ya la hace la recepción).
     2. SALIDA de esa misma canal, con motivo «despiece»: la res deja de existir.
     3. ENTRADA de cada corte, con el costo del kilo de canal repartido entre
        los kilos de corte (ver `despieceRes.ts`: la merma no se stockea, pero
        su costo lo absorben los cortes).

   Sin el paso 2 el inventario tendría la res Y sus cortes, es decir el doble de
   carne que la que entró por la puerta. */

/** Producto del corte: el que ya existe con ese nombre o uno nuevo, recién creado. */
async function productoDelCorte(
  corte: CorteListo,
  modelo: { categoria: string; unidad: string; almacen: string },
): Promise<{ id: string; creado: boolean }> {
  if (corte.productoId) return { id: corte.productoId, creado: false };
  // `ilike` sin comodines = igualdad sin distinguir mayúsculas: si «CARNE MOLIDA»
  // ya está cargada, se le suma stock en vez de crear un duplicado.
  const { data, error } = await supabase.from('productos').select('id').ilike('nombre', corte.nombre).neq('almacen', ALMACEN_MINA).limit(1);
  if (error) throw error;
  const existente = (data ?? [])[0] as { id: string } | undefined;
  if (existente) return { id: existente.id, creado: false };
  const nuevo = await createProducto({
    sku: await nextSku(modelo.categoria),
    nombre: corte.nombre,
    categoria: modelo.categoria,
    unidad: modelo.unidad,
    stock: 0, stock_min: 0, precio: 0,
    almacen: modelo.almacen,
    estado: 'activo',
  });
  return { id: nuevo.id, creado: true };
}

/** Despieza una res ya recibida: la saca del inventario y mete sus cortes. */
async function despiezarResRecibida(input: {
  orden: Orden;
  item: ItemOrden;
  kgRecibidos: number;
  despiece: DespiecePorItem;
  almacen: string;
  actorEmail: string;
  actorName: string | null;
}): Promise<TrazaDespiece> {
  const { orden, item, kgRecibidos, despiece, almacen, actorEmail, actorName } = input;
  const calc = calcularDespiece({
    kgCanal: kgRecibidos, precioCanal: Number(item.precio) || 0,
    cortes: despiece.cortes, merma: despiece.merma,
  });
  const resumen = resumenDespiece(calc, despiece.cortes);

  // Categoría y medida de los cortes: las de la propia res. Así la carne no
  // termina en una categoría distinta a la del resto de los víveres.
  const { data: prodCanal, error: pcErr } = await supabase
    .from('productos').select('categoria, unidad, almacen, no_inventariable').eq('id', item.productoId!).maybeSingle();
  if (pcErr) throw pcErr;
  const modelo = {
    categoria: (prodCanal?.categoria as string) || 'Víveres',
    unidad: (prodCanal?.unidad as string) || 'KG',
    almacen: almacen || (prodCanal?.almacen as string) || 'General',
  };

  // 2. La res sale del inventario: se convirtió en cortes. Se salta si la res
  // está marcada «no inventariable»: nunca entró stock, así que sacarlo dejaría
  // el producto en negativo. Los cortes sí entran igual.
  if (!prodCanal?.no_inventariable) await registrarMovimiento({
    producto_id: item.productoId!,
    tipo: 'salida',
    delta: -calc.kgCanal,
    almacen: modelo.almacen,
    actor: actorEmail,
    actor_name: actorName,
    ref_tipo: 'despiece',
    ref_id: orden.id,
    ref_codigo: orden.oc_codigo ?? orden.codigo,
    detalle: `Despiece · ${resumen}`,
  });

  // 3. Entra cada corte, con el costo de la canal repartido entre los kilos de corte.
  const cortes: TrazaDespiece['cortes'] = [];
  for (const c of despiece.cortes) {
    if (c.kg <= 0) continue;
    const { id, creado } = await productoDelCorte(c, modelo);
    await registrarMovimiento({
      producto_id: id,
      tipo: 'entrada',
      delta: c.kg,
      almacen: modelo.almacen,
      actor: actorEmail,
      actor_name: actorName,
      ref_tipo: 'despiece',
      ref_id: orden.id,
      ref_codigo: orden.oc_codigo ?? orden.codigo,
      proveedor_id: orden.proveedor_id,
      detalle: `Despiece de ${item.nombre} (${calc.kgCanal} kg) → ${c.nombre} ${c.kg} kg @ $${calc.costoPorKgCorte.toFixed(4)}/kg`,
      precio_unitario: calc.costoPorKgCorte,
    });
    cortes.push({ nombre: c.nombre, kg: c.kg, producto_id: id, creado });
  }

  return {
    sku: item.sku,
    producto: item.nombre,
    kg_canal: calc.kgCanal,
    merma: calc.merma,
    rendimiento_pct: calc.rendimientoPct,
    costo_kg_corte: calc.costoPorKgCorte,
    resumen,
    cortes,
  };
}


/**
 * Recepción PARCIAL: confirma cuánto entró realmente por ítem (≤ lo pedido).
 * Solo lo recibido entra al inventario (entrada con delta = cantidad_recibida y
 * recálculo de PMP). Si hay diferencia se documenta en `nota_recepcion` y la
 * orden cierra como `recibida` SIN saldo pendiente (los faltantes solo se anotan).
 * Para contra_entrega, `recibido_total` es el monto que luego se paga en Tesorería.
 */
/** Un renglón de la recepción: cuánto llegó y, si se indicó, con qué marca/modelo. */
export interface RecepcionRenglon {
  sku: string;
  cantidad_recibida: number;
  /** Marca/modelo que llegó. Sin indicar (undefined) = lo pedido. */
  marca?: string | null;
  modelo?: string | null;
}

/** Renglones donde llegó otra marca/modelo que la pedida, con el texto del cambio. */
export function cambiosDeMarcaEnRecepcion(o: Orden, recepciones: RecepcionRenglon[]): { sku: string; nombre: string; cambio: string }[] {
  const porSku = new Map(recepciones.map((r) => [r.sku, r]));
  return o.items.flatMap((it) => {
    const r = porSku.get(it.sku);
    if (!r || (Number(r.cantidad_recibida) || 0) <= 0) return [];
    const cambio = cambioDeMarca(it, marcaRecibida(it, r));
    return cambio ? [{ sku: it.sku, nombre: it.nombre, cambio }] : [];
  });
}

/**
 * 11/11/2026 · Una OC se recibe UNA sola vez (supabase/2026-11-11-recepcion-oc-una-sola-vez.sql).
 * Antes la PC miraba `recibida_en` en la copia de la pantalla: si el almacenista ya la había
 * recepcionado en el teléfono (o hubo doble clic), la mercancía entraba dos veces. Ahora se
 * APARTA la orden en la base antes de mover stock; si ya está recibida o alguien la está
 * recibiendo, no empieza. Si falla antes de mover nada, se suelta para poder reintentar.
 */
export async function recibirOrdenParcial(
  o: Orden,
  recepciones: RecepcionRenglon[],
  nota: string | null,
  actorEmail: string,
  actorName: string | null,
  almacenDestino?: string | null,
  /** Despiece de las reses en canal que traiga la orden (ver `despieceRes.ts`). */
  despieces?: DespiecePorItem[],
): Promise<Orden> {
  const cod = o.oc_codigo ?? o.codigo;
  const { data: toma, error: tErr } = await supabase.rpc('orden_tomar_recepcion', { p_orden_id: o.id });
  if (tErr) throw tErr;
  const t = (toma ?? {}) as { ok?: boolean; motivo?: string; por?: string | null; en?: string | null };
  if (!t.ok) {
    if (t.motivo === 'ya_recibida') {
      const cuando = t.en ? new Date(t.en).toLocaleString('es-VE', { timeZone: 'America/Caracas' }) : '';
      throw new Error(`La ${cod} ya fue recibida${t.por ? ` por ${quienSync(t.por)}` : ''}${cuando ? ` (${cuando})` : ''}. Actualiza la pantalla: no se vuelve a sumar al inventario.`);
    }
    if (t.motivo === 'en_curso') throw new Error(`La ${cod} la está recibiendo ${t.por ? quienSync(t.por) : 'otra persona'} en este momento. Espera a que termine.`);
    throw new Error('No se encontró la orden.');
  }
  try {
    return await recibirOrdenParcialApartada(o, recepciones, nota, actorEmail, actorName, almacenDestino, despieces);
  } catch (e) {
    // Solo se suelta si no llegó a entrar nada: con entradas hechas, reintentar duplicaría.
    const { count } = await supabase.from('movimientos').select('id', { count: 'exact', head: true })
      .eq('ref_tipo', 'orden').eq('ref_id', o.id).eq('tipo', 'entrada')
      .is('revertido_en', null).is('reverso_de_id', null);
    if (!count) await supabase.rpc('orden_soltar_recepcion', { p_orden_id: o.id });
    throw e;
  }
}

async function recibirOrdenParcialApartada(
  o: Orden,
  recepciones: RecepcionRenglon[],
  nota: string | null,
  actorEmail: string,
  actorName: string | null,
  almacenDestino?: string | null,
  despieces?: DespiecePorItem[],
): Promise<Orden> {
  // 'cuenta_abierta' = crédito: la mercancía puede llegar ANTES de terminar de pagar.
  if (!['por_recibir', 'cuenta_abierta', 'pagada', 'oc_emitida', 'aprobada'].includes(o.estado))
    throw new Error('La orden no está en un estado recibible.');
  if (o.recibida_en) throw new Error('Esta orden ya fue recibida.');
  // Almacén al que entra la mercancía: el elegido al recibir manda; si no, el de la OC.
  const destinoFinal = (almacenDestino && almacenDestino.trim()) || (o.almacen_destino && o.almacen_destino.trim()) || null;
  const recMap = new Map(recepciones.map((r) => [r.sku, Math.max(0, Number(r.cantidad_recibida) || 0)]));
  if (o.items.some(it => (recMap.get(it.sku) ?? 0) !== Number(it.cantidad)) && !nota?.trim()) throw new Error('Indica el motivo de la diferencia de recepción.');
  // Marca/modelo que LLEGÓ por renglón (lo pedido si no se tocó). Es lo que entra al inventario.
  const escritoPorSku = new Map(recepciones.map((r) => [r.sku, r]));
  const recibidoDe = (it: ItemOrden) => marcaRecibida(it, escritoPorSku.get(it.sku));
  for (const it of o.items) {
    const rec = recMap.get(it.sku) ?? 0;
    if (!Number.isFinite(rec)) throw new Error('Indica una cantidad recibida válida.');
    if (o.tipo === 'servicio' && rec > Number(it.cantidad)) throw new Error('No puedes recibir más unidades de servicio que las contratadas.');
  }
  if (o.items.every((it) => (recMap.get(it.sku) ?? 0) <= 0) && (o.tipo === 'servicio' || !nota?.trim()))
    throw new Error('Indica el motivo por el que no llegó ningún producto.');
  // «Se guarda en inventario como» (03/11/2026): un renglón con nombre genérico de la SP o
  // un repuesto de Maquinaria que nunca recibió su producto NO se da por recibido. Abajo el
  // alta de stock se salta los renglones sin `productoId`: la mercancía quedaba «recibida»
  // y nunca entraba al inventario. Solo cuando la recepción mueve inventario.
  if (ordenAfectaInventario(o)) {
    const errFicha = errorRenglonesSinFicha(o.items, recMap);
    if (errFicha) throw new Error(errFicha);
  }

  // El despiece se revisa ANTES de mover un solo kilo: si los cortes no cuadran
  // con la canal, la recepción no empieza. Al revés quedaría la res adentro del
  // inventario, la orden sin recibir y nadie sabiendo en qué punto se cortó.
  const despiecePorSku = new Map((despieces ?? []).map((d) => [d.sku, d]));
  for (const [sku, d] of despiecePorSku) {
    const it = o.items.find((x) => x.sku === sku);
    if (!it) throw new Error(`El despiece apunta a un ítem que no está en la orden (${sku}).`);
    const problemas = erroresDespiece({
      kgCanal: recMap.get(sku) ?? 0, precioCanal: Number(it.precio) || 0,
      cortes: d.cortes, merma: d.merma,
    });
    if (problemas.length) throw new Error(`${it.nombre}: ${problemas[0]}`);
  }

  // Entradas al inventario solo por lo recibido (>0), recalculando PMP por ítem.
  // Se OMITE en los dos casos que NO deben tocar stock (ver `ordenAfectaInventario`):
  // las órdenes de SERVICIO y las marcadas «no afecta inventario».
  const afectaInventario = ordenAfectaInventario(o);
  if (afectaInventario) await Promise.all(o.items.map(async (it) => {
    const rec = recMap.get(it.sku) ?? 0;
    if (!it.productoId || rec <= 0) return;
    const { data: prod, error: pErr } = await supabase
      .from('productos')
      .select('stock, precio, precio_promedio, almacen, no_inventariable, descripcion')
      .eq('id', it.productoId)
      .maybeSingle();
    if (pErr) throw pErr;
    // Productos genéricos/surtidos (p. ej. "MONTE SURTIDO") NO se stockean: la OC los
    // paga pero no aumentan existencias. Se marcan con no_inventariable en el inventario.
    if (prod?.no_inventariable) return;
    // Presentación de compra (SACO de 25 KG…): la OC va en la unidad de compra y al
    // inventario entra en la de USO. Sin presentación el factor es 1 y nada cambia.
    const recUso = cantidadEnUso(it, rec);
    const conversion = rotuloConversion(it, rec);
    const stockAntes = Number(prod?.stock ?? 0);
    const stockDespues = stockAntes + recUso;
    const almacenProd = destinoFinal || (prod?.almacen as string) || 'General';
    // PMP vigente. Un precio_promedio en 0 (fichas viejas: Apio, Queso…) NO es un costo:
    // con `??` el 0 pasaba y la recepción promediaba contra $0, bajando el costo a la mitad.
    const ppGuardado = Number(prod?.precio_promedio) || 0;
    const precioActual = ppGuardado > 0 ? ppGuardado : Number(prod?.precio ?? 0) || 0;
    const precioCompra = precioEnUso(it, Number(it.precio));
    const precioPromedio = stockDespues > 0
      ? Number(((stockAntes * precioActual + recUso * precioCompra) / stockDespues).toFixed(4))
      : precioCompra;

    const { error: mErr } = await supabase.from('movimientos').insert({
      producto_id: it.productoId,
      tipo: 'entrada',
      delta: recUso,
      almacen: almacenProd,   // el kardex debe saber a QUÉ almacén entró (antes quedaba nulo)
      stock_antes: stockAntes,
      stock_despues: stockDespues,
      actor: actorEmail,
      actor_name: actorName,
      ref_tipo: 'orden',
      ref_id: o.id,
      ref_codigo: o.codigo,
      proveedor_id: o.proveedor_id,
      // El kardex dice CON QUÉ MARCA entró este lote. Un mismo producto se compra a
      // varias marcas y, sin esto, el historial no distinguía una entrada de la otra.
      detalle: [
        `Recepción de ${rec}/${it.cantidad} ${it.sku} @ ${precioCompra.toFixed(2)} (promedio: ${precioPromedio.toFixed(2)}) → ${almacenProd}`,
        conversion ? `${conversion} (a ${Number(it.precio).toFixed(2)} el ${it.unidad})` : null,
        // La marca que REALMENTE entró; si no era la pedida, queda dicho.
        rotuloMarcaModelo(recibidoDe(it)),
        cambioDeMarca(it, recibidoDe(it)) ? `LLEGÓ OTRA MARCA (${cambioDeMarca(it, recibidoDe(it))})` : null,
      ].filter(Boolean).join(' · '),
      // Sin esto la columna «Valor» del histórico de recepciones quedaba siempre vacía:
      // la compra directa sí lo guardaba, la recepción de OC no.
      precio_unitario: precioCompra,
    });
    if (mErr) throw mErr;

    // La marca y el modelo que se pidieron en la solicitud se suman a la DESCRIPCIÓN
    // del producto. Nunca se pisa lo que ya decía: el texto viejo queda y el rótulo
    // se agrega en una línea nueva, y no se repite si ya estaba.
    const recibido = recibidoDe(it);
    const descNueva = descripcionConMarcaModelo(prod?.descripcion as string | null, recibido);
    const { error: uErr } = await supabase
      .from('productos')
      .update({
        stock: stockDespues, precio: precioCompra, precio_promedio: precioPromedio,
        ...(descNueva ? { descripcion: descNueva } : {}),
        // La ficha del producto queda con la marca/modelo de lo último que entró.
        ...(recibido.marca ? { marca: recibido.marca } : {}),
        ...(recibido.modelo ? { modelo: recibido.modelo } : {}),
      })
      .eq('id', it.productoId);
    if (uErr) throw uErr;

    const { data: exRow, error: exReadErr } = await supabase
      .from('existencias')
      .select('stock')
      .eq('producto_id', it.productoId)
      .eq('almacen', almacenProd)
      .maybeSingle();
    if (exReadErr) throw exReadErr;
    const exStockNuevo = (Number(exRow?.stock) || 0) + recUso;
    const { error: exErr } = await supabase
      .from('existencias')
      .upsert(
        { producto_id: it.productoId, almacen: almacenProd, stock: exStockNuevo, costo_promedio: precioPromedio, updated_at: new Date().toISOString() },
        { onConflict: 'producto_id,almacen' },
      );
    if (exErr) throw exErr;
  }));

  // Las reses en canal se despiezan aquí: la res sale y entran sus cortes.
  const trazasDespiece: TrazaDespiece[] = [];
  if (afectaInventario) {
    for (const it of o.items) {
      const d = despiecePorSku.get(it.sku);
      const rec = recMap.get(it.sku) ?? 0;
      if (!d || !it.productoId || rec <= 0) continue;
      trazasDespiece.push(await despiezarResRecibida({
        orden: o, item: it, kgRecibidos: rec, despiece: d,
        almacen: destinoFinal || 'General', actorEmail, actorName,
      }));
    }
  }

  const itemsRec = o.items.map((it) => {
    const rec = recMap.get(it.sku) ?? 0;
    if (rec <= 0) return { ...it, cantidad_recibida: rec };
    const r = recibidoDe(it);
    return { ...it, cantidad_recibida: rec, marca_recibida: r.marca ?? null, modelo_recibido: r.modelo ?? null };
  });
  const cambiosMarca = cambiosDeMarcaEnRecepcion(o, recepciones);
  const recibidoTotal = importeRecepcionComprada(itemsRec);
  const huboDiferencia = itemsRec.some((it) => (it.cantidad_recibida ?? 0) !== Number(it.cantidad));
  // Crédito recibido sin terminar de pagar: queda RECIBIDO pero la cuenta sigue
  // abierta (pendiente por pagar). Cuando se salde, pasará a 'recibida' y se finaliza.
  const esCredito = o.condiciones_pago === 'credito';
  const saldadoCredito = (Number(o.abonado_total) || 0) >= Number(o.total) - 0.01;
  const estadoRecepcion: EstadoOrden = esCredito && !saldadoCredito ? 'cuenta_abierta' : 'recibida';
  // La traza de la compra cuenta primero la recepción y después, una por una,
  // en qué se convirtió cada res: es la única forma de explicar más adelante por
  // qué se compró «RES EN CANAL» y en el inventario hay «CARNE MOLIDA».
  let historial = appendHistorial(o, 'recibida', actorEmail, { recibido_total: recibidoTotal, parcial: huboDiferencia, nota: nota?.trim() || null, almacen_destino: destinoFinal });
  for (const t of trazasDespiece) {
    historial = appendHistorial({ ...o, historial }, 'res_despiezada', actorEmail, { motivo: t.resumen, despiece: t });
  }
  for (const c of cambiosMarca) {
    historial = appendHistorial({ ...o, historial }, 'marca_distinta', actorEmail, { motivo: `${c.nombre}: ${c.cambio}`, sku: c.sku });
  }

  const patch = {
    estado: estadoRecepcion,
    items: itemsRec,
    recibido_total: recibidoTotal,
    ...(destinoFinal ? { almacen_destino: destinoFinal } : {}),
    nota_recepcion: huboDiferencia ? (nota?.trim() || 'Recepción parcial: llegó menos de lo solicitado.') : (nota?.trim() || null),
    recibida_por: actorEmail,
    recibida_en: new Date().toISOString(),
    recepcion_en_curso_en: null,
    recepcion_en_curso_por: null,
    historial,
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw error;
  return data as Orden;
}

/**
 * Registra un ABONO de una compra a crédito: descuenta el monto de la caja
 * (egreso real en Tesorería vía pagarOrden) y lo acumula. Al saldar el total
 * (Σ abonos ≥ total) la orden pasa a `por_recibir` (Pendiente por recepción).
 */
export async function registrarAbono(
  o: Orden,
  monto: number,
  cajaId: string,
  moneda: string,
  nota: string | null,
  actorEmail: string,
  actorName: string | null,
  factura?: File | null,
): Promise<{ orden: Orden; abono: AbonoCredito }> {
  validarPagoTecnologico(o, [moneda]);
  if (o.estado !== 'cuenta_abierta') throw new Error('Solo se abonan órdenes a crédito con cuenta abierta.');
  if (!cajaId) throw new Error('Elige la caja del abono.');
  const m = Math.round((Number(monto) || 0) * 100) / 100;
  if (m <= 0) throw new Error('Indica el monto del abono.');

  // Egreso real en Tesorería (valida saldo) casado con la orden.
  const mov = await pagarOrden({
    cajaId, ordenId: o.id, monto: m,
    concepto: `Abono crédito ${o.oc_codigo ?? o.codigo}`,
    actor: actorEmail, actorName: actorName ?? null,
  });

  // Comprobante del abono (opcional, reusa el storage de adjuntos de la OC).
  let comprobantePath: string | null = null, comprobanteNombre: string | null = null;
  if (factura) { comprobantePath = await subirAdjuntoOc(o.id, factura, 'factura'); comprobanteNombre = factura.name; }

  const { data: prev } = await supabase.from('abonos_credito').select('monto').eq('orden_id', o.id);
  const previo = (prev ?? []).reduce((a, r) => a + Number((r as { monto: number }).monto), 0);
  const acumulado = Math.round((previo + m) * 100) / 100;
  const saldoRestante = Math.round((Number(o.total) - acumulado) * 100) / 100;

  const { data: ab, error: abErr } = await supabase
    .from('abonos_credito')
    .insert({
      orden_id: o.id, monto: m, moneda, caja_id: cajaId, caja_mov_id: mov.id,
      saldo_restante: saldoRestante, actor: actorEmail, actor_name: actorName ?? null, nota: nota?.trim() || null,
      comprobante_path: comprobantePath, comprobante_nombre: comprobanteNombre,
    })
    .select('*')
    .single();
  if (abErr) throw abErr;

  // ── GT-SIN-05 ──────────────────────────────────────────────────────────────
  // `acumulado` se calculó ANTES de insertar este abono. Dos tesoreros abonando
  // a la vez sacaban los DOS egresos de caja pero ambos escribían el mismo
  // total: la orden quedaba con saldo pendiente de algo ya pagado, y la
  // transición automática de estado se decidía con ese número mal (se trababa
  // en cuenta abierta). Se recalcula sumando la tabla de abonos —que ya incluye
  // el recién insertado— con guarda `lte` para no retroceder.
  const { data: filasAb } = await supabase.from('abonos_credito').select('monto').eq('orden_id', o.id);
  const acumuladoReal = Math.round((filasAb ?? []).reduce((a, r) => a + (Number((r as { monto: number }).monto) || 0), 0) * 100) / 100;
  const restanteReal = Math.round((Number(o.total) - acumuladoReal) * 100) / 100;
  const saldado = acumuladoReal >= Number(o.total) - 0.01;
  // Al SALDAR el crédito, la orden sale de "cuenta abierta" (pendiente) y avanza
  // sola: si la mercancía ya llegó → 'recibida' (lista para finalizar); si no →
  // 'por_recibir' (Pendiente por recepción). Así se sincroniza sin paso manual.
  const nuevoEstado: EstadoOrden | null = saldado ? (o.recibida_en ? 'recibida' : 'por_recibir') : null;
  const patch: Record<string, unknown> = {
    abonado_total: acumuladoReal,
    historial: appendHistorial(o, saldado ? 'credito_saldado' : 'abono', actorEmail, { monto: m, saldo_restante: restanteReal, ...(nuevoEstado ? { enviada_a: nuevoEstado } : {}) }),
  };
  if (nuevoEstado) patch.estado = nuevoEstado;
  const { data, error } = await supabase.from(TABLE)
    .update(patch).eq('id', o.id).lte('abonado_total', acumuladoReal).select('*').maybeSingle();
  if (error) throw error;
  // Si `lte` descartó la escritura, otro usuario dejó un total mayor y más
  // fresco: se devuelve ese en vez de pisarlo.
  let orden = data as Orden | null;
  if (!orden) {
    const { data: actual } = await supabase.from(TABLE).select('*').eq('id', o.id).single();
    orden = actual as Orden;
  }
  return { orden, abono: ab as AbonoCredito };
}

export interface AbonoLeg {
  cajaId: string;
  cuenta: CuentaCaja;
  moneda: string;
  monto: number;        // en su propia moneda
  montoUsd: number;     // equivalente USD (para acumular contra el total)
}
/** Comisión bancaria del abono: sale de la caja (egreso aparte) y NO reduce la deuda. */
export interface AbonoComision {
  cajaId: string;
  cuenta: CuentaCaja;
  moneda: string;
  monto: number;        // en su propia moneda
  montoUsd: number;     // equivalente USD (solo informativo)
}
export interface RegistrarAbonoMultiInput {
  orden: Orden;
  legs: AbonoLeg[];
  nota?: string | null;
  factura?: File | null;
  /** Comisión bancaria opcional: egreso extra de la caja, no reduce el saldo. */
  comision?: AbonoComision | null;
  actorEmail: string;
  actorName?: string | null;
}

/**
 * Abono MULTIPAGO de una compra a crédito desde Tesorería: una pata por moneda
 * (USDT, Bs, USD físico…), cada una descontada de su saldo real (`caja_saldos`).
 * El abono acumulado se mide en USD (equivalente con la tasa del día). Al saldar
 * el total, la orden pasa a `recibida` (si ya llegó) o `por_recibir`.
 */
export async function registrarAbonoMulti(input: RegistrarAbonoMultiInput): Promise<{ orden: Orden; abono: AbonoCredito }> {
  const { orden: o } = input;
  validarPagoTecnologico(o, (input.legs ?? []).map((l) => l.moneda));
  if (o.estado !== 'cuenta_abierta') throw new Error('Solo se abonan órdenes a crédito con cuenta abierta.');
  const legs = (input.legs ?? []).filter((l) => l.cajaId && l.moneda && (Number(l.monto) || 0) > 0);
  if (!legs.length) throw new Error('Indica al menos un monto a abonar.');
  const abonoUsd = Math.round(legs.reduce((a, l) => a + (Number(l.montoUsd) || 0), 0) * 100) / 100;
  if (abonoUsd <= 0) throw new Error('El abono debe ser mayor que 0.');

  // Un egreso por moneda (cada uno valida su saldo).
  const movIds: string[] = [];
  for (const leg of legs) {
    const mov = await egresarDivisa({
      cajaId: leg.cajaId, cuenta: leg.cuenta, moneda: leg.moneda, monto: leg.monto,
      concepto: `Abono crédito ${o.oc_codigo ?? o.codigo} · ${leg.moneda}`, categoria: 'pago_oc', refOrdenId: o.id,
      actor: input.actorEmail, actorName: input.actorName ?? null,
    });
    movIds.push(mov.id);
  }

  // Comisión bancaria (opcional): egreso EXTRA de la caja. No reduce la deuda de la OC.
  const comision = input.comision && (Number(input.comision.monto) || 0) > 0 ? input.comision : null;
  let comisionMovId: string | null = null;
  if (comision) {
    const movC = await egresarDivisa({
      cajaId: comision.cajaId, cuenta: comision.cuenta, moneda: comision.moneda, monto: comision.monto,
      concepto: `Comisión bancaria · abono ${o.oc_codigo ?? o.codigo}`, categoria: 'comision_bancaria', refOrdenId: o.id,
      actor: input.actorEmail, actorName: input.actorName ?? null,
    });
    comisionMovId = movC.id;
  }

  let comprobantePath: string | null = null, comprobanteNombre: string | null = null;
  if (input.factura) { comprobantePath = await subirAdjuntoOc(o.id, input.factura, 'factura'); comprobanteNombre = input.factura.name; }

  const { data: prev } = await supabase.from('abonos_credito').select('monto').eq('orden_id', o.id);
  const previo = (prev ?? []).reduce((a, r) => a + Number((r as { monto: number }).monto), 0);
  const acumulado = Math.round((previo + abonoUsd) * 100) / 100;
  const saldoRestante = Math.round((Number(o.total) - acumulado) * 100) / 100;
  const detalle = legs.map((l) => `${l.monto} ${l.moneda}`).join(' + ');

  const { data: ab, error: abErr } = await supabase
    .from('abonos_credito')
    .insert({
      orden_id: o.id, monto: abonoUsd, moneda: 'USD', caja_id: legs[0].cajaId, caja_mov_id: movIds[0] ?? null,
      saldo_restante: saldoRestante, actor: input.actorEmail, actor_name: input.actorName ?? null,
      nota: [input.nota?.trim(), `Multipago: ${detalle}`].filter(Boolean).join(' · '),
      comprobante_path: comprobantePath, comprobante_nombre: comprobanteNombre,
      comision_monto: comision ? Math.round((Number(comision.monto) || 0) * 100) / 100 : 0,
      comision_moneda: comision?.moneda ?? null,
      comision_usd: comision ? Math.round((Number(comision.montoUsd) || 0) * 100) / 100 : 0,
      comision_caja_mov_id: comisionMovId,
    })
    .select('*')
    .single();
  if (abErr) throw abErr;

  // GT-SIN-05 · Mismo criterio que en `registrarAbono`: el total se recalcula
  // desde la tabla de abonos DESPUÉS de insertar, con guarda para no retroceder.
  const { data: filasAb } = await supabase.from('abonos_credito').select('monto').eq('orden_id', o.id);
  const acumuladoReal = Math.round((filasAb ?? []).reduce((a, r) => a + (Number((r as { monto: number }).monto) || 0), 0) * 100) / 100;
  const restanteReal = Math.round((Number(o.total) - acumuladoReal) * 100) / 100;
  const saldado = acumuladoReal >= Number(o.total) - 0.01;
  // Al SALDAR el crédito, la orden sale de "cuenta abierta" (pendiente) y avanza
  // sola: si la mercancía ya llegó → 'recibida' (lista para finalizar); si no →
  // 'por_recibir' (Pendiente por recepción). Así se sincroniza sin paso manual.
  const nuevoEstado: EstadoOrden | null = saldado ? (o.recibida_en ? 'recibida' : 'por_recibir') : null;
  const patch: Record<string, unknown> = {
    abonado_total: acumuladoReal,
    historial: appendHistorial(o, saldado ? 'credito_saldado' : 'abono', input.actorEmail, { monto: abonoUsd, saldo_restante: restanteReal, multipago: legs.map((l) => ({ moneda: l.moneda, monto: l.monto })), ...(nuevoEstado ? { enviada_a: nuevoEstado } : {}) }),
  };
  if (nuevoEstado) patch.estado = nuevoEstado;
  const { data, error } = await supabase.from(TABLE)
    .update(patch).eq('id', o.id).lte('abonado_total', acumuladoReal).select('*').maybeSingle();
  if (error) throw error;
  let orden = data as Orden | null;
  if (!orden) {
    const { data: actual } = await supabase.from(TABLE).select('*').eq('id', o.id).single();
    orden = actual as Orden;
  }
  return { orden, abono: ab as AbonoCredito };
}

/** Traza de abonos de una orden a crédito (orden cronológico). */
export async function listAbonos(ordenId: string): Promise<AbonoCredito[]> {
  const { data, error } = await supabase
    .from('abonos_credito')
    .select('*')
    .eq('orden_id', ordenId)
    .order('at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as AbonoCredito[];
}

/**
 * Estados desde los que se puede cancelar.
 *  - OP en revisión/aprobada (antes de elegir oferta).
 *  - OC ya aprobada por el gerente o con el proveedor desistido, SIEMPRE que aún
 *    no se haya pagado (cancelar tras el pago implicaría un reembolso, fuera de
 *    este flujo). Por eso NO se incluyen `pagada`, `oc_emitida`, recepción, etc.
 */
const ESTADOS_CANCELABLES: EstadoOrden[] = [
  'revision_almacen',
  'pendiente',
  'aprobada',
  'oc_creada',
  'confirmada_metodo',
  'oc_aprobada',
  'desistida_proveedor',
];

export async function reabrirOrdenCancelada(id: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('reabrir_orden_cancelada', {
    p_orden_id: id,
    p_motivo: motivo.trim(),
  });
  if (error) throw new Error(error.message);
}

export async function cancelarOrden(
  o: Orden,
  actorEmail: string,
  motivo: string
): Promise<Orden> {
  if (!ESTADOS_CANCELABLES.includes(o.estado))
    throw new Error('La orden no se puede cancelar en su estado actual (ya pagada o recibida)');
  if (!motivo.trim()) throw new Error('Debes indicar un motivo');
  const patch = {
    estado: 'cancelada' as EstadoOrden,
    historial: appendHistorial(o, 'cancelada', actorEmail, { motivo }),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .eq('estado', o.estado)
    .select('*')
    .single();
  if (error) throw error;

  // Al cancelar o rechazar la Solicitud de Servicio en Compras, se elimina en Control de Maquinaria.
  await eliminarOrdenesMaquinariaDeSolicitudServicio(o).catch(() => undefined);

  return data as Orden;
}

export async function desistirProveedor(
  o: Orden,
  actorEmail: string,
  motivo: string
): Promise<Orden> {
  // Se permite registrar el desistimiento (y reasignar proveedor) tanto sobre la OP
  // aprobada (ofertas cargadas) como sobre la OC ya creada que está PENDIENTE POR
  // APROBACIÓN DEL GERENTE GENERAL (oc_creada): si el proveedor no cumple o se eligió
  // mal, se reabren las ofertas para re-elegir antes de que el GG firme.
  // Se permite en cualquier etapa de la OC ANTES del pago (aprobada → OC creada →
  // OC aprobada por GG → método confirmado). Una vez PAGADA hay que cancelar/reabrir
  // (eso revierte caja/inventario), no desistir.
  if (!['aprobada', 'oc_creada', 'oc_aprobada', 'confirmada_metodo'].includes(o.estado)) {
    if (o.estado === 'pagada') throw new Error('La OC ya está pagada: reabrila/cancelala (revierte caja e inventario) en vez de registrar desistimiento.');
    throw new Error('Solo se registra desistimiento sobre órdenes aprobadas o de OC antes del pago.');
  }
  if (!motivo.trim()) throw new Error('Debes indicar por qué no cumplió el proveedor');

  // CASO ORDEN HIJA (reparto multiproveedor): en vez de quedar como "desistida"
  // suelta, sus ítems VUELVEN A LA OP MADRE (con todos sus proveedores/ofertas) y la
  // madre se reabre en "aprobada" (cargar ofertas) para re-cotizar. La hija se marca
  // como reasignada (vuelve a la madre) y deja de aparecer en el tablero.
  if (o.op_padre_id) return devolverHijaAPadre(o, actorEmail, 'desistida_proveedor', motivo);

  // 1) Reabrir las ofertas previamente descartadas para que el jefe pueda re-elegir.
  const { error: reopenErr } = await supabase
    .from('ofertas_proveedor')
    .update({ estado: 'pendiente', motivo_descarte: null, decidida_por_email: null, decidida_en: null })
    .eq('orden_id', o.id)
    .eq('estado', 'descartada');
  if (reopenErr) throw reopenErr;

  // 2) Descartar la oferta aceptada (la del proveedor que desistió) con motivo.
  const { error: discardErr } = await supabase
    .from('ofertas_proveedor')
    .update({
      estado: 'descartada',
      motivo_descarte: `Proveedor desistió: ${motivo}`,
      decidida_por_email: actorEmail,
      decidida_en: new Date().toISOString(),
    })
    .eq('orden_id', o.id)
    .eq('estado', 'aceptada');
  if (discardErr) throw discardErr;

  const patch = {
    estado: 'desistida_proveedor' as EstadoOrden,
    historial: appendHistorial(o, 'desistida_proveedor', actorEmail, {
      motivo,
      proveedorAnteriorId: o.proveedor_id,
    }),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw error;
  return data as Orden;
}

/**
 * Devuelve una OC HIJA de un reparto multiproveedor a su ORDEN PADRE. Es el camino de
 * vuelta de los dos motivos por los que una hija se cae:
 *   · `eleccion_reabierta`   → se quiere reelegir proveedor (sin culpa de nadie)
 *   · `desistida_proveedor`  → el proveedor no cumplió (lleva motivo)
 *
 * Los ítems vuelven a la madre, la madre queda en `aprobada` con TODAS sus ofertas de
 * nuevo en `pendiente` (las aceptadas y las descartadas) para volver a elegir entre
 * todas, y la hija queda `reasignada` — sale del tablero. Devuelve la MADRE.
 *
 * Va por RPC y no por cuatro updates desde aquí a propósito: son escrituras sobre la
 * madre, la hija y sus ofertas que tienen que valer todas o ninguna. Una caída de red
 * en el medio dejaría la hija cerrada y sus ítems en ningún lado. La función de la base
 * además NO devuelve a la madre los ítems que otra hija VIVA ya está comprando, cosa
 * que el camino viejo sí hacía cuando el reparto había sido total.
 */
async function devolverHijaAPadre(
  hija: Orden,
  actorEmail: string,
  evento: 'eleccion_reabierta' | 'desistida_proveedor',
  motivo?: string
): Promise<Orden> {
  const { data, error } = await supabase.rpc('devolver_hija_a_padre', {
    p_hija_id: hija.id,
    p_actor: actorEmail,
    p_evento: evento,
    p_motivo: motivo ?? null,
  });
  if (error) throw error;
  return data as Orden;
}

/* ============================================================
   FASE 1 · Trazabilidad y comparativa histórica de precios
   ============================================================ */

export interface PrecioHistorico {
  proveedor_id: string;
  proveedor_nombre: string;
  precio: number;
  cantidad: number;
  fecha: string;
  codigo_orden: string;
  estado_orden: EstadoOrden;
}

/**
 * Comparativa histórica de precios para un SKU dado, agrupada por proveedor
 * (todas las apariciones del SKU en órdenes pasadas).
 */
export async function getHistoricoPreciosPorSku(sku: string): Promise<PrecioHistorico[]> {
  const { data: ordenes, error } = await supabase
    .from(TABLE)
    .select('id, codigo, proveedor_id, items, estado, created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;

  const provIds = Array.from(
    new Set((ordenes ?? []).map((o) => o.proveedor_id).filter(Boolean))
  );
  let provMap = new Map<string, string>();
  if (provIds.length) {
    const { data: provs } = await supabase
      .from('proveedores')
      .select('id, razon_social')
      .in('id', provIds);
    provMap = new Map((provs ?? []).map((p) => [p.id as string, p.razon_social as string]));
  }

  const out: PrecioHistorico[] = [];
  for (const o of ordenes ?? []) {
    const items = (o.items ?? []) as ItemOrden[];
    for (const it of items) {
      if (it.sku === sku) {
        out.push({
          proveedor_id: o.proveedor_id,
          proveedor_nombre: provMap.get(o.proveedor_id) ?? '—',
          precio: Number(it.precio),
          cantidad: Number(it.cantidad),
          fecha: o.created_at as string,
          codigo_orden: o.codigo as string,
          estado_orden: o.estado as EstadoOrden,
        });
      }
    }
  }
  return out;
}

/** Envía la orden a la papelera, con reverso atómico si corresponde, y limpia su nota en Conciliación y su orden en Control de Maquinaria. */
export async function eliminarOrdenCompra(o: Orden): Promise<void> {
  await cambiarPapeleraCompras('orden', [o.id], 'enviar');
  await Promise.all([
    supabase.from('conciliacion_pagos').delete().eq('doc_tipo', 'oc').eq('doc_id', o.id).then(() => undefined, () => undefined),
    eliminarOrdenesMaquinariaDeSolicitudServicio(o).catch(() => undefined),
  ]);
}

/** Cancela/anula desde Compras una OC ya pagada o contabilizada: reintegra el dinero a caja, revierte inventario y la retira de Conciliación. */
export async function cancelarOcConReintegro(o: Orden): Promise<void> {
  await eliminarOrdenCompra(o);
}

let oc0250ReconciliadaEnSesion = false;
let oc0250Promesa: Promise<boolean> | null = null;

/**
 * Reconciliación idempotente de OC-2026-0250 (proveedor equivocado con reintegro de Bs 354.000,00,
 * reemplazada por OC-2026-0252): si aún sigue activa en `ordenes`, ejecuta el reverso atómico a papelera
 * una única vez (reintegra los Bs 354.000,00 a Caja Bs, revierte cualquier entrada de inventario y la
 * retira de Compras y Conciliación).
 */
export async function reconciliarAnulacionOc0250(): Promise<boolean> {
  if (oc0250ReconciliadaEnSesion) return false;
  if (oc0250Promesa) return oc0250Promesa;
  oc0250Promesa = (async () => {
    try {
      const { data, error } = await supabase
        .from(TABLE)
        .select('id, oc_codigo, eliminado_en')
        .eq('oc_codigo', 'OC-2026-0250')
        .maybeSingle();
      if (error) return false;
      const row = data as { id: string; oc_codigo: string | null; eliminado_en?: string | null } | null;
      if (!row || row.eliminado_en) {
        oc0250ReconciliadaEnSesion = true;
        return false;
      }
      await cambiarPapeleraCompras('orden', [row.id], 'enviar');
      await supabase.from('conciliacion_pagos').delete().eq('doc_tipo', 'oc').eq('doc_id', row.id).then(() => undefined, () => undefined);
      oc0250ReconciliadaEnSesion = true;
      return true;
    } finally {
      oc0250Promesa = null;
    }
  })();
  return oc0250Promesa;
}

/**
 * Sincroniza las órdenes ya finalizadas (o pagadas/recibidas) cuyo solicitante
 * o CI esté incompleto o tenga solo correo, resolviendo su Nombre y Apellido
 * y C.I. desde la tabla de usuarios.
 */
export async function sincronizarOrdenesFinalizadas(): Promise<{ revisadas: number; actualizadas: number }> {
  try {
    const { data: ordenes, error } = await supabase
      .from(TABLE)
      .select('id, solicitante, solicitante_email, ci_solicitante, historial')
      .in('estado', ['finalizada', 'pagada', 'recibida']);
    if (error || !ordenes?.length) return { revisadas: 0, actualizadas: 0 };

    const emails = new Set<string>();
    ordenes.forEach((o) => {
      const e = o.solicitante_email || (o.solicitante?.includes('@') ? o.solicitante : null);
      if (e && e.includes('@')) emails.add(e.toLowerCase().trim());
      ((o.historial as EventoHistorial[] | null) ?? []).forEach((h) => {
        if (h.actor && h.actor.includes('@')) emails.add(h.actor.toLowerCase().trim());
      });
    });

    if (!emails.size) return { revisadas: ordenes.length, actualizadas: 0 };

    const { data: users, error: ue } = await supabase
      .from('usuarios')
      .select('email, nombre, apellido, ci')
      .in('email', Array.from(emails));
    if (ue || !users?.length) return { revisadas: ordenes.length, actualizadas: 0 };

    const userMap = new Map<string, { nombre: string; ci?: string | null }>();
    users.forEach((u: { email: string; nombre?: string | null; apellido?: string | null; ci?: string | null }) => {
      const nombre = `${u.nombre ?? ''} ${u.apellido ?? ''}`.trim();
      if (u.email && nombre) {
        userMap.set(u.email.toLowerCase().trim(), { nombre, ci: u.ci?.trim() ?? null });
      }
    });

    let actualizadas = 0;
    for (const o of ordenes) {
      const emailSol = (
        o.solicitante_email ||
        (o.solicitante?.includes('@') ? o.solicitante : '') ||
        ((o.historial as EventoHistorial[] | null)?.find((h) => h.evento === 'creada')?.actor) ||
        ''
      ).toLowerCase().trim();

      const u = emailSol ? userMap.get(emailSol) : null;
      if (!u) continue;

      const patch: Record<string, string> = {};
      const solicitante = o.solicitante?.trim();
      const tieneSoloCorreo = !solicitante || /^[^\s@]+@[^\s@]+$/.test(solicitante);
      if (!tieneSoloCorreo) continue;
      if (u.nombre) {
        patch.solicitante = u.nombre;
      }
      if (u.ci && !o.ci_solicitante) {
        patch.ci_solicitante = u.ci;
      }
      if (Object.keys(patch).length > 0) {
        let update = supabase.from(TABLE).update(patch).eq('id', o.id);
        update = o.solicitante == null ? update.is('solicitante', null) : update.eq('solicitante', o.solicitante);
        if (patch.ci_solicitante) {
          update = o.ci_solicitante == null ? update.is('ci_solicitante', null) : update.eq('ci_solicitante', o.ci_solicitante);
        }
        const { data: updated, error: updErr } = await update.select('id').maybeSingle();
        if (!updErr && updated) actualizadas++;
      }
    }

    return { revisadas: ordenes.length, actualizadas };
  } catch {
    return { revisadas: 0, actualizadas: 0 };
  }
}

/**
 * 05/11/2026 (como MGG 53863938): a dónde se entrega la compra, elegido al ACEPTAR la cotización
 * (LOS PINOS o MATANZA). Queda en `sede_entrega` —lo que el delivery ve como «Dirección de
 * recepción»— y en la trazabilidad de la orden. Devuelve la orden actualizada para que el paso
 * siguiente (crear la OC) no pise el historial con una copia vieja.
 */
export async function fijarSedeEntregaOc(o: Orden, sede: 'los_pinos' | 'matanza', actorEmail: string): Promise<Orden> {
  const upd: Record<string, unknown> = { sede_entrega: sede };
  if (o.sede_entrega !== sede) {
    upd.historial = appendHistorial(o, 'sede_entrega', actorEmail, { antes: o.sede_entrega ?? null, despues: sede });
  }
  const { data, error } = await supabase.from(TABLE).update(upd).eq('id', o.id).select('*').single();
  if (error) throw error;
  return data as Orden;
}
