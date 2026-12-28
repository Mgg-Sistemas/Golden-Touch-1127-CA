/* ============================================================
   Golden Touch · Solicitudes de Pedido · Estado compartido (29/10/2026)

   Lo usan la pantalla de PC y la de teléfono: el interruptor, las SP por
   revisar, las revisadas de la semana, las existencias y el borrador de lo
   que Almacén va marcando en cada SP (se conserva mientras la pantalla esté
   abierta aunque entre un cambio por realtime).

   02/11/2026 · Solo Los Pinos: ya no se leen las existencias del Depósito Mina.
   ============================================================ */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRealtime } from '@/shared/lib/useRealtime';
import { mensajeError } from '@/shared/lib/errores';
import type { ProductoParecido } from '@/modules/inventario/inventario.repository';
import {
  buscarProductoPorNombre, existenciasDe, interruptorRevisionAlmacen, listRevisadasRecientes,
  listSolicitudesPorRevisar, stockPlano, type ExistenciaProducto, type SolicitudConRevision,
} from './solicitudesAlmacen.repository';
import {
  aplicarLote, propuestaDesdeExistencias, renglonLosPinos, tieneDe,
  acotarCobertura, type BuscarParecido, type ModoLote, type RevisionRenglon, type StockPorProducto,
} from './revisionAlmacen';

