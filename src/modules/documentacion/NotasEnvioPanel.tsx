/* ============================================================
   Golden Touch · Documentación · Formato de envío de documentación
   Histórico de NOTAS DE ENVÍO con correlativo (N° 0001, 0002…):
   crear, imprimir (PDF con vista previa, firmas a mano), marcar
   «Recibida conforme» con la copia firmada escaneada, o anular.
   Una nota nunca se borra: el correlativo queda completo.
   ============================================================ */
import { CargaFilas } from '@/shared/ui/CargaModulo';
import { Quien } from '@/shared/ui/Quien';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Modal } from '@/shared/ui/Modal';
import { VistaPrevia, Dato } from '@/shared/ui/VistaPrevia';
import { toast } from '@/shared/ui/Toast';
import { dateTime } from '@/shared/lib/format';
import { previewArchivo } from '@/shared/lib/reportePreview';
import { useRealtime } from '@/shared/lib/useRealtime';
import { norm } from '@/shared/lib/texto';
import {
  listNotasEnvio, marcarRecibida, anularNotaEnvio, urlArchivoDocumentacion, type NotaEnvio,
} from './documentacion.repository';
import { ESTADO_ENVIO_LABEL, cantidadTexto, numeroEnvio, totalRenglones, type EstadoEnvio } from './notaEnvio';
import { descargarNotaEnvioPdf } from './notaEnvioPdf';
import { NotaEnvioForm } from './NotaEnvioForm';
import { DestinatariosModal } from './DestinatariosModal';
import { listDestinatarios, type DestinatarioEnvio } from './documentacion.repository';

/* Las variantes del sistema (fondo + color + borde). Antes se pintaba
   solo el texto sobre un badge neutro y el estado quedaba apagado. */
const BADGE_ESTADO: Record<EstadoEnvio, string> = {
  emitido: 'warning',
  recibido: 'success',
  anulado: 'danger',
};
const fechaVe = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const unicos = (xs: Array<string | null>) => Array.from(new Set(xs.filter((x): x is string => !!x && !!x.trim()))).sort((a, b) => a.localeCompare(b, 'es'));

