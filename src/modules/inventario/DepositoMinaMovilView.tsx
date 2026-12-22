import { CargaEnLinea } from '@/shared/ui/CargaModulo';
/* ============================================================
   Golden Touch · Inventario · Vista de teléfono (06/10/2026 · General 29/10/2026)

   La MISMA pantalla sirve para los dos depósitos: `deposito="mina"` (Depósito
   Mina, ruta /app/inventario/deposito-mina/telefono) y `deposito="general"`
   (Inventario General, /app/inventario/telefono). Botones grandes:
   · «Producto nuevo»: nombre, categoría, unidad y cuánto llegó. El SKU lo
     pone el sistema y el producto nace en ese depósito.
   · «Entrada»: busca un producto que ya está y le suma lo que llegó.
   · «Salida» y «Por retornar» (13/10/2026 en la Mina; 30/10/2026 también en el
     General, pedido de la administradora): cantidad, motivo, quién autorizó,
     ¿retorna? y fotos, con su aviso de WhatsApp. Cada depósito ve solo sus
     pendientes. En la PC el General sigue teniendo Órdenes de Salida.
   · «Traslado entre almacenes» (29/10/2026): pasa material directo al otro
     depósito; si allá no existe el producto, la base lo crea
     (inventario_trasladar_deposito, todo o nada).
     12/11/2026: de Los Pinos al Depósito Mina el traslado queda «en tránsito»
     con fotos y la Mina lo recibe en «Recepción de traslados» (trasladosTransito.ts).
     12/11/2026: desde Los Pinos el traslado también puede ir por el PUENTE al
     Almacén Los Pinos de MGG (otro sistema): «🌐 MGG Los Pinos».
   · «Reporte de stock» (29/10/2026): lo que hay al cierre de un período.
   Cada botón deja su aviso listo para WhatsApp al guardar (inventarioMovil.ts).
   Escribe en las MISMAS tablas que el módulo de PC, así que aparece al instante
   en Inventario (realtime). Editar o desactivar productos es tarea de la PC.
   ============================================================ */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { useRealtime } from '@/shared/lib/useRealtime';
import { toast } from '@/shared/ui/Toast';
import { num } from '@/shared/lib/format';
import type { Almacen, Producto } from '@/shared/lib/types';
import {
  createProducto, findBySku, getCategorias, getUnidades, listProductos, listProductosTodosLosDepositos, nextSku,
  buscarProductosParecidos, type ProductoParecido,
} from './inventario.repository';
import { registrarMovimiento } from './movimientos.repository';
import { ProductoDuplicadoModal } from './ProductoDuplicadoModal';
import { movimientoSumarStockDuplicado, requiereValidacionDuplicados } from './duplicadosDeposito';
import { coincideBusquedaProducto } from './busquedaProductos';
import { CargaTelefono } from './CargaTelefono';
import { PaginacionBarra } from './PaginacionBarra';
import { ITEMS_POR_PAGINA_INVENTARIO, paginarLista } from './paginacionLista';
import { esCategoriaReal } from './categoriaReal';
import {
  ALMACEN_DANADOS,
  ALMACEN_MINA,
  ALMACEN_REUTILIZABLES,
  DEPOSITOS_FIJOS,
  depositoDe,
  esDelDeposito,
  resolverDeposito,
  type InfoDeposito,
} from './depositos';
import { listAlmacenes } from './almacenes.repository';
import { FormSalidaMina, ItemsLoteMovil, Listo, PorRetornarMina, itemsLoteListos, type ItemLoteMovil } from './SalidaMinaMovil';
import { PreSalidasView } from './PreSalidasView';
import { listPreSalidas } from './presalidas.repository';
import { CLAVE_INTERRUPTOR_PRESALIDAS, PRESALIDAS_HABILITADAS, mensajePreSalidaWhatsapp, type PreSalida } from './presalidas';
import { useInterruptor } from '@/shared/lib/interruptores';
import { HistoricoSalidasMovil, HistoricoTrasladosMovil } from './HistoricoMovilView';
import { HistoricoRecepcionesMovil, RecepcionDeliveryMovil, usePorRecepcionar } from './RecepcionMovilView';
import { listPorRetornarMina } from './salidasMina.repository';
import { DevolucionesMaquinaria } from '@/modules/maquinaria/DevolucionesMaquinaria';
import type { EntregaAlmacen } from '@/modules/maquinaria/entregasAlmacen';
import { listDevolucionesPendientes } from '@/modules/maquinaria/entregasAlmacen.repository';
import type { SalidaMina } from './salidasMina';
import { mensajeStockMina, stockPorPeriodo, type MovimientoStock } from './stockMinaWhatsapp';
import { listMovimientosDepositoDesde } from './stockMina.repository';
import { mensajeEntrada, mensajeProductoNuevo, mensajeTraslados } from './inventarioMovil';
import { errorItemsLote, mensajeSalidasMina } from './salidasMina';
import { trasladarEntreAlmacenes, trasladarVariosEntreAlmacenes } from './trasladoAlmacen.repository';
import { costoProducto, docEntradaMovil, docSalidasMovil, docTrasladosMovil, type DocMovilPdf } from './inventarioMovilPdf';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { hoyVenezuela, rangoRapido } from '@/shared/lib/rangosFecha';
import { destinosTrasladoPermitidos, mensajeEnvioTraslado, usaRecepcion } from './trasladosTransito';
import { MSG_FALTA_SQL_TRASLADOS, enviarTrasladoTransito } from './trasladosTransito.repository';
import { FotosTrasladoInput, RecepcionTrasladosMovil, useTrasladosEnTransito } from './RecepcionTrasladosMovil';
import { DESTINO_MATERIAL_LABEL, enviarMaterialAMgg, mensajeEnvioMaterial } from './materialInter.repository';
import { EnviarMaterialMggModal } from './EnviarMaterialMggModal';
import { CampoSolicitadoPorMovil } from './CampoSolicitadoPorMovil';
import { armarNotaConSolicitadoPor } from './solicitantesMovil';

type Dep = InfoDeposito;
/** Destino «otro sistema» del traslado (puente a MGG Los Pinos). No es un almacén de aquí. */
const DESTINO_MGG = '__mgg_los_pinos__';
/** Paginación de productos en vista móvil: 15 ítems por página (ver paginacionLista.ts). */

const errMsg = (e: unknown, d: string) => (e instanceof Error ? e.message : d);

type Paso = 'inicio' | 'nuevo' | 'entrada' | 'salida' | 'presalidas' | 'listoPre' | 'listoSalidaPre' | 'retornos' | 'reporte' | 'traslado' | 'histSalidas' | 'histTraslados' | 'recepcion' | 'histRecepciones' | 'recepTraslados' | 'enCamino';

/** Vista de teléfono del Inventario General. */
export function InventarioMovilView() {
  return <DepositoMinaMovilView deposito="general" key="general" />;
}

/** Vista de teléfono del Depósito Reutilizables (dentro de Depósito Mina). */
export function DepositoReutilizablesMovilView() {
  return <DepositoMinaMovilView deposito="reutilizables" key="reutilizables" />;
}

/** Vista de teléfono del Depósito Items Dañados. */
export function DepositoDanadosMovilView() {
  return <DepositoMinaMovilView deposito="danados" key="danados" />;
}

