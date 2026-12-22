import { CargaEnLinea, CargaModulo } from '@/shared/ui/CargaModulo';
import { useCallback, useEffect, useMemo, useRef, useState, Fragment } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { RUTA_TELEFONO } from '@/modules/auth/vistasTelefono';
import { useRealtime } from '@/shared/lib/useRealtime';
import { toast } from '@/shared/ui/Toast';
import { Modal, ConfirmDialog } from '@/shared/ui/Modal';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { date, money } from '@/shared/lib/format';
import { buzonDisponible } from '@/modules/libroFiscal/disponibilidad';

import {
  listEmpresasReceptoras,
  type EmpresaReceptora,
} from './empresasReceptoras.repository';
import {
  listFacturasBuzon, eliminarFacturaBuzon,
  filtrarPorTexto, rotuloNumeroFactura, ultimaCreacionBuzon,
  type FacturaExternaBuzon, type EstatusFacturaBuzon,
} from './facturasBuzon.repository';
import {
  REGLA_BUZON, obtenerUrlAdjunto, previsualizarAdjuntoBuzon,
  type AdjuntoFacturaItem,
} from './adjuntosBuzon';
import {
  isSonidoRetencionesHabilitado, toggleSonidoRetenciones,
} from './soundRetenciones';
import {
  lanzarAvisoFactura, solicitarPermisoAvisos, isNotificacionesSoportadas, getEstadoPermisoNotificacion,
} from './notificacionesDispositivo';
import { mensajeFacturaExterna } from './mensajeFacturaExterna';
import { EmpresaEditor } from './EmpresaEditor';
import { EditarFacturaBuzon } from './EditarFacturaBuzon';
import { FormularioFacturaBuzon } from './FormularioFacturaBuzon';
import { FiltroMesCarga } from './FiltroMesCarga';
import { diaVE } from '@/modules/tesoreria/tasas.repository';
import { cumpleFiltroFechaBuzon, filtrarPorFechaBuzon, mesCargaBuzon, mesSegunCampoBuzon, nombreMesCarga, type CampoFechaBuzon } from './mesesBuzon';
import { estadoRetencionDeBuzon, badgeEstadoRetencion } from './estadoRetencion';

const ESTATUS_CONFIG: Record<EstatusFacturaBuzon, { label: string; icono: string; clase: string }> = {
  recibida: { label: 'Recibida', icono: '📥', clase: 'buzon-estatus-recibida' },
  en_revision: { label: 'En revisión', icono: '⏳', clase: 'buzon-estatus-en_revision' },
  retenida: { label: 'Retención hecha', icono: '✅', clase: 'buzon-estatus-retenida' },
  descartada: { label: 'Descartada', icono: '✖', clase: 'buzon-estatus-descartada' },
};

const estatusDe = (f: FacturaExternaBuzon) => ESTATUS_CONFIG[f.estatus] ?? ESTATUS_CONFIG.recibida;

/** El texto de un error, para mostrarlo tal cual (los repositorios ya lo dan en español). */
const motivoDe = (e: unknown, porDefecto: string) => (e instanceof Error && e.message ? e.message : porDefecto);

/** La tasa con sus decimales reales (hasta 4), no recortada a 2 como el formato de montos. */
const fmtTasa = (t: number) => Number(t).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/**
 * El monto que se muestra primero es en bolívares: es como se informa a los entes
 * fiscales. Si la factura es en dólares, el monto en dólares y la tasa van debajo.
 */
function montosDeFactura(f: FacturaExternaBuzon): { principal: string; alterno: string | null } {
  if (f.moneda === 'Bs') {
    return {
      principal: money(f.montoTotal, 'Bs'),
      alterno: f.montoUsd != null && f.tasa ? `≈ ${money(f.montoUsd, 'USD')} (tasa ${fmtTasa(f.tasa)} Bs por $)` : null,
    };
  }
  if (f.tasa && f.tasa > 0) {
    return { principal: money(f.montoBs, 'Bs'), alterno: `${money(f.montoTotal, 'USD')} a ${fmtTasa(f.tasa)} Bs por $` };
  }
  return { principal: money(f.montoTotal, 'USD'), alterno: 'Sin tasa para pasarla a bolívares' };
}

