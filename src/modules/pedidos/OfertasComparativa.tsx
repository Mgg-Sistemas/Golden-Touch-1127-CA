import { CargaModulo } from '@/shared/ui/CargaModulo';
import { skuVisible } from './nombresGenericos';
import { Fragment, useEffect, useRef, useState } from 'react';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ConfirmDialog, Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { previewArchivo } from '@/shared/lib/reportePreview';
import { notify } from '@/shared/lib/notify';
import { date, money } from '@/shared/lib/format';
import { precioEnUso, rotuloConversion, tienePresentacion } from '@/modules/inventario/presentaciones';
import type {
  AdjuntoOferta,
  ItemOrden,
  OfertaProveedor,
  Orden,
  Proveedor,
} from '@/shared/lib/types';
import { listOfertasByOrden, aceptarOferta as aceptarOfertaRepo, getPdfOfertaSignedUrl, eliminarOferta, subirAdjuntosOferta } from './ofertas.repository';
import { getStatsForProveedores, type ProveedorStats } from './evaluaciones.repository';
import { scoreOfertas, type ScoredOferta } from './score';
import { aprobarOrdenConOferta, fijarSedeEntregaOc } from './pedidos.repository';
import { SEDES_ENTREGA, etiquetaSedeEntrega } from '@/shared/lib/types';
import { useRealtime } from '@/shared/lib/useRealtime';
import { RepartirProveedoresModal } from './RepartirProveedoresModal';
import { agruparVariantes, hayVariantes, totalesRepresentativos } from './variantesOferta';
import { calcularDesgloseModalidadesOferta, type ModalidadPagoAnalista } from './modalidadPago';
import { esCotizacionDeEstaOc } from './ofertasPadreHija';
import { esOfertaEditable } from './ofertasEditables';
import {
  detalleCotizacionEur, factorEuroUsd, simboloCotizacion, usdACotizacion,
  type MonedaCotizacion, type TasasCotizacion,
} from './cotizacionMoneda';
import { calcularMontoBs, formatearBs, resumenTasaGuardada } from './tasaCotizacion';
import { normalizarMotivoEleccionOferta, validarMotivoEleccionOferta } from './motivoEleccionOferta';

/** Impuestos absolutos ($) de una oferta (IVA + IGTF) que se SUMAN al total al pasar
 *  a la OC. Se muestran en la comparación para que el total refleje lo que se pagará. */
function impuestosOferta(of: OfertaProveedor): number {
  // 05/11/2026: el IVA que ya viene en los precios no se vuelve a sumar.
  const iva = of.iva_aplicado && !of.iva_incluido ? Math.max(0, Number(of.iva_monto) || 0) : 0;
  const igtf = of.igtf_aplicado ? Math.max(0, Number(of.igtf_monto) || 0) : 0;
  return Math.round((iva + igtf) * 100) / 100;
}

/** Resumen compacto de la ficha del producto para mostrar en la comparativa. */
function resumenFicha(ficha: OfertaProveedor['ficha']): string {
  if (!ficha) return '';
  const partes: string[] = [];
  if (ficha.marca) partes.push(`Marca: ${ficha.marca}`);
  if (ficha.modelo) partes.push(`Modelo: ${ficha.modelo}`);
  if (ficha.procedencia) partes.push(`Proc.: ${ficha.procedencia}`);
  if (ficha.nivel_calidad) partes.push(`Calidad: ${ficha.nivel_calidad}`);
  if (ficha.materiales) partes.push(`Mat.: ${ficha.materiales}`);
  if (ficha.dimensiones) partes.push(`Dim.: ${ficha.dimensiones}`);
  if (ficha.peso) partes.push(`Peso: ${ficha.peso}`);
  const log = ficha.logistica;
  if (log) {
    const lbl = (v?: string | null) => (v === 'incluido' ? 'incl.' : v === 'comprador' ? 'comprador' : null);
    const ls: string[] = [];
    if (lbl(log.flete)) ls.push(`Flete ${lbl(log.flete)}`);
    if (lbl(log.transporte)) ls.push(`Transp. ${lbl(log.transporte)}`);
    if (lbl(log.embalaje)) ls.push(`Embal. ${lbl(log.embalaje)}`);
    if (lbl(log.seguros)) ls.push(`Seg. ${lbl(log.seguros)}`);
    if (ls.length) partes.push(ls.join(', '));
  }
  return partes.join(' · ');
}

/** Tasas BCV con que se convirtió una oferta cotizada en euros. */
function tasasOferta(of: OfertaProveedor): TasasCotizacion {
  return { usd: Number(of.tasa_usd_bcv) || 0, eur: Number(of.tasa_eur_bcv) || 0 };
}

/** Precio unitario en €: el que escribió el proveedor o, si falta, la reconversión. */
function precioEurItem(it: ItemOrden, tasas: TasasCotizacion): number {
  if (Number(it.precio_eur) > 0) return Number(it.precio_eur);
  const f = factorEuroUsd(tasas);
  return f > 0 ? usdACotizacion(Number(it.precio) || 0, 'EUR', tasas) : 0;
}

/** Total en euros de una oferta. Se prefiere el total guardado; si es una oferta
 *  anterior al switch, se reconvierte con sus tasas BCV guardadas (o con los ítems). */
function totalEurOferta(of: OfertaProveedor): number {
  if (Number(of.precio_total_eur) > 0) return Number(of.precio_total_eur);
  const tasas = tasasOferta(of);
  const f = factorEuroUsd(tasas);
  if (f > 0) return usdACotizacion(Number(of.precio_total) || 0, 'EUR', tasas);
  return totalesRepresentativos((of.items ?? []).map((it) => ({ ...it, precio: precioEurItem(it, tasas) }))).bcv;
}

