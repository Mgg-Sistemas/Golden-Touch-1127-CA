/* ============================================================
   Golden Touch · Cocina · Comidas (vista de teléfono)

   La pantalla del que sirve la comida, con el celular en la mano: toca
   «Desayuno», «Almuerzo» o «Cena», pone cuántas personas comieron y qué se
   consumió, le saca fotos y guarda. Puede cargar la comida de un día
   anterior. Abajo ve las últimas comidas y puede abrir cada una para
   pasarla por WhatsApp, ver o agregar fotos, corregirla o borrarla (con
   confirmación).

   Escribe en las MISMAS tablas que el módulo de PC (crearMovimientoCocina /
   actualizarMovimientoCocina / eliminarMovimientoCocina, con el descuento de
   víveres del inventario), así que lo que se hace aquí aparece al instante
   en la PC y viceversa (realtime). La analista lo revisa desde la PC, lo
   puede corregir y lo marca como verificado; si después se corrige desde el
   teléfono, la marca se quita para que lo vuelva a mirar.
   ============================================================ */
import { CargaModulo } from '@/shared/ui/CargaModulo';
import { useQuien } from '@/shared/lib/directorioUsuarios';
import { Quien } from '@/shared/ui/Quien';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { useRealtime } from '@/shared/lib/useRealtime';
import { toast } from '@/shared/ui/Toast';
import { Modal } from '@/shared/ui/Modal';
import { EmptyState } from '@/shared/ui/EmptyState';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { num, dateTime } from '@/shared/lib/format';
import type { Producto } from '@/shared/lib/types';
import { AdjuntosSalida, SelectorAdjuntos } from '@/modules/salidas/AdjuntosSalida';
import {
  listViveres, listMovimientosCocina, crearMovimientoCocina, actualizarMovimientoCocina, eliminarMovimientoCocina,
  TIPOS_COMIDA, labelTipoComida, type CocinaItem, type CocinaMovimiento, type TipoComida,
} from './cocina.repository';
import { getMercadoActivo, type Mercado } from './cocinaMercado.repository';
import { adjuntosCocina, MODULO_ADJUNTO_COCINA } from './adjuntosCocina.repository';
import { avisoFueraDelCiclo, fueraDelCiclo } from './fechaComida';
import {
  diaCaracas, diasAtras, errorFechaComida, errorPersonas, etiquetaDia, hoyCaracas, instanteServicio, yaCargada,
} from './comidaMovil';
import { mensajeComida } from './mensajeComida';
import { disponibleParaConsumo, mensajeExcedeStock, superaStock, viveresConsumibles } from './consumoStock';
import { firmarPortadasRecetas, listRecetasCocina, type CocinaReceta } from './cocinaRecetas.repository';
import { RecetasCatalogoModal } from './RecetasCatalogoModal';
import { StockMovilModal } from './StockMovilModal';

/** Cuántas comidas se ven en el teléfono. El registro completo está en la PC. */
export const ULTIMAS_EN_TELEFONO = 10;
/** Hasta cuántos días atrás se trae la lista (para avisar de un doble registro). */
const DIAS_RECIENTES = 45;
/** Cuántos víveres se muestran sin buscar: más que esto es una lista para escribir, no para mirar. */
const VIVERES_A_LA_VISTA = 40;

