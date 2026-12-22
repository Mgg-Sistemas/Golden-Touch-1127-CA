/* ============================================================
   Golden Touch · Cocina · Kardex unificado del ciclo
   Muestra entradas, salidas, ajustes y consumos de comida del ciclo.
   Admite `filtroInicial` para abrir directamente filtrado por un artículo.
   ============================================================ */
import { useEffect, useMemo, useState } from 'react';
import { dateTime, num } from '@/shared/lib/format';
import { EmptyState } from '@/shared/ui/EmptyState';
import { listMovInventarioCiclo, type Mercado } from './cocinaMercado.repository';
import type { Producto } from '@/shared/lib/types';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import {
  buscarInventario, filtrarTipoInventario, rotuloOrigen, tiposInventario, totalesInventario, type MovInventario,
} from './movInventario';

export function MovimientosInventario({
  mercado,
  viveres,
  recargar,
  filtroInicial = '',
  onLimpiarFiltroInicial,
}: {
  mercado: Mercado;
  viveres: Producto[];
  recargar: number;
  filtroInicial?: string;
  onLimpiarFiltroInicial?: () => void;
}) {
  const [filas, setFilas] = useState<MovInventario[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [buscar, setBuscar] = useState(filtroInicial);
  const [verTodo, setVerTodo] = useState(false);
  const [tipo, setTipo] = useState('');

  useEffect(() => {
    if (filtroInicial) {
      setBuscar(filtroInicial);
      setVerTodo(true);
    }
  }, [filtroInicial]);

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    setError(null);
    listMovInventarioCiclo(mercado, viveres)
      .then((rs) => { if (vivo) setFilas(rs); })
      .catch((e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : 'No se pudo consultar el kardex'); })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, [mercado, viveres, recargar]);

  const opcionesTipo = useMemo(
    () => [{ value: '', label: 'Todos los tipos' }, ...tiposInventario(filas).map((t) => ({ value: t, label: t }))],
    [filas],
  );
  const vistas = useMemo(() => buscarInventario(filtrarTipoInventario(filas, tipo), buscar), [filas, tipo, buscar]);
  const tot = useMemo(() => totalesInventario(filas), [filas]);
  const TOPE = 40;
  const muestra = verTodo ? vistas : vistas.slice(0, TOPE);

  function limpiarFiltros() {
    setTipo('');
    setBuscar('');
    onLimpiarFiltroInicial?.();
  }

  return (
    <div className="coc-table-panel">
      <div className="coc-chips-row">
        <div className="coc-chip-stat">
          <div className="coc-chip-stat-lbl">+ Entradas</div>
          <div className="coc-chip-stat-val" style={{ color: 'var(--success)' }}>{num(tot.entradas)}</div>
        </div>
        <div className="coc-chip-stat warning">
          <div className="coc-chip-stat-lbl">− Mermas y salidas</div>
          <div className="coc-chip-stat-val">{num(tot.salidas)}</div>
        </div>
        <div className="coc-chip-stat danger">
          <div className="coc-chip-stat-lbl">− Consumo</div>
          <div className="coc-chip-stat-val">{num(tot.comidas)}</div>
        </div>
        <div className="coc-chip-stat">
          <div className="coc-chip-stat-lbl">Movimientos</div>
          <div className="coc-chip-stat-val">{num(tot.filas)}</div>
        </div>
      </div>

      <div className="coc-table-toolbar">
        <div style={{ display: 'flex', gap: '.55rem', flexWrap: 'wrap', alignItems: 'flex-end', flex: 1 }}>
          <div className="form-row" style={{ margin: 0, minWidth: 195 }}>
            <label style={{ fontSize: '.68rem' }}>Tipo de movimiento</label>
            <SearchSelect options={opcionesTipo} value={tipo} onChange={setTipo}
              placeholder="Seleccionar tipo…" emptyText="Sin resultados" />
          </div>
          <div className="form-row" style={{ margin: 0, flex: '1 1 240px' }}>
            <label style={{ fontSize: '.68rem' }}>Buscar</label>
            <input className="input" value={buscar} onChange={(e) => setBuscar(e.target.value)}
              placeholder="🔍 Artículo, comprobante, motivo, responsable, fecha…" />
          </div>
          {(tipo || buscar) && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={limpiarFiltros}>✕ Limpiar</button>
          )}
        </div>
      </div>

      <div className="coc-table-meta">
        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
          <strong>Kardex del ciclo</strong>
          <span className="coc-st coc-st-muted">{vistas.length} de {filas.length} movimientos</span>
        </div>
        {vistas.length > TOPE && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setVerTodo((v) => !v)}>
            {verTodo ? `Mostrar primeros ${TOPE}` : `Mostrar todos (${num(vistas.length)})`}
          </button>
        )}
      </div>

      {cargando ? (
        <div style={{ display: 'grid', gap: '.45rem', padding: '1rem' }}>
          <div className="compras-skel" style={{ height: 34 }} />
          <div className="compras-skel" style={{ height: 34 }} />
          <div className="compras-skel" style={{ height: 34 }} />
        </div>
      ) : error ? (
        <p style={{ margin: 0, padding: '1.1rem', color: 'var(--danger)' }}>{error}</p>
      ) : filas.length === 0 ? (
        <div style={{ padding: '1.2rem' }}>
          <EmptyState message="No hay movimientos de inventario registrados en este ciclo." icon="📦" />
        </div>
      ) : vistas.length === 0 ? (
        <p className="muted" style={{ margin: 0, padding: '1.1rem' }}>No hay movimientos que coincidan con el filtro aplicado.</p>
      ) : (
        <div className="coc-table-scroll">
          <table className="coc-table">
            <thead>
              <tr>
                <th>Fecha / Hora</th>
                <th>Origen</th>
                <th>Comprobante</th>
                <th>Artículo</th>
                <th className="coc-r">Cantidad</th>
                <th>Motivo</th>
                <th>Responsable</th>
              </tr>
            </thead>
            <tbody>
              {muestra.map((f) => {
                const entro = f.delta > 0;
                return (
                  <tr key={f.id}>
                    <td className="coc-nw">{dateTime(f.fecha)}</td>
                    <td className="coc-nw">
                      <span className={`coc-st ${f.comida ? 'coc-st-warn' : entro ? 'coc-st-ok' : 'coc-st-danger'}`}>
                        {f.comida ? '🍽' : entro ? '⬆' : '⬇'} {rotuloOrigen(f.origen, f.tipo)}
                      </span>
                    </td>
                    <td className="mono coc-nw">{f.comprobante ?? '—'}</td>
                    <td>
                      <strong>{f.nombre}</strong>
                      {f.unidad && <span className="muted mono" style={{ fontSize: '.72rem' }}> · {f.unidad}</span>}
                    </td>
                    <td className="mono coc-r coc-nw" style={{ fontWeight: 700, color: entro ? 'var(--success)' : 'var(--danger)' }}>
                      {entro ? '+' : '−'}{num(Math.abs(f.delta))}
                    </td>
                    <td className="muted" style={{ fontSize: '.76rem' }}>{f.detalle ?? '—'}</td>
                    <td className="muted coc-nw" style={{ fontSize: '.76rem' }}>{f.responsable ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