export function RetencionesMovilView() {
  const { user } = useSession();
  const { can, soloTelefono, appUser } = usePermissions();
  // Cargar facturas: basta con lectura en Retenciones (la base lo permite).
  // Empresas, cambios de estado y borrar: solo con escritura (o administrador).
  const canCargar = can('retenciones', 'lectura');
  const canWrite = can('retenciones', 'escritura');
  const actorName = appUser?.nombre?.trim() || user?.email || 'Usuario';

  // ¿Están las tablas del buzón en la base? null = preguntando.
  const [disponible, setDisponible] = useState<boolean | null>(null);

  const [empresas, setEmpresas] = useState<EmpresaReceptora[]>([]);
  const [empresaFiltro, setEmpresaFiltro] = useState<string>('todas');
  const [facturas, setFacturas] = useState<FacturaExternaBuzon[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [paso, setPaso] = useState<'lista' | 'cargar'>('lista');

  const [detalle, setDetalle] = useState<FacturaExternaBuzon | null>(null);
  const [facturaWhatsApp, setFacturaWhatsApp] = useState<FacturaExternaBuzon | null>(null);
  const [facturaABorrar, setFacturaABorrar] = useState<FacturaExternaBuzon | null>(null);
  const [borrandoFactura, setBorrandoFactura] = useState(false);
  // null = cerrado; {} = crear; { empresa } = editar esa empresa (C-l). Un solo form para ambos.
  const [empresaModal, setEmpresaModal] = useState<{ empresa?: EmpresaReceptora } | null>(null);
  const [empresaRecienCreada, setEmpresaRecienCreada] = useState<string | null>(null);
  const [sonidoHabilitado, setSonidoHabilitado] = useState(isSonidoRetencionesHabilitado());
  const [busqueda, setBusqueda] = useState('');
  const [mesCarga, setMesCarga] = useState(() => mesCargaBuzon(new Date().toISOString()));
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [campoFecha, setCampoFecha] = useState<CampoFechaBuzon>('carga');
  const [estatusFiltro, setEstatusFiltro] = useState<string>('todas');
  // Para avisar solo cuando ENTRA una factura nueva: por el SELLO de creación más
  // reciente, no por el conteo. Si entra 1 y se borra 1 en la misma recarga el conteo
  // no cambia pero el sello sí, así el aviso no se pierde (C-i). Igual que la vista PC.
  const prevUltimaCreacionRef = useRef<string | null>(null);

  // Detector: sin las tablas del buzón no se consulta ni se suscribe a nada.
  useEffect(() => {
    let cancel = false;
    buzonDisponible()
      .then((ok) => { if (!cancel) setDisponible(ok); })
      .catch(() => { if (!cancel) setDisponible(false); });
    return () => { cancel = true; };
  }, []);

  // Se traen todas las facturas y se filtra por empresa en pantalla: así los
  // contadores de cada empresa son los de verdad.
  const cargarDatos = useCallback(async (avisarNuevas = false) => {
    try {
      const [empr, facs] = await Promise.all([listEmpresasReceptoras(), listFacturasBuzon()]);
      setEmpresas(empr);
      // Si entró una factura desde la última recarga (el sello más nuevo creció), suena
      // (si está activo), vibra y avisa en pantalla. facs[0] es la más reciente (orden desc).
      const ultima = ultimaCreacionBuzon(facs);
      if (avisarNuevas && prevUltimaCreacionRef.current !== null && ultima > prevUltimaCreacionRef.current) {
        lanzarAvisoFactura(facs[0], { conSonido: true });
        toast('🔔 Llegó una factura nueva al buzón', 'info');
      }
      prevUltimaCreacionRef.current = ultima;
      setFacturas(facs);
      setDetalle((actual) => {
        if (!actual) return null;
        const encontrada = facs.find((f) => f.id === actual.id);
        if (!encontrada) {
          toast('Esta factura fue eliminada del buzón.', 'warning');
          return null;
        }
        return encontrada;
      });
      setErrorCarga(null);
    } catch (e) {
      setErrorCarga(motivoDe(e, 'No se pudieron leer las facturas del buzón.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (disponible) void cargarDatos(false);
  }, [disponible, cargarDatos]);

  // Realtime para cambios en facturas externas (solo si las tablas existen): avisa de las entrantes.
  useRealtime(['retencion_facturas_externas', 'retencion_empresas_receptoras'], () => {
    void cargarDatos(true);
  }, { enabled: disponible === true });

  const toggleSonido = async () => {
    const nuevo = toggleSonidoRetenciones();
    setSonidoHabilitado(nuevo);
    if (!nuevo) { toast('Sonido silenciado 🔕', 'info'); return; }
    // Al activar los avisos se pide permiso de notificaciones, para que el banner funcione (como la vista PC).
    const estado = getEstadoPermisoNotificacion();
    if (isNotificacionesSoportadas() && estado === 'default') {
      const res = await solicitarPermisoAvisos();
      toast(
        res === 'granted'
          ? '🔔 Avisos activados: sonido y aviso en pantalla cuando entre una factura.'
          : 'Sonido activado. El navegador no dio permiso para el aviso en pantalla.',
        res === 'granted' ? 'success' : 'info',
      );
    } else if (estado === 'denied') {
      toast('Sonido activado. Los avisos en pantalla están bloqueados: toca el candado junto a la dirección para permitirlos.', 'warning');
    } else {
      toast('Sonido de facturas activado 🔔', 'info');
    }
  };

  const facturasFiltradas = useMemo(() => {
    // C-h: además del filtro por empresa (chips), búsqueda por texto y filtro de
    // estado, como la vista PC, para organizar aunque no se sepa qué se busca.
    let xs = filtrarPorFechaBuzon(facturas, {
      mes: mesCarga,
      desde: fechaDesde,
      hasta: fechaHasta,
      campoFecha,
    }).filter((f) => empresaFiltro === 'todas' || f.empresaId === empresaFiltro);
    if (estatusFiltro !== 'todas') xs = xs.filter((f) => f.estatus === estatusFiltro);
    return filtrarPorTexto(xs, busqueda);
  }, [facturas, empresaFiltro, estatusFiltro, busqueda, mesCarga, fechaDesde, fechaHasta, campoFecha]);

  const empresaSeleccionadaNombre = useMemo(() => {
    if (empresaFiltro === 'todas') return 'todas las empresas';
    const e = empresas.find((x) => x.id === empresaFiltro);
    return e?.nombreCorto || e?.nombre || 'esta empresa';
  }, [empresas, empresaFiltro]);

  const rutaVolver = soloTelefono ? RUTA_TELEFONO : '/app/retenciones';

  const cabecera = (
    <div className="buzon-head">
      <div>
        <h1>🧾 Buzón de Facturas</h1>
        <small className="muted" style={{ fontSize: '0.8rem' }}>
          Recepción externa y soportes fiscales
        </small>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        {disponible && (
          <button
            type="button"
            className={`buzon-audio-toggle ${sonidoHabilitado ? 'activo' : ''}`}
            onClick={() => void toggleSonido()}
            title={sonidoHabilitado ? 'Sonido de avisos activo' : 'Sonido desactivado'}
          >
            {sonidoHabilitado ? '🔔 Con sonido' : '🔕 Silencio'}
          </button>
        )}
        {!soloTelefono && (
          <Link
            to="/app/retenciones"
            className="btn btn-ghost"
            style={{ textDecoration: 'none' }}
          >
            💻 Vista PC
          </Link>
        )}
      </div>
    </div>
  );

  // Preguntando a la base si el buzón está activo
  if (disponible === null) {
    return (
      <div className="buzon-movil">
        {cabecera}
        <CargaModulo tipo="telefono" etiqueta={"Cargando…"} />
      </div>
    );
  }

  // El buzón todavía no está en la base: solo el aviso y el enlace para volver
  if (!disponible) {
    return (
      <div className="buzon-movil">
        {cabecera}
        <div
          style={{
            textAlign: 'center',
            padding: '2.5rem 1rem',
            background: 'var(--bg-1)',
            borderRadius: 'var(--r-lg)',
            border: '1px dashed var(--border)',
          }}
        >
          <div style={{ fontSize: '2.2rem', marginBottom: '0.5rem' }}>🧾</div>
          <p style={{ fontWeight: 700, margin: '0 0 0.3rem' }}>
            El buzón de facturas todavía no está activo en la base.
          </p>
          <p className="muted" style={{ fontSize: '0.85rem', margin: '0 0 1rem' }}>
            Cuando esté listo, aquí podrás cargar las facturas desde el teléfono.
          </p>
          <Link
            to={rutaVolver}
            className="btn primario"
            style={{ minHeight: '48px', padding: '0 1.25rem', display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}
          >
            ← Volver
          </Link>
        </div>
      </div>
    );
  }

  const sinEmpresas = !loading && !errorCarga && empresas.length === 0;

  return (
    <div className="buzon-movil">
      {/* Cabecera Móvil */}
      {cabecera}

      {/* Tabs principales de la vista teléfono */}
      <div className="buzon-tabs-top">
        <button
          type="button"
          className={`buzon-tab-btn ${paso === 'lista' ? 'activo' : ''}`}
          onClick={() => setPaso('lista')}
        >
          📋 Facturas {loading ? <CargaEnLinea etiqueta="Cargando cantidad de facturas…" /> : !errorCarga && `(${facturasFiltradas.length})`}
        </button>
        {canCargar && (
          <button
            type="button"
            className={`buzon-tab-btn ${paso === 'cargar' ? 'activo' : ''}`}
            onClick={() => setPaso('cargar')}
          >
            ➕ Cargar Factura
          </button>
        )}
      </div>

      {/* Pestaña: Formulario de Carga (con lectura en Retenciones) */}
      {paso === 'cargar' && canCargar && (loading ? <CargaModulo tipo="formulario" etiqueta="Cargando formulario y empresas receptoras…" /> : !errorCarga && (
        empresas.some((e) => e.activo) ? (
          <FormularioFacturaBuzon
            modo="crear"
            empresas={empresas}
            empresaRecienCreada={empresaRecienCreada}
            canWrite={canWrite}
            actorName={actorName}
            onCancelar={() => setPaso('lista')}
            onGuardada={(nuevaFac) => {
              setPaso('lista');
              void cargarDatos();
              setFacturaWhatsApp(nuevaFac);
            }}
            onAbrirNuevaEmpresa={() => setEmpresaModal({})}
          />
        ) : (
          <AvisoSinEmpresas canWrite={canWrite} onAgregar={() => setEmpresaModal({})} onCancelar={() => setPaso('lista')} />
        )
      ))}

      {/* Pestaña: Lista de Facturas */}
      {paso === 'lista' && (
        <>
          {errorCarga && (
            <div
              style={{
                padding: '0.75rem 1rem',
                marginBottom: '0.75rem',
                background: 'var(--bg-1)',
                borderRadius: 'var(--r-md)',
                border: '1px solid var(--danger)',
                color: 'var(--danger)',
                fontSize: '0.88rem',
              }}
            >
              {errorCarga}
              <div style={{ marginTop: '0.5rem' }}>
                <button type="button" className="btn" onClick={() => { setLoading(true); void cargarDatos(); }}>
                  Volver a intentar
                </button>
              </div>
            </div>
          )}

          {sinEmpresas ? (
            <AvisoSinEmpresas canWrite={canWrite} onAgregar={() => setEmpresaModal({})} />
          ) : (
            <>
              {/* Selector horizontal de empresas */}
              <div className="buzon-empresas-scroll">
                <button
                  type="button"
                  className={`buzon-empresa-chip ${empresaFiltro === 'todas' ? 'sel' : ''}`}
                  onClick={() => setEmpresaFiltro('todas')}
                >
                  🏢 Todas {loading ? <CargaEnLinea etiqueta="Cargando cantidad de facturas…" /> : !errorCarga && `(${facturas.length})`}
                </button>
                {empresas.map((emp) => {
                  const cant = facturas.filter((f) => f.empresaId === emp.id).length;
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      className={`buzon-empresa-chip ${empresaFiltro === emp.id ? 'sel' : ''}`}
                      onClick={() => setEmpresaFiltro(emp.id)}
                    >
                      <span style={{ color: emp.colorBadge }}>●</span> {emp.nombreCorto || emp.nombre} ({cant})
                    </button>
                  );
                })}
              </div>

              {/* C-l: editar la empresa seleccionada (con escritura). El mismo form que «Escribir otra», pre-llenado → UPDATE. */}
              {canWrite && empresaFiltro !== 'todas' && (() => {
                const emp = empresas.find((e) => e.id === empresaFiltro);
                return emp ? (
                  <div style={{ margin: '.35rem 0' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setEmpresaModal({ empresa: emp })}
                      title={`Editar los datos de ${emp.nombreCorto || emp.nombre}`}
                    >
                      ✏ Editar {emp.nombreCorto || emp.nombre}
                    </button>
                  </div>
                ) : null;
              })()}

              <FiltroMesCarga
                mes={mesCarga}
                onChange={setMesCarga}
                desde={fechaDesde}
                hasta={fechaHasta}
                onDesdeChange={setFechaDesde}
                onHastaChange={setFechaHasta}
                campoFecha={campoFecha}
                onCampoFechaChange={setCampoFecha}
              />
              {/* C-h: búsqueda + filtro de estado (como la vista PC) */}
              <div className="buzon-movil-filtros" style={{ display: 'flex', flexDirection: 'column', gap: '.5rem', margin: '.5rem 0' }}>
                <input
                  type="search"
                  className="input surt-input"
                  placeholder="🔎 Buscar por proveedor, RIF, N°, empresa o descripción…"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  aria-label="Buscar facturas del buzón"
                />
                <div className="buzon-empresas-scroll" role="group" aria-label="Filtrar por estado">
                  <button
                    type="button"
                    className={`buzon-empresa-chip ${estatusFiltro === 'todas' ? 'sel' : ''}`}
                    onClick={() => setEstatusFiltro('todas')}
                  >
                    Todos los estados
                  </button>
                  {(Object.keys(ESTATUS_CONFIG) as EstatusFacturaBuzon[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={`buzon-empresa-chip ${estatusFiltro === k ? 'sel' : ''}`}
                      onClick={() => setEstatusFiltro(k)}
                    >
                      {ESTATUS_CONFIG[k].icono} {ESTATUS_CONFIG[k].label}
                    </button>
                  ))}
                </div>
              </div>

              {loading ? (
                <CargaModulo tipo="tabla" etiqueta={"Cargando facturas…"} />
              ) : errorCarga ? null : facturasFiltradas.length === 0 ? (() => {
                const ocultasEnEmpresa = facturas.filter((f) => empresaFiltro === 'todas' || f.empresaId === empresaFiltro).length;
                return (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '2.5rem 1rem',
                    background: 'var(--bg-1)',
                    borderRadius: 'var(--r-lg)',
                    border: '1px dashed var(--border)',
                  }}
                >
                  <div style={{ fontSize: '2.2rem', marginBottom: '0.5rem' }}>📭</div>
                  <p style={{ fontWeight: 700, margin: '0 0 0.3rem' }}>
                    {ocultasEnEmpresa > 0
                      ? `No hay facturas en el filtro actual para ${empresaSeleccionadaNombre}`
                      : `No hay facturas cargadas para ${empresaSeleccionadaNombre}`}
                  </p>
                  <p className="muted" style={{ fontSize: '0.85rem', margin: '0 0 1rem' }}>
                    {ocultasEnEmpresa > 0
                      ? `Hay ${ocultasEnEmpresa} factura${ocultasEnEmpresa === 1 ? '' : 's'} en otros meses, estados o criterios de fecha.`
                      : 'Las facturas cargadas desde el teléfono o la PC aparecerán aquí al instante.'}
                  </p>
                  <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                    {ocultasEnEmpresa > 0 && (
                      <button
                        type="button"
                        className="btn primario"
                        style={{ minHeight: '48px', padding: '0 1.25rem' }}
                        onClick={() => {
                          setMesCarga('');
                          setFechaDesde('');
                          setFechaHasta('');
                          setEstatusFiltro('todas');
                          setBusqueda('');
                        }}
                      >
                        Ver todas ({ocultasEnEmpresa})
                      </button>
                    )}
                    {canCargar && (
                      <button
                        type="button"
                        className={ocultasEnEmpresa > 0 ? 'btn btn-ghost' : 'btn primario'}
                        style={{ minHeight: '48px', padding: '0 1.25rem' }}
                        onClick={() => setPaso('cargar')}
                      >
                        ➕ Cargar factura
                      </button>
                    )}
                  </div>
                </div>
                );
              })() : (
                <div>
                  {facturasFiltradas.map((fac, indice) => {
                    const estConfig = estatusDe(fac);
                    const fotosCount = fac.adjuntos.filter((a) => a.tipo === 'imagen').length;
                    const pdfsCount = fac.adjuntos.filter((a) => a.tipo === 'pdf').length;
                    const montos = montosDeFactura(fac);

                    return (
                      <Fragment key={fac.id}>
                      {(indice === 0 || mesSegunCampoBuzon(fac, campoFecha) !== mesSegunCampoBuzon(facturasFiltradas[indice - 1], campoFecha)) && (
                        <h3>{nombreMesCarga(mesSegunCampoBuzon(fac, campoFecha))} · {campoFecha === 'factura' ? 'mes de factura' : 'mes de carga'}</h3>
                      )}
                      <div className="buzon-card">
                        <div className="buzon-card-header">
                          <span className="buzon-card-empresa">
                            🏢 {fac.empresaNombre || 'Empresa'}
                          </span>
                          <span className={`buzon-estatus-pill ${estConfig.clase}`}>
                            {estConfig.icono} {estConfig.label}
                          </span>
                        </div>

                        {(() => {
                          const b = badgeEstadoRetencion(estadoRetencionDeBuzon(fac.estatus));
                          return <div><span className={b.className} title={b.tooltip} style={{ fontSize: '.7rem', padding: '1px 6px' }}>{b.label}</span></div>;
                        })()}

                        <div>
                          <div className="buzon-card-prov">{fac.proveedorNombre}</div>
                          <div className="buzon-card-rif">
                            {fac.proveedorRif ? `RIF: ${fac.proveedorRif}` : 'Sin RIF'} · Factura {rotuloNumeroFactura(fac.facturaNumero)}
                          </div>
                        </div>

                        {fac.descripcion && (
                          <p style={{ margin: '0', fontSize: '0.88rem', color: 'var(--text)' }}>
                            {fac.descripcion}
                          </p>
                        )}

                        <div className="buzon-card-montos">
                          <div>
                            <div className="buzon-card-monto-principal">{montos.principal}</div>
                            {montos.alterno && <div className="buzon-card-monto-alt">{montos.alterno}</div>}
                          </div>
                          <div style={{ textAlign: 'right', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            <div>📅 Fac: {date(fac.facturaFecha)}</div>
                            <div style={{ fontSize: '0.72rem' }}>📥 Carga: {date(diaVE(fac.createdAt))}</div>
                            <div className="buzon-card-adjuntos-info" style={{ justifyContent: 'flex-end', marginTop: '0.2rem' }}>
                              {fotosCount > 0 && <span>🖼 {fotosCount}</span>}
                              {pdfsCount > 0 && <span>📄 {pdfsCount}</span>}
                              {fotosCount === 0 && pdfsCount === 0 && <span>📎 Sin soportes</span>}
                            </div>
                          </div>
                        </div>

                        <div className="buzon-card-acciones">
                          <button
                            type="button"
                            className="btn btn-wsp"
                            onClick={() => setFacturaWhatsApp(fac)}
                          >
                            💬 WhatsApp
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => setDetalle(fac)}
                          >
                            👁 Detalle
                          </button>
                          {canWrite && (
                            <button
                              type="button"
                              className="btn btn-danger"
                              onClick={() => setFacturaABorrar(fac)}
                              title="Eliminar factura y soportes"
                            >
                              🗑
                            </button>
                          )}
                        </div>
                      </div>
                      </Fragment>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Modal: Detalle de Factura */}
      {detalle && (
        <DetalleFactura
          key={detalle.id}
          factura={detalle}
          canWrite={canWrite}
          onClose={() => setDetalle(null)}
          onGuardada={(fac) => {
            setDetalle(fac);
            setFacturas((xs) => (xs.some((f) => f.id === fac.id) ? xs.map((f) => (f.id === fac.id ? fac : f)) : [fac, ...xs]));
            if (!cumpleFiltroFechaBuzon(fac, { mes: mesCarga, desde: fechaDesde, hasta: fechaHasta, campoFecha })) {
              setMesCarga('');
              setFechaDesde('');
              setFechaHasta('');
              toast('Se mostró «Todos los meses» para que la factura corregida siga visible.', 'info');
            }
            if (estatusFiltro !== 'todas' && fac.estatus !== estatusFiltro) setEstatusFiltro('todas');
            void cargarDatos(false);
          }}
        />
      )}

      {/* Modal: Resumen WhatsApp post-carga */}
      {facturaWhatsApp && (
        <Modal
          title="Factura enviada al buzón"
          onClose={() => setFacturaWhatsApp(null)}
          size="md"
        >
          <div className="buzon-modal-whatsapp">
            <div className="buzon-aviso-exito">
              <span style={{ fontSize: '1.4rem' }}>✅</span>
              <div>
                <div>¡Factura registrada!</div>
                <small style={{ fontWeight: 400 }}>Ya está disponible en el buzón de Retenciones.</small>
              </div>
            </div>

            <p style={{ margin: '0 0 0.75rem', fontSize: '0.9rem' }}>
              Puedes pasar el resumen por WhatsApp a los grupos o al personal de contabilidad:
            </p>

            <CompartirWhatsapp texto={mensajeFacturaExterna(facturaWhatsApp)} />

            <div style={{ marginTop: '1.25rem', textAlign: 'right' }}>
              <button
                type="button"
                className="btn primario"
                style={{ width: '100%', minHeight: '48px' }}
                onClick={() => setFacturaWhatsApp(null)}
              >
                Listo / Volver a la lista
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ConfirmDialog de Borrado */}
      {facturaABorrar && canWrite && (
        <ConfirmDialog
          title="¿Eliminar esta factura?"
          message={`Se eliminará permanentemente la factura ${rotuloNumeroFactura(facturaABorrar.facturaNumero)} de ${facturaABorrar.proveedorNombre} y sus soportes adjuntos.`}
          confirmText={borrandoFactura ? 'Eliminando...' : 'Sí, eliminar factura'}
          danger
          onCancel={() => { if (!borrandoFactura) setFacturaABorrar(null); }}
          onConfirm={async () => {
            if (borrandoFactura) return;
            setBorrandoFactura(true);
            try {
              await eliminarFacturaBuzon(facturaABorrar);
              toast('Factura eliminada del buzón', 'info');
              if (detalle?.id === facturaABorrar.id) setDetalle(null);
              setFacturaABorrar(null);
            } catch (e) {
              toast(motivoDe(e, 'No se pudo borrar la factura.'), 'error');
            } finally {
              setBorrandoFactura(false);
              void cargarDatos();
            }
          }}
        />
      )}

      {/* Modal: Crear o Editar Empresa Receptora (Móvil) — editor ÚNICO EmpresaEditor (C4b, modo rápido) */}
      {empresaModal && canWrite && (
        <Modal title={empresaModal.empresa ? '✏️ Editar empresa' : '✏️ Agregar empresa que recibe facturas'} onClose={() => setEmpresaModal(null)} size="md">
          <p className="muted" style={{ margin: '0 0 .6rem', fontSize: '.85rem' }}>
            Indica a qué empresa corresponde la compra. Lo fiscal (régimen, %, alícuotas, licencia) se completa desde la PC en Parámetros.
          </p>
          <EmpresaEditor
            modo="rapido"
            empresa={empresaModal.empresa}
            onClose={() => setEmpresaModal(null)}
            onGuardada={(emp) => {
              const eraEdicion = Boolean(empresaModal.empresa);
              setEmpresas((prev) => (prev.some((x) => x.id === emp.id) ? prev.map((x) => (x.id === emp.id ? emp : x)) : [...prev, emp]));
              if (!eraEdicion) { setEmpresaFiltro(emp.id); setEmpresaRecienCreada(emp.id); }
              setEmpresaModal(null);
              toast(eraEdicion ? `Empresa ${emp.nombreCorto || emp.nombre} actualizada` : `Empresa ${emp.nombreCorto || emp.nombre} lista para usar`, 'success');
            }}
          />
        </Modal>
      )}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────
   Aviso: todavía no hay empresas que reciban facturas
   ──────────────────────────────────────────────────────────── */
function AvisoSinEmpresas({ canWrite, onAgregar, onCancelar }: {
  canWrite: boolean;
  onAgregar: () => void;
  onCancelar?: () => void;
}) {
  return (
    <div
      style={{
        textAlign: 'center',
        padding: '2.5rem 1rem',
        background: 'var(--bg-1)',
        borderRadius: 'var(--r-lg)',
        border: '1px dashed var(--border)',
        marginTop: '0.5rem',
      }}
    >
      <div style={{ fontSize: '2.2rem', marginBottom: '0.5rem' }}>🏢</div>
      <p style={{ fontWeight: 700, margin: '0 0 0.3rem' }}>
        Todavía no hay empresas que reciban facturas
      </p>
      <p className="muted" style={{ fontSize: '0.85rem', margin: '0 0 1rem' }}>
        Primero hay que cargar las empresas que reciben facturas; después podrás cargar las facturas de cada una.
        {!canWrite && ' Pídele a quien administra Retenciones que las cargue.'}
      </p>
      <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap' }}>
        {onCancelar && (
          <button type="button" className="btn" style={{ minHeight: '48px', padding: '0 1.25rem' }} onClick={onCancelar}>
            Volver a la lista
          </button>
        )}
        {canWrite && (
          <button
            type="button"
            className="btn primario"
            style={{ minHeight: '48px', padding: '0 1.25rem' }}
            onClick={onAgregar}
          >
            ➕ Agregar empresa
          </button>
        )}
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────
   Detalle de una factura del buzón. Los soportes se ven con
   enlaces firmados (de diez minutos) que se piden al abrirlo y se
   vuelven a pedir, frescos, cada vez que se toca una miniatura.
   ──────────────────────────────────────────────────────────── */
function DetalleFactura({ factura, onClose, canWrite, onGuardada }: { factura: FacturaExternaBuzon; onClose: () => void; canWrite: boolean; onGuardada: (fac: FacturaExternaBuzon) => void }) {
  const [editando, setEditando] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const estConfig = estatusDe(factura);
  const montos = montosDeFactura(factura);

  useEffect(() => {
    let cancel = false;
    const paths = factura.adjuntos.map((a) => a.path).filter(Boolean);
    setUrls({});
    if (!paths.length) return;
    void Promise.all(
      paths.map(async (path) => {
        try {
          return { path, url: await obtenerUrlAdjunto(path), error: null };
        } catch (e) {
          return { path, url: null, error: motivoDe(e, 'No se pudo abrir el archivo.') };
        }
      }),
    ).then((resultados) => {
      if (cancel) return;
      const mapa: Record<string, string> = {};
      for (const r of resultados) if (r.url) mapa[r.path] = r.url;
      setUrls(mapa);
      const fallo = resultados.find((r) => r.error);
      if (fallo?.error) toast(fallo.error, 'error');
    });
    return () => { cancel = true; };
  }, [factura]);

  // El enlace firmado dura 10 min; al tocar una miniatura se pide SIEMPRE uno fresco
  // (el que se cargó al abrir el detalle puede haber vencido).
  const abrirSoporte = async (adj: AdjuntoFacturaItem) => {
    try { await previsualizarAdjuntoBuzon(adj); }
    catch (e) { toast(motivoDe(e, 'No se pudo abrir el soporte.'), 'error'); }
  };

  if (editando) return <EditarFacturaBuzon factura={factura} onClose={() => setEditando(false)} onGuardada={(fac) => { setEditando(false); onGuardada(fac); }} />;
  return (
    <Modal
      title={`Factura ${rotuloNumeroFactura(factura.facturaNumero)} · ${factura.proveedorNombre}`}
      onClose={onClose}
      size="lg"
      footer={canWrite && ['recibida', 'en_revision'].includes(factura.estatus) ? <button type="button" className="btn btn-primary" onClick={() => setEditando(true)}>Editar datos de la factura</button> : undefined}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="buzon-card-empresa">
            🏢 {factura.empresaNombre || 'Empresa receptora'}
          </span>
          <span className={`buzon-estatus-pill ${estConfig.clase}`}>
            {estConfig.icono} {estConfig.label}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', background: 'var(--surface-2)', padding: '0.75rem', borderRadius: 'var(--r-md)' }}>
          <div>
            <small className="muted" style={{ display: 'block' }}>PROVEEDOR</small>
            <strong>{factura.proveedorNombre}</strong>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{factura.proveedorRif || 'Sin RIF'}</div>
          </div>
          <div>
            <small className="muted" style={{ display: 'block' }}>NÚMERO / CONTROL</small>
            <strong>Factura {rotuloNumeroFactura(factura.facturaNumero)}</strong>
            {factura.facturaControl && (
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Control: {factura.facturaControl}</div>
            )}
          </div>
          <div>
            <small className="muted" style={{ display: 'block' }}>FECHA FACTURA</small>
            <strong>{date(factura.facturaFecha)}</strong>
          </div>
          <div>
            <small className="muted" style={{ display: 'block' }}>MONTO TOTAL</small>
            <strong style={{ fontSize: '1.1rem' }}>{montos.principal}</strong>
            {montos.alterno && (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{montos.alterno}</div>
            )}
          </div>
        </div>

        {factura.descripcion && (
          <div>
            <small className="muted" style={{ display: 'block', fontWeight: 700 }}>DESCRIPCIÓN / CONCEPTO</small>
            <p style={{ margin: '0.2rem 0', background: 'var(--bg-1)', padding: '0.5rem', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)' }}>
              {factura.descripcion}
            </p>
          </div>
        )}

        {factura.observaciones && (
          <div>
            <small className="muted" style={{ display: 'block', fontWeight: 700 }}>NOTAS</small>
            <p style={{ margin: '0.2rem 0', background: 'var(--bg-1)', padding: '0.5rem', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)' }}>
              {factura.observaciones}
            </p>
          </div>
        )}

        <div>
          <small className="muted" style={{ display: 'block', fontWeight: 700, marginBottom: '0.4rem' }}>
            SOPORTES ADJUNTOS ({factura.adjuntos.length} de {REGLA_BUZON.maxTotal})
          </small>
          {factura.adjuntos.length === 0 ? (
            <p className="muted" style={{ fontStyle: 'italic', fontSize: '0.85rem' }}>No se subieron soportes adjuntos.</p>
          ) : (
            <div className="buzon-thumbs-grid">
              {factura.adjuntos.map((adj: AdjuntoFacturaItem) => {
                const url = urls[adj.path];
                const nombre = adj.nombreOriginal || adj.nombre || 'Soporte';
                const esImg = adj.tipo === 'imagen';
                const contenido = esImg && url ? (
                  <img src={url} alt={nombre} />
                ) : (
                  <div className="buzon-thumb-pdf">
                    <span aria-hidden>{esImg ? '🖼' : '📄'}</span>
                    <small>{nombre}</small>
                  </div>
                );
                // Siempre un botón que pide un enlace fresco al tocar: así nunca se abre uno vencido.
                return (
                  <button
                    key={adj.id}
                    type="button"
                    className="buzon-thumb-item"
                    title={nombre}
                    style={{ border: 'none', padding: 0, cursor: 'pointer', background: 'none' }}
                    onClick={() => void abrirSoporte(adj)}
                  >
                    {contenido}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
          <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.4rem' }}>
            📱 Resumen para WhatsApp:
          </div>
          <CompartirWhatsapp texto={mensajeFacturaExterna(factura)} />
        </div>
      </div>
    </Modal>
  );
}

