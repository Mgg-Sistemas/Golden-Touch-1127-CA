import { TablaIslrModal } from '@/modules/retenciones/TablaIslrModal';
import { islrCatalogoParaPago } from './islrCatalogoPago';
import { baseIslrDeServicios, tieneServiciosIslr } from '@/modules/retenciones/baseIslrServicios';
import { CargaEnLinea, CargaFilas, CargaModulo } from '@/shared/ui/CargaModulo';
import { SelectorRetiroMotorizado, type RetiroMotorizado } from './retiroMotorizado';
import { Quien } from '@/shared/ui/Quien';
import { ReintegrosProveedor } from './ReintegrosProveedor';
import { ExcedentesRecepcion } from './ExcedentesRecepcion';
import { PendientesCotizar } from './PendientesCotizar';
import { supabase } from '@/shared/lib/supabase';
import { ivaDesdePorcentaje, montoExentoDeItems, porcentajeDesdeIva } from './impuestosOc';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Modal, ConfirmDialog } from '@/shared/ui/Modal';
import { MenuAcciones, type MenuAccionItem } from '@/shared/ui/MenuAcciones';
import './compras-listas.css';
import { useEsMovil } from '@/shared/ui/useEsMovil';
import { MAX_MINIMIZADAS, fijarRestauradorModulo, intercambiarMinimizada, minimizar, quitarMinimizada, vaciarMinimizadas } from '@/shared/lib/minimizadas';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { DespieceResBloque } from './DespieceResBloque';
import {
  cortesListos, despieceInicial, erroresDespiece, esResEnCanal,
  type DespiecePorItem, type EstadoDespiece,
} from './despieceRes';
import { toast } from '@/shared/ui/Toast';
import { notify } from '@/shared/lib/notify';
import { mensajeError } from '@/shared/lib/errores';
import { previewArchivo } from '@/shared/lib/reportePreview';
import { FacturasOcModal, ordenTieneFotosDelivery } from './FacturasOcModal';
import { OrdenPagarWhatsappModal } from './OrdenPagarWhatsappModal';
import { mensajeConfirmarRetiroWhatsapp } from './confirmarRetiroWhatsapp';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { esCambioProveedor, leerCambioProveedor, textoCambioProveedor, textoReeleccionPorCambio, type EventoCambioProveedor } from './cambioProveedor';
import { dateTime, money, montoMoneda, num, relTime } from '@/shared/lib/format';
import { getTasaHoy } from '@/modules/tesoreria/tasas.repository';
import { useRealtime } from '@/shared/lib/useRealtime';
import { listAlertasMercadoPendientes, marcarAlertaAtendida, type AlertaMercado } from '@/modules/cocina/alertasMercado.repository';
import { ComprasFijasModal } from './ComprasFijasModal';
import { esSugerencia, estadoFija, renglonesDePlantilla, cantidadesPrevias, textoEstadoFija, type CompraFija } from './comprasFijas';
import { listComprasFijas, marcarCompraFijaGenerada, ultimosItemsDe } from './comprasFijas.repository';
import { crearCompraDirecta as crearCompraDirectaFija } from './compras.repository';
import { hoyVenezuela as hoyVenezuelaFijas } from '@/shared/lib/rangosFecha';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import type {
  EstadoOrden,
  EventoHistorial,
  ItemOrden,
  Orden,
  PagoMetodo,
  Producto,
  Proveedor,
  RetencionMomento,
  Usuario,
} from '@/shared/lib/types';
import { INTERRUPTOR_RETENCION_MOMENTO, SEDES_ENTREGA, etiquetaSedeEntrega, MODALIDADES_ENTREGA, etiquetaModalidadEntrega, type ModalidadEntrega } from '@/shared/lib/types';
import { COL_POR_RETIRAR, enPendientePorRecibir, esperaRetiro, textoEventoDelivery } from './retiroOc';
import { indicarMetodoPagoCredito } from './pedidos.repository';
import { confirmarRetiroOc, reelegirModalidadEntregaOc, retencionAntesDePagar } from './pedidos.repository';
import { interruptorActivo, useInterruptorDesde } from '@/shared/lib/interruptores';
import { soloOrdenesPropias } from './visibilidadSolicitudes';
import { CLAVE_INTERRUPTOR as CLAVE_INTERRUPTOR_REVISION_ALMACEN } from '@/modules/solicitudesAlmacen/solicitudesAlmacen.repository';
import { agregarNombreGenerico, itemsParaSpGenerica, normalizarNombreGenerico, skuVisible, spConNombresGenericos } from './nombresGenericos';
import { productoMismoNombre, productosParecidos } from './nombresParecidos';
import {
  aprobarOrden,
  aprobarOcsEnLote,
  actualizarComprarItems,
  actualizarOrdenEditable,
  actualizarDetalleServicio,
  registrarAnticipoServicio,
  reabrirOrdenCancelada,
  cancelarOrden,
  cancelarOcConReintegro,
  crearOrden,
  FINALIDAD_MERCADO,
  getUltimaCompraMercado,
  subirImagenOrden,
  getImagenOrdenSignedUrl,
  eliminarImagenOrden,
  desistirProveedor,
  finalizarPedido,
  getCurrentUsuario,
  getHistoricoPreciosPorSku,
  listOrdenes,
  listProductosActivos,
  listProveedores,
  nextCodigo,
  recibirOrdenParcial,
  enviarCreditoARecepcion,
  actualizarCondicionCreditoOrden,
  listAbonos,
  urlAdjuntoOc,
  adjuntarFacturaRecepcion,
  indicarMetodoPago,
  getOrdenById,
  reabrirEleccionOferta,
  METODOS_PAGO,
  labelMetodoPago,
  type PrecioHistorico,
} from './pedidos.repository';
import type { RecepcionRenglon } from './pedidos.repository';
import { MarcaRecibidaCampos, useMarcasRecibidas } from './MarcaRecibidaCampos';
import { avisarCambiosDeMarca } from './avisoMarcaDistinta';
import { ReporteReintegrosDesdeCompras } from '@/modules/retenciones/ReporteReintegroProveedores';
import { ReporteReintegrosCompras } from '@/modules/retenciones/ReporteReintegrosCompras';
import { ReporteComprasModal } from './ReporteComprasModal';
import { ExportarComprasModal } from './ExportarComprasModal';
import { CierreDiarioModal } from './CierreDiarioModal';
import { ReportePendientesPagarModal } from './ReportePendientesPagarModal';
import { listOfertasByOrden, listOfertasCotizaciones, labelCondicionPago, getPdfOfertaSignedUrl, CONDICIONES_PAGO } from './ofertas.repository';
import { baseNetaDesdeTotal, impuestosDeOrden, recomponerConIva, recomponerImpuestos } from './impuestosOrden';
import { esRecargaAgua } from './servicios.repository';
import { obtenerInfoModalidadPago } from './modalidadPago';
import {
  RETENCION_INFO, TIPOS_RETENCION, calcularRetencionesCompras, errorRetencionesCompras, netoAPagarCompras,
  pctTexto, uiInicialRetenciones, type CamposRetencionesCompras, type RetencionesCompras, type RetencionesUi, type TipoRetencion,
} from './retencionesCompras';
import { IMPUESTO_LABEL, IMPUESTOS_PAGO, type ImpuestoPago, type MonedaImpuesto } from './impuestosMoneda';
import { listCajasActivas } from '@/modules/salidas/cajas.repository';
import type { AbonoCredito, Caja } from '@/shared/lib/types';
import { listDatosPago, requiereDatos, type DatosPago } from './datosPago.repository';
import { DatosPagoFields, validarDatosPago } from '@/shared/ui/DatosPagoFields';
import { crearEvaluacion } from './evaluaciones.repository';
import { createProducto, updateProducto, getUnidades, nextSku, buscarProductosParecidos, type ProductoParecido } from '@/modules/inventario/inventario.repository';
import { ProductoParecidoModal } from '@/modules/inventario/ProductoParecidoModal';
import { rotuloConversion } from '@/modules/inventario/presentaciones';
import { esCategoriaReal, MENSAJE_CATEGORIA_OBLIGATORIA } from '@/modules/inventario/categoriaReal';
import { CategoriaProductoSelect, asegurarCategoria } from '@/modules/inventario/CategoriaProductoSelect';
import { listUsuarios } from '@/modules/usuarios/usuarios.repository';
import { crearMapaPersonasCompras, nombrePersonaCompras } from './personasCompras';
import { coincideOrden, personasQueRealizaron, realizadaPor } from './buscarOrdenes';
import type { OfertaProveedor } from '@/shared/lib/types';
import { OfertasComparativa } from './OfertasComparativa';
import { FacturasDirectas } from './FacturasDirectas';
import { agregarAdjuntoDirecto, listAdjuntosDirectos, urlAdjuntoDirecto, type AdjuntoDirecto } from './adjuntosDirectos.repository';
import { useP03 } from './useP03';
import { DetalleServicioBloque } from './DetalleServicioBloque';
import { AnticipoPagoBloque } from './AnticipoPagoBloque';
import { AgregarOfertaModal } from './AgregarOfertaModal';
import { ChatOrden } from './ChatOrden';
import { noLeidosPorOrden } from './ordenChat.repository';
import { descargarTrazabilidadPdf } from './trazabilidadPdf';
import { descargarListaMaterialesPdf } from './listaMaterialesPdf';
import { enviarTrazabilidadAMultiples } from './enviarTrazabilidad';
import { descargarOrdenCompraPdf } from './ordenCompraPdf';
import { CompraDirectaView } from './CompraDirectaView';
import { ServicioDirectoView } from './ServicioDirectoView';
import { OcPorLoteView } from './OcPorLoteView';
import { puedeAprobarOc, puedeCancelarOc, MSG_SOLO_AUTORIZADOS_CANCELA, ESTADOS_FIRMADOS_GG } from './aprobadoresOc';
// Lectura cruzada a Retenciones (EXCEPCIÓN DE ALCANCE autorizada): badge «de un vistazo» del
// estado de retención de la OC. Estado GRUESO: se ancla en retencion_finalizada/paths de la
// propia orden (sin leer libro ni caja); «retenida/pagada» coinciden con el módulo, solo
// «parcial» puede diferir en bordes. Es la MISMA fuente (estadoRetencion.ts).
import { estadoRetencionSoloOrden, badgeEstadoRetencion, textoPago } from '@/modules/retenciones/estadoRetencion';
import { BannerAlertasCredito, BadgesCondicionCredito, ModalEditarCredito, CamposCreditoForm, validarCamposCredito } from './CamposCreditoForm';
import { listarAlertasCreditoPorVencer, resolverInfoCredito } from './creditoVencimiento';
import type { CreditoDetalle } from '@/shared/lib/types';

/** ¿La OC está en el flujo de retención? Solo entonces mostramos el badge, para no meter ruido. */
function ocEnRetencion(o: Orden): boolean {
  return !!(o.retencion_momento || o.retencion_finalizada || o.retencion_iva_path
    || o.retencion_islr_path || o.retencion_municipal_path || o.retencion_aplicada);
}
import { useAutorizados } from '@/modules/usuarios/autorizados.repository';
import { CategoriasModal } from './CategoriasModal';
import { CrearServicioModal } from './CrearServicioModal';
import { FotosOrdenServicioDeSp } from '@/modules/maquinaria/FotosOrdenServicio';
import { FichaEquipoCompras } from './FichaEquipoCompras';
import { listEquipos } from '@/modules/maquinaria/maquinariaEquipos.repository';
import { EditarPreciosOcModal } from './EditarPreciosOcModal';
import { SolicitudesAlmacenPage } from '@/modules/solicitudesAlmacen/SolicitudesAlmacenPage';
import { listActivosPedido, addCatalogoPedido } from './pedidoCatalogos.repository';
import { fijarNumeroAdministracion } from '@/modules/proveedores/proveedores.repository';
import { rotuloMarcaModelo, tieneMarcaModelo } from '@/shared/lib/marcaModelo';

/* ============================================================
   Golden Touch · Pedidos / Órdenes · Página principal
   Mantiene la lógica de negocio del demo (estados, historial,
   reglas de aprobación) sobre datos persistidos en Supabase.
   ============================================================ */

const VIEW_KEY = 'mgg.view.pedidos';
const SCOPE_KEY = 'mgg.scope.pedidos';
type ViewMode = 'kanban' | 'lista';
type Scope = 'pedidos' | 'almacen' | 'oc' | 'compra_directa' | 'oc_lote' | 'servicios' | 'servicio_directo';

// Columnas del kanban según el "scope" (Pedidos vs Órdenes de Compra).
// Cada columna del Kanban muestra solo las 10 más recientes; el resto queda
// disponible en el Histórico (que lista TODAS las órdenes). Las columnas de
// "cola activa" (cargar ofertas / intake que espera acción) se marcan
// `sinLimite` para mostrarlas completas y no ocultar trabajo pendiente.
// 06/11/2026: «por_retirar» es una columna virtual (OC pagada que espera que Compras confirme el retiro).
type ColKey = EstadoOrden | typeof COL_POR_RETIRAR;
type KanbanCol = { key: ColKey; label: string; sinLimite?: boolean };
const KANBAN_COLS_PEDIDOS: KanbanCol[] = [
  // 31/10/2026: con el flujo nuevo la SP pasa primero por Almacén (interruptor compras_revision_almacen).
  { key: 'revision_almacen', label: 'En revisión de Almacén', sinLimite: true },
  { key: 'pendiente', label: 'Pendiente', sinLimite: true },
  { key: 'aprobada', label: 'Aprobada' },
  { key: 'recibida', label: 'Recibida' },
  { key: 'finalizada', label: 'Finalizada' },
  { key: 'cancelada', label: 'Cancelada' },
];

// 06/11/2026 (pedido de la administradora): estas tarjetas, en este orden y con estos nombres.
// Ya no hay «Pagada», «Pendiente por recepción» ni «Proveedor desistió»:
//  · «Pendiente por recibir» junta la OC pagada sin recibir (confirme o no el retiro) y la que
//    espera recepción por contra entrega / crédito saldado (estado por_recibir).
//  · La pagada que ya se recibió (contra entrega pagada después) va a «Recibida».
//  · La de proveedor desistido va a «Pendiente por cargar ofertas», donde se vuelve a cotizar.
const KANBAN_COLS_OC: KanbanCol[] = [
  { key: 'aprobada', label: 'Pendiente por cargar ofertas', sinLimite: true }, // OP aprobada → cargar cotizaciones
  { key: 'oc_creada', label: 'Pendientes por aprobar' },                      // oferta elegida → espera aprobación
  { key: 'cuenta_abierta', label: 'Crédito / cuentas abiertas' },             // a crédito → abonos hasta saldar
  { key: 'confirmada_metodo', label: 'Pendiente método de pago' },            // gerente confirmó → falta método
  { key: 'oc_aprobada', label: 'Confirmada pagar' },                          // método indicado → Tesorería
  { key: COL_POR_RETIRAR, label: 'Pendiente por recibir', sinLimite: true },  // pagada → confirmar retiro → delivery → almacén
  { key: 'recibida', label: 'Recibida' },
  { key: 'finalizada', label: 'Finalizada' },
  { key: 'cancelada', label: 'Canceladas' },
];

// Columnas del kanban de SERVICIOS. Mismo procedimiento/flujo que la OC
// (solicitud con correlativo → aprobar → cotizar → aprueba Gerente General →
// Tesorería), solo cambian las etiquetas para el contexto de servicios.
const KANBAN_COLS_SERVICIOS: KanbanCol[] = [
  { key: 'pendiente', label: 'Solicitado', sinLimite: true },                 // SS creada → espera aprobación para cotizar
  { key: 'aprobada', label: 'Pendiente por cargar ofertas', sinLimite: true },          // aprobada → cargar cotizaciones
  { key: 'oc_creada', label: 'Ordenes pendiente por aprobar' },  // oferta elegida → espera aprobación
  { key: 'cuenta_abierta', label: 'Crédito / cuentas abiertas' },             // a crédito → abonos hasta saldar
  { key: 'confirmada_metodo', label: 'Confirmado (indicar método de pago)' }, // gerente confirmó → falta método
  { key: 'oc_aprobada', label: 'Confirmado pagar' },                          // método indicado → Tesorería
  { key: 'por_recibir', label: 'Pendiente por realizar' },                    // pagado/crédito saldado → ejecutar servicio
  { key: 'pagada', label: 'Pagado' },
  { key: 'recibida', label: 'Servicio realizado' },
  { key: 'finalizada', label: 'Finalizado' },
  { key: 'desistida_proveedor', label: 'Proveedor desistió' },
  { key: 'cancelada', label: 'Cancelado' },
];

// Etiqueta y clase visual de cada evento del historial (igual al demo).
function eventLabel(ev: string): string {
  return (
    {
      creada: 'Orden creada',
      aprobada: 'Aprobada',
      rechazada: 'Rechazada',
      cancelada: 'Cancelada por la empresa',
      desistida_proveedor: 'Proveedor desistió',
      proveedor_cambiado: 'Cambio de proveedor',
      oc_creada: 'OC creada (oferta elegida)',
      confirmada_metodo: 'OC confirmada · indicar método de pago',
      confirmada_por_recibir: 'OC confirmada · pendiente por recepción',
      confirmada_cuenta_abierta: 'OC confirmada · crédito (cuenta abierta)',
      metodo_pago: 'Método de pago indicado · enviada a pagar',
      oc_aprobada: 'Confirmada pagar',
      nota_editada: 'Nota de la SP actualizada',
      precios_editados: 'Precios o cantidades editados · total a pagar actualizado',
      orden_modificada: 'Orden modificada',
      items_actualizados: 'Ítems actualizados',
      total_corregido: 'Total corregido (IVA que no se había sumado)',
      cancelada_reabierta: 'Orden reabierta · pendiente por cargar ofertas',
      eleccion_reabierta: 'Elección de oferta reabierta (reelegir)',
      op_repartida: 'Repartida entre varios proveedores',
      op_repartida_parcial: 'Repartida en parte (quedaron ítems sin asignar)',
      oc_creada_reparto: 'OC creada por reparto',
      sede_entrega: 'Destino de entrega indicado',
      reparto_revertido: 'Reparto revertido (vuelve a la orden madre)',
      iva_restituido: 'IVA de la oferta restituido (el total ya lo incluía)',
      // Escritos así antes de corregir el nombre del evento; se siguen traduciendo.
      confirmada_confirmada_metodo: 'OC confirmada · indicar método de pago',
      confirmada_confirmada_por_recibir: 'OC confirmada · pendiente por recepción',
      confirmada_confirmada_cuenta_abierta: 'OC confirmada · crédito (cuenta abierta)',
      abono: 'Abono registrado (crédito)',
      anticipo_por_pagar: 'Anticipo programado para Tesorería',
      anticipo: 'Pago anticipado registrado (adelanto)',
      anticipo_quitado: 'Pago anticipado quitado',
      credito_saldado: 'Crédito saldado · pendiente por recepción',
      pagada: 'Pago registrado (Tesorería)',
      retiro_confirmado: 'Retiro confirmado por Compras',
      modalidad_cambiada: 'Transporte reelegido',
      delivery_tomado: 'Delivery tomado',
      delivery_en_ruta: 'Delivery en ruta',
      delivery_entregado: 'Delivery entregado',
      delivery_cancelado: 'Delivery cancelado',
      pagada_sin_caja: 'Pagada sin descontar caja (Tesorería)',
      recibida: 'Recepción confirmada',
      res_despiezada: 'Res en canal despiezada',
      marca_distinta: 'Llegó otra marca',
      finalizada: 'Pedido finalizado',
    } as Record<string, string>
  )[ev] ?? ev;
}
function eventClass(ev: string): string {
  return (
    {
      aprobada: 'ok',
      rechazada: 'err',
      cancelada: 'err',
      desistida_proveedor: 'warn',
      proveedor_cambiado: 'info',
      oc_creada: 'info',
      confirmada_metodo: 'info',
      confirmada_por_recibir: 'info',
      confirmada_cuenta_abierta: 'warn',
      metodo_pago: 'ok',
      oc_aprobada: 'ok',
      precios_editados: 'info',
      orden_modificada: 'info',
      items_actualizados: 'info',
      total_corregido: 'warn',
      eleccion_reabierta: 'warning',
      op_repartida: 'info',
      op_repartida_parcial: 'warn',
      oc_creada_reparto: 'info',
      reparto_revertido: 'warn',
      iva_restituido: 'info',
      confirmada_confirmada_metodo: 'info',
      confirmada_confirmada_por_recibir: 'info',
      confirmada_confirmada_cuenta_abierta: 'warn',
      abono: 'info',
      anticipo: 'info',
      anticipo_quitado: 'warn',
      credito_saldado: 'ok',
      pagada: 'ok',
      retiro_confirmado: 'info',
      modalidad_cambiada: 'info',
      delivery_tomado: 'info',
      delivery_en_ruta: 'info',
      delivery_entregado: 'ok',
      delivery_cancelado: 'warn',
      recibida: 'ok',
      res_despiezada: 'info',
      marca_distinta: 'warn',
      finalizada: 'ok',
    } as Record<string, string>
  )[ev] ?? '';
}

type ModalKind =
  | { kind: 'none' }
  | { kind: 'detail'; ordenId: string }
  | { kind: 'create'; mercado?: boolean; compraFija?: CompraFija | null }
  | { kind: 'create_servicio' }
  | { kind: 'approve'; orden: Orden }
  | { kind: 'confirm-oc'; orden: Orden }
  | { kind: 'metodo-pago'; orden: Orden }
  | { kind: 'metodo-credito'; orden: Orden }
  | { kind: 'reabrir-cancelada'; orden: Orden }
  | { kind: 'cancel'; orden: Orden }
  | { kind: 'desistir'; orden: Orden }
  | { kind: 'receive'; orden: Orden }
  | { kind: 'abono'; orden: Orden }
  | { kind: 'finalizar'; orden: Orden }
  | { kind: 'price-history'; sku: string; nombre: string }
  | { kind: 'edit-orden'; orden: Orden }
  | { kind: 'editar-credito'; orden: Orden }
  | { kind: 'add-offer'; orden: Orden }
  | { kind: 'edit-offer'; orden: Orden; oferta: OfertaProveedor };

export function PedidosPage() {
  const { user } = useSession();
  const { can, role, appUser, isAdmin: isPermAdmin } = usePermissions();
  const esMovil = useEsMovil();
  const navigate = useNavigate();
  const [excedentesCount, setExcedentesCount] = useState(0);
  const [reintegrosCount, setReintegrosCount] = useState(0);
  const [cotizarPendCount, setCotizarPendCount] = useState(0);
  const [abrirExcedentesKey, setAbrirExcedentesKey] = useState(0);
  const [abrirReintegrosKey, setAbrirReintegrosKey] = useState(0);
  const [abrirCotizarPendKey, setAbrirCotizarPendKey] = useState(0);
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [ordenes, setOrdenes] = useState<Orden[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [proveedoresAll, setProveedoresAll] = useState<Proveedor[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filterText, setFilterText] = useState('');
  const [filterEstado, setFilterEstado] = useState<ColKey | ''>('');
  // «Realizadas por»: correo del analista de Compras que hizo la OC ('' = todos). 17/10/2026.
  const [filterPersona, setFilterPersona] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(VIEW_KEY) : null;
    return saved === 'lista' ? 'lista' : 'kanban';
  });
  // Al entrar al módulo siempre arrancamos en "Órdenes de Pedido" (vista por defecto).
  const [scope, setScope] = useState<Scope>('pedidos');

  const [modal, setModal] = useState<ModalKind>({ kind: 'none' });
  const [categoriasOpen, setCategoriasOpen] = useState(false);
  const [offersReloadKey, setOffersReloadKey] = useState(0);
  // Mensajes de chat NO leídos por orden (chip 💬 N en tarjetas/filas).
  const [noLeidos, setNoLeidos] = useState<Map<string, number>>(new Map());
  // 05/11/2026: en «Pendiente» la orden todavía no tiene analista guardado: es quien
  // cargó la última cotización (para mostrarlo en la tarjeta del kanban).
  const [analistaOferta, setAnalistaOferta] = useState<Map<string, string>>(new Map());
  // Alertas de Cocina: "hay que restablecer el mercado" (tarjeta para Compras).
  const [alertasMercado, setAlertasMercado] = useState<AlertaMercado[]>([]);
  // Modal del reporte «Pendientes por pagar» (PDF · Excel · WhatsApp viven ahí adentro).
  const [pendientesPagarOpen, setPendientesPagarOpen] = useState(false);
  // Modal del reporte «Compras por estado» (las tres salidas viven ahí adentro).
  const [reporteComprasOpen, setReporteComprasOpen] = useState(false);
  const [tablaIslrServiciosOpen, setTablaIslrServiciosOpen] = useState(false);
  const [reporteReintegrosOpen, setReporteReintegrosOpen] = useState(false);
  const [reporteReintegrosFiscalesOpen, setReporteReintegrosFiscalesOpen] = useState(false);
  const [reporteMoldeableOpen, setReporteMoldeableOpen] = useState(false);
  const [cierreDiarioOpen, setCierreDiarioOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const filas = await listOrdenes().catch(async () => {
        await new Promise((resolve) => setTimeout(resolve, 2500));
        return listOrdenes();
      });
      setOrdenes(filas);
    } catch (e) {
      setError(mensajeError(e, 'Error al cargar pedidos'));
    }
  }, []);

  const cargarProductos = useCallback(async () => {
    try { setProductos(await listProductosActivos()); }
    catch { /* Se conserva el catálogo anterior. */ }
  }, []);

  const cargarProveedores = useCallback(async () => {
    try {
      const lista = await listProveedores();
      setProveedores(lista.filter((p) => p.estado === 'activo'));
      setProveedoresAll(lista);
    } catch { /* Se conserva el catálogo anterior. */ }
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    void cargarProductos();
    void cargarProveedores();
    let vigente = true;
    void listUsuarios().then((lista) => { if (vigente) setUsuarios(lista); }).catch(() => undefined);
    return () => { vigente = false; };
  }, [cargarProductos, cargarProveedores, user?.id]);

  useRealtime(['productos'], () => { void cargarProductos(); });
  useRealtime(['proveedores'], () => { void cargarProveedores(); });

  // Realtime multiusuario: las órdenes/compras se reflejan al instante entre usuarios.
  useRealtime(['ordenes', 'maquinaria_ordenes_servicio'], () => { void refresh(); });

  // No leídos del chat por orden (para el chip 💬). Se recalcula al cambiar las
  // órdenes y en vivo cuando entra/se lee un mensaje.
  const refreshNoLeidos = useCallback(async () => {
    if (!user?.id || !user?.email || !ordenes.length) { setNoLeidos(new Map()); return; }
    try {
      const m = await noLeidosPorOrden(ordenes.map((o) => o.id), user.id, user.email);
      setNoLeidos(m);
    } catch { /* best-effort */ }
  }, [ordenes, user?.id, user?.email]);
  useEffect(() => { void refreshNoLeidos(); }, [refreshNoLeidos]);
  const refreshAnalistaOferta = useCallback(async () => {
    const ids = ordenes.filter((o) => !o.oc_creada_por && !o.aprobada_por && ['pendiente', 'revision_almacen', 'aprobada'].includes(o.estado)).map((o) => o.id);
    if (!ids.length) { setAnalistaOferta(new Map()); return; }
    try {
      const { data } = await supabase.from('ofertas_proveedor').select('orden_id, registrada_por_email, registrada_en')
        .in('orden_id', ids.slice(0, 300)).order('registrada_en', { ascending: false });
      const m = new Map<string, string>();
      for (const r of (data ?? []) as Array<{ orden_id: string; registrada_por_email: string | null }>) {
        if (r.registrada_por_email && !m.has(r.orden_id)) m.set(r.orden_id, r.registrada_por_email);
      }
      setAnalistaOferta(m);
    } catch { /* best-effort */ }
  }, [ordenes]);
  useEffect(() => { void refreshAnalistaOferta(); }, [refreshAnalistaOferta]);
  useRealtime(['ofertas_proveedor'], () => { void refreshAnalistaOferta(); });
  // orden_chat_lecturas: si lo leyó en otra pestaña o equipo, el chip se apaga aquí también.
  useRealtime(['orden_mensajes', 'orden_chat_lecturas'], () => { void refreshNoLeidos(); });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void getCurrentUsuario().then((actual) => {
      if (!cancelled) setUsuario(actual);
    }).catch(() => undefined);
    void refresh().finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [refresh, user?.id]);

  // Abrir el detalle de una orden desde el buscador global (?detalle=ID).
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const id = searchParams.get('detalle');
    if (!id || loading) return;
    const limpiar = () => {
      const next = new URLSearchParams(searchParams);
      next.delete('detalle');
      setSearchParams(next, { replace: true });
    };
    if (ordenes.some((o) => o.id === id)) {
      setModal({ kind: 'detail', ordenId: id });
      limpiar();
      return;
    }
    let vigente = true;
    void getOrdenById(id).then((orden) => {
      if (!vigente) return;
      if (orden) {
        setOrdenes((previas) => previas.some((o) => o.id === id) ? previas : [...previas, orden]);
        setModal({ kind: 'detail', ordenId: id });
      } else {
        toast('La orden no está disponible.', 'warning');
      }
      limpiar();
    }).catch(() => {
      if (!vigente) return;
      toast('No se pudo abrir la orden.', 'error');
      limpiar();
    });
    return () => { vigente = false; };
  }, [loading, ordenes, searchParams, setSearchParams]);

  // Pre-filtrar por estado desde la URL (?estado=pendiente), p. ej. al venir de la
  // tarjeta "Órdenes pendientes" del Dashboard. Pasa a vista Lista y aplica el filtro.
  useEffect(() => {
    const estado = searchParams.get('estado');
    if (!estado) return;
    setScope('pedidos');
    setViewMode('lista');
    setFilterEstado(estado as EstadoOrden);
    const next = new URLSearchParams(searchParams);
    next.delete('estado');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // Callback estable para abrir el detalle: evita re-renderizar todas las tarjetas
  // del kanban en cada render (KanbanCard está memoizado).
  const openDetail = useCallback((id: string) => setModal({ kind: 'detail', ordenId: id }), []);
  const proveedorMap = useMemo(
    () => new Map(proveedoresAll.map((p) => [p.id, p])),
    [proveedoresAll]
  );
  // Alertas de vencimiento de créditos de Compras (19-11-2026).
  const alertasCredito = useMemo(
    () => listarAlertasCreditoPorVencer(
      ordenes.filter((o) => o.estado === 'cuenta_abierta'),
      new Map(proveedoresAll.map((p) => [p.id, p.razon_social])),
    ),
    [ordenes, proveedoresAll],
  );
  // email|id → "NOMBRE APELLIDO" para mostrar personas en vez del correo.
  const personaMap = useMemo(
    () => crearMapaPersonasCompras(usuarios),
    [usuarios]
  );

  // 07/11/2026 (urgente): confirmar el retiro con un clic desde la tarjeta de «Pendiente por recibir».
  // Sin modalidad indicada se abre el detalle para elegirla.
  const [confirmandoRetiro, setConfirmandoRetiro] = useState<string | null>(null);
  // 27/11/2026: al confirmar el retiro se abre el WhatsApp ya armado. Nada se envía solo.
  const [retiroWhatsappTexto, setRetiroWhatsappTexto] = useState<string | null>(null);
  const confirmarRetiroRapido = useCallback(async (o: Orden) => {
    if (!o.modalidad_entrega || o.modalidad_entrega === 'delivery') { openDetail(o.id); return; }
    setConfirmandoRetiro(o.id);
    try {
      const confirmada = await confirmarRetiroOc(o, o.modalidad_entrega, user?.email ?? '');
      setRetiroWhatsappTexto(mensajeConfirmarRetiroWhatsapp(
        confirmada,
        confirmada.proveedor_id ? proveedorMap.get(confirmada.proveedor_id) ?? null : null,
        confirmada.modalidad_entrega ?? o.modalidad_entrega,
        user?.email,
        personaMap,
      ));
      notify(o.modalidad_entrega === 'proveedor'
        ? `OC ${o.oc_codigo} · retiro confirmado: la trae el proveedor`
        : `OC ${o.oc_codigo} · retiro confirmado: enviada a ${o.modalidad_entrega === 'carga_pesada' ? 'Carga pesada' : 'Delivery'}`, 'success', { link: '#/app/pedidos' });
      await refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo confirmar el retiro', 'error');
    } finally { setConfirmandoRetiro(null); }
  }, [openDetail, refresh, user?.email, proveedorMap, personaMap]);

  // 27/11/2026: las OC ya confirmadas también deben poder abrir el WhatsApp.
  // Se arma con los datos guardados en la OC (quién y cuándo confirmó), no con el estado local.
  const verWhatsappRetiro = useCallback((o: Orden) => {
    setRetiroWhatsappTexto(mensajeConfirmarRetiroWhatsapp(
      o,
      o.proveedor_id ? proveedorMap.get(o.proveedor_id) ?? null : null,
      o.modalidad_entrega ?? 'delivery',
      user?.email,
      personaMap,
    ));
  }, [proveedorMap, user?.email, personaMap]);

  const isAdmin = isPermAdmin || usuario?.role === 'admin' || role === 'admin';
  // La matriz de permisos gobierna el acceso (no el rol hardcodeado). El "aprobar" final
  // de la OC lo hacen el admin o los usuarios autorizados (regla de negocio).
  // 31/10/2026: el viejo «Pedidos / Compras» (clave `pedidos`) se separó en dos permisos y
  // ya NO decide nada en esta pantalla (sigue en la base para pagar/recibir/retener):
  //   · `compras` ('escritura') → trabaja TODO Compras (OC, lote, directas, servicios,
  //     reportes, categorías, mercado, aprobar SP, ofertas…).
  //   · `solicitud_pedido` ('escritura') → solo CREA Solicitudes de Pedido (y de servicio)
  //     y sigue las fases de las que él creó.
  const canManageProcurement = isAdmin || can('compras', 'escritura');
  const puedeCrearSolicitud = isAdmin || can('solicitud_pedido', 'escritura') || canManageProcurement;
  // APROBAR la Solicitud de Pedido (pendiente → aprobada) la hace COMPRAS
  // (analista). La firma final de la OC (oc_creada → oc_aprobada) la hacen el admin y
  // los usuarios de Roles y Permisos › «Usuarios autorizados para:» con «Aprobar órdenes
  // de compra» (aprobadoresOc.ts). Reforzado en la base por el trigger enforce_admin_aprueba_orden,
  // que gatea oc_aprobada_por con puede_aprobar_oc() (admin o usuarios_autorizados.aprobar_oc).
  useAutorizados(); // vuelve a pintar cuando cambia la lista de autorizados
  const userEmail = appUser?.email ?? usuario?.email ?? user?.email ?? '';
  const userRole = usuario?.role ?? role;
  const puedeAprobarSolicitud = canManageProcurement; // SP: Compras (analista/admin)
  const puedeAprobarPedidos = puedeAprobarOc(userRole, userEmail); // OC: admin o usuario autorizado
  const canVerCompras = canManageProcurement || can('compras', 'lectura') || puedeAprobarPedidos;
  // La pestaña «Revisión de Almacén» es de quien tiene Inventario (Almacén, Compras, admin).
  const puedeVerAlmacen = can('inventario');

  // Quien no ve Compras solo trabaja Solicitud de Pedido (y Revisión de Almacén si es de
  // Almacén): lo mantenemos en esos scopes.
  useEffect(() => {
    if (scope === 'almacen') { if (!puedeVerAlmacen) setScope('pedidos'); }
    else if (!canVerCompras && scope !== 'pedidos') setScope('pedidos');
  }, [canVerCompras, puedeVerAlmacen, scope]);

  // Alertas de Cocina (restablecer el mercado): solo le importan a Compras.
  const refreshAlertas = useCallback(async () => {
    if (!canManageProcurement) { setAlertasMercado([]); return; }
    try { setAlertasMercado(await listAlertasMercadoPendientes()); }
    catch { /* best-effort */ }
  }, [canManageProcurement]);
  useEffect(() => { void refreshAlertas(); }, [refreshAlertas]);
  useRealtime(['alertas_mercado'], () => { void refreshAlertas(); });

  // Compras FIJAS (12/11/2026): tablero, aviso de las que tocan y generación.
  const [comprasFijas, setComprasFijas] = useState<CompraFija[]>([]);
  const [comprasFijasOpen, setComprasFijasOpen] = useState(false);
  const refreshComprasFijas = useCallback(async () => {
    if (!canManageProcurement) { setComprasFijas([]); return; }
    try { setComprasFijas((await listComprasFijas()).lista); } catch { /* best-effort */ }
  }, [canManageProcurement]);
  useEffect(() => { void refreshComprasFijas(); }, [refreshComprasFijas]);
  useRealtime(['compras_fijas'], () => { void refreshComprasFijas(); });
  // Aviso de la campana de una compra fija (?comprasFijas=1): abre el tablero.
  useEffect(() => {
    if (searchParams.get('comprasFijas') !== '1') return;
    if (canManageProcurement) setComprasFijasOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete('comprasFijas');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, canManageProcurement]);
  const fijasQueTocan = useMemo(() => {
    const hoy = hoyVenezuelaFijas();
    return comprasFijas.filter((c) => ['vencida', 'hoy'].includes(estadoFija(c, hoy)));
  }, [comprasFijas]);
  const fijasSugeridas = useMemo(() => comprasFijas.filter(esSugerencia), [comprasFijas]);
  const plantillaMercado = useMemo(
    () => comprasFijas.find((c) => c.activa && c.finalidad === FINALIDAD_MERCADO) ?? null,
    [comprasFijas],
  );
  function generarSolicitudFija(c: CompraFija) {
    setComprasFijasOpen(false);
    setModal({ kind: 'create', mercado: false, compraFija: c });
  }
  async function generarCompraDirectaFija(c: CompraFija) {
    try {
      const tieneLista = c.productos.length > 0;
      const previo = tieneLista ? { items: [], codigo: null, fecha: null } : await ultimosItemsDe(c);
      const renglones = renglonesDePlantilla(c, productos, tieneLista ? new Map() : cantidadesPrevias(previo.items));
      if (!renglones.length) { toast('La compra fija no tiene productos: edítala y agrega categorías o productos.', 'error'); return; }
      const conocidos = new Set(productos.map((p) => p.id));
      const extrasCatalogo: Producto[] = renglones
        .filter((r) => r.productoId && !conocidos.has(r.productoId))
        .map((r) => ({
          id: r.productoId!, sku: r.sku, nombre: r.nombre, categoria: 'GENERAL',
          unidad: r.unidad || 'und', almacen: 'General', stock: 0, stock_min: 0, precio: 0, estado: 'activo',
        } as Producto));
      const creada = await crearCompraDirectaFija({
        lineas: renglones.filter((r) => r.productoId).map((r) => ({ modo: 'existente' as const, productoId: r.productoId!, cantidad: Number(r.cantidad) || 1 })),
        almacen: 'General', proveedorId: c.proveedor_id, proveedorNombre: c.proveedor_nombre,
        nota: c.nota || `Compra fija: ${c.nombre}`, compraFijaId: c.id,
        actor: usuario?.email ?? user?.email ?? 'sistema', actorName: usuario?.nombre ?? null,
      }, [...productos, ...extrasCatalogo]);
      await marcarCompraFijaGenerada(c, { tipo: 'compra_directa', id: creada.id, codigo: creada.codigo }).catch(() => { /* la compra ya quedó */ });
      toast(`Compra directa ${creada.codigo ?? ''} creada en proceso con ${renglones.length} producto(s): ajusta cantidades y precios.`, 'success');
      setComprasFijasOpen(false);
      setScope('compra_directa');
      void refreshComprasFijas();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo crear la compra directa', 'error');
    }
  }

  async function atenderAlerta(id: string) {
    try { await marcarAlertaAtendida(id, user?.email ?? 'sistema'); await refreshAlertas(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo marcar', 'error'); }
  }

  // El admin o quien aprueba OC arranca directo en Órdenes de Compra (una sola vez, al cargar su perfil).
  const scopeDefaulted = useRef(false);
  useEffect(() => {
    if ((!usuario && !appUser) || scopeDefaulted.current) return;
    scopeDefaulted.current = true;
    // Si venimos con ?tab=… (p. ej. desde la tarjeta del Dashboard), respetarlo.
    if (searchParams.get('tab')) return;
    if (isAdmin || puedeAprobarPedidos) setScope('oc');
  }, [usuario, appUser, isAdmin, puedeAprobarPedidos, searchParams]);

  // Abrir un tab directo desde la URL (?tab=oc_lote), p. ej. desde la tarjeta
  // "Órdenes pendientes" del Dashboard → "OC por lote".
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (!tab) return;
    scopeDefaulted.current = true; // que no lo pise el default del admin
    setScope(tab as Scope);
    const next = new URLSearchParams(searchParams);
    next.delete('tab');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // Abrir directamente el modal de Solicitud de Pedido / Servicio desde el Dashboard (?accion=nueva_sp|nuevo_servicio).
  useEffect(() => {
    const accion = searchParams.get('accion');
    if (!accion) return;
    if (puedeCrearSolicitud) {
      if (accion === 'nueva_sp') {
        scopeDefaulted.current = true;
        setScope('pedidos');
        setModal({ kind: 'create' });
      } else if (accion === 'nuevo_servicio') {
        scopeDefaulted.current = true;
        setScope('servicios');
        setModal({ kind: 'create_servicio' });
      }
    }
    const next = new URLSearchParams(searchParams);
    next.delete('accion');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, puedeCrearSolicitud]);

  const [equiposMap, setEquiposMap] = useState<Map<string, { equipo: string; marca?: string | null; modelo?: string | null; repuestos?: string[] }>>(new Map());
  useEffect(() => {
    listEquipos().then((eqs) => {
      const m = new Map<string, { equipo: string; marca?: string | null; modelo?: string | null; repuestos?: string[] }>();
      eqs.forEach((e) => m.set(e.id, { equipo: e.equipo, marca: e.marca, modelo: e.modelo }));
      setEquiposMap(m);
    }).catch(() => {});
  }, []);

  // sku → categoría, para que el buscador encuentre por categoría del producto.
  const categoriaPorSku = useMemo(() => new Map(productos.map((p) => [p.sku, p.categoria])), [productos]);
  const ctxBusqueda = useMemo(() => ({
    proveedores: proveedorMap,
    personas: personaMap,
    categorias: categoriaPorSku,
    equipos: equiposMap,
  }), [proveedorMap, personaMap, categoriaPorSku, equiposMap]);
  // 31/10/2026: quien no ve Compras (solo «Solicitud de Pedido») ve SOLO las órdenes que él
  // creó (visibilidadSolicitudes.ts). Compras, quien aprueba OC y el admin ven todas.
  const ordenesVisibles = useMemo(
    () => (canVerCompras ? ordenes : soloOrdenesPropias(ordenes, userEmail)),
    [ordenes, canVerCompras, userEmail],
  );
  // Quiénes hicieron las órdenes de la pestaña actual (para el select «Realizadas por»).
  const personasRealizaron = useMemo(() => {
    const base = ordenesVisibles.filter((o) => (scope === 'servicios' ? o.tipo === 'servicio' : !(o.tipo === 'servicio' && canVerCompras)));
    return personasQueRealizaron(base, personaMap);
  }, [ordenesVisibles, scope, canVerCompras, personaMap]);

  const filteredOrdenes = useMemo(() => {
    return ordenesVisibles.filter((o) => {
      // Los servicios viven en su propia pestaña: se muestran SOLO en "Servicios"
      // y se excluyen del resto (Solicitud de Pedido / Órdenes de Compra). Para
      // quien NO ve pestañas (solo lectura, sin acceso a "Servicios") se siguen
      // mostrando en su vista para no perder visibilidad.
      const esServicio = o.tipo === 'servicio';
      if (scope === 'servicios') { if (!esServicio) return false; }
      else if (esServicio && canVerCompras) return false;
      if (filterEstado && (filterEstado === COL_POR_RETIRAR ? !enPendientePorRecibir(o) : o.estado !== filterEstado)) return false;
      if (filterPersona && realizadaPor(o) !== filterPersona) return false;
      // Busca por TODAS las características de la orden (código, proveedor, quién la hizo,
      // productos, montos, fechas, estado, método de pago…). 17/10/2026.
      return coincideOrden(o, filterText, ctxBusqueda);
    });
  }, [ordenesVisibles, filterText, filterEstado, filterPersona, viewMode, ctxBusqueda, scope, canVerCompras]);

  function switchView(mode: ViewMode) {
    setViewMode(mode);
    try {
      localStorage.setItem(VIEW_KEY, mode);
    } catch {
      /* localStorage no disponible */
    }
  }

  function switchScope(next: Scope) {
    setScope(next);
    try {
      localStorage.setItem(SCOPE_KEY, next);
    } catch {
      /* localStorage no disponible */
    }
  }

  const kanbanCols =
    scope === 'servicios' ? KANBAN_COLS_SERVICIOS : scope === 'oc' ? KANBAN_COLS_OC : KANBAN_COLS_PEDIDOS;
  // Estados del selector: las columnas del Kanban de la pestaña (con sus mismos nombres)
  // más los demás estados que puede tener una orden. 17/10/2026: antes el filtro estaba
  // apagado en Kanban; ahora deja solo la columna elegida.
  const estadoOpciones = useMemo(() => {
    const extra: { key: ColKey; label: string }[] = [
      { key: 'pendiente', label: 'Pendientes' }, { key: 'aprobada', label: 'Aprobadas (OP)' }, { key: 'oc_creada', label: 'OC creada' },
      { key: 'oc_aprobada', label: 'OC confirmada' }, { key: 'pagada', label: 'Pagadas' }, { key: 'desistida_proveedor', label: 'Proveedor desistió' },
      { key: 'recibida', label: 'Recibidas' }, { key: 'finalizada', label: 'Finalizadas' }, { key: 'cancelada', label: 'Canceladas' },
    ];
    const base = kanbanCols.map((c) => ({ key: c.key, label: c.label }));
    return [...base, ...extra.filter((e) => !base.some((b) => b.key === e.key))];
  }, [kanbanCols]);
  const kanbanColsVisibles = filterEstado ? kanbanCols.filter((c) => c.key === filterEstado) : kanbanCols;

  // Detalle abierto: se deriva por id para reflejar datos en vivo. Pero retenemos el
  // último detalle conocido (ref) para NO cerrar el modal si un refresh (realtime al
  // cambiar de pestaña) lo deja un instante fuera de la lista. El modal solo se cierra
  // cuando el usuario lo cierra (modal.kind deja de ser 'detail').
  const detailRef = useRef<Orden | null>(null);
  // Se busca entre las visibles: con solo «Solicitud de Pedido» no se abre una orden ajena (?detalle=ID).
  const detailEncontrado = modal.kind === 'detail' ? ordenesVisibles.find((o) => o.id === modal.ordenId) ?? null : null;
  if (modal.kind === 'detail') {
    if (detailEncontrado) detailRef.current = detailEncontrado;
  } else {
    detailRef.current = null;
  }
  const currentDetail = modal.kind === 'detail' ? (detailEncontrado ?? detailRef.current) : null;

  // Pestañas minimizadas (20-10-2026): el detalle de una orden se minimiza a la
  // barra de abajo para abrir otra; viven SOLO en este módulo (al salir, AppShell avisa y se pierden).
  const tituloMin = (o: Orden) => `Orden ${o.codigo}${o.urgente ? ' · 🚨' : ''}`;
  function minimizarDetalle() {
    if (!currentDetail) return;
    const r = minimizar('Pedidos / Compras', '/app/pedidos', { id: currentDetail.id, titulo: tituloMin(currentDetail) });
    if (r === 'lleno') {
      toast(`Ya tienes ${MAX_MINIMIZADAS} pestañas minimizadas (el máximo). Restaura o descarta una para minimizar esta.`, 'warning');
      return;
    }
    setModal({ kind: 'none' });
  }
  async function restaurarMinimizada(id: string) {
    // Con una ventana de formulario abierta, restaurar la descartaría.
    if (modal.kind !== 'none' && modal.kind !== 'detail') {
      toast('Cierra la ventana abierta para restaurar esta pestaña.', 'warning');
      return;
    }
    let o = ordenes.find((x) => x.id === id) ?? null;
    if (!o) {
      // La lista cargada ya no la trae (otra sesión la movió o la borró): se pide por su id.
      try { o = await getOrdenById(id); } catch { o = null; }
      if (!o) { quitarMinimizada(id); toast('Esa orden ya no existe.', 'warning'); return; }
      const nueva = o;
      setOrdenes((prev) => (prev.some((x) => x.id === nueva.id) ? prev : [...prev, nueva]));
    }
    // Con otro detalle abierto, ese ocupa el lugar de la restaurada en la barra (no se pierde).
    if (currentDetail && currentDetail.id !== id) intercambiarMinimizada(id, { id: currentDetail.id, titulo: tituloMin(currentDetail) });
    else quitarMinimizada(id);
    setModal({ kind: 'detail', ordenId: id });
  }
  // Si la orden se abre por otro camino (lista, buscador) deja de estar «minimizada».
  useEffect(() => { if (modal.kind === 'detail') quitarMinimizada(modal.ordenId); }, [modal]);
  // La barra vive en AppShell: aquí se le dice cómo reabrir una orden minimizada.
  const restaurarRef = useRef(restaurarMinimizada);
  restaurarRef.current = restaurarMinimizada;
  useEffect(() => {
    fijarRestauradorModulo((id) => { void restaurarRef.current(id); });
    return () => fijarRestauradorModulo(null);
  }, []);
  // Al salir del módulo (con el aviso o por otro camino) la barra se pierde.
  useEffect(() => () => vaciarMinimizadas(), []);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{scope === 'almacen' ? 'Revisión de Almacén' : scope === 'oc' ? 'Órdenes de Compra' : scope === 'compra_directa' ? 'Compra Directa' : scope === 'servicio_directo' ? 'Servicio Directo' : scope === 'oc_lote' ? 'OC por lote' : scope === 'servicios' ? 'Servicios' : 'Órdenes'}</h1>
          <p className="muted hint">
            {scope === 'almacen'
              ? 'Almacén revisa cada Solicitud de Pedido antes de Compras: lo que hay en inventario lo entrega Almacén y solo lo que falta pasa a cotizar. Las solicitudes de mercado (comida) van directo a cotización: sin revisión de Almacén ni aprobación.'
              : scope === 'oc'
              ? 'Seguimiento del ciclo de compras: emisión de OC, recepción y finalización del pedido.'
              : scope === 'oc_lote'
                ? 'Checklist de órdenes de compra pendientes por confirmar. Aprueba en lote, imprime o envía por correo.'
              : scope === 'compra_directa'
                ? 'Compras sin proveedor. En proceso → Finalizada: al finalizar, el material entra al inventario.'
              : scope === 'servicio_directo'
                ? 'Servicios sin trámite (mano de obra, mantenimientos…). En proceso → Finalizada: al finalizar se carga la factura, el monto y la caja (egreso en Tesorería). Se puede vincular a un equipo de Maquinaria.'
              : scope === 'servicios'
                ? 'Solicitudes de servicio (recargas, mantenimientos…). Mismo flujo que una OC: se solicita, se aprueba, se cotiza, lo aprueba el Gerente General y va a Tesorería.'
                : canManageProcurement
                  ? 'Solicitudes de pedido generadas por analistas. Aprueba la mejor oferta antes de emitir la OC.'
                  : !canVerCompras
                    ? 'Crea tus solicitudes de pedido y sigue sus fases. Compras las cotiza y gestiona.'
                    : 'Crea solicitudes de pedido. El administrador aprueba antes de emitir la orden de compra.'}
          </p>
        </div>
        <div className="actions compras-acciones-cabecera" style={esMovil ? { display: 'flex', flexWrap: 'wrap', gap: '.4rem', width: '100%', alignItems: 'center' } : undefined}>
          {(canManageProcurement || can('compras', 'lectura')) && (scope === 'servicios' || scope === 'servicio_directo') && (
            <button type="button" className="btn btn-ghost" onClick={() => setTablaIslrServiciosOpen(true)}>
              Tabla ISLR
            </button>
          )}
          {canVerCompras && <ReintegrosProveedor verImpuestos={canManageProcurement || can('compras', 'lectura')} canWrite={canManageProcurement} ocultarBoton abrirTrigger={abrirReintegrosKey} onCount={setReintegrosCount} />}
          {canVerCompras && <ExcedentesRecepcion ocultarBoton abrirTrigger={abrirExcedentesKey} onCount={setExcedentesCount} />}
          {canVerCompras && <PendientesCotizar ocultarBoton abrirTrigger={abrirCotizarPendKey} onCount={setCotizarPendCount} />}
          {(canVerCompras || canManageProcurement) && (
            <MenuAcciones
              label="Reportes"
              icon="📊"
              alinear={esMovil ? 'left' : 'right'}
              variant="outline"
              items={[
                ...(canManageProcurement || can('compras', 'lectura') ? [{ id: 'reintegros', label: 'Reintegros por proveedores', icon: '↩', onClick: () => setReporteReintegrosOpen(true) }] : []),
                ...(canManageProcurement || can('compras', 'lectura') ? [{ id: 'reintegros-fiscales', label: 'Reintegros de retenciones', icon: '📄', onClick: () => setReporteReintegrosFiscalesOpen(true) }] : []),
                ...(canVerCompras ? [{ id: 'hist', label: 'Histórico', icon: '⌕', onClick: () => navigate('/app/pedidos/historico') }] : []),
                ...(canManageProcurement ? [
                  { id: 'estado', label: 'Compras por estado', icon: '📋', onClick: () => setReporteComprasOpen(true) },
                  { id: 'moldeable', label: 'Reporte dinámico', icon: '📄', onClick: () => setReporteMoldeableOpen(true) },
                ] : []),
              ]}
            />
          )}
          {(canVerCompras || canManageProcurement || puedeCrearSolicitud) && (
            <MenuAcciones
              label="Gestión"
              icon="⚙️"
              badge={reintegrosCount + excedentesCount + cotizarPendCount + fijasQueTocan.length}
              alinear={esMovil ? 'left' : 'right'}
              variant="outline"
              items={[
                ...(canVerCompras ? [
                  { id: 'rein', label: 'Reintegros proveedores', icon: '↩', badge: reintegrosCount || null, onClick: () => setAbrirReintegrosKey((k) => k + 1) },
                  { id: 'pend', label: 'Pendientes de cotizar', icon: '⏳', badge: cotizarPendCount || null, onClick: () => setAbrirCotizarPendKey((k) => k + 1) },
                  { id: 'exc', label: 'Excedentes', icon: '📦', badge: excedentesCount || null, onClick: () => setAbrirExcedentesKey((k) => k + 1) },
                ] : []),
                ...(canManageProcurement && scope !== 'oc_lote' && scope !== 'almacen' ? [
                  { id: 'fijas', label: 'Compras fijas', icon: '🔁', badge: fijasQueTocan.length || null, onClick: () => setComprasFijasOpen(true) },
                ] : []),
                ...(canManageProcurement && scope === 'pedidos' ? [
                  { id: 'cat', label: 'Categorías', icon: '🗂', onClick: () => setCategoriasOpen(true) },
                ] : []),
                ...(puedeCrearSolicitud && scope === 'pedidos' ? [
                  { id: 'new-serv', label: 'Nuevo servicio', icon: '🔧', onClick: () => setModal({ kind: 'create_servicio' }) },
                ] : []),
              ]}
            />
          )}
          {puedeCrearSolicitud && scope === 'servicios' && (
            <button
              className={`btn btn-primary${esMovil ? ' btn-sm' : ''}`}
              style={esMovil ? { marginLeft: 'auto' } : undefined}
              onClick={() => setModal({ kind: 'create_servicio' })}
            >
              + Nuevo servicio
            </button>
          )}
          {puedeCrearSolicitud && scope === 'pedidos' && (
            <button
              className={`btn btn-primary${esMovil ? ' btn-sm' : ''}`}
              style={esMovil ? { marginLeft: 'auto' } : undefined}
              onClick={() => setModal({ kind: 'create' })}
              title="Iniciar una Solicitud de Pedido (flujo SP → aprobación → cotización → OC)"
            >
              + Nueva SP
            </button>
          )}
        </div>
      </div>

      {/* Compras fijas que tocan hoy o están vencidas (12/11/2026). */}
      {canManageProcurement && (fijasQueTocan.length > 0 || fijasSugeridas.length > 0) && (
        esMovil ? (
          <div className="card" style={{ padding: '.5rem .75rem', marginBottom: '.65rem', borderLeft: `4px solid var(--${fijasQueTocan.length ? 'warning' : 'border'})`, display: 'flex', gap: '.5rem', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '.78rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              🔁 <strong>Compras fijas:</strong> {fijasQueTocan.length ? `${fijasQueTocan.length} pendiente(s)` : `${fijasSugeridas.length} sugerida(s)`}
            </span>
            <button className={`btn btn-sm ${fijasQueTocan.length ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setComprasFijasOpen(true)}>
              {fijasQueTocan.length ? 'Ver' : '⚙'}
            </button>
          </div>
        ) : (
        <div className="card" style={{ padding: '.8rem 1rem', marginBottom: '1rem', borderLeft: `4px solid var(--${fijasQueTocan.length ? 'warning' : 'border'})`, display: 'flex', gap: '.8rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            {fijasQueTocan.length > 0 && <>
              <div style={{ fontWeight: 800 }}>🔁 Compras fijas que tocan</div>
              <div className="muted" style={{ fontSize: '.84rem' }}>
                {fijasQueTocan.map((c) => `${c.icono} ${c.nombre} (${textoEstadoFija(c, hoyVenezuelaFijas()).toLowerCase()})`).join(' · ')}
              </div>
            </>}
            {fijasSugeridas.length > 0 && (
              <div className="muted" style={{ fontSize: '.8rem', marginTop: fijasQueTocan.length ? '.25rem' : 0 }}>
                💡 Sugerencia: {fijasSugeridas.map((c) => `${c.icono} ${c.nombre}`).join(' · ')}
                {' '}<em>(por configurar: Compras debe revisarlas y activarlas)</em>
              </div>
            )}
          </div>
          <button className={`btn ${fijasQueTocan.length ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setComprasFijasOpen(true)}>
            {fijasQueTocan.length ? 'Ver y generar' : '⚙ Configurar'}
          </button>
        </div>
        )
      )}

      {/* Alertas de vencimiento de créditos de Compras (19-11-2026). */}
      {scope === 'oc' && (
        <BannerAlertasCredito
          alertas={alertasCredito}
          contexto="compras"
          onAccion={(item) => openDetail(item.orden.id)}
        />
      )}

      {/* Alerta de Cocina: hay que montar el mercado. Tarjeta para el analista. */}
      {canManageProcurement && alertasMercado.length > 0 && (
        <div style={{ display: 'grid', gap: '.5rem', marginBottom: '1rem' }}>
          {alertasMercado.map((a) => (
            <div key={a.id} className="card" style={{
              padding: '.8rem 1rem', borderLeft: '4px solid var(--brand, #ff8a00)',
              background: 'rgba(255,138,0,.08)', display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap',
            }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ fontWeight: 800 }}>🛒 Cocina solicita restablecer el mercado</div>
                <div className="muted" style={{ fontSize: '.82rem' }}>
                  {dateTime(a.creada_en)} · por {a.creada_por_nombre || a.creada_por || '—'}
                  {a.nota ? <> · <em>{a.nota}</em></> : null}
                </div>
              </div>
              <button
                className="btn btn-primary"
                onClick={() => {
                  if (plantillaMercado) {
                    setModal({ kind: 'create', mercado: plantillaMercado.productos.length === 0, compraFija: plantillaMercado });
                  } else {
                    setComprasFijasOpen(true);
                    toast('Selecciona o activa la plantilla de Mercado en Compras Fijas.', 'info');
                  }
                }}
                title="Crear la Solicitud de Pedido desde la Compra Fija de Mercado"
              >
                🛒 Montar mercado
              </button>
              <button className="btn btn-ghost" onClick={() => void atenderAlerta(a.id)} title="Marcar como atendida (quitar la alerta)">
                ✓ Marcar atendida
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Solo quien ve Compras (o aprueba OC) ve las pestañas de OC / lote / compra directa.
          31/10/2026: Almacén sin Compras ve una barra reducida (Solicitud de Pedido +
          Revisión de Almacén); antes la barra se ocultaba y no llegaba a su pestaña. */}
      {(canVerCompras || puedeVerAlmacen) && (
        <div
          className="view-toggle"
          role="tablist"
          aria-label="Tipo de vista"
          style={{ marginBottom: '1rem', marginLeft: 0 }}
        >
          <button
            className={scope === 'pedidos' ? 'active' : ''}
            onClick={() => switchScope('pedidos')}
            title="Ver solicitudes de pedido"
          >
            ✉ Solicitud de Pedido
          </button>
          {puedeVerAlmacen && (
            <button
              className={scope === 'almacen' ? 'active' : ''}
              onClick={() => switchScope('almacen')}
              title="Almacén valida si tiene lo solicitado; lo que falta pasa a Compras"
            >
              🏬 Revisión de Almacén
            </button>
          )}
          {canVerCompras && (
            <button
              className={scope === 'oc' ? 'active' : ''}
              onClick={() => switchScope('oc')}
              title="Ver órdenes de compra"
            >
              🧾 Órdenes de Compra
            </button>
          )}
          {canVerCompras && (
            <button
              className={scope === 'oc_lote' ? 'active' : ''}
              onClick={() => switchScope('oc_lote')}
              title="Checklist de compras pendientes por pagar"
            >
              📋 OC por lote
            </button>
          )}
          {canManageProcurement && (
            <button
              className={scope === 'compra_directa' ? 'active' : ''}
              onClick={() => switchScope('compra_directa')}
              title="Compras sin proveedor"
            >
              🛒 Compra Directa
            </button>
          )}
          {canVerCompras && (
            <button
              className={scope === 'servicios' ? 'active' : ''}
              onClick={() => switchScope('servicios')}
              title="Solicitudes de servicio (recargas, mantenimientos…) · mismo flujo que una OC"
            >
              🔧 Servicios
            </button>
          )}
          {canManageProcurement && (
            <button
              className={scope === 'servicio_directo' ? 'active' : ''}
              onClick={() => switchScope('servicio_directo')}
              title="Servicios sin trámite · igual que Compra Directa pero como servicio"
            >
              🔧 Servicio Directo
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '1rem' }}>
          <strong>Error:</strong> {error}
        </div>
      )}

      {scope === 'almacen' ? (
        <SolicitudesAlmacenPage />
      ) : scope === 'oc_lote' ? (
        <OcPorLoteView />
      ) : scope === 'compra_directa' ? (
        <CompraDirectaView
          actor={usuario?.email ?? user?.email ?? 'sistema'}
          actorName={usuario?.nombre ?? null}
        />
      ) : scope === 'servicio_directo' ? (
        <ServicioDirectoView
          actor={usuario?.email ?? user?.email ?? 'sistema'}
          actorName={usuario?.nombre ?? null}
        />
      ) : (
      <>
      {esMovil ? (
        <div style={{ display: 'grid', gap: '.4rem', marginBottom: '.65rem' }}>
          <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center' }}>
            <input
              className="input"
              style={{ flex: 1, height: 34, fontSize: '.8rem', borderRadius: 8 }}
              placeholder="🔍 Buscar código, proveedor, producto…"
              title="Busca por cualquier característica de la orden"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-sm btn-outline"
              style={{ height: 34, borderRadius: 8, whiteSpace: 'nowrap' }}
              onClick={() => switchView(viewMode === 'kanban' ? 'lista' : 'kanban')}
              title={viewMode === 'kanban' ? 'Cambiar a vista Lista' : 'Cambiar a vista Kanban'}
            >
              {viewMode === 'kanban' ? '☰ Lista' : '▦ Kanban'}
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: canVerCompras ? '1fr 1fr' : '1fr', gap: '.4rem' }}>
            {canVerCompras && (
              <select
                className="input"
                style={{ width: '100%', height: 34, fontSize: '.78rem', borderRadius: 8, padding: '0 .5rem' }}
                value={filterPersona}
                onChange={(e) => setFilterPersona(e.target.value)}
                aria-label="Realizadas por"
              >
                <option value="">Analista: todos</option>
                {personasRealizaron.map((p) => <option key={p.email} value={p.email}>{p.nombre}</option>)}
              </select>
            )}
            <select
              className="input"
              style={{ width: '100%', height: 34, fontSize: '.78rem', borderRadius: 8, padding: '0 .5rem' }}
              value={filterEstado}
              onChange={(e) => setFilterEstado(e.target.value as ColKey | '')}
              aria-label="Estado"
            >
              <option value="">Estado: todos</option>
              {estadoOpciones.map((e) => <option key={e.key} value={e.key}>{e.label}</option>)}
            </select>
          </div>
        </div>
      ) : (
      <div className="filterbar">
        <input
          className="search"
          placeholder="Buscar por código, proveedor, producto, monto, fecha, estado, quién la hizo…"
          title="Busca por cualquier característica de la orden: código, proveedor, RIF, solicitante, quién la hizo, productos, marca, equipo, categoría, montos, fechas, estado, método y condiciones de pago, notas…"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
        />
        {/* «Realizadas por» es de Compras: quien solo tiene Solicitud de Pedido ve solo lo suyo. */}
        {canVerCompras && (
          <select
            className="select"
            style={{ maxWidth: 240 }}
            value={filterPersona}
            onChange={(e) => setFilterPersona(e.target.value)}
            title="Ver solo las órdenes que hizo un analista de Compras"
            aria-label="Realizadas por"
          >
            <option value="">Realizadas por: todos</option>
            {personasRealizaron.map((p) => <option key={p.email} value={p.email}>{p.nombre}</option>)}
          </select>
        )}
        <select
          className="select"
          style={{ maxWidth: 220 }}
          value={filterEstado}
          onChange={(e) => setFilterEstado(e.target.value as ColKey | '')}
          title={viewMode === 'kanban' ? 'En Kanban deja solo la columna de ese estado' : 'Filtra la lista por estado'}
        >
          <option value="">Todos los estados</option>
          {estadoOpciones.map((e) => <option key={e.key} value={e.key}>{e.label}</option>)}
        </select>
        <div className="view-toggle" role="tablist" aria-label="Modo de vista">
          <button
            className={viewMode === 'kanban' ? 'active' : ''}
            onClick={() => switchView('kanban')}
            title="Vista Kanban"
          >
            ▦ Kanban
          </button>
          <button
            className={viewMode === 'lista' ? 'active' : ''}
            onClick={() => switchView('lista')}
            title="Vista Lista"
          >
            ☰ Lista
          </button>
        </div>
      </div>
      )}

      {loading ? (
        viewMode === 'kanban' ? (
          <div className="compras-skel-board" aria-label="Cargando órdenes">
            {[0, 1, 2, 3].map((col) => (
              <div key={col} className="compras-skel-col">
                <div className="compras-skel" style={{ height: 18, width: '58%' }} />
                {[0, 1, 2].slice(0, col % 2 === 0 ? 3 : 2).map((card) => (
                  <div key={card} className="compras-skel-card">
                    <div className="compras-skel" style={{ height: 13, width: '44%' }} />
                    <div className="compras-skel" style={{ height: 16, width: '86%' }} />
                    <div className="compras-skel" style={{ height: 11, width: '62%' }} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <div className="compras-skel-table" aria-label="Cargando lista de órdenes">
            {[0, 1, 2, 3, 4, 5].map((r) => (
              <div key={r} className="compras-skel-row">
                <div className="compras-skel" style={{ height: 14, width: '82%' }} />
                <div className="compras-skel" style={{ height: 14, width: '74%' }} />
                <div className="compras-skel" style={{ height: 14, width: '64%' }} />
                <div className="compras-skel" style={{ height: 14, width: '70%' }} />
                <div className="compras-skel" style={{ height: 22, width: '88%', borderRadius: 99 }} />
              </div>
            ))}
          </div>
        )
      ) : (
        <div key={`${scope}-${viewMode}`} className="compras-view-enter">
          {viewMode === 'kanban' ? (
            <KanbanBoard
              ordenes={filteredOrdenes}
              proveedorMap={proveedorMap}
              cols={kanbanColsVisibles}
              onOpen={openDetail}
              noLeidos={noLeidos}
              analistaOferta={analistaOferta}
              onConfirmarRetiro={canManageProcurement ? confirmarRetiroRapido : undefined}
              onVerWhatsappRetiro={canManageProcurement ? verWhatsappRetiro : undefined}
              confirmandoRetiro={confirmandoRetiro}
            />
          ) : (
            <OrdenesTable
              ordenes={filteredOrdenes}
              proveedorMap={proveedorMap}
              canApproveSolicitud={puedeAprobarSolicitud}
              onView={(id) => setModal({ kind: 'detail', ordenId: id })}
              onApprove={(o) => setModal({ kind: 'approve', orden: o })}
              noLeidos={noLeidos}
            />
          )}
        </div>
      )}
      </>
      )}

      {/* Modal: reporte «Compras por estado» (PDF/Imprimir · Excel · WhatsApp) */}
      {reporteComprasOpen && <ReporteComprasModal onClose={() => setReporteComprasOpen(false)} />}
      {tablaIslrServiciosOpen && <TablaIslrModal onClose={() => setTablaIslrServiciosOpen(false)} />}
      {reporteReintegrosOpen && (canManageProcurement || can('compras', 'lectura')) && <ReporteReintegrosCompras puedeRegistrar={canManageProcurement} onClose={() => setReporteReintegrosOpen(false)} />}
      {reporteReintegrosFiscalesOpen && (canManageProcurement || can('compras', 'lectura')) && <ReporteReintegrosDesdeCompras onClose={() => setReporteReintegrosFiscalesOpen(false)} />}
      {reporteMoldeableOpen && <ExportarComprasModal onClose={() => setReporteMoldeableOpen(false)} onCierreDiario={() => { setReporteMoldeableOpen(false); setCierreDiarioOpen(true); }} />}
      {/* Modal: «Cierre diario» (resumen por período · PDF/Imprimir · Excel · WhatsApp) */}
      {cierreDiarioOpen && <CierreDiarioModal onClose={() => setCierreDiarioOpen(false)} />}

      {/* Modal: reporte «Pendientes por pagar» (PDF/Imprimir · Excel · WhatsApp) */}
      {pendientesPagarOpen && <ReportePendientesPagarModal onClose={() => setPendientesPagarOpen(false)} />}

      {/* 27/11/2026: WhatsApp del retiro confirmado (viene del kanban o del detalle). */}
      {retiroWhatsappTexto && (
        <Modal title="💬 Confirmar retiro · WhatsApp" onClose={() => setRetiroWhatsappTexto(null)} minimizable={false}
          footer={<button type="button" className="btn btn-primary" onClick={() => setRetiroWhatsappTexto(null)}>Cerrar</button>}>
          <CompartirWhatsapp texto={retiroWhatsappTexto} />
        </Modal>
      )}

      {/* Modal: detalle */}
      {modal.kind === 'detail' && currentDetail && (
        <OrdenDetailModal
          onMinimizar={minimizarDetalle}
          orden={currentDetail}
          proveedor={currentDetail.proveedor_id ? proveedorMap.get(currentDetail.proveedor_id) ?? null : null}
          proveedorMap={proveedorMap}
          personaMap={personaMap}
          onRetiroWhatsapp={setRetiroWhatsappTexto}
          isAdmin={puedeAprobarPedidos}
          canManageProcurement={canManageProcurement}
          enOc={scope === 'oc' || scope === 'servicios'}
          actorEmail={user?.email ?? ''}
          offersReloadKey={offersReloadKey}
          onAddOffer={() => setModal({ kind: 'add-offer', orden: currentDetail })}
          onEditarOferta={(of) => setModal({ kind: 'edit-offer', orden: currentDetail, oferta: of })}
          onEditarOrden={() => setModal({ kind: 'edit-orden', orden: currentDetail })}
          onEditarCredito={() => setModal({ kind: 'editar-credito', orden: currentDetail })}
          onAcceptedOffer={async () => {
            await refresh();
            setOffersReloadKey((k) => k + 1);
          }}
          onClose={() => setModal({ kind: 'none' })}
          onApprove={() => setModal({ kind: 'approve', orden: currentDetail })}
          onConfirmOc={() => setModal({ kind: 'confirm-oc', orden: currentDetail })}
          onEnviarPagar={() => setModal(currentDetail.estado === 'cuenta_abierta'
            ? { kind: 'metodo-credito', orden: currentDetail }
            : { kind: 'metodo-pago', orden: currentDetail })}
          onReabrirCancelada={() => setModal({ kind: 'reabrir-cancelada', orden: currentDetail })}
          onCancel={() => setModal({ kind: 'cancel', orden: currentDetail })}
          onDesistir={() => setModal({ kind: 'desistir', orden: currentDetail })}
          onReceive={() => setModal({ kind: 'receive', orden: currentDetail })}
          onAbono={() => setModal({ kind: 'abono', orden: currentDetail })}
          onEnviarRecepcion={async () => {
            try {
              await enviarCreditoARecepcion(currentDetail, usuario?.email ?? user?.email ?? 'sistema');
              notify(`Crédito pagado · ${currentDetail.oc_codigo ?? currentDetail.codigo} → Pendiente por recepción`, 'success', { link: '#/app/pedidos' });
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo enviar a recepción', 'error'); }
          }}
          onFinalizar={() => setModal({ kind: 'finalizar', orden: currentDetail })}
          usuarioRole={usuario?.role ?? null}
          onSeePriceHistory={(sku, nombre) =>
            setModal({ kind: 'price-history', sku, nombre })
          }
        />
      )}

      {/* Modal: crear */}
      {modal.kind === 'create' && (
        <CrearOrdenModal
          productos={productos}
          usuario={usuario}
          authEmail={user?.email ?? ''}
          mercadoInicial={modal.mercado}
          compraFija={modal.compraFija ?? null}
          rol={userRole}
          onClose={() => setModal({ kind: 'none' })}
          onCreated={async () => {
            setModal({ kind: 'none' });
            await refresh();
            if (modal.compraFija) void refreshComprasFijas();
          }}
        />
      )}

      {comprasFijasOpen && (
        <ComprasFijasModal productos={productos} proveedores={proveedores} puedeEditar={canManageProcurement}
          onGenerarSolicitud={generarSolicitudFija} onGenerarDirecta={generarCompraDirectaFija}
          onProductoCreado={() => void refresh()}
          onClose={() => setComprasFijasOpen(false)} />
      )}

      {/* Modal: crear Solicitud de Servicio (SS → CS) */}
      {modal.kind === 'create_servicio' && (
        <CrearServicioModal
          usuario={usuario}
          authEmail={user?.email ?? ''}
          onClose={() => setModal({ kind: 'none' })}
          onCreated={async () => {
            setModal({ kind: 'none' });
            await refresh();
          }}
        />
      )}

      {categoriasOpen && (
        <CategoriasModal canWrite={canManageProcurement} onClose={() => setCategoriasOpen(false)} />
      )}

      {/* Modal: editar OC (etapa cargar ofertas) */}
      {modal.kind === 'edit-orden' && (
        <EditarOrdenModal
          orden={modal.orden}
          productos={productos}
          actorEmail={user?.email ?? ''}
          onClose={() => setModal({ kind: 'detail', ordenId: modal.orden.id })}
          onSaved={async () => { await refresh(); setModal({ kind: 'detail', ordenId: modal.orden.id }); }}
        />
      )}

      {/* Modal: agregar oferta */}
      {modal.kind === 'add-offer' && (
        <AddOfferGate
          orden={modal.orden}
          proveedores={proveedores}
          registradoPorEmail={user?.email ?? ''}
          onClose={() => setModal({ kind: 'detail', ordenId: modal.orden.id })}
          onCreated={() => {
            setOffersReloadKey((k) => k + 1);
            setModal({ kind: 'detail', ordenId: modal.orden.id });
          }}
        />
      )}

      {/* Modal: editar oferta (mismos campos que agregar, prellenados) */}
      {modal.kind === 'edit-offer' && (
        <AddOfferGate
          orden={modal.orden}
          proveedores={proveedores}
          registradoPorEmail={user?.email ?? ''}
          ofertaEditar={modal.oferta}
          onClose={() => setModal({ kind: 'detail', ordenId: modal.orden.id })}
          onCreated={() => {
            setOffersReloadKey((k) => k + 1);
            setModal({ kind: 'detail', ordenId: modal.orden.id });
          }}
        />
      )}

      {/* Modal: aprobar */}
      {modal.kind === 'approve' && (
        <ConfirmDialog
          title="Aprobar orden"
          message={`Aprobar ${modal.orden.codigo} por ${montoMoneda(modal.orden.total, modal.orden.total_moneda)}.`}
          confirmText="Aprobar"
          onCancel={() => setModal({ kind: 'none' })}
          onConfirm={async () => {
            try {
              await aprobarOrden(modal.orden, usuario?.email ?? user?.email ?? 'sistema');
              notify(`Orden aprobada: ${modal.orden.codigo}`, 'success', { link: '#/app/pedidos' });
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(e instanceof Error ? e.message : 'Error al aprobar', 'error');
            }
          }}
        />
      )}

      {modal.kind === 'reabrir-cancelada' && (
        <MotivoModal
          title={`Reabrir ${modal.orden.oc_codigo ?? modal.orden.codigo}`}
          confirmText="Reabrir orden"
          intro="La orden volverá a «Pendiente por cargar ofertas» con las cotizaciones que ya tiene."
          label="Motivo de reapertura"
          onClose={() => setModal({ kind: 'detail', ordenId: modal.orden.id })}
          onConfirm={async (motivo) => {
            try {
              await reabrirOrdenCancelada(modal.orden.id, motivo);
              await refresh();
              setFilterEstado('');
              setModal({ kind: 'detail', ordenId: modal.orden.id });
              toast('Orden reabierta · Pendiente por cargar ofertas', 'success');
            } catch (e) {
              toast(e instanceof Error ? e.message : 'No se pudo reabrir la orden', 'error');
            }
          }}
        />
      )}

      {/* Modal: cancelar */}
      {modal.kind === 'cancel' && (
        <MotivoModal
          title={`Cancelar ${modal.orden.codigo}`}
          confirmText="Sí, cancelar"
          danger
          intro="Cancelar la orden. Útil cuando el cliente solicita cancelar o la empresa desiste del proyecto."
          label="Motivo"
          confirmacion={`¿Seguro que quieres cancelar ${modal.orden.oc_codigo ?? modal.orden.codigo}?`}
          onClose={() => setModal({ kind: 'none' })}
          onConfirm={async (motivo) => {
            try {
              await cancelarOrden(modal.orden, usuario?.email ?? user?.email ?? 'sistema', motivo);
              notify(`Orden cancelada: ${modal.orden.codigo}`, 'warning', { link: '#/app/pedidos' });
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(e instanceof Error ? e.message : 'Error al cancelar', 'error');
            }
          }}
        />
      )}

      {/* Modal: desistir proveedor */}
      {modal.kind === 'desistir' && (
        <MotivoModal
          title={`Desistimiento · ${modal.orden.codigo}`}
          confirmText="Registrar desistimiento"
          danger
          intro="Registra que el proveedor no cumplió. La orden quedará abierta para reasignar a otro proveedor."
          label="¿Por qué no cumplió?"
          placeholder="No respondió, no entregó a tiempo, retiró la propuesta…"
          onClose={() => setModal({ kind: 'none' })}
          onConfirm={async (motivo) => {
            try {
              await desistirProveedor(
                modal.orden,
                usuario?.email ?? user?.email ?? 'sistema',
                motivo
              );
              notify(`Proveedor desistió en ${modal.orden.codigo} · abierta para reasignar`, 'warning', { link: '#/app/pedidos' });
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(e instanceof Error ? e.message : 'Error', 'error');
            }
          }}
        />
      )}

      {/* Modal: confirmar OC individual (Gerente General) · elige almacén destino */}
      {modal.kind === 'confirm-oc' && (
        <ConfirmarOcModal
          orden={modal.orden}
          onClose={() => setModal({ kind: 'none' })}
          onConfirm={async (almacenDestino) => {
            try {
              await aprobarOcsEnLote([modal.orden], usuario?.email ?? user?.email ?? 'sistema', almacenDestino);
              notify(`OC confirmada: ${modal.orden.oc_codigo ?? modal.orden.codigo} · destino ${almacenDestino} · falta indicar el método de pago`, 'success', { link: '#/app/pedidos' });
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(e instanceof Error ? e.message : 'Error al confirmar', 'error');
            }
          }}
        />
      )}

      {/* Modal: indicar método de pago (multipago) → Enviar para Pagar */}
      {modal.kind === 'metodo-credito' && (
        <MetodoPagoCreditoModal
          orden={modal.orden}
          proveedores={proveedores}
          actorEmail={usuario?.email ?? user?.email ?? 'sistema'}
          onClose={() => setModal({ kind: 'none' })}
          onSaved={async () => {
            notify(`${modal.orden.oc_codigo ?? modal.orden.codigo} · método de pago del crédito guardado (sale en el WhatsApp)`, 'success', { link: '#/app/pedidos' });
            setModal({ kind: 'none' });
            await refresh();
          }}
        />
      )}
      {modal.kind === 'metodo-pago' && (
        <MetodoPagoModal
          key={modal.orden.id}
          orden={modal.orden}
          proveedores={proveedores}
          onClose={() => setModal({ kind: 'none' })}
          // Cambiar de proveedor = volver a cotizar: la OC regresa a la etapa de elección con
          // TODAS las ofertas; al escoger una nueva, el Gerente General la aprueba de nuevo.
          onCambiarProveedor={async (motivo) => {
            const orden = modal.orden;
            const destino = await reabrirEleccionOferta(orden, usuario?.email ?? user?.email ?? 'sistema', { motivo });
            notify(
              orden.op_padre_id
                ? `OC ${orden.oc_codigo ?? orden.codigo} volvió a la orden ${destino.codigo} · cambio de proveedor: escoge una nueva cotización`
                : `OC ${orden.oc_codigo ?? orden.codigo} · cambio de proveedor: vuelve a cotizar y escoge una nueva cotización`,
              'success', { link: '#/app/pedidos' });
            setModal({ kind: 'none' });
            await refresh();
            setOffersReloadKey((k) => k + 1);
          }}
          onSent={async (metodos, soporte, imagenPath) => {
            try {
              const actorMp = usuario?.email ?? user?.email ?? 'sistema';
              await indicarMetodoPago(modal.orden, metodos, actorMp, soporte, imagenPath);
              const cod = modal.orden.oc_codigo ?? modal.orden.codigo;
              if (soporte.retencionMomento === 'antes_de_pagar') {
                // 01/11/2026: la retención es opcional; Tesorería la ve y la puede pagar igual.
                notify(`OC ${cod} enviada a Retenciones (se retiene ANTES de pagar)`, 'success', { link: '#/app/retenciones' });
              } else if (soporte.retencionMomento === 'despues_de_pagar') {
                notify(`OC ${cod} enviada a Tesorería para pagar completa · pasa a Retenciones después del pago`, 'success', { link: '#/app/tesoreria' });
              } else {
                const extra = soporte.comprobanteTipo === 'factura' ? ' · enviada también a Retenciones' : '';
                notify(`OC ${cod} enviada para pagar · disponible en Tesorería${extra}`, 'success', { link: '#/app/tesoreria' });
              }
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(e instanceof Error ? e.message : 'Error al enviar para pagar', 'error');
            }
          }}
        />
      )}

      {/* Modal: recepción (parcial) — confirma cuánto entró por ítem */}
      {modal.kind === 'receive' && (
        <RecepcionParcialModal
          orden={modal.orden}
          productos={productos}
          onClose={() => setModal({ kind: 'none' })}
          onConfirm={async (recepciones, nota, almacenDestino, despieces) => {
            try {
              await recibirOrdenParcial(
                modal.orden,
                recepciones,
                nota,
                usuario?.email ?? user?.email ?? 'sistema',
                usuario?.nombre ?? null,
                almacenDestino,
                despieces,
              );
              avisarCambiosDeMarca(modal.orden, recepciones);
              const esContra = modal.orden.condiciones_pago === 'contra_entrega';
              notify(
                esContra
                  ? `Recepción confirmada · ${modal.orden.codigo} · indica el método para pagar lo recibido`
                  : `Mercancía recibida · ${modal.orden.codigo} · stock actualizado`,
                'success', { link: esContra ? '#/app/pedidos' : '#/app/inventario' },
              );
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(e instanceof Error ? e.message : 'Error al recibir', 'error');
            }
          }}
        />
      )}

      {/* Modal: registrar abono / ver crédito (cuenta abierta) */}
      {modal.kind === 'abono' && (
        <AbonosModal
          orden={modal.orden}
          onEditarCredito={() => setModal({ kind: 'editar-credito', orden: modal.orden })}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}

      {/* Modal: editar crédito y fecha vigente */}
      {modal.kind === 'editar-credito' && (
        <ModalEditarCredito
          orden={modal.orden}
          actorEmail={user?.email ?? ''}
          onClose={() => setModal({ kind: 'detail', ordenId: modal.orden.id })}
          onSaved={async () => {
            await refresh();
            setModal({ kind: 'detail', ordenId: modal.orden.id });
          }}
        />
      )}

      {/* Modal: finalizar pedido + evaluación de recepción (calidad/puntualidad/comentario) */}
      {modal.kind === 'finalizar' && (
        <FinalizarPedidoModal
          orden={modal.orden}
          rolEvaluador={usuario?.role === 'obrero' ? 'almacenista' : 'jefe'}
          onClose={() => setModal({ kind: 'none' })}
          onConfirm={async ({ calidad, puntualidadDias, comentario, factura, facturas }) => {
            const actor = usuario?.email ?? user?.email ?? 'sistema';
            // Registrar la evaluación (queda en la trazabilidad PDF y en el correo).
            if (modal.orden.proveedor_id) {
              await crearEvaluacion({
                orden_id: modal.orden.id,
                proveedor_id: modal.orden.proveedor_id,
                calidad,
                puntualidad_dias: puntualidadDias,
                comentario: comentario || null,
                evaluado_por_email: actor,
                evaluado_por_rol: usuario?.role === 'obrero' ? 'almacenista' : 'jefe',
              });
            }
            // Factura del proveedor (si se cargó al finalizar). Con P03, las facturas van a «Facturas del proveedor» de la OC.
            for (const f of facturas) await agregarAdjuntoDirecto('orden_factura', modal.orden.id, f, actor, true);
            if (factura) await adjuntarFacturaRecepcion(modal.orden.id, factura);
            await finalizarPedido(modal.orden, actor);
            notify(`Pedido finalizado · ${modal.orden.codigo}`, 'success', { link: '#/app/pedidos' });
            setModal({ kind: 'none' });
            await refresh();
          }}
        />
      )}

      {/* Modal: histórico de precios (FASE 1) */}
      {modal.kind === 'price-history' && (
        <HistoricoPreciosModal
          sku={modal.sku}
          nombre={modal.nombre}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   Gate: carga ofertas existentes y abre AgregarOfertaModal
   ───────────────────────────────────────────── */
function AddOfferGate({
  orden,
  proveedores,
  registradoPorEmail,
  ofertaEditar,
  onClose,
  onCreated,
}: {
  orden: Orden;
  proveedores: Proveedor[];
  registradoPorEmail: string;
  ofertaEditar?: OfertaProveedor | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [ya, setYa] = useState<Set<string> | null>(null);

  useEffect(() => {
    let cancelled = false;
    listOfertasByOrden(orden.id)
      .then((rows) => {
        if (cancelled) return;
        // Al editar, el proveedor de la propia oferta no cuenta como "ya ofertado".
        const ids = rows.map((r) => r.proveedor_id).filter((id) => id !== ofertaEditar?.proveedor_id);
        setYa(new Set(ids));
      })
      .catch(() => { if (!cancelled) setYa(new Set()); });
    return () => { cancelled = true; };
  }, [orden.id, ofertaEditar]);

  if (!ya) return null;
  return (
    <AgregarOfertaModal
      orden={orden}
      proveedores={proveedores}
      proveedoresYaOfertados={ya}
      registradoPorEmail={registradoPorEmail}
      ofertaEditar={ofertaEditar}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}

/* ─────────────────────────────────────────────
   Modal: confirmar OC eligiendo el almacén destino de la mercancía
   ───────────────────────────────────────────── */
function ConfirmarOcModal({
  orden,
  onClose,
  onConfirm,
}: {
  orden: Orden;
  onClose: () => void;
  onConfirm: (almacenDestino: string) => Promise<void> | void;
}) {
  const [saving, setSaving] = useState(false);

  // Regla: al aprobar la OC, la mercancía entra SIEMPRE al almacén General. No se
  // elige destino aquí (luego se puede trasladar desde Inventario si hace falta).
  async function handleConfirm() {
    setSaving(true);
    try { await onConfirm('General'); }
    finally { setSaving(false); }
  }

  return (
    <Modal
      title={`Confirmar OC ${orden.oc_codigo ?? orden.codigo}`}
      size="md"
      compact
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="btn btn-success" onClick={handleConfirm} disabled={saving}>
            {saving ? 'Confirmando…' : 'Confirmar OC'}
          </button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0, fontSize: '.88rem' }}>
        Al confirmar, la OC pasa a <strong>"Confirmada (por pagar)"</strong> y queda disponible en Tesorería para el pago.
        La mercancía entrará al <strong>Inventario General</strong> al recibirla.
      </p>
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Modal: finalizar pedido + evaluación de recepción
   ───────────────────────────────────────────── */
function FinalizarPedidoModal({
  orden,
  rolEvaluador,
  onClose,
  onConfirm,
}: {
  orden: Orden;
  rolEvaluador: 'almacenista' | 'jefe';
  onClose: () => void;
  onConfirm: (data: { calidad: number; puntualidadDias: number; comentario: string; factura: File | null; facturas: File[] }) => Promise<void>;
}) {
  const [calidad, setCalidad] = useState(5);
  const [hoverCalidad, setHoverCalidad] = useState<number | null>(null);
  const [factura, setFactura] = useState<File | null>(null);
  // P03: varias facturas del proveedor; al recibir hace falta al menos una (salvo que ya tenga, o venga con nota de entrega).
  const conP03 = useP03();
  const [facturas, setFacturas] = useState<File[]>([]);
  const [facturasPrevias, setFacturasPrevias] = useState(0);
  useEffect(() => {
    if (!conP03) return;
    let vivo = true;
    listAdjuntosDirectos('orden_factura', orden.id)
      .then((l) => { if (vivo) setFacturasPrevias(l.length + (orden.factura_path || orden.factura_recepcion_path ? 1 : 0)); })
      .catch(() => { /* se pide igual */ });
    return () => { vivo = false; };
  }, [conP03, orden.id, orden.factura_path, orden.factura_recepcion_path]);
  const conNotaEntrega = orden.comprobante_tipo === 'nota_entrega';
  // 11/11/2026: cargar la factura es OPCIONAL para finalizar (la carga el almacenista al recepcionar).
  const facturaObligatoria = false;
  void conNotaEntrega;
  const [comentario, setComentario] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fecha prometida (de la oferta elegida) vs fecha de hoy → calcula puntualidad automáticamente si había fecha prometida.
  const hoyISO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
  const [fechaPrometida, setFechaPrometida] = useState('');
  useEffect(() => {
    listOfertasCotizaciones(orden)
      .then((ofs) => {
        // En un reparto multiproveedor las ofertas están en la madre; la de esta
        // hija es la de su proveedor (puede haber varias «aceptada»).
        const elegida = ofs.find((o) => o.estado === 'aceptada' && o.proveedor_id === orden.proveedor_id)
          ?? ofs.find((o) => o.proveedor_id === orden.proveedor_id)
          ?? ofs.find((o) => o.estado === 'aceptada')
          ?? ofs.find((o) => o.fecha_entrega_prometida);
        if (elegida?.fecha_entrega_prometida) setFechaPrometida(elegida.fecha_entrega_prometida.slice(0, 10));
      })
      .catch(() => { /* sin oferta: puntualidad neutra */ });
  }, [orden.id, orden.op_padre_id, orden.proveedor_id]);

  // Días (firmado): + adelantado (recibido antes de lo prometido), − atrasado.
  const diasPorFecha = (() => {
    if (!fechaPrometida) return 0;
    const p = new Date(`${fechaPrometida}T00:00:00`).getTime();
    const r = new Date(`${hoyISO}T00:00:00`).getTime();
    if (isNaN(p) || isNaN(r)) return 0;
    return Math.round((p - r) / 86_400_000);
  })();

  const CALIDAD_LABEL: Record<number, string> = {
    5: '5 estrellas · Excelente',
    4: '4 estrellas · Buena',
    3: '3 estrellas · Aceptable',
    2: '2 estrellas · Regular',
    1: '1 estrella · Deficiente',
  };

  async function handle() {
    setError(null);
    if (factura && factura.type && factura.type !== 'application/pdf' && !factura.type.startsWith('image/')) {
      setError('La factura debe ser un PDF o una imagen.'); return;
    }
    if (factura && factura.size > 10 * 1024 * 1024) {
      setError('La factura no puede superar 10 MB.'); return;
    }
    const noSirve = facturas.find((f) => f.type && f.type !== 'application/pdf' && !f.type.startsWith('image/'));
    if (noSirve) { setError(`«${noSirve.name}» no es PDF ni imagen.`); return; }
    const muyPesada = facturas.find((f) => f.size > 10 * 1024 * 1024);
    if (muyPesada) { setError(`«${muyPesada.name}» supera los 10 MB.`); return; }
    if (facturaObligatoria && !facturas.length) { setError('Carga al menos una factura del proveedor (PDF o imagen).'); return; }
    setSaving(true);
    try {
      await onConfirm({
        calidad,
        puntualidadDias: diasPorFecha,
        comentario: comentario.trim(),
        factura: conP03 ? null : factura,
        facturas: conP03 ? facturas : [],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo finalizar');
      setSaving(false);
    }
  }

  const ratingActivo = hoverCalidad ?? calidad;

  return (
    <Modal
      title={`Finalizar pedido · ${orden.codigo}`}
      size="md"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="btn btn-primary" onClick={handle} disabled={saving}>
            {saving ? 'Finalizando…' : 'Finalizar'}
          </button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0, fontSize: '.88rem' }}>
        Confirma que recibiste todo correctamente y evalúa la recepción
        {orden.proveedor_id ? ' del proveedor' : ''}. Esta evaluación queda en la
        <strong> trazabilidad PDF</strong> y en el correo.
      </p>

      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}><strong>Error:</strong> {error}</div>}

      <div className="form-row">
        <label style={{ display: 'block', marginBottom: '.4rem', fontWeight: 600 }}>Calificación de recepción *</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.85rem', flexWrap: 'wrap' }}>
          <div
            role="radiogroup"
            aria-label="Calificación por estrellas"
            style={{ display: 'inline-flex', gap: '.25rem' }}
            onMouseLeave={() => setHoverCalidad(null)}
          >
            {[1, 2, 3, 4, 5].map((star) => {
              const activa = star <= ratingActivo;
              return (
                <button
                  key={star}
                  type="button"
                  role="radio"
                  aria-checked={calidad === star}
                  aria-label={`${star} estrella${star > 1 ? 's' : ''}`}
                  onClick={() => setCalidad(star)}
                  onMouseEnter={() => setHoverCalidad(star)}
                  onFocus={() => setHoverCalidad(star)}
                  onBlur={() => setHoverCalidad(null)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    padding: '4px',
                    fontSize: '2.2rem',
                    lineHeight: 1,
                    color: activa ? '#f59e0b' : 'var(--muted, #64748b)',
                    transition: 'transform 0.12s ease, color 0.12s ease',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  onMouseDown={(e) => (e.currentTarget.style.transform = 'scale(0.88)')}
                  onMouseUp={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                >
                  ★
                </button>
              );
            })}
          </div>
          <span
            className="badge"
            style={{
              fontSize: '.9rem',
              fontWeight: 600,
              padding: '.35rem .75rem',
              backgroundColor: 'var(--bg-card, #1e293b)',
              border: '1px solid var(--border, #334155)',
              color: 'var(--text, #f8fafc)',
            }}
          >
            {CALIDAD_LABEL[ratingActivo]}
          </span>
        </div>
      </div>

      {conP03 ? (
        <div className="form-row">
          <label>Facturas del proveedor · PDF o imagen{' '}
            {facturaObligatoria
              ? <><span style={{ color: 'var(--danger)' }}>*</span> <span className="muted">(al menos una · puedes elegir varias)</span></>
              : <span className="muted">({facturasPrevias ? `ya tiene ${facturasPrevias} · puedes sumar más` : 'opcional'})</span>}
          </label>
          <input className="input" type="file" accept="application/pdf,image/*" multiple onChange={(e) => setFacturas(Array.from(e.target.files ?? []))} />
          <small className="muted" style={{ display: 'block', marginTop: '.25rem' }}>PDF o imagen · máx. 10 MB c/u.</small>
          {facturas.length > 0 && <small className="muted" style={{ display: 'block', marginTop: '.25rem' }}>📎 {facturas.map((f) => f.name).join(', ')}</small>}
        </div>
      ) : (
        <div className="form-row">
          <label>Cargar factura {orden.factura_recepcion_path || orden.factura_path ? '(reemplaza la actual)' : ''}</label>
          <input className="input" type="file" accept="application/pdf,image/*" onChange={(e) => setFactura(e.target.files?.[0] ?? null)} />
          <small className="muted" style={{ display: 'block', marginTop: '.25rem' }}>PDF o imagen · máx. 10 MB.</small>
          {factura && <small className="muted" style={{ display: 'block', marginTop: '.25rem' }}>📎 {factura.name}</small>}
        </div>
      )}

      <div className="form-row">
        <label>Comentario adicional (opcional)</label>
        <textarea
          className="input"
          rows={3}
          name="fin-comentario"
          value={comentario}
          onChange={(e) => setComentario(e.target.value)}
          placeholder="Observaciones de la recepción…"
        />
      </div>

      <small className="muted">Evaluador: {rolEvaluador === 'jefe' ? 'Jefe / analista' : 'Almacenista'}.</small>
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   09/11/2026 · Modal: método de pago de una orden A CRÉDITO (Compras y Servicios).
   Solo el/los método(s) y los datos del proveedor: no la saca del crédito ni toca el
   total (los abonos van por Tesorería). Lo que se indica sale en el WhatsApp.
   ───────────────────────────────────────────── */
function MetodoPagoCreditoModal({ orden, proveedores, actorEmail, onClose, onSaved }: {
  orden: Orden; proveedores: Proveedor[]; actorEmail: string; onClose: () => void; onSaved: () => void | Promise<void>;
}) {
  const [legs, setLegs] = useState<PagoMetodo[]>(
    orden.metodo_pago && orden.metodo_pago.length
      ? orden.metodo_pago.map((m) => ({ ...m }))
      : [{ metodo: 'transferencia', moneda: monedaPorMetodo('transferencia'), monto: 0 }],
  );
  const [datosGuardados, setDatosGuardados] = useState<Record<string, DatosPago>>({});
  const numeroAdmFicha = (proveedores.find((p) => p.id === orden.proveedor_id)?.numero_administracion ?? '').replace(/\D/g, '');
  const [numeroAdm, setNumeroAdm] = useState<string>(orden.numero_administracion || numeroAdmFicha);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!orden.proveedor_id) return;
    listDatosPago(orden.proveedor_id).then((d) => {
      setDatosGuardados(d);
      // Primera vez: precarga los datos guardados del proveedor para el método inicial.
      setLegs((ls) => ls.map((l) => (requiereDatos(l.metodo) && (!l.datos || !Object.keys(l.datos).length) ? { ...l, datos: d[l.metodo] ?? {} } : l)));
    }).catch(() => { /* sin datos previos */ });
  }, [orden.proveedor_id]);
  const setLeg = (i: number, patch: Partial<PagoMetodo>) => setLegs((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const cambiarMetodo = (i: number, metodo: string) =>
    setLeg(i, { metodo, moneda: monedaPorMetodo(metodo), datos: requiereDatos(metodo) ? (datosGuardados[metodo] ?? {}) : undefined });
  const saldo = Math.max(0, Math.round(((Number(orden.total) || 0) - (Number(orden.abonado_total) || 0)) * 100) / 100);

  async function guardar() {
    setError(null);
    const validos = legs.filter((l) => l.metodo && l.moneda);
    if (!validos.length) { setError('Indica al menos un método de pago.'); return; }
    for (const l of validos) {
      if (requiereDatos(l.metodo)) {
        const err = validarDatosPago(l.metodo, l.datos ?? {});
        if (err) { setError(`${METODOS_PAGO.find((m) => m.value === l.metodo)?.label}: ${err}`); return; }
      }
    }
    const adm = numeroAdm.replace(/\D/g, '');
    if (adm && adm.length < 7) { setError('El número de administración del proveedor (teléfono) debe tener al menos 7 dígitos.'); return; }
    setSaving(true);
    try {
      if (orden.proveedor_id && adm.length >= 7 && adm !== numeroAdmFicha) await fijarNumeroAdministracion(orden.proveedor_id, adm);
      await indicarMetodoPagoCredito(orden, validos, actorEmail, adm || null);
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el método de pago');
      setSaving(false);
    }
  }

  return (
    <Modal title={`💳 Método de pago · crédito ${orden.oc_codigo ?? orden.codigo}`} size="md" onClose={saving ? () => {} : onClose}
      footer={<>
        <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="btn btn-primary" onClick={() => void guardar()} disabled={saving}>{saving ? 'Guardando…' : '💾 Guardar método de pago'}</button>
      </>}>
      <p className="muted" style={{ marginTop: 0, fontSize: '.86rem' }}>
        Orden <strong>a crédito</strong> · saldo pendiente <strong className="mono">{montoMoneda(saldo, orden.total_moneda)}</strong>.
        Indica con qué método se le paga al proveedor y sus datos: la orden <strong>sigue a crédito</strong> (los abonos se registran en Tesorería) y el método sale en el <strong>💬 WhatsApp</strong>.
      </p>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}><strong>Error:</strong> {error}</div>}
      <div style={{ display: 'grid', gap: '.6rem' }}>
        {legs.map((l, i) => (
          <div key={i} className="card" style={{ margin: 0, padding: '.7rem' }}>
            <div style={{ display: 'flex', gap: '.5rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div className="form-row" style={{ margin: 0, flex: '1 1 220px' }}>
                <label>Método</label>
                <select className="select" value={l.metodo} onChange={(e) => cambiarMetodo(i, e.target.value)} disabled={saving}>
                  {METODOS_PAGO.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
              {legs.length > 1 && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setLegs((ls) => ls.filter((_, k) => k !== i))} disabled={saving}>✕ Quitar</button>}
            </div>
            {requiereDatos(l.metodo) && (
              <div style={{ marginTop: '.6rem', borderTop: '1px dashed var(--border)', paddingTop: '.6rem' }}>
                <div className="muted" style={{ fontSize: '.74rem', marginBottom: '.4rem' }}>Datos del proveedor para pagarle (se guardan para próximas compras)</div>
                <DatosPagoFields metodo={l.metodo} value={l.datos ?? {}} onChange={(d) => setLeg(i, { datos: d })} />
              </div>
            )}
          </div>
        ))}
      </div>
      <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: '.5rem' }} disabled={saving}
        onClick={() => setLegs((ls) => [...ls, { metodo: 'pago_movil', moneda: monedaPorMetodo('pago_movil'), monto: 0, datos: datosGuardados['pago_movil'] ?? {} }])}>
        + Agregar método
      </button>
      <div className="form-row" style={{ marginTop: '.75rem' }}>
        <label>Número de administración del proveedor (teléfono)</label>
        <input className="input mono" inputMode="tel" value={numeroAdm} onChange={(e) => setNumeroAdm(e.target.value.replace(/[^\d]/g, ''))} disabled={saving} placeholder="04141234567" />
      </div>
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Modal: indicar método de pago (multipago) y enviar a pagar
   ───────────────────────────────────────────── */
/** Moneda implícita según el método de pago (ya no se elige a mano). */
function monedaPorMetodo(metodo: string): string {
  if (metodo === 'efectivo_bs' || metodo === 'transferencia' || metodo === 'pago_movil') return 'Bs';
  if (metodo === 'binance_usdt') return 'USDT';
  return 'USD'; // divisas_efectivo, zelle, otro
}

function MetodoPagoModal({
  orden,
  proveedores,
  onClose,
  onSent,
  onCambiarProveedor,
}: {
  orden: Orden;
  proveedores: Proveedor[];
  onClose: () => void;
  onSent: (metodos: PagoMetodo[], soporte: { comprobanteTipo: 'nota_entrega' | 'factura'; retencionModo: 'se_paga_despues' | 'completo_reembolso' | null; retencionMomento?: RetencionMomento | null; conIva: boolean; ivaPct?: number; ivaMonto?: number; ivaIncluido?: boolean; conIgtf?: boolean; igtfPct?: number; igtfMonto?: number; conDescuento?: boolean; descuentoMonto?: number; numeroAdministracion?: string | null; retenciones?: RetencionesCompras | null; modalidadEntrega?: ModalidadEntrega | null; impuestosMoneda?: Partial<Record<ImpuestoPago, MonedaImpuesto>> | null }, imagenPath?: string | null) => Promise<void> | void;
  /** Cambiar de proveedor: reabre la elección de oferta (volver a cotizar). Lleva el motivo. */
  onCambiarProveedor: (motivo: string) => Promise<void>;
}) {
  // Al CAMBIAR el método (OC ya "Confirmada pagar") precargamos el/los método(s) ya
  // indicados; si es la primera vez, arranca con un método por defecto.
  const [legs, setLegs] = useState<PagoMetodo[]>(
    orden.metodo_pago && orden.metodo_pago.length
      ? orden.metodo_pago.map((m) => ({ ...m }))
      : [{ metodo: 'divisas_efectivo', moneda: monedaPorMetodo('divisas_efectivo'), monto: 0 }],
  );
  const [saving, setSaving] = useState(false);
  const [tablaIslrPago, setTablaIslrPago] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 04/11/2026 · Segmento DELIVERY: quién entrega la OC una vez pagada (solo productos).
  // Los servicios no se entregan y la contra entrega ya llegó (se recibió antes de pagar).
  const esProducto = (orden.tipo ?? 'producto') !== 'servicio' && orden.condiciones_pago !== 'contra_entrega';
  const [modalidadEntrega, setModalidadEntrega] = useState<ModalidadEntrega | null>(orden.modalidad_entrega ?? null);
  // Cambio de proveedor = volver a cotizar. Solo mientras se indica el método de pago
  // (OC «Confirmada · indicar método de pago»), antes de enviarla a Tesorería.
  const proveedorActual = proveedores.find((p) => p.id === orden.proveedor_id) ?? null;
  const puedeCambiarProveedor = orden.estado === 'confirmada_metodo' || orden.estado === 'oc_aprobada';
  const [motivoCambio, setMotivoCambio] = useState('');
  const [reabriendo, setReabriendo] = useState(false);
  // Número de administración del proveedor (14/10/2026): OBLIGATORIO. Se escribe la
  // primera vez y queda en la ficha del proveedor; las siguientes OC lo traen solo (con
  // «Cambiar» por si hay que corregirlo). Queda también en la OC: lo ven Retenciones y Tesorería.
  // Es un TELÉFONO: solo dígitos (7 a 15).
  const numeroAdmFicha = (proveedores.find((p) => p.id === orden.proveedor_id)?.numero_administracion ?? '').replace(/\D/g, '');
  const [numeroAdm, setNumeroAdm] = useState<string>(orden.numero_administracion || numeroAdmFicha);
  const [cambiarNumeroAdm, setCambiarNumeroAdm] = useState(false);
  // Datos de pago del proveedor ya guardados (para precargar por método).
  const [datosGuardados, setDatosGuardados] = useState<Record<string, DatosPago>>({});
  // Contra entrega: ya se recibió y verificó; se confirma la Nota de entrega antes de pagar.
  const esContraEntrega = orden.condiciones_pago === 'contra_entrega';
  const [notaEntrega, setNotaEntrega] = useState(false);
  // Soporte: Nota de entrega → directo a Tesorería. Factura → además pasa por Retenciones.
  const [comprobanteTipo, setComprobanteTipo] = useState<'nota_entrega' | 'factura'>(orden.comprobante_tipo ?? 'nota_entrega');
  const [retencionModo, setRetencionModo] = useState<'se_paga_despues' | 'completo_reembolso'>(orden.retencion_modo ?? 'se_paga_despues');
  // Nuevo flujo (interruptor compras_retencion_momento): con factura se marca si se retiene
  // ANTES de pagar (va primero a Retenciones; Tesorería paga el neto → el monto BAJA) o
  // DESPUÉS (va a Tesorería y se paga completo → el monto SUBE; luego Retenciones).
  // 02/11/2026: con el interruptor encendido aplica a TODAS las órdenes (también las de
  // antes): la pregunta vieja «Se paga después / completo y se reembolsa» salía como una
  // segunda retención. Como la retención es opcional, no frena a las pendientes.
  const momentoDesde = useInterruptorDesde(INTERRUPTOR_RETENCION_MOMENTO);
  const momentoActivo = !!momentoDesde;
  const [retencionMomento, setRetencionMomento] = useState<RetencionMomento | null>(orden.retencion_momento ?? null);
  // Retenciones por tipo (03/11/2026): IVA, ISLR, ISAE, IGTF con % o monto. No tocan el total
  // de la OC: neto a pagar = total − retenciones (ver retencionesCompras.ts).
  const islrCatalogo = useMemo(() => islrCatalogoParaPago(orden), [orden]);
  const islrSoloLectura = islrCatalogo.estado === 'tasa_plana' || islrCatalogo.estado === 'no_aplica';
  const islrEditado = useRef(false);
  const datosIslrOrden = orden as Orden & CamposRetencionesCompras;
  const [retUi, setRetUi] = useState<RetencionesUi>(() => {
    const inicial = uiInicialRetenciones(datosIslrOrden);
    if (inicial.islr.activa) return inicial;
    if (islrCatalogo.estado === 'tasa_plana') {
      inicial.islr = { activa: islrCatalogo.porcentaje > 0, pct: String(islrCatalogo.porcentaje), monto: '', manual: false };
    } else {
      inicial.islr.pct = '';
    }
    return inicial;
  });
  // 08/11/2026: en qué moneda se paga cada impuesto ($ por defecto). Los que van en Bs
  // salen SOLO en Tesorería («Pago de impuestos en Bs»), no en el mensaje de WhatsApp.
  const [impMoneda, setImpMoneda] = useState<Record<ImpuestoPago, MonedaImpuesto>>(() => {
    const out = {} as Record<ImpuestoPago, MonedaImpuesto>;
    for (const t of IMPUESTOS_PAGO) out[t] = orden.impuestos_moneda?.[t] === 'Bs' ? 'Bs' : 'USD';
    return out;
  });
  function setRetTipo(t: TipoRetencion, patch: Partial<RetencionesUi[TipoRetencion]>) {
    if (t === 'islr') {
      if (islrSoloLectura) return;
      islrEditado.current = true;
    }
    setRetUi((u) => ({ ...u, [t]: { ...u[t], ...patch } }));
  }
  // OC por factura: con IVA (suma al total) o sin IVA. El % arranca en 16 (general) pero
  // es EDITABLE, y el MONTO también se puede poner a mano (se sincronizan entre sí).
  const [conIva, setConIva] = useState(!!orden.iva_aplicado);
  const [ivaPct, setIvaPct] = useState(String(Number(orden.iva_pct) > 0 ? orden.iva_pct : 16));
  const [ivaMontoStr, setIvaMontoStr] = useState(Number(orden.iva_monto) > 0 ? String(orden.iva_monto) : '');
  const ivaManualRef = useRef<boolean>(Number(orden.iva_monto) > 0);
  // 05/11/2026: los precios ya traen el IVA (viene de la cotización; se puede corregir aquí).
  const [ivaIncluido, setIvaIncluido] = useState<boolean>(!!orden.iva_incluido);
  // IGTF (impuesto a las grandes transacciones financieras): independiente del comprobante.
  // Por % (3 sugerido) o monto manual (se sincronizan). Suma al total.
  const [conIgtf, setConIgtf] = useState(!!orden.igtf_aplicado);
  const [igtfPct, setIgtfPct] = useState(String(Number(orden.igtf_pct) > 0 ? orden.igtf_pct : 3));
  const [igtfMontoStr, setIgtfMontoStr] = useState(Number(orden.igtf_monto) > 0 ? String(orden.igtf_monto) : '');
  const igtfManualRef = useRef<boolean>(Number(orden.igtf_monto) > 0);
  // Descuento del método de pago (ej. pronto pago): RESTA del total a pagar.
  // Por % (sobre el total con impuestos) o monto manual; se sincronizan entre sí.
  const [conDescuento, setConDescuento] = useState(!!orden.descuento_pago_aplicado);
  const [descuentoMontoStr, setDescuentoMontoStr] = useState(Number(orden.descuento_pago_monto) > 0 ? String(orden.descuento_pago_monto) : '');
  const [descPct, setDescPct] = useState('');
  const descManualRef = useRef<boolean>(Number(orden.descuento_pago_monto) > 0);
  // Imagen del pago (ej. QR de Binance/CR20) que verá Tesorería para escanear y pagar.
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [qrPath, setQrPath] = useState<string | null>(orden.metodo_pago_imagen_path ?? null);
  const [qrPreview, setQrPreview] = useState<string | null>(null);
  useEffect(() => {
    if (qrFile) { const u = URL.createObjectURL(qrFile); setQrPreview(u); return () => URL.revokeObjectURL(u); }
    if (qrPath) { getImagenOrdenSignedUrl(qrPath).then(setQrPreview).catch(() => setQrPreview(null)); return; }
    setQrPreview(null);
  }, [qrFile, qrPath]);
  const usaRecibido = orden.condiciones_pago === 'contra_entrega' && orden.recibido_total != null;
  const baseTotal = usaRecibido ? orden.recibido_total! : orden.total;
  // Base NETA: si la OC ya trae IVA/IGTF sumados desde la oferta (arrastrados), los restamos
  // para no duplicarlos — aquí se vuelven a mostrar (precargados) y sumar. Fuente: la oferta.
  const ivaPrevOc = !usaRecibido && orden.iva_aplicado && !orden.iva_incluido ? Math.max(0, Number(orden.iva_monto) || 0) : 0;
  const igtfPrevOc = !usaRecibido && orden.igtf_aplicado ? Math.max(0, Number(orden.igtf_monto) || 0) : 0;
  const baseNum = Math.max(0, Math.round(((Number(baseTotal) || 0) - ivaPrevOc - igtfPrevOc) * 100) / 100);
  const exentoOrden = montoExentoDeItems(orden.items, orden.pago_en_divisa ?? false);
  const baseGravada = Math.max(0, Math.round((baseNum - exentoOrden) * 100) / 100);
  const baseCalcIva = baseGravada > 0 ? baseGravada : (exentoOrden > 0 ? 0 : baseNum);
  // IVA: % ↔ monto sincronizados. Con % cargado, el monto se recalcula sobre la base gravada
  // (a menos que el usuario lo haya escrito a mano); el % pasa a ser referencia.
  const ivaPctNum = Math.max(0, Math.min(100, Math.round((Number(ivaPct) || 0) * 100) / 100));
  useEffect(() => {
    if (ivaManualRef.current) return;
    const p = Number(ivaPct) || 0;
    setIvaMontoStr(p > 0 && baseCalcIva > 0 ? String(ivaDesdePorcentaje(baseCalcIva, p, ivaIncluido)) : (p > 0 && exentoOrden > 0 && baseCalcIva === 0 ? '0' : ''));
  }, [ivaPct, baseCalcIva, ivaIncluido, exentoOrden]);
  // El IVA NO depende del comprobante (05/10/2026): con nota de entrega el proveedor
  // también cobra el IVA de su oferta y Tesorería lo paga. Antes, elegir nota de entrega
  // lo borraba de la OC mientras el total lo seguía trayendo, y el kanban/PDF/Tesorería
  // mostraban un total sin IVA desglosado. Llega precargado desde la oferta; se quita a
  // mano con «Sin IVA» si el proveedor de verdad no lo cobra.
  const ivaActivo = conIva;
  const ivaMonto = ivaActivo ? Math.max(0, Math.round((Number(ivaMontoStr) || 0) * 100) / 100) : 0;
  function onIvaPct(v: string) { ivaManualRef.current = false; setConIva(true); setIvaPct(v); }
  function onIvaMonto(v: string) {
    ivaManualRef.current = true; setConIva(true); setIvaMontoStr(v);
    const m = Number(v) || 0;
    const baseCalc = baseGravada > 0 ? baseGravada : baseNum;
    setIvaPct(m > 0 && baseCalc > 0 ? String(porcentajeDesdeIva(baseCalc, m, ivaIncluido)) : '0');
  }
  // IGTF: se calcula sobre la base + IVA (lo que realmente se paga). % ↔ monto sincronizados.
  const ivaSumaMp = ivaIncluido ? 0 : ivaMonto;
  const baseIgtf = Math.round((baseNum + ivaSumaMp) * 100) / 100;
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
  // Descuento del método de pago: RESTA del total (acotado al total con impuestos).
  // Se calcula sobre el total con impuestos (base + IVA + IGTF). % ↔ monto sincronizados.
  const totalConImp = Math.round((baseNum + ivaSumaMp + igtfMonto) * 100) / 100;
  const descPctNum = Math.max(0, Math.min(100, Math.round((Number(descPct) || 0) * 100) / 100));
  useEffect(() => {
    if (descManualRef.current) return;
    const p = Number(descPct) || 0;
    setDescuentoMontoStr(p > 0 && totalConImp > 0 ? String(Math.round(totalConImp * (p / 100) * 100) / 100) : '');
  }, [descPct, totalConImp]);
  const descuentoMonto = conDescuento
    ? Math.min(Math.max(0, Math.round((Number(descuentoMontoStr) || 0) * 100) / 100), totalConImp)
    : 0;
  function onDescPct(v: string) { descManualRef.current = false; setConDescuento(true); setDescPct(v); }
  function onDescMonto(v: string) {
    descManualRef.current = true; setConDescuento(true); setDescuentoMontoStr(v);
    const m = Number(v) || 0;
    setDescPct(m > 0 && totalConImp > 0 ? String(Math.round((m / totalConImp) * 10000) / 100) : '0');
  }
  const totalFinal = Math.max(0, Math.round((totalConImp - descuentoMonto) * 100) / 100);
  // Retenciones: solo con factura y «¿cuándo se retiene?» marcado. Bases: IVA → IVA de la
  // factura; ISLR/ISAE → base gravada neta (sin IVA ni exentos); IGTF → IGTF de la orden.
  const usaRetenciones = momentoActivo && comprobanteTipo === 'factura' && !!retencionMomento;
  const baseRetencion = baseGravada > 0 ? baseGravada : (exentoOrden > 0 ? 0 : baseNum);
  const baseIslr = baseIslrDeServicios(orden, Math.max(0, baseNum - descuentoMonto - (ivaIncluido ? ivaMonto : 0)));
  const retenciones = calcularRetencionesCompras(retUi, { baseImponible: baseRetencion, baseIslr, iva: ivaMonto, igtf: igtfMonto });
  const islrPctGuardado = Number(datosIslrOrden.retencion_islr_pct);
  if (!islrEditado.current && retUi.islr.manual && retenciones.islr.monto > 0 && islrPctGuardado > 0) {
    retenciones.islr.pct = islrPctGuardado;
  }
  const retTotal = usaRetenciones ? retenciones.total : 0;
  const netoCompras = netoAPagarCompras(totalFinal, retTotal);
  // Lo que paga Tesorería: el neto si se retiene ANTES; el total si es DESPUÉS.
  const aPagarCompras = usaRetenciones && retencionMomento === 'antes_de_pagar' ? netoCompras : totalFinal;
  // Impuestos presentes en la OC (para preguntar su moneda): IVA/IGTF de la factura o su
  // retención; ISLR/ISAE solo como retención.
  const impuestosActivos = IMPUESTOS_PAGO.filter((t) => {
    const ret = usaRetenciones && retenciones[t].monto > 0;
    if (t === 'iva') return (ivaActivo && ivaMonto > 0) || ret;
    if (t === 'igtf') return igtfMonto > 0 || ret;
    return ret;
  });
  // Moneda de la orden (Bs o $): los importes del método de pago se muestran en ella.
  const monedaOrden = orden.total_moneda ?? 'USD';
  const simboloMoneda = monedaOrden === 'Bs' ? 'Bs' : '$';
  const mm = (x: number) => montoMoneda(x, monedaOrden);

  // 13/11/2026: switch visual $ / Bs para ayudar al analista con cálculos de conversión
  const [vistaMoneda, setVistaMoneda] = useState<'USD' | 'Bs'>('USD');
  const [tasaBcv, setTasaBcv] = useState<number | null>(null);
  useEffect(() => {
    let vivo = true;
    getTasaHoy().then((t) => {
      if (vivo && t.usd && Number(t.usd) > 0) setTasaBcv(Number(t.usd));
    }).catch(() => {});
    return () => { vivo = false; };
  }, []);

  const fmtVista = (x: number) => {
    if (vistaMoneda === 'Bs' && tasaBcv && tasaBcv > 0 && monedaOrden !== 'Bs') {
      const bs = Math.round((Number(x) || 0) * tasaBcv * 100) / 100;
      return `Bs ${bs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return mm(x);
  };

  useEffect(() => {
    const pid = orden.proveedor_id;
    if (!pid) return;
    listDatosPago(pid).then(setDatosGuardados).catch(() => { /* sin datos previos */ });
  }, [orden.proveedor_id]);

  // Cambiar de proveedor = VOLVER A COTIZAR: reabre la elección de oferta (ver
  // `reabrirEleccionOferta`). Pide un motivo, que queda en la traza.
  async function handleCambiarProveedor() {
    setError(null);
    if (motivoCambio.trim().length < 5) { setError('Escribe el motivo del cambio de proveedor (mínimo 5 letras).'); return; }
    setReabriendo(true);
    try { await onCambiarProveedor(motivoCambio.trim()); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo reabrir la elección'); setReabriendo(false); }
  }

  function setLeg(i: number, patch: Partial<PagoMetodo>) {
    setLegs((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  }
  // Al cambiar de método, precarga los datos guardados del proveedor para ese método.
  function cambiarMetodo(i: number, metodo: string) {
    setLeg(i, { metodo, moneda: monedaPorMetodo(metodo), datos: requiereDatos(metodo) ? (datosGuardados[metodo] ?? {}) : undefined });
  }
  function addLeg() { setLegs((ls) => [...ls, { metodo: 'transferencia', moneda: monedaPorMetodo('transferencia'), monto: 0, datos: datosGuardados['transferencia'] ?? {} }]); }
  function removeLeg(i: number) { setLegs((ls) => ls.filter((_, k) => k !== i)); }

  const validos = legs.filter((l) => l.metodo && l.moneda);
  // Multipago: Compras puede repartir el total por método/moneda (montos en $).
  // Con un solo método no hace falta (Tesorería paga el total).
  const esMultipago = validos.length > 1;
  const sumMontos = Math.round(validos.reduce((a, l) => a + (Number(l.monto) || 0), 0) * 100) / 100;
  const hayMontos = validos.some((l) => (Number(l.monto) || 0) > 0);
  // El reparto debe sumar el TOTAL CON IMPUESTOS (base + IVA + IGTF), no la base sola.
  // Con retención ANTES de pagar se reparte el NETO (lo que de verdad paga Tesorería).
  const repartoOk = !esMultipago || !hayMontos || Math.abs(sumMontos - aPagarCompras) <= 0.01;

  async function handleSend() {
    setError(null);
    if (!validos.length) { setError('Indica al menos un método de pago.'); return; }
    const numeroAdmLimpio = numeroAdm.replace(/\D/g, '');
    if (!numeroAdmLimpio) { setError('Coloca el número de administración del proveedor (teléfono). Es obligatorio; se pide una sola vez y queda guardado.'); return; }
    if (numeroAdmLimpio.length < 7) { setError('El número de administración del proveedor (teléfono) debe tener al menos 7 dígitos.'); return; }
    // Multipago con reparto: si se cargó algún monto, todos deben sumar el total.
    if (esMultipago && hayMontos && !repartoOk) {
      setError(`El reparto por moneda (${mm(sumMontos)}) debe sumar lo que se paga (${mm(aPagarCompras)}).`); return;
    }
    if (usaRetenciones) {
      const errRet = errorRetencionesCompras(totalFinal, retTotal);
      if (errRet) { setError(errRet); return; }
    }
    if (esProducto && !modalidadEntrega) { setError('Marca en DELIVERY quién entrega la orden: Delivery, Carga pesada o Con entrega a domicilio.'); return; }
    if (esContraEntrega && !notaEntrega) { setError('Confirma la Nota de entrega (verificaste lo recibido) antes de enviar a pagar.'); return; }
    // 01/11/2026: «¿cuándo se retiene?» es opcional; sin marcar nada la OC sigue a Tesorería.
    // Validar datos del proveedor en los métodos que los requieren.
    for (const l of validos) {
      if (requiereDatos(l.metodo)) {
        const err = validarDatosPago(l.metodo, l.datos ?? {});
        if (err) { setError(`${METODOS_PAGO.find((m) => m.value === l.metodo)?.label}: ${err}`); return; }
      }
    }
    setSaving(true);
    // Imagen del pago (QR): si se cargó una nueva, se sube; si se quitó la existente, se manda null;
    // si no se tocó, undefined (no cambia). Best-effort: si la subida falla, se avisa y no se envía.
    let imagenPath: string | null | undefined = undefined;
    if (qrFile) {
      try { imagenPath = await subirImagenOrden(qrFile); }
      catch { setError('No se pudo subir la imagen del pago (QR). Prueba de nuevo.'); setSaving(false); return; }
    } else if (!qrPath && orden.metodo_pago_imagen_path) {
      imagenPath = null;
    }
    try {
      // La primera vez (o si se corrigió) queda en la ficha del proveedor.
      if (orden.proveedor_id && numeroAdmLimpio !== numeroAdmFicha) await fijarNumeroAdministracion(orden.proveedor_id, numeroAdmLimpio);
      await onSent(validos, {
        comprobanteTipo,
        // Con el flujo nuevo, el modo sale del momento: antes = se paga el neto y la
        // retención después al SENIAT; después = se paga completo y el proveedor reembolsa.
        retencionModo: comprobanteTipo !== 'factura' ? null
          : momentoActivo && retencionMomento ? (retencionMomento === 'antes_de_pagar' ? 'se_paga_despues' : 'completo_reembolso')
          : retencionModo,
        retencionMomento: momentoActivo && comprobanteTipo === 'factura' ? retencionMomento : null,
        conIva: ivaActivo, ivaPct: ivaPctNum, ivaMonto, ivaIncluido: ivaActivo && ivaIncluido,
        conIgtf, igtfPct: igtfPctNum, igtfMonto,
        conDescuento, descuentoMonto,
        numeroAdministracion: numeroAdmLimpio,
        retenciones: usaRetenciones && retTotal > 0 ? retenciones : null,
        modalidadEntrega: esProducto ? modalidadEntrega : null,
        impuestosMoneda: Object.fromEntries(impuestosActivos.map((t) => [t, impMoneda[t]])),
      }, imagenPath);
    }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo enviar'); setSaving(false); }
  }

  return (
    <Modal
      title={`Método de pago · OC ${orden.oc_codigo ?? orden.codigo}`}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="btn btn-primary" onClick={handleSend} disabled={saving}>
            {saving ? 'Enviando…' : '💳 Enviar para Pagar'}
          </button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0, fontSize: '.88rem' }}>
        Indica <strong>con qué método(s)</strong> se va a pagar la OC ({orden.condiciones_pago === 'contra_entrega' && orden.recibido_total != null
          ? <>recibido <strong>{montoMoneda(orden.recibido_total, orden.total_moneda)}</strong></>
          : <>total <strong>{montoMoneda(orden.total, orden.total_moneda)}</strong></>}). Puedes combinar
        varios (<strong>multipago</strong>) y repartir el total <strong>por moneda</strong> (cuánto en $ por cada uno); si lo dejas en 0, el <strong>monto lo define Tesorería</strong> al pagar. Al enviar pasa a <strong>Confirmada pagar</strong> y aparece en Tesorería.
      </p>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}><strong>Error:</strong> {error}</div>}

      {/* Proveedor de la OC. Cambiarlo NO es editar el nombre: es volver a cotizar (ver abajo). */}
      {(() => {
        const modInfo = obtenerInfoModalidadPago(orden);
        return (
          <div style={{ margin: '0 0 .75rem', padding: '.6rem .8rem', borderRadius: 8, background: modInfo.esDivisa ? 'rgba(34, 197, 94, 0.1)' : 'rgba(59, 130, 246, 0.1)', border: `1px solid ${modInfo.esDivisa ? 'rgba(34, 197, 94, 0.3)' : 'rgba(59, 130, 246, 0.3)'}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
            <div>
              <span style={{ fontWeight: 700, fontSize: '.86rem', color: modInfo.esDivisa ? 'var(--success, #22c55e)' : 'var(--primary, #3b82f6)' }}>
                {modInfo.icono} Modalidad elegida por analista: {modInfo.etiqueta}
              </span>
              {modInfo.esDivisa && modInfo.precioBcv != null && modInfo.precioBcv > Number(orden.total) && (
                <div className="muted" style={{ fontSize: '.75rem', marginTop: '.15rem' }}>
                  Cotización original en Bs a tasa BCV: <strong className="mono">{montoMoneda(modInfo.precioBcv, orden.total_moneda)}</strong> → Se pagará en $: <strong className="mono" style={{ color: '#22c55e' }}>{montoMoneda(orden.total, orden.total_moneda)}</strong>
                </div>
              )}
            </div>
            <span className="mono" style={{ fontWeight: 800, fontSize: '1.05rem', color: modInfo.esDivisa ? 'var(--success, #22c55e)' : 'var(--primary, #3b82f6)' }}>
              {montoMoneda(orden.total, orden.total_moneda)}
            </span>
          </div>
        );
      })()}

      <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem' }}>
        <div className="card-title" style={{ marginBottom: '.45rem' }}>Proveedor</div>
        <div style={{ fontWeight: 700 }}>
          {proveedorActual ? `${proveedorActual.razon_social}${proveedorActual.rif ? ' · ' + proveedorActual.rif : ''}` : '—'}
        </div>
        {puedeCambiarProveedor && (
          <div style={{ marginTop: '.6rem', paddingTop: '.6rem', borderTop: '1px dashed var(--border)' }}>
            <div style={{ fontSize: '.85rem', fontWeight: 700 }}>¿El proveedor desistió? Cambia de proveedor</div>
            <p className="muted" style={{ margin: '.25rem 0 .5rem', fontSize: '.82rem' }}>
              Se usa <strong>volver a cotizar</strong>: la OC regresa a <strong>«Pendiente (cargar ofertas)» (estado aprobada)</strong> con <strong>todas las cotizaciones</strong> a la vista
              para que <strong>escojas una nueva</strong> o <strong>cargues más ofertas</strong>; luego el <strong>Gerente General la aprueba de nuevo</strong> y recién ahí se indica el método de pago.
              No mueve caja ni inventario, y <strong>todo queda en la traza</strong>.
            </p>
            <div className="form-row" style={{ margin: 0 }}>
              <label htmlFor="mp-motivo-cambio">Motivo del cambio de proveedor *</label>
              <textarea id="mp-motivo-cambio" className="input" rows={2} value={motivoCambio} maxLength={300}
                onChange={(e) => setMotivoCambio(e.target.value)} placeholder="Ej. el proveedor no tiene el material / subió el precio…" />
            </div>
            <button type="button" className="btn btn-warning" style={{ marginTop: '.5rem' }} disabled={reabriendo || saving} onClick={() => void handleCambiarProveedor()}>
              {reabriendo ? 'Reabriendo…' : '🔄 Cambiar proveedor (volver a cotizar)'}
            </button>
          </div>
        )}
        {(
          numeroAdmFicha && !cambiarNumeroAdm && numeroAdm.replace(/\D/g, '') === numeroAdmFicha ? (
            <div className="form-row" style={{ margin: '.6rem 0 0' }}>
              <label>Número de administración del proveedor (teléfono)</label>
              <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap', fontSize: '.9rem' }}>
                <strong className="mono">📞 {numeroAdmFicha}</strong>
                <span className="muted" style={{ fontSize: '.78rem' }}>(guardado en la ficha del proveedor)</span>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCambiarNumeroAdm(true)}>Cambiar</button>
              </div>
            </div>
          ) : (
            <div className="form-row" style={{ margin: '.6rem 0 0' }}>
              <label htmlFor="mp-numero-adm">Número de administración del proveedor (teléfono) *</label>
              <input id="mp-numero-adm" className="input mono" style={{ maxWidth: 280 }} value={numeroAdm} type="tel" inputMode="numeric"
                onChange={(e) => setNumeroAdm(e.target.value.replace(/\D/g, '').slice(0, 15))} placeholder="Ej. 04141234567" maxLength={15} />
              <small className="muted">{numeroAdmFicha
                ? 'Se actualiza también en la ficha del proveedor.'
                : 'Obligatorio. Se pide esta primera vez y queda guardado en la ficha del proveedor; las próximas OC lo traen solo. Lo ven Retenciones y Tesorería.'}</small>
            </div>
          )
        )}
      </div>

      {/* Imagen del pago (QR): opcional. Ej. el QR de Binance/CR20 para que Tesorería lo escanee y pague. */}
      <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem' }}>
        <div className="card-title" style={{ marginBottom: '.45rem' }}>Imagen del pago <span className="muted" style={{ fontWeight: 400 }}>(opcional · ej. QR de Binance/CR20)</span></div>
        <div style={{ display: 'flex', gap: '.75rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div>
            <input type="file" accept="image/*,application/pdf" onChange={(e) => { const f = e.target.files?.[0] ?? null; setQrFile(f); if (f) setQrPath(null); }} />
            <div className="muted" style={{ fontSize: '.74rem', marginTop: '.3rem' }}>La verá Tesorería al pagar, así <strong>solo escanea y paga</strong>. Imagen o PDF (máx. 10 MB).</div>
            {(qrFile || qrPath) && (
              <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: '.35rem' }}
                onClick={() => { setQrFile(null); setQrPath(null); }}>✕ Quitar imagen</button>
            )}
          </div>
          {qrPreview && (
            <a href={qrPreview} target="_blank" rel="noreferrer" title="Ver en grande">
              <img src={qrPreview} alt="QR / imagen del pago" style={{ maxWidth: 140, maxHeight: 140, borderRadius: 8, border: '1px solid var(--border)', objectFit: 'contain', background: '#fff' }} />
            </a>
          )}
        </div>
      </div>

      {/* 04/11/2026 · DELIVERY: quién entrega la orden una vez pagada */}
      {esProducto && (
        <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem', borderColor: modalidadEntrega ? 'var(--border)' : 'var(--brand, #ff8a00)' }}>
          <div className="card-title" style={{ marginBottom: '.45rem' }}>🚚 DELIVERY <span className="muted" style={{ fontWeight: 400, fontSize: '.8rem' }}>· ¿quién entrega la orden una vez pagada? *</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '.5rem' }}>
            {MODALIDADES_ENTREGA.map((m) => (
              <label key={m.key} className="card" style={{ display: 'flex', alignItems: 'flex-start', gap: '.5rem', margin: 0, padding: '.55rem .7rem', cursor: 'pointer', borderColor: modalidadEntrega === m.key ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
                <input type="checkbox" checked={modalidadEntrega === m.key} onChange={() => setModalidadEntrega(modalidadEntrega === m.key ? null : m.key)} style={{ marginTop: '.2rem' }} />
                <span style={{ fontSize: '.86rem' }}><strong>{m.icono} {m.label.toUpperCase()}</strong><br /><span className="muted" style={{ fontSize: '.78rem' }}>{m.ayuda}</span></span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Soporte: Nota de entrega (directo a Tesorería) vs Factura (pasa por Retenciones) */}
      <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem' }}>
        <div className="card-title" style={{ marginBottom: '.45rem' }}>Tipo de soporte</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '.5rem' }}>
          <label className="card" style={{ display: 'flex', alignItems: 'flex-start', gap: '.5rem', margin: 0, padding: '.55rem .7rem', cursor: 'pointer', borderColor: comprobanteTipo === 'nota_entrega' ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
            <input type="radio" name="comprobante" checked={comprobanteTipo === 'nota_entrega'} onChange={() => setComprobanteTipo('nota_entrega')} style={{ marginTop: '.2rem' }} />
            <span style={{ fontSize: '.86rem' }}><strong>Nota de entrega</strong></span>
          </label>
          <label className="card" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', margin: 0, padding: '.55rem .7rem', cursor: 'pointer', borderColor: comprobanteTipo === 'factura' ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
            <input type="radio" name="comprobante" checked={comprobanteTipo === 'factura'} onChange={() => setComprobanteTipo('factura')} style={{ marginTop: '.2rem' }} />
            <span style={{ fontSize: '.86rem' }}><strong>Factura</strong></span>
          </label>
        </div>
        {/* IVA: con nota de entrega o con factura (la oferta lo trae precargado). */}
        <div style={{ marginTop: '.6rem', borderTop: '1px dashed var(--border)', paddingTop: '.6rem' }}>
            <div className="muted" style={{ fontSize: '.74rem', marginBottom: '.4rem' }}>IVA</div>
            {exentoOrden > 0 && (
              <div style={{ fontSize: '.78rem', color: 'var(--info, #0284c7)', marginBottom: '.35rem' }}>
                ℹ️ Ítems exentos: <strong>{mm(exentoOrden)}</strong> (0% IVA). Base gravada para IVA: <strong>{mm(baseGravada)}</strong> (16% IVA).
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '.5rem', marginBottom: '.6rem' }}>
              <label className="card" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', margin: 0, padding: '.5rem .7rem', cursor: 'pointer', borderColor: !conIva ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
                <input type="radio" name="iva" checked={!conIva} onChange={() => setConIva(false)} />
                <span style={{ fontSize: '.86rem' }}><strong>Sin IVA</strong> · total {mm(baseNum)}</span>
              </label>
              <label className="card" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', margin: 0, padding: '.5rem .7rem', cursor: 'pointer', borderColor: conIva ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
                <input type="radio" name="iva" checked={conIva} onChange={() => setConIva(true)} />
                <span style={{ fontSize: '.86rem', display: 'inline-flex', alignItems: 'center', gap: '.35rem', flexWrap: 'wrap' }}>
                  <strong>Con IVA</strong>
                  {/* Se puede indicar por % (16 general, editable) o escribir el MONTO a mano. */}
                  <input className="input mono" type="number" min={0} max={100} step="any" value={ivaPct}
                    onChange={(e) => onIvaPct(e.target.value)} onClick={(e) => e.stopPropagation()}
                    title="Porcentaje de IVA (editable)"
                    style={{ width: 58, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
                  <span>%</span>
                  <span className="muted">o</span>
                  <input className="input mono" type="number" min={0} step="any" value={ivaMontoStr}
                    onChange={(e) => onIvaMonto(e.target.value)} onClick={(e) => e.stopPropagation()}
                    title="Monto del IVA (editable a mano)" placeholder="0,00"
                    style={{ width: 92, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
                  <span>{simboloMoneda}</span>
                  <span>= {mm(baseNum + ivaSumaMp)}{ivaIncluido ? ' (IVA incluido)' : ''}</span>
                </span>
              </label>
            </div>
            {conIva && (
              <div style={{ marginTop: '-.3rem', marginBottom: '.5rem' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem', fontSize: '.82rem', cursor: 'pointer' }}
                    title="Factura de punto de venta: cada renglón ya trae el IVA adentro. El IVA se guarda (retención, libro fiscal) pero NO se suma otra vez al total.">
                    <input type="checkbox" checked={ivaIncluido} onChange={(e) => setIvaIncluido(e.target.checked)} />
                    <span>Los precios cotizados <strong>ya traen el IVA</strong></span>
                  </label>
              </div>
            )}
            {conIva && ivaPctNum !== 16 && (
              <div className="muted" style={{ fontSize: '.74rem', marginTop: '-.3rem', marginBottom: '.6rem' }}>
                ⚠ Estás aplicando <strong>{ivaPctNum.toLocaleString('es-VE', { maximumFractionDigits: 2 })}%</strong> en vez del 16% general — verifica que coincida con la factura.
              </div>
            )}
            {!conIva && ivaPrevOc > 0 && (
              <div className="badge warning" style={{ display: 'block', padding: '.55rem .7rem', marginBottom: '.6rem', fontSize: '.8rem' }}>
                ⚠ La oferta aceptada trae <strong>IVA de {mm(ivaPrevOc)}</strong>. Con «Sin IVA» la OC baja a{' '}
                <strong>{mm(totalConImp - descuentoMonto)}</strong>. Déjalo solo si el proveedor no cobra el IVA.
              </div>
            )}
        </div>
        {comprobanteTipo === 'factura' && (
          <div style={{ marginTop: '.6rem', borderTop: '1px dashed var(--border)', paddingTop: '.6rem' }}>
            {/* 01/11/2026: la retención es opcional; se puede mandar a pagar sin marcar nada. */}
            <div className="muted" style={{ fontSize: '.74rem', marginBottom: '.4rem' }}>Retención{momentoActivo && <> · ¿cuándo se retiene? (opcional)</>}</div>
            {islrCatalogo.estado === 'tasa_plana' && (
              <p className="muted" style={{ margin: '0 0 .5rem', fontSize: '.78rem' }}>
                ISLR del catálogo · {pctTexto(islrCatalogo.porcentaje)} sobre la base de los servicios
                {islrCatalogo.codigos.length > 0 && <> · SENIAT {islrCatalogo.codigos.join(', ')}</>}
                {Number(datosIslrOrden.retencion_islr_monto) > 0 ? '. Se conservó el importe registrado.' : '. Cálculo automático.'}
              </p>
            )}
            {islrCatalogo.estado === 'no_aplica' && (
              <p className="muted" style={{ margin: '0 0 .5rem', fontSize: '.78rem' }}>ISLR del catálogo · No aplica a los servicios seleccionados.</p>
            )}
            {islrCatalogo.estado === 'revisar' && (
              <p className="badge warning" style={{ display: 'block', margin: '0 0 .5rem' }}>
                ISLR · {islrCatalogo.motivo} Confirma el cálculo en Retenciones.
              </p>
            )}
            {momentoActivo ? (
            <div style={{ display: 'grid', gap: '.35rem' }}>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '.5rem', cursor: 'pointer', fontSize: '.86rem' }}>
                <input type="radio" name="ret-momento" checked={retencionMomento === 'antes_de_pagar'} onChange={() => setRetencionMomento('antes_de_pagar')} />
                <span><strong>🔻 Retener ANTES de pagar</strong> → va primero a <strong>Retenciones</strong>. Tesorería la paga por el total <strong>menos la retención (el monto BAJA)</strong>.</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '.5rem', cursor: 'pointer', fontSize: '.86rem' }}>
                <input type="radio" name="ret-momento" checked={retencionMomento === 'despues_de_pagar'} onChange={() => setRetencionMomento('despues_de_pagar')} />
                <span><strong>🔺 Retener DESPUÉS de pagar</strong> → va directo a <strong>Tesorería</strong>, que paga el <strong>total completo (el monto SUBE)</strong>. Ya pagada, pasa a Retenciones.</span>
              </label>
              {retencionMomento && (
                <button type="button" className="btn btn-sm btn-ghost" style={{ justifySelf: 'start' }} onClick={() => setRetencionMomento(null)}>✕ Sin indicar</button>
              )}
              {/* Retenciones por tipo (03/11/2026): marcar un check BAJA el monto a pagar (ANTES)
                  o lo deja informado para Retenciones (DESPUÉS: se paga completo). */}
              {retencionMomento && (
                <div style={{ marginTop: '.4rem', border: '1px solid var(--border)', borderRadius: 8, padding: '.55rem .7rem', background: 'var(--bg-2)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '.35rem', flexWrap: 'wrap', gap: '.4rem' }}>
                    <div style={{ fontWeight: 700, fontSize: '.86rem' }}>¿Qué se retiene?</div>
                    {tasaBcv && tasaBcv > 0 && monedaOrden !== 'Bs' && (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem', fontSize: '.75rem' }}>
                        <span className="muted" style={{ fontSize: '.72rem' }}>BCV: {tasaBcv.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</span>
                        <div style={{ display: 'inline-flex', borderRadius: 4, overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--bg-1)' }}>
                          <button
                            type="button"
                            style={{
                              padding: '.15rem .45rem',
                              fontSize: '.72rem',
                              fontWeight: 600,
                              border: 'none',
                              cursor: 'pointer',
                              background: vistaMoneda === 'USD' ? 'var(--primary, #3b82f6)' : 'transparent',
                              color: vistaMoneda === 'USD' ? '#fff' : 'inherit',
                            }}
                            onClick={() => setVistaMoneda('USD')}
                          >
                            $ USD
                          </button>
                          <button
                            type="button"
                            style={{
                              padding: '.15rem .45rem',
                              fontSize: '.72rem',
                              fontWeight: 600,
                              border: 'none',
                              cursor: 'pointer',
                              background: vistaMoneda === 'Bs' ? 'var(--primary, #3b82f6)' : 'transparent',
                              color: vistaMoneda === 'Bs' ? '#fff' : 'inherit',
                            }}
                            onClick={() => setVistaMoneda('Bs')}
                          >
                            Bs BCV
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  {baseIslr > 0 && <button type="button" className="btn btn-xs btn-ghost" onClick={() => setTablaIslrPago(true)}>Consultar tabla ISLR</button>}
                {TIPOS_RETENCION.filter((t) => t !== 'islr' || baseIslr > 0).map((t) => {
                    const info = RETENCION_INFO[t];
                    const u = retUi[t];
                    const base = t === 'islr' ? baseIslr : t === 'iva' ? ivaMonto : t === 'igtf' ? igtfMonto : baseRetencion;
                    const l = retenciones[t];
                    const soloLectura = t === 'islr' && islrSoloLectura;
                    return (
                      <div key={t} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', alignItems: 'center', gap: '.5rem', padding: '.35rem 0', borderTop: '1px dashed var(--border)', opacity: u.activa ? 1 : 0.7 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '.45rem', cursor: 'pointer', fontSize: '.86rem', minWidth: 0 }}>
                          <input type="checkbox" checked={u.activa} disabled={soloLectura} onChange={(e) => setRetTipo(t, { activa: e.target.checked })} />
                          <span><strong>{info.etiqueta}</strong> <span className="muted" style={{ fontSize: '.76rem' }}>· % {info.sobre} ({fmtVista(base)})</span></span>
                        </label>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.3rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          <input className="input mono" type="number" min={0} max={100} step="any"
                            value={u.manual ? String(l.pct) : u.pct}
                            readOnly={soloLectura}
                            onChange={(e) => setRetTipo(t, { pct: e.target.value, manual: false, activa: true })}
                            title={t === 'islr' ? 'Porcentaje del ISLR' : `Porcentaje (${info.pctDefault}% sugerido)`}
                            style={{ width: 62, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
                          <span>%</span>
                          <input className="input mono" type="number" min={0} step="any"
                            value={u.manual ? u.monto : (l.monto > 0 ? String(l.monto) : '')}
                            readOnly={soloLectura}
                            onChange={(e) => setRetTipo(t, { monto: e.target.value, manual: true, activa: true })}
                            title={soloLectura ? 'Monto retenido del ISLR' : 'Monto retenido (editable a mano)'} placeholder="0,00"
                            style={{ width: 96, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
                          <span>{simboloMoneda}</span>
                          {vistaMoneda === 'Bs' && tasaBcv && tasaBcv > 0 && l.monto > 0 && monedaOrden !== 'Bs' && (
                            <span className="mono" style={{ fontSize: '.78rem', color: 'var(--danger)' }}>
                              ({fmtVista(l.monto)})
                            </span>
                          )}
                        </span>
                        {t === 'iva' && ivaMonto <= 0 && u.activa && (
                          <div className="muted" style={{ gridColumn: '1 / -1', fontSize: '.74rem', color: 'var(--warning, #f59e0b)' }}>
                            ⚠️ Esta orden no tiene IVA liquidado registrado ($0,00). Si la factura trae IVA, escribe el monto a mano en la casilla de monto.
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {/* Desglose: total factura − retenciones = neto. */}
                  <div style={{ marginTop: '.45rem', paddingTop: '.45rem', borderTop: '1px solid var(--border)', display: 'grid', gap: '.15rem', fontSize: '.86rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="muted">Total factura</span><strong className="mono">{fmtVista(totalFinal)}</strong></div>
                    {TIPOS_RETENCION.filter((t) => retenciones[t].monto > 0).map((t) => (
                      <div key={t} style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span className="muted">− Retención {RETENCION_INFO[t].corta} ({pctTexto(retenciones[t].pct)})</span>
                        <span className="mono" style={{ color: 'var(--danger)' }}>−{fmtVista(retenciones[t].monto)}</span>
                      </div>
                    ))}
                    {retencionMomento === 'antes_de_pagar' ? (
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.98rem' }}>
                        <strong>Neto a pagar</strong><strong className="mono" style={{ color: 'var(--success)' }}>{fmtVista(netoCompras)}</strong>
                      </div>
                    ) : (
                      <div className="muted" style={{ fontSize: '.78rem' }}>
                        Se paga el <strong>total completo ({fmtVista(totalFinal)})</strong>; estas retenciones ({fmtVista(retTotal)}) quedan informadas para que Retenciones las aplique después.
                      </div>
                    )}
                    {errorRetencionesCompras(totalFinal, retTotal) && (
                      <small style={{ color: 'var(--danger)' }}>{errorRetencionesCompras(totalFinal, retTotal)}</small>
                    )}
                  </div>
                </div>
              )}
            </div>
            ) : (
            <div style={{ display: 'grid', gap: '.35rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer', fontSize: '.86rem' }}>
                <input type="radio" name="ret-modo" checked={retencionModo === 'se_paga_despues'} onChange={() => setRetencionModo('se_paga_despues')} />
                Se paga después
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer', fontSize: '.86rem' }}>
                <input type="radio" name="ret-modo" checked={retencionModo === 'completo_reembolso'} onChange={() => setRetencionModo('completo_reembolso')} />
                Se paga completo y luego se reembolsa
              </label>
            </div>
            )}
          </div>
        )}
      </div>

      {/* IGTF: impuesto a las grandes transacciones financieras (aplica al pagar en divisa).
          Independiente del comprobante. Por % (3 sugerido) o monto manual; suma al total. */}
      <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem' }}>
        <div className="card-title" style={{ marginBottom: '.45rem' }}>IGTF <span className="muted" style={{ fontWeight: 400, fontSize: '.78rem' }}>(impuesto a las grandes transacciones financieras)</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '.5rem' }}>
          <label className="card" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', margin: 0, padding: '.5rem .7rem', cursor: 'pointer', borderColor: !conIgtf ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
            <input type="radio" name="igtf" checked={!conIgtf} onChange={() => setConIgtf(false)} />
            <span style={{ fontSize: '.86rem' }}><strong>Sin IGTF</strong></span>
          </label>
          <label className="card" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', margin: 0, padding: '.5rem .7rem', cursor: 'pointer', borderColor: conIgtf ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
            <input type="radio" name="igtf" checked={conIgtf} onChange={() => setConIgtf(true)} />
            <span style={{ fontSize: '.86rem', display: 'inline-flex', alignItems: 'center', gap: '.35rem', flexWrap: 'wrap' }}>
              <strong>Con IGTF</strong>
              {/* Por % (3 sugerido, editable) o monto manual. */}
              <input className="input mono" type="number" min={0} max={100} step="any" value={igtfPct}
                onChange={(e) => onIgtfPct(e.target.value)} onClick={(e) => e.stopPropagation()}
                title="Porcentaje de IGTF (3% general, editable)"
                style={{ width: 58, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
              <span>%</span>
              <span className="muted">o</span>
              <input className="input mono" type="number" min={0} step="any" value={igtfMontoStr}
                onChange={(e) => onIgtfMonto(e.target.value)} onClick={(e) => e.stopPropagation()}
                title="Monto del IGTF (editable a mano)" placeholder="0,00"
                style={{ width: 92, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
              <span>{simboloMoneda}</span>
              <span>= +{mm(igtfMonto)}</span>
            </span>
          </label>
        </div>
        {conIgtf && (
          <div className="muted" style={{ fontSize: '.74rem', marginTop: '.45rem' }}>
            Se calcula sobre {mm(baseIgtf)} (total{ivaMonto > 0 ? ' + IVA' : ''}). Puedes ajustar el monto a mano.
          </div>
        )}
      </div>

      {/* Descuento del método de pago (ej. pronto pago): RESTA del total a pagar. Monto manual. */}
      <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem' }}>
        <div className="card-title" style={{ marginBottom: '.45rem' }}>Descuento <span className="muted" style={{ fontWeight: 400, fontSize: '.78rem' }}>(ej. pronto pago · resta del total)</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '.5rem' }}>
          <label className="card" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', margin: 0, padding: '.5rem .7rem', cursor: 'pointer', borderColor: !conDescuento ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
            <input type="radio" name="descpago" checked={!conDescuento} onChange={() => setConDescuento(false)} />
            <span style={{ fontSize: '.86rem' }}><strong>Sin descuento</strong></span>
          </label>
          <label className="card" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', margin: 0, padding: '.5rem .7rem', cursor: 'pointer', borderColor: conDescuento ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
            <input type="radio" name="descpago" checked={conDescuento} onChange={() => setConDescuento(true)} />
            <span style={{ fontSize: '.86rem', display: 'inline-flex', alignItems: 'center', gap: '.35rem', flexWrap: 'wrap' }}>
              <strong>Con descuento</strong>
              {/* Por % (sobre el total con impuestos) o monto manual. */}
              <input className="input mono" type="number" min={0} max={100} step="any" value={descPct}
                onChange={(e) => onDescPct(e.target.value)} onClick={(e) => e.stopPropagation()}
                title="Porcentaje de descuento (sobre el total)" placeholder="0"
                style={{ width: 58, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
              <span>%</span>
              <span className="muted">o</span>
              <input className="input mono" type="number" min={0} step="any" value={descuentoMontoStr}
                onChange={(e) => onDescMonto(e.target.value)} onClick={(e) => e.stopPropagation()}
                title="Monto del descuento (se resta del total)" placeholder="0,00"
                style={{ width: 92, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
              <span>{simboloMoneda}</span>
              <span style={{ color: 'var(--success)' }}>= −{mm(descuentoMonto)}</span>
            </span>
          </label>
        </div>
        {(conIva || conIgtf || conDescuento) && (
          <div style={{ marginTop: '.55rem', paddingTop: '.5rem', borderTop: '1px dashed var(--border)', display: 'grid', gap: '.15rem', fontSize: '.9rem', justifyItems: 'end' }}>
            {conDescuento && descuentoMonto > 0 && (
              <div className="muted" style={{ fontSize: '.78rem' }}>
                Subtotal {mm(totalConImp)} · descuento{descPctNum > 0 ? ` ${descPctNum.toLocaleString('es-VE', { maximumFractionDigits: 2 })}%` : ''} <span style={{ color: 'var(--success)' }}>−{mm(descuentoMonto)}</span>
              </div>
            )}
            <div style={{ display: 'flex', gap: '.5rem' }}>
              <span className="muted">Total a pagar:</span>
              <strong className="mono">{mm(totalFinal)}</strong>
            </div>
          </div>
        )}
      </div>

      {/* 08/11/2026: ¿en qué moneda se pagan los impuestos? En Bs → solo en Tesorería
          («Pago de impuestos en Bs»), NO en el mensaje de WhatsApp. */}
      {impuestosActivos.length > 0 && (
        <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem' }}>
          <div className="card-title" style={{ marginBottom: '.35rem' }}>💱 Moneda de pago de los impuestos</div>
          <div className="muted" style={{ fontSize: '.76rem', marginBottom: '.45rem' }}>
            Los que se paguen en <strong>Bs</strong> aparecen solo en <strong>Tesorería</strong> (pago de impuestos en Bs a tasa BCV) y no en el mensaje de WhatsApp. El total no cambia.
          </div>
          <div style={{ display: 'grid', gap: '.3rem' }}>
            {impuestosActivos.map((t) => (
              <div key={t} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', padding: '.25rem 0', borderTop: '1px dashed var(--border)' }}>
                <strong style={{ fontSize: '.88rem' }}>{IMPUESTO_LABEL[t]}</strong>
                <span role="radiogroup" aria-label={`Moneda de pago del ${IMPUESTO_LABEL[t]}`} style={{ display: 'inline-flex', gap: '.3rem' }}>
                  {(['USD', 'Bs'] as const).map((mon) => (
                    <button key={mon} type="button" role="radio" aria-checked={impMoneda[t] === mon}
                      className={`btn btn-sm ${impMoneda[t] === mon ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() => setImpMoneda((m) => ({ ...m, [t]: mon }))}>
                      {mon === 'USD' ? '$ Dólares' : 'Bs Bolívares'}
                    </button>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gap: '.6rem' }}>
        {legs.map((l, i) => (
          <div key={i} className="card" style={{ margin: 0, padding: '.7rem' }}>
            <div style={{ display: 'flex', gap: '.5rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div className="form-row" style={{ margin: 0, flex: '1 1 220px' }}>
                <label>Método</label>
                <select className="select" value={l.metodo} onChange={(e) => cambiarMetodo(i, e.target.value)}>
                  {METODOS_PAGO.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
              {/* Multipago: cuánto del total ($) va por este método/moneda. */}
              {legs.length > 1 && (
                <div className="form-row" style={{ margin: 0, flex: '0 1 170px' }}>
                  <label>Monto ({simboloMoneda}) en {l.moneda}</label>
                  <input className="input mono" type="number" min={0} step="any"
                    value={l.monto ? String(l.monto) : ''} placeholder="0,00"
                    onChange={(e) => setLeg(i, { monto: Math.round((Number(e.target.value) || 0) * 100) / 100 })} />
                </div>
              )}
              {legs.length > 1 && <button type="button" className="btn btn-sm btn-ghost" onClick={() => removeLeg(i)}>✕ Quitar</button>}
            </div>
            {requiereDatos(l.metodo) && (
              <div style={{ marginTop: '.6rem', borderTop: '1px dashed var(--border)', paddingTop: '.6rem' }}>
                <div className="muted" style={{ fontSize: '.74rem', marginBottom: '.4rem' }}>Datos del proveedor para pagarle (se guardan para próximas compras)</div>
                <DatosPagoFields metodo={l.metodo} value={l.datos ?? {}} onChange={(d) => setLeg(i, { datos: d })} />
              </div>
            )}
          </div>
        ))}
      </div>
      <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: '.5rem' }} onClick={addLeg}>+ Agregar método (multipago)</button>
      {/* Reparto del total por moneda (multipago): cuánto se paga con cada método. */}
      {esMultipago && (
        <div className="card" style={{ margin: '.6rem 0 0', padding: '.55rem .8rem', borderColor: hayMontos ? (repartoOk ? 'var(--success)' : 'var(--danger)') : 'var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '.86rem', gap: '.5rem', flexWrap: 'wrap' }}>
            <span className="muted">Reparto por moneda (opcional)</span>
            <strong className="mono" style={{ color: hayMontos ? (repartoOk ? 'var(--success)' : 'var(--danger)') : undefined }}>
              {mm(sumMontos)} / {mm(aPagarCompras)}
            </strong>
          </div>
          <small className="muted" style={{ display: 'block', marginTop: '.3rem' }}>
            {!hayMontos
              ? `Deja los montos en 0 y Tesorería define cuánto va por cada uno, o indica aquí cuánto pagar por cada método (en ${simboloMoneda}).`
              : repartoOk
              ? '✓ El reparto suma el total. Tesorería verá cuánto pagar por cada moneda.'
              : <span style={{ color: 'var(--danger)' }}>⚠ Los montos deben sumar lo que se paga ({mm(aPagarCompras)}).</span>}
          </small>
        </div>
      )}
      {esContraEntrega && (
        <label className="card" style={{ display: 'flex', alignItems: 'flex-start', gap: '.5rem', marginTop: '.6rem', padding: '.55rem .7rem', cursor: 'pointer', borderColor: notaEntrega ? 'var(--success)' : 'var(--warning)' }}>
          <input type="checkbox" checked={notaEntrega} onChange={(e) => setNotaEntrega(e.target.checked)} style={{ marginTop: '.2rem' }} />
          <span style={{ fontSize: '.86rem' }}>
            <strong>Confirmo que la mercancía se recibió y verificó contra lo solicitado. Recién entonces se paga (contra entrega).</strong>
          </span>
        </label>
      )}
      <small className="muted" style={{ display: 'block', marginTop: '.4rem' }}>
        Si el método es <strong>en efectivo</strong> (divisas o Bs), en Tesorería <strong>no se exigirá comprobante</strong>.
      </small>
      {tablaIslrPago && <TablaIslrModal onClose={() => setTablaIslrPago(false)} />}
</Modal>
  );
}

/* ─────────────────────────────────────────────
   Recepción parcial: confirma cuánto entró por ítem (≤ pedido) + nota
   ───────────────────────────────────────────── */
function RecepcionParcialModal({
  orden,
  productos,
  onClose,
  onConfirm,
}: {
  orden: Orden;
  productos: Producto[];
  onClose: () => void;
  onConfirm: (
    recepciones: RecepcionRenglon[],
    nota: string | null,
    almacenDestino: string,
    despieces: DespiecePorItem[],
  ) => Promise<void> | void;
}) {
  const [recs, setRecs] = useState<Record<string, string>>(() => {
    const m: Record<string, string> = {};
    orden.items.forEach((it) => { m[it.sku] = String(it.cantidad); });
    return m;
  });
  // Despiece por ítem de res en canal (solo los que lo son). Ver `despieceRes.ts`.
  const [despieces, setDespieces] = useState<Record<string, EstadoDespiece>>(() => {
    const m: Record<string, EstadoDespiece> = {};
    orden.items.forEach((it) => { if (esResEnCanal(it.nombre)) m[it.sku] = despieceInicial(); });
    return m;
  });
  const [nota, setNota] = useState('');
  const { marcas, cambiar: cambiarMarca } = useMarcasRecibidas(orden.items);
  // Inventario único: la mercancía recibida entra siempre al Inventario General ('General' en BD).
  const almacen = 'General';
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setRec(sku: string, cantPedida: number, v: string) {
    const n = Number(v);
    if (Number.isFinite(n) && n > cantPedida) { setRecs((r) => ({ ...r, [sku]: String(cantPedida) })); return; }
    setRecs((r) => ({ ...r, [sku]: v }));
  }

  const recibidoTotal = orden.items.reduce((a, it) => a + (Number(recs[it.sku]) || 0) * Number(it.precio), 0);
  const hayDiferencia = orden.items.some((it) => (Number(recs[it.sku]) || 0) < Number(it.cantidad));

  // Reses en canal que hay que despiezar en ESTA recepción: las que llegaron con
  // kilos y van a entrar al inventario. Una orden marcada «no ingresa al
  // inventario» no despieza nada: no hay stock que transformar.
  const mueveStock = orden.tipo !== 'servicio' && orden.afecta_inventario !== false;
  const reses = mueveStock
    ? orden.items.filter((it) => esResEnCanal(it.nombre) && !!it.productoId && (Number(recs[it.sku]) || 0) > 0)
    : [];
  const despiecesListos: DespiecePorItem[] = reses.map((it) => ({
    sku: it.sku,
    cortes: cortesListos(despieces[it.sku]?.cortes ?? []),
    merma: Number(despieces[it.sku]?.merma) || 0,
  }));

  async function handleConfirm() {
    setError(null);
    const recepciones: RecepcionRenglon[] = orden.items.map((it) => ({
      sku: it.sku, cantidad_recibida: Number(recs[it.sku]) || 0,
      ...(orden.tipo === 'servicio' ? {} : { marca: marcas[it.sku]?.marca ?? null, modelo: marcas[it.sku]?.modelo ?? null }),
    }));
    if (recepciones.every((r) => r.cantidad_recibida <= 0) && (orden.tipo === 'servicio' || !nota.trim())) { setError(orden.tipo === 'servicio' ? 'Indica al menos una cantidad recibida.' : 'Indica el motivo por el que no llegó ningún producto.'); return; }
    if (hayDiferencia && !nota.trim()) { setError('Recibiste menos de lo pedido: indica una nota explicando la diferencia.'); return; }
    // El despiece se revisa aquí también (no solo en el servidor) para que el aviso
    // salga al lado de la tabla de cortes y no como un error suelto al final.
    for (const it of reses) {
      const d = despiecesListos.find((x) => x.sku === it.sku)!;
      const problemas = erroresDespiece({
        kgCanal: Number(recs[it.sku]) || 0, precioCanal: Number(it.precio) || 0,
        cortes: d.cortes, merma: d.merma,
      });
      if (problemas.length) { setError(`${it.nombre}: ${problemas[0]}`); return; }
    }
    setSaving(true);
    try { await onConfirm(recepciones, nota.trim() || null, almacen, despiecesListos); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo confirmar'); setSaving(false); }
  }

  return (
    <Modal
      title={`Confirmar recepción · ${orden.oc_codigo ?? orden.codigo}`}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="btn btn-primary" onClick={handleConfirm} disabled={saving}>
            {saving ? 'Confirmando…' : '📦 Confirmar recepción'}
          </button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0, fontSize: '.88rem' }}>
        Confirma cuánto entró realmente al almacén por ítem. Solo lo recibido se suma al inventario.
        Si llegó menos de lo pedido, deja una <strong>nota</strong>. Al confirmar se generan automáticamente el reintegro pendiente y una solicitud para cotizar las cantidades faltantes, vinculados a esta OC.
      </p>
      {orden.afecta_inventario === false && (
        <div className="card" style={{ borderColor: 'var(--warning, #f59e0b)', marginBottom: '.75rem' }}>
          <small>⚠ Esta orden está marcada <strong>«no ingresa al inventario»</strong> (la mercancía ya se cargó a mano). Al confirmar, la recepción <strong>se registra pero NO aumenta el stock</strong>.</small>
        </div>
      )}
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}><strong>Error:</strong> {error}</div>}

      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead><tr><th>SKU</th><th>Producto</th><th style={{ textAlign: 'right' }}>Pedido</th><th style={{ textAlign: 'right' }}>Recibido</th><th style={{ textAlign: 'right' }}>Subtotal</th></tr></thead>
          <tbody>
            {orden.items.map((it) => {
              const rec = Number(recs[it.sku]) || 0;
              const falta = rec < Number(it.cantidad);
              return (
                <tr key={it.sku}>
                  <td className="mono">{skuVisible(it.sku)}</td>
                  <td>
                    {it.nombre}
                    {orden.tipo !== 'servicio' && <MarcaRecibidaCampos item={it} valor={marcas[it.sku] ?? { marca: '', modelo: '' }} onChange={(v) => cambiarMarca(it.sku, v)} />}
                  </td>
                  <td className="mono" style={{ textAlign: 'right' }}>{num(it.cantidad)} {it.unidad ?? ''}</td>
                  <td style={{ textAlign: 'right' }}>
                    <input className="input mono" type="number" min={0} max={it.cantidad} step="any"
                      value={recs[it.sku]} onChange={(e) => setRec(it.sku, Number(it.cantidad), e.target.value)}
                      style={{ width: 90, textAlign: 'right', borderColor: falta ? 'var(--warning)' : undefined }} />
                    {/* Presentación de compra: al inventario entra en la unidad de uso. */}
                    {rotuloConversion(it, rec) && (
                      <div className="muted mono" style={{ fontSize: '.72rem', marginTop: '.15rem' }} title="Lo que entra al inventario">
                        → {rotuloConversion(it, rec)}
                      </div>
                    )}
                  </td>
                  <td className="mono" style={{ textAlign: 'right' }}>{money(rec * Number(it.precio))}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr><td colSpan={4} style={{ textAlign: 'right', fontWeight: 600 }}>Total recibido</td><td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(recibidoTotal)}</td></tr>
          </tfoot>
        </table>
      </div>

      {reses.map((it) => (
        <DespieceResBloque
          key={it.sku}
          item={it}
          kgRecibidos={Number(recs[it.sku]) || 0}
          productos={productos}
          valor={despieces[it.sku] ?? despieceInicial()}
          onChange={(v) => setDespieces((d) => ({ ...d, [it.sku]: v }))}
        />
      ))}

      <div className="form-row" style={{ marginTop: '.5rem' }}>
        <label>Destino</label>
        <input className="input" value="Inventario General" disabled readOnly />
        <small className="muted">La mercancía entra al Inventario General y queda en la trazabilidad final.</small>
      </div>

      <div className="form-row" style={{ marginTop: '.5rem' }}>
        <label>Nota de recepción {hayDiferencia && <span style={{ color: 'var(--warning)' }}>(obligatoria · llegó menos de lo pedido)</span>}</label>
        <textarea className="input" rows={2} name="recep-nota" defaultValue={nota} onChange={(e) => setNota(e.target.value)}
          placeholder="Diferencias, faltantes, observaciones de la recepción…" />
      </div>
      {orden.condiciones_pago === 'contra_entrega' && (
        <small className="muted" style={{ display: 'block' }}>
          Contra entrega: luego se indicará el método para pagar <strong>{money(recibidoTotal)}</strong> (lo recibido) en Tesorería.
        </small>
      )}
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Abonos de crédito: traza + nuevo abono (egreso real de caja)
   ───────────────────────────────────────────── */
function AbonosModal({
  orden,
  onEditarCredito,
  onClose,
}: {
  orden: Orden;
  onEditarCredito?: () => void;
  onClose: () => void;
}) {
  const [abonos, setAbonos] = useState<AbonoCredito[]>([]);
  const [cajas, setCajas] = useState<Caja[]>([]);
  const [loading, setLoading] = useState(true);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const [ab, cj] = await Promise.all([
        listAbonos(orden.id),
        listCajasActivas().catch(() => [] as Caja[]),
      ]);
      setAbonos(ab); setCajas(cj);
    } finally { setLoading(false); }
  }, [orden.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const abonado = Number(orden.abonado_total) || abonos.reduce((a, b) => a + Number(b.monto), 0);
  const saldo = Math.round((Number(orden.total) - abonado) * 100) / 100;

  return (
    <Modal title={`Crédito · OC ${orden.oc_codigo ?? orden.codigo}`} size="lg" onClose={onClose}
      footer={<button className="btn btn-ghost" onClick={onClose}>Cerrar</button>}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.6rem', marginBottom: '.75rem' }}>
        <div className="card" style={{ margin: 0, padding: '.6rem .85rem' }}>
          <div className="muted" style={{ fontSize: '.7rem' }}>TOTAL</div>
          <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700 }}>{montoMoneda(orden.total, orden.total_moneda)}</div>
        </div>
        <div className="card" style={{ margin: 0, padding: '.6rem .85rem' }}>
          <div className="muted" style={{ fontSize: '.7rem' }}>ABONADO</div>
          <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--primary-3)' }}>{montoMoneda(abonado, orden.total_moneda)}</div>
        </div>
        <div className="card" style={{ margin: 0, padding: '.6rem .85rem' }}>
          <div className="muted" style={{ fontSize: '.7rem' }}>SALDO</div>
          <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700, color: saldo > 0 ? 'var(--warning)' : 'var(--success)' }}>{montoMoneda(saldo, orden.total_moneda)}</div>
        </div>
      </div>

      {/* Condición de crédito y fecha de vigencia con botón de editar */}
      <div className="card" style={{ padding: '.65rem .8rem', marginBottom: '.75rem', background: 'rgba(245, 177, 51, 0.05)', borderColor: 'rgba(245, 177, 51, 0.4)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
          <div>
            <div style={{ fontSize: '.75rem', fontWeight: 700 }} className="muted">CONDICIÓN DE CRÉDITO Y FECHA VIGENTE</div>
            <div style={{ marginTop: '.2rem' }}>
              <BadgesCondicionCredito fuente={orden} />
            </div>
          </div>
          {onEditarCredito && (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={onEditarCredito}
              title="Modificar los días o la fecha vigente de vencimiento"
            >
              ✎ Editar fecha vigente
            </button>
          )}
        </div>
      </div>

      {/* Los abonos se registran en Tesorería; aquí es solo consulta. */}
      <div className="card" style={{ padding: '.65rem .8rem', marginBottom: '.75rem', borderColor: saldo <= 0 ? 'var(--success)' : 'var(--brand, #ff8a00)' }}>
        <small style={{ fontSize: '.84rem' }}>
          {saldo <= 0
            ? <>✅ <strong>Crédito pagado en su totalidad.</strong> Desde el detalle de la orden puedes enviarla a <strong>Pendiente por recepción</strong> o finalizarla si ya llegó.</>
            : <>💳 Los <strong>abonos se registran en Tesorería</strong> → <strong>Cuentas por pagar (créditos)</strong>. Aquí ves el historial.</>}
        </small>
      </div>

      {/* Traza de abonos */}
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.82rem' }}>
          <thead><tr><th>Fecha</th><th style={{ textAlign: 'right' }}>Monto</th><th>Caja</th><th style={{ textAlign: 'right' }}>Saldo</th><th>Nota</th></tr></thead>
          <tbody>
            {loading ? (
              <CargaFilas columnas={5} etiqueta={"Cargando…"} />
            ) : !abonos.length ? (
              <tr><td colSpan={5}><EmptyState message="Sin abonos todavía." icon="💵" /></td></tr>
            ) : abonos.map((b) => (
              <tr key={b.id}>
                <td className="muted" style={{ fontSize: '.78rem' }}>{dateTime(b.at)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(Number(b.monto))} {b.moneda}</td>
                <td>{cajas.find((c) => c.id === b.caja_id)?.nombre ?? '—'}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{b.saldo_restante != null ? money(Number(b.saldo_restante)) : '—'}</td>
                <td className="muted" style={{ fontSize: '.78rem' }}>{b.nota || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Sub-componente: tabla (vista Lista)
   ───────────────────────────────────────────── */
interface OrdenesTableProps {
  ordenes: Orden[];
  proveedorMap: Map<string, Proveedor>;
  /** Aprobar la Solicitud de Pedido (pendiente → aprobada): Compras (analista/admin). */
  canApproveSolicitud: boolean;
  onView: (id: string) => void;
  onApprove: (o: Orden) => void;
  noLeidos?: Map<string, number>;
}
function OrdenesTable({ ordenes, proveedorMap, canApproveSolicitud, onView, onApprove, noLeidos }: OrdenesTableProps) {
  if (!ordenes.length) {
    return (
      <div className="card">
        <EmptyState message="Sin órdenes que coincidan." icon="✉" />
      </div>
    );
  }
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Código</th>
            <th>Proveedor</th>
            <th>Solicitante</th>
            <th style={{ textAlign: 'right' }}>Ítems</th>
            <th style={{ textAlign: 'right' }}>Total</th>
            <th>Estado</th>
            <th>Fecha</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {ordenes.map((o) => {
            const prov = o.proveedor_id ? proveedorMap.get(o.proveedor_id) : undefined;
            const canApprove = canApproveSolicitud && o.estado === 'pendiente';
            const cambios = (o.historial ?? []).filter((h) => esCambioProveedor(h as { evento: string; cambioProveedor?: boolean })).length;
            return (
              <tr key={o.id} className="row-selectable" style={{ cursor: 'pointer' }} onClick={() => onView(o.id)} title="Ver detalle">
                <td className="mono">
                  {o.codigo}
                  {o.tipo === 'servicio' && (
                    <span className="badge" style={{ marginLeft: '.4rem', background: '#0ea5e9', color: '#fff', fontSize: '.62rem', fontWeight: 700, padding: '.05rem .35rem' }} title="Solicitud / Control de Servicio">🔧</span>
                  )}
                  {!!noLeidos?.get(o.id) && (
                    <span className="badge" style={{ marginLeft: '.4rem', background: 'var(--brand, #ff8a00)', color: '#111', fontSize: '.62rem', fontWeight: 700, padding: '.05rem .35rem' }} title="Mensajes sin leer en la conversación">💬 {noLeidos.get(o.id)}</span>
                  )}
                </td>
                <td>
                  <div>{prov?.razon_social ?? '—'}</div>
                  {cambios > 0 && (
                    <div className="muted" style={{ fontSize: '.72rem' }}>
                      ↻ {cambios} cambio(s) de proveedor
                    </div>
                  )}
                </td>
                <td>
                  <div>{o.solicitante ?? '—'}</div>
                </td>
                <td className="mono" style={{ textAlign: 'right' }}>{o.items.length}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{montoMoneda(o.total, o.total_moneda)}</td>
                <td>
                  <StatusBadge estado={o.estado} />
                  {ocEnRetencion(o) && (() => {
                    const est = estadoRetencionSoloOrden(o);
                    const b = badgeEstadoRetencion(est);
                    return <div style={{ marginTop: '.25rem', display: 'flex', gap: '.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
                      <span className={b.className} title={b.tooltip} style={{ fontSize: '.62rem', padding: '.05rem .35rem' }}>{b.label}</span>
                      <span className="muted" style={{ fontSize: '.62rem' }}>{textoPago(est)}</span>
                    </div>;
                  })()}
                </td>
                <td className="muted" style={{ fontSize: '.82rem' }}>{dateTime(o.created_at)}</td>
                <td className="actions" onClick={(e) => e.stopPropagation()}>
                  <button className="btn btn-sm btn-ghost" onClick={() => onView(o.id)}>Ver</button>
                  {canApprove && (
                    <button className="btn btn-sm btn-success" onClick={() => onApprove(o)}>Aprobar</button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Sub-componente: Kanban
   ───────────────────────────────────────────── */
interface KanbanBoardProps {
  ordenes: Orden[];
  proveedorMap: Map<string, Proveedor>;
  cols: KanbanCol[];
  onOpen: (id: string) => void;
  noLeidos?: Map<string, number>;
  analistaOferta?: Map<string, string>;
  onConfirmarRetiro?: (o: Orden) => void;
  /** 27/11/2026: volver a abrir el WhatsApp de una OC con el retiro ya confirmado. */
  onVerWhatsappRetiro?: (o: Orden) => void;
  confirmandoRetiro?: string | null;
}

// Máximo de tarjetas visibles por columna del Kanban (salvo columnas `sinLimite`).
// El resto de las órdenes sigue disponible en el Histórico.
const KANBAN_MAX_POR_COL = 10;
function KanbanBoard({ ordenes, proveedorMap, cols, onOpen, noLeidos, analistaOferta, onConfirmarRetiro, onVerWhatsappRetiro, confirmandoRetiro }: KanbanBoardProps) {
  const esMovil = useEsMovil();
  const [colMovil, setColMovil] = useState<ColKey | ''>('');
  const byState = useMemo(() => {
    const map = new Map<ColKey, Orden[]>();
    cols.forEach((c) => map.set(c.key, []));
    // 06/11/2026: la OC pagada que espera la confirmación del retiro va a «Pendientes por recibir»;
    // la de «proveedor desistió» (sin columna propia en Compras) a «Pendiente (cargar ofertas)».
    const colDe = (o: Orden): ColKey => {
      if (map.has(COL_POR_RETIRAR) && enPendientePorRecibir(o)) return COL_POR_RETIRAR;
      if (o.estado === 'pagada' && o.recibida_en && !map.has('pagada') && map.has('recibida')) return 'recibida';
      if (o.estado === 'desistida_proveedor' && !map.has('desistida_proveedor') && map.has('aprobada')) return 'aprobada';
      return o.estado;
    };
    ordenes.forEach((o) => {
      const list = map.get(colDe(o));
      if (list) list.push(o);
    });
    return map;
  }, [ordenes, cols]);

  const colActiva = (colMovil && cols.some((c) => c.key === colMovil)) ? colMovil : (cols[0]?.key ?? '');
  const colsVisibles = esMovil ? cols.filter((c) => c.key === colActiva) : cols;

  return (
    <>
      {esMovil && cols.length > 1 && (
        <div className="view-toggle" role="tablist" aria-label="Fases del tablero" style={{ marginBottom: '.65rem' }}>
          {cols.map((col) => {
            const cnt = (byState.get(col.key) ?? []).length;
            return (
              <button
                key={col.key}
                type="button"
                role="tab"
                aria-selected={col.key === colActiva}
                className={col.key === colActiva ? 'active' : ''}
                onClick={() => setColMovil(col.key)}
              >
                {col.label} ({cnt})
              </button>
            );
          })}
        </div>
      )}
    <div className="kanban">
      {colsVisibles.map((col) => {
        const items = byState.get(col.key) ?? [];
        // Las 10 más recientes (orden por created_at desc); el resto va al Histórico.
        // Las columnas de cola activa (`sinLimite`) se muestran completas.
        const visibles = col.sinLimite ? items : items.slice(0, KANBAN_MAX_POR_COL);
        const ocultas = items.length - visibles.length;
        return (
          <div className="kanban-col" data-state={col.key} key={col.key}>
            <div className="kanban-col-head">
              <span className="title">{col.label}</span>
              <span className="count">{items.length}</span>
            </div>
            <div className="kanban-col-body">
              {items.length === 0 ? (
                <div className="kanban-empty">Sin órdenes</div>
              ) : (
                <>
                  {visibles.map((o) => (
                    <KanbanCard
                      key={o.id}
                      orden={o}
                      proveedor={o.proveedor_id ? proveedorMap.get(o.proveedor_id) ?? null : null}
                      onOpen={onOpen}
                      noLeidos={noLeidos?.get(o.id) ?? 0}
                      analista={o.oc_creada_por || o.aprobada_por || analistaOferta?.get(o.id) || null}
                      onConfirmarRetiro={onConfirmarRetiro}
                      onVerWhatsappRetiro={onVerWhatsappRetiro}
                      confirmandoRetiro={confirmandoRetiro === o.id}
          />
                  ))}
                  {ocultas > 0 && (
                    <Link to="/app/pedidos/historico" className="kanban-mas" title="Ver el resto en el Histórico"
                      style={{ display: 'block', textAlign: 'center', padding: '.5rem', fontSize: '.78rem', color: 'var(--brand, #ff8a00)', textDecoration: 'none', fontWeight: 600 }}>
                      + {ocultas} más en el Histórico →
                    </Link>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
    </>
  );
}

const KanbanCard = memo(function KanbanCard({
  orden,
  proveedor,
  onOpen,
  noLeidos = 0,
  analista = null,
  onConfirmarRetiro,
  onVerWhatsappRetiro,
  confirmandoRetiro = false,
}: {
  orden: Orden;
  proveedor: Proveedor | null;
  onOpen: (id: string) => void;
  noLeidos?: number;
  /** Correo del analista que trabaja la solicitud. */
  analista?: string | null;
  /** 07/11/2026: confirmar el retiro desde la tarjeta (solo Compras). */
  onConfirmarRetiro?: (o: Orden) => void;
  /** 27/11/2026: reabrir el WhatsApp del retiro ya confirmado. */
  onVerWhatsappRetiro?: (o: Orden) => void;
  confirmandoRetiro?: boolean;
}) {
  const changes = (orden.historial ?? []).filter((h) => esCambioProveedor(h as { evento: string; cambioProveedor?: boolean })).length;
  // Crédito pagado en su totalidad (cuenta abierta saldada) → tarjeta resaltada.
  const creditoPagado = orden.estado === 'cuenta_abierta' && (Number(orden.abonado_total) || 0) >= Number(orden.total) - 0.01;
  return (
    <div
      className="kanban-card"
      tabIndex={0}
      onClick={() => onOpen(orden.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen(orden.id);
      }}
      style={
        orden.urgente
          ? { borderColor: 'var(--danger)', boxShadow: '0 0 0 1px var(--danger)' }
          : creditoPagado
            ? { borderColor: 'var(--success)', boxShadow: '0 0 0 1px var(--success)' }
            : undefined
      }
    >
      <div className="code" style={{ display: 'flex', alignItems: 'center', gap: '.35rem', flexWrap: 'wrap' }}>
        <span>{orden.codigo}</span>
        {orden.oc_codigo?.trim() && orden.oc_codigo.trim() !== orden.codigo.trim() && (
          <span className="badge" title="Código de orden de compra">{orden.oc_codigo.trim()}</span>
        )}
        {orden.tipo === 'servicio' && (
          <span className="badge" style={{ marginLeft: '.4rem', background: '#0ea5e9', color: '#fff', fontSize: '.6rem', padding: '.05rem .35rem', fontWeight: 700 }}>🔧 Servicio</span>
        )}
        {orden.urgente && (
          <span className="badge" style={{ marginLeft: '.4rem', background: 'var(--danger)', color: '#fff', fontSize: '.6rem', padding: '.05rem .35rem', fontWeight: 700 }}>🚨 URGENTE</span>
        )}
        {noLeidos > 0 && (
          <span className="badge" style={{ marginLeft: '.4rem', background: 'var(--brand, #ff8a00)', color: '#111', fontSize: '.6rem', padding: '.05rem .35rem', fontWeight: 700 }} title="Mensajes sin leer en la conversación">💬 {noLeidos}</span>
        )}
      </div>
      <div className="prov">
        {proveedor?.razon_social
          ?? (orden.solicitante ? `Solicita: ${orden.solicitante}` : 'Sin proveedor asignado')}
      </div>
      <div className="meta">
        <span>{orden.items.length} ítem{orden.items.length !== 1 ? 's' : ''}</span>
        {(orden.items_no_cotizados?.length ?? 0) > 0 && <PendientesCotizar origenId={orden.id} compacto />}
        {(orden.condiciones_pago === 'credito' || orden.estado === 'cuenta_abierta') && (
          <BadgesCondicionCredito fuente={orden} compact />
        )}
        {creditoPagado && (
          <span className="badge success" style={{ fontSize: '.62rem', padding: '.05rem .35rem' }}>
            ✓ Pagado · {orden.recibida_en ? 'finalizar' : 'a recepción'}
          </span>
        )}
        {changes > 0 && (
          <span className="badge warning" style={{ fontSize: '.65rem', padding: '.05rem .35rem' }}>
            ↻ {changes}
          </span>
        )}
        {ocEnRetencion(orden) && (() => {
          const est = estadoRetencionSoloOrden(orden);
          const b = badgeEstadoRetencion(est);
          return (<>
            <span className={b.className} title={b.tooltip} style={{ fontSize: '.62rem', padding: '.05rem .35rem' }}>{b.label}</span>
            <span className="muted" style={{ fontSize: '.62rem' }}>{textoPago(est)}</span>
          </>);
        })()}
      </div>
      <div className="meta" style={{ fontSize: '.72rem', marginTop: '.15rem' }} title="Solicitante y fecha de creación">
        <span>👤 <Quien nombre={orden.solicitante} correo={orden.solicitante_email} vacio="—" /></span>
        <span className="muted">· {dateTime(orden.created_at)}</span>
      </div>
      {/* 05/11/2026: el analista que trabaja la solicitud (quien creó la OC o, antes, quien la
          aprobó para cotizar; la misma regla que usa Delivery). En Compras y en Servicios. */}
      {analista && (
        <div className="meta" style={{ fontSize: '.72rem', marginTop: '.1rem' }} title="Analista que trabaja la solicitud">
          <span>🧑‍💼 Analista: <strong><Quien correo={analista} vacio="—" /></strong></span>
        </div>
      )}
      {esperaRetiro(orden) && (
        <div className="meta" style={{ fontSize: '.72rem', marginTop: '.1rem' }} title="Pagada: falta que Compras confirme el retiro para que le llegue al delivery">
          <span className="badge warning">📦 Confirmar retiro · {etiquetaModalidadEntrega(orden.modalidad_entrega)}</span>
          {onConfirmarRetiro && (
            <button type="button" className="btn btn-sm btn-primary" style={{ marginTop: '.35rem', width: '100%' }} disabled={confirmandoRetiro}
              title={orden.modalidad_entrega ? 'Confirmar el retiro: le llega al delivery / carga pesada' : 'Elige cómo se retira en el detalle'}
              onClick={(e) => { e.stopPropagation(); onConfirmarRetiro(orden); }}>
              {confirmandoRetiro ? 'Confirmando…' : orden.modalidad_entrega ? `✓ Confirmar retiro (${etiquetaModalidadEntrega(orden.modalidad_entrega)})` : '✓ Confirmar retiro…'}
            </button>
          )}
        </div>
      )}
      {orden.estado === 'pagada' && !orden.recibida_en && orden.retiro_confirmado_en && (
        <div className="meta" style={{ fontSize: '.72rem', marginTop: '.1rem' }} title="Retiro confirmado por Compras: esperando que llegue al almacén">
          <span className="badge">✅ Retiro confirmado · {etiquetaModalidadEntrega(orden.modalidad_entrega)}</span>
          {onVerWhatsappRetiro && (
            <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: '.35rem', width: '100%' }}
              title="Abrir el mensaje de WhatsApp del retiro confirmado para copiar o compartir"
              onClick={(e) => { e.stopPropagation(); onVerWhatsappRetiro(orden); }}>
              💬 Ver msj de WhatsApp
            </button>
          )}
        </div>
      )}
      <div className="foot">
        <span className="total">{montoMoneda(orden.total, orden.total_moneda)}</span>
        <span className="when" title={dateTime(orden.created_at)}>{relTime(orden.created_at)}</span>
      </div>
      {orden.proveedor_id && (() => {
        const modInfo = obtenerInfoModalidadPago(orden);
        return (
          <div style={{ marginTop: '.25rem', display: 'flex', flexDirection: 'column', gap: '.1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.3rem', flexWrap: 'wrap' }}>
              {modInfo.esDivisa ? (
                <span className="badge" style={{ background: 'rgba(34, 197, 94, 0.15)', color: '#22c55e', border: '1px solid rgba(34, 197, 94, 0.3)', fontSize: '.64rem', padding: '.05rem .35rem', fontWeight: 700 }}>
                  💵 Pago en $ (Divisa)
                </span>
              ) : (
                <span className="badge" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6', border: '1px solid rgba(59, 130, 246, 0.3)', fontSize: '.64rem', padding: '.05rem .35rem', fontWeight: 700 }}>
                  🏦 Pago en Bs (BCV)
                </span>
              )}
              {orden.estado === 'cuenta_abierta' && Array.isArray(orden.metodo_pago) && orden.metodo_pago.length > 0 && (
                <span className="badge" style={{ background: 'rgba(139, 92, 246, 0.16)', color: '#c4b5fd', border: '1px solid rgba(139, 92, 246, 0.35)', fontSize: '.64rem', padding: '.05rem .35rem', fontWeight: 700 }}>
                  💳 {orden.metodo_pago.map((m) => labelMetodoPago(m.metodo)).join(' + ')}
                </span>
              )}
            </div>
            {modInfo.esDivisa && modInfo.precioBcv != null && modInfo.precioBcv > Number(orden.total) && (
              <div className="muted" style={{ fontSize: '.68rem', lineHeight: 1.25 }} title="Cotización original a tasa BCV vs pago en divisa">
                Cotiz. BCV: <span className="mono">{montoMoneda(modInfo.precioBcv, orden.total_moneda)}</span> → en $: <strong style={{ color: '#22c55e' }}>{montoMoneda(orden.total, orden.total_moneda)}</strong>
                {modInfo.ahorro != null && modInfo.ahorro > 0 && <span style={{ color: 'var(--success, #22c55e)', marginLeft: '.2rem' }}>(-{montoMoneda(modInfo.ahorro, orden.total_moneda)})</span>}
              </div>
            )}
            {!modInfo.esDivisa && modInfo.precioDivisa != null && modInfo.precioDivisa < Number(orden.total) && (
              <div className="muted" style={{ fontSize: '.68rem', lineHeight: 1.25 }} title="Opción en divisa si se paga en efectivo/divisa">
                Opción en $: <span className="mono">{montoMoneda(modInfo.precioDivisa, orden.total_moneda)}</span>
              </div>
            )}
          </div>
        );
      })()}
      {orden.iva_aplicado && (Number(orden.iva_monto) || 0) > 0 && (
        <div className="muted mono" style={{ fontSize: '.7rem', marginTop: '.15rem' }} title="El total ya incluye el IVA">
          incl. IVA{Number(orden.iva_pct) > 0 ? ` ${Number(orden.iva_pct).toLocaleString('es-VE', { maximumFractionDigits: 2 })}%` : ''} · {montoMoneda(Number(orden.iva_monto), orden.total_moneda)}
        </div>
      )}
      {(() => {
        // 11/11/2026: retención de Compras «ANTES de pagar» → Tesorería paga el neto.
        if (orden.estado !== 'confirmada_metodo' && orden.estado !== 'oc_aprobada') return null;
        const ret = retencionAntesDePagar(orden as Orden & CamposRetencionesCompras, Number(orden.total) || 0);
        if (ret <= 0) return null;
        return (
          <div className="mono" style={{ fontSize: '.72rem', marginTop: '.15rem', textAlign: 'right' }} title="Retención ANTES de pagar: Tesorería paga el neto">
            <span className="muted">ret. −{montoMoneda(ret, orden.total_moneda)} · </span>
            <strong style={{ color: 'var(--success, #22c55e)' }}>neto {montoMoneda(Math.round(((Number(orden.total) || 0) - ret) * 100) / 100, orden.total_moneda)}</strong>
          </div>
        );
      })()}
      {orden.tipo === 'servicio' && (Number(orden.anticipo_monto) || 0) > 0 && orden.estado !== 'finalizada' && (
        <div className="muted mono" style={{ fontSize: '.7rem', marginTop: '.2rem', textAlign: 'right' }}>
          💵 anticipo −{montoMoneda(Number(orden.abonado_total) || 0, orden.total_moneda)} · <strong style={{ color: 'var(--brand, #ff8a00)' }}>pendiente {montoMoneda(Math.max(0, (Number(orden.total) || 0) - (Number(orden.abonado_total) || 0)), orden.total_moneda)}</strong>
        </div>
      )}
      {orden.estado === 'cuenta_abierta' && (Number(orden.abonado_total) || 0) > 0 && !(orden.tipo === 'servicio' && (Number(orden.anticipo_monto) || 0) > 0) && (
        <div className="muted mono" style={{ fontSize: '.7rem', marginTop: '.2rem', textAlign: 'right' }}>
          💰 abonado −{montoMoneda(Number(orden.abonado_total) || 0, orden.total_moneda)} · <strong style={{ color: 'var(--brand, #ff8a00)' }}>pendiente {montoMoneda(Math.max(0, (Number(orden.total) || 0) - (Number(orden.abonado_total) || 0)), orden.total_moneda)}</strong>
        </div>
      )}
    </div>
  );
});

/* ─────────────────────────────────────────────
   Modal: Detalle de la orden + historial
   ───────────────────────────────────────────── */
interface OrdenDetailModalProps {
  orden: Orden;
  /** Minimiza el detalle a la barra de abajo (máx. 3 pestañas). */
  onMinimizar: () => void;
  proveedor: Proveedor | null;
  proveedorMap: Map<string, Proveedor>;
  personaMap: Map<string, string>;
  /** 27/11/2026: muestra el WhatsApp del retiro recién confirmado. */
  onRetiroWhatsapp: (texto: string) => void;
  isAdmin: boolean;
  canManageProcurement: boolean;
  /** true cuando se abre desde la pestaña Órdenes de Compra (allí se gestionan ofertas/proveedor). */
  enOc: boolean;
  actorEmail: string;
  onClose: () => void;
  onApprove: () => void;
  onConfirmOc: () => void;
  onEnviarPagar: () => void;
  onReabrirCancelada: () => void;
  onCancel: () => void;
  onDesistir: () => void;
  onReceive: () => void;
  onAbono: () => void;
  onEnviarRecepcion: () => void;
  onFinalizar: () => void;
  onSeePriceHistory: (sku: string, nombre: string) => void;
  onAddOffer: () => void;
  onEditarOferta: (o: OfertaProveedor) => void;
  onAcceptedOffer: () => void;
  onEditarOrden: () => void;
  onEditarCredito?: () => void;
  offersReloadKey: number;
  usuarioRole: string | null;
}
function OrdenDetailModal({
  orden: o,
  onMinimizar,
  proveedor,
  proveedorMap,
  personaMap,
  onRetiroWhatsapp,
  isAdmin,
  canManageProcurement,
  enOc,
  actorEmail,
  onClose,
  onApprove,
  onConfirmOc,
  onEnviarPagar,
  onReabrirCancelada,
  onCancel,
  onDesistir,
  onReceive,
  onAbono,
  onEnviarRecepcion,
  onFinalizar,
  onSeePriceHistory,
  onAddOffer,
  onEditarOferta,
  onAcceptedOffer,
  onEditarOrden,
  onEditarCredito,
  offersReloadKey,
  usuarioRole,
}: OrdenDetailModalProps) {
  const conP03 = useP03();
  const isPendiente = o.estado === 'pendiente';
  // Aprobar la Solicitud de Pedido la hace Compras (analista/admin). La firma de
  // la OC (✔ Aprobar OC, más abajo) sí queda reservada al Administrador (isAdmin).
  const canApprove = canManageProcurement && isPendiente;  // Aprobar Solicitud de Pedido (Compras)
  const isOcCreada = o.estado === 'oc_creada';      // oferta elegida, sin confirmar
  const isConfirmadaMetodo = o.estado === 'confirmada_metodo'; // gerente confirmó → falta método de pago
  const isOcAprobada = o.estado === 'oc_aprobada';  // método indicado → Tesorería
  const isPagada = o.estado === 'pagada';
  const isOcEmitida = o.estado === 'oc_emitida';    // legado
  const isRecibida = o.estado === 'recibida';
  const isPorRecibir = o.estado === 'por_recibir';      // contra entrega / crédito saldado
  const isCuentaAbierta = o.estado === 'cuenta_abierta'; // a crédito, abonos abiertos
  const esContraEntrega = o.condiciones_pago === 'contra_entrega';
  // Contra entrega: tras recibir falta indicar método para pagar lo recibido.
  const contraEntregaPorPagar = isRecibida && esContraEntrega && !(o.metodo_pago && o.metodo_pago.length);
  // Contra entrega: ya pagó (tras recibir) → se puede finalizar.
  const contraEntregaFinalizar = isPagada && esContraEntrega && !!o.recibida_en;
  const canCancel = ['revision_almacen', 'pendiente', 'aprobada'].includes(o.estado);
  // Cancelar la OC ya aprobada por el gerente (o con proveedor desistido) antes de
  // pagarla. Pide motivo y queda registrado para el PDF.
  // Ya firmada por el GG (espera método / confirmada pagar): solo quien aprueba OC la cancela.
  const firmadaGG = (ESTADOS_FIRMADOS_GG as readonly string[]).includes(o.estado);
  const canCancelOc =
    (canManageProcurement || puedeAprobarOc(usuarioRole, actorEmail)) &&
    ['oc_creada', 'confirmada_metodo', 'oc_aprobada', 'desistida_proveedor'].includes(o.estado) &&
    puedeCancelarOc(o.estado, usuarioRole, actorEmail);
  const soloAutorizadoCancela = (canManageProcurement || puedeAprobarOc(usuarioRole, actorEmail)) && firmadaGG && !puedeCancelarOc(o.estado, usuarioRole, actorEmail);
  const isCancelada = o.estado === 'cancelada';
  // ¿La orden llegó a etapa de OC? (para ofrecer el PDF de la OC aun cancelada).
  const tuvoOc =
    !!o.oc_codigo ||
    (o.historial ?? []).some((h) =>
      ['oc_creada', 'confirmada_metodo', 'oc_aprobada', 'oferta_aceptada', 'oc_emitida'].includes(h.evento),
    );

  const puedeTrazabilidad = ['recibida', 'finalizada', 'pagada'].includes(o.estado);
  const isFinalizada = o.estado === 'finalizada';
  // Las ofertas (añadir proveedor) se gestionan SOLO desde la pestaña Órdenes de Compra.
  // `reasignada` = SP madre ya repartida: se muestran las N cotizaciones en solo lectura.
  const mostrarOfertas = enOc && ['aprobada', 'desistida_proveedor', 'oc_creada', 'confirmada_metodo', 'oc_aprobada', 'pagada', 'reasignada'].includes(o.estado);
  // Editar la orden: en cualquier etapa hasta indicar el método de pago. Si ya está
  // FIRMADA por el GG (confirmada_metodo), igual se puede modificar, pero al guardar
  // la OC VUELVE A APROBACIÓN del Gerente General. Tras enviarla a pagar, se congela.
  // El Gerente General (quien aprueba OC) también la edita mientras espera SU aprobación,
  // aunque no tenga el permiso de Compras: corrige antes de firmar en vez de devolverla.
  const puedeEditarOc = (canManageProcurement
    && (['revision_almacen', 'pendiente', 'aprobada', 'oc_creada', 'confirmada_metodo', 'cuenta_abierta'] as string[]).includes(o.estado))
    || (isOcCreada && puedeAprobarOc(usuarioRole, actorEmail));

  // Crédito: ¿está totalmente pagado? (los abonos se hacen en Tesorería).
  const creditoSaldadoDet = isCuentaAbierta && (Number(o.abonado_total) || 0) >= Number(o.total) - 0.01;
  // Crédito saldado y ya recibido (entró antes de pagar) → se puede finalizar.
  const creditoFinalizable = creditoSaldadoDet && !!o.recibida_en;

  // Anticipado/contado/crédito finalizan desde 'recibida'. Contra entrega recibe
  // ANTES de pagar, así que NO finaliza en 'recibida' (debe pagar primero) sino en 'pagada'.
  const finalizableRecibida = isRecibida && !esContraEntrega;
  const canFinalizarOrden = (finalizableRecibida || contraEntregaFinalizar || creditoFinalizable) && canManageProcurement;
  const canCerrarSolicitudObrero = finalizableRecibida && usuarioRole === 'obrero';

  const [enviarOpen, setEnviarOpen] = useState(false);
  // 05/11/2026: facturas del proveedor cargadas al recibir (adjuntos «orden_factura»),
  // para descargarlas desde el detalle (sobre todo con la orden finalizada).
  const [facturasProv, setFacturasProv] = useState<AdjuntoDirecto[]>([]);
  const [facturasOpen, setFacturasOpen] = useState(false);
  // 12/11/2026: si el delivery ya cargó fotos, el botón «🧾 Factura» aparece aunque la OC aún no esté recibida.
  const [conFotosDelivery, setConFotosDelivery] = useState(false);
  useEffect(() => {
    let vivo = true;
    ordenTieneFotosDelivery(o.id).then((x) => { if (vivo) setConFotosDelivery(x); }).catch(() => {});
    return () => { vivo = false; };
  }, [o.id, o.estado]);
  useEffect(() => {
    let vivo = true;
    listAdjuntosDirectos('orden_factura', o.id)
      .then((l) => { if (vivo) setFacturasProv(l.filter((a) => a.es_factura !== false)); })
      .catch(() => { if (vivo) setFacturasProv([]); });
    return () => { vivo = false; };
  }, [o.id, o.estado]);
  async function abrirFacturaProv(a: AdjuntoDirecto) {
    try {
      const url = await urlAdjuntoDirecto('orden_factura', a.path);
      previewArchivo(url, a.nombre || (a.path.split('/').pop() ?? 'factura'));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo abrir la factura', 'error');
    }
  }
  // Editar precios / agregar productos a una OC ya «Confirmada pagar» (o esperando método),
  // sin devolverla a aprobación. El total se recalcula y se sincroniza a Tesorería.
  const [editarPreciosOpen, setEditarPreciosOpen] = useState(false);
  const [whatsappPagarOpen, setWhatsappPagarOpen] = useState(false);
  const puedeEditarPreciosPago = canManageProcurement && (isConfirmadaMetodo || isOcAprobada) && Number(o.total) > 0;
  // Reelegir oferta: devuelve la OC (oc_creada) a la etapa de elección para mostrar todas
  // las ofertas de nuevo (re-elegir, editar precios, cargar IVA/IGTF/descuento).
  const [reelegirOpen, setReelegirOpen] = useState(false);
  const [reelegiendo, setReelegiendo] = useState(false);
  // Cancelar/anular una OC ya pagada/contabilizada desde Compras (reintegra caja, revierte inventario y la quita de Conciliación).
  const canCancelarConReintegro =
    (canManageProcurement || puedeAprobarOc(usuarioRole, actorEmail)) &&
    ['pagada', 'por_recibir', 'recibida', 'finalizada', 'cuenta_abierta'].includes(o.estado);
  const [reintegrarOpen, setReintegrarOpen] = useState(false);
  const [reintegrando, setReintegrando] = useState(false);
  const [reelegirTransporteOpen, setReelegirTransporteOpen] = useState(false);
  async function confirmarCancelarConReintegro() {
    setReintegrando(true);
    try {
      await cancelarOcConReintegro(o);
      notify(
        `${o.oc_codigo ?? o.codigo} cancelada y enviada a papelera · se reintegró el dinero a caja, se revirtió inventario y se retiró de Conciliación`,
        'warning',
        { link: '#/app/pedidos' },
      );
      setReintegrarOpen(false);
      onClose();
      await onAcceptedOffer();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cancelar y reintegrar la orden', 'error');
    } finally {
      setReintegrando(false);
    }
  }
  async function reelegirOferta() {
    setReelegiendo(true);
    try {
      // En una OC hija de un reparto, lo que vuelve es la ORDEN PADRE: ahí es donde
      // hay que seguir eligiendo, así que el aviso nombra a la madre y no a la hija.
      const motivo = (isOcAprobada || isConfirmadaMetodo)
        ? 'Reelección de oferta mientras la OC estaba pendiente de pago'
        : undefined;
      const destino = await reabrirEleccionOferta(o, actorEmail || 'sistema', { motivo });
      notify(
        o.op_padre_id
          ? `OC ${o.oc_codigo ?? o.codigo} volvió a la orden ${destino.codigo} · elige de nuevo entre todas las ofertas`
          : `OC ${o.oc_codigo ?? o.codigo} volvió a «aprobada» · puedes añadir más ofertas o reelegir una cotización`,
        'success', { link: '#/app/pedidos' });
      setReelegirOpen(false);
      await onAcceptedOffer();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo reabrir la elección', 'error');
    } finally { setReelegiendo(false); }
  }

  // Marca/desmarca un ítem como "a comprar" en la etapa OP (antes de tener precio).
  // Así una OP con 4 productos puede quedar con solo 2 aprobados para comprar.
  const [togglingSku, setTogglingSku] = useState<string | null>(null);
  async function toggleComprar(sku: string, comprar: boolean) {
    setTogglingSku(sku);
    try {
      await actualizarComprarItems(o, { [sku]: comprar }, actorEmail || 'sistema');
      await onAcceptedOffer(); // refresca la orden en el listado
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo actualizar el ítem', 'error');
    } finally {
      setTogglingSku(null);
    }
  }

  async function handleDownloadPdf() {
    try {
      await descargarTrazabilidadPdf(o.id);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error');
    }
  }
  // Lista de materiales: lo que se necesita, con cantidades y MEDIDAS, para mandar a
  // cotizar. Se genera desde la orden que ya tenemos en pantalla, sin ir a la base.
  async function handleListaMateriales() {
    try {
      await descargarListaMaterialesPdf(o);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar la lista', 'error');
    }
  }
  function handleOcPdf() {
    descargarOrdenCompraPdf(o.id).catch((e) => toast(e instanceof Error ? e.message : 'No se pudo generar', 'error'));
  }
  async function handleComprobante() {
    if (!o.factura_path) return;
    try {
      const url = await urlAdjuntoOc(o.factura_path);
      previewArchivo(url, o.factura_nombre || (o.factura_path.split('/').pop() ?? 'comprobante'));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo abrir el comprobante', 'error');
    }
  }

  const esMovil = useEsMovil();
  // Etiquetas según el tipo: en SERVICIOS hablamos de Solicitud de Servicio (SS) y
  // Control de Servicio (CS), no de Solicitud de Pedido (SP) ni Orden de Compra (OC).
  const esServicioOrd = o.tipo === 'servicio';
  const ocLbl = esServicioOrd ? 'CS' : 'OC';
  const spLbl = esServicioOrd ? 'SS' : 'SP';
  const solicitudLbl = esServicioOrd ? 'Solicitud de Servicio' : 'Solicitud de Pedido';

  const docsMovil: MenuAccionItem[] = [];
  if (isPendiente) docsMovil.push({ id: 'pdf-sp', label: `PDF de la ${spLbl}`, icon: '↓', onClick: () => void handleDownloadPdf() });
  if ((o.items?.length ?? 0) > 0) docsMovil.push({ id: 'lista', label: `Lista ${esServicioOrd ? 'de servicios' : 'de materiales'}`, icon: '↓', onClick: () => void handleListaMateriales() });
  if (puedeTrazabilidad) docsMovil.push({ id: 'traz', label: 'Trazabilidad PDF', icon: '↓', onClick: () => void handleDownloadPdf() });
  if (
    (isCancelada && tuvoOc)
    || o.estado === 'desistida_proveedor'
    || (isOcCreada && canManageProcurement)
    || (isConfirmadaMetodo && canManageProcurement)
    || (isOcAprobada && canManageProcurement)
    || (isCuentaAbierta && canManageProcurement)
    || (isPorRecibir && canManageProcurement)
    || (isPagada && canManageProcurement)
    || (isOcEmitida && canManageProcurement)
  ) {
    docsMovil.push({ id: 'oc-pdf', label: `${ocLbl} PDF`, icon: '↓', onClick: () => void handleOcPdf() });
  }
  if (o.factura_path) docsMovil.push({ id: 'comp-pago', label: 'Comprobante de pago', icon: '↓', onClick: () => void handleComprobante() });
  if (o.recibida_en || o.factura_recepcion_path || facturasProv.length > 0 || conFotosDelivery) {
    docsMovil.push({ id: 'fact-deliv', label: 'Facturas (Delivery/Almacén)', icon: '🧾', onClick: () => setFacturasOpen(true) });
  }
  if (!o.recibida_en) {
    facturasProv.forEach((a, i) => {
      docsMovil.push({ id: `fprov-${a.id}`, label: `Factura proveedor${facturasProv.length > 1 ? ` ${i + 1}` : ''}`, icon: '↓', onClick: () => void abrirFacturaProv(a) });
    });
  }

  const masMovil: MenuAccionItem[] = [];
  if (
    ((isPendiente || o.estado === 'aprobada') && !isOcCreada)
    || (isOcCreada && canManageProcurement && (o.estado === 'oc_creada' || o.estado === 'aprobada'))
    || (isConfirmadaMetodo && canManageProcurement && (o.total ?? 0) > 0)
    || (isOcAprobada && canManageProcurement)
    || (isCuentaAbierta && canManageProcurement)
  ) {
    masMovil.push({ id: 'wsp', label: 'Mensaje WhatsApp', icon: '💬', onClick: () => setWhatsappPagarOpen(true) });
  }
  if (isFinalizada) masMovil.push({ id: 'correo', label: 'Enviar por correo', icon: '📧', onClick: () => setEnviarOpen(true) });
  if (puedeEditarOc) masMovil.push({ id: 'editar', label: isOcCreada ? 'Editar OC (todo)' : isCuentaAbierta ? 'Editar OC' : 'Editar orden', icon: '✎', onClick: onEditarOrden });
  if (isCuentaAbierta && canManageProcurement && onEditarCredito) masMovil.push({ id: 'credito', label: 'Editar crédito / vencimiento', icon: '📅', onClick: onEditarCredito });
  if (puedeEditarPreciosPago) masMovil.push({ id: 'precios', label: 'Editar precios / ítems', icon: '💲', onClick: () => setEditarPreciosOpen(true) });
  if (isCuentaAbierta && canManageProcurement && onAbono) masMovil.push({ id: 'abono', label: 'Ver abonos / crédito', icon: '💳', onClick: onAbono });
  if (isCuentaAbierta && canManageProcurement && !o.recibida_en && !creditoSaldadoDet) masMovil.push({ id: 'rec-cred', label: 'Recibir mercancía (crédito)', icon: '📦', onClick: onReceive });
  if (isConfirmadaMetodo && canManageProcurement && !o.op_padre_id) masMovil.push({ id: 'reelegir', label: 'Reelegir oferta', icon: '🔄', onClick: () => setReelegirOpen(true) });
  if ((o.estado === 'desistida_proveedor' || isOcEmitida) && canManageProcurement) masMovil.push({ id: 'desistir', label: 'Proveedor desistió', icon: '⚠', onClick: onDesistir });
  if (canManageProcurement && isCancelada) masMovil.push({ id: 'reabrir-cancelada', label: 'Reabrir orden', icon: '↺', onClick: onReabrirCancelada });
  if (canCancel) masMovil.push({ id: 'cancelar', label: 'Cancelar orden', icon: '✖', danger: true, onClick: onCancel });
  if (canCancelOc) masMovil.push({ id: 'cancelar-oc', label: `Cancelar ${ocLbl}`, icon: '✖', danger: true, onClick: onCancel });
  if (canCancelarConReintegro) masMovil.push({ id: 'reintegrar', label: `Cancelar ${ocLbl} y reintegrar`, icon: '↩', danger: true, onClick: () => setReintegrarOpen(true) });

  const accionPrincipalMovil = isOcCreada && puedeAprobarOc(usuarioRole, actorEmail) ? (
    <button className="btn btn-sm btn-success" onClick={onConfirmOc}>✔ Aprobar {ocLbl}</button>
  ) : isConfirmadaMetodo && canManageProcurement ? (
    <button className="btn btn-sm btn-primary" onClick={onEnviarPagar}>💳 Indicar pago</button>
  ) : isOcAprobada && canManageProcurement ? (
    <button className="btn btn-sm btn-primary" onClick={onEnviarPagar}>✎ Cambiar pago</button>
  ) : isCuentaAbierta && canManageProcurement && !(o.metodo_pago && o.metodo_pago.length) ? (
    <button className="btn btn-sm btn-primary" onClick={onEnviarPagar}>💳 Indicar pago</button>
  ) : isCuentaAbierta && canManageProcurement && creditoSaldadoDet && !o.recibida_en ? (
    <button className="btn btn-sm btn-primary" onClick={onEnviarRecepcion}>📦 A recepción</button>
  ) : isPorRecibir && canManageProcurement ? (
    <button className="btn btn-sm btn-primary" onClick={onReceive}>📦 Confirmar rec.</button>
  ) : contraEntregaPorPagar && canManageProcurement ? (
    <button className="btn btn-sm btn-primary" onClick={onEnviarPagar}>💳 Indicar pago</button>
  ) : ((isPagada && !o.recibida_en) || isOcEmitida) && canManageProcurement ? (
    <button className="btn btn-sm btn-primary" onClick={onReceive}>Marcar recibida</button>
  ) : canFinalizarOrden ? (
    <button className="btn btn-sm btn-primary" onClick={onFinalizar}>✓ Finalizar</button>
  ) : canCerrarSolicitudObrero ? (
    <button className="btn btn-sm btn-primary" onClick={onFinalizar}>✓ Cerrar sol.</button>
  ) : canApprove ? (
    <button className="btn btn-sm btn-success" onClick={onApprove}>Aprobar</button>
  ) : null;

  const mobileButtons = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: '.4rem' }}>
      <div style={{ display: 'flex', gap: '.35rem', alignItems: 'center' }}>
        <MenuAcciones label="Docs" icon="📄" direccion="up" alinear="left" variant="outline" items={docsMovil} />
        <MenuAcciones label="Más" icon="⋯" direccion="up" alinear="left" variant="outline" items={masMovil} />
      </div>
      <div style={{ display: 'flex', gap: '.35rem', alignItems: 'center' }}>
        {accionPrincipalMovil}
        <button className="btn btn-sm btn-ghost" onClick={onClose}>Cerrar</button>
      </div>
    </div>
  );

  const buttons = (
    <>
      {/* Etapa OP: solo Aprobar / Rechazar Orden de Pedido + PDF de la OP. */}
      {isPendiente && (
        <button className="btn btn-ghost" onClick={handleDownloadPdf} title={`Descargar la ${solicitudLbl} en PDF`}>
          ↓ PDF de la {spLbl}
        </button>
      )}
      {/* Lista para cotizar: disponible en cualquier etapa mientras haya renglones.
          Es el documento util cuando todavia no hay ofertas ni OC. */}
      {(o.items?.length ?? 0) > 0 && (
        <button className="btn btn-ghost" onClick={handleListaMateriales}
          title="Descargar la lista de lo solicitado con cantidades y medidas, con una columna en blanco para que el proveedor cotice">
          ↓ Lista {esServicioOrd ? 'de servicios' : 'de materiales'}
        </button>
      )}
      {(isPendiente || o.estado === 'aprobada') && !isOcCreada && (
        <button
          className="btn btn-ghost"
          onClick={() => setWhatsappPagarOpen(true)}
          title="Mensaje de WhatsApp con formato y emojis para enviar o copiar"
        >
          💬 WhatsApp
        </button>
      )}
      {puedeTrazabilidad && (
        <button className="btn btn-ghost" onClick={handleDownloadPdf} title="Descargar trazabilidad en PDF">
          ↓ Trazabilidad PDF
        </button>
      )}
      {isFinalizada && (
        <button
          className="btn btn-ghost"
          onClick={() => setEnviarOpen(true)}
          title="Enviar la trazabilidad por correo"
        >
          📧 Enviar por correo
        </button>
      )}
      {puedeEditarOc && (
        <button className="btn btn-ghost" onClick={onEditarOrden}
          title={isOcCreada
            ? 'Editar todo lo de la OC antes de aprobarla: unidad solicitante, solicitante, motivo, finalidad, productos (agregar, quitar, cantidades y costos), descuento, IVA, condición de pago, clasificación, urgencia, nota y adjunto. La oferta aceptada se actualiza con los mismos datos y la OC sigue pendiente de aprobación.'
            : isCuentaAbierta
              ? 'Editar la OC (productos, costos, condición de crédito y plazos).'
              : 'Modificar ítems, cantidades, costo de los productos, motivo y finalidad. Si la OC ya estaba firmada (pendiente por método de pago), al guardar vuelve a aprobación del Gerente General.'}>
          {isOcCreada ? '✎ Editar OC (todo)' : isCuentaAbierta ? '✎ Editar OC' : '✎ Editar orden'}
        </button>
      )}
      {isCuentaAbierta && canManageProcurement && onEditarCredito && (
        <button
          className="btn btn-ghost"
          onClick={onEditarCredito}
          title="Editar condición de crédito, plazo y fecha vigente (vencimiento)"
        >
          📅 Editar crédito / fecha vigente
        </button>
      )}
      {canManageProcurement && isCancelada && (
        <button type="button" className="btn btn-primary" onClick={onReabrirCancelada}>↺ Reabrir orden</button>
      )}
      {canCancel && (
        <button className="btn btn-danger" onClick={onCancel}>Cancelar orden</button>
      )}
      {canCancelOc && (
        <button className="btn btn-danger" onClick={onCancel} title={`Cancelar ${esServicioOrd ? 'el Control de Servicio' : 'la OC'} (indicando el motivo, que aparecerá en el PDF)${firmadaGG ? ' · ya aprobada por el GG: decisión de usuario autorizado' : ''}`}>
          ✖ Cancelar {ocLbl}
        </button>
      )}
      {canCancelarConReintegro && (
        <button
          className="btn btn-danger"
          onClick={() => setReintegrarOpen(true)}
          title={`Cancelar ${esServicioOrd ? 'el Control de Servicio' : 'la OC'} ya pagada: reintegra el dinero a la caja de origen, revierte cualquier entrada de inventario y la retira de Conciliación`}
        >
          ↩ Cancelar {ocLbl} y reintegrar
        </button>
      )}
      {soloAutorizadoCancela && (
        <span className="muted" style={{ fontSize: '.78rem', alignSelf: 'center' }} title={MSG_SOLO_AUTORIZADOS_CANCELA}>🔒 Aprobada por el GG · solo los usuarios autorizados pueden anularla</span>
      )}
      {/* OC cancelada: el PDF queda disponible con el motivo de cancelación. */}
      {isCancelada && tuvoOc && (
        <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF (incluye el motivo de cancelación)">
          ↓ {ocLbl} PDF
        </button>
      )}
      {/* Etapa OC: oferta ya elegida (sin confirmar). Se confirma individual o en lote (checklist). */}
      {isOcCreada && canManageProcurement && (
        <>
          <button className="btn btn-ghost" onClick={onDesistir} title="Proveedor no cumplió">⚠ Proveedor desistió</button>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ {ocLbl} PDF</button>
          <button className="btn" style={{ background: 'var(--warning)', color: '#111', border: 'none' }}
            onClick={() => setReelegirOpen(true)}
            title={o.op_padre_id
              ? 'Esta OC viene de un reparto entre proveedores: sus ítems vuelven a la orden padre con TODAS las ofertas de nuevo, para volver a elegir desde ahí.'
              : 'Volver a mostrar TODAS las ofertas para re-elegir, editar precios o cargarle IVA/IGTF/descuento antes de aprobar. La OC vuelve a la etapa de elección.'}>
            🔄 Reelegir oferta
          </button>
        </>
      )}
      {/* Aviso al Gerente General por WhatsApp: lo que necesita para aprobar. */}
      {isOcCreada && (canManageProcurement || isAdmin) && (
        <button
          className="btn btn-ghost"
          onClick={() => setWhatsappPagarOpen(true)}
          title="Mensaje de WhatsApp con emojis para el Gerente General: proveedor, quién solicita, productos y total. Para enviarlo o copiarlo."
        >
          💬 WhatsApp
        </button>
      )}
      {isOcCreada && isAdmin && (
        <button className="btn btn-success" onClick={onConfirmOc} title={`Aprobar ${esServicioOrd ? 'este Control de Servicio' : 'esta OC'} de forma puntual (sin pasar por el lote)`}>
          ✔ Aprobar {ocLbl}
        </button>
      )}
      {/* Confirmada por el gerente: falta indicar el método de pago y enviar a pagar. */}
      {isConfirmadaMetodo && (canManageProcurement || isAdmin) && (
        <>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ {ocLbl} PDF</button>
          {canManageProcurement && (
            <button className="btn btn-primary" onClick={onEnviarPagar} title="Indicar método de pago y enviar a Tesorería">
              💳 Indicar método de pago / Enviar para Pagar
            </button>
          )}
          {canManageProcurement && (
            <button className="btn" style={{ background: 'var(--warning)', color: '#111', border: 'none' }}
              onClick={() => setReelegirOpen(true)}
              title="Volver a la etapa de ofertas («aprobada») para reelegir el proveedor, añadir más ofertas o editar cotizaciones. La nueva elección requerirá aprobación del Gerente General.">
              🔄 Reelegir oferta
            </button>
          )}
        </>
      )}
      {puedeEditarPreciosPago && (
        <button className="btn btn-ghost" onClick={() => setEditarPreciosOpen(true)}
          title="Corregir los precios y/o agregar productos (hasta 3) sin devolver la OC a aprobación. El total se recalcula y se sincroniza a Tesorería.">
          ✏️ Editar precios y cantidades / agregar productos
        </button>
      )}
      {/* OC confirmada pagar: el pago se hace en Tesorería → Órdenes pendientes por pagar.
          Mientras no se haya pagado, Compras puede CAMBIAR el método de pago indicado o reelegir oferta. */}
      {isOcAprobada && (
        <>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ {ocLbl} PDF</button>
          {/* La instrucción de pago como mensaje de WhatsApp, para MANDARLA.
              El PDF de arriba es para imprimir y archivar; este se envía o se copia. */}
          <button
            className="btn btn-ghost"
            onClick={() => setWhatsappPagarOpen(true)}
            title="Mensaje de WhatsApp con emojis: el proveedor, el detalle, el monto y el método de pago con sus datos. Para enviarlo o copiarlo."
          >
            💬 WhatsApp
          </button>
          {canManageProcurement && (
            <button className="btn btn-primary" onClick={onEnviarPagar} title="Cambiar el método de pago indicado (antes de que Tesorería pague)">
              💳 Cambiar método de pago
            </button>
          )}
          {canManageProcurement && (
            <button className="btn" style={{ background: 'var(--warning)', color: '#111', border: 'none' }}
              onClick={() => setReelegirOpen(true)}
              title="Volver a la etapa de ofertas («aprobada») para reelegir el proveedor, añadir más ofertas o editar cotizaciones. La nueva elección requerirá aprobación del Gerente General.">
              🔄 Reelegir oferta
            </button>
          )}
        </>
      )}
      {/* Crédito · cuenta abierta. Los abonos se registran en TESORERÍA; aquí el
          analista hace seguimiento y mueve la orden según corresponda. */}
      {isCuentaAbierta && canManageProcurement && (
        <>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ {ocLbl} PDF</button>
          {/* El mismo mensaje de pago que las órdenes por pagar. Aquí hace más falta
              todavía: un crédito se salda de a poco y lo que se manda es el SALDO,
              no el total. El mensaje lo dice. */}
          <button
            className="btn btn-ghost"
            onClick={() => setWhatsappPagarOpen(true)}
            title="Mensaje de WhatsApp con emojis: el proveedor, el total, lo abonado y el saldo que queda, con el método de pago y sus datos. Para enviarlo o copiarlo."
          >
            💬 WhatsApp
          </button>
          <button className="btn btn-ghost" onClick={onAbono} title="Ver la cuenta del crédito y el historial de abonos">
            📋 Ver crédito / historial
          </button>
          {/* 09/11/2026: el crédito también lleva su método de pago (sale en el WhatsApp). */}
          <button className="btn btn-primary" onClick={onEnviarPagar} title="Con qué método se le paga al proveedor y sus datos. La orden sigue a crédito; sale en el WhatsApp.">
            💳 {o.metodo_pago && o.metodo_pago.length ? 'Cambiar método de pago' : 'Indicar método de pago'}
          </button>
          {/* La mercancía llegó antes de terminar de pagar. */}
          {!o.recibida_en && !creditoSaldadoDet && (
            <button className="btn btn-ghost" onClick={onReceive} title="La mercancía llegó: recibir en inventario aunque el crédito siga pendiente">
              📦 Recibir (crédito pendiente)
            </button>
          )}
          {/* Pagado en su totalidad y aún sin recibir → a Pendiente por recepción. */}
          {creditoSaldadoDet && !o.recibida_en && (
            <button className="btn btn-primary" onClick={onEnviarRecepcion} title="Crédito pagado: enviar a Pendiente por recepción">
              📦 Enviar a Pendiente por recepción
            </button>
          )}
        </>
      )}
      {/* Pendiente por recepción (contra entrega / crédito saldado): confirmar lo recibido. */}
      {isPorRecibir && canManageProcurement && (
        <>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ {ocLbl} PDF</button>
          <button className="btn btn-primary" onClick={onReceive}>📦 Confirmar recepción</button>
        </>
      )}
      {/* Contra entrega ya recibida: indicar método para pagar SOLO lo recibido. */}
      {contraEntregaPorPagar && canManageProcurement && (
        <button className="btn btn-primary" onClick={onEnviarPagar} title="Indicar método de pago y enviar a Tesorería (paga lo recibido)">
          💳 Indicar método de pago (pagar lo recibido)
        </button>
      )}
      {/* Comprobante de pago cargado en Tesorería (disponible desde que la OC está pagada). */}
      {o.factura_path && (
        <button className="btn btn-ghost" onClick={handleComprobante} title={o.factura_nombre ?? 'Comprobante de pago'}>
          ↓ Comprobante de pago
        </button>
      )}
      {/* 11/11/2026: «🧾 Factura» → FACTURAS DELIVERY y FACTURAS ALMACÉN (vista previa, descargar, imprimir). */}
      {(o.recibida_en || o.factura_recepcion_path || facturasProv.length > 0 || conFotosDelivery) && (
        <button className="btn btn-ghost" onClick={() => setFacturasOpen(true)} title="Facturas del delivery y de almacén">
          🧾 Factura
        </button>
      )}
      {facturasOpen && <FacturasOcModal orden={o} onClose={() => setFacturasOpen(false)} />}
      {!o.recibida_en && facturasProv.map((a, i) => (
        <button key={a.id} className="btn btn-ghost" onClick={() => void abrirFacturaProv(a)} title={a.nombre ?? 'Factura del proveedor'}>
          ↓ Factura del proveedor{facturasProv.length > 1 ? ` ${i + 1}` : ''}
        </button>
      ))}
      {/* OC pagada y aún no recibida (anticipado/contado): ya se puede recibir.
          En contra entrega la recepción ocurrió ANTES del pago, así que no se repite. */}
      {isPagada && !o.recibida_en && canManageProcurement && (
        <>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ {ocLbl} PDF</button>
          <button className="btn btn-primary" onClick={onReceive}>Marcar recibida</button>
        </>
      )}
      {/* Contra entrega pagada (ya recibida): solo queda el PDF; finaliza con el botón de abajo. */}
      {isPagada && o.recibida_en && canManageProcurement && (
        <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ {ocLbl} PDF</button>
      )}
      {isOcEmitida && canManageProcurement && (
        <>
          <button className="btn btn-ghost" onClick={onDesistir} title="Proveedor no cumplió">⚠ Proveedor desistió</button>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Volver a descargar el PDF de la OC">↓ {ocLbl} PDF</button>
          <button className="btn btn-primary" onClick={onReceive}>Marcar recibida</button>
        </>
      )}
      {canFinalizarOrden && (
        <button className="btn btn-primary" onClick={onFinalizar} title="Marcar la orden como finalizada">
          ✓ Finalizar orden
        </button>
      )}
      {canCerrarSolicitudObrero && (
        <button className="btn btn-primary" onClick={onFinalizar} title="Confirmar recepción y cerrar tu solicitud">
          ✓ Cerrar solicitud
        </button>
      )}
      {canApprove && (
        <button className="btn btn-success" onClick={onApprove} title={`Aprobar la ${solicitudLbl}`}>
          Aprobar {solicitudLbl}
        </button>
      )}
      <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
    </>
  );

  return (
    <>
    <Modal title={`${esServicioOrd ? 'Servicio' : 'Orden'} ${o.codigo}`} size="lg" onClose={onClose} onMinimizar={onMinimizar} footer={esMovil ? mobileButtons : buttons}>
      <div className="detail-row">
        <div className="k">Código</div>
        <div className="v mono">{o.codigo}</div>
      </div>
      {canManageProcurement && tieneServiciosIslr(o) && o.oc_codigo && (
        <div className="detail-row">
          <div className="k">Retención de ISLR</div>
          <div className="v">
            <Link className="btn btn-sm btn-ghost" to="/app/retenciones" state={{ ordenIslr: o.id, retenciones: { vista: 'pendientes' } }}>
              Consultar ISLR del servicio
            </Link>
          </div>
        </div>
      )}
      <div className="detail-row">
        <div className="k">Estado</div>
        <div className="v">
          <StatusBadge estado={o.estado} />
          {o.tipo === 'servicio' && (
            <span className="badge" style={{ marginLeft: '.4rem', background: '#0ea5e9', color: '#fff', fontWeight: 700 }}>🔧 Servicio</span>
          )}
          {o.urgente && (
            <span className="badge" style={{ marginLeft: '.4rem', background: 'var(--danger)', color: '#fff', fontWeight: 700 }}>🚨 URGENTE</span>
          )}
          {isCuentaAbierta && o.recibida_en && (
            <span className="badge warning" style={{ marginLeft: '.4rem' }}>📦 Recibido · pendiente por pagar</span>
          )}
        </div>
      </div>
      <div className="detail-row">
        <div className="k">Proveedor actual</div>
        <div className="v">
          {proveedor?.razon_social ?? '—'}{' '}
          <span className="muted mono">{proveedor?.rif ?? ''}</span>
        </div>
      </div>
      {o.unidad_solicitante && (
        <div className="detail-row">
          <div className="k">Unidad solicitante</div>
          <div className="v">{o.unidad_solicitante}</div>
        </div>
      )}
      <div className="detail-row">
        <div className="k">Solicitante</div>
        <div className="v">
          {o.solicitante ?? persona(o.solicitante_email, personaMap)}
        </div>
      </div>
      <div className="detail-row">
        <div className="k">Creada</div>
        <div className="v">{dateTime(o.created_at)}</div>
      </div>
      {o.aprobada_en && (
        <div className="detail-row">
          <div className="k">Aprobada</div>
          <div className="v">
            {dateTime(o.aprobada_en)} <span className="muted">por {persona(o.aprobada_por, personaMap)}</span>
          </div>
        </div>
      )}
      {o.rechazada_en && (
        <div className="detail-row">
          <div className="k">Rechazada</div>
          <div className="v">{dateTime(o.rechazada_en)} · {o.motivo_rechazo ?? ''}</div>
        </div>
      )}
      {o.oc_codigo && (
        <div className="detail-row">
          <div className="k">Código OC</div>
          <div className="v mono">{o.oc_codigo}</div>
        </div>
      )}
      {o.oc_creada_en && (
        <div className="detail-row">
          <div className="k">OC creada</div>
          <div className="v">{dateTime(o.oc_creada_en)} <span className="muted">por {persona(o.oc_creada_por, personaMap)}</span></div>
        </div>
      )}
      {(o.oc_seleccion_observacion || (o.oc_seleccion_adjuntos && o.oc_seleccion_adjuntos.length > 0)) && (
        <div className="detail-row">
          <div className="k">Justificación de la elección</div>
          <div className="v">
            {o.oc_seleccion_observacion && (
              <div style={{ whiteSpace: 'pre-wrap', fontSize: '.88rem' }}>{o.oc_seleccion_observacion}</div>
            )}
            {o.oc_seleccion_adjuntos && o.oc_seleccion_adjuntos.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem', marginTop: '.35rem' }}>
                {o.oc_seleccion_adjuntos.map((a, i) => (
                  <button
                    key={a.path}
                    className="btn btn-sm btn-ghost"
                    title={a.filename}
                    onClick={() => getPdfOfertaSignedUrl(a.path)
                      .then((url) => previewArchivo(url, a.filename || (a.path.split('/').pop() ?? 'adjunto')))
                      .catch(() => toast('No se pudo abrir el adjunto', 'error'))}
                  >
                    📎 {a.filename || `Adjunto ${i + 1}`}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {o.oc_aprobada_en && (
        <div className="detail-row">
          <div className="k">OC confirmada</div>
          <div className="v">{dateTime(o.oc_aprobada_en)} <span className="muted">por {persona(o.oc_aprobada_por, personaMap)}</span></div>
        </div>
      )}
      {o.oc_codigo && (
        <div className="detail-row">
          <div className="k">Condición de pago</div>
          <div className="v">
            <span className="badge" style={{ background: 'var(--primary-2)', color: '#fff', fontWeight: 600 }}>
              {o.condiciones_pago ? labelCondicionPago(o.condiciones_pago) : 'Contado / anticipado'}
            </span>
            {(o.condiciones_pago === 'credito' || isCuentaAbierta) && (
              <span style={{ marginLeft: '.5rem', display: 'inline-flex', alignItems: 'center' }}>
                <BadgesCondicionCredito fuente={o} />
              </span>
            )}
          </div>
        </div>
      )}
      {o.oc_codigo && (() => {
        const mod = obtenerInfoModalidadPago(o);
        return (
          <div className="detail-row">
            <div className="k">Modalidad elegida por analista</div>
            <div className="v">
              <span className="badge" style={{ background: mod.esDivisa ? 'rgba(34, 197, 94, 0.15)' : 'rgba(59, 130, 246, 0.15)', color: mod.esDivisa ? '#22c55e' : '#3b82f6', border: `1px solid ${mod.esDivisa ? 'rgba(34, 197, 94, 0.3)' : 'rgba(59, 130, 246, 0.3)'}`, fontWeight: 700, padding: '.15rem .5rem', fontSize: '.8rem' }}>
                {mod.icono} {mod.etiqueta}
              </span>
              {mod.esDivisa && mod.precioBcv != null && mod.precioBcv > Number(o.total) && (
                <div className="muted" style={{ fontSize: '.78rem', marginTop: '.25rem' }}>
                  Cotización original a tasa BCV: <strong className="mono">{montoMoneda(mod.precioBcv, o.total_moneda)}</strong> → Total acordado en $: <strong className="mono" style={{ color: '#22c55e' }}>{montoMoneda(o.total, o.total_moneda)}</strong>
                  {mod.ahorro != null && mod.ahorro > 0 && <span style={{ color: 'var(--success, #22c55e)', marginLeft: '.35rem', fontWeight: 600 }}>(Ahorro: {montoMoneda(mod.ahorro, o.total_moneda)} / {mod.ahorroPct?.toFixed(2)}%)</span>}
                </div>
              )}
              {!mod.esDivisa && mod.precioDivisa != null && mod.precioDivisa < Number(o.total) && (
                <div className="muted" style={{ fontSize: '.78rem', marginTop: '.25rem' }}>
                  Se pagará en bolívares al cambio oficial BCV. Opción alternativa si se pagara en $: <span className="mono">{montoMoneda(mod.precioDivisa, o.total_moneda)}</span>
                </div>
              )}
            </div>
          </div>
        );
      })()}
      {/* 05/11/2026: quién entrega (se elige al indicar el método de pago). */}
      {o.oc_codigo && (o.modalidad_entrega || canManageProcurement) && (
        <div className="detail-row">
          <div className="k">Entrega</div>
          <div className="v" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
            <span className="badge">{etiquetaModalidadEntrega(o.modalidad_entrega)}</span>
            {canManageProcurement && !o.recibida_en && (
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                style={{ fontSize: '.75rem', padding: '.15rem .5rem', border: '1px solid var(--border)' }}
                onClick={() => setReelegirTransporteOpen((v) => !v)}
                title="Reelegir si busca Delivery, Carga pesada o la trae el proveedor"
              >
                🔄 Reelegir transporte
              </button>
            )}
          </div>
        </div>
      )}
      {reelegirTransporteOpen && canManageProcurement && !o.recibida_en && (
        <ReelegirTransporteBox
          orden={o}
          actorEmail={actorEmail}
          onDone={async () => {
            setReelegirTransporteOpen(false);
            await onAcceptedOffer();
          }}
          onCancel={() => setReelegirTransporteOpen(false)}
        />
      )}
      {/* 06/11/2026: «Pendientes por recibir» — el analista confirma el retiro antes del delivery. */}
      {esperaRetiro(o) && (
        canManageProcurement
          ? <ConfirmarRetiroBox orden={o} actorEmail={actorEmail} proveedor={proveedor} personas={personaMap}
              onMensaje={onRetiroWhatsapp} onDone={onAcceptedOffer} />
          : (
            <div className="detail-row">
              <div className="k">Retiro</div>
              <div className="v"><span className="badge warning">📦 Pendiente: Compras confirma el retiro</span></div>
            </div>
          )
      )}
      {o.retiro_confirmado_en && (
        <div className="detail-row">
          <div className="k">Retiro confirmado</div>
          <div className="v">
            <div>{dateTime(o.retiro_confirmado_en)} <span className="muted">por {o.retiro_confirmado_por === 'sistema' ? 'el sistema (ya estaba con el delivery)' : persona(o.retiro_confirmado_por, personaMap)}</span></div>
            {canManageProcurement && (
              <button type="button" className="btn btn-ghost" style={{ marginTop: '.35rem' }}
                title="Abrir el mensaje de WhatsApp del retiro confirmado para copiar o compartir"
                onClick={() => onRetiroWhatsapp(mensajeConfirmarRetiroWhatsapp(
                  o,
                  proveedor,
                  o.modalidad_entrega ?? 'delivery',
                  actorEmail,
                  personaMap,
                ))}>
                💬 Ver msj de WhatsApp
              </button>
            )}
          </div>
        </div>
      )}
      {o.metodo_pago && o.metodo_pago.length > 0 && (
        <div className="detail-row">
          <div className="k">Método de pago</div>
          <div className="v">
            {o.metodo_pago.map((m, i) => (
              <div key={i} className="mono" style={{ fontSize: '.86rem' }}>
                {labelMetodoPago(m.metodo)} · {m.monto > 0 ? `$${money(m.monto)} en ${m.moneda}` : m.moneda}
              </div>
            ))}
            {o.metodo_pago_en && <span className="muted" style={{ fontSize: '.74rem' }}>indicado {dateTime(o.metodo_pago_en)} por {persona(o.metodo_pago_por, personaMap)}</span>}
          </div>
        </div>
      )}
      {o.comprobante_tipo === 'factura' && (
        <div className="detail-row">
          <div className="k">IVA (factura)</div>
          <div className="v">
            {o.iva_aplicado
              ? <>Con IVA ({Number(o.iva_pct ?? 16).toLocaleString('es-VE', { maximumFractionDigits: 2 })}%) · <span className="mono">{money(Number(o.iva_monto ?? 0))}</span> <span className="muted">incluido en el total</span></>
              : <span className="muted">Sin IVA</span>}
          </div>
        </div>
      )}
      {o.igtf_aplicado && (
        <div className="detail-row">
          <div className="k">IGTF</div>
          <div className="v">Con IGTF ({Number(o.igtf_pct ?? 3).toLocaleString('es-VE', { maximumFractionDigits: 2 })}%) · <span className="mono">{money(Number(o.igtf_monto ?? 0))}</span> <span className="muted">incluido en el total</span></div>
        </div>
      )}
      {o.abonado_total != null && o.abonado_total > 0 && (
        <div className="detail-row">
          <div className="k">Abonado (crédito)</div>
          <div className="v mono">{montoMoneda(o.abonado_total, o.total_moneda)} <span className="muted">de {montoMoneda(o.total, o.total_moneda)}</span></div>
        </div>
      )}
      {o.recibida_en && (
        <div className="detail-row">
          <div className="k">Recepción</div>
          <div className="v">
            {dateTime(o.recibida_en)} <span className="muted">por {persona(o.recibida_por, personaMap)}</span>
            {o.recibido_total != null && <div className="mono" style={{ fontSize: '.84rem' }}>Total recibido: {montoMoneda(o.recibido_total, o.total_moneda)}{o.recibido_total < o.total && <span className="muted"> · de {montoMoneda(o.total, o.total_moneda)}</span>}</div>}
            {o.recibida_en && o.items.some(i => i.cantidad_recibida != null && Number(i.cantidad_recibida) < Number(i.cantidad)) && <div>
              <strong>Faltantes de esta OC</strong>
              {o.items.filter(i => i.cantidad_recibida != null && Number(i.cantidad_recibida) < Number(i.cantidad)).map((i, n) =>
                <div key={n}>{i.sku} · {i.nombre} · Recibidos {i.cantidad_recibida ?? 0} de {i.cantidad} · Faltan {Number(i.cantidad) - Number(i.cantidad_recibida ?? 0)}</div>)}
              <span className="muted">Gestiona la reposición y devolución en Reintegros de proveedores.</span>
            </div>}
          </div>
        </div>
      )}
      {(o.items_no_cotizados?.length ?? 0) > 0 && (
        <div className="detail-row">
          <div className="k">Pendientes de cotizar</div>
          <div className="v">
            <p>Estos productos quedaron fuera de la compra de esta OC por tener precio cero.</p>
            <ul>{o.items_no_cotizados!.map((i, n) => <li key={n}>{i.sku} · {i.nombre} · {i.cantidad} {i.unidad}</li>)}</ul>
            <PendientesCotizar origenId={o.id} />
          </div>
        </div>
      )}
      {o.almacen_destino && (
        <div className="detail-row">
          <div className="k">Destino</div>
          <div className="v">📦 {o.almacen_destino === 'General' ? 'Inventario General' : o.almacen_destino}</div>
        </div>
      )}
      {o.nota_recepcion && (
        <div className="detail-row">
          <div className="k">Nota de recepción</div>
          <div className="v">{o.nota_recepcion}</div>
        </div>
      )}
      {o.pagada_en && (
        <div className="detail-row">
          <div className="k">Pagada</div>
          <div className="v">{dateTime(o.pagada_en)} <span className="muted">por {persona(o.pagada_por, personaMap)}</span></div>
        </div>
      )}
      {o.pagada_sin_caja && (
        <div className="detail-row">
          <div className="k">Pago sin caja</div>
          <div className="v"><span className="badge warning">🧾 Sin descontar caja</span> {o.pagada_sin_caja_motivo ?? ''}</div>
        </div>
      )}
      {o.notas && (
        <div className="detail-row">
          <div className="k">Notas</div>
          <div className="v">{o.notas}</div>
        </div>
      )}
      {o.motivo && (
        <div className="detail-row">
          <div className="k">Motivo</div>
          <div className="v">{o.motivo}</div>
        </div>
      )}
      {o.finalidad && (
        <div className="detail-row">
          <div className="k">Finalidad</div>
          <div className="v">{o.finalidad}</div>
        </div>
      )}
      {o.imagen_path && (
        <div className="detail-row">
          <div className="k">Imagen</div>
          <div className="v"><OpImagenAdjunta path={o.imagen_path} /></div>
        </div>
      )}
      {o.tipo === 'servicio' && (
        <DetalleServicioBloque detalleInicial={o.detalle_servicio} onGuardar={(d) => actualizarDetalleServicio(o.id, d)} onSaved={onAcceptedOffer} />
      )}
      <AnticipoPagoBloque key={o.id + ':' + JSON.stringify(o.anticipo_por_pagar ?? o.anticipo_monto)}
        id={o.id} total={Number(o.total) || 0} abonado={Number(o.abonado_total) || 0}
        monedaOrden={o.total_moneda === 'Bs' ? 'Bs' : 'USD'} plan={o.anticipo_por_pagar}
        pagadoMonto={o.anticipo_monto} pagadoMoneda={o.anticipo_moneda}
        editable={canManageProcurement && ['oc_creada', 'confirmada_metodo', 'oc_aprobada', 'cuenta_abierta'].includes(o.estado)}
        onSaved={onAcceptedOffer} />
      {/* Ficha técnica del equipo y marcas de filtros para compras (PC / Móvil) */}
      <FichaEquipoCompras
        equipoId={o.items?.find((it) => it.equipo_id)?.equipo_id}
        equipoNombre={o.items?.find((it) => it.equipo_nombre)?.equipo_nombre}
        spId={o.id}
        ordenCodigo={o.oc_codigo ?? o.codigo}
      />
      {/* Si la SP nació de una orden de servicio de Maquinaria, sus fotos. */}
      <FotosOrdenServicioDeSp spId={o.id} />
      {conP03 && !isPendiente && (
        <FacturasDirectas modulo="orden_factura" refId={o.id} actor={actorEmail || 'sistema'} titulo="🧾 Facturas del proveedor" papel="factura" />
      )}
      <FacturasDirectas modulo="orden" refId={o.id} actor={actorEmail || 'sistema'} titulo="📎 Adjuntos (imágenes / PDF)" textoBoton="＋ Agregar adjunto (PDF/imagen)" />

      {mostrarOfertas && (
        <OfertasComparativa
          orden={o}
          proveedorMap={proveedorMap}
          canDecidir={canManageProcurement}
          canCrearOferta={canManageProcurement}
          actorEmail={actorEmail}
          reloadKey={offersReloadKey}
          onAccepted={onAcceptedOffer}
          onAddOferta={onAddOffer}
          onEditarOferta={onEditarOferta}
          onReelegir={() => setReelegirOpen(true)}
        />
      )}

      <h4 style={{ marginTop: '1rem' }}>Ítems</h4>
      {/* En etapa OP (sin oferta aceptada) no hay precio: se oculta Precio/Subtotal
          y se marca cuáles se compran. Con oferta aceptada (total>0) se muestra todo. */}
      {(() => {
        const conPrecio = Number(o.total) > 0;
        // En etapa OP (sin precio) quien gestiona compras puede marcar/desmarcar
        // qué ítems se aprueban para comprar.
        const puedeEditarComprar = !conPrecio && canManageProcurement;
        // En órdenes de SERVICIO se muestra la Categoría del servicio en vez de la Finalidad.
        const esServicioOrden = o.tipo === 'servicio' || o.items.some((it) => it.es_servicio);
        return (
      <div className="items-table-wrap">
      <table className="items-table">
        <thead>
          <tr>
            <th>SKU</th>
            <th>Producto</th>
            <th>{esServicioOrden ? 'Categoría' : 'Finalidad'}</th>
            <th className="num">Cantidad</th>
            {conPrecio ? (
              <>
                <th className="num">Precio</th>
                <th className="num">Subtotal</th>
              </>
            ) : (
              <th className="num">Comprar</th>
            )}
            <th></th>
          </tr>
        </thead>
        <tbody>
          {o.items.map((it, idx) => (
            <tr key={`${it.sku}-${idx}`} style={{ opacity: !conPrecio && it.comprar === false ? 0.5 : 1 }}>
              <td className="mono">{skuVisible(it.sku)}</td>
              <td>
                {it.nombre}
                {it.exento && (
                  <span className="badge" style={{ marginLeft: '.35rem', fontSize: '.7rem', background: 'rgba(14, 165, 233, .14)', color: '#38bdf8' }}>
                    Exento IVA
                  </span>
                )}
                {tieneMarcaModelo(it) && (
                  <div className="muted" style={{ fontSize: '.74rem', marginTop: '.1rem' }}>
                    🏷 {rotuloMarcaModelo(it)}
                  </div>
                )}
                {rotuloConversion(it, Number(it.cantidad)) && (
                  <div className="muted mono" style={{ fontSize: '.74rem', marginTop: '.1rem' }} title="Se compra en una presentación; al inventario entra en la unidad de uso">
                    📦 {rotuloConversion(it, Number(it.cantidad))}
                  </div>
                )}
                {(it.bombonas || it.kg_recarga) && (() => {
                  const agua = esRecargaAgua(it.categoria_servicio, it.nombre);
                  return (
                  <div className="muted" style={{ fontSize: '.74rem', marginTop: '.1rem' }}>
                    {agua ? '💧 ' : '⛽ '}{[
                      it.bombonas && `${num(it.bombonas)} ${agua ? 'cisterna(s)' : 'bombona(s)'}`,
                      it.kg_recarga && `${num(it.kg_recarga)} ${agua ? 'litros a recargar' : 'kg a recargar'}`,
                    ].filter(Boolean).join(' · ')}
                  </div>
                  );
                })()}
              </td>
              <td style={{ fontSize: '.84rem' }}>
                {esServicioOrden
                  ? (it.categoria_servicio?.trim() ? it.categoria_servicio : <span className="muted">—</span>)
                  : (it.finalidad?.trim() ? it.finalidad : <span className="muted">—</span>)}
              </td>
              <td className="num">{num(it.cantidad)}{it.unidad ? ` ${it.unidad}` : ''}</td>
              {conPrecio ? (
                <>
                  <td className="num">{montoMoneda(it.precio, o.total_moneda)}</td>
                  <td className="num">{montoMoneda(it.cantidad * it.precio, o.total_moneda)}</td>
                </>
              ) : (
                <td className="num">
                  {puedeEditarComprar ? (
                    <input
                      type="checkbox"
                      checked={it.comprar !== false}
                      disabled={togglingSku === it.sku}
                      title={it.comprar === false ? 'Marcar para comprar' : 'Quitar de la compra'}
                      onChange={(e) => toggleComprar(it.sku, e.target.checked)}
                      style={{ cursor: 'pointer' }}
          />
                  ) : (
                    it.comprar === false ? '—' : '✓'
                  )}
                </td>
              )}
              <td>
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => onSeePriceHistory(it.sku, it.nombre)}
                  title="Comparativa histórica de precios"
                >
                  ⌁ histórico
                </button>
              </td>
            </tr>
          ))}
        </tbody>
        {conPrecio && (() => {
          // DESGLOSE. Antes aquí solo estaba el TOTAL, y cuando la OC llevaba
          // impuestos los renglones sumaban una cosa y el total decía otra, sin
          // nada que explicara la diferencia (el caso de OC-2026-0085: ítems por
          // $1.755,10 y total $1.816,18). El total nunca debe ser un número que
          // no se pueda reconstruir mirando la pantalla.
          const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
          const ivaM = o.iva_aplicado ? Math.max(0, Number(o.iva_monto) || 0) : 0;
          const igtfM = o.igtf_aplicado ? Math.max(0, Number(o.igtf_monto) || 0) : 0;
          const descM = o.descuento_pago_aplicado ? Math.max(0, Number(o.descuento_pago_monto) || 0) : 0;
          const hayDesglose = ivaM > 0 || igtfM > 0 || descM > 0;
          // 05/11/2026: el IVA que ya viene en los precios no está sumado: no se resta.
          const ivaIncl = !!o.iva_incluido;
          const subtotal = r2((Number(o.total) || 0) - (ivaIncl ? 0 : ivaM) - igtfM + descM);
          const pct = (v: unknown) => {
            const n = Number(v) || 0;
            return n > 0 ? ` (${n.toLocaleString('es-VE', { maximumFractionDigits: 2 })}%)` : '';
          };
          return (
            <tfoot>
              {hayDesglose && (
                <>
                  <tr>
                    <td colSpan={6} className="num muted">Subtotal</td>
                    <td className="num muted">{montoMoneda(subtotal, o.total_moneda)}</td>
                    <td></td>
                  </tr>
                  {descM > 0 && (
                    <tr>
                      <td colSpan={6} className="num muted">Descuento</td>
                      <td className="num muted">− {montoMoneda(descM, o.total_moneda)}</td>
                      <td></td>
                    </tr>
                  )}
                  {ivaM > 0 && (
                    <tr>
                      <td colSpan={6} className="num muted">IVA{pct(o.iva_pct)}{ivaIncl ? ' · incluido en los precios' : ''}</td>
                      <td className="num muted">{ivaIncl ? '' : '+ '}{montoMoneda(ivaM, o.total_moneda)}</td>
                      <td></td>
                    </tr>
                  )}
                  {igtfM > 0 && (
                    <tr>
                      <td colSpan={6} className="num muted">IGTF{pct(o.igtf_pct)}</td>
                      <td className="num muted">+ {montoMoneda(igtfM, o.total_moneda)}</td>
                      <td></td>
                    </tr>
                  )}
                </>
              )}
              <tr>
                <td colSpan={6} className="num">
                  TOTAL {o.proveedor_id ? `(${obtenerInfoModalidadPago(o).etiquetaCorta})` : ''}
                </td>
                <td className="num">{montoMoneda(o.total, o.total_moneda)}</td>
                <td></td>
              </tr>
            </tfoot>
          );
        })()}
      </table>
      </div>
        );
      })()}

      <div style={{ marginTop: '1.25rem' }}>
        <ChatOrden
          ordenId={o.id}
          ordenLabel={o.oc_codigo ?? o.codigo}
          autorNombre={persona(actorEmail, personaMap)}
          contextoModulo="compras"
          fase={o.estado}
          tipoOperacion={isOcCreada ? 'Orden de Compra' : o.tipo === 'servicio' ? 'Servicio' : 'Solicitud de Pedido'}
          ordenActual={o}
        />
      </div>

      <h4 style={{ marginTop: '1.25rem' }}>Historial</h4>
      <Timeline historial={o.historial ?? []} proveedorMap={proveedorMap} personaMap={personaMap} />
    </Modal>
    {enviarOpen && (
      <EnviarPorCorreoModal
        ordenId={o.id}
        ordenCodigo={o.codigo}
        defaultEmail={actorEmail}
        onClose={() => setEnviarOpen(false)}
      />
    )}
    {whatsappPagarOpen && (
      <OrdenPagarWhatsappModal orden={o} proveedor={proveedor} modo={isOcCreada ? 'aprobacion' : (isPendiente || o.estado === 'aprobada') ? 'solicitud' : 'pagar'} personas={personaMap} proveedorMap={proveedorMap} onClose={() => setWhatsappPagarOpen(false)} />
    )}
    {editarPreciosOpen && (
      <EditarPreciosOcModal
        orden={o}
        actor={actorEmail || 'sistema'}
        onClose={() => setEditarPreciosOpen(false)}
        onSaved={async () => { setEditarPreciosOpen(false); await onAcceptedOffer(); }}
      />
    )}
    {reelegirOpen && (
      <ConfirmDialog
        title={`Reelegir oferta · ${o.oc_codigo ?? o.codigo}`}
        message={o.op_padre_id
          ? `Esta OC salió de un reparto entre proveedores. Sus productos VUELVEN A LA ORDEN PADRE y ahí se muestran TODAS las ofertas de nuevo (las elegidas y las descartadas) para volver a elegir proveedor. Esta OC queda cerrada como reasignada y sale del tablero; lo que estén comprando las otras OC del mismo reparto no se toca. No mueve caja ni inventario. ¿Devolver ${o.oc_codigo ?? o.codigo} a la orden padre?`
          : `La OC volverá al estado «aprobada» (Pendiente cargar ofertas) para que puedas añadir más ofertas o reelegir otra cotización entre todas las registradas. La nueva oferta elegida pasará a aprobación del Gerente General. No mueve caja ni inventario. ¿Reabrir la elección de ${o.oc_codigo ?? o.codigo}?`}
        confirmText={reelegiendo ? 'Reabriendo…' : 'Reelegir oferta'}
        requireText="REELEGIR"
        requireLabel="Escribe REELEGIR para confirmar"
        onConfirm={() => void reelegirOferta()}
        onCancel={() => setReelegirOpen(false)}
      />
    )}
    {reintegrarOpen && (
      <ConfirmDialog
        title={`Cancelar y reintegrar · ${o.oc_codigo ?? o.codigo}`}
        message={`Se cancelará ${o.oc_codigo ?? o.codigo} enviándola a la papelera de Compras: se reintegra automáticamente el dinero pagado a su caja de origen en Tesorería, se revierte cualquier entrada de inventario que haya generado y se retira de Conciliación (conservando los asientos originales, reversos y adjuntos para auditoría).`}
        confirmText={reintegrando ? 'Procesando reintegro…' : `Cancelar ${ocLbl} y reintegrar`}
        danger
        requireText="CANCELAR"
        requireLabel="Escribe CANCELAR para confirmar el reintegro"
        onConfirm={() => { if (!reintegrando) void confirmarCancelarConReintegro(); }}
        onCancel={() => { if (!reintegrando) setReintegrarOpen(false); }}
      />
    )}
    </>
  );
}

function EnviarPorCorreoModal({
  ordenId,
  ordenCodigo,
  defaultEmail,
  onClose,
}: {
  ordenId: string;
  ordenCodigo: string;
  defaultEmail: string;
  onClose: () => void;
}) {
  const [incluirPropio, setIncluirPropio] = useState(true);
  const [extra, setExtra] = useState('');
  const [enviando, setEnviando] = useState(false);

  const propio = defaultEmail.trim().toLowerCase();
  const emailRx = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  async function handleEnviar() {
    const lista: string[] = [];
    if (incluirPropio && propio) lista.push(propio);
    const extraClean = extra.trim().toLowerCase();
    if (extraClean) {
      if (!emailRx.test(extraClean)) {
        toast('El correo adicional no es válido', 'error');
        return;
      }
      lista.push(extraClean);
    }
    if (!lista.length) {
      toast('Marca al menos un destinatario', 'error');
      return;
    }
    setEnviando(true);
    try {
      const { enviados, fallidos } = await enviarTrazabilidadAMultiples(ordenId, lista);
      if (fallidos.length) {
        const detalle = fallidos.map((f) => `${f.email} (${f.motivo})`).join(' · ');
        notify(`Enviado a ${enviados.join(', ')}. Falló: ${detalle}`, 'warning', { link: '#/app/pedidos' });
      } else {
        notify(`Trazabilidad enviada a ${enviados.join(', ')}`, 'success', { link: '#/app/pedidos' });
      }
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo enviar', 'error');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      title={`Enviar trazabilidad · ${ordenCodigo}`}
      size="md"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={enviando}>Cancelar</button>
          <button className="btn btn-primary" onClick={handleEnviar} disabled={enviando}>
            {enviando ? 'Enviando…' : '📧 Enviar'}
          </button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0, fontSize: '.88rem' }}>
        Se enviará el PDF de trazabilidad de la orden a los destinatarios seleccionados.
      </p>

      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '.6rem',
          padding: '.7rem .85rem',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-md)',
          background: incluirPropio ? 'rgba(255,138,0,0.06)' : 'transparent',
          cursor: propio ? 'pointer' : 'not-allowed',
          marginBottom: '.6rem',
        }}
      >
        <input
          type="checkbox"
          checked={incluirPropio}
          disabled={!propio}
          onChange={(e) => setIncluirPropio(e.target.checked)}
        />
        <div>
          <div style={{ fontWeight: 600 }}>Tu correo</div>
          <div className="mono" style={{ fontSize: '.82rem' }}>{propio || '—'}</div>
        </div>
      </label>

      <div className="form-row" style={{ marginTop: '.4rem' }}>
        <label>Correo adicional (opcional)</label>
        <input
          className="input"
          type="email"
          name="traza-correo-extra"
          defaultValue={extra}
          onChange={(e) => setExtra(e.target.value)}
          placeholder="otro@correo.com"
          maxLength={120}
        />
        <small className="muted">Puedes mandarlo a un segundo destinatario al mismo tiempo.</small>
      </div>
    </Modal>
  );
}

/* 06/11/2026 · «Pendientes por recibir»: el analista confirma que la OC pagada se retira y cómo.
   Recién al confirmar le llega al delivery / carga pesada (a domicilio no va a ninguno). */
function ConfirmarRetiroBox({
  orden: o, actorEmail, proveedor, personas, onMensaje, onDone,
}: {
  orden: Orden;
  actorEmail: string;
  proveedor: Proveedor | null;
  personas: Map<string, string>;
  /** 27/11/2026: abre el WhatsApp armado con el retiro confirmado. */
  onMensaje: (texto: string) => void;
  onDone: () => void;
}) {
  const [modalidad, setModalidad] = useState<ModalidadEntrega | null>(o.modalidad_entrega ?? null);
  const [retiroMotorizado, setRetiroMotorizado] = useState<RetiroMotorizado | null>(null);
  const requiereMoto = modalidad === 'delivery' && !retiroMotorizado;
  const [saving, setSaving] = useState(false);
  async function confirmar() {
    if (!modalidad || requiereMoto || saving) return;
    setSaving(true);
    try {
      const confirmada = await confirmarRetiroOc(o, modalidad, actorEmail, retiroMotorizado);
      onMensaje(mensajeConfirmarRetiroWhatsapp(confirmada, proveedor, modalidad, actorEmail, personas));
      notify(modalidad === 'proveedor'
        ? `OC ${o.oc_codigo} · retiro confirmado: la trae el proveedor`
        : `OC ${o.oc_codigo} · retiro confirmado: enviada a ${modalidad === 'carga_pesada' ? 'Carga pesada' : 'Delivery'}`, 'success', { link: '#/app/pedidos' });
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo confirmar el retiro', 'error');
    } finally { setSaving(false); }
  }
  return (
    <div className="card" style={{ margin: '.5rem 0', padding: '.65rem .85rem', borderLeft: `3px solid ${modalidad ? 'var(--warning, #f59e0b)' : 'var(--danger, #ef4444)'}` }}>
      <div style={{ fontSize: '.8rem', fontWeight: 700, letterSpacing: '.04em', marginBottom: '.25rem' }}>📦 PENDIENTE POR RECIBIR · CONFIRMAR RETIRO</div>
      <div className="muted" style={{ fontSize: '.78rem', marginBottom: '.45rem' }}>
        La OC está pagada. Confirma cómo se retira: al confirmar le llega al delivery o a carga pesada (a domicilio la trae el proveedor).
      </div>
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', marginBottom: '.5rem' }}>
        {MODALIDADES_ENTREGA.map((m) => (
          <label key={m.key} className="card" title={m.ayuda}
            style={{ display: 'flex', alignItems: 'center', gap: '.4rem', margin: 0, padding: '.4rem .7rem', cursor: 'pointer', borderColor: modalidad === m.key ? 'var(--warning, #f59e0b)' : 'var(--border)' }}>
            <input type="radio" name={`retiro-${o.id}`} checked={modalidad === m.key} onChange={() => setModalidad(m.key)} disabled={saving} />
            <strong>{m.icono} {m.label.toUpperCase()}</strong>
          </label>
        ))}
      </div>
      {modalidad === 'delivery' && (
        <SelectorRetiroMotorizado valor={retiroMotorizado} onChange={setRetiroMotorizado} disabled={saving} />
      )}
      <button className="btn btn-primary btn-sm" disabled={!modalidad || requiereMoto || saving} onClick={() => void confirmar()}>
        {saving ? 'Confirmando…' : '✓ Confirmar retiro'}
      </button>
    </div>
  );
}

/**
 * 25/11/2026: permite al analista reelegir o corregir el tipo de transporte
 * (delivery motorizado, carga pesada camión, o entrega a domicilio del proveedor).
 */
function ReelegirTransporteBox({
  orden: o,
  actorEmail,
  onDone,
  onCancel,
}: {
  orden: Orden;
  actorEmail: string;
  onDone: () => void | Promise<void>;
  onCancel: () => void;
}) {
  const [modalidad, setModalidad] = useState<ModalidadEntrega>(o.modalidad_entrega ?? 'delivery');
  const [motivo, setMotivo] = useState('');
  const [saving, setSaving] = useState(false);

  async function guardar() {
    if (!modalidad || saving) return;
    setSaving(true);
    try {
      await reelegirModalidadEntregaOc(o, modalidad, actorEmail, motivo.trim());
      const label = modalidad === 'carga_pesada' ? 'Carga pesada 🚚' : modalidad === 'proveedor' ? 'A domicilio (proveedor) 🏠' : 'Delivery (motorizado) 🛵';
      notify(`OC ${o.oc_codigo ?? o.codigo} · transporte cambiado a ${label}`, 'success');
      toast(`Modalidad actualizada a ${label}`, 'success');
      await onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cambiar el transporte', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="card"
      style={{
        margin: '.5rem 0',
        padding: '.75rem .95rem',
        borderLeft: '3px solid var(--accent, #3b82f6)',
        background: 'var(--surface-2, rgba(255,255,255,0.03))',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.35rem' }}>
        <div style={{ fontSize: '.82rem', fontWeight: 700, letterSpacing: '.03em' }}>
          🔄 REELEGIR TIPO DE TRANSPORTE
        </div>
        <button
          type="button"
          className="btn btn-xs btn-ghost"
          onClick={onCancel}
          disabled={saving}
          style={{ opacity: 0.7 }}
        >
          ✕
        </button>
      </div>
      <div className="muted" style={{ fontSize: '.78rem', marginBottom: '.6rem' }}>
        Selecciona cómo se retirarán o trasladarán los productos. Si la orden ya estaba en Delivery o Carga pesada, se reubicará automáticamente al nuevo canal.
      </div>
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', marginBottom: '.65rem' }}>
        {MODALIDADES_ENTREGA.map((m) => (
          <label
            key={m.key}
            className="card"
            title={m.ayuda}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '.4rem',
              margin: 0,
              padding: '.45rem .75rem',
              cursor: 'pointer',
              border: `1px solid ${modalidad === m.key ? 'var(--primary, #f59e0b)' : 'var(--border)'}`,
              background: modalidad === m.key ? 'rgba(245, 158, 11, 0.08)' : 'transparent',
            }}
          >
            <input
              type="radio"
              name={`reelegir-transporte-${o.id}`}
              checked={modalidad === m.key}
              onChange={() => setModalidad(m.key)}
              disabled={saving}
            />
            <strong>{m.icono} {m.label.toUpperCase()}</strong>
          </label>
        ))}
      </div>
      <div style={{ marginBottom: '.65rem' }}>
        <input
          type="text"
          className="input input-sm"
          style={{ width: '100%', fontSize: '.8rem' }}
          placeholder="Motivo del cambio (opcional, ej. Marcado delivery por error, requiere camión)"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          disabled={saving}
        />
      </div>
      <div style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={saving}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={saving || (modalidad === o.modalidad_entrega && !motivo)}
          onClick={() => void guardar()}
        >
          {saving ? 'Guardando…' : '✓ Aplicar cambio'}
        </button>
      </div>
    </div>
  );
}

/** Muestra el Nombre y Apellido de la persona a partir de su email o ID; nunca el correo plano. */
function persona(email: string | null | undefined, map: Map<string, string>): string {
  if (!email) return '—';
  return nombrePersonaCompras(email, map) || '—';
}

function Timeline({
  historial,
  proveedorMap,
  personaMap,
}: {
  historial: EventoHistorial[];
  proveedorMap: Map<string, Proveedor>;
  personaMap: Map<string, string>;
}) {
  if (!historial.length) return <p className="muted">Sin eventos registrados.</p>;
  // Mostrar en orden cronológico inverso (más reciente arriba).
  const items = [...historial].reverse();
  return (
    <div className="timeline">
      {items.map((h, i) => {
        let extra = '';
        let aprobacionAnulada: string | null = null;
        let titulo = eventLabel(h.evento);
        if (esCambioProveedor(h as EventoCambioProveedor & { evento: string; cambioProveedor?: boolean })) {
          // Cambio de proveedor: el actual reabre la elección («proveedor anterior · motivo»); el
          // directo de antes dice «de A → B». Además, la aprobación del Gerente que quedó sin efecto.
          if (h.evento === 'eleccion_reabierta') titulo = 'Cambio de proveedor · se vuelve a cotizar (elección reabierta)';
          const c = leerCambioProveedor(h as EventoCambioProveedor, (id) => proveedorMap.get(id)?.razon_social);
          extra = h.evento === 'proveedor_cambiado' ? textoCambioProveedor(c) : textoReeleccionPorCambio(c);
          if (c.aprobacionAnteriorPor) {
            aprobacionAnulada = `Aprobación anulada: ${persona(c.aprobacionAnteriorPor, personaMap)}${c.aprobacionAnteriorEn ? ` · ${dateTime(c.aprobacionAnteriorEn)}` : ''}. La OC vuelve a cotizarse y a aprobación del Gerente General.`;
          }
        } else {
          const ext = h as EventoHistorial & { proveedorAnteriorId?: string; proveedorNuevoId?: string };
          const anterior = ext.proveedorAnteriorId ? proveedorMap.get(ext.proveedorAnteriorId) : null;
          const nuevo = ext.proveedorNuevoId ? proveedorMap.get(ext.proveedorNuevoId) : null;
          if (h.motivo) extra = ` · ${h.motivo}`;
          if (anterior && nuevo) extra = ` · de ${anterior.razon_social} → ${nuevo.razon_social}${h.motivo ? ' · ' + h.motivo : ''}`;
          // 06/11/2026: lo que hizo el delivery (quién lo tomó, entregó…) y la confirmación del retiro.
          const ev = h as EventoHistorial & { repartidor?: string | null; canal?: string | null; almacen?: string | null; modalidad?: ModalidadEntrega | null };
          const td = textoEventoDelivery({ ...ev, motivo: h.motivo ?? null });
          if (td) { titulo = td; extra = ''; }
          if (h.evento === 'retiro_confirmado' || h.evento === 'modalidad_cambiada') extra = ` · ${etiquetaModalidadEntrega(ev.modalidad)}`;
        }
        return (
          <div className="tl-item" key={`${h.at}-${i}`}>
            <div className={`tl-dot ${eventClass(h.evento)}`}></div>
            <div className="tl-body">
              <div className="tl-title">
                {titulo}
                {extra}
              </div>
              {aprobacionAnulada && (
                <div className="tl-meta" style={{ marginTop: '.15rem' }}>{aprobacionAnulada}</div>
              )}
              {h.documentos && h.documentos.length > 0 && (
                <div className="tl-meta" style={{ marginTop: '.15rem' }}>
                  📄 Documentos: {h.documentos.join(' · ')}
                </div>
              )}
              <div className="tl-meta">{dateTime(h.at)} · {persona(h.actor, personaMap)}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Adjunto de una OP (imagen o PDF): resuelve el signed URL del bucket privado y lo muestra. */
function OpImagenAdjunta({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);
  const [rota, setRota] = useState(false);
  const esPdf = path.toLowerCase().endsWith('.pdf');
  // Nombre legible: sin el sello de tiempo con que se guardó («1794…-foto.jpg» → «foto.jpg»).
  const nombre = (path.split('/').pop() ?? 'adjunto').replace(/^\d{10,}-/, '');
  useEffect(() => {
    let alive = true;
    setUrl(null); setFallo(false); setRota(false);
    getImagenOrdenSignedUrl(path).then((u) => { if (alive) setUrl(u); }).catch(() => { if (alive) setFallo(true); });
    return () => { alive = false; };
  }, [path]);
  // 12/11/2026: se abre en la vista previa del sistema (zoom, imprimir, descargar), no en otra pestaña.
  const abrir = async () => {
    try { previewArchivo(url ?? await getImagenOrdenSignedUrl(path), nombre); }
    catch { toast('No se pudo abrir el adjunto.', 'error'); }
  };
  if (fallo) return <span className="muted">No se pudo cargar el adjunto. <button type="button" className="btn btn-sm btn-ghost" onClick={() => void abrir()}>Reintentar</button></span>;
  if (!url) return <CargaEnLinea etiqueta={"Cargando adjunto…"} />;
  if (esPdf || rota) {
    return (
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => void abrir()} title={`Vista previa · ${nombre}`}>
        {esPdf ? '📄 Ver PDF adjunto' : `🖼 Ver ${nombre}`}
      </button>
    );
  }
  return (
    <button type="button" onClick={() => void abrir()} title={`Vista previa · ${nombre}`}
      style={{ padding: 0, border: 0, background: 'transparent', cursor: 'zoom-in' }}>
      <img src={url} alt="Adjunto de la SP" onError={() => setRota(true)}
        style={{ maxWidth: 240, maxHeight: 240, borderRadius: 8, border: '1px solid var(--border)', display: 'block' }} />
    </button>
  );
}

/** 12/11/2026: miniatura de un archivo ELEGIDO (aún sin subir), con vista previa al tocarla. */
function MiniaturaArchivoLocal({ file, size = 64 }: { file: File; size?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const esImagen = file.type.startsWith('image/');
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  if (!url) return null;
  return (
    <button type="button" onClick={() => previewArchivo(url, file.name)} title={`Vista previa · ${file.name}`}
      style={{ padding: 0, border: '1px solid var(--border)', borderRadius: 6, background: 'var(--surface-2)', cursor: 'zoom-in', width: size, height: size, overflow: 'hidden', flex: '0 0 auto', display: 'grid', placeItems: 'center' }}>
      {esImagen
        ? <img src={url} alt={file.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        : <span style={{ fontSize: size > 50 ? '1.6rem' : '1rem' }}>📄</span>}
    </button>
  );
}

/* ─────────────────────────────────────────────
   Modal: Crear orden
   ───────────────────────────────────────────── */
/** ¿La categoría es de Cocina? Víveres o Artículos de Limpieza / Higiene (sin acentos). */
/** Categorías que entran a la Solicitud de mercado.
 *
 *  Es la MISMA definición que usa la Distribución de comidas para saber qué es
 *  comida (`esCategoriaViveres`), más higiene. Antes aquí solo entraban víveres y
 *  limpieza, y eso dejaba un hueco raro: la cocina podía CONSUMIR una hortaliza
 *  o una proteína, pero al restablecer el mercado esos productos no aparecían
 *  para pedirlos. Se gastaban y no se reponían. */
function esViveresOLimpieza(cat?: string | null): boolean {
  const c = normalizarBusqueda(cat);
  return ['aliment', 'viver', 'carne', 'proteina', 'limpi', 'higiene',
          'hortaliza', 'legumbre', 'verdura'].some((k) => c.includes(k));
}

/** Texto listo para comparar: sin mayúsculas, sin acentos y sin espacios de sobra.
 *  Sin quitar los acentos, buscar "viveres" no encuentra "VÍVERES" ni "aji" el
 *  "AJÍ DULCE": el usuario escribe sin tildes y la lista se ve vacía. */
function normalizarBusqueda(s?: string | null): string {
  let t = (s ?? '').toLowerCase().trim();
  try { t = t.normalize('NFD').replace(/\p{Diacritic}/gu, ''); } catch { /* se compara sin normalizar */ }
  return t;
}

interface CrearOrdenModalProps {
  productos: Producto[];
  usuario: Usuario | null;
  authEmail: string;
  /** Si viene true, abre en modo MERCADO (botón «Solicitud de mercado»): precarga
   *  víveres + limpieza como checklist, unidad/solicitante COCINA y orden URGENTE. */
  mercadoInicial?: boolean;
  /** Compra FIJA de la que sale (12/11/2026): precarga sus productos con las cantidades
   *  de la última vez, su solicitante, finalidad y urgencia, y queda amarrada a ella. */
  compraFija?: CompraFija | null;
  /** Rol de quien crea (si `usuario` todavía no cargó). Decide los nombres genéricos. */
  rol?: string | null;
  onClose: () => void;
  onCreated: () => void;
}
function CrearOrdenModal({
  productos,
  usuario,
  authEmail,
  mercadoInicial,
  compraFija,
  rol,
  onClose,
  onCreated,
}: CrearOrdenModalProps) {
  const [items, setItems] = useState<ItemOrden[]>([]);
  // NOMBRES GENÉRICOS (31/10/2026 · flujo nuevo): con la revisión de Almacén encendida, quien
  // NO es analista de compras (ni admin) escribe lo que necesita con un nombre general, sin
  // elegir ni crear productos del inventario. El analista le pone el producto al cotizar.
  // `null` mientras se lee el interruptor: no se muestra ningún buscador hasta saberlo.
  const [revisionAlmacenActiva, setRevisionAlmacenActiva] = useState<boolean | null>(null);
  useEffect(() => {
    let vivo = true;
    void interruptorActivo(CLAVE_INTERRUPTOR_REVISION_ALMACEN).then((v) => { if (vivo) setRevisionAlmacenActiva(v); });
    return () => { vivo = false; };
  }, []);
  const rolCreador = usuario?.role ?? rol ?? null;
  const modoGenerico = spConNombresGenericos({ revisionAlmacenActiva: revisionAlmacenActiva === true, rol: rolCreador, mercado: !!compraFija });
  const cargandoModo = revisionAlmacenActiva === null && !compraFija;
  // Alta de un nombre genérico (inputs NO controlados: un re-render no corta lo tecleado).
  const genNombreRef = useRef<HTMLInputElement>(null);
  const genCantRef = useRef<HTMLInputElement>(null);
  const [genUnidad, setGenUnidad] = useState('und');
  // Sugerencia (12/11/2026): mientras se escribe, los productos del inventario que se le
  // parecen. Tocar uno pone ESE nombre (así al cotizar se liga solo al producto que existe).
  const [genTexto, setGenTexto] = useState('');
  const fichasGeneral = useMemo(
    () => (modoGenerico ? productos.filter((p) => (p.almacen ?? 'General') === 'General') : []),
    [modoGenerico, productos],
  );
  const genTextoListo = normalizarNombreGenerico(genTexto);
  const genExacto = useMemo(
    () => (genTextoListo.length >= 3 ? productoMismoNombre(genTextoListo, fichasGeneral) : null),
    [genTextoListo, fichasGeneral],
  );
  const genParecidos = useMemo(
    () => (genTextoListo.length >= 3 ? productosParecidos(genTextoListo, fichasGeneral, 5) : []),
    [genTextoListo, fichasGeneral],
  );
  function usarNombreSugerido(p: Producto) {
    if (genNombreRef.current) genNombreRef.current.value = p.nombre;
    setGenTexto(p.nombre);
    if (p.unidad) setGenUnidad(p.unidad);
    genCantRef.current?.focus();
    genCantRef.current?.select();
  }
  function agregarGenerico() {
    const nombre = normalizarNombreGenerico(genNombreRef.current?.value);
    if (nombre.length < 3) { toast('Escribe qué necesitas (nombre general, mínimo 3 letras)', 'error'); genNombreRef.current?.focus(); return; }
    const cant = Number((genCantRef.current?.value ?? '1').replace(',', '.'));
    const r = agregarNombreGenerico(items, { nombre, cantidad: Number.isFinite(cant) && cant > 0 ? cant : 1, unidad: genUnidad });
    setItems(r.items);
    if (r.repetido) setCantEdit({}); // el número manda tras sumar: se olvida el texto crudo
    toast(r.repetido ? `«${nombre}» ya estaba en la solicitud: se sumó la cantidad` : `«${nombre}» agregado a la solicitud`, r.repetido ? 'info' : 'success');
    if (genNombreRef.current) { genNombreRef.current.value = ''; genNombreRef.current.focus(); }
    if (genCantRef.current) genCantRef.current.value = '1';
    setGenTexto('');
  }
  // Texto crudo de cada cantidad (permite escribir decimales como 0,5 sin perder el punto).
  const [cantEdit, setCantEdit] = useState<Record<string, string>>({});
  // Buscador DENTRO de la lista ya cargada. La Solicitud de mercado pasa de 60
  // renglones: sin filtro, marcar un producto o corregirle la cantidad obliga a
  // recorrer todo el scroll a ojo. Filtrar solo esconde: nada sale de la
  // solicitud, y lo escondido se guarda igual con lo que se le haya puesto.
  const [filtroItems, setFiltroItems] = useState('');
  const [notas, setNotas] = useState(compraFija?.nota ?? '');
  // Lectura del DOM al guardar: el guardado toma SIEMPRE lo que está escrito en
  // pantalla (solicitante, finalidad y nota), aunque algún re-render del modal no
  // haya sincronizado el estado. Es la fuente de verdad al crear la orden.
  const formRef = useRef<HTMLDivElement>(null);
  // Productos del inventario + los nuevos creados al vuelo en este modal.
  const [extraProductos, setExtraProductos] = useState<Producto[]>([]);
  const allProductos = useMemo(() => [...productos, ...extraProductos], [productos, extraProductos]);
  // Opciones del buscador de productos memoizadas: si se recalculan inline en cada
  // render (al teclear en Solicitante/Finalidad), el SearchSelect se rehace y el
  // input pierde el foco a las pocas letras. Memoizado, el tecleo es fluido.
  const prodOptions = useMemo(
    // Con el código anterior al final: quien busca por «GEN-179» sigue encontrando el producto.
    () => allProductos.map((p) => ({
      value: p.id,
      label: `${p.sku} · ${p.nombre}${p.sku_anteriores?.length ? ` (antes ${p.sku_anteriores.join(', ')})` : ''}`,
    })),
    [allProductos],
  );
  const [prodSelectId, setProdSelectId] = useState<string>(productos[0]?.id ?? '');
  const [codigo, setCodigo] = useState<string>('…');
  const [submitting, setSubmitting] = useState(false);
  // Prioridad: marca la OP como URGENTE. En MERCADO arranca marcada (editable).
  const [urgente, setUrgente] = useState(compraFija ? compraFija.urgente : !!mercadoInicial);
  // 04/11/2026: dónde entrega el delivery (le sale «Entregar en la sede: …»).
  const [sedeEntrega, setSedeEntrega] = useState<'los_pinos' | 'matanza'>('los_pinos');
  // Imágenes/PDF adjuntos opcionales (fotos del repuesto/equipo solicitado): hasta 4.
  // La 1ª va como imagen principal (imagen_path); el resto a los adjuntos de la OP.
  const MAX_IMG_SOLICITUD = 4;
  const [imagenFiles, setImagenFiles] = useState<File[]>([]);
  function agregarImagenesSolicitud(files: File[]) {
    const validos = files.filter((f) => {
      if (f.type !== 'application/pdf' && !f.type.startsWith('image/')) { toast(`"${f.name}": debe ser imagen o PDF`, 'error'); return false; }
      if (f.size > 10 * 1024 * 1024) { toast(`"${f.name}": máximo 10 MB`, 'error'); return false; }
      return true;
    });
    setImagenFiles((prev) => {
      const clave = (f: File) => `${f.name}-${f.size}`;
      const vistos = new Set(prev.map(clave));
      const nuevos = validos.filter((f) => !vistos.has(clave(f)));
      const cupo = Math.max(0, MAX_IMG_SOLICITUD - prev.length);
      if (nuevos.length > cupo) toast(`Máximo ${MAX_IMG_SOLICITUD} imágenes por solicitud.`, 'error');
      return [...prev, ...nuevos.slice(0, cupo)];
    });
  }

  // MERCADO: solicitud para restablecer el mercado de Cocina. Se activa SOLO desde el
  // botón «Solicitud de mercado» (mercadoInicial): trae TODOS los productos de categoría
  // Víveres y Artículos de Limpieza / Higiene como checklist con cantidad editable. La
  // unidad y el solicitante quedan en COCINA (editables) y la orden se marca URGENTE.
  const [mercado] = useState(!!mercadoInicial);
  const mercadoCargado = useRef(false);
  // De qué solicitud salieron las cantidades sugeridas (para decirlo en pantalla).
  const [mercadoPrevio, setMercadoPrevio] = useState<{ codigo: string; fecha: string } | null>(null);
  // COMPRA FIJA (12/11/2026): si la plantilla tiene lista de materiales establecida,
  // se usa EXCLUSIVAMENTE esa lista y sus cantidades (sin traer compras anteriores ni mercado).
  const [fijaPrevio, setFijaPrevio] = useState<{ codigo: string; fecha: string } | null>(null);
  const fijaCargada = useRef(false);
  useEffect(() => {
    if (!compraFija || fijaCargada.current) return;
    const tieneLista = compraFija.productos.length > 0;
    if (!tieneLista && !productos.length) return;
    fijaCargada.current = true;
    let vivo = true;
    void (async () => {
      if (tieneLista) {
        if (!vivo) return;
        setItems(renglonesDePlantilla(compraFija, productos, new Map()));
        setFijaPrevio(null);
        return;
      }
      const previo = await ultimosItemsDe(compraFija).catch(() => ({ items: [], codigo: null, fecha: null }));
      if (!vivo) return;
      setItems(renglonesDePlantilla(compraFija, productos, cantidadesPrevias(previo.items)));
      if (previo.codigo && previo.fecha) setFijaPrevio({ codigo: previo.codigo, fecha: previo.fecha });
    })();
    return () => { vivo = false; };
  }, [compraFija, productos]);

  useEffect(() => {
    if (!mercadoInicial || compraFija || mercadoCargado.current) return;
    // Los productos llegan por una consulta ASINCRÓNICA de la página. Antes este
    // efecto corría una sola vez al montar y se marcaba como hecho pase lo que
    // pase: si en ese instante la lista todavía estaba vacía, el mercado quedaba
    // VACÍO PARA SIEMPRE, aunque el aviso dijera que se habían traído todos los
    // víveres. Ahora no se da por cargado hasta que hay algo que cargar.
    if (!productos.length) return;
    mercadoCargado.current = true;

    let vivo = true;
    void (async () => {
      // La solicitud de mercado anterior: sus cantidades son la mejor sugerencia
      // que hay, porque son las que de verdad se compraron la vez pasada.
      // `getUltimaCompraMercado` existía en el repositorio desde hace tiempo y
      // nadie la llamaba; esta pantalla es su consumidor natural.
      let previo: Orden | null = null;
      try { previo = await getUltimaCompraMercado(); } catch { /* sin sugerencias, no es grave */ }
      if (!vivo) return;

      const cantPrevia = new Map<string, number>();
      for (const it of (previo?.items ?? [])) {
        const cant = Number(it.cantidad) || 0;
        if (cant <= 0) continue;
        if (it.productoId) cantPrevia.set(it.productoId, cant);
        if (it.sku) cantPrevia.set(it.sku, cant);
      }

      const base = productos.filter((p) => p.estado === 'activo' && esViveresOLimpieza(p.categoria));
      const yaEsta = new Set(base.map((p) => p.id));
      // Lo que se compró la vez pasada y hoy NO entra por categoría igual se trae:
      // si hizo falta el mes pasado, hace falta ahora. Sin esto, un producto que
      // cambió de categoría desaparece del mercado sin que nadie lo note.
      const rezagados = previo
        ? productos.filter((p) => p.estado === 'activo' && !yaEsta.has(p.id)
            && (cantPrevia.has(p.id) || cantPrevia.has(p.sku)))
        : [];

      setItems([...base, ...rezagados].map((p) => ({
        productoId: p.id, sku: p.sku, nombre: p.nombre,
        cantidad: cantPrevia.get(p.id) ?? cantPrevia.get(p.sku) ?? 1,
        precio: 0, unidad: p.unidad, comprar: true, finalidad: FINALIDAD_MERCADO,
      })));
      if (previo?.codigo) setMercadoPrevio({ codigo: previo.codigo, fecha: previo.created_at });
    })();
    return () => { vivo = false; };
  }, [mercadoInicial, compraFija, productos]);

  // Alta rápida de un producto que aún no existe en inventario (datos mínimos;
  // el resto se completa luego desde el módulo de inventario).
  const [nuevoOpen, setNuevoOpen] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoCategoria, setNuevoCategoria] = useState('');
  const [nuevoUnidad, setNuevoUnidad] = useState('und');
  const [creandoNuevo, setCreandoNuevo] = useState(false);
  // Ref al input de nombre: tras crear, lo limpiamos y re-enfocamos SIN cerrar el
  // formulario, para poder cargar varios productos nuevos seguidos.
  const nuevoNombreRef = useRef<HTMLInputElement>(null);

  // ── Aviso de producto parecido ────────────────────────────────────
  // El índice único solo frena el nombre IDÉNTICO, y los duplicados reales
  // nunca lo son: «FILTRO HIDRAULICO RETORNO» contra «FILTRO HIDRÁULICO DE
  // RETORNO 14509379» es el mismo repuesto escrito por dos personas. Antes de
  // crear se consulta el inventario y, si hay algo parecido, se pregunta.
  const [parecidos, setParecidos] = useState<ProductoParecido[]>([]);
  const [altaPendiente, setAltaPendiente] = useState<{ nombre: string; categoria: string } | null>(null);

  /** Agrega a la solicitud un producto que YA existe (sale del aviso de parecidos). */
  function usarProductoExistente(p: ProductoParecido) {
    setProdSelectId(p.id);
    setItems((prev) => prev.some((i) => i.productoId === p.id)
      ? prev
      : [...prev, { productoId: p.id, sku: p.sku, nombre: p.nombre, cantidad: 1, precio: 0, unidad: p.unidad, comprar: true }]);
    setParecidos([]); setAltaPendiente(null);
    toast(`Se agregó «${p.nombre}» (${p.sku}), que ya estaba en el inventario`, 'success');
    setNuevoNombre('');
    if (nuevoNombreRef.current) { nuevoNombreRef.current.value = ''; nuevoNombreRef.current.focus(); }
  }

  /** Puerta: mira si ya hay algo parecido antes de dar de alta. */
  async function crearProductoNuevo() {
    // Fuente de verdad: el DOM (inputs NO controlados), no el estado React — así un
    // re-render pesado del modal no pisa lo tecleado (antes el nombre salía "cortado
    // a medias": se escribía el material y no aparecía hasta borrar una letra).
    const nombre = (nuevoNombreRef.current?.value ?? nuevoNombre).trim().toUpperCase();
    if (!nombre) { toast('Escribe el nombre del producto', 'error'); return; }
    // En MERCADO los productos nuevos entran SIEMPRE como VÍVERES (para que queden
    // disponibles en Cocina); fuera de MERCADO, la categoría elegida.
    const categoria = mercado ? 'VÍVERES' : nuevoCategoria.trim().toUpperCase();
    if (!esCategoriaReal(categoria)) { toast(MENSAJE_CATEGORIA_OBLIGATORIA, 'error'); document.getElementById('op-nuevo-categoria')?.focus(); return; }
    setCreandoNuevo(true);
    try {
      const similares = await buscarProductosParecidos(nombre, categoria);
      if (similares.length) {
        // Hay candidatos: se pregunta en vez de crear. La creación sigue en
        // `crearProductoAhora`, que es lo que dispara «crear igual».
        setParecidos(similares);
        setAltaPendiente({ nombre, categoria });
        return;
      }
    } finally {
      setCreandoNuevo(false);
    }
    await crearProductoAhora(nombre, categoria);
  }

  /** El alta de verdad. Se llama sin parecidos, o tras confirmarlos. */
  async function crearProductoAhora(nombre: string, categoria: string) {
    // Nombres genéricos: desde la SP no se dan de alta productos (los crea el analista al cotizar).
    if (modoGenerico) return;
    setCreandoNuevo(true);
    try {
      // SKU correlativo por categoría: prefijo de 3 letras + Nº incremental (p. ej.
      // PROTEINA → PRO-001), con contador PERSISTENTE en la base (no reutiliza números
      // ni colisiona entre usuarios). Una categoría nueva entra antes al catálogo.
      categoria = await asegurarCategoria(categoria);
      const sku = await nextSku(categoria);
      const creado = await createProducto({
        sku,
        nombre,
        categoria,
        unidad: nuevoUnidad.trim() || 'und',
        stock: 0,
        stock_min: 0,
        precio: 0,
        almacen: nuevoAlmacen,
        estado: 'activo',
      });
      setExtraProductos((prev) => [...prev, creado]);
      setProdSelectId(creado.id);
      // Agregar de una vez a la solicitud.
      setItems((prev) => prev.some((i) => i.productoId === creado.id)
        ? prev
        : [...prev, { productoId: creado.id, sku: creado.sku, nombre: creado.nombre, cantidad: 1, precio: 0, unidad: creado.unidad, comprar: true }]);
      toast(`Producto "${creado.nombre}" creado y añadido · carga otro o cierra`, 'success');
      // Se cierra el aviso de parecidos (si el alta venía de ahí) y se deja el
      // formulario abierto para cargar otro.
      setParecidos([]); setAltaPendiente(null);
      setNuevoNombre('');
      if (nuevoNombreRef.current) { nuevoNombreRef.current.value = ''; nuevoNombreRef.current.focus(); }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo crear el producto', 'error');
    } finally {
      setCreandoNuevo(false);
    }
  }

  // Solicitante (persona) y Unidad solicitante: por defecto los del usuario logueado,
  // pero EDITABLES — un analista puede registrar la solicitud a nombre de otra persona.
  const [solicitanteNombre, setSolicitanteNombre] = useState(compraFija?.solicitante || (mercadoInicial ? 'COCINA' : (usuario?.nombre ?? authEmail).toUpperCase()));
  const [unidadSolicitante, setUnidadSolicitante] = useState(compraFija?.unidad_solicitante || (mercadoInicial ? 'COCINA' : (usuario?.departamento ?? '').toUpperCase()));

  // Catálogos para el alta de producto nuevo (unidades del inventario).
  // Inventario único: el producto nuevo entra siempre al Inventario General ('General' en BD).
  const nuevoAlmacen = 'General';
  const [unidadesList, setUnidadesList] = useState<string[]>([]);
  // Catálogo gestionable de la OP: unidades solicitantes.
  const [unidadOpciones, setUnidadOpciones] = useState<string[]>([]);
  // Alta de unidad nueva desde el propio formulario (campo «¿No está?» + botón Añadir).
  const [nuevaUnidad, setNuevaUnidad] = useState('');
  const [addingUnidad, setAddingUnidad] = useState(false);
  // Input no-controlado vía ref: el DOM conserva lo tecleado aunque el modal
  // re-renderice. Leemos el valor del DOM al añadir y lo limpiamos por ref (sin
  // `key` que remonte el campo, que cortaba el texto a la primera letra).
  const nuevaUnidadRef = useRef<HTMLInputElement>(null);

  // Carga (y recarga, en vivo) las opciones del catálogo de la OP.
  const cargarCatalogosOP = useCallback(async () => {
    const uns = await listActivosPedido('unidad_solicitante').catch(() => [] as string[]);
    setUnidadOpciones(uns);
  }, []);

  useEffect(() => {
    nextCodigo().then(setCodigo).catch(() => setCodigo('SP-?'));
    getUnidades().then((u) => { setUnidadesList(u); setNuevoUnidad((prev) => (u.includes(prev) ? prev : (u[0] ?? 'und'))); }).catch(() => setUnidadesList(['und']));
    void cargarCatalogosOP();
  }, [cargarCatalogosOP]);
  // En vivo: si se agregan/editan unidades o clasificaciones (aquí o en el catálogo), se reflejan al instante.
  useRealtime(['pedido_catalogos'], () => { void cargarCatalogosOP(); });

  const limpiarNuevaUnidad = () => { setNuevaUnidad(''); if (nuevaUnidadRef.current) nuevaUnidadRef.current.value = ''; };

  // Agrega la unidad escrita al catálogo y la deja seleccionada (sin cerrar el formulario).
  async function agregarUnidadNueva() {
    // Fuente de verdad: el DOM (input no controlado), no el estado React.
    const v = (nuevaUnidadRef.current?.value ?? nuevaUnidad).trim().toUpperCase();
    if (!v) { toast('Escribe la unidad nueva', 'error'); return; }
    if (unidadOpciones.some((u) => u.toLowerCase() === v.toLowerCase())) {
      setUnidadSolicitante(v); limpiarNuevaUnidad();
      toast('Esa unidad ya existía; la seleccioné', 'info');
      return;
    }
    setAddingUnidad(true);
    try {
      await addCatalogoPedido('unidad_solicitante', v);
      await cargarCatalogosOP();
      setUnidadSolicitante(v);
      limpiarNuevaUnidad();
      toast('Unidad agregada al catálogo', 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo agregar la unidad', 'error');
    } finally {
      setAddingUnidad(false);
    }
  }

  function addItem() {
    const p = allProductos.find((x) => x.id === prodSelectId);
    if (p) agregarProducto(p);
  }

  /** Agrega un producto del inventario a la solicitud (o le suma 1 si ya estaba). */
  function agregarProducto(p: Producto) {
    if (modoGenerico) return; // SP con nombres genéricos: no se casa a productos del inventario
    // El número manda tras (re)agregar: olvidamos el texto crudo de esa cantidad.
    setCantEdit((m) => { const n = { ...m }; delete n[p.id]; return n; });
    // Confirmación en pantalla: antes el producto entraba a la lista en silencio y,
    // si la tabla quedaba fuera de la vista, no se sabía si «Añadir» había hecho algo.
    // Se avisa ANTES del setItems (y no dentro) para no duplicar el mensaje.
    const yaEnLista = items.find((i) => i.productoId === p.id);
    if (yaEnLista) toast(`«${p.nombre}» ya estaba en la solicitud · cantidad: ${yaEnLista.cantidad + 1}`, 'info');
    else toast(`«${p.nombre}» agregado a la solicitud`, 'success');
    setItems((prev) => {
      const ex = prev.find((i) => i.productoId === p.id);
      if (ex) {
        return prev.map((i) =>
          i.productoId === p.id ? { ...i, cantidad: i.cantidad + 1 } : i
        );
      }
      // Precio inicia en 0; el precio real lo fija la oferta del proveedor.
      // comprar=true por defecto: se puede desmarcar para no comprarlo.
      return [
        ...prev,
        {
          productoId: p.id, sku: p.sku, nombre: p.nombre, cantidad: 1, precio: 0,
          unidad: p.unidad, comprar: true,
          // Arranca con la marca/modelo de la ficha del producto: si ya se sabe cuál
          // es, no hay que volver a escribirla; y si hace falta otra, se cambia aquí.
          marca: p.marca ?? null, modelo: p.modelo ?? null,
        },
      ];
    });
  }

  function updateItem(idx: number, patch: Partial<ItemOrden>) {
    setItems((prev) => prev.map((i, k) => (k === idx ? { ...i, ...patch } : i)));
  }
  function removeItem(idx: number) {
    setItems((prev) => prev.filter((_, k) => k !== idx));
  }

  // Renglones que se ven, cada uno con su posición REAL en `items`. `updateItem` y
  // `removeItem` trabajan sobre esa posición: si se mapeara el índice de la lista
  // ya filtrada, escribir con el buscador puesto editaría o borraría otro renglón.
  const itemsVisibles = useMemo(() => {
    const todos = items.map((it, idx) => ({ it, idx }));
    const q = normalizarBusqueda(filtroItems);
    if (!q) return todos;
    return todos.filter(({ it }) => normalizarBusqueda(`${it.nombre ?? ''} ${it.sku ?? ''}`).includes(q));
  }, [items, filtroItems]);

  // Lo que se escribe en el buscador de la lista y NO está cargado, pero SÍ existe en el
  // inventario: se ofrece para añadirlo ahí mismo. Antes ese buscador decía «ningún
  // producto coincide» y parecía que el producto no existía, cuando el que busca en
  // todo el inventario es el de «+ Añadir», más abajo.
  const sugeridosInventario = useMemo(() => {
    const q = normalizarBusqueda(filtroItems);
    if (q.length < 2) return [];
    const enLista = new Set(items.map((i) => i.productoId).filter(Boolean));
    return allProductos
      .filter((p) => !enLista.has(p.id) && normalizarBusqueda(`${p.nombre ?? ''} ${p.sku ?? ''}`).includes(q))
      .slice(0, 8);
  }, [filtroItems, items, allProductos]);

  async function handleSubmit() {
    if (!items.length) {
      toast('Añade al menos un producto', 'error');
      return;
    }
    if (!items.some((i) => i.comprar !== false)) {
      toast('Marca al menos un artículo a comprar', 'error');
      return;
    }
    // Fuente de verdad = lo que está escrito en pantalla AHORA (leído del DOM,
    // antes de cualquier re-render del submit). Cae al estado si no hay DOM.
    const root = formRef.current;
    const solDom = root?.querySelector('input[name="op-solicitante"]') as HTMLInputElement | null;
    const notaDom = root?.querySelector('textarea[name="op-nota"]') as HTMLTextAreaElement | null;
    const finDoms = root ? (Array.from(root.querySelectorAll('input[data-fin-idx]')) as HTMLInputElement[]) : [];
    const solicitanteFinal = ((solDom?.value ?? solicitanteNombre) || '').toUpperCase().trim();
    const notaFinal = ((notaDom?.value ?? notas) || '').trim();
    // La nota es obligatoria (12/10/2026): es lo que Tesorería lee al pagar para saber
    // para qué es la compra y quién la pidió.
    if (notaFinal.replace(/\s+/g, '').length < 5) {
      toast('Escribe la nota: para qué es y quién lo pidió. Tesorería la ve al pagar.', 'error');
      notaDom?.focus();
      return;
    }
    const itemsLeidos = items.map((it, idx) => {
      const dom = finDoms.find((d) => d.dataset.finIdx === String(idx));
      const base = dom ? { ...it, finalidad: dom.value } : it;
      // En MERCADO, si no se escribió finalidad puntual, se hereda la general.
      if (mercado && !base.finalidad?.trim()) return { ...base, finalidad: FINALIDAD_MERCADO };
      return base;
    });
    setSubmitting(true);
    try {
      // Nombres genéricos: se vuelve a leer el interruptor al guardar (pudo cambiar con el
      // modal abierto). Si toca genérica, ningún renglón sale casado a un producto.
      const genericaAhora = spConNombresGenericos({
        revisionAlmacenActiva: compraFija ? false : await interruptorActivo(CLAVE_INTERRUPTOR_REVISION_ALMACEN),
        rol: rolCreador, mercado: !!compraFija,
      });
      const itemsFinal = genericaAhora ? itemsParaSpGenerica(itemsLeidos) : itemsLeidos;
      const email = usuario?.email ?? authEmail;
      // Si la unidad solicitante es nueva, la guardamos en el catálogo para reusarla.
      const unidad = unidadSolicitante.trim();
      if (unidad && !unidadOpciones.some((u) => u.toLowerCase() === unidad.toLowerCase())) {
        await addCatalogoPedido('unidad_solicitante', unidad).catch(() => { /* ya existe / sin permiso */ });
      }
      // La 1ª imagen va como imagen principal (imagen_path); las demás (hasta 4) se
      // suben como adjuntos de la OP después de crearla.
      const imagenPath = imagenFiles[0] ? await subirImagenOrden(imagenFiles[0]) : null;
      const saved = await crearOrden({
        // proveedor_id se asigna luego por el admin durante el flujo de sourcing.
        proveedor_id: null,
        items: itemsFinal,
        notas: notaFinal || null,
        motivo: null,
        finalidad: mercado ? FINALIDAD_MERCADO : (compraFija?.finalidad || null),
        compra_fija_id: compraFija?.id ?? null,
        clasificacion: [],
        urgente,
        imagen_path: imagenPath,
        // El email queda como el de la cuenta que registra (auditoría); el nombre y CI
        // pueden ser los de otra persona (solicitud a su nombre).
        solicitante_email: email,
        solicitante: solicitanteFinal || null,
        unidad_solicitante: unidadSolicitante.trim() || null,
        ci_solicitante: null,
        sede_entrega: sedeEntrega,
      });
      // Imágenes extra (2ª a 4ª) → adjuntos de la OP (se ven en la vista de la solicitud).
      for (const f of imagenFiles.slice(1)) {
        await agregarAdjuntoDirecto('orden', saved.id, f, email ?? 'sistema').catch(() => { /* no bloquea la creación */ });
      }
      if (compraFija) {
        await marcarCompraFijaGenerada(compraFija, { tipo: 'orden', id: saved.id, codigo: saved.codigo })
          .catch(() => toast('La solicitud quedó, pero no se pudo correr la fecha de la compra fija.', 'warning'));
        notify(
          `Compra fija ${saved.codigo} enviada directo a Compras para cotizar`,
          'success',
          { link: '#/app/pedidos?tab=oc', destino: 'admin' },
        );
      } else if (saved.tipo === 'servicio' || saved.items?.some((it) => it.es_servicio)) {
        // Los servicios no tienen existencias que revisar: siguen el flujo normal
        // (Compras aprueba y carga ofertas), igual que una Solicitud de Servicio.
        notify(
          `Solicitud ${saved.codigo} con servicio enviada a Compras para aprobación`,
          'success',
          { link: '#/app/pedidos', destino: 'admin' },
        );
      } else {
        notify(
          `Nueva solicitud de pedido ${saved.codigo} enviada a revisión de Almacén`,
          'success',
          { link: '#/app/pedidos?tab=almacen', destino: 'almacenista' },
        );
      }
      onCreated();
    } catch (e) {
      // Los errores de Supabase no son instancias de Error: igual traen `.message`.
      const msg = e instanceof Error ? e.message : (e as { message?: string })?.message || 'Error al crear';
      toast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={compraFija ? `${compraFija.icono} ${compraFija.nombre} · compra fija` : mercado ? '🛒 Solicitud de mercado (Cocina)' : 'Nueva solicitud de pedido'}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            Cancelar
          </button>
          <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Guardando…' : 'Crear solicitud'}
          </button>
        </>
      }
    >
      <div ref={formRef}>
      <div className="form-grid">
        <div className="form-row">
          <label>Unidad solicitante</label>
          {/* Desplegable de unidades del catálogo (en vivo). */}
          <SearchSelect value={unidadSolicitante} onChange={(v) => setUnidadSolicitante(v.toUpperCase())}
            options={(mercado && !unidadOpciones.includes('COCINA') ? ['COCINA', ...unidadOpciones] : unidadOpciones).map((u) => ({ value: u, label: u }))}
            placeholder="Departamento / unidad que solicita" />
          {/* Alta directa: si la unidad no está, se escribe y se agrega al catálogo de una vez. */}
          <div style={{ display: 'flex', gap: '.4rem', marginTop: '.4rem' }}>
            <input ref={nuevaUnidadRef} className="input" name="op-nueva-unidad" defaultValue=""
              onChange={(e) => { e.target.value = e.target.value.toUpperCase(); setNuevaUnidad(e.target.value); }}
              placeholder="¿No está? Escribe la unidad nueva…"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void agregarUnidadNueva(); } }} />
            <button type="button" className="btn btn-ghost" onClick={() => void agregarUnidadNueva()} disabled={addingUnidad}>
              {addingUnidad ? '…' : '+ Añadir'}
            </button>
          </div>
          <small className="muted">La unidad nueva queda guardada en el catálogo (Categorías → Unidad solicitante).</small>
        </div>
        <div className="form-row">
          <label>Código</label>
          <input className="input mono" value={codigo} disabled />
        </div>
      </div>

      <div className="form-row">
        <label>Solicitante</label>
        {/* NO controlado (sin `value`): el DOM conserva lo tecleado aunque el modal
            re-renderice; el estado se sincroniza para el guardado. Antes, con `value`
            controlado, un re-render pisaba el campo y cortaba el nombre a medias. */}
        <input
          className="input"
          name="op-solicitante"
          autoComplete="off"
          defaultValue={solicitanteNombre}
          onChange={(e) => setSolicitanteNombre(e.target.value.toUpperCase())}
          style={{ textTransform: 'uppercase' }}
          placeholder="Nombre de quien solicita"
        />
      </div>

      {/* Prioridad de la orden: URGENTE. Se refleja en el PDF y la trazabilidad. */}
      <label
        style={{
          display: 'flex', alignItems: 'center', gap: '.6rem', cursor: 'pointer',
          padding: '.7rem .9rem', borderRadius: 8, marginBottom: '1rem',
          border: `1px solid ${urgente ? 'var(--danger)' : 'var(--border)'}`,
          background: urgente ? 'rgba(220,53,69,.12)' : 'transparent',
        }}
      >
        <input type="checkbox" checked={urgente} onChange={(e) => setUrgente(e.target.checked)} />
        <span style={{ fontWeight: 700, letterSpacing: '.02em', color: urgente ? 'var(--danger)' : 'inherit' }}>
          🚨 ORDEN: URGENTE
        </span>
        <span className="muted" style={{ fontSize: '.76rem' }}>Marca esta solicitud como prioritaria.</span>
      </label>

      {compraFija && (
        <div className="card" style={{ padding: '.7rem .9rem', marginBottom: '1rem', borderLeft: '4px solid var(--brand, #ff8a00)' }}>
          <strong>🔁 Compra fija · {compraFija.nombre}</strong>
          <span className="muted" style={{ fontSize: '.8rem' }}>
            {' '}· {compraFija.productos.length > 0
              ? <>lista establecida de <strong>{compraFija.productos.length} material{compraFija.productos.length === 1 ? '' : 'es'}</strong></>
              : fijaPrevio
                ? <>cantidades de la última vez: <strong className="mono">{fijaPrevio.codigo}</strong> ({dateTime(fijaPrevio.fecha)})</>
                : 'cantidades iniciales de las categorías'}. Son editables.
          </span>
        </div>
      )}

      {/* MERCADO: solo se activa desde el botón «Solicitud de mercado» (mercadoInicial).
          Se precarga la lista de víveres + limpieza como checklist más abajo. */}
      {mercado && (
        <div className="card" style={{ padding: '.7rem .9rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap', border: '1px solid var(--brand, #ff8a00)', background: 'rgba(255,138,0,.12)' }}>
          <span style={{ fontWeight: 700, color: 'var(--brand, #ff8a00)' }}>🛒 SOLICITUD DE MERCADO</span>
          <span className="muted" style={{ fontSize: '.78rem', flex: 1, minWidth: 200 }}>
            Se trajeron todos los <strong>víveres</strong> y <strong>artículos de limpieza</strong>. Marca los que necesités y ajusta las cantidades.
          </span>
          <span className="badge" style={{ background: 'var(--brand,#ff8a00)', color: '#111', fontSize: '.66rem', fontWeight: 700 }}>
            Finalidad: {FINALIDAD_MERCADO}
          </span>
          {/* De dónde salen las cantidades. Decirlo importa: si no, parecen
              inventadas y nadie sabe si conviene ajustarlas. */}
          {mercadoPrevio && (
            <div style={{ flexBasis: '100%', display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
              <span className="muted" style={{ fontSize: '.76rem' }}>
                Cantidades traídas del mercado anterior <strong className="mono">{mercadoPrevio.codigo}</strong>
                {' · '}{dateTime(mercadoPrevio.fecha)}. Son editables.
              </span>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setItems((prev) => prev.map((it) => ({ ...it, cantidad: 1 })))}
                title="Descartar las cantidades del mercado anterior y dejar todo en 1"
              >
                ↺ Poner todo en 1
              </button>
            </div>
          )}
        </div>
      )}

      <div className="form-row">
        <label>¿Dónde se entrega? *</label>
        <div className="view-toggle" role="radiogroup" aria-label="Sede donde entrega el delivery" style={{ flexWrap: 'wrap', alignSelf: 'flex-start' }}>
          {SEDES_ENTREGA.map((x) => (
            <button key={x.sede} type="button" role="radio" aria-checked={sedeEntrega === x.sede}
              className={sedeEntrega === x.sede ? 'active' : ''} onClick={() => setSedeEntrega(x.sede)}>
              📍 {x.etiqueta}
            </button>
          ))}
        </div>
        <small className="hint muted" style={{ fontSize: '.72rem' }}>
          Para el delivery: le sale «Dirección de recepción: Almacén {etiquetaSedeEntrega(sedeEntrega)}». Se confirma al aceptar la cotización.
        </small>
      </div>

      <div className="form-row">
        <label>Productos solicitados</label>
        <div className="muted" style={{ fontSize: '.74rem', marginBottom: '.3rem' }}>
          Marca los artículos a comprar e indica la finalidad de cada uno. Los desmarcados quedan en la solicitud pero no se cotizan.
        </div>
        {/* Buscador dentro de la lista ya cargada. Solo esconde renglones: lo que
            no se ve sigue en la solicitud y se guarda igual. */}
        {items.length > 5 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.4rem', flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 200 }}
              placeholder="🔎 Buscar en la lista por nombre o código…"
              value={filtroItems}
              onChange={(e) => setFiltroItems(e.target.value)}
              title="Filtra lo que se muestra. No quita nada de la solicitud."
            />
            {filtroItems.trim() && (
              <>
                <span className="muted" style={{ fontSize: '.76rem', whiteSpace: 'nowrap' }}>
                  {itemsVisibles.length} de {items.length}. El resto sigue en la solicitud.
                </span>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setFiltroItems('')}>
                  ✕ Limpiar
                </button>
              </>
            )}
          </div>
        )}
        <div className="line-picker head" style={{ gridTemplateColumns: '34px 2fr 180px 40px' }}>
          <div title="Comprar">✓</div>
          <div>Producto</div>
          <div>Cantidad</div>
          <div></div>
        </div>
        {/* Scroll propio: la lista puede tener muchos productos (sin tope) sin
            empujar el buscador «+ Añadir» fuera de la vista. */}
        <datalist id="pedidos-unidades-medida">
          {['BULTO', 'CAJA', 'CUÑETE', 'GALON', 'GRAMO', 'KILOGRAMO', 'LITRO', 'METRO', 'PAILA', 'PAQUETE', 'PAR', 'RETAZO', 'ROLLO', 'SACOS', 'UND', 'UNIDAD'].map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>
        <div style={{ maxHeight: 'min(42vh, 360px)', overflowY: 'auto', paddingRight: '.2rem' }}>
          {!!items.length && !itemsVisibles.length && (
            <div className="muted" style={{ fontSize: '.84rem', padding: '.5rem 0' }}>
              Ningún producto de la lista coincide con «{filtroItems.trim()}».
            </div>
          )}
          {!modoGenerico && !cargandoModo && sugeridosInventario.length > 0 && (
            <div className="card" style={{ padding: '.5rem .6rem', marginBottom: '.5rem', background: 'var(--bg-2)' }}>
              <div className="muted" style={{ fontSize: '.76rem', marginBottom: '.35rem' }}>
                No están en esta solicitud, pero sí en el inventario:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.35rem' }}>
                {sugeridosInventario.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => agregarProducto(p)}
                    title={`Añadir ${p.nombre} a la solicitud`}
                  >
                    + Añadir {p.nombre}
                    <span className="muted mono" style={{ fontSize: '.7rem', marginLeft: '.3rem' }}>{p.sku}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <datalist id="pedidos-unidades-medida">
            {['BULTO', 'CAJA', 'CUÑETE', 'GALON', 'GRAMO', 'KILOGRAMO', 'LITRO', 'METRO', 'PAILA', 'PAQUETE', 'PAR', 'RETAZO', 'ROLLO', 'SACOS', 'UND', 'UNIDAD'].map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
          {itemsVisibles.map(({ it, idx }) => {
            const comprar = it.comprar !== false;
            return (
            <div key={`${it.sku}-${idx}`} style={{ opacity: comprar ? 1 : 0.5, marginBottom: '.4rem' }}>
            <div className="line-picker" style={{ gridTemplateColumns: '34px 2fr 180px 40px', marginBottom: 0 }}>
              <input
                type="checkbox"
                checked={comprar}
                title={comprar ? 'Se comprará' : 'No se comprará'}
                onChange={(e) => updateItem(idx, { comprar: e.target.checked })}
                style={{ alignSelf: 'center' }}
              />
              <div>
                <div>{it.nombre}</div>
                {it.nombre_generico
                  ? <div className="muted" style={{ fontSize: '.72rem' }} title="El analista de compras le pone el producto del inventario al cotizar">📝 Nombre genérico</div>
                  : <div className="muted mono" style={{ fontSize: '.72rem' }}>{skuVisible(it.sku)}</div>}
              </div>
              {/* Cantidad + unidad de medida del producto (KG, L, und…). */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '.35rem' }}>
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  step="any"
                  style={{ flex: 1, minWidth: 72 }}
                  value={cantEdit[it.sku] ?? String(it.cantidad)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setCantEdit((m) => ({ ...m, [it.sku]: raw }));
                    const n = Number(raw.replace(',', '.'));
                    if (raw !== '' && Number.isFinite(n) && n > 0) updateItem(idx, { cantidad: n });
                  }}
                  onBlur={() => {
                    const n = Number((cantEdit[it.sku] ?? String(it.cantidad)).replace(',', '.'));
                    const val = Number.isFinite(n) && n > 0 ? n : 1;
                    updateItem(idx, { cantidad: val });
                    setCantEdit((m) => ({ ...m, [it.sku]: String(val) }));
                  }}
                />
                <input
                  className="input mono"
                  list="pedidos-unidades-medida"
                  style={{ width: 86, fontSize: '.78rem' }}
                  placeholder="unidad"
                  maxLength={24}
                  title="Unidad de medida (bulto, caja, KG, und…)"
                  value={it.unidad ?? ''}
                  onChange={(e) => updateItem(idx, { unidad: e.target.value })}
                  onBlur={(e) => updateItem(idx, { unidad: e.target.value.trim() })}
                />
              </div>
              <button
                type="button"
                className="rm"
                title="Quitar"
                onClick={() => removeItem(idx)}
              >
                ✕
              </button>
            </div>
            {/* Finalidad de la compra de este producto en concreto (solo si se va a comprar). */}
            {comprar && (
              <div style={{ marginLeft: 34, display: 'grid', gap: '.3rem', marginTop: '.3rem' }}>
                <input
                  className="input"
                  style={{ width: '100%', fontSize: '.82rem' }}
                  placeholder="Finalidad de este producto (¿para qué se compra?)"
                  data-fin-idx={idx}
                  defaultValue={it.finalidad ?? ''}
                  onChange={(e) => updateItem(idx, { finalidad: e.target.value })}
                />
                {/* Marca y modelo que se NECESITAN. Viajan a la cotización como valor
                    de arranque y, al recibir, se suman a la descripción del producto. */}
                <div style={{ display: 'flex', gap: '.3rem' }}>
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: 0, fontSize: '.82rem' }}
                    placeholder="Marca (opcional)"
                    defaultValue={it.marca ?? ''}
                    onChange={(e) => updateItem(idx, { marca: e.target.value.toUpperCase() || null })}
        />
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: 0, fontSize: '.82rem' }}
                    placeholder="Modelo (opcional)"
                    defaultValue={it.modelo ?? ''}
                    onChange={(e) => updateItem(idx, { modelo: e.target.value.toUpperCase() || null })}
        />
                </div>
              </div>
            )}
            </div>
            );
          })}
        </div>
        {cargandoModo && (
          <CargaModulo tipo="tablero" etiqueta={"Cargando…"} />
        )}
        {/* Flujo nuevo: nombres genéricos (sin inventario). El producto lo pone el analista al cotizar. */}
        {modoGenerico && (
          <div className="card" style={{ padding: '.6rem .7rem', marginTop: '.5rem', display: 'grid', gap: '.45rem' }}>
            <div className="muted" style={{ fontSize: '.76rem' }}>
              📝 Escribe lo que necesitas con un <strong>nombre general</strong> (p. ej. «FILTRO DE ACEITE PARA PLANTA»).
              No se busca ni se crea nada en el inventario: Almacén revisa si lo tiene y el analista de compras
              le pone el producto correcto al cotizar.
            </div>
            <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                ref={genNombreRef}
                className="input"
                style={{ flex: 2, minWidth: 180, textTransform: 'uppercase' }}
                name="op-generico-nombre"
                autoComplete="off"
                aria-label="Nombre general de lo que se necesita"
                placeholder="¿Qué necesitas? *"
                defaultValue=""
                onInput={(e) => setGenTexto(e.currentTarget.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregarGenerico(); } }}
              />
              <input
                ref={genCantRef}
                className="input mono"
                style={{ width: 80 }}
                type="number"
                min={0}
                step="any"
                aria-label="Cantidad"
                defaultValue="1"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregarGenerico(); } }}
              />
              <select className="input" style={{ width: 110 }} aria-label="Unidad" value={genUnidad} onChange={(e) => setGenUnidad(e.target.value)}>
                {[...new Set(['und', ...unidadesList])].filter(Boolean).map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
              <button type="button" className="btn btn-primary btn-sm" onClick={agregarGenerico}>+ Añadir</button>
            </div>
            {genExacto && (
              <small style={{ color: 'var(--success)', fontSize: '.76rem' }}>
                ✓ «{genExacto.nombre}» ya está en el inventario ({genExacto.unidad}): al cotizar se vincula solo a ese producto.
              </small>
            )}
            {genParecidos.length > 0 && (
              <div style={{ fontSize: '.76rem' }}>
                <span className="muted">💡 Sugerencia: en el inventario hay {genParecidos.length === 1 ? 'uno parecido' : 'parecidos'}. Si es ese, tócalo para usar su nombre:</span>
                <div style={{ display: 'flex', gap: '.3rem', flexWrap: 'wrap', marginTop: '.3rem' }}>
                  {genParecidos.map((p) => (
                    <button key={p.id} type="button" className="btn btn-ghost btn-sm" style={{ fontSize: '.74rem' }}
                      title={`Usar «${p.nombre}» (${p.sku})`} onClick={() => usarNombreSugerido(p)}>
                      {p.nombre} <span className="muted">· {p.unidad}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {!modoGenerico && !cargandoModo && (<>
        <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', marginTop: '.5rem' }}>
          <SearchSelect
            style={{ flex: 1 }}
            value={prodSelectId}
            onChange={setProdSelectId}
            options={prodOptions}
            placeholder="Buscar producto por nombre o SKU…"
            emptyText="Ningún producto coincide"
          />
          <button type="button" className="btn btn-ghost" onClick={addItem}>+ Añadir</button>
        </div>

        <div style={{ marginTop: '.5rem' }}>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNuevoOpen((v) => !v)}>
            {nuevoOpen ? '× Cerrar' : '+ Producto nuevo (no existe en inventario)'}
          </button>
          {nuevoOpen && (
            <div className="card" style={{ padding: '.65rem', marginTop: '.4rem', display: 'grid', gap: '.5rem' }}>
              <div className="muted" style={{ fontSize: '.78rem' }}>
                Datos mínimos. Se crea en inventario y lo completas luego (stock, precio…).
              </div>
              {/* NO controlado (defaultValue + ref): el DOM conserva lo tecleado aunque el
                  modal re-renderice; con `value` controlado un re-render pisaba el campo y
                  cortaba el nombre a medias (aparecía al borrar una letra). */}
              <input
                ref={nuevoNombreRef}
                className="input"
                name="op-nuevo-nombre"
                autoComplete="off"
                placeholder="Nombre del producto *"
                defaultValue={nuevoNombre}
                onChange={(e) => setNuevoNombre(e.target.value.toUpperCase())}
                style={{ textTransform: 'uppercase' }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void crearProductoNuevo(); } }}
              />
              <div className="form-grid">
                {mercado ? (
                  <input className="input" value="VÍVERES" disabled title="En MERCADO los productos nuevos entran como VÍVERES y quedan disponibles en Cocina" />
                ) : (
                  <CategoriaProductoSelect id="op-nuevo-categoria" value={nuevoCategoria} onChange={setNuevoCategoria} />
                )}
                <div className="form-row" style={{ margin: 0 }}>
                  <SearchSelect value={nuevoUnidad} onChange={setNuevoUnidad}
                    placeholder="🔍 Unidad…"
                    options={unidadesList.map((u) => ({ value: u, label: u }))} />
                </div>
              </div>
              <div className="form-row" style={{ margin: 0 }}>
                <label style={{ fontSize: '.74rem' }}>Destino</label>
                <input className="input" value="Inventario General" disabled readOnly />
              </div>
              <div>
                <button type="button" className="btn btn-sm btn-primary" onClick={crearProductoNuevo} disabled={creandoNuevo}>
                  {creandoNuevo ? 'Creando…' : 'Crear y añadir a la solicitud'}
                </button>
              </div>
            </div>
          )}
        </div>
        </>)}
      </div>

      <div className="form-row">
        <label>Nota <span style={{ color: 'var(--danger)' }}>*</span> <span className="muted" style={{ fontWeight: 400 }}>· para qué es y quién lo pidió (Tesorería la ve al pagar)</span></label>
        <textarea
          className="textarea"
          name="op-nota"
          required
          placeholder="Ej.: SWITCH SOLICITADO POR JOEL, TÉCNICO DE LAS CÁMARAS, PARA EL CABLEADO DE LAS OFICINAS NUEVAS"
          defaultValue={notas}
          onChange={(e) => setNotas(e.target.value.toUpperCase())}
        />
      </div>

      <div className="form-row">
        <label>Imágenes / PDF <span className="muted">(opcional · hasta {MAX_IMG_SOLICITUD})</span></label>
        <input
          className="input"
          type="file"
          accept="image/*,application/pdf"
          multiple
          disabled={imagenFiles.length >= MAX_IMG_SOLICITUD}
          onChange={(e) => { agregarImagenesSolicitud(Array.from(e.target.files ?? [])); e.target.value = ''; }}
        />
        {imagenFiles.length > 0 && (
          <div style={{ display: 'grid', gap: '.25rem', marginTop: '.4rem' }}>
            {imagenFiles.map((f, i) => (
              <div key={`${f.name}-${f.size}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: '.5rem', fontSize: '.78rem' }}>
                <MiniaturaArchivoLocal file={f} size={56} />
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                <span className="muted mono">{(f.size / 1024).toFixed(0)} KB</span>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setImagenFiles((prev) => prev.filter((_, k) => k !== i))} title="Quitar">✕</button>
              </div>
            ))}
          </div>
        )}
        <small className="muted">Puedes adjuntar hasta {MAX_IMG_SOLICITUD} fotos o PDF del repuesto/equipo solicitado (máx. 10 MB c/u).</small>
      </div>

      <p className="muted" style={{ fontSize: '.78rem', marginTop: '.75rem' }}>
        El precio lo fijará el proveedor al cargar su oferta. La solicitud queda sin monto hasta entonces.
      </p>
      </div>

      {/* Aviso: lo que se va a crear ya podría existir con otro nombre. */}
      {altaPendiente && parecidos.length > 0 && (
        <ProductoParecidoModal
          nombreNuevo={altaPendiente.nombre}
          categoriaNueva={altaPendiente.categoria}
          unidadNueva={nuevoUnidad.trim() || 'und'}
          parecidos={parecidos}
          creando={creandoNuevo}
          onUsarExistente={usarProductoExistente}
          onCrearIgual={() => { void crearProductoAhora(altaPendiente.nombre, altaPendiente.categoria); }}
          onClose={() => { setParecidos([]); setAltaPendiente(null); }}
        />
      )}
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Modal: Editar OC (etapa «cargar ofertas», sin oferta con precio)
   Permite cambiar ítems (cantidad, comprar, agregar/quitar), motivo y finalidad.
   ───────────────────────────────────────────── */
function EditarOrdenModal({
  orden,
  productos,
  actorEmail,
  onClose,
  onSaved,
}: {
  orden: Orden;
  productos: Producto[];
  actorEmail: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [items, setItems] = useState<ItemOrden[]>(() => orden.items.map((i) => ({ ...i })));
  const [cantEdit, setCantEdit] = useState<Record<string, string>>({});
  const [precioEdit, setPrecioEdit] = useState<Record<string, string>>({});
  const [prodSelectId, setProdSelectId] = useState<string>(productos[0]?.id ?? '');
  // El costo de los productos solo se edita cuando la OC ya tiene oferta/precio elegido
  // (oc_creada, confirmada_metodo o cuenta_abierta).
  const editarPrecios = ['oc_creada', 'confirmada_metodo', 'cuenta_abierta'].includes(orden.estado) && Number(orden.total) > 0;
  const tasaGuardadaOc = Number((orden as unknown as { ficha?: { tasa_oc?: number | null } })?.ficha?.tasa_oc) > 0
    ? Number((orden as unknown as { ficha?: { tasa_oc?: number | null } }).ficha!.tasa_oc)
    : null;
  const [tasaAplicada, setTasaAplicada] = useState<number | null>(tasaGuardadaOc);
  const [tasaConv, setTasaConv] = useState(() => (tasaGuardadaOc ? String(tasaGuardadaOc) : ''));
  const [tasaBase, setTasaBase] = useState(() => (tasaGuardadaOc ? String(tasaGuardadaOc) : ''));
  const [tasaBcv, setTasaBcv] = useState(0);
  const [fichaOfertaAceptada, setFichaOfertaAceptada] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    if (!editarPrecios) return;
    getTasaHoy().then((t) => {
      const v = Number(t.usd) || 0;
      if (v > 0) {
        setTasaBcv(v);
        setTasaConv((p) => p || String(v));
        setTasaBase((p) => p || String(v));
      }
    }).catch(() => { /* sin tasa */ });
    supabase
      .from('ofertas_proveedor')
      .select('ficha')
      .eq('orden_id', orden.id)
      .eq('estado', 'aceptada')
      .maybeSingle()
      .then(({ data }) => {
        const fichaOf = (data as { ficha?: Record<string, unknown> | null } | null)?.ficha ?? null;
        setFichaOfertaAceptada(fichaOf);
        const tOc = Number(fichaOf?.tasa_oc);
        if (Number.isFinite(tOc) && tOc > 0) {
          setTasaAplicada(tOc);
          setTasaConv(String(tOc));
          setTasaBase(String(tOc));
        }
      });
  }, [editarPrecios, orden.id]);
  function recalcularPorCambioTasa() {
    const tAnt = Number(tasaBase.replace(',', '.')) || 0;
    const tNueva = Number(tasaConv.replace(',', '.')) || 0;
    if (tAnt <= 0 || tNueva <= 0) { toast('Indica tanto la tasa anterior como la nueva tasa (> 0).', 'error'); return; }
    const factor = tAnt / tNueva;
    const nuevosPrecioEdit: Record<string, string> = {};
    setItems((prev) => prev.map((it) => {
      const cur = Number(it.precio) || 0;
      const nuevo = Math.round(cur * factor * 10000) / 10000;
      nuevosPrecioEdit[it.sku] = String(nuevo);
      return { ...it, precio: nuevo };
    }));
    setPrecioEdit((prev) => ({ ...prev, ...nuevosPrecioEdit }));
    if (descuentoObtNum > 0) {
      const nuevoDesc = Math.round(descuentoObtNum * factor * 100) / 100;
      setDescuentoObt(nuevoDesc > 0 ? String(nuevoDesc) : '');
    }
    setTasaBase(String(tNueva));
    setTasaAplicada(tNueva);
    toast(`Precios recalculados de tasa ${tAnt.toLocaleString('es-VE')} a ${tNueva.toLocaleString('es-VE')}`, 'success');
  }
  function convertirPreciosPorTasa(dividir: boolean) {
    const r = Number(tasaConv.replace(',', '.')) || 0;
    if (r <= 0) { toast('Indica una tasa válida (Bs/$) para convertir.', 'error'); return; }
    const nuevosPrecioEdit: Record<string, string> = {};
    setItems((prev) => prev.map((it) => {
      const cur = Number(it.precio) || 0;
      const nuevo = Math.round((dividir ? cur / r : cur * r) * 10000) / 10000;
      nuevosPrecioEdit[it.sku] = String(nuevo);
      return { ...it, precio: nuevo };
    }));
    setPrecioEdit((prev) => ({ ...prev, ...nuevosPrecioEdit }));
    if (descuentoObtNum > 0) {
      const nuevoDesc = Math.round((dividir ? descuentoObtNum / r : descuentoObtNum * r) * 100) / 100;
      setDescuentoObt(nuevoDesc > 0 ? String(nuevoDesc) : '');
    }
    setTasaBase(String(r));
    setTasaAplicada(r);
    toast(`Precios ${dividir ? 'divididos entre' : 'multiplicados por'} la tasa ${r.toLocaleString('es-VE')}`, 'info');
  }
  function fijarSoloTasa() {
    const tNueva = Number(tasaConv.replace(',', '.')) || 0;
    if (tNueva <= 0) { toast('Indica una nueva tasa válida (> 0).', 'error'); return; }
    setTasaBase(String(tNueva));
    setTasaAplicada(tNueva);
    toast(`Tasa ${tNueva.toLocaleString('es-VE')} fijada sin alterar precios · presiona Guardar cambios`, 'info');
  }
  const subtotalEditado = items.reduce(
    (a, it) => a + (it.comprar !== false ? (Number(it.cantidad) || 0) * (Number(it.precio) || 0) : 0),
    0,
  );
  const exentoEditado = items.reduce(
    (a, it) => a + (it.comprar !== false && it.exento ? (Number(it.cantidad) || 0) * (Number(it.precio) || 0) : 0),
    0,
  );
  const subtotalGravadoEditado = Math.max(0, Math.round((subtotalEditado - exentoEditado) * 100) / 100);
  // Descuento obtenido (monto $) editable: se resta del total (sincroniza la factura).
  const [descuentoObt, setDescuentoObt] = useState(orden.descuento_obtenido != null && orden.descuento_obtenido > 0 ? String(orden.descuento_obtenido) : '');
  const descuentoObtNum = Math.max(0, Number(descuentoObt) || 0);
  // `totalEditado` = base − descuento (SIN impuestos): esto es lo que se envía al backend,
  // que re-suma el IVA/IGTF de la orden. Para MOSTRAR el total real sumamos los impuestos.
  const totalEditado = Math.max(0, Math.round((subtotalEditado - descuentoObtNum) * 100) / 100);
  const factorGravadoEditado = subtotalEditado > 0 ? Math.max(0, subtotalGravadoEditado / subtotalEditado) : 1;
  const baseGravadaNetaEditada = Math.max(0, Math.round(totalEditado * factorGravadoEditado * 100) / 100);
  // Los impuestos se recalculan sobre la base editada, con el MISMO cálculo que
  // usa el backend al guardar. Antes aquí se mostraba el monto guardado tal cual:
  // al cambiar una cantidad, la pantalla prometía un total y se guardaba otro.
  const impPreviosOrden = impuestosDeOrden(orden);
  const baseOrdenPrev = baseNetaDesdeTotal(orden.total, impPreviosOrden);
  // IVA editable en TODA OC con precio (servicios desde el 01/10/2026; productos desde el
  // 10/10/2026, para que el Gerente General corrija todo antes de aprobar): se puede prender,
  // apagar o corregir, en % o en monto. Con un % cargado, el monto sigue a la base mientras
  // no se escriba a mano.
  const ivaEditable = editarPrecios;
  const [conIva, setConIva] = useState(impPreviosOrden.ivaAplicado && impPreviosOrden.ivaMonto > 0);
  const [ivaPct, setIvaPct] = useState(String(impPreviosOrden.ivaPct > 0 ? impPreviosOrden.ivaPct : 16));
  const [ivaMontoStr, setIvaMontoStr] = useState(impPreviosOrden.ivaAplicado && impPreviosOrden.ivaMonto > 0 ? String(impPreviosOrden.ivaMonto) : '');
  // Un monto guardado sin % se escribió a mano: no se recalcula solo.
  const ivaManualRef = useRef(impPreviosOrden.ivaAplicado && impPreviosOrden.ivaMonto > 0 && !(impPreviosOrden.ivaPct > 0));
  // 05/11/2026: precios con el IVA adentro (se guarda pero no suma).
  const [ivaIncluido, setIvaIncluidoState] = useState<boolean>(!!impPreviosOrden.ivaIncluido);
  // Mientras no se toque el IVA ni cambie la base, se respeta el monto guardado tal cual:
  // abrir la orden y guardar otra cosa (una nota) no puede mover el IVA por un centavo de
  // redondeo, porque en una OC ya firmada eso la devolvería al Gerente General.
  const ivaTocadoRef = useRef(false);
  useEffect(() => {
    if (!ivaEditable || !conIva || ivaManualRef.current) return;
    if (!ivaTocadoRef.current && Math.abs(totalEditado - baseOrdenPrev) < 0.005) return;
    const p = Number(ivaPct) || 0;
    setIvaMontoStr(p > 0 && baseGravadaNetaEditada > 0 ? String(ivaDesdePorcentaje(baseGravadaNetaEditada, p, ivaIncluido)) : (p > 0 && exentoEditado > 0 && baseGravadaNetaEditada === 0 ? '0' : ''));
  }, [ivaEditable, conIva, ivaPct, totalEditado, baseOrdenPrev, ivaIncluido, baseGravadaNetaEditada, exentoEditado]);
  function setIvaIncluido(v: boolean) { ivaTocadoRef.current = true; setIvaIncluidoState(v); }
  const ivaPctNum = Math.max(0, Math.min(100, Math.round((Number(ivaPct) || 0) * 100) / 100));
  const ivaMontoNum = conIva ? Math.max(0, Math.round((Number(ivaMontoStr) || 0) * 100) / 100) : 0;
  function onConIva(activo: boolean) {
    // Al prenderlo sin monto, se calcula con el % (no queda «marcado en cero»).
    if (activo && !(Number(ivaMontoStr) > 0)) { ivaManualRef.current = false; ivaTocadoRef.current = true; }
    setConIva(activo);
  }
  function onIvaPct(v: string) { ivaManualRef.current = false; ivaTocadoRef.current = true; setConIva(true); setIvaPct(v); }
  function onIvaMonto(v: string) {
    ivaManualRef.current = true; setConIva(true); setIvaMontoStr(v);
    const m = Number(v) || 0;
    const baseCalc = baseGravadaNetaEditada > 0 ? baseGravadaNetaEditada : totalEditado;
    setIvaPct(m > 0 && baseCalc > 0 ? String(porcentajeDesdeIva(baseCalc, m, ivaIncluido)) : '0');
  }
  const ivaEditado = ivaEditable ? { aplicado: conIva, pct: ivaPctNum, monto: ivaMontoNum, incluido: ivaIncluido } : null;
  const impRecalculados = ivaEditado
    ? recomponerConIva(baseOrdenPrev, totalEditado, impPreviosOrden, ivaEditado)
    : recomponerImpuestos(baseOrdenPrev, totalEditado, impPreviosOrden);
  const impuestosOrden = impRecalculados.impuestos;
  const totalConImpuestos = impRecalculados.total;
  // Datos de cabecera editables de la OP: solicitante, unidad, clasificación, urgencia y notas.
  const [solicitante, setSolicitante] = useState(orden.solicitante ?? '');
  const [ciSolicitante, setCiSolicitante] = useState(orden.ci_solicitante ?? '');
  const [unidadSol, setUnidadSol] = useState(orden.unidad_solicitante ?? '');
  const [clasifSel, setClasifSel] = useState<string[]>(orden.clasificacion ?? []);
  const [urgente, setUrgente] = useState(!!orden.urgente);
  const [notas, setNotas] = useState(orden.notas ?? '');
  const [motivo, setMotivo] = useState(orden.motivo ?? '');
  const [finalidad, setFinalidad] = useState(orden.finalidad ?? '');
  // Condición de pago: editable mientras la OC espera aprobación del GG o está en crédito.
  const condicionEditable = ['oc_creada', 'cuenta_abierta'].includes(orden.estado);
  const infoCreditoPrev = resolverInfoCredito(orden);
  const [creditoDetalle, setCreditoDetalle] = useState<CreditoDetalle | null>(() => {
    return (
      (orden as unknown as { ficha?: { credito?: CreditoDetalle | null } })?.ficha?.credito ??
      (orden as unknown as { oferta_detalle?: { credito?: CreditoDetalle | null } })?.oferta_detalle?.credito ??
      (infoCreditoPrev.configurado
        ? {
            modalidad: infoCreditoPrev.modalidad ?? 'dias',
            dias: infoCreditoPrev.dias,
            primero_recibe: infoCreditoPrev.primeroRecibe,
            fecha_inicio: infoCreditoPrev.fechaInicio,
            fecha_vencimiento: infoCreditoPrev.fechaVencimiento,
          }
        : null)
    );
  });
  const [condicion, setCondicion] = useState(orden.condiciones_pago ?? '');
  // Pago anticipado (adelanto parcial) de la OC de servicio: editable aquí mientras la orden
  // tenga total y no esté pagada/cerrada. No toca caja; se resta del total y el resto queda a
  // crédito (misma lógica que el bloque «Pago anticipado» del detalle). En blanco/0 lo quita.
  const anticipoAplicable = orden.tipo === 'servicio' && Number(orden.total) > 0
    && !['pagada', 'recibida', 'finalizada'].includes(orden.estado);
  const anticipoYaPuesto = (Number(orden.anticipo_monto) || 0) > 0;
  const [anticipoOn, setAnticipoOn] = useState<boolean>(anticipoYaPuesto);
  const [anticipoMoneda, setAnticipoMoneda] = useState<'USD' | 'Bs'>(orden.anticipo_moneda === 'Bs' ? 'Bs' : 'USD');
  const [anticipoMonto, setAnticipoMonto] = useState<string>(orden.anticipo_monto ? String(orden.anticipo_monto) : '');
  // Adjunto (imagen o PDF) de la OP: el actual + uno nuevo para reemplazar + quitar.
  const imagenPathActual = orden.imagen_path ?? null;
  const [imagenFile, setImagenFile] = useState<File | null>(null);
  const [quitarImagen, setQuitarImagen] = useState(false);
  const [unidadOpciones, setUnidadOpciones] = useState<string[]>([]);
  const [clasifOpciones, setClasifOpciones] = useState<string[]>([]);
  const [nuevaUnidad, setNuevaUnidad] = useState('');
  const [addingUnidad, setAddingUnidad] = useState(false);
  useEffect(() => {
    void listActivosPedido('unidad_solicitante').then(setUnidadOpciones).catch(() => setUnidadOpciones([]));
    void listActivosPedido('clasificacion').then(setClasifOpciones).catch(() => setClasifOpciones([]));
  }, []);
  async function agregarUnidadNueva() {
    const v = nuevaUnidad.trim().toUpperCase();
    if (!v) { toast('Escribe la unidad nueva', 'error'); return; }
    if (unidadOpciones.some((u) => u.toLowerCase() === v.toLowerCase())) {
      setUnidadSol(v); setNuevaUnidad('');
      toast('Esa unidad ya existía; la seleccioné', 'info');
      return;
    }
    setAddingUnidad(true);
    try {
      await addCatalogoPedido('unidad_solicitante', v);
      setUnidadOpciones((prev) => [...prev, v].sort());
      setUnidadSol(v); setNuevaUnidad('');
      toast('Unidad agregada al catálogo', 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo agregar la unidad', 'error');
    } finally { setAddingUnidad(false); }
  }
  function toggleClasif(c: string) {
    setClasifSel((prev) => prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]);
  }
  const [saving, setSaving] = useState(false);
  // Productos creados al vuelo en este modal (no existían en inventario).
  const [extraProductos, setExtraProductos] = useState<Producto[]>([]);
  const allProductos = useMemo(() => [...productos, ...extraProductos], [productos, extraProductos]);
  // Alta rápida de producto nuevo (no en inventario), igual que al crear la OP.
  const [nuevoOpen, setNuevoOpen] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoCategoria, setNuevoCategoria] = useState('');
  const [nuevoUnidad, setNuevoUnidad] = useState('und');
  // Inventario único: el producto nuevo entra siempre al Inventario General ('General' en BD).
  const nuevoAlmacen = 'General';
  const [creandoNuevo, setCreandoNuevo] = useState(false);
  const [unidadesList, setUnidadesList] = useState<string[]>([]);
  const nuevoNombreRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    getUnidades().then((u) => { setUnidadesList(u); setNuevoUnidad((p) => (u.includes(p) ? p : (u[0] ?? 'und'))); }).catch(() => setUnidadesList(['und']));
  }, []);
  // Opciones del selector de producto: se arman SOLO cuando cambia la lista.
  const prodOptions = useMemo(
    // Con el código anterior al final: quien busca por «GEN-179» sigue encontrando el producto.
    () => allProductos.map((p) => ({
      value: p.id,
      label: `${p.sku} · ${p.nombre}${p.sku_anteriores?.length ? ` (antes ${p.sku_anteriores.join(', ')})` : ''}`,
    })),
    [allProductos],
  );

  function updateItem(idx: number, patch: Partial<ItemOrden>) {
    setItems((prev) => prev.map((i, k) => (k === idx ? { ...i, ...patch } : i)));
  }
  function removeItem(idx: number) {
    setItems((prev) => prev.filter((_, k) => k !== idx));
  }
  function addItem() {
    const p = allProductos.find((x) => x.id === prodSelectId);
    if (!p) return;
    // Mismo aviso que al crear la solicitud: el usuario tiene que ver que se agregó.
    const yaEnLista = items.find((i) => i.productoId === p.id);
    if (yaEnLista) toast(`«${p.nombre}» ya estaba en la solicitud · cantidad: ${yaEnLista.cantidad + 1}`, 'info');
    else toast(`«${p.nombre}» agregado a la solicitud`, 'success');
    setItems((prev) => prev.some((i) => i.productoId === p.id)
      ? prev.map((i) => (i.productoId === p.id ? { ...i, cantidad: i.cantidad + 1 } : i))
      : [...prev, { productoId: p.id, sku: p.sku, nombre: p.nombre, cantidad: 1, precio: 0, unidad: p.unidad, comprar: true }]);
  }

  // Mismo aviso de producto parecido que en la creación de la solicitud: el
  // índice único solo frena el nombre idéntico, y los duplicados nunca lo son.
  const [parecidos, setParecidos] = useState<ProductoParecido[]>([]);
  const [altaPendiente, setAltaPendiente] = useState<{ nombre: string; categoria: string } | null>(null);

  /** Agrega a la orden un producto que YA existe (sale del aviso de parecidos). */
  function usarProductoExistente(p: ProductoParecido) {
    setProdSelectId(p.id);
    setItems((prev) => prev.some((i) => i.productoId === p.id)
      ? prev
      : [...prev, { productoId: p.id, sku: p.sku, nombre: p.nombre, cantidad: 1, precio: 0, unidad: p.unidad, comprar: true }]);
    setParecidos([]); setAltaPendiente(null);
    toast(`Se agregó «${p.nombre}» (${p.sku}), que ya estaba en el inventario`, 'success');
    setNuevoNombre('');
    if (nuevoNombreRef.current) { nuevoNombreRef.current.value = ''; nuevoNombreRef.current.focus(); }
  }

  /** Puerta: mira si ya hay algo parecido antes de dar de alta. */
  async function crearProductoNuevo() {
    // Fuente de verdad: el DOM (inputs NO controlados), no el estado React — así un
    // re-render pesado del modal no pisa lo tecleado (el nombre "cortado a medias").
    const nombre = (nuevoNombreRef.current?.value ?? nuevoNombre).trim().toUpperCase();
    if (!nombre) { toast('Escribe el nombre del producto', 'error'); return; }
    const categoria = nuevoCategoria.trim().toUpperCase();
    if (!esCategoriaReal(categoria)) { toast(MENSAJE_CATEGORIA_OBLIGATORIA, 'error'); document.getElementById('op-edit-nuevo-categoria')?.focus(); return; }
    setCreandoNuevo(true);
    try {
      const similares = await buscarProductosParecidos(nombre, categoria);
      if (similares.length) { setParecidos(similares); setAltaPendiente({ nombre, categoria }); return; }
    } finally {
      setCreandoNuevo(false);
    }
    await crearProductoAhora(nombre, categoria);
  }

  /** El alta de verdad. Se llama sin parecidos, o tras confirmarlos. */
  async function crearProductoAhora(nombre: string, categoria: string) {
    setCreandoNuevo(true);
    try {
      // SKU correlativo por categoría (prefijo propio de cada categoría + Nº
      // incremental, p. ej. PRO-001), con contador persistente en la base. Una
      // categoría nueva entra antes al catálogo.
      categoria = await asegurarCategoria(categoria);
      const sku = await nextSku(categoria);
      const creado = await createProducto({
        sku, nombre,
        categoria,
        unidad: nuevoUnidad.trim() || 'und',
        stock: 0, stock_min: 0, precio: 0,
        almacen: nuevoAlmacen,
        estado: 'activo',
      });
      setExtraProductos((prev) => [...prev, creado]);
      setProdSelectId(creado.id);
      setItems((prev) => prev.some((i) => i.productoId === creado.id)
        ? prev
        : [...prev, { productoId: creado.id, sku: creado.sku, nombre: creado.nombre, cantidad: 1, precio: 0, unidad: creado.unidad, comprar: true }]);
      toast(`Producto "${creado.nombre}" creado y añadido · carga otro o cierra`, 'success');
      setNuevoNombre('');
      if (nuevoNombreRef.current) { nuevoNombreRef.current.value = ''; nuevoNombreRef.current.focus(); }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo crear el producto', 'error');
    } finally {
      setCreandoNuevo(false);
    }
  }

  async function guardar() {
    if (!items.length) { toast('La OC debe tener al menos un ítem.', 'error'); return; }
    if (!items.some((i) => i.comprar !== false)) { toast('Marca al menos un ítem a comprar.', 'error'); return; }
    if (items.some((i) => !(i.nombre ?? '').trim())) { toast('El nombre del producto no puede quedar vacío.', 'error'); return; }
    if (condicion === 'credito') {
      const errCr = validarCamposCredito('credito', creditoDetalle);
      if (errCr) { toast(errCr, 'error'); return; }
    }
    setSaving(true);
    try {
      // Nombres normalizados (trim). Se sincronizan con el inventario abajo.
      const itemsFinal = items.map((i) => ({ ...i, nombre: (i.nombre ?? '').trim() }));
      // Adjunto: si hay archivo nuevo lo subimos; si se pidió quitar, va a null;
      // si no se tocó, queda undefined (sin cambios). Limpiamos el anterior luego.
      let imagenPatch: string | null | undefined = undefined;
      if (imagenFile) imagenPatch = await subirImagenOrden(imagenFile);
      else if (quitarImagen && imagenPathActual) imagenPatch = null;

      const fichaBase = {
        ...(fichaOfertaAceptada ?? {}),
        ...(((orden as unknown as { ficha?: Record<string, unknown> | null })?.ficha) ?? {}),
      };
      const { credito: _omitCr, ...restoFicha } = (fichaBase as Record<string, unknown>);
      void _omitCr;
      const fichaBaseCred = condicion === 'credito' && creditoDetalle
        ? { ...fichaBase, credito: creditoDetalle }
        : (condicion !== 'credito' ? restoFicha : fichaBase);
      const fichaActualizada = tasaAplicada && tasaAplicada > 0
        ? { ...fichaBaseCred, tasa_oc: tasaAplicada }
        : fichaBaseCred;

      const savedOrden = await actualizarOrdenEditable(orden, {
        items: itemsFinal,
        total: editarPrecios ? Math.round(totalEditado * 100) / 100 : undefined,
        descuento_obtenido: editarPrecios ? descuentoObtNum : undefined,
        iva: ivaEditado ?? undefined,
        motivo: motivo.trim() || null,
        finalidad: finalidad.trim() || null,
        ...(condicionEditable ? { condiciones_pago: condicion || null } : {}),
        ficha: fichaActualizada as any,
        ...(solicitante !== (orden.solicitante ?? '') ? { solicitante: solicitante.trim() || null } : {}),
        ...(ciSolicitante !== (orden.ci_solicitante ?? '') ? { ci_solicitante: ciSolicitante.trim() || null } : {}),
        ...(unidadSol !== (orden.unidad_solicitante ?? '') ? { unidad_solicitante: unidadSol.trim().toUpperCase() || null } : {}),
        clasificacion: clasifSel,
        urgente,
        notas: notas.trim() || null,
        imagen_path: imagenPatch,
      }, actorEmail || 'sistema');

      if (orden.estado === 'cuenta_abierta' && creditoDetalle) {
        await actualizarCondicionCreditoOrden(savedOrden, creditoDetalle, actorEmail || 'sistema');
      }

      // Pago anticipado (adelanto parcial): se aplica sobre la orden YA actualizada (con el
      // total nuevo). Registrar/editar cuando está activo; con 0 (o desmarcado) lo quita.
      // Misma lógica que el bloque «Pago anticipado» del detalle (no toca caja, resto a crédito).
      if (anticipoAplicable && (anticipoOn || anticipoYaPuesto) && Number(savedOrden.total) > 0) {
        const montoAnt = anticipoOn ? (Number(anticipoMonto) || 0) : 0;
        await registrarAnticipoServicio(savedOrden, { monto: montoAnt, moneda: anticipoMoneda }, actorEmail || 'sistema');
      }

      // Si reemplazamos o quitamos, borramos el archivo anterior del bucket (best-effort).
      if (imagenPatch !== undefined && imagenPathActual && imagenPathActual !== imagenPatch) {
        await eliminarImagenOrden(imagenPathActual);
      }

      // Sincroniza con el inventario el nombre de los productos que cambiaron.
      const origPorPid = new Map(orden.items.map((i) => [i.productoId, i.nombre]));
      const cambiados = itemsFinal.filter((i) => i.productoId && i.nombre && i.nombre !== origPorPid.get(i.productoId));
      if (cambiados.length) {
        const res = await Promise.allSettled(cambiados.map((i) => updateProducto(i.productoId!, { nombre: i.nombre })));
        const fallos = res.filter((r) => r.status === 'rejected').length;
        if (fallos) toast(`OC actualizada, pero ${fallos} nombre(s) no se pudo sincronizar con inventario.`, 'error');
        else toast(`Nombre sincronizado con inventario (${cambiados.length}).`, 'success');
      }
      if (orden.estado === 'confirmada_metodo') {
        notify(`OC ${orden.codigo} modificada · vuelve a aprobación del Gerente General`, 'warning', { link: '#/app/pedidos' });
      } else {
        notify(`${orden.estado === 'pendiente' ? 'Solicitud de pedido' : 'OC'} ${orden.codigo} modificada`, 'success', { link: '#/app/pedidos' });
      }
      onSaved();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo modificar la OC', 'error'); setSaving(false); }
  }

  const footer = (
    <>
      <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
      <button className="btn btn-primary" onClick={guardar} disabled={saving}>{saving ? 'Guardando…' : 'Guardar cambios'}</button>
    </>
  );

  const esOp = orden.estado === 'pendiente';
  return (
    <Modal title={`Editar ${esOp ? 'solicitud de pedido' : 'orden'} · ${orden.oc_codigo ?? orden.codigo}`} size="lg" onClose={onClose} footer={footer}>
      <p className="muted" style={{ marginTop: 0, fontSize: '.8rem' }}>
        {orden.estado === 'oc_creada'
          ? 'OC pendiente de aprobación del Gerente General: se puede editar todo — unidad solicitante, solicitante, motivo, finalidad, productos, cantidades, costos, descuento, IVA, condición de pago, clasificación, urgencia, nota y adjunto.'
          : <>Modifica solicitante, unidad, ítems, clasificación y urgencia. {esOp
            ? 'Disponible mientras la solicitud de pedido esté pendiente (antes de aprobarla).'
            : 'Disponible hasta que el Gerente General apruebe la OC.'}</>}
      </p>
      {Number(orden.total) > 0 && (
        <div className="card" style={{ borderColor: 'var(--warning, #f59e0b)', marginBottom: '.6rem', fontSize: '.8rem' }}>
          {editarPrecios
            ? (orden.estado === 'oc_creada'
              ? <>🧾 <strong>Cotización aceptada.</strong> Puedes <strong>agregar productos</strong> (del inventario, abajo en «Buscar producto», o nuevos con «+ Producto nuevo») y <strong>editar cantidades y costo unitario</strong>. Al guardar, la <strong>oferta aceptada se actualiza</strong> con los mismos renglones y precio, el total se recalcula y la OC <strong>sigue pendiente de aprobación del Gerente General</strong>.</>
              : <>⚠ Puedes <strong>editar el costo unitario</strong> de cada producto aquí abajo. Al guardar, el total se recalcula y la OC <strong>vuelve a aprobación del Gerente General</strong>.</>)
            : <>⚠ Esta orden ya tiene una oferta con precio elegida. Si cambias los ítems o cantidades, deberás <strong>volver a evaluar la oferta</strong> para recalcular el monto.</>}
        </div>
      )}

      {/* Cabecera editable de la OP: unidad, código (solo lectura), solicitante y cédula. */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.75rem' }}>
        <div className="form-row" style={{ marginBottom: 0 }}>
          <label>Unidad solicitante</label>
          <SearchSelect value={unidadSol} onChange={(v) => setUnidadSol(v.toUpperCase())}
            options={unidadOpciones.map((u) => ({ value: u, label: u }))}
            placeholder="Departamento / unidad que solicita" />
        </div>
        <div className="form-row" style={{ marginBottom: 0 }}>
          <label>Código</label>
          <input className="input mono" value={orden.oc_codigo ?? orden.codigo} readOnly disabled />
        </div>
      </div>
      <div style={{ display: 'flex', gap: '.5rem', alignItems: 'flex-start', marginTop: '.35rem' }}>
        <input className="input" style={{ flex: 1 }} value={nuevaUnidad}
          onChange={(e) => setNuevaUnidad(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void agregarUnidadNueva(); } }}
          placeholder="¿No está? Escribe la unidad nueva…" disabled={addingUnidad} />
        <button type="button" className="btn btn-ghost" onClick={() => void agregarUnidadNueva()} disabled={addingUnidad}>
          {addingUnidad ? '…' : '+ Añadir'}
        </button>
      </div>
      <small className="muted" style={{ display: 'block', marginBottom: '.6rem' }}>
        La unidad nueva queda guardada en el catálogo (Categorías → Unidad solicitante).
      </small>

      <div className="form-row">
        <label>Solicitante</label>
        <input className="input" autoComplete="off" value={solicitante} onChange={(e) => setSolicitante(e.target.value)}
          placeholder="Nombre de la persona que solicita" />
      </div>

      <div className="form-row">
        <label>Cédula del solicitante</label>
        <input className="input mono" autoComplete="off" value={ciSolicitante} onChange={(e) => setCiSolicitante(e.target.value)}
          placeholder="C.I. del solicitante (opcional)" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '.75rem' }}>
        <div className="form-row" style={{ marginBottom: 0 }}>
          <label htmlFor="editar-orden-motivo">Motivo <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
          <input id="editar-orden-motivo" className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)}
            placeholder="¿Por qué se pide?" />
        </div>
        <div className="form-row" style={{ marginBottom: 0 }}>
          <label htmlFor="editar-orden-finalidad">Finalidad <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
          <input id="editar-orden-finalidad" className="input" value={finalidad} onChange={(e) => setFinalidad(e.target.value)}
            placeholder="¿Para qué se va a usar?" />
        </div>
        {condicionEditable && (
          <div className="form-row" style={{ marginBottom: 0 }}>
            <label htmlFor="editar-orden-condicion">Condición de pago</label>
            <select id="editar-orden-condicion" className="select" value={condicion} onChange={(e) => setCondicion(e.target.value)}>
              <option value="">Contado / anticipado (sin indicar)</option>
              {CONDICIONES_PAGO.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
        )}
        {condicion === 'credito' && (
          <CamposCreditoForm
            value={creditoDetalle}
            onChange={setCreditoDetalle}
            fechaBaseIso={orden.oc_aprobada_en ?? orden.oc_creada_en ?? orden.created_at}
          />
        )}
      </div>

      <div className="form-row">
        <label>Productos solicitados</label>
        <small className="muted" style={{ marginBottom: '.35rem' }}>Marca los artículos a comprar e indica la finalidad de cada uno. Los desmarcados quedan en la solicitud pero no se cotizan.</small>
        {editarPrecios && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem', flexWrap: 'wrap', marginBottom: '.45rem', padding: '.4rem .6rem', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-2)' }}>
            <span className="muted" style={{ fontSize: '.78rem', fontWeight: 600 }}>Tasa anterior:</span>
            <input className="input mono" type="number" min={0} step="any" style={{ width: 95, padding: '.2rem .4rem', height: 'auto' }}
              value={tasaBase} onChange={(e) => setTasaBase(e.target.value)} placeholder="937,35" disabled={saving} title="Tasa BCV con la que se calcularon los precios actuales" />
            <span className="muted" style={{ fontSize: '.78rem', fontWeight: 600 }}>→ Nueva tasa:</span>
            <input className="input mono" type="number" min={0} step="any" style={{ width: 95, padding: '.2rem .4rem', height: 'auto' }}
              value={tasaConv} onChange={(e) => setTasaConv(e.target.value)} placeholder="1100" disabled={saving} title="Nueva tasa a aplicar" />
            <button type="button" className="btn btn-sm btn-primary" onClick={recalcularPorCambioTasa} disabled={saving} title="Recalcula los precios en $ manteniendo el monto en Bs (precio × tasa anterior ÷ nueva tasa)">✓ Aplicar tasa</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={fijarSoloTasa} disabled={saving} title="Guarda esta tasa en la OC sin alterar los precios unitarios actuales">📌 Solo fijar tasa</button>
            {tasaBcv > 0 && Number(tasaConv) !== tasaBcv && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setTasaConv(String(tasaBcv))} disabled={saving}>↻ Hoy ({tasaBcv.toLocaleString('es-VE')})</button>
            )}
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => convertirPreciosPorTasa(true)} disabled={saving} title="Divide los costos unitarios entre la nueva tasa">Bs → $</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => convertirPreciosPorTasa(false)} disabled={saving} title="Multiplica los costos unitarios por la nueva tasa">$ → Bs</button>
          </div>
        )}
        <div className="line-picker head" style={{ gridTemplateColumns: '34px 2fr 180px 40px' }}>
          <div title="Comprar">✓</div><div>Producto</div><div>Cantidad</div><div></div>
        </div>
        {/* Scroll propio: muchos productos (sin tope) sin empujar el buscador «+ Añadir». */}
        <datalist id="pedidos-unidades-medida">
          {['BULTO', 'CAJA', 'CUÑETE', 'GALON', 'GRAMO', 'KILOGRAMO', 'LITRO', 'METRO', 'PAILA', 'PAQUETE', 'PAR', 'RETAZO', 'ROLLO', 'SACOS', 'UND', 'UNIDAD'].map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>
        <div style={{ maxHeight: 'min(42vh, 360px)', overflowY: 'auto', paddingRight: '.2rem' }}>
          {!items.length && <div className="muted" style={{ fontSize: '.84rem', padding: '.4rem 0' }}>Sin ítems. Añade al menos uno.</div>}
          {items.map((it, idx) => {
            const comprar = it.comprar !== false;
            return (
              <div key={`${it.sku}-${idx}`} style={{ opacity: comprar ? 1 : 0.5, marginBottom: '.4rem' }}>
                <div className="line-picker" style={{ gridTemplateColumns: '34px 2fr 180px 40px', marginBottom: 0 }}>
                  <input type="checkbox" checked={comprar} title={comprar ? 'Se comprará' : 'No se comprará'}
                    onChange={(e) => updateItem(idx, { comprar: e.target.checked })} style={{ alignSelf: 'center' }} />
                  <div>
                    {/* Nombre editable: al guardar se sincroniza con el inventario. */}
                    <input className="input" style={{ width: '100%', fontSize: '.84rem' }}
                      value={it.nombre}
                      title="Editar nombre del producto (se actualiza también en el inventario)"
                      onChange={(e) => updateItem(idx, { nombre: e.target.value })} />
                    <div className="muted mono" style={{ fontSize: '.72rem', marginTop: '.15rem' }}>{skuVisible(it.sku)}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '.35rem' }}>
                    <input className="input mono" type="number" min={0} step="any" style={{ flex: 1, minWidth: 0 }}
                      value={cantEdit[it.sku] ?? String(it.cantidad)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setCantEdit((m) => ({ ...m, [it.sku]: raw }));
                        const n = Number(raw.replace(',', '.'));
                        if (raw !== '' && Number.isFinite(n) && n > 0) updateItem(idx, { cantidad: n });
                      }}
                      onBlur={() => {
                        const n = Number((cantEdit[it.sku] ?? String(it.cantidad)).replace(',', '.'));
                        const val = Number.isFinite(n) && n > 0 ? n : 1;
                        updateItem(idx, { cantidad: val });
                        setCantEdit((m) => ({ ...m, [it.sku]: String(val) }));
                      }} />
                    <input
                  className="input mono"
                  list="pedidos-unidades-medida"
                  style={{ width: 86, fontSize: '.78rem' }}
                  placeholder="unidad"
                  maxLength={24}
                  title="Unidad de medida (bulto, caja, KG, und…)"
                  value={it.unidad ?? ''}
                  onChange={(e) => updateItem(idx, { unidad: e.target.value })}
                  onBlur={(e) => updateItem(idx, { unidad: e.target.value.trim() })}
                />
                  </div>
                  <button type="button" className="rm" title="Quitar" onClick={() => removeItem(idx)}>✕</button>
                </div>
                {comprar && (
                  <div style={{ marginLeft: 34, display: 'grid', gap: '.3rem', marginTop: '.3rem' }}>
                    {editarPrecios && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem' }}>
                          <span className="muted" style={{ fontSize: '.78rem', whiteSpace: 'nowrap' }}>Costo unitario $</span>
                          <input className="input mono" type="number" min={0} step="any" style={{ width: 130 }}
                            title="Costo unitario del producto. Al cambiarlo se recalcula el total y la OC vuelve a aprobación del Gerente General."
                            value={precioEdit[it.sku] ?? String(it.precio ?? 0)}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setPrecioEdit((m) => ({ ...m, [it.sku]: raw }));
                              const n = Number(raw.replace(',', '.'));
                              if (raw !== '' && Number.isFinite(n) && n >= 0) updateItem(idx, { precio: n });
                            }}
                            onBlur={() => {
                              const n = Number((precioEdit[it.sku] ?? String(it.precio ?? 0)).replace(',', '.'));
                              const val = Number.isFinite(n) && n >= 0 ? n : 0;
                              updateItem(idx, { precio: val });
                              setPrecioEdit((m) => ({ ...m, [it.sku]: String(val) }));
                            }} />
                          <span className="muted mono" style={{ fontSize: '.78rem', whiteSpace: 'nowrap' }}>
                            = {money((Number(it.cantidad) || 0) * (Number(it.precio) || 0))}
                          </span>
                        </div>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.3rem', fontSize: '.78rem', cursor: 'pointer' }}
                          title="Exento de IVA (Art. 18 Ley del IVA). No genera base gravada de IVA.">
                          <input type="checkbox" checked={!!it.exento} onChange={(e) => updateItem(idx, { exento: e.target.checked })} />
                          <span>Exento IVA (0%)</span>
                        </label>
                      </div>
                    )}
                    <input className="input" style={{ width: '100%', fontSize: '.82rem' }}
                      placeholder="Finalidad de este producto (¿para qué se compra?)"
                      defaultValue={it.finalidad ?? ''} onChange={(e) => updateItem(idx, { finalidad: e.target.value })} />
                    {/* Marca y modelo pedidos: se pueden corregir mientras la orden se edita. */}
                    <div style={{ display: 'flex', gap: '.3rem' }}>
                      <input className="input" style={{ flex: 1, minWidth: 0, fontSize: '.82rem' }}
                        placeholder="Marca (opcional)"
                        defaultValue={it.marca ?? ''}
                        onChange={(e) => updateItem(idx, { marca: e.target.value.toUpperCase() || null })} />
                      <input className="input" style={{ flex: 1, minWidth: 0, fontSize: '.82rem' }}
                        placeholder="Modelo (opcional)"
                        defaultValue={it.modelo ?? ''}
                        onChange={(e) => updateItem(idx, { modelo: e.target.value.toUpperCase() || null })} />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {editarPrecios && (
          <div style={{ marginTop: '.45rem', paddingTop: '.4rem', borderTop: '1px dashed var(--border, #334)' }}>
            {/* Descuento obtenido: opcional, se resta del subtotal y sincroniza el total. */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '.5rem' }}>
              <span className="muted" style={{ fontSize: '.82rem' }}>Descuento obtenido $</span>
              <input className="input mono" type="number" min={0} step="any" style={{ width: 120, textAlign: 'right' }}
                value={descuentoObt} onChange={(e) => setDescuentoObt(e.target.value)} placeholder="0,00" />
            </div>
            {/* IVA del servicio: editable aquí (01/10/2026). Se puede prender, apagar o corregir. */}
            {ivaEditable && (
              <div style={{ marginTop: '.35rem' }}>
                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem', fontSize: '.82rem' }}>
                    <input id="editar-orden-con-iva" type="checkbox" checked={conIva} onChange={(e) => onConIva(e.target.checked)} disabled={saving} />
                    <span>IVA</span>
                  </label>
                  <input id="editar-orden-iva-pct" className="input mono" type="number" min={0} max={100} step="any" style={{ width: 76, textAlign: 'right' }}
                    value={ivaPct} onChange={(e) => onIvaPct(e.target.value)} disabled={saving} title="Porcentaje de IVA (editable)" />
                  <span className="muted" style={{ fontSize: '.82rem' }}>%</span>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => onIvaPct('16')} disabled={saving}
                    title="Aplicar el IVA general del 16% sobre la base (subtotal menos descuento)">16%</button>
                  <span className="muted" style={{ fontSize: '.82rem' }}>Monto $</span>
                  <input id="editar-orden-iva-monto" className="input mono" type="number" min={0} step="any" style={{ width: 120, textAlign: 'right' }}
                    value={conIva ? ivaMontoStr : ''} onChange={(e) => onIvaMonto(e.target.value)} disabled={saving}
                    title="Monto del IVA (se puede escribir a mano)" placeholder="0,00" />
                </div>
                {conIva && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '.2rem' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem', fontSize: '.82rem', cursor: 'pointer' }}
                    title="Factura de punto de venta: cada renglón ya trae el IVA adentro. El IVA se guarda (retención, libro fiscal) pero NO se suma otra vez al total.">
                    <input type="checkbox" checked={ivaIncluido} onChange={(e) => setIvaIncluido(e.target.checked)} disabled={saving} />
                    <span>Los precios cotizados <strong>ya traen el IVA</strong></span>
                  </label>
                  </div>
                )}
                <div className="muted" style={{ fontSize: '.74rem', textAlign: 'right', marginTop: '.15rem' }}>
                  {conIva && ivaMontoNum > 0
                    ? <>IVA sobre base {money(baseGravadaNetaEditada)}{exentoEditado > 0 ? ` (exento: ${money(exentoEditado)})` : ''}{ivaPctNum > 0 && ivaPctNum !== 16 ? ` · estás aplicando ${ivaPctNum.toLocaleString('es-VE', { maximumFractionDigits: 2 })}% en vez del 16% general` : ''}</>
                    : 'Servicio sin IVA. Márcalo para sumarlo al total.'}
                  {orden.estado === 'confirmada_metodo' && ' · Cambiar el IVA devuelve la orden a aprobación del Gerente General.'}
                </div>
              </div>
            )}
            {(descuentoObtNum > 0 || impuestosOrden > 0 || exentoEditado > 0) && (
              <div className="muted mono" style={{ fontSize: '.78rem', textAlign: 'right', marginTop: '.2rem' }}>
                Subtotal {money(subtotalEditado)}
                {exentoEditado > 0 && <> [exento {money(exentoEditado)} · gravado {money(subtotalGravadoEditado)}]</>}
                {descuentoObtNum > 0 && <> − descuento {money(descuentoObtNum)}</>}
                {impuestosOrden > 0 && <> + impuestos (IVA/IGTF) {money(impuestosOrden)}</>}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'baseline', gap: '.5rem', marginTop: '.25rem' }}>
              <span className="muted" style={{ fontSize: '.82rem' }}>Total de la OC</span>
              <strong className="mono" style={{ fontSize: '1rem' }}>{money(totalConImpuestos)}</strong>
              {Math.abs(totalConImpuestos - Number(orden.total)) > 0.01 && (
                <span className="muted mono" style={{ fontSize: '.76rem', textDecoration: 'line-through' }}>{money(Number(orden.total))}</span>
              )}
            </div>
          </div>
        )}

        {/* Pago anticipado (adelanto parcial) de la OC de servicio: editable aquí. No toca caja;
            se resta del total y el resto queda a crédito. En blanco/0 lo quita al guardar. */}
        {anticipoAplicable && (
          <div className="card" style={{ padding: '.65rem', marginTop: '.5rem', display: 'grid', gap: '.4rem' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', fontSize: '.85rem' }}>
              <input type="checkbox" checked={anticipoOn} onChange={(e) => setAnticipoOn(e.target.checked)} />
              <span>💵 Registrar <strong>pago anticipado</strong> (adelanto)</span>
            </label>
            {anticipoOn && (
              <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <select className="select" style={{ maxWidth: 120 }} value={anticipoMoneda}
                  onChange={(e) => setAnticipoMoneda(e.target.value === 'Bs' ? 'Bs' : 'USD')}>
                  <option value="USD">$ (USD)</option>
                  <option value="Bs">Bs</option>
                </select>
                <input className="input mono" type="number" min={0} step="any" placeholder="Monto del anticipo"
                  style={{ maxWidth: 190, textAlign: 'right' }} value={anticipoMonto}
                  onChange={(e) => setAnticipoMonto(e.target.value)} />
              </div>
            )}
            <small className="muted">
              El anticipo <strong>NO descuenta caja</strong>: se resta del total y el resto queda como <strong>crédito pendiente</strong> (se ve en Tesorería y en el saldo). {anticipoYaPuesto && !anticipoOn && <>Al guardar desmarcado, <strong>se quita</strong> el anticipo.</>}
            </small>
          </div>
        )}
        <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', marginTop: '.5rem' }}>
          <SearchSelect style={{ flex: 1 }} value={prodSelectId} onChange={setProdSelectId}
            options={prodOptions}
            placeholder="Buscar producto por nombre o SKU…" emptyText="Ningún producto coincide" />
          <button type="button" className="btn btn-ghost" onClick={addItem}>+ Añadir</button>
        </div>

        <div style={{ marginTop: '.5rem' }}>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNuevoOpen((v) => !v)}>
            {nuevoOpen ? '× Cerrar' : '+ Producto nuevo (no existe en inventario)'}
          </button>
          {nuevoOpen && (
            <div className="card" style={{ padding: '.65rem', marginTop: '.4rem', display: 'grid', gap: '.5rem' }}>
              <div className="muted" style={{ fontSize: '.78rem' }}>
                Datos mínimos. Se crea en inventario y lo completas luego (stock, precio…).
              </div>
              {/* NO controlado (defaultValue + ref): el DOM conserva lo tecleado aunque el
                  modal re-renderice; con `value` controlado un re-render pisaba el campo y
                  cortaba el nombre a medias (aparecía al borrar una letra). */}
              <input
                ref={nuevoNombreRef}
                className="input"
                name="op-edit-nuevo-nombre"
                autoComplete="off"
                placeholder="Nombre del producto *"
                defaultValue={nuevoNombre}
                onChange={(e) => setNuevoNombre(e.target.value.toUpperCase())}
                style={{ textTransform: 'uppercase' }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void crearProductoNuevo(); } }}
              />
              <div className="form-grid">
                <CategoriaProductoSelect id="op-edit-nuevo-categoria" value={nuevoCategoria} onChange={setNuevoCategoria} />
                <div className="form-row" style={{ margin: 0 }}>
                  <SearchSelect value={nuevoUnidad} onChange={setNuevoUnidad}
                    placeholder="🔍 Unidad…" options={unidadesList.map((u) => ({ value: u, label: u }))} />
                </div>
              </div>
              <div className="form-row" style={{ margin: 0 }}>
                <label style={{ fontSize: '.74rem' }}>Destino</label>
                <input className="input" value="Inventario General" disabled readOnly />
              </div>
              <div>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void crearProductoNuevo()} disabled={creandoNuevo}>
                  {creandoNuevo ? 'Creando…' : 'Crear y añadir a la solicitud'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Clasificación y urgencia de la OP. */}
      <div className="form-row">
        <label>Clasificación</label>
        {clasifOpciones.length === 0 ? (
          <small className="muted">No hay clasificaciones en el catálogo.</small>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem' }}>
            {clasifOpciones.map((c) => {
              const on = clasifSel.includes(c);
              return (
                <button type="button" key={c} className={`btn btn-sm ${on ? 'btn-primary' : 'btn-ghost'}`} onClick={() => toggleClasif(c)}>
                  {on ? '✓ ' : ''}{c}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <label
        style={{
          display: 'flex', alignItems: 'center', gap: '.6rem', cursor: 'pointer',
          padding: '.7rem .9rem', borderRadius: 8, marginBottom: '.4rem',
          border: `1px solid ${urgente ? 'var(--danger)' : 'var(--border)'}`,
          background: urgente ? 'rgba(220,53,69,.12)' : 'transparent',
        }}
      >
        <input type="checkbox" checked={urgente} onChange={(e) => setUrgente(e.target.checked)} />
        <span style={{ fontWeight: 700, letterSpacing: '.02em', color: urgente ? 'var(--danger)' : 'inherit' }}>🚨 ORDEN: URGENTE</span>
        <span className="muted" style={{ fontSize: '.76rem' }}>Marca la orden como prioritaria (se refleja en el PDF y en toda la trazabilidad).</span>
      </label>

      <div className="form-row">
        <label>Nota <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
        <textarea className="input" rows={2} value={notas} onChange={(e) => setNotas(e.target.value)}
          placeholder="Cualquier observación o aclaratoria sobre la solicitud (opcional)…" />
      </div>

      {/* Adjunto de la OP (imagen o PDF): ver el actual, reemplazarlo o quitarlo. */}
      <div className="form-row">
        <label>Imagen / PDF adjunto <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
        {imagenPathActual && !imagenFile && !quitarImagen && (
          <div style={{ marginBottom: '.4rem', display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
            <OpImagenAdjunta path={imagenPathActual} />
            <button type="button" className="btn btn-sm btn-danger" onClick={() => setQuitarImagen(true)}>Quitar adjunto</button>
          </div>
        )}
        {quitarImagen && !imagenFile && (
          <div style={{ marginBottom: '.4rem', display: 'flex', alignItems: 'center', gap: '.6rem' }}>
            <span className="muted" style={{ fontSize: '.82rem' }}>Se quitará el adjunto al guardar.</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setQuitarImagen(false)}>Deshacer</button>
          </div>
        )}
        <input
          className="input"
          type="file"
          accept="image/*,application/pdf"
          onChange={(e) => { setImagenFile(e.target.files?.[0] ?? null); setQuitarImagen(false); }}
        />
        {imagenFile && (
          <small className="muted" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginTop: '.3rem', flexWrap: 'wrap' }}>
            <MiniaturaArchivoLocal file={imagenFile} size={64} />
            📎 {imagenFile.name} ({(imagenFile.size / 1024).toFixed(0)} KB){imagenPathActual ? ' · reemplazará al adjunto actual' : ''}
            {' '}<button type="button" className="btn btn-sm btn-ghost" onClick={() => setImagenFile(null)}>Cancelar</button>
          </small>
        )}
        <small className="muted" style={{ display: 'block', marginTop: '.2rem' }}>
          Imagen o PDF · máximo 10 MB. {imagenPathActual ? 'Subir uno nuevo reemplaza el actual.' : 'Sin adjunto por ahora.'}
        </small>
      </div>

      {/* Aviso: lo que se va a crear ya podría existir con otro nombre. */}
      {altaPendiente && parecidos.length > 0 && (
        <ProductoParecidoModal
          nombreNuevo={altaPendiente.nombre}
          categoriaNueva={altaPendiente.categoria}
          unidadNueva={nuevoUnidad.trim() || 'und'}
          parecidos={parecidos}
          creando={creandoNuevo}
          onUsarExistente={usarProductoExistente}
          onCrearIgual={() => { void crearProductoAhora(altaPendiente.nombre, altaPendiente.categoria); }}
          onClose={() => { setParecidos([]); setAltaPendiente(null); }}
        />
      )}
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Modal: Captura de motivo (rechazo / cancelación / desistimiento)
   ───────────────────────────────────────────── */
interface MotivoModalProps {
  title: string;
  confirmText: string;
  label: string;
  intro?: string;
  placeholder?: string;
  danger?: boolean;
  /** Si se pasa, antes de ejecutar se pide una confirmación extra con este texto
   *  (evita cancelaciones por error). */
  confirmacion?: string;
  onClose: () => void;
  onConfirm: (motivo: string) => void | Promise<void>;
}
function MotivoModal({
  title,
  confirmText,
  label,
  intro,
  placeholder,
  danger,
  confirmacion,
  onClose,
  onConfirm,
}: MotivoModalProps) {
  const [motivo, setMotivo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pidiendoConfirm, setPidiendoConfirm] = useState(false);

  async function ejecutar() {
    setSubmitting(true);
    try {
      await onConfirm(motivo.trim());
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>Cancelar</button>
          <button
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            disabled={submitting || !motivo.trim()}
            onClick={() => { if (confirmacion) setPidiendoConfirm(true); else void ejecutar(); }}
          >
            {confirmText}
          </button>
        </>
      }
    >
      {intro && <p className="muted">{intro}</p>}
      <div className="form-row">
        <label>{label}</label>
        <textarea
          className="textarea"
          name="motivo"
          defaultValue={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder={placeholder}
          required
        />
      </div>
      {pidiendoConfirm && confirmacion && (
        <ConfirmDialog
          title="Confirmar"
          message={confirmacion}
          confirmText={confirmText}
          danger={danger}
          onConfirm={() => { setPidiendoConfirm(false); void ejecutar(); }}
          onCancel={() => setPidiendoConfirm(false)}
        />
      )}
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Modal: Comparativa histórica de precios por SKU (FASE 1)
   ───────────────────────────────────────────── */
interface HistoricoPreciosModalProps {
  sku: string;
  nombre: string;
  onClose: () => void;
}
function HistoricoPreciosModal({ sku, nombre, onClose }: HistoricoPreciosModalProps) {
  const [rows, setRows] = useState<PrecioHistorico[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getHistoricoPreciosPorSku(sku)
      .then((r) => {
        if (!cancelled) setRows(r);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : 'Error');
      });
    return () => {
      cancelled = true;
    };
  }, [sku]);

  // Agrupar por proveedor y calcular min/promedio/max.
  const resumen = useMemo(() => {
    if (!rows) return [];
    const grupos = new Map<string, { nombre: string; precios: number[] }>();
    rows.forEach((r) => {
      const g = grupos.get(r.proveedor_id) ?? { nombre: r.proveedor_nombre, precios: [] };
      g.precios.push(r.precio);
      grupos.set(r.proveedor_id, g);
    });
    return Array.from(grupos.entries()).map(([id, g]) => {
      const min = Math.min(...g.precios);
      const max = Math.max(...g.precios);
      const avg = g.precios.reduce((a, b) => a + b, 0) / g.precios.length;
      return { id, nombre: g.nombre, min, max, avg, n: g.precios.length };
    });
  }, [rows]);

  return (
    <Modal
      title={`Histórico de precios · ${sku}`}
      size="lg"
      onClose={onClose}
      footer={<button className="btn btn-ghost" onClick={onClose}>Cerrar</button>}
    >
      <p className="muted">{nombre}</p>
      {err && (
        <div className="card" style={{ borderColor: 'var(--danger)' }}>
          <strong>Error:</strong> {err}
        </div>
      )}
      {!rows && !err && <CargaModulo tipo="tabla" etiqueta={"Cargando…"} />}
      {rows && rows.length === 0 && (
        <EmptyState message="No hay órdenes anteriores con este SKU." icon="◇" />
      )}
      {rows && rows.length > 0 && (
        <>
          <h4 style={{ marginTop: '1rem' }}>Resumen por proveedor</h4>
          <div className="items-table-wrap">
          <table className="items-table">
            <thead>
              <tr>
                <th>Proveedor</th>
                <th className="num">Mín</th>
                <th className="num">Promedio</th>
                <th className="num">Máx</th>
                <th className="num">Compras</th>
              </tr>
            </thead>
            <tbody>
              {resumen.map((r) => (
                <tr key={r.id}>
                  <td>{r.nombre}</td>
                  <td className="num">{money(r.min)}</td>
                  <td className="num">{money(r.avg)}</td>
                  <td className="num">{money(r.max)}</td>
                  <td className="num">{r.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          <h4 style={{ marginTop: '1.25rem' }}>Detalle</h4>
          <div className="items-table-wrap">
          <table className="items-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Orden</th>
                <th>Proveedor</th>
                <th>Estado</th>
                <th className="num">Cantidad</th>
                <th className="num">Precio</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.codigo_orden}-${i}`}>
                  <td className="muted" style={{ fontSize: '.82rem' }}>{dateTime(r.fecha)}</td>
                  <td className="mono">{r.codigo_orden}</td>
                  <td>{r.proveedor_nombre}</td>
                  <td><StatusBadge estado={r.estado_orden} /></td>
                  <td className="num">{num(r.cantidad)}</td>
                  <td className="num">{money(r.precio)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
    </Modal>
  );
}


