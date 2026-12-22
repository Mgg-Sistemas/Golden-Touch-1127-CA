/* ============================================================
   Golden Touch · Cocina · Consulta de stock + reporte por WhatsApp (Teléfono)

   Permite al cocinero buscar y consultar la existencia actual de los
   artículos de Cocina, emitir un reporte por WhatsApp (del stock completo
   o de un solo artículo) y marcar diferencias para avisar al analista
   (pudiendo retirar la marca mientras siga pendiente).
   ============================================================ */
import { useMemo, useState, type FormEvent } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { EmptyState } from '@/shared/ui/EmptyState';
import { toast } from '@/shared/ui/Toast';
import { dateTime, num } from '@/shared/lib/format';
import { norm } from '@/shared/lib/texto';
import type { Producto } from '@/shared/lib/types';
import { esStockBajo, mensajeStockDiferencia, mensajeStockItem, mensajeStockTotal } from './mensajeStock';
import {
  reportarDiferenciaStock,
  retirarReporteStock,
  type ReporteStockDiferencia,
} from './reportesStock.repository';

export function StockMovilModal({
  viveres,
  reportesPendientes = [],
  actor,
  actorName,
  canWrite = false,
  onChanged,
  onClose,
}: {
  viveres: Producto[];
  reportesPendientes?: ReporteStockDiferencia[];
  actor: string;
  actorName?: string | null;
  canWrite?: boolean;
  onChanged?: () => void;
  onClose: () => void;
}) {
  const [buscar, setBuscar] = useState('');
  const [soloCriticos, setSoloCriticos] = useState(false);
  const [elegido, setElegido] = useState<Producto | null>(null);
  const [mostrarFormDif, setMostrarFormDif] = useState(false);
  const [cantidadReal, setCantidadReal] = useState('');
  const [notaDif, setNotaDif] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [retirando, setRetirando] = useState(false);
  const [reporteRecien, setReporteRecien] = useState<{
    productoId: string;
    cantidadReal: number | null;
    nota: string;
  } | null>(null);

  const pendientePorProd = useMemo(() => {
    const m = new Map<string, ReporteStockDiferencia>();
    for (const r of reportesPendientes) {
      if (!m.has(r.producto_id)) m.set(r.producto_id, r);
    }
    return m;
  }, [reportesPendientes]);

  const criticosCount = useMemo(
    () => viveres.filter((p) => (Number(p.stock) || 0) <= 0 || esStockBajo(p)).length,
    [viveres],
  );

  const lista = useMemo(() => {
    const q = norm(buscar).trim();
    return viveres.filter((p) => {
      if (soloCriticos && !((Number(p.stock) || 0) <= 0 || esStockBajo(p))) return false;
      if (!q) return true;
      return norm(`${p.nombre} ${p.sku} ${p.categoria ?? ''}`).includes(q);
    });
  }, [viveres, buscar, soloCriticos]);

  function abrirItem(p: Producto) {
    setElegido(p);
    setMostrarFormDif(false);
    setCantidadReal('');
    setNotaDif('');
    setReporteRecien(null);
  }

  async function enviarDiferencia(e: FormEvent, p: Producto) {
    e.preventDefault();
    const raw = cantidadReal.trim().replace(',', '.');
    let parsedReal: number | null = null;
    if (raw) {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) {
        toast('Ingrese una cantidad real válida (0 o mayor).', 'error');
        return;
      }
      parsedReal = n;
    }
    setEnviando(true);
    try {
      await reportarDiferenciaStock({
        producto: p,
        cantidadReal: parsedReal,
        nota: notaDif,
        actor,
        actorName,
      });
      setReporteRecien({ productoId: p.id, cantidadReal: parsedReal, nota: notaDif.trim() });
      setMostrarFormDif(false);
      toast('Aviso enviado al analista', 'success');
      onChanged?.();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'No se pudo enviar el aviso', 'error');
    } finally {
      setEnviando(false);
    }
  }

  async function retirarMarca(rep: ReporteStockDiferencia) {
    setRetirando(true);
    try {
      await retirarReporteStock(rep.id, actor);
      setReporteRecien(null);
      toast('Marca retirada · el reporte salió de pendientes', 'success');
      onChanged?.();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'No se pudo retirar la marca', 'error');
    } finally {
      setRetirando(false);
    }
  }

  if (elegido) {
    const stock = Number(elegido.stock) || 0;
    const min = Number(elegido.stock_min) || 0;
    const critico = stock <= 0 || esStockBajo(elegido);
    const repPendiente = pendientePorProd.get(elegido.id) ?? null;
    const puedeRetirar = !!repPendiente && (
      canWrite || (repPendiente.reportado_por ?? '').toLowerCase() === actor.toLowerCase()
    );
    const enviadoAhora = reporteRecien?.productoId === elegido.id ? reporteRecien : null;

    return (
      <Modal
        className="coc-modal"
        title={`📦 ${elegido.nombre}`}
        size="md"
        onClose={() => setElegido(null)}
        footer={
          <>
            <button type="button" className="btn btn-ghost btn-grande" onClick={() => setElegido(null)}>
              ↩ Volver al listado
            </button>
            <button type="button" className="btn btn-primary btn-grande" onClick={onClose}>
              Cerrar
            </button>
          </>
        }
      >
        <div className="coc-m-stats c2">
          <div className="coc-m-stat">
            <div className="coc-m-stat-lbl">Existencia en sistema</div>
            <div className="coc-m-stat-val" style={{ color: critico ? 'var(--danger)' : 'var(--success)' }}>
              {num(stock)} {elegido.unidad ?? ''}
            </div>
            <div className="coc-m-stat-sub">{elegido.sku}</div>
          </div>
          <div className="coc-m-stat">
            <div className="coc-m-stat-lbl">Mínimo configurado</div>
            <div className="coc-m-stat-val">{min > 0 ? `${num(min)} ${elegido.unidad ?? ''}` : '—'}</div>
            <div className="coc-m-stat-sub">{stock <= 0 ? 'Sin existencia' : esStockBajo(elegido) ? 'Bajo mínimo' : 'Disponible'}</div>
          </div>
        </div>

        <CompartirWhatsapp texto={mensajeStockItem(elegido)} />

        <div style={{ marginTop: '.85rem' }}>
          {enviadoAhora && (
            <div className="coc-m-callout ok">
              <strong>✓ Aviso enviado al analista.</strong> El artículo quedó marcado como pendiente de revisión.
              <div style={{ marginTop: '.55rem' }}>
                <CompartirWhatsapp
                  texto={mensajeStockDiferencia(elegido, {
                    cantidadReal: enviadoAhora.cantidadReal,
                    nota: enviadoAhora.nota,
                    reportadoPor: actorName ?? actor,
                  })}
                />
              </div>
            </div>
          )}

          {repPendiente && (
            <div className="coc-m-callout warn">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.6rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <div style={{ minWidth: 0 }}>
                  <strong>⚠ Diferencia marcada (pendiente)</strong>
                  <div className="muted" style={{ fontSize: '.76rem', marginTop: 2 }}>
                    {repPendiente.cantidad_real != null
                      ? `Real reportado: ${num(Number(repPendiente.cantidad_real))} ${elegido.unidad ?? ''} · `
                      : ''}
                    {repPendiente.reportado_por_nombre || repPendiente.reportado_por || 'Usuario'} · {dateTime(repPendiente.reportado_en)}
                  </div>
                  {repPendiente.nota && (
                    <div style={{ fontSize: '.78rem', marginTop: 3 }}>{repPendiente.nota}</div>
                  )}
                </div>
                {puedeRetirar && (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    disabled={retirando}
                    onClick={() => void retirarMarca(repPendiente)}
                  >
                    {retirando ? 'Retirando…' : '↩ Desmarcar'}
                  </button>
                )}
              </div>
              {!enviadoAhora && (
                <div style={{ marginTop: '.5rem' }}>
                  <CompartirWhatsapp
                    texto={mensajeStockDiferencia(elegido, {
                      cantidadReal: repPendiente.cantidad_real,
                      nota: repPendiente.nota,
                      reportadoPor: repPendiente.reportado_por_nombre ?? repPendiente.reportado_por,
                    })}
                  />
                </div>
              )}
            </div>
          )}

          {!repPendiente && !mostrarFormDif && !enviadoAhora && (
            <button
              type="button"
              className="btn btn-ghost btn-grande"
              style={{ width: '100%', borderColor: 'color-mix(in srgb, var(--warning) 45%, var(--border))', color: 'var(--warning)' }}
              onClick={() => setMostrarFormDif(true)}
            >
              ⚠ No coincide con lo real
            </button>
          )}

          {!repPendiente && mostrarFormDif && (
            <form
              className="coc-m-callout warn"
              onSubmit={(e) => void enviarDiferencia(e, elegido)}
              style={{ display: 'grid', gap: '.55rem' }}
            >
              <strong style={{ fontSize: '.85rem' }}>Reportar diferencia al analista</strong>
              <label style={{ display: 'grid', gap: '.25rem', fontSize: '.78rem' }}>
                <span>Existencia real observada ({elegido.unidad || 'und'}) · opcional</span>
                <input
                  className="input surt-input"
                  type="number"
                  step="any"
                  min="0"
                  inputMode="decimal"
                  value={cantidadReal}
                  onChange={(e) => setCantidadReal(e.target.value)}
                  placeholder={`Sistema indica ${num(stock)}`}
                />
              </label>
              <label style={{ display: 'grid', gap: '.25rem', fontSize: '.78rem' }}>
                <span>Observación · opcional</span>
                <input
                  className="input surt-input"
                  type="text"
                  maxLength={240}
                  value={notaDif}
                  onChange={(e) => setNotaDif(e.target.value)}
                  placeholder="Ej.: Solo quedan 2 bolsas abiertas en alacena"
                />
              </label>
              <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
                <button type="submit" className="btn btn-primary btn-grande" disabled={enviando}>
                  {enviando ? 'Enviando…' : 'Enviar aviso al analista'}
                </button>
                <button type="button" className="btn btn-ghost btn-grande" onClick={() => setMostrarFormDif(false)}>
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      className="coc-modal"
      title="📦 Stock de Cocina"
      size="md"
      onClose={onClose}
      footer={
        <button type="button" className="btn btn-primary btn-grande" onClick={onClose}>
          Cerrar
        </button>
      }
    >
      <div style={{ marginBottom: '.65rem' }}>
        <CompartirWhatsapp
          texto={mensajeStockTotal(lista, {
            titulo: soloCriticos ? 'Stock crítico · Cocina' : 'Stock actual · Cocina',
          })}
        />
      </div>

      <div className="coc-stock-tools">
        <input
          className="input surt-input"
          type="search"
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
          placeholder="🔍 Buscar artículo o código…"
        />
        <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${!soloCriticos ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setSoloCriticos(false)}
          >
            Todos ({viveres.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${soloCriticos ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setSoloCriticos(true)}
          >
            Bajos / 0 ({criticosCount})
          </button>
        </div>
      </div>

      {!lista.length ? (
        <EmptyState icon="📦" message="No hay artículos que coincidan con el filtro." />
      ) : (
        <div className="coc-stock-list">
          {lista.map((p) => {
            const stock = Number(p.stock) || 0;
            const sinStock = stock <= 0;
            const bajo = !sinStock && esStockBajo(p);
            const marcado = pendientePorProd.has(p.id);
            return (
              <button
                key={p.id}
                type="button"
                className="coc-stock-row"
                onClick={() => abrirItem(p)}
              >
                <span style={{ minWidth: 0, textAlign: 'left' }}>
                  <span className="coc-stock-name">
                    {p.nombre}{' '}
                    {marcado && (
                      <span className="coc-st coc-st-warn" style={{ fontSize: '.62rem', marginLeft: 4 }}>
                        ⚠ Reportado
                      </span>
                    )}
                  </span>
                  <span className="coc-stock-sku">{p.sku}</span>
                </span>
                <span className={`coc-stock-qty${sinStock ? ' danger' : bajo ? ' warn' : ''}`}>
                  {num(stock)} <small>{p.unidad ?? ''}</small>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