export function NotasEnvioPanel({ canWrite, actor }: { canWrite: boolean; actor: { email: string; nombre: string | null } }) {
  const [notas, setNotas] = useState<NotaEnvio[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState<'' | EstadoEnvio>('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [form, setForm] = useState<NotaEnvio | 'nueva' | null>(null);
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [destinatarios, setDestinatarios] = useState<DestinatarioEnvio[]>([]);
  const [catalogo, setCatalogo] = useState(false);

  const cargar = useCallback(async () => {
    try { setNotas(await listNotasEnvio()); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudieron cargar las notas', 'error'); }
    finally { setLoading(false); }
  }, []);
  const cargarDestinatarios = useCallback(async () => {
    try { setDestinatarios(await listDestinatarios()); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cargar el catálogo de destinatarios', 'error'); }
  }, []);
  useEffect(() => { void cargar(); void cargarDestinatarios(); }, [cargar, cargarDestinatarios]);
  useRealtime(['envios_documentacion'], () => { void cargar(); });
  useRealtime(['destinatarios_envio'], () => { void cargarDestinatarios(); });

  // Cuántas notas usan cada razón social (lo muestra la vista previa al borrar del catálogo).
  const usos = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of notas) m.set(norm(n.razon_social), (m.get(norm(n.razon_social)) ?? 0) + 1);
    return m;
  }, [notas]);

  const sugerencias = useMemo(() => ({
    razon: unicos(notas.map((n) => n.razon_social)),
    rif: Object.fromEntries(notas.filter((n) => n.rif).map((n) => [n.razon_social, n.rif as string])),
    atencion: unicos(notas.map((n) => n.atencion_a)),
    condicion: unicos(notas.map((n) => n.condicion)),
  }), [notas]);

  const filtradas = useMemo(() => {
    const t = norm(q);
    return notas.filter((n) => {
      if (estado && n.estado !== estado) return false;
      if (desde && n.fecha < desde) return false;
      if (hasta && n.fecha > hasta) return false;
      if (t) {
        const hay = norm([numeroEnvio(n.numero), n.razon_social, n.rif, n.atencion_a, n.condicion, n.entregado_por, n.notas,
          ...n.items.map((r) => r.descripcion)].join(' '));
        if (!t.split(/\s+/).every((p) => hay.includes(p))) return false;
      }
      return true;
    });
  }, [notas, q, estado, desde, hasta]);

  const detalle = detalleId ? notas.find((n) => n.id === detalleId) ?? null : null;

  async function imprimir(n: NotaEnvio) {
    setPdfBusy(true);
    try { await descargarNotaEnvioPdf(n); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error'); }
    finally { setPdfBusy(false); }
  }

  const proximo = notas.length ? Math.max(...notas.map((n) => n.numero)) + 1 : 1;

  return (
    <>
      {/* Barra al estándar del sistema: antes eran siete elementos con sus
          etiquetas apretados en una sola fila. */}
      <div className="filterbar">
        <input
          id="ne-buscar" className="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por N°, destinatario, atención o concepto…" aria-label="Buscar nota de envío"
        />
        <select id="ne-estado" className="select" style={{ maxWidth: 180 }} value={estado}
          onChange={(e) => setEstado(e.target.value as '' | EstadoEnvio)} aria-label="Estado de la nota">
          <option value="">Todos los estados</option>
          {(Object.keys(ESTADO_ENVIO_LABEL) as EstadoEnvio[]).map((k) => <option key={k} value={k}>{ESTADO_ENVIO_LABEL[k]}</option>)}
        </select>
        <input className="input" type="date" style={{ width: 'auto' }} value={desde}
          onChange={(e) => setDesde(e.target.value)} aria-label="Desde" title="Desde" />
        <input className="input" type="date" style={{ width: 'auto' }} value={hasta}
          onChange={(e) => setHasta(e.target.value)} aria-label="Hasta" title="Hasta" />
        <span className="muted" style={{ fontSize: '.8rem', marginLeft: 'auto' }}>{filtradas.length} de {notas.length}</span>
        <button className="btn btn-ghost" onClick={() => setCatalogo(true)} title="Clientes / departamentos guardados: agregar, editar y borrar">
          📇 Destinatarios ({destinatarios.length})
        </button>
        {canWrite && (
          <button className="btn btn-primary" onClick={() => setForm('nueva')} title={`La próxima nota sale con el N° ${numeroEnvio(proximo)} (aprox.)`}>
            ＋ Nueva nota de envío
          </button>
        )}
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="table" style={{ fontSize: '.86rem' }}>
            <thead>
              <tr><th>N°</th><th>Fecha</th><th>Cliente / departamento</th><th>Atención a</th><th style={{ textAlign: 'right' }}>Renglones</th><th style={{ textAlign: 'right' }}>Total</th><th>Estado</th><th></th></tr>
            </thead>
            <tbody>
              {loading && <CargaFilas columnas={8} etiqueta={"Cargando…"} />}
              {!loading && !filtradas.length && (
                <tr><td colSpan={8}><EmptyState icon="📨" message={notas.length ? 'Ninguna nota coincide con los filtros' : 'Aún no hay notas de envío'} /></td></tr>
              )}
              {!loading && filtradas.map((n) => (
                /* La fila ya abría el detalle, pero solo con el ratón. */
                <tr
                  key={n.id}
                  className="row-selectable doc-fila"
                  tabIndex={0}
                  onClick={() => setDetalleId(n.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDetalleId(n.id); } }}
                  title="Ver el detalle de la nota"
                >
                  <td className="mono"><strong>{numeroEnvio(n.numero)}</strong></td>
                  <td>{fechaVe(n.fecha)}</td>
                  <td>{n.razon_social}{n.rif && <div className="muted" style={{ fontSize: '.74rem' }}>{n.rif}</div>}</td>
                  <td>{n.atencion_a ?? '—'}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{n.items.length}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{cantidadTexto(n.total ?? totalRenglones(n.items))}</td>
                  <td><span className={`badge ${BADGE_ESTADO[n.estado]}`}>{ESTADO_ENVIO_LABEL[n.estado]}</span></td>
                  <td className="doc-acciones" onClick={(e) => e.stopPropagation()}>
                    <button className="btn btn-sm btn-ghost" disabled={pdfBusy} onClick={() => void imprimir(n)} title="Imprimir la nota (vista previa)">🖨 PDF</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {form && (
        <NotaEnvioForm
          nota={form === 'nueva' ? null : form} sugerencias={sugerencias} actor={actor}
          destinatarios={destinatarios} onCatalogo={canWrite ? () => setCatalogo(true) : undefined}
          onClose={() => setForm(null)}
          onSaved={async (n) => { setForm(null); await cargar(); setDetalleId(n.id); }}
        />
      )}
      {catalogo && (
        <DestinatariosModal destinatarios={destinatarios} usos={usos} canWrite={canWrite} actorEmail={actor.email}
          onClose={() => setCatalogo(false)} onChanged={() => { void cargarDestinatarios(); }} />
      )}
      {detalle && (
        <NotaDetalle
          n={detalle} canWrite={canWrite} actor={actor} pdfBusy={pdfBusy}
          onImprimir={() => void imprimir(detalle)}
          onEditar={() => { setDetalleId(null); setForm(detalle); }}
          onClose={() => setDetalleId(null)}
          onChanged={() => void cargar()}
        />
      )}
    </>
  );
}

function NotaDetalle({ n, canWrite, actor, pdfBusy, onImprimir, onEditar, onClose, onChanged }: {
  n: NotaEnvio; canWrite: boolean; actor: { email: string; nombre: string | null }; pdfBusy: boolean;
  onImprimir: () => void; onEditar: () => void; onClose: () => void; onChanged: () => void;
}) {
  const [modo, setModo] = useState<'ver' | 'recibir' | 'anular'>('ver');
  const [recibidoPor, setRecibidoPor] = useState(n.atencion_a ?? '');
  const [copia, setCopia] = useState<File | null>(null);
  const [motivo, setMotivo] = useState('');
  const [saving, setSaving] = useState(false);

  const fila = (k: string, v: React.ReactNode) => <div className="detail-row"><div className="k">{k}</div><div className="v">{v}</div></div>;

  async function guardarRecibida() {
    setSaving(true);
    try { await marcarRecibida(n, recibidoPor, copia); toast(`Nota N° ${numeroEnvio(n.numero)} recibida conforme`, 'success'); setModo('ver'); onChanged(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar', 'error'); }
    finally { setSaving(false); }
  }
  async function guardarAnulacion() {
    setSaving(true);
    try { await anularNotaEnvio(n, motivo, actor.email); toast(`Nota N° ${numeroEnvio(n.numero)} anulada`, 'success'); setModo('ver'); onChanged(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo anular', 'error'); }
    finally { setSaving(false); }
  }
  async function verCopia() {
    if (!n.recibido_path) return;
    try { previewArchivo(await urlArchivoDocumentacion(n.recibido_path), n.recibido_nombre ?? 'copia-firmada'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo abrir la copia', 'error'); }
  }

  const footer = modo === 'recibir' ? (
    <>
      <button className="btn btn-ghost" onClick={() => setModo('ver')} disabled={saving}>Volver</button>
      <button className="btn btn-primary" onClick={() => void guardarRecibida()} disabled={saving}>{saving ? 'Guardando…' : '✓ Marcar recibida conforme'}</button>
    </>
  ) : modo === 'anular' ? (
    <>
      <button className="btn btn-ghost" onClick={() => setModo('ver')} disabled={saving}>Volver</button>
      <button className="btn btn-danger" onClick={() => void guardarAnulacion()} disabled={saving || !motivo.trim()}>{saving ? 'Anulando…' : 'Anular nota'}</button>
    </>
  ) : (
    <>
      <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
      {canWrite && n.estado !== 'anulado' && <button className="btn btn-ghost" style={{ marginRight: 'auto', color: 'var(--danger)' }} onClick={() => setModo('anular')}>Anular</button>}
      {canWrite && n.estado === 'emitido' && <button className="btn btn-ghost" onClick={onEditar}>✎ Editar</button>}
      {canWrite && n.estado !== 'anulado' && <button className="btn btn-ghost" onClick={() => setModo('recibir')}>{n.estado === 'recibido' ? '📎 Cambiar copia firmada' : '✓ Recibida conforme'}</button>}
      <button className="btn btn-primary" onClick={onImprimir} disabled={pdfBusy}>{pdfBusy ? 'Generando…' : '🖨 Imprimir PDF'}</button>
    </>
  );

  return (
    <Modal title={`Nota de envío N° ${numeroEnvio(n.numero)}`} size="lg" onClose={onClose} footer={footer}>
      <div style={{ display: 'grid', gap: '.15rem', marginBottom: '.75rem' }}>
        {fila('Estado', <span className={`badge ${BADGE_ESTADO[n.estado]}`}>{ESTADO_ENVIO_LABEL[n.estado]}</span>)}
        {fila('Fecha', fechaVe(n.fecha))}
        {fila('Cliente / departamento', `${n.razon_social}${n.rif ? ` · ${n.rif}` : ''}`)}
        {n.direccion && fila('Dirección', n.direccion)}
        {n.atencion_a && fila('Atención a', n.atencion_a)}
        {n.condicion && fila('Condición', n.condicion)}
        {n.entregado_por && fila('Entregado por', n.entregado_por)}
        {n.notas && fila('Observaciones', n.notas)}
        {fila('Creada', <>{dateTime(n.created_at)} · <Quien nombre={n.created_by_name} correo={n.created_by} vacio="—" /></>)}
        {n.estado === 'recibido' && fila('Recibida', <>
          {n.recibido_en ? dateTime(n.recibido_en) : '—'}{n.recibido_por ? <> · <Quien correo={n.recibido_por} /></> : ''}
          {n.recibido_path && <> <button className="btn btn-sm btn-ghost" onClick={() => void verCopia()}>📎 Ver copia firmada</button></>}
        </>)}
        {n.estado === 'anulado' && fila('Anulada', `${n.anulado_en ? dateTime(n.anulado_en) : '—'} · ${n.anulado_por ?? ''} · ${n.anulado_motivo ?? ''}`)}
      </div>

      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.86rem' }}>
          <thead><tr><th style={{ width: 50 }}>Ítem</th><th>Descripción / concepto</th><th style={{ textAlign: 'right' }}>Cant.</th></tr></thead>
          <tbody>
            {n.items.map((r, i) => (
              <tr key={i}><td className="mono">{String(i + 1).padStart(2, '0')}</td><td>{r.descripcion}</td><td className="mono" style={{ textAlign: 'right' }}>{cantidadTexto(r.cantidad)}</td></tr>
            ))}
            <tr><td></td><td style={{ textAlign: 'right' }}><strong>Total {n.total_etiqueta}</strong></td><td className="mono" style={{ textAlign: 'right' }}><strong>{cantidadTexto(n.total ?? totalRenglones(n.items))}</strong></td></tr>
          </tbody>
        </table>
      </div>

      {modo === 'recibir' && (
        <div className="card" style={{ marginTop: '.75rem' }}>
          <div className="card-title" style={{ marginBottom: '.4rem' }}>Recibida conforme</div>
          <div className="form-row">
            <label htmlFor="ne-recibido-por">Recibido por</label>
            <input id="ne-recibido-por" className="input" value={recibidoPor} onChange={(e) => setRecibidoPor(e.target.value)} />
          </div>
          <div className="form-row">
            <label htmlFor="ne-copia">Copia firmada escaneada (PDF o foto, opcional)</label>
            <input id="ne-copia" className="input" type="file" accept="application/pdf,image/*" onChange={(e) => setCopia(e.target.files?.[0] ?? null)} />
          </div>
        </div>
      )}
      {modo === 'anular' && (
        <div className="card" style={{ marginTop: '.75rem', borderColor: 'var(--danger)' }}>
          <div className="aviso danger" style={{ marginBottom: '.6rem' }}>
            <span className="aviso-icono">⛔</span>
            <div>Se va a <strong>anular</strong> esta nota. No se borra: queda en el histórico marcada como anulada.</div>
          </div>
          <VistaPrevia titulo="Se va a anular">
            <Dato label="N°">{numeroEnvio(n.numero)}</Dato>
            <Dato label="Fecha">{fechaVe(n.fecha)}</Dato>
            <Dato label="Cliente / departamento">{n.razon_social}</Dato>
            <Dato label="Atención a">{n.atencion_a}</Dato>
            <Dato label="Renglones">{String(n.items.length)}</Dato>
            <Dato label="Total">{`${cantidadTexto(n.total ?? totalRenglones(n.items))} ${n.total_etiqueta}`}</Dato>
          </VistaPrevia>
          <div className="form-row" style={{ marginTop: '.6rem' }}>
            <label htmlFor="ne-motivo">Motivo de la anulación *</label>
            <textarea id="ne-motivo" className="input" rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} autoFocus />
            <small className="muted">La nota queda en el histórico marcada como anulada; su N° no se vuelve a usar.</small>
          </div>
        </div>
      )}
    </Modal>
  );
}
