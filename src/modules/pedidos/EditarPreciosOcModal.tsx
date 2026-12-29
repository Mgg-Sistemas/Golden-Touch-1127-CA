import { baseIslrDeServicios } from '@/modules/retenciones/baseIslrServicios';
import { useEffect, useRef, useState } from 'react';
import { ivaDesdePorcentaje, porcentajeDesdeIva } from './impuestosOc';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { editarPreciosOrdenPorPagar } from './pedidos.repository';
import { getTasaHoy } from '@/modules/tesoreria/tasas.repository';
import {
  RETENCION_INFO, TIPOS_RETENCION, calcularRetencionesCompras, errorRetencionesCompras,
  pctTexto, uiInicialRetenciones, type CamposRetencionesCompras, type RetencionesUi, type TipoRetencion,
} from './retencionesCompras';
import type { ItemOrden, Orden, RetencionMomento } from '@/shared/lib/types';

/** Formato de monto local (mismo criterio que Tesorería). */
function monto(n: number | null | undefined, moneda: string): string {
  const v = Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return moneda === 'USD' ? `$ ${v}` : `${moneda} ${v}`;
}

/**
 * Editar precios y AGREGAR productos (hasta 3) a una OC ya «Confirmada pagar»
 * (`confirmada_metodo` u `oc_aprobada`) SIN devolverla a aprobación. El total a pagar
 * se recalcula por la diferencia y se sincroniza en Tesorería (que lee `total`). Se usa
 * tanto desde Compras/Pedidos como desde Tesorería.
 */
