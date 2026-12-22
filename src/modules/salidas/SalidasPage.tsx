import { CargaModulo } from '@/shared/ui/CargaModulo';
import { quienSync } from '@/shared/lib/directorioUsuarios';
import { Quien } from '@/shared/ui/Quien';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Modal as ModalUI } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { notify } from '@/shared/lib/notify';
import { money, num, dateTime } from '@/shared/lib/format';
import { useRealtime } from '@/shared/lib/useRealtime';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import type {
  Almacen, Caja, Existencia, Movimiento, MovimientoCaja, Producto,
  SolicitudSalida, EstadoSolicitudSalida, ScopeSalida, TipoSalida, Usuario, ItemSalida,
} from '@/shared/lib/types';
import { listProductos } from '@/modules/inventario/inventario.repository';
import { listAlmacenes, listExistencias } from '@/modules/inventario/almacenes.repository';
import { listUsuarios } from '@/modules/usuarios/usuarios.repository';
import {
  listCajas, listSalidasDinero, listTrasladosDinero,
} from './cajas.repository';
import {
  listSalidasMaterial, listTrasladosMaterial,
  listSolicitudesSalida, aprobarSolicitudSalida, ejecutarSolicitudSalida, cancelarSolicitudSalida,
  editarSolicitudSalida, editarNotasSolicitudFinalizada,
} from './salidas.repository';
import { descargarSalidaDineroPdf, descargarTrasladoDineroPdf, descargarOrdenSalidaPdf } from './salidaPdf';
import { SalidaMaterialForm } from './SalidaMaterialForm';
import { TrasladoMaterialForm } from './TrasladoMaterialForm';
import { SalidasTemporalesView } from './SalidasTemporalesView';
import { ReporteDinamicoGenericoModal } from '@/shared/ui/ReporteDinamicoGenericoModal';
import { CONFIG_REPORTE_SALIDAS } from './salidasReporteDinamico';
import { SalidaDineroForm } from './SalidaDineroForm';
import { TrasladoDineroForm } from './TrasladoDineroForm';
import { ConciliarMineralModal } from './ConciliarMineralModal';
import { GestionarCajasModal } from './GestionarCajasModal';
import { SalidaMaterialDetalle } from './SalidaMaterialDetalle';
import { AdjuntosSalida } from './AdjuntosSalida';
import { BarChart, type ChartPoint } from '@/shared/ui/Chart';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { norm } from '@/shared/lib/texto';
import { mensajeError } from '@/shared/lib/errores';
import { exigeMotivoSalida, MOTIVO_SALIDA_MINIMO, MSG_MOTIVO_SALIDA } from './salidas.repository';
import {
  descargarResumenUnidadPdf, descargarResumenUnidadExcel, enviarResumenUnidadCorreo,
  type SalidaResumenRow, type GrupoUnidad, type GrupoProducto,
} from './resumenUnidadSalidas';
import {
  TOPE_COLUMNA, ETIQUETA_ACCION, accionDe, actoresDeAccion, filtrarHistorico, recortarColumna,
} from './historicoSolicitudes';
import { FechaInput } from '@/shared/ui/FechaInput';
import { listCambiosNombre, nombreEnFecha, type CambioNombre } from '@/shared/lib/nombresHistoricos';
import { puedeAprobarSalidas } from '@/modules/pedidos/aprobadoresOc';
import { useAutorizados } from '@/modules/usuarios/autorizados.repository';
import { DevolucionesMaquinaria } from '@/modules/maquinaria/DevolucionesMaquinaria';
import { crearEntregaPc } from '@/modules/maquinaria/entregasAlmacen.repository';

type Scope = 'salidas' | 'traslados' | 'temporales';
type Tipo = 'material' | 'dinero';
type Vista = 'kanban' | 'lista' | 'historico';
type Modal =
  | { kind: 'none' }
  | { kind: 'salida-material' }
  | { kind: 'traslado-material' }
  | { kind: 'salida-dinero' }
  | { kind: 'traslado-dinero' }
  | { kind: 'conciliar'; salida: MovimientoCaja }
  | { kind: 'detalle-material'; mov: Movimiento; esTraslado: boolean }
  | { kind: 'detalle-solicitud'; sol: SolicitudSalida }
  | { kind: 'resumen-unidad' }
  | { kind: 'cajas' };

/** Con un único inventario, el almacén guardado es siempre `'General'`; en la UI se
 *  muestra como «Inventario General». No cambia el valor escrito a la BD. */
function invLabel(a?: string | null): string {
  if (!a) return '—';
  return a.trim().toLowerCase() === 'general' ? 'Inventario General' : a;
}

const SOL_COLS: { key: EstadoSolicitudSalida; label: string }[] = [
  { key: 'por_aprobar', label: 'Por aprobar' },
  { key: 'aprobada', label: 'Aprobada' },
  { key: 'ejecutada', label: 'Ejecutada' },
  { key: 'cancelada', label: 'Cancelada' },
];
const SOL_ESTADO_CLASS: Record<EstadoSolicitudSalida, string> = {
  por_aprobar: 'warning', aprobada: 'info', ejecutada: 'success', cancelada: 'danger',
};

/** 12/11/2026: si la salida era para el mantenimiento de una máquina, le llega a Maquinaria.
 *  Si falla, la salida igual quedó ejecutada: se avisa y se reintenta con «🔧 Enviar a Maquinaria». */
async function entregaSiEsMantenimiento(sol: SolicitudSalida, actorName: string | null): Promise<void> {
  if (!sol.equipo_mant_id) return;
  try {
    const e = await crearEntregaPc({ solicitudSalidaId: sol.id, equipoId: sol.equipo_mant_id, nota: sol.equipo_mant_nota ?? null, actorName });
    toast(`Entrega ${e.codigo} enviada a Maquinaria (${e.equipo_nombre}).`, 'success');
  } catch (err) {
    toast(`La salida se ejecutó, pero no se pudo avisar a Maquinaria: ${err instanceof Error ? err.message : 'error'}. Reintenta con «🔧 Enviar a Maquinaria» en la solicitud.`, 'warning');
  }
}

