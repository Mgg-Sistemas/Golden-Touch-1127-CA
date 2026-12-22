/* ============================================================
   Golden Touch · Cocina · Panel de economía y existencias del ciclo

   Usado por CocinaPage (ciclo activo) y MercadosHistoricoModal (ciclos cerrados).
   Todas las cuentas provienen de `mercadoPanel.ts` (pruebas en mercadoPanel.test.ts).
   ============================================================ */
import { Fragment, useMemo, useRef, useState } from 'react';
import { dateTime, money, num } from '@/shared/lib/format';
import type { Mercado, ResumenViver } from './cocinaMercado.repository';
import { esDescartado } from './mercadoDescarte';
import { diaCaracas } from './mercadoInicio';
import { Modal } from '@/shared/ui/Modal';
import {
  alternarVista, costoDelCiclo, desgloseCifra, ecuacionDelCiclo, explicarDiferencia, filasDisponible,
  vistaEncendida, type CifraCiclo, type InterruptorVista, type VistaMercado,
} from './mercadoPanel';

function cifra(v: number): string { return v === 0 ? '·' : num(v); }
function dmy(instante: string): string { const [y, m, d] = diaCaracas(instante).split('-'); return `${d}-${m}-${y}`; }

export interface ReferenciaCostoPrevio {
  numero: string | null;
  porPlato: number;
}

/* ───────── Economía del ciclo (1 KPI principal + 3 cifras + barra de flujo) ───────── */

