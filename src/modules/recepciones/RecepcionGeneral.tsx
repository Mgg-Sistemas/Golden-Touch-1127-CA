import { useState } from 'react';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { dateTime } from '@/shared/lib/format';
import { filtrarRecepcionesPorPeso, MostrarRecepcionesCero } from './MostrarRecepcionesCero';
import { tituloRecepcionGeneral } from './numeroRecepcion';
import { kgRecepcion, totalesRecepcion, whatsappResumenRecepcion, type ResumenProcedencia } from './resumenGeneralRecepcion';

export function RecepcionWhatsapp({ texto, onClose }: { texto: string; onClose: () => void }) {
  return (
    <Modal title="Resumen por WhatsApp" size="md" onClose={onClose}>
      <CompartirWhatsapp texto={texto} />
    </Modal>
  );
}

export function RecepcionGeneral({ filas, numero, onClose }: { filas: ResumenProcedencia[]; numero: number | null; onClose: () => void }) {
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [mostrarCeros, setMostrarCeros] = useState(false);
  const incluido = (f: ResumenProcedencia) => checks[f.nombre] ?? (f.tieneDatos || (mostrarCeros && f.recepciones.length > 0));
  const visibles = filas.filter(incluido);
  const historial = filtrarRecepcionesPorPeso(
    visibles.flatMap((f) => f.recepciones.map((r) => ({ ...r, nombreProcedencia: f.nombre }))),
    mostrarCeros,
  ).sort((a, b) => b.fecha_hora.localeCompare(a.fecha_hora));
  const t = totalesRecepcion(visibles);
  const sinDatos = !visibles.some((f) => f.tieneDatos);
  async function verPdf() {
    try {
      const { descargarRecepcionGeneralPdf } = await import('./recepcionResumenPdf');
      await descargarRecepcionGeneralPdf(visibles);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el reporte', 'error');
    }
  }
  return (
    <Modal title="📥 Recepción General" size="xl" onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        <button className="btn btn-ghost" disabled={sinDatos} onClick={() => setMensaje(whatsappResumenRecepcion(tituloRecepcionGeneral([numero]), visibles))}>💬 Resumen por WhatsApp</button>
        <button className="btn btn-primary" disabled={sinDatos} onClick={() => void verPdf()}>↓ PDF (vista previa)</button>
      </>
    }>
      <details className="card" style={{ marginBottom: '1rem' }}>
        <summary style={{ cursor: 'pointer', fontWeight: 700, marginBottom: '.65rem' }}>
          Procedencias para mostrar <span className="badge">{visibles.length} de {filas.length}</span>
        </summary>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', marginBottom: '.65rem' }}>
          <button className="btn btn-sm btn-ghost" onClick={() => setChecks({})}>Procedencias con datos</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setChecks(Object.fromEntries(filas.map((f) => [f.nombre, true])))}>Marcar todas</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setChecks(Object.fromEntries(filas.map((f) => [f.nombre, false])))}>Desmarcar todas</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '.55rem' }}>
          {filas.map((f) => (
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
                  <td><button className="btn btn-sm btn-ghost" disabled={!f.tieneDatos} onClick={() => setMensaje(whatsappResumenRecepcion(`RECEPCIÓN DE CASITERITA${numero ? ` N.º ${numero}` : ''} · RESUMEN`, [f]))}>WhatsApp</button></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><th>Total seleccionado</th><th className="num">{t.cantidad}</th><th className="num">{kgRecepcion(t.recibido)}</th><th className="num">{kgRecepcion(t.humedo)}</th><th className="num">{kgRecepcion(t.seco)}</th><th /></tr></tfoot>
          </table>
        </div>
      ) : <p className="hint muted">Selecciona una procedencia para ver el resumen.</p>}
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
      {mensaje && <RecepcionWhatsapp texto={mensaje} onClose={() => setMensaje(null)} />}
    </Modal>
  );
}
