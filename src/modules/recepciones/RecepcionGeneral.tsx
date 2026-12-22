import { CargaModulo } from '@/shared/ui/CargaModulo';
import { useEffect, useMemo, useState } from 'react';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { dateTime } from '@/shared/lib/format';
import { filtrarRecepcionesPorPeso, MostrarRecepcionesCero } from './MostrarRecepcionesCero';
import { tituloRecepcionGeneral } from './numeroRecepcion';
import {
  kgRecepcion,
  resumirProcedencias,
  totalesRecepcion,
  whatsappResumenRecepcion,
  type ResumenProcedencia,
} from './resumenGeneralRecepcion';
import {
  cierreTienePesosEnFoto,
  listCierres,
  reabrirCierre,
  type AnalisisRow,
  type BigbagRow,
  type CierreRecepcion,
  type HumedadFinalRow,
  type MineralLab,
  type RecepcionLab,
} from './recepciones.repository';

export function RecepcionWhatsapp({ texto, onClose }: { texto: string; onClose: () => void }) {
  return (
    <Modal title="Resumen por WhatsApp" size="md" onClose={onClose}>
      <CompartirWhatsapp texto={texto} />
    </Modal>
  );
}

function filasDeCierre(cierre: CierreRecepcion): ResumenProcedencia[] {
  const snap = (cierre.snapshot ?? {}) as Record<string, unknown>;
  const arr = <T,>(k: string): T[] => (Array.isArray(snap[k]) ? (snap[k] as T[]) : []);
  return resumirProcedencias(
    arr<RecepcionLab>('recepciones'),
    arr<AnalisisRow>('analisis'),
    arr<HumedadFinalRow>('humedad_final'),
    arr<MineralLab>('minerales'),
    [],
    arr<BigbagRow>('bigbags'),
  );
}

