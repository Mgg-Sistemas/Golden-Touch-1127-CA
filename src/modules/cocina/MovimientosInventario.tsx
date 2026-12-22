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
    <div className="card" style={{ marginBottom: '1rem' }}>
      <div className="card-title" style={{ marginBottom: '.65rem' }}>
        <span>
          Kardex del ciclo{' '}
          <span className="muted" style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>
            · entradas, salidas, ajustes y consumos registrados
          </span>
        </span>
      </div>

      <div className="coc-m-stats" style={{ marginBottom: '.8rem' }}>
        <div className="coc-m-stat">
          <div className="coc-m-stat-lbl">+ Entradas</div>
          <div className="coc-m-stat-val" style={{ color: 'var(--success, #34d399)' }}>{num(tot.entradas)}</div>
          <div className="coc-m-stat-sub">órdenes y compras</div>
        </div>
        <div className="coc-m-stat">
          <div className="coc-m-stat-lbl">− Mermas y salidas</div>
          <div className="coc-m-stat-val" style={{ color: 'var(--warning)' }}>{num(tot.salidas)}</div>
          <div className="coc-m-stat-sub">salidas y ajustes negativos</div>
        </div>
        <div className="coc-m-stat">
          <div className="coc-m-stat-lbl">− Consumo</div>
          <div className="coc-m-stat-val" style={{ color: 'var(--danger)' }}>{num(tot.comidas)}</div>
          <div className="coc-m-stat-sub">comidas del ciclo</div>
        </div>
        <div className="coc-m-stat">
          <div className="coc-m-stat-lbl">Movimientos</div>
          <div className="coc-m-stat-val">{num(tot.filas)}</div>
          <div className="coc-m-stat-sub">registros en kardex</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'flex-end', margin: '0 0 .65rem' }}>
        <div className="form-row" style={{ margin: 0, minWidth: 200 }}>
          <label style={{ fontSize: '.72rem' }}>Tipo de movimiento</label>
          <SearchSelect options={opcionesTipo} value={tipo} onChange={setTipo}
            placeholder="Seleccionar tipo…" emptyText="Sin resultados" />
        </div>
        <div className="form-row" style={{ margin: 0, flex: '1 1 260px' }}>
          <label style={{ fontSize: '.72rem' }}>Búsqueda</label>
          <input className="input" value={buscar} onChange={(e) => setBuscar(e.target.value)}
            placeholder="🔍 Artículo, comprobante, motivo, responsable, fecha…" />
        </div>
        {(tipo || buscar) && (
          <button type="button" className="btn btn-ghost" onClick={limpiarFiltros}>✕ Limpiar</button>
        )}
      </div>

      {cargando ? (
        <div style={{ display: 'grid', gap: '.45rem' }}>
          <div className="compras-skel" style={{ height: 34 }} />
          <div className="compras-skel" style={{ height: 34 }} />
          <div className="compras-skel" style={{ height: 34 }} />
        </div>
      ) : error ? (
        <p style={{ margin: 0, color: 'var(--danger)' }}>{error}</p>
      ) : filas.length === 0 ? (
        <EmptyState message="No hay movimientos de inventario registrados en este ciclo." icon="📦" />
      ) : vistas.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>No hay movimientos que coincidan con el filtro aplicado.</p>
      ) : (
        <>
          <div className="table-wrap">
            <table className="table" style={{ fontSize: '.84rem' }}>
              <thead>
                <tr>
                  <th>Fecha / Hora</th>
                  <th>Origen</th>
                  <th>Comprobante</th>
                  <th>Artículo</th>
                  <th style={{ textAlign: 'right' }}>Cantidad</th>
                  <th>Motivo</th>
                  <th>Responsable</th>
                </tr>
              </thead>
              <tbody>
                {muestra.map((f) => {
                  const entro = f.delta > 0;
                  return (
                    <tr key={f.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{dateTime(f.fecha)}</td>
                      <td>
                        <span className={f.comida ? 'badge warning' : 'badge'}>
                          {f.comida ? '🍽' : entro ? '⬆' : '⬇'} {rotuloOrigen(f.origen, f.tipo)}
                        </span>
                      </td>
                      <td className="mono">{f.comprobante ?? '—'}</td>
                      <td>{f.nombre} {f.unidad && <span className="muted">· {f.unidad}</span>}</td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: entro ? 'var(--success, #34d399)' : 'var(--danger)' }}>
                        {entro ? '+' : '−'}{num(Math.abs(f.delta))}
                      </td>
                      <td className="muted" style={{ fontSize: '.79rem' }}>{f.detalle ?? '—'}</td>
                      <td className="muted" style={{ fontSize: '.79rem' }}>{f.responsable ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {vistas.length > TOPE && (
            <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: '.55rem' }} onClick={() => setVerTodo((v) => !v)}>
              {verTodo ? '↑ Mostrar menos' : `↓ Mostrar ${num(vistas.length - TOPE)} restantes`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