function fmtCant(n: number): string {
  return (Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

interface Props {
  orden: Orden;
  proveedorMap: Map<string, Proveedor>;
  canDecidir: boolean;            // solo el jefe (admin): aceptar oferta = aprobar
  canCrearOferta?: boolean;       // admin o analista: cargar ofertas de proveedores
  actorEmail: string;
  reloadKey?: number;
  onAccepted: () => void;
  onAddOferta: () => void;
  /** Editar una oferta pendiente o descartada (proveedor, marca/modelo, cantidad, precio, medida…). */
  onEditarOferta?: (o: OfertaProveedor) => void;
  /** Reelegir oferta: devuelve la OC a «aprobada» para elegir de nuevo o añadir más ofertas. */
  onReelegir?: () => void;
}

export function OfertasComparativa({
  orden,
  proveedorMap,
  canDecidir,
  canCrearOferta,
  actorEmail,
  reloadKey,
  onAccepted,
  onAddOferta,
  onEditarOferta,
  onReelegir,
}: Props) {
  const [ofertas, setOfertas] = useState<OfertaProveedor[]>([]);
  const [stats, setStats] = useState<Map<string, ProveedorStats>>(new Map());
  const [loading, setLoading] = useState(true);
  const [confirmando, setConfirmando] = useState<ScoredOferta | null>(null);
  // Justificación del analista al elegir la oferta (+ adjuntos PDF/imagen de respaldo).
  const [obs, setObs] = useState('');
  const [obsFiles, setObsFiles] = useState<File[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  // 05/11/2026 (como MGG): al aceptar la cotización se indica, obligatorio, a dónde se entrega.
  // Viene precargado con lo que dijo la SP; el delivery lo ve como «Dirección de recepción».
  const pideSede = (orden.tipo ?? 'producto') !== 'servicio';
  const [sedeAceptar, setSedeAceptar] = useState<'los_pinos' | 'matanza' | null>(null);
  useEffect(() => {
    if (confirmando) setSedeAceptar(orden.sede_entrega === 'los_pinos' || orden.sede_entrega === 'matanza' ? orden.sede_entrega : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmando?.oferta.id]);
  // Selección de marca cuando un producto tiene varias alternativas (mismo sku).
  const [seleccion, setSeleccion] = useState<{ s: ScoredOferta; elecciones: Record<string, number>; observacion: string; adjuntos: AdjuntoOferta[]; modalidadPago: ModalidadPagoAnalista } | null>(null);
  // Modalidad de pago elegida por el analista para la oferta que está confirmando.
  const [modalidadSeleccionada, setModalidadSeleccionada] = useState<ModalidadPagoAnalista>('divisa');
  // Detalle por ítem que se despliega al hacer click en un proveedor.
  const [expandido, setExpandido] = useState<string | null>(null);
  // Vista de la comparativa: $ a BCV (por defecto, es lo que se guarda y se compara)
  // o el precio original en € de las cotizaciones cargadas como «EURO A BCV».
  const [vistaMoneda, setVistaMoneda] = useState<MonedaCotizacion>('USD');
  // Oferta a eliminar (confirmación).
  const [aEliminar, setAEliminar] = useState<OfertaProveedor | null>(null);
  // Modal para repartir la OP entre varios proveedores (multi-proveedor).
  const [repartir, setRepartir] = useState(false);
  // En vivo: si otro usuario agrega, edita o elimina una cotización, la comparativa se
  // recarga sola (sin cerrar el detalle ni perder lo que se está escribiendo).
  const [rtTick, setRtTick] = useState(0);
  useRealtime(['ofertas_proveedor'], () => setRtTick((t) => t + 1));

  // Órdenes HIJAS (reparto): las ofertas viven en la orden PADRE. Para mostrar la
  // comparativa igual que el padre, se cargan las del padre y se ven en SOLO LECTURA
  // (la hija ya es una OC: no se agregan/eligen/reparten/editan ofertas desde aquí).
  const esHija = !!orden.op_padre_id;
  const ofertasOrdenId = orden.op_padre_id ?? orden.id;

  // «Cargando…» SOLO en la primera carga. En las recargas posteriores la vista se queda
  // como está y los datos se cambian abajo.
  //
  // Antes cada recarga ponía loading=true, y como más abajo hay un `if (loading) return
  // <Cargando…>`, eso DESMONTABA todo lo de adentro — incluido el modal donde el analista
  // escribe la observación de la elección. Al volver, el campo perdía el foco y lo que se
  // seguía tecleando se iba al vacío: el texto quedaba cortado a la mitad. Justo en ese
  // campo y no en la Nota de la solicitud, porque la Nota es un textarea no controlado
  // (`defaultValue`) y ni un re-render la toca, mientras que la observación es controlada
  // (`value={obs}`) y depende de que el componente siga vivo.
  const yaCargoAlgunaVez = useRef(false);

  useEffect(() => {
    let cancelled = false;
    if (!yaCargoAlgunaVez.current) setLoading(true);
    listOfertasByOrden(ofertasOrdenId)
      .then(async (rows) => {
        if (cancelled) return;
        setOfertas(rows);
        const pids = Array.from(new Set(rows.map((r) => r.proveedor_id)));
        const s = await getStatsForProveedores(pids);
        if (!cancelled) setStats(s);
      })
      .catch((e: unknown) => {
        if (!cancelled) toast(e instanceof Error ? e.message : 'Error al cargar ofertas', 'error');
      })
      .finally(() => { if (!cancelled) { yaCargoAlgunaVez.current = true; setLoading(false); } });
    return () => { cancelled = true; };
  }, [ofertasOrdenId, reloadKey, rtTick]);

  const scored = scoreOfertas(ofertas, stats);
  const hayEur = ofertas.some((o) => o.moneda_cotizacion === 'EUR');
  // 23/11/2026: en una orden HIJA se siguen mostrando las N cotizaciones del
  // padre (no solo la del proveedor asignado). La de esta OC se distingue con
  // el badge «Aceptada · esta OC»; el resto queda en solo lectura.
  const scoredView = scored;
  const ofertaDeEstaOc = scoredView.some((s) => esCotizacionDeEstaOc(orden, s.oferta));

  async function abrirPdf(path: string) {
    try {
      const url = await getPdfOfertaSignedUrl(path);
      previewArchivo(url, path.split('/').pop() || 'oferta.pdf');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo abrir el PDF', 'error');
    }
  }

  // Clave de agrupación de variantes (mismo producto, otra marca): el sku o el nombre.
  const claveVar = (it: ItemOrden) => (it.sku && it.sku.trim()) || (it.nombre ?? '');

  /** Sube los adjuntos de la justificación (si hay) y sigue el flujo: selector de marca
   *  si el proveedor cotizó alternativas, o aceptación directa. */
  async function confirmarAceptacion(s: ScoredOferta, modalidad: ModalidadPagoAnalista) {
    const errMotivo = validarMotivoEleccionOferta(obs);
    if (errMotivo) {
      toast(errMotivo, 'error');
      return;
    }
    setSubiendo(true);
    let adjuntos: AdjuntoOferta[] = [];
    try {
      if (obsFiles.length) {
        adjuntos = await subirAdjuntosOferta(orden.id, s.oferta.proveedor_id, obsFiles);
      }
    } catch (e) {
      setSubiendo(false);
      toast(e instanceof Error ? e.message : 'No se pudieron subir los adjuntos', 'error');
      return;
    }
    setSubiendo(false);
    const observacion = normalizarMotivoEleccionOferta(obs);
    // Si algún producto tiene VARIAS marcas/modelos (alternativas), hay que elegir UNA
    // antes de crear la OC: se abre el selector de marca en vez de aceptar directo.
    if (hayVariantes(s.oferta.items ?? [])) {
      const def: Record<string, number> = {};
      for (const g of agruparVariantes(s.oferta.items ?? [])) {
        if (g.length > 1) {
          // Por defecto, la variante MÁS BARATA del grupo (mejor precio).
          let minIdx = 0;
          g.forEach((it, i) => {
            const t = (Number(it.cantidad) || 0) * (Number(it.precio) || 0);
            const tm = (Number(g[minIdx].cantidad) || 0) * (Number(g[minIdx].precio) || 0);
            if (t < tm) minIdx = i;
          });
          def[claveVar(g[0])] = minIdx;
        }
      }
      setConfirmando(null);
      setSeleccion({ s, elecciones: def, observacion, adjuntos, modalidadPago: modalidad });
      return;
    }
    setConfirmando(null);
    await ejecutarAceptacion(s, null, observacion, adjuntos, modalidad);
  }

  /** Ejecuta la aceptación real (crea la OC). `override` fija los ítems elegidos. */
  async function ejecutarAceptacion(
    s: ScoredOferta,
    override: { items: ItemOrden[]; precioTotal: number; precioDivisa: number | null } | null,
    observacion: string,
    adjuntos: AdjuntoOferta[],
    modalidadPago: ModalidadPagoAnalista,
  ) {
    try {
      const itemsElegidos = override?.items ?? s.oferta.items;
      if (orden.tipo !== 'servicio' && !itemsElegidos.some(it =>
        it.comprar !== false && Number(it.cantidad) > 0 &&
        (Number(it.precio) > 0 || (modalidadPago === 'divisa' && Number(it.precio_usd) > 0)))) {
        toast('La oferta no tiene productos cotizados con precio. Los productos siguen pendientes de cotizar.', 'error');
        return;
      }
      if (pideSede && !sedeAceptar) { toast('Elige a dónde se entrega (Los Pinos o Matanza).', 'error'); return; }
      const ordenAct = pideSede && sedeAceptar ? await fijarSedeEntregaOc(orden, sedeAceptar, actorEmail) : orden;
      await aceptarOfertaRepo(s.oferta.id, actorEmail, s.score.total);
      await aprobarOrdenConOferta(
        ordenAct,
        s.oferta.proveedor_id,
        s.oferta.items,
        s.oferta.precio_total,
        s.score.total,
        actorEmail,
        override,
        { observacion: observacion || null, adjuntos, modalidadPago },
      );
      setObs(''); setObsFiles([]);
      notify('Oferta elegida · pendiente por aprobación del Gerente General', 'success', { link: '#/app/pedidos' });
      onAccepted();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo elegir la oferta', 'error');
    }
  }

  /** Confirma la selección de marcas y crea la OC solo con las variantes elegidas. */
  async function confirmarSeleccion() {
    if (!seleccion) return;
    const s = seleccion.s;
    const elegidos: ItemOrden[] = [];
    for (const g of agruparVariantes(s.oferta.items ?? [])) {
      if (g.length <= 1) { elegidos.push(g[0]); continue; }
      const idx = seleccion.elecciones[claveVar(g[0])] ?? 0;
      elegidos.push(g[idx] ?? g[0]);
    }
    const precioTotal = Math.round(elegidos.reduce((a, it) => a + (Number(it.cantidad) || 0) * (Number(it.precio) || 0), 0) * 100) / 100;
    const usd = Math.round(elegidos.reduce((a, it) => a + (Number(it.cantidad) || 0) * (Number(it.precio_usd) || 0), 0) * 100) / 100;
    const precioDivisa = elegidos.some((it) => Number(it.precio_usd) > 0) ? usd : null;
    const observacion = seleccion.observacion;
    const adjuntos = seleccion.adjuntos;
    const modalidadPago = seleccion.modalidadPago;
    setSeleccion(null);
    await ejecutarAceptacion(s, { items: elegidos, precioTotal, precioDivisa }, observacion, adjuntos, modalidadPago);
  }

  async function confirmarEliminar(of: OfertaProveedor) {
    try {
      await eliminarOferta(of.id);
      setOfertas((prev) => prev.filter((o) => o.id !== of.id));
      if (expandido === of.id) setExpandido(null);
      toast('Oferta eliminada', 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo eliminar la oferta', 'error');
    } finally {
      setAEliminar(null);
    }
  }

  // Las ofertas se cargan/eligen sobre la OP ya APROBADA (etapa Orden de Compra).
  // Hijas y madres ya repartidas (`reasignada`) son SIEMPRE solo lectura: las
  // ofertas son del reparto y tocarlas rompería las OC hijas ya generadas.
  const esMadreRepartida = !esHija && orden.estado === 'reasignada';
  const soloLectura = esHija || esMadreRepartida;
  const enEtapaOc = !soloLectura && (orden.estado === 'aprobada' || orden.estado === 'desistida_proveedor');
  // Cotizaciones: mínimo 1 para poder elegir, máximo 6 para cargar.
  const MIN_OFERTAS = 1, MAX_OFERTAS = 6;
  const minOk = ofertas.length >= MIN_OFERTAS;
  const puedeDecidir = canDecidir && enEtapaOc && minOk;
  const puedeAgregar = (canCrearOferta ?? canDecidir) && enEtapaOc && ofertas.length < MAX_OFERTAS;
  // Edición de ofertas: nunca en hijas ni en la madre repartida. Las descartadas también
  // se corrigen (precios, medidas…); su estado NO cambia al guardar.
  const puedeEditarOfertas = (canCrearOferta ?? canDecidir) && !soloLectura;
  // Reelegir oferta: disponible cuando la OC ya eligió oferta pero aún no se ha pagado en Tesorería.
  const puedeReelegir = !soloLectura && canDecidir && ['oc_creada', 'confirmada_metodo', 'oc_aprobada'].includes(orden.estado);

  const headLine = (
    <div className="card-title" style={{ marginBottom: '.5rem' }}>
      <span>Ofertas y comparativa{esHija ? ' · de la orden padre' : esMadreRepartida ? ' · reparto entre proveedores' : ''}</span>
      <span style={{ display: 'flex', gap: '.5rem', alignItems: 'center' }}>
        <span className="muted mono">{soloLectura ? `${scored.length} cotización(es)` : `${scored.length}/${MAX_OFERTAS} oferta(s)`}</span>
        {puedeAgregar && (
          <button className="btn btn-sm btn-ghost" onClick={onAddOferta}>+ Agregar oferta</button>
        )}
        {puedeDecidir && ofertas.length >= 1 && (
          <button className="btn btn-sm btn-ghost" onClick={() => setRepartir(true)} title="Comprar distintos ítems a distintos proveedores (una OC por proveedor)">
            🔀 Repartir entre proveedores
          </button>
        )}
        {puedeReelegir && onReelegir && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'var(--warning)', color: '#111', border: 'none' }}
            onClick={onReelegir}
            title="Volver a la etapa de ofertas («aprobada») para reelegir el proveedor, añadir más ofertas o editar cotizaciones"
          >
            🔄 Reelegir oferta
          </button>
        )}
      </span>
    </div>
  );

  if (loading) {
    return (
      <div className="card" style={{ marginTop: '1rem' }}>
        {headLine}
        <CargaModulo tipo="tabla" etiqueta={"Cargando ofertas…"} />
      </div>
    );
  }

  if (!ofertas.length) {
    return (
      <div className="card" style={{ marginTop: '1rem' }}>
        {headLine}
        <EmptyState message={esHija ? 'La orden padre no tiene ofertas registradas.' : 'Aún no hay ofertas registradas para esta orden.'} icon="◇" />
      </div>
    );
  }

  return (
    <div className="card" style={{ marginTop: '1rem' }}>
      {headLine}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', alignItems: 'center', marginBottom: '.6rem' }}>
        <span className="muted" style={{ fontSize: '.78rem' }}>Ver en</span>
        <div style={{ display: 'inline-flex', gap: '.25rem' }}>
          <button type="button" className={`btn btn-sm ${vistaMoneda === 'USD' ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={vistaMoneda === 'USD'} onClick={() => setVistaMoneda('USD')}
            title="Precio equivalente en dólares a la tasa BCV (lo que se guarda y compara)">
            $ A BCV
          </button>
          <button type="button" className={`btn btn-sm ${vistaMoneda === 'EUR' ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={vistaMoneda === 'EUR'} onClick={() => setVistaMoneda('EUR')} disabled={!hayEur}
            title={hayEur ? 'Mostrar las cotizaciones en euros con la tasa BCV con que se cargaron' : 'No hay cotizaciones cargadas en euro'}>
            EURO A BCV
          </button>
        </div>
        {vistaMoneda === 'EUR' && (
          <small className="muted" style={{ fontSize: '.72rem' }}>
            Las cotizaciones en euro se muestran con su tasa BCV guardada; el ranking y la OC siguen en $ a BCV.
          </small>
        )}
      </div>
      {(esHija || esMadreRepartida) && (
        <div className="muted" style={{ fontSize: '.78rem', marginBottom: '.5rem' }}>
          {esHija ? (
            <>📄 Reparto entre proveedores: se muestran las <strong>{scored.length} cotizaciones de la orden padre</strong>. La de esta OC es la de{' '}
              <strong>{proveedorMap.get(orden.proveedor_id ?? '')?.razon_social ?? '—'}</strong> (badge «Aceptada · esta OC»); las demás se dejan para comparar y son solo lectura.</>
          ) : (
            <>🔀 Esta SP se repartió entre varios proveedores: se conservan las <strong>{scored.length} cotizaciones</strong> que se compararon. Las elegidas quedaron marcadas y ninguna se puede editar desde aquí.</>
          )}
          {esHija && !ofertaDeEstaOc && (
            <div style={{ color: 'var(--danger)', marginTop: '.25rem' }}>
              ⚠️ No se encontró la oferta del proveedor de esta orden hija en la orden padre.
            </div>
          )}
        </div>
      )}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Proveedor</th>
              <th className="num">Precio (BCV / divisa)</th>
              <th>Entrega prom.</th>
              <th className="num">Puntualidad</th>
              <th className="num">Calidad</th>
              <th className="num">Cumpl.</th>
              <th className="num">Score</th>
              <th>PDF</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {scoredView.map((s) => {
              const prov = proveedorMap.get(s.oferta.proveedor_id);
              const recomendada = s.recomendada && s.oferta.estado === 'pendiente';
              const aceptada = s.oferta.estado === 'aceptada';
              const deEstaOc = esCotizacionDeEstaOc(orden, s.oferta);
              const seleccionable = s.oferta.estado === 'pendiente' && puedeDecidir;
              const rowBg = recomendada
                ? 'var(--grad-primary-soft)'
                : esHija && deEstaOc && aceptada
                  ? 'rgba(41,192,129,0.16)'
                  : aceptada
                    ? 'rgba(41,192,129,0.08)'
                    : undefined;
              return (
                <Fragment key={s.oferta.id}>
                  <tr
                    className="row-selectable"
                    onClick={() => setExpandido((id) => (id === s.oferta.id ? null : s.oferta.id))}
                    title="Clic para ver el detalle por ítem"
                    style={{ background: rowBg, cursor: 'pointer', borderBottom: 'none' }}
                  >
                    <td>
                      <div>
                        <span className="muted" style={{ marginRight: '.35rem' }}>{expandido === s.oferta.id ? '▾' : '▸'}</span>
                        <strong>{prov?.razon_social ?? '—'}</strong>{' '}
                        {puedeEditarOfertas && onEditarOferta && esOfertaEditable(s.oferta.estado) && (
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            title={s.oferta.estado === 'descartada'
                              ? 'Corregir esta cotización descartada (precios, medidas, condiciones…). Sigue descartada al guardar.'
                              : 'Editar esta cotización (proveedor, marca/modelo, cantidad, precios, medidas, condiciones…)'}
                            aria-label={`Editar la cotización ${s.oferta.estado === 'descartada' ? 'descartada' : ''} de ${prov?.razon_social ?? 'este proveedor'}`}
                            style={{ padding: '0 .4rem', marginLeft: '.1rem' }}
                            onClick={(e) => { e.stopPropagation(); onEditarOferta(s.oferta); }}
                          >✎</button>
                        )}
                        {recomendada && <span className="badge primary" style={{ marginLeft: '.4rem' }}>★ Recomendada</span>}
                        {aceptada && (
                          <span className="badge success" style={{ marginLeft: '.4rem' }} title={orden.pago_en_divisa ? 'Aceptada para pagar en Divisa ($)' : 'Aceptada para pagar en Bs a tasa BCV'}>
                            Aceptada · {orden.pago_en_divisa ? '💵 Pago en $' : '🏦 Pago en Bs'}
                          </span>
                        )}
                      </div>
                      <div style={{ marginTop: '.2rem', display: 'flex', gap: '.25rem', flexWrap: 'wrap' }}>
                        {s.mejorPrecio && <span className="badge info">Mejor precio</span>}
                        {s.masPuntual && <span className="badge info">Más puntual</span>}
                        {s.mejorCalidad && <span className="badge info">Mejor calidad</span>}
                        {(() => {
                          const resumenTasa = resumenTasaGuardada({
                            metadata: s.oferta.ficha?.tasa_cotizacion ?? null,
                            monedaLegado: s.oferta.moneda_cotizacion,
                            tasaUsdBcv: s.oferta.tasa_usd_bcv,
                            tasaEurBcv: s.oferta.tasa_eur_bcv,
                          });
                          if (!resumenTasa) return null;
                          if (resumenTasa.tipo === 'eur_bcv') {
                            return (
                              <span className="badge info" title={detalleCotizacionEur(Number(s.oferta.precio_total) || 0, tasasOferta(s.oferta)) ?? 'Cotizada en euro a tasa BCV'}>
                                {resumenTasa.emoji} {simboloCotizacion('EUR')} BCV{resumenTasa.tasaAplicada > 0 ? ` · ${formatearBs(resumenTasa.tasaAplicada)}` : ''}
                              </span>
                            );
                          }
                          return (
                            <span
                              className="badge"
                              style={{ background: 'rgba(245, 158, 11, 0.16)', color: '#f59e0b', border: '1px solid rgba(245, 158, 11, 0.35)' }}
                              title={`Cotizada a tasa ${resumenTasa.titulo}${resumenTasa.tasaAplicada > 0 ? ` (${formatearBs(resumenTasa.tasaAplicada)})` : ''}`}
                            >
                              {resumenTasa.emoji} {resumenTasa.badgeCorto}{resumenTasa.tasaAplicada > 0 ? ` · ${formatearBs(resumenTasa.tasaAplicada)}` : ''}
                            </span>
                          );
                        })()}
                      </div>
                      {resumenFicha(s.oferta.ficha) && (
                        <div className="muted" style={{ marginTop: '.25rem', fontSize: '.72rem', lineHeight: 1.35 }}>
                          {resumenFicha(s.oferta.ficha)}
                        </div>
                      )}
                    </td>
                    <td className="num mono">
                      {(() => {
                        // Total representativo: si un producto tiene varias marcas (alternativas),
                        // NO se suman; se cuenta una por producto. La marca se elige al aceptar.
                        const rep = totalesRepresentativos(s.oferta.items ?? []);
                        const baseBcv = rep.bcv > 0 ? rep.bcv : Number(s.oferta.precio_total) || 0;
                        const tieneAlt = hayVariantes(s.oferta.items ?? []);
                        const baseDiv = s.oferta.precio_divisa != null
                          ? (rep.usd > 0 ? rep.usd : Number(s.oferta.precio_divisa))
                          : (rep.usd > 0 ? rep.usd : null);
                        const verEur = vistaMoneda === 'EUR' && s.oferta.moneda_cotizacion === 'EUR';
                        const tasas = tasasOferta(s.oferta);
                        const totalEur = verEur ? totalEurOferta(s.oferta) : 0;
                        // Los impuestos (IVA/IGTF) SE SUMAN al total (así queda en la OC),
                        // por eso el número grande de la comparación ya los incluye.
                        const imp = impuestosOferta(s.oferta);
                        const bcv = Math.round((baseBcv + imp) * 100) / 100;
                        const div = baseDiv != null ? Math.round((baseDiv + imp) * 100) / 100 : null;
                        const dif = div != null ? bcv - div : 0;
                        const pct = bcv > 0 && div != null ? (dif / bcv) * 100 : 0;
                        const resumenTasa = resumenTasaGuardada({
                          metadata: s.oferta.ficha?.tasa_cotizacion ?? null,
                          monedaLegado: s.oferta.moneda_cotizacion,
                          tasaUsdBcv: s.oferta.tasa_usd_bcv,
                          tasaEurBcv: s.oferta.tasa_eur_bcv,
                        });
                        const tasaBsEfectiva = resumenTasa?.tasaAplicada && resumenTasa.tasaAplicada > 0
                          ? resumenTasa.tasaAplicada
                          : tasas.usd;
                        const totalBsMostrar = !verEur && tasaBsEfectiva > 0 && bcv > 0
                          ? calcularMontoBs(
                              resumenTasa?.tipo === 'eur_bcv' && factorEuroUsd(tasas) > 0
                                ? bcv / factorEuroUsd(tasas)
                                : bcv,
                              tasaBsEfectiva,
                            )
                          : 0;
                        return (
                          <>
                            {verEur ? (
                              <>
                                <strong className="mono">€ {fmtCant(totalEur)}</strong>
                                <div className="muted" style={{ fontSize: '.7rem', fontWeight: 400, marginTop: '.15rem' }} title="Equivalente en $ a la tasa BCV con que se cargó la cotización">
                                  {money(bcv)} a BCV{tasas.usd > 0 ? ` · ≈ Bs ${fmtCant(bcv * tasas.usd)}` : ''}
                                </div>
                                {detalleCotizacionEur(baseBcv, tasas) && (
                                  <div className="muted" style={{ fontSize: '.62rem', fontWeight: 400 }} title="Conversión de la cotización en euro">
                                    {detalleCotizacionEur(baseBcv, tasas)}
                                  </div>
                                )}
                              </>
                            ) : (
                              <>
                                {money(bcv)}
                                {totalBsMostrar > 0 && (
                                  <div className="muted" style={{ fontSize: '.68rem', fontWeight: 500, color: '#f59e0b' }} title="Conversión a Bolívares según la tasa elegida">
                                    ≈ {formatearBs(totalBsMostrar)}
                                  </div>
                                )}
                              </>
                            )}
                            {imp > 0 && <div className="muted" style={{ fontSize: '.66rem', fontWeight: 600 }} title="Total con IVA/IGTF incluidos">base {money(baseBcv)} · imp. +{money(imp)}</div>}
                            {tieneAlt && <div className="muted" style={{ fontSize: '.68rem', fontWeight: 600, color: 'var(--warning, #d97706)' }}>estimado · alternativas</div>}
                            {div != null && (
                              <div style={{ fontSize: '.72rem', fontWeight: 400, marginTop: '.2rem' }}>
                                <div className="muted">Divisa: {money(div)}</div>
                                <div style={{ color: dif >= 0 ? 'var(--success)' : 'var(--danger)' }} title="Diferencia BCV − divisa y su % sobre el BCV">
                                  {dif >= 0 ? '−' : '+'}{money(Math.abs(dif))} ({pct.toFixed(2)}%)
                                </div>
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </td>
                    <td className="muted" style={{ fontSize: '.85rem' }}>{date(s.oferta.fecha_entrega_prometida)}</td>
                    <td className="num mono">{(s.score.puntualidad * 100).toFixed(0)}%</td>
                    <td className="num mono">{(s.stats.calidad_avg).toFixed(1)} / 5</td>
                    <td className="num mono">{(s.score.cumplimiento * 100).toFixed(0)}%</td>
                    <td className="num mono"><strong>{(s.score.total * 100).toFixed(0)}</strong></td>
                    <td>
                      {(() => {
                        // Adjuntos: usa la lista nueva; si no, cae al pdf_path legado.
                        const adj = (s.oferta.adjuntos && s.oferta.adjuntos.length)
                          ? s.oferta.adjuntos
                          : (s.oferta.pdf_path ? [{ path: s.oferta.pdf_path, filename: s.oferta.pdf_filename ?? 'Adjunto' }] : []);
                        if (!adj.length) return <span className="muted" style={{ fontSize: '.78rem' }}>—</span>;
                        return (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.25rem' }}>
                            {adj.map((a, i) => (
                              <button
                                key={a.path}
                                className="btn btn-sm btn-ghost"
                                onClick={(e) => { e.stopPropagation(); abrirPdf(a.path); }}
                                title={a.filename}
                                style={{ padding: '0 .4rem' }}
                              >
                                📎 {adj.length > 1 ? i + 1 : 'Ver'}
                              </button>
                            ))}
                          </div>
                        );
                      })()}
                    </td>
                    <td>
                      {s.oferta.estado === 'pendiente' && <span className="badge warning">Pendiente</span>}
                      {s.oferta.estado === 'aceptada' && (
                        <span className="badge success">
                          {esHija
                            ? (esCotizacionDeEstaOc(orden, s.oferta) ? 'Aceptada · esta OC' : 'Aceptada · otra OC')
                            : 'Aceptada'}
                        </span>
                      )}
                      {s.oferta.estado === 'descartada' && <span className="badge danger">Descartada</span>}
                    </td>
                  </tr>
                  {expandido === s.oferta.id && (
                    <tr style={{ background: rowBg }}>
                      <td colSpan={9} style={{ paddingTop: 0 }}>
                        <div style={{ padding: '.4rem .2rem .7rem' }}>
                          <div className="card-title" style={{ fontSize: '.82rem', marginBottom: '.35rem' }}>
                            <span>Detalle de precios por ítem · {prov?.razon_social ?? '—'}</span>
                          </div>
                          {(() => {
                            // Total representativo: las variantes (mismo sku) NO se suman.
                            const rep = totalesRepresentativos(s.oferta.items ?? []);
                            const totalBcv = rep.bcv > 0 ? rep.bcv : Number(s.oferta.precio_total) || 0;
                            const totalUsd = rep.usd > 0 ? rep.usd
                              : (s.oferta.precio_divisa != null ? Number(s.oferta.precio_divisa) : 0);
                            const impDet = impuestosOferta(s.oferta);   // IVA/IGTF que se suman al total
                            const hayUsd = s.oferta.items.some((it) => Number(it.precio_usd) > 0) || s.oferta.precio_divisa != null;
                            const verEur = vistaMoneda === 'EUR' && s.oferta.moneda_cotizacion === 'EUR';
                            const tasas = tasasOferta(s.oferta);
                            const totalEurDet = verEur ? totalEurOferta(s.oferta) : 0;
                            const difTotal = totalBcv - totalUsd;
                            const pctTotal = totalBcv > 0 ? (difTotal / totalBcv) * 100 : 0;
                            // Skus con más de una marca/modelo = alternativas (se elige 1 al aceptar).
                            const skusAlt = new Set(
                              agruparVariantes(s.oferta.items ?? [])
                                .filter((g) => g.length > 1)
                                .map((g) => (g[0].sku && g[0].sku.trim()) || (g[0].nombre ?? '')),
                            );
                            const esAlt = (it: ItemOrden) => skusAlt.has((it.sku && it.sku.trim()) || (it.nombre ?? ''));
                            return (
                          <div className="table-wrap">
                          <table className="table" style={{ fontSize: '.8rem' }}>
                            <thead>
                              <tr>
                                <th rowSpan={2} style={{ verticalAlign: 'bottom' }}>Descripción</th>
                                <th rowSpan={2} className="num" style={{ verticalAlign: 'bottom' }}>Cant</th>
                                <th colSpan={2} className="num" style={{ textAlign: 'center', background: 'rgba(96,165,250,.12)' }}>
                                  {verEur ? 'EURO A BCV' : '$ A BCV'}
                                </th>
                                <th colSpan={2} className="num" style={{ textAlign: 'center', background: 'rgba(248,113,113,.12)' }}>Pago en USD</th>
                                <th rowSpan={2} className="num" style={{ verticalAlign: 'bottom' }}>Diferencia</th>
                                <th rowSpan={2} className="num" style={{ verticalAlign: 'bottom' }}>Variación %</th>
                              </tr>
                              <tr>
                                <th className="num" style={{ background: 'rgba(96,165,250,.12)' }}>Precio {verEur ? '€' : '$'}</th>
                                <th className="num" style={{ background: 'rgba(96,165,250,.12)' }}>Total {verEur ? '€' : '$'}</th>
                                <th className="num" style={{ background: 'rgba(248,113,113,.12)' }}>Precio</th>
                                <th className="num" style={{ background: 'rgba(248,113,113,.12)' }}>Total</th>
                              </tr>
                            </thead>
                            <tbody>
                              {s.oferta.items.map((it, i) => {
                                const cant = Number(it.cantidad) || 0;
                                const precio = Number(it.precio) || 0;
                                const precioU = Number(it.precio_usd) || 0;
                                const precioE = precioEurItem(it, tasas);
                                const dif = (precio - precioU) * cant;
                                const pct = precio > 0 ? ((precio - precioU) / precio) * 100 : 0;
                                return (
                                  <tr key={`${it.productoId ?? it.sku ?? i}-${i}`}>
                                    <td>
                                      {it.nombre}
                                      {esAlt(it) && (
                                        <span className="badge warning" style={{ marginLeft: '.35rem', fontSize: '.62rem' }}>alternativa · se elige 1</span>
                                      )}
                                      {(it.marca || it.modelo) && (
                                        <div style={{ fontSize: '.72rem', fontWeight: 600 }}>{[it.marca, it.modelo].filter(Boolean).join(' · ')}</div>
                                      )}
                                      <div className="muted mono" style={{ fontSize: '.7rem' }}>{skuVisible(it.sku, '')}</div>
                                    </td>
                                    <td className="num mono">
                                      {cant}{it.unidad ? ` ${it.unidad}` : ''}
                                      {rotuloConversion(it, cant) && <div className="muted" style={{ fontSize: '.68rem' }}>{rotuloConversion(it, cant)}</div>}
                                    </td>
                                    <td className="num mono">
                                      {verEur ? <strong className="mono">€ {fmtCant(precioE)}</strong> : money(precio)}
                                      {verEur && <div className="muted" style={{ fontSize: '.64rem', fontWeight: 400 }}>{money(precio)} a BCV</div>}
                                      {tienePresentacion(it) && precio > 0 && <div className="muted" style={{ fontSize: '.68rem' }} title="Precio por unidad de uso, para comparar">{money(precioEnUso(it, precio))} / {it.unidad_uso}</div>}
                                    </td>
                                    <td className="num mono">{verEur ? `€ ${fmtCant(cant * precioE)}` : money(cant * precio)}</td>
                                    <td className="num mono">{precioU > 0 ? money(precioU) : '—'}</td>
                                    <td className="num mono">{precioU > 0 ? money(cant * precioU) : '—'}</td>
                                    <td className="num mono" style={{ color: dif >= 0 ? 'var(--success)' : 'var(--danger)' }}>{precioU > 0 ? money(dif) : '—'}</td>
                                    <td className="num mono">{precioU > 0 ? `${pct.toFixed(2)}%` : '—'}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                            <tfoot>
                              {skusAlt.size > 0 && (
                                <tr>
                                  <td colSpan={8} style={{ fontSize: '.7rem', color: 'var(--warning, #d97706)', paddingBottom: '.3rem' }}>
                                    ⚠️ Las <strong>alternativas</strong> (mismo producto, otra marca) <strong>no se suman</strong>: el total cuenta <strong>una por producto</strong> (la más cara, estimado). Al aceptar se elige la marca definitiva.
                                  </td>
                                </tr>
                              )}
                              <tr style={{ fontWeight: 700 }}>
                                <td colSpan={3} style={{ textAlign: 'right' }}>{impDet > 0 ? 'Subtotal' : 'TOTAL'}{skusAlt.size > 0 ? ' *' : ''}</td>
                                <td className="num mono">{verEur ? <><strong>€ {fmtCant(totalEurDet)}</strong><div className="muted" style={{ fontSize: '.64rem', fontWeight: 400 }}>{money(totalBcv)} a BCV</div></> : money(totalBcv)}</td>
                                <td></td>
                                <td className="num mono">{hayUsd ? money(totalUsd) : '—'}</td>
                                <td className="num mono" style={{ color: difTotal >= 0 ? 'var(--success)' : 'var(--danger)' }}>{hayUsd ? money(difTotal) : '—'}</td>
                                <td className="num mono">{hayUsd ? `${pctTotal.toFixed(2)}%` : '—'}</td>
                              </tr>
                              {impDet > 0 && (
                                <>
                                  <tr>
                                    <td colSpan={3} style={{ textAlign: 'right', color: 'var(--muted)' }}>Impuestos (IVA/IGTF)</td>
                                    <td className="num mono" style={{ color: 'var(--muted)' }}>+{money(impDet)}</td>
                                    <td></td>
                                    <td className="num mono" style={{ color: 'var(--muted)' }}>{hayUsd ? `+${money(impDet)}` : '—'}</td>
                                    <td></td><td></td>
                                  </tr>
                                  <tr style={{ fontWeight: 800 }}>
                                    <td colSpan={3} style={{ textAlign: 'right' }}>TOTAL CON IMPUESTOS</td>
                                    <td className="num mono">{verEur ? <>€ {fmtCant(totalEurDet)}<div className="muted" style={{ fontSize: '.64rem', fontWeight: 400 }}>imp. en $: {money(impDet)} · {money(totalBcv + impDet)} a BCV</div></> : money(totalBcv + impDet)}</td>
                                    <td></td>
                                    <td className="num mono">{hayUsd ? money(totalUsd + impDet) : '—'}</td>
                                    <td></td><td></td>
                                  </tr>
                                </>
                              )}
                            </tfoot>
                          </table>
                          </div>
                            );
                          })()}
                          {puedeEditarOfertas && esOfertaEditable(s.oferta.estado) && (
                            <div style={{ textAlign: 'right', marginTop: '.4rem', display: 'flex', gap: '.4rem', justifyContent: 'flex-end' }}>
                              {onEditarOferta && (
                                <button className="btn btn-sm btn-ghost" onClick={(e) => { e.stopPropagation(); onEditarOferta(s.oferta); }}>
                                  {s.oferta.estado === 'descartada' ? '✎ Corregir oferta descartada' : '✎ Editar oferta'}
                                </button>
                              )}
                              {s.oferta.estado === 'pendiente' && (
                                <button className="btn btn-sm btn-danger" onClick={(e) => { e.stopPropagation(); setAEliminar(s.oferta); }}>
                                  🗑 Eliminar esta oferta
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                  {seleccionable && (
                    <tr
                      className="row-selectable"
                      onClick={() => {
                        const desg = calcularDesgloseModalidadesOferta(s.oferta);
                        setModalidadSeleccionada(desg.tieneOpcionDivisa && desg.hayDiferencia ? 'divisa' : 'bcv');
                        setConfirmando(s);
                      }}
                      style={{ background: rowBg, cursor: 'pointer' }}
                    >
                      <td colSpan={9} style={{ textAlign: 'right', paddingTop: 0, paddingBottom: '.6rem' }}>
                        <button
                          className={recomendada ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-ghost'}
                          onClick={(e) => {
                            e.stopPropagation();
                            const desg = calcularDesgloseModalidadesOferta(s.oferta);
                            setModalidadSeleccionada(desg.tieneOpcionDivisa && desg.hayDiferencia ? 'divisa' : 'bcv');
                            setConfirmando(s);
                          }}
                        >
                          {recomendada ? '★ Aceptar oferta recomendada' : 'Aceptar esta oferta'}
                        </button>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Recomendación: qué proveedor conviene por precio / calidad / score global.
          En una hija NO aplica (ya tiene su proveedor fijo): se oculta. */}
      {!esHija && ofertas.length > 0 && (() => {
        const mejorPrecioOf = scored.find((s) => s.mejorPrecio);
        const mejorCalidadOf = scored.find((s) => s.mejorCalidad);
        const recomendadaOf = scored.find((s) => s.recomendada) ?? scored[0];
        const nombre = (s?: ScoredOferta) => (s ? (proveedorMap.get(s.oferta.proveedor_id)?.razon_social ?? '—') : '—');
        return (
          <div className="card" style={{ marginTop: '.8rem', background: 'var(--surface-2)' }}>
            <div className="card-title" style={{ fontSize: '.85rem' }}><span>¿Qué proveedor seleccionar?</span></div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '.6rem' }}>
              <div>
                <div className="muted" style={{ fontSize: '.72rem' }}>💲 Mejor precio</div>
                <div style={{ fontWeight: 700 }}>{nombre(mejorPrecioOf)}</div>
                {mejorPrecioOf && (() => {
                  const imp = impuestosOferta(mejorPrecioOf.oferta);
                  const base = Number(mejorPrecioOf.oferta.precio_total) || 0;
                  const divisa = mejorPrecioOf.oferta.precio_divisa != null ? Number(mejorPrecioOf.oferta.precio_divisa) : null;
                  return <div className="mono" style={{ fontSize: '.8rem' }}>{money(base + imp)}{divisa != null ? ` · divisa ${money(divisa + imp)}` : ''}{imp > 0 ? <span className="muted" style={{ fontSize: '.72rem' }}> (incl. imp.)</span> : ''}</div>;
                })()}
              </div>
              <div>
                <div className="muted" style={{ fontSize: '.72rem' }}>⭐ Mejor calidad</div>
                <div style={{ fontWeight: 700 }}>{nombre(mejorCalidadOf)}</div>
                {mejorCalidadOf && <div className="mono" style={{ fontSize: '.8rem' }}>{mejorCalidadOf.stats.calidad_avg.toFixed(1)} / 5</div>}
              </div>
              <div>
                <div className="muted" style={{ fontSize: '.72rem' }}>🏆 Recomendada (score global)</div>
                <div style={{ fontWeight: 700, color: 'var(--primary-3)' }}>{nombre(recomendadaOf)}</div>
                {recomendadaOf && <div className="mono" style={{ fontSize: '.8rem' }}>Score {(recomendadaOf.score.total * 100).toFixed(0)}</div>}
              </div>
            </div>
            <div className="muted" style={{ fontSize: '.72rem', marginTop: '.5rem' }}>
              El score combina precio, puntualidad, calidad y cumplimiento. Puedes elegir por el criterio que prefieras.
            </div>
          </div>
        );
      })()}

      {enEtapaOc && canDecidir && !minOk && (
        <p className="muted" style={{ marginTop: '.6rem', fontSize: '.82rem' }}>
          Carga al menos {MIN_OFERTAS} cotización(es) (máximo {MAX_OFERTAS}) para poder elegir la oferta ganadora.
        </p>
      )}
      {enEtapaOc && !canDecidir && (
        <p className="muted" style={{ marginTop: '.6rem', fontSize: '.82rem' }}>
          La oferta del proveedor
        </p>
      )}

      {confirmando && (() => {
        const desglose = calcularDesgloseModalidadesOferta(confirmando.oferta);
        const montoElegido = modalidadSeleccionada === 'divisa'
          ? (desglose.totalDivisa ?? desglose.totalBcv)
          : desglose.totalBcv;
        return (
        <Modal title="Confirmar oferta ganadora" onClose={() => { if (!subiendo) { setConfirmando(null); setObs(''); setObsFiles([]); } }} size="md">
          <p style={{ marginTop: 0 }}>
            ¿Elegir la oferta de <strong>{proveedorMap.get(confirmando.oferta.proveedor_id)?.razon_social ?? 'este proveedor'}</strong>?
            {hayVariantes(confirmando.oferta.items ?? []) && ' Como hay productos con varias marcas, a continuación eliges cuál comprar.'}
          </p>

          {pideSede && (
            <div className="card" style={{ margin: '0 0 .8rem', padding: '.6rem .8rem', borderLeft: `3px solid ${sedeAceptar ? 'var(--primary, #3b82f6)' : 'var(--danger, #ef4444)'}` }}>
              <div style={{ fontSize: '.8rem', fontWeight: 700, letterSpacing: '.04em', marginBottom: '.4rem' }}>📍 ¿A DÓNDE SE ENTREGA? *</div>
              <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                {SEDES_ENTREGA.map((x) => (
                  <label key={x.sede} className="card" style={{ display: 'flex', alignItems: 'center', gap: '.45rem', margin: 0, padding: '.45rem .75rem', cursor: 'pointer', borderColor: sedeAceptar === x.sede ? 'var(--primary, #3b82f6)' : 'var(--border)' }}>
                    <input type="radio" name="sede-entrega-aceptar" checked={sedeAceptar === x.sede} onChange={() => setSedeAceptar(x.sede)} />
                    <strong>{x.etiqueta.toUpperCase()}</strong>
                  </label>
                ))}
              </div>
              {sedeAceptar
                ? <small className="muted" style={{ fontSize: '.72rem' }}>El delivery lo verá como «📍 Dirección de recepción: Almacén {etiquetaSedeEntrega(sedeAceptar)}».</small>
                : <small style={{ color: 'var(--danger, #ef4444)' }}>Elige a dónde se entrega para poder aceptar la oferta.</small>}
            </div>
          )}

          {/* Selector de Modalidad de Pago: Divisa ($) vs Bs (tasa BCV) */}
          <div className="form-row" style={{ marginTop: '.6rem', marginBottom: '.6rem', background: 'var(--surface-2)', padding: '.75rem', borderRadius: 8, border: '1px solid var(--border)' }}>
            <label style={{ fontWeight: 700, display: 'block', marginBottom: '.4rem', fontSize: '.86rem' }}>
              Modalidad de pago: ¿Cómo se cancelará esta orden?
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '.6rem' }}>
              {/* Opción 1: Pago en $ (Divisa) */}
              <div
                onClick={() => setModalidadSeleccionada('divisa')}
                style={{
                  border: `2px solid ${modalidadSeleccionada === 'divisa' ? 'var(--success, #22c55e)' : 'var(--border)'}`,
                  background: modalidadSeleccionada === 'divisa' ? 'rgba(34, 197, 94, 0.1)' : 'var(--bg-1, #1e293b)',
                  borderRadius: '8px',
                  padding: '.65rem .75rem',
                  cursor: 'pointer',
                  transition: 'all .15s ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '.2rem' }}>
                  <strong style={{ fontSize: '.86rem', display: 'flex', alignItems: 'center', gap: '.3rem', color: modalidadSeleccionada === 'divisa' ? 'var(--success, #22c55e)' : undefined }}>
                    <span>💵</span> Pago en $ (Divisa)
                  </strong>
                  <input
                    type="radio"
                    name="modalidad_pago_sel"
                    checked={modalidadSeleccionada === 'divisa'}
                    onChange={() => setModalidadSeleccionada('divisa')}
                    style={{ cursor: 'pointer' }}
                  />
                </div>
                <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--success, #22c55e)', marginBottom: '.15rem' }}>
                  {money(desglose.totalDivisa ?? desglose.totalBcv)}
                </div>
                <div className="muted" style={{ fontSize: '.7rem', lineHeight: 1.25 }}>
                  Base {money(desglose.baseDivisa ?? desglose.baseBcv)}{desglose.impuestos > 0 ? ` + Imp. ${money(desglose.impuestos)}` : ''}
                </div>
                {desglose.hayDiferencia && desglose.ahorroDivisa > 0 && (
                  <div style={{ marginTop: '.3rem' }}>
                    <span className="badge success" style={{ fontSize: '.65rem', padding: '.05rem .35rem' }}>
                      Ahorras {money(desglose.ahorroDivisa)} ({desglose.ahorroPct.toFixed(2)}%)
                    </span>
                  </div>
                )}
              </div>

              {/* Opción 2: Pago en Bs al cambio (tasa BCV) */}
              <div
                onClick={() => setModalidadSeleccionada('bcv')}
                style={{
                  border: `2px solid ${modalidadSeleccionada === 'bcv' ? 'var(--primary, #3b82f6)' : 'var(--border)'}`,
                  background: modalidadSeleccionada === 'bcv' ? 'rgba(59, 130, 246, 0.1)' : 'var(--bg-1, #1e293b)',
                  borderRadius: '8px',
                  padding: '.65rem .75rem',
                  cursor: 'pointer',
                  transition: 'all .15s ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '.2rem' }}>
                  <strong style={{ fontSize: '.86rem', display: 'flex', alignItems: 'center', gap: '.3rem', color: modalidadSeleccionada === 'bcv' ? 'var(--primary, #3b82f6)' : undefined }}>
                    <span>🏦</span> Pago en Bs (tasa BCV)
                  </strong>
                  <input
                    type="radio"
                    name="modalidad_pago_sel"
                    checked={modalidadSeleccionada === 'bcv'}
                    onChange={() => setModalidadSeleccionada('bcv')}
                    style={{ cursor: 'pointer' }}
                  />
                </div>
                <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--primary, #3b82f6)', marginBottom: '.15rem' }}>
                  {money(desglose.totalBcv)}
                </div>
                <div className="muted" style={{ fontSize: '.7rem', lineHeight: 1.25 }}>
                  Base {money(desglose.baseBcv)}{desglose.impuestos > 0 ? ` + Imp. ${money(desglose.impuestos)}` : ''}
                </div>
                <div className="muted" style={{ fontSize: '.68rem', marginTop: '.3rem' }}>
                  Al cambio oficial de la tasa BCV
                </div>
              </div>
            </div>
            <div className="muted" style={{ fontSize: '.72rem', marginTop: '.35rem' }}>
              💡 Opción seleccionada: <strong>{modalidadSeleccionada === 'divisa' ? '💵 Pago en $ (Divisa)' : '🏦 Pago en Bs (tasa BCV)'}</strong> por un total de <strong className="mono">{money(montoElegido)}</strong>.
            </div>
          </div>

          <p className="muted" style={{ marginTop: '-.1rem', fontSize: '.8rem' }}>
            La orden quedará <strong>Pendiente por aprobación del Gerente General</strong> con este monto y modalidad.
          </p>
          {(() => {
            const errMotivo = validarMotivoEleccionOferta(obs);
            return (
              <div
                className="card"
                style={{
                  padding: '.65rem .8rem',
                  marginBottom: '.65rem',
                  borderLeft: `3px solid ${errMotivo ? 'var(--danger, #ef4444)' : 'var(--brand, #ff8a00)'}`,
                }}
              >
                <div className="form-row" style={{ margin: 0 }}>
                  <label style={{ fontWeight: 700 }}>
                    📝 Motivo de elección *{' '}
                    <span style={{ color: errMotivo ? 'var(--danger, #ef4444)' : 'var(--muted)', fontWeight: 500 }}>
                      (obligatorio · por qué eliges esta cotización)
                    </span>
                  </label>
                  <textarea
                    className="input"
                    rows={3}
                    required
                    placeholder="Ej.: mejor precio y entrega inmediata; el más barato no tenía stock; calidad superior comprobada…"
                    value={obs}
                    onChange={(e) => setObs(e.target.value)}
                    style={{ resize: 'vertical' }}
                  />
                  {errMotivo && (
                    <small style={{ color: 'var(--danger, #ef4444)', marginTop: '.2rem', display: 'block' }}>
                      {errMotivo}
                    </small>
                  )}
                </div>
              </div>
            );
          })()}
          <div className="form-row">
            <label style={{ fontWeight: 700 }}>Adjuntos de respaldo <span className="muted" style={{ fontWeight: 400 }}>(PDF o imágenes · opcional)</span></label>
            <input
              type="file"
              className="input"
              accept="application/pdf,image/*"
              multiple
              onChange={(e) => setObsFiles(Array.from(e.target.files ?? []))}
            />
            {obsFiles.length > 0 && (
              <div className="muted" style={{ fontSize: '.75rem', marginTop: '.3rem' }}>
                {obsFiles.length} archivo(s): {obsFiles.map((f) => f.name).join(', ')}
              </div>
            )}
            <div className="muted" style={{ fontSize: '.72rem', marginTop: '.25rem' }}>
              Los verá el <strong>Gerente General</strong> (al aprobar) y <strong>Tesorería</strong> (al pagar). Máx. 10 MB por archivo.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end', marginTop: '.8rem' }}>
            <button className="btn btn-ghost" disabled={subiendo} onClick={() => { setConfirmando(null); setObs(''); setObsFiles([]); }}>Cancelar</button>
            <button
              className="btn btn-primary"
              disabled={subiendo || (pideSede && !sedeAceptar) || Boolean(validarMotivoEleccionOferta(obs))}
              title={validarMotivoEleccionOferta(obs) ?? undefined}
              onClick={() => confirmarAceptacion(confirmando, modalidadSeleccionada)}
            >
              {subiendo ? 'Subiendo…' : hayVariantes(confirmando.oferta.items ?? []) ? 'Elegir marca…' : 'Elegir oferta'}
            </button>
          </div>
        </Modal>
        );
      })()}

      {seleccion && (
        <Modal title="Elige la marca/modelo por producto" onClose={() => setSeleccion(null)} size="md">
          <p className="muted" style={{ marginTop: 0 }}>
            Este proveedor cotizó algunos productos en <strong>varias marcas/modelos</strong>. Elige <strong>UNA por producto</strong>:
            solo esa entra a la orden de compra y se paga. Las demás quedan registradas en la oferta como referencia.
          </p>
          {agruparVariantes(seleccion.s.oferta.items ?? [])
            .filter((g) => g.length > 1)
            .map((g) => {
              const key = claveVar(g[0]);
              return (
                <div className="form-row" key={key} style={{ borderTop: '1px solid var(--border)', paddingTop: '.5rem' }}>
                  <label style={{ fontWeight: 700 }}>
                    {g[0].nombre} <span className="muted mono" style={{ fontWeight: 400 }}>{g[0].sku}</span>
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '.3rem', marginTop: '.25rem' }}>
                    {g.map((it, idx) => {
                      const cant = Number(it.cantidad) || 0;
                      const precio = Number(it.precio) || 0;
                      const precioU = Number(it.precio_usd) || 0;
                      const marca = [it.marca, it.modelo].filter(Boolean).join(' · ') || '(sin marca)';
                      const checked = (seleccion.elecciones[key] ?? 0) === idx;
                      return (
                        <label key={idx} style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer', padding: '.35rem .5rem', borderRadius: 6, background: checked ? 'var(--grad-primary-soft, rgba(255,138,0,.1))' : 'var(--bg-1)', border: `1px solid ${checked ? 'var(--brand, #ff8a00)' : 'var(--border)'}` }}>
                          <input
                            type="radio"
                            name={`var-${key}`}
                            checked={checked}
                            onChange={() => setSeleccion((prev) => prev ? { ...prev, elecciones: { ...prev.elecciones, [key]: idx } } : prev)}
                          />
                          <span style={{ flex: 1, fontWeight: 600 }}>{marca}</span>
                          <span className="mono">{money(cant * precio)}{precioU > 0 ? ` · USD ${money(cant * precioU)}` : ''}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          <div style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end', marginTop: '.8rem' }}>
            <button className="btn btn-ghost" onClick={() => setSeleccion(null)}>Cancelar</button>
            <button className="btn btn-primary" onClick={() => confirmarSeleccion()}>Aceptar con estas marcas</button>
          </div>
        </Modal>
      )}

      {aEliminar && (
        <ConfirmDialog
          title="Eliminar oferta"
          message={`¿Eliminar la oferta de ${proveedorMap.get(aEliminar.proveedor_id)?.razon_social ?? 'este proveedor'}? Se quita de la comparativa.`}
          confirmText="Eliminar"
          danger
          onConfirm={() => confirmarEliminar(aEliminar)}
          onCancel={() => setAEliminar(null)}
        />
      )}

      {repartir && (
        <RepartirProveedoresModal
          orden={orden}
          ofertas={ofertas}
          proveedorMap={proveedorMap}
          actorEmail={actorEmail}
          onClose={() => setRepartir(false)}
          onDone={() => { setRepartir(false); onAccepted(); }}
        />
      )}
    </div>
  );
}