export function EcuacionMercado({
  mercado,
  items,
  platos,
  consumoValor,
  ciclo,
  soloDif,
  onSoloDif,
  mercadoPrevio,
  onIrSeccion,
  sinCabecera = false,
}: {
  mercado: Mercado;
  items: ResumenViver[];
  platos: number | null;
  consumoValor: number;
  ciclo: { dia: number } | null;
  soloDif: boolean;
  onSoloDif: (activar: boolean) => void;
  mercadoPrevio?: ReferenciaCostoPrevio | null;
  onIrSeccion?: (tab: 'comidas' | 'existencias' | 'kardex') => void;
  sinCabecera?: boolean;
}) {
  const ec = useMemo(() => ecuacionDelCiclo(items), [items]);
  const costo = useMemo(() => costoDelCiclo(platos, consumoValor), [platos, consumoValor]);
  const abierto = mercado.estado === 'abierto';
  const [detalle, setDetalle] = useState<CifraCiclo | 'costo' | null>(null);

  const base = ec.disponible > 0 ? ec.disponible : 0;
  const pConsumo = base > 0 ? Math.min(100, (Math.max(0, ec.consumo) / base) * 100) : 0;
  const pMermas = base > 0 ? Math.min(100 - pConsumo, (Math.max(0, ec.mermas) / base) * 100) : 0;
  const pSaldo = base > 0 ? Math.max(0, Math.min(100 - pConsumo - pMermas, (Math.max(0, ec.queda) / base) * 100)) : 0;

  const deltaPrevio = useMemo(() => {
    if (!mercadoPrevio || costo.porPlato == null || mercadoPrevio.porPlato <= 0) return null;
    const diffPct = ((costo.porPlato - mercadoPrevio.porPlato) / mercadoPrevio.porPlato) * 100;
    return { diffPct, previo: mercadoPrevio.porPlato, numero: mercadoPrevio.numero };
  }, [mercadoPrevio, costo.porPlato]);

  return (
    <section className="coc-econ" aria-label="Resumen económico del ciclo">
      {!sinCabecera && (
        <div className="coc-kicker-row" style={{ marginBottom: '.7rem' }}>
          <strong style={{ fontSize: '.9rem' }}>Mercado {mercado.numero ?? ''}</strong>
          <span className="muted" style={{ fontSize: '.76rem' }} title={`Inicio: ${dateTime(mercado.inicio_at)}`}>
            {dmy(mercado.inicio_at)} → {mercado.cierre_at ? dmy(mercado.cierre_at) : 'en curso'}
            {!abierto && (esDescartado(mercado) ? ' · descartado' : ' · cerrado')}
            {abierto && ciclo && ` · día ${ciclo.dia} · cierre manual`}
          </span>
        </div>
      )}

      <div className="coc-econ-grid">
        {/* Métrica principal */}
        <button type="button" className="coc-econ-hero" onClick={() => setDetalle('costo')} title="Ver cálculo de costo por plato">
          <div className="coc-econ-eyebrow">
            <span>★ Costo por plato</span>
            {deltaPrevio && (
              <span className={`coc-st ${deltaPrevio.diffPct <= 0 ? 'coc-st-ok' : 'coc-st-warn'}`}>
                {deltaPrevio.diffPct <= 0 ? '↓' : '↑'} {num(Math.round(Math.abs(deltaPrevio.diffPct) * 10) / 10)}% vs. {deltaPrevio.numero ?? 'anterior'} ({money(deltaPrevio.previo)})
              </span>
            )}
          </div>
          <div className="coc-econ-val">
            {costo.porPlato != null ? money(costo.porPlato) : '—'}
          </div>
          <div className="coc-econ-sub">
            {costo.platos != null
              ? <>Sobre <strong>{num(costo.platos)}</strong> platos registrados{ciclo ? ` · ${ciclo.dia} días` : ''}</>
              : 'Sin platos registrados en este ciclo'}
          </div>
        </button>

        {/* Tres cifras secundarias sobrias */}
        <button type="button" className="coc-econ-stat" onClick={() => setDetalle('consumo')}>
          <div className="coc-econ-stat-lbl">Consumo servido</div>
          <div className="coc-econ-stat-val" style={{ color: 'var(--brand, #ff8a00)' }}>{money(costo.consumo)}</div>
          <div className="coc-econ-stat-sub">
            {num(ec.consumo)} und{base > 0 ? ` · ${num(Math.round(pConsumo * 10) / 10)}% disponible` : ''}
          </div>
        </button>

        <button type="button" className="coc-econ-stat" onClick={() => setDetalle('queda')}>
          <div className="coc-econ-stat-lbl">{abierto ? 'Saldo en inventario' : 'Saldo al cierre'}</div>
          <div className="coc-econ-stat-val" style={{ color: ec.queda <= 0 ? 'var(--danger)' : 'var(--success, #34d399)' }}>
            {num(ec.queda)}
          </div>
          <div className="coc-econ-stat-sub">
            und{base > 0 ? ` · ${num(Math.round(pSaldo * 10) / 10)}% disponible` : ''} · {abierto ? 'existencia actual' : 'trasladado al siguiente ciclo'}
          </div>
        </button>

        <button type="button" className="coc-econ-stat" onClick={() => setDetalle('mermas')}>
          <div className="coc-econ-stat-lbl">Mermas y salidas</div>
          <div className="coc-econ-stat-val" style={{ color: ec.mermas > 0 ? 'var(--danger)' : undefined }}>
            {num(ec.mermas)}
          </div>
          <div className="coc-econ-stat-sub">und · excluidas del costo por plato</div>
        </button>
      </div>

      {/* Distribución visual del ciclo + ecuación interactiva en una línea */}
      <div className="coc-flow-wrap">
        <div
          className="coc-flow-bar"
          role="img"
          aria-label={`Consumo ${Math.round(pConsumo)}%, mermas y salidas ${Math.round(pMermas)}%, saldo ${Math.round(pSaldo)}%`}
        >
          {pConsumo > 0 && (
            <div
              className="coc-flow-seg consumo"
              style={{ width: `${pConsumo}%` }}
              title={`Consumo: ${num(ec.consumo)} und (${num(Math.round(pConsumo * 10) / 10)}%)`}
              onClick={() => (onIrSeccion ? onIrSeccion('comidas') : setDetalle('consumo'))}
            />
          )}
          {pMermas > 0 && (
            <div
              className="coc-flow-seg mermas"
              style={{ width: `${pMermas}%` }}
              title={`Mermas y salidas: ${num(ec.mermas)} und (${num(Math.round(pMermas * 10) / 10)}%)`}
              onClick={() => (onIrSeccion ? onIrSeccion('kardex') : setDetalle('mermas'))}
            />
          )}
          {pSaldo > 0 && (
            <div
              className="coc-flow-seg saldo"
              style={{ width: `${pSaldo}%` }}
              title={`Saldo: ${num(ec.queda)} und (${num(Math.round(pSaldo * 10) / 10)}%)`}
              onClick={() => (onIrSeccion ? onIrSeccion('existencias') : setDetalle('queda'))}
            />
          )}
        </div>

        <div className="coc-eq-line">
          <button type="button" className="coc-eq-btn" onClick={() => setDetalle('saldoInicial')}>
            <strong className="mono">{num(ec.saldoInicial)}</strong> inicial
          </button>
          <span>+</span>
          <button type="button" className="coc-eq-btn" onClick={() => setDetalle('entradas')}>
            <strong className="mono">{num(ec.entradas)}</strong> entradas
          </button>
          <span>=</span>
          <button type="button" className="coc-eq-btn" onClick={() => setDetalle('disponible')}>
            <strong className="mono">{num(ec.disponible)}</strong> disponible
          </button>
          <span>−</span>
          <button type="button" className="coc-eq-btn" onClick={() => setDetalle('consumo')}>
            <span className="coc-eq-dot" style={{ background: 'var(--brand, #ff8a00)' }} />
            <strong className="mono">{num(ec.consumo)}</strong> consumo
          </button>
          <span>−</span>
          <button type="button" className="coc-eq-btn" onClick={() => setDetalle('mermas')}>
            <span className="coc-eq-dot" style={{ background: 'var(--danger, #f87171)' }} />
            <strong className="mono">{num(ec.mermas)}</strong> mermas
          </button>
          <span>→</span>
          <button type="button" className="coc-eq-btn" onClick={() => setDetalle('queda')}>
            <span className="coc-eq-dot" style={{ background: 'var(--success, #34d399)' }} />
            <strong className="mono">{num(ec.queda)}</strong> {abierto ? 'saldo' : 'saldo final'}
          </button>
        </div>
      </div>

      {ec.viveresConDiferencia > 0 && (
        <div
          className="coc-m-callout warn"
          style={{ marginTop: '.75rem', marginBottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.6rem', flexWrap: 'wrap' }}
        >
          <span>
            ⚠ Saldo calculado: <strong className="mono">{num(ec.cuenta)}</strong>
            {ec.diferencia !== 0 && (
              <>
                {' · diferencia '}
                <strong className="mono" style={{ color: ec.diferencia < 0 ? 'var(--danger)' : 'var(--warning)' }}>
                  {ec.diferencia > 0 ? '+' : ''}{num(ec.diferencia)}
                </strong>
              </>
            )}
            {' · '}{ec.viveresConDiferencia} {ec.viveresConDiferencia === 1 ? 'artículo requiere revisión' : 'artículos requieren revisión'}
          </span>
          <button type="button" className={`btn btn-sm ${soloDif ? 'btn-primary' : 'btn-ghost'}`} onClick={() => onSoloDif(!soloDif)}>
            {soloDif ? '↩ Mostrar todos' : 'Ver diferencias'}
          </button>
        </div>
      )}

      {detalle && (
        <DetalleCifraModal cual={detalle} items={items} ec={ec} costo={costo} abierto={abierto} onClose={() => setDetalle(null)} />
      )}
    </section>
  );
}

/* ───────── Modal estructurado de desglose de cifra ───────── */

const EXPLICA: Record<CifraCiclo, { titulo: string; que: string; como: string }> = {
  saldoInicial: {
    titulo: 'Saldo inicial',
    que: 'Existencia registrada al iniciar este ciclo, trasladada desde el cierre anterior.',
    como: 'Los movimientos previos al inicio del ciclo están incluidos dentro de este saldo.',
  },
  entradas: {
    titulo: 'Entradas del ciclo',
    que: 'Total de unidades ingresadas a Inventario General durante este ciclo.',
    como: 'Incluye recepciones de órdenes de compra, compras directas y entradas manuales.',
  },
  disponible: {
    titulo: 'Total disponible',
    que: 'Cantidad máxima disponible para consumo dentro del ciclo.',
    como: 'Se obtiene sumando el saldo inicial más las entradas registradas en el período.',
  },
  consumo: {
    titulo: 'Consumo servido',
    que: 'Unidades descontadas en desayunos, almuerzos y cenas del ciclo.',
    como: 'Es el único componente que integra el cálculo del costo por plato.',
  },
  mermas: {
    titulo: 'Mermas y salidas',
    que: 'Disminuciones de inventario distintas al consumo de comidas: daños, ajustes negativos y traslados.',
    como: 'Se registran por separado para no alterar el costo por plato.',
  },
  queda: {
    titulo: 'Saldo en inventario',
    que: 'Existencia actual registrada en Inventario General.',
    como: 'Corresponde al stock real del sistema. Si difiere del saldo calculado, el panel identifica los artículos afectados.',
  },
};

function DetalleCifraModal({ cual, items, ec, costo, abierto, onClose }: {
  cual: CifraCiclo | 'costo';
  items: ResumenViver[];
  ec: ReturnType<typeof ecuacionDelCiclo>;
  costo: ReturnType<typeof costoDelCiclo>;
  abierto: boolean;
  onClose: () => void;
}) {
  const filas = useMemo(() => (cual === 'costo' ? [] : desgloseCifra(items, cual)), [cual, items]);
  const total = useMemo(() => filas.reduce((a, f) => a + f.valor, 0), [filas]);

  if (cual === 'costo') {
    return (
      <Modal title="💲 Cálculo de costo por plato" size="md" onClose={onClose}>
        <div className="coc-m-stats c3">
          <div className="coc-m-stat">
            <div className="coc-m-stat-lbl">Consumo servido</div>
            <div className="coc-m-stat-val" style={{ color: 'var(--brand, #ff8a00)' }}>{money(costo.consumo)}</div>
            <div className="coc-m-stat-sub">costo de artículos servidos</div>
          </div>
          <div className="coc-m-stat">
            <div className="coc-m-stat-lbl">Platos servidos</div>
            <div className="coc-m-stat-val">{costo.platos != null ? num(costo.platos) : '—'}</div>
            <div className="coc-m-stat-sub">raciones registradas</div>
          </div>
          <div className="coc-m-stat" style={{ borderColor: 'var(--brand, #ff8a00)' }}>
            <div className="coc-m-stat-lbl">Costo por plato</div>
            <div className="coc-m-stat-val" style={{ color: 'var(--success, #34d399)' }}>
              {costo.porPlato != null ? money(costo.porPlato) : '—'}
            </div>
            <div className="coc-m-stat-sub">consumo ÷ platos</div>
          </div>
        </div>
        <div className="coc-m-callout info" style={{ marginBottom: 0 }}>
          Las <strong>mermas y salidas de inventario</strong> se registran por separado y no afectan el costo por plato.
          {costo.platos == null && ' Este ciclo no posee registro de platos por ser anterior a esa función.'}
        </div>
      </Modal>
    );
  }

  const x = EXPLICA[cual];
  const titulo = cual === 'queda' && !abierto ? 'Saldo al cierre' : x.titulo;
  return (
    <Modal title={`🧮 ${titulo}`} size="lg" onClose={onClose}>
      <div className="coc-m-stats c2">
        <div className="coc-m-stat">
          <div className="coc-m-stat-lbl">Total del ciclo</div>
          <div className="coc-m-stat-val">{num(ec[cual])}</div>
          <div className="coc-m-stat-sub">unidades acumuladas</div>
        </div>
        <div className="coc-m-stat">
          <div className="coc-m-stat-lbl">Artículos incluidos</div>
          <div className="coc-m-stat-val">{num(filas.length)}</div>
          <div className="coc-m-stat-sub">con saldo en este concepto</div>
        </div>
      </div>

      <div className="coc-m-callout info">
        <strong>{x.que}</strong> {x.como}
      </div>

      {filas.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>No existen artículos con movimiento en este concepto.</p>
      ) : (
        <div className="table-wrap" style={{ maxHeight: 360, overflow: 'auto' }}>
          <table className="table" style={{ fontSize: '.84rem' }}>
            <thead>
              <tr>
                <th>Artículo</th>
                <th style={{ textAlign: 'right' }}>Cantidad</th>
                <th style={{ textAlign: 'right' }}>Participación</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((r) => (
                <tr key={r.producto_id}>
                  <td>{r.nombre} {r.unidad && <span className="muted">· {r.unidad}</span>}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{num(r.valor)}</td>
                  <td className="mono muted" style={{ textAlign: 'right' }}>
                    {total > 0 ? `${num(Math.round((r.valor / total) * 1000) / 10)} %` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

/* ───────── Selector de vistas (compatibilidad) ───────── */

const INTERRUPTORES: { vista: InterruptorVista; icono: string; titulo: string; que: string }[] = [
  { vista: 'disponible', icono: '📋', titulo: 'Existencias', que: 'Saldo y conciliación por artículo' },
  { vista: 'movimientos', icono: '🧾', titulo: 'Movimientos', que: 'Entradas, salidas, consumos y mermas' },
  { vista: 'distribucion', icono: '📊', titulo: 'Sugerencia de compra', que: 'Consumo diario y nivel de reposición' },
];

export function SelectorVista({ vista, onElegir }: { vista: VistaMercado; onElegir: (v: VistaMercado) => void }) {
  const previa = useRef<VistaMercado>(vista === 'distribucion' ? 'disponible' : vista);
  if (vista !== 'distribucion') previa.current = vista;

  return (
    <div className="coc-vistas" role="group" aria-label="Vistas del mercado">
      {INTERRUPTORES.map((it) => {
        const on = vistaEncendida(vista, it.vista);
        const ultimo = on && it.vista !== 'distribucion' && alternarVista(vista, it.vista, previa.current) === vista;
        return (
          <button
            key={it.vista}
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={`${it.titulo}: ${it.que}`}
            className={`coc-vista${on ? ' on' : ''}${ultimo ? ' ultimo' : ''}`}
            onClick={() => onElegir(alternarVista(vista, it.vista, previa.current))}
          >
            <span className="coc-vista-txt">
              <span className="coc-vista-titulo">{it.icono} {it.titulo}</span>
              <span className="coc-vista-que">{it.que}</span>
            </span>
            <span className="coc-sw" aria-hidden="true"><span className="coc-sw-bola" /></span>
          </button>
        );
      })}
    </div>
  );
}

/* ───────── Tabla de existencias y conciliación ───────── */

const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function TablaDisponible({ items, soloDif, onSoloDif, onElegir, alCierre = false, maxHeight = 460 }: {
  items: ResumenViver[];
  soloDif: boolean;
  onSoloDif: (activar: boolean) => void;
  onElegir?: (r: ResumenViver) => void;
  alCierre?: boolean;
  maxHeight?: number | string;
}) {
  const [verSinMov, setVerSinMov] = useState(false);
  const [busca, setBusca] = useState('');
  const q = sinTildes(busca.trim());
  const { filas: todas, quietosOcultables, difPorProducto } = useMemo(
    () => filasDisponible(items, { verQuietos: verSinMov || !!q, soloDif }),
    [items, verSinMov, soloDif, q],
  );
  const filas = useMemo(
    () => (q ? todas.filter((r) => sinTildes(`${r.nombre} ${r.sku ?? ''}`).includes(q)) : todas),
    [todas, q],
  );

  return (
    <div className="card" style={{ marginBottom: '.9rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap', marginBottom: '.65rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
          <strong style={{ fontSize: '.9rem' }}>Existencias y conciliación con Inventario</strong>
          <span className="coc-st coc-st-muted">
            {filas.length} de {items.length} artículos
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
          <input
            id="coc-disponible-buscar"
            className="input"
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="🔍 Buscar artículo o código…"
            aria-label="Buscar artículo"
            autoComplete="off"
            style={{ width: 240, maxWidth: '100%' }}
          />
          {!soloDif && !q && quietosOcultables > 0 && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setVerSinMov((v) => !v)}>
              {verSinMov ? 'Ocultar sin movimiento' : `Mostrar sin movimiento (${quietosOcultables})`}
            </button>
          )}
        </div>
      </div>

      {soloDif && (
        <div
          className="coc-m-callout warn"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', flexWrap: 'wrap', marginBottom: '.65rem' }}
        >
          <span>Mostrando únicamente los <strong>{filas.length}</strong> artículos con diferencia de saldo (de {items.length}).</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => onSoloDif(false)}>↩ Mostrar todos</button>
        </div>
      )}

      {!filas.length ? (
        <p className="muted" style={{ margin: 0 }}>
          {q
            ? `No hay artículos que coincidan con «${busca.trim()}».`
            : soloDif
              ? 'No existen diferencias de saldo: el saldo calculado coincide con Inventario General.'
              : items.length
                ? 'No hay artículos con movimiento en este ciclo.'
                : 'No existen artículos registrados en este ciclo.'}
        </p>
      ) : (
        <div className="table-wrap" style={{ maxHeight, overflowY: 'auto' }}>
          <table className="table" style={{ fontSize: '.83rem' }}>
            <thead>
              <tr>
                <th>Artículo</th>
                <th style={{ textAlign: 'right' }}>Inicial</th>
                <th style={{ textAlign: 'right' }}>+ Entradas</th>
                <th style={{ textAlign: 'right' }}>Disponible</th>
                <th style={{ textAlign: 'right' }}>− Consumo</th>
                <th style={{ textAlign: 'right' }} title="Bajas por daño, salidas manuales, ajustes negativos o traslados">− Mermas</th>
                <th style={{ textAlign: 'right' }}>{alCierre ? 'Saldo al cierre' : 'Saldo inv.'}</th>
                <th>Conciliación</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((r) => {
                const dif = difPorProducto.get(r.producto_id);
                const unidad = r.unidad ?? '';
                const pct = r.disponible > 0 ? Math.max(0, Math.min(100, (r.queda / r.disponible) * 100)) : 0;
                const fill = pct <= 15 ? 'var(--danger, #f87171)' : pct <= 35 ? 'var(--warning, #f59e0b)' : 'var(--success, #34d399)';
                return (
                  <Fragment key={r.producto_id}>
                    <tr
                      className={onElegir ? 'row-selectable' : undefined}
                      style={{ cursor: onElegir ? 'pointer' : undefined, ...(dif ? { borderLeft: '3px solid var(--warning)' } : {}) }}
                      onClick={onElegir ? () => onElegir(r) : undefined}
                      onKeyDown={onElegir ? (e) => { if (e.key === 'Enter') onElegir(r); } : undefined}
                      tabIndex={onElegir ? 0 : undefined}
                      title={onElegir ? 'Ver balance y movimientos del artículo' : undefined}
                    >
                      <td>
                        <strong>{r.nombre}</strong>
                        <div className="muted mono" style={{ fontSize: '.7rem' }}>
                          {r.sku}{unidad ? ` · ${unidad}` : ''}
                        </div>
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>{cifra(r.saldo_inicial)}</td>
                      <td className="mono" style={{ textAlign: 'right', color: r.entradas ? 'var(--success, #34d399)' : undefined }}>
                        {r.entradas ? `+${num(r.entradas)}` : '·'}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{cifra(r.disponible)}</td>
                      <td className="mono" style={{ textAlign: 'right', color: r.consumo ? 'var(--brand, #ff8a00)' : undefined }}>
                        {r.consumo ? `−${num(r.consumo)}` : '·'}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', color: r.mermas ? 'var(--danger, #f87171)' : undefined }}>
                        {r.mermas ? `−${num(r.mermas)}` : '·'}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <span className="coc-lvl-wrap">
                          <span className="mono" style={{ fontWeight: 800, color: r.queda <= 0 ? 'var(--danger)' : undefined }}>
                            {num(r.queda)}
                          </span>
                          {r.disponible > 0 && (
                            <span className="coc-lvl-track" title={`${Math.round(pct)}% respecto al disponible`}>
                              <span className="coc-lvl-fill" style={{ width: `${pct}%`, background: fill }} />
                            </span>
                          )}
                        </span>
                      </td>
                      <td>
                        {dif ? (
                          <span className="coc-st coc-st-danger">
                            Dif. {dif.diferencia > 0 ? '+' : ''}{num(dif.diferencia)}
                          </span>
                        ) : (
                          <span className="coc-st coc-st-ok">✓ Conciliado</span>
                        )}
                      </td>
                    </tr>
                    {dif && (
                      <tr style={{ borderLeft: '3px solid var(--warning)' }}>
                        <td colSpan={8} style={{ paddingTop: 0, fontSize: '.75rem' }}>
                          <span style={{ color: 'var(--warning)' }}>
                            Saldo calculado: <strong className="mono">{num(dif.cuenta)}</strong>
                          </span>
                          {' · diferencia: '}
                          <strong className="mono">{dif.diferencia > 0 ? '+' : ''}{num(dif.diferencia)}</strong>
                          {unidad ? ` ${unidad.toLowerCase()}` : ''}
                          <span className="dim" style={{ display: 'block', marginTop: '.1rem' }}>↳ {explicarDiferencia(dif.diferencia)}</span>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
