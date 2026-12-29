import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { reglasIslrServicio, resolverIslrServicio, SUJETOS_ISLR_SERVICIO, tasaIslrServicio } from '@/modules/retenciones/seleccionIslrServicioGt';
import { ivaDesdePorcentaje, porcentajeDesdeIva } from './impuestosOc';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { previewArchivo } from '@/shared/lib/reportePreview';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { notify } from '@/shared/lib/notify';
import { money } from '@/shared/lib/format';
import { PREFIJOS_RIF, partirRif } from '@/shared/lib/rif';
import type { CostoLogistico, FichaOferta, ItemOrden, Orden, OfertaProveedor, OrigenProveedor, Proveedor } from '@/shared/lib/types';
import { CamposCreditoForm, validarCamposCredito } from './CamposCreditoForm';
import { normalizarCreditoDetalle } from './creditoVencimiento';
import { crearOferta, actualizarOferta, subirAdjuntosOferta, getPdfOfertaSignedUrl, CONDICIONES_PAGO, ligarRenglonesAInventario } from './ofertas.repository';
import { getStatsForProveedores, type ProveedorStats } from './evaluaciones.repository';
import { agruparVariantes, hayVariantes, representanteGrupo, totalesRepresentativos } from './variantesOferta';
import { esRecargaAgua } from './servicios.repository';
import { insert as crearProveedor } from '@/modules/proveedores/proveedores.repository';
import { fijarActividadProveedor } from '@/modules/proveedores/actividadesEconomicas.repository';
import { getBinance3, getTasaHoy, getTasasMercado, round2 } from '@/modules/tesoreria/tasas.repository';
import {
  cotizacionAUsd, factorEuroUsd, usdACotizacion,
  type MonedaCotizacion, type TasasCotizacion,
} from './cotizacionMoneda';
import { SelectorTasaCotizacion } from './SelectorTasaCotizacion';
import {
  calcularMontoBs, configTipoTasa, formatearBs, monedaBaseDeTipoTasa,
  normalizarTipoTasa, tasaSugeridaPorTipo,
  type MetadataTasaCotizacion, type TasasReferenciaCotizacion, type TipoTasaCotizacion,
} from './tasaCotizacion';
import { useRealtime } from '@/shared/lib/useRealtime';
import { aplicarPresentacion, nombrePresentacion, precioEnUso, presentacionesPara, rotuloConversion, tienePresentacion, type Presentacion } from '@/modules/inventario/presentaciones';
import { listPresentaciones, crearPresentacion } from '@/modules/inventario/presentaciones.repository';
import { getUnidades } from '@/modules/inventario/inventario.repository';
import { listProductosActivos } from './pedidos.repository';
import { esPiezaMaquinaria, etiquetaRenglonPorAsignar, requiereAsignarProducto, type ProductoAsignable } from './piezasMaquinaria';
import { productosParecidos } from './nombresParecidos';
import { guardarVinculosPiezasEnOrden } from './piezasMaquinaria.repository';
import { eleccionInicial, planFichas, renglonesBase, type ConSkuOrden, type DestinoRenglon, type EleccionNombreInventario, type FichaMin, type ModoNombreInventario } from './nombreInventario';
import { CategoriaProductoSelect } from '@/modules/inventario/CategoriaProductoSelect';
import { interruptorActivo } from '@/shared/lib/interruptores';
import { CLAVE_INTERRUPTOR as CLAVE_INTERRUPTOR_REVISION_ALMACEN } from '@/modules/solicitudesAlmacen/solicitudesAlmacen.repository';

/** Tope de imágenes/adjuntos por cotización (oferta de proveedor). */
const MAX_ADJ_OFERTA = 4;

/** Estrellas ★ según un promedio 1–5. */
function estrellas(avg: number): string {
  const full = Math.round(avg);
  return '★★★★★'.slice(0, full) + '☆☆☆☆☆'.slice(0, 5 - full);
}

interface Props {
  orden: Orden;
  proveedores: Proveedor[];
  proveedoresYaOfertados: Set<string>;
  registradoPorEmail: string;
  /** Si se pasa, el modal edita esa oferta (en vez de crear una nueva). */
  ofertaEditar?: OfertaProveedor | null;
  onClose: () => void;
  onCreated: () => void;
}

interface FormItem extends ItemOrden {
  /** Id estable de la fila (clave de React): NO depende del sku ni del índice, para
   *  que agregar/quitar variantes no remonte ni revuelva las demás filas. */
  uid: string;
  precio: number;          // Equivalente en $ a BCV (unitario); SIEMPRE el precio canónico
  precio_usd: number;      // Pago en USD efectivo (unitario, en $)
  precio_eur: number;      // Precio escrito por el proveedor si cotizó en € (vista original)
  marca: string;           // Marca ofertada para este producto (variante)
  modelo: string;          // Modelo ofertado
}

type ClasificacionIslr = Pick<ItemOrden, 'islr_codigo' | 'islr_sujeto' | 'islr_concepto'>;

function IslrRenglonOferta({ item, onChange }: { item: FormItem; onChange: (patch: ClasificacionIslr) => void }) {
  const id = useId();
  const regla = resolverIslrServicio(item);
  const reglas = useMemo(() => item.islr_sujeto == null ? [] : reglasIslrServicio(item.islr_sujeto), [item.islr_sujeto]);
  const opciones = useMemo(() => reglas.map((fila) => ({
    value: fila.clave, label: fila.concepto,
    hint: ['Art. ' + fila.articulo, fila.codigo, tasaIslrServicio(fila)].filter(Boolean).join(' · '),
  })), [reglas]);
  return (
    <details style={{ marginTop: '.25rem', fontSize: '.8rem' }}>
      <summary style={{ cursor: 'pointer' }}>ISLR · {regla ? tasaIslrServicio(regla) + ' · Art. ' + regla.articulo : 'Sin clasificar'}</summary>
      <div style={{ display: 'grid', gap: '.35rem', marginTop: '.35rem', minWidth: '13rem' }}>
        <label className="label" htmlFor={id + '-sujeto'}>Tipo de proveedor</label>
        <select id={id + '-sujeto'} className="select" value={item.islr_sujeto ?? ''} onChange={(e) => {
          onChange({ islr_sujeto: e.target.value === '' ? null : Number(e.target.value), islr_concepto: null, islr_codigo: null });
        }}>
          <option value="">Selecciona un tipo de proveedor</option>
          {SUJETOS_ISLR_SERVICIO.map((sujeto, i) => <option key={sujeto} value={i}>{sujeto}</option>)}
        </select>
        <label className="label" htmlFor={id + '-concepto'}>Concepto de ISLR</label>
        <SearchSelect id={id + '-concepto'} options={opciones} value={item.islr_concepto ?? ''}
          disabled={item.islr_sujeto == null} placeholder="Busca concepto o código SENIAT…" pageSize={12}
          onChange={(clave) => {
            const fila = reglas.find((opcion) => opcion.clave === clave);
            onChange({ islr_concepto: fila?.clave ?? null, islr_codigo: fila?.codigo ?? null });
          }} />
      </div>
    </details>
  );
}