const claveNombre = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export function useSolicitudesAlmacen() {
  const [activo, setActivo] = useState<boolean | null>(null);
  const [porRevisar, setPorRevisar] = useState<SolicitudConRevision[]>([]);
  const [revisadas, setRevisadas] = useState<SolicitudConRevision[]>([]);
  const [existencias, setExistencias] = useState<Record<string, ExistenciaProducto>>({});
  const [sugeridos, setSugeridos] = useState<Record<string, ProductoParecido | null>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const buscados = useRef(new Set<string>());

  const reload = useCallback(async () => {
    try {
      const [on, pr, rv] = await Promise.all([
        interruptorRevisionAlmacen(),
        listSolicitudesPorRevisar(),
        listRevisadasRecientes(7),
      ]);
      const habilitado = on || pr.length > 0;
      setActivo(habilitado);
      if (!habilitado) { setPorRevisar([]); setRevisadas([]); setError(null); return; }
      const ids = pr.flatMap((s) => s.orden.items.map((i) => i.productoId ?? '')).filter(Boolean);
      setExistencias(await existenciasDe(ids));
      setPorRevisar(pr);
      setRevisadas(rv);
      setError(null);
      // Renglones escritos a mano: se busca una sola vez el parecido del inventario.
      const nuevos = [...new Set(pr.flatMap((s) => s.orden.items.filter((i) => !i.productoId).map((i) => i.nombre ?? '')))]
        .filter((n) => n.trim().length >= 3 && !buscados.current.has(claveNombre(n)));
      if (nuevos.length) {
        nuevos.forEach((n) => buscados.current.add(claveNombre(n)));
        const res = await Promise.all(nuevos.map(async (n) => [claveNombre(n), await buscarProductoPorNombre(n)] as const));
        setSugeridos((prev) => ({ ...prev, ...Object.fromEntries(res) }));
      }
    } catch (e) {
      setError(mensajeError(e, 'No se pudieron cargar las solicitudes.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);
  useRealtime(['ordenes', 'solicitudes_revision_almacen', 'sistema_interruptores'], () => { void reload(); });

  const stock: StockPorProducto = useMemo(() => stockPlano(existencias), [existencias]);
  const sugerido = useCallback((nombre: string) => sugeridos[claveNombre(nombre ?? '')] ?? null, [sugeridos]);

  /**
   * 02/11/2026 · «Según existencias» consulta la existencia DEL MOMENTO en la base (no la que
   * se cargó al abrir): los productos vinculados de la SP y, para lo escrito a mano, vuelve
   * a buscar el parecido. Actualiza las insignias en pantalla y devuelve lo fresco.
   */
  const consultarExistencias = useCallback(async (s: SolicitudConRevision): Promise<{ stock: StockPorProducto; sugerido: BuscarParecido }> => {
    const items = s.orden.items;
    const ids = [...new Set(items.map((i) => i.productoId ?? '').filter(Boolean))];
    const nombres = [...new Set(items.filter((i) => !i.productoId).map((i) => i.nombre ?? '').filter((n) => n.trim().length >= 3))];
    const [ex, res] = await Promise.all([
      existenciasDe(ids),
      Promise.all(nombres.map(async (n) => [claveNombre(n), await buscarProductoPorNombre(n)] as const)),
    ]);
    const sug: Record<string, ProductoParecido | null> = Object.fromEntries(res);
    // Lo que ya no está en el General se quita; lo fresco reemplaza lo viejo.
    setExistencias((prev) => { const n = { ...prev }; ids.forEach((id) => delete n[id]); return { ...n, ...ex }; });
    nombres.forEach((n) => buscados.current.add(claveNombre(n)));
    setSugeridos((prev) => ({ ...prev, ...sug }));
    return { stock: stockPlano(ex), sugerido: (nombre: string) => sug[claveNombre(nombre ?? '')] ?? null };
  }, []);

  return { activo, porRevisar, revisadas, existencias, stock, sugerido, consultarExistencias, loading, error, reload };
}

/**
 * Lo que Almacén va marcando en cada SP, por orden y renglón (cuánto sale de Los Pinos).
 * Arranca con la propuesta según existencias.
 */
export function useBorradores(stock: StockPorProducto, sugerido: BuscarParecido) {
  const [borradores, setBorradores] = useState<Record<string, Record<number, number>>>({});
  const [notas, setNotas] = useState<Record<string, string>>({});

  const revisionDe = useCallback((s: SolicitudConRevision): RevisionRenglon[] => {
    const propuesta = propuestaDesdeExistencias(s.orden.items, stock);
    const b = borradores[s.orden.id];
    if (!b) return propuesta;
    return propuesta.map((r) => (b[r.idx] == null ? r : renglonLosPinos(r.idx, acotarCobertura(s.orden.items[r.idx], b[r.idx], stock, sugerido))));
  }, [borradores, stock, sugerido]);

  /** Fija cuánto tiene Los Pinos de un renglón (entre 0 y lo solicitado). */
  const fijar = useCallback((s: SolicitudConRevision, idx: number, valor: number | null) => {
    const it = s.orden.items[idx];
    if (!it) return;
    setBorradores((prev) => ({ ...prev, [s.orden.id]: { ...prev[s.orden.id], [idx]: acotarCobertura(it, valor, stock, sugerido) } }));
  }, [stock, sugerido]);

  /**
   * Un botón de lote. «Según existencias» recibe el stock fresco y el parecido recién
   * consultados (02/11/2026). Devuelve la revisión que quedó, para usarla de inmediato.
   */
  const lote = useCallback((s: SolicitudConRevision, modo: ModoLote, stockFresco?: StockPorProducto, parecidoFresco?: BuscarParecido): RevisionRenglon[] => {
    const r = aplicarLote(s.orden.items, modo, stockFresco ?? stock, parecidoFresco ?? sugerido);
    setBorradores((prev) => ({ ...prev, [s.orden.id]: Object.fromEntries(r.map((x) => [x.idx, tieneDe(x)])) }));
    return r;
  }, [stock, sugerido]);

  const olvidar = useCallback((ordenId: string) => {
    setBorradores((prev) => { const n = { ...prev }; delete n[ordenId]; return n; });
    setNotas((prev) => { const n = { ...prev }; delete n[ordenId]; return n; });
  }, []);

  const nota = useCallback((ordenId: string) => notas[ordenId] ?? '', [notas]);
  const fijarNota = useCallback((ordenId: string, v: string) => setNotas((p) => ({ ...p, [ordenId]: v })), []);

  return { revisionDe, fijar, lote, olvidar, nota, fijarNota };
}
