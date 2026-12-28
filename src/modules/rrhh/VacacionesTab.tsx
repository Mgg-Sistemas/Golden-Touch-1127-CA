import { finMesVacacional, periodoVacacional, validarSolicitudVacacional } from './vacacionesPlan';
import { editarSolicitudVacacional, resolverSolicitudVacacional } from './vacacionesPlan.repository';
import { CargaModulo } from '@/shared/ui/CargaModulo';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { Modal, ConfirmDialog } from '@/shared/ui/Modal';
import { VistaPrevia, Dato } from '@/shared/ui/VistaPrevia';
import { EmptyState } from '@/shared/ui/EmptyState';
import { toast } from '@/shared/ui/Toast';
import { notify } from '@/shared/lib/notify';
import { money, date as fmtDate } from '@/shared/lib/format';
import { useRealtime } from '@/shared/lib/useRealtime';
import type { EmpresaRrhh, Personal, RrhhEvento } from '@/shared/lib/types';
import { listPersonal } from './personal.repository';
import { listEventos, crearEvento, eliminarEvento, marcarVacacionProcesada } from './eventos.repository';
import { procesarVacacion, montoVacacion } from './nomina.repository';
import { AusenciasReporteModal } from './AusenciasReporteModal';
import type { AusenciaBase } from './ausenciasReporte';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function parseDate(s?: string | null): Date | null {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}
function diasInclusive(desde: string, hasta: string): number {
  const a = parseDate(desde), b = parseDate(hasta);
  if (!a || !b) return 0;
  return Math.floor((b.getTime() - a.getTime()) / 86400000) + 1;
}
function solapan(aDesde: string, aHasta: string, bDesde: string, bHasta: string): boolean {
  const a1 = parseDate(aDesde), a2 = parseDate(aHasta), b1 = parseDate(bDesde), b2 = parseDate(bHasta);
  if (!a1 || !a2 || !b1 || !b2) return false;
  return a1 <= b2 && b1 <= a2;
}