export function SalidasPage() {
  const { user } = useSession();
  const { can, appUser, role, isAdmin } = usePermissions();
  const actorEmail = appUser?.email ?? user?.email ?? '';
  const actorRole = appUser?.role ?? role ?? (isAdmin ? 'admin' : '');
  // Aprueban (desde el 28/10/2026): el admin y los usuarios de Roles y Permisos ›
  // «Usuarios autorizados para:» con la opción «Aprobar órdenes de salida».
  useAutorizados(); // vuelve a pintar cuando cambia la lista
  const puedeAprobar = puedeAprobarSalidas(actorRole, actorEmail);
  const canWrite = isAdmin || puedeAprobar || can('salidas', 'escritura');
  const actor = actorEmail || 'sistema';
  // Nombre COMPLETO (nombre + apellido) de la persona logueada, para que las
  // solicitudes/movimientos muestren "Nombre Apellido" y no solo el nombre.
  const actorName = [appUser?.nombre, appUser?.apellido].map((v) => (v ?? '').trim()).filter(Boolean).join(' ') || null;

  const [scope, setScope] = useState<Scope>('salidas');
  // El dinero se maneja directo desde Tesorería; Salidas solo opera material.
  const tipo: Tipo = 'material';
  const [vista, setVista] = useState<Vista>('kanban');
  // Estado que el histórico trae preseleccionado: sale del «+ N más» de cada
  // columna del tablero, para que el clic caiga donde el usuario venía mirando.
  const [histEstado, setHistEstado] = useState<EstadoSolicitudSalida | ''>('');
  // Filtros de las solicitudes: por USUARIO (actor) y por SOLICITANTE (texto).
  const [fUsuario, setFUsuario] = useState('');
  const [fSolic, setFSolic] = useState('');
  const [modal, setModal] = useState<Modal>({ kind: 'none' });
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const accion = searchParams.get('accion');
    if (!accion) return;
    if (accion === 'crear' || accion === 'nueva') {
      if (canWrite) setModal({ kind: 'salida-material' });
    }
    const next = new URLSearchParams(searchParams);
    next.delete('accion');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, canWrite]);
  const [reporteDinamicoOpen, setReporteDinamicoOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const [productos, setProductos] = useState<Producto[]>([]);
  const [existencias, setExistencias] = useState<Existencia[]>([]);
  const [almacenes, setAlmacenes] = useState<Almacen[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [cajas, setCajas] = useState<Caja[]>([]);
  const [salMat, setSalMat] = useState<Movimiento[]>([]);
  const [trasMat, setTrasMat] = useState<Movimiento[]>([]);
  const [salDin, setSalDin] = useState<MovimientoCaja[]>([]);
  const [trasDin, setTrasDin] = useState<MovimientoCaja[]>([]);
  const [solicitudes, setSolicitudes] = useState<SolicitudSalida[]>([]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [pds, exs, alms, cjs, sm, tm, sd, td, sols, usrs] = await Promise.all([
        listProductos(),
        listExistencias().catch(() => [] as Existencia[]),
        listAlmacenes().catch(() => [] as Almacen[]),
        listCajas().catch(() => [] as Caja[]),
        listSalidasMaterial().catch(() => [] as Movimiento[]),
        listTrasladosMaterial().catch(() => [] as Movimiento[]),
        listSalidasDinero().catch(() => [] as MovimientoCaja[]),
        listTrasladosDinero().catch(() => [] as MovimientoCaja[]),
        listSolicitudesSalida().catch(() => [] as SolicitudSalida[]),
        listUsuarios().catch(() => [] as Usuario[]),
      ]);
      setProductos(pds); setExistencias(exs); setAlmacenes(alms); setCajas(cjs);
      setSalMat(sm); setTrasMat(tm); setSalDin(sd); setTrasDin(td); setSolicitudes(sols); setUsuarios(usrs);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cargar el módulo', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  // Realtime multiusuario: stock, cajas y solicitudes se reflejan al instante.
  useRealtime(['movimientos', 'movimientos_caja', 'cajas', 'productos', 'solicitudes_salida'], () => { void reload(); });
  useEffect(() => { void reload(); }, [reload]);

  // Mapa email → nombre completo, para mostrar quién autorizó/solicitó con su nombre
  // (las solicitudes guardan el email del aprobador, no el nombre).
  const nombrePorEmail = useMemo(() => {
    const m = new Map<string, string>();
    usuarios.forEach((u) => {
      const nom = [u.nombre, u.apellido].filter(Boolean).join(' ').trim();
      if (u.email && nom) m.set(u.email.toLowerCase(), nom);
    });
    return m;
  }, [usuarios]);
  // Con `fecha`, el nombre que tenía en ESA fecha: si después se le cambió el
  // nombre, lo que hizo antes sigue mostrando el anterior (historial de nombres).
  const [cambiosNombre, setCambiosNombre] = useState<CambioNombre[]>([]);
  useEffect(() => { listCambiosNombre().then(setCambiosNombre).catch(() => undefined); }, []);
  useRealtime(['usuarios_nombres_historial'], () => { listCambiosNombre(true).then(setCambiosNombre).catch(() => undefined); });
  const nombreDe = useCallback((email?: string | null, fecha?: string | null) => {
    if (!email) return '—';
    const actual = nombrePorEmail.get(email.toLowerCase());
    if (!actual) return email;
    return nombreEnFecha(email, actual, fecha, cambiosNombre) || actual;
  }, [nombrePorEmail, cambiosNombre]);

  const almacenesActivos = useMemo(
    () => almacenes.filter((a) => a.estado === 'activo').map((a) => a.nombre),
    [almacenes],
  );

  const esMaterial = tipo === 'material';
  const esSalida = scope === 'salidas';
  const scopeSol: ScopeSalida = esSalida ? 'salida' : 'traslado';
  const tipoSol: TipoSalida = esMaterial ? 'material' : 'dinero';

  // Solicitudes del scope+tipo activo (para el kanban de trámite).
  const solsVista = useMemo(
    () => solicitudes.filter((s) => s.scope === scopeSol && s.tipo === tipoSol),
    [solicitudes, scopeSol, tipoSol],
  );
  // Usuarios (actores) presentes en las solicitudes de la vista, para el selector de filtro.
  const usuariosDeVista = useMemo(() => {
    const m = new Map<string, string>();
    solsVista.forEach((s) => { if (s.actor) m.set(s.actor, s.actor_name || nombreDe(s.actor, s.created_at) || s.actor); });
    return Array.from(m.entries()).map(([email, nombre]) => ({ email, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [solsVista, nombreDe]);
  // Aplica los filtros por usuario (actor) y por solicitante (texto).
  const solsFiltradas = useMemo(() => {
    const q = norm(fSolic);
    return solsVista.filter((s) =>
      (!fUsuario || s.actor === fUsuario) &&
      (!q || norm(s.solicitante).includes(q) || norm(s.actor_name).includes(q)),
    );
  }, [solsVista, fUsuario, fSolic]);

  function abrirNuevo() {
    if (esSalida && esMaterial) setModal({ kind: 'salida-material' });
    else if (!esSalida && esMaterial) setModal({ kind: 'traslado-material' });
    else if (esSalida && !esMaterial) setModal({ kind: 'salida-dinero' });
    else setModal({ kind: 'traslado-dinero' });
  }
  const btnLabel = esSalida ? '+ Nueva solicitud de salida' : '🌉 Enviar casiterita al otro sistema';
  const esTemporales = scope === 'temporales';

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Salidas / Traslados</h1>
          <p className="muted hint">Toda salida o traslado de <strong>material por almacén</strong> se crea como <strong>solicitud</strong>: se registra, un usuario con <strong>control full</strong> la <strong>aprueba</strong>, y quien tenga <strong>escritura</strong> la <strong>ejecuta</strong> (ahí se descuenta el stock).</p>
        </div>
        <div className="actions">
          <button className="btn btn-ghost" onClick={() => setReporteDinamicoOpen(true)}>📊 Reporte dinámico</button>
          {!esTemporales && (
            <>
              <button className="btn btn-ghost" onClick={() => setModal({ kind: 'resumen-unidad' })}>📊 Resumen de gasto (material)</button>
              {canWrite && <button className="btn btn-primary" onClick={abrirNuevo}>{btnLabel}</button>}
            </>
          )}
        </div>
      </div>

      {/* 12/11/2026: lo que Maquinaria rechazó vuelve aquí; el almacenista le da entrada. */}
      <DevolucionesMaquinaria actorName={actorName} puedeDarEntrada={canWrite} />

      {/* Switch principal: Salidas / Traslados / Salidas Temporales (solo material; el dinero va por Tesorería) */}
      <div className="view-toggle" role="tablist" aria-label="Tipo de operación" style={{ marginBottom: '1rem' }}>
        <button className={scope === 'salidas' ? 'active' : ''} onClick={() => setScope('salidas')}>↘ Salidas</button>
        <button className={scope === 'traslados' ? 'active' : ''} onClick={() => setScope('traslados')}>🌉 Envío de casiterita</button>
        <button className={scope === 'temporales' ? 'active' : ''} onClick={() => setScope('temporales')}>🔧 Salidas Temporales</button>
      </div>

      {esTemporales ? (
        <SalidasTemporalesView
          productos={productos}
          existencias={existencias}
          almacenesList={almacenesActivos}
          actor={actor}
          actorName={actorName}
          canWrite={canWrite}
          userEmail={actor}
          userRole={role}
        />
      ) : (
      <>
      {/* Vista: tablero (trámite) / histórico de solicitudes / historial de movimientos ejecutados */}
      <div className="view-toggle" role="tablist" aria-label="Tablero, histórico o historial" style={{ marginBottom: '1rem' }}>
        <button className={vista === 'kanban' ? 'active' : ''} onClick={() => setVista('kanban')}>🗂 Solicitudes</button>
        <button className={vista === 'historico' ? 'active' : ''} onClick={() => { setHistEstado(''); setVista('historico'); }}>🗄 Histórico de solicitudes</button>
        <button className={vista === 'lista' ? 'active' : ''} onClick={() => setVista('lista')}>📜 Historial de movimientos</button>
      </div>

      {loading ? (
        <CargaModulo tipo="tablero" etiqueta={"Cargando…"} />
      ) : vista === 'kanban' ? (
        <>
          {/* Filtro por usuario (correlativo propio de cada uno) y por solicitante */}
          <div className="card" style={{ marginBottom: '1rem' }}>
            <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <div className="form-row" style={{ margin: 0 }}>
                <label style={{ fontSize: '.72rem' }}>Usuario (quién la hizo)</label>
                <select className="select" value={fUsuario} onChange={(e) => setFUsuario(e.target.value)}>
                  <option value="">Todos los usuarios</option>
                  {usuariosDeVista.map((u) => <option key={u.email} value={u.email}>{u.nombre}</option>)}
                </select>
              </div>
              <div className="form-row" style={{ margin: 0, flex: '1 1 220px' }}>
                <label style={{ fontSize: '.72rem' }}>Solicitante</label>
                <input className="input" value={fSolic} onChange={(e) => setFSolic(e.target.value)} placeholder="🔍 Buscar por solicitante…" />
              </div>
              {(fUsuario || fSolic) && (
                <button className="btn btn-ghost" onClick={() => { setFUsuario(''); setFSolic(''); }}>✕ Limpiar</button>
              )}
              <span className="muted" style={{ marginLeft: 'auto', fontSize: '.8rem' }}>{solsFiltradas.length} solicitud(es)</span>
            </div>
          </div>
          <SolicitudesKanban
            sols={solsFiltradas} nombreDe={nombreDe}
            onVer={(sol) => setModal({ kind: 'detalle-solicitud', sol })}
            onVerHistorico={(estado) => { setHistEstado(estado); setVista('historico'); }}
          />
        </>
      ) : vista === 'historico' ? (
        <HistoricoSolicitudes
          sols={solsVista}
          estado={histEstado}
          onEstado={setHistEstado}
          nombreDe={nombreDe}
          onVer={(sol) => setModal({ kind: 'detalle-solicitud', sol })}
        />
      ) : (
        <Historial
          scope={scope} tipo={tipo}
          salMat={salMat} trasMat={trasMat} salDin={salDin} trasDin={trasDin}
          canWrite={canWrite}
          onConciliar={(s) => setModal({ kind: 'conciliar', salida: s })}
          onVerMaterial={(mov, esTraslado) => setModal({ kind: 'detalle-material', mov, esTraslado })}
        />
      )}
      </>
      )}

      {modal.kind === 'detalle-solicitud' && (
        <SolicitudDetalleModal
          sol={modal.sol}
          puedeAprobar={puedeAprobar}
          canWrite={canWrite}
          productos={productos}
          existencias={existencias}
          actor={actor}
          actorName={actorName}
          nombreDe={nombreDe}
          onClose={() => setModal({ kind: 'none' })}
          onChanged={reload}
        />
      )}

      {modal.kind === 'salida-material' && (
        <SalidaMaterialForm productos={productos} existencias={existencias} almacenesList={almacenesActivos}
          actor={actor} actorName={actorName} onClose={() => setModal({ kind: 'none' })} onSaved={reload} />
      )}
      {modal.kind === 'traslado-material' && (
        <TrasladoMaterialForm productos={productos} existencias={existencias}
          actor={actor} actorName={actorName} onClose={() => setModal({ kind: 'none' })} onSaved={reload} />
      )}
      {modal.kind === 'salida-dinero' && (
        <SalidaDineroForm cajas={cajas} almacenesList={almacenesActivos}
          actor={actor} actorName={actorName} onClose={() => setModal({ kind: 'none' })} onSaved={reload} />
      )}
      {modal.kind === 'traslado-dinero' && (
        <TrasladoDineroForm cajas={cajas}
          actor={actor} actorName={actorName} onClose={() => setModal({ kind: 'none' })} onSaved={reload} />
      )}
      {modal.kind === 'conciliar' && (
        <ConciliarMineralModal salida={modal.salida} productos={productos}
          actor={actor} actorName={actorName} onClose={() => setModal({ kind: 'none' })} onSaved={reload} />
      )}
      {modal.kind === 'cajas' && (
        <GestionarCajasModal actor={actor} actorName={actorName} onClose={() => setModal({ kind: 'none' })} onCambioAplicado={reload} />
      )}
      {modal.kind === 'detalle-material' && (
        <SalidaMaterialDetalle
          mov={modal.mov}
          esTraslado={modal.esTraslado}
          producto={productos.find((p) => p.id === modal.mov.producto_id) ?? null}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}
      {modal.kind === 'resumen-unidad' && (
        <ResumenUnidadModal solicitudes={solicitudes} defaultEmail={actor} nombreDe={nombreDe} onClose={() => setModal({ kind: 'none' })} />
      )}
      {reporteDinamicoOpen && (
        <ReporteDinamicoGenericoModal
          config={CONFIG_REPORTE_SALIDAS}
          onClose={() => setReporteDinamicoOpen(false)}
        />
      )}
    </div>
  );
}

/* ───────── Resumen del gasto de material por UNIDAD SOLICITANTE ───────── */
function ResumenUnidadModal({ solicitudes, defaultEmail, nombreDe, onClose }: {
  solicitudes: SolicitudSalida[]; defaultEmail: string; nombreDe: (email?: string | null, fecha?: string | null) => string; onClose: () => void;
}) {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [dimension, setDimension] = useState<'unidad' | 'producto'>('unidad');
  const [drill, setDrill] = useState<string | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [emails, setEmails] = useState(defaultEmail);
  const [busy, setBusy] = useState(false);

  // SALIDAS y TRASLADOS de MATERIAL ejecutados = gasto de material (a costo PMP).
  const filas = useMemo<SalidaResumenRow[]>(() => {
    return solicitudes
      .filter((s) => (s.scope === 'salida' || s.scope === 'traslado') && s.tipo === 'material' && s.estado === 'ejecutada')
      .flatMap((s) => {
        const at = s.ejecutada_en ?? s.created_at;
        const esTraslado = s.scope === 'traslado';
        // Una fila por material (solicitudes multi-ítem) o una sola (legado).
        const renglones = (s.items && s.items.length)
          ? s.items.map((it) => ({ nombre: it.producto_nombre ?? '—', cantidad: Number(it.cantidad) || 0, precio: Number(it.precio_unit) || 0, unidad: it.unidad ?? '', almacen: it.almacen ?? s.almacen_origen ?? '' }))
          : [{ nombre: s.producto_nombre ?? '—', cantidad: Number(s.cantidad) || 0, precio: Number(s.precio_unit) || 0, unidad: '', almacen: s.almacen_origen ?? '' }];
        return renglones.map((r) => ({
          unidad: (s.unidad_solicitante ?? '').trim() || 'Sin unidad',
          producto: r.nombre,
          at,
          tipo: esTraslado ? 'Traslado' : 'Salida',
          codigo: s.codigo ?? '',
          solicitante: s.solicitante || quienSync(s.actor_name, s.actor) || '—',
          autorizo: s.aprobada_por ? nombreDe(s.aprobada_por, s.aprobada_en) : '',
          autorizadoEn: s.aprobada_en ?? '',
          ejecutoPor: s.ejecutada_por ? nombreDe(s.ejecutada_por, s.ejecutada_en) : '',
          origen: r.almacen,
          destinoTxt: esTraslado ? (s.almacen_destino ?? '') : (s.destino ?? ''),
          motivo: s.motivo ?? '',
          cantidad: r.cantidad,
          precioUnit: r.precio,
          unidadMedida: r.unidad,
          monto: r.cantidad * r.precio,
        } as SalidaResumenRow));
      })
      .filter((f) => {
        const dia = (f.at ?? '').slice(0, 10);
        if (desde && dia < desde) return false;
        if (hasta && dia > hasta) return false;
        return true;
      });
  }, [solicitudes, desde, hasta, nombreDe]);

  const grupos = useMemo<GrupoUnidad[]>(() => {
    const m = new Map<string, GrupoUnidad>();
    for (const f of filas) {
      const g = m.get(f.unidad) ?? { unidad: f.unidad, monto: 0, cantidad: 0, count: 0 };
      g.monto += f.monto; g.cantidad += f.cantidad; g.count += 1;
      m.set(f.unidad, g);
    }
    return [...m.values()].sort((a, b) => b.monto - a.monto);
  }, [filas]);

  const gruposProd = useMemo<GrupoProducto[]>(() => {
    const m = new Map<string, GrupoProducto>();
    for (const f of filas) {
      const g = m.get(f.producto) ?? { producto: f.producto, monto: 0, cantidad: 0, count: 0 };
      g.monto += f.monto; g.cantidad += f.cantidad; g.count += 1;
      m.set(f.producto, g);
    }
    return [...m.values()].sort((a, b) => b.monto - a.monto);
  }, [filas]);

  // Al cambiar de dimensión se cierra el drill-down abierto (las claves no se mezclan).
  function cambiarDimension(d: 'unidad' | 'producto') { setDimension(d); setDrill(null); }

  const totalMonto = grupos.reduce((a, g) => a + g.monto, 0);
  const porUnidad = dimension === 'unidad';
  const data: ChartPoint[] = porUnidad
    ? grupos.map((g) => ({ label: g.unidad, value: g.monto, tooltip: `${g.unidad}: ${money(g.monto)}` }))
    : gruposProd.map((g) => ({ label: g.producto, value: g.monto, tooltip: `${g.producto}: ${money(g.monto)}` }));
  const drillFilas = drill
    ? filas.filter((f) => (porUnidad ? f.unidad : f.producto) === drill).sort((a, b) => (a.at < b.at ? 1 : -1))
    : [];
  const meta = { desde: desde || null, hasta: hasta || null };

  async function exportar(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo exportar', 'error'); }
    finally { setBusy(false); }
  }
  async function enviar() {
    setBusy(true);
    try {
      const { destinatarios } = await enviarResumenUnidadCorreo(emails.split(/[,\s;]+/), grupos, gruposProd, filas, meta);
      toast(`Enviado a ${destinatarios.join(', ')}`, 'success');
      setEmailOpen(false);
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo enviar', 'error'); }
    finally { setBusy(false); }
  }

  const footer = <button className="btn btn-primary" onClick={onClose}>Cerrar</button>;

  return (
    <ModalUI title="📊 Gasto de material (salidas y traslados)" size="lg" onClose={onClose} footer={footer}>
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.7rem' }}>
        <label className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '.3rem', fontSize: '.8rem' }}>
          Desde <input className="input" type="date" value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} style={{ width: 'auto' }} />
        </label>
        <label className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '.3rem', fontSize: '.8rem' }}>
          Hasta <input className="input" type="date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} style={{ width: 'auto' }} />
        </label>
        {(desde || hasta) && <button className="btn btn-sm btn-ghost" onClick={() => { setDesde(''); setHasta(''); }}>✕ Fechas</button>}
        <span className="muted" style={{ fontSize: '.78rem', marginLeft: 'auto' }}>{filas.length} movimiento(s) · {money(totalMonto)}</span>
      </div>

      {/* Dimensión del resumen: por unidad solicitante o por producto */}
      <div className="view-toggle" role="tablist" aria-label="Agrupar por" style={{ marginBottom: '.6rem' }}>
        <button className={porUnidad ? 'active' : ''} onClick={() => cambiarDimension('unidad')}>🏢 Por unidad solicitante</button>
        <button className={!porUnidad ? 'active' : ''} onClick={() => cambiarDimension('producto')}>📦 Por producto</button>
      </div>

      <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', marginBottom: '.6rem' }}>
        <button className="btn btn-sm btn-ghost" disabled={busy || !filas.length} onClick={() => void exportar(() => descargarResumenUnidadPdf(grupos, gruposProd, filas, meta))}>↓ PDF</button>
        <button className="btn btn-sm btn-ghost" disabled={busy || !filas.length} onClick={() => void exportar(() => descargarResumenUnidadExcel(grupos, gruposProd, filas, meta))}>↓ Excel</button>
        <button className="btn btn-sm btn-ghost" disabled={busy || !filas.length} onClick={() => setEmailOpen((v) => !v)}>✉ Correo</button>
      </div>
      {emailOpen && (
        <div className="card" style={{ padding: '.6rem', marginBottom: '.6rem', display: 'flex', gap: '.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <input className="input" name="resumen-emails" style={{ flex: 1, minWidth: 220 }} defaultValue={emails} onChange={(e) => setEmails(e.target.value)} placeholder="correo1@…, correo2@…" />
          <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void enviar()}>{busy ? 'Enviando…' : 'Enviar'}</button>
        </div>
      )}

      {!filas.length && <EmptyState message="No hay salidas ni traslados de material ejecutados en el período." />}

      {filas.length > 0 && (
        <>
          <div className="card" style={{ padding: '.8rem', marginBottom: '.75rem' }}>
            <div className="card-title" style={{ marginBottom: '.4rem' }}><span>Gasto por {porUnidad ? 'unidad' : 'producto'} (USD)</span></div>
            <BarChart data={data} yFormatter={(v) => money(v)} emptyMessage="Sin movimientos en el período."
              onBarClick={(p) => setDrill((d) => d === p.label ? null : p.label)} />
            <p className="muted" style={{ fontSize: '.74rem', margin: '.4rem 0 0' }}>📊 Toca una barra (o una fila) para ver el detalle de {porUnidad ? 'esa unidad' : 'ese producto'}.</p>
          </div>

          {/* Tabla resumen (clic = drill-down) */}
          <div className="table-wrap" style={{ marginBottom: drill ? '.75rem' : 0 }}>
            <table className="table" style={{ fontSize: '.84rem' }}>
              <thead><tr><th>{porUnidad ? 'Unidad solicitante' : 'Producto'}</th><th style={{ textAlign: 'right' }}>Movs.</th><th style={{ textAlign: 'right' }}>Cantidad</th><th style={{ textAlign: 'right' }}>Gasto (USD)</th></tr></thead>
              <tbody>
                {porUnidad ? grupos.map((g) => (
                  <tr key={g.unidad} style={{ cursor: 'pointer', background: drill === g.unidad ? 'var(--bg-1)' : undefined }} onClick={() => setDrill((d) => d === g.unidad ? null : g.unidad)}>
                    <td>{g.unidad}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{num(g.count)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{num(g.cantidad)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{money(g.monto)}</td>
                  </tr>
                )) : gruposProd.map((g) => (
                  <tr key={g.producto} style={{ cursor: 'pointer', background: drill === g.producto ? 'var(--bg-1)' : undefined }} onClick={() => setDrill((d) => d === g.producto ? null : g.producto)}>
                    <td>{g.producto}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{num(g.count)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{num(g.cantidad)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{money(g.monto)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr style={{ fontWeight: 700 }}>
                <td style={{ textAlign: 'right' }}>TOTAL</td>
                <td className="mono" style={{ textAlign: 'right' }}>{num(filas.length)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{num(grupos.reduce((a, g) => a + g.cantidad, 0))}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(totalMonto)}</td>
              </tr></tfoot>
            </table>
          </div>

          {/* Drill-down: detalle completo (cuándo salió, quién solicitó/autorizó, origen→destino) */}
          {drill && (
            <div className="table-wrap" style={{ maxHeight: 320, overflow: 'auto' }}>
              <div className="card-title" style={{ margin: '0 0 .35rem' }}>Detalle · {drill} <span className="muted" style={{ fontWeight: 400 }}>({drillFilas.length} movimiento(s))</span></div>
              <table className="table" style={{ fontSize: '.8rem' }}>
                <thead><tr>
                  <th>Fecha y hora</th><th>Tipo</th><th>Código</th>
                  {porUnidad ? <th>Material</th> : <th>Unidad</th>}
                  <th>Solicitó</th><th>Autorizó</th><th>Origen → Destino</th>
                  <th style={{ textAlign: 'right' }}>Cant.</th><th style={{ textAlign: 'right' }}>Costo u.</th><th style={{ textAlign: 'right' }}>Gasto (USD)</th>
                </tr></thead>
                <tbody>
                  {drillFilas.map((f, i) => (
                    <tr key={i}>
                      <td>{dateTime(f.at)}</td>
                      <td>{f.tipo}</td>
                      <td className="mono">{f.codigo}</td>
                      <td>{porUnidad ? f.producto : f.unidad}</td>
                      <td>{f.solicitante}</td>
                      <td title={f.autorizadoEn ? dateTime(f.autorizadoEn) : undefined}>{f.autorizo || '—'}</td>
                      <td>{[f.origen && invLabel(f.origen), f.destinoTxt].filter(Boolean).join(' → ') || '—'}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{num(f.cantidad)}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{money(f.precioUnit)}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{money(f.monto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted" style={{ fontSize: '.72rem', margin: '.35rem 0 0' }}>Pasa el mouse sobre «Autorizó» para ver la fecha de autorización.</p>
            </div>
          )}
        </>
      )}
    </ModalUI>
  );
}

function Historial({
  scope, tipo, salMat, trasMat, salDin, trasDin, canWrite, onConciliar, onVerMaterial,
}: {
  scope: Scope; tipo: Tipo;
  salMat: Movimiento[]; trasMat: Movimiento[]; salDin: MovimientoCaja[]; trasDin: MovimientoCaja[];
  canWrite: boolean;
  onConciliar: (s: MovimientoCaja) => void;
  onVerMaterial: (mov: Movimiento, esTraslado: boolean) => void;
}) {
  // Filtros del historial: búsqueda libre + rango de fechas (aplican a material y dinero).
  const [q, setQ] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const ql = norm(q);
  const enRango = (at: string | null | undefined) => {
    const dia = (at ?? '').slice(0, 10);
    if (desde && dia < desde) return false;
    if (hasta && dia > hasta) return false;
    return true;
  };
  const filterBar = (
    <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.6rem' }}>
      <div style={{ position: 'relative' }}>
        <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="🔍 Buscar (producto, almacén, quién, motivo…)" style={{ width: 260, paddingRight: q ? '1.6rem' : undefined }} />
        {q && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setQ('')} title="Limpiar"
          style={{ position: 'absolute', right: 2, top: '50%', transform: 'translateY(-50%)', padding: '0 .3rem', lineHeight: 1 }}>✕</button>}
      </div>
      <label className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '.3rem', fontSize: '.8rem' }}>
        Desde <FechaInput value={desde} onChange={setDesde} max={hasta || undefined} style={{ width: 150 }} />
      </label>
      <label className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '.3rem', fontSize: '.8rem' }}>
        Hasta <FechaInput value={hasta} onChange={setHasta} min={desde || undefined} style={{ width: 150 }} />
      </label>
      {(q || desde || hasta) && <button className="btn btn-sm btn-ghost" onClick={() => { setQ(''); setDesde(''); setHasta(''); }}>✕ Limpiar</button>}
    </div>
  );

  // Material
  if (tipo === 'material') {
    const esTraslado = scope === 'traslados';
    const rows = (scope === 'salidas' ? salMat : trasMat).filter((m) =>
      enRango(m.at) && (!ql || [m.producto?.nombre, m.producto?.sku, m.almacen, m.destino, m.solicitante, m.actor_name, m.actor, m.detalle].some((v) => norm(v).includes(ql))));
    return (
      <>
      {filterBar}
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead>
            <tr>
              <th>Fecha</th><th>Producto</th><th>{esTraslado ? 'Origen → Destino' : 'Origen'}</th>
              <th>Realizado por</th>
              <th style={{ textAlign: 'right' }}>Cantidad</th>
              <th style={{ textAlign: 'right' }}>Precio unit.</th>
              <th style={{ textAlign: 'right' }}>Total</th>
              <th>Motivo</th>
            </tr>
          </thead>
          <tbody>
            {!rows.length ? (
              <tr><td colSpan={8}><EmptyState message={esTraslado ? 'Sin traslados de material.' : 'Sin salidas de material.'} icon="📦" /></td></tr>
            ) : rows.map((m) => {
              const cant = Math.abs(Number(m.delta) || 0);
              const precio = Number(m.precio_unitario) || 0;
              return (
                <tr key={m.id} style={{ cursor: 'pointer' }} onClick={() => onVerMaterial(m, esTraslado)} title="Ver detalle">
                  <td className="muted" style={{ fontSize: '.78rem' }}>{dateTime(m.at)}</td>
                  <td><strong>{m.producto?.nombre ?? '—'}</strong><div className="muted mono" style={{ fontSize: '.7rem' }}>{m.producto?.sku}</div></td>
                  <td>{esTraslado ? <span className="mono">{invLabel(m.almacen)} → {m.destino}</span> : <span className="badge">{invLabel(m.almacen)}</span>}</td>
                  <td>{m.solicitante || <Quien nombre={m.actor_name} correo={m.actor} vacio="—" />}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{num(cant)} {m.producto?.unidad ?? ''}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{precio ? money(precio) : '—'}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{precio ? money(precio * cant) : '—'}</td>
                  <td className="muted" style={{ fontSize: '.78rem' }}>{m.detalle || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </>
    );
  }

  // Dinero
  const esTraslado = scope === 'traslados';
  const rows = (scope === 'salidas' ? salDin : trasDin).filter((m) =>
    enRango(m.at) && (!ql || [m.caja?.nombre, m.destino, m.motivo, m.moneda].some((v) => norm(v).includes(ql))));
  return (
    <>
    {filterBar}
    <div className="table-wrap">
      <table className="table" style={{ fontSize: '.85rem' }}>
        <thead>
          <tr>
            <th>Fecha</th><th>Caja</th>
            <th>{esTraslado ? 'Hacia' : 'Dirigido a'}</th>
            <th style={{ textAlign: 'right' }}>Monto</th>
            <th>Motivo</th>
            {!esTraslado && <th>Estado</th>}
            <th></th>
          </tr>
        </thead>
        <tbody>
          {!rows.length ? (
            <tr><td colSpan={esTraslado ? 6 : 7}><EmptyState message={esTraslado ? 'Sin traslados de dinero.' : 'Sin salidas de dinero.'} icon="💵" /></td></tr>
          ) : rows.map((m) => (
            <tr key={m.id}>
              <td className="muted" style={{ fontSize: '.78rem' }}>{dateTime(m.at)}</td>
              <td>{m.caja?.nombre ?? '—'} <span className="badge">{m.moneda}</span></td>
              <td>{m.destino || '—'}</td>
              <td className="mono" style={{ textAlign: 'right' }}>{money(Number(m.monto) || 0)}</td>
              <td className="muted" style={{ fontSize: '.78rem' }}>{m.motivo || '—'}</td>
              {!esTraslado && (
                <td>
                  <span className={`badge ${m.estado_mineral === 'conciliada' ? 'success' : 'warning'}`}>
                    {m.estado_mineral === 'conciliada' ? 'Conciliada' : 'Pendiente'}
                  </span>
                </td>
              )}
              <td className="actions">
                <button className="btn btn-sm btn-ghost" onClick={() => esTraslado ? descargarTrasladoDineroPdf(m) : descargarSalidaDineroPdf(m)}>↓ PDF</button>
                {!esTraslado && canWrite && m.estado_mineral === 'pendiente' && (
                  <button className="btn btn-sm btn-primary" onClick={() => onConciliar(m)}>⛏ Recibir mineral</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

/* ───────────── Kanban de solicitudes (trámite de aprobación) ───────────── */

function resumenSolicitud(s: SolicitudSalida): string {
  if (s.tipo === 'material') {
    // Con un solo material, la cantidad lleva su unidad (05/10/2026), como en el detalle.
    const unidad = s.items?.length === 1 ? (s.items[0].unidad ?? '').trim() : '';
    const cant = `${num(Number(s.cantidad) || 0)}${unidad ? ` ${unidad}` : ''}`;
    if (s.scope === 'traslado') return `${cant} · ${invLabel(s.almacen_origen)} → ${s.almacen_destino ?? '—'}`;
    const origen = s.almacen_origen ? invLabel(s.almacen_origen) : 'Inventario General';
    return s.destino ? `${cant} · ${origen} → ${s.destino}` : `${cant} · ${origen}`;
  }
  const monto = money(Number(s.monto) || 0);
  return `${monto} ${s.moneda ?? ''} → ${s.destino ?? '—'}`;
}

function SolicitudesKanban({ sols, onVer, onVerHistorico, nombreDe }: {
  sols: SolicitudSalida[];
  onVer: (s: SolicitudSalida) => void;
  /** Salta al histórico ya filtrado por esa columna (el «+ N más»). */
  onVerHistorico: (estado: EstadoSolicitudSalida) => void;
  nombreDe: (email?: string | null, fecha?: string | null) => string;
}) {
  // Nombre completo de quien solicitó: se resuelve del usuario (email → "Nombre Apellido");
  // si no se encuentra, cae al texto guardado en la solicitud.
  const quienSolicito = (s: SolicitudSalida): string => {
    // Prioriza el campo SOLICITANTE editable (quien pide); si está vacío, cae al
    // nombre del creador (actor). Antes mostraba SIEMPRE al actor y por eso una
    // edición del solicitante "no se tomaba" en la tarjeta.
    const sol = (s.solicitante ?? '').trim();
    if (sol) return sol;
    const n = nombreDe(s.actor, s.created_at);
    return n && n !== s.actor ? n : (s.actor ?? '—');
  };
  if (!sols.length) return <EmptyState message="No hay solicitudes en esta vista. Crea una con el botón de arriba." icon="🗂" />;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '.75rem' }}>
      {SOL_COLS.map((col) => {
        const todas = sols.filter((s) => s.estado === col.key);
        // La columna muestra las ÚLTIMAS 10 (la lista ya viene de la más nueva a
        // la más vieja). Lo anterior no se pierde: vive en el histórico, que es
        // donde se puede filtrar y ver quién hizo cada cosa.
        const { visibles: items, ocultas } = recortarColumna(todas, TOPE_COLUMNA);
        return (
          <div key={col.key} className="card" style={{ margin: 0, padding: '.6rem', background: 'var(--bg-1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.5rem' }}>
              <strong style={{ fontSize: '.82rem' }}>{col.label}</strong>
              <span className={`badge ${SOL_ESTADO_CLASS[col.key]}`}>{todas.length}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '.5rem', maxHeight: '62vh', overflowY: 'auto', paddingRight: items.length > 3 ? '.2rem' : 0 }}>
              {items.map((s) => (
                <button key={s.id} className="card" onClick={() => onVer(s)}
                  style={{ margin: 0, padding: '.55rem .65rem', textAlign: 'left', cursor: 'pointer', border: '1px solid var(--border)' }}>
                  <div className="mono" style={{ fontSize: '.72rem', color: 'var(--primary-3)' }}>{s.codigo}</div>
                  <div style={{ fontSize: '.82rem', fontWeight: 600 }}>
                    {s.tipo === 'material' ? (s.producto_nombre ?? 'Material') : 'Dinero'}
                  </div>
                  <div className="muted" style={{ fontSize: '.74rem' }}>{resumenSolicitud(s)}</div>
                  <div style={{ fontSize: '.72rem', marginTop: '.2rem', color: 'var(--success)', fontWeight: 600 }}>
                    👤 {quienSolicito(s)}
                  </div>
                  <div className="muted" style={{ fontSize: '.68rem', marginTop: '.15rem' }}>{dateTime(s.created_at)}</div>
                  {s.estado === 'cancelada' && accionDe(s).motivo && (
                    <div style={{ fontSize: '.72rem', marginTop: '.25rem', color: 'var(--danger)' }}>✕ {accionDe(s).motivo}</div>
                  )}
                </button>
              ))}
              {!items.length && <div className="muted" style={{ fontSize: '.74rem', padding: '.25rem' }}>—</div>}
            </div>
            {ocultas > 0 && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => onVerHistorico(col.key)}
                style={{ width: '100%', marginTop: '.45rem', fontSize: '.74rem' }}>
                🗄 {ocultas} más en el histórico
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ───────────── Histórico de solicitudes (todo lo que el tablero ya no muestra) ─────────────
   El tablero es para lo que está en trámite: cada columna muestra las últimas
   TOPE_COLUMNA y nada más. Aquí está TODO, con filtros de verdad —incluido por QUIÉN
   HIZO LA ACCIÓN, que es lo que las tarjetas nunca dijeron: la tarjeta muestra
   al solicitante, no a quien aprobó, ejecutó o canceló. */

function HistoricoSolicitudes({ sols, estado, onEstado, nombreDe, onVer }: {
  sols: SolicitudSalida[];
  estado: EstadoSolicitudSalida | '';
  onEstado: (e: EstadoSolicitudSalida | '') => void;
  nombreDe: (email?: string | null, fecha?: string | null) => string;
  onVer: (s: SolicitudSalida) => void;
}) {
  const [texto, setTexto] = useState('');
  const [actor, setActor] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');

  const actores = useMemo(() => actoresDeAccion(sols, nombreDe), [sols, nombreDe]);
  const rows = useMemo(
    () => filtrarHistorico(sols, { texto, estado, actor, desde, hasta }),
    [sols, texto, estado, actor, desde, hasta],
  );
  const hayFiltro = !!(texto || estado || actor || desde || hasta);
  const limpiar = () => { setTexto(''); onEstado(''); setActor(''); setDesde(''); setHasta(''); };

  return (
    <>
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="form-row" style={{ margin: 0, flex: '1 1 240px' }}>
            <label style={{ fontSize: '.72rem' }}>Buscar</label>
            <input className="input" type="search" value={texto} onChange={(e) => setTexto(e.target.value)}
              placeholder="🔍 Código, material, solicitante, destino, motivo…" />
          </div>
          <div className="form-row" style={{ margin: 0 }}>
            <label style={{ fontSize: '.72rem' }}>Estado</label>
            <select className="select" value={estado} onChange={(e) => onEstado(e.target.value as EstadoSolicitudSalida | '')}>
              <option value="">Todos los estados</option>
              {SOL_COLS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </div>
          <div className="form-row" style={{ margin: 0 }}>
            <label style={{ fontSize: '.72rem' }}>Quién hizo la acción</label>
            <select className="select" value={actor} onChange={(e) => setActor(e.target.value)}>
              <option value="">Cualquiera</option>
              {actores.map((a) => <option key={a.email} value={a.email}>{a.nombre}</option>)}
            </select>
          </div>
          <div className="form-row" style={{ margin: 0 }}>
            <label style={{ fontSize: '.72rem' }}>Desde</label>
            <FechaInput value={desde} onChange={setDesde} max={hasta || undefined} style={{ width: 150 }} />
          </div>
          <div className="form-row" style={{ margin: 0 }}>
            <label style={{ fontSize: '.72rem' }}>Hasta</label>
            <FechaInput value={hasta} onChange={setHasta} min={desde || undefined} style={{ width: 150 }} />
          </div>
          {hayFiltro && <button className="btn btn-ghost" onClick={limpiar}>✕ Limpiar</button>}
          <span className="muted" style={{ marginLeft: 'auto', fontSize: '.8rem' }}>
            {rows.length} de {sols.length} solicitud(es)
          </span>
        </div>
      </div>

      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead>
            <tr>
              <th>Código</th><th>Estado</th><th>Material</th><th>Detalle</th>
              <th>Solicitante</th><th>Acción</th><th>Quién la hizo</th><th>Cuándo</th>
            </tr>
          </thead>
          <tbody>
            {!rows.length ? (
              <tr><td colSpan={8}>
                <EmptyState icon="🗄" message={hayFiltro ? 'Ninguna solicitud coincide con el filtro.' : 'Todavía no hay solicitudes.'} />
              </td></tr>
            ) : rows.map((s) => {
              const acc = accionDe(s);
              return (
                <tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => onVer(s)} title="Ver la solicitud">
                  <td className="mono" style={{ fontSize: '.78rem', color: 'var(--primary-3)' }}>{s.codigo}</td>
                  <td><span className={`badge ${SOL_ESTADO_CLASS[s.estado]}`}>{SOL_COLS.find((c) => c.key === s.estado)?.label}</span></td>
                  <td><strong>{s.tipo === 'material' ? (s.producto_nombre ?? 'Material') : 'Dinero'}</strong></td>
                  <td className="muted" style={{ fontSize: '.78rem' }}>{resumenSolicitud(s)}</td>
                  <td>{(s.solicitante ?? '').trim() || nombreDe(s.actor, s.created_at)}</td>
                  <td>{ETIQUETA_ACCION[acc.evento] ?? acc.evento}{acc.motivo && <div className="muted" style={{ fontSize: '.72rem' }}>{acc.motivo}</div>}</td>
                  <td style={{ color: 'var(--success)', fontWeight: 600 }}>{acc.actor ? nombreDe(acc.actor, acc.at) : '—'}</td>
                  <td className="muted" style={{ fontSize: '.78rem' }}>{dateTime(acc.at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ───────────── Edición de una solicitud (mientras está por aprobar) ───────────── */

interface ItemEdit {
  key: number;
  producto_id: string;
  producto_nombre: string;
  producto_sku: string | null;
  unidad: string | null;
  almacen: string | null;
  cantidad: string;
  precio_unit: string;
  observacion: string;
}

function SolicitudEditForm({ sol, actor, productos, existencias, onSaved }: {
  sol: SolicitudSalida; actor: string; productos: Producto[]; existencias: Existencia[]; onSaved: () => void;
}) {
  const esTraslado = sol.scope === 'traslado';
  const [nextKey, setNextKey] = useState(1000);
  const [agregarKey, setAgregarKey] = useState('');
  // Renglones editables: de items[] (multi) o del campo suelto (legado).
  const [items, setItems] = useState<ItemEdit[]>(() => {
    const base = (sol.items && sol.items.length)
      ? sol.items
      : (sol.producto_id
          ? [{ producto_id: sol.producto_id, producto_nombre: sol.producto_nombre ?? '', producto_sku: null, unidad: null, cantidad: Number(sol.cantidad) || 0, precio_unit: Number(sol.precio_unit) || 0, almacen: sol.almacen_origen ?? null } as ItemSalida]
          : []);
    return base.map((it, i) => ({
      key: i + 1,
      producto_id: it.producto_id,
      producto_nombre: it.producto_nombre ?? '',
      producto_sku: it.producto_sku ?? null,
      unidad: it.unidad ?? null,
      almacen: it.almacen ?? null,
      cantidad: String(Number(it.cantidad) || 0),
      precio_unit: String(Number(it.precio_unit) || 0),
      observacion: it.observacion ?? '',
    }));
  });
  const [solicitante, setSolicitante] = useState(sol.solicitante ?? '');
  const [unidadSolic, setUnidadSolic] = useState(sol.unidad_solicitante ?? '');
  const [destino, setDestino] = useState(sol.destino ?? '');
  const [motivo, setMotivo] = useState(sol.motivo ?? '');
  const [fechaEntrega, setFechaEntrega] = useState(sol.fecha_entrega ?? '');
  const [consumoInterno, setConsumoInterno] = useState(!!sol.consumo_interno);
  const [choferNombre, setChoferNombre] = useState(sol.chofer_nombre ?? '');
  const [choferCedula, setChoferCedula] = useState(sol.chofer_cedula ?? '');
  const [vehiculoDesc, setVehiculoDesc] = useState(sol.vehiculo_descripcion ?? '');
  const [vehiculoPlaca, setVehiculoPlaca] = useState(sol.vehiculo_placa ?? '');
  const [dirDespacho, setDirDespacho] = useState(sol.direccion_despacho ?? '');
  const [dirDestino, setDirDestino] = useState(sol.direccion_destino ?? '');
  // Traslado: almacén origen/destino editables (antes de aprobar).
  const [almOrigen, setAlmOrigen] = useState(sol.almacen_origen ?? '');
  const [almDestino, setAlmDestino] = useState(sol.almacen_destino ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lista de almacenes conocidos (desde las existencias) para los selectores de traslado.
  const almacenesNombres = useMemo(
    () => [...new Set(existencias.map((e) => e.almacen).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'es-VE')),
    [existencias],
  );

  function setItem(key: number, patch: Partial<ItemEdit>) {
    setItems((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }
  function quitarItem(key: number) {
    setItems((ls) => (ls.length > 1 ? ls.filter((l) => l.key !== key) : ls));
  }

  // Productos con stock para AÑADIR a la solicitud. En salida, cada material sale de
  // su almacén (todas las existencias con stock). En traslado, solo del almacén origen.
  const exMap = useMemo(() => {
    const m = new Map<string, Existencia>();
    existencias.forEach((e) => m.set(`${e.producto_id}|${e.almacen}`, e));
    return m;
  }, [existencias]);
  const opcionesAgregar = useMemo(() => {
    const activos = new Map(productos.filter((p) => p.estado === 'activo').map((p) => [p.id, p]));
    return existencias
      .filter((e) => (Number(e.stock) || 0) > 0 && activos.has(e.producto_id))
      .filter((e) => (esTraslado ? e.almacen === (almOrigen || sol.almacen_origen) : true))
      .map((e) => {
        const p = activos.get(e.producto_id)!;
        return { value: `${e.producto_id}|${e.almacen}`, label: `${p.nombre} · ${p.sku} — ${e.almacen}`, nombre: p.nombre };
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [existencias, productos, esTraslado, sol.almacen_origen, almOrigen]);

  function agregarMaterial(key: string) {
    if (!key) return;
    const [pid, alm] = key.split('|');
    if (items.some((i) => i.producto_id === pid && (i.almacen ?? '') === alm)) {
      toast('Ese material (en ese almacén) ya está en la solicitud.', 'error');
      setAgregarKey('');
      return;
    }
    const p = productos.find((x) => x.id === pid);
    if (!p) return;
    const ex = exMap.get(key);
    const precioDefault = (Number(ex?.costo_promedio) || 0) || (p.precio ?? 0) || 0;
    setItems((ls) => [...ls, {
      key: nextKey,
      producto_id: pid,
      producto_nombre: p.nombre,
      producto_sku: p.sku ?? null,
      unidad: p.unidad ?? null,
      almacen: alm,
      cantidad: '1',
      precio_unit: String(precioDefault),
      observacion: '',
    }]);
    setNextKey((k) => k + 1);
    setAgregarKey('');
  }

  const total = items.reduce((a, i) => a + (Number(i.cantidad) || 0) * (Number(i.precio_unit) || 0), 0);

  async function guardar() {
    setError(null);
    if (!solicitante.trim()) { setError('Indica quién hace la solicitud.'); return; }
    const itemsLimpios: ItemSalida[] = items
      .filter((i) => (Number(i.cantidad) || 0) > 0)
      .map((i) => ({
        producto_id: i.producto_id,
        producto_nombre: i.producto_nombre,
        producto_sku: i.producto_sku,
        unidad: i.unidad,
        cantidad: Number(i.cantidad) || 0,
        precio_unit: Number(i.precio_unit) || 0,
        almacen: i.almacen,
        observacion: i.observacion.trim() || null,
      }));
    if (sol.tipo === 'material' && !itemsLimpios.length) { setError('Debe quedar al menos un material con cantidad mayor que 0.'); return; }
    setSaving(true);
    try {
      if (esTraslado) {
        if (!almOrigen.trim() || !almDestino.trim()) { setError('Indica el almacén de origen y el destino.'); setSaving(false); return; }
        if (almOrigen === almDestino) { setError('El almacén origen y destino deben ser distintos.'); setSaving(false); return; }
      }
      if (exigeMotivoSalida(sol.scope, sol.tipo) && motivo.trim().length < MOTIVO_SALIDA_MINIMO) {
        setError(MSG_MOTIVO_SALIDA); setSaving(false); return;
      }
      await editarSolicitudSalida(sol, {
        items: sol.tipo === 'material' ? itemsLimpios : undefined,
        almacenOrigen: esTraslado ? almOrigen : undefined,
        almacenDestino: esTraslado ? almDestino : undefined,
        solicitante,
        unidadSolicitante: unidadSolic,
        destino: esTraslado ? undefined : destino,
        motivo,
        fechaEntrega,
        consumoInterno,
        choferNombre, choferCedula,
        vehiculoDescripcion: vehiculoDesc, vehiculoPlaca,
        direccionDespacho: dirDespacho, direccionDestino: dirDestino,
        actor,
      });
      notify(`Solicitud ${sol.codigo} actualizada`, 'success');
      onSaved();
    } catch (e) {
      setError(mensajeError(e, 'No se pudo guardar.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}><strong>Error:</strong> {error}</div>}

      <div className="form-grid">
        <div className="form-row">
          <label>Solicitante</label>
          <input className="input" defaultValue={solicitante} onChange={(e) => setSolicitante(e.target.value)} />
        </div>
        <div className="form-row">
          <label>Unidad solicitante</label>
          <input className="input" defaultValue={unidadSolic} onChange={(e) => { e.target.value = e.target.value.toUpperCase(); setUnidadSolic(e.target.value); }} placeholder="Departamento / unidad" />
        </div>
      </div>

      {esTraslado && (
        <div className="form-grid" style={{ marginTop: '.25rem' }}>
          <div className="form-row">
            <label>Almacén de origen</label>
            <select className="select" value={almOrigen} onChange={(e) => setAlmOrigen(e.target.value)}>
              {!almacenesNombres.includes(almOrigen) && almOrigen && <option value={almOrigen}>{almOrigen}</option>}
              {almacenesNombres.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <small className="muted">Al cambiarlo, los materiales se toman de este almacén (con su stock).</small>
          </div>
          <div className="form-row">
            <label>Almacén destino</label>
            <select className="select" value={almDestino} onChange={(e) => setAlmDestino(e.target.value)}>
              <option value="">— elegir —</option>
              {!almacenesNombres.includes(almDestino) && almDestino && <option value={almDestino}>{almDestino}</option>}
              {almacenesNombres.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
        </div>
      )}

      {sol.tipo === 'material' && (
        <>
          <label style={{ display: 'block', fontSize: '.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.04em', fontWeight: 600, margin: '.5rem 0 .35rem' }}>
            Materiales <span className="muted" style={{ textTransform: 'none' }}>(se puede cambiar cantidad, costo, observación y añadir materiales{esTraslado ? '; salen del almacén origen elegido' : '; cada uno sale de su almacén'})</span>
          </label>
          <div className="table-wrap">
            <table className="table" style={{ fontSize: '.82rem' }}>
              <thead><tr><th>Producto</th>{!esTraslado && <th>Almacén</th>}<th className="num">Cantidad</th><th className="num">Costo u.</th><th className="num">Subtotal</th><th></th></tr></thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.key}>
                    <td>{it.producto_nombre}{it.producto_sku ? <div className="muted mono" style={{ fontSize: '.7rem' }}>{it.producto_sku}</div> : null}
                      <input className="input" style={{ marginTop: '.25rem', fontSize: '.74rem' }} defaultValue={it.observacion}
                        onChange={(e) => setItem(it.key, { observacion: e.target.value })} placeholder="Observación (opcional)" />
                    </td>
                    {!esTraslado && <td className="muted">{invLabel(it.almacen ?? sol.almacen_origen)}</td>}
                    <td className="num"><input className="input mono" type="number" min={0} step="any" style={{ width: 90, textAlign: 'right' }}
                      value={it.cantidad} onChange={(e) => setItem(it.key, { cantidad: e.target.value })} /></td>
                    <td className="num"><input className="input mono" type="number" min={0} step="any" style={{ width: 90, textAlign: 'right' }}
                      value={it.precio_unit} onChange={(e) => setItem(it.key, { precio_unit: e.target.value })} /></td>
                    <td className="num mono">{money((Number(it.cantidad) || 0) * (Number(it.precio_unit) || 0))}</td>
                    <td>{items.length > 1 && <button type="button" className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => quitarItem(it.key)} title="Quitar">✕</button>}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr style={{ fontWeight: 700 }}><td colSpan={esTraslado ? 3 : 4} className="num">Total</td><td className="num mono">{money(total)}</td><td></td></tr></tfoot>
            </table>
          </div>
          {/* Añadir un material nuevo a la solicitud */}
          <div className="form-row" style={{ marginTop: '.5rem' }}>
            <label>＋ Añadir material</label>
            <SearchSelect value={agregarKey} onChange={agregarMaterial}
              options={opcionesAgregar.map((o) => ({ value: o.value, label: o.label }))}
              placeholder={opcionesAgregar.length ? '🔍 Buscar producto con stock para agregarlo…' : '— no hay materiales con stock disponibles —'} />
            <small className="muted">
              {esTraslado
                ? `Solo materiales con stock en el almacén origen (${sol.almacen_origen ?? '—'}).`
                : 'Cada material se descuenta del almacén donde está. Al elegirlo se agrega con cantidad 1 y su costo (PMP).'}
            </small>
          </div>
        </>
      )}

      <div className="form-grid" style={{ marginTop: '.5rem' }}>
        <div className="form-row">
          <label>{exigeMotivoSalida(sol.scope, sol.tipo) ? 'Motivo de la salida' : 'Motivo / detalle'}</label>
          <input className="input" defaultValue={motivo} onChange={(e) => setMotivo(e.target.value)}
            required={exigeMotivoSalida(sol.scope, sol.tipo)}
            minLength={exigeMotivoSalida(sol.scope, sol.tipo) ? MOTIVO_SALIDA_MINIMO : undefined}
            placeholder="Motivo del despacho, referencia…" />
        </div>
        <div className="form-row">
          <label>Fecha de entrega</label>
          <input className="input" type="date" value={fechaEntrega} onChange={(e) => setFechaEntrega(e.target.value)} />
        </div>
      </div>

      {!esTraslado && (
        <div className="form-row" style={{ marginTop: '.25rem' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.45rem', cursor: 'pointer' }}>
            <input type="checkbox" checked={consumoInterno} onChange={(e) => setConsumoInterno(e.target.checked)} />
            Consumo interno
          </label>
          {!consumoInterno && (
            <input className="input" style={{ marginTop: '.4rem' }} defaultValue={destino} onChange={(e) => setDestino(e.target.value)} placeholder="Dirigido a (destino)" />
          )}
        </div>
      )}

      {!consumoInterno && (
        <>
          <label style={{ display: 'block', fontSize: '.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.04em', fontWeight: 600, margin: '.6rem 0 .35rem' }}>
            Transporte y direcciones
          </label>
          <div className="form-grid">
            <div className="form-row">
              <label>Chofer / responsable</label>
              <input className="input" defaultValue={choferNombre} onChange={(e) => { e.target.value = e.target.value.toUpperCase(); setChoferNombre(e.target.value); }} />
            </div>
            <div className="form-row">
              <label>C.I. chofer</label>
              <input className="input mono" defaultValue={choferCedula} onChange={(e) => setChoferCedula(e.target.value)} />
            </div>
          </div>
          <div className="form-grid">
            <div className="form-row">
              <label>Vehículo</label>
              <input className="input" defaultValue={vehiculoDesc} onChange={(e) => { e.target.value = e.target.value.toUpperCase(); setVehiculoDesc(e.target.value); }} />
            </div>
            <div className="form-row">
              <label>Placa</label>
              <input className="input mono" defaultValue={vehiculoPlaca} onChange={(e) => { e.target.value = e.target.value.toUpperCase(); setVehiculoPlaca(e.target.value); }} />
            </div>
          </div>
          <div className="form-row">
            <label>Dirección de despacho</label>
            <input className="input" defaultValue={dirDespacho} onChange={(e) => { e.target.value = e.target.value.toUpperCase(); setDirDespacho(e.target.value); }} />
          </div>
          <div className="form-row">
            <label>Dirección de destino</label>
            <input className="input" defaultValue={dirDestino} onChange={(e) => { e.target.value = e.target.value.toUpperCase(); setDirDestino(e.target.value); }} />
          </div>
        </>
      )}

      {/* Las fotos y documentos se cambian aquí, mientras la solicitud sigue por aprobar. */}
      <AdjuntosSalida modulo={sol.scope === 'traslado' ? 'traslado' : 'salida'} refId={sol.id} actor={actor} />

      <div className="actions" style={{ marginTop: '.75rem', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void guardar()}>
          {saving ? 'Guardando…' : '💾 Guardar cambios'}
        </button>
      </div>
    </div>
  );
}

/* ───────────── Detalle + acciones de una solicitud ───────────── */

function SolicitudDetalleModal({
  sol, puedeAprobar, canWrite, productos, existencias, actor, actorName, nombreDe, onClose, onChanged,
}: {
  sol: SolicitudSalida;
  puedeAprobar: boolean;
  canWrite: boolean;
  productos: Producto[];
  existencias: Existencia[];
  actor: string;
  actorName: string | null;
  nombreDe: (email?: string | null, fecha?: string | null) => string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [motivoCancel, setMotivoCancel] = useState('');
  const [editando, setEditando] = useState(false);
  // APROBAR es solo para full control (admin / permiso full). EJECUTAR (descuenta stock)
  // lo puede hacer también quien tenga permiso de ESCRITURA: ve el botón Ejecutar, pero
  // NO el de Aprobar. Así separamos la autorización (full) de la ejecución (escritura).
  const puedeEjecutar = puedeAprobar || canWrite;
  // Se puede editar mientras esté POR APROBAR (aún no movió stock).
  const puedeEditar = canWrite && sol.estado === 'por_aprobar';
  // En FINALIZADA solo se pueden editar las notas/motivo (anotación adicional, no cambia nada más).
  const puedeEditarNota = canWrite && sol.estado === 'ejecutada';
  const [editandoNota, setEditandoNota] = useState(false);
  const [nMotivo, setNMotivo] = useState(sol.motivo ?? '');
  // En la salida de material el motivo no se puede dejar vacío al editar la nota.
  const motivoNotaFalta = exigeMotivoSalida(sol.scope, sol.tipo) && nMotivo.trim().length < MOTIVO_SALIDA_MINIMO;
  const [nNota, setNNota] = useState(sol.nota_entrega ?? '');

  const ejecutarLabel =
    sol.tipo === 'dinero'
      ? (sol.scope === 'traslado' ? 'Ejecutar (traslado de caja)' : 'Ejecutar (egreso de caja)')
      : (sol.scope === 'traslado' ? 'Ejecutar (mueve stock)' : 'Ejecutar (descuenta stock)');

  async function run(fn: () => Promise<void>, okMsg: string) {
    setBusy(true);
    try {
      await fn();
      notify(okMsg, 'success');
      onChanged();
      onClose();
    } catch (e) {
      toast(mensajeError(e, 'No se pudo completar la acción'), 'error');
    } finally {
      setBusy(false);
    }
  }

  const footer = editando ? (
    <button className="btn btn-ghost" onClick={() => setEditando(false)} disabled={busy}>Volver al detalle</button>
  ) : editandoNota ? (
    <>
      <button className="btn btn-ghost" onClick={() => setEditandoNota(false)} disabled={busy}>Cancelar</button>
      <button className="btn btn-primary" disabled={busy || motivoNotaFalta}
        title={motivoNotaFalta ? MSG_MOTIVO_SALIDA : undefined}
        onClick={() => run(() => editarNotasSolicitudFinalizada(sol, { motivo: nMotivo, notaEntrega: nNota, actor }), 'Nota actualizada')}>
        💾 Guardar nota
      </button>
    </>
  ) : (
    <>
      {sol.tipo === 'material' && (
        <button className="btn btn-ghost" disabled={busy}
          onClick={() => { void descargarOrdenSalidaPdf(sol, nombreDe).catch((e) => toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error')); }}>
          ↓ Orden de salida (PDF)
        </button>
      )}
      {puedeEditar && (
        <button className="btn btn-ghost" disabled={busy} onClick={() => setEditando(true)} title="Editar esta solicitud (mientras está por aprobar)">
          ✏ Editar
        </button>
      )}
      {sol.estado === 'ejecutada' && sol.equipo_mant_id && puedeEjecutar && (
        <button className="btn btn-ghost" disabled={busy} title="Si al ejecutar no se pudo avisar a Maquinaria, envíala desde aquí"
          onClick={() => run(async () => {
            const e = await crearEntregaPc({ solicitudSalidaId: sol.id, equipoId: sol.equipo_mant_id as string, nota: sol.equipo_mant_nota ?? null, actorName });
            toast(`Entrega ${e.codigo} enviada a Maquinaria (${e.equipo_nombre}).`, 'success');
          }, 'Entrega enviada a Maquinaria')}>
          🔧 Enviar a Maquinaria
        </button>
      )}
      {puedeEditarNota && (
        <button className="btn btn-ghost" disabled={busy} onClick={() => setEditandoNota(true)} title="Agregar / editar la nota o motivo (no cambia nada más; sigue finalizada)">
          📝 Editar nota
        </button>
      )}
      {puedeAprobar && sol.estado === 'por_aprobar' && (
        <button className="btn btn-primary" disabled={busy}
          onClick={() => run(() => aprobarSolicitudSalida(sol, actor), `Solicitud ${sol.codigo} aprobada`)}>
          ✔ Aprobar
        </button>
      )}
      {puedeEjecutar && sol.estado === 'aprobada' && (
        <button className="btn btn-primary" disabled={busy}
          onClick={() => run(async () => {
            await ejecutarSolicitudSalida(sol, actor, actorName);
            await entregaSiEsMantenimiento(sol, actorName);
          }, `Solicitud ${sol.codigo} ejecutada`)}>
          {ejecutarLabel}
        </button>
      )}
      {sol.estado !== 'ejecutada' && sol.estado !== 'cancelada' && (
        <button className="btn btn-danger" disabled={busy} onClick={() => setCancelOpen(true)}>Cancelar solicitud</button>
      )}
      <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Cerrar</button>
    </>
  );

  if (editando) {
    return (
      <ModalUI title={`Editar solicitud ${sol.codigo}`} size="lg" onClose={onClose} footer={footer}>
        <SolicitudEditForm sol={sol} actor={actor} productos={productos} existencias={existencias} onSaved={() => { onChanged(); onClose(); }} />
      </ModalUI>
    );
  }

  if (editandoNota) {
    return (
      <ModalUI title={`Nota · Solicitud ${sol.codigo}`} onClose={onClose} footer={footer}>
        <p className="muted" style={{ marginTop: 0, fontSize: '.85rem' }}>
          Solo edita la <strong>nota/motivo</strong>. No cambia productos, cantidades, montos ni el estado (sigue <strong>Finalizada</strong>).
        </p>
        <div className="form-row" style={{ marginBottom: '.6rem' }}>
          <label>{exigeMotivoSalida(sol.scope, sol.tipo) ? 'Motivo de la salida (obligatorio)' : 'Motivo / detalle'}</label>
          <textarea className="input" rows={2} value={nMotivo} onChange={(e) => setNMotivo(e.target.value)} placeholder="Motivo del movimiento…" />
        </div>
        <div className="form-row">
          <label>Nota de entrega <span className="muted">(opcional)</span></label>
          <textarea className="input" rows={2} value={nNota} onChange={(e) => setNNota(e.target.value)} placeholder="Nota adicional…" />
        </div>
      </ModalUI>
    );
  }

  return (
    <ModalUI title={`Solicitud ${sol.codigo}`} onClose={onClose} footer={footer}>
      <table className="table" style={{ fontSize: '.85rem' }}>
        <tbody>
          <tr><td className="muted">Tipo</td><td>{sol.scope === 'traslado' ? 'Traslado' : 'Salida'} de {sol.tipo === 'dinero' ? 'dinero' : 'material'}</td></tr>
          <tr><td className="muted">Estado</td><td><span className={`badge ${SOL_ESTADO_CLASS[sol.estado]}`}>{SOL_COLS.find((c) => c.key === sol.estado)?.label}</span></td></tr>
          <tr><td className="muted">Solicitante</td><td>{(() => { const s = (sol.solicitante ?? '').trim(); if (s) return s; const n = nombreDe(sol.actor, sol.created_at); return n && n !== sol.actor ? n : (sol.actor ?? '—'); })()}</td></tr>
          {sol.sede_origen && <tr><td className="muted">Sede origen</td><td>{sol.sede_origen}</td></tr>}
          {sol.unidad_solicitante && <tr><td className="muted">Unidad solicitante</td><td>{sol.unidad_solicitante}</td></tr>}
          {!!sol.items?.some((it) => it.vale_cocina) && <tr><td className="muted">Vale a Cocina</td><td style={{ color: 'var(--warning, #f59e0b)' }}>🍽 Los alimentos de esta salida no descuentan inventario: el consumo lo registra Distribución de comidas. Limpieza y demás sí descuentan.</td></tr>}
          {sol.tipo === 'material' ? (
            <>
              <tr><td className="muted">{sol.scope === 'traslado' ? 'Origen → Destino' : 'Inventario'}</td>
                <td>{sol.scope === 'traslado' ? `${invLabel(sol.almacen_origen)} → ${sol.almacen_destino}` : invLabel(sol.almacen_origen)}</td></tr>
              {/* La tabla va SIEMPRE que haya renglones, aunque sea uno solo (05/10/2026): antes con
                  un solo material se mostraba «Producto / Cantidad» sin unidad ni precio. */}
              {sol.items && sol.items.length > 0 ? (
                <tr>
                  <td className="muted">Materiales</td>
                  <td>
                    <table className="table" style={{ fontSize: '.8rem', margin: 0 }}>
                      <thead><tr><th>Producto</th>{sol.scope !== 'traslado' && <th>Almacén</th>}<th className="num">Cantidad</th><th className="num">P. unit.</th><th className="num">Subtotal</th></tr></thead>
                      <tbody>
                        {sol.items.map((it, i) => (
                          <tr key={i}>
                            <td>{it.producto_nombre}{it.producto_sku ? ` · ${it.producto_sku}` : ''}
                              {it.vale_cocina && <div style={{ fontSize: '.72rem', color: 'var(--warning, #f59e0b)' }} title="Comida entregada a Cocina: el stock lo descuenta Distribución de comidas al servir el plato">🍽 Vale de entrega · no descuenta stock</div>}
                              {it.observacion && <div className="muted" style={{ fontSize: '.72rem' }}>📝 {it.observacion}</div>}</td>
                            {sol.scope !== 'traslado' && <td>{invLabel(it.almacen ?? sol.almacen_origen)}</td>}
                            <td className="num mono">{num(Number(it.cantidad) || 0)} {it.unidad ?? ''}</td>
                            <td className="num mono">{money(Number(it.precio_unit) || 0)}</td>
                            <td className="num mono">{money((Number(it.cantidad) || 0) * (Number(it.precio_unit) || 0))}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot><tr><td colSpan={sol.scope !== 'traslado' ? 4 : 3} className="num"><strong>Total</strong></td><td className="num mono"><strong>{money(sol.items.reduce((a, it) => a + (Number(it.cantidad) || 0) * (Number(it.precio_unit) || 0), 0))}</strong></td></tr></tfoot>
                    </table>
                  </td>
                </tr>
              ) : (
                <>
                  <tr><td className="muted">Producto</td><td>{sol.producto_nombre ?? '—'}</td></tr>
                  <tr><td className="muted">Cantidad</td><td className="mono">{num(Number(sol.cantidad) || 0)}</td></tr>
                </>
              )}
            </>
          ) : (
            <>
              <tr><td className="muted">Monto</td><td className="mono">{money(Number(sol.monto) || 0)} {sol.moneda ?? ''}</td></tr>
              <tr><td className="muted">{sol.scope === 'traslado' ? 'Hacia' : 'Dirigido a'}</td><td>{sol.destino ?? '—'}</td></tr>
            </>
          )}
          {sol.motivo && <tr><td className="muted">Motivo</td><td>{sol.motivo}</td></tr>}
          {sol.nota_entrega && <tr><td className="muted">Nota de entrega</td><td>📝 {sol.nota_entrega}</td></tr>}
          {sol.consumo_interno && <tr><td className="muted">Tipo</td><td><span className="badge">CONSUMO INTERNO</span></td></tr>}
          {sol.chofer_nombre && <tr><td className="muted">Chofer / responsable</td><td>{sol.chofer_nombre}{sol.chofer_cedula ? ` · C.I. ${sol.chofer_cedula}` : ''}</td></tr>}
          {(sol.vehiculo_descripcion || sol.vehiculo_placa) && <tr><td className="muted">Vehículo</td><td>{[sol.vehiculo_descripcion, sol.vehiculo_placa].filter(Boolean).join(' · ')}</td></tr>}
          {sol.direccion_despacho && <tr><td className="muted">Dirección de despacho</td><td>{sol.direccion_despacho}</td></tr>}
          {sol.direccion_destino && <tr><td className="muted">Dirección de destino</td><td>{sol.direccion_destino}</td></tr>}
          <tr><td className="muted">Creada</td><td>{dateTime(sol.created_at)}</td></tr>
          {sol.aprobada_en && <tr><td className="muted">Autorizada por</td><td>{nombreDe(sol.aprobada_por, sol.aprobada_en)} · {dateTime(sol.aprobada_en)}</td></tr>}
          {sol.ejecutada_en && <tr><td className="muted">Ejecutada por</td><td>{nombreDe(sol.ejecutada_por, sol.ejecutada_en)} · {dateTime(sol.ejecutada_en)}</td></tr>}
          {sol.estado === 'cancelada' && (() => {
            // El motivo se guarda en el historial (evento «cancelada»), no en una columna.
            const c = accionDe(sol);
            return (
              <>
                <tr><td className="muted">Cancelada por</td><td>{c.actor ? `${nombreDe(c.actor, c.at)} · ${dateTime(c.at)}` : '—'}</td></tr>
                <tr><td className="muted">Motivo de la cancelación</td><td style={{ color: 'var(--danger)', fontWeight: 600 }}>{c.motivo || '—'}</td></tr>
              </>
            );
          })()}
        </tbody>
      </table>

      <AdjuntosSalida modulo={sol.scope === 'traslado' ? 'traslado' : 'salida'} refId={sol.id} actor={actor} soloLectura />

      {puedeEjecutar && !puedeAprobar && sol.estado === 'por_aprobar' && (
        <div className="muted" style={{ fontSize: '.78rem', marginTop: '.5rem' }}>
          Vas a poder <strong>ejecutar</strong> esta solicitud una vez que un <strong>usuario autorizado</strong> la <strong>apruebe</strong>.
        </div>
      )}
      {!puedeEjecutar && sol.estado !== 'ejecutada' && sol.estado !== 'cancelada' && (
        <div className="muted" style={{ fontSize: '.78rem', marginTop: '.5rem' }}>
          Solo un usuario autorizado puede aprobar o ejecutar esta solicitud.
        </div>
      )}

      {cancelOpen && (
        <div className="card" style={{ marginTop: '.75rem', borderColor: 'var(--danger)' }}>
          <label className="muted" style={{ fontSize: '.8rem' }}>Motivo de la cancelación</label>
          <textarea className="input" name="motivo-cancel" rows={2} defaultValue={motivoCancel} onChange={(e) => setMotivoCancel(e.target.value)} placeholder="Indica por qué se cancela…" />
          <div className="actions" style={{ marginTop: '.5rem' }}>
            <button className="btn btn-sm btn-ghost" onClick={() => setCancelOpen(false)} disabled={busy}>Volver</button>
            <button className="btn btn-sm btn-danger" disabled={busy || !motivoCancel.trim()}
              onClick={() => run(() => cancelarSolicitudSalida(sol, actor, motivoCancel.trim()), `Solicitud ${sol.codigo} cancelada`)}>
              Confirmar cancelación
            </button>
          </div>
        </div>
      )}
    </ModalUI>
  );
}
