/* ============================================================
   Golden Touch · Administración · calculadora de parafiscales (FAOV)
   Alta guiada: elegís empresa, nº de trabajadores (→ factor 165/330/1000),
   la tasa de referencia (precargada con la BCV de mayor valor) y el período, y
   el total (factor × tasa, en Bs) se registra como un movimiento pendiente del
   histórico — listo para pagarse desde Tesorería.
   ============================================================ */
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { getTasaHoy } from '@/modules/tesoreria/tasas.repository';
import { tokenPeriodo, type Moneda } from './administracionCalculo';
import {
  calcularFaov,
  tierPorTrabajadores,
  FAOV_TIERS,
  PARAFISCALES_CATALOGO,
  type OrganismoParafiscalId,
  type PiezaParafiscalKey,
  type TierFaov,
} from './administracionParafiscal';
import type { AdminRepo, Empresa, OpcionRef } from './admin.repository';

const num2 = (n: number) => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ParafiscalModal({ repo, empresas, empresaClaveFija, categorias, onClose, onSaved }: {
  repo: AdminRepo; empresas: Empresa[]; empresaClaveFija: string | null; categorias: OpcionRef[]; onClose: () => void; onSaved: () => void;
}) {
  const activas = empresas.filter((e) => e.activa);
  const [empresaClave, setEmpresaClave] = useState(empresaClaveFija ?? activas[0]?.clave ?? '');
  const [organismoId, setOrganismoId] = useState<OrganismoParafiscalId>('faov');
  const [piezaKey, setPiezaKey] = useState<PiezaParafiscalKey>('planilla');
  const [trabajadores, setTrabajadores] = useState('');
  const [tasaRef, setTasaRef] = useState('');
  const [monedaRef, setMonedaRef] = useState('EUR');
  const [montoManual, setMontoManual] = useState('');
  const [monedaPago, setMonedaPago] = useState<Moneda>('Bs');
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [estadoPago, setEstado] = useState<'pendiente' | 'pagado'>('pendiente');
  const [guardando, setGuardando] = useState(false);

  const organismo = useMemo(
    () => PARAFISCALES_CATALOGO.find((o) => o.id === organismoId) ?? PARAFISCALES_CATALOGO[1],
    [organismoId],
  );
  const piezaSeleccionada = useMemo(
    () => organismo.piezas.find((p) => p.key === piezaKey) ?? organismo.piezas[0],
    [organismo, piezaKey],
  );
  const periodoCalc = useMemo(
    () => tokenPeriodo(fecha, organismo.periodicidad),
    [fecha, organismo.periodicidad],
  );

  // Precarga la tasa de referencia con la BCV de MAYOR valor (suele ser el EUR).
  useEffect(() => {
    getTasaHoy().then((t) => {
      const usd = Number(t?.usd) || 0;
      const eur = Number(t?.eur) || 0;
      const mayor = Math.max(usd, eur);
      if (mayor > 0) { setTasaRef(String(mayor)); setMonedaRef(eur >= usd ? 'EUR' : 'USD'); }
    }).catch(() => { /* sin tasa: la carga el usuario */ });
  }, []);

  // Los factores se ajustan en Configuracion; aqui solo se usan.
  const [tiers, setTiers] = useState<TierFaov[]>(FAOV_TIERS);
  useEffect(() => { repo.leerFactoresFaov().then(setTiers).catch(() => { /* quedan los vigentes */ }); }, [repo]);
  const tier = useMemo(() => tierPorTrabajadores(Number(trabajadores) || 0, tiers), [trabajadores, tiers]);
  const totalFaov = useMemo(() => calcularFaov(tier.factor, Number(tasaRef.replace(',', '.')) || 0), [tier, tasaRef]);
  const totalManual = useMemo(() => Math.round((Number(montoManual.replace(',', '.')) || 0) * 100) / 100, [montoManual]);
  const totalFinal = organismoId === 'faov' ? totalFaov : totalManual;

  const catParafiscal = useMemo(
    () => categorias.find((c) => c.nombre.toLowerCase().includes('parafiscal'))?.id ?? null,
    [categorias],
  );

  async function guardar() {
    if (!empresaClave) return toast('Elija una empresa.', 'error');
    const t = Number(tasaRef.replace(',', '.'));

    if (organismoId === 'faov') {
      if (!trabajadores.trim()) return toast('Indique el número de trabajadores.', 'error');
      if (!Number.isFinite(t) || t <= 0) return toast('Indique la tasa de referencia.', 'error');
    }
    if (totalFinal <= 0) return toast('El monto total debe ser mayor que 0.', 'error');

    setGuardando(true);
    try {
      const concepto = organismoId === 'faov'
        ? `FAOV (${piezaSeleccionada.label}) · ${tier.label} (factor ${tier.factor} × ${num2(t)} ${monedaRef})`
        : `${organismo.nombre} · ${organismo.periodicidadLabel} (${piezaSeleccionada.label} · ${periodoCalc})`;

      await repo.crearMovimiento({
        empresaClave, gastoFijoId: null,
        concepto,
        proveedorNombre: organismo.proveedorNombre, categoriaGastoId: catParafiscal,
        periodo: periodoCalc, fecha, monto: totalFinal,
        moneda: organismoId === 'faov' ? 'Bs' : monedaPago,
        tasaRef: Number.isFinite(t) && t > 0 ? t : null,
        estadoPago, origen: 'manual', servicioDirectoId: null,
      });
      toast(`Parafiscal (${organismo.nombre}) registrado.`, 'success');
      onSaved();
      onClose();
    } catch (e) {
      toast(`No se pudo registrar: ${e instanceof Error ? e.message : 'error'}`, 'error');
    } finally {
      setGuardando(false);
    }
    return undefined;
  }

  return (
    <Modal title={`⚖ Parafiscal · ${organismo.nombre}`} onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={guardando}>Cancelar</button>
        <button type="button" className="btn btn-primary" onClick={() => void guardar()} disabled={guardando}>{guardando ? 'Registrando…' : 'Registrar parafiscal'}</button>
      </>}>
      <p className="muted hint" style={{ marginTop: 0 }}>
        {organismoId === 'faov'
          ? <>BANAVIH / FAOV ({organismo.periodicidadLabel}) · Gaceta Extra 6.805, art. 98: <b>factor × tasa BCV de mayor valor</b>.</>
          : <>Registro parafiscal <b>{organismo.nombre}</b> · Periodicidad: <b>{organismo.periodicidadLabel}</b> (período <span className="mono">{periodoCalc}</span>).</>}
      </p>
      <div className="form-grid-2">
        <div className="form-row">
          <label htmlFor="pf-org">Organismo Parafiscal</label>
          <select
            id="pf-org"
            className="input"
            value={organismoId}
            onChange={(e) => {
              const id = e.target.value as OrganismoParafiscalId;
              setOrganismoId(id);
              const def = PARAFISCALES_CATALOGO.find((o) => o.id === id);
              if (def && !def.piezas.some((p) => p.key === piezaKey)) {
                setPiezaKey(def.piezas[0].key);
              }
            }}
          >
            {PARAFISCALES_CATALOGO.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nombre} ({o.periodicidadLabel})
              </option>
            ))}
          </select>
        </div>
        <div className="form-row">
          <label htmlFor="pf-pieza">Tipo de soporte / gestión</label>
          <select id="pf-pieza" className="input" value={piezaSeleccionada.key} onChange={(e) => setPiezaKey(e.target.value as PiezaParafiscalKey)}>
            {organismo.piezas.map((p) => (
              <option key={p.key} value={p.key}>{p.label}</option>
            ))}
          </select>
        </div>
        <div className="form-row">
          <label htmlFor="pf-empresa">Empresa</label>
          <select id="pf-empresa" className="input" value={empresaClave} onChange={(e) => setEmpresaClave(e.target.value)}>{activas.map((e) => <option key={e.id} value={e.clave}>{e.nombre}</option>)}</select>
        </div>
        <div className="form-row">
          <label htmlFor="pf-fecha">Fecha ({organismo.periodicidadLabel} · {periodoCalc})</label>
          <input id="pf-fecha" type="date" className="input" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </div>
        {organismoId === 'faov' ? (
          <>
            <div className="form-row">
              <label htmlFor="pf-trab">Trabajadores (nómina)</label>
              <input id="pf-trab" className="input" type="number" min="0" step="1" inputMode="numeric" value={trabajadores} onChange={(e) => setTrabajadores(e.target.value)} placeholder="0" autoFocus />
              <small className="muted">{tier.label} → factor <strong>{tier.factor}</strong></small>
            </div>
            <div className="form-row">
              <label htmlFor="pf-tasa">Tasa de referencia (BCV de mayor valor)</label>
              <div style={{ display: 'flex', gap: '.4rem' }}>
                <input id="pf-tasa" className="input" type="number" min="0" step="0.0001" inputMode="decimal" value={tasaRef} onChange={(e) => setTasaRef(e.target.value)} placeholder="0,00" style={{ flex: 1 }} />
                <select className="input" value={monedaRef} onChange={(e) => setMonedaRef(e.target.value)} style={{ maxWidth: 90 }}><option value="EUR">EUR</option><option value="USD">USD</option></select>
              </div>
            </div>
          </>
        ) : (
          <div className="form-row">
            <label htmlFor="pf-monto">Monto</label>
            <div style={{ display: 'flex', gap: '.4rem' }}>
              <input id="pf-monto" className="input" type="number" min="0" step="0.01" inputMode="decimal" value={montoManual} onChange={(e) => setMontoManual(e.target.value)} placeholder="0,00" style={{ flex: 1 }} autoFocus />
              <select className="input" value={monedaPago} onChange={(e) => setMonedaPago(e.target.value as Moneda)} style={{ maxWidth: 85 }}><option value="Bs">Bs</option><option value="USD">USD</option></select>
            </div>
          </div>
        )}
        <div className="form-row">
          <label htmlFor="pf-estado">Estado</label>
          <select id="pf-estado" className="input" value={estadoPago} onChange={(e) => setEstado(e.target.value as 'pendiente' | 'pagado')}><option value="pendiente">Pendiente</option><option value="pagado">Pagado</option></select>
        </div>
      </div>

      <div className="adm-kpi oro" style={{ marginTop: '.8rem' }}>
        <span className="adm-kpi-lbl">Total a pagar ({organismo.periodicidadLabel} · {periodoCalc})</span>
        <span className="adm-kpi-num">{organismoId === 'faov' || monedaPago === 'Bs' ? 'Bs ' : 'US$ '}{num2(totalFinal)}</span>
        <span className="adm-kpi-sub">
          {organismoId === 'faov'
            ? `${tier.factor} × ${tasaRef ? num2(Number(tasaRef.replace(',', '.')) || 0) : '—'} ${monedaRef}`
            : `${organismo.nombre} · ${piezaSeleccionada.label} · ${periodoCalc}`}
        </span>
      </div>
    </Modal>
  );
}