export function DepositoMinaMovilView({ deposito: propDeposito }: { deposito?: string } = {}) {
  const params = useParams<{ slug?: string }>();
  const depKey = propDeposito ?? params.slug ?? 'mina';
  const DEP = resolverDeposito(depKey);
  const deposito = DEP.almacen;
  const esMina = DEP.almacen === ALMACEN_MINA;
  const esReutilizables = DEP.almacen === ALMACEN_REUTILIZABLES;
  const { user } = useSession();
  const { appUser, soloTelefono, vistasTelefono, puedeVerAlmacen, puedeEscribirAlmacen } = usePermissions();
  // Cada depósito con su permiso (30/10/2026); el General, con el del módulo Inventario.
  const canWrite = puedeEscribirAlmacen(DEP.almacen);
  const actor = user?.email ?? 'sistema';
  const actorName = appUser?.nombre?.trim() || user?.email || null;

  const [productos, setProductos] = useState<Producto[]>([]);
  const [categorias, setCategorias] = useState<string[]>([]);
  const [unidades, setUnidades] = useState<string[]>([]);
  const [almacenesList, setAlmacenesList] = useState<Almacen[]>([]);
  const [loading, setLoading] = useState(true);
  const [paso, setPaso] = useState<Paso>('inicio');
  const [presalidas, setPresalidas] = useState<PreSalida[]>([]);
  const [listoPre, setListoPre] = useState<{ titulo: string; texto: string } | null>(null);
  const [salidaConfirmadaPre, setSalidaConfirmadaPre] = useState<{
    salidas: SalidaMina[];
    fotos: File[];
    entregaCodigo: string | null;
    entregaFallo: string | null;
  } | null>(null);
  const [enviosMgg, setEnviosMgg] = useState(false);
  const [elegido, setElegido] = useState<Producto | null>(null);
  const [paramsBusqueda] = useSearchParams();
  const consultaEnlace = paramsBusqueda.get('buscar');
  const [busca, setBusca] = useState(consultaEnlace ?? '');
  useEffect(() => {
    if (consultaEnlace != null) setBusca(consultaEnlace);
  }, [consultaEnlace, deposito]);
  const [porRetornar, setPorRetornar] = useState<SalidaMina[]>([]);
  const [devolucionesCount, setDevolucionesCount] = useState(0);
  // 04/11/2026: lo que el delivery entregó en el almacén (Los Pinos = Inventario General) y falta recepcionar.
  const esGeneral = DEP.almacen === DEPOSITOS_FIJOS.general.almacen;
  const porRecepcionar = usePorRecepcionar(esGeneral && canWrite);
  // 12/11/2026: traslados Los Pinos → Mina con recepción. La Mina ve lo que le llega;
  // Los Pinos, lo que mandó y sigue en camino (lo puede anular).
  const trasPorRecibir = useTrasladosEnTransito({ destino: DEP.almacen }, esMina && canWrite);
  const trasEnCamino = useTrasladosEnTransito({ origen: DEP.almacen }, esGeneral && canWrite);

  const interruptorPresalidas = useInterruptor(CLAVE_INTERRUPTOR_PRESALIDAS);
  const mostrarPreSalidas = PRESALIDAS_HABILITADAS || interruptorPresalidas;
  const cargarPresalidas = useCallback(async () => {
    if (!mostrarPreSalidas) { setPresalidas([]); return; }
    try { setPresalidas(await listPreSalidas(DEP.almacen, true)); }
    catch { setPresalidas([]); }
  }, [DEP.almacen, mostrarPreSalidas]);
  useEffect(() => { void cargarPresalidas(); }, [cargarPresalidas]);
  useRealtime(['inventario_presalidas'], () => { void cargarPresalidas(); });

  const turnoCarga = useRef(0);
  const reload = useCallback(async () => {
    const turno = ++turnoCarga.current;
    const ps = await listProductos(deposito);
    if (turno !== turnoCarga.current) return;
    setProductos(ps.filter((p) => p.estado === 'activo'));
    const [cats, uds, alms, ret, devs] = await Promise.all([
      getCategorias(ps),
      getUnidades(ps),
      listAlmacenes().catch(() => [] as Almacen[]),
      listPorRetornarMina(DEP.almacen).catch(() => [] as SalidaMina[]),
      listDevolucionesPendientes('telefono').catch(() => [] as EntregaAlmacen[]),
    ]);
    if (turno !== turnoCarga.current) return;
    setCategorias(cats);
    setUnidades(uds);
    setAlmacenesList(alms);
    setPorRetornar(ret);
    setDevolucionesCount(devs.length);
    void cargarPresalidas().catch(() => {});
  }, [deposito, DEP.almacen, cargarPresalidas]);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    reload().catch((e) => { if (!cancel) toast(errMsg(e, 'No se pudo cargar'), 'error'); })
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [reload]);

  useRealtime(
    ['deposito_mina_salidas', 'maquinaria_entregas_almacen', 'deposito_mina_retornos', 'movimientos', 'productos', 'existencias'],
    () => { void reload().catch(() => {}); },
  );

  const totalRetornos = porRetornar.length + devolucionesCount;
  // Solo los depósitos que el rol puede ver: los demás no aparecen (y la base tampoco los deja leer).
  const depositosDisponibles = useMemo(() => {
    const map = new Map<string, InfoDeposito>();
    Object.values(DEPOSITOS_FIJOS).forEach((d) => map.set(d.almacen, d));
    almacenesList.forEach((a) => {
      if (!map.has(a.nombre)) {
        map.set(a.nombre, resolverDeposito(a.nombre));
      }
    });
    return Array.from(map.values()).filter((d) => puedeVerAlmacen(d.almacen));
  }, [almacenesList, puedeVerAlmacen]);
  // El envío con recepción necesita escritura en origen; el receptor da entrada en Mina.
  const destinosTraslado = useMemo(
    () => destinosTrasladoPermitidos(DEP.almacen, depositosDisponibles, puedeEscribirAlmacen),
    [DEP.almacen, depositosDisponibles, puedeEscribirAlmacen],
  );

  const lista = useMemo(() => {
    if (!busca.trim()) return productos;
    // Igual que en PC: por palabras, SKU y detalle. «TIZA DE HERRERÍA» debe
    // encontrar la ficha real «TIZA PARA HERRERÍA», no responder que no existe.
    return productos.filter((p) => coincideBusquedaProducto(p, busca));
  }, [productos, busca]);
  const [otros, setOtros] = useState<Producto[]>([]);
  useEffect(() => {
    setOtros([]);
    const q = busca.trim();
    if (!q || loading || lista.length) return;
    let vigente = true;
    const timer = window.setTimeout(() => {
      void listProductosTodosLosDepositos()
        .then((todos) => {
          if (!vigente) return;
          setOtros(todos.filter((p) => p.estado === 'activo' && !esDelDeposito(p, deposito)
            && puedeVerAlmacen(resolverDeposito(depositoDe(p)).almacen) && coincideBusquedaProducto(p, q)));
        }).catch(() => {});
    }, 180);
    return () => { vigente = false; window.clearTimeout(timer); };
  }, [busca, deposito, lista.length, loading, puedeVerAlmacen]);
  const [paginaLista, setPaginaLista] = useState(1);
  useEffect(() => {
    setPaginaLista(1);
  }, [busca, deposito]);
  const paginacion = useMemo(
    () => paginarLista(lista, paginaLista, ITEMS_POR_PAGINA_INVENTARIO),
    [lista, paginaLista],
  );

  function volver() { setPaso('inicio'); setElegido(null); }
  const guardado = async () => { volver(); await reload().catch(() => {}); };
  const eligiendo = (paso === 'entrada' || paso === 'salida' || paso === 'traslado') && !elegido;
  const pideStock = paso === 'salida' || paso === 'traslado';

  return (
    <div className="surtidor">
      <header className="surt-head">
        <div>
          <h1>{DEP.icono} {DEP.nombre}</h1>
          <div className="muted" style={{ fontSize: '.85rem' }}>{actorName ?? actor}</div>
        </div>
        <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {!soloTelefono && <Link to={DEP.ruta} className="btn btn-ghost">🖥 Módulo completo</Link>}
          {soloTelefono && vistasTelefono.length > 1 && <Link to="/app/telefono" className="btn btn-ghost">📱 Mis pantallas</Link>}
        </div>
      </header>

      {/* Selector rápido entre los depósitos que el rol puede ver (con uno solo, no hace falta) */}
      {depositosDisponibles.length > 1 && <div style={{ display: 'flex', gap: '.4rem', overflowX: 'auto', padding: '.4rem 0 .6rem', WebkitOverflowScrolling: 'touch', margin: '.2rem 0' }}>
        {depositosDisponibles.map((d) => {
          const esActivo = d.almacen.toLowerCase() === DEP.almacen.toLowerCase();
          return (
            <Link
              key={d.almacen}
              to={d.rutaTelefono}
              className={`btn btn-sm ${esActivo ? 'btn-primary' : 'btn-ghost'}`}
              style={{
                whiteSpace: 'nowrap',
                fontWeight: esActivo ? 700 : 500,
                fontSize: '.85rem',
                padding: '.35rem .75rem',
                textDecoration: 'none',
              }}
            >
              {d.icono} {d.nombre.replace(/^Depósito\s+/i, '')}
            </Link>
          );
        })}
      </div>}

      {loading && paso === 'inicio' && (
        <CargaTelefono acciones={canWrite ? 5 : 3} primeraAncha />
      )}
      {!loading && !canWrite && (
        <div className="aviso warning sm" style={{ margin: '.75rem 0' }}>
          <span className="aviso-icono">👁</span>
          <div>Tu rol solo puede ver {DEP.nombre}. Para cargar productos hace falta escritura en {DEP.almacen === DEPOSITOS_FIJOS.general.almacen ? 'Inventario' : 'este depósito'}.</div>
        </div>
      )}

      {!loading && paso === 'inicio' && (
        <div className="surt-acciones inv-acciones">
          {canWrite && <>
          <button type="button" className="surt-btn primario" onClick={() => setPaso('nuevo')}>
            <span className="icono" aria-hidden>＋</span>
            <span>Producto nuevo</span>
            <small>Algo que todavía no está en {DEP.nombre}</small>
          </button>
          <button type="button" className="surt-btn entrada"
            onClick={() => { setElegido(null); setPaso('entrada'); }}>
            <span className="icono" aria-hidden>⬇️</span>
            <span>Entrada</span>
            <small>Llegó más de un producto que ya está</small>
          </button>
          <button type="button" className="surt-btn salida"
            onClick={() => { setElegido(null); setPaso('salida'); }}>
            <span className="icono" aria-hidden>⬆️</span>
            <span>Salida</span>
            <small>Sale material {esReutilizables ? 'de reutilizables' : esMina ? 'del depósito' : 'del inventario'}</small>
          </button>
          {destinosTraslado.some((d) => d.almacen.toLowerCase() !== DEP.almacen.toLowerCase()) && (
          <button type="button" className="surt-btn traslado"
            onClick={() => { setElegido(null); setPaso('traslado'); }}>
            <span className="icono" aria-hidden>🔁</span>
            <span>Traslado</span>
            <small>Entre almacenes</small>
          </button>
          )}
          </>}
          {esMina && canWrite && (
          <button type="button" className="surt-btn recepcion" onClick={() => setPaso('recepTraslados')}>
            <span className="icono" aria-hidden>📥</span>
            <span>Recepción de traslados {(trasPorRecibir.loading ? <CargaEnLinea etiqueta="Cargando cantidad…" /> : `(${trasPorRecibir.lista.length})`)}</span>
            <small>{trasPorRecibir.loading || trasPorRecibir.lista.length ? 'Lo que mandó Los Pinos' : 'Nada por recibir'}</small>
          </button>
          )}
          {esGeneral && canWrite && (
          <button type="button" className="surt-btn traslado" onClick={() => setEnviosMgg(true)}>
            <span className="icono" aria-hidden>🌐</span>
            <span>Envíos a MGG Los Pinos</span>
            <small>El puente al otro sistema: estado, reintentar o devolver</small>
          </button>
          )}
          {esGeneral && canWrite && (trasEnCamino.loading || trasEnCamino.lista.length > 0) && (
          <button type="button" className="surt-btn traslado" onClick={() => setPaso('enCamino')}>
            <span className="icono" aria-hidden>🚚</span>
            <span>En camino a la Mina {(trasEnCamino.loading ? <CargaEnLinea etiqueta="Cargando cantidad…" /> : `(${trasEnCamino.lista.length})`)}</span>
            <small>Traslados que la Mina aún no recibe</small>
          </button>
          )}
          {esGeneral && canWrite && (
          <button type="button" className="surt-btn recepcion" onClick={() => setPaso('recepcion')}>
            <span className="icono" aria-hidden>📥</span>
            <span>Recepción {(porRecepcionar.loading ? <CargaEnLinea etiqueta="Cargando cantidad…" /> : `(${porRecepcionar.lista.length})`)}</span>
            <small>{porRecepcionar.loading || porRecepcionar.lista.length ? 'Lo que entregó el delivery' : 'Nada por recepcionar'}</small>
          </button>
          )}
          <button type="button" className="surt-btn retorno"
            onClick={() => { void reload().catch(() => {}); setPaso('retornos'); }}>
            <span className="icono" aria-hidden>🔄</span>
            <span>Por retornar ({totalRetornos})</span>
            <small>{totalRetornos ? `${totalRetornos} ${totalRetornos === 1 ? 'pendiente' : 'pendientes'} por volver` : 'Sin pendientes'}</small>
          </button>
          {mostrarPreSalidas && (
          <button type="button" className="surt-btn"
            style={{ borderColor: 'var(--warning)', background: presalidas.length ? 'rgba(234, 179, 8, 0.08)' : undefined }}
            onClick={() => setPaso('presalidas')}>
            <span className="icono" aria-hidden>⏳</span>
            <span>Pre-salidas ({presalidas.length})</span>
            <small>{presalidas.length ? `${presalidas.length} borrador(es) por autorizar` : 'Borradores para WhatsApp'}</small>
          </button>
          )}
        </div>
      )}

      {!loading && paso === 'inicio' && (
        <>
          <button type="button" className="surt-btn wsp" style={{ width: '100%', minHeight: 84, marginTop: '.75rem' }}
            onClick={() => setPaso('reporte')}>
            <span>📲 Reporte de stock (WhatsApp)</span>
            <small>Lo que hay en {DEP.nombre}, filtrado por fechas</small>
          </button>

          {/* Histórico (03/11/2026): uno al lado del otro; en pantallas muy angostas se apilan. */}
          <div className="surt-historicos">
            <button type="button" className="surt-btn salida" onClick={() => setPaso('histSalidas')}>
              <span className="icono" aria-hidden>🧾</span>
              <span>Histórico de salidas</span>
              <small>Las salidas de {DEP.nombre}: su PDF y su WhatsApp</small>
            </button>
            <button type="button" className="surt-btn traslado" onClick={() => setPaso('histTraslados')}>
              <span className="icono" aria-hidden>🔁</span>
              <span>Histórico de traslados</span>
              <small>Los traslados de {DEP.nombre}: su PDF y su WhatsApp</small>
            </button>
            {esGeneral && (
              <button type="button" className="surt-btn entrada" onClick={() => setPaso('histRecepciones')}>
                <span className="icono" aria-hidden>📥</span>
                <span>Histórico de recepciones</span>
                <small>Lo recibido en {DEP.nombre}: su PDF y su WhatsApp</small>
              </button>
            )}
          </div>

          {/* Enlaces a los demás depósitos */}
          {depositosDisponibles.filter((d) => d.almacen.toLowerCase() !== DEP.almacen.toLowerCase()).length > 0 && (
            <div style={{ marginTop: '1.25rem' }}>
              <div style={{ fontSize: '.8rem', textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--text-muted)', fontWeight: 700, marginBottom: '.5rem' }}>
                Otros depósitos y almacenes:
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '.6rem' }}>
                {depositosDisponibles
                  .filter((d) => d.almacen.toLowerCase() !== DEP.almacen.toLowerCase())
                  .map((d) => (
                    <Link
                      key={d.almacen}
                      to={d.rutaTelefono}
                      className={`surt-btn${d.almacen === ALMACEN_DANADOS ? ' dep-danados' : d.almacen === ALMACEN_REUTILIZABLES ? ' dep-reutilizables' : d.almacen === ALMACEN_MINA ? ' dep-mina' : ''}`}
                      style={{
                        minHeight: 68,
                        padding: '.5rem',
                        fontSize: '1rem',
                        textDecoration: 'none',
                      }}
                    >
                      <span className="icono" aria-hidden style={{ fontSize: '1.5rem' }}>{d.icono}</span>
                      <span style={{ fontSize: '.92rem' }}>{d.nombre}</span>
                    </Link>
                  ))}
              </div>
            </div>
          )}
        </>
      )}

      {paso === 'reporte' && (
        <ReporteStock dep={DEP} productos={productos} quien={actorName ?? actor} onVolver={volver} />
      )}

      {paso === 'histSalidas' && puedeVerAlmacen(DEP.almacen) && (
        <HistoricoSalidasMovil almacen={DEP.almacen} nombre={DEP.nombre} actor={actor} onVolver={volver} />
      )}

      {paso === 'histTraslados' && puedeVerAlmacen(DEP.almacen) && (
        <HistoricoTrasladosMovil almacen={DEP.almacen} nombre={DEP.nombre} onVolver={volver} />
      )}

      {paso === 'recepcion' && esGeneral && (
        (porRecepcionar.loading ? <CargaTelefono etiqueta="Cargando recepción…" /> : <RecepcionDeliveryMovil pendientes={porRecepcionar.lista} actor={actor} actorName={actorName} canWrite={canWrite}
          onVolver={volver} onCambio={() => { void porRecepcionar.recargar(); void reload().catch(() => {}); }} />)
      )}

      {paso === 'recepTraslados' && esMina && (
        (trasPorRecibir.loading ? <CargaTelefono etiqueta="Cargando recepción…" /> : <RecepcionTrasladosMovil modo="recibir" lista={trasPorRecibir.lista} actorName={actorName} canWrite={canWrite}
          onVolver={volver} onCambio={() => { void trasPorRecibir.recargar(); void reload().catch(() => {}); }} />)
      )}

      {paso === 'enCamino' && esGeneral && (
        (trasEnCamino.loading ? <CargaTelefono etiqueta="Cargando recepción…" /> : <RecepcionTrasladosMovil modo="enviados" lista={trasEnCamino.lista} actorName={actorName} canWrite={canWrite}
          onVolver={volver} onCambio={() => { void trasEnCamino.recargar(); void reload().catch(() => {}); }} />)
      )}

      {enviosMgg && esGeneral && (
        <EnviarMaterialMggModal actor={actor} actorName={actorName} puedeOperar={canWrite}
          onClose={() => setEnviosMgg(false)} onCambio={() => { void reload().catch(() => {}); }} />
      )}

      {paso === 'histRecepciones' && esGeneral && (
        <HistoricoRecepcionesMovil almacen={DEP.almacen} nombre={DEP.nombre} onVolver={volver} />
      )}

      {paso === 'nuevo' && (
        <FormNuevo dep={DEP} categorias={categorias} unidades={unidades} actor={actor} actorName={actorName}
          onCancel={volver} onSaved={guardado} />
      )}

      {paso === 'entrada' && elegido && (
        <FormEntrada dep={DEP} producto={elegido} actor={actor} actorName={actorName}
          onCancel={() => setElegido(null)} onSaved={guardado} />
      )}

      {paso === 'listoPre' && listoPre && (
        <Listo
          titulo={listoPre.titulo}
          texto={listoPre.texto}
          onListo={() => {
            setListoPre(null);
            volver();
            void reload().catch(() => {});
          }}
        />
      )}

      {paso === 'listoSalidaPre' && salidaConfirmadaPre && (
        <>
          {salidaConfirmadaPre.entregaCodigo && (
            <div className="surt-campo" style={{ borderLeft: '4px solid var(--success)', paddingLeft: '.6rem' }}>
              <span>🔧 Entrega <strong>{salidaConfirmadaPre.entregaCodigo}</strong> enviada a Maquinaria.</span>
            </div>
          )}
          {salidaConfirmadaPre.entregaFallo && (
            <div className="surt-campo" style={{ borderLeft: '4px solid var(--danger)', paddingLeft: '.6rem' }}>
              <span>⚠ La salida quedó registrada, pero no se pudo avisar a Maquinaria: {salidaConfirmadaPre.entregaFallo}</span>
            </div>
          )}
          <Listo
            titulo={salidaConfirmadaPre.salidas.length === 1
              ? `Salida ${salidaConfirmadaPre.salidas[0].codigo} registrada`
              : `Salida de ${salidaConfirmadaPre.salidas.length} productos registrada`}
            texto={mensajeSalidasMina(salidaConfirmadaPre.salidas, actorName ?? actor)}
            fotos={salidaConfirmadaPre.fotos}
            pdf={docSalidasMovil(
              salidaConfirmadaPre.salidas,
              (id) => productos.find((p) => p.id === id),
              DEP.almacen,
              { actor, nombre: actorName },
            )}
            onListo={() => {
              setSalidaConfirmadaPre(null);
              volver();
              void reload().catch(() => {});
            }}
          />
        </>
      )}

      {paso === 'presalidas' && (
        <PreSalidasView
          almacen={DEP.almacen}
          productos={productos}
          actor={actor}
          actorName={actorName}
          quien={actorName ?? actor}
          canWrite={canWrite}
          onVolver={volver}
          onNuevaPreSalida={() => { setElegido(null); setPaso('salida'); }}
          onSalidaHecha={(res) => {
            setSalidaConfirmadaPre(res);
            setPaso('listoSalidaPre');
            setElegido(null);
            void reload().catch(() => {});
            void cargarPresalidas().catch(() => {});
          }}
        />
      )}

      {paso === 'salida' && elegido && (
        <FormSalidaMina producto={elegido} productos={productos} almacen={DEP.almacen} actor={actor} actorName={actorName}
          mostrarPreSalidas={mostrarPreSalidas}
          onPreSalidaGuardada={mostrarPreSalidas ? (pre) => {
            setListoPre({
              titulo: `Pre-salida ${pre.codigo} lista`,
              texto: mensajePreSalidaWhatsapp(pre, actorName ?? actor),
            });
            setPaso('listoPre');
            setElegido(null);
            void reload().catch(() => {});
            void cargarPresalidas().catch(() => {});
          } : undefined}
          onCancel={() => setElegido(null)}
          onSaved={() => { volver(); void reload().catch(() => {}); void cargarPresalidas().catch(() => {}); }} />
      )}

      {paso === 'traslado' && elegido && (
        <FormTraslado dep={DEP} depositoActual={deposito} producto={elegido} productos={productos} actor={actor} actorName={actorName}
          depositos={destinosTraslado} onCancel={() => setElegido(null)} onSaved={guardado} />
      )}

      {paso === 'retornos' && (
        <DevolucionesMaquinaria origen="telefono" actorName={actorName} puedeDarEntrada={canWrite}
          onCambio={() => { void reload().catch(() => {}); }} />
      )}
      {paso === 'retornos' && (
        <PorRetornarMina salidas={porRetornar} actor={actor} actorName={actorName} canWrite={canWrite}
          onVolver={volver} onSaved={() => { void reload().catch(() => {}); }} />
      )}

      {(paso === 'inicio' || eligiendo) && (
        <section className="surt-lista" aria-busy={loading}>
          {eligiendo && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '.5rem 0' }}>
              <strong style={{ fontSize: '1.1rem' }}>
                {paso === 'salida' ? '⬆ ¿Qué material sale?'
                  : paso === 'traslado' ? '🔁 ¿Qué material se traslada?'
                  : '⬇ ¿A qué producto le llegó?'}
              </strong>
              <button type="button" className="btn btn-ghost" onClick={volver}>Cancelar</button>
            </div>
          )}
          <input className="input surt-input" type="search" name="inv-movil-buscar" placeholder="🔍 Buscar producto…"
            value={busca} onChange={(e) => setBusca(e.target.value)} autoComplete="off" />
          {loading ? (
            <CargaTelefono etiqueta="Cargando productos" />
          ) : (
            <>
              <h2>
                {busca.trim()
                  ? `${lista.length} encontrado(s)`
                  : `Productos ${esMina ? 'del depósito' : 'del inventario'} (${productos.length})${productos.length > ITEMS_POR_PAGINA_INVENTARIO ? ` · página ${paginacion.pagina} de ${paginacion.totalPaginas}` : ''}`}
              </h2>
              {!loading && !productos.length && <p className="muted">{DEP.nombre} no tiene productos todavía. Carga el primero con «Producto nuevo».</p>}
              {!lista.length && otros.length > 0 && (
                <div className="surt-lista">
                  <h3>Encontrado en otros depósitos</h3>
                  {otros.map((p) => {
                    const destino = resolverDeposito(depositoDe(p));
                    return (
                      <Link key={p.id} className="surt-mov"
                        to={`${destino.rutaTelefono}?buscar=${encodeURIComponent(p.sku || p.nombre)}`}>
                        <span>
                          <span className="titulo">{p.nombre}</span>
                          <span className="sub">{p.sku} · {destino.nombre}</span>
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
              {paginacion.items.map((p) => (
                <button key={p.id} type="button" className="surt-mov"
                  onClick={() => { if (canWrite) { setElegido(p); if (paso === 'inicio') setPaso('entrada'); } }}
                  disabled={!canWrite || (pideStock && !(Number(p.stock) > 0))}>
                  <span className="icono" aria-hidden>📦</span>
                  <span style={{ minWidth: 0 }}>
                    <div className="titulo">{p.nombre}</div>
                    <div className="sub">{p.sku} · {p.categoria}</div>
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, fontSize: '1.1rem', textAlign: 'right' }}>
                    {num(Number(p.stock) || 0)} <small style={{ fontWeight: 600 }}>{p.unidad}</small>
                  </span>
                </button>
              ))}
              <PaginacionBarra
                pagina={paginacion.pagina}
                totalPaginas={paginacion.totalPaginas}
                totalItems={paginacion.totalItems}
                desde={paginacion.desde}
                hasta={paginacion.hasta}
                onCambiarPagina={setPaginaLista}
                compacto
              />
            </>
          )}
        </section>
      )}
    </div>
  );
}

