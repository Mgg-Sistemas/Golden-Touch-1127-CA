/* ============================================================
   Golden Touch · Combustible · Surtidor (vista de teléfono)

   La pantalla del que está al lado del tanque con el celular: elige el
   tanque, toca «Surtir a un equipo», «Pasar a otro tanque» o «Entrada»,
   pone los litros, a qué equipo/camión va, quién autorizó, le saca fotos
   y guarda. La merma no se carga desde aquí (02/10/2026): es de la PC. Abajo ve los últimos movimientos del tanque y
   puede abrir cada uno para ver o agregar fotos, o borrarlo (con
   confirmación). El 📊 Reporte muestra un rango de fechas por tipo, con
   las fotos de cada movimiento.

   Escribe en las MISMAS tablas que el módulo de PC (registrarUso /
   registrarTraslado / registrarEntrada / eliminarMovimientoTanque, con
   PMP y contadores encadenados), así que
   lo que se hace aquí aparece al instante en la PC y viceversa (realtime).
   Corregir litros, equipo u hora es tarea de la PC.
   ============================================================ */
import { useQuien } from '@/shared/lib/directorioUsuarios';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { useAlertaCombustiblePush } from './useAlertaCombustiblePush';
import { useRealtime } from '@/shared/lib/useRealtime';
import { toast } from '@/shared/ui/Toast';
import { Modal } from '@/shared/ui/Modal';
import { CargaTelefono } from '@/modules/inventario/CargaTelefono';
import { EmptyState } from '@/shared/ui/EmptyState';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { num, date, dateTime, money } from '@/shared/lib/format';
import type { CatalogoCombustible, MovimientoTanque, TanqueCombustible, TipoCatalogoCombustible, TipoMovTanque } from '@/shared/lib/types';
import {
  listTanques, listCatalogos, listMovimientosTanque, registrarUso, registrarTraslado, registrarEntrada, registrarMerma,
  actualizarMovimientoTanque, eliminarMovimientoTanque, ultimoHorometroEquipo, ultimoContadorTanque, ultimoKilometrajeEquipo,
  setMovimientoCuaderno,
} from './tanques.repository';
import { AdjuntosSalida, SelectorAdjuntos } from '@/modules/salidas/AdjuntosSalida';
import { adjuntosCombustible, MODULO_ADJUNTO_TANQUE } from './adjuntosCombustible.repository';
import { SurtidorReporteMovil } from './SurtidorReporteMovil';
import { CalculadoraCubicacionModal } from './CalculadoraCubicacionModal';
import { mensajeMovimiento } from './mensajeMovimiento';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { horaAInput, horaDesdeInput } from './horaMovimiento';
import { contadorFinalPropuesto, pasaPorSurtidor } from './contadorSurtidor';
import { errorHorometro, faltaHorometroFinal, horasTrabajadas } from './horometroEquipo';
import { errorSaldoInsuficiente, litrosExtraQueSalen, tanqueSinLitros } from './saldoSuficiente';
import { esBidon, etiquetaTanqueDestino } from './bidonCombustible';
import { calcularMermaImplicitaTanque, DEFAULT_MERMA_IMPLICITA_PCT, generarObservacionMermaImplicita } from './mermaImplicita';
import { calcularContrasteVarilla, detectarTanqueMovilPorEquipo, obtenerAlturaMaxCmTanque } from './contrasteVarilla';
import { mensajeError } from '@/shared/lib/errores';
import { useFichasEquipos } from './fichasEquipos';
import { opcionesEquipos } from './opcionesEquipos';
import type { MaquinariaEquipo } from '@/modules/maquinaria/maquinariaEquipos.repository';

/** Cuántos movimientos se ven en el teléfono. El libro completo está en la PC. */
export const ULTIMOS_EN_TELEFONO = 10;

const ICONO: Record<TipoMovTanque, string> = { entrada: '⬇', uso: '⛽', traslado: '🔁', retorno: '↩', merma: '🔻' };
const NOMBRE_TIPO: Record<TipoMovTanque, string> = { entrada: 'Entrada', uso: 'Surtido', traslado: 'Traslado', retorno: 'Retorno', merma: 'Merma' };

const hoyVE = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const horaVE = () => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Caracas', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true }).format(new Date());

/** Movimientos que se pueden registrar desde el teléfono (surtido, traslado, entrada y merma). */
type TipoSurtidor = 'uso' | 'traslado' | 'entrada' | 'merma';

const TITULO: Record<TipoSurtidor, string> = {
  uso: 'Surtir a un equipo',
  traslado: 'Pasar a otro tanque',
  entrada: 'Entrada de combustible',
  merma: 'Registrar merma / faltante',
};