const norm = (s: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const icono = (t: TipoComida) => TIPOS_COMIDA.find((x) => x.value === t)?.icono ?? '🍽';
const texto = (err: unknown, respaldo: string) =>
  (err instanceof Error ? err.message
    : err && typeof err === 'object' && 'message' in err && (err as { message?: unknown }).message
      ? String((err as { message: unknown }).message)
      : respaldo);

export function ComidasMovilView() {
  const { user } = useSession();
  const { can, appUser, isAdmin, soloTelefono, vistasTelefono } = usePermissions();
  const canWrite = isAdmin || can('cocina', 'escritura');
  // Rol solo teléfono: no tiene módulo de PC al que ir.
  const esCocina = soloTelefono;
  const actor = appUser?.email ?? user?.email ?? 'sistema';
  const actorName = appUser?.nombre?.trim() || user?.email || null;

  const [movs, setMovs] = useState<CocinaMovimiento[]>([]);
  const [viveres, setViveres] = useState<Producto[]>([]);
  const [mercado, setMercado] = useState<Mercado | null>(null);
  const [conteo, setConteo] = useState<Map<string, number>>(new Map());
  const [recetas, setRecetas] = useState<CocinaReceta[]>([]);
  const [portadas, setPortadas] = useState<Record<string, string>>({});
  const [modalRecetas, setModalRecetas] = useState(false);
  const [modalStock, setModalStock] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pagina, setPagina] = useState(0);
  const [historicoCompleto, setHistoricoCompleto] = useState(false);
  const [cargandoHistorico, setCargandoHistorico] = useState(false);
  const listaRef = useRef<HTMLElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const [form, setForm] = useState<{ tipo: TipoComida; editar: CocinaMovimiento | null; receta?: CocinaReceta | null } | null>(null);
  const [detalleId, setDetalleId] = useState<string | null>(null);

  const cargar = useCallback(async (completo?: boolean): Promise<CocinaMovimiento[]> => {
    const usarCompleto = completo ?? historicoCompleto;
    const [ms, vs, mk, recs] = await Promise.all([
      listMovimientosCocina(usarCompleto ? {} : { desde: diasAtras(hoyCaracas(), DIAS_RECIENTES) }),
      listViveres(),
      getMercadoActivo().catch(() => null),
      listRecetasCocina().catch(() => [] as CocinaReceta[]),
    ]);
    setMovs(ms); setViveres(vs); setMercado(mk); setRecetas(recs);
    void firmarPortadasRecetas(recs).then(setPortadas).catch(() => {});
    try { setConteo(await adjuntosCocina.contar(MODULO_ADJUNTO_COCINA, ms.slice(0, ULTIMAS_EN_TELEFONO).map((m) => m.id))); }
    catch { /* el contador de fotos es adorno: sin él la lista se muestra igual */ }
    return ms;
  }, [historicoCompleto]);

  useEffect(() => {
    let cancel = false;
    cargar().catch((e) => { if (!cancel) toast(texto(e, 'No se pudo cargar'), 'error'); })
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [cargar]);
  // `productos`: al desactivar uno en Inventario sale de la lista sin recargar (no mueve existencias).
  useRealtime(['cocina_movimientos', 'existencias', 'productos', 'cocina_adjuntos', 'cocina_recetas'], () => { void cargar().catch(() => {}); });

  const hoy = hoyCaracas();
  const unidades = useMemo(() => Object.fromEntries(viveres.map((p) => [p.id, p.unidad ?? null])), [viveres]);
  const totalPaginas = Math.max(1, Math.ceil(movs.length / ULTIMAS_EN_TELEFONO));
  const paginaActual = Math.min(pagina, totalPaginas - 1);
  const visibles = useMemo(
    () => movs.slice(paginaActual * ULTIMAS_EN_TELEFONO, (paginaActual + 1) * ULTIMAS_EN_TELEFONO),
    [movs, paginaActual],
  );

  // Al cambiar de página en el historial, trae los contadores de fotos de las comidas visibles.
  useEffect(() => {
    const ids = visibles.map((m) => m.id);
    if (!ids.length || paginaActual === 0) return;
    let cancel = false;
    void adjuntosCocina.contar(MODULO_ADJUNTO_COCINA, ids)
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

  async function avanzarOSiguiente() {
    if (paginaActual < totalPaginas - 1) {
      irAPagina(paginaActual + 1);
      return;
    }
    if (!historicoCompleto && !cargandoHistorico) {
      const antes = movs.length;
      const ms = await cargarTodoHistorico();
      if (ms && ms.length > antes) {
        const nuevasPaginas = Math.max(1, Math.ceil(ms.length / ULTIMAS_EN_TELEFONO));
        const destino = Math.min(paginaActual + 1, nuevasPaginas - 1);
        if (destino > paginaActual) {
          setPagina(destino);
          listaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } else if (ms) {
        toast('No hay comidas anteriores registradas', 'info');
      }
    }
  }

  function onListaTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    swipeStartRef.current = t ? { x: t.clientX, y: t.clientY } : null;
  }

  function onListaTouchEnd(e: React.TouchEvent) {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || (totalPaginas <= 1 && historicoCompleto)) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    // Solo dispara con gesto horizontal claro para no interferir con el scroll vertical.
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx < 0) void avanzarOSiguiente();
    else if (dx > 0 && paginaActual > 0) irAPagina(paginaActual - 1);
  }

  async function cargarTodoHistorico(): Promise<CocinaMovimiento[] | null> {
    setCargandoHistorico(true);
    try {
      const ms = await cargar(true);
      setHistoricoCompleto(true);
      return ms;
    } catch (e) {
      toast(texto(e, 'No se pudo cargar el historial'), 'error');
      return null;
    } finally {
      setCargandoHistorico(false);
    }
  }

  // Si la comida abierta la borró otro (o se borró aquí), el detalle se cierra solo.
  const detalle = detalleId ? movs.find((m) => m.id === detalleId) ?? null : null;

  return (
    <div className="surtidor comidas-movil">
      <header className="surt-head">
        <div>
          <h1>🍽 Comidas</h1>
          <div className="muted" style={{ fontSize: '.85rem' }}>{actorName ?? actor}</div>
        </div>
        {!esCocina && <Link to="/app/cocina" className="btn btn-ghost">🖥 Módulo completo</Link>}
        {esCocina && vistasTelefono.length > 1 && <Link to="/app/telefono" className="btn btn-ghost">📱 Mis pantallas</Link>}
      </header>

      {loading && <CargaModulo tipo="telefono" etiqueta={"Cargando…"} />}

      {!loading && !form && canWrite && (
        <>
          <div className="surt-rotulo">¿Qué comida vas a cargar?</div>
          <div className="comida-tipos">
            {TIPOS_COMIDA.map((t) => {
              const ya = yaCargada(movs, hoy, t.value);
              return (
                <button key={t.value} type="button" className={`surt-btn${ya ? ' hecha' : ''}`}
                  onClick={() => setForm({ tipo: t.value, editar: null })}>
                  <span className="icono" aria-hidden>{t.icono}</span>
                  <span>{t.label}</span>
                  <small>{ya ? `✔ Hoy: ${num(ya.platos)} personas` : 'Sin cargar hoy'}</small>
                </button>
              );
            })}
          </div>
          <div className="comida-accesos">
            <button type="button" className="btn btn-ghost" onClick={() => setModalRecetas(true)}>
              📖 Recetas{recetas.length ? ` (${recetas.length})` : ''}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setModalStock(true)}>
              📦 Stock
            </button>
          </div>
        </>
      )}
      {!loading && !form && !canWrite && (
        <div className="comida-accesos" style={{ marginTop: '.2rem' }}>
          <button type="button" className="btn btn-ghost" onClick={() => setModalRecetas(true)}>
            📖 Recetas{recetas.length ? ` (${recetas.length})` : ''}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setModalStock(true)}>
            📦 Stock{reportesStock.length ? ` (${reportesStock.length})` : ''}
          </button>
        </div>
      )}
      {!loading && !canWrite && (
        <div className="aviso warning sm" style={{ margin: '.75rem 0' }}>
          <span className="aviso-icono">👁</span>
          <div>Tu rol solo puede ver. Para cargar comidas hace falta escritura en Cocina.</div>
        </div>
      )}

      {form && (
        <FormularioComida key={form.editar?.id ?? `nueva-${form.tipo}-${form.receta?.id ?? ''}`} tipoInicial={form.tipo} editar={form.editar}
          recetaInicial={form.receta ?? null} recetas={recetas} portadas={portadas}
          viveres={viveres} movs={movs} mercado={mercado} actor={actor} actorName={actorName}
          onCancel={() => setForm(null)}
          onSaved={async (id) => {
            setForm(null);
            const lista = await cargar().catch(() => [] as CocinaMovimiento[]);
            // Se abre el detalle de lo recién cargado: es donde está el botón para pasarlo por WhatsApp.
            if (lista.some((m) => m.id === id)) setDetalleId(id);
          }} />
      )}

      {!loading && (
        <section
          className="surt-lista"
          ref={listaRef}
          onTouchStart={onListaTouchStart}
          onTouchEnd={onListaTouchEnd}
        >
          <div className="comida-hist-head">
            <h2>
              {paginaActual === 0 && !historicoCompleto
                ? `Últimas ${ULTIMAS_EN_TELEFONO} comidas`
                : 'Historial de comidas'}
            </h2>
            {movs.length > 0 && (
              <span className="muted" style={{ fontSize: '.78rem' }}>
                {num(movs.length)} {historicoCompleto ? 'en total' : `en ${DIAS_RECIENTES} días`}
              </span>
            )}
          </div>
          {(totalPaginas > 1 || !historicoCompleto) && (
            <div className="comida-pag-nav comida-pag-top">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={paginaActual <= 0 || cargandoHistorico}
                onClick={() => irAPagina(paginaActual - 1)}
                aria-label="Página anterior"
              >
                ←
              </button>
              <span className="comida-pag-info">
                {cargandoHistorico
                  ? 'Cargando historial…'
                  : `Pág. ${paginaActual + 1}/${totalPaginas}${!historicoCompleto && paginaActual >= totalPaginas - 1 ? ' · desliza ← para más' : ' · desliza ↔'}`}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={(paginaActual >= totalPaginas - 1 && historicoCompleto) || cargandoHistorico}
                onClick={() => void avanzarOSiguiente()}
                aria-label={paginaActual >= totalPaginas - 1 && !historicoCompleto ? 'Cargar comidas anteriores' : 'Página siguiente'}
              >
                {paginaActual >= totalPaginas - 1 && !historicoCompleto ? 'Más →' : '→'}
              </button>
            </div>
          )}
          {!visibles.length && <EmptyState icon="🍽" message="Todavía no hay comidas cargadas." />}
          <div key={paginaActual} className="comida-page-anim">
          {visibles.map((m) => {
            const n = conteo.get(m.id) ?? 0;
            return (
              <button key={m.id} type="button" className="surt-mov" onClick={() => setDetalleId(m.id)}>
                <span className="icono" aria-hidden>{icono(m.tipo_comida)}</span>
                <span style={{ minWidth: 0 }}>
                  <div className="titulo">{labelTipoComida(m.tipo_comida)} · {etiquetaDia(diaCaracas(m.at), hoy)}</div>
                  <div className="sub">
                    {m.codigo ?? ''}{(m.items ?? []).length ? ` · ${(m.items ?? []).length} productos` : ''}
                    {m.actor_name ? <> · <Quien nombre={m.actor_name} correo={m.actor} /></> : ''}
                    {n > 0 ? ` · 📎 ${n}` : ''}
                    {m.verificado_at ? ' · ✔ Verificado' : ''}
                  </div>
                </span>
                <span className="litros">{num(m.platos)} <small>pers.</small></span>
              </button>
            );
          })}
          </div>
        </section>
      )}

      {detalle && (
        <DetalleComida mov={detalle} unidades={unidades} canWrite={canWrite} actor={actor} actorName={actorName} hoy={hoy}
          onClose={() => setDetalleId(null)}
          onEditar={() => { setDetalleId(null); setForm({ tipo: detalle.tipo_comida, editar: detalle }); window.scrollTo({ top: 0 }); }}
          onBorrado={async () => { setDetalleId(null); await cargar().catch(() => {}); }} />
      )}

      {modalRecetas && (
        <RecetasCatalogoModal
          recetas={recetas}
          portadas={portadas}
          viveres={viveres}
          canWrite={canWrite}
          actor={actor}
          actorName={actorName}
          grande
          onClose={() => setModalRecetas(false)}
          onChanged={async () => { await cargar().catch(() => {}); }}
          onUsarReceta={canWrite ? (receta) => {
            setModalRecetas(false);
            setForm({ tipo: receta.tipo_sugerido ?? 'almuerzo', editar: null, receta });
            window.scrollTo({ top: 0 });
          } : undefined}
        />
      )}

      {modalStock && (
        <StockMovilModal
          viveres={viveres}
          actor={actor}
          actorName={actorName}
          onClose={() => setModalStock(false)}
        />
      )}
    </div>
  );
}