export function EditarPreciosOcModal({ orden: o, actor, onClose, onSaved }: {
  orden: Orden; actor: string; onClose: () => void; onSaved: () => Promise<void> | void;
}) {
  // El total que paga Tesorería está en divisa cuando el pago es en divisa; si no, en la
  // moneda de la OC. Se edita el precio que ALIMENTA ese total (precio_usd o precio).
  const enDivisa = !!o.pago_en_divisa;
  const moneda = enDivisa ? 'USD' : (o.total_moneda ?? 'USD');
  const priceKey: 'precio' | 'precio_usd' = enDivisa ? 'precio_usd' : 'precio';
  const [items, setItems] = useState<ItemOrden[]>(() => (o.items ?? []).map((i) => ({ ...i })));
  const [notaSp, setNotaSp] = useState(o.notas ?? '');
  const impuestosTocados = useRef(false);
  const retTocado = useRef(false);
  const [retencionMomento, setRetencionMomento] = useState<RetencionMomento | null>(o.retencion_momento ?? null);
  const [retUi, setRetUi] = useState<RetencionesUi>(() => uiInicialRetenciones(o as Orden & CamposRetencionesCompras));
  function setRetTipo(t: TipoRetencion, patch: Partial<RetencionesUi[TipoRetencion]>) {
    retTocado.current = true;
    setRetUi((prev) => ({ ...prev, [t]: { ...prev[t], ...patch } }));
  }
  const [tasaConv, setTasaConv] = useState('');
  const [tasaBcv, setTasaBcv] = useState(0);
  useEffect(() => {
    getTasaHoy().then((t) => {
      const v = Number(t.usd) || 0;
      if (v > 0) { setTasaBcv(v); setTasaConv((p) => p || String(v)); }
    }).catch(() => { /* sin tasa */ });
  }, []);
  function convertirPreciosPorTasa(dividir: boolean) {
    const r = Number(tasaConv.replace(',', '.')) || 0;
    if (r <= 0) { setError('Indica una tasa válida (Bs/$) para convertir los precios.'); return; }
    setItems((prev) => prev.map((it) => {
      const cur = Number(it[priceKey]) || 0;
      const nuevo = Math.round((dividir ? cur / r : cur * r) * 100) / 100;
      return { ...it, [priceKey]: nuevo };
    }));
    toast(`Precios ${dividir ? 'divididos entre' : 'multiplicados por'} la tasa ${r.toLocaleString('es-VE')}`, 'info');
  }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Los ítems ORIGINALES de la OC ocupan los primeros `origLen` índices; los que se
  // agreguen aquí quedan a partir de ahí y son totalmente editables (nombre, cant., precio).
  const origLen = (o.items ?? []).length;
  const MAX_NUEVOS = 3; // «solo 2 o 3 productos»
  const nuevos = Math.max(0, items.length - origLen);

  const idxComprar = items.map((it, i) => ({ it, i })).filter(({ it }) => it.comprar !== false);
  function setPrecio(i: number, v: string) {
    const n = Number(v);
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, [priceKey]: Number.isFinite(n) ? n : 0 } : it)));
  }
  function setNombre(i: number, v: string) {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, nombre: v } : it)));
  }
  function setCantidad(i: number, v: string) {
    const n = Number(v);
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, cantidad: Number.isFinite(n) && n > 0 ? n : 0 } : it)));
  }
  function agregarItem() {
    if (nuevos >= MAX_NUEVOS) return;
    setItems((prev) => [...prev, {
      sku: '', nombre: '', cantidad: 1, precio: 0, precio_usd: enDivisa ? 0 : null,
      comprar: true, marca: null, es_servicio: true,
    } as ItemOrden]);
  }
  function quitarItem(i: number) {
    setItems((prev) => prev.filter((_, idx) => idx !== i));
  }

  const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
  const baseNew = idxComprar.reduce((a, { it }) => a + Number(it.cantidad) * (Number(it[priceKey]) || 0), 0);
  const baseOld = (o.items ?? []).filter((i) => i.comprar !== false)
    .reduce((a, i) => a + Number(i.cantidad) * (Number(i[priceKey]) || 0), 0);

  // ── IVA / IGTF editables (10/09/2026) ──────────────────────────────────────
  // Antes esta pantalla solo tocaba precios y los impuestos quedaban congelados.
  // Cuando una OC quedaba con el impuesto equivocado —el caso OC-2026-0085, que
  // perdió el IVA de la oferta al elegir nota de entrega y conservó un IGTF
  // calculado sobre ese IVA— no había forma de arreglarla desde el sistema.
  const ivaPrev = o.iva_aplicado ? Math.max(0, Number(o.iva_monto) || 0) : 0;
  const igtfPrev = o.igtf_aplicado ? Math.max(0, Number(o.igtf_monto) || 0) : 0;
  // 05/11/2026: con precios que ya traen el IVA, el IVA no está sumado al total.
  const ivaIncl = !!o.iva_incluido;
  const basePrev = Math.max(0, r2((Number(o.total) || 0) - (ivaIncl ? 0 : ivaPrev) - igtfPrev));
  const baseNueva = Math.max(0, r2(basePrev + r2(baseNew - baseOld)));

  // Exentos (Art. 18 Ley del IVA)
  const baseExentaNueva = idxComprar
    .filter(({ it }) => !!it.exento)
    .reduce((a, { it }) => a + Number(it.cantidad) * (Number(it[priceKey]) || 0), 0);
  const baseGravadaNueva = Math.max(0, r2(baseNueva - baseExentaNueva));

  const [conIva, setConIva] = useState(!!o.iva_aplicado);
  const [ivaPct, setIvaPct] = useState(String(Number(o.iva_pct) > 0 ? o.iva_pct : 16));
  const [ivaMontoStr, setIvaMontoStr] = useState(ivaPrev > 0 ? String(ivaPrev) : '');
  const ivaManualRef = useRef(ivaPrev > 0);
  const [conIgtf, setConIgtf] = useState(!!o.igtf_aplicado);
  const [igtfPct, setIgtfPct] = useState(String(Number(o.igtf_pct) > 0 ? o.igtf_pct : 3));
  const [igtfMontoStr, setIgtfMontoStr] = useState(igtfPrev > 0 ? String(igtfPrev) : '');
  const igtfManualRef = useRef(igtfPrev > 0);

  // % ↔ monto sincronizados: mientras no se escriba el monto a mano, manda el %.
  const ivaPctNum = Math.max(0, Math.min(100, r2(Number(ivaPct) || 0)));
  useEffect(() => {
    if (ivaManualRef.current) return;
    const p = Number(ivaPct) || 0;
    setIvaMontoStr(p > 0 && baseGravadaNueva > 0 ? String(ivaDesdePorcentaje(baseGravadaNueva, p, ivaIncl)) : (p > 0 && baseExentaNueva > 0 && baseGravadaNueva === 0 ? '0' : ''));
  }, [ivaPct, baseGravadaNueva, baseExentaNueva]);
  const ivaMonto = conIva ? Math.max(0, r2(Number(ivaMontoStr) || 0)) : 0;
  // El IGTF se calcula sobre lo que realmente se paga: base + IVA.
  const ivaSuma = ivaIncl ? 0 : ivaMonto;
  const baseIgtf = r2(baseNueva + ivaSuma);
  const igtfPctNum = Math.max(0, Math.min(100, r2(Number(igtfPct) || 0)));
  useEffect(() => {
    if (igtfManualRef.current) return;
    const p = Number(igtfPct) || 0;
    setIgtfMontoStr(p > 0 && baseIgtf > 0 ? String(r2(baseIgtf * (p / 100))) : '');
  }, [igtfPct, baseIgtf]);
  const igtfMonto = conIgtf ? Math.max(0, r2(Number(igtfMontoStr) || 0)) : 0;

  function onIvaPct(v: string) { impuestosTocados.current = true; ivaManualRef.current = false; setConIva(true); setIvaPct(v); }
  function onIvaMonto(v: string) {
    impuestosTocados.current = true; ivaManualRef.current = true; setConIva(true); setIvaMontoStr(v);
    const m = Number(v) || 0;
    const baseCalc = baseGravadaNueva > 0 ? baseGravadaNueva : baseNueva;
    setIvaPct(m > 0 && baseCalc > 0 ? String(porcentajeDesdeIva(baseCalc, m, ivaIncl)) : '0');
  }
  function onIgtfPct(v: string) { impuestosTocados.current = true; igtfManualRef.current = false; setConIgtf(true); setIgtfPct(v); }
  function onIgtfMonto(v: string) {
    impuestosTocados.current = true; igtfManualRef.current = true; setConIgtf(true); setIgtfMontoStr(v);
    const m = Number(v) || 0;
    setIgtfPct(m > 0 && baseIgtf > 0 ? String(Math.round((m / baseIgtf) * 10000) / 100) : '0');
  }

  const totalNuevo = Math.max(0, r2(baseNueva + ivaSuma + igtfMonto));
  const baseIslr = baseIslrDeServicios({ tipo: o.tipo, items }, Math.max(0, baseNueva - (ivaIncl ? ivaMonto : 0)));
  const retenciones = calcularRetencionesCompras(retUi, {
    baseIslr,
    baseImponible: baseNueva,
    iva: ivaMonto,
    igtf: igtfMonto,
  });

  async function guardar() {
    setError(null);
    if (retTocado.current && retencionMomento) {
      const errRet = errorRetencionesCompras(totalNuevo, retenciones.total);
      if (errRet) { setError(errRet); return; }
    }
    const editaPrecios = impuestosTocados.current || JSON.stringify(items) !== JSON.stringify(o.items ?? []);
    const retPayload = (retTocado.current || (editaPrecios && !!retencionMomento && retenciones.total > 0))
      ? { retencionMomento, retenciones: retencionMomento ? retenciones : null }
      : undefined;
    if (!editaPrecios) {
      setSaving(true);
      try {
        const guardada = await editarPreciosOrdenPorPagar(o, null, actor, null, notaSp, retPayload);
        toast(guardada === o ? 'Sin cambios que guardar' : 'OC actualizada correctamente', guardada === o ? 'info' : 'success');
        await onSaved();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'No se pudo guardar');
        setSaving(false);
      }
      return;
    }
    // Los ítems agregados aquí deben tener nombre y cantidad válida.
    const nuevosInvalidos = items.slice(origLen).some((it) => !it.nombre.trim() || !(Number(it.cantidad) > 0));
    if (nuevosInvalidos) { setError('Completa nombre y cantidad (> 0) de los productos agregados.'); return; }
    if (idxComprar.some(({ it }) => !(Number(it.cantidad) > 0))) { setError('La cantidad de cada producto debe ser mayor que 0.'); return; }
    setSaving(true);
    try {
      const limpios = items.map((it) => ({
        ...(it.nombre ? { ...it, nombre: it.nombre.trim() } : it),
        exento: !!it.exento,
      }));
      await editarPreciosOrdenPorPagar(o, limpios, actor, {
        conIva, ivaPct: ivaPctNum, ivaMonto,
        conIgtf, igtfPct: igtfPctNum, igtfMonto,
      }, notaSp, retPayload);
      toast('OC actualizada · el total a pagar quedó sincronizado', 'success');
      await onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); setSaving(false); }
  }

  return (
    <Modal title={`✏️ Editar precios y cantidades · ${o.oc_codigo ?? o.codigo}`} size="lg" fullscreen onClose={() => !saving && onClose()} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="btn btn-primary" onClick={() => void guardar()} disabled={saving}>{saving ? 'Guardando…' : 'Guardar cambios'}</button>
      </>
    }>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}
      <p className="muted" style={{ marginTop: 0, fontSize: '.82rem' }}>
        Ajusta la <strong>cantidad</strong> y el <strong>precio unitario</strong> de cada ítem y, si hace falta, <strong>agrega productos</strong> (hasta {MAX_NUEVOS}). También puedes <strong>corregir el IVA y el IGTF</strong> aquí abajo. El <strong>total a pagar</strong> se recompone desde cero (base + IVA + IGTF), el cambio queda en la <strong>traza</strong> de la OC y se sincroniza solo en Tesorería.
      </p>
      <div className="form-row">
        <label htmlFor="oc-nota-sp">Nota de la SP</label>
        <textarea id="oc-nota-sp" className="input" rows={3} value={notaSp} onChange={(e) => setNotaSp(e.target.value)} disabled={saving} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem', flexWrap: 'wrap', marginBottom: '.6rem', padding: '.45rem .65rem', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-2)' }}>
        <span className="muted" style={{ fontSize: '.78rem', fontWeight: 600 }}>Tasa (Bs/$):</span>
        <input className="input mono" type="number" min={0} step="any" style={{ width: 115, padding: '.2rem .4rem', height: 'auto' }}
          value={tasaConv} onChange={(e) => setTasaConv(e.target.value)} placeholder="0,00" disabled={saving} />
        {tasaBcv > 0 && Number(tasaConv) !== tasaBcv && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setTasaConv(String(tasaBcv))} disabled={saving}>↻ Hoy ({tasaBcv.toLocaleString('es-VE')})</button>
        )}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => convertirPreciosPorTasa(true)} disabled={saving} title="Divide los precios actuales entre la tasa">Bs → $ (÷ tasa)</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => convertirPreciosPorTasa(false)} disabled={saving} title="Multiplica los precios actuales por la tasa">$ → Bs (× tasa)</button>
      </div>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.82rem' }}>
          <thead>
            <tr>
              <th>Producto</th>
              <th style={{ textAlign: 'center' }} title="Exento de IVA (Art. 18 Ley del IVA). No genera base gravada de IVA (0%)">Exento</th>
              <th className="num">Cant.</th>
              <th className="num">Precio unit. ({moneda})</th>
              <th className="num">Subtotal</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {idxComprar.map(({ it, i }) => {
              const esNuevo = i >= origLen;
              return (
              <tr key={i}>
                <td>
                  {esNuevo ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '.35rem' }}>
                      <span className="badge" style={{ background: 'var(--primary-3, #ff8a00)', color: '#000' }}>NUEVO</span>
                      <input className="input" style={{ minWidth: 160 }} placeholder="Nombre del producto"
                        value={it.nombre} onChange={(e) => setNombre(i, e.target.value)} />
                    </div>
                  ) : (
                    <>{it.nombre}{it.marca ? <span className="muted"> · {it.marca}</span> : ''}</>
                  )}
                </td>
                <td style={{ textAlign: 'center' }}>
                  <label style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }} title="Exento de IVA (Art. 18 Ley del IVA)">
                    <input
                      type="checkbox"
                      checked={!!it.exento}
                      onChange={(e) => {
                        const val = e.target.checked;
                        setItems((prev) => prev.map((item, idx) => (idx === i ? { ...item, exento: val } : item)));
                      }}
                      disabled={saving}
                    />
                  </label>
                </td>
                <td className="num">
                  <input className="input mono" type="number" min={0} step="any" style={{ width: 80, textAlign: 'right' }}
                    value={String(it.cantidad ?? 0)} onChange={(e) => setCantidad(i, e.target.value)} disabled={saving} />
                  {!esNuevo && Number(it.cantidad) !== Number(o.items?.[i]?.cantidad) && (
                    <div className="muted" style={{ fontSize: '.72rem' }}>antes {Number(o.items?.[i]?.cantidad)}</div>
                  )}
                </td>
                <td className="num">
                  <input className="input mono" type="number" min={0} step="any" style={{ width: 130, textAlign: 'right' }}
                    value={String(it[priceKey] ?? 0)} onChange={(e) => setPrecio(i, e.target.value)} />
                </td>
                <td className="num mono">{monto(Number(it.cantidad) * (Number(it[priceKey]) || 0), moneda)}</td>
                <td className="num">
                  {esNuevo && (
                    <button type="button" className="btn btn-ghost btn-sm" title="Quitar producto agregado"
                      onClick={() => quitarItem(i)} disabled={saving}>✕</button>
                  )}
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: '.5rem' }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={agregarItem} disabled={saving || nuevos >= MAX_NUEVOS}>
          ＋ Agregar producto {nuevos >= MAX_NUEVOS ? `(máx. ${MAX_NUEVOS})` : ''}
        </button>
      </div>
      {/* IVA / IGTF. Se editan aquí porque es donde se corrige el monto a pagar, y
          porque una OC con el impuesto mal puesto no tenía cómo arreglarse. */}
      <div className="card" style={{ marginTop: '.7rem', padding: '.6rem .75rem' }}>
        <div className="muted" style={{ fontSize: '.74rem', marginBottom: '.45rem' }}>
          IMPUESTOS · se recalculan sobre la base de {monto(baseNueva, moneda)}
          {baseExentaNueva > 0 && (
            <span style={{ color: 'var(--info, #0284c7)', marginLeft: '.4rem' }}>
              (Exento: {monto(baseExentaNueva, moneda)} · Base gravada: {monto(baseGravadaNueva, moneda)})
            </span>
          )}
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap', fontSize: '.84rem', marginBottom: '.4rem' }}>
          <input type="checkbox" checked={conIva} onChange={(e) => { impuestosTocados.current = true; setConIva(e.target.checked); }} disabled={saving} />
          <strong style={{ minWidth: 42 }}>IVA</strong>
          <input className="input mono" type="number" min={0} max={100} step="any" value={ivaPct}
            onChange={(e) => onIvaPct(e.target.value)} disabled={saving}
            title="Porcentaje de IVA (editable)"
            style={{ width: 62, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
          <span>%</span>
          <span className="muted">o</span>
          <input className="input mono" type="number" min={0} step="any" value={ivaMontoStr}
            onChange={(e) => onIvaMonto(e.target.value)} disabled={saving}
            title="Monto del IVA (se puede escribir a mano)" placeholder="0,00"
            style={{ width: 104, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
          <span className="mono muted">= {monto(ivaMonto, moneda)}{ivaIncl ? ' · incluido en los precios' : ''}</span>
        </label>
        {conIva && ivaPctNum !== 16 && ivaPctNum > 0 && (
          <div className="muted" style={{ fontSize: '.74rem', marginBottom: '.4rem' }}>
            ⚠ Estás aplicando {ivaPctNum.toLocaleString('es-VE', { maximumFractionDigits: 2 })}% en vez del 16% general.
          </div>
        )}

        <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap', fontSize: '.84rem' }}>
          <input type="checkbox" checked={conIgtf} onChange={(e) => { impuestosTocados.current = true; setConIgtf(e.target.checked); }} disabled={saving} />
          <strong style={{ minWidth: 42 }}>IGTF</strong>
          <input className="input mono" type="number" min={0} max={100} step="any" value={igtfPct}
            onChange={(e) => onIgtfPct(e.target.value)} disabled={saving}
            title="Porcentaje de IGTF (editable)"
            style={{ width: 62, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
          <span>%</span>
          <span className="muted">o</span>
          <input className="input mono" type="number" min={0} step="any" value={igtfMontoStr}
            onChange={(e) => onIgtfMonto(e.target.value)} disabled={saving}
            title="Monto del IGTF (se puede escribir a mano)" placeholder="0,00"
            style={{ width: 104, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
          <span className="mono muted">= {monto(igtfMonto, moneda)}</span>
        </label>
        {conIgtf && (
          <div className="muted" style={{ fontSize: '.74rem', marginTop: '.35rem' }}>
            El IGTF se calcula sobre {monto(baseIgtf, moneda)} (base{ivaSuma > 0 ? ' + IVA' : ''}), que es lo que de verdad se paga.
          </div>
        )}
      </div>

      {/* Retención: indicar si lleva o no retención (ANTES o DESPUÉS de pagar) */}
      <div className="card" style={{ marginTop: '.6rem', padding: '.6rem .75rem' }}>
        <div className="muted" style={{ fontSize: '.74rem', marginBottom: '.4rem' }}>RETENCIÓN · ¿lleva retención? (opcional)</div>
        <div style={{ display: 'grid', gap: '.35rem' }}>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '.5rem', cursor: 'pointer', fontSize: '.84rem' }}>
            <input type="radio" name="edit-ret-momento" checked={retencionMomento === 'antes_de_pagar'}
              onChange={() => { retTocado.current = true; setRetencionMomento('antes_de_pagar'); }} disabled={saving} />
            <span><strong>🔻 Retener ANTES de pagar</strong> → va primero a <strong>Retenciones</strong>. Tesorería paga el total menos la retención.</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '.5rem', cursor: 'pointer', fontSize: '.84rem' }}>
            <input type="radio" name="edit-ret-momento" checked={retencionMomento === 'despues_de_pagar'}
              onChange={() => { retTocado.current = true; setRetencionMomento('despues_de_pagar'); }} disabled={saving} />
            <span><strong>🔺 Retener DESPUÉS de pagar</strong> → Tesorería paga el total completo y luego pasa a <strong>Retenciones</strong>.</span>
          </label>
          {retencionMomento && (
            <button type="button" className="btn btn-sm btn-ghost" style={{ justifySelf: 'start' }}
              onClick={() => { retTocado.current = true; setRetencionMomento(null); }} disabled={saving}>
              ✕ Sin retención
            </button>
          )}
          {retencionMomento && (
            <div style={{ marginTop: '.35rem', border: '1px solid var(--border)', borderRadius: 8, padding: '.5rem .65rem', background: 'var(--bg-2)' }}>
              <div style={{ fontWeight: 700, fontSize: '.84rem', marginBottom: '.3rem' }}>¿Qué se retiene?</div>
              {TIPOS_RETENCION.filter((t) => t !== 'islr' || baseIslr > 0).map((t) => {
                const info = RETENCION_INFO[t];
                const u = retUi[t];
                const base = t === 'islr' ? baseIslr : t === 'iva' ? ivaMonto : t === 'igtf' ? igtfMonto : baseNueva;
                const l = retenciones[t];
                return (
                  <div key={t} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', alignItems: 'center', gap: '.45rem', padding: '.3rem 0', borderTop: '1px dashed var(--border)', opacity: u.activa ? 1 : 0.7 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '.4rem', cursor: 'pointer', fontSize: '.82rem', minWidth: 0 }}>
                      <input type="checkbox" checked={u.activa} onChange={(e) => setRetTipo(t, { activa: e.target.checked })} disabled={saving} />
                      <span><strong>{info.etiqueta}</strong> <span className="muted" style={{ fontSize: '.74rem' }}>· % {info.sobre} ({monto(base, moneda)})</span></span>
                    </label>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.25rem', justifyContent: 'flex-end' }}>
                      <input className="input mono" type="number" min={0} max={100} step="any"
                        value={u.manual ? String(l.pct) : u.pct}
                        onChange={(e) => setRetTipo(t, { pct: e.target.value, manual: false, activa: true })}
                        disabled={saving}
                        style={{ width: 58, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
                      <span>%</span>
                      <input className="input mono" type="number" min={0} step="any"
                        value={u.manual ? u.monto : (l.monto > 0 ? String(l.monto) : '')}
                        onChange={(e) => setRetTipo(t, { monto: e.target.value, manual: true, activa: true })}
                        placeholder="0,00" disabled={saving}
                        style={{ width: 92, textAlign: 'right', padding: '.15rem .3rem', height: 'auto' }} />
                      <span className="muted">{moneda}</span>
                    </span>
                  </div>
                );
              })}
              {retenciones.total > 0 && (
                <div style={{ marginTop: '.4rem', paddingTop: '.35rem', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', fontSize: '.82rem' }}>
                  <span className="muted">Total retenciones: <strong className="mono" style={{ color: 'var(--danger)' }}>− {monto(retenciones.total, moneda)}</strong></span>
                  {retencionMomento === 'antes_de_pagar' && (
                    <span>Neto a pagar: <strong className="mono" style={{ color: 'var(--success)' }}>{monto(Math.max(0, totalNuevo - retenciones.total), moneda)}</strong></span>
                  )}
                </div>
              )}
              {TIPOS_RETENCION.filter((t) => retenciones[t].monto > 0).length > 0 && (
                <div className="muted" style={{ fontSize: '.74rem', marginTop: '.25rem' }}>
                  {TIPOS_RETENCION.filter((t) => retenciones[t].monto > 0).map((t) => `${RETENCION_INFO[t].corta} ${pctTexto(retenciones[t].pct)}`).join(' · ')}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: '.6rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
        <div className="muted" style={{ fontSize: '.8rem' }}>
          Total actual: <strong className="mono">{monto(Number(o.total) || 0, moneda)}</strong>
          <br />
          <span className="mono">
            {monto(baseNueva, moneda)}
            {baseExentaNueva > 0 ? ` [exento ${monto(baseExentaNueva, moneda)}]` : ''}
            {ivaMonto > 0 ? (ivaIncl ? ` (IVA ${monto(ivaMonto, moneda)} incluido)` : ` + ${monto(ivaMonto, moneda)} IVA`) : ''}
            {igtfMonto > 0 ? ` + ${monto(igtfMonto, moneda)} IGTF` : ''}
          </span>
        </div>
        <div style={{ fontSize: '1.05rem' }}>Nuevo total a pagar: <strong className="mono" style={{ color: 'var(--primary-3, #ff8a00)' }}>{monto(totalNuevo, moneda)}</strong></div>
      </div>
    </Modal>
  );
}