function ReporteStock({ dep, productos, quien, onVolver }: {
  dep: Dep; productos: Producto[]; quien: string; onVolver: () => void;
}) {
  const hoy = hoyVenezuela();
  const [desde, setDesde] = useState(() => rangoRapido('mes', hoy).desde);
  const [hasta, setHasta] = useState(hoy);
  const [movs, setMovs] = useState<MovimientoStock[] | null>(null);

  const rangoMalo = !desde || !hasta || desde > hasta || hasta > hoy;
  const cargar = useCallback(async () => {
    if (!desde || desde > hoy) return;
    try { setMovs(await listMovimientosDepositoDesde(dep.almacen, desde)); }
    catch (e) { setMovs([]); toast(errMsg(e, 'No se pudieron cargar los movimientos'), 'error'); }
  }, [desde, hoy, dep.almacen]);
  useEffect(() => { setMovs(null); void cargar(); }, [cargar]);
  useRealtime(['movimientos'], () => { void cargar(); });

  const filas = useMemo(
    () => (movs && !rangoMalo ? stockPorPeriodo(productos, movs, desde, hasta) : []),
    [movs, productos, desde, hasta, rangoMalo],
  );
  const texto = useMemo(
    () => mensajeStockMina(filas, desde, hasta, { quien, deposito: dep.nombre }),
    [filas, desde, hasta, quien, dep.nombre],
  );

  function atajo(r: 'hoy' | 'mes' | 'mesPasado') {
    const x = r === 'hoy' ? { desde: hoy, hasta: hoy } : rangoRapido(r, hoy);
    setDesde(x.desde); setHasta(x.hasta);
  }

  return (
    <div className="surt-form">
      <div className="surt-form-titulo"><span className="icono" aria-hidden>📲</span><strong>Reporte de stock · {dep.nombre}</strong></div>
      <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-ghost" onClick={() => atajo('hoy')}>Hoy</button>
        <button type="button" className="btn btn-ghost" onClick={() => atajo('mes')}>Este mes</button>
        <button type="button" className="btn btn-ghost" onClick={() => atajo('mesPasado')}>Mes pasado</button>
      </div>
      <div className="surt-grid2">
        <div className="surt-campo">
          <label htmlFor="inv-rep-desde">Desde</label>
          <input id="inv-rep-desde" type="date" className="input surt-input" value={desde} max={hoy}
            onChange={(e) => setDesde(e.target.value)} />
        </div>
        <div className="surt-campo">
          <label htmlFor="inv-rep-hasta">Hasta</label>
          <input id="inv-rep-hasta" type="date" className="input surt-input" value={hasta} max={hoy}
            onChange={(e) => setHasta(e.target.value)} />
        </div>
      </div>
      <small className="muted">
        Muestra lo que había al cierre del «hasta» y lo que entró (📥) y salió (📤) en esas fechas.
      </small>
      {rangoMalo ? (
        <div className="aviso warning sm"><span className="aviso-icono">⚠</span><div>Revisa las fechas: «desde» no puede ir después de «hasta» ni pasar de hoy.</div></div>
      ) : movs === null ? (
        <p className="muted">Armando el reporte…</p>
      ) : (
        <CompartirWhatsapp texto={texto} />
      )}
      <button type="button" className="btn btn-ghost btn-grande" onClick={onVolver}>← Volver</button>
    </div>
  );
}

