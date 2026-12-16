import { useCallback, useEffect, useState } from 'react';
import type { TasaHoy } from '@/shared/lib/types';
import { getTasaHoy, getTasasMercado, bustTasasCache, refrescarBinanceSiVencido, refrescarTasasSiVencido, type TasasMercado } from './tasas.repository';
import { useRealtime } from '@/shared/lib/useRealtime';
import { HistorialTasasModal } from './HistorialTasasModal';

/** Tasa (Bs por unidad) con 2 decimales, es-VE. */
function r2(n: number | null | undefined): string {
  if (n == null) return '—';
  return Number(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Fecha corta con día de la semana DD MMM (es-VE, Caracas). */
function fechaCorta(iso: string | null): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('es-VE', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'America/Caracas' }).format(new Date(`${iso}T12:00:00`));
  } catch { return iso; }
}

/** Chip de tasas en el navbar: BCV (USD/EUR del día) + Binance (USDT/VES) y margen. Clic → Historial de Tasas. */
export function TasaChip() {
  const [tasa, setTasa] = useState<TasaHoy | null>(null);
  const [mercado, setMercado] = useState<TasasMercado | null>(null);
  const [open, setOpen] = useState(false);

  const cargar = useCallback(() => {
    let cancelled = false;
    getTasaHoy().then((t) => { if (!cancelled) setTasa(t); }).catch(() => { /* offline / sin desplegar */ });
    getTasasMercado().then((m) => { if (!cancelled) setMercado(m); }).catch(() => { /* sin función desplegada */ });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => cargar(), [cargar]);

  // Al montar, al volver a la pestaña y cada 15 min: mantiene Binance P2P al día
  // automáticamente sin esperar 11h ni recargar manualmente.
  useEffect(() => {
    const revisar = () => {
      void refrescarBinanceSiVencido(15)
        .then((actualizo) => { if (actualizo) { bustTasasCache(); cargar(); } })
        .catch(() => { /* sin función / offline */ });
    };
    revisar();
    void refrescarTasasSiVencido(4)
      .then(() => { bustTasasCache(); cargar(); })
      .catch(() => { /* sin función / offline */ });

    window.addEventListener('focus', revisar);
    const alActualizarTasas = () => { cargar(); };
    window.addEventListener('gt:tasas', alActualizarTasas);
    const id = setInterval(revisar, 15 * 60 * 1000);
    return () => {
      window.removeEventListener('focus', revisar);
      window.removeEventListener('gt:tasas', alActualizarTasas);
      clearInterval(id);
    };
  }, [cargar]);

  // En vivo: cuando entra una tasa nueva (BCV/Binance/COP), el chip se refresca
  // para no quedar mostrando un valor viejo respecto a la Vista de Tasas.
  useRealtime(['tasa_snapshot', 'tasa_cambio', 'config'], () => { bustTasasCache(); cargar(); });

  if (!tasa || tasa.usd == null) return null;

  // Margen de ahorro pagando a BCV respecto a Binance: (Binance − BCV) / Binance.
  const bin = mercado?.usdtVes ?? null;
  const bcv = mercado?.bcvUsd ?? tasa.usd;
  const margen = bin && bcv && bin > 0 ? ((bin - bcv) / bin) * 100 : null;

  return (
    <>
      <button
        type="button"
        className="tasa-chip"
        onClick={() => setOpen(true)}
        title={`Tasas (Bs por unidad) · BCV ${tasa.fecha ?? ''}${tasa.esBancario ? ` · Rige al ${tasa.diaNombre ?? 'martes'} (feriado bancario)` : ''}${bin ? ` · Binance Bs ${r2(bin)}` : ''} · clic para ver el historial`}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: '.5rem',
          background: 'transparent', border: '1px solid var(--border)', color: 'var(--text)',
          padding: '.35rem .6rem', borderRadius: 'var(--r-md)', cursor: 'pointer',
          fontSize: '.8rem', lineHeight: 1, whiteSpace: 'nowrap',
        }}
      >
        <span style={{ color: 'var(--brand, #ff8a00)', fontWeight: 700 }}>BCV</span>
        <span className="mono">$ {r2(tasa.usd)}</span>
        {tasa.eur != null && <span className="mono tasa-eur">€ {r2(tasa.eur)}</span>}
        {bin != null && (
          <span className="tasa-bin" style={{ display: 'inline-flex', alignItems: 'center', gap: '.5rem' }}>
            <span className="muted" style={{ opacity: 0.5 }}>·</span>
            <span style={{ color: '#f3ba2f', fontWeight: 700 }}>BIN</span>
            <span className="mono">Bs {r2(bin)}</span>
            {margen != null && (
              <span className="mono" style={{ color: '#16c784', fontWeight: 700 }} title="Margen de ahorro pagando a BCV respecto a Binance">
                ▼ {margen.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%
              </span>
            )}
          </span>
        )}
        <span className="muted tasa-fecha" style={{ fontSize: '.7rem', display: 'inline-flex', alignItems: 'center', gap: '.25rem' }}>
          {fechaCorta(tasa.fecha)}
          {tasa.fuente === 'manual' && <span style={{ opacity: 0.8 }}>(manual)</span>}
          {tasa.esBancario && (
            <span
              style={{
                color: '#f59e0b',
                background: 'rgba(245, 158, 11, 0.15)',
                padding: '1px 4px',
                borderRadius: '3px',
                fontWeight: 600,
                fontSize: '.68rem',
              }}
              title={`Feriado Bancario (${tasa.motivoBancario ?? 'Bancario'}): Tasa oficial efectiva para el próximo día hábil (${tasa.diaNombre ?? 'martes'} ${tasa.fecha})`}
            >
              🏛 Bancario
            </span>
          )}
        </span>
      </button>
      {open && <HistorialTasasModal tasaHoy={tasa} onClose={() => setOpen(false)} onRefreshed={setTasa} />}
    </>
  );
}