export function RecepcionGeneral({
  filas,
  numero,
  canWrite = false,
  actor = '',
  actorName = null,
  onReabierta,
  onClose,
}: {
  filas: ResumenProcedencia[];
  numero: number | null;
  canWrite?: boolean;
  actor?: string;
  actorName?: string | null;
  onReabierta?: () => void;
  onClose: () => void;
}) {
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [mostrarCeros, setMostrarCeros] = useState(false);
  const [cargandoCierres, setCargandoCierres] = useState(true);
  const [cierres, setCierres] = useState<CierreRecepcion[]>([]);
  const [cierreSelId, setCierreSelId] = useState<string>('');
  const [aReabrir, setAReabrir] = useState<CierreRecepcion | null>(null);
  const [motivoReabrir, setMotivoReabrir] = useState('');
  const [reabriendo, setReabriendo] = useState(false);

  const hayActivas = filas.some((f) => f.tieneDatos);

  useEffect(() => {
    let cancel = false;
    setCargandoCierres(true);
    listCierres()
      .then((cs) => {
        if (cancel) return;
        setCierres(cs);
        // Si la hoja en curso está vacía (recién cerrada), ofrecer el último cierre de una vez
        if (!hayActivas && cs.length > 0) {
          setCierreSelId(cs[0].id);
        }
      })
      .catch(() => { /* no crítico */ })
      .finally(() => { if (!cancel) setCargandoCierres(false); });
    return () => { cancel = true; };
  }, [hayActivas]);

  const cierreSel = useMemo(
    () => (cierreSelId ? cierres.find((c) => c.id === cierreSelId) ?? null : null),
    [cierres, cierreSelId],
  );

  const filasEfectivas = useMemo(
    () => (cierreSel ? filasDeCierre(cierreSel) : filas),
    [cierreSel, filas],
  );
  const numeroEfectivo = cierreSel ? cierreSel.numero : numero;

  const incluido = (f: ResumenProcedencia) => checks[f.nombre] ?? (f.tieneDatos || (mostrarCeros && f.recepciones.length > 0));
  const visibles = filasEfectivas.filter(incluido);
  const historial = filtrarRecepcionesPorPeso(
    visibles.flatMap((f) => f.recepciones.map((r) => ({ ...r, nombreProcedencia: f.nombre }))),
    mostrarCeros,
  ).sort((a, b) => b.fecha_hora.localeCompare(a.fecha_hora));
  const t = totalesRecepcion(visibles);
  const esperandoResumen = cargandoCierres && !hayActivas;
  const sinDatos = !visibles.some((f) => f.tieneDatos);

  async function verPdf() {
    try {
      const { descargarRecepcionGeneralPdf } = await import('./recepcionResumenPdf');
      await descargarRecepcionGeneralPdf(visibles);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el reporte', 'error');
    }
  }

  async function confirmarReapertura() {
    if (!aReabrir) return;
    const mot = motivoReabrir.trim();
    if (mot.length < 3) {
      toast('Debes indicar el motivo por el cual se vuelve a abrir la recepción.', 'warning');
      return;
    }
    setReabriendo(true);
    try {
      await reabrirCierre(aReabrir, { actor, actorName, motivo: mot });
      toast(`Recepción N° ${aReabrir.numero} reabierta (Motivo: ${mot}).`, 'success');
      setAReabrir(null);
      setMotivoReabrir('');
      setCierreSelId('');
      onReabierta?.();
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo reabrir la recepción.', 'error');
    } finally {
      setReabriendo(false);
    }
  }

  return (
    <Modal title="📥 Recepción General" size="xl" onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        {canWrite && cierreSel && (
          <button
            className="btn"
            style={{ background: 'var(--warning)', color: '#111', border: 'none', fontWeight: 700 }}
            onClick={() => { setMotivoReabrir(''); setAReabrir(cierreSel); }}
          >
            🔓 Reabrir N° {cierreSel.numero}
          </button>
        )}
        <button
          className="btn btn-ghost"
          disabled={esperandoResumen || sinDatos}
          onClick={() => setMensaje(whatsappResumenRecepcion(tituloRecepcionGeneral([numeroEfectivo]), visibles))}
        >
          💬 Resumen por WhatsApp
        </button>
        <button className="btn btn-primary" disabled={esperandoResumen || sinDatos} onClick={() => void verPdf()}>↓ PDF (vista previa)</button>
      </>
    }>
      {/* Selector de recepción: En curso vs Histórico de recepciones cerradas */}
      {cierres.length > 0 && (
        <div className="card" style={{ marginBottom: '.85rem', display: 'flex', flexWrap: 'wrap', gap: '.6rem', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '.85rem' }}>📚 Vista en General:</strong>
            <select
              className="input"
              style={{ minWidth: 260 }}
              value={cierreSelId}
              onChange={(e) => { setCierreSelId(e.target.value); setChecks({}); }}
            >
              <option value="">🟢 Recepción en curso (actual){numero ? ` · N° ${numero}` : ''}</option>
              {cierres.map((c) => (
                <option key={c.id} value={c.id}>
                  🔒 Cerrada · N° {c.numero} ({dateTime(c.fecha)})
                </option>
              ))}
            </select>
          </div>
          {cierreSel && (
            <span className="badge" style={{ background: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24' }}>
              Mostrando histórico cerrado · Recepción N° {cierreSel.numero}
            </span>
          )}
        </div>
      )}

      {esperandoResumen ? <CargaModulo tipo="tarjetas" etiqueta="Cargando resumen de la recepción cerrada…" /> : <>
      <details className="card" style={{ marginBottom: '1rem' }}>
        <summary style={{ cursor: 'pointer', fontWeight: 700, marginBottom: '.65rem' }}>
          Procedencias para mostrar <span className="badge">{visibles.length} de {filasEfectivas.length}</span>
        </summary>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', marginBottom: '.65rem' }}>
          <button className="btn btn-sm btn-ghost" onClick={() => setChecks({})}>Procedencias con datos</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setChecks(Object.fromEntries(filasEfectivas.map((f) => [f.nombre, true])))}>Marcar todas</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setChecks(Object.fromEntries(filasEfectivas.map((f) => [f.nombre, false])))}>Desmarcar todas</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '.55rem' }}>
          {filasEfectivas.map((f) => (
            <label key={f.nombre} style={{ display: 'flex', alignItems: 'center', gap: '.45rem' }}>
              <input type="checkbox" checked={incluido(f)} onChange={(e) => {
                const marcado = e.currentTarget.checked;
                setChecks((prev) => ({ ...prev, [f.nombre]: marcado }));
              }} />
              <span>{f.nombre}{!f.tieneDatos && <small className="muted"> · Sin datos</small>}</span>
            </label>
          ))}
        </div>
      </details>

      {visibles.length > 0 ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Procedencia</th><th className="num">Recepciones</th><th className="num">Recibido (kg)</th><th className="num">Neto húmedo (kg)</th><th className="num">Neto seco (kg)</th><th>Resumen</th></tr></thead>
            <tbody>
              {visibles.map((f) => (
                <tr key={f.nombre}>
                  <td>{f.nombre}</td><td className="num mono">{f.recepciones.length}</td>
                  <td className="num mono">{kgRecepcion(f.recibido)}</td><td className="num mono">{kgRecepcion(f.humedo)}</td><td className="num mono">{kgRecepcion(f.seco)}</td>
                  <td><button className="btn btn-sm btn-ghost" disabled={!f.tieneDatos} onClick={() => setMensaje(whatsappResumenRecepcion(`RECEPCIÓN DE CASITERITA${numeroEfectivo ? ` N.º ${numeroEfectivo}` : ''} · RESUMEN`, [f]))}>WhatsApp</button></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><th>Total seleccionado</th><th className="num">{t.cantidad}</th><th className="num">{kgRecepcion(t.recibido)}</th><th className="num">{kgRecepcion(t.humedo)}</th><th className="num">{kgRecepcion(t.seco)}</th><th /></tr></tfoot>
          </table>
        </div>
      ) : <p className="hint muted">Selecciona una procedencia o una recepción cerrada del histórico para ver el resumen.</p>}

      <section className="card" style={{ marginTop: '1rem' }}>
        <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
          <span>📜 Historial de las procedencias seleccionadas</span>
          <MostrarRecepcionesCero marcado={mostrarCeros} onChange={setMostrarCeros} />
        </div>
        {historial.length > 0 ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Ítem</th><th>Fecha y hora</th><th className="num">Peso (kg)</th><th>Procedencia</th></tr></thead>
              <tbody>
                {historial.map((r) => (
                  <tr key={r.id}>
                    <td className="mono">{r.item}</td><td>{dateTime(r.fecha_hora)}</td>
                    <td className="num mono">{kgRecepcion(Number(r.peso_kg))}</td><td>{r.nombreProcedencia}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th colSpan={2}>Total histórico · {historial.length} recepciones</th><th className="num">{kgRecepcion(historial.reduce((sum, r) => sum + Number(r.peso_kg), 0))}</th><th /></tr></tfoot>
            </table>
          </div>
        ) : <p className="hint muted">Sin recepciones en el historial.</p>}
      </section>

      </>}

      {/* Histórico global de recepciones cerradas */}
      {cargandoCierres ? <CargaModulo tipo="tabla" etiqueta="Cargando histórico de recepciones…" /> : cierres.length > 0 && (
        <section className="card" style={{ marginTop: '1rem' }}>
          <div className="card-title"><span>🔒 Histórico de recepciones cerradas ({cierres.length})</span></div>
          <div className="table-wrap">
            <table className="table" style={{ fontSize: '.84rem' }}>
              <thead><tr><th>N°</th><th>Fecha de cierre</th><th className="num">Recibido (kg)</th><th className="num">Neto seco (kg)</th><th>Nota</th><th></th></tr></thead>
              <tbody>
                {cierres.map((c) => {
                  const fs = filasDeCierre(c);
                  const tot = totalesRecepcion(fs);
                  return (
                    <tr key={c.id} style={c.id === cierreSelId ? { background: 'rgba(249,115,22,.1)' } : undefined}>
                      <td className="mono"><strong>N° {c.numero}</strong></td>
                      <td className="muted">{dateTime(c.fecha)}</td>
                      <td className="num mono">{kgRecepcion(tot.recibido)}</td>
                      <td className="num mono">{kgRecepcion(tot.seco)}</td>
                      <td className="muted">{c.observacion || '—'}</td>
                      <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                        <button className="btn btn-sm btn-ghost" onClick={() => { setCierreSelId(c.id); setChecks({}); }}>👁 Ver en General</button>
                        {canWrite && (
                          <button className="btn btn-sm btn-ghost" onClick={() => { setMotivoReabrir(''); setAReabrir(c); }}>🔓 Reabrir</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {mensaje && <RecepcionWhatsapp texto={mensaje} onClose={() => setMensaje(null)} />}

      {aReabrir && (
        <Modal
          title={`🔓 Reabrir Recepción N° ${aReabrir.numero}`}
          size="md"
          onClose={() => { if (!reabriendo) { setAReabrir(null); setMotivoReabrir(''); } }}
          footer={
            <>
              <button className="btn btn-ghost" disabled={reabriendo} onClick={() => { setAReabrir(null); setMotivoReabrir(''); }}>Cancelar</button>
              <button
                className="btn"
                style={{ background: 'var(--warning)', color: '#111', border: 'none', fontWeight: 700 }}
                disabled={reabriendo || motivoReabrir.trim().length < 3}
                onClick={() => void confirmarReapertura()}
              >
                {reabriendo ? 'Reabriendo…' : `🔓 Reabrir N° ${aReabrir.numero}`}
              </button>
            </>
          }
        >
          <p style={{ fontSize: '.86rem', marginTop: 0 }}>
            La <strong>Recepción N° {aReabrir.numero}</strong> volverá a estar abierta y editable en la hoja de trabajo (revirtiendo su ingreso al inventario si aplica).
          </p>
          {!cierreTienePesosEnFoto(aReabrir) && (
            <div className="card" style={{ borderColor: 'var(--warning)', marginBottom: '.65rem', fontSize: '.8rem' }}>
              ⚠️ Esta recepción se cerró con una versión anterior sin pesadas en la foto; deberás recargar los bigbags a mano si los necesitas.
            </div>
          )}
          <div className="form-row">
            <label>Motivo de reapertura <span style={{ color: 'var(--danger)' }}>*</span></label>
            <textarea
              className="input"
              rows={3}
              autoFocus
              value={motivoReabrir}
              onChange={(e) => setMotivoReabrir(e.target.value)}
              placeholder="Indica el motivo por el cual se reabre esta recepción…"
            />
          </div>
        </Modal>
      )}
    </Modal>
  );
}