type FilaProductoNuevo = {
  id: string;
  nombre: string;
  categoria: string;
  unidad: string;
  cantidad: string;
  costo: string;
  ubicacion: string;
};

function filaProductoNuevo(): FilaProductoNuevo {
  return { id: crypto.randomUUID(), nombre: '', categoria: '', unidad: '', cantidad: '', costo: '', ubicacion: '' };
}

type AvisoAlta = { titulo: string; texto: string; alerta?: string; nombreGuardado?: string };

function FormNuevo({ dep, categorias, unidades, actor, actorName, onCancel, onSaved }: {
  dep: Dep; categorias: string[]; unidades: string[]; actor: string; actorName: string | null;
  onCancel: () => void; onSaved: () => Promise<void>;
}) {
  const [filas, setFilas] = useState(() => [filaProductoNuevo()]);
  const [avisos, setAvisos] = useState<AvisoAlta[]>([]);
  const [guardando, setGuardando] = useState(false);
  const enCurso = useRef(false);
  const [error, setError] = useState('');
  const leerImporte = (valor: string) => Number(valor.trim().replace(',', '.') || 0);
  const [aviso, setAviso] = useState<AvisoAlta | null>(null);
  const [parecidos, setParecidos] = useState<ProductoParecido[] | null>(null);

  function editar(id: string, campo: Exclude<keyof FilaProductoNuevo, 'id'>, valor: string) {
    setFilas((actuales) => actuales.map((fila) => fila.id === id ? { ...fila, [campo]: valor } : fila));
    setError('');
  }

  function terminar(resultados: AvisoAlta[]) {
    const titulo = resultados.length === 1 ? resultados[0].titulo : `${resultados.length} productos registrados en ${dep.nombre}`;
    const texto = resultados.map((r) => [r.texto, r.alerta].filter(Boolean).join('\n')).join('\n\n');
    const alertas = resultados.flatMap((r) => r.alerta ? [r.alerta] : []);
    if (alertas.length) toast(alertas.join(' '), 'error');
    setAviso({ titulo, texto });
  }

  async function guardarFila(fila: FilaProductoNuevo, existente?: ProductoParecido): Promise<AvisoAlta> {
    const { nombre, categoria, unidad } = fila;
    const cant = leerImporte(fila.cantidad);
    const precio = Math.max(0, leerImporte(fila.costo));
    if (existente) {
      const mov = cant > 0 ? await registrarMovimiento(movimientoSumarStockDuplicado({
        productoId: existente.id, almacen: dep.almacen, cantidad: cant, actor, actorName,
        detalle: `«${nombre}» confirmado como ${existente.sku} · ${dep.nombre}. No se creó un duplicado (teléfono)`,
      })) : null;
      return {
        titulo: `Stock sumado en ${dep.nombre}: ${existente.sku}`,
        texto: mensajeEntrada({
          deposito: dep.nombre, sku: existente.sku, nombre: existente.nombre, unidad: existente.unidad,
          cantidad: cant, queda: Number(mov?.stock_despues ?? existente.stock) || 0,
          nota: 'Se confirmó que es el mismo producto; no se creó uno nuevo',
        }, actorName ?? actor, mov?.at),
      };
    }
    const sku = await nextSku(categoria);
    if (await findBySku(sku)) throw new Error('El código del producto chocó con otro. Toca «Guardar» de nuevo.');
    const ubic = fila.ubicacion.trim().toUpperCase() || null;
    const creado = await createProducto({
      sku, nombre, categoria, unidad, stock: 0, stock_min: 0, precio,
      almacen: dep.almacen, estado: 'activo', ubicacion: ubic,
    });
    let alerta: string | undefined;
    if (cant > 0) {
      try {
        await registrarMovimiento({
          producto_id: creado.id, tipo: 'creacion', delta: cant, almacen: dep.almacen, actor, actor_name: actorName,
          detalle: `Stock inicial al dar de alta el producto · ${dep.nombre} (teléfono)`, precio_unitario: precio,
        });
      } catch (err) {
        alerta = `${sku}: producto creado. Revisa el stock antes de registrar la cantidad con «Entrada» (${errMsg(err, 'error de registro')}).`;
      }
    }
    return {
      titulo: `Cargado en ${dep.nombre}: ${sku}`, alerta,
      texto: alerta ? `${sku} · ${nombre}` : mensajeProductoNuevo({
        deposito: dep.nombre, sku, nombre, categoria, unidad, cantidad: cant, costo: precio, ubicacion: ubic,
      }, actorName ?? actor),
    };
  }

  async function procesar(pendientes: FilaProductoNuevo[], decision?: { existente?: ProductoParecido }) {
    if (enCurso.current) return;
    enCurso.current = true;
    const resultados = [...avisos];
    setGuardando(true);
    setError('');
    try {
      for (const [indice, fila] of pendientes.entries()) {
        if (!decision && requiereValidacionDuplicados(dep.almacen)) {
          const similares = await buscarProductosParecidos(fila.nombre, fila.categoria, { almacen: dep.almacen });
          if (similares.length) {
            setParecidos(similares);
            return;
          }
        }
        resultados.push({ ...await guardarFila(fila, decision?.existente), nombreGuardado: fila.nombre });
        decision = undefined;
        setAvisos([...resultados]);
        setFilas(pendientes.slice(indice + 1));
      }
      terminar(resultados);
    } catch (err) {
      setError(errMsg(err, 'No se pudo guardar el siguiente producto.'));
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  }

  function guardar(e: FormEvent) {
    e.preventDefault();
    if (guardando || !filas.length) return;
    const preparadas = filas.map((fila) => ({ ...fila, nombre: fila.nombre.trim().replace(/\s+/g, ' ').toUpperCase() }));
    const normalizar = (nombre: string) => nombre.normalize('NFD').replace(/\p{M}/gu, '');
    const nombres = new Set(avisos.map((r) => normalizar(r.nombreGuardado ?? '')));
    for (const [indice, fila] of preparadas.entries()) {
      const prefijo = `Producto ${avisos.length + indice + 1}`;
      if (!fila.nombre) return setError(`${prefijo}: escribe el nombre.`);
      if (!esCategoriaReal(fila.categoria)) return setError(`${prefijo}: elige una categoría distinta de GENERAL.`);
      if (!fila.unidad) return setError(`${prefijo}: elige la unidad.`);
      const cant = leerImporte(fila.cantidad);
      if (!Number.isFinite(cant) || cant < 0) return setError(`${prefijo}: indica una cantidad válida.`);
      if (!Number.isFinite(leerImporte(fila.costo))) return setError(`${prefijo}: indica un costo válido.`);
      const nombre = normalizar(fila.nombre);
      if (nombres.has(nombre)) return setError(`${prefijo}: «${fila.nombre}» está repetido en la lista.`);
      nombres.add(nombre);
    }
    setFilas(preparadas);
    void procesar(preparadas);
  }

  if (aviso) return <Listo titulo={aviso.titulo} texto={aviso.texto} onListo={() => { void onSaved(); }} />;

  const siguiente = filas[0];

  return (
    <form className="surt-form" onSubmit={guardar}>
      <div className="surt-form-titulo"><span className="icono" aria-hidden>＋</span><strong>Producto nuevo · {dep.nombre}</strong></div>
      {avisos.length > 0 && <div role="status">
        <strong>Guardados: {avisos.length}</strong>
        {avisos.map((r) => <p key={r.titulo}>{r.titulo}{r.alerta ? ` · ${r.alerta}` : ''}</p>)}
      </div>}
      {filas.map((fila, indice) => {
        return (
          <fieldset key={fila.id} className="surt-producto-nuevo" disabled={guardando}>
            {(filas.length > 1 || avisos.length > 0) && <legend>Producto {avisos.length + indice + 1}</legend>}
            <div className="surt-campo">
              <label htmlFor={`inv-nombre-${fila.id}`}>Nombre</label>
              <input id={`inv-nombre-${fila.id}`} className="input surt-input" value={fila.nombre} onChange={(e) => editar(fila.id, 'nombre', e.target.value)}
                placeholder="Ej.: MANGUERA 2 PULGADAS" autoComplete="off" autoFocus />
            </div>
            <div className="surt-grid2">
              <div className="surt-campo">
                <label htmlFor={`inv-categoria-${fila.id}`}>Categoría</label>
                <select id={`inv-categoria-${fila.id}`} className="input surt-input" value={fila.categoria} onChange={(e) => editar(fila.id, 'categoria', e.target.value)}>
                  <option value="">Elegir…</option>
                  {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="surt-campo">
                <label htmlFor={`inv-unidad-${fila.id}`}>Unidad</label>
                <select id={`inv-unidad-${fila.id}`} className="input surt-input" value={fila.unidad} onChange={(e) => editar(fila.id, 'unidad', e.target.value)}>
                  <option value="">Elegir…</option>
                  {unidades.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            </div>
            <div className="surt-campo">
              <label htmlFor={`inv-cantidad-${fila.id}`}>¿Cuánto hay?</label>
              <input id={`inv-cantidad-${fila.id}`} className="input surt-litros" inputMode="decimal" value={fila.cantidad}
                onChange={(e) => editar(fila.id, 'cantidad', e.target.value)} placeholder="0" />
              <small className="muted">Lo que entra hoy. Si no llegó nada todavía, déjalo en 0.</small>
            </div>
            <div className="surt-grid2">
              <div className="surt-campo">
                <label htmlFor={`inv-costo-${fila.id}`}>Costo c/u (USD)</label>
                <input id={`inv-costo-${fila.id}`} className="input surt-input" inputMode="decimal" value={fila.costo}
                  onChange={(e) => editar(fila.id, 'costo', e.target.value)} placeholder="Opcional" />
              </div>
              <div className="surt-campo">
                <label htmlFor={`inv-ubicacion-${fila.id}`}>Ubicación</label>
                <input id={`inv-ubicacion-${fila.id}`} className="input surt-input" value={fila.ubicacion}
                  onChange={(e) => editar(fila.id, 'ubicacion', e.target.value)} placeholder="Opcional" autoComplete="off" />
              </div>
            </div>
            {(filas.length > 1 || avisos.length > 0) && (
              <button type="button" className="btn btn-ghost btn-grande" onClick={() => {
                setFilas((actuales) => actuales.filter((f) => f.id !== fila.id));
                setError('');
              }}>Quitar producto</button>
            )}
          </fieldset>
        );
      })}
      {error && <p role="alert" className="surt-alerta">{error}</p>}
      <button type="button" className="btn btn-ghost btn-grande" disabled={guardando}
        onClick={() => setFilas((actuales) => [...actuales, filaProductoNuevo()])}>＋ Agregar otro producto</button>
      {filas.length > 0 && <button type="submit" className="btn btn-primary surt-guardar" disabled={guardando}>
        {guardando ? 'Guardando…' : filas.length === 1 ? '✓ Guardar producto' : `✓ Guardar ${filas.length} productos`}
      </button>}
      <button type="button" className="btn btn-ghost btn-grande" disabled={guardando} onClick={() => {
        if (avisos.length) terminar(avisos);
        else onCancel();
      }}>{avisos.length ? 'Finalizar con los guardados' : 'Cancelar'}</button>
      {parecidos && siguiente && (
        <ProductoDuplicadoModal
          nombreNuevo={siguiente.nombre}
          categoriaNueva={siguiente.categoria}
          unidadNueva={siguiente.unidad}
          cantidad={leerImporte(siguiente.cantidad)}
          almacen={dep.almacen}
          parecidos={parecidos}
          onSumarStock={(existente) => { setParecidos(null); void procesar(filas, { existente }); }}
          onCrearIgual={() => { setParecidos(null); void procesar(filas, {}); }}
          onClose={() => setParecidos(null)}
          procesando={guardando}
        />
      )}
    </form>
  );
}

function FormEntrada({ dep, producto, actor, actorName, onCancel, onSaved }: {
  dep: Dep; producto: Producto; actor: string; actorName: string | null;
  onCancel: () => void; onSaved: () => Promise<void>;
}) {
  const [cantidad, setCantidad] = useState('');
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pdf, setPdf] = useState<DocMovilPdf | null>(null);
  const cant = Number(cantidad.replace(',', '.')) || 0;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (cant <= 0) return toast('Escribe cuánto llegó.', 'error');
    setGuardando(true);
    try {
      const mov = await registrarMovimiento({
        producto_id: producto.id, tipo: 'entrada', delta: cant, almacen: dep.almacen,
        actor, actor_name: actorName,
        detalle: nota.trim() ? `${nota.trim()} · ${dep.nombre} (teléfono)` : `Entrada en ${dep.nombre} (teléfono)`,
      });
      setAviso(mensajeEntrada({
        deposito: dep.nombre, sku: producto.sku, nombre: producto.nombre, unidad: producto.unidad,
        cantidad: cant, queda: Number(mov.stock_despues) || despues, nota,
      }, actorName ?? actor, mov.at));
      setPdf(docEntradaMovil({
        movId: mov.id, at: mov.at, almacen: dep.almacen, producto, cantidad: cant,
        precioUnit: mov.precio_unitario, nota,
      }, { actor, nombre: actorName }));
    } catch (err) {
      toast(errMsg(err, 'No se pudo guardar'), 'error');
    } finally {
      setGuardando(false);
    }
  }

  const despues = (Number(producto.stock) || 0) + cant;
  if (aviso) return <Listo titulo={`Entrada: +${num(cant)} ${producto.unidad} de ${producto.nombre}`} texto={aviso} pdf={pdf} onListo={() => { void onSaved(); }} />;

  return (
    <form className="surt-form" onSubmit={(e) => void guardar(e)}>
      <div className="surt-form-titulo"><span className="icono" aria-hidden>⬇</span><strong>Entrada · {producto.nombre}</strong></div>
      <div className="muted">{producto.sku} · hay {num(Number(producto.stock) || 0)} {producto.unidad}</div>
      <div className="surt-campo">
        <label htmlFor="inv-entrada-cant">¿Cuánto llegó? ({producto.unidad})</label>
        <input id="inv-entrada-cant" className="input surt-litros" inputMode="decimal" value={cantidad}
          onChange={(e) => setCantidad(e.target.value)} placeholder="0" autoFocus />
        {cant > 0 && <small className="muted">Queda en {num(despues)} {producto.unidad}.</small>}
      </div>
      <div className="surt-campo">
        <label htmlFor="inv-entrada-nota">Nota</label>
        <input id="inv-entrada-nota" className="input surt-input" value={nota} onChange={(e) => setNota(e.target.value)}
          placeholder="Opcional: de dónde vino, quién lo trajo…" autoComplete="off" />
      </div>
      <button type="submit" className="btn btn-primary surt-guardar" disabled={guardando || cant <= 0}>{guardando ? 'Guardando…' : '✓ Guardar entrada'}</button>
      <button type="button" className="btn btn-ghost btn-grande" onClick={onCancel} disabled={guardando}>← Otro producto</button>
    </form>
  );
}

function FormTraslado({
  dep,
  producto,
  productos,
  actor,
  actorName,
  depositos,
  onCancel,
  onSaved,
}: {
  dep: Dep;
  depositoActual: string;
  producto: Producto;
  productos: Producto[];
  actor: string;
  actorName: string | null;
  depositos: InfoDeposito[];
  onCancel: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const otros = useMemo(
    () => depositos.filter((d) => d.almacen.toLowerCase() !== dep.almacen.toLowerCase()),
    [depositos, dep.almacen],
  );
  const [destinoAlmacen, setDestinoAlmacen] = useState<string>(otros[0]?.almacen ?? 'General');
  // Varios productos en un solo traslado (04/11/2026): todos o ninguno.
  const [items, setItems] = useState<ItemLoteMovil[]>([{ producto, cantidad: '' }]);
  const [solicitado, setSolicitado] = useState('');
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{ titulo: string; texto: string; pdf: DocMovilPdf | null; fotos?: File[] } | null>(null);
  const [fotos, setFotos] = useState<File[]>([]);
  const listos = itemsLoteListos(items);
  const malItems = errorItemsLote(listos);
  const destinoDep = otros.find((d) => d.almacen === destinoAlmacen) ?? otros[0] ?? resolverDeposito('general');
  // Puente al OTRO SISTEMA (12/11/2026): de Los Pinos al Almacén Los Pinos de MGG.
  const puedePuente = dep.almacen === DEPOSITOS_FIJOS.general.almacen;
  const aMgg = puedePuente && destinoAlmacen === DESTINO_MGG;
  // Los Pinos → Mina: queda en tránsito hasta que la Mina lo reciba (con fotos).
  const conRecepcion = !aMgg && usaRecepcion(dep.almacen, destinoDep.almacen);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (malItems) return toast(malItems, 'error');
    if (!solicitado.trim()) return toast('Indica quién solicitó el traslado.', 'error');
    const notaConSolicitante = armarNotaConSolicitadoPor(nota, solicitado);
    setGuardando(true);
    if (aMgg) {
      try {
        const r = await enviarMaterialAMgg({
          renglones: listos.map((it) => ({
            producto: {
              id: it.producto.id, sku: it.producto.sku, nombre: it.producto.nombre, unidad: it.producto.unidad || 'UND',
              categoria: it.producto.categoria ?? null, stock: it.stock, costo: costoProducto(it.producto),
            },
            cantidad: it.cantidad,
          })),
          nota: notaConSolicitante, actor, actorName,
        });
        if (!r.entregada) toast(`El material salió, pero MGG no respondió: ${r.error ?? 'sin respuesta'}. Reinténtalo en «Envíos a MGG Los Pinos».`, 'warning');
        setAviso({
          titulo: r.entregada ? 'Enviado a MGG Los Pinos (por confirmar allá)' : 'Envío a MGG pendiente de reintentar',
          texto: mensajeEnvioMaterial(r.transferencia, actorName ?? actor), pdf: null,
        });
      } catch (err) {
        toast(errMsg(err, 'No se pudo enviar a MGG'), 'error');
      } finally {
        setGuardando(false);
      }
      return;
    }
    if (conRecepcion) {
      try {
        const t = await enviarTrasladoTransito({
          destino: destinoDep.almacen, nota: notaConSolicitante, fotos, actorName,
          items: listos.map((it) => ({ producto_id: it.producto.id, cantidad: it.cantidad })),
        });
        setAviso({ titulo: `Traslado ${t.codigo} en camino a ${destinoDep.nombre}`, texto: mensajeEnvioTraslado(t, actorName ?? actor), pdf: null, fotos });
        setGuardando(false);
        return;
      } catch (err) {
        // Mientras no se aplique el SQL de la recepción, el traslado sigue como antes (directo).
        if (errMsg(err, '') !== MSG_FALTA_SQL_TRASLADOS) {
          toast(errMsg(err, 'No se pudo enviar el traslado'), 'error');
          setGuardando(false);
          return;
        }
        toast('La recepción de traslados todavía no está activa: se trasladó directo, como antes.', 'warning');
      }
    }
    try {
      const comun = { destino: destinoDep.almacen, nota: notaConSolicitante, actor, actor_name: actorName };
      const ts = listos.length === 1
        ? [await trasladarEntreAlmacenes({ ...comun, producto_id: listos[0].producto.id, cantidad: listos[0].cantidad })]
        : await trasladarVariosEntreAlmacenes({ ...comun, items: listos.map((it) => ({ producto_id: it.producto.id, cantidad: it.cantidad })) });
      const porId = new Map(items.map((it) => [it.producto.id, it.producto]));
      setAviso({
        titulo: ts.length === 1 ? `Traslado ${ts[0].codigo} registrado` : `Traslado de ${ts.length} productos registrado`,
        texto: mensajeTraslados(ts, actorName ?? actor),
        pdf: docTrasladosMovil(ts, (id) => costoProducto(porId.get(id)), { actor, nombre: actorName }),
      });
    } catch (err) {
      toast(errMsg(err, 'No se pudo trasladar'), 'error');
    } finally {
      setGuardando(false);
    }
  }

  if (aviso) return <Listo titulo={aviso.titulo} texto={aviso.texto} pdf={aviso.pdf} fotos={aviso.fotos} onListo={() => { void onSaved(); }} />;

  return (
    <form className="surt-form" onSubmit={(e) => void guardar(e)}>
      <div className="surt-form-titulo"><span className="icono" aria-hidden>🔁</span><strong>Traslado · {items.length === 1 ? items[0].producto.nombre : `${items.length} productos`}</strong></div>

      <div className="surt-campo">
        <label style={{ fontWeight: 600, marginBottom: '.35rem', display: 'block' }}>¿A cuál depósito se traslada?</label>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(110px, 1fr))`, gap: '.5rem' }}>
          {puedePuente && (
            <button type="button" className={`btn ${aMgg ? 'btn-primary' : 'btn-ghost'}`}
              style={{ fontWeight: 600, minHeight: 46, padding: '.4rem .5rem', textAlign: 'center', fontSize: '.88rem' }}
              onClick={() => setDestinoAlmacen(DESTINO_MGG)} title={DESTINO_MATERIAL_LABEL}>
              🌐 MGG Los Pinos
            </button>
          )}
          {otros.map((d) => {
            const activo = destinoAlmacen === d.almacen;
            return (
              <button
                key={d.almacen}
                type="button"
                className={`btn ${activo ? 'btn-primary' : 'btn-ghost'}`}
                style={{ fontWeight: 600, minHeight: 46, padding: '.4rem .5rem', textAlign: 'center', fontSize: '.88rem' }}
                onClick={() => setDestinoAlmacen(d.almacen)}
              >
                {d.icono} {d.nombre.replace(/^Depósito\s+/i, '')}
              </button>
            );
          })}
        </div>
      </div>

      {aMgg ? (
      <div className="aviso info sm">
        <span className="aviso-icono">🌐</span>
        <div>
          Va por el <strong>puente al otro sistema</strong>: sale de {dep.nombre} y llega al <strong>Almacén Los Pinos de MGG</strong>,
          donde lo confirman. Si allá lo rechazan o no llega, se devuelve desde «Envíos a MGG Los Pinos».
        </div>
      </div>
      ) : (
      <div className="aviso info sm">
        <span className="aviso-icono">🔁</span>
        <div>
          De <strong>{dep.nombre}</strong> a <strong>{destinoDep.nombre}</strong>. Si allá no existe un producto, se crea con el mismo nombre, categoría y unidad.
          {conRecepcion && <> <strong>Queda en camino</strong> hasta que {destinoDep.nombre} lo reciba: allá ven tus fotos y le dan entrada.</>}
        </div>
      </div>
      )}
      <ItemsLoteMovil items={items} onChange={setItems} productos={productos} lugar={dep.nombre} disabled={guardando} />
      <CampoSolicitadoPorMovil
        id="inv-traslado-solicitado"
        value={solicitado}
        onChange={setSolicitado}
        disabled={guardando}
      />
      <div className="surt-campo">
        <label htmlFor="inv-traslado-nota">Nota</label>
        <input id="inv-traslado-nota" className="input surt-input" value={nota} onChange={(e) => setNota(e.target.value)}
          placeholder="Opcional: para qué, quién lo lleva…" autoComplete="off" />
      </div>
      {conRecepcion && (
        <FotosTrasladoInput id="inv-traslado-fotos" fotos={fotos} onChange={setFotos} rotulo="Fotos de lo que envías" disabled={guardando} />
      )}
      <button type="submit" className="btn btn-primary surt-guardar" disabled={guardando || !!malItems || !solicitado.trim() || (!otros.length && !aMgg)}>
        {guardando ? (conRecepcion || aMgg ? 'Enviando…' : 'Trasladando…') : aMgg ? '🌐 Enviar a MGG Los Pinos' : conRecepcion ? `🚚 Enviar a ${destinoDep.nombre}` : `🔁 Trasladar a ${destinoDep.nombre}`}
      </button>
      <button type="button" className="btn btn-ghost btn-grande" onClick={onCancel} disabled={guardando}>← Otro producto</button>
    </form>
  );
}