/* ───────────── Formulario: cargar o corregir una comida ───────────── */
function FormularioComida({ tipoInicial, editar, recetaInicial, recetas, portadas, viveres, movs, mercado, actor, actorName, onCancel, onSaved }: {
  tipoInicial: TipoComida; editar: CocinaMovimiento | null;
  recetaInicial?: CocinaReceta | null; recetas: CocinaReceta[]; portadas: Record<string, string>;
  viveres: Producto[]; movs: CocinaMovimiento[];
  mercado: Mercado | null; actor: string; actorName: string | null;
  onCancel: () => void; onSaved: (id: string) => Promise<void>;
}) {
  const esEdicion = !!editar;
  const hoy = hoyCaracas();
  // Lo que esta comida ya había consumido: al corregirla vuelve al stock, así que cuenta como disponible.
  const yaConsumido = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of editar?.items ?? []) m.set(it.producto_id, (m.get(it.producto_id) ?? 0) + Number(it.cantidad || 0));
    return m;
  }, [editar]);
  // Datos de respaldo de los víveres de la comida, por si alguno ya no está activo en el inventario.
  const respaldo = useMemo(() => new Map((editar?.items ?? []).map((it) => [it.producto_id, it])), [editar]);
  const porId = useMemo(() => new Map(viveres.map((p) => [p.id, p])), [viveres]);

  const [tipo, setTipo] = useState<TipoComida>(tipoInicial);
  const [fecha, setFecha] = useState(editar?.at ? diaCaracas(editar.at) : hoy);
  const [personas, setPersonas] = useState(editar ? String(editar.platos ?? '') : '');
  const [sel, setSel] = useState<Record<string, string>>(() => {
    if (editar) {
      return Object.fromEntries((editar.items ?? []).map((it) => [it.producto_id, String(it.cantidad ?? '')]));
    }
    if (recetaInicial?.items?.length) {
      // Las cantidades arrancan vacías para ingresar el consumo real del día.
      const out: Record<string, string> = {};
      for (const it of recetaInicial.items) {
        const p = porId.get(it.producto_id);
        if (p && disponibleParaConsumo(p.stock, 0) > 0) out[it.producto_id] = '';
      }
      return out;
    }
    return {};
  });
  const [avisoReceta, setAvisoReceta] = useState<string | null>(() => {
    if (!recetaInicial?.items?.length) return null;
    const faltantes = recetaInicial.items.filter((it) => {
      const p = porId.get(it.producto_id);
      return !p || disponibleParaConsumo(p.stock, 0) <= 0;
    });
    return faltantes.length
      ? `Sin stock disponible (no agregados): ${faltantes.map((f) => f.nombre).join(', ')}.`
      : null;
  });
  const [recetaActivaId, setRecetaActivaId] = useState<string | null>(recetaInicial?.id ?? null);
  const [abriendoCatalogo, setAbriendoCatalogo] = useState(false);
  const [recien, setRecien] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [nota, setNota] = useState(editar?.nota ?? '');
  const [adjuntos, setAdjuntos] = useState<File[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [etapa, setEtapa] = useState<'comida' | 'fotos'>('comida');
  // Con mala señal, subir fotos puede tardar: pasados unos segundos se avisa que la
  // comida ya está guardada, para que nadie la vuelva a cargar.
  const [demorado, setDemorado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lo elegido en esta pantalla, para no perder el nombre si el producto se desactiva con el formulario abierto.
  const [elegidos, setElegidos] = useState<Record<string, CocinaItem>>({});
  useEffect(() => {
    if (!guardando) { setDemorado(false); return; }
    const t = setTimeout(() => setDemorado(true), 12_000);
    return () => clearTimeout(t);
  }, [guardando]);

  const disponible = (pid: string) => disponibleParaConsumo(porId.get(pid)?.stock ?? 0, yaConsumido.get(pid) ?? 0);
  const lineas = Object.entries(sel).map(([pid, cantStr]) => {
    const p = porId.get(pid);
    const fb = respaldo.get(pid) ?? elegidos[pid];
    const cant = Number(String(cantStr).replace(',', '.')) || 0;
    return {
      pid, cant,
      sku: p?.sku ?? fb?.sku ?? '',
      nombre: p?.nombre ?? fb?.nombre ?? 'Producto',
      unidad: (p?.unidad ?? fb?.unidad ?? '') || '',
      precio: Number(p?.precio ?? fb?.precio) || 0,
      almacen: p?.almacen ?? fb?.almacen ?? null,
      hay: p ? disponible(pid) : null,
      excede: !!p && superaStock(cant, disponible(pid)),
      // Desactivado en el inventario y la comida le saca más de lo que ya traía: no se puede guardar.
      inactivo: !p && cant > (yaConsumido.get(pid) ?? 0),
    };
  });

  // Solo los víveres con algo para consumir (09/10/2026): uno en 0 no se ofrece.
  const consumibles = useMemo(() => viveresConsumibles(viveres, yaConsumido), [viveres, yaConsumido]);
  const porElegir = useMemo(() => {
    const q = norm(busqueda).trim();
    return consumibles.filter((p) => !(p.id in sel) && (!q || norm(`${p.nombre} ${p.sku}`).includes(q)));
  }, [consumibles, sel, busqueda]);

  const repetida = yaCargada(movs, fecha, tipo, editar?.id ?? null);
  const avisoCiclo = avisoFueraDelCiclo(fueraDelCiclo(fecha, mercado), mercado);

  function agregar(pid: string) {
    const p = porId.get(pid);
    if (p) {
      setElegidos((m) => ({ ...m, [pid]: {
        producto_id: pid, sku: p.sku, nombre: p.nombre, cantidad: 0, precio: Number(p.precio) || 0, almacen: p.almacen ?? null, unidad: p.unidad ?? null,
      } }));
    }
    setSel((s) => ({ ...s, [pid]: '' }));
    setRecien(pid);
    setBusqueda('');
  }
  function quitar(pid: string) {
    setSel((s) => { const { [pid]: _fuera, ...resto } = s; return resto; });
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const mal = errorFechaComida(fecha, hoy) ?? errorPersonas(personas);
    if (mal) { setError(mal); return; }
    if (!lineas.length) { setError('Agrega al menos un producto de lo que se consumió.'); return; }
    const sinCantidad = lineas.find((l) => !(l.cant > 0));
    if (sinCantidad) { setError(`Indica la cantidad de ${sinCantidad.nombre}, o quítalo de la lista.`); return; }
    const deBaja = lineas.find((l) => l.inactivo);
    if (deBaja) { setError(`${deBaja.nombre} fue desactivado en el inventario. Quítalo de la lista con la ✕ y vuelve a guardar.`); return; }
    const pasada = lineas.find((l) => l.excede);
    if (pasada) { setError(mensajeExcedeStock({ nombre: pasada.nombre, hay: pasada.hay, quiere: pasada.cant, unidad: pasada.unidad })); return; }

    const items: CocinaItem[] = lineas.map((l) => ({
      producto_id: l.pid, sku: l.sku, nombre: l.nombre, cantidad: l.cant, precio: l.precio, almacen: l.almacen, unidad: l.unidad || null,
    }));
    const platos = Number(String(personas).replace(',', '.'));
    const at = instanteServicio({ fecha, tipo, originalAt: editar?.at ?? null });

    setGuardando(true); setEtapa('comida');
    try {
      let id: string;
      if (editar) {
        // Corregida desde el teléfono: la analista la tiene que volver a mirar.
        id = (await actualizarMovimientoCocina(editar.id, { tipoComida: tipo, platos, items, nota: nota || null, at, actor, actorName, quitarVerificacion: true })).id;
      } else {
        id = (await crearMovimientoCocina({ tipoComida: tipo, platos, items, nota: nota || null, at, actor, actorName, origen: 'telefono' })).id;
        // Las fotos se suben recién ahora: la carpeta lleva el id de la comida.
        if (adjuntos.length) {
          setEtapa('fotos');
          const r = await adjuntosCocina.subir(MODULO_ADJUNTO_COCINA, id, adjuntos, actor);
          for (const f of r.fallos) toast(`Comida guardada, pero una foto no se pudo subir: ${f}`, 'error');
        }
      }
      toast(`${labelTipoComida(tipo)}: ${editar ? 'corregido' : 'registrado'}`, 'success');
      await onSaved(id);
    } catch (err) { setError(texto(err, 'No se pudo guardar.')); }
    finally { setGuardando(false); }
  }

  return (
    <form className="surt-form card" onSubmit={guardar}>
      <div className="surt-form-titulo">
        <span className="icono" aria-hidden>{icono(tipo)}</span>
        <div>
          <strong>{esEdicion ? `Corregir ${editar?.codigo ?? 'la comida'}` : `Cargar ${labelTipoComida(tipo).toLowerCase()}`}</strong>
          <div className="muted" style={{ fontSize: '.85rem' }}>
            {esEdicion ? 'Al guardar, el inventario se ajusta por la diferencia.' : 'Al guardar, lo consumido se descuenta del inventario.'}
          </div>
        </div>
      </div>

      {error && <div className="aviso danger"><span className="aviso-icono">⛔</span><div>{error}</div></div>}

      <div className="surt-campo">
        <label>¿Qué comida fue?</label>
        <div className="comida-chips" role="radiogroup" aria-label="Tipo de comida">
          {TIPOS_COMIDA.map((t) => (
            <button key={t.value} type="button" role="radio" aria-checked={tipo === t.value}
              className={`comida-chip${tipo === t.value ? ' sel' : ''}`} onClick={() => setTipo(t.value)}>
              <span aria-hidden>{t.icono}</span> {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="surt-campo">
        <label htmlFor="com-fecha">¿De qué día?</label>
        <input id="com-fecha" className="input surt-input" type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} required />
        <div className="comida-dias">
          <button type="button" className={`btn ${fecha === hoy ? 'btn-primary' : 'btn-ghost'} btn-grande`} onClick={() => setFecha(hoy)}>Hoy</button>
          <button type="button" className={`btn ${fecha === diasAtras(hoy, 1) ? 'btn-primary' : 'btn-ghost'} btn-grande`} onClick={() => setFecha(diasAtras(hoy, 1))}>Ayer</button>
        </div>
        <small className="muted">Para un día anterior, toca la fecha y elige el día.</small>
        {repetida && (
          <small className="surt-alerta">
            Ya hay un {labelTipoComida(tipo).toLowerCase()} cargado ese día: {repetida.codigo ?? ''} con {num(repetida.platos)} personas.
            Si es otro turno, sigue. Si no, revisa la lista antes de guardar.
          </small>
        )}
        {avisoCiclo && <small className="surt-alerta">⚠ {avisoCiclo}</small>}
      </div>

      <div className="surt-campo">
        <label htmlFor="com-personas">¿Cuántas personas comieron?</label>
        <input id="com-personas" className="input surt-input surt-litros" type="number" inputMode="numeric" min={1} step={1}
          value={personas} onChange={(e) => setPersonas(e.target.value)} placeholder="0" autoFocus={!esEdicion} required />
      </div>

      <div className="surt-campo">
        <label htmlFor="com-buscar">¿Qué se consumió?</label>
        {!esEdicion && recetas.length > 0 && (() => {
          const recetaActiva = recetaActivaId ? recetas.find((x) => x.id === recetaActivaId) ?? null : null;
          const urlActiva = recetaActiva?.foto_path ? portadas[recetaActiva.foto_path] : null;
          return (
            <div style={{ marginBottom: '.55rem' }}>
              {recetaActiva ? (
                <div className="coc-rec-selected">
                  <div className="coc-rec-sel-thumb">
                    {urlActiva ? <img src={urlActiva} alt={`Portada de ${recetaActiva.nombre}`} /> : <span aria-hidden="true">🍽</span>}
                  </div>
                  <div className="coc-rec-sel-body">
                    <div className="coc-rec-sel-name">{recetaActiva.nombre}</div>
                    <div className="coc-rec-sel-meta">
                      {(recetaActiva.items ?? []).length} {(recetaActiva.items ?? []).length === 1 ? 'artículo' : 'artículos'} · receta opcional aplicada
                    </div>
                  </div>
                  <div className="coc-rec-sel-acts">
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAbriendoCatalogo(true)}>
                      Cambiar
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ color: 'var(--danger)' }}
                      aria-label="Quitar receta"
                      onClick={() => {
                        setRecetaActivaId(null);
                        setSel({});
                        setAvisoReceta(null);
                      }}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="coc-rec-launcher"
                  onClick={() => setAbriendoCatalogo(true)}
                >
                  <span className="coc-rec-launcher-ic" aria-hidden="true">📖</span>
                  <span className="coc-rec-launcher-body">
                    <strong>Elegir receta del catálogo</strong>
                    <small>Opcional · ver fotos de {recetas.length} {recetas.length === 1 ? 'receta' : 'recetas'}</small>
                  </span>
                  <span className="coc-rec-launcher-go" aria-hidden="true">→</span>
                </button>
              )}
              {avisoReceta && <small className="surt-alerta" style={{ display: 'block', marginTop: '.35rem' }}>{avisoReceta}</small>}
              {abriendoCatalogo && (
                <RecetasCatalogoModal
                  recetas={recetas}
                  portadas={portadas}
                  viveres={viveres}
                  canWrite={false}
                  grande
                  soloSeleccion
                  filtroTipoInicial={tipo}
                  onClose={() => setAbriendoCatalogo(false)}
                  onUsarReceta={(r) => {
                    const next: Record<string, string> = {};
                    const faltan: string[] = [];
                    for (const it of r.items ?? []) {
                      const p = porId.get(it.producto_id);
                      if (p && disponible(it.producto_id) > 0) {
                        // Conserva la cantidad si el usuario ya había escrito algo para ese artículo.
                        next[it.producto_id] = sel[it.producto_id] ?? '';
                      } else {
                        faltan.push(it.nombre);
                      }
                    }
                    setRecetaActivaId(r.id);
                    setSel(next);
                    setAvisoReceta(faltan.length ? `Sin stock disponible (no agregados): ${faltan.join(', ')}.` : null);
                    setAbriendoCatalogo(false);
                    toast(`Receta «${r.nombre}» aplicada · ingresa las cantidades`, 'info');
                  }}
                />
              )}
            </div>
          );
        })()}
        {lineas.length > 0 && (
          <div className="comida-sel">
            {lineas.map((l) => (
              <div key={l.pid} className={`comida-linea${l.excede || l.inactivo ? ' excede' : ''}`}>
                <div style={{ minWidth: 0 }}>
                  <div className="nombre">{l.nombre}</div>
                  <div className="sub">
                    {l.hay != null ? `Hay ${num(l.hay)} ${l.unidad}`
                      : l.inactivo ? 'Desactivado en el inventario · quítalo con la ✕' : 'Ya no está activo en el inventario'}
                    {l.excede ? ` · no alcanza: quieres usar ${num(l.cant)} ${l.unidad}`.trimEnd() : ''}
                  </div>
                </div>
                <input id={`com-cant-${l.pid}`} className="input comida-cant" type="number" inputMode="decimal" enterKeyHint="next" min={0} step="any"
                  value={sel[l.pid]} onChange={(e) => setSel((s) => ({ ...s, [l.pid]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    const inputs = Array.from(e.currentTarget.closest('.comida-sel')?.querySelectorAll<HTMLInputElement>('input.comida-cant') ?? []);
                    const idx = inputs.indexOf(e.currentTarget);
                    const next = inputs[idx + 1] ?? document.getElementById('com-buscar');
                    next?.focus();
                  }}
                  placeholder="0" aria-label={`Cantidad de ${l.nombre}`} autoFocus={recien === l.pid} />
                <span className="unidad">{l.unidad}</span>
                <button type="button" className="btn btn-ghost comida-quitar" onClick={() => quitar(l.pid)} aria-label={`Quitar ${l.nombre}`}>✕</button>
              </div>
            ))}
          </div>
        )}
        <input id="com-buscar" className="input surt-input" value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
          placeholder={viveres.length ? '🔍 Busca el producto y tócalo…' : 'No hay víveres en el inventario'} disabled={!viveres.length} />
        <div className="comida-lista">
          {porElegir.slice(0, VIVERES_A_LA_VISTA).map((p) => (
            <button key={p.id} type="button" className="comida-viver" onClick={() => agregar(p.id)}>
              <span className="nombre">{p.nombre}</span>
              <span className="hay">{num(disponible(p.id))} {p.unidad ?? ''} <span className="mas" aria-hidden>＋</span></span>
            </button>
          ))}
          {!porElegir.length && <div className="muted" style={{ padding: '.7rem' }}>{busqueda ? 'Ningún producto con ese nombre (los que están en 0 no salen).' : 'No queda nada por agregar.'}</div>}
        </div>
        {porElegir.length > VIVERES_A_LA_VISTA && (
          <small className="muted">Hay {num(porElegir.length - VIVERES_A_LA_VISTA)} más: escribe parte del nombre para encontrarlo.</small>
        )}
      </div>

      <div className="surt-campo">
        <label htmlFor="com-nota">Nota (opcional)</label>
        <input id="com-nota" className="input surt-input" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Algo que la analista deba saber…" />
      </div>

      {editar
        ? <AdjuntosSalida repo={adjuntosCocina} modulo={MODULO_ADJUNTO_COCINA} refId={editar.id} actor={actor} grande titulo="📷 Fotos de la comida" />
        : <SelectorAdjuntos archivos={adjuntos} onChange={setAdjuntos} titulo="📷 Fotos de la comida" grande />}

      {guardando && demorado && (
        <div className="aviso warning">
          <span className="aviso-icono">⏳</span>
          <div>
            {etapa === 'fotos'
              ? <><strong>La comida ya quedó guardada</strong>; se están subiendo las fotos con poca señal. No la vuelvas a cargar.</>
              : <>Está tardando más de lo normal por la señal. No la vuelvas a cargar hasta revisar la lista.</>}
          </div>
        </div>
      )}
      <button type="submit" className="btn btn-primary surt-guardar" disabled={guardando}>
        {guardando
          ? (etapa === 'fotos' ? `Subiendo ${adjuntos.length === 1 ? 'la foto' : `${adjuntos.length} fotos`}…` : 'Guardando…')
          : esEdicion ? '✔ Guardar cambios' : `✔ Registrar ${labelTipoComida(tipo).toLowerCase()}`}
      </button>
      <button type="button" className="btn btn-ghost btn-grande" onClick={onCancel} disabled={guardando}>Cancelar</button>
    </form>
  );
}

/* ───────────── Detalle de una comida (WhatsApp, fotos, corregir, borrar) ───────────── */
function DetalleComida({ mov, unidades, canWrite, actor, actorName, hoy, onClose, onEditar, onBorrado }: {
  mov: CocinaMovimiento; unidades: Record<string, string | null>; canWrite: boolean; actor: string; actorName: string | null; hoy: string;
  onClose: () => void; onEditar: () => void; onBorrado: () => Promise<void>;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const quien = useQuien();
  const dia = etiquetaDia(diaCaracas(mov.at), hoy);
  const Fila = ({ k, v }: { k: string; v: string | null | undefined }) => v ? (
    <div className="surt-fila"><span className="muted">{k}</span><span>{v}</span></div>
  ) : null;

  async function borrar() {
    setBorrando(true);
    try {
      const r = await eliminarMovimientoCocina(mov.id, actor, actorName);
      toast(r.borrada ? 'Comida borrada · lo consumido volvió al inventario' : 'Esa comida ya la había borrado otra persona', r.borrada ? 'success' : 'info');
      await onBorrado();
    } catch (e) {
      toast(texto(e, 'No se pudo borrar'), 'error');
      setBorrando(false);
    }
  }

  return (
    <Modal title={`${icono(mov.tipo_comida)} ${labelTipoComida(mov.tipo_comida)} · ${num(mov.platos)} personas`} size="md"
      onClose={() => { if (!borrando) onClose(); }}
      footer={<>
        {canWrite && !confirmando && <button className="btn btn-danger btn-grande" onClick={() => setConfirmando(true)} disabled={borrando}>🗑 Eliminar</button>}
        {canWrite && !confirmando && <button className="btn btn-ghost btn-grande" onClick={onEditar} disabled={borrando}>✏ Corregir</button>}
        <button className="btn btn-primary btn-grande" onClick={onClose} disabled={borrando}>Cerrar</button>
      </>}>
      <CompartirWhatsapp texto={mensajeComida({ mov, unidades, registradoPor: quien(mov.actor_name, mov.actor) })} />

      <div className="surt-detalle">
        <Fila k="Día" v={dia} />
        <Fila k="Registro" v={mov.codigo} />
        <Fila k="Personas" v={num(mov.platos)} />
        <Fila k="Nota" v={mov.nota} />
        <Fila k="Cargado" v={`${dateTime(mov.created_at)}${mov.actor_name || mov.actor ? ` · ${quien(mov.actor_name, mov.actor)}` : ''}`} />
        <Fila k="Revisión" v={mov.verificado_at ? `✔ Verificado por ${quien(null, mov.verificado_por) || 'la analista'} · ${dateTime(mov.verificado_at)}` : 'Pendiente de que la analista la revise'} />
      </div>

      <div className="surt-rotulo">Lo que se consumió</div>
      <ul className="comida-items">
        {(mov.items ?? []).map((it) => (
          <li key={it.producto_id}>
            <span>{it.nombre}</span>
            <strong>{num(it.cantidad)} {it.unidad ?? unidades[it.producto_id] ?? ''}</strong>
          </li>
        ))}
      </ul>

      {confirmando && (
        <div className="surt-confirmar" role="alertdialog" aria-label="Confirmar borrado">
          <div style={{ fontSize: '1.05rem' }}>
            <strong>¿Borrar este {labelTipoComida(mov.tipo_comida).toLowerCase()} de {num(mov.platos)} personas ({dia.toLowerCase()})?</strong>
            <div className="muted" style={{ marginTop: '.3rem', fontSize: '.9rem' }}>
              Lo consumido vuelve al inventario en el mismo momento y los saldos del mercado se actualizan solos. Se borran sus fotos. No se puede deshacer. Se refleja al instante en la PC.
            </div>
          </div>
          <div className="botones">
            <button type="button" className="btn btn-peligro" onClick={() => void borrar()} disabled={borrando}>{borrando ? 'Borrando…' : '🗑 SÍ, BORRAR'}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmando(false)} disabled={borrando}>↩ VOLVER</button>
          </div>
        </div>
      )}

      <AdjuntosSalida repo={adjuntosCocina} modulo={MODULO_ADJUNTO_COCINA} refId={mov.id} actor={actor} soloLectura={!canWrite} grande
        titulo="📷 Fotos de la comida" />
    </Modal>
  );
}
