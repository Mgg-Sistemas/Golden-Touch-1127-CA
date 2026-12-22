import { CargaModulo } from '@/shared/ui/CargaModulo';
import { Quien } from '@/shared/ui/Quien';
import { useEffect, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { EmptyState } from '@/shared/ui/EmptyState';
import { toast } from '@/shared/ui/Toast';
import { date, dateTime, money, num } from '@/shared/lib/format';
import type { Movimiento, Producto } from '@/shared/lib/types';
import { listMovimientosPorProducto, TIPOS_MOVIMIENTO } from './movimientos.repository';
import { descargarProductoPdf } from './productoPdf';
import { esMovimientoInventarioReversible, revertirMovimientoInventario } from './papeleraInventario';

interface ProductoDetailProps {
  producto: Producto;
  puedeRevertir?: boolean;
  onChanged?: () => Promise<void>;
  onClose: () => void;
}

export function ProductoDetail({ producto, puedeRevertir, onChanged, onClose }: ProductoDetailProps) {
  const [movs, setMovs] = useState<Movimiento[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reverso, setReverso] = useState<Movimiento | null>(null);
  const [motivo, setMotivo] = useState('');
  const [procesando, setProcesando] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listMovimientosPorProducto(producto.id)
      .then((data) => { if (!cancelled) setMovs(data); })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Error al cargar kardex'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [producto.id]);

  const totalIn = movs.filter((m) => m.delta > 0).reduce((a, m) => a + m.delta, 0);
  const totalOut = movs.filter((m) => m.delta < 0).reduce((a, m) => a + Math.abs(m.delta), 0);

  // Reconstruir, cronológicamente, el costo inicial y el ajuste de PMP en cada
  // recompra: cuál era el costo base antes de la entrada y en cuánto quedó.
  const ajustes = new Map<string, { antes: number | null; despues: number; compra: number | null }>();
  let costoInicial: number | null = null;
  {
    const crono = [...movs].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    let lastPmp: number | null = null;
    for (const m of crono) {
      if (costoInicial == null && (m.costo_promedio != null || m.precio_unitario != null)) {
        costoInicial = m.costo_promedio ?? m.precio_unitario ?? null;
      }
      const pmp = m.costo_promedio ?? null;
      if (m.delta > 0 && pmp != null) {
        ajustes.set(m.id, { antes: lastPmp, despues: pmp, compra: m.precio_unitario ?? null });
      }
      if (pmp != null) lastPmp = pmp;
    }
  }

  async function confirmarReverso() {
    if (!reverso) return;
    setProcesando(true);
    try {
      await revertirMovimientoInventario(reverso, motivo);
      setReverso(null);
      setMotivo('');
      toast('Reverso registrado en el kardex', 'success');
      const [actual] = await Promise.all([listMovimientosPorProducto(producto.id), onChanged?.()]);
      setMovs(actual);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo completar la operación', 'error');
    } finally {
      setProcesando(false);
    }
  }

  async function handleDownloadPdf() {
    try {
      await descargarProductoPdf(producto.id);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error');
    }
  }

  return (
    <Modal
      title={`Detalle · ${producto.sku}`}
      size="lg"
      onClose={() => { if (!procesando) onClose(); }}
      footer={
        <>
          <button className="btn btn-ghost" onClick={handleDownloadPdf} title="Descargar trazabilidad del producto">
            ↓ Trazabilidad PDF
          </button>
          <button className="btn btn-ghost" onClick={onClose} disabled={procesando}>Cerrar</button>
        </>
      }
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', marginBottom: '.75rem' }}>
        <div>
          <div className="muted" style={{ fontSize: '.72rem', textTransform: 'uppercase', letterSpacing: '.06em' }}>
            Trazabilidad
          </div>
          <h3 style={{ margin: '.15rem 0 0' }}>{producto.nombre}</h3>
          <div className="muted mono" style={{ fontSize: '.78rem' }}>
            {producto.sku}{producto.sku_anteriores?.length ? ` (antes ${producto.sku_anteriores.join(', ')})` : ''} · {producto.categoria} · {producto.unidad} · Inventario General
          </div>
          <div style={{ marginTop: '.35rem', display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
            {producto.receta_fundicion && (
              <span className="badge info">Receta: {producto.receta_fundicion}</span>
            )}
            {producto.en_fundicion && (
              <span className="badge warning">🔥 EN PROCESO DE PRODUCCIÓN</span>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '.5rem' }}>
          <MiniStat label="Stock actual" value={num(producto.stock)} color="var(--primary-3)" />
          <MiniStat label="Mínimo" value={num(producto.stock_min)} color="var(--text)" />
          <MiniStat label="Costo inicial" value={costoInicial != null ? money(costoInicial) : '—'} color="var(--text)" />
          <MiniStat label="Costo base (PMP)" value={money(producto.precio)} color="var(--primary-3)" />
          <MiniStat label="Entradas" value={`+${num(totalIn)}`} color="var(--success)" />
          <MiniStat label="Salidas" value={`−${num(totalOut)}`} color="var(--danger)" />
        </div>
      </div>

      {reverso && <div className="card" style={{ marginBottom: '.75rem' }}>
        <strong>Registrar reverso de {num(Math.abs(reverso.delta))} {producto.unidad}</strong>
        <p>El original y el asiento contrario quedarán en el kardex.</p>
        <label className="form-row">Motivo del reverso
          <textarea className="input" rows={2} value={motivo} disabled={procesando} onChange={(e) => setMotivo(e.target.value)} />
        </label>
        <button className="btn btn-ghost" disabled={procesando} onClick={() => { setReverso(null); setMotivo(''); }}>Cancelar</button>{' '}
        <button className="btn btn-danger" disabled={procesando || !motivo.trim()} onClick={() => void confirmarReverso()}>Confirmar reverso</button>
      </div>}

      {(() => {
        const ficha: Array<[string, string]> = ([
          ['Nombre de búsqueda', producto.nombre_busqueda],
          ['Marca', producto.marca],
          ['Modelo', producto.modelo],
          ['N°', producto.numero],
          ['Serial', producto.serial],
          ['Código', producto.codigo],
          ['Ubicación', producto.ubicacion],
          ['Descripción', producto.descripcion],
        ] as Array<[string, string | null | undefined]>)
          .filter(([, v]) => (v ?? '').toString().trim())
          .map(([k, v]) => [k, String(v)] as [string, string]);
        if (!ficha.length) return null;
        return (
          <div className="card" style={{ padding: '.6rem .85rem', marginBottom: '.75rem', background: 'var(--bg-1)' }}>
            <div className="muted" style={{ fontSize: '.7rem', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: '.35rem' }}>
              Detalle del producto
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '.3rem .9rem' }}>
              {ficha.map(([k, v]) => (
                <div key={k} style={{ fontSize: '.82rem' }}>
                  <span className="muted">{k}: </span>
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {error && (
        <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}>
          <strong>Error:</strong> {error}
        </div>
      )}

      {loading ? (
        <CargaModulo tipo="tabla" etiqueta={"Cargando kardex…"} />
      ) : !movs.length ? (
        <div className="card" style={{ padding: '1.5rem' }}>
          <EmptyState message="Sin movimientos registrados todavía." icon="✨" />
        </div>
      ) : (
        <div className="timeline">
          {movs.map((m, i) => {
            const meta = TIPOS_MOVIMIENTO[m.tipo] ?? { label: m.tipo, icon: '◔', color: 'info' as const };
            const isIn = m.delta > 0;
            const isOut = m.delta < 0;
            const deltaTxt = isIn ? `+${num(m.delta)}` : isOut ? `−${num(Math.abs(m.delta))}` : '0';
            const deltaCol = isIn ? 'var(--success)' : isOut ? 'var(--danger)' : 'var(--text-muted)';
            const dotCls =
              meta.color === 'success' ? 'ok'
              : meta.color === 'warning' ? 'warn'
              : meta.color === 'danger' ? 'err'
              : 'info';

            return (
              <div className="tl-item" key={m.id}>
                <div className={`tl-dot ${dotCls}`} />
                <div className="tl-body">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '.5rem' }}>
                    <div className="tl-title">{meta.icon} {m.reverso_de_id ? 'Reverso' : meta.label}{m.revertido_en ? ' · revertido' : ''}</div>
                    <div className="mono" style={{ fontWeight: 700, fontSize: '.95rem', color: deltaCol }}>
                      {deltaTxt}
                    </div>
                  </div>
                  {m.detalle && (
                    <div style={{ fontSize: '.82rem', color: 'var(--text)', marginTop: '.15rem' }}>
                      {m.detalle}
                    </div>
                  )}
                  {m.destino && (
                    <div style={{ fontSize: '.78rem', color: 'var(--text-muted)', marginTop: '.15rem' }}>
                      Entregado a: <strong style={{ color: 'var(--text)' }}>{m.destino}</strong>
                      {m.fecha_entrega && <> · {date(m.fecha_entrega)}</>}
                    </div>
                  )}
                  {m.ref_codigo && (
                    <div style={{ fontSize: '.78rem', color: 'var(--text-muted)', marginTop: '.15rem' }}>
                      Ref: <span className="mono">{m.ref_codigo}</span>
                    </div>
                  )}
                  {(m.precio_unitario != null || m.costo_promedio != null) && (
                    <div className="mono" style={{ fontSize: '.78rem', color: 'var(--text-muted)', marginTop: '.15rem' }}>
                      {m.precio_unitario != null && <>Costo unit: <strong style={{ color: 'var(--text)' }}>{money(m.precio_unitario)}</strong></>}
                      {m.precio_unitario != null && m.costo_promedio != null && ' · '}
                      {m.costo_promedio != null && <>Costo base (PMP): <strong style={{ color: 'var(--primary-3)' }}>{money(m.costo_promedio)}</strong></>}
                    </div>
                  )}
                  {(() => {
                    const aj = ajustes.get(m.id);
                    if (!aj || aj.antes == null || aj.antes === aj.despues) return null;
                    const subio = aj.despues > aj.antes;
                    return (
                      <div className="mono" style={{ fontSize: '.78rem', marginTop: '.15rem', color: subio ? 'var(--danger)' : 'var(--success)' }}>
                        💱 Precio ajustado por recompra{aj.compra != null ? ` (compra a ${money(aj.compra)})` : ''}: {money(aj.antes)} → <strong>{money(aj.despues)}</strong> {subio ? '▲' : '▼'}
                      </div>
                    );
                  })()}
                  <div className="tl-meta">
                    {dateTime(m.at)} · por <Quien nombre={m.actor_name} correo={m.actor} vacio="—" />
                    {m.almacen && <> · <span className="badge" style={{ fontSize: '.62rem' }}>▣ {m.almacen === 'General' ? 'Inventario General' : m.almacen}</span></>} · saldo{' '}
                    <span className="mono">{num(m.stock_despues)}</span>
                  </div>
                  {i === 0 && puedeRevertir && !reverso && esMovimientoInventarioReversible(m) && (
                    <button className="btn btn-sm btn-ghost" onClick={() => setReverso(m)}>↶ Registrar reverso</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}

function MiniStat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="card" style={{ padding: '.55rem .75rem', margin: 0 }}>
      <div className="muted" style={{ fontSize: '.65rem', textTransform: 'uppercase' }}>{label}</div>
      <div className="mono" style={{ fontSize: '1.05rem', fontWeight: 700, color }}>{value}</div>
    </div>
  );
}