export function VacacionesTab({ empresa, canWrite, actor, actorName }: { empresa: EmpresaRrhh; canWrite: boolean; actor: string; actorName: string | null }) {
  const now = useMemo(() => new Date(), []);
  const [cursor, setCursor] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [personal, setPersonal] = useState<Personal[]>([]);
  const [registros, setEventos] = useState<RrhhEvento[]>([]);
  const [editando, setEditando] = useState<RrhhEvento | null>(null);
  const eventos = useMemo(() => registros.filter((e) => e.estado !== 'solicitada' && e.estado !== 'rechazada'), [registros]);
  const [loading, setLoading] = useState(true);
  const [detalle, setDetalle] = useState<RrhhEvento | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [reporte, setReporte] = useState(false);

  const recargar = useCallback(async () => {
    setLoading(true);
    // Cada carga con su propio catch: un fallo en eventos no deja sin personal al selector.
    const [ps, ev] = await Promise.all([
      listPersonal(false, empresa).catch((e) => { toast(e instanceof Error ? e.message : 'No se pudo cargar el personal', 'error'); return [] as Personal[]; }),
      listEventos(undefined, 'vacacion').catch(() => { toast('No se pudieron leer las vacaciones', 'error'); return [] as RrhhEvento[]; }),
    ]);
    setPersonal(ps); setEventos(ev);
    setLoading(false);
  }, [empresa]);
  useEffect(() => { void recargar(); }, [recargar]);
  useRealtime(['rrhh_eventos', 'personal'], () => { void recargar(); });

  const persById = useMemo(() => new Map(personal.map((p) => [p.id, p])), [personal]);
  const solicitudes = registros.filter((e) => persById.has(e.personal_id) && (e.estado === 'solicitada' || e.estado === 'rechazada'));
  const deptOf = (e: RrhhEvento) => persById.get(e.personal_id)?.departamento || '';

  // Conflictos: vacaciones del MISMO departamento con fechas que se solapan.
  const conflictoIds = useMemo(() => {
    const ids = new Set<string>();
    const conFechas = eventos.filter((e) => e.fecha_desde && e.fecha_hasta);
    for (let i = 0; i < conFechas.length; i++) {
      for (let j = i + 1; j < conFechas.length; j++) {
        const a = conFechas[i], b = conFechas[j];
        const da = deptOf(a), db = deptOf(b);
        if (da && db && da.toLowerCase() === db.toLowerCase() && a.personal_id !== b.personal_id &&
          solapan(a.fecha_desde!, a.fecha_hasta!, b.fecha_desde!, b.fecha_hasta!)) {
          ids.add(a.id); ids.add(b.id);
        }
      }
    }
    return ids;
  }, [eventos, persById]);

  // Mes visible.
  const D = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const mesIni = new Date(cursor.y, cursor.m, 1);
  const mesFin = new Date(cursor.y, cursor.m, D);
  const esMesActual = cursor.y === now.getFullYear() && cursor.m === now.getMonth();

  // Eventos del mes (que se solapen con el mes visible), agrupados por persona.
  const delMes = eventos.filter((e) => {
    const a = parseDate(e.fecha_desde), b = parseDate(e.fecha_hasta);
    return a && b && a <= mesFin && b >= mesIni;
  });
  const filas = useMemo(() => {
    const byPers = new Map<string, RrhhEvento[]>();
    for (const e of delMes) {
      const arr = byPers.get(e.personal_id) ?? [];
      arr.push(e); byPers.set(e.personal_id, arr);
    }
    return [...byPers.entries()].map(([pid, evs]) => ({ persona: persById.get(pid), pid, evs }))
      .sort((a, b) => (a.persona?.nombre || '').localeCompare(b.persona?.nombre || ''));
  }, [delMes, persById]);

  function mover(delta: number) {
    setCursor((c) => {
      const d = new Date(c.y, c.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }

  // Para el reporte: solo las vacaciones del personal de esta nómina, con su monto.
  const itemsReporte = useMemo<AusenciaBase[]>(() => eventos
    .filter((e) => e.fecha_desde && e.fecha_hasta && persById.has(e.personal_id))
    .map((e) => {
      const dias = Number(e.dias) || diasInclusive(e.fecha_desde!, e.fecha_hasta!);
      return {
        id: e.id, personal_id: e.personal_id, desde: e.fecha_desde!, hasta: e.fecha_hasta!, dias,
        estado: e.procesada ? 'Procesada' : 'Pendiente',
        monto: Number(e.monto) || montoVacacion(Number(persById.get(e.personal_id)?.sueldo_base) || 0, dias),
        cruce: conflictoIds.has(e.id), nota: e.descripcion ?? null,
      };
    }), [eventos, persById, conflictoIds]);

  const hayConflictos = filas.some((f) => f.evs.some((e) => conflictoIds.has(e.id)));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap', marginBottom: '.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
          <button className="btn btn-sm btn-ghost" onClick={() => mover(-1)}>←</button>
          <strong style={{ minWidth: 150, textAlign: 'center' }}>{MESES[cursor.m]} {cursor.y}</strong>
          <button className="btn btn-sm btn-ghost" onClick={() => mover(1)}>→</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setCursor({ y: now.getFullYear(), m: now.getMonth() })}>Hoy</button>
        </div>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <button className="btn btn-ghost" onClick={() => setReporte(true)} disabled={loading}
            title="Vacaciones en PDF o Excel, por rango de fechas y trabajador">📄 PDF / 📊 Excel</button>
          {canWrite && <button className="btn btn-primary" disabled={loading} onClick={() => setAddOpen(true)}>+ Solicitar vacaciones</button>}
        </div>
      </div>

      {!loading && solicitudes.length > 0 && (
        <div className="card" style={{ marginBottom: '.75rem' }}>
          <h3>Solicitudes de vacaciones</h3>
          <div style={{ display: 'grid', gap: '.5rem' }}>
            {solicitudes.map((e) => {
              const p = persById.get(e.personal_id);
              return (
                <button key={e.id} type="button" className="btn btn-ghost" onClick={() => setDetalle(e)}>
                  {p?.nombre} {p?.apellido} · {fmtDate(e.fecha_desde)} al {fmtDate(e.fecha_hasta)} · {e.dias} días hábiles · {e.estado === 'solicitada' ? 'Por aprobar' : 'Rechazada'}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {hayConflictos && (
        <div className="aviso warning" style={{ marginBottom: '.6rem' }}>
          <span className="aviso-icono">⚠</span>
          <div><strong>Cruce de vacaciones en un mismo departamento.</strong> Las barras marcadas en naranja se solapan con otra persona del mismo departamento.</div>
        </div>
      )}

      {loading ? <CargaModulo tipo="tarjetas" etiqueta={"Cargando…"} />
        : !filas.length ? <EmptyState message="Sin vacaciones programadas este mes" icon="🏖" />
        : (
          <div className="card" style={{ overflowX: 'auto', padding: 0 }}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: `160px repeat(${D}, minmax(26px, 1fr))`,
              gridAutoRows: '36px',
              minWidth: 160 + D * 26,
            }}>
              {/* Encabezado */}
              <div style={{ gridColumn: 1, gridRow: 1, position: 'sticky', left: 0, zIndex: 2, background: 'var(--card, #15181d)', borderBottom: '1px solid var(--border)', borderRight: '1px solid var(--border)', display: 'flex', alignItems: 'center', padding: '0 .5rem', fontSize: '.78rem', fontWeight: 700 }}>Trabajador</div>
              {Array.from({ length: D }, (_, i) => i + 1).map((d) => (
                <div key={`h${d}`} style={{ gridColumn: d + 1, gridRow: 1, borderBottom: '1px solid var(--border)', borderRight: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '.7rem', color: esMesActual && d === now.getDate() ? '#fff' : 'var(--muted)', background: esMesActual && d === now.getDate() ? 'var(--danger, #e5484d)' : 'transparent', fontWeight: esMesActual && d === now.getDate() ? 700 : 400 }}>{d}</div>
              ))}

              {/* Filas */}
              {filas.map((f, i) => {
                const row = i + 2;
                return (
                  <FilaCalendario key={f.pid} row={row} D={D} persona={f.persona} evs={f.evs}
                    cursorY={cursor.y} cursorM={cursor.m} conflictoIds={conflictoIds} onClick={setDetalle} />
                );
              })}
            </div>
          </div>
        )}

      {detalle && (
        <VacacionDetalleModal evento={detalle} persona={persById.get(detalle.personal_id) ?? null}
          enConflicto={conflictoIds.has(detalle.id)} canWrite={canWrite} actor={actor} actorName={actorName}
          onEditar={() => { setEditando(detalle); setDetalle(null); setAddOpen(true); }}
          registros={registros}
          onClose={() => setDetalle(null)} onChanged={async () => { setDetalle(null); await recargar(); }} />
      )}
      {reporte && (
        <AusenciasReporteModal tipo="vacaciones" empresa={empresa} items={itemsReporte} personas={personal}
          mes={cursor} onClose={() => setReporte(false)} />
      )}
      {addOpen && (
        <ProgramarVacacionModal personal={personal} eventos={registros} actor={actor} actorName={actorName} editando={editando}
          onClose={() => { setAddOpen(false); setEditando(null); }} onSaved={async () => { setAddOpen(false); setEditando(null); await recargar(); }} />
      )}
    </div>
  );
}

function FilaCalendario({ row, D, persona, evs, cursorY, cursorM, conflictoIds, onClick }: {
  row: number; D: number; persona?: Personal; evs: RrhhEvento[]; cursorY: number; cursorM: number;
  conflictoIds: Set<string>; onClick: (e: RrhhEvento) => void;
}) {
  const mesIni = new Date(cursorY, cursorM, 1);
  const mesFin = new Date(cursorY, cursorM, D);
  return (
    <>
      <div style={{ gridColumn: 1, gridRow: row, position: 'sticky', left: 0, zIndex: 1, background: 'var(--card, #15181d)', borderBottom: '1px solid var(--border)', borderRight: '1px solid var(--border)', display: 'flex', alignItems: 'center', padding: '0 .5rem', fontSize: '.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {persona ? `${persona.nombre} ${persona.apellido}` : '—'}
        {persona?.departamento && <span className="muted" style={{ fontSize: '.68rem', marginLeft: '.3rem' }}>· {persona.departamento}</span>}
      </div>
      {Array.from({ length: D }, (_, i) => i + 1).map((d) => (
        <div key={`c${row}-${d}`} style={{ gridColumn: d + 1, gridRow: row, borderBottom: '1px solid var(--border)', borderRight: '1px solid rgba(255,255,255,.05)' }} />
      ))}
      {evs.map((e) => {
        const a = parseDate(e.fecha_desde), b = parseDate(e.fecha_hasta);
        if (!a || !b) return null;
        const ini = a < mesIni ? mesIni : a;
        const fin = b > mesFin ? mesFin : b;
        const startDay = ini.getDate();
        const endDay = fin.getDate();
        const conflicto = conflictoIds.has(e.id);
        const procesada = !!e.procesada;
        return (
          <div key={e.id} role="button" title="Ver detalle" onClick={() => onClick(e)}
            style={{
              gridColumn: `${startDay + 1} / ${endDay + 2}`, gridRow: row,
              alignSelf: 'center', margin: '0 2px', height: 24, borderRadius: 6, cursor: 'pointer',
              background: procesada ? 'var(--success, #16a05a)' : 'var(--danger, #e5484d)',
              border: conflicto ? '2px solid var(--warning, #ffae00)' : '2px solid transparent',
              color: '#fff', fontSize: '.7rem', display: 'flex', alignItems: 'center', padding: '0 .4rem', overflow: 'hidden', whiteSpace: 'nowrap',
            }}>
            {procesada ? '✓ ' : ''}Vacaciones{e.dias ? ` · ${e.dias}d` : ''}
          </div>
        );
      })}
    </>
  );
}

/* ───────── Detalle de una vacación (monto + procesar) ───────── */
function VacacionDetalleModal({ evento, persona, enConflicto, canWrite, actor, actorName, onClose, onChanged, onEditar, registros }: {
  evento: RrhhEvento; persona: Personal | null; enConflicto: boolean; canWrite: boolean; actor: string; actorName: string | null;
  onClose: () => void; onChanged: () => void; onEditar: () => void; registros: RrhhEvento[];
}) {
  const [saving, setSaving] = useState(false);
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const dias = Number(evento.dias) || (evento.fecha_desde && evento.fecha_hasta ? diasInclusive(evento.fecha_desde, evento.fecha_hasta) : 0);
  const sueldo = Number(persona?.sueldo_base) || 0;
  const monto = montoVacacion(sueldo, dias);

  const pendiente = evento.estado === 'solicitada';
  const rechazada = evento.estado === 'rechazada';
  const permiteProcesar = !pendiente && !rechazada && !evento.procesada;
  const [confirmarDecision, setConfirmarDecision] = useState<'aprobada' | 'rechazada' | null>(null);

  async function decidir(estado: 'aprobada' | 'rechazada') {
    setConfirmarDecision(null);
    if (estado === 'aprobada') {
      const desde = evento.fecha_desde ?? '';
      const hasta = evento.fecha_hasta ?? '';
      const periodo = periodoVacacional(persona?.fecha_ingreso, desde);
      const otros = registros.filter((e) => e.id !== evento.id && e.personal_id === evento.personal_id && e.estado !== 'rechazada' && e.estado !== 'solicitada');
      const error = validarSolicitudVacacional({
        ingreso: persona?.fecha_ingreso, desde, hasta, dias,
        comprometidos: diasComprometidos(otros, periodo),
        excepcion: evento.descripcion?.split('\n').find((l) => l.startsWith('Excepción LOTTT: '))?.slice('Excepción LOTTT: '.length) ?? '',
      });
      if (error) { toast(error, 'error'); return; }
      if (otros.some((e) => e.fecha_desde && e.fecha_hasta && solapan(desde, hasta, e.fecha_desde, e.fecha_hasta))) {
        toast('El trabajador ya tiene vacaciones aprobadas en esas fechas.', 'error');
        return;
      }
    }
    setSaving(true);
    try {
      await resolverSolicitudVacacional(evento.id, estado, evento.descripcion, actorName || actor);
      toast(estado === 'aprobada' ? 'Solicitud aprobada' : 'Solicitud rechazada', 'success');
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo revisar la solicitud', 'error');
      setSaving(false);
    }
  }

  async function procesar() {
    if (!permiteProcesar) return;
    if (!persona) { toast('Sin trabajador asociado', 'error'); return; }
    if (sueldo <= 0) { toast('El trabajador no tiene sueldo base cargado', 'error'); return; }
    setSaving(true);
    try {
      const { renglonId, neto } = await procesarVacacion({ persona, dias, desde: evento.fecha_desde, hasta: evento.fecha_hasta, actorEmail: actor, actorName });
      await marcarVacacionProcesada(evento.id, renglonId);
      notify(`Vacaciones de ${persona.nombre} enviadas a Tesorería · ${money(neto)}`, 'success', { link: '#/app/tesoreria' });
      onChanged();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo procesar', 'error'); setSaving(false); }
  }

  async function borrar() {
    setConfirmarBorrado(false);
    try { await eliminarEvento(evento.id); onChanged(); toast('Eliminada', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); }
  }

  return (
    <Modal title="Detalle de vacaciones" size="md" onClose={onClose} footer={
      <>
        {canWrite && pendiente && <>
          <button className="btn btn-ghost" disabled={saving} onClick={onEditar}>Editar solicitud</button>
          <button className="btn btn-ghost" disabled={saving} onClick={() => setConfirmarDecision('rechazada')}>Rechazar</button>
          <button className="btn btn-primary" disabled={saving} onClick={() => setConfirmarDecision('aprobada')}>Aprobar</button>
        </>}
        {canWrite && permiteProcesar && <button className="btn btn-ghost" onClick={() => setConfirmarBorrado(true)} style={{ color: 'var(--danger)' }}>🗑 Eliminar</button>}
        {canWrite && permiteProcesar && <button className="btn btn-primary" onClick={procesar} disabled={saving || sueldo <= 0}>{saving ? 'Procesando…' : '💸 Procesar Vacación'}</button>}
        <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
      </>
    }>
      {enConflicto && (
        <div className="aviso warning" style={{ marginBottom: '.6rem' }}>
          <span className="aviso-icono">⚠</span>
          <div>Se solapa con otra persona del <strong>mismo departamento</strong>.</div>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '.4rem .9rem', fontSize: '.86rem' }}>
        <div><span className="muted">Trabajador:</span> <strong>{persona ? `${persona.nombre} ${persona.apellido}` : '—'}</strong></div>
        <div><span className="muted">Departamento:</span> <strong>{persona?.departamento || '—'}</strong></div>
        <div><span className="muted">Desde:</span> <strong>{fmtDate(evento.fecha_desde)}</strong></div>
        <div><span className="muted">Hasta:</span> <strong>{fmtDate(evento.fecha_hasta)}</strong></div>
        <div><span className="muted">Días:</span> <strong>{dias}</strong></div>
        <div><span className="muted">Estado:</span> <strong>{pendiente ? 'Por aprobar' : rechazada ? 'Rechazada' : evento.procesada ? 'Procesada' : evento.estado === 'aprobada' ? 'Aprobada' : 'Registrada'}</strong></div>
        <div><span className="muted">Sueldo mensual:</span> <strong className="mono">{sueldo > 0 ? money(sueldo) : '—'}</strong></div>
      </div>
      {evento.descripcion && <div style={{ marginTop: '.5rem', fontSize: '.84rem' }}><span className="muted">Nota:</span> {evento.descripcion}</div>}

      <div className="card" style={{ marginTop: '.7rem', padding: '.7rem', borderColor: 'var(--brand, #ff8a00)' }}>
        <div style={{ fontSize: '.86rem' }}>
          Pago de vacaciones = sueldo diario (mensual ÷ 30) × {dias} día(s) =
          {' '}<strong className="mono" style={{ fontSize: '1.1rem', color: 'var(--success)' }}>{money(monto)}</strong>
        </div>
        {sueldo <= 0 && <small style={{ color: 'var(--danger)' }}>Carga el sueldo base del trabajador en la pestaña Personal para poder procesar.</small>}
      </div>

      {confirmarDecision && (
        <ConfirmDialog
          title={confirmarDecision === 'aprobada' ? 'Aprobar solicitud de vacaciones' : 'Rechazar solicitud de vacaciones'}
          confirmText={confirmarDecision === 'aprobada' ? 'Aprobar' : 'Rechazar'}
          message={confirmarDecision === 'aprobada' ? 'Las fechas aprobadas quedarán en el calendario de vacaciones.' : 'La solicitud quedará registrada como rechazada.'}
          onConfirm={() => { void decidir(confirmarDecision); }}
          onCancel={() => setConfirmarDecision(null)}
        />
      )}

      {pendiente || rechazada ? (
        <p className="muted">{pendiente ? 'Pendiente de aprobación de RRHH.' : 'Solicitud rechazada.'}</p>
      ) : evento.procesada ? (
        <div className="muted" style={{ marginTop: '.6rem', fontSize: '.84rem' }}>✓ Ya procesada — está en la cola de pago de Tesorería (o ya pagada).</div>
      ) : (
        <div className="muted" style={{ marginTop: '.6rem', fontSize: '.84rem' }}>Al <strong>Procesar Vacación</strong> se genera un renglón en Tesorería (motivo <strong>Vacaciones</strong>) para pagarlo.</div>
      )}

      {confirmarBorrado && (
        <ConfirmDialog
          title="Eliminar vacación"
          danger
          confirmText="Sí, eliminar"
          message={<>Se borra del calendario y del historial de la persona. Todavía <strong>no se procesó</strong>, así que no hay nada que revertir en Tesorería.</>}
          preview={
            <VistaPrevia titulo="Se va a eliminar">
              <Dato label="Trabajador">{persona ? `${persona.nombre} ${persona.apellido}` : undefined}</Dato>
              <Dato label="Departamento">{persona?.departamento || undefined}</Dato>
              <Dato label="Desde">{fmtDate(evento.fecha_desde)}</Dato>
              <Dato label="Hasta">{fmtDate(evento.fecha_hasta)}</Dato>
              <Dato label="Días"><span className="mono">{dias}</span></Dato>
              <Dato label="Monto que se iba a pagar">{sueldo > 0 ? <strong className="mono">{money(monto)}</strong> : undefined}</Dato>
              <Dato label="Nota">{evento.descripcion || undefined}</Dato>
            </VistaPrevia>
          }
          onConfirm={() => { void borrar(); }}
          onCancel={() => setConfirmarBorrado(false)}
        />
      )}
    </Modal>
  );
}

/* ───────── Programar vacaciones (con chequeo de cruce por depto) ───────── */
function diasComprometidos(eventos: RrhhEvento[], periodo: ReturnType<typeof periodoVacacional>): number {
  if (!periodo) return 0;
  return eventos.reduce((total, e) => e.fecha_desde && e.fecha_desde >= periodo.aniversario && e.fecha_desde < periodo.siguiente
    ? total + (Number(e.dias) || 0) : total, 0);
}

function ProgramarVacacionModal({ personal, eventos, actor, actorName, editando, onClose, onSaved }: {
  personal: Personal[]; eventos: RrhhEvento[]; actor: string; actorName: string | null; editando: RrhhEvento | null; onClose: () => void; onSaved: () => void;
}) {
  const [personaId, setPersonaId] = useState(editando?.personal_id ?? '');
  const [desde, setDesde] = useState(editando?.fecha_desde ?? '');
  const [hasta, setHasta] = useState(editando?.fecha_hasta ?? '');
  const [diasInput, setDiasInput] = useState(editando?.dias?.toString() ?? '');
  const notaPrevia = editando?.descripcion?.split('\n') ?? [];
  const [excepcion, setExcepcion] = useState(notaPrevia.find((l) => l.startsWith('Excepción LOTTT: '))?.slice('Excepción LOTTT: '.length) ?? '');
  const [descripcion, setDescripcion] = useState(notaPrevia.filter((l) => !l.startsWith('Excepción LOTTT: ')).join('\n'));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const persona = personal.find((p) => p.id === personaId) ?? null;
  const dias = Number(diasInput);
  const periodo = periodoVacacional(persona?.fecha_ingreso, desde);
  const fueraPlazo = !!periodo && (desde < periodo.aniversario || desde > periodo.limite);
  const otros = eventos.filter((e) => e.id !== editando?.id && e.personal_id === personaId && e.estado !== 'rechazada');
  const comprometidos = diasComprometidos(otros, periodo);
  const crucePersonal = otros.some((e) => e.fecha_desde && e.fecha_hasta && desde && hasta && solapan(desde, hasta, e.fecha_desde, e.fecha_hasta));

  // Cruce con el mismo departamento.
  const conflicto = useMemo(() => {
    if (!persona?.departamento || !desde || !hasta) return null;
    const dep = persona.departamento.toLowerCase();
    for (const e of eventos) {
      if (e.estado === 'solicitada' || e.estado === 'rechazada' || e.personal_id === personaId || !e.fecha_desde || !e.fecha_hasta) continue;
      const otra = personal.find((p) => p.id === e.personal_id);
      if ((otra?.departamento || '').toLowerCase() !== dep) continue;
      if (solapan(desde, hasta, e.fecha_desde, e.fecha_hasta)) return otra ? `${otra.nombre} ${otra.apellido}` : 'otro trabajador';
    }
    return null;
  }, [persona, desde, hasta, eventos, personal, personaId]);

  async function guardar(e: FormEvent) {
    e.preventDefault(); setError(null);
    if (!persona) { setError('Elige el trabajador.'); return; }
    if (!desde || !hasta) { setError('Indica las fechas.'); return; }
    const validacion = validarSolicitudVacacional({ ingreso: persona.fecha_ingreso, desde, hasta, dias, comprometidos, excepcion });
    if (validacion) { setError(validacion); return; }
    if (crucePersonal) { setError('Este trabajador ya tiene una solicitud o vacaciones en esas fechas.'); return; }
    if (conflicto) { setError(`Cruce de vacaciones: ${conflicto} (mismo departamento) ya está de vacaciones en esas fechas.`); return; }
    setSaving(true);
    try {
      const nota = [descripcion.trim(), fueraPlazo && 'Excepción LOTTT: ' + excepcion.trim()].filter(Boolean).join('\n') || null;
      const cambios = { fecha_desde: desde, fecha_hasta: hasta, dias, descripcion: nota };
      if (editando) await editarSolicitudVacacional(editando.id, cambios);
      else await crearEvento({ ...cambios, personal_id: persona.id, tipo: 'vacacion', estado: 'solicitada' }, actor, actorName);
      toast(editando ? 'Solicitud actualizada' : 'Solicitud registrada para aprobación', 'success');
      onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo guardar'); setSaving(false); }
  }

  return (
    <Modal title={editando ? 'Editar solicitud de vacaciones' : 'Solicitar vacaciones'} size="md" onClose={() => !saving && onClose()} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button type="submit" form="prog-vac" className="btn btn-primary" disabled={saving || !!conflicto}>{saving ? 'Guardando…' : editando ? 'Guardar cambios' : 'Solicitar'}</button>
      </>
    }>
      <form id="prog-vac" onSubmit={guardar}>
        {error && <div className="aviso danger" style={{ marginBottom: '.6rem' }}><span className="aviso-icono">⛔</span><div><strong>Error:</strong> {error}</div></div>}
        <div className="form-grid">
          <div className="form-row" style={{ gridColumn: '1 / -1' }}>
            <label>Trabajador</label>
            <SearchSelect value={personaId} onChange={setPersonaId} disabled={!!editando} placeholder="🔍 Buscar trabajador…"
              options={personal.filter((p) => p.activo).map((p) => ({ value: p.id, label: `${p.nombre} ${p.apellido}${p.departamento ? ` · ${p.departamento}` : ''}` }))} />
          </div>
          <div className="form-row"><label>Desde</label><input className="input" type="date" value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} required /></div>
          <div className="form-row"><label>Hasta</label><input className="input" type="date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} required /></div>
          <div className="form-row">
            <label>Días hábiles a disfrutar</label>
            <input className="input" type="number" min={1} max={30} value={diasInput} onChange={(e) => setDiasInput(e.target.value)} required />
            <small className="muted">Cuenta los días según la jornada del trabajador, excluyendo sus descansos y feriados.</small>
          </div>
          <div className="form-row">
            <button type="button" className="btn btn-ghost" disabled={!desde} onClick={() => setHasta(finMesVacacional(desde) ?? '')}>Usar un mes calendario</button>
          </div>
          {fueraPlazo && <div className="form-row" style={{ gridColumn: '1 / -1' }}>
            <label>Excepción documentada según los artículos 199 y 200</label>
            <input className="input" value={excepcion} onChange={(e) => setExcepcion(e.target.value)} placeholder="Motivo y período al que corresponde" required />
          </div>}
          <div className="form-row" style={{ gridColumn: '1 / -1' }}><label>Nota (opcional)</label><input className="input" name="vac-nota" defaultValue={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Detalle" /></div>
        </div>
        {periodo && <p className="muted">Derecho desde el {fmtDate(periodo.aniversario)} · plazo ordinario hasta el {fmtDate(periodo.limite)} · saldo de referencia {Math.max(0, periodo.diasHabiles - comprometidos)} de {periodo.diasHabiles} días hábiles.</p>}
        {conflicto && (
          <div className="aviso warning sm" style={{ marginTop: '.5rem' }}>
            <span className="aviso-icono">⚠</span>
            <div><strong>{conflicto}</strong> (mismo departamento) ya tiene vacaciones que se cruzan con esas fechas. Ajusta las fechas.</div>
          </div>
        )}
      </form>
    </Modal>
  );
}