export function SurtidorMovilView() {
  const { user } = useSession();
  const { can, appUser, soloTelefono, vistasTelefono } = usePermissions();
  const canWrite = can('combustible', 'escritura');

  // Alerta push al acceder al módulo surtidor móvil si la alerta roja está activa
  useAlertaCombustiblePush('modulo');
  const isAdmin = can('combustible', 'full');
  // Rol solo teléfono: no tiene módulo de PC al que ir.
  const esSurtidor = soloTelefono;
  const actor = user?.email ?? 'sistema';
  const actorName = appUser?.nombre?.trim() || user?.email || null;

  const [tanques, setTanques] = useState<TanqueCombustible[]>([]);
  const [catalogos, setCatalogos] = useState<CatalogoCombustible[]>([]);
  const [selId, setSelId] = useState('');
  const [movs, setMovs] = useState<MovimientoTanque[]>([]);
  const [todosMovs, setTodosMovs] = useState<MovimientoTanque[]>([]);
  const [pagina, setPagina] = useState(0);
  const listaRef = useRef<HTMLElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const [conteo, setConteo] = useState<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(true);
  const turnoMovs = useRef(0);
  const [cargaMovs, setCargaMovs] = useState<{ id: string; error: boolean } | null>(null);
  const [paso, setPaso] = useState<'inicio' | 'form'>('inicio');
  const [tipo, setTipo] = useState<TipoSurtidor>('uso');
  const [detalle, setDetalle] = useState<MovimientoTanque | null>(null);
  const [reporte, setReporte] = useState(false);
  const [calculadoraOpen, setCalculadoraOpen] = useState(false);
  // Fichas de Maquinaria (27/10/2026): para que la lista de equipos muestre el alias
  // (L220G, EC240…) agrupado por apartado, en vez de 164 nombres largos mezclados.
  const fichas = useFichasEquipos();

  const reloadBase = useCallback(async () => {
    const [ts, cat] = await Promise.all([listTanques(), listCatalogos()]);
    const activos = ts.filter((t) => (t as { estado?: string }).estado !== 'inactivo');
    setTanques(activos);
    setCatalogos(cat);
    // No preseleccionar tanque por omisión: evita cargar movimientos en el tanque equivocado.
    setSelId((prev) => (prev && activos.some((t) => t.id === prev) ? prev : ''));
  }, []);

  // Solo los últimos 10 del tanque, del más nuevo al más viejo: en el teléfono no se
  // lee un libro mayor, se mira lo que acaba de pasar.
  const reloadMovs = useCallback(async (id: string): Promise<MovimientoTanque[]> => {
    const turno = ++turnoMovs.current;
    if (!id) {
      setMovs([]); setTodosMovs([]); setConteo(new Map()); setCargaMovs(null);
      return [];
    }
    let todos: MovimientoTanque[];
    try {
      todos = await listMovimientosTanque(id);
    } catch (e) {
      if (turno === turnoMovs.current) {
        setMovs([]);
        setTodosMovs([]);
        setCargaMovs({ id, error: true });
      }
      throw e;
    }
    if (turno !== turnoMovs.current) return [];
    setTodosMovs(todos);
    const ultimos = todos.slice(-ULTIMOS_EN_TELEFONO).reverse();
    setMovs(ultimos);
    setCargaMovs({ id, error: false });
    try {
      const fotos = await adjuntosCombustible.contar(MODULO_ADJUNTO_TANQUE, ultimos.map((m) => m.id));
      if (turno === turnoMovs.current) setConteo(fotos);
    } catch { /* Las fotos no bloquean la lista de movimientos. */ }
    return ultimos;
  }, []);

  useEffect(() => {
    let cancel = false;
    reloadBase().catch((e) => { if (!cancel) toast(mensajeError(e, 'No se pudo cargar'), 'error'); })
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [reloadBase]);
  useEffect(() => { void reloadMovs(selId).catch(() => {}); }, [selId, reloadMovs]);
  useRealtime(['combustible_tanques', 'combustible_tanque_movimientos', 'combustible_contador_cambios', 'combustible_catalogos', 'combustible_adjuntos', 'maquinaria_lecturas', 'maquinaria_equipos'], () => {
    void reloadBase().catch(() => {});
    void reloadMovs(selId).catch(() => {});
  }, { pollMs: 30000 });

  const movsOrdenados = useMemo(() => [...todosMovs].reverse(), [todosMovs]);
  const totalPaginas = Math.max(1, Math.ceil(movsOrdenados.length / ULTIMOS_EN_TELEFONO));
  const paginaActual = Math.min(pagina, totalPaginas - 1);
  const visibles = useMemo(
    () => movsOrdenados.slice(paginaActual * ULTIMOS_EN_TELEFONO, (paginaActual + 1) * ULTIMOS_EN_TELEFONO),
    [movsOrdenados, paginaActual],
  );

  // Al cambiar de tanque, volver siempre a la página 1.
  useEffect(() => { setPagina(0); }, [selId]);

  // Al avanzar de página, cargar los contadores de fotos de los movimientos visibles.
  useEffect(() => {
    const ids = visibles.map((m) => m.id);
    if (!ids.length || paginaActual === 0) return;
    let cancel = false;
    void adjuntosCombustible.contar(MODULO_ADJUNTO_TANQUE, ids)
      .then((extra) => {
        if (cancel) return;
        setConteo((prev) => {
          const next = new Map(prev);
          extra.forEach((v, k) => next.set(k, v));
          return next;
        });
      })
      .catch(() => {});
    return () => { cancel = true; };
  }, [visibles, paginaActual]);

  function irAPagina(p: number) {
    setPagina(Math.max(0, Math.min(totalPaginas - 1, p)));
    listaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function onListaTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    swipeStartRef.current = t ? { x: t.clientX, y: t.clientY } : null;
  }

  function onListaTouchEnd(e: React.TouchEvent) {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || totalPaginas <= 1) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx < 0 && paginaActual < totalPaginas - 1) irAPagina(paginaActual + 1);
    else if (dx > 0 && paginaActual > 0) irAPagina(paginaActual - 1);
  }

  const sel = useMemo(() => tanques.find((t) => t.id === selId) ?? null, [tanques, selId]);
  // Si el movimiento abierto lo borró otro (o se borró aquí), el detalle se cierra solo.
  const detalleVivo = detalle ? todosMovs.find((m) => m.id === detalle.id) ?? movs.find((m) => m.id === detalle.id) ?? null : null;
  useEffect(() => {
    if (detalle && !loading && todosMovs.length && !todosMovs.some((m) => m.id === detalle.id)) setDetalle(null);
  }, [detalle, todosMovs, loading]);

  function abrirForm(t: TipoSurtidor) { setTipo(t); setPaso('form'); }

  return (
    <div className="surtidor">
      <header className="surt-head">
        <div className="surt-head-top">
          <div style={{ minWidth: 0 }}>
            <h1>⛽ Surtidor</h1>
            <div className="muted" style={{ fontSize: '.82rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{actorName ?? actor}</div>
          </div>
          {!esSurtidor && (
            <Link to="/app/combustible" className="btn btn-ghost btn-sm surt-head-nav" title="Ir al módulo completo en PC">
              🖥 PC
            </Link>
          )}
          {esSurtidor && vistasTelefono.length > 1 && (
            <Link to="/app/telefono" className="btn btn-ghost btn-sm surt-head-nav">
              📱 Pantallas
            </Link>
          )}
        </div>
        <div className="surt-head-tools">
          <button
            type="button"
            className="btn btn-ghost surt-tool-btn"
            onClick={() => setCalculadoraOpen(true)}
            title="Calculadora rápida de cubicación por varilla en cm"
          >
            📐 Cubicación
          </button>
          <button
            type="button"
            className="btn btn-ghost surt-tool-btn"
            onClick={() => setReporte(true)}
            disabled={!tanques.length}
            title="Movimientos por rango de fechas, agrupados por tipo, con sus fotos"
          >
            📊 Reporte
          </button>
        </div>
      </header>

      {loading && (
        <>
          <CargaTelefono etiqueta="Cargando tanques de combustible" />
          {canWrite && <CargaTelefono acciones={4} primeraAncha />}
        </>
      )}
      {!loading && !tanques.length && <EmptyState icon="⛽" message="No hay tanques activos. Se crean desde el módulo en la PC." />}

      {!loading && !!tanques.length && !sel && (
        <>
          <div className="surt-rotulo">1. Selecciona el tanque</div>
          <div className="surt-tanques" role="tablist" aria-label="Tanques">
            {tanques.map((t) => {
              const bidon = esBidon(t.nombre);
              const saldo = Number(t.saldo_litros) || 0;
              const cap = Number(t.capacidad_litros) || Number(t.capacidad_calculada_litros) || 0;
              const pct = !bidon && cap > 0 ? Math.min(100, Math.max(0, Math.round((saldo / cap) * 100))) : null;
              const sinLitros = !bidon && tanqueSinLitros(t.saldo_litros);
              const nivelClase = sinLitros || (pct != null && pct <= 12)
                ? 'danger'
                : pct != null && pct <= 25
                  ? 'warn'
                  : 'ok';
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={false}
                  className={`surt-tanque${bidon ? ' is-bidon' : ''}${sinLitros ? ' is-empty' : ''}`}
                  onClick={() => { setSelId(t.id); setPaso('inicio'); }}
                >
                  <div className="surt-tanque-top">
                    <span className="nombre">{bidon ? `🪣 ${t.nombre}` : t.nombre}</span>
                  </div>
                  <div className="saldo">
                    {num(saldo)} <small>L</small>
                    {pct != null && <span className={`surt-tanque-pct ${nivelClase}`}>{pct}%</span>}
                  </div>
                  {bidon ? (
                    <div className="surt-tanque-foot" style={{ color: 'var(--primary)' }}>Salida directa</div>
                  ) : (
                    <>
                      {pct != null && (
                        <div className="surt-gauge" aria-hidden="true">
                          <div className={`surt-gauge-fill ${nivelClase}`} style={{ width: `${pct}%` }} />
                        </div>
                      )}
                      <div className="surt-tanque-foot">
                        {sinLitros
                          ? <span style={{ color: 'var(--danger)', fontWeight: 700 }}>Sin litros</span>
                          : cap > 0
                            ? <>de {num(cap)} L</>
                            : 'Disponible'}
                      </div>
                    </>
                  )}
                </button>
              );
            })}
          </div>
          <p className="muted" style={{ fontSize: '.82rem', textAlign: 'center', marginTop: '.75rem' }}>
            Toca un tanque para ver sus acciones e historial.
          </p>
        </>
      )}

      {sel && paso === 'inicio' && (() => {
        const bidon = esBidon(sel.nombre);
        const saldo = Number(sel.saldo_litros) || 0;
        const cap = Number(sel.capacidad_litros) || Number(sel.capacidad_calculada_litros) || 0;
        const pct = !bidon && cap > 0 ? Math.min(100, Math.max(0, Math.round((saldo / cap) * 100))) : null;
        const sinLitros = !bidon && tanqueSinLitros(sel.saldo_litros);
        const nivelClase = sinLitros || (pct != null && pct <= 12) ? 'danger' : pct != null && pct <= 25 ? 'warn' : 'ok';
        return (
          <div className="surt-tanque-activo">
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="surt-tanque-activo-top">
                <strong>{bidon ? `🪣 ${sel.nombre}` : sel.nombre}</strong>
                {pct != null && <span className={`surt-tanque-pct ${nivelClase}`}>{pct}%</span>}
              </div>
              <div className="surt-tanque-activo-saldo">
                {num(saldo)} <small>L</small>
                {!bidon && cap > 0 && <span className="muted"> · de {num(cap)} L</span>}
                {bidon && <span style={{ color: 'var(--primary)' }}> · Salida directa</span>}
              </div>
              {pct != null && (
                <div className="surt-gauge" aria-hidden="true" style={{ marginTop: '.28rem' }}>
                  <div className={`surt-gauge-fill ${nivelClase}`} style={{ width: `${pct}%` }} />
                </div>
              )}
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm surt-cambiar-btn"
              onClick={() => { setSelId(''); setPaso('inicio'); }}
            >
              ⇄ Cambiar
            </button>
          </div>
        );
      })()}

      {sel && esBidon(sel.nombre) && (
        <div className="aviso info sm" style={{ margin: '.75rem 0' }}>
          <span className="aviso-icono">🪣</span>
          <div><strong>{sel.nombre}</strong> funciona como receptáculo de salida directa: no acumula saldo. Para cargarlo, surte o traslada combustible desde el <strong>Tanque 1</strong> o <strong>Tanque 3</strong> y se registrará automáticamente como salida.</div>
        </div>
      )}

      {sel && !esBidon(sel.nombre) && paso === 'inicio' && canWrite && tanqueSinLitros(sel.saldo_litros) && (
        <div className="aviso warning sm" style={{ margin: '.75rem 0' }}>
          <span className="aviso-icono">⛔</span>
          <div><strong>{sel.nombre} está sin litros.</strong> No se puede surtir ni pasar a otro tanque hasta que entre combustible.</div>
        </div>
      )}
      {!loading && paso === 'inicio' && canWrite && !!sel && cargaMovs?.id !== sel.id && (
        <CargaTelefono acciones={4} primeraAncha />
      )}
      {sel && cargaMovs?.id === sel.id && paso === 'inicio' && canWrite && (
        <div className="surt-acciones">
          <button type="button" className="surt-btn primario" onClick={() => abrirForm('uso')} disabled={tanqueSinLitros(sel.saldo_litros)}>
            <span className="icono" aria-hidden>⛽</span>
            <span>Surtir a un equipo</span>
            <small>Sale combustible de {sel.nombre} a un equipo o camión</small>
          </button>
          <button type="button" className="surt-btn" onClick={() => abrirForm('traslado')} disabled={tanqueSinLitros(sel.saldo_litros)}>
            <span className="icono" aria-hidden>🔁</span>
            <span>Pasar a otro tanque</span>
            <small>Traslado a otro tanque</small>
          </button>
          <button type="button" className="surt-btn entrada" onClick={() => abrirForm('entrada')}>
            <span className="icono" aria-hidden>⬇</span>
            <span>Entrada</span>
            <small>Llega combustible al tanque</small>
          </button>
          <button type="button" className="surt-btn merma" onClick={() => abrirForm('merma')} disabled={tanqueSinLitros(sel.saldo_litros)}>
            <span className="icono" aria-hidden>🔻</span>
            <span>Merma</span>
            <small>Faltante, evaporación o ajuste en {sel.nombre}</small>
          </button>
        </div>
      )}
      {sel && !canWrite && <div className="aviso warning sm" style={{ margin: '.75rem 0' }}><span className="aviso-icono">👁</span><div>Tu rol solo puede ver. Para registrar surtidos hace falta escritura en Combustible.</div></div>}

      {sel && paso === 'form' && (
        <FormularioSurtido key={`${sel.id}-${tipo}`} tipo={tipo} tanque={sel} tanques={tanques} catalogos={catalogos} fichas={fichas}
          movimientosTanque={todosMovs} isAdmin={isAdmin}
          actor={actor} actorName={actorName}
          onCancel={() => setPaso('inicio')}
          onSaved={async (movId) => {
            setPaso('inicio');
            await reloadBase().catch(() => {});
            const lista = await reloadMovs(sel.id).catch(() => [] as MovimientoTanque[]);
            // Se abre el detalle de lo recién cargado: es donde está el botón para pasarlo por WhatsApp.
            const nuevo = movId ? (lista ?? []).find((m) => m.id === movId) : null;
            if (nuevo) setDetalle(nuevo);
          }} />
      )}

      {sel && (
        <section
          className="surt-lista"
          ref={listaRef}
          onTouchStart={onListaTouchStart}
          onTouchEnd={onListaTouchEnd}
        >
          <div className="surt-hist-head">
            <h2>
              {paginaActual === 0 ? `Últimos ${ULTIMOS_EN_TELEFONO}` : 'Historial'} · {sel.nombre}
            </h2>
            {movsOrdenados.length > 0 && (
              <span className="muted" style={{ fontSize: '.76rem' }}>
                {num(movsOrdenados.length)} {movsOrdenados.length === 1 ? 'mov.' : 'movs.'}
              </span>
            )}
          </div>
          {cargaMovs?.id !== sel.id ? (
            <CargaTelefono etiqueta="Cargando movimientos del tanque" />
          ) : cargaMovs.error ? (
            <p className="muted" role="status">No se pudieron cargar los movimientos del tanque.</p>
          ) : (
            <>
              {totalPaginas > 1 && (
                <div className="surt-pag">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={paginaActual <= 0}
                    onClick={() => irAPagina(paginaActual - 1)}
                    aria-label="Página anterior"
                  >
                    ←
                  </button>
                  <span className="surt-pag-info">
                    Pág. {paginaActual + 1} / {totalPaginas} · desliza ↔
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={paginaActual >= totalPaginas - 1}
                    onClick={() => irAPagina(paginaActual + 1)}
                    aria-label="Página siguiente"
                  >
                    →
                  </button>
                </div>
              )}
              {!visibles.length && <p className="muted">Este tanque no tiene movimientos todavía.</p>}
              <div key={`${sel.id}-${paginaActual}`} className="surt-page-anim">
                {visibles.map((m) => {
                  const entra = m.tipo === 'entrada' || m.tipo === 'retorno';
                  const merma = m.tipo === 'merma';
                  const n = conteo.get(m.id) ?? 0;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`surt-mov${entra ? ' is-entra' : merma ? ' is-merma' : ''}`}
                      onClick={() => setDetalle(m)}
                    >
                      <span className="icono" aria-hidden>{ICONO[m.tipo]}</span>
                      <span style={{ minWidth: 0 }}>
                        <div className="titulo">{m.equipo || m.observacion || NOMBRE_TIPO[m.tipo]}</div>
                        <div className="sub">
                          <span>{NOMBRE_TIPO[m.tipo]}</span>
                          {' · '}
                          <span className="surt-mov-fecha">
                            {date(m.fecha)}{m.hora ? ` ${m.hora}` : ''}
                          </span>
                          {m.autorizado_por ? ` · Aut.: ${m.autorizado_por}` : ''}
                          {n > 0 ? ` · 📎 ${n}` : ''}
                        </div>
                      </span>
                      <span className={`litros${entra ? ' entra' : ''}`}>{entra ? '+' : '−'}{num(m.litros)} L</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {detalleVivo && (
        <DetalleMovil
          mov={detalleVivo}
          tanque={tanques.find((t) => t.id === detalleVivo.tanque_id) ?? null}
          tanques={tanques}
          catalogos={catalogos}
          fichas={fichas}
          canWrite={canWrite}
          esSurtidor={esSurtidor}
          actor={actor}
          onClose={() => setDetalle(null)}
          onBorrado={async () => { setDetalle(null); await reloadBase().catch(() => {}); await reloadMovs(selId).catch(() => {}); }}
          onActualizado={async () => { await reloadBase().catch(() => {}); await reloadMovs(selId).catch(() => {}); }}
        />
      )}

      {reporte && <SurtidorReporteMovil tanques={tanques} tanqueInicial={selId} onClose={() => setReporte(false)} />}
      {calculadoraOpen && (
        <CalculadoraCubicacionModal
          tanqueInicial={tanques.find((t) => t.id === selId)?.nombre}
          tanques={tanques}
          onClose={() => setCalculadoraOpen(false)}
        />
      )}
    </div>
  );
}

/* ───────────── Formulario: surtido, traslado, entrada o merma ───────────── */
function FormularioSurtido({ tipo: tipoInicial, tanque, tanques, catalogos, fichas, movimientosTanque, isAdmin: _isAdmin, actor, actorName, onCancel, onSaved }: {
  tipo: TipoSurtidor; tanque: TanqueCombustible; tanques: TanqueCombustible[]; catalogos: CatalogoCombustible[];
  fichas: MaquinariaEquipo[]; movimientosTanque: MovimientoTanque[]; isAdmin: boolean;
  actor: string; actorName: string | null; onCancel: () => void; onSaved: (movId?: string) => Promise<void>;
}) {
  const [tipo, setTipo] = useState<TipoSurtidor>(tipoInicial);
  const opts = (t: TipoCatalogoCombustible) => catalogos.filter((c) => c.tipo === t && c.activo);
  const sale = tipo !== 'entrada';
  const [litros, setLitros] = useState('');
  const [costo, setCosto] = useState(tanque.tasa_usd_litro ? String(tanque.tasa_usd_litro) : '');
  const [equipo, setEquipo] = useState('');
  const [autorizado, setAutorizado] = useState('');
  const [destinoId, setDestinoId] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [observacion, setObservacion] = useState('');
  const [varillaCm, setVarillaCm] = useState('');
  const [aplicarAjusteVarilla, setAplicarAjusteVarilla] = useState(false);
  const [litrosAjusteVarilla, setLitrosAjusteVarilla] = useState('');
  const [obsAjusteVarilla, setObsAjusteVarilla] = useState('');
  const [varillaOrigenCm, setVarillaOrigenCm] = useState('');
  const [aplicarAjusteOrigen, setAplicarAjusteOrigen] = useState(false);
  const [litrosAjusteOrigen, setLitrosAjusteOrigen] = useState('');
  const [obsAjusteOrigen, setObsAjusteOrigen] = useState('');
  const [pctMermaInput, setPctMermaInput] = useState<string>(() =>
    String(tanque.merma_implicita_pct ?? DEFAULT_MERMA_IMPLICITA_PCT),
  );
  const pctMermaImplicita = useMemo(() => {
    const limpio = pctMermaInput.trim().replace(',', '.');
    if (limpio === '') return 0;
    const n = Number(limpio);
    return Number.isFinite(n) && n >= 0 ? n : DEFAULT_MERMA_IMPLICITA_PCT;
  }, [pctMermaInput]);
  const [verRespaldoMovs, setVerRespaldoMovs] = useState(false);
  const [fecha, setFecha] = useState(hoyVE());
  const [hora, setHora] = useState(horaVE());
  const [hi, setHi] = useState(''); const [hiAuto, setHiAuto] = useState(false);
  const [hf, setHf] = useState('');
  const [km, setKm] = useState('');
  const [ci, setCi] = useState(''); const [ciAuto, setCiAuto] = useState(false);
  const [cf, setCf] = useState('');
  const [registradoEnCuaderno, setRegistradoEnCuaderno] = useState(false);
  const [cuadernoLitros, setCuadernoLitros] = useState('');
  const [masDatos, setMasDatos] = useState(false);
  const [adjuntos, setAdjuntos] = useState<File[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [etapa, setEtapa] = useState<'movimiento' | 'fotos'>('movimiento');
  // Con mala señal, subir fotos puede tardar: pasados unos segundos se avisa que el
  // movimiento ya está guardado, para que nadie lo vuelva a cargar.
  const [demorado, setDemorado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!guardando) { setDemorado(false); return; }
    const t = setTimeout(() => setDemorado(true), 12_000);
    return () => clearTimeout(t);
  }, [guardando]);

  // Igual que en la PC: el horómetro inicial es del equipo y el contador inicial es del
  // tanque; se traen del último final para que la cadena no se corte.
  useEffect(() => {
    if (!equipo) { setHi(''); setHiAuto(false); return; }
    // Si el equipo nuevo no trae horómetro, no se queda el inicial del equipo anterior.
    ultimoHorometroEquipo(equipo).then((u) => { if (u != null) { setHi(String(u)); setHiAuto(true); } else { setHi(''); setHiAuto(false); } }).catch(() => {});
    ultimoKilometrajeEquipo(equipo).then((u) => { if (u != null) setKm(String(u)); }).catch(() => {});
  }, [equipo]);
  useEffect(() => {
    ultimoContadorTanque(tanque.id).then((u) => { if (u != null) { setCi(String(u)); setCiAuto(true); } else { setCi(''); setCiAuto(false); } }).catch(() => {});
  }, [tanque.id]);



  // Si en Maquinaria o en la PC actualizan el horómetro del equipo mientras el formulario está abierto,
  // recargar el HI y KM vigentes automáticamente.
  useRealtime(['combustible_tanque_movimientos', 'maquinaria_lecturas', 'maquinaria_equipos'], () => {
    if (equipo) {
      ultimoHorometroEquipo(equipo).then((u) => { if (u != null) { setHi(String(u)); setHiAuto(true); } }).catch(() => {});
      ultimoKilometrajeEquipo(equipo).then((u) => { if (u != null) setKm(String(u)); }).catch(() => {});
    }
  });

  const litrosNum = Number(String(litros).replace(',', '.')) || 0;
  const costoNum = Number(String(costo).replace(',', '.')) || 0;
  const litrosContador = ci !== '' && cf !== '' ? Number(cf) - Number(ci) : null;
  // HRS = HF − HI, igual que en la PC: se calcula solo y se muestra al que surte.
  const hrs = horasTrabajadas(hi === '' ? null : Number(hi), hf === '' ? null : Number(hf));
  // El contador al terminar es donde arranca el siguiente surtido: si se deja vacío, se
  // guarda inicial + litros (lo completa el repositorio; aquí solo se muestra).
  const cfPropuesto = pasaPorSurtidor(tipo) ? contadorFinalPropuesto(ci === '' ? null : Number(ci), litrosNum) : null;
  // No se surte más de lo que hay (09/10/2026): se avisa mientras se escribe y no deja guardar.
  const errSaldo = sale ? errorSaldoInsuficiente({ nombre: tanque.nombre, saldo: tanque.saldo_litros, litros: litrosNum }) : null;

  const destinos = tanques.filter((t) => t.id !== tanque.id);
  const destinoSel = destinos.find((t) => t.id === destinoId);
  const esBidonDestino = tipo === 'traslado' && !!destinoSel && esBidon(destinoSel.nombre);

  // Merma de recepción opcional en entradas y traslados (salvo hacia bidones)
  const tanqueRecibe = tipo === 'entrada'
    ? tanque
    : (tipo === 'traslado' && destinoId && !esBidonDestino ? destinoSel : undefined);
  const contrasteVarilla = useMemo(() => {
    if (!tanqueRecibe) return { ok: null, error: null };
    return calcularContrasteVarilla({
      tanque: tanqueRecibe,
      saldoPrevio: Number(tanqueRecibe.saldo_litros) || 0,
      litrosMovimiento: litrosNum,
      varillaCm,
    });
  }, [tanqueRecibe, litrosNum, varillaCm]);

  const tanqueSugeridoTraslado = useMemo(
    () => (tipo === 'uso' ? detectarTanqueMovilPorEquipo(equipo, tanques, tanque.id) : null),
    [tipo, equipo, tanques, tanque.id],
  );
  const esTrasladoEntreTanques = tipo === 'traslado' && !!tanqueRecibe && tanqueRecibe.id !== tanque.id;
  const contrasteOrigen = useMemo(() => {
    if (!esTrasladoEntreTanques) return { ok: null, error: null };
    return calcularContrasteVarilla({
      tanque,
      saldoPrevio: Number(tanque.saldo_litros) || 0,
      litrosMovimiento: litrosNum,
      varillaCm: varillaOrigenCm,
      operacion: 'resta',
    });
  }, [esTrasladoEntreTanques, tanque, litrosNum, varillaOrigenCm]);
  const estadoOrigen = contrasteOrigen.ok?.estado ?? null;
  useEffect(() => {
    if (!estadoOrigen || estadoOrigen === 'exacto') {
      setAplicarAjusteOrigen(false);
      setLitrosAjusteOrigen('');
      setObsAjusteOrigen('');
    }
  }, [estadoOrigen]);

  // Reinicia el ajuste opcional si el contraste cambia de estado o se limpia la varilla.
  const estadoVarilla = contrasteVarilla.ok?.estado ?? null;
  useEffect(() => {
    if (!estadoVarilla || estadoVarilla === 'exacto') {
      setAplicarAjusteVarilla(false);
      setLitrosAjusteVarilla('');
      setObsAjusteVarilla('');
    }
  }, [estadoVarilla]);

  // Merma implícita sugerida al registrar una merma directa en el tanque
  const resumenMerma = useMemo(() => {
    if (tipo !== 'merma') return null;
    return calcularMermaImplicitaTanque({
      movimientos: movimientosTanque,
      porcentaje: pctMermaImplicita,
    });
  }, [tipo, movimientosTanque, pctMermaImplicita]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!(litrosNum > 0)) {
      setError(tipo === 'entrada' ? 'Indica los litros que entraron.' : tipo === 'merma' ? 'Indica los litros de merma.' : 'Indica los litros surtidos.');
      return;
    }
    if (tipo === 'uso' && !equipo) { setError('Indica a qué equipo o camión va el combustible.'); return; }
    if (tipo === 'traslado' && !destinoId) { setError('Indica a qué tanque pasa el combustible.'); return; }
    if (tipo === 'entrada' && (!Number.isFinite(costoNum) || costoNum < 0 || costoNum > 100)) {
      setError('Indica un costo por litro válido en USD (entre 0 y 100).');
      return;
    }
    const capOrigen = Number(tanque.capacidad_litros) || 0;
    if (tipo === 'entrada' && capOrigen > 0 && litrosNum > capOrigen * 2) {
      setError(`La entrada (${num(litrosNum)} L) supera el doble de la capacidad de ${tanque.nombre} (${num(capOrigen)} L). Revisa el número.`);
      return;
    }
    if (errSaldo) { setError(errSaldo); return; }
    if (contrasteVarilla.error) { setError(contrasteVarilla.error); return; }
    if (contrasteOrigen.error) { setError(contrasteOrigen.error); return; }
    const cv = contrasteVarilla.ok;
    const cvOrig = contrasteOrigen.ok;
    const litrosExtraNum = aplicarAjusteVarilla && cv && cv.estado !== 'exacto'
      ? Number(String(litrosAjusteVarilla).trim().replace(',', '.')) || 0
      : 0;
    const litrosOrigExtraNum = aplicarAjusteOrigen && cvOrig && cvOrig.estado !== 'exacto'
      ? Number(String(litrosAjusteOrigen).trim().replace(',', '.')) || 0
      : 0;
    if (aplicarAjusteVarilla && cv && cv.estado !== 'exacto' && !(litrosExtraNum > 0)) {
      setError(cv.estado === 'contra'
        ? 'Indica los litros de merma o desmarca la opción.'
        : 'Indica los litros de ajuste por saldo a favor o desmarca la opción.');
      return;
    }
    if (aplicarAjusteOrigen && cvOrig && cvOrig.estado !== 'exacto' && !(litrosOrigExtraNum > 0)) {
      setError(cvOrig.estado === 'contra'
        ? 'Indica los litros de merma en origen o desmarca la opción.'
        : 'Indica los litros de ajuste en origen o desmarca la opción.');
      return;
    }
    // HF < HI dejaría horas negativas y el próximo surtido del equipo arrancaría mal.
    let hiNum = hi === '' ? null : Number(hi); const hfNum = hf === '' ? null : Number(hf);
    // Con mala señal el inicial puede no haber llegado todavía: se pide ahora, antes de guardar,
    // para que el surtido no quede sin HI ni horas trabajadas.
    if (tipo === 'uso' && equipo && hiNum == null) {
      const u = await ultimoHorometroEquipo(equipo).catch(() => null);
      if (u != null) { hiNum = u; setHi(String(u)); setHiAuto(true); }
    }
    // El final que retrocede sí se frena; que FALTE no (03/10/2026, decisión del dueño):
    // hay vehículos que llevan kilometraje y no horómetro, y exigir el final los trababa.
    // El recordatorio de cargarlo se muestra en el campo, sin bloquear el guardado.
    const errHor = errorHorometro(hiNum, hfNum);
    if (errHor) { setError(errHor); return; }
    setGuardando(true); setEtapa('movimiento');
    try {
      const cLitrosNum = registradoEnCuaderno
        ? (cuadernoLitros.trim() !== '' ? Number(cuadernoLitros.replace(',', '.')) : litrosNum)
        : null;
      // Si se contrasta por varilla, se anota en la observación para trazabilidad; no se envía `recepcion`
      // para no disparar el trigger SQL de merma automática (la merma/ajuste solo ocurre si el usuario la marca).
      const notaVarilla = [
        cv ? `Varilla destino: ${num(cv.cm)} cm (${num(cv.litrosReales)} L) vs esperado ${num(cv.saldoEsperado)} L (${cv.estado === 'favor' ? `+${num(cv.sobrante)}` : cv.estado === 'contra' ? `-${num(cv.faltante)}` : '0'} L)` : '',
        cvOrig ? `Varilla origen: ${num(cvOrig.cm)} cm (${num(cvOrig.litrosReales)} L) vs esperado ${num(cvOrig.saldoEsperado)} L (${cvOrig.estado === 'favor' ? `+${num(cvOrig.sobrante)}` : cvOrig.estado === 'contra' ? `-${num(cvOrig.faltante)}` : '0'} L)` : '',
      ].filter(Boolean).join(' · ');
      const obsFinal = [observacion.trim(), notaVarilla].filter(Boolean).join(' · ');
      // El registro en Drive se marca solo desde la PC (31/10/2026): el teléfono no lo manda.
      const campos = {
        fecha, hora, equipo, autorizado_por: autorizado, ubicacion, observacion: obsFinal,
        horometroIni: hiNum, horometroFin: hfNum,
        kilometraje: km === '' ? null : Number(km),
        contadorGlobalIni: ci === '' ? null : Number(ci), contadorGlobalFin: cf === '' ? null : Number(cf),
        registrado_en_cuaderno: registradoEnCuaderno,
        cuaderno_litros: cLitrosNum,
      };
      let movId: string;
      if (tipo === 'uso') movId = (await registrarUso({ tanqueId: tanque.id, litros: litrosNum, campos, actor, actorName })).id;
      else if (tipo === 'traslado') movId = (await registrarTraslado({ tanqueId: tanque.id, litros: litrosNum, tanqueDestinoId: destinoId, campos, actor, actorName, recepcion: null })).id;
      else if (tipo === 'merma') movId = (await registrarMerma({ tanqueId: tanque.id, litros: litrosNum, campos, actor, actorName })).id;
      else movId = (await registrarEntrada({ tanqueId: tanque.id, litros: litrosNum, costoLitro: costoNum, campos, actor, actorName, recepcion: null })).id;

      // Movimiento secundario intencional (merma o ajuste por saldo a favor), solo si el usuario lo marcó.
      if (aplicarAjusteOrigen && cvOrig && cvOrig.estado !== 'exacto' && litrosOrigExtraNum > 0) {
        const obsSecOrig = obsAjusteOrigen.trim() || (cvOrig.estado === 'contra'
          ? `Merma en origen por varilla (${num(cvOrig.cm)} cm = ${num(cvOrig.litrosReales)} L vs esperado ${num(cvOrig.saldoEsperado)} L)`
          : `Ajuste saldo a favor en origen por varilla (${num(cvOrig.cm)} cm = ${num(cvOrig.litrosReales)} L vs esperado ${num(cvOrig.saldoEsperado)} L)`);
        const camposSecOrig = {
          fecha, hora, equipo: '', autorizado_por: autorizado, ubicacion, observacion: obsSecOrig,
          horometroIni: null, horometroFin: null, kilometraje: null, contadorGlobalIni: null, contadorGlobalFin: null,
        };
        if (cvOrig.estado === 'contra') {
          await registrarMerma({ tanqueId: tanque.id, litros: litrosOrigExtraNum, campos: camposSecOrig, actor, actorName });
        } else {
          await registrarEntrada({ tanqueId: tanque.id, litros: litrosOrigExtraNum, costoLitro: Number(tanque.tasa_usd_litro) || 0, campos: camposSecOrig, actor, actorName, recepcion: null });
        }
      }
      if (aplicarAjusteVarilla && cv && cv.estado !== 'exacto' && litrosExtraNum > 0 && tanqueRecibe) {
        const obsSec = obsAjusteVarilla.trim() || (cv.estado === 'contra'
          ? `Merma detectada por varilla (${num(cv.cm)} cm = ${num(cv.litrosReales)} L vs esperado ${num(cv.saldoEsperado)} L)`
          : `Ajuste por saldo a favor según varilla (${num(cv.cm)} cm = ${num(cv.litrosReales)} L vs esperado ${num(cv.saldoEsperado)} L)`);
        const camposSec = {
          fecha, hora, equipo: '', autorizado_por: autorizado, ubicacion, observacion: obsSec,
          horometroIni: null, horometroFin: null, kilometraje: null, contadorGlobalIni: null, contadorGlobalFin: null,
        };
        if (cv.estado === 'contra') {
          await registrarMerma({ tanqueId: tanqueRecibe.id, litros: litrosExtraNum, campos: camposSec, actor, actorName });
        } else {
          const costoAjuste = tipo === 'entrada' && costoNum > 0 ? costoNum : Number(tanqueRecibe.tasa_usd_litro) || 0;
          await registrarEntrada({ tanqueId: tanqueRecibe.id, litros: litrosExtraNum, costoLitro: costoAjuste, campos: camposSec, actor, actorName, recepcion: null });
        }
      }
      // Las fotos se suben recién ahora: la carpeta lleva el id del movimiento.
      if (adjuntos.length) {
        setEtapa('fotos');
        const r = await adjuntosCombustible.subir(MODULO_ADJUNTO_TANQUE, movId, adjuntos, actor);
        for (const f of r.fallos) toast(`Movimiento guardado, pero una foto no se pudo subir: ${f}`, 'error');
      }
      toast(esBidonDestino ? 'Salida directa a bidón: registrada' : `${TITULO[tipo]}: registrado`, 'success');
      await onSaved(movId);
    } catch (err) { setError(mensajeError(err, 'No se pudo registrar.')); }
    finally { setGuardando(false); }
  }

  // Lista agrupada por apartado (🚜 Maquinaria / 🚚 Vehículos / 🏍️ Motos / 🚤 Lanchas…) y con el
  // nombre corto que usa el operador (alias de la ficha, o modelo / placa). Se guarda el
  // nombre del catálogo (`value`), igual que siempre.
  const equiposOpts = useMemo(() => opcionesEquipos({
    catalogo: catalogos.filter((c) => c.tipo === 'equipo'),
    fichas,
    bidones: esBidon(tanque.nombre) ? tanques.filter((t) => esBidon(t.nombre)).map((t) => t.nombre) : [],
    modo: 'telefono',
    tanqueActual: tanque,
    incluirValor: equipo,
  }), [catalogos, tanques, fichas, tanque, equipo]);


  return (
    <form className="surt-form card" onSubmit={guardar}>
      <div className="surt-form-titulo">
        <span className="icono" aria-hidden>{ICONO[tipo]}</span>
        <div>
          <strong>{TITULO[tipo]}</strong>
          <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '3px' }}>
            <span style={{
              background: 'rgba(255, 138, 0, 0.15)',
              color: '#FF8A00',
              padding: '1px 8px',
              borderRadius: '6px',
              fontSize: '.76rem',
              fontWeight: 700,
              border: '1px solid rgba(255, 138, 0, 0.3)',
            }}>
              ⛽ {tanque.nombre}
            </span>
            <span style={{ color: '#94a3b8', fontSize: '.8rem' }}>
              {tipo === 'entrada' ? `hoy ${num(tanque.saldo_litros)} L` : `${num(tanque.saldo_litros)} L disponibles`}
            </span>
          </div>
        </div>
      </div>

      {error && <div className="aviso danger"><span className="aviso-icono">⛔</span><div>{error}</div></div>}

      {/* Merma implícita sugerida cuando el operador registra una merma */}
      {tipo === 'merma' && resumenMerma && (
        <div style={{
          background: 'linear-gradient(145deg, #182230 0%, #0f172a 100%)',
          border: '1.5px solid rgba(255, 138, 0, 0.45)',
          borderRadius: '12px',
          padding: '.85rem .9rem',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '.5rem' }}>
            <div>
              <div style={{ fontSize: '.74rem', textTransform: 'uppercase', fontWeight: 700, color: '#FF8A00', letterSpacing: '0.04em' }}>
                💡 Merma Implícita Sugerida
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '.45rem', flexWrap: 'wrap', marginTop: '2px' }}>
                <span className="mono" style={{ fontSize: '1.45rem', fontWeight: 800, color: '#ffedd5' }}>
                  {num(resumenMerma.totalSugerido)} L
                </span>
                <span style={{ fontSize: '.78rem', color: '#94a3b8' }}>
                  sobre {num(resumenMerma.totalLitrosBase)} L ({resumenMerma.cantidadMovimientos} mov.)
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '.3rem', background: '#0b1120', padding: '.25rem .5rem', borderRadius: '8px', border: '1px solid #334155' }}>
              <span style={{ fontSize: '.74rem', color: '#94a3b8' }}>Margen:</span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                max="100"
                value={pctMermaInput}
                onChange={(e) => setPctMermaInput(e.target.value)}
                onBlur={() => {
                  if (pctMermaInput.trim() === '') {
                    setPctMermaInput(String(tanque.merma_implicita_pct ?? DEFAULT_MERMA_IMPLICITA_PCT));
                  }
                }}
                style={{ width: '52px', background: 'transparent', border: 'none', color: '#FF8A00', fontWeight: 700, fontSize: '.88rem', textAlign: 'right', outline: 'none' }}
              />
              <span style={{ fontSize: '.78rem', color: '#FF8A00', fontWeight: 700 }}>%</span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-warning"
            onClick={() => {
              setLitros(String(resumenMerma.totalSugerido));
              setObservacion(generarObservacionMermaImplicita(resumenMerma));
            }}
            style={{ width: '100%', marginTop: '.65rem', minHeight: '44px', background: '#FF8A00', color: '#182230', fontWeight: 800, border: 'none', justifyContent: 'center' }}
          >
            ⚡ Usar sugerida ({num(resumenMerma.totalSugerido)} L)
          </button>

          <div style={{ marginTop: '.65rem', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '.5rem' }}>
            <button
              type="button"
              onClick={() => setVerRespaldoMovs((v) => !v)}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#38bdf8',
                cursor: 'pointer',
                fontSize: '.8rem',
                fontWeight: 600,
                padding: 0,
                textAlign: 'left',
              }}
            >
              {verRespaldoMovs ? '▾ Ocultar respaldo de movimientos' : `▸ Ver respaldo (${resumenMerma.cantidadMovimientos} movimientos)`}
              {resumenMerma.fechaUltimaMermaPrevia ? ` · desde ${resumenMerma.fechaUltimaMermaPrevia}` : ''}
            </button>

            {verRespaldoMovs && (
              <div style={{ marginTop: '.5rem', maxHeight: 200, overflowY: 'auto', display: 'grid', gap: '.35rem' }}>
                {!resumenMerma.items.length ? (
                  <div className="muted" style={{ fontSize: '.78rem', padding: '.4rem 0' }}>
                    No hay movimientos registrados desde la última merma.
                  </div>
                ) : (
                  resumenMerma.items.map((it) => (
                    <div key={it.id} style={{ padding: '.4rem .55rem', borderRadius: '8px', background: '#0b1120', border: '1px solid #1e293b', fontSize: '.76rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700 }}>
                          {it.tipo === 'traslado' ? '🔁 Traslado' : '⛽ Surtido'}{it.equipo ? ` · ${it.equipo}` : ''}
                        </div>
                        <div className="muted">{it.fecha}{it.hora ? ` · ${it.hora}` : ''} · Base {num(it.litros)} L ({it.pctAplicado}%)</div>
                      </div>
                      <div className="mono" style={{ fontWeight: 800, color: '#FF8A00', whiteSpace: 'nowrap' }}>
                        +{num(it.mermaLitros)} L
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="surt-campo">
        <label htmlFor="surt-litros">
          <span>{tipo === 'merma' ? '🔻 Litros de merma / faltante' : `⛽ Litros ${tipo === 'entrada' ? 'que entraron' : 'a despachar'}`}</span>
        </label>
        <div style={{ position: 'relative' }}>
          <input id="surt-litros" className="input surt-input surt-litros" type="number" inputMode="decimal" step="any" min={0}
            value={litros} onChange={(e) => setLitros(e.target.value)} placeholder="0" autoFocus={tipo !== 'merma'} required />
          <span style={{
            position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)',
            fontWeight: 800, color: 'var(--primary-2, #ffa733)', fontSize: '1.15rem',
            userSelect: 'none', pointerEvents: 'none', opacity: 0.85,
          }}>
            Ltrs
          </span>
        </div>
        {errSaldo && <small style={{ color: 'var(--danger)', fontWeight: 700 }}>{errSaldo}</small>}
      </div>

      {tipo === 'entrada' && (
        <div className="surt-campo">
          <label htmlFor="surt-costo">Costo por litro (USD)</label>
          <input id="surt-costo" className="input surt-input" type="number" inputMode="decimal" step="any" min={0}
            value={costo} onChange={(e) => setCosto(e.target.value)} placeholder="0,00" />
          <small className="muted">Recalcula la tasa promedio del tanque. Viene precargado con la tasa de hoy.</small>
        </div>
      )}

      {tipo === 'traslado' && (
        <div className="surt-campo">
          <label htmlFor="surt-destino">¿A qué tanque pasa?</label>
          <div className="surt-buscable">
            <SearchSelect id="surt-destino" value={destinoId} onChange={setDestinoId} placeholder="🔍 Busca el tanque…"
              options={destinos.map((t) => ({ value: t.id, label: etiquetaTanqueDestino(t) }))} />
          </div>
          {esBidonDestino && (
            <small style={{ color: 'var(--primary)', fontWeight: 600, display: 'block', marginTop: '.35rem' }}>
              🪣 Al pasar a <strong>{destinoSel?.nombre}</strong> se registra como <strong>salida directa</strong> (el combustible se retira para consumo en campo y no queda con saldo en el bidón).
            </small>
          )}
        </div>
      )}

      {tanqueRecibe && (() => {
        const cv = contrasteVarilla.ok;
        const maxCmRec = obtenerAlturaMaxCmTanque(tanqueRecibe);
        const borde = contrasteVarilla.error ? 'var(--danger)' : cv?.superaTolerancia ? 'var(--warning)' : cv?.estado === 'favor' ? 'var(--info)' : cv?.estado === 'exacto' ? 'var(--success)' : '#334155';
        return (
          <div className="surt-campo" style={{ padding: '.75rem .85rem', borderRadius: '10px', background: 'rgba(15, 23, 42, 0.7)', border: `1px solid ${borde}` }}>
            <label htmlFor="surt-varilla-cm">
              <span>
                📏 {tipo === 'entrada' ? 'Altura en varilla tras cargar (CM)' : 'Altura en varilla tras recibir (CM)'} · opcional
              </span>
            </label>
            <input
              id="surt-varilla-cm"
              className="input surt-input mono comb-no-spin"
              type="number"
              inputMode="decimal"
              min={0}
              max={maxCmRec}
              step="any"
              aria-invalid={!!contrasteVarilla.error}
              value={varillaCm}
              onChange={(e) => setVarillaCm(e.target.value)}
              placeholder={`Máx. ${maxCmRec} cm (vacío = sin contraste)`}
            />
            {contrasteVarilla.error && <small style={{ color: 'var(--danger)', fontWeight: 700 }}>{contrasteVarilla.error}</small>}
            {!cv && !contrasteVarilla.error && (
              <small className="muted">
                Opcional. Contrasta los cm leídos en varilla con el saldo esperado ({num(Number(tanqueRecibe.saldo_litros) || 0)} L actuales + {num(litrosNum)} L). Vacío = entrada normal sin contraste.
              </small>
            )}
            {cv && (
              <div style={{ display: 'grid', gap: '.45rem', marginTop: '.45rem', fontSize: '.82rem' }}>
                <div className="muted">
                  Varilla <strong style={{ color: 'var(--text)' }}>{num(cv.cm)} cm = {num(cv.litrosReales)} L</strong>
                  {' · '}Esperado: <strong style={{ color: 'var(--text)' }}>{num(cv.saldoEsperado)} L</strong>
                  {' '}({num(cv.residuoPrevio)} + {num(cv.litrosMovimiento)})
                </div>
                {cv.estado === 'exacto' && (
                  <small style={{ color: 'var(--success)', fontWeight: 700 }}>
                    ✓ Coincide exacto con el saldo esperado.
                  </small>
                )}
                {cv.estado === 'favor' && (
                  <small style={{ color: 'var(--info)', fontWeight: 700 }}>
                    ➕ Saldo a favor: +{num(cv.sobrante)} L por encima de lo esperado. Puede guardar normalmente o registrar el ajuste abajo.
                  </small>
                )}
                {cv.estado === 'contra' && (
                  <small style={{ color: cv.superaTolerancia ? 'var(--warning)' : 'var(--text)', fontWeight: 700 }}>
                    {cv.superaTolerancia ? '⚠ Supera tolerancia: ' : '🔻 Saldo en contra: '}
                    faltante de {num(cv.faltante)} L
                    {cv.toleranciaCm != null && cv.toleranciaLitros != null && (
                      cv.esResiduoFondo
                        ? <> · residuo ({num(cv.residuoPrevio)} L) + faltante = {num(cv.acumulado)} L (tolerancia {num(cv.toleranciaCm)} cm = {num(cv.toleranciaLitros)} L)</>
                        : <> · tolerancia {num(cv.toleranciaCm)} cm = {num(cv.toleranciaLitros)} L</>
                    )}
                    . Puede continuar sin impedimento o registrar la merma abajo.
                  </small>
                )}
                {cv.estado !== 'exacto' && (
                  <div style={{ marginTop: '.2rem', paddingTop: '.45rem', borderTop: '1px solid rgba(255,255,255,.08)', display: 'grid', gap: '.45rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer', margin: 0, fontWeight: 700 }}>
                      <input
                        type="checkbox"
                        checked={aplicarAjusteVarilla}
                        style={{ width: 18, height: 18 }}
                        onChange={(e) => {
                          const on = e.target.checked;
                          setAplicarAjusteVarilla(on);
                          if (on) {
                            const sug = cv.estado === 'contra' ? cv.faltante : cv.sobrante;
                            setLitrosAjusteVarilla(String(sug));
                            setObsAjusteVarilla(
                              cv.estado === 'contra'
                                ? `Merma por contraste de varilla (${num(cv.cm)} cm = ${num(cv.litrosReales)} L vs esperado ${num(cv.saldoEsperado)} L)`
                                : `Ajuste saldo a favor por varilla (${num(cv.cm)} cm = ${num(cv.litrosReales)} L vs esperado ${num(cv.saldoEsperado)} L)`,
                            );
                          }
                        }}
                      />
                      <span>
                        {cv.estado === 'contra'
                          ? `Registrar también merma (salida) por ${num(cv.faltante)} L`
                          : `Registrar también ajuste por saldo a favor (+${num(cv.sobrante)} L)`}
                      </span>
                    </label>
                    {aplicarAjusteVarilla && (
                      <div style={{ display: 'grid', gap: '.4rem' }}>
                        <input
                          className="input surt-input mono"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          value={litrosAjusteVarilla}
                          onChange={(e) => setLitrosAjusteVarilla(e.target.value)}
                          placeholder="Litros del movimiento adicional…"
                        />
                        <input
                          className="input surt-input"
                          type="text"
                          value={obsAjusteVarilla}
                          onChange={(e) => setObsAjusteVarilla(e.target.value)}
                          placeholder="Observación del movimiento adicional…"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {esTrasladoEntreTanques && (() => {
        const cv = contrasteOrigen.ok;
        const maxCmOrig = obtenerAlturaMaxCmTanque(tanque);
        const borde = contrasteOrigen.error ? 'var(--danger)' : cv?.superaTolerancia ? 'var(--warning)' : cv?.estado === 'favor' ? 'var(--info)' : cv?.estado === 'exacto' ? 'var(--success)' : '#334155';
        return (
          <div className="surt-campo" style={{ padding: '.75rem .85rem', borderRadius: '10px', background: 'rgba(15, 23, 42, 0.7)', border: `1px solid ${borde}` }}>
            <label htmlFor="surt-varilla-origen-cm">
              <span>📏 Varilla origen ({tanque.nombre}) tras salir (CM) · opcional</span>
            </label>
            <input
              id="surt-varilla-origen-cm"
              className="input surt-input mono comb-no-spin"
              type="number"
              inputMode="decimal"
              min={0}
              max={maxCmOrig}
              step="any"
              aria-invalid={!!contrasteOrigen.error}
              value={varillaOrigenCm}
              onChange={(e) => setVarillaOrigenCm(e.target.value)}
              placeholder={`Máx. ${maxCmOrig} cm (vacío = sin contraste)`}
            />
            {contrasteOrigen.error && <small style={{ color: 'var(--danger)', fontWeight: 700 }}>{contrasteOrigen.error}</small>}
            {!cv && !contrasteOrigen.error && (
              <small className="muted">
                Opcional. Contrasta contra {num(Math.max(0, (Number(tanque.saldo_litros) || 0) - litrosNum))} L esperados en {tanque.nombre} ({num(Number(tanque.saldo_litros) || 0)} − {num(litrosNum)} L).
              </small>
            )}
            {cv && (
              <div style={{ display: 'grid', gap: '.45rem', marginTop: '.45rem', fontSize: '.82rem' }}>
                <div className="muted">
                  Varilla <strong style={{ color: 'var(--text)' }}>{num(cv.cm)} cm = {num(cv.litrosReales)} L</strong>
                  {' · '}Esperado en origen: <strong style={{ color: 'var(--text)' }}>{num(cv.saldoEsperado)} L</strong>
                </div>
                {cv.estado === 'exacto' && (
                  <small style={{ color: 'var(--success)', fontWeight: 700 }}>✓ Coincide exacto en {tanque.nombre}.</small>
                )}
                {cv.estado === 'favor' && (
                  <small style={{ color: 'var(--info)', fontWeight: 700 }}>
                    ➕ Saldo a favor en {tanque.nombre}: +{num(cv.sobrante)} L. Puede continuar normalmente o ajustar abajo.
                  </small>
                )}
                {cv.estado === 'contra' && (
                  <small style={{ color: cv.superaTolerancia ? 'var(--warning)' : 'var(--text)', fontWeight: 700 }}>
                    {cv.superaTolerancia ? '⚠ Supera tolerancia: ' : '🔻 Saldo en contra: '}
                    faltante de {num(cv.faltante)} L en {tanque.nombre}. Puede continuar o registrar la merma abajo.
                  </small>
                )}
                {cv.estado !== 'exacto' && (
                  <div style={{ marginTop: '.2rem', paddingTop: '.45rem', borderTop: '1px solid rgba(255,255,255,.08)', display: 'grid', gap: '.45rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer', margin: 0, fontWeight: 700 }}>
                      <input
                        type="checkbox"
                        checked={aplicarAjusteOrigen}
                        style={{ width: 18, height: 18 }}
                        onChange={(e) => {
                          const on = e.target.checked;
                          setAplicarAjusteOrigen(on);
                          if (on) {
                            const sug = cv.estado === 'contra' ? cv.faltante : cv.sobrante;
                            setLitrosAjusteOrigen(String(sug));
                            setObsAjusteOrigen(
                              cv.estado === 'contra'
                                ? `Merma en origen por varilla (${num(cv.cm)} cm = ${num(cv.litrosReales)} L vs esperado ${num(cv.saldoEsperado)} L)`
                                : `Ajuste saldo a favor en origen por varilla (${num(cv.cm)} cm = ${num(cv.litrosReales)} L vs esperado ${num(cv.saldoEsperado)} L)`,
                            );
                          }
                        }}
                      />
                      <span>
                        {cv.estado === 'contra'
                          ? `Registrar también merma en ${tanque.nombre} por ${num(cv.faltante)} L`
                          : `Registrar también ajuste en ${tanque.nombre} (+${num(cv.sobrante)} L)`}
                      </span>
                    </label>
                    {aplicarAjusteOrigen && (
                      <div style={{ display: 'grid', gap: '.4rem' }}>
                        <input
                          className="input surt-input mono"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          value={litrosAjusteOrigen}
                          onChange={(e) => setLitrosAjusteOrigen(e.target.value)}
                          placeholder="Litros del ajuste en origen…"
                        />
                        <input
                          className="input surt-input"
                          type="text"
                          value={obsAjusteOrigen}
                          onChange={(e) => setObsAjusteOrigen(e.target.value)}
                          placeholder="Observación del ajuste en origen…"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {tipo === 'merma' ? (
        <div className="surt-campo">
          <label htmlFor="surt-obs-merma"><span>📝 Motivo / Observación de la merma</span></label>
          <input
            id="surt-obs-merma"
            className="input surt-input"
            value={observacion}
            onChange={(e) => setObservacion(e.target.value)}
            placeholder="Ej. Evaporación, ajuste por varilla, merma implícita…"
          />
        </div>
      ) : (
        <div className="surt-campo">
          <label htmlFor="surt-equipo">
            <span>🚜 {tipo === 'uso' ? '¿A qué equipo o camión va?' : tipo === 'entrada' ? 'Camión o cisterna que lo trajo (opcional)' : 'Equipo / camión que lo lleva (opcional)'}</span>
          </label>
          <div className="surt-buscable">
            <SearchSelect id="surt-equipo" value={equipo} onChange={setEquipo} placeholder="🔍 Escribe el alias (L220G), la placa o parte del nombre…"
              options={equiposOpts} />
          </div>
          {tanqueSugeridoTraslado && (
            <div style={{ marginTop: '.45rem', padding: '.65rem .78rem', borderRadius: 10, border: '1px solid color-mix(in srgb, var(--info) 45%, var(--border))', background: 'color-mix(in srgb, var(--info) 10%, rgba(15,23,42,.75))', display: 'grid', gap: '.45rem' }}>
              <small style={{ color: 'var(--text)', lineHeight: 1.4 }}>
                Si le estás cargando combustible al tanque de <strong>{tanqueSugeridoTraslado.nombre}</strong> (para luego distribuirlo), usa <strong>Traslado</strong> para sumar su saldo. Si es para el motor del camión, continúa aquí.
              </small>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                style={{ justifySelf: 'start' }}
                onClick={() => {
                  setTipo('traslado');
                  setDestinoId(tanqueSugeridoTraslado.id);
                  setEquipo('');
                }}
              >
                ⇄ Cambiar a Traslado hacia {tanqueSugeridoTraslado.nombre}
              </button>
            </div>
          )}
        </div>
      )}

      {tipo === 'uso' && equipo && (
        <>
          {/* HF − HI = horas trabajadas para el mantenimiento, y el HF es el HI del próximo
              surtido del equipo. Antes estaba escondido en «Más datos» y casi nunca se cargaba. */}
          <div className="surt-grid2">
            <div className="surt-campo">
              <label htmlFor="surt-hi">Horómetro inicial</label>
              <input id="surt-hi" className="input surt-input" type="number" inputMode="decimal" step="any" value={hi} readOnly={hiAuto}
                onChange={(e) => setHi(e.target.value)} placeholder="primera lectura" title={hiAuto ? 'Es el último horómetro final de este equipo: no se cambia aquí' : undefined} />
              {hiAuto && <small className="muted">🔒 Último final del equipo</small>}
            </div>
            <div className="surt-campo">
              <label htmlFor="surt-hf">Horómetro final</label>
              <input id="surt-hf" className="input surt-input" type="number" inputMode="decimal" step="any" value={hf} onChange={(e) => setHf(e.target.value)}
                placeholder="lo que marca hoy" />
              {/* Recordatorio, no bloqueo: un camión lleva kilometraje y puede no tener final de horómetro. */}
              {tipo === 'uso' && faltaHorometroFinal(hi === '' ? null : Number(hi), hf === '' ? null : Number(hf)) && (
                <small className="muted">⏱ Si este equipo lleva horómetro, carga el final: de ahí salen las horas del mantenimiento. Si es un vehículo, con el kilometraje basta.</small>
              )}
            </div>
          </div>
          <div className="surt-campo">
            <label htmlFor="surt-hrs">Horas trabajadas (HF − HI)</label>
            <input id="surt-hrs" className="input surt-input" value={hrs == null ? '' : num(hrs)} readOnly placeholder="se calcula sola"
              style={{ background: 'color-mix(in srgb, var(--warning) 12%, var(--bg-1))', borderColor: 'var(--warning)', fontWeight: 700 }} />
            <small className="muted">
              {hiAuto ? 'El inicial es el último final de este equipo. ' : 'Este equipo no tiene horómetro cargado: si lo tiene, escribe las dos lecturas. '}
              En vehículos va el kilometraje del tablero. Las horas van al mantenimiento y el final es donde arranca el próximo surtido.
            </small>
          </div>
        </>
      )}

      <div className="surt-campo">
        <label htmlFor="surt-autorizado"><span>👤 Autorizado por</span></label>
        <div className="surt-buscable">
          <SearchSelect id="surt-autorizado" value={autorizado} onChange={setAutorizado} placeholder="🔍 Busca quién autorizó…"
            options={opts('autorizado').map((c) => ({ value: c.valor, label: c.valor }))} />
        </div>
      </div>

      {(tipo === 'uso' || tipo === 'traslado') && (
        <div className="surt-campo">
          <label htmlFor="surt-cf"><span>🔢 Contador del surtidor al terminar</span></label>
          <input id="surt-cf" className="input surt-input" type="number" inputMode="decimal" step="any" value={cf} onChange={(e) => setCf(e.target.value)}
            placeholder={cfPropuesto != null ? `${cfPropuesto} (se pone solo)` : ciAuto ? `arrancó en ${ci}` : 'lectura final del contador'} />
          {cf === '' && ci !== '' && (
            <small className="muted">
              Arrancó en {num(Number(ci))}.{' '}
              {cfPropuesto != null
                ? <>Si lo dejas vacío se guarda <strong>{num(cfPropuesto)}</strong> (el arranque más los {num(litrosNum)} L). Si el contador marca otra cosa, escríbelo.</>
                : 'Lo que marque al terminar es donde arranca el próximo surtido.'}
            </small>
          )}
          {litrosContador != null && (
            <small className={Math.abs(litrosContador - litrosNum) > 1 ? 'surt-alerta' : 'muted'}>
              Según el contador salieron {num(litrosContador)} L{Math.abs(litrosContador - litrosNum) > 1 && litrosNum > 0 ? ' · no coincide con los litros' : ''}
            </small>
          )}
        </div>
      )}

      {/* Control de Registro Cuaderno (pedido 30/10/2026) */}
      <div className="surt-campo" style={{ margin: '.6rem 0' }}>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '.75rem',
            background: registradoEnCuaderno ? 'rgba(16, 185, 129, 0.14)' : 'rgba(30, 41, 59, 0.7)',
            border: registradoEnCuaderno ? '1.5px solid rgba(16, 185, 129, 0.5)' : '1px solid #334155',
            borderRadius: registradoEnCuaderno ? '12px 12px 0 0' : '12px',
            padding: '.75rem 1rem',
            cursor: 'pointer',
            userSelect: 'none',
            transition: 'all 0.2s ease',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '.65rem' }}>
            <span style={{ fontSize: '1.35rem' }}>📖</span>
            <div>
              <div style={{ fontWeight: 700, color: registradoEnCuaderno ? '#34d399' : '#f1f5f9', fontSize: '.95rem' }}>
                Registro Cuaderno
              </div>
              <div style={{ fontSize: '.75rem', color: registradoEnCuaderno ? '#6ee7b7' : '#94a3b8' }}>
                {registradoEnCuaderno ? 'Registrado' : 'No registrado'}
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={registradoEnCuaderno}
            onChange={(e) => {
              const v = e.target.checked;
              setRegistradoEnCuaderno(v);
              if (v && (!cuadernoLitros || cuadernoLitros === '')) {
                setCuadernoLitros(litros || '');
              }
            }}
            style={{
              width: '22px',
              height: '22px',
              accentColor: '#10b981',
              cursor: 'pointer',
            }}
          />
        </label>
        {registradoEnCuaderno && (
          <div style={{
            background: 'rgba(15, 23, 42, 0.85)',
            border: '1.5px solid rgba(16, 185, 129, 0.5)',
            borderTop: 'none',
            borderRadius: '0 0 12px 12px',
            padding: '.65rem 1rem',
          }}>
            <label htmlFor="surt-cuaderno-litros" style={{ fontSize: '.78rem', color: '#6ee7b7', fontWeight: 600, display: 'block', marginBottom: '.3rem' }}>
              ¿Cuánto está registrado en cuaderno?
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
              <input
                id="surt-cuaderno-litros"
                className="input surt-input"
                type="number"
                inputMode="decimal"
                step="any"
                value={cuadernoLitros}
                onChange={(e) => setCuadernoLitros(e.target.value)}
                placeholder={litros || '0'}
                style={{ fontWeight: 700, borderColor: 'rgba(16, 185, 129, 0.6)', background: 'rgba(6, 78, 59, 0.2)' }}
              />
              <span className="mono" style={{ color: '#34d399', fontWeight: 700 }}>Ltrs</span>
            </div>
          </div>
        )}
      </div>

      <SelectorAdjuntos archivos={adjuntos} onChange={setAdjuntos}
        titulo={tipo === 'entrada' ? '📷 Fotos (guía, cisterna, medida)' : tipo === 'merma' ? '📷 Fotos (medida de varilla, soporte, acta)' : '📷 Fotos (contador, equipo, vale)'} grande />

      <button type="button" className="surt-mas" onClick={() => setMasDatos((v) => !v)}>
        {masDatos ? '▾ Menos datos' : `▸ Más datos (${tipo === 'uso' ? 'kilometraje, ' : tipo === 'traslado' ? 'horómetro, kilometraje, ' : tipo === 'merma' ? 'equipo, ' : ''}destino, hora${tipo === 'merma' ? '' : ', observación'})`}
      </button>
      {masDatos && (
        <>
          {tipo === 'merma' && (
            <div className="surt-campo">
              <label htmlFor="surt-equipo-merma">Equipo relacionado (opcional)</label>
              <div className="surt-buscable">
                <SearchSelect id="surt-equipo-merma" value={equipo} onChange={setEquipo} placeholder="🔍 Equipo o camión relacionado…"
                  options={equiposOpts} />
              </div>
            </div>
          )}
          {(tipo === 'uso' || tipo === 'traslado') && (
            <>
              {tipo === 'traslado' && <div className="surt-grid2">
                <div className="surt-campo">
                  <label htmlFor="surt-hi">Horómetro inicial</label>
                  <input id="surt-hi" className="input surt-input" type="number" inputMode="decimal" step="any" value={hi} readOnly={hiAuto}
                    onChange={(e) => setHi(e.target.value)} placeholder="último del equipo" />
                </div>
                <div className="surt-campo">
                  <label htmlFor="surt-hf">Horómetro final</label>
                  <input id="surt-hf" className="input surt-input" type="number" inputMode="decimal" step="any" value={hf} onChange={(e) => setHf(e.target.value)} />
                </div>
              </div>}
              <div className="surt-grid2">
                <div className="surt-campo">
                  <label htmlFor="surt-km">Kilometraje</label>
                  <input id="surt-km" className="input surt-input" type="number" inputMode="decimal" step="any" value={km} onChange={(e) => setKm(e.target.value)} placeholder="odómetro" />
                </div>
                <div className="surt-campo">
                  <label htmlFor="surt-ci">Contador inicial</label>
                  <input id="surt-ci" className="input surt-input" type="number" inputMode="decimal" step="any" value={ci} readOnly={ciAuto} onChange={(e) => setCi(e.target.value)} />
                </div>
              </div>
            </>
          )}
          <div className="surt-campo">
            <label htmlFor="surt-ubic">Destino / mina</label>
            <div className="surt-buscable">
              <SearchSelect id="surt-ubic" value={ubicacion} onChange={setUbicacion} placeholder="🔍 Busca el destino…"
                options={[{ value: '', label: '— sin destino —' }, ...opts('ubicacion').map((c) => ({ value: c.valor, label: c.valor }))]} />
            </div>
          </div>
          <div className="surt-grid2">
            <div className="surt-campo">
              <label htmlFor="surt-fecha">Fecha</label>
              <input id="surt-fecha" className="input surt-input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
            <div className="surt-campo">
              <label htmlFor="surt-hora">Hora</label>
              {/* Selector de hora: en el teléfono abre el reloj del sistema. Escrita a
                  mano entraban horas sin la A ni la P del AM/PM, que desordenaban el libro. */}
              <input id="surt-hora" className="input surt-input" type="time" step={1}
                value={horaAInput(hora)} onChange={(e) => setHora(horaDesdeInput(e.target.value))} />
            </div>
          </div>
          {tipo !== 'merma' && (
            <div className="surt-campo">
              <label htmlFor="surt-obs">Observación</label>
              <input id="surt-obs" className="input surt-input" value={observacion} onChange={(e) => setObservacion(e.target.value)}
                placeholder={tipo === 'entrada' ? 'Compra PDVSA, guía N°…' : 'SUMINISTRO COMBUSTIBLE…'} />
            </div>
          )}
        </>
      )}

      {guardando && demorado && (
        <div className="aviso warning">
          <span className="aviso-icono">⏳</span>
          <div>
            {etapa === 'fotos'
              ? <><strong>El movimiento ya quedó guardado</strong>; se están subiendo las fotos con poca señal. No lo vuelvas a cargar. Puedes esperar o volver a la lista: las fotos siguen subiendo solas.</>
              : <>Está tardando más de lo normal por la señal. No lo vuelvas a cargar hasta revisar la lista.</>}
            <div style={{ marginTop: '.5rem' }}>
              <button type="button" className="btn btn-sm btn-ghost" onClick={onCancel}>Ver la lista</button>
            </div>
          </div>
        </div>
      )}
      <button type="submit" className="btn btn-primary surt-guardar" disabled={guardando || !!errSaldo}>
        {guardando
          ? (etapa === 'fotos' ? `Subiendo ${adjuntos.length === 1 ? 'la foto' : `${adjuntos.length} fotos`}…` : 'Guardando…')
          : `✔ Registrar ${tipo === 'uso' ? 'surtido' : tipo === 'traslado' ? 'traslado' : tipo === 'merma' ? 'merma' : 'entrada'}`}
      </button>
      <button type="button" className="btn btn-ghost btn-grande" onClick={onCancel} disabled={guardando}>Cancelar</button>
    </form>
  );
}

/* ───────────── Detalle de un movimiento (ver, editar, fotos y borrado) ───────────── */
function DetalleMovil({
  mov,
  tanque,
  tanques,
  catalogos,
  fichas,
  canWrite,
  esSurtidor: _esSurtidor,
  actor,
  onClose,
  onBorrado,
  onActualizado,
}: {
  mov: MovimientoTanque;
  tanque: TanqueCombustible | null;
  tanques: TanqueCombustible[];
  catalogos: CatalogoCombustible[];
  fichas: MaquinariaEquipo[];
  canWrite: boolean;
  esSurtidor: boolean;
  actor: string;
  onClose: () => void;
  onBorrado: () => Promise<void>;
  onActualizado?: () => Promise<void>;
}) {
  const [modo, setModo] = useState<'ver' | 'editar'>('ver');
  const [confirmando, setConfirmando] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorEdit, setErrorEdit] = useState<string | null>(null);

  // Estados editables inicializados desde el movimiento
  const [fechaEdit, setFechaEdit] = useState(mov.fecha || hoyVE());
  const [horaEdit, setHoraEdit] = useState(mov.hora || '');
  const [litrosEdit, setLitrosEdit] = useState(String(mov.litros ?? ''));
  const [equipoEdit, setEquipoEdit] = useState(mov.equipo || '');
  const [autorizadoEdit, setAutorizadoEdit] = useState(mov.autorizado_por || '');
  const [ubicacionEdit, setUbicacionEdit] = useState(mov.ubicacion || '');
  const [observacionEdit, setObservacionEdit] = useState(mov.observacion || '');
  const [hiEdit, setHiEdit] = useState(mov.horometro_ini != null ? String(mov.horometro_ini) : '');
  const [hfEdit, setHfEdit] = useState(mov.horometro_fin != null ? String(mov.horometro_fin) : '');
  const [ciEdit, setCiEdit] = useState(mov.contador_marcaba_ini != null ? String(mov.contador_marcaba_ini) : '');
  const [cfEdit, setCfEdit] = useState(mov.contador_marcaba_fin != null ? String(mov.contador_marcaba_fin) : '');
  const [kmEdit, setKmEdit] = useState(mov.kilometraje != null ? String(mov.kilometraje) : '');
  const [enCuadernoEdit, setEnCuadernoEdit] = useState(!!mov.registrado_en_cuaderno);
  const [cuadernoLitrosEdit, setCuadernoLitrosEdit] = useState(
    mov.cuaderno_litros != null ? String(mov.cuaderno_litros) : (mov.registrado_en_cuaderno ? String(mov.litros) : '')
  );
  const [tasaEdit, setTasaEdit] = useState(mov.tasa_usd_litro != null ? String(mov.tasa_usd_litro) : '');

  const [enCuaderno, setEnCuaderno] = useState(!!mov.registrado_en_cuaderno);
  const quien = useQuien();
  const destino = mov.tanque_destino_id ? tanques.find((t) => t.id === mov.tanque_destino_id)?.nombre : null;

  const opts = (t: TipoCatalogoCombustible) => catalogos.filter((c) => c.tipo === t && c.activo);

  const equiposOpts = useMemo(() => opcionesEquipos({
    catalogo: catalogos.filter((c) => c.tipo === 'equipo'),
    fichas,
    bidones: tanque && esBidon(tanque.nombre) ? tanques.filter((t) => esBidon(t.nombre)).map((t) => t.nombre) : [],
    modo: 'telefono',
    tanqueActual: tanque ?? undefined,
    incluirValor: equipoEdit,
  }), [catalogos, tanques, fichas, tanque, equipoEdit]);

  const litrosEditNum = Number(String(litrosEdit).replace(',', '.')) || 0;
  const extraSale = litrosExtraQueSalen(
    { tipo: mov.tipo, litros: mov.litros },
    { tipo: mov.tipo, litros: litrosEditNum }
  );
  const errSaldo = tanque && extraSale > 0
    ? errorSaldoInsuficiente({ nombre: tanque.nombre, saldo: tanque.saldo_litros, litros: extraSale, edicion: true })
    : null;

  const hiNum = hiEdit === '' ? null : Number(hiEdit);
  const hfNum = hfEdit === '' ? null : Number(hfEdit);
  const hrsEdit = horasTrabajadas(hiNum, hfNum);
  const ciNum = ciEdit === '' ? null : Number(ciEdit);
  const cfNum = cfEdit === '' ? null : Number(cfEdit);
  const litrosContadorEdit = ciNum != null && cfNum != null ? cfNum - ciNum : null;
  const kmNum = kmEdit === '' ? null : Number(kmEdit);

  function cancelarEdicion() {
    setErrorEdit(null);
    setFechaEdit(mov.fecha || hoyVE());
    setHoraEdit(mov.hora || '');
    setLitrosEdit(String(mov.litros ?? ''));
    setEquipoEdit(mov.equipo || '');
    setAutorizadoEdit(mov.autorizado_por || '');
    setUbicacionEdit(mov.ubicacion || '');
    setObservacionEdit(mov.observacion || '');
    setHiEdit(mov.horometro_ini != null ? String(mov.horometro_ini) : '');
    setHfEdit(mov.horometro_fin != null ? String(mov.horometro_fin) : '');
    setCiEdit(mov.contador_marcaba_ini != null ? String(mov.contador_marcaba_ini) : '');
    setCfEdit(mov.contador_marcaba_fin != null ? String(mov.contador_marcaba_fin) : '');
    setKmEdit(mov.kilometraje != null ? String(mov.kilometraje) : '');
    setEnCuadernoEdit(!!mov.registrado_en_cuaderno);
    setCuadernoLitrosEdit(mov.cuaderno_litros != null ? String(mov.cuaderno_litros) : (mov.registrado_en_cuaderno ? String(mov.litros) : ''));
    setTasaEdit(mov.tasa_usd_litro != null ? String(mov.tasa_usd_litro) : '');
    setModo('ver');
  }

  async function guardarEdicion() {
    setErrorEdit(null);
    if (litrosEdit.trim() === '' || litrosEditNum <= 0) {
      setErrorEdit('Indica los litros (distinto de 0).');
      return;
    }
    if (errSaldo) {
      setErrorEdit(errSaldo);
      return;
    }
    const errHor = errorHorometro(hiNum, hfNum);
    if (errHor) {
      setErrorEdit(errHor);
      return;
    }
    setGuardando(true);
    try {
      const cLitrosNum = enCuadernoEdit
        ? (cuadernoLitrosEdit.trim() !== '' ? Number(cuadernoLitrosEdit.replace(',', '.')) : litrosEditNum)
        : null;

      await actualizarMovimientoTanque(mov.id, {
        fecha: fechaEdit,
        hora: horaEdit || null,
        equipo: equipoEdit || null,
        autorizado_por: autorizadoEdit || null,
        ubicacion: ubicacionEdit || null,
        observacion: observacionEdit || null,
        litros: litrosEditNum,
        tasaUsdLitro: tasaEdit.trim() !== '' ? Number(tasaEdit.replace(',', '.')) : (mov.tasa_usd_litro ?? 0),
        horometroIni: hiNum,
        horometroFin: hfNum,
        kilometraje: kmNum,
        contadorGlobalIni: ciNum,
        contadorGlobalFin: cfNum,
        registrado_en_cuaderno: enCuadernoEdit,
        cuaderno_litros: cLitrosNum,
      });

      mov.fecha = fechaEdit;
      mov.hora = horaEdit || null;
      mov.equipo = equipoEdit || null;
      mov.autorizado_por = autorizadoEdit || null;
      mov.ubicacion = ubicacionEdit || null;
      mov.observacion = observacionEdit || null;
      mov.litros = litrosEditNum;
      mov.horometro_ini = hiNum;
      mov.horometro_fin = hfNum;
      mov.horas_utilizadas = hrsEdit;
      mov.kilometraje = kmNum;
      mov.contador_marcaba_ini = ciNum;
      mov.contador_marcaba_fin = cfNum;
      mov.registrado_en_cuaderno = enCuadernoEdit;
      mov.cuaderno_litros = cLitrosNum;
      if (tasaEdit.trim() !== '') mov.tasa_usd_litro = Number(tasaEdit.replace(',', '.'));
      setEnCuaderno(enCuadernoEdit);

      toast('Movimiento actualizado', 'success');
      if (onActualizado) await onActualizado();
      setModo('ver');
    } catch (e) {
      setErrorEdit(mensajeError(e, 'No se pudo actualizar'));
    } finally {
      setGuardando(false);
    }
  }

  async function borrar() {
    setBorrando(true);
    try {
      await eliminarMovimientoTanque(mov);
      toast('Movimiento borrado', 'success');
      await onBorrado();
    } catch (e) {
      toast(mensajeError(e, 'No se pudo borrar'), 'error');
      setBorrando(false);
    }
  }

  const Fila = ({ k, v }: { k: string; v: string | null | undefined }) => v ? (
    <div className="surt-fila"><span className="muted">{k}</span><span>{v}</span></div>
  ) : null;

  return (
    <Modal
      title={
        modo === 'editar'
          ? `✏️ Editar ${NOMBRE_TIPO[mov.tipo].toLowerCase()} · ${tanque?.nombre ?? 'Tanque'}`
          : `${ICONO[mov.tipo]} ${NOMBRE_TIPO[mov.tipo]} · ${num(mov.litros)} L`
      }
      size="md"
      onClose={() => { if (!borrando && !guardando) onClose(); }}
      footer={<>
        {modo === 'ver' ? (
          <>
            {canWrite && !confirmando && (
              <>
                <button type="button" className="btn btn-primary btn-grande" onClick={() => { setErrorEdit(null); setModo('editar'); }} disabled={borrando}>
                  ✏️ Editar
                </button>
                <button type="button" className="btn btn-danger btn-grande" onClick={() => setConfirmando(true)} disabled={borrando}>
                  🗑 Eliminar
                </button>
              </>
            )}
            <button type="button" className="btn btn-ghost btn-grande" onClick={onClose} disabled={borrando}>
              Cerrar
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-ghost btn-grande" onClick={cancelarEdicion} disabled={guardando}>
              ↩ Cancelar
            </button>
            <button type="button" className="btn btn-primary btn-grande" onClick={guardarEdicion} disabled={guardando || !!errSaldo}>
              {guardando ? 'Guardando…' : '✔ Guardar cambios'}
            </button>
          </>
        )}
      </>}
    >
      {modo === 'ver' ? (
        <>
          {/* El que surte manda el aviso al grupo apenas carga el surtido. */}
          <CompartirWhatsapp texto={mensajeMovimiento({
            mov,
            tanque: tanque?.nombre,
            tanqueDestino: destino,
            registradoPor: quien(mov.actor_name, mov.created_by),
            registradoEnCuaderno: enCuaderno,
            cuadernoLitros: enCuaderno ? (mov.cuaderno_litros ?? mov.litros) : null,
            // Drive es solo de la PC: null deja la línea fuera del aviso.
            registradoEnDrive: null,
          })} />

          <div className="surt-detalle">
            <Fila k="Tanque" v={tanque?.nombre} />
            <Fila k="Fecha" v={`${date(mov.fecha)}${mov.hora ? ` · ${mov.hora}` : ''}`} />
            <Fila k="Equipo" v={mov.equipo} />
            <Fila k="A qué tanque" v={destino} />
            <Fila k="Autorizado por" v={mov.autorizado_por} />
            <Fila k="Destino / mina" v={mov.ubicacion} />
            <Fila k="Observación" v={mov.observacion} />
            {mov.tipo === 'entrada' && <Fila k="Costo por litro" v={money(mov.tasa_usd_litro)} />}
            {/* Lo que marcaba el aparato, no el acumulado del sistema: el telefono
                habla siempre el idioma del contador (ver listMovimientosTanque). */}
            <Fila k="Contador" v={mov.contador_marcaba_ini != null || mov.contador_marcaba_fin != null
              ? `${mov.contador_marcaba_ini ?? '\u2014'} \u2192 ${mov.contador_marcaba_fin ?? '\u2014'}` : null} />
            <Fila k="Horómetro" v={mov.horometro_ini != null || mov.horometro_fin != null ? `${mov.horometro_ini ?? '—'} → ${mov.horometro_fin ?? '—'}` : null} />
            <Fila k="Horas trabajadas" v={(() => { const h = mov.horas_utilizadas ?? horasTrabajadas(mov.horometro_ini, mov.horometro_fin); return h != null ? `${num(h)} h` : null; })()} />
            <Fila k="Kilometraje" v={mov.kilometraje != null ? num(mov.kilometraje) : null} />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '.45rem 0', borderBottom: '1px solid #1e293b' }}>
              <span className="muted" style={{ fontSize: '.84rem' }}>📖 Registro Cuaderno</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                <span style={{
                  fontWeight: 700,
                  color: enCuaderno ? '#34d399' : '#f87171',
                  fontSize: '.88rem',
                }}>
                  {enCuaderno ? `✓ ${mov.cuaderno_litros != null ? `${num(mov.cuaderno_litros)} L` : 'Registrado'}` : '✕ No registrado'}
                </span>
                {canWrite && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={async () => {
                      try {
                        const nuevo = !enCuaderno;
                        const cant = nuevo ? (mov.cuaderno_litros ?? mov.litros) : null;
                        await setMovimientoCuaderno(mov.id, nuevo, cant);
                        mov.registrado_en_cuaderno = nuevo;
                        mov.cuaderno_litros = cant;
                        setEnCuaderno(nuevo);
                        setEnCuadernoEdit(nuevo);
                        setCuadernoLitrosEdit(cant != null ? String(cant) : '');
                        toast(nuevo ? 'Marcado como registrado en cuaderno' : 'Marcado como no registrado', 'success');
                      } catch (e) {
                        toast(mensajeError(e, 'No se pudo actualizar'), 'error');
                      }
                    }}
                    style={{ fontSize: '.72rem', padding: '2px 6px', background: 'rgba(255,255,255,0.06)' }}
                  >
                    Cambiar
                  </button>
                )}
              </div>
            </div>
            <Fila k="Registrado" v={`${dateTime(mov.created_at)}${mov.actor_name || mov.created_by ? ` · ${quien(mov.actor_name, mov.created_by)}` : ''}`} />
          </div>

          {confirmando && (
            <div className="surt-confirmar" role="alertdialog" aria-label="Confirmar borrado">
              <div style={{ fontSize: '1.05rem' }}>
                <strong>¿Borrar este {NOMBRE_TIPO[mov.tipo].toLowerCase()} de {num(mov.litros)} L?</strong>
                <div className="muted" style={{ marginTop: '.3rem', fontSize: '.9rem' }}>
                  Se borran también sus fotos{mov.mov_vinculado_id ? ' y el movimiento vinculado del otro tanque' : ''}, y el saldo del tanque se recalcula. No se puede deshacer. Se refleja al instante en la PC.
                </div>
              </div>
              <div className="botones">
                <button type="button" className="btn btn-peligro" onClick={() => void borrar()} disabled={borrando}>{borrando ? 'Borrando…' : '🗑 SÍ, BORRAR'}</button>
                <button type="button" className="btn btn-ghost" onClick={() => setConfirmando(false)} disabled={borrando}>↩ VOLVER</button>
              </div>
            </div>
          )}

          <AdjuntosSalida repo={adjuntosCombustible} modulo={MODULO_ADJUNTO_TANQUE} refId={mov.id} actor={actor} soloLectura={!canWrite} grande
            titulo="📷 Fotos y documentos" />
          <small className="muted" style={{ display: 'block', marginTop: '.6rem' }}>
            Aquí puedes editar los litros, equipo, hora, medidores o fotos, o borrar el movimiento directamente desde el teléfono.
          </small>
        </>
      ) : (
        <div style={{ display: 'grid', gap: '.85rem', padding: '.25rem 0' }}>
          {errorEdit && (
            <div className="aviso danger"><span className="aviso-icono">⛔</span><div>{errorEdit}</div></div>
          )}

          <div className="surt-campo">
            <label htmlFor="edit-litros">
              <span>⛽ Litros {mov.tipo === 'entrada' ? 'que entraron' : 'despachados'}</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="edit-litros"
                className="input surt-input surt-litros"
                type="number"
                inputMode="decimal"
                step="any"
                min={0}
                value={litrosEdit}
                onChange={(e) => setLitrosEdit(e.target.value)}
                placeholder="0"
                required
              />
              <span style={{
                position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)',
                fontWeight: 800, color: 'var(--primary-2, #ffa733)', fontSize: '1.15rem',
                userSelect: 'none', pointerEvents: 'none', opacity: 0.85,
              }}>
                Ltrs
              </span>
            </div>
            {errSaldo && <small style={{ color: 'var(--danger)', fontWeight: 700 }}>{errSaldo}</small>}
          </div>

          {mov.tipo === 'entrada' && (
            <div className="surt-campo">
              <label htmlFor="edit-costo">Costo por litro (USD)</label>
              <input
                id="edit-costo"
                className="input surt-input"
                type="number"
                inputMode="decimal"
                step="0.0001"
                min={0}
                value={tasaEdit}
                onChange={(e) => setTasaEdit(e.target.value)}
                placeholder="0,00"
              />
            </div>
          )}

          <div className="surt-campo">
            <label htmlFor="edit-equipo">
              <span>🚜 {mov.tipo === 'uso' ? '¿A qué equipo o camión fue?' : 'Equipo / camión relacionado'}</span>
            </label>
            <div className="surt-buscable">
              <SearchSelect
                id="edit-equipo"
                value={equipoEdit}
                onChange={setEquipoEdit}
                placeholder="🔍 Escribe el alias, placa o nombre…"
                options={equiposOpts}
              />
            </div>
          </div>

          {(mov.tipo === 'uso' || mov.tipo === 'traslado') && (
            <>
              <div className="surt-grid2">
                <div className="surt-campo">
                  <label htmlFor="edit-hi">Horómetro inicial</label>
                  <input
                    id="edit-hi"
                    className="input surt-input"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={hiEdit}
                    onChange={(e) => setHiEdit(e.target.value)}
                    placeholder="inicial"
                  />
                </div>
                <div className="surt-campo">
                  <label htmlFor="edit-hf">Horómetro final</label>
                  <input
                    id="edit-hf"
                    className="input surt-input"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={hfEdit}
                    onChange={(e) => setHfEdit(e.target.value)}
                    placeholder="final"
                  />
                </div>
              </div>
              <div className="surt-campo">
                <label htmlFor="edit-hrs">Horas trabajadas (HF − HI)</label>
                <input
                  id="edit-hrs"
                  className="input surt-input"
                  value={hrsEdit == null ? '' : num(hrsEdit)}
                  readOnly
                  placeholder="se calcula sola"
                  style={{ background: 'color-mix(in srgb, var(--warning) 12%, var(--bg-1))', borderColor: 'var(--warning)', fontWeight: 700 }}
                />
              </div>

              <div className="surt-grid2">
                <div className="surt-campo">
                  <label htmlFor="edit-ci">Contador inicial</label>
                  <input
                    id="edit-ci"
                    className="input surt-input"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={ciEdit}
                    onChange={(e) => setCiEdit(e.target.value)}
                    placeholder="arranque"
                  />
                </div>
                <div className="surt-campo">
                  <label htmlFor="edit-cf">Contador final</label>
                  <input
                    id="edit-cf"
                    className="input surt-input"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={cfEdit}
                    onChange={(e) => setCfEdit(e.target.value)}
                    placeholder="cierre"
                  />
                </div>
              </div>
              {litrosContadorEdit != null && (
                <small className={Math.abs(litrosContadorEdit - litrosEditNum) > 1 ? 'surt-alerta' : 'muted'} style={{ marginTop: '-.3rem', display: 'block' }}>
                  Según el contador salieron {num(litrosContadorEdit)} L{Math.abs(litrosContadorEdit - litrosEditNum) > 1 && litrosEditNum > 0 ? ' · no coincide con los litros' : ''}
                </small>
              )}

              <div className="surt-campo">
                <label htmlFor="edit-km">Kilometraje</label>
                <input
                  id="edit-km"
                  className="input surt-input"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={kmEdit}
                  onChange={(e) => setKmEdit(e.target.value)}
                  placeholder="odómetro"
                />
              </div>
            </>
          )}

          <div className="surt-campo">
            <label htmlFor="edit-autorizado"><span>👤 Autorizado por</span></label>
            <div className="surt-buscable">
              <SearchSelect
                id="edit-autorizado"
                value={autorizadoEdit}
                onChange={setAutorizadoEdit}
                placeholder="🔍 Busca quién autorizó…"
                options={opts('autorizado').map((c) => ({ value: c.valor, label: c.valor }))}
              />
            </div>
          </div>

          <div className="surt-campo">
            <label htmlFor="edit-ubic">Destino / mina</label>
            <div className="surt-buscable">
              <SearchSelect
                id="edit-ubic"
                value={ubicacionEdit}
                onChange={setUbicacionEdit}
                placeholder="🔍 Busca el destino…"
                options={[{ value: '', label: '— sin destino —' }, ...opts('ubicacion').map((c) => ({ value: c.valor, label: c.valor }))]}
              />
            </div>
          </div>

          <div className="surt-grid2">
            <div className="surt-campo">
              <label htmlFor="edit-fecha">Fecha</label>
              <input
                id="edit-fecha"
                className="input surt-input"
                type="date"
                value={fechaEdit}
                onChange={(e) => setFechaEdit(e.target.value)}
              />
            </div>
            <div className="surt-campo">
              <label htmlFor="edit-hora">Hora</label>
              <input
                id="edit-hora"
                className="input surt-input"
                type="time"
                step={1}
                value={horaAInput(horaEdit)}
                onChange={(e) => setHoraEdit(horaDesdeInput(e.target.value))}
              />
            </div>
          </div>

          <div className="surt-campo">
            <label htmlFor="edit-obs">Observación</label>
            <input
              id="edit-obs"
              className="input surt-input"
              value={observacionEdit}
              onChange={(e) => setObservacionEdit(e.target.value)}
              placeholder="Notas adicionales…"
            />
          </div>

          {/* Control de Registro Cuaderno en Edición */}
          <div className="surt-campo" style={{ margin: '.4rem 0' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '.75rem',
                background: enCuadernoEdit ? 'rgba(16, 185, 129, 0.14)' : 'rgba(30, 41, 59, 0.7)',
                border: enCuadernoEdit ? '1.5px solid rgba(16, 185, 129, 0.5)' : '1px solid #334155',
                borderRadius: enCuadernoEdit ? '12px 12px 0 0' : '12px',
                padding: '.75rem 1rem',
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '.65rem' }}>
                <span style={{ fontSize: '1.35rem' }}>📖</span>
                <div>
                  <div style={{ fontWeight: 700, color: enCuadernoEdit ? '#34d399' : '#f1f5f9', fontSize: '.95rem' }}>
                    Registro Cuaderno
                  </div>
                  <div style={{ fontSize: '.75rem', color: enCuadernoEdit ? '#6ee7b7' : '#94a3b8' }}>
                    {enCuadernoEdit ? 'Registrado' : 'No registrado'}
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={enCuadernoEdit}
                onChange={(e) => {
                  const v = e.target.checked;
                  setEnCuadernoEdit(v);
                  if (v && (!cuadernoLitrosEdit || cuadernoLitrosEdit === '')) {
                    setCuadernoLitrosEdit(litrosEdit || '');
                  }
                }}
                style={{
                  width: '22px',
                  height: '22px',
                  accentColor: '#10b981',
                  cursor: 'pointer',
                }}
              />
            </label>
            {enCuadernoEdit && (
              <div style={{
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1.5px solid rgba(16, 185, 129, 0.5)',
                borderTop: 'none',
                borderRadius: '0 0 12px 12px',
                padding: '.65rem 1rem',
              }}>
                <label htmlFor="edit-cuaderno-litros" style={{ fontSize: '.78rem', color: '#6ee7b7', fontWeight: 600, display: 'block', marginBottom: '.3rem' }}>
                  ¿Cuánto está registrado en cuaderno?
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                  <input
                    id="edit-cuaderno-litros"
                    className="input surt-input"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={cuadernoLitrosEdit}
                    onChange={(e) => setCuadernoLitrosEdit(e.target.value)}
                    placeholder={litrosEdit || '0'}
                    style={{ fontWeight: 700, borderColor: 'rgba(16, 185, 129, 0.6)', background: 'rgba(6, 78, 59, 0.2)' }}
                  />
                  <span className="mono" style={{ color: '#34d399', fontWeight: 700 }}>Ltrs</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