let _ofertaUidSeq = 0;
function nuevoUid(): string {
  _ofertaUidSeq += 1;
  return `fi-${_ofertaUidSeq}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Celda «Se guarda en inventario como» de un renglón (03/11/2026, de MGG). Dejar como
 * viene (por defecto) · Cambiar: elegir un producto del inventario o escribir el nombre de
 * uno nuevo. Si hace falta un producto nuevo pide su categoría y unidad; se crea al guardar.
 */
function CeldaNombreInventario({
  item, eleccion, destino, fichaActual, opcionesProductos, unidades, bloqueada, parecidos = [], onChange,
}: {
  item: Pick<ItemOrden, 'sku' | 'nombre' | 'productoId' | 'unidad' | 'nombre_solicitado' | 'orden_servicio' | 'pieza_maquinaria' | 'nombre_generico'>;
  eleccion: EleccionNombreInventario | undefined;
  destino: DestinoRenglon | undefined;
  fichaActual: FichaMin | undefined;
  opcionesProductos: { value: string; label: string; hint?: string }[];
  unidades: string[];
  /** Oferta ya aceptada: el producto de la OC ya está fijado, solo se muestra. */
  bloqueada: boolean;
  /** Productos del inventario parecidos al nombre (sugerencia «¿Es alguno de estos?»). */
  parecidos?: FichaMin[];
  onChange: (patch: Partial<EleccionNombreInventario>) => void;
}) {
  const modo: ModoNombreInventario = eleccion?.modo ?? 'como_viene';
  const unidad = eleccion?.unidad ?? item.unidad ?? '';
  const chico = { fontSize: '.76rem' } as const;
  const mayus = (s: string) => s[0].toUpperCase() + s.slice(1);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '.25rem', minWidth: 230 }}>
      {requiereAsignarProducto(item) && (
        <div className="muted" style={{ fontSize: '.68rem' }}>
          {etiquetaRenglonPorAsignar(item)}{item.orden_servicio ? ` · ${item.orden_servicio}` : ''}
          {item.nombre_solicitado ? <> · pedido como «{item.nombre_solicitado}»</> : null}
        </div>
      )}
      {!bloqueada && (
        <select className="select" style={chico} value={modo} aria-label={`Se guarda en inventario como · ${item.nombre}`}
          onChange={(ev) => onChange({ modo: ev.target.value as ModoNombreInventario })}>
          <option value="como_viene">Dejar como viene</option>
          <option value="existente">Cambiar · elegir del inventario</option>
          <option value="nuevo">Cambiar · producto nuevo</option>
        </select>
      )}
      {!bloqueada && modo === 'existente' && (
        <SearchSelect value={eleccion?.productoId ?? ''} onChange={(v) => onChange({ productoId: v || null })}
          options={opcionesProductos} placeholder="🔍 Buscar en el inventario…" emptyText="Ningún producto coincide" />
      )}
      {!bloqueada && modo === 'nuevo' && (
        <input className="input" style={chico} placeholder="Nombre con que se guarda *" aria-label="Nombre del producto nuevo"
          value={eleccion?.nombre ?? ''} onChange={(ev) => onChange({ nombre: ev.target.value.toUpperCase() })} />
      )}
      {destino?.tipo === 'igual' && (
        <small style={{ ...chico, color: 'var(--success)' }}>
          ✓ {fichaActual?.nombre ?? item.nombre} <span className="mono muted">{fichaActual?.sku ?? item.sku}</span>
        </small>
      )}
      {destino?.tipo === 'sin_ficha' && (
        <small className="muted" style={chico}>Sin producto del inventario: no entra al inventario al recibir.</small>
      )}
      {destino?.tipo === 'ficha' && (
        <small style={{ ...chico, color: 'var(--success)' }}>
          ✓ Entra a <strong>{destino.ficha.nombre}</strong> <span className="mono muted">{destino.ficha.sku}</span>
          {destino.ficha.unidad && item.unidad && destino.ficha.unidad.toLowerCase() !== item.unidad.toLowerCase()
            ? <span className="muted"> · en {destino.ficha.unidad}</span> : null}
        </small>
      )}
      {destino?.tipo === 'incompleto' && (
        <small style={{ ...chico, color: 'var(--warning, #f59e0b)' }}>⚠️ {mayus(destino.falta)}.</small>
      )}
      {destino?.tipo === 'crear' && !bloqueada && parecidos.length > 0 && (
        <div style={{ ...chico, border: '1px dashed var(--warning, #f59e0b)', borderRadius: 6, padding: '.3rem .4rem' }}>
          💡 ¿Es alguno de estos? Ya están en el inventario:
          <div style={{ display: 'flex', flexDirection: 'column', gap: '.2rem', marginTop: '.25rem' }}>
            {parecidos.map((p) => (
              <button key={p.id} type="button" className="btn btn-ghost btn-sm" style={{ fontSize: '.72rem', justifyContent: 'flex-start', textAlign: 'left' }}
                title="Vincular el renglón a este producto" onClick={() => onChange({ modo: 'existente', productoId: p.id })}>
                ↪ {p.nombre} <span className="mono muted">{p.sku}{p.unidad ? ` · ${p.unidad}` : ''}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {destino?.tipo === 'crear' && (
        <>
          <small style={chico}>＋ Producto nuevo: <strong>{destino.nombre}</strong></small>
          {!bloqueada && (
            <>
              <CategoriaProductoSelect value={eleccion?.categoria ?? destino.categoria ?? ''} onChange={(v) => onChange({ categoria: v })} />
              <select className="select" style={chico} value={unidad} aria-label="Unidad del producto nuevo" onChange={(ev) => onChange({ unidad: ev.target.value })}>
                {!unidad && <option value="">— unidad —</option>}
                {[...new Set([unidad, ...unidades])].filter(Boolean).map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </>
          )}
          {destino.falta
            ? <small style={{ ...chico, color: 'var(--warning, #f59e0b)' }}>⚠️ {mayus(destino.falta)}.</small>
            : <small className="muted" style={{ fontSize: '.66rem' }}>Se crea al guardar · Inventario General, stock 0.</small>}
        </>
      )}
    </div>
  );
}

export function AgregarOfertaModal({
  orden,
  proveedores,
  proveedoresYaOfertados,
  registradoPorEmail,
  ofertaEditar,
  onClose,
  onCreated,
}: Props) {
  const editando = !!ofertaEditar;
  const opcionesProveedor = useMemo(
    // Al editar, el proveedor de la oferta debe seguir disponible para elegir.
    () => proveedores.filter((p) => p.estado === 'activo' && (p.id === ofertaEditar?.proveedor_id || !proveedoresYaOfertados.has(p.id))),
    [proveedores, proveedoresYaOfertados, ofertaEditar]
  );

  // Modo proveedor: si el checkbox está activo, se crea uno nuevo en línea.
  const [nuevoProveedor, setNuevoProveedor] = useState(false);
  const [proveedorId, setProveedorId] = useState<string>(ofertaEditar?.proveedor_id ?? opcionesProveedor[0]?.id ?? '');

  // Actividad económica (14/10/2026): OPCIONAL y a mano (sin lista, hasta que llegue la
  // nueva). Sale la de la ficha del proveedor; si se escribe o se cambia, queda allá.
  const actividadDe = (id: string) => proveedores.find((p) => p.id === id)?.actividad_economica ?? '';
  const [actividad, setActividad] = useState<string>(ofertaEditar?.actividad_economica ?? actividadDe(proveedorId));
  function elegirProveedor(id: string) {
    setProveedorId(id);
    setActividad(actividadDe(id));
  }

  // Campos del proveedor nuevo (cuando nuevoProveedor=true)
  const [provRazon, setProvRazon] = useState('');
  const [provRif, setProvRif] = useState('');
  const [provTelefono, setProvTelefono] = useState('');
  const [provEmail, setProvEmail] = useState('');
  const [provDireccion, setProvDireccion] = useState('');
  const [provOrigen, setProvOrigen] = useState<OrigenProveedor>('nacional');
  const rifPartes = partirRif(provRif);
  // Los inputs del proveedor nuevo son no-controlados (defaultValue): si el navegador
  // los AUTOCOMPLETA, el DOM se llena pero el estado de React puede quedar atrás. Estos
  // refs permiten leer el valor REAL del DOM en el submit y no rechazar datos válidos.
  const razonRef = useRef<HTMLInputElement>(null);
  const rifNumeroRef = useRef<HTMLInputElement>(null);
  const telefonoRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const direccionRef = useRef<HTMLInputElement>(null);

  // Calificación histórica de los proveedores (se guarda al finalizar cada pedido).
  const [stats, setStats] = useState<Map<string, ProveedorStats>>(new Map());
  useEffect(() => {
    const ids = opcionesProveedor.map((p) => p.id);
    if (!ids.length) return;
    getStatsForProveedores(ids).then(setStats).catch(() => setStats(new Map()));
  }, [opcionesProveedor]);
  const statSel = !nuevoProveedor ? stats.get(proveedorId) : undefined;

  // Al editar, se cargan los ítems de la oferta tal cual se guardaron. Al CREAR una
  // oferta nueva, los ítems "comprar" de la OP con el PRECIO en blanco (el precio es de
  // cada oferta, y la orden puede traer precios de ofertas o repartos previos).
  //
  // La MARCA y el MODELO no se blanquean: son lo que la solicitud PIDIÓ, y arrancar en
  // blanco obligaba a reescribirlos en cada cotización y a perderlos si nadie lo hacía.
  // Quedan editables: si el proveedor ofrece otra marca, se cambia aquí y vale la suya.
  const [items, setItems] = useState<FormItem[]>(
    (ofertaEditar
      ? ofertaEditar.items
      : orden.items.filter((i) => i.comprar !== false)
    ).map((i) => ({
      ...i, uid: nuevoUid(),
      precio: editando ? Number(i.precio) || 0 : 0,
      precio_usd: editando ? Number((i as ItemOrden).precio_usd) || 0 : 0,
      precio_eur: editando ? Number((i as ItemOrden).precio_eur) || 0 : 0,
      marca: (i as ItemOrden).marca ?? '',
      modelo: (i as ItemOrden).modelo ?? '',
      exento: !!(i as ItemOrden).exento,
    })),
  );
  /* «Se guarda en inventario como» (03/11/2026, de MGG). Con el flujo nuevo de Compras
     (interruptor compras_revision_almacen) y en solicitudes de productos, cada renglón dice
     con qué producto del inventario entra al recibir: los de nombre genérico de la SP y los
     repuestos de Maquinaria (30/10) lo NECESITAN; los demás pueden quedar como vienen o
     cambiarse. La elección se guarda por sku y se aplica al guardar la cotización. */
  const [flujoNuevo, setFlujoNuevo] = useState(false);
  useEffect(() => {
    let vivo = true;
    interruptorActivo(CLAVE_INTERRUPTOR_REVISION_ALMACEN).then((v) => { if (vivo) setFlujoNuevo(v); }).catch(() => { /* apagado */ });
    return () => { vivo = false; };
  }, []);
  // Renglón que lleva la celda: nunca un servicio (los servicios no entran al inventario),
  // salvo el repuesto de Maquinaria que viene dentro de una Solicitud de Servicio.
  const ordenDeServicio = orden.tipo === 'servicio';
  const llevaNombreInv = (it: ItemOrden) => requiereAsignarProducto(it) || (flujoNuevo && !ordenDeServicio && !it.es_servicio);
  const conNombreInv = items.some(llevaNombreInv);
  // Oferta ya aceptada: los renglones de la OC ya son los suyos; aquí solo se muestra.
  const nombreInvBloqueado = ofertaEditar?.estado === 'aceptada';
  const [catalogo, setCatalogo] = useState<FichaMin[]>([]);
  const [unidadesInv, setUnidadesInv] = useState<string[]>([]);
  useEffect(() => {
    if (!conNombreInv) return;
    let vivo = true;
    listProductosActivos()
      .then((ps) => { if (vivo) setCatalogo(ps.filter((p) => (p.almacen ?? 'General') === 'General')
        .map((p) => ({ id: p.id, sku: p.sku, nombre: p.nombre, unidad: p.unidad, estado: p.estado }))); })
      .catch(() => { if (vivo) setCatalogo([]); });
    getUnidades().then((u) => { if (vivo) setUnidadesInv(u); }).catch(() => { if (vivo) setUnidadesInv(['und']); });
    return () => { vivo = false; };
  }, [conNombreInv]);
  const catalogoPorId = useMemo(() => new Map(catalogo.map((p) => [p.id, p])), [catalogo]);
  const opcionesProductosInv = useMemo(
    () => catalogo.map((p) => ({ value: p.id, label: `${p.nombre} · ${p.sku}`, hint: p.unidad || undefined })),
    [catalogo],
  );
  const [elecciones, setElecciones] = useState<Record<string, EleccionNombreInventario>>({});
  const planInv = useMemo(
    () => (conNombreInv
      ? planFichas(renglonesBase(items.filter(llevaNombreInv)).map((item) => ({ item, eleccion: elecciones[item.sku] })), catalogo)
      : null),
    [conNombreInv, items, elecciones, catalogo, flujoNuevo], // llevaNombreInv depende de flujoNuevo
  );
  function updateEleccion(it: FormItem, patch: Partial<EleccionNombreInventario>) {
    setElecciones((prev) => ({ ...prev, [it.sku]: { ...eleccionInicial(it), ...(prev[it.sku] ?? {}), ...patch } }));
  }
  const [fechaEntrega, setFechaEntrega] = useState<string>(ofertaEditar?.fecha_entrega_prometida ?? '');
  const [condiciones, setCondiciones] = useState(ofertaEditar?.condiciones_pago ?? '');
  // Pago anticipado (adelanto parcial): solo en órdenes de SERVICIO cuando la condición es
  // 'anticipado'. Al aceptar la oferta, el monto se aplica como anticipo (no toca caja, se
  // resta del total y el resto queda a crédito). Si se deja en blanco, es prepago total (como hoy).
  const esServicioOrden = orden.tipo === 'servicio';
  const [anticipoMoneda, setAnticipoMoneda] = useState<'USD' | 'Bs'>(ofertaEditar?.anticipo_moneda === 'Bs' ? 'Bs' : 'USD');
  const [anticipoMonto, setAnticipoMonto] = useState<string>(Number(ofertaEditar?.anticipo_monto) > 0 ? String(ofertaEditar!.anticipo_monto) : '');
  const [notas, setNotas] = useState(ofertaEditar?.notas ?? '');
  // Descuento obtenido (monto $): se resta del total de la factura. Opcional.
  const [descuento, setDescuento] = useState(ofertaEditar?.descuento_obtenido != null && ofertaEditar.descuento_obtenido > 0 ? String(ofertaEditar.descuento_obtenido) : '');
  // IVA de la factura del proveedor: por % o por monto manual. Se SUMA al total y viaja a la
  // OC y a Tesorería (precargado al indicar el método de pago). El % arranca en 16 (general).
  const [conIva, setConIva] = useState<boolean>(!!ofertaEditar?.iva_aplicado);
  const [ivaPct, setIvaPct] = useState(String(Number(ofertaEditar?.iva_pct) > 0 ? ofertaEditar!.iva_pct : 16));
  const [ivaMontoStr, setIvaMontoStr] = useState(Number(ofertaEditar?.iva_monto) > 0 ? String(ofertaEditar!.iva_monto) : '');
  const ivaManualRef = useRef<boolean>(Number(ofertaEditar?.iva_monto) > 0);
  // 05/11/2026 (de MGG): los precios cotizados ya traen el IVA → se guarda pero no suma.
  const [ivaIncluido, setIvaIncluido] = useState<boolean>(!!ofertaEditar?.iva_incluido);
  // IGTF (impuesto a las grandes transacciones financieras): por % (3 sugerido) o monto manual.
  const [conIgtf, setConIgtf] = useState<boolean>(!!ofertaEditar?.igtf_aplicado);
  const [igtfPct, setIgtfPct] = useState(String(Number(ofertaEditar?.igtf_pct) > 0 ? ofertaEditar!.igtf_pct : 3));
  const [igtfMontoStr, setIgtfMontoStr] = useState(Number(ofertaEditar?.igtf_monto) > 0 ? String(ofertaEditar!.igtf_monto) : '');
  const igtfManualRef = useRef<boolean>(Number(ofertaEditar?.igtf_monto) > 0);
  // Adjuntos: PDF o varias imágenes de la cotización (multi-archivo).
  const [pdfFiles, setPdfFiles] = useState<File[]>([]);
  // Al EDITAR: adjuntos ya guardados que se conservan (se pueden quitar uno a uno).
  const [adjuntosExistentes, setAdjuntosExistentes] = useState<{ path: string; filename: string }[]>(ofertaEditar?.adjuntos ?? []);
  const [submitting, setSubmitting] = useState(false);

  // Tasa con la que se trabaja la cotización (Dólar BCV, Euro BCV, USDT / Paralelo o Tasa acordada).
  // Al editar se respetan el tipo y la tasa con que se guardó la oferta; al crear se cargan
  // las tasas vigentes del BCV (USD y EUR) y Binance P2P (USDT).
  const tasaMetaGuardada = ofertaEditar?.ficha?.tasa_cotizacion ?? null;
  const [tipoTasa, setTipoTasa] = useState<TipoTasaCotizacion>(() =>
    normalizarTipoTasa(tasaMetaGuardada?.tipo, ofertaEditar?.moneda_cotizacion),
  );
  const [tasa, setTasa] = useState<number>(
    Number(tasaMetaGuardada?.tasa_usd_bcv ?? ofertaEditar?.tasa_usd_bcv) || 0,
  );
  const [tasaEur, setTasaEur] = useState<number>(
    Number(tasaMetaGuardada?.tasa_eur_bcv ?? ofertaEditar?.tasa_eur_bcv) || 0,
  );
  const [tasaUsdtRef, setTasaUsdtRef] = useState<number>(
    Number(tasaMetaGuardada?.tasa_usdt) || 0,
  );
  const [tasaAplicada, setTasaAplicada] = useState<number>(() => {
    const guardada = Number(tasaMetaGuardada?.tasa_aplicada) || 0;
    if (guardada > 0) return guardada;
    if (ofertaEditar?.moneda_cotizacion === 'EUR') return Number(ofertaEditar?.tasa_eur_bcv) || 0;
    return Number(ofertaEditar?.tasa_usd_bcv) || 0;
  });
  const [tasaAcordadaManual, setTasaAcordadaManual] = useState<number>(
    tasaMetaGuardada?.tipo === 'acordada' ? (Number(tasaMetaGuardada.tasa_aplicada) || 0) : 0,
  );
  useEffect(() => {
    let vivo = true;
    Promise.all([
      getTasaHoy().catch(() => null),
      getBinance3().catch(() => null),
      getTasasMercado().catch(() => null),
    ]).then(([t, bin, merc]) => {
      if (!vivo) return;
      const usdVal = Number(t?.usd ?? merc?.bcvUsd) || 0;
      const eurVal = Number(t?.eur) || 0;
      const usdtVal = Number(bin?.promedio ?? merc?.usdtVes ?? bin?.sell ?? bin?.buy) || 0;
      setTasa((prev) => (prev > 0 ? prev : usdVal));
      setTasaEur((prev) => (prev > 0 ? prev : eurVal));
      setTasaUsdtRef((prev) => (prev > 0 ? prev : usdtVal));
      setTasaAplicada((prev) => {
        if (prev > 0) return prev;
        return tasaSugeridaPorTipo(tipoTasa, { usdBcv: usdVal, eurBcv: eurVal, usdt: usdtVal }, tasaAcordadaManual);
      });
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const tasasRef: TasasReferenciaCotizacion = { usdBcv: tasa, eurBcv: tasaEur, usdt: tasaUsdtRef };
  const cfgTasa = configTipoTasa(tipoTasa);
  const monedaCotizacion: MonedaCotizacion = monedaBaseDeTipoTasa(tipoTasa);
  const tasas: TasasCotizacion = { usd: tasa, eur: tipoTasa === 'eur_bcv' && tasaAplicada > 0 ? tasaAplicada : tasaEur };
  const factorEurUsd = factorEuroUsd(tasas);

  function seleccionarTipoTasa(next: TipoTasaCotizacion) {
    if (next === tipoTasa) return;
    const prevMoneda = monedaBaseDeTipoTasa(tipoTasa);
    const nextMoneda = monedaBaseDeTipoTasa(next);
    const nextTasaAplicada = tasaSugeridaPorTipo(next, tasasRef, tasaAcordadaManual);
    if (nextMoneda === 'EUR' && prevMoneda !== 'EUR') {
      const tasasNext: TasasCotizacion = { usd: tasa, eur: nextTasaAplicada > 0 ? nextTasaAplicada : tasaEur };
      const f = factorEuroUsd(tasasNext);
      setItems((prev) => prev.map((it) => ({
        ...it,
        precio_eur: Number(it.precio_eur) > 0
          ? it.precio_eur
          : (f > 0 ? usdACotizacion(it.precio, 'EUR', tasasNext) : 0),
      })));
    }
    setTipoTasa(next);
    setTasaAplicada(nextTasaAplicada);
  }

  function actualizarTasaAplicada(valor: number) {
    const limpio = Math.max(0, Number(valor) || 0);
    setTasaAplicada(limpio);
    if (tipoTasa === 'usd_bcv') setTasa(limpio);
    else if (tipoTasa === 'eur_bcv') setTasaEur(limpio);
    else if (tipoTasa === 'acordada') setTasaAcordadaManual(limpio);
  }

  // Si el usuario corrige la tasa BCV del euro DESPUÉS de escribir los precios,
  // recalculamos el equivalente en $ canónico sin tocar los € originales.
  useEffect(() => {
    if (monedaCotizacion !== 'EUR' || !(factorEurUsd > 0)) return;
    setItems((prev) => {
      let cambio = false;
      const next = prev.map((it) => {
        const eur = Number(it.precio_eur) || 0;
        if (!(eur > 0)) return it;
        const usd = cotizacionAUsd(eur, 'EUR', tasas);
        if (usd === it.precio) return it;
        cambio = true;
        return { ...it, precio: usd };
      });
      return cambio ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monedaCotizacion, factorEurUsd]);
  // Conversor auxiliar Bs↔moneda activa (usa la tasa aplicada elegida).
  const [convMonto, setConvMonto] = useState('');
  const [convDir, setConvDir] = useState<'bs_a_usd' | 'usd_a_bs'>('bs_a_usd');
  const tasaConversor = tasaAplicada > 0 ? tasaAplicada : tasa;
  const convResultado = (() => {
    const m = Number(convMonto) || 0;
    if (m <= 0 || !(tasaConversor > 0)) return null;
    return convDir === 'bs_a_usd' ? round2(m / tasaConversor) : round2(m * tasaConversor);
  })();

  function quitarAdjuntoExistente(idx: number) {
    setAdjuntosExistentes((prev) => prev.filter((_, k) => k !== idx));
  }
  async function verAdjunto(path: string) {
    try { previewArchivo(await getPdfOfertaSignedUrl(path), path.split('/').pop() || 'adjunto'); }
    catch { toast('No se pudo abrir el adjunto', 'error'); }
  }

  // Ficha del producto ofertado + costos logísticos (todo opcional).
  const [ficha, setFicha] = useState<FichaOferta>(ofertaEditar?.ficha ?? {});
  function setFichaField(k: keyof Omit<FichaOferta, 'logistica'>, v: string) {
    setFicha((f) => ({ ...f, [k]: v }));
  }
  function setLogistica(k: 'flete' | 'transporte' | 'embalaje' | 'seguros', v: CostoLogistico) {
    setFicha((f) => ({ ...f, logistica: { ...(f.logistica ?? {}), [k]: v } }));
  }
  /** Devuelve la ficha solo si tiene algún dato; si no, null (no se guarda vacía). */
  function fichaLimpia(): FichaOferta | null {
    const base: FichaOferta = {};
    (['marca', 'modelo', 'procedencia', 'materiales', 'dimensiones', 'peso', 'nivel_calidad'] as const).forEach((k) => {
      const v = (ficha[k] ?? '').toString().trim();
      if (v) base[k] = v;
    });
    const log = ficha.logistica ?? {};
    const logClean: NonNullable<FichaOferta['logistica']> = {};
    (['flete', 'transporte', 'embalaje', 'seguros'] as const).forEach((k) => {
      if (log[k]) logClean[k] = log[k];
    });
    if (Object.keys(logClean).length) base.logistica = logClean;
    if (ficha.credito) base.credito = ficha.credito;
    return Object.keys(base).length ? base : null;
  }

  function baseFechaCredito(): string {
    return orden.oc_aprobada_en ?? orden.oc_creada_en ?? (orden as { created_at?: string | null }).created_at ?? new Date().toISOString();
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const elegidos = Array.from(e.target.files ?? []);
    e.target.value = ''; // permite volver a elegir el mismo archivo y acumular
    if (!elegidos.length) return;
    const validos: File[] = [];
    for (const f of elegidos) {
      if (f.type !== 'application/pdf' && !f.type.startsWith('image/')) {
        toast(`"${f.name}": debe ser PDF o imagen`, 'error'); continue;
      }
      if (f.size > 10 * 1024 * 1024) {
        toast(`"${f.name}": no puede superar 10 MB`, 'error'); continue;
      }
      validos.push(f);
    }
    // Acumula con lo ya elegido, evitando duplicados por nombre+tamaño, con TOPE de 4
    // adjuntos por cotización (imágenes ya existentes + nuevas).
    setPdfFiles((prev) => {
      const clave = (f: File) => `${f.name}-${f.size}`;
      const vistos = new Set(prev.map(clave));
      const nuevos = validos.filter((f) => !vistos.has(clave(f)));
      const yaHay = adjuntosExistentes.length + prev.length;
      const cupo = Math.max(0, MAX_ADJ_OFERTA - yaHay);
      if (nuevos.length > cupo) {
        toast(`Máximo ${MAX_ADJ_OFERTA} imágenes por cotización.`, 'error');
      }
      return [...prev, ...nuevos.slice(0, cupo)];
    });
  }
  function quitarArchivo(idx: number) {
    setPdfFiles((prev) => prev.filter((_, k) => k !== idx));
  }

  // Totales: el de Bs a BCV es el precio_total de referencia; el de USD/divisa es
  // la suma de los precios USD por ítem. IMPORTANTE: cuando un producto tiene varias
  // marcas/modelos (mismo sku), son ALTERNATIVAS y NO se suman: se cuenta UNA por
  // producto (la más cara). La marca definitiva se elige al aceptar la oferta.
  const totalesRep = totalesRepresentativos(items);
  const precioTotal = totalesRep.bcv;   // Pago en Bs a BCV (una variante por producto)
  const totalUsd = totalesRep.usd;      // Pago en USD (una variante por producto)
  const conAlternativas = hayVariantes(items);
  const descuentoNum = Math.max(0, Number(descuento) || 0);
  // Total NETO de la factura tras el descuento obtenido (referencia BCV y, si aplica, USD).
  const netoBcv = Math.max(0, Math.round((precioTotal - descuentoNum) * 100) / 100);
  const netoUsd = Math.max(0, Math.round((totalUsd - descuentoNum) * 100) / 100);
  const tieneUsd = items.some((i) => i.precio_usd > 0);
  // Total en la moneda original del proveedor. Las variantes siguen contando UNA vez.
  // El equivalente en $ a BCV (`precioTotal`) es el que se guarda y compara.
  const enEur = monedaCotizacion === 'EUR';
  const precioEurUnitario = (it: FormItem) => Number(it.precio_eur) > 0
    ? Number(it.precio_eur)
    : (factorEurUsd > 0 ? usdACotizacion(it.precio, 'EUR', tasas) : 0);
  const totalEur = enEur && factorEurUsd > 0
    ? totalesRepresentativos(items.map((it) => ({ ...it, precio: precioEurUnitario(it) }))).bcv
    : 0;
  const fmtCant = (n: number) => (Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // ── Impuestos (IVA / IGTF) ──────────────────────────────────────────────────────────
  // Base imponible = neto tras descuento, en la moneda que define el total de la OC: USD si
  // la oferta tiene precio en divisa; si no, Bs a BCV. Los ítems marcados como exentos (Art. 18 Ley IVA)
  // se excluyen de la base gravada del IVA.
  const { bcvExento, usdExento } = useMemo(() => {
    let be = 0, ue = 0;
    for (const g of agruparVariantes(items)) {
      const r = representanteGrupo(g);
      if (r.exento) {
        const cant = Number(r.cantidad) || 0;
        be += cant * (Number(r.precio) || 0);
        ue += cant * (Number(r.precio_usd) || 0);
      }
    }
    return { bcvExento: Math.round(be * 100) / 100, usdExento: Math.round(ue * 100) / 100 };
  }, [items]);
  const montoExento = tieneUsd ? usdExento : bcvExento;
  const subtotalTotal = tieneUsd ? totalUsd : precioTotal;
  const subtotalGravado = Math.max(0, Math.round((subtotalTotal - montoExento) * 100) / 100);
  const subtotalNeto = tieneUsd ? netoUsd : netoBcv;
  const factorGravado = subtotalTotal > 0 ? Math.max(0, subtotalGravado / subtotalTotal) : 1;
  const baseGravadaNeta = Math.max(0, Math.round(subtotalNeto * factorGravado * 100) / 100);
  const baseImp = baseGravadaNeta;
  const ivaPctNum = Math.max(0, Math.min(100, Math.round((Number(ivaPct) || 0) * 100) / 100));
  useEffect(() => {
    if (ivaManualRef.current) return;
    const p = Number(ivaPct) || 0;
    setIvaMontoStr(p > 0 && baseImp > 0 ? String(ivaDesdePorcentaje(baseImp, p, ivaIncluido)) : (p > 0 && montoExento > 0 && baseImp === 0 ? '0' : ''));
  }, [ivaPct, baseImp, ivaIncluido, montoExento]);
  const ivaMonto = conIva ? Math.max(0, Math.round((Number(ivaMontoStr) || 0) * 100) / 100) : 0;
  function onIvaPct(v: string) { ivaManualRef.current = false; setConIva(true); setIvaPct(v); }
  function onIvaMonto(v: string) {
    ivaManualRef.current = true; setConIva(true); setIvaMontoStr(v);
    const m = Number(v) || 0;
    const baseCalc = baseImp > 0 ? baseImp : subtotalNeto;
    setIvaPct(m > 0 && baseCalc > 0 ? String(porcentajeDesdeIva(baseCalc, m, ivaIncluido)) : '0');
  }
  // IGTF: se calcula sobre el neto a pagar + IVA (lo que realmente se paga).
  const ivaSuma = ivaIncluido ? 0 : ivaMonto;
  const baseIgtf = Math.round((subtotalNeto + ivaSuma) * 100) / 100;
  const igtfPctNum = Math.max(0, Math.min(100, Math.round((Number(igtfPct) || 0) * 100) / 100));
  useEffect(() => {
    if (igtfManualRef.current) return;
    const p = Number(igtfPct) || 0;
    setIgtfMontoStr(p > 0 && baseIgtf > 0 ? String(Math.round(baseIgtf * (p / 100) * 100) / 100) : '');
  }, [igtfPct, baseIgtf]);
  const igtfMonto = conIgtf ? Math.max(0, Math.round((Number(igtfMontoStr) || 0) * 100) / 100) : 0;
  function onIgtfPct(v: string) { igtfManualRef.current = false; setConIgtf(true); setIgtfPct(v); }
  function onIgtfMonto(v: string) {
    igtfManualRef.current = true; setConIgtf(true); setIgtfMontoStr(v);
    const m = Number(v) || 0;
    setIgtfPct(m > 0 && baseIgtf > 0 ? String(Math.round((m / baseIgtf) * 10000) / 100) : '0');
  }
  const totalConImp = Math.round((subtotalNeto + ivaSuma + igtfMonto) * 100) / 100;
  const diferencia = tieneUsd ? precioTotal - totalUsd : 0;
  const ahorroPct = tieneUsd && precioTotal > 0 ? (diferencia / precioTotal) * 100 : 0;

  function updateItem(idx: number, patch: Partial<Pick<FormItem, 'cantidad' | 'precio' | 'precio_usd' | 'precio_eur' | 'marca' | 'modelo' | 'exento' | 'unidad' | keyof ClasificacionIslr>>) {
    setItems((prev) => prev.map((it, k) => {
      if (k !== idx) return it;
      const next = { ...it, ...patch };
      next.cantidad = Math.max(0, Number(next.cantidad) || 0);
      next.precio = Math.max(0, next.precio);
      next.precio_usd = Math.max(0, next.precio_usd);
      return next;
    }));
  }

  // Presentaciones de compra (SACO de 25 KG…): cada proveedor puede vender el producto
  // en otra unidad. Se elige por renglón; cantidad y precio pasan a esa unidad y al
  // recibir entra al inventario en la unidad de uso (ver inventario/presentaciones.ts).
  const [presentaciones, setPresentaciones] = useState<Presentacion[]>([]);
  const idsProductos = useMemo(() => [...new Set(items.map((i) => i.productoId).filter(Boolean) as string[])].sort().join(','), [items]);
  const cargarPresentaciones = useMemo(() => () => {
    const ids = idsProductos ? idsProductos.split(',') : [];
    if (!ids.length) { setPresentaciones([]); return; }
    listPresentaciones(ids).then(setPresentaciones).catch(() => setPresentaciones([]));
  }, [idsProductos]);
  useEffect(() => { cargarPresentaciones(); }, [cargarPresentaciones]);
  useRealtime(['producto_presentaciones'], () => { cargarPresentaciones(); });
  const proveedorPres = nuevoProveedor ? null : (proveedorId || null);
  const [nuevaPres, setNuevaPres] = useState<{ idx: number; unidad: string; factor: string; soloProveedor: boolean } | null>(null);
  const [guardandoPres, setGuardandoPres] = useState(false);

  function elegirPresentacion(idx: number, valor: string) {
    if (valor === '__actual') return;
    if (valor === '__nueva') {
      setNuevaPres({ idx, unidad: '', factor: '', soloProveedor: !!proveedorPres });
      return;
    }
    const p = valor ? presentaciones.find((x) => x.id === valor) ?? null : null;
    setItems((prev) => prev.map((it, k) => (k === idx ? aplicarPresentacion(it, p) : it)));
  }

  async function guardarNuevaPresentacion() {
    if (!nuevaPres) return;
    const it = items[nuevaPres.idx];
    if (!it?.productoId) return;
    setGuardandoPres(true);
    try {
      const p = await crearPresentacion({
        producto_id: it.productoId,
        proveedor_id: nuevaPres.soloProveedor ? proveedorPres : null,
        unidad: nuevaPres.unidad.toUpperCase(),
        factor: Number(nuevaPres.factor.replace(',', '.')),
      }, registradoPorEmail);
      setPresentaciones((prev) => [...prev, p]);
      const idx = nuevaPres.idx;
      setItems((prev) => prev.map((x, k) => (k === idx ? aplicarPresentacion(x, p) : x)));
      setNuevaPres(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo guardar la presentación', 'error');
    } finally {
      setGuardandoPres(false);
    }
  }

  // Agrega otra variante (misma producto, otra marca/modelo) justo debajo de la fila.
  function addVariante(idx: number) {
    setItems((prev) => {
      const base = prev[idx];
      if (!base) return prev;
      const variante: FormItem = { ...base, uid: nuevoUid(), precio: 0, precio_usd: 0, precio_eur: 0, marca: '', modelo: '' };
      const copy = [...prev];
      copy.splice(idx + 1, 0, variante);
      return copy;
    });
  }
  // Quita una fila (variante). Se permite mientras quede al menos una.
  function removeItem(idx: number) {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, k) => k !== idx)));
  }
  // ¿Cuántas filas hay de este mismo producto (sku)? Para saber si se puede quitar.
  function countSku(sku: string): number {
    return items.filter((i) => i.sku === sku).length;
  }

  async function handleSubmit() {
    // El proveedor puede cotizar SOLO en Bs (a la tasa elegida) o SOLO en $: basta con que uno
    // de los dos totales sea mayor a cero.
    if (enEur && !(factorEurUsd > 0)) {
      toast('Indica la tasa BCV del euro (Bs/€) para convertir la cotización', 'error');
      return;
    }
    if (tipoTasa === 'acordada' && !(tasaAplicada > 0)) {
      toast('Define el valor de la tasa acordada (Bs/$) para esta cotización', 'error');
      return;
    }
    if (precioTotal <= 0 && totalUsd <= 0) {
      toast(enEur
        ? 'Ingresa el precio en euros (o en USD) de al menos un renglón'
        : 'Ingresa el precio en la moneda de cotización o en USD (al menos uno)', 'error');
      return;
    }
    if (items.some((i) => !(Number(i.cantidad) > 0))) {
      toast('Cada renglón tiene que tener una cantidad mayor a 0', 'error');
      return;
    }
    if (!condiciones.trim()) {
      toast('Elige la condición de pago (define el flujo: contado, crédito, contra entrega…)', 'error');
      return;
    }
    const errCredito = validarCamposCredito(condiciones.trim(), ficha.credito);
    if (errCredito) {
      toast(errCredito, 'error');
      return;
    }
    // «Se guarda en inventario como»: cada renglón tiene que saber con qué producto entra
    // (los genéricos de la SP y los repuestos de Maquinaria lo necesitan: la base también
    // lo exige para los genéricos).
    if (!nombreInvBloqueado && planInv?.error) {
      toast(`Se guarda en inventario como · ${planInv.error}`, 'error');
      return;
    }
    // Anticipo parcial: solo en servicio + condición 'anticipado' + monto > 0.
    const usaAnticipo = esServicioOrden && condiciones.trim() === 'anticipado' && Number(anticipoMonto) > 0;
    const actividadLimpia = actividad.replace(/\s+/g, ' ').trim();
    const tasaCotizacionMeta: MetadataTasaCotizacion = {
      tipo: tipoTasa,
      tasa_aplicada: tasaAplicada > 0 ? tasaAplicada : (tasa > 0 ? tasa : 0),
      tasa_usd_bcv: tasa > 0 ? tasa : null,
      tasa_eur_bcv: tasaEur > 0 ? tasaEur : null,
      tasa_usdt: tasaUsdtRef > 0 ? tasaUsdtRef : null,
    };
    // Crédito + tasa de cotización: se guardan normalizados dentro de la ficha (JSONB).
    // Si la condición dejó de ser crédito, se quita el bloque para no arrastrar vencimientos viejos.
    const fichaFinal: FichaOferta | null = (() => {
      const base = fichaLimpia();
      const conTasa: FichaOferta = { ...(base ?? {}), tasa_cotizacion: tasaCotizacionMeta };
      if (condiciones.trim() !== 'credito') {
        const { credito: _omit, ...resto } = conTasa;
        void _omit;
        return resto;
      }
      return { ...conTasa, credito: normalizarCreditoDetalle(ficha.credito, baseFechaCredito()) };
    })();
    setSubmitting(true);
    try {
      // 1) Resolver proveedor (existente o crear uno nuevo)
      let provId = proveedorId;
      if (nuevoProveedor) {
        // Leemos el valor REAL del DOM (refs) por si el navegador autocompletó los campos
        // sin disparar onChange: en ese caso el estado quedaría vacío y rechazaría datos válidos.
        const razonReal = (razonRef.current?.value ?? provRazon).trim();
        const rifNumeroReal = (rifNumeroRef.current?.value ?? rifPartes.numero).replace(/\D/g, '').slice(0, 10);
        const telefonoReal = (telefonoRef.current?.value ?? provTelefono).replace(/\D/g, '').slice(0, 15);
        const emailReal = (emailRef.current?.value ?? provEmail).trim();
        const direccionReal = (direccionRef.current?.value ?? provDireccion).trim();
        if (!razonReal || !rifNumeroReal) {
          toast('Razón social y RIF (con número) son obligatorios para el nuevo proveedor', 'error');
          setSubmitting(false);
          return;
        }
        if (!emailReal) {
          toast('El correo electrónico del proveedor es obligatorio', 'error');
          setSubmitting(false);
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailReal)) {
          toast('El correo del proveedor no tiene un formato válido', 'error');
          setSubmitting(false);
          return;
        }
        const creado = await crearProveedor({
          razon_social: razonReal.toUpperCase(),
          rif: `${rifPartes.letra}-${rifNumeroReal}`,
          contacto: null,
          telefono: telefonoReal || null,
          email: emailReal || null,
          direccion: direccionReal.toUpperCase() || null,
          categorias: [],
          origen: provOrigen,
          estado: 'activo',
          actividad_economica: actividadLimpia || null,
        });
        provId = creado.id;
        notify(`Proveedor "${creado.razon_social}" registrado`, 'success', { link: '#/app/proveedores' });
      } else if (!provId) {
        toast('Selecciona un proveedor', 'error');
        setSubmitting(false);
        return;
      } else if (actividadLimpia && actividadLimpia !== actividadDe(provId).trim()) {
        await fijarActividadProveedor(provId, actividadLimpia);
      }

      // 2) Subir adjuntos (PDF y/o varias imágenes). El primero queda también en
      //    pdf_path/pdf_filename para compatibilidad con vistas/PDF que leen ese campo.
      let pdf_path: string | null = null;
      let pdf_filename: string | null = null;
      let adjuntos: { path: string; filename: string }[] = [];
      if (pdfFiles.length) {
        adjuntos = await subirAdjuntosOferta(orden.id, provId, pdfFiles);
        pdf_path = adjuntos[0]?.path ?? null;
        pdf_filename = adjuntos[0]?.filename ?? null;
      }

      // 3) Crear oferta. Cada ítem guarda precio (Bs a BCV), precio_usd y descuento.
      //    Si el proveedor cotizó SOLO en $ (Bs en blanco), usamos ese valor en $ como
      //    el precio canónico del ítem (ambos están en $), para que el ranking, la OC y
      //    la recepción a inventario tengan un costo válido.
      let itemsGuardar: ConSkuOrden<ItemOrden>[] = items.map((i) => {
        const soloUsd = (!i.precio || i.precio <= 0) && i.precio_usd > 0;
        return {
          ...i,
          precio: soloUsd ? i.precio_usd : i.precio,
          precio_usd: i.precio_usd > 0 ? i.precio_usd : null,
          // La vista en euros se guarda tal cual la escribió el proveedor. En $ a BCV
          // se deja null: el precio canónico es `precio` (ya convertido si era €).
          precio_eur: enEur && !soloUsd ? Math.max(0, Number(i.precio_eur) || 0) : null,
          marca: i.marca.trim() || null,
          modelo: i.modelo.trim() || null,
          exento: !!i.exento,
        };
      });
      // «Se guarda en inventario como»: cada renglón queda ligado a su producto (el elegido,
      // uno que ya se llama igual o uno nuevo, que se crea ahora). Ningún producto existente
      // se renombra. El orden de los renglones no cambia (índice = el de `items`).
      if (conNombreInv && !nombreInvBloqueado) {
        const ligado = await ligarRenglonesAInventario(itemsGuardar, elecciones, catalogo, registradoPorEmail);
        itemsGuardar = ligado.items;
        if (ligado.creadas.length) {
          setCatalogo((prev) => [...prev, ...ligado.creadas.map((p) => ({ id: p.id, sku: p.sku, nombre: p.nombre, unidad: p.unidad, estado: p.estado }))]);
          notify(`${ligado.creadas.length === 1 ? 'Producto nuevo en el inventario' : `${ligado.creadas.length} productos nuevos en el inventario`}: ${ligado.creadas.map((p) => `${p.nombre} (${p.sku})`).join(', ')}`, 'success', { link: '#/app/inventario' });
        }
      }
      // Total de referencia (Bs a BCV, en $) recalculado tras la copia: para una oferta
      // solo-$ queda igual al total en USD; para Bs o mixtas, igual que antes. Las
      // variantes del mismo producto (alternativas) cuentan como UNA (la más cara).
      const precioTotalGuardar = totalesRepresentativos(itemsGuardar).bcv;
      // Total original en euros, recalculado con el MISMO criterio de alternativas.
      const precioTotalEurGuardar = enEur && factorEurUsd > 0
        ? totalesRepresentativos(itemsGuardar.map((i) => ({ ...i, precio: Number(i.precio_eur) || 0 }))).bcv
        : null;
      const datosMoneda = {
        moneda_cotizacion: monedaCotizacion,
        tasa_usd_bcv: tasa > 0 ? tasa : null,
        tasa_eur_bcv: tasaEur > 0 ? tasaEur : null,
        precio_total_eur: precioTotalEurGuardar,
      };
      if (editando) {
        // Al editar: los adjuntos CONSERVADOS (los que no se quitaron) + los nuevos.
        const adjuntosFinal = [...adjuntosExistentes, ...adjuntos];
        // El pdf_path/filename de compatibilidad sigue al primer adjunto resultante.
        const primero = adjuntosFinal[0] ?? null;
        await actualizarOferta(ofertaEditar!.id, {
          proveedor_id: provId,
          actividad_economica: actividadLimpia || null,
          items: itemsGuardar,
          precio_total: precioTotalGuardar,
          precio_divisa: tieneUsd ? totalUsd : null,
          ...datosMoneda,
          descuento_obtenido: descuentoNum,
          iva_pct: conIva ? ivaPctNum : 0,
          iva_monto: conIva ? ivaMonto : 0,
          iva_aplicado: conIva && ivaMonto > 0,
          iva_incluido: conIva && ivaMonto > 0 && ivaIncluido,
          igtf_pct: conIgtf ? igtfPctNum : 0,
          igtf_monto: conIgtf ? igtfMonto : 0,
          igtf_aplicado: conIgtf && igtfMonto > 0,
          fecha_entrega_prometida: fechaEntrega || null,
          condiciones_pago: condiciones.trim() || null,
          anticipo_monto: usaAnticipo ? Math.round(Number(anticipoMonto) * 100) / 100 : null,
          anticipo_moneda: usaAnticipo ? anticipoMoneda : null,
          notas: notas.trim() || null,
          ficha: fichaFinal,
          adjuntos: adjuntosFinal,
          pdf_path: primero?.path ?? null,
          pdf_filename: primero?.filename ?? null,
        });
        notify(`Oferta actualizada · ${orden.codigo}`, 'success', { link: '#/app/pedidos' });
        await recordarPiezasEnOrden(itemsGuardar);
        onCreated();
        return;
      }
      await crearOferta({
        orden_id: orden.id,
        proveedor_id: provId,
        actividad_economica: actividadLimpia || null,
        items: itemsGuardar,
        precio_total: precioTotalGuardar,
        ...datosMoneda,
        fecha_entrega_prometida: fechaEntrega || null,
        condiciones_pago: condiciones.trim() || null,
        anticipo_monto: usaAnticipo ? Math.round(Number(anticipoMonto) * 100) / 100 : null,
        anticipo_moneda: usaAnticipo ? anticipoMoneda : null,
        notas: notas.trim() || null,
        registrada_por_email: registradoPorEmail,
        pdf_path,
        pdf_filename,
        adjuntos,
        ficha: fichaFinal,
        precio_divisa: tieneUsd ? totalUsd : null,
        descuento_obtenido: descuentoNum,
        iva_pct: conIva ? ivaPctNum : 0,
        iva_monto: conIva ? ivaMonto : 0,
        iva_aplicado: conIva && ivaMonto > 0,
          iva_incluido: conIva && ivaMonto > 0 && ivaIncluido,
        igtf_pct: conIgtf ? igtfPctNum : 0,
        igtf_monto: conIgtf ? igtfMonto : 0,
        igtf_aplicado: conIgtf && igtfMonto > 0,
      });
      notify(`Oferta registrada para ${orden.codigo}`, 'success', { link: '#/app/pedidos' });
      await recordarPiezasEnOrden(itemsGuardar);
      onCreated();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Error al registrar', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  /** Deja en la solicitud los productos puestos a las piezas de Maquinaria (la próxima
   *  cotización ya arranca con ellos). La oferta ya quedó guardada: si esto falla, solo avisa. */
  async function recordarPiezasEnOrden(guardados: ConSkuOrden<ItemOrden>[]) {
    // Solo los renglones con nombre general (repuestos de Maquinaria y genéricos de la SP):
    // un renglón que ya traía producto y se cambió aquí queda cambiado en ESTA oferta
    // (con su `sku_orden`), sin tocar la solicitud ni las demás ofertas.
    const vinculos = new Map<string, ProductoAsignable>();
    guardados.forEach((it, i) => {
      const original = it.sku_orden ?? items[i]?.sku;
      if (!original || !requiereAsignarProducto(it) || !it.productoId) return;
      vinculos.set(original, { id: it.productoId, sku: it.sku, nombre: it.nombre, unidad: it.unidad_uso ?? it.unidad });
    });
    try {
      await guardarVinculosPiezasEnOrden(orden.id, vinculos);
    } catch {
      toast('La oferta se guardó, pero los productos de las piezas no quedaron en la solicitud: en la próxima cotización hay que elegirlos otra vez.', 'warning');
    }
  }

  return (
    <Modal
      title={`${editando ? 'Editar' : 'Agregar'} oferta · ${orden.codigo}`}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>Cancelar</button>
          <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Guardando…' : editando ? 'Guardar cambios' : 'Registrar oferta'}
          </button>
        </>
      }
    >
      {!editando && (
        <div className="form-row">
          <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={nuevoProveedor}
              onChange={(e) => setNuevoProveedor(e.target.checked)}
            />
            <span>Proveedor no registrado (lo creo ahora junto con la oferta)</span>
          </label>
        </div>
      )}

      {nuevoProveedor ? (
        <div className="card" style={{ background: 'var(--bg-2)', padding: '1rem', marginBottom: '.75rem' }}>
          <div className="card-title" style={{ marginBottom: '.5rem' }}>
            <span>Datos del nuevo proveedor</span>
          </div>
          <div className="form-grid">
            <div className="form-row">
              <label>Razón social *</label>
              <input
                className="input"
                name="prov-razon"
                ref={razonRef}
                defaultValue={provRazon}
                onChange={(e) => {
                  e.target.value = e.target.value.toUpperCase();
                  setProvRazon(e.target.value);
                }}
              />
            </div>
            <div className="form-row">
              <label>RIF *</label>
              <div style={{ display: 'flex', gap: '.4rem' }}>
                <select
                  className="select"
                  value={rifPartes.letra}
                  onChange={(e) => setProvRif(`${e.target.value}-${rifPartes.numero}`)}
                  style={{ width: 'auto', flex: '0 0 auto' }}
                  aria-label="Tipo de RIF"
                >
                  {PREFIJOS_RIF.map((p) => (
                    <option key={p.letra} value={p.letra}>{p.letra} · {p.desc}</option>
                  ))}
                </select>
                <input
                  className="input mono"
                  name="prov-rif-numero"
                  ref={rifNumeroRef}
                  defaultValue={rifPartes.numero}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                    e.target.value = digits;
                    setProvRif(`${rifPartes.letra}-${digits}`);
                  }}
                  placeholder="40778442"
                  inputMode="numeric"
                  style={{ flex: 1 }}
                />
              </div>
            </div>
          </div>
          <div className="form-grid">
            <div className="form-row">
              <label>Teléfono</label>
              <input
                className="input"
                name="prov-telefono"
                ref={telefonoRef}
                inputMode="numeric"
                defaultValue={provTelefono}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 15);
                  e.target.value = digits;
                  setProvTelefono(digits);
                }}
                maxLength={15}
                placeholder="Solo dígitos"
              />
            </div>
            <div className="form-row">
              <label>Email *</label>
              <input
                className="input"
                type="email"
                name="prov-email"
                ref={emailRef}
                defaultValue={provEmail}
                onChange={(e) => setProvEmail(e.target.value)}
                placeholder="correo@dominio.com"
                required
              />
            </div>
          </div>
          <div className="form-row">
            <label>Dirección</label>
            <input
              className="input"
              name="prov-direccion"
              ref={direccionRef}
              defaultValue={provDireccion}
              onChange={(e) => {
                e.target.value = e.target.value.toUpperCase();
                setProvDireccion(e.target.value);
              }}
            />
          </div>
          <div className="form-row">
            <label>Origen</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem' }}>
              {([
                { val: 'nacional', txt: '🇻🇪 Nacional' },
                { val: 'internacional', txt: '🌎 Internacional' },
              ] as const).map((o) => {
                const checked = provOrigen === o.val;
                return (
                  <label
                    key={o.val}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '.3rem',
                      padding: '.35rem .65rem',
                      background: checked ? 'var(--brand-soft, rgba(255,138,0,.12))' : 'var(--bg-1)',
                      border: `1px solid ${checked ? 'var(--brand, #ff8a00)' : 'var(--border)'}`,
                      borderRadius: 6, cursor: 'pointer',
                    }}
                  >
                    <input type="checkbox" checked={checked} onChange={() => setProvOrigen(o.val)} />
                    <span style={{ fontSize: '.82rem' }}>{o.txt}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="form-row">
          <label>Proveedor</label>
          {opcionesProveedor.length ? (
            <>
              <SearchSelect
                value={proveedorId}
                onChange={elegirProveedor}
                options={opcionesProveedor.map((p) => ({ value: p.id, label: `${p.razon_social} (${p.rif})` }))}
                placeholder="Buscar proveedor por nombre o RIF…"
                emptyText="Ningún proveedor coincide"
              />
              {editando && (
                <small className="muted">Puedes corregir el proveedor de la oferta. El resto de datos se edita abajo.</small>
              )}
              {statSel && (
                <div className="card" style={{ marginTop: '.4rem', padding: '.45rem .6rem', background: 'var(--bg-1)', fontSize: '.82rem' }}>
                  {statSel.total_evaluaciones > 0 ? (
                    <span>
                      <strong style={{ color: 'var(--warning)' }}>{estrellas(statSel.calidad_avg)}</strong>{' '}
                      <strong>{statSel.calidad_avg.toFixed(1)}/5</strong> calidad ·{' '}
                      {Math.round(statSel.puntualidad_pct * 100)}% puntual ·{' '}
                      <span className="muted">{statSel.total_evaluaciones} evaluación{statSel.total_evaluaciones !== 1 ? 'es' : ''} previa{statSel.total_evaluaciones !== 1 ? 's' : ''}</span>
                    </span>
                  ) : (
                    <span className="muted">Proveedor sin evaluaciones previas (calificación neutra hasta su primer pedido recibido).</span>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>
              No quedan proveedores activos sin oferta. Marca <strong>"Proveedor no registrado"</strong> arriba para crear uno nuevo.
            </p>
          )}
        </div>
      )}

      <div className="form-row">
        <label htmlFor="of-actividad">Actividad económica del proveedor <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
        <input id="of-actividad" className="input" value={actividad} maxLength={200}
          onChange={(e) => setActividad(e.target.value)} placeholder="Ej. Comercio al por mayor de repuestos" />
        <small className="muted">Si la escribes, queda también en la ficha del proveedor (módulo Proveedores).</small>
      </div>

      {/* Selector visual de tasa de trabajo (Dólar BCV · Euro BCV · USDT / Paralelo · Tasa acordada)
          con conversión en Bolívares siempre visible en toda la cotización. */}
      <SelectorTasaCotizacion
        tipo={tipoTasa}
        tasaAplicada={tasaAplicada}
        referencias={tasasRef}
        onSelectTipo={seleccionarTipoTasa}
        onChangeTasaAplicada={actualizarTasaAplicada}
        tasaUsdBcv={tasa}
        onChangeTasaUsdBcv={(v) => setTasa(Math.max(0, v))}
        totalEnMoneda={enEur ? totalEur : precioTotal}
        totalUsdBcv={enEur ? precioTotal : null}
        notaConversion={enEur && factorEurUsd > 0 ? `1 € = $${fmtCant(factorEurUsd)} a BCV` : null}
      />

      {/* Conversor Bs↔moneda activa a la tasa elegida: ayuda a pasar el precio
          que el proveedor dio en Bs a la moneda de la cotización (o al revés). */}
      <div className="card" style={{ padding: '.6rem .8rem', marginBottom: '.6rem', borderColor: 'var(--brand, #ff8a00)', display: 'flex', flexWrap: 'wrap', gap: '.6rem', alignItems: 'flex-end' }}>
        <div className="form-row" style={{ margin: 0 }}>
          <label style={{ fontSize: '.72rem' }}>Conversor · monto</label>
          <input className="input mono" type="number" min={0} step="any" value={convMonto} onChange={(e) => setConvMonto(e.target.value)} placeholder="0,00" style={{ width: 140 }} />
        </div>
        <div className="form-row" style={{ margin: 0 }}>
          <label style={{ fontSize: '.72rem' }}>Dirección</label>
          <select className="select" value={convDir} onChange={(e) => setConvDir(e.target.value as 'bs_a_usd' | 'usd_a_bs')} style={{ width: 155 }}>
            <option value="bs_a_usd">Bs → {cfgTasa.simbolo}</option>
            <option value="usd_a_bs">{cfgTasa.simbolo} → Bs</option>
          </select>
        </div>
        <div className="form-row" style={{ margin: 0 }}>
          <label style={{ fontSize: '.72rem' }}>Tasa aplicada ({cfgTasa.unidadTasa})</label>
          <input className="input mono" type="number" min={0} step="any" value={tasaConversor || ''} onChange={(e) => actualizarTasaAplicada(Number(e.target.value) || 0)} placeholder="0,00" style={{ width: 120 }} />
        </div>
        <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
          <div className="muted" style={{ fontSize: '.72rem' }}>Equivale a</div>
          <strong className="mono" style={{ fontSize: '1.05rem' }}>
            {convResultado != null
              ? (convDir === 'bs_a_usd'
                  ? (enEur ? `€ ${fmtCant(convResultado)}` : tipoTasa === 'usdt' ? `USDT ${fmtCant(convResultado)}` : money(convResultado))
                  : formatearBs(convResultado))
              : '—'}
          </strong>
        </div>
      </div>

      <div className="form-row">
        <label>Cotización por ítem <span className="muted" style={{ fontWeight: 400 }}>
          {enEur
            ? `(precio en € a tasa BCV — se convierte a $ a BCV y a Bs al guardar${tieneUsd ? '; la columna USD es pago en efectivo aparte' : ''})`
            : `(precio en ${cfgTasa.titulo} y/o en USD efectivo — completa al menos una columna)`}
        </span></label>
        {conNombreInv && !nombreInvBloqueado && (
          <p className="hint muted" style={{ fontSize: '.76rem', marginTop: 0, marginBottom: '.4rem' }}>
            📦 <strong>Se guarda en inventario como</strong>: el producto del inventario con que cada renglón entra al recibir la OC. Por defecto queda <strong>como viene de la solicitud</strong>; con <strong>Cambiar</strong> eliges un producto que ya existe o escribes el nombre de uno nuevo (indica su categoría: se crea al guardar). Ningún producto existente se renombra.
          </p>
        )}
        <div className="table-wrap">
          <table className="items-table" style={{ fontSize: '.84rem' }}>
            <thead>
              <tr>
                <th rowSpan={2} style={{ verticalAlign: 'bottom' }}>SKU</th>
                <th rowSpan={2} style={{ verticalAlign: 'bottom' }}>{esServicioOrden ? 'Servicio' : 'Producto'}</th>
                {conNombreInv && (
                  <th rowSpan={2} style={{ verticalAlign: 'bottom' }} title="El producto del inventario con que este renglón entra al recibir la OC.">Se guarda en inventario como</th>
                )}
                <th rowSpan={2} style={{ verticalAlign: 'bottom' }}>Marca / modelo</th>
                <th rowSpan={2} style={{ verticalAlign: 'bottom', textAlign: 'center' }} title="Exento de IVA (Art. 18 Ley del IVA). No genera base gravada de IVA (0%)">Exento</th>
                <th rowSpan={2} className="num" style={{ verticalAlign: 'bottom' }}>Cant.</th>
                <th colSpan={2} className="num" style={{ textAlign: 'center', background: 'rgba(96,165,250,.12)' }}>
                  {cfgTasa.emoji} {cfgTasa.titulo.toUpperCase()}
                </th>
                <th colSpan={2} className="num" style={{ textAlign: 'center', background: 'rgba(248,113,113,.12)' }}>Pago en USD</th>
                <th rowSpan={2} className="num" style={{ verticalAlign: 'bottom' }}>Diferencia</th>
                <th rowSpan={2} className="num" style={{ verticalAlign: 'bottom' }}>Var. %</th>
                <th rowSpan={2}></th>
              </tr>
              <tr>
                <th className="num" style={{ background: 'rgba(96,165,250,.12)' }}>Precio {cfgTasa.simbolo}</th>
                <th className="num" style={{ background: 'rgba(96,165,250,.12)' }}>Total {cfgTasa.simbolo}</th>
                <th className="num" style={{ background: 'rgba(248,113,113,.12)' }}>Precio</th>
                <th className="num" style={{ background: 'rgba(248,113,113,.12)' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, idx) => {
                const totalBs = it.cantidad * it.precio;
                const peur = precioEurUnitario(it);
                const totalE = it.cantidad * peur;
                const totalU = it.cantidad * it.precio_usd;
                const conUsd = it.precio_usd > 0;
                const dif = (it.precio - it.precio_usd) * it.cantidad;
                const pct = it.precio > 0 ? ((it.precio - it.precio_usd) / it.precio) * 100 : 0;
                // Otra marca/modelo del mismo producto: se agrega justo debajo del renglón base.
                const previo = items[idx - 1];
                const esVariante = !!previo && previo.sku === it.sku && previo.nombre === it.nombre;
                return (
                  <tr key={it.uid}>
                    <td className="mono" style={{ fontSize: '.78rem', whiteSpace: 'nowrap' }}>
                      {esVariante ? <span className="muted" title="Otra marca/modelo del mismo producto">↳</span> : (it.sku || '—')}
                    </td>
                    <td>
                      {esVariante ? <span className="muted">{it.nombre}</span> : it.nombre}
                      {!esVariante && esPiezaMaquinaria(it) && it.equipo_nombre && (
                        <div className="muted" style={{ fontSize: '.72rem' }}>🚜 {it.equipo_nombre}</div>
                      )}
                      {!esVariante && it.es_servicio && (it.categoria_servicio || it.equipo_nombre) && (
                        <div className="muted" style={{ fontSize: '.72rem' }}>
                          {[it.categoria_servicio && `🗂 ${it.categoria_servicio}`, it.equipo_nombre && `🚜 ${it.equipo_nombre}`].filter(Boolean).join(' · ')}
                        </div>
                      )}
                      {(it.es_servicio === true || (it.es_servicio !== false && orden.tipo === 'servicio' && !esPiezaMaquinaria(it) && !it.productoId)) && (
                        <IslrRenglonOferta item={it} onChange={(patch) => updateItem(idx, patch)} />
                      )}
                      {!esVariante && (it.bombonas || it.kg_recarga) && (() => {
                        const agua = esRecargaAgua(it.categoria_servicio, it.nombre);
                        return (
                        <div className="muted" style={{ fontSize: '.72rem' }}>
                          {agua ? '💧 ' : '⛽ '}{[it.bombonas && `${it.bombonas} ${agua ? 'cisterna(s)' : 'bombona(s)'}`, it.kg_recarga && `${it.kg_recarga} ${agua ? 'litros' : 'kg'}`].filter(Boolean).join(' · ')}
                        </div>
                        );
                      })()}
                    </td>
                    {conNombreInv && (
                      <td style={{ verticalAlign: 'top' }}>
                        {!llevaNombreInv(it) ? (
                          <span className="muted" style={{ fontSize: '.74rem' }}>{it.es_servicio ? 'Servicio: no entra al inventario' : '—'}</span>
                        ) : items.findIndex((x) => x.sku === it.sku) !== idx ? (
                          <span className="muted" style={{ fontSize: '.74rem' }} title="Otra marca/modelo del mismo renglón">↳ igual que el de arriba</span>
                        ) : (
                          <CeldaNombreInventario
                            item={it}
                            eleccion={elecciones[it.sku]}
                            destino={planInv?.destinos.get(it.sku)}
                            fichaActual={it.productoId ? catalogoPorId.get(it.productoId) : undefined}
                            opcionesProductos={opcionesProductosInv}
                            unidades={unidadesInv}
                            bloqueada={nombreInvBloqueado}
                            parecidos={planInv?.destinos.get(it.sku)?.tipo === 'crear'
                              ? productosParecidos((elecciones[it.sku]?.modo === 'nuevo' ? elecciones[it.sku]?.nombre : null) || it.nombre, catalogo, 3)
                              : []}
                            onChange={(patch) => updateEleccion(it, patch)}
                          />
                        )}
                      </td>
                    )}
                    <td>
                      {/* No controlado (defaultValue) como los precios: así un re-render
                          por realtime no borra lo que se está tecleando. La key={it.uid}
                          del <tr> conserva el DOM por variante. */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '.2rem', minWidth: 130 }}>
                        <input className="input" placeholder="Marca" aria-label={`Marca de ${it.nombre}`}
                          defaultValue={it.marca} onChange={(e) => updateItem(idx, { marca: e.target.value })} />
                        <input className="input" style={{ fontSize: '.78rem' }} placeholder="Modelo (opcional)" aria-label={`Modelo de ${it.nombre}`}
                          defaultValue={it.modelo} onChange={(e) => updateItem(idx, { modelo: e.target.value })} />
                      </div>
                    </td>
                    <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                      <label style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        title="Producto o servicio exento de IVA (Art. 18 Ley del IVA)">
                        <input type="checkbox" checked={!!it.exento}
                          onChange={(e) => updateItem(idx, { exento: e.target.checked })} />
                      </label>
                    </td>
                    <td className="num">
                      {/* La key cambia con el factor: al elegir otra presentación la cantidad y el
                          precio se convierten, y el input no controlado tiene que mostrarlos. */}
                      <input key={`c-${it.factor ?? 1}`} className="input mono" inputMode="decimal" style={{ width: 70, textAlign: 'right' }} aria-label={`Cantidad de ${it.nombre}`}
                        defaultValue={it.cantidad ? String(it.cantidad) : ''} onFocus={(e) => e.target.select()}
                        onChange={(e) => { const v = e.target.value.replace(/[^0-9.,]/g, ''); if (v !== e.target.value) e.target.value = v; updateItem(idx, { cantidad: Number(v.replace(',', '.')) || 0 }); }} />
                      {it.productoId && !it.es_servicio ? (() => {
                        const opciones = presentacionesPara(presentaciones, it.productoId, proveedorPres);
                        const unidadUso = it.unidad_uso ?? it.unidad ?? 'unidad de uso';
                        const actual = tienePresentacion(it)
                          ? opciones.find((p) => p.unidad.trim().toLowerCase() === (it.unidad ?? '').trim().toLowerCase() && p.factor === Number(it.factor))
                          : null;
                        const conversion = rotuloConversion(it, it.cantidad);
                        return (
                          <>
                            <select className="input" aria-label={`Unidad de compra de ${it.nombre}`} title="En qué unidad lo vende este proveedor"
                              style={{ fontSize: '.7rem', padding: '.1rem .2rem', height: 'auto', marginTop: '.2rem', maxWidth: 130 }}
                              value={tienePresentacion(it) ? (actual?.id ?? '__actual') : ''}
                              onChange={(e) => elegirPresentacion(idx, e.target.value)}>
                              <option value="">{unidadUso}</option>
                              {tienePresentacion(it) && !actual && <option value="__actual">{nombrePresentacion({ unidad: it.unidad ?? '', factor: Number(it.factor) }, unidadUso)}</option>}
                              {opciones.map((p) => (
                                <option key={p.id} value={p.id}>{nombrePresentacion(p, unidadUso)}{p.proveedor_id ? ' ★' : ''}</option>
                              ))}
                              <option value="__nueva">＋ Otra presentación…</option>
                            </select>
                            {conversion && (
                              <div className="muted mono" style={{ fontSize: '.64rem' }} title="Lo que entra al inventario">{conversion}</div>
                            )}
                          </>
                        );
                      })() : editando ? (
                        /* Al corregir una cotización (también una descartada) la medida
                           de los renglones sin producto de inventario se puede arreglar. */
                        <input key={`un-${it.factor ?? 1}`} className="input" style={{ fontSize: '.7rem', padding: '.1rem .2rem', height: 'auto', marginTop: '.2rem', maxWidth: 130 }}
                          aria-label={`Medida de ${it.nombre}`} placeholder="Medida"
                          defaultValue={it.unidad ?? ''} onFocus={(e) => e.target.select()}
                          onChange={(e) => updateItem(idx, { unidad: e.target.value.toUpperCase() })} />
                      ) : (it.unidad ? <div className="muted" style={{ fontSize: '.66rem' }}>{it.unidad}</div> : null)}
                    </td>
                    <td className="num">
                      <input key={`p-${it.factor ?? 1}-${monedaCotizacion}`} className="input mono" inputMode="decimal" placeholder="0,00" style={{ width: 90, textAlign: 'right' }}
                        defaultValue={enEur ? (peur ? String(peur) : '') : (it.precio ? String(it.precio) : '')} onFocus={(e) => e.target.select()}
                        onChange={(e) => {
                          const v = e.target.value.replace(/[^0-9.,]/g, '');
                          if (v !== e.target.value) e.target.value = v;
                          const n = Number(v.replace(',', '.')) || 0;
                          // En euros el valor escrito es el original; `precio` queda como
                          // equivalente en $ a BCV para que nada más en el sistema cambie.
                          if (enEur) updateItem(idx, { precio_eur: n, precio: cotizacionAUsd(n, 'EUR', tasas) });
                          else updateItem(idx, { precio: n });
                        }} />
                      {enEur ? (
                        peur > 0 && (
                          <div className="muted mono" style={{ fontSize: '.66rem' }}>
                            → {money(it.precio)} a BCV
                            {tasaAplicada > 0 && <> · {formatearBs(calcularMontoBs(peur, tasaAplicada))}</>}
                          </div>
                        )
                      ) : (
                        tasaAplicada > 0 && it.precio > 0 && (
                          <div className="muted mono" style={{ fontSize: '.66rem' }}>
                            ≈ {formatearBs(calcularMontoBs(it.precio, tasaAplicada))}
                          </div>
                        )
                      )}
                      {tienePresentacion(it) && it.precio > 0 && <div className="muted mono" style={{ fontSize: '.66rem' }} title="Precio por unidad de uso, para comparar con otros proveedores">{money(precioEnUso(it, it.precio))} / {it.unidad_uso}</div>}
                    </td>
                    <td className="num mono">
                      <div>{enEur ? `€ ${fmtCant(totalE)}` : tipoTasa === 'usdt' ? `USDT ${fmtCant(totalBs)}` : money(totalBs)}</div>
                      {tasaAplicada > 0 && (enEur ? totalE : totalBs) > 0 && (
                        <div className="muted" style={{ fontSize: '.66rem', whiteSpace: 'nowrap' }}>
                          {formatearBs(calcularMontoBs(enEur ? totalE : totalBs, tasaAplicada))}
                        </div>
                      )}
                    </td>
                    <td className="num">
                      <input key={`u-${it.factor ?? 1}`} className="input mono" inputMode="decimal" placeholder="—" style={{ width: 90, textAlign: 'right' }}
                        defaultValue={it.precio_usd ? String(it.precio_usd) : ''} onFocus={(e) => e.target.select()}
                        onChange={(e) => { const v = e.target.value.replace(/[^0-9.,]/g, ''); if (v !== e.target.value) e.target.value = v; updateItem(idx, { precio_usd: Number(v.replace(',', '.')) || 0 }); }} />
                      {tasaAplicada > 0 && it.precio_usd > 0 && <div className="muted mono" style={{ fontSize: '.66rem' }}>≈ {formatearBs(calcularMontoBs(it.precio_usd, tasaAplicada))}</div>}
                    </td>
                    <td className="num mono">{conUsd ? money(totalU) : '—'}</td>
                    <td className="num mono" style={{ color: dif >= 0 ? 'var(--success)' : 'var(--danger)' }}>{conUsd ? money(dif) : '—'}</td>
                    <td className="num mono">{conUsd ? `${pct.toFixed(2)}%` : '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .35rem', fontSize: '.74rem' }}
                        onClick={() => addVariante(idx)} title="Cotizar este mismo producto en otra marca/modelo">+ marca</button>
                      {countSku(it.sku) > 1 && (
                        <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .35rem', fontSize: '.74rem', color: 'var(--danger)' }}
                          onClick={() => removeItem(idx)} title="Quitar esta variante" aria-label="Quitar esta variante">✕</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td colSpan={conNombreInv ? 7 : 6} className="num">SUBTOTAL{conAlternativas ? ' *' : ''}</td>
                <td className="num mono">
                  {enEur ? (
                    <>
                      € {fmtCant(totalEur)}
                      <div className="muted" style={{ fontSize: '.66rem', fontWeight: 400 }}>{money(precioTotal)} a BCV</div>
                      {tasaAplicada > 0 && totalEur > 0 && (
                        <div className="muted" style={{ fontSize: '.66rem', fontWeight: 600 }}>
                          {formatearBs(calcularMontoBs(totalEur, tasaAplicada))}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      {tipoTasa === 'usdt' ? `USDT ${fmtCant(precioTotal)}` : money(precioTotal)}
                      {tasaAplicada > 0 && precioTotal > 0 && (
                        <div className="muted" style={{ fontSize: '.66rem', fontWeight: 600 }}>
                          {formatearBs(calcularMontoBs(precioTotal, tasaAplicada))}
                        </div>
                      )}
                    </>
                  )}
                </td>
                <td></td>
                <td className="num mono">{tieneUsd ? money(totalUsd) : '—'}</td>
                <td className="num mono" style={{ color: diferencia >= 0 ? 'var(--success)' : 'var(--danger)' }}>{tieneUsd ? money(diferencia) : '—'}</td>
                <td className="num mono">{tieneUsd ? `${ahorroPct.toFixed(2)}%` : '—'}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
        {conAlternativas && (
          <div className="hint" style={{ marginTop: '.35rem', color: 'var(--warning, #d97706)' }}>
            ⚠️ Hay <strong>productos con varias marcas/modelos</strong> (alternativas). El total <strong>NO suma todas</strong>:
            cuenta <strong>una por producto</strong> (la de mayor precio, como estimado). La <strong>marca definitiva se elige al aceptar</strong> la oferta y solo esa entra a la OC.
          </div>
        )}
        <small className="muted">
          {enEur ? (
            <>La columna <strong>EURO A BCV</strong> es el precio original en €; al guardar se convierte con las tasas BCV indicadas y queda en <strong>$ a BCV</strong> para el ranking, la OC y el PMP.
              {factorEurUsd > 0 && <> 1 € = ${fmtCant(factorEurUsd)} (Bs {fmtCant(tasaEur)}/€ ÷ Bs {fmtCant(tasa)}/$).</>}
              {' '}La columna <strong>Pago en USD</strong> es aparte (pago en efectivo), no la conversión del euro.</>
          ) : (
            <><strong>$ a BCV</strong> y <strong>Pago en USD</strong> son ambos en $. Si el proveedor cotiza en una sola moneda, <strong>llena solo esa columna</strong> (la otra puede quedar en blanco). La <strong>Diferencia</strong> = (BCV − USD)
              y la <strong>Variación %</strong> = (BCV − USD) / BCV por producto. El total en USD se guarda como precio en divisa.</>
          )}
          {' '}Si el proveedor ofrece el <strong>mismo producto en varias marcas/modelos</strong>, usa <strong>+ marca</strong> para cargar cada variante con su precio.
        </small>
      </div>

      {/* Totales BCV / USD / diferencia + descuento obtenido (se resta del total de la factura). */}
      <div className="card" style={{ background: 'var(--bg-2)', padding: '.8rem', marginBottom: '.75rem' }}>
        <div className="card-title" style={{ marginBottom: '.5rem' }}><span>💵 Totales</span></div>
        <div className="mono" style={{ fontSize: '.9rem', lineHeight: 1.7 }}>
          <div>
            {enEur ? 'Total cotizado en €' : `Total (${cfgTasa.titulo})`}:{' '}
            <strong>
              {enEur
                ? (totalEur > 0 ? `€ ${fmtCant(totalEur)}` : '—')
                : (precioTotal > 0 ? (tipoTasa === 'usdt' ? `USDT ${fmtCant(precioTotal)}` : money(precioTotal)) : '—')}
            </strong>
          </div>
          {enEur && (
            <div style={{ color: 'var(--info, #0284c7)' }}>
              Convertido a $ a BCV: <strong>{money(precioTotal)}</strong>
              {factorEurUsd > 0 && <> <span className="muted">(1 € = ${fmtCant(factorEurUsd)})</span></>}
            </div>
          )}
          {tasaAplicada > 0 && (enEur ? totalEur : precioTotal) > 0 && (
            <div style={{ color: '#f59e0b' }}>
              Conversión a Bolívares ({cfgTasa.badgeCorto} · {formatearBs(tasaAplicada)}):{' '}
              <strong>{formatearBs(calcularMontoBs(enEur ? totalEur : precioTotal, tasaAplicada))}</strong>
            </div>
          )}
          <div>Total USD: <strong style={{ color: 'var(--success)' }}>{tieneUsd ? money(totalUsd) : '—'}</strong></div>
          {montoExento > 0 && (
            <div style={{ color: 'var(--info, #0284c7)' }}>
              Monto exento (0% IVA): <strong>{money(montoExento)}</strong>
              <span className="muted" style={{ fontSize: '.8rem', marginLeft: '.4rem' }}>
                (Base gravada 16% IVA: {money(subtotalGravado)})
              </span>
            </div>
          )}
          {tieneUsd && precioTotal > 0 && (
            <div>
              Diferencia: <strong>{money(diferencia)}</strong>{' '}
              <span className={`badge ${diferencia >= 0 ? 'success' : 'danger'}`} style={{ marginLeft: '.3rem' }}>
                {diferencia >= 0 ? '−' : '+'}{Math.abs(ahorroPct).toFixed(2)}%
              </span>
            </div>
          )}
        </div>
        <div className="form-row" style={{ marginTop: '.6rem', marginBottom: 0 }}>
          <label>Descuento obtenido <span className="muted">(opcional, $)</span></label>
          <input className="input mono" type="number" min={0} step="any" value={descuento}
            onChange={(e) => setDescuento(e.target.value)} placeholder="0,00" style={{ maxWidth: 200 }} />
          {descuentoNum > 0 && (
            <small className="muted">
              Total con descuento: <strong className="mono">{money(netoBcv)}</strong>
              {tieneUsd && <> · en USD <strong className="mono">{money(netoUsd)}</strong></>}
              {' '}(antes {money(precioTotal)}{tieneUsd ? ` / ${money(totalUsd)}` : ''}).
            </small>
          )}
        </div>
      </div>

      <div className="form-grid">
        <div className="form-row">
          <label>Fecha de entrega prometida</label>
          <input type="date" className="input" value={fechaEntrega} onChange={(e) => setFechaEntrega(e.target.value)} />
        </div>
        <div className="form-row">
          <label>Condiciones del Pago *</label>
          <select
            className="select"
            value={condiciones}
            onChange={(e) => {
              const v = e.target.value;
              setCondiciones(v);
              if (v === 'credito' && !ficha.credito) {
                setFicha((f) => ({ ...f, credito: normalizarCreditoDetalle({ modalidad: 'dias', dias: 15 }, baseFechaCredito()) }));
              }
            }}
            required
          >
            <option value="">— elegir —</option>
            {CONDICIONES_PAGO.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
      </div>

      {condiciones === 'credito' && (
        <CamposCreditoForm
          value={ficha.credito}
          onChange={(credito) => setFicha((f) => ({ ...f, credito }))}
          fechaBaseIso={orden.oc_aprobada_en ?? orden.oc_creada_en ?? (orden as { created_at?: string | null }).created_at}
        />
      )}

      {/* Pago anticipado (adelanto parcial): solo en órdenes de SERVICIO cuando la condición
          es 'anticipado'. El monto se aplica al aceptar la oferta (no toca caja, se resta del
          total y el resto queda a crédito). En blanco = prepago total. */}
      {esServicioOrden && condiciones.trim() === 'anticipado' && (
        <div className="form-row">
          <label>Monto del anticipo dado <span className="muted">(opcional)</span></label>
          <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <select className="select" style={{ maxWidth: 120 }} value={anticipoMoneda}
              onChange={(e) => setAnticipoMoneda(e.target.value === 'Bs' ? 'Bs' : 'USD')}>
              <option value="USD">$ (USD)</option>
              <option value="Bs">Bs</option>
            </select>
            <input className="input mono" type="number" min={0} step="any" placeholder="Monto del anticipo"
              style={{ maxWidth: 200, textAlign: 'right' }} value={anticipoMonto}
              onChange={(e) => setAnticipoMonto(e.target.value)} />
          </div>
          <small className="muted">
            Se aplica al <strong>aceptar la oferta</strong>: el anticipo <strong>no descuenta caja</strong>, se resta del total y el <strong>resto queda a crédito</strong> (aparece en Tesorería y en el saldo pendiente). Si lo dejas en blanco, es <strong>prepago total</strong>.
          </small>
        </div>
      )}

      {/* IVA / IGTF de la factura del proveedor: por % o por monto manual. Se SUMAN al total
          de la OC y se arrastran a Tesorería (precargados al indicar el método de pago). */}
      <div className="form-row">
        <label>Impuestos de la factura <span className="muted">(opcional · se suman al total)</span></label>
        <div style={{ display: 'grid', gap: '.5rem' }}>
          {/* IVA */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '.4rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '.35rem', minWidth: 92 }}>
              <input type="checkbox" checked={conIva} onChange={(e) => setConIva(e.target.checked)} />
              <strong>IVA</strong>
            </label>
            <input className="input mono" type="number" min={0} max={100} step="any" value={ivaPct}
              onChange={(e) => onIvaPct(e.target.value)} disabled={!conIva}
              title="Porcentaje de IVA (16% general, editable)" style={{ width: 78 }} />
            <span className="muted">%</span>
            <span className="muted">o</span>
            <input className="input mono" type="number" min={0} step="any" value={ivaMontoStr}
              onChange={(e) => onIvaMonto(e.target.value)} disabled={!conIva}
              title="Monto del IVA (editable a mano)" placeholder="0,00" style={{ width: 120 }} />
            <span className="muted">= {ivaIncluido ? 'incluido ' : '+'}{money(ivaMonto)}</span>
          </div>
          {conIva && (
            <div style={{ marginLeft: 92 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem', fontSize: '.82rem', cursor: 'pointer' }}
                    title="Factura de punto de venta: cada renglón ya trae el IVA adentro. El IVA se guarda (retención, libro fiscal) pero NO se suma otra vez al total.">
                    <input type="checkbox" checked={ivaIncluido} onChange={(e) => setIvaIncluido(e.target.checked)} />
                    <span>Los precios cotizados <strong>ya traen el IVA</strong></span>
                  </label>
            </div>
          )}
          {/* IGTF */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '.4rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '.35rem', minWidth: 92 }}>
              <input type="checkbox" checked={conIgtf} onChange={(e) => setConIgtf(e.target.checked)} />
              <strong>IGTF</strong>
            </label>
            <input className="input mono" type="number" min={0} max={100} step="any" value={igtfPct}
              onChange={(e) => onIgtfPct(e.target.value)} disabled={!conIgtf}
              title="Porcentaje de IGTF (3% general, editable)" style={{ width: 78 }} />
            <span className="muted">%</span>
            <span className="muted">o</span>
            <input className="input mono" type="number" min={0} step="any" value={igtfMontoStr}
              onChange={(e) => onIgtfMonto(e.target.value)} disabled={!conIgtf}
              title="Monto del IGTF (editable a mano)" placeholder="0,00" style={{ width: 120 }} />
            <span className="muted">= +{money(igtfMonto)}</span>
          </div>
          {(ivaMonto > 0 || igtfMonto > 0 || montoExento > 0) && (
            <small className="muted">
              {montoExento > 0 ? `Exento ${money(montoExento)} · ` : ''}Base imponible {money(baseImp)}{ivaMonto > 0 ? (ivaIncluido ? ` · IVA ${money(ivaMonto)} ya incluido` : ` · IVA +${money(ivaMonto)}`) : ''}{igtfMonto > 0 ? ` · IGTF +${money(igtfMonto)}` : ''}
              {' '}→ <strong className="mono">Total con impuestos {money(totalConImp)}</strong>
              {tasaAplicada > 0 && totalConImp > 0 && (
                <> · <strong className="mono" style={{ color: '#f59e0b' }}>{formatearBs(calcularMontoBs(enEur && factorEurUsd > 0 ? totalConImp / factorEurUsd : totalConImp, tasaAplicada))}</strong></>
              )}.
              {' '}Se arrastra a la OC y a Tesorería.
            </small>
          )}
        </div>
      </div>

      <div className="form-row">
        <label>Ficha del producto ofertado <span className="muted">(opcional)</span></label>
        <div className="form-grid">
          <input className="input" placeholder="Marca" autoComplete="off" defaultValue={ficha.marca ?? ''} onChange={(e) => setFichaField('marca', e.target.value)} />
          <input className="input" placeholder="Modelo" autoComplete="off" defaultValue={ficha.modelo ?? ''} onChange={(e) => setFichaField('modelo', e.target.value)} />
        </div>
        <div className="form-grid" style={{ marginTop: '.4rem' }}>
          <input className="input" placeholder="Procedencia" autoComplete="off" defaultValue={ficha.procedencia ?? ''} onChange={(e) => setFichaField('procedencia', e.target.value)} />
          <input className="input" placeholder="Nivel de calidad" autoComplete="off" defaultValue={ficha.nivel_calidad ?? ''} onChange={(e) => setFichaField('nivel_calidad', e.target.value)} />
        </div>
        <div className="form-grid" style={{ marginTop: '.4rem' }}>
          <input className="input" placeholder="Dimensiones" autoComplete="off" defaultValue={ficha.dimensiones ?? ''} onChange={(e) => setFichaField('dimensiones', e.target.value)} />
          <input className="input" placeholder="Peso" autoComplete="off" defaultValue={ficha.peso ?? ''} onChange={(e) => setFichaField('peso', e.target.value)} />
        </div>
        <input className="input" placeholder="Materiales" autoComplete="off" defaultValue={ficha.materiales ?? ''} onChange={(e) => setFichaField('materiales', e.target.value)} style={{ marginTop: '.4rem' }} />
      </div>

      <div className="form-row">
        <label>Costos logísticos <span className="muted">(¿incluido en el precio o por cuenta del comprador?)</span></label>
        <div style={{ display: 'grid', gap: '.4rem' }}>
          {([['flete', 'Flete'], ['transporte', 'Transporte'], ['embalaje', 'Embalaje'], ['seguros', 'Seguros']] as const).map(([key, label]) => (
            <div key={key} style={{ display: 'flex', alignItems: 'center', gap: '.7rem', flexWrap: 'wrap' }}>
              <span style={{ width: 100, fontSize: '.85rem', fontWeight: 600 }}>{label}</span>
              {([['incluido', 'Incluido'], ['comprador', 'Por cuenta del comprador']] as const).map(([val, txt]) => (
                <label key={val} style={{ display: 'flex', alignItems: 'center', gap: '.3rem', cursor: 'pointer', fontSize: '.82rem' }}>
                  <input type="radio" name={`log-${key}`} checked={ficha.logistica?.[key] === val} onChange={() => setLogistica(key, val)} />
                  {txt}
                </label>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="form-row">
        <label>Notas</label>
        <textarea className="textarea" name="oferta-notas" placeholder="Comentarios sobre la oferta, exclusiones, garantías…" defaultValue={notas} onChange={(e) => setNotas(e.target.value)} />
      </div>

      <div className="form-row">
        <label>Cargue la cotización del proveedor (opcional · varios archivos)</label>
        {editando && (
          <div style={{ marginBottom: '.5rem' }}>
            {adjuntosExistentes.length > 0 ? (
              <div style={{ display: 'grid', gap: '.25rem' }}>
                <div className="muted" style={{ fontSize: '.74rem' }}>Adjuntos actuales (toca ✕ para quitar; puedes agregar más abajo):</div>
                {adjuntosExistentes.map((a, i) => (
                  <div key={a.path} style={{ display: 'flex', alignItems: 'center', gap: '.5rem', fontSize: '.78rem' }}>
                    <span className="muted">📎</span>
                    <button type="button" className="btn btn-sm btn-ghost" style={{ flex: 1, justifyContent: 'flex-start', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} onClick={() => void verAdjunto(a.path)} title="Ver">
                      {a.filename || `Adjunto ${i + 1}`}
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => quitarAdjuntoExistente(i)} title="Quitar este adjunto">✕</button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="muted" style={{ fontSize: '.74rem' }}>Sin adjuntos guardados. Puedes cargar nuevos abajo.</div>
            )}
          </div>
        )}
        <input type="file" className="input" accept="application/pdf,image/*" multiple onChange={handleFileChange}
          disabled={adjuntosExistentes.length + pdfFiles.length >= MAX_ADJ_OFERTA} />
        {pdfFiles.length > 0 && (
          <div style={{ display: 'grid', gap: '.25rem', marginTop: '.4rem' }}>
            {pdfFiles.map((f, i) => (
              <div key={`${f.name}-${f.size}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: '.5rem', fontSize: '.78rem' }}>
                <span className="muted">{f.type.startsWith('image/') ? '🖼' : '📄'}</span>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                <span className="muted mono">{(f.size / 1024).toFixed(0)} KB</span>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => quitarArchivo(i)} title="Quitar">✕</button>
              </div>
            ))}
            <div className="muted" style={{ fontSize: '.74rem' }}>{pdfFiles.length} archivo(s) seleccionado(s).</div>
          </div>
        )}
        <div className="muted" style={{ fontSize: '.72rem', marginTop: '.25rem' }}>
          PDF o imágenes · máximo 10 MB c/u · hasta {MAX_ADJ_OFERTA} por cotización. El jefe podrá verlas todas antes de aprobar.
        </div>
      </div>

      {nuevaPres && (() => {
        const it = items[nuevaPres.idx];
        const unidadUso = it?.unidad_uso ?? it?.unidad ?? '';
        const f = Number(nuevaPres.factor.replace(',', '.')) || 0;
        const provNombre = proveedores.find((p) => p.id === proveedorPres)?.razon_social;
        return (
          <Modal
            title={`Presentación de compra · ${it?.nombre ?? ''}`}
            onClose={() => setNuevaPres(null)}
            footer={
              <>
                <button type="button" className="btn btn-ghost" onClick={() => setNuevaPres(null)} disabled={guardandoPres}>Cancelar</button>
                <button type="button" className="btn btn-primary" onClick={() => void guardarNuevaPresentacion()}
                  disabled={guardandoPres || !nuevaPres.unidad.trim() || !(f > 0)}>
                  {guardandoPres ? 'Guardando…' : 'Guardar y usar'}
                </button>
              </>
            }
          >
            <div className="muted" style={{ fontSize: '.8rem', marginBottom: '.6rem' }}>
              En el inventario este producto se lleva en <strong>{unidadUso || 'su unidad'}</strong> y eso no cambia.
              Aquí se indica cómo lo vende el proveedor.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '.6rem' }}>
              <div className="form-row">
                <label htmlFor="pres-unidad">Se compra en</label>
                <input id="pres-unidad" className="input" placeholder="SACO, CAJA, TAMBOR…" value={nuevaPres.unidad}
                  onChange={(e) => setNuevaPres({ ...nuevaPres, unidad: e.target.value })} />
              </div>
              <div className="form-row">
                <label htmlFor="pres-factor">Trae ({unidadUso || 'unidades de uso'})</label>
                <input id="pres-factor" className="input mono" inputMode="decimal" placeholder="25" value={nuevaPres.factor}
                  onChange={(e) => setNuevaPres({ ...nuevaPres, factor: e.target.value.replace(/[^0-9.,]/g, '') })} />
              </div>
            </div>
            {nuevaPres.unidad.trim() && f > 0 && (
              <div className="mono" style={{ fontSize: '.84rem', margin: '.4rem 0' }}>
                1 {nuevaPres.unidad.trim().toUpperCase()} = {f.toLocaleString('es-VE', { maximumFractionDigits: 3 })} {unidadUso}
              </div>
            )}
            {proveedorPres ? (
              <label style={{ display: 'flex', gap: '.45rem', alignItems: 'center', fontSize: '.84rem', marginTop: '.4rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={nuevaPres.soloProveedor}
                  onChange={(e) => setNuevaPres({ ...nuevaPres, soloProveedor: e.target.checked })} />
                Solo para {provNombre ?? 'este proveedor'} (otro proveedor puede traerlo en otro tamaño)
              </label>
            ) : (
              <div className="muted" style={{ fontSize: '.76rem', marginTop: '.4rem' }}>Quedará para todos los proveedores.</div>
            )}
          </Modal>
        );
      })()}
    </Modal>
  );
}
